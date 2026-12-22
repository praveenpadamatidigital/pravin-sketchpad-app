/*
 * reminder-card.js
 * One job: the small window that shows a reminder before it goes to Google Calendar. The user can correct the title, day and
 * time, then opens Google Calendar and presses Save there. This file saves nothing and sends nothing by itself.
 *
 * It opens Google Calendar from a tap on a link, because browsers block pages that a voice command opens by itself.
 * Usage: ReminderCard.open({ title, start, hasTime })
 */
(function () {
  "use strict";

  const pad = n => String(n).padStart(2, "0");
  const card = document.createElement("div");
  card.id = "reminderCard";
  card.hidden = true;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Reminder");
  card.innerHTML =
    '<b>\u23F0 Reminder</b><p id="reminderHint" role="status"></p>' +
    '<label>What<input type="text" id="reminderTitle" maxlength="200" autocomplete="off"></label>' +
    '<div class="row"><label>Day<input type="date" id="reminderDay"></label><label>Time<input type="time" id="reminderTime"></label></div>' +
    '<div class="row"><button type="button" class="btn" id="reminderCancel">Cancel</button>' +
    '<a class="btn primary" id="reminderOpen" target="_blank" rel="noopener noreferrer">Open Google Calendar</a></div>' +
    "<small>Press Save in Google Calendar to finish.</small>";
  const style = document.createElement("style");
  style.textContent =
    "#reminderCard{position:fixed;z-index:100001;left:50%;bottom:16px;transform:translateX(-50%);width:min(380px,calc(100vw - 24px));box-sizing:border-box;" +
    "padding:14px;border-radius:14px;border:1px solid var(--accent);background:var(--bg-card);color:var(--text-primary);" +
    "box-shadow:0 10px 40px rgba(0,0,0,.5);font:500 14px/1.4 system-ui,sans-serif;display:grid;gap:10px}" +
    "#reminderCard[hidden]{display:none}#reminderCard p{margin:0;color:var(--text-secondary)}#reminderCard small{color:var(--text-secondary)}" +
    "#reminderCard .row{display:flex;gap:10px}#reminderCard .row>*{flex:1;min-width:0}" +
    "#reminderCard label{display:grid;gap:4px;font-size:12px;color:var(--text-secondary)}" +
    "#reminderCard input{width:100%;box-sizing:border-box;min-height:44px;padding:8px 10px;border-radius:8px;border:1px solid var(--border-strong);" +
    "background:var(--bg-base);color:var(--text-primary);font:500 16px system-ui,sans-serif;color-scheme:light dark}" +
    "#reminderCard .btn{min-height:44px;display:flex;align-items:center;justify-content:center;text-decoration:none;box-sizing:border-box}" +
    "#reminderCard #reminderOpen{flex:2}#reminderCard a[aria-disabled=true]{opacity:.5;pointer-events:none}";
  document.head.appendChild(style);
  document.body.appendChild(card);
  const el = id => card.querySelector("#" + id);
  const title = el("reminderTitle"), day = el("reminderDay"), time = el("reminderTime"), link = el("reminderOpen");

  function refresh() {
    const start = new Date(day.value + "T" + time.value);
    const ready = !!title.value.trim() && !isNaN(start);
    link.setAttribute("aria-disabled", String(!ready));
    if (ready) link.href = window.Reminder.calendarLink(title.value.trim(), start);
    else link.removeAttribute("href");
    el("reminderHint").textContent = !title.value.trim() ? "What should it remind you about?"
      : ready ? start.toLocaleString(undefined, { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + (card.dataset.guess ? ". Please check the time." : "")
      : "Choose a day and a time.";
  }
  function close() { card.hidden = true; }
  function open(reminder) {
    const s = reminder.start;
    title.value = (reminder.title || "").replace(/^[a-z]/, c => c.toUpperCase());
    day.value = s.getFullYear() + "-" + pad(s.getMonth() + 1) + "-" + pad(s.getDate());
    time.value = pad(s.getHours()) + ":" + pad(s.getMinutes());
    card.dataset.guess = reminder.hasTime ? "" : "1"; // no time was said, so the time is only a suggestion
    card.hidden = false;
    refresh();
    if (!title.value) title.focus();
  }

  [title, day, time].forEach(i => i.addEventListener("input", () => { if (i !== title) card.dataset.guess = ""; refresh(); }));
  el("reminderCancel").addEventListener("click", close);
  link.addEventListener("click", () => setTimeout(close, 300));
  card.addEventListener("keydown", e => { if (e.key === "Escape") close(); e.stopPropagation(); }); // board shortcuts must not run here

  window.ReminderCard = { open, close };
})();
