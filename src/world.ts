import Matter from 'matter-js';
import type { SoundEngine } from './audio';
import {
  buildCreatureHull,
  ensureClockwiseScreen,
  getLocalBounds,
  localToWorld,
  polygonArea,
  polygonCentroid,
  rectVertices,
  regularPolygonVertices,
  simplifyStroke,
  sliceConvexPolygon,
  worldToLocalPoint,
} from './geometry';
import { COPY } from './i18n';
import type {
  ComicPop,
  CreatureState,
  EntityData,
  EntityKind,
  GravityMode,
  Lang,
  Particle,
  Shockwave,
  SliceFlash,
  ToolMode,
  Vec2,
  ViewMode,
} from './types';

const { Bodies, Body, Composite, Constraint, Engine, Events, Query, Vector } = Matter;

const MAX_DYNAMIC_ENTITIES = 78;

const CREATURE_PALETTE = [
  { fill: '#FFD23F', ink: '#141414', neon: '#FFE066' },
  { fill: '#B8FF3B', ink: '#141414', neon: '#B8FF3B' },
  { fill: '#FF70A6', ink: '#141414', neon: '#FF70A6' },
  { fill: '#5CE1E6', ink: '#141414', neon: '#5CE1E6' },
  { fill: '#FF9F1C', ink: '#141414', neon: '#FF9F1C' },
  { fill: '#C77DFF', ink: '#141414', neon: '#C77DFF' },
];

export interface WorldCallbacks {
  onToast: (msg: string) => void;
  onStateChange: () => void;
}

export class World2D {
  public engine: Matter.Engine;
  public entities = new Map<number, EntityData>();
  public bodyMap = new Map<number, Matter.Body>();
  private walls: Matter.Body[] = [];

  public width = 1280;
  public height = 800;

  public broken = false;
  public tool: ToolMode = 'grab';
  public gravityMode: GravityMode = 'normal';
  public viewMode: ViewMode = 'paper';
  public lang: Lang = 'en';
  public flattened = false;
  public flattenFactor = 0; // 0 = 2D, 1 = 1D flat line

  public pointer: Vec2 = { x: -999, y: -999 };
  public pointerDown = false;
  public activeStroke: Vec2[] = [];
  public sliceStart: Vec2 | null = null;
  public sliceEnd: Vec2 | null = null;
  public vortexPos: Vec2 | null = null;
  public vortexStrength = 0;

  public grabConstraint: Matter.Constraint | null = null;
  public grabbedBody: Matter.Body | null = null;
  private grabPointerOffset: Vec2 = { x: 0, y: 0 };
  private pointerVel: Vec2 = { x: 0, y: 0 };
  private lastPointer: Vec2 = { x: 0, y: 0 };

  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public comicPops: ComicPop[] = [];
  public sliceFlashes: SliceFlash[] = [];
  public shakeTime = 0;
  public shakeIntensity = 0;
  public time = 0;
  public chaosAngle = Math.PI * 0.5;

  private spawnIndex = 0;
  private sound: SoundEngine;
  private callbacks: WorldCallbacks;
  private hasShownCreatureToast = false;

  constructor(sound: SoundEngine, callbacks: WorldCallbacks, lang: Lang) {
    this.sound = sound;
    this.callbacks = callbacks;
    this.lang = lang;

    this.engine = Engine.create({
      gravity: { x: 0, y: 1.15, scale: 0.001 },
      positionIterations: 8,
      velocityIterations: 6,
    });

    this.setupCollisionAudio();
  }

  private setupCollisionAudio() {
    Events.on(this.engine, 'collisionStart', (event) => {
      if (!this.broken) return;
      for (const pair of event.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        const rvx = a.velocity.x - b.velocity.x;
        const rvy = a.velocity.y - b.velocity.y;
        const speed = Math.hypot(rvx, rvy);
        if (speed < 1.8) continue;

        const ea = this.entities.get(a.id);
        const eb = this.entities.get(b.id);

        if (ea?.kind === 'slime' || eb?.kind === 'slime') {
          if (speed > 3.2) this.sound.playBoing(0.85 + Math.random() * 0.4);
        } else if (ea?.kind === 'anvil' || eb?.kind === 'anvil') {
          this.sound.playClack(Math.min(1, speed / 12), true);
          if (speed > 7) this.triggerShake(0.18, Math.min(9, speed * 0.6));
        } else {
          this.sound.playClack(Math.min(1, speed / 14), false);
        }

        // Creature startled on hard impact
        if (speed > 6.5) {
          if (ea?.creature) ea.creature.panicTimer = Math.max(ea.creature.panicTimer, 0.7);
          if (eb?.creature) eb.creature.panicTimer = Math.max(eb.creature.panicTimer, 0.7);
        }

        // Impact sparks
        if (speed > 6 && pair.collision.supports.length > 0) {
          const pt = pair.collision.supports[0];
          this.emitSparks(pt.x, pt.y, Math.min(8, Math.floor(speed * 0.6)));
        }
      }
    });
  }

  public resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.rebuildWalls();

    // If not broken yet, cleanly re-layout the pristine webpage
    if (!this.broken && this.entities.size > 0) {
      this.reset(true);
    } else {
      // Keep loose bodies inside viewport
      for (const body of this.bodyMap.values()) {
        if (body.isStatic) continue;
        const clampedX = Math.max(40, Math.min(width - 40, body.position.x));
        const clampedY = Math.max(70, Math.min(height - 90, body.position.y));
        if (clampedX !== body.position.x || clampedY !== body.position.y) {
          Body.setPosition(body, { x: clampedX, y: clampedY });
        }
      }
    }
  }

  private rebuildWalls() {
    for (const w of this.walls) {
      Composite.remove(this.engine.world, w);
    }
    const t = 140;
    const topMargin = 0;
    const bottomMargin = 0;
    const wallOpts: Matter.IChamferableBodyDefinition = {
      isStatic: true,
      restitution: 0.65,
      friction: 0.35,
      label: 'wall',
    };
    this.walls = [
      Bodies.rectangle(this.width * 0.5, this.height - bottomMargin + t * 0.5, this.width + t * 2, t, wallOpts),
      Bodies.rectangle(this.width * 0.5, topMargin - t * 0.5, this.width + t * 2, t, wallOpts),
      Bodies.rectangle(-t * 0.5, this.height * 0.5, t, this.height + t * 2, wallOpts),
      Bodies.rectangle(this.width + t * 0.5, this.height * 0.5, t, this.height + t * 2, wallOpts),
    ];
    Composite.add(this.engine.world, this.walls);
  }

  public setLang(lang: Lang) {
    this.lang = lang;
    const copy = COPY[lang];
    for (const ent of this.entities.values()) {
      if (ent.kind === 'card') {
        ent.label = copy.cardTitle;
        ent.sublabel = copy.cardBody;
      } else if (ent.kind === 'dangerBtn') {
        ent.label = copy.dangerBtn;
      } else if (ent.kind === 'runawayBtn') {
        ent.label = copy.runawayBtn;
      } else if (ent.kind === 'sticker') {
        ent.label = copy.stickerText;
      } else if (ent.kind === 'badge') {
        ent.label = copy.badgeText;
      }
    }
    this.callbacks.onStateChange();
  }

  public reset(silent = false) {
    this.releaseGrab();
    this.vortexPos = null;
    this.sound.stopVortex();
    this.activeStroke = [];
    this.sliceStart = null;
    this.sliceEnd = null;
    this.flattened = false;

    // Clear all non-wall bodies
    for (const body of this.bodyMap.values()) {
      Composite.remove(this.engine.world, body);
    }
    this.entities.clear();
    this.bodyMap.clear();
    this.particles = [];
    this.shockwaves = [];
    this.comicPops = [];
    this.sliceFlashes = [];

    this.broken = false;
    this.buildInitialWebpage();

    if (!silent) {
      this.sound.playTick(true);
      this.callbacks.onToast(COPY[this.lang].toasts.reset);
    }
    this.callbacks.onStateChange();
  }

  private registerBody(body: Matter.Body, data: Omit<EntityData, 'id' | 'localVerts' | 'trail'>, startFrozen = false): Matter.Body {
    const localVerts = ensureClockwiseScreen(
      body.vertices.map((v) => worldToLocalPoint(v, body.position, body.angle))
    );
    const entity: EntityData = {
      ...data,
      id: body.id,
      localVerts,
      trail: [],
    };
    if (startFrozen) {
      Body.setStatic(body, true);
    }
    this.entities.set(body.id, entity);
    this.bodyMap.set(body.id, body);
    Composite.add(this.engine.world, body);
    this.enforceEntityLimit();
    return body;
  }

  private enforceEntityLimit() {
    if (this.entities.size <= MAX_DYNAMIC_ENTITIES) return;
    let removed = false;
    for (const [id, ent] of this.entities) {
      if (this.entities.size <= MAX_DYNAMIC_ENTITIES - 6) break;
      // Prefer recycling tiny shards or older non-hero pieces
      if (ent.sliceDepth > 0 || ent.kind === 'domino' || ent.kind === 'slime' || ent.kind === 'creature') {
        const b = this.bodyMap.get(id);
        if (b && b !== this.grabbedBody) {
          Composite.remove(this.engine.world, b);
          this.entities.delete(id);
          this.bodyMap.delete(id);
          removed = true;
        }
      }
    }
    if (removed) {
      this.callbacks.onToast(COPY[this.lang].toasts.tooMany);
    }
  }

  /** Constructs the pristine, deceptive "Completely Normal Webpage" layout */
  private buildInitialWebpage() {
    const w = this.width;
    const h = this.height;
    const isNarrow = w < 640;
    const cx = w * 0.5;
    const copy = COPY[this.lang];

    // Responsive sizing for the giant "2 D . W T F" hero tiles
    const chars = ['2', 'D', '.', 'W', 'T', 'F'];
    const palette = [
      { fill: '#FF3B1F', ink: '#F5F2EB', neon: '#FF5238' },
      { fill: '#FFD23F', ink: '#141414', neon: '#FFE066' },
      { fill: '#141414', ink: '#F5F2EB', neon: '#FFFFFF' },
      { fill: '#2563EB', ink: '#F5F2EB', neon: '#5CA4FF' },
      { fill: '#B8FF3B', ink: '#141414', neon: '#B8FF3B' },
      { fill: '#FF70A6', ink: '#141414', neon: '#FF70A6' },
    ];

    const tileGap = isNarrow ? 7 : 12;
    const maxRowW = Math.min(w - 36, 700);
    const tileW = Math.min(isNarrow ? 50 : 96, Math.floor((maxRowW - tileGap * 5) / 5.55));
    const dotW = Math.max(30, Math.round(tileW * 0.56));
    const tileH = Math.round(tileW * 1.18);

    const totalRowW = tileW * 5 + dotW + tileGap * 5;
    let cursorX = cx - totalRowW * 0.5;
    const heroY = Math.max(122, h * (isNarrow ? 0.23 : 0.25));

    chars.forEach((ch, idx) => {
      const bw = ch === '.' ? dotW : tileW;
      const bh = ch === '.' ? dotW : tileH;
      const bx = cursorX + bw * 0.5;
      const by = ch === '.' ? heroY + (tileH - dotW) * 0.5 : heroY;
      cursorX += bw + tileGap;

      const body = Bodies.rectangle(bx, by, bw, bh, {
        restitution: 0.45,
        friction: 0.4,
        density: 0.0024,
      });
      this.registerBody(
        body,
        {
          kind: 'letter',
          fill: palette[idx].fill,
          ink: palette[idx].ink,
          neon: palette[idx].neon,
          label: ch,
          origWidth: bw,
          origHeight: bh,
          renderOffset: { x: 0, y: 0 },
          sliceDepth: 0,
          sliceable: true,
          cornerRadius: ch === '.' ? bw * 0.5 : 10,
        },
        true
      );
    });

    // Editorial intro card underneath hero
    const cardW = Math.min(w - 40, isNarrow ? 340 : 480);
    const cardH = isNarrow ? 104 : 112;
    const cardY = heroY + tileH * 0.5 + 26 + cardH * 0.5;
    const cardBody = Bodies.rectangle(cx, cardY, cardW, cardH, {
      restitution: 0.35,
      friction: 0.45,
      density: 0.002,
    });
    this.registerBody(
      cardBody,
      {
        kind: 'card',
        fill: '#FFFDF8',
        ink: '#141414',
        neon: '#5CE1E6',
        label: copy.cardTitle,
        sublabel: copy.cardBody,
        origWidth: cardW,
        origHeight: cardH,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
        cornerRadius: 12,
      },
      true
    );

    // Interactive bait row: DO NOT PRESS button + TRY CLICKING ME runaway button
    const btnY = cardY + cardH * 0.5 + (isNarrow ? 44 : 50);
    const dangerW = isNarrow ? 148 : 190;
    const dangerH = isNarrow ? 48 : 54;
    const runW = isNarrow ? 156 : 196;
    const runH = isNarrow ? 48 : 54;
    const btnGap = isNarrow ? 12 : 20;

    const dangerX = cx - (runW + btnGap) * 0.5;
    const runX = cx + (dangerW + btnGap) * 0.5;

    const dangerBody = Bodies.rectangle(dangerX, btnY, dangerW, dangerH, {
      restitution: 0.55,
      friction: 0.35,
      density: 0.0025,
    });
    this.registerBody(
      dangerBody,
      {
        kind: 'dangerBtn',
        fill: '#FF3B1F',
        ink: '#FFFDF8',
        neon: '#FF3B1F',
        label: copy.dangerBtn,
        origWidth: dangerW,
        origHeight: dangerH,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
        cornerRadius: 12,
        clicks: 0,
      },
      true
    );

    const runBody = Bodies.rectangle(runX, btnY, runW, runH, {
      restitution: 0.72,
      friction: 0.25,
      density: 0.0018,
    });
    this.registerBody(
      runBody,
      {
        kind: 'runawayBtn',
        fill: '#FFD23F',
        ink: '#141414',
        neon: '#FFE066',
        label: copy.runawayBtn,
        origWidth: runW,
        origHeight: runH,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
        cornerRadius: 26,
        creature: {
          dir: 1,
          walkPhase: 0,
          blinkTimer: 2,
          blinkLeft: 0,
          hopTimer: 1.5,
          panicTimer: 0,
          sleeping: true,
          eyeOffset: { x: 0, y: -runH * 0.5 - 6 },
          legBaseY: runH * 0.5,
          legSpread: 26,
          legLength: 16,
          eyeScale: 0.8,
        },
      },
      true
    );

    // Decorative cheeky stickers & sleeping doodle buddy
    const stickerY = btnY + dangerH * 0.5 + (isNarrow ? 44 : 52);
    if (stickerY < h - 115) {
      // "0.00% 3D" tilted badge on the left
      const stW = 114;
      const stH = 38;
      const stBody = Bodies.rectangle(cx - (isNarrow ? 82 : 148), stickerY, stW, stH, {
        angle: -0.09,
        restitution: 0.55,
        friction: 0.35,
      });
      this.registerBody(
        stBody,
        {
          kind: 'sticker',
          fill: '#B8FF3B',
          ink: '#141414',
          neon: '#B8FF3B',
          label: copy.stickerText,
          origWidth: stW,
          origHeight: stH,
          renderOffset: { x: 0, y: 0 },
          sliceDepth: 0,
          sliceable: true,
          cornerRadius: 8,
        },
        true
      );

      // "404 GRAVITY" dark badge on the right
      const bgW = 136;
      const bgH = 38;
      const bgBody = Bodies.rectangle(cx + (isNarrow ? 82 : 148), stickerY, bgW, bgH, {
        angle: 0.07,
        restitution: 0.45,
        friction: 0.4,
      });
      this.registerBody(
        bgBody,
        {
          kind: 'badge',
          fill: '#141414',
          ink: '#F5F2EB',
          neon: '#5CE1E6',
          label: copy.badgeText,
          origWidth: bgW,
          origHeight: bgH,
          renderOffset: { x: 0, y: 0 },
          sliceDepth: 0,
          sliceable: true,
          cornerRadius: 8,
        },
        true
      );
    }

    // A tiny cute sleeping doodle blob chilling between the two stickers
    const blobRadius = isNarrow ? 21 : 24;
    const blobX = cx;
    const blobY = stickerY < h - 115 ? stickerY - 4 : cardY - cardH * 0.5 - blobRadius - 4;
    const blobVerts = regularPolygonVertices(blobRadius, 10);
    const blobBody = Bodies.fromVertices(blobX, blobY, [blobVerts], {
      restitution: 0.65,
      friction: 0.4,
      density: 0.0018,
    });
    this.registerBody(
      blobBody,
      {
        kind: 'creature',
        fill: '#5CE1E6',
        ink: '#141414',
        neon: '#5CE1E6',
        origWidth: blobRadius * 2,
        origHeight: blobRadius * 2,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
        creature: {
          dir: -1,
          walkPhase: 0,
          blinkTimer: 2.5,
          blinkLeft: 0,
          hopTimer: 1.2,
          panicTimer: 0,
          sleeping: true,
          eyeOffset: { x: 0, y: -4 },
          legBaseY: blobRadius * 0.72,
          legSpread: blobRadius * 0.45,
          legLength: 14,
          eyeScale: 1,
        },
      },
      true
    );
  }

  /** Shatters the pristine webpage into live 2D physics! */
  public breakThePlane(reason: 'btn' | 'touch' | 'slice', origin?: Vec2) {
    if (this.broken) return;
    this.broken = true;
    this.sound.playShatter();
    this.triggerShake(0.28, 8);

    const cx = origin?.x ?? this.width * 0.5;
    const cy = origin?.y ?? this.height * 0.5;

    for (const [id, body] of this.bodyMap) {
      const ent = this.entities.get(id);
      if (body.isStatic) {
        Body.setStatic(body, false);
      }
      if (ent?.creature) {
        ent.creature.sleeping = false;
        ent.creature.panicTimer = 1.1;
      }

      // Give a playful scatter impulse so the collapse feels theatrical
      const dx = body.position.x - cx;
      const dy = body.position.y - cy;
      const dist = Math.max(40, Math.hypot(dx, dy));
      const power = reason === 'btn' ? 8.5 : 3.2;
      Body.setVelocity(body, {
        x: (dx / dist) * power + (Math.random() - 0.5) * 3.5,
        y: (dy / dist) * power - (reason === 'btn' ? 5.5 : 1.8) + (Math.random() - 0.5) * 2.5,
      });
      Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.16);
    }

    if (reason === 'btn') {
      this.shockwaves.push({
        x: cx,
        y: cy,
        radius: 10,
        maxRadius: 260,
        life: 0.48,
        maxLife: 0.48,
        color: '#FF3B1F',
      });
      this.spawnComicPop(cx, cy - 30, 'WTF?!', '#FF3B1F', 1.35);
      this.emitConfetti(cx, cy, 26);
      this.callbacks.onToast(COPY[this.lang].toasts.brokeByBtn);
    } else if (reason === 'slice') {
      this.callbacks.onToast(COPY[this.lang].toasts.brokeBySlice);
    } else {
      this.spawnComicPop(cx, cy - 20, 'OOPS!', '#FFD23F', 1.15);
      this.callbacks.onToast(COPY[this.lang].toasts.brokeByTouch);
    }
    this.callbacks.onStateChange();
  }

  public cycleGravity(): GravityMode {
    const order: GravityMode[] = ['normal', 'zero', 'chaos', 'reverse'];
    const next = order[(order.indexOf(this.gravityMode) + 1) % order.length];
    this.gravityMode = next;
    this.sound.playTick(true);

    if (!this.broken) this.breakThePlane('touch');

    const t = COPY[this.lang].toasts;
    if (next === 'normal') {
      this.engine.gravity.x = 0;
      this.engine.gravity.y = 1.15;
      this.callbacks.onToast(t.gravityNormal);
    } else if (next === 'zero') {
      this.engine.gravity.x = 0;
      this.engine.gravity.y = 0;
      // Nudge everything gently into float
      for (const b of this.bodyMap.values()) {
        Body.setVelocity(b, {
          x: b.velocity.x + (Math.random() - 0.5) * 3,
          y: b.velocity.y - 1.5 - Math.random() * 2,
        });
      }
      this.callbacks.onToast(t.gravityZero);
    } else if (next === 'reverse') {
      this.engine.gravity.x = 0;
      this.engine.gravity.y = -1.1;
      this.callbacks.onToast(t.gravityReverse);
    } else {
      this.callbacks.onToast(t.gravityChaos);
    }
    this.callbacks.onStateChange();
    return next;
  }

  public cycleView(): ViewMode {
    const order: ViewMode[] = ['paper', 'blueprint', 'neon'];
    this.viewMode = order[(order.indexOf(this.viewMode) + 1) % order.length];
    this.sound.playTick(false);
    this.callbacks.onStateChange();
    return this.viewMode;
  }

  public toggleFlatten(): boolean {
    if (!this.broken) this.breakThePlane('touch');
    this.flattened = !this.flattened;
    this.sound.playFlatten(this.flattened);
    this.triggerShake(0.18, 6);

    if (this.flattened) {
      this.spawnComicPop(this.width * 0.5, this.height * 0.5 - 30, '1D!!', '#FF3B1F', 1.4);
      this.callbacks.onToast(COPY[this.lang].toasts.flattenOn);
    } else {
      // Elastic pop back into 2D!
      for (const b of this.bodyMap.values()) {
        Body.setVelocity(b, {
          x: b.velocity.x + (Math.random() - 0.5) * 6,
          y: (Math.random() - 0.5) * 14,
        });
      }
      this.spawnComicPop(this.width * 0.5, this.height * 0.5 - 30, '2D!', '#2563EB', 1.3);
      this.callbacks.onToast(COPY[this.lang].toasts.flattenOff);
    }
    this.callbacks.onStateChange();
    return this.flattened;
  }

  public setTool(tool: ToolMode) {
    this.releaseGrab();
    this.vortexPos = null;
    this.sound.stopVortex();
    this.activeStroke = [];
    this.sliceStart = null;
    this.sliceEnd = null;
    this.tool = tool;
    this.sound.playTick(false);
    this.callbacks.onStateChange();
  }

  // ==================== POINTER INTERACTIONS ====================

  public onPointerDown(pt: Vec2) {
    this.sound.unlock();
    this.pointer = { ...pt };
    this.lastPointer = { ...pt };
    this.pointerDown = true;

    const hitBody = this.hitTest(pt);
    const hitEnt = hitBody ? this.entities.get(hitBody.id) : undefined;

    // Special Easter egg: Clicking "DO NOT PRESS"
    if (hitEnt?.kind === 'dangerBtn' && this.tool === 'grab') {
      hitEnt.clicks = (hitEnt.clicks ?? 0) + 1;
      if (!this.broken) {
        this.breakThePlane('btn', pt);
        return;
      }
      // Pressing it again triggers a mini celebration boom!
      this.triggerShockwave(hitBody!.position, 180, 0.055);
      this.spawnComicPop(hitBody!.position.x, hitBody!.position.y - 25, 'AGAIN?!', '#FF3B1F', 1.15);
    }

    // Special Easter egg: Catching the runaway button!
    if (hitEnt?.kind === 'runawayBtn' && this.broken && this.tool === 'grab') {
      this.sound.playFanfare();
      this.emitConfetti(pt.x, pt.y, 40);
      this.spawnComicPop(pt.x, pt.y - 30, 'CAUGHT!!', '#2563EB', 1.35);
      this.callbacks.onToast(COPY[this.lang].toasts.caughtRunaway);
    }

    if (this.tool === 'grab') {
      if (hitBody) {
        if (!this.broken) this.breakThePlane('touch', pt);
        this.startGrab(hitBody, pt);
        if (hitEnt?.creature) {
          hitEnt.creature.panicTimer = 1.0;
          this.sound.playChirp(true);
        }
      } else {
        // Clicking empty space in grab mode gives a gentle ripple tap
        this.shockwaves.push({
          x: pt.x,
          y: pt.y,
          radius: 4,
          maxRadius: 46,
          life: 0.25,
          maxLife: 0.25,
          color: this.viewMode === 'paper' ? '#141414' : '#5CE1E6',
        });
      }
    } else if (this.tool === 'draw') {
      this.activeStroke = [{ ...pt }];
    } else if (this.tool === 'slice') {
      this.sliceStart = { ...pt };
      this.sliceEnd = { ...pt };
    } else if (this.tool === 'vortex') {
      if (!this.broken) this.breakThePlane('touch', pt);
      this.vortexPos = { ...pt };
      this.vortexStrength = 0.2;
      this.sound.startVortex();
    } else if (this.tool === 'spawn') {
      if (!this.broken) this.breakThePlane('touch', pt);
      this.spawnWeirdObject(pt);
    } else if (this.tool === 'boom') {
      if (!this.broken) this.breakThePlane('btn', pt);
      this.triggerShockwave(pt, 320, 0.095);
    }
  }

  public onPointerMove(pt: Vec2) {
    this.pointerVel = {
      x: pt.x - this.lastPointer.x,
      y: pt.y - this.lastPointer.y,
    };
    this.lastPointer = { ...pt };
    this.pointer = { ...pt };

    if (!this.pointerDown) return;

    if (this.tool === 'grab' && this.grabConstraint) {
      this.grabConstraint.pointA = { x: pt.x, y: pt.y };
    } else if (this.tool === 'draw') {
      const last = this.activeStroke[this.activeStroke.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 5) {
        this.activeStroke.push({ ...pt });
      }
    } else if (this.tool === 'slice' && this.sliceStart) {
      this.sliceEnd = { ...pt };
    } else if (this.tool === 'vortex') {
      this.vortexPos = { ...pt };
    }
  }

  public onPointerUp(pt: Vec2) {
    this.pointer = { ...pt };
    this.pointerDown = false;

    if (this.tool === 'grab') {
      if (this.grabbedBody) {
        // Impart snappy fling velocity
        Body.setVelocity(this.grabbedBody, {
          x: Math.max(-28, Math.min(28, this.grabbedBody.velocity.x + this.pointerVel.x * 0.45)),
          y: Math.max(-28, Math.min(28, this.grabbedBody.velocity.y + this.pointerVel.y * 0.45)),
        });
      }
      this.releaseGrab();
    } else if (this.tool === 'draw') {
      if (this.activeStroke.length >= 2) {
        this.createDrawnCreature(this.activeStroke);
      }
      this.activeStroke = [];
    } else if (this.tool === 'slice') {
      if (this.sliceStart && this.sliceEnd) {
        this.performSlice(this.sliceStart, this.sliceEnd);
      }
      this.sliceStart = null;
      this.sliceEnd = null;
    } else if (this.tool === 'vortex') {
      if (this.vortexPos) {
        // Supernova slingshot burst on release!
        this.triggerShockwave(this.vortexPos, 280, 0.065, '#C77DFF', false);
      }
      this.vortexPos = null;
      this.vortexStrength = 0;
      this.sound.stopVortex();
    }
  }

  private hitTest(pt: Vec2): Matter.Body | null {
    const bodies = Array.from(this.bodyMap.values());
    const hits = Query.point(bodies, pt);
    if (hits.length > 0) return hits[hits.length - 1];
    return null;
  }

  private startGrab(body: Matter.Body, pt: Vec2) {
    this.releaseGrab();
    const localOffset = worldToLocalPoint(pt, body.position, body.angle);
    // Constraint pointB is relative to body center in world orientation at attach time
    const worldOffset = {
      x: pt.x - body.position.x,
      y: pt.y - body.position.y,
    };
    this.grabPointerOffset = localOffset;
    this.grabbedBody = body;
    this.grabConstraint = Constraint.create({
      pointA: { x: pt.x, y: pt.y },
      bodyB: body,
      pointB: worldOffset,
      stiffness: 0.22,
      damping: 0.12,
      length: 0,
    });
    Composite.add(this.engine.world, this.grabConstraint);
  }

  public releaseGrab() {
    if (this.grabConstraint) {
      Composite.remove(this.engine.world, this.grabConstraint);
      this.grabConstraint = null;
    }
    this.grabbedBody = null;
  }

  public getGrabWorldAnchor(): Vec2 | null {
    if (!this.grabbedBody) return null;
    const cos = Math.cos(this.grabbedBody.angle);
    const sin = Math.sin(this.grabbedBody.angle);
    return {
      x:
        this.grabbedBody.position.x +
        this.grabPointerOffset.x * cos -
        this.grabPointerOffset.y * sin,
      y:
        this.grabbedBody.position.y +
        this.grabPointerOffset.x * sin +
        this.grabPointerOffset.y * cos,
    };
  }

  // ==================== DRAW-TO-LIFE CREATURES ====================

  private createDrawnCreature(rawStroke: Vec2[]) {
    const stroke = simplifyStroke(rawStroke, 8);
    // Measure stroke span
    let len = 0;
    for (let i = 1; i < stroke.length; i++) {
      len += Math.hypot(stroke[i].x - stroke[i - 1].x, stroke[i].y - stroke[i - 1].y);
    }
    if (len < 16) return;

    if (!this.broken) this.breakThePlane('touch', stroke[0]);

    const worldHull = buildCreatureHull(stroke, 15);
    if (worldHull.length < 3 || polygonArea(worldHull) < 350) return;

    const centroid = polygonCentroid(worldHull);
    const localHull = worldHull.map((p) => ({ x: p.x - centroid.x, y: p.y - centroid.y }));
    const localStroke = stroke.map((p) => ({ x: p.x - centroid.x, y: p.y - centroid.y }));

    const body = Bodies.fromVertices(centroid.x, centroid.y, [localHull], {
      restitution: 0.55,
      friction: 0.45,
      density: 0.0018,
    });
    if (!body) return;

    // Align renderOffset with any minor centroid shift by Matter.js
    const shiftX = centroid.x - body.position.x;
    const shiftY = centroid.y - body.position.y;
    const adjustedStroke = localStroke.map((p) => ({ x: p.x + shiftX, y: p.y + shiftY }));

    const bounds = getLocalBounds(
      body.vertices.map((v) => worldToLocalPoint(v, body.position, body.angle))
    );
    const palette = CREATURE_PALETTE[Math.floor(Math.random() * CREATURE_PALETTE.length)];

    const creature: CreatureState = {
      dir: Math.random() < 0.5 ? -1 : 1,
      walkPhase: Math.random() * Math.PI * 2,
      blinkTimer: 1.5 + Math.random() * 2.5,
      blinkLeft: 0,
      hopTimer: 0.8 + Math.random() * 1.8,
      panicTimer: 0.45,
      sleeping: false,
      eyeOffset: { x: 0, y: Math.max(bounds.minY + 14, -bounds.height * 0.14) },
      legBaseY: bounds.maxY - 2,
      legSpread: Math.max(10, Math.min(34, bounds.width * 0.28)),
      legLength: Math.max(12, Math.min(24, bounds.height * 0.34)),
      eyeScale: Math.max(0.75, Math.min(1.3, Math.min(bounds.width, bounds.height) / 56)),
      stroke: adjustedStroke,
    };

    this.registerBody(body, {
      kind: 'creature',
      fill: palette.fill,
      ink: palette.ink,
      neon: palette.neon,
      origWidth: bounds.width,
      origHeight: bounds.height,
      renderOffset: { x: 0, y: 0 },
      sliceDepth: 0,
      sliceable: true,
      creature,
    });

    // Cute birth hop & sound
    Body.setVelocity(body, { x: creature.dir * 2.2, y: -4.2 });
    this.sound.playChirp(true);
    this.emitSparks(body.position.x, body.position.y, 12, palette.fill);
    this.spawnComicPop(body.position.x, body.position.y - bounds.height * 0.5 - 12, 'ALIVE!', palette.fill, 1.0);

    if (!this.hasShownCreatureToast) {
      this.hasShownCreatureToast = true;
      this.callbacks.onToast(COPY[this.lang].toasts.creatureBorn);
    }
    this.callbacks.onStateChange();
  }

  // ==================== 2D POLYGON SLICING ====================

  public getBodiesIntersectingLine(a: Vec2, b: Vec2): number[] {
    const ids: number[] = [];
    for (const [id, ent] of this.entities) {
      if (!ent.sliceable || ent.sliceDepth >= 4) continue;
      const body = this.bodyMap.get(id);
      if (!body) continue;
      const worldPoly = localToWorld(ent.localVerts, body.position, body.angle);
      if (sliceConvexPolygon(worldPoly, a, b, 340)) {
        ids.push(id);
      }
    }
    return ids;
  }

  private performSlice(a: Vec2, b: Vec2) {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    if (dist < 18) return;

    this.sliceFlashes.push({ a: { ...a }, b: { ...b }, life: 0.22, maxLife: 0.22 });

    const dirX = (b.x - a.x) / dist;
    const dirY = (b.y - a.y) / dist;
    // Unit normal perpendicular to slice line
    const normX = -dirY;
    const normY = dirX;

    let cutCount = 0;
    const snapshot = Array.from(this.entities.entries());

    for (const [id, ent] of snapshot) {
      if (!ent.sliceable || ent.sliceDepth >= 4) continue;
      const body = this.bodyMap.get(id);
      if (!body) continue;

      const worldPoly = localToWorld(ent.localVerts, body.position, body.angle);
      const halves = sliceConvexPolygon(worldPoly, a, b, 340);
      if (!halves) continue;

      if (!this.broken) {
        this.breakThePlane('slice', { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
      }

      cutCount++;
      const prevPos = { ...body.position };
      const prevAngle = body.angle;
      const prevVel = { ...body.velocity };
      const prevAngVel = body.angularVelocity;
      const prevRestitution = body.restitution;
      const prevFriction = body.friction;
      const prevDensity = body.density;

      // World position of original un-sliced graphic center
      const cos0 = Math.cos(prevAngle);
      const sin0 = Math.sin(prevAngle);
      const origGraphicWorld: Vec2 = {
        x: prevPos.x + ent.renderOffset.x * cos0 - ent.renderOffset.y * sin0,
        y: prevPos.y + ent.renderOffset.x * sin0 + ent.renderOffset.y * cos0,
      };

      // Remove original body
      Composite.remove(this.engine.world, body);
      this.entities.delete(id);
      this.bodyMap.delete(id);

      // Spawn the two convex shards
      halves.forEach((worldHalf, idx) => {
        const c = polygonCentroid(worldHalf);
        const cosN = Math.cos(-prevAngle);
        const sinN = Math.sin(-prevAngle);
        const unrotatedVerts = worldHalf.map((p) => {
          const dx = p.x - c.x;
          const dy = p.y - c.y;
          return {
            x: dx * cosN - dy * sinN,
            y: dx * sinN + dy * cosN,
          };
        });

        const alignedShard = Bodies.fromVertices(c.x, c.y, [unrotatedVerts], {
          restitution: prevRestitution,
          friction: prevFriction,
          density: prevDensity,
        });
        if (!alignedShard) return;
        Body.setAngle(alignedShard, prevAngle);

        // Compute new renderOffset in alignedShard's local coords
        const newRenderOffset = worldToLocalPoint(origGraphicWorld, alignedShard.position, prevAngle);

        // Determine push direction (+normal or -normal depending on which side of line centroid is on)
        const sideSign = (c.x - a.x) * normX + (c.y - a.y) * normY >= 0 ? 1 : -1;
        Body.setVelocity(alignedShard, {
          x: prevVel.x + normX * sideSign * 3.4,
          y: prevVel.y + normY * sideSign * 3.4 - 1.2,
        });
        Body.setAngularVelocity(alignedShard, prevAngVel + (idx === 0 ? -0.09 : 0.09));

        // If we sliced a living creature and the shard is still decently big, give it tiny panicked eyes!
        let shardCreature: CreatureState | undefined;
        if (ent.creature && polygonArea(worldHalf) > 1300 && ent.sliceDepth < 1) {
          const bnds = getLocalBounds(unrotatedVerts);
          shardCreature = {
            dir: idx === 0 ? -1 : 1,
            walkPhase: Math.random() * Math.PI * 2,
            blinkTimer: 1.8,
            blinkLeft: 0,
            hopTimer: 1.0,
            panicTimer: 1.5,
            sleeping: false,
            eyeOffset: { x: 0, y: 0 },
            legBaseY: bnds.maxY - 2,
            legSpread: Math.max(8, bnds.width * 0.24),
            legLength: Math.max(10, Math.min(16, bnds.height * 0.3)),
            eyeScale: 0.72,
            stroke: ent.creature.stroke,
          };
        }

        this.registerBody(alignedShard, {
          kind: ent.kind,
          fill: ent.fill,
          ink: ent.ink,
          neon: ent.neon,
          label: ent.label,
          sublabel: ent.sublabel,
          origWidth: ent.origWidth,
          origHeight: ent.origHeight,
          renderOffset: newRenderOffset,
          sliceDepth: ent.sliceDepth + 1,
          sliceable: ent.sliceDepth + 1 < 4,
          cornerRadius: ent.cornerRadius,
          creature: shardCreature,
        });
      });

      this.emitSparks(prevPos.x, prevPos.y, 14, ent.fill);
    }

    if (cutCount > 0) {
      this.sound.playSlice();
      this.triggerShake(0.14, 5);
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;
      const words = COPY[this.lang].toasts.sliced;
      const word = words[Math.floor(Math.random() * words.length)];
      this.spawnComicPop(midX, midY - 14, word, '#FF3B1F', 1.15);
      this.callbacks.onStateChange();
    }
  }

  // ==================== WEIRD OBJECT SPAWNER ====================

  public spawnWeirdObject(pt: Vec2) {
    const types: EntityKind[] = ['slime', 'anvil', 'duck', 'creature', 'runawayBtn', 'domino'];
    const kind = types[this.spawnIndex % types.length];
    this.spawnIndex++;

    const x = Math.max(60, Math.min(this.width - 60, pt.x));
    const y = Math.max(80, Math.min(this.height - 110, pt.y));

    if (kind === 'slime') {
      const r = 24 + Math.random() * 10;
      const verts = regularPolygonVertices(r, 12);
      const body = Bodies.fromVertices(x, y, [verts], {
        restitution: 0.94,
        friction: 0.08,
        density: 0.0014,
      });
      this.registerBody(body, {
        kind: 'slime',
        fill: '#B8FF3B',
        ink: '#141414',
        neon: '#B8FF3B',
        label: 'BOING',
        origWidth: r * 2,
        origHeight: r * 2,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
      });
      Body.setVelocity(body, { x: (Math.random() - 0.5) * 6, y: -4 });
      this.sound.playBoing(1.1);
    } else if (kind === 'anvil') {
      const w = 112;
      const h = 68;
      // Classic trapezoid-ish anvil convex silhouette
      const verts: Vec2[] = [
        { x: -w * 0.5, y: -h * 0.5 },
        { x: w * 0.5, y: -h * 0.5 },
        { x: w * 0.32, y: h * 0.1 },
        { x: w * 0.44, y: h * 0.5 },
        { x: -w * 0.44, y: h * 0.5 },
        { x: -w * 0.32, y: h * 0.1 },
      ];
      const body = Bodies.fromVertices(x, y, [ensureClockwiseScreen(verts)], {
        restitution: 0.12,
        friction: 0.8,
        density: 0.014, // Super heavy!
      });
      this.registerBody(body, {
        kind: 'anvil',
        fill: '#23262E',
        ink: '#F5F2EB',
        neon: '#FF3B1F',
        label: '404 t',
        origWidth: w,
        origHeight: h,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
      });
      Body.setVelocity(body, { x: 0, y: 6 });
      this.sound.playClack(0.95, true);
      this.spawnComicPop(x, y - 42, '404 TON!', '#141414', 1.1);
      this.callbacks.onToast(COPY[this.lang].toasts.anvil);
    } else if (kind === 'duck') {
      const w = 68;
      const h = 58;
      const body = Bodies.rectangle(x, y, w, h, {
        restitution: 0.72,
        friction: 0.3,
        density: 0.0018,
      });
      this.registerBody(body, {
        kind: 'duck',
        fill: '#FFD23F',
        ink: '#141414',
        neon: '#FFE066',
        label: 'QUACK',
        origWidth: w,
        origHeight: h,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
        cornerRadius: 18,
      });
      this.sound.playChirp(false);
    } else if (kind === 'creature') {
      const r = 24 + Math.random() * 10;
      const sides = 5 + Math.floor(Math.random() * 5);
      const verts = regularPolygonVertices(r, sides);
      const pal = CREATURE_PALETTE[Math.floor(Math.random() * CREATURE_PALETTE.length)];
      const body = Bodies.fromVertices(x, y, [verts], {
        restitution: 0.6,
        friction: 0.4,
        density: 0.0018,
      });
      this.registerBody(body, {
        kind: 'creature',
        fill: pal.fill,
        ink: pal.ink,
        neon: pal.neon,
        origWidth: r * 2,
        origHeight: r * 2,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
        creature: {
          dir: Math.random() < 0.5 ? -1 : 1,
          walkPhase: Math.random() * 6,
          blinkTimer: 1.8,
          blinkLeft: 0,
          hopTimer: 0.9,
          panicTimer: 0.4,
          sleeping: false,
          eyeOffset: { x: 0, y: -4 },
          legBaseY: r * 0.72,
          legSpread: r * 0.45,
          legLength: 15,
          eyeScale: 1,
        },
      });
      this.sound.playChirp(true);
    } else if (kind === 'runawayBtn') {
      const w = 138;
      const h = 42;
      const body = Bodies.rectangle(x, y, w, h, {
        restitution: 0.72,
        friction: 0.22,
        density: 0.0018,
      });
      this.registerBody(body, {
        kind: 'runawayBtn',
        fill: '#FF70A6',
        ink: '#141414',
        neon: '#FF70A6',
        label: COPY[this.lang].runawayBtn,
        origWidth: w,
        origHeight: h,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
        cornerRadius: 21,
        creature: {
          dir: 1,
          walkPhase: 0,
          blinkTimer: 1.5,
          blinkLeft: 0,
          hopTimer: 1.2,
          panicTimer: 0.8,
          sleeping: false,
          eyeOffset: { x: 0, y: -h * 0.5 - 6 },
          legBaseY: h * 0.5,
          legSpread: 22,
          legLength: 15,
          eyeScale: 0.75,
        },
      });
      this.sound.playChirp(true);
    } else {
      // Tall domino tile
      const w = 34;
      const h = 92;
      const pal = CREATURE_PALETTE[Math.floor(Math.random() * CREATURE_PALETTE.length)];
      const body = Bodies.rectangle(x, y, w, h, {
        restitution: 0.4,
        friction: 0.45,
        density: 0.0022,
      });
      this.registerBody(body, {
        kind: 'domino',
        fill: pal.fill,
        ink: '#141414',
        neon: pal.neon,
        label: '2D',
        origWidth: w,
        origHeight: h,
        renderOffset: { x: 0, y: 0 },
        sliceDepth: 0,
        sliceable: true,
        cornerRadius: 6,
      });
      this.sound.playClack(0.5, false);
    }

    this.emitSparks(x, y, 8);
    this.callbacks.onStateChange();
  }

  // ==================== SHOCKWAVE / BOOM ====================

  public triggerShockwave(
    pt: Vec2,
    radius = 300,
    forceMag = 0.085,
    color = '#FF3B1F',
    playAudio = true
  ) {
    if (playAudio) this.sound.playBoom();
    this.triggerShake(0.24, 9);
    this.shockwaves.push({
      x: pt.x,
      y: pt.y,
      radius: 10,
      maxRadius: radius,
      life: 0.44,
      maxLife: 0.44,
      color,
    });
    this.emitSparks(pt.x, pt.y, 20, color);
    const pops = ['BOOM!', 'WTF!', 'POW!', '2D!'];
    this.spawnComicPop(pt.x, pt.y - 18, pops[Math.floor(Math.random() * pops.length)], color, 1.25);

    for (const [id, body] of this.bodyMap) {
      if (body.isStatic) continue;
      const dx = body.position.x - pt.x;
      const dy = body.position.y - pt.y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius || dist < 1) continue;
      const falloff = 1 - dist / radius;
      const impulse = forceMag * falloff * body.mass;
      Body.applyForce(body, body.position, {
        x: (dx / dist) * impulse,
        y: (dy / dist) * impulse - 0.015 * falloff * body.mass,
      });
      Body.setAngularVelocity(body, body.angularVelocity + (Math.random() - 0.5) * 0.25 * falloff);
      const ent = this.entities.get(id);
      if (ent?.creature) ent.creature.panicTimer = 1.2;
    }
  }

  // ==================== SIMULATION STEP ====================

  public step(dtSeconds: number) {
    const dt = Math.min(dtSeconds, 1 / 30);
    this.time += dt;

    // Smoothly interpolate 1D flatten factor
    const targetFlat = this.flattened ? 1 : 0;
    this.flattenFactor += (targetFlat - this.flattenFactor) * Math.min(1, dt * 11);

    // Update Chaos gravity
    if (this.broken && this.gravityMode === 'chaos') {
      this.chaosAngle += dt * 1.35;
      this.engine.gravity.x = Math.cos(this.chaosAngle) * 1.15;
      this.engine.gravity.y = Math.sin(this.chaosAngle) * 1.15;
    }

    // 1D Flatten compression physics: pull all objects onto vertical midline
    if (this.broken && this.flattened) {
      const midY = this.height * 0.5;
      for (const body of this.bodyMap.values()) {
        if (body.isStatic) continue;
        const dy = midY - body.position.y;
        Body.applyForce(body, body.position, {
          x: 0,
          y: dy * 0.000045 * body.mass - body.velocity.y * 0.00055 * body.mass,
        });
      }
    }

    // Active Vortex gravitational singularity
    if (this.vortexPos && this.broken) {
      this.vortexStrength = Math.min(1, this.vortexStrength + dt * 2.2);
      const vp = this.vortexPos;
      for (const [id, body] of this.bodyMap) {
        if (body.isStatic) continue;
        const dx = vp.x - body.position.x;
        const dy = vp.y - body.position.y;
        const dist = Math.max(26, Math.hypot(dx, dy));
        if (dist > 540) continue;

        const pull = (0.0042 * this.vortexStrength * body.mass) / (dist * 0.015 + 1);
        const nx = dx / dist;
        const ny = dy / dist;
        // Swirl tangential component
        const tx = -ny;
        const ty = nx;
        Body.applyForce(body, body.position, {
          x: (nx * 1.0 + tx * 0.65) * pull,
          y: (ny * 1.0 + ty * 0.65) * pull,
        });
        const ent = this.entities.get(id);
        if (ent?.creature) ent.creature.panicTimer = 0.6;
      }

      // Accretion particles
      if (Math.random() < 0.7) {
        const ang = Math.random() * Math.PI * 2;
        const r = 80 + Math.random() * 90;
        this.particles.push({
          x: vp.x + Math.cos(ang) * r,
          y: vp.y + Math.sin(ang) * r,
          vx: -Math.cos(ang) * 4.5 - Math.sin(ang) * 3.5,
          vy: -Math.sin(ang) * 4.5 + Math.cos(ang) * 3.5,
          size: 3 + Math.random() * 3,
          color: Math.random() < 0.5 ? '#C77DFF' : '#5CE1E6',
          life: 0.45,
          maxLife: 0.45,
          shape: 'circle',
          angle: 0,
          vAngle: 0,
        });
      }
    }

    // Update living creatures & runaway buttons
    this.updateCreatures(dt);

    // Step Matter.js physics
    if (this.broken) {
      Engine.update(this.engine, dt * 1000);
    }

    // Record motion trails (for Neon view)
    for (const [id, ent] of this.entities) {
      const b = this.bodyMap.get(id);
      if (!b) continue;
      if (this.viewMode === 'neon' && this.broken) {
        const spd = Vector.magnitude(b.velocity);
        if (spd > 1.2) {
          ent.trail.push({ x: b.position.x, y: b.position.y });
          if (ent.trail.length > 12) ent.trail.shift();
        } else if (ent.trail.length > 0) {
          ent.trail.shift();
        }
      } else if (ent.trail.length > 0) {
        ent.trail.length = 0;
      }
    }

    // Update VFX
    this.updateEffects(dt);
  }

  private updateCreatures(dt: number) {
    for (const [id, ent] of this.entities) {
      const c = ent.creature;
      if (!c) continue;
      const body = this.bodyMap.get(id);
      if (!body) continue;

      // Blink timer
      if (c.blinkLeft > 0) {
        c.blinkLeft = Math.max(0, c.blinkLeft - dt);
      } else {
        c.blinkTimer -= dt;
        if (c.blinkTimer <= 0) {
          c.blinkLeft = 0.12;
          c.blinkTimer = 1.6 + Math.random() * 3.2;
        }
      }

      if (c.panicTimer > 0) {
        c.panicTimer = Math.max(0, c.panicTimer - dt);
      }

      if (c.sleeping || body.isStatic) continue;

      const isGrabbed = this.grabbedBody?.id === id;
      const isGrounded = Math.abs(body.velocity.y) < 1.3 && body.position.y > 80;

      // Leg animation speed
      if (isGrabbed || c.panicTimer > 0) {
        c.walkPhase += dt * 24;
      } else if (isGrounded) {
        c.walkPhase += dt * (6 + Math.min(10, Math.abs(body.velocity.x) * 2.5));
      } else {
        c.walkPhase += dt * 11;
      }

      // Gently self-right upright when walking on normal gravity
      if (!isGrabbed && this.gravityMode === 'normal' && !this.flattened) {
        const normalizedAngle = Math.atan2(Math.sin(body.angle), Math.cos(body.angle));
        if (Math.abs(normalizedAngle) > 0.08) {
          Body.setAngularVelocity(body, body.angularVelocity - normalizedAngle * 0.035);
        }
      }

      // Runaway Button special AI: sprint away from cursor!
      if (ent.kind === 'runawayBtn' && !isGrabbed) {
        const dx = body.position.x - this.pointer.x;
        const dy = body.position.y - this.pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 175 && dist > 1) {
          c.panicTimer = 0.4;
          c.dir = dx >= 0 ? 1 : -1;
          const flee = ((175 - dist) / 175) * 0.0042 * body.mass;
          Body.applyForce(body, body.position, {
            x: (dx / dist) * flee * 1.4,
            y: (dy / dist) * flee - (isGrounded ? 0.0028 * body.mass : 0),
          });
          // Keep from getting trapped in corners by jumping over cursor
          if (
            (body.position.x < 110 && dx < 0) ||
            (body.position.x > this.width - 110 && dx > 0)
          ) {
            Body.setVelocity(body, {
              x: body.position.x < this.width * 0.5 ? 9 : -9,
              y: -9,
            });
            this.sound.playChirp(true);
          }
        }
        continue;
      }

      // Normal living doodle creature autonomous waddling & hopping
      if (!isGrabbed && !this.vortexPos) {
        // Turn around near screen edges
        if (body.position.x < 85) c.dir = 1;
        if (body.position.x > this.width - 85) c.dir = -1;

        if (isGrounded && this.gravityMode === 'normal') {
          const targetVx = c.dir * (c.panicTimer > 0 ? 3.8 : 1.7);
          const diff = targetVx - body.velocity.x;
          Body.applyForce(body, body.position, {
            x: diff * 0.00028 * body.mass,
            y: 0,
          });
        }

        // Occasional playful hop
        c.hopTimer -= dt;
        if (c.hopTimer <= 0) {
          c.hopTimer = 1.4 + Math.random() * 2.8;
          if (Math.random() < 0.25) c.dir *= -1;
          if (isGrounded && this.gravityMode === 'normal' && !this.flattened) {
            Body.setVelocity(body, {
              x: body.velocity.x + c.dir * 2.0,
              y: -5.4 - Math.random() * 2.2,
            });
            if (Math.random() < 0.35) this.sound.playChirp(false);
          }
        }
      }
    }
  }

  private updateEffects(dt: number) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx;
      p.y += p.vy;
      if (p.shape === 'confetti') {
        p.vy += 0.14;
        p.vx *= 0.98;
      } else {
        p.vx *= 0.95;
        p.vy *= 0.95;
      }
      p.angle += p.vAngle;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const prog = 1 - s.life / s.maxLife;
      s.radius = s.maxRadius * (1 - Math.pow(1 - prog, 3));
    }

    for (let i = this.comicPops.length - 1; i >= 0; i--) {
      const c = this.comicPops[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.comicPops.splice(i, 1);
        continue;
      }
      c.y += c.vy;
      c.vy *= 0.92;
    }

    for (let i = this.sliceFlashes.length - 1; i >= 0; i--) {
      const f = this.sliceFlashes[i];
      f.life -= dt;
      if (f.life <= 0) this.sliceFlashes.splice(i, 1);
    }
  }

  public emitSparks(x: number, y: number, count: number, color?: string) {
    const colors = color ? [color, '#141414'] : ['#FF3B1F', '#FFD23F', '#2563EB', '#B8FF3B'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 6;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3 + Math.random() * 4,
        color: colors[i % colors.length],
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        shape: Math.random() < 0.5 ? 'square' : 'circle',
        angle: Math.random() * Math.PI,
        vAngle: (Math.random() - 0.5) * 0.3,
      });
    }
  }

  public emitConfetti(x: number, y: number, count: number) {
    const colors = ['#FF3B1F', '#FFD23F', '#2563EB', '#B8FF3B', '#FF70A6', '#5CE1E6'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 9;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 3.5,
        size: 5 + Math.random() * 5,
        color: colors[i % colors.length],
        life: 0.9 + Math.random() * 0.6,
        maxLife: 1.5,
        shape: 'confetti',
        angle: Math.random() * Math.PI,
        vAngle: (Math.random() - 0.5) * 0.35,
      });
    }
  }

  public spawnComicPop(x: number, y: number, text: string, color: string, scale = 1) {
    this.comicPops.push({
      x,
      y,
      vy: -1.4,
      text,
      color,
      angle: (Math.random() - 0.5) * 0.22,
      life: 0.78,
      maxLife: 0.78,
      scale,
    });
  }

  public triggerShake(duration: number, intensity: number) {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }
}

export { rectVertices };
