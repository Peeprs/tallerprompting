package mx.portaltransporte.auth;
import jakarta.validation.constraints.*;
import java.util.List;
public final class AuthDtos {
 private AuthDtos() { }
 public record RegisterRequest(@NotBlank @Pattern(regexp="^[A-Za-z0-9._-]{4,40}$") String username, @NotBlank @Email String email, @NotBlank @Size(min=12,max=128) String password) { }
 public record LoginRequest(@NotBlank String identifier, @NotBlank String password) { }
 public record LoginChallenge(String challengeToken, List<String> coordinates, List<String> card, boolean keyFileEnabled, boolean canEnrollKeyFile) { }
 public record VerifyLoginRequest(@NotBlank @Pattern(regexp="[A-Za-z0-9_-]{43}") String challengeToken, @NotBlank @Pattern(regexp="[A-Za-z0-9]{3}") String code, @NotBlank @Pattern(regexp="[A-Za-z0-9]{3}") String secondCode, @Size(max=171) String publicKey, @Size(max=86) String proof) { }
 public record VerifyKeyFileRequest(@NotBlank @Pattern(regexp="[A-Za-z0-9_-]{43}") String challengeToken, @Size(max=171) String publicKey, @NotBlank @Size(max=86) String proof) { }
 public record RecoveryRequest(@NotBlank @Email String email) { }
 public record ResetRequest(@NotBlank String token, @NotBlank @Size(min=12,max=128) String password) { }
 public record LoginResponse(String displayName, List<String> roles) { }
}
