import { Calendar, Users, Lock, Timer, QrCode, Play, ArrowRight } from 'lucide-react';
import type { GameItem, MabarSession, ParticipantTicket } from '../../types/mabar';
import { GameArtwork } from './GameArtwork';
import {
  getCheckinPhase,
  isCheckinClosedPhase,
  useLobbyCountdown,
} from '../../hooks/useLobbyCountdown';

interface UpcomingMatchRowProps {
  session: MabarSession;
  activeTicket: ParticipantTicket | null;
  lockedPreviews: GameItem[];
  onJoinClick: () => void;
  onEnterLobby: () => void;
  onSelectLocked: (game: GameItem) => void;
}

export function UpcomingMatchRow({
  session,
  activeTicket,
  lockedPreviews,
  onJoinClick,
  onEnterLobby,
  onSelectLocked,
}: UpcomingMatchRowProps) {
  const isUnscheduled = session.status === 'unscheduled';
  const countdown = useLobbyCountdown(isUnscheduled ? '' : session.kickoffAt);
  const checkinPhase = getCheckinPhase(session.status, countdown);
  const isRegistrationClosed = !isUnscheduled && isCheckinClosedPhase(checkinPhase);
  const formatted = countdown.formatted;
  const isCheckin = session.status === 'checkin_10m';
  const isPlaying = checkinPhase === 'live';
  const isFinished = checkinPhase === 'finished';

  return (
    <section id="jadwal" className="scroll-mt-24 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
          Mabar Terdekat Minggu Ini
        </h2>
        <button
          type="button"
          onClick={
            activeTicket?.status === 'approved' && !isUnscheduled
              ? onEnterLobby
              : onJoinClick
          }
          disabled={isUnscheduled || (!activeTicket && isRegistrationClosed)}
          className="inline-flex items-center gap-1 text-xs font-bold text-orange-400 transition hover:text-orange-300 disabled:cursor-not-allowed disabled:text-slate-500"
        >
          <span>
            {activeTicket?.status === 'approved' && !isUnscheduled
              ? isPlaying
                ? 'Tonton Live'
                : isFinished
                  ? 'Lihat Hasil'
                  : 'Masuk ke Check-In'
              : activeTicket
                ? 'Lihat Tiket'
                : isFinished
                  ? 'Selesai'
                  : isPlaying
                    ? 'Pendaftaran Ditutup (Live)'
                    : isRegistrationClosed
                      ? 'Ditutup (04:00)'
                      : 'Gabung Sekarang'}
          </span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-2xl border border-orange-500/35 bg-[#131a26] p-3.5 shadow-lg shadow-orange-950/20">
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-700/80">
            <GameArtwork gameId={session.gameId} className="h-full w-full" />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="truncate text-sm font-extrabold text-white">
                {session.title}
              </h3>
              {!isUnscheduled && (
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-emerald-300">
                  <Users className="h-3.5 w-3.5" />
                  {session.paidSlots}/{session.maxSlots}
                </span>
              )}
            </div>

            {isUnscheduled ? (
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300/90">
                <Lock className="h-3 w-3" />
                Mabar Belum Dijadwalkan
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3 text-orange-400" />
                    {session.scheduledLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-amber-300">
                    <Timer className="h-3 w-3" />
                    {isPlaying
                      ? `LIVE ${session.scoreA ?? 0}-${session.scoreB ?? 0}`
                      : isFinished
                        ? `AKHIR ${session.scoreA ?? 0}-${session.scoreB ?? 0}`
                        : isRegistrationClosed
                          ? `${formatted} • TUTUP`
                          : formatted}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] font-bold text-slate-200">
                    {session.basePrice === 0
                      ? 'GRATIS'
                      : `Rp ${session.basePrice.toLocaleString('id-ID')}`}
                    {session.basePrice > 0 && (
                      <span className="font-normal text-amber-300/80">
                        {' '}
                        + unik
                      </span>
                    )}
                  </span>

                  {activeTicket?.status === 'approved' && (isCheckin || isPlaying || isFinished) ? (
                    <button
                      type="button"
                      onClick={onEnterLobby}
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-orange-400"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>{isPlaying ? 'Tonton' : isFinished ? 'Lihat' : 'Masuk'}</span>
                    </button>
                  ) : !activeTicket && isRegistrationClosed ? (
                    <button
                      type="button"
                      disabled
                      className="inline-flex cursor-not-allowed items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-400"
                    >
                      <Lock className="h-3 w-3" />
                      <span>{isFinished ? 'Selesai' : 'Tutup'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onJoinClick}
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-orange-400"
                    >
                      <QrCode className="h-3 w-3" />
                      <span>{activeTicket ? 'Tiket' : 'QRIS'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {lockedPreviews.map((game) => (
          <button
            key={game.id}
            type="button"
            onClick={() => onSelectLocked(game)}
            className="flex items-center gap-3.5 rounded-2xl border border-slate-800/90 bg-[#131a26]/75 p-3.5 text-left transition hover:border-slate-700 hover:bg-[#161f2e]"
          >
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-800 opacity-80">
              <GameArtwork gameId={game.id} className="h-full w-full" />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <h3 className="truncate text-sm font-bold text-slate-100">
                {game.name}
              </h3>
              <p className="line-clamp-1 text-[11px] text-slate-400">
                {game.description}
              </p>
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300/90">
                <Lock className="h-2.5 w-2.5" />
                Mabar Belum Dijadwalkan
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}