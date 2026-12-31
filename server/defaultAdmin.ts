import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export interface AdminConfig {
  username: string;
  passwordHash: string;
  jwtSecret: string;
}

// Existing unchanged bcrypt hash fallback matching server/data/admin.json
// (used only when ADMIN_PASSWORD and ADMIN_PASSWORD_HASH env vars are not set).
const EXISTING_FALLBACK_HASH =
  '$2b$10$5OHfAr0Og/9VX5/O3F4l1umllUOzrPO/ddJCMww1uvWBPx1LC/1hq';

// Process-scoped random fallback secret used only when JWT_SECRET is unset in local preview.
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');

// Never import this module from frontend (src/) code.
export const DEFAULT_ADMIN: AdminConfig = {
  username: process.env.ADMIN_USERNAME?.trim() || 'admin',
  passwordHash: process.env.ADMIN_PASSWORD_HASH?.trim() || EXISTING_FALLBACK_HASH,
  jwtSecret: process.env.JWT_SECRET?.trim() || EPHEMERAL_JWT_SECRET
};

export function getEffectiveAdminUsername(stored?: Partial<AdminConfig> | null): string {
  return process.env.ADMIN_USERNAME?.trim() || stored?.username?.trim() || 'admin';
}

export function getEffectiveJwtSecret(stored?: Partial<AdminConfig> | null): string {
  return process.env.JWT_SECRET?.trim() || stored?.jwtSecret?.trim() || EPHEMERAL_JWT_SECRET;
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Verify admin password:
 * 1. If ADMIN_PASSWORD env var is set, compare timing-safely against it.
 * 2. Else if ADMIN_PASSWORD_HASH env var is set, verify via bcrypt.
 * 3. Else verify against stored bcrypt hash (or the existing unchanged fallback hash).
 */
export async function verifyAdminPassword(
  candidate: string,
  stored?: Partial<AdminConfig> | null
): Promise<boolean> {
  if (typeof candidate !== 'string' || !candidate) {
    return false;
  }

  const envPassword = process.env.ADMIN_PASSWORD;
  if (typeof envPassword === 'string' && envPassword.length > 0) {
    return timingSafeTextEqual(candidate, envPassword);
  }

  const hashToCheck =
    process.env.ADMIN_PASSWORD_HASH?.trim() ||
    stored?.passwordHash?.trim() ||
    EXISTING_FALLBACK_HASH;

  if (!hashToCheck) {
    return false;
  }

  try {
    return await bcrypt.compare(candidate, hashToCheck);
  } catch {
    return false;
  }
}

export function isEnvPasswordActive(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length > 0);
}
