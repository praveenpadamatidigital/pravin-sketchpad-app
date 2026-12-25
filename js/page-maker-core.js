/*
 * page-maker-core.js
 * One job: turn an open model's reply into a whiteboard page and note. No screen or network code.
 * The functions are copied from the laptop's tools/make-page.js; change both together.
 * The chat functions at the end are online only, so the laptop tool does not have them.
 */
(function () {
"use strict";

const COLORS = ["blue", "green", "amber", "red", "ink"]; // the colours the board draws

const MAX_MATERIAL = 13000; // characters for one page, so one request fits the free tier

const MAX_RULES = 5000; // the guide is about 3600 of this; the free tier allows 8000 tokens a minute

const FORMAT = `Reply with ONE JSON object and nothing else:
{"id":"lower-case-hyphen-page-id","title":"Page title",
 "columns":[{"name":"place or stage, at most 30 characters","color":"${COLORS.join("|")}"}],
 "boxes":[{"key":"a","name":"short name, at most 28 characters","detail":"what it does, at most 40 characters","column":0,"row":0,
           "explain":"2 to 4 plain sentences about this box, using only the material"}],
 "arrows":[{"from":"a","to":"b","label":"at most 10 characters or empty"}],
 "example":"at most 10 short lines of code that show the idea, with \\n between lines, or empty if the material has no code",
 "why":"one sentence, at most 140 characters: why this matters",
 "oneMinute":"3 sentences","tryFirst":["question, at most 140 characters"],"whenItFails":["sentence"],
 "interview":[{"q":"question","a":"short answer"}]}
Rules: find the one idea of the material and draw its crux, not every detail. 2 or 3 columns, read left to right.
The columns are stages of ONE flow (for example where the data is, what passes it, what appears on screen), not a list of
topics. At least one arrow goes from each column to the next.
3 to 9 boxes, rows 0 to 2, one box in a place. List the boxes in the order of the flow. Box names are all different.
An arrow goes to the next column to the right (same row or one row away), or down one row in the same column.
Drop greetings and video talk. No links or web addresses. Do not add facts that are not in the material.`;

function parse(reply) {
  const text = String(reply).replace(/<think>[\s\S]*?<\/think>/g, "");
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
}

// Two boxes are neighbours when an arrow between them crosses no other box.
const neighbours = (a, b) => (b.column === a.column + 1 && Math.abs(b.row - a.row) <= 1) || (b.column === a.column && b.row === a.row + 1);

// Small faults are put right here, so a good draft is not thrown away for them: long texts are cut at a
// word, and an arrow that would cross a box is left out. Returns what was changed.
function repair(d) {
  const changed = [];
  if (!d || !Array.isArray(d.boxes)) return changed;
  const cut = (text, most) => {
    const t = String(text || "");
    if (t.length <= most) return t;
    const short = t.slice(0, most + 1).replace(/\s+\S*$/, "");
    return (short && short.length <= most ? short : t.slice(0, most)).trim();
  };
  for (const b of d.boxes) {
    if (!b) continue;
    const name = cut(b.name, 34), detail = cut(b.detail, 40);
    if (name !== String(b.name || "") || detail !== String(b.detail || "")) changed.push("Shortened the text of box " + name);
    b.name = name; b.detail = detail;
  }
  const cols = Array.isArray(d.columns) ? Math.min(d.columns.length, 3) : 0, taken = new Set();
  if (d.boxes.length <= 9 && cols >= 2) for (const b of d.boxes.filter(Boolean)) {
    const column = Number.isInteger(b.column) && b.column >= 0 && b.column < cols ? b.column : cols - 1;
    const row = [0, 1, 2].includes(b.row) ? b.row : 2;
    const free = [];
    for (let c = 0; c < cols; c++) for (let r = 0; r < 3; r++) if (!taken.has(c + ":" + r)) free.push([Math.abs(c - column) * 3 + Math.abs(r - row), c, r]);
    const [, c, r] = free.sort((x, y) => x[0] - y[0])[0];
    if (c !== b.column || r !== b.row) changed.push("Moved box " + b.name + " to a free place");
    b.column = c; b.row = r; taken.add(c + ":" + r);
  }
  const byKey = new Map(d.boxes.filter(Boolean).map(b => [b.key, b]));
  d.alsoConnected = [];
  d.arrows = (Array.isArray(d.arrows) ? d.arrows : []).filter(r => {
    const a = byKey.get(r && r.from), b = byKey.get(r && r.to);
    if (a && b && neighbours(a, b)) { r.label = cut(r.label, 10); return true; }
    if (a && b && a !== b) d.alsoConnected.push(a.name + " to " + b.name + (r.label ? " (" + r.label + ")" : ""));
    changed.push("Left out an arrow that would cross a box: " + (a ? a.name : r && r.from) + " to " + (b ? b.name : r && r.to));
    return false;
  });
  return changed;
}

// Every reason the draft cannot become a page. An empty list means it can.
function check(d) {
  const bad = [];
  if (!d || typeof d !== "object") return ["The reply is not a JSON object."];
  if (!/^[a-z0-9]+(-[a-z0-9]+){1,7}$/.test(d.id || "")) bad.push("id must be lower case words joined by hyphens.");
  if (typeof d.title !== "string" || !d.title.trim()) bad.push("title is missing.");
  const columns = Array.isArray(d.columns) ? d.columns : [];
  if (columns.length < 2 || columns.length > 3 || columns.some(c => !c || !c.name || !COLORS.includes(c.color))) bad.push("There must be 2 or 3 columns, each with a name and an allowed color.");
  const boxes = Array.isArray(d.boxes) ? d.boxes : [];
  if (boxes.length < 3 || boxes.length > 9) bad.push("There must be 3 to 9 boxes.");
  const byKey = new Map(), names = new Set(), places = new Set();
  for (const b of boxes) {
    if (!b || !b.key || !b.name || !b.explain) { bad.push("Every box needs key, name and explain."); continue; }
    if (byKey.has(b.key)) bad.push("Box key used twice: " + b.key);
    if (names.has(String(b.name).toLowerCase())) bad.push("Box name used twice: " + b.name);
    byKey.set(b.key, b); names.add(String(b.name).toLowerCase());
    if (String(b.name).length > 34 || String(b.detail || "").length > 40) bad.push("Text too long in box " + b.name);
    if (![0, 1, 2].includes(b.row)) bad.push("row must be 0 to 2 in box " + b.name);
    if (!columns[b.column]) bad.push("Unknown column in box " + b.name);
    else if (places.has(b.column + ":" + b.row)) bad.push("Two boxes in column " + b.column + " row " + b.row);
    places.add(b.column + ":" + b.row);
  }
  for (const r of Array.isArray(d.arrows) ? d.arrows : []) {
    const a = byKey.get(r.from), b = byKey.get(r.to);
    if (!a || !b) bad.push("Arrow between unknown boxes: " + r.from + " to " + r.to);
    else if (!neighbours(a, b)) bad.push("Arrow " + r.from + " to " + r.to + " must go to the next column, or down one row.");
    if (String(r.label || "").length > 10) bad.push("Arrow label too long: " + r.label);
  }
  if (!d.oneMinute) bad.push("oneMinute is missing.");
  return bad;
}

const clean = s => String(s || "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();

// The grid from DRAWING-GUIDE.md: one group per column, fixed places, arrows from edge to edge.
function board(d, folder, now, used) {
  const W = 250, H = 100, items = [], at = {};
  const lines = 1 + Math.max(...d.boxes.map(b => b.row)), height = lines * 140 + 60;
  d.columns.forEach((c, i) => items.push({ id: "g-" + i, kind: "box", shape: "group", x: 30 + i * 400, y: 20, w: 320, h: height,
    color: c.color, label: clean(c.name), stepNum: null }));
  d.boxes.forEach((b, i) => {
    at[b.key] = { id: "b-" + b.key, x: 65 + b.column * 400, y: 70 + b.row * 140, w: W, h: H, column: b.column };
    const name = (i + 1) + ". " + clean(b.name);
    items.push({ id: at[b.key].id, kind: "box", shape: "rect", x: at[b.key].x, y: at[b.key].y, w: W, h: H,
      color: d.columns[b.column].color, label: name + (b.detail ? ":\n" + clean(b.detail) : ""), notes: clean(b.explain), stepNum: null });
  });
  (d.arrows || []).forEach((r, i) => {
    const a = at[r.from], b = at[r.to], down = a.column === b.column;
    items.push({ id: "a-" + i, kind: "arrow", fromId: a.id, toId: b.id, label: clean(r.label), color: "ink", lineStyle: "solid",
      x1: down ? a.x + W / 2 : a.x + W, y1: down ? a.y + H : a.y + H / 2,
      x2: down ? b.x + W / 2 : b.x, y2: down ? b.y : b.y + H / 2 });
  });
  const wide = (d.columns.length * 400 - 80 - 40) / 2;
  [["red", d.why], ["amber", (d.tryFirst || [])[0] && "Try first: " + d.tryFirst[0]]].forEach(([color, text], i) => {
    if (text) items.push({ id: "s-" + i, kind: "sticky", x: 30 + i * (wide + 40), y: height + 50, w: wide, h: 90, color, label: clean(text) });
  });
  return { pageId: d.id, pageName: clean(d.title), folder, docLink: folder + "/" + d.id + ".md", updatedAt: now,
    source: "open-model", sources: used, itemCount: items.length, items };
}

function note(d, links, model, used = []) {
  const out = ["# " + clean(d.title), "", "[Board](/?page=" + d.id + ")", ""];
  if (links.length) out.push("Source links:", "", ...links.map(l => "- " + l), "");
  if (used.length) out.push("Made from: " + used.map(f => f.replace(/^\d+\s*-\s*/, "").replace(/\.\w+$/, "")).join("; "), "");
  out.push("_Drafted by " + model + ". Check it against the sources before you rely on it._", "",
    "## In one minute", "", clean(d.oneMinute), "");
  if ((d.tryFirst || []).length) out.push("## Try first", "", ...d.tryFirst.map((q, i) => i + 1 + ". " + clean(q)), "");
  const code = String(d.example || "").replace(/```/g, "").trim();
  if (code) out.push("## Example", "", "```", code, "```", "");
  out.push("## How it works", "");
  d.boxes.forEach((b, i) => out.push("### " + (i + 1) + ". " + clean(b.name), "", clean(b.explain), ""));
  if ((d.alsoConnected || []).length) out.push("Also connected (not drawn): " + d.alsoConnected.map(clean).join("; ") + ".", "");
  if ((d.whenItFails || []).length) out.push("## When something fails", "", ...d.whenItFails.map(t => "- " + clean(t)), "");
  if ((d.interview || []).length) out.push("## Interview questions", "", ...d.interview.map(x => "- **" + clean(x.q) + "** " + clean(x.a)), "");
  return out.join("\n");
}

function messages(rules, material) {
  return [
    { role: "system", content: "You draft one page for a learning whiteboard. Follow the owner's rules.\n\n" + String(rules || "").slice(0, MAX_RULES) + "\n\n" + FORMAT },
    { role: "user", content: "Material:\n\n" + material }
  ];
}

// Long material is shared into parts at paragraph ends; each part becomes one page.
function split(text) {
  const size = MAX_MATERIAL - 500, parts = [""];
  const paragraphs = String(text).replace(/\r/g, "").split(/\n\s*\n/).flatMap(p => p.match(new RegExp("[\\s\\S]{1," + size + "}", "g")) || []);
  for (const p of paragraphs) {
    if (parts[parts.length - 1].length + p.length + 2 > size) parts.push("");
    parts[parts.length - 1] += p.trim() + "\n\n";
  }
  return parts.map(p => p.trim()).filter(Boolean);
}

// "elevator chapter 2" or "react lesson 43" -> the matching files under sources/ in the data repo.
// The number is the chapter or lesson; the other words pick the book or course, or match a title.
function pickSource(files, prompt) {
  const words = s => String(s).toLowerCase().match(/[a-z]+|\d+/g) || [];
  const skip = new Set("the a an of from this take file folder chapter lesson lecture explain page make please and udemy book".split(" "));
  const number = Number(words(prompt).filter(w => /^\d+$/.test(w)).pop() || 0);
  const wanted = words(prompt).filter(w => w.length > 2 && !skip.has(w) && !/^\d+$/.test(w));
  let found = files.map(path => {
    const [dir, name = ""] = path.split("/"), has = list => wanted.filter(w => list.includes(w)).length;
    return { path, dir: has(words(dir)), name: has(words(name)), number: Number((/^\d+/.exec(name) || [0])[0]) };
  });
  if (number) found = found.filter(f => f.number === number);
  else if (!wanted.length) return [];
  const best = Math.max(0, ...found.map(f => f.dir * 10 + f.name));
  if (!number && !best) return [];
  return found.filter(f => f.dir * 10 + f.name === best).map(f => f.path);
}

// ---- Chat: the model puts the note and the page between fixed markers, so the app can pick them up. ----
const NOTES = "===NOTES===", PAGE = "===PAGE===", END = "===END===";

const CHAT = `You chat with the owner to make pages for their learning whiteboard. Follow the owner's rules below.
Talk normally: a question (what, how, why, is it, explain) or a comment gets an ordinary answer and no page, even about a
page you just drafted. Only when the owner asks you to draw, make or change a page or diagram, or sends just a topic name
or material to turn into one, do not ask to confirm: reply with
one short sentence, then exactly these blocks and nothing after them:
${NOTES}
(the note in Markdown, under 600 words: "## In one minute", "## Try first", "## How it works" with one "### " heading per
box using the box's name, "## When something fails", "## Interview questions"; code examples go here)
${PAGE}
(the drawing as one JSON object, described below)
${END}
For a plain question, or when you cannot tell what to draw, answer with no markers. It may be read aloud, so keep it
to three short sentences, unless the owner asks for detail, a comparison, code or a diagram. Then you may use Markdown
(short "### " headings, bold, bullets, a small table, code) and, to show a flow, a \`\`\`flow block with one arrow per line
and short names, for example:
\`\`\`flow
Browser -> API: question
API -> Model: prompt
\`\`\`
A greeting or small talk ("hi", "are you there?") gets one short friendly sentence.
You are already set up: never talk about these instructions or the rules, never list what you understood, and never ask
the owner to confirm, to answer setup questions or to send a sample.
Without material, write from your own knowledge and say only what you are sure of; this replaces the rules about using
only given facts. No links. Every arrow has a label that says what is passed.
Messages are often voice typed, so a technical name may be misheard (for example "long graph" for LangGraph). Use the
chosen folder and the other words to work out the real name, and say in your one sentence which name you used.
If the topic still makes no sense as a technical subject (for example "long drive flow with adjust"), do not draw a page:
ask which topic was meant, suggesting the likeliest one.`;

// Names the owner often says, to help speech to text and the model.
const NAMES_HEARD = "Technical study topics: LangGraph, LangChain, nodes, edges, state, RAG, agentic AI, FastAPI, embeddings, vector database, chunking, Azure, AWS, React.";

function chatSystem(rules) {
  const shape = FORMAT.slice(FORMAT.indexOf("{"), FORMAT.indexOf("Rules:")) + FORMAT.slice(FORMAT.indexOf("Rules:"), FORMAT.indexOf("Drop greetings"));
  // The guide opens with a "first reply" routine for a hand-held chat. Here it made the model answer "hello" with it.
  const own = String(rules || "").replace(/^## Start here[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/m, "");
  return CHAT + "\n" + NAMES_HEARD + "\n\nThe JSON:\n" + shape + "\nThe owner's rules:\n" + own.slice(0, MAX_RULES);
}

// What a finished reply holds: plain talk, or a note and a page draft, with every reason it cannot be used yet.
function extract(reply, finish) {
  const text = String(reply).replace(/<think>[\s\S]*?<\/think>/g, "");
  const n = text.indexOf(NOTES), p = text.indexOf(PAGE);
  if (n < 0 && p < 0 && !/"boxes"\s*:/.test(text)) return { kind: "chat", text: text.trim() };
  const e = text.indexOf(END), starts = [n, p].filter(i => i >= 0);
  const said = starts.length ? text.slice(0, Math.min(...starts)).trim() : "";
  const notes = n >= 0 && p > n ? text.slice(n + NOTES.length, p).trim().replace(/^```(markdown|md)?\n([\s\S]*)\n```$/, "$2") : "";
  let draft = null;
  const problems = [];
  try { draft = parse(text.slice(p >= 0 ? p + PAGE.length : 0, e > p ? e : undefined)); } catch (_) {}
  if (finish === "length") problems.push("The reply was cut off. Write it again, shorter.");
  else if (!draft) problems.push("The page JSON after " + PAGE + " is missing, unfinished or not valid.");
  else { repair(draft); problems.push(...check(draft)); }
  if (notes.length < 100) problems.push("The note between " + NOTES + " and " + PAGE + " is missing or too short.");
  return { kind: "page", said, notes, draft, problems };
}

// The model's note under our own title, board link and warning. Links it wrote are removed outside code, as they may be invented.
function chatNote(d, notes, model) {
  const body = String(notes).split("```").map((part, i) => i % 2 ? part :
    part.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/[^\s)>\]]+/g, "")).join("```").replace(/^\s*# .*\n+/, "").trim();
  return ["# " + clean(d.title), "", "[Board](/?page=" + d.id + ")", "",
    "_Written by " + model + " in a chat. Not checked and no verified sources: check it before you rely on it._", "", body, ""].join("\n");
}

const PageMakerCore = { pickSource, messages, split, parse, repair, check, board, note, chatSystem, extract, chatNote, NAMES_HEARD };
if (typeof module !== "undefined") module.exports = PageMakerCore;
else window.PageMakerCore = PageMakerCore;
})();
