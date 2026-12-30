import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { AppError } from '../utils/errors.js';

/**
 * Kiểm tra header Origin chặt chẽ cho các endpoint dùng cookie (/refresh, /logout) để chống CSRF.
 * @param {string[]} allowedOrigins
 */
export function requireAllowedOrigin(allowedOrigins) {
  const allowedSet = new Set(allowedOrigins);

  return (req, res, next) => {
    const origin = req.get('origin');
    if (!origin || !allowedSet.has(origin)) {
      return next(new AppError(403, 'FORBIDDEN_ORIGIN', 'Origin không được phép'));
    }
    return next();
  };
}

/**
 * Đặt header Cache-Control: no-store cho các endpoint xác thực.
 */
export function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  return next();
}

/**
 * Cấu hình CORS theo danh sách origin cho phép, bật credentials, không dùng '*'.
 * @param {string[]} allowedOrigins
 */
export function createCorsMiddleware(allowedOrigins) {
  const allowedSet = new Set(allowedOrigins);

  return cors({
    origin(origin, callback) {
      // Cho phép request không có Origin (ví dụ: healthcheck nội bộ, curl);
      // các endpoint cookie sẽ được requireAllowedOrigin kiểm tra riêng.
      if (!origin || allowedSet.has(origin)) {
        return callback(null, true);
      }
      return callback(new AppError(403, 'FORBIDDEN_ORIGIN', 'Origin không được phép'));
    },
    credentials: true,
  });
}

export function createPasswordResetLimiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Quá nhiều yêu cầu đặt lại mật khẩu, vui lòng thử lại sau',
        },
      });
    },
  });
}

/**
 * Tạo các rate limiter toàn cục, đăng nhập (chỉ đếm lần thất bại), gửi lại email xác thực, giữ ghế, tra cứu/hủy và soát vé.
 * @param {{
 *   RATE_LIMIT_WINDOW_MS: number,
 *   RATE_LIMIT_MAX: number,
 *   AUTH_LOGIN_RATE_LIMIT_WINDOW_MS: number,
 *   AUTH_LOGIN_RATE_LIMIT_MAX: number,
 *   AUTH_RESEND_RATE_LIMIT_WINDOW_MS: number,
 *   AUTH_RESEND_RATE_LIMIT_MAX: number,
 *   SEAT_HOLD_RATE_LIMIT_WINDOW_MS: number,
 *   SEAT_HOLD_RATE_LIMIT_MAX: number,
 *   BOOKING_RATE_LIMIT_WINDOW_MS: number,
 *   BOOKING_LOOKUP_RATE_LIMIT_MAX: number,
 *   BOOKING_CHECK_IN_RATE_LIMIT_MAX: number,
 * }} config
 */
export function createRateLimiters(config) {
  const globalLimiter = rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    limit: config.RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
        },
      });
    },
  });

  const loginLimiter = rateLimit({
    windowMs: config.AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
    limit: config.AUTH_LOGIN_RATE_LIMIT_MAX,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Đăng nhập sai quá nhiều lần, vui lòng thử lại sau',
        },
      });
    },
  });

  const resendLimiter = rateLimit({
    windowMs: config.AUTH_RESEND_RATE_LIMIT_WINDOW_MS,
    limit: config.AUTH_RESEND_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Bạn yêu cầu gửi lại email quá nhiều lần, vui lòng thử lại sau',
        },
      });
    },
  });

  const holdLimiter = rateLimit({
    windowMs: config.SEAT_HOLD_RATE_LIMIT_WINDOW_MS,
    limit: config.SEAT_HOLD_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Bạn giữ ghế quá nhiều lần, vui lòng thử lại sau',
        },
      });
    },
  });

  const bookingLimiter = (limit) => rateLimit({
    windowMs: config.BOOKING_RATE_LIMIT_WINDOW_MS,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Bạn thao tác quá nhiều lần, vui lòng thử lại sau' },
      });
    },
  });

  return {
    globalLimiter,
    loginLimiter,
    resendLimiter,
    holdLimiter,
    lookupLimiter: bookingLimiter(config.BOOKING_LOOKUP_RATE_LIMIT_MAX),
    checkInLimiter: bookingLimiter(config.BOOKING_CHECK_IN_RATE_LIMIT_MAX),
  };
}
