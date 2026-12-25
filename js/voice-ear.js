/*
 * voice-ear.js
 * One job: record one spoken phrase and notice by itself when the speaker has finished, for hands-free Talk.
 * It only records. The caller turns the recording into words (Whisper, see js/page-maker.js).
 */
(function () {
  "use strict";
  const STEP = 100;            // ms between two looks at the loudness
  const PAUSE = 2200;          // this much quiet after speech ends the phrase; time to think mid-sentence
  const WAIT = 20000;          // nobody said anything: give up
  const LONGEST = 45000;       // a phrase is cut here, also in a room that is never quiet
  const QUIET = 0.01;          // loudness (RMS, 0 to 1) under this never starts a phrase
  const MEMORY = 4000;         // how far back the room noise is judged
  const NOISY = 0.03;          // the room noise is never taken to be louder than this

  // Pure rule, tested in Node: feed it the loudness every STEP; it answers "wait", "speech", "end" or "nothing".
  // The noise of the room is the quietest moment of the last few seconds. Speech always has such dips; an average
  // would climb while someone talks and then take their own voice for silence.
  // Times (ms) may be changed by the caller: { pause, longest, wait }.
  function detector({ pause = PAUSE, longest = LONGEST, wait = WAIT } = {}) {
    const recent = [];
    let time = 0, loud = 0, spoke = false, silent = 0;
    return level => {
      time += STEP;
      recent.push(level);
      if (recent.length > MEMORY / STEP) recent.shift();
      // until enough has been heard, do not believe the room is noisy: the speaker may have started at once
      const floor = Math.min(...recent, recent.length < MEMORY / STEP ? QUIET / 2 : NOISY);
      // once someone is speaking, softer sounds still count, so a fading end of a sentence is not cut
      if (level > Math.max(spoke ? QUIET * 0.6 : QUIET, floor * (spoke ? 2 : 3))) { loud += STEP; silent = 0; if (loud >= 2 * STEP) spoke = true; }
      else { loud = 0; silent += STEP; }
      if (spoke && (silent >= pause || time >= longest)) return "end";
      if (!spoke && time >= wait) return "nothing";
      return spoke ? "speech" : "wait";
    };
  }

  const Context = () => window.AudioContext || window.webkitAudioContext;
  const supported = () => !!(window.MediaRecorder && navigator.mediaDevices && Context());
  let context = null;
  // Call from a tap: phones start sound processing only then.
  function unlock() {
    if (!context || context.state === "closed") context = new (Context())();
    return context.state === "running" ? Promise.resolve() : context.resume(); // a call or a locked screen pauses it
  }

  // Listens for one phrase. onReady() is called when the microphone is really recording, onSpeech() once when a voice is heard.
  // done resolves to the recording, or null when nothing was said or cancel() was called; it rejects without a microphone.
  // finish() stops now and keeps what was recorded, whether or not it sounded like speech.
  // options: the detector's times, and tick(msOfQuiet, spoke) for a listening indicator.
  function phrase(onSpeech, onReady, options = {}) {
    let cancel = () => {}, stop = () => {}, cancelled = false;
    const done = (async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const close = () => stream.getTracks().forEach(t => t.stop());
      if (cancelled) { close(); return null; } // stopped while the phone was asking
      await unlock().catch(() => {});
      const source = context.createMediaStreamSource(stream), analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize), parts = [], recorder = new window.MediaRecorder(stream);
      recorder.ondataavailable = e => parts.push(e.data);
      return new Promise(resolve => {
        const judge = detector(options);
        let timer = null, told = false, over = false, quiet = 0;
        const finish = keep => {
          if (over) return;
          over = true;
          clearInterval(timer);
          recorder.onstop = () => { source.disconnect(); close(); resolve(keep ? new Blob(parts, { type: recorder.mimeType }) : null); };
          try { recorder.stop(); } catch (_) { recorder.onstop(); }
        };
        cancel = () => finish(false);
        stop = () => finish(true);
        recorder.start();
        onReady();
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          const level = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length), verdict = judge(level);
          quiet = level > QUIET ? 0 : quiet + STEP;
          if (options.tick) options.tick(quiet, told || verdict === "speech");
          if (verdict === "speech" && !told) { told = true; onSpeech(); }
          else if (verdict === "end") finish(true);
          else if (verdict === "nothing") finish(false);
        }, STEP);
      });
    })();
    return { done, cancel: () => { cancelled = true; cancel(); }, finish: () => { cancelled = true; stop(); } };
  }

  if (typeof module !== "undefined") module.exports = { detector };
  else window.VoiceEar = { supported, unlock, phrase };
})();
