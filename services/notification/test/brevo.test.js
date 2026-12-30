import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig, parseSender } from '../src/config.js';
import { createEmailSender } from '../src/email.js';

const config = { BREVO_API_KEY: 'test-brevo-key-0123456789', MAIL_FROM: 'Cinema <sender@example.test>' };
const notificationId = randomUUID();
const verification = {
  template: 'verify_email',
  recipient: 'guest@example.test',
  data: { fullName: 'Lan {{ contact.EMAIL }} {% if 1 %}', verificationUrl: 'https://example.test/verify-email#token=sample' },
};
const ticket = {
  template: 'ticket',
  recipient: 'guest@example.test',
  data: {
    bookingCode: 'GUEST-01',
    showtime: { movieTitle: 'Phim', cinemaName: 'Rạp A', roomName: 'Phòng 1', startsAt: '2026-12-20T10:00:00Z' },
    tickets: [{ seatLabel: 'A1', qrToken: 'sample-ticket-token-01' }, { seatLabel: 'H1-2', qrToken: 'sample-ticket-token-02' }],
  },
};

const json = (status, body) => new Response(JSON.stringify(body), { status });
let fetchMock;
beforeEach(() => {
  fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(201, { messageId: '<1@brevo>' }));
});
afterEach(() => vi.restoreAllMocks());
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

describe('gửi email qua Brevo', () => {
  it('gửi đúng địa chỉ API, key và người nhận', async () => {
    await createEmailSender(config)(verification, notificationId);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(options).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(options.headers['api-key']).toBe(config.BREVO_API_KEY);
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(sentBody()).toMatchObject({
      sender: { name: 'Cinema', email: 'sender@example.test' }, to: [{ email: 'guest@example.test' }],
    });
    expect(sentBody()).not.toHaveProperty('attachment');
    expect(sentBody().textContent).toContain(verification.data.verificationUrl);
  });

  it('không để tên người dùng chạy như template của Brevo', async () => {
    await createEmailSender(config)(verification, notificationId);
    const { htmlContent, textContent } = sentBody();
    for (const content of [htmlContent, textContent]) expect(content).not.toMatch(/\{\{|\{%/);
    expect(htmlContent).toContain('&#123;&#123; contact.EMAIL');
  });

  it('đính kèm mỗi ghế một mã QR và ghi tên file trong nội dung', async () => {
    await createEmailSender(config)(ticket, notificationId);
    const { attachment, htmlContent } = sentBody();
    expect(attachment.map(({ name }) => name)).toEqual(['ve-1-ghe-A1.png', 've-2-ghe-H1-2.png']);
    for (const { name, content } of attachment) {
      expect(Buffer.from(content, 'base64').subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(htmlContent).toContain(name);
    }
    expect(attachment[0].content).not.toBe(attachment[1].content);
    expect(htmlContent).not.toContain('cid:');
  });

  it.each([
    [401, { code: 'unauthorized', message: 'guest@example.test' }, 'BREVO_401_unauthorized'],
    [403, { code: 'permission_denied' }, 'BREVO_403_permission_denied'],
    [400, { code: 'guest@example.test' }, 'BREVO_400'],
  ])('lỗi %i chỉ giữ mã lỗi, không lộ email hay key', async (status, body, code) => {
    fetchMock.mockImplementation(async () => json(status, body));
    const error = await createEmailSender(config)(verification, notificationId).catch((err) => err);
    expect(error.code).toBe(code);
    expect(`${error.message}${error.code}`).not.toMatch(/guest@|test-brevo-key/);
  });

  it('phản hồi lỗi không phải JSON vẫn báo mã HTTP', async () => {
    fetchMock.mockImplementation(async () => new Response('<html>', { status: 502 }));
    await expect(createEmailSender(config)(verification, notificationId)).rejects.toMatchObject({ code: 'BREVO_502' });
  });
});

describe('cấu hình gửi email', () => {
  const base = {
    DATABASE_URL: 'postgres://localhost/test', NOTIFICATION_API_KEY: 'x'.repeat(32), MAIL_FROM: config.MAIL_FROM,
  };
  function rejects(env) {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('exit'); });
    expect(() => loadConfig(env)).toThrow('exit');
    expect(exit).toHaveBeenCalledWith(1);
  }

  it('có key Brevo thì không cần SMTP', () => {
    expect(loadConfig({ ...base, BREVO_API_KEY: config.BREVO_API_KEY }).BREVO_API_KEY).toBe(config.BREVO_API_KEY);
  });

  it('key để trống thì dùng SMTP', () => {
    const loaded = loadConfig({ ...base, BREVO_API_KEY: '', SMTP_HOST: 'localhost', SMTP_PORT: '1025' });
    expect(loaded).toMatchObject({ SMTP_HOST: 'localhost', SMTP_PORT: 1025 });
    expect(loaded.BREVO_API_KEY).toBeUndefined();
  });

  it('thiếu cả hai thì không khởi động', () => rejects({ ...base, SMTP_HOST: '' }));

  it('MAIL_FROM sai dạng thì không khởi động', () => (
    rejects({ ...base, BREVO_API_KEY: config.BREVO_API_KEY, MAIL_FROM: 'Cinema' })));

  it('đọc được tên và địa chỉ gửi', () => {
    expect(parseSender('a@b.vn')).toEqual({ email: 'a@b.vn' });
    expect(parseSender('"Rạp phim" <a@b.vn>')).toEqual({ name: 'Rạp phim', email: 'a@b.vn' });
    expect(parseSender('Cinema <a@b.vn')).toBeNull();
  });
});
