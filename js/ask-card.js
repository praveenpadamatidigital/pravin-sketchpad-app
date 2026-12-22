/*
 * ask-card.js
 * One job: ask the user something in a small window in the style of the app. It replaces the browser's own prompt(),
 * confirm() and alert(), which look foreign, stop the whole page and cannot be answered by voice.
 *
 *   await AskCard.text({ title, label, value, ok, busy, run })   the text, or null after Cancel
 *   await AskCard.confirm({ title, text, ok })                   true or false
 *   await AskCard.tell(text)                                     a message with one OK button
 *
 * run(text) is optional: work to do before the window closes. Meanwhile the window shows `busy`, for example "Creating page...".
 * When run() fails, the window stays open with the reason and the text is kept.
 * The text field has the id "askInput"; the app gives it the same microphone as other text boxes (js/voice-typing.js).
 */
(function () {
  "use strict";

  const back = document.createElement("div");
  back.id = "askCard";
  back.hidden = true;
  back.innerHTML =
    '<form role="dialog" aria-modal="true" aria-labelledby="askTitle"><b id="askTitle"></b><p id="askText"></p>' +
    '<label id="askLabel"><span></span><input type="text" id="askInput" maxlength="60" autocomplete="off"></label><p id="askStatus" role="status"></p>' +
    '<div class="row"><button type="button" class="btn" id="askCancel">Cancel</button><button type="submit" class="btn primary" id="askOk"></button></div></form>';
  const style = document.createElement("style");
  style.textContent =
    "#askCard{position:fixed;inset:0;z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:12vh 12px 12px;background:rgba(0,0,0,.55)}" +
    "#askCard[hidden],#askCard [hidden]{display:none!important}" +
    "#askCard form{width:min(420px,100%);box-sizing:border-box;display:grid;gap:12px;padding:16px;border-radius:14px;border:1px solid var(--accent);" +
    "background:var(--bg-card);color:var(--text-primary);box-shadow:0 10px 40px rgba(0,0,0,.5);font:500 14px/1.4 system-ui,sans-serif}" +
    "#askCard b{font-size:16px}#askCard p{margin:0;color:var(--text-secondary)}#askCard label{display:grid;gap:4px;font-size:12px;color:var(--text-secondary)}" +
    "#askCard input{width:100%;box-sizing:border-box;min-height:44px;padding:8px 56px 8px 10px;border-radius:8px;border:1px solid var(--border-strong);" +
    "background:var(--bg-base);color:var(--text-primary);font:500 16px system-ui,sans-serif}" +
    "#askCard .row{display:flex;gap:10px}#askCard .row .btn{flex:1;min-height:44px}#askCard .btn:disabled{opacity:.55}";
  document.head.appendChild(style);
  document.body.appendChild(back);
  const el = id => back.querySelector("#" + id);
  const input = el("askInput"), ok = el("askOk"), status = el("askStatus");
  let current = null; // { options, resolve, busy }

  function open(options) {
    if (current) close(null); // a new question replaces the old one
    const asksText = "label" in options;
    el("askTitle").textContent = options.title || "";
    el("askTitle").hidden = !options.title;
    el("askText").textContent = options.text || "";
    el("askText").hidden = !options.text;
    el("askLabel").hidden = !asksText;
    el("askLabel").querySelector("span").textContent = options.label || "";
    el("askCancel").hidden = !!options.onlyOk;
    ok.textContent = options.ok || "OK";
    input.value = options.value || "";
    status.textContent = "";
    setBusy(false);
    back.hidden = false;
    if (asksText) { input.focus(); input.select(); } else ok.focus();
    return new Promise(resolve => { current = { options, resolve, busy: false }; });
  }
  function setBusy(busy) {
    if (current) current.busy = busy;
    ok.disabled = input.readOnly = busy;
    el("askCancel").disabled = busy;
  }
  function close(answer) {
    const asked = current;
    current = null;
    back.hidden = true;
    input.blur();
    if (asked) asked.resolve(answer);
  }
  async function submit() {
    if (!current || current.busy) return;
    const { options } = current;
    if (!("label" in options)) { close(true); return; }
    const text = input.value.trim().replace(/[.,]$/, ""); // speech often ends with a full stop
    if (options.run) {
      setBusy(true);
      status.textContent = options.busy || "Working\u2026";
      try { await options.run(text); }
      catch (err) { setBusy(false); status.textContent = (err && err.message) || "That did not work. Please try again."; return; }
    }
    close(text);
  }

  back.querySelector("form").addEventListener("submit", e => { e.preventDefault(); submit(); });
  el("askCancel").addEventListener("click", () => close(null));
  back.addEventListener("keydown", e => { if (e.key === "Escape" && current && !current.busy) close(null); e.stopPropagation(); }); // board shortcuts must not run here

  window.AskCard = {
    text: options => open({ label: "", ...options }),
    confirm: options => open(options).then(answer => answer === true),
    tell: text => open({ text, onlyOk: true }),
    isOpen: () => !!current,
    isAskingText: () => !!current && "label" in current.options && !current.busy
  };
})();
