import { supabase } from './supabaseClient';
import { normalizeProductImageUrl } from './imageUtils';
import type { AuthUser, ExpenseCategory, PaymentProviderType } from '../types';

const DEFAULT_SOMALI_METHODS: Array<{ name: string; provider_type: PaymentProviderType }> = [
  { name: 'Kaash (Cash)', provider_type: 'cash' },
  { name: 'EVC Plus (Hormuud)', provider_type: 'mobile_money' },
  { name: 'ZAAD (Telesom)', provider_type: 'mobile_money' },
  { name: 'SAHAL (Golis)', provider_type: 'mobile_money' },
  { name: 'eDahab (Somtel)', provider_type: 'mobile_money' },
  { name: 'JeeB (Somnet)', provider_type: 'mobile_money' },
  { name: 'Premier Wallet', provider_type: 'mobile_money' },
  { name: 'Salaam Somali Bank', provider_type: 'bank' },
  { name: 'IBS Bank', provider_type: 'bank' },
  { name: 'Dayn (Credit)', provider_type: 'credit' },
];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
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

function toInternalEmail(username: string): string {
  const normalized = username.trim().toLowerCase();
  return normalized.includes('@') ? normalized : `${normalized}@hubaal.local`;
}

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

async function requireActiveProfile(): Promise<{
  profileId: string;
  username: string;
  fullName: string;
  phone: string;
  role: 'super_admin' | 'business_admin' | 'staff';
  businessId: string | null;
  businessName?: string;
  currency?: string;
}> {
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    throw new Error('Authentication required');
  }

  const { data: row, error } = await supabase
    .from('profiles')
    .select('id, business_id, username, full_name, phone, role, is_active, businesses(name, status, currency)')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (error || !row || !row.is_active) {
    throw new Error('Account profile not found or inactive.');
  }

  const biz = (Array.isArray(row.businesses) ? row.businesses[0] : row.businesses) as
    | { name?: string; status?: string; currency?: string }
    | null
    | undefined;

  if (row.role !== 'super_admin' && (!row.business_id || biz?.status !== 'active')) {
    await supabase.auth.signOut();
    throw new Error('This business account is currently suspended. Contact Super Admin.');
  }

  return {
    profileId: String(row.id),
    username: String(row.username),
    fullName: String(row.full_name),
    phone: String(row.phone ?? ''),
    role: row.role as 'super_admin' | 'business_admin' | 'staff',
    businessId: row.business_id ? String(row.business_id) : null,
    businessName: biz?.name,
    currency: biz?.currency || 'USD',
  };
}

function parseBody(options: RequestInit): Record<string, unknown> {
  if (!options.body || typeof options.body !== 'string') return {};
  try {
    return JSON.parse(options.body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function handleSupabaseApiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, 'http://localhost');
  const pathname = parsedUrl.pathname;
  const searchParams = parsedUrl.searchParams;
  const body = parseBody(options);

  // ---------------------------------------------------------------------------
  // AUTH ROUTES
  // ---------------------------------------------------------------------------
  if (pathname === '/api/auth/setup-status' && method === 'GET') {
    const { data, error } = await supabase.rpc('has_super_admin');
    if (error) {
      return { needsAdminSetup: false, envPasscodeConfigured: false } as T;
    }
    return { needsAdminSetup: !data, envPasscodeConfigured: false } as T;
  }

  if (pathname === '/api/auth/setup-admin' && method === 'POST') {
    const username = String(body.username ?? '').trim().toLowerCase();
    const fullName = String(body.fullName ?? 'Super Admin').trim() || 'Super Admin';
    const password = String(body.password ?? '');

    if (username.length < 3 || !/^[a-z0-9_.-]+$/.test(username)) {
      throw new Error('Username must be at least 3 alphanumeric characters.');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    const email = toInternalEmail(username);
    const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username, full_name: fullName } },
    });
    if (signUpErr) throw new Error(signUpErr.message);

    let session = signUpData.session;
    if (!session) {
      const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInErr) {
        throw new Error(
          'Supabase Email Confirmation is enabled. Turn OFF "Confirm email" in Supabase Auth -> Providers -> Email.'
        );
      }
      session = signInData.session;
    }

    const { error: claimErr } = await supabase.rpc('claim_super_admin', {
      p_username: username,
      p_full_name: fullName,
    });
    if (claimErr) throw new Error(claimErr.message);

    const user: AuthUser = await requireActiveProfile();
    return { token: session!.access_token, user } as T;
  }

  if (pathname === '/api/auth/signup' && method === 'POST') {
    const businessName = String(body.businessName ?? '').trim();
    const ownerName = String(body.ownerName ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const rawEmail = String(body.email ?? '').trim().toLowerCase();
    const rawUsername = String(body.username ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');

    if (!businessName || !ownerName) {
      throw new Error('Business name and owner name are required.');
    }
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      throw new Error('Please enter a valid Gmail or email address.');
    }
    if (!rawEmail && (!rawUsername || rawUsername.length < 3 || !/^[a-z0-9_.-]+$/.test(rawUsername))) {
      throw new Error('Gmail address or valid username is required.');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    const email = rawEmail || toInternalEmail(rawUsername);
    const derivedUsername =
      rawUsername ||
      (rawEmail.split('@')[0].replace(/[^a-z0-9_.-]/g, '').slice(0, 24) || 'user');

    const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username: derivedUsername, full_name: ownerName } },
    });
    if (signUpErr) throw new Error(signUpErr.message);

    let session = signUpData.session;
    if (!session) {
      const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInErr) {
        throw new Error(
          'Disable "Confirm email" in Supabase Dashboard -> Authentication -> Providers -> Email for instant Gmail signup.'
        );
      }
      session = signInData.session;
    }

    const normalizedPhone = phone ? normalizePhone(phone) || phone : '';
    const { error: rpcErr } = await supabase.rpc('register_business', {
      p_business_name: businessName,
      p_owner_name: ownerName,
      p_phone: normalizedPhone,
      p_username: derivedUsername,
      p_email: rawEmail,
    });
    if (rpcErr) throw new Error(rpcErr.message);

    const user: AuthUser = await requireActiveProfile();
    return { token: session!.access_token, user } as T;
  }

  if (pathname === '/api/auth/complete-oauth-signup' && method === 'POST') {
    const businessName = String(body.businessName ?? '').trim();
    const ownerName = String(body.ownerName ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    if (!businessName || !ownerName) {
      throw new Error('Business name and owner name are required.');
    }
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user) {
      throw new Error('Google session expired. Please sign in with Google again.');
    }
    const email = String(authData.user.email ?? '').toLowerCase();
    const derivedUsername =
      (email.split('@')[0] || 'user').replace(/[^a-z0-9_.-]/g, '').slice(0, 24) || 'user';
    const { error: rpcErr } = await supabase.rpc('register_business', {
      p_business_name: businessName,
      p_owner_name: ownerName,
      p_phone: phone ? normalizePhone(phone) || phone : '',
      p_username: derivedUsername,
      p_email: email,
    });
    if (rpcErr) throw new Error(rpcErr.message);

    const { data: sessData } = await supabase.auth.getSession();
    const user: AuthUser = await requireActiveProfile();
    return { token: sessData.session?.access_token || '', user } as T;
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const rawIdentifier = String(body.identifier ?? body.username ?? '').trim();
    const password = String(body.password ?? '');
    if (!rawIdentifier || !password) {
      throw new Error('Gmail, phone, or username and password are required.');
    }

    const normalizedPhoneInput = normalizePhone(rawIdentifier);
    const isEmail = rawIdentifier.includes('@');

    let token = '';
    if (normalizedPhoneInput && !isEmail) {
      const { data: phoneSignIn, error: phoneErr } = await supabase.auth.signInWithPassword({
        phone: normalizedPhoneInput,
        password,
      });
      if (!phoneErr && phoneSignIn.session) {
        token = phoneSignIn.session.access_token;
      }
    }

    if (!token) {
      const email = toInternalEmail(rawIdentifier);
      const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInErr || !signInData.session) {
        throw new Error(signInErr?.message || 'Invalid credentials.');
      }
      token = signInData.session.access_token;
    }

    const user: AuthUser = await requireActiveProfile();
    return { token, user } as T;
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = await requireActiveProfile();
    return { user } as T;
  }

  if (pathname === '/api/auth/profile' && method === 'PUT') {
    const auth = await requireActiveProfile();
    const fullName = String(body.fullName ?? '').trim();
    const rawPhone = String(body.phone ?? '').trim();
    const normalizedPhone = rawPhone ? normalizePhone(rawPhone) || rawPhone : '';
    const businessName = String(body.businessName ?? '').trim();
    const currentPassword = String(body.currentPassword ?? '');
    const newPassword = String(body.newPassword ?? '');

    if (fullName.length < 2) {
      throw new Error('Full name must be at least 2 characters.');
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters.');
      }
      if (currentPassword) {
        const { data: userData } = await supabase.auth.getUser();
        const authEmail = userData.user?.email;
        const authPhone = userData.user?.phone;
        if (authEmail) {
          const { error: verifyErr } = await supabase.auth.signInWithPassword({
            email: authEmail,
            password: currentPassword,
          });
          if (verifyErr) throw new Error('Current password is incorrect.');
        } else if (authPhone) {
          const { error: verifyErr } = await supabase.auth.signInWithPassword({
            phone: authPhone,
            password: currentPassword,
          });
          if (verifyErr) throw new Error('Current password is incorrect.');
        }
      }
      const { error: pwErr } = await supabase.auth.updateUser({ password: newPassword });
      if (pwErr) throw new Error(pwErr.message);
    }

    const profileUnchanged =
      fullName === auth.fullName &&
      normalizedPhone === (auth.phone ?? '') &&
      (auth.role !== 'business_admin' || !businessName || businessName === (auth.businessName ?? ''));

    const { error: rpcErr } = await supabase.rpc('update_my_profile', {
      p_full_name: fullName,
      p_phone: normalizedPhone,
      p_business_name: auth.role === 'business_admin' ? businessName || null : null,
    });

    if (rpcErr && !(rpcErr.code === 'PGRST202' && profileUnchanged)) {
      if (rpcErr.code === 'PGRST202') {
        throw new Error(
          'Run flutter_app/supabase/07_profile_edit_rpc.sql in Supabase SQL Editor to enable profile name/phone updates.'
        );
      }
      throw new Error(rpcErr.message);
    }

    await supabase.auth
      .updateUser({ data: { full_name: fullName, phone: normalizedPhone } })
      .then(() => undefined, () => undefined);

    const user = await requireActiveProfile();
    return { user } as T;
  }

  // Require authenticated user for remaining routes
  const auth = await requireActiveProfile();

  // ---------------------------------------------------------------------------
  // SUPER ADMIN ROUTES
  // ---------------------------------------------------------------------------
  if (pathname.startsWith('/api/admin/')) {
    if (auth.role !== 'super_admin') {
      throw new Error('Super Admin access required');
    }

    if (pathname === '/api/admin/overview' && method === 'GET') {
      const [{ data: businesses }, { data: sales }, { data: purchases }, { count: productsCount }] =
        await Promise.all([
          supabase.from('businesses').select('id, status'),
          supabase.from('sales').select('total_amount').eq('status', 'confirmed'),
          supabase.from('purchases').select('total_amount').eq('status', 'confirmed'),
          supabase.from('products').select('id', { count: 'exact', head: true }),
        ]);

      const bizList = businesses || [];
      const activeBusinesses = bizList.filter((b) => b.status === 'active').length;
      const suspendedBusinesses = bizList.filter((b) => b.status === 'suspended').length;
      const totalNetworkSales = round2(
        (sales || []).reduce((acc, s) => acc + Number(s.total_amount || 0), 0)
      );
      const totalNetworkPurchases = round2(
        (purchases || []).reduce((acc, p) => acc + Number(p.total_amount || 0), 0)
      );

      return {
        totalBusinesses: bizList.length,
        activeBusinesses,
        suspendedBusinesses,
        totalNetworkSales,
        totalNetworkPurchases,
        totalProducts: productsCount ?? 0,
      } as T;
    }

    if (pathname === '/api/admin/businesses' && method === 'GET') {
      const search = (searchParams.get('search') || '').trim().toLowerCase();
      const status = searchParams.get('status') || 'all';

      let q = supabase
        .from('businesses')
        .select('*, profiles(id, username, role)')
        .order('created_at', { ascending: false });

      if (status === 'active' || status === 'suspended') {
        q = q.eq('status', status);
      }

      const [{ data: bizRows, error: bizErr }, { data: salesRows }, { data: productRows }] =
        await Promise.all([
          q,
          supabase.from('sales').select('business_id, total_amount').eq('status', 'confirmed'),
          supabase.from('products').select('business_id'),
        ]);

      if (bizErr) throw new Error(bizErr.message);

      const salesByBiz = new Map<string, number>();
      for (const s of salesRows || []) {
        salesByBiz.set(
          s.business_id,
          round2((salesByBiz.get(s.business_id) || 0) + Number(s.total_amount || 0))
        );
      }
      const productsByBiz = new Map<string, number>();
      for (const p of productRows || []) {
        productsByBiz.set(p.business_id, (productsByBiz.get(p.business_id) || 0) + 1);
      }

      let mapped = (bizRows || []).map((b) => {
        const profiles = Array.isArray(b.profiles) ? b.profiles : [];
        const adminProfile =
          profiles.find((p: { role: string }) => p.role === 'business_admin') || profiles[0];
        return {
          id: b.id,
          name: b.name,
          owner_name: b.owner_name,
          phone: b.phone || '',
          email: b.email || '',
          address: b.address || '',
          currency: b.currency || 'USD',
          status: b.status,
          username: adminProfile?.username || '',
          total_sales: salesByBiz.get(b.id) || 0,
          product_count: productsByBiz.get(b.id) || 0,
          created_at: b.created_at,
        };
      });

      if (search) {
        mapped = mapped.filter(
          (b) =>
            b.name.toLowerCase().includes(search) ||
            b.owner_name.toLowerCase().includes(search) ||
            b.username.toLowerCase().includes(search)
        );
      }

      return { businesses: mapped } as T;
    }

    if (pathname === '/api/admin/businesses' && method === 'POST') {
      const { error } = await supabase.functions.invoke('admin-manage-business', {
        body: { action: 'create_business', ...body },
      });
      if (error) {
        throw new Error(
          'Creating business accounts from Super Admin requires deploying the "admin-manage-business" Supabase Edge Function, or users can create accounts directly via Sign Up.'
        );
      }
      return { created: true } as T;
    }

    const editMatch = pathname.match(/^\/api\/admin\/businesses\/([^/]+)$/);
    if (editMatch && method === 'PUT') {
      const id = editMatch[1];
      const { error } = await supabase
        .from('businesses')
        .update({
          name: String(body.name ?? '').trim(),
          owner_name: String(body.ownerName ?? '').trim(),
          phone: String(body.phone ?? '').trim(),
          email: String(body.email ?? '').trim(),
          address: String(body.address ?? '').trim(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) throw new Error(error.message);
      return { updated: true } as T;
    }

    const statusMatch = pathname.match(/^\/api\/admin\/businesses\/([^/]+)\/status$/);
    if (statusMatch && method === 'PATCH') {
      const id = statusMatch[1];
      const status = String(body.status ?? '');
      const { error } = await supabase
        .from('businesses')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw new Error(error.message);
      return { status } as T;
    }

    const resetMatch = pathname.match(/^\/api\/admin\/businesses\/([^/]+)\/reset-password$/);
    if (resetMatch && method === 'POST') {
      const { error } = await supabase.functions.invoke('admin-manage-business', {
        body: { action: 'reset_password', business_id: resetMatch[1], new_password: body.newPassword },
      });
      if (error) {
        throw new Error('Password reset requires the "admin-manage-business" Supabase Edge Function.');
      }
      return { reset: true } as T;
    }

    const seedMatch = pathname.match(/^\/api\/admin\/businesses\/([^/]+)\/seed-demo$/);
    if (seedMatch && method === 'POST') {
      throw new Error('Demo data seeding is available on local mode or via SQL Editor.');
    }
  }

  // ---------------------------------------------------------------------------
  // BUSINESS ROUTES (Isolated by auth.businessId + RLS)
  // ---------------------------------------------------------------------------
  if (!auth.businessId || auth.role === 'super_admin') {
    throw new Error('Business account access required');
  }
  const businessId = auth.businessId;

  if (pathname === '/api/business/dashboard' && method === 'GET') {
    const period = searchParams.get('period') || 'this_month';
    const { startDate, endDate } = getDateRangeBounds(
      period,
      searchParams.get('startDate') || undefined,
      searchParams.get('endDate') || undefined
    );

    const [
      { data: salesRows },
      { data: purchaseRows },
      { data: expenseRows },
      { data: productRows },
      { data: recentSalesRows },
    ] = await Promise.all([
      supabase
        .from('sales')
        .select('sale_date, total_amount, total_cogs, gross_profit')
        .eq('business_id', businessId)
        .eq('status', 'confirmed')
        .gte('sale_date', startDate)
        .lte('sale_date', endDate),
      supabase
        .from('purchases')
        .select('total_amount')
        .eq('business_id', businessId)
        .eq('status', 'confirmed')
        .gte('purchase_date', startDate)
        .lte('purchase_date', endDate),
      supabase
        .from('expenses')
        .select('category, amount')
        .eq('business_id', businessId)
        .gte('expense_date', startDate)
        .lte('expense_date', endDate),
      supabase
        .from('products')
        .select('id, name, sku, quantity, low_stock_threshold, purchase_price, selling_price')
        .eq('business_id', businessId),
      supabase
        .from('sales')
        .select('id, invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit')
        .eq('business_id', businessId)
        .eq('status', 'confirmed')
        .order('sale_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(6),
    ]);

    const totalSales = round2((salesRows || []).reduce((a, r) => a + Number(r.total_amount || 0), 0));
    const cogs = round2((salesRows || []).reduce((a, r) => a + Number(r.total_cogs || 0), 0));
    const totalPurchases = round2(
      (purchaseRows || []).reduce((a, r) => a + Number(r.total_amount || 0), 0)
    );
    const totalExpenses = round2(
      (expenseRows || []).reduce((a, r) => a + Number(r.amount || 0), 0)
    );
    const grossProfit = round2(totalSales - cogs);
    const netProfit = round2(grossProfit - totalExpenses);

    let remainingStockValue = 0;
    const lowStockProducts: Array<{
      id: string;
      name: string;
      sku: string;
      quantity: number;
      low_stock_threshold: number;
      purchase_price: number;
      selling_price: number;
    }> = [];

    for (const p of productRows || []) {
      const qty = Number(p.quantity || 0);
      const cost = Number(p.purchase_price || 0);
      const threshold = Number(p.low_stock_threshold || 5);
      remainingStockValue += qty * cost;
      if (qty <= threshold) {
        lowStockProducts.push({
          id: p.id,
          name: p.name,
          sku: p.sku || '',
          quantity: qty,
          low_stock_threshold: threshold,
          purchase_price: cost,
          selling_price: Number(p.selling_price || 0),
        });
      }
    }
    lowStockProducts.sort((a, b) => a.quantity - b.quantity);

    const dailyMap = new Map<string, { sales: number; cogs: number; grossProfit: number }>();
    for (const s of salesRows || []) {
      const curr = dailyMap.get(s.sale_date) || { sales: 0, cogs: 0, grossProfit: 0 };
      curr.sales = round2(curr.sales + Number(s.total_amount || 0));
      curr.cogs = round2(curr.cogs + Number(s.total_cogs || 0));
      curr.grossProfit = round2(curr.grossProfit + Number(s.gross_profit || 0));
      dailyMap.set(s.sale_date, curr);
    }
    const dailySeries = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-31)
      .map(([date, val]) => ({ date, ...val }));

    const expMap = new Map<ExpenseCategory, number>();
    for (const e of expenseRows || []) {
      const cat = e.category as ExpenseCategory;
      expMap.set(cat, round2((expMap.get(cat) || 0) + Number(e.amount || 0)));
    }
    const expenseBreakdown = Array.from(expMap.entries())
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);

    return {
      range: { startDate, endDate, period },
      kpis: {
        totalSales,
        totalPurchases,
        cogs,
        totalExpenses,
        grossProfit,
        netProfit,
        remainingStockValue: round2(remainingStockValue),
        salesCount: (salesRows || []).length,
        purchasesCount: (purchaseRows || []).length,
        expensesCount: (expenseRows || []).length,
        totalProducts: (productRows || []).length,
        lowStockCount: lowStockProducts.length,
      },
      dailySeries,
      lowStockProducts: lowStockProducts.slice(0, 8),
      recentSales: (recentSalesRows || []).map((s) => ({
        ...s,
        total_amount: Number(s.total_amount || 0),
        total_cogs: Number(s.total_cogs || 0),
        gross_profit: Number(s.gross_profit || 0),
      })),
      expenseBreakdown,
    } as T;
  }

  // Categories
  if (pathname === '/api/business/categories' && method === 'GET') {
    const { data, error } = await supabase
      .from('categories')
      .select('id, name, created_at')
      .eq('business_id', businessId)
      .order('name');
    if (error) throw new Error(error.message);
    return { categories: data || [] } as T;
  }

  if (pathname === '/api/business/categories' && method === 'POST') {
    const name = String(body.name ?? '').trim();
    if (!name) throw new Error('Category name is required.');
    const { data, error } = await supabase
      .from('categories')
      .insert({ business_id: businessId, name })
      .select('id, name')
      .single();
    if (error) throw new Error(error.message);
    return data as T;
  }

  // Suppliers
  if (pathname === '/api/business/suppliers' && method === 'GET') {
    const { data, error } = await supabase
      .from('suppliers')
      .select('id, name, phone, email, address')
      .eq('business_id', businessId)
      .order('name');
    if (error) throw new Error(error.message);
    return { suppliers: data || [] } as T;
  }

  // Payment Methods (Somali defaults + Custom)
  if (pathname === '/api/business/payment-methods' && method === 'GET') {
    const { data, error } = await supabase
      .from('payment_methods')
      .select('id, name, provider_type, is_default, created_at')
      .eq('business_id', businessId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);

    let rows = data || [];
    if (rows.length === 0) {
      await supabase.from('payment_methods').upsert(
        DEFAULT_SOMALI_METHODS.map((m) => ({
          business_id: businessId,
          name: m.name,
          provider_type: m.provider_type,
          is_default: true,
        })),
        { onConflict: 'business_id,name', ignoreDuplicates: true }
      );
      const { data: reFetched } = await supabase
        .from('payment_methods')
        .select('id, name, provider_type, is_default, created_at')
        .eq('business_id', businessId)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true });
      rows = reFetched || [];
    }

    return {
      paymentMethods: rows.map((r) => ({
        ...r,
        is_default: r.is_default ? 1 : 0,
      })),
    } as T;
  }

  if (pathname === '/api/business/payment-methods' && method === 'POST') {
    const name = String(body.name ?? '').trim();
    const providerType = String(body.providerType ?? 'mobile_money') as PaymentProviderType;
    if (name.length < 2 || name.length > 60) {
      throw new Error('Payment company name must be between 2 and 60 characters.');
    }
    const { data, error } = await supabase
      .from('payment_methods')
      .insert({
        business_id: businessId,
        name,
        provider_type: providerType,
        is_default: false,
      })
      .select('id, name, provider_type, is_default')
      .single();
    if (error) throw new Error(error.message);
    return {
      paymentMethod: {
        ...data,
        is_default: data.is_default ? 1 : 0,
      },
    } as T;
  }

  const pmDeleteMatch = pathname.match(/^\/api\/business\/payment-methods\/([^/]+)$/);
  if (pmDeleteMatch && method === 'DELETE') {
    const { error } = await supabase
      .from('payment_methods')
      .delete()
      .eq('id', pmDeleteMatch[1])
      .eq('business_id', businessId);
    if (error) throw new Error(error.message);
    return { deleted: true } as T;
  }

  if (pathname === '/api/business/reset-data' && method === 'POST') {
    if (auth.role !== 'business_admin') {
      throw new Error('Only business admins can reset business data.');
    }
    if (String(body.confirmation ?? '').trim().toUpperCase() !== 'RESET') {
      throw new Error('Confirmation text RESET is required.');
    }

    const { error } = await supabase.rpc('reset_business_data');
    if (error) {
      if (error.code !== 'PGRST202') {
        throw new Error(error.message);
      }
      // Fallback when 08_reset_business_data_rpc.sql has not been applied yet:
      // delete business rows in FK-safe order via RLS-enabled tenant policies.
      const tables = [
        'sale_payments',
        'sale_items',
        'sales',
        'purchase_items',
        'purchases',
        'expenses',
        'products',
        'suppliers',
        'categories',
      ] as const;
      for (const table of tables) {
        const { error: delErr } = await supabase.from(table).delete().eq('business_id', businessId);
        if (delErr) throw new Error(delErr.message);
      }
      await supabase
        .from('categories')
        .upsert({ business_id: businessId, name: 'General' }, { onConflict: 'business_id,name' });
    }

    return { reset: true } as T;
  }

  // Products
  if (pathname === '/api/business/products' && method === 'GET') {
    const search = (searchParams.get('search') || '').trim();
    const categoryId = searchParams.get('categoryId') || 'all';
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') || 50)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let q = supabase
      .from('products')
      .select('*, categories(name)', { count: 'exact' })
      .eq('business_id', businessId);

    if (categoryId !== 'all' && categoryId) {
      q = q.eq('category_id', categoryId);
    }
    if (search) {
      q = q.or(`name.ilike.%${search}%,sku.ilike.%${search}%`);
    }

    const { data, count, error } = await q.order('name').range(from, to);
    if (error) throw new Error(error.message);

    const total = count ?? 0;
    const products = (data || []).map((p) => {
      const cat = Array.isArray(p.categories) ? p.categories[0] : p.categories;
      const qty = Number(p.quantity || 0);
      const cost = Number(p.purchase_price || 0);
      return {
        id: p.id,
        category_id: p.category_id,
        category_name: cat?.name ?? null,
        name: p.name,
        sku: p.sku || '',
        image_url: p.image_url || '',
        purchase_price: cost,
        selling_price: Number(p.selling_price || 0),
        quantity: qty,
        low_stock_threshold: Number(p.low_stock_threshold || 5),
        stock_value: round2(qty * cost),
      };
    });

    return {
      products,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    } as T;
  }

  if (pathname === '/api/business/products' && method === 'POST') {
    const name = String(body.name ?? '').trim();
    const sku = String(body.sku ?? '').trim();
    const categoryId = body.categoryId ? String(body.categoryId) : null;
    const purchasePrice = round2(Number(body.purchasePrice || 0));
    const sellingPrice = round2(Number(body.sellingPrice || 0));
    const quantity = Number(body.quantity || 0);
    const lowStockThreshold = Number(body.lowStockThreshold ?? 5);
    const imageCheck = normalizeProductImageUrl(body.imageUrl);
    if (imageCheck.error) throw new Error(imageCheck.error);

    const payload: Record<string, unknown> = {
      business_id: businessId,
      category_id: categoryId,
      name,
      sku,
      purchase_price: purchasePrice,
      selling_price: sellingPrice,
      quantity,
      low_stock_threshold: lowStockThreshold,
    };
    if (imageCheck.value) {
      payload.image_url = imageCheck.value;
    }

    const { data, error } = await supabase
      .from('products')
      .insert(payload)
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    return { id: data.id } as T;
  }

  const productIdMatch = pathname.match(/^\/api\/business\/products\/([^/]+)$/);
  if (productIdMatch && method === 'PUT') {
    const imageCheck =
      body.imageUrl === undefined ? null : normalizeProductImageUrl(body.imageUrl);
    if (imageCheck?.error) throw new Error(imageCheck.error);

    const payload: Record<string, unknown> = {
      name: String(body.name ?? '').trim(),
      sku: String(body.sku ?? '').trim(),
      category_id: body.categoryId ? String(body.categoryId) : null,
      purchase_price: round2(Number(body.purchasePrice || 0)),
      selling_price: round2(Number(body.sellingPrice || 0)),
      quantity: Number(body.quantity || 0),
      low_stock_threshold: Number(body.lowStockThreshold ?? 5),
      updated_at: new Date().toISOString(),
    };
    if (imageCheck !== null) {
      payload.image_url = imageCheck.value;
    }

    const { error } = await supabase
      .from('products')
      .update(payload)
      .eq('id', productIdMatch[1])
      .eq('business_id', businessId);
    if (error) throw new Error(error.message);
    return { updated: true } as T;
  }

  if (productIdMatch && method === 'DELETE') {
    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', productIdMatch[1])
      .eq('business_id', businessId);
    if (error) throw new Error(error.message);
    return { deleted: true } as T;
  }

  // Purchases
  if (pathname === '/api/business/purchases' && method === 'GET') {
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || 25)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, count, error } = await supabase
      .from('purchases')
      .select('*, purchase_items(product_name, quantity)', { count: 'exact' })
      .eq('business_id', businessId)
      .order('purchase_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw new Error(error.message);

    const total = count ?? 0;
    const purchases = (data || []).map((p) => {
      const items = Array.isArray(p.purchase_items) ? p.purchase_items : [];
      return {
        ...p,
        total_amount: Number(p.total_amount || 0),
        items_summary: items
          .map((i: { product_name: string; quantity: number }) => `${i.product_name} × ${i.quantity}`)
          .join(', '),
      };
    });

    return {
      purchases,
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    } as T;
  }

  if (pathname === '/api/business/purchases' && method === 'POST') {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const mappedItems = rawItems.map((it: Record<string, unknown>) => ({
      product_id: it.productId,
      quantity: Number(it.quantity),
      unit_purchase_price: Number(it.unitPurchasePrice),
    }));
    const { data, error } = await supabase.rpc('record_purchase', {
      p_supplier_name: String(body.supplierName ?? '').trim(),
      p_purchase_date: String(body.purchaseDate ?? new Date().toISOString().slice(0, 10)),
      p_payment_status: String(body.paymentStatus ?? 'paid'),
      p_notes: String(body.notes ?? ''),
      p_items: mappedItems,
      p_payment_method: String(body.paymentMethod ?? 'Kaash (Cash)'),
    });
    if (error) throw new Error(error.message);
    return { id: data } as T;
  }

  // Sales
  if (pathname === '/api/business/sales' && method === 'GET') {
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || 25)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, count, error } = await supabase
      .from('sales')
      .select('*, sale_items(product_name, quantity)', { count: 'exact' })
      .eq('business_id', businessId)
      .order('sale_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw new Error(error.message);

    const total = count ?? 0;
    const sales = (data || []).map((s) => {
      const items = Array.isArray(s.sale_items) ? s.sale_items : [];
      const pmStr = String(s.payment_method || '');
      const parsedPayments: Array<{ payment_method: string; amount: number }> = [];
      if (pmStr.includes(': $')) {
        for (const part of pmStr.split(' + ')) {
          const idx = part.lastIndexOf(': $');
          if (idx > 0) {
            const amt = Number(part.slice(idx + 3).trim());
            if (Number.isFinite(amt) && amt > 0) {
              parsedPayments.push({ payment_method: part.slice(0, idx).trim(), amount: amt });
            }
          }
        }
      }
      return {
        ...s,
        total_amount: Number(s.total_amount || 0),
        total_cogs: Number(s.total_cogs || 0),
        gross_profit: Number(s.gross_profit || 0),
        payments: parsedPayments,
        items_summary: items
          .map((i: { product_name: string; quantity: number }) => `${i.product_name} × ${i.quantity}`)
          .join(', '),
      };
    });

    return {
      sales,
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    } as T;
  }

  const saleDetailMatch = pathname.match(/^\/api\/business\/sales\/([^/]+)$/);
  if (saleDetailMatch && method === 'GET') {
    const saleId = saleDetailMatch[1];
    const [{ data: sale, error: sErr }, { data: items, error: iErr }] = await Promise.all([
      supabase.from('sales').select('*').eq('id', saleId).eq('business_id', businessId).single(),
      supabase.from('sale_items').select('*').eq('sale_id', saleId).eq('business_id', businessId),
    ]);
    if (sErr) throw new Error(sErr.message);
    if (iErr) throw new Error(iErr.message);

    let payments: Array<{ id?: string; payment_method: string; amount: number }> = [];
    const { data: spRows, error: spErr } = await supabase
      .from('sale_payments')
      .select('id, payment_method, amount')
      .eq('sale_id', saleId)
      .eq('business_id', businessId)
      .order('created_at', { ascending: true });
    if (!spErr && spRows && spRows.length > 0) {
      payments = spRows.map((p) => ({
        id: p.id,
        payment_method: String(p.payment_method),
        amount: Number(p.amount || 0),
      }));
    } else {
      const pmStr = String(sale?.payment_method || '');
      if (pmStr.includes(': $')) {
        for (const part of pmStr.split(' + ')) {
          const idx = part.lastIndexOf(': $');
          if (idx > 0) {
            const amt = Number(part.slice(idx + 3).trim());
            if (Number.isFinite(amt) && amt > 0) {
              payments.push({ payment_method: part.slice(0, idx).trim(), amount: amt });
            }
          }
        }
      }
    }

    return { sale: { ...sale, payments }, items: items || [] } as T;
  }

  if (pathname === '/api/business/sales' && method === 'POST') {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const mappedItems = rawItems.map((it: Record<string, unknown>) => ({
      product_id: it.productId,
      quantity: Number(it.quantity),
      unit_selling_price:
        it.unitSellingPrice !== undefined ? Number(it.unitSellingPrice) : undefined,
    }));

    const rawPayments = Array.isArray(body.payments) ? body.payments : [];
    const parsedPayments: Array<{ paymentMethod: string; amount: number }> = [];
    for (const p of rawPayments) {
      const pm = String((p as Record<string, unknown>)?.paymentMethod ?? '').trim();
      const amt = round2(Number((p as Record<string, unknown>)?.amount));
      if (pm && Number.isFinite(amt) && amt > 0) {
        parsedPayments.push({ paymentMethod: pm, amount: amt });
      }
    }

    let finalPaymentLabel = String(body.paymentMethod ?? 'Kaash (Cash)').trim() || 'Kaash (Cash)';
    const finalPayments: Array<{ paymentMethod: string; amount: number }> = [];

    if (parsedPayments.length > 0) {
      const expectedTotal = round2(
        mappedItems.reduce((sum, it) => sum + Number(it.quantity || 0) * Number(it.unit_selling_price || 0), 0)
      );
      const paidSum = round2(parsedPayments.reduce((sum, p) => sum + p.amount, 0));
      if (expectedTotal > 0 && paidSum > expectedTotal + 0.01) {
        throw new Error('Paid amount cannot exceed sale total.');
      }
      finalPayments.push(...parsedPayments);
      const remaining = round2(expectedTotal - paidSum);
      if (remaining > 0.009) {
        finalPayments.push({ paymentMethod: 'Dayn (Credit)', amount: remaining });
      }
      finalPaymentLabel =
        finalPayments.length === 1
          ? finalPayments[0].paymentMethod
          : finalPayments.map((p) => `${p.paymentMethod}: $${p.amount.toFixed(2)}`).join(' + ');
    }

    const baseSaleRpcParams = {
      p_sale_date: String(body.saleDate ?? new Date().toISOString().slice(0, 10)),
      p_customer_name: String(body.customerName ?? ''),
      p_payment_method: finalPaymentLabel,
      p_notes: String(body.notes ?? ''),
      p_items: mappedItems,
    };
    let { data, error } = await supabase.rpc('record_sale', baseSaleRpcParams);
    if (error?.code === 'PGRST203') {
      ({ data, error } = await supabase.rpc('record_sale', {
        ...baseSaleRpcParams,
        p_customer_phone: String(body.customerPhone ?? ''),
      }));
    }
    if (error) throw new Error(error.message);

    if (data && finalPayments.length > 0) {
      await supabase
        .from('sale_payments')
        .insert(
          finalPayments.map((p) => ({
            business_id: businessId,
            sale_id: data,
            payment_method: p.paymentMethod,
            amount: p.amount,
          }))
        )
        .then(() => undefined, () => undefined);
    }

    return { id: data } as T;
  }

  // Expenses
  if (pathname === '/api/business/expenses' && method === 'GET') {
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || 25)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const [{ data, count, error }, { data: allExp }] = await Promise.all([
      supabase
        .from('expenses')
        .select('*', { count: 'exact' })
        .eq('business_id', businessId)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, to),
      supabase.from('expenses').select('category, amount').eq('business_id', businessId),
    ]);
    if (error) throw new Error(error.message);

    const summaryMap = new Map<string, number>();
    for (const e of allExp || []) {
      summaryMap.set(e.category, round2((summaryMap.get(e.category) || 0) + Number(e.amount || 0)));
    }
    const summary = Array.from(summaryMap.entries()).map(([category, total]) => ({
      category,
      total,
    }));
    const total = count ?? 0;

    return {
      expenses: (data || []).map((e) => ({ ...e, amount: Number(e.amount || 0) })),
      summary,
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    } as T;
  }

  if (pathname === '/api/business/expenses' && method === 'POST') {
    const { data, error } = await supabase
      .from('expenses')
      .insert({
        business_id: businessId,
        category: String(body.category ?? 'other'),
        description: String(body.description ?? ''),
        amount: round2(Number(body.amount || 0)),
        expense_date: String(body.expenseDate ?? new Date().toISOString().slice(0, 10)),
        created_by: auth.profileId,
      })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    return { id: data.id } as T;
  }

  const expMatch = pathname.match(/^\/api\/business\/expenses\/([^/]+)$/);
  if (expMatch && method === 'DELETE') {
    const { error } = await supabase
      .from('expenses')
      .delete()
      .eq('id', expMatch[1])
      .eq('business_id', businessId);
    if (error) throw new Error(error.message);
    return { deleted: true } as T;
  }

  // Reports
  if (pathname === '/api/business/reports' && method === 'GET') {
    const reportType = searchParams.get('type') || 'profit_loss';
    const period = searchParams.get('period') || 'monthly';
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
      searchParams.get('startDate') || undefined,
      searchParams.get('endDate') || undefined
    );

    const [{ data: sales }, { data: purchases }, { data: expenses }, { data: products }] =
      await Promise.all([
        supabase
          .from('sales')
          .select('invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit')
          .eq('business_id', businessId)
          .eq('status', 'confirmed')
          .gte('sale_date', startDate)
          .lte('sale_date', endDate)
          .order('sale_date', { ascending: false }),
        supabase
          .from('purchases')
          .select('purchase_date, supplier_name, payment_status, payment_method, total_amount, notes')
          .eq('business_id', businessId)
          .eq('status', 'confirmed')
          .gte('purchase_date', startDate)
          .lte('purchase_date', endDate)
          .order('purchase_date', { ascending: false }),
        supabase
          .from('expenses')
          .select('expense_date, category, description, amount')
          .eq('business_id', businessId)
          .gte('expense_date', startDate)
          .lte('expense_date', endDate)
          .order('expense_date', { ascending: false }),
        supabase
          .from('products')
          .select('name, sku, quantity, purchase_price, selling_price, categories(name)')
          .eq('business_id', businessId)
          .order('name'),
      ]);

    const salesRows = (sales || []).map((s) => ({
      ...s,
      total_amount: Number(s.total_amount || 0),
      total_cogs: Number(s.total_cogs || 0),
      gross_profit: Number(s.gross_profit || 0),
    }));
    const purchaseRows = (purchases || []).map((p) => ({
      ...p,
      total_amount: Number(p.total_amount || 0),
    }));
    const expenseRows = (expenses || []).map((e) => ({
      ...e,
      amount: Number(e.amount || 0),
    }));
    const inventoryRows = (products || []).map((p) => {
      const cat = Array.isArray(p.categories) ? p.categories[0] : p.categories;
      const qty = Number(p.quantity || 0);
      const cost = Number(p.purchase_price || 0);
      return {
        name: p.name,
        sku: p.sku || '',
        category_name: cat?.name || 'General',
        quantity: qty,
        purchase_price: cost,
        selling_price: Number(p.selling_price || 0),
        stock_value: round2(qty * cost),
      };
    });

    const revenue = round2(salesRows.reduce((a, r) => a + r.total_amount, 0));
    const cogs = round2(salesRows.reduce((a, r) => a + r.total_cogs, 0));
    const grossProfit = round2(revenue - cogs);
    const totalPurchases = round2(purchaseRows.reduce((a, r) => a + r.total_amount, 0));
    const totalExpenses = round2(expenseRows.reduce((a, r) => a + r.amount, 0));
    const netProfit = round2(grossProfit - totalExpenses);
    const inventoryValue = round2(inventoryRows.reduce((a, r) => a + r.stock_value, 0));

    return {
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
    } as T;
  }

  // Audit
  if (pathname === '/api/business/audit' && method === 'GET') {
    const [{ data: stockMovements }, { data: auditLogs }] = await Promise.all([
      supabase
        .from('stock_movements')
        .select('id, product_name, movement_type, quantity_change, balance_after, unit_cost, notes, created_at')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('audit_logs')
        .select('id, actor_username, action, entity_type, entity_id, details, created_at')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    return {
      stockMovements: (stockMovements || []).map((m) => ({
        ...m,
        quantity_change: Number(m.quantity_change || 0),
        balance_after: Number(m.balance_after || 0),
        unit_cost: Number(m.unit_cost || 0),
      })),
      auditLogs: (auditLogs || []).map((a) => ({
        ...a,
        details: typeof a.details === 'string' ? a.details : JSON.stringify(a.details ?? {}),
      })),
    } as T;
  }

  throw new Error(`Unsupported endpoint in Supabase mode: ${method} ${pathname}`);
}
