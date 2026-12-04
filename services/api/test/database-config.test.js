import { isAbsolute } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { getDatabaseConfig } from '../src/database-config.js';

const devUrl = 'postgres://postgres:example@localhost:5432/cinema_core';
const testUrl = 'postgres://postgres:example@localhost:5432/cinema_test';

describe('database configuration', () => {
  it('development chọn DATABASE_URL và dùng đường dẫn migration/seed tuyệt đối', () => {
    const config = getDatabaseConfig('development', { DATABASE_URL: devUrl });
    expect(config.connection.connectionString).toBe(devUrl);
    expect(isAbsolute(config.migrations.directory)).toBe(true);
    expect(isAbsolute(config.seeds.directory)).toBe(true);
  });

  it('test chỉ dùng DATABASE_URL_TEST', () => {
    const config = getDatabaseConfig('test', {
      DATABASE_URL: devUrl,
      DATABASE_URL_TEST: testUrl,
    });
    expect(config.connection.connectionString).toBe(testUrl);
  });

  it('test thiếu URL phải dừng, không fallback sang development', () => {
    expect(() => getDatabaseConfig('test', { DATABASE_URL: devUrl }))
      .toThrow('Thiếu DATABASE_URL_TEST');
  });

  it('production không dùng URL của test', () => {
    expect(() => getDatabaseConfig('production', { DATABASE_URL_TEST: testUrl }))
      .toThrow('Thiếu DATABASE_URL');
  });

  it.each([
    '',
    'not-a-url',
    'https://localhost/cinema_test',
    'postgres:///cinema_test',
    'postgres://localhost/',
    'postgres://localhost/cinema_core',
    'postgres://localhost/cinema_test?database=cinema_core',
    'postgres://localhost/cinema_test#other',
  ])('từ chối test URL thiếu/sai đích: %s', (url) => {
    expect(() => getDatabaseConfig('test', { DATABASE_URL_TEST: url })).toThrow();
  });

  it('không dùng cùng CSDL cho development và test dù khác tài khoản/protocol', () => {
    expect(() => getDatabaseConfig('test', {
      DATABASE_URL: 'postgresql://other:example@localhost/cinema_test',
      DATABASE_URL_TEST: testUrl,
    })).toThrow('CSDL test phải khác');
  });

  it('không tự fallback khi môi trường sai tên', () => {
    expect(() => getDatabaseConfig('staging', { DATABASE_URL: devUrl })).toThrow();
  });

  it('thông báo lỗi URL không chứa mật khẩu', () => {
    try {
      getDatabaseConfig('development', {
        DATABASE_URL: 'https://user:do-not-print-this@localhost/cinema_core',
      });
      expect.fail('Expected invalid URL to throw');
    } catch (error) {
      expect(error.message).not.toContain('do-not-print-this');
      expect(error.message).toContain('DATABASE_URL');
    }
  });

  it('pool đặt statement_timeout cho connection mới', () => {
    const config = getDatabaseConfig('test', { DATABASE_URL_TEST: testUrl });
    const connection = { query: vi.fn((sql, callback) => callback(null)) };
    const done = vi.fn();
    config.pool.afterCreate(connection, done);
    expect(connection.query).toHaveBeenCalledWith(
      'SET statement_timeout = 5000', expect.any(Function),
    );
    expect(done).toHaveBeenCalledWith(null, connection);
  });

  it('pool báo lỗi nếu không đặt được statement_timeout', () => {
    const config = getDatabaseConfig('test', { DATABASE_URL_TEST: testUrl });
    const failure = new Error('SET failed');
    const connection = { query: (sql, callback) => callback(failure) };
    const done = vi.fn();
    config.pool.afterCreate(connection, done);
    expect(done).toHaveBeenCalledWith(failure, connection);
  });
});
