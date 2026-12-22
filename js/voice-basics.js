/*
 * voice-basics.js
 * The short commands of the Voice button: undo, add a task, add a note, make a page.
 * Entries for js/voice-commands.js, which must be loaded first. Its header explains the fields.
 */
(function () {
  "use strict";

  const POLITE = "^(?:(?:hey|ok|okay|please|uh|um|erm|can you)\\s+)*";
  // An entry whose text follows the action: "add task | call the bank".
  function withText(type, does, examples, action) {
    const pattern = new RegExp(POLITE + "(?:" + action + ")[\\s,:]+(.+)$", "is");
    return { type, does, examples, inBox: false, read: (words, phrase) => { const m = phrase.match(pattern); return m ? { type, text: m[1].trim() } : null; } };
  }

  const entries = [
    {
      type: "undo", does: "Take back the last change", examples: ["Undo"], inBox: false, quick: true,
      read: words => (/^undo(?: (?:that|this|it|last|the last|action|step|change|last change))?$/.test(words.join(" ")) ? { type: "undo" } : null)
    },
    withText("task", "Add a task box", ["Add task call the farmer office"], "(?:add|create|new|make)(?: a| an| the)?(?: new)? task"),
    withText("note", "Add a sticky note", ["Add note ask about the deadline"], "(?:add|create|new|make|quick)(?: a| an| the)?(?: new| quick)? (?:sticky note|sticky|note)"),
    withText("page", "Make a new page", ["New page interview questions"], "(?:add|create|new|make)(?: a| an| the)?(?: new)? page(?: called| named)?"),
    {
      type: "page", does: "Ask for the name of a new page", examples: ["New page"], inBox: false, // no name yet: the app asks
      read: words => (/^(?:(?:add|create|make|open) (?:a )?)?new page$|^(?:add|create|make) (?:a )?page$/.test(words.join(" ")) ? { type: "page", text: "" } : null)
    }
  ];
  if (typeof module !== "undefined") module.exports = entries;
  else entries.forEach(window.VoiceCommands.add);
})();
