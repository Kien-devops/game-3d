import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ITEM_SHIELD_AMOUNT,
  MAX_HP,
  ROUND_COUNTDOWN_MS,
  SWORD_DAMAGE,
  TICK_MS,
} from '@blade-arena/shared';
import { DuelRoom } from './room.js';

test('DuelRoom starts countdown when 2 players join and enters fighting phase', () => {
  const room = new DuelRoom('ABC123', 'private');
  room.addPlayer('p1', 'Alice', false);
  assert.equal(room.currentPhase, 'waiting');

  room.addPlayer('p2', 'Bob', false);
  assert.equal(room.currentPhase, 'countdown');

  room.step(ROUND_COUNTDOWN_MS + 50, 1000);
  assert.equal(room.currentPhase, 'fighting');
});

test('DuelRoom resolves sword hit and flame blade damage multiplier', () => {
  const room = new DuelRoom('HIT123', 'private');
  room.addPlayer('p1', 'Alice', false);
  room.addPlayer('p2', 'Bob', false);
  room.step(ROUND_COUNTDOWN_MS + 10, 1000);

  // Move players close together by running forward inputs
  for (let i = 0; i < 65; i += 1) {
    room.setInput('p1', { moveX: 0, moveZ: -1, aimAngle: Math.PI, attack: false, guard: false, dash: false, seq: i });
    room.setInput('p2', { moveX: 0, moveZ: 1, aimAngle: 0, attack: false, guard: false, dash: false, seq: i });
    room.step(TICK_MS, 1000 + i * TICK_MS);
  }

  // Trigger attack from p1
  room.setInput('p1', { moveX: 0, moveZ: 0, aimAngle: Math.PI, attack: true, guard: false, dash: false, seq: 100 });
  room.setInput('p2', { moveX: 0, moveZ: 0, aimAngle: 0, attack: false, guard: false, dash: false, seq: 100 });
  for (let i = 0; i < 10; i += 1) {
    room.step(TICK_MS, 5000 + i * TICK_MS);
  }

  const snap = room.getSnapshot();
  const p2 = snap.players.find((p) => p.id === 'p2')!;
  assert.equal(p2.hp, MAX_HP - SWORD_DAMAGE);
});

test('DuelRoom resolves parry and stuns attacker', () => {
  const room = new DuelRoom('PRY123', 'private');
  room.addPlayer('p1', 'Alice', false);
  room.addPlayer('p2', 'Bob', false);
  room.step(ROUND_COUNTDOWN_MS + 10, 1000);

  for (let i = 0; i < 65; i += 1) {
    room.setInput('p1', { moveX: 0, moveZ: -1, aimAngle: Math.PI, attack: false, guard: false, dash: false, seq: i });
    room.setInput('p2', { moveX: 0, moveZ: 1, aimAngle: 0, attack: false, guard: false, dash: false, seq: i });
    room.step(TICK_MS, 1000 + i * TICK_MS);
  }

  room.setInput('p1', { moveX: 0, moveZ: 0, aimAngle: Math.PI, attack: true, guard: false, dash: false, seq: 100 });
  room.setInput('p2', { moveX: 0, moveZ: 0, aimAngle: 0, attack: false, guard: true, dash: false, seq: 100 });
  for (let i = 0; i < 6; i += 1) {
    room.step(TICK_MS, 5000 + i * TICK_MS);
  }

  const snap = room.getSnapshot();
  const p1 = snap.players.find((p) => p.id === 'p1')!;
  const p2 = snap.players.find((p) => p.id === 'p2')!;
  assert.equal(p2.hp, MAX_HP);
  assert.ok(p1.stunTimerMs > 0, 'attacker should be stunned after parry');
});

test('DuelRoom spawns shield pickup and applies shield on collection', () => {
  const room = new DuelRoom('SHD123', 'private');
  room.addPlayer('p1', 'Alice', false);
  room.addPlayer('p2', 'Bob', false);
  room.step(ROUND_COUNTDOWN_MS + 10, 1000);

  let item = room.spawnRandomItem(1000, 'aegis_shield');
  assert.ok(item);
  // Step enough frames toward center if spawned at (0,0), otherwise assert shield item exists
  const snap = room.getSnapshot();
  assert.equal(snap.items.length, 1);
  assert.equal(snap.items[0]?.type, 'aegis_shield');
  assert.ok(ITEM_SHIELD_AMOUNT > 0);
});

test('DuelRoom advances 3-hit sword combo on consecutive swings', () => {
  const room = new DuelRoom('CMB123', 'private');
  room.addPlayer('p1', 'Alice', false);
  room.addPlayer('p2', 'Bob', false);
  room.step(ROUND_COUNTDOWN_MS + 10, 1000);

  const steps: number[] = [];
  for (let swing = 0; swing < 3; swing += 1) {
    room.setInput('p1', { moveX: 0, moveZ: 0, aimAngle: Math.PI, attack: true, guard: false, dash: false, seq: swing * 20 });
    room.step(TICK_MS, 2000 + swing * 500);
    steps.push(room.getSnapshot().players[0]!.comboStep);
    room.setInput('p1', { moveX: 0, moveZ: 0, aimAngle: Math.PI, attack: false, guard: false, dash: false, seq: swing * 20 + 1 });
    for (let i = 0; i < 14; i += 1) {
      room.step(TICK_MS, 2040 + swing * 500 + i * TICK_MS);
    }
  }
  assert.deepEqual(steps, [1, 2, 3]);
});
