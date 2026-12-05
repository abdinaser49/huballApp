export const PURCHASE_EXPENSE_CONTROLS_SQL = `-- Edit and void operations for purchases and expenses.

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

NOTIFY pgrst, 'reload schema';
`;
