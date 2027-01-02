import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteTrack,
} from 'livekit-client';
import {
  ArrowLeft,
  Bookmark,
  Box,
  Check,
  CheckCircle2,
  Copy,
  Heart,
  LayoutGrid,
  Lock,
  Mic,
  MicOff,
  Radio,
  Send,
  ShieldCheck,
  SkipForward,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Arena3DSurau } from '../lobby/Arena3DSurau';
import { useAdminAuth } from '../../lib/adminAuth';
import {
  requestNgajiVoiceToken,
  syncNgajiVoiceTurn,
} from '../../lib/ngajiVoice';
import {
  addLobbyMessage,
  checkInTicket,
  loadLobbyMessages,
  loadMyNgajiTicket,
  loadNgajiSession,
  loadNgajiTickets,
  saveSession,
  subscribeStore,
  subscribeStoreError,
  updateNgajiTurnState,
} from '../../lib/mabarStore';
import type {
  LobbyChatMessage,
  MabarSession,
  ParticipantTicket,
} from '../../types/mabar';

interface NgajiLobbyViewProps {
  roomCode: string;
}

type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export function NgajiLobbyView({ roomCode }: NgajiLobbyViewProps) {
  const { auth: adminAuth } = useAdminAuth();
  const isAdmin = Boolean(adminAuth);

  const [session, setSession] = useState<MabarSession>(() => loadNgajiSession());
  const [tickets, setTickets] = useState<ParticipantTicket[]>(() =>
    loadNgajiTickets(),
  );
  const [myTicket, setMyTicket] = useState<ParticipantTicket | null>(() =>
    loadMyNgajiTicket(),
  );
  const [messages, setMessages] = useState<LobbyChatMessage[]>(() =>
    loadLobbyMessages(loadNgajiSession().roomCode),
  );
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [chatInput, setChatInput] = useState('');
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [toast, setToast] = useState('');

  // LiveKit audio state
  const roomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const activeReaderRef = useRef<string | null>(null);
  const userSelfMutedRef = useRef(false);

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [voiceError, setVoiceError] = useState('');
  const [voiceAttempt, setVoiceAttempt] = useState(0);
  const [canPlayback, setCanPlayback] = useState(true);
  const [canPublishMic, setCanPublishMic] = useState(false);
  const [isMicEnabled, setIsMicEnabled] = useState(false);
  const [userSelfMuted, setUserSelfMuted] = useState(false);
  const [micError, setMicError] = useState('');
  const [isUstadzSpeaking, setIsUstadzSpeaking] = useState(false);
  const [activeSpeakerLevel, setActiveSpeakerLevel] = useState(0);
  const [connectedCount, setConnectedCount] = useState(0);

  useEffect(() => {
    const sync = () => {
      const nextSession = loadNgajiSession();
      setSession(nextSession);
      setTickets(loadNgajiTickets());
      setMyTicket(loadMyNgajiTicket());
      setMessages(loadLobbyMessages(nextSession.roomCode));
    };
    sync();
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
  }, [roomCode]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 2800);
  }, []);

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

  const ikhwanList = useMemo(
    () => approvedQueue.filter((t) => (t.participantGender ?? 'L') === 'L'),
    [approvedQueue],
  );
  const akhwatList = useMemo(
    () => approvedQueue.filter((t) => t.participantGender === 'P'),
    [approvedQueue],
  );
  const showSatir = ikhwanList.length > 0 && akhwatList.length > 0;

  const activeReader = useMemo(
    () =>
      approvedQueue.find(
        (t) => t.ticketCode === session.ngajiCurrentTicketCode,
      ) ?? null,
    [approvedQueue, session.ngajiCurrentTicketCode],
  );

  const hasApprovedAccess = myTicket?.status === 'approved';
  const canJoinAudio = isAdmin || hasApprovedAccess;
  const isMyTurn = Boolean(
    !isAdmin && myTicket && activeReader?.ticketCode === myTicket.ticketCode,
  );
  const canCheckIn = Boolean(
    hasApprovedAccess &&
      myTicket &&
      !myTicket.checkedInAt &&
      session.status !== 'unscheduled' &&
      session.status !== 'finished',
  );

  useEffect(() => {
    activeReaderRef.current = session.ngajiCurrentTicketCode ?? null;
  }, [session.ngajiCurrentTicketCode]);

  useEffect(() => {
    userSelfMutedRef.current = userSelfMuted;
  }, [userSelfMuted]);

  const updateParticipantCount = useCallback((room: Room) => {
    setConnectedCount(1 + room.remoteParticipants.size);
  }, []);

  // Koneksi ke LiveKit Self-Host saat pengguna sah berada di ruang Surau
  useEffect(() => {
    if (!canJoinAudio) return;
    const effectiveRoomCode = (session.roomCode || roomCode || '').trim().toUpperCase();
    if (!effectiveRoomCode || effectiveRoomCode === '-') return;

    let cancelled = false;
    const room = new Room({
      adaptiveStream: true,
      dynacast: false,
      audioCaptureDefaults: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    roomRef.current = room;

    const handleTrackSubscribed = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      const el = track.attach();
      el.autoplay = true;
      el.setAttribute('playsinline', 'true');
      el.setAttribute('data-lk-audio', 'true');
      audioContainerRef.current?.appendChild(el);
    };

    const handleTrackUnsubscribed = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      track.detach().forEach((el) => el.remove());
    };

    const handlePlaybackChanged = () => {
      setCanPlayback(room.canPlaybackAudio);
    };

    const handlePermissionsChanged = () => {
      const allowed = Boolean(room.localParticipant.permissions?.canPublish);
      setCanPublishMic(allowed);
      if (!allowed) {
        setIsMicEnabled(false);
        setUserSelfMuted(false);
        setMicError('');
        void room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      }
    };

    const handleActiveSpeakers = (speakers: Participant[]) => {
      let ustadzTalking = false;
      let maxLevel = 0;
      const currentCode = activeReaderRef.current;

      for (const sp of speakers) {
        const lvl = sp.audioLevel || 0;
        if (sp.identity.startsWith('ustadz:')) {
          ustadzTalking = true;
          if (lvl > maxLevel) maxLevel = lvl;
        } else if (currentCode && sp.identity === `jamaah:${currentCode}`) {
          if (lvl > maxLevel) maxLevel = lvl;
        }
      }
      setIsUstadzSpeaking(ustadzTalking);
      setActiveSpeakerLevel(maxLevel);
    };

    const handleParticipantChange = () => updateParticipantCount(room);

    room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    room.on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed);
    room.on(RoomEvent.AudioPlaybackStatusChanged, handlePlaybackChanged);
    room.on(RoomEvent.ParticipantPermissionsChanged, handlePermissionsChanged);
    room.on(RoomEvent.ActiveSpeakersChanged, handleActiveSpeakers);
    room.on(RoomEvent.ParticipantConnected, handleParticipantChange);
    room.on(RoomEvent.ParticipantDisconnected, handleParticipantChange);
    room.on(RoomEvent.Reconnecting, () => setVoiceStatus('reconnecting'));
    room.on(RoomEvent.Reconnected, () => {
      setVoiceStatus('connected');
      setCanPublishMic(Boolean(room.localParticipant.permissions?.canPublish));
      updateParticipantCount(room);
    });
    room.on(RoomEvent.Disconnected, () => {
      setVoiceStatus('idle');
      setIsMicEnabled(false);
      setCanPublishMic(false);
      setIsUstadzSpeaking(false);
      setActiveSpeakerLevel(0);
      setConnectedCount(0);
    });

    const connect = async () => {
      setVoiceStatus('connecting');
      setVoiceError('');
      setMicError('');
      try {
        const grant = await requestNgajiVoiceToken(effectiveRoomCode);
        if (cancelled) return;
        await room.connect(grant.url, grant.token, { autoSubscribe: true });
        if (cancelled) {
          await room.disconnect();
          return;
        }
        setVoiceStatus('connected');
        setCanPlayback(room.canPlaybackAudio);
        setCanPublishMic(
          Boolean(room.localParticipant.permissions?.canPublish ?? grant.canPublish),
        );
        updateParticipantCount(room);
        await room.startAudio().catch(() => {
          setCanPlayback(room.canPlaybackAudio);
        });
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Tidak dapat tersambung ke audio LiveKit.';
        setVoiceError(msg);
        setVoiceStatus('error');
      }
    };

    void connect();

    const containerEl = audioContainerRef.current;
    return () => {
      cancelled = true;
      roomRef.current = null;
      void room.disconnect();
      if (containerEl) {
        containerEl.innerHTML = '';
      }
    };
  }, [canJoinAudio, session.roomCode, roomCode, voiceAttempt, updateParticipantCount]);

  // Reset status self-mute setiap kali giliran berpindah
  useEffect(() => {
    setUserSelfMuted(false);
    setMicError('');
  }, [isMyTurn]);

  // Auto-mic khusus jamaah: menyala otomatis saat giliran + diizinkan server, mati saat bukan giliran
  useEffect(() => {
    const room = roomRef.current;
    if (!room || voiceStatus !== 'connected' || isAdmin) return;

    const shouldBeOn = isMyTurn && canPublishMic && !userSelfMuted;
    let cancelled = false;

    const applyMic = async () => {
      try {
        await room.localParticipant.setMicrophoneEnabled(shouldBeOn);
        if (!cancelled) {
          setIsMicEnabled(shouldBeOn);
          setMicError('');
        }
      } catch (err) {
        if (!cancelled) {
          setIsMicEnabled(false);
          if (shouldBeOn) {
            const msg =
              err instanceof Error
                ? err.message
                : 'Izin mikrofon ditolak browser. Ketuk tombol Nyalakan Mic.';
            setMicError(msg);
          }
        }
      }
    };

    void applyMic();
    return () => {
      cancelled = true;
    };
  }, [voiceStatus, isAdmin, isMyTurn, canPublishMic, userSelfMuted]);

  const handleEnablePlayback = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.startAudio();
      setCanPlayback(room.canPlaybackAudio);
      showToast('Audio surau aktif!');
    } catch {
      showToast('Ketuk lagi untuk mengizinkan audio di browser.');
    }
  };

  const handleToggleUstadzMic = async () => {
    const room = roomRef.current;
    if (!room || voiceStatus !== 'connected') {
      showToast('Audio LiveKit belum tersambung.');
      return;
    }
    const next = !isMicEnabled;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setIsMicEnabled(next);
      setMicError('');
      showToast(next ? 'Mic Koreksi Ustadz AKTIF.' : 'Mic Koreksi Ustadz dimatikan.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal mengakses mikrofon perangkat.';
      setMicError(msg);
      showToast(msg);
    }
  };

  const handleToggleMyReaderMic = async () => {
    const room = roomRef.current;
    if (!room || !isMyTurn || !canPublishMic) return;
    const nextMuted = !userSelfMuted;
    setUserSelfMuted(nextMuted);
    if (!nextMuted) {
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
        setIsMicEnabled(true);
        setMicError('');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Izinkan mikrofon pada browser kamu.';
        setMicError(msg);
      }
    }
  };

  const handleCopyRoom = () => {
    void navigator.clipboard?.writeText(session.roomCode);
    setCopiedRoom(true);
    window.setTimeout(() => setCopiedRoom(false), 1800);
  };

  const handleCheckIn = () => {
    if (!myTicket) return;
    checkInTicket(myTicket.ticketCode);
    showToast('Alhamdulillah, kehadiranmu tercatat di surau!');
  };

  const handleNextTurn = () => {
    if (!isAdmin || approvedQueue.length === 0) return;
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
      showToast(`Giliran baca: ${nextCandidate.playerName}`);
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
    showToast(`Putaran ${nextRound} dimulai dari ${first.playerName}.`);
  };

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = chatInput.trim();
    if (!cleaned) return;
    addLobbyMessage({
      roomCode: session.roomCode,
      senderName: isAdmin
        ? session.ngajiUstadzName || 'Ustadz'
        : myTicket?.playerName || 'Jamaah',
      senderRole: isAdmin ? 'admin' : 'player',
      ticketCode: isAdmin ? undefined : myTicket?.ticketCode,
      text: cleaned.slice(0, 400),
    });
    setChatInput('');
  };

  // Gerbang akses jamaah yang belum di-ACC
  if (!isAdmin && !hasApprovedAccess) {
    const isPending = myTicket?.status === 'pending_acc';
    return (
      <div className="min-h-screen bg-[#0b1012] px-4 py-12 text-slate-100">
        <div className="mx-auto max-w-md rounded-2xl border border-emerald-500/30 bg-[#11191d] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-black text-white">
            {isPending
              ? 'Menunggu ACC Admin / Ustadz'
              : 'Ruang Halaqah Khusus Jamaah Terdaftar'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            {isPending
              ? `Pendaftaran atas nama ${myTicket.playerName} (${myTicket.ticketCode}) sedang menunggu persetujuan Admin. Biaya gratis — infaq terbaik untuk pengembangan komunitas bersifat sukarela.`
              : `Daftar terlebih dahulu melalui Dashboard untuk masuk ke room ${session.roomCode}. Pendaftaran gratis (Rp 0) dan tetap lewat ACC Admin.`}
          </p>
          <div className="mt-4 flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-200">
            <Heart className="h-3.5 w-3.5 shrink-0" />
            <span>Infaq terbaik untuk pengembangan komunitas</span>
          </div>
          <div className="mt-5 flex flex-col gap-2">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              Kembali ke Dashboard
            </Link>
            <Link
              to="/admin/login"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] px-4 py-2 text-xs font-semibold text-slate-300 hover:border-emerald-400/60"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Masuk sebagai Ustadz / Admin</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b1012] pb-[max(2rem,env(safe-area-inset-bottom))] text-slate-100">
      {/* Penampung elemen audio remote LiveKit */}
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b1012]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to="/"
              aria-label="Kembali ke Dashboard"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-[#11191d] text-slate-200 hover:border-emerald-400 hover:text-emerald-300"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-white sm:text-sm">
                {session.title}
              </p>
              <button
                type="button"
                onClick={handleCopyRoom}
                className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-emerald-300 hover:text-emerald-200"
              >
                <span>ROOM {session.roomCode}</span>
                {copiedRoom ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`hidden items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold sm:inline-flex ${
                voiceStatus === 'connected'
                  ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                  : voiceStatus === 'error'
                    ? 'border border-rose-500/35 bg-rose-500/15 text-rose-300'
                    : 'border border-slate-700 bg-[#11191d] text-slate-300'
              }`}
            >
              <Radio className="h-3 w-3" />
              <span>
                {voiceStatus === 'connected'
                  ? `Audio Aktif (${connectedCount})`
                  : voiceStatus === 'connecting'
                    ? 'Menghubungkan...'
                    : voiceStatus === 'reconnecting'
                      ? 'Menyambung ulang...'
                      : voiceStatus === 'error'
                        ? 'Audio Terputus'
                        : 'Audio Siaga'}
              </span>
            </span>

            <button
              type="button"
              onClick={() => setViewMode(viewMode === '3d' ? '2d' : '3d')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-700 bg-[#11191d] px-3 text-[11px] font-bold text-slate-200 hover:border-emerald-400"
            >
              {viewMode === '3d' ? (
                <>
                  <LayoutGrid className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Mode 2D</span>
                </>
              ) : (
                <>
                  <Box className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Surau 3D</span>
                </>
              )}
            </button>
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 text-[11px] font-extrabold text-emerald-300 hover:bg-emerald-500/25"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Panel Ustadz</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        {toast && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Banner iOS Safari jika autoplay audio diblokir browser */}
        {voiceStatus === 'connected' && !canPlayback && (
          <button
            type="button"
            onClick={() => void handleEnablePlayback()}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-400/60 bg-amber-500/20 px-4 py-3 text-left transition hover:bg-amber-500/30"
          >
            <div className="flex items-center gap-2.5">
              <VolumeX className="h-5 w-5 shrink-0 text-amber-300" />
              <div>
                <p className="text-xs font-black text-white">
                  Ketuk di sini untuk mendengar suara Surau
                </p>
                <p className="text-[11px] text-amber-100/80">
                  Browser HP memerlukan 1 ketukan agar audio pengajian bisa diputar.
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-black text-slate-950">
              Putar Suara
            </span>
          </button>
        )}

        {/* Banner Check-In */}
        {canCheckIn && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-3">
            <div>
              <p className="text-xs font-black text-white">
                Konfirmasi Kehadiran di Surau
              </p>
              <p className="text-[11px] text-emerald-200/85">
                Tandai hadir supaya namamu muncul paling atas di antrean giliran baca.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCheckIn}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              Saya Hadir di Surau
            </button>
          </div>
        )}

        {/* Target & Bookmark */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#11191d] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-bold text-white">
              Target:{' '}
              <span className="text-emerald-300">
                {session.ngajiTarget || 'Tadarus Bersama'}
              </span>
            </span>
            <span className="text-slate-400">
              Ustadz:{' '}
              <strong className="text-amber-300">
                {session.ngajiUstadzName || 'Ustadz'}
              </strong>
            </span>
            <span className="text-slate-400">
              Putaran ke-<strong className="text-white">{session.ngajiRound ?? 1}</strong>
            </span>
          </div>
          {session.ngajiBookmark && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-[11px] font-bold text-amber-200">
              <Bookmark className="h-3 w-3 shrink-0" />
              <span>{session.ngajiBookmark}</span>
            </span>
          )}
        </div>

        {/* Grid Utama: Surau 3D / 2D + Sidebar */}
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {viewMode === '3d' ? (
              <Arena3DSurau
                session={session}
                approvedTickets={approvedQueue}
                myTicketCode={myTicket?.ticketCode ?? null}
                activeReaderTicketCode={session.ngajiCurrentTicketCode ?? null}
                isUstadzSpeaking={isUstadzSpeaking || (isAdmin && isMicEnabled)}
                activeSpeakerLevel={activeSpeakerLevel}
                onSwitch2D={() => setViewMode('2d')}
              />
            ) : (
              <div className="rounded-2xl border border-emerald-500/30 bg-[#11191d] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                    <Users className="h-4 w-4" />
                    <span>Denah 2D Halaqah ({approvedQueue.length} Jamaah)</span>
                  </span>
                  {showSatir && (
                    <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                      Tirai Sutra Aktif
                    </span>
                  )}
                </div>

                {/* Posisi Ustadz */}
                <div className="mx-auto mb-5 max-w-xs rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-center">
                  <p className="text-xs font-black text-amber-200">
                    {session.ngajiUstadzName || 'Ustadz'} (Mihrab)
                  </p>
                </div>

                <div className={`grid gap-4 ${showSatir ? 'sm:grid-cols-[1fr_auto_1fr]' : 'sm:grid-cols-1'}`}>
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-sky-300">
                      Jamaah Ikhwan ({ikhwanList.length})
                    </p>
                    {ikhwanList.length === 0 ? (
                      <p className="text-xs text-slate-500">Belum ada jamaah ikhwan.</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {ikhwanList.map((t) => (
                          <div
                            key={t.ticketCode}
                            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                              t.ticketCode === session.ngajiCurrentTicketCode
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                : 'border-slate-800 bg-[#0b1012] text-slate-200'
                            }`}
                          >
                            {t.playerName}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {showSatir && (
                    <div className="hidden w-1 rounded-full bg-gradient-to-b from-amber-300/20 via-amber-200/80 to-amber-300/20 sm:block" />
                  )}

                  {(showSatir || akhwatList.length > 0) && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-rose-300">
                        Jamaah Akhwat ({akhwatList.length})
                      </p>
                      {akhwatList.length === 0 ? (
                        <p className="text-xs text-slate-500">Belum ada jamaah akhwat.</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          {akhwatList.map((t) => (
                            <div
                              key={t.ticketCode}
                              className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                                t.ticketCode === session.ngajiCurrentTicketCode
                                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                  : 'border-slate-800 bg-[#0b1012] text-slate-200'
                              }`}
                            >
                              {t.playerName}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Bar Status Auto-Mic & Kontrol Ustadz / Pembaca */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#11191d] p-4">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition ${
                    isMicEnabled
                      ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-950/60'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {isMicEnabled ? (
                    <Mic className="h-5 w-5" />
                  ) : (
                    <MicOff className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-black text-white">
                    {isAdmin
                      ? isMicEnabled
                        ? 'Mic Koreksi Ustadz Sedang Aktif'
                        : activeReader
                          ? `Sedang Membaca: ${activeReader.playerName}`
                          : 'Menunggu Pilihan Pembaca'
                      : activeReader
                        ? isMyTurn
                          ? isMicEnabled
                            ? 'Giliranmu Membaca (Mic ON)'
                            : userSelfMuted
                              ? 'Giliranmu (Mic Dijeda)'
                              : 'Giliranmu Membaca...'
                          : `Sedang Membaca: ${activeReader.playerName}`
                        : 'Menunggu Ustadz Memilih Pembaca'}
                  </p>
                  <p className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Volume2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>
                      {voiceStatus === 'error'
                        ? voiceError || 'Gagal menyambung audio LiveKit.'
                        : voiceStatus === 'connected'
                          ? isAdmin
                            ? `Tersambung (${connectedCount} di ruang) • Ustadz bebas Mic Koreksi kapan saja.`
                            : isMyTurn
                              ? canPublishMic
                                ? 'Mic terbuka otomatis oleh server LiveKit.'
                                : 'Menunggu server membuka mic giliranmu...'
                              : 'Mode penyimak — mic terkunci otomatis di server.'
                          : 'Menyambungkan ke server audio LiveKit...'}
                    </span>
                  </p>
                  {micError && (
                    <p className="mt-1 text-[11px] font-semibold text-amber-300">
                      {micError}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {voiceStatus === 'error' && (
                  <button
                    type="button"
                    onClick={() => setVoiceAttempt((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    <span>Sambung Ulang Audio</span>
                  </button>
                )}

                {!isAdmin && isMyTurn && canPublishMic && voiceStatus === 'connected' && (
                  <button
                    type="button"
                    onClick={() => void handleToggleMyReaderMic()}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                      isMicEnabled
                        ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                        : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    }`}
                  >
                    {isMicEnabled ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        <span>Jeda Mic</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        <span>Nyalakan Mic</span>
                      </>
                    )}
                  </button>
                )}

                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleToggleUstadzMic()}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                        isMicEnabled
                          ? 'bg-amber-400 text-slate-950'
                          : 'border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                      }`}
                    >
                      {isMicEnabled ? (
                        <>
                          <MicOff className="h-3.5 w-3.5" />
                          <span>Matikan Koreksi</span>
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5" />
                          <span>Mic Koreksi</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleNextTurn}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      <span>Giliran Berikutnya</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Sidebar: Antrean Giliran + Chat Surau */}
          <div className="space-y-4">
            <section className="rounded-2xl border border-slate-800 bg-[#11191d] p-4">
              <h2 className="text-xs font-black uppercase tracking-wide text-emerald-300">
                Antrean Giliran Baca ({approvedQueue.length})
              </h2>
              <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {approvedQueue.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada jamaah di surau.</p>
                ) : (
                  approvedQueue.map((item, idx) => {
                    const isCurrent =
                      item.ticketCode === session.ngajiCurrentTicketCode;
                    const isAkhwat = item.participantGender === 'P';
                    return (
                      <div
                        key={item.ticketCode}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                          isCurrent
                            ? 'border-emerald-400 bg-emerald-500/15 font-extrabold text-emerald-200'
                            : 'border-slate-800/80 bg-[#0b1012] text-slate-200'
                        }`}
                      >
                        <span className="truncate">
                          {idx + 1}. {item.playerName}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            isCurrent
                              ? 'bg-emerald-500 text-slate-950'
                              : isAkhwat
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {isCurrent ? 'BACA' : isAkhwat ? 'AKHWAT' : 'IKHWAN'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Chat Surau */}
            <section className="flex h-80 flex-col rounded-2xl border border-slate-800 bg-[#11191d] p-4">
              <h2 className="text-xs font-black uppercase tracking-wide text-slate-300">
                Catatan &amp; Chat Surau
              </h2>
              <div className="mt-2 flex-1 space-y-2 overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Sapa jamaah atau titip pertanyaan tajwid di sini.
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl px-3 py-2 text-xs ${
                        m.senderRole === 'system'
                          ? 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-200'
                          : m.senderRole === 'admin'
                            ? 'border border-amber-400/25 bg-amber-500/10 text-amber-100'
                            : 'bg-[#0b1012] text-slate-200'
                      }`}
                    >
                      <p className="text-[10px] font-bold text-slate-400">
                        {m.senderName}
                      </p>
                      <p className="mt-0.5 leading-relaxed">{m.text}</p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleSendChat} className="mt-2 flex gap-2">
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={400}
                  placeholder="Tulis pesan / salam..."
                  className="flex-1 rounded-xl border border-slate-700 bg-[#0b1012] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Kirim pesan"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}