/*
 * pick-shape.js - decides which shape a click or tap means when shapes lie inside one another.
 *
 * Rules:
 *   1. a thin line (arrow or pen stroke) under the pointer wins over the box around it;
 *   2. of several boxes under the pointer, the smallest one (the innermost) wins;
 *   3. in Draw, dragging inside a selected box that holds other shapes draws, it does not move the box;
 *   4. whatever lies inside a box is painted in front of it, however the board lists them.
 *
 * "Inside" means the middle of the smaller shape is in the box (both ends, for a line).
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

  // True when `it` lies inside `box`. A box only holds shapes smaller than itself, so there are no loops.
  function contains(box, it) {
    if (!box || box.kind !== "box" || !it || it === box) return false;
    const inside = (x, y) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
    if (it.kind === "arrow") return inside(it.x1, it.y1) && inside(it.x2, it.y2);
    if (it.kind === "stroke") return it.points.every(p => inside(p.x, p.y));
    const w = it.w || 0, h = it.h || 0;
    return w * h < box.w * box.h && inside(it.x + w / 2, it.y + h / 2);
  }

  // True when something on the board lies inside this box.
  function holdsOthers(box, items) {
    return items.some(it => contains(box, it));
  }

  // The same shapes in painting order: every box comes before what lies inside it.
  // The board itself is not reordered.
  function drawOrder(items) {
    const boxes = items.filter(it => it.kind === "box");
    const done = new Set(), out = [];
    const emit = it => {
      if (done.has(it)) return;
      done.add(it);
      for (const b of boxes) if (contains(b, it)) emit(b);
      out.push(it);
    };
    items.forEach(emit);
    return out;
  }

  const api = { nearestLine, smallest, holdsOthers, drawOrder, contains };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PickShape = api;
})(typeof window !== "undefined" ? window : globalThis);
