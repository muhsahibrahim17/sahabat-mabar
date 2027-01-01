import { Check, Lock, Plus, Shield } from 'lucide-react';
import { FORMATION_1321_SLOTS, getSlotMeta } from '../../data/formation';
import type { SlotOccupancy } from '../../lib/mabarStore';

interface FormationPitchPickerProps {
  teamAName: string;
  teamBName: string;
  selectedTeam: 'A' | 'B';
  selectedSlot: number | null;
  occupancy: SlotOccupancy[];
  onSelectSlot: (team: 'A' | 'B', slot: number) => void;
  onTeamTabChange?: (team: 'A' | 'B') => void;
  myCurrentTeam?: 'A' | 'B' | null;
  myCurrentSlot?: number | null;
  disabled?: boolean;
  compact?: boolean;
}

export function FormationPitchPicker({
  teamAName,
  teamBName,
  selectedTeam,
  selectedSlot,
  occupancy,
  onSelectSlot,
  onTeamTabChange,
  myCurrentTeam = null,
  myCurrentSlot = null,
  disabled = false,
  compact = false,
}: FormationPitchPickerProps) {
  const occupancyMap = new Map<string, SlotOccupancy>();
  for (const item of occupancy) {
    const key = `${item.preferredTeam}:${item.preferredSlot}`;
    // Prioritaskan 'approved' bila ada lebih dari satu baris
    if (!occupancyMap.has(key) || item.status === 'approved') {
      occupancyMap.set(key, item);
    }
  }

  const countOpen = (team: 'A' | 'B') => {
    let taken = 0;
    for (const meta of FORMATION_1321_SLOTS) {
      if (meta.slot === 0) continue; // Slot GK dikunci untuk Auto AI
      const isMine = myCurrentTeam === team && myCurrentSlot === meta.slot;
      if (!isMine && occupancyMap.has(`${team}:${meta.slot}`)) {
        taken += 1;
      }
    }
    return Math.max(0, 6 - taken);
  };

  const openA = countOpen('A');
  const openB = countOpen('B');
  const activeMeta = getSlotMeta(selectedSlot);
  const teamAccent = selectedTeam === 'A' ? 'orange' : 'sky';

  const handleSwitchTeam = (team: 'A' | 'B') => {
    if (onTeamTabChange) {
      onTeamTabChange(team);
      return;
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
          <Shield className="h-3.5 w-3.5 text-emerald-400" />
          <span>Pilih Tim &amp; Posisi (Formasi 1-3-2-1)</span>
        </label>
        {activeMeta ? (
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
              teamAccent === 'orange'
                ? 'bg-orange-500/20 text-orange-200 ring-1 ring-orange-400/40'
                : 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
            }`}
          >
            {selectedTeam === 'A' ? teamAName : teamBName} &bull; {activeMeta.code} ({activeMeta.label})
          </span>
        ) : (
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
            Klik slot kosong di lapangan
          </span>
        )}
      </div>

      {/* Pilihan Tim A vs Tim B */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => handleSwitchTeam('A')}
          className={`flex min-h-[42px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-extrabold transition ${
            selectedTeam === 'A'
              ? 'border-orange-400 bg-orange-500/20 text-orange-100'
              : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
          }`}
        >
          <span className="truncate">{teamAName}</span>
          <span className="shrink-0 rounded-full bg-slate-950/60 px-2 py-0.5 text-[10px] font-bold text-orange-300">
            {openA}/7
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchTeam('B')}
          className={`flex min-h-[42px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-extrabold transition ${
            selectedTeam === 'B'
              ? 'border-sky-400 bg-sky-500/20 text-sky-100'
              : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
          }`}
        >
          <span className="truncate">{teamBName}</span>
          <span className="shrink-0 rounded-full bg-slate-950/60 px-2 py-0.5 text-[10px] font-bold text-sky-300">
            {openB}/7
          </span>
        </button>
      </div>

      {/* Lapangan Formasi 1-3-2-1 Interaktif */}
      <div
        className={`relative mx-auto w-full overflow-hidden rounded-2xl border-2 border-emerald-200/35 bg-gradient-to-b from-[#14532d] via-[#166534] to-[#14532d] shadow-inner ${
          compact ? 'h-[300px] sm:h-[320px]' : 'h-[330px] sm:h-[355px]'
        }`}
      >
        {/* Garis rumput selang-seling */}
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 28px, transparent 28px, transparent 56px)',
          }}
        />

        {/* Garis lapangan & lingkaran tengah */}
        <div className="pointer-events-none absolute inset-2.5 rounded-xl border border-white/40" />
        <div className="pointer-events-none absolute left-1/2 top-2.5 h-16 w-32 -translate-x-1/2 rounded-b-full border-b border-l border-r border-white/35" />

        {/* Arah serang */}
        <span className="pointer-events-none absolute left-1/2 top-3.5 -translate-x-1/2 rounded-full bg-black/35 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-emerald-100/90">
          &uarr; Arah Serang
        </span>

        {/* Kotak penalti & gawang tepat di tengah bawah */}
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 h-[27%] w-[58%] -translate-x-1/2 rounded-t-md border-l border-r border-t border-white/45" />
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 h-[12%] w-[30%] -translate-x-1/2 rounded-t-sm border-l border-r border-t border-white/60 bg-white/5" />
        <div className="pointer-events-none absolute bottom-0 left-1/2 flex h-3 w-[22%] -translate-x-1/2 items-center justify-center rounded-t border-l-2 border-r-2 border-t-2 border-white/90 bg-white/20">
          <span className="text-[7px] font-black uppercase tracking-wider text-white/90">
            Gawang
          </span>
        </div>

        {/* 7 Titik Posisi Formasi 1-3-2-1 */}
        {FORMATION_1321_SLOTS.map((meta) => {
          const occupant = occupancyMap.get(`${selectedTeam}:${meta.slot}`);
          const isMySavedSlot =
            myCurrentTeam === selectedTeam && myCurrentSlot === meta.slot;
          const isAutoGK = meta.slot === 0;
          const isSelected = !isAutoGK && selectedSlot === meta.slot;
          const isBlocked = Boolean(!isAutoGK && occupant && !isMySavedSlot);
          const isDisabled = disabled || isAutoGK || isBlocked;

          let nodeClasses =
            'border-dashed border-white/75 bg-emerald-950/65 text-white hover:scale-105 hover:border-white hover:bg-emerald-900/90';
          if (isAutoGK) {
            nodeClasses =
              selectedTeam === 'A'
                ? 'cursor-not-allowed border-solid border-emerald-200 bg-emerald-400/95 text-slate-950 shadow-md'
                : 'cursor-not-allowed border-solid border-purple-200 bg-purple-500/95 text-white shadow-md';
          } else if (isSelected) {
            nodeClasses =
              teamAccent === 'orange'
                ? 'scale-105 border-solid border-orange-300 bg-orange-500 text-white shadow-lg shadow-orange-500/40 ring-2 ring-orange-200/80'
                : 'scale-105 border-solid border-sky-200 bg-sky-500 text-white shadow-lg shadow-sky-500/40 ring-2 ring-sky-200/80';
          } else if (isMySavedSlot) {
            nodeClasses =
              'border-solid border-emerald-300 bg-emerald-500/90 text-slate-950 shadow-md';
          } else if (occupant?.status === 'approved') {
            nodeClasses =
              'border-solid border-slate-500/90 bg-slate-900/90 text-slate-200';
          } else if (occupant?.status === 'pending_acc') {
            nodeClasses =
              'border-solid border-amber-400/75 bg-amber-950/90 text-amber-200';
          }

          return (
            <button
              key={meta.slot}
              type="button"
              disabled={isDisabled}
              onClick={() => { if (!isAutoGK) onSelectSlot(selectedTeam, meta.slot); }}
              style={{ left: `${meta.xPct}%`, top: `${meta.yPct}%` }}
              title={
                isAutoGK
                  ? 'GK diisi otomatis oleh AI (tidak bisa dipilih)'
                  : isBlocked
                  ? occupant?.status === 'approved'
                    ? `${meta.label} sudah terisi (#${occupant.jerseyNumber ?? '-'} ${occupant.playerLabel})`
                    : `${meta.label} sedang dipesan pendaftar lain`
                  : `Pilih ${meta.label} (${meta.code})`
              }
              className={`absolute flex min-h-[52px] w-[70px] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-2xl border-2 px-1 py-1 text-center transition disabled:cursor-not-allowed sm:w-[78px] ${nodeClasses}`}
            >
              <span className="flex items-center gap-0.5 text-[11px] font-black leading-none tracking-wide">
                {isSelected ? (
                  <Check className="h-3 w-3" />
                ) : isBlocked ? (
                  <Lock className="h-2.5 w-2.5" />
                ) : (
                  <Plus className="h-2.5 w-2.5 opacity-80" />
                )}
                <span>{meta.code}</span>
              </span>
              <span className="mt-1 max-w-full truncate text-[9px] font-bold leading-tight opacity-95">
                {isSelected
                  ? 'Pilihanmu'
                  : isMySavedSlot
                    ? 'Posismu'
                    : occupant?.status === 'approved'
                      ? `${occupant.jerseyNumber ? `#${occupant.jerseyNumber} ` : ''}${occupant.playerLabel}`
                      : occupant?.status === 'pending_acc'
                        ? 'Dipesan'
                        : meta.slot === 0
                          ? 'Tengah'
                          : 'Kosong'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Legenda singkat */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full border border-dashed border-white/80 bg-emerald-900" />
          Kosong
        </span>
        <span className="inline-flex items-center gap-1">
          <span className={`h-2.5 w-2.5 rounded-full ${teamAccent === 'orange' ? 'bg-orange-500' : 'bg-sky-500'}`} />
          Pilihanmu
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full border border-slate-500 bg-slate-900" />
          Terisi (ACC)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full border border-amber-400/80 bg-amber-950" />
          Dipesan
        </span>
      </div>
    </div>
  );
}