// Run: node tests/page-maker.test.js
const assert = require("assert");
const C = require("../js/page-maker-core.js");

const reply = JSON.stringify({ id: "test-page", title: "Test page",
  columns: [{ name: "From", color: "blue" }, { name: "To", color: "green" }],
  boxes: [{ key: "a", name: "One", column: 0, row: 0, explain: "x" }, { key: "b", name: "Two", column: 1, row: 0, explain: "x" }, { key: "c", name: "Three", column: 1, row: 1, explain: "x" }],
  arrows: [{ from: "a", to: "b", label: "go" }], oneMinute: "Short." });
const d = C.parse("<think>hm</think>" + reply);
C.repair(d);
assert.deepStrictEqual(C.check(d), []);
assert.ok(C.board(d, "Learning", "2026-01-01T00:00:00Z", []).items.length >= 6);
assert.ok(C.note(d, [], "model").startsWith("# Test page"));
const parts = C.split("A paragraph of text.\n\n".repeat(2000));
assert.ok(parts.length > 1 && parts.every(p => p.length <= 12500));
assert.ok(C.messages("x".repeat(20000), "m")[0].content.length < 8000);
const files = ["architect-elevator-book/002-the-architect-elevator.txt", "architect-elevator-book/043-x.txt", "udemy-react/043-state.txt", "udemy-react/002-intro.txt"];
assert.deepStrictEqual(C.pickSource(files, "take this file, architect elevator chapter 2"), [files[0]]);
assert.deepStrictEqual(C.pickSource(files, "react lesson 43"), [files[2]]);
assert.deepStrictEqual(C.pickSource(files, "chapter 43"), [files[1], files[2]]);
assert.deepStrictEqual(C.pickSource(files, "react 99"), []);
assert.deepStrictEqual(C.pickSource(files, "hello"), []);
const F = require("../js/free-models.js");
assert.deepStrictEqual(F.pick([{ id: "b/two:free", name: "B Two (free)" }, { id: "a/paid", name: "Paid" },
  { id: "c/pic:free", name: "Pic", architecture: { output_modalities: ["image"] } }, { id: "a/one:free", name: "A One (free)" }]),
  [["a/one:free", "A One"], ["b/two:free", "B Two"]]);
console.log("page-maker ok");
