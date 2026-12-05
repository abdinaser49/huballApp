import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

const SECRET_FILE = path.resolve(process.cwd(), 'data', '.session_secret');
let cachedSecret: Buffer | null = null;

function getSessionSecret(): Buffer {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return Buffer.from(envSecret, 'utf8');
  }
  if (cachedSecret) {
    return cachedSecret;
  }
  try {
    fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
    if (fs.existsSync(SECRET_FILE)) {
      const stored = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (stored.length >= 32) {
        cachedSecret = Buffer.from(stored, 'hex');
        return cachedSecret;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(SECRET_FILE, generated.toString('hex'), { mode: 0o600 });
    cachedSecret = generated;
    return generated;
  } catch {
    cachedSecret = crypto.randomBytes(32);
    return cachedSecret;
  }
}

export const SESSION_COOKIE_NAME = 'hubaal_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] ?? '').toLowerCase();
  return req.secure || proto.includes('https');
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  const secure = isHttpsRequest(req);
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response) {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export interface TokenPayload {
  sub: string;
  username: string;
  role: 'super_admin' | 'business_admin' | 'staff';
  businessId: string | null;
  exp: number;
}

export function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.sub || !payload.role || typeof payload.exp !== 'number') {
      return null;
    }
    if (Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  auth?: {
    profileId: string;
    username: string;
    fullName: string;
    phone?: string;
    role: 'super_admin' | 'business_admin' | 'staff';
    businessId: string | null;
    businessName?: string;
    currency?: string;
  };
}

function extractRequestToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }

  const profile = db
    .prepare(
      `SELECT p.id, p.username, p.full_name, p.phone, p.role, p.business_id, p.is_active,
              b.name AS business_name, b.status AS business_status, b.currency AS business_currency
       FROM profiles p
       LEFT JOIN businesses b ON b.id = p.business_id
       WHERE p.id = ?`
    )
    .get(payload.sub) as
    | {
        id: string;
        username: string;
        full_name: string;
        phone: string | null;
        role: 'super_admin' | 'business_admin' | 'staff';
        business_id: string | null;
        is_active: number;
        business_name: string | null;
        business_status: string | null;
        business_currency: string | null;
      }
    | undefined;

  if (!profile || profile.is_active !== 1) {
    res.status(401).json({ error: 'Account is inactive or removed' });
    return;
  }

  if (profile.role !== 'super_admin') {
    if (!profile.business_id || profile.business_status !== 'active') {
      res.status(403).json({ error: 'Business account is suspended or unavailable' });
      return;
    }
  }

  // Sliding refresh if token is older than 15 days
  if (payload.exp - Date.now() < SESSION_TTL_MS / 2) {
    const refreshed = signToken({
      sub: profile.id,
      username: profile.username,
      role: profile.role,
      businessId: profile.business_id,
    });
    setSessionCookie(req, res, refreshed);
  }

  req.auth = {
    profileId: profile.id,
    username: profile.username,
    fullName: profile.full_name,
    phone: profile.phone ?? '',
    role: profile.role,
    businessId: profile.business_id,
    businessName: profile.business_name ?? undefined,
    currency: profile.business_currency ?? 'USD',
  };
  next();
}

async function verifySupabaseSuperAdmin(token: string): Promise<AuthenticatedRequest['auth'] | null> {
  const supabaseUrl =
    process.env.VITE_SUPABASE_URL || 'https://cxxzqdwoeiuasmbvqlsx.supabase.co';
  const supabaseKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    'sb_publishable_cB1d23tsdx7hPHdi3d_yrg_C1vF0OMO';
  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` },
    });
    if (!userRes.ok) return null;
    const user = (await userRes.json()) as { id?: string };
    if (!user.id) return null;

    const profRes = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&role=eq.super_admin&is_active=eq.true&select=id,username,full_name,role,business_id`,
      { headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` } }
    );
    if (!profRes.ok) return null;
    const rows = (await profRes.json()) as Array<{
      id: string;
      username: string;
      full_name: string;
      role: 'super_admin';
      business_id: string | null;
    }>;
    const prof = rows[0];
    if (!prof) return null;
    return {
      profileId: prof.id,
      username: prof.username,
      fullName: prof.full_name,
      role: prof.role,
      businessId: prof.business_id,
    };
  } catch {
    return null;
  }
}

export async function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractRequestToken(req);
  if (token && !verifyToken(token)) {
    const supaAuth = await verifySupabaseSuperAdmin(token);
    if (supaAuth) {
      req.auth = supaAuth;
      next();
      return;
    }
  }

  requireAuth(req, res, () => {
    if (req.auth?.role !== 'super_admin') {
      res.status(403).json({ error: 'Super Admin access required' });
      return;
    }
    next();
  });
}

export function requireBusiness(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.auth?.businessId || req.auth.role === 'super_admin') {
      res.status(403).json({ error: 'Business account access required' });
      return;
    }
    next();
  });
}
