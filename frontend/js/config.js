// ============================================================================
// CONFIGURATION - Your branding and links
// API keys are NOT here; they live only on the backend (.env).
// ============================================================================
window.DolphinConfig = {
  // Branding
  appName: 'Dolphin AI',
  tagline: 'AI-Powered Coding Platform',
  brandColor: '#00d4aa',

  // Community links (your exact links - functional)
  youtubeLink: 'https://youtube.com/@sksefa.official?si=mCEafi-Ws4A-qFhi',
  whatsappLink: 'https://chat.whatsapp.com/CIXDNgeHjgk9hAVH8PWWgm?s=cl&p=a&iam=2',

  // API base URL - auto-detects localhost vs production
  apiBaseUrl: window.location.hostname === 'localhost'
    ? 'http://localhost:3000'
    : window.location.origin,

  // Limits
  maxFileSizeMB: 10,
  maxFiles: 20,
  allowedExtensions: ['.py', '.js', '.jsx', '.ts', '.tsx', '.html', '.htm', '.css',
    '.txt', '.json', '.md', '.xml', '.zip', '.c', '.cpp', '.h', '.hpp', '.java',
    '.rb', '.go', '.rs', '.sql', '.csv', '.log'],

  // UI
  welcomeMessage: 'Join our community to continue',
  welcomeFooterText: 'By continuing, you agree to our Terms of Service'
};

window.DolphinConfig.getYoutubeLink = function() {
  return this.youtubeLink.includes('your-channel') ? '#' : this.youtubeLink;
};
window.DolphinConfig.getWhatsappLink = function() {
  return this.whatsappLink.includes('your-channel') ? '#' : this.whatsappLink;
};

// Helper to get configured link
window.DolphinConfig.getYoutubeLink = function() {
  return this.youtubeLink.includes('your-channel') ? '#' : this.youtubeLink;
};
window.DolphinConfig.getWhatsappLink = function() {
  return this.whatsappLink.includes('your-channel') ? '#' : this.whatsappLink;
};
