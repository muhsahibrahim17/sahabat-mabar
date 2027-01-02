import crypto from 'node:crypto';

const ROOM_CODE_RE = /^[A-Z0-9_-]{2,24}$/;
const TICKET_CODE_RE = /^[A-Z0-9_-]{2,40}$/i;

function getConfig() {
  const apiKey = (process.env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET || '').trim();
  const publicUrl = (
    process.env.LIVEKIT_PUBLIC_URL || 'wss://livekit.shbkuedusavina.my.id'
  )
    .trim()
    .replace(/\/+$/, '');
  const internalUrl = (
    process.env.LIVEKIT_INTERNAL_URL || 'http://mabar-livekit:7880'
  )
    .trim()
    .replace(/\/+$/, '');
  const supabaseUrl = (process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

  return {
    apiKey,
    apiSecret,
    publicUrl,
    internalUrl,
    supabaseUrl,
    supabaseAnonKey,
  };
}

export function isLiveKitNgajiConfigured() {
  const cfg = getConfig();
  return Boolean(
    cfg.apiKey && cfg.apiSecret && cfg.supabaseUrl && cfg.supabaseAnonKey,
  );
}

function toBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function signJwtHs256(payload, secret) {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = toBase64Url(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function createParticipantToken({
  apiKey,
  apiSecret,
  roomName,
  identity,
  name,
  canPublish,
  metadata,
}) {
  const now = Math.floor(Date.now() / 1000);
  return signJwtHs256(
    {
      iss: apiKey,
      sub: identity,
      name,
      metadata: metadata || '',
      nbf: now - 10,
      exp: now + 3600,
      video: {
        roomJoin: true,
        room: roomName,
        canSubscribe: true,
        canPublish: Boolean(canPublish),
        canPublishData: false,
        ...(canPublish ? { canPublishSources: ['microphone'] } : {}),
      },
    },
    apiSecret,
  );
}

function createRoomAdminToken({ apiKey, apiSecret, roomName }) {
  const now = Math.floor(Date.now() / 1000);
  return signJwtHs256(
    {
      iss: apiKey,
      nbf: now - 10,
      exp: now + 60,
      video: {
        roomAdmin: true,
        room: roomName,
      },
    },
    apiSecret,
  );
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 8192) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Payload terlalu besar'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('JSON tidak valid'), { status: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function extractBearerToken(req) {
  const auth = String(req.headers.authorization || '').trim();
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

async function supabaseGetJson(url, anonKey, userJwt) {
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${userJwt}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });
  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: resp.ok, status: resp.status, data: json };
}

async function verifyCaller(cfg, userJwt) {
  if (!userJwt) {
    return { errorStatus: 401, error: 'Token login Supabase wajib dikirim.' };
  }

  const userRes = await supabaseGetJson(
    `${cfg.supabaseUrl}/auth/v1/user`,
    cfg.supabaseAnonKey,
    userJwt,
  );
  if (!userRes.ok || !userRes.data?.id) {
    return { errorStatus: 401, error: 'Sesi login Supabase tidak valid atau kedaluwarsa.' };
  }

  const userId = String(userRes.data.id);
  const profileRes = await supabaseGetJson(
    `${cfg.supabaseUrl}/rest/v1/profiles?select=role,display_name&id=eq.${encodeURIComponent(userId)}&limit=1`,
    cfg.supabaseAnonKey,
    userJwt,
  );
  const profileRow =
    profileRes.ok && Array.isArray(profileRes.data) ? profileRes.data[0] : null;
  const isAdmin = profileRow?.role === 'admin';

  return { userId, isAdmin };
}

const VALID_SESSION_TYPES = new Set(['tadarus', 'tahsin', 'setoran', 'kajian']);

function normalizeSessionType(raw) {
  const val = String(raw || '').trim().toLowerCase();
  return VALID_SESSION_TYPES.has(val) ? val : 'tadarus';
}

async function fetchNgajiSessionRow(cfg, userJwt, roomCode) {
  // Coba ambil dengan ngaji_session_type + ngaji_ustadz_ticket_code (migrasi 008),
  // fallback otomatis ke kolom 007 jika migrasi 008 belum dijalankan.
  let res = await supabaseGetJson(
    `${cfg.supabaseUrl}/rest/v1/sessions?select=id,room_code,game_id,status,ngaji_session_type,ngaji_current_ticket_code,ngaji_ustadz_ticket_code&game_id=eq.ngaji&room_code=eq.${encodeURIComponent(roomCode)}&limit=1`,
    cfg.supabaseAnonKey,
    userJwt,
  );
  if (!res.ok) {
    res = await supabaseGetJson(
      `${cfg.supabaseUrl}/rest/v1/sessions?select=id,room_code,game_id,status,ngaji_session_type,ngaji_current_ticket_code&game_id=eq.ngaji&room_code=eq.${encodeURIComponent(roomCode)}&limit=1`,
      cfg.supabaseAnonKey,
      userJwt,
    );
  }
  return res;
}

async function callLiveKitTwirp(cfg, roomName, method, body) {
  const token = createRoomAdminToken({
    apiKey: cfg.apiKey,
    apiSecret: cfg.apiSecret,
    roomName,
  });
  const resp = await fetch(
    `${cfg.internalUrl}/twirp/livekit.RoomService/${method}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    },
  );
  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: resp.ok, status: resp.status, data: json, raw: text };
}

export async function handleNgajiTokenRequest(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Gunakan metode POST.' });
    return;
  }
  const cfg = getConfig();
  if (!isLiveKitNgajiConfigured()) {
    sendJson(res, 503, { error: 'LiveKit audio belum dikonfigurasi di server.' });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.status || 400, { error: err.message });
    return;
  }

  const roomCode = String(body?.roomCode || '').trim().toUpperCase();
  if (!ROOM_CODE_RE.test(roomCode)) {
    sendJson(res, 400, { error: 'Kode room tidak valid.' });
    return;
  }

  const userJwt = extractBearerToken(req);
  let caller;
  try {
    caller = await verifyCaller(cfg, userJwt);
  } catch (err) {
    console.error('[NGAJI_TOKEN_AUTH]', err);
    sendJson(res, 502, { error: 'Gagal menghubungi autentikasi Supabase.' });
    return;
  }
  if (caller.error) {
    sendJson(res, caller.errorStatus, { error: caller.error });
    return;
  }

  let sessionRes;
  try {
    sessionRes = await fetchNgajiSessionRow(cfg, userJwt, roomCode);
  } catch (err) {
    console.error('[NGAJI_TOKEN_SESSION]', err);
    sendJson(res, 502, { error: 'Gagal memuat sesi mengaji dari Supabase.' });
    return;
  }
  if (!sessionRes.ok || !Array.isArray(sessionRes.data) || !sessionRes.data[0]) {
    sendJson(res, 404, { error: `Sesi mengaji ${roomCode} tidak ditemukan.` });
    return;
  }
  const sessionRow = sessionRes.data[0];
  const roomName = `ngaji-${roomCode}`;
  const sessionType = normalizeSessionType(sessionRow.ngaji_session_type);
  const isKajian = sessionType === 'kajian';
  const activeTicketCode = sessionRow.ngaji_current_ticket_code || null;
  const ustadzTicketCode = sessionRow.ngaji_ustadz_ticket_code || null;

  if (sessionRow.status === 'finished') {
    sendJson(res, 403, { error: 'Sesi mengaji sudah selesai. Tunggu sesi selanjutnya.' });
    return;
  }

  if (caller.isAdmin) {
    const identity = `ustadz:${caller.userId}`;
    const token = createParticipantToken({
      apiKey: cfg.apiKey,
      apiSecret: cfg.apiSecret,
      roomName,
      identity,
      name: 'Ustadz',
      canPublish: true,
      metadata: JSON.stringify({ role: 'ustadz' }),
    });
    sendJson(res, 200, {
      url: cfg.publicUrl,
      token,
      roomName,
      identity,
      role: 'ustadz',
      canPublish: true,
      activeTicketCode,
      ustadzTicketCode,
      sessionType,
    });
    return;
  }

  let ticketRes;
  try {
    ticketRes = await supabaseGetJson(
      `${cfg.supabaseUrl}/rest/v1/tickets?select=ticket_code,status,participant_gender,session_id&session_id=eq.${encodeURIComponent(sessionRow.id)}&user_id=eq.${encodeURIComponent(caller.userId)}&status=eq.approved&limit=1`,
      cfg.supabaseAnonKey,
      userJwt,
    );
  } catch (err) {
    console.error('[NGAJI_TOKEN_TICKET]', err);
    sendJson(res, 502, { error: 'Gagal memeriksa tiket jamaah.' });
    return;
  }

  const ticket =
    ticketRes.ok && Array.isArray(ticketRes.data) ? ticketRes.data[0] : null;
  if (!ticket) {
    sendJson(res, 403, { error: 'Tiket jamaah belum disetujui (ACC) oleh Admin.' });
    return;
  }

  const isDesignatedUstadz = Boolean(
    ustadzTicketCode && ustadzTicketCode === ticket.ticket_code,
  );
  const canPublish =
    isDesignatedUstadz ||
    (!isKajian &&
      Boolean(activeTicketCode && activeTicketCode === ticket.ticket_code));
  const genderLabel = ticket.participant_gender === 'P' ? 'Akhwat' : 'Ikhwan';
  const identity = `jamaah:${ticket.ticket_code}`;
  const token = createParticipantToken({
    apiKey: cfg.apiKey,
    apiSecret: cfg.apiSecret,
    roomName,
    identity,
    // Privasi: tidak pernah kirim nama asli jamaah ke LiveKit
    name: isDesignatedUstadz ? 'Ustadz' : genderLabel,
    canPublish,
    metadata: JSON.stringify({
      role: isDesignatedUstadz ? 'ustadz' : 'jamaah',
      gender: ticket.participant_gender === 'P' ? 'P' : 'L',
    }),
  });

  sendJson(res, 200, {
    url: cfg.publicUrl,
    token,
    roomName,
    identity,
    role: isDesignatedUstadz ? 'ustadz' : 'jamaah',
    canPublish,
    activeTicketCode,
    ustadzTicketCode,
    sessionType,
  });
}

export async function handleNgajiSyncTurnRequest(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Gunakan metode POST.' });
    return;
  }
  const cfg = getConfig();
  if (!isLiveKitNgajiConfigured()) {
    sendJson(res, 503, { error: 'LiveKit audio belum dikonfigurasi di server.' });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.status || 400, { error: err.message });
    return;
  }

  const roomCode = String(body?.roomCode || '').trim().toUpperCase();
  if (!ROOM_CODE_RE.test(roomCode)) {
    sendJson(res, 400, { error: 'Kode room tidak valid.' });
    return;
  }

  const hasActiveOverride =
    body && Object.prototype.hasOwnProperty.call(body, 'activeTicketCode');
  const rawTicket =
    body?.activeTicketCode === null || body?.activeTicketCode === undefined
      ? ''
      : String(body.activeTicketCode).trim();
  if (rawTicket && !TICKET_CODE_RE.test(rawTicket)) {
    sendJson(res, 400, { error: 'Kode tiket aktif tidak valid.' });
    return;
  }

  const hasUstadzOverride =
    body && Object.prototype.hasOwnProperty.call(body, 'ustadzTicketCode');
  const rawUstadz =
    body?.ustadzTicketCode === null || body?.ustadzTicketCode === undefined
      ? ''
      : String(body.ustadzTicketCode).trim();
  if (rawUstadz && !TICKET_CODE_RE.test(rawUstadz)) {
    sendJson(res, 400, { error: 'Kode tiket Ustadz tidak valid.' });
    return;
  }

  const hasSessionTypeOverride =
    body && Object.prototype.hasOwnProperty.call(body, 'sessionType');
  const rawSessionType = String(body?.sessionType || '').trim().toLowerCase();
  if (hasSessionTypeOverride && rawSessionType && !VALID_SESSION_TYPES.has(rawSessionType)) {
    sendJson(res, 400, { error: 'Jenis sesi tidak valid.' });
    return;
  }

  const userJwt = extractBearerToken(req);
  let caller;
  try {
    caller = await verifyCaller(cfg, userJwt);
  } catch (err) {
    console.error('[NGAJI_SYNC_AUTH]', err);
    sendJson(res, 502, { error: 'Gagal menghubungi autentikasi Supabase.' });
    return;
  }
  if (caller.error) {
    sendJson(res, caller.errorStatus, { error: caller.error });
    return;
  }

  let sessionRes;
  try {
    sessionRes = await fetchNgajiSessionRow(cfg, userJwt, roomCode);
  } catch (err) {
    console.error('[NGAJI_SYNC_SESSION]', err);
    sendJson(res, 502, { error: 'Gagal memuat sesi mengaji dari Supabase.' });
    return;
  }
  if (!sessionRes.ok || !Array.isArray(sessionRes.data) || !sessionRes.data[0]) {
    sendJson(res, 404, { error: `Sesi mengaji ${roomCode} tidak ditemukan.` });
    return;
  }
  const sessionRow = sessionRes.data[0];

  if (!caller.isAdmin) {
    const dbUstadzCode = sessionRow.ngaji_ustadz_ticket_code || null;
    if (!dbUstadzCode) {
      sendJson(res, 403, { error: 'Hanya Admin atau Ustadz yang ditunjuk yang dapat mengatur mic.' });
      return;
    }
    const ticketRes = await supabaseGetJson(
      `${cfg.supabaseUrl}/rest/v1/tickets?select=ticket_code,status&session_id=eq.${encodeURIComponent(sessionRow.id)}&user_id=eq.${encodeURIComponent(caller.userId)}&ticket_code=eq.${encodeURIComponent(dbUstadzCode)}&status=eq.approved&limit=1`,
      cfg.supabaseAnonKey,
      userJwt,
    );
    const okTicket =
      ticketRes.ok && Array.isArray(ticketRes.data) && ticketRes.data[0];
    if (!okTicket) {
      sendJson(res, 403, { error: 'Hanya Admin atau Ustadz yang ditunjuk yang dapat mengatur mic.' });
      return;
    }
  }

  const effectiveActive = hasActiveOverride
    ? rawTicket || null
    : sessionRow.ngaji_current_ticket_code || null;
  const effectiveUstadz =
    caller.isAdmin && hasUstadzOverride
      ? rawUstadz || null
      : sessionRow.ngaji_ustadz_ticket_code || null;
  const effectiveSessionType =
    caller.isAdmin && hasSessionTypeOverride && VALID_SESSION_TYPES.has(rawSessionType)
      ? rawSessionType
      : normalizeSessionType(sessionRow.ngaji_session_type);
  const isKajian = effectiveSessionType === 'kajian';
  const isFinished = sessionRow.status === 'finished';

  const roomName = `ngaji-${roomCode}`;
  let listRes;
  try {
    listRes = await callLiveKitTwirp(cfg, roomName, 'ListParticipants', {
      room: roomName,
    });
  } catch (err) {
    console.error('[NGAJI_SYNC_LIST]', err);
    sendJson(res, 502, { error: 'Gagal menghubungi server LiveKit.' });
    return;
  }

  if (!listRes.ok) {
    const isNotFound =
      listRes.status === 404 ||
      String(listRes.data?.code || '').toLowerCase() === 'not_found' ||
      String(listRes.raw || '').toLowerCase().includes('not found');
    if (isNotFound) {
      sendJson(res, 200, {
        ok: true,
        roomName,
        activeTicketCode: effectiveActive,
        ustadzTicketCode: effectiveUstadz,
        sessionType: effectiveSessionType,
        updated: 0,
      });
      return;
    }
    sendJson(res, 502, {
      error: `LiveKit ListParticipants gagal (${listRes.status}).`,
    });
    return;
  }

  const participants = Array.isArray(listRes.data?.participants)
    ? listRes.data.participants
    : [];
  let updated = 0;

  for (const p of participants) {
    const identity = String(p?.identity || '');
    if (!identity.startsWith('jamaah:')) continue;
    const ticketCode = identity.slice('jamaah:'.length);
    const shouldPublish = isFinished
      ? false
      : Boolean(
          (effectiveUstadz && ticketCode === effectiveUstadz) ||
            (!isKajian && effectiveActive && ticketCode === effectiveActive),
        );
    const currentCanPublish = Boolean(
      p?.permission?.canPublish ?? p?.permission?.can_publish,
    );
    if (currentCanPublish === shouldPublish) continue;

    const permission = shouldPublish
      ? {
          can_subscribe: true,
          can_publish: true,
          can_publish_data: false,
          can_publish_sources: ['MICROPHONE'],
        }
      : {
          can_subscribe: true,
          can_publish: false,
          can_publish_data: false,
        };

    const upd = await callLiveKitTwirp(cfg, roomName, 'UpdateParticipant', {
      room: roomName,
      identity,
      permission,
    });
    if (upd.ok) {
      updated += 1;
    } else {
      console.error(
        `[NGAJI_SYNC_UPD] ${identity} status=${upd.status} raw=${upd.raw}`,
      );
    }
  }

  sendJson(res, 200, {
    ok: true,
    roomName,
    activeTicketCode: effectiveActive,
    ustadzTicketCode: effectiveUstadz,
    sessionType: effectiveSessionType,
    updated,
  });
}