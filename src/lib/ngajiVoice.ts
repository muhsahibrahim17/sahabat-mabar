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
): Promise<{ ok: boolean; updated?: number; error?: string }> {
  try {
    const session = await getCurrentSession();
    const accessToken = session?.access_token;
    if (!accessToken) {
      return { ok: false, error: 'Sesi admin belum siap.' };
    }
    const resp = await fetch(`${resolveVoiceApiBase()}/api/ngaji/sync-turn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        roomCode: roomCode.trim().toUpperCase(),
        activeTicketCode,
      }),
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