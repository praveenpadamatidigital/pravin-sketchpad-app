/*
 * tour-script.js
 * One job: turn a page (its shapes and its .md note) into the list of things the tutor says. No DOM: Node can test it.
 *
 * build() returns [{ ids, say }]: say is one stop of the tour, ids are the shapes to highlight while it is said.
 *
 * Where the words come from, the first that exists wins:
 *   1. "## Tour" in the note      one line per stop, "- Box name: what to say". Write this to decide the words yourself.
 *   2. "## How it works"          a numbered list; each step highlights the boxes it talks about.
 *   3. the boxes of the board     in number order, each with its hover notes, or the note lines that mention it.
 */
(function () {
  "use strict";

  const STOP_WORDS = new Set(("the a an and or of to in on is are be it its this that with for your you as at by from how what " +
    "when then than not can do does one two each into out up so if their them they we our has have will was which more only also").split(" "));
  const INTRO_HEADINGS = /^(in one minute|what it does|overview|big picture|summary|concept explanation)/i;

  // Markdown to words that sound right when spoken.
  function plain(text) {
    return String(text || "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
      .replace(/\*\*|__|`/g, "")
      .replace(/(^|\s)[*_](\S[^*_]*)[*_](?=\s|[.,:;!?)]|$)/g, "$1$2")
      .replace(/\s*(→|->)\s*/g, " to ")
      .replace(/\s*[·|]\s*/g, ", ")
      .replace(/\s+/g, " ")
      .trim();
  }
  const sentence = text => (/[.!?:]$/.test(text) ? text : text + ".");

  // [{ heading, lines: [{ text, numbered }] }]. Code blocks, comments, check boxes and lines of links only are left out.
  function sections(md) {
    const result = [{ heading: "", lines: [] }];
    let code = false, paragraph = null, tableHead = true;
    for (const raw of String(md || "").replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
      const line = raw.trim(), section = result[result.length - 1];
      if (line.startsWith("```")) { code = !code; paragraph = null; continue; }
      if (code || /📄|🖼|\(file:|\]\(sources\//.test(line)) { paragraph = null; continue; } // pointers to source files
      const heading = line.match(/^#{1,6}\s+(.*)$/);
      if (heading) { result.push({ heading: plain(heading[1]), lines: [] }); paragraph = null; continue; }
      if (line.startsWith("|")) {
        paragraph = null;
        if (/^\|[\s:|-]+$/.test(line)) { tableHead = false; continue; }
        if (tableHead) continue;
        const cells = line.replace(/^\||\|$/g, "").split("|").map(plain).filter(c => c && !/^\d+$/.test(c));
        if (cells.length) section.lines.push({ text: cells.map(sentence).join(" "), numbered: false });
        continue;
      }
      tableHead = true;
      if (!line || /^([-*_])\1{2,}$/.test(line)) { paragraph = null; continue; }
      if (!line.replace(/\[[^\]]*\]\([^)]*\)/g, "").replace(/\b(next|previous)\b/gi, "").replace(/[·|:,\s]/g, "")) continue;
      const item = line.match(/^([-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.*)$/);
      if (item) { paragraph = { text: plain(item[2]), numbered: /\d/.test(item[1]) }; section.lines.push(paragraph); continue; }
      const text = plain(line.replace(/^>\s?/, ""));
      if (paragraph) paragraph.text = (paragraph.text + " " + text).trim();
      else { paragraph = { text, numbered: false }; section.lines.push(paragraph); }
    }
    return result;
  }

  const words = text => (String(text || "").toLowerCase().match(/[a-z0-9_]+/g) || []).filter(w => w.length > 2 && !STOP_WORDS.has(w));
  const isShape = it => (it.kind === "box" || it.kind === "sticky") && !!String(it.label || "").trim();
  // "2. useChatStream:\nholds messages" is called "useChatStream".
  const nameOf = it => plain(String(it.label || "").split("\n")[0]).replace(/^(\d+[.)]|\d+\s|Step \d+:?)\s*/i, "").replace(/\s*:.*$/, "").trim();
  const explicitNumber = it => {
    const inLabel = String(it.label || "").match(/^\s*(\d+)[.)]\s/);
    if (inLabel) return +inLabel[1];
    return typeof it.stepNum === "number" ? it.stepNum : null;
  };
  const spokenLabel = it => sentence(String(it.label).split("\n").map(l => plain(l).replace(/:$/, "")).filter(Boolean).join(": "));

  function mentions(line, name) {
    if (name.length < 3) return false;
    const escaped = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^a-z0-9])" + escaped + "($|[^a-z0-9])").test(line.toLowerCase());
  }

  // The shapes a sentence talks about: those that share the most telling words with it. A word on many shapes counts little.
  function about(text, shapes) {
    const wanted = new Set(words(text));
    const sets = shapes.map(it => new Set(words(it.label)));
    const count = w => sets.filter(s => s.has(w)).length;
    const scored = shapes.map((it, i) => ({
      it, score: [...sets[i]].filter(w => wanted.has(w)).reduce((sum, w) => sum + 1 / count(w), 0) / Math.sqrt(Math.max(3, sets[i].size))
    })).filter(s => s.score >= 0.25).sort((a, b) => b.score - a.score);
    return scored.filter(s => s.score >= scored[0].score * 0.7).slice(0, 3).map(s => s.it.id);
  }

  function fromTourList(lines, shapes) {
    return lines.map(line => {
      const split = line.text.match(/^(.{1,80}?):\s+(.*)$/);
      if (split) {
        const key = split[1].toLowerCase();
        const hit = shapes.find(it => nameOf(it).toLowerCase() === key) || shapes.find(it => plain(it.label).toLowerCase().includes(key));
        if (hit) return { ids: [hit.id], say: sentence(split[1]) + " " + split[2] };
      }
      return { ids: about(line.text, shapes), say: line.text };
    });
  }

  function walkBoard(all, shapes, noteSections) {
    // A small marker that only holds a number ("1", "②") has nothing to say.
    const boxes = shapes.filter(it => it.kind === "box" && it.shape !== "group" && /[a-z]{2}/i.test(it.label));
    const numbered = boxes.filter(it => explicitNumber(it) !== null).sort((a, b) => explicitNumber(a) - explicitNumber(b));
    const inReadingOrder = list => list.slice().sort((a, b) => Math.round((a.y - b.y) / 60) || a.x - b.x);
    // Three or more numbered boxes are a flow: it is told first, in its own order, then the rest.
    const flow = numbered.length >= 3 ? numbered : [];
    const rest = inReadingOrder(boxes.filter(it => !flow.includes(it)));
    const lines = noteSections.flatMap(s => (/^(sources|try first|interview|answers|source)/i.test(s.heading) ? [] : s.lines));
    // A section of the note with the name of the box in its heading is about that box.
    const sectionFor = name => noteSections.find(s => s.lines.length && mentions(s.heading, name));
    const stopFor = it => {
      let say = spokenLabel(it);
      if (String(it.notes || "").trim()) say += " " + plain(it.notes);
      else {
        const own = sectionFor(nameOf(it));
        const found = own ? own.lines : lines.filter(l => mentions(l.text, nameOf(it)));
        say += found.slice(0, 2).map(l => " " + sentence(l.text)).join("");
      }
      return { ids: [it.id], say };
    };
    const stops = flow.concat(rest).map(stopFor);
    for (const it of inReadingOrder(all.filter(i => i.kind === "sticky" && isShape(i)))) stops.push({ ids: [it.id], say: "Note. " + sentence(plain(it.label)) });
    return stops;
  }

  function build(items, md, pageName) {
    const all = Array.isArray(items) ? items : [];
    const shapes = all.filter(isShape);
    const noteSections = sections(md);
    const named = re => noteSections.find(s => re.test(s.heading) && s.lines.length);

    const written = named(/^(tour|explain)\b/i);
    if (written) return fromTourList(written.lines, shapes);

    const intro = named(INTRO_HEADINGS) || (noteSections[0].lines.length ? noteSections[0] : null);
    const steps = named(/^how it works/i);
    const body = steps && steps.lines.some(l => l.numbered)
      ? steps.lines.map(l => ({ ids: about(l.text, shapes), say: l.text }))
      : walkBoard(all, shapes, noteSections);
    if (!body.length && !intro) return [];
    const opening = sentence(plain(pageName) || "This page") + (intro ? " " + intro.lines.map(l => sentence(l.text)).join(" ") : "");
    return [{ ids: [], say: opening }].concat(body, { ids: [], say: "That is the end of this page." });
  }

  // Long text is spoken in pieces: some phone and Chrome voices stop in the middle of a long one.
  function pieces(text, max = 180) {
    const result = [];
    for (let part of String(text).match(/[^.!?]+([.!?]+(?=\s|$)|[.!?]+|$)/g) || []) {
      const last = result.length - 1;
      if (last >= 0 && result[last].length + part.length <= max) { result[last] += part; continue; }
      while (part.length > max) {
        const cut = part.lastIndexOf(" ", max);
        result.push(part.slice(0, cut > 0 ? cut : max));
        part = part.slice(cut > 0 ? cut : max);
      }
      result.push(part);
    }
    return result.map(p => p.trim()).filter(Boolean);
  }

  const TourScript = { build, sections, plain, pieces };
  if (typeof module !== "undefined") module.exports = TourScript;
  else window.TourScript = TourScript;
})();
