-- HUBAAL SALES — All-in-One Supabase PostgreSQL Setup (Idempotent)
-- Paste & Run this single script in Supabase Dashboard -> SQL Editor

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. businesses
CREATE TABLE IF NOT EXISTS public.businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  business_id UUID REFERENCES public.businesses(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'business_admin', 'staff')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '';

-- 3. categories
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_id, name)
);

-- 4. suppliers
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. payment_methods (Somalia defaults + custom user providers)
CREATE TABLE IF NOT EXISTS public.payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL DEFAULT 'mobile_money' CHECK (provider_type IN ('cash', 'mobile_money', 'bank', 'credit')),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_id, name)
);

-- 6. products
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  sku TEXT DEFAULT '',
  image_url TEXT DEFAULT '',
  purchase_price NUMERIC(14,2) NOT NULL CHECK (purchase_price >= 0),
  selling_price NUMERIC(14,2) NOT NULL CHECK (selling_price >= 0),
  quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  low_stock_threshold NUMERIC(14,3) NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS image_url TEXT DEFAULT '';

-- 7. purchases
CREATE TABLE IF NOT EXISTS public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name TEXT NOT NULL,
  purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount >= 0),
  payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'pending', 'partial')),
  payment_method TEXT NOT NULL DEFAULT 'Kaash (Cash)',
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  notes TEXT DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'Kaash (Cash)';

-- 8. purchase_items
CREATE TABLE IF NOT EXISTS public.purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  purchase_id UUID NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  unit_purchase_price NUMERIC(14,2) NOT NULL CHECK (unit_purchase_price >= 0),
  total_cost NUMERIC(14,2) NOT NULL CHECK (total_cost >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. sales (allows any Somali or custom payment_method)
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  sale_date DATE NOT NULL DEFAULT CURRENT_DATE,
  customer_name TEXT DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'Kaash (Cash)',
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount >= 0),
  total_cogs NUMERIC(14,2) NOT NULL CHECK (total_cogs >= 0),
  gross_profit NUMERIC(14,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  notes TEXT DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS customer_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE public.sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;
ALTER TABLE public.sales ALTER COLUMN payment_method SET DEFAULT 'Kaash (Cash)';

-- 10. sale_items
CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  unit_selling_price NUMERIC(14,2) NOT NULL CHECK (unit_selling_price >= 0),
  unit_cost_price NUMERIC(14,2) NOT NULL CHECK (unit_cost_price >= 0),
  total_price NUMERIC(14,2) NOT NULL CHECK (total_price >= 0),
  total_cost NUMERIC(14,2) NOT NULL CHECK (total_cost >= 0),
  gross_profit NUMERIC(14,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10b. sale_payments (multi-company split payments per invoice)
CREATE TABLE IF NOT EXISTS public.sale_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  payment_method TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('rent', 'transport', 'electricity', 'salaries', 'other')),
  description TEXT NOT NULL DEFAULT '',
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. stock_movements
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'adjustment', 'initial')),
  quantity_change NUMERIC(14,3) NOT NULL,
  balance_after NUMERIC(14,3) NOT NULL,
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  reference_id UUID,
  notes TEXT DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES public.businesses(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_username TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_profiles_business ON public.profiles(business_id);
CREATE INDEX IF NOT EXISTS idx_categories_business ON public.categories(business_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_business ON public.suppliers(business_id);
CREATE INDEX IF NOT EXISTS idx_payment_methods_business ON public.payment_methods(business_id);
CREATE INDEX IF NOT EXISTS idx_products_business_name ON public.products(business_id, name);
CREATE INDEX IF NOT EXISTS idx_purchases_business_date ON public.purchases(business_id, purchase_date DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON public.purchase_items(purchase_id);
CREATE INDEX IF NOT EXISTS idx_sales_business_date ON public.sales(business_id, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_payments_sale ON public.sale_payments(sale_id);
CREATE INDEX IF NOT EXISTS idx_expenses_business_date ON public.expenses(business_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_business_product ON public.stock_movements(business_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business_date ON public.audit_logs(business_id, created_at DESC);

-- Helper Security Functions
CREATE OR REPLACE FUNCTION public.current_business_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT business_id FROM public.profiles WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'super_admin' AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_business_active()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.businesses b
    JOIN public.profiles p ON p.business_id = b.id
    WHERE p.id = auth.uid() AND p.is_active = true AND b.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'super_admin');
$$;

-- Row Level Security
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS businesses_select ON public.businesses;
CREATE POLICY businesses_select ON public.businesses FOR SELECT
  USING (public.is_super_admin() OR id = public.current_business_id());

DROP POLICY IF EXISTS businesses_admin_write ON public.businesses;
CREATE POLICY businesses_admin_write ON public.businesses FOR ALL
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT
  USING (public.is_super_admin() OR id = auth.uid());

DROP POLICY IF EXISTS profiles_admin_write ON public.profiles;
CREATE POLICY profiles_admin_write ON public.profiles FOR ALL
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS categories_tenant ON public.categories;
CREATE POLICY categories_tenant ON public.categories FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS suppliers_tenant ON public.suppliers;
CREATE POLICY suppliers_tenant ON public.suppliers FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS payment_methods_tenant ON public.payment_methods;
CREATE POLICY payment_methods_tenant ON public.payment_methods FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS products_tenant ON public.products;
CREATE POLICY products_tenant ON public.products FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS purchases_tenant ON public.purchases;
CREATE POLICY purchases_tenant ON public.purchases FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS purchase_items_tenant ON public.purchase_items;
CREATE POLICY purchase_items_tenant ON public.purchase_items FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS sales_tenant ON public.sales;
CREATE POLICY sales_tenant ON public.sales FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS sale_items_tenant ON public.sale_items;
CREATE POLICY sale_items_tenant ON public.sale_items FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS sale_payments_tenant ON public.sale_payments;
CREATE POLICY sale_payments_tenant ON public.sale_payments FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS expenses_tenant ON public.expenses;
CREATE POLICY expenses_tenant ON public.expenses FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS stock_movements_tenant ON public.stock_movements;
CREATE POLICY stock_movements_tenant ON public.stock_movements FOR SELECT
  USING (business_id = public.current_business_id() AND public.is_business_active());

DROP POLICY IF EXISTS audit_logs_tenant ON public.audit_logs;
CREATE POLICY audit_logs_tenant ON public.audit_logs FOR SELECT
  USING (public.is_super_admin() OR (business_id = public.current_business_id() AND public.is_business_active()));

-- RPC 1: Seed Somalia Payment Companies helper
CREATE OR REPLACE FUNCTION public.seed_somali_payment_methods(p_business_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.payment_methods (business_id, name, provider_type, is_default) VALUES
    (p_business_id, 'Kaash (Cash)', 'cash', true),
    (p_business_id, 'EVC Plus (Hormuud)', 'mobile_money', true),
    (p_business_id, 'ZAAD (Telesom)', 'mobile_money', true),
    (p_business_id, 'SAHAL (Golis)', 'mobile_money', true),
    (p_business_id, 'eDahab (Somtel)', 'mobile_money', true),
    (p_business_id, 'JeeB (Somnet)', 'mobile_money', true),
    (p_business_id, 'Premier Wallet', 'mobile_money', true),
    (p_business_id, 'Salaam Somali Bank', 'bank', true),
    (p_business_id, 'IBS Bank', 'bank', true),
    (p_business_id, 'Dayn (Credit)', 'credit', true)
  ON CONFLICT (business_id, name) DO NOTHING;
END;
$$;

-- RPC 2: Record Purchase with Weighted Average Costing
CREATE OR REPLACE FUNCTION public.record_purchase(
  p_supplier_name TEXT,
  p_purchase_date DATE,
  p_payment_status TEXT,
  p_notes TEXT,
  p_items JSONB,
  p_payment_method TEXT DEFAULT 'Kaash (Cash)'
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_business_id UUID := public.current_business_id();
  v_purchase_id UUID := gen_random_uuid();
  v_total_amount NUMERIC(14,2) := 0;
  v_item JSONB;
  v_product RECORD;
  v_qty NUMERIC(14,3);
  v_unit_cost NUMERIC(14,2);
  v_line_total NUMERIC(14,2);
  v_new_qty NUMERIC(14,3);
  v_new_avg_cost NUMERIC(14,2);
BEGIN
  IF v_business_id IS NULL OR NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;

  INSERT INTO public.purchases(id, business_id, supplier_name, purchase_date, total_amount, payment_status, payment_method, notes, created_by)
  VALUES (v_purchase_id, v_business_id, p_supplier_name, p_purchase_date, 0, p_payment_status, COALESCE(NULLIF(TRIM(p_payment_method), ''), 'Kaash (Cash)'), COALESCE(p_notes, ''), auth.uid());

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::NUMERIC;
    v_unit_cost := (v_item->>'unit_purchase_price')::NUMERIC;
    IF v_qty <= 0 OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Invalid purchase quantity or price';
    END IF;

    SELECT * INTO v_product FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = v_business_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;

    v_line_total := ROUND(v_qty * v_unit_cost, 2);
    v_total_amount := v_total_amount + v_line_total;
    v_new_qty := v_product.quantity + v_qty;
    v_new_avg_cost := ROUND(((v_product.quantity * v_product.purchase_price) + (v_qty * v_unit_cost)) / v_new_qty, 2);

    UPDATE public.products
    SET quantity = v_new_qty, purchase_price = v_new_avg_cost, updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.purchase_items(business_id, purchase_id, product_id, product_name, quantity, unit_purchase_price, total_cost)
    VALUES (v_business_id, v_purchase_id, v_product.id, v_product.name, v_qty, v_unit_cost, v_line_total);

    INSERT INTO public.stock_movements(business_id, product_id, product_name, movement_type, quantity_change, balance_after, unit_cost, reference_id, created_by)
    VALUES (v_business_id, v_product.id, v_product.name, 'purchase', v_qty, v_new_qty, v_unit_cost, v_purchase_id, auth.uid());
  END LOOP;

  UPDATE public.purchases SET total_amount = v_total_amount WHERE id = v_purchase_id;
  RETURN v_purchase_id;
END;
$$;

-- RPC 3: Record Multi-Product Sale with Strict Stock Validation & COGS
CREATE OR REPLACE FUNCTION public.record_sale(
  p_sale_date DATE,
  p_customer_name TEXT,
  p_payment_method TEXT,
  p_notes TEXT,
  p_items JSONB
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_business_id UUID := public.current_business_id();
  v_sale_id UUID := gen_random_uuid();
  v_invoice_no TEXT := 'INV-' || to_char(now(), 'YYYYMMDDHH24MISS');
  v_total_amount NUMERIC(14,2) := 0;
  v_total_cogs NUMERIC(14,2) := 0;
  v_item JSONB;
  v_product RECORD;
  v_qty NUMERIC(14,3);
  v_sell_price NUMERIC(14,2);
  v_line_revenue NUMERIC(14,2);
  v_line_cogs NUMERIC(14,2);
  v_new_qty NUMERIC(14,3);
BEGIN
  IF v_business_id IS NULL OR NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;

  INSERT INTO public.sales(id, business_id, invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit, notes, created_by)
  VALUES (v_sale_id, v_business_id, v_invoice_no, p_sale_date, COALESCE(p_customer_name, ''), COALESCE(NULLIF(TRIM(p_payment_method), ''), 'Kaash (Cash)'), 0, 0, 0, COALESCE(p_notes, ''), auth.uid());

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::NUMERIC;
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Quantity must be positive'; END IF;

    SELECT * INTO v_product FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = v_business_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;

    IF v_product.quantity < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (Available: %)', v_product.name, v_product.quantity;
    END IF;

    v_sell_price := COALESCE((v_item->>'unit_selling_price')::NUMERIC, v_product.selling_price);
    v_line_revenue := ROUND(v_qty * v_sell_price, 2);
    v_line_cogs := ROUND(v_qty * v_product.purchase_price, 2);
    v_new_qty := v_product.quantity - v_qty;

    UPDATE public.products SET quantity = v_new_qty, updated_at = now() WHERE id = v_product.id;

    INSERT INTO public.sale_items(business_id, sale_id, product_id, product_name, quantity, unit_selling_price, unit_cost_price, total_price, total_cost, gross_profit)
    VALUES (v_business_id, v_sale_id, v_product.id, v_product.name, v_qty, v_sell_price, v_product.purchase_price, v_line_revenue, v_line_cogs, v_line_revenue - v_line_cogs);

    INSERT INTO public.stock_movements(business_id, product_id, product_name, movement_type, quantity_change, balance_after, unit_cost, reference_id, created_by)
    VALUES (v_business_id, v_product.id, v_product.name, 'sale', -v_qty, v_new_qty, v_product.purchase_price, v_sale_id, auth.uid());

    v_total_amount := v_total_amount + v_line_revenue;
    v_total_cogs := v_total_cogs + v_line_cogs;
  END LOOP;

  UPDATE public.sales
  SET total_amount = v_total_amount, total_cogs = v_total_cogs, gross_profit = v_total_amount - v_total_cogs
  WHERE id = v_sale_id;

  RETURN v_sale_id;
END;
$$;

-- RPC 4: Self-Service Business Signup (Gmail or Google OAuth)
CREATE OR REPLACE FUNCTION public.register_business(
  p_business_name TEXT,
  p_owner_name TEXT,
  p_phone TEXT DEFAULT '',
  p_username TEXT DEFAULT '',
  p_email TEXT DEFAULT ''
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_business_id UUID := gen_random_uuid();
  v_username TEXT;
  v_email TEXT;
  v_phone TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF TRIM(COALESCE(p_business_name, '')) = '' OR TRIM(COALESCE(p_owner_name, '')) = '' THEN
    RAISE EXCEPTION 'Business name and owner name are required';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid) THEN
    RAISE EXCEPTION 'Account profile already exists';
  END IF;

  v_email := LOWER(TRIM(COALESCE(p_email, '')));
  v_phone := TRIM(COALESCE(p_phone, ''));
  v_username := LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_username, '')), '[^a-z0-9_.-]', '', 'g'));
  IF LENGTH(v_username) < 3 THEN
    v_username := 'usr_' || SUBSTRING(REPLACE(v_uid::TEXT, '-', '') FROM 1 FOR 10);
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = v_username) THEN
    v_username := v_username || '_' || SUBSTRING(REPLACE(v_uid::TEXT, '-', '') FROM 1 FOR 4);
  END IF;

  INSERT INTO public.businesses (id, name, owner_name, phone, email, currency, status)
  VALUES (v_business_id, TRIM(p_business_name), TRIM(p_owner_name), v_phone, v_email, 'USD', 'active');

  INSERT INTO public.profiles (id, business_id, username, full_name, email, phone, role, is_active)
  VALUES (v_uid, v_business_id, v_username, TRIM(p_owner_name), v_email, v_phone, 'business_admin', true);

  INSERT INTO public.categories (business_id, name)
  VALUES (v_business_id, 'General');

  PERFORM public.seed_somali_payment_methods(v_business_id);

  INSERT INTO public.audit_logs (business_id, actor_id, actor_username, action, entity_type, entity_id, details)
  VALUES (
    v_business_id,
    v_uid,
    v_username,
    'SIGNUP_BUSINESS',
    'business',
    v_business_id::TEXT,
    jsonb_build_object('businessName', TRIM(p_business_name), 'ownerName', TRIM(p_owner_name), 'email', v_email, 'phone', v_phone)
  );

  RETURN v_business_id;
END;
$$;

-- RPC 5: Claim Initial Super Admin (only when none exists)
CREATE OR REPLACE FUNCTION public.claim_super_admin(
  p_username TEXT,
  p_full_name TEXT
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_username TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'super_admin') THEN
    RAISE EXCEPTION 'Super Admin already exists';
  END IF;

  v_username := LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_username, '')), '[^a-z0-9_.-]', '', 'g'));
  IF LENGTH(v_username) < 3 THEN
    RAISE EXCEPTION 'Username must be at least 3 characters';
  END IF;

  INSERT INTO public.profiles (id, business_id, username, full_name, role, is_active)
  VALUES (v_uid, NULL, v_username, COALESCE(NULLIF(TRIM(p_full_name), ''), 'Super Admin'), 'super_admin', true);

  RETURN v_uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.has_super_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_business(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_super_admin(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_purchase(TEXT, DATE, TEXT, TEXT, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_sale(DATE, TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.seed_somali_payment_methods(UUID) TO authenticated;

-- Safe edit and void operations for confirmed sales.

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS customer_phone TEXT NOT NULL DEFAULT '';

DROP FUNCTION IF EXISTS public.record_sale(DATE, TEXT, TEXT, TEXT, JSONB, TEXT);
DROP FUNCTION IF EXISTS public.edit_sale(UUID, DATE, TEXT, TEXT, TEXT, JSONB, TEXT);

CREATE OR REPLACE FUNCTION public.record_sale_with_phone(
  p_sale_date DATE,
  p_customer_name TEXT,
  p_payment_method TEXT,
  p_notes TEXT,
  p_items JSONB,
  p_customer_phone TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale_id UUID;
BEGIN
  v_sale_id := public.record_sale(
    p_sale_date,
    p_customer_name,
    p_payment_method,
    p_notes,
    p_items
  );

  UPDATE public.sales
  SET customer_phone = COALESCE(p_customer_phone, '')
  WHERE id = v_sale_id
    AND business_id = public.current_business_id();

  RETURN v_sale_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_sale(
  p_sale_id UUID,
  p_sale_date DATE,
  p_customer_name TEXT,
  p_payment_method TEXT,
  p_notes TEXT,
  p_items JSONB
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_id UUID := public.current_business_id();
  v_sale RECORD;
  v_old_item RECORD;
  v_product RECORD;
  v_item JSONB;
  v_old_costs JSONB;
  v_actor_username TEXT;
  v_qty NUMERIC(14,3);
  v_sell_price NUMERIC(14,2);
  v_unit_cost NUMERIC(14,2);
  v_line_revenue NUMERIC(14,2);
  v_line_cogs NUMERIC(14,2);
  v_new_qty NUMERIC(14,3);
  v_total_amount NUMERIC(14,2) := 0;
  v_total_cogs NUMERIC(14,2) := 0;
BEGIN
  IF v_business_id IS NULL OR NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Sale items must be an array';
  END IF;
  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A sale must contain at least one product';
  END IF;

  SELECT * INTO v_sale
  FROM public.sales
  WHERE id = p_sale_id AND business_id = v_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF v_sale.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed sales can be edited';
  END IF;

  SELECT COALESCE(jsonb_object_agg(product_id::TEXT, unit_cost_price), '{}'::JSONB)
  INTO v_old_costs
  FROM public.sale_items
  WHERE sale_id = p_sale_id AND business_id = v_business_id;

  FOR v_old_item IN
    SELECT * FROM public.sale_items
    WHERE sale_id = p_sale_id AND business_id = v_business_id
    ORDER BY product_id
  LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_old_item.product_id AND business_id = v_business_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found while restoring sale stock'; END IF;

    v_new_qty := v_product.quantity + v_old_item.quantity;
    UPDATE public.products
    SET quantity = v_new_qty, updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements(
      business_id, product_id, product_name, movement_type, quantity_change,
      balance_after, unit_cost, reference_id, notes, created_by
    )
    VALUES (
      v_business_id, v_product.id, v_product.name, 'adjustment',
      v_old_item.quantity, v_new_qty, v_product.purchase_price, p_sale_id,
      'Stock restored while editing sale ' || v_sale.invoice_number, auth.uid()
    );
  END LOOP;

  DELETE FROM public.sale_items
  WHERE sale_id = p_sale_id AND business_id = v_business_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::NUMERIC;
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Quantity must be positive'; END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = v_business_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;

    IF v_product.quantity < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (Available: %)', v_product.name, v_product.quantity;
    END IF;

    v_sell_price := COALESCE((v_item->>'unit_selling_price')::NUMERIC, v_product.selling_price);
    IF v_sell_price < 0 THEN RAISE EXCEPTION 'Selling price cannot be negative'; END IF;
    v_unit_cost := COALESCE((v_old_costs ->> (v_product.id::TEXT))::NUMERIC, v_product.purchase_price);
    v_line_revenue := ROUND(v_qty * v_sell_price, 2);
    v_line_cogs := ROUND(v_qty * v_unit_cost, 2);
    v_new_qty := v_product.quantity - v_qty;

    UPDATE public.products
    SET quantity = v_new_qty, updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.sale_items(
      business_id, sale_id, product_id, product_name, quantity,
      unit_selling_price, unit_cost_price, total_price, total_cost, gross_profit
    )
    VALUES (
      v_business_id, p_sale_id, v_product.id, v_product.name, v_qty,
      v_sell_price, v_unit_cost, v_line_revenue, v_line_cogs,
      v_line_revenue - v_line_cogs
    );

    INSERT INTO public.stock_movements(
      business_id, product_id, product_name, movement_type, quantity_change,
      balance_after, unit_cost, reference_id, created_by
    )
    VALUES (
      v_business_id, v_product.id, v_product.name, 'sale', -v_qty,
      v_new_qty, v_unit_cost, p_sale_id, auth.uid()
    );

    v_total_amount := v_total_amount + v_line_revenue;
    v_total_cogs := v_total_cogs + v_line_cogs;
  END LOOP;

  UPDATE public.sales
  SET sale_date = p_sale_date,
      customer_name = COALESCE(p_customer_name, ''),
      payment_method = COALESCE(NULLIF(TRIM(p_payment_method), ''), 'Kaash (Cash)'),
      notes = COALESCE(p_notes, ''),
      total_amount = v_total_amount,
      total_cogs = v_total_cogs,
      gross_profit = v_total_amount - v_total_cogs
  WHERE id = p_sale_id AND business_id = v_business_id;

  SELECT username INTO v_actor_username
  FROM public.profiles
  WHERE id = auth.uid();

  INSERT INTO public.audit_logs(
    business_id, actor_id, actor_username, action, entity_type, entity_id, details
  )
  VALUES (
    v_business_id, auth.uid(), COALESCE(v_actor_username, ''),
    'EDIT_SALE', 'sale', p_sale_id::TEXT,
    jsonb_build_object('invoiceNumber', v_sale.invoice_number)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_sale_with_phone(
  p_sale_id UUID,
  p_sale_date DATE,
  p_customer_name TEXT,
  p_payment_method TEXT,
  p_notes TEXT,
  p_items JSONB,
  p_customer_phone TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.edit_sale(
    p_sale_id,
    p_sale_date,
    p_customer_name,
    p_payment_method,
    p_notes,
    p_items
  );

  UPDATE public.sales
  SET customer_phone = COALESCE(p_customer_phone, '')
  WHERE id = p_sale_id
    AND business_id = public.current_business_id();
END;
$$;

CREATE OR REPLACE FUNCTION public.void_sale(p_sale_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_id UUID := public.current_business_id();
  v_sale RECORD;
  v_item RECORD;
  v_product RECORD;
  v_actor_username TEXT;
  v_new_qty NUMERIC(14,3);
BEGIN
  IF v_business_id IS NULL OR NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;

  SELECT * INTO v_sale
  FROM public.sales
  WHERE id = p_sale_id AND business_id = v_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF v_sale.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed sales can be voided';
  END IF;

  FOR v_item IN
    SELECT * FROM public.sale_items
    WHERE sale_id = p_sale_id AND business_id = v_business_id
    ORDER BY product_id
  LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_item.product_id AND business_id = v_business_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found while restoring sale stock'; END IF;

    v_new_qty := v_product.quantity + v_item.quantity;
    UPDATE public.products
    SET quantity = v_new_qty, updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements(
      business_id, product_id, product_name, movement_type, quantity_change,
      balance_after, unit_cost, reference_id, notes, created_by
    )
    VALUES (
      v_business_id, v_product.id, v_product.name, 'adjustment',
      v_item.quantity, v_new_qty, v_item.unit_cost_price, p_sale_id,
      'Stock restored by voiding sale ' || v_sale.invoice_number, auth.uid()
    );
  END LOOP;

  UPDATE public.sales
  SET status = 'cancelled'
  WHERE id = p_sale_id AND business_id = v_business_id;

  SELECT username INTO v_actor_username
  FROM public.profiles
  WHERE id = auth.uid();

  INSERT INTO public.audit_logs(
    business_id, actor_id, actor_username, action, entity_type, entity_id, details
  )
  VALUES (
    v_business_id, auth.uid(), COALESCE(v_actor_username, ''),
    'VOID_SALE', 'sale', p_sale_id::TEXT,
    jsonb_build_object('invoiceNumber', v_sale.invoice_number)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.edit_sale(UUID, DATE, TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.edit_sale_with_phone(UUID, DATE, TEXT, TEXT, TEXT, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.void_sale(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_sale_with_phone(DATE, TEXT, TEXT, TEXT, JSONB, TEXT) TO authenticated;
NOTIFY pgrst, 'reload schema';


-- Edit and void operations for purchases and expenses.

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'confirmed';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'expenses_status_check'
      AND conrelid = 'public.expenses'::regclass
  ) THEN
    ALTER TABLE public.expenses
      ADD CONSTRAINT expenses_status_check CHECK (status IN ('confirmed', 'cancelled'));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_purchase(
  p_purchase_id UUID,
  p_supplier_name TEXT,
  p_purchase_date DATE,
  p_payment_status TEXT,
  p_payment_method TEXT,
  p_notes TEXT,
  p_items JSONB
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_id UUID := public.current_business_id();
  v_purchase RECORD;
  v_old_item RECORD;
  v_product RECORD;
  v_item JSONB;
  v_actor_username TEXT;
  v_qty NUMERIC(14,3);
  v_unit_cost NUMERIC(14,2);
  v_old_qty NUMERIC(14,3);
  v_old_value NUMERIC(14,2);
  v_old_average NUMERIC(14,2);
  v_new_qty NUMERIC(14,3);
  v_new_average NUMERIC(14,2);
  v_line_total NUMERIC(14,2);
  v_total_amount NUMERIC(14,2) := 0;
BEGIN
  IF v_business_id IS NULL OR NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Purchase items must be an array';
  END IF;
  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A purchase must contain at least one product';
  END IF;
  IF p_payment_status NOT IN ('paid', 'pending', 'partial') THEN
    RAISE EXCEPTION 'Invalid payment status';
  END IF;

  SELECT * INTO v_purchase
  FROM public.purchases
  WHERE id = p_purchase_id AND business_id = v_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase not found'; END IF;
  IF v_purchase.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed purchases can be edited';
  END IF;

  FOR v_old_item IN
    SELECT * FROM public.purchase_items
    WHERE purchase_id = p_purchase_id AND business_id = v_business_id
    ORDER BY product_id
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.stock_movements
      WHERE business_id = v_business_id
        AND product_id = v_old_item.product_id
        AND created_at > v_purchase.created_at
        AND reference_id IS DISTINCT FROM p_purchase_id
    ) THEN
      RAISE EXCEPTION 'Cannot edit this purchase because later stock movements exist for %',
        v_old_item.product_name;
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_old_item.product_id AND business_id = v_business_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found while restoring purchase stock'; END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.stock_movements sm
      WHERE sm.business_id = v_business_id
        AND sm.product_id = v_old_item.product_id
        AND sm.created_at = (
          SELECT MAX(sm_latest.created_at)
          FROM public.stock_movements sm_latest
          WHERE sm_latest.business_id = v_business_id
            AND sm_latest.product_id = v_old_item.product_id
        )
        AND sm.balance_after = v_product.quantity
    ) THEN
      RAISE EXCEPTION 'Cannot edit this purchase because current stock was changed outside audited stock movements for %',
        v_old_item.product_name;
    END IF;
    IF v_product.quantity < v_old_item.quantity THEN
      RAISE EXCEPTION 'Current stock is lower than the purchase quantity for %',
        v_old_item.product_name;
    END IF;

    v_old_qty := v_product.quantity - v_old_item.quantity;
    IF v_old_qty > 0 THEN
      v_old_value := (v_product.quantity * v_product.purchase_price)
        - (v_old_item.quantity * v_old_item.unit_purchase_price);
      v_old_average := GREATEST(0, ROUND(v_old_value / v_old_qty, 2));
    ELSE
      v_old_average := v_product.purchase_price;
    END IF;

    UPDATE public.products
    SET quantity = v_old_qty, purchase_price = v_old_average, updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements(
      business_id, product_id, product_name, movement_type, quantity_change,
      balance_after, unit_cost, reference_id, notes, created_by
    )
    VALUES (
      v_business_id, v_product.id, v_product.name, 'adjustment',
      -v_old_item.quantity, v_old_qty, v_old_item.unit_purchase_price,
      p_purchase_id, 'Stock reversed while editing purchase', auth.uid()
    );
  END LOOP;

  DELETE FROM public.purchase_items
  WHERE purchase_id = p_purchase_id AND business_id = v_business_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::NUMERIC;
    v_unit_cost := (v_item->>'unit_purchase_price')::NUMERIC;
    IF v_qty <= 0 OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Invalid purchase quantity or unit cost';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = v_business_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;

    v_line_total := ROUND(v_qty * v_unit_cost, 2);
    v_new_qty := v_product.quantity + v_qty;
    IF v_new_qty > 0 THEN
      v_new_average := ROUND(
        ((v_product.quantity * v_product.purchase_price) + (v_qty * v_unit_cost)) / v_new_qty,
        2
      );
    ELSE
      v_new_average := v_unit_cost;
    END IF;

    UPDATE public.products
    SET quantity = v_new_qty, purchase_price = v_new_average, updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.purchase_items(
      business_id, purchase_id, product_id, product_name, quantity, unit_purchase_price, total_cost
    )
    VALUES (
      v_business_id, p_purchase_id, v_product.id, v_product.name, v_qty, v_unit_cost, v_line_total
    );

    INSERT INTO public.stock_movements(
      business_id, product_id, product_name, movement_type, quantity_change,
      balance_after, unit_cost, reference_id, created_by
    )
    VALUES (
      v_business_id, v_product.id, v_product.name, 'purchase', v_qty,
      v_new_qty, v_unit_cost, p_purchase_id, auth.uid()
    );

    v_total_amount := v_total_amount + v_line_total;
  END LOOP;

  UPDATE public.purchases
  SET supplier_name = TRIM(COALESCE(p_supplier_name, '')),
      purchase_date = p_purchase_date,
      payment_status = p_payment_status,
      payment_method = COALESCE(NULLIF(TRIM(p_payment_method), ''), 'Kaash (Cash)'),
      notes = COALESCE(p_notes, ''),
      total_amount = v_total_amount
  WHERE id = p_purchase_id AND business_id = v_business_id;

  SELECT username INTO v_actor_username FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.audit_logs(
    business_id, actor_id, actor_username, action, entity_type, entity_id, details
  )
  VALUES (
    v_business_id, auth.uid(), COALESCE(v_actor_username, ''),
    'EDIT_PURCHASE', 'purchase', p_purchase_id::TEXT,
    jsonb_build_object('supplierName', p_supplier_name)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.void_purchase(p_purchase_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_id UUID := public.current_business_id();
  v_purchase RECORD;
  v_item RECORD;
  v_product RECORD;
  v_actor_username TEXT;
  v_old_qty NUMERIC(14,3);
  v_old_value NUMERIC(14,2);
  v_old_average NUMERIC(14,2);
BEGIN
  IF v_business_id IS NULL OR NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;

  SELECT * INTO v_purchase
  FROM public.purchases
  WHERE id = p_purchase_id AND business_id = v_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase not found'; END IF;
  IF v_purchase.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed purchases can be voided';
  END IF;

  FOR v_item IN
    SELECT * FROM public.purchase_items
    WHERE purchase_id = p_purchase_id AND business_id = v_business_id
    ORDER BY product_id
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.stock_movements
      WHERE business_id = v_business_id
        AND product_id = v_item.product_id
        AND created_at > v_purchase.created_at
        AND reference_id IS DISTINCT FROM p_purchase_id
    ) THEN
      RAISE EXCEPTION 'Cannot void this purchase because later stock movements exist for %',
        v_item.product_name;
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_item.product_id AND business_id = v_business_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found while restoring purchase stock'; END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.stock_movements sm
      WHERE sm.business_id = v_business_id
        AND sm.product_id = v_item.product_id
        AND sm.created_at = (
          SELECT MAX(sm_latest.created_at)
          FROM public.stock_movements sm_latest
          WHERE sm_latest.business_id = v_business_id
            AND sm_latest.product_id = v_item.product_id
        )
        AND sm.balance_after = v_product.quantity
    ) THEN
      RAISE EXCEPTION 'Cannot void this purchase because current stock was changed outside audited stock movements for %',
        v_item.product_name;
    END IF;
    IF v_product.quantity < v_item.quantity THEN
      RAISE EXCEPTION 'Current stock is lower than the purchase quantity for %',
        v_item.product_name;
    END IF;

    v_old_qty := v_product.quantity - v_item.quantity;
    IF v_old_qty > 0 THEN
      v_old_value := (v_product.quantity * v_product.purchase_price)
        - (v_item.quantity * v_item.unit_purchase_price);
      v_old_average := GREATEST(0, ROUND(v_old_value / v_old_qty, 2));
    ELSE
      v_old_average := v_product.purchase_price;
    END IF;

    UPDATE public.products
    SET quantity = v_old_qty, purchase_price = v_old_average, updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements(
      business_id, product_id, product_name, movement_type, quantity_change,
      balance_after, unit_cost, reference_id, notes, created_by
    )
    VALUES (
      v_business_id, v_product.id, v_product.name, 'adjustment',
      -v_item.quantity, v_old_qty, v_item.unit_purchase_price, p_purchase_id,
      'Stock reversed by voiding purchase ' || v_purchase.id::TEXT, auth.uid()
    );
  END LOOP;

  UPDATE public.purchases
  SET status = 'cancelled'
  WHERE id = p_purchase_id AND business_id = v_business_id;

  SELECT username INTO v_actor_username FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.audit_logs(
    business_id, actor_id, actor_username, action, entity_type, entity_id, details
  )
  VALUES (
    v_business_id, auth.uid(), COALESCE(v_actor_username, ''),
    'VOID_PURCHASE', 'purchase', p_purchase_id::TEXT,
    jsonb_build_object('supplierName', v_purchase.supplier_name)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_expense(
  p_expense_id UUID,
  p_category TEXT,
  p_description TEXT,
  p_amount NUMERIC,
  p_expense_date DATE
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_id UUID := public.current_business_id();
  v_expense RECORD;
  v_actor_username TEXT;
BEGIN
  IF v_business_id IS NULL OR NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Expense amount must be greater than zero';
  END IF;

  SELECT * INTO v_expense
  FROM public.expenses
  WHERE id = p_expense_id AND business_id = v_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Expense not found'; END IF;
  IF v_expense.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed expenses can be edited';
  END IF;

  UPDATE public.expenses
  SET category = p_category,
      description = COALESCE(p_description, ''),
      amount = p_amount,
      expense_date = p_expense_date
  WHERE id = p_expense_id AND business_id = v_business_id;

  SELECT username INTO v_actor_username FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.audit_logs(
    business_id, actor_id, actor_username, action, entity_type, entity_id, details
  )
  VALUES (
    v_business_id, auth.uid(), COALESCE(v_actor_username, ''),
    'EDIT_EXPENSE', 'expense', p_expense_id::TEXT,
    jsonb_build_object('category', p_category, 'amount', p_amount)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.void_expense(p_expense_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_id UUID := public.current_business_id();
  v_expense RECORD;
  v_actor_username TEXT;
BEGIN
  IF v_business_id IS NULL OR NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;

  SELECT * INTO v_expense
  FROM public.expenses
  WHERE id = p_expense_id AND business_id = v_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Expense not found'; END IF;
  IF v_expense.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed expenses can be voided';
  END IF;

  UPDATE public.expenses
  SET status = 'cancelled'
  WHERE id = p_expense_id AND business_id = v_business_id;

  SELECT username INTO v_actor_username FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.audit_logs(
    business_id, actor_id, actor_username, action, entity_type, entity_id, details
  )
  VALUES (
    v_business_id, auth.uid(), COALESCE(v_actor_username, ''),
    'VOID_EXPENSE', 'expense', p_expense_id::TEXT,
    jsonb_build_object('category', v_expense.category, 'amount', v_expense.amount)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.edit_purchase(UUID, TEXT, DATE, TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.void_purchase(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.edit_expense(UUID, TEXT, TEXT, NUMERIC, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.void_expense(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_my_profile(
  p_full_name TEXT,
  p_phone TEXT DEFAULT '',
  p_business_name TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile RECORD;
  v_full_name TEXT := TRIM(COALESCE(p_full_name, ''));
  v_phone TEXT := TRIM(COALESCE(p_phone, ''));
  v_business_name TEXT := NULLIF(TRIM(COALESCE(p_business_name, '')), '');
  v_final_business_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF LENGTH(v_full_name) < 2 THEN
    RAISE EXCEPTION 'Full name must be at least 2 characters';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account profile not found or inactive';
  END IF;

  IF v_phone <> '' AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE phone = v_phone AND id <> v_uid
  ) THEN
    RAISE EXCEPTION 'This phone number is already registered';
  END IF;

  UPDATE public.profiles
  SET full_name = v_full_name,
      phone = v_phone,
      updated_at = now()
  WHERE id = v_uid;

  IF v_profile.business_id IS NOT NULL AND v_profile.role = 'business_admin' THEN
    UPDATE public.businesses
    SET name = COALESCE(v_business_name, name),
        owner_name = v_full_name,
        phone = v_phone,
        updated_at = now()
    WHERE id = v_profile.business_id;
  END IF;

  SELECT name INTO v_final_business_name
  FROM public.businesses
  WHERE id = v_profile.business_id;

  INSERT INTO public.audit_logs(
    business_id, actor_id, actor_username, action, entity_type, entity_id, details
  )
  VALUES (
    v_profile.business_id,
    v_uid,
    v_profile.username,
    'UPDATE_PROFILE',
    'profile',
    v_uid::TEXT,
    jsonb_build_object(
      'fullName', v_full_name,
      'phone', v_phone,
      'businessName', COALESCE(v_final_business_name, '')
    )
  );

  RETURN jsonb_build_object(
    'full_name', v_full_name,
    'phone', v_phone,
    'business_name', COALESCE(v_final_business_name, '')
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_my_profile(TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.reset_business_data()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account profile not found or inactive';
  END IF;

  IF v_profile.role <> 'business_admin' OR v_profile.business_id IS NULL THEN
    RAISE EXCEPTION 'Only business admins can reset business data';
  END IF;

  IF NOT public.is_business_active() THEN
    RAISE EXCEPTION 'Unauthorized or suspended business';
  END IF;

  DELETE FROM public.sale_payments WHERE business_id = v_profile.business_id;
  DELETE FROM public.sale_items WHERE business_id = v_profile.business_id;
  DELETE FROM public.sales WHERE business_id = v_profile.business_id;
  DELETE FROM public.purchase_items WHERE business_id = v_profile.business_id;
  DELETE FROM public.purchases WHERE business_id = v_profile.business_id;
  DELETE FROM public.expenses WHERE business_id = v_profile.business_id;
  DELETE FROM public.stock_movements WHERE business_id = v_profile.business_id;
  DELETE FROM public.products WHERE business_id = v_profile.business_id;
  DELETE FROM public.suppliers WHERE business_id = v_profile.business_id;
  DELETE FROM public.categories WHERE business_id = v_profile.business_id;
  DELETE FROM public.audit_logs WHERE business_id = v_profile.business_id;

  INSERT INTO public.categories (business_id, name)
  VALUES (v_profile.business_id, 'General')
  ON CONFLICT (business_id, name) DO NOTHING;

  PERFORM public.seed_somali_payment_methods(v_profile.business_id);

  INSERT INTO public.audit_logs(
    business_id, actor_id, actor_username, action, entity_type, entity_id, details
  )
  VALUES (
    v_profile.business_id,
    v_uid,
    v_profile.username,
    'RESET_BUSINESS_DATA',
    'business',
    v_profile.business_id::TEXT,
    '{}'::jsonb
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.reset_business_data() TO authenticated;

NOTIFY pgrst, 'reload schema';

