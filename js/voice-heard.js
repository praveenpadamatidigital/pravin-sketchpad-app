/*
 * voice-heard.js
 * One job: turn what the microphone heard into the one sentence the user meant, and decide when the user has finished.
 * It only reads and returns text; the app owns the microphone and the board. No AI tokens are used.
 *
 * TO MAKE LISTENING MORE FORGIVING, change only the lists here:
 *   START_AGAIN  words after which the user begins the command again: "write the box, SORRY, in 1.1 write bank"
 *   LEAD_IN      words before a command that mean nothing: "NO WAIT, in 1.1 write bank"
 *   UNFINISHED   last words that show more is coming: "in 1.1 write THE ..."
 *   WAIT         how long to wait, in milliseconds after the last word
 */
(function () {
  "use strict";

  const START_AGAIN = ["sorry", "no wait", "wait", "no no", "no", "i mean", "scratch that", "start again", "actually"];
  const LEAD_IN = ["no", "wait", "sorry", "ok", "okay", "hey", "please", "uh", "um", "erm", "so", "now", "yeah", "yes", "actually", "i mean", "can you", "could you", "i want to", "i want you to", "let's"];
  const UNFINISHED = ["write", "right", "type", "add", "put", "say", "enter", "make", "change", "move", "in", "into", "to", "of", "for", "at", "on", "with", "about", "from", "and", "or", "the", "a", "an", "my", "is", "point", "border", "background", "color", "colour", "box", "sorry", "no", "wait"];
  const WAIT = {
    complete: 600,    // nothing can follow, such as "make 1.1 green"
    open: 1300,       // text may go on, such as "in 1.1 write call the bank"
    unfinished: 2600  // the last word shows that more is coming
  };

  const anyOf = list => "(?:" + list.slice().sort((a, b) => b.length - a.length).join("|") + ")";
  const LEAD = new RegExp("^(?:" + anyOf(LEAD_IN) + "\\b[\\s,.!?]*)+", "i");
  const AGAIN = new RegExp("[\\s,.!?]+" + anyOf(START_AGAIN) + "\\b[\\s,.!?]+", "gi");
  const MORE = new RegExp("(?:^|\\s)" + anyOf(UNFINISHED) + "$", "i");

  // The sentence without a false start and without lead-in words. isCommand(text) says whether text is a complete command:
  // only then is it cut, so "write sorry for the delay in 1.1" keeps its "sorry".
  function tidy(spoken, isCommand) {
    const phrase = String(spoken || "").trim();
    for (const m of [...phrase.matchAll(AGAIN)].reverse()) {
      const rest = phrase.slice(m.index + m[0].length).replace(LEAD, "");
      if (rest && isCommand(rest)) return rest;
    }
    const plain = phrase.replace(LEAD, "");
    return plain && plain !== phrase && isCommand(plain) ? plain : phrase;
  }

  // guesses: what the browser thinks was said, best first. The first guess that is a command wins, otherwise the first guess.
  function choose(guesses, isCommand) {
    const list = Array.from(guesses || []).filter(g => g && g.trim());
    for (const guess of list) {
      const text = tidy(guess, isCommand);
      if (isCommand(text)) return text;
    }
    return list[0] || "";
  }

  // The browser returns a long phrase in pieces. Returns every guess for the whole phrase, best first.
  // Some phones repeat the earlier words in each piece; those are not added twice.
  function join(results) {
    const pieces = Array.from(results || []).map(r => Array.from(r, g => String(g.transcript || "").trim()));
    if (!pieces.length) return [];
    const add = (before, piece) => (piece.toLowerCase().startsWith(before.toLowerCase()) ? piece : (before + " " + piece).trim());
    const before = pieces.slice(0, -1).reduce((text, p) => add(text, p[0] || ""), "");
    return pieces[pieces.length - 1].map(p => add(before, p));
  }

  function waitAfter(phrase, isComplete) {
    if (isComplete) return WAIT.complete;
    return MORE.test(String(phrase || "").trim().replace(/[.,!?]+$/, "")) ? WAIT.unfinished : WAIT.open;
  }

  const VoiceHeard = { tidy, choose, join, waitAfter, WAIT };
  if (typeof module !== "undefined") module.exports = VoiceHeard;
  else window.VoiceHeard = VoiceHeard;
})();
