import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { readJsonFile } from '../dataStore';

export interface AuthenticatedRequest extends Request {
  user?: { username: string };
}

export function requireAdminAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Unauthorized. Token required.' });
  }

  const token = authHeader.split(' ')[1];
  const adminData = readJsonFile<{ username: string; passwordHash: string; jwtSecret: string }>('admin.json', {
    username: 'admin',
    passwordHash: '',
    jwtSecret: ''
  });

  const secret = process.env.JWT_SECRET || adminData.jwtSecret;
  if (!secret) {
    return res.status(500).json({ success: false, message: 'Authentication configuration is unavailable.' });
  }

  try {
    const decoded = jwt.verify(token, secret) as { username: string };
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired session token.' });
  }
}
