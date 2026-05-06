import { getLevel } from './levels';
import type {
  CameraState,
  GameSnapshot,
  LevelDef,
  LevelEntity,
  Particle,
  PlayerState,
  Rect,
  RuntimeRect,
  Vec2,
  WorldId,
} from './types';

const PLAYER_W = 34;
const PLAYER_H = 54;
const GRAVITY = 2380;
const MAX_FALL = 1220;
const MAX_SPEED = 365;
const ACCEL = 4200;
const AIR_ACCEL = 2550;
const FRICTION = 5200;
const JUMP_SPEED = 760;
const COYOTE_TIME = 0.105;
const JUMP_BUFFER = 0.13;

const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];
const JUMP_KEYS = ['KeyW', 'ArrowUp', 'Space'];
const SHIFT_KEYS = ['ShiftLeft', 'ShiftRight', 'KeyE'];

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const centerOf = (rect: Rect): Vec2 => ({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

const approach = (value: number, target: number, amount: number): number => {
  if (value < target) return Math.min(value + amount, target);
  if (value > target) return Math.max(value - amount, target);
  return value;
};

export interface RenderData {
  level: LevelDef;
  levelIndex: number;
  world: WorldId;
  previousWorld: WorldId | null;
  transition: number;
  camera: CameraState;
  player: PlayerState;
  particles: Particle[];
  entities: RuntimeRect[];
  previousEntities: RuntimeRect[];
  time: number;
  shake: number;
  checkpointId: string;
}

export interface CompletionSummary {
  levelIndex: number;
  levelId: string;
  levelName: string;
  deaths: number;
  elapsed: number;
}

interface CheckpointState extends Vec2 {
  id: string;
  world: WorldId;
  name: string;
}

export class ParallelShiftEngine {
  readonly levelIndex: number;
  readonly level: LevelDef;

  private keys = new Set<string>();
  private pressed = new Set<string>();
  private particleId = 1;
  private jumpBuffer = 0;
  private coyote = 0;
  private groundedOn: string | null = null;
  private phaseIgnore = new Set<string>();
  private checkpoint: CheckpointState;
  private finished = false;

  activeWorld: WorldId = 1;
  previousWorld: WorldId | null = null;
  transition = 0;
  time = 0;
  deaths = 0;
  shake = 0;
  paused = false;
  particles: Particle[] = [];
  player: PlayerState;
  camera: CameraState = { x: 0, y: 0, width: 1280, height: 720 };

  constructor(levelIndex: number) {
    this.levelIndex = levelIndex;
    this.level = getLevel(levelIndex);
    this.player = {
      x: this.level.spawn.x,
      y: this.level.spawn.y,
      w: PLAYER_W,
      h: PLAYER_H,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: false,
      runningAmount: 0,
      switchGlow: 0,
    };
    this.checkpoint = {
      id: 'start',
      x: this.level.spawn.x,
      y: this.level.spawn.y,
      world: 1,
      name: 'Start',
    };
    this.camera.x = 0;
  }

  setViewport(width: number, height: number): void {
    const safeWidth = Math.max(640, width || 1280);
    const safeHeight = Math.max(420, height || 720);
    this.camera.height = 720;
    this.camera.width = clamp((safeWidth / safeHeight) * this.camera.height, 980, 1540);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  setKey(code: string, down: boolean): void {
    if (down) {
      if (!this.keys.has(code)) {
        this.pressed.add(code);
      }
      this.keys.add(code);
      return;
    }

    this.keys.delete(code);
  }

  resetKeys(): void {
    this.keys.clear();
    this.pressed.clear();
  }

  restartFromCheckpoint(): void {
    this.respawn(false);
  }

  restartLevel(): void {
    this.checkpoint = {
      id: 'start',
      x: this.level.spawn.x,
      y: this.level.spawn.y,
      world: 1,
      name: 'Start',
    };
    this.deaths = 0;
    this.time = 0;
    this.finished = false;
    this.respawn(false);
  }

  update(dt: number): CompletionSummary | null {
    if (this.finished) {
      this.updateParticles(dt);
      this.transition = Math.max(0, this.transition - dt * 1.9);
      return null;
    }

    const step = Math.min(dt, 1 / 30);
    this.time += step;
    this.shake = Math.max(0, this.shake - step * 2.8);
    this.player.switchGlow = Math.max(0, this.player.switchGlow - step * 2.8);

    this.updateMovingGroundCarry(step);
    this.cleanPhaseSolids();

    if (this.consumeAny(SHIFT_KEYS)) {
      this.shiftWorld();
    }

    if (this.consumeAny(JUMP_KEYS)) {
      this.jumpBuffer = JUMP_BUFFER;
    }

    this.jumpBuffer = Math.max(0, this.jumpBuffer - step);
    this.coyote = this.player.grounded ? COYOTE_TIME : Math.max(0, this.coyote - step);

    const move = (this.isDown(RIGHT_KEYS) ? 1 : 0) - (this.isDown(LEFT_KEYS) ? 1 : 0);
    this.applyHorizontalInput(move, step);

    if (this.jumpBuffer > 0 && (this.player.grounded || this.coyote > 0)) {
      this.performJump();
    }

    if (!this.isDown(JUMP_KEYS) && this.player.vy < -310) {
      this.player.vy = approach(this.player.vy, -310, 2500 * step);
    }

    this.player.vy = clamp(this.player.vy + GRAVITY * step, -JUMP_SPEED, MAX_FALL);

    const wasGrounded = this.player.grounded;
    const landingSpeed = this.player.vy;

    this.moveAndCollide(step);
    this.updateHazards();
    this.updateCheckpoints();
    const completion = this.updateGoal();
    this.updateCamera(step);
    this.updateParticles(step);
    this.pressed.clear();

    if (!wasGrounded && this.player.grounded && landingSpeed > 430) {
      this.emitLanding();
    }

    if (this.player.y > this.level.height + 180) {
      this.killPlayer();
    }

    return completion;
  }

  getSnapshot(): GameSnapshot {
    return {
      levelIndex: this.levelIndex,
      levelName: this.level.name,
      levelSubtitle: this.level.subtitle,
      activeWorld: this.activeWorld,
      deaths: this.deaths,
      elapsed: this.time,
      paused: this.paused,
      checkpointName: this.checkpoint.name,
    };
  }

  getRenderData(): RenderData {
    return {
      level: this.level,
      levelIndex: this.levelIndex,
      world: this.activeWorld,
      previousWorld: this.previousWorld,
      transition: this.transition,
      camera: { ...this.camera },
      player: { ...this.player },
      particles: this.particles.map((particle) => ({ ...particle })),
      entities: this.getRuntimeEntities(this.activeWorld, true),
      previousEntities: this.previousWorld ? this.getRuntimeEntities(this.previousWorld, true) : [],
      time: this.time,
      shake: this.shake,
      checkpointId: this.checkpoint.id,
    };
  }

  private applyHorizontalInput(move: number, dt: number): void {
    const acceleration = this.player.grounded ? ACCEL : AIR_ACCEL;

    if (move !== 0) {
      this.player.vx = approach(this.player.vx, move * MAX_SPEED, acceleration * dt);
      this.player.facing = move > 0 ? 1 : -1;
    } else if (this.player.grounded) {
      this.player.vx = approach(this.player.vx, 0, FRICTION * dt);
    } else {
      this.player.vx = approach(this.player.vx, 0, FRICTION * 0.11 * dt);
    }

    const runTarget = this.player.grounded && Math.abs(this.player.vx) > 30 ? 1 : 0;
    this.player.runningAmount = approach(this.player.runningAmount, runTarget, dt * 8);
  }

  private performJump(): void {
    this.player.vy = -JUMP_SPEED;
    this.player.grounded = false;
    this.groundedOn = null;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.emitBurst(this.player.x + this.player.w / 2, this.player.y + this.player.h + 4, 12, this.activeWorld === 1 ? '#ffd27a' : '#91f4ff', 145, 0.38);
  }

  private moveAndCollide(dt: number): void {
    const solids = this.getSolidRects();
    const previousY = this.player.y;

    this.player.x += this.player.vx * dt;
    this.resolveHorizontal(solids);
    this.player.x = clamp(this.player.x, 0, this.level.width - this.player.w);

    this.player.y += this.player.vy * dt;
    this.player.grounded = false;
    this.groundedOn = null;
    this.resolveVertical(solids, previousY);
  }

  private resolveHorizontal(solids: RuntimeRect[]): void {
    for (const solid of solids) {
      if (!overlap(this.player, solid)) continue;

      if (this.player.vx > 0) {
        this.player.x = solid.x - this.player.w;
      } else if (this.player.vx < 0) {
        this.player.x = solid.x + solid.w;
      } else {
        const leftPush = this.player.x + this.player.w - solid.x;
        const rightPush = solid.x + solid.w - this.player.x;
        this.player.x += leftPush < rightPush ? -leftPush : rightPush;
      }

      this.player.vx = 0;
    }
  }

  private resolveVertical(solids: RuntimeRect[], previousY: number): void {
    for (const solid of solids) {
      if (!overlap(this.player, solid)) continue;

      const previousBottom = previousY + this.player.h;

      if (this.player.vy >= 0 && previousBottom <= solid.y + 14) {
        this.player.y = solid.y - this.player.h;
        this.player.vy = 0;
        this.player.grounded = true;
        this.groundedOn = solid.id;
      } else if (this.player.vy < 0 && previousY >= solid.y + solid.h - 14) {
        this.player.y = solid.y + solid.h;
        this.player.vy = 0;
      } else {
        const topPush = this.player.y + this.player.h - solid.y;
        const bottomPush = solid.y + solid.h - this.player.y;
        if (topPush < bottomPush) {
          this.player.y -= topPush;
          this.player.vy = Math.min(0, this.player.vy);
          this.player.grounded = true;
          this.groundedOn = solid.id;
        } else {
          this.player.y += bottomPush;
          this.player.vy = Math.max(0, this.player.vy);
        }
      }
    }
  }

  private updateMovingGroundCarry(dt: number): void {
    if (!this.groundedOn || !this.player.grounded) return;

    const current = this.getRuntimeEntityById(this.groundedOn, this.activeWorld, this.time);
    const previous = this.getRuntimeEntityById(this.groundedOn, this.activeWorld, this.time - dt);

    if (!current?.active || !previous?.active) return;

    this.player.x += current.x - previous.x;
    this.player.y += current.y - previous.y;
  }

  private shiftWorld(): void {
    const nextWorld: WorldId = this.activeWorld === 1 ? 2 : 1;
    this.previousWorld = this.activeWorld;
    this.activeWorld = nextWorld;
    this.transition = 1;
    this.player.switchGlow = 1;
    this.shake = Math.max(this.shake, 0.4);

    const newSolids = this.getSolidRects(true);
    for (const solid of newSolids) {
      if (overlap(this.player, solid)) {
        this.phaseIgnore.add(solid.id);
      }
    }

    const c = centerOf(this.player);
    this.emitBurst(c.x, c.y, 38, nextWorld === 1 ? '#ffe08a' : '#84f6ff', 270, 0.72);
    this.emitBurst(c.x, c.y, 18, nextWorld === 1 ? '#ff6d8a' : '#b491ff', 180, 0.54);
  }

  private cleanPhaseSolids(): void {
    if (this.phaseIgnore.size === 0) return;

    const allSolids = this.getSolidRects(true);
    for (const id of Array.from(this.phaseIgnore)) {
      const solid = allSolids.find((item) => item.id === id);
      if (!solid || !overlap(this.player, solid)) {
        this.phaseIgnore.delete(id);
      }
    }
  }

  private updateHazards(): void {
    const hazards = this.getRuntimeEntities(this.activeWorld).filter((entity) => entity.kind === 'hazard');
    for (const hazard of hazards) {
      const inset = hazard.style === 'spikes' ? 8 : 4;
      const hitbox = {
        x: hazard.x + inset,
        y: hazard.y + inset,
        w: hazard.w - inset * 2,
        h: hazard.h - inset * 2,
      };

      if (overlap(this.player, hitbox)) {
        this.killPlayer();
        return;
      }
    }
  }

  private updateCheckpoints(): void {
    const checkpoints = this.getRuntimeEntities(this.activeWorld).filter((entity) => entity.kind === 'checkpoint');
    for (const point of checkpoints) {
      if (!overlap(this.player, point)) continue;
      if (this.checkpoint.id === point.id) return;

      this.checkpoint = {
        id: point.id,
        x: point.x + 6,
        y: point.y + point.h - PLAYER_H,
        world: this.activeWorld,
        name: `Checkpoint ${checkpoints.findIndex((item) => item.id === point.id) + 1}`,
      };
      this.emitBurst(point.x + point.w / 2, point.y + 18, 20, '#ffffff', 180, 0.58);
    }
  }

  private updateGoal(): CompletionSummary | null {
    const goals = this.getRuntimeEntities(this.activeWorld).filter((entity) => entity.kind === 'goal');
    for (const goal of goals) {
      if (!overlap(this.player, goal)) continue;

      this.finished = true;
      this.player.vx = 0;
      this.player.vy = 0;
      this.emitBurst(goal.x + goal.w / 2, goal.y + goal.h / 2, 70, this.activeWorld === 1 ? '#ffe08a' : '#8cf8ff', 360, 1.05);
      this.shake = 0.65;
      return {
        levelIndex: this.levelIndex,
        levelId: this.level.id,
        levelName: this.level.name,
        deaths: this.deaths,
        elapsed: this.time,
      };
    }

    return null;
  }

  private killPlayer(): void {
    const c = centerOf(this.player);
    this.deaths += 1;
    this.shake = 0.72;
    this.emitBurst(c.x, c.y, 34, '#ff5f7a', 260, 0.62);
    this.respawn(true);
  }

  private respawn(countAsDeath: boolean): void {
    if (!countAsDeath) {
      this.emitBurst(this.player.x + this.player.w / 2, this.player.y + this.player.h / 2, 18, '#ffffff', 140, 0.42);
    }

    this.player.x = this.checkpoint.x;
    this.player.y = this.checkpoint.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.grounded = false;
    this.groundedOn = null;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.phaseIgnore.clear();
    this.previousWorld = this.activeWorld;
    this.activeWorld = this.checkpoint.world;
    this.transition = Math.max(this.transition, 0.65);
    this.player.switchGlow = 0.65;
    this.updateCamera(1);
  }

  private updateCamera(dt: number): void {
    const lead = this.player.facing * 110;
    const desired = clamp(
      this.player.x + this.player.w / 2 + lead - this.camera.width * 0.42,
      0,
      Math.max(0, this.level.width - this.camera.width),
    );
    const follow = 1 - Math.pow(0.001, dt);
    this.camera.x += (desired - this.camera.x) * follow;
    this.camera.y = 0;
  }

  private updateParticles(dt: number): void {
    for (const particle of this.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 210 * dt;
      particle.vx *= Math.pow(0.12, dt);
    }

    this.particles = this.particles.filter((particle) => particle.life > 0);
    this.transition = Math.max(0, this.transition - dt * 2.25);
  }

  private emitLanding(): void {
    this.emitBurst(this.player.x + this.player.w / 2, this.player.y + this.player.h + 2, 16, this.activeWorld === 1 ? '#e9b06a' : '#7cdfff', 130, 0.32);
  }

  private emitBurst(x: number, y: number, count: number, color: string, speed: number, life: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = speed * (0.25 + Math.random() * 0.75);
      this.particles.push({
        id: this.particleId++,
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - Math.random() * 80,
        life: life * (0.65 + Math.random() * 0.55),
        maxLife: life,
        size: 2 + Math.random() * 5,
        color,
        shape: Math.random() > 0.72 ? 'spark' : 'circle',
      });
    }
  }

  private getSolidRects(includePhase = false): RuntimeRect[] {
    return this.getRuntimeEntities(this.activeWorld)
      .filter((entity) => entity.kind === 'solid' || entity.kind === 'gate')
      .filter((entity) => includePhase || !this.phaseIgnore.has(entity.id));
  }

  private getRuntimeEntities(world: WorldId, includeDormant = false): RuntimeRect[] {
    return this.level.entities
      .filter((entity) => entity.worlds.includes(world))
      .map((entity) => this.toRuntimeRect(entity, world, this.time))
      .filter((entity) => includeDormant || entity.active);
  }

  private getRuntimeEntityById(id: string, world: WorldId, time: number): RuntimeRect | null {
    const entity = this.level.entities.find((item) => item.id === id);
    if (!entity || !entity.worlds.includes(world)) return null;
    return this.toRuntimeRect(entity, world, time);
  }

  private toRuntimeRect(entity: LevelEntity, world: WorldId, time: number): RuntimeRect {
    const movingX = entity.moving?.axis === 'x' ? Math.sin(time * entity.moving.speed + (entity.moving.phase ?? 0)) * entity.moving.amplitude : 0;
    const movingY = entity.moving?.axis === 'y' ? Math.sin(time * entity.moving.speed + (entity.moving.phase ?? 0)) * entity.moving.amplitude : 0;
    let active = entity.worlds.includes(world);
    let flicker = 1;

    if (entity.disappear) {
      const cycle = Math.max(0.1, entity.disappear.cycle);
      const visible = clamp(entity.disappear.visible, 0.05, cycle);
      const raw = (time + (entity.disappear.offset ?? 0)) % cycle;
      const phase = raw < 0 ? raw + cycle : raw;
      active = active && phase <= visible;
      const distanceToToggle = active ? visible - phase : cycle - phase;
      flicker = clamp(distanceToToggle / 0.55, 0.15, 1);
    }

    return {
      ...entity,
      baseX: entity.x,
      baseY: entity.y,
      x: entity.x + movingX,
      y: entity.y + movingY,
      active,
      flicker,
    };
  }

  private isDown(codes: string[]): boolean {
    return codes.some((code) => this.keys.has(code));
  }

  private consumeAny(codes: string[]): boolean {
    for (const code of codes) {
      if (this.pressed.has(code)) {
        this.pressed.delete(code);
        return true;
      }
    }

    return false;
  }
}
