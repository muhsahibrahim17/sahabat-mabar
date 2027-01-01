import type { GameItem, MabarSession, SessionStatus } from '../types/mabar';

export const GAMES_CATALOG: GameItem[] = [
  {
    id: 'sepak-bola',
    name: 'Sepak Bola',
    category: 'Tim',
    emoji: 'SB',
    maxPlayers: 'Maks. 24 Pemain (11+1 vs 11+1)',
    description:
      'Arena 3D lapangan kampung realistis lengkap dengan penonton di pinggir lapangan, pencahayaan sore hangat, wasit Admin, dan auto-fill Bot AI.',
    isFeatured: true,
    isActive: true,
  },
  {
    id: 'mini-soccer',
    name: 'Mini Soccer',
    category: 'Tim',
    emoji: 'MS',
    maxPlayers: 'Segera Hadir',
    description:
      'Format lapangan lebih ringkas dan tempo cepat menggunakan nuansa lapangan kampung 3D yang sama.',
    isActive: false,
  },
  {
    id: 'futsal',
    name: 'Futsal',
    category: 'Tim',
    emoji: 'FT',
    maxPlayers: 'Segera Hadir',
    description: 'Duel lapangan kecil tempo cepat dengan pantulan dinding samping.',
    isActive: false,
  },
  {
    id: 'bulutangkis',
    name: 'Badminton',
    category: 'Raket & Net',
    emoji: 'BD',
    maxPlayers: 'Segera Hadir',
    description: 'Reli bulutangkis cepat 1v1 maupun 2v2 lengkap dengan smash dan netting.',
    isActive: false,
  },
  {
    id: 'voli',
    name: 'Voli',
    category: 'Tim',
    emoji: 'VL',
    maxPlayers: 'Segera Hadir',
    description: 'Kerja sama tim passing, umpan, dan spike melewati net.',
    isActive: false,
  },
  {
    id: 'petanque',
    name: 'Petanque',
    category: 'Presisi',
    emoji: 'PT',
    maxPlayers: 'Segera Hadir',
    description: 'Lempar bola besi paling dekat ke boka dengan kontrol tarikan presisi.',
    isActive: false,
  },
  {
    id: 'monopoli',
    name: 'Monopoli',
    category: 'Papan',
    emoji: 'MN',
    maxPlayers: 'Segera Hadir',
    description: 'Adu strategi beli properti, lelang, dan bangun aset bareng teman satu room.',
    isActive: false,
  },
  {
    id: 'tenis-meja',
    name: 'Tenis Meja',
    category: 'Raket & Net',
    emoji: 'TM',
    maxPlayers: 'Segera Hadir',
    description: 'Pingpong cepat dengan spin dan pantulan meja responsif.',
    isActive: false,
  },
  {
    id: 'ngaji',
    name: 'Mengaji',
    category: 'Komunitas',
    emoji: 'NG',
    maxPlayers: 'Segera Hadir',
    description: 'Tadarus giliran bersama, sambung ayat, dan kuis tajwid antar sahabat.',
    isActive: false,
  },
  {
    id: 'pickleball',
    name: 'Pickleball',
    category: 'Raket & Net',
    emoji: 'PB',
    maxPlayers: 'Segera Hadir',
    description: 'Permainan raket santai dengan area non-volley yang seru dimainkan bareng.',
    isActive: false,
  },
];

export const VISUAL_RENDER_SPECS = [
  '/procedural geometry',
  '/shadow mapping',
  '/procedural texture',
  '/normal mapping',
  '/weathering',
  '/instancing',
  '/atmospheric fog',
  '/color grading',
] as const;

export function createDemoSession(status: SessionStatus): MabarSession {
  const now = Date.now();

  if (status === 'checkin_10m') {
    return {
      id: 'demo-session-01',
      gameId: 'sepak-bola',
      title: 'Sepak Bola Kampung',
      roomCode: 'KMP47',
      scheduledLabel: 'Hari ini - Kick-off 10 Menit',
      kickoffAt: new Date(now + 9 * 60 * 1000 + 45 * 1000).toISOString(),
      basePrice: 10000,
      maxSlots: 24,
      paidSlots: 16,
      teamAName: 'Garuda RT 01',
      teamBName: 'Elang RT 02',
      status: 'checkin_10m',
    };
  }

  if (status === 'playing') {
    return {
      id: 'demo-session-01',
      gameId: 'sepak-bola',
      title: 'Sepak Bola Kampung',
      roomCode: 'KMP47',
      scheduledLabel: 'Live Match - Auto-Play',
      kickoffAt: new Date(now - 2 * 60 * 1000).toISOString(),
      basePrice: 10000,
      maxSlots: 24,
      paidSlots: 18,
      teamAName: 'Garuda RT 01',
      teamBName: 'Elang RT 02',
      status: 'playing',
    };
  }

  if (status === 'unscheduled') {
    return {
      id: 'demo-session-01',
      gameId: 'sepak-bola',
      title: 'Sepak Bola Kampung',
      roomCode: '-',
      scheduledLabel: 'Mabar Belum Dijadwalkan',
      kickoffAt: '',
      basePrice: 0,
      maxSlots: 24,
      paidSlots: 0,
      teamAName: 'Tim A',
      teamBName: 'Tim B',
      status: 'unscheduled',
    };
  }

  return {
    id: 'demo-session-01',
    gameId: 'sepak-bola',
    title: 'Sepak Bola Kampung',
    roomCode: 'KMP47',
    scheduledLabel: 'Sabtu, 20.00 WITA',
    kickoffAt: new Date(now + 2 * 60 * 60 * 1000).toISOString(),
    basePrice: 10000,
    maxSlots: 24,
    paidSlots: 14,
    teamAName: 'Garuda RT 01',
    teamBName: 'Elang RT 02',
    status: 'open_registration',
  };
}