/*
 * page-target.js
 * One job: say WHERE "Make page" writes. It holds the page being updated (a line above the input box shows it), the
 * picker "Open a page to update" (folder, then page), and the folder list for new pages, with "New folder…".
 * The choice of page is kept in this browser, so a reload carries on with the same page. js/page-maker.js does the writing.
 */
(function () {
  "use strict";
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const TARGET = "sketchpad_page_target_v1", NEW = "__new";

  /**
   * @param {{folder: HTMLSelectElement, onChange: function(?object): void}} o folder: the folder list for new pages;
   *   onChange: the owner switched the page being updated (not called for changes made by the app itself)
   * @returns {object} chip, picker, newName (to place on screen) and current, set, folderName, isNew, load
   */
  function create({ folder, onChange }) {
    document.head.appendChild(el("style", { textContent:
      ".pm .target{display:flex;align-items:center;gap:8px;margin:4px 0;padding:0 0 0 10px;border:1px solid #E07B10;border-radius:14px;font-size:14px}" +
      ".pm .target span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pm .target .btn{flex:none;min-width:44px;min-height:40px;border:0;background:transparent}" +
      ".pm .open-page>.btn{width:100%}.pm .open-page .pickers{margin-top:4px}" }));

    let now = null, all = [];
    try { now = JSON.parse(localStorage.getItem(TARGET)) || null; } catch (_) {}

    const name = el("span", {});
    const stop = el("button", { type: "button", className: "btn", textContent: "✕", title: "Stop updating this page" });
    stop.setAttribute("aria-label", stop.title);
    const chip = el("div", { className: "target" }, name, stop);

    const openBtn = el("button", { type: "button", className: "btn", textContent: "📄 Open a page to update" });
    const inFolder = el("select", { title: "Folder of the page to update" }), page = el("select", { title: "Page to update" });
    const use = el("button", { type: "button", className: "btn", textContent: "Update this page" });
    const pickers = el("div", { className: "pickers", hidden: true }, inFolder, page, use);
    const picker = el("div", { className: "open-page" }, openBtn, pickers);

    const newName = el("input", { type: "text", placeholder: "Name of the new folder", maxLength: 40, autocomplete: "off", hidden: true });
    newName.setAttribute("aria-label", "Name of the new folder");

    /** Shows which page is being updated, or nothing. */
    function show() {
      chip.hidden = !now;
      name.textContent = now ? "✏️ Updating: " + now.folder + " › " + now.name : "";
    }
    /**
     * Changes the page being updated.
     * @param {?{id: string, name: string, folder: string}} next null: back to making new pages
     * @param {boolean} [quiet] true when the app does it (page just created, new chat): the chat is left as it is
     */
    function set(next, quiet) {
      now = next;
      try { if (now) localStorage.setItem(TARGET, JSON.stringify(now)); else localStorage.removeItem(TARGET); } catch (_) {}
      show();
      if (!quiet) onChange(now);
    }
    /** Fills the page list with the pages of the chosen folder. */
    const listPages = () => page.replaceChildren(...all.filter(p => p.folder === inFolder.value).map(p => new Option(p.name, p.id)));

    /**
     * Reads the folders and pages again. The open page is picked first, as it is the likeliest one.
     * @returns {Promise<void>}
     */
    async function load() {
      const list = await fetch("/api/pages").then(r => r.json()).catch(() => ({}));
      all = (list.pages || []).filter(p => p.folder);
      const folders = [...new Set(all.map(p => p.folder))];
      const open = window.__sketchpadLoadedPageId && all.find(p => p.id === window.__sketchpadLoadedPageId());
      inFolder.replaceChildren(...folders.map(f => new Option("Folder: " + f, f)));
      if (open) inFolder.value = open.folder;
      listPages();
      if (open) page.value = open.id;
      const names = folders.filter(f => f !== "Daily Planning" && f !== "General");
      const keep = names.includes(folder.value) || folder.value === NEW ? folder.value : names.includes("Learning") ? "Learning" : names[0];
      folder.replaceChildren(...names.map(n => new Option("New pages go in: " + n, n)), new Option("➕ New folder…", NEW));
      if (keep) folder.value = keep;
      newName.hidden = folder.value !== NEW;
    }

    openBtn.addEventListener("click", () => { pickers.hidden = !pickers.hidden; if (!pickers.hidden) { load(); pickers.scrollIntoView({ block: "nearest" }); } });
    inFolder.addEventListener("change", listPages);
    use.addEventListener("click", () => {
      const p = all.find(x => x.id === page.value);
      if (!p) return;
      pickers.hidden = true;
      if (window.__sketchpadOpenPage) window.__sketchpadOpenPage(p.id); // show it on the board
      set({ id: p.id, name: p.name, folder: p.folder });
    });
    stop.addEventListener("click", () => set(null));
    folder.addEventListener("change", () => { newName.hidden = folder.value !== NEW; if (!newName.hidden) newName.focus(); });
    show();

    return {
      chip, picker, newName, set, load,
      /** @returns {?{id: string, name: string, folder: string}} the page being updated */
      current: () => now,
      /** @returns {string} the folder for a new page: the chosen one, or the typed new name */
      folderName: () => folder.value === NEW ? newName.value.trim() : folder.value,
      /**
       * @param {string} into folder name
       * @returns {boolean} true when it is the new folder being typed
       */
      isNew: into => folder.value === NEW && into === newName.value.trim()
    };
  }

  window.PageTarget = { create };
})();
