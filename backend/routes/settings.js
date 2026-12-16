const express = require('express');
const router = express.Router();

// GET /api/settings/providers - return configured provider status (without exposing keys)
router.get('/providers', (req, res) => {
  const providers = [];

  function status(type, name, keyEnv, modelEnv) {
    const key = process.env[keyEnv];
    const available = Boolean(key && !key.includes('your-key') && key.length > 10);
    providers.push({
      type: type,
      name: name,
      available: available,
      model: process.env[modelEnv] || '',
      configured: Boolean(key)
    });
  }

  status('groq', 'Groq', 'GROQ_API_KEY', 'GROQ_MODEL');
  status('gemini', 'Google Gemini', 'GEMINI_API_KEY', 'GEMINI_MODEL');
  status('openrouter', 'OpenRouter', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL');

  const anyAvailable = providers.some(p => p.available);

  res.json({
    providers: providers,
    anyAvailable: anyAvailable,
    message: anyAvailable
      ? 'AI providers configured'
      : 'No AI provider configured. Add a free API key (Groq, Gemini, or OpenRouter) to enable AI chat.'
  });
});

// POST /api/settings/test-provider - test a provider key without saving
router.post('/test-provider', (req, res) => {
  const { type, apiKey, model } = req.body;

  if (!type || !apiKey) {
    return res.status(400).json({ error: 'type and apiKey are required' });
  }

  const manager = require('./chat'); // not used; build inline manager
  // Build a single-provider manager to test
  const { createProviderManager } = require('../providers');

  const configured = [{
    type: type,
    apiKey: apiKey,
    model: model || 'llama-3.1-8b-instant',
    baseUrl: type === 'groq' ? 'https://api.groq.com/openai/v1' :
             type === 'openrouter' ? 'https://openrouter.ai/api/v1' : null,
    priority: 1
  }];

  const mgr = createProviderManager(configured);
  const available = mgr.getAvailable();

  res.json({
    type: type,
    available: available.length > 0,
    message: available.length > 0 ? 'Provider key is valid' : 'Provider key is invalid or missing'
  });
});

module.exports = router;
