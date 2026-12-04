import { useState } from 'react';
import { authApi, type LoginChallenge } from '../api/authApi';
import type { AuthResponse, FieldErrors, Notice } from '../types';
import { validateLogin, focusInvalidField } from '../utils/validation';
import { downloadKeyFile, signWithKeyFile, MAX_KEY_FILE_SIZE } from '../utils/keyFile';
import { FileDropzone } from './ImageDropzone';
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
  const [secondCode, setSecondCode] = useState('');
  const [method, setMethod] = useState<'grid' | 'keyfile' | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [authenticatorError, setAuthenticatorError] = useState('');

  const restartLogin = () => {
    setChallenge(null);
    setMethod(null);
    setKeyFile(null);
    setAuthenticatorCode('');
    setSecondCode('');
    setAuthenticatorError('');
  };

  const canUseKeyFile = challenge && (challenge.keyFileEnabled || challenge.canEnrollKeyFile);
  const selectedMethod = method ?? (challenge?.coordinates && canUseKeyFile ? null : challenge?.coordinates ? 'grid' : 'keyfile');

  const enrollingWithGrid = Boolean(challenge && selectedMethod === 'keyfile' && !challenge.keyFileEnabled
    && challenge.coordinates && !challenge.card);
  const requiresCoordinates = selectedMethod === 'grid' || enrollingWithGrid;

  const selectKeyFile = (files: File[]) => {
    const file = files[0];
    if (files.length !== 1 || !file || !/\.key$/i.test(file.name) || file.size === 0 || file.size > MAX_KEY_FILE_SIZE) {
      setKeyFile(null);
      setAuthenticatorError('Selecciona un solo archivo .key del portal, de hasta 2 KB.');
      return;
    }
    setKeyFile(file);
    setAuthenticatorError('');
  };

  const generateKeyFile = async () => {
    setPending(true);
    setAuthenticatorError('');
    setKeyFile(null);
    try {
      await downloadKeyFile();
    } catch {
      setAuthenticatorError('No pudimos generar la llave. Abre el portal mediante HTTPS y vuelve a intentarlo.');
    } finally {
      setPending(false);
    }
  };

  const verifyAuthenticator = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!challenge || !selectedMethod || pending) return;
    const gridFormat = /^[A-Za-z0-9]{3}$/;
    if (requiresCoordinates && (!gridFormat.test(authenticatorCode) || !gridFormat.test(secondCode))) {
      setAuthenticatorError('Escribe tres caracteres por coordenada.');
      event.currentTarget.querySelector('input')?.focus();
      return;
    }
    setAuthenticatorError('');
    setPending(true);
    try {
      const proof = selectedMethod === 'keyfile'
        ? await signWithKeyFile(keyFile, challenge.challengeToken)
        : undefined;
      const result = selectedMethod === 'keyfile' && !enrollingWithGrid && proof
        ? { account: await authApi.verifyKeyFile(challenge.challengeToken, proof, !challenge.keyFileEnabled) }
        : await authApi.verifyLogin(challenge.challengeToken, authenticatorCode, secondCode, proof);
      if ('coordinates' in result) {
        setChallenge({ ...challenge, coordinates: result.coordinates });
        setAuthenticatorCode('');
        setSecondCode('');
        setAuthenticatorError('Los códigos no coinciden. Consulta el nuevo par de coordenadas.');
        return;
      }
      onAuthenticated(result.account);
      onNotice({ kind: 'success', title: 'Acceso correcto', message: 'Tu sesión se ha iniciado de forma segura.' });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'ACCOUNT_LOCKED') {
        restartLogin();
        onNotice({ kind: 'error', title: 'Cuenta bloqueada', message: 'Alcanzaste el límite de cinco intentos fallidos. Vuelve a intentarlo en 15 minutos.' });
      } else if (code === 'LOGIN_CHALLENGE_EXPIRED') {
        restartLogin();
        onNotice({ kind: 'error', title: 'Verificación finalizada', message: 'El reto ya no es válido. Vuelve a ingresar tus credenciales.' });
      } else if (code === 'INVALID_KEY_FILE' || code === 'INVALID_KEY_FILE_PROOF') {
        setAuthenticatorError('Selecciona el archivo de llave válido para esta cuenta.');
      } else if (code === 'KEY_FILE_REQUIRES_HTTPS') {
        setAuthenticatorError('Abre el portal mediante HTTPS para usar tu archivo de llave.');
      } else if (code === 'LOGIN_RATE_LIMITED') {
        setAuthenticatorError('Demasiados intentos. Espera un momento y vuelve a intentarlo.');
      } else {
        setAuthenticatorError('No pudimos verificar el segundo factor. Comprueba tu conexión e inténtalo de nuevo.');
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
      if (code === 'ACCOUNT_LOCKED') {
        onNotice({ kind: 'error', title: 'Cuenta bloqueada', message: 'Espera 15 minutos antes de volver a intentar el acceso.' });
        return;
      }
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

  if (challenge && !selectedMethod) return <div className="authCard">
    <header><h2>Elige tu segundo factor</h2></header>
    <div className="factorOptions">
      <button type="button" className="primaryButton fullWidth" onClick={() => setMethod('grid')}>Tarjeta de Coordenadas</button>
      <button type="button" className="primaryButton fullWidth" onClick={() => setMethod('keyfile')}>{challenge.keyFileEnabled || challenge.card ? 'Archivo de llave' : 'Configurar archivo de llave'}</button>
    </div>
    <button type="button" className="textButton" onClick={restartLogin}>Volver al inicio de sesión</button>
  </div>;

  if (challenge) return <div className="authCard">
    <header>
      <h2>{selectedMethod === 'grid' ? 'Tarjeta de Coordenadas' : 'Archivo de llave'}</h2>
      <p>{selectedMethod === 'keyfile'
        ? challenge.keyFileEnabled ? 'Selecciona el archivo de llave de tu cuenta.'
          : enrollingWithGrid ? 'Confirma tus coordenadas actuales para vincular el archivo de llave a tu cuenta.'
          : 'Descarga tu llave y selecciona el archivo descargado para confirmar el alta.'
        : challenge.card ? 'Guarda una copia de tu tarjeta y confirma las dos coordenadas indicadas.' : 'Consulta tu tarjeta e ingresa los códigos solicitados.'}</p>
    </header>
    {selectedMethod === 'grid' && challenge.card && <table className="coordinateCard" aria-label="Tarjeta de Coordenadas">
      <thead><tr><td />{Array.from('ABCDE', column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{Array.from({ length: 5 }, (_, row) => <tr key={row}>
        <th scope="row">{row + 1}</th>
        {challenge.card?.slice(row * 5, (row + 1) * 5).map((value, column) => <td key={column}>{value}</td>)}
      </tr>)}</tbody>
    </table>}
    <form noValidate onSubmit={verifyAuthenticator}>
      {requiresCoordinates && challenge.coordinates && <>
      <div className={`field ${authenticatorError ? 'hasError' : ''}`}>
        <label htmlFor="authenticatorCode">{challenge.coordinates[0]}</label>
        <div className="inputShell">
          <input id="authenticatorCode" type="text"
            autoComplete="off" maxLength={3}
            value={authenticatorCode} onChange={(event) => setAuthenticatorCode(event.target.value.replace(/[^A-Za-z0-9]/g, ''))}
            aria-invalid={Boolean(authenticatorError)} aria-describedby={authenticatorError ? 'authenticatorError' : undefined}
            readOnly={pending} autoFocus />
        </div>
      </div>
      <div className={`field ${authenticatorError ? 'hasError' : ''}`}>
        <label htmlFor="secondCoordinateCode">{challenge.coordinates[1]}</label>
        <div className="inputShell">
          <input id="secondCoordinateCode" type="text" autoComplete="off" maxLength={3}
            value={secondCode} onChange={(event) => setSecondCode(event.target.value.replace(/[^A-Za-z0-9]/g, ''))}
            aria-invalid={Boolean(authenticatorError)} aria-describedby={authenticatorError ? 'authenticatorError' : undefined}
            readOnly={pending} />
        </div>
      </div>
      </>}
      {selectedMethod === 'keyfile' && <div className="field">
        {!challenge.keyFileEnabled && <button type="button" className="textButton" disabled={pending} onClick={() => void generateKeyFile()}>Descargar archivo de llave</button>}
        <FileDropzone label={keyFile?.name ?? 'Archivo de llave (.key)'} hint={keyFile ? 'Archivo seleccionado. Suelta otro para reemplazarlo.' : 'Selecciona el archivo .key emitido por el portal.'}
          onFiles={selectKeyFile} icon="file" accept=".key" disabled={pending} />
      </div>}
      {authenticatorError && <small className="fieldError" id="authenticatorError" role="alert">{authenticatorError}</small>}
      <button className="primaryButton fullWidth" disabled={pending || (selectedMethod === 'keyfile' && !keyFile)}>{pending ? 'Verificando…' : 'Verificar'}</button>
      {challenge.coordinates && canUseKeyFile && <button type="button" className="textButton" disabled={pending} onClick={() => {
        setMethod(null); setKeyFile(null); setAuthenticatorError('');
      }}>Elegir otro método</button>}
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
