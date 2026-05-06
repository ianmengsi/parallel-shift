export type WorldId = 1 | 2;

export type EntityKind = 'solid' | 'gate' | 'hazard' | 'checkpoint' | 'goal' | 'hint';

export type EntityStyle =
  | 'ground'
  | 'ledge'
  | 'bridge'
  | 'ruin'
  | 'neon'
  | 'gate'
  | 'spikes'
  | 'barrier'
  | 'checkpoint'
  | 'portal'
  | 'vanish'
  | 'moving';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MovingSpec {
  axis: 'x' | 'y';
  amplitude: number;
  speed: number;
  phase?: number;
}

export interface DisappearSpec {
  cycle: number;
  visible: number;
  offset?: number;
}

export interface LevelEntity extends Rect {
  id: string;
  kind: EntityKind;
  worlds: WorldId[];
  style?: EntityStyle;
  moving?: MovingSpec;
  disappear?: DisappearSpec;
  message?: string;
}

export interface LevelDef {
  id: string;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  spawn: Vec2;
  entities: LevelEntity[];
}

export interface RuntimeRect extends LevelEntity {
  baseX: number;
  baseY: number;
  active: boolean;
  flicker: number;
}

export interface Particle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape?: 'circle' | 'spark' | 'square';
}

export interface PlayerState extends Rect {
  vx: number;
  vy: number;
  facing: -1 | 1;
  grounded: boolean;
  runningAmount: number;
  switchGlow: number;
}

export interface CameraState {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GameSnapshot {
  levelIndex: number;
  levelName: string;
  levelSubtitle: string;
  activeWorld: WorldId;
  deaths: number;
  elapsed: number;
  paused: boolean;
  checkpointName: string;
}
