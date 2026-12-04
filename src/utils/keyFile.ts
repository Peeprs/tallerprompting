const FORMAT = 'portal-transporte-keyfile-v1';
const PURPOSE = 'portal-transporte:keyfile:v1:';
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGNATURE = { name: 'ECDSA', hash: 'SHA-256' };
export const MAX_KEY_FILE_SIZE = 2048;

export interface KeyFileProof { publicKey: string; proof: string }

function encode(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('INVALID_KEY_FILE');
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), character => character.charCodeAt(0));
}

function subtleCrypto() {
  if (!window.crypto?.subtle) throw new Error('KEY_FILE_REQUIRES_HTTPS');
  return window.crypto.subtle;
}

export async function downloadKeyFile() {
  const subtle = subtleCrypto();
  const pair = await subtle.generateKey(ALGORITHM, true, ['sign', 'verify']);
  const publicKey = encode(await subtle.exportKey('spki', pair.publicKey));
  const privateKey = encode(await subtle.exportKey('pkcs8', pair.privateKey));
  const file = new Blob([JSON.stringify({ format: FORMAT, publicKey, privateKey })], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'portal-transporte.key';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function signWithKeyFile(file: File | null, challenge: string): Promise<KeyFileProof> {
  if (!file || !file.size || file.size > MAX_KEY_FILE_SIZE) throw new Error('INVALID_KEY_FILE');
  const subtle = subtleCrypto();
  try {
    const data = JSON.parse(await file.text());
    if (data?.format !== FORMAT || typeof data.publicKey !== 'string' || typeof data.privateKey !== 'string'
        || data.publicKey.length !== 122) throw new Error('INVALID_KEY_FILE');
    const key = await subtle.importKey('pkcs8', decode(data.privateKey), ALGORITHM, false, ['sign']);
    const verifier = await subtle.importKey('spki', decode(data.publicKey), ALGORITHM, false, ['verify']);
    const message = new TextEncoder().encode(PURPOSE + challenge);
    const signature = await subtle.sign(SIGNATURE, key, message);
    if (!await subtle.verify(SIGNATURE, verifier, signature, message)) throw new Error('INVALID_KEY_FILE');
    return { publicKey: data.publicKey, proof: encode(signature) };
  } catch {
    throw new Error('INVALID_KEY_FILE');
  }
}
