import { useEffect, useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { AdminAccountSession } from '../types/mabar';
import { isSupabaseConfigured, supabase } from './supabase';

export type AdminAuthStatus =
  | 'unconfigured'
  | 'loading'
  | 'signed_out'
  | 'forbidden'
  | 'admin';

export interface AdminAuthSnapshot {
  status: AdminAuthStatus;
  auth: AdminAccountSession | null;
  email: string | null;
  isAnonymous: boolean;
  error: string | null;
}

const LEGACY_ADMIN_STORAGE_KEY = 'sahabat_mabar_admin_auth_v1';

let snapshot: AdminAuthSnapshot = isSupabaseConfigured
  ? {
      status: 'loading',
      auth: null,
      email: null,
      isAnonymous: false,
      error: null,
    }
  : {
      status: 'unconfigured',
      auth: null,
      email: null,
      isAnonymous: false,
      error: null,
    };

let currentSession: Session | null = null;
let lastVerifiedUserId: string | null = null;
let listenerInitialized = false;
let verifySeq = 0;
let isExplicitSignIn = false;

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function setSnapshot(next: AdminAuthSnapshot) {
  snapshot = next;
  notify();
}

function mapAuthError(message?: string): string {
  const m = (message ?? '').toLowerCase();
  if (m.includes('invalid login credentials')) {
    return 'Email atau password admin tidak sesuai.';
  }
  if (m.includes('email not confirmed')) {
    return 'Email admin belum dikonfirmasi di Supabase Auth.';
  }
  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Terlalu banyak percobaan login. Tunggu sebentar lalu coba lagi.';
  }
  if (m.includes('network') || m.includes('fetch')) {
    return 'Tidak dapat menghubungi server Supabase. Periksa koneksi internet dan VITE_SUPABASE_URL.';
  }
  return message || 'Gagal masuk dengan Supabase Auth.';
}

async function verifyProfile(
  session: Session,
  seq: number,
): Promise<'admin' | 'forbidden' | 'error' | 'stale'> {
  if (!supabase) return 'error';

  const { data, error } = await supabase
    .from('profiles')
    .select('role, display_name')
    .eq('id', session.user.id)
    .maybeSingle();

  if (seq !== verifySeq) return 'stale';

  if (error) {
    lastVerifiedUserId = null;
    setSnapshot({
      status: 'forbidden',
      auth: null,
      email: session.user.email ?? null,
      isAnonymous: Boolean(session.user.is_anonymous),
      error: `Gagal memverifikasi role profil di Supabase: ${error.message}`,
    });
    return 'error';
  }

  if (!data || data.role !== 'admin') {
    lastVerifiedUserId = session.user.id;
    setSnapshot({
      status: 'forbidden',
      auth: null,
      email: session.user.email ?? null,
      isAnonymous: Boolean(session.user.is_anonymous),
      error: null,
    });
    return 'forbidden';
  }

  const rawName = typeof data.display_name === 'string' ? data.display_name.trim() : '';
  lastVerifiedUserId = session.user.id;
  setSnapshot({
    status: 'admin',
    auth: {
      email: session.user.email ?? '',
      name: rawName || 'Admin / Wasit Utama',
      role: 'admin',
      loggedInAt: session.user.last_sign_in_at ?? new Date().toISOString(),
    },
    email: session.user.email ?? null,
    isAnonymous: false,
    error: null,
  });
  return 'admin';
}

function handleSessionUpdate(event: string, session: Session | null) {
  currentSession = session;

  if (!session) {
    verifySeq += 1;
    lastVerifiedUserId = null;
    setSnapshot({
      status: 'signed_out',
      auth: null,
      email: null,
      isAnonymous: false,
      error: null,
    });
    return;
  }

  if (event === 'SIGNED_IN' && isExplicitSignIn) {
    return;
  }

  if (
    (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') &&
    lastVerifiedUserId === session.user.id &&
    snapshot.status === 'admin'
  ) {
    return;
  }

  const seq = ++verifySeq;
  if (lastVerifiedUserId !== session.user.id || snapshot.status === 'loading') {
    setSnapshot({
      status: 'loading',
      auth: null,
      email: session.user.email ?? null,
      isAnonymous: Boolean(session.user.is_anonymous),
      error: null,
    });
  }

  // Defer query profil ke luar callback onAuthStateChange untuk mencegah deadlock auth lock
  window.setTimeout(() => {
    void verifyProfile(session, seq);
  }, 0);
}

export function initAdminAuthListener() {
  if (listenerInitialized || typeof window === 'undefined') return;
  listenerInitialized = true;

  try {
    window.localStorage.removeItem(LEGACY_ADMIN_STORAGE_KEY);
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }

  if (!supabase || !isSupabaseConfigured) {
    setSnapshot({
      status: 'unconfigured',
      auth: null,
      email: null,
      isAnonymous: false,
      error: null,
    });
    return;
  }

  const initSeq = verifySeq;
  supabase.auth
    .getSession()
    .then(({ data, error }) => {
      if (verifySeq !== initSeq) return;
      if (error) {
        handleSessionUpdate('INITIAL_SESSION', null);
        return;
      }
      handleSessionUpdate('INITIAL_SESSION', data.session ?? null);
    })
    .catch(() => {
      if (verifySeq !== initSeq) return;
      handleSessionUpdate('INITIAL_SESSION', null);
    });

  supabase.auth.onAuthStateChange((event, session) => {
    handleSessionUpdate(event, session);
  });
}

export function getAdminAuthSnapshot(): AdminAuthSnapshot {
  return snapshot;
}

export function subscribeAdminAuth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAdminAuth(): AdminAuthSnapshot {
  useEffect(() => {
    initAdminAuthListener();
  }, []);
  return useSyncExternalStore(
    subscribeAdminAuth,
    getAdminAuthSnapshot,
    getAdminAuthSnapshot,
  );
}

export async function retryAdminAuthVerification(): Promise<void> {
  if (!supabase || !currentSession) return;
  const session = currentSession;
  const seq = ++verifySeq;
  setSnapshot({
    status: 'loading',
    auth: null,
    email: session.user.email ?? null,
    isAnonymous: Boolean(session.user.is_anonymous),
    error: null,
  });
  await verifyProfile(session, seq);
}

export async function signInAdmin(
  email: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  initAdminAuthListener();
  if (!supabase || !isSupabaseConfigured) {
    return {
      ok: false,
      error:
        'Supabase belum dikonfigurasi. Salin .env.example menjadi .env, isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY, lalu restart server dev.',
    };
  }

  const cleanedEmail = email.trim().toLowerCase();
  if (!cleanedEmail || !password) {
    return { ok: false, error: 'Email dan password wajib diisi.' };
  }

  isExplicitSignIn = true;
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanedEmail,
      password,
    });

    if (error || !data.session) {
      return { ok: false, error: mapAuthError(error?.message) };
    }

    currentSession = data.session;
    const seq = ++verifySeq;
    const result = await verifyProfile(data.session, seq);

    if (result === 'admin') {
      return { ok: true };
    }

    if (result === 'stale') {
      return { ok: false, error: 'Sesi berubah saat verifikasi. Silakan coba lagi.' };
    }

    const verifyErr = snapshot.error;
    await supabase.auth.signOut();

    if (result === 'error') {
      return {
        ok: false,
        error:
          verifyErr ??
          'Gagal memverifikasi role admin di Supabase. Pastikan skema SQL 001_initial_schema.sql sudah dijalankan.',
      };
    }

    return {
      ok: false,
      error:
        'Akun ini tidak memiliki peran admin. Pastikan kolom role pada tabel public.profiles bernilai "admin".',
    };
  } catch {
    return {
      ok: false,
      error: 'Terjadi kesalahan saat menghubungi Supabase Auth.',
    };
  } finally {
    isExplicitSignIn = false;
  }
}

export async function signOutAdmin(): Promise<void> {
  verifySeq += 1;
  currentSession = null;
  lastVerifiedUserId = null;

  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Tetap bersihkan state memori lokal
    }
  }

  setSnapshot({
    status: isSupabaseConfigured ? 'signed_out' : 'unconfigured',
    auth: null,
    email: null,
    isAnonymous: false,
    error: null,
  });
}