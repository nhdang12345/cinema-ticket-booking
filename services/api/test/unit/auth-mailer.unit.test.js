import { generateKeyPairSync } from 'node:crypto';
import { jwtVerify } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthMailer } from '../../src/modules/auth/auth.mailer.js';

const serviceUrl = 'http://notification:4002/';
const apiKey = 'notification-example-key-for-unit-test';
const mail = {
  to: 'customer@example.test',
  fullName: 'Cinema Customer',
  verifyUrl: 'http://localhost:5173/verify-email#token=sample',
  verificationId: '56d1a747-b7f2-4ef1-8383-992245bcdc84',
};
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const config = {
  NOTIFICATION_SERVICE_URL: serviceUrl,
  NOTIFICATION_API_KEY: apiKey,
  SERVICE_AUTH_PRIVATE_KEY: privateKey,
};

describe('A2 Notification adapter', () => {
  afterEach(() => vi.restoreAllMocks());

  it('enqueues the verification template using the verification record ID', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ data: { status: 'queued' } }, { status: 202 }),
    );

    await expect(createAuthMailer({ config }).sendVerificationEmail(mail)).resolves.toEqual({ sent: true });

    const [[url, options]] = fetch.mock.calls;
    expect(url.href).toBe('http://notification:4002/api/internal/notifications/email');
    expect(options.method).toBe('POST');
    expect(options.redirect).toBe('error');
    expect(options.headers).toEqual({
      'Content-Type': 'application/json',
      'X-Service-Api-Key': apiKey,
      Authorization: expect.stringMatching(/^Bearer /),
      'Idempotency-Key': `verify-email:${mail.verificationId}`,
    });
    const { payload } = await jwtVerify(options.headers.Authorization.slice(7), publicKey);
    expect(payload).toMatchObject({ aud: 'cinema-notification', scope: 'email:verification' });
    expect(JSON.parse(options.body)).toEqual({
      template: 'verify_email',
      recipient: mail.to,
      data: { fullName: mail.fullName, verificationUrl: mail.verifyUrl },
    });
  });

  it.each([[401, undefined], [202, 'failed']])('returns false when Notification cannot enqueue (%s %s)', async (status, jobStatus) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ data: { status: jobStatus } }, { status }));
    await expect(createAuthMailer({ config }).sendVerificationEmail(mail)).resolves.toEqual({ sent: false });
  });

  it('returns false when Notification is unreachable or credentials are missing', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('SMTP service unavailable'));
    await expect(createAuthMailer({ config }).sendVerificationEmail(mail)).resolves.toEqual({ sent: false });
    for (const missing of ['NOTIFICATION_API_KEY', 'SERVICE_AUTH_PRIVATE_KEY']) {
      await expect(createAuthMailer({ config: { ...config, [missing]: undefined } })
        .sendVerificationEmail(mail)).resolves.toEqual({ sent: false });
    }
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
