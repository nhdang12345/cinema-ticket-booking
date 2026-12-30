import { describe, expect, it } from 'vitest';
import { renderDatabaseConfig } from '../src/booking-demo-target.js';

const URL_OK = 'postgresql://cinema:s3cret-pass@dpg-abc123-a.singapore-postgres.render.com/cinema_x1?sslmode=require';

describe('đích nạp dữ liệu demo trên Render', () => {
  it('nhận External Database URL và luôn bật TLS có kiểm tra chứng chỉ', () => {
    const { database, config } = renderDatabaseConfig(` ${URL_OK}\n`);
    expect(database).toBe('cinema_x1');
    expect(config.connection.ssl).toEqual({ rejectUnauthorized: true });
    expect(config.connection.connectionString).not.toContain('sslmode');
  });

  it('chỉ bỏ kiểm tra chứng chỉ khi được yêu cầu', () => {
    expect(renderDatabaseConfig(URL_OK, { skipCertCheck: true }).config.connection.ssl).toEqual({ rejectUnauthorized: false });
  });

  it.each([
    undefined, '', 'khong-phai-url',
    'postgres://u:s3cret-pass@localhost/cinema',
    'postgres://u:s3cret-pass@dpg-abc123-a/cinema', // Internal URL
    'postgres://u:s3cret-pass@dpg-a.singapore-postgres.render.com.evil.test/cinema',
    'postgres://u:s3cret-pass@dpg-a.singapore-postgres.render.com/',
    'https://u:s3cret-pass@dpg-a.singapore-postgres.render.com/cinema',
  ])('từ chối "%s" và không lộ mật khẩu', (value) => {
    let error;
    try { renderDatabaseConfig(value); } catch (err) { error = err; }
    expect(error).toBeInstanceOf(Error);
    expect(error.message).not.toContain('s3cret-pass');
  });
});
