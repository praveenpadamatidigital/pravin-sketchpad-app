/*
 * reminder.js
 * One job: turn "Remind me at 5 PM to call the farmer office" into a title and a time, and into a Google Calendar link.
 * The link only opens Google Calendar with the event filled in. Nothing is saved until the user presses Save there.
 * No sign-in in this app, no AI tokens. Also the "reminder" entry for js/voice-commands.js, which must be loaded first.
 */
(function () {
  "use strict";

  const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, "forty five": 45 };
  const N = "(\\d{1,2}|" + Object.keys(NUMBERS).join("|") + ")";
  const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
  const PART_OF_DAY = { morning: 9, afternoon: 14, evening: 18, night: 20 };
  const EVENT_MINUTES = 15;

  const num = w => (/^\d+$/.test(w) ? Number(w) : NUMBERS[w.toLowerCase()]);
  const pad = n => String(n).padStart(2, "0");

  /*
   * Finds the time and the day in a sentence.
   * Returns { rest, start, hasTime, hasDay }: rest is the sentence without them. start is a Date.
   */
  function readTime(text, now) {
    let rest = " " + String(text || "").replace(/\s+/g, " ") + " ";
    const take = pattern => { // removes the first match and returns it
      const m = rest.match(new RegExp("(?<=[\\s,])" + pattern + "(?=[\\s,.!?])", "i"));
      if (m) rest = rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length);
      return m;
    };
    let m;

    // "in 20 minutes", "after two hours", "in half an hour"
    if ((m = take("(?:in|after) (?:half an hour|(?:" + N + "|an?) (minutes?|mins?|hours?|hrs?))"))) {
      const amount = /half/i.test(m[0]) ? 30 : (m[1] ? num(m[1]) : 1) * (/^h/i.test(m[2]) ? 60 : 1);
      return { rest: rest.trim(), start: new Date(now.getTime() + amount * 60000), hasTime: true, hasDay: true };
    }

    // the day
    let day = null;
    const shifted = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
    if (take("(?:the )?day after tomorrow")) day = shifted(2);
    else if (take("tomorrow")) day = shifted(1);
    else if (take("today")) day = shifted(0);
    else if ((m = take("(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? " + MONTH)) || (m = take("(?:on )?" + MONTH + " (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?! ?(?::|am|pm|a\\.m|p\\.m))"))) {
      const monthFirst = /\D/.test(m[1]);
      const month = MONTHS.indexOf((monthFirst ? m[1] : m[2]).slice(0, 3).toLowerCase());
      const date = Number(monthFirst ? m[2] : m[1]);
      day = new Date(now.getFullYear(), month, date);
      if (day < shifted(0)) day = new Date(now.getFullYear() + 1, month, date);
    } else if ((m = take("(?:on |next |this |coming )*(" + DAYS.join("|") + ")"))) {
      day = shifted((DAYS.indexOf(m[1].toLowerCase()) - now.getDay() + 7) % 7 || 7);
    }

    // the part of the day: "in the evening", "tonight"
    const partMatch = take("(?:in the |this |at )?(morning|afternoon|evening|night)") || take("(tonight)");
    const part = partMatch ? partMatch[1].toLowerCase().replace("tonight", "night") : "";
    if (part === "night" && /tonight/i.test(partMatch[0]) && !day) day = shifted(0);

    // the time: "at 5 PM", "5:30 p.m.", "17:00", "five o'clock", "half past four", "at noon"
    let hour = null, minute = 0, half = "";
    if (take("(?:at |by |around )?(?:12 )?(?:noon|midday)")) { hour = 12; half = "pm"; }
    else if ((m = take("(?:at |by |around )?(half|quarter) (past|to) " + N))) {
      hour = num(m[3]); minute = /half/i.test(m[1]) ? 30 : 15;
      if (/to/i.test(m[2])) { hour -= 1; minute = 45; }
    } else if ((m = take("(?:at |by |around )?" + N + "(?:[:.](\\d{2})| (\\d{2}|fifteen|thirty|forty five))? ?(a\\.? ?m\\.?|p\\.? ?m\\.?)")) ||
               (m = take("(?:at |by |around )?(\\d{1,2})[:.](\\d{2})(?: hours| o'?clock)?")) ||
               (m = take("(?:at |by |around )?" + N + "() o'? ?clock")) ||
               (m = take("(?:at|by|around) " + N + "(?: (\\d{2}|fifteen|thirty|forty five))?(?! (?:minutes?|hours?|people|days?))"))) {
      hour = num(m[1]);
      minute = m[2] || m[3] ? num(m[2] || m[3]) : 0;
      half = m[4] ? m[4][0].toLowerCase() + "m" : "";
    }
    if (hour !== null && (hour > 23 || minute > 59)) hour = null;
    const hasTime = hour !== null || !!part;
    if (hour === null && part) hour = PART_OF_DAY[part];
    else if (hour !== null && !half && hour >= 1 && hour <= 12) {
      if (part) half = part === "morning" ? "am" : "pm";
      else half = hour >= 7 && hour <= 11 ? "am" : "pm"; // "at 5" is 5 PM, "at 9" is 9 AM
      const isToday = !day || day.getTime() === shifted(0).getTime();
      if (!part && half === "am" && isToday && new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute) <= now) half = "pm";
    }
    if (half === "pm" && hour < 12) hour += 12;
    if (half === "am" && hour === 12) hour = 0;

    let start;
    if (hour === null) { // no time given: the next full hour today, or 9 in the morning on another day
      start = day && day > now ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
    } else {
      const d = day || shifted(0);
      start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute);
      if (!day && start <= now) start.setDate(start.getDate() + 1); // "at 8 AM" said in the evening means tomorrow
    }
    return { rest: rest.replace(/\s+/g, " ").trim(), start, hasTime, hasDay: !!day };
  }

  const capital = t => t.replace(/^[a-z]/, c => c.toUpperCase());
  const SAID = /^(?:(?:please|can you|could you|hey|ok|okay)\s+)*(?:remind me|(?:set|add|create|make|put)(?: up)?(?: me)?(?: a| an| the)?(?: google| calendar| new)* reminder|(?:google |calendar )?reminder)\b[\s,:]*/i;

  // The "reminder" entry of js/voice-commands.js.
  const entry = {
    type: "reminder",
    does: "Open Google Calendar with a reminder filled in",
    examples: ["Remind me at 5 PM to call the farmer office", "Set a reminder tomorrow at 10 AM for the bank", "Remind me at 6 PM about outcome 2"],
    inBox: true,
    endsWith: ["remind me", "set a reminder", "set reminder", "add a reminder", "add reminder", "create a reminder"],
    read(words, phrase, context) {
      const m = phrase.match(SAID);
      if (!m) return null;
      const t = readTime(phrase.slice(m[0].length), context.now);
      const about = /^[\s,.:]*(?:about|for)\s/i.test(t.rest); // "remind me about outcome 2" may name a box
      const title = t.rest.replace(/^[\s,.:]*(?:(?:to|that|about|for|and|i have to|i need to)\s+)+/i, "").replace(/\s+(?:at|on|by|for|to)$/i, "").replace(/^(?:at|on|by|for|to|this|it|this box)$/i, "").replace(/[\s,.!?]+$/, "").replace(/^[\s,.]+/, "");
      // While typing in a box, "remind me of the deadline" may be meant as text. A time makes it a command.
      if (context.inBox && !t.hasTime && !t.hasDay) return null;
      return { type: "reminder", title: capital(title), about, start: t.start, hasTime: t.hasTime };
    }
  };

  /*
   * A reminder for a planning box: the title without its time, and the time written in the box ("14:00-16:30 - Interview prep").
   * boardDay is the day of a daily plan page, or null. A time that has passed becomes the next full hour.
   */
  function fromBox(label, boardDay, now) {
    const line = String(label || "").replace(/\((?:write|type|set|add|enter)\b[^()]*\)/gi, "").replace(/\s+/g, " ").trim();
    const m = line.match(/^(\d{1,2}):(\d{2})(?:\s*(?:-|\u2013|to)\s*\d{1,2}:\d{2})?\s*[-\u00b7:\u2013]*\s*/);
    const day = boardDay || now;
    let start = m ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(m[1]), Number(m[2])) : null;
    const known = !!start && start > now;
    if (!known) start = boardDay && boardDay > now ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
    return { title: m ? line.slice(m[0].length) : line, start, hasTime: known };
  }

  // The Google Calendar page with the event filled in. Times are the user's own clock time, so the time zone is sent along.
  function calendarLink(title, start, minutes) {
    const stamp = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "T" + pad(d.getHours()) + pad(d.getMinutes()) + "00";
    const end = new Date(start.getTime() + (minutes || EVENT_MINUTES) * 60000);
    const query = new URLSearchParams({ action: "TEMPLATE", text: title, dates: stamp(start) + "/" + stamp(end) });
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) query.set("ctz", zone);
    return "https://calendar.google.com/calendar/render?" + query;
  }

  const Reminder = { entry, readTime, fromBox, calendarLink };
  if (typeof module !== "undefined") module.exports = Reminder;
  else { window.Reminder = Reminder; window.VoiceCommands.add(entry); }
})();
