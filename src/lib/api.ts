import {
  checkSupabaseStatus,
  getBackendState,
  subscribeBackendState,
  supabase,
  type BackendState,
} from './supabaseClient';
import { handleSupabaseApiRequest } from './supabaseBackend';
import type { AuthUser } from '../types';

const TOKEN_STORAGE_KEY = 'hubaal_session_token';
const USER_STORAGE_KEY = 'hubaal_session_user';

let memoryToken: string | null = readStoredToken();

function readStoredToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

export function getCachedAuthUser(): AuthUser | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function setCachedAuthUser(user: AuthUser | null) {
  try {
    if (typeof window === 'undefined') return;
    if (user) {
      window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(USER_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function setAuthToken(token: string | null) {
  memoryToken = token;
  try {
    if (typeof window === 'undefined') return;
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAuthToken(): string | null {
  if (!memoryToken) {
    memoryToken = readStoredToken();
  }
  return memoryToken;
}

export async function restoreSession(): Promise<AuthUser | null> {
  const status = await checkSupabaseStatus();

  if (status.schemaReady) {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setAuthToken(null);
        setCachedAuthUser(null);
        return null;
      }
      setAuthToken(data.session.access_token);
      const res = await handleSupabaseApiRequest<{ user: AuthUser }>('/api/auth/me', {
        method: 'GET',
      });
      setCachedAuthUser(res.user);
      return res.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('not found') || msg.includes('suspended')) {
        return null;
      }
      return getCachedAuthUser();
    }
  }

  const token = getAuthToken();
  const cachedUser = getCachedAuthUser();
  try {
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (res.ok) {
      const data = (await res.json()) as { user: AuthUser };
      setCachedAuthUser(data.user);
      return data.user;
    }
    if (res.status === 401 || res.status === 403) {
      setAuthToken(null);
      setCachedAuthUser(null);
      return null;
    }
    return cachedUser;
  } catch {
    // Keep user logged in during temporary network offline/sleep
    return token ? cachedUser : null;
  }
}

export async function signInWithGoogle(): Promise<void> {
  const status = await checkSupabaseStatus();
  if (!status.schemaReady) {
    throw new Error('Google sign-in requires Supabase Auth to be active.');
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function getPendingGoogleUser(): Promise<{ email: string; fullName: string } | null> {
  try {
    const status = await checkSupabaseStatus();
    if (!status.schemaReady) return null;
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return null;
    const { data: profileRow } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (profileRow) return null;
    const meta = (userData.user.user_metadata ?? {}) as Record<string, unknown>;
    const fullName = String(meta.full_name ?? meta.name ?? '').trim();
    return {
      email: String(userData.user.email ?? '').trim(),
      fullName,
    };
  } catch {
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  setAuthToken(null);
  setCachedAuthUser(null);
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore
  }
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  } catch {
    // ignore
  }
}

export { checkSupabaseStatus, getBackendState, subscribeBackendState, type BackendState };

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const status = await checkSupabaseStatus();

  const isDeliverableEndpoint =
    url.startsWith('/api/admin/deliverables') || url.startsWith('/api/admin/flutter-zip');

  if (status.schemaReady && !isDeliverableEndpoint) {
    return handleSupabaseApiRequest<T>(url, options);
  }

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const activeToken = getAuthToken();
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  const res = await fetch(url, { ...options, credentials: 'include', headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return data as T;
}
