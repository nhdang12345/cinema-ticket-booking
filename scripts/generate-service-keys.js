// In cặp khóa Ed25519 cho token giữa các service. Mỗi môi trường dùng một cặp riêng.
import { generateKeyPairSync } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { format: 'der', type: 'pkcs8' },
  publicKeyEncoding: { format: 'der', type: 'spki' },
});
console.log(`SERVICE_AUTH_PRIVATE_KEY=${privateKey.toString('base64')}`);
console.log(`SERVICE_AUTH_PUBLIC_KEY=${publicKey.toString('base64')}`);
