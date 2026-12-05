import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'hubaal_sales.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS businesses (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    address TEXT DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    business_id TEXT REFERENCES businesses(id) ON DELETE CASCADE,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('super_admin', 'business_admin', 'staff')),
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(business_id, name)
  );

  CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    address TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    sku TEXT DEFAULT '',
    image_url TEXT DEFAULT '',
    purchase_price REAL NOT NULL CHECK (purchase_price >= 0),
    selling_price REAL NOT NULL CHECK (selling_price >= 0),
    quantity REAL NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    low_stock_threshold REAL NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS purchases (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
    supplier_name TEXT NOT NULL,
    purchase_date TEXT NOT NULL,
    total_amount REAL NOT NULL CHECK (total_amount >= 0),
    payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'pending', 'partial')),
    payment_method TEXT NOT NULL DEFAULT 'Kaash (Cash)',
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
    notes TEXT DEFAULT '',
    created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS purchase_items (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK (quantity > 0),
    unit_purchase_price REAL NOT NULL CHECK (unit_purchase_price >= 0),
    total_cost REAL NOT NULL CHECK (total_cost >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS payment_methods (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE,
    provider_type TEXT NOT NULL DEFAULT 'mobile_money' CHECK (provider_type IN ('cash', 'mobile_money', 'bank', 'credit')),
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(business_id, name)
  );

  CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    invoice_number TEXT NOT NULL,
    sale_date TEXT NOT NULL,
    customer_name TEXT DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT 'Kaash (Cash)',
    total_amount REAL NOT NULL CHECK (total_amount >= 0),
    total_cogs REAL NOT NULL CHECK (total_cogs >= 0),
    gross_profit REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
    notes TEXT DEFAULT '',
    created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sale_items (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK (quantity > 0),
    unit_selling_price REAL NOT NULL CHECK (unit_selling_price >= 0),
    unit_cost_price REAL NOT NULL CHECK (unit_cost_price >= 0),
    total_price REAL NOT NULL CHECK (total_price >= 0),
    total_cost REAL NOT NULL CHECK (total_cost >= 0),
    gross_profit REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sale_payments (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    payment_method TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount > 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('rent', 'transport', 'electricity', 'salaries', 'other')),
    description TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL CHECK (amount > 0),
    expense_date TEXT NOT NULL,
    created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    product_name TEXT NOT NULL,
    movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'adjustment', 'initial')),
    quantity_change REAL NOT NULL,
    balance_after REAL NOT NULL,
    unit_cost REAL NOT NULL DEFAULT 0,
    reference_id TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    business_id TEXT REFERENCES businesses(id) ON DELETE CASCADE,
    actor_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    actor_username TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT DEFAULT '',
    details TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_profiles_business ON profiles(business_id);
  CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles(username);
  CREATE INDEX IF NOT EXISTS idx_categories_business ON categories(business_id);
  CREATE INDEX IF NOT EXISTS idx_suppliers_business ON suppliers(business_id);
  CREATE INDEX IF NOT EXISTS idx_payment_methods_business ON payment_methods(business_id);
  CREATE INDEX IF NOT EXISTS idx_products_business_name ON products(business_id, name);
  CREATE INDEX IF NOT EXISTS idx_purchases_business_date ON purchases(business_id, purchase_date);
  CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON purchase_items(purchase_id);
  CREATE INDEX IF NOT EXISTS idx_sales_business_date ON sales(business_id, sale_date);
  CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
  CREATE INDEX IF NOT EXISTS idx_sale_payments_sale ON sale_payments(sale_id);
  CREATE INDEX IF NOT EXISTS idx_expenses_business_date ON expenses(business_id, expense_date);
  CREATE INDEX IF NOT EXISTS idx_stock_movements_business_product ON stock_movements(business_id, product_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_business_date ON audit_logs(business_id, created_at);
`);

// Safe migration for existing databases:
// 1) Remove legacy restrictive CHECK constraint on sales.payment_method so any Somali or custom provider can be stored.
const salesSchemaRow = db
  .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sales'`)
  .get() as { sql?: string } | undefined;

if (salesSchemaRow?.sql && salesSchemaRow.sql.includes('CHECK (payment_method IN')) {
  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec('BEGIN IMMEDIATE;');
    db.exec(`
      CREATE TABLE sales_migrated (
        id TEXT PRIMARY KEY,
        business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        invoice_number TEXT NOT NULL,
        sale_date TEXT NOT NULL,
        customer_name TEXT DEFAULT '',
        payment_method TEXT NOT NULL DEFAULT 'Kaash (Cash)',
        total_amount REAL NOT NULL CHECK (total_amount >= 0),
        total_cogs REAL NOT NULL CHECK (total_cogs >= 0),
        gross_profit REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
        notes TEXT DEFAULT '',
        created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT INTO sales_migrated (id, business_id, invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit, status, notes, created_by, created_at)
      SELECT id, business_id, invoice_number, sale_date, customer_name,
        CASE payment_method
          WHEN 'cash' THEN 'Kaash (Cash)'
          WHEN 'mobile_money' THEN 'EVC Plus (Hormuud)'
          WHEN 'bank' THEN 'Salaam Somali Bank'
          WHEN 'credit' THEN 'Dayn (Credit)'
          ELSE payment_method
        END,
        total_amount, total_cogs, gross_profit, status, notes, created_by, created_at
      FROM sales;

      DROP TABLE sales;
      ALTER TABLE sales_migrated RENAME TO sales;
      CREATE INDEX IF NOT EXISTS idx_sales_business_date ON sales(business_id, sale_date);
    `);
    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

// 2) Add payment_method column to purchases if upgrading an existing DB.
const purchaseCols = db.prepare(`PRAGMA table_info(purchases)`).all() as Array<{ name: string }>;
if (!purchaseCols.some((c) => c.name === 'payment_method')) {
  db.exec(`ALTER TABLE purchases ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'Kaash (Cash)';`);
}

// 3) Add email and phone columns to profiles for Gmail signup and login.
const profileCols = db.prepare(`PRAGMA table_info(profiles)`).all() as Array<{ name: string }>;
if (!profileCols.some((c) => c.name === 'email')) {
  db.exec(`ALTER TABLE profiles ADD COLUMN email TEXT DEFAULT '';`);
}
if (!profileCols.some((c) => c.name === 'phone')) {
  db.exec(`ALTER TABLE profiles ADD COLUMN phone TEXT DEFAULT '';`);
}
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);
  CREATE INDEX IF NOT EXISTS idx_profiles_phone ON profiles(phone);
`);

// 4) Add image_url column to products if upgrading an existing DB.
const productCols = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
if (!productCols.some((c) => c.name === 'image_url')) {
  db.exec(`ALTER TABLE products ADD COLUMN image_url TEXT DEFAULT '';`);
}

export const DEFAULT_SOMALI_PAYMENT_METHODS: ReadonlyArray<{
  name: string;
  providerType: 'cash' | 'mobile_money' | 'bank' | 'credit';
}> = [
  { name: 'Kaash (Cash)', providerType: 'cash' },
  { name: 'EVC Plus (Hormuud)', providerType: 'mobile_money' },
  { name: 'ZAAD (Telesom)', providerType: 'mobile_money' },
  { name: 'SAHAL (Golis)', providerType: 'mobile_money' },
  { name: 'eDahab (Somtel)', providerType: 'mobile_money' },
  { name: 'JeeB (Somnet)', providerType: 'mobile_money' },
  { name: 'Premier Wallet', providerType: 'mobile_money' },
  { name: 'Salaam Somali Bank', providerType: 'bank' },
  { name: 'IBS Bank', providerType: 'bank' },
  { name: 'Dayn (Credit)', providerType: 'credit' },
];

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function ensureBusinessPaymentMethods(businessId: string): void {
  const existing = db
    .prepare(`SELECT COUNT(*) AS cnt FROM payment_methods WHERE business_id = ?`)
    .get(businessId) as { cnt: number };
  if (existing.cnt > 0) return;

  const stmt = db.prepare(
    `INSERT OR IGNORE INTO payment_methods (id, business_id, name, provider_type, is_default)
     VALUES (?, ?, ?, ?, 1)`
  );
  for (const pm of DEFAULT_SOMALI_PAYMENT_METHODS) {
    stmt.run(generateId('pm'), businessId, pm.name, pm.providerType);
  }
}

// Seed default Somali payment methods for all existing businesses on startup
const allBusinesses = db.prepare(`SELECT id FROM businesses`).all() as Array<{ id: string }>;
for (const b of allBusinesses) {
  ensureBusinessPaymentMethods(b.id);
}

