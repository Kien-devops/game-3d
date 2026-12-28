import { ROUNDS_TO_WIN, type PlayerState, type RoomSnapshot } from '@blade-arena/shared';

interface CombatHudProps {
  snapshot: RoomSnapshot;
  localPlayerId: string | null;
  latencyMs: number | null;
  opponentLeft: boolean;
  onRematch: () => void;
  onLeave: () => void;
}

function FighterBar({ player, isEnemy }: { player: PlayerState | undefined; isEnemy: boolean }) {
  if (!player) {
    return (
      <div className="fighter-hud">
        <div className="fighter-hud-row">
          <span style={{ color: 'var(--muted)' }}>Đang chờ...</span>
        </div>
      </div>
    );
  }

  const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
  const shieldPct = Math.max(0, Math.min(100, (player.shield / player.maxHp) * 100));
  const stamPct = Math.max(0, Math.min(100, (player.stamina / player.maxStamina) * 100));

  return (
    <div className="fighter-hud">
      <div className="fighter-hud-row">
        <span>{player.name}</span>
        <span className="fighter-hud-meta">
          {player.hp} HP{player.shield > 0 ? ` +${player.shield}` : ''}
        </span>
      </div>
      <div className="bar-track">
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
        {player.stunTimerMs > 0 && (
          <span className="buff-tag flame">STUNNED</span>
        )}
      </div>
    </div>
  );
}

export function CombatHud({
  snapshot,
  localPlayerId,
  latencyMs,
  opponentLeft,
  onRematch,
  onLeave,
}: CombatHudProps) {
  const me = snapshot.players.find((p) => p.id === localPlayerId);
  const opponent = snapshot.players.find((p) => p.id !== localPlayerId);
  const winner = snapshot.players.find((p) => p.id === snapshot.winnerId);
  const matchWinner = snapshot.players.find((p) => p.id === snapshot.matchWinnerId);

  return (
    <div className="hud-layer">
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
          <span>ROOM {snapshot.roomCode}</span>
          <span>·</span>
          <span>{latencyMs !== null ? `${latencyMs} ms` : '-- ms'}</span>
        </div>
        <div className="hud-chip">
          <span>WASD / LMB Chém / RMB Đỡ / Space Dash</span>
          <button type="button" className="hud-btn-small" onClick={onLeave}>
            Thoát
          </button>
        </div>
      </div>
    </div>
  );
}
