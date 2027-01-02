import type {
  ArenaSurfaceKind,
  CoreMatchSnapshot,
  CoreParticipantInput,
  CorePlayerHudExtra,
  CorePlayerMeta,
  CoreShoutRequest,
  GoalEvent,
  ManualControlInput,
  RestartEvent,
  ShoutEvent,
  SurfaceTheme,
  TeamSide,
  XpPopupItem,
} from '../shared/matchCore/index.ts';

export interface MultiplayerScorerRecord {
  team: TeamSide;
  name: string;
  jerseyNumber: number;
  goals: number;
  ownGoals?: number;
}

export type MultiplayerStatus = 'connecting' | 'online' | 'reconnecting' | 'error';

export interface MultiplayerWelcome {
  clientId: string;
  roomCode: string;
  assignedPlayerIndex: number;
  assignedTeam: TeamSide;
  assignedSlot: number;
  jerseyNumber: number;
  playersOnline: number;
  isLive: boolean;
  playersMeta: CorePlayerMeta[];
  scorers?: MultiplayerScorerRecord[];
  snapshot: CoreMatchSnapshot;
}

export interface MultiplayerEventsPayload {
  kicked: boolean;
  isPowerShot: boolean;
  hitPost: boolean;
  kickX: number;
  kickY: number;
  kickZ: number;
  kickDirX: number;
  kickDirZ: number;
  triggerHitStop: number;
  sprintDust: Array<{ x: number; z: number }>;
  goal: GoalEvent | null;
  scorers?: MultiplayerScorerRecord[];
  restartEvent: RestartEvent | null;
  whistle: boolean;
  shout: ShoutEvent | null;
  shoutRequests: CoreShoutRequest[];
  xpPopups: Array<Omit<XpPopupItem, 'id'>>;
  scoreA: number;
  scoreB: number;
  ballSpeed: number;
}

export interface MultiplayerClientOptions {
  url: string;
  roomCode: string;
  ticketCode: string | null;
  playerName?: string;
  preferredTeam?: TeamSide;
  maxSlots: number;
  approvedTickets: CoreParticipantInput[];
  halfW: number;
  halfD: number;
  goalHalfW: number;
  goalHeight: number;
  kind: ArenaSurfaceKind;
  surfaceTheme: SurfaceTheme;
  isLive: boolean;
  onStatus: (status: MultiplayerStatus) => void;
  onWelcome: (msg: MultiplayerWelcome) => void;
  onSnapshot: (
    snap: CoreMatchSnapshot,
    hudExtra: CorePlayerHudExtra | null,
    playersOnline: number,
    isLive: boolean,
    scorers?: MultiplayerScorerRecord[],
  ) => void;
  onEvents: (evt: MultiplayerEventsPayload) => void;
  onRoster: (meta: CorePlayerMeta[], playersOnline: number) => void;
  onPing?: (pingMs: number) => void;
}

export interface MultiplayerClientHandle {
  sendInput: (input: ManualControlInput, nowMs: number) => void;
  sendSetLive: (isLive: boolean) => void;
  getMyPlayerIndex: () => number | null;
  dispose: () => void;
}

export function resolveMultiplayerUrl(): string {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('mp')?.trim();
    if (q) {
      if (q === 'auto') { const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'; return `${proto}://${window.location.hostname}:8787`; }
      if (q.startsWith('ws://') || q.startsWith('wss://')) return q;
    }
  }
  const envUrl = (import.meta.env.VITE_MULTIPLAYER_URL as string | undefined)?.trim();
  return envUrl && (envUrl.startsWith('ws://') || envUrl.startsWith('wss://')) ? envUrl : '';
}

export function createMultiplayerClient(opts: MultiplayerClientOptions): MultiplayerClientHandle {
  let ws: WebSocket | null = null;
  let closed = false;
  let retryAttempt = 0;
  let retryTimer: number | null = null;
  let pingTimer: number | null = null;
  let lastSendMs = 0;
  let lastMessageAt = Date.now();
  let seq = 0;
  let myPlayerIndex: number | null = null;
  let liveHint = opts.isLive;
  const localTicket =
    opts.ticketCode ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? `GUEST-${crypto.randomUUID().slice(0, 8)}`
      : `GUEST-${Math.floor(Math.random() * 1e8)}`);

  const clearTimers = () => {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const sendJson = (payload: unknown) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const connect = () => {
    if (closed) return;
    opts.onStatus(retryAttempt === 0 ? 'connecting' : 'reconnecting');
    try {
      ws = new WebSocket(opts.url);
    } catch {
      opts.onStatus('error');
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      lastMessageAt = Date.now();
      retryAttempt = 0;
      sendJson({
        type: 'join',
        roomCode: opts.roomCode,
        ticketCode: localTicket,
        playerName: opts.playerName,
        preferredTeam: opts.preferredTeam,
        maxSlots: opts.maxSlots,
        approvedTickets: opts.approvedTickets,
        halfW: opts.halfW,
        halfD: opts.halfD,
        goalHalfW: opts.goalHalfW,
        goalHeight: opts.goalHeight,
        kind: opts.kind,
        surfaceTheme: opts.surfaceTheme,
        isLive: liveHint,
      });

      sendJson({ type: 'ping', t: performance.now() });
      if (pingTimer !== null) window.clearInterval(pingTimer);
      pingTimer = window.setInterval(() => {
        sendJson({ type: 'ping', t: performance.now() });
      }, 4000);
    };

    ws.onmessage = (ev) => {
      lastMessageAt = Date.now();
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'welcome') {
        const w = msg as unknown as MultiplayerWelcome;
        myPlayerIndex = w.assignedPlayerIndex;
        opts.onStatus('online');
        opts.onWelcome(w);
      } else if (type === 'snapshot') {
        const snap = msg.s as CoreMatchSnapshot;
        const extras = (msg.h as CorePlayerHudExtra[] | undefined) ?? [];
        const myExtra =
          myPlayerIndex !== null ? (extras.find((e) => e.i === myPlayerIndex) ?? null) : null;
        opts.onSnapshot(
          snap,
          myExtra,
          Number(msg.online ?? 0),
          Boolean(msg.live),
          Array.isArray(msg.scorers) ? (msg.scorers as MultiplayerScorerRecord[]) : undefined,
        );
      } else if (type === 'events') {
        const xpAll = (msg.xpByPlayer as Record<string, Array<Omit<XpPopupItem, 'id'>>> | undefined) ?? {};
        const myXp = myPlayerIndex !== null ? (xpAll[String(myPlayerIndex)] ?? []) : [];
        opts.onEvents({
          kicked: Boolean(msg.kicked),
          isPowerShot: Boolean(msg.isPowerShot),
          hitPost: Boolean(msg.hitPost),
          kickX: Number(msg.kickX ?? 0),
          kickY: Number(msg.kickY ?? 0),
          kickZ: Number(msg.kickZ ?? 0),
          kickDirX: Number(msg.kickDirX ?? 1),
          kickDirZ: Number(msg.kickDirZ ?? 0),
          triggerHitStop: Number(msg.triggerHitStop ?? 0),
          sprintDust: (msg.sprintDust as Array<{ x: number; z: number }> | undefined) ?? [],
          goal: (msg.goal as GoalEvent | null) ?? null,
          scorers: Array.isArray(msg.scorers) ? (msg.scorers as MultiplayerScorerRecord[]) : undefined,
          restartEvent: (msg.restartEvent as RestartEvent | null) ?? null,
          whistle: Boolean(msg.whistle),
          shout: (msg.shout as ShoutEvent | null) ?? null,
          shoutRequests: (msg.shoutRequests as CoreShoutRequest[] | undefined) ?? [],
          xpPopups: myXp,
          scoreA: Number(msg.scoreA ?? 0),
          scoreB: Number(msg.scoreB ?? 0),
          ballSpeed: Number(msg.ballSpeed ?? 0),
        });
      } else if (type === 'roster') {
        opts.onRoster(
          (msg.playersMeta as CorePlayerMeta[] | undefined) ?? [],
          Number(msg.online ?? 0),
        );
      } else if (type === 'pong' && opts.onPing) {
        const rtt = Math.max(0, Math.round(performance.now() - Number(msg.t ?? 0)));
        opts.onPing(rtt);
      }
    };

    ws.onerror = () => {
      if (!closed) opts.onStatus('error');
    };

    ws.onclose = () => {
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
      if (!closed) scheduleReconnect();
    };
  };

  const scheduleReconnect = () => {
    if (closed || retryTimer !== null) return;
    retryAttempt += 1;
    const delay = Math.min(4000, 600 * retryAttempt);
    opts.onStatus('reconnecting');
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      connect();
    }, delay);
  };

  const handleResume = () => {
    if (closed) return;
    if (!ws || ws.readyState === WebSocket.CLOSED) {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      retryAttempt = 0;
      connect();
      return;
    }
    if (ws.readyState === WebSocket.OPEN) {
      if (Date.now() - lastMessageAt > 15000) {
        try {
          ws.close();
        } catch {
          connect();
        }
      } else {
        sendJson({ type: 'ping', t: performance.now() });
      }
    }
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') handleResume();
  };

  window.addEventListener('online', handleResume);
  window.addEventListener('pageshow', handleResume);
  document.addEventListener('visibilitychange', handleVisibility);

  connect();

  return {
    sendInput(input: ManualControlInput, nowMs: number) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const hasOneShot =
        input.passTriggered ||
        input.throughTriggered ||
        input.shootTriggered ||
        input.tackleTriggered ||
        input.requestPassTriggered ||
        input.feintTriggered;
      // Lewati update gerak kontinu jika antrean kirim WS sedang menumpuk (anti-bufferbloat)
      if (!hasOneShot && ws.bufferedAmount > 4096) return;
      // Kirim kontinu ~25 Hz (40ms), tapi one-shot trigger langsung dikirim seketika!
      if (!hasOneShot && nowMs - lastSendMs < 40) return;
      lastSendMs = nowMs;
      seq += 1;

      const payload: ManualControlInput = {
        enabled: input.enabled,
        moveX: input.moveX,
        moveZ: input.moveZ,
        camFwdX: input.camFwdX,
        camFwdZ: input.camFwdZ,
        sprint: input.sprint,
        hold: input.hold,
        shootCharging: input.shootCharging,
        shootChargePower: input.shootChargePower,
        passCharging: input.passCharging,
        passChargePower: input.passChargePower,
        passTriggered: input.passTriggered,
        passIsLob: input.passIsLob,
        throughTriggered: input.throughTriggered,
        shootTriggered: input.shootTriggered,
        shootPowerSnapshot: input.shootPowerSnapshot,
        tackleTriggered: input.tackleTriggered,
        requestPassTriggered: input.requestPassTriggered,
        feintTriggered: input.feintTriggered,
      };
      // Reset one-shot lokal agar tidak terkirim dobel
      input.passTriggered = false;
      input.passIsLob = false;
      input.throughTriggered = false;
      input.shootTriggered = false;
      input.tackleTriggered = false;
      input.requestPassTriggered = false;
      input.feintTriggered = false;

      sendJson({ type: 'input', seq, input: payload });
    },
    sendSetLive(isLive: boolean) {
      liveHint = isLive;
      sendJson({ type: 'set_live', isLive });
    },
    getMyPlayerIndex() {
      return myPlayerIndex;
    },
    dispose() {
      closed = true;
      window.removeEventListener('online', handleResume);
      window.removeEventListener('pageshow', handleResume);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearTimers();
      try {
        ws?.close();
      } catch {
        // abaikan error penutupan
      }
      ws = null;
    },
  };
}