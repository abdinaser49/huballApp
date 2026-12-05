import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await callerClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role, is_active')
      .eq('id', user.id)
      .single();

    if (!callerProfile || callerProfile.role !== 'super_admin' || !callerProfile.is_active) {
      return new Response(JSON.stringify({ error: 'Forbidden: Super Admin only' }), { status: 403 });
    }

    const body = await req.json();
    const action = body.action;

    if (action === 'create_business') {
      const username = String(body.username || '').trim().toLowerCase();
      const email = username.includes('@') ? username : `${username}@hubaal.local`;

      const { data: biz, error: bizErr } = await adminClient
        .from('businesses')
        .insert({
          name: body.name,
          owner_name: body.owner_name,
          phone: body.phone || '',
          email: body.email || '',
          address: body.address || '',
          status: 'active',
        })
        .select()
        .single();
      if (bizErr) throw bizErr;

      const { data: authUser, error: authErr } = await adminClient.auth.admin.createUser({
        email,
        password: body.password,
        email_confirm: true,
      });
      if (authErr) throw authErr;

      const { error: profErr } = await adminClient.from('profiles').insert({
        id: authUser.user.id,
        business_id: biz.id,
        username,
        full_name: body.owner_name,
        role: 'business_admin',
        is_active: true,
      });
      if (profErr) throw profErr;

      return new Response(JSON.stringify({ business_id: biz.id, username }), { status: 201 });
    }

    if (action === 'set_status') {
      const { error } = await adminClient
        .from('businesses')
        .update({ status: body.status })
        .eq('id', body.business_id);
      if (error) throw error;
      return new Response(JSON.stringify({ status: body.status }), { status: 200 });
    }

    if (action === 'reset_password') {
      const { data: profile } = await adminClient
        .from('profiles')
        .select('id')
        .eq('business_id', body.business_id)
        .eq('role', 'business_admin')
        .single();
      if (!profile) {
        return new Response(JSON.stringify({ error: 'Profile not found' }), { status: 404 });
      }
      const { error } = await adminClient.auth.admin.updateUserById(profile.id, {
        password: body.new_password,
      });
      if (error) throw error;
      return new Response(JSON.stringify({ reset: true }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), { status: 400 });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});
