import { Router } from 'express';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { readJsonFile, writeJsonFile } from '../dataStore.js';
import { DEFAULT_ADMIN } from '../defaultAdmin.js';
import type { AdminConfig } from '../defaultAdmin.js';
import { requireAdminAuth } from '../middleware/auth.middleware.js';
import type { AuthenticatedRequest } from '../middleware/auth.middleware.js';

const router = Router();

function getAdminConfig(): AdminConfig {
  const stored = readJsonFile<AdminConfig>('admin.json', DEFAULT_ADMIN);
  return {
    username: stored?.username || DEFAULT_ADMIN.username,
    passwordHash: process.env.ADMIN_PASSWORD_HASH || stored?.passwordHash || DEFAULT_ADMIN.passwordHash,
    jwtSecret: process.env.JWT_SECRET || stored?.jwtSecret || DEFAULT_ADMIN.jwtSecret
  };
}

/**
 * POST /api/auth/login
 */
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body ?? {};

    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Username and password are required.' });
    }

    const adminData = getAdminConfig();
    if (!adminData.passwordHash || !adminData.jwtSecret) {
      return res.status(500).json({ success: false, message: 'Admin authentication is not configured.' });
    }

    if (username.trim() !== adminData.username) {
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }

    const isMatch = await bcrypt.compare(password, adminData.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }

    const token = jwt.sign(
      { username: adminData.username },
      adminData.jwtSecret,
      { expiresIn: '24h' }
    );

    return res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        username: adminData.username
      }
    });
  } catch (err) {
    console.error('Login error:', err);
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

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
    }

    const adminData = getAdminConfig();
    const isCurrentMatch = await bcrypt.compare(currentPassword, adminData.passwordHash);
    if (!isCurrentMatch) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    const updatedAdminData: AdminConfig = {
      username: adminData.username,
      passwordHash: newHash,
      jwtSecret: adminData.jwtSecret
    };

    const saved = writeJsonFile('admin.json', updatedAdminData);
    if (!saved) {
      return res.status(500).json({ success: false, message: 'Failed to update password.' });
    }

    const newToken = jwt.sign(
      { username: adminData.username },
      adminData.jwtSecret,
      { expiresIn: '24h' }
    );

    return res.json({
      success: true,
      message: 'Password updated successfully.',
      token: newToken
    });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update password.' });
  }
});

export default router;
