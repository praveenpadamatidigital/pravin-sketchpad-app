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
  const isFiller = words => FILLER.test(String(words || ""));
  const BUSY_MIC = "The microphone is busy or missing. End any call and try again.";
  const BLOCKED = "The microphone is blocked. Allow it in the browser's site settings.";

  // box: the textarea. whisper: { ready(), text(recording) } or nothing. auto: a pause ends the message.
  // fix(words) corrects names. say(words, state) reports; state is "listening", "hearing" or "working".
  // done({ words, filler, held, stopped, problem }) is called once, unless cancel() was called first.
  function phrase({ box, whisper, auto, fix, say, done }) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const useWhisper = !!(whisper && whisper.ready() && window.VoiceEar && window.VoiceEar.supported());
    const before = box.value.trim(), said = [];
    let live = "", held = false, stopped = false, edited = false, over = false, cancelled = false;
    let ear = null, recognition = null, quiet = null, problem = "";
    const waiting = () => auto ? "Listening. Pause 5 seconds to send." : "Listening. Pauses are fine. Tap ⏹ when you finish.";
    // Writes the words after what was already in the box.
    function show(words) {
      if (edited) return; // the owner's own corrections are never overwritten
      box.value = [before, words].filter(Boolean).join(" ");
      box.dispatchEvent(new Event("input", { bubbles: false }));
    }
    // With no recording, the pause is counted from the last words the phone reported.
    function countQuiet(ms) { clearTimeout(quiet); if (auto) quiet = setTimeout(() => end(null), ms); }

    // One utterance at a time: Chrome on Android repeats words when one recognition is left running.
    function preview() {
      if (!Recognition) return;
      const r = recognition = new Recognition();
      let got = false, failed = false;
      r.lang = "en-IN";
      r.interimResults = true;
      r.onresult = e => {
        if (over) return;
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
        if (!useWhisper) { problem = e.error === "not-allowed" || e.error === "service-not-allowed" ? BLOCKED : "Voice stopped: " + e.error; end(null); }
      };
      r.onend = () => { if (recognition === r && !over && !failed) preview(); };
      try { r.start(); } catch (_) { if (!useWhisper) { problem = "Could not start the microphone. Try again."; end(null); } }
    }

    // The message is over (pause, ⏹ or a hold): get Whisper's words, then report once to the caller.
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
      const heard = words || live, filler = isFiller(heard);
      if (filler) show(""); else if (words) show(words);
      done({ words: filler ? "" : heard, filler: filler && !!heard, held, stopped, problem });
    }

    // Stop listening now; the recording, if any, still goes to Whisper.
    function finish() { if (over) return; if (ear) ear.finish(); else end(null); }

    // Start: record for Whisper when we can, otherwise use the phone's recognition alone.
    say("Starting the mic…", "working"); // words said before it is ready would be lost
    if (useWhisper) {
      const ready = () => { if (over || cancelled) return; say(waiting(), "listening"); preview(); };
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
      over: () => over,
      cancel: () => {
        cancelled = over = true;
        clearTimeout(quiet);
        if (recognition) try { recognition.abort(); } catch (_) {}
        if (ear) ear.cancel();
      }
    };
  }

  if (typeof module !== "undefined") module.exports = { isFiller };
  else window.VoiceTalk = { phrase };
})();
