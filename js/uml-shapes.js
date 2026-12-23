/*
 * uml-shapes.js - the UML shapes of the Shapes menu, mainly for sequence diagrams.
 *
 * A UML shape is an ordinary box with one extra field, `uml`: "actor", "lifeline", "activation",
 * "component", "note" or "frame" (loop / alt). Moving, resizing, colours and undo work as for any box.
 * A copy of the app without this file shows it as a plain box (the frame as a section) with its name.
 *
 * Messages are the app's own arrows (select one and choose Dashed for a return).
 * So that arrows can be drawn from and to a lifeline, only the head of an actor or lifeline takes
 * a tap; its dashed line does not. A frame takes a tap on its border or title only.
 *
 * It draws and measures; it never changes the board. No AI tokens are used.
 */
(function (root) {
  "use strict";

  const SIZES = {
    actor:      { w: 100, h: 300 },
    lifeline:   { w: 130, h: 300 },
    activation: { w: 40,  h: 90 },
    component:  { w: 160, h: 70 },
    note:       { w: 150, h: 80 },
    frame:      { w: 420, h: 220 },
  };
  const HEAD = 44;        // height of a lifeline's name box
  const ACTOR_HEAD = 74;  // height of the figure and its name
  const BAR = 14;         // width of an activation bar, also when its box is wider
  const TAB = 28;         // height of a frame's title tab

  // Where the name of the shape is written.
  function labelCenter(it) {
    const ox = it.labelOffsetX || 0, oy = it.labelOffsetY || 0;
    if (it.uml === "frame") return { x: it.x + 10 + ox, y: it.y + 15 + oy, align: "left" };
    const dy = it.uml === "lifeline" ? HEAD / 2 : it.uml === "actor" ? 62 : it.h / 2;
    return { x: it.x + it.w / 2 + ox, y: it.y + dy + oy, align: "center" };
  }

  // True when a tap at (px, py) means this shape. tol is the reach around a frame's border.
  function hit(it, px, py, tol) {
    const cx = it.x + it.w / 2;
    const within = (x1, y1, x2, y2) => px >= x1 && px <= x2 && py >= y1 && py <= y2;
    if (it.uml === "lifeline") return within(it.x, it.y, it.x + it.w, it.y + HEAD);
    if (it.uml === "actor") return within(cx - Math.min(it.w / 2, 45), it.y, cx + Math.min(it.w / 2, 45), it.y + ACTOR_HEAD);
    if (it.uml === "activation") return within(cx - BAR, it.y, cx + BAR, it.y + it.h);
    if (it.uml === "frame") {
      if (!within(it.x - tol, it.y - tol, it.x + it.w + tol, it.y + it.h + tol)) return false;
      const nearBorder = !within(it.x + tol, it.y + tol, it.x + it.w - tol, it.y + it.h - tol);
      return nearBorder || within(it.x, it.y, it.x + Math.min(it.w, 180), it.y + TAB);
    }
    return within(it.x, it.y, it.x + it.w, it.y + it.h);
  }

  function line(c, points) {
    c.beginPath();
    points.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.stroke();
  }
  function panel(c, x, y, w, h) {
    c.beginPath();
    c.rect(x, y, w, h);
    c.fill();
    c.stroke();
  }

  // The name, centred (or from the left) on the label point. Lines that do not fit maxW are wrapped.
  function write(c, it, style) {
    const text = (it.label || "").trim();
    const at = labelCenter(it);
    c.font = "600 14px system-ui, -apple-system, sans-serif";
    c.textAlign = at.align;
    c.textBaseline = "middle";
    c.fillStyle = text ? style.text : style.hint;
    const lines = style.wrap(c, text || "Tap to label", Math.max(40, it.uml === "frame" ? it.w - 20 : it.w - 12));
    lines.forEach((l, i) => c.fillText(l, at.x, at.y + (i - (lines.length - 1) / 2) * 18));
    return Math.max(...lines.map(l => c.measureText(l).width));
  }

  // style: { stroke, fill (null = no fill asked), panel, text, hint, width, editing, wrap(c, text, maxWidth) }
  function draw(c, it, style) {
    const x = it.x, y = it.y, w = it.w, h = it.h, cx = x + w / 2;
    c.save();
    c.strokeStyle = style.stroke;
    c.fillStyle = style.fill || style.panel;
    c.lineWidth = style.width;
    c.lineJoin = "round";

    if (it.uml === "lifeline" || it.uml === "actor") {
      const top = it.uml === "lifeline" ? HEAD : ACTOR_HEAD;
      c.setLineDash([6, 6]);
      line(c, [[cx, y + top], [cx, y + h]]);
      c.setLineDash([]);
      if (it.uml === "lifeline") panel(c, x, y, w, HEAD);
      else {
        c.beginPath();
        c.arc(cx, y + 11, 9, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        line(c, [[cx, y + 20], [cx, y + 37]]);
        line(c, [[cx - 14, y + 27], [cx + 14, y + 27]]);
        line(c, [[cx - 12, y + 50], [cx, y + 37], [cx + 12, y + 50]]);
      }
    } else if (it.uml === "activation") {
      panel(c, cx - BAR / 2, y, BAR, h);
    } else if (it.uml === "component") {
      panel(c, x, y, w, h);
      panel(c, x - 8, y + h * 0.2, 16, 10);
      panel(c, x - 8, y + h * 0.6, 16, 10);
    } else if (it.uml === "note") {
      const fold = 16;
      c.beginPath();
      [[x, y], [x + w - fold, y], [x + w, y + fold], [x + w, y + h], [x, y + h]].forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.closePath();
      c.fill();
      c.stroke();
      line(c, [[x + w - fold, y], [x + w - fold, y + fold], [x + w, y + fold]]);
    } else if (it.uml === "frame") {
      if (style.fill) { c.globalAlpha = 0.25; c.fillRect(x, y, w, h); c.globalAlpha = 1; }
      c.strokeRect(x, y, w, h);
    }

    const labelled = it.uml !== "activation" || (it.label || "").trim();
    if (labelled && !style.editing) {
      const textWidth = write(c, it, style);
      if (it.uml === "frame" && !(it.labelOffsetX || it.labelOffsetY)) {
        const tw = Math.min(w, textWidth + 20);
        line(c, [[x + tw + 8, y], [x + tw + 8, y + TAB - 9], [x + tw - 2, y + TAB], [x, y + TAB]]);
      }
    }
    c.restore();
  }

  const api = { SIZES, labelCenter, hit, draw };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.UmlShapes = api;
})(typeof window !== "undefined" ? window : globalThis);
