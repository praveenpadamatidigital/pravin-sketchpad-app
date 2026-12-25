/*
 * rich-text.js
 * One job: show a model's reply with headings, bold, lists, tables, code and simple coloured flow diagrams.
 * Everything is built with textContent, never innerHTML: the reply is not trusted.
 *
 * A diagram is a ```flow (or ```mermaid) block with one arrow per line:  Browser -> API: question
 * or  A[Browser] -->|question| B[API]. A block with any other line is shown as code.
 */
(function () {
  "use strict";

  // ---------- Pure parts, tested in Node ----------
  function blocks(text) {
    const lines = String(text).replace(/\r/g, "").split("\n"), out = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i], fence = line.match(/^\s*```\s*(\w*)/);
      if (fence) {
        const body = [];
        while (++i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i]);
        const graph = /^(flow|mermaid)$/i.test(fence[1]) ? flow(body) : null;
        out.push(graph ? { type: "flow", graph } : { type: "code", text: body.join("\n") });
      } else if (/^#{1,4}\s/.test(line)) out.push({ type: "heading", text: line.replace(/^#+\s*/, "") });
      else if (/^\s*\|.*\|\s*$/.test(line)) {
        const rows = [];
        for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++)
          if (!/^[\s|:-]+$/.test(lines[i])) rows.push(lines[i].trim().slice(1, -1).split("|").map(c => c.trim()));
        i--;
        out.push({ type: "table", rows });
      } else if (/^\s*([-*•]|\d+\.)\s+/.test(line)) {
        const last = out[out.length - 1], ordered = /^\s*\d/.test(line), item = line.replace(/^\s*([-*•]|\d+\.)\s+/, "");
        if (last && last.type === "list" && last.ordered === ordered) last.items.push(item);
        else out.push({ type: "list", ordered, items: [item] });
      } else if (line.trim()) out.push({ type: "text", text: line });
    }
    return out;
  }

  function flow(lines) {
    const nodes = [], edges = [], known = new Map();
    const node = raw => {
      const m = raw.trim().match(/^([\w.-]+)\s*[[({]+\s*"?([^"\])}]*)"?\s*[\])}]+$/);
      const id = m ? m[1] : raw.trim();
      if (!known.has(id)) { known.set(id, nodes.length); nodes.push({ label: m ? m[2] : id }); }
      else if (m) nodes[known.get(id)].label = m[2];
      return known.get(id);
    };
    for (const line of lines) {
      if (!line.trim() || /^\s*(%%|(graph|flowchart)\s+\w+\s*;?\s*$)/i.test(line)) continue;
      const m = line.trim().replace(/;$/, "").match(/^(.+?)\s*(?:-->|->|→|==>)\s*(?:\|([^|]*)\|\s*)?(.+?)(?:\s*:\s*([^\])}]+))?$/);
      if (!m || /-->|->|→/.test(m[3])) return null;
      edges.push({ from: node(m[1]), to: node(m[3]), label: (m[2] || m[4] || "").trim() });
    }
    if (!edges.length || nodes.length > 14) return null;
    // a node sits one row under the lowest node that points to it; the limit on rounds ends loops
    nodes.forEach(n => { n.row = 0; });
    for (let round = 0; round < nodes.length; round++)
      edges.forEach(e => { if (e.from < e.to && nodes[e.to].row <= nodes[e.from].row) nodes[e.to].row = nodes[e.from].row + 1; });
    return { nodes, edges };
  }

  // The words worth reading aloud: not code, not diagrams, not table rules.
  const spoken = text => String(text).replace(/```[\s\S]*?(```|$)/g, " ").replace(/^[\s|:-]+$/gm, "");

  // ---------- Drawing ----------
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const inline = text => String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map(part =>
    part.startsWith("**") ? el("strong", { textContent: part.slice(2, -2) }) : part.startsWith("`") ? el("code", { textContent: part.slice(1, -1) }) : part);
  const COLORS = ["#4f8cff", "#2fbf71", "#f2a33a", "#b07cf7", "#ef6461"];
  const svg = (tag, attrs, text) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  // at most two short lines in a box
  const wrap = label => label.length <= 18 ? [label] : [label.slice(0, label.lastIndexOf(" ", 18) > 0 ? label.lastIndexOf(" ", 18) : 18).trim(), label.slice(label.lastIndexOf(" ", 18) > 0 ? label.lastIndexOf(" ", 18) : 18).trim().slice(0, 20)];

  function diagram({ nodes, edges }) {
    const W = 150, H = 48, GAPX = 24, GAPY = 46, rows = [];
    nodes.forEach(n => (rows[n.row] = rows[n.row] || []).push(n));
    const width = Math.max(...rows.map(r => r.length)) * (W + GAPX) + 60, height = rows.length * (H + GAPY) - GAPY + 8;
    rows.forEach((row, r) => row.forEach((n, i) => { n.x = (width - row.length * (W + GAPX) + GAPX) / 2 + i * (W + GAPX); n.y = 4 + r * (H + GAPY); }));
    const picture = svg("svg", { viewBox: "0 0 " + width + " " + height, width: "100%", role: "img", "aria-label": edges.map(e => nodes[e.from].label + " to " + nodes[e.to].label).join(", ") });
    picture.style.maxWidth = width + "px";
    edges.forEach(e => {
      const a = nodes[e.from], b = nodes[e.to], down = b.y > a.y;
      // forward arrows go straight down; arrows back up loop round the right side
      const [x1, y1, x2, y2] = down ? [a.x + W / 2, a.y + H, b.x + W / 2, b.y] : [a.x + W, a.y + H / 2, b.x + W, b.y + H / 2];
      const bend = Math.max(x1, x2) + 28;
      picture.append(svg("path", { d: down ? "M" + x1 + " " + y1 + "L" + x2 + " " + y2 : "M" + x1 + " " + y1 + "C" + bend + " " + y1 + " " + bend + " " + y2 + " " + x2 + " " + y2, fill: "none", stroke: "#8b9bc4", "stroke-width": 2 }),
        svg("path", { d: down ? "M" + (x2 - 5) + " " + (y2 - 8) + "L" + x2 + " " + y2 + "L" + (x2 + 5) + " " + (y2 - 8) : "M" + (x2 + 8) + " " + (y2 - 5) + "L" + x2 + " " + y2 + "L" + (x2 + 8) + " " + (y2 + 5), fill: "none", stroke: "#8b9bc4", "stroke-width": 2 }));
      if (e.label) picture.append(svg("text", { x: down ? (x1 + x2) / 2 + 6 : bend - 6, y: (y1 + y2) / 2 + 4, "font-size": 11, fill: "currentColor", "text-anchor": down ? "start" : "middle" }, e.label.slice(0, 26)));
    });
    nodes.forEach(n => {
      const color = COLORS[n.row % COLORS.length], words = wrap(n.label);
      picture.append(svg("rect", { x: n.x, y: n.y, width: W, height: H, rx: 10, fill: color, "fill-opacity": 0.18, stroke: color, "stroke-width": 2 }));
      words.forEach((w, i) => picture.append(svg("text", { x: n.x + W / 2, y: n.y + H / 2 + 5 + (i - (words.length - 1) / 2) * 15, "font-size": 13, "font-weight": 700, fill: "currentColor", "text-anchor": "middle" }, w)));
    });
    return picture;
  }

  // code in its own box, with one tap to copy it
  function code(text) {
    const copy = el("button", { type: "button", className: "copy", textContent: "Copy" });
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(text); copy.textContent = "Copied ✓"; } catch (_) { copy.textContent = "Press and hold to copy"; }
      setTimeout(() => { copy.textContent = "Copy"; }, 2000);
    });
    return el("div", { className: "codebox" }, copy, el("pre", { textContent: text }));
  }

  function render(text) {
    return blocks(text).map(b => {
      if (b.type === "heading") return el("h4", {}, ...inline(b.text));
      if (b.type === "list") return el(b.ordered ? "ol" : "ul", {}, ...b.items.map(i => el("li", {}, ...inline(i))));
      if (b.type === "table") return el("div", { className: "wide" }, el("table", {}, ...b.rows.map((row, r) => el("tr", {}, ...row.map(c => el(r ? "td" : "th", {}, ...inline(c)))))));
      if (b.type === "code") return code(b.text);
      if (b.type === "flow") return diagram(b.graph);
      return el("p", {}, ...inline(b.text));
    });
  }

  const CSS = ".rich{white-space:normal}.rich p,.rich ul,.rich ol,.rich pre,.rich .wide,.rich svg{margin:6px 0}.rich p:first-child{margin-top:0}.rich h4{margin:10px 0 4px;color:#E07B10;font-size:1.05em}" +
    ".rich ul,.rich ol{padding-left:20px}.rich strong{color:#f5b453}.rich code,.rich pre{font-family:ui-monospace,monospace;background:rgba(127,140,180,.18);border-radius:6px;padding:1px 4px}.rich pre{padding:8px;overflow-x:auto;white-space:pre}" +
    ".rich .codebox{margin:8px 0;border:1px solid #56628a;border-radius:8px;overflow:hidden}.rich .codebox pre{margin:0;border-radius:0}.rich .copy{display:block;margin-left:auto;min-height:40px;padding:4px 14px;font:inherit;font-weight:700;color:#E07B10;background:none;border:0}.rich .wide{overflow-x:auto}.rich table{border-collapse:collapse}.rich th,.rich td{border:1px solid #56628a;padding:4px 8px;text-align:left}.rich th{background:rgba(79,140,255,.25)}.rich svg{display:block;height:auto}";

  if (typeof module !== "undefined") module.exports = { blocks, flow, spoken };
  else window.RichText = { render, spoken, CSS };
})();
