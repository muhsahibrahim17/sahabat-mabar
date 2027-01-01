import { GAMES_CATALOG, createDemoSession } from '../data/games';
import type {
  AdminAccountSession,
  GameId,
  GameItem,
  LobbyChatMessage,
  MabarSession,
  ParticipantTicket,
  TicketStatus,
} from '../types/mabar';

const SESSION_STORAGE_KEY = 'sahabat_mabar_session_v1';
const TICKETS_STORAGE_KEY = 'sahabat_mabar_tickets_v1';
const MY_TICKET_STORAGE_KEY = 'sahabat_mabar_demo_ticket';
const ADMIN_AUTH_STORAGE_KEY = 'sahabat_mabar_admin_auth_v1';
const LOBBY_CHAT_STORAGE_KEY = 'sahabat_mabar_lobby_chat_v1';
const STORE_EVENT_NAME = 'sahabat-mabar-store-updated';

const MAX_CHAT_MESSAGES = 60;

// Kredensial khusus preview lokal sebelum Supabase Auth dipasang
export const DEMO_ADMIN_EMAIL = 'admin@sahabatmabar.id';
export const DEMO_ADMIN_PASSWORD = 'mabar2026';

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

function emitStoreChange() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(STORE_EVENT_NAME));
}

export function subscribeStore(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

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
      return 24;
    case 'mini-soccer':
      return 16;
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
      return 20;
  }
}

export function generateRoomCode(length = 5): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function generateTicketCode(): string {
  return `SHB-${generateRoomCode(4)}`;
}

function generateUniqueCode(): number {
  return Math.floor(101 + Math.random() * 898);
}

export function loadMyTicket(): ParticipantTicket | null {
  try {
    const raw = window.localStorage.getItem(MY_TICKET_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ParticipantTicket) : null;
  } catch {
    return null;
  }
}

function createSeedTickets(session: MabarSession): ParticipantTicket[] {
  const base = session.basePrice;
  const now = Date.now();
  const seeds: Array<{
    code: string;
    name: string;
    wa: string;
    num: number;
    team: 'A' | 'B';
    role: 'inti' | 'kiper' | 'cadangan';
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
      role: 'cadangan',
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

export function getApprovedCount(tickets: ParticipantTicket[]): number {
  return tickets.filter((t) => t.status === 'approved').length;
}

export function loadTickets(): ParticipantTicket[] {
  try {
    const raw = window.localStorage.getItem(TICKETS_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as ParticipantTicket[];
    }
  } catch {
    // Fallback ke seed awal jika storage rusak
  }

  const session = loadSessionRaw();
  const seeded = createSeedTickets(session);
  const myTicket = loadMyTicket();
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

function loadSessionRaw(): MabarSession {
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

export function loadSession(): MabarSession {
  const session = loadSessionRaw();
  const tickets = loadTickets();
  return {
    ...session,
    paidSlots: getApprovedCount(tickets),
  };
}

export function saveSession(nextSession: MabarSession): MabarSession {
  const tickets = loadTickets();
  const normalized: MabarSession = {
    ...nextSession,
    paidSlots: getApprovedCount(tickets),
    scoreA: nextSession.scoreA ?? 0,
    scoreB: nextSession.scoreB ?? 0,
    updatedAt: new Date().toISOString(),
  };
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(normalized));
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
    text: 'Timer Check-In 10 menit dimulai! Segera klik Siap Main sebelum Auto-Play.',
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

function writeTicketsAndSync(tickets: ParticipantTicket[]) {
  window.localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(tickets));
  const session = loadSessionRaw();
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

export function upsertMyTicket(ticket: ParticipantTicket) {
  const tickets = loadTickets();
  const index = tickets.findIndex((t) => t.ticketCode === ticket.ticketCode);
  const nextTicket: ParticipantTicket = {
    ...ticket,
    updatedAt: new Date().toISOString(),
  };
  const updatedList =
    index >= 0
      ? tickets.map((item, i) => (i === index ? nextTicket : item))
      : [nextTicket, ...tickets];

  window.localStorage.setItem(MY_TICKET_STORAGE_KEY, JSON.stringify(nextTicket));
  writeTicketsAndSync(updatedList);
}

export function clearMyTicket() {
  const existing = loadMyTicket();
  window.localStorage.removeItem(MY_TICKET_STORAGE_KEY);
  if (existing) {
    const updatedList = loadTickets().filter(
      (t) => t.ticketCode !== existing.ticketCode,
    );
    writeTicketsAndSync(updatedList);
  } else {
    emitStoreChange();
  }
}

export function updateTicketStatus(ticketCode: string, status: TicketStatus) {
  const nowIso = new Date().toISOString();
  const updatedList = loadTickets().map((item) =>
    item.ticketCode === ticketCode
      ? { ...item, status, updatedAt: nowIso }
      : item,
  );

  const myTicket = loadMyTicket();
  if (myTicket && myTicket.ticketCode === ticketCode) {
    window.localStorage.setItem(
      MY_TICKET_STORAGE_KEY,
      JSON.stringify({ ...myTicket, status, updatedAt: nowIso }),
    );
  }

  writeTicketsAndSync(updatedList);
}

export function toggleTicketTeam(ticketCode: string) {
  const nowIso = new Date().toISOString();
  let nextTeam: 'A' | 'B' | null = null;

  const updatedList = loadTickets().map((item) => {
    if (item.ticketCode !== ticketCode) return item;
    nextTeam = item.preferredTeam === 'A' ? 'B' : 'A';
    return { ...item, preferredTeam: nextTeam, updatedAt: nowIso };
  });

  const myTicket = loadMyTicket();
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

  writeTicketsAndSync(updatedList);
}

export function updateTicketPreferences(
  ticketCode: string,
  updates: {
    preferredTeam?: 'A' | 'B';
    preferredRole?: 'inti' | 'kiper' | 'cadangan';
    jerseyNumber?: number;
  },
): ParticipantTicket | null {
  const nowIso = new Date().toISOString();
  let updatedItem: ParticipantTicket | null = null;

  const clampedJersey =
    updates.jerseyNumber !== undefined
      ? Math.min(99, Math.max(0, Math.floor(updates.jerseyNumber)))
      : undefined;

  const updatedList = loadTickets().map((item) => {
    if (item.ticketCode !== ticketCode) return item;
    updatedItem = {
      ...item,
      preferredTeam: updates.preferredTeam ?? item.preferredTeam,
      preferredRole: updates.preferredRole ?? item.preferredRole,
      jerseyNumber: clampedJersey ?? item.jerseyNumber,
      updatedAt: nowIso,
    };
    return updatedItem;
  });

  const myTicket = loadMyTicket();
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

  writeTicketsAndSync(updatedList);
  return updatedItem;
}

export function checkInTicket(ticketCode: string): ParticipantTicket | null {
  const nowIso = new Date().toISOString();
  const tickets = loadTickets();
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

  const myTicket = loadMyTicket();
  if (myTicket && myTicket.ticketCode === ticketCode) {
    const merged: ParticipantTicket = target ?? {
      ...myTicket,
      checkedInAt: myTicket.checkedInAt ?? nowIso,
      updatedAt: nowIso,
    };
    window.localStorage.setItem(MY_TICKET_STORAGE_KEY, JSON.stringify(merged));
    target = merged;
  }

  writeTicketsAndSync(updatedList);

  const session = loadSessionRaw();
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
  const updatedList = loadTickets().filter(
    (item) => item.ticketCode !== ticketCode,
  );

  const myTicket = loadMyTicket();
  if (myTicket && myTicket.ticketCode === ticketCode) {
    window.localStorage.removeItem(MY_TICKET_STORAGE_KEY);
  }

  writeTicketsAndSync(updatedList);
}

export function addSimulatedTicket(session: MabarSession): ParticipantTicket {
  const randomName =
    SAMPLE_NAMES[Math.floor(Math.random() * SAMPLE_NAMES.length)];
  const randomWaTail = String(Math.floor(10000000 + Math.random() * 89999999));
  const randomJersey = Math.floor(2 + Math.random() * 97);
  const randomTeam: 'A' | 'B' = Math.random() > 0.5 ? 'A' : 'B';
  const rolePool: Array<'inti' | 'kiper' | 'cadangan'> = [
    'inti',
    'inti',
    'inti',
    'kiper',
    'cadangan',
  ];
  const randomRole = rolePool[Math.floor(Math.random() * rolePool.length)];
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
    status: session.basePrice === 0 ? 'approved' : 'pending_acc',
    createdAt: new Date().toISOString(),
  };

  writeTicketsAndSync([ticket, ...loadTickets()]);
  return ticket;
}

function readAllLobbyMessages(): LobbyChatMessage[] {
  try {
    const raw = window.localStorage.getItem(LOBBY_CHAT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LobbyChatMessage[]) : [];
  } catch {
    return [];
  }
}

export function loadLobbyMessages(roomCode: string): LobbyChatMessage[] {
  const upperRoom = roomCode.trim().toUpperCase();
  const filtered = readAllLobbyMessages().filter(
    (msg) => msg.roomCode.toUpperCase() === upperRoom,
  );
  if (filtered.length > 0) return filtered;

  return [
    {
      id: `welcome-${upperRoom}`,
      roomCode: upperRoom,
      senderName: 'Sistem',
      senderRole: 'system',
      text: 'Selamat datang di Lobi SaHaBat Mabar! Silakan klik Check-In Siap Main dan pilih tim sebelum kick-off.',
      createdAt: new Date().toISOString(),
    },
  ];
}

export function addLobbyMessage(payload: {
  roomCode: string;
  senderName: string;
  senderRole: 'player' | 'admin' | 'system';
  ticketCode?: string;
  text: string;
}): LobbyChatMessage {
  const cleanedText = payload.text.trim().slice(0, 120);
  const newMsg: LobbyChatMessage = {
    id: `msg-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    roomCode: payload.roomCode.trim().toUpperCase(),
    senderName: payload.senderName.trim() || 'Pemain',
    senderRole: payload.senderRole,
    ticketCode: payload.ticketCode,
    text: cleanedText,
    createdAt: new Date().toISOString(),
  };

  const nextAll = [...readAllLobbyMessages(), newMsg].slice(-MAX_CHAT_MESSAGES);
  try {
    window.localStorage.setItem(LOBBY_CHAT_STORAGE_KEY, JSON.stringify(nextAll));
  } catch {
    // Abaikan jika quota storage penuh
  }
  emitStoreChange();
  return newMsg;
}

export function loadAdminAuth(): AdminAccountSession | null {
  try {
    const raw = window.localStorage.getItem(ADMIN_AUTH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AdminAccountSession) : null;
  } catch {
    return null;
  }
}

export function loginAdminDemo(email: string, password: string): {
  ok: boolean;
  error?: string;
} {
  const cleanedEmail = email.trim().toLowerCase();
  if (
    cleanedEmail !== DEMO_ADMIN_EMAIL.toLowerCase() ||
    password !== DEMO_ADMIN_PASSWORD
  ) {
    return {
      ok: false,
      error: 'Email atau password tidak cocok dengan akun Admin preview.',
    };
  }

  const session: AdminAccountSession = {
    email: cleanedEmail,
    name: 'Admin / Wasit Utama',
    role: 'admin',
    loggedInAt: new Date().toISOString(),
  };
  window.localStorage.setItem(ADMIN_AUTH_STORAGE_KEY, JSON.stringify(session));
  return { ok: true };
}

export function logoutAdminDemo() {
  window.localStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
}