/*
 * search-index.js
 * One job: keep a searchable copy of the text of every note and page, on this device only.
 *
 * The files come from the private data repo through window.__sketchpadSearchData (set in index.html, online version
 * only). Each file has a version id (sha), so after the first time only changed files are downloaded again.
 * The copy is kept in IndexedDB; "Forget token" removes it.
 */
(function () {
  "use strict";

  const DB = "sketchpad-search", STORE = "files";
  const BATCH = 40;          // files asked for in one request
  const FRESH_FOR = 60000;   // do not look for changes more often than this

  let units = [], checkedAt = 0, running = null;

  /** Opens the on-device store. Resolves to null where the browser does not allow one. */
  function openDb() {
    return new Promise(done => {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "path" });
        req.onsuccess = () => done(req.result);
        req.onerror = () => done(null);
      } catch (_) { done(null); }
    });
  }

  /** @returns {Promise<Map<string, {path, sha, text}>>} what this device already holds */
  function readStored(db) {
    if (!db) return Promise.resolve(new Map());
    return new Promise(done => {
      const req = db.transaction(STORE).objectStore(STORE).getAll();
      req.onsuccess = () => done(new Map(req.result.map(f => [f.path, f])));
      req.onerror = () => done(new Map());
    });
  }

  /** Saves downloaded files and drops the ones that no longer exist. */
  function store(db, added, gone) {
    if (!db) return;
    const os = db.transaction(STORE, "readwrite").objectStore(STORE);
    added.forEach(f => os.put(f));
    gone.forEach(path => os.delete(path));
  }

  /** Turns one file of one page into search units. */
  function unitsOf(file, text) {
    let found = [];
    if (file.type === "note") found = window.SearchCore.sections(text);
    else {
      try { found = window.SearchCore.boxes(JSON.parse(text.replace(/^\uFEFF/, ""))); } catch (_) { /* a broken page is skipped */ }
    }
    return found.map(u => Object.assign(u, { page: file.page, type: file.type, path: file.path }));
  }

  async function update(onProgress) {
    const source = window.__sketchpadSearchData;
    const files = await source.list();                       // [{path, sha, type: "note"|"board", page}]
    const db = await openDb(), held = await readStored(db);
    const missing = files.filter(f => { const h = held.get(f.path); return !h || !f.sha || h.sha !== f.sha; });
    const build = () => { units = files.flatMap(f => held.has(f.path) ? unitsOf(f, held.get(f.path).text) : []); };
    build();                                                 // what is already here can be searched at once
    for (let i = 0; i < missing.length; i += BATCH) {
      onProgress(i, missing.length);
      const got = await source.read(missing.slice(i, i + BATCH));
      got.forEach(f => held.set(f.path, f));
      store(db, got, []);
      build();
    }
    const listed = new Set(files.map(f => f.path));
    store(db, [], [...held.keys()].filter(path => !listed.has(path)));
    checkedAt = Date.now();
  }

  /**
   * Brings the copy up to date. Calls made while one is running share it.
   * @param {function(number, number)} onProgress files done, files to download
   */
  function refresh(onProgress) {
    if (!window.__sketchpadSearchData || Date.now() - checkedAt < FRESH_FOR) return Promise.resolve();
    if (!running) running = update(onProgress).finally(() => { running = null; });
    return running;
  }

  /** Removes the copy from this device. */
  function clear() {
    units = []; checkedAt = 0;
    try { indexedDB.deleteDatabase(DB); } catch (_) { /* nothing stored */ }
  }

  window.SearchIndex = { refresh, clear, units: () => units, available: () => !!window.__sketchpadSearchData };
})();
