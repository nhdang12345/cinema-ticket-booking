import { signServiceToken } from '../../service-token.js';

export function createAuthMailer({ config, logger }) {
  const {
    NOTIFICATION_SERVICE_URL: serviceUrl,
    NOTIFICATION_API_KEY: apiKey,
    SERVICE_AUTH_PRIVATE_KEY: privateKey,
  } = config;
  const endpoint = new URL('/api/internal/notifications/email', serviceUrl);

  async function send({ scope, key, template, recipient, data }) {
    if (!apiKey || !privateKey) {
      logger?.warn('Thiếu khóa để gửi email tài khoản qua Notification');
      return { sent: false };
    }

    try {
      const token = await signServiceToken(privateKey, {
        audience: 'cinema-notification',
        scope,
      });
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Service-Api-Key': apiKey,
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ template, recipient, data }),
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });

      if (response.status !== 202) {
        logger?.warn({ status: response.status, template }, 'Notification chưa nhận yêu cầu gửi email');
        return { sent: false };
      }

      const { data: accepted } = await response.json();
      return { sent: accepted?.status === 'queued' || accepted?.status === 'sent' };
    } catch {
      logger?.warn({ template }, 'Không nhận được phản hồi hợp lệ từ Notification');
      return { sent: false };
    }
  }

  return {
    sendVerificationEmail({ to, fullName, verifyUrl, verificationId }) {
      return send({
        scope: 'email:verification',
        key: `verify-email:${verificationId}`,
        template: 'verify_email',
        recipient: to,
        data: { fullName, verificationUrl: verifyUrl },
      });
    },

    sendPasswordResetEmail({ to, fullName, resetUrl, resetId }) {
      return send({
        scope: 'email:password-reset',
        key: `password-reset:${resetId}`,
        template: 'password_reset',
        recipient: to,
        data: { fullName, resetUrl },
      });
    },
  };
}
