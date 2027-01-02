import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  QrCode,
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
import { FormationPitchPicker } from '../components/formation/FormationPitchPicker';
import { NgajiLobbyView } from '../components/ngaji/NgajiLobbyView';
import { getSlotMeta } from '../data/formation';
import { getCheckinPhase, isCheckinClosedPhase, useLobbyCountdown } from '../hooks/useLobbyCountdown';
import { useAdminAuth } from '../lib/adminAuth';
import {
  addLobbyMessage,
  subscribeStoreError,
  checkInTicket,
  formatRupiah,
  loadLobbyMessages,
  loadMyTicket,
  loadNgajiSession,
  loadSession,
  loadTickets,
  startMatchNow,
  startTenMinuteTimerNow,
  subscribeStore,
  updateTicketPreferences,
  fetchSessionSlotOccupancy,
  saveSession,
  type SlotOccupancy,
} from '../lib/mabarStore';
import type { LobbyChatMessage,
  MabarSession,
  ParticipantTicket, GoalScorerRecord } from '../types/mabar';

function SportRoomLobbyPage() {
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
  const [spectatorMode, setSpectatorMode] = useState(false);
  const [showPitchEditor, setShowPitchEditor] = useState(false);
  const [slotOccupancy, setSlotOccupancy] = useState<SlotOccupancy[]>([]);

  useEffect(() => {
    let active = true;
    const refreshSlots = async () => {
      const rows = await fetchSessionSlotOccupancy(session.id);
      if (active) setSlotOccupancy(rows);
    };
    void refreshSlots();
    const unsub = subscribeStore(() => {
      void refreshSlots();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [session.id]);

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

  const checkinPhase = getCheckinPhase(session.status, countdown);
  const isCheckinClosed = isCheckinClosedPhase(checkinPhase);
  const isCheckinWaiting =
    session.status === 'checkin_10m' && !countdown.isExpired;
  const isAutoPlayLive = checkinPhase === 'live';
  const isFinished = checkinPhase === 'finished';
  const canEditPrefs = !isCheckinClosed && !isFinished;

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
  const checkedInTickets = useMemo(
    () => approvedTickets.filter((t) => Boolean(t.checkedInAt)),
    [approvedTickets],
  );
  const lateNoShowTickets = useMemo(
    () => (isCheckinClosed ? approvedTickets.filter((t) => !t.checkedInAt) : []),
    [approvedTickets, isCheckinClosed],
  );
  const activeLineupTickets = isCheckinClosed
    ? checkedInTickets
    : approvedTickets;
  const checkedInCount = checkedInTickets.length;
  const botCount = Math.max(0, session.maxSlots - activeLineupTickets.length);

  const isRoomMismatch =
    session.roomCode === '-' ||
    (urlCode.length > 0 && urlCode !== session.roomCode.toUpperCase());

  const hasApprovedAccess = myTicket?.status === 'approved';
  const needsCheckInGate = Boolean(
    hasApprovedAccess && myTicket && !myTicket.checkedInAt && !isAdmin,
  );
  const showCheckInGateOnly = needsCheckInGate && !spectatorMode;
  const canControlPlayer = Boolean(
    isAdmin || (hasApprovedAccess && myTicket?.checkedInAt && !spectatorMode),
  );
  const [liveScore, setLiveScore] = useState<{ a: number; b: number } | null>(null);
  const [liveScorers, setLiveScorers] = useState<GoalScorerRecord[]>([]);
  const [localMaghrib, setLocalMaghrib] = useState(false);
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    if (session.status === 'checkin_10m' || session.status === 'open_registration') {
      setLiveScore(null);
      setLiveScorers([]);
      setLocalMaghrib(false);
    }
  }, [session.id, session.status]);
  const displayScorers =
    liveScorers.length > 0 ? liveScorers : session.goalScorers ?? [];
  const displaySession = useMemo(() => {
    if (!liveScore && !localMaghrib && liveScorers.length === 0) return session;
    return {
      ...session,
      scoreA: liveScore ? liveScore.a : session.scoreA,
      scoreB: liveScore ? liveScore.b : session.scoreB,
      goalScorers: displayScorers,
      status:
        localMaghrib && session.status !== 'finished'
          ? ('finished' as const)
          : session.status,
    };
  }, [session, liveScore, liveScorers, localMaghrib, displayScorers]);
  const handleLiveScoreChange = (
    scoreA: number,
    scoreB: number,
    scorers: GoalScorerRecord[],
  ) => {
    setLiveScore({ a: scoreA, b: scoreB });
    setLiveScorers(scorers);
    if (isAdmin && sessionRef.current.status !== 'finished') {
      const nextSession = {
        ...sessionRef.current,
        scoreA,
        scoreB,
        goalScorers: scorers,
      };
      sessionRef.current = nextSession;
      saveSession(nextSession);
    }
  };
  const handleMatchEnd = (
    scoreA: number,
    scoreB: number,
    scorers: GoalScorerRecord[],
  ) => {
    setLiveScore({ a: scoreA, b: scoreB });
    setLiveScorers(scorers);
    setLocalMaghrib(true);
    if (isAdmin && sessionRef.current.status !== 'finished') {
      const nextSession = {
        ...sessionRef.current,
        status: 'finished' as const,
        scoreA,
        scoreB,
        goalScorers: scorers,
      };
      sessionRef.current = nextSession;
      saveSession(nextSession);
    }
  };
  const mySlotMeta = getSlotMeta(myTicket?.preferredSlot);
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
    if (isCheckinClosed) {
      showToast('Check-In sudah ditutup (sisa <= 04:00). Slot kamu diisi Bot AI.');
      return;
    }
    checkInTicket(myTicket.ticketCode);
    showToast('Mantap! Kamu sudah Check-In & siap bermain.');
  };

  const handleSelectSlot = (team: 'A' | 'B', slot: number) => {
    if (!myTicket || !canEditPrefs || slot === 0) return;
    const meta = getSlotMeta(slot);
    updateTicketPreferences(myTicket.ticketCode, {
      preferredTeam: team,
      preferredRole: 'inti',
      preferredSlot: slot,
    });
    const teamLabel = team === 'A' ? session.teamAName : session.teamBName;
    showToast(`Posisi diubah ke ${teamLabel} - ${meta ? `${meta.code} (${meta.label})` : `Slot ${slot + 1}`}.`);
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
          session={displaySession}
          countdown={countdown}
          approvedCount={approvedTickets.length}
          checkedInCount={checkedInCount}
          botCount={botCount}
          lateNoShowCount={lateNoShowTickets.length}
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

        {/* 2. Gerbang Check-In (Arena 3D baru terbuka setelah klik Check-In) */}
        {showCheckInGateOnly && myTicket ? (
          <section className="space-y-5 rounded-3xl border border-orange-500/40 bg-[#131a26] p-5 shadow-2xl sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  Tahap Wajib Sebelum Masuk Arena 3D &bull; {myTicket.ticketCode}
                </p>
                <h2 className="mt-1 text-xl font-black text-white sm:text-2xl">
                  Check-In Kehadiran: {myTicket.playerName}{' '}
                  <span className="font-mono text-orange-400">
                    #{myTicket.jerseyNumber}
                  </span>
                </h2>
                <p className="mt-1 text-xs text-slate-300">
                  Tim:{' '}
                  <strong className="text-white">
                    {myTicket.preferredTeam === 'A' ? session.teamAName : session.teamBName}
                  </strong>{' '}
                  &bull; Posisi:{' '}
                  <strong className="text-emerald-300">
                    {mySlotMeta
                      ? `${mySlotMeta.code} (${mySlotMeta.label})`
                      : myTicket.preferredRole.toUpperCase()}
                  </strong>
                </p>
              </div>
              <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-black text-emerald-300">
                {formatRupiah(myTicket.totalAmount)} &bull; LUNAS
              </span>
            </div>

            {(isCheckinClosed || isFinished) ? (
              <div className="space-y-3 rounded-2xl border border-rose-500/40 bg-rose-500/15 p-4 text-center">
                <p className="text-sm font-black text-rose-200">
                  {isFinished
                    ? 'Pertandingan Sudah Selesai — Pendaftaran & Check-In Ditutup'
                    : isAutoPlayLive
                      ? 'Pertandingan Sudah Dimulai (Auto-Play Live) — Slot Diisi Bot AI'
                      : 'Check-In Sudah Ditutup Otomatis (Sisa ≤ 04:00) — Slot Diisi Bot AI'}
                </p>
                <p className="text-xs text-rose-200/80">
                  {isFinished
                    ? 'Tiket kamu tetap tercatat di riwayat sesi ini. Kamu masih bisa membuka daftar skuad dan tampilan Arena 3D.'
                    : isAutoPlayLive
                      ? 'Batas Check-In sudah lewat karena laga sedang berlangsung. Kamu tetap bisa menonton jalannya pertandingan lewat Mode Penonton 3D.'
                      : 'Tiket kamu tetap tercatat. Hubungi wasit/admin jika ada kendala, atau tetap tonton jalannya laga.'}
                </p>
                <button
                  type="button"
                  onClick={() => setSpectatorMode(true)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-600 bg-[#0b0f17] px-5 py-2.5 text-xs font-bold text-white transition hover:border-sky-400 hover:text-sky-200"
                >
                  {isFinished
                    ? 'Lihat Skuad & Arena 3D'
                    : 'Tonton Pertandingan (Mode Penonton 3D)'}
                </button>
              </div>
            ) : (
              <div className="space-y-2 rounded-2xl border border-orange-500/35 bg-orange-500/10 p-4">
                <button
                  type="button"
                  onClick={handleCheckIn}
                  className={`flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-3 text-base font-black text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-400 active:scale-[0.98] ${
                    isCheckinWaiting ? 'animate-pulse' : ''
                  }`}
                >
                  <CheckCircle2 className="h-5 w-5" />
                  <span>Konfirmasi Siap Main (Check-In) &amp; Buka Arena 3D</span>
                </button>
                <p className="text-center text-[11px] font-semibold text-amber-300/95">
                  Arena 3D terbuka otomatis setelah kamu klik Check-In. Batas tutup otomatis: sisa 04:00.
                </p>
              </div>
            )}

            <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-8">
                <FormationPitchPicker
                  teamAName={session.teamAName}
                  teamBName={session.teamBName}
                  selectedTeam={myTicket.preferredTeam}
                  selectedSlot={myTicket.preferredSlot ?? null}
                  occupancy={slotOccupancy}
                  myCurrentTeam={myTicket.preferredTeam}
                  myCurrentSlot={myTicket.preferredSlot ?? null}
                  disabled={!canEditPrefs}
                  compact
                  onTeamTabChange={(team) => {
                    if (!canEditPrefs) return;
                    if (team === myTicket.preferredTeam) return;
                    const fallbackSlot = [6, 5, 4, 3, 2, 1, 0].find(
                      (s) =>
                        !slotOccupancy.some(
                          (o) => o.preferredTeam === team && o.preferredSlot === s,
                        ),
                    );
                    if (fallbackSlot !== undefined) {
                      handleSelectSlot(team, fallbackSlot);
                    } else {
                      showToast('Semua posisi di tim ini sudah terisi.');
                    }
                  }}
                  onSelectSlot={handleSelectSlot}
                />
              </div>

              <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b0f17]/80 p-4 lg:col-span-4">
                <p className="text-xs font-black uppercase tracking-wider text-slate-300">
                  Nomor Punggung
                </p>
                <div className="flex gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={99}
                    disabled={!canEditPrefs}
                    value={jerseyDraft}
                    onChange={(e) => setJerseyDraft(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#131a26] px-3 font-mono text-base font-bold text-white focus:border-orange-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <button
                    type="button"
                    disabled={!canEditPrefs}
                    onClick={handleSaveJersey}
                    className="min-h-[42px] shrink-0 rounded-xl bg-slate-800 px-4 text-xs font-bold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Simpan
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  Kamu masih bisa memindahkan posisi pada formasi 1-3-2-1 atau nomor punggung selama sisa waktu belum menyentuh <strong className="text-amber-300">04:00</strong>.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <>
            {hasApprovedAccess && myTicket && (
              <section className="rounded-2xl border border-emerald-500/35 bg-[#131a26] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    <div>
                      <p className="text-xs font-black text-emerald-200">
                        {myTicket.checkedInAt
                          ? `Siap Main • ${myTicket.playerName} #${myTicket.jerseyNumber}`
                          : `Mode Penonton • ${myTicket.playerName} #${myTicket.jerseyNumber}`}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {myTicket.preferredTeam === 'A' ? session.teamAName : session.teamBName} &bull;{' '}
                        {mySlotMeta
                          ? `${mySlotMeta.code} (${mySlotMeta.label})`
                          : myTicket.preferredRole.toUpperCase()}
                      </p>
                    </div>
                  </div>

                  {canEditPrefs && (
                    <button
                      type="button"
                      onClick={() => setShowPitchEditor((prev) => !prev)}
                      className="min-h-[38px] rounded-xl border border-slate-700 bg-[#0b0f17] px-3.5 text-xs font-bold text-slate-200 transition hover:border-emerald-400 hover:text-emerald-200"
                    >
                      {showPitchEditor ? 'Tutup Formasi' : 'Ubah Posisi Formasi'}
                    </button>
                  )}
                </div>

                {showPitchEditor && canEditPrefs && (
                  <div className="mt-4 grid gap-4 border-t border-slate-800 pt-4 lg:grid-cols-12">
                    <div className="lg:col-span-8">
                      <FormationPitchPicker
                        teamAName={session.teamAName}
                        teamBName={session.teamBName}
                        selectedTeam={myTicket.preferredTeam}
                        selectedSlot={myTicket.preferredSlot ?? null}
                        occupancy={slotOccupancy}
                        myCurrentTeam={myTicket.preferredTeam}
                        myCurrentSlot={myTicket.preferredSlot ?? null}
                        compact
                        onTeamTabChange={(team) => {
                          if (team === myTicket.preferredTeam) return;
                          const fallbackSlot = [6, 5, 4, 3, 2, 1, 0].find(
                            (s) =>
                              !slotOccupancy.some(
                                (o) => o.preferredTeam === team && o.preferredSlot === s,
                              ),
                          );
                          if (fallbackSlot !== undefined) {
                            handleSelectSlot(team, fallbackSlot);
                          }
                        }}
                        onSelectSlot={handleSelectSlot}
                      />
                    </div>
                    <div className="space-y-2 lg:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-300">
                        Nomor Punggung (1-99)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={99}
                          value={jerseyDraft}
                          onChange={(e) => setJerseyDraft(e.target.value)}
                          className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-2.5 font-mono text-base font-bold text-white"
                        />
                        <button
                          type="button"
                          onClick={handleSaveJersey}
                          className="min-h-[40px] shrink-0 rounded-xl bg-slate-800 px-3 text-[11px] font-bold text-white hover:bg-slate-700"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 3. Arena 3D Kampung Sore (Full-Width Cinema) */}
            <MiniArenaPreview
              session={displaySession}
              approvedTickets={activeLineupTickets}
              myTicketCode={myTicket?.ticketCode ?? null}
              isLive={isAutoPlayLive}
              canControl={canControlPlayer}
              onScoreChange={handleLiveScoreChange}
              onMatchEnd={handleMatchEnd}
            />

            {(isFinished || localMaghrib || displayScorers.length > 0) && (
              <section className="rounded-2xl border border-amber-500/35 bg-[#131a26] p-4 shadow-lg">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                    {isFinished || localMaghrib
                      ? 'Maghrib — Rekap Pencetak Gol & Skor Akhir'
                      : 'Pencetak Gol Sementara (Live)'}
                  </p>
                  <span className="rounded-full bg-[#0b0f17] px-3 py-0.5 font-mono text-xs font-black text-white">
                    {displaySession.teamAName} {displaySession.scoreA ?? 0} - {displaySession.scoreB ?? 0} {displaySession.teamBName}
                  </span>
                </div>
                {displayScorers.length === 0 ? (
                  <p className="mt-2.5 text-xs text-slate-400">
                    Tidak ada gol tercipta pada pertandingan ini.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(['A', 'B'] as const).map((teamKey) => {
                      const list = displayScorers.filter((sc) => sc.team === teamKey);
                      const teamLabel = teamKey === 'A' ? displaySession.teamAName : displaySession.teamBName;
                      const accent = teamKey === 'A' ? 'text-orange-300' : 'text-sky-300';
                      return (
                        <div key={teamKey} className="rounded-xl border border-slate-800 bg-[#0b0f17]/80 p-3">
                          <p className={`text-[11px] font-black uppercase tracking-wide ${accent}`}>
                            {teamLabel}
                          </p>
                          {list.length === 0 ? (
                            <p className="mt-1.5 text-[11px] text-slate-500">Belum ada gol</p>
                          ) : (
                            <ul className="mt-2 space-y-1 text-xs">
                              {list.map((sc) => (
                                <li
                                  key={`${sc.team}-${sc.name}-${sc.jerseyNumber}`}
                                  className="flex items-center justify-between gap-2 text-slate-200"
                                >
                                  <span className="truncate font-semibold">
                                    {sc.name} {sc.jerseyNumber > 0 ? `#${sc.jerseyNumber}` : ''}
                                  </span>
                                  <span className="shrink-0 font-mono text-[11px] font-black text-amber-300">
                                    {sc.goals} Gol
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* 4. Daftar Skuad Tim A vs Tim B + Obrolan Cepat */}
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <LobbySquadList
                  session={session}
                  approvedTickets={activeLineupTickets}
                  myTicketCode={myTicket?.ticketCode ?? null}
                  isLive={isAutoPlayLive}
                />

                {lateNoShowTickets.length > 0 && (
                  <section className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4">
                    <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                      Belum Check-In Sebelum 04:00 ({lateNoShowTickets.length}) &bull; Slot Diisi Bot AI
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {lateNoShowTickets.map((late) => (
                        <span
                          key={late.ticketCode}
                          className="rounded-full border border-amber-400/30 bg-[#0b0f17]/80 px-3 py-1 text-[11px] font-bold text-amber-100"
                        >
                          {late.playerName} #{late.jerseyNumber} ({late.preferredTeam === 'A' ? session.teamAName : session.teamBName})
                        </span>
                      ))}
                    </div>
                  </section>
                )}
              </div>
              <div className="lg:col-span-5">
                <LobbyQuickChat
                  messages={messages}
                  myTicketCode={myTicket?.ticketCode ?? null}
                  onSendMessage={handleSendChat}
                />
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export function RoomLobbyPage() {
  const { code } = useParams<{ code: string }>();
  const urlCode = (code ?? '').trim().toUpperCase();
  const [ngajiRoomCode, setNgajiRoomCode] = useState(() =>
    loadNgajiSession().roomCode.toUpperCase(),
  );

  useEffect(() => {
    return subscribeStore(() => {
      setNgajiRoomCode(loadNgajiSession().roomCode.toUpperCase());
    });
  }, []);

  if (urlCode && ngajiRoomCode !== '-' && urlCode === ngajiRoomCode) {
    return <NgajiLobbyView roomCode={urlCode} />;
  }
  return <SportRoomLobbyPage />;
}