import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_SALT = 'gbn-circle-ai-secret-salt-v1';

function getEncryptionKey(): Buffer {
  const secret =
    process.env.ADMIN_JWT_SECRET || 'fallback-secret-key-min-32-characters-long';
  return crypto.scryptSync(secret, KEY_SALT, 32);
}

/**
 * Encrypts a plaintext API key using AES-256-GCM.
 * Output format: ivHex:authTagHex:cipherHex
 */
export function encryptApiKey(plainKey: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plainKey.trim(), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a stored AES-256-GCM encrypted API key.
 */
export function decryptApiKey(encryptedPayload: string): string {
  const parts = encryptedPayload.split(':');
  if (parts.length !== 3) {
    throw new Error('Stored API key format is invalid');
  }

  const [ivHex, authTagHex, cipherHex] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const encrypted = Buffer.from(cipherHex, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Returns a safe masked preview of an API key (e.g. AIza••••••x9K2).
 */
export function maskApiKey(plainKey: string): string {
  const clean = plainKey.trim();
  if (clean.length <= 8) {
    return '••••••••';
  }
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}
