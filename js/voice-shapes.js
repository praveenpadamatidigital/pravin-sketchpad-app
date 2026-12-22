/*
 * voice-shapes.js
 * One job: understand spoken commands that draw, arrange, connect, remove, show or read shapes.
 * Entries for js/voice-commands.js, which must be loaded first; its header explains the fields. Load this file before
 * js/voice-box.js, so that "add a box with ..." makes a box and is not read as "add ... in <box>".
 * It only reads text. js/shape-actions.js works out the new positions and the app changes the board. No AI tokens are used.
 *
 * In the commands below, a target is what the user called the shape: a number ("2.3"), a name ("outcome 2"), or "" when
 * no shape was named. The app then uses the selected shape, or asks which one.
 *
 * To add a command: add one entry() with its examples, and an action with the same type to VOICE_ACTIONS in the app.
 */
(function () {
  "use strict";

  const boxFinder = () => (typeof module !== "undefined" ? require("./voice-box.js") : window.VoiceBox);
  const POLITE = /^(?:(?:hey|ok|okay|please|now|uh|um|erm|can you|could you)[\s,]+)*/i;

  const SHAPES = {
    box: "rect", rectangle: "rect", square: "rect", diamond: "diamond", decision: "diamond", database: "database", db: "database",
    cloud: "cloud", circle: "ellipse", oval: "ellipse", ellipse: "ellipse", queue: "queue", section: "group", group: "group"
  };
  const SHAPE_WORDS = Object.keys(SHAPES).join("|");

  // Where a shape goes, next to another one. Longer wordings come first.
  const PLACES = [
    ["right", "to the right of|right of|on the right of|next to|beside|after"], ["left", "to the left of|left of|on the left of|before"],
    ["below", "below|under|underneath|beneath"], ["above", "above|over|on top of"], ["inside", "inside|into|in"]
  ];
  const PLACE_WORDS = PLACES.map(p => p[1]).join("|");
  const placeOf = words => PLACES.find(p => p[1].split("|").includes(words.toLowerCase()))[0];

  // How much. Returns { size: "little" | "normal" | "lot" | a number of board units, rest: the phrase without those words }.
  const SPOKEN_AMOUNTS = { ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, "a hundred": 100, "one hundred": 100, "two hundred": 200 };
  function takeAmount(phrase) {
    let size = "normal";
    const rest = phrase
      .replace(/\s+(?:by\s+)?(\d+|ten|twenty|thirty|forty|fifty|(?:a |one |two )?hundred)\s*(?:pixels?|px|points?|units?)\b/i, (_, n) => { size = Number(n) || SPOKEN_AMOUNTS[n.toLowerCase()]; return ""; })
      .replace(/\s+by\s+(\d+)$/i, (_, n) => { size = Number(n); return ""; })
      .replace(/\s+(?:just\s+)?(?:a (?:little|tiny|small)(?: bit)?|a bit|slightly)\b/i, () => { size = "little"; return ""; })
      .replace(/\s+(?:a lot|much|far|way)\b/i, () => { size = "lot"; return ""; })
      .replace(/\s+(?:more|further)\b/i, "");
    return { size, rest };
  }

  // "this", "it" and "the selected box" mean the selection: no name.
  const targetOf = words => {
    const name = String(words || "").trim().replace(/[\s,]+$/, "");
    return /^(?:it|this|that|here|the selected|the current|this one|that one)?(?:\s*(?:box|shape|arrow|note|one|section))?$/i.test(name) && !/^\s*(?:box|arrow|section|note)\s+\S/i.test(name) ? "" : name;
  };
  const plain = phrase => phrase.replace(POLITE, "").replace(/[.!?]+$/, "").replace(/\btext ?box\b/gi, "box").trim();

  const SHORT_FORMS = {
    move: { verb: "move", pattern: /^(.+?)\s+(?:(?:a (?:little|lot|bit)|slightly)\s+)?(?:to the )?(?:left|right|up|down)\b/i },
    size: { verb: "make", pattern: /^(.+?)\s+(?:(?:a (?:little|lot|bit)|slightly|much)\s+)?(?:bigger|larger|smaller|wider|narrower|taller|shorter)$/i }
  };
  // An entry for the command microphone. read(phrase, context) gets the phrase without polite words and the final full stop.
  // quick: see js/voice-commands.js.
  function entry(type, does, examples, read, quick) {
    return {
      type, does, examples, inBox: false, quick,
      read(words, phrase, context) {
        const board = context || { items: [], selectedId: null }, said = plain(phrase);
        // Short forms: "1.1 left" means "move 1.1 left", "1.1 bigger" means "make 1.1 bigger".
        const short = SHORT_FORMS[type] && said.match(SHORT_FORMS[type].pattern);
        const isShort = short && !!boxFinder().spokenNumber(short[1]) && !!boxFinder().find(short[1], board.items || []);
        const command = read(isShort ? SHORT_FORMS[type].verb + " " + said : said, board);
        return command ? { type, ...command } : null;
      }
    };
  }

  const entries = [
    entry("create", "Draw a new shape", ["Create a box with the text cloud AWS", "Add a circle called API below 2.1", "Draw a database called orders in section 3", "Create a new box"], (phrase, context) => {
      const m = phrase.match(new RegExp("^(?:create|add|draw|make|insert|new)\\s+(?:a |an |another |the |one )?(?:new |small |big )?(" + SHAPE_WORDS + ")\\b(?:\\s+(?:box|shape))?[\\s,:]*(.*)$", "is"));
      if (!m || (/^make\s+(?!an? |another )/i.test(phrase))) return null; // "make box 2 bigger" is not a new box
      let rest = m[2].trim(), place = null;
      // The place may come last and must name a shape that exists; otherwise the words belong to the text.
      const joins = [...rest.matchAll(new RegExp("(?:^|\\s)(" + PLACE_WORDS + ")\\s+", "gi"))].reverse();
      for (const j of joins) {
        const target = rest.slice(j.index + j[0].length);
        const known = targetOf(target) === "" ? context.selectedId : boxFinder().find(target, context.items || [], context.selectedId);
        if (known) { place = { where: placeOf(j[1]), target: targetOf(target) }; rest = rest.slice(0, j.index).trim(); break; }
      }
      const text = rest.replace(/^(?:with|and)?\s*(?:(?:the|a)\s+)?(?:text|label|name|title|words?)\b[\s,:]*(?:of\s+)?/i, "").replace(/^(?:called|named|labelled|labeled|saying|that says|which says|for|with)\b[\s,:]*/i, "");
      return { shape: SHAPES[m[1].toLowerCase()], text: text.trim(), place };
    }),

    entry("connect", "Draw an arrow between two shapes", ["Connect 1.1 to 2.3", "Draw an arrow from 1.2 to 3.1"], phrase => {
      const m = phrase.match(/^(?:connect|link|join)\s+(.+?)\s+(?:to|with|and)\s+(.+)$/i) ||
        phrase.match(/^(?:draw|add|create|make|put)\s+(?:an?\s+)?(?:arrow|line|connection)\s+(?:from|between)\s+(.+?)\s+(?:to|and)\s+(.+)$/i);
      return m ? { from: targetOf(m[1]), to: targetOf(m[2]) } : null;
    }),

    entry("section", "Put a section around shapes", ["Group 1.1 and 1.2", "Group 1.1 and 1.2 as morning"], phrase => {
      const m = phrase.match(/^group\s+(.+?)(?:\s+(?:as|called|named)\s+(.+))?$/i);
      const targets = m ? m[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s+with\s+/i).map(targetOf) : [];
      return targets.length > 1 ? { targets, text: m[2] || "" } : null;
    }),

    entry("move", "Move a shape", ["Move 2.3 left", "Move this down a little", "Move 2.3 right by 100", "Move 1.2 below 2.1", "Move 1.2 to section 3"], phrase => {
      if (!/^(?:move|shift|push|slide|nudge)\b/i.test(phrase)) return null;
      const amount = takeAmount(phrase.replace(/\s+(left|right|up|down)\s+(?:by\s+)?(\d+)$/i, " by $2 pixels $1"));
      let m = amount.rest.match(/^\S+\s*(.*?)\s*(?:\b(?:to|towards?)\s+)?(?:the\s+)?\b(left|right|up|down|upwards?|downwards?)(?:\s+side)?$/i);
      if (m) return { target: targetOf(m[1]), direction: m[2].toLowerCase().replace(/wards?$/, ""), size: amount.size };
      m = phrase.match(new RegExp("^\\S+\\s+(?:(.*?)\\s+)?(" + PLACE_WORDS + "|to)\\s+(.+)$", "i"));
      return m && targetOf(m[3]) ? { target: targetOf(m[1]), place: { where: m[2].toLowerCase() === "to" ? "inside" : placeOf(m[2]), target: targetOf(m[3]) } } : null;
    }, command => !command.place),

    entry("size", "Make a shape bigger or smaller", ["Make 2.3 bigger", "Make this a little wider", "Make 1.2 a lot smaller"], phrase => {
      const amount = takeAmount(phrase);
      const m = amount.rest.match(/^(?:make|resize|turn)\s+(.*?)\s*\b(bigger|larger|smaller|wider|narrower|taller|higher|shorter)$/i);
      if (!m) return null;
      const change = { bigger: [1, 1], larger: [1, 1], smaller: [-1, -1], wider: [1, 0], narrower: [-1, 0], taller: [0, 1], higher: [0, 1], shorter: [0, -1] }[m[2].toLowerCase()];
      return { target: targetOf(m[1]), wide: change[0], tall: change[1], size: amount.size, word: m[2].toLowerCase() };
    }, true),

    entry("retext", "Replace or clear the text of a shape", ["Change the text of 2.3 to call the bank", "Replace the text in 1.2 with office visit", "Clear the text of 2.3"], phrase => {
      let m = phrase.match(/^(?:clear|empty|erase|remove|delete)\s+(?:the\s+)?(?:text|words|label)(?:\s+(?:of|in|from|on)\s+(.+))?$/i);
      if (m) return { target: targetOf(m[1]), text: "" };
      m = phrase.match(/^(?:change|replace|set)\s+(?:the\s+)?(?:text|words|label|name|title)(?:\s+(?:of|in|on)\s+(.+?))?\s+(?:to|with|by)\s+(.+)$/i) || phrase.match(/^(?:rename)\s+(.+?)\s+(?:to|as)\s+(.+)$/i);
      return m ? { target: targetOf(m[1]), text: m[2].trim() } : null;
    }),

    entry("duplicate", "Copy a shape", ["Duplicate 2.3", "Copy this"], phrase => {
      const m = phrase.match(/^(?:duplicate|copy|clone)(?:\s+(.+))?$/i);
      return m ? { target: targetOf(m[1]) } : null;
    }),

    // Not quick: "delete 2" may go on with "point 3".
    entry("delete", "Delete a shape (say undo to bring it back)", ["Delete 2.3", "Delete arrow 5", "Remove this"], phrase => {
      const m = phrase.match(/^(?:delete|remove|erase)(?:\s+(.+))?$/i);
      return m ? { target: targetOf(m[1]) } : null;
    }),

    entry("zoom", "Zoom in, out, or to a shape", ["Zoom in", "Zoom out", "Fit the board", "Zoom to 2.3"], phrase => {
      if (/^(?:zoom (?:to )?fit|fit|(?:fit|show)(?: me)? (?:the )?(?:whole |full |entire )?(?:board|page|screen|everything|all)|(?:fit|show) (?:it )?to (?:the )?screen)$/i.test(phrase)) return { how: "fit" };
      const m = phrase.match(/^zoom\s+(in|out)(?:\s+(?:a (?:little|bit|lot)|more))?$/i);
      if (m) return { how: m[1].toLowerCase() };
      const to = phrase.match(/^(?:zoom|zoom in|go|focus)\s+(?:to|on|into)\s+((?:the\s+)?(?:box|section|number)?\s*[\d].*|this(?: box)?)$/i) || phrase.match(/^zoom\s+(?:in\s+)?(?:to|on|into)\s+(.+)$/i);
      return to ? { how: "to", target: targetOf(to[1]) } : null;
    }, command => command.how !== "to"),

    entry("select", "Select a shape", ["Select 2.3"], phrase => {
      const m = phrase.match(/^(?:select|pick|choose)\s+(.+)$/i);
      return m && targetOf(m[1]) ? { target: targetOf(m[1]) } : null;
    }),

    entry("read", "Read a shape or the whole page aloud", ["Read 2.3", "Read section 1", "Read the page"], phrase => {
      const m = phrase.match(/^(?:read|read out|read aloud)(?:\s+(?:out|aloud))?(?:\s+(.+?))?(?:\s+(?:aloud|out|out loud|to me))?$/i);
      if (!m) return null;
      if (/^(?:the |my |this )?(?:whole |entire )?(?:page|board|plan|everything|all)(?:\s+plan)?$/i.test(m[1] || "")) return { target: "", all: true };
      return { target: targetOf(m[1]) };
    })
  ];
  if (typeof module !== "undefined") module.exports = entries;
  else entries.forEach(window.VoiceCommands.add);
})();
