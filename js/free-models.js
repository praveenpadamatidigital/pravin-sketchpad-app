/*
 * free-models.js
 * One job: keep OpenRouter's list of free models up to date, so new ones appear in Ask AI and Make page
 * without a code change. The list is public and needs no key. The last list is kept in the browser.
 */
(function () {
  "use strict";
  const STORE = "sketchpad_free_models_v1", AGE = 6 * 3600 * 1000;
  const ANY = ["openrouter/free", "any free model"];

  // Free models that answer in text. OpenRouter marks a free model with ":free" at the end of its name.
  function pick(data) {
    return (Array.isArray(data) ? data : [])
      .filter(m => m && /:free$/.test(m.id) && ((m.architecture || {}).output_modalities || ["text"]).includes("text"))
      .map(m => [m.id, String(m.name || m.id).replace(/\s*\(free\)\s*$/i, "")])
      .sort((a, b) => a[1].localeCompare(b[1]));
  }

  const saved = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (_) { return {}; } };

  // Ask AI reads its models from AiProviders, so the list is put there.
  function share(list) {
    const providers = typeof window !== "undefined" && window.AiProviders;
    if (providers && list.length) providers.PROVIDERS.openrouter.models = [ANY, ...list];
    return list;
  }

  let loading = null;
  function load() {
    const old = saved();
    if (old.list && old.list.length && Date.now() - old.at < AGE) return Promise.resolve(old.list);
    loading = loading || fetch("https://openrouter.ai/api/v1/models")
      .then(r => r.json())
      .then(json => {
        const list = pick(json.data);
        if (!list.length) return old.list || [];
        try { localStorage.setItem(STORE, JSON.stringify({ at: Date.now(), list })); } catch (_) {}
        return share(list);
      })
      .catch(() => old.list || []) // offline: the last list still works
      .finally(() => { loading = null; });
    return loading;
  }

  const FreeModels = { pick, load };
  if (typeof module !== "undefined") module.exports = FreeModels;
  else {
    window.FreeModels = FreeModels;
    share(saved().list || []); // at once, so a saved choice is found before the new list arrives
  }
})();
