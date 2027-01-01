import { useState } from 'react';
import {
  Clock,
  Copy,
  Check,
  Play,
  Timer,
  Trophy,
  Users,
  Radio,
  Flag,
  ShieldCheck,
  Zap,
  Calendar,
} from 'lucide-react';
import { GameArtwork } from '../dashboard/GameArtwork';
import { TEN_MINUTES_SECONDS, getCheckinPhase, type LobbyCountdownResult } from '../../hooks/useLobbyCountdown';
import type { MabarSession } from '../../types/mabar';

interface LobbyTimerCardProps {
  session: MabarSession;
  countdown: LobbyCountdownResult;
  approvedCount: number;
  checkedInCount: number;
  botCount: number;
  lateNoShowCount?: number;
  isAdmin: boolean;
  onAdminStartTimer: () => void;
  onAdminStartMatch: () => void;
}

const RING_RADIUS = 58;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function LobbyTimerCard({
  session,
  countdown,
  approvedCount,
  checkedInCount,
  botCount,
  lateNoShowCount = 0,
  isAdmin,
  onAdminStartTimer,
  onAdminStartMatch,
}: LobbyTimerCardProps) {
  const [copiedCode, setCopiedCode] = useState(false);

  const checkinPhase = getCheckinPhase(session.status, countdown);
  const isCheckinWaiting =
    session.status === 'checkin_10m' && !countdown.isExpired;
  const isCheckinClosed =
    checkinPhase === 'checkin_closed' || checkinPhase === 'final_countdown';
  const isAutoPlayLive = checkinPhase === 'live';
  const isFinished = checkinPhase === 'finished';

  const progressRatio = isCheckinWaiting
    ? Math.max(0, Math.min(1, countdown.totalSeconds / TEN_MINUTES_SECONDS))
    : isAutoPlayLive
      ? 1
      : 0.2;

  const dashOffset = RING_CIRCUMFERENCE * (1 - progressRatio);

  const ringColor = isAutoPlayLive
    ? '#10b981'
    : checkinPhase === 'final_countdown'
      ? '#f43f5e'
      : checkinPhase === 'checkin_closed'
        ? '#fbbf24'
        : '#f97316';

  const scoreA = session.scoreA ?? 0;
  const scoreB = session.scoreB ?? 0;
  const winnerText =
    scoreA > scoreB
      ? `${session.teamAName} Menang!`
      : scoreB > scoreA
        ? `${session.teamBName} Menang!`
        : 'Pertandingan Berakhir Seri!';

  const handleCopyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(session.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Abaikan jika clipboard tidak tersedia
    }
  };

  return (
    <section className="relative overflow-hidden rounded-3xl border border-slate-800 bg-[#131a26] shadow-2xl">
      {/* Latar artistik cabang game */}
      <div className="pointer-events-none absolute inset-0 opacity-20">
        <GameArtwork gameId={session.gameId} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-br from-[#0b0f17] via-[#0b0f17]/85 to-[#131a26]" />
      </div>

      <div className="relative grid gap-6 p-5 sm:p-6 lg:grid-cols-12 lg:items-center">
        {/* Kiri: Info Sesi & Papan Skor */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            {isAutoPlayLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/20 px-3 py-1 text-[11px] font-black text-rose-200">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                LIVE &bull; AUTO-PLAY AKTIF
              </span>
            ) : isCheckinWaiting ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-1 text-[11px] font-black text-amber-200">
                <Timer className="h-3.5 w-3.5 animate-pulse" />
                {checkinPhase === 'final_countdown' ? 'CHECK-IN DITUTUP • HITUNG MUNDUR FINAL' : isCheckinClosed ? 'CHECK-IN DITUTUP • SKUAD 7 VS 7 DIKUNCI' : 'CHECK-IN BUKA • TUTUP DI SISA 04:00'}
              </span>
            ) : isFinished ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/20 px-3 py-1 text-[11px] font-black text-sky-200">
                <Flag className="h-3.5 w-3.5" />
                PERTANDINGAN SELESAI
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-black text-emerald-200">
                <Clock className="h-3.5 w-3.5" />
                TIKET ACC &bull; MENUNGGU TIMER 10 MENIT
              </span>
            )}

            <button
              type="button"
              onClick={handleCopyRoomCode}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-[#0b0f17]/90 px-3 py-1 font-mono text-[11px] font-bold text-orange-300 transition hover:border-orange-400"
            >
              <span>ROOM {session.roomCode}</span>
              {copiedCode ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3 text-slate-400" />
              )}
            </button>
          </div>

          <div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
              {session.title}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-orange-400" />
                {session.scheduledLabel}
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <Users className="h-3.5 w-3.5" />
                {approvedCount}/{session.maxSlots} ACC &bull; {checkedInCount} Siap Main
                {lateNoShowCount > 0 ? (
                  <>
                    {' '}
                    &bull;{' '}
                    <span className="text-amber-300">{lateNoShowCount} Telat</span>
                  </>
                ) : null}{' '}
                &bull; <strong className="text-sky-300">{botCount} Bot AI</strong>
              </span>
            </p>
          </div>

          {/* Papan Skor Mini */}
          <div className="grid grid-cols-3 items-center gap-2 rounded-2xl border border-slate-700/70 bg-[#0b0f17]/85 px-4 py-3 text-center">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-bold text-orange-300">
                {session.teamAName}
              </p>
              <p className="font-mono text-2xl font-black text-white sm:text-3xl">
                {scoreA}
              </p>
            </div>
            <div className="space-y-0.5">
              <span className="inline-block rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-black tracking-widest text-slate-300">
                VS
              </span>
              {isFinished && (
                <p className="text-[10px] font-bold text-emerald-300">
                  {winnerText}
                </p>
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-bold text-sky-300">
                {session.teamBName}
              </p>
              <p className="font-mono text-2xl font-black text-white sm:text-3xl">
                {scoreB}
              </p>
            </div>
          </div>

          {session.refereeNote && (
            <div className="flex items-start gap-2 rounded-xl border border-slate-700/70 bg-[#0b0f17]/75 px-3.5 py-2.5 text-xs text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p>
                <strong className="text-amber-200">Catatan Wasit:</strong>{' '}
                {session.refereeNote}
              </p>
            </div>
          )}

          {/* Tombol cepat khusus Admin yang sedang memantau Lobi */}
          {isAdmin && !isFinished && (
            <div className="flex flex-wrap gap-2 pt-1">
              {!isCheckinWaiting && !isAutoPlayLive && (
                <button
                  type="button"
                  onClick={onAdminStartTimer}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-black text-slate-950 transition hover:bg-amber-400"
                >
                  <Timer className="h-4 w-4" />
                  <span>Mulai Timer 10 Menit (Admin)</span>
                </button>
              )}
              {!isAutoPlayLive && (
                <button
                  type="button"
                  onClick={onAdminStartMatch}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-slate-950 transition hover:bg-emerald-400"
                >
                  <Zap className="h-4 w-4" />
                  <span>Langsung Auto-Play Live (Admin)</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Kanan: Lingkaran Timer 10 Menit */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800/90 bg-[#0b0f17]/85 p-5 text-center lg:col-span-5">
          <div className="relative flex h-40 w-40 items-center justify-center">
            <svg
              viewBox="0 0 140 140"
              className="h-full w-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="70"
                cy="70"
                r={RING_RADIUS}
                fill="none"
                stroke="#1e293b"
                strokeWidth="10"
              />
              <circle
                cx="70"
                cy="70"
                r={RING_RADIUS}
                fill="none"
                stroke={ringColor}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500 ease-out"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center">
              {isAutoPlayLive ? (
                <>
                  <Play className="h-7 w-7 fill-emerald-400 text-emerald-400" />
                  <span className="mt-1 text-xs font-black tracking-wider text-emerald-300">
                    AUTO-PLAY
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    Sedang Live
                  </span>
                </>
              ) : isFinished ? (
                <>
                  <Trophy className="h-8 w-8 text-amber-400" />
                  <span className="mt-1 text-xs font-black tracking-wider text-white">
                    SELESAI
                  </span>
                </>
              ) : (
                <>
                  <span
                    className={`font-mono text-2xl font-black tracking-tight sm:text-3xl ${
                      isCheckinWaiting && countdown.totalSeconds <= 30
                        ? 'animate-pulse text-rose-400'
                        : isCheckinWaiting && countdown.totalSeconds <= 120
                          ? 'text-amber-300'
                          : 'text-white'
                    }`}
                  >
                    {countdown.hasTarget ? countdown.formatted : '10:00'}
                  </span>
                  <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {isCheckinWaiting ? 'Menuju Kick-off' : 'Estimasi Jadwal'}
                  </span>
                </>
              )}
            </div>
          </div>

          <p className="mt-3 max-w-xs text-xs leading-relaxed text-slate-300">
            {isAutoPlayLive ? (
              <>
                Waktu tunggu berakhir! Pertandingan langsung berjalan dan{' '}
                <strong className="text-sky-300">{botCount} slot kosong</strong>{' '}
                telah diisi otomatis oleh Bot AI.
              </>
            ) : isCheckinWaiting ? (
              <>
                Segera tekan <strong className="text-orange-300">Check-In Siap Main</strong>{' '}
                &amp; pilih posisi sebelum timer menyentuh{' '}
                <strong className="font-mono text-white">00:00</strong>.
              </>
            ) : isFinished ? (
              'Terima kasih sudah bermain fair play bersama SaHaBat Mabar!'
            ) : (
              'Pembayaranmu sudah di-ACC! Atur tim pilihanmu sambil menunggu Admin membuka Timer 10 Menit.'
            )}
          </p>
        </div>
      </div>
    </section>
  );
}