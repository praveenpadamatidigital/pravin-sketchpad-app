/*
 * ai-providers.js
 * One job: know how to talk to each AI service. The rest of the app does not know which one is used.
 *
 * HOW TO ADD A SERVICE (ChatGPT, Claude, Grok ...): add one entry to PROVIDERS.
 *   name            shown to the user
 *   models          [id, label] the user can switch between; the first one is used when none is chosen
 *   keyPage         where the user makes a key
 *   about           one line for the settings window: price and what happens to the words
 *   request(key, guide, message, model, messages, extra)
 *                   returns { url, headers, body }; the answer must arrive in pieces ("streaming", as SSE)
 *   piece(json)     returns { text, tokens, finish } of one piece: the new text, all tokens used, and finish_reason
 *
 * The key is typed in by the user and kept only in their browser (js/ai-settings.js). Never write a key in a file.
 */
(function () {
  "use strict";

  const openaiMessages = (guide, message, messages) =>
    Array.isArray(messages) && messages.length
      ? messages
      : [{ role: "system", content: guide }, { role: "user", content: message }];

  const PROVIDERS = {
    groq: {
      name: "Groq", models: [["openai/gpt-oss-120b", "GPT-OSS 120B"], ["qwen/qwen3.8-27b", "Qwen 3.8"], ["openai/gpt-oss-20b", "GPT-OSS 20B, fastest"]], keyPage: "https://console.groq.com/keys",
      about: "Free, with a daily limit. By default Groq does not keep your words.",
      request: (key, guide, message, model, messages, extra) => {
        const opts = extra ? { ...extra } : {};
        if (opts.max_tokens && !opts.max_completion_tokens) {
          opts.max_completion_tokens = opts.max_tokens;
          delete opts.max_tokens;
        }
        return {
          url: "https://api.groq.com/openai/v1/chat/completions",
          headers: { Authorization: "Bearer " + key },
          body: {
            model, ...(model.startsWith("openai/") ? { reasoning_effort: "low", include_reasoning: false } : { reasoning_format: "hidden" }), max_completion_tokens: 3000,
            ...opts,
            stream: true, stream_options: { include_usage: true },
            messages: openaiMessages(guide, message, messages) // the guide first: it never changes, so it can be cached
          }
        };
      },
      piece: json => ({
        text: json.choices && json.choices[0] && json.choices[0].delta ? json.choices[0].delta.content || "" : "",
        tokens: (json.usage || (json.x_groq || {}).usage || {}).total_tokens || 0,
        finish: (json.choices && json.choices[0] && json.choices[0].finish_reason) || ""
      })
    },
    gemini: {
      name: "Gemini", models: [["gemini-3.5-flash-lite", "Flash-Lite"]], keyPage: "https://aistudio.google.com/apikey",
      about: "Free, with a daily limit, but Google may use your words to improve its products and people may read them. Not with a paid key.",
      request: (key, guide, message, model, messages, extra) => {
        let sys = guide || "";
        let contents = [{ role: "user", parts: [{ text: message }] }];
        if (Array.isArray(messages) && messages.length) {
          const sysParts = messages.filter(m => m.role === "system").map(m => m.content).filter(Boolean);
          if (sysParts.length) sys = sysParts.join("\n\n");
          contents = messages.filter(m => m.role !== "system").map(m => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: String(m.content || "") }]
          }));
        }
        const gen = { maxOutputTokens: 3000, thinkingConfig: { thinkingLevel: "MINIMAL" } };
        if (extra && extra.max_tokens) gen.maxOutputTokens = extra.max_tokens;
        if (extra && typeof extra.temperature === "number") gen.temperature = extra.temperature;
        return {
          url: "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":streamGenerateContent?alt=sse",
          headers: { "x-goog-api-key": key },
          body: {
            ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}),
            contents,
            generationConfig: gen
          }
        };
      },
      piece: json => ({
        text: ((((json.candidates || [])[0] || {}).content || {}).parts || []).filter(p => !p.thought).map(p => p.text || "").join(""),
        tokens: (json.usageMetadata || {}).totalTokenCount || 0,
        finish: (json.candidates && json.candidates[0] && json.candidates[0].finishReason) || ""
      })
    },
    openrouter: {
      name: "OpenRouter", models: [["openrouter/free", "any free model"]], keyPage: "https://openrouter.ai/settings/keys",
      about: "Free models with a small daily limit. Some of the companies behind them may keep or learn from your words.",
      request: (key, guide, message, model, messages, extra) => ({
        url: "https://openrouter.ai/api/v1/chat/completions",
        headers: { Authorization: "Bearer " + key },
        body: { model, max_tokens: 3000, ...(extra || {}), stream: true, messages: openaiMessages(guide, message, messages) }
      }),
      piece: json => ({
        text: json.choices && json.choices[0] && json.choices[0].delta ? json.choices[0].delta.content || "" : "",
        tokens: (json.usage || {}).total_tokens || 0,
        finish: (json.choices && json.choices[0] && json.choices[0].finish_reason) || ""
      })
    }
  };

  const PROBLEMS = {
    400: "The AI service refused the request. The key may be wrong.", 401: "The AI key is wrong. Tap Key and paste it again.",
    403: "This AI key is not allowed to do that. Tap Key to paste another.", 404: "The AI model was not found. It may have been retired.",
    413: "That is too much text for the free limit. Use a shorter piece.",
    429: "The free AI limit is reached for now."
  };

  /*
   * Sends one message (or a multi-turn messages array) and calls onText(text) for each piece of the answer;
   * the next piece waits until onText is done.
   * Returns the tokens used, or throws an Error whose message can be shown to the user.
   * timeout: the longest silence, in milliseconds.
   */
  async function ask({ provider, model, key, guide, message, messages, extra, onText, onModel, onFinish, timeout }) {
    const service = PROVIDERS[provider], { url, headers, body } = service.request(key, guide, message, model || service.models[0][0], messages, extra);
    const stop = new AbortController();
    let timer = null, tokens = 0;
    const waitAgain = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), timeout || 12000); };
    const lost = err => new Error(err && err.name === "AbortError" ? "The AI took too long." : "I could not reach " + service.name + ". Check the internet connection.");
    waitAgain();
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: stop.signal }).catch(err => { throw lost(err); });
      if (!response.ok) {
        const err = new Error(PROBLEMS[response.status] || service.name + " has a problem at the moment (" + response.status + ").");
        err.status = response.status;
        err.retryAfter = Number(response.headers && response.headers.get && response.headers.get("retry-after")) || 0;
        throw err;
      }
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let waiting = "";
      for (;;) {
        const { done, value } = await reader.read().catch(err => { throw lost(err); });
        waitAgain();
        waiting += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true });
        const lines = waiting.split("\n");
        waiting = lines.pop(); // the last line may be only half here
        for (const line of lines) {
          if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
          let json;
          try { json = JSON.parse(line.slice(5)); } catch (_) { continue; }
          if (json.error) throw new Error(service.name + " stopped in the middle of the answer.");
          if (json.model && onModel) onModel(json.model); // the model that really answers
          const piece = service.piece(json);
          if (piece.tokens) tokens = piece.tokens;
          if (piece.finish && onFinish) onFinish(piece.finish);
          if (piece.text) { clearTimeout(timer); await onText(piece.text); waitAgain(); }
        }
        if (done) return tokens;
      }
    } finally { clearTimeout(timer); stop.abort(); } // also ends an answer nobody wants any more
  }

  const AiProviders = { PROVIDERS, ask };
  if (typeof module !== "undefined") module.exports = AiProviders;
  else window.AiProviders = AiProviders;
})();
