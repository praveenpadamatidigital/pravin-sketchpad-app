// Run: node tests/page-update.test.js
const assert = require("assert");
const U = require("../js/page-update-core.js");

const box = (id, label, x, y) => ({ id, kind: "box", shape: "rect", x, y, w: 250, h: 100, color: "blue", label, notes: "n" });
const board = { pageId: "p", items: [{ id: "g", kind: "box", shape: "group", x: 30, y: 20, w: 320, h: 340, label: "Area" },
  box("a", "One", 65, 70), box("b", "Two", 65, 210), { id: "s", kind: "sticky", x: 30, y: 400, w: 300, h: 90, label: "why" },
  { id: "pen", kind: "stroke", points: [{ x: 500, y: 60 }, { x: 520, y: 80 }] }] };
const seen = U.describe(board);
const ref = id => Object.keys(seen.refs).find(r => seen.refs[r] === id);
assert.ok(seen.text.includes("(area)") && !seen.text.includes("undefined"));

const r = U.resolve([{ op: "add", ref: "n1", text: "Three", after: ref("b") }, { op: "connect", from: ref("b"), to: "n1", label: "go" },
  { op: "edit", box: ref("a"), text: "First" }], seen, "t");
assert.deepStrictEqual(r.problems, []);
const done = U.apply(board, r.ops);
const at = id => done.board.items.find(i => i.id === id);
assert.strictEqual(at("a").label, "First");
assert.strictEqual(at("a").notes, "n", "a note that was not sent is kept");
assert.strictEqual(at(r.ops[0].id).y, 350, "new box goes under the one it follows");
assert.ok(at("g").h > 340 && at("s").y > 400, "the area grows and what is below moves down");
assert.deepStrictEqual(at("pen"), board.items[4], "drawings are untouched");
assert.strictEqual(board.items.length, 5, "the saved board is not changed in place");
assert.ok(U.resolve([{ op: "remove", box: "zz" }], seen, "t").problems.length);
const gone = U.apply(done.board, [{ op: "remove", id: "b" }]).board.items;
assert.ok(!gone.some(i => i.id === "b" || i.fromId === "b"), "a removed box takes its arrows");

const md = "# T\n\n## In one minute\n\nShort.\n\n## How it works\n\n### 1. One\n\nA.\n\n```\n## not a heading\n```\n\n## Questions\n\nQ.\n";
const m = U.mergeNote(md, { text: "## How it works\n\n### 2. Two\n\nB.\n\n### 1. One\n\nA2.", drops: ["## Questions"] });
assert.ok(m.md.includes("A2.") && m.md.includes("Short.") && !m.md.includes("Q.") && m.md.indexOf("### 2. Two") > m.md.indexOf("### 1. One"));
assert.strictEqual(U.mergeNote(md, { text: "", drops: [] }).md, md);
assert.ok(U.mergeNote(md, { text: "## In one minute\n\nMore.", unseen: ["in one minute"] }).md.includes("Short.\n\nMore."), "unseen text is added to, not replaced");
const long = "# T\n\n## Alpha\n\n" + "a ".repeat(3000) + "\n\n## Cache\n\nkeeps vectors\n";
const o = U.outline(long, "change the cache section");
assert.ok(o.text.includes("keeps vectors") && o.unseen.includes("alpha") && o.text.length < 5000);

assert.strictEqual(U.extract("Because it is big.", "stop").kind, "chat");
const got = U.extract('Done.\n===NOTES===\n\n===PAGE===\n{"changes":[{"op":"remove","box":"b1"}]}\n===END===', "stop");
assert.deepStrictEqual([got.said, got.notes, got.changes.length, got.problems], ["Done.", "", 1, []]);
assert.ok(U.extract('x\n===PAGE===\n{"changes":[', "length").problems.length);
console.log("page-update ok");
