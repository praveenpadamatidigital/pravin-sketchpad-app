/*
 * page-chat.js
 * One job: the chat inside the "Make page" window, with the abilities of Ask AI: the conversation, "Create page",
 * voice (Speak to fill the box and Talk for hands free, both through Whisper when they can), answers read aloud (js/voices.js) and attached files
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

  // send(text, show) does one turn. It resolves to false when nothing was sent, so the typed text is kept.
  // whisper (optional): { ready(), text(recording) } turns a recording into words, far better with technical names
  // than the browser's own recognition. Mic and Talk use it when ready; Talk notices the pause with js/voice-ear.js.
  // fresh(show) starts a new chat, keeping a summary of this one.
  function create({ send, whisper, fresh }) {
    document.head.appendChild(el("style", { textContent:
      ".pm .log{flex:1 1 0;min-height:80px;overflow-y:auto;font-size:15px;line-height:1.45}.pm .log>div{white-space:pre-wrap;margin:6px 0;padding:8px 10px;border-radius:12px;background:var(--bg-base);width:fit-content;max-width:92%}" +
      ".pm .log>.you{margin-left:auto;background:#E07B10;color:#111}.pm .log>.summary{max-width:100%;border:1px dashed #E07B10;font-size:14px}.pm .log>.old{max-width:100%;width:100%;box-sizing:border-box}.pm .log>.old>summary{min-height:36px}.pm .old>div{white-space:pre-wrap;margin:6px 0;padding:8px 10px;border-radius:12px;background:var(--bg-base)}.pm .old>div.rich{white-space:normal}.pm .old .you{background:#E07B10;color:#111}.pm .log a{display:block;padding:8px 0}" +
      ".pm .log .btn{display:block;margin-top:8px;min-height:44px}.pm .chat{display:flex;flex-direction:column;flex:1 0 auto;min-height:0}" +
      ".pm .tools{display:flex;gap:6px;align-items:center;margin-top:6px}.pm .tools .btn{min-height:44px;min-width:44px;padding:4px 8px;white-space:nowrap}" +
      ".pm .tools :is(select,textarea){flex:1;min-width:0;margin:0}.pm .tools .talk{font-size:22px;border-color:#E07B10}.pm .tools .send{margin-left:auto;min-width:80px;font-weight:700;background:#E07B10;border-color:#E07B10;color:#111}" +
      ".pm .tools .on{background:#E07B10;color:#111}" + (window.RichText ? window.RichText.CSS : "") }));
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const log = el("div", { className: "log" });
    log.setAttribute("aria-live", "polite");
    const progress = el("p", { className: "say" }), hint = el("p", { className: "say" });
    const input = el("textarea", { rows: 2, placeholder: "Type or speak a topic", enterKeyHint: "send" });
    // The same icons, in the same place beside the box, as in Ask AI (js/tour.js).
    const speak = button("🎤", "Speak into the box, then check and send"), talk = button("☁️", "Talk: speak with the AI, hands free");
    const submitBtn = button("Send ➤", "Send (Enter)");
    submitBtn.classList.add("send");
    talk.classList.add("talk");
    const sound = button("🔊", "Read answers aloud"), voice = el("select", { title: "Voice that reads aloud" });
    const files = button("📎", "Attach notes or code"), folder = button("📁", "Attach a folder"), drop = button("✕", "Remove all attached files");
    const newChat = button("✚", "New chat, keeping a short summary of this one");
    const attached = el("p", { className: "say" });
    const picker = whole => {
      const p = el("input", { type: "file", multiple: true, hidden: true, webkitdirectory: whole });
      p.addEventListener("change", async () => { const r = await window.Attach.add(p.files); p.value = ""; showAttached(r.skipped); });
      return p;
    };
    const filePicker = picker(false), folderPicker = picker(true);
    const element = el("div", { className: "chat" }, log, progress,
      el("div", { className: "tools" }, newChat, sound, voice, files, folder, drop), attached, hint,
      el("div", { className: "tools" }, input, speak, talk, submitBtn), filePicker, folderPicker);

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
    function showSound() { sound.textContent = aloud ? "🔊" : "🔇"; }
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
    // One recognition covers one phrase, and a new one starts after it (Chrome on Android repeats words when one is left
    // running). mode: "" off, "speak" adds to the box, "talk" sends each phrase and listens again after the answer.
    let mode = "", recognition = null, speaking = false; // speaking: an answer is being read in Talk
    function showMode() {
      speak.textContent = mode === "speak" ? "⏹" : "🎤";
      speak.classList.toggle("on", mode === "speak");
      talk.textContent = mode !== "talk" ? "☁️" : speaking ? "✋" : "⏹";
      talk.title = mode !== "talk" ? "Talk: speak with the AI, hands free" : speaking ? "Interrupt" : "Stop talking";
      talk.setAttribute("aria-label", talk.title);
      talk.classList.toggle("on", mode === "talk");
    }
    let ear = null; // the phrase being listened for in a Whisper Talk
    function release() {
      const r = recognition, e = ear;
      recognition = ear = null;
      if (r) try { r.abort(); } catch (_) {}
      if (e) e.cancel();
    }
    // ---------- Speak with Whisper: record until the button is tapped again, then turn it into text ----------
    let recorder = null, limit = null;
    const canRecord = () => !!(whisper && whisper.ready() && window.MediaRecorder && navigator.mediaDevices);
    function dropRecording() {
      const r = recorder;
      recorder = null;
      clearTimeout(limit);
      if (r) { r.keep = false; try { r.stop(); } catch (_) {} r.stream.getTracks().forEach(t => t.stop()); }
    }
    function finishRecording() {
      clearTimeout(limit);
      if (recorder && recorder.state === "recording") recorder.stop();
    }
    async function record() {
      stopVoice();
      mode = "speak";
      showMode();
      hint.textContent = "Recording… tap ⏹ when you finish.";
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch (_) { return stopVoice("The microphone is blocked. Allow it in the browser's site settings."); }
      if (mode !== "speak" || recorder) return stream.getTracks().forEach(t => t.stop()); // stopped while the phone was asking
      const parts = [], r = recorder = new window.MediaRecorder(stream);
      r.keep = true;
      r.ondataavailable = e => parts.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        if (!r.keep || recorder !== r) return;
        hint.textContent = "Turning speech into text…";
        try {
          const words = fixNames((await whisper.text(new Blob(parts, { type: r.mimeType }))).trim());
          if (recorder !== r) return;
          if (words) input.value = (input.value.trim() ? input.value.trim() + " " : "") + words;
          stopVoice(words ? "Check the words, then tap Send." : "I heard nothing. Try again.");
        } catch (e) { if (recorder === r) stopVoice(e.message); }
      };
      r.start();
      limit = setTimeout(finishRecording, 120000);
    }

    function stopVoice(message) { mode = ""; speaking = false; dropRecording(); release(); hush(); showMode(); hint.textContent = message || ""; }
    const canHear = () => canRecord() && !!(window.VoiceEar && window.VoiceEar.supported());
    // Talk through Whisper: record until the speaker pauses, turn it into text, send it. Tapping ⏹ instead ends Talk
    // and puts the words in the box, to be checked before Send.
    let kept = null; // the phrase the owner stopped by hand
    const NOTHING = "I heard nothing. If you are on a voice call, end it first: it can hold the microphone.";
    function stopAndKeep() {
      kept = ear;
      mode = "";
      showMode();
      hint.textContent = "Turning speech into text…";
      kept.finish();
    }
    function heardNothing() { stopVoice(NOTHING); add("note", NOTHING); }
    async function hear() {
      const say = words => () => { if (ear === mine) hint.textContent = words; };
      hint.textContent = "Starting the mic…"; // words said before it is ready would be lost
      const mine = ear = window.VoiceEar.phrase(say("I hear you. Pause when you finish."), say("Listening. Pause to send, or tap ⏹ to check first."));
      let recording;
      try { recording = await mine.done; }
      catch (e) {
        if (ear === mine) stopVoice(e.name === "NotAllowedError" ? "The microphone is blocked. Allow it in the browser's site settings." : "The microphone is busy or missing. End any call and try again.");
        return;
      }
      if (ear !== mine) return; // closed or interrupted
      if (!recording) return heardNothing();
      hint.textContent = "Turning speech into text…";
      let words;
      try { words = fixNames((await whisper.text(recording)).trim()); }
      catch (e) { if (ear === mine) stopVoice(e.message); return; }
      if (ear !== mine) return;
      // Whisper can write these for a cough or a passing noise; they are not worth a question to the model.
      const noise = !words || /^(you|thank you|thanks for watching)?[.!\s]*$/i.test(words);
      if (kept === mine) {
        if (noise) return heardNothing();
        ear = null;
        input.value = (input.value.trim() ? input.value.trim() + " " : "") + words;
        return stopVoice("Check the words, then tap Send.");
      }
      if (noise) return listen();
      ear = null;
      hint.textContent = "Thinking…";
      input.value = words;
      submit();
    }
    function listen() {
      speaking = false;
      showMode();
      release();
      if (mode === "talk" && canHear()) return hear();
      const r = recognition = new Recognition();
      let heard = "", problem = "";
      r.lang = "en-IN";
      r.interimResults = true;
      r.onresult = e => {
        const result = e.results[e.results.length - 1];
        if (recognition !== r || heard) return; // some phones send the final words twice
        const words = fixNames(result[0].transcript.trim());
        if (!result.isFinal) { hint.textContent = words + "…"; return; }
        heard = words;
        if (mode === "speak") {
          input.value = (input.value.trim() ? input.value.trim() + " " : "") + words;
          hint.textContent = "Listening… check the words, then tap Send";
        }
      };
      r.onerror = e => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") problem = "The microphone is blocked. Allow it in the browser's site settings.";
        else if (e.error !== "no-speech" && e.error !== "aborted") problem = "Voice stopped: " + e.error;
      };
      r.onend = () => {
        if (recognition !== r) return;
        recognition = null;
        if (problem || !heard) return stopVoice(problem);
        if (mode === "speak") return listen();
        hint.textContent = "Thinking…";
        input.value = heard;
        submit();
      };
      try { r.start(); } catch (_) { stopVoice("Could not start the microphone. Try again."); }
    }
    function start(wanted) {
      if (mode === wanted) return stopVoice();
      if (!Recognition && !(wanted === "talk" && canHear())) { hint.textContent = "This browser cannot turn speech into text. Use Chrome."; return; }
      if (busy) return;
      stopVoice();
      if (voices && wanted === "talk") voices.unlock();
      if (wanted === "talk" && canHear()) window.VoiceEar.unlock();
      mode = wanted;
      showMode();
      hint.textContent = wanted === "talk" ? "Listening. Just speak." : "Listening…";
      listen();
    }
    speak.addEventListener("click", () => {
      if (mode === "speak" && recorder) return finishRecording();
      if (mode !== "speak" && !busy && canRecord()) return record();
      start("speak");
    });
    talk.addEventListener("click", () => {
      if (mode === "talk" && speaking) { hush(); hint.textContent = "Listening. Just speak."; listen(); } // ✋ interrupts the reading
      else if (mode === "talk" && ear) stopAndKeep();
      else start("talk");
    });

    // ---------- The conversation ----------
    function add(kind, text, ...kids) {
      const last = log.lastElementChild; // the same notice is not stacked up on every tap
      if (kind === "note" && last && last.className === "note" && last.textContent === text) return;
      const bubble = el("div", { className: kind }, text, ...kids);
      log.append(bubble);
      log.scrollTop = log.scrollHeight;
      if (kind !== "you" && text) waiting.push(text);
      return bubble;
    }
    const show = {
      you: text => { input.value = ""; add("you", text); },
      // a reply is shown with its formatting and diagrams; only its words are read aloud
      model: text => {
        if (!text) return;
        const rich = window.RichText, bubble = add("model", rich ? "" : text, ...(rich ? rich.render(text) : []));
        if (rich) { bubble.classList.add("rich"); waiting.push(rich.spoken(text)); log.scrollTop = bubble.offsetTop - log.offsetTop; } // a long reply is read from its start
      },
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
        const rich = window.RichText, card = el("div", { className: "summary rich" }, el("strong", { textContent: "Earlier chat, in short" }), ...(rich ? rich.render(summary) : [summary]));
        const old = el("details", { className: "old" }, el("summary", { textContent: "Earlier chat (tap to open)" }), ...log.childNodes);
        log.replaceChildren(old, card);
        log.scrollTop = 0;
        waiting = [];
      }
    };

    let busy = false;
    async function submit() {
      const typed = input.value.trim();
      if (!typed || busy) return;
      const talking = mode === "talk";
      if (!talking) stopVoice(); else { release(); hush(); }
      if (voices && aloud && !talking) voices.unlock(); // phones play sound only after a tap
      waiting = [];
      const sent = await send(typed, show);
      if (sent === false) { waiting = []; if (mode === "talk") stopVoice(); return; }
      if (mode === "talk") { speaking = true; showMode(); hint.textContent = "Speaking. Tap ✋ to interrupt."; }
      read(() => setTimeout(() => { if (mode === "talk" && !ear && !recognition) listen(); }, 300)); // let the speaker fall silent
    }
    submitBtn.addEventListener("click", submit);
    newChat.addEventListener("click", () => { if (!busy) { stopVoice(); fresh(show); } });
    newChat.hidden = !fresh;
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) submit(); } });

    showAttached(0);
    return { element, show, stopVoice: () => stopVoice(), refresh: () => showAttached(0), lock: on => { busy = on; submitBtn.disabled = on; } };
  }

  if (typeof module !== "undefined") module.exports = { fixNames, pieces };
  else window.PageChat = { create };
})();
