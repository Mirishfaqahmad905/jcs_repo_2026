export interface AdminConfig {
  username: string;
  passwordHash: string;
  jwtSecret: string;
}

// Server-only fallback matching server/data/admin.json so admin login works on
// Vercel serverless even if JSON files are not readable at runtime.
// Never import this module from frontend (src/) code.
export const DEFAULT_ADMIN: AdminConfig = {
  username: process.env.ADMIN_USERNAME || 'admin',
  passwordHash: process.env.ADMIN_PASSWORD_HASH || '$2b$10$5OHfAr0Og/9VX5/O3F4l1umllUOzrPO/ddJCMww1uvWBPx1LC/1hq',
  jwtSecret: process.env.JWT_SECRET || 'jcs_mayar_secret_token_key_2026_dir_lower'
};
