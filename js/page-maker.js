/*
 * page-maker.js
 * One job: the "Make page" window. Text goes to the chosen open model (see SERVICES) with the user's own key, and the
 * page and note it writes are saved to the private data repository (POST /api/pages/import).
 * Nothing goes through any other server. The page rules are in js/page-maker-core.js.
 */
(function () {
  "use strict";
  const anchor = document.getElementById("newPageBtn");
  // Online only: the laptop server has no import route and has its own page maker (Make-Page.bat).
  if (!window.__sketchpadCloudMode || !anchor || !window.PageMakerCore || !window.AskAi || !window.FreeModels) return;

  const KEY = "sketchpad_ai_key_v1_", CHOICE = "sketchpad_page_model_v1", MOST = 3;
  // To add a service: one entry here. The key names are shared with Ask AI. The first entry is the default.
  const SERVICES = {
    groq: { name: "Groq", label: "Groq · GPT-OSS 120B (free)", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b",
      extra: { max_tokens: 2800, reasoning_effort: "low", response_format: { type: "json_object" } } },
    openrouter: { name: "OpenRouter", url: "https://openrouter.ai/api/v1/chat/completions", model: "deepseek/deepseek-v4.1-flash-1214:free", // used until another free model is chosen
      extra: { max_tokens: 8000, reasoning: { effort: "low" } } } // room for its thinking before the answer
  };
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const style = el("style", { textContent:
    ".pm{width:min(560px,94vw);max-height:92vh;box-sizing:border-box;padding:14px;border-radius:14px;border:1px solid var(--border-strong);background:var(--bg-elevated);color:var(--text-primary)}" +
    ".pm::backdrop{background:rgba(0,0,0,.6)}.pm h3{margin:0 0 6px}.pm p{margin:6px 0;font-size:13px;opacity:.8}.pm a{color:var(--accent)}" +
    ".pm :is(textarea,input,select){display:block;width:100%;box-sizing:border-box;margin:6px 0;padding:8px;font:inherit;font-size:16px;border-radius:8px;border:1px solid var(--border-strong);background:var(--bg-base);color:var(--text-primary)}" +
    ".pm .row{display:flex;gap:8px;justify-content:flex-end;margin-top:8px}.pm .btn{min-height:44px}.pm .say{white-space:pre-line;font-size:14px;opacity:1}" });
  document.head.appendChild(style);

  const open = el("button", { type: "button", className: "btn", id: "makePageBtn", textContent: "🪄 Make page", title: "Turn a lesson or chapter into a page and a note" });
  anchor.after(open);

  const text = el("textarea", { rows: 8, placeholder: "Paste a lesson or book chapter here" });
  const file = el("input", { type: "file", accept: ".txt,.md,.vtt,.srt,text/plain,text/markdown" });
  const folder = el("select", { title: "Folder for the new page" });
  const key = el("input", { type: "password", autocomplete: "off" });
  const ask = el("input", { type: "text", placeholder: "From GitHub, e.g. elevator chapter 2, or react 43", autocomplete: "off" });
  const found = el("select", { title: "Chapter or lesson saved in your GitHub" });
  const pick = el("select", { title: "Which model writes the page" });
  const about = el("p", {});
  const say = el("p", { className: "say" });
  const go = el("button", { type: "button", className: "btn", textContent: "Make page" });
  const close = el("button", { type: "button", className: "btn", textContent: "Close" });
  const box = el("dialog", { className: "pm" }, el("h3", { textContent: "Make a page" }), ask, found,
    el("p", { textContent: "Or paste text:" }), text,
    el("p", { textContent: "Or choose a text file:" }), file, folder, pick, key, about,
    say, el("div", { className: "row" }, close, go));
  document.body.appendChild(box);

  let from = "pasted text", busy = false, sources = [], asked = "";
  const status = message => { say.textContent = message; };

  // The choice is "groq" or the name of a free OpenRouter model.
  const provider = () => (pick.value === "groq" ? "groq" : "openrouter");
  const service = () => (pick.value === "groq" ? SERVICES.groq : { ...SERVICES.openrouter, model: pick.value });
  function fillModels(list) {
    let want = localStorage.getItem(CHOICE) || "groq";
    if (want === "openrouter") want = SERVICES.openrouter.model;
    const free = list.length ? list : [[SERVICES.openrouter.model, "DeepSeek V4.1 Flash"]];
    pick.replaceChildren(new Option(SERVICES.groq.label, "groq"), ...free.map(([id, name]) => new Option("OpenRouter · " + name + " (free)", id)));
    pick.value = [...pick.options].some(o => o.value === want) ? want : "groq";
    showService();
  }
  function showService() {
    key.hidden = window.AskAi.hasKey(provider());
    key.placeholder = "Your " + service().name + " key (kept only in this browser)";
    about.textContent = "The text is sent to " + service().name + " with your key." +
      (provider() === "openrouter" ? " Free models there may keep or learn from it." : "") + " The page and note are saved to your private GitHub data.";
  }
  fillModels([]);
  pick.addEventListener("change", () => { localStorage.setItem(CHOICE, pick.value); key.value = ""; showService(); });

  open.addEventListener("click", async () => {
    window.FreeModels.load().then(list => { if (!busy) fillModels(list); });
    showService();
    if (!busy) status("");
    box.showModal();
    const list = await fetch("/api/pages").then(r => r.json()).catch(() => ({}));
    const names = [...new Set((list.pages || []).map(p => p.folder).filter(f => f && f !== "Daily Planning" && f !== "General"))];
    const keep = folder.value || (names.includes("Learning") ? "Learning" : names[0]);
    folder.replaceChildren(...names.map(n => new Option("Folder: " + n, n)));
    if (keep) folder.value = keep;
  });
  close.addEventListener("click", () => box.close());

  const label = path => path.replace(/\.(txt|md)$/i, "").replace("/", " · ");
  const listSources = paths => found.replaceChildren(new Option(paths.length ? "Choose a chapter or lesson" : "Nothing saved in GitHub yet", ""), ...paths.map(p => new Option(label(p), p)));
  async function loadSources() {
    if (!sources.length) sources = (await fetch("/api/sources").then(r => r.json()).catch(() => ({}))).files || [];
    listSources(sources);
  }
  open.addEventListener("click", loadSources);

  // Puts the chosen file in the text box, so what will be sent is always visible.
  async function take(path) {
    const got = await fetch("/api/sources?file=" + encodeURIComponent(path)).then(r => r.json()).catch(() => ({}));
    if (!got.ok) return status("I could not read that file from GitHub. Try again.");
    text.value = got.content;
    from = path.split("/").pop();
    found.value = path;
    const course = path.split("/")[0], target = [...folder.options].find(o => o.value.toLowerCase().replace(/ /g, "-") === course);
    const learning = [...folder.options].find(o => o.value === "Learning");
    if (target || learning) folder.value = (target || learning).value;
    status("Ready: " + label(path) + ". Tap Make page.");
  }
  found.addEventListener("change", () => { if (found.value) take(found.value); });

  async function fromPrompt() {
    asked = ask.value.trim();
    if (!asked) return listSources(sources);
    await loadSources();
    const hits = window.PageMakerCore.pickSource(sources, asked);
    if (hits.length === 1) return take(hits[0]);
    text.value = "";
    if (hits.length) listSources(hits);
    status(hits.length ? "More than one match. Choose one from the list." : "No match. Try the name and number, like: react 43");
  }
  ask.addEventListener("change", fromPrompt);

  file.addEventListener("change", async () => {
    const chosen = file.files[0];
    if (!chosen) return;
    let content = (await chosen.text()).replace(/^\uFEFF/, "");
    if (/\.(vtt|srt)$/i.test(chosen.name)) content = content.split(/\r?\n/).filter(l => !/-->|^\d+$|^WEBVTT/.test(l.trim())).join("\n");
    text.value = content;
    from = chosen.name;
  });
  text.addEventListener("input", () => { from = "pasted text"; });

  const wait = seconds => new Promise(r => setTimeout(r, seconds * 1000));

  let answeredBy = "";
  async function model(messages, again) {
    const id = provider(), to = service();
    const res = await fetch(to.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem(KEY + id) },
      body: JSON.stringify({ model: to.model, messages, temperature: 0.2, ...to.extra })
    }).catch(() => { throw new Error("I could not reach " + to.name + ". Check the internet connection."); });
    if (res.status === 429 && !again) {
      const seconds = Number(res.headers.get("retry-after")) || 65;
      if (seconds <= 120) { status("Free limit for this minute. Waiting " + seconds + " seconds…"); await wait(seconds); return model(messages, true); }
    }
    if (res.status === 401) { window.AskAi.setKey(id, ""); key.hidden = false; throw new Error(to.name + " did not accept the key. Paste it again."); }
    const reply = await res.json().catch(() => ({}));
    const content = reply.choices && reply.choices[0] && reply.choices[0].message && reply.choices[0].message.content;
    if (res.ok && content) { answeredBy = reply.model || to.model; return content; }
    if (res.status === 413) throw new Error("That is too much text for the free limit. Use a shorter piece.");
    if (res.status === 429) throw new Error("The free limit is reached for now. Try later, or choose the other model.");
    const why = String((reply.error && reply.error.message) || "").slice(0, 200);
    throw new Error(to.name + " has a problem (" + res.status + ")." + (why ? " It says: " + why : " Try again."));
  }

  // One part of the material to one saved page. The model gets one chance to fix a refused draft.
  async function makePage(rules, part, source) {
    const core = window.PageMakerCore, messages = core.messages(rules, part);
    let draft, problems;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const reply = await model(messages);
      try { draft = core.parse(reply); core.repair(draft); problems = core.check(draft); }
      catch (_) { problems = ["The reply was not valid JSON."]; }
      if (!problems.length) break;
      messages.splice(2, 2, { role: "assistant", content: reply.slice(0, 3000) }, { role: "user", content: "Fix these and reply with the full JSON again:\n- " + problems.join("\n- ") });
    }
    if (problems.length) throw new Error("The model's draft was not good enough, so nothing was saved. Try again.");
    const links = [...new Set(part.match(/https?:\/\/[^\s)\]>"']+/g) || [])];
    const page = core.board(draft, folder.value, new Date().toISOString(), [source]);
    const res = await fetch("/api/pages/import", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder: folder.value, page, md: core.note(draft, links, answeredBy, [source]) }) });
    const saved = await res.json().catch(() => ({}));
    if (!saved.ok) throw new Error("The page was made but not saved: " + (saved.error || res.status));
    return saved;
  }

  go.addEventListener("click", async () => {
    if (key.value.trim()) { window.AskAi.setKey(provider(), key.value); key.value = ""; key.hidden = true; }
    if (ask.value.trim() !== asked) await fromPrompt();
    const material = text.value.trim();
    if (material.length < 200) return status("Choose a chapter, or paste at least a few paragraphs.");
    if (!window.AskAi.hasKey(provider())) { key.hidden = false; return status("Paste your " + service().name + " key first."); }
    if (!folder.value) return status("The folder list has not loaded. Check the GitHub connection.");
    busy = go.disabled = pick.disabled = true;
    const parts = window.PageMakerCore.split(material), made = [], source = from;
    try {
      const rules = (await fetch("/api/guide").then(r => r.json()).catch(() => ({}))).content || "";
      for (let i = 0; i < Math.min(parts.length, MOST); i++) {
        if (i) { status("Waiting a minute before the next page (free limit)…"); await wait(65); }
        status("Making page " + (i + 1) + " of " + Math.min(parts.length, MOST) + "… keep this screen open.");
        made.push(await makePage(rules, parts[i], source));
      }
      status("Saved. Written by " + answeredBy + "." + (parts.length > MOST ? " Only the first " + MOST + " parts were made; paste the rest next." : ""));
    } catch (e) { status(e.message); }
    busy = go.disabled = pick.disabled = false;
    for (const page of made) say.append(el("br", {}), el("a", { href: "?page=" + encodeURIComponent(page.id), textContent: "Open “" + page.name + "”" }));
  });
})();
