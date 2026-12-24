/*
 * tour.js
 * One job: the tutor. The "Tour" button explains the open page box by box: it speaks, shows the words, lights the box up,
 * and then waits. Buttons and spoken words drive it: stop, resume, repeat, next, back, "explain 1.3.1", end tour.
 * The words come from js/tour-script.js. It changes nothing on the board.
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
    ".tour-bar[hidden]{display:none}.tour-head{display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:700;color:#E07B10;margin-bottom:4px}" +
    ".tour-say{max-height:22vh;overflow-y:auto;font-size:16px;line-height:1.45;margin-bottom:6px}.tour-hint{font-size:12px;color:var(--text-tertiary);margin-bottom:8px}" +
    ".tour-row{display:flex;gap:6px;margin-top:6px}.tour-row .btn{flex:1;min-height:44px;padding:4px 6px;white-space:nowrap}.tour-row select{min-height:44px}" +
    // the board's own microphone and tool buttons would take the microphone away from the tour, and cover its bar
    ".tour-ask[hidden],.tour-ask [hidden]{display:none}.tour-ask{border-top:1px solid var(--border-strong);margin-top:8px}" +
    ".tour-ask :is(input,select){flex:1;min-width:0;min-height:44px;padding:6px 10px;border-radius:8px;border:1px solid var(--border-strong);background:var(--bg-base);color:var(--text-primary);font-size:16px}" +
    ".tour-ask .tour-row .btn{flex:0 0 auto;min-width:64px}.tour-ask a{color:var(--accent)}" +
    "body.tour-on :is(#voicePageBtn,#voiceTypingBtn,#voiceStatus,#qtFab){display:none !important}";
  document.head.appendChild(style);

  const el = (tag, className) => { const e = document.createElement(tag); if (className) e.className = className; return e; };
  const button = (text, name) => {
    const b = el("button", "btn");
    b.type = "button";
    b.textContent = text;
    b.title = name || text;
    return b;
  };
  const startBtn = button("▶ Tour", "The tutor explains this page, box by box");
  startBtn.id = "tourBtn";
  startBtn.style.borderColor = "#E07B10";
  toolbar.prepend(startBtn);

  const bar = el("div", "tour-bar"), head = el("div", "tour-head"), title = el("span"), pos = el("span");
  const say = el("div", "tour-say"), hint = el("div", "tour-hint"), main = el("div", "tour-row"), more = el("div", "tour-row");
  bar.hidden = true;
  say.setAttribute("aria-live", "polite");
  const back = button("⏮ Back"), play = button("⏸ Stop"), again = button("↻ Repeat"), next = button("Next ⏭");
  const mic = button("🎤 Listening", "Voice commands on or off"), mute = button("🔊", "Voice of the tutor on or off"), end = button("✕ End");
  const speed = el("select", "btn");
  speed.title = "Speed";
  speed.innerHTML = '<option value="0.8">Slow</option><option value="1" selected>Normal</option><option value="1.2">Fast</option>';
  head.append(title, pos);
  main.append(back, play, again, next);
  more.append(mic, speed, mute, end);
  // Ask AI: a question about the box on screen
  const askBtn = button("✨ Ask AI"), panel = el("div", "tour-ask");
  const modelRow = el("div", "tour-row"), keyRow = el("div", "tour-row"), askRow = el("div", "tour-row");
  const modelPick = el("select"), keyBtn = button("Key"), logBtn = button("Chat log"), keyInput = el("input"), keySave = button("Save key");
  const question = el("input"), send = button("Ask"), about = el("div", "tour-hint");
  window.AskAi.models().forEach(m => modelPick.add(new Option(m.label, m.id)));
  modelPick.value = window.AskAi.chosen().id;
  modelPick.title = "AI model";
  keyInput.type = "password";
  keyInput.autocomplete = "off";
  question.placeholder = 'Type a question, or say "ask …"';
  askRow.append(question, send);
  modelRow.append(modelPick, keyBtn, logBtn);
  keyRow.append(keyInput, keySave);
  panel.append(askRow, modelRow, keyRow, about);
  panel.hidden = keyRow.hidden = about.hidden = true;
  more.insertBefore(askBtn, end);
  bar.append(head, say, hint, main, more, panel);
  app.appendChild(bar);

  // stops: the walk through the page. extra: one box asked for by name, told on the side; "resume" goes back to the walk.
  let stops = [], at = 0, extra = null, piece = 0, note = "";
  let state = "idle"; // speaking | waiting (told, waiting for the user) | stopped (cut off by the user) | idle
  let muted = false, run = 0, timer = null, pageId = null, view = null, wake = null;

  const current = () => extra || stops[at];
  const canSpeak = () => !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
  // Every new stop, pause or end makes a new "run", so that late events of the voice before it are ignored.
  function silence() {
    run++;
    clearTimeout(timer);
    if (canSpeak()) window.speechSynthesis.cancel();
  }
  // Says the pieces of the stop one after the other. A timer moves on where the device has no voice or never reports the end.
  function speak(parts, mine) {
    if (mine !== run) return;
    if (piece >= parts.length) { state = "waiting"; piece = 0; show(); return; }
    let moved = false;
    const go = () => { if (moved || mine !== run) return; moved = true; clearTimeout(timer); piece++; speak(parts, mine); };
    const reading = parts[piece].split(/\s+/).length * 420 / +speed.value + 900;
    speaking = parts[piece].toLowerCase();
    if (muted || !canSpeak()) { timer = setTimeout(go, reading); return; }
    const u = new SpeechSynthesisUtterance(parts[piece]);
    u.lang = "en-IN";
    u.rate = +speed.value;
    u.onend = go;
    // another reader stopped the voice: wait for Resume, do not run ahead silently
    u.onerror = e => { if (mine === run && /interrupted|canceled|not-allowed/.test(e.error)) stopSpeaking(); else go(); };
    window.speechSynthesis.speak(u);
    timer = setTimeout(() => { if (mine !== run) return; window.speechSynthesis.cancel(); go(); }, reading * 2 + 4000);
  }
  let speaking = ""; // the words being said now

  // ---------- Ask AI ----------
  let asking = 0; // the question being answered; a newer one, or the end of the tour, drops its answer
  function showKey(open) {
    const m = window.AskAi.chosen(), p = window.AiProviders.PROVIDERS[m.provider];
    keyRow.hidden = about.hidden = !open;
    if (!open) return;
    keyInput.value = "";
    keyInput.placeholder = window.AskAi.hasKey(m.provider) ? "A " + p.name + " key is saved" : "Paste your " + p.name + " key";
    const link = el("a");
    link.href = p.keyPage;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Make a " + p.name + " key";
    about.replaceChildren(p.about + " Each question is sent there with this box's notes. The key stays in this browser. ", link);
  }
  function openAsk(open) {
    panel.hidden = !open;
    showKey(open && !window.AskAi.hasKey(window.AskAi.chosen().provider));
    if (current()) board.highlight(current().ids, bar.offsetHeight);
  }
  async function askAi(text) {
    const q = String(text || "").trim(), about_ = current();
    if (!q || !about_) return;
    const m = window.AskAi.chosen();
    if (!window.AskAi.hasKey(m.provider)) { openAsk(true); hint.textContent = "First paste a key for this service."; return; }
    // a follow-up question is about the box the last answer was about, with that box's notes, not the answer
    const box = about_.box || about_, mine = ++asking;
    silence();
    state = "waiting";
    say.textContent = "Thinking…";
    hint.textContent = m.label;
    question.value = "";
    try {
      const answer = await window.AskAi.ask(
        { page: board.pageName(), box, boxes: stops.map(s => s.name), question: q, earlier: window.AskAi.log(pageId) },
        partial => { if (mine !== asking) throw new Error("dropped"); say.textContent = partial; });
      if (mine !== asking) return;
      window.AskAi.remember(pageId, { q, a: answer, box: box.name, model: m.label, at: new Date().toISOString() });
      extra = { ids: box.ids, name: box.name, say: answer, box, model: m.label };
      tell(0);
    } catch (error) {
      if (mine !== asking) return;
      extra = { ids: box.ids, name: box.name, say: error.message, box, model: m.label };
      state = "waiting";
      show();
    }
  }
  function showLog() {
    const entries = window.AskAi.log(pageId);
    silence();
    state = "waiting";
    say.textContent = entries.length ? "" : "No questions on this page yet.";
    for (const e of entries.slice().reverse()) {
      const q = el("p"), a = el("p");
      q.style.fontWeight = "700";
      q.textContent = (e.box ? e.box + ": " : "") + e.q;
      a.textContent = e.a + " (" + e.model + ")";
      say.append(q, a);
    }
    say.scrollTop = 0;
    hint.textContent = 'Say "repeat" to go back to the box.';
  }

  const numberOf = stop => (stop.ids.length ? board.numberOf(stop.ids[0]) : "");
  function show() {
    const stop = current(), number = numberOf(stop);
    title.textContent = stop.ids.length ? "Box " + number + (stop.name ? " · " + stop.name : "") : "This page";
    pos.textContent = extra ? (extra.model ? "AI" : "asked for") : at + " of " + (stops.length - 1);
    say.textContent = stop.say;
    play.textContent = state === "speaking" ? "⏸ Stop" : "▶ Resume";
    back.disabled = !extra && at === 0;
    const last = !extra && at === stops.length - 1;
    next.disabled = last;
    hint.textContent = state === "speaking" ? 'Say "stop", or tap Stop.'
      : state === "stopped" ? 'Stopped. Say "resume" or "repeat".'
      : extra ? 'Say "resume" to go back to the tour, or "explain" and a number.'
      : last ? 'That was the last box. Say "repeat", "back" or "end tour".'
      : 'Say "next", "repeat", "back", or "explain" and a number.';
    board.highlight(stop.ids, bar.offsetHeight);
  }
  // Tells the current stop, from the sentence "from".
  function tell(from) {
    if (board.pageId() !== pageId) return stopTour(false);
    asking++; // moving on: an answer still on its way is not wanted any more
    silence();
    piece = from || 0;
    state = "speaking";
    say.scrollTop = 0;
    show();
    speak(window.TourScript.pieces(current().say), run);
  }
  const goTo = i => { extra = null; at = Math.max(0, Math.min(stops.length - 1, i)); tell(0); };
  function stopSpeaking() {
    silence();
    state = "stopped";
    show();
  }
  function resume() {
    if (state === "stopped") return tell(piece);
    if (state !== "waiting") return;
    if (extra) goTo(at); else if (at < stops.length - 1) goTo(at + 1);
  }
  function explain(name) {
    const item = board.find(name) || window.TourScript.findByName(name, board.items());
    if (!item) { hint.textContent = 'I could not find one box called "' + name + '". Say its number.'; return; }
    const i = stops.findIndex(s => s.ids[0] === item.id);
    extra = i >= 0 ? Object.assign({}, stops[i]) : window.TourScript.explain(item, board.items(), note);
    tell(0);
  }
  function obey(command) {
    if (!stops.length) return;
    if (command.type === "stop") { if (state === "speaking") stopSpeaking(); }
    else if (command.type === "resume") resume();
    else if (command.type === "repeat") tell(0);
    else if (command.type === "next") { if (extra || at < stops.length - 1) goTo(at + 1); }
    else if (command.type === "back") goTo(extra ? at : at - 1);
    else if (command.type === "explain") explain(command.name);
    else if (command.type === "ask") askAi(command.question);
    else if (command.type === "end") stopTour(true);
  }

  // ---------- listening ----------
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let listener = null, micOn = !!Recognition, restart = null;
  // The microphone also hears the tutor. A command word that is in the sentence being said is taken for an echo.
  const isEcho = text => state === "speaking" && !muted && speaking.includes(text.toLowerCase().trim());
  function listen() {
    clearTimeout(restart);
    if (!micOn || bar.hidden || listener) return;
    const r = listener = new Recognition();
    r.lang = "en-IN";
    r.continuous = true;
    r.interimResults = true;
    let used = -1; // the result already obeyed
    r.onresult = ev => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (i <= used) continue;
        const heard = ev.results[i][0].transcript.trim();
        // While the tutor talks, its voice and the user's run together: "stop" as the latest word is enough.
        if (state === "speaking" && /\bstop\W*$/i.test(heard) && !isEcho("stop")) { used = i; stopSpeaking(); continue; }
        if (!ev.results[i].isFinal) continue;
        const command = window.TourScript.command(heard);
        // "stop" said alone is always obeyed: missing it is worse than one stop too many.
        if (command && (command.type === "stop" || !isEcho(heard))) { used = i; obey(command); }
      }
    };
    r.onerror = ev => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") { micOn = false; showMic(); hint.textContent = "The microphone is blocked. Use the buttons."; }
    };
    // Phones stop listening after a pause: start again while the tour is open.
    r.onend = () => { if (listener === r) listener = null; restart = setTimeout(listen, 250); };
    try { r.start(); } catch (_) { listener = null; }
  }
  function deafen() {
    clearTimeout(restart);
    const r = listener;
    listener = null;
    if (r) { r.onend = r.onresult = null; try { r.abort(); } catch (_) {} }
  }
  function showMic() {
    mic.textContent = micOn ? "🎤 Listening" : "🎤 Off";
    mic.disabled = !Recognition;
  }

  // ---------- start and end ----------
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
    board.start();
    board.closeMenu();
    stops = []; extra = null; at = 0; state = "idle";
    title.textContent = "Tour"; pos.textContent = ""; say.textContent = "Loading the note of this page…"; hint.textContent = "";
    document.body.classList.add("tour-on");
    bar.hidden = false;
    showMic();
    const text = await noteOf(pageId);
    if (bar.hidden || board.pageId() !== pageId) return;
    openAsk(false);
    note = text;
    const built = window.TourScript.build(board.items(), note, board.pageName(), board.numbers());
    if (!built.length) { say.textContent = "There is nothing to explain on this page yet. Add boxes, or a note."; return; }
    stops = built;
    keepScreenOn();
    listen();
    goTo(0);
  }
  function stopTour(restore) {
    asking++;
    silence();
    deafen();
    bar.hidden = true;
    stops = []; extra = null; state = "idle";
    document.body.classList.remove("tour-on");
    if (wake) { wake.release().catch(() => {}); wake = null; }
    board.finish();
    if (restore && view) board.restoreView(view);
    view = null;
  }

  startBtn.addEventListener("click", startTour);
  askBtn.addEventListener("click", () => openAsk(panel.hidden));
  send.addEventListener("click", () => askAi(question.value));
  modelPick.addEventListener("change", () => { window.AskAi.choose(modelPick.value); showKey(!window.AskAi.hasKey(window.AskAi.chosen().provider)); });
  keyBtn.addEventListener("click", () => showKey(keyRow.hidden));
  keySave.addEventListener("click", () => {
    if (!keyInput.value.trim()) return;
    window.AskAi.setKey(window.AskAi.chosen().provider, keyInput.value);
    keyInput.value = "";
    showKey(false);
    hint.textContent = "Key saved in this browser.";
  });
  logBtn.addEventListener("click", showLog);
  // typing here must not run the board's keyboard shortcuts
  panel.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") (e.target === keyInput ? keySave : send).click(); });
  end.addEventListener("click", () => stopTour(true));
  next.addEventListener("click", () => obey({ type: "next" }));
  back.addEventListener("click", () => obey({ type: "back" }));
  again.addEventListener("click", () => obey({ type: "repeat" }));
  play.addEventListener("click", () => obey({ type: state === "speaking" ? "stop" : "resume" }));
  mute.addEventListener("click", () => { muted = !muted; mute.textContent = muted ? "🔇" : "🔊"; if (state === "speaking") tell(piece); });
  mic.addEventListener("click", () => { micOn = !micOn; showMic(); if (micOn) listen(); else deafen(); });
  speed.addEventListener("change", () => { if (state === "speaking") tell(piece); });
  // Another page was opened: the tour belongs to the old one.
  setInterval(() => { if (!bar.hidden && board.pageId() !== pageId) stopTour(false); }, 700);
  window.addEventListener("pagehide", () => { if (!bar.hidden) { silence(); deafen(); } });
})();
