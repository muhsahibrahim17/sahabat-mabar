export type GameId =
  | 'sepak-bola'
  | 'mini-soccer'
  | 'futsal'
  | 'bulutangkis'
  | 'voli'
  | 'pickleball'
  | 'tenis-meja'
  | 'ngaji'
  | 'monopoli'
  | 'petanque';

export type GameCategory =
  | 'Tim'
  | 'Raket & Net'
  | 'Komunitas'
  | 'Papan'
  | 'Presisi';

export interface GameItem {
  id: GameId;
  name: string;
  category: GameCategory;
  emoji: string;
  maxPlayers: string;
  description: string;
  isFeatured?: boolean;
  isActive: boolean;
}

export type SessionStatus =
  | 'unscheduled'
  | 'open_registration'
  | 'checkin_10m'
  | 'playing'
  | 'finished';

export type NgajiSessionType = 'tadarus' | 'tahsin' | 'setoran' | 'kajian';

export type ParticipantGender = 'L' | 'P';

export interface GoalScorerRecord {
  team: 'A' | 'B';
  name: string;
  jerseyNumber: number;
  goals: number;
  ownGoals?: number;
}

export interface AdBannerConfig {
  mainText: string;
  subText: string;
  logoUrl?: string;
}

export interface MabarSession {
  id: string;
  gameId: GameId;
  title: string;
  roomCode: string;
  scheduledLabel: string;
  kickoffAt: string;
  basePrice: number;
  maxSlots: number;
  paidSlots: number;
  teamAName: string;
  teamBName: string;
  status: SessionStatus;
  scoreA?: number;
  scoreB?: number;
  refereeNote?: string;
  goalScorers?: GoalScorerRecord[];
  adBannerMain?: string;
  adBannerSub?: string;
  adBannerLogoUrl?: string;
  ngajiSessionType?: NgajiSessionType;
  ngajiTarget?: string;
  ngajiUstadzName?: string;
  ngajiBookmark?: string;
  ngajiCurrentTicketCode?: string | null;
  ngajiTurnStartedAt?: string | null;
  ngajiRound?: number;
  ngajiUstadzTicketCode?: string | null;
  ngajiCurrentPage?: number;
  ngajiTurnMode?: 'per_halaman' | 'per_ayat' | 'per_juz' | 'bebas';
  ngajiAutoAdvancePage?: boolean;
  ngajiDurationMinutes?: number | null;
  ngajiTimerStatus?: 'idle' | 'running' | 'paused' | 'finished';
  ngajiTimerStartedAt?: string | null;
  ngajiTimerRemainingSec?: number | null;
  updatedAt?: string;
}

export type TicketStatus = 'pending_acc' | 'approved' | 'rejected';

export interface ParticipantTicket {
  ticketCode: string;
  sessionId: string;
  roomCode: string;
  playerName: string;
  whatsapp: string;
  jerseyNumber: number;
  preferredTeam: 'A' | 'B';
  preferredRole: 'inti' | 'kiper';
  preferredSlot?: number;
  basePrice: number;
  uniqueCode: number;
  totalAmount: number;
  status: TicketStatus;
  createdAt: string;
  updatedAt?: string;
  checkedInAt?: string;
  participantGender?: ParticipantGender;
  ngajiTurnOrder?: number | null;
  ngajiTurnDone?: boolean;
}

export interface LobbyChatMessage {
  id: string;
  roomCode: string;
  senderName: string;
  senderRole: 'player' | 'admin' | 'system';
  ticketCode?: string;
  text: string;
  createdAt: string;
}

export interface AdminAccountSession {
  email: string;
  name: string;
  role: 'admin';
  loggedInAt: string;
}