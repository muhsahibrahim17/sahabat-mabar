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
  Sparkles,
} from 'lucide-react';
import {
  DEMO_ADMIN_EMAIL,
  DEMO_ADMIN_PASSWORD,
  loadAdminAuth,
  loginAdminDemo,
} from '../lib/mabarStore';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const [logoFailed, setLogoFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (loadAdminAuth()) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = loginAdminDemo(email, password);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Gagal masuk.');
      return;
    }
    setErrorMsg('');
    navigate('/admin', { replace: true });
  };

  const handleFillDemo = () => {
    setEmail(DEMO_ADMIN_EMAIL);
    setPassword(DEMO_ADMIN_PASSWORD);
    setErrorMsg('');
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
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@sahabatmabar.id"
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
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
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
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
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white shadow-lg shadow-orange-500/20 transition hover:bg-orange-400"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Masuk ke Panel Admin</span>
            </button>
          </form>

          <div className="mt-5 rounded-2xl border border-dashed border-slate-700 bg-[#0b0f17]/70 p-3.5">
            <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <div className="space-y-1">
                <p className="font-bold text-slate-200">
                  Mode Preview Lokal (sebelum Supabase Auth)
                </p>
                <p className="font-mono text-[11px] text-orange-300">
                  {DEMO_ADMIN_EMAIL} &bull; {DEMO_ADMIN_PASSWORD}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleFillDemo}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 py-1.5 text-[11px] font-bold text-slate-200 transition hover:border-orange-400/60 hover:text-orange-300"
            >
              <Sparkles className="h-3.5 w-3.5 text-orange-400" />
              <span>Isi Otomatis Akun Preview</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}