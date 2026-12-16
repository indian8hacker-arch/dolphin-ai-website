'use strict';

/*
 * Multi-provider AI manager with automatic fallback.
 *
 * Supported free providers:
 *   1. Groq         - https://console.groq.com/  (free tier, fast)
 *   2. Google Gemini- https://aistudio.google.com/ (free tier)
 *   3. OpenRouter   - https://openrouter.ai/     (free models)
 *
 * Each provider exposes:
 *   - isAvailable()  -> boolean (is an API key configured?)
 *   - streamChat(messages, options) -> AsyncGenerator<string> (text chunks)
 *   - getName()      -> string
 *
 * The chat route tries providers in configured order. If a provider returns
 * HTTP 429 (rate limit) or 401/403 (invalid key) before streaming starts, it
 * automatically falls back to the next provider.
 */

const fetch = globalThis.fetch;

const DEFAULT_MODELS = {
  groq: 'llama-3.1-8b-instant',
  gemini: 'gemini-1.5-flash',
  openrouter: 'meta-llama/llama-3.1-8b-instruct:free'
};

const SYSTEM_PROMPT = "You are an expert AI coding assistant for Dolphin AI, a web-based AI coding platform. " +
  "You help users write, debug, explain, and improve code; analyze uploaded files; " +
  "generate complete code from instructions; and build websites, Telegram bots, and software projects. " +
  "Always provide complete, working code blocks (not incomplete snippets). " +
  "Use markdown with proper code blocks (```language) for all code. " +
  "When users upload files, read and analyze their contents.";

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function isRateLimitError(status, bodyText) {
  if (status === 429) return true;
  try {
    const j = JSON.parse(bodyText);
    const msg = String(j.error && j.error.message ? j.error.message : j.message || '');
    return /rate.?limit|quota|too many|capacity/i.test(msg);
  } catch (e) {
    return false;
  }
}

function extractJsonSse(bodyText) {
  // Parse SSE "data: {...}" lines, return array of parsed JSON objects
  const results = [];
  const lines = bodyText.split('\n');
  for (const line of lines) {
    if (line.startsWith('data: ')) {
      const payload = line.slice(6);
      if (payload === '[DONE]') continue;
      try { results.push(JSON.parse(payload)); } catch (e) { /* ignore */ }
    }
  }
  return results;
}

/* -------------------------------------------------------------------------- */
/*  Groq (OpenAI-compatible)                                                  */
/* -------------------------------------------------------------------------- */

function createGroqProvider(config) {
  const apiKey = config.apiKey;
  const model = config.model || DEFAULT_MODELS.groq;
  const base = config.baseUrl || 'https://api.groq.com/openai/v1';

  return {
    getName: () => 'Groq',
    isAvailable: () => Boolean(apiKey && !apiKey.includes('your-key') && apiKey.length > 10),

    async *streamChat(messages, options) {
      const systemMsg = messages.find(m => m.role === 'system');
      const chatMsgs = messages.filter(m => m.role !== 'system');

      const payload = {
        model: model,
        messages: [
          { role: 'system', content: systemMsg ? systemMsg.content : SYSTEM_PROMPT },
          ...chatMsgs
        ],
        stream: true,
        temperature: options.temperature || 0.7,
        max_tokens: options.maxTokens || 4096
      };

      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error('Groq HTTP ' + res.status + (isRateLimitError(res.status, text) ? ' [rate-limited]' : ''));
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const payloadStr = line.slice(6).trim();
            if (payloadStr === '[DONE]') continue;
            try {
              const data = JSON.parse(payloadStr);
              const delta = data.choices && data.choices[0] && data.choices[0].delta;
              if (delta && delta.content) yield delta.content;
            } catch (e) { /* ignore malformed lines */ }
          }
        }
      } finally {
        reader.releaseLock();
      }
    }
  };
}

/* -------------------------------------------------------------------------- */
/*  Google Gemini                                                             */
/* -------------------------------------------------------------------------- */

function createGeminiProvider(config) {
  const apiKey = config.apiKey;
  const model = config.model || DEFAULT_MODELS.gemini;
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    model + ':streamGenerateContent?key=' + encodeURIComponent(apiKey);

  // Convert OpenAI-style messages to Gemini format
  function toGemini(messages) {
    const system = messages.find(m => m.role === 'system');
    const contents = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      const geminiRole = m.role === 'assistant' ? 'model' : 'user';
      contents.push({ role: geminiRole, parts: [{ text: m.content }] });
    }
    return { contents, systemInstruction: system ? { parts: [{ text: system.content }] } : undefined };
  }

  return {
    getName: () => 'Google Gemini',
    isAvailable: () => Boolean(apiKey && !apiKey.includes('your-key') && apiKey.length > 10),

    async *streamChat(messages, options) {
      const geminiReq = toGemini(messages);
      const payload = {
        contents: geminiReq.contents,
        generationConfig: {
          temperature: options.temperature || 0.7,
          maxOutputTokens: options.maxTokens || 4096
        }
      };
      if (geminiReq.systemInstruction) {
        payload.systemInstruction = geminiReq.systemInstruction;
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error('Gemini HTTP ' + res.status + (isRateLimitError(res.status, text) ? ' [rate-limited]' : ''));
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const payloadStr = line.slice(6).trim();
            if (payloadStr === '[DONE]') continue;
            try {
              const data = JSON.parse(payloadStr);
              const cands = data.candidates || [];
              for (const c of cands) {
                const parts = (c.content && c.content.parts) || [];
                for (const p of parts) {
                  if (p.text) yield p.text;
                }
              }
            } catch (e) { /* ignore */ }
          }
        }
      } finally {
        reader.releaseLock();
      }
    }
  };
}

/* -------------------------------------------------------------------------- */
/*  OpenRouter (OpenAI-compatible)                                            */
/* -------------------------------------------------------------------------- */

function createOpenRouterProvider(config) {
  const apiKey = config.apiKey;
  const model = config.model || DEFAULT_MODELS.openrouter;
  const base = config.baseUrl || 'https://openrouter.ai/api/v1';

  return {
    getName: () => 'OpenRouter',
    isAvailable: () => Boolean(apiKey && !apiKey.includes('your-key') && apiKey.length > 10),

    async *streamChat(messages, options) {
      const systemMsg = messages.find(m => m.role === 'system');
      const chatMsgs = messages.filter(m => m.role !== 'system');

      const payload = {
        model: model,
        messages: [
          { role: 'system', content: systemMsg ? systemMsg.content : SYSTEM_PROMPT },
          ...chatMsgs
        ],
        stream: true,
        temperature: options.temperature || 0.7,
        max_tokens: options.maxTokens || 4096
      };

      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://dolphin-ai.local',
          'X-Title': 'Dolphin AI Coding Assistant'
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error('OpenRouter HTTP ' + res.status + (isRateLimitError(res.status, text) ? ' [rate-limited]' : ''));
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const payloadStr = line.slice(6).trim();
            if (payloadStr === '[DONE]') continue;
            try {
              const data = JSON.parse(payloadStr);
              const delta = data.choices && data.choices[0] && data.choices[0].delta;
              if (delta && delta.content) yield delta.content;
            } catch (e) { /* ignore */ }
          }
        }
      } finally {
        reader.releaseLock();
      }
    }
  };
}

/* -------------------------------------------------------------------------- */
/*  Provider Manager                                                          */
/* -------------------------------------------------------------------------- */

function createProviderManager(configuredProviders) {
  // configuredProviders: array of { type: 'groq'|'gemini'|'openrouter', apiKey, model, baseUrl, priority }
  const providers = [];

  for (const c of configuredProviders) {
    let p;
    if (c.type === 'groq') p = createGroqProvider(c);
    else if (c.type === 'gemini') p = createGeminiProvider(c);
    else if (c.type === 'openrouter') p = createOpenRouterProvider(c);
    else continue;

    providers.push({
      type: c.type,
      priority: c.priority || 999,
      provider: p
    });
  }

  // Sort by priority (lower = first)
  providers.sort((a, b) => a.priority - b.priority);

  return {
    getProviders: () => providers.map(p => ({
      type: p.type,
      name: p.provider.getName(),
      available: p.provider.isAvailable(),
      priority: p.priority
    })),

    getAvailable: () => providers.filter(p => p.provider.isAvailable()),

    // Try providers in order with automatic fallback on rate-limit / auth errors.
    // Returns { providerType, createStream } where createStream() returns an async generator.
    async streamChat(messages, options) {
      const available = this.getAvailable();
      if (available.length === 0) {
        throw new Error('no_provider');
      }

      let lastError = null;

      for (const entry of available) {
        try {
          const stream = entry.provider.streamChat(messages, options);
          const iterator = stream[Symbol.asyncIterator]();
          const first = await iterator.next();

          if (!first.done && first.value) {
            // Return a closure that replays the first chunk then continues the stream.
            var alreadyYielded = false;
            return {
              providerType: entry.type,
              createStream: function() {
                return (async function* () {
                  if (!alreadyYielded) {
                    alreadyYielded = true;
                    yield first.value;
                  }
                  while (true) {
                    var n = await iterator.next();
                    if (n.done) return;
                    yield n.value;
                  }
                })();
              }
            };
          }
          // First value done (empty) - fall through to next provider
          try { iterator.return(); } catch (e) { /* ignore */ }
        } catch (err) {
          lastError = err;
          var msg = String(err.message || '');
          if (/rate.?limit|429|401|403/.test(msg)) {
            continue; // try next provider
          }
          throw err; // non-recoverable
        }
      }

      throw lastError || new Error('all_providers_failed');
    }
  };
}

module.exports = {
  createProviderManager,
  createGroqProvider,
  createGeminiProvider,
  createOpenRouterProvider,
  SYSTEM_PROMPT,
  DEFAULT_MODELS,
  isRateLimitError
};
