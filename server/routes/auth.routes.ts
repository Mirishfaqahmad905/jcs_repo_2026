import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { readJsonFile, writeJsonFile } from '../dataStore';
import { requireAdminAuth, AuthenticatedRequest } from '../middleware/auth.middleware';

const router = Router();

interface AdminJson {
  username: string;
  passwordHash: string;
  jwtSecret: string;
}

/**
 * POST /api/auth/login
 */
router.post('/login', async (req: Request, res: Response) => {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({ success: false, message: 'Username and password are required.' });
  }

  const adminData = readJsonFile<AdminJson>('admin.json', {
    username: 'admin',
    passwordHash: '',
    jwtSecret: ''
  });

  const secret = process.env.JWT_SECRET || adminData.jwtSecret;
  if (!adminData.passwordHash || !secret) {
    return res.status(500).json({ success: false, message: 'Admin authentication is not configured.' });
  }

  if (username.trim() !== adminData.username) {
    return res.status(401).json({ success: false, message: 'Invalid username or password.' });
  }

  // Verify password hash
  const isMatch = await bcrypt.compare(password, adminData.passwordHash);
  if (!isMatch) {
    return res.status(401).json({ success: false, message: 'Invalid username or password.' });
  }

  // Generate JWT Token
  const token = jwt.sign(
    { username: adminData.username },
    secret,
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
  const { currentPassword, newPassword, confirmPassword } = req.body ?? {};

  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || typeof confirmPassword !== 'string' || !currentPassword || !newPassword || !confirmPassword) {
    return res.status(400).json({ success: false, message: 'All password fields are required.' });
  }

  if (newPassword !== confirmPassword) {
    return res.status(400).json({ success: false, message: 'New password and confirmation do not match.' });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
  }

  const adminData = readJsonFile<AdminJson>('admin.json', {
    username: 'admin',
    passwordHash: '',
    jwtSecret: ''
  });

  const secret = process.env.JWT_SECRET || adminData.jwtSecret;
  if (!secret) {
    return res.status(500).json({ success: false, message: 'Authentication configuration is unavailable.' });
  }

  // Verify current password
  const isCurrentMatch = await bcrypt.compare(currentPassword, adminData.passwordHash);
  if (!isCurrentMatch) {
    return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
  }

  // Hash new password
  const newHash = await bcrypt.hash(newPassword, 10);

  const updatedAdminData: AdminJson = {
    username: adminData.username,
    passwordHash: newHash,
    jwtSecret: adminData.jwtSecret
  };

  const saved = writeJsonFile('admin.json', updatedAdminData);
  if (!saved) {
    return res.status(500).json({ success: false, message: 'Failed to update password.' });
  }

  // Generate new token
  const newToken = jwt.sign(
    { username: adminData.username },
    secret,
    { expiresIn: '24h' }
  );

  return res.json({
    success: true,
    message: 'Password updated successfully.',
    token: newToken
  });
});

export default router;
