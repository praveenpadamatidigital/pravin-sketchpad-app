// Run: node tests/attach.test.js
const assert = require("assert");
const A = require("../js/attach.js");
const file = (name, text, path) => ({ name, webkitRelativePath: path, size: text.length, text: async () => text });

(async () => {
  for (const bad of [".env", "app/.env.local", "certs/a.txt", "x/server.pem", "secrets.json", "node_modules/a.js", "photo.png"]) assert.ok(!A.usable(bad, 10), bad);
  assert.ok(!A.usable("big.md", 400000) && A.usable("notes/a.md", 10));
  assert.ok(A.scrub('ok\nconst apiKey = "abcdef123456";\ngsk_' + "a".repeat(30)).split("\n").slice(1).every(l => l.startsWith("[line removed")));
  const filler = "Nothing to see here. ".repeat(40);
  const r = await A.add([file("a.md", "# A\n\n" + (filler + "\n\n").repeat(20)), file("b.md", "# Queues\n\n" + filler + "\n\n# Dead letter\n\nThe dead-letter queue keeps failed messages.", "f/b.md"), file("p.png", "x")]);
  assert.deepStrictEqual(r, { added: 2, skipped: 1 });
  const hit = A.pick("what is the dead letter queue", 3000);
  assert.ok(hit.text.includes("keeps failed messages") && hit.used[0] === "f/b.md" && hit.text.length <= 3000);
  const none = A.pick("please review this", 3000);
  assert.deepStrictEqual(none.used.sort(), ["a.md", "f/b.md"]);
  A.clear();
  assert.deepStrictEqual(A.pick("anything", 3000), { text: "", used: [] });
  await A.add([file("OPEN-MODEL-GUIDE.md", "# Guide\nBoxes need notes.", "w/OPEN-MODEL-GUIDE.md"), file("c.md", "Topics copy messages.")]);
  const g = A.pick("topics", 1000);
  assert.ok(g.used[0] === "w/OPEN-MODEL-GUIDE.md" && g.used.includes("c.md") && g.text.includes("Boxes need notes"));
  console.log("attach: all passed");
})();
