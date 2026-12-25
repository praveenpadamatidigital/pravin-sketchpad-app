/*
 * voice-talk.js
 * One job: take ONE spoken message into the chat's own text box, the way tried on voice-test.html.
 * The phone's recognition shows the words as they are said; a recording (js/voice-ear.js) goes to Whisper, whose
 * words replace them. It never sends: js/page-chat.js decides that from what done() is told.
 */
(function () {
  "use strict";
  const PAUSE = 5000;     // Auto-send: this much quiet ends the message
  const LONG = 600000;    // Review: pauses are fine; a recording is still cut after ten minutes
  const WAIT = 30000;     // Auto-send: nobody said anything, give up
  // Sounds that are not a message (Whisper also writes "you" or "thank you" for a cough or a passing noise).
  const FILLER = /^((m+h*m*|u+h+|u+m+|h+m+|e+r+m*|a+h+|you|thank you|thanks for watching)\b[\s.,!?…-]*)*[\s.,!?…-]*$/i;
  /**
   * @param {string} words what was heard
   * @returns {boolean} true when it is only a filler sound such as "Mm" or a cough, not a message
   */
  const isFiller = words => FILLER.test(String(words || ""));
  /**
   * Whisper, given a recording with no clear speech, can write back the hint words it was sent.
   * @param {string} words Whisper's text
   * @param {string} hint the hint sent with the recording
   * @returns {boolean} true when the text is three or more words, all taken from the hint
   */
  function isEcho(words, hint) {
    const list = text => String(text || "").toLowerCase().match(/[a-z]+/g) || [];
    const known = new Set([...list(hint), "and", "the", "a", "of"]), said = list(words);
    return said.length >= 3 && said.every(w => known.has(w));
  }
  const BUSY_MIC = "The microphone is busy or missing. End any call and try again.";
  const BLOCKED = "The microphone is blocked. Allow it in the browser's site settings.";

  const RETRIES = 3;      // restarts to try when the recognition refuses after it had already heard words

  /**
   * Takes one spoken message into the text box. It never sends.
   * @param {object} options
   * @param {HTMLTextAreaElement} options.box where the words appear
   * @param {{ready: function(): boolean, text: function(Blob): Promise<string>}} [options.whisper] speech to text by recording
   * @param {boolean} options.auto true: a 5 second pause ends the message; false: only the owner ends it
   * @param {function(string): string} options.fix corrects technical names
   * @param {function(string, string=): void} options.say status words and the dot's state: listening, hearing or working
   * @param {function({words: string, filler: boolean, held: boolean, stopped: boolean, problem: string}): void} options.done
   *   called once with the result, unless cancel() was called first
   * @returns {{finish: Function, stop: Function, hold: Function, edit: Function, over: function(): boolean, cancel: Function}}
   */
  function phrase({ box, whisper, auto, fix, say, done }) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    // On Android a recording holds the microphone and the phone's recognition then gives no live words, so only the
    // recognition is used there. Elsewhere both run, and Whisper's words replace the live ones.
    const phoneOnly = !!Recognition && /Android/i.test(navigator.userAgent);
    const useWhisper = !phoneOnly && !!(whisper && whisper.ready() && window.VoiceEar && window.VoiceEar.supported());
    const before = box.value.trim(), said = [];
    let live = "", held = false, stopped = false, edited = false, over = false, cancelled = false;
    let ear = null, recognition = null, quiet = null, problem = "", refused = 0;
    /** @returns {string} the hint shown while listening */
    const waiting = () => auto ? "Listening. Pause 5 seconds to send." : "Listening. Pauses are fine. Tap ⏹ when you finish.";
    /**
     * Writes the words after what was already in the box, unless the owner has edited it.
     * @param {string} words
     */
    function show(words) {
      if (edited) return; // the owner's own corrections are never overwritten
      box.value = [before, words].filter(Boolean).join(" ");
      box.dispatchEvent(new Event("input", { bubbles: false }));
    }
    /**
     * Used when there is no recording: ends the message this long after the last words the phone reported.
     * @param {number} ms
     */
    function countQuiet(ms) { clearTimeout(quiet); if (auto) quiet = setTimeout(() => end(null), ms); }

    /**
     * Shows words while they are spoken, using the phone's recognition. One utterance at a time, then it starts
     * again: Chrome on Android repeats words when one recognition is left running.
     */
    function preview() {
      if (!Recognition) return;
      const r = recognition = new Recognition();
      let got = false, failed = false;
      r.lang = "en-IN";
      r.interimResults = true;
      r.onresult = e => {
        if (over) return;
        refused = 0;
        const result = e.results[e.results.length - 1], words = fix(result[0].transcript.trim());
        if (got) return; // some phones send the final words twice
        if (result.isFinal) { got = true; said.push(words); live = said.join(" "); }
        else live = said.concat(words).join(" ");
        show(live);
        if (!useWhisper) { say("Hearing you…", "hearing"); countQuiet(PAUSE); }
      };
      r.onerror = e => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        failed = true;
        // with a recording, live words are only a preview: Whisper still writes the message
        if (useWhisper) return;
        const denied = e.error === "not-allowed" || e.error === "service-not-allowed";
        // Words already came, so the microphone is not blocked: some phones refuse a quick restart. Try again shortly.
        if (live && ++refused <= RETRIES) return void setTimeout(() => { if (recognition === r && !over) preview(); }, 400);
        problem = live ? "The phone stopped listening." : denied ? BLOCKED : "Voice stopped: " + e.error;
        end(null);
      };
      r.onend = () => { if (recognition === r && !over && !failed) preview(); };
      try { r.start(); } catch (_) { if (!useWhisper) { problem = "Could not start the microphone. Try again."; end(null); } }
    }

    /**
     * The message is over: gets Whisper's words and reports to done().
     * @param {Blob|null} recording the sound, or null when there is none
     */
    async function end(recording) {
      if (over) return;
      over = true;
      clearTimeout(quiet);
      if (recognition) try { recognition.stop(); } catch (_) {}
      let words = "";
      if (recording) {
        say("Writing your words…", "working");
        try { words = fix((await whisper.text(recording)).trim()); } catch (e) { problem = e.message; }
        if (cancelled) return;
      }
      if (!live && whisper && whisper.hint && isEcho(words, whisper.hint())) words = ""; // the hint echoed back, not speech
      const heard = words || live, filler = isFiller(heard);
      if (filler) show(""); else if (words) show(words);
      done({ words: filler ? "" : heard, filler: filler && !!heard, held, stopped, problem });
    }

    /** Stops listening now. A recording still goes to Whisper. */
    function finish() { if (over) return; if (ear) ear.finish(); else end(null); }

    // Start: record for Whisper when we can, otherwise use the phone's recognition alone.
    say("Starting the mic…", "working"); // words said before it is ready would be lost
    if (useWhisper) {
      /** The microphone is recording: shows the hint and starts the live words. */
      const ready = () => { if (over || cancelled) return; say(waiting(), "listening"); preview(); };
      /**
       * Updates the listening indicator.
       * @param {number} ms quiet so far
       * @param {boolean} spoke whether a voice was heard
       */
      const tick = (ms, spoke) => {
        if (over || cancelled) return;
        if (!spoke) return say(waiting(), "listening");
        if (ms < 700) return say("Hearing you…", "hearing");
        say(auto ? "Pause… sends in " + Math.max(1, Math.ceil((PAUSE - ms) / 1000)) + ". Tap the box to hold." : waiting(), "listening");
      };
      ear = window.VoiceEar.phrase(() => {}, ready, { pause: auto ? PAUSE : LONG, longest: LONG, wait: auto ? WAIT : LONG, tick });
      ear.done.then(end, e => { problem = e.name === "NotAllowedError" ? BLOCKED : BUSY_MIC; end(null); });
    } else {
      preview();
      if (!over) { say(waiting(), "listening"); countQuiet(WAIT); }
    }

    return {
      finish,                                        // stop now and keep the words
      stop: () => { stopped = true; finish(); },     // ⏹: the owner ends hands free
      hold: () => { held = true; finish(); },        // the owner touched the box or Send: nothing goes by itself
      edit: () => { edited = true; },
      /** @returns {boolean} true once the message is over */
      over: () => over,
      /** Drops the message: nothing is reported and the microphone is released. */
      cancel: () => {
        cancelled = over = true;
        clearTimeout(quiet);
        if (recognition) try { recognition.abort(); } catch (_) {}
        if (ear) ear.cancel();
      }
    };
  }

  if (typeof module !== "undefined") module.exports = { isFiller, isEcho };
  else window.VoiceTalk = { phrase };
})();
