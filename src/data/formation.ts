export type FormationSlotIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface FormationSlotMeta {
  slot: FormationSlotIndex;
  code: 'GK' | 'LB' | 'CB' | 'RB' | 'LM' | 'RM' | 'ST';
  label: string;
  role: 'kiper' | 'inti';
  xPct: number;
  yPct: number;
}

// Formasi 7 vs 7 (1-3-2-1):
// 0 = GK tepat di tengah mulut gawang
// 1..3 = 3 Bek (LB, CB, RB)
// 4..5 = 2 Gelandang (LM, RM)
// 6 = 1 Striker (ST)
export const FORMATION_1321_SLOTS: readonly FormationSlotMeta[] = [
  { slot: 0, code: 'GK', label: 'Kiper', role: 'kiper', xPct: 50, yPct: 84 },
  { slot: 1, code: 'LB', label: 'Bek Kiri', role: 'inti', xPct: 18, yPct: 63 },
  { slot: 2, code: 'CB', label: 'Bek Tengah', role: 'inti', xPct: 50, yPct: 66 },
  { slot: 3, code: 'RB', label: 'Bek Kanan', role: 'inti', xPct: 82, yPct: 63 },
  { slot: 4, code: 'LM', label: 'Gelandang Kiri', role: 'inti', xPct: 30, yPct: 40 },
  { slot: 5, code: 'RM', label: 'Gelandang Kanan', role: 'inti', xPct: 70, yPct: 40 },
  { slot: 6, code: 'ST', label: 'Striker', role: 'inti', xPct: 50, yPct: 17 },
];

export const OUTFIELD_1321_SLOTS: readonly FormationSlotMeta[] =
  FORMATION_1321_SLOTS.filter((slot) => slot.slot !== 0);

export function getSlotMeta(slot?: number | null): FormationSlotMeta | null {
  if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 0 || slot > 6) {
    return null;
  }
  return FORMATION_1321_SLOTS[slot] ?? null;
}

export function getRoleFromSlot(slot: number): 'kiper' | 'inti' {
  return slot === 0 ? 'kiper' : 'inti';
}