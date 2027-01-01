import { Bot, UserCheck, ArrowLeftRight, Shield, Users } from 'lucide-react';
import {
  getCheckinPhase,
  isCheckinClosedPhase,
  useLobbyCountdown,
} from '../../hooks/useLobbyCountdown';
import type { MabarSession, ParticipantTicket } from '../../types/mabar';

interface SquadBoardTabProps {
  session: MabarSession;
  tickets: ParticipantTicket[];
  onToggleTeam: (ticketCode: string) => void;
}

interface SlotItem {
  slotNo: number;
  roleLabel: string;
  player: ParticipantTicket | null;
}

function buildTeamSlots(
  teamCapacity: number,
  players: ParticipantTicket[],
): { slots: SlotItem[]; overflow: ParticipantTicket[] } {
  // Slot 0 selalu GK Auto AI; slot 1..teamCapacity adalah kuota outfield user
  const roles: Array<'kiper' | 'inti'> = ['kiper'];
  for (let i = 0; i < teamCapacity; i += 1) roles.push('inti');

  const assigned: Array<ParticipantTicket | null> = roles.map(() => null);
  const leftover: ParticipantTicket[] = [];

  for (const player of players) {
    if (
      typeof player.preferredSlot === 'number' &&
      player.preferredSlot >= 1 &&
      player.preferredSlot < assigned.length &&
      assigned[player.preferredSlot] === null
    ) {
      assigned[player.preferredSlot] = player;
      continue;
    }
    const openIdx = assigned.findIndex((slot, idx) => idx >= 1 && slot === null);
    if (openIdx >= 0) {
      assigned[openIdx] = player;
    } else {
      leftover.push(player);
    }
  }

  const slots: SlotItem[] = roles.map((role, idx) => ({
    slotNo: idx,
    roleLabel: role === 'kiper' ? 'GK AUTO' : 'INTI',
    player: role === 'kiper' ? null : assigned[idx],
  }));

  return { slots, overflow: leftover };
}

export function SquadBoardTab({
  session,
  tickets,
  onToggleTeam,
}: SquadBoardTabProps) {
  const countdown = useLobbyCountdown(session.kickoffAt);
  const checkinPhase = getCheckinPhase(session.status, countdown);
  const isCheckinClosed = isCheckinClosedPhase(checkinPhase);
  const approved = tickets.filter((t) => t.status === 'approved');
  const activePlayers = isCheckinClosed
    ? approved.filter((t) => Boolean(t.checkedInAt))
    : approved;
  const latePlayers = isCheckinClosed
    ? approved.filter((t) => !t.checkedInAt)
    : [];
  const userCap =
    session.gameId === 'sepak-bola'
      ? Math.min(12, session.maxSlots)
      : session.maxSlots;
  const teamACap = Math.ceil(userCap / 2);
  const teamBCap = Math.max(1, userCap - teamACap);

  const teamAPlayers = activePlayers.filter((t) => t.preferredTeam === 'A');
  const teamBPlayers = activePlayers.filter((t) => t.preferredTeam === 'B');

  const boardA = buildTeamSlots(teamACap, teamAPlayers);
  const boardB = buildTeamSlots(teamBCap, teamBPlayers);
  const botTotal = Math.max(0, userCap - activePlayers.length);

  const renderTeamColumn = (
    name: string,
    accent: 'orange' | 'sky',
    capacity: number,
    playerCount: number,
    board: { slots: SlotItem[]; overflow: ParticipantTicket[] },
  ) => {
    const borderAccent =
      accent === 'orange' ? 'border-orange-500/35' : 'border-sky-500/35';
    const textAccent = accent === 'orange' ? 'text-orange-300' : 'text-sky-300';
    const badgeAccent =
      accent === 'orange'
        ? 'bg-orange-500/15 text-orange-300'
        : 'bg-sky-500/15 text-sky-300';

    return (
      <div className={`rounded-2xl border ${borderAccent} bg-[#131a26] p-4`}>
        <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Shield className={`h-4 w-4 ${textAccent}`} />
            <h3 className="text-sm font-extrabold text-white">{name}</h3>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeAccent}`}
          >
            {playerCount} / {capacity} Pemain
          </span>
        </div>

        <div className="space-y-2">
          {board.slots.map((slot) => (
            <div
              key={`${name}-${slot.slotNo}`}
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                slot.player
                  ? 'border-emerald-500/30 bg-emerald-500/5'
                  : 'border-dashed border-slate-800 bg-[#0b0f17]/70'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="w-5 font-mono text-[11px] font-bold text-slate-500">
                  {String(slot.slotNo).padStart(2, '0')}
                </span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
                  {slot.roleLabel}
                </span>

                {slot.player ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-bold text-white">
                    <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span className="truncate">{slot.player.playerName}</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      #{slot.player.jerseyNumber}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                        slot.player.checkedInAt
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {slot.player.checkedInAt ? 'SIAP' : 'BELUM'}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <Bot className="h-3.5 w-3.5 text-sky-400/70" />
                    <span>Bot AI (Auto-Fill)</span>
                  </span>
                )}
              </div>

              {slot.player && (
                <button
                  type="button"
                  onClick={() => onToggleTeam(slot.player!.ticketCode)}
                  title="Tukar tim peserta"
                  className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 transition hover:border-orange-400 hover:text-orange-300"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        {board.overflow.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
            <p className="text-[11px] font-bold text-amber-300">
              Melebihi kapasitas tim ({board.overflow.length}) - Pindahkan ke tim lawan:
            </p>
            <div className="mt-2 space-y-1.5">
              {board.overflow.map((extra) => (
                <div
                  key={extra.ticketCode}
                  className="flex items-center justify-between text-xs text-white"
                >
                  <span>
                    {extra.playerName} (#{extra.jerseyNumber})
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleTeam(extra.ticketCode)}
                    className="rounded-lg bg-amber-500 px-2 py-1 text-[10px] font-black text-slate-950"
                  >
                    Tukar Tim
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#131a26] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white">
              Susunan Skuad &amp; Kesiapan Bot AI
            </h2>
            <p className="text-xs text-slate-400">
              {isCheckinClosed
                ? `Check-In sudah ditutup (sisa <= 04:00). ${latePlayers.length} pemain telat diganti Bot AI${latePlayers.length > 0 ? ': ' + latePlayers.map((p) => p.playerName + ' (#' + p.jerseyNumber + ')').join(', ') : ''}.`
                : 'Format 7 vs 7 (1-3-2-1): 12 slot pemain + 2 GK Auto AI. Check-In ditutup otomatis pada sisa 04:00; pemain telat & slot kosong diisi Bot AI.'}
            </p>
          </div>
        </div>

        <div className="flex gap-2 text-xs font-bold">
          <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-300">
            {approved.length} Pemain Asli
          </span>
          <span className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-sky-300">
            {botTotal} Bot AI
          </span>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {renderTeamColumn(
          session.teamAName,
          'orange',
          teamACap,
          teamAPlayers.length,
          boardA,
        )}
        {renderTeamColumn(
          session.teamBName,
          'sky',
          teamBCap,
          teamBPlayers.length,
          boardB,
        )}
      </div>
    </div>
  );
}