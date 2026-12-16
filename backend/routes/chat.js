const express = require('express');
const router = express.Router();
const { createProviderManager, SYSTEM_PROMPT } = require('../providers');

router.post('/', async (req, res) => {
  try {
    const { message, history = [], files = [], model, providers: bodyProviders = [] } = req.body;

    if (!message && !files.length) {
      return res.status(400).json({ error: 'Message or file is required' });
    }

    // Build provider manager from configured keys.
    // Priority: per-request keys (from frontend settings) override env keys.
    const configured = [];
    const seenTypes = new Set();

    function addProvider(type, apiKey, modelOverride, baseUrl, priority) {
      if (!apiKey || apiKey.includes('your-key') || apiKey.length <= 10) return;
      if (seenTypes.has(type)) return;
      seenTypes.add(type);
      configured.push({
        type: type,
        apiKey: apiKey,
        model: model || modelOverride,
        baseUrl: baseUrl,
        priority: priority
      });
    }

    // Per-request keys from frontend settings take precedence
    if (Array.isArray(bodyProviders)) {
      for (var bp = 0; bp < bodyProviders.length; bp++) {
        var p = bodyProviders[bp];
        if (p.type === 'groq') {
          addProvider('groq', p.apiKey, process.env.GROQ_MODEL || 'llama-3.1-8b-instant', process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1', p.priority || 1);
        } else if (p.type === 'gemini') {
          addProvider('gemini', p.apiKey, process.env.GEMINI_MODEL || 'gemini-1.5-flash', null, p.priority || 2);
        } else if (p.type === 'openrouter') {
          addProvider('openrouter', p.apiKey, process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free', process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1', p.priority || 3);
        }
      }
    }

    // Fallback to environment variables for any type not already provided
    var groqKey = process.env.GROQ_API_KEY;
    var geminiKey = process.env.GEMINI_API_KEY;
    var openrouterKey = process.env.OPENROUTER_API_KEY;

    if (!seenTypes.has('groq')) addProvider('groq', groqKey, 'llama-3.1-8b-instant', 'https://api.groq.com/openai/v1', 10);
    if (!seenTypes.has('gemini')) addProvider('gemini', geminiKey, 'gemini-1.5-flash', null, 20);
    if (!seenTypes.has('openrouter')) addProvider('openrouter', openrouterKey, 'meta-llama/llama-3.1-8b-instruct:free', 'https://openrouter.ai/api/v1', 30);

    if (configured.length === 0) {
      return res.status(503).json({
        error: 'No AI provider configured',
        message: 'Please add at least one free API key (Groq, Gemini, or OpenRouter) in Settings or backend .env',
        providers: ['groq', 'gemini', 'openrouter']
      });
    }

    const manager = createProviderManager(configured);

    // Build conversation context from history
    const messages = history
      .filter(function(h) { return h.role && h.content; })
      .map(function(h) { return { role: h.role, content: h.content }; });

    // Build user message with file context
    let userContent = message || '';
    if (files.length > 0) {
      userContent += '\n\n---\nAttached files:\n';
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        userContent += '\n### ' + f.name + ' (' + f.size + ' bytes)\n\`\`\`\n' + f.content + '\n\`\`\`\n';
      }
    }

    messages.push({ role: 'user', content: userContent });

    const options = {
      temperature: parseFloat(process.env.AI_TEMPERATURE) || 0.7,
      maxTokens: parseInt(process.env.AI_MAX_TOKENS) || 4096
    };

    // Try providers with automatic fallback
    var result;
    try {
      result = await manager.streamChat(messages, options);
    } catch (err) {
      var msg = String(err.message || '');
      if (msg === 'no_provider') {
        return res.status(503).json({
          error: 'No AI provider available',
          message: 'All configured provider keys are invalid or missing',
          providers: manager.getProviders()
        });
      }
      if (msg === 'all_providers_failed' || /rate.?limit|429|401|403/.test(msg)) {
        return res.status(502).json({
          error: 'All AI providers unavailable',
          message: err.message,
          providers: manager.getProviders()
        });
      }
      throw err;
    }

    // Stream the chosen provider's response back to the client
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-AI-Provider', result.providerType);

    var stream = result.createStream();
    var iterator = stream[Symbol.asyncIterator]();
    try {
      while (true) {
        var n = await iterator.next();
        if (n.done) break;
        res.write('data: ' + JSON.stringify({ type: 'text', content: n.value }) + '\n\n');
      }
    } finally {
      try { iterator.return(); } catch (e) { /* ignore */ }
    }

    res.write('data: ' + JSON.stringify({ type: 'done', content: '' }) + '\n\n');
    res.end();

  } catch (error) {
    console.error('Chat error:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: error.message || 'AI service error' });
    }
  }
});

module.exports = router;
