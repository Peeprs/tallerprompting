package mx.portaltransporte.auth;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;
import mx.portaltransporte.domain.*;
import mx.portaltransporte.roles.RolePolicy;
import mx.portaltransporte.domain.factory.PasswordResetTokenFactory;
import mx.portaltransporte.domain.factory.UserAccountFactory;
import mx.portaltransporte.domain.factory.UserSessionFactory;
import mx.portaltransporte.repository.*;
import mx.portaltransporte.security.CryptoService;
import io.micrometer.observation.annotation.Observed;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service @Transactional
@Observed(name = "service.auth")
public class AuthService {
  private final UserAccountRepository users; private final RoleRepository roles; private final UserSessionRepository sessions; private final PasswordResetTokenRepository resets; private final PasswordEncoder encoder; private final CryptoService crypto; private final SecureRandom random = new SecureRandom();
  private final KeyFileProof keyFileProof = new KeyFileProof();
  private final CoordinateCard coordinateCard = new CoordinateCard();
  private final UserAccountFactory accountFactory = new UserAccountFactory();
  private final UserSessionFactory sessionFactory = new UserSessionFactory();
  private final PasswordResetTokenFactory resetFactory = new PasswordResetTokenFactory();
  // Guarda dependencias. Actor: sistema. Tecnica: inyeccion por constructor.
  public AuthService(UserAccountRepository users, RoleRepository roles, UserSessionRepository sessions, PasswordResetTokenRepository resets, PasswordEncoder encoder, CryptoService crypto) { this.users=users; this.roles=roles; this.sessions=sessions; this.resets=resets; this.encoder=encoder; this.crypto=crypto; }
  // Registra visitante como TRANSPORTISTA. Actor: visitante sin cuenta. Tecnica: Factory Method crea la cuenta con UUID v7.
  public AuthDtos.LoginChallenge register(AuthDtos.RegisterRequest request) { validateEmail(request.email()); validatePassword(request.password()); String lookup=crypto.lookup(request.email()); if(users.findByUsername(request.username().trim()).isPresent() || users.findByEmailLookup(lookup).isPresent()) throw conflict(); Role role=roles.findByName(RolePolicy.TRANSPORTISTA).orElseThrow(() -> new IllegalStateException("Initial roles are absent")); var encrypted=crypto.encrypt(request.email().trim().toLowerCase(Locale.ROOT)); var user=accountFactory.create(new UserAccountFactory.AccountParams(request.username().trim(),lookup,encrypted.value(),encrypted.nonce(),encoder.encode(request.password()),role)); user.activate(); return beginLoginChallenge(users.save(user)); }
  // Actor: usuario registrado. La contraseña abre un reto, sin emitir una sesión.
  @Transactional(noRollbackFor = ResponseStatusException.class)
  public AuthDtos.LoginChallenge login(AuthDtos.LoginRequest request) {
    UserAccount user = findByIdentifier(request.identifier()).orElseThrow(this::unauthorized);
    if (user.getStatus() != UserStatus.ACTIVE) throw unauthorized();
    if (user.isLocked()) {
      if (encoder.matches(request.password(), user.getPasswordHash())) throw locked();
      throw unauthorized();
    }
    if (!encoder.matches(request.password(), user.getPasswordHash())) {
      user.recordFailedAttempt();
      throw unauthorized();
    }

    return beginLoginChallenge(user);
  }

  private AuthDtos.LoginChallenge beginLoginChallenge(UserAccount user) {
    List<String> card = null;
    Integer pair = null;
    boolean keyFileEnabled = user.keyFilePublicKey() != null;
    if (user.hasCoordinateCard() || !keyFileEnabled) {
      if (!user.hasCoordinateCard()) {
        String generated = coordinateCard.generate();
        var encrypted = crypto.encrypt(generated);
        user.prepareCoordinateCard(encrypted.value(), encrypted.nonce());
        card = coordinateCard.values(generated);
      }
      pair = coordinateCard.choosePair(null);
    }
    user.setGridChallengePair(pair);
    String raw = randomToken();
    user.beginLoginChallenge(crypto.sha256(raw), Instant.now().plusSeconds(AuthPolicy.LOGIN_CHALLENGE_SECONDS));
    return new AuthDtos.LoginChallenge(raw, pair == null ? null : coordinateCard.coordinates(pair), card,
        keyFileEnabled, !keyFileEnabled);
  }

  // Actor: usuario con reto vigente. El bloqueo de fila serializa el consumo del reto y del código.
  @Transactional(noRollbackFor = ResponseStatusException.class)
  public LoginResult verifyLogin(AuthDtos.VerifyLoginRequest request) {
    Instant now = Instant.now();
    UserAccount user = requireLoginChallenge(request.challengeToken(), now);
    Integer pair = user.gridChallengePair();
    if (pair == null) throw expiredChallenge();
    String card = crypto.decrypt(user.gridCiphertext(), user.gridNonce());
    if (!coordinateCard.matches(card, pair, request.code(), request.secondCode())) {
      recordInvalidFactor(user);
      int next = coordinateCard.choosePair(pair);
      user.setGridChallengePair(next);
      return new LoginResult(null, null, coordinateCard.coordinates(next));
    }
    if (request.publicKey() != null || request.proof() != null) {
      if (user.keyFilePublicKey() != null) throw expiredChallenge();
      byte[] key = keyFileProof.decodePublicKey(request.publicKey());
      validateKeyFile(user, key, request.challengeToken(), request.proof());
      user.registerKeyFile(key);
    }
    if (!user.hasCoordinateCard()) sessions.revokeActiveForUser(user.getId(), now);
    user.confirmCoordinateCard();
    return completeLogin(user);
  }

  @Transactional(noRollbackFor = ResponseStatusException.class)
  public LoginResult verifyKeyFile(AuthDtos.VerifyKeyFileRequest request) {
    Instant now = Instant.now();
    UserAccount user = requireLoginChallenge(request.challengeToken(), now);
    byte[] key = user.keyFilePublicKey();
    if (key == null) {
      // Una cuenta con tarjeta debe probarla antes de poder registrar otra credencial.
      if (user.hasCoordinateCard()) throw expiredChallenge();
      key = keyFileProof.decodePublicKey(request.publicKey());
      validateKeyFile(user, key, request.challengeToken(), request.proof());
      user.registerKeyFile(key);
      sessions.revokeActiveForUser(user.getId(), now);
    } else {
      validateKeyFile(user, key, request.challengeToken(), request.proof());
    }
    return completeLogin(user);
  }

  private void validateKeyFile(UserAccount user, byte[] publicKey, String challenge, String proof) {
    if (!keyFileProof.verify(publicKey, challenge, proof)) {
      recordInvalidFactor(user);
      throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Invalid key file proof");
    }
  }

  private UserAccount requireLoginChallenge(String challenge, Instant now) {
    String hash = crypto.sha256(challenge);
    UserAccount user = users.findByLoginChallengeHash(hash).orElseThrow(this::expiredChallenge);
    if (!user.loginChallengeIsUsable(hash, now) || user.getStatus() != UserStatus.ACTIVE || user.isLocked()) {
      throw expiredChallenge();
    }
    return user;
  }

  private ResponseStatusException expiredChallenge() {
    return new ResponseStatusException(HttpStatus.GONE, "Login challenge expired");
  }

  private LoginResult completeLogin(UserAccount user) {
    user.clearLoginChallenge();
    user.recordSuccessfulLogin();
    String raw = randomToken();
    sessions.save(sessionFactory.create(new UserSessionFactory.SessionParams(user, crypto.sha256(raw))));
    return new LoginResult(raw, new AuthDtos.LoginResponse(user.getUsername(),
        user.getRoles().stream().map(Role::getName).sorted().toList()), null);
  }
  private void recordInvalidFactor(UserAccount user) {
    user.recordFailedAttempt();
    if (user.isLocked()) {
      user.clearLoginChallenge();
      throw locked();
    }
  }

  private ResponseStatusException locked() {
    return new ResponseStatusException(HttpStatus.LOCKED, "Account locked");
  }

  // Recupera la cuenta de una sesion autenticada. Actor: usuario con cookie vigente.
  public AuthDtos.LoginResponse currentSession(String rawToken) { if(rawToken==null||rawToken.isBlank()) throw unauthorized(); UserSession session=sessions.findUsableByTokenHash(crypto.sha256(rawToken),Instant.now()).orElseThrow(this::unauthorized); UserAccount user=session.getUser(); if(user.getStatus()!=UserStatus.ACTIVE||user.isLocked()) throw unauthorized(); return new AuthDtos.LoginResponse(user.getUsername(),user.getRoles().stream().map(Role::getName).sorted().toList()); }
  // Revoca la sesion al cerrar. Actor: usuario autenticado. Tecnica: marca revoked para invalidar cookie robada.
  public void logout(String rawToken) { sessions.findByTokenHash(crypto.sha256(rawToken)).ifPresent(session -> { session.revoke(); sessions.save(session); }); }
  // Genera token de recuperacion sin revelar si el correo existe. Actor: usuario sin acceso. Tecnica: respuesta identica exista o no.
  // Devuelve el token plano solo para validacion local. Tecnica: el hash queda en BD, el plano jamas se persiste.
  public Optional<String> requestRecovery(AuthDtos.RecoveryRequest request) { validateEmail(request.email()); Optional<UserAccount> target = users.findByEmailLookup(crypto.lookup(request.email())); if (target.isEmpty()) return Optional.empty(); String raw=randomToken(); resets.save(resetFactory.create(new PasswordResetTokenFactory.ResetParams(target.get(),crypto.sha256(raw)))); return Optional.of(raw); }
  // Cambia la contrasena con token usable. Actor: usuario con token de correo. Tecnica: consume el token de un solo uso.
  // Tambien desbloquea la cuenta. Tecnica: el token de correo prueba titularidad como un login exitoso.
  public void reset(AuthDtos.ResetRequest request) { validatePassword(request.password()); PasswordResetToken reset=resets.findByTokenHash(crypto.sha256(request.token())).filter(PasswordResetToken::isUsable).orElseThrow(this::unauthorized); UserAccount user=users.findForAssignment(reset.getUser().getId()).orElseThrow(this::unauthorized); user.changePassword(encoder.encode(request.password())); user.recordSuccessfulLogin(); reset.consume(); }
  // Busca por usuario o correo. Actor: sistema. Tecnica: usa lookup HMAC para correo cifrado.
  private Optional<UserAccount> findByIdentifier(String input) { return input.contains("@") ? users.findForLoginByEmailLookup(crypto.lookup(input)) : users.findForLoginByUsername(input.trim()); }
  // Valida dominio admitido. Actor: visitante. Tecnica: compara contra AuthPolicy centralizada.
  private void validateEmail(String email) { String[] pieces=email.trim().toLowerCase(Locale.ROOT).split("@",2); if(pieces.length!=2 || !AuthPolicy.ADMITTED_DOMAINS.contains(pieces[1])) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid email"); }
  // Valida fortaleza de clave. Actor: visitante/usuario. Tecnica: regex compartida con el frontend.
  private void validatePassword(String password) { if (!password.matches(AuthPolicy.PASSWORD_PATTERN)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Weak password"); }
  // Error 401 generico. Tecnica: no revela si el usuario existe.
  private ResponseStatusException unauthorized() { return new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Invalid credentials"); } private ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT,"Account already exists"); }
  // Genera token opaco no predecible. Tecnica: 32 bytes aleatorios en Base64Url sin relleno.
  private String randomToken() { byte[] bytes=new byte[AuthPolicy.TOKEN_BYTES]; random.nextBytes(bytes); return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
  public record LoginResult(String rawSessionToken, AuthDtos.LoginResponse response, List<String> retryCoordinates) { }
}
