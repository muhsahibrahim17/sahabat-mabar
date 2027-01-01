import type {
  ArenaSurfaceKind,
  CoreParticipantInput,
  ShoutCategory,
  TeamSide,
} from './types.ts';
import { nextSeededRandom, type RngCarrier } from './rng.ts';

export const BOT_NAMES = [
  'Bayu', 'Asep', 'Dika', 'Gilang', 'Rizky', 'Fajar', 'Bima', 'Bagas', 'Tegar', 'Dimas', 'Ardi',
  'Rama', 'Hendra', 'Yoga', 'Ilham', 'Agus', 'Joko', 'Andi', 'Doni', 'Wahyu', 'Eko', 'Surya',
];

export const SHOUT_LINES: Record<ShoutCategory, string[]> = {
  pass: ['Oper sini, kosong!', 'Ayo oper, aku lari nih!', 'Bagi bolanya!', 'Sini, oper!'],
  warn: ['Awas lawan!', 'Awas belakang!', 'Press! Press!', 'Tutup ruang!', 'Jaga kiri!'],
  dribble_long: [
    'Jangan kebanyakan gocek!',
    'Woy, oper woy!',
    'Cepet lepas bolanya!',
    'Jangan egois bro!',
  ],
  ouch: ['Aduh!', 'Yah, meleset!', 'Duh, kena tekel!', 'Waduh, kesenggol!', 'Aduh, telat!'],
  power_shot: ['Tembak langsung!', 'Sikat!', 'Rasakan ini!', 'Tendangan kampung!'],
  goal: ['Goooool!', 'Masuuuk!', 'Gol cantik!'],
  post: ['Aduh, kena tiang!', 'Yaah, tipis banget!'],
};

export function pickShoutLine(carrier: RngCarrier, category: ShoutCategory): string {
  const pool = SHOUT_LINES[category];
  return pool[Math.floor(nextSeededRandom(carrier) * pool.length)];
}

export function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.min(1, Math.max(0, t));
}

export function getHomeCoords(
  team: 'A' | 'B',
  idx: number,
  total: number,
  halfW: number,
  halfD: number,
  kind: ArenaSurfaceKind,
): { x: number; z: number } {
  const dir = team === 'A' ? -1 : 1;

  if (kind === 'community') {
    const angle = (idx / Math.max(1, total)) * Math.PI + (team === 'A' ? Math.PI * 0.5 : -Math.PI * 0.5);
    const rad = Math.min(halfW, halfD) * 0.52;
    return { x: Math.cos(angle) * rad, z: Math.sin(angle) * rad };
  }
  if (kind === 'court') {
    const xPos = dir * (halfW * (idx < 2 ? 0.36 : 0.68));
    const spread = total <= 1 ? 0 : (idx % 2 === 0 ? -1 : 1) * halfD * 0.42;
    return { x: xPos, z: spread };
  }
  if (kind === 'football' && total === 7) {
    // Formasi 1-3-2-1: GK (tengah gawang) - LB/CB/RB - LM/RM - ST
    const side = team === 'A' ? 1 : -1;
    const slots: Array<[number, number]> = [
      [halfW - 1.15, 0],
      [halfW * 0.62, side * -halfD * 0.54],
      [halfW * 0.66, 0],
      [halfW * 0.62, side * halfD * 0.54],
      [halfW * 0.34, side * -halfD * 0.36],
      [halfW * 0.34, side * halfD * 0.36],
      [halfW * 0.12, 0],
    ];
    const [sx, sz] = slots[Math.min(idx, slots.length - 1)];
    return { x: dir * sx, z: sz };
  }

  if (idx === 0) return { x: dir * (halfW - 1.15), z: 0 };

  const outfieldIdx = idx - 1;
  const outfieldTotal = Math.max(1, total - 1);
  const cols = outfieldTotal <= 3 ? 1 : outfieldTotal <= 7 ? 2 : 3;
  const col = outfieldIdx % cols;
  const idxInCol = Math.floor(outfieldIdx / cols);
  const countInCol = Math.floor((outfieldTotal - 1 - col) / cols) + 1;

  const depthFracs =
    cols === 1 ? [0.34] : cols === 2 ? [0.56, 0.2] : [0.68, 0.4, 0.14];
  const xDist = halfW * depthFracs[Math.min(col, depthFracs.length - 1)];
  const zMaxFrac = Math.min(0.72, 0.34 + outfieldTotal * 0.048);
  const zSpread =
    countInCol <= 1
      ? 0
      : -halfD * zMaxFrac + (idxInCol / (countInCol - 1)) * (halfD * zMaxFrac * 2);
  return { x: dir * xDist, z: zSpread };
}

export function allocateTeamSlots(
  cap: number,
  humanList: CoreParticipantInput[],
  hasKeeperSlot: boolean,
): Array<CoreParticipantInput | null> {
  const slotHumans: Array<CoreParticipantInput | null> = new Array(cap).fill(null);
  if (hasKeeperSlot) {
    // Kiper (slot 0) selalu AUTO AI — pemain manusia hanya mengisi slot outfield 1..6
    const remaining: CoreParticipantInput[] = [];
    for (const h of humanList) {
      const s = h.preferredSlot;
      if (
        typeof s === 'number' &&
        Number.isInteger(s) &&
        s >= 1 &&
        s < cap &&
        slotHumans[s] === null
      ) {
        slotHumans[s] = h;
      } else {
        remaining.push(h);
      }
    }
    let nextIdx = 1;
    for (const h of remaining) {
      while (nextIdx < cap && slotHumans[nextIdx] !== null) nextIdx += 1;
      if (nextIdx < cap) {
        slotHumans[nextIdx] = h;
        nextIdx += 1;
      }
    }
  } else {
    for (let i = 0; i < Math.min(cap, humanList.length); i += 1) {
      slotHumans[i] = humanList[i];
    }
  }
  return slotHumans;
}

export function getTeamCapacities(
  kind: ArenaSurfaceKind,
  maxSlots: number,
): { cappedTotal: number; capA: number; capB: number } {
  const cappedTotal = kind === 'football' ? 14 : Math.max(2, Math.min(14, maxSlots));
  const capA = Math.ceil(cappedTotal / 2);
  const capB = Math.max(1, cappedTotal - capA);
  return { cappedTotal, capA, capB };
}

export function filterTeamParticipants(
  tickets: CoreParticipantInput[],
  team: TeamSide,
  cap: number,
  hasKeeperSlot: boolean,
): CoreParticipantInput[] {
  const maxHuman = hasKeeperSlot ? Math.max(0, cap - 1) : cap;
  return tickets.filter((t) => t.preferredTeam === team).slice(0, maxHuman);
}