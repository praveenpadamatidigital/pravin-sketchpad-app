/*
 * open-view.js
 * One job: work out which part of the board to show. It changes nothing on the board.
 *
 * mainPart(): what "Fit" shows. One stray line far away would make the whole drawing tiny, or push it half off the screen, so
 * marks without text that lie far from the shapes with text are left out of the calculation. They stay on the board.
 *
 * find(): where a page opens on a phone. A big drawing fitted to a phone has letters too small to read, so it opens at a
 * readable size at the start of the drawing instead. "Fit" still shows the whole drawing. No DOM access: Node can test it.
 *
 * TO CHANGE THE SIZE: READABLE is the zoom a big page opens with (1 = 100%).
 */
(function () {
  "use strict";

  const READABLE = 0.85;
  const NEAR = 0.25; // a mark without text counts as part of the drawing within this share of the drawing's size
  const EDGE = 12; // space, in screen pixels, between the drawing and the edge of the screen

  // Only the bounds are used, so a long arrow belongs to the drawing as soon as one end is near it.
  function mainPart(shapes) {
    const named = shapes.filter(s => s.hasText);
    if (!named.length) return shapes;
    const x1 = Math.min(...named.map(s => s.x1)), y1 = Math.min(...named.map(s => s.y1));
    const x2 = Math.max(...named.map(s => s.x2)), y2 = Math.max(...named.map(s => s.y2));
    const near = Math.max(120, NEAR * Math.max(x2 - x1, y2 - y1));
    return shapes.filter(s => s.hasText || (s.x1 < x2 + near && s.x2 > x1 - near && s.y1 < y2 + near && s.y2 > y1 - near));
  }

  /**
   * @param {object} o
   * @param {Array}  o.shapes  { x1, y1, x2, y2, hasText } of everything on the page, in board units
   * @param {number} o.top     pixels at the top that floating buttons cover
   * @param {number} o.fit     the zoom at which the whole drawing fits
   * @returns {{zoom, panX, panY} | null}  null: fitting the whole drawing is readable enough
   */
  function find(o) {
    if (!o.shapes.length || o.fit >= READABLE) return null;
    // Start at the first shape with text, reading from the top left: a stray line far away must not open an empty screen.
    const named = o.shapes.filter(s => s.hasText), from = named.length ? named : o.shapes;
    const first = from.reduce((a, b) => (b.y1 + b.x1 / 4 < a.y1 + a.x1 / 4 ? b : a));
    return { zoom: READABLE, panX: EDGE - first.x1 * READABLE, panY: o.top + EDGE - first.y1 * READABLE };
  }

  const OpenView = { mainPart, find, READABLE };
  if (typeof module !== "undefined") module.exports = OpenView;
  else window.OpenView = OpenView;
})();
