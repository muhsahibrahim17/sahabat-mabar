import { useState } from 'react';
import { Download, X } from 'lucide-react';

const DISMISS_KEY = 'sahabat_mabar_install_banner_dismissed';

interface InstallAppBannerProps {
  visible: boolean;
  onInstall: () => void;
}

export function InstallAppBanner({ visible, onInstall }: InstallAppBannerProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (!visible || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }
  };

  return (
    <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 z-40 mx-auto max-w-md rounded-2xl border border-orange-500/40 bg-[#131a26]/95 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <img
          src="/pwa-192x192.png"
          alt="SaHaBat Mabar"
          className="h-11 w-11 shrink-0 rounded-xl border border-slate-700 bg-[#0b0f17] object-cover"
        />

        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-extrabold text-white">
            Install SaHaBat Mabar
          </p>
          <p className="text-[11px] text-slate-400">
            Akses cepat layar penuh dari HP &amp; laptop.
          </p>
        </div>

        <button
          type="button"
          onClick={onInstall}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-orange-500 px-3 py-2 text-[11px] font-extrabold text-white transition hover:bg-orange-400"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Install</span>
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Sembunyikan banner install"
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}