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
const notes = "## In one minute\n\nSee [docs](https://x.test/a).\n\n```\nfetch('https://api.test')\n```\n" + "word ".repeat(30);
const full = "Here it is.\n===NOTES===\n" + notes + "\n===PAGE===\n" + reply + "\n===END===";
const got = C.extract(full, "stop");
assert.deepStrictEqual([got.kind, got.said, got.problems], ["page", "Here it is.", []]);
assert.ok(C.extract(full.slice(0, -60), "length").problems[0].includes("cut off"));
assert.ok(C.extract(full.slice(0, -60), "stop").problems.length);
assert.deepStrictEqual(C.extract("A graph of steps.", "stop"), { kind: "chat", text: "A graph of steps." });
assert.ok(C.extract(reply, "stop").problems.length, "JSON without markers has no note");
const md = C.chatNote(got.draft, got.notes, "m");
assert.ok(md.includes("See docs.") && !md.includes("x.test") && md.includes("https://api.test") && md.includes("no verified sources"));
assert.ok(C.chatSystem("").includes("misheard"));
assert.ok(C.chatSystem("").includes("LangGraph, LangChain") && C.NAMES_HEARD.length < 600);
assert.ok(C.chatSystem("RULES").includes("===PAGE===") && C.chatSystem("x".repeat(20000)).length < 9000);
const files = ["architect-elevator-book/002-the-architect-elevator.txt", "architect-elevator-book/043-x.txt", "udemy-react/043-state.txt", "udemy-react/002-intro.txt"];
assert.deepStrictEqual(C.pickSource(files, "take this file, architect elevator chapter 2"), [files[0]]);
assert.deepStrictEqual(C.pickSource(files, "react lesson 43"), [files[2]]);
assert.deepStrictEqual(C.pickSource(files, "chapter 43"), [files[1], files[2]]);
assert.deepStrictEqual(C.pickSource(files, "react 99"), []);
assert.deepStrictEqual(C.pickSource(files, "hello"), []);
const guide = "# Guide\n\n## Start here: your first reply\nReply with what you understood. Ready for a sample.\n\n## Rules\n- Never invent a link.";
assert.ok(!C.chatSystem(guide).includes("Ready for a sample") && C.chatSystem(guide).includes("Never invent a link."), "the first-reply routine is left out");
assert.ok(!C.chatSystem("## Start here\nReady for a sample").includes("Ready for a sample") && C.chatSystem("x").includes("three short sentences"));
const R = require("../js/rich-text.js");
const rich = R.blocks("### Title\n**Bold** text\n- a\n- b\n| x | y |\n|---|---|\n| 1 | 2 |\n```js\nlet a;\n```\n```flow\nA[User] -->|asks| B[API]\nB -> Model: prompt\nModel -> B\n```");
assert.deepStrictEqual(rich.map(p => p.type), ["heading", "text", "list", "table", "code", "flow"]);
assert.strictEqual(rich[4].text, "let a;", "the copy button gets the code alone");
assert.deepStrictEqual(rich[3].rows, [["x", "y"], ["1", "2"]]);
assert.deepStrictEqual(rich[5].graph.nodes.map(n => [n.label, n.row]), [["User", 0], ["API", 1], ["Model", 2]]);
assert.deepStrictEqual(rich[5].graph.edges.map(e => e.label), ["asks", "prompt", ""]);
assert.strictEqual(R.blocks("```mermaid\nsequenceDiagram\nA->>B: hi\n```")[0].type, "code", "an unknown diagram stays readable as code");
assert.strictEqual(R.spoken("Hi.\n```flow\nA -> B\n```\nBye.").replace(/\s+/g, " "), "Hi. Bye.");
const P = require("../js/page-chat.js");
assert.strictEqual(P.fixNames("draw long graph and Lang chain"), "draw LangGraph and LangChain");
const F = require("../js/free-models.js");
assert.deepStrictEqual(F.pick([{ id: "b/two:free", name: "B Two (free)" }, { id: "a/paid", name: "Paid" },
  { id: "c/pic:free", name: "Pic", architecture: { output_modalities: ["image"] } }, { id: "a/one:free", name: "A One (free)" }]),
  [["a/one:free", "A One"], ["b/two:free", "B Two"]]);
console.log("page-maker ok");

// ---------- Talk: when has the speaker finished? (js/voice-ear.js) ----------
{
  const { detector } = require("../js/voice-ear.js");
  const run = levels => { const judge = detector(); let v = "wait", t = 0; for (const l of levels) { v = judge(l); t += 100; if (v === "end" || v === "nothing") break; } return [v, t]; };
  const of = (level, ms) => Array(ms / 100).fill(level);
  assert.deepStrictEqual(run([...of(0.002, 1000), ...of(0.1, 2000), ...of(0.002, 3000)]), ["end", 5200], "ends 2.2 s after the speech");
  assert.deepStrictEqual(run([...of(0.002, 500), ...of(0.1, 1000), ...of(0.002, 1000), ...of(0.1, 1000), ...of(0.002, 3000)]), ["end", 5700], "a short pause does not end it");
  assert.deepStrictEqual(run(of(0.002, 25000)), ["nothing", 20000], "silence is given up");
  assert.strictEqual(run([...of(0.002, 500), 0.2, ...of(0.002, 21000)])[0], "nothing", "one click is not speech");
  assert.strictEqual(run([...of(0.1, 2000), ...of(0.004, 3000)])[0], "end", "speaking at once is heard");
  assert.strictEqual(run([...of(0.002, 500), ...of(0.1, 1000), ...of(0.012, 3000)])[0], "speech", "a soft end of a sentence still counts");
  assert.strictEqual(run(of(0.1, 50000))[0], "end", "a room that is never quiet is cut off");
  assert.deepStrictEqual(run([...of(0.002, 500), ...of(0.1, 10000), ...of(0.002, 3000)]), ["end", 12700], "long talking is not cut");
  assert.strictEqual(run([...of(0.002, 500), ...Array(60).fill(0).flatMap((_, i) => [0.08, 0.1, 0.03, 0.12, 0.004].slice(i % 5, i % 5 + 1))])[0], "speech", "speech with dips");
  assert.strictEqual(run([...of(0.02, 6000), ...of(0.1, 1000), ...of(0.02, 4000)])[0], "end", "a steady fan is not speech");
  assert.strictEqual(run([...of(0.002, 500), ...of(0.013, 1000), ...of(0.002, 3000)])[0], "end", "a quiet voice is heard");
  console.log("voice-ear ok");
}
