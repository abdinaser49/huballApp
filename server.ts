import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { db, ensureBusinessPaymentMethods, generateId, round2 } from './src/server/db.ts';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  hashPassword,
  requireAuth,
  requireBusiness,
  requireSuperAdmin,
  setSessionCookie,
  signToken,
  verifyPassword,
} from './src/server/auth.ts';
import { DELIVERABLE_FILES } from './src/server/deliverables.ts';
import { buildZip, collectDirectoryEntries } from './src/server/zip.ts';
import { normalizeProductImageUrl } from './src/lib/imageUtils.ts';

dotenv.config();

const app = express();
app.use(express.json({ limit: '2mb' }));

// Verify same-origin on cookie-authenticated mutations when Authorization Bearer is not provided
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.headers.authorization) {
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (origin && host) {
      try {
        const originHost = new URL(String(origin)).host;
        if (originHost !== String(host)) {
          res.status(403).json({ error: 'Cross-origin request rejected.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Invalid origin header.' });
        return;
      }
    }
  }
  next();
});

function normalizePhone(raw: string): string {
  let cleaned = raw.trim().replace(/[\s\-()]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  } else if (/^0[679]\d{7,8}$/.test(cleaned)) {
    cleaned = '+252' + cleaned.slice(1);
  } else if (/^[679]\d{7,8}$/.test(cleaned)) {
    cleaned = '+252' + cleaned;
  } else if (/^252\d{7,9}$/.test(cleaned)) {
    cleaned = '+' + cleaned;
  } else if (/^\d{8,15}$/.test(cleaned)) {
    cleaned = '+' + cleaned;
  }
  return /^\+[1-9]\d{6,14}$/.test(cleaned) ? cleaned : '';
}

function logAudit(params: {
  businessId: string | null;
  actorId: string | null;
  actorUsername: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
}) {
  db.prepare(
    `INSERT INTO audit_logs (id, business_id, actor_id, actor_username, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateId('aud'),
    params.businessId,
    params.actorId,
    params.actorUsername,
    params.action,
    params.entityType,
    params.entityId ?? '',
    JSON.stringify(params.details ?? {})
  );
}

function getDateRangeBounds(
  period: string,
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string } {
  const now = new Date();
  const toIso = (d: Date) => d.toISOString().slice(0, 10);

  if (period === 'today') {
    const today = toIso(now);
    return { startDate: today, endDate: today };
  }
  if (period === 'yesterday') {
    const y = new Date(now);
    y.setUTCDate(y.getUTCDate() - 1);
    const yStr = toIso(y);
    return { startDate: yStr, endDate: yStr };
  }
  if (period === 'this_week') {
    const start = new Date(now);
    const day = start.getUTCDay();
    const diff = day === 0 ? 6 : day - 1;
    start.setUTCDate(start.getUTCDate() - diff);
    return { startDate: toIso(start), endDate: toIso(now) };
  }
  if (period === 'this_month') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return { startDate: toIso(start), endDate: toIso(now) };
  }
  if (period === 'this_year' || period === 'annual') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    return { startDate: toIso(start), endDate: toIso(now) };
  }
  if (period === 'custom' && customStart && customEnd) {
    return { startDate: customStart.slice(0, 10), endDate: customEnd.slice(0, 10) };
  }
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { startDate: toIso(start), endDate: toIso(now) };
}

function runTx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const res = fn();
    db.exec('COMMIT');
    return res;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

// ============================================================================
// AUTHENTICATION ROUTES (Public registration is strictly disabled)
// ============================================================================

app.get('/api/auth/setup-status', (_req, res) => {
  const adminRow = db
    .prepare(`SELECT id FROM profiles WHERE role = 'super_admin' LIMIT 1`)
    .get() as { id: string } | undefined;
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  res.json({
    needsAdminSetup: !adminRow && !envConfigured,
    envPasscodeConfigured: envConfigured,
  });
});

app.post('/api/auth/setup-admin', (req, res) => {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    res.status(403).json({ error: 'Super Admin is managed by server environment configuration.' });
    return;
  }
  const existing = db.prepare(`SELECT id FROM profiles WHERE role = 'super_admin' LIMIT 1`).get();
  if (existing) {
    res.status(409).json({ error: 'Super Admin account already claimed.' });
    return;
  }

  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const fullName = String(req.body?.fullName ?? 'Super Admin').trim();
  const password = String(req.body?.password ?? '');

  if (username.length < 3 || !/^[a-z0-9_.-]+$/.test(username)) {
    res.status(400).json({ error: 'Username must be at least 3 alphanumeric characters.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const profileId = generateId('adm');
  const passwordHash = hashPassword(password);

  db.prepare(
    `INSERT INTO profiles (id, business_id, username, full_name, role, password_hash, is_active)
     VALUES (?, NULL, ?, ?, 'super_admin', ?, 1)`
  ).run(profileId, username, fullName || 'Super Admin', passwordHash);

  logAudit({
    businessId: null,
    actorId: profileId,
    actorUsername: username,
    action: 'ADMIN_CLAIMED',
    entityType: 'profile',
    entityId: profileId,
  });

  const token = signToken({
    sub: profileId,
    username,
    role: 'super_admin',
    businessId: null,
  });
  setSessionCookie(req, res, token);

  res.status(201).json({
    token,
    user: {
      profileId,
      username,
      fullName: fullName || 'Super Admin',
      role: 'super_admin',
      businessId: null,
    },
  });
});

app.post('/api/auth/login', (req, res) => {
  const rawIdentifier = String(req.body?.identifier ?? req.body?.username ?? '').trim();
  const identifierLower = rawIdentifier.toLowerCase();
  const normalizedPhoneInput = normalizePhone(rawIdentifier);
  const password = String(req.body?.password ?? '');

  if (!rawIdentifier || !password) {
    res.status(400).json({ error: 'Gmail, phone, or username and password are required.' });
    return;
  }

  // Optional env passcode override for Super Admin
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode && identifierLower === 'admin') {
    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(envPasscode, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      let adminRow = db
        .prepare(`SELECT id, username, full_name FROM profiles WHERE role = 'super_admin' LIMIT 1`)
        .get() as { id: string; username: string; full_name: string } | undefined;
      if (!adminRow) {
        const id = generateId('adm');
        db.prepare(
          `INSERT INTO profiles (id, business_id, username, full_name, role, password_hash, is_active)
           VALUES (?, NULL, 'admin', 'Super Admin', 'super_admin', ?, 1)`
        ).run(id, hashPassword(envPasscode));
        adminRow = { id, username: 'admin', full_name: 'Super Admin' };
      }
      const token = signToken({
        sub: adminRow.id,
        username: adminRow.username,
        role: 'super_admin',
        businessId: null,
      });
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: {
          profileId: adminRow.id,
          username: adminRow.username,
          fullName: adminRow.full_name,
          role: 'super_admin',
          businessId: null,
        },
      });
      return;
    }
  }

  const profile = db
    .prepare(
      `SELECT p.id, p.business_id, p.username, p.full_name, p.phone, p.role, p.password_hash, p.is_active,
              b.name AS business_name, b.status AS business_status, b.currency AS business_currency
       FROM profiles p
       LEFT JOIN businesses b ON b.id = p.business_id
       WHERE p.username = ?
          OR (p.email != '' AND LOWER(p.email) = ?)
          OR (? != '' AND p.phone = ?)
       LIMIT 1`
    )
    .get(identifierLower, identifierLower, normalizedPhoneInput, normalizedPhoneInput) as
    | {
        id: string;
        business_id: string | null;
        username: string;
        full_name: string;
        phone: string | null;
        role: 'super_admin' | 'business_admin' | 'staff';
        password_hash: string;
        is_active: number;
        business_name: string | null;
        business_status: string | null;
        business_currency: string | null;
      }
    | undefined;

  if (!profile || !verifyPassword(password, profile.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  if (profile.is_active !== 1) {
    res.status(403).json({ error: 'This user account has been disabled.' });
    return;
  }

  if (profile.role !== 'super_admin' && profile.business_status !== 'active') {
    res.status(403).json({ error: 'This business account is currently suspended. Contact Super Admin.' });
    return;
  }

  const token = signToken({
    sub: profile.id,
    username: profile.username,
    role: profile.role,
    businessId: profile.business_id,
  });
  setSessionCookie(req, res, token);

  logAudit({
    businessId: profile.business_id,
    actorId: profile.id,
    actorUsername: profile.username,
    action: 'LOGIN',
    entityType: 'session',
  });

  res.json({
    token,
    user: {
      profileId: profile.id,
      username: profile.username,
      fullName: profile.full_name,
      phone: profile.phone ?? '',
      role: profile.role,
      businessId: profile.business_id,
      businessName: profile.business_name ?? undefined,
      currency: profile.business_currency ?? 'USD',
    },
  });
});

app.post('/api/auth/signup', (req, res) => {
  const businessName = String(req.body?.businessName ?? '').trim();
  const ownerName = String(req.body?.ownerName ?? '').trim();
  const rawEmail = String(req.body?.email ?? '').trim().toLowerCase();
  const rawPhone = String(req.body?.phone ?? '').trim();
  const normalizedPhone = rawPhone ? normalizePhone(rawPhone) : '';
  const rawUsername = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!businessName || !ownerName) {
    res.status(400).json({ error: 'Business name and owner name are required.' });
    return;
  }
  if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    res.status(400).json({ error: 'Please enter a valid Gmail or email address.' });
    return;
  }
  if (!rawEmail && (!rawUsername || rawUsername.length < 3 || !/^[a-z0-9_.-]+$/.test(rawUsername))) {
    res.status(400).json({ error: 'Gmail address or valid username is required.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  if (rawEmail) {
    const emailTaken = db.prepare(`SELECT id FROM profiles WHERE LOWER(email) = ?`).get(rawEmail);
    if (emailTaken) {
      res.status(409).json({ error: 'This Gmail address is already registered.' });
      return;
    }
  }
  if (normalizedPhone) {
    const phoneTaken = db.prepare(`SELECT id FROM profiles WHERE phone = ?`).get(normalizedPhone);
    if (phoneTaken) {
      res.status(409).json({ error: 'This phone number is already registered.' });
      return;
    }
  }

  let username = rawUsername;
  if (!username) {
    const localPart = rawEmail.split('@')[0].replace(/[^a-z0-9_.-]/g, '') || 'user';
    const base = localPart.length >= 3 ? localPart.slice(0, 24) : `usr_${localPart}`;
    username = base;
    const exists = db.prepare(`SELECT id FROM profiles WHERE username = ?`).get(username);
    if (exists) {
      username = `${base}_${crypto.randomInt(1000, 9999)}`;
    }
  } else {
    const existing = db.prepare(`SELECT id FROM profiles WHERE username = ?`).get(username);
    if (existing) {
      res.status(409).json({ error: 'Username is already taken.' });
      return;
    }
  }

  const businessId = generateId('biz');
  const profileId = generateId('usr');
  const passwordHash = hashPassword(password);

  runTx(() => {
    db.prepare(
      `INSERT INTO businesses (id, name, owner_name, phone, email, address, currency, status)
       VALUES (?, ?, ?, ?, ?, '', 'USD', 'active')`
    ).run(businessId, businessName, ownerName, normalizedPhone || rawPhone, rawEmail);

    db.prepare(
      `INSERT INTO profiles (id, business_id, username, full_name, email, phone, role, password_hash, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 'business_admin', ?, 1)`
    ).run(profileId, businessId, username, ownerName, rawEmail, normalizedPhone || rawPhone, passwordHash);

    db.prepare(`INSERT INTO categories (id, business_id, name) VALUES (?, ?, 'General')`).run(
      generateId('cat'),
      businessId
    );

    ensureBusinessPaymentMethods(businessId);

    logAudit({
      businessId,
      actorId: profileId,
      actorUsername: username,
      action: 'SIGNUP_BUSINESS',
      entityType: 'business',
      entityId: businessId,
      details: { businessName, ownerName, email: rawEmail },
    });
  });

  const token = signToken({
    sub: profileId,
    username,
    role: 'business_admin',
    businessId,
  });
  setSessionCookie(req, res, token);

  res.status(201).json({
    token,
    user: {
      profileId,
      username,
      fullName: ownerName,
      phone: normalizedPhone || rawPhone,
      role: 'business_admin',
      businessId,
      businessName,
      currency: 'USD',
    },
  });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ loggedOut: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.auth });
});

app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const auth = req.auth!;
  const fullName = String(req.body?.fullName ?? '').trim();
  const rawPhone = String(req.body?.phone ?? '').trim();
  const normalizedPhone = rawPhone ? normalizePhone(rawPhone) || rawPhone : '';
  const businessName = String(req.body?.businessName ?? '').trim();
  const currentPassword = String(req.body?.currentPassword ?? '');
  const newPassword = String(req.body?.newPassword ?? '');

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }

  if (normalizedPhone) {
    const phoneTaken = db
      .prepare(`SELECT id FROM profiles WHERE phone = ? AND id != ?`)
      .get(normalizedPhone, auth.profileId);
    if (phoneTaken) {
      res.status(409).json({ error: 'This phone number is already registered.' });
      return;
    }
  }

  let nextPasswordHash: string | null = null;
  if (newPassword) {
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const existing = db
      .prepare(`SELECT password_hash FROM profiles WHERE id = ?`)
      .get(auth.profileId) as { password_hash: string } | undefined;
    if (!existing || !currentPassword || !verifyPassword(currentPassword, existing.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    nextPasswordHash = hashPassword(newPassword);
  }

  runTx(() => {
    if (nextPasswordHash) {
      db.prepare(
        `UPDATE profiles SET full_name = ?, phone = ?, password_hash = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(fullName, normalizedPhone, nextPasswordHash, auth.profileId);
    } else {
      db.prepare(
        `UPDATE profiles SET full_name = ?, phone = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(fullName, normalizedPhone, auth.profileId);
    }

    if (auth.role === 'business_admin' && auth.businessId) {
      db.prepare(
        `UPDATE businesses
         SET name = COALESCE(NULLIF(?, ''), name),
             owner_name = ?,
             phone = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(businessName, fullName, normalizedPhone, auth.businessId);
    }

    logAudit({
      businessId: auth.businessId,
      actorId: auth.profileId,
      actorUsername: auth.username,
      action: 'UPDATE_PROFILE',
      entityType: 'profile',
      entityId: auth.profileId,
      details: {
        fullName,
        phone: normalizedPhone,
        businessName: auth.role === 'business_admin' ? businessName || auth.businessName : undefined,
        passwordChanged: Boolean(nextPasswordHash),
      },
    });
  });

  const updated = db
    .prepare(
      `SELECT p.id, p.username, p.full_name, p.phone, p.role, p.business_id,
              b.name AS business_name, b.currency AS business_currency
       FROM profiles p
       LEFT JOIN businesses b ON b.id = p.business_id
       WHERE p.id = ?`
    )
    .get(auth.profileId) as {
    id: string;
    username: string;
    full_name: string;
    phone: string | null;
    role: 'super_admin' | 'business_admin' | 'staff';
    business_id: string | null;
    business_name: string | null;
    business_currency: string | null;
  };

  res.json({
    user: {
      profileId: updated.id,
      username: updated.username,
      fullName: updated.full_name,
      phone: updated.phone ?? '',
      role: updated.role,
      businessId: updated.business_id,
      businessName: updated.business_name ?? undefined,
      currency: updated.business_currency ?? 'USD',
    },
  });
});

// ============================================================================
// SUPER ADMIN ROUTES
// ============================================================================

app.get('/api/admin/overview', requireSuperAdmin, (_req, res) => {
  const counts = db
    .prepare(
      `SELECT
         COUNT(*) AS totalBusinesses,
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeBusinesses,
         SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspendedBusinesses
       FROM businesses`
    )
    .get() as { totalBusinesses: number; activeBusinesses: number | null; suspendedBusinesses: number | null };

  const totals = db
    .prepare(
      `SELECT
         COALESCE((SELECT SUM(total_amount) FROM sales WHERE status = 'confirmed'), 0) AS totalNetworkSales,
         COALESCE((SELECT SUM(total_amount) FROM purchases WHERE status = 'confirmed'), 0) AS totalNetworkPurchases,
         COALESCE((SELECT COUNT(*) FROM products), 0) AS totalProducts`
    )
    .get() as { totalNetworkSales: number; totalNetworkPurchases: number; totalProducts: number };

  res.json({
    totalBusinesses: counts.totalBusinesses ?? 0,
    activeBusinesses: counts.activeBusinesses ?? 0,
    suspendedBusinesses: counts.suspendedBusinesses ?? 0,
    totalNetworkSales: round2(totals.totalNetworkSales ?? 0),
    totalNetworkPurchases: round2(totals.totalNetworkPurchases ?? 0),
    totalProducts: totals.totalProducts ?? 0,
  });
});

app.get('/api/admin/businesses', requireSuperAdmin, (req, res) => {
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const status = String(req.query.status ?? 'all');

  let where = 'WHERE 1=1';
  const params: (string | number)[] = [];
  if (status === 'active' || status === 'suspended') {
    where += ' AND b.status = ?';
    params.push(status);
  }
  if (search) {
    where += ' AND (LOWER(b.name) LIKE ? OR LOWER(b.owner_name) LIKE ? OR LOWER(p.username) LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q);
  }

  const rows = db
    .prepare(
      `SELECT b.*,
              p.id AS primary_profile_id,
              p.username AS username,
              COALESCE((SELECT SUM(total_amount) FROM sales s WHERE s.business_id = b.id AND s.status = 'confirmed'), 0) AS total_sales,
              COALESCE((SELECT COUNT(*) FROM products pr WHERE pr.business_id = b.id), 0) AS product_count
       FROM businesses b
       LEFT JOIN profiles p ON p.business_id = b.id AND p.role = 'business_admin'
       ${where}
       ORDER BY b.created_at DESC`
    )
    .all(...params);

  res.json({ businesses: rows });
});

app.post('/api/admin/businesses', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name ?? '').trim();
  const ownerName = String(req.body?.ownerName ?? '').trim();
  const phone = String(req.body?.phone ?? '').trim();
  const email = String(req.body?.email ?? '').trim();
  const address = String(req.body?.address ?? '').trim();
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!name || !ownerName) {
    res.status(400).json({ error: 'Business name and owner name are required.' });
    return;
  }
  if (username.length < 3 || !/^[a-z0-9_.-]+$/.test(username)) {
    res.status(400).json({ error: 'Username must be at least 3 alphanumeric characters (a-z, 0-9, _, ., -).' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const dup = db.prepare(`SELECT id FROM profiles WHERE username = ?`).get(username);
  if (dup) {
    res.status(409).json({ error: 'Username is already in use.' });
    return;
  }

  const businessId = generateId('biz');
  const profileId = generateId('usr');
  const passwordHash = hashPassword(password);

  runTx(() => {
    db.prepare(
      `INSERT INTO businesses (id, name, owner_name, phone, email, address, currency, status)
       VALUES (?, ?, ?, ?, ?, ?, 'USD', 'active')`
    ).run(businessId, name, ownerName, phone, email, address);

    db.prepare(
      `INSERT INTO profiles (id, business_id, username, full_name, role, password_hash, is_active)
       VALUES (?, ?, ?, ?, 'business_admin', ?, 1)`
    ).run(profileId, businessId, username, ownerName, passwordHash);

    db.prepare(`INSERT INTO categories (id, business_id, name) VALUES (?, ?, 'General')`).run(
      generateId('cat'),
      businessId
    );

    ensureBusinessPaymentMethods(businessId);

    logAudit({
      businessId,
      actorId: req.auth!.profileId,
      actorUsername: req.auth!.username,
      action: 'CREATE_BUSINESS',
      entityType: 'business',
      entityId: businessId,
      details: { name, username },
    });
  });

  res.status(201).json({ id: businessId, name, username });
});

app.put('/api/admin/businesses/:id', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const existing = db.prepare(`SELECT id FROM businesses WHERE id = ?`).get(id);
  if (!existing) {
    res.status(404).json({ error: 'Business not found.' });
    return;
  }

  const name = String(req.body?.name ?? '').trim();
  const ownerName = String(req.body?.ownerName ?? '').trim();
  const phone = String(req.body?.phone ?? '').trim();
  const email = String(req.body?.email ?? '').trim();
  const address = String(req.body?.address ?? '').trim();

  if (!name || !ownerName) {
    res.status(400).json({ error: 'Business name and owner name are required.' });
    return;
  }

  runTx(() => {
    db.prepare(
      `UPDATE businesses
       SET name = ?, owner_name = ?, phone = ?, email = ?, address = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(name, ownerName, phone, email, address, id);

    db.prepare(
      `UPDATE profiles SET full_name = ?, updated_at = datetime('now')
       WHERE business_id = ? AND role = 'business_admin'`
    ).run(ownerName, id);

    logAudit({
      businessId: id,
      actorId: req.auth!.profileId,
      actorUsername: req.auth!.username,
      action: 'UPDATE_BUSINESS',
      entityType: 'business',
      entityId: id,
      details: { name, ownerName },
    });
  });

  res.json({ updated: true });
});

app.patch('/api/admin/businesses/:id/status', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const status = String(req.body?.status ?? '');
  if (status !== 'active' && status !== 'suspended') {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }

  const result = db
    .prepare(`UPDATE businesses SET status = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(status, id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Business not found.' });
    return;
  }

  logAudit({
    businessId: id,
    actorId: req.auth!.profileId,
    actorUsername: req.auth!.username,
    action: status === 'suspended' ? 'SUSPEND_BUSINESS' : 'REACTIVATE_BUSINESS',
    entityType: 'business',
    entityId: id,
  });

  res.json({ status });
});

app.post('/api/admin/businesses/:id/reset-password', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const newPassword = String(req.body?.newPassword ?? '');
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }

  const passwordHash = hashPassword(newPassword);
  const result = db
    .prepare(
      `UPDATE profiles SET password_hash = ?, updated_at = datetime('now')
       WHERE business_id = ? AND role = 'business_admin'`
    )
    .run(passwordHash, id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Business account profile not found.' });
    return;
  }

  logAudit({
    businessId: id,
    actorId: req.auth!.profileId,
    actorUsername: req.auth!.username,
    action: 'RESET_BUSINESS_PASSWORD',
    entityType: 'profile',
    entityId: id,
  });

  res.json({ reset: true });
});

app.post('/api/admin/businesses/:id/seed-demo', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const existingBiz = db.prepare(`SELECT id, name FROM businesses WHERE id = ?`).get(id) as
    | { id: string; name: string }
    | undefined;
  if (!existingBiz) {
    res.status(404).json({ error: 'Business not found.' });
    return;
  }

  const count = db.prepare(`SELECT COUNT(*) AS cnt FROM products WHERE business_id = ?`).get(id) as {
    cnt: number;
  };
  if (count.cnt > 0) {
    res.status(409).json({ error: 'Business already has inventory data.' });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const yesterdayD = new Date();
  yesterdayD.setUTCDate(yesterdayD.getUTCDate() - 1);
  const yesterday = yesterdayD.toISOString().slice(0, 10);

  runTx(() => {
    const catFood = generateId('cat');
    const catElec = generateId('cat');
    const catHome = generateId('cat');
    db.prepare(`INSERT OR IGNORE INTO categories (id, business_id, name) VALUES (?, ?, 'Groceries & Food')`).run(catFood, id);
    db.prepare(`INSERT OR IGNORE INTO categories (id, business_id, name) VALUES (?, ?, 'Electronics')`).run(catElec, id);
    db.prepare(`INSERT OR IGNORE INTO categories (id, business_id, name) VALUES (?, ?, 'Household')`).run(catHome, id);

    const sup1 = generateId('sup');
    const sup2 = generateId('sup');
    db.prepare(`INSERT INTO suppliers (id, business_id, name, phone) VALUES (?, ?, 'Bakaara Wholesale Ltd', '+252 61 5001122')`).run(sup1, id);
    db.prepare(`INSERT INTO suppliers (id, business_id, name, phone) VALUES (?, ?, 'Red Sea Trading Co', '+252 61 5889900')`).run(sup2, id);

    const products = [
      { id: generateId('prd'), cat: catFood, name: 'Basmati Rice 25kg', sku: 'GR-101', cost: 22.0, sell: 28.5, qty: 40 },
      { id: generateId('prd'), cat: catFood, name: 'Cooking Oil 5L', sku: 'GR-102', cost: 8.5, sell: 12.0, qty: 65 },
      { id: generateId('prd'), cat: catFood, name: 'Refined Sugar 50kg', sku: 'GR-103', cost: 34.0, sell: 42.0, qty: 24 },
      { id: generateId('prd'), cat: catElec, name: 'Solar Inverter 1500W', sku: 'EL-201', cost: 145.0, sell: 195.0, qty: 9 },
      { id: generateId('prd'), cat: catElec, name: 'LED Floodlight 100W', sku: 'EL-202', cost: 16.0, sell: 24.0, qty: 32 },
      { id: generateId('prd'), cat: catHome, name: 'Detergent Powder 10kg', sku: 'HM-301', cost: 11.0, sell: 15.5, qty: 4 },
    ];

    for (const p of products) {
      db.prepare(
        `INSERT INTO products (id, business_id, category_id, name, sku, purchase_price, selling_price, quantity, low_stock_threshold)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5)`
      ).run(p.id, id, p.cat, p.name, p.sku, p.cost, p.sell, p.qty);
      db.prepare(
        `INSERT INTO stock_movements (id, business_id, product_id, product_name, movement_type, quantity_change, balance_after, unit_cost, notes, created_by)
         VALUES (?, ?, ?, ?, 'initial', ?, ?, ?, 'Sample opening stock', ?)`
      ).run(generateId('stk'), id, p.id, p.name, p.qty, p.qty, p.cost, req.auth!.profileId);
    }

    // Sample Purchase yesterday
    const purId = generateId('pur');
    db.prepare(
      `INSERT INTO purchases (id, business_id, supplier_id, supplier_name, purchase_date, total_amount, payment_status, status, notes, created_by)
       VALUES (?, ?, ?, 'Bakaara Wholesale Ltd', ?, 590.00, 'paid', 'confirmed', 'Restock shipment', ?)`
    ).run(purId, id, sup1, yesterday, req.auth!.profileId);
    db.prepare(
      `INSERT INTO purchase_items (id, business_id, purchase_id, product_id, product_name, quantity, unit_purchase_price, total_cost)
       VALUES (?, ?, ?, ?, ?, 15, 22.00, 330.00)`
    ).run(generateId('pit'), id, purId, products[0].id, products[0].name);
    db.prepare(
      `INSERT INTO purchase_items (id, business_id, purchase_id, product_id, product_name, quantity, unit_purchase_price, total_cost)
       VALUES (?, ?, ?, ?, ?, 20, 13.00, 260.00)`
    ).run(generateId('pit'), id, purId, products[4].id, products[4].name);

    // Sample Sales today & yesterday
    const sale1Id = generateId('sal');
    db.prepare(
      `INSERT INTO sales (id, business_id, invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit, status, created_by)
       VALUES (?, ?, 'INV-1001', ?, 'Hilaal Mini Market', 'EVC Plus (Hormuud)', 489.00, 369.00, 120.00, 'confirmed', ?)`
    ).run(sale1Id, id, today, req.auth!.profileId);
    db.prepare(
      `INSERT INTO sale_items (id, business_id, sale_id, product_id, product_name, quantity, unit_selling_price, unit_cost_price, total_price, total_cost, gross_profit)
       VALUES (?, ?, ?, ?, ?, 10, 28.50, 22.00, 285.00, 220.00, 65.00)`
    ).run(generateId('sit'), id, sale1Id, products[0].id, products[0].name);
    db.prepare(
      `INSERT INTO sale_items (id, business_id, sale_id, product_id, product_name, quantity, unit_selling_price, unit_cost_price, total_price, total_cost, gross_profit)
       VALUES (?, ?, ?, ?, ?, 17, 12.00, 8.50, 204.00, 144.50, 59.50)`
    ).run(generateId('sit'), id, sale1Id, products[1].id, products[1].name);

    const sale2Id = generateId('sal');
    db.prepare(
      `INSERT INTO sales (id, business_id, invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit, status, created_by)
       VALUES (?, ?, 'INV-1002', ?, 'Al-Noor Hardware', 'ZAAD (Telesom)', 390.00, 290.00, 100.00, 'confirmed', ?)`
    ).run(sale2Id, id, yesterday, req.auth!.profileId);
    db.prepare(
      `INSERT INTO sale_items (id, business_id, sale_id, product_id, product_name, quantity, unit_selling_price, unit_cost_price, total_price, total_cost, gross_profit)
       VALUES (?, ?, ?, ?, ?, 2, 195.00, 145.00, 390.00, 290.00, 100.00)`
    ).run(generateId('sit'), id, sale2Id, products[3].id, products[3].name);

    // Sample Expenses
    db.prepare(
      `INSERT INTO expenses (id, business_id, category, description, amount, expense_date, created_by)
       VALUES (?, ?, 'rent', 'Shop monthly rent', 120.00, ?, ?)`
    ).run(generateId('exp'), id, today, req.auth!.profileId);
    db.prepare(
      `INSERT INTO expenses (id, business_id, category, description, amount, expense_date, created_by)
       VALUES (?, ?, 'electricity', 'Solar & grid power', 35.00, ?, ?)`
    ).run(generateId('exp'), id, yesterday, req.auth!.profileId);
    db.prepare(
      `INSERT INTO expenses (id, business_id, category, description, amount, expense_date, created_by)
       VALUES (?, ?, 'transport', 'Delivery van fuel', 25.00, ?, ?)`
    ).run(generateId('exp'), id, today, req.auth!.profileId);

    logAudit({
      businessId: id,
      actorId: req.auth!.profileId,
      actorUsername: req.auth!.username,
      action: 'SEED_DEMO_DATA',
      entityType: 'business',
      entityId: id,
    });
  });

  res.json({ seeded: true });
});

app.get('/api/admin/deliverables', requireSuperAdmin, (_req, res) => {
  const flutterDir = path.resolve(process.cwd(), 'flutter_app');
  const diskEntries = collectDirectoryEntries(flutterDir, 'flutter_app').map((e) => ({
    id: e.name.replace(/[^a-zA-Z0-9]/g, '-'),
    path: e.name,
    title: e.name.split('/').pop() || e.name,
    category: e.name.endsWith('.md') ? ('docs' as const) : ('flutter' as const),
    language: e.name.endsWith('.dart') ? 'dart' : e.name.endsWith('.yaml') ? 'yaml' : 'markdown',
    content: e.data.toString('utf8'),
  }));
  const sqlFiles = DELIVERABLE_FILES.filter((f) => f.category === 'sql');
  res.json({ files: [...sqlFiles, ...diskEntries] });
});

app.get('/api/admin/flutter-zip', requireSuperAdmin, (_req, res) => {
  const flutterDir = path.resolve(process.cwd(), 'flutter_app');
  const flutterEntries = collectDirectoryEntries(flutterDir, 'hubaal_sales_flutter');
  const sqlEntries = DELIVERABLE_FILES.filter((f) => f.category === 'sql').map((f) => ({
    name: `hubaal_sales_flutter/${f.path}`,
    data: Buffer.from(f.content, 'utf8'),
  }));
  const zipBuffer = buildZip([...flutterEntries, ...sqlEntries]);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="hubaal-sales-flutter.zip"');
  res.send(zipBuffer);
});

// ============================================================================
// BUSINESS ROUTES (Strictly isolated by req.auth.businessId)
// ============================================================================

app.get('/api/business/dashboard', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const period = String(req.query.period ?? 'this_month');
  const startParam = req.query.startDate ? String(req.query.startDate) : undefined;
  const endParam = req.query.endDate ? String(req.query.endDate) : undefined;
  const { startDate, endDate } = getDateRangeBounds(period, startParam, endParam);

  const salesSummary = db
    .prepare(
      `SELECT COALESCE(SUM(total_amount), 0) AS totalSales,
              COALESCE(SUM(total_cogs), 0) AS totalCogs,
              COUNT(*) AS salesCount
       FROM sales
       WHERE business_id = ? AND status = 'confirmed' AND sale_date BETWEEN ? AND ?`
    )
    .get(businessId, startDate, endDate) as { totalSales: number; totalCogs: number; salesCount: number };

  const purchaseSummary = db
    .prepare(
      `SELECT COALESCE(SUM(total_amount), 0) AS totalPurchases, COUNT(*) AS purchasesCount
       FROM purchases
       WHERE business_id = ? AND status = 'confirmed' AND purchase_date BETWEEN ? AND ?`
    )
    .get(businessId, startDate, endDate) as { totalPurchases: number; purchasesCount: number };

  const expenseSummary = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS totalExpenses, COUNT(*) AS expensesCount
       FROM expenses
       WHERE business_id = ? AND expense_date BETWEEN ? AND ?`
    )
    .get(businessId, startDate, endDate) as { totalExpenses: number; expensesCount: number };

  const inventorySummary = db
    .prepare(
      `SELECT COALESCE(SUM(quantity * purchase_price), 0) AS remainingStockValue,
              COUNT(*) AS totalProducts,
              SUM(CASE WHEN quantity <= low_stock_threshold THEN 1 ELSE 0 END) AS lowStockCount
       FROM products
       WHERE business_id = ?`
    )
    .get(businessId) as { remainingStockValue: number; totalProducts: number; lowStockCount: number | null };

  const totalSales = round2(salesSummary.totalSales);
  const cogs = round2(salesSummary.totalCogs);
  const totalPurchases = round2(purchaseSummary.totalPurchases);
  const totalExpenses = round2(expenseSummary.totalExpenses);
  const grossProfit = round2(totalSales - cogs);
  const netProfit = round2(grossProfit - totalExpenses);
  const remainingStockValue = round2(inventorySummary.remainingStockValue);

  const dailySeries = db
    .prepare(
      `SELECT sale_date AS date,
              ROUND(SUM(total_amount), 2) AS sales,
              ROUND(SUM(total_cogs), 2) AS cogs,
              ROUND(SUM(gross_profit), 2) AS grossProfit
       FROM sales
       WHERE business_id = ? AND status = 'confirmed' AND sale_date BETWEEN ? AND ?
       GROUP BY sale_date
       ORDER BY sale_date ASC
       LIMIT 31`
    )
    .all(businessId, startDate, endDate);

  const lowStockProducts = db
    .prepare(
      `SELECT id, name, sku, quantity, low_stock_threshold, purchase_price, selling_price
       FROM products
       WHERE business_id = ? AND quantity <= low_stock_threshold
       ORDER BY quantity ASC
       LIMIT 8`
    )
    .all(businessId);

  const recentSales = db
    .prepare(
      `SELECT id, invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit
       FROM sales
       WHERE business_id = ? AND status = 'confirmed'
       ORDER BY sale_date DESC, created_at DESC
       LIMIT 6`
    )
    .all(businessId);

  const expenseBreakdown = db
    .prepare(
      `SELECT category, ROUND(SUM(amount), 2) AS total
       FROM expenses
       WHERE business_id = ? AND expense_date BETWEEN ? AND ?
       GROUP BY category
       ORDER BY total DESC`
    )
    .all(businessId, startDate, endDate);

  res.json({
    range: { startDate, endDate, period },
    kpis: {
      totalSales,
      totalPurchases,
      cogs,
      totalExpenses,
      grossProfit,
      netProfit,
      remainingStockValue,
      salesCount: salesSummary.salesCount,
      purchasesCount: purchaseSummary.purchasesCount,
      expensesCount: expenseSummary.expensesCount,
      totalProducts: inventorySummary.totalProducts,
      lowStockCount: inventorySummary.lowStockCount ?? 0,
    },
    dailySeries,
    lowStockProducts,
    recentSales,
    expenseBreakdown,
  });
});

// Categories
app.get('/api/business/categories', requireBusiness, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(`SELECT id, name, created_at FROM categories WHERE business_id = ? ORDER BY name ASC`)
    .all(req.auth!.businessId!);
  res.json({ categories: rows });
});

app.post('/api/business/categories', requireBusiness, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  const existing = db
    .prepare(`SELECT id FROM categories WHERE business_id = ? AND LOWER(name) = LOWER(?)`)
    .get(req.auth!.businessId!, name);
  if (existing) {
    res.status(409).json({ error: 'Category already exists.' });
    return;
  }
  const id = generateId('cat');
  db.prepare(`INSERT INTO categories (id, business_id, name) VALUES (?, ?, ?)`).run(
    id,
    req.auth!.businessId!,
    name
  );
  res.status(201).json({ id, name });
});

app.delete('/api/business/categories/:id', requireBusiness, (req: AuthenticatedRequest, res) => {
  const result = db
    .prepare(`DELETE FROM categories WHERE id = ? AND business_id = ?`)
    .run(req.params.id, req.auth!.businessId!);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  res.json({ deleted: true });
});

// Suppliers
app.get('/api/business/suppliers', requireBusiness, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(`SELECT id, name, phone, email, address FROM suppliers WHERE business_id = ? ORDER BY name ASC`)
    .all(req.auth!.businessId!);
  res.json({ suppliers: rows });
});

app.post('/api/business/suppliers', requireBusiness, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name ?? '').trim();
  const phone = String(req.body?.phone ?? '').trim();
  const email = String(req.body?.email ?? '').trim();
  const address = String(req.body?.address ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }
  const id = generateId('sup');
  db.prepare(
    `INSERT INTO suppliers (id, business_id, name, phone, email, address) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, req.auth!.businessId!, name, phone, email, address);
  res.status(201).json({ id, name, phone, email, address });
});

// Payment Methods / Somali & Custom Payment Companies
app.get('/api/business/payment-methods', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  ensureBusinessPaymentMethods(businessId);
  const rows = db
    .prepare(
      `SELECT id, name, provider_type, is_default, created_at
       FROM payment_methods
       WHERE business_id = ?
       ORDER BY is_default DESC, created_at ASC, name ASC`
    )
    .all(businessId);
  res.json({ paymentMethods: rows });
});

app.post('/api/business/payment-methods', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const name = String(req.body?.name ?? '').trim();
  const providerType = String(req.body?.providerType ?? 'mobile_money');

  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'Payment company name must be between 2 and 60 characters.' });
    return;
  }
  if (!['cash', 'mobile_money', 'bank', 'credit'].includes(providerType)) {
    res.status(400).json({ error: 'Invalid payment provider category.' });
    return;
  }

  ensureBusinessPaymentMethods(businessId);
  const existing = db
    .prepare(`SELECT id FROM payment_methods WHERE business_id = ? AND LOWER(name) = LOWER(?)`)
    .get(businessId, name);
  if (existing) {
    res.status(409).json({ error: 'This payment company already exists.' });
    return;
  }

  const id = generateId('pm');
  db.prepare(
    `INSERT INTO payment_methods (id, business_id, name, provider_type, is_default)
     VALUES (?, ?, ?, ?, 0)`
  ).run(id, businessId, name, providerType);

  logAudit({
    businessId,
    actorId: req.auth!.profileId,
    actorUsername: req.auth!.username,
    action: 'ADD_PAYMENT_METHOD',
    entityType: 'payment_method',
    entityId: id,
    details: { name, providerType },
  });

  res.status(201).json({
    paymentMethod: {
      id,
      name,
      provider_type: providerType,
      is_default: 0,
    },
  });
});

app.delete('/api/business/payment-methods/:id', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const row = db
    .prepare(`SELECT id, name FROM payment_methods WHERE id = ? AND business_id = ?`)
    .get(req.params.id, businessId) as { id: string; name: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Payment company not found.' });
    return;
  }

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM payment_methods WHERE business_id = ?`)
    .get(businessId) as { cnt: number };
  if (countRow.cnt <= 1) {
    res.status(400).json({ error: 'At least one payment method must remain active.' });
    return;
  }

  db.prepare(`DELETE FROM payment_methods WHERE id = ? AND business_id = ?`).run(req.params.id, businessId);
  logAudit({
    businessId,
    actorId: req.auth!.profileId,
    actorUsername: req.auth!.username,
    action: 'DELETE_PAYMENT_METHOD',
    entityType: 'payment_method',
    entityId: req.params.id,
    details: { name: row.name },
  });
  res.json({ deleted: true });
});

app.post('/api/business/reset-data', requireBusiness, (req: AuthenticatedRequest, res) => {
  const auth = req.auth!;
  const businessId = auth.businessId!;

  if (auth.role !== 'business_admin') {
    res.status(403).json({ error: 'Only business admins can reset business data.' });
    return;
  }

  if (String(req.body?.confirmation ?? '').trim().toUpperCase() !== 'RESET') {
    res.status(400).json({ error: 'Confirmation text RESET is required.' });
    return;
  }

  runTx(() => {
    db.prepare(`DELETE FROM sale_payments WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM sale_items WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM sales WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM purchase_items WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM purchases WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM expenses WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM stock_movements WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM products WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM suppliers WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM categories WHERE business_id = ?`).run(businessId);
    db.prepare(`DELETE FROM audit_logs WHERE business_id = ?`).run(businessId);

    db.prepare(`INSERT INTO categories (id, business_id, name) VALUES (?, ?, 'General')`).run(
      generateId('cat'),
      businessId
    );

    ensureBusinessPaymentMethods(businessId);

    logAudit({
      businessId,
      actorId: auth.profileId,
      actorUsername: auth.username,
      action: 'RESET_BUSINESS_DATA',
      entityType: 'business',
      entityId: businessId,
    });
  });

  res.json({ reset: true });
});

// Products (Instant search & pagination)
app.get('/api/business/products', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const categoryId = String(req.query.categoryId ?? 'all');
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
  const offset = (page - 1) * limit;

  let where = 'WHERE p.business_id = ?';
  const params: (string | number)[] = [businessId];

  if (categoryId !== 'all' && categoryId) {
    where += ' AND p.category_id = ?';
    params.push(categoryId);
  }
  if (search) {
    where += ' AND (LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM products p ${where}`)
    .get(...params) as { total: number };

  const rows = db
    .prepare(
      `SELECT p.*, c.name AS category_name,
              ROUND(p.quantity * p.purchase_price, 2) AS stock_value
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       ${where}
       ORDER BY p.name ASC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({
    products: rows,
    pagination: {
      total: totalRow.total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
    },
  });
});

app.post('/api/business/products', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const name = String(req.body?.name ?? '').trim();
  const sku = String(req.body?.sku ?? '').trim();
  const categoryId = req.body?.categoryId ? String(req.body.categoryId) : null;
  const purchasePrice = Number(req.body?.purchasePrice);
  const sellingPrice = Number(req.body?.sellingPrice);
  const quantity = Number(req.body?.quantity ?? 0);
  const lowStockThreshold = Number(req.body?.lowStockThreshold ?? 5);
  const imageCheck = normalizeProductImageUrl(req.body?.imageUrl);

  if (!name) {
    res.status(400).json({ error: 'Product name is required.' });
    return;
  }
  if (imageCheck.error) {
    res.status(400).json({ error: imageCheck.error });
    return;
  }
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
    res.status(400).json({ error: 'Valid purchase price (>= 0) is required.' });
    return;
  }
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
    res.status(400).json({ error: 'Valid selling price (>= 0) is required.' });
    return;
  }
  if (!Number.isFinite(quantity) || quantity < 0) {
    res.status(400).json({ error: 'Valid quantity (>= 0) is required.' });
    return;
  }

  if (categoryId) {
    const cat = db
      .prepare(`SELECT id FROM categories WHERE id = ? AND business_id = ?`)
      .get(categoryId, businessId);
    if (!cat) {
      res.status(400).json({ error: 'Invalid category for this business.' });
      return;
    }
  }

  const productId = generateId('prd');
  runTx(() => {
    db.prepare(
      `INSERT INTO products (id, business_id, category_id, name, sku, image_url, purchase_price, selling_price, quantity, low_stock_threshold)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      productId,
      businessId,
      categoryId,
      name,
      sku,
      imageCheck.value,
      round2(purchasePrice),
      round2(sellingPrice),
      quantity,
      Math.max(0, lowStockThreshold)
    );

    if (quantity > 0) {
      db.prepare(
        `INSERT INTO stock_movements (id, business_id, product_id, product_name, movement_type, quantity_change, balance_after, unit_cost, notes, created_by)
         VALUES (?, ?, ?, ?, 'initial', ?, ?, ?, 'Initial stock on product creation', ?)`
      ).run(
        generateId('stk'),
        businessId,
        productId,
        name,
        quantity,
        quantity,
        round2(purchasePrice),
        req.auth!.profileId
      );
    }

    logAudit({
      businessId,
      actorId: req.auth!.profileId,
      actorUsername: req.auth!.username,
      action: 'CREATE_PRODUCT',
      entityType: 'product',
      entityId: productId,
      details: { name, quantity, purchasePrice, sellingPrice },
    });
  });

  res.status(201).json({ id: productId });
});

app.put('/api/business/products/:id', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const productId = req.params.id;
  const existing = db
    .prepare(`SELECT * FROM products WHERE id = ? AND business_id = ?`)
    .get(productId, businessId) as
    | { id: string; name: string; quantity: number; purchase_price: number; image_url?: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const name = String(req.body?.name ?? '').trim();
  const sku = String(req.body?.sku ?? '').trim();
  const categoryId = req.body?.categoryId ? String(req.body.categoryId) : null;
  const purchasePrice = Number(req.body?.purchasePrice);
  const sellingPrice = Number(req.body?.sellingPrice);
  const quantity = Number(req.body?.quantity);
  const lowStockThreshold = Number(req.body?.lowStockThreshold ?? 5);
  const imageCheck =
    req.body?.imageUrl === undefined
      ? { value: existing.image_url ?? '' }
      : normalizeProductImageUrl(req.body.imageUrl);

  if (!name) {
    res.status(400).json({ error: 'Product name is required.' });
    return;
  }
  if (imageCheck.error) {
    res.status(400).json({ error: imageCheck.error });
    return;
  }
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0 || !Number.isFinite(sellingPrice) || sellingPrice < 0) {
    res.status(400).json({ error: 'Prices must be non-negative numbers.' });
    return;
  }
  if (!Number.isFinite(quantity) || quantity < 0) {
    res.status(400).json({ error: 'Quantity must be non-negative.' });
    return;
  }

  runTx(() => {
    db.prepare(
      `UPDATE products
       SET name = ?, sku = ?, category_id = ?, image_url = ?, purchase_price = ?, selling_price = ?, quantity = ?, low_stock_threshold = ?, updated_at = datetime('now')
       WHERE id = ? AND business_id = ?`
    ).run(
      name,
      sku,
      categoryId,
      imageCheck.value,
      round2(purchasePrice),
      round2(sellingPrice),
      quantity,
      Math.max(0, lowStockThreshold),
      productId,
      businessId
    );

    const diff = quantity - existing.quantity;
    if (Math.abs(diff) > 0.0001) {
      db.prepare(
        `INSERT INTO stock_movements (id, business_id, product_id, product_name, movement_type, quantity_change, balance_after, unit_cost, notes, created_by)
         VALUES (?, ?, ?, ?, 'adjustment', ?, ?, ?, 'Manual stock edit', ?)`
      ).run(
        generateId('stk'),
        businessId,
        productId,
        name,
        diff,
        quantity,
        round2(purchasePrice),
        req.auth!.profileId
      );
    }

    logAudit({
      businessId,
      actorId: req.auth!.profileId,
      actorUsername: req.auth!.username,
      action: 'UPDATE_PRODUCT',
      entityType: 'product',
      entityId: productId,
      details: { name, quantity, purchasePrice, sellingPrice },
    });
  });

  res.json({ updated: true });
});

app.delete('/api/business/products/:id', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const productId = req.params.id;

  const product = db
    .prepare(`SELECT id, name FROM products WHERE id = ? AND business_id = ?`)
    .get(productId, businessId) as { id: string; name: string } | undefined;
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const usedInSales = db
    .prepare(`SELECT 1 FROM sale_items WHERE product_id = ? AND business_id = ? LIMIT 1`)
    .get(productId, businessId);
  const usedInPurchases = db
    .prepare(`SELECT 1 FROM purchase_items WHERE product_id = ? AND business_id = ? LIMIT 1`)
    .get(productId, businessId);

  if (usedInSales || usedInPurchases) {
    res.status(409).json({
      error: 'Cannot delete product with recorded sales or purchases. Edit stock or keep for accounting history.',
    });
    return;
  }

  runTx(() => {
    db.prepare(`DELETE FROM products WHERE id = ? AND business_id = ?`).run(productId, businessId);
    logAudit({
      businessId,
      actorId: req.auth!.profileId,
      actorUsername: req.auth!.username,
      action: 'DELETE_PRODUCT',
      entityType: 'product',
      entityId: productId,
      details: { name: product.name },
    });
  });

  res.json({ deleted: true });
});

// Purchases (Weighted Average Costing + Atomic Inventory Update)
app.get('/api/business/purchases', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)));
  const offset = (page - 1) * limit;

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM purchases WHERE business_id = ?`)
    .get(businessId) as { total: number };

  const purchases = db
    .prepare(
      `SELECT p.*,
              (SELECT GROUP_CONCAT(pi.product_name || ' × ' || pi.quantity, ', ')
               FROM purchase_items pi WHERE pi.purchase_id = p.id) AS items_summary
       FROM purchases p
       WHERE p.business_id = ?
       ORDER BY p.purchase_date DESC, p.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(businessId, limit, offset);

  res.json({
    purchases,
    pagination: {
      total: totalRow.total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
    },
  });
});

app.post('/api/business/purchases', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const supplierName = String(req.body?.supplierName ?? '').trim();
  const supplierId = req.body?.supplierId ? String(req.body.supplierId) : null;
  const purchaseDate = String(req.body?.purchaseDate ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  const paymentStatus = String(req.body?.paymentStatus ?? 'paid');
  const paymentMethod = String(req.body?.paymentMethod ?? 'Kaash (Cash)').trim().slice(0, 80) || 'Kaash (Cash)';
  const notes = String(req.body?.notes ?? '').trim();
  const items = Array.isArray(req.body?.items) ? req.body.items : [];

  if (!supplierName) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }
  if (!['paid', 'pending', 'partial'].includes(paymentStatus)) {
    res.status(400).json({ error: 'Invalid payment status.' });
    return;
  }
  if (items.length === 0) {
    res.status(400).json({ error: 'At least one purchase item is required.' });
    return;
  }

  let purchaseId = '';
  let grandTotal = 0;

  try {
    runTx(() => {
      purchaseId = generateId('pur');
      db.prepare(
        `INSERT INTO purchases (id, business_id, supplier_id, supplier_name, purchase_date, total_amount, payment_status, payment_method, status, notes, created_by)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, 'confirmed', ?, ?)`
      ).run(
        purchaseId,
        businessId,
        supplierId,
        supplierName,
        purchaseDate,
        paymentStatus,
        paymentMethod,
        notes,
        req.auth!.profileId
      );

      for (const rawItem of items) {
        const productId = String(rawItem?.productId ?? '');
        const qty = Number(rawItem?.quantity);
        const unitCost = Number(rawItem?.unitPurchasePrice);

        if (!productId || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitCost) || unitCost < 0) {
          throw new Error('VALIDATION:Each purchase item must have a valid product, positive quantity, and non-negative cost.');
        }

        const product = db
          .prepare(`SELECT id, name, quantity, purchase_price FROM products WHERE id = ? AND business_id = ?`)
          .get(productId, businessId) as
          | { id: string; name: string; quantity: number; purchase_price: number }
          | undefined;

        if (!product) {
          throw new Error('VALIDATION:Selected product not found for this business.');
        }

        const lineTotal = round2(qty * unitCost);
        grandTotal = round2(grandTotal + lineTotal);

        const newQty = product.quantity + qty;
        // Weighted average inventory costing
        const newWeightedCost =
          newQty > 0
            ? round2((product.quantity * product.purchase_price + qty * unitCost) / newQty)
            : round2(unitCost);

        db.prepare(
          `UPDATE products SET quantity = ?, purchase_price = ?, updated_at = datetime('now')
           WHERE id = ? AND business_id = ?`
        ).run(newQty, newWeightedCost, product.id, businessId);

        db.prepare(
          `INSERT INTO purchase_items (id, business_id, purchase_id, product_id, product_name, quantity, unit_purchase_price, total_cost)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(generateId('pit'), businessId, purchaseId, product.id, product.name, qty, round2(unitCost), lineTotal);

        db.prepare(
          `INSERT INTO stock_movements (id, business_id, product_id, product_name, movement_type, quantity_change, balance_after, unit_cost, reference_id, notes, created_by)
           VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?, ?, ?, ?)`
        ).run(
          generateId('stk'),
          businessId,
          product.id,
          product.name,
          qty,
          newQty,
          round2(unitCost),
          purchaseId,
          `Purchase from ${supplierName}`,
          req.auth!.profileId
        );
      }

      db.prepare(`UPDATE purchases SET total_amount = ? WHERE id = ?`).run(grandTotal, purchaseId);

      logAudit({
        businessId,
        actorId: req.auth!.profileId,
        actorUsername: req.auth!.username,
        action: 'CREATE_PURCHASE',
        entityType: 'purchase',
        entityId: purchaseId,
        details: { supplierName, totalAmount: grandTotal, itemCount: items.length },
      });
    });

    res.status(201).json({ id: purchaseId, totalAmount: grandTotal });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to record purchase';
    if (msg.startsWith('VALIDATION:')) {
      res.status(400).json({ error: msg.slice(11) });
      return;
    }
    res.status(500).json({ error: 'Unable to complete purchase transaction.' });
  }
});

// Sales (Multi-product transaction + Stock Validation + COGS & Gross Profit)
app.get('/api/business/sales', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)));
  const offset = (page - 1) * limit;

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM sales WHERE business_id = ?`)
    .get(businessId) as { total: number };

  const sales = db
    .prepare(
      `SELECT s.*,
              (SELECT GROUP_CONCAT(si.product_name || ' × ' || si.quantity, ', ')
               FROM sale_items si WHERE si.sale_id = s.id) AS items_summary
       FROM sales s
       WHERE s.business_id = ?
       ORDER BY s.sale_date DESC, s.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(businessId, limit, offset) as Array<Record<string, unknown>>;

  const paymentStmt = db.prepare(
    `SELECT id, payment_method, amount FROM sale_payments WHERE sale_id = ? AND business_id = ? ORDER BY created_at ASC`
  );
  const enrichedSales = sales.map((s) => ({
    ...s,
    payments: paymentStmt.all(String(s.id), businessId),
  }));

  res.json({
    sales: enrichedSales,
    pagination: {
      total: totalRow.total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
    },
  });
});

app.get('/api/business/sales/:id', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const sale = db
    .prepare(`SELECT * FROM sales WHERE id = ? AND business_id = ?`)
    .get(req.params.id, businessId) as Record<string, unknown> | undefined;
  if (!sale) {
    res.status(404).json({ error: 'Sale not found.' });
    return;
  }
  const items = db
    .prepare(`SELECT * FROM sale_items WHERE sale_id = ? AND business_id = ?`)
    .all(req.params.id, businessId);
  const payments = db
    .prepare(`SELECT id, payment_method, amount FROM sale_payments WHERE sale_id = ? AND business_id = ? ORDER BY created_at ASC`)
    .all(req.params.id, businessId);
  res.json({ sale: { ...sale, payments }, items });
});

app.post('/api/business/sales', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const saleDate = String(req.body?.saleDate ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  const customerName = String(req.body?.customerName ?? '').trim();
  const rawPaymentMethod = String(req.body?.paymentMethod ?? 'Kaash (Cash)').trim().slice(0, 500);
  const rawPayments = Array.isArray(req.body?.payments) ? req.body.payments : [];
  const notes = String(req.body?.notes ?? '').trim();
  const items = Array.isArray(req.body?.items) ? req.body.items : [];

  const parsedPayments: Array<{ paymentMethod: string; amount: number }> = [];
  for (const p of rawPayments) {
    const pm = String(p?.paymentMethod ?? '').trim().slice(0, 80);
    const amt = round2(Number(p?.amount));
    if (pm && Number.isFinite(amt) && amt > 0) {
      parsedPayments.push({ paymentMethod: pm, amount: amt });
    }
  }

  if (!rawPaymentMethod && parsedPayments.length === 0) {
    res.status(400).json({ error: 'Payment method is required.' });
    return;
  }
  if (items.length === 0) {
    res.status(400).json({ error: 'At least one product must be added to the sale.' });
    return;
  }

  let saleId = '';
  let invoiceNumber = '';
  let totalAmount = 0;
  let totalCogs = 0;
  let grossProfit = 0;

  try {
    runTx(() => {
      saleId = generateId('sal');
      const countRow = db
        .prepare(`SELECT COUNT(*) AS cnt FROM sales WHERE business_id = ?`)
        .get(businessId) as { cnt: number };
      invoiceNumber = `INV-${1001 + countRow.cnt}`;

      db.prepare(
        `INSERT INTO sales (id, business_id, invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit, status, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 'confirmed', ?, ?)`
      ).run(
        saleId,
        businessId,
        invoiceNumber,
        saleDate,
        customerName,
        rawPaymentMethod || 'Kaash (Cash)',
        notes,
        req.auth!.profileId
      );

      for (const rawItem of items) {
        const productId = String(rawItem?.productId ?? '');
        const qty = Number(rawItem?.quantity);
        const customSellPrice = rawItem?.unitSellingPrice !== undefined ? Number(rawItem.unitSellingPrice) : undefined;

        if (!productId || !Number.isFinite(qty) || qty <= 0) {
          throw new Error('VALIDATION:Each sale item must have a valid product and positive quantity.');
        }

        const product = db
          .prepare(`SELECT id, name, quantity, purchase_price, selling_price FROM products WHERE id = ? AND business_id = ?`)
          .get(productId, businessId) as
          | { id: string; name: string; quantity: number; purchase_price: number; selling_price: number }
          | undefined;

        if (!product) {
          throw new Error('VALIDATION:Selected product not found.');
        }
        if (product.quantity < qty) {
          throw new Error(
            `VALIDATION:Insufficient stock for "${product.name}". Available: ${product.quantity}, requested: ${qty}.`
          );
        }

        const unitSell =
          customSellPrice !== undefined && Number.isFinite(customSellPrice) && customSellPrice >= 0
            ? round2(customSellPrice)
            : round2(product.selling_price);
        const unitCost = round2(product.purchase_price);

        const lineRevenue = round2(qty * unitSell);
        const lineCogs = round2(qty * unitCost);
        const lineProfit = round2(lineRevenue - lineCogs);
        const newQty = product.quantity - qty;

        totalAmount = round2(totalAmount + lineRevenue);
        totalCogs = round2(totalCogs + lineCogs);

        db.prepare(
          `UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND business_id = ?`
        ).run(newQty, product.id, businessId);

        db.prepare(
          `INSERT INTO sale_items (id, business_id, sale_id, product_id, product_name, quantity, unit_selling_price, unit_cost_price, total_price, total_cost, gross_profit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          generateId('sit'),
          businessId,
          saleId,
          product.id,
          product.name,
          qty,
          unitSell,
          unitCost,
          lineRevenue,
          lineCogs,
          lineProfit
        );

        db.prepare(
          `INSERT INTO stock_movements (id, business_id, product_id, product_name, movement_type, quantity_change, balance_after, unit_cost, reference_id, notes, created_by)
           VALUES (?, ?, ?, ?, 'sale', ?, ?, ?, ?, ?, ?)`
        ).run(
          generateId('stk'),
          businessId,
          product.id,
          product.name,
          -qty,
          newQty,
          unitCost,
          saleId,
          `Sale ${invoiceNumber}`,
          req.auth!.profileId
        );
      }

      grossProfit = round2(totalAmount - totalCogs);

      let finalPaymentLabel = rawPaymentMethod || 'Kaash (Cash)';
      const finalPayments: Array<{ paymentMethod: string; amount: number }> = [];

      if (parsedPayments.length > 0) {
        const paidSum = round2(parsedPayments.reduce((sum, p) => sum + p.amount, 0));
        if (paidSum > totalAmount + 0.01) {
          throw new Error('VALIDATION:Paid amount cannot exceed sale total.');
        }
        finalPayments.push(...parsedPayments);
        const remaining = round2(totalAmount - paidSum);
        if (remaining > 0.009) {
          finalPayments.push({ paymentMethod: 'Dayn (Credit)', amount: remaining });
        }
        finalPaymentLabel =
          finalPayments.length === 1
            ? finalPayments[0].paymentMethod
            : finalPayments.map((p) => `${p.paymentMethod}: $${p.amount.toFixed(2)}`).join(' + ').slice(0, 500);
      } else if (totalAmount > 0) {
        finalPayments.push({ paymentMethod: finalPaymentLabel, amount: totalAmount });
      }

      const insertPay = db.prepare(
        `INSERT INTO sale_payments (id, business_id, sale_id, payment_method, amount) VALUES (?, ?, ?, ?, ?)`
      );
      for (const p of finalPayments) {
        insertPay.run(generateId('spy'), businessId, saleId, p.paymentMethod, round2(p.amount));
      }

      db.prepare(
        `UPDATE sales SET total_amount = ?, total_cogs = ?, gross_profit = ?, payment_method = ? WHERE id = ?`
      ).run(totalAmount, totalCogs, grossProfit, finalPaymentLabel, saleId);

      logAudit({
        businessId,
        actorId: req.auth!.profileId,
        actorUsername: req.auth!.username,
        action: 'CREATE_SALE',
        entityType: 'sale',
        entityId: saleId,
        details: { invoiceNumber, totalAmount, totalCogs, grossProfit, itemCount: items.length, payments: finalPayments },
      });
    });

    res.status(201).json({ id: saleId, invoiceNumber, totalAmount, totalCogs, grossProfit });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to record sale';
    if (msg.startsWith('VALIDATION:')) {
      res.status(400).json({ error: msg.slice(11) });
      return;
    }
    res.status(500).json({ error: 'Unable to complete sale transaction.' });
  }
});

// Expenses
app.get('/api/business/expenses', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)));
  const offset = (page - 1) * limit;

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM expenses WHERE business_id = ?`)
    .get(businessId) as { total: number };

  const expenses = db
    .prepare(
      `SELECT * FROM expenses
       WHERE business_id = ?
       ORDER BY expense_date DESC, created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(businessId, limit, offset);

  const summary = db
    .prepare(
      `SELECT category, ROUND(SUM(amount), 2) AS total
       FROM expenses WHERE business_id = ? GROUP BY category`
    )
    .all(businessId);

  res.json({
    expenses,
    summary,
    pagination: {
      total: totalRow.total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
    },
  });
});

app.post('/api/business/expenses', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const category = String(req.body?.category ?? 'other');
  const description = String(req.body?.description ?? '').trim();
  const amount = Number(req.body?.amount);
  const expenseDate = String(req.body?.expenseDate ?? new Date().toISOString().slice(0, 10)).slice(0, 10);

  if (!['rent', 'transport', 'electricity', 'salaries', 'other'].includes(category)) {
    res.status(400).json({ error: 'Invalid expense category.' });
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'Expense amount must be greater than zero.' });
    return;
  }

  const id = generateId('exp');
  runTx(() => {
    db.prepare(
      `INSERT INTO expenses (id, business_id, category, description, amount, expense_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, businessId, category, description, round2(amount), expenseDate, req.auth!.profileId);

    logAudit({
      businessId,
      actorId: req.auth!.profileId,
      actorUsername: req.auth!.username,
      action: 'CREATE_EXPENSE',
      entityType: 'expense',
      entityId: id,
      details: { category, amount: round2(amount) },
    });
  });

  res.status(201).json({ id });
});

app.delete('/api/business/expenses/:id', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const result = db
    .prepare(`DELETE FROM expenses WHERE id = ? AND business_id = ?`)
    .run(req.params.id, businessId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Expense not found.' });
    return;
  }
  logAudit({
    businessId,
    actorId: req.auth!.profileId,
    actorUsername: req.auth!.username,
    action: 'DELETE_EXPENSE',
    entityType: 'expense',
    entityId: req.params.id,
  });
  res.json({ deleted: true });
});

// Reports (Daily, Weekly, Monthly, Annual, Custom)
app.get('/api/business/reports', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const reportType = String(req.query.type ?? 'profit_loss');
  const period = String(req.query.period ?? 'monthly');
  const mappedPeriod =
    period === 'daily'
      ? 'today'
      : period === 'weekly'
      ? 'this_week'
      : period === 'monthly'
      ? 'this_month'
      : period === 'annual'
      ? 'this_year'
      : 'custom';

  const { startDate, endDate } = getDateRangeBounds(
    mappedPeriod,
    req.query.startDate ? String(req.query.startDate) : undefined,
    req.query.endDate ? String(req.query.endDate) : undefined
  );

  const salesRows = db
    .prepare(
      `SELECT invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit
       FROM sales
       WHERE business_id = ? AND status = 'confirmed' AND sale_date BETWEEN ? AND ?
       ORDER BY sale_date DESC, created_at DESC`
    )
    .all(businessId, startDate, endDate) as Array<{
    invoice_number: string;
    sale_date: string;
    customer_name: string;
    payment_method: string;
    total_amount: number;
    total_cogs: number;
    gross_profit: number;
  }>;

  const purchaseRows = db
    .prepare(
      `SELECT purchase_date, supplier_name, payment_status, payment_method, total_amount, notes
       FROM purchases
       WHERE business_id = ? AND status = 'confirmed' AND purchase_date BETWEEN ? AND ?
       ORDER BY purchase_date DESC, created_at DESC`
    )
    .all(businessId, startDate, endDate) as Array<{
    purchase_date: string;
    supplier_name: string;
    payment_status: string;
    payment_method: string;
    total_amount: number;
    notes: string;
  }>;

  const expenseRows = db
    .prepare(
      `SELECT expense_date, category, description, amount
       FROM expenses
       WHERE business_id = ? AND expense_date BETWEEN ? AND ?
       ORDER BY expense_date DESC, created_at DESC`
    )
    .all(businessId, startDate, endDate) as Array<{
    expense_date: string;
    category: string;
    description: string;
    amount: number;
  }>;

  const inventoryRows = db
    .prepare(
      `SELECT p.name, p.sku, COALESCE(c.name, 'General') AS category_name,
              p.quantity, p.purchase_price, p.selling_price,
              ROUND(p.quantity * p.purchase_price, 2) AS stock_value
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.business_id = ?
       ORDER BY p.name ASC`
    )
    .all(businessId) as Array<{
    name: string;
    sku: string;
    category_name: string;
    quantity: number;
    purchase_price: number;
    selling_price: number;
    stock_value: number;
  }>;

  const revenue = round2(salesRows.reduce((acc, r) => acc + r.total_amount, 0));
  const cogs = round2(salesRows.reduce((acc, r) => acc + r.total_cogs, 0));
  const grossProfit = round2(revenue - cogs);
  const totalPurchases = round2(purchaseRows.reduce((acc, r) => acc + r.total_amount, 0));
  const totalExpenses = round2(expenseRows.reduce((acc, r) => acc + r.amount, 0));
  const netProfit = round2(grossProfit - totalExpenses);
  const inventoryValue = round2(inventoryRows.reduce((acc, r) => acc + r.stock_value, 0));

  res.json({
    reportType,
    period,
    range: { startDate, endDate },
    summary: {
      revenue,
      cogs,
      grossProfit,
      totalPurchases,
      totalExpenses,
      netProfit,
      inventoryValue,
    },
    salesRows,
    purchaseRows,
    expenseRows,
    inventoryRows,
  });
});

// Stock movements & Audit Logs
app.get('/api/business/audit', requireBusiness, (req: AuthenticatedRequest, res) => {
  const businessId = req.auth!.businessId!;
  const stockMovements = db
    .prepare(
      `SELECT id, product_name, movement_type, quantity_change, balance_after, unit_cost, notes, created_at
       FROM stock_movements
       WHERE business_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(businessId);

  const auditLogs = db
    .prepare(
      `SELECT id, actor_username, action, entity_type, entity_id, details, created_at
       FROM audit_logs
       WHERE business_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(businessId);

  res.json({ stockMovements, auditLogs });
});

// ============================================================================
// VITE DEV / PRODUCTION STATIC SERVER ON PORT 3000
// ============================================================================

async function startServer() {
  const PORT = 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HUBAAL SALES server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
