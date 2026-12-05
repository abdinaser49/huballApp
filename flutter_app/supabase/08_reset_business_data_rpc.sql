-- Reset all transactional and catalog data for the authenticated business_admin's business.
-- Keeps the business account, user profiles, and payment methods intact.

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
