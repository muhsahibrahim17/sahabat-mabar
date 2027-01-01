import type { CoreMatchSnapshot, CorePlayerHudExtra } from '../../shared/matchCore/index.ts';
import { useEffect, useRef, useState } from 'react';
import { createMultiplayerClient, resolveMultiplayerUrl, type MultiplayerStatus } from '../../lib/multiplayerClient';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MobileLandscapePrompt } from './MobileLandscapePrompt';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import {
  Camera,
  Maximize2,
  Minimize2,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
  Map as MapIcon,
  Radio,
  Gauge,
  Bot,
  Palette,
  Settings,
  X,
  Clock,
  Mic,
  TreePine,
  Gamepad2,
} from 'lucide-react';
import {
  createDustCloudTexture,
  createSkyTexture,
  type ArenaSurfaceKind,
  type SurfaceTheme,
} from './arenaTextures';
import {
  createAnimeGlowTexture,
  createBallTrailTexture,
  createShockwaveRingTexture,
} from './animePlayerShader';
import {
  createKampungAudioEngine,
  type KampungAudioEngine,
} from './kampungAudio';
import { buildKampungWorld } from './kampungProps';
import {
  ENABLE_CUSTOM_GLB,
  loadCustomPlayerTemplate,
  disposeCustomPlayerTemplate,
  clearJerseyTextureCache,
  type LoadedPlayerTemplate,
} from './playerModelLoader';
import {
  setFirstPersonVisibility,
  updatePovDirection,
  createArenaSimulation,
  stepArenaSimulation,
  applyRemoteSnapshotFrame,
  pushRemoteSnapshot,
  renderCoreShout,
  type GoalEvent,
  type RestartEvent,
} from './arenaSimulation';
import {
  createInitialManualInput,
  VirtualGamepad,
  type ManualControlInput,
  type ManualHudSnapshot,
  type XpPopupItem,
} from './VirtualGamepad';
import type { GameId, MabarSession, ParticipantTicket, GoalScorerRecord } from '../../types/mabar';

export type CameraPreset =
  | 'first-person'
  | 'follow-side'
  | 'pro-behind'
  | 'dynamic-wide'
  | 'cinematic'
  | 'coop'
  | 'drone'
  | 'free';

interface Arena3DKampungProps {
  session: MabarSession;
  approvedTickets: ParticipantTicket[];
  myTicketCode: string | null;
  isLive: boolean;
  canControl?: boolean;
  onScoreChange?: (scoreA: number, scoreB: number, scorers: GoalScorerRecord[]) => void;
  onMatchEnd?: (scoreA: number, scoreB: number, scorers: GoalScorerRecord[]) => void;
  onSwitch2D: () => void;
}

const MATCH_DURATION_SECONDS = 300; // 5 menit (berakhir dengan tulisan Maghrib)

const CAMERA_OPTIONS: Array<{
  id: CameraPreset;
  label: string;
  desc: string;
}> = [
  {
    id: 'first-person',
    label: 'Sudut Mata (POV)',
    desc: 'Pandangan mata orang pertama realistis — lihat bola di kaki & lapangan langsung',
  },
  {
    id: 'follow-side',
    label: 'Samping Individu',
    desc: 'Fokus karaktermu (65%) + bola (35%) dari samping — arah joystick konsisten',
  },
  {
    id: 'pro-behind',
    label: 'Pro (Belakang)',
    desc: 'Sudut orang ketiga di belakang punggung karaktermu menghadap bola',
  },
  {
    id: 'dynamic-wide',
    label: 'Dynamic Wide',
    desc: 'Siaran TV dinamis mengikuti bola & zoom serangan',
  },
  {
    id: 'cinematic',
    label: 'Sinematik',
    desc: 'Kamera rendah pinggir lapangan menyorot pemain anime, debu & warung',
  },
  {
    id: 'coop',
    label: 'Co-op',
    desc: 'Kamera tinggi & lebar membaca formasi seluruh lapangan',
  },
  {
    id: 'drone',
    label: 'Taktis',
    desc: 'Sudut drone atas memantau posisi pemain & Bot AI',
  },
  {
    id: 'free',
    label: 'Bebas',
    desc: 'Geser jari/mouse untuk putar 360° & cubit zoom',
  },
];

const GoldenHourColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.14 },
    uWarmGain: { value: new THREE.Vector3(1.045, 1.005, 0.94) },
    uShadowLift: { value: new THREE.Vector3(0.012, 0.016, 0.028) },
    uVignette: { value: 0.22 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uWarmGain;
    uniform vec3 uShadowLift;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = col * uWarmGain + uShadowLift * (1.0 - smoothstep(0.0, 0.55, lum));
      col = (col - 0.5) * uContrast + 0.5;
      float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l2), col, uSaturation);
      vec2 p = vUv - 0.5;
      float vig = smoothstep(0.82, 0.26, dot(p, p) * 2.15);
      col *= mix(1.0 - uVignette, 1.0, vig);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

function formatMatchClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function getArenaKind(gameId: GameId): ArenaSurfaceKind {
  if (gameId === 'sepak-bola' || gameId === 'mini-soccer') return 'football';
  if (gameId === 'futsal') return 'futsal';
  if (
    gameId === 'bulutangkis' ||
    gameId === 'voli' ||
    gameId === 'pickleball' ||
    gameId === 'tenis-meja'
  ) {
    return 'court';
  }
  return 'community';
}

function getArenaDimensions(kind: ArenaSurfaceKind): { halfW: number; halfD: number } {
  switch (kind) {
    case 'football':
      return { halfW: 52.5, halfD: 34 };
    case 'futsal':
      return { halfW: 20, halfD: 10 };
    case 'court':
      return { halfW: 13.5, halfD: 8.5 };
    case 'community':
      return { halfW: 14, halfD: 10 };
  }
}

interface DustPuff {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
}

interface WindStreak {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ConfettiBit {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export function Arena3DKampung({
  session,
  approvedTickets,
  myTicketCode,
  isLive,
  canControl = false,
  onScoreChange,
  onMatchEnd,
  onSwitch2D,
}: Arena3DKampungProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<KampungAudioEngine | null>(null);

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(() => {
    try {
      const saved = window.localStorage.getItem('sahabat_mabar_cam_preset') as CameraPreset | null;
      if (saved && (['first-person', 'follow-side', 'pro-behind', 'dynamic-wide', 'cinematic', 'coop', 'drone', 'free'] as string[]).includes(saved)) return saved;
    } catch {
      // Abaikan error akses localStorage
    }
    return 'follow-side';
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('sahabat_mabar_cam_preset', cameraPreset);
    } catch {
      // Abaikan error akses localStorage
    }
  }, [cameraPreset]);
  const [surfaceTheme, setSurfaceTheme] = useState<SurfaceTheme>('tanah-merah');
  const [quality, setQuality] = useState<'standar' | 'hemat'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'hemat' : 'standar',
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hudMenuOpen, setHudMenuOpen] = useState(false);
  const hudSwipeStartYRef = useRef<number | null>(null);

  useEffect(() => {
    const html = document.documentElement;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    html.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    html.style.overscrollBehavior = 'none';
    const rafId = window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevBodyOverflow;
      html.style.overflow = prevHtmlOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      html.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, []);

  const closeHudMenu = () => {
    setHudMenuOpen(false);
    setSettingsOpen(false);
  };

  const handleEdgeSwipeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    hudSwipeStartYRef.current = e.clientY;
  };
  const handleEdgeSwipeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hudSwipeStartYRef.current === null) return;
    if (e.clientY - hudSwipeStartYRef.current > 18) {
      hudSwipeStartYRef.current = null;
      setHudMenuOpen(true);
    }
  };
  const handleEdgeSwipeEnd = () => {
    hudSwipeStartYRef.current = null;
  };

  const handleBarSwipeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const tgt = e.target as HTMLElement | null;
    if (tgt && tgt.closest('button, input, select, textarea, a, [data-settings-panel]')) return;
    hudSwipeStartYRef.current = e.clientY;
  };
  const handleBarSwipeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hudSwipeStartYRef.current === null) return;
    if (e.clientY - hudSwipeStartYRef.current < -22) {
      hudSwipeStartYRef.current = null;
      closeHudMenu();
    }
  };

  const [manualMode, setManualMode] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [ambienceEnabled, setAmbienceEnabled] = useState(true);
  const [voicesEnabled, setVoicesEnabled] = useState(true);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [previewLive, setPreviewLive] = useState(false);
  const [goalBanner, setGoalBanner] = useState<GoalEvent | null>(null);
  const [restartBanner, setRestartBanner] = useState<RestartEvent | null>(null);
  const [simScore, setSimScore] = useState<{ a: number; b: number }>({ a: 0, b: 0 });
  const mpUrlRef = useRef<string>(resolveMultiplayerUrl());
  const [mpStatus, setMpStatus] = useState<MultiplayerStatus | 'local'>(() => (mpUrlRef.current ? 'connecting' : 'local'));
  const [mpBadge, setMpBadge] = useState<{ online: number; team: 'A' | 'B'; jersey: number; pingMs: number } | null>(null);
  const [matchSeconds, setMatchSeconds] = useState(0);
  const [webglError, setWebglError] = useState(false);
  const [customTemplate, setCustomTemplate] = useState<LoadedPlayerTemplate | null>(null);

  const [manualHud, setManualHud] = useState<ManualHudSnapshot>({
    playerName: 'Pemain',
    jerseyNumber: 1,
    stamina: 100,
    jurus: 25,
    hasBall: false,
    teamHasBall: false,
    shootCharge: 0,
    isSliding: false,
    isHolding: false,
    requestPassActive: false,
  });
  const [xpPopups, setXpPopups] = useState<XpPopupItem[]>([]);

  const manualInputRef = useRef<ManualControlInput>(createInitialManualInput(true));
  const manualHudRef = useRef<ManualHudSnapshot>(manualHud);
  const xpIdCounterRef = useRef(1);

  const cameraPresetRef = useRef<CameraPreset>(cameraPreset);
  const isEffectiveLive = isLive || previewLive;
  const isLiveRef = useRef<boolean>(isEffectiveLive);
  const matchSecondsRef = useRef<number>(0);
  const lastReportedSecRef = useRef<number>(-1);
  const matchEndedRef = useRef<boolean>(session.status === 'finished');
  const [isMaghribEnded, setIsMaghribEnded] = useState<boolean>(session.status === 'finished');
  const [maghribDismissed, setMaghribDismissed] = useState<boolean>(false);
  const scorersRef = useRef<GoalScorerRecord[]>(session.goalScorers ?? []);
  const [matchScorers, setMatchScorers] = useState<GoalScorerRecord[]>(session.goalScorers ?? []);
  const onScoreChangeRef = useRef(onScoreChange);
  const onMatchEndRef = useRef(onMatchEnd);
  useEffect(() => { onScoreChangeRef.current = onScoreChange; }, [onScoreChange]);
  useEffect(() => { onMatchEndRef.current = onMatchEnd; }, [onMatchEnd]);
  useEffect(() => {
    if (session.status === 'finished') {
      matchEndedRef.current = true;
      setIsMaghribEnded(true);
      if (session.goalScorers && session.goalScorers.length > 0) {
        scorersRef.current = session.goalScorers;
        setMatchScorers(session.goalScorers);
      }
    } else if (session.status === 'checkin_10m' || session.status === 'open_registration') {
      matchEndedRef.current = false;
      matchSecondsRef.current = 0;
      lastReportedSecRef.current = -1;
      scorersRef.current = [];
      setMatchScorers([]);
      setMatchSeconds(0);
      setIsMaghribEnded(false);
      setMaghribDismissed(false);
      setSimScore({ a: 0, b: 0 });
    }
  }, [session.id, session.status]);
  const arenaKind = getArenaKind(session.gameId);
  const canUseManualGamepad =
    canControl &&
    !isMaghribEnded &&
    manualMode &&
    isEffectiveLive &&
    (arenaKind === 'football' || arenaKind === 'futsal');

  const prevScoreRef = useRef<{ a: number; b: number }>({
    a: session.scoreA ?? 0,
    b: session.scoreB ?? 0,
  });

  useEffect(() => {
    manualInputRef.current.enabled = canControl && !isMaghribEnded && manualMode;
  }, [canControl, isMaghribEnded, manualMode]);

  useEffect(() => {
    manualHudRef.current = manualHud;
  }, [manualHud]);

  // Kontrol Keyboard PC (WASD / Panah + Shift Lari + J Umpan/Tahan + K Terobos/Minta Oper + L/Space Tendang/Tekel + U Tahan/Gocek)
  useEffect(() => {
    if (!canUseManualGamepad) return;
    const keys = new Set<string>();
    let shootKeyDownAt: number | null = null;

    const syncMoveFromKeys = () => {
      let mx = 0;
      let mz = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
      const len = Math.hypot(mx, mz);
      manualInputRef.current.moveX = len > 0 ? mx / len : 0;
      manualInputRef.current.moveZ = len > 0 ? mz / len : 0;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const code = e.code;
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)
      ) {
        e.preventDefault();
      }
      if (!keys.has(code)) {
        keys.add(code);
        const attack = manualHudRef.current.hasBall;

        if (code === 'ShiftLeft' || code === 'ShiftRight') {
          manualInputRef.current.sprint = true;
        } else if (code === 'KeyJ') {
          if (attack) {
            manualInputRef.current.passIsLob = false;
            manualInputRef.current.passTriggered = true;
          } else {
            manualInputRef.current.hold = true;
          }
        } else if (code === 'KeyK') {
          if (attack) manualInputRef.current.throughTriggered = true;
          else manualInputRef.current.requestPassTriggered = true;
        } else if (code === 'KeyL' || code === 'Space') {
          if (attack) {
            shootKeyDownAt = performance.now();
            manualInputRef.current.shootCharging = true;
            manualInputRef.current.shootChargePower = 0.25;
          } else {
            manualInputRef.current.tackleTriggered = true;
          }
        } else if (code === 'KeyU') {
          manualInputRef.current.hold = true;
        } else if (code === 'KeyE') {
          manualInputRef.current.feintTriggered = true;
        }
      }
      syncMoveFromKeys();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      keys.delete(code);
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        manualInputRef.current.sprint = false;
      } else if (code === 'KeyJ' || code === 'KeyU') {
        manualInputRef.current.hold = false;
      } else if ((code === 'KeyL' || code === 'Space') && shootKeyDownAt !== null) {
        const heldMs = performance.now() - shootKeyDownAt;
        shootKeyDownAt = null;
        manualInputRef.current.shootCharging = false;
        manualInputRef.current.shootChargePower = 0;
        manualInputRef.current.shootPowerSnapshot = Math.min(1, Math.max(0.25, heldMs / 680));
        manualInputRef.current.shootTriggered = true;
      }
      syncMoveFromKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      manualInputRef.current.moveX = 0;
      manualInputRef.current.moveZ = 0;
      manualInputRef.current.sprint = false;
      manualInputRef.current.hold = false;
    };
  }, [canUseManualGamepad]);

  useEffect(() => {
    const engine = createKampungAudioEngine({
      master: false,
      sfx: true,
      ambience: true,
      voices: true,
    });
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.updateFlags(
      {
        master: soundEnabled,
        sfx: sfxEnabled,
        ambience: ambienceEnabled,
        voices: voicesEnabled,
      },
      isEffectiveLive,
    );
  }, [soundEnabled, sfxEnabled, ambienceEnabled, voicesEnabled, isEffectiveLive]);

  useEffect(() => {
    if (!ENABLE_CUSTOM_GLB) return;
    let active = true;
    let loaded: LoadedPlayerTemplate | null = null;
    void loadCustomPlayerTemplate().then((tpl) => {
      if (!tpl) return;
      if (active) {
        loaded = tpl;
        setCustomTemplate(tpl);
      } else {
        disposeCustomPlayerTemplate(tpl);
      }
    });
    return () => {
      active = false;
      if (loaded) disposeCustomPlayerTemplate(loaded);
      clearJerseyTextureCache();
    };
  }, []);

  useEffect(() => {
    cameraPresetRef.current = cameraPreset;
  }, [cameraPreset]);

  useEffect(() => {
    isLiveRef.current = isEffectiveLive;
    if (!isEffectiveLive) {
      matchSecondsRef.current = 0;
      lastReportedSecRef.current = 0;
      setMatchSeconds(0);
    } else if (previewLive && !isLive) {
      matchSecondsRef.current = 0;
      lastReportedSecRef.current = 0;
      setMatchSeconds(0);
      setSimScore({ a: 0, b: 0 });
    }
  }, [isEffectiveLive, previewLive, isLive]);

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsOpen]);

  useEffect(() => {
    const nextA = session.scoreA ?? 0;
    const nextB = session.scoreB ?? 0;
    if (!isEffectiveLive && nextA > prevScoreRef.current.a) {
      setGoalBanner({ scoringTeam: 'A', scorerName: session.teamAName, scorerJersey: 0 });
      window.setTimeout(() => setGoalBanner(null), 3200);
    } else if (!isEffectiveLive && nextB > prevScoreRef.current.b) {
      setGoalBanner({ scoringTeam: 'B', scorerName: session.teamBName, scorerJersey: 0 });
      window.setTimeout(() => setGoalBanner(null), 3200);
    }
    prevScoreRef.current = { a: nextA, b: nextB };
  }, [session.scoreA, session.scoreB, session.teamAName, session.teamBName]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      audioRef.current?.updateFlags(
        {
          master: true,
          sfx: sfxEnabled,
          ambience: ambienceEnabled,
          voices: voicesEnabled,
        },
        isEffectiveLive,
      );
      audioRef.current?.unlock();
      audioRef.current?.playWhistle();
    }
  };

  const handleTestVoice = () => {
    setSoundEnabled(true);
    setAmbienceEnabled(true);
    setVoicesEnabled(true);
    setSfxEnabled(true);
    audioRef.current?.testVoiceAndAmbience();
  };

  const toggleFullscreen = async () => {
    const el = wrapperRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!el) return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      } else {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      }
    } catch {
      // Abaikan
    }
  };

  const approvedKey = approvedTickets
    .map((t) => `${t.ticketCode}:${t.preferredTeam}:${t.preferredRole}:${t.jerseyNumber}`)
    .join('|');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const kind = getArenaKind(session.gameId);
    const { halfW, halfD } = getArenaDimensions(kind);
    const isStandard = quality === 'standar';

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: isStandard,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = Math.max(240, container.clientWidth);
    const height = Math.max(180, container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, isStandard ? 1.75 : 1);
    renderer.setSize(width, height);
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = surfaceTheme === 'tanah-merah' ? 1.08 : 1.04;
    renderer.shadowMap.enabled = isStandard;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const skyTex = createSkyTexture(surfaceTheme);
    scene.background = skyTex;
    const fogScale = Math.max(1, halfW / 24);
    scene.fog = new THREE.FogExp2(
      surfaceTheme === 'tanah-merah' ? 0xdcb788 : 0xe0aa7f,
      (surfaceTheme === 'tanah-merah' ? 0.0062 : 0.0074) / Math.pow(fogScale, 0.85),
    );

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.2, Math.max(260, halfW * 7.8));
    camera.position.set(0, 10.5 * Math.min(2.1, fogScale), 25 * Math.min(2.1, fogScale));

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minPolarAngle = 0.16;
    controls.minDistance = 5;
    controls.maxDistance = Math.max(68, halfW * 2.8);
    controls.target.set(0, 0.9, 0);

    // Kamera tidak berubah sendiri saat layar tersentuh; OrbitControls hanya aktif di preset 'free'.
    controls.enabled = cameraPresetRef.current === 'free';

    const hemi = new THREE.HemisphereLight(
      0xfff0cc,
      surfaceTheme === 'tanah-merah' ? 0x7d5732 : 0x355331,
      surfaceTheme === 'tanah-merah' ? 1.02 : 0.94,
    );
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xffdca0, 2.9);
    sunLight.position.set(
      -Math.max(48, halfW * 1.45),
      Math.max(17, halfW * 0.62),
      Math.max(16, halfD * 0.65),
    );
    if (isStandard) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.camera.near = 10;
      sunLight.shadow.camera.far = Math.max(148, Math.hypot(halfW * 2.6, halfD * 2.6) + 95);
      const d = Math.max(40, Math.ceil(Math.hypot(halfW, halfD) + 12));
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.00035;
      sunLight.shadow.normalBias = 0.045;
      sunLight.shadow.radius = 2.6;
    }
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x9bc4ff, 0.48);
    fillLight.position.set(Math.max(36, halfW * 1.1), Math.max(18, halfW * 0.5), Math.max(28, halfD * 1.1));
    scene.add(fillLight);

    const world = buildKampungWorld({
      halfW,
      halfD,
      kind,
      surfaceTheme,
      isStandardQuality: isStandard,
      adBanner: {
        mainText: session.adBannerMain ?? '',
        subText: session.adBannerSub ?? '',
        logoUrl: session.adBannerLogoUrl ?? '',
      },
    });
    scene.add(world.group);

    const sim = createArenaSimulation({
      maxSlots: session.maxSlots,
      approvedTickets,
      myTicketCode,
      halfW,
      halfD,
      goalHalfW: world.goalHalfW,
      goalHeight: world.goalHeight,
      kind,
      surfaceTheme,
      castShadows: isStandard,
      customTemplate,
    });
    scene.add(sim.group);

    let remoteSnap: CoreMatchSnapshot | null = null;
    let remoteHudExtra: CorePlayerHudExtra | null = null;
    let remoteOnline = 0;
    let remoteTeam: 'A' | 'B' = 'A';
    let remoteJersey = 10;
    let remotePing = 0;
    let remoteMyIdx: number | null = null;
    let prevRemoteLive = isLiveRef.current;

    const mpUrl = mpUrlRef.current;
    const mpClient = mpUrl
      ? createMultiplayerClient({
          url: mpUrl,
          roomCode: session.roomCode || session.id || 'SM1',
          ticketCode: myTicketCode,
          preferredTeam: myTicketCode
            ? approvedTickets.find((t) => t.ticketCode === myTicketCode)?.preferredTeam
            : undefined,
          maxSlots: session.maxSlots,
          approvedTickets: approvedTickets.map((t) => ({
            ticketCode: t.ticketCode,
            playerName: t.playerName,
            jerseyNumber: t.jerseyNumber,
            preferredTeam: t.preferredTeam,
            preferredRole: t.preferredRole,
            preferredSlot: t.preferredSlot,
          })),
          halfW,
          halfD,
          goalHalfW: world.goalHalfW,
          goalHeight: world.goalHeight,
          kind,
          surfaceTheme,
          isLive: isLiveRef.current,
          onStatus: (st) => setMpStatus(st),
          onWelcome: (w) => {
            remoteMyIdx = w.assignedPlayerIndex;
            remoteTeam = w.assignedTeam;
            remoteJersey = w.jerseyNumber;
            remoteOnline = w.playersOnline;
            remoteSnap = w.snapshot;
            pushRemoteSnapshot(sim, w.snapshot, true);
            sim.povDirX = w.assignedTeam === 'B' ? -1 : 1;
            setMpBadge({ online: remoteOnline, team: remoteTeam, jersey: remoteJersey, pingMs: remotePing });
            if (Array.isArray(w.scorers)) {
              scorersRef.current = w.scorers.map((s) => ({ ...s }));
              setMatchScorers(scorersRef.current.map((s) => ({ ...s })));
            }
            setSimScore({ a: w.snapshot.scoreA, b: w.snapshot.scoreB });
          },
          onSnapshot: (snap, hudExtra, online, _live, snapScorers) => {
            remoteSnap = snap;
            pushRemoteSnapshot(sim, snap);
            remoteHudExtra = hudExtra;
            remoteOnline = online;
            matchSecondsRef.current = snap.matchTimeSec;
            const whole = Math.floor(snap.matchTimeSec);
            if (whole !== lastReportedSecRef.current) {
              lastReportedSecRef.current = whole;
              setMatchSeconds(whole);
            }
            if (snap.matchEnded && !matchEndedRef.current) {
              if (Array.isArray(snapScorers)) {
                scorersRef.current = snapScorers.map((s) => ({ ...s }));
                setMatchScorers(scorersRef.current.map((s) => ({ ...s })));
              }
              matchEndedRef.current = true;
              setMatchSeconds(MATCH_DURATION_SECONDS);
              setIsMaghribEnded(true);
              setMaghribDismissed(false);
              audioRef.current?.playWhistle();
              window.setTimeout(() => audioRef.current?.playWhistle(), 320);
              onMatchEndRef.current?.(snap.scoreA, snap.scoreB, scorersRef.current.map((s) => ({ ...s })));
            }
          },
          onEvents: (evt) => {
            lastBallSpeed = evt.ballSpeed;
            if (evt.shoutRequests.length > 0) {
              for (const req of evt.shoutRequests) renderCoreShout(sim, req);
            }
            for (const dp of evt.sprintDust) spawnDustPuff(dp.x, dp.z, 0.95);
            if (evt.xpPopups.length > 0) {
              for (const xp of evt.xpPopups) {
                const id = xpIdCounterRef.current++;
                setXpPopups((prev) => [...prev.slice(-2), { id, ...xp }]);
                window.setTimeout(() => {
                  setXpPopups((prev) => prev.filter((item) => item.id !== id));
                }, 1450);
              }
            }
            if (evt.kicked) {
              const teamColor = sim.lastTouchTeam === 'A' ? 0xff9f2e : 0x38bdf8;
              spawnDustPuff(evt.kickX, evt.kickZ, evt.isPowerShot ? 1.8 : 1.25);
              spawnShockwave(evt.kickX, evt.kickY, evt.kickZ, evt.kickDirX, evt.kickDirZ, teamColor, evt.isPowerShot);
              if (evt.isPowerShot) {
                hitStopTimer = evt.triggerHitStop;
                shakeTimer = 0.28;
                shakeIntensity = 0.26;
              }
              audioRef.current?.playKick(evt.isPowerShot);
            }
            if (evt.hitPost) audioRef.current?.playPostClang();
            if (evt.shout) audioRef.current?.speakShout(evt.shout.text, evt.shout.category, evt.shout.speakerSeed);
            if (evt.whistle) {
              trailFilled = 0;
              audioRef.current?.playWhistle();
            }
            if (evt.goal) {
              const netHandle = evt.goal.scoringTeam === 'A' ? world.netRight : world.netLeft;
              netHandle?.triggerRipple(1.55);
              spawnConfetti(sim.ballX, 1.6, sim.ballZ);
              shakeTimer = 0.42;
              shakeIntensity = 0.34;
              audioRef.current?.playGoalCheer();
              setSimScore({ a: evt.scoreA, b: evt.scoreB });
              const g = evt.goal;
              let snapshot: GoalScorerRecord[];
              if (Array.isArray(evt.scorers)) {
                scorersRef.current = evt.scorers.map((s) => ({ ...s }));
                snapshot = scorersRef.current.map((s) => ({ ...s }));
              } else {
                const existing = scorersRef.current.find(
                (s) => s.team === g.scoringTeam && s.name === g.scorerName && s.jerseyNumber === g.scorerJersey,
              );
              if (existing) {
                existing.goals += 1;
                if (g.isOwnGoal) existing.ownGoals = (existing.ownGoals ?? 0) + 1;
              } else {
                scorersRef.current.push({
                  team: g.scoringTeam,
                  name: g.scorerName,
                  jerseyNumber: g.scorerJersey,
                  goals: 1,
                  ownGoals: g.isOwnGoal ? 1 : undefined,
                });
              }
              snapshot = scorersRef.current.map((s) => ({ ...s }));
              }
              setMatchScorers(snapshot);
              prevScoreRef.current = { a: evt.scoreA, b: evt.scoreB };
              onScoreChangeRef.current?.(evt.scoreA, evt.scoreB, snapshot);
              setGoalBanner(g);
              window.setTimeout(() => {
                setGoalBanner((curr) => (curr && curr.scorerName === g.scorerName ? null : curr));
              }, 3300);
            }
            if (evt.restartEvent) {
              const r = evt.restartEvent;
              if (r.kind === 'free-kick') window.setTimeout(() => audioRef.current?.playWhistle(), 190);
              setRestartBanner(r);
              window.setTimeout(() => {
                setRestartBanner((curr) =>
                  curr && curr.kind === r.kind && curr.team === r.team && curr.spotX === r.spotX ? null : curr,
                );
              }, r.kind === 'free-kick' ? 2950 : 2350);
            }
          },
          onRoster: (_meta, online) => {
            remoteOnline = online;
            setMpBadge({ online: remoteOnline, team: remoteTeam, jersey: remoteJersey, pingMs: remotePing });
          },
          onPing: (ms) => {
            remotePing = ms;
            setMpBadge({ online: remoteOnline, team: remoteTeam, jersey: remoteJersey, pingMs: remotePing });
          },
        })
      : null;

    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (isStandard) {
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))), 0.16, 0.5, 0.88);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
      const colorGradePass = new ShaderPass(GoldenHourColorGradeShader);
      if (surfaceTheme === 'rumput') {
        colorGradePass.uniforms.uWarmGain.value.set(1.03, 1.01, 0.96);
        colorGradePass.uniforms.uSaturation.value = 1.08;
      }
      composer.addPass(colorGradePass);
    }

    const trailTex = createBallTrailTexture();
    const shockwaveTex = createShockwaveRingTexture();
    const glowTex = createAnimeGlowTexture();
    const dustTex = createDustCloudTexture();

    const TRAIL_COUNT = isStandard ? 20 : 12;
    const trailHistory: THREE.Vector3[] = Array.from(
      { length: TRAIL_COUNT },
      () => new THREE.Vector3(),
    );
    let trailFilled = 0;

    const trailPosArr = new Float32Array(TRAIL_COUNT * 2 * 3);
    const trailUvArr = new Float32Array(TRAIL_COUNT * 2 * 2);
    const trailIndices: number[] = [];
    for (let i = 0; i < TRAIL_COUNT; i += 1) {
      const u = i / (TRAIL_COUNT - 1);
      trailUvArr[i * 4 + 0] = u;
      trailUvArr[i * 4 + 1] = 0;
      trailUvArr[i * 4 + 2] = u;
      trailUvArr[i * 4 + 3] = 1;
      if (i < TRAIL_COUNT - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        trailIndices.push(a, b, c, b, d, c);
      }
    }
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPosArr, 3));
    trailGeo.setAttribute('uv', new THREE.BufferAttribute(trailUvArr, 2));
    trailGeo.setIndex(trailIndices);

    const trailMat = new THREE.MeshBasicMaterial({
      map: trailTex,
      color: 0xffb347,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trailMesh = new THREE.Mesh(trailGeo, trailMat);
    trailMesh.frustumCulled = false;
    trailMesh.visible = false;
    scene.add(trailMesh);

    const ballGlowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffb347,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ballGlow = new THREE.Sprite(ballGlowMat);
    ballGlow.scale.set(1.5, 1.5, 1);
    scene.add(ballGlow);

    const ringGeo = new THREE.PlaneGeometry(1, 1);
    const streakGeo = new THREE.BoxGeometry(0.06, 0.06, 0.85);
    const shockwaves: ShockwaveRing[] = [];
    const streaks: WindStreak[] = [];

    const spawnShockwave = (
      x: number,
      y: number,
      z: number,
      dirX: number,
      dirZ: number,
      colorHex: number,
      isPower: boolean,
    ) => {
      const vertMat = new THREE.MeshBasicMaterial({
        map: shockwaveTex,
        color: colorHex,
        transparent: true,
        opacity: isPower ? 0.96 : 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const vertRing = new THREE.Mesh(ringGeo, vertMat);
      vertRing.position.set(x + dirX * 0.25, y, z + dirZ * 0.25);
      vertRing.lookAt(x + dirX * 5, y, z + dirZ * 5);
      scene.add(vertRing);
      shockwaves.push({
        mesh: vertRing,
        life: 0,
        maxLife: isPower ? 0.42 : 0.24,
        startScale: isPower ? 0.7 : 0.45,
        endScale: isPower ? 5.2 : 2.1,
        startOpacity: isPower ? 0.96 : 0.62,
      });

      if (isPower) {
        const gMat = new THREE.MeshBasicMaterial({
          map: shockwaveTex,
          color: surfaceTheme === 'tanah-merah' ? 0xf6c989 : 0xe2f5ff,
          transparent: true,
          opacity: 0.74,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const gRing = new THREE.Mesh(ringGeo, gMat);
        gRing.rotation.x = -Math.PI / 2;
        gRing.position.set(x, 0.08, z);
        scene.add(gRing);
        shockwaves.push({
          mesh: gRing,
          life: 0,
          maxLife: 0.56,
          startScale: 0.9,
          endScale: 6.4,
          startOpacity: 0.74,
        });

        const streakCount = isStandard ? 9 : 5;
        for (let i = 0; i < streakCount; i += 1) {
          const ang = (i / streakCount) * Math.PI * 2 + Math.random() * 0.3;
          const speed = 7 + Math.random() * 7;
          const vx = dirX * speed * 0.55 + Math.cos(ang) * speed * 0.5;
          const vy = 0.8 + Math.sin(ang) * speed * 0.32;
          const vz = dirZ * speed * 0.55 + Math.sin(ang) * speed * 0.5;
          const sm = new THREE.MeshBasicMaterial({
            color: i % 2 === 0 ? 0xffffff : colorHex,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const sMesh = new THREE.Mesh(streakGeo, sm);
          sMesh.position.set(x, y, z);
          sMesh.lookAt(x + vx, y + vy, z + vz);
          scene.add(sMesh);
          streaks.push({
            mesh: sMesh,
            vx,
            vy,
            vz,
            life: 0,
            maxLife: 0.24 + Math.random() * 0.14,
          });
        }
      }
    };

    const dustPuffs: DustPuff[] = [];
    const spawnDustPuff = (x: number, z: number, intensity: number) => {
      if (dustPuffs.length > (isStandard ? 62 : 26)) return;
      const mat = new THREE.SpriteMaterial({
        map: dustTex,
        transparent: true,
        opacity: 0.56 * intensity,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x + (Math.random() - 0.5) * 0.35, 0.28, z + (Math.random() - 0.5) * 0.35);
      const startScale = 0.78 * intensity;
      sprite.scale.set(startScale, startScale * 0.8, 1);
      scene.add(sprite);
      dustPuffs.push({
        sprite,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 0.4 + Math.random() * 0.45,
        vz: (Math.random() - 0.5) * 0.9,
        life: 0,
        maxLife: 0.92 + Math.random() * 0.55,
        startScale,
        endScale: 2.35 * intensity + Math.random() * 0.9,
      });
    };

    const confetti: ConfettiBit[] = [];
    const confettiGeo = new THREE.BoxGeometry(0.16, 0.16, 0.04);
    const spawnConfetti = (x: number, y: number, z: number) => {
      const colors = [0xdc2626, 0x2563eb, 0xfacc15, 0xffffff];
      for (let i = 0; i < 32; i += 1) {
        const mesh = new THREE.Mesh(
          confettiGeo,
          new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true }),
        );
        mesh.position.set(x, y, z);
        scene.add(mesh);
        confetti.push({
          mesh,
          vx: (Math.random() - 0.5) * 8,
          vy: 3.5 + Math.random() * 5.2,
          vz: (Math.random() - 0.5) * 8,
          life: 0,
          maxLife: 1.4 + Math.random() * 0.8,
        });
      }
    };

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, entry.contentRect.width);
        const h = Math.max(180, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer?.setSize(w, h);
        bloomPass?.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      }
    });
    resizeObserver.observe(container);

    const desiredPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const currentTarget = new THREE.Vector3(0, 0.9, 0);
    const tmpPrevBall = new THREE.Vector3();
    const tmpCurrBall = new THREE.Vector3();
    const tmpSegDir = new THREE.Vector3();
    const tmpCamDir = new THREE.Vector3();
    const tmpSide = new THREE.Vector3();
    const pitchScale = Math.max(0.7, Math.min(2.25, halfW / 24));
    const followScale = Math.max(0.82, Math.min(1.22, halfW / 32));
    const dynScale = Math.max(0.78, Math.min(1.58, halfW / 28));

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;
    let elapsed = 0;
    let hitStopTimer = 0;
    let shakeTimer = 0;
    let shakeIntensity = 0;
    let lastBallSpeed = 0;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      if (mpClient && isLiveRef.current !== prevRemoteLive) { prevRemoteLive = isLiveRef.current; mpClient.sendSetLive(isLiveRef.current); }
      if (!mpClient && isLiveRef.current && !matchEndedRef.current) {
          matchSecondsRef.current += dt;
          if (matchSecondsRef.current >= MATCH_DURATION_SECONDS) {
            matchSecondsRef.current = MATCH_DURATION_SECONDS;
            matchEndedRef.current = true;
            setMatchSeconds(MATCH_DURATION_SECONDS);
            setIsMaghribEnded(true);
            setMaghribDismissed(false);
            audioRef.current?.playWhistle();
            window.setTimeout(() => audioRef.current?.playWhistle(), 320);
            onMatchEndRef.current?.(
              sim.simScoreA,
              sim.simScoreB,
              scorersRef.current.map((s) => ({ ...s })),
            );
          } else {
            const wholeSec = Math.floor(matchSecondsRef.current);
            if (wholeSec !== lastReportedSecRef.current) {
              lastReportedSecRef.current = wholeSec;
              setMatchSeconds(wholeSec);
            }
          }
        }

        if (hitStopTimer > 0) {
          hitStopTimer = Math.max(0, hitStopTimer - dt);
        } else if (!matchEndedRef.current) {
        tmpPrevBall.set(sim.ballX, sim.ballY, sim.ballZ);
        let step;
        if (mpClient) {
          mpClient.sendInput(manualInputRef.current, now);
          if (remoteSnap) {
            applyRemoteSnapshotFrame(sim, remoteSnap, dt, remoteMyIdx, remoteHudExtra);
            const cp = sim.controlledPlayer;
            if (cp && now - lastHudSync > 65) {
              lastHudSync = now;
              const fx = manualInputRef.current.camFwdX;
              const fz = manualInputRef.current.camFwdZ;
              const fl = Math.hypot(fx, fz) || 1;
              const bdx = sim.ballX - cp.x;
              const bdz = sim.ballZ - cp.z;
              const bDist = Math.hypot(bdx, bdz);
              const dotFwd = bDist > 0.01 ? (bdx * (fx / fl) + bdz * (fz / fl)) / bDist : 1;
              const dotRight = bDist > 0.01 ? (bdx * -(fz / fl) + bdz * (fx / fl)) / bDist : 0;
              setManualHud({
                playerName: cp.name,
                jerseyNumber: cp.jerseyNumber,
                stamina: cp.stamina,
                jurus: remoteHudExtra?.j ?? sim.jurusMeter,
                hasBall: remoteHudExtra?.hb ?? false,
                teamHasBall: remoteHudExtra?.thb ?? false,
                shootCharge: manualInputRef.current.shootCharging ? manualInputRef.current.shootChargePower : 0,
                isSliding: cp.slideTimer > 0,
                isHolding: manualInputRef.current.hold,
                requestPassActive: (remoteHudExtra?.rp ?? 0) > 0,
                ballRelAngleDeg: (Math.atan2(dotRight, dotFwd) * 180) / Math.PI,
                ballDistM: bDist,
                isFirstPerson: sim.isFirstPerson,
              });
            }
          }
          step = {
            kicked: false, isPowerShot: false, hitPost: false,
            kickX: 0, kickY: 0, kickZ: 0, kickDirX: 1, kickDirZ: 0,
            ballSpeed: lastBallSpeed, triggerHitStop: 0, sprintDust: [],
            goal: null, restartEvent: null, whistle: false, shout: null,
            shoutRequests: [], hud: null, xpPopups: [],
          };
        } else {
          step = stepArenaSimulation(sim, dt, isLiveRef.current, manualInputRef.current);
        }
        lastBallSpeed = step.ballSpeed;

        // Sinkronisasi HUD manual (~15 Hz agar React tetap enteng & 60 FPS)
        if (step.hud && now - lastHudSync > 65) {
          lastHudSync = now;
          setManualHud(step.hud);
        }

        // Tampilkan popup +XP melayang selama 1.5 detik
        if (step.xpPopups.length > 0) {
          for (const xp of step.xpPopups) {
            const id = xpIdCounterRef.current++;
            setXpPopups((prev) => [...prev.slice(-2), { id, ...xp }]);
            window.setTimeout(() => {
              setXpPopups((prev) => prev.filter((item) => item.id !== id));
            }, 1450);
          }
        }

        tmpCurrBall.set(sim.ballX, sim.ballY, sim.ballZ);
        if (step.whistle || tmpPrevBall.distanceTo(tmpCurrBall) > 5.0) {
          trailFilled = 0;
        }

        for (let i = TRAIL_COUNT - 1; i > 0; i -= 1) {
          trailHistory[i].copy(trailHistory[i - 1]);
        }
        trailHistory[0].copy(tmpCurrBall);
        if (trailFilled < TRAIL_COUNT) trailFilled += 1;

        for (const dp of step.sprintDust) spawnDustPuff(dp.x, dp.z, 0.95);

        if (step.kicked) {
          const teamColor = sim.lastTouchTeam === 'A' ? 0xff9f2e : 0x38bdf8;
          spawnDustPuff(step.kickX, step.kickZ, step.isPowerShot ? 1.8 : 1.25);
          spawnShockwave(
            step.kickX,
            step.kickY,
            step.kickZ,
            step.kickDirX,
            step.kickDirZ,
            teamColor,
            step.isPowerShot,
          );
          if (step.isPowerShot) {
            hitStopTimer = step.triggerHitStop;
            shakeTimer = 0.28;
            shakeIntensity = 0.26;
          }
          audioRef.current?.playKick(step.isPowerShot);
        }

        if (step.hitPost) {
          audioRef.current?.playPostClang();
        }

        if (step.shout) {
          audioRef.current?.speakShout(
            step.shout.text,
            step.shout.category,
            step.shout.speakerSeed,
          );
        }

        if (step.whistle) audioRef.current?.playWhistle();
        if (step.goal) {
          const netHandle = step.goal.scoringTeam === 'A' ? world.netRight : world.netLeft;
          netHandle?.triggerRipple(1.55);
          spawnConfetti(sim.ballX, 1.6, sim.ballZ);
          shakeTimer = 0.42;
          shakeIntensity = 0.34;
          audioRef.current?.playGoalCheer();
          setSimScore({ a: sim.simScoreA, b: sim.simScoreB });
          const g = step.goal;
          if (g && isLiveRef.current) {
            const existing = scorersRef.current.find(
              (s) =>
                s.team === g.scoringTeam &&
                s.name === g.scorerName &&
                s.jerseyNumber === g.scorerJersey,
            );
            if (existing) {
              existing.goals += 1;
              if (g.isOwnGoal) existing.ownGoals = (existing.ownGoals ?? 0) + 1;
            } else {
              scorersRef.current.push({
                team: g.scoringTeam,
                name: g.scorerName,
                jerseyNumber: g.scorerJersey,
                goals: 1,
                ownGoals: g.isOwnGoal ? 1 : undefined,
              });
            }
            const snapshot = scorersRef.current.map((s) => ({ ...s }));
            setMatchScorers(snapshot);
            prevScoreRef.current = { a: sim.simScoreA, b: sim.simScoreB };
            onScoreChangeRef.current?.(sim.simScoreA, sim.simScoreB, snapshot);
          }
          setGoalBanner(step.goal);
          window.setTimeout(() => {
            setGoalBanner((curr) =>
              curr && curr.scorerName === step.goal?.scorerName ? null : curr,
            );
          }, 3300);
        }
        if (step.restartEvent) {
          const evt = step.restartEvent;
          if (evt.kind === 'free-kick') {
            window.setTimeout(() => audioRef.current?.playWhistle(), 190);
          }
          setRestartBanner(evt);
          window.setTimeout(() => {
            setRestartBanner((curr) =>
              curr && curr.kind === evt.kind && curr.team === evt.team && curr.spotX === evt.spotX
                ? null
                : curr,
            );
          }, evt.kind === 'free-kick' ? 2950 : 2350);
        }

        const isCelebrating = sim.celebrationTimer > 0;
        world.netLeft?.update(elapsed, dt);
        world.netRight?.update(elapsed, dt);
        world.updateAmbient(elapsed, dt, sim.ballX, sim.ballZ, isCelebrating);
      }

      const auraColor = sim.lastTouchTeam === 'A' ? 0xff9f2e : 0x38bdf8;
      const trailPower = Math.max(0, Math.min(1, (lastBallSpeed - 8.5) / 14.0));
      if (isLiveRef.current && trailFilled >= 3 && trailPower > 0.04) {
        trailMesh.visible = true;
        trailMat.color.setHex(lastBallSpeed > 13.5 ? auraColor : 0xfef3c7);
        trailMat.opacity = Math.min(0.92, trailPower * 0.96);

        const posAttr = trailGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < TRAIL_COUNT; i += 1) {
          const idx = Math.min(i, trailFilled - 1);
          const p = trailHistory[idx];
          const pNext = trailHistory[Math.min(idx + 1, trailFilled - 1)];
          const pPrev = trailHistory[Math.max(idx - 1, 0)];
          tmpSegDir.copy(pPrev).sub(pNext);
          if (tmpSegDir.lengthSq() < 0.0001) tmpSegDir.set(1, 0, 0);
          else tmpSegDir.normalize();

          tmpCamDir.copy(camera.position).sub(p).normalize();
          tmpSide.crossVectors(tmpSegDir, tmpCamDir);
          if (tmpSide.lengthSq() < 0.0001) tmpSide.set(0, 1, 0);
          else tmpSide.normalize();

          const frac = i / (TRAIL_COUNT - 1);
          const halfWidth = (0.34 + trailPower * 0.24) * (1 - frac * 0.9);
          const vBase = i * 2;
          posAttr.setXYZ(
            vBase,
            p.x + tmpSide.x * halfWidth,
            p.y + tmpSide.y * halfWidth,
            p.z + tmpSide.z * halfWidth,
          );
          posAttr.setXYZ(
            vBase + 1,
            p.x - tmpSide.x * halfWidth,
            p.y - tmpSide.y * halfWidth,
            p.z - tmpSide.z * halfWidth,
          );
        }
        posAttr.needsUpdate = true;

        ballGlow.visible = lastBallSpeed > 12.0;
        ballGlow.position.set(sim.ballX, sim.ballY, sim.ballZ);
        ballGlowMat.color.setHex(auraColor);
        const gs = 1.15 + trailPower * 1.1 + Math.sin(elapsed * 32) * 0.14;
        ballGlow.scale.set(gs, gs, 1);
        ballGlowMat.opacity = Math.min(0.85, trailPower * 0.85);
      } else {
        trailMesh.visible = false;
        ballGlow.visible = false;
      }

      for (let i = shockwaves.length - 1; i >= 0; i -= 1) {
        const sw = shockwaves[i];
        sw.life += dt;
        if (sw.life >= sw.maxLife) {
          scene.remove(sw.mesh);
          (sw.mesh.material as THREE.Material).dispose();
          shockwaves.splice(i, 1);
          continue;
        }
        const t = sw.life / sw.maxLife;
        const easeOut = 1 - Math.pow(1 - t, 3);
        const sc = sw.startScale + (sw.endScale - sw.startScale) * easeOut;
        sw.mesh.scale.set(sc, sc, 1);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = sw.startOpacity * (1 - t);
      }

      for (let i = streaks.length - 1; i >= 0; i -= 1) {
        const st = streaks[i];
        st.life += dt;
        if (st.life >= st.maxLife) {
          scene.remove(st.mesh);
          (st.mesh.material as THREE.Material).dispose();
          streaks.splice(i, 1);
          continue;
        }
        st.mesh.position.x += st.vx * dt;
        st.mesh.position.y += st.vy * dt;
        st.mesh.position.z += st.vz * dt;
        (st.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - st.life / st.maxLife) * 0.9;
      }

      for (const flag of world.flags) {
        flag.rotation.y = Math.sin(elapsed * 4.5 + flag.position.x) * 0.25;
      }

      for (let i = 0; i < world.birds.length; i += 1) {
        const b = world.birds[i];
        b.position.x += dt * (2.6 + i * 0.35);
        if (b.position.x > 46) b.position.x = -46;
        const flap = Math.sin(elapsed * 8.5 + i * 2) * 0.42;
        b.children[0].rotation.y = flap;
        b.children[1].rotation.y = -flap;
      }

      world.dustPoints.position.y = Math.sin(elapsed * 0.45) * 0.22;

      for (let i = dustPuffs.length - 1; i >= 0; i -= 1) {
        const p = dustPuffs[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          scene.remove(p.sprite);
          p.sprite.material.dispose();
          dustPuffs.splice(i, 1);
          continue;
        }
        const t = p.life / p.maxLife;
        p.sprite.position.x += p.vx * dt;
        p.sprite.position.y += p.vy * dt;
        p.sprite.position.z += p.vz * dt;
        const s = p.startScale + (p.endScale - p.startScale) * t;
        p.sprite.scale.set(s, s * 0.72, 1);
        p.sprite.material.opacity = (1 - t) * (1 - t) * 0.56;
      }

      for (let i = confetti.length - 1; i >= 0; i -= 1) {
        const c = confetti[i];
        c.life += dt;
        if (c.life >= c.maxLife) {
          scene.remove(c.mesh);
          (c.mesh.material as THREE.Material).dispose();
          confetti.splice(i, 1);
          continue;
        }
        c.vy -= 9.5 * dt;
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y = Math.max(0.05, c.mesh.position.y + c.vy * dt);
        c.mesh.position.z += c.vz * dt;
        c.mesh.rotation.x += dt * 7;
        c.mesh.rotation.y += dt * 5;
        (c.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - c.life / c.maxLife;
      }

      const preset = cameraPresetRef.current;
      if (preset === 'free') {
        setFirstPersonVisibility(sim, false);
        controls.enabled = true;
        controls.update();
        currentTarget.copy(controls.target);
      } else {
        let targetFov = 44;

        setFirstPersonVisibility(sim, preset === 'first-person');
        controls.enabled = false;
        manualInputRef.current.camFwdX = 0;
        manualInputRef.current.camFwdZ = -1;

        if (preset === 'first-person' && sim.controlledPlayer) {
          const cp = sim.controlledPlayer;
          const pov = updatePovDirection(sim, true);
          const spd = Math.hypot(cp.vx, cp.vz);
          const bob =
            cp.slideTimer > 0
              ? 0
              : spd > 0.6
                ? Math.sin(cp.runPhase * 2) * Math.min(0.042, spd * 0.0055)
                : Math.sin(cp.runPhase * 0.7) * 0.008;
          const eyeY = (cp.slideTimer > 0 ? 1.12 : 1.76) + bob;

          desiredPos.set(cp.x - pov.x * 0.12, eyeY, cp.z - pov.z * 0.12);
          if (pov.hasBallClose) {
            desiredTarget.set(cp.x + pov.x * 5.8, 0.42, cp.z + pov.z * 5.8);
            targetFov = camera.aspect < 0.85 ? 90 : camera.aspect < 1.1 ? 82 : 76;
          } else {
            const ballDist = Math.hypot(sim.ballX - cp.x, sim.ballZ - cp.z);
            const lookDist = Math.max(4.5, Math.min(28, ballDist));
            const aimY = Math.max(0.75, Math.min(2.6, sim.ballY * 0.85 + 0.55));
            desiredTarget.set(cp.x + pov.x * lookDist, aimY, cp.z + pov.z * lookDist);
            targetFov = camera.aspect < 0.85 ? 86 : camera.aspect < 1.1 ? 78 : 72;
          }
          manualInputRef.current.camFwdX = pov.x;
          manualInputRef.current.camFwdZ = pov.z;
        } else if (preset === 'follow-side' && sim.controlledPlayer) {
          const cp = sim.controlledPlayer;
          const fx = cp.x * 0.65 + sim.ballX * 0.35;
          const fz = cp.z * 0.65 + sim.ballZ * 0.35;
          desiredTarget.set(fx, 1.1, fz - 0.6);
          desiredPos.set(fx, 10.6 * followScale, fz + 20.5 * followScale);
          targetFov = camera.aspect < 0.85 ? 58 : camera.aspect < 1.1 ? 51 : 45;
          manualInputRef.current.camFwdX = 0;
          manualInputRef.current.camFwdZ = -1;
        } else if (preset === 'pro-behind' && sim.controlledPlayer) {
          const cp = sim.controlledPlayer;
          const pov = updatePovDirection(sim, false);
          desiredPos.set(cp.x - pov.x * 7.8, 3.85, cp.z - pov.z * 7.8);
          desiredTarget.set(cp.x + pov.x * 6.5, 1.35, cp.z + pov.z * 6.5);
          targetFov = camera.aspect < 0.85 ? 64 : camera.aspect < 1.1 ? 56 : 50;
          manualInputRef.current.camFwdX = pov.x;
          manualInputRef.current.camFwdZ = pov.z;
        } else if (preset === 'dynamic-wide') {
          const atk = Math.min(1, Math.abs(sim.ballX) / (halfW * 0.82));
          desiredTarget.set(sim.ballX * 0.68, 1.15, sim.ballZ * 0.35 - 0.8);
          desiredPos.set(
            sim.ballX * 0.56,
            (9.8 - atk * 1.9) * dynScale,
            (24.5 - atk * 4.2) * dynScale + Math.max(0, sim.ballZ) * 0.3,
          );
          targetFov = 44 - atk * 5 - (lastBallSpeed > 18 ? 2.4 : 0);
        } else if (preset === 'cinematic') {
          desiredTarget.set(sim.ballX * 0.78, 1.48, sim.ballZ * 0.5 - 2.6);
          desiredPos.set(sim.ballX * 0.64 - 1.5, 3.05, Math.min(halfD + 8, Math.max(10.5, sim.ballZ + 12.2)));
          targetFov = lastBallSpeed > 18 ? 36.5 : 40;
        } else if (preset === 'coop') {
          desiredTarget.set(sim.ballX * 0.36, 0.45, sim.ballZ * 0.22 - 1.2);
          desiredPos.set(sim.ballX * 0.3, 20.4 * pitchScale, 33.2 * pitchScale);
          targetFov = 46;
        } else {
          desiredTarget.set(sim.ballX * 0.18, 0, sim.ballZ * 0.14);
          desiredPos.set(sim.ballX * 0.14, 32 * pitchScale, 19.0 * pitchScale);
          targetFov = 48;
        }

        const smooth = 1 - Math.exp(-4.6 * dt);
        const targetSmooth = 1 - Math.exp(-6.2 * dt);
        camera.position.lerp(desiredPos, preset === 'first-person' ? 0.68 : smooth);
        currentTarget.lerp(desiredTarget, targetSmooth);

        if (shakeTimer > 0) {
          shakeTimer = Math.max(0, shakeTimer - dt);
          const mag = shakeIntensity * (shakeTimer / 0.28);
          camera.position.x += (Math.random() - 0.5) * mag;
          camera.position.y += (Math.random() - 0.5) * mag * 0.85;
        }

        camera.lookAt(currentTarget);
        controls.target.copy(currentTarget);

        if (Math.abs(camera.fov - targetFov) > 0.08) {
          camera.fov += (targetFov - camera.fov) * smooth;
          camera.updateProjectionMatrix();
        }
      }

      if (composer) composer.render();
      else renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      composer?.dispose();

      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      scene.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh ||
          obj instanceof THREE.Points ||
          obj instanceof THREE.InstancedMesh
        ) {
          if (!obj.geometry?.userData?.__glbTemplateGeo) {
            geos.add(obj.geometry);
          }
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => {
              if (m && !m.userData?.__glbTemplateMat) mats.add(m);
            });
          } else if (obj.material && !obj.material.userData?.__glbTemplateMat) {
            mats.add(obj.material);
          }
        } else if (obj instanceof THREE.Sprite) {
          mats.add(obj.material);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      mpClient?.dispose();
      sim.dispose();
      trailTex.dispose();
      shockwaveTex.dispose();
      glowTex.dispose();
      dustTex.dispose();
      skyTex.dispose();
      renderer.dispose();
    };
  }, [session.gameId, session.maxSlots, quality, surfaceTheme, myTicketCode, approvedKey, customTemplate, session.adBannerMain, session.adBannerSub, session.adBannerLogoUrl]);

  const activeCameraMeta =
    CAMERA_OPTIONS.find((c) => c.id === cameraPreset) ?? CAMERA_OPTIONS[0];

  const showSimScore = previewLive || (isLive && session.status !== 'finished');
  const displayScoreA = showSimScore ? simScore.a : Math.max(simScore.a, session.scoreA ?? 0);
  const displayScoreB = showSimScore ? simScore.b : Math.max(simScore.b, session.scoreB ?? 0);
  const isTanahMerah = surfaceTheme === 'tanah-merah';

  if (webglError) {
    return (
      <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5 text-center text-xs text-amber-200">
        <p className="font-bold">Browser atau perangkat ini belum mendukung WebGL 3D.</p>
        <button
          type="button"
          onClick={onSwitch2D}
          className="mt-3 rounded-xl bg-orange-500 px-4 py-2 font-extrabold text-white"
        >
          Buka Peta Taktis 2D
        </button>
      </div>
    );
  }

  const handleBackToLobby = () => {
    try {
      if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => undefined);
      }
    } catch {
      // Abaikan jika browser tidak mendukung exitFullscreen
    }
    try {
      (screen.orientation as { unlock?: () => void } | undefined)?.unlock?.();
    } catch {
      // Abaikan jika orientation unlock tidak didukung
    }
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
    onSwitch2D();
  };

  return (
    <section
      ref={wrapperRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        maxWidth: '100%',
        boxSizing: 'border-box',
        overscrollBehavior: 'none',
        height: '100dvh',
        zIndex: 999,
        margin: 0,
        padding: 0,
        border: 'none',
        borderRadius: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#0b0f17',
      }}
    >
      {/* Zona Swipe Atas + Tombol Menu Tipis (pojok kanan atas agar tidak menabrak Scoreboard) */}
      <div
        data-sahabat-swipe-handle="true"
        onPointerDown={handleEdgeSwipeDown}
        onPointerMove={handleEdgeSwipeMove}
        onPointerUp={handleEdgeSwipeEnd}
        onPointerCancel={handleEdgeSwipeEnd}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: hudMenuOpen ? 0 : 28,
          zIndex: 70,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 2px)',
          pointerEvents: hudMenuOpen ? 'none' : 'auto',
          touchAction: 'none',
        }}
      >
        {!hudMenuOpen && (
          <div
            style={{
              width: 36,
              height: 3,
              borderRadius: 9999,
              backgroundColor: 'rgba(255, 255, 255, 0.42)',
              boxShadow: '0 1px 4px rgba(0, 0, 0, 0.45)',
            }}
          />
        )}
      </div>

      {!hudMenuOpen && (
        <button
          type="button"
          onClick={() => setHudMenuOpen(true)}
          aria-label="Buka menu dan pengaturan"
          style={{
            position: 'absolute',
            top: 'calc(env(safe-area-inset-top, 0px) + 6px)',
            right: 'calc(env(safe-area-inset-right, 0px) + 8px)',
            zIndex: 72,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '4px 10px',
            borderRadius: 9999,
            border: '1px solid rgba(255, 255, 255, 0.28)',
            backgroundColor: 'rgba(9, 13, 22, 0.68)',
            color: '#f8fafc',
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: '0.02em',
            backdropFilter: 'blur(6px)',
            boxShadow: '0 2px 10px rgba(0, 0, 0, 0.4)',
            cursor: 'pointer',
          }}
        >
          <Settings className="h-3 w-3 text-orange-400" />
          <span>Menu</span>
        </button>
      )}

      {/* Lapisan penutup saat menu terbuka (ketuk area gelap untuk kembali full layar) */}
      {hudMenuOpen && (
        <div
          onClick={closeHudMenu}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 60,
            backgroundColor: 'rgba(0, 0, 0, 0.28)',
          }}
        />
      )}

      {/* Header Kontrol Ringkas + Panel Pengaturan (tersembunyi, muncul saat swipe / ketuk Menu) */}
      <div
        onPointerDown={handleBarSwipeDown}
        onPointerMove={handleBarSwipeMove}
        onPointerUp={handleEdgeSwipeEnd}
        onPointerCancel={handleEdgeSwipeEnd}
        className="flex flex-wrap items-center justify-between gap-1.5"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 80,
          padding: '6px 10px',
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 6px)',
          paddingLeft: 'calc(env(safe-area-inset-left, 0px) + 10px)',
          paddingRight: 'calc(env(safe-area-inset-right, 0px) + 10px)',
          backgroundColor: 'rgba(9, 13, 22, 0.94)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.14)',
          transform: hudMenuOpen ? 'translateY(0)' : 'translateY(-120%)',
          opacity: hudMenuOpen ? 1 : 0,
          pointerEvents: hudMenuOpen ? 'auto' : 'none',
          maxWidth: '100%',
          boxSizing: 'border-box',
          visibility: hudMenuOpen ? 'visible' : 'hidden',
          overflow: hudMenuOpen ? 'visible' : 'hidden',
          transition: 'transform 220ms ease, opacity 180ms ease',
          touchAction: 'pan-x',
        }}
      >
        <div className="min-w-0 max-w-full">
          <h2 className="flex items-center gap-1.5 text-xs font-extrabold text-white sm:text-sm">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-orange-400" />
            <span className="truncate">
              {isEffectiveLive
                ? `Siaran 3D ${isTanahMerah ? 'Tanah Merah' : 'Rumput'} (LIVE)`
                : `Arena 3D Kampung Sore (${isTanahMerah ? 'Tanah Merah' : 'Rumput'})`}
            </span>
          </h2>
          <p className="hidden text-[10px] text-slate-400 sm:block">
            {canUseManualGamepad
              ? 'Mode Main Manual aktif — gunakan Joystick/WASD + tombol aksi kanan'
              : activeCameraMeta.desc}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isLive && (
            <button
              type="button"
              onClick={() =>
                setPreviewLive((prev) => {
                  if (!prev) closeHudMenu();
                  return !prev;
                })
              }
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-xl border px-2 text-[10.5px] font-bold transition ${
                previewLive
                  ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500 hover:text-slate-950'
              }`}
            >
              <Play className="h-3 w-3 fill-current" />
              <span>{previewLive ? 'Stop Uji Laga' : 'Main Uji Laga'}</span>
            </button>
          )}

          {(arenaKind === 'football' || arenaKind === 'futsal') && (
            canControl ? (
              <button
                type="button"
                onClick={() => setManualMode((prev) => !prev)}
                title="Beralih antara Kontrol Manual (Gamepad) dan Tonton Auto AI"
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-xl border px-2 text-[11px] font-bold transition ${
                  manualMode
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-[#0b0f17] text-slate-400 hover:text-white'
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{manualMode ? 'Manual' : 'Auto AI'}</span>
              </button>
            ) : (
              <span className="inline-flex min-h-[32px] items-center rounded-xl border border-slate-700/80 bg-[#0b0f17]/90 px-2.5 text-[10px] font-bold text-slate-300">
                Mode Penonton
              </span>
            )
          )}

          <button
            type="button"
            onClick={toggleSound}
            title="Nyalakan/matikan suara kampung, teriakan pemain & efek bola"
            className={`inline-flex min-h-[32px] items-center gap-1 rounded-xl border px-2 text-[10.5px] font-bold transition ${
              soundEnabled
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-[#0b0f17] text-slate-400 hover:text-white'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{soundEnabled ? 'Suara ON' : 'Suara'}</span>
          </button>

          {/* Menu Pengaturan */}
          <div ref={settingsRef} className="relative">
            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              aria-expanded={settingsOpen}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-xl border px-2 text-[10.5px] font-bold transition ${
                settingsOpen
                  ? 'border-orange-400 bg-orange-500/20 text-orange-200'
                  : 'border-slate-700 bg-[#0b0f17] text-slate-200 hover:border-orange-400'
              }`}
            >
              <Settings className={`h-3.5 w-3.5 ${settingsOpen ? 'animate-spin' : 'text-orange-400'}`} />
              <span>Pengaturan</span>
            </button>

            {settingsOpen && (
              <div
                data-settings-panel="true"
                className="fixed right-2.5 z-[90] w-[min(92vw,300px)] rounded-2xl border border-slate-700 p-3 text-xs text-slate-200 shadow-2xl"
                style={{
                  top: 'calc(env(safe-area-inset-top, 0px) + 52px)',
                  maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 70px)',
                  overflowY: 'auto',
                  backgroundColor: 'rgba(14, 20, 32, 0.97)',
                  backdropFilter: 'blur(12px)',
                }}
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="font-extrabold text-white">Pengaturan Arena</span>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    aria-label="Tutup pengaturan"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Sudut Kamera */}
                <div className="mb-3">
                  <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
                    <Camera className="h-3.5 w-3.5 text-orange-400" />
                    Sudut Kamera
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CAMERA_OPTIONS.map((cam) => {
                      const active = cameraPreset === cam.id;
                      return (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => setCameraPreset(cam.id)}
                          className={`rounded-xl border px-2 py-1.5 text-left text-[10.5px] font-bold transition ${
                            active
                              ? 'border-orange-400 bg-orange-500 text-white shadow'
                              : 'border-slate-800 bg-[#151d2d] text-slate-300 hover:border-slate-600 hover:text-white'
                          }`}
                        >
                          {cam.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
                    {activeCameraMeta.desc}
                  </p>
                </div>

                {/* Lapangan & Kualitas */}
                <div className="mb-3 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2.5">
                  <div>
                    <p className="mb-1 flex items-center gap-1 text-[10px] font-bold text-slate-400">
                      <Palette className="h-3 w-3 text-orange-400" />
                      Permukaan
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setSurfaceTheme((prev) =>
                          prev === 'tanah-merah' ? 'rumput' : 'tanah-merah',
                        )
                      }
                      className="w-full rounded-xl border border-slate-700 bg-[#151d2d] px-2 py-1.5 text-[10.5px] font-bold text-white transition hover:border-orange-400"
                    >
                      {isTanahMerah ? 'Tanah Merah' : 'Rumput'}
                    </button>
                  </div>
                  <div>
                    <p className="mb-1 flex items-center gap-1 text-[10px] font-bold text-slate-400">
                      <Gauge className="h-3 w-3 text-amber-400" />
                      Kualitas
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setQuality((prev) => (prev === 'standar' ? 'hemat' : 'standar'))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-[#151d2d] px-2 py-1.5 text-[10.5px] font-bold text-white transition hover:border-amber-400"
                    >
                      {quality === 'standar' ? 'Standar' : 'Hemat'}
                    </button>
                  </div>
                </div>

                {/* Mixer Suara Kampung & Teriakan Pemain */}
                <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-300">
                      Audio Kampung & Pemain
                    </span>
                    <button
                      type="button"
                      onClick={handleTestVoice}
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950"
                    >
                      Tes Suara
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !ambienceEnabled;
                      setAmbienceEnabled(next);
                      if (next && !soundEnabled) setSoundEnabled(true);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-[10.5px] font-semibold transition ${
                      ambienceEnabled && soundEnabled
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-slate-800 bg-[#151d2d] text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <TreePine className="h-3.5 w-3.5" />
                      Suasana Kampung
                    </span>
                    <span className="font-black">
                      {ambienceEnabled && soundEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !voicesEnabled;
                      setVoicesEnabled(next);
                      if (next && !soundEnabled) setSoundEnabled(true);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-[10.5px] font-semibold transition ${
                      voicesEnabled && soundEnabled
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-slate-800 bg-[#151d2d] text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Mic className="h-3.5 w-3.5" />
                      Teriakan Pemain (TTS)
                    </span>
                    <span className="font-black">
                      {voicesEnabled && soundEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !sfxEnabled;
                      setSfxEnabled(next);
                      if (next && !soundEnabled) setSoundEnabled(true);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-[10.5px] font-semibold transition ${
                      sfxEnabled && soundEnabled
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-slate-800 bg-[#151d2d] text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Volume2 className="h-3.5 w-3.5" />
                      Efek Tendangan & Peluit
                    </span>
                    <span className="font-black">
                      {sfxEnabled && soundEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              closeHudMenu();
              onSwitch2D();
            }}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-slate-700 bg-[#0b0f17] px-2 text-[10.5px] font-bold text-slate-300 transition hover:border-sky-400 hover:text-sky-300"
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Peta 2D</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Layar penuh arena 3D"
            className="inline-flex min-h-[32px] items-center justify-center rounded-xl border border-slate-700 bg-[#0b0f17] px-2 text-slate-300 transition hover:border-orange-400 hover:text-white"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={closeHudMenu}
            aria-label="Tutup menu"
            className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-500/15 px-2 text-[10.5px] font-bold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tutup</span>
          </button>
        </div>
      </div>

      {/* Viewport 3D Penuh + Scoreboard Ringkas + Virtual Gamepad */}
      <div
        className="relative w-full flex-1 overflow-hidden bg-[#1e293b]"
        style={{ minWidth: 0, maxWidth: '100%', minHeight: 0, height: '100%' }}
      >
        <div
          ref={mountRef}
          className="h-full w-full overflow-hidden"
          style={{ maxWidth: '100%', maxHeight: '100%' }}
        />
      {mpStatus !== 'local' && (
        <div className="pointer-events-none absolute left-3 top-14 z-30 flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/75 px-2.5 py-1 text-[10px] font-bold tracking-wide text-white backdrop-blur">
          <span
            className={`h-2 w-2 rounded-full ${
              mpStatus === 'online'
                ? 'bg-emerald-400'
                : mpStatus === 'error'
                  ? 'bg-rose-400'
                  : 'animate-pulse bg-amber-400'
            }`}
          />
          {mpStatus === 'online' && mpBadge
            ? `MP ${mpBadge.online}P • Tim ${mpBadge.team} #${mpBadge.jersey} • ${mpBadge.pingMs}ms`
            : mpStatus === 'connecting'
              ? 'MP Menghubungkan...'
              : mpStatus === 'reconnecting'
                ? 'MP Menyambung ulang...'
                : 'MP Terputus'}
        </div>
      )}

        {/* Scoreboard Siaran TV Ringkas di Tengah Atas */}
        <div
          className="pointer-events-none absolute inset-x-0 z-20 flex max-w-full flex-col items-center overflow-hidden pl-2 pr-20 sm:px-16"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 5px)' }}
        >
          <div
            className="flex items-stretch overflow-hidden rounded-xl border border-white/20 shadow-2xl"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.88)', backdropFilter: 'blur(8px)' }}
          >
            <div className="flex items-center gap-1 border-r border-white/10 pl-1.5 pr-2 sm:gap-2 sm:pl-2.5 sm:pr-3">
              <span
                className={`h-3.5 w-1 rounded-full sm:h-5 sm:w-1.5 ${
                  isTanahMerah ? 'bg-red-500' : 'bg-orange-500'
                }`}
              />
              <span className="max-w-[66px] truncate text-[10px] font-black uppercase tracking-wide text-white sm:max-w-[130px] sm:text-xs">
                {session.teamAName}
              </span>
            </div>

            <div className="flex items-center gap-1 bg-gradient-to-b from-slate-800/95 to-slate-950/95 px-2 py-0.5 font-mono text-xs font-black tracking-wider text-amber-300 sm:gap-2 sm:px-4 sm:py-1 sm:text-lg">
              <span>{displayScoreA}</span>
              <span className="text-slate-500">-</span>
              <span>{displayScoreB}</span>
            </div>

            <div className="flex items-center gap-1 border-l border-white/10 pl-2 pr-1.5 sm:gap-2 sm:pl-3 sm:pr-2.5">
              <span className="max-w-[66px] truncate text-[10px] font-black uppercase tracking-wide text-white sm:max-w-[130px] sm:text-xs">
                {session.teamBName}
              </span>
              <span
                className={`h-3.5 w-1 rounded-full sm:h-5 sm:w-1.5 ${
                  isTanahMerah ? 'bg-blue-500' : 'bg-sky-500'
                }`}
              />
            </div>
          </div>

          <div
            className="-mt-px flex items-center gap-1.5 rounded-b-lg border border-t-0 border-white/15 px-2.5 py-px text-[9px] font-black tracking-wider shadow-lg sm:text-[10px]"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
          >
            <span
              className={`inline-flex items-center gap-1 ${
                isEffectiveLive ? 'text-rose-400' : 'text-amber-300'
              }`}
            >
              {isEffectiveLive && <Radio className="h-2.5 w-2.5 animate-pulse" />}
              {isLive ? 'LIVE' : previewLive ? 'UJI LAGA' : 'SORE'}
            </span>
            <span className="h-2 w-px bg-white/20" />
            <span className="inline-flex items-center gap-1 font-mono text-white">
              <Clock className="h-2.5 w-2.5 text-slate-400" />
              {isMaghribEnded || session.status === 'finished' ? 'MAGHRIB' : isEffectiveLive ? formatMatchClock(matchSeconds) + ' / 05:00' : 'PEMANASAN'}
            </span>
          </div>
        </div>

        {/* Banner GOL! */}
        <MobileLandscapePrompt active={isEffectiveLive} />
        {goalBanner && (
          <div className="pointer-events-none absolute inset-x-0 top-[4.2rem] z-30 flex justify-center px-3 sm:top-[5.1rem]">
            <div className="animate-bounce rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-red-600 via-amber-500 to-orange-600 px-5 py-1.5 text-center shadow-2xl sm:px-6 sm:py-2">
              <p className="text-lg font-black tracking-widest text-white drop-shadow sm:text-2xl">
                GOL!
              </p>
              <p className="text-[10.5px] font-extrabold text-slate-950 sm:text-[11px]">
                {goalBanner.scorerJersey > 0
                  ? `${goalBanner.scorerName} (#${goalBanner.scorerJersey})`
                  : goalBanner.scorerName}
              </p>
            </div>
          </div>
        )}

        {/* Banner OUT / Tendangan Sudut / Tendangan Gawang */}
        {!goalBanner && restartBanner && (
          <div className="pointer-events-none absolute inset-x-0 top-[4.2rem] z-30 flex justify-center px-3 sm:top-[5.1rem]">
            <div
              className={`rounded-2xl border-2 px-4 py-1.5 text-center shadow-2xl backdrop-blur-md ${
                restartBanner.kind === 'free-kick'
                  ? 'border-rose-300 bg-rose-600/95 text-white'
                  : restartBanner.kind === 'corner'
                    ? 'border-amber-300 bg-amber-500/90 text-slate-950'
                    : restartBanner.kind === 'goal-kick'
                      ? 'border-emerald-300 bg-emerald-600/90 text-white'
                      : 'border-sky-300 bg-sky-600/90 text-white'
              }`}
            >
              <p className="text-sm font-black uppercase tracking-wider drop-shadow sm:text-lg">
                {restartBanner.kind === 'free-kick'
                  ? 'PELANGGARAN! TENDANGAN BEBAS'
                  : restartBanner.kind === 'corner'
                    ? 'TENDANGAN SUDUT!'
                    : restartBanner.kind === 'goal-kick'
                      ? 'TENDANGAN GAWANG!'
                      : 'OUT!'}
              </p>
              <p className="text-[10px] font-extrabold opacity-95 sm:text-[11px]">
                {restartBanner.kind === 'free-kick' && restartBanner.reason
                  ? `${restartBanner.reason}${restartBanner.offenderName ? ` (${restartBanner.offenderName})` : ''} · `
                  : restartBanner.kind === 'throw-in'
                    ? 'Lemparan ke Dalam · '
                    : ''}
                {restartBanner.team === 'A' ? session.teamAName : session.teamBName}
                {restartBanner.isManualTaker ? ' · Tekan Umpan/Tendang!' : ''}
              </p>
            </div>
          </div>
        )}

        {/* Layar Penuh MAGHRIB (Akhir Laga 5 Menit) + Pencetak Gol */}
        {(isMaghribEnded || session.status === 'finished') && !maghribDismissed && (
          <div className="absolute inset-0 z-[75] flex items-center justify-center overflow-y-auto bg-gradient-to-b from-[#2c122e]/88 via-[#0b0f17]/90 to-[#0b0f17]/95 p-4 backdrop-blur-sm">
            <div className="my-auto max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-amber-400/50 bg-[#131a26]/95 p-5 text-center shadow-2xl">
              <p className="text-[11px] font-black uppercase tracking-[0.28em] text-amber-300">
                Waktu Main 05:00 Selesai
              </p>
              <h3 className="mt-1 text-3xl font-black tracking-widest text-white sm:text-4xl">
                MAGHRIB
              </h3>
              <p className="mt-1 text-xs text-slate-300">
                Waktunya pulang &amp; sholat Maghrib. Terima kasih sudah bermain fair play!
              </p>
              <div className="mt-4 flex items-center justify-center gap-3 rounded-2xl border border-slate-700 bg-[#0b0f17] px-4 py-3">
                <span className="max-w-[110px] truncate text-xs font-extrabold text-orange-300">
                  {session.teamAName}
                </span>
                <span className="font-mono text-2xl font-black text-white">
                  {displayScoreA} - {displayScoreB}
                </span>
                <span className="max-w-[110px] truncate text-xs font-extrabold text-sky-300">
                  {session.teamBName}
                </span>
              </div>
              <div className="mt-3 rounded-2xl border border-slate-800 bg-[#0b0f17]/80 p-3 text-left">
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  Pencetak Gol &amp; Jumlah Gol
                </p>
                {matchScorers.length === 0 ? (
                  <p className="mt-1.5 text-xs text-slate-400">
                    Belum ada gol tercipta pada pertandingan ini.
                  </p>
                ) : (
                  <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {matchScorers.map((sc) => (
                      <li
                        key={`${sc.team}-${sc.name}-${sc.jerseyNumber}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/90 px-2.5 py-1.5"
                      >
                        <span className="truncate font-bold text-slate-100">
                          <span
                            className={`mr-1.5 inline-block h-2 w-2 rounded-full ${
                              sc.team === 'A' ? 'bg-orange-400' : 'bg-sky-400'
                            }`}
                          />
                          {sc.name} {sc.jerseyNumber > 0 ? `#${sc.jerseyNumber}` : ''}
                        </span>
                        <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-black text-amber-300">
                          {sc.goals} Gol
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={handleBackToLobby}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-black text-white shadow-lg shadow-orange-950/40 transition hover:bg-orange-400 active:scale-[0.98]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M19 12H5" />
                    <path d="m12 19-7-7 7-7" />
                  </svg>
                  <span>Kembali ke Lobi</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMaghribDismissed(true)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-600 bg-[#0b0f17] px-4 py-2.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/70 hover:text-amber-200"
                >
                  Lihat Lapangan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Virtual Gamepad (Joystick Kiri + Pad Aksi Kanan + HUD Jurus/Stamina) */}
        {canUseManualGamepad && (
          <VirtualGamepad
            inputRef={manualInputRef}
            hud={manualHud}
            xpPopups={xpPopups}
          />
        )}
      </div>

      {/* Legenda & Panduan Ringkas (muncul hanya saat menu dibuka; tanpa label Wasit) */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 sm:text-[11px]"
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 65,
          padding: '6px 12px',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 6px)',
          backgroundColor: 'rgba(9, 13, 22, 0.9)',
          backdropFilter: 'blur(8px)',
          borderTop: '1px solid rgba(255, 255, 255, 0.12)',
          maxWidth: '100%',
          boxSizing: 'border-box',
          visibility: hudMenuOpen ? 'visible' : 'hidden',
          transform: hudMenuOpen ? 'translateY(0)' : 'translateY(120%)',
          opacity: hudMenuOpen ? 1 : 0,
          pointerEvents: hudMenuOpen ? 'auto' : 'none',
          transition: 'transform 220ms ease, opacity 180ms ease',
        }}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-amber-300">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            Pemain Aktif
          </span>
          <span className={`inline-flex items-center gap-1.5 ${isTanahMerah ? 'text-red-300' : 'text-orange-300'}`}>
            <span className={`h-2.5 w-2.5 rounded-full ${isTanahMerah ? 'bg-red-600' : 'bg-orange-500'}`} />
            {session.teamAName}
          </span>
          <span className={`inline-flex items-center gap-1.5 ${isTanahMerah ? 'text-blue-300' : 'text-sky-300'}`}>
            <span className={`h-2.5 w-2.5 rounded-full ${isTanahMerah ? 'bg-blue-600' : 'bg-sky-500'}`} />
            {session.teamBName}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <Bot className="h-3.5 w-3.5 text-sky-400" />
            AI
          </span>
        </div>

        <span className="text-[9.5px] text-slate-500 sm:text-[10px]">
          {canUseManualGamepad
            ? 'PC: WASD/Panah · Shift Lari · J Umpan/Tahan · K Terobos/Minta Oper · Space/L Tendang/Tekel · E Gocek'
            : `Kamera: ${activeCameraMeta.label} · Ubah di Pengaturan`}
        </span>
      </div>
    </section>
  );
}