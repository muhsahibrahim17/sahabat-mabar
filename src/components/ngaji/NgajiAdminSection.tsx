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
  XCircle,
} from 'lucide-react';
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
    const kickoffIso = kickoffLocal
      ? new Date(kickoffLocal).toISOString()
      : '';
    saveSession({
      ...session,
      gameId: 'ngaji',
      title: title.trim() || 'Halaqah Mengaji Bersama',
      roomCode: (roomCode.trim().toUpperCase() || 'NGJ01').replace(/\s+/g, ''),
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
    notify('Pengaturan Halaqah Mengaji disimpan.');
  };

  const handleSaveBookmark = () => {
    saveSession({
      ...session,
      ngajiBookmark: bookmark.trim(),
    });
    notify('Catatan ayat terakhir diperbarui.');
  };

  const handlePickReader = (ticketCode: string) => {
    saveSession({
      ...session,
      ngajiCurrentTicketCode: ticketCode,
      ngajiTurnStartedAt: new Date().toISOString(),
    });
    updateNgajiTurnState(ticketCode, { ngajiTurnDone: false });
    void syncNgajiVoiceTurn(session.roomCode, ticketCode);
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
    if (nextCandidate) {
      saveSession({
        ...session,
        ngajiCurrentTicketCode: nextCandidate.ticketCode,
        ngajiTurnStartedAt: new Date().toISOString(),
      });
      void syncNgajiVoiceTurn(session.roomCode, nextCandidate.ticketCode);
      notify(`Giliran baca: ${nextCandidate.playerName}`);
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
    });
    void syncNgajiVoiceTurn(session.roomCode, first.ticketCode);
    notify(`Putaran ${nextRound} dimulai dari ${first.playerName}.`);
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

      {/* Antrean Urutan Baca Jamaah Disetujui */}
      <section className="rounded-2xl border border-slate-800 bg-[#131a26] p-5">
        <h3 className="text-sm font-black text-white">
          Urutan Giliran Baca ({approvedQueue.length} Jamaah)
        </h3>
        {approvedQueue.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            Belum ada jamaah disetujui. ACC pendaftar pada daftar di bawah.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {approvedQueue.map((item, idx) => {
              const isCurrent =
                item.ticketCode === session.ngajiCurrentTicketCode;
              const isAkhwat = item.participantGender === 'P';
              return (
                <div
                  key={item.ticketCode}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                    isCurrent
                      ? 'border-emerald-400/70 bg-emerald-500/15'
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
                        <span className={isAkhwat ? 'text-rose-300' : 'text-sky-300'}>
                          {isAkhwat ? 'Akhwat' : 'Ikhwan'}
                        </span>
                        {' • '}
                        {item.checkedInAt ? 'Hadir di surau' : 'Belum masuk'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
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
                      onClick={() => handlePickReader(item.ticketCode)}
                      className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                    >
                      Tunjuk Mic
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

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