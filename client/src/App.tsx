import { useCallback, useEffect, useRef, useState } from 'react';
import type { CombatEvent, RoomSnapshot } from '@blade-arena/shared';
import { useGameSocket } from './network/useGameSocket';
import { ArenaEngine, type FloatingTextEvent, type GraphicsQuality } from './scene/ArenaEngine';
import { modelCache } from './scene/ModelCache';
import { SoundEngine } from './audio/SoundEngine';
import { LobbyOverlay } from './components/LobbyOverlay';
import { CombatHud } from './components/CombatHud';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);

  const [popups, setPopups] = useState<FloatingTextEvent[]>([]);
  const [muted, setMuted] = useState(false);
  const [lockOn, setLockOn] = useState(true);
  const [quality, setQuality] = useState<GraphicsQuality>('high');
  const [fps, setFps] = useState<number>(60);
  const [modelsReady, setModelsReady] = useState(() => modelCache.isReady());

  useEffect(() => {
    const unsubscribe = modelCache.subscribe(setModelsReady);
    void modelCache.preloadAll();
    return unsubscribe;
  }, []);

  const handleDirectSnapshot = useCallback((snap: RoomSnapshot) => {
    engineRef.current?.setSnapshot(snap);
  }, []);

  const socket = useGameSocket({ onSnapshot: handleDirectSnapshot });

  const playerIdRef = useRef<string | null>(null);
  playerIdRef.current = socket.playerId;

  const sendInputRef = useRef(socket.sendInput);
  sendInputRef.current = socket.sendInput;

  const handleCombatEvent = useCallback((ev: CombatEvent) => {
    const sfx = soundRef.current;
    if (!sfx) return;
    switch (ev.kind) {
      case 'slash':
        sfx.playSlash(ev.value ?? 1);
        break;
      case 'hit':
        sfx.playHit((ev.value ?? 0) >= 27);
        break;
      case 'block':
        sfx.playBlock();
        break;
      case 'parry':
        sfx.playParry();
        break;
      case 'dash':
        sfx.playDash();
        break;
      case 'pickup':
        sfx.playPickup();
        break;
      case 'ko':
        sfx.playKo();
        break;
      default: {
        const _exhaustive: never = ev.kind;
        throw new Error(`Unhandled combat event: ${String(_exhaustive)}`);
      }
    }
  }, []);

  const handleFloatingText = useCallback((popup: FloatingTextEvent) => {
    setPopups((prev) => [...prev.slice(-10), popup]);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((item) => item.id !== popup.id));
    }, 760);
  }, []);

  useEffect(() => {
    soundRef.current = new SoundEngine();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new ArenaEngine(canvas, {
      onInput: (input) => sendInputRef.current(input),
      getLocalPlayerId: () => playerIdRef.current,
      onCombatEvent: handleCombatEvent,
      onFloatingText: handleFloatingText,
      onFps: setFps,
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleCombatEvent, handleFloatingText]);

  useEffect(() => {
    if (socket.snapshot === null) {
      engineRef.current?.setSnapshot(null);
      setPopups([]);
    }
  }, [socket.snapshot]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        setLockOn((prev) => {
          const next = !prev;
          engineRef.current?.setLockOn(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMuted(next);
      return next;
    });
  };

  const toggleLockOn = () => {
    setLockOn((prev) => {
      const next = !prev;
      engineRef.current?.setLockOn(next);
      return next;
    });
  };

  const toggleQuality = () => {
    setQuality((prev) => {
      const next: GraphicsQuality = prev === 'high' ? 'low' : 'high';
      engineRef.current?.setQuality(next);
      return next;
    });
  };

  const inActiveMatch = socket.snapshot !== null && socket.snapshot.phase !== 'waiting';

  return (
    <div className="arena-root">
      <canvas ref={canvasRef} className="arena-canvas" />

      {!inActiveMatch ? (
        <LobbyOverlay
          status={socket.status}
          roomCode={socket.roomCode}
          queuedPosition={socket.queuedPosition}
          error={socket.error}
          modelsReady={modelsReady}
          onQuickMatch={(name) => socket.send({ type: 'join_quick', name })}
          onCreateRoom={(name) => socket.send({ type: 'create_room', name })}
          onJoinRoom={(name, roomCode) => socket.send({ type: 'join_room', name, roomCode })}
          onStartBot={(name) => socket.send({ type: 'start_bot', name })}
          onLeaveRoom={() => socket.send({ type: 'leave_room' })}
          onClearError={socket.clearError}
        />
      ) : socket.snapshot ? (
        <CombatHud
          snapshot={socket.snapshot}
          localPlayerId={socket.playerId}
          latencyMs={socket.latencyMs}
          fps={fps}
          opponentLeft={socket.opponentLeft}
          popups={popups}
          muted={muted}
          lockOn={lockOn}
          quality={quality}
          onToggleMute={toggleMute}
          onToggleLockOn={toggleLockOn}
          onToggleQuality={toggleQuality}
          onRematch={() => socket.send({ type: 'rematch' })}
          onLeave={() => socket.send({ type: 'leave_room' })}
        />
      ) : null}
    </div>
  );
}
