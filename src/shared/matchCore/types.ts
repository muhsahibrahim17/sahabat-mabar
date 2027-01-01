export type ArenaSurfaceKind = 'football' | 'futsal' | 'court' | 'community';
export type SurfaceTheme = 'tanah-merah' | 'rumput';
export type TeamSide = 'A' | 'B';
export type CoreTeam = 'A' | 'B' | 'REF';
export type CorePlayerRole = 'kiper' | 'inti' | 'ref';
export type RestartKind = 'throw-in' | 'corner' | 'goal-kick' | 'free-kick';

export type ShoutCategory =
  | 'pass'
  | 'warn'
  | 'dribble_long'
  | 'ouch'
  | 'power_shot'
  | 'goal'
  | 'post';

export interface ManualControlInput {
  enabled: boolean;
  moveX: number;
  moveZ: number;
  camFwdX: number;
  camFwdZ: number;
  sprint: boolean;
  hold: boolean;
  shootCharging: boolean;
  shootChargePower: number;
  passCharging: boolean;
  passChargePower: number;
  passTriggered: boolean;
  passIsLob: boolean;
  throughTriggered: boolean;
  shootTriggered: boolean;
  shootPowerSnapshot: number;
  tackleTriggered: boolean;
  requestPassTriggered: boolean;
  feintTriggered: boolean;
}

export interface ManualHudSnapshot {
  playerName: string;
  jerseyNumber: number;
  stamina: number;
  jurus: number;
  hasBall: boolean;
  teamHasBall: boolean;
  shootCharge: number;
  isSliding: boolean;
  isHolding: boolean;
  requestPassActive: boolean;
  ballRelAngleDeg?: number;
  ballDistM?: number;
  isFirstPerson?: boolean;
}

export interface XpPopupItem {
  id: number;
  text: string;
  accent: 'emerald' | 'amber' | 'sky' | 'rose';
}

export interface CoreParticipantInput {
  ticketCode: string;
  playerName: string;
  jerseyNumber: number;
  preferredTeam: TeamSide;
  preferredRole: 'inti' | 'kiper';
  preferredSlot?: number;
}

export interface ShoutEvent {
  text: string;
  category: ShoutCategory;
  team: CoreTeam;
  speakerSeed: number;
}

export interface CoreShoutRequest extends ShoutEvent {
  playerIndex: number;
  force: boolean;
}

export interface RestartEvent {
  kind: RestartKind;
  team: TeamSide;
  spotX: number;
  spotZ: number;
  isManualTaker: boolean;
  reason?: string;
  offenderName?: string;
}

export interface GoalEvent {
  scoringTeam: TeamSide;
  scorerName: string;
  scorerJersey: number;
  isOwnGoal?: boolean;
}

export interface CorePlayerState {
  index: number;
  slotIndex: number;
  botOffset: number;
  ticketCode: string | null;
  x: number;
  z: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  facing: number;
  team: CoreTeam;
  role: CorePlayerRole;
  isBot: boolean;
  isMe: boolean;
  name: string;
  jerseyNumber: number;
  runPhase: number;
  kickCooldown: number;
  kickAnimTimer: number;
  kickPowerFlag: boolean;
  slideTimer: number;
  slideDirX: number;
  slideDirZ: number;
  feintTimer: number;
  feintCooldown: number;
  stamina: number;
  dustCooldown: number;
  jurusMeter: number;
  manualGocekCount: number;
  requestPassTimer: number;
  animSpeed: number;
  animCelebrating: boolean;
  animThrowIn: boolean;
}

export interface CoreActiveRestart {
  kind: RestartKind;
  team: TeamSide;
  spotX: number;
  spotZ: number;
  taker: CorePlayerState;
  timer: number;
  ready: boolean;
  readyWait: number;
  reason?: string;
  offenderName?: string;
}

export interface CoreStepResult {
  kicked: boolean;
  isPowerShot: boolean;
  hitPost: boolean;
  kickX: number;
  kickY: number;
  kickZ: number;
  kickDirX: number;
  kickDirZ: number;
  ballSpeed: number;
  triggerHitStop: number;
  sprintDust: Array<{ x: number; z: number }>;
  goal: GoalEvent | null;
  restartEvent?: RestartEvent | null;
  whistle: boolean;
  shout: ShoutEvent | null;
  shoutRequests: CoreShoutRequest[];
  hud: ManualHudSnapshot | null;
  xpPopups: Array<Omit<XpPopupItem, 'id'>>;
  xpPopupsByPlayer?: Record<number, Array<Omit<XpPopupItem, 'id'>>>;
}

export interface CoreMatchState {
  seed: number;
  rngState: number;
  tick: number;
  accumulator: number;
  simTimeSec: number;
  matchTimeSec: number;
  matchDurationSec: number;
  matchEnded: boolean;
  players: CorePlayerState[];
  controlledPlayer: CorePlayerState | null;
  isFirstPerson: boolean;
  jurusMeter: number;
  manualGocekCount: number;
  requestPassTimer: number;
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  ballVz: number;
  ballSpinCurve: number;
  ballRotX: number;
  ballRotZ: number;
  lastTouchTeam: TeamSide;
  lastTouchPlayer: CorePlayerState | null;
  consecutiveTouchPlayer: CorePlayerState | null;
  consecutiveTouchCount: number;
  dribbleHoldTime: number;
  lastShoutTimer: number;
  pendingShouts: CoreShoutRequest[];
  celebrationTimer: number;
  celebrationTeam: TeamSide | null;
  goalSide: -1 | 0 | 1;
  restart: CoreActiveRestart | null;
  foulCooldown: number;
  restartGraceTimer: number;
  warmupTimer: number;
  simScoreA: number;
  simScoreB: number;
  halfW: number;
  halfD: number;
  goalHalfW: number;
  goalHeight: number;
  kind: ArenaSurfaceKind;
  surfaceTheme: SurfaceTheme;
  showActiveRing: boolean;
  showBallPointer: boolean;
  lastCtrlHasBall: boolean;
  lastTeamHasBall: boolean;
}

export interface CreateMatchCoreParams {
  maxSlots: number;
  approvedTickets: CoreParticipantInput[];
  myTicketCode: string | null;
  halfW: number;
  halfD: number;
  goalHalfW: number;
  goalHeight: number;
  kind: ArenaSurfaceKind;
  surfaceTheme?: SurfaceTheme;
  seed?: number;
  matchDurationSec?: number;
}

export interface CoreSnapshotPlayer {
  i: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  f: number;
  st: number;
  ka: number;
  kp: boolean;
  sl: number;
  ft: number;
  as: number;
  ac: boolean;
  at: boolean;
}

export interface CoreMatchSnapshot {
  tick: number;
  simTimeSec: number;
  matchTimeSec: number;
  matchEnded: boolean;
  scoreA: number;
  scoreB: number;
  lastTouchTeam: TeamSide;
  celebrationTimer: number;
  celebrationTeam: TeamSide | null;
  goalSide: -1 | 0 | 1;
  ball: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    curve: number;
    rotX: number;
    rotZ: number;
  };
  restart: {
    kind: RestartKind;
    team: TeamSide;
    spotX: number;
    spotZ: number;
    takerIndex: number;
    timer: number;
    ready: boolean;
    reason?: string;
    offenderName?: string;
  } | null;
  players: CoreSnapshotPlayer[];
}
export type CoreMultiInputs = Record<number, ManualControlInput>;

export interface CorePlayerMeta {
  index: number;
  slotIndex: number;
  team: CoreTeam;
  role: CorePlayerRole;
  name: string;
  jerseyNumber: number;
  isBot: boolean;
  ticketCode: string | null;
}

export interface CorePlayerHudExtra {
  i: number;
  j: number;
  rp: number;
  hb: boolean;
  thb: boolean;
}