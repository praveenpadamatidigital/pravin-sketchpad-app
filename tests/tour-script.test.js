// Run: node tests/tour-script.test.js
const assert = require("assert");
const T = require("../js/tour-script.js");

const items = [
  { id: "a", kind: "box", x: 0, y: 0, w: 100, h: 50, label: "1. MessageInput:\ntext box", notes: "hover words" },
  { id: "b", kind: "box", x: 0, y: 100, w: 100, h: 50, label: "2. useChatStream:\nholds messages" },
  { id: "c", kind: "box", x: 0, y: 200, w: 100, h: 50, label: "3. chatApi.js:\nfetch", notes: "Only file that knows HTTP" },
  { id: "d", kind: "box", x: 0, y: 300, w: 20, h: 20, label: "1" }
];
const md = "# Page\n\nIt shows the chat.\n\n## MessageInput\n\nEnter sends.\n\n## Other\n\n- useChatStream keeps the state.\n\n## Sources\n\n- MessageInput link";
const stops = T.build(items, md, "L2 React UI");
assert.deepStrictEqual(stops.map(s => s.ids[0]), [undefined, "a", "b", "c"], "intro, then the flow; a bare number is skipped");
assert.match(stops[0].say, /It shows the chat/);
assert.match(stops[1].say, /Enter sends/);
assert.doesNotMatch(stops[1].say, /hover words/, "the section of the note comes before the hover notes");
assert.match(stops[2].say, /keeps the state/);
assert.match(stops[3].say, /knows HTTP/);

for (const [heard, type] of [["Stop.", "stop"], ["resume", "resume"], ["repeat that", "repeat"], ["next", "next"], ["go back", "back"], ["okay end tour", "end"]]) {
  assert.strictEqual((T.command(heard) || {}).type, type, heard);
}
assert.deepStrictEqual(T.command("Explain 1.3.1"), { type: "explain", name: "1.3.1" });
assert.deepStrictEqual(T.command("explain box 2.3."), { type: "explain", name: "box 2.3" });
assert.strictEqual(T.command("we should stop the server next week"), null, "a long sentence is not a command");
assert.strictEqual(T.pieces("A. ".repeat(100)).every(p => p.length <= 180), true);
assert.strictEqual(T.findByName("chat api", items).id, "c");
assert.strictEqual(T.findByName("unicorn", items), null);
assert.strictEqual(T.command("stop talking").type, "quiet");
assert.strictEqual(T.echoes("the reply is streamed word by word", "The reply is streamed, word by word."), true);
assert.strictEqual(T.echoes("what happens if it fails", "The reply is streamed, word by word."), false);
console.log("tour-script: all passed");
