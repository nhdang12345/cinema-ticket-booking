import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const baseEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://postgres:secret@localhost:5432/cinema_test',
  JWT_ACCESS_SECRET: 'a_very_secure_secret_key_at_least_32_bytes',
  JWT_ISSUER: 'cinema-api',
  JWT_AUDIENCE: 'cinema-web',
  CORS_ORIGINS: 'http://localhost:5173,http://localhost:8080',
};

describe('config/env', () => {
  it('chấp nhận cấu hình hợp lệ với DATABASE_URL và gán giá trị mặc định', () => {
    const cfg = parseEnv(baseEnv);
    expect(cfg.PORT).toBe(4000);
    expect(cfg.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(cfg.JWT_REFRESH_TTL_DAYS).toBe(7);
    expect(cfg.REFRESH_COOKIE_PATH).toBe('/api/auth');
    expect(cfg.BCRYPT_COST).toBe(10);
    expect(cfg.REQUIRE_EMAIL_VERIFICATION).toBe(false);
    expect(cfg.COOKIE_SECURE).toBe(false);
  });

  it('tạo DATABASE_URL từ các biến POSTGRES_* khi thiếu DATABASE_URL', () => {
    const { DATABASE_URL: _, ...rest } = baseEnv;
    const cfg = parseEnv({
      ...rest,
      POSTGRES_USER: 'pguser',
      POSTGRES_PASSWORD: 'pgpassword',
      POSTGRES_HOST: 'db',
      POSTGRES_PORT: '5432',
      POSTGRES_DB: 'cinema_core',
    });
    expect(cfg.DATABASE_URL).toBe('postgres://pguser:pgpassword@db:5432/cinema_core');
  });

  it('từ chối khi thiếu JWT_ACCESS_SECRET', () => {
    const { JWT_ACCESS_SECRET: _, ...rest } = baseEnv;
    expect(() => parseEnv(rest)).toThrow();
  });

  it('từ chối khi JWT_ACCESS_SECRET ngắn hơn 32 byte', () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        JWT_ACCESS_SECRET: 'short_secret_31_bytes_123456789',
      }),
    ).toThrow(/32 byte/);
  });

  it('không làm lộ giá trị bí mật trong thông báo lỗi', () => {
    const secretVal = 'super_secret_leaked_value';
    let caught;
    try {
      parseEnv({
        ...baseEnv,
        JWT_ACCESS_SECRET: secretVal,
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(caught.message).not.toContain(secretVal);
  });

  it('từ chối CORS_ORIGINS chứa "*"', () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        CORS_ORIGINS: 'http://localhost:5173,*',
      }),
    ).toThrow(/CORS_ORIGINS/);
  });

  it('từ chối CORS_ORIGINS chứa URL không hợp lệ', () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        CORS_ORIGINS: 'not-a-url',
      }),
    ).toThrow(/CORS_ORIGINS/);
  });

  it('tách và trim danh sách CORS_ORIGINS đúng cách', () => {
    const cfg = parseEnv({
      ...baseEnv,
      CORS_ORIGINS: ' http://localhost:5173 , https://cinema.example.com ',
    });
    expect(cfg.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://cinema.example.com']);
  });

  it('xử lý COOKIE_SECURE="false" là false và mặc định true ở production', () => {
    const devCfg = parseEnv({ ...baseEnv, COOKIE_SECURE: 'false' });
    expect(devCfg.COOKIE_SECURE).toBe(false);

    const prodCfg = parseEnv({ ...baseEnv, NODE_ENV: 'production' });
    expect(prodCfg.COOKIE_SECURE).toBe(true);
  });
});
