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
        requiredClaims: ['exp'],
      });

      if (!payload.sub || typeof payload.role !== 'string') {
        return next(new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ'));
      }

      const authInfo = {
        userId: payload.sub,
        role: payload.role,
        cinemaId: payload.cinemaId ?? null,
      };
      req.auth = authInfo;
      req.user = {
        id: authInfo.userId,
        role: authInfo.role,
        cinemaId: authInfo.cinemaId,
      };
      return next();
    } catch {
      return next(new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ hoặc đã hết hạn'));
    }
  };
}

function getAuthContext(req) {
  if (req.auth) return req.auth;
  if (req.user) {
    return {
      userId: req.user.id,
      role: req.user.role,
      cinemaId: req.user.cinemaId ?? null,
    };
  }
  return null;
}

/**
 * Middleware phân quyền theo vai trò.
 * @param {...string} roles
 */
export function authorize(...roles) {
  return (req, res, next) => {
    const auth = getAuthContext(req);
    if (!auth) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Chưa xác thực'));
    }
    if (!roles.includes(auth.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    }
    return next();
  };
}

/**
 * Middleware giới hạn phạm vi cụm rạp:
 * - admin -> req.cinemaScope = null (xem toàn hệ thống)
 * - manager / staff -> req.cinemaScope = auth.cinemaId (thiếu cinemaId -> 403)
 * - vai trò khác -> 403
 */
export function scopeToCinema(req, res, next) {
  const auth = getAuthContext(req);
  if (!auth) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Chưa xác thực'));
  }

  if (auth.role === 'admin') {
    req.cinemaScope = null;
    return next();
  }

  if (auth.role === 'manager' || auth.role === 'staff') {
    if (!auth.cinemaId) {
      return next(new AppError(403, 'FORBIDDEN', 'Tài khoản chưa được gán cụm rạp'));
    }
    req.cinemaScope = auth.cinemaId;
    return next();
  }

  return next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền truy cập phạm vi rạp'));
}
