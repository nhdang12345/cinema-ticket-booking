/**
 * Adapter gửi email xác thực sang services/notification (TV3).
 * Ở môi trường test/dev chưa bật notification service, có thể fallback log cảnh báo.
 */

export function createAuthMailer({ config, logger }) {
    return {
        async sendVerificationEmail({ to, fullName, verifyUrl }) {
            if (config.NODE_ENV === 'test')
                return { sent: true };

            try {
                const res = await fetch(`${config.NOTIFICATION_SERVICE_URL}/internal/emails/verify`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ to, fullName, verifyUrl }),
                    signal: AbortSignal.timeout(5000),
                });

                if (!res.ok) {
                    logger?.warn({ status: res.status }, 'Notification service trả lỗi khi gửi email xác thực');
                    return { sent: false };
                }
                return { sent: true };
            }
            catch (err) {
                // Không để lỗi gửi mail tạm thời làm hỏng API đăng ký; user có thể bấm gửi lại
                logger?.warn({ err: err.message }, 'Không kết nối được notification service để gửi email xác thực');
                return { sent: false };
            }
        },
    };
}
