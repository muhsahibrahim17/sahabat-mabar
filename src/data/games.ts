import type { GameItem, MabarSession, SessionStatus } from '../types/mabar';

export const GAMES_CATALOG: GameItem[] = [
  {
    id: 'sepak-bola',
    name: 'Sepak Bola',
    category: 'Tim',
    emoji: 'SB',
    maxPlayers: '12 Pemain + 2 GK Auto (7 vs 7)',
    description:
      'Arena 3D lapangan kampung realistis lengkap dengan penonton di pinggir lapangan, pencahayaan sore hangat, wasit Admin, dan auto-fill Bot AI.',
    isFeatured: true,
    isActive: true,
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
      maxSlots: 12,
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
      maxSlots: 12,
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
      maxSlots: 12,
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
    maxSlots: 12,
    paidSlots: 10,
    teamAName: 'Garuda RT 01',
    teamBName: 'Elang RT 02',
    status: 'open_registration',
  };
}

export function createDemoNgajiSession(status: SessionStatus): MabarSession {
  const now = Date.now();
  return {
    id: 'ngaji-session-01',
    gameId: 'ngaji',
    title: 'Halaqah Mengaji Bersama',
    roomCode: 'NGJ01',
    scheduledLabel:
      status === 'unscheduled'
        ? 'Jadwal Mengaji Belum Dibuka'
        : status === 'playing'
          ? 'Halaqah Sedang Berlangsung'
          : status === 'finished'
            ? 'Sesi Mengaji Selesai'
            : "Sabtu, 19:30 WITA (Ba'da Isya)",
    kickoffAt:
      status === 'open_registration'
        ? new Date(now + 2 * 60 * 60 * 1000).toISOString()
        : status === 'checkin_10m'
          ? new Date(now + 10 * 60 * 1000).toISOString()
          : '',
    basePrice: 0,
    maxSlots: 24,
    paidSlots: 0,
    teamAName: 'Ikhwan',
    teamBName: 'Akhwat',
    status,
    scoreA: 0,
    scoreB: 0,
    refereeNote:
      'Siapkan mushaf & pastikan suasana tenang. Mic menyala otomatis sesuai giliran.',
    ngajiSessionType: 'tadarus',
    ngajiTarget: 'QS. Al-Mulk: 1–30',
    ngajiUstadzName: 'Ustadz',
    ngajiBookmark: '',
    ngajiCurrentTicketCode: null,
    ngajiTurnStartedAt: null,
    ngajiRound: 1,
  };
}