import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  HEARTBEAT_INTERVAL_MS,
  TICK_MS,
  clientMessageSchema,
  type ServerMessage,
} from '@blade-arena/shared';
import { RoomManager } from './roomManager.js';

interface ClientSession {
  id: string;
  ws: WebSocket;
  isAlive: boolean;
}

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';

const clients = new Map<string, ClientSession>();

function send(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

const roomManager = new RoomManager((room, snapshot) => {
  const payload = JSON.stringify({ type: 'snapshot', snapshot } satisfies ServerMessage);
  for (const playerId of room.humanPlayerIds) {
    const session = clients.get(playerId);
    if (session && session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(payload);
    }
  }
});

let isShuttingDown = false;

const server = http.createServer((req, res) => {
  const url = req.url?.split('?')[0] ?? '/';
  if (url === '/api/healthz' || url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', uptimeSec: Math.round(process.uptime()) }));
    return;
  }
  if (url === '/api/readyz' || url === '/readyz') {
    const status = isShuttingDown ? 503 : 200;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: isShuttingDown ? 'shutting_down' : 'ready' }));
    return;
  }
  if (url === '/api/stats') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        connectedClients: clients.size,
        activeRooms: roomManager.activeRoomCount,
        queuedPlayers: roomManager.queuedPlayerCount,
      }),
    );
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

wss.on('connection', (ws) => {
  const id = crypto.randomUUID();
  const session: ClientSession = { id, ws, isAlive: true };
  clients.set(id, session);

  send(ws, { type: 'connected', playerId: id, serverTimeMs: Date.now() });

  ws.on('pong', () => {
    session.isAlive = true;
  });

  ws.on('message', (raw) => {
    session.isAlive = true;
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw.toString());
    } catch {
      send(ws, { type: 'error', code: 'INVALID_JSON', message: 'Message must be valid JSON.' });
      return;
    }

    const result = clientMessageSchema.safeParse(parsedJson);
    if (!result.success) {
      send(ws, { type: 'error', code: 'INVALID_PAYLOAD', message: 'Invalid message payload.' });
      return;
    }

    const msg = result.data;
    switch (msg.type) {
      case 'ping':
        send(ws, { type: 'pong', clientTimeMs: msg.clientTimeMs, serverTimeMs: Date.now() });
        break;
      case 'create_room': {
        const { room, slot } = roomManager.createPrivateRoom(id, msg.name);
        send(ws, { type: 'room_joined', roomCode: room.code, mode: room.mode, playerId: id, slot });
        send(ws, { type: 'snapshot', snapshot: room.getSnapshot() });
        break;
      }
      case 'join_room': {
        const joined = roomManager.joinPrivateRoom(id, msg.name, msg.roomCode);
        if ('error' in joined) {
          send(ws, { type: 'error', code: joined.code, message: joined.error });
          break;
        }
        send(ws, {
          type: 'room_joined',
          roomCode: joined.room.code,
          mode: joined.room.mode,
          playerId: id,
          slot: joined.slot,
        });
        break;
      }
      case 'start_bot': {
        const { room, slot } = roomManager.startBotMatch(id, msg.name);
        send(ws, { type: 'room_joined', roomCode: room.code, mode: room.mode, playerId: id, slot });
        break;
      }
      case 'join_quick': {
        const quick = roomManager.enqueueQuickMatch(id, msg.name);
        if (!quick.matched) {
          send(ws, { type: 'queued', position: quick.position });
          break;
        }
        for (const p of quick.players) {
          const target = clients.get(p.id);
          if (target) {
            send(target.ws, {
              type: 'room_joined',
              roomCode: quick.room.code,
              mode: quick.room.mode,
              playerId: p.id,
              slot: p.slot,
            });
          }
        }
        break;
      }
      case 'input': {
        const room = roomManager.getRoomByPlayer(id);
        room?.setInput(id, msg.input);
        break;
      }
      case 'rematch': {
        const room = roomManager.getRoomByPlayer(id);
        room?.requestRematch(id);
        break;
      }
      case 'leave_room': {
        const left = roomManager.leaveCurrent(id);
        send(ws, { type: 'left_room' });
        if (left.roomCode) {
          for (const otherId of left.remainingHumans) {
            const other = clients.get(otherId);
            if (other) send(other.ws, { type: 'opponent_left', roomCode: left.roomCode });
          }
        }
        break;
      }
      default: {
        const _exhaustive: never = msg;
        throw new Error(`Unhandled client message: ${String(_exhaustive)}`);
      }
    }
  });

  ws.on('close', () => {
    clients.delete(id);
    const left = roomManager.leaveCurrent(id);
    if (left.roomCode) {
      for (const otherId of left.remainingHumans) {
        const other = clients.get(otherId);
        if (other) send(other.ws, { type: 'opponent_left', roomCode: left.roomCode });
      }
    }
  });

  ws.on('error', () => {
    ws.terminate();
  });
});

// 30Hz authoritative simulation tick
let lastTickMs = Date.now();
const simTimer = setInterval(() => {
  const now = Date.now();
  const dt = Math.min(100, now - lastTickMs);
  lastTickMs = now;
  roomManager.tickAll(dt, now);
}, TICK_MS);

// 15s WebSocket ping heartbeat keeps connections alive past HAProxy 60s TCP idle timeout
const heartbeatTimer = setInterval(() => {
  for (const session of clients.values()) {
    if (!session.isAlive) {
      session.ws.terminate();
      clients.delete(session.id);
      continue;
    }
    session.isAlive = false;
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.ping();
    }
  }
}, HEARTBEAT_INTERVAL_MS);

function shutdown(signal: string): void {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[game-server] received ${signal}, shutting down...`);
  clearInterval(simTimer);
  clearInterval(heartbeatTimer);
  wss.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.listen(PORT, HOST, () => {
  console.log(`[game-server] listening on http://${HOST}:${PORT} (ws path: /ws, tick: ${TICK_MS.toFixed(1)}ms, heartbeat: ${HEARTBEAT_INTERVAL_MS}ms)`);
});
