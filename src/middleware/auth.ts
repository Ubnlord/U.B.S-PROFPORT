import type { NextFunction, Request, Response } from 'express';
import { verifySessionToken, type SessionTokenPayload } from '../utils/passwordAuth.ts';

export interface AuthRequest extends Request {
  user?: SessionTokenPayload;
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing sign-in token.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }

  req.user = payload;
  next();
}

export function requireUserSession(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || typeof req.user.userId !== 'number') {
    return res.status(401).json({ error: 'Client portal requires a registered user login.' });
  }
  next();
}

export function requireAdminSession(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Administrator authentication required.' });
  }
  next();
}
