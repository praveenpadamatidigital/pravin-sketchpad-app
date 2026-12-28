// Run: node tests/page-update-streaming.test.js
const assert = require("assert");
const U = require("../js/page-update-core.js");
const AP = require("../js/ai-providers.js");

// 1. Incremental extractCompletedChanges across arbitrary chunk boundaries
const fullReply = [
  '<think>planning 3 ops</think>',
  'I added Redis Cache after API Gateway, connected them, and renamed API Gateway.\n',
  '===NOTES===\n## Caching\nRedis caches hot reads.\n',
  '===PAGE===\n{"changes":[\n',
  ' {"op":"add","ref":"n1","text":"Redis Cache","explain":"Caches hot {k:v} \\"reads\\"","after":"b1"},\n',
  ' {"op":"connect","from":"b1","to":"n1","label":"cache"},\n',
  ' {"op":"edit","box":"b1","text":"API Gateway v2"}\n',
  ']}\n===END==='
].join("");

const seenCounts = [];
let buf = "";
for (let i = 0; i < fullReply.length; i += 7) {
  buf += fullReply.slice(i, i + 7);
  const res = U.extractCompletedChanges(buf);
  if (!seenCounts.length || seenCounts[seenCounts.length - 1] !== res.changes.length) {
    seenCounts.push(res.changes.length);
  }
}
assert.deepStrictEqual(seenCounts, [0, 1, 2, 3], "changes must arrive one-by-one: 0 -> 1 -> 2 -> 3");
const finalScan = U.extractCompletedChanges(fullReply);
assert.strictEqual(finalScan.finished, true);
assert.strictEqual(finalScan.changes.length, 3);
assert.strictEqual(finalScan.changes[0].explain, 'Caches hot {k:v} "reads"');

// 2. extractSpokenSoFar hides <think>, partial markers, and JSON
assert.strictEqual(U.extractSpokenSoFar("<think>secret").text, "");
assert.strictEqual(U.extractSpokenSoFar("<think>secret</think>Hello world").text, "Hello world");
assert.strictEqual(U.extractSpokenSoFar("Hello world\n===NO").text, "Hello world");
assert.strictEqual(U.extractSpokenSoFar("Hello world\n===NOTES===\n## Heading").text, "Hello world");
assert.strictEqual(U.extractSpokenSoFar("Hello world\n===NOTES===\n## Heading").done, true);
assert.strictEqual(U.extractSpokenSoFar('Hello world\n{"changes":[{"op":"add"}]}').text, "Hello world");

// 3. Incremental resolve + apply matches full batch resolve + apply
const board = {
  pageId: "demo",
  items: [
    { id: "box1", kind: "box", shape: "rect", x: 60, y: 60, w: 250, h: 100, color: "blue", label: "API Gateway", notes: "" }
  ]
};
const seen = U.describe(board);
let liveBoard = board;
let appliedCount = 0;
const itemCounts = [liveBoard.items.length];
for (let k = 1; k <= 3; k++) {
  const partial = finalScan.changes.slice(0, k);
  const res = U.resolve(partial, seen, "st1");
  assert.deepStrictEqual(res.problems, []);
  const newOps = res.ops.slice(appliedCount);
  appliedCount = partial.length;
  liveBoard = U.apply(liveBoard, newOps).board;
  itemCounts.push(liveBoard.items.length);
}
assert.deepStrictEqual(itemCounts, [1, 2, 3, 3], "box added (2), arrow added (3), box edited (3)");
assert.strictEqual(liveBoard.items.find(i => i.id === "box1").label, "API Gateway v2");
assert.strictEqual(liveBoard.items.filter(i => i.kind === "arrow").length, 1);

const batchGot = U.extract(fullReply, "stop");
assert.deepStrictEqual(batchGot.problems, []);
const batchRes = U.resolve(batchGot.changes, seen, "st1");
const batchBoard = U.apply(board, batchRes.ops).board;
assert.deepStrictEqual(liveBoard, batchBoard, "incremental board matches full batch board");

// 4. ai-providers.js backward-compatible single-message AND multi-turn messages SSE test
const legacyReq = AP.PROVIDERS.groq.request("k", "sys guide", "hello?", "openai/gpt-oss-120b");
assert.strictEqual(legacyReq.body.stream, true);
assert.deepStrictEqual(legacyReq.body.messages, [
  { role: "system", content: "sys guide" },
  { role: "user", content: "hello?" }
]);

const multiMsgs = [
  { role: "system", content: "sys" },
  { role: "user", content: "turn 1" },
  { role: "assistant", content: "reply 1" },
  { role: "user", content: "turn 2" }
];
const multiReq = AP.PROVIDERS.groq.request("k", "", "", "openai/gpt-oss-120b", multiMsgs, { max_tokens: 3500, temperature: 0.2 });
assert.strictEqual(multiReq.body.stream, true);
assert.strictEqual(multiReq.body.max_completion_tokens, 3500);
assert.strictEqual(multiReq.body.max_tokens, undefined);
assert.strictEqual(multiReq.body.temperature, 0.2);
assert.deepStrictEqual(multiReq.body.messages, multiMsgs);

const gemReq = AP.PROVIDERS.gemini.request("k", "", "", "gemini-3.5-flash-lite", multiMsgs, { max_tokens: 2000 });
assert.strictEqual(gemReq.body.systemInstruction.parts[0].text, "sys");
assert.strictEqual(gemReq.body.contents.length, 3);
assert.strictEqual(gemReq.body.contents[1].role, "model");

// Mock fetch to verify real getReader() SSE streaming through AP.ask()
(async () => {
  const sseChunks = [
    'data: {"model":"openai/gpt-oss-120b","choices":[{"delta":{"content":"Hi "}}]}\n\n',
    'data: {"model":"openai/gpt-oss-120b","choices":[{"delta":{"content":"there!"},"finish_reason":"stop"}],"usage":{"total_tokens":42}}\n\n',
    'data: [DONE]\n\n'
  ];
  const origFetch = global.fetch;
  let capturedBody = null;
  global.fetch = async (_url, opts) => {
    capturedBody = JSON.parse(opts.body);
    let idx = 0;
    const enc = new TextEncoder();
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: {
        getReader: () => ({
          read: async () => idx < sseChunks.length ? { done: false, value: enc.encode(sseChunks[idx++]) } : { done: true, value: undefined }
        })
      }
    };
  };
  try {
    const pieces = [];
    let gotModel = "", gotFinish = "";
    const toks = await AP.ask({
      provider: "groq",
      model: "openai/gpt-oss-120b",
      key: "test-key",
      messages: multiMsgs,
      extra: { max_tokens: 3500, temperature: 0.2 },
      onModel: m => { gotModel = m; },
      onFinish: f => { gotFinish = f; },
      onText: t => { pieces.push(t); }
    });
    assert.deepStrictEqual(pieces, ["Hi ", "there!"]);
    assert.strictEqual(gotModel, "openai/gpt-oss-120b");
    assert.strictEqual(gotFinish, "stop");
    assert.strictEqual(toks, 42);
    assert.strictEqual(capturedBody.stream, true);
    assert.strictEqual(capturedBody.messages.length, 4);
    console.log("page-update-streaming: all passed");
  } finally {
    global.fetch = origFetch;
  }
})().catch(e => { console.error(e); process.exit(1); });
