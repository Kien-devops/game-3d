import { z } from 'zod';
import { ROOM_CODE_LENGTH } from './constants.js';

const nameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(18, 'Name must be at most 18 characters')
  .transform((val) => val.replace(/[^\p{L}\p{N}\s_-]/gu, '').trim() || 'Duelist');

const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_CODE_LENGTH, `Room code must be ${ROOM_CODE_LENGTH} characters`)
  .regex(/^[A-Z0-9]+$/, 'Room code must be alphanumeric');

export const playerInputSchema = z.object({
  moveX: z.number().finite().min(-1).max(1),
  moveZ: z.number().finite().min(-1).max(1),
  aimAngle: z.number().finite().min(-Math.PI * 4).max(Math.PI * 4),
  attack: z.boolean(),
  guard: z.boolean(),
  dash: z.boolean(),
  seq: z.number().int().nonnegative().max(1_000_000_000),
});

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join_quick'), name: nameSchema }),
  z.object({ type: z.literal('create_room'), name: nameSchema }),
  z.object({ type: z.literal('join_room'), name: nameSchema, roomCode: roomCodeSchema }),
  z.object({ type: z.literal('start_bot'), name: nameSchema }),
  z.object({ type: z.literal('input'), input: playerInputSchema }),
  z.object({ type: z.literal('rematch') }),
  z.object({ type: z.literal('leave_room') }),
  z.object({ type: z.literal('ping'), clientTimeMs: z.number().finite().nonnegative() }),
]);
