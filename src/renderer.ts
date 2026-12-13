import type Matter from 'matter-js';
import type { EntityData, Vec2, ViewMode } from './types';
import type { World2D } from './world';

const FONT_SANS =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const FONT_MONO =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

interface ThemeColors {
  bg: string;
  gridDot: string;
  rulerText: string;
  rulerLine: string;
  shadow: string;
  ink: string;
}

const THEMES: Record<ViewMode, ThemeColors> = {
  paper: {
    bg: '#F5F2EB',
    gridDot: 'rgba(20, 20, 20, 0.14)',
    rulerText: 'rgba(20, 20, 20, 0.32)',
    rulerLine: 'rgba(20, 20, 20, 0.08)',
    shadow: '#141414',
    ink: '#141414',
  },
  blueprint: {
    bg: '#0B1D3A',
    gridDot: 'rgba(130, 210, 255, 0.22)',
    rulerText: 'rgba(130, 210, 255, 0.45)',
    rulerLine: 'rgba(130, 210, 255, 0.14)',
    shadow: 'rgba(0, 0, 0, 0.55)',
    ink: '#8AD8FF',
  },
  neon: {
    bg: '#0D0E13',
    gridDot: 'rgba(255, 255, 255, 0.12)',
    rulerText: 'rgba(255, 255, 255, 0.28)',
    rulerLine: 'rgba(255, 255, 255, 0.08)',
    shadow: 'rgba(0, 0, 0, 0.8)',
    ink: '#FFFFFF',
  },
};

export class WorldRenderer {
  private ctx: CanvasRenderingContext2D;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
  }

  public render(world: World2D, includeWatermark = false) {
    const ctx = this.ctx;
    const w = world.width;
    const h = world.height;
    const theme = THEMES[world.viewMode];

    ctx.save();

    // Background fill
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle drafting grid & edge rulers
    this.drawBackdrop(ctx, world, theme);

    // Screen micro-shake
    if (world.shakeTime > 0) {
      const mag = world.shakeIntensity * Math.min(1, world.shakeTime * 5);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    // 1D Flatten transform! Squashes the entire 2D world onto the vertical center line
    const flat = world.flattenFactor;
    if (flat > 0.004) {
      const midY = h * 0.5;
      // Glowing 1D axis laser line
      ctx.save();
      ctx.strokeStyle = world.viewMode === 'paper' ? '#FF3B1F' : '#5CE1E6';
      ctx.lineWidth = 2 + flat * 2;
      ctx.globalAlpha = 0.25 + flat * 0.65;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = world.viewMode === 'paper' ? '#FF3B1F' : '#5CE1E6';
      ctx.globalAlpha = flat * 0.85;
      ctx.fillText('Y = 0.00  [ 1D AXIS ]', 20, midY - 12);
      ctx.restore();

      const scaleY = 1 - flat * 0.962; // down to 0.038 thickness!
      ctx.translate(0, midY);
      ctx.scale(1, scaleY);
      ctx.translate(0, -midY);
    }

    // Highlight bodies about to be sliced when dragging the katana
    const slicePreviewIds =
      world.tool === 'slice' && world.sliceStart && world.sliceEnd
        ? new Set(world.getBodiesIntersectingLine(world.sliceStart, world.sliceEnd))
        : null;

    // Draw Neon trails behind bodies
    if (world.viewMode === 'neon') {
      this.drawTrails(ctx, world);
    }

    // Draw all rigid bodies
    for (const [id, ent] of world.entities) {
      const body = world.bodyMap.get(id);
      if (!body) continue;
      const isHighlighted = slicePreviewIds?.has(id) ?? false;
      this.drawEntity(ctx, world, body, ent, theme, isHighlighted);
    }

    // Draw VFX (shockwaves, particles, slice flashes, comic pops)
    this.drawShockwaves(ctx, world);
    this.drawParticles(ctx, world);
    this.drawSliceFlashes(ctx, world);
    this.drawToolOverlay(ctx, world, theme);
    this.drawComicPops(ctx, world);

    ctx.restore();

    if (includeWatermark) {
      this.drawPostcardStamp(ctx, w, h, world.viewMode);
    }
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, world: World2D, theme: ThemeColors) {
    const w = world.width;
    const h = world.height;
    const step = 28;

    // Architectural drafting lines in Blueprint mode, crisp dot grid in Paper/Neon
    if (world.viewMode === 'blueprint') {
      ctx.strokeStyle = theme.rulerLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = step; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = step; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Major 140px blueprint lines
      ctx.strokeStyle = 'rgba(130, 210, 255, 0.2)';
      ctx.beginPath();
      for (let x = 0; x < w; x += step * 5) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0; y < h; y += step * 5) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = theme.gridDot;
      for (let x = step; x < w; x += step) {
        for (let y = step; y < h; y += step) {
          ctx.fillRect(x - 1, y - 1, 2, 2);
        }
      }
    }

    // Subtle CAD edge ruler ticks
    ctx.strokeStyle = theme.rulerLine;
    ctx.fillStyle = theme.rulerText;
    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.lineWidth = 1;
    for (let x = 100; x < w - 40; x += 100) {
      ctx.beginPath();
      ctx.moveTo(x, h - 8);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 100; y < h - 40; y += 100) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(8, y);
      ctx.stroke();
      if (w > 640) {
        ctx.fillText(`${y}`, 11, y + 3);
      }
    }

    // Chaos Gravity subtle compass indicator in center-background
    if (world.gravityMode === 'chaos' && world.broken) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const r = 46;
      const ax = Math.cos(world.chaosAngle) * r;
      const ay = Math.sin(world.chaosAngle) * r;
      ctx.save();
      ctx.strokeStyle = world.viewMode === 'paper' ? 'rgba(255,59,31,0.22)' : 'rgba(92,225,230,0.28)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + ax, cy + ay);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + ax, cy + ay, 5, 0, Math.PI * 2);
      ctx.fillStyle = world.viewMode === 'paper' ? 'rgba(255,59,31,0.4)' : 'rgba(92,225,230,0.5)';
      ctx.fill();
      ctx.restore();
    }
  }

  private drawTrails(ctx: CanvasRenderingContext2D, world: World2D) {
    for (const ent of world.entities.values()) {
      if (ent.trail.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = ent.neon;
      ctx.lineCap = 'round';
      for (let i = 1; i < ent.trail.length; i++) {
        const alpha = (i / ent.trail.length) * 0.38;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = (i / ent.trail.length) * 8;
        ctx.beginPath();
        ctx.moveTo(ent.trail[i - 1].x, ent.trail[i - 1].y);
        ctx.lineTo(ent.trail[i].x, ent.trail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawEntity(
    ctx: CanvasRenderingContext2D,
    world: World2D,
    body: Matter.Body,
    ent: EntityData,
    theme: ThemeColors,
    sliceHighlight: boolean
  ) {
    ctx.save();
    ctx.translate(body.position.x, body.position.y);

    // Nervous jitter for runaway button even before broken if pointer gets close!
    if (ent.kind === 'runawayBtn' && !world.broken) {
      const dist = Math.hypot(body.position.x - world.pointer.x, body.position.y - world.pointer.y);
      if (dist < 130) {
        const j = ((130 - dist) / 130) * 3.5;
        ctx.translate((Math.random() - 0.5) * j, (Math.random() - 0.5) * j);
      }
    }

    ctx.rotate(body.angle);

    // Draw articulated walking legs behind body if it's a living creature
    if (ent.creature && (!ent.creature.sleeping || ent.kind === 'creature')) {
      this.drawCreatureLegs(ctx, ent, world.viewMode);
    }

    // Tactile offset drop shadow in Paper mode
    if (world.viewMode === 'paper') {
      ctx.save();
      ctx.translate(4, 4);
      this.traceEntityPath(ctx, ent);
      ctx.fillStyle = theme.shadow;
      ctx.fill();
      ctx.restore();
    }

    // Main body fill & clipped content
    ctx.save();
    this.traceEntityPath(ctx, ent);

    if (world.viewMode === 'paper') {
      ctx.fillStyle = ent.fill;
      ctx.fill();
    } else if (world.viewMode === 'blueprint') {
      ctx.fillStyle = 'rgba(138, 216, 255, 0.1)';
      ctx.fill();
    } else {
      // Neon mode
      ctx.fillStyle = 'rgba(20, 22, 30, 0.88)';
      ctx.fill();
    }

    // Clip to exact shard polygon so sliced letters/cards split visually!
    ctx.clip();
    ctx.translate(ent.renderOffset.x, ent.renderOffset.y);
    this.drawEntityInterior(ctx, ent, world.viewMode);
    ctx.restore();

    // Crisp outer border
    this.traceEntityPath(ctx, ent);
    if (sliceHighlight) {
      ctx.strokeStyle = '#FF3B1F';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (world.viewMode === 'paper') {
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else if (world.viewMode === 'blueprint') {
      ctx.strokeStyle = '#8AD8FF';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.save();
      ctx.strokeStyle = ent.neon;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = ent.neon;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.restore();
    }

    // Draw expressive googly eyes on top of creatures & runaway buttons
    if (ent.creature) {
      this.drawCreatureEyes(ctx, world, body, ent);
    }

    // Blueprint mode technical overlays (center-of-mass crosshair + vertex dots + velocity vector)
    if (world.viewMode === 'blueprint') {
      this.drawBlueprintTelemetry(ctx, body, ent);
    }

    ctx.restore();
  }

  private traceEntityPath(ctx: CanvasRenderingContext2D, ent: EntityData) {
    // Un-sliced rectangular/pill shapes get crisp rounded corners; sliced shards use exact convex polygon
    if (ent.sliceDepth === 0 && ent.cornerRadius && ent.localVerts.length === 4) {
      const w = ent.origWidth;
      const h = ent.origHeight;
      const r = Math.min(ent.cornerRadius, w * 0.5, h * 0.5);
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
      return;
    }

    const verts = ent.localVerts;
    ctx.beginPath();
    if (verts.length > 0) {
      ctx.moveTo(verts[0].x, verts[0].y);
      for (let i = 1; i < verts.length; i++) {
        ctx.lineTo(verts[i].x, verts[i].y);
      }
      ctx.closePath();
    }
  }

  private drawEntityInterior(ctx: CanvasRenderingContext2D, ent: EntityData, viewMode: ViewMode) {
    const fg = viewMode === 'paper' ? ent.ink : viewMode === 'blueprint' ? '#D6F2FF' : ent.neon;

    if (ent.kind === 'letter' && ent.label) {
      const fontSize = Math.round(ent.origHeight * 0.64);
      ctx.fillStyle = fg;
      ctx.font = `900 ${fontSize}px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ent.label, 0, ent.label === '.' ? -fontSize * 0.14 : fontSize * 0.04);

      // Tiny corner registration tick like Swiss print typography
      if (ent.label !== '.') {
        ctx.font = `700 8px ${FONT_MONO}`;
        ctx.globalAlpha = 0.45;
        ctx.textAlign = 'left';
        ctx.fillText('2D', -ent.origWidth * 0.5 + 6, -ent.origHeight * 0.5 + 11);
        ctx.globalAlpha = 1;
      }
    } else if (ent.kind === 'card') {
      const hw = ent.origWidth * 0.5;
      const hh = ent.origHeight * 0.5;
      // Top mini-window header bar inside the card
      ctx.fillStyle = viewMode === 'paper' ? 'rgba(20,20,20,0.06)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(-hw, -hh, ent.origWidth, 26);
      ctx.strokeStyle = viewMode === 'paper' ? '#141414' : fg;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh + 26);
      ctx.lineTo(hw, -hh + 26);
      ctx.stroke();

      // Three tiny dots
      const dots = ['#FF3B1F', '#FFD23F', '#B8FF3B'];
      dots.forEach((col, i) => {
        ctx.beginPath();
        ctx.arc(-hw + 14 + i * 12, -hh + 13, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = viewMode === 'blueprint' ? '#8AD8FF' : col;
        ctx.fill();
        if (viewMode === 'paper') {
          ctx.strokeStyle = '#141414';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      });

      // Header title
      ctx.fillStyle = fg;
      ctx.font = `800 10px ${FONT_MONO}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(ent.label ?? '', hw - 12, -hh + 13);

      // Body copy lines
      const lines = (ent.sublabel ?? '').split('\n');
      ctx.textAlign = 'center';
      ctx.font = `600 ${ent.origWidth < 360 ? 12 : 14}px ${FONT_SANS}`;
      lines.forEach((line, idx) => {
        ctx.fillText(line, 0, -2 + idx * 21);
      });
    } else if (ent.kind === 'dangerBtn' || ent.kind === 'runawayBtn') {
      ctx.fillStyle = fg;
      ctx.font = `900 ${ent.origWidth < 160 ? 13 : 15}px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ent.label ?? '', 0, 1);

      // Subtle inner highlight stripe
      if (viewMode === 'paper') {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-ent.origWidth * 0.36, -ent.origHeight * 0.5 + 6);
        ctx.lineTo(ent.origWidth * 0.36, -ent.origHeight * 0.5 + 6);
        ctx.stroke();
      }
    } else if (ent.kind === 'sticker' || ent.kind === 'badge') {
      ctx.fillStyle = fg;
      ctx.font = `800 12px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ent.label ?? '', 0, 1);
    } else if (ent.kind === 'anvil') {
      ctx.fillStyle = fg;
      ctx.font = `900 18px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ent.label ?? '404 t', 0, -4);
      // Metallic rivets
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(-32, -22, 3, 0, Math.PI * 2);
      ctx.arc(32, -22, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (ent.kind === 'slime') {
      // Cute glossy highlight arc + bouncy face
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(-7, -9, 7, 4, -0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(-6, -2, 2.5, 0, Math.PI * 2);
      ctx.arc(6, -2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = fg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 2, 5, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    } else if (ent.kind === 'duck') {
      // Minimalist geometric rubber duck icon
      ctx.fillStyle = '#FF6B1A';
      ctx.beginPath();
      ctx.moveTo(16, -4);
      ctx.lineTo(31, 0);
      ctx.lineTo(16, 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(7, -6, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = fg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-8, 6, 10, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else if (ent.kind === 'domino') {
      ctx.strokeStyle = fg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(0, -22, 4, 0, Math.PI * 2);
      ctx.arc(-6, 18, 3.5, 0, Math.PI * 2);
      ctx.arc(6, 28, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (ent.kind === 'creature' && ent.creature?.stroke && ent.creature.stroke.length > 1) {
      // Draw the user's exact hand-drawn squiggle inside the living creature!
      const s = ent.creature.stroke;
      ctx.strokeStyle = viewMode === 'paper' ? 'rgba(20,20,20,0.28)' : fg;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s[0].x, s[0].y);
      for (let i = 1; i < s.length; i++) {
        ctx.lineTo(s[i].x, s[i].y);
      }
      ctx.stroke();
    }
  }

  private drawCreatureLegs(ctx: CanvasRenderingContext2D, ent: EntityData, viewMode: ViewMode) {
    const c = ent.creature;
    if (!c) return;
    if (ent.kind === 'runawayBtn' && c.sleeping) return;

    const strokeColor = viewMode === 'paper' ? '#141414' : viewMode === 'blueprint' ? '#8AD8FF' : ent.neon;
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let side = -1; side <= 1; side += 2) {
      const phase = c.walkPhase + (side === -1 ? 0 : Math.PI);
      const hipX = side * c.legSpread * 0.55;
      const hipY = c.legBaseY - 2;
      const swing = c.sleeping ? 0 : Math.sin(phase) * (c.panicTimer > 0 ? 12 : 8);
      const lift = c.sleeping ? 0 : Math.max(0, Math.cos(phase)) * (c.panicTimer > 0 ? 8 : 5);
      const footX = hipX + swing;
      const footY = hipY + c.legLength - lift;
      const kneeX = (hipX + footX) * 0.5 + c.dir * 3;
      const kneeY = (hipY + footY) * 0.5 - 2;

      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.quadraticCurveTo(kneeX, kneeY, footX, footY);
      // Little sneaker foot
      ctx.lineTo(footX + c.dir * 6, footY);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCreatureEyes(
    ctx: CanvasRenderingContext2D,
    world: World2D,
    body: Matter.Body,
    ent: EntityData
  ) {
    const c = ent.creature;
    if (!c) return;
    // Runaway button only pops eyes out once broken or when mouse is close!
    if (ent.kind === 'runawayBtn' && !world.broken) {
      const dist = Math.hypot(body.position.x - world.pointer.x, body.position.y - world.pointer.y);
      if (dist > 140) return;
    }

    const r = 7.2 * c.eyeScale;
    const spacing = 8.4 * c.eyeScale;
    const ex = c.eyeOffset.x;
    const ey = c.eyeOffset.y;

    // Direction toward pointer in local space
    const dx = world.pointer.x - body.position.x;
    const dy = world.pointer.y - body.position.y;
    const cos = Math.cos(-body.angle);
    const sin = Math.sin(-body.angle);
    const ldx = dx * cos - dy * sin;
    const ldy = dx * sin + dy * cos;
    const ang = Math.atan2(ldy, ldx);
    const pupilDist = r * 0.36;

    ctx.save();
    for (let side = -1; side <= 1; side += 2) {
      const cx = ex + side * spacing;
      const cy = ey;

      if (c.sleeping) {
        // Cute closed sleeping arc
        ctx.strokeStyle = world.viewMode === 'paper' ? '#141414' : '#FFFFFF';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy + 1, r * 0.65, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      } else if (c.blinkLeft > 0) {
        ctx.strokeStyle = world.viewMode === 'paper' ? '#141414' : '#FFFFFF';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.7, cy);
        ctx.lineTo(cx + r * 0.7, cy);
        ctx.stroke();
      } else {
        const scale = c.panicTimer > 0 ? 1.18 : 1;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#141414';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pupil
        const px = cx + Math.cos(ang) * pupilDist;
        const py = cy + Math.sin(ang) * pupilDist;
        ctx.fillStyle = '#141414';
        ctx.beginPath();
        ctx.arc(px, py, r * (c.panicTimer > 0 ? 0.34 : 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Floating Zzz when sleeping
    if (c.sleeping && ent.kind === 'creature') {
      const bob = Math.sin(world.time * 2.5) * 4;
      ctx.fillStyle = world.viewMode === 'paper' ? '#141414' : '#8AD8FF';
      ctx.font = `800 11px ${FONT_MONO}`;
      ctx.fillText('z', ex + 16, ey - 14 + bob);
      ctx.font = `800 14px ${FONT_MONO}`;
      ctx.fillText('Z', ex + 24, ey - 24 - bob * 0.6);
    }

    // Little open "O" mouth when panicking!
    if (!c.sleeping && c.panicTimer > 0 && ent.kind === 'creature') {
      ctx.fillStyle = '#FF3B1F';
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(ex, ey + r * 1.45, r * 0.48, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBlueprintTelemetry(ctx: CanvasRenderingContext2D, body: Matter.Body, ent: EntityData) {
    ctx.save();
    // Center of mass crosshair
    ctx.strokeStyle = '#FFD23F';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(5, 0);
    ctx.moveTo(0, -5);
    ctx.lineTo(0, 5);
    ctx.stroke();

    // Vertex nodes
    ctx.fillStyle = '#5CE1E6';
    for (const v of ent.localVerts) {
      ctx.fillRect(v.x - 2, v.y - 2, 4, 4);
    }

    // Velocity vector (un-rotate so vector points in true world direction)
    const speed = Math.hypot(body.velocity.x, body.velocity.y);
    if (speed > 0.6) {
      ctx.rotate(-body.angle);
      const vx = body.velocity.x * 7;
      const vy = body.velocity.y * 7;
      ctx.strokeStyle = '#FF70A6';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(vx, vy);
      ctx.stroke();
      ctx.fillStyle = '#FF70A6';
      ctx.beginPath();
      ctx.arc(vx, vy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawToolOverlay(ctx: CanvasRenderingContext2D, world: World2D, theme: ThemeColors) {
    // Grab elastic band
    if (world.grabbedBody && world.grabConstraint) {
      const anchor = world.getGrabWorldAnchor();
      if (anchor) {
        ctx.save();
        ctx.strokeStyle = world.viewMode === 'paper' ? '#FF3B1F' : '#5CE1E6';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(anchor.x, anchor.y);
        ctx.lineTo(world.pointer.x, world.pointer.y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = world.viewMode === 'paper' ? '#FF3B1F' : '#5CE1E6';
        ctx.beginPath();
        ctx.arc(anchor.x, anchor.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(world.pointer.x, world.pointer.y, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Active freehand Draw-to-Life ink stroke
    if (world.activeStroke.length > 1) {
      const pts = world.activeStroke;
      ctx.save();
      ctx.strokeStyle = world.viewMode === 'paper' ? '#141414' : '#B8FF3B';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Active Katana slice preview line
    if (world.sliceStart && world.sliceEnd) {
      ctx.save();
      ctx.strokeStyle = '#FF3B1F';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(world.sliceStart.x, world.sliceStart.y);
      ctx.lineTo(world.sliceEnd.x, world.sliceEnd.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Endpoints
      ctx.fillStyle = '#FF3B1F';
      ctx.beginPath();
      ctx.arc(world.sliceStart.x, world.sliceStart.y, 5, 0, Math.PI * 2);
      ctx.arc(world.sliceEnd.x, world.sliceEnd.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Active Black Hole / Vortex
    if (world.vortexPos) {
      const vp = world.vortexPos;
      const r = 24 + world.vortexStrength * 22;
      ctx.save();
      ctx.translate(vp.x, vp.y);

      // Swirling accretion rings
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate(world.time * (3.5 - i * 0.9) * (i % 2 === 0 ? 1 : -1));
        ctx.strokeStyle = i === 0 ? '#C77DFF' : i === 1 ? '#5CE1E6' : theme.ink;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([16, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, r + 14 + i * 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Event horizon core
      ctx.fillStyle = '#09090D';
      ctx.strokeStyle = '#C77DFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D, world: World2D) {
    for (const s of world.shockwaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2 + alpha * 6;
      ctx.globalAlpha = alpha * 0.85;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, world: World2D) {
    for (const p of world.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'confetti') {
        ctx.fillRect(-p.size * 0.5, -p.size * 0.28, p.size, p.size * 0.56);
      } else {
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
      }
      ctx.restore();
    }
  }

  private drawSliceFlashes(ctx: CanvasRenderingContext2D, world: World2D) {
    for (const f of world.sliceFlashes) {
      const alpha = Math.max(0, f.life / f.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 8 * alpha;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(f.a.x, f.a.y);
      ctx.lineTo(f.b.x, f.b.y);
      ctx.stroke();

      ctx.strokeStyle = '#FF3B1F';
      ctx.lineWidth = 3 * alpha;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawComicPops(ctx: CanvasRenderingContext2D, world: World2D) {
    for (const c of world.comicPops) {
      const alpha = Math.min(1, (c.life / c.maxLife) * 2.2);
      const popScale = c.scale * (0.9 + Math.sin((1 - c.life / c.maxLife) * Math.PI) * 0.22);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.scale(popScale, popScale);

      ctx.font = `900 18px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#141414';
      ctx.lineJoin = 'round';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);
      ctx.restore();
    }
  }

  private drawPostcardStamp(ctx: CanvasRenderingContext2D, w: number, h: number, viewMode: ViewMode) {
    ctx.save();
    const boxW = 148;
    const boxH = 38;
    const x = w - boxW - 18;
    const y = h - boxH - 18;
    ctx.fillStyle = viewMode === 'paper' ? '#141414' : '#F5F2EB';
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, 8);
    ctx.fill();
    ctx.fillStyle = viewMode === 'paper' ? '#F5F2EB' : '#141414';
    ctx.font = `900 15px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('2d.wtf', x + boxW * 0.5, y + boxH * 0.5 + 1);
    ctx.restore();
  }

  public exportSnapshot(world: World2D): string {
    this.render(world, true);
    const url = this.canvas.toDataURL('image/png');
    this.render(world, false);
    return url;
  }
}

export type { Vec2 };
