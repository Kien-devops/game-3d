import crypto from 'node:crypto';
import { ROOM_CODE_LENGTH, type GameMode, type RoomSnapshot } from '@blade-arena/shared';
import { DuelRoom } from './room.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private readonly rooms = new Map<string, DuelRoom>();
  private readonly playerRoom = new Map<string, string>();
  private quickQueue: { playerId: string; name: string }[] = [];
  private readonly onSnapshot: (room: DuelRoom, snapshot: RoomSnapshot) => void;

  constructor(onSnapshot: (room: DuelRoom, snapshot: RoomSnapshot) => void) {
    this.onSnapshot = onSnapshot;
  }

  get activeRoomCount(): number {
    return this.rooms.size;
  }

  get queuedPlayerCount(): number {
    return this.quickQueue.length;
  }

  getRoomByPlayer(playerId: string): DuelRoom | undefined {
    const code = this.playerRoom.get(playerId);
    return code ? this.rooms.get(code) : undefined;
  }

  getRoom(code: string): DuelRoom | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  private generateCode(): string {
    let attempt = '';
    do {
      attempt = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        const idx = crypto.randomInt(0, CODE_CHARS.length);
        attempt += CODE_CHARS[idx];
      }
    } while (this.rooms.has(attempt));
    return attempt;
  }

  createPrivateRoom(playerId: string, name: string): { room: DuelRoom; slot: 0 | 1 } {
    this.leaveCurrent(playerId);
    const code = this.generateCode();
    const room = new DuelRoom(code, 'private', this.onSnapshot);
    const slot = room.addPlayer(playerId, name, false) ?? 0;
    this.rooms.set(code, room);
    this.playerRoom.set(playerId, code);
    return { room, slot };
  }

  joinPrivateRoom(
    playerId: string,
    name: string,
    roomCode: string,
  ): { room: DuelRoom; slot: 0 | 1 } | { error: string; code: string } {
    const normalized = roomCode.toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) {
      return { code: 'ROOM_NOT_FOUND', error: `Room ${normalized} does not exist.` };
    }
    if (room.mode !== 'private' || room.playerCount >= 2) {
      return { code: 'ROOM_FULL', error: `Room ${normalized} is already full.` };
    }
    this.leaveCurrent(playerId);
    const slot = room.addPlayer(playerId, name, false);
    if (slot === null) {
      return { code: 'ROOM_FULL', error: `Room ${normalized} is already full.` };
    }
    this.playerRoom.set(playerId, normalized);
    return { room, slot };
  }

  startBotMatch(playerId: string, name: string): { room: DuelRoom; slot: 0 | 1 } {
    this.leaveCurrent(playerId);
    const code = this.generateCode();
    const room = new DuelRoom(code, 'bot', this.onSnapshot);
    const slot = room.addPlayer(playerId, name, false) ?? 0;
    room.addPlayer(`bot_${code}`, 'Iron Warden (Bot)', true);
    this.rooms.set(code, room);
    this.playerRoom.set(playerId, code);
    return { room, slot };
  }

  enqueueQuickMatch(
    playerId: string,
    name: string,
  ): { matched: true; room: DuelRoom; players: { id: string; slot: 0 | 1 }[] } | { matched: false; position: number } {
    this.leaveCurrent(playerId);
    const opponent = this.quickQueue.shift();
    if (!opponent) {
      this.quickQueue.push({ playerId, name });
      return { matched: false, position: this.quickQueue.length };
    }

    const code = this.generateCode();
    const room = new DuelRoom(code, 'quick', this.onSnapshot);
    const slotA = room.addPlayer(opponent.playerId, opponent.name, false) ?? 0;
    const slotB = room.addPlayer(playerId, name, false) ?? 1;
    this.rooms.set(code, room);
    this.playerRoom.set(opponent.playerId, code);
    this.playerRoom.set(playerId, code);

    return {
      matched: true,
      room,
      players: [
        { id: opponent.playerId, slot: slotA },
        { id: playerId, slot: slotB },
      ],
    };
  }

  leaveCurrent(playerId: string): { roomCode?: string; remainingHumans: string[]; mode?: GameMode } {
    this.quickQueue = this.quickQueue.filter((entry) => entry.playerId !== playerId);

    const code = this.playerRoom.get(playerId);
    if (!code) {
      return { remainingHumans: [] };
    }
    this.playerRoom.delete(playerId);

    const room = this.rooms.get(code);
    if (!room) {
      return { remainingHumans: [] };
    }
    const mode = room.mode;
    room.removePlayer(playerId);
    const remainingHumans = room.humanPlayerIds;

    if (remainingHumans.length === 0) {
      this.rooms.delete(code);
    }

    return { roomCode: code, remainingHumans, mode };
  }

  tickAll(dtMs: number, nowMs = Date.now()): void {
    for (const room of this.rooms.values()) {
      room.step(dtMs, nowMs);
    }
  }
}
