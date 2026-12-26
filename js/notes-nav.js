/*
 * notes-nav.js
 * One job: move around inside an open note. It adds a bar to the notes window with a list of the sections and a
 * "Find in these notes" box, and it can open a note at a given section with the searched words marked.
 * It only changes what is on screen, never the note.
 */
(function () {
  "use strict";

  const HEADINGS = "h1,h2,h3,h4,h5,h6";
  let view = null, bar = null, select = null, input = null, count = null;
  let marks = [], at = -1, pending = null;

  /** Takes the marks out again, leaving the text as it was. */
  function unmark() {
    marks.forEach(m => { const parent = m.parentNode; if (parent) { m.replaceWith(...m.childNodes); parent.normalize(); } });
    marks = []; at = -1;
  }

  /** Marks every place where one of the words appears in the note. */
  function mark(words) {
    unmark();
    const wanted = words.filter(w => w.length > 1);
    if (!wanted.length) return;
    const pattern = new RegExp("(" + wanted.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
    const walker = document.createTreeWalker(view, NodeFilter.SHOW_TEXT), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      const parts = node.nodeValue.split(pattern);     // odd positions are the matches
      if (parts.length < 2) return;
      node.replaceWith(...parts.map((part, i) => {
        if (!(i % 2)) return document.createTextNode(part);
        const m = document.createElement("mark");
        m.textContent = part;
        marks.push(m);
        return m;
      }));
    });
  }

  /** Scrolls so that the element sits just under the bar. */
  function scrollTo(element) {
    element.style.scrollMarginTop = bar.offsetHeight + 8 + "px";
    element.scrollIntoView({ block: "start" });
  }

  /** Shows match number i (wraps around). */
  function show(i) {
    if (!marks.length) { count.textContent = input.value.trim() ? "0" : ""; return; }
    if (marks[at]) marks[at].style.outline = "";
    at = (i + marks.length) % marks.length;
    marks[at].style.outline = "3px solid #60a5fa";
    count.textContent = (at + 1) + "/" + marks.length;
    scrollTo(marks[at]);
  }

  /** Called each time the window shows a note: fill the section list and go where the search asked. */
  function rendered() {
    marks = []; at = -1;
    input.value = ""; count.textContent = "";
    const headings = [...view.querySelectorAll(HEADINGS)];
    select.textContent = "";
    select.add(new Option("Go to section\u2026 (" + headings.length + ")", ""));
    headings.forEach((h, i) => select.add(new Option("\u00a0\u00a0".repeat(Math.max(0, +h.tagName[1] - 2)) + h.textContent, i)));
    bar.hidden = view.hidden;
    if (!pending) return;
    const { section, words } = pending;
    pending = null;
    input.value = words.join(" ");
    mark(words);
    const heading = headings[section];
    // the first match at or after the heading, so that "next" goes on from there
    const first = heading ? marks.findIndex(m => heading.contains(m) || (heading.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING)) : 0;
    if (first >= 0 && marks.length) show(first);
    if (heading) scrollTo(heading); // show the section from its title
  }

  function build() {
    view = document.getElementById("gb10NotesView");
    if (!view) return;
    const style = document.createElement("style");
    style.textContent =
      ".nn-bar{position:sticky;top:-16px;z-index:2;display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:#15151c;padding:8px 0}" +
      ".nn-bar[hidden]{display:none}" +
      ".nn-bar select,.nn-bar input{flex:1 1 180px;min-width:0;min-height:40px;font-size:16px;border-radius:8px;border:1px solid #3a3a4a;background:#0f0f15;color:#e8e8ef;padding:6px 8px}" +
      ".nn-bar button{min-width:44px;min-height:40px}" +
      "#gb10NotesView mark{background:#fde047;color:#111;border-radius:2px}";
    document.head.append(style);
    bar = document.createElement("div");
    bar.className = "nn-bar";
    bar.innerHTML = '<select aria-label="Go to section"></select>' +
      '<input type="search" placeholder="Find in these notes" aria-label="Find in these notes" autocomplete="off" enterkeyhint="search">' +
      '<span class="gb10-muted"></span><button type="button" aria-label="Previous match">\u25B2</button><button type="button" aria-label="Next match">\u25BC</button>';
    view.before(bar);
    select = bar.querySelector("select"); input = bar.querySelector("input"); count = bar.querySelector("span");
    const [previous, next] = bar.querySelectorAll("button");
    select.addEventListener("change", () => { const h = view.querySelectorAll(HEADINGS)[select.value]; if (h) scrollTo(h); select.value = ""; });
    input.addEventListener("input", () => { mark(window.SearchCore.words(input.value)); show(0); });
    input.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") show(at + (e.shiftKey ? -1 : 1)); });
    previous.addEventListener("click", () => show(at - 1));
    next.addEventListener("click", () => show(at + 1));
    // childList only (not the whole tree), so adding marks does not call rendered() again
    new MutationObserver(rendered).observe(view, { childList: true });
    new MutationObserver(() => { bar.hidden = view.hidden; }).observe(view, { attributes: true, attributeFilter: ["hidden"] });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();

  window.NotesNav = {
    /** The next note shown opens at this section (heading number, -1 for the top) with these words marked. */
    jumpNext(section, words) { pending = { section, words }; }
  };
})();
