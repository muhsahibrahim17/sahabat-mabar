import {
  BOT_NAMES,
  allocateTeamSlots,
  filterTeamParticipants,
  getHomeCoords,
  getTeamCapacities,
  lerpAngle,
  normalizeAngle,
  pickShoutLine,
} from './formation.ts';
import { nextSeededRandom, normalizeSeed } from './rng.ts';
import type {
  CoreMatchSnapshot,
  CoreMatchState,
  CoreMultiInputs,
  CoreParticipantInput,
  CorePlayerState,
  CoreStepResult,
  CreateMatchCoreParams,
  ManualControlInput,
  ManualHudSnapshot,
  ShoutCategory,
  ShoutEvent,
  TeamSide,
} from './types.ts';

export const FIXED_STEP_SEC = 1 / 60;
export const MAX_ACCUM_SEC = 0.1;
export const MATCH_DURATION_SEC = 300;

function queueCoreShout(
  state: CoreMatchState,
  player: CorePlayerState,
  category: ShoutCategory,
  customText?: string,
  force = false,
): ShoutEvent | null {
  if (!force && state.lastShoutTimer > 0) return null;
  const text = customText ?? pickShoutLine(state, category);
  const speakerSeed = Math.abs(player.jerseyNumber + (player.team === 'B' ? 3 : 0));
  state.lastShoutTimer = category === 'goal' ? 1.8 : 2.2 + nextSeededRandom(state) * 1.1;
  state.pendingShouts.push({
    playerIndex: player.index,
    text,
    category,
    team: player.team,
    speakerSeed,
    force,
  });
  return { text, category, team: player.team, speakerSeed };
}

export function createMatchCore(params: CreateMatchCoreParams): CoreMatchState {
  const {
    maxSlots,
    approvedTickets,
    myTicketCode,
    halfW,
    halfD,
    goalHalfW,
    goalHeight,
    kind,
    surfaceTheme = 'tanah-merah',
    seed,
    matchDurationSec = MATCH_DURATION_SEC,
  } = params;

  const normSeed = normalizeSeed(seed);
  const rng = { rngState: normSeed };
  const players: CorePlayerState[] = [];
  const { capA, capB } = getTeamCapacities(kind, maxSlots);
  const hasKeeperA = (kind === 'football' || kind === 'futsal') && capA > 1;
  const hasKeeperB = (kind === 'football' || kind === 'futsal') && capB > 1;

  const teamAPlayers = filterTeamParticipants(approvedTickets, 'A', capA, hasKeeperA);
  const teamBPlayers = filterTeamParticipants(approvedTickets, 'B', capB, hasKeeperB);

  const spawnTeam = (
    team: TeamSide,
    cap: number,
    humanList: CoreParticipantInput[],
    botOffset: number,
  ) => {
    const hasKeeperSlot = (kind === 'football' || kind === 'futsal') && cap > 1;
    const slotHumans = allocateTeamSlots(cap, humanList, hasKeeperSlot);

    for (let i = 0; i < cap; i += 1) {
      const human = slotHumans[i];
      const role: 'kiper' | 'inti' =
        kind === 'football' || kind === 'futsal'
          ? i === 0
            ? 'kiper'
            : 'inti'
          : 'inti';
      const isAutoGK = role === 'kiper';
      const isMe = Boolean(!isAutoGK && human && myTicketCode && human.ticketCode === myTicketCode);
      const isBot = isAutoGK || !human;
      const displayName = isAutoGK
        ? 'GK'
        : human
          ? human.playerName
          : BOT_NAMES[(i + botOffset) % BOT_NAMES.length];
      const num = isAutoGK ? 1 : human ? human.jerseyNumber : i + 1;
      const home = getHomeCoords(team, i, cap, halfW, halfD, kind);
      const facing = team === 'A' ? Math.PI / 2 : -Math.PI / 2;

      players.push({
        index: players.length,
        slotIndex: i,
        botOffset,
        ticketCode: isAutoGK ? null : (human?.ticketCode ?? null),
        x: home.x,
        z: home.z,
        vx: 0,
        vz: 0,
        homeX: home.x,
        homeZ: home.z,
        facing,
        team,
        role,
        isBot,
        isMe,
        name: displayName,
        jerseyNumber: num,
        runPhase: nextSeededRandom(rng) * Math.PI * 2,
        kickCooldown: 0,
        kickAnimTimer: 0,
        kickPowerFlag: false,
        slideTimer: 0,
        slideDirX: 1,
        slideDirZ: 0,
        feintTimer: 0,
        feintCooldown: 0,
        stamina: 100,
        dustCooldown: nextSeededRandom(rng) * 0.2,
        animSpeed: 0,
        animCelebrating: false,
        animThrowIn: false, jurusMeter: 25, manualGocekCount: 0, requestPassTimer: 0,
      });
    }
  };

  spawnTeam('A', capA, teamAPlayers, 0);
  spawnTeam('B', capB, teamBPlayers, capA);

  const controlledPlayer =
    players.find((p) => p.isMe && p.role !== 'kiper') ??
    players.find((p) => p.team === 'A' && p.role !== 'kiper') ??
    players.find((p) => p.role !== 'kiper') ??
    null;

  const ballRadius = kind === 'court' ? 0.2 : 0.21;

  return {
    seed: normSeed,
    rngState: rng.rngState,
    tick: 0,
    accumulator: 0,
    simTimeSec: 0,
    matchTimeSec: 0,
    matchDurationSec,
    matchEnded: false,
    players,
    controlledPlayer,
    isFirstPerson: false,
    jurusMeter: 25,
    manualGocekCount: 0,
    requestPassTimer: 0,
    ballX: 0,
    ballY: ballRadius,
    ballZ: 0,
    ballVx: 0,
    ballVy: 0,
    ballVz: 0,
    ballSpinCurve: 0,
    ballRotX: 0,
    ballRotZ: 0,
    lastTouchTeam: 'A',
    lastTouchPlayer: null,
    consecutiveTouchPlayer: null,
    consecutiveTouchCount: 0,
    dribbleHoldTime: 0,
    lastShoutTimer: 0.6,
    pendingShouts: [],
    celebrationTimer: 0,
    celebrationTeam: null,
    goalSide: 0,
    restart: null,
    foulCooldown: 10,
    restartGraceTimer: 0,
    warmupTimer: 0,
    simScoreA: 0,
    simScoreB: 0,
    halfW,
    halfD,
    goalHalfW,
    goalHeight,
    kind,
    surfaceTheme,
    showActiveRing: false,
    showBallPointer: false,
    lastCtrlHasBall: false,
    lastTeamHasBall: false,
  };
}

function createEmptyStepResult(state: CoreMatchState): CoreStepResult {
  return {
    kicked: false,
    isPowerShot: false,
    hitPost: false,
    kickX: 0,
    kickY: 0,
    kickZ: 0,
    kickDirX: 1,
    kickDirZ: 0,
    ballSpeed: Math.hypot(state.ballVx, state.ballVy, state.ballVz),
    triggerHitStop: 0,
    sprintDust: [],
    goal: null,
    restartEvent: null,
    whistle: false,
    shout: null,
    shoutRequests: [],
    hud: buildHudSnapshot(state, undefined, state.lastCtrlHasBall, state.lastTeamHasBall),
    xpPopups: [],
  };
}

/**
 * Fixed-timestep accumulator (60 Hz / 1/60s).
 * Menjamin laju bola, AI, stamina & durasi 05:00 konsisten di semua FPS perangkat & Node.js server.
 */
function consumeInputActions(inp: ManualControlInput | undefined) {
  const act = {
    pass: Boolean(inp?.passTriggered),
    passIsLob: Boolean(inp?.passIsLob),
    through: Boolean(inp?.throughTriggered),
    shoot: Boolean(inp?.shootTriggered),
    shootPower: inp?.shootPowerSnapshot ?? 0.5,
    tackle: Boolean(inp?.tackleTriggered),
    requestPass: Boolean(inp?.requestPassTriggered),
    feint: Boolean(inp?.feintTriggered),
  };
  if (inp) {
    inp.passTriggered = false;
    inp.passIsLob = false;
    inp.throughTriggered = false;
    inp.shootTriggered = false;
    inp.tackleTriggered = false;
    inp.requestPassTriggered = false;
    inp.feintTriggered = false;
  }
  return act;
}
export function stepMatchCore(
  state: CoreMatchState,
  frameDt: number,
  isLive: boolean,
  manualInput?: ManualControlInput,
  manualInputs?: CoreMultiInputs,
): CoreStepResult {
  const safeDt = Math.max(0, Math.min(MAX_ACCUM_SEC, Number.isFinite(frameDt) ? frameDt : 0));
  state.accumulator += safeDt;

  if (state.accumulator < FIXED_STEP_SEC) {
    const idleRes = createEmptyStepResult(state);
    idleRes.hud = buildHudSnapshot(state, manualInput, state.lastCtrlHasBall, state.lastTeamHasBall);
    return idleRes;
  }

  let merged: CoreStepResult | null = null;
  while (state.accumulator >= FIXED_STEP_SEC) {
    state.accumulator -= FIXED_STEP_SEC;
    const tickRes = stepMatchCoreFixed(state, FIXED_STEP_SEC, isLive, manualInput, manualInputs);
    state.tick += 1;
    state.simTimeSec += FIXED_STEP_SEC;
    if (isLive) {
      state.matchTimeSec += FIXED_STEP_SEC;
      if (state.matchTimeSec >= state.matchDurationSec) {
        state.matchEnded = true;
      }
    }

    if (!merged) {
      merged = tickRes;
    } else {
      if (tickRes.kicked) {
        const takeNext = !merged.kicked || tickRes.isPowerShot || !merged.isPowerShot;
        merged.kicked = true;
        if (takeNext) {
          merged.isPowerShot = tickRes.isPowerShot;
          merged.kickX = tickRes.kickX;
          merged.kickY = tickRes.kickY;
          merged.kickZ = tickRes.kickZ;
          merged.kickDirX = tickRes.kickDirX;
          merged.kickDirZ = tickRes.kickDirZ;
        }
      }
      if (tickRes.hitPost) merged.hitPost = true;
      merged.ballSpeed = tickRes.ballSpeed;
      if (tickRes.triggerHitStop > merged.triggerHitStop) {
        merged.triggerHitStop = tickRes.triggerHitStop;
      }
      if (tickRes.sprintDust.length > 0) merged.sprintDust.push(...tickRes.sprintDust);
      if (tickRes.goal && !merged.goal) merged.goal = tickRes.goal;
      if (tickRes.restartEvent) merged.restartEvent = tickRes.restartEvent;
      if (tickRes.whistle) merged.whistle = true;
      if (tickRes.shout) merged.shout = tickRes.shout;
      if (tickRes.shoutRequests.length > 0) {
        merged.shoutRequests.push(...tickRes.shoutRequests);
      }
      merged.hud = tickRes.hud;
      if (tickRes.xpPopups.length > 0) merged.xpPopups.push(...tickRes.xpPopups);
      if (tickRes.xpPopupsByPlayer) {
        if (!merged.xpPopupsByPlayer) merged.xpPopupsByPlayer = {};
        for (const [k, list] of Object.entries(tickRes.xpPopupsByPlayer)) {
          const idx = Number(k);
          if (!merged.xpPopupsByPlayer[idx]) merged.xpPopupsByPlayer[idx] = [];
          merged.xpPopupsByPlayer[idx].push(...list);
        }
      }
    }
  }

  // Pastikan sisa unused import angle helpers tetap terpakai atau tree-shaken aman
  void lerpAngle;
  void normalizeAngle;

  return merged ?? createEmptyStepResult(state);
}

export function buildMatchSnapshot(state: CoreMatchState): CoreMatchSnapshot {
  return {
    tick: state.tick,
    simTimeSec: state.simTimeSec,
    matchTimeSec: state.matchTimeSec,
    matchEnded: state.matchEnded,
    scoreA: state.simScoreA,
    scoreB: state.simScoreB,
    lastTouchTeam: state.lastTouchTeam,
    celebrationTimer: state.celebrationTimer,
    celebrationTeam: state.celebrationTeam,
    goalSide: state.goalSide,
    ball: {
      x: state.ballX,
      y: state.ballY,
      z: state.ballZ,
      vx: state.ballVx,
      vy: state.ballVy,
      vz: state.ballVz,
      curve: state.ballSpinCurve,
      rotX: state.ballRotX,
      rotZ: state.ballRotZ,
    },
    restart: state.restart
      ? {
          kind: state.restart.kind,
          team: state.restart.team,
          spotX: state.restart.spotX,
          spotZ: state.restart.spotZ,
          takerIndex: state.restart.taker.index,
          timer: state.restart.timer,
          ready: state.restart.ready,
          reason: state.restart.reason,
          offenderName: state.restart.offenderName,
        }
      : null,
    players: state.players.map((p) => ({
      i: p.index,
      x: p.x,
      z: p.z,
      vx: p.vx,
      vz: p.vz,
      f: p.facing,
      st: p.stamina,
      ka: p.kickAnimTimer,
      kp: p.kickPowerFlag,
      sl: p.slideTimer,
      ft: p.feintTimer,
      as: p.animSpeed,
      ac: p.animCelebrating,
      at: p.animThrowIn,
    })),
  };
}

function findBestPassTarget(
  state: CoreMatchState,
  passer: CorePlayerState,
  aimX: number,
  aimZ: number,
  preferForward: boolean,
  bigRatio: number,
  maxRange?: number,
): CorePlayerState | null {
  const hasAim = Math.hypot(aimX, aimZ) > 0.2;
  const normAimX = hasAim ? aimX / Math.hypot(aimX, aimZ) : passer.team === 'A' ? 1 : -1;
  const normAimZ = hasAim ? aimZ / Math.hypot(aimX, aimZ) : 0;

  let best: CorePlayerState | null = null;
  let bestScore = -Infinity;
  const distPenalty = 0.042 - bigRatio * 0.024;

  for (const cand of state.players) {
    if (cand === passer || cand.team !== passer.team || cand.role === 'kiper') continue;
    const dx = cand.x - passer.x;
    const dz = cand.z - passer.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.2) continue;
    if (maxRange && dist > maxRange) continue;
    const dot = (dx / dist) * normAimX + (dz / dist) * normAimZ;
    const forwardBonus = preferForward ? (passer.team === 'A' ? dx : -dx) * 0.07 : 0;
    const score = dot * 3.1 + forwardBonus - dist * distPenalty;
    if (score > bestScore) { bestScore = score; best = cand; }
  }
  return best;
}

function buildHudSnapshot(
  state: CoreMatchState,
  manualInput: ManualControlInput | undefined,
  ctrlHasBall: boolean,
  teamHasBall: boolean,
): ManualHudSnapshot | null {
  const cp = state.controlledPlayer;
  if (!cp) return null;
  const rawFx = manualInput?.camFwdX ?? 0;
  const rawFz = manualInput?.camFwdZ ?? -1;
  const fLen = Math.hypot(rawFx, rawFz);
  const fx = fLen > 0.01 ? rawFx / fLen : 0;
  const fz = fLen > 0.01 ? rawFz / fLen : -1;
  const bdx = state.ballX - cp.x;
  const bdz = state.ballZ - cp.z;
  const bDist = Math.hypot(bdx, bdz);
  const dotFwd = bDist > 0.01 ? (bdx * fx + bdz * fz) / bDist : 1;
  const dotRight = bDist > 0.01 ? (bdx * -fz + bdz * fx) / bDist : 0;

  return {
    playerName: cp.name,
    jerseyNumber: cp.jerseyNumber,
    stamina: cp.stamina,
    jurus: cp?.jurusMeter ?? state.jurusMeter,
    hasBall: ctrlHasBall,
    teamHasBall,
    shootCharge: manualInput?.shootCharging ? manualInput.shootChargePower : 0,
    isSliding: cp.slideTimer > 0,
    isHolding: Boolean(manualInput?.hold),
    requestPassActive: (cp?.requestPassTimer ?? state.requestPassTimer) > 0,
    ballRelAngleDeg: (Math.atan2(dotRight, dotFwd) * 180) / Math.PI,
    ballDistM: bDist,
    isFirstPerson: state.isFirstPerson,
  };
}

function triggerOutRestart(
  state: CoreMatchState,
  kind: 'throw-in' | 'corner' | 'goal-kick' | 'free-kick',
  team: 'A' | 'B',
  spotX: number,
  spotZ: number,
  result: CoreStepResult,
  extra?: { reason?: string; offenderName?: string },
) {
  let taker: CorePlayerState | null = null;
  if (kind === 'goal-kick') {
    taker = state.players.find((p) => p.team === team && p.role === 'kiper') ?? null;
  }
  if (!taker) {
    let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== team || p.role === 'kiper') continue;
      const d = Math.hypot(p.x - spotX, p.z - spotZ);
      if (d < bestD) { bestD = d; taker = p; }
    }
  }
  if (!taker) taker = state.players.find((p) => p.team === team) ?? state.players[0];

  state.ballX = spotX;
  state.ballZ = spotZ;
  state.ballY = state.kind === 'court' ? 0.2 : 0.21;
  state.ballVx = 0;
  state.ballVy = 0;
  state.ballVz = 0;
  state.ballSpinCurve = 0;
  state.consecutiveTouchCount = 0;
  state.dribbleHoldTime = 0;
  state.requestPassTimer = 0;

  const isManualTaker = Boolean(state.controlledPlayer && taker === state.controlledPlayer);
  state.restart = {
    kind,
    team,
    spotX,
    spotZ,
    taker,
    timer: isManualTaker ? 2.6 : 1.75,
    ready: false,
    readyWait: 0,
    reason: extra?.reason,
    offenderName: extra?.offenderName,
  };

  result.whistle = true;
  result.restartEvent = { kind, team, spotX, spotZ, isManualTaker, reason: extra?.reason, offenderName: extra?.offenderName };

  const shoutText =
    kind === 'free-kick' ? (extra?.reason === 'Tarik Baju' ? 'Woi, jangan tarik baju!' : 'Pelanggaran! Tendangan bebas!') :
    kind === 'throw-in'
      ? isManualTaker ? 'OUT! Lempar sini!' : 'OUT! Lemparan dalam!'
      : kind === 'corner'
        ? 'Tendangan sudut!'
        : 'Tendangan gawang!';
  result.shout = queueCoreShout(state, taker, 'warn', shoutText, true);

  if (kind === 'corner' && team === 'A') {
    result.xpPopups.push({ text: 'Tendangan Sudut!', accent: 'amber' });
  } else if (kind === 'throw-in' && team === 'A') {
    result.xpPopups.push({ text: 'Lemparan ke Dalam', accent: 'sky' });
  }
}

function resetPlayersForKickoff(state: CoreMatchState) {
  for (const p of state.players) {
    p.x = p.homeX;
    p.z = p.homeZ;
    p.vx = 0;
    p.vz = 0;
    p.slideTimer = 0;
    p.feintTimer = 0;
    p.kickAnimTimer = 0;
    p.kickPowerFlag = false;
    p.animCelebrating = false;
    p.animThrowIn = false;
    p.kickCooldown = 0.35;
    p.facing = p.team === 'A' ? Math.PI / 2 : -Math.PI / 2;
  }
}

export function stepMatchCoreFixed(
  state: CoreMatchState,
  dt: number,
  isLive: boolean,
  manualInput?: ManualControlInput,
  manualInputs?: CoreMultiInputs,
): CoreStepResult {
  const result: CoreStepResult = {
    kicked: false, isPowerShot: false, hitPost: false,
    kickX: 0, kickY: 0, kickZ: 0, kickDirX: 1, kickDirZ: 0,
    ballSpeed: Math.hypot(state.ballVx, state.ballVy, state.ballVz),
    triggerHitStop: 0, sprintDust: [], goal: null, restartEvent: null, whistle: false,
    shout: null, shoutRequests: [], hud: null, xpPopups: [], xpPopupsByPlayer: {},
  };

  const bigRatio = Math.max(0, Math.min(1, (state.halfW - 22) / 30.5));
  const ballRadius = state.kind === 'court' ? 0.2 : 0.21;
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const emitDust = state.surfaceTheme === 'tanah-merah';
  const hasMultiInputs = Boolean(manualInputs && Object.keys(manualInputs).length > 0);
  const canUseManual = Boolean(isLive && (state.kind === 'football' || state.kind === 'futsal'));
  const getPlayerInput = (pl: CorePlayerState): ManualControlInput | undefined => {
    if (!canUseManual || pl.role === 'kiper' || pl.team === 'REF') return undefined;
    if (manualInputs) {
      const inp = manualInputs[pl.index];
      return inp?.enabled ? inp : undefined;
    }
    return pl === state.controlledPlayer && manualInput?.enabled ? manualInput : undefined;
  };
  const useManual = Boolean(
    canUseManual && (hasMultiInputs || (manualInput?.enabled && state.controlledPlayer)),
  );

  const jogSpeed = 5.0 + bigRatio * 0.6;
  const sprintSpeed = 6.9 + bigRatio * 1.0;
  const pressSprintSpeed = 6.7 + bigRatio * 0.9;
  const holdSpeed = 4.0 + bigRatio * 0.3;
  const feintBurstSpeed = 8.6 + bigRatio * 1.4;
  const slideSpeed = 9.2 + bigRatio * 1.2;
  const staminaDrain = 20 - bigRatio * 7;
  const staminaRegenMove = 12 + bigRatio * 3;
  const staminaRegenIdle = 20 + bigRatio * 4;
  const gravity = 17.5 - bigRatio * 3.5;
  const airKeep = 0.84 + bigRatio * 0.04;
  const groundKeep =
    state.surfaceTheme === 'tanah-merah'
      ? 0.34 + bigRatio * 0.16
      : 0.34 + bigRatio * 0.24;
  const shotBase = 17.0 + bigRatio * 5.5;
  const shotBonus = 11.5 + bigRatio * 3.5;
  const jurusSpeed = 31.0 + bigRatio * 11.0;
  const passBase = 8.4 + bigRatio * 0.4;
  const passPerM = 0.56 + bigRatio * 0.02;
  const passMin = 10.5 + bigRatio * 1.0;
  const passMax = 18.5 + bigRatio * 10.5;
  const lobBaseVy = 6.2 + bigRatio * 0.4;
  const lobPerM = 0.05 + bigRatio * 0.09;
  const lobMaxVy = 7.8 + bigRatio * 4.2;
  const shootRange = Math.min(27, Math.max(10.5, state.halfW * 0.52));
  const netDepth = state.kind === 'football' ? 1.55 : 1.05;

  const actionsByPlayer = new Map<number, ReturnType<typeof consumeInputActions>>();
  if (manualInputs) {
    for (const pl of state.players) {
      const inp = getPlayerInput(pl);
      if (inp) actionsByPlayer.set(pl.index, consumeInputActions(inp));
    }
  } else if (state.controlledPlayer && manualInput) {
    actionsByPlayer.set(state.controlledPlayer.index, consumeInputActions(manualInput));
  }
  const ctrlActInit = state.controlledPlayer ? actionsByPlayer.get(state.controlledPlayer.index) : undefined;
  const actions = ctrlActInit ?? consumeInputActions(undefined);
  const getPlayerActions = (pl: CorePlayerState) => actionsByPlayer.get(pl.index) ?? actions;

  if (state.lastShoutTimer > 0) state.lastShoutTimer = Math.max(0, state.lastShoutTimer - clampedDt);
  if (state.requestPassTimer > 0) state.requestPassTimer = Math.max(0, state.requestPassTimer - clampedDt);
  for (const pl of state.players) { if (pl.requestPassTimer > 0) pl.requestPassTimer = Math.max(0, pl.requestPassTimer - clampedDt); }
  if (state.restartGraceTimer > 0) state.restartGraceTimer = Math.max(0, state.restartGraceTimer - clampedDt);
  for (const p of state.players) {
    if (p.kickAnimTimer > 0) {
      p.kickAnimTimer = Math.max(0, p.kickAnimTimer - clampedDt);
      if (p.kickAnimTimer === 0) p.kickPowerFlag = false;
    }
  }

  if (!isLive) {
    state.restart = null;
    state.goalSide = 0;
    state.warmupTimer += clampedDt;
    const t = state.warmupTimer;

    state.ballX = state.kind === 'community' ? Math.cos(t * 0.9) * 3.2 : Math.sin(t * 0.65) * (state.halfW * 0.34);
    state.ballZ = state.kind === 'community' ? Math.sin(t * 0.9) * 3.2 : Math.cos(t * 0.85) * (state.halfD * 0.32);
    state.ballY = ballRadius + Math.abs(Math.sin(t * 3.6)) * 0.42;

    for (const p of state.players) {
      const targetX = p.homeX + Math.sin(t * 0.9 + p.runPhase) * 1.45;
      const targetZ = p.homeZ + Math.cos(t * 0.75 + p.runPhase) * 1.3;
      p.vx = (targetX - p.x) * 1.4;
      p.vz = (targetZ - p.z) * 1.4;
      p.x += p.vx * clampedDt;
      p.z += p.vz * clampedDt;
      p.facing = Math.atan2(state.ballX - p.x, state.ballZ - p.z);
      p.animSpeed = Math.hypot(p.vx, p.vz); p.animCelebrating = false; p.animThrowIn = false;
    }

    state.ballRotZ -= clampedDt * 1.5;
    result.ballSpeed = 0;
    if (state.pendingShouts.length > 0) { result.shoutRequests.push(...state.pendingShouts.splice(0)); }
    return result;
  }

  if (state.kind === 'court' || state.kind === 'community') {
    state.warmupTimer += clampedDt;
    const rallyT = state.warmupTimer * (state.kind === 'court' ? 1.55 : 0.9);
    state.ballX = Math.sin(rallyT) * (state.halfW * 0.72);
    state.ballZ = Math.cos(rallyT * 0.65) * (state.halfD * 0.48);
    state.ballY = state.kind === 'court' ? 0.55 + Math.abs(Math.cos(rallyT)) * 3.1 : ballRadius + Math.abs(Math.sin(rallyT * 2)) * 0.35;

    for (const p of state.players) {
      const tx = p.homeX + (Math.sign(state.ballX) === Math.sign(p.homeX) ? (state.ballX - p.homeX) * 0.55 : 0);
      const tz = p.homeZ + (state.ballZ - p.homeZ) * 0.5;
      p.vx = (tx - p.x) * 3.5;
      p.vz = (tz - p.z) * 3.5;
      p.x += p.vx * clampedDt;
      p.z += p.vz * clampedDt;
      p.facing = Math.atan2(state.ballX - p.x, state.ballZ - p.z);
      p.animSpeed = Math.hypot(p.vx, p.vz); p.animCelebrating = false; p.animThrowIn = false;
    }

    result.ballSpeed = state.kind === 'court' ? 12 : 4;
    if (state.pendingShouts.length > 0) { result.shoutRequests.push(...state.pendingShouts.splice(0)); }
    return result;
  }

  // ===== FASE SELEBRASI GOL (Bola diam/memantul di dalam jaring lalu reset kick-off!) =====
  if (state.celebrationTimer > 0) {
    state.celebrationTimer = Math.max(0, state.celebrationTimer - clampedDt);

    state.ballVy -= gravity * clampedDt;
    state.ballX += state.ballVx * clampedDt;
    state.ballY += state.ballVy * clampedDt;
    state.ballZ += state.ballVz * clampedDt;

    // Kurung bola dengan lembut di dalam jaring gawang
    if (state.goalSide !== 0) {
      const s = state.goalSide;
      const minX = s === 1 ? state.halfW + ballRadius * 0.4 : -(state.halfW + netDepth);
      const maxX = s === 1 ? state.halfW + netDepth : -(state.halfW + ballRadius * 0.4);
      if (state.ballX > maxX) { state.ballX = maxX; state.ballVx *= -0.22; state.ballVz *= 0.6; }
      if (state.ballX < minX) { state.ballX = minX; state.ballVx *= -0.22; state.ballVz *= 0.6; }
      if (Math.abs(state.ballZ) > state.goalHalfW - ballRadius * 0.5) {
        state.ballZ = Math.sign(state.ballZ) * (state.goalHalfW - ballRadius * 0.5);
        state.ballVz *= -0.35;
      }
      if (state.ballY > state.goalHeight - ballRadius * 0.5) {
        state.ballY = state.goalHeight - ballRadius * 0.5;
        state.ballVy *= -0.3;
      }
    }
    if (state.ballY <= ballRadius) {
      state.ballY = ballRadius;
      state.ballVy = Math.abs(state.ballVy) > 0.8 ? -state.ballVy * 0.35 : 0;
      state.ballVx *= Math.pow(0.28, clampedDt);
      state.ballVz *= Math.pow(0.28, clampedDt);
    }

    for (const p of state.players) {
      p.slideTimer = 0;
      const celebrating = state.celebrationTeam !== null && p.team === state.celebrationTeam;
      if (!celebrating) {
        p.vx = (p.homeX - p.x) * 1.4;
        p.vz = (p.homeZ - p.z) * 1.4;
        p.x += p.vx * clampedDt;
        p.z += p.vz * clampedDt;
      }
      p.animSpeed = celebrating ? 0 : Math.hypot(p.vx, p.vz); p.animCelebrating = celebrating; p.animThrowIn = false;
    }

    if (state.celebrationTimer <= 0) {
      state.celebrationTeam = null;
      state.goalSide = 0;
      resetPlayersForKickoff(state);
      state.ballX = 0;
      state.ballY = ballRadius;
      state.ballZ = 0;
      state.ballVx = 0;
      state.ballVy = 0;
      state.ballVz = 0;
      state.ballSpinCurve = 0;
      state.consecutiveTouchCount = 0;
      state.dribbleHoldTime = 0;
      state.restartGraceTimer = 0.25;
      result.whistle = true;
    }

    result.ballSpeed = Math.hypot(state.ballVx, state.ballVy, state.ballVz);
    result.hud = buildHudSnapshot(state, manualInput, false, state.lastTouchTeam === 'A');
    if (state.pendingShouts.length > 0) { result.shoutRequests.push(...state.pendingShouts.splice(0)); }
    return result;
  }

  // ===== DETEKSI PELANGGARAN OTOMATIS (Tackle Keras & Tarik Baju) =====
  if (
    isLive &&
    !state.restart &&
    state.celebrationTimer <= 0 &&
    (state.kind === 'football' || state.kind === 'futsal')
  ) {
    state.foulCooldown = Math.max(0, state.foulCooldown - clampedDt);
    const victim = state.lastTouchPlayer;
    if (
      state.foulCooldown <= 0 &&
      victim &&
      victim.team !== 'REF' &&
      victim.role !== 'kiper' &&
      state.ballY < 1.15 &&
      Math.hypot(victim.x - state.ballX, victim.z - state.ballZ) < 2.25 &&
      Math.abs(victim.x) < state.halfW - 2.6 &&
      Math.abs(victim.z) < state.halfD - 1.8
    ) {
      let offender: CorePlayerState | null = null;
      let bestOffDist = 1.75;
      for (const p of state.players) {
        if (p.team === 'REF' || p.team === victim.team || p.role === 'kiper') continue;
        const d = Math.hypot(p.x - victim.x, p.z - victim.z);
        if (d < bestOffDist) {
          bestOffDist = d;
          offender = p;
        }
      }
      if (offender && nextSeededRandom(state) < Math.min(0.65, clampedDt * 0.55)) {
        const isShirtPull = nextSeededRandom(state) < 0.45;
        const reason = isShirtPull ? 'Tarik Baju' : 'Tackle Keras';
        offender.vx *= 0.2;
        offender.vz *= 0.2;
        if (!isShirtPull) {
          offender.kickAnimTimer = 0.36;
          offender.kickPowerFlag = true;
        }
        victim.vx *= 0.25;
        victim.vz *= 0.25;
        state.foulCooldown = 14 + nextSeededRandom(state) * 10;
        const spotX = Math.max(-state.halfW + 3.2, Math.min(state.halfW - 3.2, victim.x));
        const spotZ = Math.max(-state.halfD + 2.2, Math.min(state.halfD - 2.2, victim.z));
        triggerOutRestart(state, 'free-kick', victim.team, spotX, spotZ, result, {
          reason,
          offenderName: offender.name,
        });
      }
    }
  }

  // ===== FASE RESTART (OUT: Lemparan ke Dalam, Tendangan Sudut, Tendangan Gawang) =====
  if (state.restart) {
    const r = state.restart;
    const taker = r.taker;
    const takerInput = getPlayerInput(taker);
    const takerActions = takerInput ? getPlayerActions(taker) : actions;
    const isManualTaker = Boolean(takerInput);
    const txSpot = r.kind === 'throw-in' ? r.spotX : r.spotX;
    const tzSpot =
      r.kind === 'throw-in'
        ? Math.sign(r.spotZ) * (state.halfD + 0.55)
        : r.spotZ;

    const dxT = txSpot - taker.x;
    const dzT = tzSpot - taker.z;
    const distT = Math.hypot(dxT, dzT);

    if (distT > 0.55 && !r.ready) {
      const moveSpd = 9.5 + bigRatio * 3.0;
      taker.vx = (dxT / distT) * Math.min(moveSpd, distT * 5.2);
      taker.vz = (dzT / distT) * Math.min(moveSpd, distT * 5.2);
      taker.x += taker.vx * clampedDt;
      taker.z += taker.vz * clampedDt;
      taker.facing = Math.atan2(taker.vx, taker.vz);
      taker.animSpeed = Math.hypot(taker.vx, taker.vz); taker.animCelebrating = false; taker.animThrowIn = false;
    } else {
      r.ready = true;
      taker.vx = 0;
      taker.vz = 0;
      taker.x = txSpot;
      taker.z = tzSpot;
      let aimX = r.team === 'A' ? 1 : -1;
      let aimZ = 0;
      if (r.kind === 'throw-in') {
        aimX = 0;
        aimZ = -Math.sign(r.spotZ);
      } else if (r.kind === 'corner') {
        aimX = -Math.sign(r.spotX) * 0.85;
        aimZ = -Math.sign(r.spotZ) * 0.52;
      } else if (r.kind === 'free-kick') {
          aimX = r.team === 'A' ? 1 : -1;
          aimZ = -r.spotZ * 0.14;
          const al = Math.max(0.01, Math.hypot(aimX, aimZ));
          aimX /= al;
          aimZ /= al;
        } else {
          aimX = r.team === 'A' ? 1 : -1;
          aimZ = -r.spotZ * 0.05;
        }
      taker.facing = Math.atan2(aimX, aimZ);
      taker.animSpeed = 0; taker.animCelebrating = false; taker.animThrowIn = r.kind === 'throw-in';
    }

    // Posisikan pemain lain secara realistis saat bola mati
    const defendSignX = r.spotX >= 0 ? 1 : -1;
    for (const p of state.players) {
      if (p === taker) continue;
      let targetX = p.homeX;
      let targetZ = p.homeZ;
      if (r.kind === 'corner') {
        if (p.role === 'kiper' && p.team !== r.team) {
          targetX = defendSignX * (state.halfW - 1.2);
          targetZ = Math.sign(r.spotZ) * 0.8;
        } else if (p.team === r.team) {
          targetX = defendSignX * (state.halfW - (8 + (p.jerseyNumber % 3) * 3.8));
          targetZ = ((p.jerseyNumber % 5) - 2) * 3.8;
        } else {
          targetX = defendSignX * (state.halfW - (5.5 + (p.jerseyNumber % 3) * 3.0));
          targetZ = ((p.jerseyNumber % 5) - 2) * 3.2;
        }
      } else if (r.kind === 'goal-kick') {
        if (p.team !== r.team) {
          targetX = Math.max(-state.halfW + 18, Math.min(state.halfW - 18, p.homeX));
        }
      } else if (r.kind === 'free-kick') {
        if (p.team !== r.team && p.role !== 'kiper') {
          const dSpot = Math.hypot(p.homeX - r.spotX, p.homeZ - r.spotZ);
          if (dSpot < 7.2) {
            const awayX = r.team === 'A' ? 1 : -1;
            targetX = Math.max(-state.halfW + 1.5, Math.min(state.halfW - 1.5, r.spotX + awayX * 7.4));
            targetZ = r.spotZ + Math.sign(p.homeZ - r.spotZ || 1) * 1.4;
          }
        }
      } else if (r.kind === 'throw-in') {
        const dToSpot = Math.hypot(p.homeX - r.spotX, p.homeZ - r.spotZ);
        if (dToSpot < 22) {
          targetX = r.spotX + Math.sign(p.homeX - r.spotX || 1) * 5.2;
          targetZ = r.spotZ - Math.sign(r.spotZ) * (5.8 + (p.jerseyNumber % 3) * 3.2);
        }
      }

      targetX = Math.max(-state.halfW + 1.2, Math.min(state.halfW - 1.2, targetX));
      targetZ = Math.max(-state.halfD + 1.2, Math.min(state.halfD - 1.2, targetZ));
      const pdx = targetX - p.x;
      const pdz = targetZ - p.z;
      const pdist = Math.hypot(pdx, pdz);
      if (pdist > 0.35) {
        p.vx += ((pdx / pdist) * Math.min(5.8, pdist * 2.4) - p.vx) * Math.min(1, clampedDt * 5.5);
        p.vz += ((pdz / pdist) * Math.min(5.8, pdist * 2.4) - p.vz) * Math.min(1, clampedDt * 5.5);
        p.x += p.vx * clampedDt;
        p.z += p.vz * clampedDt;
        p.facing = Math.atan2(p.vx, p.vz);
      } else {
        p.vx *= 0.78;
        p.vz *= 0.78;
        p.facing = Math.atan2(state.ballX - p.x, state.ballZ - p.z);
      }
      p.animSpeed = Math.hypot(p.vx, p.vz); p.animCelebrating = false; p.animThrowIn = false;
    }

    // Bola menunggu di tangan (throw-in) atau di titik restart
    if (r.kind === 'throw-in' && r.ready) {
      state.ballX = taker.x;
      state.ballZ = taker.z - Math.sign(r.spotZ) * 0.14;
      state.ballY = 2.08;
    } else {
      state.ballX = r.spotX;
      state.ballZ = r.spotZ;
      state.ballY = ballRadius;
    }
    if (r.ready) {
      r.readyWait += clampedDt;
    }
    r.timer -= clampedDt;

    const manualTrigger = isManualTaker && r.ready && (takerActions.pass || takerActions.through || takerActions.shoot);
    const autoTrigger = r.ready && (r.readyWait >= (isManualTaker ? 1.8 : 0.75) || r.timer <= 0);
    const timeoutForce = r.timer <= -1.2;

    if (manualTrigger || autoTrigger || timeoutForce) {
      let dirX = r.team === 'A' ? 1 : -1;
      let dirZ = 0;
      let speed = 15;
      let vy = 4.2;
      let spin = 0;

      if (r.kind === 'throw-in') {
        const inwardZ = -Math.sign(r.spotZ);
        const mate = findBestPassTarget(state, taker, 0, inwardZ, false, bigRatio, 24);
        if (mate) {
          const pdx = mate.x - r.spotX;
          const pdz = mate.z - r.spotZ;
          const plen = Math.max(0.1, Math.hypot(pdx, pdz));
          dirX = pdx / plen;
          dirZ = pdz / plen;
          speed = Math.min(18, Math.max(10, 8 + plen * 0.55));
        } else {
          dirX = (r.team === 'A' ? 0.35 : -0.35) + (nextSeededRandom(state) - 0.5) * 0.25;
          dirZ = inwardZ;
          const l = Math.hypot(dirX, dirZ);
          dirX /= l; dirZ /= l;
          speed = 13.5;
        }
        if (isManualTaker && takerInput && Math.hypot(takerInput.moveX, takerInput.moveZ) > 0.25) {
          const fx = takerInput.camFwdX;
          const fz = takerInput.camFwdZ;
          const fl = Math.max(0.01, Math.hypot(fx, fz));
          const ux = (-fz / fl) * takerInput.moveX + (fx / fl) * (-takerInput.moveZ);
          const uz = (fx / fl) * takerInput.moveX + (fz / fl) * (-takerInput.moveZ);
          const ul = Math.max(0.1, Math.hypot(ux, uz));
          if ((uz * inwardZ) > 0.15) {
            dirX = ux / ul;
            dirZ = uz / ul;
          }
        }
        state.ballX = r.spotX + dirX * 0.4;
        state.ballZ = Math.sign(r.spotZ) * (state.halfD - 0.35);
        state.ballY = 1.95;
        vy = 3.2;
      } else if (r.kind === 'corner') {
        const boxTargetX = defendSignX * (state.halfW - (8.5 + nextSeededRandom(state) * 4.5));
        const boxTargetZ = (nextSeededRandom(state) - 0.5) * 11.5;
        const cdx = boxTargetX - r.spotX;
        const cdz = boxTargetZ - r.spotZ;
        const clen = Math.max(0.1, Math.hypot(cdx, cdz));
        dirX = cdx / clen;
        dirZ = cdz / clen;
        speed = Math.min(24 + bigRatio * 6, Math.max(15, 10 + clen * 0.52));
        vy = 7.4 + bigRatio * 2.1;
        spin = Math.sign(r.spotZ) * defendSignX * -4.2;
        state.ballX = defendSignX * (state.halfW - 0.65);
        state.ballZ = Math.sign(r.spotZ) * (state.halfD - 0.65);
        state.ballY = ballRadius + 0.05;
        taker.kickAnimTimer = 0.42;
        taker.kickPowerFlag = true;
        result.kicked = true;
        result.isPowerShot = true;
      } else if (r.kind === 'free-kick') {
          // Tendangan bebas langsung ke gawang (jika dekat) atau umpan lambung ke depan
          const targetGoalX = r.team === 'A' ? state.halfW : -state.halfW;
          const distGoal = Math.hypot(targetGoalX - r.spotX, -r.spotZ);
          if (distGoal < 24) {
            const gTargetZ = (nextSeededRandom(state) > 0.5 ? 1 : -1) * Math.min(state.goalHalfW * 0.65, 2.2);
            const fdx = targetGoalX - r.spotX;
            const fdz = gTargetZ - r.spotZ;
            const flen = Math.max(0.1, Math.hypot(fdx, fdz));
            dirX = fdx / flen;
            dirZ = fdz / flen;
            speed = 23 + bigRatio * 5;
            vy = 5.4 + bigRatio * 1.3;
            spin = (nextSeededRandom(state) > 0.5 ? 1 : -1) * 4.6;
          } else {
            const atkX = r.team === 'A' ? 1 : -1;
            const mate = findBestPassTarget(state, taker, atkX, 0, true, bigRatio, 28);
            if (mate) {
              const mdx = mate.x - r.spotX;
              const mdz = mate.z - r.spotZ;
              const mlen = Math.max(0.1, Math.hypot(mdx, mdz));
              dirX = mdx / mlen;
              dirZ = mdz / mlen;
              speed = Math.min(24, Math.max(15, 9 + mlen * 0.48));
              vy = 5.8 + bigRatio * 1.2;
            } else {
              dirX = atkX;
              dirZ = (nextSeededRandom(state) - 0.5) * 0.35;
              const fl = Math.hypot(dirX, dirZ);
              dirX /= fl;
              dirZ /= fl;
              speed = 20 + bigRatio * 5;
              vy = 5.6;
            }
          }
          state.ballX = r.spotX + dirX * 0.35;
          state.ballZ = r.spotZ + dirZ * 0.35;
          state.ballY = ballRadius + 0.04;
          taker.kickAnimTimer = 0.42;
          taker.kickPowerFlag = true;
          result.kicked = true;
          result.isPowerShot = true;
        } else {
          // Goal kick: kiper menendang jauh ke depan
        const targetX = r.team === 'A' ? -state.halfW * 0.1 : state.halfW * 0.1;
        const targetZ = (nextSeededRandom(state) - 0.5) * state.halfD * 0.9;
        const gdx = targetX - r.spotX;
        const gdz = targetZ - r.spotZ;
        const glen = Math.max(0.1, Math.hypot(gdx, gdz));
        dirX = gdx / glen;
        dirZ = gdz / glen;
        speed = 21 + bigRatio * 9;
        vy = 7.0 + bigRatio * 2.4;
        state.ballX = r.spotX + dirX * 0.6;
        state.ballZ = r.spotZ + dirZ * 0.6;
        state.ballY = ballRadius + 0.05;
        taker.kickAnimTimer = 0.42;
        taker.kickPowerFlag = true;
        result.kicked = true;
        result.isPowerShot = true;
      }

      taker.x = Math.max(-state.halfW + 0.6, Math.min(state.halfW - 0.6, taker.x));
      taker.z = Math.max(-state.halfD + 0.6, Math.min(state.halfD - 0.6, taker.z));
      taker.facing = Math.atan2(dirX, dirZ);
      taker.kickCooldown = 0.55;

      state.ballVx = dirX * speed;
      state.ballVz = dirZ * speed;
      state.ballVy = vy;
      state.ballSpinCurve = spin;
      state.lastTouchPlayer = taker;
      state.lastTouchTeam = r.team;
      state.restart = null;
      state.restartGraceTimer = 0.35;
      result.kickX = state.ballX;
      result.kickY = state.ballY;
      result.kickZ = state.ballZ;
      result.kickDirX = dirX;
      result.kickDirZ = dirZ;
    }

    state.showActiveRing = Boolean(useManual && state.controlledPlayer);
    state.showBallPointer = false;

    result.ballSpeed = Math.hypot(state.ballVx, state.ballVy, state.ballVz);
    state.lastCtrlHasBall = false; state.lastTeamHasBall = r.team === 'A';
    result.hud = buildHudSnapshot(state, manualInput, false, r.team === 'A');
    if (state.pendingShouts.length > 0) { result.shoutRequests.push(...state.pendingShouts.splice(0)); }
    if (state.pendingShouts.length > 0) { result.shoutRequests.push(...state.pendingShouts.splice(0)); }
    return result;
  }

  // ===== PERMAINAN AKTIF =====
  let closestA: CorePlayerState | null = null;
  let minDistA = Infinity;
  let closestB: CorePlayerState | null = null;
  let minDistB = Infinity;

  for (const p of state.players) {
    if (p.kickCooldown > 0) p.kickCooldown -= clampedDt;
    if (p.dustCooldown > 0) p.dustCooldown -= clampedDt;
    if (p.feintTimer > 0) p.feintTimer = Math.max(0, p.feintTimer - clampedDt);
    if (p.feintCooldown > 0) p.feintCooldown = Math.max(0, p.feintCooldown - clampedDt);
    if (p.slideTimer > 0) p.slideTimer = Math.max(0, p.slideTimer - clampedDt);
    if (p.role === 'kiper' || p.team === 'REF') continue;
    const d = Math.hypot(state.ballX - p.x, state.ballZ - p.z);
    if (p.team === 'A' && d < minDistA) { minDistA = d; closestA = p; }
    else if (p.team === 'B' && d < minDistB) { minDistB = d; closestB = p; }
  }

  const pushXp = (pl: CorePlayerState, popup: CoreStepResult['xpPopups'][number]) => {
    if (!result.xpPopupsByPlayer) result.xpPopupsByPlayer = {};
    if (!result.xpPopupsByPlayer[pl.index]) result.xpPopupsByPlayer[pl.index] = [];
    result.xpPopupsByPlayer[pl.index].push(popup);
    if (pl === state.controlledPlayer) result.xpPopups.push(popup);
  };
  const ctrl = useManual ? state.controlledPlayer : null;
  const ctrlBallDist = ctrl ? Math.hypot(state.ballX - ctrl.x, state.ballZ - ctrl.z) : 99;
  const ctrlHasBall = Boolean(ctrl && ctrlBallDist < 1.65 && state.ballY < 1.9 && ctrl.kickCooldown <= 0);
  const teamAHasBall = minDistA < 2.2 && minDistA + 0.35 < minDistB;
  const teamBHasBall = minDistB < 2.2 && minDistB + 0.35 < minDistA;
  const teamHasBall = ctrlHasBall || (ctrl?.team === 'B' ? teamBHasBall : teamAHasBall);

  let aHasManualBall = false;
  let bHasManualBall = false;
  let aHoldingBall = false;
  let bHoldingBall = false;
  for (const pl of state.players) {
    const pInp = getPlayerInput(pl);
    if (!pInp) continue;
    const pAct = getPlayerActions(pl);
    const pDist = Math.hypot(state.ballX - pl.x, state.ballZ - pl.z);
    const pHas = pDist < 1.65 && state.ballY < 1.9 && pl.kickCooldown <= 0;
    if (pHas) {
      if (pl.team === 'A') { aHasManualBall = true; if (pInp.hold) aHoldingBall = true; }
      else if (pl.team === 'B') { bHasManualBall = true; if (pInp.hold) bHoldingBall = true; }
    }
    if (pAct.requestPass && !pHas) {
      pl.requestPassTimer = 3.2;
      if (pl === state.controlledPlayer) state.requestPassTimer = 3.2;
      result.shout = queueCoreShout(state, pl, 'pass', undefined, true);
      pushXp(pl, { text: 'Minta Oper!', accent: 'amber' });
    }
  }

  if (state.consecutiveTouchPlayer) {
    const holder = state.consecutiveTouchPlayer;
    if (Math.hypot(state.ballX - holder.x, state.ballZ - holder.z) < 3.6) state.dribbleHoldTime += clampedDt;
    if (state.lastShoutTimer <= 0 && !result.shout) {
      const nearestOpp = state.players.find(
        (m) => m.team !== 'REF' && m.team !== holder.team && Math.hypot(m.x - holder.x, m.z - holder.z) < 3.8,
      );
      const teammate = state.players.find((m) => m !== holder && m.team === holder.team && m.role !== 'kiper');
      if ((state.consecutiveTouchCount >= 3 || state.dribbleHoldTime > 2.6) && teammate) {
        result.shout = queueCoreShout(state, teammate, 'dribble_long');
        state.dribbleHoldTime = 0; state.consecutiveTouchCount = 0;
      } else if (nearestOpp && teammate && nextSeededRandom(state) < 0.08) {
        result.shout = queueCoreShout(state, teammate, 'warn');
      }
    }
  }

  for (const p of state.players) {
    const pInput = getPlayerInput(p);
    const isManualPlayer = Boolean(pInput);

    if (isManualPlayer && pInput){
      const pTeam: 'A' | 'B' = p.team === 'B' ? 'B' : 'A';
      const pOppTeam: 'A' | 'B' = pTeam === 'A' ? 'B' : 'A';
      const pAtkSign = pTeam === 'A' ? 1 : -1;
      const pHasBall = Math.hypot(state.ballX - p.x, state.ballZ - p.z) < 1.65 && state.ballY < 1.9 && p.kickCooldown <= 0;
      const pAct = getPlayerActions(p);
      const rawJoyX = pInput.moveX;
      const rawJoyZ = pInput.moveZ;
      const joyMag = Math.min(1, Math.hypot(rawJoyX, rawJoyZ));

      const rawFwdX = pInput.camFwdX;
      const rawFwdZ = pInput.camFwdZ;
      const fwdLen = Math.hypot(rawFwdX, rawFwdZ);
      const fwdX = fwdLen > 0.01 ? rawFwdX / fwdLen : 0;
      const fwdZ = fwdLen > 0.01 ? rawFwdZ / fwdLen : -1;
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const worldInX = rightX * rawJoyX + fwdX * (-rawJoyZ);
      const worldInZ = rightZ * rawJoyX + fwdZ * (-rawJoyZ);

      const wantSprint = pInput.sprint && p.stamina > 8;
      const isHolding = pInput.hold;

      if (wantSprint && (joyMag > 0.12 || (!pHasBall && isHolding))) {
        p.stamina = Math.max(0, p.stamina - staminaDrain * clampedDt);
      } else if (p.slideTimer > 0) {
        p.stamina = Math.max(0, p.stamina - 16 * clampedDt);
      } else {
        p.stamina = Math.min(100, p.stamina + (joyMag > 0.1 ? staminaRegenMove : staminaRegenIdle) * clampedDt);
      }

      if (pAct.feint && hasCanFeint(p) && pHasBall) {
        const dirX = joyMag > 0.12 ? worldInX / joyMag : Math.sin(p.facing);
        const dirZ = joyMag > 0.12 ? worldInZ / joyMag : Math.cos(p.facing);
        p.vx = dirX * feintBurstSpeed; p.vz = dirZ * feintBurstSpeed;
        p.feintTimer = 0.28; p.feintCooldown = 0.9;
        p.stamina = Math.max(0, p.stamina - 10);
        p.jurusMeter = Math.min(100, p.jurusMeter + 7);
        p.manualGocekCount += 1;
        state.ballVx = dirX * (7.5 + bigRatio * 1.2); state.ballVz = dirZ * (7.5 + bigRatio * 1.2); state.ballVy = 0.55;
        pushXp(p, { text: '+5 XP Gocek!', accent: 'amber' });

        if (p.manualGocekCount >= 3) {
          const mate = state.players.find((m) => m.team === pTeam && m !== p && m.role !== 'kiper');
          if (mate) result.shout = queueCoreShout(state, mate, 'dribble_long', undefined, true);
          p.manualGocekCount = 0;
        }
      }

      if (pAct.tackle && !pHasBall && p.slideTimer <= 0 && p.stamina >= 15) {
        const toBallX = state.ballX - p.x;
        const toBallZ = state.ballZ - p.z;
        const toBallLen = Math.hypot(toBallX, toBallZ);
        let dirX = joyMag > 0.12 ? worldInX / joyMag : Math.sin(p.facing);
        let dirZ = joyMag > 0.12 ? worldInZ / joyMag : Math.cos(p.facing);
        if (toBallLen > 0.1 && toBallLen < 5.5) { dirX = toBallX / toBallLen; dirZ = toBallZ / toBallLen; }
        p.slideDirX = dirX; p.slideDirZ = dirZ; p.slideTimer = 0.44;
        p.vx = dirX * slideSpeed; p.vz = dirZ * slideSpeed;
        p.stamina = Math.max(0, p.stamina - 14);
        p.facing = Math.atan2(dirX, dirZ);
      }

      if (p.slideTimer > 0) {
        p.vx *= Math.pow(0.24, clampedDt);
        p.vz *= Math.pow(0.24, clampedDt);
        if (emitDust && p.dustCooldown <= 0) { result.sprintDust.push({ x: p.x, z: p.z }); p.dustCooldown = 0.06; }
        const bd = Math.hypot(state.ballX - p.x, state.ballZ - p.z);
        if (bd < 1.55 && p.kickCooldown <= 0 && state.ballY < 1.6) {
          state.ballVx = p.slideDirX * (10.5 + bigRatio * 2.5) + (nextSeededRandom(state) - 0.5) * 2;
          state.ballVz = p.slideDirZ * (10.5 + bigRatio * 2.5) + (nextSeededRandom(state) - 0.5) * 2;
          state.ballVy = 1.4; p.kickCooldown = 0.42;
          state.lastTouchPlayer = p; state.lastTouchTeam = pTeam;
          p.jurusMeter = Math.min(100, p.jurusMeter + 12);
          result.kicked = true; result.kickX = state.ballX; result.kickY = 0.35; result.kickZ = state.ballZ;
          result.kickDirX = p.slideDirX; result.kickDirZ = p.slideDirZ;
          pushXp(p, { text: '+6 XP Rebut Bola!', accent: 'emerald' });
          const tackledOpp = state.players.find((m) => m.team === pOppTeam && Math.hypot(m.x - p.x, m.z - p.z) < 2.2);
          if (tackledOpp) { tackledOpp.kickCooldown = 0.85; result.shout = queueCoreShout(state, tackledOpp, 'ouch', undefined, true); }
        }
      } else if (!pHasBall && isHolding) {
        const dx = state.ballX - p.x;
        const dz = state.ballZ - p.z;
        const dist = Math.max(0.01, Math.hypot(dx, dz));
        const pressSpd = wantSprint ? pressSprintSpeed : jogSpeed;
        p.vx += ((dx / dist) * Math.min(pressSpd, dist * 4.5) - p.vx) * Math.min(1, clampedDt * 9);
        p.vz += ((dz / dist) * Math.min(pressSpd, dist * 4.5) - p.vz) * Math.min(1, clampedDt * 9);
      } else {
        const rawBaseSpd = isHolding && pHasBall ? holdSpeed : wantSprint ? sprintSpeed : jogSpeed;
        let dribbleFactor = 1.0;
        if (!isHolding && p.kickCooldown <= 0 && state.ballY < 1.9) {
          const bDistDrib = Math.hypot(state.ballX - p.x, state.ballZ - p.z);
          if (bDistDrib <= 1.25) dribbleFactor = 0.88;
          else if (bDistDrib < 2.15) dribbleFactor = 0.88 + ((bDistDrib - 1.25) / 0.9) * 0.12;
        }
        const baseSpd = rawBaseSpd * dribbleFactor;
        const boost = p.feintTimer > 0 ? 1.22 : 1.0;
        p.vx += (worldInX * baseSpd * boost - p.vx) * Math.min(1, clampedDt * 11);
        p.vz += (worldInZ * baseSpd * boost - p.vz) * Math.min(1, clampedDt * 11);
      }

      p.x = Math.max(-state.halfW + 0.6, Math.min(state.halfW - 0.6, p.x + p.vx * clampedDt));
      p.z = Math.max(-state.halfD + 0.6, Math.min(state.halfD - 0.6, p.z + p.vz * clampedDt));
      const spd = Math.hypot(p.vx, p.vz);
      if (spd > 0.28 && p.slideTimer <= 0) {
        const desiredFacing = Math.atan2(p.vx, p.vz);
        p.facing = lerpAngle(p.facing, desiredFacing, clampedDt * 14);
      } else if (joyMag > 0.1 && p.slideTimer <= 0) {
        const desiredFacing = Math.atan2(worldInX, worldInZ);
        p.facing = lerpAngle(p.facing, desiredFacing, clampedDt * 10);
      }

      if (emitDust && spd > 4.8 && p.dustCooldown <= 0) {
        result.sprintDust.push({ x: p.x - (p.vx / spd) * 0.38, z: p.z - (p.vz / spd) * 0.38 });
        p.dustCooldown = 0.16;
      }

      p.animSpeed = spd; p.animCelebrating = false; p.animThrowIn = false;

      const bDist = Math.hypot(state.ballX - p.x, state.ballZ - p.z);
      if (bDist < 1.65 && state.ballY < 1.95 && p.kickCooldown <= 0 && p.slideTimer <= 0) {
        const aimX = joyMag > 0.15 ? worldInX : Math.sin(p.facing);
        const aimZ = joyMag > 0.15 ? worldInZ : Math.cos(p.facing);

        if (pAct.shoot) {
          const isJurus = p.jurusMeter >= 100;
          const pwr = isJurus ? 1.0 : pAct.shootPower;
          const oppGoalX = pTeam === 'A' ? state.halfW : -state.halfW;
          const targetZ = Math.max(-state.goalHalfW * 1.15, Math.min(state.goalHalfW * 1.15, p.z * 0.25 + aimZ * state.goalHalfW * 1.28));
          const sDx = oppGoalX - p.x;
          const sDz = targetZ - p.z;
          const sLen = Math.max(0.1, Math.hypot(sDx, sDz));
          const shotSpeed = isJurus ? jurusSpeed : shotBase + pwr * shotBonus;

          state.ballVx = (sDx / sLen) * shotSpeed;
          state.ballVz = (sDz / sLen) * shotSpeed;
          state.ballVy = isJurus ? 3.8 + bigRatio * 0.8 : 1.5 + pwr * (3.1 + bigRatio * 0.85);
          state.ballSpinCurve = (isJurus || pwr > 0.55) ? (aimZ >= 0 ? -1 : 1) * (isJurus ? 9.0 : 4.8) : 0;

          const isPower = isJurus || pwr > 0.52;
          result.kicked = true; result.isPowerShot = isPower;
          result.kickX = state.ballX; result.kickY = Math.max(0.32, state.ballY); result.kickZ = state.ballZ;
          result.kickDirX = sDx / sLen; result.kickDirZ = sDz / sLen;
          result.triggerHitStop = isJurus ? 0.085 : isPower ? 0.048 : 0;

          p.kickCooldown = 0.45; p.kickAnimTimer = isPower ? 0.42 : 0.28; p.kickPowerFlag = isPower;
          p.facing = Math.atan2(result.kickDirX, result.kickDirZ); 
          state.lastTouchPlayer = p; state.lastTouchTeam = pTeam; p.manualGocekCount = 0;

          if (isJurus) {
            p.jurusMeter = 0;
            pushXp(p, { text: '+15 XP TENDANGAN JURUS!', accent: 'rose' });
            result.shout = queueCoreShout(state, p, 'power_shot', 'Rasakan Tendangan Jurus!', true);
          } else {
            p.jurusMeter = Math.min(100, p.jurusMeter + 11);
            pushXp(p, { text: '+8 XP Tendangan', accent: 'amber' });
            if (isPower) result.shout = queueCoreShout(state, p, 'power_shot');
          }
        } else if (pAct.pass || pAct.through) {
          const isThrough = pAct.through;
          const isLob = pAct.passIsLob;
          const mate = findBestPassTarget(state, p, aimX, aimZ, isThrough, bigRatio);
          let dirX = aimX; let dirZ = aimZ;
          let passDist = 18;
          let passSpeed = isThrough ? 16.2 + bigRatio * 7.2 : isLob ? 14.5 + bigRatio * 7.5 : 13.8 + bigRatio * 5.2;

          if (mate) {
            const leadBase = Math.min(6.5, Math.max(3.2, state.halfW * 0.11));
            const leadX = isThrough ? mate.x + pAtkSign * leadBase + mate.vx * 0.45 : mate.x + mate.vx * 0.2;
            const leadZ = isThrough ? mate.z + mate.vz * 0.35 : mate.z + mate.vz * 0.2;
            const pdx = leadX - p.x; const pdz = leadZ - p.z;
            const plen = Math.max(0.1, Math.hypot(pdx, pdz));
            passDist = plen;
            dirX = pdx / plen; dirZ = pdz / plen;
            passSpeed = Math.min(passMax, Math.max(passMin, passBase + plen * passPerM));
          } else {
            const alen = Math.max(0.1, Math.hypot(dirX, dirZ));
            dirX /= alen; dirZ /= alen;
          }

          state.ballVx = dirX * passSpeed; state.ballVz = dirZ * passSpeed;
          state.ballVy = isLob
            ? Math.min(lobMaxVy, lobBaseVy + passDist * lobPerM)
            : isThrough ? 1.8 + bigRatio * 0.6 : 0.9 + bigRatio * 0.3;
          state.ballSpinCurve = 0;

          result.kicked = true; result.isPowerShot = false;
          result.kickX = state.ballX; result.kickY = 0.32; result.kickZ = state.ballZ;
          result.kickDirX = dirX; result.kickDirZ = dirZ;

          p.kickCooldown = 0.38; p.kickAnimTimer = 0.26; p.kickPowerFlag = false;
          p.facing = Math.atan2(dirX, dirZ); 
          state.lastTouchPlayer = p; state.lastTouchTeam = pTeam; p.manualGocekCount = 0;
          p.jurusMeter = Math.min(100, p.jurusMeter + (isThrough ? 9 : 7));
          pushXp(p, {
            text: isThrough ? '+4 XP Terobos' : isLob ? '+4 XP Umpan Lambung' : '+3 XP Operan',
            accent: 'sky',
          });
          if (mate && nextSeededRandom(state) < 0.55) result.shout = queueCoreShout(state, mate, 'pass');
        } else {
          const holdTight = isHolding ? 0.62 : state.isFirstPerson ? 1.18 : 0.82;
          const frontX = p.x + Math.sin(p.facing) * holdTight;
          const frontZ = p.z + Math.cos(p.facing) * holdTight;
          // Dribble velocity-matched + redaman halus (tanpa mantul karet)
          const k = isHolding ? 14 : 10;
          const desiredVx = p.vx + (frontX - state.ballX) * k;
          const desiredVz = p.vz + (frontZ - state.ballZ) * k;
          const blend = Math.min(1, clampedDt * (isHolding ? 18 : 13));
          state.ballVx += (desiredVx - state.ballVx) * blend;
          state.ballVz += (desiredVz - state.ballVz) * blend;
          const maxDribbleSpd = spd + (isHolding ? 0.9 : 1.35);
          const currBallSpd = Math.hypot(state.ballVx, state.ballVz);
          if (currBallSpd > maxDribbleSpd) {
            state.ballVx = (state.ballVx / currBallSpd) * maxDribbleSpd;
            state.ballVz = (state.ballVz / currBallSpd) * maxDribbleSpd;
          }
          if (state.lastTouchTeam === pOppTeam) {
            p.jurusMeter = Math.min(100, p.jurusMeter + 10);
            pushXp(p, { text: '+6 XP Rebut Bola', accent: 'emerald' });
          }
          state.lastTouchPlayer = p; state.lastTouchTeam = pTeam; state.consecutiveTouchPlayer = p;
        }
      }
      continue;
    
      if (p === state.controlledPlayer) {
        state.jurusMeter = p.jurusMeter;
        state.manualGocekCount = p.manualGocekCount;
      }
    }

    // --- PERGERAKAN AI ---
    let targetX = p.homeX; let targetZ = p.homeZ; let maxSpeed = 4.4 + bigRatio * 1.0;
    if (p.role === 'kiper') {
      targetX = p.homeX;
      targetZ = Math.max(-state.goalHalfW * 0.88, Math.min(state.goalHalfW * 0.88, state.ballZ * 0.65));
      maxSpeed = 4.8 + bigRatio * 0.9;
    } else if (p === closestA && !aHasManualBall) {
      targetX = state.ballX; targetZ = state.ballZ; maxSpeed = 5.6 + bigRatio * 0.9;
    } else if (p === closestB && !bHasManualBall) {
      targetX = state.ballX; targetZ = state.ballZ; maxSpeed = useManual ? 5.2 + bigRatio * 1.0 : 5.8 + bigRatio * 0.9;
    } else if (p.team === 'A' && aHasManualBall) {
      const pushForward = teamHasBall ? state.halfW * 0.22 : -state.halfW * 0.08;
      targetX = Math.max(-state.halfW + 3, Math.min(state.halfW - 4, p.homeX * 0.72 + state.ballX * 0.42 + pushForward));
      targetZ = Math.max(-state.halfD + 2.5, Math.min(state.halfD - 2.5, p.homeZ * 0.8 + state.ballZ * 0.28));
      maxSpeed = 4.8 + bigRatio * 0.95;
    } else {
      targetX = Math.max(-state.halfW + 2.5, Math.min(state.halfW - 2.5, p.homeX * 0.78 + state.ballX * 0.36));
      targetZ = Math.max(-state.halfD + 2.5, Math.min(state.halfD - 2.5, p.homeZ * 0.82 + state.ballZ * 0.26));
    }

    const dx = targetX - p.x; const dz = targetZ - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.2) {
      p.vx += ((dx / dist) * Math.min(maxSpeed, dist * 3.6) - p.vx) * Math.min(1, clampedDt * 6.8);
      p.vz += ((dz / dist) * Math.min(maxSpeed, dist * 3.6) - p.vz) * Math.min(1, clampedDt * 6.8);
    } else { p.vx *= 0.82; p.vz *= 0.82; }

    p.x = Math.max(-state.halfW + 0.6, Math.min(state.halfW - 0.6, p.x + p.vx * clampedDt));
    p.z = Math.max(-state.halfD + 0.6, Math.min(state.halfD - 0.6, p.z + p.vz * clampedDt));
    const speed = Math.hypot(p.vx, p.vz);
    if (speed > 0.45) { p.facing = Math.atan2(p.vx, p.vz); p.facing =  p.facing; }
    else { p.facing = Math.atan2(state.ballX - p.x, state.ballZ - p.z); }

    if (emitDust && speed > 4.4 && p.dustCooldown <= 0) {
      result.sprintDust.push({ x: p.x - (p.vx / speed) * 0.38, z: p.z - (p.vz / speed) * 0.38 });
      p.dustCooldown = 0.2 + nextSeededRandom(state) * 0.14;
    }

    p.animSpeed = speed; p.animCelebrating = false; p.animThrowIn = false;

    if (p.team !== 'REF' && p.kickCooldown <= 0 && state.ballY < 2.1) {
      const bd = Math.hypot(state.ballX - p.x, state.ballZ - p.z);
      const reach = p.role === 'kiper' ? 1.48 : 1.08;
      const shielded = (p.team === 'B' && aHoldingBall) || (p.team === 'A' && bHoldingBall) && nextSeededRandom(state) < 0.72;

      if (bd < reach && !shielded) {
        const oppGoalX = p.team === 'A' ? state.halfW : -state.halfW;
        const distToGoal = Math.hypot(oppGoalX - p.x, p.z);
        const dirGoalX = (oppGoalX - p.x) / Math.max(0.1, distToGoal);

        if (state.consecutiveTouchPlayer === p) state.consecutiveTouchCount += 1;
        else { state.consecutiveTouchPlayer = p; state.consecutiveTouchCount = 1; state.dribbleHoldTime = 0; }

        let isPowerShot = false;
        let shoutCandidate: { speaker: CorePlayerState; cat: ShoutCategory } | null = null;

        if (p.team === 'A' && ctrl && p !== ctrl && state.requestPassTimer > 0) {
          const pdx = ctrl.x + ctrl.vx * 0.25 - p.x;
          const pdz = ctrl.z + ctrl.vz * 0.25 - p.z;
          const plen = Math.max(0.1, Math.hypot(pdx, pdz));
          const passPow = Math.min(passMax, Math.max(passMin, passBase + plen * passPerM));
          state.ballVx = (pdx / plen) * passPow;
          state.ballVz = (pdz / plen) * passPow;
          state.ballVy = plen > 24 ? Math.min(lobMaxVy, lobBaseVy + plen * 0.08) : 1.3 + bigRatio * 0.4;
          state.ballSpinCurve = 0;
          state.requestPassTimer = 0;
        } else if (p.role === 'kiper') {
          const incomingSpd = Math.hypot(state.ballVx, state.ballVz);
          // Kiper menepis bola kencang ke sisi luar agar bisa memicu tendangan sudut alami
          if (incomingSpd > 24 && nextSeededRandom(state) < 0.26) {
            state.ballVx = -dirGoalX * (8.5 + nextSeededRandom(state) * 4);
            state.ballVz = (nextSeededRandom(state) > 0.5 ? 1 : -1) * (13 + nextSeededRandom(state) * 5);
            state.ballVy = 2.6 + nextSeededRandom(state) * 2.2;
            state.ballSpinCurve = 0;
          } else {
            state.ballVx = dirGoalX * (18.5 + bigRatio * 7.5 + nextSeededRandom(state) * (5.0 + bigRatio * 2.5));
            state.ballVy = 5.4 + bigRatio * 2.2 + nextSeededRandom(state) * 2.6;
            state.ballVz = (nextSeededRandom(state) - 0.5) * (9.5 + bigRatio * 4.0);
            state.ballSpinCurve = (nextSeededRandom(state) - 0.5) * 2.2;
          }
          isPowerShot = true;
        } else if (distToGoal < shootRange && nextSeededRandom(state) < 0.54) {
          // Sedikit sebaran agar tembakan bisa gol, kena tiang, atau melenceng (tendangan gawang)
          const aimZ = (nextSeededRandom(state) - 0.5) * (state.goalHalfW * 2.25);
          const aimLen = Math.hypot(oppGoalX - p.x, aimZ - p.z);
          const power = 20.5 + bigRatio * 7.0 + nextSeededRandom(state) * (6.0 + bigRatio * 2.5);
          state.ballVx = ((oppGoalX - p.x) / aimLen) * power;
          state.ballVz = ((aimZ - p.z) / aimLen) * power;
          state.ballVy = 1.8 + nextSeededRandom(state) * (2.6 + bigRatio * 1.1);
          state.ballSpinCurve = (nextSeededRandom(state) > 0.5 ? 1 : -1) * (3.6 + nextSeededRandom(state) * 4.0);
          isPowerShot = true;
          shoutCandidate = { speaker: p, cat: 'power_shot' };
        } else if (nextSeededRandom(state) < 0.4) {
          const targetTeammate = findBestPassTarget(
            state, p, dirGoalX, 0, true, bigRatio, Math.max(18, state.halfW * 0.7),
          );
          if (targetTeammate) {
            const passDx = targetTeammate.x - p.x; const passDz = targetTeammate.z - p.z;
            const passLen = Math.max(0.1, Math.hypot(passDx, passDz));
            const passPow = Math.min(passMax, Math.max(passMin, passBase + passLen * passPerM));
            state.ballVx = (passDx / passLen) * passPow;
            state.ballVz = (passDz / passLen) * passPow;
            state.ballVy = passLen > 24 ? Math.min(lobMaxVy, lobBaseVy + passLen * 0.08) : 1.2 + nextSeededRandom(state) * 1.4;
            state.ballSpinCurve = 0;
            shoutCandidate = { speaker: targetTeammate, cat: 'pass' };
          } else {
            state.ballVx = dirGoalX * (13.5 + bigRatio * 4.5);
            state.ballVz = (nextSeededRandom(state) - 0.5) * 6.5 - Math.sign(p.z) * (Math.abs(p.z) > state.halfD - 4 ? 3.5 : 0);
            state.ballVy = 1.2; state.ballSpinCurve = 0;
          }
        } else {
          // Dribble AI dijaga agak masuk bila sudah terlalu mepet garis samping
          const pullIn = Math.abs(p.z) > state.halfD - 3.5 ? -Math.sign(p.z) * 2.2 : 0;
          state.ballVx = dirGoalX * (7.0 + bigRatio * 2.0) + (nextSeededRandom(state) - 0.5) * 1.6;
          state.ballVz = (nextSeededRandom(state) - 0.5) * 4.0 + pullIn - p.z * 0.06;
          state.ballVy = 0.4; state.ballSpinCurve = 0;
        }

        const shotLen = Math.max(0.01, Math.hypot(state.ballVx, state.ballVz));
        result.kicked = true; result.isPowerShot = isPowerShot;
        result.kickX = state.ballX; result.kickY = Math.max(0.32, state.ballY); result.kickZ = state.ballZ;
        result.kickDirX = state.ballVx / shotLen; result.kickDirZ = state.ballVz / shotLen;
        result.triggerHitStop = isPowerShot ? 0.048 : 0;

        p.kickCooldown = isPowerShot ? 0.55 : 0.46; p.kickAnimTimer = isPowerShot ? 0.42 : 0.28;
        p.kickPowerFlag = isPowerShot; p.facing = Math.atan2(result.kickDirX, result.kickDirZ);

        const bumpedOpp = state.players.find((m) => m.team !== 'REF' && m.team !== p.team && Math.hypot(m.x - p.x, m.z - p.z) < 1.25);
        if (bumpedOpp && !result.shout && nextSeededRandom(state) < 0.6) result.shout = queueCoreShout(state, bumpedOpp, 'ouch');
        else if (shoutCandidate && !result.shout && nextSeededRandom(state) < 0.58) result.shout = queueCoreShout(state, shoutCandidate.speaker, shoutCandidate.cat);

        state.lastTouchPlayer = p; state.lastTouchTeam = p.team === 'B' ? 'B' : 'A';
      }
    }
  }

  // Indikator pemain aktif & arah bola
  if (useManual && state.controlledPlayer) {
    state.showActiveRing = true;
    const c = state.controlledPlayer;
    state.showBallPointer = Math.hypot(state.ballX - c.x, state.ballZ - c.z) > 3.2;
  } else {
    state.showActiveRing = false;
    state.showBallPointer = false;
  }

  // ===== INTEGRASI FISIKA BOLA + DETEKSI TIANG/MISTAR, GOL, DAN OUT =====
  const prevX = state.ballX;
  const prevY = state.ballY;
  const prevZ = state.ballZ;

  if (state.ballY > ballRadius + 0.08 && Math.abs(state.ballSpinCurve) > 0.05) {
    const hSpd = Math.hypot(state.ballVx, state.ballVz);
    if (hSpd > 6) {
      state.ballVx += (-state.ballVz / hSpd) * state.ballSpinCurve * clampedDt;
      state.ballVz += (state.ballVx / hSpd) * state.ballSpinCurve * clampedDt;
    }
    state.ballSpinCurve *= Math.pow(0.45, clampedDt);
  }

  state.ballVy -= gravity * clampedDt;
  state.ballX += state.ballVx * clampedDt;
  state.ballY += state.ballVy * clampedDt;
  state.ballZ += state.ballVz * clampedDt;

  if (state.ballY <= ballRadius) {
    state.ballY = ballRadius;
    state.ballVy = Math.abs(state.ballVy) > 1.2 ? -state.ballVy * 0.54 : 0;
    state.ballVx *= Math.pow(groundKeep, clampedDt);
    state.ballVz *= Math.pow(groundKeep, clampedDt);
    state.ballSpinCurve *= 0.45;
  } else {
    state.ballVx *= Math.pow(airKeep, clampedDt);
    state.ballVz *= Math.pow(airKeep, clampedDt);
  }

  // Cek pantulan fisik tiang vertikal & mistar gawang
  const postRadius = 0.09;
  const hitDist = ballRadius + postRadius;
  let goalTriggered = false;

  for (const s of [-1, 1] as const) {
    const gx = s * state.halfW;
    if (Math.abs(state.ballX - gx) > hitDist + 0.35) continue;

    // 2 tiang vertikal
    if (state.ballY <= state.goalHeight + hitDist) {
      for (const pz of [-state.goalHalfW, state.goalHalfW]) {
        const dxp = state.ballX - gx;
        const dzp = state.ballZ - pz;
        const d = Math.hypot(dxp, dzp);
        if (d > 0.0001 && d < hitDist) {
          const nx = dxp / d;
          const nz = dzp / d;
          state.ballX = gx + nx * hitDist;
          state.ballZ = pz + nz * hitDist;
          const vn = state.ballVx * nx + state.ballVz * nz;
          if (vn < 0) {
            state.ballVx = (state.ballVx - 2 * vn * nx) * 0.78;
            state.ballVz = (state.ballVz - 2 * vn * nz) * 0.78;
            if (Math.hypot(state.ballVx, state.ballVz) > 4) {
              result.hitPost = true;
              if (state.lastTouchPlayer) {
                result.shout = queueCoreShout(state, state.lastTouchPlayer, 'post', 'Aduh, kena tiang!', true);
              }
            }
          }
        }
      }
    }

    // Mistar horizontal
    if (Math.abs(state.ballZ) <= state.goalHalfW + hitDist) {
      const dxp = state.ballX - gx;
      const dyp = state.ballY - state.goalHeight;
      const d = Math.hypot(dxp, dyp);
      if (d > 0.0001 && d < hitDist) {
        const nx = dxp / d;
        const ny = dyp / d;
        state.ballX = gx + nx * hitDist;
        state.ballY = state.goalHeight + ny * hitDist;
        const vn = state.ballVx * nx + state.ballVy * ny;
        if (vn < 0) {
          state.ballVx = (state.ballVx - 2 * vn * nx) * 0.78;
          state.ballVy = (state.ballVy - 2 * vn * ny) * 0.78;
          if (Math.hypot(state.ballVx, state.ballVy) > 4) {
            result.hitPost = true;
            if (state.lastTouchPlayer) {
              result.shout = queueCoreShout(state, state.lastTouchPlayer, 'post', 'Kena mistar!', true);
            }
          }
        }
      }
    }
  }

  // Cek apakah bola melewati garis gawang (di DALAM mulut gawang -> GOOOOL!)
  for (const s of [-1, 1] as const) {
    const gx = s * state.halfW;
    if (state.ballX * s > state.halfW + ballRadius * 0.1) {
      const denom = state.ballX - prevX;
      const t = Math.abs(denom) > 0.0001 ? Math.max(0, Math.min(1, (gx - prevX) / denom)) : 1;
      const crossZ = prevZ + (state.ballZ - prevZ) * t;
      const crossY = prevY + (state.ballY - prevY) * t;
      const inMouthZ = Math.abs(crossZ) < state.goalHalfW - ballRadius * 0.25;
      const inMouthY = crossY < state.goalHeight - ballRadius * 0.18;

      if (inMouthZ && inMouthY) {
        goalTriggered = true;
        const scoringTeam: 'A' | 'B' = s === 1 ? 'A' : 'B';
        if (scoringTeam === 'A') {
          state.simScoreA += 1;
          state.jurusMeter = Math.min(100, state.jurusMeter + 22);
          result.xpPopups.push({ text: '+20 XP GOOOOL!', accent: 'rose' });
        } else {
          state.simScoreB += 1;
        }

        state.goalSide = s;
        state.celebrationTimer = 3.2;
        state.celebrationTeam = scoringTeam;
        // Biarkan bola masuk sedikit ke jaring agar riak jaring tampak natural
        state.ballVx *= 0.58;
        state.ballVz *= 0.58;
        state.ballSpinCurve = 0;

        const isOwnGoal = Boolean(state.lastTouchPlayer && state.lastTouchPlayer.team !== scoringTeam);
        const scorer =
          !isOwnGoal && state.lastTouchPlayer
            ? state.lastTouchPlayer
            : state.players.find((p) => p.team === scoringTeam && p.role !== 'kiper') ??
              state.players.find((p) => p.team === scoringTeam) ??
              null;
        const shoutSpeaker = isOwnGoal && state.lastTouchPlayer ? state.lastTouchPlayer : scorer;
        if (shoutSpeaker) {
          result.shout = queueCoreShout(
            state,
            shoutSpeaker,
            isOwnGoal ? 'ouch' : 'goal',
            isOwnGoal ? 'Yah, gol bunuh diri!' : undefined,
            true,
          );
        }

        const displayScorerName = isOwnGoal && state.lastTouchPlayer
          ? `${state.lastTouchPlayer.name} (BD)`
          : scorer?.name ?? `Tim ${scoringTeam}`;

        result.goal = {
          scoringTeam,
          scorerName: displayScorerName,
          scorerJersey: isOwnGoal && state.lastTouchPlayer
            ? state.lastTouchPlayer.jerseyNumber
            : scorer?.jerseyNumber ?? 9,
          isOwnGoal,
        };
        result.whistle = true;
        break;
      }
    }
  }

  // Cek OUT (hanya bila bukan gol dan bukan masa jeda setelah kick-off/restart)
  if (!goalTriggered && state.restartGraceTimer <= 0) {
    const outEndLine = Math.abs(state.ballX) > state.halfW + ballRadius * 0.5;
    const outSideLine = Math.abs(state.ballZ) > state.halfD + ballRadius * 0.5;

    if (outEndLine) {
      // Pastikan bukan bola yang masih sedang meluncur pelan tepat di dalam mulut gawang
      const inMouthZNow = Math.abs(state.ballZ) < state.goalHalfW - ballRadius * 0.25;
      const inMouthYNow = state.ballY < state.goalHeight - ballRadius * 0.18;
      if (!(inMouthZNow && inMouthYNow)) {
        const sideX = Math.sign(state.ballX);
        const defendingTeam: 'A' | 'B' = sideX === 1 ? 'B' : 'A';
        const attackingTeam: 'A' | 'B' = sideX === 1 ? 'A' : 'B';

        if (state.lastTouchTeam === defendingTeam) {
          // Tendangan Sudut (Corner Kick)
          const cornerZSign = state.ballZ >= 0 ? 1 : -1;
          triggerOutRestart(
            state,
            'corner',
            attackingTeam,
            sideX * (state.halfW - 0.15),
            cornerZSign * (state.halfD - 0.15),
            result,
          );
        } else {
          // Tendangan Gawang (Goal Kick)
          const gkZSign = state.ballZ >= 0 ? 1 : -1;
          triggerOutRestart(
            state,
            'goal-kick',
            defendingTeam,
            sideX * (state.halfW - (state.kind === 'football' ? 5.4 : 4.0)),
            gkZSign * (state.kind === 'football' ? 4.2 : 2.5),
            result,
          );
        }
      }
    } else if (outSideLine) {
      // Lemparan ke Dalam (Throw-in)
      const throwTeam: 'A' | 'B' = state.lastTouchTeam === 'A' ? 'B' : 'A';
      const clampedSpotX = Math.max(-state.halfW + 1.4, Math.min(state.halfW - 1.4, state.ballX));
      const spotZ = Math.sign(state.ballZ) * (state.halfD + 0.12);
      triggerOutRestart(state, 'throw-in', throwTeam, clampedSpotX, spotZ, result);
    }
  }

  state.ballRotZ -= state.ballVx * clampedDt * 1.45;
  state.ballRotX += state.ballVz * clampedDt * 1.45;
  result.ballSpeed = Math.hypot(state.ballVx, state.ballVy, state.ballVz);
  state.lastCtrlHasBall = ctrlHasBall; state.lastTeamHasBall = teamHasBall;
  result.hud = buildHudSnapshot(state, manualInput, ctrlHasBall, teamHasBall);
  if (state.pendingShouts.length > 0) { result.shoutRequests.push(...state.pendingShouts.splice(0)); }
  if (state.pendingShouts.length > 0) { result.shoutRequests.push(...state.pendingShouts.splice(0)); }
  return result;
}

function hasCanFeint(p: CorePlayerState) {
  return p.feintCooldown <= 0 && p.slideTimer <= 0 && p.stamina >= 12;
}