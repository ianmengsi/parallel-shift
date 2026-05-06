import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CompletionSummary, ParallelShiftEngine } from './game/engine';
import { levels } from './game/levels';
import { renderGame } from './game/renderer';
import type { GameSnapshot } from './game/types';

type Screen = 'menu' | 'playing' | 'complete';

interface LevelRecord {
  completed: boolean;
  bestTime: number;
  bestDeaths: number;
}

interface ProgressState {
  unlocked: number;
  records: Record<string, LevelRecord>;
}

interface GameCanvasHandle {
  restartFromCheckpoint: () => void;
  restartLevel: () => void;
}

interface GameCanvasProps {
  levelIndex: number;
  paused: boolean;
  onTogglePause: () => void;
  onComplete: (summary: CompletionSummary) => void;
  onSnapshot: (snapshot: GameSnapshot) => void;
}

const STORAGE_KEY = 'parallel-shift-progress-v1';
const CONTROL_CODES = new Set([
  'KeyA',
  'KeyD',
  'KeyW',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'KeyE',
  'KeyR',
  'KeyP',
  'Escape',
]);

const loadProgress = (): ProgressState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { unlocked: 1, records: {} };
    const parsed = JSON.parse(raw) as ProgressState;
    return {
      unlocked: Math.max(1, Math.min(levels.length, parsed.unlocked || 1)),
      records: parsed.records || {},
    };
  } catch {
    return { unlocked: 1, records: {} };
  }
};

const saveProgress = (progress: ProgressState): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
};

const formatTime = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
};

const GameCanvas = forwardRef<GameCanvasHandle, GameCanvasProps>(function GameCanvas(
  { levelIndex, paused, onTogglePause, onComplete, onSnapshot },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ParallelShiftEngine | null>(null);
  const pausedRef = useRef(paused);
  const completeRef = useRef(onComplete);
  const snapshotRef = useRef(onSnapshot);
  const togglePauseRef = useRef(onTogglePause);

  useEffect(() => {
    pausedRef.current = paused;
    engineRef.current?.setPaused(paused);
    if (paused) {
      engineRef.current?.resetKeys();
    }
  }, [paused]);

  useEffect(() => {
    completeRef.current = onComplete;
    snapshotRef.current = onSnapshot;
    togglePauseRef.current = onTogglePause;
  }, [onComplete, onSnapshot, onTogglePause]);

  useImperativeHandle(ref, () => ({
    restartFromCheckpoint: () => engineRef.current?.restartFromCheckpoint(),
    restartLevel: () => engineRef.current?.restartLevel(),
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const engine = new ParallelShiftEngine(levelIndex);
    engineRef.current = engine;
    snapshotRef.current(engine.getSnapshot());

    let animationFrame = 0;
    let stopped = false;
    let completed = false;
    let last = performance.now();
    let lastSnapshot = 0;

    const frame = (now: number) => {
      if (stopped) return;

      const dt = Math.max(0, (now - last) / 1000);
      last = now;

      engine.setViewport(canvas.clientWidth, canvas.clientHeight);
      engine.setPaused(pausedRef.current);

      if (!pausedRef.current) {
        const result = engine.update(dt);
        if (result && !completed) {
          completed = true;
          completeRef.current(result);
        }
      } else {
        engine.resetKeys();
      }

      renderGame(canvas, engine.getRenderData());

      if (now - lastSnapshot > 90) {
        snapshotRef.current(engine.getSnapshot());
        lastSnapshot = now;
      }

      animationFrame = requestAnimationFrame(frame);
    };

    animationFrame = requestAnimationFrame(frame);

    return () => {
      stopped = true;
      cancelAnimationFrame(animationFrame);
      engine.resetKeys();
    };
  }, [levelIndex]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!CONTROL_CODES.has(event.code)) return;
      event.preventDefault();

      if (event.code === 'Escape' || event.code === 'KeyP') {
        togglePauseRef.current();
        return;
      }

      if (event.code === 'KeyR') {
        engineRef.current?.restartFromCheckpoint();
        return;
      }

      engineRef.current?.setKey(event.code, true);
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (!CONTROL_CODES.has(event.code)) return;
      event.preventDefault();
      engineRef.current?.setKey(event.code, false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  return <canvas className="game-canvas" ref={canvasRef} aria-label="Parallel Shift game canvas" />;
});

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [levelIndex, setLevelIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [completion, setCompletion] = useState<CompletionSummary | null>(null);
  const gameRef = useRef<GameCanvasHandle | null>(null);

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  const selectedLevel = levels[levelIndex];

  const completedCount = useMemo(
    () => levels.filter((level) => progress.records[level.id]?.completed).length,
    [progress.records],
  );

  const startLevel = useCallback(
    (index: number) => {
      if (index >= progress.unlocked) return;
      setLevelIndex(index);
      setPaused(false);
      setCompletion(null);
      setSnapshot(null);
      setScreen('playing');
    },
    [progress.unlocked],
  );

  const handleComplete = useCallback((summary: CompletionSummary) => {
    setCompletion(summary);
    setPaused(false);
    setScreen('complete');
    setProgress((current) => {
      const oldRecord = current.records[summary.levelId];
      const nextRecord: LevelRecord = {
        completed: true,
        bestDeaths: oldRecord ? Math.min(oldRecord.bestDeaths, summary.deaths) : summary.deaths,
        bestTime: oldRecord ? Math.min(oldRecord.bestTime, summary.elapsed) : summary.elapsed,
      };

      return {
        unlocked: Math.max(current.unlocked, Math.min(levels.length, summary.levelIndex + 2)),
        records: {
          ...current.records,
          [summary.levelId]: nextRecord,
        },
      };
    });
  }, []);

  const returnToMenu = useCallback(() => {
    setPaused(false);
    setScreen('menu');
  }, []);

  const restartLevel = useCallback(() => {
    setCompletion(null);
    setPaused(false);
    setScreen('playing');
    requestAnimationFrame(() => gameRef.current?.restartLevel());
  }, []);

  const nextLevel = useCallback(() => {
    const next = Math.min(levels.length - 1, levelIndex + 1);
    setLevelIndex(next);
    setCompletion(null);
    setSnapshot(null);
    setPaused(false);
    setScreen('playing');
  }, [levelIndex]);

  const togglePause = useCallback(() => {
    setPaused((value) => !value);
  }, []);

  return (
    <main className={`app-shell world-${snapshot?.activeWorld ?? 1}`}>
      {screen === 'playing' && (
        <>
          <GameCanvas
            ref={gameRef}
            levelIndex={levelIndex}
            paused={paused}
            onTogglePause={togglePause}
            onComplete={handleComplete}
            onSnapshot={setSnapshot}
          />
          <GameHud
            snapshot={snapshot}
            levelIndex={levelIndex}
            onRestart={() => gameRef.current?.restartFromCheckpoint()}
            onPause={togglePause}
            onMenu={returnToMenu}
          />
          {paused && (
            <div className="pause-panel">
              <div className="modal-panel">
                <span className="eyebrow">Paused</span>
                <h2>{selectedLevel.name}</h2>
                <p>{selectedLevel.subtitle}</p>
                <div className="button-row">
                  <button type="button" className="primary-button" onClick={togglePause}>
                    Resume
                  </button>
                  <button type="button" onClick={() => gameRef.current?.restartFromCheckpoint()}>
                    Restart
                  </button>
                  <button type="button" onClick={returnToMenu}>
                    Level Select
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {screen === 'menu' && (
        <MenuScreen
          progress={progress}
          completedCount={completedCount}
          onStart={startLevel}
          onResetProgress={() => {
            const fresh = { unlocked: 1, records: {} };
            setProgress(fresh);
            saveProgress(fresh);
          }}
        />
      )}

      {screen === 'complete' && completion && (
        <CompleteScreen
          completion={completion}
          hasNext={levelIndex < levels.length - 1}
          onReplay={restartLevel}
          onNext={nextLevel}
          onMenu={returnToMenu}
        />
      )}
    </main>
  );
}

function GameHud({
  snapshot,
  levelIndex,
  onRestart,
  onPause,
  onMenu,
}: {
  snapshot: GameSnapshot | null;
  levelIndex: number;
  onRestart: () => void;
  onPause: () => void;
  onMenu: () => void;
}) {
  const level = levels[levelIndex];
  const world = snapshot?.activeWorld ?? 1;

  return (
    <div className="hud">
      <section className="hud-block level-block" aria-label="Current level">
        <span className="hud-label">Level {levelIndex + 1}</span>
        <strong>{level.name}</strong>
        <small>{snapshot?.checkpointName ?? 'Start'}</small>
      </section>

      <section className={`world-pill world-pill-${world}`} aria-label={`Current world ${world}`}>
        <span className="world-dot" />
        <div>
          <span>World {world}</span>
          <strong>{world === 1 ? 'Sun Ruin' : 'Moon Echo'}</strong>
        </div>
      </section>

      <section className="hud-block stats-block" aria-label="Run stats">
        <span>{formatTime(snapshot?.elapsed ?? 0)}</span>
        <span>{snapshot?.deaths ?? 0} falls</span>
      </section>

      <section className="control-strip" aria-label="Controls">
        <span>A/D Move</span>
        <span>W Jump</span>
        <span>Shift/E Shift</span>
        <span>R Restart</span>
      </section>

      <section className="hud-actions" aria-label="Game actions">
        <button type="button" onClick={onRestart}>
          Restart
        </button>
        <button type="button" onClick={onPause}>
          Pause
        </button>
        <button type="button" onClick={onMenu}>
          Levels
        </button>
      </section>

      <p className="hud-subtitle">{level.subtitle}</p>
    </div>
  );
}

function MenuScreen({
  progress,
  completedCount,
  onStart,
  onResetProgress,
}: {
  progress: ProgressState;
  completedCount: number;
  onStart: (index: number) => void;
  onResetProgress: () => void;
}) {
  return (
    <div className="menu-screen">
      <section className="title-panel">
        <span className="eyebrow">Puzzle Platformer</span>
        <h1>Parallel Shift</h1>
        <p>
          Carry momentum between a golden ruin and its neon echo. Shift in midair, phase through world-locked gates,
          and reach each portal.
        </p>
        <div className="menu-actions">
          <button type="button" className="primary-button" onClick={() => onStart(Math.min(progress.unlocked - 1, levels.length - 1))}>
            Continue
          </button>
          <button type="button" onClick={() => onStart(0)}>
            Start Tutorial
          </button>
        </div>
      </section>

      <section className="level-select" aria-label="Level select">
        <div className="level-select-header">
          <div>
            <span className="eyebrow">Level Select</span>
            <h2>{completedCount} / {levels.length} cleared</h2>
          </div>
          <button type="button" onClick={onResetProgress}>
            Reset Progress
          </button>
        </div>

        <div className="level-grid">
          {levels.map((level, index) => {
            const locked = index >= progress.unlocked;
            const record = progress.records[level.id];
            return (
              <button
                type="button"
                className="level-card"
                key={level.id}
                disabled={locked}
                onClick={() => onStart(index)}
              >
                <span className="level-number">{String(index + 1).padStart(2, '0')}</span>
                <strong>{locked ? 'Locked' : level.name}</strong>
                <small>{locked ? 'Clear the previous level' : level.subtitle}</small>
                {record && (
                  <span className="record-line">
                    Best {formatTime(record.bestTime)} / {record.bestDeaths} falls
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function CompleteScreen({
  completion,
  hasNext,
  onReplay,
  onNext,
  onMenu,
}: {
  completion: CompletionSummary;
  hasNext: boolean;
  onReplay: () => void;
  onNext: () => void;
  onMenu: () => void;
}) {
  return (
    <div className="complete-screen">
      <section className="modal-panel complete-panel">
        <span className="eyebrow">Portal Reached</span>
        <h1>{completion.levelName}</h1>
        <p>
          Cleared in {formatTime(completion.elapsed)} with {completion.deaths} falls.
        </p>
        <div className="button-row">
          {hasNext && (
            <button type="button" className="primary-button" onClick={onNext}>
              Next Level
            </button>
          )}
          <button type="button" onClick={onReplay}>
            Replay
          </button>
          <button type="button" onClick={onMenu}>
            Level Select
          </button>
        </div>
      </section>
    </div>
  );
}
