import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { readJsonFile } from '../dataStore.js';
import { DEFAULT_ADMIN, getEffectiveJwtSecret } from '../defaultAdmin.js';
import type { AdminConfig } from '../defaultAdmin.js';

export interface AuthenticatedRequest extends Request {
  user?: { username: string };
}

export function requireAdminAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Unauthorized. Token required.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ success: false, message: 'Unauthorized. Token required.' });
  }

  const adminData = readJsonFile<AdminConfig>('admin.json', DEFAULT_ADMIN);
  const secret = getEffectiveJwtSecret(adminData);

  try {
    const decoded = jwt.verify(token, secret) as { username?: string };
    if (!decoded || typeof decoded.username !== 'string') {
      return res.status(401).json({ success: false, message: 'Invalid or expired session token.' });
    }
    req.user = { username: decoded.username };
    return next();
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired session token.' });
  }
}
