/*
 * voices.js
 * One job: the voice that reads aloud. The tutor does not know which one is used.
 *
 * HOW TO ADD A VOICE ENGINE (Piper, Kokoro, a hosted service): call Voices.add with
 *   id                                  short name, "piper"
 *   voices()                            [{ id, label }] the voices it offers
 *   speak(text, voiceId, rate, onend, onerror)   says one short piece; onerror(true) when another reader cut it off
 *   stop()
 *   unlock()                            optional: called on a tap, for phones that only play sound after one
 * It then shows up in the voice list of the tutor window. Nothing else changes.
 *
 * Built in: "device", the voices of the phone or laptop. Free, nothing to download.
 * The choice is kept in this browser.
 */
(function () {
  "use strict";

  const CHOICE = "sketchpad_voice_reply_v1";
  const load = () => { try { return localStorage.getItem(CHOICE) || ""; } catch (_) { return ""; } };
  const synth = () => window.speechSynthesis;

  // Better sounding voices first: "natural" and online voices, then Google's, then Indian English.
  const rank = v => (/natural|neural/i.test(v.name) ? 8 : 0) + (/online/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0) + (/en[-_]IN/i.test(v.lang) ? 1 : 0);
  const deviceVoices = () => (synth() && synth().getVoices ? synth().getVoices() : []).filter(v => /^en/i.test(v.lang)).sort((a, b) => rank(b) - rank(a));

  const device = {
    id: "device",
    voices: () => [{ id: "", label: "Voice: automatic" }].concat(deviceVoices().map(v => ({ id: v.voiceURI, label: v.name + " (" + v.lang + ")" }))),
    speak(text, voiceId, rate, onend, onerror) {
      const u = new SpeechSynthesisUtterance(text);
      const voice = deviceVoices().find(v => v.voiceURI === voiceId);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : "en-IN";
      u.rate = rate;
      u.onend = onend;
      u.onerror = e => onerror(/interrupted|canceled|not-allowed/.test(e.error));
      synth().speak(u);
    },
    stop: () => { if (synth()) synth().cancel(); },
    unlock: () => { if (synth() && window.SpeechSynthesisUtterance) { synth().cancel(); synth().speak(new SpeechSynthesisUtterance(" ")); } }
  };

  const engines = [device];
  const listeners = [];
  const tell = () => listeners.forEach(f => f());
  // a choice is "engine|voice"; an unknown or missing one falls back to the device's automatic voice
  const list = () => engines.flatMap(e => e.voices().map(v => ({ id: e.id + "|" + v.id, label: v.label })));
  const chosen = () => (list().some(v => v.id === load()) ? load() : "device|");
  function current() {
    const [engineId, ...rest] = chosen().split("|");
    return { engine: engines.find(e => e.id === engineId) || device, voice: rest.join("|") };
  }

  const Voices = {
    add(engine) { engines.push(engine); tell(); },
    list, chosen,
    choose(id) { try { localStorage.setItem(CHOICE, id); } catch (_) {} },
    changed: f => listeners.push(f),
    supported: () => !!(synth() && window.SpeechSynthesisUtterance) || engines.length > 1,
    speak(text, { rate, onend, onerror }) {
      const { engine, voice } = current();
      engine.speak(text, voice, rate || 1, onend, onerror);
    },
    stop: () => engines.forEach(e => e.stop()),
    unlock: () => engines.forEach(e => e.unlock && e.unlock())
  };
  if (synth() && synth().addEventListener) synth().addEventListener("voiceschanged", tell);
  window.Voices = Voices;
})();
