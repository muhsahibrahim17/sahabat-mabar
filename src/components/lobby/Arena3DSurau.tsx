import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  Mic,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { MabarSession, ParticipantTicket } from '../../types/mabar';

export type CameraPreset =
  | 'first-person'
  | 'follow-side'
  | 'pro-behind'
  | 'dynamic-wide'
  | 'cinematic'
  | 'coop'
  | 'drone'
  | 'free';

interface Arena3DSurauProps {
  session: MabarSession;
  approvedTickets: ParticipantTicket[];
  myTicketCode: string | null;
  activeReaderTicketCode: string | null;
  isUstadzSpeaking?: boolean;
  activeSpeakerLevel?: number;
  onSwitch2D?: () => void;
}

const CAMERA_OPTIONS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'first-person', label: 'POV' },
  { id: 'follow-side', label: 'Samping' },
  { id: 'pro-behind', label: 'Belakang' },
  { id: 'dynamic-wide', label: 'Wide' },
  { id: 'cinematic', label: 'Sinematik' },
  { id: 'coop', label: 'Co-op' },
  { id: 'drone', label: 'Taktis' },
  { id: 'free', label: 'Bebas' },
];

const IKHWAN_SHIRTS = [0xf2f0e8, 0x3b5875, 0x456652, 0x6b6f75, 0xd9cbb6];
const IKHWAN_SARUNG = [0x1f4e45, 0x2c3c55, 0x4e3528, 0x284d3a, 0x483c54];
const AKHWAT_DRESS = [0x7b9684, 0xa87d82, 0x6b7b94, 0x8e7265, 0xc9b8a3];
const SKIN_TONES = [0xdba982, 0xcf9b72, 0xe2b692, 0xc48f66];

interface SeatVisual {
  ticketCode: string;
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
  ring: THREE.Mesh;
  torso: THREE.Group;
  basePhase: number;
}

interface SatirVisual {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
}

interface SceneRefs {
  dynamicGroup: THREE.Group;
  seats: SeatVisual[];
  ustadzPos: THREE.Vector3;
  ustadzRing: THREE.Mesh | null;
  satir: SatirVisual | null;
  circleRadius: number;
  resetFreeCam: () => void;
}

function makeCarpetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#154c3d';
  ctx.fillRect(0, 0, 512, 512);

  // Serat tenun halus
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 512; y += 8) {
    ctx.fillRect(0, y, 512, 2);
  }
  // Garis shaf emas tipis
  ctx.strokeStyle = 'rgba(222, 187, 108, 0.55)';
  ctx.lineWidth = 4;
  for (let row = 64; row < 512; row += 128) {
    ctx.beginPath();
    ctx.moveTo(16, row);
    ctx.lineTo(496, row);
    ctx.stroke();
  }
  // Bingkai luar sajadah
  ctx.strokeStyle = '#d4af5a';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 476, 476);
  ctx.strokeStyle = '#9e7c38';
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, 448, 448);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function makeWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6c492d';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(40,22,10,0.16)' : 'rgba(180,128,74,0.12)';
    ctx.fillRect(0, i * 4, 256, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeMihrabOrnamentTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#124236';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#e0bd6e';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, 228, 228);

  // Bintang geometris 8 sudut Islami sederhana
  ctx.save();
  ctx.translate(128, 128);
  ctx.strokeStyle = '#f0d48a';
  ctx.lineWidth = 5;
  for (let rot = 0; rot < 2; rot++) {
    ctx.save();
    ctx.rotate((rot * Math.PI) / 4);
    ctx.strokeRect(-48, -48, 96, 96);
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(240, 212, 138, 0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNameSprite(
  label: string,
  variant: 'ustadz' | 'active' | 'self' | 'ikhwan' | 'akhwat',
): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  const bg =
    variant === 'ustadz'
      ? 'rgba(180, 132, 34, 0.92)'
      : variant === 'active'
        ? 'rgba(16, 185, 129, 0.94)'
        : variant === 'self'
          ? 'rgba(56, 189, 248, 0.92)'
          : variant === 'akhwat'
            ? 'rgba(136, 74, 88, 0.85)'
            : 'rgba(22, 42, 60, 0.86)';
  const fg =
    variant === 'active' || variant === 'self' || variant === 'ustadz'
      ? '#061214'
      : '#f8fafc';

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(14, 12, 292, 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const short = label.length > 16 ? `${label.slice(0, 15)}…` : label;
  ctx.fillText(short, 160, 37);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.55, 0.35, 1);
  return sprite;
}

function buildRehalWithQuran(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({
    color: 0x6e4727,
    roughness: 0.72,
  });
  const cover = new THREE.MeshStandardMaterial({
    color: 0x165942,
    roughness: 0.55,
  });
  const pages = new THREE.MeshStandardMaterial({
    color: 0xfbf4e3,
    roughness: 0.88,
  });

  // Dua papan silang membentuk rehal X
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.42), wood);
  p1.position.set(0, 0.16, 0);
  p1.rotation.z = 0.52;
  const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.42), wood);
  p2.position.set(0, 0.16, 0);
  p2.rotation.z = -0.52;

  // Mushaf terbuka di atas rehal
  const covL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.26), cover);
  covL.position.set(-0.095, 0.265, 0);
  covL.rotation.z = 0.34;
  const covR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.26), cover);
  covR.position.set(0.095, 0.265, 0);
  covR.rotation.z = -0.34;

  const pgL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.24), pages);
  pgL.position.set(-0.088, 0.28, 0);
  pgL.rotation.z = 0.34;
  const pgR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.24), pages);
  pgR.position.set(0.088, 0.28, 0);
  pgR.rotation.z = -0.34;

  g.add(p1, p2, covL, covR, pgL, pgR);
  return g;
}

function buildSeatedAvatar(opts: {
  isUstadz: boolean;
  gender: 'L' | 'P';
  seedIndex: number;
  label: string;
  isSelf: boolean;
  isActive: boolean;
}): {
  group: THREE.Group;
  torso: THREE.Group;
  ring: THREE.Mesh;
} {
  const { isUstadz, gender, seedIndex, label, isSelf, isActive } = opts;
  const group = new THREE.Group();

  // Alas sajadah duduk + cincin indikator giliran/mic
  const matColor = isUstadz
    ? 0x265c49
    : gender === 'P'
      ? 0x5f3d47
      : 0x1d4758;
  const cushion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.49, 0.05, 16),
    new THREE.MeshStandardMaterial({ color: matColor, roughness: 0.9 }),
  );
  cushion.position.y = 0.025;
  cushion.receiveShadow = true;
  group.add(cushion);

  const ringColor = isUstadz ? 0xf5c85b : isActive ? 0x34d399 : 0x38bdf8;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.54, 0.66, 32),
    new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: isActive ? 0.92 : isSelf ? 0.45 : 0.0,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.018;
  group.add(ring);

  const skinHex = SKIN_TONES[seedIndex % SKIN_TONES.length];
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinHex,
    roughness: 0.72,
  });

  const torso = new THREE.Group();
  torso.position.y = 0.05;
  group.add(torso);

  if (isUstadz || gender === 'L') {
    const shirtHex = isUstadz
      ? 0xfdfbf3
      : IKHWAN_SHIRTS[seedIndex % IKHWAN_SHIRTS.length];
    const sarungHex = isUstadz
      ? 0x154d3e
      : IKHWAN_SARUNG[seedIndex % IKHWAN_SARUNG.length];
    const shirtMat = new THREE.MeshStandardMaterial({
      color: shirtHex,
      roughness: 0.78,
    });
    const sarungMat = new THREE.MeshStandardMaterial({
      color: sarungHex,
      roughness: 0.85,
    });

    // Kaki duduk bersila berbalut sarung
    const lap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.22, 16),
      sarungMat,
    );
    lap.position.set(0, 0.11, 0.05);
    lap.scale.set(1.18, 1, 1.05);
    lap.castShadow = true;
    torso.add(lap);

    const kneeL = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 10),
      sarungMat,
    );
    kneeL.position.set(-0.26, 0.11, 0.22);
    const kneeR = kneeL.clone();
    kneeR.position.x = 0.26;
    torso.add(kneeL, kneeR);

    // Tubuh koko
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.25, 0.56, 14),
      shirtMat,
    );
    body.position.set(0, 0.45, 0);
    body.castShadow = true;
    torso.add(body);

    // Sorban pundak tipis khusus Ustadz
    if (isUstadz) {
      const scarf = new THREE.Mesh(
        new THREE.TorusGeometry(0.19, 0.045, 8, 18),
        new THREE.MeshStandardMaterial({ color: 0xd4af5a, roughness: 0.65 }),
      );
      scarf.position.set(0, 0.68, 0.01);
      scarf.rotation.x = Math.PI / 2 - 0.15;
      torso.add(scarf);
    }

    // Lengan mengarah ke rehal (+Z)
    const armGeo = new THREE.CylinderGeometry(0.065, 0.055, 0.36, 10);
    const armL = new THREE.Mesh(armGeo, shirtMat);
    armL.position.set(-0.22, 0.46, 0.16);
    armL.rotation.x = 1.05;
    armL.rotation.z = -0.22;
    const armR = armL.clone();
    armR.position.x = 0.22;
    armR.rotation.z = 0.22;
    torso.add(armL, armR);

    const handGeo = new THREE.SphereGeometry(0.052, 8, 8);
    const handL = new THREE.Mesh(handGeo, skinMat);
    handL.position.set(-0.15, 0.34, 0.32);
    const handR = handL.clone();
    handR.position.x = 0.15;
    torso.add(handL, handR);

    // Kepala & peci
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 14), skinMat);
    head.position.set(0, 0.88, 0.01);
    head.castShadow = true;
    torso.add(head);

    const peciColor = isUstadz ? 0xf7f5ee : 0x16171a;
    const peci = new THREE.Mesh(
      new THREE.CylinderGeometry(0.168, 0.178, 0.135, 18),
      new THREE.MeshStandardMaterial({
        color: peciColor,
        roughness: isUstadz ? 0.72 : 0.88,
      }),
    );
    peci.position.set(0, 1.02, 0.01);
    torso.add(peci);
  } else {
    // Akhwat: gamis panjang & hijab sopan menutup dada
    const dressHex = AKHWAT_DRESS[seedIndex % AKHWAT_DRESS.length];
    const dressMat = new THREE.MeshStandardMaterial({
      color: dressHex,
      roughness: 0.82,
    });
    const hijabMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(dressHex).offsetHSL(0, -0.04, 0.12),
      roughness: 0.78,
    });

    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.42, 0.32, 16),
      dressMat,
    );
    skirt.position.set(0, 0.16, 0.04);
    skirt.castShadow = true;
    torso.add(skirt);

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.27, 0.5, 14),
      dressMat,
    );
    body.position.set(0, 0.48, 0);
    body.castShadow = true;
    torso.add(body);

    const armGeo = new THREE.CylinderGeometry(0.06, 0.055, 0.34, 10);
    const armL = new THREE.Mesh(armGeo, dressMat);
    armL.position.set(-0.21, 0.45, 0.16);
    armL.rotation.x = 1.06;
    armL.rotation.z = -0.22;
    const armR = armL.clone();
    armR.position.x = 0.21;
    armR.rotation.z = 0.22;
    torso.add(armL, armR);

    const handGeo = new THREE.SphereGeometry(0.048, 8, 8);
    const handL = new THREE.Mesh(handGeo, skinMat);
    handL.position.set(-0.14, 0.33, 0.31);
    const handR = handL.clone();
    handR.position.x = 0.14;
    torso.add(handL, handR);

    // Kepala + hijab menutupi kepala, leher & dada
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 14), skinMat);
    head.position.set(0, 0.87, 0.02);
    torso.add(head);

    const hijabHood = new THREE.Mesh(
      new THREE.SphereGeometry(0.188, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.72),
      hijabMat,
    );
    hijabHood.position.set(0, 0.885, -0.015);
    hijabHood.rotation.x = -0.45;
    torso.add(hijabHood);

    const hijabDrape = new THREE.Mesh(
      new THREE.ConeGeometry(0.295, 0.44, 16),
      hijabMat,
    );
    hijabDrape.position.set(0, 0.62, 0.015);
    hijabDrape.scale.set(1.04, 1, 0.92);
    torso.add(hijabDrape);
  }

  // Rehal + mushaf di hadapan (+Z)
  const rehal = buildRehalWithQuran();
  rehal.position.set(0, 0, 0.56);
  group.add(rehal);

  // Sprite label nama di atas kepala
  const variant = isUstadz
    ? 'ustadz'
    : isActive
      ? 'active'
      : isSelf
        ? 'self'
        : gender === 'P'
          ? 'akhwat'
          : 'ikhwan';
  const badge = makeNameSprite(
    isSelf ? `${label} (Anda)` : label,
    variant,
  );
  badge.position.set(0, 1.42, 0);
  group.add(badge);

  return { group, torso, ring };
}

function buildSatirCurtain(startZ: number, endZ: number): {
  group: THREE.Group;
  visual: SatirVisual;
} {
  const group = new THREE.Group();
  const length = Math.max(2.6, endZ - startZ);
  const centerZ = (startZ + endZ) * 0.5;
  const height = 2.05;
  const rodY = 2.38;

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4b05f,
    metalness: 0.72,
    roughness: 0.32,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x5c3c22,
    roughness: 0.7,
  });

  // Tiang penyangga ujung depan & belakang
  const postGeo = new THREE.CylinderGeometry(0.04, 0.052, rodY, 12);
  const baseGeo = new THREE.CylinderGeometry(0.16, 0.19, 0.06, 14);
  const finialGeo = new THREE.SphereGeometry(0.075, 10, 10);

  for (const pz of [startZ, endZ]) {
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.set(0, rodY * 0.5, pz);
    post.castShadow = true;
    const base = new THREE.Mesh(baseGeo, brassMat);
    base.position.set(0, 0.03, pz);
    const finial = new THREE.Mesh(finialGeo, brassMat);
    finial.position.set(0, rodY + 0.06, pz);
    group.add(post, base, finial);
  }

  // Rel atas kuningan
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, length + 0.18, 10),
    brassMat,
  );
  rod.rotation.x = Math.PI / 2;
  rod.position.set(0, rodY, centerZ);
  group.add(rod);

  // Kain sutra pemisah bersegmen agar bisa bergelombang halus
  const geo = new THREE.PlaneGeometry(length - 0.1, height, 28, 8);
  const basePositions = new Float32Array(
    (geo.getAttribute('position') as THREE.BufferAttribute).array,
  );
  const silkMat = new THREE.MeshStandardMaterial({
    color: 0xf6ebd4,
    emissive: 0x45351a,
    emissiveIntensity: 0.16,
    transparent: true,
    opacity: 0.84,
    roughness: 0.42,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, silkMat);
  mesh.rotation.y = Math.PI / 2;
  mesh.position.set(0, rodY - height * 0.5, centerZ);
  group.add(mesh);

  // Lis renda emas bagian bawah & atas
  const trimGeo = new THREE.BoxGeometry(0.03, 0.04, length - 0.08);
  const topTrim = new THREE.Mesh(trimGeo, brassMat);
  topTrim.position.set(0, rodY - 0.03, centerZ);
  const botTrim = new THREE.Mesh(trimGeo, brassMat);
  botTrim.position.set(0, rodY - height + 0.02, centerZ);
  group.add(topTrim, botTrim);

  return { group, visual: { mesh, basePositions } };
}

function disposeGroupResources(group: THREE.Group) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
          m.dispose();
        });
      } else {
        if ('map' in mat && mat.map instanceof THREE.Texture) mat.map.dispose();
        mat.dispose();
      }
    } else if (obj instanceof THREE.Sprite) {
      const m = obj.material;
      if (m.map) m.map.dispose();
      m.dispose();
    }
  });
}

export function Arena3DSurau({
  session,
  approvedTickets,
  myTicketCode,
  activeReaderTicketCode,
  isUstadzSpeaking = false,
  activeSpeakerLevel = 0,
  onSwitch2D,
}: Arena3DSurauProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRefs = useRef<SceneRefs | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('dynamic-wide');

  const presetRef = useRef<CameraPreset>(preset);
  const activeReaderRef = useRef<string | null>(activeReaderTicketCode);
  const myTicketRef = useRef<string | null>(myTicketCode);
  const ustadzSpeakRef = useRef<boolean>(isUstadzSpeaking);
  const speakLevelRef = useRef<number>(activeSpeakerLevel);

  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);
  useEffect(() => {
    activeReaderRef.current = activeReaderTicketCode;
  }, [activeReaderTicketCode]);
  useEffect(() => {
    myTicketRef.current = myTicketCode;
  }, [myTicketCode]);
  useEffect(() => {
    ustadzSpeakRef.current = isUstadzSpeaking;
  }, [isUstadzSpeaking]);
  useEffect(() => {
    speakLevelRef.current = activeSpeakerLevel;
  }, [activeSpeakerLevel]);

  const genderStats = useMemo(() => {
    const ikhwan = approvedTickets.filter(
      (t) => (t.participantGender ?? 'L') === 'L',
    ).length;
    const akhwat = approvedTickets.filter(
      (t) => t.participantGender === 'P',
    ).length;
    return { ikhwan, akhwat, showSatir: ikhwan > 0 && akhwat > 0 };
  }, [approvedTickets]);

  const seatsKey = useMemo(
    () =>
      approvedTickets
        .map(
          (t) =>
            `${t.ticketCode}:${t.playerName}:${t.participantGender ?? 'L'}`,
        )
        .join('|'),
    [approvedTickets],
  );

  // Inisialisasi WebGL & interior surau sekali saja (ramah iPhone Safari)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 360, container.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1b1a18);
    scene.fog = new THREE.FogExp2(0x1f1c16, 0.022);

    const camera = new THREE.PerspectiveCamera(
      52,
      (container.clientWidth || 360) / (container.clientHeight || 420),
      0.1,
      45,
    );
    camera.position.set(0, 3.2, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.8;
    controls.maxDistance = 10.5;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.set(0, 0.85, -0.5);
    controls.enabled = false;

    const staticGroup = new THREE.Group();
    scene.add(staticGroup);

    // Pencahayaan hangat surau (malam/ba'da isya nyaman)
    const hemi = new THREE.HemisphereLight(0xfde6be, 0x2f2820, 0.95);
    staticGroup.add(hemi);

    const mainLight = new THREE.PointLight(0xffcf87, 38, 22, 1.35);
    mainLight.position.set(0, 5.2, 0.2);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.set(1024, 1024);
    staticGroup.add(mainLight);

    const mihrabLight = new THREE.PointLight(0xffe19c, 22, 14, 1.4);
    mihrabLight.position.set(0, 3.2, -5.8);
    staticGroup.add(mihrabLight);

    // Lantai kayu + karpet sajadah zamrud
    const woodTex = makeWoodTexture();
    const carpetTex = makeCarpetTexture();
    const mihrabTex = makeMihrabOrnamentTexture();

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 15),
      new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    staticGroup.add(floor);

    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 0.03, 12.2),
      new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.92 }),
    );
    carpet.position.set(0, 0.015, -0.4);
    carpet.receiveShadow = true;
    staticGroup.add(carpet);

    // Dinding krem hangat (tinggi 7.4 agar kamera drone tetap di dalam ruangan)
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xe6dbc5,
      roughness: 0.9,
    });
    const wainscotMat = new THREE.MeshStandardMaterial({
      color: 0x5c3e24,
      roughness: 0.74,
    });
    const wallH = 7.4;

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(16, wallH, 0.3), wallMat);
    northWall.position.set(0, wallH / 2, -7.5);
    const southWall = northWall.clone();
    southWall.position.z = 7.5;
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, wallH, 15), wallMat);
    westWall.position.set(-8, wallH / 2, 0);
    const eastWall = westWall.clone();
    eastWall.position.x = 8;
    staticGroup.add(northWall, southWall, westWall, eastWall);

    // Panel kayu bawah dinding (wainscoting)
    const wN = new THREE.Mesh(new THREE.BoxGeometry(15.7, 1.15, 0.08), wainscotMat);
    wN.position.set(0, 0.575, -7.32);
    const wS = wN.clone();
    wS.position.z = 7.32;
    const wW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 14.7), wainscotMat);
    wW.position.set(-7.82, 0.575, 0);
    const wE = wW.clone();
    wE.position.x = 7.82;
    staticGroup.add(wN, wS, wW, wE);

    // Plafon kayu gelap
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 15),
      new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.85 }),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = wallH;
    staticGroup.add(ceiling);

    // Mihrab di sisi utara (-Z)
    const mihrabBack = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 3.9, 0.14),
      new THREE.MeshStandardMaterial({ map: mihrabTex, roughness: 0.65 }),
    );
    mihrabBack.position.set(0, 1.95, -7.25);
    staticGroup.add(mihrabBack);

    const pillarGeo = new THREE.CylinderGeometry(0.18, 0.21, 5.2, 12);
    for (const px of [-2.05, 2.05, -5.4, 5.4]) {
      const p = new THREE.Mesh(pillarGeo, wainscotMat);
      p.position.set(px, 2.6, -6.9);
      p.castShadow = true;
      staticGroup.add(p);
    }

    // Jendela lengkung Islami bercahaya senja/malam di dinding kiri & kanan
    const winGlowMat = new THREE.MeshBasicMaterial({ color: 0xf9dfa0 });
    for (const sideX of [-7.78, 7.78]) {
      for (const wz of [-3.4, 0, 3.4]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.1, 1.15), winGlowMat);
        win.position.set(sideX, 3.1, wz);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.26, 1.3), wainscotMat);
        frame.position.set(sideX * 0.996, 3.1, wz);
        staticGroup.add(frame, win);
      }
    }

    // Lentera gantung kuningan di tengah atas halaqah
    const chain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xb8964a, metalness: 0.8 }),
    );
    chain.position.set(0, 6.3, 0.2);
    const lantern = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.36, 1),
      new THREE.MeshStandardMaterial({
        color: 0xfee9ae,
        emissive: 0xffc864,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      }),
    );
    lantern.position.set(0, 5.15, 0.2);
    staticGroup.add(chain, lantern);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    const resetFreeCam = () => {
      camera.position.set(0, 3.6, 6.2);
      controls.target.set(0, 0.75, -0.5);
      controls.update();
    };

    sceneRefs.current = {
      dynamicGroup,
      seats: [],
      ustadzPos: new THREE.Vector3(0, 0, -4.15),
      ustadzRing: null,
      satir: null,
      circleRadius: 3.4,
      resetFreeCam,
    };

    const resizeObs = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 360;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    const desiredPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const smoothTarget = new THREE.Vector3(0, 0.85, -0.5);
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const refs = sceneRefs.current;
      if (!refs) return;

      const activeCode = activeReaderRef.current;
      const myCode = myTicketRef.current;
      const isUstadzSpk = ustadzSpeakRef.current;
      const lvl = Math.min(1, Math.max(0, speakLevelRef.current));

      // Animasi ayun halus pembaca aktif & cincin cahaya
      for (const seat of refs.seats) {
        const isActive = seat.ticketCode === activeCode;
        const isSelf = seat.ticketCode === myCode;
        seat.torso.rotation.x = isActive
          ? 0.045 + Math.sin(t * 2.1 + seat.basePhase) * 0.025
          : Math.sin(t * 0.85 + seat.basePhase) * 0.01;
        const mat = seat.ring.material as THREE.MeshBasicMaterial;
        if (isActive) {
          const pulse = 1 + Math.sin(t * 4.5) * 0.08 + lvl * 0.14;
          seat.ring.scale.set(pulse, pulse, 1);
          mat.color.setHex(0x34d399);
          mat.opacity = 0.78 + Math.sin(t * 4.5) * 0.18;
        } else if (isSelf) {
          seat.ring.scale.set(1, 1, 1);
          mat.color.setHex(0x38bdf8);
          mat.opacity = 0.48;
        } else {
          mat.opacity = 0;
        }
      }

      if (refs.ustadzRing) {
        const uMat = refs.ustadzRing.material as THREE.MeshBasicMaterial;
        if (isUstadzSpk) {
          const pulse = 1.05 + Math.sin(t * 5.2) * 0.08 + lvl * 0.12;
          refs.ustadzRing.scale.set(pulse, pulse, 1);
          uMat.opacity = 0.88;
        } else {
          refs.ustadzRing.scale.set(1, 1, 1);
          uMat.opacity = 0.25;
        }
      }

      // Animasi kain sutra pemisah bergelombang lembut
      if (refs.satir) {
        const posAttr = refs.satir.mesh.geometry.getAttribute(
          'position',
        ) as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const base = refs.satir.basePositions;
        for (let i = 0; i < posAttr.count; i++) {
          const ix = i * 3;
          const u = base[ix];
          const v = base[ix + 1];
          const hangFactor = Math.max(0, 0.5 - v / 2.05);
          const wave =
            Math.sin(t * 1.1 + u * 1.2) * 0.04 +
            Math.sin(t * 0.6 - u * 0.8) * 0.022;
          arr[ix + 2] = base[ix + 2] + wave * hangFactor;
        }
        posAttr.needsUpdate = true;
        refs.satir.mesh.geometry.computeVertexNormals();
      }

      // Kamera 8 preset (free mengaktifkan OrbitControls)
      const p = presetRef.current;
      const activeSeat = refs.seats.find((s) => s.ticketCode === activeCode);
      const mySeat = refs.seats.find((s) => s.ticketCode === myCode) ?? refs.seats[0];
      const focusSeat = activeSeat ?? mySeat;
      const r = refs.circleRadius;

      if (p === 'free') {
        controls.enabled = true;
        controls.update();
      } else {
        controls.enabled = false;
        let fov = 50;
        if (p === 'first-person' && mySeat) {
          const fwd = mySeat.lookAt
            .clone()
            .sub(mySeat.pos)
            .setY(0)
            .normalize();
          desiredPos
            .copy(mySeat.pos)
            .addScaledVector(fwd, 0.14)
            .setY(1.16);
          if (activeSeat && activeSeat.ticketCode !== mySeat.ticketCode) {
            desiredTarget.set(activeSeat.pos.x, 0.96, activeSeat.pos.z);
          } else {
            desiredTarget.set(0, 1.0, -3.9);
          }
          fov = 64;
        } else if (p === 'pro-behind' && mySeat) {
          const fwd = mySeat.lookAt
            .clone()
            .sub(mySeat.pos)
            .setY(0)
            .normalize();
          desiredPos
            .copy(mySeat.pos)
            .addScaledVector(fwd, -1.85)
            .setY(1.88);
          desiredTarget.copy(mySeat.pos).addScaledVector(fwd, 3.6).setY(0.9);
          fov = 56;
        } else if (p === 'follow-side' && focusSeat) {
          desiredPos.set(
            focusSeat.pos.x * 0.5 + (focusSeat.pos.x >= 0 ? -3.0 : 3.0),
            2.15,
            focusSeat.pos.z + 3.2,
          );
          desiredTarget.set(
            focusSeat.pos.x * 0.55,
            0.92,
            focusSeat.pos.z * 0.45 - 0.8,
          );
          fov = 48;
        } else if (p === 'cinematic') {
          const a = Math.sin(t * 0.22) * 0.65;
          desiredPos.set(Math.sin(a) * (r + 1.9), 1.32, Math.cos(a) * (r + 1.8));
          if (focusSeat) {
            desiredTarget.set(focusSeat.pos.x * 0.45, 0.88, focusSeat.pos.z * 0.35 - 0.8);
          } else {
            desiredTarget.set(0, 0.95, -2.2);
          }
          fov = 44;
        } else if (p === 'coop') {
          desiredPos.set(4.8, 4.9, 5.1);
          desiredTarget.set(0, 0.55, -0.65);
          fov = 52;
        } else if (p === 'drone') {
          desiredPos.set(0, 6.75, 1.35);
          desiredTarget.set(0, 0.1, -0.45);
          fov = 54;
        } else {
          // dynamic-wide
          const drift = Math.sin(t * 0.18) * 1.1;
          desiredPos.set(drift, 3.1, Math.min(6.4, r + 2.8));
          desiredTarget.set(
            focusSeat ? focusSeat.pos.x * 0.28 : 0,
            0.9,
            -1.05,
          );
          fov = 50;
        }

        // Jaga kamera tetap aman di dalam dinding surau
        desiredPos.x = Math.max(-7.3, Math.min(7.3, desiredPos.x));
        desiredPos.z = Math.max(-6.8, Math.min(6.8, desiredPos.z));
        desiredPos.y = Math.max(0.75, Math.min(6.95, desiredPos.y));

        camera.position.lerp(desiredPos, 0.08);
        smoothTarget.lerp(desiredTarget, 0.1);
        camera.lookAt(smoothTarget);
        controls.target.copy(smoothTarget);

        if (Math.abs(camera.fov - fov) > 0.1) {
          camera.fov += (fov - camera.fov) * 0.08;
          camera.updateProjectionMatrix();
        }
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      controls.dispose();
      disposeGroupResources(dynamicGroup);
      disposeGroupResources(staticGroup);
      woodTex.dispose();
      carpetTex.dispose();
      mihrabTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRefs.current = null;
    };
  }, []);

  // Re-build avatar melingkar & tirai sutra saat jamaah/gender berubah
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;

    disposeGroupResources(refs.dynamicGroup);
    refs.dynamicGroup.clear();
    refs.seats = [];
    refs.satir = null;

    // 1. Ustadz di posisi mihrab
    const ustadzPos = new THREE.Vector3(0, 0, -4.15);
    const ustadzBuild = buildSeatedAvatar({
      isUstadz: true,
      gender: 'L',
      seedIndex: 0,
      label: session.ngajiUstadzName || 'Ustadz',
      isSelf: false,
      isActive: isUstadzSpeaking,
    });
    ustadzBuild.group.position.copy(ustadzPos);
    ustadzBuild.group.lookAt(0, 0, 0.8);
    refs.dynamicGroup.add(ustadzBuild.group);
    refs.ustadzRing = ustadzBuild.ring;

    // 2. Pengaturan kursi melingkar halaqah
    const ikhwanList = approvedTickets.filter(
      (t) => (t.participantGender ?? 'L') === 'L',
    );
    const akhwatList = approvedTickets.filter(
      (t) => t.participantGender === 'P',
    );
    const showSatir = ikhwanList.length > 0 && akhwatList.length > 0;

    const total = approvedTickets.length;
    const radius = Math.min(4.7, Math.max(3.0, 2.7 + total * 0.1));
    refs.circleRadius = radius;
    const centerZ = 0.25;
    const lookCenter = new THREE.Vector3(0, 0, -1.0);

    const placeParticipant = (
      t: ParticipantTicket,
      angleRad: number,
      idx: number,
    ) => {
      const px = Math.sin(angleRad) * radius;
      const pz = centerZ - Math.cos(angleRad) * radius;
      const pos = new THREE.Vector3(px, 0, pz);
      const gender: 'L' | 'P' = t.participantGender === 'P' ? 'P' : 'L';
      const built = buildSeatedAvatar({
        isUstadz: false,
        gender,
        seedIndex: idx,
        label: t.playerName.split(' ')[0] || t.playerName,
        isSelf: t.ticketCode === myTicketCode,
        isActive: t.ticketCode === activeReaderTicketCode,
      });
      built.group.position.copy(pos);
      built.group.lookAt(lookCenter);
      refs.dynamicGroup.add(built.group);
      refs.seats.push({
        ticketCode: t.ticketCode,
        pos,
        lookAt: lookCenter.clone(),
        ring: built.ring,
        torso: built.torso,
        basePhase: idx * 0.7,
      });
    };

    if (showSatir) {
      // Ikhwan sisi kanan (+X), Akhwat sisi kiri (-X)
      ikhwanList.forEach((t, i) => {
        const frac = (i + 0.5) / ikhwanList.length;
        const angle = 0.26 * Math.PI + frac * (0.62 * Math.PI);
        placeParticipant(t, angle, i);
      });
      akhwatList.forEach((t, i) => {
        const frac = (i + 0.5) / akhwatList.length;
        const angle = -(0.26 * Math.PI + frac * (0.62 * Math.PI));
        placeParticipant(t, angle, i + 11);
      });

      // Tirai kain sutra pemisah otomatis
      const satirBuilt = buildSatirCurtain(-2.45, centerZ + radius + 0.85);
      refs.dynamicGroup.add(satirBuilt.group);
      refs.satir = satirBuilt.visual;
    } else {
      // Satu gender saja: duduk melingkar penuh tanpa tirai
      approvedTickets.forEach((t, i) => {
        const frac = total === 1 ? 0.5 : i / Math.max(1, total - 1);
        const angle = (frac - 0.5) * (1.42 * Math.PI) + Math.PI;
        placeParticipant(t, angle, i);
      });
    }
  }, [
    seatsKey,
    session.ngajiUstadzName,
    myTicketCode,
    activeReaderTicketCode,
    isUstadzSpeaking,
    approvedTickets,
  ]);

  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#141311] shadow-2xl sm:h-[520px]">
      <div ref={mountRef} className="h-full w-full touch-none" />

      {/* Info ringkas kiri atas */}
      <div className="pointer-events-none absolute left-3 top-3 flex max-w-[74%] flex-col gap-1.5">
        <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-400/30 bg-[#0b1512]/80 px-2.5 py-1 text-[10px] font-bold text-emerald-200 backdrop-blur-md">
          <Users className="h-3 w-3 shrink-0" />
          <span>
            {approvedTickets.length} Jamaah
            {session.ngajiTarget ? ` • ${session.ngajiTarget}` : ''}
          </span>
        </div>

        {genderStats.showSatir && (
          <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-amber-300/40 bg-[#2a2112]/85 px-2.5 py-1 text-[10px] font-bold text-amber-200 backdrop-blur-md">
            <ShieldCheck className="h-3 w-3 shrink-0 text-amber-300" />
            <span>Tirai Sutra Pemisah Aktif</span>
          </div>
        )}

        {isUstadzSpeaking && (
          <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-500/90 px-2.5 py-1 text-[10px] font-black text-slate-950 shadow">
            <Mic className="h-3 w-3 shrink-0" />
            <span>{session.ngajiUstadzName || 'Ustadz'} Sedang Koreksi</span>
          </div>
        )}
      </div>

      {/* Tombol kanan atas */}
      <div className="absolute right-3 top-3 flex items-center gap-1.5">
        {preset === 'free' && (
          <button
            type="button"
            onClick={() => sceneRefs.current?.resetFreeCam()}
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-600/80 bg-[#0b0f17]/80 px-2.5 text-[11px] font-bold text-slate-100 backdrop-blur-md hover:border-emerald-400"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        )}
        {onSwitch2D && (
          <button
            type="button"
            onClick={onSwitch2D}
            className="inline-flex h-8 items-center rounded-xl border border-slate-600/80 bg-[#0b0f17]/80 px-2.5 text-[11px] font-bold text-slate-100 backdrop-blur-md hover:border-emerald-400"
          >
            2D
          </button>
        )}
      </div>

      {/* Bar 8 Preset Kamera di bawah */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3 pb-3 pt-6">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="inline-flex shrink-0 items-center gap-1 pr-1 text-[10px] font-bold text-slate-300">
            <Camera className="h-3 w-3 text-emerald-400" />
          </span>
          {CAMERA_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPreset(opt.id)}
              className={`min-h-[34px] shrink-0 rounded-full px-3 text-[11px] font-extrabold transition ${
                preset === opt.id
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'border border-white/20 bg-black/45 text-slate-200 backdrop-blur-sm hover:border-emerald-400/60'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}