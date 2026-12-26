/*
 * search-core.js
 * One job: search the text inside notes (.md) and diagram boxes. No DOM and no network, so Node can test it.
 *
 * A "unit" is the smallest thing a result can open: one section of a note, or one box of a diagram.
 * All typed words must appear in the same unit, so a result always lands on the place that talks about them.
 */
(function () {
  "use strict";

  const PER_PAGE = 3;   // most results from one page, so one long note cannot fill the list
  const AROUND = 40;    // characters shown before the first match in a snippet

  /** @param {string} text @returns {string} the text without Markdown marks, on one line */
  function plain(text) {
    return String(text || "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[`*#>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /**
   * Cuts a note into sections, one per heading. Headings are counted as the notes viewer counts them
   * (none inside code blocks or comments), so section number N is the Nth heading on screen.
   * @param {string} md the note
   * @returns {{section: number, title: string, text: string}[]} section -1 is the text before the first heading
   */
  function sections(md) {
    const out = [{ section: -1, title: "", lines: [] }];
    let inCode = false;
    for (const line of String(md || "").replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
      if (/^\s*```/.test(line)) { inCode = !inCode; continue; }
      const heading = !inCode && /^\s*#{1,6}\s+(.*)$/.exec(line);
      if (heading) out.push({ section: out.length - 1, title: plain(heading[1]), lines: [] });
      else out[out.length - 1].lines.push(line);
    }
    return out.map(s => ({ section: s.section, title: s.title, text: plain(s.lines.join(" ")) })).filter(s => s.title || s.text);
  }

  /**
   * @param {object} board a page's .json
   * @returns {{itemId: string, title: string, text: string}[]} one unit per box, note or arrow that has words
   */
  function boxes(board) {
    return ((board && Array.isArray(board.items)) ? board.items : [])
      .filter(it => it && (it.label || it.notes))
      .map(it => ({ itemId: it.id, title: plain(it.label), text: plain(it.notes) }));
  }

  /** @param {string} query @returns {string[]} the typed words, lower case */
  function words(query) {
    return String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  }

  /** A short piece of the text around the first typed word found in it. */
  function snippet(text, wanted) {
    const low = text.toLowerCase();
    const hits = wanted.map(w => low.indexOf(w)).filter(i => i >= 0);
    if (!hits.length) return text.slice(0, AROUND * 3);
    const from = Math.max(0, Math.min(...hits) - AROUND);
    return (from ? "\u2026" : "") + text.slice(from, from + AROUND * 3) + (from + AROUND * 3 < text.length ? "\u2026" : "");
  }

  /**
   * @param {object[]} units each has {page: {id, name, folder}, title, text, and section or itemId}
   * @param {string} query what the reader typed
   * @param {string} here the folder chosen now; its results come first among equals
   * @returns {object[]} matching units with a `snippet`, best first: words in a heading or box name, then in the body
   */
  function search(units, query, here) {
    const wanted = words(query);
    if (!wanted.length || wanted.join("").length < 2) return [];
    const found = [];
    for (const u of units) {
      const title = u.title.toLowerCase(), all = title + " " + u.text.toLowerCase();
      if (!wanted.every(w => all.includes(w))) continue;
      found.push({ unit: u, rank: wanted.every(w => title.includes(w)) ? 0 : 1 });
    }
    found.sort((a, b) => a.rank - b.rank || (b.unit.page.folder === here) - (a.unit.page.folder === here) ||
      a.unit.page.name.localeCompare(b.unit.page.name, undefined, { numeric: true }));
    const perPage = new Map();
    return found.filter(f => {
      const n = (perPage.get(f.unit.page.id) || 0) + 1;
      perPage.set(f.unit.page.id, n);
      return n <= PER_PAGE;
    }).map(f => Object.assign({ snippet: snippet(f.unit.text, wanted) }, f.unit));
  }

  const SearchCore = { sections, boxes, words, search, plain };
  if (typeof module !== "undefined") module.exports = SearchCore;
  else window.SearchCore = SearchCore;
})();
