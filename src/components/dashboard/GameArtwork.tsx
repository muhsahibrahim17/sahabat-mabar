import type { GameId } from '../../types/mabar';

interface GameArtworkProps {
  gameId: GameId;
  className?: string;
}

export function GameArtwork({ gameId, className = 'h-full w-full' }: GameArtworkProps) {
  switch (gameId) {
    case 'sepak-bola':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <defs>
            <linearGradient id="sb-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1c1917" />
              <stop offset="55%" stopColor="#7c2d12" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
            <linearGradient id="sb-grass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#14532d" />
              <stop offset="60%" stopColor="#15803d" />
              <stop offset="100%" stopColor="#3f3f1a" />
            </linearGradient>
            <radialGradient id="sb-glow" cx="50%" cy="22%" r="48%">
              <stop offset="0%" stopColor="#fdba74" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#fdba74" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="320" height="92" fill="url(#sb-sky)" />
          <rect width="320" height="92" fill="url(#sb-glow)" />
          <rect y="90" width="320" height="90" fill="url(#sb-grass)" />
          <ellipse cx="160" cy="148" rx="95" ry="22" fill="#78350f" opacity="0.4" />
          <ellipse cx="86" cy="112" rx="46" ry="12" fill="#78350f" opacity="0.32" />
          <path d="M0 130 L320 130 M160 90 L160 180" stroke="#f8fafc" strokeOpacity="0.45" strokeWidth="2" />
          <ellipse cx="160" cy="130" rx="42" ry="14" fill="none" stroke="#f8fafc" strokeOpacity="0.45" strokeWidth="2" />
          <g fill="#0f172a" opacity="0.88">
            <circle cx="24" cy="84" r="5" /><rect x="19" y="89" width="10" height="10" rx="3" />
            <circle cx="40" cy="83" r="5" /><rect x="35" y="88" width="10" height="11" rx="3" />
            <circle cx="57" cy="85" r="4.5" /><rect x="52" y="89" width="10" height="10" rx="3" />
            <circle cx="74" cy="82" r="5" /><rect x="69" y="87" width="10" height="12" rx="3" />
            <circle cx="246" cy="84" r="5" /><rect x="241" y="89" width="10" height="10" rx="3" />
            <circle cx="264" cy="82" r="5" /><rect x="259" y="87" width="10" height="12" rx="3" />
            <circle cx="282" cy="84" r="5" /><rect x="277" y="89" width="10" height="10" rx="3" />
            <circle cx="299" cy="83" r="5" /><rect x="294" y="88" width="10" height="11" rx="3" />
          </g>
          <g stroke="#e2e8f0" strokeWidth="2.5" fill="none" opacity="0.9">
            <path d="M126 95 L126 62 L194 62 L194 95" />
          </g>
          <g stroke="#cbd5e1" strokeWidth="0.7" opacity="0.35">
            <path d="M134 62 L134 95 M144 62 L144 95 M154 62 L154 95 M164 62 L164 95 M174 62 L174 95 M184 62 L184 95" />
            <path d="M126 70 L194 70 M126 78 L194 78 M126 86 L194 86" />
          </g>
          <line x1="25" y1="90" x2="25" y2="28" stroke="#334155" strokeWidth="4" />
          <circle cx="25" cy="26" r="6" fill="#fef08a" opacity="0.9" />
          <line x1="295" y1="90" x2="295" y2="28" stroke="#334155" strokeWidth="4" />
          <circle cx="295" cy="26" r="6" fill="#fef08a" opacity="0.9" />
          <g transform="translate(158, 148)">
            <ellipse cx="0" cy="10" rx="14" ry="4.5" fill="#020617" opacity="0.55" />
            <circle cx="0" cy="0" r="12" fill="#f8fafc" />
            <polygon points="0,-5 5,-1 3,5 -3,5 -5,-1" fill="#0f172a" />
            <path d="M0,-5 L0,-11 M5,-1 L11,-4 M3,5 L8,9 M-3,5 L-8,9 M-5,-1 L-11,-4" stroke="#0f172a" strokeWidth="1.6" />
          </g>
        </svg>
      );

    case 'mini-soccer':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <defs>
            <linearGradient id="ms-bg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="48%" stopColor="#064e3b" />
              <stop offset="100%" stopColor="#14532d" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#ms-bg)" />
          <polygon points="0,180 48,80 272,80 320,180" fill="#166534" />
          <polygon points="48,80 272,80 296,130 24,130" fill="#15803d" opacity="0.5" />
          <line x1="160" y1="80" x2="160" y2="180" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="2" />
          <ellipse cx="160" cy="126" rx="34" ry="12" fill="none" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2" />
          <rect x="118" y="54" width="84" height="32" fill="none" stroke="#e2e8f0" strokeWidth="2.5" />
          <path d="M126 54 L126 86 M136 54 L136 86 M146 54 L146 86 M156 54 L156 86 M166 54 L166 86 M176 54 L176 86 M186 54 L186 86" stroke="#cbd5e1" strokeWidth="0.6" opacity="0.4" />
          <circle cx="72" cy="24" r="14" fill="#fde68a" opacity="0.22" />
          <circle cx="248" cy="24" r="14" fill="#fde68a" opacity="0.22" />
          <circle cx="162" cy="144" r="10" fill="#f8fafc" />
          <polygon points="162,140 166,143 164,148 160,148 158,143" fill="#0f172a" />
        </svg>
      );

    case 'futsal':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <defs>
            <linearGradient id="ft-floor" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="38%" stopColor="#1e3a5f" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#ft-floor)" />
          <polygon points="0,180 42,68 278,68 320,180" fill="#0369a1" opacity="0.7" />
          <path d="M42 68 L278 68 M18 130 L302 130 M160 68 L160 180" stroke="#f97316" strokeWidth="2.5" opacity="0.8" />
          <rect x="122" y="42" width="76" height="30" fill="none" stroke="#f8fafc" strokeWidth="3" />
          <rect x="75" y="18" width="42" height="5" rx="2.5" fill="#e0f2fe" opacity="0.8" />
          <rect x="203" y="18" width="42" height="5" rx="2.5" fill="#e0f2fe" opacity="0.8" />
          <ellipse cx="182" cy="144" rx="14" ry="4" fill="#020617" opacity="0.5" />
          <circle cx="182" cy="133" r="12" fill="#facc15" />
          <path d="M174 127 Q182 133 190 127 M173 137 Q182 133 191 138" stroke="#0f172a" strokeWidth="1.8" fill="none" />
        </svg>
      );

    case 'bulutangkis':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <rect width="320" height="180" fill="#0b1f24" />
          <polygon points="0,180 65,64 255,64 320,180" fill="#0f766e" opacity="0.82" />
          <path d="M65 64 L255 64 M40 112 L280 112 M16 164 L304 164 M160 64 L160 180" stroke="#f8fafc" strokeOpacity="0.65" strokeWidth="1.8" />
          <rect x="26" y="70" width="268" height="28" fill="#020617" fillOpacity="0.45" stroke="#e2e8f0" strokeWidth="1.8" />
          <path d="M40 70 L40 98 M60 70 L60 98 M80 70 L80 98 M100 70 L100 98 M120 70 L120 98 M140 70 L140 98 M160 70 L160 98 M180 70 L180 98 M200 70 L200 98 M220 70 L220 98 M240 70 L240 98 M260 70 L260 98 M280 70 L280 98" stroke="#cbd5e1" strokeWidth="0.7" opacity="0.4" />
          <g transform="translate(120,118) rotate(-28)">
            <ellipse cx="0" cy="-22" rx="18" ry="24" fill="none" stroke="#f97316" strokeWidth="3.5" />
            <line x1="0" y1="2" x2="0" y2="44" stroke="#e2e8f0" strokeWidth="3.5" />
          </g>
          <g transform="translate(206,120) rotate(20)">
            <polygon points="0,0 -11,-24 11,-24" fill="#f8fafc" opacity="0.92" />
            <circle cx="0" cy="4" r="6" fill="#fb923c" />
          </g>
        </svg>
      );

    case 'voli':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <defs>
            <linearGradient id="vl-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="62%" stopColor="#0e7490" />
              <stop offset="100%" stopColor="#155e75" />
            </linearGradient>
          </defs>
          <rect width="320" height="118" fill="url(#vl-sky)" />
          <rect y="118" width="320" height="62" fill="#92400e" />
          <polygon points="36,118 284,118 320,180 0,180" fill="#c2410c" opacity="0.5" />
          <rect x="0" y="64" width="320" height="36" fill="#0f172a" fillOpacity="0.45" />
          <line x1="0" y1="64" x2="320" y2="64" stroke="#f8fafc" strokeWidth="3.5" />
          <path d="M0 76 L320 76 M0 88 L320 88 M0 100 L320 100" stroke="#e2e8f0" strokeWidth="0.9" opacity="0.5" />
          <path d="M24 64 L24 100 M56 64 L56 100 M88 64 L88 100 M120 64 L120 100 M152 64 L152 100 M184 64 L184 100 M216 64 L216 100 M248 64 L248 100 M280 64 L280 100" stroke="#e2e8f0" strokeWidth="0.9" opacity="0.4" />
          <circle cx="190" cy="64" r="24" fill="#facc15" />
          <path d="M168 58 Q190 48 212 58 M168 72 Q190 80 212 72" stroke="#1d4ed8" strokeWidth="4" fill="none" />
          <path d="M190 40 Q182 64 190 88" stroke="#f8fafc" strokeWidth="3.5" fill="none" />
        </svg>
      );

    case 'petanque':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <defs>
            <linearGradient id="pt-ground" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#292524" />
              <stop offset="45%" stopColor="#57534e" />
              <stop offset="100%" stopColor="#78716c" />
            </linearGradient>
            <radialGradient id="pt-metal" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#f1f5f9" />
              <stop offset="55%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#334155" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill="url(#pt-ground)" />
          <circle cx="90" cy="118" r="2.2" fill="#44403c" />
          <circle cx="242" cy="148" r="3" fill="#44403c" />
          <circle cx="132" cy="156" r="2" fill="#d6d3d1" opacity="0.5" />
          <ellipse cx="114" cy="134" rx="22" ry="7" fill="#1c1917" opacity="0.55" />
          <circle cx="114" cy="112" r="24" fill="url(#pt-metal)" />
          <path d="M92 104 Q114 114 136 104 M92 120 Q114 130 136 120" stroke="#475569" strokeWidth="1.5" fill="none" />
          <ellipse cx="176" cy="128" rx="22" ry="7" fill="#1c1917" opacity="0.55" />
          <circle cx="176" cy="106" r="23" fill="url(#pt-metal)" />
          <path d="M155 100 Q176 108 197 100" stroke="#475569" strokeWidth="1.5" fill="none" />
          <ellipse cx="226" cy="116" rx="10" ry="3.5" fill="#1c1917" opacity="0.5" />
          <circle cx="226" cy="106" r="9.5" fill="#f97316" />
        </svg>
      );

    case 'monopoli':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <rect width="320" height="180" fill="#1e1b18" />
          <polygon points="34,158 96,42 224,42 286,158" fill="#1f2937" stroke="#f59e0b" strokeWidth="2.5" />
          <polygon points="62,140 112,62 208,62 258,140" fill="#0f172a" stroke="#334155" strokeWidth="2" />
          <rect x="116" y="45" width="24" height="14" fill="#ef4444" />
          <rect x="148" y="45" width="24" height="14" fill="#f59e0b" />
          <rect x="180" y="45" width="24" height="14" fill="#22c55e" />
          <rect x="92" y="142" width="28" height="13" fill="#38bdf8" />
          <rect x="132" y="142" width="28" height="13" fill="#a855f7" />
          <rect x="172" y="142" width="28" height="13" fill="#f97316" />
          <g transform="translate(136,102) rotate(-14)">
            <rect x="-14" y="-14" width="28" height="28" rx="6" fill="#f8fafc" />
            <circle cx="-6" cy="-6" r="2.6" fill="#0f172a" />
            <circle cx="0" cy="0" r="2.6" fill="#0f172a" />
            <circle cx="6" cy="6" r="2.6" fill="#0f172a" />
          </g>
          <g transform="translate(182,110) rotate(12)">
            <rect x="-14" y="-14" width="28" height="28" rx="6" fill="#f97316" />
            <circle cx="-6" cy="-6" r="2.6" fill="#fff7ed" />
            <circle cx="6" cy="-6" r="2.6" fill="#fff7ed" />
            <circle cx="-6" cy="6" r="2.6" fill="#fff7ed" />
            <circle cx="6" cy="6" r="2.6" fill="#fff7ed" />
          </g>
        </svg>
      );

    case 'tenis-meja':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <rect width="320" height="180" fill="#0b1220" />
          <polygon points="18,162 72,62 248,62 302,162" fill="#1d4ed8" stroke="#f8fafc" strokeWidth="3" />
          <line x1="160" y1="62" x2="160" y2="162" stroke="#f8fafc" strokeWidth="2.5" />
          <rect x="44" y="88" width="232" height="16" fill="#020617" fillOpacity="0.65" stroke="#e2e8f0" strokeWidth="1.5" />
          <g transform="translate(128,128) rotate(-32)">
            <rect x="-6" y="14" width="12" height="32" rx="4" fill="#b45309" />
            <ellipse cx="0" cy="-6" rx="22" ry="26" fill="#dc2626" stroke="#f8fafc" strokeWidth="2" />
          </g>
          <circle cx="206" cy="96" r="9.5" fill="#fb923c" />
        </svg>
      );

    case 'ngaji':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <defs>
            <radialGradient id="ng-glow" cx="50%" cy="46%" r="55%">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill="#0f172a" />
          <rect width="320" height="180" fill="url(#ng-glow)" />
          <path d="M96 180 L96 76 Q160 10 224 76 L224 180" fill="none" stroke="#f59e0b" strokeOpacity="0.28" strokeWidth="3" />
          <path d="M92 150 L228 150 L206 174 L114 174 Z" fill="#78350f" />
          <path d="M160 144 L96 116 L108 78 L160 104 Z" fill="#fef3c7" stroke="#b45309" strokeWidth="1.5" />
          <path d="M160 144 L224 116 L212 78 L160 104 Z" fill="#fde68a" stroke="#b45309" strokeWidth="1.5" />
          <path d="M114 96 L150 112 M112 104 L148 120 M110 112 L146 128" stroke="#92400e" strokeWidth="1.2" opacity="0.65" />
          <path d="M206 96 L170 112 M208 104 L172 120 M210 112 L174 128" stroke="#92400e" strokeWidth="1.2" opacity="0.65" />
        </svg>
      );

    case 'pickleball':
      return (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className}>
          <rect width="320" height="180" fill="#0f172a" />
          <polygon points="0,180 48,66 272,66 320,180" fill="#0284c7" opacity="0.72" />
          <polygon points="24,124 296,124 310,158 10,158" fill="#0f766e" opacity="0.88" />
          <path d="M48 66 L272 66 M24 124 L296 124 M160 66 L160 180" stroke="#f8fafc" strokeWidth="2.5" opacity="0.85" />
          <g transform="translate(132,126) rotate(-25)">
            <rect x="-5" y="18" width="10" height="24" rx="3" fill="#0f172a" />
            <rect x="-20" y="-22" width="40" height="42" rx="10" fill="#f97316" stroke="#fed7aa" strokeWidth="2" />
          </g>
          <g transform="translate(206,118)">
            <circle cx="0" cy="0" r="11" fill="#fde047" />
            <circle cx="-4" cy="-3" r="1.5" fill="#854d0e" />
            <circle cx="4" cy="-3" r="1.5" fill="#854d0e" />
            <circle cx="0" cy="4" r="1.5" fill="#854d0e" />
            <circle cx="-5" cy="3" r="1.3" fill="#854d0e" />
            <circle cx="5" cy="3" r="1.3" fill="#854d0e" />
          </g>
        </svg>
      );
  }
}

export function GameCornerIcon({ gameId }: { gameId: GameId }) {
  return (
    <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-600/80 bg-slate-950/90 text-xs font-black text-orange-300 shadow-md backdrop-blur-sm">
      {gameId === 'sepak-bola' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <circle cx="12" cy="12" r="9.5" fill="#f8fafc" />
          <polygon points="12,7 16,10 14.5,15 9.5,15 8,10" fill="#0f172a" />
        </svg>
      )}
      {gameId === 'mini-soccer' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <circle cx="12" cy="12" r="9.5" fill="#4ade80" />
          <polygon points="12,7 16,10 14.5,15 9.5,15 8,10" fill="#064e3b" />
        </svg>
      )}
      {gameId === 'futsal' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <circle cx="12" cy="12" r="9.5" fill="#facc15" />
          <path d="M5 10 Q12 14 19 10 M5 15 Q12 11 19 15" stroke="#0f172a" strokeWidth="1.6" fill="none" />
        </svg>
      )}
      {gameId === 'bulutangkis' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <polygon points="12,16 6,5 18,5" fill="#f8fafc" />
          <circle cx="12" cy="18" r="3" fill="#fb923c" />
        </svg>
      )}
      {gameId === 'voli' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <circle cx="12" cy="12" r="9.5" fill="#facc15" />
          <path d="M3 10 Q12 15 21 10" stroke="#1d4ed8" strokeWidth="2.5" fill="none" />
        </svg>
      )}
      {gameId === 'petanque' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <circle cx="9.5" cy="13" r="5.5" fill="#cbd5e1" />
          <circle cx="16.5" cy="10" r="3.5" fill="#f97316" />
        </svg>
      )}
      {gameId === 'monopoli' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <rect x="4" y="4" width="16" height="16" rx="4" fill="#f8fafc" />
          <circle cx="8.5" cy="8.5" r="1.7" fill="#0f172a" />
          <circle cx="12" cy="12" r="1.7" fill="#0f172a" />
          <circle cx="15.5" cy="15.5" r="1.7" fill="#0f172a" />
        </svg>
      )}
      {gameId === 'tenis-meja' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <circle cx="10.5" cy="10.5" r="6.5" fill="#ef4444" />
          <rect x="13" y="14" width="4" height="6.5" rx="1.5" transform="rotate(-40 15 17)" fill="#d97706" />
        </svg>
      )}
      {gameId === 'ngaji' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <path d="M12 18 L4 14 L5 6 L12 9 Z" fill="#fef3c7" />
          <path d="M12 18 L20 14 L19 6 L12 9 Z" fill="#fde68a" />
        </svg>
      )}
      {gameId === 'pickleball' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <circle cx="12" cy="12" r="8.5" fill="#fde047" />
          <circle cx="9.5" cy="10" r="1.3" fill="#854d0e" />
          <circle cx="14.5" cy="10" r="1.3" fill="#854d0e" />
          <circle cx="12" cy="14.5" r="1.3" fill="#854d0e" />
        </svg>
      )}
    </div>
  );
}