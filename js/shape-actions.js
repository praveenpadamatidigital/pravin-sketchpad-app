/*
 * shape-actions.js
 * One job: work out the new position and size of shapes for voice commands (move, resize, connect, place, group).
 * It works on plain shape objects and knows nothing about the page, so it can be tested with Node.
 * Rectangles are { x1, y1, x2, y2 } in board units. bounds(it) is given by the app and returns such a rectangle.
 */
(function () {
  "use strict";

  const STEPS = { little: 20, normal: 60, lot: 200 };        // how far "move left" goes
  const GROWTH = { little: 1.1, normal: 1.25, lot: 1.6 };    // how much "bigger" grows
  const SMALLEST = { w: 60, h: 36 };
  const GAP = 10;        // free space around a placed shape
  const TITLE = 30;      // a section keeps its title free

  const isGroup = it => it.kind === "box" && it.shape === "group";
  const middle = r => ({ x: (r.x1 + r.x2) / 2, y: (r.y1 + r.y2) / 2 });
  const touches = (a, b, gap) => a.x1 < b.x2 + gap && a.x2 + gap > b.x1 && a.y1 < b.y2 + gap && a.y2 + gap > b.y1;
  const contains = (r, p, extra) => p.x >= r.x1 - extra && p.x <= r.x2 + extra && p.y >= r.y1 - extra && p.y <= r.y2 + extra;

  // The shape, and for a section everything whose middle is inside it.
  function withContents(it, items, bounds) {
    if (!isGroup(it)) return [it];
    const r = bounds(it);
    return items.filter(o => o === it || (!isGroup(o) && contains(r, middle(bounds(o)), 0)));
  }

  // Moves a shape with its contents. Arrow ends that touch a moved shape follow it.
  function move(it, dx, dy, items, bounds, moveItemBy) {
    const moving = withContents(it, items, bounds);
    const boxes = moving.filter(o => o.kind === "box" || o.kind === "sticky").map(bounds);
    items.filter(o => o.kind === "arrow" && !moving.includes(o)).forEach(a => {
      if (boxes.some(r => contains(r, { x: a.x1, y: a.y1 }, 8))) { a.x1 += dx; a.y1 += dy; }
      if (boxes.some(r => contains(r, { x: a.x2, y: a.y2 }, 8))) { a.x2 += dx; a.y2 += dy; }
    });
    moving.forEach(o => moveItemBy(o, dx, dy));
  }

  // { dx, dy } for a direction word and an amount ("little", "normal", "lot" or a number).
  function step(direction, size) {
    const n = typeof size === "number" ? size : STEPS[size] || STEPS.normal;
    return { dx: direction === "left" ? -n : direction === "right" ? n : 0, dy: direction === "up" ? -n : direction === "down" ? n : 0 };
  }

  // Resizes around the top left corner. wide and tall are 1 (more), 0 (same) or -1 (less).
  function resize(it, wide, tall, size) {
    const f = GROWTH[size] || GROWTH.normal, extra = typeof size === "number" ? size : 0;
    const next = (value, way, least) => (way === 0 ? value : Math.max(least, Math.round(extra ? value + way * extra : way > 0 ? value * f : value / f)));
    it.w = next(it.w, wide, SMALLEST.w);
    it.h = next(it.h, tall, SMALLEST.h);
  }

  // Start and end of an arrow between two rectangles, from edge to edge.
  function arrowBetween(a, b) {
    const p = middle(a), q = middle(b);
    const sideways = a.x2 <= b.x1 || b.x2 <= a.x1;
    if (sideways) return p.x < q.x ? { x1: a.x2 + 4, y1: p.y, x2: b.x1 - 4, y2: q.y } : { x1: a.x1 - 4, y1: p.y, x2: b.x2 + 4, y2: q.y };
    return p.y < q.y ? { x1: p.x, y1: a.y2 + 3, x2: q.x, y2: b.y1 - 3 } : { x1: p.x, y1: a.y1 - 3, x2: q.x, y2: b.y2 + 3 };
  }

  // The nearest free place for a w x h shape right, left, below or above a rectangle. Searches away from it.
  function beside(where, near, w, h, taken) {
    const start = { right: [near.x2 + GAP + 8, near.y1], left: [near.x1 - GAP - 8 - w, near.y1], below: [near.x1, near.y2 + GAP + 4], above: [near.x1, near.y1 - GAP - 4 - h] }[where];
    const way = { right: [10, 0], left: [-10, 0], below: [0, 10], above: [0, -10] }[where];
    for (let i = 0; i < 400; i++) {
      const x = start[0] + way[0] * i, y = start[1] + way[1] * i;
      if (!taken.some(t => touches({ x1: x, y1: y, x2: x + w, y2: y + h }, t, GAP - 2))) return { x, y };
    }
    return { x: start[0], y: start[1] };
  }

  // The first free place inside a section or box, from the top left. null when the shape does not fit.
  function inside(outer, w, h, taken) {
    for (let y = outer.y1 + TITLE; y + h <= outer.y2 - GAP; y += 5) {
      for (let x = outer.x1 + GAP + 10; x + w <= outer.x2 - GAP; x += 10) {
        if (!taken.some(t => touches({ x1: x, y1: y, x2: x + w, y2: y + h }, t, GAP - 2))) return { x, y };
      }
    }
    return null;
  }

  // The rectangle of a section around several rectangles.
  function around(rects) {
    const x1 = Math.min(...rects.map(r => r.x1)) - 20, y1 = Math.min(...rects.map(r => r.y1)) - TITLE - 10;
    return { x: x1, y: y1, w: Math.max(...rects.map(r => r.x2)) + 20 - x1, h: Math.max(...rects.map(r => r.y2)) + 20 - y1 };
  }

  const ShapeActions = { withContents, move, step, resize, arrowBetween, beside, inside, around };
  if (typeof module !== "undefined") module.exports = ShapeActions;
  else window.ShapeActions = ShapeActions;
})();
