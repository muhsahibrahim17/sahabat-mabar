import { useEffect, useMemo, useState } from 'react';
import { Bot, Sparkles, Users, Box } from 'lucide-react';
import { Arena3DKampung } from './Arena3DKampung';
import type { GameId, MabarSession, ParticipantTicket, GoalScorerRecord } from '../../types/mabar';

interface MiniArenaPreviewProps {
  session: MabarSession;
  approvedTickets: ParticipantTicket[];
  myTicketCode: string | null;
  isLive: boolean;
  canControl?: boolean;
  onScoreChange?: (scoreA: number, scoreB: number, scorers: GoalScorerRecord[]) => void;
  onMatchEnd?: (scoreA: number, scoreB: number, scorers: GoalScorerRecord[]) => void;
}

interface Marker {
  key: string;
  x: number;
  y: number;
  label: string;
  team: 'A' | 'B';
  isBot: boolean;
  isMe: boolean;
  name: string;
}

const COURT_GAMES = new Set<GameId>([
  'bulutangkis',
  'voli',
  'pickleball',
  'tenis-meja',
]);
const PITCH_GAMES = new Set<GameId>(['sepak-bola', 'mini-soccer', 'futsal']);

function getSlotCoords(
  team: 'A' | 'B',
  slotIdx: number,
  totalInTeam: number,
  isLive: boolean,
  tick: number,
): { x: number; y: number } {
  const isLeft = team === 'A';
  const clampedTotal = Math.max(1, totalInTeam);

  let baseX = isLeft ? 26 : 74;
  let baseY = 30;

  if (slotIdx === 0 && clampedTotal >= 4) {
    baseX = isLeft ? 11 : 89;
    baseY = 30;
  } else {
    const outfieldIdx = clampedTotal >= 4 ? slotIdx - 1 : slotIdx;
    const outfieldTotal = clampedTotal >= 4 ? clampedTotal - 1 : clampedTotal;
    const cols = outfieldTotal <= 3 ? 1 : outfieldTotal <= 7 ? 2 : 3;
    const col = outfieldIdx % cols;
    const rowCount = Math.ceil(outfieldTotal / cols);
    const row = Math.floor(outfieldIdx / cols);

    const xSpread = cols === 1 ? [28] : cols === 2 ? [23, 38] : [20, 31, 42];
    const xVal = xSpread[Math.min(col, xSpread.length - 1)];
    baseX = isLeft ? xVal : 100 - xVal;

    const topPad = 12;
    const bottomPad = 48;
    baseY =
      rowCount === 1
        ? 30
        : topPad + (row / (rowCount - 1)) * (bottomPad - topPad);
  }

  if (!isLive) {
    return { x: baseX, y: baseY };
  }

  const wave = tick + slotIdx * 1.7 + (isLeft ? 0 : 2.5);
  const dx = Math.sin(wave) * (slotIdx === 0 ? 1.5 : 4.2);
  const dy = Math.cos(wave * 0.9) * (slotIdx === 0 ? 3.5 : 3.2);

  return {
    x: Math.max(6, Math.min(94, baseX + dx)),
    y: Math.max(7, Math.min(53, baseY + dy)),
  };
}

export function MiniArenaPreview({
  session,
  approvedTickets,
  myTicketCode,
  isLive,
  canControl = false,
  onScoreChange,
  onMatchEnd,
}: MiniArenaPreviewProps) {
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (viewMode !== '2d' || !isLive) return;
    const id = window.setInterval(() => {
      setTick((prev) => prev + 1);
    }, 1600);
    return () => window.clearInterval(id);
  }, [viewMode, isLive]);

  const isPitch = PITCH_GAMES.has(session.gameId);
  const isCourt = COURT_GAMES.has(session.gameId);

  const visualTeamACap = Math.min(12, Math.ceil(session.maxSlots / 2));
  const visualTeamBCap = Math.min(
    12,
    Math.max(1, session.maxSlots - Math.ceil(session.maxSlots / 2)),
  );

  const markers = useMemo<Marker[]>(() => {
    const teamAPlayers = approvedTickets
      .filter((t) => t.preferredTeam === 'A')
      .slice(0, visualTeamACap);
    const teamBPlayers = approvedTickets
      .filter((t) => t.preferredTeam === 'B')
      .slice(0, visualTeamBCap);

    const list: Marker[] = [];

    for (let i = 0; i < visualTeamACap; i += 1) {
      const player = teamAPlayers[i];
      const pos = getSlotCoords('A', i, visualTeamACap, isLive, tick);
      list.push({
        key: `A-${i}`,
        x: pos.x,
        y: pos.y,
        label: player ? String(player.jerseyNumber) : 'AI',
        team: 'A',
        isBot: !player,
        isMe: Boolean(player && myTicketCode && player.ticketCode === myTicketCode),
        name: player ? player.playerName : `Bot AI #${i + 1}`,
      });
    }

    for (let i = 0; i < visualTeamBCap; i += 1) {
      const player = teamBPlayers[i];
      const pos = getSlotCoords('B', i, visualTeamBCap, isLive, tick);
      list.push({
        key: `B-${i}`,
        x: pos.x,
        y: pos.y,
        label: player ? String(player.jerseyNumber) : 'AI',
        team: 'B',
        isBot: !player,
        isMe: Boolean(player && myTicketCode && player.ticketCode === myTicketCode),
        name: player ? player.playerName : `Bot AI #${i + 1}`,
      });
    }

    return list;
  }, [
    approvedTickets,
    visualTeamACap,
    visualTeamBCap,
    isLive,
    tick,
    myTicketCode,
  ]);

  if (viewMode === '3d') {
    return (
      <Arena3DKampung
        session={session}
        approvedTickets={approvedTickets}
        myTicketCode={myTicketCode}
        isLive={isLive}
        canControl={canControl}
        onScoreChange={onScoreChange}
        onMatchEnd={onMatchEnd}
        onSwitch2D={() => setViewMode('2d')}
      />
    );
  }

  const ballPos = isLive
    ? {
        x: 50 + Math.sin(tick * 1.15) * 20,
        y: 30 + Math.cos(tick * 0.85) * 14,
      }
    : { x: 50, y: 30 };

  const bgClass = isPitch
    ? 'bg-emerald-950'
    : isCourt
      ? 'bg-slate-900'
      : 'bg-[#111827]';

  return (
    <section className="rounded-2xl border border-slate-800 bg-[#131a26] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-white sm:text-base">
            <Sparkles className="h-4 w-4 text-orange-400" />
            <span>
              {isLive ? 'Peta Taktis 2D (Auto-Play)' : 'Peta Taktis Formasi 2D'}
            </span>
          </h2>
          <p className="text-[11px] text-slate-400">
            Ringan untuk layar kecil &amp; perangkat tanpa WebGL.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setViewMode('3d')}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-orange-500 px-3 text-[11px] font-extrabold text-white transition hover:bg-orange-400"
        >
          <Box className="h-3.5 w-3.5" />
          <span>Kembali ke Siaran 3D</span>
        </button>
      </div>

      <div
        className={`relative overflow-hidden rounded-2xl border border-slate-700/80 ${bgClass}`}
      >
        <svg
          viewBox="0 0 100 60"
          className="block h-auto w-full"
          role="img"
          aria-label="Visual formasi arena SaHaBat Mabar"
        >
          {isPitch ? (
            <>
              <rect x="0" y="0" width="100" height="60" fill="#064e3b" />
              <rect x="10" y="0" width="10" height="60" fill="#065f46" opacity="0.35" />
              <rect x="30" y="0" width="10" height="60" fill="#065f46" opacity="0.35" />
              <rect x="50" y="0" width="10" height="60" fill="#065f46" opacity="0.35" />
              <rect x="70" y="0" width="10" height="60" fill="#065f46" opacity="0.35" />
              <rect x="90" y="0" width="10" height="60" fill="#065f46" opacity="0.35" />
              <rect x="3" y="3" width="94" height="54" fill="none" stroke="#d1fae5" strokeOpacity="0.55" strokeWidth="0.5" />
              <line x1="50" y1="3" x2="50" y2="57" stroke="#d1fae5" strokeOpacity="0.55" strokeWidth="0.5" />
              <circle cx="50" cy="30" r="8" fill="none" stroke="#d1fae5" strokeOpacity="0.55" strokeWidth="0.5" />
              <rect x="3" y="16" width="13" height="28" fill="none" stroke="#d1fae5" strokeOpacity="0.45" strokeWidth="0.45" />
              <rect x="84" y="16" width="13" height="28" fill="none" stroke="#d1fae5" strokeOpacity="0.45" strokeWidth="0.45" />
            </>
          ) : isCourt ? (
            <>
              <rect x="0" y="0" width="100" height="60" fill="#0f2942" />
              <rect x="6" y="6" width="88" height="48" fill="#134e6f" fillOpacity="0.55" stroke="#e0f2fe" strokeOpacity="0.7" strokeWidth="0.6" />
              <line x1="50" y1="4" x2="50" y2="56" stroke="#f8fafc" strokeDasharray="1.5 1" strokeWidth="0.8" />
            </>
          ) : (
            <>
              <rect x="0" y="0" width="100" height="60" fill="#111827" />
              <circle cx="50" cy="30" r="24" fill="#1f2937" stroke="#f97316" strokeOpacity="0.35" strokeWidth="0.6" />
            </>
          )}

          <circle
            cx={ballPos.x}
            cy={ballPos.y}
            r="1.5"
            fill="#ffffff"
            stroke="#0f172a"
            strokeWidth="0.4"
            style={{ transition: 'all 1.2s ease-in-out' }}
          />

          {markers.map((m) => {
            const fillColor = m.isBot
              ? m.team === 'A'
                ? '#7c2d12'
                : '#0c4a6e'
              : m.team === 'A'
                ? '#f97316'
                : '#0ea5e9';
            const strokeColor = m.isMe
              ? '#34d399'
              : m.isBot
                ? '#94a3b8'
                : '#ffffff';

            return (
              <g
                key={m.key}
                transform={`translate(${m.x}, ${m.y})`}
                style={{ transition: 'transform 1.3s ease-in-out' }}
              >
                <title>{`${m.name} (${m.isBot ? 'Bot AI' : 'Pemain'})`}</title>
                {m.isMe && (
                  <circle r="4.4" fill="none" stroke="#34d399" strokeWidth="0.6" strokeOpacity="0.85" />
                )}
                <circle
                  r="3.1"
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={m.isMe ? '0.8' : '0.45'}
                  strokeDasharray={m.isBot ? '1 0.8' : undefined}
                />
                <text y="1.05" textAnchor="middle" fontSize={m.isBot ? '2.1' : '2.3'} fontWeight="800" fill="#ffffff">
                  {m.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-emerald-400" />
          Total slot: <strong className="text-white">{session.maxSlots}</strong> pemain
        </span>
        <span className="inline-flex items-center gap-1 text-slate-400">
          <Bot className="h-3.5 w-3.5 text-sky-400" />
          Garis putus-putus = Bot AI
        </span>
      </div>
    </section>
  );
}