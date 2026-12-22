/*
 * voice-color.js
 * One job: find a spoken colour request, such as "change the color to green", in a phrase.
 * It only reads text. The app decides which shape gets the colour. No AI tokens are used.
 */
(function () {
  "use strict";

  // Spoken word -> pen colour key used by the app (PEN_COLORS).
  const COLORS = {
    green: "green", blue: "blue", red: "red",
    amber: "amber", orange: "amber", yellow: "amber",
    ink: "ink", white: "ink", black: "ink"
  };
  const NAME = "(" + Object.keys(COLORS).join("|") + ")";
  const THING = "(?:the |this |its |it'?s |my )?(?:box |shape |border |outline |line )?(?:border |outline )?";

  // Clear requests. These are also accepted at the end of a longer sentence.
  const EXPLICIT = "(?:please )?(?:change|turn|set|make) " + THING + "(?:colou?r|border|outline) (?:in ?to |to |as )?" + NAME + "(?: colou?r)?";
  // Short requests. These count only when they are the whole phrase, so normal sentences are still typed.
  const SHORT = "(?:please )?(?:(?:change|turn|set|make) (?:it|this|the box|this box) (?:in ?to |to )?(?:the )?" + NAME + "(?: colou?r)?" +
    "|" + NAME + " (?:colou?r|border)|(?:colou?r|border) " + NAME + ")";

  const END = "(?: please)?[\\s.,!?]*$";
  const WHOLE = new RegExp("^\\s*(?:" + EXPLICIT + "|" + SHORT + ")" + END, "i");
  const AT_END = new RegExp("^(.*\\S)[\\s.,;]+(?:and |then |and then )?" + EXPLICIT + END, "is");

  // Returns { text, color }: the words left to type, and the colour key or null.
  function parse(spoken) {
    const phrase = String(spoken || "").replace(/[ \t]+/g, " ");
    let m = phrase.match(WHOLE);
    if (m) return { text: "", color: COLORS[m.slice(1).find(Boolean).toLowerCase()] };
    m = phrase.match(AT_END);
    if (m) return { text: m[1].replace(/[\s,;]+(?:and|then|and then)?$/i, ""), color: COLORS[m[2].toLowerCase()] };
    return { text: phrase, color: null };
  }

  const VoiceColor = { parse };
  if (typeof module !== "undefined") module.exports = VoiceColor;
  else window.VoiceColor = VoiceColor;
})();
