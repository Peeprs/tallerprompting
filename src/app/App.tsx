import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthResponse, Notice, Screen } from '../types';
import { authApi, type LoginChallenge } from '../api/authApi';
import { AuthShell } from '../components/AuthShell';
import { LoginForm, type LoginDesign } from '../components/LoginForm';
import { RegisterForm } from '../components/RegisterForm';
import { RecoveryForm } from '../components/RecoveryForm';
import { NoticeModal } from '../components/NoticeModal';
import { Toast } from '../components/Toast';
import { Workspace } from './layouts/Workspace';
import { trackEvent } from '../telemetry';

const LOGIN_DESIGN_KEY = 'portal.loginDesign';

export function App() {
  const [loginDesign, setLoginDesign] = useState<LoginDesign>(() => {
    try {
      const saved = localStorage.getItem(LOGIN_DESIGN_KEY);
      return saved === 'classic' ? 'classic' : 'workshop';
    } catch { return 'workshop'; }
  });

  const changeLoginDesign = (design: LoginDesign) => {
    setLoginDesign(design);
    try { localStorage.setItem(LOGIN_DESIGN_KEY, design); }
    catch { /* La preferencia sigue activa durante la sesión de la página. */ }
  };
  const [screen, setScreen] = useState<Screen>('login');
  const [registrationChallenge, setRegistrationChallenge] = useState<LoginChallenge | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [toast, setToast] = useState<Notice | null>(null);
  const [account, setAccount] = useState<AuthResponse | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const previousAccount = useRef<AuthResponse | null>(null);
  const previousScreen = useRef<Screen | null>(null);
  const showNotice = useCallback((item: Notice) => {
    if (item.kind === 'error') {
      setToast(null);
      setNotice(item);
    } else setToast(item);
  }, []);
  const [loggingOut, setLoggingOut] = useState(false);
  const logout = async () => {
    setLoggingOut(true);
    trackEvent('auth.logout.requested');
    try {
      await authApi.logout();
      setAccount(null);
      setScreen('login');
      setNotice(null);
      showNotice({ kind: 'info', title: 'Sesión cerrada', message: 'Tu acceso se cerró correctamente.' });
    } catch {
      showNotice({ kind: 'error', title: 'No se pudo cerrar sesión', message: 'Comprueba tu conexión e inténtalo de nuevo.' });
    } finally { setLoggingOut(false); }
  };
  useEffect(() => {
    let active = true;
    void authApi.session()
      .then((session) => { if (active) setAccount(session); })
      .catch(() => { if (active) setAccount(null); })
      .finally(() => { if (active) setSessionReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 4500); return () => window.clearTimeout(timer); }, [toast]);
  // Navegación entre pantallas de acceso. Actor: sistema. Técnica: solo nombre de pantalla, sin datos del formulario.
  useEffect(() => { if (previousScreen.current === screen) return; previousScreen.current = screen; trackEvent('app.navigation', { screen }); }, [screen]);
  // Inicio y fin de sesión autenticada. Actor: sistema. Técnica: solo cantidad de roles, nunca el nombre del usuario.
  useEffect(() => {
    if (account) trackEvent('auth.session.started', { roles_count: account.roles.length });
    else if (previousAccount.current) trackEvent('auth.session.ended', { roles_count: previousAccount.current.roles.length });
    previousAccount.current = account;
  }, [account]);
  if (!sessionReady) return <AuthShell><div className="authCard" role="status" aria-live="polite">Comprobando sesión…</div></AuthShell>;
  if (account) return <><Workspace key={account.displayName} account={account} onNotice={showNotice} onLogout={() => void logout()} loggingOut={loggingOut} /><Toast notice={toast} /><NoticeModal notice={notice} onClose={() => setNotice(null)} /></>;
  return <>
    <AuthShell design={screen === 'login' ? loginDesign : 'classic'}>
      {screen === 'login' && <LoginForm initialChallenge={registrationChallenge} design={loginDesign} onDesignChange={changeLoginDesign} onNavigate={(next) => { setRegistrationChallenge(null); setScreen(next); }} onNotice={showNotice} onAuthenticated={(authenticated) => { setRegistrationChallenge(null); setAccount(authenticated); }} />}
      {screen === 'register' && <RegisterForm onRegistered={(challenge) => { setRegistrationChallenge(challenge); setScreen('login'); }} onBack={() => { setNotice(null); setScreen('login'); }} onNotice={showNotice} />}
      {screen === 'recovery' && <RecoveryForm onBack={() => setScreen('login')} onNotice={showNotice} />}
    </AuthShell>
    <Toast notice={toast} />
    <NoticeModal notice={notice} onClose={() => setNotice(null)} />
  </>;
}
