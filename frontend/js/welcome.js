// ============================================================================
// WELCOME GATE - Community join screen
// ============================================================================
window.DolphinWelcome = (function() {
  const gate = document.getElementById('welcome-gate');
  const mainApp = document.getElementById('main-app');

  // Elements
  const btnYoutube = document.getElementById('btn-youtube');
  const btnWhatsapp = document.getElementById('btn-whatsapp');
  const btnContinue = document.getElementById('btn-continue');
  const btnYoutubeText = document.getElementById('btn-youtube-text');
  const btnWhatsappText = document.getElementById('btn-whatsapp-text');
  const welcomeTitle = document.getElementById('welcome-title');
  const welcomeSubtitle = document.getElementById('welcome-subtitle');
  const welcomeMessage = document.getElementById('welcome-message');
  const welcomeFooterText = document.getElementById('welcome-footer-text');
  const pageTitle = document.getElementById('page-title');
  const headerTitle = document.getElementById('header-title');
  const linkYoutube = document.getElementById('link-youtube');
  const linkWhatsapp = document.getElementById('link-whatsapp');

  function init() {
    // Apply branding from config
    if (window.DolphinConfig) {
      if (welcomeTitle) welcomeTitle.textContent = window.DolphinConfig.appName;
      if (welcomeSubtitle) welcomeSubtitle.textContent = window.DolphinConfig.tagline;
      if (pageTitle) pageTitle.textContent = window.DolphinConfig.appName + ' - AI Coding Platform';
      if (headerTitle) headerTitle.textContent = window.DolphinConfig.appName;

      const ytLink = window.DolphinConfig.getYoutubeLink();
      const waLink = window.DolphinConfig.getWhatsappLink();

      if (btnYoutubeText) btnYoutubeText.textContent = 'SUBSCRIBE YOUTUBE';
      if (btnWhatsappText) btnWhatsappText.textContent = 'JOIN WHATSAPP';

      if (linkYoutube) {
        linkYoutube.href = ytLink;
        linkYoutube.textContent = 'YouTube Channel';
      }
      if (linkWhatsapp) {
        linkWhatsapp.href = waLink;
        linkWhatsapp.textContent = 'WhatsApp Channel';
      }
    }

    if (welcomeMessage) welcomeMessage.textContent = window.DolphinConfig.welcomeMessage || 'Join our community to continue';
    if (welcomeFooterText) welcomeFooterText.textContent = window.DolphinConfig.welcomeFooterText;

    // Button handlers
    if (btnYoutube) {
      btnYoutube.onclick = function(e) {
        e.stopPropagation();
        const link = window.DolphinConfig.getYoutubeLink();
        if (link && link !== '#' && link !== '') {
          window.open(link, '_blank');
          showToast('Opening YouTube Channel');
        } else {
          showToast('YouTube link not configured yet');
        }
      };
      // Add ripple/press effect for touch
      btnYoutube.style.touchAction = 'manipulation';
    }

    if (btnWhatsapp) {
      btnWhatsapp.onclick = function(e) {
        e.stopPropagation();
        const link = window.DolphinConfig.getWhatsappLink();
        if (link && link !== '#' && link !== '') {
          window.open(link, '_blank');
          showToast('Opening WhatsApp Channel');
        } else {
          showToast('WhatsApp link not configured yet');
        }
      };
      // Add ripple/press effect for touch
      btnWhatsapp.style.touchAction = 'manipulation';
    }

    if (btnContinue) {
      btnContinue.onclick = function() {
        window.DolphinStorage.markWelcomeSeen();
        enterApp();
      };
      // Add ripple/press effect for touch
      btnContinue.style.touchAction = 'manipulation';
    }

    // Check if welcome already seen
    if (window.DolphinStorage.isWelcomeSeen()) {
      enterApp();
    } else {
      showGate();
    }
  }

  function showGate() {
    if (gate) gate.style.display = 'flex';
    if (mainApp) mainApp.style.display = 'none';
    document.body.style.overflow = 'hidden';
  }

  function enterApp() {
    if (gate) gate.style.display = 'none';
    if (mainApp) {
      mainApp.style.display = 'flex';
      mainApp.classList.add('fade-in');
    }
    document.body.style.overflow = '';
    // Initialize app if not already
    if (window.DolphinApp && !window.DolphinApp.initialized) {
      window.DolphinApp.init();
    }
  }

  return {
    init: init,
    enterApp: enterApp,
    showGate: showGate
  };
})();
