/*
 * free-spot.js - finds an empty place for a new note or task box.
 *
 * Used by Quick Capture and the "add task" / "add note" voice commands, so that
 * a new shape never lands on top of something already on the board.
 *
 * Order of preference:
 *   1. the empty place on the visible part of the board nearest to `near`
 *      (the selected shape, or the middle of the view when nothing is selected)
 *   2. outside the drawing: to its right or below it, whichever is nearer
 *
 * All rectangles are { x1, y1, x2, y2 } in board units (not screen pixels).
 * No DOM access here, so it can be tested with Node.
 */
(function (root) {
  "use strict";

  const GAP = 18;    // free space kept around the new shape
  const STEP = 20;   // distance between the places that are tried
  const EDGE = 24;   // smallest x and y, so the shape is not cut off by the board edge

  function touches(a, b) {
    return a.x1 < b.x2 + GAP && a.x2 + GAP > b.x1 && a.y1 < b.y2 + GAP && a.y2 + GAP > b.y1;
  }

  /* Distance between two rectangles; 0 when they touch. */
  function distance(a, b) {
    const dx = Math.max(b.x1 - a.x2, a.x1 - b.x2, 0);
    const dy = Math.max(b.y1 - a.y2, a.y1 - b.y2, 0);
    return Math.hypot(dx, dy);
  }

  function rectAt(x, y, w, h) { return { x1: x, y1: y, x2: x + w, y2: y + h }; }

  /**
   * @param {object} o
   * @param {number} o.w         width of the new shape
   * @param {number} o.h         height of the new shape
   * @param {Array}  o.occupied  rectangles already on the board
   * @param {object} o.view      the visible part of the board
   * @param {object} [o.near]    stay close to this rectangle
   * @returns {{x:number, y:number, inView:boolean}}
   */
  function find(o) {
    const { w, h, occupied, view } = o;
    const midX = (view.x1 + view.x2) / 2, midY = (view.y1 + view.y2) / 2;
    const near = o.near || { x1: midX, y1: midY, x2: midX, y2: midY };
    // Between places equally near, take the one whose middle is closest too.
    const score = (r) => distance(r, near) +
      0.01 * Math.hypot((r.x1 + r.x2 - near.x1 - near.x2) / 2, (r.y1 + r.y2 - near.y1 - near.y2) / 2);

    let best = null, bestScore = Infinity;
    for (let y = Math.max(EDGE, view.y1 + GAP); y + h + GAP <= view.y2; y += STEP) {
      for (let x = Math.max(EDGE, view.x1 + GAP); x + w + GAP <= view.x2; x += STEP) {
        const r = rectAt(x, y, w, h);
        const s = score(r);
        if (s < bestScore && !occupied.some((other) => touches(r, other))) { best = r; bestScore = s; }
      }
    }
    if (best) return { x: Math.round(best.x1), y: Math.round(best.y1), inView: true };
    if (!occupied.length) return { x: EDGE, y: EDGE, inView: false };

    // The visible part is full: go just outside the whole drawing.
    const right = Math.max(...occupied.map((r) => r.x2)) + 2 * GAP;
    const below = Math.max(...occupied.map((r) => r.y2)) + 2 * GAP;
    const choices = [
      rectAt(Math.max(EDGE, right), Math.max(EDGE, near.y1), w, h),
      rectAt(Math.max(EDGE, near.x1), Math.max(EDGE, below), w, h)
    ].sort((a, b) => score(a) - score(b));
    return { x: Math.round(choices[0].x1), y: Math.round(choices[0].y1), inView: false };
  }

  const api = { find, touches };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FreeSpot = api;
})(typeof self !== "undefined" ? self : this);
