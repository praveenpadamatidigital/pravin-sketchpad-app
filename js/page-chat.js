/*
 * page-chat.js
 * One job: the chat area inside the "Make page" window: messages, the typing box, Send and "Create page".
 * It only shows things. js/page-maker.js talks to the model and creates the page.
 */
(function () {
  "use strict";
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  // send(text, show) does one turn. It resolves to false when nothing was sent, so the typed text is kept.
  function create({ send }) {
    document.head.appendChild(el("style", { textContent:
      ".pm .log{max-height:36vh;overflow-y:auto;font-size:14px}.pm .log>div{white-space:pre-wrap;margin:6px 0;padding:8px 10px;border-radius:10px;background:var(--bg-base)}" +
      ".pm .log>.you{margin-left:24px;border:1px solid var(--border-strong)}.pm .log a{display:block;padding:8px 0}" +
      ".pm .log .btn{display:block;margin-top:8px;min-height:44px}" }));
    const log = el("div", { className: "log" });
    const progress = el("p", { className: "say" });
    const input = el("textarea", { rows: 2, placeholder: "Type a topic or ask, e.g. draw how LangGraph works" });
    const button = el("button", { type: "button", className: "btn", textContent: "Send" });
    const element = el("div", {}, log, progress, input, el("div", { className: "row" }, button));

    function add(kind, ...kids) {
      const bubble = el("div", { className: kind }, ...kids);
      log.append(bubble);
      log.scrollTop = log.scrollHeight;
    }
    const show = {
      you: text => { input.value = ""; add("you", text); },
      model: text => { if (text) add("model", text); },
      note: text => add("note", text),
      // A complete, checked page that waits for a tap. create() saves it and resolves to the new page.
      draft: (summary, create) => {
        const make = el("button", { type: "button", className: "btn", textContent: "Create page" });
        const after = el("div", {});
        make.addEventListener("click", async () => {
          make.disabled = true;
          after.textContent = "Creating the page…";
          try {
            const page = await create();
            make.remove();
            after.replaceChildren("✅ Page created.", el("a", { href: "?page=" + encodeURIComponent(page.id), textContent: "Open “" + page.name + "”" }));
          } catch (e) { make.disabled = false; after.textContent = e.message + ". Your draft is kept: tap Create page again."; }
          log.scrollTop = after.offsetTop + after.offsetHeight - log.offsetTop - log.clientHeight + 16; // the result must be seen
        });
        add("draft", summary, make, after);
        log.scrollTop = log.scrollHeight;
      },
      progress: text => { progress.textContent = text; }
    };

    async function submit() {
      const typed = input.value.trim();
      if (typed) await send(typed, show);
    }
    button.addEventListener("click", submit);
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!button.disabled) submit(); } });

    return { element, show, lock: on => { button.disabled = on; } };
  }

  window.PageChat = { create };
})();
