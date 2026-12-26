// Run: node tests/search.test.js
const assert = require("assert");
const S = require("../js/search-core.js");

const md = "intro text\n# Title\n<!-- # hidden -->\n## Chunking **size**\nUse [overlap](http://x) of 10%.\n```\n# not a heading\n```\n## Tokens\nwords become ids\n";
const secs = S.sections(md);
assert.deepStrictEqual(secs.map(s => [s.section, s.title]), [[-1, ""], [0, "Title"], [1, "Chunking size"], [2, "Tokens"]]);
assert.ok(secs[2].text.includes("not a heading"), "a # inside a code block is text");

const board = { items: [{ id: "a", kind: "box", label: "Embedding\nsystem", notes: "turns chunks into vectors" }, { id: "s", kind: "stroke", points: [] }] };
assert.deepStrictEqual(S.boxes(board), [{ itemId: "a", title: "Embedding system", text: "turns chunks into vectors" }]);
assert.deepStrictEqual(S.boxes(null), []);

const page = { id: "p1", name: "RAG", folder: "RAG" };
const units = secs.concat(S.boxes(board)).map(u => Object.assign({ page }, u));
assert.strictEqual(S.search(units, "OVERLAP chunking", "RAG")[0].title, "Chunking size");
assert.strictEqual(S.search(units, "vectors", "")[0].itemId, "a");
assert.strictEqual(S.search(units, "overlap vectors", "").length, 0, "all words must be in the same place");
assert.strictEqual(S.search(units, "a", "").length, 0, "one letter is not searched");
assert.strictEqual(S.search(units.concat(units, units, units), "chunk", "").length, 3, "at most three results from one page");
console.log("search ok");
