import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Hash,
  Lock,
  QrCode,
  Shield,
  ShieldCheck,
  Volume2,
  VolumeX,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { LobbyTimerCard } from '../components/lobby/LobbyTimerCard';
import { MiniArenaPreview } from '../components/lobby/MiniArenaPreview';
import { LobbySquadList } from '../components/lobby/LobbySquadList';
import { LobbyQuickChat } from '../components/lobby/LobbyQuickChat';
import { useLobbyCountdown } from '../hooks/useLobbyCountdown';
import { useAdminAuth } from '../lib/adminAuth';
import {
  addLobbyMessage,
  subscribeStoreError,
  checkInTicket,
  formatRupiah,
  loadLobbyMessages,
  loadMyTicket,
  loadSession,
  loadTickets,
  startMatchNow,
  startTenMinuteTimerNow,
  subscribeStore,
  updateTicketPreferences,
} from '../lib/mabarStore';
import type {
  LobbyChatMessage,
  MabarSession,
  ParticipantTicket,
} from '../types/mabar';

export function RoomLobbyPage() {
  const { code } = useParams<{ code: string }>();
  const urlCode = (code ?? '').trim().toUpperCase();

  const [session, setSession] = useState<MabarSession>(() => loadSession());
  const [tickets, setTickets] = useState<ParticipantTicket[]>(() =>
    loadTickets(),
  );
  const [myTicket, setMyTicket] = useState<ParticipantTicket | null>(() =>
    loadMyTicket(),
  );
  const [messages, setMessages] = useState<LobbyChatMessage[]>(() =>
    loadLobbyMessages(loadSession().roomCode),
  );
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [jerseyDraft, setJerseyDraft] = useState<string>(() =>
    String(loadMyTicket()?.jerseyNumber ?? 10),
  );
  const [toast, setToast] = useState('');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastBeepSecRef = useRef<number | null>(null);
  const prevExpiredRef = useRef<boolean>(false);

  const { auth: adminAuth } = useAdminAuth();
  const isAdmin = Boolean(adminAuth);

  useEffect(() => {
    const sync = () => {
      const nextSession = loadSession();
      const nextTicket = loadMyTicket();
      setSession(nextSession);
      setTickets(loadTickets());
      setMyTicket(nextTicket);
      setMessages(loadLobbyMessages(nextSession.roomCode));
      if (nextTicket) {
        setJerseyDraft(String(nextTicket.jerseyNumber));
      }
    };
    const unsubStore = subscribeStore(sync);
    const unsubErr = subscribeStoreError((msg) => {
      setToast(msg);
      window.setTimeout(() => {
        setToast((curr) => (curr === msg ? '' : curr));
      }, 4200);
    });
    return () => {
      unsubStore();
      unsubErr();
    };
  }, []);

  const countdown = useLobbyCountdown(session.kickoffAt);

  const isCheckinWaiting =
    session.status === 'checkin_10m' && !countdown.isExpired;
  const isAutoPlayLive =
    session.status === 'playing' ||
    (session.status === 'checkin_10m' && countdown.isExpired);
  const isFinished = session.status === 'finished';
  const canEditPrefs = !isAutoPlayLive && !isFinished;

  const showToast = (text: string) => {
    setToast(text);
    window.setTimeout(() => {
      setToast((curr) => (curr === text ? '' : curr));
    }, 2400);
  };

  const playTone = (frequency: number, durationMs: number, volume = 0.08) => {
    if (!soundEnabled) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, ctx.currentTime);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + durationMs / 1000,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationMs / 1000);
    } catch {
      // Abaikan jika browser membatasi Web Audio
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioCtx();
          }
          void audioCtxRef.current.resume();
          const ctx = audioCtxRef.current;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.setValueAtTime(660, ctx.currentTime);
          gain.gain.setValueAtTime(0.05, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.12);
        }
      } catch {
        // Abaikan
      }
      showToast('Suara alarm 10 detik & kick-off diaktifkan.');
    }
  };

  // Bunyikan hitung mundur 10 detik terakhir & peluit saat Auto-Play dimulai
  useEffect(() => {
    if (session.status !== 'checkin_10m') {
      lastBeepSecRef.current = null;
      prevExpiredRef.current = false;
      return;
    }

    if (
      countdown.totalSeconds > 0 &&
      countdown.totalSeconds <= 10 &&
      lastBeepSecRef.current !== countdown.totalSeconds
    ) {
      lastBeepSecRef.current = countdown.totalSeconds;
      playTone(countdown.totalSeconds <= 3 ? 880 : 620, 140, 0.08);
    }

    if (countdown.isExpired && !prevExpiredRef.current) {
      prevExpiredRef.current = true;
      playTone(980, 480, 0.1);
    }
  }, [session.status, countdown.totalSeconds, countdown.isExpired, soundEnabled]);

  const approvedTickets = useMemo(
    () => tickets.filter((t) => t.status === 'approved'),
    [tickets],
  );
  const checkedInCount = useMemo(
    () => approvedTickets.filter((t) => Boolean(t.checkedInAt)).length,
    [approvedTickets],
  );
  const botCount = Math.max(0, session.maxSlots - approvedTickets.length);

  const isRoomMismatch =
    session.roomCode === '-' ||
    (urlCode.length > 0 && urlCode !== session.roomCode.toUpperCase());

  const hasApprovedAccess = myTicket?.status === 'approved';
  const isTicketRoomOutdated = Boolean(
    myTicket &&
      myTicket.roomCode.toUpperCase() !== session.roomCode.toUpperCase() &&
      myTicket.sessionId === session.id,
  );

  const handleCopyRoom = async () => {
    try {
      await navigator.clipboard.writeText(session.roomCode);
      setCopiedRoom(true);
      window.setTimeout(() => setCopiedRoom(false), 1600);
    } catch {
      // Abaikan
    }
  };

  const handleCheckIn = () => {
    if (!myTicket) return;
    checkInTicket(myTicket.ticketCode);
    showToast('Mantap! Kamu sudah Check-In & siap bermain.');
  };

  const handleTeamChange = (team: 'A' | 'B') => {
    if (!myTicket || !canEditPrefs) return;
    updateTicketPreferences(myTicket.ticketCode, { preferredTeam: team });
    showToast(
      `Berpindah ke ${team === 'A' ? session.teamAName : session.teamBName}.`,
    );
  };

  const handleRoleChange = (role: 'inti' | 'kiper' | 'cadangan') => {
    if (!myTicket || !canEditPrefs) return;
    updateTicketPreferences(myTicket.ticketCode, { preferredRole: role });
    showToast(`Posisi diubah ke ${role.toUpperCase()}.`);
  };

  const handleSaveJersey = () => {
    if (!myTicket || !canEditPrefs) return;
    const parsed = Math.min(99, Math.max(1, Number(jerseyDraft) || 10));
    setJerseyDraft(String(parsed));
    updateTicketPreferences(myTicket.ticketCode, { jerseyNumber: parsed });
    showToast(`Nomor punggung disimpan: #${parsed}.`);
  };

  const handleSendChat = (text: string) => {
    if (!text.trim()) return;
    addLobbyMessage({
      roomCode: session.roomCode,
      senderName: myTicket
        ? `${myTicket.playerName} (#${myTicket.jerseyNumber})`
        : adminAuth?.name ?? 'Wasit',
      senderRole: myTicket ? 'player' : isAdmin ? 'admin' : 'player',
      ticketCode: myTicket?.ticketCode,
      text,
    });
  };

  // 1. Jika kode room tidak cocok
  if (isRoomMismatch) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f17] p-4 text-slate-100">
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-[#131a26] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-black text-white">
            Room <span className="font-mono text-orange-400">{urlCode || '-'}</span>{' '}
            Tidak Ditemukan
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Pastikan kode room sesuai dengan sesi yang sedang dibuka Admin.
            {session.roomCode !== '-' && (
              <>
                {' '}
                Room aktif saat ini adalah{' '}
                <strong className="font-mono text-orange-300">
                  {session.roomCode}
                </strong>
                .
              </>
            )}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {session.roomCode !== '-' && (
              <Link
                to={`/room/${session.roomCode}`}
                className="rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-orange-400"
              >
                Buka Room {session.roomCode}
              </Link>
            )}
            <Link
              to="/"
              className="rounded-xl border border-slate-700 bg-[#0b0f17] px-5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-slate-500"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 2. Gerbang akses: Belum punya tiket / belum di-ACC (kecuali Admin)
  if (!hasApprovedAccess && !isAdmin) {
    const isPending = myTicket?.status === 'pending_acc';
    const isRejected = myTicket?.status === 'rejected';

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f17] p-4 text-slate-100">
        <div className="w-full max-w-md space-y-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-orange-400"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Dashboard</span>
          </Link>

          <div className="rounded-3xl border border-slate-800 bg-[#131a26] p-6 text-center shadow-2xl">
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
                isPending
                  ? 'bg-amber-500/15 text-amber-300'
                  : isRejected
                    ? 'bg-rose-500/15 text-rose-300'
                    : 'bg-slate-800 text-orange-400'
              }`}
            >
              {isPending ? (
                <Clock className="h-7 w-7" />
              ) : isRejected ? (
                <XCircle className="h-7 w-7" />
              ) : (
                <Lock className="h-7 w-7" />
              )}
            </div>

            <h1 className="mt-4 text-xl font-black text-white">
              {isPending
                ? 'Menunggu ACC Pembayaran'
                : isRejected
                  ? 'Pembayaran Ditolak Admin'
                  : 'Lobi Khusus Peserta Ter-ACC'}
            </h1>

            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              {isPending
                ? 'Tiket kamu sudah tercatat. Halaman ini otomatis terbuka begitu Admin memverifikasi nominal unik GoPay dan menekan ACC.'
                : isRejected
                  ? 'Silakan kembali ke Dashboard untuk reset tiket dan mendaftar ulang, atau hubungi Admin.'
                  : `Daftar dulu lewat QRIS pada Dashboard untuk masuk ke Lobi ${session.title} (Room ${session.roomCode}).`}
            </p>

            {myTicket && (
              <div className="mt-4 space-y-1.5 rounded-2xl border border-slate-800 bg-[#0b0f17] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Kode Tiket</span>
                  <span className="font-mono font-black text-orange-300">
                    {myTicket.ticketCode}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Pemain</span>
                  <span className="font-bold text-white">
                    {myTicket.playerName} (#{myTicket.jerseyNumber})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Nominal Unik</span>
                  <span className="font-mono font-black text-white">
                    {formatRupiah(myTicket.totalAmount)}
                  </span>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2">
              <Link
                to="/"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-orange-400"
              >
                <QrCode className="h-4 w-4" />
                <span>
                  {isPending
                    ? 'Lihat Tiket / QRIS di Dashboard'
                    : 'Daftar & Bayar via QRIS'}
                </span>
              </Link>
              <Link
                to="/admin/login"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] px-4 py-2 text-xs font-semibold text-slate-300 hover:border-amber-400/50 hover:text-amber-300"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                <span>Masuk sebagai Admin / Wasit</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0f17] pb-[max(2rem,env(safe-area-inset-bottom))] text-slate-100">
      {/* Header sticky ramah HP */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b0f17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to="/"
              aria-label="Kembali ke Dashboard"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-[#131a26] text-slate-200 transition hover:border-orange-400 hover:text-orange-300"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-white sm:text-sm">
                Lobi <span className="text-orange-400">SaHaBat Mabar</span>
              </p>
              <button
                type="button"
                onClick={handleCopyRoom}
                className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-slate-400 hover:text-orange-300"
              >
                <span>ROOM {session.roomCode}</span>
                {copiedRoom ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              title="Aktifkan/matikan alarm 10 detik terakhir"
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition ${
                soundEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-[#131a26] text-slate-400 hover:text-white'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {soundEnabled ? 'Alarm Aktif' : 'Alarm Mati'}
              </span>
            </button>

            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500 hover:text-slate-950"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Panel Admin</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 pt-5 sm:px-6">
        {isAdmin && !hasApprovedAccess && (
          <div className="flex items-center gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
            <ShieldCheck className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Mode Pantau Wasit / Admin — kamu bisa memantau Lobi &amp; menguji
              tombol timer 10 menit langsung dari sini.
            </span>
          </div>
        )}

        {isTicketRoomOutdated && (
          <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
            Kode room sesi ini telah diperbarui oleh Admin menjadi{' '}
            <strong className="font-mono">{session.roomCode}</strong>. Tiket
            kamu tetap berlaku penuh.
          </div>
        )}

        {toast && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* 1. Hero Timer 10 Menit & Papan Skor */}
        <LobbyTimerCard
          session={session}
          countdown={countdown}
          approvedCount={approvedTickets.length}
          checkedInCount={checkedInCount}
          botCount={botCount}
          isAdmin={isAdmin}
          onAdminStartTimer={() => {
            startTenMinuteTimerNow();
            showToast('Timer Check-In 10 menit berhasil dimulai!');
          }}
          onAdminStartMatch={() => {
            startMatchNow();
            showToast('Match Auto-Play Live dimulai!');
          }}
        />

        {/* 2. Panel Check-In & Pengaturan Tiket User */}
        {hasApprovedAccess && myTicket && (
          <section className="rounded-2xl border border-orange-500/35 bg-[#131a26] p-4 sm:p-5">
            <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
              {/* Identitas tiket & tombol Check-In */}
              <div className="space-y-3 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Tiket Terverifikasi &bull; {myTicket.ticketCode}
                    </p>
                    <h2 className="text-base font-black text-white sm:text-lg">
                      {myTicket.playerName}{' '}
                      <span className="font-mono text-orange-400">
                        #{myTicket.jerseyNumber}
                      </span>
                    </h2>
                  </div>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-1 text-[10px] font-black text-emerald-300">
                    {formatRupiah(myTicket.totalAmount)}
                  </span>
                </div>

                {myTicket.checkedInAt ? (
                  <div className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-black text-emerald-200 sm:text-sm">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    <span>Anda Sudah Check-In &amp; Siap Main!</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleCheckIn}
                    className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-400 ${
                      isCheckinWaiting ? 'animate-pulse' : ''
                    }`}
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    <span>Konfirmasi Siap Main (Check-In)</span>
                  </button>
                )}
              </div>

              {/* Atur Tim, Posisi & Nomor Punggung */}
              <div className="grid gap-3 border-t border-slate-800 pt-4 sm:grid-cols-3 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                <div>
                  <label className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-slate-300">
                    <Shield className="h-3.5 w-3.5 text-orange-400" />
                    <span>Pilih Tim</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={!canEditPrefs}
                      onClick={() => handleTeamChange('A')}
                      className={`min-h-[40px] truncate rounded-xl border px-2 text-xs font-extrabold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        myTicket.preferredTeam === 'A'
                          ? 'border-orange-400 bg-orange-500/20 text-orange-200'
                          : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                      }`}
                    >
                      {session.teamAName}
                    </button>
                    <button
                      type="button"
                      disabled={!canEditPrefs}
                      onClick={() => handleTeamChange('B')}
                      className={`min-h-[40px] truncate rounded-xl border px-2 text-xs font-extrabold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        myTicket.preferredTeam === 'B'
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                      }`}
                    >
                      {session.teamBName}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-bold text-slate-300">
                    Posisi Bermain
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'inti', label: 'Inti' },
                        { id: 'kiper', label: 'Kiper' },
                        { id: 'cadangan', label: 'Cad' },
                      ] as const
                    ).map((role) => (
                      <button
                        key={role.id}
                        type="button"
                        disabled={!canEditPrefs}
                        onClick={() => handleRoleChange(role.id)}
                        className={`min-h-[40px] rounded-xl border px-1.5 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          myTicket.preferredRole === role.id
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                        }`}
                      >
                        {role.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="lobby-jersey"
                    className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-slate-300"
                  >
                    <Hash className="h-3.5 w-3.5 text-slate-400" />
                    <span>No. Punggung</span>
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="lobby-jersey"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={99}
                      disabled={!canEditPrefs}
                      value={jerseyDraft}
                      onChange={(e) => setJerseyDraft(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-2.5 font-mono text-base font-bold text-white focus:border-orange-500 focus:outline-none disabled:opacity-50 sm:text-sm"
                    />
                    <button
                      type="button"
                      disabled={!canEditPrefs}
                      onClick={handleSaveJersey}
                      className="min-h-[40px] shrink-0 rounded-xl bg-slate-800 px-3 text-[11px] font-bold text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Simpan
                    </button>
                  </div>
                </div>
              </div>
            </div>
            {!canEditPrefs && (
              <p className="mt-3 text-[11px] text-amber-300/80">
                Susunan tim dan posisi dikunci karena pertandingan sudah dimulai
                atau selesai.
              </p>
            )}
          </section>
        )}

        {/* 3. Arena 3D Kampung Sore (Full-Width Cinema) */}
        <MiniArenaPreview
          session={session}
          approvedTickets={approvedTickets}
          myTicketCode={myTicket?.ticketCode ?? null}
          isLive={isAutoPlayLive}
        />

        {/* 4. Daftar Skuad Tim A vs Tim B + Obrolan Cepat */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <LobbySquadList
              session={session}
              approvedTickets={approvedTickets}
              myTicketCode={myTicket?.ticketCode ?? null}
              isLive={isAutoPlayLive}
            />
          </div>
          <div className="lg:col-span-5">
            <LobbyQuickChat
              messages={messages}
              myTicketCode={myTicket?.ticketCode ?? null}
              onSendMessage={handleSendChat}
            />
          </div>
        </div>
      </main>
    </div>
  );
}