import type { ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Loader2, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  retryAdminAuthVerification,
  signOutAdmin,
  useAdminAuth,
} from '../../lib/adminAuth';

interface AdminAuthGuardProps {
  children: ReactNode;
}

export function AdminAuthGuard({ children }: AdminAuthGuardProps) {
  const { status, email, isAnonymous, error } = useAdminAuth();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f17] p-4 text-slate-200">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#131a26] px-5 py-4 text-sm font-semibold">
          <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
          <span>Memverifikasi sesi admin...</span>
        </div>
      </div>
    );
  }

  if (status === 'unconfigured' || status === 'signed_out') {
    return <Navigate to="/admin/login" replace />;
  }

  if (status === 'forbidden') {
    if (isAnonymous) {
      return <Navigate to="/admin/login" replace />;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f17] p-4 text-slate-100">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-rose-500/30 bg-[#131a26] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-black text-white">Akses Admin Ditolak</h1>
            <p className="text-xs leading-relaxed text-slate-400">
              {error ??
                'Akun ini sudah login, tetapi belum memiliki peran admin pada tabel public.profiles.'}
            </p>
            {email && (
              <p className="font-mono text-[11px] text-orange-300">{email}</p>
            )}
          </div>
          <div className="flex flex-col gap-2 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                void retryAdminAuthVerification();
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-200 transition hover:border-orange-400/60 hover:text-orange-300"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void signOutAdmin();
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-rose-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar Akun</span>
            </button>
          </div>
          <Link
            to="/"
            className="inline-block text-xs font-semibold text-slate-400 transition hover:text-orange-400"
          >
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}