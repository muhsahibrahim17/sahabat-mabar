import { useCallback, useEffect, useRef, useState } from 'react';

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
};

type WebkitFullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type WebkitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

function isPortraitMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (h <= w) return false;

  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const isTouch = isCoarse || navigator.maxTouchPoints > 0;
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return (isTouch || isMobileUa) && w < 900;
}

function scheduleCanvasResizes(timersRef: React.MutableRefObject<number[]>) {
  timersRef.current.forEach((id) => window.clearTimeout(id));
  timersRef.current = [0, 180, 450].map((delay) =>
    window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, delay),
  );
}

interface MobileLandscapePromptProps {
  active: boolean;
}

export function MobileLandscapePrompt({ active }: MobileLandscapePromptProps) {
  const [needsRotate, setNeedsRotate] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [lockNote, setLockNote] = useState<string | null>(null);

  const enteredFsRef = useRef(false);
  const autoTriedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const releaseLandscape = useCallback(() => {
    try {
      const ori = window.screen?.orientation as LockableOrientation | undefined;
      ori?.unlock?.();
    } catch {
      // Abaikan jika browser tidak mendukung unlock orientasi
    }
    if (enteredFsRef.current) {
      const doc = document as WebkitDocument;
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        try {
          if (document.exitFullscreen) {
            void document.exitFullscreen().catch(() => {});
          } else {
            doc.webkitExitFullscreen?.();
          }
        } catch {
          // Abaikan jika gagal keluar fullscreen
        }
      }
      enteredFsRef.current = false;
    }
  }, []);

  const tryEnterLandscape = useCallback(async (fromUserGesture: boolean) => {
    const doc = document as WebkitDocument;
    const rootEl = document.documentElement as WebkitFullscreenEl;

    if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
      try {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen();
          enteredFsRef.current = true;
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
          enteredFsRef.current = true;
        }
      } catch {
        // Ditolak jika bukan dari sentuhan langsung / tidak didukung (iOS Safari)
      }
    }

    let locked = false;
    try {
      const ori = window.screen?.orientation as LockableOrientation | undefined;
      if (ori?.lock) {
        await ori.lock('landscape');
        locked = true;
      }
    } catch {
      locked = false;
    }

    scheduleCanvasResizes(timersRef);

    if (fromUserGesture && !locked && isPortraitMobileViewport()) {
      setLockNote(
        'Browser ini membatasi putar otomatis. Aktifkan rotasi layar di HP lalu miringkan perangkat, atau pilih Lanjut Portrait.',
      );
    } else if (locked) {
      setLockNote(null);
    }
  }, []);

  useEffect(() => {
    const syncViewport = () => {
      const show = active && isPortraitMobileViewport();
      setNeedsRotate(show);
      if (!show) setLockNote(null);
    };

    const onFullscreenChange = () => {
      const doc = document as WebkitDocument;
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        enteredFsRef.current = false;
      }
      scheduleCanvasResizes(timersRef);
      syncViewport();
    };

    const onOrientationChange = () => {
      scheduleCanvasResizes(timersRef);
      syncViewport();
    };

    syncViewport();

    const vv = window.visualViewport;
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', onOrientationChange);
    vv?.addEventListener('resize', syncViewport);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', onOrientationChange);
      vv?.removeEventListener('resize', syncViewport);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [active]);

  useEffect(() => {
    if (!active) {
      autoTriedRef.current = false;
      setDismissed(false);
      setLockNote(null);
      releaseLandscape();
      return;
    }

    if (!autoTriedRef.current && isPortraitMobileViewport()) {
      autoTriedRef.current = true;
      void tryEnterLandscape(false);
    }
  }, [active, releaseLandscape, tryEnterLandscape]);

  useEffect(() => {
    return () => {
      releaseLandscape();
    };
  }, [releaseLandscape]);

  if (!needsRotate || dismissed) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center px-6 text-center"
      style={{
        backgroundColor: 'rgba(8, 12, 20, 0.92)',
        backdropFilter: 'blur(8px)',
        touchAction: 'none',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-400/50 bg-orange-500/15 shadow-lg">
        <svg
          width="34"
          height="34"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#fb923c"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-pulse"
        >
          <rect x="6" y="2" width="12" height="20" rx="2" ry="2" />
          <line x1="12" y1="18" x2="12.01" y2="18" />
        </svg>
      </div>

      <h3 className="text-lg font-black tracking-wide text-white">
        Putar HP ke Landscape
      </h3>
      <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-300">
        Tampilan lapangan 7 vs 7, POV, dan joystick jauh lebih lega dalam posisi mendatar.
      </p>

      <div className="mt-5 flex w-full max-w-xs flex-col gap-2.5">
        <button
          type="button"
          onClick={() => void tryEnterLandscape(true)}
          className="w-full rounded-xl bg-orange-500 px-4 py-3 text-xs font-black uppercase tracking-wider text-white shadow-lg transition active:scale-[0.98]"
        >
          Putar Otomatis & Fullscreen
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-xs font-bold text-slate-300 transition active:scale-[0.98]"
        >
          Lanjut Portrait
        </button>
      </div>

      {lockNote && (
        <p className="mt-3 max-w-xs text-[11px] leading-relaxed text-amber-300">
          {lockNote}
        </p>
      )}
    </div>
  );
}