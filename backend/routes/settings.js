const express = require('express');
const router = express.Router();

// GET /api/settings/providers - report which providers are configured on the backend.
// API keys are never exposed.
router.get('/providers', (req, res) => {
  const providers = [];

  function status(type, name, keyEnv, modelEnv) {
    const key = process.env[keyEnv];
    const configured = Boolean(key && !key.includes('your-key') && key.length > 10);
    providers.push({
      type: type,
      name: name,
      configured: configured,
      model: process.env[modelEnv] || ''
    });
  }

  status('groq', 'Groq', 'GROQ_API_KEY', 'GROQ_MODEL');
  status('gemini', 'Google Gemini', 'GEMINI_API_KEY', 'GEMINI_MODEL');
  status('openrouter', 'OpenRouter', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL');

  const anyConfigured = providers.some(p => p.configured);

  res.json({
    providers: providers,
    anyConfigured: anyConfigured,
    message: anyConfigured
      ? 'AI providers are configured on the backend.'
      : 'No AI provider configured. Add GROQ_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY to backend .env'
  });
});

module.exports = router;
