/*
 * voice-commands.js
 * One job: decide whether spoken words are a command, a sentence to type, or a sentence with a command at its end.
 *
 * Commands are recognised by key words, not by fixed sentences: an action (change), a target (border) and a value (green),
 * in any natural order. Each kind of command is a small "reader" in its own file (js/voice-color.js is the first).
 * A reader is { startsWith, read(words, phrase) }:
 *   startsWith  the action words that can begin this command inside a longer sentence
 *   read        returns the command as an object, or null when the phrase is not entirely this command.
 *               This is what keeps normal sentences safe: a reader must refuse a phrase with words it does not know.
 * No AI tokens are used.
 */
(function () {
  "use strict";

  const readers = [];
  function add(reader) { readers.push(reader); }

  // "Tomorrow's Border." -> ["tomorrow", "border"]
  function wordsOf(text) {
    return String(text || "").toLowerCase().replace(/['\u2019]s\b/g, "").split(/[^a-z0-9'\u2019]+/).filter(Boolean);
  }
  function readWhole(phrase) {
    for (const reader of readers) {
      const command = reader.read(wordsOf(phrase), phrase);
      if (command) return command;
    }
    return null;
  }

  // Words before a command that show it is still part of the sentence: "I do not want to | change the color to green".
  const UNFINISHED = /\b(?:to|not|don'?t|never|will|should|must|can|cannot|can'?t|we|you|they|how|why|when|if)$/i;

  /*
   * Returns { text, command }.
   *   text     the words left to type: "" when the whole phrase was a command
   *   command  what the reader returned, or null
   */
  function parse(spoken) {
    const phrase = String(spoken || "").replace(/[ \t]+/g, " ").trim();
    const whole = readWhole(phrase);
    if (whole) return { text: "", command: whole };
    const actions = [...new Set(readers.flatMap(r => r.startsWith))].join("|");
    if (actions) {
      for (const m of phrase.matchAll(new RegExp("[\\s.,;]+(?=(?:please |can you )?(?:" + actions + ")\\b)", "gi"))) {
        const head = phrase.slice(0, m.index + m[0].trimEnd().length).replace(/[\s,;]+$/, "").replace(/\s+(?:and|then|and then)$/i, "");
        if (!head || UNFINISHED.test(head)) continue;
        const command = readWhole(phrase.slice(m.index + m[0].length));
        if (command && !command.onlyAlone) return { text: head, command };
      }
    }
    return { text: phrase, command: null };
  }

  const VoiceCommands = { add, parse, wordsOf };
  if (typeof module !== "undefined") module.exports = VoiceCommands;
  else window.VoiceCommands = VoiceCommands;
})();
