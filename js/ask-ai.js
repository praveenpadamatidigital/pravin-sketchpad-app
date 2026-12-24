/*
 * ask-ai.js
 * One job: "Ask AI" about a box. Builds what is sent, keeps the chosen model, the keys and one chat log per page.
 * The services themselves are in js/ai-providers.js. No screen work here (js/tour.js shows it): Node can test it.
 *
 * Keys and chat logs stay in this browser (localStorage). They are never written to a board, a file or GitHub.
 * A key is sent only to its own service. The key names are the same as in the AI voice prototype.
 */
(function () {
  "use strict";

  const KEY = "sketchpad_ai_key_v1_", MODEL = "sketchpad_ai_model_v1", LOG = "sketchpad_ai_log_v1_";
  const NOTE_LIMIT = 4000; // free services limit the size of a question
  const GUIDE = "You help the user prepare for interviews from their own notes. Answer from the NOTES first. " +
    "When you add knowledge that is not in the notes, start that part with the words: Beyond your notes. " +
    "The answer is read aloud: short plain sentences, under 120 words, no markdown, no lists, no code blocks.";

  const providers = () => (typeof window !== "undefined" ? window.AiProviders : require("./ai-providers.js")).PROVIDERS;
  const load = name => { try { return localStorage.getItem(name) || ""; } catch (_) { return ""; } };
  const save = (name, value) => { try { if (value) localStorage.setItem(name, value); else localStorage.removeItem(name); } catch (_) {} };

  // Every model of every service: [{ id: "groq|openai/gpt-oss-120b", provider, model, label }]
  const models = () => Object.entries(providers()).flatMap(([provider, p]) =>
    p.models.map(([model, label]) => ({ id: provider + "|" + model, provider, model, label: p.name + ": " + label })));
  const chosen = () => models().find(m => m.id === load(MODEL)) || models()[0];
  const choose = id => save(MODEL, id);
  const hasKey = provider => !!load(KEY + provider);
  const setKey = (provider, key) => save(KEY + provider, key.trim());

  function log(pageId) { try { return JSON.parse(load(LOG + pageId)) || []; } catch (_) { return []; } }
  const remember = (pageId, entry) => save(LOG + pageId, JSON.stringify(log(pageId).concat(entry).slice(-30)));
  const clearLog = pageId => save(LOG + pageId, "");

  // box: { name, say } the box on screen; earlier: the last questions and answers, so that "and why?" is understood
  function message({ page, box, boxes, question, earlier, attached, guide, folderNotes, pageFile, pageNote }) {
    const before = (earlier || []).slice(-2).map(e => "Q: " + e.q + "\nA: " + e.a.slice(0, 600)).join("\n");
    return (guide ? "GUIDE (how this whiteboard works; background, not a task):\n" + guide.slice(0, 4000) + "\n\n" : "") +
      (folderNotes ? "FOLDER NOTES (CONTEXT.md of this page's folder; background):\n" + folderNotes.slice(0, 2000) + "\n\n" : "") + "PAGE: " + page +
      (pageFile ? "\nTHIS WHITEBOARD PAGE IS STORED AS: " + pageFile + " (drawing) and " + pageFile.replace(/\.json$/i, ".md") + " (note), in the data folder \"" + pageFile.split("/")[0] + "\". Questions about where the page is mean these files, not the code it describes." : "") + "\nBOXES ON THE PAGE: " + boxes.filter(Boolean).join(", ").slice(0, 800) +
      "\nNOTES" + (box.name ? " OF THE BOX \"" + box.name + "\"" : "") + ":\n" + box.say.slice(0, pageNote ? 1500 : NOTE_LIMIT) + // with the whole note, less of the box is needed
      (pageNote ? "\nPAGE NOTE (the .md file of this page):\n" + pageNote.slice(0, 5000) : "") + "" +
      (attached ? "\nATTACHED (parts of the user's own files; use them like the notes):\n" + attached : "") +
      (before ? "\nEARLIER:\n" + before : "") + "\nQUESTION: " + question;
  }

  // Calls onText with the answer so far. Returns the whole answer, or throws an Error that can be shown to the user.
  async function ask(request, onText) {
    const m = chosen();
    let answer = "";
    AskAi.answeredBy = "";
    await window.AiProviders.ask({ provider: m.provider, model: m.model, key: load(KEY + m.provider), guide: GUIDE,
      message: message(request), timeout: 30000, onModel: name => { AskAi.answeredBy = name; }, onText: piece => { answer += piece; onText(answer); } });
    // some open models show their thinking first
    answer = answer.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    if (!answer) throw new Error("The AI gave no answer. Try another model.");
    return answer;
  }

  const AskAi = { models, chosen, choose, hasKey, setKey, log, remember, clearLog, message, ask };
  if (typeof module !== "undefined") module.exports = AskAi;
  else window.AskAi = AskAi;
})();
