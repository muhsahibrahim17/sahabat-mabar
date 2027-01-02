import { supabase } from '../../lib/supabase';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  CheckCircle2,
  Heart,
  Mic,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Trash2,
  UserPlus,
  Users,
  XCircle, BookOpen, Clock, Crown, Pause, Plus } from 'lucide-react';
import {
  addSimulatedTicket,
  deleteTicket,
  formatRupiah,
  saveSession,
  toggleParticipantGender,
  updateNgajiTurnState,
  updateTicketStatus,
} from '../../lib/mabarStore';
import { syncNgajiVoiceTurn } from '../../lib/ngajiVoice';
import type {
  MabarSession,
  NgajiSessionType,
  ParticipantTicket,
  SessionStatus,
} from '../../types/mabar';
import { getNgajiSessionModeMeta } from '../../lib/ngajiSessionModes';
import { NgajiSessionModePanel } from './NgajiSessionModePanel';

interface NgajiAdminSectionProps {
  session: MabarSession;
  tickets: ParticipantTicket[];
  onNotify?: (message: string) => void;
}

const SESSION_TYPE_LABELS: Array<{ id: NgajiSessionType; label: string }> = [
  { id: 'tadarus', label: 'Tadarus Bersama' },
  { id: 'tahsin', label: 'Tahsin & Tajwid' },
  { id: 'setoran', label: 'Setoran Hafalan' },
  { id: 'kajian', label: 'Kajian Singkat' },
];

const STATUS_OPTIONS: Array<{ id: SessionStatus; label: string }> = [
  { id: 'unscheduled', label: 'Ditutup (Belum Dijadwalkan)' },
  { id: 'open_registration', label: 'Buka Pendaftaran Jamaah' },
  { id: 'checkin_10m', label: 'Check-In 10 Menit' },
  { id: 'playing', label: 'Halaqah Berlangsung (LIVE)' },
  { id: 'finished', label: 'Selesai' },
];

function toDatetimeLocal(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function NgajiAdminSection({
  session,
  tickets,
  onNotify,
}: NgajiAdminSectionProps) {
  const [title, setTitle] = useState(session.title);
  const [roomCode, setRoomCode] = useState(session.roomCode);
  const [scheduledLabel, setScheduledLabel] = useState(session.scheduledLabel);
  const [kickoffLocal, setKickoffLocal] = useState(() =>
    toDatetimeLocal(session.kickoffAt),
  );
  const [maxSlots, setMaxSlots] = useState(String(session.maxSlots));
  const [status, setStatus] = useState<SessionStatus>(session.status);
  const [sessionType, setSessionType] = useState<NgajiSessionType>(
    session.ngajiSessionType ?? 'tadarus',
  );
  const [target, setTarget] = useState(session.ngajiTarget ?? '');
  const [ustadzName, setUstadzName] = useState(
    session.ngajiUstadzName ?? 'Ustadz',
  );
  const [bookmark, setBookmark] = useState(session.ngajiBookmark ?? '');
  const [note, setNote] = useState(session.refereeNote ?? '');
  const [filter, setFilter] = useState<'all' | 'pending_acc' | 'approved' | 'rejected'>('all');

  useEffect(() => {
    setTitle(session.title);
    setRoomCode(session.roomCode);
    setScheduledLabel(session.scheduledLabel);
    setKickoffLocal(toDatetimeLocal(session.kickoffAt));
    setMaxSlots(String(session.maxSlots));
    setStatus(session.status);
    setSessionType(session.ngajiSessionType ?? 'tadarus');
    setTarget(session.ngajiTarget ?? '');
    setUstadzName(session.ngajiUstadzName ?? 'Ustadz');
    setBookmark(session.ngajiBookmark ?? '');
    setNote(session.refereeNote ?? '');
  }, [session]);

  const approvedQueue = useMemo(() => {
    return tickets
      .filter((t) => t.status === 'approved')
      .slice()
      .sort((a, b) => {
        const oa = a.ngajiTurnOrder ?? 9999;
        const ob = b.ngajiTurnOrder ?? 9999;
        if (oa !== ob) return oa - ob;
        const ca = a.checkedInAt ? 0 : 1;
        const cb = b.checkedInAt ? 0 : 1;
        if (ca !== cb) return ca - cb;
        return a.createdAt.localeCompare(b.createdAt);
      });
  }, [tickets]);

  const stats = useMemo(() => {
    const pending = tickets.filter((t) => t.status === 'pending_acc').length;
    const ikhwan = approvedQueue.filter((t) => (t.participantGender ?? 'L') === 'L').length;
    const akhwat = approvedQueue.filter((t) => t.participantGender === 'P').length;
    const showSatir = ikhwan > 0 && akhwat > 0;
    return {
      pending,
      approved: approvedQueue.length,
      ikhwan,
      akhwat,
      showSatir,
    };
  }, [tickets, approvedQueue]);

  const activeReader = useMemo(
    () =>
      approvedQueue.find(
        (t) => t.ticketCode === session.ngajiCurrentTicketCode,
      ) ?? null,
    [approvedQueue, session.ngajiCurrentTicketCode],
  );

  const filteredTickets = useMemo(() => {
    if (filter === 'all') return tickets;
    return tickets.filter((t) => t.status === filter);
  }, [tickets, filter]);

  const notify = (msg: string) => onNotify?.(msg);

  const handleSaveSchedule = () => {
    const parsedSlots = Math.min(40, Math.max(2, Number(maxSlots) || 24));
    const nextRoomCode = (roomCode.trim().toUpperCase() || 'NGJ01').replace(/\s+/g, '');
    const kickoffIso = kickoffLocal
      ? new Date(kickoffLocal).toISOString()
      : '';
    saveSession({
      ...session,
      gameId: 'ngaji',
      title: title.trim() || 'Halaqah Mengaji Bersama',
      roomCode: nextRoomCode,
      scheduledLabel: scheduledLabel.trim(),
      kickoffAt: kickoffIso,
      basePrice: 0,
      maxSlots: parsedSlots,
      teamAName: 'Ikhwan',
      teamBName: 'Akhwat',
      status,
      ngajiSessionType: sessionType,
      ngajiTarget: target.trim(),
      ngajiUstadzName: ustadzName.trim() || 'Ustadz',
      ngajiBookmark: bookmark.trim(),
      refereeNote: note.trim(),
    });
    void syncNgajiVoiceTurn(
      nextRoomCode,
      session.ngajiCurrentTicketCode ?? null,
      session.ngajiUstadzTicketCode ?? null,
      sessionType,
    );
    const savedMeta = getNgajiSessionModeMeta(sessionType);
    notify(
      savedMeta.isOneWay
        ? 'Mode Kajian aktif: mic jamaah dikunci satu arah.'
        : `Pengaturan ${savedMeta.label} disimpan.`,
    );
  };

  const handleSaveBookmark = () => {
    saveSession({
      ...session,
      ngajiBookmark: bookmark.trim(),
    });
    notify('Catatan ayat terakhir diperbarui.');
  };

  const handlePickReader = (ticketCode: string) => {
    if (getNgajiSessionModeMeta(session.ngajiSessionType).isOneWay) {
      notify('Mode Kajian bersifat satu arah — hanya Admin & Ustadz Pemateri yang berbicara.');
      return;
    }
    saveSession({
      ...session,
      ngajiCurrentTicketCode: ticketCode,
      ngajiTurnStartedAt: new Date().toISOString(),
    });
    updateNgajiTurnState(ticketCode, { ngajiTurnDone: false });
    void syncNgajiVoiceTurn(
      session.roomCode,
      ticketCode,
      undefined,
      session.ngajiSessionType ?? 'tadarus',
    );
    notify('Giliran baca & mic dipindahkan.');
  };

  const handleNextTurn = () => {
    if (approvedQueue.length === 0) {
      notify('Belum ada jamaah disetujui untuk giliran baca.');
      return;
    }
    if (activeReader) {
      updateNgajiTurnState(activeReader.ticketCode, { ngajiTurnDone: true });
    }
    const nextCandidate = approvedQueue.find(
      (t) =>
        t.ticketCode !== session.ngajiCurrentTicketCode && !t.ngajiTurnDone,
    );
    const activeModeMeta = getNgajiSessionModeMeta(session.ngajiSessionType);
    if (activeModeMeta.isOneWay) {
      notify('Mode Kajian bersifat satu arah — giliran baca jamaah dinonaktifkan.');
      return;
    }
    const autoAdvance =
      activeModeMeta.autoAdvanceAllowed &&
      Boolean(activeReader) &&
      (session.ngajiTurnMode ?? 'per_halaman') === 'per_halaman' &&
      (session.ngajiAutoAdvancePage ?? true);
    const currentPage = Math.min(604, Math.max(1, session.ngajiCurrentPage ?? 1));
    const nextPage =
      autoAdvance && currentPage < 604 ? currentPage + 1 : currentPage;

    if (nextCandidate) {
      saveSession({
        ...session,
        ngajiCurrentTicketCode: nextCandidate.ticketCode,
        ngajiTurnStartedAt: new Date().toISOString(),
        ngajiCurrentPage: nextPage,
      });
      void syncNgajiVoiceTurn(
        session.roomCode,
        nextCandidate.ticketCode,
        undefined,
        activeModeMeta.id,
      );
      notify(
        `Giliran baca: ${nextCandidate.playerName}${autoAdvance && nextPage !== currentPage ? ` • Hal. ${nextPage}` : ''}`,
      );
      return;
    }
    const first = approvedQueue[0];
    const nextRound = (session.ngajiRound ?? 1) + 1;
    approvedQueue.forEach((t, idx) => {
      updateNgajiTurnState(t.ticketCode, {
        ngajiTurnOrder: idx + 1,
        ngajiTurnDone: false,
      });
    });
    saveSession({
      ...session,
      ngajiRound: nextRound,
      ngajiCurrentTicketCode: first.ticketCode,
      ngajiTurnStartedAt: new Date().toISOString(),
      ngajiCurrentPage: nextPage,
    });
    void syncNgajiVoiceTurn(
      session.roomCode,
      first.ticketCode,
      undefined,
      activeModeMeta.id,
    );
    notify(
      `Putaran ${nextRound} dimulai dari ${first.playerName}${autoAdvance && nextPage !== currentPage ? ` • Hal. ${nextPage}` : ''}.`,
    );
  };

  const handleResetTurns = () => {
    approvedQueue.forEach((t, idx) => {
      updateNgajiTurnState(t.ticketCode, {
        ngajiTurnOrder: idx + 1,
        ngajiTurnDone: false,
      });
    });
    saveSession({
      ...session,
      ngajiRound: 1,
      ngajiCurrentTicketCode: null,
      ngajiTurnStartedAt: null,
    });
    void syncNgajiVoiceTurn(session.roomCode, null);
    notify('Urutan giliran baca direset & mic jamaah dikunci.');
  };

  const handleMoveOrder = (index: number, delta: -1 | 1) => {
    const swapIdx = index + delta;
    if (swapIdx < 0 || swapIdx >= approvedQueue.length) return;
    const reordered = approvedQueue.slice();
    const tmp = reordered[index];
    reordered[index] = reordered[swapIdx];
    reordered[swapIdx] = tmp;
    reordered.forEach((item, i) => {
      updateNgajiTurnState(item.ticketCode, { ngajiTurnOrder: i + 1 });
    });
  };

  const handleToggleUstadz = async (ticketCode: string) => {
    const isCurrentUstadz = session.ngajiUstadzTicketCode === ticketCode;
    const nextCode = isCurrentUstadz ? null : ticketCode;
    if (supabase) {
      const { error } = await supabase.rpc('ngaji_admin_set_ustadz', {
        p_session_id: session.id,
        p_ticket_code: nextCode,
      });
      if (error) {
        notify(error.message || 'Gagal mengatur Ustadz halaqah.');
        return;
      }
    }
    saveSession({
      ...session,
      ngajiUstadzTicketCode: nextCode,
    });
    const activeModeMeta = getNgajiSessionModeMeta(session.ngajiSessionType);
    void syncNgajiVoiceTurn(
      session.roomCode,
      session.ngajiCurrentTicketCode ?? null,
      nextCode,
      activeModeMeta.id,
    );
    const target = approvedQueue.find((t) => t.ticketCode === ticketCode);
    notify(
      nextCode
        ? `${target?.playerName ?? ticketCode} ditunjuk sebagai ${activeModeMeta.ustadzTitle}.`
        : `Penunjukan ${activeModeMeta.ustadzTitle} dicabut.`,
    );
  };

  const surauAliasMap = buildSurauAliasMap(
    approvedQueue,
    session.ngajiUstadzTicketCode,
  );
  const ustadzTicket = session.ngajiUstadzTicketCode
    ? approvedQueue.find((t) => t.ticketCode === session.ngajiUstadzTicketCode)
    : null;
  const ustadzDisplayLabel = ustadzTicket
    ? `${ustadzTicket.playerName} (${ustadzTicket.ticketCode})`
    : null;
  const activeModeMeta = getNgajiSessionModeMeta(session.ngajiSessionType);
  const draftModeMeta = getNgajiSessionModeMeta(sessionType);

  return (
    <div className="space-y-6">
      {/* KPI Ringkas Mengaji */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-[#111c20] p-4">
          <div className="flex items-center justify-between text-xs text-emerald-300/80">
            <span>Jamaah Disetujui</span>
            <Users className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-black text-white">
            {stats.approved}/{session.maxSlots}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Ikhwan {stats.ikhwan} • Akhwat {stats.akhwat}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-[#131a26] p-4">
          <div className="flex items-center justify-between text-xs text-amber-200/80">
            <span>Menunggu ACC Ustadz</span>
            <ShieldCheck className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-black text-white">
            {stats.pending}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Gratis • Infaq sukarela
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Tirai Sutra (Satir)</span>
            <Heart className="h-4 w-4 text-rose-300" />
          </div>
          <p className="mt-2 text-base font-black text-white">
            {stats.showSatir ? 'AKTIF Otomatis' : 'Tidak Aktif'}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {stats.showSatir
              ? 'Ada Ikhwan & Akhwat di ruang'
              : 'Hanya satu gender / kosong'}
          </p>
        </div>

        <div className="rounded-2xl border border-sky-500/30 bg-[#131a26] p-4">
          <div className="flex items-center justify-between text-xs text-sky-200/80">
            <span>Pembaca Aktif</span>
            <Mic className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 truncate text-base font-black text-white">
            {activeReader ? activeReader.playerName : 'Belum Dipilih'}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Putaran ke-{session.ngajiRound ?? 1}
          </p>
        </div>
      </div>

      {/* Form Pengaturan Jadwal Mengaji */}
      <section className="rounded-2xl border border-slate-800 bg-[#131a26] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-white">
              Pengaturan Halaqah &amp; Ustadz / Moderator
            </h2>
            <p className="text-xs text-slate-400">
              Pendaftaran gratis ({formatRupiah(0)}) tetap lewat ACC Admin — peserta diarahkan untuk berinfaq terbaik demi pengembangan komunitas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              addSimulatedTicket(session);
              notify('1 jamaah simulasi ditambahkan (menunggu ACC).');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-extrabold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>+ Simulasi Jamaah</span>
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-300">Status Sesi</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as SessionStatus)}
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-300">Jenis Sesi</span>
            <select
              value={sessionType}
              onChange={(e) =>
                setSessionType(e.target.value as NgajiSessionType)
              }
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            >
              {SESSION_TYPE_LABELS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="block text-[10px] leading-snug text-emerald-300/90">
              {draftModeMeta.ustadzTitle} • {draftModeMeta.description}
            </span>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-300">Kode Room</span>
            <input
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 font-mono text-xs font-bold uppercase text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-semibold text-slate-300">Judul Halaqah</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-300">
              Nama Ustadz / Moderator
            </span>
            <input
              value={ustadzName}
              onChange={(e) => setUstadzName(e.target.value)}
              placeholder="Contoh: Ustadz Rahmat"
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-semibold text-slate-300">
              Target Bacaan (Surah / Ayat / Juz)
            </span>
            <input
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="Contoh: QS. Al-Mulk: 1–30"
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-300">
              Kuota Jamaah (2–40)
            </span>
            <input
              type="number"
              min={2}
              max={40}
              value={maxSlots}
              onChange={(e) => setMaxSlots(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-semibold text-slate-300">Label Jadwal</span>
            <input
              value={scheduledLabel}
              onChange={(e) => setScheduledLabel(e.target.value)}
              placeholder="Sabtu, 19:30 WITA (Ba'da Isya)"
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-300">
              Waktu Mulai (Opsional)
            </span>
            <input
              type="datetime-local"
              value={kickoffLocal}
              onChange={(e) => setKickoffLocal(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs sm:col-span-3">
            <span className="font-semibold text-slate-300">
              Pesan Pembuka / Adab Halaqah
            </span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveSchedule}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
          >
            <Check className="h-4 w-4" />
            <span>Simpan Jadwal Mengaji</span>
          </button>
          <a
            href={`/room/${encodeURIComponent(session.roomCode)}`}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0b0f17] px-4 py-2.5 text-xs font-bold text-slate-200 transition hover:border-emerald-400/60 hover:text-emerald-300"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Buka Surau 3D ({session.roomCode})</span>
          </a>
        </div>
      </section>

      {/* Catatan Ayat Terakhir & Kontrol Giliran */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-5">
          <h3 className="flex items-center gap-2 text-sm font-black text-white">
            <Bookmark className="h-4 w-4 text-amber-400" />
            <span>Catatan Ayat Terakhir (Bookmark)</span>
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Tampil otomatis di ruang Surau agar sesi berikutnya tinggal melanjutkan.
          </p>
          <div className="mt-3 flex gap-2">
            <input
              value={bookmark}
              onChange={(e) => setBookmark(e.target.value)}
              placeholder="Contoh: Berhenti di QS. Al-Mulk ayat 14"
              className="flex-1 rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSaveBookmark}
              className="rounded-xl bg-amber-500 px-3.5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
            >
              Simpan
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-5">
          <h3 className="flex items-center gap-2 text-sm font-black text-white">
            <Mic className="h-4 w-4 text-emerald-400" />
            <span>Kontrol Giliran Baca &amp; Auto-Mic</span>
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Pembaca aktif: <strong className="text-white">{activeReader ? activeReader.playerName : 'Belum dipilih'}</strong> (Putaran {session.ngajiRound ?? 1}).
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleNextTurn}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              <SkipForward className="h-4 w-4" />
              <span>Giliran Berikutnya</span>
            </button>
            <button
              type="button"
              onClick={handleResetTurns}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:border-slate-500"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Putaran</span>
            </button>
          </div>
        </div>
      </section>

      {/* Kontrol Mushaf, Mode Per Halaman, Timer Sesi & Ustadz Ditunjuk */}
      <NgajiMushafTimerCard
        session={session}
        ustadzLabel={ustadzDisplayLabel}
        onRevokeUstadz={() => {
          if (session.ngajiUstadzTicketCode) {
            void handleToggleUstadz(session.ngajiUstadzTicketCode);
          }
        }}
        onNotify={notify}
      />

      {/* Antrean Urutan Baca Jamaah Disetujui */}
      <section className="rounded-2xl border border-slate-800 bg-[#131a26] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black text-white">
            {activeModeMeta.isOneWay
              ? `Daftar Jamaah (${approvedQueue.length}) — Tunjuk ${activeModeMeta.ustadzTitle}`
              : activeModeMeta.id === 'tahsin'
                ? `Urutan Giliran Tahsin (${approvedQueue.length} Santri)`
                : activeModeMeta.id === 'setoran'
                  ? `Urutan Giliran Setoran (${approvedQueue.length} Santri)`
                  : `Urutan Giliran Baca (${approvedQueue.length} Jamaah)`}
          </h3>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
            Di Surau hanya tampil: Ikhwan / Akhwat / Ustadz
          </span>
        </div>
        {approvedQueue.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            Belum ada jamaah disetujui. ACC pendaftar pada daftar di bawah.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {approvedQueue.map((item, idx) => {
              const isCurrent =
                item.ticketCode === session.ngajiCurrentTicketCode;
              const isDesignatedUstadz =
                item.ticketCode === session.ngajiUstadzTicketCode;
              const isAkhwat = item.participantGender === 'P';
              const surauAlias =
                surauAliasMap.get(item.ticketCode) ??
                (isAkhwat ? 'Akhwat' : 'Ikhwan');
              return (
                <div
                  key={item.ticketCode}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                    isCurrent
                      ? 'border-emerald-400/70 bg-emerald-500/15'
                      : isDesignatedUstadz
                        ? 'border-amber-400/50 bg-amber-500/10'
                        : 'border-slate-800 bg-[#0b0f17]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 font-mono text-[11px] font-bold text-slate-200">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-extrabold text-white">
                        {item.playerName}
                        {isDesignatedUstadz && (
                          <span className="ml-2 rounded bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-black text-amber-200">
                            {activeModeMeta.ustadzBadge}
                          </span>
                        )}
                        {isCurrent && (
                          <span className="ml-2 rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                            MEMBACA
                          </span>
                        )}
                        {item.ngajiTurnDone && !isCurrent && (
                          <span className="ml-2 rounded bg-slate-700 px-1.5 py-0.5 text-[9px] font-bold text-slate-200">
                            SELESAI
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        <span className="font-bold text-slate-200">
                          {surauAlias} di Surau
                        </span>
                        {' • '}
                        <span className={isAkhwat ? 'text-rose-300' : 'text-sky-300'}>
                          {isAkhwat ? 'Akhwat' : 'Ikhwan'}
                        </span>
                        {' • '}
                        {item.checkedInAt ? 'Hadir di surau' : 'Belum masuk'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(idx, -1)}
                      disabled={idx === 0}
                      title="Naikkan urutan"
                      className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-slate-500 disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(idx, 1)}
                      disabled={idx === approvedQueue.length - 1}
                      title="Turunkan urutan"
                      className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-slate-500 disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleUstadz(item.ticketCode)}
                      title={activeModeMeta.ustadzTitle}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                        isDesignatedUstadz
                          ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                          : 'border border-slate-700 bg-[#131a26] text-amber-200 hover:border-amber-400/60'
                      }`}
                    >
                      <Crown className="h-3 w-3" />
                      <span>
                        {isDesignatedUstadz ? 'Cabut Ustadz' : 'Jadikan Ustadz'}
                      </span>
                    </button>
                    {!activeModeMeta.isOneWay && (
                      <button
                        type="button"
                        onClick={() => handlePickReader(item.ticketCode)}
                        className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                      >
                        Tunjuk Mic
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Panel Catatan Koreksi Tahsin / Nilai Setoran / Poin Kajian */}
      {activeModeMeta.showsNotesPanel && (
        <NgajiSessionModePanel
          sessionId={session.id}
          roomCode={session.roomCode}
          sessionType={activeModeMeta.id}
          currentPage={Math.min(604, Math.max(1, session.ngajiCurrentPage ?? 1))}
          isModerator={true}
          showRealNames={true}
          approvedTickets={approvedQueue}
          activeReaderTicketCode={session.ngajiCurrentTicketCode ?? null}
          myTicketCode={null}
          getAnonLabel={(code, gender) =>
            surauAliasMap.get(code) ?? (gender === 'P' ? 'Akhwat' : 'Ikhwan')
          }
          onNotify={notify}
        />
      )}

      {/* Daftar Pendaftar & ACC Jamaah */}
      <section className="rounded-2xl border border-slate-800 bg-[#131a26] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black text-white">
            Daftar Jamaah &amp; Persetujuan Admin
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending_acc', 'approved', 'rejected'] as const).map(
              (f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    filter === f
                      ? 'bg-emerald-500 text-slate-950'
                      : 'border border-slate-700 bg-[#0b0f17] text-slate-300'
                  }`}
                >
                  {f === 'all'
                    ? 'Semua'
                    : f === 'pending_acc'
                      ? 'Menunggu ACC'
                      : f === 'approved'
                        ? 'Disetujui'
                        : 'Ditolak'}
                </button>
              ),
            )}
          </div>
        </div>

        {filteredTickets.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            Tidak ada data jamaah pada filter ini.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {filteredTickets.map((t) => {
              const isAkhwat = t.participantGender === 'P';
              return (
                <div
                  key={t.ticketCode}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-white">
                      {t.playerName}{' '}
                      <span className="font-mono text-[10px] font-normal text-slate-400">
                        ({t.ticketCode})
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      <span className={isAkhwat ? 'text-rose-300' : 'text-sky-300'}>
                        {isAkhwat ? 'Akhwat' : 'Ikhwan'}
                      </span>
                      {t.whatsapp ? ` • WA ${t.whatsapp}` : ''}
                      {' • '}
                      <span
                        className={
                          t.status === 'approved'
                            ? 'text-emerald-300'
                            : t.status === 'rejected'
                              ? 'text-rose-300'
                              : 'text-amber-300'
                        }
                      >
                        {t.status === 'approved'
                          ? 'Disetujui'
                          : t.status === 'rejected'
                            ? 'Ditolak'
                            : 'Menunggu ACC'}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleParticipantGender(t.ticketCode)}
                      className="rounded-lg border border-slate-700 px-2 py-1 text-[10px] font-bold text-slate-200 hover:border-slate-500"
                    >
                      Ubah ke {isAkhwat ? 'Ikhwan' : 'Akhwat'}
                    </button>
                    {t.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => {
                          updateTicketStatus(t.ticketCode, 'approved');
                          notify(`${t.playerName} di-ACC masuk surau.`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>ACC</span>
                      </button>
                    )}
                    {t.status === 'pending_acc' && (
                      <button
                        type="button"
                        onClick={() => {
                          updateTicketStatus(t.ticketCode, 'rejected');
                          notify(`${t.playerName} ditolak.`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Tolak</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        deleteTicket(t.ticketCode);
                        notify(`Data ${t.playerName} dihapus.`);
                      }}
                      title="Hapus jamaah"
                      className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/60 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
function formatAdminTimer(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildSurauAliasMap(
  approvedTickets: Array<{
    ticketCode: string;
    createdAt: string;
    participantGender?: 'L' | 'P';
  }>,
  ustadzTicketCode?: string | null,
): Map<string, string> {
  const map = new Map<string, string>();
  const stable = approvedTickets
    .slice()
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) ||
        a.ticketCode.localeCompare(b.ticketCode),
    );
  let ikhwanIdx = 0;
  let akhwatIdx = 0;
  for (const t of stable) {
    if (ustadzTicketCode && t.ticketCode === ustadzTicketCode) {
      map.set(t.ticketCode, 'Ustadz');
      continue;
    }
    if (t.participantGender === 'P') {
      akhwatIdx += 1;
      map.set(t.ticketCode, `Akhwat ${akhwatIdx}`);
    } else {
      ikhwanIdx += 1;
      map.set(t.ticketCode, `Ikhwan ${ikhwanIdx}`);
    }
  }
  return map;
}

function NgajiMushafTimerCard({
  session,
  ustadzLabel,
  onRevokeUstadz,
  onNotify,
}: {
  session: MabarSession;
  ustadzLabel: string | null;
  onRevokeUstadz: () => void;
  onNotify: (msg: string) => void;
}) {
  const currentPage = Math.min(604, Math.max(1, session.ngajiCurrentPage ?? 1));
  const turnMode = session.ngajiTurnMode ?? 'per_halaman';
  const autoAdvance = session.ngajiAutoAdvancePage ?? true;
  const durationMin =
    session.ngajiDurationMinutes === null
      ? null
      : (session.ngajiDurationMinutes ?? 60);
  const timerStatus = session.ngajiTimerStatus ?? 'idle';

  const [pageInput, setPageInput] = useState(String(currentPage));
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    if (timerStatus !== 'running') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timerStatus]);

  const computeRemaining = (): { text: string; remSec: number | null } => {
    if (timerStatus === 'finished') return { text: 'Selesai', remSec: 0 };
    if (!durationMin) {
      if (timerStatus === 'running' && session.ngajiTimerStartedAt) {
        const elapsed = Math.max(
          0,
          Math.floor(
            (nowMs - Date.parse(session.ngajiTimerStartedAt)) / 1000,
          ),
        );
        return { text: formatAdminTimer(elapsed), remSec: null };
      }
      return { text: 'Fleksibel', remSec: null };
    }
    const baseSec = session.ngajiTimerRemainingSec ?? durationMin * 60;
    if (timerStatus === 'running' && session.ngajiTimerStartedAt) {
      const elapsed = Math.max(
        0,
        Math.floor((nowMs - Date.parse(session.ngajiTimerStartedAt)) / 1000),
      );
      const rem = Math.max(0, baseSec - elapsed);
      return { text: formatAdminTimer(rem), remSec: rem };
    }
    return { text: formatAdminTimer(baseSec), remSec: baseSec };
  };

  const timerInfo = computeRemaining();

  const applyPage = (raw: number) => {
    const next = Math.min(604, Math.max(1, Math.floor(raw) || 1));
    setPageInput(String(next));
    saveSession({ ...session, ngajiCurrentPage: next });
    onNotify(`Halaman Mushaf surau diset ke Hal. ${next}.`);
  };

  const handleTimerStart = () => {
    const baseSec =
      timerStatus === 'paused' && session.ngajiTimerRemainingSec != null
        ? session.ngajiTimerRemainingSec
        : durationMin
          ? durationMin * 60
          : null;
    saveSession({
      ...session,
      ngajiTimerStatus: 'running',
      ngajiTimerStartedAt: new Date().toISOString(),
      ngajiTimerRemainingSec: baseSec,
    });
    onNotify('Timer sesi halaqah dimulai.');
  };

  const handleTimerPause = () => {
    saveSession({
      ...session,
      ngajiTimerStatus: 'paused',
      ngajiTimerStartedAt: null,
      ngajiTimerRemainingSec: timerInfo.remSec,
    });
    onNotify('Timer sesi halaqah dijeda.');
  };

  const handleTimerAddFive = () => {
    const curRem = timerInfo.remSec ?? (durationMin ?? 30) * 60;
    const nextDur = Math.min(360, (durationMin ?? 30) + 5);
    saveSession({
      ...session,
      ngajiDurationMinutes: nextDur,
      ngajiTimerRemainingSec: curRem + 300,
      ...(timerStatus === 'running'
        ? { ngajiTimerStartedAt: new Date().toISOString() }
        : {}),
    });
    onNotify('Waktu sesi ditambah +5 menit.');
  };

  const handleTimerDuration = (mins: number | null) => {
    saveSession({
      ...session,
      ngajiDurationMinutes: mins,
      ngajiTimerStatus: 'idle',
      ngajiTimerStartedAt: null,
      ngajiTimerRemainingSec: mins ? mins * 60 : null,
    });
    onNotify(mins ? `Durasi sesi diatur ${mins} menit.` : 'Durasi diatur Fleksibel.');
  };

  return (
    <section className="rounded-2xl border border-emerald-500/30 bg-[#111c20] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-black text-white">
            Kontrol Mushaf Live, Timer Sesi &amp; Ustadz
          </h3>
        </div>
        {ustadzLabel ? (
          <div className="flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-200">
            <Crown className="h-3.5 w-3.5 shrink-0" />
            <span>Ustadz: {ustadzLabel}</span>
            <button
              type="button"
              onClick={onRevokeUstadz}
              className="ml-1 rounded bg-amber-400/25 px-1.5 py-0.5 text-[10px] hover:bg-amber-400/40"
            >
              Cabut
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">
            Belum ada Ustadz tunjukan (Admin memegang kendali penuh)
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {/* Halaman Mushaf */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0b1012] p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-300">
            Halaman Mushaf Aktif
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPage(currentPage - 1)}
              disabled={currentPage <= 1}
              className="h-9 rounded-lg border border-slate-700 bg-[#131a26] px-2.5 text-xs font-bold text-slate-200 hover:border-emerald-400 disabled:opacity-40"
            >
              -1
            </button>
            <input
              type="number"
              min={1}
              max={604}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              className="h-9 w-20 rounded-lg border border-slate-700 bg-[#131a26] px-2 text-center font-mono text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => applyPage(Number(pageInput))}
              className="h-9 rounded-lg bg-emerald-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              Set
            </button>
            <button
              type="button"
              onClick={() => applyPage(currentPage + 1)}
              disabled={currentPage >= 604}
              className="h-9 rounded-lg border border-slate-700 bg-[#131a26] px-2.5 text-xs font-bold text-slate-200 hover:border-emerald-400 disabled:opacity-40"
            >
              +1
            </button>
          </div>
          <p className="text-[10px] text-slate-400">
            Tampilan <strong>Utsmani / + Arti / 15 Baris</strong> bebas dipilih
            masing-masing jamaah di dalam surau.
          </p>
        </div>

        {/* Mode Giliran */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0b1012] p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-300">
            Mode Giliran Baca
          </p>
          <select
            value={turnMode}
            onChange={(e) => {
              const next = e.target.value as
                | 'per_halaman'
                | 'per_ayat'
                | 'per_juz'
                | 'bebas';
              saveSession({ ...session, ngajiTurnMode: next });
              onNotify(`Mode giliran diubah ke ${next.replace('_', ' ')}.`);
            }}
            className="h-9 w-full rounded-lg border border-slate-700 bg-[#131a26] px-2.5 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
          >
            <option value="per_halaman">Per Halaman (Rekomendasi)</option>
            <option value="per_ayat">Per Ayat</option>
            <option value="per_juz">Per Juz</option>
            <option value="bebas">Bebas</option>
          </select>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
            <input
              type="checkbox"
              checked={autoAdvance}
              onChange={(e) =>
                saveSession({
                  ...session,
                  ngajiAutoAdvancePage: e.target.checked,
                })
              }
              className="h-3.5 w-3.5 rounded accent-emerald-500"
            />
            <span>Auto +1 halaman saat pindah giliran</span>
          </label>
        </div>

        {/* Timer Keseluruhan */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0b1012] p-3.5">
          <div className="flex items-center justify-between">
            <p className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-emerald-300">
              <Clock className="h-3.5 w-3.5" />
              <span>Timer Sesi</span>
            </p>
            <span className="font-mono text-xs font-black text-white">
              {timerInfo.text}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {timerStatus === 'running' ? (
              <button
                type="button"
                onClick={handleTimerPause}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <Pause className="h-3 w-3" />
                <span>Jeda</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleTimerStart}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Mulai</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleTimerAddFive}
              className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-700 bg-[#131a26] px-2 text-[11px] font-bold text-slate-200 hover:border-emerald-400"
            >
              <Plus className="h-3 w-3" />
              <span>5m</span>
            </button>
            <select
              aria-label="Durasi sesi"
              value={durationMin ?? ''}
              onChange={(e) =>
                handleTimerDuration(
                  e.target.value === '' ? null : Number(e.target.value),
                )
              }
              className="h-8 rounded-lg border border-slate-700 bg-[#131a26] px-2 text-[11px] font-bold text-slate-200 focus:border-emerald-400 focus:outline-none"
            >
              <option value="30">30 mnt</option>
              <option value="45">45 mnt</option>
              <option value="60">60 mnt</option>
              <option value="90">90 mnt</option>
              <option value="">Fleksibel</option>
            </select>
            <button
              type="button"
              onClick={() => handleTimerDuration(durationMin)}
              title="Reset timer"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-[#131a26] text-slate-300 hover:border-amber-400"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}