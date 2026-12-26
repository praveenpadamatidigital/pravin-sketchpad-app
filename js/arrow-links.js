/*
 * arrow-links.js - keeps arrows and inner shapes with their box when it moves, resizes or is deleted.
 *
 * A board stores arrows as plain coordinates, so "attached" is worked out from the geometry:
 * an arrow end belongs to the smallest box it touches (within TOUCH units of it).
 * A container (group) only takes an end that touches its border.
 * UML shapes are left alone. No AI tokens are used.
 */
(function (root) {
  "use strict";
  const TOUCH = 14;
  const Elbow = typeof module !== "undefined" && module.exports ? require("./elbow-arrows.js") : root.ElbowArrows;
  const Pick = typeof module !== "undefined" && module.exports ? require("./pick-shape.js") : root.PickShape;

  /** @returns {boolean} true when the point touches the box (only its border, for a container). */
  function touches(box, x, y) {
    const near = x >= box.x - TOUCH && x <= box.x + box.w + TOUCH && y >= box.y - TOUCH && y <= box.y + box.h + TOUCH;
    if (!near || box.shape !== "group") return near;
    return !(x > box.x + TOUCH && x < box.x + box.w - TOUCH && y > box.y + TOUCH && y < box.y + box.h - TOUCH);
  }

  /** @returns {object|null} the box that owns an arrow end at this point. */
  function ownerOf(items, x, y) {
    return Pick.smallest(items, it => it.kind === "box" && !it.uml && touches(it, x, y));
  }

  /**
   * Everything that travels with a box. Call before the box changes.
   * @param {object[]} items all shapes on the page
   * @param {object} box the box about to move or resize
   * @returns {{inner: object[], ends: object[], start: object}}
   */
  function plan(items, box) {
    const inner = box.uml ? [] : items.filter(it => !it.uml && it.kind !== "arrow" && it.kind !== "stroke" && Pick.contains(box, it));
    const moving = new Set([box, ...inner]);
    const ends = [];
    if (!box.uml) {
      for (const a of items) {
        if (a.kind !== "arrow" || a.uml) continue;
        for (const [fx, fy] of [["x1", "y1"], ["x2", "y2"]]) {
          const owner = ownerOf(items, a[fx], a[fy]);
          if (owner && moving.has(owner)) ends.push({ arrow: a, fx, fy, x: a[fx], y: a[fy], owner });
        }
      }
    }
    return { inner, ends, start: { x: box.x, y: box.y, w: box.w, h: box.h } };
  }

  /** Moves one arrow end, and half as much of the bend of a curved arrow. */
  function shiftEnd(end, x, y) {
    const a = end.arrow;
    if (Elbow.is(a)) { Elbow.moveEnd(a, end.fx, x, y); return; }
    if (typeof a.cx === "number") { a.cx += (x - a[end.fx]) / 2; a.cy += (y - a[end.fy]) / 2; }
    a[end.fx] = x; a[end.fy] = y;
  }

  /** Moves the inner shapes and attached arrow ends by the same step as their box. */
  function move(p, dx, dy) {
    for (const it of p.inner) { it.x += dx; it.y += dy; }
    for (const e of p.ends) shiftEnd(e, e.arrow[e.fx] + dx, e.arrow[e.fy] + dy);
  }

  /** Keeps the ends on the resized box at the same relative place on it. Inner shapes stay put. */
  function resize(p, box) {
    const s = p.start;
    for (const e of p.ends) {
      if (e.owner !== box) continue;
      shiftEnd(e, box.x + ((e.x - s.x) / s.w) * box.w, box.y + ((e.y - s.y) / s.h) * box.h);
    }
  }

  /**
   * @param {object[]} before the page before shapes were removed
   * @param {object[]} after the page with them removed
   * @returns {object[]} `after` without the arrows that pointed at a removed box
   */
  function dropLoose(before, after) {
    const kept = new Set(after);
    const gone = (x, y) => { const o = ownerOf(before, x, y); return !!o && !kept.has(o); };
    return after.filter(a => a.kind !== "arrow" || a.uml || !(gone(a.x1, a.y1) || gone(a.x2, a.y2)));
  }

  const api = { ownerOf, plan, move, resize, dropLoose };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ArrowLinks = api;
})(typeof window !== "undefined" ? window : globalThis);
