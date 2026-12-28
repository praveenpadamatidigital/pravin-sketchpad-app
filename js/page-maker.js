/*
 * page-maker.js
 * One job: the "Make page" window. A chat (js/page-chat.js) or the user's own text goes to the chosen open model
 * (see SERVICES) with the user's own key, and the page and note it writes are saved to the private data repository
 * (POST /api/pages/import). After that, or after a page is opened from "+", the chat changes that same page and note
 * (POST /api/pages/update; js/page-target.js, js/page-update-core.js).
 * Nothing goes through any other server. The page rules are in js/page-maker-core.js.
 */
(function () {
  "use strict";
  const anchor = document.getElementById("newPageBtn");
  // Online only: the laptop server has no import route and has its own page maker (Make-Page.bat).
  if (!window.__sketchpadCloudMode || !anchor || !window.PageMakerCore || !window.PageChat || !window.AskAi || !window.FreeModels || !window.PageTarget || !window.PageUpdateCore) return;

  const KEY = "sketchpad_ai_key_v1_", CHOICE = "sketchpad_page_model_v1", MOST = 3;
  const DRAFT = "sketchpad_page_draft_v1"; // the last checked draft, kept here until it is saved
  // To add a service: one entry here. The key names are shared with Ask AI. The first entry is the default.
  const SERVICES = {
    groq: { name: "Groq", label: "Groq · GPT-OSS 120B (free)", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b",
      extra: { max_tokens: 2800, reasoning_effort: "low", response_format: { type: "json_object" } } },
    openrouter: { name: "OpenRouter", url: "https://openrouter.ai/api/v1/chat/completions", model: "deepseek/deepseek-v4.1-flash-1214:free", // used until another free model is chosen
      extra: { max_tokens: 8000, reasoning: { effort: "low" } } } // room for its thinking before the answer
  };
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  // The window looks and sits like the Ask AI window: it uses the same CSS classes (js/tour.js).
  const style = el("style", { textContent:
    ".tour-bar.pm{display:flex;flex-direction:column;height:88vh;max-height:88dvh;z-index:1201}.tour-bar.pm.side{height:auto;max-height:none}" +
    ".tour-bar.pm[hidden]{display:none}.pm .live-pace{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:600;font-style:normal;padding:2px 8px;border-radius:999px;margin-right:4px;border:1px solid transparent;white-space:nowrap}.pm .live-pace[hidden]{display:none}.pm .live-pace.drawing{background:rgba(245,158,11,.18);color:#f59e0b;border-color:rgba(245,158,11,.45)}.pm .live-pace.caught{background:rgba(16,185,129,.18);color:#10b981;border-color:rgba(16,185,129,.45)}.pm p{margin:4px 0;font-size:12px;opacity:.8}.pm p:empty{display:none}.pm a{color:var(--accent)}.pm>*{flex-shrink:0}.pm .tour-head{align-items:center}.pm .tour-head span{margin-right:auto}" +
    // the grip: the left edge of the side window, or the top edge of the bottom window
    ".pm .grip{position:absolute;touch-action:none}.pm.full .grip,.pm.mini .grip{display:none}" +
    ".pm .grip::after{content:'';position:absolute;border-radius:3px;background:#E07B10}" +
    ".pm:not(.side) .grip{left:0;right:0;top:0;height:14px;cursor:ns-resize}.pm:not(.side) .grip::after{left:calc(50% - 28px);top:4px;width:56px;height:5px}" +
    ".pm.side .grip{left:0;top:0;bottom:0;width:18px;cursor:ew-resize}.pm.side .grip::after{left:4px;top:45%;width:5px;height:56px}" +
    ".tour-bar.pm:not(.side):not(.full):not(.mini){padding-top:14px}.tour-bar.pm.side:not(.full){padding-left:20px}" +
    ".pm .key-row{display:flex;align-items:center;gap:6px;font-size:13px}.pm .key-row input{flex:1;min-width:0}.pm .key-row span{margin-right:auto}" +
    // the title bar is thin, to leave the height to the chat, and drags the window
    ".pm .tour-head{margin:0 0 2px;gap:4px;touch-action:none;user-select:none}.pm .tour-head .btn{min-height:30px;min-width:36px;padding:0 8px}" +
    ".pm.short .log{min-height:40px}" +
    // full screen: only the conversation, in a column that is easy to read
    ".tour-bar.pm.full{top:0;right:0;bottom:0;left:0;width:auto;max-width:none;height:auto;max-height:none;margin:0;border-radius:0;border-width:0;z-index:2000;padding-inline:max(10px,calc((100% - 900px) / 2))}" +
    ".pm.full .log{font-size:17px}.pm.full .log>.model{max-width:100%}" +
    ".pm :is(textarea,input,select){display:block;width:100%;box-sizing:border-box;margin:4px 0;padding:8px;font:inherit;font-size:16px;border-radius:8px;border:1px solid var(--border-strong);background:var(--bg-base);color:var(--text-primary)}" +
    ".pm .limit-row{display:flex;align-items:center;gap:6px;min-height:40px;font-size:13px}.pm .limit-row input{display:inline-block;width:auto;margin:0;padding:4px 6px}.pm .limit-row input[type=checkbox]{width:22px;height:22px}.pm .limit-row input[type=number]{width:84px}.pm .limit-row .used{margin-left:auto;opacity:.7}" +
    ".pm summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-size:14px}" +
    ".pm .row{display:flex;gap:8px;justify-content:flex-end;margin-top:8px}.pm .btn{min-height:44px}.pm .say{white-space:pre-line;font-size:13px;opacity:1}" +
    // a short screen (small phone, keyboard open): the text box gives up some room, so Send stays in reach
    "@media (max-height:680px){.pm .composer textarea{max-height:14vh}}" +
    ".tour-bar.pm>.chat{flex:1 1 0;min-height:0}.pm [hidden]{display:none !important}.pm.mini{height:auto}.pm.mini>:not(.tour-head){display:none}" +
    "body.pm-on :is(#voicePageBtn,#voiceStatus,#qtFab){display:none !important}" });
  document.head.appendChild(style);

  const open = el("button", { type: "button", className: "btn", id: "makePageBtn", textContent: "🪄 Make page", title: "Chat, or give a lesson or chapter, to make a page and a note" });
  anchor.after(open);

  const text = el("textarea", { rows: 8, placeholder: "Paste a lesson or book chapter here" });
  const file = el("input", { type: "file", accept: ".txt,.md,.vtt,.srt,text/plain,text/markdown" });
  const folder = el("select", { title: "Folder for the new page" });
  const key = el("input", { type: "password", autocomplete: "off" });
  const ask = el("input", { type: "text", placeholder: "From GitHub, e.g. elevator chapter 2, or react 43", autocomplete: "off" });
  const found = el("select", { title: "Chapter or lesson saved in your GitHub" });
  const pick = el("select", { title: "Which model writes the page" });
  const about = el("p", {});
  const say = el("p", { className: "say" });
  const go = el("button", { type: "button", className: "btn", textContent: "Make page" });
  const close = el("button", { type: "button", className: "btn", textContent: "✕", title: "Close" });
  close.setAttribute("aria-label", "Close");
  const size = el("button", { type: "button", className: "btn", textContent: "▁", title: "Minimise, to see the drawing" });
  const full = el("button", { type: "button", className: "btn", textContent: "⛶", title: "Expand to full screen, to read" });
  full.setAttribute("aria-label", full.title);
  const grip = el("div", { className: "grip", title: "Drag to make the window bigger or smaller" });
  // Speech to text by Whisper on Groq, with the Groq key already kept here. The names help it spell them right.
  const whisper = {
    ready: () => window.AskAi.hasKey("groq"),
    /** @returns {string} the words Whisper is told to expect, so that it spells them right */
    hint: () => window.PageMakerCore.NAMES_HEARD + " Folder: " + (folder.value || "") + ".",
    async text(recording) {
      const form = new FormData();
      form.append("file", recording, "speech." + (/mp4/.test(recording.type) ? "mp4" : /ogg/.test(recording.type) ? "ogg" : "webm"));
      form.append("model", "whisper-large-v3-turbo");
      form.append("language", "en");
      form.append("prompt", whisper.hint());
      const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions",
        { method: "POST", headers: { Authorization: "Bearer " + localStorage.getItem(KEY + "groq") }, body: form })
        .catch(() => { throw new Error("I could not reach Groq to hear that. Check the internet connection."); });
      if (!res.ok) throw new Error(res.status === 401 ? "Groq did not accept the key." : res.status === 429 ? "The free voice limit is reached for now." : "Groq could not turn that into text (" + res.status + ").");
      return String((await res.json()).text || "");
    }
  };
  const chat = window.PageChat.create({ send: chatSend, whisper, fresh: newChat, full: limitReached, store: storeChat });
  // The word limit of one chat: at the limit nothing more is sent until a new chat is started.
  const LIMIT = "sketchpad_page_limit_v1", WORDS = "sketchpad_page_words_v1", DEFAULT_WORDS = 3000;
  let chatLength = 0; // words said by both sides since the last new chat
  const limitOn = el("input", { type: "checkbox", checked: true });
  const limitBox = el("input", { type: "number", min: 100, step: 500, value: DEFAULT_WORDS, inputMode: "numeric" });
  limitBox.setAttribute("aria-label", "Most words in one chat");
  const used = el("span", { className: "used" });
  const limit = el("label", { className: "limit-row" }, limitOn, "Chat limit", limitBox, "words", used);
  try { limitOn.checked = localStorage.getItem(LIMIT) !== "off"; limitBox.value = +localStorage.getItem(WORDS) || DEFAULT_WORDS; } catch (_) {}
  /**
   * The most words one chat may hold.
   * @returns {number}
   */
  const maxWords = () => +limitBox.value > 0 ? +limitBox.value : DEFAULT_WORDS;
  /** Shows how many words this chat has used. */
  const showUsed = () => { used.textContent = chatLength.toLocaleString("en-IN") + " used"; };
  /**
   * Adds the words of one question and its answer to the count.
   * @param {...string} texts what was said
   */
  function count(...texts) {
    chatLength += texts.join(" ").split(/\s+/).filter(Boolean).length;
    showUsed();
  }
  /**
   * Why nothing more can be sent in this chat.
   * @returns {string} empty while there is room
   */
  function limitReached() {
    return limitOn.checked && chatLength >= maxWords() ? "Word limit reached (" + maxWords().toLocaleString("en-IN") + "). Save the chat if you want it, then start a new chat." : "";
  }
  // a new number or switching the limit off is remembered in this browser
  limit.addEventListener("change", () => { try { localStorage.setItem(LIMIT, limitOn.checked ? "on" : "off"); localStorage.setItem(WORDS, maxWords()); } catch (_) {} });
  showUsed();
  const own = el("details", {}, el("summary", { textContent: "Or make from your own text, file or GitHub" }), ask, found,
    el("p", { textContent: "Or paste text:" }), text,
    el("p", { textContent: "Or choose a text file:" }), file,
    say, el("div", { className: "row" }, go));
  // the key of the chosen model's service, right under the model picker
  const saveKey = el("button", { type: "button", className: "btn", textContent: "Save key" });
  const keyChange = el("button", { type: "button", className: "btn", textContent: "Change key" });
  const keyNote = el("span", {});
  const keyRow = el("div", { className: "key-row" }, keyNote, key, saveKey, keyChange);
  // the thin title bar; it is also the handle to drag the window bigger or smaller
  const livePace = el("em", { className: "live-pace", hidden: true });
  function setLivePace(state, stepCount) {
    livePace.classList.remove("drawing", "caught");
    if (!state || state === "off") { livePace.hidden = true; livePace.textContent = ""; return; }
    livePace.hidden = false;
    if (state === "drawing") {
      livePace.classList.add("drawing");
      livePace.textContent = "Step " + (stepCount || 0) + " · Drawing…";
    } else {
      livePace.classList.add("caught");
      livePace.textContent = "Step " + (stepCount || 0) + " · Caught up";
    }
  }
  const head = el("div", { className: "tour-head" }, el("span", { textContent: "🪄 Make page" }), livePace, full, size, close);
  const box = el("div", { className: "tour-bar chatting pm", hidden: true },
    head,
    chat.element, grip);
  // The page the chat is changing, the picker to choose one, and the "New folder" name box (js/page-target.js).
  const target = window.PageTarget.create({ folder, onChange: page => {
    history.length = 0; // what was said about one page must not steer another
    forgetDraft();
    for (const b of chat.element.querySelectorAll(".log>.draft button")) { b.nextSibling.textContent = "Dropped: not saved."; b.remove(); }
    chat.closeMenu();
    if (page) chat.show.note("Now updating “" + page.name + "”. Say or type what to add or change.");
  } });
  chat.pin(target.chip);
  // only the thin header and the chat are on view: everything else is behind "+" in the input bar
  chat.place(target.picker, [folder, target.newName, pick, keyRow, limit, own]);
  own.querySelector("summary").after(about); // the privacy note is read when wanted, not over the chat
  (document.querySelector(".app") || document.body).appendChild(box);

  // A column beside the board on a wide screen; a tall window at the bottom on a phone held upright.
  const wide = window.matchMedia("(min-width:900px),(orientation:landscape) and (min-width:600px)");
  function layout() {
    const side = !box.hidden && !box.classList.contains("mini") && wide.matches;
    box.classList.toggle("side", side);
    // The size the owner dragged to. The width is taken back when this window leaves the side, so Ask AI keeps its own.
    const width = side ? saved(WIDTH) : 0, height = !side && !box.classList.contains("mini") && !box.classList.contains("full") ? saved(HEIGHT) : 0;
    if (width) document.body.style.setProperty("--tour-w", fitWidth(width) + "px");
    else document.body.style.removeProperty("--tour-w");
    setHeight(height);
    document.body.classList.toggle("pm-on", !box.hidden && !box.classList.contains("mini"));
    if (document.body.classList.contains("tour-side") !== side) {
      document.body.classList.toggle("tour-side", side);
      window.dispatchEvent(new Event("resize")); // the board measures its new width
    }
  }
  wide.addEventListener("change", () => { if (!box.hidden) layout(); });
  // ---------- Size: drag the edge; the board beside or above the window stays usable ----------
  const WIDTH = "sketchpad_page_width_v1", HEIGHT = "sketchpad_page_height_v1";
  /**
   * @param {string} name storage key
   * @returns {number} the remembered size in pixels, or 0
   */
  const saved = name => { try { return +localStorage.getItem(name) || 0; } catch (_) { return 0; } };
  /**
   * @param {number} w wanted width
   * @returns {number} width that leaves some board visible
   */
  const fitWidth = w => Math.round(Math.max(280, Math.min(w, window.innerWidth - 60)));
  /**
   * @param {number} h wanted height
   * @returns {number} height that keeps the controls usable and leaves some board visible
   */
  const fitHeight = h => Math.round(Math.max(280, Math.min(h, window.innerHeight - 60)));
  /**
   * Sets the bottom window's height; a low window keeps only the chat, talk and send.
   * @param {number} height 0 for the usual height
   */
  function setHeight(height) { // 0: the usual height
    const h = height ? fitHeight(height) : 0;
    box.style.height = box.style.maxHeight = h ? h + "px" : "";
    box.classList.toggle("short", !!h && h < 520);
  }
  // Dragging the grip: sets the width beside the board, or the height at the bottom, and remembers it.
  /**
   * Starts a resize from the grip or the title bar.
   * @param {PointerEvent} down
   */
  function drag(down) {
    const handle = down.currentTarget;
    if (down.target.closest("button") || box.classList.contains("full") || box.classList.contains("mini")) return;
    if (handle !== grip && box.classList.contains("side")) return; // beside the board only the edge changes the width
    down.preventDefault();
    handle.setPointerCapture(down.pointerId);
    const side = box.classList.contains("side"), bottom = box.getBoundingClientRect().bottom;
    let size = 0;
    /** Follows the finger or mouse while the grip is dragged. */
    const move = e => {
      size = side ? fitWidth(window.innerWidth - e.clientX) : fitHeight(bottom - e.clientY);
      if (side) document.body.style.setProperty("--tour-w", size + "px");
      else setHeight(size);
    };
    /** Ends the drag and remembers the size. */
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      if (size) try { localStorage.setItem(side ? WIDTH : HEIGHT, size); } catch (_) {}
      layout();
      window.dispatchEvent(new Event("resize")); // the board measures its new width
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  }
  // the title bar is a much bigger target for a finger than the thin edge
  for (const handle of [grip, box.querySelector(".tour-head")]) handle.addEventListener("pointerdown", drag);

  // ---------- Full screen: ⛶ to fill the screen, ⤡ to go back ----------
  /**
   * Fills the screen with the chat, or goes back.
   * @param {boolean} on
   */
  function expand(on) {
    box.classList.toggle("full", on);
    full.textContent = on ? "⤡" : "⛶";
    full.title = on ? "Back to the whiteboard" : "Expand to full screen, to read";
    full.setAttribute("aria-label", full.title);
  }
  full.addEventListener("click", () => {
    box.classList.remove("mini");
    size.textContent = "▁";
    expand(!box.classList.contains("full"));
    layout();
  });
  function hide() {
    if (box.hidden) return;
    expand(false);
    chat.stopVoice(); // the microphone and the voice are never left on behind a closed window
    box.hidden = true;
    layout();
  }
  size.addEventListener("click", () => { expand(false); size.textContent = box.classList.toggle("mini") ? "⤢" : "▁"; layout(); });
  // Ask AI or the Tour takes the same place, so this window makes way for it.
  document.addEventListener("click", e => { if (e.target.closest && e.target.closest("#askAiBtn,#tourBtn")) hide(); }, true);

  let from = "pasted text", busy = false, sources = [], asked = "";
  let say2 = null; // while the chat is working, progress messages go there
  const status = message => { if (say2) say2(message); else say.textContent = message; };

  // The choice is "groq" or the name of a free OpenRouter model.
  const provider = () => (pick.value === "groq" ? "groq" : "openrouter");
  const service = () => (pick.value === "groq" ? SERVICES.groq : { ...SERVICES.openrouter, model: pick.value });
  function fillModels(list) {
    let want = localStorage.getItem(CHOICE) || "groq";
    if (want === "openrouter") want = SERVICES.openrouter.model;
    const free = list.length ? list : [[SERVICES.openrouter.model, "DeepSeek V4.1 Flash"]];
    pick.replaceChildren(new Option(SERVICES.groq.label, "groq"), ...free.map(([id, name]) => new Option("OpenRouter · " + name + " (free)", id)));
    pick.value = [...pick.options].some(o => o.value === want) ? want : "groq";
    showService();
  }
  /**
   * Shows the key box with "Save key" when the chosen model's service has no key yet, else a line saying it is saved.
   * A saved key is never removed here; it is only replaced when a new one is typed and saved.
   * @param {boolean} [change] true to show the box although a key is saved
   */
  function showKey(change) {
    const ask = change || !window.AskAi.hasKey(provider());
    key.hidden = saveKey.hidden = !ask;
    keyChange.hidden = ask;
    keyNote.textContent = ask ? "" : service().name + " key saved";
  }
  function showService() {
    showKey();
    key.placeholder = "Your " + service().name + " key (kept only in this browser)";
    about.textContent = "What you type or give here is sent to " + service().name + " with your key." +
      (provider() === "openrouter" ? " Free models there may keep or learn from it." : "") + " The page and note are saved to your private GitHub data.";
  }
  fillModels([]);
  pick.addEventListener("change", () => { localStorage.setItem(CHOICE, pick.value); key.value = ""; showService(); });
  // the key box: Save key or Enter keeps what was typed, in this browser only
  const saveTyped = () => { if (key.value.trim()) { window.AskAi.setKey(provider(), key.value); key.value = ""; showKey(); } };
  saveKey.addEventListener("click", saveTyped);
  key.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); saveTyped(); } });
  keyChange.addEventListener("click", () => { showKey(true); key.focus(); });

  open.addEventListener("click", async () => {
    window.FreeModels.load().then(list => { if (!busy) fillModels(list); });
    showService();
    if (!busy) status("");
    const tourEnd = document.querySelector('.tour-bar:not(.pm):not([hidden]) [title="✕ End"]');
    if (tourEnd) tourEnd.click();
    box.hidden = false;
    box.classList.remove("mini");
    size.textContent = "▁";
    chat.refresh();
    layout();
    target.load();
  });
  close.addEventListener("click", hide);

  const label = path => path.replace(/\.(txt|md)$/i, "").replace("/", " · ");
  const listSources = paths => found.replaceChildren(new Option(paths.length ? "Choose a chapter or lesson" : "Nothing saved in GitHub yet", ""), ...paths.map(p => new Option(label(p), p)));
  async function loadSources() {
    if (!sources.length) sources = (await fetch("/api/sources").then(r => r.json()).catch(() => ({}))).files || [];
    listSources(sources);
  }
  open.addEventListener("click", loadSources);

  // Puts the chosen file in the text box, so what will be sent is always visible.
  async function take(path) {
    const got = await fetch("/api/sources?file=" + encodeURIComponent(path)).then(r => r.json()).catch(() => ({}));
    if (!got.ok) return status("I could not read that file from GitHub. Try again.");
    text.value = got.content;
    from = path.split("/").pop();
    found.value = path;
    const course = path.split("/")[0], target = [...folder.options].find(o => o.value.toLowerCase().replace(/ /g, "-") === course);
    const learning = [...folder.options].find(o => o.value === "Learning");
    if (target || learning) folder.value = (target || learning).value;
    status("Ready: " + label(path) + ". Tap Make page.");
  }
  found.addEventListener("change", () => { if (found.value) take(found.value); });

  async function fromPrompt() {
    asked = ask.value.trim();
    if (!asked) return listSources(sources);
    await loadSources();
    const hits = window.PageMakerCore.pickSource(sources, asked);
    if (hits.length === 1) return take(hits[0]);
    text.value = "";
    if (hits.length) listSources(hits);
    status(hits.length ? "More than one match. Choose one from the list." : "No match. Try the name and number, like: react 43");
  }
  ask.addEventListener("change", fromPrompt);

  file.addEventListener("change", async () => {
    const chosen = file.files[0];
    if (!chosen) return;
    let content = (await chosen.text()).replace(/^\uFEFF/, "");
    if (/\.(vtt|srt)$/i.test(chosen.name)) content = content.split(/\r?\n/).filter(l => !/-->|^\d+$|^WEBVTT/.test(l.trim())).join("\n");
    text.value = content;
    from = chosen.name;
  });
  text.addEventListener("input", () => { from = "pasted text"; });

  const wait = seconds => new Promise(r => setTimeout(r, seconds * 1000));

  let answeredBy = "", finish = "";
  async function model(messages, again, extra) {
    const id = provider(), to = service();
    const res = await fetch(to.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem(KEY + id) },
      body: JSON.stringify({ model: to.model, messages, temperature: 0.2, ...(extra || to.extra) })
    }).catch(() => { throw new Error("I could not reach " + to.name + ". Check the internet connection."); });
    if (res.status === 429 && !again) {
      const seconds = Number(res.headers.get("retry-after")) || 65;
      if (seconds <= 120) { status("Free limit for this minute. Waiting " + seconds + " seconds…"); await wait(seconds); return model(messages, true, extra); }
    }
    if (res.status === 401) { window.AskAi.setKey(id, ""); showKey(true); throw new Error(to.name + " did not accept the key. Paste it again."); }
    const reply = await res.json().catch(() => ({}));
    const content = reply.choices && reply.choices[0] && reply.choices[0].message && reply.choices[0].message.content;
    if (res.ok && content) { answeredBy = reply.model || to.model; finish = reply.choices[0].finish_reason || ""; return content; }
    if (res.status === 413) throw new Error("That is too much text for the free limit. Use a shorter piece.");
    if (res.status === 429) throw new Error("The free limit is reached for now. Try later, or choose the other model.");
    const why = String((reply.error && reply.error.message) || "").slice(0, 200);
    throw new Error(to.name + " has a problem (" + res.status + ")." + (why ? " It says: " + why : " Try again."));
  }

  // One part of the material to one saved page. The model gets one chance to fix a refused draft.
  async function makePage(rules, part, source) {
    const core = window.PageMakerCore, messages = core.messages(rules, part);
    let draft, problems;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const reply = await model(messages);
      try { draft = core.parse(reply); core.repair(draft); problems = core.check(draft); }
      catch (_) { problems = ["The reply was not valid JSON."]; }
      if (!problems.length) break;
      messages.splice(2, 2, { role: "assistant", content: reply.slice(0, 3000) }, { role: "user", content: "Fix these and reply with the full JSON again:\n- " + problems.join("\n- ") });
    }
    if (problems.length) throw new Error("The model's draft was not good enough, so nothing was saved. Try again.");
    const links = [...new Set(part.match(/https?:\/\/[^\s)\]>"']+/g) || [])];
    return save(draft, core.note(draft, links, answeredBy, [source]), source, target.folderName());
  }

  async function save(draft, md, source, into) {
    const page = window.PageMakerCore.board(draft, into, new Date().toISOString(), [source]);
    const res = await fetch("/api/pages/import", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder: into, newFolder: target.isNew(into), page, md }) });
    const saved = await res.json().catch(() => ({}));
    if (!saved.ok) throw new Error("The page was made but not saved: " + (saved.error || res.status));
    return saved;
  }

  const lock = on => { busy = go.disabled = pick.disabled = on; chat.lock(on); };
  /**
   * Says in the chat why nothing was sent. When the key is what is missing, the buttons to fix it are right there.
   * @param {object} show the chat window's ways of showing things
   * @param {string} why the message
   */
  function explain(show, why) {
    if (window.AskAi.hasKey(provider())) return void show.note(why);
    const ways = [el("button", { type: "button", className: "btn", textContent: "Add the " + service().name + " key" })];
    ways[0].addEventListener("click", () => { chat.openMenu(); showKey(true); key.scrollIntoView({ block: "nearest" }); });
    if (provider() === "openrouter" && window.AskAi.hasKey("groq")) {
      const useGroq = el("button", { type: "button", className: "btn", textContent: "Use Groq instead" });
      useGroq.addEventListener("click", () => {
        pick.value = "groq";
        pick.dispatchEvent(new Event("change"));
        show.note("Groq is chosen. Send your message now.");
      });
      ways.push(useGroq);
    }
    show.note(why, ...ways);
  }
  function takeKey() {
    if (key.value.trim()) { window.AskAi.setKey(provider(), key.value); key.value = ""; showKey(); }
    if (!window.AskAi.hasKey(provider())) {
      showKey();
      return "Paste your " + service().name + " key in the key box first" + (provider() === "openrouter" && window.AskAi.hasKey("groq") ? ", or choose Groq in the model list." : ".");
    }
    if (!target.folderName()) return folder.value ? "Type a name for the new folder first (tap +)." : "The folder list has not loaded. Check the GitHub connection.";
    return "";
  }

  /** Drops the drafted page kept for a reload, so a saved or cleared chat does not come back. */
  const forgetDraft = () => { try { localStorage.removeItem(DRAFT); } catch (_) {} };

  /**
   * Writes a chat into the chosen folder's chat-logs in the private GitHub data.
   * @param {{name: string, path: ?string, content: string}} log path is set once this chat has its file
   * @returns {Promise<{path: string, url: string}>} where it was saved
   */
  async function storeChat({ name, path, content }) {
    const into = target.current() ? target.current().folder : target.folderName();
    if (!path && !into) throw new Error("The folder list has not loaded. Check the GitHub connection.");
    const res = await fetch("/api/chat-log", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder: into, newFolder: target.isNew(into), name, path, content }) });
    const saved = await res.json().catch(() => ({}));
    if (!saved.ok) throw new Error(saved.error || "GitHub answered " + res.status + ".");
    forgetDraft();
    return saved;
  }

  /**
   * Shows a draft with its button: "Create page" for a new page, "Update page" for changes to an existing one.
   * It stays in this browser until it is saved.
   * @param {object} show the chat window's ways of showing things
   * @param {object} waiting the draft: {draft, md, ...} for a new page, or {page, patches, says} for an update
   */
  function offer(show, waiting) {
    const stored = JSON.stringify(waiting);
    const saved = () => { if (localStorage.getItem(DRAFT) === stored) localStorage.removeItem(DRAFT); };
    if (waiting.patches) {
      show.draft("Changes to “" + waiting.page.name + "”\n" + waiting.says + "\nThe same page and note are changed. The rest stays. Not checked and no verified sources.",
        async name => {
          const page = await update(waiting);
          if (name && name !== page.name) Object.assign(page, await rename(page, name));
          saved();
          if (window.__sketchpadOpenPage) window.__sketchpadOpenPage(page.id);
          return page;
        }, { button: "Update page", doing: "Updating the page…", done: "✅ Page updated.", name: waiting.page.name });
      return;
    }
    const d = waiting.draft;
    show.draft("Ready: " + d.title + "\nBoxes: " + d.boxes.map(b => b.name).join(", ") + "\nWritten by " + waiting.by + ". Not checked and no verified sources.",
      async name => {
        const md = waiting.md.replace(/^# .*/, () => "# " + name); // the note carries the same name
        const page = await save({ ...d, title: name }, md, waiting.from, target.folderName() || waiting.folder);
        saved();
        target.set({ id: page.id, name: page.name, folder: target.folderName() || waiting.folder }, true); // further changes go to this page
        return page;
      }, { button: "Create page", doing: "Creating the page…", done: "✅ Page created.", name: d.title });
  }

  /**
   * Gives an existing page a new name in the page list. Its files keep their names, so links to it still work.
   * @param {{id: string, folder: string}} page
   * @param {string} name
   * @returns {Promise<{name: string}>}
   */
  async function rename(page, name) {
    const res = await fetch("/api/pages/rename", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: page.id, name }) });
    const done = await res.json().catch(() => ({}));
    if (!done.ok) throw new Error("The changes are saved, but the name was not changed: " + (done.error || res.status));
    target.set({ id: page.id, name: done.name, folder: page.folder }, true);
    return { name: done.name };
  }

  /**
   * Writes the waiting changes into the same board file and note.
   * @param {{page: object, patches: object[]}} waiting
   * @returns {Promise<{id: string, name: string}>}
   */
  async function update({ page, patches }) {
    const res = await fetch("/api/pages/update", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: page.id, patches }) });
    const saved = await res.json().catch(() => ({}));
    if (!saved.ok) throw new Error("The page was not updated: " + (saved.error || res.status));
    return saved;
  }

  /**
   * The saved board and note of the page being updated.
   * @param {{id: string}} page
   * @returns {Promise<{board: object, md: string}>}
   */
  async function readPage(page) {
    const get = async url => { const r = await fetch(url, { cache: "no-store" }); const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error("I could not read the page “" + page.name + "” from GitHub. " + (j.error || r.status)); return j; };
    const id = encodeURIComponent(page.id);
    const [board, doc] = await Promise.all([get("/api/board?page=" + id), get("/api/page-doc?page=" + id)]);
    return { board, md: doc.content || "" };
  }

  /**
   * One chat turn about the page being updated: an answer, or changes that wait for "Update page".
   * Changes not yet saved are kept and the new ones are added on top of them.
   * @param {string} typed what the owner said
   * @param {object} show the chat window's ways of showing things
   * @returns {Promise<void>}
   */
  function shouldForwardLivePatch() {
    if (window.__sketchpadLiveWs) return true;
    if (window.__sketchpadLiveSession && typeof window.__sketchpadLiveSession.isEnabled === "function" && window.__sketchpadLiveSession.isEnabled()) return true;
    if (!window.__sketchpadCloudMode) return true;
    const h = typeof location !== "undefined" ? location.hostname : "";
    return h === "localhost" || h === "127.0.0.1";
  }

  function forwardLivePatch(pageId, step, ops, items, state) {
    if (!shouldForwardLivePatch()) return;
    try {
      fetch("/api/live-patch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId, step, ops, items, status: state || "drawing" })
      }).catch(() => {});
    } catch (_) {}
  }

  async function streamModel(messages, again, extra, onChunk) {
    const id = provider(), to = service();
    const ap = window.AiProviders;
    if (!ap || !ap.PROVIDERS || !ap.PROVIDERS[id]) {
      const reply = await model(messages, again, extra);
      if (onChunk) await onChunk(reply, reply);
      return reply;
    }
    let full = "";
    answeredBy = to.model;
    finish = "";
    try {
      await ap.ask({
        provider: id,
        model: to.model,
        key: localStorage.getItem(KEY + id) || "",
        messages,
        extra: { temperature: 0.2, ...(extra || to.extra) },
        timeout: 30000,
        onModel: name => { answeredBy = name; },
        onFinish: reason => { finish = reason; },
        onText: async piece => {
          full += piece;
          if (onChunk) await onChunk(piece, full);
        }
      });
    } catch (err) {
      if (err && err.status === 429 && !again) {
        const seconds = err.retryAfter || 65;
        if (seconds <= 120) {
          status("Free limit for this minute. Waiting " + seconds + " seconds…");
          await wait(seconds);
          return streamModel(messages, true, extra, onChunk);
        }
      }
      if (err && err.status === 401) {
        window.AskAi.setKey(id, "");
        showKey(true);
        throw new Error(to.name + " did not accept the key. Paste it again.");
      }
      throw err;
    }
    if (!full) throw new Error(to.name + " gave an empty reply. Try again.");
    return full;
  }

  async function changeTurn(typed, show) {
    const core = window.PageUpdateCore, page = target.current();
    let pending = [];
    try { const left = JSON.parse(localStorage.getItem(DRAFT)); if (left && left.patches && left.page.id === page.id) pending = left.patches; } catch (_) {}
    status("Reading the page…");
    const saved = await readPage(page);
    const now = core.applyAll(saved.board, saved.md, pending);
    const seen = core.describe(now.board), note = core.outline(now.md, typed);
    const attached = window.Attach ? window.Attach.pick(typed, 2000).text : "";
    const extra = provider() === "groq" ? { max_tokens: 3500, reasoning_effort: "low" } : service().extra;
    const messages = [{ role: "system", content: core.system(rules) }, ...earlier(), ...history.slice(-2),
      { role: "user", content: "PAGE: " + page.name + "\n" + seen.text + "\n\nNOTE:\n" + note.text + "\n\nThe owner says:\n" + typed.slice(0, 6000) +
        (attached ? "\n\nATTACHED (parts of the owner's files; use them as material):\n" + attached : "") }];
    const asked = messages.length;
    const live = window.__sketchpadLive;
    const canPaintLive = !!(live && typeof live.applyBoardDelta === "function" && (!live.getPageId || !live.getPageId() || String(live.getPageId()) === String(page.id)));
    const preLiveItems = canPaintLive && live.getItems ? live.getItems() : null;
    for (let attempt = 1; ; attempt++) {
      status(attempt === 1 ? "Writing…" : "The changes were not complete. Asking the model to fix them…");
      setLivePace("off");
      let appliedCount = 0, liveBoard = now.board, liveBubble = null;
      const liveStamp = Date.now().toString(36);
      const restoreLive = () => {
        if (canPaintLive && preLiveItems && appliedCount > 0) live.applyBoardDelta(preLiveItems);
        if (liveBubble && liveBubble.parentNode) liveBubble.remove();
        liveBubble = null;
      };
      let reply;
      try {
        reply = await streamModel(messages, false, extra, (_piece, full) => {
          if (typeof core.extractSpokenSoFar === "function" && typeof show.streamModel === "function") {
            const spoken = core.extractSpokenSoFar(full);
            if (spoken.text) liveBubble = show.streamModel(spoken.text, liveBubble);
          }
          if (typeof core.extractCompletedChanges === "function") {
            const scanned = core.extractCompletedChanges(full);
            if (scanned.changes.length > appliedCount) {
              const resolved = core.resolve(scanned.changes, seen, liveStamp);
              const newOps = resolved.ops.slice(appliedCount);
              appliedCount = scanned.changes.length;
              if (newOps.length) {
                liveBoard = core.apply(liveBoard, newOps).board;
                if (canPaintLive) live.applyBoardDelta(liveBoard.items);
                setLivePace("drawing", appliedCount);
                status("Drawing step " + appliedCount + "…");
                forwardLivePatch(page.id, appliedCount, newOps, liveBoard.items, "drawing");
              }
            }
          }
        });
      } catch (e) {
        restoreLive();
        setLivePace("off");
        throw e;
      }
      const got = core.extract(reply, finish);
      if (got.kind === "chat") {
        setLivePace("off");
        if (typeof show.finishStreamModel === "function") show.finishStreamModel(liveBubble, got.text);
        else show.model(got.text);
        history.push({ role: "user", content: typed.slice(0, 2000) }, { role: "assistant", content: got.text.slice(0, 2000) });
        count(typed, got.text);
        return;
      }
      const found = core.resolve(got.changes, seen, liveStamp);
      const problems = [...got.problems, ...found.problems];
      if (!problems.length) {
        const finalApplied = core.apply(now.board, found.ops);
        if (canPaintLive && found.ops.length) live.applyBoardDelta(finalApplied.board.items);
        if (appliedCount > 0 || found.ops.length > 0) {
          const steps = appliedCount || found.ops.length;
          setLivePace("caught_up", steps);
          forwardLivePatch(page.id, steps, [], finalApplied.board.items, "caught_up");
        } else {
          setLivePace("off");
        }
        const patch = { ops: found.ops, notes: got.notes, drops: found.drops, unseen: note.unseen };
        const patches = [...pending, patch];
        const waiting = { page, patches, says: core.summary(core.applyAll(saved.board, saved.md, patches)) };
        if (typeof show.finishStreamModel === "function") show.finishStreamModel(liveBubble, got.said);
        else show.model(got.said);
        try { localStorage.setItem(DRAFT, JSON.stringify(waiting)); } catch (_) {}
        offer(show, waiting);
        count(typed, got.said, got.notes);
        history.push({ role: "user", content: typed.slice(0, 2000) }, { role: "assistant", content: got.said.slice(0, 500) });
        return;
      }
      restoreLive();
      setLivePace("off");
      if (attempt === 3) throw new Error("The model did not give usable changes, so nothing was changed. Try again, or ask for less at a time. (" + problems[0] + ")");
      messages.splice(asked, 2, { role: "assistant", content: reply.slice(0, 3000) },
        { role: "user", content: "Fix these and send both blocks again, complete:\n- " + problems.join("\n- ") });
    }
  }

  // One chat turn. A reply that holds a page is checked and sent back to be fixed if needed. It is saved, with no
  // copying, only when the owner taps "Create page".
  let rules = null;
  const history = [];
  let summary = ""; // what earlier chats were about, sent along so the model can follow
  /** @returns {Array<{role:string,content:string}>} the earlier chats as two messages, or none */
  const earlier = () => summary ? [{ role: "user", content: "Summary of our earlier chat, for context:\n" + summary }, { role: "assistant", content: "Noted." }] : [];

  /**
   * Starts a new chat: the old one is folded away and put into a few lines. It works without the summary too,
   * so a failed model call never leaves the chat stuck at its limit.
   * @param {object} show the chat window's ways of showing things
   * @returns {Promise<void>}
   */
  async function newChat(show) {
    if (busy) return;
    forgetDraft();
    target.set(null, true); // a new chat makes a new page unless one is opened again
    if (!history.length) {
      chatLength = 0;
      showUsed();
      show.restart("");
      return show.note("New chat started.");
    }
    lock(true);
    say2 = show.progress;
    let failed = takeKey();
    if (!failed) {
      try {
        status("Summing up this chat…");
        const talk = history.map(m => (m.role === "user" ? "Owner: " : "Model: ") + m.content.slice(0, 600)).join("\n").slice(-6000);
        const extra = provider() === "groq" ? { max_tokens: 900, reasoning_effort: "low" } : service().extra;
        const reply = await model([{ role: "system", content: "Sum up this chat in at most five short bullet points: the topic, what was decided, the pages drafted and what is still open. Only the bullets." },
          { role: "user", content: (summary ? "Before this chat:\n" + summary + "\n\n" : "") + talk }], false, extra);
        summary = reply.replace(/<think>[\s\S]*?<\/think>/g, "").trim().slice(0, 1500);
      } catch (e) { failed = e.message; }
    }
    history.length = 0;
    chatLength = 0;
    showUsed();
    show.restart(failed ? "" : summary);
    show.note(failed ? "New chat started without a summary. " + failed : "New chat started.");
    say2 = null;
    show.progress("");
    lock(false);
  }
  async function chatSend(typed, show) {
    if (busy) return false;
    const missing = takeKey();
    if (missing) { explain(show, missing); return false; }
    const core = window.PageMakerCore;
    const chosen = target.folderName();
    // Groq's free tier counts the reply room against its limit; chat replies are not forced to be JSON.
    const attached = window.Attach ? window.Attach.pick(typed, 3000).text : "";
    const extra = provider() === "groq" ? { max_tokens: attached ? 3800 : 4500, reasoning_effort: "low" } : service().extra;
    lock(true);
    say2 = show.progress;
    show.you(typed);
    try {
      if (rules === null) rules = (await fetch("/api/guide").then(r => r.json()).catch(() => ({}))).content || "";
      if (target.current()) await changeTurn(typed, show);
      else {
      const messages = [{ role: "system", content: core.chatSystem(rules) }, ...earlier(), ...history.slice(-4), { role: "user", content: "(Chosen folder: " + chosen + ")\n" + typed.slice(0, 13000) +
        (attached ? "\n\nATTACHED (parts of the owner's files; use them as material):\n" + attached : "") }];
      const asked = messages.length;
      for (let attempt = 1; ; attempt++) {
        status(attempt === 1 ? "Writing…" : "The page was not complete. Asking the model to fix it…");
        const reply = await model(messages, false, extra);
        const got = core.extract(reply, finish);
        if (got.kind === "chat") { show.model(got.text); history.push({ role: "user", content: typed.slice(0, 2000) }, { role: "assistant", content: got.text.slice(0, 2000) }); count(typed, got.text); break; }
        if (!got.problems.length) {
          const by = answeredBy;
          show.model(got.said);
          const waiting = { draft: got.draft, md: core.chatNote(got.draft, got.notes, by), from: "chat: " + typed.slice(0, 80), by, folder: chosen };
          try { localStorage.setItem(DRAFT, JSON.stringify(waiting)); } catch (_) {}
          offer(show, waiting);
          count(typed, got.said, got.notes);
          history.push({ role: "user", content: typed.slice(0, 2000) }, { role: "assistant",
            content: "I drafted the page \"" + got.draft.title + "\" with these boxes: " + got.draft.boxes.map(b => b.name).join(", ") + "." });
          break;
        }
        if (attempt === 3) throw new Error("The model did not give a complete page, so nothing was saved. Try again or choose another model. (" + got.problems[0] + ")");
        messages.splice(asked, 2, { role: "assistant", content: reply.slice(0, 3000) },
          { role: "user", content: "Fix these and send both blocks again, complete:\n- " + got.problems.join("\n- ") });
      }
      }
    } catch (e) { explain(show, e.message); }
    say2 = null;
    show.progress("");
    lock(false);
    return true;
  }

  try { const left = JSON.parse(localStorage.getItem(DRAFT)); if (left) offer(chat.show, left); } catch (_) {}

  go.addEventListener("click", async () => {
    if (busy) return;
    if (ask.value.trim() !== asked) await fromPrompt();
    const material = text.value.trim();
    if (material.length < 200) return status("Choose a chapter, or paste at least a few paragraphs.");
    const missing = takeKey();
    if (missing) return status(missing);
    lock(true);
    const parts = window.PageMakerCore.split(material), made = [], source = from;
    try {
      const rules = (await fetch("/api/guide").then(r => r.json()).catch(() => ({}))).content || "";
      for (let i = 0; i < Math.min(parts.length, MOST); i++) {
        if (i) { status("Waiting a minute before the next page (free limit)…"); await wait(65); }
        status("Making page " + (i + 1) + " of " + Math.min(parts.length, MOST) + "… keep this screen open.");
        made.push(await makePage(rules, parts[i], source));
      }
      status("Saved. Written by " + answeredBy + "." + (parts.length > MOST ? " Only the first " + MOST + " parts were made; paste the rest next." : ""));
    } catch (e) { status(e.message); }
    lock(false);
    for (const page of made) say.append(el("br", {}), el("a", { href: "?page=" + encodeURIComponent(page.id), textContent: "Open “" + page.name + "”" }));
  });
})();
