/* page-search.js: "Find a page" box under the Page list.
   Type any words from a page name, id or folder; matches from all folders are listed, current folder first,
   then by level (L1, L2, L3...). Tap one, or press Enter for the first. With nothing typed, the pickers are unchanged. */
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
    ".pg-results button{display:flex;width:100%;min-height:44px;gap:8px;align-items:center;justify-content:space-between;text-align:left;padding:8px 12px;background:transparent;color:inherit;border:0;border-bottom:1px solid #64748b55;font-size:15px;cursor:pointer}" +
    ".pg-results button:hover,.pg-results button:focus{background:#3b82f633}" +
    ".pg-results small{opacity:.65;white-space:nowrap}" +
    ".pg-results p{margin:0;padding:10px 12px;opacity:.7}";
  document.head.append(style);

  const wrap = document.createElement("div");
  wrap.className = "pg-search";
  wrap.innerHTML = '<input type="search" id="pageSearchInput" placeholder="\u{1F50D} Find a page\u2026" aria-label="Find a page" autocomplete="off" spellcheck="false" enterkeyhint="go"><div class="pg-results" hidden></div>';
  pageSelect.after(wrap);
  const input = wrap.querySelector("input"), list = wrap.querySelector(".pg-results");
  let pages = [];

  async function load() {
    try {
      const res = await fetch("/api/pages?t=" + Date.now(), { cache: "no-store" });
      const index = await res.json();
      if (Array.isArray(index.pages)) pages = index.pages.map(p => ({ id: String(p.id), name: String(p.name || p.id), folder: p.folder || "General" }));
    } catch (_) { /* keep the last list */ }
  }
  const level = p => { const m = /^L(\d)/.exec(p.name); return m ? +m[1] : 9; };
  function matches() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    const here = folderSelect.value;
    return pages
      .filter(p => { const text = (p.name + " " + p.id + " " + p.folder).toLowerCase(); return words.every(w => text.includes(w)); })
      .sort((a, b) => (b.folder === here) - (a.folder === here) || a.folder.localeCompare(b.folder) || level(a) - level(b) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  }
  function show() {
    const found = matches();
    list.hidden = !found;
    list.textContent = "";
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
      list.append(b);
    });
    const note = !found.length ? "No page matches." : found.length > LIMIT ? (found.length - LIMIT) + " more: type another word." : "";
    if (note) { const n = document.createElement("p"); n.textContent = note; list.append(n); }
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
  input.addEventListener("focus", async () => { await load(); show(); });
  input.addEventListener("input", show);
  input.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Escape") { input.value = ""; show(); }
    const first = e.key === "Enter" && list.querySelector("button");
    if (first) first.click();
  });
})();
