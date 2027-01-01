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
import type { ManualControlInput } from './VirtualGamepad';
import type { ParticipantTicket } from '../../types/mabar';
import {
  createMatchCore,
  normalizeAngle,
  lerpAngle,
  stepMatchCore,
  type CoreActiveRestart,
  type CoreMatchState,
  type CoreMatchSnapshot,
  type CorePlayerHudExtra,
  type CorePlayerState,
  type CoreShoutRequest,
  type CoreStepResult,
  type GoalEvent,
  type RestartEvent,
  type ShoutEvent,
} from '../../shared/matchCore/index.ts';

export type { GoalEvent, RestartEvent, ShoutEvent };
export type SimStepResult = CoreStepResult;

export interface SimPlayer extends CorePlayerState {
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
}

interface CachedBubble {
  tex: THREE.CanvasTexture;
  aspect: number;
}

interface ActiveRestart extends Omit<CoreActiveRestart, 'taker'> {
  taker: SimPlayer;
}

export interface ArenaSimState {
  core: CoreMatchState;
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
  dispose: () => void;
}

const SKIN_HEX = ['#d69d75', '#ba7f54', '#e3b38d', '#9e6944'];
const HAIR_COLORS = [0x18141a, 0x7a4720, 0x261d17, 0x1e2840, 0x9b6430];
const EYE_HEX = ['#2563eb', '#92400e', '#1e293b', '#047857', '#7c2d12'];

function renderPlayerShout(state: ArenaSimState, req: CoreShoutRequest) {
  const player = state.players[req.playerIndex];
  if (!player) return;
  const bubble = getOrCreateShoutBubble(state.shoutBubbleCache, req.text, player.team);

  const mat = player.shoutSprite.material as THREE.SpriteMaterial;
  mat.map = bubble.tex;
  mat.opacity = 1;
  mat.needsUpdate = true;

  const h = req.category === 'goal' ? 0.94 : 0.78;
  player.shoutBaseScaleY = h;
  player.shoutBaseScaleX = Math.min(4.2, h * bubble.aspect);
  player.shoutSprite.scale.set(player.shoutBaseScaleX * 0.4, player.shoutBaseScaleY * 0.4, 1);
  player.shoutSprite.visible = !(state.isFirstPerson && player === state.controlledPlayer);
  player.shoutMaxDuration = req.category === 'goal' ? 2.6 : 2.1;
  player.shoutTimer = player.shoutMaxDuration;
}

export function setFirstPersonVisibility(state: ArenaSimState, enabled: boolean) {
  if (state.isFirstPerson === enabled) return;
  state.isFirstPerson = enabled;
  state.core.isFirstPerson = enabled;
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
  role: 'kiper' | 'inti' | 'ref';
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
    const shortsHexVal = team === 'REF' ? 0x111827 : role === 'kiper' ? (team === 'A' ? 0x0f172a : 0x1e1b4b) : team === 'A' ? 0xf8fafc : 0x0f172a;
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
  const shortsHex = team === 'REF' ? 0x111827 : role === 'kiper' ? (team === 'A' ? 0x0f172a : 0x1e1b4b) : team === 'A' ? 0xf8fafc : 0x0f172a;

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
  seed?: number;
}): ArenaSimState {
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
    castShadows,
    customTemplate = null,
    seed,
  } = params;

  const core = createMatchCore({
    maxSlots,
    approvedTickets,
    myTicketCode,
    halfW,
    halfD,
    goalHalfW,
    goalHeight,
    kind,
    surfaceTheme,
    seed,
  });

  const group = new THREE.Group();
  const shadowTex = createContactShadowTexture();
  const toonKit = createAnimeToonKit({
    enableOutline: castShadows,
    sunPosition: new THREE.Vector3(
      -Math.max(48, halfW * 1.15),
      Math.max(24, halfW * 0.55),
      -Math.max(40, halfD * 1.4),
    ),
    rimHex: surfaceTheme === 'tanah-merah' ? 0xffd07a : 0xffdf9e,
  });

  const rigCache = createPlayerRigCache(toonKit, shadowTex);
  const shoutBubbleCache = new Map<string, CachedBubble>();
  const players: SimPlayer[] = [];

  const teamAHex = surfaceTheme === 'tanah-merah' ? '#dc2626' : '#f97316';
  const teamBHex = surfaceTheme === 'tanah-merah' ? '#1d4ed8' : '#0ea5e9';
  const isBarefoot = kind === 'football' && surfaceTheme === 'tanah-merah';

  for (const cp of core.players) {
    const team: 'A' | 'B' = cp.team === 'B' ? 'B' : 'A';
    const role: 'kiper' | 'inti' = cp.role === 'kiper' ? 'kiper' : 'inti';
    const isAutoGK = role === 'kiper';
    const i = cp.slotIndex;
    const botOffset = cp.botOffset;
    const firstName = cp.name.split(' ')[0] || cp.name;
    const label = isAutoGK
      ? 'GK'
      : cp.isMe
        ? `ANDA #${cp.jerseyNumber}`
        : !cp.isBot
          ? `#${cp.jerseyNumber} ${firstName}`
          : `#${cp.jerseyNumber} ${cp.name}`;
    const jerseyHexStr = isAutoGK
      ? team === 'A'
        ? '#4ade80'
        : '#a855f7'
      : team === 'A'
        ? teamAHex
        : teamBHex;
    const accentHexStr = isAutoGK ? '#facc15' : team === 'A' ? '#facc15' : '#38bdf8';

    const rig = buildPlayerRig({
      team,
      role,
      label,
      jerseyNumber: cp.jerseyNumber,
      isMe: cp.isMe,
      isBot: cp.isBot,
      barefoot: isBarefoot,
      skinStr: SKIN_HEX[(i + (team === 'B' ? 2 : 0)) % SKIN_HEX.length],
      hairHex: HAIR_COLORS[(i + botOffset) % HAIR_COLORS.length],
      eyeStr: EYE_HEX[(i + (team === 'A' ? 0 : 2)) % EYE_HEX.length],
      styleVariant: i + (team === 'B' ? 2 : 0),
      jerseyHexStr,
      trimHexStr: isAutoGK && team === 'A' ? '#0f172a' : '#ffffff',
      accentHexStr,
      toonKit,
      shadowTex,
      castShadows,
      customTemplate,
      rigCache,
    });

    rig.group.position.set(cp.x, 0, cp.z);
    rig.group.rotation.y = cp.facing;
    group.add(rig.group);

    players.push({
      ...cp,
      ...rig,
    });
  }

  const controlledPlayer = core.controlledPlayer
    ? (players[core.controlledPlayer.index] ?? null)
    : null;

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

  const ballRadius = kind === 'court' ? 0.2 : 0.21;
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
    core,
    group,
    toonKit,
    players,
    controlledPlayer,
    activeRingMesh,
    activeArrowMesh,
    ballPointerMesh,
    restartRingMesh,
    povDirX: controlledPlayer?.team === 'B' ? -1 : 1,
    povDirZ: 0,
    povLastMs: 0,
    isFirstPerson: false,
    jurusMeter: core.jurusMeter,
    manualGocekCount: core.manualGocekCount,
    requestPassTimer: core.requestPassTimer,
    ballMesh,
    ballShadow,
    ballX: core.ballX,
    ballY: core.ballY,
    ballZ: core.ballZ,
    ballVx: core.ballVx,
    ballVy: core.ballVy,
    ballVz: core.ballVz,
    ballSpinCurve: core.ballSpinCurve,
    lastTouchTeam: core.lastTouchTeam,
    lastTouchPlayer: null,
    consecutiveTouchPlayer: null,
    consecutiveTouchCount: 0,
    dribbleHoldTime: 0,
    lastShoutTimer: core.lastShoutTimer,
    shoutBubbleCache,
    celebrationTimer: 0,
    celebrationTeam: null,
    goalSide: 0,
    restart: null,
    foulCooldown: core.foulCooldown,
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
    const dur = p.kickPowerFlag ? 0.42 : 0.28;
    const kProg = Math.max(0, Math.min(1, 1 - p.kickAnimTimer / dur));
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
    p.runPhase += dt * (4.2 + speed * 1.42);
    const stride = Math.min(1.18, 0.28 + speed * 0.11);
    const s = Math.sin(p.runPhase);
    const c = Math.cos(p.runPhase);
    p.leftLeg.rotation.x = s * stride;
    p.rightLeg.rotation.x = -s * stride;
    // Lutut menekuk tajam saat mengayun maju (recovery), lurus saat menapak & mendorong
    p.leftKnee.rotation.x = 0.16 + Math.max(0, -c) * 1.02 + Math.max(0, s) * 0.16;
    p.rightKnee.rotation.x = 0.16 + Math.max(0, c) * 1.02 + Math.max(0, -s) * 0.16;
    p.leftArm.rotation.x = -s * stride * 0.85;
    p.rightArm.rotation.x = s * stride * 0.85;
    p.leftElbow.rotation.x = -1.18;
    p.rightElbow.rotation.x = -1.18;
    p.torso.rotation.x = Math.min(0.38, speed * 0.042);
    p.torso.rotation.y = p.feintTimer > 0 ? Math.sin(p.feintTimer * 28) * 0.55 : -s * 0.14;
    // 2 pantulan per siklus langkah (seirama kaki kiri & kanan), tidak getar 4x
    p.torso.position.y = 0.93 + Math.abs(s) * 0.045;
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


function syncVisualsFromCore(state: ArenaSimState, frameDt: number) {
  const { core } = state;
  const clampedFrameDt = Math.min(0.05, Math.max(0.001, frameDt));

  // Sinkronkan kinematika pemain & animasi visual
  for (let i = 0; i < core.players.length; i += 1) {
    const cp = core.players[i];
    const vp = state.players[i];
    if (!vp) continue;
    vp.x = cp.x;
    vp.z = cp.z;
    vp.vx = cp.vx;
    vp.vz = cp.vz;
    vp.facing = cp.facing;
    vp.stamina = cp.stamina;
    vp.kickCooldown = cp.kickCooldown;
    vp.kickAnimTimer = cp.kickAnimTimer;
    vp.kickPowerFlag = cp.kickPowerFlag;
    vp.slideTimer = cp.slideTimer;
    vp.slideDirX = cp.slideDirX;
    vp.slideDirZ = cp.slideDirZ;
    vp.feintTimer = cp.feintTimer;
    vp.feintCooldown = cp.feintCooldown;
    vp.dustCooldown = cp.dustCooldown;
    vp.animSpeed = cp.animSpeed;
    const isCelebrating = core.celebrationTimer > 0 && cp.animCelebrating;
    const isThrowIn = Boolean(core.restart) && cp.animThrowIn;
    vp.animCelebrating = isCelebrating;
    vp.animThrowIn = isThrowIn;

    vp.group.position.set(cp.x, 0, cp.z);
    vp.group.rotation.y = cp.facing;
    animateLimbs(vp, cp.animSpeed, clampedFrameDt, isCelebrating, isThrowIn);
  }

  // Sinkronkan properti ringkas agar Arena3DKampung tetap kompatibel 100%
  state.controlledPlayer = core.controlledPlayer
    ? (state.players[core.controlledPlayer.index] ?? null)
    : null;
  state.jurusMeter = core.jurusMeter;
  state.manualGocekCount = core.manualGocekCount;
  state.requestPassTimer = core.requestPassTimer;
  state.ballX = core.ballX;
  state.ballY = core.ballY;
  state.ballZ = core.ballZ;
  state.ballVx = core.ballVx;
  state.ballVy = core.ballVy;
  state.ballVz = core.ballVz;
  state.ballSpinCurve = core.ballSpinCurve;
  state.lastTouchTeam = core.lastTouchTeam;
  state.lastTouchPlayer = core.lastTouchPlayer
    ? (state.players[core.lastTouchPlayer.index] ?? null)
    : null;
  state.consecutiveTouchPlayer = core.consecutiveTouchPlayer
    ? (state.players[core.consecutiveTouchPlayer.index] ?? null)
    : null;
  state.consecutiveTouchCount = core.consecutiveTouchCount;
  state.dribbleHoldTime = core.dribbleHoldTime;
  state.lastShoutTimer = core.lastShoutTimer;
  state.celebrationTimer = core.celebrationTimer;
  state.celebrationTeam = core.celebrationTeam;
  state.goalSide = core.goalSide;
  state.foulCooldown = core.foulCooldown;
  state.restartGraceTimer = core.restartGraceTimer;
  state.warmupTimer = core.warmupTimer;
  state.simScoreA = core.simScoreA;
  state.simScoreB = core.simScoreB;
  state.restart = core.restart
    ? {
        ...core.restart,
        taker: state.players[core.restart.taker.index] ?? state.players[0],
      }
    : null;

  // Sinkronkan bola & bayangan
  state.ballMesh.position.set(core.ballX, core.ballY, core.ballZ);
  state.ballMesh.rotation.x = core.ballRotX;
  state.ballMesh.rotation.z = core.ballRotZ;
  state.ballShadow.position.set(core.ballX, 0.03, core.ballZ);
  const hScale = Math.max(0.45, 1 - core.ballY * 0.08);
  state.ballShadow.scale.set(hScale, hScale, 1);

  // Sinkronkan cincin restart
  if (core.restart) {
    const ringMat = state.restartRingMesh.material as THREE.MeshBasicMaterial;
    ringMat.color.setHex(core.restart.kind === 'free-kick' ? 0xf43f5e : core.restart.kind === 'throw-in' ? 0x38bdf8 : core.restart.kind === 'corner' ? 0xfacc15 : 0x34d399,);
    state.restartRingMesh.position.set(core.restart.spotX, 0.06, core.restart.spotZ);
    state.restartRingMesh.visible = true;
    const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.14;
    state.restartRingMesh.scale.set(pulse, pulse, 1);
  } else {
    state.restartRingMesh.visible = false;
  }

  // Sinkronkan indikator pemain aktif & panah arah bola
  if (core.showActiveRing && state.controlledPlayer) {
    const c = state.controlledPlayer;
    state.activeRingMesh.visible = true;
    state.activeRingMesh.position.set(c.x, 0.045, c.z);
    state.activeArrowMesh.visible = !state.isFirstPerson;
    if (!state.isFirstPerson) {
      state.activeArrowMesh.position.set(
        c.x,
        3.08 + Math.sin(performance.now() * 0.008) * 0.14,
        c.z,
      );
      state.activeArrowMesh.rotation.y += clampedFrameDt * 3.2;
    }
    if (core.showBallPointer) {
      const dx = core.ballX - c.x;
      const dz = core.ballZ - c.z;
      const dist = Math.hypot(dx, dz) || 1;
      const nx = dx / dist;
      const nz = dz / dist;
      state.ballPointerMesh.visible = true;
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

  updateShoutBubbles(state.players, clampedFrameDt);
}

export function stepArenaSimulation(
  state: ArenaSimState,
  dt: number,
  isLive: boolean,
  manualInput?: ManualControlInput,
): SimStepResult {
  // Sinkronkan flag sudut pandang ke core sebelum step fixed-timestep
  state.core.isFirstPerson = state.isFirstPerson;

  const step = stepMatchCore(state.core, dt, isLive, manualInput);

  if (step.shoutRequests.length > 0) {
    for (const req of step.shoutRequests) {
      renderPlayerShout(state, req);
    }
  }

  syncVisualsFromCore(state, dt);
  return step;
}
export function renderCoreShout(state: ArenaSimState, req: CoreShoutRequest) {
  renderPlayerShout(state, req);
}

const SERVER_TICK_MS = 1000 / 60;

type RemoteSnapEntry = {
  recvMs: number;
  serverTimeMs: number;
  snap: CoreMatchSnapshot;
};

type RemotePlayerSnap = CoreMatchSnapshot['players'][number];

type RemoteSyncState = {
  buffer: RemoteSnapEntry[];
  lastSnapRef: CoreMatchSnapshot | null;
  lastServerTimeMs: number | null;
  lastRecvMs: number;
  lastAppliedSnap: CoreMatchSnapshot | null;
  lastAppliedServerMs: number;
  hasOffset: boolean;
  serverOffsetMs: number;
  renderServerTimeMs: number | null;
  lastFrameMs: number;
  dbgSnapCount: number;
  dbgExtraFrames: number;
  dbgBeforeFirstFrames: number;
  dbgDriftSnaps: number;
  dbgMaxFrameMs: number;
  dbgMaxDriftMs: number;
  avgGapMs: number;
  jitterMs: number;
  renderDelayMs: number;
  prevKa: Map<number, number>;
  prevSl: Map<number, number>;
  prevFt: Map<number, number>;
  playerMapA: Map<number, RemotePlayerSnap>;
  playerMapB: Map<number, RemotePlayerSnap>;
  playerSmooth: Map<number, { ex: number; ez: number; ptx: number; ptz: number }>;
  ballSmooth: { ex: number; ey: number; ez: number; ptx: number; pty: number; ptz: number; init: boolean };
};

const remoteSyncMap = new WeakMap<ArenaSimState, RemoteSyncState>();

function getRemoteSync(state: ArenaSimState): RemoteSyncState {
  let sync = remoteSyncMap.get(state);
  if (!sync) {
    sync = {
      buffer: [],
      lastSnapRef: null,
      lastServerTimeMs: null,
      lastRecvMs: 0,
      lastAppliedSnap: null,
      lastAppliedServerMs: -1,
      hasOffset: false,
      serverOffsetMs: 0,
      renderServerTimeMs: null,
      lastFrameMs: 0,
      dbgSnapCount: 0,
      dbgExtraFrames: 0,
      dbgBeforeFirstFrames: 0,
      dbgDriftSnaps: 0,
      dbgMaxFrameMs: 0,
      dbgMaxDriftMs: 0,
      avgGapMs: 50,
      jitterMs: 8,
      renderDelayMs: 130,
      prevKa: new Map(),
      prevSl: new Map(),
      prevFt: new Map(),
      playerMapA: new Map(),
      playerMapB: new Map(),
      playerSmooth: new Map(),
      ballSmooth: { ex: 0, ey: 0, ez: 0, ptx: 0, pty: 0, ptz: 0, init: false },
    };
    remoteSyncMap.set(state, sync);
  }
  return sync;
}

function getSnapServerTimeMs(snap: CoreMatchSnapshot, fallbackMs: number): number {
  const rawTick = (snap as unknown as { tick?: unknown }).tick;
  if (typeof rawTick === 'number' && Number.isFinite(rawTick) && rawTick > 0) {
    return rawTick * SERVER_TICK_MS;
  }
  const rawSim = (snap as unknown as { simTimeSec?: unknown }).simTimeSec;
  if (typeof rawSim === 'number' && Number.isFinite(rawSim) && rawSim > 0) {
    return rawSim * 1000;
  }
  return fallbackMs;
}

/**
 * Masukkan snapshot langsung saat paket WebSocket tiba (onmessage),
 * agar urutan & timestamp tidak rusak oleh jeda requestAnimationFrame.
 */
export function pushRemoteSnapshot(
  state: ArenaSimState,
  snap: CoreMatchSnapshot,
  reset = false,
) {
  const sync = getRemoteSync(state);
  const nowMs = performance.now();
  const serverTimeMs = getSnapServerTimeMs(snap, nowMs);

  if (reset) {
    sync.buffer.length = 0;
    sync.lastSnapRef = null;
    sync.lastServerTimeMs = null;
    sync.lastRecvMs = 0;
    sync.lastAppliedSnap = null;
    sync.lastAppliedServerMs = -1;
    sync.hasOffset = false;
    sync.renderServerTimeMs = null;
    sync.lastFrameMs = 0;
    sync.dbgSnapCount = 0;
    sync.dbgExtraFrames = 0;
    sync.dbgBeforeFirstFrames = 0;
    sync.dbgDriftSnaps = 0;
    sync.dbgMaxFrameMs = 0;
    sync.dbgMaxDriftMs = 0;
    sync.prevKa.clear();
    sync.prevSl.clear();
    sync.prevFt.clear();
    sync.playerSmooth.clear();
    sync.ballSmooth.init = false;
  } else if (snap === sync.lastSnapRef) {
    return;
  }

  const serverRestarted =
    sync.lastServerTimeMs !== null && serverTimeMs < sync.lastServerTimeMs - 200;
  const longPause = sync.lastRecvMs > 0 && nowMs - sync.lastRecvMs > 1800;
  if (serverRestarted || longPause) {
    sync.buffer.length = 0;
    sync.lastAppliedSnap = null;
    sync.lastAppliedServerMs = -1;
    sync.hasOffset = false;
    sync.renderServerTimeMs = null;
    sync.lastFrameMs = 0;
    sync.prevKa.clear();
    sync.prevSl.clear();
    sync.prevFt.clear();
    sync.playerSmooth.clear();
    sync.ballSmooth.init = false;
  } else if (sync.lastServerTimeMs !== null && serverTimeMs <= sync.lastServerTimeMs) {
    // Abaikan paket out-of-order / duplikat tick
    sync.lastSnapRef = snap;
    return;
  }

  if (sync.lastRecvMs > 0) {
    const rawGap = nowMs - sync.lastRecvMs;
    if (rawGap >= 15 && rawGap <= 800) {
      sync.avgGapMs = sync.avgGapMs * 0.82 + rawGap * 0.18;
      const dev = Math.abs(rawGap - sync.avgGapMs);
      sync.jitterMs = sync.jitterMs * 0.8 + dev * 0.2;
    }
  }

  const sampleOffset = serverTimeMs - nowMs;
  if (!sync.hasOffset || Math.abs(sampleOffset - sync.serverOffsetMs) > 600) {
    sync.serverOffsetMs = sampleOffset;
    sync.hasOffset = true;
  } else if (sampleOffset > sync.serverOffsetMs) {
    sync.serverOffsetMs += (sampleOffset - sync.serverOffsetMs) * 0.22;
  } else {
    sync.serverOffsetMs += (sampleOffset - sync.serverOffsetMs) * 0.03;
  }

  sync.lastRecvMs = nowMs;
  sync.lastServerTimeMs = serverTimeMs;
  sync.lastSnapRef = snap;
  sync.dbgSnapCount += 1;
  sync.buffer.push({ recvMs: nowMs, serverTimeMs, snap });
  if (sync.renderServerTimeMs === null) {
    sync.renderServerTimeMs = serverTimeMs - sync.renderDelayMs;
  }

  // Simpan maks ~2 detik riwayat agar tidak memakan memori
  while (sync.buffer.length > 40) {
    sync.buffer.shift();
  }
}

/**
 * Menerapkan snapshot dari server WebSocket dengan jam interpolasi server yang konstan
 * (bebas lonjakan kecepatan & animasi kaki melayang).
 */
export function applyRemoteSnapshotFrame(
  state: ArenaSimState,
  snap: CoreMatchSnapshot,
  frameDt: number,
  localPlayerIndex: number | null,
  hudExtra?: CorePlayerHudExtra | null,
) {
  const clampedDt = Math.min(0.05, Math.max(0.001, frameDt));
  const nowMs = performance.now();
  const sync = getRemoteSync(state);

  // Fallback jika pemanggil belum memanggil pushRemoteSnapshot di onSnapshot
  if (snap !== sync.lastSnapRef) {
    pushRemoteSnapshot(state, snap);
  }

  if (sync.buffer.length === 0) return;

  const rawFrameMs = sync.lastFrameMs > 0 ? Math.max(0, nowMs - sync.lastFrameMs) : clampedDt * 1000;
  sync.lastFrameMs = nowMs;
  const wallDtMs = Math.min(500, rawFrameMs);
  if (rawFrameMs <= 1000 && rawFrameMs > sync.dbgMaxFrameMs) {
    sync.dbgMaxFrameMs = rawFrameMs;
  }

  // Delay buffer stabil & adaptasi pelan supaya kecepatan lari tidak mengayun pelan-kencang
  const targetDelay = Math.max(125, Math.min(280, sync.avgGapMs * 2.1 + sync.jitterMs * 1.4));
  const delayRate = targetDelay > sync.renderDelayMs ? 1.0 : 0.3;
  sync.renderDelayMs += (targetDelay - sync.renderDelayMs) * (1 - Math.exp(-delayRate * clampedDt));

  const latest = sync.buffer[sync.buffer.length - 1];
  const estServerNow = sync.hasOffset ? nowMs + sync.serverOffsetMs : latest.serverTimeMs;
  const targetRenderMs = estServerNow - sync.renderDelayMs;

  if (sync.renderServerTimeMs === null) {
    sync.renderServerTimeMs = targetRenderMs;
  } else {
    const driftMs = targetRenderMs - sync.renderServerTimeMs;
    if (Math.abs(driftMs) < 1500 && Math.abs(driftMs) > sync.dbgMaxDriftMs) {
      sync.dbgMaxDriftMs = Math.abs(driftMs);
    }
    if (Math.abs(driftMs) > 350 || rawFrameMs > 450) {
      sync.renderServerTimeMs = targetRenderMs;
      sync.dbgDriftSnaps += 1;
    } else {
      // Pakai wallDtMs (bukan clampedDt) supaya FPS drop tidak bikin slow-mo lalu lompat
      const maxCorr = wallDtMs * 0.04;
      const corr = Math.max(-maxCorr, Math.min(maxCorr, driftMs * 0.06));
      sync.renderServerTimeMs += wallDtMs + corr;
    }
  }

  const renderMs = sync.renderServerTimeMs;
  while (sync.buffer.length > 2 && sync.buffer[1].serverTimeMs < renderMs - 250) {
    sync.buffer.shift();
  }

  let entryA: RemoteSnapEntry | null = null;
  let entryB: RemoteSnapEntry | null = null;
  let u = 1;
  if (sync.buffer.length >= 2) {
    for (let i = sync.buffer.length - 2; i >= 0; i -= 1) {
      if (sync.buffer[i].serverTimeMs <= renderMs) {
        entryA = sync.buffer[i];
        entryB = sync.buffer[i + 1];
        const span = Math.max(1, entryB.serverTimeMs - entryA.serverTimeMs);
        u = Math.max(0, Math.min(1, (renderMs - entryA.serverTimeMs) / span));
        break;
      }
    }
  }

  const hasBracket = entryA !== null && entryB !== null && renderMs <= entryB.serverTimeMs;
  const isBeforeFirst = !hasBracket && renderMs < sync.buffer[0].serverTimeMs;
  const isStale = nowMs - latest.recvMs > 300;
  const isInitialSingle = sync.buffer.length === 1;
  const activeEntry = hasBracket && entryB ? entryB : isBeforeFirst ? sync.buffer[0] : latest;
  const activeSnap = activeEntry.snap;
  const isActiveChanged =
    activeSnap !== sync.lastAppliedSnap ||
    activeEntry.serverTimeMs !== sync.lastAppliedServerMs;
  sync.lastAppliedSnap = activeSnap;
  sync.lastAppliedServerMs = activeEntry.serverTimeMs;

  // Ekstrapolasi sangat terbatas saat paket benar-benar telat datang
  const rawExtraSec = Math.max(0, (renderMs - latest.serverTimeMs) / 1000);
  const dampedExtraSec = 0.14 * (1 - Math.exp(-rawExtraSec / 0.14));

  if (rawExtraSec > 0) sync.dbgExtraFrames += 1;
  if (isBeforeFirst) sync.dbgBeforeFirstFrames += 1;

  const dbg = globalThis as unknown as { __MP_DEBUG__?: Record<string, number> };
  const prevDbg = dbg.__MP_DEBUG__;
  if (!prevDbg || nowMs - (prevDbg.lastMs ?? 0) >= 250) {
    dbg.__MP_DEBUG__ = {
      lastMs: Math.round(nowMs),
      fps: Math.round(1000 / Math.max(1, rawFrameMs)),
      rawFrameMs: Math.round(rawFrameMs),
      maxFrameMs: Math.round(sync.dbgMaxFrameMs),
      driftMs: Math.round(targetRenderMs - renderMs),
      maxDriftMs: Math.round(sync.dbgMaxDriftMs),
      snaps: sync.dbgSnapCount,
      bufLen: sync.buffer.length,
      gapMs: Math.round(sync.avgGapMs),
      jitterMs: Math.round(sync.jitterMs),
      delayMs: Math.round(sync.renderDelayMs),
      bracket: hasBracket ? 1 : 0,
      beforeFirst: sync.dbgBeforeFirstFrames,
      extraFrames: sync.dbgExtraFrames,
      extraMs: Math.round(rawExtraSec * 1000),
      driftSnaps: sync.dbgDriftSnaps,
      stale: isStale ? 1 : 0,
    };
  }

  sync.playerMapA.clear();
  sync.playerMapB.clear();
  if (hasBracket && entryA && entryB) {
    for (let i = 0; i < entryA.snap.players.length; i += 1) {
      const p = entryA.snap.players[i];
      sync.playerMapA.set(p.i, p);
    }
    for (let i = 0; i < entryB.snap.players.length; i += 1) {
      const p = entryB.snap.players[i];
      sync.playerMapB.set(p.i, p);
    }
  }

  const recoverAlpha = 1 - Math.exp(-12 * clampedDt);
  const animAlpha = 1 - Math.exp(-18 * clampedDt);

  // Sinkronkan kontrol pemain lokal
  if (localPlayerIndex !== null && state.players[localPlayerIndex]) {
    state.controlledPlayer = state.players[localPlayerIndex];
    state.core.controlledPlayer = state.core.players[localPlayerIndex] ?? null;
  }

  if (isActiveChanged) {
    state.celebrationTimer = activeSnap.celebrationTimer;
  } else {
    state.celebrationTimer = Math.max(0, state.celebrationTimer - clampedDt);
  }

  for (let i = 0; i < activeSnap.players.length; i += 1) {
    const sp = activeSnap.players[i];
    const vp = state.players[sp.i];
    if (!vp) continue;

    let targetX = sp.x;
    let targetZ = sp.z;
    let targetF = sp.f;
    let targetVx = sp.vx;
    let targetVz = sp.vz;
    let targetAs = isStale ? 0 : sp.as;

    if (hasBracket) {
      const pA = sync.playerMapA.get(sp.i);
      const pB = sync.playerMapB.get(sp.i);
      if (pA && pB) {
        const segJump = Math.hypot(pB.x - pA.x, pB.z - pA.z);
        if (segJump > 8.0) {
          targetX = pB.x;
          targetZ = pB.z;
          targetF = pB.f;
          targetAs = pB.as;
        } else {
          targetX = pA.x + (pB.x - pA.x) * u;
          targetZ = pA.z + (pB.z - pA.z) * u;
          targetF = lerpAngle(pA.f, pB.f, u);
          targetAs = pA.as + (pB.as - pA.as) * u;
        }
        targetVx = pA.vx + (pB.vx - pA.vx) * u;
        targetVz = pA.vz + (pB.vz - pA.vz) * u;
      } else if (pB) {
        targetX = pB.x;
        targetZ = pB.z;
        targetF = pB.f;
        targetAs = pB.as;
      }
    } else if (!isInitialSingle && rawExtraSec > 0) {
      targetX = sp.x + sp.vx * dampedExtraSec;
      targetZ = sp.z + sp.vz * dampedExtraSec;
    }

    const errDecay = Math.exp(-12 * clampedDt);
    let ps = sync.playerSmooth.get(sp.i);
    if (!ps || isInitialSingle) {
      ps = { ex: 0, ez: 0, ptx: targetX, ptz: targetZ };
      sync.playerSmooth.set(sp.i, ps);
      vp.x = targetX;
      vp.z = targetZ;
      vp.facing = targetF;
    } else {
      const segJump = Math.hypot(targetX - ps.ptx, targetZ - ps.ptz);
      if (segJump > 8.0) {
        ps.ex = 0;
        ps.ez = 0;
        vp.facing = targetF;
      } else {
        const maxStep = Math.max(0.22, Math.hypot(targetVx, targetVz) * Math.max(clampedDt, wallDtMs / 1000) * 2.0 + 0.12);
        if (segJump > maxStep) {
          ps.ex = vp.x - targetX;
          ps.ez = vp.z - targetZ;
        }
        ps.ex *= errDecay;
        ps.ez *= errDecay;
        if (Math.abs(ps.ex) < 0.002) ps.ex = 0;
        if (Math.abs(ps.ez) < 0.002) ps.ez = 0;
        vp.facing = lerpAngle(vp.facing, targetF, recoverAlpha);
      }
      ps.ptx = targetX;
      ps.ptz = targetZ;
      vp.x = targetX + ps.ex;
      vp.z = targetZ + ps.ez;
    }
    const err = Math.hypot(targetX - vp.x, targetZ - vp.z);

    vp.vx = targetVx;
    vp.vz = targetVz;
    vp.stamina = sp.st;

    // Timer aksi mengikuti snapshot aktif; tidak double-decrement untuk model GLB (p.mixer)
    if (isActiveChanged) {
      const prevKa = sync.prevKa.get(sp.i) ?? 0;
      const prevSl = sync.prevSl.get(sp.i) ?? 0;
      const prevFt = sync.prevFt.get(sp.i) ?? 0;

      if (sp.ka <= 0) {
        vp.kickAnimTimer = 0;
        vp.kickPowerFlag = false;
      } else if (sp.ka > prevKa + 0.05) {
        vp.kickAnimTimer = sp.ka;
        vp.kickPowerFlag = sp.kp;
      }

      if (sp.sl <= 0) vp.slideTimer = 0;
      else if (sp.sl > prevSl + 0.05) vp.slideTimer = sp.sl;

      if (sp.ft <= 0) vp.feintTimer = 0;
      else if (sp.ft > prevFt + 0.05) vp.feintTimer = sp.ft;

      sync.prevKa.set(sp.i, sp.ka);
      sync.prevSl.set(sp.i, sp.sl);
      sync.prevFt.set(sp.i, sp.ft);
    } else {
      if (!vp.mixer) {
        vp.kickAnimTimer = Math.max(0, vp.kickAnimTimer - clampedDt);
      }
      vp.slideTimer = Math.max(0, vp.slideTimer - clampedDt);
      vp.feintTimer = Math.max(0, vp.feintTimer - clampedDt);
    }

    // Animasi kaki langsung mengikuti kecepatan interpolasi server (bukan visSpeed liar)
    if (isInitialSingle || err > 8.0) {
      vp.animSpeed = targetAs;
    } else {
      vp.animSpeed += (targetAs - vp.animSpeed) * animAlpha;
    }
    if (vp.animSpeed < 0.08) vp.animSpeed = 0;

    const isCelebrating = state.celebrationTimer > 0 && sp.ac;
    const isThrowIn = Boolean(activeSnap.restart) && sp.at;
    vp.animCelebrating = isCelebrating;
    vp.animThrowIn = isThrowIn;

    vp.group.position.set(vp.x, 0, vp.z);
    vp.group.rotation.y = vp.facing;
    animateLimbs(vp, vp.animSpeed, clampedDt, isCelebrating, isThrowIn);
  }

  // Interpolasi bola & bayangan dengan jam server yang sama
  let targetBx = activeSnap.ball.x;
  let targetBy = Math.max(0, activeSnap.ball.y);
  let targetBz = activeSnap.ball.z;
  let targetRotX = activeSnap.ball.rotX;
  let targetRotZ = activeSnap.ball.rotZ;

  if (hasBracket && entryA && entryB) {
    const segBJump = Math.hypot(
      entryB.snap.ball.x - entryA.snap.ball.x,
      entryB.snap.ball.z - entryA.snap.ball.z,
    );
    if (segBJump > 8.0) {
      targetBx = entryB.snap.ball.x;
      targetBy = Math.max(0, entryB.snap.ball.y);
      targetBz = entryB.snap.ball.z;
      targetRotX = entryB.snap.ball.rotX;
      targetRotZ = entryB.snap.ball.rotZ;
    } else {
      targetBx = entryA.snap.ball.x + (entryB.snap.ball.x - entryA.snap.ball.x) * u;
      targetBy = Math.max(0, entryA.snap.ball.y + (entryB.snap.ball.y - entryA.snap.ball.y) * u);
      targetBz = entryA.snap.ball.z + (entryB.snap.ball.z - entryA.snap.ball.z) * u;
      targetRotX = lerpAngle(entryA.snap.ball.rotX, entryB.snap.ball.rotX, u);
      targetRotZ = lerpAngle(entryA.snap.ball.rotZ, entryB.snap.ball.rotZ, u);
    }
  } else if (!isInitialSingle && rawExtraSec > 0) {
    targetBx = activeSnap.ball.x + activeSnap.ball.vx * dampedExtraSec;
    targetBz = activeSnap.ball.z + activeSnap.ball.vz * dampedExtraSec;
  }

  const bErrDecay = Math.exp(-12 * clampedDt);
  const bs = sync.ballSmooth;
  if (!bs.init || isInitialSingle) {
    bs.init = true;
    bs.ex = 0;
    bs.ey = 0;
    bs.ez = 0;
    bs.ptx = targetBx;
    bs.pty = targetBy;
    bs.ptz = targetBz;
    state.ballX = targetBx;
    state.ballY = targetBy;
    state.ballZ = targetBz;
    state.ballMesh.rotation.x = targetRotX;
    state.ballMesh.rotation.z = targetRotZ;
  } else {
    const bSegJump = Math.hypot(targetBx - bs.ptx, targetBz - bs.ptz);
    if (bSegJump > 8.0) {
      bs.ex = 0;
      bs.ey = 0;
      bs.ez = 0;
      state.ballMesh.rotation.x = targetRotX;
      state.ballMesh.rotation.z = targetRotZ;
    } else {
      const bSpeed = Math.hypot(activeSnap.ball.vx, activeSnap.ball.vz);
      const bMaxStep = Math.max(0.28, bSpeed * Math.max(clampedDt, wallDtMs / 1000) * 2.0 + 0.16);
      if (bSegJump > bMaxStep) {
        bs.ex = state.ballX - targetBx;
        bs.ey = state.ballY - targetBy;
        bs.ez = state.ballZ - targetBz;
      }
      bs.ex *= bErrDecay;
      bs.ey *= bErrDecay;
      bs.ez *= bErrDecay;
      if (Math.abs(bs.ex) < 0.002) bs.ex = 0;
      if (Math.abs(bs.ey) < 0.002) bs.ey = 0;
      if (Math.abs(bs.ez) < 0.002) bs.ez = 0;
      state.ballMesh.rotation.x = lerpAngle(state.ballMesh.rotation.x, targetRotX, recoverAlpha);
      state.ballMesh.rotation.z = lerpAngle(state.ballMesh.rotation.z, targetRotZ, recoverAlpha);
    }
    bs.ptx = targetBx;
    bs.pty = targetBy;
    bs.ptz = targetBz;
    state.ballX = targetBx + bs.ex;
    state.ballY = Math.max(0, targetBy + bs.ey);
    state.ballZ = targetBz + bs.ez;
  }
  state.ballVx = activeSnap.ball.vx;
  state.ballVy = activeSnap.ball.vy;
  state.ballVz = activeSnap.ball.vz;
  state.ballSpinCurve = activeSnap.ball.curve;
  state.ballMesh.position.set(state.ballX, state.ballY, state.ballZ);
  state.ballShadow.position.set(state.ballX, 0.03, state.ballZ);
  const hScale = Math.max(0.45, 1 - state.ballY * 0.08);
  state.ballShadow.scale.set(hScale, hScale, 1);

  state.simScoreA = snap.scoreA;
  state.simScoreB = snap.scoreB;
  state.lastTouchTeam = snap.lastTouchTeam;
  state.celebrationTeam = snap.celebrationTeam;
  state.goalSide = snap.goalSide;
  if (hudExtra) {
    state.jurusMeter = hudExtra.j;
    state.requestPassTimer = hudExtra.rp;
  }

  state.restart = snap.restart
    ? {
        ...snap.restart,
        readyWait: 0,
        taker: state.players[snap.restart.takerIndex] ?? state.players[0],
      }
    : null;

  if (snap.restart) {
    const ringMat = state.restartRingMesh.material as THREE.MeshBasicMaterial;
    ringMat.color.setHex(
      snap.restart.kind === 'free-kick'
        ? 0xf43f5e
        : snap.restart.kind === 'throw-in'
          ? 0x38bdf8
          : snap.restart.kind === 'corner'
            ? 0xfacc15
            : 0x22c55e,
    );
    state.restartRingMesh.position.set(snap.restart.spotX, 0.06, snap.restart.spotZ);
    state.restartRingMesh.visible = true;
    const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.14;
    state.restartRingMesh.scale.set(pulse, pulse, 1);
  } else {
    state.restartRingMesh.visible = false;
  }

  if (state.controlledPlayer && !snap.matchEnded) {
    const c = state.controlledPlayer;
    state.activeRingMesh.visible = true;
    state.activeRingMesh.position.set(c.x, 0.045, c.z);
    state.activeArrowMesh.visible = !state.isFirstPerson;
    if (!state.isFirstPerson) {
      state.activeArrowMesh.position.set(
        c.x,
        3.08 + Math.sin(performance.now() * 0.008) * 0.14,
        c.z,
      );
      state.activeArrowMesh.rotation.y += clampedDt * 3.2;
    }
    const dx = state.ballX - c.x;
    const dz = state.ballZ - c.z;
    const dist = Math.hypot(dx, dz) || 1;
    if (dist > 7.5) {
      const nx = dx / dist;
      const nz = dz / dist;
      state.ballPointerMesh.visible = true;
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

  updateShoutBubbles(state.players, clampedDt);
  void normalizeAngle;
}