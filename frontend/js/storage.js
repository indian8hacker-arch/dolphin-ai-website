// ============================================================================
// LOCAL STORAGE - Chat history, settings, and provider keys
// ============================================================================
window.DolphinStorage = (function() {
  const PREFIX = 'dolphin_ai_';
  const CHATS_KEY = PREFIX + 'chats';
  const ACTIVE_CHAT_KEY = PREFIX + 'activeChat';
  const SETTINGS_KEY = PREFIX + 'settings';
  const WELCOME_SEEN_KEY = PREFIX + 'welcomeSeen';
  const PROVIDERS_KEY = PREFIX + 'providers'; // user-entered API keys (client-side only)

  const defaultSettings = {
    theme: 'light',
    fontSize: 'medium',
    model: 'llama-3.1-8b-instant',
    temperature: 0.7,
    autoScroll: true,
    provider: 'groq'
  };

  function get(key, def) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return def;
      return JSON.parse(raw);
    } catch (e) {
      return def;
    }
  }

  function set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.warn('Storage write failed:', e);
    }
  }

  return {
    // Chats
    getChats: function() { return get(CHATS_KEY, []); },
    saveChats: function(chats) { set(CHATS_KEY, chats); },
    addChat: function(chat) {
      const chats = this.getChats();
      chats.unshift(chat);
      this.saveChats(chats);
      return chats;
    },
    updateChat: function(chatId, updates) {
      const chats = this.getChats();
      const idx = chats.findIndex(c => c.id === chatId);
      if (idx >= 0) {
        chats[idx] = { ...chats[idx], ...updates, updatedAt: Date.now() };
        this.saveChats(chats);
      }
      return chats;
    },
    deleteChat: function(chatId) {
      let chats = this.getChats();
      chats = chats.filter(c => c.id !== chatId);
      this.saveChats(chats);
      return chats;
    },
    getActiveChat: function() { return get(ACTIVE_CHAT_KEY, null); },
    setActiveChat: function(chatId) { set(ACTIVE_CHAT_KEY, chatId); },

    // Settings
    getSettings: function() { return get(SETTINGS_KEY, defaultSettings); },
    saveSettings: function(settings) {
      set(SETTINGS_KEY, { ...defaultSettings, ...settings });
    },

    // Welcome gate
    isWelcomeSeen: function() { return get(WELCOME_SEEN_KEY, false); },
    markWelcomeSeen: function() { set(WELCOME_SEEN_KEY, true); },

    // Providers (client-side stored keys - NOT secure, only for local convenience;
    // real keys should be set in backend .env for production)
    getProviders: function() { return get(PROVIDERS_KEY, []); },
    saveProviders: function(providers) { set(PROVIDERS_KEY, providers); },
    addOrUpdateProvider: function(provider) {
      const providers = this.getProviders();
      const idx = providers.findIndex(p => p.type === provider.type);
      if (idx >= 0) {
        providers[idx] = { ...providers[idx], ...provider };
      } else {
        providers.push(provider);
      }
      this.saveProviders(providers);
      return providers;
    },
    removeProvider: function(type) {
      let providers = this.getProviders().filter(p => p.type !== type);
      this.saveProviders(providers);
      return providers;
    },

    // Create new chat object
    newChat: function(title) {
      return {
        id: 'chat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9),
        title: title || 'New Chat',
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
    }
  };
})();
