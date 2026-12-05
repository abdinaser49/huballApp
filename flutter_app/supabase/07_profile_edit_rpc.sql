-- Self-service profile edit RPC for authenticated users (name, phone, optional business name for business_admin).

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

NOTIFY pgrst, 'reload schema';
