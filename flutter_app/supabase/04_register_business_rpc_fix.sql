-- Update existing projects to the five-argument signup RPC expected by the app.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '';

CREATE OR REPLACE FUNCTION public.register_business(
  p_business_name TEXT,
  p_owner_name TEXT,
  p_phone TEXT DEFAULT '',
  p_username TEXT DEFAULT '',
  p_email TEXT DEFAULT ''
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    jsonb_build_object(
      'businessName', TRIM(p_business_name),
      'ownerName', TRIM(p_owner_name),
      'email', v_email,
      'phone', v_phone
    )
  );

  RETURN v_business_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_business(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
