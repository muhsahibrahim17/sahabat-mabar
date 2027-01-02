import { getCurrentSession } from './supabase';

const DEFAULT_API_BASE = 'https://mabar.shbkuedusavina.my.id';

export function resolveVoiceApiBase(): string {
  const raw = (import.meta.env.VITE_MULTIPLAYER_URL as string | undefined)?.trim();
  if (!raw) return DEFAULT_API_BASE;
  return raw
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
}

export interface NgajiVoiceTokenResponse {
  url: string;
  token: string;
  roomName: string;
  identity: string;
  role: 'ustadz' | 'jamaah';
  canPublish: boolean;
  activeTicketCode: string | null;
  ustadzTicketCode?: string | null;
  sessionType?: 'tadarus' | 'tahsin' | 'setoran' | 'kajian';
}

export async function requestNgajiVoiceToken(
  roomCode: string,
): Promise<NgajiVoiceTokenResponse> {
  const session = await getCurrentSession();
  const accessToken = session?.access_token;
  if (!accessToken) {
    throw new Error('Sesi login belum siap. Muat ulang halaman sebentar.');
  }
  const resp = await fetch(`${resolveVoiceApiBase()}/api/ngaji/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ roomCode: roomCode.trim().toUpperCase() }),
  });
  const json = (await resp.json().catch(() => null)) as
    | (NgajiVoiceTokenResponse & { error?: string })
    | null;
  if (!resp.ok || !json?.token || !json?.url) {
    throw new Error(json?.error || `Gagal mengambil akses audio (${resp.status}).`);
  }
  return json;
}

export async function syncNgajiVoiceTurn(
  roomCode: string,
  activeTicketCode: string | null,
  ustadzTicketCode?: string | null,
  sessionType?: 'tadarus' | 'tahsin' | 'setoran' | 'kajian',
): Promise<{ ok: boolean; updated?: number; error?: string }> {
  try {
    const session = await getCurrentSession();
    const accessToken = session?.access_token;
    if (!accessToken) {
      return { ok: false, error: 'Sesi pengguna belum siap.' };
    }
    const payload: Record<string, string | null> = {
      roomCode: roomCode.trim().toUpperCase(),
      activeTicketCode,
    };
    if (ustadzTicketCode !== undefined) {
      payload.ustadzTicketCode = ustadzTicketCode;
    }
    if (sessionType !== undefined) {
      payload.sessionType = sessionType;
    }
    const resp = await fetch(`${resolveVoiceApiBase()}/api/ngaji/sync-turn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });
    const json = (await resp.json().catch(() => null)) as
      | { ok?: boolean; updated?: number; error?: string }
      | null;
    if (!resp.ok) {
      return { ok: false, error: json?.error || `HTTP ${resp.status}` };
    }
    return { ok: true, updated: json?.updated ?? 0 };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal sinkronisasi mic.',
    };
  }
}

export function playTurnChime() {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25]; // C5 -> E5 lembut
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.38);
    });
    window.setTimeout(() => void ctx.close().catch(() => undefined), 900);
  } catch {
    // abaikan jika autoplay audio dibatasi browser
  }
}