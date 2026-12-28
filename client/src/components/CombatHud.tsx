import { useEffect, useState } from 'react';
import { ROUNDS_TO_WIN, type PlayerState, type RoomSnapshot } from '@blade-arena/shared';
import type { FloatingTextEvent, GraphicsQuality } from '../scene/ArenaEngine';

interface CombatHudProps {
  snapshot: RoomSnapshot;
  localPlayerId: string | null;
  latencyMs: number | null;
  fps?: number;
  opponentLeft: boolean;
  popups: FloatingTextEvent[];
  muted: boolean;
  lockOn: boolean;
  quality: GraphicsQuality;
  onToggleMute: () => void;
  onToggleLockOn: () => void;
  onToggleQuality: () => void;
  onRematch: () => void;
  onLeave: () => void;
}

function FighterBar({ player, isEnemy }: { player: PlayerState | undefined; isEnemy: boolean }) {
  const [trailHp, setTrailHp] = useState(player?.hp ?? 100);

  useEffect(() => {
    const target = player?.hp ?? 0;
    if (target >= trailHp) {
      setTrailHp(target);
      return;
    }
    const timer = window.setTimeout(() => setTrailHp(target), 220);
    return () => window.clearTimeout(timer);
  }, [player?.hp, trailHp]);

  if (!player) {
    return (
      <div className="fighter-hud">
        <div className="fighter-hud-row">
          <span style={{ color: 'var(--muted)' }}>Đang chờ đối thủ...</span>
        </div>
      </div>
    );
  }

  const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
  const trailPct = Math.max(hpPct, Math.min(100, (trailHp / player.maxHp) * 100));
  const shieldPct = Math.max(0, Math.min(100, (player.shield / player.maxHp) * 100));
  const stamPct = Math.max(0, Math.min(100, (player.stamina / player.maxStamina) * 100));

  return (
    <div className="fighter-hud">
      <div className="fighter-hud-row">
        <span className="fighter-name">{player.name}</span>
        <span className="fighter-hud-meta">
          {player.hp} HP{player.shield > 0 ? ` +${player.shield}` : ''}
        </span>
      </div>
      <div className="bar-track">
        <div className="bar-fill-trail" style={{ width: `${trailPct}%` }} />
        <div
          className={`bar-fill-hp ${isEnemy ? 'enemy' : ''}`}
          style={{ width: `${hpPct}%` }}
        />
        {shieldPct > 0 && <div className="bar-fill-shield" style={{ width: `${shieldPct}%` }} />}
      </div>
      <div className="bar-track thin">
        <div className="bar-fill-stamina" style={{ width: `${stamPct}%` }} />
      </div>
      <div className="buff-row">
        {player.comboStep >= 2 && (
          <span className="buff-tag combo">COMBO x{player.comboStep}</span>
        )}
        {player.buffs.flameBladeMs > 0 && (
          <span className="buff-tag flame">
            FLAME {(player.buffs.flameBladeMs / 1000).toFixed(1)}s
          </span>
        )}
        {player.buffs.hasteMs > 0 && (
          <span className="buff-tag haste">
            HASTE {(player.buffs.hasteMs / 1000).toFixed(1)}s
          </span>
        )}
        {player.dashCooldownMs > 0 && (
          <span className="buff-tag neutral">
            DASH {(player.dashCooldownMs / 1000).toFixed(1)}s
          </span>
        )}
        {player.stunTimerMs > 0 && <span className="buff-tag danger">STUNNED</span>}
      </div>
    </div>
  );
}

export function CombatHud({
  snapshot,
  localPlayerId,
  latencyMs,
  fps,
  opponentLeft,
  popups,
  muted,
  lockOn,
  quality,
  onToggleMute,
  onToggleLockOn,
  onToggleQuality,
  onRematch,
  onLeave,
}: CombatHudProps) {
  const me = snapshot.players.find((p) => p.id === localPlayerId);
  const opponent = snapshot.players.find((p) => p.id !== localPlayerId);
  const winner = snapshot.players.find((p) => p.id === snapshot.winnerId);
  const matchWinner = snapshot.players.find((p) => p.id === snapshot.matchWinnerId);

  return (
    <div className="hud-layer">
      {/* Screen-projected floating combat numbers */}
      <div className="popup-layer">
        {popups.map((p) => (
          <span
            key={p.id}
            className="floating-popup"
            style={{ left: p.x, top: p.y, color: p.color }}
          >
            {p.text}
          </span>
        ))}
      </div>

      <div className="hud-top">
        <FighterBar player={me} isEnemy={false} />
        <div className="score-box">
          <div className="score-round">Round {snapshot.round} · Bo{ROUNDS_TO_WIN * 2 - 1}</div>
          <div className="score-value">
            {me?.score ?? 0} : {opponent?.score ?? 0}
          </div>
        </div>
        <FighterBar player={opponent} isEnemy={true} />
      </div>

      {opponentLeft ? (
        <div className="hud-center-banner">
          <div className="banner-title">Đối thủ đã rời phòng</div>
          <button type="button" className="btn btn-primary" onClick={onLeave}>
            Về sảnh
          </button>
        </div>
      ) : snapshot.phase === 'countdown' ? (
        <div className="hud-center-banner">
          <div className="banner-title">
            {Math.max(1, Math.ceil(snapshot.phaseTimerMs / 1000))}
          </div>
          <div className="banner-sub">CHUẨN BỊ GIAO TRANH</div>
        </div>
      ) : snapshot.phase === 'round_over' ? (
        <div className="hud-center-banner">
          <div className="banner-title">
            {winner ? `${winner.name} thắng Round ${snapshot.round}` : 'Hòa Round!'}
          </div>
          <div className="banner-sub">Đang chuẩn bị round tiếp theo...</div>
        </div>
      ) : snapshot.phase === 'match_over' ? (
        <div className="hud-center-banner">
          <div className="banner-title">
            {matchWinner?.id === localPlayerId ? 'CHIẾN THẮNG!' : 'THẤT BẠI'}
          </div>
          <div className="banner-sub">
            {matchWinner ? `${matchWinner.name} thắng trận đấu` : 'Trận đấu kết thúc'}
          </div>
          <div className="btn-grid">
            <button type="button" className="btn btn-primary" onClick={onRematch}>
              Đấu lại
            </button>
            <button type="button" className="btn" onClick={onLeave}>
              Về sảnh
            </button>
          </div>
        </div>
      ) : null}

      <div className="hud-bottom">
        <div className="hud-chip">
          <span>{fps ?? '--'} FPS</span>
          <span>·</span>
          <span>{latencyMs !== null ? `${latencyMs} ms` : '-- ms'}</span>
          <span>·</span>
          <span>RUST 60Hz</span>
        </div>
        <div className="hud-chip">
          <button type="button" className="hud-btn-small" onClick={onToggleLockOn} aria-label="Toggle auto lock-on">
            LOCK: {lockOn ? 'ON' : 'OFF'} [Tab]
          </button>
          <button type="button" className="hud-btn-small" onClick={onToggleQuality} aria-label="Toggle graphics quality">
            GFX: {quality.toUpperCase()}
          </button>
          <button type="button" className="hud-btn-small" onClick={onToggleMute} aria-label="Toggle audio">
            SFX: {muted ? 'OFF' : 'ON'}
          </button>
          <button type="button" className="hud-btn-small" onClick={onLeave}>
            Thoát
          </button>
        </div>
      </div>
    </div>
  );
}
