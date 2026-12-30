import { generateKeyPairSync } from 'node:crypto';
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { createServiceAuth, servicePublicKey } from '../src/service-auth.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const otherKeys = generateKeyPairSync('ed25519');
const apiKey = 'service-example-key-for-unit-test';
const audience = 'cinema-payment';
const now = () => Math.floor(Date.now() / 1000);

function sign({ key = privateKey, alg = 'EdDSA', claims = {} } = {}) {
  const payload = {
    iss: 'cinema-core', aud: audience, scope: 'payments:create payments:refund',
    iat: now(), exp: now() + 60, ...claims,
  };
  return new SignJWT(payload).setProtectedHeader({ alg }).sign(key);
}

function verify(token, { key = apiKey, options } = {}) {
  const headers = { 'x-service-api-key': key, authorization: token && `Bearer ${token}` };
  const authenticate = createServiceAuth({ apiKey, publicKey, audience, ...options });
  return authenticate({ get: (name) => headers[name.toLowerCase()] });
}

describe('D4 service authentication', () => {
  it('returns the granted scopes for a valid API key and token', async () => {
    await expect(verify(await sign())).resolves.toEqual(new Set(['payments:create', 'payments:refund']));
  });

  it.each([
    ['another audience', () => sign({ claims: { aud: 'cinema-notification' } })],
    ['another issuer', () => sign({ claims: { iss: 'someone-else' } })],
    ['an expired token', () => sign({ claims: { iat: now() - 70, exp: now() - 10 } })],
    ['a lifetime longer than 60 seconds', () => sign({ claims: { iat: now() - 120, exp: now() + 3600 } })],
    ['a missing exp claim', () => sign({ claims: { exp: undefined } })],
    ['a missing iat claim', () => sign({ claims: { iat: undefined } })],
    ['another signing key', () => sign({ key: otherKeys.privateKey })],
    ['a symmetric algorithm', () => sign({
      alg: 'HS256', key: publicKey.export({ format: 'der', type: 'spki' }),
    })],
    ['a malformed token', () => 'not.a.token'],
    ['a missing token', () => undefined],
  ])('rejects %s', async (_name, token) => {
    await expect(verify(await token())).resolves.toBeNull();
  });

  it('requires both credentials and fails closed when the service is not configured', async () => {
    const token = await sign();
    await expect(verify(token, { key: 'wrong' })).resolves.toBeNull();
    await expect(verify(token, { key: undefined, options: { apiKey: undefined } })).resolves.toBeNull();
    await expect(verify(token, { options: { apiKey: undefined } })).resolves.toBeNull();
    await expect(verify(token, { options: { publicKey: undefined } })).resolves.toBeNull();
  });

  it('accepts only an Ed25519 public key in configuration', () => {
    const encode = (key, type) => key.export({ format: 'der', type }).toString('base64');
    expect(servicePublicKey.parse(encode(publicKey, 'spki')).asymmetricKeyType).toBe('ed25519');
    expect(servicePublicKey.parse('')).toBeUndefined();
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    for (const value of ['invalid', encode(privateKey, 'pkcs8'), encode(rsa.publicKey, 'spki')]) {
      expect(servicePublicKey.safeParse(value).success).toBe(false);
    }
  });
});
