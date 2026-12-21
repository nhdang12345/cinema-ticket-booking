import { createHash, randomBytes } from 'node:crypto';
import { SignJWT } from 'jose';


export const REFRESH_TOKEN_BYTES = 48;

/**
 * Ký access token JWT (HS256) với thời hạn cấu hình (mặc định 15 phút).
 * @param {{ id: string, role: string, cinema_id?: string | null }} user
 * @param {{ JWT_ACCESS_SECRET: string, JWT_ISSUER: string, JWT_AUDIENCE: string, JWT_ACCESS_TTL_SECONDS: number }} config
 */
export async function signAccessToken(user, config) {
  const secretKey = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
  return new SignJWT({
    role: user.role,
    cinemaId: user.cinema_id ?? null,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(config.JWT_ISSUER)
    .setAudience(config.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${config.JWT_ACCESS_TTL_SECONDS}s`)
    .sign(secretKey);
}

/**
 * Tạo chuỗi refresh token ngẫu nhiên 48 byte (base64url).
 */
export function generateRefreshToken() {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

/**
 * Băm refresh token bằng SHA-256 (hex 64 ký tự) để lưu trong CSDL.
 * @param {string} rawToken
 */
export function hashRefreshToken(rawToken) {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export const EMAIL_VERIFICATION_BYTES = 32;

export function generateVerificationToken() {
  return randomBytes(EMAIL_VERIFICATION_BYTES).toString('base64url');
}

export function hashToken(rawToken) {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}