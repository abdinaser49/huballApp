import { SUPABASE_ALL_IN_ONE_SQL } from '../lib/supabaseSql';
import { SALES_HISTORY_CONTROLS_SQL } from '../lib/salesHistorySql';
import { PURCHASE_EXPENSE_CONTROLS_SQL } from '../lib/purchaseExpenseSql';

export interface DeliverableFile {
  id: string;
  path: string;
  title: string;
  category: 'sql' | 'flutter' | 'docs';
  language: string;
  content: string;
}

export const DELIVERABLE_FILES: DeliverableFile[] = [
  {
    id: 'supabase-all-in-one',
    path: 'supabase/all_in_one_setup.sql',
    title: 'All-in-One Supabase Setup (Schema + RLS + RPCs)',
    category: 'sql',
    language: 'sql',
    content: SUPABASE_ALL_IN_ONE_SQL,
  },
  {
    id: 'supabase-schema',
    path: 'supabase/01_schema.sql',
    title: 'PostgreSQL Schema (13 Tables + Payment Methods)',
    category: 'sql',
    language: 'sql',
    content: `-- HUBAAL SALES — Complete PostgreSQL / Supabase Schema
-- Currency: USD ($) | Multi-tenant isolation via business_id

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. businesses
CREATE TABLE public.businesses (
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

-- 2. profiles (linked to auth.users)
CREATE TABLE public.profiles (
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

-- 3. categories
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_id, name)
);

-- 4. suppliers
CREATE TABLE public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. payment_methods (Somalia defaults + custom business providers)
CREATE TABLE public.payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL DEFAULT 'mobile_money' CHECK (provider_type IN ('cash', 'mobile_money', 'bank', 'credit')),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_id, name)
);

-- 6. products
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  sku TEXT DEFAULT '',
  purchase_price NUMERIC(14,2) NOT NULL CHECK (purchase_price >= 0),
  selling_price NUMERIC(14,2) NOT NULL CHECK (selling_price >= 0),
  quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  low_stock_threshold NUMERIC(14,3) NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. purchases
CREATE TABLE public.purchases (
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

-- 8. purchase_items
CREATE TABLE public.purchase_items (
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

-- 9. sales
CREATE TABLE public.sales (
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

-- 10. sale_items
CREATE TABLE public.sale_items (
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

-- 11. expenses
CREATE TABLE public.expenses (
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
CREATE TABLE public.stock_movements (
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
CREATE TABLE public.audit_logs (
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

-- Performance Indexes
CREATE INDEX idx_profiles_business ON public.profiles(business_id);
CREATE INDEX idx_categories_business ON public.categories(business_id);
CREATE INDEX idx_suppliers_business ON public.suppliers(business_id);
CREATE INDEX idx_payment_methods_business ON public.payment_methods(business_id);
CREATE INDEX idx_products_business_name ON public.products(business_id, name);
CREATE INDEX idx_purchases_business_date ON public.purchases(business_id, purchase_date DESC);
CREATE INDEX idx_purchase_items_purchase ON public.purchase_items(purchase_id);
CREATE INDEX idx_sales_business_date ON public.sales(business_id, sale_date DESC);
CREATE INDEX idx_sale_items_sale ON public.sale_items(sale_id);
CREATE INDEX idx_expenses_business_date ON public.expenses(business_id, expense_date DESC);
CREATE INDEX idx_stock_movements_business_product ON public.stock_movements(business_id, product_id, created_at DESC);
CREATE INDEX idx_audit_logs_business_date ON public.audit_logs(business_id, created_at DESC);
`,
  },
  {
    id: 'supabase-rls',
    path: 'supabase/02_rls_policies.sql',
    title: 'Row Level Security (RLS) Policies',
    category: 'sql',
    language: 'sql',
    content: `-- HUBAAL SALES — Strict Multi-Tenant Row Level Security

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
GRANT EXECUTE ON FUNCTION public.has_super_admin() TO anon, authenticated;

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
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY businesses_select ON public.businesses FOR SELECT
  USING (public.is_super_admin() OR id = public.current_business_id());

CREATE POLICY businesses_admin_write ON public.businesses FOR ALL
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY profiles_select ON public.profiles FOR SELECT
  USING (public.is_super_admin() OR id = auth.uid());

CREATE POLICY profiles_admin_write ON public.profiles FOR ALL
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY categories_tenant ON public.categories FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY suppliers_tenant ON public.suppliers FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY payment_methods_tenant ON public.payment_methods FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY products_tenant ON public.products FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY purchases_tenant ON public.purchases FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY purchase_items_tenant ON public.purchase_items FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY sales_tenant ON public.sales FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY sale_items_tenant ON public.sale_items FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY expenses_tenant ON public.expenses FOR ALL
  USING (business_id = public.current_business_id() AND public.is_business_active())
  WITH CHECK (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY stock_movements_tenant ON public.stock_movements FOR SELECT
  USING (business_id = public.current_business_id() AND public.is_business_active());

CREATE POLICY audit_logs_tenant ON public.audit_logs FOR SELECT
  USING (public.is_super_admin() OR (business_id = public.current_business_id() AND public.is_business_active()));
`,
  },
  {
    id: 'supabase-functions',
    path: 'supabase/03_rpc_functions.sql',
    title: 'Transactional Accounting RPC Functions',
    category: 'sql',
    language: 'sql',
    content: `-- HUBAAL SALES — Atomic Financial & Inventory RPC Functions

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
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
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

  INSERT INTO public.categories (business_id, name) VALUES (v_business_id, 'General');
  PERFORM public.seed_somali_payment_methods(v_business_id);

  INSERT INTO public.audit_logs (business_id, actor_id, actor_username, action, entity_type, entity_id, details)
  VALUES (v_business_id, v_uid, v_username, 'SIGNUP_BUSINESS', 'business', v_business_id::TEXT,
    jsonb_build_object('businessName', TRIM(p_business_name), 'ownerName', TRIM(p_owner_name), 'email', v_email, 'phone', v_phone));

  RETURN v_business_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_super_admin(
  p_username TEXT,
  p_full_name TEXT
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_username TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'super_admin') THEN
    RAISE EXCEPTION 'Super Admin already exists';
  END IF;

  v_username := LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_username, '')), '[^a-z0-9_.-]', '', 'g'));
  IF LENGTH(v_username) < 3 THEN RAISE EXCEPTION 'Username must be at least 3 characters'; END IF;

  INSERT INTO public.profiles (id, business_id, username, full_name, role, is_active)
  VALUES (v_uid, NULL, v_username, COALESCE(NULLIF(TRIM(p_full_name), ''), 'Super Admin'), 'super_admin', true);

  RETURN v_uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_business(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_super_admin(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_purchase(TEXT, DATE, TEXT, TEXT, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_sale(DATE, TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.seed_somali_payment_methods(UUID) TO authenticated;
`,
  },
  {
    id: 'supabase-sales-history-controls',
    path: 'supabase/05_sales_history_controls.sql',
    title: 'Sale History Edit and Void Functions',
    category: 'sql',
    language: 'sql',
    content: SALES_HISTORY_CONTROLS_SQL,
  },
  {
    id: 'supabase-purchase-expense-controls',
    path: 'supabase/06_purchase_expense_controls.sql',
    title: 'Purchase and Expense Edit/Void Functions',
    category: 'sql',
    language: 'sql',
    content: PURCHASE_EXPENSE_CONTROLS_SQL,
  },
  {
    id: 'flutter-main',
    path: 'flutter_app/lib/main.dart',
    title: 'Flutter App Entry (Pre-wired Supabase)',
    category: 'flutter',
    language: 'dart',
    content: `import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'core/theme/app_theme.dart';
import 'presentation/providers/app_providers.dart';
import 'presentation/screens/admin_console_screen.dart';
import 'presentation/screens/business_shell_screen.dart';
import 'presentation/screens/login_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  const supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://cxxzqdwoeiuasmbvqlsx.supabase.co',
  );
  const supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: 'sb_publishable_cB1d23tsdx7hPHdi3d_yrg_C1vF0OMO',
  );

  await Supabase.initialize(
    url: supabaseUrl,
    anonKey: supabaseAnonKey,
  );

  runApp(const ProviderScope(child: HubaalSalesApp()));
}

class HubaalSalesApp extends ConsumerWidget {
  const HubaalSalesApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(settingsProvider);
    final profile = ref.watch(currentProfileProvider);

    return MaterialApp(
      title: 'HUBAAL SALES',
      debugShowCheckedModeBanner: false,
      themeMode: settings.themeMode,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      locale: Locale(settings.languageCode),
      supportedLocales: const [Locale('en'), Locale('so')],
      home: profile == null
          ? const LoginScreen()
          : profile.isSuperAdmin
              ? const AdminConsoleScreen()
              : const BusinessShellScreen(),
    );
  }
}
`,
  },
  {
    id: 'deployment-guide',
    path: 'DEPLOYMENT_GUIDE.md',
    title: 'Supabase, Somali Payments, Android APK & iOS Build Guide',
    category: 'docs',
    language: 'markdown',
    content: `# HUBAAL SALES — Deployment & Mobile Build Guide

## 1. Supabase Live Database Setup
Your project is configured for:
- **URL**: \`https://cxxzqdwoeiuasmbvqlsx.supabase.co\`

Run **\`supabase/all_in_one_setup.sql\`** once in your Supabase SQL Editor:
1. Open https://supabase.com/dashboard/project/cxxzqdwoeiuasmbvqlsx/sql/new
2. Paste \`supabase/all_in_one_setup.sql\` and click **Run**.
3. In **Authentication -> Providers -> Email**, turn **Confirm email** OFF if you want instant login right after business self-signup with internal \`@hubaal.local\` usernames.

## 2. Included Somali Payment Companies
Every business starts with Somalia payment methods (\`Kaash (Cash)\`, \`EVC Plus (Hormuud)\`, \`ZAAD (Telesom)\`, \`SAHAL (Golis)\`, \`eDahab (Somtel)\`, \`JeeB (Somnet)\`, \`Premier Wallet\`, \`Salaam Somali Bank\`, \`IBS Bank\`, \`Dayn (Credit)\`) and users can add or remove custom payment companies directly in Sales & Purchases.

## 3. Flutter APK / iOS Build
\`\`\`bash
cd flutter_app
flutter pub get
flutter build apk --release
\`\`\`
Output artifact: \`build/app/outputs/flutter-apk/app-release.apk\`
`,
  },
];
