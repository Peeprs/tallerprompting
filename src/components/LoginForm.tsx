import { useState } from 'react';
import { authApi, type LoginChallenge } from '../api/authApi';
import type { AuthResponse, FieldErrors, Notice } from '../types';
import { validateLogin, focusInvalidField } from '../utils/validation';
import { FormField } from './FormField';

export type LoginDesign = 'workshop' | 'classic';

interface Props { initialChallenge?: LoginChallenge | null; design: LoginDesign; onDesignChange: (design: LoginDesign) => void; onNavigate: (screen: 'register' | 'recovery') => void; onNotice: (notice: Notice) => void; onAuthenticated: (response: AuthResponse) => void; }

export function LoginForm({ initialChallenge = null, design, onDesignChange, onNavigate, onNotice, onAuthenticated }: Props) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [challenge, setChallenge] = useState<LoginChallenge | null>(initialChallenge);
  const [authenticatorCode, setAuthenticatorCode] = useState('');
  const [authenticatorError, setAuthenticatorError] = useState('');

  const restartLogin = () => {
    setChallenge(null);
    setAuthenticatorCode('');
    setAuthenticatorError('');
  };

  const verifyAuthenticator = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!challenge || pending) return;
    if (!/^[0-9]{6}$/.test(authenticatorCode)) {
      setAuthenticatorError('Escribe los seis dígitos de tu aplicación autenticadora.');
      event.currentTarget.querySelector('input')?.focus();
      return;
    }
    setAuthenticatorError('');
    setPending(true);
    try {
      const account = await authApi.verifyLogin(challenge.challengeToken, authenticatorCode);
      onAuthenticated(account);
      onNotice({ kind: 'success', title: 'Acceso correcto', message: 'Tu sesión se ha iniciado de forma segura.' });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'LOGIN_CHALLENGE_EXPIRED') {
        restartLogin();
        onNotice({ kind: 'error', title: 'Verificación finalizada', message: 'Vuelve a ingresar tus credenciales. Si agotaste los intentos, espera 15 minutos.' });
      } else if (code === 'INVALID_AUTHENTICATOR_CODE') {
        setAuthenticatorError('El código no es válido o ya se usó. Escribe el siguiente código de tu aplicación.');
        setAuthenticatorCode('');
      } else if (code === 'LOGIN_RATE_LIMITED') {
        setAuthenticatorError('Demasiados intentos. Espera un momento y vuelve a intentarlo.');
      } else {
        setAuthenticatorError('No pudimos verificar el código. Comprueba tu conexión e inténtalo de nuevo.');
      }
    } finally {
      setPending(false);
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const nextErrors = validateLogin(identifier, password);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) { focusInvalidField(event.currentTarget); return; }
    setPending(true);
    try {
      setChallenge(await authApi.login(identifier.trim(), password));
      setPassword('');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      const network = code === 'NETWORK_UNAVAILABLE';
      const timeout = code === 'REQUEST_TIMEOUT';
      const session = code === 'SESSION_NOT_RESTORED';
      onNotice({
        kind: 'error',
        title: network ? 'No hay conexión' : timeout ? 'Tiempo de espera agotado' : session ? 'No se conservó la sesión' : 'No fue posible iniciar sesión',
        message: network ? 'Verifica tu conexión a internet e inténtalo nuevamente.' : timeout ? 'El servidor tardó en responder. Comprueba tu conexión e inténtalo de nuevo.' : session ? 'La cookie de acceso no quedó disponible. Revisa que frontend y backend usen el mismo host y vuelve a intentarlo.' : 'Los datos no son válidos o tu cuenta no puede acceder.'
      });
    } finally { setPending(false); }
  };

  if (challenge) return <div className="authCard">
    <header>
      <h2>{challenge.setupQr ? 'Configura la verificación en dos pasos' : 'Verifica tu identidad'}</h2>
      <p>{challenge.setupQr ? 'Escanea el QR con tu aplicación autenticadora y escribe el código que aparece.' : 'Escribe el código de tu aplicación autenticadora.'}</p>
    </header>
    {challenge.setupQr && <img src={challenge.setupQr} width={232} height={232} style={{ display: 'block', maxWidth: '100%', height: 'auto', marginInline: 'auto' }} alt="Código QR para configurar la aplicación autenticadora" />}
    <form noValidate onSubmit={verifyAuthenticator}>
      <div className={`field ${authenticatorError ? 'hasError' : ''}`}>
        <label htmlFor="authenticatorCode">Código de seis dígitos</label>
        <div className="inputShell">
          <input id="authenticatorCode" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={authenticatorCode} onChange={(event) => setAuthenticatorCode(event.target.value.replace(/[^0-9]/g, ''))}
            aria-invalid={Boolean(authenticatorError)} aria-describedby={authenticatorError ? 'authenticatorError' : undefined}
            readOnly={pending} autoFocus />
        </div>
        {authenticatorError && <small className="fieldError" id="authenticatorError" role="alert">{authenticatorError}</small>}
      </div>
      <button className="primaryButton fullWidth" disabled={pending}>{pending ? 'Verificando…' : 'Verificar código'}</button>
      <button type="button" className="textButton" disabled={pending} onClick={restartLogin}>Volver al inicio de sesión</button>
    </form>
  </div>;

  return <div className="authCard">
    <header>{design === 'classic' && <p className="eyebrow">Bienvenido</p>}<h2>Inicia sesión</h2><p>Ingresa con las credenciales asignadas a tu cuenta.</p></header>
    <form noValidate onSubmit={submit}>
      {Object.keys(errors).length > 0 && <p className="fieldError" role="alert">Revisa los campos marcados.</p>}
      <FormField id="identifier" label="Usuario o correo electrónico" value={identifier} onChange={setIdentifier} error={errors.identifier} autoComplete="username" />
      <FormField id="password" label="Contraseña" value={password} onChange={setPassword} error={errors.password} type="password" autoComplete="current-password" />
      <button type="button" className="textButton alignRight" onClick={() => onNavigate('recovery')}>¿Olvidaste tu contraseña?</button>
      <button className="primaryButton fullWidth" disabled={pending}>{pending ? 'Verificando acceso…' : 'Ingresar al sistema'}</button>
    </form>
    <footer>¿Aún no tienes cuenta? <button className="inlineButton" onClick={() => onNavigate('register')}>Solicitar registro</button></footer>
    <label className="loginDesignSwitch">
      Diseño de acceso
      <select value={design} onChange={(event) => onDesignChange(event.target.value as LoginDesign)}>
        <option value="workshop">Taller</option>
        <option value="classic">Original</option>
      </select>
    </label>
  </div>;
}
