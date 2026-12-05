export const SALES_HISTORY_CONTROLS_SQL = `-- Safe edit and void operations for confirmed sales.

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
`;
