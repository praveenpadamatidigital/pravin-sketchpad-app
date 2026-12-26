/* page-search.js: "Find" box under the Page list.
   Type any words from a page name, id or folder; matches from all folders are listed, current folder first,
   then by level (L1, L2, L3...). Online, it also lists matches inside the notes (.md) and the diagram boxes:
   a note opens at the matching section, a box is selected and centred. Tap a result, or press Enter for the first.
   "Search in" limits the results to one folder. With nothing typed, the pickers are unchanged. */
(() => {
  "use strict";
  const pageSelect = document.getElementById("pageSelect"), folderSelect = document.getElementById("folderSelect");
  if (!pageSelect || !folderSelect) return;
  const LIMIT = 30;
  const style = document.createElement("style");
  style.textContent =
    ".pg-search{flex:0 1 260px;min-width:0}.phone .pg-search{flex:1 1 100%}" +
    ".pg-search input{width:100%;max-width:420px;box-sizing:border-box;min-height:40px;font-size:16px;padding:8px 12px;border-radius:8px;border:1px solid #64748b;background:transparent;color:inherit}" +
    ".pg-results{position:fixed;z-index:1000;width:420px;max-width:90vw;overflow-y:auto;background:#111827;color:#f1f5f9;border:1px solid #64748b;border-radius:8px}" +
    ".phone .pg-results{position:static;width:auto;max-width:420px;max-height:45vh;margin-top:4px}" +
    ".pg-results[hidden]{display:none}" +
    ".pg-results label{display:flex;gap:8px;align-items:center;padding:8px 12px;font-size:13px;border-bottom:1px solid #64748b55}" +
    ".pg-results select{flex:1;min-width:0;min-height:40px;font-size:16px;border-radius:8px;border:1px solid #64748b;background:#111827;color:inherit;padding:4px 8px}" +
    ".pg-results button{display:flex;width:100%;min-height:44px;gap:8px;align-items:center;justify-content:space-between;text-align:left;padding:8px 12px;background:transparent;color:inherit;border:0;border-bottom:1px solid #64748b55;font-size:15px;cursor:pointer}" +
    ".pg-results button:hover,.pg-results button:focus{background:#3b82f633}" +
    ".pg-results small{opacity:.65;white-space:nowrap}" +
    ".pg-results p{margin:0;padding:10px 12px;opacity:.7}" +
    ".pg-results h4{margin:0;padding:8px 12px 4px;font-size:12px;opacity:.7;text-transform:uppercase}" +
    ".pg-results button.pg-hit{display:block}.pg-hit span,.pg-hit small{display:block;white-space:normal;overflow-wrap:anywhere}";
  document.head.append(style);

  const wrap = document.createElement("div");
  wrap.className = "pg-search";
  wrap.innerHTML = '<input type="search" id="pageSearchInput" placeholder="\u{1F50D} Find pages and notes\u2026" aria-label="Find pages and notes" autocomplete="off" spellcheck="false" enterkeyhint="go"><div class="pg-results" hidden></div>';
  pageSelect.after(wrap);
  const input = wrap.querySelector("input"), list = wrap.querySelector(".pg-results");
  // The list has a fixed top ("Search in") and a body that is redrawn, so redrawing never closes the open dropdown.
  list.innerHTML = '<label>Search in <select id="pageSearchScope"></select></label><div></div>';
  const scope = list.querySelector("select"), body = list.querySelector("div");
  let pages = [];
  let reading = ""; // what the list says while notes are still being downloaded

  async function load() {
    try {
      const res = await fetch("/api/pages?t=" + Date.now(), { cache: "no-store" });
      const index = await res.json();
      if (Array.isArray(index.pages)) pages = index.pages.map(p => ({ id: String(p.id), name: String(p.name || p.id), folder: p.folder || "General" }));
    } catch (_) { /* keep the last list */ }
  }
  /** Puts "All folders" and every folder that has pages into "Search in", keeping the choice already made. */
  function fillScopes() {
    const chosen = scope.value, folders = [...new Set(pages.map(p => p.folder))].sort((a, b) => a.localeCompare(b));
    scope.textContent = "";
    scope.add(new Option("All folders", ""));
    folders.forEach(f => scope.add(new Option(f, f)));
    scope.value = folders.includes(chosen) ? chosen : "";
  }
  /** @returns {boolean} whether a result from this folder is wanted */
  const inScope = folder => !scope.value || folder === scope.value;
  const level = p => { const m = /^L(\d)/.exec(p.name); return m ? +m[1] : 9; };
  function matches() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    const here = folderSelect.value;
    return pages
      .filter(p => { if (!inScope(p.folder)) return false; const text = (p.name + " " + p.id + " " + p.folder).toLowerCase(); return words.every(w => text.includes(w)); })
      .sort((a, b) => (b.folder === here) - (a.folder === here) || a.folder.localeCompare(b.folder) || level(a) - level(b) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  }
  function show() {
    const found = matches();
    list.hidden = !found;
    body.textContent = "";
    if (!found) return;
    place();
    found.slice(0, LIMIT).forEach(p => {
      const b = document.createElement("button"), name = document.createElement("span"), folder = document.createElement("small");
      b.type = "button";
      b.dataset.page = p.id;
      name.textContent = p.name;
      folder.textContent = p.folder;
      b.append(name, folder);
      b.addEventListener("click", () => open(p));
      body.append(b);
    });
    const inside = showInside();
    const note = !found.length && !inside ? (reading || "Nothing matches.") : found.length > LIMIT ? (found.length - LIMIT) + " more page names: type another word." : reading;
    if (note) addText("p", note);
  }
  function addText(tag, text) {
    const e = document.createElement(tag);
    e.textContent = text;
    body.append(e);
  }
  /** Lists the matches inside notes and diagram boxes. Returns how many there are. */
  function showInside() {
    if (!window.SearchIndex || !window.SearchIndex.available()) return 0;
    const hits = window.SearchCore.search(window.SearchIndex.units().filter(u => inScope(u.page.folder)), input.value, folderSelect.value);
    if (hits.length) addText("h4", "Inside notes and diagrams");
    hits.slice(0, LIMIT).forEach(hit => {
      const b = document.createElement("button"), title = document.createElement("span"), where = document.createElement("small"), text = document.createElement("small");
      b.type = "button";
      b.className = "pg-hit";
      b.dataset.page = hit.page.id || "";
      title.textContent = (hit.type === "note" ? "\u{1F4C4} " + (hit.title || "Top of the notes") : "\u25A3 " + (hit.title || "Box note"));
      where.textContent = hit.page.name + " \u00b7 " + hit.page.folder;
      text.textContent = hit.snippet;
      b.append(title, where, text);
      b.addEventListener("click", () => openHit(hit));
      body.append(b);
    });
    if (hits.length > LIMIT) addText("p", (hits.length - LIMIT) + " more places: type another word.");
    return hits.length;
  }
  /** Opens the page of a result, then the note at its section, or the box itself. */
  async function openHit(hit) {
    const words = window.SearchCore.words(input.value);
    if (hit.page.id) await open(hit.page);
    else { input.value = ""; show(); }
    if (hit.type === "board") { window.__sketchpadView.showItem(hit.itemId); return; }
    window.NotesNav.jumpNext(hit.section, words);
    if (hit.page.id) window.__sketchpadNotes.open(hit.page.id);
    else window.__sketchpadNotes.openFile(hit.path);
  }
  /** Downloads what changed since last time; the list fills in as files arrive. */
  async function readInside() {
    if (!window.SearchIndex || !window.SearchIndex.available()) return;
    try {
      await window.SearchIndex.refresh((done, all) => { reading = "Reading notes\u2026 " + done + " of " + all; show(); });
      reading = "";
    } catch (e) { reading = "Could not read all the notes: " + (e && e.message || e); }
    show();
  }
  // On a laptop the list floats over the board, under the box. On a phone it sits in the menu.
  function place() {
    if (input.closest(".phone")) return;
    const r = input.getBoundingClientRect();
    Object.assign(list.style, { top: r.bottom + 4 + "px", left: Math.min(r.left, innerWidth - 430) + "px", maxHeight: Math.max(160, innerHeight - r.bottom - 16) + "px" });
  }
  document.addEventListener("pointerdown", e => { if (!wrap.contains(e.target)) list.hidden = true; }, true);
  async function open(p) {
    input.value = "";
    input.blur();
    show();
    if (folderSelect.value !== p.folder && [...folderSelect.options].some(o => o.value === p.folder) && folderSelect.selectedIndex > 0) {
      folderSelect.value = p.folder;
      folderSelect.dispatchEvent(new Event("change"));
    }
    await window.__sketchpadOpenPage(p.id);
    const menu = document.getElementById("menuPanel"); // the phone menu closes, as it does after picking from the Page list
    if (menu && !menu.hidden) document.getElementById("menuBtn").click();
  }
  input.addEventListener("focus", async () => { await load(); fillScopes(); show(); readInside(); });
  input.addEventListener("input", show);
  scope.addEventListener("change", show);
  scope.addEventListener("keydown", e => e.stopPropagation()); // the board's shortcut keys must not act here
  input.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Escape") { input.value = ""; show(); }
    const first = e.key === "Enter" && list.querySelector("button");
    if (first) first.click();
  });
})();
