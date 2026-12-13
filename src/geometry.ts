import type { Vec2 } from './types';

const EPS = 1e-6;

/** Signed area (> 0 means CCW in standard math coords, CW in screen coords) */
export function signedArea(pts: Vec2[]): number {
  let sum = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function polygonArea(pts: Vec2[]): number {
  return Math.abs(signedArea(pts));
}

export function polygonCentroid(pts: Vec2[]): Vec2 {
  const n = pts.length;
  if (n === 0) return { x: 0, y: 0 };
  let area6 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const cross = a.x * b.y - b.x * a.y;
    area6 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(area6) < EPS) {
    let sx = 0;
    let sy = 0;
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / n, y: sy / n };
  }
  const factor = 1 / (3 * area6);
  return { x: cx * factor, y: cy * factor };
}

/** Normalize polygon to positive signed area (consistent winding for Matter.js) */
export function ensureClockwiseScreen(pts: Vec2[]): Vec2[] {
  if (signedArea(pts) < 0) {
    return [...pts].reverse();
  }
  return pts;
}

/** Create rectangle polygon centered at (0,0) */
export function rectVertices(w: number, h: number): Vec2[] {
  const hw = w * 0.5;
  const hh = h * 0.5;
  return [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
}

/** Create regular polygon centered at (0,0) */
export function regularPolygonVertices(radius: number, sides: number): Vec2[] {
  const verts: Vec2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    verts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return ensureClockwiseScreen(verts);
}

/** Andrew's monotone chain convex hull */
export function convexHull(points: Vec2[]): Vec2[] {
  if (points.length <= 3) return ensureClockwiseScreen(points.map((p) => ({ ...p })));

  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Vec2[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Vec2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return ensureClockwiseScreen(lower.concat(upper));
}

/** Simplify stroke by minimum point distance */
export function simplifyStroke(points: Vec2[], minDist = 10): Vec2[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));
  const out: Vec2[] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const dx = p.x - last.x;
    const dy = p.y - last.y;
    if (dx * dx + dy * dy >= minDist * minDist) {
      out.push(p);
      last = p;
    }
  }
  const end = points[points.length - 1];
  if (end !== last) out.push(end);
  return out;
}

/** Inflate thin strokes so convex hull always has sturdy area */
export function buildCreatureHull(stroke: Vec2[], minThickness = 14): Vec2[] {
  const padded: Vec2[] = [];
  for (let i = 0; i < stroke.length; i++) {
    const p = stroke[i];
    padded.push(p);
    // Add small octagon offsets around each stroke point so even a straight line becomes a pill
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      padded.push({
        x: p.x + Math.cos(a) * minThickness,
        y: p.y + Math.sin(a) * minThickness,
      });
    }
  }
  let hull = convexHull(padded);
  // Reduce vertex count if too many (keep smooth & fast for Matter.js)
  if (hull.length > 16) {
    hull = simplifyHull(hull, 16);
  }
  return hull;
}

function simplifyHull(hull: Vec2[], maxVerts: number): Vec2[] {
  const pts = [...hull];
  while (pts.length > maxVerts) {
    let minIdx = 0;
    let minLoss = Infinity;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const triArea = Math.abs(
        (curr.x - prev.x) * (next.y - prev.y) - (curr.y - prev.y) * (next.x - prev.x)
      );
      if (triArea < minLoss) {
        minLoss = triArea;
        minIdx = i;
      }
    }
    pts.splice(minIdx, 1);
  }
  return pts;
}

/** Transform local vertices into world space */
export function localToWorld(localVerts: Vec2[], pos: Vec2, angle: number): Vec2[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return localVerts.map((v) => ({
    x: pos.x + v.x * cos - v.y * sin,
    y: pos.y + v.x * sin + v.y * cos,
  }));
}

/** Transform a single world point into local space */
export function worldToLocalPoint(p: Vec2, pos: Vec2, angle: number): Vec2 {
  const dx = p.x - pos.x;
  const dy = p.y - pos.y;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  return {
    x: dx * cos - dy * sin,
    y: dx * sin + dy * cos,
  };
}

/** Check if segment A-B intersects segment C-D */
function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const orient = (p: Vec2, q: Vec2, r: Vec2) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

/** Point-in-convex-polygon test */
export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let pos = 0;
  let neg = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const cross = (b.x - a.x) * (pt.y - a.y) - (b.y - a.y) * (pt.x - a.x);
    if (cross > 0) pos++;
    else if (cross < 0) neg++;
    if (pos > 0 && neg > 0) return false;
  }
  return true;
}

/** Clip convex polygon by half-plane defined by line A->B (side = +1 or -1) */
function clipByHalfPlane(poly: Vec2[], a: Vec2, b: Vec2, side: 1 | -1): Vec2[] {
  const out: Vec2[] = [];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const evalSide = (p: Vec2) => side * (dx * (p.y - a.y) - dy * (p.x - a.x));

  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const curr = poly[i];
    const next = poly[(i + 1) % n];
    const dCurr = evalSide(curr);
    const dNext = evalSide(next);

    if (dCurr >= -EPS) {
      out.push(curr);
    }
    if ((dCurr > EPS && dNext < -EPS) || (dCurr < -EPS && dNext > EPS)) {
      const t = dCurr / (dCurr - dNext);
      out.push({
        x: curr.x + (next.x - curr.x) * t,
        y: curr.y + (next.y - curr.y) * t,
      });
    }
  }
  return deduplicateVerts(out);
}

function deduplicateVerts(pts: Vec2[]): Vec2[] {
  const clean: Vec2[] = [];
  for (const p of pts) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.5) {
      clean.push(p);
    }
  }
  if (clean.length > 1) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.5) {
      clean.pop();
    }
  }
  return clean;
}

/**
 * Slices a world-space convex polygon with segment A->B.
 * Returns [leftPoly, rightPoly] if cleanly intersected and both pieces have area >= minArea.
 */
export function sliceConvexPolygon(
  worldPoly: Vec2[],
  a: Vec2,
  b: Vec2,
  minArea = 380
): [Vec2[], Vec2[]] | null {
  if (Math.hypot(b.x - a.x, b.y - a.y) < 12) return null;

  // Verify segment actually crosses the polygon (at least 1 edge intersection or interior crossing)
  let intersections = 0;
  const n = worldPoly.length;
  for (let i = 0; i < n; i++) {
    if (segmentsIntersect(a, b, worldPoly[i], worldPoly[(i + 1) % n])) {
      intersections++;
    }
  }
  if (intersections < 2 && !(intersections === 1 && (pointInPolygon(a, worldPoly) || pointInPolygon(b, worldPoly)))) {
    return null;
  }

  const left = ensureClockwiseScreen(clipByHalfPlane(worldPoly, a, b, 1));
  const right = ensureClockwiseScreen(clipByHalfPlane(worldPoly, a, b, -1));

  if (left.length < 3 || right.length < 3) return null;
  if (polygonArea(left) < minArea || polygonArea(right) < minArea) return null;

  return [left, right];
}

export function getLocalBounds(verts: Vec2[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of verts) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
