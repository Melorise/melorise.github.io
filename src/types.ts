export type Lang = 'en' | 'zh';

export type ToolMode = 'grab' | 'draw' | 'slice' | 'vortex' | 'spawn' | 'boom';

export type GravityMode = 'normal' | 'zero' | 'chaos' | 'reverse';

export type ViewMode = 'paper' | 'blueprint' | 'neon';

export interface Vec2 {
  x: number;
  y: number;
}

export type EntityKind =
  | 'letter'
  | 'card'
  | 'dangerBtn'
  | 'runawayBtn'
  | 'badge'
  | 'sticker'
  | 'creature'
  | 'anvil'
  | 'slime'
  | 'duck'
  | 'domino';

export interface CreatureState {
  /** Walk direction: -1 or 1 */
  dir: number;
  /** Phase for walking legs */
  walkPhase: number;
  /** Time until next blink */
  blinkTimer: number;
  /** Currently blinking duration left */
  blinkLeft: number;
  /** Time until next little hop */
  hopTimer: number;
  /** Panic / dizzy timer */
  panicTimer: number;
  /** Sleeping before world wakes up */
  sleeping: boolean;
  /** Eye anchor in local space */
  eyeOffset: Vec2;
  /** Approximate local radius/height for leg placement */
  legBaseY: number;
  legSpread: number;
  legLength: number;
  /** Eye scale */
  eyeScale: number;
  /** Optional custom drawn stroke in local coords */
  stroke?: Vec2[];
}

export interface EntityData {
  id: number;
  kind: EntityKind;
  /** Convex polygon vertices in local body space (relative to body centroid) */
  localVerts: Vec2[];
  /** Fill color (in Paper mode) */
  fill: string;
  /** Accent / text color */
  ink: string;
  /** Neon stroke color in Neon mode */
  neon: string;
  /** Primary text label (letter, button text, etc.) */
  label?: string;
  /** Secondary text / subtitle (for cards) */
  sublabel?: string;
  /** Original un-sliced dimensions for clipped rendering */
  origWidth: number;
  origHeight: number;
  /** Offset from current body centroid to original shape center (in local coords) */
  renderOffset: Vec2;
  /** Number of times this piece has been sliced */
  sliceDepth: number;
  /** Whether this piece can be sliced */
  sliceable: boolean;
  /** Optional living creature behavior */
  creature?: CreatureState;
  /** Special corner radius for unsliced pills/cards */
  cornerRadius?: number;
  /** Recent positions for motion trails in Neon mode */
  trail: Vec2[];
  /** Click / trigger counter */
  clicks?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'square' | 'circle' | 'line' | 'confetti';
  angle: number;
  vAngle: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface ComicPop {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  angle: number;
  life: number;
  maxLife: number;
  scale: number;
}

export interface SliceFlash {
  a: Vec2;
  b: Vec2;
  life: number;
  maxLife: number;
}
