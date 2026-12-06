import { jwtVerify } from 'jose';
import { AppError } from '../utils/errors.js';

/**
 * Tạo middleware authenticate kiểm tra Bearer JWT (chỉ chấp nhận HS256, iss, aud, exp).
 * @param {{ JWT_ACCESS_SECRET: string, JWT_ISSUER: string, JWT_AUDIENCE: string }} config
 */
export function createAuthenticate(config) {
  const secretKey = new TextEncoder().encode(config.JWT_ACCESS_SECRET);

  return async function authenticate(req, res, next) {
    const authHeader = req.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu token xác thực'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu token xác thực'));
    }

    try {
      const { payload } = await jwtVerify(token, secretKey, {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
      });

      if (!payload.sub || typeof payload.role !== 'string') {
        return next(new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ'));
      }

      req.user = {
        id: payload.sub,
        role: payload.role,
        cinemaId: payload.cinemaId ?? null,
      };
      return next();
    } catch {
      return next(new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ hoặc đã hết hạn'));
    }
  };
}

/**
 * Middleware phân quyền theo vai trò.
 * @param {...string} roles
 */
export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Chưa xác thực'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    }
    return next();
  };
}

/**
 * Middleware giới hạn phạm vi cụm rạp:
 * - admin -> req.cinemaScope = null (xem toàn hệ thống)
 * - manager / staff -> req.cinemaScope = req.user.cinemaId (thiếu cinemaId -> 403)
 * - vai trò khác -> 403
 */
export function scopeToCinema(req, res, next) {
  if (!req.user) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Chưa xác thực'));
  }

  if (req.user.role === 'admin') {
    req.cinemaScope = null;
    return next();
  }

  if (req.user.role === 'manager' || req.user.role === 'staff') {
    if (!req.user.cinemaId) {
      return next(new AppError(403, 'FORBIDDEN', 'Tài khoản chưa được gán cụm rạp'));
    }
    req.cinemaScope = req.user.cinemaId;
    return next();
  }

  return next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền truy cập phạm vi rạp'));
}
