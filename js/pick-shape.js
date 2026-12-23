/*
 * pick-shape.js - decides which shape a click or tap means when shapes lie inside one another.
 *
 * Rules:
 *   1. a thin line (arrow or pen stroke) under the pointer wins over the box around it;
 *   2. of several boxes under the pointer, the smallest one (the innermost) wins;
 *   3. in Draw, dragging inside a selected box that holds other shapes draws, it does not move the box.
 *
 * It only reads the board and never changes it. No AI tokens are used.
 */
(function (root) {
  "use strict";

  // The line nearest to the point, or null when none is within `tolerance`. A later (upper) line wins a tie.
  function nearestLine(items, tolerance, distanceTo) {
    let best = null, bestDistance = tolerance;
    for (const it of items) {
      if (it.kind !== "arrow" && it.kind !== "stroke") continue;
      const d = distanceTo(it);
      if (d <= bestDistance) { best = it; bestDistance = d; }
    }
    return best;
  }

  // The smallest of the shapes accepted by `covers`. A later (upper) shape wins a tie.
  function smallest(items, covers) {
    const area = it => (it.w || 0) * (it.h || 0);
    let best = null;
    for (const it of items) if (covers(it) && (!best || area(it) <= area(best))) best = it;
    return best;
  }

  // True when another shape, line or text starts and ends inside this box.
  function holdsOthers(box, items) {
    if (!box || box.kind !== "box") return false;
    const inside = (x, y) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
    return items.some(it => {
      if (it === box) return false;
      if (it.kind === "arrow") return inside(it.x1, it.y1) && inside(it.x2, it.y2);
      if (it.kind === "stroke") return it.points.every(p => inside(p.x, p.y));
      return inside(it.x, it.y) && inside(it.x + (it.w || 0), it.y + (it.h || 0));
    });
  }

  const api = { nearestLine, smallest, holdsOthers };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PickShape = api;
})(typeof window !== "undefined" ? window : globalThis);
