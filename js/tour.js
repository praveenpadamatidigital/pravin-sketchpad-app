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
    "max-height:75vh;overflow-y:auto;box-sizing:border-box;padding:8px;border-radius:14px;border:2px solid #E07B10;background:var(--bg-elevated);color:var(--text-primary);box-shadow:0 10px 30px rgba(0,0,0,.45)}" +
    ".tour-bar[hidden]{display:none}.tour-head{display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:700;color:#E07B10;margin-bottom:4px}" +
    ".tour-say{max-height:4.4em;overflow-y:auto;font-size:15px;line-height:1.45;margin-bottom:4px}.tour-hint{font-size:12px;color:var(--text-tertiary)}" +
    ".tour-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.tour-row .btn{flex:1 1 52px;min-height:40px;padding:4px;white-space:nowrap;font-size:13px}" +
    ".tour-more[hidden]{display:none}" +
    // A wide screen (laptop, tablet, phone held sideways): the window is a column of its own, from top to bottom, and the
    // whiteboard moves over to the left of it, so that both are seen side by side.
    "body.tour-side{--tour-w:clamp(300px,32vw,420px);padding-right:var(--tour-w);box-sizing:border-box}" +
    "body.tour-side .board-wrap.fullscreen{right:var(--tour-w);width:auto}" +
    ".tour-bar.side{top:0;right:0;bottom:0;left:auto;width:var(--tour-w);max-width:none;max-height:none;margin:0;border-radius:0;border-width:0 0 0 2px;" +
    "display:flex;flex-direction:column}.tour-bar.side[hidden]{display:none}.side .tour-say{flex:1;min-height:80px;max-height:none}" +
    // the chat: a phone held upright gets a taller window, the column uses all the room it has
    ".chatting .tour-say{min-height:30vh;max-height:30vh;white-space:pre-wrap}.side.chatting .tour-say{min-height:80px;max-height:none}.chatting .tour-hint{display:none}" +
    ".tour-q,.tour-a{margin:6px 0;padding:8px 10px;border-radius:12px;width:fit-content;max-width:92%}" +
    ".tour-q{margin-left:auto;background:#E07B10;color:#111}.tour-a{background:var(--bg-base)}.tour-now{margin:8px 0 0;color:var(--text-secondary)}" +
    // minimised: only the buttons to move on, in the corner, while working on the drawing
    ".tour-bar.mini{left:auto;width:min(320px,calc(100vw - 16px));margin:0}.mini :is(.tour-row .btn:last-child,.tour-say,.tour-hint,.tour-more,.tour-ask){display:none}" +
    ".tour-head{align-items:center}.tour-head span:first-child{margin-right:auto}.tour-head .btn{min-height:32px;padding:2px 10px}" +
    // Ask AI: the question box, the model and the key
    ".tour-ask[hidden],.tour-ask [hidden]{display:none}.tour-ask{border-top:1px solid var(--border-strong);margin-top:8px}" +
    ".tour-ask :is(textarea,input,select){flex:1;min-width:0;min-height:44px;box-sizing:border-box;padding:6px 10px;border-radius:8px;border:1px solid var(--border-strong);background:var(--bg-base);color:var(--text-primary);font:inherit;font-size:16px;line-height:1.4}" +
    ".tour-ask textarea{resize:vertical}.tour-ask .tour-row .btn{flex:0 0 auto;min-width:64px}.tour-ask a{color:var(--accent)}" +
    ".tour-ask .tour-row .btn:is([title^='Attach'],[title^='Remove all']){min-width:44px;padding:4px 8px}" +
    ".tour-hearing{opacity:.65;font-style:italic}" +
    ".tour-used{font-size:12px;opacity:.65;margin:0 0 6px}" +
    ".tour-setup{margin-top:8px;padding:8px;border-radius:10px;border:2px solid #E07B10;font-size:13px;line-height:1.45}.tour-about{margin-top:4px}" +
    // the question box and Send never scroll out of sight
    ".tour-send{position:sticky;bottom:-8px;padding:6px 0;background:var(--bg-elevated);flex-wrap:nowrap}.tour-ask .tour-row .btn.send{min-width:88px;font-size:15px;font-weight:700;background:#E07B10;border-color:#E07B10;color:#111}" +
    "@media (max-height:560px){.tour-bar.chatting .tour-more,.tour-bar.chatting .tour-say{min-height:0}.tour-bar.chatting .tour-more{display:none}}" +
    ".tour-ask .tour-row .btn.talk{min-width:52px;font-size:22px;border-color:#E07B10}.tour-ask .btn.talk.on{background:#E07B10;color:#111}" +
    // while talking, the line that says "listening" or "speaking" is the one to watch
    ".tour-bar.talking .tour-hint{display:block;font-size:14px;font-weight:700;color:#E07B10}" +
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
  const chatBtn = button("✨ Ask AI", "Chat with the AI about this page, beside the whiteboard");
  chatBtn.id = "askAiBtn";
  toolbar.prepend(startBtn, chatBtn);

  const bar = el("div", "tour-bar"), head = el("div", "tour-head"), title = el("span"), pos = el("span");
  const say = el("div", "tour-say"), hint = el("div", "tour-hint"), main = el("div", "tour-row"), more = el("div", "tour-row");
  bar.hidden = true;
  say.setAttribute("aria-live", "polite");
  const back = button("⏮ Back"), play = button("⏸ Stop"), again = button("↻ Repeat"), next = button("Next ⏭");
  const mic = button("🎤 Listening", "Voice commands on or off"), mute = button("🔊", "Voice of the tutor on or off"), end = button("✕ End");
  const extraBtn = button("⋯", "More: microphone, speed, sound, Ask AI, end");
  const speed = el("select", "btn");
  speed.title = "Speed";
  speed.innerHTML = '<option value="0.8">Slow</option><option value="1" selected>Normal</option><option value="1.2">Fast</option>';
  const size = button("▁", "Minimise, to work on the drawing");
  head.append(title, pos, size);
  main.append(back, play, again, next, extraBtn);
  more.classList.add("tour-more");
  more.hidden = true;
  more.append(mic, speed, mute, end);
  // Ask AI: a question about the box on screen
  const askBtn = button("✨ Ask AI"), panel = el("div", "tour-ask");
  const modelRow = el("div", "tour-row"), keyRow = el("div", "tour-row"), askRow = el("div", "tour-row");
  const modelPick = el("select"), keyBtn = button("Key"), keyInput = el("input"), keySave = button("Save key");
  const question = el("textarea"), send = button("Send ➤", "Send the question (Enter)"), about = el("div", "tour-about");
  const setup = el("div", "tour-setup"), setupTitle = el("b");
  const talkBtn = button("☁️", "Talk: speak with the AI, hands free");
  function fillModels() {
    modelPick.replaceChildren(...window.AskAi.models().map(m => new Option(m.label, m.id)));
    modelPick.value = window.AskAi.chosen().id;
  }
  fillModels();
  if (window.FreeModels) window.FreeModels.load().then(fillModels); // new free models show up by themselves
  modelPick.title = "AI model";
  keyInput.type = "password";
  keyInput.autocomplete = "off";
  question.placeholder = 'Type a question, or say "ask …"';
  question.rows = 2;
  askRow.append(question, talkBtn, send);
  talkBtn.classList.add("talk");
  modelRow.append(modelPick, keyBtn);
  // the voice that reads aloud: the tour and the answers
  const voiceRow = el("div", "tour-row"), voicePick = el("select"), tryBtn = button("▶ Test", "Hear this voice");
  voicePick.title = "Voice that reads aloud";
  function fillVoices() {
    voicePick.replaceChildren(...window.Voices.list().map(v => new Option(v.label, v.id)));
    voicePick.value = window.Voices.chosen();
  }
  fillVoices();
  window.Voices.changed(fillVoices); // the device reports its voices a moment after the page opens
  voiceRow.append(voicePick, tryBtn);
  keyRow.append(keyInput, keySave);
  setup.append(setupTitle, about, keyRow);
  // Files and folders to answer from (js/attach.js). The line under the buttons says what goes where.
  const filesBtn = button("📎", "Attach notes or code to ask about");
  const folderBtn = button("📁", "Attach a folder (on a phone, pick several files instead)"), dropBtn = button("✕ Remove", "Remove all attached files");
  const guideNote = el("div", "tour-about");
  guideNote.style.fontSize = "12px";
  const attachNote = el("div", "tour-about");
  attachNote.style.fontSize = "12px";
  const picker = folder => {
    const input = el("input");
    input.type = "file";
    input.multiple = true;
    input.webkitdirectory = folder;
    input.hidden = true;
    input.addEventListener("change", async () => {
      const result = await window.Attach.add(input.files);
      input.value = "";
      showAttached(result.skipped);
    });
    return input;
  };
  const filePicker = picker(false), folderPicker = picker(true);
  filesBtn.addEventListener("click", () => filePicker.click());
  folderBtn.addEventListener("click", () => folderPicker.click());
  dropBtn.addEventListener("click", () => { window.Attach.clear(); showAttached(0); });
  folderBtn.hidden = !("webkitdirectory" in filePicker);
  function showAttached(skipped) {
    const names = window.Attach.names(), service = window.AskAi.chosen().label.split(":")[0];
    dropBtn.hidden = !names.length;
    attachNote.textContent = (names.length ? names.length + (names.length === 1 ? " file" : " files") + " attached: " +
      names.slice(0, 4).join(", ") + (names.length > 4 ? "…" : "") + ". Matching parts are sent to " + service + " with each question." : "") +
      (skipped ? " " + skipped + " left out (not a text file, too big, or may hold secrets)." : "");
  }
  modelRow.append(filesBtn, folderBtn, dropBtn, filePicker, folderPicker); // one row with the model, to save room
  dropBtn.textContent = "✕";
  [filesBtn, folderBtn, dropBtn].forEach(b => b.setAttribute("aria-label", b.title));
  showAttached(0);
  panel.append(setup, voiceRow, modelRow, guideNote, attachNote, askRow); // the question box is last: it stays at the bottom, like a chat
  askRow.classList.add("tour-send");
  send.classList.add("send");
  question.enterKeyHint = "send";
  panel.hidden = setup.hidden = true;
  more.insertBefore(askBtn, end);
  bar.append(head, say, hint, main, more, panel);
  app.appendChild(bar);

  // stops: the walk through the page. extra: one box asked for by name, told on the side; "resume" goes back to the walk.
  let talking = false, busy = false, saidUntil = 0, lastSaid = ""; // hands-free talk with the AI
  let stops = [], at = 0, extra = null, piece = 0, note = "";
  let state = "idle"; // speaking | waiting (told, waiting for the user) | stopped (cut off by the user) | idle
  let muted = false, run = 0, timer = null, pageId = null, view = null, wake = null;

  const current = () => extra || stops[at];
  const canSpeak = () => window.Voices.supported();
  // Every new stop, pause or end makes a new "run", so that late events of the voice before it are ignored.
  function silence() {
    run++;
    clearTimeout(timer);
    window.Voices.stop();
  }
  // Says the pieces of the stop one after the other. A timer moves on where the device has no voice or never reports the end.
  function speak(parts, mine) {
    if (mine !== run) return;
    if (piece >= parts.length) {
      state = "waiting"; piece = 0; saidUntil = Date.now(); show();
      // a fresh listener, so that the tail of the tutor's own voice is not taken for a question
      if (talking) { deafen(); restart = setTimeout(listen, 300); }
      return;
    }
    let moved = false;
    const go = () => { if (moved || mine !== run) return; moved = true; clearTimeout(timer); piece++; speak(parts, mine); };
    const reading = parts[piece].split(/\s+/).length * 420 / +speed.value + 900;
    speaking = parts[piece].toLowerCase();
    lastSaid = parts.join(" ");
    if (muted || !canSpeak()) { timer = setTimeout(go, reading); return; }
    // another reader stopped the voice: wait for Resume, do not run ahead silently
    window.Voices.speak(parts[piece], { rate: +speed.value, onend: go, onerror: cut => { if (mine !== run) return; if (cut) stopSpeaking(); else go(); } });
    timer = setTimeout(() => { if (mine !== run) return; window.Voices.stop(); go(); }, reading * 2 + 4000);
  }
  let speaking = ""; // the words being said now

  // ---------- Ask AI ----------
  let asking = 0; // the question being answered; a newer one, or the end of the tour, drops its answer
  function showKey(open) {
    const m = window.AskAi.chosen(), p = window.AiProviders.PROVIDERS[m.provider];
    setup.hidden = !open;
    if (!open) return;
    keyRow.hidden = false;
    setupTitle.textContent = window.AskAi.hasKey(m.provider) ? "Your " + p.name + " key" : "One step first: add your free " + p.name + " key";
    keyInput.value = "";
    keyInput.placeholder = window.AskAi.hasKey(m.provider) ? "A " + p.name + " key is saved" : "Paste your " + p.name + " key";
    const link = el("a");
    link.href = p.keyPage;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "1. Make a free " + p.name + " key (opens their site)";
    about.replaceChildren(link, el("br"), "2. Paste it below and tap Save key. It stays in this browser only. " + p.about + " Each question is sent there with this box's notes.");
  }
  // A column beside the board on a wide screen; on a phone held upright a small window at the bottom.
  const wide = window.matchMedia("(min-width:900px),(orientation:landscape) and (min-width:600px)");
  let mini = false;
  function layout() {
    bar.classList.toggle("mini", mini);
    size.textContent = mini ? "⤢" : "▁";
    size.title = mini ? "Expand" : "Minimise, to work on the drawing";
    const side = !bar.hidden && !mini && wide.matches, roomy = side && window.innerHeight >= 600;
    bar.classList.toggle("side", side);
    if (roomy) {
      more.hidden = panel.hidden = false;
      if (setup.hidden && !window.AskAi.hasKey(window.AskAi.chosen().provider)) showKey(true);
    }
    extraBtn.hidden = askBtn.hidden = roomy; // all of it is on show
    bar.classList.toggle("chatting", !panel.hidden);
    if (document.body.classList.contains("tour-side") !== side) {
      document.body.classList.toggle("tour-side", side);
      window.dispatchEvent(new Event("resize")); // the board measures its new width
    }
  }
  // The window stays small on a phone: the second row and Ask AI open only when wanted.
  function openMore(open) {
    more.hidden = !open;
    extraBtn.setAttribute("aria-expanded", String(open));
    if (!open) openAsk(false);
    else place();
  }
  // Lights up the current box in the part of the screen the window leaves free.
  function place() {
    const stop = current();
    if (!stop) return;
    const box = bar.getBoundingClientRect(), side = box.left > window.innerWidth / 3;
    const free = { right: side ? box.left - 8 : window.innerWidth, bottom: side ? window.innerHeight : box.top - 8 };
    // Move the view only for another box or another screen layout. show() also runs when nothing moved (the voice
    // finished, an answer came), and the zoom the reader chose must stay then.
    const spot = JSON.stringify([pageId, stop.ids, free, window.innerWidth, window.innerHeight]);
    if (spot === placed) return;
    placed = spot;
    board.highlight(stop.ids, free);
  }
  let placed = ""; // what the view was last brought to; cleared when the tour starts
  // The guide for open models, and the CONTEXT.md of this page's folder, are fetched in the background when the
  // chat opens and sent with every question. The line in the panel says what was loaded, or why not.
  let guide = "", folderNotes = "", pageFile = "", guidePage = null, guideLoad = Promise.resolve();
  function loadGuide() {
    const page = guidePage = board.pageId();
    guide = folderNotes = pageFile = "";
    guideNote.textContent = "Loading the guide…";
    const fail = why => { if (page === guidePage) { guidePage = null; guideNote.textContent = "✗ Guide not loaded: " + why; } };
    guideLoad = fetch("/api/guide?page=" + encodeURIComponent(page)).then(async r => {
      if (r.status === 404) return fail("it loads on the online whiteboard only.");
      const j = await r.json();
      if (!r.ok) return fail(j.error || "error " + r.status);
      if (page !== guidePage) return;
      guide = j.content || "";
      folderNotes = j.context || "";
      pageFile = j.file || "";
      guideNote.textContent = (guide ? "✓ Guide loaded" : "✗ No OPEN-MODEL-GUIDE.md in your data") +
        (folderNotes ? " · ✓ " + j.folder + " notes" : " · no folder notes here");
    }).catch(() => fail("no connection."));
  }
  function openAsk(open) {
    if (open && (panel.hidden || guidePage !== board.pageId())) loadGuide();
    keyRow.hidden = false;
    if (!open && talking) talking = false;
    panel.hidden = !open;
    bar.classList.toggle("chatting", open);
    showKey(open && !window.AskAi.hasKey(window.AskAi.chosen().provider));
    if (current()) show();
  }
  // While the chat is open it follows the board: another page brings its own note, boxes and conversation.
  let following = null;
  function followPage() {
    if (following || bar.hidden || panel.hidden || board.pageId() === pageId) return following;
    asking++; // an answer about the old page is not wanted any more
    silence();
    busy = false;
    state = "waiting";
    const id = board.pageId();
    following = noteOf(id).then(text => {
      following = null;
      if (bar.hidden || board.pageId() !== id) return;
      pageId = id;
      note = text;
      view = null; // the old page's zoom is not put back on this one
      const built = window.TourScript.build(board.items(), note, board.pageName(), board.numbers());
      stops = built.length ? built : [{ ids: [], name: "", say: board.pageName() }];
      at = 0;
      extra = null;
      loadGuide();
      show();
    });
    return following;
  }
  // A tapped box is the one the next question is about.
  board.onTap(id => {
    if (bar.hidden || panel.hidden || busy || following || !stops.length || board.pageId() !== pageId) return;
    const item = board.items().find(i => i.id === id);
    if (!item) return;
    if (state === "speaking") stopSpeaking();
    const stop = window.TourScript.explain(item, board.items(), note);
    extra = Object.assign(stop, { tapped: true });
    state = "waiting";
    title.textContent = "Box " + board.numberOf(id) + (stop.name ? " · " + stop.name : "");
    pos.textContent = "tapped";
  });
  async function askAi(text) {
    const q = String(text || "").trim();
    if (q) await followPage();
    const about_ = current();
    if (!q || !about_) return;
    mini = false;
    openMore(true);
    openAsk(true);
    const m = window.AskAi.chosen();
    if (!window.AskAi.hasKey(m.provider)) { openAsk(true); showKey(true); keyInput.focus(); return; }
    // a follow-up question is about the box the last answer was about, with that box's notes, not the answer
    const box = about_.box || about_, mine = ++asking;
    silence();
    state = "waiting";
    words({ q, a: "Thinking…" });
    hint.textContent = m.label;
    question.value = "";
    busy = true;
    talkState();
    const files = window.Attach.pick(q, 4000);
    // the page's own note goes whole; a long one only in the parts that fit the question
    const pageNote = note.length <= 5000 ? note : window.Attach.pickFrom([{ name: "page note", text: note }], q, 5000).text;
    try {
      if (guidePage !== board.pageId()) loadGuide(); // another page, or the last try failed
      await Promise.race([guideLoad, new Promise(done => setTimeout(done, 1500))]); // never hold a question up for long
      if (mine !== asking) return;
      const answer = await window.AskAi.ask(
        { page: board.pageName(), box, boxes: stops.map(s => s.name), question: q, earlier: window.AskAi.log(pageId), attached: files.text,
          guide: files.used.some(n => /OPEN-MODEL-GUIDE\.md$/i.test(n)) ? "" : guide, // not twice
          folderNotes, pageFile, pageNote },
        partial => { if (mine !== asking) throw new Error("dropped"); words({ q, a: partial }); });
      if (mine !== asking) return;
      busy = false;
      // "any free model" picks for itself, so say which one answered
      const by = window.AskAi.answeredBy, label = m.provider === "openrouter" && by ? "OpenRouter: answered by " + by : m.label;
      window.AskAi.remember(pageId, { q, a: answer, box: box.name, model: label, used: files.used, at: new Date().toISOString() });
      extra = { ids: box.ids, name: box.name, say: answer, box, model: label };
      tell(0);
    } catch (error) {
      if (mine !== asking) return;
      extra = { ids: box.ids, name: box.name, say: error.message, box, model: m.label };
      busy = false;
      state = "waiting";
      show();
    }
  }
  // ---------- Hands-free talk ----------
  // Speak, the AI answers aloud, speak again. While the tutor is speaking only commands count ("stop"), because the
  // microphone also hears the tutor.
  function talkState() {
    bar.classList.toggle("talking", talking);
    talkBtn.classList.toggle("on", talking);
    talkBtn.textContent = !talking ? "☁️" : state === "speaking" ? "✋" : "⏹";
    talkBtn.title = !talking ? "Talk: speak with the AI, hands free" : state === "speaking" ? "Interrupt" : "Stop talking";
    talkBtn.setAttribute("aria-label", talkBtn.title);
    if (talking) hint.textContent = busy ? "Thinking…" : state === "speaking" ? 'Speaking. Say "stop", or tap ✋.' : trouble || "Listening. Just speak.";
  }
  function setTalk(on) {
    const m = window.AskAi.chosen();
    if (on && !Recognition) { say.textContent = "This browser cannot listen. Use Chrome, or type your question."; return; }
    if (on && !window.AskAi.hasKey(m.provider)) { showKey(true); keyInput.focus(); return; }
    talking = on;
    if (on) {
      if (state === "speaking") stopSpeaking();
      muted = false; mute.textContent = "🔊";
      micOn = true; showMic();
      deafen(); listen();
    }
    show();
  }
  function talk(heard) {
    const command = window.TourScript.command(heard);
    // In a conversation the tour must not butt in. Obeyed: stop, stop talking, end, "ask …", repeating an
    // answer, and "explain" with a box number. Other tour words are left alone, and any other "explain …" or
    // "tell me about …" is a question for the AI.
    if (command) {
      if (["stop", "quiet", "end", "ask"].includes(command.type)) return obey(command);
      if (command.type === "repeat") return extra && extra.model ? obey(command) : undefined;
      if (command.type === "explain") { if (/^(box )?\d+(\.\d+)*$/.test(command.name) && boxNamed(command.name)) return obey(command); }
      else return;
    }
    const enough = heard.split(/\s+/).length > 1 || /^(why|how)\W*$/i.test(heard);
    const echo = Date.now() - saidUntil < 2500 && window.TourScript.echoes(heard, lastSaid);
    if (state !== "speaking" && !busy && enough && !echo) askAi(heard);
  }
  // What the microphone is hearing, shown in the conversation as it is spoken. Empty text takes it away.
  function hearing(text) {
    let line = say.querySelector(".tour-hearing");
    if (!text || panel.hidden) { if (line) line.remove(); return; }
    if (!line) { line = el("p", "tour-q tour-hearing"); say.append(line); }
    line.textContent = text + " …";
    say.scrollTop = say.scrollHeight;
  }
  // The words of the window. While Ask AI is open: the whole conversation of this page, newest at the bottom.
  // pending: { q, a } the question being answered now.
  function words(pending) {
    const stop = current();
    if (panel.hidden) { say.textContent = stop ? stop.say : ""; return; }
    const line = (className, text) => { const p = el("p", className); p.textContent = text; return p; };
    const entries = window.AskAi.log(pageId);
    say.replaceChildren(...entries.flatMap(e => [line("tour-q", (e.box ? e.box + ": " : "") + e.q), line("tour-a", e.a)]
      .concat(e.used && e.used.length ? line("tour-used", "From: " + e.used.join(", ")) : [])));
    if (pending) say.append(line("tour-q", pending.q), line("tour-a", pending.a));
    // after a conversation, the tour's own text does not come back under it unless it is being read
    else if (stop && !stop.tapped && !(entries.length && !extra && state !== "speaking") && !(stop.model && entries.length && entries[entries.length - 1].a === stop.say)) say.append(line("tour-now", stop.say));
    else if (!entries.length) say.append(line("tour-now", "Ask a question about this box."));
    say.scrollTop = say.scrollHeight;
  }

  const numberOf = stop => (stop.ids.length ? board.numberOf(stop.ids[0]) : "");
  function show() {
    const stop = current(), number = numberOf(stop);
    title.textContent = stop.ids.length ? "Box " + number + (stop.name ? " · " + stop.name : "") : "This page";
    pos.textContent = extra ? (extra.model ? "AI" : "asked for") : at + " of " + (stops.length - 1);
    words();
    play.textContent = state === "speaking" ? "⏸ Stop" : "▶ Resume";
    back.disabled = !extra && at === 0;
    const last = !extra && at === stops.length - 1;
    next.disabled = last;
    // in the chat, the tour's voice commands are only in the way
    hint.textContent = !panel.hidden && state === "waiting" ? "Tap ☁️ to talk, or type below."
      : state === "speaking" ? 'Say "stop", or tap Stop.'
      : state === "stopped" ? 'Stopped. Say "resume" or "repeat".'
      : extra ? 'Say "resume" to go back to the tour, or "explain" and a number.'
      : last ? 'That was the last box. Say "repeat", "back" or "end tour".'
      : 'Say "next", "repeat", "back", or "explain" and a number.';
    talkState(); // last, so that "Listening" and "Speaking" are not overwritten by the tour's hint
    place();
  }
  // Tells the current stop, from the sentence "from".
  function tell(from) {
    if (board.pageId() !== pageId) return stopTour(false);
    busy = false;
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
    saidUntil = Date.now();
    state = "stopped";
    show();
  }
  function resume() {
    if (state === "stopped") return tell(piece);
    if (state !== "waiting") return;
    if (extra) goTo(at); else if (at < stops.length - 1) goTo(at + 1);
  }
  const boxNamed = name => board.find(name) || window.TourScript.findByName(name, board.items());
  function explain(name) {
    const item = boxNamed(name);
    if (!item) { hint.textContent = 'I could not find one box called "' + name + '". Say its number.'; return; }
    // told on the side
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
    else if (command.type === "quiet") setTalk(false);
  }

  // ---------- listening ----------
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let listener = null, micOn = !!Recognition, restart = null;
  // The microphone also hears the tutor. A command word that is in the sentence being said is taken for an echo.
  const isEcho = text => state === "speaking" && !muted && speaking.includes(text.toLowerCase().trim());
  const command_ = heard => window.TourScript.command(heard);
  function listen() {
    clearTimeout(restart);
    if (!micOn || bar.hidden || listener) return;
    const r = listener = new Recognition();
    r.lang = "en-IN";
    r.continuous = true;
    r.interimResults = true;
    let used = -1; // the result already obeyed
    // Say on screen what the microphone is doing: started, hearing a voice, or why nothing is coming.
    r.onspeechstart = () => { if (talking && !busy && state !== "speaking") hint.textContent = "I hear a voice…"; };
    r.onresult = ev => {
      taken = []; micTrouble("");
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (i <= used) continue;
        const heard = ev.results[i][0].transcript.trim();
        // While the tutor talks, its voice and the user's run together: "stop" as the latest word is enough.
        if (state === "speaking" && /\bstop\W*$/i.test(heard) && !isEcho("stop")) { used = i; stopSpeaking(); continue; }
        if (!ev.results[i].isFinal) {
          if (talking && !busy && state !== "speaking") { hint.textContent = "Hearing: " + heard; hearing(heard); }
          continue;
        }
        if (talking) {
          hearing("");
          if (state === "speaking" && (!command_(heard) || (isEcho(heard) && command_(heard).type !== "stop"))) continue;
          used = i;
          talk(heard);
          continue;
        }
        const command = window.TourScript.command(heard);
        // "stop" said alone is always obeyed: missing it is worse than one stop too many.
        if (command && (command.type === "stop" || !isEcho(heard))) { used = i; obey(command); }
      }
    };
    r.onerror = ev => {
      if (ev.error === "audio-capture") micTrouble("No microphone found. Check the one Chrome is using.");
      else if (ev.error === "network") micTrouble("Chrome cannot reach its speech service. Check the internet.");
      else if (ev.error === "aborted") {
        // only one tab can listen: cut off again and again means another one is taking the microphone
        taken = taken.filter(at => Date.now() - at < 10000).concat(Date.now());
        if (taken.length >= 3) micTrouble("The microphone is being taken. Close other whiteboard or voice tabs.");
      }
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") { micOn = false; talking = false; showMic(); talkState(); hint.textContent = "The microphone is blocked. Use the buttons."; }
    };
    // Phones stop listening after a pause: start again while the tour is open.
    r.onend = () => { if (listener === r) listener = null; restart = setTimeout(listen, 250); };
    try { r.start(); } catch (_) { listener = null; }
  }
  let trouble = "", taken = [];
  function micTrouble(text) {
    if (text === trouble) return;
    trouble = text;
    if (talking) talkState(); else if (text) hint.textContent = text;
  }
  // A tab that is not on screen lets go of the microphone, so that it cannot take it from the tab in use.
  document.addEventListener("visibilitychange", () => { if (document.hidden) deafen(); else listen(); });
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

  async function startTour(chat) {
    if (!bar.hidden) { if (chat) { mini = false; layout(); openMore(true); openAsk(true); question.focus(); } return; }
    // Phones only allow speech that starts with a tap, so speak once now, before waiting for the note.
    window.Voices.unlock();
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
    mini = false;
    openMore(false);
    layout();
    if (chat) { openMore(true); openAsk(true); }
    note = text;
    const built = window.TourScript.build(board.items(), note, board.pageName(), board.numbers());
    if (!built.length) { say.textContent = "There is nothing to explain on this page yet. Add boxes, or a note."; return; }
    stops = built;
    placed = "";
    keepScreenOn();
    listen();
    if (!chat) return goTo(0);
    // opened to chat: nothing is read out until asked
    at = 0; state = "waiting"; show();
    setTimeout(place, 250);
  }
  function stopTour(restore) {
    asking++;
    talking = busy = false;
    talkState();
    silence();
    deafen();
    bar.hidden = true;
    layout();
    stops = []; extra = null; state = "idle";
    document.body.classList.remove("tour-on");
    if (wake) { wake.release().catch(() => {}); wake = null; }
    board.finish();
    if (restore && view) board.restoreView(view);
    view = null;
  }

  // A key that was just pasted is tried at once, so that a wrong one is seen here and not at the first question.
  async function checkKey() {
    showKey(true);
    setupTitle.textContent = "Checking the key…";
    try {
      await window.AskAi.ask({ page: board.pageName(), box: { name: "", say: "test" }, boxes: [], question: "Reply with the single word: ready" }, () => {});
      setupTitle.textContent = "✓ The key works. Tap ☁️ to talk, or type a question and tap Send.";
      about.replaceChildren();
      keyRow.hidden = true;
    } catch (error) {
      setupTitle.textContent = "Not working yet: " + error.message;
    }
  }
  startBtn.addEventListener("click", () => startTour(false));
  chatBtn.addEventListener("click", () => startTour(true));
  size.addEventListener("click", () => { mini = !mini; layout(); setTimeout(place, 250); });
  talkBtn.addEventListener("click", () => {
    if (talking && state === "speaking") stopSpeaking(); // interrupt, and listen
    else setTalk(!talking);
  });
  const sample = () => {
    if (state === "speaking") return tell(piece); // carry on in the new voice
    deafen();
    window.Voices.stop();
    window.Voices.speak("This is how I sound when I explain your whiteboard.", { rate: +speed.value, onend: listen, onerror: listen });
  };
  voicePick.addEventListener("change", () => { window.Voices.choose(voicePick.value); sample(); });
  tryBtn.addEventListener("click", sample);
  extraBtn.addEventListener("click", () => openMore(more.hidden));
  askBtn.addEventListener("click", () => openAsk(panel.hidden));
  let settle = null;
  window.addEventListener("resize", () => {
    if (bar.hidden) return;
    layout();
    clearTimeout(settle);
    settle = setTimeout(place, 200);
  });
  send.addEventListener("click", () => askAi(question.value));
  modelPick.addEventListener("change", () => { window.AskAi.choose(modelPick.value); showAttached(0); showKey(!window.AskAi.hasKey(window.AskAi.chosen().provider)); });
  keyBtn.addEventListener("click", () => showKey(setup.hidden));
  keySave.addEventListener("click", () => {
    if (!keyInput.value.trim()) return;
    window.AskAi.setKey(window.AskAi.chosen().provider, keyInput.value);
    keyInput.value = "";
    checkKey();
  });
  // typing here must not run the board's keyboard shortcuts
  question.addEventListener("beforeinput", e => { if (e.inputType === "insertLineBreak") { e.preventDefault(); send.click(); } });
  panel.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.target === keyInput ? keySave : send).click(); } });
  end.addEventListener("click", () => stopTour(true));
  next.addEventListener("click", () => obey({ type: "next" }));
  back.addEventListener("click", () => obey({ type: "back" }));
  again.addEventListener("click", () => obey({ type: "repeat" }));
  play.addEventListener("click", () => obey({ type: state === "speaking" ? "stop" : "resume" }));
  mute.addEventListener("click", () => { muted = !muted; mute.textContent = muted ? "🔇" : "🔊"; if (state === "speaking") tell(piece); });
  mic.addEventListener("click", () => { micOn = !micOn; showMic(); if (micOn) listen(); else { deafen(); if (talking) setTalk(false); } });
  speed.addEventListener("change", () => { if (state === "speaking") tell(piece); });
  // Another page was opened: the tour belongs to the old one.
  // Another page: the chat goes with it, a tour that is only reading ends.
  setInterval(() => { if (bar.hidden || board.pageId() === pageId) return; if (panel.hidden) stopTour(false); else followPage(); }, 700);
  window.addEventListener("pagehide", () => { if (!bar.hidden) { silence(); deafen(); } });
})();
