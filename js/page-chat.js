/*
 * page-chat.js
 * One job: the chat area inside the "Make page" window: messages, the typing box, Speak, Send and "Create page".
 * It only shows things. js/page-maker.js talks to the model and creates the page.
 */
(function () {
  "use strict";
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  // Technical names that speech to text often gets wrong. The heard text stays editable before Send.
  const NAMES = [[/\b(long|land|lang|line) ?graph\b/gi, "LangGraph"], [/\b(long|lang) ?chain\b/gi, "LangChain"]];
  const fixNames = text => NAMES.reduce((t, [heard, name]) => t.replace(heard, name), String(text));

  // Speak button: what is said is added to the box. It has its own button because the floating microphone of
  // js/voice-typing.js cannot be reached while this window is open. One recognition covers one phrase, and a new
  // one starts after it (Chrome on Android repeats words when one is left running).
  function microphone(input, button, say) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    let listening = null;
    function stop(message) {
      const r = listening;
      listening = null;
      button.textContent = "\uD83C\uDFA4 Speak";
      say(message || "");
      if (r) try { r.abort(); } catch (_) {}
    }
    function listen() {
      const r = listening = new Recognition();
      let heard = false, problem = "";
      r.lang = "en-IN";
      r.interimResults = true;
      r.onresult = e => {
        const result = e.results[e.results.length - 1];
        if (listening !== r || heard) return; // some phones send the final words twice
        const words = fixNames(result[0].transcript.trim());
        if (!result.isFinal) return say(words + "\u2026");
        heard = true;
        input.value = (input.value.trim() ? input.value.trim() + " " : "") + words;
        say("Listening\u2026 check the words, then tap Send");
      };
      r.onerror = e => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") problem = "The microphone is blocked. Allow it in the browser's site settings.";
        else if (e.error !== "no-speech" && e.error !== "aborted") problem = "Voice typing stopped: " + e.error;
      };
      r.onend = () => {
        if (listening !== r) return;
        if (heard && !problem) listen(); else stop(problem);
      };
      try { r.start(); } catch (_) { stop("Could not start the microphone. Try again."); }
    }
    button.textContent = "\uD83C\uDFA4 Speak";
    button.addEventListener("click", () => {
      if (listening) return stop();
      if (!Recognition) return say("This browser cannot turn speech into text. Use Chrome.");
      button.textContent = "\u25A0 Stop";
      say("Listening\u2026");
      listen();
    });
    return stop;
  }

  // send(text, show) does one turn. It resolves to false when nothing was sent, so the typed text is kept.
  function create({ send }) {
    document.head.appendChild(el("style", { textContent:
      ".pm .log{max-height:36vh;overflow-y:auto;font-size:14px}.pm .log>div{white-space:pre-wrap;margin:6px 0;padding:8px 10px;border-radius:10px;background:var(--bg-base)}" +
      ".pm .log>.you{margin-left:24px;border:1px solid var(--border-strong)}.pm .log a{display:block;padding:8px 0}" +
      ".pm .log .btn{display:block;margin-top:8px;min-height:44px}" }));
    const log = el("div", { className: "log" });
    const progress = el("p", { className: "say" });
    const input = el("textarea", { rows: 2, placeholder: "Type a topic or ask, e.g. draw how LangGraph works" });
    const button = el("button", { type: "button", className: "btn", textContent: "Send" });
    const speak = el("button", { type: "button", className: "btn" });
    const hint = el("p", { className: "say" });
    const element = el("div", {}, log, progress, input, hint, el("div", { className: "row" }, speak, button));
    const stopSpeaking = microphone(input, speak, text => { hint.textContent = text; });

    function add(kind, ...kids) {
      const bubble = el("div", { className: kind }, ...kids);
      log.append(bubble);
      log.scrollTop = log.scrollHeight;
    }
    const show = {
      you: text => { input.value = ""; add("you", text); },
      model: text => { if (text) add("model", text); },
      note: text => add("note", text),
      // A complete, checked page that waits for a tap. create() saves it and resolves to the new page.
      draft: (summary, create) => {
        const make = el("button", { type: "button", className: "btn", textContent: "Create page" });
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
        log.scrollTop = log.scrollHeight;
      },
      progress: text => { progress.textContent = text; }
    };

    async function submit() {
      stopSpeaking();
      const typed = input.value.trim();
      if (typed) await send(typed, show);
    }
    button.addEventListener("click", submit);
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!button.disabled) submit(); } });

    return { element, show, stopSpeaking, lock: on => { button.disabled = on; } };
  }

  if (typeof module !== "undefined") module.exports = { fixNames };
  else window.PageChat = { create };
})();
