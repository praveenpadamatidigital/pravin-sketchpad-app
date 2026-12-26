const test = require("node:test");
const assert = require("node:assert");
const E = require("../js/elbow-arrows.js");

const arrow = () => ({ kind: "arrow", x1: 0, y1: 100, x2: 200, y2: 0, via: [{ x: 300, y: 100 }, { x: 300, y: 0 }] });

test("an end keeps its part level when moved", () => {
  const a = arrow();
  E.moveEnd(a, "x1", 10, 140);
  assert.deepStrictEqual(a.via[0], { x: 300, y: 140 });
});

test("the label sits on the longest part", () => {
  assert.deepStrictEqual(E.labelPoint(arrow()), { x: 150, y: 100 });
});

test("a hand-drawn L becomes one bent arrow, a bow does not", () => {
  const line = (a, b) => Array.from({ length: 11 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 }));
  const ell = [...line({ x: 0, y: 0 }, { x: 200, y: 0 }), ...line({ x: 200, y: 0 }, { x: 200, y: 150 })];
  assert.deepStrictEqual(E.fromStroke(ell).via, [{ x: 200, y: 0 }]);
  const bow = Array.from({ length: 21 }, (_, i) => ({ x: 200 * Math.sin(i / 20 * Math.PI / 2), y: 150 * (1 - Math.cos(i / 20 * Math.PI / 2)) }));
  assert.strictEqual(E.fromStroke(bow), null);
});
