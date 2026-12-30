import { generateKeyPairSync } from 'node:crypto';
import { jwtVerify } from 'jose';
import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { signServiceToken } from '../../src/service-token.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const encode = (key, type) => key.export({ format: 'der', type }).toString('base64');
const env = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://postgres:secret@localhost:5432/cinema_test',
  JWT_ACCESS_SECRET: 'a_very_secure_secret_key_at_least_32_bytes',
  JWT_ISSUER: 'cinema-api',
  JWT_AUDIENCE: 'cinema-web',
  CORS_ORIGINS: 'http://localhost:5173',
};

describe('D4 service token', () => {
  it('signs a 60-second EdDSA token for one audience and scope', async () => {
    const claims = { audience: 'cinema-payment', scope: 'payments:create' };
    const token = await signServiceToken(privateKey, claims);
    const { payload, protectedHeader } = await jwtVerify(token, publicKey);
    expect(protectedHeader.alg).toBe('EdDSA');
    expect(payload).toMatchObject({ iss: 'cinema-core', aud: claims.audience, scope: claims.scope });
    expect(payload.exp - payload.iat).toBe(60);
    expect(payload.jti).toEqual(expect.any(String));
  });

  it('loads the Ed25519 private key from the environment', () => {
    const config = parseEnv({ ...env, SERVICE_AUTH_PRIVATE_KEY: encode(privateKey, 'pkcs8') });
    expect(config.SERVICE_AUTH_PRIVATE_KEY.equals(privateKey)).toBe(true);
    expect(parseEnv({ ...env, SERVICE_AUTH_PRIVATE_KEY: '', PAYMENT_WEBHOOK_SECRET: '' }))
      .toMatchObject({ SERVICE_AUTH_PRIVATE_KEY: undefined, PAYMENT_WEBHOOK_SECRET: undefined });
  });

  it('rejects other keys without disclosing them', () => {
    const value = encode(publicKey, 'spki');
    let error;
    try {
      parseEnv({ ...env, SERVICE_AUTH_PRIVATE_KEY: value });
    } catch (caught) {
      error = caught;
    }
    expect(error.fieldErrors.SERVICE_AUTH_PRIVATE_KEY).toHaveLength(1);
    expect(error.message).not.toContain(value);
  });
});
