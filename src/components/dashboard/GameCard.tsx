import { Lock, Users, Play, Timer } from 'lucide-react';
import type { GameItem, MabarSession } from '../../types/mabar';
import { GameArtwork, GameCornerIcon } from './GameArtwork';
import {
  getCheckinPhase,
  isCheckinClosedPhase,
  useLobbyCountdown,
} from '../../hooks/useLobbyCountdown';

interface GameCardProps {
  game: GameItem;
  session: MabarSession;
  hasApprovedTicket: boolean;
  hasExistingTicket?: boolean;
  onJoinActive: () => void;
  onEnterLobby: () => void;
  onSelectLocked: (game: GameItem) => void;
}

export function GameCard({
  game,
  session,
  hasApprovedTicket,
  hasExistingTicket = false,
  onJoinActive,
  onEnterLobby,
  onSelectLocked,
}: GameCardProps) {
  const isNgaji = game.id === 'ngaji';
  const isPlayable =
    game.id === session.gameId && session.status !== 'unscheduled';
  const countdown = useLobbyCountdown(isPlayable ? session.kickoffAt : '');
  const checkinPhase = getCheckinPhase(session.status, countdown);
  const isRegistrationClosed =
    isPlayable &&
    (isNgaji ? checkinPhase === 'finished' : isCheckinClosedPhase(checkinPhase));
  const isCheckin = isPlayable && session.status === 'checkin_10m';
  const isPlaying = isPlayable && checkinPhase === 'live';

  return (
    <div
      onClick={() => {
        if (!isPlayable) {
          onSelectLocked(game);
        }
      }}
      role={isPlayable ? undefined : 'button'}
      tabIndex={isPlayable ? undefined : 0}
      onKeyDown={(e) => {
        if (!isPlayable && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelectLocked(game);
        }
      }}
      className={`group flex flex-col overflow-hidden rounded-2xl border transition ${
        isPlayable
          ? isNgaji
            ? 'border-emerald-500/45 bg-[#111c20] shadow-lg shadow-emerald-950/35 hover:border-emerald-400/75'
            : 'border-orange-500/40 bg-[#131a26] shadow-lg shadow-orange-950/30 hover:border-orange-400/70'
          : 'cursor-pointer border-slate-800/90 bg-[#131a26]/85 hover:border-slate-700 hover:bg-[#161f2e]'
      }`}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-950">
        <GameArtwork
          gameId={game.id}
          className="h-full w-full transition duration-500 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#131a26]/90 via-transparent to-transparent" />

        <div className="absolute left-2.5 top-2.5">
          <GameCornerIcon gameId={game.id} />
        </div>

        {isPlayable && (
          <div className="absolute right-2.5 top-2.5">
            {isPlaying ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 px-2 py-0.5 text-[10px] font-black text-white shadow">
                <Play className="h-2.5 w-2.5 fill-current" />
                LIVE
              </span>
            ) : isRegistrationClosed && checkinPhase !== 'finished' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 px-2 py-0.5 text-[10px] font-black text-white">
                <Lock className="h-2.5 w-2.5" />
                TUTUP
              </span>
            ) : isCheckin ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow">
                <Timer className="h-2.5 w-2.5" />
                10M
              </span>
            ) : session.status === 'finished' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/90 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow">
                SELESAI
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/90 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate-950" />
                AKTIF
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-3.5">
        <h3 className="text-[15px] font-bold tracking-tight text-white">
          {game.name}
        </h3>

        {isPlayable ? (
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
              <Users className="h-3.5 w-3.5 shrink-0" />
              {session.paidSlots}/{session.maxSlots} {isNgaji ? 'Jamaah' : 'Slot'}
            </span>
            {hasApprovedTicket && isPlayable ? (
              <button
                type="button"
                onClick={onEnterLobby}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-extrabold transition ${
                  isNgaji
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'bg-orange-500 text-white hover:bg-orange-400'
                }`}
              >
                {isNgaji
                  ? checkinPhase === 'finished'
                    ? 'Lihat'
                    : 'Masuk Surau'
                  : checkinPhase === 'live'
                    ? 'Tonton'
                    : checkinPhase === 'finished'
                      ? 'Lihat'
                      : 'Masuk'}
              </button>
            ) : isRegistrationClosed && !hasExistingTicket ? (
              <button
                type="button"
                disabled
                title={
                  checkinPhase === 'finished'
                    ? isNgaji
                      ? 'Sesi mengaji sudah selesai'
                      : 'Pertandingan sudah selesai'
                    : checkinPhase === 'live'
                      ? 'Pendaftaran ditutup karena laga sedang Live'
                      : 'Pendaftaran & Check-In ditutup otomatis (sisa <= 04:00)'
                }
                className="cursor-not-allowed rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-[11px] font-extrabold text-slate-400"
              >
                {checkinPhase === 'finished' ? 'Selesai' : 'Tutup'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onJoinActive}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-extrabold transition ${
                  isNgaji
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'bg-orange-500 text-white hover:bg-orange-400'
                }`}
              >
                {hasExistingTicket ? (isNgaji ? 'Status' : 'Tiket') : 'Gabung'}
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3">
            <span className="inline-flex w-full items-center gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] font-semibold text-amber-300/90">
              <Lock className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {isNgaji ? 'Halaqah Belum Dibuka' : 'Mabar Belum Dijadwalkan'}
              </span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}