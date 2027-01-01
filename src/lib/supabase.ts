import { createClient } from '@supabase/supabase-js';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

export type UserProfileRole = 'player' | 'admin';

const rawUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const rawAnonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

const hasValidUrl = /^https?:\/\/.+/i.test(rawUrl) && !rawUrl.includes('xxxx');
const hasValidKey = rawAnonKey.length > 20 && rawAnonKey !== 'xxxx';

export const isSupabaseConfigured = hasValidUrl && hasValidKey;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'sahabat-mabar-sb-auth',
      },
    })
  : null;

export async function getCurrentSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session ?? null;
}

export async function fetchMyProfileRole(userId: string): Promise<UserProfileRole | null> {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  return data.role === 'admin' ? 'admin' : 'player';
}

export async function ensureAnonymousSession(): Promise<Session | null> {
  if (!supabase) return null;
  const existing = await getCurrentSession();
  if (existing) return existing;

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) {
    console.warn('[supabase] Anonymous sign-in belum aktif:', error.message);
    return null;
  }
  return data.session ?? null;
}
