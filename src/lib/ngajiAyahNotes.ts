export type NgajiAyahAnnotationColor = 'red' | 'green';

export interface NgajiAyahAnnotation {
  id: string;
  sessionId: string;
  roomCode: string;
  pageNumber: number;
  surahNumber: number;
  ayahNumber: number;
  surahName: string;
  color: NgajiAyahAnnotationColor;
  tags: string[];
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaveAyahAnnotationInput {
  pageNumber: number;
  surahNumber: number;
  ayahNumber: number;
  surahName: string;
  color: NgajiAyahAnnotationColor;
  tags: string[];
  note: string;
}

export const RED_TAHSIN_TAGS = [
  'Tajwid',
  'Makhraj',
  'Mad',
  'Ghunnah',
  'Waqaf',
  'Ulangi',
] as const;

export const GREEN_TAHSIN_TAGS = [
  'Baik',
  'Tepat',
  'Lancar',
  'Mutqin',
] as const;

export function mapAyahAnnotationRow(row: Record<string, unknown>): NgajiAyahAnnotation {
  return {
    id: String(row.id ?? ''),
    sessionId: String(row.session_id ?? ''),
    roomCode: String(row.room_code ?? ''),
    pageNumber: Number(row.page_number ?? 1),
    surahNumber: Number(row.surah_number ?? 1),
    ayahNumber: Number(row.ayah_number ?? 1),
    surahName: String(row.surah_name ?? ''),
    color: row.color === 'green' ? 'green' : 'red',
    tags: Array.isArray(row.tags)
      ? row.tags.map((item) => String(item)).filter(Boolean)
      : [],
    note: String(row.note ?? ''),
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? row.created_at ?? ''),
  };
}