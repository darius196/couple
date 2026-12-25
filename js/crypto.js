// Schlüssel und Verschlüsselung. Reine Funktionen, laufen im Browser und in Node.
const te = new TextEncoder(), td = new TextDecoder(), subtle = globalThis.crypto.subtle;
export const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
export const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const toB64u = u8 => toB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64u = s => fromB64(s.replace(/-/g, '+').replace(/_/g, '/'));
export const newDataKey = () => toB64u(crypto.getRandomValues(new Uint8Array(32)));

export const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
export const makeKey = ({ r, t, k, m }) => 'bby1.' + toB64u(te.encode(JSON.stringify({ v: 1, r, t, k, m })));
// Wirft immer dieselbe Meldung, damit nie ein Teil des Schlüssels in einem Fehler landet
export function parseKey(text) {
  try {
    const s = String(text).replace(/\s+/g, '');
    if (!s.startsWith('bby1.')) throw 0;
    const o = JSON.parse(td.decode(fromB64u(s.slice(5))));
    if (o.v !== 1 || !REPO.test(o.r) || typeof o.t !== 'string' || !o.t || !['blue', 'orange'].includes(o.m) || fromB64u(o.k).length !== 32) throw 0;
    return { r: o.r, t: o.t, k: o.k, m: o.m };
  } catch { throw new Error('Das ist kein vollständiger DUO-Schlüssel. Er beginnt mit „bby1.“ und muss ganz kopiert sein.'); }
}

const keys = new Map();
const aes = k => { if (!keys.has(k)) keys.set(k, subtle.importKey('raw', fromB64u(k), 'AES-GCM', false, ['encrypt', 'decrypt'])); return keys.get(k); };
const pipe = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
export const seal = async (k, path, value) => sealBytes(k, path, await pipe(te.encode(JSON.stringify(value)), new CompressionStream('gzip')));
export async function unseal(k, path, bytes) { return JSON.parse(td.decode(await pipe(await unsealBytes(k, path, bytes), new DecompressionStream('gzip')))); }
export async function sealBytes(k, path, plain) { // auch für Aufnahmen
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(path) }, await aes(k), plain));
  const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12);
  return out;
}
export async function unsealBytes(k, path, bytes) {
  return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: te.encode(path) }, await aes(k), bytes.subarray(12)));
}
