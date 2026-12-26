/*
 * elbow-arrows.js - one arrow with right-angle bends.
 *
 * An arrow may carry `via`, a list of bend points between (x1, y1) and (x2, y2).
 * It stays a single item: it is selected, moved, erased and deleted as one.
 * A hand-drawn L becomes such an arrow. No AI tokens are used.
 */
(function (root) {
  "use strict";
  const CORNER = 10;

  /** @returns {boolean} true for an arrow that has bend points. */
  function is(a) { return !!a && a.kind === "arrow" && Array.isArray(a.via) && a.via.length > 0; }

  /** @returns {{x:number,y:number}[]} start, bends and end, in order. */
  function points(a) { return [{ x: a.x1, y: a.y1 }, ...a.via, { x: a.x2, y: a.y2 }]; }

  /** @returns {{x:number,y:number}} the middle of the longest straight part, where the label sits. */
  function labelPoint(a) {
    const p = points(a);
    let best = null, len = -1;
    for (let i = 1; i < p.length; i++) {
      const l = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
      if (l > len) { len = l; best = { x: (p[i].x + p[i - 1].x) / 2, y: (p[i].y + p[i - 1].y) / 2 }; }
    }
    return best;
  }

  /** Adds the line to the current canvas path, with softly rounded corners. */
  function trace(c, a) {
    const p = points(a);
    c.moveTo(p[0].x, p[0].y);
    for (let i = 1; i < p.length - 1; i++) c.arcTo(p[i].x, p[i].y, p[i + 1].x, p[i + 1].y, CORNER);
    c.lineTo(p[p.length - 1].x, p[p.length - 1].y);
  }

  /** @returns {number} the direction of the last part, for the arrowhead. */
  function headAngle(a) {
    const last = a.via[a.via.length - 1];
    return Math.atan2(a.y2 - last.y, a.x2 - last.x);
  }

  /** Moves every bend point, when the whole arrow is dragged. */
  function shift(a, dx, dy) { for (const v of a.via) { v.x += dx; v.y += dy; } }

  /**
   * Moves one end and keeps the part next to it horizontal or vertical.
   * @param {object} a the arrow
   * @param {"x1"|"x2"} fx which end, by its x field
   */
  function moveEnd(a, fx, x, y) {
    const fy = fx === "x1" ? "y1" : "y2";
    const bend = fx === "x1" ? a.via[0] : a.via[a.via.length - 1];
    if (Math.abs(bend.x - a[fx]) < 1) bend.x = x;
    else if (Math.abs(bend.y - a[fy]) < 1) bend.y = y;
    a[fx] = x; a[fy] = y;
  }

  /**
   * @param {{x:number,y:number}[]} pts a hand-drawn open line
   * @returns {object|null} {x1,y1,x2,y2,via} when it is an L with one level and one upright side
   */
  function fromStroke(pts) {
    if (pts.length < 3) return null;
    const a = pts[0], b = pts[pts.length - 1];
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
    if (dx < 50 || dy < 50) return null;
    const tolerance = Math.max(14, 0.1 * Math.min(dx, dy));
    for (const corner of [{ x: b.x, y: a.y }, { x: a.x, y: b.y }]) {
      const off = p => Math.min(toSegment(p, a, corner), toSegment(p, corner, b));
      const passes = pts.some(p => Math.hypot(p.x - corner.x, p.y - corner.y) <= tolerance * 2);
      if (passes && pts.every(p => off(p) <= tolerance)) return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, via: [corner] };
    }
    return null;
  }

  /** @returns {number} distance from p to the segment a-b. */
  function toSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }

  const api = { is, points, labelPoint, trace, headAngle, shift, moveEnd, fromStroke };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ElbowArrows = api;
})(typeof window !== "undefined" ? window : globalThis);
