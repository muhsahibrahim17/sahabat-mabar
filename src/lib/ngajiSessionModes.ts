import type { NgajiSessionType } from '../types/mabar';

export interface NgajiSessionModeMeta {
  id: NgajiSessionType;
  label: string;
  shortBadge: string;
  ustadzTitle: string;
  ustadzBadge: string;
  description: string;
  autoAdvanceAllowed: boolean;
  isOneWay: boolean;
  showsNotesPanel: boolean;
  allowsHafalanBlur: boolean;
}

export const NGAJI_SESSION_MODES: Record<NgajiSessionType, NgajiSessionModeMeta> = {
  tadarus: {
    id: 'tadarus',
    label: 'Tadarus Bersama',
    shortBadge: 'Tadarus',
    ustadzTitle: 'Ustadz Pemimpin Tadarus',
    ustadzBadge: 'PEMIMPIN TADARUS',
    description: 'Giliran baca otomatis bergantian, mendukung auto +1 halaman.',
    autoAdvanceAllowed: true,
    isOneWay: false,
    showsNotesPanel: false,
    allowsHafalanBlur: false,
  },
  tahsin: {
    id: 'tahsin',
    label: 'Tahsin & Tajwid',
    shortBadge: 'Tahsin',
    ustadzTitle: 'Ustadz Pembimbing Tahsin',
    ustadzBadge: 'PEMBIMBING TAHSIN',
    description: 'Mic 2 arah Ustadz + 1 santri aktif, auto +1 halaman dimatikan, ada catatan koreksi tajwid.',
    autoAdvanceAllowed: false,
    isOneWay: false,
    showsNotesPanel: true,
    allowsHafalanBlur: false,
  },
  setoran: {
    id: 'setoran',
    label: 'Setoran Hafalan',
    shortBadge: 'Setoran',
    ustadzTitle: 'Ustadz Penerima Setoran',
    ustadzBadge: 'PENERIMA SETORAN',
    description: 'Mic 2 arah Ustadz + 1 santri penyetor, status penilaian setoran, plus opsi samarkan ayat.',
    autoAdvanceAllowed: false,
    isOneWay: false,
    showsNotesPanel: true,
    allowsHafalanBlur: true,
  },
  kajian: {
    id: 'kajian',
    label: 'Kajian Singkat',
    shortBadge: 'Kajian • 1 Arah',
    ustadzTitle: 'Ustadz Pemateri Kajian',
    ustadzBadge: 'PEMATERI KAJIAN',
    description: 'Satu arah penuh — mic semua jamaah dikunci otomatis di server, hanya Admin & Ustadz Pemateri yang berbicara.',
    autoAdvanceAllowed: false,
    isOneWay: true,
    showsNotesPanel: true,
    allowsHafalanBlur: false,
  },
};

export function normalizeNgajiSessionType(raw?: string | null): NgajiSessionType {
  if (raw === 'tahsin' || raw === 'setoran' || raw === 'kajian') return raw;
  return 'tadarus';
}

export function getNgajiSessionModeMeta(raw?: string | null): NgajiSessionModeMeta {
  return NGAJI_SESSION_MODES[normalizeNgajiSessionType(raw)];
}