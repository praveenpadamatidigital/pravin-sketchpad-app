/*
 * voice-typing.js
 * One job: let the user speak into a text box instead of typing.
 * A microphone button appears beside the text box that has the cursor. Tap it, speak, and the words are added at the cursor.
 *
 * No AI tokens are used. Speech becomes text in one of two engines, the same two as the Voice button:
 *   - the browser's own speech recognition (cloud link, phone, laptop)
 *   - Whisper on the laptop, when the app says it is switched on
 *
 * This file knows nothing about boards or shapes. The app tells it which boxes to serve through start(options).
 * It adds text by firing a normal "input" event, so each box saves exactly as it does when the user types.
 *
 * options:
 *   fields     { elementId: () => key }  key names what is being edited (for example a shape id), or null when the box is closed
 *   whisper    { isOn(), start(typing), stop(cancel) }
 *   ownDictationApp()  true when the user dictates with an app of their own: then no microphone is opened here
 *   stopVoiceCommands()                  frees the microphone if the Voice button is using it
 *   takeCommand(elementId, key, spoken)  runs a spoken command in the phrase; returns { text, message }: words left to type
 *   onLateText(elementId, key, text)     words that arrive after the box has closed
 *   bestGuess(guesses)                   picks one of the browser's guesses for a phrase and corrects known words
 *   promptStart(elementId, value)        where a prompt to be replaced begins at the end of the text, or -1
 *   nextBox(elementId, key)              opens the next box in the same text field; returns false when there is none
 *
 * Spoken commands inside a box: "new line", "delete that", "next box", "stop listening".
 */
(function () {
  "use strict";

  const LANGUAGE = "en-IN";
  const BUTTON_SIZE = 44; // px, easy to hit with a finger

  // ---------- Text rules (no page needed, so they can be tested in Node) ----------

  // Turn the spoken words "new line" into a real line break. One-line boxes get a space instead.
  function applySpokenBreaks(text, multiline) {
    return String(text || "").trim().replace(/[ \t]*[,.]?[ \t]*\bnew line\b[ \t]*[,.]?[ \t]*/gi, multiline ? "\n" : " ");
  }

  // A phrase that is an editing command and nothing else: "delete", "next" or "stop". Otherwise null.
  function editCommand(spoken) {
    const t = String(spoken || "").trim().toLowerCase().replace(/[.,!?]+$/, "");
    if (/^(?:delete|scratch|remove|erase) (?:that|this|it)$/.test(t)) return "delete";
    if (/^(?:go to (?:the )?)?next (?:box|one)$/.test(t)) return "next";
    if (/^stop (?:listening|typing|recording)$/.test(t)) return "stop";
    return null;
  }

  // Add spoken words between the text before and after the cursor. Returns only the piece to insert.
  function pieceToInsert(before, spoken, after, multiline) {
    let piece = applySpokenBreaks(spoken, multiline);
    if (!piece.trim()) return multiline && piece.includes("\n") ? piece : "";
    const startsSentence = !before.trim() || /[.!?]\s*$|\n\s*$/.test(before);
    if (startsSentence) piece = piece.replace(/^[a-z]/, c => c.toUpperCase());
    piece = piece.replace(/\n([a-z])/g, (_, c) => "\n" + c.toUpperCase());
    if (before && !/\s$/.test(before) && !/^[\s,.!?;:]/.test(piece)) piece = " " + piece;
    if (after && !/^[\s,.!?;:]/.test(after) && !/\s$/.test(piece)) piece += " ";
    return piece;
  }

  // ---------- Page part ----------
  function start(options) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    let field = null;    // the text box that has the cursor
    let session = null;  // the dictation in progress: { field, key, recognition, usesWhisper, stopping }
    let hideMessage = null;

    const button = document.createElement("button");
    button.type = "button";
    button.id = "voiceTypingBtn";
    button.hidden = true;
    const message = document.createElement("div");
    message.id = "voiceTypingMsg";
    message.hidden = true;
    message.setAttribute("role", "status");
    const style = document.createElement("style");
    style.textContent =
      "#voiceTypingBtn{position:fixed;z-index:100000;width:" + BUTTON_SIZE + "px;height:" + BUTTON_SIZE + "px;border-radius:50%;border:2px solid #fff;" +
      "background:#2563eb;color:#fff;font-size:20px;line-height:1;padding:0;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.4);touch-action:manipulation}" +
      "#voiceTypingBtn.on{background:#dc2626;animation:voiceTypingPulse 1s ease-in-out infinite}" +
      "@keyframes voiceTypingPulse{50%{box-shadow:0 0 0 8px rgba(220,38,38,.35)}}" +
      "#voiceTypingMsg{position:fixed;z-index:100000;max-width:min(320px,calc(100vw - 16px));box-sizing:border-box;padding:6px 10px;border-radius:8px;" +
      "background:#111827;color:#fff;font:500 13px/1.35 system-ui,sans-serif;pointer-events:none}" +
      "#voiceTypingBtn[hidden],#voiceTypingMsg[hidden]{display:none}";
    document.head.appendChild(style);
    document.body.append(button, message);

    const keyOf = el => (options.fields[el.id] ? options.fields[el.id]() : null);
    const isServed = el => !!el && !!options.fields[el.id] && !el.disabled && !el.readOnly;

    // ---------- Button and message ----------
    function showButton() {
      const on = !!session && !session.stopping;
      button.classList.toggle("on", on);
      button.textContent = on ? "\u25A0" : "\uD83C\uDFA4";
      button.title = on ? "Stop listening" : "Speak instead of typing";
      button.setAttribute("aria-label", button.title);
      button.hidden = !field;
      place();
    }
    function say(text, ms) {
      clearTimeout(hideMessage);
      message.textContent = text;
      message.hidden = !text;
      if (ms) hideMessage = setTimeout(() => { message.hidden = true; }, ms);
      place();
    }
    // Keep the button beside the box and inside the visible part of the screen (above the phone keyboard).
    function place() {
      if (!field) return;
      const box = field.getBoundingClientRect();
      const view = window.visualViewport;
      const area = view
        ? { left: view.offsetLeft, top: view.offsetTop, right: view.offsetLeft + view.width, bottom: view.offsetTop + view.height }
        : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
      const gap = 6;
      const clamp = (v, low, high) => Math.max(low, Math.min(v, high));
      let left = box.right + gap;
      let top = box.top + box.height / 2 - BUTTON_SIZE / 2;
      if (left + BUTTON_SIZE > area.right - gap) { // no room on the right: go above the box, or below it
        left = box.right - BUTTON_SIZE;
        top = box.top - BUTTON_SIZE - gap;
        if (top < area.top + gap) top = box.bottom + gap;
      }
      left = clamp(left, area.left + gap, area.right - BUTTON_SIZE - gap);
      top = clamp(top, area.top + gap, area.bottom - BUTTON_SIZE - gap);
      button.style.left = left + "px";
      button.style.top = top + "px";
      if (message.hidden) return;
      const h = message.offsetHeight, w = message.offsetWidth;
      let messageTop = Math.max(box.bottom, top + BUTTON_SIZE) + gap;
      if (messageTop + h > area.bottom - gap) messageTop = Math.min(box.top, top) - h - gap;
      message.style.left = clamp(box.left, area.left + gap, area.right - w - gap) + "px";
      message.style.top = clamp(messageTop, area.top + gap, area.bottom - h - gap) + "px";
    }

    // ---------- Adding the words ----------
    // Returns a message when the phrase held a command, such as a colour change.
    function addText(s, phrase) {
      const el = s.field;
      const edit = keyOf(el) === s.key ? editCommand(phrase) : null;
      if (edit) return runEdit(s, el, edit);
      const command = options.takeCommand(el.id, s.key, phrase);
      const spoken = command.text;
      typeText(s, el, spoken);
      return command.message;
    }
    function runEdit(s, el, edit) {
      if (edit === "stop") { stopDictation(); return ""; }
      if (edit === "next") {
        if (!options.nextBox(el.id, s.key)) return "There is no next box.";
        s.key = keyOf(el);
        s.lastTyped = null;
        return "Next box.";
      }
      // "Delete that" takes back the last phrase, unless the text was changed by hand since then.
      if (!s.lastTyped || el.value !== s.lastTyped.after) return "Nothing to delete.";
      el.value = s.lastTyped.before;
      s.lastTyped = null;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return "Deleted.";
    }
    function typeText(s, el, spoken) {
      const multiline = el.tagName === "TEXTAREA";
      if (keyOf(el) !== s.key) { // the box closed, or now shows another shape: never write into the wrong one
        const late = applySpokenBreaks(spoken, true);
        if (late) options.onLateText(el.id, s.key, late);
        return;
      }
      const before = el.value, to = el.selectionEnd;
      let from = el.selectionStart;
      if (from === to && to === before.length) { // at the end of the text: speak over a prompt such as "(Write here)"
        const prompt = options.promptStart(el.id, before);
        if (prompt >= 0) from = prompt;
      }
      const piece = pieceToInsert(el.value.slice(0, from), spoken, el.value.slice(to), multiline);
      if (!piece) return;
      el.setRangeText(piece, from, to, "end");
      s.lastTyped = { before, after: el.value };
      el.dispatchEvent(new Event("input", { bubbles: true })); // the app saves and redraws as if it was typed
      place();
    }

    // ---------- Starting and stopping ----------
    function finish(s, text) {
      if (session !== s) return;
      session = null;
      showButton();
      say(text || "", text ? 5000 : 0);
    }
    function stopDictation() {
      const s = session;
      if (!s || s.stopping) return;
      s.stopping = true; // words already spoken still arrive
      showButton();
      say("Finishing\u2026");
      if (s.usesWhisper) options.whisper.stop(false);
      else { try { s.recognition.stop(); } catch (_) { finish(s); } }
    }
    function startDictation() {
      if (!field || session) return;
      if (options.ownDictationApp && options.ownDictationApp()) { say("Dictate mode: speak with Wispr Flow or your keyboard's microphone. The cursor is ready.", 6000); return; }
      const s = session = { field, key: keyOf(field), recognition: null, usesWhisper: options.whisper.isOn(), stopping: false };
      options.stopVoiceCommands();
      showButton();
      if (s.usesWhisper) {
        say("Typing\u2026 pause when you finish");
        options.whisper.start({
          isStopped: () => s.stopping,
          onText: text => { s.done = addText(s, options.bestGuess([text])); },
          onMessage: text => { if (session === s) say(text); },
          onEnd: problem => finish(s, problem || s.done)
        });
        return;
      }
      if (!window.isSecureContext) return finish(s, "The microphone needs the https link. Use the cloud link on your phone.");
      if (!SpeechRecognition) return finish(s, "This browser cannot turn speech into text. Use Chrome or Edge.");
      say("Typing what you say\u2026 tap the red button to stop");
      listenOnce(s);
    }
    // One recognition covers one phrase. A new one starts after each phrase, until the user stops or stays quiet.
    // (Chrome on Android repeats words when one recognition is left running, so "continuous" stays off.)
    function listenOnce(s) {
      const r = s.recognition = new SpeechRecognition();
      let heard = false, problem = "";
      r.lang = LANGUAGE;
      r.interimResults = true;
      r.continuous = false;
      r.maxAlternatives = 5;
      r.onresult = ev => {
        const result = ev.results[ev.results.length - 1];
        if (!result) return;
        const text = options.bestGuess(Array.from(result, guess => guess.transcript)).trim();
        if (!text) return;
        if (!result.isFinal) { if (session === s) say(text + "\u2026"); return; }
        if (heard) return; // some phones send the final words twice
        heard = true;
        const done = addText(s, text);
        if (session === s && !s.stopping) say(done || "Typing what you say\u2026 tap the red button to stop");
      };
      r.onerror = ev => {
        const code = ev && ev.error;
        if (code === "not-allowed" || code === "service-not-allowed") problem = "The microphone is blocked. Allow it in the browser's site settings.";
        else if (code === "audio-capture") problem = "No microphone was found.";
        else if (code === "network") problem = "Speech to text needs the internet. Please check your connection.";
        else if (code !== "no-speech" && code !== "aborted") problem = "Voice typing stopped: " + code;
      };
      r.onend = () => {
        if (session !== s) return;
        if (heard && !s.stopping && !problem) listenOnce(s);
        else finish(s, problem);
      };
      try { r.start(); } catch (_) { finish(s, "Could not start the microphone. Please try again."); }
    }

    // ---------- Events ----------
    // Without this, tapping the button would take the cursor out of the box, and the box on the canvas would close.
    ["pointerdown", "mousedown"].forEach(type => button.addEventListener(type, e => { e.preventDefault(); e.stopPropagation(); }));
    button.addEventListener("click", e => {
      e.stopPropagation();
      if (session) stopDictation(); else startDictation();
    });
    document.addEventListener("focusin", e => {
      if (!isServed(e.target)) return;
      if (session && session.field !== e.target) stopDictation();
      field = e.target;
      showButton();
    });
    document.addEventListener("focusout", e => {
      if (e.target !== field || !document.hasFocus()) return; // the browser's microphone question also takes the focus away
      field = null;
      stopDictation();
      say("");
      showButton();
    });
    document.addEventListener("input", e => { if (e.target === field) place(); });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    if (window.visualViewport) ["resize", "scroll"].forEach(type => window.visualViewport.addEventListener(type, place));
    // Boxes also move when the board is zoomed or a window closes without a focus event.
    setInterval(() => {
      if (!field) return;
      if (keyOf(field) === null || !field.getClientRects().length) { field = null; stopDictation(); say(""); showButton(); }
      else place();
    }, 300);

    return { stop: stopDictation, isListening: () => !!session };
  }

  const VoiceTyping = { start, applySpokenBreaks, pieceToInsert, editCommand };
  if (typeof module !== "undefined") module.exports = VoiceTyping;
  else window.VoiceTyping = VoiceTyping;
})();
