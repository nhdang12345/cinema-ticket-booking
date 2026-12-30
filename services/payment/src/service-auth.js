import { createHash, createPublicKey, timingSafeEqual } from 'node:crypto';
import { errors, jwtVerify } from 'jose';
import { z } from 'zod';

export const apiKeyHeader = 'X-Service-Api-Key';

const issuer = 'cinema-core';
const digest = (value) => createHash('sha256').update(value).digest();

/** Khóa công khai Ed25519 dạng SPKI DER, mã hóa base64 trên một dòng. */
export const servicePublicKey = z.preprocess(
  (value) => value === '' ? undefined : value,
  z.string().transform((value, ctx) => {
    try {
      const key = createPublicKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'spki' });
      if (key.asymmetricKeyType === 'ed25519') return key;
    } catch {
      // Báo lỗi chung bên dưới để không lộ nội dung khóa.
    }
    ctx.addIssue({ code: 'custom', message: 'Phải là khóa công khai Ed25519 (SPKI DER, base64)' });
    return z.NEVER;
  }).optional(),
);

/**
 * Kiểm tra API key và token Ed25519 của service gọi đến.
 * Trả tập scope khi hợp lệ, null khi không xác thực được hoặc service chưa cấu hình khóa.
 */
export function createServiceAuth({ apiKey, publicKey, audience }) {
  const keyDigest = apiKey ? digest(apiKey) : null;

  return async (req) => {
    const suppliedKey = req.get(apiKeyHeader);
    if (!keyDigest || !publicKey || !suppliedKey) return null;
    if (!timingSafeEqual(keyDigest, digest(suppliedKey))) return null;

    const token = /^Bearer ([\w.-]+)$/i.exec(req.get('Authorization') ?? '')?.[1];
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, publicKey, {
        algorithms: ['EdDSA'],
        issuer,
        audience,
        requiredClaims: ['exp'],
        // Giới hạn tuổi token ở bên nhận, kể cả khi bên ký đặt exp dài hơn.
        maxTokenAge: '60s',
        clockTolerance: 5,
      });
      return new Set(typeof payload.scope === 'string' ? payload.scope.split(' ') : []);
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  };
}
