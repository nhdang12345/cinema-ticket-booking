import { jwtVerify, SignJWT } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import {
  generateRefreshToken,
  generateVerificationToken,
  hashRefreshToken,
  hashToken,
  signAccessToken,
} from '../../src/modules/auth/auth.tokens.js';

const config = {
  JWT_ACCESS_SECRET: 'unit_test_secret_key_at_least_32_bytes_long',
  JWT_ISSUER: 'cinema-api',
  JWT_AUDIENCE: 'cinema-web',
  JWT_ACCESS_TTL_SECONDS: 900,
};

const sampleUser = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  role: 'customer',
  cinema_id: null,
};

describe('auth.tokens (JWT & Refresh Token)', () => {
  it('ký access token HS256 hợp lệ với sub, role, iss, aud, exp', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let token;
    try {
      token = await signAccessToken(sampleUser, config);
    } finally {
      vi.useRealTimers();
    }
    const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
    const { payload, protectedHeader } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      issuer: config.JWT_ISSUER,
      audience: config.JWT_AUDIENCE,
    });
    expect(protectedHeader.alg).toBe('HS256');
    expect(payload.sub).toBe(sampleUser.id);
    expect(payload.role).toBe('customer');
    expect(payload.exp - payload.iat).toBe(900);
  });

  it('từ chối token bị sửa payload', async () => {
    const token = await signAccessToken(sampleUser, config);
    const [header, , sig] = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: sampleUser.id, role: 'admin', iss: config.JWT_ISSUER, aud: config.JWT_AUDIENCE }),
    ).toString('base64url');
    const tampered = `${header}.${tamperedPayload}.${sig}`;
    const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);

    await expect(
      jwtVerify(tampered, key, {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
      }),
    ).rejects.toThrow();
  });

  it('từ chối token đã hết hạn', async () => {
    const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
    const expired = await new SignJWT({ role: 'customer' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(sampleUser.id)
      .setIssuer(config.JWT_ISSUER)
      .setAudience(config.JWT_AUDIENCE)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(key);

    await expect(
      jwtVerify(expired, key, {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
      }),
    ).rejects.toThrow();
  });

  it('từ chối token alg: none', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: sampleUser.id,
        role: 'admin',
        iss: config.JWT_ISSUER,
        aud: config.JWT_AUDIENCE,
        exp: Math.floor(Date.now() / 1000) + 900,
      }),
    ).toString('base64url');
    const unsigned = `${header}.${payload}.`;
    const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);

    await expect(
      jwtVerify(unsigned, key, {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
      }),
    ).rejects.toThrow();
  });

  it('từ chối token ký bằng HS512 khi chỉ cho phép HS256', async () => {
    const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
    const hs512 = await new SignJWT({ role: 'customer' })
      .setProtectedHeader({ alg: 'HS512' })
      .setSubject(sampleUser.id)
      .setIssuer(config.JWT_ISSUER)
      .setAudience(config.JWT_AUDIENCE)
      .setExpirationTime('15m')
      .sign(key);

    await expect(
      jwtVerify(hs512, key, {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
      }),
    ).rejects.toThrow();
  });

  it('từ chối token sai issuer (iss)', async () => {
    const token = await signAccessToken(sampleUser, { ...config, JWT_ISSUER: 'other-issuer' });
    const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);

    await expect(
      jwtVerify(token, key, {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
      }),
    ).rejects.toThrow();
  });

  it('từ chối token sai audience (aud)', async () => {
    const token = await signAccessToken(sampleUser, { ...config, JWT_AUDIENCE: 'other-aud' });
    const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);

    await expect(
      jwtVerify(token, key, {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
      }),
    ).rejects.toThrow();
  });

  it('từ chối token ký bằng khóa khác', async () => {
    const token = await signAccessToken(sampleUser, config);
    const wrongKey = new TextEncoder().encode('wrong_secret_key_at_least_32_bytes_long!!');

    await expect(
      jwtVerify(token, wrongKey, {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
      }),
    ).rejects.toThrow();
  });

  it('generateRefreshToken tạo chuỗi ngẫu nhiên 48 byte (64 ký tự base64url) khác nhau mỗi lần', () => {
    const t1 = generateRefreshToken();
    const t2 = generateRefreshToken();
    expect(t1).toHaveLength(64);
    expect(t2).toHaveLength(64);
    expect(t1).not.toBe(t2);
  });

  it('hashRefreshToken tạo mã băm SHA-256 hex 64 ký tự nhất quán', () => {
    const raw = generateRefreshToken();
    const h1 = hashRefreshToken(raw);
    const h2 = hashRefreshToken(raw);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(raw);
  });

  it('generateVerificationToken tạo chuỗi base64url 32 byte và hashToken băm SHA-256 nhất quán', () => {
    const t1 = generateVerificationToken();
    const t2 = generateVerificationToken();
    expect(t1).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(t1).not.toBe(t2);
    expect(hashToken(t1)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(t1)).toBe(hashToken(t1));
  });
});
