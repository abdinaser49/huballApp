import { createClient } from '@supabase/supabase-js';

export const SUPABASE_PROJECT_REF = 'cxxzqdwoeiuasmbvqlsx';
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://cxxzqdwoeiuasmbvqlsx.supabase.co';
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_cB1d23tsdx7hPHdi3d_yrg_C1vF0OMO';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export interface BackendState {
  mode: 'supabase' | 'local';
  connected: boolean;
  schemaReady: boolean;
  checked: boolean;
  projectUrl: string;
  projectRef: string;
  detail?: string;
}

let cachedState: BackendState = {
  mode: 'local',
  connected: false,
  schemaReady: false,
  checked: false,
  projectUrl: SUPABASE_URL,
  projectRef: SUPABASE_PROJECT_REF,
};

const listeners = new Set<(state: BackendState) => void>();

export function getBackendState(): BackendState {
  return cachedState;
}

export function subscribeBackendState(listener: (state: BackendState) => void): () => void {
  listeners.add(listener);
  listener(cachedState);
  return () => {
    listeners.delete(listener);
  };
}

function notify(next: BackendState) {
  cachedState = next;
  listeners.forEach((fn) => fn(next));
}

export async function checkSupabaseStatus(force = false): Promise<BackendState> {
  if (cachedState.checked && !force) {
    return cachedState;
  }

  try {
    // Check businesses + payment_methods existence via PostgREST
    const { error } = await supabase.from('businesses').select('id').limit(1);
    if (!error) {
      // Also verify payment_methods table exists
      const { error: pmErr } = await supabase.from('payment_methods').select('id').limit(1);
      if (!pmErr) {
        const next: BackendState = {
          mode: 'supabase',
          connected: true,
          schemaReady: true,
          checked: true,
          projectUrl: SUPABASE_URL,
          projectRef: SUPABASE_PROJECT_REF,
        };
        notify(next);
        return next;
      }
      const next: BackendState = {
        mode: 'local',
        connected: true,
        schemaReady: false,
        checked: true,
        projectUrl: SUPABASE_URL,
        projectRef: SUPABASE_PROJECT_REF,
        detail: pmErr.code || pmErr.message,
      };
      notify(next);
      return next;
    }

    const isMissingTable =
      error.code === 'PGRST205' ||
      error.code === '42P01' ||
      error.message.toLowerCase().includes('schema cache');

    const next: BackendState = {
      mode: 'local',
      connected: isMissingTable,
      schemaReady: false,
      checked: true,
      projectUrl: SUPABASE_URL,
      projectRef: SUPABASE_PROJECT_REF,
      detail: error.code || error.message,
    };
    notify(next);
    return next;
  } catch (err: unknown) {
    const next: BackendState = {
      mode: 'local',
      connected: false,
      schemaReady: false,
      checked: true,
      projectUrl: SUPABASE_URL,
      projectRef: SUPABASE_PROJECT_REF,
      detail: err instanceof Error ? err.message : 'Network error',
    };
    notify(next);
    return next;
  }
}
