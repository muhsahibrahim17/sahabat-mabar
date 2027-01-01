export interface RngCarrier {
  rngState: number;
}

export function normalizeSeed(seed: number | undefined): number {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) return 20270101;
  return (Math.floor(seed) >>> 0) || 1;
}

export function nextSeededRandom(carrier: RngCarrier): number {
  let t = (carrier.rngState = (carrier.rngState + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}