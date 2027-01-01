import { useEffect, useState } from 'react';

interface CountdownResult {
  totalSeconds: number;
  formatted: string;
  isExpired: boolean;
}

function calcRemaining(targetIso: string): number {
  if (!targetIso) return 0;
  const diff = new Date(targetIso).getTime() - Date.now();
  return Math.max(0, Math.floor(diff / 1000));
}

export function useCountdown(targetIso: string): CountdownResult {
  const [totalSeconds, setTotalSeconds] = useState<number>(() =>
    calcRemaining(targetIso),
  );

  useEffect(() => {
    const immediate = window.setTimeout(() => {
      setTotalSeconds(calcRemaining(targetIso));
    }, 0);

    if (!targetIso) {
      return () => window.clearTimeout(immediate);
    }

    const timer = window.setInterval(() => {
      const next = calcRemaining(targetIso);
      setTotalSeconds(next);
      if (next === 0) {
        window.clearInterval(timer);
      }
    }, 1000);

    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [targetIso]);

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  const formatted =
    hours > 0
      ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(minutes)}:${pad(seconds)}`;

  return {
    totalSeconds,
    formatted,
    isExpired: Boolean(targetIso) && totalSeconds === 0,
  };
}