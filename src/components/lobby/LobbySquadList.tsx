import { useState } from 'react';
import { Bot, CheckCircle2, Clock, Shield, UserCheck, Users } from 'lucide-react';
import type { MabarSession, ParticipantTicket } from '../../types/mabar';

interface LobbySquadListProps {
  session: MabarSession;
  approvedTickets: ParticipantTicket[];
  myTicketCode: string | null;
  isLive: boolean;
}

interface RosterSlot {
  slotNo: number;
  roleLabel: string;
  player: ParticipantTicket | null;
  botName: string;
}

const BOT_NAMES = [
  'Bot Garuda',
  'Bot Elang',
  'Bot Rajawali',
  'Bot Harimau',
  'Bot Komodo',
  'Bot Badak',
  'Bot Banteng',
  'Bot Phinisi',
  'Bot Falcon',
  'Bot Jaguar',
  'Bot Cobra',
  'Bot Marlin',
  'Bot Kancil',
  'Bot Srigala',
];

function buildTeamSlots(
  capacity: number,
  players: ParticipantTicket[],
  botOffset: number,
): RosterSlot[] {
  // Slot 0 selalu GK Auto AI; slot 1..capacity adalah kuota outfield user
  const roles: Array<'kiper' | 'inti'> = ['kiper'];
  for (let i = 0; i < capacity; i += 1) roles.push('inti');

  const assigned: Array<ParticipantTicket | null> = roles.map(() => null);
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
    const openIdx = assigned.findIndex((item, idx) => idx >= 1 && item === null);
    if (openIdx >= 0) {
      assigned[openIdx] = player;
    }
  }

  return roles.map((role, idx) => ({
    slotNo: idx,
    roleLabel: role === 'kiper' ? 'GK AUTO' : 'INTI',
    player: role === 'kiper' ? null : assigned[idx],
    botName:
      role === 'kiper'
        ? 'GK'
        : `${BOT_NAMES[(idx + botOffset) % BOT_NAMES.length]} #${idx}`,
  }));
}

export function LobbySquadList({
  session,
  approvedTickets,
  myTicketCode,
  isLive,
}: LobbySquadListProps) {
  const [mobileTeam, setMobileTeam] = useState<'A' | 'B'>('A');

  const userCap =
    session.gameId === 'sepak-bola'
      ? Math.min(12, session.maxSlots)
      : session.maxSlots;
  const teamACap = Math.ceil(userCap / 2);
  const teamBCap = Math.max(1, userCap - teamACap);

  const teamAPlayers = approvedTickets.filter((t) => t.preferredTeam === 'A');
  const teamBPlayers = approvedTickets.filter((t) => t.preferredTeam === 'B');

  const slotsA = buildTeamSlots(teamACap, teamAPlayers, 0);
  const slotsB = buildTeamSlots(teamBCap, teamBPlayers, 5);

  const botTotal = Math.max(0, userCap - approvedTickets.length);
  const humanPct = Math.round(
    (Math.min(approvedTickets.length, userCap) /
      Math.max(1, userCap)) *
      100,
  );

  const renderColumn = (
    name: string,
    accent: 'orange' | 'sky',
    capacity: number,
    playerCount: number,
    slots: RosterSlot[],
    hideOnMobile: boolean,
  ) => {
    const borderClass =
      accent === 'orange' ? 'border-orange-500/35' : 'border-sky-500/35';
    const textClass = accent === 'orange' ? 'text-orange-300' : 'text-sky-300';
    const badgeClass =
      accent === 'orange'
        ? 'bg-orange-500/15 text-orange-300'
        : 'bg-sky-500/15 text-sky-300';

    return (
      <div
        className={`rounded-2xl border ${borderClass} bg-[#0b0f17]/75 p-3.5 ${
          hideOnMobile ? 'hidden md:block' : 'block'
        }`}
      >
        <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Shield className={`h-4 w-4 shrink-0 ${textClass}`} />
            <h3 className="truncate text-sm font-extrabold text-white">{name}</h3>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeClass}`}
          >
            {playerCount}/{capacity} Asli
          </span>
        </div>

        <div className="space-y-1.5">
          {slots.map((slot) => {
            const isMe = Boolean(
              slot.player &&
                myTicketCode &&
                slot.player.ticketCode === myTicketCode,
            );
            const isCheckedIn = Boolean(slot.player?.checkedInAt);

            return (
              <div
                key={`${name}-${slot.slotNo}`}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  isMe
                    ? 'border-emerald-400/70 bg-emerald-500/15'
                    : slot.player
                      ? 'border-slate-700/80 bg-[#131a26]'
                      : isLive
                        ? 'border-sky-500/30 bg-sky-500/10'
                        : 'border-dashed border-slate-800 bg-[#0b0f17]/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="w-4 shrink-0 font-mono text-[10px] font-bold text-slate-500">
                    {String(slot.slotNo).padStart(2, '0')}
                  </span>
                  <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
                    {slot.roleLabel}
                  </span>

                  {slot.player ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-bold text-white">
                      <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span className="truncate">{slot.player.playerName}</span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        #{slot.player.jerseyNumber}
                      </span>
                      {isMe && (
                        <span className="shrink-0 rounded bg-orange-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                          ANDA
                        </span>
                      )}
                    </span>
                  ) : (
                    <span
                      className={`inline-flex min-w-0 items-center gap-1.5 ${
                        isLive ? 'font-semibold text-sky-300' : 'text-slate-500'
                      }`}
                    >
                      <Bot className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                      <span className="truncate">
                        {isLive
                          ? `${slot.botName} (Aktif)`
                          : `${slot.botName} (Auto-Fill)`}
                      </span>
                    </span>
                  )}
                </div>

                {slot.player && (
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                      isCheckedIn
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {isCheckedIn ? (
                      <>
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        SIAP
                      </>
                    ) : (
                      <>
                        <Clock className="h-2.5 w-2.5" />
                        ACC
                      </>
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-[#131a26] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white sm:text-base">
              Susunan Skuad &amp; Bot AI
            </h2>
            <p className="text-[11px] text-slate-400">
              {approvedTickets.length} pemain asli &bull; {botTotal} slot{' '}
              {isLive ? 'diisi Bot AI' : 'siaga Auto-Fill Bot AI'}
            </p>
          </div>
        </div>
        <span className="font-mono text-xs font-black text-emerald-300">
          {humanPct}% Pemain Asli
        </span>
      </div>

      {/* Bar perbandingan pemain asli vs Bot AI */}
      <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-orange-500 to-emerald-400 transition-all duration-500"
          style={{ width: `${Math.max(4, humanPct)}%` }}
        />
      </div>

      {/* Tab toggle khusus layar HP */}
      <div className="mb-3 grid grid-cols-2 gap-2 md:hidden">
        <button
          type="button"
          onClick={() => setMobileTeam('A')}
          className={`min-h-[40px] truncate rounded-xl border px-3 text-xs font-extrabold transition ${
            mobileTeam === 'A'
              ? 'border-orange-400 bg-orange-500/20 text-orange-200'
              : 'border-slate-700 bg-[#0b0f17] text-slate-400'
          }`}
        >
          {session.teamAName} ({teamAPlayers.length}/{teamACap})
        </button>
        <button
          type="button"
          onClick={() => setMobileTeam('B')}
          className={`min-h-[40px] truncate rounded-xl border px-3 text-xs font-extrabold transition ${
            mobileTeam === 'B'
              ? 'border-sky-400 bg-sky-500/20 text-sky-200'
              : 'border-slate-700 bg-[#0b0f17] text-slate-400'
          }`}
        >
          {session.teamBName} ({teamBPlayers.length}/{teamBCap})
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {renderColumn(
          session.teamAName,
          'orange',
          teamACap,
          teamAPlayers.length,
          slotsA,
          mobileTeam !== 'A',
        )}
        {renderColumn(
          session.teamBName,
          'sky',
          teamBCap,
          teamBPlayers.length,
          slotsB,
          mobileTeam !== 'B',
        )}
      </div>
    </section>
  );
}