/*
 * page-update-core.js
 * One job: change a page that already exists. It describes the saved board and note to the model, reads back only the
 * CHANGES, and applies them to the same board and note. No screen or network code, so Node can test it.
 * Why changes and not a whole new drawing: everything the model does not mention stays exactly as it is, including
 * box places moved by hand, the owner's own drawings, and note sections the model was never shown.
 */
(function () {
  "use strict";

  const NOTES = "===NOTES===", PAGE = "===PAGE===", END = "===END===";
  const MAX_BOXES = 3500, MAX_NOTE = 4500, SEEN_NOTES = 120; // characters, to fit the free tier's minute limit
  const GAP = 40, SIZE = { w: 250, h: 100 };

  const PROMPT = `You change one page that already exists on the owner's learning whiteboard. You are given its boxes, arrows and note.
Talk normally: a question or a comment gets a short ordinary answer with no markers. Only when the owner asks to add,
change, correct, expand, remove or redo something, reply with one short sentence saying what you changed, then exactly:
${NOTES}
(ONLY the note sections that change or are new, each starting with its "## " or "### " heading line, with the section's
whole new text. To add a "### " section, write its "## " parent heading line above it with nothing under it. Leave this
block empty if the note does not change.)
${PAGE}
{"changes":[
 {"op":"edit","box":"b2","text":"new box label","explain":"2 to 4 sentences"},
 {"op":"add","ref":"n1","text":"label of a new box","explain":"2 to 4 sentences","after":"b2"},
 {"op":"connect","from":"b2","to":"n1","label":"at most 10 characters"},
 {"op":"disconnect","from":"b1","to":"b2"},
 {"op":"remove","box":"b3"},
 {"op":"drop_section","heading":"### Heading to delete"}]}
${END}
Rules: change only what was asked; never repeat unchanged boxes or sections. A box label is short, like the other boxes
("Name:" then a new line and a few words, if they look like that). Give every new box an arrow. Use only refs from the
list, or the ref of a box you add in the same reply. "changes" may be []. No links. Write only what you are sure of.`;

  const short = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
  const isArrow = it => it.kind === "arrow";
  const isGroup = it => it.shape === "group";
  const hasWords = it => !isArrow(it) && it.kind !== "stroke" && typeof it.label === "string" && !!it.label.trim();
  const nameOf = it => short(String(it.label || "").split("\n")[0].replace(/:\s*$/, ""), 40);

  /**
   * The rectangle an item covers, whatever its kind.
   * @param {object} it a board item
   * @returns {{x:number,y:number,w:number,h:number}|null}
   */
  function rect(it) {
    if (Array.isArray(it.points) && it.points.length) {
      const xs = it.points.map(p => Array.isArray(p) ? p[0] : p.x), ys = it.points.map(p => Array.isArray(p) ? p[1] : p.y);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
    if (Number.isFinite(it.x1)) return { x: Math.min(it.x1, it.x2), y: Math.min(it.y1, it.y2), w: Math.abs(it.x2 - it.x1), h: Math.abs(it.y2 - it.y1) };
    if (!Number.isFinite(it.x)) return null;
    const text = it.kind === "text";
    return { x: it.x, y: it.y, w: it.w || (text ? 12 + 8 * String(it.label || "").length : SIZE.w), h: it.h || (text ? 24 : SIZE.h) };
  }
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  /**
   * The board in a few lines for the model. Every box gets a short ref; refs maps it back to the item.
   * @param {object} board saved page
   * @returns {{text:string, refs:Object<string,string>, cut:string[]}} cut: ids whose notes were not shown in full
   */
  function describe(board) {
    const items = (board.items || []).filter(Boolean);
    const named = items.filter(hasWords).sort((a, b) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0));
    const refs = {}, byId = {}, cut = [];
    named.forEach((it, i) => { refs["b" + (i + 1)] = it.id; byId[it.id] = "b" + (i + 1); });
    const lines = withNotes => named.map(it => byId[it.id] + (isGroup(it) ? " (area)" : "") + ": \"" + short(it.label.replace(/\n/g, " / "), 90) + "\"" +
      (withNotes && it.notes ? " : " + short(it.notes, SEEN_NOTES) : ""));
    let out = lines(true), shown = true;
    if (out.join("\n").length > MAX_BOXES) { out = lines(false); shown = false; }
    for (const it of named) if (it.notes && (!shown || String(it.notes).length > SEEN_NOTES)) cut.push(it.id);
    const arrows = items.filter(it => isArrow(it) && byId[it.fromId] && byId[it.toId])
      .map(it => byId[it.fromId] + ">" + byId[it.toId] + (it.label ? " \"" + short(it.label, 20) + "\"" : ""));
    return { text: "Boxes:\n" + out.join("\n").slice(0, MAX_BOXES + 1500) + "\nArrows: " + (arrows.join("; ").slice(0, 900) || "none"), refs, cut };
  }

  // ---------- The note, section by section ----------
  const key = head => String(head).replace(/^#+\s*/, "").replace(/^\d+[.)]\s*/, "").toLowerCase().trim();

  /**
   * Splits Markdown at its "##" and "###" headings; headings inside code blocks are left alone.
   * @param {string} md
   * @returns {Array<{head:string, level:number, body:string}>} the first part, before any heading, has level 0
   */
  function sections(md) {
    const out = [{ head: "", level: 0, lines: [] }];
    let code = false;
    for (const line of String(md || "").replace(/\r/g, "").split("\n")) {
      if (/^\s*```/.test(line)) code = !code;
      const h = !code && /^(##+)\s+\S/.exec(line);
      if (h) out.push({ head: line.trim(), level: h[1].length, lines: [] });
      else out[out.length - 1].lines.push(line);
    }
    return out.map(s => ({ head: s.head, level: s.level, body: s.lines.join("\n").trim() }));
  }
  const join = parts => parts.map(s => [s.head, s.body].filter(Boolean).join("\n\n")).filter(Boolean).join("\n\n") + "\n";

  /**
   * The part of a long note the model sees: every heading, and the text of the sections nearest the request.
   * @param {string} md
   * @param {string} wish what the owner asked
   * @returns {{text:string, unseen:string[]}} unseen: headings whose text was left out
   */
  function outline(md, wish) {
    const parts = sections(md);
    if (String(md || "").length <= MAX_NOTE) return { text: join(parts), unseen: [] };
    const words = String(wish).toLowerCase().match(/[a-z]{4,}/g) || [];
    const score = s => words.reduce((n, w) => n + (s.head.toLowerCase().includes(w) ? 10 : 0) + (s.body.toLowerCase().includes(w) ? 1 : 0), 0);
    let room = MAX_NOTE - parts.reduce((n, s) => n + s.head.length + 30, 0);
    const show = new Set();
    for (const s of parts.filter(p => p.head).sort((a, b) => score(b) - score(a))) if (s.body.length <= room) { show.add(s); room -= s.body.length; }
    const seen = parts.filter(s => s.head).map(s => show.has(s) ? s : { ...s, body: s.body ? "(text not shown; it is kept)" : "" });
    return { text: join(seen), unseen: parts.filter(s => s.head && s.body && !show.has(s)).map(s => key(s.head)) };
  }

  /**
   * Puts the model's changed sections into the note. Everything else stays word for word.
   * @param {string} md the note as saved
   * @param {{text:string, drops:string[], unseen:string[]}} patch
   * @returns {{md:string, changed:string[], added:string[], removed:string[]}}
   */
  function mergeNote(md, patch) {
    const parts = sections(md), changed = [], added = [], removed = [], unseen = new Set(patch.unseen || []);
    const find = head => parts.findIndex(s => s.head && key(s.head) === key(head));
    let parent = -1; // where the model's last "##" line sits in the note
    for (const s of sections(patch.text || "").filter(p => p.head)) {
      const at = find(s.head);
      if (s.level === 2) parent = at;
      if (!s.body) { if (at < 0) { parts.push(s); parent = parts.length - 1; } continue; } // a heading alone only says where
      if (/^\(text not shown/.test(s.body)) continue;
      if (at >= 0) {
        // a section the model never saw is added to, not written over
        const body = unseen.has(key(s.head)) ? parts[at].body + "\n\n" + s.body : s.body;
        if (body !== parts[at].body) { parts[at] = { ...parts[at], body }; changed.push(s.head.replace(/^#+\s*/, "")); }
        continue;
      }
      let to = parts.length;
      if (s.level > 2 && parent >= 0) for (to = parent + 1; to < parts.length && parts[to].level > 2; to++);
      parts.splice(to, 0, s);
      added.push(s.head.replace(/^#+\s*/, ""));
    }
    for (const head of patch.drops || []) {
      const at = find(head);
      if (at >= 0) removed.push(parts.splice(at, 1)[0].head.replace(/^#+\s*/, ""));
    }
    return { md: changed.length || added.length || removed.length ? join(parts) : String(md || ""), changed, added, removed };
  }

  // ---------- The drawing ----------
  /**
   * Where an arrow between two rectangles starts and ends: from edge to edge.
   * @returns {{x1:number,y1:number,x2:number,y2:number}}
   */
  function ends(a, b) {
    if (b.x >= a.x + a.w) return { x1: a.x + a.w, y1: a.y + a.h / 2, x2: b.x, y2: b.y + b.h / 2 };
    if (a.x >= b.x + b.w) return { x1: a.x, y1: a.y + a.h / 2, x2: b.x + b.w, y2: b.y + b.h / 2 };
    const down = b.y >= a.y;
    return { x1: a.x + a.w / 2, y1: down ? a.y + a.h : a.y, x2: b.x + b.w / 2, y2: down ? b.y : b.y + b.h };
  }

  /**
   * A free place for a new box: under the box it follows, else further down.
   * @param {object[]} items the board
   * @param {object} anchor item it follows
   * @param {?object} area the group around the anchor; things below that group are moved out of the way afterwards
   * @returns {{x:number,y:number,w:number,h:number}}
   */
  function place(items, anchor, area) {
    const a = rect(anchor), wide = anchor.kind === "box" && !isGroup(anchor);
    const spot = { x: a.x, y: a.y + a.h + GAP, w: wide ? a.w : SIZE.w, h: wide ? a.h : SIZE.h };
    const floor = area ? area.y + area.h : Infinity;
    const busy = () => items.some(it => {
      if (isArrow(it) || isGroup(it)) return false;
      const r = rect(it);
      return !!r && r.y < floor && overlap(spot, r);
    });
    while (busy()) spot.y += spot.h + GAP;
    return spot;
  }

  /**
   * Applies the changes to a copy of the board.
   * @param {object} board saved page
   * @param {object[]} ops resolved changes (item ids, see resolve)
   * @returns {{board:object, added:string[], changed:string[], removed:string[], arrows:number}}
   */
  function apply(board, ops) {
    let items = (board.items || []).filter(Boolean).map(it => ({ ...it }));
    const done = { added: [], changed: [], removed: [], arrows: 0 };
    const get = id => items.find(it => it.id === id);
    const link = (a, b) => items.find(it => isArrow(it) && it.fromId === a && it.toId === b);
    for (const o of ops) {
      if (o.op === "edit") {
        const it = get(o.id);
        if (!it) continue;
        if (o.text) it.label = o.text;
        if (o.explain) it.notes = o.keep && it.notes ? it.notes + "\n\n" + o.explain : o.explain;
        done.changed.push(nameOf(it));
      } else if (o.op === "add") {
        if (get(o.id)) continue;
        const anchor = get(o.after) || items.filter(it => hasWords(it) && !isGroup(it)).pop();
        const inside = anchor && items.find(g => isGroup(g) && g !== anchor && overlap(rect(g), rect(anchor)));
        const spot = anchor ? place(items, anchor, inside) : { x: 65, y: 70, ...SIZE };
        if (inside && spot.y + spot.h + 20 > inside.y + inside.h) {
          const floor = inside.y + inside.h, by = spot.y + spot.h + 20 - floor;
          inside.h += by;
          move(items, floor, by);
        }
        const it = { id: o.id, kind: "box", shape: "rect", ...spot, color: (anchor && anchor.color) || "blue", label: o.text, notes: o.explain || "", stepNum: null };
        items.push(it);
        done.added.push(nameOf(it));
      } else if (o.op === "remove") {
        const it = get(o.id);
        if (!it) continue;
        done.removed.push(nameOf(it));
        items = items.filter(x => x !== it && !(isArrow(x) && (x.fromId === o.id || x.toId === o.id)));
      } else if (o.op === "connect") {
        const a = get(o.from), b = get(o.to);
        if (!a || !b) continue;
        const old = link(o.from, o.to);
        if (old) old.label = o.label;
        else items.push({ id: o.id, kind: "arrow", fromId: o.from, toId: o.to, label: o.label, color: "ink", lineStyle: "solid", ...ends(rect(a), rect(b)) });
        done.arrows++;
      } else if (o.op === "disconnect") {
        const old = link(o.from, o.to);
        if (old) { items = items.filter(x => x !== old); done.arrows++; }
      }
    }
    return { board: { ...board, items, itemCount: items.length }, ...done };
  }

  /**
   * Moves everything below a grown area further down, and redraws the arrows that were joined to it.
   * @param {object[]} items the board, changed in place
   * @param {number} from everything starting at or below this height moves
   * @param {number} by pixels
   */
  function move(items, from, by) {
    const moved = new Set();
    for (const it of items) {
      const r = rect(it);
      if (!r || r.y < from || (isArrow(it) && (it.fromId || it.toId))) continue;
      if (Array.isArray(it.points)) it.points = it.points.map(p => Array.isArray(p) ? [p[0], p[1] + by, ...p.slice(2)] : { ...p, y: p.y + by });
      else if (Number.isFinite(it.y1)) { it.y1 += by; it.y2 += by; }
      else it.y += by;
      moved.add(it.id);
    }
    for (const it of items) {
      if (!isArrow(it) || !(moved.has(it.fromId) || moved.has(it.toId))) continue;
      const a = items.find(x => x.id === it.fromId), b = items.find(x => x.id === it.toId);
      if (a && b) Object.assign(it, ends(rect(a), rect(b)));
    }
  }

  // ---------- The model's reply ----------
  /**
   * Turns the model's refs into item ids.
   * @param {object[]} changes as the model wrote them
   * @param {{refs:Object<string,string>, cut:string[]}} seen from describe
   * @param {string} stamp makes the ids of new items unique
   * @returns {{ops:object[], drops:string[], problems:string[]}}
   */
  function resolve(changes, seen, stamp) {
    const ids = { ...seen.refs }, ops = [], drops = [], problems = [];
    const label = t => String(t || "").trim().slice(0, 200);
    (Array.isArray(changes) ? changes : []).forEach((c, i) => {
      if (!c) return;
      const need = ref => { if (!ids[ref]) problems.push("Unknown box ref: " + ref); return ids[ref]; };
      if (c.op === "edit") ops.push({ op: "edit", id: need(c.box), text: label(c.text), explain: String(c.explain || "").trim(), keep: seen.cut.includes(ids[c.box]) });
      else if (c.op === "add") {
        if (!label(c.text)) return problems.push("A new box needs text.");
        const id = "u-" + stamp + "-" + i;
        ops.push({ op: "add", id, text: label(c.text), explain: String(c.explain || "").trim(), after: ids[c.after] });
        ids[c.ref || "n" + i] = id;
      } else if (c.op === "remove") ops.push({ op: "remove", id: need(c.box) });
      else if (c.op === "connect") ops.push({ op: "connect", id: "u-" + stamp + "-" + i, from: need(c.from), to: need(c.to), label: String(c.label || "").slice(0, 20) });
      else if (c.op === "disconnect") ops.push({ op: "disconnect", from: need(c.from), to: need(c.to) });
      else if (c.op === "drop_section" && c.heading) drops.push(String(c.heading));
      else problems.push("Unknown change: " + c.op);
    });
    return { ops, drops, problems };
  }

  /**
   * What a finished reply holds: plain talk, or changes to the page.
   * @param {string} reply
   * @param {string} finish the model's finish reason
   * @returns {{kind:"chat", text:string}|{kind:"changes", said:string, notes:string, changes:object[], problems:string[]}}
   */
  function extract(reply, finish) {
    const text = String(reply).replace(/<think>[\s\S]*?<\/think>/g, "");
    const n = text.indexOf(NOTES), p = text.indexOf(PAGE), e = text.indexOf(END);
    if (n < 0 && p < 0 && !/"changes"\s*:/.test(text)) return { kind: "chat", text: text.trim() };
    const starts = [n, p].filter(i => i >= 0), problems = [];
    const said = starts.length ? text.slice(0, Math.min(...starts)).trim() : "";
    let notes = n >= 0 ? text.slice(n + NOTES.length, p > n ? p : e > n ? e : undefined).trim().replace(/^```(markdown|md)?\n([\s\S]*)\n```$/, "$2") : "";
    // links the model wrote are removed outside code, as they may be invented
    notes = notes.split("```").map((part, i) => i % 2 ? part : part.replace(/\[([^\]]*)\]\(https?:[^)]*\)/g, "$1").replace(/https?:\/\/[^\s)>\]]+/g, "")).join("```");
    let changes = [];
    const json = text.slice(p >= 0 ? p + PAGE.length : 0, e > p ? e : undefined);
    try { changes = JSON.parse(json.slice(json.indexOf("{"), json.lastIndexOf("}") + 1)).changes || []; }
    catch (_) { problems.push("The JSON after " + PAGE + " is missing or not valid."); }
    if (finish === "length") problems.push("The reply was cut off. Change less at a time, or write shorter.");
    if (!problems.length && !changes.length && !notes) problems.push("Nothing is changed. Send the changes, or answer without markers.");
    return { kind: "changes", said, notes, changes, problems };
  }

  /** @returns {string} the whole instruction for the model, with the owner's own page rules */
  const system = rules => PROMPT + "\n\nThe owner's rules:\n" + String(rules || "").replace(/^## Start here[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/m, "").slice(0, 2000);

  /**
   * Applies every waiting change, in order, to the board and note.
   * @param {object} board saved page
   * @param {string} md saved note
   * @param {Array<{ops:object[], notes:string, drops:string[], unseen:string[]}>} patches
   * @returns {{board:object, md:string, added:string[], changed:string[], removed:string[], arrows:number, sections:string[]}}
   */
  function applyAll(board, md, patches) {
    const all = { board, md, added: [], changed: [], removed: [], arrows: 0, sections: [] };
    for (const p of patches) {
      const drawn = apply(all.board, p.ops || []);
      const noted = mergeNote(all.md, { text: p.notes, drops: p.drops, unseen: p.unseen });
      all.board = drawn.board;
      all.md = noted.md;
      for (const k of ["added", "changed", "removed"]) all[k].push(...drawn[k]);
      all.arrows += drawn.arrows;
      all.sections.push(...noted.changed, ...noted.added, ...noted.removed.map(h => h + " (removed)"));
    }
    return all;
  }

  /**
   * What an update will do, in words, shown before the owner taps "Update page".
   * @param {object} done from applyAll
   * @returns {string}
   */
  function summary(done) {
    const list = (title, names) => names.length ? [title + ": " + [...new Set(names)].join(", ")] : [];
    const lines = [...list("Adds", done.added), ...list("Changes", done.changed), ...list("Removes", done.removed),
      ...(done.arrows ? ["Arrows changed: " + done.arrows] : []), ...list("Note", done.sections)];
    return lines.length ? lines.join("\n") : "Nothing would change.";
  }


  /**
   * Returns the clean spoken/chat text streamed so far, stopping before ===NOTES=== / ===PAGE=== / raw JSON
   * and hiding partial marker prefixes so raw markers never flash in the chat bubble.
   * @param {string} buffer streamed reply so far
   * @returns {{text:string, done:boolean}}
   */
  function extractSpokenSoFar(buffer) {
    let text = String(buffer || "").replace(/<think>[\s\S]*?<\/think>/g, "");
    const openThink = text.indexOf("<think>");
    if (openThink >= 0) text = text.slice(0, openThink);
    const markers = [NOTES, PAGE, END];
    let cut = -1;
    for (const m of markers) {
      const idx = text.indexOf(m);
      if (idx >= 0 && (cut < 0 || idx < cut)) cut = idx;
    }
    const rawJson = text.search(/\{\s*"changes"\s*:/);
    if (rawJson >= 0 && (cut < 0 || rawJson < cut)) cut = rawJson;
    if (cut >= 0) return { text: text.slice(0, cut).trim(), done: true };
    // Trim any incomplete trailing marker prefix like "===", "===NO", "===PA", or "{\"ch"
    const tail = text.match(/(?:={1,3}(?:N(?:O(?:T(?:E(?:S(?:={0,3})?)?)?)?)?|P(?:A(?:G(?:E(?:={0,3})?)?)?)?|E(?:N(?:D(?:={0,3})?)?)?)?|\{\s*"c(?:h(?:a(?:n(?:g(?:e(?:s(?:"(?:\s*:)?)?)?)?)?)?)?)?)\s*$/);
    if (tail) text = text.slice(0, tail.index);
    return { text: text.trim(), done: false };
  }

  /**
   * Incrementally scans a streaming reply buffer for every completed JSON change object inside "changes": [ ... ].
   * Safe to call on every SSE token chunk; handles arbitrary chunk boundaries, strings, escapes, and nested braces.
   * @param {string} buffer streamed reply so far
   * @returns {{changes:object[], hasChangesBlock:boolean, finished:boolean}}
   */
  function extractCompletedChanges(buffer) {
    const text = String(buffer || "").replace(/<think>[\s\S]*?<\/think>/g, "");
    const p = text.indexOf(PAGE);
    const searchFrom = p >= 0 ? p + PAGE.length : 0;
    const slice = text.slice(searchFrom);
    const m = /"changes"\s*:\s*\[/.exec(slice);
    if (!m) return { changes: [], hasChangesBlock: p >= 0, finished: false };
    const start = m.index + m[0].length;
    const changes = [];
    let inString = false, escaped = false, depth = 0, objStart = -1, finished = false;
    for (let i = start; i < slice.length; i++) {
      const ch = slice[i];
      if (inString) {
        if (escaped) { escaped = false; continue; }
        if (ch === "\\") { escaped = true; continue; }
        if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === "{") {
        if (depth === 0) objStart = i;
        depth++;
      } else if (ch === "}") {
        if (depth > 0) {
          depth--;
          if (depth === 0 && objStart >= 0) {
            try {
              const obj = JSON.parse(slice.slice(objStart, i + 1));
              if (obj && typeof obj === "object" && typeof obj.op === "string") changes.push(obj);
            } catch (_) {}
            objStart = -1;
          }
        }
      } else if (ch === "]" && depth === 0) {
        finished = true;
        break;
      }
    }
    return { changes, hasChangesBlock: true, finished };
  }

  const PageUpdateCore = { describe, outline, sections, mergeNote, apply, applyAll, resolve, extract, extractSpokenSoFar, extractCompletedChanges, system, summary };
  if (typeof module !== "undefined") module.exports = PageUpdateCore;
  else window.PageUpdateCore = PageUpdateCore;
})();
