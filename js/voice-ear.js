/*
 * voice-ear.js
 * One job: record one spoken phrase and notice by itself when the speaker has finished, for hands-free Talk.
 * It only records. The caller turns the recording into words (Whisper, see js/page-maker.js).
 */
(function () {
  "use strict";
  const STEP = 100;            // ms between two looks at the loudness
  const PAUSE = 1500;          // this much quiet after speech ends the phrase
  const WAIT = 20000;          // nobody said anything: give up
  const LONGEST = 45000;       // a phrase is cut here, also in a room that is never quiet
  const QUIET = 0.015;         // loudness (RMS, 0 to 1) under this is never speech

  // Pure rule, tested in Node: feed it the loudness every STEP; it answers "wait", "speech", "end" or "nothing".
  // The noise level of the room is followed quickly downwards and slowly upwards.
  function detector() {
    let time = 0, floor = null, loud = 0, spoke = false, silent = 0;
    return level => {
      time += STEP;
      floor = floor === null ? Math.min(level, QUIET) : level < floor ? level : floor + (level - floor) * 0.01;
      if (level > Math.max(QUIET, floor * 3)) { loud += STEP; silent = 0; if (loud >= 2 * STEP) spoke = true; }
      else { loud = 0; silent += STEP; }
      if (spoke && (silent >= PAUSE || time >= LONGEST)) return "end";
      if (!spoke && time >= WAIT) return "nothing";
      return spoke ? "speech" : "wait";
    };
  }

  const Context = () => window.AudioContext || window.webkitAudioContext;
  const supported = () => !!(window.MediaRecorder && navigator.mediaDevices && Context());
  let context = null;
  // Call from a tap: phones start sound processing only then.
  function unlock() {
    if (!context) context = new (Context())();
    if (context.state === "suspended") context.resume();
  }

  // Listens for one phrase. onSpeech() is called once when a voice is heard.
  // done resolves to the recording, or null when nothing was said or cancel() was called; it rejects without a microphone.
  function phrase(onSpeech) {
    let cancel = () => {}, cancelled = false;
    const done = (async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const close = () => stream.getTracks().forEach(t => t.stop());
      if (cancelled) { close(); return null; } // stopped while the phone was asking
      unlock();
      const source = context.createMediaStreamSource(stream), analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize), parts = [], recorder = new window.MediaRecorder(stream);
      recorder.ondataavailable = e => parts.push(e.data);
      return new Promise(resolve => {
        const judge = detector();
        let timer = null, told = false;
        const finish = keep => {
          clearInterval(timer);
          recorder.onstop = () => { source.disconnect(); close(); resolve(keep ? new Blob(parts, { type: recorder.mimeType }) : null); };
          try { recorder.stop(); } catch (_) { recorder.onstop(); }
        };
        cancel = () => finish(false);
        recorder.start();
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          const verdict = judge(Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length));
          if (verdict === "speech" && !told) { told = true; onSpeech(); }
          else if (verdict === "end") finish(true);
          else if (verdict === "nothing") finish(false);
        }, STEP);
      });
    })();
    return { done, cancel: () => { cancelled = true; cancel(); } };
  }

  if (typeof module !== "undefined") module.exports = { detector };
  else window.VoiceEar = { supported, unlock, phrase };
})();
