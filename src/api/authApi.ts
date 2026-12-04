import { clearCatalogCache } from './catalogCache';
// Actor: visitante sin cuenta y usuario sin acceso.
// Cliente HTTP de autenticacion. Tecnica: rutas relativas, sesion por cookie HttpOnly, timeout de 12 s.
import type { AuthResponse } from '../types';
import type { KeyFileProof } from '../utils/keyFile';
import { fetchWithTimeout } from './http';

// Ejecuta POST JSON con cookie incluida. Tecnica: centraliza red y error de red.
const post = (path: string, body: Record<string, string>) => fetchWithTimeout(`/api/v1/${path}`, {
  method: 'POST',
  credentials: 'include',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify(body)
});

const request = async <T>(path: string, body: Record<string, string>): Promise<T> => {
  const response = await post(path, body);
  if (response.status === 204) return undefined as T;
  if (!response.ok) {
    if (response.status === 423) throw new Error('ACCOUNT_LOCKED');
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.code ?? 'REQUEST_FAILED');
  }
  return response.json() as Promise<T>;
};

// Respuesta de solicitud de recuperacion. Tecnica: devToken solo existe en desarrollo.
export interface LoginChallenge { challengeToken: string; coordinates: [string, string] | null; card: string[] | null; keyFileEnabled: boolean; canEnrollKeyFile: boolean }

interface RecoveryRequestResponse { devToken?: string }

// Endpoints de autenticacion. Tecnica: sin ids ni tokens en URL.
export const authApi = {
  login: (identifier: string, password: string) => request<LoginChallenge>('auth/login', { identifier, password }),
  verifyLogin: async (challengeToken: string, code: string, secondCode: string, keyFile?: KeyFileProof):
    Promise<{ account: AuthResponse } | { coordinates: [string, string] }> => {
    const response = await post('auth/login/verify', { challengeToken, code, secondCode, ...keyFile });
    if (response.status === 423) throw new Error('ACCOUNT_LOCKED');
    if (response.status === 410) throw new Error('LOGIN_CHALLENGE_EXPIRED');
    if (response.status === 429) throw new Error('LOGIN_RATE_LIMITED');
    if (response.status === 422) {
      const retry = await response.json();
      if (retry.coordinates) return { coordinates: retry.coordinates };
      throw new Error('INVALID_KEY_FILE_PROOF');
    }
    if (!response.ok) throw new Error('REQUEST_FAILED');
    const account = await response.json() as AuthResponse;
    clearCatalogCache();
    return { account };
  },
  verifyKeyFile: async (challengeToken: string, proof: KeyFileProof, enroll: boolean): Promise<AuthResponse> => {
    const body: Record<string, string> = enroll ? { challengeToken, ...proof } : { challengeToken, proof: proof.proof };
    const response = await post('auth/login/keyfile', body);
    if (response.status === 423) throw new Error('ACCOUNT_LOCKED');
    if (response.status === 410) throw new Error('LOGIN_CHALLENGE_EXPIRED');
    if (response.status === 429) throw new Error('LOGIN_RATE_LIMITED');
    if (response.status === 422) throw new Error('INVALID_KEY_FILE_PROOF');
    if (!response.ok) throw new Error('REQUEST_FAILED');
    const account = await response.json() as AuthResponse;
    clearCatalogCache();
    return account;
  },
  logout: async () => { await request<void>('auth/logout', {}); clearCatalogCache(); },
  // Recupera la sesion vigente desde la cookie HttpOnly. Actor: usuario con cuenta.
  session: async (): Promise<AuthResponse | null> => {
    const response = await fetchWithTimeout('/api/v1/auth/session', { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error('REQUEST_FAILED');
    return response.json() as Promise<AuthResponse>;
  },
  // Registra visitante. Actor: visitante sin cuenta.
  register: (username: string, email: string, password: string) => request<LoginChallenge>('auth/register', { username, email, password }),
  // Solicita enlace de recuperacion. Actor: usuario sin acceso. Devuelve token solo en dev.
  requestRecovery: (email: string) => request<RecoveryRequestResponse>('auth/recovery/request', { email }),
  // Restablece clave con token de un solo uso. Actor: usuario con token de correo.
  resetPassword: (token: string, password: string) => request<void>('auth/recovery/reset', { token, password })
};
