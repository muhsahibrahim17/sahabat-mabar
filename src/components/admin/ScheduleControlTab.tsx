import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Save,
  Shuffle,
  Calendar,
  Timer,
  Play,
  Lock,
  CheckCircle2,
  Flag,
  Plus,
  Minus,
  RotateCcw,
  Trophy,
  Clock,
  Users,
} from 'lucide-react';
import { GAMES_CATALOG } from '../../data/games';
import {
  generateRoomCode,
  getDefaultMaxSlots,
  getGameById,
} from '../../lib/mabarStore';
import { useCountdown } from '../../hooks/useCountdown';
import type { GameId, MabarSession, SessionStatus } from '../../types/mabar';

interface ScheduleControlTabProps {
  session: MabarSession;
  onSaveSession: (next: MabarSession, message: string) => void;
}

const STATUS_ACTIONS: Array<{
  status: SessionStatus;
  label: string;
  desc: string;
  activeClass: string;
}> = [
  {
    status: 'unscheduled',
    label: 'Belum Dijadwalkan',
    desc: 'Tutup pendaftaran sementara',
    activeClass: 'border-slate-500 bg-slate-700/40 text-white',
  },
  {
    status: 'open_registration',
    label: 'Buka Pendaftaran',
    desc: 'Terima pembayaran QRIS & tiket',
    activeClass: 'border-emerald-400 bg-emerald-500/20 text-emerald-200',
  },
  {
    status: 'checkin_10m',
    label: 'Mulai Timer 10 Menit',
    desc: 'Hitung mundur menuju auto-play',
    activeClass: 'border-amber-400 bg-amber-500/20 text-amber-200',
  },
  {
    status: 'playing',
    label: 'Auto-Play Live',
    desc: 'Match berjalan + slot kosong Bot AI',
    activeClass: 'border-rose-400 bg-rose-500/20 text-rose-200',
  },
  {
    status: 'finished',
    label: 'Selesai Match',
    desc: 'Pertandingan ditutup wasit',
    activeClass: 'border-sky-400 bg-sky-500/20 text-sky-200',
  },
];

export function ScheduleControlTab({
  session,
  onSaveSession,
}: ScheduleControlTabProps) {
  const [gameId, setGameId] = useState<GameId>(session.gameId);
  const [title, setTitle] = useState(session.title);
  const [roomCode, setRoomCode] = useState(session.roomCode);
  const [scheduledLabel, setScheduledLabel] = useState(session.scheduledLabel);
  const [basePrice, setBasePrice] = useState(String(session.basePrice));
  const [maxSlots, setMaxSlots] = useState(String(session.maxSlots));
  const [teamAName, setTeamAName] = useState(session.teamAName);
  const [teamBName, setTeamBName] = useState(session.teamBName);
  const [refereeNote, setRefereeNote] = useState(session.refereeNote ?? '');
  const [adBannerMain, setAdBannerMain] = useState(session.adBannerMain ?? '');
  const [adBannerSub, setAdBannerSub] = useState(session.adBannerSub ?? '');
  const [adBannerLogoUrl, setAdBannerLogoUrl] = useState(session.adBannerLogoUrl ?? '');

  const { formatted, isExpired } = useCountdown(session.kickoffAt);

  useEffect(() => {
    setGameId(session.gameId);
    setTitle(session.title);
    setRoomCode(session.roomCode);
    setScheduledLabel(session.scheduledLabel);
    setBasePrice(String(session.basePrice));
    setMaxSlots(String(session.maxSlots));
    setTeamAName(session.teamAName);
    setTeamBName(session.teamBName);
    setRefereeNote(session.refereeNote ?? '');
    setAdBannerMain(session.adBannerMain ?? '');
    setAdBannerSub(session.adBannerSub ?? '');
    setAdBannerLogoUrl(session.adBannerLogoUrl ?? '');
  }, [
    session.gameId,
    session.title,
    session.roomCode,
    session.scheduledLabel,
    session.basePrice,
    session.maxSlots,
    session.teamAName,
    session.teamBName,
    session.refereeNote,
    session.adBannerMain,
    session.adBannerSub,
    session.adBannerLogoUrl,
  ]);

  const handleSelectGame = (nextId: GameId) => {
    const info = getGameById(nextId);
    setGameId(nextId);
    setTitle(
      nextId === 'sepak-bola' ? 'Sepak Bola Kampung' : `Mabar ${info.name}`,
    );
    setMaxSlots(String(getDefaultMaxSlots(nextId)));
    if (roomCode === '-' || !roomCode.trim()) {
      setRoomCode(generateRoomCode(5));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedCode = (roomCode.trim() || generateRoomCode(5)).toUpperCase();
    const parsedPrice = Math.max(0, Number(basePrice) || 0);
    const parsedSlots = Math.min(12, Math.max(2, Number(maxSlots) || 12));
    const nextStatus: SessionStatus =
      session.status === 'unscheduled' ? 'open_registration' : session.status;

    onSaveSession(
      {
        ...session,
        gameId,
        title: title.trim() || getGameById(gameId).name,
        roomCode: cleanedCode,
        scheduledLabel: scheduledLabel.trim() || 'Jadwal Menyusul',
        basePrice: parsedPrice,
        maxSlots: parsedSlots,
        teamAName: teamAName.trim() || 'Tim A',
        teamBName: teamBName.trim() || 'Tim B',
        refereeNote: refereeNote.trim(),
        adBannerMain: adBannerMain.trim(),
        adBannerSub: adBannerSub.trim(),
        adBannerLogoUrl: adBannerLogoUrl.trim(),
        status: nextStatus,
      },
      'Pengaturan jadwal & room berhasil disimpan ke Dashboard.',
    );
  };

  const handleAdLogoFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        const maxW = 256;
        const maxH = 128;
        const ratio = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
        const w = Math.max(1, Math.round(img.naturalWidth * ratio));
        const h = Math.max(1, Math.round(img.naturalHeight * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setAdBannerLogoUrl(canvas.toDataURL('image/png'));
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const handleQuickStatus = (nextStatus: SessionStatus) => {
    const now = Date.now();
    let kickoffAt = session.kickoffAt;
    let nextLabel = session.scheduledLabel;
    let nextRoom = session.roomCode === '-' ? generateRoomCode(5) : session.roomCode;

    if (nextStatus === 'unscheduled') {
      kickoffAt = '';
      nextLabel = 'Mabar Belum Dijadwalkan';
    } else if (nextStatus === 'open_registration') {
      kickoffAt = new Date(now + 2 * 60 * 60 * 1000).toISOString();
      if (nextLabel === 'Mabar Belum Dijadwalkan') {
        nextLabel = 'Sabtu, 20.00 WITA';
      }
    } else if (nextStatus === 'checkin_10m') {
      kickoffAt = new Date(now + 10 * 60 * 1000).toISOString();
      nextLabel = 'Hari ini - Kick-off 10 Menit';
    } else if (nextStatus === 'playing') {
      kickoffAt = new Date(now).toISOString();
      nextLabel = 'Live Match - Auto-Play';
    } else if (nextStatus === 'finished') {
      kickoffAt = '';
      nextLabel = 'Pertandingan Selesai';
    }

    onSaveSession(
      {
        ...session,
        roomCode: nextRoom,
        scheduledLabel: nextLabel,
        kickoffAt,
        status: nextStatus,
      },
      `Status sesi diubah menjadi "${STATUS_ACTIONS.find((s) => s.status === nextStatus)?.label ?? nextStatus}".`,
    );
  };

  const handleScore = (team: 'A' | 'B', delta: number) => {
    const scoreA = session.scoreA ?? 0;
    const scoreB = session.scoreB ?? 0;
    const nextA = team === 'A' ? Math.max(0, scoreA + delta) : scoreA;
    const nextB = team === 'B' ? Math.max(0, scoreB + delta) : scoreB;

    onSaveSession(
      { ...session, scoreA: nextA, scoreB: nextB },
      `Skor diperbarui: ${session.teamAName} ${nextA} - ${nextB} ${session.teamBName}.`,
    );
  };

  const handleResetScore = () => {
    onSaveSession(
      { ...session, scoreA: 0, scoreB: 0 },
      'Papan skor direset menjadi 0 - 0.',
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Form Jadwal & Room */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-800 bg-[#131a26] p-5 lg:col-span-7"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-extrabold text-white">
                Atur Jadwal &amp; Room Aktif
              </h2>
              <p className="text-xs text-slate-400">
                Perubahan di sini langsung tampil pada Dashboard peserta.
              </p>
            </div>
            <Calendar className="h-5 w-5 text-orange-400" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Cabang Mabar Aktif (dari 8 Cabang)
              </label>
              <select
                value={gameId}
                onChange={(e) => handleSelectGame(e.target.value as GameId)}
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm font-semibold text-white focus:border-orange-500 focus:outline-none"
              >
                {GAMES_CATALOG.map((item) => (
                  <option
                    key={item.id}
                    value={item.id}
                    className="bg-[#0b0f17] text-white"
                  >
                    {item.name} ({item.category})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Kode Room
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-orange-300 focus:border-orange-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setRoomCode(generateRoomCode(5))}
                  title="Acak kode room baru"
                  className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-3 text-slate-300 transition hover:border-orange-400 hover:text-orange-300"
                >
                  <Shuffle className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Judul Sesi Mabar
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={40}
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Label Waktu / Jadwal
              </label>
              <input
                type="text"
                value={scheduledLabel}
                onChange={(e) => setScheduledLabel(e.target.value)}
                placeholder="Contoh: Sabtu, 20.00 WITA"
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm text-white focus:border-orange-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Biaya Tiket QRIS (Rp, isi 0 untuk Gratis)
              </label>
              <input
                type="number"
                min={0}
                step={500}
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 font-mono text-sm font-bold text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Kuota Slot Maksimal (Auto-Fill Bot)
              </label>
              <input
                type="number"
                min={2}
                max={14}
                value={maxSlots}
                onChange={(e) => setMaxSlots(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 font-mono text-sm font-bold text-white focus:border-orange-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Nama Tim A
              </label>
              <input
                type="text"
                value={teamAName}
                onChange={(e) => setTeamAName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Nama Tim B
              </label>
              <input
                type="text"
                value={teamBName}
                onChange={(e) => setTeamBName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm text-white focus:border-orange-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Catatan / Aturan Wasit
            </label>
            <input
              type="text"
              value={refereeNote}
              onChange={(e) => setRefereeNote(e.target.value)}
              placeholder="Contoh: Wajib fair play & hadir 10 menit sebelum kick-off."
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm text-white focus:border-orange-500 focus:outline-none"
            />
          </div>

            <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-[#0b0f17]/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Papan Space Iklan (Pinggir Lapangan 3D)
                </p>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                  Utara, Selatan & Kiri-Kanan Gawang
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                    Kalimat Utama Papan
                  </label>
                  <input
                    type="text"
                    maxLength={28}
                    value={adBannerMain}
                    onChange={(e) => setAdBannerMain(e.target.value)}
                    placeholder="SPACE IKLAN"
                    className="w-full rounded-xl border border-slate-700 bg-[#131a26] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                    Subteks / Nomor WA
                  </label>
                  <input
                    type="text"
                    maxLength={42}
                    value={adBannerSub}
                    onChange={(e) => setAdBannerSub(e.target.value)}
                    placeholder="PASANG IKLAN / LOGO DI ADMIN"
                    className="w-full rounded-xl border border-slate-700 bg-[#131a26] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Logo Iklan (URL HTTPS atau Upload Gambar)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={adBannerLogoUrl}
                    onChange={(e) => setAdBannerLogoUrl(e.target.value)}
                    placeholder="https://... atau upload file di samping"
                    className="min-w-[180px] flex-1 rounded-xl border border-slate-700 bg-[#131a26] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                  <label className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-[11px] font-bold text-white hover:bg-slate-700">
                    Upload Logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleAdLogoFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {adBannerLogoUrl && (
                    <button
                      type="button"
                      onClick={() => setAdBannerLogoUrl('')}
                      className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
                    >
                      Hapus Logo
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3 overflow-hidden rounded-xl border-l-4 border-r-4 border-orange-500 bg-[#131a26] px-3 py-2.5">
                {adBannerLogoUrl && (
                  <img
                    src={adBannerLogoUrl}
                    alt="Preview Logo Iklan"
                    className="h-10 w-14 shrink-0 rounded bg-white object-contain p-1"
                  />
                )}
                <div className="min-w-0 flex-1 text-center">
                  <p className="truncate text-sm font-black uppercase tracking-wide text-white">
                    {adBannerMain.trim() || 'SPACE IKLAN'}
                  </p>
                  <p className="truncate text-[10px] font-bold text-slate-300">
                    {adBannerSub.trim() || 'PASANG IKLAN / LOGO DI ADMIN'}
                  </p>
                </div>
              </div>
            </div>

            <button
              type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white shadow-lg shadow-orange-500/20 transition hover:bg-orange-400"
          >
            <Save className="h-4 w-4" />
            <span>Simpan Jadwal &amp; Terapkan ke Dashboard</span>
          </button>
        </form>

        {/* Kontrol Status & Skor Wasit */}
        <div className="space-y-6 lg:col-span-5">
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#131a26] p-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Kontrol Alur &amp; Timer 10 Menit
                </h2>
                <p className="text-xs text-slate-400">
                  Pindahkan fase mabar secara real-time.
                </p>
              </div>
              <Timer className="h-5 w-5 text-amber-400" />
            </div>

            {session.kickoffAt && session.status !== 'playing' && (
              <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-amber-200">
                  <Clock className="h-4 w-4" />
                  {session.status === 'checkin_10m'
                    ? 'Menuju Auto-Play'
                    : 'Hitung Mundur Kick-off'}
                </span>
                <span className="font-mono text-lg font-black text-amber-300">
                  {isExpired ? '00:00' : formatted}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2">
              {STATUS_ACTIONS.map((item) => {
                const isActive = session.status === item.status;
                return (
                  <button
                    key={item.status}
                    type="button"
                    onClick={() => handleQuickStatus(item.status)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      isActive
                        ? item.activeClass
                        : 'border-slate-800 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-extrabold">{item.label}</p>
                      <p className="text-[11px] opacity-75">{item.desc}</p>
                    </div>
                    <span className="shrink-0">
                      {item.status === 'unscheduled' && <Lock className="h-4 w-4" />}
                      {item.status === 'open_registration' && (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      {item.status === 'checkin_10m' && <Timer className="h-4 w-4" />}
                      {item.status === 'playing' && <Play className="h-4 w-4 fill-current" />}
                      {item.status === 'finished' && <Flag className="h-4 w-4" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#131a26] p-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Papan Skor Wasit
                </h2>
                <p className="text-xs text-slate-400">
                  Kontrol langsung skor saat laga berlangsung.
                </p>
              </div>
              <Trophy className="h-5 w-5 text-orange-400" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-orange-500/30 bg-[#0b0f17] p-3 text-center">
                <p className="truncate text-[11px] font-bold text-orange-300">
                  {session.teamAName}
                </p>
                <p className="my-2 font-mono text-3xl font-black text-white">
                  {session.scoreA ?? 0}
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleScore('A', -1)}
                    aria-label="Kurangi skor Tim A"
                    className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-orange-400 hover:text-white"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleScore('A', 1)}
                    aria-label="Tambah skor Tim A"
                    className="rounded-lg bg-orange-500 p-1.5 text-white hover:bg-orange-400"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-sky-500/30 bg-[#0b0f17] p-3 text-center">
                <p className="truncate text-[11px] font-bold text-sky-300">
                  {session.teamBName}
                </p>
                <p className="my-2 font-mono text-3xl font-black text-white">
                  {session.scoreB ?? 0}
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleScore('B', -1)}
                    aria-label="Kurangi skor Tim B"
                    className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-sky-400 hover:text-white"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleScore('B', 1)}
                    aria-label="Tambah skor Tim B"
                    className="rounded-lg bg-sky-500 p-1.5 text-white hover:bg-sky-400"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetScore}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Skor 0 - 0</span>
            </button>
          </div>
        </div>
      </div>

      {/* Ringkasan 8 Cabang */}
      <div className="rounded-2xl border border-slate-800 bg-[#131a26] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white">
              Status 8 Cabang SaHaBat Mabar
            </h3>
            <p className="text-xs text-slate-400">
              Klik salah satu cabang untuk memindahkannya ke formulir jadwal di atas.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-[#0b0f17] px-3 py-1 text-[11px] font-semibold text-slate-300">
            <Users className="h-3.5 w-3.5 text-orange-400" />
            1 Cabang Aktif per Sesi
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {GAMES_CATALOG.map((item) => {
            const isSelected =
              item.id === session.gameId && session.status !== 'unscheduled';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectGame(item.id)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-orange-500/60 bg-orange-500/10'
                    : 'border-slate-800 bg-[#0b0f17] hover:border-slate-600'
                }`}
              >
                <span className="text-xs font-extrabold text-white">
                  {item.name}
                </span>
                <span
                  className={`mt-1 text-[10px] font-semibold ${
                    isSelected ? 'text-emerald-300' : 'text-amber-300/80'
                  }`}
                >
                  {isSelected ? 'Aktif / Terjadwal' : 'Belum Dijadwalkan'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}