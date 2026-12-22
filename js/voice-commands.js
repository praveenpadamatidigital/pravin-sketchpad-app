/*
 * voice-commands.js
 * The list of voice commands, and the one place that decides whether spoken words are a command, a sentence to type,
 * or a sentence with a command at its end. No AI tokens are used.
 *
 * HOW TO ADD A COMMAND: call VoiceCommands.add(entry), in a file of its own or in js/voice-basics.js, and give the app an
 * action with the same type (VOICE_ACTIONS in the page). Nothing else has to change; the help list shows the new entry too.
 *
 * entry = {
 *   type        name of the command, for example "color"
 *   does        what it does, in a few plain words (help list)
 *   examples    sentences to say (help list and tests)
 *   quick       true, or a function of the command: nothing more can follow it, so the app may stop listening at once
 *   inBox       true when it also works while the user dictates into an open box
 *   endsWith    action words that can begin this command after another sentence: "call the bank, CHANGE the color to green"
 *   read(words, phrase, context)
 *               returns { type, ... } or null. Look for key words, not for a fixed sentence, and return null when the phrase
 *               has words this command does not know. That is what keeps normal sentences safe.
 * }
 * context = { items, selectedId, inBox, onSelection, now }; onSelection is true when a shape is selected
 *
 * Later, a phrase that no entry understands could be sent to an AI model: that belongs in the app, where parse() returns
 * no command. Everything here keeps working without it.
 */
(function () {
  "use strict";

  const entries = [];
  function add(entry) { entries.push(entry); }

  // "Tomorrow's Border." -> ["tomorrow", "border"]
  function wordsOf(text) {
    return String(text || "").toLowerCase().replace(/['\u2019]s\b/g, "").split(/[^a-z0-9'\u2019]+/).filter(Boolean);
  }
  function readWhole(list, phrase, context) {
    for (const entry of list) {
      const command = entry.read(wordsOf(phrase), phrase, context);
      if (command) return command;
    }
    return null;
  }

  // Words before a command that show it is still part of the sentence: "I do not want to | change the color to green".
  const UNFINISHED = /\b(?:to|not|don'?t|never|will|should|must|can|cannot|can'?t|we|you|they|how|why|when|if)$/i;

  /*
   * Returns { text, command, then }.
   *   text     the words left to type or to look up: "" when the whole phrase was understood
   *   command  what the entry returned, or null
   *   then     a second command found at the end: "write call the bank in outcome 2 | and change the color to green"
   */
  function parse(spoken, context) {
    const ctx = Object.assign({ items: [], selectedId: null, inBox: false, now: new Date() }, context);
    const phrase = String(spoken || "").replace(/[ \t]+/g, " ").trim();
    const usable = entries.filter(e => !ctx.inBox || e.inBox);
    const canEnd = usable.filter(e => e.endsWith);
    let command = readWhole(canEnd, phrase, ctx);
    if (command) return { text: "", command, then: null };

    let text = phrase, tail = null;
    const actions = [...new Set(canEnd.flatMap(e => e.endsWith))].join("|");
    if (actions) {
      for (const m of phrase.matchAll(new RegExp("[\\s.,;]+(?=(?:please |can you )?(?:" + actions + ")\\b)", "gi"))) {
        const head = phrase.slice(0, m.index + m[0].trimEnd().length).replace(/[\s,;]+$/, "").replace(/\s+(?:and|then|and then)$/i, "");
        if (!head || UNFINISHED.test(head)) continue;
        tail = readWhole(canEnd, phrase.slice(m.index + m[0].length), ctx);
        if (tail && !tail.onlyAlone) { text = head; break; }
        tail = null;
      }
    }
    command = readWhole(usable.filter(e => !e.endsWith), text, ctx);
    if (command) return { text: "", command, then: tail };
    return { text, command: tail, then: null };
  }

  // Is this command complete, so that waiting for more words is a waste of time? "Delete 2" is not: "point 3" may follow.
  function isQuick(command) {
    const entry = command && entries.find(e => e.type === command.type);
    return !!entry && (typeof entry.quick === "function" ? entry.quick(command) : !!entry.quick);
  }

  const VoiceCommands = { add, parse, wordsOf, isQuick, list: () => entries.slice() };
  if (typeof module !== "undefined") module.exports = VoiceCommands;
  else window.VoiceCommands = VoiceCommands;
})();
