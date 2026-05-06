import type { RenderData } from './engine';
import type { Rect, RuntimeRect, WorldId } from './types';

interface Palette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  haze: string;
  far: string;
  mid: string;
  near: string;
  platform: string;
  platformDark: string;
  platformTop: string;
  accent: string;
  accentAlt: string;
  danger: string;
}

const palettes: Record<WorldId, Palette> = {
  1: {
    skyTop: '#f6a64b',
    skyMid: '#8f3659',
    skyBottom: '#21152e',
    haze: 'rgba(255, 204, 118, 0.22)',
    far: '#5b2c50',
    mid: '#42243d',
    near: '#271a2d',
    platform: '#865342',
    platformDark: '#42222b',
    platformTop: '#ffc75f',
    accent: '#ffe08a',
    accentAlt: '#ff7b6e',
    danger: '#ff4d66',
  },
  2: {
    skyTop: '#061425',
    skyMid: '#102852',
    skyBottom: '#050716',
    haze: 'rgba(105, 235, 255, 0.18)',
    far: '#16325b',
    mid: '#0e2442',
    near: '#071423',
    platform: '#16365c',
    platformDark: '#061325',
    platformTop: '#68f1ff',
    accent: '#7cf4ff',
    accentAlt: '#b593ff',
    danger: '#ff5f9d',
  },
};

const hash = (id: string): number => {
  let value = 0;
  for (let i = 0; i < id.length; i += 1) {
    value = (value * 31 + id.charCodeAt(i)) >>> 0;
  }
  return value;
};

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export const renderGame = (canvas: HTMLCanvasElement, data: RenderData): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const cssWidth = Math.max(1, canvas.clientWidth || 1280);
  const cssHeight = Math.max(1, canvas.clientHeight || 720);
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
  const targetWidth = Math.floor(cssWidth * dpr);
  const targetHeight = Math.floor(cssHeight * dpr);

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const scale = cssHeight / data.camera.height;
  const screenWidth = cssWidth / scale;
  const screenHeight = data.camera.height;
  const shakeX = data.shake > 0 ? (Math.random() - 0.5) * data.shake * 18 : 0;
  const shakeY = data.shake > 0 ? (Math.random() - 0.5) * data.shake * 10 : 0;

  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

  drawBackground(ctx, data, data.world, screenWidth, screenHeight, 1);
  if (data.previousWorld && data.transition > 0) {
    drawBackground(ctx, data, data.previousWorld, screenWidth, screenHeight, data.transition * 0.28);
  }

  ctx.save();
  ctx.translate(-data.camera.x + shakeX, -data.camera.y + shakeY);

  if (data.previousWorld && data.transition > 0.05) {
    drawEntities(ctx, data.previousEntities.filter((entity) => entity.active), data.previousWorld, data, data.transition * 0.28);
  }

  drawEntities(ctx, data.entities, data.world, data, 1);
  drawParticles(ctx, data);
  drawPlayer(ctx, data);
  ctx.restore();

  drawTransition(ctx, data, screenWidth, screenHeight);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawVignette(ctx, cssWidth, cssHeight, data.world);
};

const drawBackground = (
  ctx: CanvasRenderingContext2D,
  data: RenderData,
  world: WorldId,
  screenWidth: number,
  screenHeight: number,
  alpha: number,
): void => {
  const palette = palettes[world];

  ctx.save();
  ctx.globalAlpha = alpha;

  const gradient = ctx.createLinearGradient(0, 0, 0, screenHeight);
  gradient.addColorStop(0, palette.skyTop);
  gradient.addColorStop(0.48, palette.skyMid);
  gradient.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, screenWidth, screenHeight);

  if (world === 1) {
    drawSun(ctx, screenWidth * 0.73 - (data.camera.x * 0.02) % 70, 118, 86);
  } else {
    drawMoon(ctx, screenWidth * 0.76 - (data.camera.x * 0.025) % 90, 116, 72);
    drawStars(ctx, data.camera.x, screenWidth, screenHeight);
  }

  drawParallaxRuins(ctx, data.camera.x, screenWidth, 356, 0.12, palette.far, world, 0.45);
  drawParallaxRuins(ctx, data.camera.x, screenWidth, 438, 0.25, palette.mid, world, 0.7);
  drawParallaxRuins(ctx, data.camera.x, screenWidth, 536, 0.43, palette.near, world, 1);

  const haze = ctx.createLinearGradient(0, 315, 0, screenHeight);
  haze.addColorStop(0, 'rgba(255,255,255,0)');
  haze.addColorStop(0.55, palette.haze);
  haze.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 300, screenWidth, screenHeight - 300);

  if (world === 2) {
    drawNeonGrid(ctx, data.camera.x, screenWidth, screenHeight);
  }

  ctx.restore();
};

const drawSun = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void => {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 2.4);
  glow.addColorStop(0, 'rgba(255, 235, 163, 0.9)');
  glow.addColorStop(0.35, 'rgba(255, 156, 85, 0.38)');
  glow.addColorStop(1, 'rgba(255, 156, 85, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, radius * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffd77d';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
};

const drawMoon = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void => {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 2.7);
  glow.addColorStop(0, 'rgba(158, 245, 255, 0.72)');
  glow.addColorStop(0.36, 'rgba(91, 126, 255, 0.22)');
  glow.addColorStop(1, 'rgba(91, 126, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, radius * 2.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#d7fbff';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#102852';
  ctx.beginPath();
  ctx.arc(x + radius * 0.34, y - radius * 0.08, radius * 0.82, 0, Math.PI * 2);
  ctx.fill();
};

const drawStars = (ctx: CanvasRenderingContext2D, cameraX: number, screenWidth: number, screenHeight: number): void => {
  ctx.save();
  for (let i = 0; i < 70; i += 1) {
    const seed = hash(`star-${i}`);
    const x = ((seed % 1600) - (cameraX * 0.04) % 1600 + 1600) % 1600 - 90;
    const y = 30 + ((seed >> 8) % Math.floor(screenHeight * 0.45));
    if (x < -20 || x > screenWidth + 20) continue;
    const twinkle = 0.42 + Math.sin(seed + cameraX * 0.004) * 0.2;
    ctx.fillStyle = `rgba(182, 251, 255, ${twinkle})`;
    ctx.fillRect(x, y, 1.5 + (seed % 3), 1.5 + (seed % 3));
  }
  ctx.restore();
};

const drawParallaxRuins = (
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  screenWidth: number,
  groundY: number,
  factor: number,
  color: string,
  world: WorldId,
  alpha: number,
): void => {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  const spacing = world === 1 ? 168 : 148;
  const offset = (cameraX * factor) % spacing;

  for (let i = -2; i < screenWidth / spacing + 4; i += 1) {
    const seed = hash(`${world}-ruin-${i}`);
    const x = i * spacing - offset;
    const width = 56 + (seed % 46);
    const height = 70 + ((seed >> 4) % 125);
    const top = groundY - height;
    drawRoundedRect(ctx, x, top, width, height, world === 1 ? 2 : 4);
    ctx.fill();

    if (world === 1) {
      ctx.fillRect(x + width * 0.2, top - 18, width * 0.18, 18);
      ctx.fillRect(x + width * 0.6, top - 30, width * 0.16, 30);
    } else {
      ctx.fillStyle = 'rgba(111, 243, 255, 0.32)';
      ctx.fillRect(x + width * 0.2, top + 18, width * 0.5, 3);
      ctx.fillRect(x + width * 0.62, top + 42, 3, height * 0.52);
      ctx.fillStyle = color;
    }
  }

  ctx.restore();
};

const drawNeonGrid = (ctx: CanvasRenderingContext2D, cameraX: number, screenWidth: number, screenHeight: number): void => {
  ctx.save();
  ctx.strokeStyle = 'rgba(105, 245, 255, 0.11)';
  ctx.lineWidth = 1;
  const baseY = screenHeight - 96;
  for (let x = -((cameraX * 0.7) % 80); x < screenWidth + 80; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x + 180, screenHeight);
    ctx.stroke();
  }
  for (let y = baseY; y < screenHeight; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(screenWidth, y);
    ctx.stroke();
  }
  ctx.restore();
};

const drawEntities = (
  ctx: CanvasRenderingContext2D,
  entities: RuntimeRect[],
  world: WorldId,
  data: RenderData,
  alpha: number,
): void => {
  const solids = entities.filter((entity) => entity.kind === 'solid' || entity.kind === 'gate');
  const hazards = entities.filter((entity) => entity.kind === 'hazard');
  const checkpoints = entities.filter((entity) => entity.kind === 'checkpoint');
  const goals = entities.filter((entity) => entity.kind === 'goal');
  const hints = entities.filter((entity) => entity.kind === 'hint' && entity.active);

  for (const entity of solids) {
    if (entity.moving) drawMotionRail(ctx, entity, world, alpha);
    if (entity.kind === 'gate') {
      drawGate(ctx, entity, world, alpha);
    } else {
      drawPlatform(ctx, entity, world, alpha);
    }
  }

  for (const entity of hazards) drawHazard(ctx, entity, world, data.time, alpha);
  for (const entity of checkpoints) drawCheckpoint(ctx, entity, world, data.checkpointId, alpha);
  for (const entity of goals) drawGoal(ctx, entity, world, data.time, alpha);
  for (const entity of hints) drawHint(ctx, entity, world, alpha);
};

const drawMotionRail = (ctx: CanvasRenderingContext2D, entity: RuntimeRect, world: WorldId, alpha: number): void => {
  if (!entity.moving) return;
  const palette = palettes[world];
  ctx.save();
  ctx.globalAlpha = alpha * 0.45;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 12]);
  ctx.beginPath();
  if (entity.moving.axis === 'x') {
    ctx.moveTo(entity.baseX - Math.abs(entity.moving.amplitude), entity.baseY + entity.h / 2);
    ctx.lineTo(entity.baseX + Math.abs(entity.moving.amplitude) + entity.w, entity.baseY + entity.h / 2);
  } else {
    ctx.moveTo(entity.baseX + entity.w / 2, entity.baseY - Math.abs(entity.moving.amplitude));
    ctx.lineTo(entity.baseX + entity.w / 2, entity.baseY + Math.abs(entity.moving.amplitude) + entity.h);
  }
  ctx.stroke();
  ctx.restore();
};

const drawPlatform = (ctx: CanvasRenderingContext2D, entity: RuntimeRect, world: WorldId, alpha: number): void => {
  if (!entity.active && entity.style !== 'vanish') return;

  const palette = palettes[world];
  const vanishAlpha = entity.style === 'vanish' ? (entity.active ? 0.48 + entity.flicker * 0.52 : 0.14) : 1;
  const baseAlpha = alpha * vanishAlpha;
  const topHeight = Math.min(12, entity.h * 0.4);
  const seed = hash(entity.id);

  ctx.save();
  ctx.globalAlpha = baseAlpha;
  ctx.shadowColor = world === 1 ? 'rgba(30, 8, 20, 0.42)' : 'rgba(18, 243, 255, 0.24)';
  ctx.shadowBlur = world === 1 ? 9 : 16;
  ctx.shadowOffsetY = 10;

  const gradient = ctx.createLinearGradient(entity.x, entity.y, entity.x, entity.y + entity.h);
  gradient.addColorStop(0, entity.style === 'moving' ? palette.accent : palette.platformTop);
  gradient.addColorStop(0.18, palette.platform);
  gradient.addColorStop(1, palette.platformDark);
  ctx.fillStyle = gradient;
  drawRoundedRect(ctx, entity.x, entity.y, entity.w, entity.h, 7);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.fillStyle = world === 1 ? 'rgba(255, 235, 165, 0.58)' : 'rgba(190, 255, 255, 0.64)';
  drawRoundedRect(ctx, entity.x + 4, entity.y + 3, entity.w - 8, topHeight, 5);
  ctx.fill();

  ctx.globalAlpha = baseAlpha * 0.42;
  ctx.strokeStyle = world === 1 ? '#3a1c26' : '#7cf4ff';
  ctx.lineWidth = world === 1 ? 2 : 1.5;

  for (let i = 0; i < Math.max(3, Math.floor(entity.w / 78)); i += 1) {
    const tx = entity.x + 22 + ((seed + i * 73) % Math.max(32, entity.w - 44));
    const ty = entity.y + 18 + ((seed >> (i % 8)) % Math.max(8, entity.h - 26));
    ctx.beginPath();
    if (world === 1) {
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + 18 + (seed % 18), ty + 3);
      ctx.lineTo(tx + 8, ty + 12);
    } else {
      ctx.moveTo(tx, entity.y + 12);
      ctx.lineTo(tx, entity.y + entity.h - 8);
      ctx.moveTo(tx - 16, ty);
      ctx.lineTo(tx + 20, ty);
    }
    ctx.stroke();
  }

  if (entity.style === 'vanish') {
    ctx.globalAlpha = alpha * (entity.active ? 0.38 + Math.sin(seed + entity.flicker * 15) * 0.12 : 0.18);
    ctx.strokeStyle = palette.accentAlt;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 8]);
    ctx.strokeRect(entity.x + 5, entity.y + 5, entity.w - 10, entity.h - 10);
  }

  ctx.restore();
};

const drawGate = (ctx: CanvasRenderingContext2D, entity: RuntimeRect, world: WorldId, alpha: number): void => {
  if (!entity.active) return;
  const palette = palettes[world];

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = palette.accentAlt;
  ctx.shadowBlur = 26;

  const gradient = ctx.createLinearGradient(entity.x, entity.y, entity.x + entity.w, entity.y);
  gradient.addColorStop(0, 'rgba(255,255,255,0.08)');
  gradient.addColorStop(0.5, world === 1 ? 'rgba(255, 130, 88, 0.72)' : 'rgba(112, 246, 255, 0.72)');
  gradient.addColorStop(1, 'rgba(255,255,255,0.08)');
  ctx.fillStyle = gradient;
  drawRoundedRect(ctx, entity.x, entity.y, entity.w, entity.h, 7);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 3;
  for (let y = entity.y + 16; y < entity.y + entity.h; y += 24) {
    ctx.beginPath();
    ctx.moveTo(entity.x + 8, y);
    ctx.lineTo(entity.x + entity.w - 8, y + Math.sin(y * 0.06) * 4);
    ctx.stroke();
  }

  ctx.restore();
};

const drawHazard = (
  ctx: CanvasRenderingContext2D,
  entity: RuntimeRect,
  world: WorldId,
  time: number,
  alpha: number,
): void => {
  if (!entity.active) return;
  const palette = palettes[world];

  ctx.save();
  ctx.globalAlpha = alpha;

  if (entity.style === 'barrier') {
    ctx.shadowColor = palette.danger;
    ctx.shadowBlur = 24;
    ctx.fillStyle = world === 1 ? 'rgba(255, 74, 86, 0.5)' : 'rgba(255, 79, 165, 0.5)';
    drawRoundedRect(ctx, entity.x, entity.y, entity.w, entity.h, 6);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let y = entity.y + 8; y < entity.y + entity.h - 4; y += 10) {
      const x = entity.x + entity.w / 2 + Math.sin(time * 10 + y * 0.2) * (entity.w * 0.26);
      if (y === entity.y + 8) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  const teeth = Math.max(3, Math.floor(entity.w / 22));
  const toothW = entity.w / teeth;
  ctx.shadowColor = palette.danger;
  ctx.shadowBlur = 13;
  ctx.fillStyle = palette.danger;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const x = entity.x + i * toothW;
    ctx.moveTo(x, entity.y + entity.h);
    ctx.lineTo(x + toothW * 0.5, entity.y + 2);
    ctx.lineTo(x + toothW, entity.y + entity.h);
  }
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = world === 1 ? '#ffd3a6' : '#d8faff';
  ctx.globalAlpha = alpha * 0.75;
  for (let i = 0; i < teeth; i += 1) {
    const x = entity.x + i * toothW + toothW * 0.42;
    ctx.fillRect(x, entity.y + 10, 2, entity.h - 13);
  }

  ctx.restore();
};

const drawCheckpoint = (
  ctx: CanvasRenderingContext2D,
  entity: RuntimeRect,
  world: WorldId,
  checkpointId: string,
  alpha: number,
): void => {
  if (!entity.active) return;
  const palette = palettes[world];
  const active = checkpointId === entity.id;
  const x = entity.x + entity.w / 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = active ? '#ffffff' : palette.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, entity.y + entity.h);
  ctx.lineTo(x, entity.y + 16);
  ctx.stroke();

  ctx.shadowColor = active ? '#ffffff' : palette.accent;
  ctx.shadowBlur = active ? 24 : 12;
  ctx.fillStyle = active ? '#ffffff' : palette.accent;
  ctx.beginPath();
  ctx.arc(x, entity.y + 18, active ? 15 : 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = active ? palette.accentAlt : palette.platformTop;
  ctx.beginPath();
  ctx.moveTo(x + 2, entity.y + 24);
  ctx.lineTo(x + 48, entity.y + 36);
  ctx.lineTo(x + 2, entity.y + 48);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

const drawGoal = (
  ctx: CanvasRenderingContext2D,
  entity: RuntimeRect,
  world: WorldId,
  time: number,
  alpha: number,
): void => {
  if (!entity.active) return;
  const palette = palettes[world];
  const cx = entity.x + entity.w / 2;
  const cy = entity.y + entity.h / 2;
  const pulse = 0.5 + Math.sin(time * 4) * 0.5;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = palette.accent;
  ctx.shadowBlur = 34;
  const gradient = ctx.createRadialGradient(cx, cy, 6, cx, cy, entity.h * 0.72);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.35, world === 1 ? 'rgba(255, 214, 112, 0.62)' : 'rgba(116, 246, 255, 0.62)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.ellipse(cx, cy, entity.w * 0.52, entity.h * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  for (let i = 0; i < 3; i += 1) {
    ctx.strokeStyle = i % 2 === 0 ? palette.accent : palette.accentAlt;
    ctx.lineWidth = 3 - i * 0.4;
    ctx.globalAlpha = alpha * (0.55 + pulse * 0.25);
    ctx.beginPath();
    ctx.ellipse(cx, cy, entity.w * (0.38 + i * 0.12), entity.h * (0.32 + i * 0.1), time * (0.2 + i * 0.08), 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
};

const drawHint = (ctx: CanvasRenderingContext2D, entity: RuntimeRect, world: WorldId, alpha: number): void => {
  if (!entity.message) return;
  const palette = palettes[world];

  ctx.save();
  ctx.globalAlpha = alpha * 0.92;
  ctx.fillStyle = world === 1 ? 'rgba(35, 19, 30, 0.72)' : 'rgba(5, 18, 34, 0.74)';
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, entity.x, entity.y, entity.w, entity.h, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f7fbff';
  ctx.font = '16px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(entity.message, entity.x + entity.w / 2, entity.y + entity.h / 2 + 1, entity.w - 24);
  ctx.restore();
};

const drawParticles = (ctx: CanvasRenderingContext2D, data: RenderData): void => {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const particle of data.particles) {
    const alpha = Math.max(0, particle.life / particle.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = particle.color;
    ctx.strokeStyle = particle.color;

    if (particle.shape === 'spark') {
      ctx.lineWidth = Math.max(1, particle.size * 0.38);
      ctx.beginPath();
      ctx.moveTo(particle.x - particle.vx * 0.018, particle.y - particle.vy * 0.018);
      ctx.lineTo(particle.x + particle.vx * 0.018, particle.y + particle.vy * 0.018);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
};

const drawPlayer = (ctx: CanvasRenderingContext2D, data: RenderData): void => {
  const p = data.player;
  const world = data.world;
  const palette = palettes[world];
  const cx = p.x + p.w / 2;
  const cy = p.y + p.h / 2;
  const run = Math.sin(data.time * 14) * p.runningAmount;
  const airborne = !p.grounded;
  const lean = airborne ? clamp(p.vy / 900, -0.22, 0.22) : p.vx / 1600;

  ctx.save();
  ctx.translate(cx, cy);

  ctx.globalAlpha = 0.28;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(0, p.h / 2 + 6, p.w * (0.64 + p.runningAmount * 0.12), 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (p.switchGlow > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.globalAlpha = p.switchGlow;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.w * (0.75 + i * 0.3 + (1 - p.switchGlow) * 0.35), p.h * (0.62 + i * 0.16), data.time * (0.7 + i * 0.2), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.rotate(lean);

  ctx.strokeStyle = world === 1 ? '#ffd986' : '#9cf8ff';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-7, 12);
  ctx.lineTo(-10 - run * 5, 24);
  ctx.moveTo(7, 12);
  ctx.lineTo(10 + run * 5, 24);
  ctx.stroke();

  const bodyGradient = ctx.createLinearGradient(0, -26, 0, 22);
  bodyGradient.addColorStop(0, world === 1 ? '#fff0ad' : '#e5fdff');
  bodyGradient.addColorStop(0.35, world === 1 ? '#ff8e68' : '#75dfff');
  bodyGradient.addColorStop(1, world === 1 ? '#522538' : '#102c55');
  ctx.shadowColor = palette.accent;
  ctx.shadowBlur = 14;
  ctx.fillStyle = bodyGradient;
  drawRoundedRect(ctx, -15, -18 + (airborne ? -2 : Math.abs(run) * 1.2), 30, 34, 12);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.fillStyle = world === 1 ? '#321728' : '#071525';
  drawRoundedRect(ctx, -14, -35, 28, 23, 10);
  ctx.fill();

  ctx.fillStyle = palette.accent;
  drawRoundedRect(ctx, p.facing > 0 ? -2 : -12, -27, 14, 4, 2);
  ctx.fill();

  ctx.strokeStyle = world === 1 ? '#ffe6a3' : '#d8fdff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-12, -2);
  ctx.lineTo(-22, 8 + run * 3);
  ctx.moveTo(12, -2);
  ctx.lineTo(22, 8 - run * 3);
  ctx.stroke();

  ctx.restore();
};

const drawTransition = (
  ctx: CanvasRenderingContext2D,
  data: RenderData,
  screenWidth: number,
  screenHeight: number,
): void => {
  if (data.transition <= 0) return;
  const palette = palettes[data.world];
  const t = data.transition;
  const cx = data.player.x + data.player.w / 2 - data.camera.x;
  const cy = data.player.y + data.player.h / 2 - data.camera.y;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = t * 0.72;
  const flash = ctx.createRadialGradient(cx, cy, 0, cx, cy, 260 + (1 - t) * 460);
  flash.addColorStop(0, palette.accent);
  flash.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  flash.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = flash;
  ctx.fillRect(0, 0, screenWidth, screenHeight);

  ctx.strokeStyle = palette.accentAlt;
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i += 1) {
    ctx.globalAlpha = t * (0.48 - i * 0.08);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 80 + (1 - t) * 560 + i * 56, 34 + (1 - t) * 260 + i * 24, Math.sin(data.time + i) * 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.globalCompositeOperation = 'difference';
  ctx.globalAlpha = Math.max(0, t - 0.58) * 0.9;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, screenWidth, screenHeight);
  ctx.restore();
};

const drawVignette = (ctx: CanvasRenderingContext2D, width: number, height: number, world: WorldId): void => {
  ctx.save();
  const gradient = ctx.createRadialGradient(width / 2, height * 0.52, height * 0.12, width / 2, height * 0.52, height * 0.8);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(0.72, 'rgba(0,0,0,0.08)');
  gradient.addColorStop(1, world === 1 ? 'rgba(25, 8, 25, 0.5)' : 'rgba(0, 3, 16, 0.62)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.globalAlpha = world === 1 ? 0.05 : 0.08;
  ctx.fillStyle = '#ffffff';
  for (let y = 0; y < height; y += 4) {
    ctx.fillRect(0, y, width, 1);
  }
  ctx.restore();
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void => {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};
