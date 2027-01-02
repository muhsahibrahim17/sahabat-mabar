import type { RealtimeChannel } from '@supabase/supabase-js';
import { GAMES_CATALOG, createDemoSession, createDemoNgajiSession } from '../data/games';
import type { GameId,
  GameItem,
  LobbyChatMessage,
  MabarSession,
  ParticipantGender,
  ParticipantTicket,
  SessionStatus,
  TicketStatus, GoalScorerRecord } from '../types/mabar';
import { getAdminAuthSnapshot, subscribeAdminAuth } from './adminAuth';
import {
  ensureAnonymousSession,
  getCurrentSession,
  isSupabaseConfigured,
  supabase,
} from './supabase';

// Fallback localStorage (hanya aktif bila .env Supabase belum dikonfigurasi)
const SESSION_STORAGE_KEY = 'sahabat_mabar_session_v1';
const SESSION_NGAJI_STORAGE_KEY = 'sahabat_mabar_ngaji_session_v1';
const MY_NGAJI_TICKET_STORAGE_KEY = 'sahabat_mabar_ngaji_ticket_v1';
const TICKETS_STORAGE_KEY = 'sahabat_mabar_tickets_v1';
const MY_TICKET_STORAGE_KEY = 'sahabat_mabar_demo_ticket';
const LOBBY_CHAT_STORAGE_KEY = 'sahabat_mabar_lobby_chat_v1';
// Penanda lokal tiket yang disembunyikan dari layar peserta (tanpa DELETE DB)
const HIDDEN_TICKETS_STORAGE_KEY = 'sahabat_mabar_hidden_tickets_v1';
const STORE_EVENT_NAME = 'sahabat-mabar-store-updated';

const MAX_CHAT_MESSAGES = 60;
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const SAMPLE_NAMES = [
  'Rama Wijaya',
  'Ilham Akbar',
  'Bayu Kurnia',
  'Farhan Malik',
  'Yoga Pratama',
  'Adi Saputra',
  'Hendra Gunawan',
  'Zaki Mubarak',
  'Teguh Santoso',
  'Naufal Hakim',
];

interface SessionRow {
  id: string;
  game_id: string;
  title: string;
  room_code: string;
  scheduled_label: string;
  kickoff_at: string | null;
  base_price: number;
  max_slots: number;
  paid_slots: number;
  team_a_name: string;
  team_b_name: string;
  status: string;
  score_a: number | null;
  score_b: number | null;
  referee_note: string | null;
  goal_scorers?: unknown;
  ad_banner_main?: string | null;
  ad_banner_sub?: string | null;
  ad_banner_logo_url?: string | null;
  ngaji_session_type?: string | null;
  ngaji_target?: string | null;
  ngaji_ustadz_name?: string | null;
  ngaji_bookmark?: string | null;
  ngaji_current_ticket_code?: string | null;
  ngaji_turn_started_at?: string | null;
  ngaji_round?: number | null;
  updated_at: string | null;
}

interface TicketRow {
  ticket_code: string;
  session_id: string;
  room_code: string;
  user_id: string | null;
  player_name: string;
  whatsapp: string;
  jersey_number: number;
  preferred_team: string;
  preferred_role: string;
  preferred_slot?: number | null;
  base_price: number;
  unique_code: number;
  total_amount: number;
  status: string;
  created_at: string;
  updated_at: string | null;
  checked_in_at: string | null;
  participant_gender?: string | null;
  ngaji_turn_order?: number | null;
  ngaji_turn_done?: boolean | null;
}

interface PublicLineupRow {
  ticket_code: string;
  session_id: string;
  room_code: string;
  player_name: string;
  jersey_number: number;
  preferred_team: string;
  preferred_role: string;
  status: string;
  created_at: string;
  checked_in_at: string | null;
  preferred_slot?: number | null;
  participant_gender?: string | null;
  ngaji_turn_order?: number | null;
  ngaji_turn_done?: boolean | null;
}

interface ChatRow {
  id: string;
  room_code: string;
  user_id: string | null;
  sender_name: string;
  sender_role: string;
  ticket_code: string | null;
  text: string;
  created_at: string;
}

const VALID_GAME_IDS = new Set<GameId>(GAMES_CATALOG.map((g) => g.id));
const VALID_SESSION_STATUSES = new Set<SessionStatus>([
  'unscheduled',
  'open_registration',
  'checkin_10m',
  'playing',
  'finished',
]);

function clampJersey(value: number | undefined, fallback = 10): number {
  const num = Number.isFinite(value) ? Math.floor(value as number) : fallback;
  return Math.min(99, Math.max(1, num || fallback));
}

function normalizePlayerName(name: string): string {
  return name.trim().slice(0, 40) || 'Pemain';
}

function normalizeSenderName(name: string): string {
  return name.trim().slice(0, 40) || 'Pemain';
}

function createInitialPlaceholderSession(): MabarSession {
  return {
    ...createDemoSession('open_registration'),
    paidSlots: 0,
    scoreA: 0,
    scoreB: 0,
    refereeNote: 'Wajib fair play & hadir 10 menit sebelum kick-off.',
    updatedAt: new Date().toISOString(),
  };
}

function mapSessionRow(row: SessionRow): MabarSession {
  const gameId = VALID_GAME_IDS.has(row.game_id as GameId)
    ? (row.game_id as GameId)
    : 'sepak-bola';
  const status = VALID_SESSION_STATUSES.has(row.status as SessionStatus)
    ? (row.status as SessionStatus)
    : 'unscheduled';

  return {
    id: row.id,
    gameId,
    title: row.title,
    roomCode: row.room_code,
    scheduledLabel: row.scheduled_label ?? '',
    kickoffAt: row.kickoff_at ?? '',
    basePrice: Math.max(0, Number(row.base_price) || 0),
    maxSlots: Math.max(2, Number(row.max_slots) || 12),
    paidSlots: Math.max(0, Number(row.paid_slots) || 0),
    teamAName: row.team_a_name || 'Tim A',
    teamBName: row.team_b_name || 'Tim B',
    status,
    scoreA: row.score_a ?? 0,
    scoreB: row.score_b ?? 0,
    refereeNote: row.referee_note ?? undefined,
    goalScorers: parseGoalScorers(row.goal_scorers),
    adBannerMain: row.ad_banner_main ?? undefined,
    adBannerSub: row.ad_banner_sub ?? undefined,
    adBannerLogoUrl: row.ad_banner_logo_url ?? undefined,
    ngajiSessionType:
      row.ngaji_session_type === 'tadarus' ||
      row.ngaji_session_type === 'tahsin' ||
      row.ngaji_session_type === 'setoran' ||
      row.ngaji_session_type === 'kajian'
        ? row.ngaji_session_type
        : gameId === 'ngaji'
          ? 'tadarus'
          : undefined,
    ngajiTarget: row.ngaji_target ?? undefined,
    ngajiUstadzName: row.ngaji_ustadz_name ?? undefined,
    ngajiBookmark: row.ngaji_bookmark ?? undefined,
    ngajiCurrentTicketCode: row.ngaji_current_ticket_code ?? null,
    ngajiTurnStartedAt: row.ngaji_turn_started_at ?? null,
    ngajiRound:
      typeof row.ngaji_round === 'number' && row.ngaji_round >= 1
        ? Math.floor(row.ngaji_round)
        : 1,
    ngajiUstadzTicketCode:
      (row as { ngaji_ustadz_ticket_code?: string | null })
        .ngaji_ustadz_ticket_code ?? null,
    ngajiCurrentPage: (() => {
      const p = (row as { ngaji_current_page?: number | null })
        .ngaji_current_page;
      return typeof p === 'number' && p >= 1 && p <= 604 ? Math.floor(p) : 1;
    })(),
    ngajiTurnMode: (() => {
      const m = (row as { ngaji_turn_mode?: string | null }).ngaji_turn_mode;
      return m === 'per_halaman' ||
        m === 'per_ayat' ||
        m === 'per_juz' ||
        m === 'bebas'
        ? m
        : 'per_halaman';
    })(),
    ngajiAutoAdvancePage:
      typeof (row as { ngaji_auto_advance_page?: boolean | null })
        .ngaji_auto_advance_page === 'boolean'
        ? Boolean(
            (row as { ngaji_auto_advance_page?: boolean | null })
              .ngaji_auto_advance_page,
          )
        : true,
    ngajiDurationMinutes: (() => {
      const d = (row as { ngaji_duration_minutes?: number | null })
        .ngaji_duration_minutes;
      return typeof d === 'number' && d >= 5 && d <= 360 ? Math.floor(d) : null;
    })(),
    ngajiTimerStatus: (() => {
      const s = (row as { ngaji_timer_status?: string | null })
        .ngaji_timer_status;
      return s === 'idle' ||
        s === 'running' ||
        s === 'paused' ||
        s === 'finished'
        ? s
        : 'idle';
    })(),
    ngajiTimerStartedAt:
      (row as { ngaji_timer_started_at?: string | null })
        .ngaji_timer_started_at ?? null,
    ngajiTimerRemainingSec: (() => {
      const rem = (row as { ngaji_timer_remaining_sec?: number | null })
        .ngaji_timer_remaining_sec;
      return typeof rem === 'number' && rem >= 0 ? Math.floor(rem) : null;
    })(),
    updatedAt: row.updated_at ?? undefined,
  };
}

export interface SlotOccupancy {
  preferredTeam: 'A' | 'B';
  preferredSlot: number;
  preferredRole: 'inti' | 'kiper';
  status: 'approved' | 'pending_acc';
  playerLabel: string;
  jerseyNumber: number | null;
}

function normalizeSlot(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 6) return undefined;
  return n;
}

function parseGoalScorers(raw: unknown): GoalScorerRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): GoalScorerRecord | null => {
      if (!item || typeof item !== 'object') return null;
      const r = item as Record<string, unknown>;
      const name = typeof r.name === 'string' ? r.name.trim() : '';
      const goals = Math.max(0, Math.floor(Number(r.goals) || 0));
      if (!name || goals <= 0) return null;
      return {
        team: r.team === 'B' ? 'B' : 'A',
        name,
        jerseyNumber: Math.max(0, Math.floor(Number(r.jerseyNumber) || 0)),
        goals,
        ownGoals: r.ownGoals ? Math.max(0, Math.floor(Number(r.ownGoals) || 0)) : undefined,
      };
    })
    .filter((x): x is GoalScorerRecord => x !== null);
}

function mapTicketRow(row: TicketRow): ParticipantTicket {
  const status: TicketStatus =
    row.status === 'approved' || row.status === 'rejected'
      ? row.status
      : 'pending_acc';
  const preferredRole: 'inti' | 'kiper' = row.preferred_role === 'kiper' ? 'kiper' : 'inti';

  return {
    ticketCode: row.ticket_code,
    sessionId: row.session_id,
    roomCode: row.room_code,
    playerName: row.player_name,
    whatsapp: row.whatsapp ?? '',
    jerseyNumber: clampJersey(Number(row.jersey_number)),
    preferredTeam: row.preferred_team === 'B' ? 'B' : 'A',
    preferredRole,
    preferredSlot: normalizeSlot(row.preferred_slot),
    basePrice: Math.max(0, Number(row.base_price) || 0),
    uniqueCode: Math.max(0, Number(row.unique_code) || 0),
    totalAmount: Math.max(0, Number(row.total_amount) || 0),
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
    checkedInAt: row.checked_in_at ?? undefined,
    participantGender: row.participant_gender === 'P' ? 'P' : 'L',
    ngajiTurnOrder:
      typeof row.ngaji_turn_order === 'number' ? row.ngaji_turn_order : null,
    ngajiTurnDone: Boolean(row.ngaji_turn_done),
  };
}

function mapLineupRow(row: PublicLineupRow): ParticipantTicket {
  const preferredRole: 'inti' | 'kiper' = row.preferred_role === 'kiper' ? 'kiper' : 'inti';

  return {
    ticketCode: row.ticket_code,
    sessionId: row.session_id,
    roomCode: row.room_code,
    playerName: row.player_name,
    whatsapp: '',
    jerseyNumber: clampJersey(Number(row.jersey_number)),
    preferredTeam: row.preferred_team === 'B' ? 'B' : 'A',
    preferredRole,
    preferredSlot: normalizeSlot(row.preferred_slot),
    basePrice: 0,
    uniqueCode: 0,
    totalAmount: 0,
    status: 'approved',
    createdAt: row.created_at,
    checkedInAt: row.checked_in_at ?? undefined,
    participantGender: row.participant_gender === 'P' ? 'P' : 'L',
    ngajiTurnOrder:
      typeof row.ngaji_turn_order === 'number' ? row.ngaji_turn_order : null,
    ngajiTurnDone: Boolean(row.ngaji_turn_done),
  };
}

function mapChatRow(row: ChatRow): LobbyChatMessage {
  const senderRole: 'player' | 'admin' | 'system' =
    row.sender_role === 'admin' || row.sender_role === 'system'
      ? row.sender_role
      : 'player';

  return {
    id: row.id,
    roomCode: row.room_code,
    senderName: row.sender_name,
    senderRole,
    ticketCode: row.ticket_code ?? undefined,
    text: row.text,
    createdAt: row.created_at,
  };
}

// State in-memory untuk mode Supabase + Realtime
let cachedSession: MabarSession = createInitialPlaceholderSession();
let cachedTickets: ParticipantTicket[] = [];
let cachedMyTicket: ParticipantTicket | null = null;
let cachedNgajiSession: MabarSession = createDemoNgajiSession('unscheduled');
let cachedNgajiTickets: ParticipantTicket[] = [];
let cachedMyNgajiTicket: ParticipantTicket | null = null;
const cachedMessagesByRoom = new Map<string, LobbyChatMessage[]>();

function isNgajiTarget(sessionId?: string, roomCode?: string): boolean {
  if (sessionId && sessionId === cachedNgajiSession.id) return true;
  const upper = (roomCode ?? '').trim().toUpperCase();
  if (
    upper &&
    upper !== '-' &&
    cachedNgajiSession.roomCode !== '-' &&
    upper === cachedNgajiSession.roomCode.toUpperCase()
  ) {
    return true;
  }
  return false;
}

function recomputeCachedPaidSlots() {
  cachedSession = {
    ...cachedSession,
    paidSlots: getApprovedCount(cachedTickets),
  };
  cachedNgajiSession = {
    ...cachedNgajiSession,
    paidSlots: getApprovedCount(cachedNgajiTickets),
  };
}

let hasHydratedSession = false;
let syncInitialized = false;
let realtimeChannel: RealtimeChannel | null = null;
let prevIsAdmin = false;
let lastAuthUserId: string | null = null;

let sessionFetchSeq = 0;
let ticketsFetchSeq = 0;
let chatFetchSeq = 0;
let sessionRefreshTimer: number | null = null;
let ticketsRefreshTimer: number | null = null;
let chatRefreshTimer: number | null = null;
let pendingSessionSave: Promise<void> = Promise.resolve();
let pendingHydration: Promise<void> | null = null;

const errorListeners = new Set<(message: string) => void>();

function emitStoreChange() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(STORE_EVENT_NAME));
}

function emitStoreError(message: string) {
  console.warn('[mabarStore]', message);
  for (const listener of errorListeners) {
    listener(message);
  }
}

export function subscribeStoreError(
  onError: (message: string) => void,
): () => void {
  errorListeners.add(onError);
  return () => {
    errorListeners.delete(onError);
  };
}

function readHiddenTicketCodes(): Set<string> {
  try {
    const raw = window.localStorage.getItem(HIDDEN_TICKETS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeHiddenTicketCodes(codes: Set<string>) {
  try {
    window.localStorage.setItem(
      HIDDEN_TICKETS_STORAGE_KEY,
      JSON.stringify(Array.from(codes).slice(-20)),
    );
  } catch {
    // Abaikan jika storage penuh
  }
}

function isCurrentUserAdmin(): boolean {
  return getAdminAuthSnapshot().status === 'admin';
}

function mergeTicketLists(
  primary: ParticipantTicket[],
  secondary: ParticipantTicket[],
): ParticipantTicket[] {
  const byCode = new Map<string, ParticipantTicket>();
  for (const item of secondary) {
    byCode.set(item.ticketCode, item);
  }
  for (const item of primary) {
    byCode.set(item.ticketCode, item);
  }
  return Array.from(byCode.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

async function fetchSessionFromSupabase(): Promise<void> {
  if (!supabase) return;
  const seq = ++sessionFetchSeq;
  const { data, error } = await supabase
    .from('sessions')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(10);

  if (seq !== sessionFetchSeq) return;

  if (error) {
    emitStoreError(`Gagal memuat sesi dari Supabase: ${error.message}`);
    return;
  }

  const rows = (data ?? []) as SessionRow[];
  if (rows.length > 0) {
    const prevSportRoom = cachedSession.roomCode;
    const prevNgajiRoom = cachedNgajiSession.roomCode;
    const sportRow = rows.find((r) => r.game_id !== 'ngaji');
    const ngajiRow = rows.find((r) => r.game_id === 'ngaji');

    if (sportRow) {
      cachedSession = mapSessionRow(sportRow);
    }
    if (ngajiRow) {
      cachedNgajiSession = mapSessionRow(ngajiRow);
    }
    hasHydratedSession = true;
    emitStoreChange();

    if (
      cachedSession.roomCode &&
      cachedSession.roomCode !== '-' &&
      cachedSession.roomCode !== prevSportRoom
    ) {
      void fetchMessagesFromSupabase(cachedSession.roomCode);
    }
    if (
      cachedNgajiSession.roomCode &&
      cachedNgajiSession.roomCode !== '-' &&
      cachedNgajiSession.roomCode !== prevNgajiRoom
    ) {
      void fetchMessagesFromSupabase(cachedNgajiSession.roomCode);
    }
  } else {
    hasHydratedSession = true;
    emitStoreChange();
  }
}

async function fetchTicketsFromSupabase(): Promise<void> {
  if (!supabase) return;
  const seq = ++ticketsFetchSeq;
  const activeSessionId = cachedSession.id;
  const ngajiSessionId = cachedNgajiSession.id;
  const sessionIds = Array.from(
    new Set([activeSessionId, ngajiSessionId].filter(Boolean)),
  );
  const isAdmin = isCurrentUserAdmin();
  const authSession = await getCurrentSession();
  const authUserId = authSession?.user.id ?? null;

  if (seq !== ticketsFetchSeq) return;

  if (isAdmin) {
    const { data, error } = await supabase
      .from('tickets')
      .select('*')
      .in('session_id', sessionIds)
      .order('created_at', { ascending: false });

    if (seq !== ticketsFetchSeq) return;

    if (error) {
      emitStoreError(`Gagal memuat antrean tiket: ${error.message}`);
      return;
    }

    const allRows = (data ?? []) as TicketRow[];
    const sportRows = allRows.filter((r) => r.session_id === activeSessionId);
    const ngajiRows = allRows.filter((r) => r.session_id === ngajiSessionId);
    cachedTickets = sportRows.map(mapTicketRow);
    cachedNgajiTickets = ngajiRows.map(mapTicketRow);

    const hidden = readHiddenTicketCodes();
    const mySport = authUserId
      ? sportRows.find(
          (row) => row.user_id === authUserId && !hidden.has(row.ticket_code),
        )
      : undefined;
    const myNgaji = authUserId
      ? ngajiRows.find(
          (row) => row.user_id === authUserId && !hidden.has(row.ticket_code),
        )
      : undefined;
    cachedMyTicket = mySport ? mapTicketRow(mySport) : null;
    cachedMyNgajiTicket = myNgaji ? mapTicketRow(myNgaji) : null;

    recomputeCachedPaidSlots();
    emitStoreChange();
    return;
  }

  const lineupPromise = supabase
    .from('public_approved_lineup')
    .select('*')
    .in('session_id', sessionIds)
    .order('created_at', { ascending: true });

  const myTicketsPromise = authUserId
    ? supabase
        .from('tickets')
        .select('*')
        .eq('user_id', authUserId)
        .order('created_at', { ascending: false })
        .limit(20)
    : Promise.resolve({ data: [] as TicketRow[], error: null });

  const [lineupRes, myRes] = await Promise.all([lineupPromise, myTicketsPromise]);

  if (seq !== ticketsFetchSeq) return;

  if (lineupRes.error) {
    emitStoreError(`Gagal memuat lineup publik: ${lineupRes.error.message}`);
    return;
  }

  const lineupAll = ((lineupRes.data ?? []) as PublicLineupRow[]).map(
    mapLineupRow,
  );
  const sportLineup = lineupAll.filter((t) => t.sessionId === activeSessionId);
  const ngajiLineup = lineupAll.filter((t) => t.sessionId === ngajiSessionId);

  const myRows = (myRes.data ?? []) as TicketRow[];
  const hidden = readHiddenTicketCodes();
  const visibleMyRows = myRows.filter((row) => !hidden.has(row.ticket_code));

  const myForSport = visibleMyRows.find(
    (row) => row.session_id === activeSessionId,
  );
  const fallbackSport = visibleMyRows.find(
    (row) => row.session_id !== ngajiSessionId,
  );
  const pickedSport = myForSport ?? fallbackSport;
  cachedMyTicket = pickedSport ? mapTicketRow(pickedSport) : null;

  const myForNgaji = visibleMyRows.find(
    (row) => row.session_id === ngajiSessionId,
  );
  cachedMyNgajiTicket = myForNgaji ? mapTicketRow(myForNgaji) : null;

  cachedTickets = mergeTicketLists(
    myForSport ? [mapTicketRow(myForSport)] : [],
    sportLineup,
  );
  cachedNgajiTickets = mergeTicketLists(
    myForNgaji ? [mapTicketRow(myForNgaji)] : [],
    ngajiLineup,
  );
  emitStoreChange();
}

async function fetchMessagesFromSupabase(roomCode: string): Promise<void> {
  if (!supabase) return;
  const upperRoom = roomCode.trim().toUpperCase();
  if (!upperRoom || upperRoom === '-') return;

  const seq = ++chatFetchSeq;
  const { data, error } = await supabase
    .from('lobby_chat_messages')
    .select('*')
    .eq('room_code', upperRoom)
    .order('created_at', { ascending: false })
    .limit(MAX_CHAT_MESSAGES);

  if (seq !== chatFetchSeq) return;

  if (error) {
    emitStoreError(`Gagal memuat chat lobi: ${error.message}`);
    return;
  }

  const ordered = ((data ?? []) as ChatRow[]).reverse().map(mapChatRow);
  cachedMessagesByRoom.set(upperRoom, ordered);
  emitStoreChange();
}

export async function refreshStore(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await fetchSessionFromSupabase();
  const tasks: Array<Promise<void>> = [
    fetchTicketsFromSupabase(),
    fetchMessagesFromSupabase(cachedSession.roomCode),
  ];
  if (cachedNgajiSession.roomCode && cachedNgajiSession.roomCode !== '-') {
    tasks.push(fetchMessagesFromSupabase(cachedNgajiSession.roomCode));
  }
  await Promise.all(tasks);
}

function scheduleRefresh(kind: 'session' | 'tickets' | 'chat') {
  if (typeof window === 'undefined') return;

  if (kind === 'session') {
    if (sessionRefreshTimer !== null) window.clearTimeout(sessionRefreshTimer);
    sessionRefreshTimer = window.setTimeout(() => {
      sessionRefreshTimer = null;
      void fetchSessionFromSupabase().then(() => fetchTicketsFromSupabase());
    }, 150);
    return;
  }

  if (kind === 'tickets') {
    if (ticketsRefreshTimer !== null) window.clearTimeout(ticketsRefreshTimer);
    ticketsRefreshTimer = window.setTimeout(() => {
      ticketsRefreshTimer = null;
      void fetchTicketsFromSupabase();
    }, 150);
    return;
  }

  if (chatRefreshTimer !== null) window.clearTimeout(chatRefreshTimer);
  chatRefreshTimer = window.setTimeout(() => {
    chatRefreshTimer = null;
    void fetchMessagesFromSupabase(cachedSession.roomCode);
    if (cachedNgajiSession.roomCode && cachedNgajiSession.roomCode !== '-') {
      void fetchMessagesFromSupabase(cachedNgajiSession.roomCode);
    }
  }, 120);
}

function setupRealtimeChannel() {
  if (!supabase || realtimeChannel) return;

  realtimeChannel = supabase
    .channel('sahabat-mabar-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sessions' },
      () => {
        scheduleRefresh('session');
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tickets' },
      () => {
        scheduleRefresh('tickets');
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lobby_chat_messages' },
      () => {
        scheduleRefresh('chat');
      },
    )
    .subscribe();
}

function initSupabaseSync() {
  if (syncInitialized || typeof window === 'undefined') return;
  syncInitialized = true;

  if (!isSupabaseConfigured || !supabase) return;

  prevIsAdmin = isCurrentUserAdmin();
  pendingHydration = refreshStore();
  setupRealtimeChannel();

  subscribeAdminAuth(() => {
    const nowAdmin = isCurrentUserAdmin();
    if (nowAdmin !== prevIsAdmin) {
      prevIsAdmin = nowAdmin;
      void fetchTicketsFromSupabase();
    }
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    const nextUserId = session?.user.id ?? null;
    if (nextUserId === lastAuthUserId) return;
    lastAuthUserId = nextUserId;
    window.setTimeout(() => {
      void fetchTicketsFromSupabase();
    }, 0);
  });
}

export function subscribeStore(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    window.addEventListener(STORE_EVENT_NAME, onChange);
    return () => {
      window.removeEventListener(STORE_EVENT_NAME, onChange);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (
      !event.key ||
      event.key === SESSION_STORAGE_KEY ||
      event.key === TICKETS_STORAGE_KEY ||
      event.key === MY_TICKET_STORAGE_KEY ||
      event.key === LOBBY_CHAT_STORAGE_KEY
    ) {
      onChange();
    }
  };

  window.addEventListener(STORE_EVENT_NAME, onChange);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(STORE_EVENT_NAME, onChange);
    window.removeEventListener('storage', handleStorage);
  };
}

export function formatRupiah(amount: number): string {
  if (amount <= 0) return 'GRATIS';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export function getGameById(gameId: GameId): GameItem {
  return GAMES_CATALOG.find((item) => item.id === gameId) ?? GAMES_CATALOG[0];
}

export function getDefaultMaxSlots(gameId: GameId): number {
  switch (gameId) {
    case 'sepak-bola':
      return 12;
    case 'mini-soccer':
      return 12;
    case 'futsal':
      return 12;
    case 'voli':
      return 12;
    case 'bulutangkis':
    case 'pickleball':
    case 'tenis-meja':
      return 4;
    case 'petanque':
    case 'monopoli':
      return 6;
    case 'ngaji':
      return 24;
  }
}

export function generateRoomCode(length = 5): string {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += ROOM_CODE_CHARS.charAt(
      Math.floor(Math.random() * ROOM_CODE_CHARS.length),
    );
  }
  return result;
}

function generateTicketCode(): string {
  return `SHB-${generateRoomCode(4)}`;
}

function generateUniqueCode(): number {
  return Math.floor(101 + Math.random() * 898);
}

export function getApprovedCount(tickets: ParticipantTicket[]): number {
  return tickets.filter((t) => t.status === 'approved').length;
}

// ======================= FALLBACK LOKAL (NO .env) ===========================

function createSeedTickets(session: MabarSession): ParticipantTicket[] {
  const base = session.basePrice;
  const now = Date.now();
  const seeds: Array<{
    code: string;
    name: string;
    wa: string;
    num: number;
    team: 'A' | 'B';
    role: 'inti' | 'kiper';
    uniq: number;
    status: TicketStatus;
    minsAgo: number;
    checkedInMinsAgo?: number;
  }> = [
    {
      code: 'SHB-A101',
      name: 'Andi Pratama',
      wa: '081241001122',
      num: 10,
      team: 'A',
      role: 'inti',
      uniq: 215,
      status: 'approved',
      minsAgo: 85,
      checkedInMinsAgo: 9,
    },
    {
      code: 'SHB-A102',
      name: 'Bima Sakti',
      wa: '081342003344',
      num: 1,
      team: 'A',
      role: 'kiper',
      uniq: 408,
      status: 'approved',
      minsAgo: 70,
    },
    {
      code: 'SHB-B201',
      name: 'Rizky Maulana',
      wa: '085243005566',
      num: 9,
      team: 'B',
      role: 'inti',
      uniq: 519,
      status: 'approved',
      minsAgo: 55,
      checkedInMinsAgo: 5,
    },
    {
      code: 'SHB-A103',
      name: 'Fajar Nugroho',
      wa: '082144007788',
      num: 7,
      team: 'A',
      role: 'inti',
      uniq: 314,
      status: 'pending_acc',
      minsAgo: 18,
    },
    {
      code: 'SHB-B202',
      name: 'Dimas Saputra',
      wa: '081945009900',
      num: 14,
      team: 'B',
      role: 'inti',
      uniq: 782,
      status: 'pending_acc',
      minsAgo: 6,
    },
  ];

  return seeds.map((item) => ({
    ticketCode: item.code,
    sessionId: session.id,
    roomCode: session.roomCode,
    playerName: item.name,
    whatsapp: item.wa,
    jerseyNumber: item.num,
    preferredTeam: item.team,
    preferredRole: item.role,
    basePrice: base,
    uniqueCode: base === 0 ? 0 : item.uniq,
    totalAmount: base === 0 ? 0 : base + item.uniq,
    status: item.status,
    createdAt: new Date(now - item.minsAgo * 60 * 1000).toISOString(),
    checkedInAt:
      item.checkedInMinsAgo !== undefined
        ? new Date(now - item.checkedInMinsAgo * 60 * 1000).toISOString()
        : undefined,
  }));
}

function loadMyTicketLocal(): ParticipantTicket | null {
  try {
    const raw = window.localStorage.getItem(MY_TICKET_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ParticipantTicket) : null;
  } catch {
    return null;
  }
}

function loadSessionRawLocal(): MabarSession {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as MabarSession;
    }
  } catch {
    // Fallback ke demo session
  }

  const initial: MabarSession = {
    ...createDemoSession('open_registration'),
    scoreA: 0,
    scoreB: 0,
    refereeNote: 'Wajib fair play & hadir 10 menit sebelum kick-off.',
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // Abaikan jika quota penuh
  }
  return initial;
}

function loadTicketsLocal(): ParticipantTicket[] {
  try {
    const raw = window.localStorage.getItem(TICKETS_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as ParticipantTicket[];
    }
  } catch {
    // Fallback ke seed awal jika storage rusak
  }

  const session = loadSessionRawLocal();
  const seeded = createSeedTickets(session);
  const myTicket = loadMyTicketLocal();
  if (myTicket && !seeded.some((t) => t.ticketCode === myTicket.ticketCode)) {
    seeded.unshift(myTicket);
  }
  try {
    window.localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // Abaikan jika quota penuh
  }
  return seeded;
}

function writeTicketsAndSyncLocal(tickets: ParticipantTicket[]) {
  window.localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(tickets));
  const session = loadSessionRawLocal();
  const updatedSession: MabarSession = {
    ...session,
    paidSlots: getApprovedCount(tickets),
    updatedAt: new Date().toISOString(),
  };
  window.localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify(updatedSession),
  );
  emitStoreChange();
}

function readAllLobbyMessagesLocal(): LobbyChatMessage[] {
  try {
    const raw = window.localStorage.getItem(LOBBY_CHAT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LobbyChatMessage[]) : [];
  } catch {
    return [];
  }
}

function makeWelcomeMessage(upperRoom: string): LobbyChatMessage {
  return {
    id: `welcome-${upperRoom}`,
    roomCode: upperRoom,
    senderName: 'Sistem',
    senderRole: 'system',
    text: 'Selamat datang di Lobi SaHaBat Mabar! Silakan klik Check-In Siap Main dan pilih tim sebelum kick-off.',
    createdAt: new Date().toISOString(),
  };
}

// ======================= API PUBLIK STORE ===================================

export function loadMyTicket(): ParticipantTicket | null {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    return cachedMyTicket;
  }
  return loadMyTicketLocal();
}

export function loadTickets(): ParticipantTicket[] {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    return cachedTickets;
  }
  return loadTicketsLocal();
}

export function loadSession(): MabarSession {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    return cachedSession;
  }
  const session = loadSessionRawLocal();
  const tickets = loadTicketsLocal();
  return {
    ...session,
    paidSlots: getApprovedCount(tickets),
  };
}

export function loadNgajiSession(): MabarSession {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    return cachedNgajiSession;
  }
  try {
    const raw = window.localStorage.getItem(SESSION_NGAJI_STORAGE_KEY);
    return raw
      ? (JSON.parse(raw) as MabarSession)
      : createDemoNgajiSession('unscheduled');
  } catch {
    return createDemoNgajiSession('unscheduled');
  }
}

export function loadNgajiTickets(): ParticipantTicket[] {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    return cachedNgajiTickets;
  }
  return [];
}

export function loadMyNgajiTicket(): ParticipantTicket | null {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    return cachedMyNgajiTicket;
  }
  try {
    const raw = window.localStorage.getItem(MY_NGAJI_TICKET_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ParticipantTicket) : null;
  } catch {
    return null;
  }
}

export function loadSessionByRoomCode(roomCode: string): MabarSession | null {
  const upper = roomCode.trim().toUpperCase();
  if (!upper || upper === '-') return null;
  const sport = loadSession();
  if (sport.roomCode.toUpperCase() === upper) return sport;
  const ngaji = loadNgajiSession();
  if (ngaji.roomCode.toUpperCase() === upper) return ngaji;
  return null;
}

export function loadTicketsForSession(sessionId: string): ParticipantTicket[] {
  if (sessionId === loadNgajiSession().id) return loadNgajiTickets();
  return loadTickets();
}

export function loadMyTicketForSession(sessionId: string): ParticipantTicket | null {
  if (sessionId === loadNgajiSession().id) return loadMyNgajiTicket();
  return loadMyTicket();
}

export function clearMyNgajiTicket() {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    if (cachedMyNgajiTicket) {
      const hidden = readHiddenTicketCodes();
      hidden.add(cachedMyNgajiTicket.ticketCode);
      writeHiddenTicketCodes(hidden);
    }
    cachedMyNgajiTicket = null;
    emitStoreChange();
    return;
  }
  try {
    window.localStorage.removeItem(MY_NGAJI_TICKET_STORAGE_KEY);
  } catch {
    // abaikan
  }
  emitStoreChange();
}

export function updateNgajiTurnState(
  ticketCode: string,
  updates: { ngajiTurnOrder?: number | null; ngajiTurnDone?: boolean },
) {
  const nowIso = new Date().toISOString();
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    if (!isCurrentUserAdmin()) {
      emitStoreError('Hanya Admin / Ustadz yang dapat mengatur urutan giliran.');
      return;
    }
    cachedNgajiTickets = cachedNgajiTickets.map((item) =>
      item.ticketCode === ticketCode
        ? {
            ...item,
            ngajiTurnOrder:
              updates.ngajiTurnOrder !== undefined
                ? updates.ngajiTurnOrder
                : item.ngajiTurnOrder,
            ngajiTurnDone:
              updates.ngajiTurnDone !== undefined
                ? updates.ngajiTurnDone
                : item.ngajiTurnDone,
            updatedAt: nowIso,
          }
        : item,
    );
    emitStoreChange();

    const patch: Record<string, number | boolean | null> = {};
    if (updates.ngajiTurnOrder !== undefined) {
      patch.ngaji_turn_order = updates.ngajiTurnOrder;
    }
    if (updates.ngajiTurnDone !== undefined) {
      patch.ngaji_turn_done = updates.ngajiTurnDone;
    }
    if (Object.keys(patch).length > 0) {
      void (async () => {
        const { error } = await client
          .from('tickets')
          .update(patch)
          .eq('ticket_code', ticketCode);
        if (error) {
          emitStoreError(`Gagal menyimpan giliran baca: ${error.message}`);
          await fetchTicketsFromSupabase();
        }
      })();
    }
  }
}

export function toggleParticipantGender(ticketCode: string) {
  const nowIso = new Date().toISOString();
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    let nextGender: ParticipantGender | null = null;
    cachedNgajiTickets = cachedNgajiTickets.map((item) => {
      if (item.ticketCode !== ticketCode) return item;
      nextGender = item.participantGender === 'P' ? 'L' : 'P';
      return {
        ...item,
        participantGender: nextGender,
        preferredTeam: nextGender === 'P' ? 'B' : 'A',
        updatedAt: nowIso,
      };
    });
    if (cachedMyNgajiTicket?.ticketCode === ticketCode && nextGender) {
      cachedMyNgajiTicket = {
        ...cachedMyNgajiTicket,
        participantGender: nextGender,
        preferredTeam: nextGender === 'P' ? 'B' : 'A',
        updatedAt: nowIso,
      };
    }
    emitStoreChange();
    if (!nextGender) return;
    const gToSave: ParticipantGender = nextGender;
    void (async () => {
      const { error } = await client
        .from('tickets')
        .update({
          participant_gender: gToSave,
          preferred_team: gToSave === 'P' ? 'B' : 'A',
        })
        .eq('ticket_code', ticketCode);
      if (error) {
        emitStoreError(`Gagal mengubah kategori Ikhwan/Akhwat: ${error.message}`);
        await fetchTicketsFromSupabase();
      }
    })();
  }
}

export function saveSession(nextSession: MabarSession): MabarSession {
  const isNgaji = nextSession.gameId === 'ngaji';
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    const normalized: MabarSession = {
      ...nextSession,
      paidSlots: isNgaji ? cachedNgajiSession.paidSlots : cachedSession.paidSlots,
      scoreA: Math.max(0, nextSession.scoreA ?? 0),
      scoreB: Math.max(0, nextSession.scoreB ?? 0),
      updatedAt: new Date().toISOString(),
    };
    if (isNgaji) {
      cachedNgajiSession = normalized;
    } else {
      cachedSession = normalized;
    }
    emitStoreChange();

    const parsedKickoff = normalized.kickoffAt
      ? new Date(normalized.kickoffAt)
      : null;
    const kickoffIso =
      parsedKickoff && !Number.isNaN(parsedKickoff.getTime())
        ? parsedKickoff.toISOString()
        : null;

    const parsedTurnAt = normalized.ngajiTurnStartedAt
      ? new Date(normalized.ngajiTurnStartedAt)
      : null;
    const turnStartedIso =
      parsedTurnAt && !Number.isNaN(parsedTurnAt.getTime())
        ? parsedTurnAt.toISOString()
        : null;

    const parsedTimerAt = normalized.ngajiTimerStartedAt
      ? new Date(normalized.ngajiTimerStartedAt)
      : null;
    const timerStartedIso =
      parsedTimerAt && !Number.isNaN(parsedTimerAt.getTime())
        ? parsedTimerAt.toISOString()
        : null;

    pendingSessionSave = pendingSessionSave
      .catch(() => undefined)
      .then(async () => {
        const basePayload = {
          id: normalized.id,
          game_id: normalized.gameId,
          title: normalized.title.trim() || (isNgaji ? 'Halaqah Mengaji' : 'Sesi Mabar'),
          room_code: normalized.roomCode.trim().toUpperCase(),
          scheduled_label: normalized.scheduledLabel ?? '',
          kickoff_at: kickoffIso,
          base_price: Math.max(0, Math.floor(normalized.basePrice) || 0),
          max_slots: Math.min(
            isNgaji ? 40 : 12,
            Math.max(2, Math.floor(normalized.maxSlots) || (isNgaji ? 24 : 12)),
          ),
          team_a_name: normalized.teamAName.trim() || (isNgaji ? 'Ikhwan' : 'Tim A'),
          team_b_name: normalized.teamBName.trim() || (isNgaji ? 'Akhwat' : 'Tim B'),
          status: normalized.status,
          score_a: normalized.scoreA ?? 0,
          score_b: normalized.scoreB ?? 0,
          referee_note: normalized.refereeNote ?? null,
        };
        const v007Payload = {
          ...basePayload,
          goal_scorers: normalized.goalScorers ?? [],
          ad_banner_main: normalized.adBannerMain?.trim() || null,
          ad_banner_sub: normalized.adBannerSub?.trim() || null,
          ad_banner_logo_url: normalized.adBannerLogoUrl?.trim() || null,
          ...(isNgaji
            ? {
                ngaji_session_type: normalized.ngajiSessionType ?? 'tadarus',
                ngaji_target: normalized.ngajiTarget?.trim() || null,
                ngaji_ustadz_name: normalized.ngajiUstadzName?.trim() || null,
                ngaji_bookmark: normalized.ngajiBookmark?.trim() || null,
                ngaji_current_ticket_code: normalized.ngajiCurrentTicketCode ?? null,
                ngaji_turn_started_at: turnStartedIso,
                ngaji_round: Math.max(1, Math.floor(normalized.ngajiRound ?? 1)),
              }
            : {}),
        };
        const fullPayload = {
          ...v007Payload,
          ...(isNgaji
            ? {
                ngaji_ustadz_ticket_code: normalized.ngajiUstadzTicketCode ?? null,
                ngaji_current_page: Math.min(
                  604,
                  Math.max(1, Math.floor(normalized.ngajiCurrentPage ?? 1)),
                ),
                ngaji_turn_mode: normalized.ngajiTurnMode ?? 'per_halaman',
                ngaji_auto_advance_page: normalized.ngajiAutoAdvancePage ?? true,
                ngaji_duration_minutes:
                  typeof normalized.ngajiDurationMinutes === 'number' &&
                  Number.isFinite(normalized.ngajiDurationMinutes)
                    ? Math.min(
                        360,
                        Math.max(5, Math.floor(normalized.ngajiDurationMinutes)),
                      )
                    : null,
                ngaji_timer_status: normalized.ngajiTimerStatus ?? 'idle',
                ngaji_timer_started_at: timerStartedIso,
                ngaji_timer_remaining_sec:
                  typeof normalized.ngajiTimerRemainingSec === 'number' &&
                  Number.isFinite(normalized.ngajiTimerRemainingSec)
                    ? Math.max(0, Math.floor(normalized.ngajiTimerRemainingSec))
                    : null,
              }
            : {}),
        };
        let { data, error } = await client
          .from('sessions')
          .upsert(fullPayload, { onConflict: 'id' })
          .select('*')
          .maybeSingle();

        if (
          error &&
          /(ngaji_ustadz_ticket_code|ngaji_current_page|ngaji_turn_mode|ngaji_auto_advance_page|ngaji_duration_minutes|ngaji_timer_)/i.test(
            error.message,
          )
        ) {
          const retry007 = await client
            .from('sessions')
            .upsert(v007Payload, { onConflict: 'id' })
            .select('*')
            .maybeSingle();
          data = retry007.data;
          error = retry007.error;
        }

        if (error && /(goal_scorers|ad_banner_|ngaji_)/i.test(error.message)) {
          const retry = await client
            .from('sessions')
            .upsert(basePayload, { onConflict: 'id' })
            .select('*')
            .maybeSingle();
          data = retry.data;
          error = retry.error;
        }

        if (error) {
          emitStoreError(`Gagal menyimpan sesi ke Supabase: ${error.message}`);
          await fetchSessionFromSupabase();
          return;
        }
        if (data) {
          const mapped = mapSessionRow(data as SessionRow);
          if (mapped.gameId === 'ngaji') {
            cachedNgajiSession = mapped;
          } else {
            cachedSession = mapped;
          }
          hasHydratedSession = true;
          emitStoreChange();
        }
      });

    return normalized;
  }

  const tickets = isNgaji ? [] : loadTicketsLocal();
  const normalized: MabarSession = {
    ...nextSession,
    paidSlots: getApprovedCount(tickets),
    scoreA: nextSession.scoreA ?? 0,
    scoreB: nextSession.scoreB ?? 0,
    updatedAt: new Date().toISOString(),
  };
  window.localStorage.setItem(
    isNgaji ? SESSION_NGAJI_STORAGE_KEY : SESSION_STORAGE_KEY,
    JSON.stringify(normalized),
  );
  emitStoreChange();
  return normalized;
}

export function startTenMinuteTimerNow(): MabarSession {
  const session = loadSession();
  const nextRoom =
    session.roomCode === '-' ? generateRoomCode(5) : session.roomCode;
  const saved = saveSession({
    ...session,
    roomCode: nextRoom,
    status: 'checkin_10m',
    scheduledLabel: 'Hari ini - Kick-off 10 Menit',
    kickoffAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  addLobbyMessage({
    roomCode: saved.roomCode,
    senderName: 'Sistem',
    senderRole: 'system',
    text: 'Timer 10 menit dimulai! Check-In ditutup otomatis pada sisa 04:00 (slot telat diisi Bot AI).',
  });
  return saved;
}

export function startMatchNow(): MabarSession {
  const session = loadSession();
  const saved = saveSession({
    ...session,
    status: 'playing',
    scheduledLabel: 'Live Match - Auto-Play',
    kickoffAt: new Date().toISOString(),
  });
  addLobbyMessage({
    roomCode: saved.roomCode,
    senderName: 'Wasit',
    senderRole: 'system',
    text: 'Kick-off! Pertandingan Live dimulai & slot kosong otomatis diisi Bot AI.',
  });
  return saved;
}

export function upsertMyTicket(ticket: ParticipantTicket) {
  const isNgaji = isNgajiTarget(ticket.sessionId, ticket.roomCode);
  const gender: ParticipantGender = ticket.participantGender === 'P' ? 'P' : 'L';
  const normalizedJersey = clampJersey(ticket.jerseyNumber);
  const normalizedName = normalizePlayerName(ticket.playerName);
  const nextTicket: ParticipantTicket = {
    ...ticket,
    playerName: normalizedName,
    jerseyNumber: normalizedJersey,
    participantGender: gender,
    preferredTeam: isNgaji ? (gender === 'P' ? 'B' : 'A') : ticket.preferredTeam,
    preferredRole: isNgaji ? 'inti' : ticket.preferredRole,
    preferredSlot: isNgaji ? undefined : ticket.preferredSlot,
    updatedAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    const hidden = readHiddenTicketCodes();
    if (hidden.delete(nextTicket.ticketCode)) {
      writeHiddenTicketCodes(hidden);
    }

    if (isNgaji) {
      cachedMyNgajiTicket = nextTicket;
      cachedNgajiTickets = mergeTicketLists([nextTicket], cachedNgajiTickets);
    } else {
      cachedMyTicket = nextTicket;
      cachedTickets = mergeTicketLists([nextTicket], cachedTickets);
    }
    emitStoreChange();

    void (async () => {
      if (!hasHydratedSession && pendingHydration) {
        await pendingHydration;
      }
      const authSession = await ensureAnonymousSession();
      if (!authSession) {
        emitStoreError(
          'Gagal membuat sesi peserta. Pastikan Anonymous Sign-Ins aktif di Supabase Auth.',
        );
        await fetchTicketsFromSupabase();
        return;
      }

      const targetSession = isNgaji ? cachedNgajiSession : cachedSession;
      const targetSessionId = hasHydratedSession
        ? targetSession.id
        : nextTicket.sessionId;
      const targetRoomCode = hasHydratedSession
        ? targetSession.roomCode
        : nextTicket.roomCode;

      const { data, error } = await client
        .from('tickets')
        .insert({
          ticket_code: nextTicket.ticketCode,
          session_id: targetSessionId,
          room_code: targetRoomCode,
          user_id: authSession.user.id,
          player_name: normalizedName,
          whatsapp: nextTicket.whatsapp.trim(),
          jersey_number: normalizedJersey,
          preferred_team: isNgaji
            ? gender === 'P'
              ? 'B'
              : 'A'
            : nextTicket.preferredTeam === 'B'
              ? 'B'
              : 'A',
          preferred_role: isNgaji
            ? 'inti'
            : nextTicket.preferredSlot === 0
              ? 'kiper'
              : nextTicket.preferredSlot !== undefined
                ? 'inti'
                : nextTicket.preferredRole,
          preferred_slot: isNgaji ? null : (normalizeSlot(nextTicket.preferredSlot) ?? null),
          base_price: Math.max(0, Math.floor(nextTicket.basePrice) || 0),
          unique_code: Math.min(
            999,
            Math.max(0, Math.floor(nextTicket.uniqueCode) || 0),
          ),
          total_amount: Math.max(0, Math.floor(nextTicket.totalAmount) || 0),
          participant_gender: gender,
          status: 'pending_acc',
        })
        .select('*')
        .single();

      if (error) {
        emitStoreError(`Gagal menyimpan tiket ke Supabase: ${error.message}`);
        await fetchTicketsFromSupabase();
        return;
      }

      const confirmed = mapTicketRow(data as TicketRow);
      if (isNgaji) {
        cachedMyNgajiTicket = confirmed;
        cachedNgajiTickets = mergeTicketLists(
          [confirmed],
          cachedNgajiTickets.filter((t) => t.ticketCode !== nextTicket.ticketCode),
        );
      } else {
        cachedMyTicket = confirmed;
        cachedTickets = mergeTicketLists(
          [confirmed],
          cachedTickets.filter((t) => t.ticketCode !== nextTicket.ticketCode),
        );
      }
      emitStoreChange();
    })();
    return;
  }

  if (isNgaji) {
    window.localStorage.setItem(MY_NGAJI_TICKET_STORAGE_KEY, JSON.stringify(nextTicket));
    emitStoreChange();
    return;
  }

  const tickets = loadTicketsLocal();
  const index = tickets.findIndex((t) => t.ticketCode === nextTicket.ticketCode);
  const updatedList =
    index >= 0
      ? tickets.map((item, i) => (i === index ? nextTicket : item))
      : [nextTicket, ...tickets];

  window.localStorage.setItem(MY_TICKET_STORAGE_KEY, JSON.stringify(nextTicket));
  writeTicketsAndSyncLocal(updatedList);
}

export function clearMyTicket() {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    if (cachedMyTicket) {
      const hidden = readHiddenTicketCodes();
      hidden.add(cachedMyTicket.ticketCode);
      writeHiddenTicketCodes(hidden);
    }
    cachedMyTicket = null;
    emitStoreChange();
    return;
  }

  const existing = loadMyTicketLocal();
  window.localStorage.removeItem(MY_TICKET_STORAGE_KEY);
  if (existing) {
    const updatedList = loadTicketsLocal().filter(
      (t) => t.ticketCode !== existing.ticketCode,
    );
    writeTicketsAndSyncLocal(updatedList);
  } else {
    emitStoreChange();
  }
}

export function updateTicketStatus(ticketCode: string, status: TicketStatus) {
  const nowIso = new Date().toISOString();

  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    if (!isCurrentUserAdmin()) {
      emitStoreError(
        'Hanya Admin / Wasit yang dapat mengubah status pembayaran tiket.',
      );
      return;
    }

    cachedTickets = cachedTickets.map((item) =>
      item.ticketCode === ticketCode
        ? { ...item, status, updatedAt: nowIso }
        : item,
    );
    cachedNgajiTickets = cachedNgajiTickets.map((item) =>
      item.ticketCode === ticketCode
        ? { ...item, status, updatedAt: nowIso }
        : item,
    );
    if (cachedMyTicket?.ticketCode === ticketCode) {
      cachedMyTicket = { ...cachedMyTicket, status, updatedAt: nowIso };
    }
    if (cachedMyNgajiTicket?.ticketCode === ticketCode) {
      cachedMyNgajiTicket = { ...cachedMyNgajiTicket, status, updatedAt: nowIso };
    }
    recomputeCachedPaidSlots();
    emitStoreChange();

    void (async () => {
      const { error } = await client
        .from('tickets')
        .update({ status })
        .eq('ticket_code', ticketCode);

      if (error) {
        emitStoreError(`Gagal memperbarui status tiket: ${error.message}`);
        await fetchTicketsFromSupabase();
      }
    })();
    return;
  }

  const updatedList = loadTicketsLocal().map((item) =>
    item.ticketCode === ticketCode
      ? { ...item, status, updatedAt: nowIso }
      : item,
  );

  const myTicket = loadMyTicketLocal();
  if (myTicket && myTicket.ticketCode === ticketCode) {
    window.localStorage.setItem(
      MY_TICKET_STORAGE_KEY,
      JSON.stringify({ ...myTicket, status, updatedAt: nowIso }),
    );
  }

  writeTicketsAndSyncLocal(updatedList);
}

export function toggleTicketTeam(ticketCode: string) {
  const nowIso = new Date().toISOString();

  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    let nextTeam: 'A' | 'B' | null = null;
    cachedTickets = cachedTickets.map((item) => {
      if (item.ticketCode !== ticketCode) return item;
      nextTeam = item.preferredTeam === 'A' ? 'B' : 'A';
      return { ...item, preferredTeam: nextTeam, updatedAt: nowIso };
    });
    cachedNgajiTickets = cachedNgajiTickets.map((item) => {
      if (item.ticketCode !== ticketCode) return item;
      nextTeam = item.preferredTeam === 'A' ? 'B' : 'A';
      return { ...item, preferredTeam: nextTeam, updatedAt: nowIso };
    });
    if (cachedMyTicket?.ticketCode === ticketCode && nextTeam) {
      cachedMyTicket = {
        ...cachedMyTicket,
        preferredTeam: nextTeam,
        updatedAt: nowIso,
      };
    }
    if (cachedMyNgajiTicket?.ticketCode === ticketCode && nextTeam) {
      cachedMyNgajiTicket = {
        ...cachedMyNgajiTicket,
        preferredTeam: nextTeam,
        updatedAt: nowIso,
      };
    }
    emitStoreChange();

    if (!nextTeam) return;
    const teamToSave = nextTeam;
    void (async () => {
      const { error } = await client
        .from('tickets')
        .update({ preferred_team: teamToSave })
        .eq('ticket_code', ticketCode);

      if (error) {
        emitStoreError(`Gagal menukar tim peserta: ${error.message}`);
        await fetchTicketsFromSupabase();
      }
    })();
    return;
  }

  let nextTeam: 'A' | 'B' | null = null;
  const updatedList = loadTicketsLocal().map((item) => {
    if (item.ticketCode !== ticketCode) return item;
    nextTeam = item.preferredTeam === 'A' ? 'B' : 'A';
    return { ...item, preferredTeam: nextTeam, updatedAt: nowIso };
  });

  const myTicket = loadMyTicketLocal();
  if (myTicket && myTicket.ticketCode === ticketCode && nextTeam) {
    window.localStorage.setItem(
      MY_TICKET_STORAGE_KEY,
      JSON.stringify({
        ...myTicket,
        preferredTeam: nextTeam,
        updatedAt: nowIso,
      }),
    );
  }

  writeTicketsAndSyncLocal(updatedList);
}

export function updateTicketPreferences(
  ticketCode: string,
  updates: {
    preferredTeam?: 'A' | 'B';
    preferredRole?: 'inti' | 'kiper';
    preferredSlot?: number;
    jerseyNumber?: number;
    participantGender?: ParticipantGender;
  },
): ParticipantTicket | null {
  const nowIso = new Date().toISOString();
  const clampedJersey =
    updates.jerseyNumber !== undefined
      ? clampJersey(updates.jerseyNumber)
      : undefined;

  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    let updatedItem: ParticipantTicket | null = null;

    cachedTickets = cachedTickets.map((item) => {
      if (item.ticketCode !== ticketCode) return item;
      updatedItem = {
        ...item,
        preferredTeam: updates.preferredTeam ?? item.preferredTeam,
        preferredRole: updates.preferredSlot !== undefined ? (updates.preferredSlot === 0 ? 'kiper' : 'inti') : (updates.preferredRole ?? item.preferredRole),
        preferredSlot: updates.preferredSlot !== undefined ? normalizeSlot(updates.preferredSlot) : item.preferredSlot,
        jerseyNumber: clampedJersey ?? item.jerseyNumber,
        participantGender: updates.participantGender ?? item.participantGender,
        updatedAt: nowIso,
      };
      return updatedItem;
    });
    cachedNgajiTickets = cachedNgajiTickets.map((item) => {
      if (item.ticketCode !== ticketCode) return item;
      const g = updates.participantGender ?? item.participantGender ?? 'L';
      updatedItem = {
        ...item,
        participantGender: g,
        preferredTeam: g === 'P' ? 'B' : 'A',
        updatedAt: nowIso,
      };
      return updatedItem;
    });

    if (cachedMyTicket?.ticketCode === ticketCode) {
      const merged: ParticipantTicket = updatedItem ?? {
        ...cachedMyTicket,
        preferredTeam: updates.preferredTeam ?? cachedMyTicket.preferredTeam,
        preferredRole: updates.preferredSlot !== undefined ? (updates.preferredSlot === 0 ? 'kiper' : 'inti') : (updates.preferredRole ?? cachedMyTicket.preferredRole),
        preferredSlot: updates.preferredSlot !== undefined ? normalizeSlot(updates.preferredSlot) : cachedMyTicket.preferredSlot,
        jerseyNumber: clampedJersey ?? cachedMyTicket.jerseyNumber,
        participantGender: updates.participantGender ?? cachedMyTicket.participantGender,
        updatedAt: nowIso,
      };
      cachedMyTicket = merged;
      updatedItem = merged;
    }
    if (cachedMyNgajiTicket?.ticketCode === ticketCode) {
      const g = updates.participantGender ?? cachedMyNgajiTicket.participantGender ?? 'L';
      const merged: ParticipantTicket = updatedItem ?? {
        ...cachedMyNgajiTicket,
        participantGender: g,
        preferredTeam: g === 'P' ? 'B' : 'A',
        updatedAt: nowIso,
      };
      cachedMyNgajiTicket = merged;
      updatedItem = merged;
    }

    emitStoreChange();

    const patch: Record<string, string | number | null> = {};
    if (updates.preferredTeam !== undefined) {
      patch.preferred_team = updates.preferredTeam;
    }
    if (updates.preferredRole !== undefined) {
      patch.preferred_role = updates.preferredRole;
    }
    if (updates.preferredSlot !== undefined) {
      const s = normalizeSlot(updates.preferredSlot);
      patch.preferred_slot = s ?? null;
      if (s !== undefined) patch.preferred_role = s === 0 ? 'kiper' : 'inti';
    }
    if (clampedJersey !== undefined) {
      patch.jersey_number = clampedJersey;
    }
    if (updates.participantGender !== undefined) {
      patch.participant_gender = updates.participantGender;
      if (cachedNgajiTickets.some((t) => t.ticketCode === ticketCode)) {
        patch.preferred_team = updates.participantGender === 'P' ? 'B' : 'A';
      }
    }

    if (Object.keys(patch).length > 0) {
      void (async () => {
        const { error } = await client
          .from('tickets')
          .update(patch)
          .eq('ticket_code', ticketCode);

        if (error) {
          emitStoreError(`Gagal menyimpan preferensi tiket: ${error.message}`);
          await fetchTicketsFromSupabase();
        }
      })();
    }

    return updatedItem;
  }

  let updatedItem: ParticipantTicket | null = null;
  const updatedList = loadTicketsLocal().map((item) => {
    if (item.ticketCode !== ticketCode) return item;
    updatedItem = {
      ...item,
      preferredTeam: updates.preferredTeam ?? item.preferredTeam,
      preferredRole: updates.preferredSlot !== undefined ? (updates.preferredSlot === 0 ? 'kiper' : 'inti') : (updates.preferredRole ?? item.preferredRole),
      preferredSlot: updates.preferredSlot !== undefined ? normalizeSlot(updates.preferredSlot) : item.preferredSlot,
      jerseyNumber: clampedJersey ?? item.jerseyNumber,
      updatedAt: nowIso,
    };
    return updatedItem;
  });

  const myTicket = loadMyTicketLocal();
  if (myTicket && myTicket.ticketCode === ticketCode) {
    const merged: ParticipantTicket = updatedItem ?? {
      ...myTicket,
      preferredTeam: updates.preferredTeam ?? myTicket.preferredTeam,
      preferredRole: updates.preferredRole ?? myTicket.preferredRole,
      jerseyNumber: clampedJersey ?? myTicket.jerseyNumber,
      updatedAt: nowIso,
    };
    window.localStorage.setItem(MY_TICKET_STORAGE_KEY, JSON.stringify(merged));
    updatedItem = merged;
  }

  writeTicketsAndSyncLocal(updatedList);
  return updatedItem;
}

export function checkInTicket(ticketCode: string): ParticipantTicket | null {
  const nowIso = new Date().toISOString();

  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    let target: ParticipantTicket | null = null;
    let wasAlreadyCheckedIn = false;

    cachedTickets = cachedTickets.map((item) => {
      if (item.ticketCode !== ticketCode) return item;
      wasAlreadyCheckedIn = Boolean(item.checkedInAt);
      target = {
        ...item,
        checkedInAt: item.checkedInAt ?? nowIso,
        updatedAt: nowIso,
      };
      return target;
    });
    cachedNgajiTickets = cachedNgajiTickets.map((item) => {
      if (item.ticketCode !== ticketCode) return item;
      wasAlreadyCheckedIn = Boolean(item.checkedInAt);
      target = {
        ...item,
        checkedInAt: item.checkedInAt ?? nowIso,
        updatedAt: nowIso,
      };
      return target;
    });

    if (cachedMyTicket?.ticketCode === ticketCode) {
      const merged: ParticipantTicket = target ?? {
        ...cachedMyTicket,
        checkedInAt: cachedMyTicket.checkedInAt ?? nowIso,
        updatedAt: nowIso,
      };
      wasAlreadyCheckedIn = wasAlreadyCheckedIn || Boolean(cachedMyTicket.checkedInAt);
      cachedMyTicket = merged;
      target = merged;
    }
    if (cachedMyNgajiTicket?.ticketCode === ticketCode) {
      const merged: ParticipantTicket = target ?? {
        ...cachedMyNgajiTicket,
        checkedInAt: cachedMyNgajiTicket.checkedInAt ?? nowIso,
        updatedAt: nowIso,
      };
      wasAlreadyCheckedIn = wasAlreadyCheckedIn || Boolean(cachedMyNgajiTicket.checkedInAt);
      cachedMyNgajiTicket = merged;
      target = merged;
    }

    emitStoreChange();

    if (!wasAlreadyCheckedIn) {
      void (async () => {
        // Pesan sistem check-in dicatat otomatis oleh trigger DB trg_05_log_ticket_checkin
        const { error } = await client
          .from('tickets')
          .update({ checked_in_at: nowIso })
          .eq('ticket_code', ticketCode);

        if (error) {
          emitStoreError(`Gagal melakukan Check-In: ${error.message}`);
          await fetchTicketsFromSupabase();
        }
      })();
    }

    return target;
  }

  const tickets = loadTicketsLocal();
  let target: ParticipantTicket | null = null;
  let wasAlreadyCheckedIn = false;

  const updatedList = tickets.map((item) => {
    if (item.ticketCode !== ticketCode) return item;
    wasAlreadyCheckedIn = Boolean(item.checkedInAt);
    target = {
      ...item,
      checkedInAt: item.checkedInAt ?? nowIso,
      updatedAt: nowIso,
    };
    return target;
  });

  const myTicket = loadMyTicketLocal();
  if (myTicket && myTicket.ticketCode === ticketCode) {
    const merged: ParticipantTicket = target ?? {
      ...myTicket,
      checkedInAt: myTicket.checkedInAt ?? nowIso,
      updatedAt: nowIso,
    };
    window.localStorage.setItem(MY_TICKET_STORAGE_KEY, JSON.stringify(merged));
    target = merged;
  }

  writeTicketsAndSyncLocal(updatedList);

  const session = loadSessionRawLocal();
  const finalTarget = target as ParticipantTicket | null;
  if (finalTarget && !wasAlreadyCheckedIn) {
    addLobbyMessage({
      roomCode: session.roomCode,
      senderName: 'Sistem',
      senderRole: 'system',
      text: `${finalTarget.playerName} (#${finalTarget.jerseyNumber}) sudah Check-In & siap bermain!`,
    });
  }

  return finalTarget;
}

export function deleteTicket(ticketCode: string) {
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    if (!isCurrentUserAdmin()) {
      emitStoreError('Hanya Admin / Wasit yang dapat menghapus tiket.');
      return;
    }

    cachedTickets = cachedTickets.filter(
      (item) => item.ticketCode !== ticketCode,
    );
    cachedNgajiTickets = cachedNgajiTickets.filter(
      (item) => item.ticketCode !== ticketCode,
    );
    if (cachedMyTicket?.ticketCode === ticketCode) {
      cachedMyTicket = null;
    }
    if (cachedMyNgajiTicket?.ticketCode === ticketCode) {
      cachedMyNgajiTicket = null;
    }
    recomputeCachedPaidSlots();
    emitStoreChange();

    void (async () => {
      const { error } = await client
        .from('tickets')
        .delete()
        .eq('ticket_code', ticketCode);

      if (error) {
        emitStoreError(`Gagal menghapus tiket: ${error.message}`);
        await fetchTicketsFromSupabase();
      }
    })();
    return;
  }

  const updatedList = loadTicketsLocal().filter(
    (item) => item.ticketCode !== ticketCode,
  );

  const myTicket = loadMyTicketLocal();
  if (myTicket && myTicket.ticketCode === ticketCode) {
    window.localStorage.removeItem(MY_TICKET_STORAGE_KEY);
  }

  writeTicketsAndSyncLocal(updatedList);
}

export function addSimulatedTicket(session: MabarSession): ParticipantTicket {
  const isNgaji = session.gameId === 'ngaji';
  const gender: ParticipantGender =
    isNgaji && Math.random() > 0.55 ? 'P' : 'L';
  const akhwatNames = ['Aisyah Putri', 'Fatimah Azzahra', 'Maryam Nur', 'Siti Khadijah', 'Nadia Rahma'];
  const randomName = isNgaji && gender === 'P'
    ? akhwatNames[Math.floor(Math.random() * akhwatNames.length)]
    : SAMPLE_NAMES[Math.floor(Math.random() * SAMPLE_NAMES.length)];
  const randomWaTail = String(Math.floor(10000000 + Math.random() * 89999999));
  const randomJersey = clampJersey(Math.floor(2 + Math.random() * 97));
  const randomTeam: 'A' | 'B' = isNgaji
    ? gender === 'P'
      ? 'B'
      : 'A'
    : Math.random() > 0.5
      ? 'A'
      : 'B';
  const rolePool: Array<'inti' | 'kiper'> = ['inti', 'inti', 'inti', 'inti', 'kiper'];
  const randomRole = isNgaji ? 'inti' : rolePool[Math.floor(Math.random() * rolePool.length)];
  const uniqueCode = session.basePrice === 0 ? 0 : generateUniqueCode();

  const ticket: ParticipantTicket = {
    ticketCode: generateTicketCode(),
    sessionId: session.id,
    roomCode: session.roomCode,
    playerName: randomName,
    whatsapp: `0812${randomWaTail}`,
    jerseyNumber: randomJersey,
    preferredTeam: randomTeam,
    preferredRole: randomRole,
    basePrice: session.basePrice,
    uniqueCode,
    totalAmount: session.basePrice === 0 ? 0 : session.basePrice + uniqueCode,
    status: isNgaji ? 'pending_acc' : session.basePrice === 0 ? 'approved' : 'pending_acc',
    participantGender: gender,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    if (!isCurrentUserAdmin()) {
      emitStoreError('Hanya Admin yang dapat menambahkan peserta simulasi.');
      return ticket;
    }

    if (isNgaji) {
      cachedNgajiTickets = [ticket, ...cachedNgajiTickets];
    } else {
      cachedTickets = [ticket, ...cachedTickets];
    }
    recomputeCachedPaidSlots();
    emitStoreChange();

    void (async () => {
      await pendingSessionSave.catch(() => undefined);
      const { error } = await client.from('tickets').insert({
        ticket_code: ticket.ticketCode,
        session_id: ticket.sessionId,
        room_code: ticket.roomCode,
        user_id: null,
        player_name: ticket.playerName,
        whatsapp: ticket.whatsapp,
        jersey_number: ticket.jerseyNumber,
        preferred_team: ticket.preferredTeam,
        preferred_role: ticket.preferredRole,
        base_price: ticket.basePrice,
        unique_code: ticket.uniqueCode,
        total_amount: ticket.totalAmount,
        participant_gender: gender,
        preferred_slot: isNgaji ? null : undefined,
        status: ticket.status,
      });

      if (error) {
        emitStoreError(
          `Gagal menambah peserta simulasi: ${error.message} (pastikan 002_rls_and_realtime_fixes.sql sudah dijalankan).`,
        );
        await fetchTicketsFromSupabase();
      }
    })();

    return ticket;
  }

  writeTicketsAndSyncLocal([ticket, ...loadTicketsLocal()]);
  return ticket;
}

export function loadLobbyMessages(roomCode: string): LobbyChatMessage[] {
  const upperRoom = roomCode.trim().toUpperCase();
  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const cached = cachedMessagesByRoom.get(upperRoom);
    if (cached && cached.length > 0) return cached;
    return [makeWelcomeMessage(upperRoom)];
  }

  const filtered = readAllLobbyMessagesLocal().filter(
    (msg) => msg.roomCode.toUpperCase() === upperRoom,
  );
  if (filtered.length > 0) return filtered;
  return [makeWelcomeMessage(upperRoom)];
}

export function addLobbyMessage(payload: {
  roomCode: string;
  senderName: string;
  senderRole: 'player' | 'admin' | 'system';
  ticketCode?: string;
  text: string;
}): LobbyChatMessage {
  const upperRoom = payload.roomCode.trim().toUpperCase();
  const cleanedText = payload.text.trim().slice(0, 120);
  const cleanedSender = normalizeSenderName(payload.senderName);
  const tempId = `msg-${Date.now()}-${Math.floor(Math.random() * 999)}`;

  const newMsg: LobbyChatMessage = {
    id: tempId,
    roomCode: upperRoom,
    senderName: cleanedSender,
    senderRole: payload.senderRole,
    ticketCode: payload.ticketCode,
    text: cleanedText,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    initSupabaseSync();
    const client = supabase;
    const isAdmin = isCurrentUserAdmin();
    const safeRole: 'player' | 'admin' | 'system' = isAdmin
      ? payload.senderRole
      : 'player';

    const optimistic: LobbyChatMessage = { ...newMsg, senderRole: safeRole };
    const existing = cachedMessagesByRoom.get(upperRoom) ?? [];
    cachedMessagesByRoom.set(
      upperRoom,
      [...existing, optimistic].slice(-MAX_CHAT_MESSAGES),
    );
    emitStoreChange();

    void (async () => {
      await pendingSessionSave.catch(() => undefined);
      const authSession = await ensureAnonymousSession();
      if (!authSession) {
        emitStoreError(
          'Gagal mengirim pesan chat. Pastikan Anonymous Sign-Ins aktif di Supabase Auth.',
        );
        await fetchMessagesFromSupabase(upperRoom);
        return;
      }

      const { data, error } = await client
        .from('lobby_chat_messages')
        .insert({
          room_code: upperRoom,
          user_id: authSession.user.id,
          sender_name: cleanedSender,
          sender_role: safeRole,
          ticket_code: payload.ticketCode ?? null,
          text: cleanedText,
        })
        .select('*')
        .single();

      if (error) {
        emitStoreError(`Gagal mengirim chat lobi: ${error.message}`);
        await fetchMessagesFromSupabase(upperRoom);
        return;
      }

      const saved = mapChatRow(data as ChatRow);
      const curr = cachedMessagesByRoom.get(upperRoom) ?? [];
      const hasSaved = curr.some((m) => m.id === saved.id);
      const replaced = hasSaved
        ? curr.filter((m) => m.id !== tempId)
        : curr.map((m) => (m.id === tempId ? saved : m));
      cachedMessagesByRoom.set(upperRoom, replaced.slice(-MAX_CHAT_MESSAGES));
      emitStoreChange();
    })();

    return optimistic;
  }

  const nextAll = [...readAllLobbyMessagesLocal(), newMsg].slice(
    -MAX_CHAT_MESSAGES,
  );
  try {
    window.localStorage.setItem(LOBBY_CHAT_STORAGE_KEY, JSON.stringify(nextAll));
  } catch {
    // Abaikan jika quota storage penuh
  }
  emitStoreChange();
  return newMsg;
}
export async function fetchSessionSlotOccupancy(
  sessionId: string,
): Promise<SlotOccupancy[]> {
  if (!sessionId) return [];

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('get_session_slot_occupancy', {
        p_session_id: sessionId,
      });
      if (!error && Array.isArray(data)) {
        return data
          .map((row: Record<string, unknown>): SlotOccupancy | null => {
            const slot = normalizeSlot(row.preferred_slot);
            if (slot === undefined) return null;
            return {
              preferredTeam: row.preferred_team === 'B' ? 'B' : 'A',
              preferredSlot: slot,
              preferredRole: row.preferred_role === 'kiper' ? 'kiper' : 'inti',
              status:
                row.occupancy_status === 'approved' ? 'approved' : 'pending_acc',
              playerLabel:
                typeof row.player_label === 'string' && row.player_label.trim()
                  ? row.player_label.trim()
                  : row.occupancy_status === 'approved'
                    ? 'Pemain'
                    : 'Dipesan',
              jerseyNumber:
                typeof row.jersey_number === 'number' ? row.jersey_number : null,
            };
          })
          .filter((item): item is SlotOccupancy => item !== null);
      }
    } catch {
      // Fallback ke cache lokal bila RPC gagal
    }
  }

  return loadTickets()
    .filter(
      (t) =>
        t.sessionId === sessionId &&
        (t.status === 'approved' || t.status === 'pending_acc') &&
        normalizeSlot(t.preferredSlot) !== undefined,
    )
    .map((t): SlotOccupancy => ({
      preferredTeam: t.preferredTeam,
      preferredSlot: normalizeSlot(t.preferredSlot) ?? 0,
      preferredRole: t.preferredRole,
      status: t.status === 'approved' ? 'approved' : 'pending_acc',
      playerLabel:
        t.status === 'approved'
          ? t.playerName.split(/\s+/)[0].slice(0, 16)
          : 'Dipesan',
      jerseyNumber: t.status === 'approved' ? t.jerseyNumber : null,
    }));
}