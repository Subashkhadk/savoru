import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db, User, UserRole, isUserApprovedStatus, isUserDeleted } from './store';

const JWT_SECRET = process.env.JWT_SECRET || 'savoru-secret-jwt-key-2026-production';
const JWT_EXPIRES_IN = '24h';
export const ADMIN_SESSION_COOKIE = 'savoru_admin_session';

export interface AuthTokenPayload {
  userId: string;
  role: UserRole;
  email: string;
  username: string;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export function isAdminRole(role?: string): boolean {
  return role === 'admin' || role === 'super_admin';
}

// Generate JWT token
export function generateToken(user: User): string {
  const payload: AuthTokenPayload = {
    userId: user.id,
    role: user.role,
    email: user.email,
    username: user.username,
  };

  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

// Verify JWT token
export function verifyToken(token: string): AuthTokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthTokenPayload;
  } catch {
    return null;
  }
}

// Parse HTTP cookies without external middleware dependency
export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

// Extract Bearer token from header (consumer routes) or optional isolated admin HTTP-only cookie
export function extractToken(req: Request, allowAdminCookie = false): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.substring(7).trim();
    if (bearer && bearer !== 'null' && bearer !== 'undefined') {
      return bearer;
    }
  }
  if (allowAdminCookie) {
    const cookies = parseCookies(req);
    const cookieToken = cookies[ADMIN_SESSION_COOKIE];
    if (cookieToken && cookieToken.trim()) {
      return cookieToken.trim();
    }
  }
  return null;
}

// Extract optional authenticated approved/active user without rejecting unauthenticated requests
export async function getOptionalActiveUser(req: Request): Promise<User | null> {
  const token = extractToken(req);
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  try {
    await db.ensureLoaded();
    const user = await db.findOrFetchUserById(payload.userId);
    if (!user || isUserDeleted(user) || !isUserApprovedStatus(user.status)) return null;
    return user;
  } catch (err) {
    console.error('[Auth] Optional user lookup error:', err);
    return null;
  }
}

export function getStatusRejectionPayload(user: User): {
  error: string;
  code: string;
  accountStatus: User['status'];
} {
  switch (user.status) {
    case 'pending':
      return {
        code: 'ACCOUNT_PENDING_APPROVAL',
        accountStatus: 'pending',
        error: 'Your registration is pending administrator approval. Once approved, you can access all platform features.',
      };
    case 'rejected':
      return {
        code: 'ACCOUNT_REJECTED',
        accountStatus: 'rejected',
        error: user.rejectionReason
          ? `Your registration was declined: ${user.rejectionReason}`
          : 'Your registration request was declined by an administrator.',
      };
    case 'deactivated':
      return {
        code: 'ACCOUNT_DEACTIVATED',
        accountStatus: 'deactivated',
        error: 'Your account is currently deactivated. Contact platform support to reactivate it.',
      };
    case 'deleted':
      return {
        code: 'ACCOUNT_DELETED',
        accountStatus: 'deleted',
        error: 'This account has been deleted. Contact platform support if you believe this is an error.',
      };
    case 'suspended':
    default:
      return {
        code: 'ACCOUNT_SUSPENDED',
        accountStatus: 'suspended',
        error: 'Account has been suspended. Please contact platform support.',
      };
  }
}

// Middleware: Require valid authenticated AND approved active user
export async function requireAuthWithOptions(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
  options?: { allowAdminCookie?: boolean }
) {
  const token = extractToken(req, Boolean(options?.allowAdminCookie));
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Session expired or invalid token.' });
  }

  try {
    await db.ensureLoaded();
    const user = await db.findOrFetchUserById(payload.userId);
    if (!user) {
      return res.status(401).json({ error: 'User associated with token no longer exists.' });
    }

    if (isUserDeleted(user) || !isUserApprovedStatus(user.status)) {
      const rejection = getStatusRejectionPayload(user);
      return res.status(403).json(rejection);
    }

    req.user = user;
    next();
  } catch (err) {
    console.error('[Auth] requireAuth database error:', err);
    return res.status(503).json({ error: 'Database connection temporarily unavailable.' });
  }
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return requireAuthWithOptions(req, res, next, { allowAdminCookie: false });
}

// Middleware: Require authenticated user regardless of pending/active status (for /auth/me status display)
export async function requireTokenOnly(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Session expired or invalid token.' });
  }
  try {
    await db.ensureLoaded();
    const user = await db.findOrFetchUserById(payload.userId);
    if (!user || isUserDeleted(user)) {
      return res.status(401).json({ error: 'User no longer exists or account is removed.' });
    }
    req.user = user;
    next();
  } catch (err) {
    console.error('[Auth] requireTokenOnly database error:', err);
    return res.status(503).json({ error: 'Database connection temporarily unavailable.' });
  }
}

// Middleware: Require Admin or Super Admin role (supports Bearer or isolated HTTP-only admin cookie)
export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuthWithOptions(
    req,
    res,
    () => {
      if (!req.user || !isAdminRole(req.user.role)) {
        if (req.user) {
          db.addAuditLog({
            adminId: req.user.id,
            adminUsername: req.user.username,
            action: 'UNAUTHORIZED_ADMIN_ACCESS_ATTEMPT',
            targetType: 'auth',
            details: `User attempted to access admin endpoint: ${req.method} ${req.originalUrl}`,
            ipAddress: req.ip || req.socket.remoteAddress,
          });
        }

        return res.status(403).json({
          error: 'Forbidden. Administrative privileges are required to access this resource.',
        });
      }

      next();
    },
    { allowAdminCookie: true }
  );
}

// Middleware: Require Super Admin role
export function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAdmin(req, res, () => {
    if (!req.user || req.user.role !== 'super_admin') {
      return res.status(403).json({
        error: 'Forbidden. Super Admin privileges are required for this operation.',
      });
    }
    next();
  });
}
