import { useEffect, useRef, useState } from 'react';
import { Flame, Hand, Shield, Zap } from 'lucide-react';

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

export function createInitialManualInput(enabled = true): ManualControlInput {
  return {
    enabled,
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
    shootPowerSnapshot: 0,
    tackleTriggered: false,
    requestPassTriggered: false,
    feintTriggered: false,
  };
}

type LayoutMode = 'portrait-phone' | 'landscape-phone' | 'desktop';

function getLayoutMode(): LayoutMode {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w < 640) return 'portrait-phone';
  if (h < 540 || w < 900) return 'landscape-phone';
  return 'desktop';
}

interface VirtualGamepadProps {
  inputRef: React.MutableRefObject<ManualControlInput>;
  hud: ManualHudSnapshot;
  xpPopups: XpPopupItem[];
}

export function VirtualGamepad({ inputRef, hud, xpPopups }: VirtualGamepadProps) {
  const [layout, setLayout] = useState<LayoutMode>(getLayoutMode);
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const [joyState, setJoyState] = useState<{
    x: number;
    y: number;
    angleDeg: number;
    strength: number;
  }>({ x: 0, y: 0, angleDeg: -90, strength: 0 });
  const [activeBtn, setActiveBtn] = useState<string | null>(null);

  const shootStartRef = useRef<number | null>(null);
  const passStartRef = useRef<number | null>(null);
  const lastSprintTapRef = useRef<number>(0);

  const isPortrait = layout === 'portrait-phone';
  const isCompact = layout !== 'desktop';

  const hasBall = hud.hasBall;
  const isJurusReady = hud.jurus >= 100 && hasBall;

  useEffect(() => {
    const sync = () => setLayout(getLayoutMode());
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      vv?.removeEventListener('resize', sync);
    };
  }, []);

  useEffect(() => {
    if (!hasBall) {
      shootStartRef.current = null;
      passStartRef.current = null;
      inputRef.current.shootCharging = false;
      inputRef.current.shootChargePower = 0;
      inputRef.current.passCharging = false;
      inputRef.current.passChargePower = 0;
    }
  }, [hasBall, inputRef]);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = window.requestAnimationFrame(tick);
      const now = performance.now();
      if (shootStartRef.current !== null) {
        const p = Math.min(1, (now - shootStartRef.current) / 720);
        inputRef.current.shootCharging = true;
        inputRef.current.shootChargePower = p;
      }
      if (passStartRef.current !== null) {
        const p = Math.min(1, (now - passStartRef.current) / 520);
        inputRef.current.passCharging = true;
        inputRef.current.passChargePower = p;
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [inputRef]);

  const tryCapture = (el: HTMLElement, pointerId: number) => {
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Abaikan jika browser menolak capture
    }
  };

  const stopTouch = (e: React.TouchEvent) => {
    e.stopPropagation();
  };

  const updateJoystickFromClient = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = rect.width * 0.39;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);

    const drawX = Math.cos(angle) * clampedDist;
    const drawY = Math.sin(angle) * clampedDist;
    const rawMag = maxRadius > 0 ? clampedDist / maxRadius : 0;
    const deadzone = 0.1;

    if (rawMag < deadzone) {
      inputRef.current.moveX = 0;
      inputRef.current.moveZ = 0;
      setJoyState({
        x: drawX * 0.5,
        y: drawY * 0.5,
        angleDeg: (angle * 180) / Math.PI,
        strength: 0,
      });
    } else {
      const smoothMag = Math.min(1, (rawMag - deadzone) / (1 - deadzone));
      inputRef.current.moveX = Math.cos(angle) * smoothMag;
      inputRef.current.moveZ = Math.sin(angle) * smoothMag;
      setJoyState({
        x: drawX,
        y: drawY,
        angleDeg: (angle * 180) / Math.PI,
        strength: smoothMag,
      });
    }
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    inputRef.current.moveX = 0;
    inputRef.current.moveZ = 0;
    setJoyState({ x: 0, y: 0, angleDeg: -90, strength: 0 });
  };

  useEffect(() => {
    const onGlobalPointerEnd = (e: PointerEvent) => {
      if (joyPointerIdRef.current !== null && e.pointerId === joyPointerIdRef.current) {
        joyPointerIdRef.current = null;
        inputRef.current.moveX = 0;
        inputRef.current.moveZ = 0;
        setJoyState({ x: 0, y: 0, angleDeg: -90, strength: 0 });
      }
    };
    const onBlurOrHide = () => {
      joyPointerIdRef.current = null;
      shootStartRef.current = null;
      passStartRef.current = null;
      inputRef.current.moveX = 0;
      inputRef.current.moveZ = 0;
      inputRef.current.sprint = false;
      inputRef.current.hold = false;
      inputRef.current.shootCharging = false;
      inputRef.current.shootChargePower = 0;
      inputRef.current.passCharging = false;
      inputRef.current.passChargePower = 0;
      setJoyState({ x: 0, y: 0, angleDeg: -90, strength: 0 });
      setActiveBtn(null);
    };
    window.addEventListener('pointerup', onGlobalPointerEnd);
    window.addEventListener('pointercancel', onGlobalPointerEnd);
    window.addEventListener('blur', onBlurOrHide);
    document.addEventListener('visibilitychange', onBlurOrHide);
    return () => {
      window.removeEventListener('pointerup', onGlobalPointerEnd);
      window.removeEventListener('pointercancel', onGlobalPointerEnd);
      window.removeEventListener('blur', onBlurOrHide);
      document.removeEventListener('visibilitychange', onBlurOrHide);
    };
  }, [inputRef]);

  const onJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== null && joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    tryCapture(e.currentTarget, e.pointerId);
    joyPointerIdRef.current = e.pointerId;
    updateJoystickFromClient(e.clientX, e.clientY);
  };

  const onJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      resetJoystick();
      return;
    }
    e.stopPropagation();
    updateJoystickFromClient(e.clientX, e.clientY);
  };

  const onJoyPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Abaikan jika browser sudah melepas capture
    }
    resetJoystick();
  };

  const onPrimaryRedDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    tryCapture(e.currentTarget, e.pointerId);
    setActiveBtn('red');
    if (hasBall) {
      shootStartRef.current = performance.now();
      inputRef.current.shootCharging = true;
      inputRef.current.shootChargePower = 0.18;
    } else {
      inputRef.current.tackleTriggered = true;
    }
  };

  const onPrimaryRedUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setActiveBtn(null);
    if (shootStartRef.current !== null) {
      const heldMs = performance.now() - shootStartRef.current;
      const pwr = Math.min(1, Math.max(0.22, heldMs / 720));
      shootStartRef.current = null;
      inputRef.current.shootCharging = false;
      inputRef.current.shootChargePower = 0;
      inputRef.current.shootPowerSnapshot = pwr;
      inputRef.current.shootTriggered = true;
    }
  };

  const onTopLeftBtnDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    tryCapture(e.currentTarget, e.pointerId);
    setActiveBtn('topLeft');
    if (hasBall) {
      inputRef.current.throughTriggered = true;
    } else {
      inputRef.current.requestPassTriggered = true;
    }
  };

  const onBottomLeftBtnDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    tryCapture(e.currentTarget, e.pointerId);
    setActiveBtn('bottomLeft');
    if (hasBall) {
      passStartRef.current = performance.now();
      inputRef.current.passCharging = true;
      inputRef.current.passChargePower = 0.1;
    } else {
      inputRef.current.hold = true;
    }
  };

  const onBottomLeftBtnUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setActiveBtn(null);
    if (passStartRef.current !== null) {
      const heldMs = performance.now() - passStartRef.current;
      passStartRef.current = null;
      inputRef.current.passCharging = false;
      inputRef.current.passChargePower = 0;
      inputRef.current.passIsLob = heldMs > 290;
      inputRef.current.passTriggered = true;
    } else {
      inputRef.current.hold = false;
    }
  };

  const onSprintDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    tryCapture(e.currentTarget, e.pointerId);
    setActiveBtn('sprint');
    const now = performance.now();
    if (hasBall && now - lastSprintTapRef.current < 300) {
      inputRef.current.feintTriggered = true;
    }
    lastSprintTapRef.current = now;
    inputRef.current.sprint = true;
  };

  const onSprintUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setActiveBtn(null);
    inputRef.current.sprint = false;
  };

  const onHoldDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    tryCapture(e.currentTarget, e.pointerId);
    setActiveBtn('hold');
    inputRef.current.hold = true;
  };

  const onHoldUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setActiveBtn(null);
    inputRef.current.hold = false;
  };

  const onFeintTap = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setActiveBtn('feint');
    inputRef.current.feintTriggered = true;
    window.setTimeout(() => setActiveBtn((c) => (c === 'feint' ? null : c)), 140);
  };

  const xpColorMap: Record<XpPopupItem['accent'], string> = {
    emerald: 'border-emerald-300/60 bg-emerald-600/90 text-white',
    amber: 'border-amber-200/70 bg-amber-500/95 text-slate-950',
    sky: 'border-sky-200/60 bg-sky-600/90 text-white',
    rose: 'border-rose-200/70 bg-rose-600/95 text-white',
  };

  const modeBadge = hasBall
    ? { label: 'Pegang Bola', cls: 'bg-emerald-500/25 text-emerald-300' }
    : hud.teamHasBall
      ? { label: 'Minta Oper', cls: 'bg-amber-500/25 text-amber-300' }
      : { label: 'Kejar Bola', cls: 'bg-sky-500/25 text-sky-300' };

  const showBallCompass =
    Boolean(hud.isFirstPerson) &&
    !hasBall &&
    typeof hud.ballRelAngleDeg === 'number' &&
    typeof hud.ballDistM === 'number' &&
    hud.ballDistM > 1.8;

  // Ukuran adaptif: kecil & proporsional di HP (portrait & landscape), lega di desktop
  const joySize = isPortrait ? 86 : isCompact ? 88 : 116;
  const knobSize = isCompact ? 36 : 48;
  const knobCore = isCompact ? 14 : 18;
  const safeBottom = isCompact ? 'calc(env(safe-area-inset-bottom, 0px) + 10px)' : '18px';
  const safeRight = isCompact ? 'calc(env(safe-area-inset-right, 0px) + 10px)' : '18px';

  const padStyle = isCompact ? { width: 150, height: 110 } : { width: 192, height: 152 };
  const btnRed = isCompact
    ? { width: 50, height: 50, right: 0, top: 0, fontSize: 8 }
    : { width: 66, height: 66, right: 0, top: 0, fontSize: 10 };
  const btnSprint = isCompact
    ? { width: 46, height: 46, right: 0, bottom: 0, fontSize: 8 }
    : { width: 56, height: 56, right: 0, bottom: 0, fontSize: 10 };
  const btnTopLeft = isCompact
    ? { width: 42, height: 42, right: 56, top: 2, fontSize: 7.5 }
    : { width: 54, height: 54, right: 76, top: 4, fontSize: 9 };
  const btnBottomLeft = isCompact
    ? { width: 44, height: 44, right: 56, bottom: 0, fontSize: 7.5 }
    : { width: 56, height: 56, right: 74, bottom: 0, fontSize: 9.5 };
  const btnHold = isCompact
    ? { width: 36, height: 36, left: 4, bottom: 18, fontSize: 7 }
    : { width: 46, height: 46, left: 0, bottom: 42, fontSize: 8.5 };
  const btnFeint = isCompact
    ? { width: 34, height: 34, left: 6, top: 4, fontSize: 6.5 }
    : { width: 42, height: 42, left: 6, top: 0, fontSize: 8 };

  const hudBottom = isPortrait
    ? 'calc(env(safe-area-inset-bottom, 0px) + 124px)'
    : isCompact
      ? 'calc(env(safe-area-inset-bottom, 0px) + 8px)'
      : '16px';
  const popupBottom = isPortrait
    ? 'calc(env(safe-area-inset-bottom, 0px) + 188px)'
    : isCompact
      ? 'calc(env(safe-area-inset-bottom, 0px) + 74px)'
      : '5.5rem';
  const compassTop = isPortrait
    ? 'calc(env(safe-area-inset-top, 0px) + 3.8rem)'
    : isCompact
      ? 'calc(env(safe-area-inset-top, 0px) + 2.8rem)'
      : '4.5rem';

  return (
    <div
      className="pointer-events-none absolute inset-0 select-none"
      style={{ touchAction: 'none', zIndex: 40, overflow: 'hidden', maxWidth: '100%' }}
    >
      {/* Pengarah Bola di Layar (Khusus Mode Sudut Mata / POV) */}
      {showBallCompass && (
        <div
          className="pointer-events-none absolute inset-x-0 flex justify-center"
          style={{ top: compassTop }}
        >
          <div
            className="flex items-center gap-1.5 rounded-full border shadow-lg"
            style={{
              padding: isCompact ? '3px 9px' : '4px 12px',
              backgroundColor: 'rgba(9, 13, 22, 0.72)',
              borderColor: 'rgba(56, 189, 248, 0.7)',
              backdropFilter: 'blur(4px)',
            }}
          >
            <div
              style={{
                width: isCompact ? 16 : 22,
                height: isCompact ? 16 : 22,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transform: `rotate(${hud.ballRelAngleDeg ?? 0}deg)`,
              }}
            >
              <svg width={isCompact ? 15 : 20} height={isCompact ? 15 : 20} viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2L20 20L12 15.5L4 20L12 2Z"
                  fill="#38bdf8"
                  stroke="#e0f2fe"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span
              className="font-black tracking-wide text-sky-200"
              style={{ fontSize: isCompact ? 10 : 11 }}
            >
              BOLA {Math.round(hud.ballDistM ?? 0)}m
            </span>
          </div>
        </div>
      )}

      {/* Popup Melayang +XP */}
      <div
        className="pointer-events-none absolute inset-x-0 flex flex-col items-center gap-1"
        style={{ bottom: popupBottom }}
      >
        {xpPopups.map((item) => (
          <div
            key={item.id}
            className={`animate-bounce rounded-full border px-2 py-0.5 font-black tracking-wide shadow-lg ${xpColorMap[item.accent]}`}
            style={{ fontSize: isCompact ? 9 : 11 }}
          >
            {item.text}
          </div>
        ))}
      </div>

      {/* SISI KIRI: Analog Joystick 360° (area sentuh diperluas) */}
      <div
        className="pointer-events-auto absolute"
        style={{
          bottom: isCompact ? 'env(safe-area-inset-bottom, 0px)' : '8px',
          left: isCompact ? 'env(safe-area-inset-left, 0px)' : '8px',
          padding: isCompact ? 12 : 10,
          touchAction: 'none',
        }}
        onPointerDown={onJoyPointerDown}
        onPointerMove={onJoyPointerMove}
        onPointerUp={onJoyPointerUp}
        onPointerCancel={onJoyPointerUp}
        onTouchStart={stopTouch}
        onTouchMove={stopTouch}
      >
        <div
          ref={joyBaseRef}
          className="relative flex items-center justify-center rounded-full shadow-2xl"
          style={{
            width: joySize,
            height: joySize,
            background: 'radial-gradient(circle, rgba(30,41,59,0.52) 0%, rgba(15,23,42,0.68) 100%)',
            border: '2px solid rgba(255,255,255,0.48)',
            backdropFilter: 'blur(3px)',
            touchAction: 'none',
          }}
        >
          <svg
            className="pointer-events-none absolute inset-0"
            width="100%"
            height="100%"
            viewBox="0 0 120 120"
          >
            <circle
              cx="60"
              cy="60"
              r="50"
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1.5"
              strokeDasharray="4 5"
            />
            <circle
              cx="60"
              cy="60"
              r="26"
              fill="none"
              stroke="rgba(255,255,255,0.2)"
              strokeWidth="1"
            />
            <line x1="25" y1="25" x2="32" y2="32" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
            <line x1="95" y1="25" x2="88" y2="32" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
            <line x1="25" y1="95" x2="32" y2="88" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
            <line x1="95" y1="95" x2="88" y2="88" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
            <polygon points="60,8 55,16 65,16" fill="rgba(255,255,255,0.5)" />
            <polygon points="60,112 55,104 65,104" fill="rgba(255,255,255,0.5)" />
            <polygon points="8,60 16,55 16,65" fill="rgba(255,255,255,0.5)" />
            <polygon points="112,60 104,55 104,65" fill="rgba(255,255,255,0.5)" />
          </svg>

          {joyState.strength > 0 && (
            <div
              className="pointer-events-none absolute inset-0 flex justify-center"
              style={{ transform: `rotate(${joyState.angleDeg + 90}deg)` }}
            >
              <div
                style={{
                  marginTop: 2,
                  width: 0,
                  height: 0,
                  borderLeft: isCompact ? '5px solid transparent' : '7px solid transparent',
                  borderRight: isCompact ? '5px solid transparent' : '7px solid transparent',
                  borderBottom: isCompact ? '9px solid #fbbf24' : '12px solid #fbbf24',
                  filter: 'drop-shadow(0 0 6px rgba(251,191,36,0.95))',
                  opacity: 0.65 + joyState.strength * 0.35,
                }}
              />
            </div>
          )}

          <span
            className="pointer-events-none absolute rounded-full font-black tracking-wider text-amber-200"
            style={{
              top: isCompact ? -13 : -16,
              padding: isCompact ? '0 5px' : '1px 6px',
              fontSize: isCompact ? 7.5 : 9,
              backgroundColor: 'rgba(15,23,42,0.78)',
              border: '1px solid rgba(251,191,36,0.4)',
            }}
          >
            360°
          </span>

          <div
            className="pointer-events-none absolute flex items-center justify-center rounded-full shadow-xl"
            style={{
              width: knobSize,
              height: knobSize,
              background: 'radial-gradient(circle at 35% 35%, #ffffff 0%, #cbd5e1 100%)',
              border: '2px solid #fbbf24',
              transform: `translate3d(${joyState.x}px, ${joyState.y}px, 0)`,
              willChange: 'transform',
            }}
          >
            <div
              className="rounded-full shadow-inner"
              style={{
                width: knobCore,
                height: knobCore,
                backgroundColor: joyState.strength > 0.78 ? '#f59e0b' : '#ea580c',
              }}
            />
          </div>
        </div>
      </div>

      {/* TENGAH: HUD Karakter Terkunci, Jurus %, Stamina (otomatis di atas kontrol saat portrait) */}
      <div
        className="pointer-events-none absolute inset-x-0 flex justify-center"
        style={{ bottom: hudBottom, paddingLeft: 12, paddingRight: 12 }}
      >
        <div
          className="w-full rounded-xl border border-white/25 shadow-xl"
          style={{
            maxWidth: isCompact ? 198 : 256,
            padding: isCompact ? '4px 8px' : '6px 10px',
            backgroundColor: 'rgba(9, 13, 22, 0.8)',
            backdropFilter: 'blur(6px)',
          }}
        >
          <div
            className="flex items-center justify-between gap-1.5 font-extrabold"
            style={{ fontSize: isCompact ? 9 : 11, marginBottom: isCompact ? 3 : 4 }}
          >
            <span className="truncate text-white">
              <span
                className="mr-1 rounded bg-amber-400 px-1 py-px font-black text-slate-950"
                style={{ fontSize: isCompact ? 8 : 9 }}
              >
                #{hud.jerseyNumber}
              </span>
              {hud.playerName}
            </span>
            <span
              className={`shrink-0 rounded px-1 py-px font-black uppercase ${modeBadge.cls}`}
              style={{ fontSize: isCompact ? 7.5 : 9 }}
            >
              {modeBadge.label}
            </span>
          </div>

          {hud.shootCharge > 0.02 && (
            <div style={{ marginBottom: isCompact ? 3 : 4 }}>
              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-300 via-orange-500 to-rose-600 transition-all duration-75"
                  style={{ width: `${Math.round(hud.shootCharge * 100)}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5" style={{ marginBottom: isCompact ? 2 : 4 }}>
            <span
              className="font-black uppercase tracking-wider text-rose-300"
              style={{ width: isCompact ? 34 : 40, fontSize: isCompact ? 7.5 : 9 }}
            >
              Jurus
            </span>
            <div
              className="flex-1 overflow-hidden rounded-full bg-slate-800/90"
              style={{ height: isCompact ? 6 : 8 }}
            >
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  hud.jurus >= 100
                    ? 'animate-pulse bg-gradient-to-r from-amber-300 via-yellow-400 to-rose-500'
                    : 'bg-gradient-to-r from-rose-600 to-orange-400'
                }`}
                style={{ width: `${Math.min(100, Math.round(hud.jurus))}%` }}
              />
            </div>
            <span
              className="text-right font-mono font-black text-white"
              style={{ width: isCompact ? 24 : 28, fontSize: isCompact ? 8 : 9 }}
            >
              {Math.round(hud.jurus)}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className="font-black uppercase tracking-wider text-amber-300"
              style={{ width: isCompact ? 34 : 40, fontSize: isCompact ? 7.5 : 9 }}
            >
              Stamina
            </span>
            <div
              className="flex-1 overflow-hidden rounded-full bg-slate-800/90"
              style={{ height: isCompact ? 5 : 6 }}
            >
              <div
                className={`h-full rounded-full transition-all duration-100 ${
                  hud.stamina < 22
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, Math.round(hud.stamina)))}%` }}
              />
            </div>
            <span
              className="text-right font-mono font-bold text-slate-300"
              style={{ width: isCompact ? 24 : 28, fontSize: isCompact ? 8 : 9 }}
            >
              {Math.round(hud.stamina)}
            </span>
          </div>
        </div>
      </div>

      {/* SISI KANAN: Pad Tombol Aksi Individu (fungsi & susunan tetap, skala ramah HP) */}
      <div
        className="pointer-events-auto absolute"
        style={{ bottom: safeBottom, right: safeRight, touchAction: 'none' }}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={stopTouch}
        onTouchMove={stopTouch}
      >
        <div className="relative" style={padStyle}>
          {hasBall && (
            <>
              <button
                type="button"
                onPointerDown={onHoldDown}
                onPointerUp={onHoldUp}
                onPointerCancel={onHoldUp}
                style={{
                  width: btnHold.width,
                  height: btnHold.height,
                  left: btnHold.left,
                  bottom: btnHold.bottom,
                  fontSize: btnHold.fontSize,
                }}
                className={`absolute flex flex-col items-center justify-center rounded-full border-2 font-black uppercase leading-none shadow-lg transition active:scale-95 ${
                  activeBtn === 'hold' || hud.isHolding
                    ? 'border-amber-200 bg-amber-500 text-slate-950'
                    : 'border-amber-300/70 bg-amber-500/80 text-slate-950'
                }`}
              >
                <Shield className={isCompact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
                <span>Tahan</span>
              </button>

              <button
                type="button"
                onPointerDown={onFeintTap}
                style={{
                  width: btnFeint.width,
                  height: btnFeint.height,
                  left: btnFeint.left,
                  top: btnFeint.top,
                  fontSize: btnFeint.fontSize,
                  letterSpacing: '-0.02em',
                }}
                className={`absolute flex flex-col items-center justify-center rounded-full border-2 font-black uppercase leading-none shadow-lg transition active:scale-95 ${
                  activeBtn === 'feint'
                    ? 'border-fuchsia-200 bg-fuchsia-500 text-white'
                    : 'border-fuchsia-300/70 bg-fuchsia-600/80 text-white'
                }`}
              >
                <Zap className={isCompact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
                <span>Gocek</span>
              </button>
            </>
          )}

          {/* Kiri Atas: TEROBOS | MINTA OPER */}
          <button
            type="button"
            onPointerDown={onTopLeftBtnDown}
            onPointerUp={(e) => {
              e.stopPropagation();
              setActiveBtn(null);
            }}
            style={{
              width: btnTopLeft.width,
              height: btnTopLeft.height,
              right: btnTopLeft.right,
              top: btnTopLeft.top,
              fontSize: btnTopLeft.fontSize,
              letterSpacing: '-0.02em',
            }}
            className={`absolute flex flex-col items-center justify-center rounded-full border-2 font-black uppercase leading-tight shadow-xl transition active:scale-95 ${
              hasBall
                ? activeBtn === 'topLeft'
                  ? 'border-white bg-sky-400 text-slate-950'
                  : 'border-sky-200/80 bg-sky-500/85 text-white'
                : hud.requestPassActive || activeBtn === 'topLeft'
                  ? 'animate-pulse border-yellow-200 bg-amber-400 text-slate-950'
                  : 'border-amber-200/80 bg-amber-500/85 text-slate-950'
            }`}
          >
            {!hasBall && <Hand className={isCompact ? 'h-2.5 w-2.5' : 'mb-0.5 h-3 w-3'} />}
            <span>{hasBall ? 'Terobos' : 'Minta'}</span>
            {!hasBall && (
              <span
                className="font-extrabold leading-none"
                style={{ fontSize: isCompact ? 6.5 : 8 }}
              >
                Oper
              </span>
            )}
          </button>

          {/* Kanan Atas: TENDANG / JURUS! | TEKEL */}
          <button
            type="button"
            onPointerDown={onPrimaryRedDown}
            onPointerUp={onPrimaryRedUp}
            onPointerCancel={onPrimaryRedUp}
            style={{
              width: btnRed.width,
              height: btnRed.height,
              right: btnRed.right,
              top: btnRed.top,
              fontSize: btnRed.fontSize,
              letterSpacing: '-0.02em',
            }}
            className={`absolute flex flex-col items-center justify-center rounded-full border-2 font-black uppercase leading-tight shadow-2xl transition active:scale-95 ${
              isJurusReady
                ? 'animate-pulse border-yellow-200 bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 text-white ring-2 ring-amber-300/40'
                : activeBtn === 'red'
                  ? 'border-white bg-rose-500 text-white'
                  : 'border-rose-200/85 bg-gradient-to-br from-red-500/95 to-rose-700/95 text-white'
            }`}
          >
            {isJurusReady && <Flame className={isCompact ? 'h-2.5 w-2.5' : 'mb-0.5 h-3.5 w-3.5'} />}
            <span>{hasBall ? (isJurusReady ? 'JURUS!' : 'Tendang') : 'Tekel'}</span>
            {hasBall && !isJurusReady && (
              <span
                className="font-bold leading-none text-rose-100/85"
                style={{ fontSize: isCompact ? 6.5 : 8 }}
              >
                Tahan
              </span>
            )}
          </button>

          {/* Kiri Bawah: UMPAN / LAMBUNG | TAHAN / TEKAN */}
          <button
            type="button"
            onPointerDown={onBottomLeftBtnDown}
            onPointerUp={onBottomLeftBtnUp}
            onPointerCancel={onBottomLeftBtnUp}
            style={{
              width: btnBottomLeft.width,
              height: btnBottomLeft.height,
              right: btnBottomLeft.right,
              bottom: btnBottomLeft.bottom,
              fontSize: btnBottomLeft.fontSize,
              letterSpacing: '-0.02em',
            }}
            className={`absolute flex flex-col items-center justify-center rounded-full border-2 font-black uppercase leading-tight shadow-xl transition active:scale-95 ${
              activeBtn === 'bottomLeft'
                ? 'border-white bg-blue-500 text-white'
                : 'border-blue-200/80 bg-blue-700/90 text-white'
            }`}
          >
            <span>{hasBall ? 'Umpan' : 'Tahan'}</span>
            <span
              className="font-bold leading-none text-blue-100/80"
              style={{ fontSize: isCompact ? 6 : 8, letterSpacing: '-0.02em' }}
            >
              {hasBall ? 'Lambung' : 'Tekan'}
            </span>
          </button>

          {/* Kanan Bawah: LARI */}
          <button
            type="button"
            onPointerDown={onSprintDown}
            onPointerUp={onSprintUp}
            onPointerCancel={onSprintUp}
            style={{
              width: btnSprint.width,
              height: btnSprint.height,
              right: btnSprint.right,
              bottom: btnSprint.bottom,
              fontSize: btnSprint.fontSize,
              letterSpacing: '-0.02em',
            }}
            className={`absolute flex flex-col items-center justify-center rounded-full border-2 font-black uppercase leading-tight shadow-xl transition active:scale-95 ${
              activeBtn === 'sprint'
                ? 'border-amber-200 bg-orange-500 text-white'
                : 'border-slate-300/75 bg-slate-900/85 text-white'
            }`}
          >
            <span>Lari</span>
            <span
              className="font-bold leading-none text-amber-300/90"
              style={{ fontSize: isCompact ? 6 : 8, letterSpacing: '-0.02em' }}
            >
              {hasBall ? '2× Gocek' : 'Kejar'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}