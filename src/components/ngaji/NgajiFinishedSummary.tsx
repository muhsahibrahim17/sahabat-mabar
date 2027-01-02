import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Flag,
  Users,
} from 'lucide-react';
import type { NgajiAyahAnnotation } from '../../lib/ngajiAyahNotes';
import { getNgajiSessionModeMeta } from '../../lib/ngajiSessionModes';
import type { NgajiSessionType } from '../../types/mabar';

export interface NgajiFinishedSummaryProps {
  title: string;
  sessionType?: NgajiSessionType;
  roomCode: string;
  lastPage: number;
  bookmarkLabel: string;
  round: number;
  participantCount: number;
  annotations: NgajiAyahAnnotation[];
  isAdmin?: boolean;
  onBackToDashboard?: () => void;
}

export function NgajiFinishedSummary({
  title,
  sessionType,
  roomCode,
  lastPage,
  bookmarkLabel,
  round,
  participantCount,
  annotations,
  isAdmin = false,
  onBackToDashboard,
}: NgajiFinishedSummaryProps) {
  const modeMeta = getNgajiSessionModeMeta(sessionType);
  const redNotes = annotations.filter((a) => a.color === 'red');
  const greenNotes = annotations.filter((a) => a.color === 'green');

  return (
    <section className="rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-[#0f1d1b] via-[#10181d] to-[#11151d] p-5 shadow-xl sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-emerald-300">
            <Flag className="h-3.5 w-3.5" />
            <span>Sesi Selesai &bull; Tunggu Sesi Selanjutnya</span>
          </span>
          <h2 className="text-xl font-black text-white sm:text-2xl">{title}</h2>
          <p className="text-xs text-slate-300">
            {modeMeta.label} &bull; Room{' '}
            <span className="font-mono font-bold text-emerald-300">{roomCode}</span>
            . Seluruh mikrofon jamaah otomatis terkunci. Barakallahu fiikum atas
            kehadirannya.
          </p>
        </div>

        {onBackToDashboard && (
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b1014] px-4 py-2 text-xs font-bold text-slate-100 hover:border-emerald-400 hover:text-emerald-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Dashboard</span>
          </button>
        )}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#0b1014]/90 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
            <span>Halaman Terakhir</span>
          </div>
          <p className="mt-1 text-lg font-black text-white">Hal. {lastPage} / 604</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0b1014]/90 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <Users className="h-3.5 w-3.5 text-sky-400" />
            <span>Jamaah &bull; Putaran</span>
          </div>
          <p className="mt-1 text-lg font-black text-white">
            {participantCount} hadir <span className="text-xs text-slate-400">(#{round})</span>
          </p>
        </div>

        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-200">
            <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
            <span>Koreksi (Merah)</span>
          </div>
          <p className="mt-1 text-lg font-black text-rose-200">{redNotes.length} ayat</p>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>Bagus (Hijau)</span>
          </div>
          <p className="mt-1 text-lg font-black text-emerald-200">
            {greenNotes.length} ayat
          </p>
        </div>
      </div>

      {bookmarkLabel && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <Bookmark className="h-4 w-4 shrink-0 text-amber-300" />
          <span>
            <strong>Bookmark terakhir:</strong> {bookmarkLabel}
          </span>
        </div>
      )}

      {annotations.length > 0 && (
        <div className="mt-4 space-y-2">
          <h3 className="text-xs font-black uppercase tracking-wide text-slate-300">
            Rekap Tanda Tajwid &amp; Tahsin ({annotations.length} ayat)
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {annotations.slice(0, 20).map((ann) => {
              const isRed = ann.color === 'red';
              return (
                <div
                  key={ann.id}
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    isRed
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-100'
                      : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-extrabold">
                      QS. {ann.surahName || ann.surahNumber}:{ann.ayahNumber}
                    </span>
                    <span className="font-mono text-[10px] opacity-80">
                      Hal. {ann.pageNumber}
                    </span>
                  </div>
                  {ann.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {ann.tags.map((t) => (
                        <span
                          key={t}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            isRed
                              ? 'bg-rose-500/25 text-rose-100'
                              : 'bg-emerald-500/25 text-emerald-100'
                          }`}
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                  {ann.note && (
                    <p className="mt-1 text-[11px] leading-relaxed opacity-95">
                      {ann.note}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {annotations.length > 20 && (
            <p className="text-[11px] text-slate-400">
              Menampilkan 20 dari {annotations.length} tanda ayat.
            </p>
          )}
        </div>
      )}

      {isAdmin && (
        <p className="mt-4 rounded-xl border border-slate-800 bg-[#0b1014]/80 px-3.5 py-2 text-[11px] text-slate-400">
          Untuk membuka sesi berikutnya, ubah status kembali di{' '}
          <strong className="text-slate-200">Panel Admin &rarr; Halaqah Mengaji</strong>.
        </p>
      )}
    </section>
  );
}