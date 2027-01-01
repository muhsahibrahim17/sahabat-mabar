import * as THREE from 'three';
import {
  createBallTexture,
  createContactShadowTexture,
  createNameplateTexture,
  type ArenaSurfaceKind,
  type SurfaceTheme,
} from './arenaTextures';
import {
  attachOutline,
  createAnimeFaceTexture,
  createAnimeJerseyTexture,
  createAnimeToonKit,
  createCurvedHairSpikeGeometry,
  type AnimeToonKit,
} from './animePlayerShader';
import {
  cloneStyledPlayer,
  type LoadedPlayerTemplate,
  type PlayerAnimActions,
  type PlayerAnimName,
} from './playerModelLoader';
import type { ShoutCategory } from './kampungAudio';
import type {
  ManualControlInput,
  ManualHudSnapshot,
  XpPopupItem,
} from './VirtualGamepad';
import type { ParticipantTicket } from '../../types/mabar';

export interface ShoutEvent {
  text: string;
  category: ShoutCategory;
  team: 'A' | 'B' | 'REF';
  speakerSeed: number;
}

export interface RestartEvent {
  kind: 'throw-in' | 'corner' | 'goal-kick';
  team: 'A' | 'B';
  spotX: number;
  spotZ: number;
  isManualTaker: boolean;
}

export interface SimPlayer {
  group: THREE.Group;
  torso: THREE.Group;
  headGroup: THREE.Group;
  hairTailGroup: THREE.Group | null;
  shoutSprite: THREE.Sprite;
  shoutTimer: number;
  shoutMaxDuration: number;
  shoutBaseScaleX: number;
  shoutBaseScaleY: number;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftKnee: THREE.Object3D;
  rightKnee: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftElbow: THREE.Object3D;
  rightElbow: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  glbActions: PlayerAnimActions;
  activeGlbKey?: PlayerAnimName | null;
  x: number;
  z: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  facing: number;
  team: 'A' | 'B' | 'REF';
  role: 'kiper' | 'inti' | 'cadangan' | 'ref';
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
}

export interface GoalEvent {
  scoringTeam: 'A' | 'B';
  scorerName: string;
  scorerJersey: number;
  isOwnGoal?: boolean;
}

export interface SimStepResult {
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
  hud: ManualHudSnapshot | null;
  xpPopups: Array<Omit<XpPopupItem, 'id'>>;
}

interface CachedBubble {
  tex: THREE.CanvasTexture;
  aspect: number;
}

interface ActiveRestart {
  kind: 'throw-in' | 'corner' | 'goal-kick';
  team: 'A' | 'B';
  spotX: number;
  spotZ: number;
  taker: SimPlayer;
  timer: number;
  ready: boolean;
  readyWait: number;
}

export interface ArenaSimState {
  group: THREE.Group;
  toonKit: AnimeToonKit;
  players: SimPlayer[];
  controlledPlayer: SimPlayer | null;
  activeRingMesh: THREE.Mesh;
  activeArrowMesh: THREE.Mesh;
  ballPointerMesh: THREE.Mesh;
  restartRingMesh: THREE.Mesh;
  povDirX: number;
  povDirZ: number;
  povLastMs: number;
  isFirstPerson: boolean;
  jurusMeter: number;
  manualGocekCount: number;
  requestPassTimer: number;
  ballMesh: THREE.Mesh;
  ballShadow: THREE.Mesh;
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  ballVz: number;
  ballSpinCurve: number;
  lastTouchTeam: 'A' | 'B';
  lastTouchPlayer: SimPlayer | null;
  consecutiveTouchPlayer: SimPlayer | null;
  consecutiveTouchCount: number;
  dribbleHoldTime: number;
  lastShoutTimer: number;
  shoutBubbleCache: Map<string, CachedBubble>;
  celebrationTimer: number;
  celebrationTeam: 'A' | 'B' | null;
  goalSide: -1 | 0 | 1;
  restart: ActiveRestart | null;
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
  dispose: () => void;
}

const SKIN_HEX = ['#d69d75', '#ba7f54', '#e3b38d', '#9e6944'];
const HAIR_COLORS = [0x18141a, 0x7a4720, 0x261d17, 0x1e2840, 0x9b6430];
const EYE_HEX = ['#2563eb', '#92400e', '#1e293b', '#047857', '#7c2d12'];
const BOT_NAMES = [
  'Bayu', 'Asep', 'Dika', 'Gilang', 'Rizky', 'Fajar', 'Bima', 'Bagas', 'Tegar', 'Dimas', 'Ardi',
  'Rama', 'Hendra', 'Yoga', 'Ilham', 'Agus', 'Joko', 'Andi', 'Doni', 'Wahyu', 'Eko', 'Surya',
];

const SHOUT_LINES: Record<ShoutCategory, string[]> = {
  pass: ['Oper sini, kosong!', 'Ayo oper, aku lari nih!', 'Bagi bolanya!', 'Sini, oper!'],
  warn: ['Awas lawan!', 'Awas belakang!', 'Press! Press!', 'Tutup ruang!', 'Jaga kiri!'],
  dribble_long: [
    'Jangan kebanyakan gocek!',
    'Woy, oper woy!',
    'Cepet lepas bolanya!',
    'Jangan egois bro!',
  ],
  ouch: ['Aduh!', 'Yah, meleset!', 'Duh, kena tekel!', 'Waduh, kesenggol!', 'Aduh, telat!'],
  power_shot: ['Tembak langsung!', 'Sikat!', 'Rasakan ini!', 'Tendangan kampung!'],
  goal: ['Goooool!', 'Masuuuk!', 'Gol cantik!'],
  post: ['Aduh, kena tiang!', 'Yaah, tipis banget!'],
};

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.min(1, Math.max(0, t));
}

export function setFirstPersonVisibility(state: ArenaSimState, enabled: boolean) {
  if (state.isFirstPerson === enabled) return;
  state.isFirstPerson = enabled;
  const cp = state.controlledPlayer;
  if (!cp) return;

  if (cp.mixer) {
    cp.group.children.forEach((child, idx) => {
      if (child === cp.shoutSprite) {
        child.visible = enabled ? false : cp.shoutTimer > 0;
      } else if (idx > 0) {
        child.visible = !enabled;
      }
    });
  } else {
    cp.torso.visible = !enabled;
    for (const child of cp.group.children) {
      if (child instanceof THREE.Sprite) {
        if (child === cp.shoutSprite) {
          child.visible = enabled ? false : cp.shoutTimer > 0;
        } else {
          child.visible = !enabled;
        }
      }
    }
  }
  if (enabled) {
    state.activeArrowMesh.visible = false;
  }
}

export function updatePovDirection(
  state: ArenaSimState,
  isFirstPerson: boolean,
): { x: number; z: number; hasBallClose: boolean } {
  const cp = state.controlledPlayer;
  if (!cp) return { x: 1, z: 0, hasBallClose: false };

  const now = performance.now();
  const rawDt = state.povLastMs > 0 ? (now - state.povLastMs) / 1000 : 0.016;
  state.povLastMs = now;
  const dt = Math.min(0.05, Math.max(0.004, rawDt));

  const bx = state.ballX - cp.x;
  const bz = state.ballZ - cp.z;
  const bDist = Math.hypot(bx, bz);
  const hasBallClose = bDist < 2.25 && state.ballY < 1.85 && !state.restart;

  let targetX = state.povDirX;
  let targetZ = state.povDirZ;

  if (hasBallClose) {
    const goalX = (cp.team === 'B' ? -state.halfW : state.halfW) - cp.x;
    const goalZ = -cp.z * 0.45 + (state.ballZ - cp.z) * 0.35;
    const gLen = Math.hypot(goalX, goalZ);
    if (gLen > 0.1) {
      targetX = goalX / gLen;
      targetZ = goalZ / gLen;
    }
  } else if (bDist > 0.85) {
    targetX = bx / bDist;
    targetZ = bz / bDist;
  }

  const currYaw = Math.atan2(state.povDirX, state.povDirZ);
  const targetYaw = Math.atan2(targetX, targetZ);
  const followSpeed = isFirstPerson
    ? hasBallClose ? 4.2 : 6.0
    : hasBallClose ? 3.5 : 4.8;
  const nextYaw = lerpAngle(currYaw, targetYaw, dt * followSpeed);

  state.povDirX = Math.sin(nextYaw);
  state.povDirZ = Math.cos(nextYaw);
  return { x: state.povDirX, z: state.povDirZ, hasBallClose };
}

function pickLine(category: ShoutCategory): string {
  const list = SHOUT_LINES[category];
  return list[Math.floor(Math.random() * list.length)];
}

function getOrCreateShoutBubble(
  cache: Map<string, CachedBubble>,
  text: string,
  team: 'A' | 'B' | 'REF',
): CachedBubble {
  const key = `${team}:${text}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  const font = '900 italic 30px system-ui, -apple-system, sans-serif';
  const measureCtx = canvas.getContext('2d');
  let textW = 140;
  if (measureCtx) {
    measureCtx.font = font;
    textW = measureCtx.measureText(text).width;
  }

  const padX = 34;
  const W = Math.max(168, Math.min(540, Math.ceil(textW + padX * 2)));
  const H = 96;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const bubbleH = 68;
    const r = 22;
    const strokeHex =
      team === 'A' ? '#dc2626' : team === 'B' ? '#2563eb' : '#d97706';

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.fillStyle = '#fffdf8';
    ctx.strokeStyle = '#18100d';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(r + 6, 8);
    ctx.lineTo(W - r - 6, 8);
    ctx.quadraticCurveTo(W - 6, 8, W - 6, r + 8);
    ctx.lineTo(W - 6, bubbleH - r + 8);
    ctx.quadraticCurveTo(W - 6, bubbleH + 8, W - r - 6, bubbleH + 8);
    ctx.lineTo(W / 2 + 12, bubbleH + 8);
    ctx.lineTo(W / 2 - 4, H - 8);
    ctx.lineTo(W / 2 - 12, bubbleH + 8);
    ctx.lineTo(r + 6, bubbleH + 8);
    ctx.quadraticCurveTo(6, bubbleH + 8, 6, bubbleH - r + 8);
    ctx.lineTo(6, r + 8);
    ctx.quadraticCurveTo(6, 8, r + 6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = strokeHex;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(22, 16);
    ctx.lineTo(W - 22, 16);
    ctx.stroke();

    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#18100d';
    ctx.fillText(text, W / 2, 46);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const entry = { tex, aspect: W / H };
  cache.set(key, entry);
  return entry;
}

function triggerPlayerShout(
  state: ArenaSimState,
  player: SimPlayer,
  category: ShoutCategory,
  customText?: string,
  force = false,
): ShoutEvent | null {
  if (!force && state.lastShoutTimer > 0) return null;
  const text = customText ?? pickLine(category);
  const bubble = getOrCreateShoutBubble(state.shoutBubbleCache, text, player.team);

  const mat = player.shoutSprite.material as THREE.SpriteMaterial;
  mat.map = bubble.tex;
  mat.opacity = 1;
  mat.needsUpdate = true;

  const h = category === 'goal' ? 0.94 : 0.78;
  player.shoutBaseScaleY = h;
  player.shoutBaseScaleX = Math.min(4.2, h * bubble.aspect);
  player.shoutSprite.scale.set(player.shoutBaseScaleX * 0.4, player.shoutBaseScaleY * 0.4, 1);
  player.shoutSprite.visible = !(state.isFirstPerson && player === state.controlledPlayer);
  player.shoutMaxDuration = category === 'goal' ? 2.6 : 2.1;
  player.shoutTimer = player.shoutMaxDuration;

  state.lastShoutTimer = category === 'goal' ? 1.8 : 2.2 + Math.random() * 1.1;

  return {
    text,
    category,
    team: player.team,
    speakerSeed: Math.abs(player.jerseyNumber + (player.team === 'B' ? 3 : 0)),
  };
}

function mergeIndexedGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  for (const g of geos) {
    const pos = g.getAttribute('position');
    const idx = g.getIndex();
    if (!pos || !idx) continue;
    totalVerts += pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices: number[] = [];

  let vOffset = 0;
  for (const g of geos) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const idx = g.getIndex();
    if (!pos || !idx) continue;

    for (let i = 0; i < pos.count; i += 1) {
      const dst3 = (vOffset + i) * 3;
      const dst2 = (vOffset + i) * 2;
      positions[dst3] = pos.getX(i);
      positions[dst3 + 1] = pos.getY(i);
      positions[dst3 + 2] = pos.getZ(i);
      if (norm) {
        normals[dst3] = norm.getX(i);
        normals[dst3 + 1] = norm.getY(i);
        normals[dst3 + 2] = norm.getZ(i);
      } else {
        normals[dst3 + 1] = 1;
      }
      if (uv) {
        uvs[dst2] = uv.getX(i);
        uvs[dst2 + 1] = uv.getY(i);
      }
    }

    for (let i = 0; i < idx.count; i += 1) {
      indices.push(idx.getX(i) + vOffset);
    }
    vOffset += pos.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

function buildHairStaticGeo(style: number, lowDetail: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);

  const spikeSegLen = lowDetail ? 3 : 6;
  const spikeSegRad = lowDetail ? 4 : 6;

  const capGeo = new THREE.SphereGeometry(
    0.258,
    lowDetail ? 10 : 16,
    lowDetail ? 7 : 12,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.64,
  );
  euler.set(-0.22, 0, 0);
  quat.setFromEuler(euler);
  pos.set(0, 0.032, -0.022);
  mat4.compose(pos, quat, scale);
  capGeo.applyMatrix4(mat4);
  parts.push(capGeo);

  const pushSpike = (
    len: number,
    width: number,
    bendZ: number,
    bendX: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
  ) => {
    const spikeGeo = createCurvedHairSpikeGeometry(len, width, bendZ, bendX, spikeSegLen, spikeSegRad);
    euler.set(rx, ry, rz);
    quat.setFromEuler(euler);
    pos.set(px, py, pz);
    mat4.compose(pos, quat, scale);
    spikeGeo.applyMatrix4(mat4);
    parts.push(spikeGeo);
  };

  const bangs: Array<[number, number, number, number, number, number, number]> = [
    [-0.145, 0.16, 0.165, 2.38, -0.2, -0.35, 0.24],
    [-0.055, 0.195, 0.185, 2.46, 0.0, -0.1, 0.28],
    [0.05, 0.19, 0.185, 2.44, 0.06, 0.16, 0.26],
    [0.14, 0.155, 0.165, 2.36, 0.18, 0.4, 0.22],
  ];
  for (const [px, py, pz, rx, ry, rz, len] of bangs) {
    pushSpike(len, 0.068, 0.06, 0, px, py, pz, rx, ry, rz);
  }

  for (const side of [-1, 1]) {
    pushSpike(0.22, 0.044, 0.04, side * -0.04, side * 0.22, 0.04, 0.06, 2.65, side * 0.12, side * -0.16);
  }

  if (style === 0) {
    for (let i = -2; i <= 2; i += 1) {
      pushSpike(0.34 - Math.abs(i) * 0.03, 0.095, -0.14, i * 0.06, i * 0.085, 0.18, -0.02, -0.52, 0, -i * 0.42);
    }
    for (let i = -1; i <= 1; i += 1) {
      pushSpike(0.28, 0.082, -0.12, i * 0.04, i * 0.1, 0.04, -0.19, -2.25, 0, i * 0.34);
    }
  } else if (style === 1) {
    const wilds: Array<[number, number, number, number, number, number]> = [
      [0, 0.22, 0.02, -0.35, 0, 0.42],
      [-0.12, 0.2, -0.04, -0.58, -0.38, 0.38],
      [0.12, 0.2, -0.04, -0.58, 0.38, 0.38],
      [-0.2, 0.11, -0.08, -0.78, -0.78, 0.32],
      [0.2, 0.11, -0.08, -0.78, 0.78, 0.32],
      [0, 0.08, -0.18, -1.45, 0, 0.36],
    ];
    for (const [px, py, pz, rx, rz, len] of wilds) {
      pushSpike(len, 0.092, -0.16, 0, px, py, pz, rx, 0, rz);
    }
  } else if (style === 2) {
    for (let i = -2; i <= 2; i += 1) {
      pushSpike(0.31 - Math.abs(i) * 0.03, 0.082, -0.12, 0, i * 0.075, 0.16, -0.01, -0.4, 0, -i * 0.32);
    }
  } else if (style === 3) {
    for (let i = -2; i <= 2; i += 1) {
      pushSpike(0.36, 0.088, -0.1, i * 0.04, i * 0.075, 0.08, -0.18, -2.38, 0, i * 0.22);
    }
    for (let i = -1; i <= 1; i += 1) {
      pushSpike(0.3, 0.086, -0.13, 0, i * 0.09, 0.21, -0.02, -0.68, 0, -i * 0.24);
    }
  } else {
    for (let k = 0; k < 4; k += 1) {
      pushSpike(0.26 + (k === 1 ? 0.08 : 0), 0.086, -0.09, 0, 0, 0.22 - k * 0.04, 0.06 - k * 0.08, -0.18 - k * 0.42, 0, 0);
    }
    for (const side of [-1, 1]) {
      pushSpike(0.22, 0.07, -0.1, 0, side * 0.16, 0.14, -0.05, -0.6, 0, -side * 0.6);
    }
  }

  const merged = mergeIndexedGeos(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function buildAnimeSpikyHair(params: {
  headGroup: THREE.Group;
  hairHex: number;
  styleVariant: number;
  teamColorHex: number;
  toonKit: AnimeToonKit;
  castShadows: boolean;
  rigCache: PlayerRigCache;
}): THREE.Group | null {
  const { headGroup, hairHex, styleVariant, teamColorHex, toonKit, castShadows, rigCache } = params;
  const style = styleVariant % 5;
  const lowDetail = !castShadows;

  const hairMat = rigCache.getToonMat(`hair:${hairHex}`, {
    color: hairHex,
    rimStrength: 0.72,
    rimPower: 2.0,
    rimThreshold: 0.3,
  });

  const hairStaticGeo = rigCache.getGeo(
    `hairStatic:${style}:${lowDetail ? 'low' : 'hi'}`,
    () => buildHairStaticGeo(style, lowDetail),
  );
  const hairMesh = new THREE.Mesh(hairStaticGeo, hairMat);
  hairMesh.castShadow = castShadows;
  attachOutline(hairMesh, toonKit.hairOutlineMat);
  headGroup.add(hairMesh);

  let hairTailGroup: THREE.Group | null = null;
  if (style === 2) {
    const bandMat = rigCache.getToonMat(`hairBand:${teamColorHex}`, {
      color: teamColorHex,
      rimStrength: 0.48,
    });
    const bandGeo = rigCache.getGeo(
      `hairBand:${lowDetail ? 'low' : 'hi'}`,
      () => new THREE.TorusGeometry(0.244, 0.032, lowDetail ? 5 : 7, lowDetail ? 14 : 22),
    );
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.set(0, 0.115, -0.01);
    band.rotation.x = Math.PI / 2 - 0.12;
    attachOutline(band, toonKit.hairOutlineMat);
    headGroup.add(band);

    hairTailGroup = new THREE.Group();
    hairTailGroup.position.set(0, 0.09, -0.245);
    const tailGeo = rigCache.getGeo(
      `hairTail:${lowDetail ? 'low' : 'hi'}`,
      () => createCurvedHairSpikeGeometry(0.38, 0.042, -0.12, 0, lowDetail ? 3 : 6, lowDetail ? 4 : 6),
    );
    for (const s of [-1, 1]) {
      const ribbon = new THREE.Mesh(tailGeo, bandMat);
      ribbon.position.set(s * 0.035, 0, 0);
      ribbon.rotation.set(-1.95, 0, s * 0.28);
      attachOutline(ribbon, toonKit.hairOutlineMat);
      hairTailGroup.add(ribbon);
    }
    headGroup.add(hairTailGroup);
  }

  return hairTailGroup;
}

function createLabelSprite(
  label: string,
  isMe: boolean,
  team: 'A' | 'B' | 'REF',
  isBot: boolean,
  rigCache: PlayerRigCache,
): THREE.Sprite {
  const variant = isMe ? 'me' : team === 'REF' ? 'ref' : isBot ? 'bot' : team === 'A' ? 'teamA' : 'teamB';
  const labelTex = rigCache.trackTex(createNameplateTexture(label, variant));
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: labelTex,
      transparent: true,
      depthWrite: false,
      opacity: isMe ? 1 : isBot ? 0.64 : 0.88,
    }),
  );
  sprite.scale.set(isMe ? 2.45 : 1.92, isMe ? 0.54 : 0.44, 1);
  return sprite;
}

function createHiddenShoutSprite(): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
    }),
  );
  sprite.position.set(0, 3.45, 0);
  sprite.renderOrder = 20;
  sprite.visible = false;
  return sprite;
}

interface PlayerRigCache {
  contactShadowGeo: THREE.PlaneGeometry;
  contactShadowMat: THREE.MeshBasicMaterial;
  getGeo: <T extends THREE.BufferGeometry>(key: string, factory: () => T) => T;
  getToonMat: (
    key: string,
    opts: { color?: number | string; map?: THREE.Texture; rimStrength?: number; rimPower?: number; rimThreshold?: number },
  ) => THREE.MeshToonMaterial;
  getTex: (key: string, factory: () => THREE.CanvasTexture) => THREE.CanvasTexture;
  trackTex: <T extends THREE.Texture>(tex: T) => T;
  glbMatCache: Map<string, THREE.Material>;
  clear: () => void;
}

function createPlayerRigCache(toonKit: AnimeToonKit, shadowTex: THREE.CanvasTexture): PlayerRigCache {
  const geoMap = new Map<string, THREE.BufferGeometry>();
  const toonMap = new Map<string, THREE.MeshToonMaterial>();
  const texMap = new Map<string, THREE.CanvasTexture>();
  const ownedTextures = new Set<THREE.Texture>();
  const glbMatCache = new Map<string, THREE.Material>();

  return {
    contactShadowGeo: new THREE.PlaneGeometry(1.24, 1.24),
    contactShadowMat: new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
    getGeo: <T extends THREE.BufferGeometry>(key: string, factory: () => T): T => {
      const hit = geoMap.get(key);
      if (hit) return hit as T;
      const created = factory();
      geoMap.set(key, created);
      return created;
    },
    getToonMat: (key, opts) => {
      const hit = toonMap.get(key);
      if (hit) return hit;
      const created = toonKit.createMaterial(opts);
      toonMap.set(key, created);
      return created;
    },
    getTex: (key, factory) => {
      const hit = texMap.get(key);
      if (hit) return hit;
      const created = factory();
      texMap.set(key, created);
      ownedTextures.add(created);
      return created;
    },
    trackTex: <T extends THREE.Texture>(tex: T): T => {
      ownedTextures.add(tex);
      return tex;
    },
    glbMatCache,
    clear: () => {
      ownedTextures.forEach((t) => t.dispose());
      ownedTextures.clear();
      texMap.clear();
      geoMap.clear();
      toonMap.clear();
      glbMatCache.clear();
    },
  };
}

function buildPlayerRig(params: {
  team: 'A' | 'B' | 'REF';
  role: 'kiper' | 'inti' | 'cadangan' | 'ref';
  label: string;
  jerseyNumber: number;
  isMe: boolean;
  isBot: boolean;
  barefoot: boolean;
  skinStr: string;
  hairHex: number;
  eyeStr: string;
  styleVariant: number;
  jerseyHexStr: string;
  trimHexStr: string;
  accentHexStr: string;
  toonKit: AnimeToonKit;
  shadowTex: THREE.CanvasTexture;
  castShadows: boolean;
  customTemplate: LoadedPlayerTemplate | null;
  rigCache: PlayerRigCache;
}) {
  const {
    team, role, label, jerseyNumber, isMe, isBot, barefoot, skinStr,
    hairHex, eyeStr, styleVariant, jerseyHexStr, trimHexStr, accentHexStr,
    toonKit, castShadows, customTemplate, rigCache,
  } = params;

  const group = new THREE.Group();

  const contactShadow = new THREE.Mesh(rigCache.contactShadowGeo, rigCache.contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  group.add(contactShadow);

  const shoutSprite = createHiddenShoutSprite();

  if (customTemplate) {
    const jerseyNum = parseInt(jerseyHexStr.slice(1), 16);
    const shortsHexVal = team === 'REF' ? 0x111827 : team === 'A' ? 0xf8fafc : 0x0f172a;
    const accentNum = parseInt(accentHexStr.slice(1), 16);
    const skinNum = parseInt(skinStr.slice(1), 16);
    const cleanBackName = label.replace(/#\d+/g, '').trim().split(/\s+/)[0] || '';
    const inst = cloneStyledPlayer(customTemplate, {
      team,
      role,
      jerseyHex: jerseyNum,
      shortsHex: shortsHexVal,
      accentHex: accentNum,
      skinHex: skinNum,
      hairHex,
      styleVariant,
      barefoot,
      shoeHex: team === 'A' ? 0xf97316 : 0x38bdf8,
      jerseyNumber,
      playerName: cleanBackName,
      castShadows,
      useDynamicJerseyTexture: true,
      materialCache: rigCache.glbMatCache,
    });
    group.add(inst.model);
    const sprite = createLabelSprite(label, isMe, team, isBot, rigCache);
    sprite.position.set(0, inst.height + 0.34, 0);
    group.add(sprite);
    const glbShoutBaseY = inst.height + 0.96;
    shoutSprite.userData.baseY = glbShoutBaseY;
    shoutSprite.position.set(0, glbShoutBaseY, 0);
    group.add(shoutSprite);
    const dp = () => new THREE.Group();
    return {
      group, torso: dp(), headGroup: dp(), hairTailGroup: null,
      shoutSprite, shoutTimer: 0, shoutMaxDuration: 2, shoutBaseScaleX: 2, shoutBaseScaleY: 0.72,
      leftLeg: dp(), rightLeg: dp(), leftKnee: dp(), rightKnee: dp(),
      leftArm: dp(), rightArm: dp(), leftElbow: dp(), rightElbow: dp(),
      mixer: inst.mixer, glbActions: inst.actions,
      activeGlbKey: (inst.actions.idle ? 'idle' : null) as PlayerAnimName | null,
    };
  }

  const jerseyColorNum = parseInt(jerseyHexStr.slice(1), 16);
  const accentColorNum = parseInt(accentHexStr.slice(1), 16);
  const shortsHex = team === 'REF' ? 0x111827 : team === 'A' ? 0xf8fafc : 0x0f172a;

  const skinMat = rigCache.getToonMat(`skin:${skinStr}`, { color: skinStr, rimStrength: 0.55, rimPower: 2.3 });
  const jerseyPlainMat = rigCache.getToonMat(`jersey:${jerseyColorNum}`, { color: jerseyColorNum, rimStrength: 0.62, rimPower: 2.2 });
  const shortsMat = rigCache.getToonMat(`shorts:${shortsHex}`, { color: shortsHex, rimStrength: 0.45, rimPower: 2.4 });
  const trimMat = rigCache.getToonMat(`trim:${accentColorNum}`, { color: accentColorNum, rimStrength: 0.5 });
  const sockKey = barefoot ? `skin:${skinStr}` : String(jerseyColorNum);
  const sockMat = rigCache.getToonMat(`sock:${sockKey}`, { color: barefoot ? skinStr : jerseyColorNum, rimStrength: 0.54 });
  const gloveMat = rigCache.getToonMat('glove', { color: 0xf8fafc, rimStrength: 0.45 });
  const shoeHex = team === 'A' ? 0xf97316 : 0x38bdf8;
  const footMat = barefoot
    ? skinMat
    : rigCache.getToonMat(`foot:${shoeHex}`, { color: shoeHex, rimStrength: 0.58 });

  const lowDetail = !castShadows;

  const makeLeg = (offsetX: number) => {
    const hip = new THREE.Group();
    hip.position.set(offsetX, 0.92, 0);

    const shortLeg = new THREE.Mesh(rigCache.getGeo('shortLeg', () => new THREE.CylinderGeometry(0.118, 0.142, 0.31, lowDetail ? 8 : 12)), shortsMat);
    shortLeg.position.y = -0.14;
    shortLeg.castShadow = castShadows;
    attachOutline(shortLeg, toonKit.bodyOutlineMat);
    hip.add(shortLeg);

    const shortStripe = new THREE.Mesh(rigCache.getGeo('shortStripe', () => new THREE.CylinderGeometry(0.143, 0.146, 0.036, lowDetail ? 8 : 12)), trimMat);
    shortStripe.position.y = -0.275;
    hip.add(shortStripe);

    const thigh = new THREE.Mesh(rigCache.getGeo('thigh', () => new THREE.CylinderGeometry(0.098, 0.072, 0.3, lowDetail ? 8 : 12)), skinMat);
    thigh.position.y = -0.32;
    thigh.castShadow = castShadows;
    attachOutline(thigh, toonKit.bodyOutlineMat);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    knee.add(new THREE.Mesh(rigCache.getGeo('knee', () => new THREE.SphereGeometry(0.071, lowDetail ? 6 : 8, lowDetail ? 5 : 8)), skinMat));

    const calf = new THREE.Mesh(rigCache.getGeo('calf', () => new THREE.CylinderGeometry(0.082, 0.052, 0.36, lowDetail ? 8 : 12)), sockMat);
    calf.position.y = -0.19;
    calf.castShadow = castShadows;
    attachOutline(calf, toonKit.bodyOutlineMat);
    knee.add(calf);

    if (!barefoot) {
      const sockCuff = new THREE.Mesh(rigCache.getGeo('sockCuff', () => new THREE.TorusGeometry(0.078, 0.02, lowDetail ? 4 : 6, lowDetail ? 8 : 12)), trimMat);
      sockCuff.rotation.x = Math.PI / 2;
      sockCuff.position.y = -0.04;
      knee.add(sockCuff);
    }

    const foot = new THREE.Mesh(rigCache.getGeo('foot', () => new THREE.CapsuleGeometry(0.065, 0.16, lowDetail ? 2 : 4, lowDetail ? 6 : 8)), footMat);
    foot.rotation.x = Math.PI / 2;
    foot.position.set(0, -0.415, 0.075);
    foot.castShadow = castShadows;
    attachOutline(foot, toonKit.bodyOutlineMat);
    knee.add(foot);

    group.add(hip);
    return { hip, knee };
  };

  const legL = makeLeg(-0.135);
  const legR = makeLeg(0.135);

  const torso = new THREE.Group();
  torso.position.set(0, 0.94, 0);
  group.add(torso);

  const pelvis = new THREE.Mesh(rigCache.getGeo('pelvis', () => new THREE.SphereGeometry(0.205, lowDetail ? 8 : 14, lowDetail ? 6 : 10)), shortsMat);
  pelvis.scale.set(1.16, 0.64, 0.8);
  attachOutline(pelvis, toonKit.bodyOutlineMat);
  torso.add(pelvis);

  const chestScaleGroup = new THREE.Group();
  chestScaleGroup.position.y = 0.305;
  chestScaleGroup.scale.set(1.22, 1.0, 0.72);
  torso.add(chestScaleGroup);

  const jerseyLabel = team === 'REF' ? 'R' : String(jerseyNumber);
  const jerseyKey = `${jerseyHexStr}:${trimHexStr}:${accentHexStr}:${jerseyLabel}`;
  const jerseyTex = rigCache.getTex(`jersey:${jerseyKey}`, () => createAnimeJerseyTexture(jerseyHexStr, trimHexStr, accentHexStr, jerseyLabel));
  const shirtMat = rigCache.getToonMat(`shirt:${jerseyKey}`, { map: jerseyTex, rimStrength: 0.64, rimPower: 2.2 });
  const shirtMesh = new THREE.Mesh(rigCache.getGeo('shirt', () => new THREE.CylinderGeometry(0.232, 0.168, 0.56, lowDetail ? 12 : 18)), shirtMat);
  shirtMesh.rotation.y = -Math.PI / 2;
  shirtMesh.castShadow = castShadows;
  attachOutline(shirtMesh, toonKit.bodyOutlineMat);
  chestScaleGroup.add(shirtMesh);

  const collar = new THREE.Mesh(rigCache.getGeo('collar', () => new THREE.TorusGeometry(0.118, 0.025, lowDetail ? 4 : 6, lowDetail ? 10 : 16)), trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.585;
  collar.scale.set(1.15, 0.9, 1);
  torso.add(collar);

  const neck = new THREE.Mesh(rigCache.getGeo('neck', () => new THREE.CylinderGeometry(0.072, 0.09, 0.15, lowDetail ? 7 : 10)), skinMat);
  neck.position.y = 0.655;
  attachOutline(neck, toonKit.bodyOutlineMat);
  torso.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.92, 0.018);
  torso.add(headGroup);

  const faceKey = `${skinStr}:${eyeStr}:${styleVariant}`;
  const faceTex = rigCache.getTex(`face:${faceKey}`, () => createAnimeFaceTexture(skinStr, eyeStr, styleVariant));
  const headMat = rigCache.getToonMat(`head:${faceKey}`, { map: faceTex, rimStrength: 0.58, rimPower: 2.25, rimThreshold: 0.34 });
  const headMesh = new THREE.Mesh(rigCache.getGeo('head', () => new THREE.SphereGeometry(0.242, lowDetail ? 12 : 20, lowDetail ? 10 : 16)), headMat);
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.scale.set(0.96, 1.07, 0.95);
  headMesh.castShadow = castShadows;
  attachOutline(headMesh, toonKit.headOutlineMat);
  headGroup.add(headMesh);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(rigCache.getGeo('ear', () => new THREE.SphereGeometry(0.052, lowDetail ? 5 : 7, lowDetail ? 4 : 7)), skinMat);
    ear.position.set(side * 0.232, -0.012, -0.012);
    headGroup.add(ear);
  }

  const hairTailGroup = buildAnimeSpikyHair({ headGroup, hairHex, styleVariant, teamColorHex: jerseyColorNum, toonKit, castShadows, rigCache });

  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.305, 0.535, 0);

    const sleeve = new THREE.Mesh(rigCache.getGeo('sleeve', () => new THREE.CapsuleGeometry(0.088, 0.11, lowDetail ? 2 : 4, lowDetail ? 6 : 8)), jerseyPlainMat);
    sleeve.position.y = -0.08;
    sleeve.castShadow = castShadows;
    attachOutline(sleeve, toonKit.bodyOutlineMat);
    shoulder.add(sleeve);


    const upperArm = new THREE.Mesh(rigCache.getGeo('upperArm', () => new THREE.CylinderGeometry(0.068, 0.056, 0.24, lowDetail ? 7 : 10)), skinMat);
    upperArm.position.y = -0.21;
    attachOutline(upperArm, toonKit.bodyOutlineMat);
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(rigCache.getGeo('forearm', () => new THREE.CylinderGeometry(0.055, 0.044, 0.25, lowDetail ? 7 : 10)), skinMat);
    forearm.position.y = -0.13;
    forearm.castShadow = castShadows;
    attachOutline(forearm, toonKit.bodyOutlineMat);
    elbow.add(forearm);

    const hand = new THREE.Mesh(
      role === 'kiper'
        ? rigCache.getGeo('handGk', () => new THREE.SphereGeometry(0.072, lowDetail ? 6 : 8, lowDetail ? 5 : 8))
        : rigCache.getGeo('handOut', () => new THREE.SphereGeometry(0.056, lowDetail ? 6 : 8, lowDetail ? 5 : 8)),
      role === 'kiper' ? gloveMat : skinMat,
    );
    hand.position.y = -0.27;
    attachOutline(hand, toonKit.hairOutlineMat);
    elbow.add(hand);

    torso.add(shoulder);
    return { shoulder, elbow };
  };

  const armL = makeArm(-1);
  const armR = makeArm(1);

  const sprite = createLabelSprite(label, isMe, team, isBot, rigCache);
  sprite.position.set(0, 2.66, 0);
  group.add(sprite);
  shoutSprite.userData.baseY = 3.45;
  group.add(shoutSprite);

  return {
    group, torso, headGroup, hairTailGroup,
    shoutSprite, shoutTimer: 0, shoutMaxDuration: 2, shoutBaseScaleX: 2, shoutBaseScaleY: 0.72,
    leftLeg: legL.hip, rightLeg: legR.hip, leftKnee: legL.knee, rightKnee: legR.knee,
    leftArm: armL.shoulder, rightArm: armR.shoulder, leftElbow: armL.elbow, rightElbow: armR.elbow,
    mixer: null, glbActions: {},
  };
}

function getHomeCoords(
  team: 'A' | 'B',
  idx: number,
  total: number,
  halfW: number,
  halfD: number,
  kind: ArenaSurfaceKind,
): { x: number; z: number } {
  const dir = team === 'A' ? -1 : 1;

  if (kind === 'community') {
    const angle = (idx / Math.max(1, total)) * Math.PI + (team === 'A' ? Math.PI * 0.5 : -Math.PI * 0.5);
    const rad = Math.min(halfW, halfD) * 0.52;
    return { x: Math.cos(angle) * rad, z: Math.sin(angle) * rad };
  }
  if (kind === 'court') {
    const xPos = dir * (halfW * (idx < 2 ? 0.36 : 0.68));
    const spread = total <= 1 ? 0 : (idx % 2 === 0 ? -1 : 1) * halfD * 0.42;
    return { x: xPos, z: spread };
  }
  if (kind === 'football' && total === 7) {
    const slots: Array<[number, number]> = [
      [halfW - 1.55, 0],
      [halfW * 0.62, -halfD * 0.36],
      [halfW * 0.62, halfD * 0.36],
      [halfW * 0.34, -halfD * 0.56],
      [halfW * 0.32, 0],
      [halfW * 0.34, halfD * 0.56],
      [halfW * 0.12, 0],
    ];
    const [sx, sz] = slots[Math.min(idx, slots.length - 1)];
    return { x: dir * sx, z: sz };
  }

  if (idx === 0) return { x: dir * (halfW - 1.55), z: 0 };

  const outfieldIdx = idx - 1;
  const outfieldTotal = Math.max(1, total - 1);
  const cols = outfieldTotal <= 3 ? 1 : outfieldTotal <= 7 ? 2 : 3;
  const col = outfieldIdx % cols;
  const idxInCol = Math.floor(outfieldIdx / cols);
  const countInCol = Math.floor((outfieldTotal - 1 - col) / cols) + 1;

  const depthFracs =
    cols === 1 ? [0.34] : cols === 2 ? [0.56, 0.2] : [0.68, 0.4, 0.14];
  const xDist = halfW * depthFracs[Math.min(col, depthFracs.length - 1)];
  const zMaxFrac = Math.min(0.72, 0.34 + outfieldTotal * 0.048);
  const zSpread =
    countInCol <= 1
      ? 0
      : -halfD * zMaxFrac + (idxInCol / (countInCol - 1)) * (halfD * zMaxFrac * 2);
  return { x: dir * xDist, z: zSpread };
}

export function createArenaSimulation(params: {
  maxSlots: number;
  approvedTickets: ParticipantTicket[];
  myTicketCode: string | null;
  halfW: number;
  halfD: number;
  goalHalfW: number;
  goalHeight: number;
  kind: ArenaSurfaceKind;
  surfaceTheme?: SurfaceTheme;
  castShadows: boolean;
  customTemplate?: LoadedPlayerTemplate | null;
}): ArenaSimState {
  const {
    maxSlots, approvedTickets, myTicketCode, halfW, halfD,
    goalHalfW, goalHeight, kind, surfaceTheme = 'tanah-merah',
    castShadows, customTemplate = null,
  } = params;

  const group = new THREE.Group();
  const shadowTex = createContactShadowTexture();
  const toonKit = createAnimeToonKit({
    enableOutline: castShadows,
    sunPosition: new THREE.Vector3(-Math.max(48, halfW * 1.15), Math.max(24, halfW * 0.55), Math.max(18, halfD * 0.9)),
    rimHex: surfaceTheme === 'tanah-merah' ? 0xffd07a : 0xffdf9e,
  });

  const shoutBubbleCache = new Map<string, CachedBubble>();
  const players: SimPlayer[] = [];
  const cappedTotal = kind === 'football' ? 14 : Math.max(2, Math.min(14, maxSlots));
  const capA = Math.ceil(cappedTotal / 2);
  const capB = Math.max(1, cappedTotal - capA);

  const teamAPlayers = approvedTickets.filter((t) => t.preferredTeam === 'A').slice(0, capA);
  const teamBPlayers = approvedTickets.filter((t) => t.preferredTeam === 'B').slice(0, capB);

  const isBarefoot = kind === 'football' && surfaceTheme === 'tanah-merah';
  const teamAHex = surfaceTheme === 'tanah-merah' ? '#dc2626' : '#f97316';
  const teamBHex = surfaceTheme === 'tanah-merah' ? '#1d4ed8' : '#0ea5e9';

  const rigCache = createPlayerRigCache(toonKit, shadowTex);

  const spawnTeam = (team: 'A' | 'B', cap: number, humanList: ParticipantTicket[], botOffset: number) => {
    const slotHumans: Array<ParticipantTicket | null> = new Array(cap).fill(null);
    const hasKeeperSlot = (kind === 'football' || kind === 'futsal') && cap > 1;
    if (hasKeeperSlot) {
      const keeperHuman = humanList.find((h) => h.preferredRole === 'kiper') ?? null;
      if (keeperHuman) slotHumans[0] = keeperHuman;
      const outfieldHumans = humanList.filter((h) => h !== keeperHuman);
      let nextIdx = 1;
      for (const h of outfieldHumans) {
        if (nextIdx < cap) {
          slotHumans[nextIdx] = h;
          nextIdx += 1;
        } else if (!slotHumans[0]) {
          slotHumans[0] = h;
        }
      }
    } else {
      for (let i = 0; i < Math.min(cap, humanList.length); i += 1) {
        slotHumans[i] = humanList[i];
      }
    }

    for (let i = 0; i < cap; i += 1) {
      const human = slotHumans[i];
      const role: 'kiper' | 'inti' | 'cadangan' =
        kind === 'football' || kind === 'futsal'
          ? i === 0 ? 'kiper' : human?.preferredRole ?? 'inti'
          : 'inti';
      const isMe = Boolean(human && myTicketCode && human.ticketCode === myTicketCode);
      const isBot = !human;
      const displayName = human ? human.playerName : BOT_NAMES[(i + botOffset) % BOT_NAMES.length];
      const num = human ? human.jerseyNumber : i + 1;
      const label = isMe ? `ANDA #${num}` : human ? `#${num} ${human.playerName.split(' ')[0]}` : `${displayName} #${num}`;
      const jerseyHexStr = team === 'A' ? teamAHex : teamBHex;
      const accentHexStr = team === 'A' ? '#facc15' : '#38bdf8';

      const rig = buildPlayerRig({
        team, role, label, jerseyNumber: num, isMe, isBot, barefoot: isBarefoot,
        skinStr: SKIN_HEX[(i + (team === 'B' ? 2 : 0)) % SKIN_HEX.length],
        hairHex: HAIR_COLORS[(i + botOffset) % HAIR_COLORS.length],
        eyeStr: EYE_HEX[(i + (team === 'A' ? 0 : 2)) % EYE_HEX.length],
        styleVariant: i + (team === 'B' ? 2 : 0),
        jerseyHexStr, trimHexStr: '#ffffff', accentHexStr,
        toonKit, shadowTex, castShadows, customTemplate, rigCache,
      });

      const home = getHomeCoords(team, i, cap, halfW, halfD, kind);
      rig.group.position.set(home.x, 0, home.z);
      const facing = team === 'A' ? Math.PI / 2 : -Math.PI / 2;
      rig.group.rotation.y = facing;
      group.add(rig.group);

      players.push({
        ...rig,
        x: home.x, z: home.z, vx: 0, vz: 0, homeX: home.x, homeZ: home.z, facing,
        team, role, isBot, isMe, name: displayName, jerseyNumber: num,
        runPhase: Math.random() * Math.PI * 2,
        kickCooldown: 0, kickAnimTimer: 0, kickPowerFlag: false,
        slideTimer: 0, slideDirX: 1, slideDirZ: 0,
        feintTimer: 0, feintCooldown: 0, stamina: 100, dustCooldown: Math.random() * 0.2,
      });
    }
  };

  spawnTeam('A', capA, teamAPlayers, 0);
  spawnTeam('B', capB, teamBPlayers, capA);

  const controlledPlayer =
    players.find((p) => p.isMe) ??
    players.find((p) => p.team === 'A' && p.role !== 'kiper') ??
    players.find((p) => p.team === 'A') ??
    null;

  const activeRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.88, 28),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
  );
  activeRingMesh.rotation.x = -Math.PI / 2;
  activeRingMesh.position.y = 0.04;
  activeRingMesh.visible = false;
  group.add(activeRingMesh);

  const activeArrowMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
  );
  activeArrowMesh.scale.set(0.84, 1.38, 0.84);
  activeArrowMesh.visible = false;
  group.add(activeArrowMesh);

  const ballPointerGeo = new THREE.ConeGeometry(0.26, 0.56, 3);
  ballPointerGeo.rotateX(Math.PI / 2);
  const ballPointerMesh = new THREE.Mesh(
    ballPointerGeo,
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 }),
  );
  ballPointerMesh.visible = false;
  group.add(ballPointerMesh);

  // Cincin penanda titik restart (OUT / Tendangan Sudut / Tendangan Gawang)
  const restartRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.98, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
  );
  restartRingMesh.rotation.x = -Math.PI / 2;
  restartRingMesh.position.y = 0.06;
  restartRingMesh.visible = false;
  group.add(restartRingMesh);

  const ballRadius = kind === 'court' ? 0.2 : 0.28;
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(ballRadius, 20, 16),
    toonKit.createMaterial({
      map: kind === 'court' ? undefined : createBallTexture(),
      color: kind === 'court' ? 0xfef08a : 0xffffff,
      rimStrength: 0.65,
      rimPower: 2.0,
    }),
  );
  ballMesh.position.set(0, ballRadius, 0);
  ballMesh.castShadow = castShadows;
  attachOutline(ballMesh, toonKit.hairOutlineMat);
  group.add(ballMesh);

  const ballShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(ballRadius * 3.3, ballRadius * 3.3),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.72 }),
  );
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.03;
  group.add(ballShadow);

  return {
    group, toonKit, players, controlledPlayer,
    activeRingMesh, activeArrowMesh, ballPointerMesh, restartRingMesh,
    povDirX: controlledPlayer?.team === 'B' ? -1 : 1,
    povDirZ: 0,
    povLastMs: 0,
    isFirstPerson: false,
    jurusMeter: 25, manualGocekCount: 0, requestPassTimer: 0,
    ballMesh, ballShadow, ballX: 0, ballY: ballRadius, ballZ: 0,
    ballVx: 0, ballVy: 0, ballVz: 0, ballSpinCurve: 0,
    lastTouchTeam: 'A', lastTouchPlayer: null,
    consecutiveTouchPlayer: null, consecutiveTouchCount: 0,
    dribbleHoldTime: 0, lastShoutTimer: 0.6, shoutBubbleCache,
    celebrationTimer: 0, celebrationTeam: null, goalSide: 0,
    restart: null, restartGraceTimer: 0, warmupTimer: 0,
    simScoreA: 0, simScoreB: 0, halfW, halfD, goalHalfW, goalHeight,
    kind, surfaceTheme,
    dispose: () => {
      toonKit.dispose();
      shoutBubbleCache.forEach((entry) => entry.tex.dispose());
      shoutBubbleCache.clear();
      shadowTex.dispose();
      rigCache.clear();
    },
  };
}

function updateShoutBubbles(players: SimPlayer[], dt: number) {
  for (const p of players) {
    if (p.shoutTimer <= 0) continue;
    p.shoutTimer -= dt;
    if (p.shoutTimer <= 0) {
      p.shoutSprite.visible = false;
      continue;
    }
    const elapsed = p.shoutMaxDuration - p.shoutTimer;
    let popScale = 1;
    if (elapsed < 0.14) popScale = 0.35 + (elapsed / 0.14) * 0.78;
    else if (elapsed < 0.24) popScale = 1.13 - ((elapsed - 0.14) / 0.1) * 0.13;
    p.shoutSprite.scale.set(p.shoutBaseScaleX * popScale, p.shoutBaseScaleY * popScale, 1);
    const baseY = typeof p.shoutSprite.userData.baseY === 'number' ? p.shoutSprite.userData.baseY : 3.45;
    p.shoutSprite.position.y = baseY + Math.min(0.22, elapsed * 0.16);
    const mat = p.shoutSprite.material as THREE.SpriteMaterial;
    mat.opacity = p.shoutTimer < 0.38 ? Math.max(0, p.shoutTimer / 0.38) : 1;
  }
}

function updateGlbAnimation(
  p: SimPlayer,
  speed: number,
  dt: number,
  celebrating: boolean,
  holdingOverhead: boolean,
) {
  if (!p.mixer) return;
  const actions = p.glbActions;
  if (p.kickAnimTimer > 0) p.kickAnimTimer = Math.max(0, p.kickAnimTimer - dt);

  let desired: PlayerAnimName | null = null;
  if (holdingOverhead && actions.throw_in) desired = 'throw_in';
  else if (p.slideTimer > 0 && actions.slide) desired = 'slide';
  else if (celebrating && actions.celebrate) desired = 'celebrate';
  else if (p.kickAnimTimer > 0) {
    if (!p.kickPowerFlag && actions.pass) desired = 'pass';
    else if (actions.kick) desired = 'kick';
  }
  if (!desired) {
    if (speed > 6.5 && actions.sprint) desired = 'sprint';
    else if (speed > 0.35 && speed < 4.2 && actions.jog) desired = 'jog';
    else if (speed > 0.35 && actions.run) desired = 'run';
    else if (actions.idle) desired = 'idle';
  }

  if (desired && desired !== p.activeGlbKey) {
    const nextAction = actions[desired];
    const prevAction = p.activeGlbKey ? actions[p.activeGlbKey] : undefined;
    if (nextAction) {
      const isOneShot =
        desired === 'kick' || desired === 'pass' || desired === 'slide' || desired === 'throw_in';
      nextAction.reset();
      nextAction.enabled = true;
      nextAction.play();
      if (prevAction && prevAction !== nextAction) {
        nextAction.crossFadeFrom(prevAction, isOneShot ? 0.08 : 0.14, false);
      }
      p.activeGlbKey = desired;
    }
  }

  if (p.activeGlbKey === 'run' || p.activeGlbKey === 'jog' || p.activeGlbKey === 'sprint') {
    const moveAction = actions[p.activeGlbKey];
    if (moveAction) {
      moveAction.setEffectiveTimeScale(Math.max(0.65, Math.min(1.65, speed / 5.5)));
    }
  }

  p.mixer.update(dt);
}

function animateLimbs(p: SimPlayer, speed: number, dt: number, celebrating: boolean, holdingOverhead = false) {
  if (p.mixer) { updateGlbAnimation(p, speed, dt, celebrating, holdingOverhead); return; }

  if (p.hairTailGroup) {
    p.hairTailGroup.rotation.x = -0.25 - Math.min(0.65, speed * 0.08) + Math.sin(p.runPhase * 2.2) * 0.16;
    p.hairTailGroup.rotation.y = Math.sin(p.runPhase * 1.4) * 0.22;
  }

  if (holdingOverhead) {
    p.group.position.y = 0;
    p.leftArm.rotation.x = -2.78;
    p.rightArm.rotation.x = -2.78;
    p.leftArm.rotation.z = 0.18;
    p.rightArm.rotation.z = -0.18;
    p.leftElbow.rotation.x = -0.35;
    p.rightElbow.rotation.x = -0.35;
    p.leftLeg.rotation.x = 0.16;
    p.rightLeg.rotation.x = -0.16;
    p.leftKnee.rotation.x = 0.15;
    p.rightKnee.rotation.x = 0.15;
    p.torso.rotation.x = -0.2;
    p.torso.rotation.y *= 0.85;
    p.headGroup.rotation.x = -0.1;
    return;
  }

  if (p.slideTimer > 0) {
    p.group.position.y = -0.42;
    p.torso.rotation.x = -1.12;
    p.torso.rotation.y = 0.22;
    p.rightLeg.rotation.x = -1.28;
    p.rightKnee.rotation.x = 0.12;
    p.leftLeg.rotation.x = -0.45;
    p.leftKnee.rotation.x = 1.25;
    p.leftArm.rotation.x = 0.55;
    p.leftArm.rotation.z = -0.55;
    p.rightArm.rotation.x = -0.65;
    p.rightArm.rotation.z = 0.45;
    p.headGroup.rotation.x = 0.65;
    return;
  }

  if (celebrating) {
    p.runPhase += dt * 11.5;
    p.group.position.y = Math.abs(Math.sin(p.runPhase)) * 0.45;
    p.leftArm.rotation.x = -2.62;
    p.rightArm.rotation.x = -2.62;
    p.leftElbow.rotation.x = -0.25;
    p.rightElbow.rotation.x = -0.25;
    p.leftLeg.rotation.x = Math.sin(p.runPhase) * 0.28;
    p.rightLeg.rotation.x = -Math.sin(p.runPhase) * 0.28;
    p.leftKnee.rotation.x = Math.max(0, Math.sin(p.runPhase)) * 0.55;
    p.rightKnee.rotation.x = Math.max(0, -Math.sin(p.runPhase)) * 0.55;
    p.torso.rotation.x = -0.14;
    p.torso.rotation.y *= 0.85;
    p.headGroup.rotation.x = -0.18;
    return;
  }

  if (p.kickAnimTimer > 0) {
    p.kickAnimTimer = Math.max(0, p.kickAnimTimer - dt);
    const dur = p.kickPowerFlag ? 0.42 : 0.28;
    const kProg = 1 - p.kickAnimTimer / dur;
    const powerMul = p.kickPowerFlag ? 1.28 : 1.0;
    const swing = kProg < 0.28
      ? Math.sin((kProg / 0.28) * Math.PI * 0.5) * 0.88 * powerMul
      : -Math.sin(((kProg - 0.28) / 0.72) * Math.PI) * 1.38 * powerMul;

    p.rightLeg.rotation.x = swing;
    p.rightKnee.rotation.x = kProg < 0.28 ? 1.15 : 0.14;
    p.leftLeg.rotation.x = 0.28;
    p.leftKnee.rotation.x = 0.26;
    p.torso.rotation.x = kProg < 0.28 ? -0.18 : 0.32 * powerMul;
    p.torso.rotation.y = kProg < 0.28 ? -0.34 : 0.42;
    p.leftArm.rotation.x = -0.85;
    p.leftArm.rotation.z = -0.55;
    p.rightArm.rotation.x = 0.65;
    p.rightArm.rotation.z = 0.35;
    p.leftElbow.rotation.x = -0.7;
    p.rightElbow.rotation.x = -0.55;
    p.headGroup.rotation.y = -p.torso.rotation.y * 0.6;
    p.group.position.y = p.kickPowerFlag ? Math.sin(kProg * Math.PI) * 0.18 : 0;
    return;
  }

  p.group.position.y = 0;
  p.leftArm.rotation.z *= 0.84;
  p.rightArm.rotation.z *= 0.84;
  p.headGroup.rotation.y *= 0.84;
  p.headGroup.rotation.x *= 0.84;

  if (speed > 0.35) {
    p.runPhase += dt * (5.2 + speed * 1.24);
    const stride = Math.min(1.12, speed * 0.148);
    const s = Math.sin(p.runPhase);
    p.leftLeg.rotation.x = s * stride;
    p.rightLeg.rotation.x = -s * stride;
    p.leftKnee.rotation.x = Math.max(0.1, -s * 0.98 + 0.38);
    p.rightKnee.rotation.x = Math.max(0.1, s * 0.98 + 0.38);
    p.leftArm.rotation.x = -s * stride * 0.9;
    p.rightArm.rotation.x = s * stride * 0.9;
    p.leftElbow.rotation.x = -1.25;
    p.rightElbow.rotation.x = -1.25;
    p.torso.rotation.x = Math.min(0.42, speed * 0.048);
    p.torso.rotation.y = p.feintTimer > 0 ? Math.sin(p.feintTimer * 28) * 0.55 : -s * 0.18;
    p.torso.position.y = 0.94 + Math.abs(Math.sin(p.runPhase * 2)) * 0.075;
    p.headGroup.rotation.x = -p.torso.rotation.x * 0.55;
  } else {
    p.leftLeg.rotation.x *= 0.84;
    p.rightLeg.rotation.x *= 0.84;
    p.leftKnee.rotation.x *= 0.84;
    p.rightKnee.rotation.x *= 0.84;
    p.leftArm.rotation.x *= 0.84;
    p.rightArm.rotation.x *= 0.84;
    p.leftElbow.rotation.x = -0.25;
    p.rightElbow.rotation.x = -0.25;
    p.torso.rotation.x *= 0.84;
    p.torso.rotation.y *= 0.84;
    p.torso.position.y = 0.94 + Math.sin(p.runPhase * 0.7) * 0.015;
  }
}

function findBestPassTarget(
  state: ArenaSimState,
  passer: SimPlayer,
  aimX: number,
  aimZ: number,
  preferForward: boolean,
  bigRatio: number,
  maxRange?: number,
): SimPlayer | null {
  const hasAim = Math.hypot(aimX, aimZ) > 0.2;
  const normAimX = hasAim ? aimX / Math.hypot(aimX, aimZ) : passer.team === 'A' ? 1 : -1;
  const normAimZ = hasAim ? aimZ / Math.hypot(aimX, aimZ) : 0;

  let best: SimPlayer | null = null;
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
  state: ArenaSimState,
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
    jurus: state.jurusMeter,
    hasBall: ctrlHasBall,
    teamHasBall,
    shootCharge: manualInput?.shootCharging ? manualInput.shootChargePower : 0,
    isSliding: cp.slideTimer > 0,
    isHolding: Boolean(manualInput?.hold),
    requestPassActive: state.requestPassTimer > 0,
    ballRelAngleDeg: (Math.atan2(dotRight, dotFwd) * 180) / Math.PI,
    ballDistM: bDist,
    isFirstPerson: state.isFirstPerson,
  };
}

function triggerOutRestart(
  state: ArenaSimState,
  kind: 'throw-in' | 'corner' | 'goal-kick',
  team: 'A' | 'B',
  spotX: number,
  spotZ: number,
  result: SimStepResult,
) {
  let taker: SimPlayer | null = null;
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
  state.ballY = state.kind === 'court' ? 0.2 : 0.28;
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
  };

  const ringMat = state.restartRingMesh.material as THREE.MeshBasicMaterial;
  ringMat.color.setHex(
    kind === 'throw-in' ? 0x38bdf8 : kind === 'corner' ? 0xfacc15 : 0x34d399,
  );
  state.restartRingMesh.position.set(spotX, 0.06, spotZ);
  state.restartRingMesh.visible = true;

  result.whistle = true;
  result.restartEvent = { kind, team, spotX, spotZ, isManualTaker };

  const shoutText =
    kind === 'throw-in'
      ? isManualTaker ? 'OUT! Lempar sini!' : 'OUT! Lemparan dalam!'
      : kind === 'corner'
        ? 'Tendangan sudut!'
        : 'Tendangan gawang!';
  result.shout = triggerPlayerShout(state, taker, 'warn', shoutText, true);

  if (kind === 'corner' && team === 'A') {
    result.xpPopups.push({ text: 'Tendangan Sudut!', accent: 'amber' });
  } else if (kind === 'throw-in' && team === 'A') {
    result.xpPopups.push({ text: 'Lemparan ke Dalam', accent: 'sky' });
  }
}

function resetPlayersForKickoff(state: ArenaSimState) {
  for (const p of state.players) {
    p.x = p.homeX;
    p.z = p.homeZ;
    p.vx = 0;
    p.vz = 0;
    p.slideTimer = 0;
    p.feintTimer = 0;
    p.kickAnimTimer = 0;
    p.kickCooldown = 0.35;
    p.facing = p.team === 'A' ? Math.PI / 2 : -Math.PI / 2;
    p.group.position.set(p.x, 0, p.z);
    p.group.rotation.y = p.facing;
  }
}

export function stepArenaSimulation(
  state: ArenaSimState,
  dt: number,
  isLive: boolean,
  manualInput?: ManualControlInput,
): SimStepResult {
  const result: SimStepResult = {
    kicked: false, isPowerShot: false, hitPost: false,
    kickX: 0, kickY: 0, kickZ: 0, kickDirX: 1, kickDirZ: 0,
    ballSpeed: Math.hypot(state.ballVx, state.ballVy, state.ballVz),
    triggerHitStop: 0, sprintDust: [], goal: null, restartEvent: null, whistle: false,
    shout: null, hud: null, xpPopups: [],
  };

  const bigRatio = Math.max(0, Math.min(1, (state.halfW - 22) / 30.5));
  const ballRadius = state.kind === 'court' ? 0.2 : 0.28;
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const emitDust = state.surfaceTheme === 'tanah-merah';
  const useManual = Boolean(
    manualInput?.enabled && isLive &&
    (state.kind === 'football' || state.kind === 'futsal') &&
    state.controlledPlayer,
  );

  const jogSpeed = 6.6 + bigRatio * 0.9;
  const sprintSpeed = 9.0 + bigRatio * 1.8;
  const pressSprintSpeed = 8.6 + bigRatio * 1.3;
  const holdSpeed = 5.0 + bigRatio * 0.4;
  const feintBurstSpeed = 11.4 + bigRatio * 2.0;
  const slideSpeed = 11.6 + bigRatio * 1.6;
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

  const actions = {
    pass: Boolean(manualInput?.passTriggered),
    passIsLob: Boolean(manualInput?.passIsLob),
    through: Boolean(manualInput?.throughTriggered),
    shoot: Boolean(manualInput?.shootTriggered),
    shootPower: manualInput?.shootPowerSnapshot ?? 0.5,
    tackle: Boolean(manualInput?.tackleTriggered),
    requestPass: Boolean(manualInput?.requestPassTriggered),
    feint: Boolean(manualInput?.feintTriggered),
  };
  if (manualInput) {
    manualInput.passTriggered = false;
    manualInput.passIsLob = false;
    manualInput.throughTriggered = false;
    manualInput.shootTriggered = false;
    manualInput.tackleTriggered = false;
    manualInput.requestPassTriggered = false;
    manualInput.feintTriggered = false;
  }

  if (state.lastShoutTimer > 0) state.lastShoutTimer = Math.max(0, state.lastShoutTimer - clampedDt);
  if (state.requestPassTimer > 0) state.requestPassTimer = Math.max(0, state.requestPassTimer - clampedDt);
  if (state.restartGraceTimer > 0) state.restartGraceTimer = Math.max(0, state.restartGraceTimer - clampedDt);
  updateShoutBubbles(state.players, clampedDt);

  if (!isLive) {
    state.restart = null;
    state.goalSide = 0;
    state.activeRingMesh.visible = false;
    state.activeArrowMesh.visible = false;
    state.ballPointerMesh.visible = false;
    state.restartRingMesh.visible = false;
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
      p.group.position.set(p.x, 0, p.z);
      p.group.rotation.y = Math.atan2(state.ballX - p.x, state.ballZ - p.z);
      animateLimbs(p, Math.hypot(p.vx, p.vz), clampedDt, false);
    }

    state.ballMesh.position.set(state.ballX, state.ballY, state.ballZ);
    state.ballMesh.rotation.z -= clampedDt * 1.5;
    state.ballShadow.position.set(state.ballX, 0.03, state.ballZ);
    result.ballSpeed = 0;
    return result;
  }

  if (state.kind === 'court' || state.kind === 'community') {
    state.activeRingMesh.visible = false;
    state.activeArrowMesh.visible = false;
    state.ballPointerMesh.visible = false;
    state.restartRingMesh.visible = false;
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
      p.group.position.set(p.x, 0, p.z);
      p.group.rotation.y = Math.atan2(state.ballX - p.x, state.ballZ - p.z);
      animateLimbs(p, Math.hypot(p.vx, p.vz), clampedDt, false);
    }

    state.ballMesh.position.set(state.ballX, state.ballY, state.ballZ);
    state.ballShadow.position.set(state.ballX, 0.03, state.ballZ);
    result.ballSpeed = state.kind === 'court' ? 12 : 4;
    return result;
  }

  // ===== FASE SELEBRASI GOL (Bola diam/memantul di dalam jaring lalu reset kick-off!) =====
  if (state.celebrationTimer > 0) {
    state.restartRingMesh.visible = false;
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

    state.ballMesh.position.set(state.ballX, state.ballY, state.ballZ);
    state.ballShadow.position.set(state.ballX, 0.03, state.ballZ);
    const hScale = Math.max(0.45, 1 - state.ballY * 0.08);
    state.ballShadow.scale.set(hScale, hScale, 1);

    for (const p of state.players) {
      p.slideTimer = 0;
      const celebrating = state.celebrationTeam !== null && p.team === state.celebrationTeam;
      if (!celebrating) {
        p.vx = (p.homeX - p.x) * 1.4;
        p.vz = (p.homeZ - p.z) * 1.4;
        p.x += p.vx * clampedDt;
        p.z += p.vz * clampedDt;
        p.group.position.set(p.x, 0, p.z);
      }
      animateLimbs(p, celebrating ? 0 : Math.hypot(p.vx, p.vz), clampedDt, celebrating);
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
    return result;
  }

  // ===== FASE RESTART (OUT: Lemparan ke Dalam, Tendangan Sudut, Tendangan Gawang) =====
  if (state.restart) {
    const r = state.restart;
    const taker = r.taker;
    const isManualTaker = Boolean(useManual && state.controlledPlayer === taker);
    state.restartRingMesh.visible = true;
    const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.14;
    state.restartRingMesh.scale.set(pulse, pulse, 1);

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
      taker.group.position.set(taker.x, 0, taker.z);
      taker.group.rotation.y = taker.facing;
      animateLimbs(taker, Math.hypot(taker.vx, taker.vz), clampedDt, false);
    } else {
      r.ready = true;
      taker.vx = 0;
      taker.vz = 0;
      taker.x = txSpot;
      taker.z = tzSpot;
      taker.group.position.set(taker.x, 0, taker.z);

      let aimX = r.team === 'A' ? 1 : -1;
      let aimZ = 0;
      if (r.kind === 'throw-in') {
        aimX = 0;
        aimZ = -Math.sign(r.spotZ);
      } else if (r.kind === 'corner') {
        aimX = -Math.sign(r.spotX) * 0.85;
        aimZ = -Math.sign(r.spotZ) * 0.52;
      } else {
        aimX = r.team === 'A' ? 1 : -1;
        aimZ = -r.spotZ * 0.05;
      }
      taker.facing = Math.atan2(aimX, aimZ);
      taker.group.rotation.y = taker.facing;
      animateLimbs(taker, 0, clampedDt, false, r.kind === 'throw-in');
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
      p.group.position.set(p.x, 0, p.z);
      p.group.rotation.y = p.facing;
      animateLimbs(p, Math.hypot(p.vx, p.vz), clampedDt, false);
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
    state.ballMesh.position.set(state.ballX, state.ballY, state.ballZ);
    state.ballShadow.position.set(state.ballX, 0.03, state.ballZ);
    const sScale = Math.max(0.55, 1 - state.ballY * 0.08);
    state.ballShadow.scale.set(sScale, sScale, 1);

    if (r.ready) {
      r.readyWait += clampedDt;
    }
    r.timer -= clampedDt;

    const manualTrigger = isManualTaker && r.ready && (actions.pass || actions.through || actions.shoot);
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
          dirX = (r.team === 'A' ? 0.35 : -0.35) + (Math.random() - 0.5) * 0.25;
          dirZ = inwardZ;
          const l = Math.hypot(dirX, dirZ);
          dirX /= l; dirZ /= l;
          speed = 13.5;
        }
        if (isManualTaker && manualInput && Math.hypot(manualInput.moveX, manualInput.moveZ) > 0.25) {
          const fx = manualInput.camFwdX;
          const fz = manualInput.camFwdZ;
          const fl = Math.max(0.01, Math.hypot(fx, fz));
          const ux = (-fz / fl) * manualInput.moveX + (fx / fl) * (-manualInput.moveZ);
          const uz = (fx / fl) * manualInput.moveX + (fz / fl) * (-manualInput.moveZ);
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
        const boxTargetX = defendSignX * (state.halfW - (8.5 + Math.random() * 4.5));
        const boxTargetZ = (Math.random() - 0.5) * 11.5;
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
      } else {
        // Goal kick: kiper menendang jauh ke depan
        const targetX = r.team === 'A' ? -state.halfW * 0.1 : state.halfW * 0.1;
        const targetZ = (Math.random() - 0.5) * state.halfD * 0.9;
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
      taker.group.position.set(taker.x, 0, taker.z);
      taker.group.rotation.y = taker.facing;
      taker.kickCooldown = 0.55;

      state.ballVx = dirX * speed;
      state.ballVz = dirZ * speed;
      state.ballVy = vy;
      state.ballSpinCurve = spin;
      state.lastTouchPlayer = taker;
      state.lastTouchTeam = r.team;
      state.restart = null;
      state.restartGraceTimer = 0.35;
      state.restartRingMesh.visible = false;

      result.kickX = state.ballX;
      result.kickY = state.ballY;
      result.kickZ = state.ballZ;
      result.kickDirX = dirX;
      result.kickDirZ = dirZ;
    }

    if (useManual && state.controlledPlayer) {
      state.activeRingMesh.visible = true;
      state.activeRingMesh.position.set(state.controlledPlayer.x, 0.045, state.controlledPlayer.z);
      state.activeArrowMesh.visible = !state.isFirstPerson;
      if (!state.isFirstPerson) {
        state.activeArrowMesh.position.set(
          state.controlledPlayer.x,
          3.08 + Math.sin(performance.now() * 0.008) * 0.14,
          state.controlledPlayer.z,
        );
      }
      state.ballPointerMesh.visible = false;
    } else {
      state.activeRingMesh.visible = false;
      state.activeArrowMesh.visible = false;
      state.ballPointerMesh.visible = false;
    }

    result.ballSpeed = Math.hypot(state.ballVx, state.ballVy, state.ballVz);
    result.hud = buildHudSnapshot(state, manualInput, false, r.team === 'A');
    return result;
  }

  state.restartRingMesh.visible = false;

  // ===== PERMAINAN AKTIF =====
  let closestA: SimPlayer | null = null;
  let minDistA = Infinity;
  let closestB: SimPlayer | null = null;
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

  const ctrl = useManual ? state.controlledPlayer : null;
  const ctrlBallDist = ctrl ? Math.hypot(state.ballX - ctrl.x, state.ballZ - ctrl.z) : 99;
  const ctrlHasBall = Boolean(ctrl && ctrlBallDist < 1.65 && state.ballY < 1.9 && ctrl.kickCooldown <= 0.15);
  const teamHasBall = ctrlHasBall || (minDistA < 2.2 && minDistA + 0.35 < minDistB);

  if (useManual && ctrl && actions.requestPass && !ctrlHasBall) {
    state.requestPassTimer = 3.2;
    result.shout = triggerPlayerShout(state, ctrl, 'pass', undefined, true);
    result.xpPopups.push({ text: 'Minta Oper!', accent: 'amber' });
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
        result.shout = triggerPlayerShout(state, teammate, 'dribble_long');
        state.dribbleHoldTime = 0; state.consecutiveTouchCount = 0;
      } else if (nearestOpp && teammate && Math.random() < 0.08) {
        result.shout = triggerPlayerShout(state, teammate, 'warn');
      }
    }
  }

  for (const p of state.players) {
    const isManualPlayer = Boolean(ctrl && p === ctrl && manualInput);

    if (isManualPlayer && manualInput) {
      const rawJoyX = manualInput.moveX;
      const rawJoyZ = manualInput.moveZ;
      const joyMag = Math.min(1, Math.hypot(rawJoyX, rawJoyZ));

      const rawFwdX = manualInput.camFwdX;
      const rawFwdZ = manualInput.camFwdZ;
      const fwdLen = Math.hypot(rawFwdX, rawFwdZ);
      const fwdX = fwdLen > 0.01 ? rawFwdX / fwdLen : 0;
      const fwdZ = fwdLen > 0.01 ? rawFwdZ / fwdLen : -1;
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const worldInX = rightX * rawJoyX + fwdX * (-rawJoyZ);
      const worldInZ = rightZ * rawJoyX + fwdZ * (-rawJoyZ);

      const wantSprint = manualInput.sprint && p.stamina > 8;
      const isHolding = manualInput.hold;

      if (wantSprint && (joyMag > 0.12 || (!ctrlHasBall && isHolding))) {
        p.stamina = Math.max(0, p.stamina - staminaDrain * clampedDt);
      } else if (p.slideTimer > 0) {
        p.stamina = Math.max(0, p.stamina - 16 * clampedDt);
      } else {
        p.stamina = Math.min(100, p.stamina + (joyMag > 0.1 ? staminaRegenMove : staminaRegenIdle) * clampedDt);
      }

      if (actions.feint && hasCanFeint(p) && ctrlHasBall) {
        const dirX = joyMag > 0.12 ? worldInX / joyMag : Math.sin(p.facing);
        const dirZ = joyMag > 0.12 ? worldInZ / joyMag : Math.cos(p.facing);
        p.vx = dirX * feintBurstSpeed; p.vz = dirZ * feintBurstSpeed;
        p.feintTimer = 0.28; p.feintCooldown = 0.9;
        p.stamina = Math.max(0, p.stamina - 10);
        state.jurusMeter = Math.min(100, state.jurusMeter + 7);
        state.manualGocekCount += 1;
        state.ballVx = dirX * (9.8 + bigRatio * 1.8); state.ballVz = dirZ * (9.8 + bigRatio * 1.8); state.ballVy = 0.6;
        result.xpPopups.push({ text: '+5 XP Gocek!', accent: 'amber' });

        if (state.manualGocekCount >= 3) {
          const mate = state.players.find((m) => m.team === 'A' && m !== p && m.role !== 'kiper');
          if (mate) result.shout = triggerPlayerShout(state, mate, 'dribble_long', undefined, true);
          state.manualGocekCount = 0;
        }
      }

      if (actions.tackle && !ctrlHasBall && p.slideTimer <= 0 && p.stamina >= 15) {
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
        p.group.rotation.y = p.facing;
      }

      if (p.slideTimer > 0) {
        p.vx *= Math.pow(0.24, clampedDt);
        p.vz *= Math.pow(0.24, clampedDt);
        if (emitDust && p.dustCooldown <= 0) { result.sprintDust.push({ x: p.x, z: p.z }); p.dustCooldown = 0.06; }
        const bd = Math.hypot(state.ballX - p.x, state.ballZ - p.z);
        if (bd < 1.55 && p.kickCooldown <= 0 && state.ballY < 1.6) {
          state.ballVx = p.slideDirX * (10.5 + bigRatio * 2.5) + (Math.random() - 0.5) * 2;
          state.ballVz = p.slideDirZ * (10.5 + bigRatio * 2.5) + (Math.random() - 0.5) * 2;
          state.ballVy = 1.4; p.kickCooldown = 0.42;
          state.lastTouchPlayer = p; state.lastTouchTeam = 'A';
          state.jurusMeter = Math.min(100, state.jurusMeter + 12);
          result.kicked = true; result.kickX = state.ballX; result.kickY = 0.35; result.kickZ = state.ballZ;
          result.kickDirX = p.slideDirX; result.kickDirZ = p.slideDirZ;
          result.xpPopups.push({ text: '+6 XP Rebut Bola!', accent: 'emerald' });
          const tackledOpp = state.players.find((m) => m.team === 'B' && Math.hypot(m.x - p.x, m.z - p.z) < 2.2);
          if (tackledOpp) { tackledOpp.kickCooldown = 0.85; result.shout = triggerPlayerShout(state, tackledOpp, 'ouch', undefined, true); }
        }
      } else if (!ctrlHasBall && isHolding) {
        const dx = state.ballX - p.x;
        const dz = state.ballZ - p.z;
        const dist = Math.max(0.01, Math.hypot(dx, dz));
        const pressSpd = wantSprint ? pressSprintSpeed : jogSpeed;
        p.vx += ((dx / dist) * Math.min(pressSpd, dist * 4.5) - p.vx) * Math.min(1, clampedDt * 9);
        p.vz += ((dz / dist) * Math.min(pressSpd, dist * 4.5) - p.vz) * Math.min(1, clampedDt * 9);
      } else {
        const baseSpd = isHolding && ctrlHasBall ? holdSpeed : wantSprint ? sprintSpeed : jogSpeed;
        const boost = p.feintTimer > 0 ? 1.32 : 1.0;
        p.vx += (worldInX * baseSpd * boost - p.vx) * Math.min(1, clampedDt * 11);
        p.vz += (worldInZ * baseSpd * boost - p.vz) * Math.min(1, clampedDt * 11);
      }

      p.x = Math.max(-state.halfW + 0.6, Math.min(state.halfW - 0.6, p.x + p.vx * clampedDt));
      p.z = Math.max(-state.halfD + 0.6, Math.min(state.halfD - 0.6, p.z + p.vz * clampedDt));
      p.group.position.set(p.x, 0, p.z);

      const spd = Math.hypot(p.vx, p.vz);
      if (spd > 0.28 && p.slideTimer <= 0) {
        const desiredFacing = Math.atan2(p.vx, p.vz);
        p.facing = lerpAngle(p.facing, desiredFacing, clampedDt * 14);
        p.group.rotation.y = p.facing;
      } else if (joyMag > 0.1 && p.slideTimer <= 0) {
        const desiredFacing = Math.atan2(worldInX, worldInZ);
        p.facing = lerpAngle(p.facing, desiredFacing, clampedDt * 10);
        p.group.rotation.y = p.facing;
      }

      if (emitDust && spd > 4.8 && p.dustCooldown <= 0) {
        result.sprintDust.push({ x: p.x - (p.vx / spd) * 0.38, z: p.z - (p.vz / spd) * 0.38 });
        p.dustCooldown = 0.16;
      }

      animateLimbs(p, spd, clampedDt, false);

      const bDist = Math.hypot(state.ballX - p.x, state.ballZ - p.z);
      if (bDist < 1.65 && state.ballY < 1.95 && p.kickCooldown <= 0 && p.slideTimer <= 0) {
        const aimX = joyMag > 0.15 ? worldInX : Math.sin(p.facing);
        const aimZ = joyMag > 0.15 ? worldInZ : Math.cos(p.facing);

        if (actions.shoot) {
          const isJurus = state.jurusMeter >= 100;
          const pwr = isJurus ? 1.0 : actions.shootPower;
          const oppGoalX = state.halfW;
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
          p.facing = Math.atan2(result.kickDirX, result.kickDirZ); p.group.rotation.y = p.facing;
          state.lastTouchPlayer = p; state.lastTouchTeam = 'A'; state.manualGocekCount = 0;

          if (isJurus) {
            state.jurusMeter = 0;
            result.xpPopups.push({ text: '+15 XP TENDANGAN JURUS!', accent: 'rose' });
            result.shout = triggerPlayerShout(state, p, 'power_shot', 'Rasakan Tendangan Jurus!', true);
          } else {
            state.jurusMeter = Math.min(100, state.jurusMeter + 11);
            result.xpPopups.push({ text: '+8 XP Tendangan', accent: 'amber' });
            if (isPower) result.shout = triggerPlayerShout(state, p, 'power_shot');
          }
        } else if (actions.pass || actions.through) {
          const isThrough = actions.through;
          const isLob = actions.passIsLob;
          const mate = findBestPassTarget(state, p, aimX, aimZ, isThrough, bigRatio);
          let dirX = aimX; let dirZ = aimZ;
          let passDist = 18;
          let passSpeed = isThrough ? 16.2 + bigRatio * 7.2 : isLob ? 14.5 + bigRatio * 7.5 : 13.8 + bigRatio * 5.2;

          if (mate) {
            const leadBase = Math.min(6.5, Math.max(3.2, state.halfW * 0.11));
            const leadX = isThrough ? mate.x + leadBase + mate.vx * 0.45 : mate.x + mate.vx * 0.2;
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
          p.facing = Math.atan2(dirX, dirZ); p.group.rotation.y = p.facing;
          state.lastTouchPlayer = p; state.lastTouchTeam = 'A'; state.manualGocekCount = 0;
          state.jurusMeter = Math.min(100, state.jurusMeter + (isThrough ? 9 : 7));
          result.xpPopups.push({
            text: isThrough ? '+4 XP Terobos' : isLob ? '+4 XP Umpan Lambung' : '+3 XP Operan',
            accent: 'sky',
          });
          if (mate && Math.random() < 0.55) result.shout = triggerPlayerShout(state, mate, 'pass');
        } else {
          const holdTight = isHolding ? 0.65 : state.isFirstPerson ? 1.24 : 0.88;
          const frontX = p.x + Math.sin(p.facing) * holdTight;
          const frontZ = p.z + Math.cos(p.facing) * holdTight;
          const pull = isHolding ? 16 : 11;
          state.ballVx += (frontX - state.ballX) * pull * clampedDt * 8;
          state.ballVz += (frontZ - state.ballZ) * pull * clampedDt * 8;
          const maxDribbleSpd = spd + 2.4;
          const currBallSpd = Math.hypot(state.ballVx, state.ballVz);
          if (currBallSpd > maxDribbleSpd) {
            state.ballVx = (state.ballVx / currBallSpd) * maxDribbleSpd;
            state.ballVz = (state.ballVz / currBallSpd) * maxDribbleSpd;
          }
          if (state.lastTouchTeam === 'B') {
            state.jurusMeter = Math.min(100, state.jurusMeter + 10);
            result.xpPopups.push({ text: '+6 XP Rebut Bola', accent: 'emerald' });
          }
          state.lastTouchPlayer = p; state.lastTouchTeam = 'A'; state.consecutiveTouchPlayer = p;
        }
      }
      continue;
    }

    // --- PERGERAKAN AI ---
    let targetX = p.homeX; let targetZ = p.homeZ; let maxSpeed = 5.5 + bigRatio * 1.4;
    if (p.role === 'kiper') {
      targetX = p.homeX;
      targetZ = Math.max(-state.goalHalfW * 0.88, Math.min(state.goalHalfW * 0.88, state.ballZ * 0.65));
      maxSpeed = 6.2 + bigRatio * 1.2;
    } else if (p === closestA && (!useManual || !ctrlHasBall)) {
      targetX = state.ballX; targetZ = state.ballZ; maxSpeed = 7.3 + bigRatio * 1.3;
    } else if (p === closestB) {
      targetX = state.ballX; targetZ = state.ballZ; maxSpeed = useManual ? 6.5 + bigRatio * 1.5 : 7.5 + bigRatio * 1.2;
    } else if (useManual && p.team === 'A') {
      const pushForward = teamHasBall ? state.halfW * 0.22 : -state.halfW * 0.08;
      targetX = Math.max(-state.halfW + 3, Math.min(state.halfW - 4, p.homeX * 0.72 + state.ballX * 0.42 + pushForward));
      targetZ = Math.max(-state.halfD + 2.5, Math.min(state.halfD - 2.5, p.homeZ * 0.8 + state.ballZ * 0.28));
      maxSpeed = 6.2 + bigRatio * 1.3;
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
    p.group.position.set(p.x, 0, p.z);

    const speed = Math.hypot(p.vx, p.vz);
    if (speed > 0.45) { p.facing = Math.atan2(p.vx, p.vz); p.group.rotation.y = p.facing; }
    else { p.group.rotation.y = Math.atan2(state.ballX - p.x, state.ballZ - p.z); }

    if (emitDust && speed > 4.4 && p.dustCooldown <= 0) {
      result.sprintDust.push({ x: p.x - (p.vx / speed) * 0.38, z: p.z - (p.vz / speed) * 0.38 });
      p.dustCooldown = 0.2 + Math.random() * 0.14;
    }

    animateLimbs(p, speed, clampedDt, false);

    if (p.team !== 'REF' && p.kickCooldown <= 0 && state.ballY < 2.1) {
      const bd = Math.hypot(state.ballX - p.x, state.ballZ - p.z);
      const reach = p.role === 'kiper' ? 1.48 : 1.08;
      const shielded = p.team === 'B' && ctrlHasBall && Boolean(manualInput?.hold) && Math.random() < 0.72;

      if (bd < reach && !shielded) {
        const oppGoalX = p.team === 'A' ? state.halfW : -state.halfW;
        const distToGoal = Math.hypot(oppGoalX - p.x, p.z);
        const dirGoalX = (oppGoalX - p.x) / Math.max(0.1, distToGoal);

        if (state.consecutiveTouchPlayer === p) state.consecutiveTouchCount += 1;
        else { state.consecutiveTouchPlayer = p; state.consecutiveTouchCount = 1; state.dribbleHoldTime = 0; }

        let isPowerShot = false;
        let shoutCandidate: { speaker: SimPlayer; cat: ShoutCategory } | null = null;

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
          if (incomingSpd > 24 && Math.random() < 0.26) {
            state.ballVx = -dirGoalX * (8.5 + Math.random() * 4);
            state.ballVz = (Math.random() > 0.5 ? 1 : -1) * (13 + Math.random() * 5);
            state.ballVy = 2.6 + Math.random() * 2.2;
            state.ballSpinCurve = 0;
          } else {
            state.ballVx = dirGoalX * (18.5 + bigRatio * 7.5 + Math.random() * (5.0 + bigRatio * 2.5));
            state.ballVy = 5.4 + bigRatio * 2.2 + Math.random() * 2.6;
            state.ballVz = (Math.random() - 0.5) * (9.5 + bigRatio * 4.0);
            state.ballSpinCurve = (Math.random() - 0.5) * 2.2;
          }
          isPowerShot = true;
        } else if (distToGoal < shootRange && Math.random() < 0.54) {
          // Sedikit sebaran agar tembakan bisa gol, kena tiang, atau melenceng (tendangan gawang)
          const aimZ = (Math.random() - 0.5) * (state.goalHalfW * 2.25);
          const aimLen = Math.hypot(oppGoalX - p.x, aimZ - p.z);
          const power = 20.5 + bigRatio * 7.0 + Math.random() * (6.0 + bigRatio * 2.5);
          state.ballVx = ((oppGoalX - p.x) / aimLen) * power;
          state.ballVz = ((aimZ - p.z) / aimLen) * power;
          state.ballVy = 1.8 + Math.random() * (2.6 + bigRatio * 1.1);
          state.ballSpinCurve = (Math.random() > 0.5 ? 1 : -1) * (3.6 + Math.random() * 4.0);
          isPowerShot = true;
          shoutCandidate = { speaker: p, cat: 'power_shot' };
        } else if (Math.random() < 0.4) {
          const targetTeammate = findBestPassTarget(
            state, p, dirGoalX, 0, true, bigRatio, Math.max(18, state.halfW * 0.7),
          );
          if (targetTeammate) {
            const passDx = targetTeammate.x - p.x; const passDz = targetTeammate.z - p.z;
            const passLen = Math.max(0.1, Math.hypot(passDx, passDz));
            const passPow = Math.min(passMax, Math.max(passMin, passBase + passLen * passPerM));
            state.ballVx = (passDx / passLen) * passPow;
            state.ballVz = (passDz / passLen) * passPow;
            state.ballVy = passLen > 24 ? Math.min(lobMaxVy, lobBaseVy + passLen * 0.08) : 1.2 + Math.random() * 1.4;
            state.ballSpinCurve = 0;
            shoutCandidate = { speaker: targetTeammate, cat: 'pass' };
          } else {
            state.ballVx = dirGoalX * (13.5 + bigRatio * 4.5);
            state.ballVz = (Math.random() - 0.5) * 6.5 - Math.sign(p.z) * (Math.abs(p.z) > state.halfD - 4 ? 3.5 : 0);
            state.ballVy = 1.2; state.ballSpinCurve = 0;
          }
        } else {
          // Dribble AI dijaga agak masuk bila sudah terlalu mepet garis samping
          const pullIn = Math.abs(p.z) > state.halfD - 3.5 ? -Math.sign(p.z) * 2.2 : 0;
          state.ballVx = dirGoalX * (9.2 + bigRatio * 3.0) + (Math.random() - 0.5) * 2.2;
          state.ballVz = (Math.random() - 0.5) * 4.0 + pullIn - p.z * 0.06;
          state.ballVy = 0.4; state.ballSpinCurve = 0;
        }

        const shotLen = Math.max(0.01, Math.hypot(state.ballVx, state.ballVz));
        result.kicked = true; result.isPowerShot = isPowerShot;
        result.kickX = state.ballX; result.kickY = Math.max(0.32, state.ballY); result.kickZ = state.ballZ;
        result.kickDirX = state.ballVx / shotLen; result.kickDirZ = state.ballVz / shotLen;
        result.triggerHitStop = isPowerShot ? 0.048 : 0;

        p.kickCooldown = isPowerShot ? 0.55 : 0.46; p.kickAnimTimer = isPowerShot ? 0.42 : 0.28;
        p.kickPowerFlag = isPowerShot; p.group.rotation.y = Math.atan2(result.kickDirX, result.kickDirZ);

        const bumpedOpp = state.players.find((m) => m.team !== 'REF' && m.team !== p.team && Math.hypot(m.x - p.x, m.z - p.z) < 1.25);
        if (bumpedOpp && !result.shout && Math.random() < 0.6) result.shout = triggerPlayerShout(state, bumpedOpp, 'ouch');
        else if (shoutCandidate && !result.shout && Math.random() < 0.58) result.shout = triggerPlayerShout(state, shoutCandidate.speaker, shoutCandidate.cat);

        state.lastTouchPlayer = p; state.lastTouchTeam = p.team === 'B' ? 'B' : 'A';
      }
    }
  }

  // Indikator pemain aktif & arah bola
  if (useManual && state.controlledPlayer) {
    const c = state.controlledPlayer;
    state.activeRingMesh.visible = true;
    state.activeRingMesh.position.set(c.x, 0.045, c.z);
    state.activeArrowMesh.visible = !state.isFirstPerson;
    if (!state.isFirstPerson) {
      state.activeArrowMesh.position.set(c.x, 3.08 + Math.sin(performance.now() * 0.008) * 0.14, c.z);
      state.activeArrowMesh.rotation.y += clampedDt * 3.2;
    }

    const bdx = state.ballX - c.x;
    const bdz = state.ballZ - c.z;
    const bdist = Math.hypot(bdx, bdz);
    if (bdist > 3.2) {
      state.ballPointerMesh.visible = true;
      const nx = bdx / bdist; const nz = bdz / bdist;
      state.ballPointerMesh.position.set(c.x + nx * 1.32, 0.18, c.z + nz * 1.32);
      state.ballPointerMesh.rotation.y = Math.atan2(nx, nz);
    } else {
      state.ballPointerMesh.visible = false;
    }
  } else {
    state.activeRingMesh.visible = false;
    state.activeArrowMesh.visible = false;
    state.ballPointerMesh.visible = false;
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
                result.shout = triggerPlayerShout(state, state.lastTouchPlayer, 'post', 'Aduh, kena tiang!', true);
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
              result.shout = triggerPlayerShout(state, state.lastTouchPlayer, 'post', 'Kena mistar!', true);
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
          result.shout = triggerPlayerShout(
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

  state.ballMesh.position.set(state.ballX, state.ballY, state.ballZ);
  state.ballMesh.rotation.z -= state.ballVx * clampedDt * 1.45;
  state.ballMesh.rotation.x += state.ballVz * clampedDt * 1.45;
  const hScale = Math.max(0.45, 1 - state.ballY * 0.08);
  state.ballShadow.position.set(state.ballX, 0.03, state.ballZ);
  state.ballShadow.scale.set(hScale, hScale, 1);

  result.ballSpeed = Math.hypot(state.ballVx, state.ballVy, state.ballVz);
  result.hud = buildHudSnapshot(state, manualInput, ctrlHasBall, teamHasBall);
  return result;
}

function hasCanFeint(p: SimPlayer) {
  return p.feintCooldown <= 0 && p.slideTimer <= 0 && p.stamina >= 12;
}