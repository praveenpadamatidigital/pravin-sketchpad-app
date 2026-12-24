/*
 * tour-script.js
 * One job: turn a page (its shapes and its .md note) into what the tutor says, and understand the spoken tour commands.
 * No DOM: Node can test it.
 *
 * Each box is one stop. Its words are the section of the note whose heading has the box's name
 * ("## MessageInput" or "## 1. MessageInput"); without such a section, the box's hover notes, or note lines that mention it.
 * TO CHANGE WHAT IS SAID: write that section in the note. No code change.
 */
(function () {
  "use strict";

  const SKIP_HEADINGS = /^(sources?|source copies|try first|interview|answers|my words|source transcripts)/i;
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

  // What is said about one box or sticky note: its own section of the note, then its hover notes, then the note lines
  // that mention it. A section belongs to a box when its heading has the name of the box.
  function stopFor(it, all, noteSections) {
    const name = nameOf(it);
    const own = noteSections.find(s => s.lines.length && !SKIP_HEADINGS.test(s.heading) && mentions(s.heading, name));
    let say = it.kind === "sticky" ? "Note. " + sentence(plain(it.label)) : spokenLabel(it);
    if (own) say += own.lines.map(l => " " + sentence(l.text)).join("");
    else if (String(it.notes || "").trim()) say += " " + sentence(plain(it.notes));
    else {
      const lines = noteSections.flatMap(s => (SKIP_HEADINGS.test(s.heading) ? [] : s.lines));
      say += lines.filter(l => mentions(l.text, name)).slice(0, 2).map(l => " " + sentence(l.text)).join("");
    }
    // A section (group) with no words of its own names the boxes in it.
    if (it.shape === "group" && !own) {
      const inside = all.filter(o => o !== it && o.kind === "box" && isShape(o) && o.x >= it.x && o.y >= it.y && o.x < it.x + it.w && o.y < it.y + it.h);
      if (inside.length) say += " It holds " + inside.map(nameOf).join(", ") + ".";
    }
    return { ids: [it.id], name, say };
  }

  // The boxes in the order they are told: a numbered flow first (three or more numbered boxes), then the rest in the
  // order of the numbers on the screen (order: id -> "2.3"), or from the top left without them.
  function walkOrder(shapes, order) {
    // A small marker that only holds a number ("1") has nothing to say. A section is told only when asked for.
    const boxes = shapes.filter(it => it.kind === "box" && it.shape !== "group" && /[a-z]{2}/i.test(it.label));
    const numbered = boxes.filter(it => explicitNumber(it) !== null).sort((a, b) => explicitNumber(a) - explicitNumber(b));
    const flow = numbered.length >= 3 ? numbered : [];
    const byScreen = (a, b) => (order && order.has(a.id) && order.has(b.id)
      ? order.get(a.id).localeCompare(order.get(b.id), undefined, { numeric: true })
      : Math.round((a.y - b.y) / 60) || a.x - b.x);
    return flow.concat(boxes.filter(it => !flow.includes(it)).sort(byScreen), shapes.filter(it => it.kind === "sticky").sort(byScreen));
  }

  // A heading named like an overview, otherwise the words at the top of the note (before or right after its title).
  const introOf = sections => sections.find(s => INTRO_HEADINGS.test(s.heading) && s.lines.length) || sections.slice(0, 2).find(s => s.lines.length) || null;

  /**
   * @param {Map} [order]  id -> the number the box has on the screen
   * @returns [{ ids, name, say }]  the first stop introduces the page
   */
  function build(items, md, pageName, order) {
    const all = Array.isArray(items) ? items : [];
    const noteSections = sections(md);
    const body = walkOrder(all.filter(isShape), order).map(it => stopFor(it, all, noteSections));
    const intro = introOf(noteSections);
    if (!body.length && !intro) return [];
    const opening = sentence(plain(pageName) || "This page") + (intro ? " " + intro.lines.map(l => sentence(l.text)).join(" ") : "");
    return [{ ids: [], name: "", say: opening }].concat(body);
  }

  // One box on request ("explain 2.3"), also a section that the walk leaves out.
  const explain = (it, items, md) => stopFor(it, items, sections(md));

  // A spoken name is often written differently ("chat api" for "chatApi.js"): compare letters and digits only.
  // Returns the one box that fits, or null when none or several do.
  function findByName(name, items) {
    const squash = text => String(text || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const wanted = squash(String(name).replace(/^(the )?(box )?/i, "").replace(/ box$/i, ""));
    if (wanted.length < 3) return null;
    const boxes = (items || []).filter(it => isShape(it) && it.label);
    const exact = boxes.filter(it => squash(nameOf(it)) === wanted);
    const near = exact.length ? exact : boxes.filter(it => squash(nameOf(it)).includes(wanted));
    return near.length === 1 ? near[0] : null;
  }

  // The spoken commands of the tour. Only a whole, short sentence counts, so that talk around the phone does nothing.
  const COMMANDS = [
    ["quiet", /^(stop (talking|listening|the conversation|conversation)|end (the )?conversation)$/],
    ["stop", /^(stop|pause|wait|stop it|stop please|hold on)$/],
    ["resume", /^(resume|continue|go on|carry on|start again)$/],
    ["repeat", /^(repeat|repeat that|repeat it|again|say (it |that )?again|once more)$/],
    ["next", /^(next|next one|next box|go next)$/],
    ["back", /^(back|go back|previous|previous one|previous box)$/],
    ["end", /^(end|end (the )?tour|close (the )?tour|exit( the)? tour)$/]
  ];
  function command(heard) {
    const text = String(heard || "").toLowerCase().replace(/[,!?]+|\.(?=\s|$)/g, " ").replace(/\b(please|okay|ok)\b/g, " ").replace(/\s+/g, " ").trim();
    for (const [type, re] of COMMANDS) if (re.test(text)) return { type };
    // "ask why is it streamed" goes to the AI. Longer than a command, so it starts with the word "ask".
    const question = String(heard || "").trim().match(/^(?:ask|question)(?: ai| the ai)?[,:]?\s+(.{3,300})$/i);
    if (question) return { type: "ask", question: question[1] };
    const jump = text.match(/^(?:can you )?(?:explain|jump to|go to|show me|tell me about)\s+(.{1,60})$/);
    return jump ? { type: "explain", name: jump[1] } : null;
  }

  // Hands-free talk: is this the tutor's own voice coming back through the microphone? Most of its words are in what was said.
  function echoes(heard, said) {
    const words = text => String(text || "").toLowerCase().match(/[a-z0-9]+/g) || [];
    const mine = new Set(words(said)), list = words(heard);
    return list.length > 0 && list.filter(w => mine.has(w)).length / list.length >= 0.75;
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

  const TourScript = { build, explain, findByName, command, echoes, sections, plain, pieces };
  if (typeof module !== "undefined") module.exports = TourScript;
  else window.TourScript = TourScript;
})();
