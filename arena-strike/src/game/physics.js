/**
 * Shared collision helpers - used by the authoritative server simulation
 * AND by the client for movement prediction / sniper laser raycasts.
 * Pure math, no platform APIs.
 */
import { BORDER } from './constants.js';

/**
 * Swept segment vs axis-aligned rect (Liang-Barsky).
 * Returns entry t in [0,1] (0 if the start point is inside), or null.
 */
export function segRect(x1, y1, x2, y2, r) {
  const dx = x2 - x1, dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - r.x, r.x + r.w - x1, y1 - r.y, r.y + r.h - y1];
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return null; // parallel and outside
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0;
}

/** Swept segment vs circle. Returns entry t in [0,1] (0 if start inside), or null. */
export function segCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1, dy = y2 - y1;
  const fx = x1 - cx, fy = y1 - cy;
  const a = dx * dx + dy * dy;
  if (a === 0) return null;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0; // start inside
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t = (-b - sq) / (2 * a);
  return (t >= 0 && t <= 1) ? t : null;
}

/**
 * Resolve a circle overlapping a rect by pushing it out along the shallowest axis.
 * Returns corrected {x, y}, or null when no overlap.
 */
export function circleRectResolve(px, py, r, rect) {
  const cx = Math.max(rect.x, Math.min(px, rect.x + rect.w));
  const cy = Math.max(rect.y, Math.min(py, rect.y + rect.h));
  const dx = px - cx, dy = py - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 > 0.0001) {
    const d = Math.sqrt(d2);
    const push = (r - d) / d;
    return { x: px + dx * push, y: py + dy * push };
  }
  // Center inside the rect: eject through the nearest face.
  const left = px - rect.x, right = rect.x + rect.w - px;
  const top = py - rect.y, bottom = rect.y + rect.h - py;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: rect.x - r, y: py };
  if (m === right) return { x: rect.x + rect.w + r, y: py };
  if (m === top) return { x: px, y: rect.y - r };
  return { x: px, y: rect.y + rect.h + r };
}

/** Build the four border rects around a map (as collidable geometry). */
export function makeBorderRects(w, h, t = BORDER) {
  const big = 4096;
  return [
    { x: -big, y: -big, w: w + big * 2, h: t + big },
    { x: -big, y: h - t, w: w + big * 2, h: t + big },
    { x: -big, y: -big, w: t + big, h: h + big * 2 },
    { x: w - t, y: -big, w: t + big, h: h + big * 2 },
  ];
}

/**
 * Raycast a unit-direction ray against rects; returns {x, y, dist} of the
 * nearest hit, or null when nothing within maxDist. Used for the sniper laser.
 */
export function castRay(x, y, dx, dy, maxDist, rects) {
  const x2 = x + dx * maxDist, y2 = y + dy * maxDist;
  let best = maxDist, hit = false;
  for (const r of rects) {
    const t = segRect(x, y, x2, y2, r);
    if (t !== null) {
      const d = t * maxDist;
      if (d < best) { best = d; hit = true; }
    }
  }
  return hit ? { x: x + dx * best, y: y + dy * best, dist: best } : null;
}
