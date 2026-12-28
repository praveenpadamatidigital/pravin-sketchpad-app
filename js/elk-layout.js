/*
 * elk-layout.js - automatic layout for Sketchpad pages, using ELK.js (Eclipse Layout Kernel).
 *
 * One job: turn a logical diagram (boxes, groups, arrows) into positioned Sketchpad items,
 * without anyone working out x/y coordinates by hand.
 *
 * Two inputs are understood:
 *   (a) a declarative ELK graph on the page JSON:  "elkGraph": { id, layoutOptions, children, edges }
 *       (or "autoLayout": { "engine": "elk", "graph": { ... } })
 *   (b) the page's existing items[] (boxes, groups, arrows, stickies). Groups contain the boxes
 *       drawn inside them; arrows connect boxes through fromId / toId (or by touching them).
 *
 * Output is always the native Sketchpad items[] format: kind "box" (x, y, w, h), kind "arrow"
 * (x1, y1, x2, y2, optional via bend points, fromId, toId). Every other field on an item
 * (label, color, borderColor, fillColor, notes, stepNum, shape, icon, ...) is kept as it was.
 *
 * Pages without "autoLayout" / "elkGraph" are never changed on load.
 *
 * Needs js/elk.bundled.js (loaded only when a layout actually runs) and the small host bridge
 * window.__sketchpadElkHost that index.html provides.
 */
(function (root) {
  "use strict";

  const ELK_SRC = "js/elk.bundled.js";
  const MARGIN = 40;          // gap from the top-left of the board
  const STICKY_GAP = 40;      // gap between the laid-out diagram and the notes placed under it
  const GROUP_TOP = 44;       // room for a group label at the top of a container
  const GROUP_PAD = 20;
  const ALGORITHMS = { layered: "layered", tree: "mrtree", mrtree: "mrtree", radial: "radial" };

  let elkLoading = null;
  let elkInstance = null;

  // ---------- ELK loading (only on demand, so normal pages never download it) ----------
  function loadElk() {
    if (root.ELK) return Promise.resolve(root.ELK);
    if (elkLoading) return elkLoading;
    elkLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = ELK_SRC;
      s.onload = () => root.ELK ? resolve(root.ELK) : reject(new Error("ELK.js loaded but did not start"));
      s.onerror = () => { elkLoading = null; reject(new Error("Could not load " + ELK_SRC)); };
      document.head.appendChild(s);
    });
    return elkLoading;
  }

  async function getElk() {
    if (!elkInstance) {
      const ELK = await loadElk();
      elkInstance = new ELK();
    }
    return elkInstance;
  }

  // ---------- helpers ----------
  const clone = v => JSON.parse(JSON.stringify(v));
  const num = v => typeof v === "number" && isFinite(v);
  const isBox = it => !!it && it.kind === "box";
  const isGroup = it => isBox(it) && it.shape === "group";
  const hasPos = it => num(it.x) && num(it.y);
  const area = b => Math.max(0, b.w || 0) * Math.max(0, b.h || 0);

  function algorithmOf(name) {
    return ALGORITHMS[String(name || "layered").toLowerCase()] || "layered";
  }

  function layoutOptions(opts) {
    opts = opts || {};
    const algorithm = algorithmOf(opts.algorithm);
    const o = {
      "elk.algorithm": algorithm,
      "elk.direction": String(opts.direction || "RIGHT").toUpperCase(),
      "elk.spacing.nodeNode": String(opts.nodeSpacing || 40),
      "elk.layered.spacing.nodeNodeBetweenLayers": String(opts.layerSpacing || 70),
      "elk.spacing.edgeNode": "24",
      "elk.padding": "[top=12,left=12,bottom=12,right=12]",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN"
    };
    if (opts.layoutOptions && typeof opts.layoutOptions === "object") Object.assign(o, opts.layoutOptions);
    return o;
  }

  function groupPadding() {
    return "[top=" + GROUP_TOP + ",left=" + GROUP_PAD + ",bottom=" + GROUP_PAD + ",right=" + GROUP_PAD + "]";
  }

  /** Smallest group that fully contains the box (by geometry), or null. */
  function containingGroup(boxes, box) {
    if (!hasPos(box)) return null;
    let best = null;
    for (const g of boxes) {
      if (g === box || !isGroup(g) || !hasPos(g)) continue;
      const inside = box.x >= g.x - 1 && box.y >= g.y - 1 &&
        box.x + (box.w || 0) <= g.x + (g.w || 0) + 1 && box.y + (box.h || 0) <= g.y + (g.h || 0) + 1;
      if (inside && (!best || area(g) < area(best))) best = g;
    }
    return best;
  }

  function touchesBox(box, x, y) {
    const t = 14;
    if (!hasPos(box)) return false;
    const near = x >= box.x - t && x <= box.x + (box.w || 0) + t && y >= box.y - t && y <= box.y + (box.h || 0) + t;
    if (!near || !isGroup(box)) return near;
    return !(x > box.x + t && x < box.x + (box.w || 0) - t && y > box.y + t && y < box.y + (box.h || 0) - t);
  }

  function ownerAt(boxes, x, y) {
    let best = null;
    for (const b of boxes) if (touchesBox(b, x, y) && (!best || area(b) < area(best))) best = b;
    return best;
  }

  // ---------- (b) existing items[] -> ELK graph ----------
  /**
   * @returns {{graph: object, boxesById: Map, arrows: object[], loose: object[], parentOf: Map}}
   */
  function itemsToGraph(items, opts) {
    const boxes = items.filter(isBox);
    const byId = new Map();
    boxes.forEach((b, i) => { if (!b.id) b.id = "elk_box_" + (i + 1); byId.set(String(b.id), b); });

    const parentOf = new Map();
    // groups may list their members: { id: "vpc", shape: "group", children: ["api", "worker"] }
    const listedParent = new Map();
    for (const g of boxes) {
      if (!isGroup(g) || !Array.isArray(g.children)) continue;
      for (const c of g.children) {
        const cid = c && typeof c === "object" ? c.id : c;
        if (cid != null && byId.has(String(cid)) && String(cid) !== String(g.id)) listedParent.set(String(cid), String(g.id));
      }
    }
    for (const b of boxes) {
      let p = null;
      const named = b.parentId != null ? b.parentId : b.parent;
      if (named != null && byId.has(String(named)) && byId.get(String(named)) !== b) p = byId.get(String(named));
      else if (listedParent.has(String(b.id))) p = byId.get(listedParent.get(String(b.id)));
      else p = containingGroup(boxes, b);
      parentOf.set(String(b.id), p ? String(p.id) : null);
    }
    // guard against parent loops
    for (const id of parentOf.keys()) {
      const seen = new Set([id]);
      let p = parentOf.get(id);
      while (p) {
        if (seen.has(p)) { parentOf.set(id, null); break; }
        seen.add(p);
        p = parentOf.get(p);
      }
    }

    const nodes = new Map();
    for (const b of boxes) {
      const n = { id: String(b.id), width: num(b.w) && b.w > 0 ? b.w : 180, height: num(b.h) && b.h > 0 ? b.h : 70 };
      if (isGroup(b)) { n.children = []; n.layoutOptions = { "elk.padding": groupPadding() }; }
      nodes.set(String(b.id), n);
    }
    const graph = { id: "root", layoutOptions: layoutOptions(opts), children: [], edges: [] };
    for (const b of boxes) {
      const p = parentOf.get(String(b.id));
      const n = nodes.get(String(b.id));
      if (p && nodes.get(p)) {
        const pn = nodes.get(p);
        if (!pn.children) pn.children = [];
        pn.children.push(n);
      } else graph.children.push(n);
    }

    const arrows = [];
    const loose = [];
    for (const it of items) {
      if (isBox(it)) continue;
      if (it.kind !== "arrow") { loose.push(it); continue; }
      let from = it.fromId && byId.has(String(it.fromId)) ? String(it.fromId) : null;
      let to = it.toId && byId.has(String(it.toId)) ? String(it.toId) : null;
      if (!from && num(it.x1) && num(it.y1)) { const o = ownerAt(boxes, it.x1, it.y1); if (o) from = String(o.id); }
      if (!to && num(it.x2) && num(it.y2)) { const o = ownerAt(boxes, it.x2, it.y2); if (o) to = String(o.id); }
      if (from && to && from !== to) arrows.push({ item: it, from, to });
      else loose.push(it); // an arrow that is not tied to two boxes keeps its place
    }
    arrows.forEach((a, i) => {
      graph.edges.push({ id: "elk_edge_" + i, sources: [a.from], targets: [a.to] });
    });
    return { graph, boxesById: byId, arrows, loose, parentOf };
  }

  // ---------- (a) declarative ELK graph -> ELK graph + item templates ----------
  const NODE_META = ["label", "color", "borderColor", "fillColor", "notes", "stepNum", "shape", "icon", "docLink", "uml"];
  const EDGE_META = ["label", "color", "lineStyle", "stepNum", "notes"];

  function declarativeToGraph(decl, opts) {
    const graph = { id: "root", layoutOptions: layoutOptions(opts), children: [], edges: [] };
    if (decl.layoutOptions && typeof decl.layoutOptions === "object") Object.assign(graph.layoutOptions, decl.layoutOptions);
    const templates = new Map(); // id -> item template
    const edgeTemplates = [];
    const ids = new Set();

    function walk(children, out) {
      for (const c of children || []) {
        if (!c || typeof c !== "object") continue;
        const id = String(c.id != null ? c.id : "n" + (ids.size + 1));
        ids.add(id);
        const kids = Array.isArray(c.children) ? c.children : [];
        const shape = c.shape || (kids.length ? "group" : "rect");
        const n = {
          id,
          width: num(c.width) ? c.width : (num(c.w) ? c.w : (shape === "group" ? 300 : 220)),
          height: num(c.height) ? c.height : (num(c.h) ? c.h : (shape === "group" ? 160 : 80))
        };
        if (kids.length || shape === "group") { n.children = []; n.layoutOptions = { "elk.padding": groupPadding() }; }
        const item = { id, kind: "box", shape };
        for (const k of NODE_META) if (c[k] !== undefined) item[k] = clone(c[k]);
        if (c.color === undefined) item.color = "ink";
        if (item.label === undefined) item.label = "";
        templates.set(id, item);
        out.push(n);
        if (kids.length) walk(kids, n.children);
        for (const e of c.edges || []) addEdge(e);
      }
    }
    function addEdge(e) {
      if (!e || !Array.isArray(e.sources) || !Array.isArray(e.targets) || !e.sources.length || !e.targets.length) return;
      const id = "elk_edge_" + edgeTemplates.length;
      graph.edges.push({ id, sources: [String(e.sources[0])], targets: [String(e.targets[0])] });
      const item = { id: e.id != null ? String(e.id) : "elk_arrow_" + (edgeTemplates.length + 1), kind: "arrow",
        fromId: String(e.sources[0]), toId: String(e.targets[0]), color: "ink", lineStyle: "solid", label: "" };
      for (const k of EDGE_META) if (e[k] !== undefined) item[k] = clone(e[k]);
      edgeTemplates.push(item);
    }
    walk(decl.children, graph.children);
    for (const e of decl.edges || []) addEdge(e);
    // drop edges that point at unknown nodes
    const keep = [];
    const keepTpl = [];
    graph.edges.forEach((e, i) => {
      if (ids.has(e.sources[0]) && ids.has(e.targets[0])) { keep.push(e); keepTpl.push(edgeTemplates[i]); }
    });
    graph.edges = keep;
    return { graph, templates, edgeTemplates: keepTpl };
  }

  // ---------- ELK output -> absolute coordinates ----------
  /** Walk laid-out graph; fill pos (node id -> {x,y,w,h}) and edges (edge id -> section in absolute coords). */
  /** Absolute top-left of every node, plus the root at (0, 0). */
  function nodeOrigins(laid, offsetX, offsetY, origins) {
    origins.set(String(laid.id), { x: offsetX, y: offsetY });
    for (const n of laid.children || []) nodeOrigins(n, offsetX + (n.x || 0), offsetY + (n.y || 0), origins);
  }

  function collect(laid, offsetX, offsetY, pos, edges) {
    // An edge section is relative to the edge container (the lowest group holding both ends), not to where it is listed.
    const origins = new Map();
    nodeOrigins(laid, offsetX, offsetY, origins);
    collectInto(laid, offsetX, offsetY, pos, edges, origins);
  }

  function collectInto(laid, offsetX, offsetY, pos, edges, origins) {
    for (const n of laid.children || []) {
      const ax = offsetX + (n.x || 0), ay = offsetY + (n.y || 0);
      pos.set(String(n.id), { x: ax, y: ay, w: n.width, h: n.height });
      collectInto(n, ax, ay, pos, edges, origins);
    }
    for (const e of laid.edges || []) {
      const s = e.sections && e.sections[0];
      if (!s) continue;
      const base = (e.container != null && origins.get(String(e.container))) || { x: offsetX, y: offsetY };
      const shift = p => ({ x: p.x + base.x, y: p.y + base.y });
      edges.set(String(e.id), {
        start: shift(s.startPoint),
        end: shift(s.endPoint),
        bends: (s.bendPoints || []).map(shift)
      });
    }
  }

  function round(v) { return Math.round(v * 10) / 10; }

  function applyEdge(arrow, sec) {
    arrow.x1 = round(sec.start.x); arrow.y1 = round(sec.start.y);
    arrow.x2 = round(sec.end.x); arrow.y2 = round(sec.end.y);
    delete arrow.cx; delete arrow.cy; // a curve control point from the old position no longer fits
    if (sec.bends.length) arrow.via = sec.bends.map(p => ({ x: round(p.x), y: round(p.y) }));
    else delete arrow.via;
  }

  /** Move loose items (stickies, text, unattached arrows) to a row under the diagram. */
  function placeLooseBelow(loose, bounds) {
    let x = bounds.x1;
    const y = bounds.y2 + STICKY_GAP;
    for (const it of loose) {
      if (it.kind === "arrow" || it.kind === "stroke") continue; // free lines keep their place
      const w = num(it.w) ? it.w : 200, h = num(it.h) ? it.h : 120;
      if (x > bounds.x1 && x + w > bounds.x1 + Math.max(bounds.x2 - bounds.x1, 900)) { x = bounds.x1; }
      it.x = round(x); it.y = round(it._elkRowY != null ? it._elkRowY : y);
      delete it._elkRowY;
      x += w + 24;
    }
  }

  function boundsOfBoxes(list) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const b of list) {
      if (!hasPos(b)) continue;
      x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y);
      x2 = Math.max(x2, b.x + (b.w || 0)); y2 = Math.max(y2, b.y + (b.h || 0));
    }
    if (!isFinite(x1)) return { x1: MARGIN, y1: MARGIN, x2: MARGIN, y2: MARGIN };
    return { x1, y1, x2, y2 };
  }

  // ---------- public: layout existing items ----------
  async function layoutItems(items, opts) {
    opts = opts || {};
    const src = clone(items || []);
    const model = itemsToGraph(src, opts);
    if (!model.boxesById.size) return src;
    const elk = await getElk();
    const laid = await elk.layout(model.graph);
    const pos = new Map(), edges = new Map();
    collect(laid, 0, 0, pos, edges);

    const before = boundsOfBoxes(src.filter(isBox));
    const originX = opts.keepOrigin === false ? MARGIN : before.x1;
    const originY = opts.keepOrigin === false ? MARGIN : before.y1;
    // laid coordinates start at the root padding (12); shift so the diagram starts at the origin
    let minX = Infinity, minY = Infinity;
    for (const p of pos.values()) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); }
    const dx = originX - (isFinite(minX) ? minX : 0), dy = originY - (isFinite(minY) ? minY : 0);

    for (const [id, b] of model.boxesById) {
      const p = pos.get(id);
      if (!p) continue;
      b.x = round(p.x + dx); b.y = round(p.y + dy);
      b.w = round(p.w); b.h = round(p.h);
    }
    model.arrows.forEach((a, i) => {
      const sec = edges.get("elk_edge_" + i);
      if (!sec) return;
      applyEdge(a.item, { start: { x: sec.start.x + dx, y: sec.start.y + dy }, end: { x: sec.end.x + dx, y: sec.end.y + dy },
        bends: sec.bends.map(p => ({ x: p.x + dx, y: p.y + dy })) });
      a.item.fromId = a.from; a.item.toId = a.to;
    });
    const notes = model.loose.filter(it => it.kind !== "arrow" && it.kind !== "stroke");
    if (notes.length && opts.moveNotes !== false) placeLooseBelow(notes, boundsOfBoxes(src.filter(isBox)));
    return src;
  }

  // ---------- public: layout a declarative graph ----------
  async function layoutGraph(decl, opts) {
    opts = opts || {};
    const model = declarativeToGraph(decl || {}, opts);
    const elk = await getElk();
    const laid = await elk.layout(model.graph);
    const pos = new Map(), edges = new Map();
    collect(laid, 0, 0, pos, edges);
    let minX = Infinity, minY = Infinity;
    for (const p of pos.values()) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); }
    const dx = MARGIN - (isFinite(minX) ? minX : 0), dy = MARGIN - (isFinite(minY) ? minY : 0);
    const out = [];
    for (const [id, tpl] of model.templates) {
      const p = pos.get(id);
      if (!p) continue;
      out.push(Object.assign({}, tpl, { x: round(p.x + dx), y: round(p.y + dy), w: round(p.w), h: round(p.h) }));
    }
    model.edgeTemplates.forEach((tpl, i) => {
      const sec = edges.get("elk_edge_" + i);
      const a = Object.assign({}, tpl);
      if (sec) applyEdge(a, { start: { x: sec.start.x + dx, y: sec.start.y + dy }, end: { x: sec.end.x + dx, y: sec.end.y + dy },
        bends: sec.bends.map(p => ({ x: p.x + dx, y: p.y + dy })) });
      out.push(a);
    });
    return out;
  }

  // ---------- page-level autoLayout on load ----------
  function declarativeGraphOf(page) {
    if (!page || typeof page !== "object") return null;
    if (page.elkGraph && typeof page.elkGraph === "object") return page.elkGraph;
    const al = page.autoLayout;
    if (al && typeof al === "object" && al.graph && typeof al.graph === "object") return al.graph;
    if (al && typeof al === "object" && Array.isArray(al.children)) return al;
    return null;
  }

  function optionsOf(page) {
    const al = page && page.autoLayout;
    if (!al || typeof al !== "object") return {};
    return { algorithm: al.algorithm, direction: al.direction, layoutOptions: al.layoutOptions };
  }

  /**
   * Decide whether a freshly loaded page should be laid out automatically.
   * Only pages that opt in with "autoLayout" or "elkGraph" are considered, and only when
   * autoLayout.applied is not true and the boxes have no coordinates yet (or items is empty).
   */
  function shouldAutoLayout(page) {
    if (!page || typeof page !== "object") return false;
    const al = page.autoLayout;
    const decl = declarativeGraphOf(page);
    if (!al && !decl) return false;
    if (al && typeof al === "object" && al.applied === true) return false;
    if (al && typeof al === "object" && al.engine && String(al.engine).toLowerCase() !== "elk") return false;
    const items = Array.isArray(page.items) ? page.items : [];
    const boxes = items.filter(isBox);
    if (decl && !boxes.length) return true;
    if (!boxes.length) return false;
    return boxes.some(b => !hasPos(b));
  }

  async function autoLayoutPage(page) {
    const opts = optionsOf(page);
    const decl = declarativeGraphOf(page);
    const items = Array.isArray(page.items) ? page.items : [];
    if (decl && !items.filter(isBox).length) {
      const laid = await layoutGraph(decl, opts);
      const others = items.filter(it => !isBox(it) && it.kind !== "arrow");
      if (others.length) placeLooseBelow(others, boundsOfBoxes(laid.filter(isBox)));
      return laid.concat(others);
    }
    return layoutItems(items, opts);
  }

  // ---------- host bridge + toolbar ----------
  const host = () => root.__sketchpadElkHost || null;

  function status(msg) {
    const h = host();
    if (h && h.status) h.status(msg);
  }

  async function afterPageLoaded(page, pid) {
    if (!shouldAutoLayout(page)) return false;
    const h = host();
    if (!h) return false;
    try {
      const next = await autoLayoutPage(page);
      if (h.getPageId && h.getPageId() !== pid) return false; // user moved to another page meanwhile
      h.replaceItems(next, { recordUndo: false, save: true, fit: true });
      status("Auto-layout applied");
      return true;
    } catch (err) {
      console.warn("Sketchpad ELK auto-layout skipped:", err);
      status("Auto-layout could not run: " + (err && err.message ? err.message : err));
      return false;
    }
  }

  let busy = false;
  async function runOnCurrentPage(algorithm) {
    const h = host();
    if (!h || busy) return false;
    const items = h.getItems();
    if (!items || !items.filter(isBox).length) { status("Nothing to lay out on this page"); return false; }
    busy = true;
    try {
      const next = await layoutItems(items, { algorithm });
      h.replaceItems(next, { recordUndo: true, save: true, fit: true });
      status("Auto-layout (" + (algorithm || "layered") + ") applied. Undo puts it back.");
      return true;
    } catch (err) {
      console.warn("Sketchpad ELK layout failed:", err);
      status("Auto-layout failed: " + (err && err.message ? err.message : err));
      return false;
    } finally {
      busy = false;
    }
  }

  function addToolbar() {
    if (typeof document === "undefined" || document.getElementById("elkLayoutBtn")) return;
    const undo = document.getElementById("undoBtn");
    const group = undo ? undo.parentElement : document.querySelector(".toolbar .btn-group");
    if (!group) return;
    const sel = document.createElement("select");
    sel.id = "elkLayoutSelect";
    sel.className = "btn";
    sel.title = "Layout style for Auto-Layout";
    sel.setAttribute("aria-label", "Layout style for Auto-Layout");
    sel.innerHTML = '<option value="layered">Layered</option><option value="tree">Tree</option><option value="radial">Radial</option>';
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "elkLayoutBtn";
    btn.className = "btn";
    btn.textContent = "Auto-Layout";
    btn.title = "Arrange the boxes and arrows on this page automatically (Undo puts it back)";
    btn.addEventListener("click", () => runOnCurrentPage(sel.value));
    group.insertBefore(sel, undo || null);
    group.insertBefore(btn, undo || null);
  }

  root.SketchpadElkLayout = {
    layoutItems,
    layoutGraph,
    itemsToGraph,
    shouldAutoLayout,
    autoLayoutPage,
    afterPageLoaded,
    runOnCurrentPage,
    loadElk
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addToolbar);
    else addToolbar();
  }
})(typeof window !== "undefined" ? window : globalThis);
