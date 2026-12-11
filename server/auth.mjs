import { createHash, createPublicKey, randomBytes, scrypt, timingSafeEqual, verify } from 'node:crypto';
import { promisify } from 'node:util';
import { fail } from './validation.mjs';

const derive = promisify(scrypt);
export const token = () => randomBytes(32).toString('base64url');
export const hash = (value) => createHash('sha256').update(value).digest('base64url');
// Passwords are stored as scrypt hashes with a random salt, never as plain text.
export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64url')}$${(await derive(password, salt, 64)).toString('base64url')}`;
}
export async function checkPassword(password, stored) {
  const [kind, salt, key] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const actual = await derive(password, Buffer.from(salt, 'base64url'), expected.length);
  return timingSafeEqual(actual, expected);
}

export function googleAuth({ origin, clientId, clientSecret, request = fetch }) {
  const callback = `${origin}/auth/google/callback`;
  let keys, expires = 0;
  const ready = Boolean(clientId && clientSecret);
  async function json(url, options) {
    const response = await request(url, { ...options, signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (!response.ok) throw new Error('Google authentication request failed');
    return response.json();
  }
  return {
    ready,
    start({ state, nonce, verifier }) {
      if (!ready) fail('Google sign-in is not configured on this server.', 503);
      return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: clientId, redirect_uri: callback, response_type: 'code', scope: 'openid',
        state, nonce, code_challenge: hash(verifier), code_challenge_method: 'S256',
      });
    },
    async finish(code, flow) {
      const result = await json('https://oauth2.googleapis.com/token', {
        method: 'POST', body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret,
          redirect_uri: callback, grant_type: 'authorization_code', code_verifier: flow.verifier }),
      });
      const invalid = () => fail('Google did not return a valid identity.', 401);
      if (typeof result.id_token !== 'string' || result.id_token.length > 12000) invalid();
      const parts = result.id_token.split('.');
      if (parts.length !== 3 || parts.some(part => !/^[\w-]+$/.test(part))) invalid();
      const decode = i => JSON.parse(Buffer.from(parts[i], 'base64url'));
      const header = decode(0);
      if (header.alg !== 'RS256' || typeof header.kid !== 'string') invalid();
      if (!keys || Date.now() >= expires || (!keys.some(k => k.kid === header.kid) && expires - Date.now() < 29 * 60000)) {
        keys = (await json('https://www.googleapis.com/oauth2/v3/certs')).keys;
        expires = Date.now() + 30 * 60000;
      }
      const jwk = keys.find(k => k.kid === header.kid && k.kty === 'RSA' && k.use === 'sig');
      if (!jwk || !verify('RSA-SHA256', Buffer.from(parts.slice(0, 2).join('.')), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'))) invalid();
      const c = decode(1), now = Date.now() / 1000;
      if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) || c.aud !== clientId ||
          (c.azp !== undefined && c.azp !== clientId) || !Number.isInteger(c.exp) || c.exp <= now ||
          !Number.isInteger(c.iat) || c.iat > now + 60 || c.nonce !== flow.nonce ||
          typeof c.sub !== 'string' || !c.sub || c.sub.length > 255) invalid();
      return c.sub;
    },
  };
}
