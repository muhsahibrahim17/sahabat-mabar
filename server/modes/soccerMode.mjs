import {
  FIXED_STEP_SEC,
  createMatchCore,
  stepMatchCoreFixed,
  buildMatchSnapshot,
} from '../../src/shared/matchCore/index.ts';

const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : v);
const r3 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : v);

const THREE_DEC_PLAYER = new Set(['f']);
const THREE_DEC_BALL = new Set(['rotX', 'rotZ']);
const INT_TOP_KEYS = new Set(['tick', 'scoreA', 'scoreB']);

function clampNum(v, min, max, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function roundObj(obj, threeDecKeys, intKeys) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'number' && Number.isFinite(v) && !Number.isInteger(v)) {
      if (intKeys && intKeys.has(k)) out[k] = Math.round(v);
      else out[k] = threeDecKeys && threeDecKeys.has(k) ? r3(v) : r2(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function compactSnapshot(snap) {
  const base = roundObj(snap, null, INT_TOP_KEYS);
  if (snap.ball) base.ball = roundObj(snap.ball, THREE_DEC_BALL, null);
  if (snap.restart) base.restart = roundObj(snap.restart, null, null);
  if (Array.isArray(snap.players)) {
    base.players = snap.players.map((p) => roundObj(p, THREE_DEC_PLAYER, null));
  }
  return base;
}

function createEmptyInput() {
  return {
    enabled: true,
    moveX: 0,
    moveZ: 0,
    camFwdX: 0,
    camFwdZ: -1,
    sprint: false,
    hold: false,
    shootCharging: false,
    shootChargePower: 0,
    passCharging: false,
    passChargePower: 0,
    passTriggered: false,
    passIsLob: false,
    throughTriggered: false,
    shootTriggered: false,
    shootPowerSnapshot: 0.5,
    tackleTriggered: false,
    requestPassTriggered: false,
    feintTriggered: false,
  };
}

function sanitizeAndMergeInput(target, incoming) {
  if (!incoming || typeof incoming !== 'object') return;
  let mx = clampNum(incoming.moveX, -1, 1, 0);
  let mz = clampNum(incoming.moveZ, -1, 1, 0);
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  target.enabled = Boolean(incoming.enabled ?? true);
  target.moveX = mx;
  target.moveZ = mz;
  target.camFwdX = clampNum(incoming.camFwdX, -1, 1, 0);
  target.camFwdZ = clampNum(incoming.camFwdZ, -1, 1, -1);
  target.sprint = Boolean(incoming.sprint);
  target.hold = Boolean(incoming.hold);
  target.shootCharging = Boolean(incoming.shootCharging);
  target.shootChargePower = clampNum(incoming.shootChargePower, 0, 1, 0);
  target.passCharging = Boolean(incoming.passCharging);
  target.passChargePower = clampNum(incoming.passChargePower, 0, 1, 0);
  // One-shot trigger di-OR agar klik tidak hilang antar tick fisika
  if (incoming.passTriggered) target.passTriggered = true;
  if (incoming.passIsLob) target.passIsLob = true;
  if (incoming.throughTriggered) target.throughTriggered = true;
  if (incoming.shootTriggered) {
    target.shootTriggered = true;
    target.shootPowerSnapshot = clampNum(incoming.shootPowerSnapshot, 0, 1, 0.5);
  }
  if (incoming.tackleTriggered) target.tackleTriggered = true;
  if (incoming.requestPassTriggered) target.requestPassTriggered = true;
  if (incoming.feintTriggered) target.feintTriggered = true;
}

export function createSoccerMode(joinMsg, opts = {}) {
  const snapshotEveryTicks = Math.max(
    1,
    Math.min(12, Math.floor(clampNum(opts.snapshotEveryTicks, 1, 12, 3))),
  );

  // Batasi jumlah approvedTickets agar payload join tidak membebani memori
  const rawTickets = Array.isArray(joinMsg.approvedTickets) ? joinMsg.approvedTickets.slice(0, 32) : [];
  const halfW = clampNum(joinMsg.halfW, 10, 80, 52.5);
  const halfD = clampNum(joinMsg.halfD, 8, 55, 34);
  const goalHalfW = clampNum(joinMsg.goalHalfW, 1.5, 8, 3.66);
  const goalHeight = clampNum(joinMsg.goalHeight, 1.5, 5, 2.44);
  const kind = joinMsg.kind === 'futsal' ? 'futsal' : 'football';
  const surfaceTheme = joinMsg.surfaceTheme === 'tanah-merah' ? 'tanah-merah' : 'rumput';
  const maxSlots = Math.floor(clampNum(joinMsg.maxSlots, 2, 14, 12));
  const seed = Math.floor(Math.random() * 2147483000) + 1;

  const core = createMatchCore({
    maxSlots,
    approvedTickets: rawTickets,
    myTicketCode: null,
    halfW,
    halfD,
    goalHalfW,
    goalHeight,
    kind,
    surfaceTheme,
    seed,
  });

  for (const p of core.players) {
    p.isBot = true;
    p.isMe = false;
  }

  const inputs = new Map(); // playerIndex -> ManualControlInput
  const scorers = []; // authoritative GoalScorerRecord[]

  function recordGoalScorer(goal) {
    if (!goal) return;
    const existing = scorers.find(
      (s) =>
        s.team === goal.scoringTeam &&
        s.name === goal.scorerName &&
        s.jerseyNumber === goal.scorerJersey,
    );
    if (existing) {
      existing.goals += 1;
      if (goal.isOwnGoal) existing.ownGoals = (existing.ownGoals ?? 0) + 1;
    } else {
      scorers.push({
        team: goal.scoringTeam,
        name: goal.scorerName,
        jerseyNumber: goal.scorerJersey,
        goals: 1,
        ...(goal.isOwnGoal ? { ownGoals: 1 } : {}),
      });
    }
  }

  return {
    modeId: kind,
    surfaceTheme,
    stepSec: FIXED_STEP_SEC,
    snapshotEveryTicks,
    totalSlots: core.players.length,

    getTick: () => core.tick,
    isEnded: () => Boolean(core.matchEnded),
    getScorers: () => scorers.map((s) => ({ ...s })),

    getSummary() {
      return {
        mode: kind,
        tick: core.tick,
        scoreA: core.simScoreA,
        scoreB: core.simScoreB,
        scorersCount: scorers.length,
        matchTimeSec: Number(core.matchTimeSec.toFixed(1)),
      };
    },

    buildPlayersMeta() {
      return core.players.map((p) => ({
        index: p.index,
        slotIndex: p.slotIndex,
        team: p.team,
        role: p.role,
        name: p.name,
        jerseyNumber: p.jerseyNumber,
        isBot: p.isBot,
        ticketCode: p.ticketCode,
      }));
    },

    assignSlot(occupiedSet, ticketCode, preferredTeam, playerName) {
      const outfield = core.players.filter((p) => p.role !== 'kiper' && p.team !== 'REF');
      let slot = null;

      // 1) Reconnect ke slot tiket lama jika sedang kosong
      if (ticketCode) {
        slot = outfield.find((p) => p.ticketCode === ticketCode && !occupiedSet.has(p.index)) ?? null;
      }
      // 2) Seimbangkan tim A vs B (prioritas striker/slot tertinggi)
      if (!slot) {
        const onlineA = outfield.filter((p) => p.team === 'A' && occupiedSet.has(p.index)).length;
        const onlineB = outfield.filter((p) => p.team === 'B' && occupiedSet.has(p.index)).length;
        const pickTeam =
          onlineA < onlineB ? 'A' : onlineB < onlineA ? 'B' : preferredTeam === 'B' ? 'B' : 'A';
        const candidatesPref = outfield
          .filter((p) => p.team === pickTeam && !occupiedSet.has(p.index))
          .sort((a, b) => b.slotIndex - a.slotIndex);
        slot = candidatesPref[0] ?? null;
      }
      // 3) Fallback ke slot outfield mana pun yang masih kosong
      if (!slot) {
        const candidatesAny = outfield
          .filter((p) => !occupiedSet.has(p.index))
          .sort((a, b) => b.slotIndex - a.slotIndex);
        slot = candidatesAny[0] ?? null;
      }
      if (!slot) return null;

      slot.isBot = false;
      if (ticketCode && !slot.ticketCode) slot.ticketCode = ticketCode;
      if (playerName && typeof playerName === 'string' && !playerName.startsWith('GK')) {
        slot.name = playerName.slice(0, 18);
      }
      inputs.set(slot.index, createEmptyInput());
      return {
        playerIndex: slot.index,
        team: slot.team,
        slotIndex: slot.slotIndex,
        jerseyNumber: slot.jerseyNumber,
      };
    },

    onDisconnect(playerIndex) {
      inputs.delete(playerIndex);
      const pl = core.players[playerIndex];
      if (pl) pl.isBot = true; // Auto-bot fallback
    },

    handleInput(playerIndex, incoming) {
      const inp = inputs.get(playerIndex);
      if (inp) sanitizeAndMergeInput(inp, incoming);
    },

    step(isLive) {
      if (core.matchEnded) return { events: null, shouldSnapshot: false, justEnded: false };
      const wasEnded = core.matchEnded;
      const multiInputs = {};
      for (const [pIdx, inp] of inputs.entries()) {
        multiInputs[pIdx] = inp;
      }

      const res = stepMatchCoreFixed(core, FIXED_STEP_SEC, isLive, undefined, multiInputs);
      core.tick = (core.tick || 0) + 1;
      core.simTimeSec = (core.simTimeSec || 0) + FIXED_STEP_SEC;
      if (isLive) {
        core.matchTimeSec = (core.matchTimeSec || 0) + FIXED_STEP_SEC;
        if (core.matchDurationSec > 0 && core.matchTimeSec >= core.matchDurationSec) {
          core.matchEnded = true;
        }
      }
      if (res.goal) recordGoalScorer(res.goal);

      const hasEvent =
        res.kicked ||
        res.hitPost ||
        res.whistle ||
        Boolean(res.goal) ||
        Boolean(res.restartEvent) ||
        res.shoutRequests.length > 0 ||
        res.sprintDust.length > 0 ||
        (res.xpPopupsByPlayer && Object.keys(res.xpPopupsByPlayer).length > 0);

      const events = hasEvent
        ? {
            type: 'events',
            kicked: res.kicked,
            isPowerShot: res.isPowerShot,
            hitPost: res.hitPost,
            kickX: r2(res.kickX),
            kickY: r2(res.kickY),
            kickZ: r2(res.kickZ),
            kickDirX: r2(res.kickDirX),
            kickDirZ: r2(res.kickDirZ),
            triggerHitStop: res.triggerHitStop,
            sprintDust: res.sprintDust.map((d) => ({ x: r2(d.x), z: r2(d.z) })),
            goal: res.goal,
            ...(res.goal ? { scorers: scorers.map((s) => ({ ...s })) } : {}),
            restartEvent: res.restartEvent ?? null,
            whistle: res.whistle,
            shout: res.shout,
            shoutRequests: res.shoutRequests,
            xpByPlayer: res.xpPopupsByPlayer ?? {},
            scoreA: core.simScoreA,
            scoreB: core.simScoreB,
            ballSpeed: r2(res.ballSpeed),
          }
        : null;

      const justEnded = !wasEnded && Boolean(core.matchEnded);
      const shouldSnapshot = core.tick % snapshotEveryTicks === 0 || justEnded;
      return { events, shouldSnapshot, justEnded };
    },

    buildSnapshotPacket(online, isLive, includeScorers = false) {
      const snap = compactSnapshot(buildMatchSnapshot(core));
      const h = [];
      for (const pIdx of inputs.keys()) {
        const pl = core.players[pIdx];
        if (!pl) continue;
        const dist = Math.hypot(core.ballX - pl.x, core.ballZ - pl.z);
        h.push({
          i: pIdx,
          j: r2(pl.jurusMeter),
          rp: r2(pl.requestPassTimer),
          hb: dist < 1.65 && core.ballY < 1.9 && pl.kickCooldown <= 0,
          thb: core.lastTouchTeam === pl.team,
        });
      }
      const pkt = {
        type: 'snapshot',
        s: snap,
        h,
        online,
        live: isLive,
      };
      if (includeScorers || core.matchEnded) {
        pkt.scorers = scorers.map((s) => ({ ...s }));
      }
      return pkt;
    },

    buildWelcomeSnapshot() {
      return compactSnapshot(buildMatchSnapshot(core));
    },
  };
}