/*
 * voice-words.js
 * One job: write names and technical terms the way Pravin writes them.
 * Speech recognition often hears "raitu bandhu" or "dot net". This file turns them into "Rythu Bandhu" and ".NET".
 * It only reads and returns text. No AI tokens are used.
 *
 * To add a word: add a line to WORDS with the right spelling and a pattern of what the microphone hears.
 */
(function () {
  "use strict";

  const RYTHU = "(?:rythu|raitu|raithu|rytu|rythu|raitha|rithu|ritu)";
  const WORDS = [
    ["Rythu Bharosa", RYTHU + " ?(?:bharosa|barosa|bharossa|bhrosa|barossa|bharos)"],
    ["Rythu Bandhu", RYTHU + " ?(?:bandhu|bandu|bundhu|bundu)"],
    ["Bhu Bharati", "(?:bhu|bhoo|boo) ?(?:bharati|bharathi|barathi|barati)"],
    ["Udemy", "(?:you|u) ?dem(?:y|i|ie)|udemi"],
    [".NET", "dot ?net"],
    ["LangChain", "lang ?chain"],
    ["LangGraph", "lang ?graph"],
    ["GitHub", "git ?hub"],
    ["JavaScript", "java ?script"],
    ["TypeScript", "type ?script"],
    ["AI-103", "a\\.? ?i\\.? ?-?103"],
    ["AZ-305", "a\\.? ?z\\.? ?-?305"]
  ].map(([right, heard]) => ({ right, heard: new RegExp("(^|[^A-Za-z0-9])(?:" + heard + ")(?![A-Za-z0-9])", "gi") }));

  // Returns the text with every known word spelled correctly.
  function fix(text) {
    return WORDS.reduce((t, w) => t.replace(w.heard, (_, before) => before + w.right), String(text || ""));
  }

  function countKnown(text) {
    return WORDS.filter(w => text.includes(w.right)).length;
  }

  // The browser can return several guesses for one phrase, best first.
  // Take the first one, unless a later guess has more of the known words.
  function best(guesses) {
    const fixed = Array.from(guesses || [], fix).filter(t => t.trim());
    return fixed.reduce((top, t) => (countKnown(t) > countKnown(top) ? t : top), fixed[0] || "");
  }

  const VoiceWords = { fix, best };
  if (typeof module !== "undefined") module.exports = VoiceWords;
  else window.VoiceWords = VoiceWords;
})();
