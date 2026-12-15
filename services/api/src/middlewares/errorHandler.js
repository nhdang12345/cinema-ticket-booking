/**
 * Middleware xử lý lỗi tập trung:
 * - Định dạng { error: { code, message, details? } }
 * - Không bao giờ lộ stack trace hay thông điệp lỗi CSDL ra client.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let status = err.status ?? err.statusCode ?? 500;
  let code = err.code;
  let message = err.message;
  const details = err.details;

  if (err.type === 'entity.too.large' || status === 413) {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Dữ liệu gửi lên vượt quá giới hạn cho phép';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'JSON không hợp lệ';
  }

  if (status >= 500 || typeof status !== 'number') {
    status = 500;
    req.log?.error({ err }, 'Unhandled error');
    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Đã có lỗi xảy ra',
      },
    });
  }

  const errorBody = {
    code: code ?? 'BAD_REQUEST',
    message: message || 'Yêu cầu không hợp lệ',
  };
  if (details !== undefined) {
    errorBody.details = details;
  }

  return res.status(status).json({ error: errorBody });
}
