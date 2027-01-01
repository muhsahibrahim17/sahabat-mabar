import {
  X,
  Download,
  Monitor,
  Smartphone,
  MoreVertical,
  Share,
  PlusSquare,
  CheckCircle2,
} from 'lucide-react';

interface InstallGuideModalProps {
  canPrompt: boolean;
  isIos: boolean;
  onClose: () => void;
  onPromptInstall: () => void;
}

export function InstallGuideModal({
  canPrompt,
  isIos,
  onClose,
  onPromptInstall,
}: InstallGuideModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-700 bg-[#131a26] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Ikon SaHaBat Mabar"
              className="h-11 w-11 rounded-xl border border-slate-700 bg-[#0b0f17] object-cover"
            />
            <div>
              <h3 className="text-sm font-extrabold text-white">
                Install SaHaBat Mabar
              </h3>
              <p className="text-[11px] text-slate-400">
                Buka lebih cepat layaknya aplikasi asli
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan install"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {canPrompt && (
            <button
              type="button"
              onClick={onPromptInstall}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-400"
            >
              <Download className="h-4 w-4" />
              Install Sekarang di Perangkat Ini
            </button>
          )}

          <div className="rounded-2xl border border-slate-800 bg-[#0b0f17]/80 p-3.5">
            <p className="flex items-center gap-2 text-xs font-extrabold text-white">
              <Monitor className="h-4 w-4 text-orange-400" />
              Google Chrome (Laptop / PC)
            </p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-300">
              <li>
                Klik ikon <strong className="text-white">Install</strong> (layar
                dengan panah bawah) di sisi kanan address bar Chrome.
              </li>
              <li>
                Jika tidak terlihat, klik menu{' '}
                <MoreVertical className="inline h-3.5 w-3.5 text-slate-300" />{' '}
                pojok kanan atas &rarr; <strong className="text-white">Cast, save, and share</strong>{' '}
                &rarr; <strong className="text-white">Install SaHaBat Mabar</strong>.
              </li>
              <li>Klik tombol <strong className="text-white">Install</strong>.</li>
            </ol>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0b0f17]/80 p-3.5">
            <p className="flex items-center gap-2 text-xs font-extrabold text-white">
              <Smartphone className="h-4 w-4 text-emerald-400" />
              Chrome Android
            </p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-300">
              <li>
                Ketuk ikon{' '}
                <MoreVertical className="inline h-3.5 w-3.5 text-slate-300" />{' '}
                pojok kanan atas Chrome.
              </li>
              <li>
                Pilih <strong className="text-white">Add to Home screen</strong>{' '}
                atau <strong className="text-white">Install app</strong>.
              </li>
              <li>Konfirmasi, lalu ikon SaHaBat Mabar muncul di layar utama.</li>
            </ol>
          </div>

          <div
            className={`rounded-2xl border p-3.5 ${
              isIos
                ? 'border-orange-500/40 bg-orange-500/10'
                : 'border-slate-800 bg-[#0b0f17]/80'
            }`}
          >
            <p className="flex items-center gap-2 text-xs font-extrabold text-white">
              <Share className="h-4 w-4 text-sky-400" />
              iPhone / iPad (Safari)
            </p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-300">
              <li>
                Buka link ini di Safari, lalu ketuk tombol{' '}
                <strong className="text-white">Share</strong>.
              </li>
              <li>
                Gulir ke bawah dan pilih{' '}
                <PlusSquare className="inline h-3.5 w-3.5 text-slate-300" />{' '}
                <strong className="text-white">Add to Home Screen</strong>.
              </li>
              <li>Ketuk <strong className="text-white">Add</strong>.</li>
            </ol>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Tampilan penuh tanpa address bar, hemat kuota, dan tetap sinkron
              dengan jadwal mabar terbaru.
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-white transition hover:bg-slate-700"
        >
          Tutup
        </button>
      </div>
    </div>
  );
}