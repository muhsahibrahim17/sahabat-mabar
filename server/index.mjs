import http from 'node:http';
import { WebSocketServer } from 'ws';
import { createRoomManager } from './roomManager.mjs';
import { listSupportedModes } from './modes/registry.mjs';
import {
  handleNgajiSyncTurnRequest,
  handleNgajiTokenRequest,
  isLiveKitNgajiConfigured,
} from './livekitNgaji.mjs';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_ROOMS = Number(process.env.MAX_ROOMS || 50);
const SNAPSHOT_EVERY_TICKS = Number(process.env.SNAPSHOT_EVERY_TICKS || 3);

const allowedOriginsRaw = (process.env.ALLOWED_ORIGINS || '').trim();
const allowedOrigins =
  allowedOriginsRaw && allowedOriginsRaw !== '*'
    ? new Set(
        allowedOriginsRaw
          .split(',')
          .map((s) => s.trim().replace(/\/+$/, ''))
          .filter(Boolean),
      )
    : null;

function isOriginAllowed(origin) {
  if (!allowedOrigins) return true;
  if (!origin) return true; // Izinkan healthcheck / non-browser client
  return allowedOrigins.has(String(origin).trim().replace(/\/+$/, ''));
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!allowedOrigins) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

const manager = createRoomManager({
  maxRooms: MAX_ROOMS,
  snapshotEveryTicks: SNAPSHOT_EVERY_TICKS,
});

const server = http.createServer((req, res) => {
  applyCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  res.setHeader('Content-Type', 'application/json');

  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  if (req.method === 'POST' && !isOriginAllowed(req.headers.origin)) {
    res.writeHead(403);
    res.end(JSON.stringify({ error: 'Origin not allowed' }));
    return;
  }
  if (pathname === '/health') {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        ...manager.getHealth(),
        modes: listSupportedModes(),
        livekitConfigured: isLiveKitNgajiConfigured(),
      }),
    );
    return;
  }
  if (pathname === '/rooms') {
    res.writeHead(200);
    res.end(JSON.stringify({ rooms: manager.getRoomsSummary() }));
    return;
  }
  if (pathname === '/api/ngaji/token') {
    void handleNgajiTokenRequest(req, res).catch((err) => {
      console.error('[NGAJI_TOKEN_ERR]', err);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end(JSON.stringify({ error: 'Kesalahan internal server.' }));
      }
    });
    return;
  }
  if (pathname === '/api/ngaji/sync-turn') {
    void handleNgajiSyncTurnRequest(req, res).catch((err) => {
      console.error('[NGAJI_SYNC_ERR]', err);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end(JSON.stringify({ error: 'Kesalahan internal server.' }));
      }
    });
    return;
  }
  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({
  server,
  perMessageDeflate: false,
  maxPayload: 16 * 1024,
  verifyClient: ({ req }, done) => {
    if (!isOriginAllowed(req.headers.origin)) {
      done(false, 403, 'Origin not allowed');
      return;
    }
    done(true);
  },
});

wss.on('connection', (ws, req) => {
  req.socket?.setNoDelay?.(true);
  manager.attachConnection(ws);
});

const simInterval = setInterval(() => manager.tickAllRooms(), 16);
const hbInterval = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);

server.listen(PORT, HOST, () => {
  const originInfo = allowedOrigins ? `${allowedOrigins.size} origin` : 'all (dev/LAN)';
  console.log(
    `[READY] Sahabat Mabar WS Server ws://${HOST}:${PORT} | modes=${listSupportedModes().join(',')} | origins=${originInfo} | snapEvery=${SNAPSHOT_EVERY_TICKS}t`,
  );
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[SHUTDOWN] menerima ${signal}, menutup koneksi...`);
  clearInterval(simInterval);
  clearInterval(hbInterval);
  for (const ws of wss.clients) {
    try {
      ws.close(1001, 'Server restarting');
    } catch {
      // abaikan error penutupan
    }
  }
  wss.close(() => server.close(() => process.exit(0)));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => console.error('[UNHANDLED]', err));