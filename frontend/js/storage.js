// ============================================================================
// LOCAL STORAGE - Chat history and UI settings only.
// API keys are NEVER stored here; they live only on the backend (.env).
// ============================================================================
window.DolphinStorage = (function() {
  const PREFIX = 'dolphin_ai_';
  const CHATS_KEY = PREFIX + 'chats';
  const ACTIVE_CHAT_KEY = PREFIX + 'activeChat';
  const SETTINGS_KEY = PREFIX + 'settings';
  const WELCOME_SEEN_KEY = PREFIX + 'welcomeSeen';

  const defaultSettings = {
    theme: 'light',
    fontSize: 'medium',
    model: '',
    temperature: 0.7,
    autoScroll: true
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
