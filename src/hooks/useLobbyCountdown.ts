import { useEffect, useState } from 'react';
import type { SessionStatus } from '../types/mabar';

export const TEN_MINUTES_SECONDS = 600;
export const CHECKIN_CLOSE_SECONDS = 240; // Opsi A: tutup otomatis di sisa 04:00
export const FINAL_COUNTDOWN_SECONDS = 120; // 02:00 -> 00:00 hitung mundur final

export type CheckinPhase =
  | 'pre_timer'
  | 'checkin_open'
  | 'checkin_closed'
  | 'final_countdown'
  | 'live'
  | 'finished';

export function getCheckinPhase(
  status: SessionStatus,
  countdown: Pick<LobbyCountdownResult, 'hasTarget' | 'totalSeconds' | 'isExpired'>,
): CheckinPhase {
  if (status === 'finished') return 'finished';
  if (status === 'playing' || (status === 'checkin_10m' && countdown.isExpired)) {
    return 'live';
  }
  if (status === 'checkin_10m') {
    if (!countdown.hasTarget) return 'checkin_open';
    if (countdown.totalSeconds <= FINAL_COUNTDOWN_SECONDS) return 'final_countdown';
    if (countdown.totalSeconds <= CHECKIN_CLOSE_SECONDS) return 'checkin_closed';
    return 'checkin_open';
  }
  return 'pre_timer';
}

export function isCheckinClosedPhase(phase: CheckinPhase): boolean {
  return (
    phase === 'checkin_closed' ||
    phase === 'final_countdown' ||
    phase === 'live' ||
    phase === 'finished'
  );
}

export interface LobbyCountdownResult {
  hasTarget: boolean;
  totalMs: number;
  totalSeconds: number;
  minutes: number;
  seconds: number;
  formatted: string;
  isExpired: boolean;
}

function computeCountdown(targetIso: string): LobbyCountdownResult {
  if (!targetIso) {
    return {
      hasTarget: false,
      totalMs: 0,
      totalSeconds: 0,
      minutes: 0,
      seconds: 0,
      formatted: '--:--',
      isExpired: false,
    };
  }

  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) {
    return {
      hasTarget: false,
      totalMs: 0,
      totalSeconds: 0,
      minutes: 0,
      seconds: 0,
      formatted: '--:--',
      isExpired: false,
    };
  }

  const diffMs = Math.max(0, targetMs - Date.now());
  const totalSeconds = Math.ceil(diffMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const formatted =
    hours > 0
      ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  return {
    hasTarget: true,
    totalMs: diffMs,
    totalSeconds,
    minutes,
    seconds,
    formatted,
    isExpired: diffMs <= 0,
  };
}

export function useLobbyCountdown(targetIso: string): LobbyCountdownResult {
  const [state, setState] = useState<LobbyCountdownResult>(() =>
    computeCountdown(targetIso),
  );

  useEffect(() => {
    setState(computeCountdown(targetIso));
    if (!targetIso) return;

    const timerId = window.setInterval(() => {
      setState(computeCountdown(targetIso));
    }, 500);

    return () => window.clearInterval(timerId);
  }, [targetIso]);

  return state;
}