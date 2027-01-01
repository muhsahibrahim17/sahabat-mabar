import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { WebSocket } from 'ws';
import { createModeAdapter } from './modes/registry.mjs';

export function createRoomManager(config = {}) {
  const maxRooms = Number(config.maxRooms || 50);
  const emptyTtlMs = Number(config.emptyTtlMs || 60000);
  const snapshotEveryTicks = Number(config.snapshotEveryTicks || 3);
  const maxInputPerSec = Number(config.maxInputPerSec || 60);
  const maxPingPerSec = Number(config.maxPingPerSec || 10);
  const maxMsgPerSec = Number(config.maxMsgPerSec || 120);

  const rooms = new Map();

  function broadcast(room, obj) {
    const raw = JSON.stringify(obj);
    for (const c of room.clients.values()) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(raw);
      }
    }
  }

  function allowPacket(client, kind, nowMs) {
    if (nowMs - client.rlWinStart >= 1000) {
      client.rlWinStart = nowMs;
      client.rlTotal = 0;
      client.rlInput = 0;
      client.rlPing = 0;
    }
    client.rlTotal += 1;
    if (client.rlTotal > maxMsgPerSec) {
      client.rlDrops += 1;
      return false;
    }
    if (kind === 'input') {
      client.rlInput += 1;
      if (client.rlInput > maxInputPerSec) {
        client.rlDrops += 1;
        return false;
      }
    } else if (kind === 'ping') {
      client.rlPing += 1;
      if (client.rlPing > maxPingPerSec) {
        client.rlDrops += 1;
        return false;
      }
    }
    return true;
  }

  function getOrCreateRoom(roomCode, joinMsg) {
    let room = rooms.get(roomCode);
    if (room) return { room, error: null };
    if (rooms.size >= maxRooms) {
      return { room: null, error: 'SERVER_FULL' };
    }

    const mode = createModeAdapter(joinMsg, { snapshotEveryTicks });
    room = {
      code: roomCode,
      mode,
      clients: new Map(), // clientId -> client record
      isLive: Boolean(joinMsg.isLive),
      accum: 0,
      lastTickMs: performance.now(),
      emptySinceMs: null,
    };
    rooms.set(roomCode, room);
    console.log(`[ROOM] dibuat: ${roomCode} (${mode.modeId}/${mode.surfaceTheme}, ${mode.totalSlots} slot termasuk GK Auto AI)`);
    return { room, error: null };
  }

  function attachConnection(ws) {
    const client = {
      id: crypto.randomUUID().slice(0, 8),
      ws,
      room: null,
      playerIndex: null,
      ticketCode: null,
      rlWinStart: performance.now(),
      rlTotal: 0,
      rlInput: 0,
      rlPing: 0,
      rlDrops: 0,
    };

    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    ws.on('message', (data) => {
      const nowMs = performance.now();
      let msg;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const type = String(msg.type || '');
      if (!allowPacket(client, type, nowMs)) return;

      if (type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', t: Number(msg.t) || 0 }));
        }
        return;
      }

      if (type === 'join' && !client.room) {
        const roomCode =
          String(msg.roomCode || 'SM1')
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '')
            .slice(0, 24) || 'SM1';
        const ticketCode = msg.ticketCode ? String(msg.ticketCode).slice(0, 48) : null;
        const { room, error } = getOrCreateRoom(roomCode, msg);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', reason: error || 'SERVER_FULL' }));
          ws.close();
          return;
        }

        const occupied = new Set();
        for (const c of room.clients.values()) occupied.add(c.playerIndex);
        const assigned = room.mode.assignSlot(occupied, ticketCode, msg.preferredTeam, msg.playerName);
        if (!assigned) {
          ws.send(JSON.stringify({ type: 'error', reason: 'ROOM_FULL' }));
          ws.close();
          return;
        }

        if (msg.isLive === true) room.isLive = true;

        client.room = room;
        client.playerIndex = assigned.playerIndex;
        client.ticketCode = ticketCode;
        room.clients.set(client.id, client);

        ws.send(JSON.stringify({
          type: 'welcome',
          clientId: client.id,
          roomCode,
          mode: room.mode.modeId,
          assignedPlayerIndex: assigned.playerIndex,
          assignedTeam: assigned.team,
          assignedSlot: assigned.slotIndex,
          jerseyNumber: assigned.jerseyNumber,
          playersOnline: room.clients.size,
          isLive: room.isLive,
          playersMeta: room.mode.buildPlayersMeta(),
          scorers: room.mode.getScorers(),
          snapshot: room.mode.buildWelcomeSnapshot(),
        }));

        broadcast(room, {
          type: 'roster',
          playersMeta: room.mode.buildPlayersMeta(),
          online: room.clients.size,
        });
        console.log(`[JOIN] ${roomCode} client=${client.id} -> Tim ${assigned.team} slot=${assigned.slotIndex} #${assigned.jerseyNumber} (online=${room.clients.size})`);
        return;
      }

      if (!client.room || client.playerIndex === null) return;

      if (type === 'input') {
        client.room.mode.handleInput(client.playerIndex, msg.input);
      } else if (type === 'set_live' && msg.isLive === true) {
        client.room.isLive = true;
      }
    });

    ws.on('close', () => {
      const room = client.room;
      if (room && client.playerIndex !== null) {
        room.clients.delete(client.id);
        room.mode.onDisconnect(client.playerIndex);
        broadcast(room, {
          type: 'roster',
          playersMeta: room.mode.buildPlayersMeta(),
          online: room.clients.size,
        });
        console.log(`[LEAVE] ${room.code} client=${client.id} -> slot ${client.playerIndex} kembali ke Bot AI (online=${room.clients.size})`);
      }
    });
  }

  function tickAllRooms() {
    const now = performance.now();
    for (const [code, room] of rooms.entries()) {
      const dt = Math.min(0.1, Math.max(0, (now - room.lastTickMs) / 1000));
      room.lastTickMs = now;

      if (room.clients.size === 0) {
        if (room.emptySinceMs === null) room.emptySinceMs = now;
        else if (now - room.emptySinceMs > emptyTtlMs) {
          rooms.delete(code);
          console.log(`[ROOM] dihapus (kosong > ${Math.round(emptyTtlMs / 1000)}s): ${code}`);
        }
        continue;
      }
      room.emptySinceMs = null;

      room.accum += dt;
      const stepSec = room.mode.stepSec;
      let shouldSnap = false;
      let snapJustEnded = false;
      while (room.accum >= stepSec) {
        room.accum -= stepSec;
        if (room.mode.isEnded()) {
          room.accum = 0;
          break;
        }
        const out = room.mode.step(room.isLive);
        if (out.events) broadcast(room, out.events);
        if (out.shouldSnapshot) {
          shouldSnap = true;
          if (out.justEnded) snapJustEnded = true;
        }
      }
      if (shouldSnap) {
        broadcast(room, room.mode.buildSnapshotPacket(room.clients.size, room.isLive, snapJustEnded));
      }
    }
  }

  function getHealth() {
    let totalClients = 0;
    let totalRateDrops = 0;
    for (const r of rooms.values()) {
      totalClients += r.clients.size;
      for (const c of r.clients.values()) totalRateDrops += c.rlDrops;
    }
    return {
      ok: true,
      rooms: rooms.size,
      totalClients,
      rateDrops: totalRateDrops,
      uptimeSec: Math.round(process.uptime()),
    };
  }

  function getRoomsSummary() {
    const list = [];
    for (const r of rooms.values()) {
      list.push({
        code: r.code,
        online: r.clients.size,
        isLive: r.isLive,
        ...r.mode.getSummary(),
      });
    }
    return list;
  }

  return {
    attachConnection,
    tickAllRooms,
    getHealth,
    getRoomsSummary,
  };
}