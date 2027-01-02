import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Room,
  RoomEvent,
  Track,
  type AudioCaptureOptions,
  type Participant,
  type RemoteTrack,
} from 'livekit-client';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Box,
  Check,
  CheckCircle2,
  Clock,
  Columns2,
  Copy,
  Heart,
  LayoutGrid,
  Lock,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Send,
  ShieldCheck,
  SkipForward,
  Sliders,
  Sparkles,
  Users,
  Volume2,
  VolumeX, Eye, EyeOff, Flag } from 'lucide-react';
import { Arena3DSurau } from '../lobby/Arena3DSurau';
import { MushafViewer } from './MushafViewer';
import { useAdminAuth } from '../../lib/adminAuth';
import { supabase } from '../../lib/supabase';
import {
  playTurnChime,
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
  subscribeStore,
  subscribeStoreError,
} from '../../lib/mabarStore';
import type {
  LobbyChatMessage,
  MabarSession,
  ParticipantTicket,
} from '../../types/mabar';
import { getNgajiSessionModeMeta, normalizeNgajiSessionType } from '../../lib/ngajiSessionModes';
import { NgajiSessionModePanel } from './NgajiSessionModePanel';
import { mapAyahAnnotationRow } from '../../lib/ngajiAyahNotes';
import type { NgajiAyahAnnotation, SaveAyahAnnotationInput } from '../../lib/ngajiAyahNotes';
import { NgajiFinishedSummary } from './NgajiFinishedSummary';

interface NgajiLobbyViewProps {
  roomCode: string;
}

type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';
type ViewMode = '3d' | 'mushaf' | 'split' | '2d';
type TimerStatus = 'idle' | 'running' | 'paused' | 'finished';

interface NgajiLiveMeta {
  status?: 'unscheduled' | 'open_registration' | 'checkin_10m' | 'playing' | 'finished';
  ngajiUstadzTicketCode?: string | null;
  ngajiCurrentPage?: number;
  ngajiTurnMode?: 'per_halaman' | 'per_ayat' | 'per_juz' | 'bebas';
  ngajiAutoAdvancePage?: boolean;
  ngajiDurationMinutes?: number | null;
  ngajiTimerStatus?: TimerStatus;
  ngajiTimerStartedAt?: string | null;
  ngajiTimerRemainingSec?: number | null;
  ngajiCurrentTicketCode?: string | null;
  ngajiRound?: number;
  ngajiBookmark?: string;
}

const STUDIO_PREF_KEY = 'sahabat_mabar_ngaji_studio_audio_v1';
const VOL_PREF_KEY = 'sahabat_mabar_ngaji_volume_v2';

function formatTimer(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildInitialViewMode(): ViewMode {
  if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
    return 'split';
  }
  return 'mushaf';
}

export function NgajiLobbyView({ roomCode }: NgajiLobbyViewProps) {
  const { auth: adminAuth } = useAdminAuth();
  const isAdmin = Boolean(adminAuth);

  const [session, setSession] = useState<MabarSession>(() => loadNgajiSession());
  const [liveMeta, setLiveMeta] = useState<NgajiLiveMeta>({});
  const [tickets, setTickets] = useState<ParticipantTicket[]>(() =>
    loadNgajiTickets(),
  );
  const [myTicket, setMyTicket] = useState<ParticipantTicket | null>(() =>
    loadMyNgajiTicket(),
  );
  const [messages, setMessages] = useState<LobbyChatMessage[]>(() =>
    loadLobbyMessages(loadNgajiSession().roomCode),
  );
  const [viewMode, setViewMode] = useState<ViewMode>(buildInitialViewMode);
  const [chatInput, setChatInput] = useState('');
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [toast, setToast] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [autoAdvanceLocal, setAutoAdvanceLocal] = useState(true);
  const [showAudioPanel, setShowAudioPanel] = useState(false);

  // LiveKit audio state
  const roomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const activeReaderRef = useRef<string | null>(null);
  const ustadzTicketRef = useRef<string | null>(null);
  const prevIsMyTurnRef = useRef(false);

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
  const [remoteAudioCount, setRemoteAudioCount] = useState(0);
  const [hafalanHidden, setHafalanHidden] = useState(false);
  const [localMicPublished, setLocalMicPublished] = useState(false);
  const volumeRef = useRef(1);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [studioMode, setStudioMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STUDIO_PREF_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [volume, setVolume] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem(VOL_PREF_KEY);
      if (raw === null || raw.trim() === '') return 1;
      const v = Number(raw);
      return Number.isFinite(v) && v >= 0 && v <= 1 ? v : 1;
    } catch {
      return 1;
    }
  });
  const [ayahAnnotations, setAyahAnnotations] = useState<NgajiAyahAnnotation[]>([]);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [endingSession, setEndingSession] = useState(false);

  // Gabungkan session dari store + override live kolom migrasi 008
  const effectiveUstadzTicketCode =
    liveMeta.ngajiUstadzTicketCode !== undefined
      ? liveMeta.ngajiUstadzTicketCode
      : (session.ngajiUstadzTicketCode ?? null);
  const effectiveCurrentTicketCode =
    liveMeta.ngajiCurrentTicketCode !== undefined
      ? liveMeta.ngajiCurrentTicketCode
      : (session.ngajiCurrentTicketCode ?? null);
  const effectiveCurrentPage =
    liveMeta.ngajiCurrentPage ?? session.ngajiCurrentPage ?? 1;
  const effectiveRound = liveMeta.ngajiRound ?? session.ngajiRound ?? 1;
  const effectiveSessionStatus = liveMeta.status ?? session.status;
  const isSessionFinished = effectiveSessionStatus === 'finished';
  const effectiveBookmark =
    liveMeta.ngajiBookmark !== undefined
      ? liveMeta.ngajiBookmark
      : (session.ngajiBookmark ?? '');
  const effectiveDurationMin =
    liveMeta.ngajiDurationMinutes !== undefined
      ? liveMeta.ngajiDurationMinutes
      : (session.ngajiDurationMinutes ?? 60);
  const effectiveTimerStatus: TimerStatus =
    liveMeta.ngajiTimerStatus ?? session.ngajiTimerStatus ?? 'idle';
  const effectiveTimerStartedAt =
    liveMeta.ngajiTimerStartedAt !== undefined
      ? liveMeta.ngajiTimerStartedAt
      : (session.ngajiTimerStartedAt ?? null);
  const effectiveTimerRemainingSec =
    liveMeta.ngajiTimerRemainingSec !== undefined
      ? liveMeta.ngajiTimerRemainingSec
      : (session.ngajiTimerRemainingSec ?? null);
  const effectiveTurnMode =
    liveMeta.ngajiTurnMode ?? session.ngajiTurnMode ?? 'per_halaman';
  const effectiveSessionType = normalizeNgajiSessionType(session.ngajiSessionType);
  const modeMeta = getNgajiSessionModeMeta(effectiveSessionType);
  const isKajianMode = modeMeta.isOneWay;
  const isSetoranMode = modeMeta.allowsHafalanBlur;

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

  // Sinkron catatan merah/hijau di atas ayat (migrasi 010)
  useEffect(() => {
    if (!supabase || !session.id) return;
    const client = supabase;
    let cancelled = false;

    const loadAnnotations = async () => {
      const { data, error } = await client
        .from('ngaji_ayah_annotations')
        .select('*')
        .eq('session_id', session.id);
      if (cancelled || error) return;
      setAyahAnnotations(
        (data ?? []).map((row) =>
          mapAyahAnnotationRow(row as Record<string, unknown>),
        ),
      );
    };

    void loadAnnotations();
    const channel = client
      .channel(`ngaji-ayah-notes-${session.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ngaji_ayah_annotations',
          filter: `session_id=eq.${session.id}`,
        },
        () => {
          void loadAnnotations();
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [session.id]);

  // Sinkron langsung kolom baru migrasi 008 (aman fallback jika migrasi 008 belum dijalankan)
  useEffect(() => {
    if (!supabase || !session.id) return;
    let cancelled = false;

    const applyRow = (row: Record<string, unknown>) => {
      if (cancelled) return;
      setLiveMeta({
        status:
          row.status === 'unscheduled' ||
          row.status === 'open_registration' ||
          row.status === 'checkin_10m' ||
          row.status === 'playing' ||
          row.status === 'finished'
            ? row.status
            : undefined,
        ngajiUstadzTicketCode:
          (row.ngaji_ustadz_ticket_code as string | null | undefined) ?? null,
        ngajiCurrentPage:
          typeof row.ngaji_current_page === 'number'
            ? row.ngaji_current_page
            : undefined,
        ngajiTurnMode:
          row.ngaji_turn_mode === 'per_halaman' ||
          row.ngaji_turn_mode === 'per_ayat' ||
          row.ngaji_turn_mode === 'per_juz' ||
          row.ngaji_turn_mode === 'bebas'
            ? row.ngaji_turn_mode
            : undefined,
        ngajiAutoAdvancePage:
          typeof row.ngaji_auto_advance_page === 'boolean'
            ? row.ngaji_auto_advance_page
            : undefined,
        ngajiDurationMinutes:
          row.ngaji_duration_minutes === null
            ? null
            : typeof row.ngaji_duration_minutes === 'number'
              ? row.ngaji_duration_minutes
              : undefined,
        ngajiTimerStatus:
          row.ngaji_timer_status === 'idle' ||
          row.ngaji_timer_status === 'running' ||
          row.ngaji_timer_status === 'paused' ||
          row.ngaji_timer_status === 'finished'
            ? row.ngaji_timer_status
            : undefined,
        ngajiTimerStartedAt:
          (row.ngaji_timer_started_at as string | null | undefined) ?? null,
        ngajiTimerRemainingSec:
          row.ngaji_timer_remaining_sec === null
            ? null
            : typeof row.ngaji_timer_remaining_sec === 'number'
              ? row.ngaji_timer_remaining_sec
              : undefined,
        ngajiCurrentTicketCode:
          (row.ngaji_current_ticket_code as string | null | undefined) ?? null,
        ngajiRound:
          typeof row.ngaji_round === 'number' ? row.ngaji_round : undefined,
        ngajiBookmark:
          typeof row.ngaji_bookmark === 'string' ? row.ngaji_bookmark : undefined,
      });
      if (typeof row.ngaji_auto_advance_page === 'boolean') {
        setAutoAdvanceLocal(row.ngaji_auto_advance_page);
      }
    };

    const pull = async () => {
      const { data, error } = await supabase!
        .from('sessions')
        .select(
          'status,ngaji_ustadz_ticket_code,ngaji_current_page,ngaji_turn_mode,ngaji_auto_advance_page,ngaji_duration_minutes,ngaji_timer_status,ngaji_timer_started_at,ngaji_timer_remaining_sec,ngaji_current_ticket_code,ngaji_round,ngaji_bookmark',
        )
        .eq('id', session.id)
        .maybeSingle();
      if (!error && data) {
        applyRow(data as Record<string, unknown>);
      }
    };
    void pull();

    const ch = supabase
      .channel(`ngaji-live-meta-${session.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sessions',
          filter: `id=eq.${session.id}`,
        },
        (payload) => {
          if (payload.new && typeof payload.new === 'object') {
            applyRow(payload.new as Record<string, unknown>);
          }
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase!.removeChannel(ch);
    };
  }, [session.id]);

  // Tick timer sesi Ustadz per detik saat berjalan
  useEffect(() => {
    if (effectiveTimerStatus !== 'running') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [effectiveTimerStatus]);

  useEffect(() => {
    volumeRef.current = volume;
    try {
      window.localStorage.setItem(STUDIO_PREF_KEY, studioMode ? '1' : '0');
      window.localStorage.setItem(VOL_PREF_KEY, String(volume));
    } catch {
      // abaikan error storage
    }
    const container = audioContainerRef.current;
    if (container) {
      container.querySelectorAll('audio').forEach((el) => {
        el.muted = false;
        el.volume = volume;
      });
    }
  }, [studioMode, volume]);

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

  // Penomoran anonim stabil berdasarkan waktu daftar (tidak berubah meski urutan baca diubah)
  const anonLabelByTicket = useMemo(() => {
    const map = new Map<string, string>();
    const stable = approvedQueue
      .slice()
      .sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) ||
          a.ticketCode.localeCompare(b.ticketCode),
      );
    let ikhwanIdx = 0;
    let akhwatIdx = 0;
    for (const t of stable) {
      if (effectiveUstadzTicketCode && t.ticketCode === effectiveUstadzTicketCode) {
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
  }, [approvedQueue, effectiveUstadzTicketCode]);

  const getAnonLabel = useCallback(
    (ticketCode?: string | null, gender?: string | null, withSelfTag = true) => {
      if (!ticketCode) return gender === 'P' ? 'Akhwat' : 'Ikhwan';
      const base =
        anonLabelByTicket.get(ticketCode) ??
        (gender === 'P' ? 'Akhwat' : 'Ikhwan');
      if (withSelfTag && myTicket?.ticketCode === ticketCode) {
        return `${base} (Kamu)`;
      }
      return base;
    },
    [anonLabelByTicket, myTicket?.ticketCode],
  );

  // Tiket & sesi anonim untuk Arena3DSurau (tidak ada nama asli yang tampil di 3D)
  const anonymizedQueue = useMemo<ParticipantTicket[]>(() => {
    return approvedQueue.map((t) => ({
      ...t,
      playerName: getAnonLabel(t.ticketCode, t.participantGender, false),
    }));
  }, [approvedQueue, getAnonLabel]);

  const anonymizedSession = useMemo<MabarSession>(() => {
    return {
      ...session,
      ngajiUstadzName: 'Ustadz',
      ngajiCurrentTicketCode: effectiveCurrentTicketCode,
      ngajiRound: effectiveRound,
      ngajiBookmark: effectiveBookmark,
    };
  }, [session, effectiveCurrentTicketCode, effectiveRound, effectiveBookmark]);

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
      approvedQueue.find((t) => t.ticketCode === effectiveCurrentTicketCode) ??
      null,
    [approvedQueue, effectiveCurrentTicketCode],
  );

  const hasApprovedAccess = myTicket?.status === 'approved';
  const isDesignatedUstadz = Boolean(
    hasApprovedAccess &&
      myTicket &&
      effectiveUstadzTicketCode &&
      myTicket.ticketCode === effectiveUstadzTicketCode,
  );
  const isUstadzRole = isAdmin || isDesignatedUstadz;
  const canJoinAudio = isAdmin || hasApprovedAccess;
  const isMyTurn = Boolean(
    !isUstadzRole && !isKajianMode && !isSessionFinished && myTicket && activeReader?.ticketCode === myTicket.ticketCode,
  );
  const canCheckIn = Boolean(
    hasApprovedAccess &&
      myTicket &&
      !myTicket.checkedInAt &&
      effectiveSessionStatus !== 'unscheduled' &&
      effectiveSessionStatus !== 'finished',
  );

  // Hitung sisa timer keseluruhan yang ditentukan Ustadz
  const timerInfo = useMemo(() => {
    if (effectiveTimerStatus === 'finished') {
      return { text: 'Selesai', remainingSec: 0, isExpired: true };
    }
    if (!effectiveDurationMin) {
      if (effectiveTimerStatus === 'running' && effectiveTimerStartedAt) {
        const elapsed = Math.max(
          0,
          Math.floor((nowMs - Date.parse(effectiveTimerStartedAt)) / 1000),
        );
        return { text: formatTimer(elapsed), remainingSec: null, isExpired: false };
      }
      return { text: 'Fleksibel', remainingSec: null, isExpired: false };
    }
    const baseSec = effectiveTimerRemainingSec ?? effectiveDurationMin * 60;
    if (effectiveTimerStatus === 'running' && effectiveTimerStartedAt) {
      const elapsed = Math.max(
        0,
        Math.floor((nowMs - Date.parse(effectiveTimerStartedAt)) / 1000),
      );
      const rem = Math.max(0, baseSec - elapsed);
      return { text: formatTimer(rem), remainingSec: rem, isExpired: rem === 0 };
    }
    return {
      text: formatTimer(baseSec),
      remainingSec: baseSec,
      isExpired: baseSec === 0,
    };
  }, [
    effectiveDurationMin,
    effectiveTimerStatus,
    effectiveTimerStartedAt,
    effectiveTimerRemainingSec,
    nowMs,
  ]);

  // Sensor teks chat agar nama asli tidak pernah bocor bahkan di pesan sistem lama
  const sanitizeText = useCallback(
    (rawText: string) => {
      let result = rawText;
      for (const t of approvedQueue) {
        const real = t.playerName.trim();
        if (real.length < 3) continue;
        const anon = getAnonLabel(t.ticketCode, t.participantGender, false);
        const re = new RegExp(escapeRegExp(real), 'gi');
        result = result.replace(re, anon);
      }
      return result;
    },
    [approvedQueue, getAnonLabel],
  );

  const captureOptions = useMemo<AudioCaptureOptions>(() => {
    const opts: AudioCaptureOptions = {
      echoCancellation: true,
      noiseSuppression: !studioMode,
      autoGainControl: !studioMode,
    };
    if (selectedMicId) {
      opts.deviceId = selectedMicId;
    }
    return opts;
  }, [studioMode, selectedMicId]);

  useEffect(() => {
    activeReaderRef.current = effectiveCurrentTicketCode;
  }, [effectiveCurrentTicketCode]);

  useEffect(() => {
    ustadzTicketRef.current = effectiveUstadzTicketCode;
  }, [effectiveUstadzTicketCode]);

  // Chime lembut saat giliran baca berpindah ke pengguna ini
  useEffect(() => {
    if (isMyTurn && !prevIsMyTurnRef.current) {
      playTurnChime();
      showToast('Giliranmu membaca halaman ini!');
    }
    prevIsMyTurnRef.current = isMyTurn;
  }, [isMyTurn, showToast]);

  const updateParticipantCount = useCallback((room: Room) => {
    setConnectedCount(1 + room.remoteParticipants.size);
  }, []);

  // Helper RPC kontrol sesi oleh Admin maupun Ustadz tunjukan
  const pushModeratorUpdate = useCallback(
    async (payload: Record<string, unknown>, optimistic: Partial<NgajiLiveMeta>) => {
      setLiveMeta((prev) => ({ ...prev, ...optimistic }));
      if (!supabase) return false;
      const { error } = await supabase.rpc('ngaji_moderator_update_session', {
        p_session_id: session.id,
        ...payload,
      });
      if (error) {
        showToast(error.message || 'Gagal menyimpan perubahan sesi.');
        return false;
      }
      return true;
    },
    [session.id, showToast],
  );

  // Koneksi ke LiveKit Self-Host dengan preset audio kualitas tinggi untuk tilawah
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
        noiseSuppression: !studioMode,
        autoGainControl: !studioMode,
      },
      publishDefaults: {
        audioPreset: { maxBitrate: 96_000 },
        dtx: false,
        red: true,
      },
    });
    roomRef.current = room;

    const syncRemoteAudioCount = () => {
      setRemoteAudioCount(
        audioContainerRef.current?.querySelectorAll('audio').length ?? 0,
      );
    };

    const syncLocalMicPub = () => {
      const pub = room.localParticipant.getTrackPublication(
        Track.Source.Microphone,
      );
      setLocalMicPublished(Boolean(pub && pub.track && !pub.isMuted));
    };

    const handleAnyTrackUnmuted = () => {
      syncLocalMicPub();
      const els = audioContainerRef.current?.querySelectorAll('audio') ?? [];
      els.forEach((el) => {
        el.muted = false;
        el.volume = volumeRef.current;
        if (el.paused) {
          void el.play().catch(() => setCanPlayback(false));
        }
      });
    };

    const handleTrackSubscribed = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      const container = audioContainerRef.current;
      if (!container) return;
      const el = track.attach() as HTMLAudioElement;
      el.autoplay = true;
      el.muted = false;
      el.volume = volumeRef.current;
      el.setAttribute('playsinline', 'true');
      el.setAttribute('data-lk-audio', 'true');
      container.appendChild(el);
      syncRemoteAudioCount();
      void el.play().catch(() => {
        setCanPlayback(false);
      });
    };

    const handleTrackUnsubscribed = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      track.detach().forEach((el) => el.remove());
      syncRemoteAudioCount();
    };

    const handlePlaybackChanged = () => setCanPlayback(room.canPlaybackAudio);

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
      const ustadzCode = ustadzTicketRef.current;

      for (const sp of speakers) {
        const lvl = sp.audioLevel || 0;
        const isSpUstadz =
          sp.identity.startsWith('ustadz:') ||
          Boolean(ustadzCode && sp.identity === `jamaah:${ustadzCode}`);
        if (isSpUstadz) {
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
    room.on(RoomEvent.LocalTrackPublished, syncLocalMicPub);
    room.on(RoomEvent.LocalTrackUnpublished, syncLocalMicPub);
    room.on(RoomEvent.TrackMuted, syncLocalMicPub);
    room.on(RoomEvent.TrackUnmuted, handleAnyTrackUnmuted);
    room.on(RoomEvent.ParticipantConnected, handleParticipantChange);
    room.on(RoomEvent.ParticipantDisconnected, handleParticipantChange);
    room.on(RoomEvent.Reconnecting, () => setVoiceStatus('reconnecting'));
    room.on(RoomEvent.Reconnected, () => {
      setVoiceStatus('connected');
      setCanPublishMic(Boolean(room.localParticipant.permissions?.canPublish));
      updateParticipantCount(room);
      syncLocalMicPub();
    });
    room.on(RoomEvent.Disconnected, () => {
      setVoiceStatus('idle');
      setIsMicEnabled(false);
      setCanPublishMic(false);
      setIsUstadzSpeaking(false);
      setActiveSpeakerLevel(0);
      setConnectedCount(0);
      setRemoteAudioCount(0);
      setLocalMicPublished(false);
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
        await room.startAudio().catch(() => setCanPlayback(room.canPlaybackAudio));
        try {
          const devices = await Room.getLocalDevices('audioinput');
          if (!cancelled) setAudioDevices(devices);
        } catch {
          // abaikan jika browser belum izinkan enumerasi perangkat
        }
      } catch (err) {
        if (cancelled) return;
        setVoiceError(
          err instanceof Error
            ? err.message
            : 'Tidak dapat tersambung ke audio LiveKit.',
        );
        setVoiceStatus('error');
      }
    };

    void connect();

    const containerEl = audioContainerRef.current;
    return () => {
      cancelled = true;
      roomRef.current = null;
      void room.disconnect();
      if (containerEl) containerEl.innerHTML = '';
    };
    // Sengaja tidak reconnect saat studioMode/volume berubah (diterapkan via restartTrack/el.volume)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canJoinAudio, session.roomCode, roomCode, voiceAttempt, updateParticipantCount]);

  // Terapkan perubahan Mode Studio Tilawah / Mic Device hanya saat opsi benar-benar berubah
  const prevCaptureOptionsRef = useRef<AudioCaptureOptions>(captureOptions);
  useEffect(() => {
    const prev = prevCaptureOptionsRef.current;
    prevCaptureOptionsRef.current = captureOptions;
    if (prev === captureOptions) return;
    const room = roomRef.current;
    if (!room || voiceStatus !== 'connected' || !isMicEnabled) return;
    const pub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
    const localAudio = pub?.audioTrack;
    if (localAudio && 'restartTrack' in localAudio) {
      void localAudio.restartTrack(captureOptions).catch(() => undefined);
    }
  }, [captureOptions, isMicEnabled, voiceStatus]);

  useEffect(() => {
    setUserSelfMuted(false);
    setMicError('');
  }, [isMyTurn]);

  // Auto-mic khusus jamaah (non-ustadz): menyala saat giliran & diizinkan server
  useEffect(() => {
    const room = roomRef.current;
    if (!room || voiceStatus !== 'connected' || isUstadzRole) return;

    const shouldBeOn = isMyTurn && canPublishMic && !userSelfMuted;
    let cancelled = false;

    const applyMic = async () => {
      try {
        await room.localParticipant.setMicrophoneEnabled(
          shouldBeOn,
          shouldBeOn ? captureOptions : undefined,
        );
        if (shouldBeOn) {
          const pub = room.localParticipant.getTrackPublication(
            Track.Source.Microphone,
          );
          if (pub?.isMuted && pub.audioTrack) {
            await pub.audioTrack.unmute();
          }
        }
        if (!cancelled) {
          setIsMicEnabled(shouldBeOn);
          setMicError('');
        }
      } catch (err) {
        if (!cancelled) {
          setIsMicEnabled(false);
          if (shouldBeOn) {
            setMicError(
              err instanceof Error
                ? err.message
                : 'Izin mikrofon ditolak browser. Ketuk Nyalakan Mic.',
            );
          }
        }
      }
    };

    void applyMic();
    return () => {
      cancelled = true;
    };
  }, [voiceStatus, isUstadzRole, isMyTurn, canPublishMic, userSelfMuted, captureOptions]);

  const handleEnablePlayback = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.startAudio();
      const els = audioContainerRef.current?.querySelectorAll('audio') ?? [];
      for (const el of Array.from(els)) {
        el.muted = false;
        el.volume = volumeRef.current;
        await el.play().catch(() => undefined);
      }
      setCanPlayback(true);
      showToast('Audio surau aktif!');
    } catch {
      showToast('Ketuk lagi untuk mengizinkan audio.');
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
      await room.startAudio().catch(() => undefined);
      await room.localParticipant.setMicrophoneEnabled(
        next,
        next ? captureOptions : undefined,
      );
      if (next) {
        const pub = room.localParticipant.getTrackPublication(
          Track.Source.Microphone,
        );
        if (pub?.isMuted && pub.audioTrack) {
          await pub.audioTrack.unmute();
        }
      }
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
        await room.startAudio().catch(() => undefined);
        await room.localParticipant.setMicrophoneEnabled(true, captureOptions);
        const pub = room.localParticipant.getTrackPublication(
          Track.Source.Microphone,
        );
        if (pub?.isMuted && pub.audioTrack) {
          await pub.audioTrack.unmute();
        }
        setIsMicEnabled(true);
        setMicError('');
      } catch (err) {
        setMicError(
          err instanceof Error ? err.message : 'Izinkan mikrofon pada browser kamu.',
        );
      }
    }
  };

  const handleSwitchMicDevice = async (deviceId: string) => {
    setSelectedMicId(deviceId);
    const room = roomRef.current;
    if (room && deviceId) {
      await room.switchActiveDevice('audioinput', deviceId).catch(() => undefined);
    }
  };

  const handleChangePage = useCallback(
    (nextPage: number) => {
      if (!isUstadzRole) return;
      void pushModeratorUpdate(
        { p_current_page: nextPage },
        { ngajiCurrentPage: nextPage },
      );
    },
    [isUstadzRole, pushModeratorUpdate],
  );

  const handleSetBookmark = useCallback(
    (label: string) => {
      if (!isUstadzRole) return;
      void pushModeratorUpdate(
        { p_set_bookmark: true, p_bookmark: label },
        { ngajiBookmark: label },
      );
      showToast(`Bookmark disimpan: ${label}`);
    },
    [isUstadzRole, pushModeratorUpdate, showToast],
  );

  const handleNextTurn = () => {
    if (!isUstadzRole || isKajianMode || approvedQueue.length === 0) return;
    const curIdx = approvedQueue.findIndex(
      (t) => t.ticketCode === effectiveCurrentTicketCode,
    );
    const nextIdx = curIdx >= 0 ? (curIdx + 1) % approvedQueue.length : 0;
    const nextReader = approvedQueue[nextIdx];
    const wrapped = curIdx >= 0 && nextIdx === 0;
    const nextRound = wrapped ? effectiveRound + 1 : effectiveRound;
    const shouldAdvancePage =
      modeMeta.autoAdvanceAllowed &&
      autoAdvanceLocal &&
      curIdx >= 0 &&
      effectiveTurnMode === 'per_halaman' &&
      effectiveCurrentPage < 604;
    const nextPage = shouldAdvancePage
      ? effectiveCurrentPage + 1
      : effectiveCurrentPage;

    void pushModeratorUpdate(
      {
        p_set_current_ticket: true,
        p_current_ticket_code: nextReader.ticketCode,
        p_round: nextRound,
        p_current_page: nextPage,
      },
      {
        ngajiCurrentTicketCode: nextReader.ticketCode,
        ngajiRound: nextRound,
        ngajiCurrentPage: nextPage,
      },
    );
    void syncNgajiVoiceTurn(
      session.roomCode,
      nextReader.ticketCode,
      undefined,
      effectiveSessionType,
    );
    showToast(
      `Giliran: ${getAnonLabel(nextReader.ticketCode, nextReader.participantGender, false)}${shouldAdvancePage ? ` • Hal. ${nextPage}` : ''}`,
    );
  };

  const handlePickReader = (ticketCode: string) => {
    if (!isUstadzRole || isKajianMode) return;
    void pushModeratorUpdate(
      { p_set_current_ticket: true, p_current_ticket_code: ticketCode },
      { ngajiCurrentTicketCode: ticketCode },
    );
    void syncNgajiVoiceTurn(
      session.roomCode,
      ticketCode,
      undefined,
      effectiveSessionType,
    );
    const t = approvedQueue.find((item) => item.ticketCode === ticketCode);
    showToast(`Mic pindah ke ${getAnonLabel(ticketCode, t?.participantGender, false)}.`);
  };

  const handleSaveAyahAnnotation = async (input: SaveAyahAnnotationInput) => {
    if (!isUstadzRole) return;
    if (!supabase) {
      showToast('Login online diperlukan untuk menyimpan catatan ayat.');
      throw new Error('Koneksi Supabase belum aktif.');
    }
    const { data, error } = await supabase.rpc('ngaji_upsert_ayah_annotation', {
      p_session_id: session.id,
      p_page_number: input.pageNumber,
      p_surah_number: input.surahNumber,
      p_ayah_number: input.ayahNumber,
      p_surah_name: input.surahName,
      p_color: input.color,
      p_tags: input.tags,
      p_note: input.note,
    });
    if (error) {
      if (/ngaji_upsert_ayah_annotation|does not exist|schema cache/i.test(error.message)) {
        throw new Error('Jalankan SQL 010_ngaji_end_and_ayah_notes.sql di Supabase terlebih dahulu.');
      }
      throw new Error(error.message || 'Gagal menyimpan catatan ayat.');
    }
    if (data) {
      const saved = mapAyahAnnotationRow(data as Record<string, unknown>);
      setAyahAnnotations((prev) => [
        ...prev.filter(
          (item) =>
            !(item.surahNumber === saved.surahNumber && item.ayahNumber === saved.ayahNumber),
        ),
        saved,
      ]);
    }
    showToast(
      input.color === 'red'
        ? `Tanda koreksi (merah) disimpan di QS. ${input.surahName || input.surahNumber}:${input.ayahNumber}.`
        : `Tanda bagus (hijau) disimpan di QS. ${input.surahName || input.surahNumber}:${input.ayahNumber}.`,
    );
  };

  const handleDeleteAyahAnnotation = async (annotationId: string) => {
    if (!isUstadzRole || !supabase) return;
    const { error } = await supabase.rpc('ngaji_delete_ayah_annotation', {
      p_annotation_id: annotationId,
    });
    if (error) {
      throw new Error(error.message || 'Gagal menghapus catatan ayat.');
    }
    setAyahAnnotations((prev) => prev.filter((item) => item.id !== annotationId));
    showToast('Tanda catatan ayat dihapus.');
  };

  const handleEndSession = async () => {
    if (!isUstadzRole || endingSession) return;
    setEndingSession(true);
    try {
      if (!supabase) {
        showToast('Login online diperlukan untuk mengakhiri sesi.');
        return;
      }
      const { error } = await supabase.rpc('ngaji_moderator_end_session', {
        p_session_id: session.id,
        p_current_page: Math.min(604, Math.max(1, effectiveCurrentPage)),
        p_bookmark: effectiveBookmark || null,
      });
      if (error) {
        if (/ngaji_moderator_end_session|does not exist|schema cache/i.test(error.message)) {
          showToast('Jalankan SQL 010_ngaji_end_and_ayah_notes.sql di Supabase terlebih dahulu.');
        } else {
          showToast(error.message || 'Gagal mengakhiri sesi.');
        }
        return;
      }
      setLiveMeta((prev) => ({
        ...prev,
        status: 'finished',
        ngajiCurrentTicketCode: null,
        ngajiTimerStatus: 'finished',
        ngajiTimerStartedAt: null,
        ngajiTimerRemainingSec: 0,
      }));
      void syncNgajiVoiceTurn(session.roomCode, null, undefined, effectiveSessionType);
      setConfirmEndOpen(false);
      showToast('Sesi diakhiri. Ringkasan sesi ditampilkan.');
    } finally {
      setEndingSession(false);
    }
  };

  const handleTimerStart = () => {
    if (!isUstadzRole) return;
    const baseSec =
      effectiveTimerStatus === 'paused' && effectiveTimerRemainingSec !== null
        ? effectiveTimerRemainingSec
        : effectiveDurationMin
          ? effectiveDurationMin * 60
          : null;
    const startedIso = new Date().toISOString();
    void pushModeratorUpdate(
      {
        p_timer_status: 'running',
        p_set_timer_started_at: true,
        p_timer_started_at: startedIso,
        p_set_timer_remaining: true,
        p_timer_remaining_sec: baseSec,
      },
      {
        ngajiTimerStatus: 'running',
        ngajiTimerStartedAt: startedIso,
        ngajiTimerRemainingSec: baseSec,
      },
    );
    showToast('Timer sesi dimulai.');
  };

  const handleTimerPause = () => {
    if (!isUstadzRole) return;
    void pushModeratorUpdate(
      {
        p_timer_status: 'paused',
        p_set_timer_started_at: true,
        p_timer_started_at: null,
        p_set_timer_remaining: true,
        p_timer_remaining_sec: timerInfo.remainingSec,
      },
      {
        ngajiTimerStatus: 'paused',
        ngajiTimerStartedAt: null,
        ngajiTimerRemainingSec: timerInfo.remainingSec,
      },
    );
    showToast('Timer sesi dijeda.');
  };

  const handleTimerAddFive = () => {
    if (!isUstadzRole) return;
    const currentRem = timerInfo.remainingSec ?? (effectiveDurationMin ?? 30) * 60;
    const nextRem = currentRem + 300;
    const nextDur = (effectiveDurationMin ?? 30) + 5;
    const startedIso =
      effectiveTimerStatus === 'running' ? new Date().toISOString() : null;
    void pushModeratorUpdate(
      {
        p_set_duration: true,
        p_duration_minutes: Math.min(360, nextDur),
        p_set_timer_remaining: true,
        p_timer_remaining_sec: nextRem,
        ...(effectiveTimerStatus === 'running'
          ? { p_set_timer_started_at: true, p_timer_started_at: startedIso }
          : {}),
      },
      {
        ngajiDurationMinutes: Math.min(360, nextDur),
        ngajiTimerRemainingSec: nextRem,
        ...(effectiveTimerStatus === 'running'
          ? { ngajiTimerStartedAt: startedIso }
          : {}),
      },
    );
    showToast('Waktu ditambah +5 menit.');
  };

  const handleTimerReset = (mins: number | null) => {
    if (!isUstadzRole) return;
    const sec = mins ? mins * 60 : null;
    void pushModeratorUpdate(
      {
        p_set_duration: true,
        p_duration_minutes: mins,
        p_timer_status: 'idle',
        p_set_timer_started_at: true,
        p_timer_started_at: null,
        p_set_timer_remaining: true,
        p_timer_remaining_sec: sec,
      },
      {
        ngajiDurationMinutes: mins,
        ngajiTimerStatus: 'idle',
        ngajiTimerStartedAt: null,
        ngajiTimerRemainingSec: sec,
      },
    );
    showToast(mins ? `Timer diatur ${mins} menit.` : 'Timer diatur Fleksibel.');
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

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = chatInput.trim();
    if (!cleaned) return;
    const safeSender = isUstadzRole
      ? 'Ustadz'
      : getAnonLabel(myTicket?.ticketCode, myTicket?.participantGender, false);
    addLobbyMessage({
      roomCode: session.roomCode,
      senderName: safeSender,
      senderRole: isUstadzRole ? 'admin' : 'player',
      ticketCode: isAdmin ? undefined : myTicket?.ticketCode,
      text: cleaned.slice(0, 400),
    });
    setChatInput('');
  };

  const formatChatSender = (m: LobbyChatMessage): string => {
    if (m.senderRole === 'admin') return 'Ustadz';
    if (m.senderRole === 'system') return 'Info Surau';
    if (m.ticketCode) return getAnonLabel(m.ticketCode, null, false);
    return m.senderName.startsWith('Ikhwan') || m.senderName.startsWith('Akhwat')
      ? m.senderName
      : 'Jamaah';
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
              ? `Pendaftaran (${myTicket.ticketCode}) sedang menunggu persetujuan Admin. Di dalam surau, nama asli tidak ditampilkan (hanya Ikhwan / Akhwat).`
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
              <span>Masuk sebagai Admin</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b1012] pb-[max(2rem,env(safe-area-inset-bottom))] text-slate-100">
      {/* Penampung elemen audio remote LiveKit (hindari display:none agar tidak diblokir Safari iOS/WebView) */}
      <div
        ref={audioContainerRef}
        className="pointer-events-none fixed bottom-0 left-0 h-px w-px overflow-hidden opacity-0"
        aria-hidden="true"
      />

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b1012]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyRoom}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-emerald-300 hover:text-emerald-200"
                >
                  <span>ROOM {session.roomCode}</span>
                  {copiedRoom ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                </button>
                {isDesignatedUstadz && (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[9px] font-black uppercase text-amber-300">
                    Ustadz Ditunjuk
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Switcher tampilan: 3D / Mushaf / Split / 2D */}
            <div className="inline-flex rounded-xl border border-slate-700 bg-[#11191d] p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 transition ${
                  viewMode === '3d'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Surau 3D</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('mushaf')}
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 transition ${
                  viewMode === 'mushaf'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Mushaf</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`hidden h-8 items-center gap-1 rounded-lg px-2.5 transition lg:inline-flex ${
                  viewMode === 'split'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>Split</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('2d')}
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 transition ${
                  viewMode === '2d'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">2D</span>
              </button>
            </div>

            <span
              className={`hidden items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold xl:inline-flex ${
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
                  ? `Audio (${connectedCount})`
                  : voiceStatus === 'error'
                    ? 'Terputus'
                    : 'Menghubungkan...'}
              </span>
            </span>

            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 text-[11px] font-extrabold text-emerald-300 hover:bg-emerald-500/25"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-4 sm:px-6">
        {toast && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Banner iOS Safari jika autoplay diblokir */}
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
                Identitasmu ditampilkan sebagai{' '}
                <strong>
                  {getAnonLabel(myTicket?.ticketCode, myTicket?.participantGender, false)}
                </strong>{' '}
                agar tetap nyaman &amp; terjaga privasi.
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

        {/* Bar Info: Target + Timer Keseluruhan Ustadz + Mode Per Halaman + Bookmark */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-800 bg-[#11191d] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="font-bold text-white">
              Hal. <strong className="text-emerald-300">{effectiveCurrentPage}</strong>/604
            </span>
            <span className="text-slate-400">
              Mode:{' '}
              <strong className="text-slate-100">
                {effectiveTurnMode === 'per_halaman'
                  ? 'Per Halaman'
                  : effectiveTurnMode === 'per_ayat'
                    ? 'Per Ayat'
                    : effectiveTurnMode === 'per_juz'
                      ? 'Per Juz'
                      : 'Bebas'}
              </strong>
            </span>
            <span className="text-slate-400">
              Putaran <strong className="text-white">#{effectiveRound}</strong>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                effectiveTimerStatus === 'running'
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                  : timerInfo.isExpired
                    ? 'border-rose-400/50 bg-rose-500/15 text-rose-300'
                    : 'border-slate-700 bg-[#0b1012] text-slate-200'
              }`}
            >
              <Clock className="h-3 w-3" />
              <span>{timerInfo.text}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isUstadzRole && (
              <>
                {effectiveTimerStatus === 'running' ? (
                  <button
                    type="button"
                    onClick={handleTimerPause}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Pause className="h-3 w-3" />
                    <span>Jeda</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleTimerStart}
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[10px] font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>Mulai</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleTimerAddFive}
                  className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-slate-700 bg-[#0b1012] px-2 text-[10px] font-bold text-slate-200 hover:border-emerald-400"
                >
                  <Plus className="h-3 w-3" />
                  <span>5m</span>
                </button>
                <select
                  aria-label="Atur durasi sesi Ustadz"
                  value={effectiveDurationMin ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleTimerReset(val === '' ? null : Number(val));
                  }}
                  className="h-7 rounded-lg border border-slate-700 bg-[#0b1012] px-1.5 text-[10px] font-bold text-slate-200 focus:border-emerald-400 focus:outline-none"
                >
                  <option value="30">30 mnt</option>
                  <option value="45">45 mnt</option>
                  <option value="60">60 mnt</option>
                  <option value="90">90 mnt</option>
                  <option value="">Fleksibel</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleTimerReset(effectiveDurationMin)}
                  aria-label="Reset timer"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-[#0b1012] text-slate-300 hover:border-amber-400"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
                {!isSessionFinished && (
                  <button
                    type="button"
                    onClick={() => setConfirmEndOpen(true)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2.5 text-[10px] font-extrabold text-rose-200 hover:bg-rose-500/25"
                  >
                    <Flag className="h-3 w-3" />
                    <span>Akhiri Sesi</span>
                  </button>
                )}
              </>
            )}

            {effectiveBookmark && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                <Bookmark className="h-3 w-3 shrink-0" />
                <span>{effectiveBookmark}</span>
              </span>
            )}
          </div>
        </div>

        {isSessionFinished && (
          <div className="mb-4">
            <NgajiFinishedSummary
              title={session.title}
              sessionType={effectiveSessionType}
              roomCode={session.roomCode}
              lastPage={effectiveCurrentPage}
              bookmarkLabel={effectiveBookmark}
              round={effectiveRound}
              participantCount={approvedQueue.length}
              annotations={ayahAnnotations}
              onBackToDashboard={() => window.location.assign('/')}
            />
          </div>
        )}

        {confirmEndOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
            onClick={() => !endingSession && setConfirmEndOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-[#0e1518] p-5 text-slate-100 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 text-rose-300">
                <Flag className="h-5 w-5" />
                <h3 className="text-base font-black text-white">Akhiri Sesi Mengaji?</h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Status sesi akan berubah menjadi <strong>Selesai</strong>, seluruh mikrofon
                jamaah langsung terkunci, halaman terakhir (Hal. {effectiveCurrentPage}) &amp;
                bookmark tersimpan, dan ringkasan sesi ditampilkan kepada semua peserta.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={endingSession}
                  onClick={() => setConfirmEndOpen(false)}
                  className="rounded-xl border border-slate-700 bg-[#0b1012] px-4 py-2 text-xs font-bold text-slate-200 hover:border-slate-500 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={endingSession}
                  onClick={() => void handleEndSession()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-400 disabled:opacity-50"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{endingSession ? 'Mengakhiri...' : 'Ya, Akhiri Sesi'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Grid Utama */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {isSetoranMode && (viewMode === 'split' || viewMode === 'mushaf') && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2">
                <span className="text-[11px] font-bold text-amber-200">
                  Mode Setoran Hafalan — samarkan ayat saat menyetor agar hafalan teruji.
                </span>
                <button
                  type="button"
                  onClick={() => setHafalanHidden((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-[#0b1012] px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20"
                >
                  {hafalanHidden ? (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span>Tampilkan Ayat</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Samarkan Ayat</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {viewMode === 'split' && (
              <div className="grid gap-4 xl:grid-cols-2">
                <div className={isSetoranMode && hafalanHidden ? 'relative' : ''}>
                  <div
                    className={
                      isSetoranMode && hafalanHidden
                        ? 'pointer-events-none select-none opacity-35 blur-md transition'
                        : 'transition'
                    }
                  >
                    <MushafViewer
                      page={effectiveCurrentPage}
                      canControl={isUstadzRole}
                      onChangePage={handleChangePage}
                      onSetBookmark={isUstadzRole ? handleSetBookmark : undefined}
                      bookmarkLabel={effectiveBookmark}
                      ayahAnnotations={ayahAnnotations}
                      canAnnotate={isUstadzRole && !isSessionFinished}
                      onSaveAyahAnnotation={handleSaveAyahAnnotation}
                      onDeleteAyahAnnotation={handleDeleteAyahAnnotation}
                    />
                  </div>
                  {isSetoranMode && hafalanHidden && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-[#0b1012]/45 p-4 text-center backdrop-blur-[2px]">
                      <EyeOff className="h-6 w-6 text-amber-300" />
                      <p className="text-xs font-black text-white">
                        Mode Hafalan Aktif (Hal. {effectiveCurrentPage})
                      </p>
                      <p className="text-[11px] text-slate-300">
                        Ayat disamarkan selama setoran.
                      </p>
                      <button
                        type="button"
                        onClick={() => setHafalanHidden(false)}
                        className="mt-1 inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Tampilkan Ayat</span>
                      </button>
                    </div>
                  )}
                </div>
                <Arena3DSurau
                  session={anonymizedSession}
                  approvedTickets={anonymizedQueue}
                  myTicketCode={myTicket?.ticketCode ?? null}
                  activeReaderTicketCode={effectiveCurrentTicketCode}
                  isUstadzSpeaking={isUstadzSpeaking || (isUstadzRole && isMicEnabled)}
                  activeSpeakerLevel={activeSpeakerLevel}
                  onSwitch2D={() => setViewMode('2d')}
                />
              </div>
            )}

            {viewMode === 'mushaf' && (
              <div className={isSetoranMode && hafalanHidden ? 'relative' : ''}>
                <div
                  className={
                    isSetoranMode && hafalanHidden
                      ? 'pointer-events-none select-none opacity-35 blur-md transition'
                      : 'transition'
                  }
                >
                  <MushafViewer
                    page={effectiveCurrentPage}
                    canControl={isUstadzRole}
                    onChangePage={handleChangePage}
                    onSetBookmark={isUstadzRole ? handleSetBookmark : undefined}
                    bookmarkLabel={effectiveBookmark}
                    ayahAnnotations={ayahAnnotations}
                    canAnnotate={isUstadzRole && !isSessionFinished}
                    onSaveAyahAnnotation={handleSaveAyahAnnotation}
                    onDeleteAyahAnnotation={handleDeleteAyahAnnotation}
                  />
                </div>
                {isSetoranMode && hafalanHidden && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-[#0b1012]/45 p-4 text-center backdrop-blur-[2px]">
                    <EyeOff className="h-6 w-6 text-amber-300" />
                    <p className="text-xs font-black text-white">
                      Mode Hafalan Aktif (Hal. {effectiveCurrentPage})
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Ayat disamarkan selama setoran.
                    </p>
                    <button
                      type="button"
                      onClick={() => setHafalanHidden(false)}
                      className="mt-1 inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Tampilkan Ayat</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {viewMode === '3d' && (
              <Arena3DSurau
                session={anonymizedSession}
                approvedTickets={anonymizedQueue}
                myTicketCode={myTicket?.ticketCode ?? null}
                activeReaderTicketCode={effectiveCurrentTicketCode}
                isUstadzSpeaking={isUstadzSpeaking || (isUstadzRole && isMicEnabled)}
                activeSpeakerLevel={activeSpeakerLevel}
                onSwitch2D={() => setViewMode('2d')}
              />
            )}

            {viewMode === '2d' && (
              <div className="rounded-2xl border border-emerald-500/30 bg-[#11191d] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                    <Users className="h-4 w-4" />
                    <span>Denah 2D Anonim ({approvedQueue.length} Jamaah)</span>
                  </span>
                  {showSatir && (
                    <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                      Tirai Sutra Aktif
                    </span>
                  )}
                </div>

                <div className="mx-auto mb-5 max-w-xs rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-center">
                  <p className="text-xs font-black text-amber-200">Ustadz (Mihrab)</p>
                </div>

                <div
                  className={`grid gap-4 ${
                    showSatir ? 'sm:grid-cols-[1fr_auto_1fr]' : 'sm:grid-cols-1'
                  }`}
                >
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-sky-300">
                      Saf Ikhwan ({ikhwanList.length})
                    </p>
                    {ikhwanList.length === 0 ? (
                      <p className="text-xs text-slate-500">Belum ada ikhwan.</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {ikhwanList.map((t) => (
                          <div
                            key={t.ticketCode}
                            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                              t.ticketCode === effectiveCurrentTicketCode
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                : 'border-slate-800 bg-[#0b1012] text-slate-200'
                            }`}
                          >
                            {getAnonLabel(t.ticketCode, t.participantGender)}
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
                        Saf Akhwat ({akhwatList.length})
                      </p>
                      {akhwatList.length === 0 ? (
                        <p className="text-xs text-slate-500">Belum ada akhwat.</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          {akhwatList.map((t) => (
                            <div
                              key={t.ticketCode}
                              className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                                t.ticketCode === effectiveCurrentTicketCode
                                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                  : 'border-slate-800 bg-[#0b1012] text-slate-200'
                              }`}
                            >
                              {getAnonLabel(t.ticketCode, t.participantGender)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Bar Status Auto-Mic, Studio Tilawah & Kontrol Ustadz */}
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#11191d] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition ${
                      isMicEnabled
                        ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-950/60'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {isMicEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                  </div>
                  <div>
                    <p className="text-xs font-black text-white">
                      {isKajianMode
                        ? isUstadzRole
                          ? isMicEnabled
                            ? 'Mic Pemateri Kajian AKTIF (1 Arah)'
                            : `${modeMeta.ustadzTitle} — Siap Bicara`
                          : 'Mode Kajian — Menyimak (Satu Arah)'
                        : isUstadzRole
                          ? isMicEnabled
                            ? 'Mic Koreksi Ustadz AKTIF'
                            : activeReader
                              ? `Membaca: ${getAnonLabel(activeReader.ticketCode, activeReader.participantGender)}`
                              : 'Menunggu Pilihan Pembaca'
                          : activeReader
                            ? isMyTurn
                              ? isMicEnabled
                                ? 'Giliranmu Membaca (Mic ON)'
                                : userSelfMuted
                                  ? 'Giliranmu (Mic Dijeda)'
                                  : 'Giliranmu Membaca...'
                              : `Membaca: ${getAnonLabel(activeReader.ticketCode, activeReader.participantGender)}`
                            : 'Menunggu Ustadz Memilih Pembaca'}
                    </p>
                    <p className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Volume2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>
                        {voiceStatus === 'error'
                          ? voiceError || 'Gagal menyambung audio LiveKit.'
                          : voiceStatus === 'connected'
                            ? isKajianMode
                              ? isUstadzRole
                                ? `Mode Kajian (${connectedCount} hadir • Kirim: ${localMicPublished ? 'ON' : 'OFF'}) • Mic jamaah dikunci server.`
                                : `Mode Kajian 1 arah (${connectedCount} hadir • Masuk: ${remoteAudioCount}) — mic jamaah dikunci otomatis.`
                              : isUstadzRole
                                ? `Audio HD (${connectedCount} hadir • Masuk: ${remoteAudioCount} • Kirim: ${localMicPublished ? 'ON' : 'OFF'}) • Bebas Mic Koreksi.`
                                : isMyTurn
                                  ? canPublishMic
                                    ? `Mic aktif (${connectedCount} hadir • Masuk: ${remoteAudioCount} • Kirim: ${localMicPublished ? 'ON' : 'OFF'}).`
                                    : 'Menunggu server membuka mic...'
                                  : `Mode penyimak (${connectedCount} hadir • Masuk: ${remoteAudioCount}) — mic terkunci otomatis.`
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

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAudioPanel((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      showAudioPanel
                        ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 bg-[#0b1012] text-slate-200 hover:border-emerald-400'
                    }`}
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Audio</span>
                  </button>

                  {voiceStatus === 'error' && (
                    <button
                      type="button"
                      onClick={() => setVoiceAttempt((n) => n + 1)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                    >
                      <Radio className="h-3.5 w-3.5" />
                      <span>Sambung Ulang</span>
                    </button>
                  )}

                  {!isUstadzRole && isMyTurn && canPublishMic && voiceStatus === 'connected' && (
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

                  {isUstadzRole && (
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
                            <span>
                              {isKajianMode ? 'Matikan Mic' : 'Matikan Koreksi'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Mic className="h-3.5 w-3.5" />
                            <span>
                              {isKajianMode ? 'Mulai Kajian' : 'Mic Koreksi'}
                            </span>
                          </>
                        )}
                      </button>

                      {!isKajianMode && (
                        <button
                          type="button"
                          onClick={handleNextTurn}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                          <span>Giliran Berikutnya</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {modeMeta.showsNotesPanel && (
                <NgajiSessionModePanel
                  sessionId={session.id}
                  roomCode={session.roomCode}
                  sessionType={effectiveSessionType}
                  currentPage={effectiveCurrentPage}
                  isModerator={isUstadzRole}
                  showRealNames={false}
                  approvedTickets={anonymizedQueue}
                  activeReaderTicketCode={effectiveCurrentTicketCode}
                  myTicketCode={myTicket?.ticketCode ?? null}
                  getAnonLabel={(code, gender) => getAnonLabel(code, gender)}
                  onNotify={showToast}
                  compact
                />
              )}

              {/* Panel Pengaturan Audio Tilawah */}
              {showAudioPanel && (
                <div className="grid gap-3 border-t border-slate-800 pt-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                      <span>Volume Surau</span>
                      <span className="font-mono text-emerald-300">
                        {Math.round(volume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={volume}
                      onChange={(e) => setVolume(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setStudioMode((v) => !v)}
                      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold transition ${
                        studioMode
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-[#0b1012] text-slate-300 hover:border-emerald-400'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {studioMode
                          ? 'Studio Tilawah: AKTIF'
                          : 'Aktifkan Studio Tilawah'}
                      </span>
                    </button>
                    <p className="text-[10px] leading-tight text-slate-400">
                      Menjaga mad &amp; ghunnah tidak terpotong (paling pas pakai headset).
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="block text-[11px] font-bold text-slate-300">
                      Pilih Mikrofon
                    </span>
                    <select
                      value={selectedMicId}
                      onChange={(e) => void handleSwitchMicDevice(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-[#0b1012] px-2.5 py-2 text-[11px] font-semibold text-slate-200 focus:border-emerald-400 focus:outline-none"
                    >
                      <option value="">Mikrofon Bawaan</option>
                      {audioDevices.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Mikrofon ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {isUstadzRole && effectiveTurnMode === 'per_halaman' && (
                <label className="inline-flex cursor-pointer items-center gap-2 border-t border-slate-800 pt-2.5 text-[11px] font-semibold text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoAdvanceLocal}
                    onChange={(e) => setAutoAdvanceLocal(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-emerald-500"
                  />
                  <span>Otomatis maju +1 halaman saat klik Giliran Berikutnya</span>
                </label>
              )}
            </div>
          </div>

          {/* Sidebar: Antrean Anonim + Chat Surau Anonim */}
          <div className="space-y-4">
            <section className="rounded-2xl border border-slate-800 bg-[#11191d] p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-wide text-emerald-300">
                  Antrean Baca ({approvedQueue.length})
                </h2>
                <span className="text-[10px] font-semibold text-slate-400">
                  Privasi Anonim
                </span>
              </div>
              <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {approvedQueue.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada jamaah di surau.</p>
                ) : (
                  approvedQueue.map((item, idx) => {
                    const isCurrent = item.ticketCode === effectiveCurrentTicketCode;
                    const isUstItem = item.ticketCode === effectiveUstadzTicketCode;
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
                          {idx + 1}. {getAnonLabel(item.ticketCode, item.participantGender)}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {isUstadzRole && !isKajianMode && !isCurrent && (
                            <button
                              type="button"
                              onClick={() => handlePickReader(item.ticketCode)}
                              className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-slate-950"
                            >
                              Mic
                            </button>
                          )}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                              isCurrent
                                ? 'bg-emerald-500 text-slate-950'
                                : isUstItem
                                  ? 'bg-amber-500/25 text-amber-200'
                                  : isAkhwat
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-sky-500/20 text-sky-300'
                            }`}
                          >
                            {isCurrent
                              ? 'BACA'
                              : isUstItem
                                ? 'USTADZ'
                                : isAkhwat
                                  ? 'AKHWAT'
                                  : 'IKHWAN'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Chat Surau (anonim penuh) */}
            <section className="flex h-80 flex-col rounded-2xl border border-slate-800 bg-[#11191d] p-4">
              <h2 className="text-xs font-black uppercase tracking-wide text-slate-300">
                Catatan &amp; Chat Surau
              </h2>
              <div className="mt-2 flex-1 space-y-2 overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Sapa jamaah atau titip pertanyaan tajwid — nama tetap anonim.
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
                        {formatChatSender(m)}
                      </p>
                      <p className="mt-0.5 leading-relaxed">{sanitizeText(m.text)}</p>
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