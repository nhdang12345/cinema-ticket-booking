export function createAuthMailer({ config, logger }) {
  const { NOTIFICATION_SERVICE_URL: serviceUrl, NOTIFICATION_API_KEY: apiKey } = config;
  const endpoint = new URL('/api/internal/notifications/email', serviceUrl);

  return {
    async sendVerificationEmail({ to, fullName, verifyUrl, verificationId }) {
      if (!apiKey) {
        logger?.warn('Thiếu NOTIFICATION_API_KEY để gửi email xác thực');
        return { sent: false };
      }

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Service-Api-Key': apiKey,
            'Idempotency-Key': `verify-email:${verificationId}`,
          },
          body: JSON.stringify({
            template: 'verify_email',
            recipient: to,
            data: { fullName, verificationUrl: verifyUrl },
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });

        if (response.status !== 202) {
          logger?.warn({ status: response.status }, 'Notification chưa nhận yêu cầu gửi email xác thực');
          return { sent: false };
        }

        const { data } = await response.json();
        return { sent: data?.status === 'queued' || data?.status === 'sent' };
      } catch {
        logger?.warn('Không nhận được phản hồi hợp lệ từ Notification khi gửi email xác thực');
        return { sent: false };
      }
    },
  };
}
