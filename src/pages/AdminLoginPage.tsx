import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Mail,
  Lock,
  ArrowLeft,
  Eye,
  EyeOff,
  AlertCircle,
  Info,
  Loader2,
  LogOut,
} from 'lucide-react';
import { signInAdmin, signOutAdmin, useAdminAuth } from '../lib/adminAuth';
import { isSupabaseConfigured } from '../lib/supabase';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { status, email: activeEmail, isAnonymous } = useAdminAuth();
  const [logoFailed, setLogoFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (status === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  if (status === 'loading' && !submitting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f17] p-4 text-slate-200">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#131a26] px-5 py-4 text-sm font-semibold">
          <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
          <span>Memeriksa sesi admin...</span>
        </div>
      </div>
    );
  }

  const submitLogin = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await signInAdmin(email, password);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Gagal masuk.');
        return;
      }
      navigate('/admin', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitLogin();
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0b0f17] p-4 text-slate-100">
      <div className="pointer-events-none absolute left-1/2 top-0 h-80 w-[540px] -translate-x-1/2 rounded-full bg-orange-500/10 blur-3xl" />

      <div className="relative w-full max-w-md space-y-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-orange-400"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Dashboard</span>
        </Link>

        <div className="rounded-3xl border border-slate-800 bg-[#131a26]/95 p-6 shadow-2xl sm:p-7">
          <div className="flex flex-col items-center text-center">
            {!logoFailed ? (
              <img
                src="/logo.png"
                alt="Logo SaHaBat Mabar"
                onError={() => setLogoFailed(true)}
                className="h-14 w-14 rounded-2xl bg-slate-900 object-contain ring-1 ring-slate-700"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-lg font-black text-white shadow-lg shadow-orange-500/20">
                SM
              </div>
            )}

            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-bold text-amber-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Portal Wasit &amp; Operator
            </span>

            <h1 className="mt-3 text-2xl font-black tracking-tight text-white">
              Panel Admin <span className="text-orange-400">SaHaBat Mabar</span>
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Kelola jadwal 10 cabang, timer 10 menit, dan ACC QRIS GoPay.
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="mt-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-[11px] leading-relaxed text-amber-100">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="space-y-1">
                  <p className="font-bold text-amber-200">
                    Supabase Auth Belum Dikonfigurasi
                  </p>
                  <p className="text-amber-100/85">
                    Login demo lokal sudah dicabut demi keamanan. Salin{' '}
                    <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-amber-200">
                      .env.example
                    </code>{' '}
                    menjadi{' '}
                    <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-amber-200">
                      .env
                    </code>
                    , isi{' '}
                    <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-amber-200">
                      VITE_SUPABASE_URL
                    </code>{' '}
                    &amp;{' '}
                    <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-amber-200">
                      VITE_SUPABASE_ANON_KEY
                    </code>
                    , jalankan migrasi SQL, lalu restart{' '}
                    <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-amber-200">
                      npm run dev
                    </code>
                    .
                  </p>
                </div>
              </div>
            </div>
          )}

          {isSupabaseConfigured && status === 'forbidden' && !isAnonymous && activeEmail && (
            <div className="mt-5 flex items-center justify-between gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-[11px] text-rose-200">
              <span className="truncate">
                Sesi aktif <span className="font-mono">{activeEmail}</span> bukan admin.
              </span>
              <button
                type="button"
                onClick={() => {
                  void signOutAdmin();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-400/40 px-2 py-1 font-bold text-rose-100 transition hover:bg-rose-500/20"
              >
                <LogOut className="h-3 w-3" />
                <span>Keluar</span>
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {errorMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="admin-email"
                className="mb-1.5 block text-xs font-semibold text-slate-300"
              >
                Email Admin
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={!isSupabaseConfigured || submitting}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@domain.com"
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="mb-1.5 block text-xs font-semibold text-slate-300"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  disabled={!isSupabaseConfigured || submitting}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Tampilkan atau sembunyikan password"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={!isSupabaseConfigured || submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white shadow-lg shadow-orange-500/20 transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Masuk ke Panel Admin</span>
                </>
              )}
            </button>
          </form>

          {isSupabaseConfigured && (
            <div className="mt-5 rounded-2xl border border-dashed border-slate-700 bg-[#0b0f17]/70 p-3.5 text-[11px] leading-relaxed text-slate-400">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-400" />
                <p>
                  Login diverifikasi melalui Supabase Auth dan wajib memiliki{' '}
                  <code className="font-mono text-orange-300">role = &apos;admin&apos;</code>{' '}
                  di tabel <code className="font-mono text-slate-200">public.profiles</code>.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}