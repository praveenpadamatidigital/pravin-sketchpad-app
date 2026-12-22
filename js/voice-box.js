/*
 * voice-box.js
 * One job: understand which box a spoken sentence is about, and what to write in it. Examples:
 *   "In outcome 1 write farmer registration completed"
 *   "Write call the bank in the first box"
 *   "Add interview practice to wins today"
 * It reads the shapes and returns answers. The app changes the board. No AI tokens are used.
 */
(function () {
  "use strict";

  const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: -1 };
  const FILLER = new Set(["the", "my", "a", "box", "boxe", "in", "of", "for", "under", "section", "column", "number"]);

  // "Tomorrow's #1 Priorities" -> ["tomorrow", "1", "prioritie"]. Label and spoken name get the same treatment, so they match.
  function wordsOf(text) {
    return String(text || "").toLowerCase().replace(/['\u2019]s\b/g, "").split(/[^a-z0-9]+/).filter(Boolean)
      .map(w => (NUMBERS[w] ? String(NUMBERS[w]) : w.length > 3 ? w.replace(/s$/, "") : w));
  }

  const isGroup = it => it.kind === "box" && it.shape === "group";
  const canHoldText = it => (it.kind === "box" && !isGroup(it)) || it.kind === "sticky";
  function isInside(it, group) {
    const x = it.x + it.w / 2, y = it.y + it.h / 2;
    return x > group.x && x < group.x + group.w && y > group.y && y < group.y + group.h;
  }

  // ---------- Box numbers ----------
  // Every box has a number, worked out from where it is, so nothing is saved: 1, 2, 3 for the sections and 2.1, 2.2 for the
  // boxes inside section 2 (2.1.1 one level deeper). Sections come first from the left, then the boxes outside them.
  // Arrows and free text have numbers too. At each level they come after the boxes, so a new arrow never renumbers a box.
  // Freehand pen strokes have none: one handwritten word is many strokes.
  const isBoxLike = it => it.kind === "box" || it.kind === "sticky";
  const isNumbered = it => (isBoxLike(it) ? it.w > 0 && it.h > 0 : it.kind === "arrow" || (it.kind === "text" && !!it.label));
  // Where an object is. An arrow counts as the point in its middle.
  function placeOf(it) {
    if (isBoxLike(it)) return it;
    return it.kind === "arrow" ? { x: (it.x1 + it.x2) / 2, y: (it.y1 + it.y2) / 2, w: 0, h: 0 } : { x: it.x, y: it.y, w: 0, h: 0 };
  }
  const area = it => placeOf(it).w * placeOf(it).h;
  function holds(outer, inner) {
    const place = placeOf(inner);
    return outer !== inner && outer.kind === "box" && area(outer) > area(inner) * 1.3 && isInside(place, outer) &&
      (isGroup(outer) || (place.x >= outer.x && place.y >= outer.y && place.x + place.w <= outer.x + outer.w && place.y + place.h <= outer.y + outer.h));
  }
  // Row by row, each row from the left. Boxes whose tops differ by less than half a box count as one row.
  function byRows(list) {
    const rows = [], y = it => placeOf(it).y, h = it => Math.max(20, placeOf(it).h);
    list.slice().sort((a, b) => y(a) - y(b)).forEach(it => {
      const row = rows[rows.length - 1];
      if (row && y(it) - y(row[0]) < Math.min(h(it), h(row[0])) / 2) row.push(it);
      else rows.push([it]);
    });
    return rows.flatMap(row => row.sort((a, b) => placeOf(a).x - placeOf(b).x));
  }
  const boxesFirst = list => byRows(list.filter(isBoxLike)).concat(byRows(list.filter(it => !isBoxLike(it))));
  // Returns [{ item, number, x, y }] in reading order: number is for example "2.3", x and y say where to draw it.
  function numbering(items) {
    const all = items.filter(isNumbered);
    const parentOf = new Map(all.map(it => [it, all.filter(o => holds(o, it)).sort((a, b) => area(a) - area(b))[0] || null]));
    const childrenOf = parent => all.filter(it => parentOf.get(it) === parent);
    const result = [];
    function number(list, prefix) {
      list.forEach((item, i) => {
        const own = prefix + (i + 1);
        result.push({ item, number: own, x: placeOf(item).x, y: placeOf(item).y });
        number(boxesFirst(childrenOf(item)), own + ".");
      });
    }
    const top = childrenOf(null);
    const sections = top.filter(it => isGroup(it) || childrenOf(it).some(isBoxLike)).sort((a, b) => a.x - b.x || a.y - b.y);
    number(sections.concat(boxesFirst(top.filter(it => !sections.includes(it)))), "");
    return result;
  }
  // Speech writes a number in many ways: "box 2.3", "2 3", "2-3" and "two point three" all give "2.3".
  // null when the words are not just a number.
  function spokenNumber(name) {
    const words = String(name || "").toLowerCase().replace(/\b(?:the|box|number|section|arrow|line|note|text|item|object)\b/g, " ").replace(/[-,]/g, " ").replace(/\b(?:point|dot)\b|\./g, " . ").trim().split(/\s+/);
    const parts = words.filter(w => w !== ".").map(w => (/^\d{1,3}$/.test(w) ? w : words.includes(".") && w === "to" ? "2" : words.includes(".") && w === "for" ? "4" : NUMBERS[w] ? String(NUMBERS[w]) : ""));
    return parts.length && parts.length <= 4 && parts.every(Boolean) ? parts.map(Number).join(".") : null;
  }

  // The boxes that can hold text, in the order of their numbers.
  function readingOrder(items) {
    return numbering(items).map(n => n.item).filter(canHoldText);
  }

  // Returns the box a spoken name or number means, or null when none or several fit. A number can also mean a section.
  function find(name, items, selectedId) {
    if (/^\s*(?:this|that|the selected|the current)(?: box| one)?\s*$|^\s*(?:it|here)\s*$/i.test(name)) return items.find(i => i.id === selectedId && canHoldText(i)) || null;
    const number = spokenNumber(name);
    if (number) {
      const withNumber = n => (numbering(items).find(x => x.number === n) || {}).item;
      // "2.3" is sometimes written "23": read it digit by digit when no object is number 23.
      const found = withNumber(number) || (/^\d\d+$/.test(number) && withNumber(number.split("").join(".")));
      return found || null;
    }
    const ordered = readingOrder(items);
    let position = 0;
    let words = wordsOf(name).filter(w => {
      const n = ORDINALS[w] || (/^\d+(?:st|nd|rd|th)$/.test(w) ? parseInt(w, 10) : 0);
      if (n && !position) { position = n; return false; }
      return !FILLER.has(w);
    });
    const at = (list, n) => (n < 0 ? list[list.length - 1] : list[n - 1]) || null;

    if (!position && words.length) { // by its own text
      const matches = ordered.filter(b => { const label = wordsOf(b.label); return words.every(w => label.includes(w)); });
      const startsWith = matches.filter(b => wordsOf(b.label).slice(0, words.length).join(" ") === words.join(" "));
      if (startsWith.length === 1) return startsWith[0];
      if (matches.length === 1) return matches[0];
      if (matches.length) return null;
      const last = words[words.length - 1]; // "outcome 1" when the box no longer says so: first box of the outcomes section
      if (/^\d$/.test(last)) { position = Number(last); words = words.slice(0, -1); }
    }
    if (!position) return null;
    if (!words.length) return at(ordered, position);
    const groups = items.filter(g => isGroup(g) && words.every(w => wordsOf(g.label).includes(w)));
    return groups.length === 1 ? at(ordered.filter(b => isInside(b, groups[0])), position) : null;
  }

  // Speech recognition often hears "write" as "right", and adds commas or question marks at a pause.
  const WRITE = "write|type|right|rite", SOUNDS_LIKE_WRITE = /^ri(?:ght|te)$/i, GAP = "[\\s,:;.?!]+";
  const DIGIT = "(?:\\d+|" + Object.keys(NUMBERS).join("|") + ")";
  const SPOKEN_NUMBER = "(?:(?:the|box|number)\\s+)*" + DIGIT + "(?:\\s*(?:\\.|point|dot)\\s*" + DIGIT + ")*";

  // Returns { box, text } for a sentence that fills a box, { missing: name } when the box was not found, or null for any other sentence.
  function parse(spoken, items, selectedId) {
    const found = parseFill(spoken, items, selectedId);
    return found && found.box && !canHoldText(found.box) ? { missing: (found.box.label || found.box.kind).split("\n")[0].slice(0, 30), noText: true } : found;
  }
  function parseFill(spoken, items, selectedId) {
    const phrase = String(spoken || "").trim().replace(/^please\s+/i, "").replace(/[.!?]+$/, "");
    if (/^(?:add|create|new|quick)\s+(?:task|sticky|note|page)\b/i.test(phrase)) return null; // older commands keep their meaning
    let m = phrase.match(new RegExp("^(?:in|into|inside|under|to)\\s+(.+?)" + GAP + "(" + WRITE + "|add|enter|put|say)" + GAP + "(.+)$", "is"));
    if (m) {
      const box = find(m[1], items, selectedId);
      if (box) return { box, text: m[3].trim() };
      return SOUNDS_LIKE_WRITE.test(m[2]) ? null : { missing: m[1].trim() };
    }
    // Without "in": "1.1 write call the bank", "outcome 2 write call the bank"
    m = phrase.match(new RegExp("^(.+?)" + GAP + "(?:" + WRITE + ")" + GAP + "(.+)$", "is"));
    if (m && m[1].split(/\s+/).length <= 6) {
      const box = find(m[1], items, selectedId);
      if (box) return { box, text: m[2].trim() };
    }
    // The box straight after the verb: "write in 1.1 call the bank"
    m = phrase.match(new RegExp("^(?:" + WRITE + "|add|enter|put)" + GAP + "(?:in|into|to)\\s+(" + SPOKEN_NUMBER + ")" + GAP + "(.+)$", "is"));
    if (m) {
      const box = find(m[1], items, selectedId);
      if (box) return { box, text: m[2].trim() };
    }
    m = phrase.match(new RegExp("^(" + WRITE + "|add|enter|put)" + GAP + "(.+)$", "is"));
    if (!m) return null;
    // "write X in Y": Y may follow any "in" or "to", so try the last one first.
    const verb = m[1].toLowerCase(), rest = m[2];
    const joins = [...rest.matchAll(/\s(?:in|into|inside|under|to)\s+/gi)].reverse();
    for (const j of joins) {
      const box = find(rest.slice(j.index + j[0].length), items, selectedId);
      if (box) return { box, text: rest.slice(0, j.index).trim() };
    }
    if (SOUNDS_LIKE_WRITE.test(verb)) return null; // "right" alone means "write" only when a box is named
    const selected = items.find(i => i.id === selectedId && canHoldText(i));
    if (selected && verb !== "add") return { box: selected, text: rest.trim() }; // "write X" fills the selected box
    const named = rest.match(/\s(?:in|into|inside|under|to)\s+((?:the\s+)?[^,]*\bbox|outcome\s+\S+)$/i);
    return named ? { missing: named[1] } : null;
  }

  // Where a prompt such as "(Write your #2 must-win outcome)" begins at the end of a label; -1 when there is none.
  function promptStart(label) {
    const m = String(label || "").match(/\((?:write|type|set|add|enter)\b[^()]*\)\s*$/i);
    return m ? m.index : -1;
  }

  // The label with new text added on its own line. A prompt is replaced, everything else stays.
  function addTo(label, text) {
    const at = promptStart(label);
    const kept = (at >= 0 ? label.slice(0, at) : String(label || "")).trimEnd();
    const added = text.replace(/^[a-z]/, c => c.toUpperCase());
    return kept ? kept + "\n" + added : added;
  }

  // The entry for js/voice-commands.js (loaded first). Its header explains the fields.
  const entry = {
    type: "write",
    does: "Write in a box without opening it",
    examples: ["In outcome 1 write farmer registration completed", "Write call the bank in the first box", "Add interview practice to wins today", "In 1.1 write call the office"],
    inBox: false,
    read(words, phrase, context) {
      const found = parse(phrase, context.items, context.selectedId);
      return found ? { type: "write", ...found } : null;
    }
  };

  // The box after this one in reading order, or null at the end.
  function next(items, id) {
    const ordered = readingOrder(items);
    const i = ordered.findIndex(b => b.id === id);
    return i >= 0 ? ordered[i + 1] || null : null;
  }

  const VoiceBox = { entry, parse, find, numbering, spokenNumber, addTo, promptStart, next };
  if (typeof module !== "undefined") module.exports = VoiceBox;
  else { window.VoiceBox = VoiceBox; window.VoiceCommands.add(entry); }
})();
