import { Router } from 'express';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { readJsonFile, writeCollection, isServerlessEnv } from '../dataStore.js';
import {
  DEFAULT_ADMIN,
  getEffectiveAdminUsername,
  getEffectiveJwtSecret,
  verifyAdminPassword,
  isEnvPasswordActive
} from '../defaultAdmin.js';
import type { AdminConfig } from '../defaultAdmin.js';
import { requireAdminAuth } from '../middleware/auth.middleware.js';
import type { AuthenticatedRequest } from '../middleware/auth.middleware.js';

const router = Router();

/**
 * POST /api/auth/login
 * Uses ADMIN_USERNAME / ADMIN_PASSWORD / JWT_SECRET env vars when set,
 * otherwise falls back to username 'admin' and the existing unchanged password hash.
 */
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body ?? {};

    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Username and password are required.' });
    }

    const stored = readJsonFile<AdminConfig>('admin.json', DEFAULT_ADMIN);
    const expectedUsername = getEffectiveAdminUsername(stored);
    const secret = getEffectiveJwtSecret(stored);

    if (username.trim() !== expectedUsername) {
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }

    const isMatch = await verifyAdminPassword(password, stored);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }

    const token = jwt.sign({ username: expectedUsername }, secret, { expiresIn: '24h' });

    return res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: { username: expectedUsername }
    });
  } catch (err) {
    console.error('Login error:', err instanceof Error ? err.message : 'Unknown error');
    return res.status(500).json({ success: false, message: 'Unable to sign in right now. Please try again.' });
  }
});

/**
 * GET /api/auth/me
 */
router.get('/me', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    user: req.user
  });
});

/**
 * POST /api/auth/change-password
 */
router.post('/change-password', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isEnvPasswordActive() || isServerlessEnv()) {
      return res.status(400).json({
        success: false,
        message: 'On Vercel production, change ADMIN_PASSWORD in Project Settings → Environment Variables and redeploy.'
      });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body ?? {};

    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      typeof confirmPassword !== 'string' ||
      !currentPassword ||
      !newPassword ||
      !confirmPassword
    ) {
      return res.status(400).json({ success: false, message: 'All password fields are required.' });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New password and confirmation do not match.' });
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ success: false, message: 'New password must be between 6 and 128 characters.' });
    }

    const stored = readJsonFile<AdminConfig>('admin.json', DEFAULT_ADMIN);
    const isCurrentMatch = await verifyAdminPassword(currentPassword, stored);
    if (!isCurrentMatch) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const username = getEffectiveAdminUsername(stored);
    const secret = getEffectiveJwtSecret(stored);
    const newHash = await bcrypt.hash(newPassword, 10);

    const writeResult = await writeCollection<AdminConfig>('admin.json', {
      username,
      passwordHash: newHash,
      jwtSecret: secret
    });

    if (!writeResult.ok) {
      return res.status(503).json({ success: false, message: writeResult.error || 'Failed to update password.' });
    }

    const newToken = jwt.sign({ username }, secret, { expiresIn: '24h' });

    return res.json({
      success: true,
      message: 'Password updated successfully.',
      token: newToken
    });
  } catch (err) {
    console.error('Change password error:', err instanceof Error ? err.message : 'Unknown error');
    return res.status(500).json({ success: false, message: 'Failed to update password.' });
  }
});

export default router;
