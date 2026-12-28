import {
  ITEM_SHIELD_AMOUNT,
  MAX_HP,
  MAX_STAMINA,
  SWORD_RANGE,
  type ItemPickup,
  type PlayerInput,
  type PlayerState,
} from '@blade-arena/shared';

export class BotController {
  private strafeDir = 1;
  private strafeTimerMs = 1500;
  private seq = 0;

  computeInput(bot: PlayerState, opponent: PlayerState, items: readonly ItemPickup[], dtMs: number): PlayerInput {
    this.strafeTimerMs -= dtMs;
    if (this.strafeTimerMs <= 0) {
      this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      this.strafeTimerMs = 1200 + Math.random() * 1400;
    }

    const dxOpp = opponent.x - bot.x;
    const dzOpp = opponent.z - bot.z;
    const distOpp = Math.hypot(dxOpp, dzOpp) || 0.001;
    const aimAngle = Math.atan2(dxOpp, dzOpp);

    // Choose a worthwhile item pickup if safe
    let targetX = opponent.x;
    let targetZ = opponent.z;
    let chasingItem = false;

    if (distOpp > 4.2 && items.length > 0) {
      let bestScore = -Infinity;
      for (const item of items) {
        const d = Math.hypot(item.x - bot.x, item.z - bot.z);
        let priority = 0;
        switch (item.type) {
          case 'heal_orb':
            priority = bot.hp < MAX_HP * 0.72 ? 12 : 1;
            break;
          case 'aegis_shield':
            priority = bot.shield < ITEM_SHIELD_AMOUNT * 0.5 ? 9 : 2;
            break;
          case 'flame_blade':
            priority = bot.buffs.flameBladeMs <= 0 ? 10 : 3;
            break;
          case 'haste_boots':
            priority = bot.buffs.hasteMs <= 0 ? 7 : 2;
            break;
          default: {
            const _exhaustive: never = item.type;
            throw new Error(`Unhandled item type: ${String(_exhaustive)}`);
          }
        }
        const score = priority - d * 0.65;
        if (score > bestScore && d < 12) {
          bestScore = score;
          targetX = item.x;
          targetZ = item.z;
          chasingItem = true;
        }
      }
    }

    const dx = targetX - bot.x;
    const dz = targetZ - bot.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    let moveX = dx / dist;
    let moveZ = dz / dist;

    // Close-range combat footwork
    if (!chasingItem && distOpp < SWORD_RANGE * 1.15) {
      const perpX = (-dzOpp / distOpp) * this.strafeDir;
      const perpZ = (dxOpp / distOpp) * this.strafeDir;
      const pushFactor = distOpp > 2.2 ? 0.55 : -0.25;
      moveX = (dxOpp / distOpp) * pushFactor + perpX * 0.85;
      moveZ = (dzOpp / distOpp) * pushFactor + perpZ * 0.85;
    }

    const norm = Math.hypot(moveX, moveZ) || 1;
    moveX = Math.max(-1, Math.min(1, moveX / norm));
    moveZ = Math.max(-1, Math.min(1, moveZ / norm));

    const opponentAttackingClose =
      opponent.attacking && opponent.attackTimerMs > 160 && distOpp < SWORD_RANGE + 1.1;

    const guard = opponentAttackingClose && Math.random() < 0.62 && bot.stamina > 12;
    const attack =
      !guard &&
      distOpp <= SWORD_RANGE * 0.96 &&
      bot.attackCooldownMs <= 0 &&
      bot.stamina >= 14 &&
      Math.random() < 0.32;

    const dash =
      !guard &&
      !attack &&
      bot.dashCooldownMs <= 0 &&
      bot.stamina >= 38 &&
      ((opponentAttackingClose && Math.random() < 0.28) ||
        (distOpp > 6.5 && distOpp < 11 && Math.random() < 0.04));

    return {
      moveX,
      moveZ,
      aimAngle,
      attack,
      guard,
      dash,
      seq: ++this.seq,
    };
  }
}
