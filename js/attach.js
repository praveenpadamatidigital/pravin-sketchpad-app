/*
 * attach.js
 * One job: files attached to the chat. Decides which files can be read, keeps them in memory, and picks the
 * parts that fit a question, so that a free model's size limit is not passed. No screen work (js/tour.js).
 *
 * Attached files are never saved: reload the page and they are gone. The picked parts are sent to the chosen
 * model service with the question. Files that usually hold secrets are refused, and lines that look like a
 * key or password are removed.
 */
(function () {
  "use strict";

  const TEXT = /\.(md|txt|json|csv|js|jsx|ts|tsx|py|cs|java|sql|html|css|xml|yaml|yml|toml|sh|ps1|tf|bicep)$/i;
  const SECRET_FILE = /(^|\/)(\.env[^/]*|[^/]*\.(pem|key|pfx|p12)|[^/]*(secret|credential)[^/]*)$|(^|\/)(certs|\.git|node_modules)\//i;
  const SECRET_LINE = /gsk_[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{30,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|PRIVATE KEY|(password|api[_-]?key|secret|token)["']?\s*[:=]\s*["'][^"']{6,}/i;
  const MAX_FILE = 300000, MAX_FILES = 200, PIECE = 900;
  const GUIDE_FILE = /(^|\/)OPEN-MODEL-GUIDE\.md$/i, GUIDE_LIMIT = 4000; // always sent, outside the matching
  const COMMON = /^(the|and|for|with|this|that|what|why|how|does|can|you|are|from|about|file|files|folder|please|explain|tell|review)$/;

  let files = []; // [{ name, text }]

  const usable = (name, size) => TEXT.test(name) && !SECRET_FILE.test(name) && size <= MAX_FILE;
  const scrub = text => text.split(/\r?\n/).map(l => (SECRET_LINE.test(l) ? "[line removed: looks like a secret]" : l)).join("\n");

  // list: File objects from a file or folder picker. Returns how many were added and how many left out.
  async function add(list) {
    let added = 0, skipped = 0;
    for (const file of Array.from(list)) {
      const name = file.webkitRelativePath || file.name;
      if (!usable(name, file.size) || (files.length >= MAX_FILES && !files.some(f => f.name === name))) { skipped++; continue; }
      const text = scrub((await file.text()).replace(/^\uFEFF/, ""));
      files = files.filter(f => f.name !== name).concat({ name, text });
      added++;
    }
    return { added, skipped };
  }
  const clear = () => { files = []; };
  const names = () => files.map(f => f.name);

  // Pieces of about PIECE characters, cut at headings and blank lines.
  function pieces(text) {
    const out = [];
    let now = "";
    for (const block of text.split(/\n\s*\n|\n(?=#{1,6} )/)) {
      if (now && now.length + block.length > PIECE) { out.push(now); now = ""; }
      now += (now ? "\n\n" : "") + block;
      while (now.length > PIECE * 1.5) { out.push(now.slice(0, PIECE)); now = now.slice(PIECE); }
    }
    if (now.trim()) out.push(now);
    return out;
  }
  const words = s => (s.toLowerCase().match(/[a-z0-9#+]{3,}/g) || []).filter(w => !COMMON.test(w)).map(w => w.replace(/s$/, ""));

  // The parts that best match the question, up to limit characters. A rare word counts for more than a common
  // one. When nothing matches ("review this"), the start of each file is sent.
  const pick = (question, limit) => pickFrom(files, question, limit);
  // the same choice from any list of { name, text }: the attached files, or a long page note
  function pickFrom(files, question, limit) {
    const guide = files.find(f => GUIDE_FILE.test(f.name));
    const all = files.filter(f => f !== guide).flatMap(f => pieces(f.text).map((text, at) => ({ name: f.name, at, text, has: new Set(words(f.name + " " + text)) })));
    const asked = [...new Set(words(question))];
    const weight = new Map(asked.map(w => [w, Math.log(1 + all.length / (1 + all.filter(p => p.has.has(w)).length))]));
    all.forEach(p => { p.score = asked.reduce((n, w) => n + (p.has.has(w) ? weight.get(w) : 0), 0); });
    const matched = all.filter(p => p.score > 0).sort((a, b) => b.score - a.score || a.at - b.at);
    let text = guide ? "--- " + guide.name + "\n" + guide.text.slice(0, GUIDE_LIMIT) + "\n" : "";
    const used = guide ? [guide.name] : [];
    limit += text.length;
    for (const p of matched.length ? matched : all.slice().sort((a, b) => a.at - b.at)) {
      const part = "--- " + p.name + "\n" + p.text + "\n";
      if (text.length + part.length > limit) continue;
      text += part;
      if (!used.includes(p.name)) used.push(p.name);
    }
    return { text, used };
  }

  const Attach = { usable, scrub, add, clear, names, pieces, pick, pickFrom };
  if (typeof module !== "undefined") module.exports = Attach;
  else window.Attach = Attach;
})();
