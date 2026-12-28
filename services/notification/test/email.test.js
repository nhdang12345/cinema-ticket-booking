import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { renderEmail } from '../src/email.js';
import { createNotificationRouter } from '../src/router.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const bearer = async (scope, audience = 'cinema-notification') => `Bearer ${await new SignJWT({ scope })
  .setProtectedHeader({ alg: 'EdDSA' }).setIssuer('cinema-core').setAudience(audience)
  .setIssuedAt().setExpirationTime('60s').sign(privateKey)}`;
const authorization = await bearer('email:verification email:ticket');
const apiKey = 'notification-test-key-over-32-characters';
const path = '/api/internal/notifications/email';
const notificationId = randomUUID();
const verification = {
  template: 'verify_email',
  recipient: 'guest@example.test',
  data: {
    fullName: 'Lan <em>&',
    verificationUrl: 'https://example.test/verify?token=sample&from=cinema',
  },
};
const passwordReset = {
  template: 'password_reset',
  recipient: 'guest@example.test',
  data: {
    fullName: 'Lan <em>&',
    resetUrl: 'https://example.test/reset-password#token=sample',
  },
};
const ticket = {
  template: 'ticket',
  recipient: 'guest@example.test',
  data: {
    bookingCode: 'GUEST-01',
    showtime: { movieTitle: 'Phim <mẫu>', cinemaName: 'Rạp A', roomName: 'Phòng 1', startsAt: '2026-12-20T10:00:00Z' },
    tickets: [{ seatLabel: 'A1', qrToken: 'sample-ticket-token-01' }, { seatLabel: 'A2', qrToken: 'sample-ticket-token-02' }],
  },
};

describe('notification email endpoint', () => {
  const enqueue = vi.fn();
  const app = createApp({ routes: [['/api', createNotificationRouter({ apiKey, publicKey, queue: { enqueue } })]] });

  function post(payload) {
    return request(app).post(path).set('X-Service-Api-Key', apiKey)
      .set('Authorization', authorization).set('Idempotency-Key', 'test:notification:01').send(payload);
  }

  beforeEach(() => {
    enqueue.mockReset();
    enqueue.mockResolvedValue({ notificationId, status: 'queued' });
  });

  it.each([verification, ticket])('enqueues the $template template', async (payload) => {
    const response = await post(payload).expect(202);
    expect(response.body).toEqual({ data: { notificationId, status: 'queued' } });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(enqueue).toHaveBeenCalledWith('test:notification:01', payload);
  });

  it('requires the service API key', async () => {
    await request(app).post(path).send(verification).expect(401);
    await post(verification).set('X-Service-Api-Key', 'wrong-key').expect(401);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('requires a service token for this audience with the scope of the template', async () => {
    await request(app).post(path).set('X-Service-Api-Key', apiKey)
      .set('Idempotency-Key', 'test:notification:01').send(verification).expect(401);
    await post(verification).set('Authorization', await bearer('email:verification', 'cinema-payment')).expect(401);
    const forbidden = await post(ticket).set('Authorization', await bearer('email:verification')).expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    await post(verification).set('Authorization', await bearer('email:ticket')).expect(403);
    expect(enqueue).not.toHaveBeenCalled();
    await post(verification).set('Authorization', await bearer('email:verification')).expect(202);
  });

  it('requires the password reset scope for the password reset template', async () => {
    await post(passwordReset).set('Authorization', await bearer('email:verification')).expect(403);
    await post(passwordReset).set('Authorization', await bearer('email:password-reset')).expect(202);
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('rejects missing idempotency key and unsafe verification URLs', async () => {
    await request(app).post(path).set('X-Service-Api-Key', apiKey)
      .set('Authorization', authorization).send(verification).expect(400);
    await post({ ...verification, data: { ...verification.data, verificationUrl: 'javascript:alert(1)' } }).expect(400);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('rejects caller-supplied mail headers and QR tokens shorter than the contract', async () => {
    await post({ ...verification, subject: 'caller-controlled' }).expect(400);
    await post({ ...ticket, data: { ...ticket.data, tickets: [{ seatLabel: 'A1', qrToken: 'short' }] } }).expect(400);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('rejects a duplicate idempotency key with different content', async () => {
    enqueue.mockResolvedValue(null);
    const response = await post(verification).expect(409);
    expect(response.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('does not disclose a malformed JSON body', async () => {
    const response = await request(app).post(path).set('Content-Type', 'application/json')
      .send('{"recipient":"private@example.test",').expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.text).not.toContain('private@example.test');
  });

  it('publishes the OpenAPI 3.1 contract with the /api base path', async () => {
    const { body } = await request(app).get('/api/openapi.json').expect(200);
    expect(body.openapi).toBe('3.1.0');
    expect(body.servers).toEqual([{ url: '/api' }]);
    expect(body.paths['/internal/notifications/email'].post.responses['202']).toBeDefined();
  });
});

describe('mail templates', () => {
  it('escapes names and query separators in the verification email', async () => {
    const message = await renderEmail(verification, notificationId);
    expect(message.html).toContain('Lan &lt;em&gt;&amp;');
    expect(message.html).toContain('token=sample&amp;from=cinema');
    expect(message.text).toContain(verification.data.verificationUrl);
  });

  it('renders the password reset link and escapes names', async () => {
    const message = await renderEmail(passwordReset, notificationId);
    expect(message.subject).toBe('Đặt lại mật khẩu Cinema');
    expect(message.html).toContain('Lan &lt;em&gt;&amp;');
    expect(message.html).toContain(passwordReset.data.resetUrl);
    expect(message.text).toContain(passwordReset.data.resetUrl);
  });

  it('renders one embedded PNG per seat and shows the local movie time', async () => {
    const message = await renderEmail(ticket, notificationId);
    expect(message.attachments).toHaveLength(2);
    expect(message.html).toContain('Phim &lt;mẫu&gt;');
    expect(message.text).toContain('17:00');
    for (const attachment of message.attachments) {
      expect(attachment.content.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(message.html).toContain(`cid:${attachment.cid}`);
    }
    expect(message.attachments[0].content.equals(message.attachments[1].content)).toBe(false);
  });
});
