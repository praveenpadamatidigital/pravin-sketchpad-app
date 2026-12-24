// Run: node tests/ask-ai.test.js
const assert = require("assert");
const A = require("../js/ask-ai.js");
const T = require("../js/tour-script.js");

const ids = A.models().map(m => m.provider);
assert.deepStrictEqual([...new Set(ids)], ["groq", "gemini", "openrouter"]);
const m = A.message({ page: "P", box: { name: "Box A", say: "x".repeat(9000) }, boxes: ["", "Box A"], question: "why?", earlier: [{ q: "what", a: "that" }] });
assert.ok(m.includes("Q: what") && m.endsWith("QUESTION: why?") && m.length < 4300);
const g = A.message({ page: "P", box: { name: "", say: "" }, boxes: [], question: "q", guide: "G".repeat(9000) });
assert.ok(g.startsWith("GUIDE") && g.length < 4300);
const n = A.message({ page: "P", box: { name: "", say: "" }, boxes: [], question: "q", folderNotes: "N".repeat(9000) });
assert.ok(n.startsWith("FOLDER NOTES") && n.length < 2300);
assert.ok(A.message({ page: "P", box: { name: "", say: "" }, boxes: [], question: "q", pageFile: "genai/l2-react-ui.json" }).includes("genai/l2-react-ui.md"));
const w = A.message({ page: "P", box: { name: "B", say: "b".repeat(9000) }, boxes: [], question: "q", pageNote: "WHOLE".repeat(3000) });
assert.ok(w.includes("PAGE NOTE") && w.length < 6900);
assert.deepStrictEqual(T.command("Ask why is the reply streamed?"), { type: "ask", question: "why is the reply streamed?" });
assert.strictEqual(T.command("stop").type, "stop");
console.log("ask-ai: all passed");
