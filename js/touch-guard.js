/*
 * touch-guard.js
 * One job: decide whether a finger on the board means "draw", so that scrolling and zooming on a phone never leave lines.
 * It holds no drawing code and never changes the board; the app asks it questions. No AI tokens are used.
 *
 * What the app asks:
 *   startMode()              which tool is on when the page opens: "pan" on a phone or tablet, "draw" with a mouse
 *   otherFingers()           is another finger down outside the board? (a pinch with one finger beside the board)
 *   strokeDrawn(ms, now)     tells the guard that a finger stroke was just added, and how long it took
 *   wasPinchStart(now)       two fingers just landed: was the last stroke only the first touch of this pinch?
 *
 * TO TUNE THE FEEL, change only these numbers (milliseconds).
 */
(function () {
  "use strict";

  const QUICK_STROKE = 300; // a real drawing stroke usually takes longer than this
  const PINCH_SOON = 350;   // two fingers this soon after a quick stroke mean the user wanted to zoom

  let lastStroke = null;    // { ms, at } of the newest finger stroke
  const outside = new Set(); // ids of the fingers that are down outside the board

  // A laptop with a touch screen still has a mouse as its main pointer, so it keeps starting in Draw.
  function startMode(matches) {
    const ask = matches || (q => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(q).matches);
    return ask("(pointer: coarse)") ? "pan" : "draw";
  }

  function strokeDrawn(ms, now) { lastStroke = { ms, at: now }; }

  // Answers yes at most once for each stroke, so one pinch can never remove two strokes.
  function wasPinchStart(now) {
    const s = lastStroke;
    lastStroke = null;
    return !!s && s.ms <= QUICK_STROKE && now - s.at <= PINCH_SOON;
  }

  // Follows the fingers outside the board. onSecondFinger runs when one lands there.
  function watch(canvas, onSecondFinger) {
    // The board moves itself. Without this the browser also counts a quick swipe as a scroll and ignores the next tap on a button.
    canvas.addEventListener("touchmove", e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    window.addEventListener("pointerdown", e => {
      if (e.pointerType !== "touch" || e.target === canvas) return;
      outside.add(e.pointerId);
      onSecondFinger();
    }, true);
    ["pointerup", "pointercancel"].forEach(type => window.addEventListener(type, e => outside.delete(e.pointerId), true));
  }
  function otherFingers() { return outside.size > 0; }

  const TouchGuard = { startMode, strokeDrawn, wasPinchStart, watch, otherFingers };
  if (typeof module !== "undefined") module.exports = TouchGuard;
  else window.TouchGuard = TouchGuard;
})();
