/*
 * voice-color.js
 * One job: find a spoken colour request in a phrase, however it is worded. Examples:
 *   "change the color to green"               border (the default)
 *   "change the text border color to green"   border
 *   "make the box green", "green background"  background
 *   "change the text color to red"            text
 *   "make outcome 2 blue", "change the border of outcome 2 to blue"   a box by its name (the app looks the name up)
 * It is an entry for js/voice-commands.js, which must be loaded first. It only reads text. The app decides which shape gets the colour. No AI tokens are used.
 *
 * How it works: a phrase is a colour request when it ends in a colour and every other word is one that people use
 * when they ask for a colour (the lists below). One word outside the lists, and it is a normal sentence that gets typed.
 */
(function () {
  "use strict";

  // Spoken word -> pen colour key used by the app (PEN_COLORS), or "default" for the colour the box had at first.
  const COLORS = {
    green: "green", blue: "blue", red: "red", amber: "amber", orange: "amber", yellow: "amber",
    ink: "ink", white: "ink", black: "ink", normal: "default", default: "default", original: "default"
  };
  const OTHER_COLORS = ["purple", "violet", "pink", "brown", "grey", "gray", "cyan", "teal", "gold", "silver", "maroon", "navy", "indigo"];
  const set = text => new Set(text.split(" "));
  const VERBS = set("change turn set make give paint color colour fill put mark update switch");
  const BORDER = set("border borders outline outlines edge edges frame boundary");
  const BACKGROUND = set("background backgrounds fill filling inside");
  const COLOR_WORD = set("color colour colors colours");
  const BOX = set("box boxes shape block card note sticky");
  const TEXT = set("text texts font letters words writing");
  const POINTING = set("it this that its selected");
  const SMALL = set("please can could would you i want need we us let me to the a an my of for in into as with be now also just from current selected whole entire around here around's light dark one");
  const isKnown = w => [VERBS, BORDER, BACKGROUND, COLOR_WORD, BOX, TEXT, POINTING, SMALL].some(s => s.has(w));
  const boxFinder = () => (typeof module !== "undefined" ? require("./voice-box.js") : window.VoiceBox);
  /*
   * Reads a phrase that should be a colour request and nothing else. Returns null, or:
   *   type      "color"
   *   color     a pen colour key, "default", or null when the app does not have the colour
   *   name      the colour word as spoken
   *   part      "border", "background" or "text"
   *   boxName   the name of another box, when one was said; the app must check that such a box exists
   *   onlyAlone true for short or named requests, which count only when nothing else was said before them
   */
  function read(spokenWords, phrase, context) {
    const words = spokenWords.join(" ").replace(/\bback ground\b/g, "background").replace(/\btextbox(es)?\b/g, "text box").split(" ");
    while (words.length && /^(?:please|now|color|colour|only)$/.test(words[words.length - 1])) words.pop();
    // With a shape selected, the colour alone is enough: "green" colours its border.
    if (context && context.onSelection && words.length === 1 && COLORS[words[0]]) {
      return { type: "color", color: COLORS[words[0]], name: words[0], part: "border", boxName: "", onlyAlone: true };
    }
    if (words.length < 2 || words.length > 16) return null;
    // "red border 1.1": put the number in front, "1.1 red border"
    const isNumberWord = w => /^(?:\d+|point|one|two|three|four|five|six|seven|eight|nine|ten)$/.test(w);
    let end = words.length;
    while (end > 0 && isNumberWord(words[end - 1])) end--;
    if (end > 0 && end < words.length && (COLORS[words[end - 1]] || BORDER.has(words[end - 1]) || BACKGROUND.has(words[end - 1]))) words.unshift(...words.splice(end));
    let name = words.pop();
    // "green border" and "green background color": the colour comes first
    if (!COLORS[name] && !OTHER_COLORS.includes(name)) {
      if (!BORDER.has(name) && !BACKGROUND.has(name)) return null;
      const i = words.findIndex(w => COLORS[w] || OTHER_COLORS.includes(w));
      if (i < 0) return null;
      words.push(name);
      name = words.splice(i, 1)[0];
    }
    const has = list => words.some(w => list.has(w));
    const hasVerb = has(VERBS), part = partOf(words), namesPart = has(COLOR_WORD) || has(BORDER) || has(BACKGROUND);
    // "one" is the number of a box, except in "this one" or "the selected one".
    const isNumberOne = i => words[i] === "one" && !/^(?:this|that|the|selected|current)$/.test(words[i - 1] || "");
    const unknown = words.filter((w, i) => !isKnown(w) || isNumberOne(i));
    const from = words.lastIndexOf("from"); // "from white to green"
    const rest = unknown.filter(w => !(from >= 0 && COLORS[w] && words.indexOf(w) === from + 1));
    let boxName = "";
    if (rest.length) { // perhaps the name of a box
      // Without "make" or "change" ("1.1 border red") it is a command only when a shape on the board has that number or name.
      const known = () => !!(context && context.items && boxFinder().find(rest.join(" "), context.items));
      if ((!hasVerb && !known()) || rest.some(w => /^(?:not|don.?t|never|no)$/.test(w))) return null;
      const action = words.findIndex(w => VERBS.has(w));
      const first = words.indexOf(rest[0]);
      const namedFirst = /^(?:in|on|for)$/.test(words[0]); // "in outcome 2, make the border green"
      if (first < action && !namedFirst) return null;
      const last = words.lastIndexOf(rest[rest.length - 1]);
      const nameWords = words.slice(first, last + 1);
      if (nameWords.length > 5 || nameWords.some(w => w === "and" || VERBS.has(w))) return null; // a sentence, not a name
      boxName = nameWords.join(" ");
    } else if (!namesPart && !(hasVerb && (has(BOX) || has(TEXT) || has(POINTING) || words[words.length - 1] === "to"))) return null;
    return {
      type: "color", color: COLORS[name] || null, name,
      part: boxName && !namesPart ? "background" : part,
      boxName, onlyAlone: !!boxName || !namesPart
    };
  }

  // Which part of the box the words mean.
  function partOf(words) {
    const said = list => words.some(w => list.has(w));
    if (said(BORDER)) return "border";
    if (words.some((w, i) => BACKGROUND.has(w) && !(i === 0 && w === "fill"))) return "background";
    if (words.some((w, i) => TEXT.has(w) && !BOX.has(words[i + 1]))) return "text"; // "text box" means the box
    if (said(BOX) || words[0] === "fill") return "background";
    return "border"; // "change the color to green"
  }

  const entry = {
    type: "color",
    does: "Colour the border, background or text of a box",
    examples: ["Change the border color to green", "Make the box blue", "Change the text color to red", "Change the border of outcome 2 to green", "Make outcome 2 green"],
    inBox: true,
    quick: true,
    endsWith: ["change", "turn", "set", "make", "give", "paint"],
    read
  };
  if (typeof module !== "undefined") module.exports = entry;
  else window.VoiceCommands.add(entry);
})();
