/*
 * page-chat.js
 * One job: the chat inside the "Make page" window, with the abilities of Ask AI: the conversation, "Create page",
 * hands-free voice (js/voice-talk.js: words appear in the box; Auto-send or Review), answers read aloud (js/voices.js) and attached files
 * (js/attach.js, shared with Ask AI). It only shows and listens. js/page-maker.js talks to the model.
 */
(function () {
  "use strict";
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const button = (text, title) => { const b = el("button", { type: "button", className: "btn", textContent: text, title: title || text }); b.setAttribute("aria-label", b.title); return b; };

  // Technical names that speech to text often gets wrong. What was heard stays editable before Send (not in Talk).
  const NAMES = [[/\b(long|land|lang|line) ?graph\b/gi, "LangGraph"], [/\b(long|lang) ?chain\b/gi, "LangChain"]];
  const fixNames = text => NAMES.reduce((t, [heard, name]) => t.replace(heard, name), String(text));
  // Long texts are spoken in short pieces, as some phones cut off a long one.
  const pieces = text => (String(text).replace(/[*#`_>|]+/g, " ").match(/[^.!?\n]+[.!?]*/g) || []).map(s => s.trim()).filter(Boolean);
  const ALOUD = "sketchpad_page_aloud_v1";
  const SENDING = "sketchpad_page_sending_v1"; // "auto" or "review", as last chosen

  // send(text, show) does one turn. It resolves to false when nothing was sent, so the typed text is kept.
  // whisper (optional): { ready(), text(recording) } turns a recording into words, far better with technical names
  // than the browser's own recognition. Talk uses it when ready (js/voice-talk.js).
  // fresh(show) starts a new chat, keeping a summary of this one. full() says why nothing more can be sent, or "".
  function create({ send, whisper, fresh, full, store }) {
    document.head.appendChild(el("style", { textContent:
      ".pm .log{flex:1 1 0;min-height:80px;overflow-y:auto;font-size:15px;line-height:1.45}.pm .log>div{white-space:pre-wrap;margin:6px 0;padding:8px 10px;border-radius:12px;background:var(--bg-base);width:fit-content;max-width:92%}" +
      ".pm .log>.you{margin-left:auto;background:#E07B10;color:#111;cursor:pointer}.pm .log a{display:block;padding:8px 0}" +
      ".pm .log>.summary{max-width:100%;border:1px dashed #E07B10;font-size:14px}.pm .log>.old{max-width:100%;width:100%;box-sizing:border-box}.pm .log>.old>summary{min-height:36px}" +
      ".pm .old>div{white-space:pre-wrap;margin:6px 0;padding:8px 10px;border-radius:12px;background:var(--bg-base)}.pm .old>.you{background:#E07B10;color:#111}" +
      ".pm .log .btn{display:block;margin-top:8px;min-height:44px}.pm .chat{display:flex;flex-direction:column;flex:1 0 auto;min-height:0}" +
      // the input, as in the Claude app: one rounded box, the words on top and a slim bar of controls inside its lower edge
      ".pm .composer{position:relative;margin-top:4px;padding:2px 6px 4px;border:1px solid var(--border-strong);border-radius:18px;background:var(--bg-base)}" +
      ".pm .composer textarea{margin:0;padding:6px 4px;border:0;background:transparent;outline:none;max-height:20vh;resize:none}.pm .composer>p{margin:0 4px}" +
      ".pm .bar{display:flex;align-items:center;gap:4px}.pm .bar .btn{flex:none;min-height:36px;min-width:36px;padding:2px 6px;border-radius:18px;white-space:nowrap}" +
      ".pm .bar select{flex:1 1 0;min-width:0;width:auto;margin:0;padding:4px 0;border:0;background:var(--bg-base);font-size:13px}" +
      ".pm .bar .plus{font-size:20px}.pm .bar .talk{font-size:20px;border-color:#E07B10}.pm .bar .send{min-width:44px;font-weight:700;background:#E07B10;border-color:#E07B10;color:#111}" +
      ".pm .bar .on,.pm .menu .on{background:#E07B10;color:#111}.pm .bar .gap{flex:1}" +
      // the "+" menu opens over the chat and closes again, so it takes no reading room
      ".pm .menu{position:absolute;left:0;right:0;bottom:calc(100% + 4px);z-index:3;overflow-y:auto;box-sizing:border-box;padding:8px;border-radius:14px;border:1px solid var(--border-strong);background:var(--bg-elevated);box-shadow:0 -6px 24px rgba(0,0,0,.45)}" +
      ".pm .menu .tools{display:flex;flex-wrap:wrap;gap:6px}.pm .menu .tools .btn{flex:1 1 30%;min-height:44px;padding:4px 8px;white-space:nowrap}.pm .menu .tools select{flex:1 1 100%}" +
      ".pm .auto{display:flex;gap:6px;align-items:center;min-height:44px;font-size:13px;cursor:pointer;white-space:nowrap;touch-action:pan-y;user-select:none}" +
      ".pm .auto input{appearance:none;-webkit-appearance:none;width:36px;height:20px;flex:none;margin:0;padding:0;border:0;border-radius:10px;background:#55607f;position:relative;cursor:pointer}" +
      ".pm .auto input::after{content:'';position:absolute;top:2px;left:18px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}" +
      ".pm .auto input:checked{background:#E07B10}.pm .auto input:checked::after{left:2px}" +
      ".pm .state{display:flex;gap:8px;align-items:center}.pm .dot{flex:none;width:14px;height:14px;border-radius:50%;display:none}" +
      ".pm .dot[data-state]{display:block;background:#E07B10}.pm .dot[data-state=listening]{background:#e5484d;animation:pm-pulse 1.2s infinite}" +
      ".pm .dot[data-state=hearing]{background:#3ecf5e}@keyframes pm-pulse{50%{opacity:.3}}" }));
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const log = el("div", { className: "log" });
    log.setAttribute("aria-live", "polite");
    const progress = el("p", { className: "say" });
    const dot = el("span", { className: "dot" }), hint = el("span", {}), state = el("p", { className: "say state" }, dot, hint);
    /**
     * Writes the status line.
     * @param {string} words
     * @param {string} [kind] dot state: listening, hearing or working
     */
    const say = (words, kind) => { hint.textContent = words || ""; if (kind) dot.dataset.state = kind; else delete dot.dataset.state; };
    const input = el("textarea", { rows: 1, placeholder: "Type or speak a topic", enterKeyHint: "send" });
    // The same icons, in the same place beside the box, as in Ask AI (js/tour.js).
    const talk = button("☁️", "Talk: speak with the AI, hands free");
    // Auto send is one small slide switch: knob LEFT is on (a pause sends), knob RIGHT is off (read, then tap Send).
    const autoBox = el("input", { type: "checkbox" });
    autoBox.setAttribute("role", "switch");
    const autoSwitch = el("label", { className: "auto", title: "Slide left: a pause of 5 seconds sends. Slide right: read, then tap Send." }, autoBox);
    const autoName = el("span", {});
    autoSwitch.append(autoName);
    const submitBtn = button("Send ➤", "Send (Enter)");
    submitBtn.classList.add("send");
    talk.classList.add("talk");
    const sound = button("🔊 Read aloud", "Read answers aloud"), voice = el("select", { title: "Voice that reads aloud" });
    const files = button("📎 Files", "Attach notes or code"), folder = button("📁 Folder", "Attach a folder"), drop = button("✕ Remove", "Remove all attached files");
    const attached = el("p", { className: "say" });
    const picker = whole => {
      const p = el("input", { type: "file", multiple: true, hidden: true, webkitdirectory: whole });
      p.addEventListener("change", async () => { const r = await window.Attach.add(p.files); p.value = ""; showAttached(r.skipped); });
      return p;
    };
    const filePicker = picker(false), folderPicker = picker(true);
    const keep = button("💾 Save chat", "Save this chat to a file"), newChat = button("✚ New chat", "New chat, keeping a short summary of this one");
    const plus = button("+", "More: new chat, save, attach, voice and settings");
    plus.classList.add("plus");
    plus.setAttribute("aria-expanded", "false");
    const menu = el("div", { className: "menu", hidden: true }, el("div", { className: "tools extras" }, newChat, keep, sound, files, folder, drop, voice));
    const bar = el("div", { className: "bar" }, plus, el("span", { className: "gap" }), talk, submitBtn);
    menu.append(el("div", { className: "row-auto" }, autoSwitch));
    submitBtn.hidden = true;
    input.addEventListener("input", () => { submitBtn.hidden = !input.value.trim(); });
    const composer = el("div", { className: "composer" }, menu, attached, input, bar);
    const element = el("div", { className: "chat" }, log, progress,
      // only the status sits between the chat and the input box; every control is inside or behind that box
      state, composer, filePicker, folderPicker);
    /**
     * Opens or closes the "+" menu, no taller than the room above the input box.
     * @param {boolean} [open] left out: the other of what it is now
     */
    function showMenu(open = menu.hidden) {
      menu.hidden = !open;
      plus.setAttribute("aria-expanded", String(open));
      if (open) menu.style.maxHeight = Math.max(160, composer.getBoundingClientRect().top - element.getBoundingClientRect().top - 8) + "px";
    }
    plus.addEventListener("click", () => showMenu());
    // touching the chat or the text closes the menu, and so does a button in its first row
    for (const area of [log, input]) area.addEventListener("pointerdown", () => showMenu(false));
    menu.firstChild.addEventListener("click", e => { if (e.target.closest("button") && e.target !== sound) showMenu(false); });
    /** Makes the text box as tall as its text. */
    const grow = () => { input.style.height = "auto"; if (input.scrollHeight) input.style.height = input.scrollHeight + 4 + "px"; input.scrollTop = input.scrollHeight; };

    let on = false, phrase = null, speaking = false; // hands free state, used by the switch and the listening below
    // Auto send on or off: what a finished message does. The last choice is remembered in this browser.
    let sending = "auto";
    try { sending = localStorage.getItem(SENDING) === "review" ? "review" : "auto"; } catch (_) {}
    /**
     * Shows the switch and its words, and remembers the choice.
     * @param {boolean} on true when a pause sends by itself
     */
    function setAuto(on) {
      autoBox.checked = on;
      autoName.textContent = on ? "Auto send on" : "Auto send off";
      autoBox.setAttribute("aria-label", on ? "Auto send on" : "Auto send off");
      sending = on ? "auto" : "review";
      try { localStorage.setItem(SENDING, sending); } catch (_) {}
    }
    setAuto(sending === "auto");
    /**
     * The owner flips the switch. Off takes effect at once: what is being heard now waits for Send.
     * @param {boolean} wanted true for auto send
     */
    function flip(wanted) {
      setAuto(wanted);
      if (wanted) return;
      on = false;
      if (phrase && !phrase.over()) { phrase.hold(); showMode(); }
    }
    autoBox.addEventListener("change", () => flip(autoBox.checked)); // a tap
    // A swipe: left turns auto send on, right turns it off. The click that follows a swipe must not flip it back.
    let from = null, swiped = false;
    autoSwitch.addEventListener("pointerdown", e => { from = e.clientX; swiped = false; try { autoSwitch.setPointerCapture(e.pointerId); } catch (_) {} });
    autoSwitch.addEventListener("pointerup", e => {
      const moved = from === null ? 0 : e.clientX - from;
      from = null;
      if (Math.abs(moved) < 12) return;
      swiped = true;
      flip(moved < 0);
    });
    autoSwitch.addEventListener("click", e => { if (swiped) { e.preventDefault(); swiped = false; } });

    function showAttached(skipped) {
      const names = window.Attach ? window.Attach.names() : [];
      drop.hidden = !names.length;
      attached.textContent = (names.length ? names.length + " attached: " + names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "") + ". Matching parts are sent with your message." : "") +
        (skipped ? " " + skipped + " left out (not text, too big, or may hold secrets)." : "");
    }
    files.addEventListener("click", () => filePicker.click());
    folder.addEventListener("click", () => folderPicker.click());
    drop.addEventListener("click", () => { window.Attach.clear(); showAttached(0); });
    files.hidden = folder.hidden = !window.Attach;

    // ---------- Reading aloud ----------
    const voices = window.Voices;
    let aloud = true, reading = 0; // reading: a new number drops the pieces still to be said
    try { aloud = localStorage.getItem(ALOUD) !== "off"; } catch (_) {}
    let waiting = []; // what this turn added, to be read when the turn is over
    const hush = () => { reading++; if (voices) voices.stop(); };
    function read(done) {
      const parts = pieces(waiting.join(". ")), mine = ++reading;
      waiting = [];
      if (!aloud || !voices || !voices.supported()) return done();
      (function next(i) {
        if (mine !== reading) return;
        if (i >= parts.length) return done();
        // some phones never report the end of a piece, which left Talk stuck on "Speaking": move on after a while
        let moved = false;
        const go = () => { if (moved || mine !== reading) return; moved = true; clearTimeout(timer); next(i + 1); };
        const timer = setTimeout(() => { if (mine !== reading) return; voices.stop(); go(); }, parts[i].split(/\s+/).length * 840 + 6000);
        voices.speak(parts[i], { rate: 1, onend: go, onerror: cut => { if (!cut) go(); } });
      })(0);
    }
    function showSound() { sound.textContent = aloud ? "🔊 Read aloud on" : "🔇 Read aloud off"; }
    sound.addEventListener("click", () => { aloud = !aloud; try { localStorage.setItem(ALOUD, aloud ? "on" : "off"); } catch (_) {} if (!aloud) hush(); showSound(); });
    showSound();
    sound.hidden = voice.hidden = !voices;
    if (voices) {
      const fill = () => { voice.replaceChildren(...voices.list().map(v => new Option(v.label, v.id))); voice.value = voices.chosen(); };
      fill();
      voices.changed(fill);
      voice.addEventListener("change", () => { voices.choose(voice.value); waiting = ["This is how I sound."]; read(() => {}); });
    }

    // ---------- Listening ----------
    // on: hands free is running (listen, send, read the answer, listen again). phrase: the message being heard.
    // speaking: an answer is being read, and ☁️ has become ✋.
    const Ear = () => window.VoiceEar;
    /**
     * @returns {boolean} true when speech can go to Whisper
     */
    const canHear = () => !!(whisper && whisper.ready() && Ear() && Ear().supported());
    const NOTHING = "I heard nothing. If you are on a voice call, end it first: it can hold the microphone.";
    const CHECK = "Read it through, correct it if needed, then tap Send.";
    /** Sets the one talk button to what a tap will do now: ☁️ start, ⏹ stop, ✋ interrupt. */
    function showMode() {
      const hearing = !!phrase && !phrase.over();
      talk.textContent = speaking ? "✋" : hearing ? "⏹" : "☁️";
      talk.title = speaking ? "Interrupt" : hearing ? "Stop talking" : "Talk: speak with the AI, hands free";
      talk.setAttribute("aria-label", talk.title);
      talk.classList.toggle("on", speaking || hearing);
    }
    /**
     * Ends hands free at once: drops the recording, stops reading aloud, shows why.
     * @param {string} [message]
     */
    function stopVoice(message) {
      on = speaking = false;
      if (phrase) phrase.cancel();
      phrase = null;
      hush();
      showMode();
      say(message);
    }
    /** Takes one spoken message (js/voice-talk.js), then sends it, waits for Send, listens again or stops. */
    function listen() {
      if (phrase) phrase.cancel();
      speaking = false;
      const auto = sending === "auto";
      const mine = phrase = window.VoiceTalk.phrase({ box: input, whisper, auto, fix: fixNames, say: (words, kind) => { if (!phrase || phrase === mine) say(words, kind); },
        done: heard => {
          if (phrase !== mine) return;
          phrase = null;
          showMode();
          if (!auto || heard.stopped) on = false;
          if (!heard.words) {
            if (heard.filler && on && !heard.held) return listen(); // only "Mm" or a cough: keep listening
            const why = heard.problem || (heard.held || heard.stopped ? "I heard no words." : NOTHING);
            stopVoice(why);
            if (why === NOTHING) add("note", why);
            return;
          }
          if (heard.problem) { on = false; return say(heard.problem + " The words shown are from the phone: check them, then tap Send."); }
          if (!on || heard.held) return say(CHECK);
          submit();
        } });
      showMode();
    }
    // The ☁️ button: interrupt, stop, or start hands free.
    talk.addEventListener("click", () => {
      if (speaking) { hush(); listen(); return; } // ✋ interrupts the reading
      if (phrase && !phrase.over()) { on = false; phrase.stop(); showMode(); return; }
      if (busy || phrase) return;
      if (!(window.SpeechRecognition || window.webkitSpeechRecognition) && !canHear()) { say("This browser cannot turn speech into text. Use Chrome."); return; }
      hush();
      if (voices) voices.unlock();
      if (canHear()) Ear().unlock();
      on = true;
      listen();
    });
    // Touching the box holds the words: nothing is sent until Send.
    input.addEventListener("focus", () => {
      if (!phrase || phrase.over()) return;
      phrase.hold();
      showMode();
      say("Held. Correct the words, then tap Send.", "working");
    });
    input.addEventListener("input", e => { if (e.isTrusted && phrase) phrase.edit(); grow(); });

    // ---------- The conversation ----------
    function add(kind, text, ...kids) {
      const last = log.lastElementChild; // the same notice is not stacked up on every tap
      if (kind === "note" && last && last.className === "note" && last.textContent === text) return;
      const bubble = el("div", { className: kind }, text, ...kids);
      log.append(bubble);
      log.scrollTop = log.scrollHeight;
      if (kind !== "you") waiting.push(text);
      return bubble;
    }
    /**
     * The owner's own message can be tapped to bring it back into the box, changed and sent again.
     * The model's replies cannot.
     * @param {HTMLElement} bubble the owner's message in the chat
     * @param {string} text what was sent
     */
    function editable(bubble, text) {
      bubble.tabIndex = 0;
      bubble.title = "Tap to edit and send again";
      bubble.setAttribute("role", "button");
      /** Puts the message back in the box. */
      const reuse = () => {
        if (phrase) stopVoice();
        input.value = text;
        grow();
        input.focus();
        say("Change it, then tap Send.");
      };
      bubble.addEventListener("click", () => { if (!String(window.getSelection())) reuse(); }); // selecting text to copy is left alone
      bubble.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); reuse(); } });
    }
    const show = {
      you: text => { input.value = ""; grow(); editable(add("you", text), text); },
      model: text => { if (text) add("model", text); },
      note: text => add("note", text),
      // A complete, checked page that waits for a tap. create() saves it and resolves to the new page.
      draft: (summary, create) => {
        const make = button("Create page");
        const after = el("div", {});
        make.addEventListener("click", async () => {
          make.disabled = true;
          after.textContent = "Creating the page…";
          try {
            const page = await create();
            make.remove();
            after.replaceChildren("✅ Page created.", el("a", { href: "?page=" + encodeURIComponent(page.id), textContent: "Open “" + page.name + "”" }));
          } catch (e) { make.disabled = false; after.textContent = e.message + ". Your draft is kept: tap Create page again."; }
          log.scrollTop = after.offsetTop + after.offsetHeight - log.offsetTop - log.clientHeight + 16; // the result must be seen
        });
        add("draft", summary, make, after);
      },
      progress: text => { progress.textContent = text; },
      // starts over with what the old chat was about on top, not read aloud; the old chat stays, folded away
      restart: summary => {
        const card = el("div", { className: "summary" }, el("strong", { textContent: "Earlier chat, in short" }), "\n" + summary);
        const old = el("details", { className: "old" }, el("summary", { textContent: "Earlier chat (tap to open)" }), ...log.childNodes);
        log.replaceChildren(old, ...(summary ? [card] : []));
        log.scrollTop = 0;
        waiting = [];
      }
    };

    /**
     * The whole conversation as Markdown, the folded earlier chats included.
     * @returns {string} empty when nothing has been said
     */
    function transcript() {
      return [...log.querySelectorAll("div.you, div.model, div.draft, div.summary")].map(b =>
        "## " + (b.classList.contains("you") ? "Me" : b.classList.contains("summary") ? "Summary" : "Model") + "\n\n" +
        [...b.childNodes].filter(n => n.nodeName !== "BUTTON").map(n => n.textContent).join("").trim()).join("\n\n");
    }
    /**
     * Saves the conversation as a .md file, named by date and time, in the private GitHub data (store()).
     * Says where it went, or that it failed; the chat itself is left as it is either way.
     * @returns {Promise<void>}
     */
    async function saveChat() {
      const text = transcript();
      if (!text) return show.note("There is nothing to save yet.");
      const now = new Date(), two = n => String(n).padStart(2, "0");
      const name = "chat-" + now.getFullYear() + "-" + two(now.getMonth() + 1) + "-" + two(now.getDate()) + "-" + two(now.getHours()) + two(now.getMinutes()) + two(now.getSeconds()) + ".md";
      say("Saving the chat to GitHub…", "working");
      let words;
      try { words = "Chat saved in your private GitHub: " + await store(name, "# Make page chat\n\n" + text + "\n"); }
      catch (e) { words = "The chat was NOT saved. " + e.message + " It is still here, so try Save again."; }
      say("");
      add("saved", words); // not part of the conversation, so a later save leaves it out
      log.scrollTop = log.scrollHeight;
    }
    /** Starts a new chat, if nothing is running. */
    function startNew() {
      if (busy) return;
      stopVoice();
      fresh(show);
    }
    /**
     * Says why nothing more can be sent, with Save and New chat right there. Shown once, then scrolled to.
     * @param {string} why the message to show
     */
    function blocked(why) {
      stopVoice();
      let card = log.querySelector(":scope > .limit");
      if (!card) {
        const save = el("button", { type: "button", className: "btn", textContent: "💾 Save chat" });
        const clear = el("button", { type: "button", className: "btn", textContent: "✚ New chat" });
        // the two ways out of a full chat: keep it, or start over
        save.addEventListener("click", saveChat);
        clear.addEventListener("click", startNew);
        card = add("note limit", why, save, clear);
      }
      log.scrollTop = log.scrollHeight;
      say(""); // the card already says why; a second line would only take reading space
    }
    // the same two actions, always there above the text box
    keep.addEventListener("click", saveChat);
    newChat.addEventListener("click", startNew);

    let busy = false;
    /**
     * Sends what is in the box, reads the answer aloud and, when hands free is on, listens again.
     * @returns {Promise<void>}
     */
    async function submit() {
      if (phrase) { if (!phrase.over()) { phrase.hold(); showMode(); } return; } // still speaking: finish first, then Send
      const typed = input.value.trim();
      if (!typed || busy) return;
      showMenu(false);
      const why = full && full();
      if (why) return blocked(why); // the words stay in the box for the new chat
      hush();
      speaking = false;
      showMode();
      say("");
      if (voices && aloud && !on) voices.unlock(); // phones play sound only after a tap
      waiting = [];
      const sent = await send(typed, show);
      if (sent === false) { waiting = []; if (on) stopVoice(); return; }
      if (on) { speaking = true; showMode(); say("Speaking. Tap ✋ to interrupt."); }
      read(() => setTimeout(() => { // let the speaker fall silent before listening again
        if (!speaking) return;
        speaking = false;
        if (on) listen(); else showMode();
      }, 300));
    }
    submitBtn.addEventListener("click", submit);
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) submit(); } });

    showAttached(0);
    /**
     * Puts the page maker's own controls in place: the model name in the bar, the rest in the "+" menu.
     * @param {HTMLSelectElement} model the model picker
     * @param {HTMLElement[]} settings rows for the menu
     * @param {HTMLElement} notice shown above the input box when needed (the key box)
     */
    const place = (model, settings, notice) => { menu.append(model, ...settings); element.insertBefore(notice, composer); };
    return { element, place, show, stopVoice: () => stopVoice(), refresh: () => showAttached(0), lock: on => { busy = on; submitBtn.disabled = on; } };
  }

  if (typeof module !== "undefined") module.exports = { fixNames, pieces };
  else window.PageChat = { create };
})();
