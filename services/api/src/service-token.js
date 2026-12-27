import { createPrivateKey, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';

const issuer = 'cinema-core';
const ttlSeconds = 60;

/** Đọc khóa riêng Ed25519 dạng PKCS8 DER, mã hóa base64 trên một dòng. */
export function parseServicePrivateKey(value) {
  let key;
  try {
    key = createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'pkcs8' });
  } catch {
    // Báo lỗi chung bên dưới để không lộ nội dung khóa.
  }
  if (key?.asymmetricKeyType !== 'ed25519') {
    throw new Error('Phải là khóa riêng Ed25519 (PKCS8 DER, base64)');
  }
  return key;
}

/**
 * Ký token ngắn hạn để Core gọi service nội bộ.
 * @param {import('node:crypto').KeyObject} privateKey
 * @param {{ audience: 'cinema-payment' | 'cinema-notification', scope: string }} claims
 */
export function signServiceToken(privateKey, { audience, scope }) {
  const issuedAt = Math.floor(Date.now() / 1000);
  return new SignJWT({ scope })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + ttlSeconds)
    .setJti(randomUUID())
    .sign(privateKey);
}
