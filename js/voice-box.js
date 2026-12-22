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

  // Boxes in the order a person reads them: section by section from the left, each from top to bottom. Boxes outside sections come last.
  function readingOrder(items) {
    const down = (a, b) => a.y - b.y || a.x - b.x;
    const boxes = items.filter(canHoldText);
    const groups = items.filter(isGroup).sort((a, b) => a.x - b.x || a.y - b.y);
    const ordered = [];
    groups.forEach(g => boxes.filter(b => isInside(b, g)).sort(down).forEach(b => { if (!ordered.includes(b)) ordered.push(b); }));
    return ordered.concat(boxes.filter(b => !ordered.includes(b)).sort(down));
  }

  // Returns the box a spoken name means, or null when none or several fit.
  function find(name, items, selectedId) {
    if (/^\s*(?:this|that|the selected|the current)(?: box| one)?\s*$|^\s*(?:it|here)\s*$/i.test(name)) return items.find(i => i.id === selectedId && canHoldText(i)) || null;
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

  // Returns { box, text } for a sentence that fills a box, { missing: name } when the box was not found, or null for any other sentence.
  function parse(spoken, items, selectedId) {
    const phrase = String(spoken || "").trim().replace(/^please\s+/i, "").replace(/[.!?]+$/, "");
    if (/^(?:add|create|new|quick)\s+(?:task|sticky|note|page)\b/i.test(phrase)) return null; // older commands keep their meaning
    let m = phrase.match(/^(?:in|into|inside|under|to)\s+(.+?)[\s,:]+(?:write|add|type|enter|put|say)[\s,:]+(.+)$/is);
    if (m) {
      const box = find(m[1], items, selectedId);
      return box ? { box, text: m[2].trim() } : { missing: m[1].trim() };
    }
    m = phrase.match(/^(write|add|type|enter|put)[\s,:]+(.+)$/is);
    if (!m) return null;
    // "write X in Y": Y may follow any "in" or "to", so try the last one first.
    const verb = m[1].toLowerCase(), rest = m[2];
    const joins = [...rest.matchAll(/\s(?:in|into|inside|under|to)\s+/gi)].reverse();
    for (const j of joins) {
      const box = find(rest.slice(j.index + j[0].length), items, selectedId);
      if (box) return { box, text: rest.slice(0, j.index).trim() };
    }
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
    examples: ["In outcome 1 write farmer registration completed", "Write call the bank in the first box", "Add interview practice to wins today"],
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

  const VoiceBox = { entry, parse, find, addTo, promptStart, next };
  if (typeof module !== "undefined") module.exports = VoiceBox;
  else { window.VoiceBox = VoiceBox; window.VoiceCommands.add(entry); }
})();
