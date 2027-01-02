import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BookMarked,
  CheckCircle2,
  ClipboardList,
  MessageSquarePlus,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getNgajiSessionModeMeta } from '../../lib/ngajiSessionModes';
import type { NgajiSessionType } from '../../types/mabar';

interface NgajiNoteRow {
  id: string;
  session_id: string;
  room_code: string;
  note_type: 'tahsin' | 'setoran' | 'kajian';
  target_ticket_code: string | null;
  status_label: string | null;
  tags: string[] | null;
  page_number: number | null;
  content: string;
  created_at: string;
}

export interface NgajiSessionModePanelProps {
  sessionId: string;
  roomCode: string;
  sessionType: NgajiSessionType;
  currentPage: number;
  isModerator: boolean;
  showRealNames?: boolean;
  approvedTickets: Array<{
    ticketCode: string;
    playerName: string;
    participantGender?: 'L' | 'P';
  }>;
  activeReaderTicketCode: string | null;
  myTicketCode: string | null;
  getAnonLabel: (ticketCode: string, gender?: 'L' | 'P') => string;
  onNotify?: (msg: string) => void;
  compact?: boolean;
}

const TAHSIN_TAGS = ['Tajwid', 'Makhraj', 'Mad', 'Ghunnah', 'Waqaf', 'Ulangi', 'Baik'];
const SETORAN_STATUSES = ['Lancar', 'Kurang Lancar', 'Ulangi'] as const;
const SETORAN_TAGS = ['Ayat Tertukar', 'Lupa Awal', 'Salah Harakat', 'Tajwid', 'Mutqin'];
const KAJIAN_TAGS = ['Tema', 'Dalil', 'Faidah', 'Kesimpulan'];

function formatNoteTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function NgajiSessionModePanel({
  sessionId,
  roomCode,
  sessionType,
  currentPage,
  isModerator,
  showRealNames = false,
  approvedTickets,
  activeReaderTicketCode,
  myTicketCode,
  getAnonLabel,
  onNotify,
  compact = false,
}: NgajiSessionModePanelProps) {
  const modeMeta = getNgajiSessionModeMeta(sessionType);
  const activeNoteType =
    sessionType === 'tahsin' || sessionType === 'setoran' || sessionType === 'kajian'
      ? sessionType
      : null;

  const [notes, setNotes] = useState<NgajiNoteRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [content, setContent] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [statusLabel, setStatusLabel] = useState<string>('Lancar');
  const [targetCode, setTargetCode] = useState<string>(activeReaderTicketCode ?? '');

  useEffect(() => {
    if (activeNoteType === 'kajian') {
      setTargetCode('');
      return;
    }
    if (activeReaderTicketCode) {
      setTargetCode(activeReaderTicketCode);
    }
  }, [activeNoteType, activeReaderTicketCode]);

  useEffect(() => {
    setSelectedTags([]);
  }, [activeNoteType]);

  const ticketMap = useMemo(() => {
    const map = new Map<
      string,
      { ticketCode: string; playerName: string; participantGender?: 'L' | 'P' }
    >();
    approvedTickets.forEach((t) => map.set(t.ticketCode, t));
    return map;
  }, [approvedTickets]);

  const describeTicket = useCallback(
    (code: string | null): string => {
      if (!code) {
        return activeNoteType === 'kajian' ? 'Semua Jamaah' : 'Catatan Umum';
      }
      const item = ticketMap.get(code);
      const anon = getAnonLabel(code, item?.participantGender);
      if (showRealNames && item?.playerName) {
        return `${item.playerName} (${anon})`;
      }
      if (!showRealNames && myTicketCode && code === myTicketCode) {
        return `Anda (${anon})`;
      }
      return anon;
    },
    [activeNoteType, getAnonLabel, myTicketCode, showRealNames, ticketMap],
  );

  const fetchNotes = useCallback(async () => {
    if (!supabase || !activeNoteType || !sessionId) {
      setNotes([]);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from('ngaji_notes')
      .select(
        'id,session_id,room_code,note_type,target_ticket_code,status_label,tags,page_number,content,created_at',
      )
      .eq('session_id', sessionId)
      .eq('note_type', activeNoteType)
      .order('created_at', { ascending: false })
      .limit(30);
    setLoading(false);

    if (error) {
      if (/ngaji_notes|does not exist|schema cache/i.test(error.message)) {
        setMigrationMissing(true);
      }
      return;
    }
    setMigrationMissing(false);
    setNotes((data ?? []) as NgajiNoteRow[]);
  }, [activeNoteType, sessionId]);

  useEffect(() => {
    void fetchNotes();
  }, [fetchNotes]);

  useEffect(() => {
    if (!supabase || !activeNoteType || !sessionId) return;
    const client = supabase;
    const channel = client
      .channel(`ngaji-notes-${sessionId}-${activeNoteType}-${roomCode}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ngaji_notes',
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          void fetchNotes();
        },
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [activeNoteType, fetchNotes, roomCode, sessionId]);

  if (!activeNoteType) return null;

  const availableTags =
    activeNoteType === 'tahsin'
      ? TAHSIN_TAGS
      : activeNoteType === 'setoran'
        ? SETORAN_TAGS
        : KAJIAN_TAGS;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isModerator || !supabase) return;
    const trimmed = content.trim();
    if (!trimmed) {
      onNotify?.('Isi catatan terlebih dahulu.');
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc('ngaji_add_note', {
      p_session_id: sessionId,
      p_note_type: activeNoteType,
      p_target_ticket_code:
        activeNoteType === 'kajian' ? null : targetCode || null,
      p_status_label: activeNoteType === 'setoran' ? statusLabel : null,
      p_tags: selectedTags,
      p_page_number:
        activeNoteType === 'kajian'
          ? null
          : Math.min(604, Math.max(1, currentPage)),
      p_content: trimmed,
    });
    setSaving(false);

    if (error) {
      if (/ngaji_add_note|does not exist|schema cache/i.test(error.message)) {
        setMigrationMissing(true);
      }
      onNotify?.(error.message || 'Gagal menyimpan catatan.');
      return;
    }

    setContent('');
    setSelectedTags([]);
    onNotify?.(
      activeNoteType === 'kajian'
        ? 'Poin kajian dibagikan ke semua jamaah.'
        : activeNoteType === 'setoran'
          ? 'Nilai & catatan setoran tersimpan.'
          : 'Catatan koreksi tahsin tersimpan.',
    );
    void fetchNotes();
  };

  const handleDelete = async (noteId: string) => {
    if (!isModerator || !supabase) return;
    const { error } = await supabase.rpc('ngaji_delete_note', {
      p_note_id: noteId,
    });
    if (error) {
      onNotify?.(error.message || 'Gagal menghapus catatan.');
      return;
    }
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    onNotify?.('Catatan dihapus.');
  };

  const headerTitle =
    activeNoteType === 'tahsin'
      ? 'Catatan Koreksi Tahsin'
      : activeNoteType === 'setoran'
        ? 'Catatan & Nilai Setoran Hafalan'
        : 'Tema, Dalil & Poin Kajian';

  const statusBadgeClass = (label: string | null) => {
    if (label === 'Lancar') {
      return 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200';
    }
    if (label === 'Kurang Lancar') {
      return 'border-amber-400/50 bg-amber-500/20 text-amber-200';
    }
    if (label === 'Ulangi') {
      return 'border-rose-400/50 bg-rose-500/20 text-rose-200';
    }
    return 'border-slate-700 bg-slate-800 text-slate-200';
  };

  return (
    <section
      className={`rounded-2xl border ${
        activeNoteType === 'kajian'
          ? 'border-sky-500/35 bg-[#0e1722]'
          : activeNoteType === 'setoran'
            ? 'border-amber-500/35 bg-[#191610]'
            : 'border-emerald-500/35 bg-[#101c1a]'
      } ${compact ? 'p-4' : 'p-5'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {activeNoteType === 'tahsin' && (
            <MessageSquarePlus className="h-4 w-4 text-emerald-400" />
          )}
          {activeNoteType === 'setoran' && (
            <ClipboardList className="h-4 w-4 text-amber-400" />
          )}
          {activeNoteType === 'kajian' && (
            <Radio className="h-4 w-4 text-sky-400" />
          )}
          <div>
            <h3 className="text-sm font-black text-white">{headerTitle}</h3>
            <p className="text-[11px] text-slate-400">{modeMeta.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-[#0b0f17] px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
            <ShieldCheck className="h-3 w-3 text-emerald-400" />
            <span>
              {activeNoteType === 'kajian'
                ? 'Terbuka untuk jamaah'
                : 'Privat santri & Ustadz'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void fetchNotes()}
            title="Muat ulang catatan"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-emerald-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {!supabase && (
        <p className="mt-3 rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2 text-xs text-slate-400">
          Koneksi Supabase belum aktif. Catatan live membutuhkan login online.
        </p>
      )}

      {supabase && migrationMissing && (
        <p className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Jalankan migrasi SQL <strong>009_ngaji_session_modes.sql</strong> di
          Supabase SQL Editor untuk mengaktifkan penyimpanan catatan live.
        </p>
      )}

      {isModerator && supabase && !migrationMissing && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-3 space-y-2.5 rounded-xl border border-slate-800 bg-[#0b1014] p-3.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            {activeNoteType !== 'kajian' && (
              <select
                value={targetCode}
                onChange={(e) => setTargetCode(e.target.value)}
                aria-label="Pilih santri penerima catatan"
                className="h-9 min-w-[190px] flex-1 rounded-lg border border-slate-700 bg-[#131a26] px-2.5 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
              >
                <option value="">Catatan Umum Halaqah (semua jamaah)</option>
                {approvedTickets.map((t) => (
                  <option key={t.ticketCode} value={t.ticketCode}>
                    {describeTicket(t.ticketCode)}
                  </option>
                ))}
              </select>
            )}

            {activeNoteType === 'setoran' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {SETORAN_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusLabel(st)}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition ${
                      statusLabel === st
                        ? statusBadgeClass(st)
                        : 'border-slate-700 bg-[#131a26] text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    {st === 'Lancar' && <CheckCircle2 className="h-3 w-3" />}
                    <span>{st}</span>
                  </button>
                ))}
              </div>
            )}

            {activeNoteType !== 'kajian' && (
              <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#131a26] px-2.5 text-[11px] font-bold text-emerald-300">
                <BookMarked className="h-3 w-3" />
                <span>Hal. {currentPage}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {availableTags.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                    active
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700 bg-[#131a26] text-slate-400 hover:border-slate-500'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={1000}
              placeholder={
                activeNoteType === 'tahsin'
                  ? 'Contoh: Ayat 4 idgham bighunnah kurang ditahan 2 harakat, ulangi dari awal ayat.'
                  : activeNoteType === 'setoran'
                    ? 'Contoh: Al-Mulk 1-10 lancar, perhatikan harakat akhir ayat 6.'
                    : 'Tulis tema kajian, dalil ayat/hadits, atau poin ringkasan untuk jamaah...'
              }
              className="flex-1 resize-none rounded-xl border border-slate-700 bg-[#131a26] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={saving || !content.trim()}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 self-end rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : activeNoteType === 'kajian'
                    ? 'Bagikan'
                    : activeNoteType === 'setoran'
                      ? 'Simpan Nilai'
                      : 'Kirim Koreksi'}
              </span>
            </button>
          </div>
        </form>
      )}

      {!migrationMissing && (
        <div className="mt-3 space-y-2">
          {notes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 bg-[#0b1014]/60 px-3 py-3 text-center text-xs text-slate-400">
              {activeNoteType === 'kajian'
                ? 'Belum ada tema atau poin kajian yang dibagikan Ustadz Pemateri.'
                : activeNoteType === 'setoran'
                  ? 'Belum ada catatan penilaian setoran untuk Anda.'
                  : 'Belum ada catatan koreksi tahsin untuk Anda.'}
            </p>
          ) : (
            notes.map((n) => (
              <div
                key={n.id}
                className="rounded-xl border border-slate-800 bg-[#0b1014] px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold text-white">
                      {describeTicket(n.target_ticket_code)}
                    </span>
                    {n.status_label && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(n.status_label)}`}
                      >
                        {n.status_label}
                      </span>
                    )}
                    {n.page_number && (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                        Hal. {n.page_number}
                      </span>
                    )}
                    {(n.tags ?? []).map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-500">
                      {formatNoteTime(n.created_at)}
                    </span>
                    {isModerator && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(n.id)}
                        title="Hapus catatan"
                        className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                  {n.content}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}