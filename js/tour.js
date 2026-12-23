/*
 * tour.js
 * One job: the tutor. The "Tour" button explains the open page stop by stop: it speaks, shows the words, and lights up the
 * shape it is talking about. The words come from js/tour-script.js. It changes nothing on the board.
 *
 * It uses the voice of the device (speechSynthesis): no AI, no tokens, no network after the note is loaded.
 * window.__sketchpadTour (in index.html) gives the shapes, the page and the view.
 */
(function () {
  "use strict";

  const board = window.__sketchpadTour;
  const toolbar = document.querySelector(".toolbar");
  const app = document.querySelector(".app");
  if (!board || !toolbar || !window.TourScript) return;

  const style = document.createElement("style");
  style.textContent =
    ".tour-bar{position:fixed;z-index:1200;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));max-width:720px;margin:0 auto;" +
    "padding:10px;border-radius:14px;border:2px solid #E07B10;background:var(--bg-elevated);color:var(--text-primary);box-shadow:0 10px 30px rgba(0,0,0,.45)}" +
    ".tour-bar[hidden]{display:none}.tour-say{max-height:22vh;overflow-y:auto;font-size:15px;line-height:1.45;margin-bottom:8px}" +
    ".tour-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.tour-row .btn,.tour-row select{min-height:44px;padding:4px 12px}" +
    ".tour-pos{margin-left:auto;font-size:12px;color:var(--text-tertiary)}";
  document.head.appendChild(style);

  const button = (text, name) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn";
    b.textContent = text;
    b.title = name || text;
    return b;
  };
  const startBtn = button("▶ Tour", "The tutor explains this page, step by step");
  startBtn.id = "tourBtn";
  startBtn.style.borderColor = "#E07B10";
  toolbar.prepend(startBtn);

  const bar = document.createElement("div"), say = document.createElement("div"), row = document.createElement("div");
  bar.className = "tour-bar";
  bar.hidden = true;
  say.className = "tour-say";
  say.setAttribute("aria-live", "polite");
  row.className = "tour-row";
  const back = button("⏮ Back"), play = button("⏸ Pause"), next = button("Next ⏭"), mute = button("🔊", "Voice on or off");
  const end = button("✕ End"), pos = document.createElement("span"), speed = document.createElement("select");
  speed.className = "btn";
  speed.title = "Speed";
  speed.innerHTML = '<option value="0.8">Slow</option><option value="1" selected>Normal</option><option value="1.2">Fast</option>';
  pos.className = "tour-pos";
  row.append(back, play, next, speed, mute, end, pos);
  bar.append(say, row);
  app.appendChild(bar);

  let stops = [], at = 0, paused = false, muted = false, finished = false, run = 0, timer = null, pageId = null, view = null, wake = null;

  const canSpeak = () => !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
  // Every new stop, pause or end makes a new "run", so that late events of the voice before it are ignored.
  function silence() {
    run++;
    clearTimeout(timer);
    if (canSpeak()) window.speechSynthesis.cancel();
  }
  // Says the pieces one after the other. A timer moves on where the device has no voice or never reports the end.
  function speak(parts, i, mine, done) {
    if (mine !== run) return;
    if (i >= parts.length) return done();
    let moved = false;
    const go = () => { if (moved || mine !== run) return; moved = true; clearTimeout(timer); speak(parts, i + 1, mine, done); };
    const reading = parts[i].split(/\s+/).length * 420 / +speed.value + 900;
    if (muted || !canSpeak()) { timer = setTimeout(go, reading); return; }
    const u = new SpeechSynthesisUtterance(parts[i]);
    u.lang = "en-IN";
    u.rate = +speed.value;
    u.onend = go;
    // the microphone or another reader stopped the voice: wait for Resume, do not run ahead silently
    u.onerror = e => { if (mine === run && /interrupted|canceled|not-allowed/.test(e.error)) pause(true); else go(); };
    window.speechSynthesis.speak(u);
    timer = setTimeout(() => { if (mine !== run) return; window.speechSynthesis.cancel(); go(); }, reading * 2 + 4000);
  }

  function show() {
    const stop = stops[at];
    say.textContent = stop.say;
    say.scrollTop = 0;
    pos.textContent = "Stop " + (at + 1) + " of " + stops.length;
    back.disabled = at === 0;
    play.textContent = finished ? "↻ Replay" : paused ? "▶ Resume" : "⏸ Pause";
    board.highlight(stop.ids, bar.offsetHeight);
  }
  function goTo(i) {
    if (board.pageId() !== pageId) return stopTour(false);
    silence();
    finished = false;
    at = Math.max(0, Math.min(stops.length - 1, i));
    show();
    if (paused) return;
    const mine = run;
    speak(window.TourScript.pieces(stops[at].say), 0, mine, () => {
      if (at === stops.length - 1) { finished = true; show(); return; }
      timer = setTimeout(() => { if (mine === run) goTo(at + 1); }, 600);
    });
  }
  function pause(on) {
    paused = on;
    if (on) { silence(); show(); } else goTo(at);
  }

  async function keepScreenOn() {
    try { wake = navigator.wakeLock ? await navigator.wakeLock.request("screen") : null; } catch (_) { wake = null; }
  }
  async function noteOf(id) {
    try {
      const response = await fetch("/api/page-doc?page=" + encodeURIComponent(id), { cache: "no-store" });
      return response.ok ? (await response.json()).content || "" : "";
    } catch (_) { return ""; }
  }

  async function startTour() {
    if (!bar.hidden) return;
    // Phones only allow speech that starts with a tap, so speak once now, before waiting for the note.
    if (canSpeak()) { window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(" ")); }
    pageId = board.pageId();
    view = board.saveView();
    stops = [{ ids: [], say: "Loading the note of this page…" }];
    at = 0; paused = true; finished = false;
    bar.hidden = false;
    board.closeMenu();
    show();
    const note = await noteOf(pageId);
    if (bar.hidden || board.pageId() !== pageId) return;
    const built = window.TourScript.build(board.items(), note, board.pageName());
    if (!built.length) { say.textContent = "There is nothing to explain on this page yet. Add boxes, or a note."; return; }
    stops = built;
    paused = false;
    keepScreenOn();
    goTo(0);
  }
  function stopTour(restore) {
    silence();
    bar.hidden = true;
    stops = [];
    if (wake) { wake.release().catch(() => {}); wake = null; }
    board.highlight([], 0);
    if (restore && view) board.restoreView(view);
    view = null;
  }

  startBtn.addEventListener("click", startTour);
  end.addEventListener("click", () => stopTour(true));
  next.addEventListener("click", () => goTo(at + 1));
  back.addEventListener("click", () => goTo(at - 1));
  play.addEventListener("click", () => {
    if (finished) { paused = false; goTo(0); } else pause(!paused);
  });
  mute.addEventListener("click", () => { muted = !muted; mute.textContent = muted ? "🔇" : "🔊"; if (!paused && !finished) goTo(at); });
  speed.addEventListener("change", () => { if (!paused && !finished) goTo(at); });
  // Another page was opened: the tour belongs to the old one.
  setInterval(() => { if (!bar.hidden && board.pageId() !== pageId) stopTour(false); }, 700);
  window.addEventListener("pagehide", () => { if (!bar.hidden) silence(); });
})();
