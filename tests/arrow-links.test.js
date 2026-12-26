const test = require("node:test");
const assert = require("node:assert");
const L = require("../js/arrow-links.js");

const box = (id, x, y, w, h, shape = "rect") => ({ id, kind: "box", shape, x, y, w, h });
const arrow = (x1, y1, x2, y2) => ({ kind: "arrow", x1, y1, x2, y2 });
const page = () => {
  const a = box("a", 0, 0, 100, 50), b = box("b", 300, 0, 100, 50), ab = arrow(100, 25, 300, 25);
  return { a, b, ab, items: [a, b, ab] };
};

test("an attached end follows its box", () => {
  const { a, ab, items } = page();
  const p = L.plan(items, a);
  a.y += 40; L.move(p, 0, 40);
  assert.deepStrictEqual([ab.x1, ab.y1, ab.x2, ab.y2], [100, 65, 300, 25]);
});

test("a container takes its boxes and their arrows with it", () => {
  const g = box("g", -20, -40, 460, 120, "group");
  const { a, ab, items } = page();
  const p = L.plan([g, ...items], g);
  L.move(p, 10, 0);
  assert.strictEqual(a.x, 10);
  assert.deepStrictEqual([ab.x1, ab.x2], [110, 310]);
});

test("resizing keeps the end on the same side", () => {
  const { a, ab, items } = page();
  const p = L.plan(items, a);
  a.w = 200; L.resize(p, a);
  assert.strictEqual(ab.x1, 200);
});

test("deleting a box removes the arrows that pointed at it", () => {
  const { a, items } = page();
  assert.deepStrictEqual(L.dropLoose(items, items.filter(i => i !== a)).map(i => i.id), ["b"]);
});
