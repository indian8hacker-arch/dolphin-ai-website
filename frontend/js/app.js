// ============================================================================
// MAIN APP - AI Coding Assistant (backend-provided AI with automatic fallback)
// API keys live only on the backend; frontend never handles them.
// ============================================================================
window.DolphinApp = (function() {
  let initialized = false;
  let activeChat = null;
  let attachedFiles = [];
  let isStreaming = false;
  let activeProvider = null; // {type, name, configured}
  let monacoEditor = null;
  let editorFile = null; // {projectId, name, path, content}
  let activeProjectId = null;

  // DOM elements
  const els = {
    sidebar: document.getElementById('sidebar'),
    chatMain: document.getElementById('chat-main'),
    emptyState: document.getElementById('empty-state'),
    chatMessages: document.getElementById('chat-messages'),
    chatList: document.getElementById('chat-list'),
    projectList: document.getElementById('project-list'),
    messageInput: document.getElementById('message-input'),
    btnSend: document.getElementById('btn-send'),
    btnAttach: document.getElementById('btn-attach'),
    fileInput: document.getElementById('file-input'),
    attachedFiles: document.getElementById('attached-files'),
    btnClearFiles: document.getElementById('btn-clear-files'),
    btnNewChat: document.getElementById('btn-new-chat'),
    btnNewChatSidebar: document.getElementById('btn-new-chat-sidebar'),
    btnToggleSidebar: document.getElementById('btn-toggle-sidebar'),
    btnNewProject: document.getElementById('btn-new-project'),
    typingIndicator: document.getElementById('typing-indicator'),
    inputArea: document.getElementById('input-area'),
    editorPanel: document.getElementById('editor-panel'),
    editorTitle: document.getElementById('editor-title'),
    providerBadge: document.getElementById('provider-badge'),
    providerText: document.getElementById('provider-text'),
    providerDot: document.querySelector('.provider-dot')
  };

  function init() {
    if (initialized) return;
    initialized = true;

    // Load provider status from backend
    refreshProviderStatus();

    // Load existing chat or create new
    const saved = window.DolphinStorage.getActiveChat();
    const chats = window.DolphinStorage.getChats();
    if (saved && chats.find(c => c.id === saved)) {
      loadChat(saved);
    } else if (chats.length > 0) {
      loadChat(chats[0].id);
    } else {
      createNewChat();
    }

    renderChatList();
    loadProjects();

    // Event listeners
    els.btnSend.addEventListener('click', sendMessage);
    els.btnAttach.addEventListener('click', () => els.fileInput.click());
    els.fileInput.addEventListener('change', handleFileSelect);
    els.btnClearFiles.addEventListener('click', () => clearAttachedFiles());
    els.btnNewChat.addEventListener('click', createNewChat);
    els.btnNewChatSidebar.addEventListener('click', createNewChat);
    els.btnToggleSidebar.addEventListener('click', toggleSidebar);
    document.getElementById('btn-settings').addEventListener('click', openSettings);
    els.btnNewProject.addEventListener('click', () => {
      window.DolphinApp.showNewProjectForm();
    });

    // Enter to send, Shift+Enter for newline
    els.messageInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    // Auto-resize textarea
    els.messageInput.addEventListener('input', function() {
      this.style.height = 'auto';
      this.style.height = Math.min(this.scrollHeight, 120) + 'px';
    });

    // Close sidebar when clicking outside on mobile
    document.addEventListener('click', function(e) {
      if (window.innerWidth <= 768) {
        if (!els.sidebar.contains(e.target) && !els.btnToggleSidebar.contains(e.target) && !els.headerContains(e.target)) {
          els.sidebar.classList.remove('open');
        }
      }
    });

    // Initialize Monaco Editor
    initMonaco();
  }

  // Check if click is inside header area
  function headerContains(elem) {
    return document.querySelector('.app-header')?.contains(elem);
  }

  /* =========================================================================
     Settings modal (backend-only keys)
     ========================================================================= */

  function openSettings() {
    document.getElementById('settings-modal').style.display = 'flex';
    refreshProviderStatus();
  }

  function closeSettings() {
    document.getElementById('settings-modal').style.display = 'none';
  }

  /* =========================================================================
     Provider status (backend-only)
     ========================================================================= */

  async function refreshProviderStatus() {
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/settings/providers');
      const data = await res.json();

      // Determine active provider: first configured one
      const avail = data.providers.find(p => p.configured);
      if (avail) {
        activeProvider = { type: avail.type, name: avail.name, configured: true };
        updateProviderBadge(avail.name, true);
      } else {
        activeProvider = null;
        updateProviderBadge('No AI Key', false);
      }

      // If no provider configured, show a discreet notice (not a fake)
      if (!data.anyConfigured) {
        showToast('AI not configured: add a free API key to backend .env', 6000);
      }
    } catch (e) {
      console.error('Provider status error:', e);
      updateProviderBadge('Error', false);
    }
  }

  function updateProviderBadge(name, configured) {
    if (!els.providerText || !els.providerDot) return;
    els.providerText.textContent = name;
    if (els.providerDot) {
      els.providerDot.className = 'provider-dot ' + (configured ? 'online' : 'offline');
    }
  }

  /* =========================================================================
     Chat Management
     ========================================================================= */

  function createNewChat() {
    const chat = window.DolphinStorage.newChat();
    window.DolphinStorage.addChat(chat);
    window.DolphinStorage.setActiveChat(chat.id);
    activeChat = chat;
    activeProjectId = null;
    renderChatList();
    renderMessages();
    scrollToBottom();
  }

  function loadChat(chatId) {
    const chats = window.DolphinStorage.getChats();
    const chat = chats.find(c => c.id === chatId);
    if (!chat) return;
    activeChat = chat;
    activeProjectId = null;
    window.DolphinStorage.setActiveChat(chatId);
    renderChatList();
    renderMessages();
    scrollToBottom();
  }

  function deleteChat(chatId) {
    if (activeChat && activeChat.id === chatId) {
      const chats = window.DolphinStorage.getChats();
      const remaining = chats.filter(c => c.id !== chatId);
      if (remaining.length > 0) loadChat(remaining[0].id);
      else createNewChat();
    }
    window.DolphinStorage.deleteChat(chatId);
    renderChatList();
  }

  function renderChatList() {
    const chats = window.DolphinStorage.getChats().sort((a, b) => b.updatedAt - a.updatedAt);
    els.chatList.innerHTML = '';
    chats.forEach(chat => {
      const li = document.createElement('li');
      li.className = 'chat-item' + (activeChat && activeChat.id === chat.id ? ' active' : '');
      li.innerHTML =
        '<div class="chat-item-title">' + escapeHtml(chat.title || 'New Chat') + '</div>' +
        '<div class="chat-item-meta">' + formatDate(chat.updatedAt) + '</div>' +
        '<button class="btn-delete-chat" title="Delete" onclick="event.stopPropagation(); window.DolphinApp.deleteChat(\'' + chat.id + '\')">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        '<polyline points="3 6 5 6 21 6"></polyline>' +
        '<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>' +
        '</svg></button>';
      li.onclick = () => loadChat(chat.id);
      els.chatList.appendChild(li);
    });
  }

  function renderMessages() {
    if (!activeChat) return;
    if (activeChat.messages.length === 0) {
      els.emptyState.style.display = 'block';
      els.chatMessages.style.display = 'none';
      els.inputArea.style.display = 'none';
    } else {
      els.emptyState.style.display = 'none';
      els.chatMessages.style.display = 'block';
      els.inputArea.style.display = 'block';
      els.chatMessages.innerHTML = '';
      activeChat.messages.forEach(msg => appendMessageElement(msg.role, msg.content, msg.files, msg.timestamp));
      scrollToBottom();
    }
  }

  function appendMessageElement(role, content, files, timestamp) {
    if (els.chatMessages.style.display === 'none') {
      els.emptyState.style.display = 'none';
      els.chatMessages.style.display = 'block';
      els.inputArea.style.display = 'block';
    }

    const div = document.createElement('div');
    div.className = 'message ' + role;
    div.innerHTML =
      '<div class="message-avatar">' + (role === 'user' ? 'You' : 'AI') + '</div>' +
      '<div class="message-content">' + renderMessageContent(content, files) +
      '<div class="message-time">' + formatTime(timestamp || Date.now()) + '</div></div>';
    els.chatMessages.appendChild(div);

    document.querySelectorAll('pre code').forEach(b => hljs.highlightElement(b));
    scrollToBottom();
    return div;
  }

  function renderMessageContent(content, files) {
    let html = '';
    if (files && files.length > 0) {
      html += '<div class="attached-files-display"><strong>📎 Attached files:</strong><ul>';
      files.forEach(f => html += '<li>' + escapeHtml(f.name) + ' (' + formatFileSize(f.size) + ')</li>');
      html += '</ul></div>';
    }

    // Code blocks with copy/download
    const regex = /```(\w+)?\n([\s\S]*?)\n```/g;
    let lastIndex = 0, result = '';
    content.replace(regex, (match, lang, code, offset) => {
      result += escapeHtml(content.slice(lastIndex, offset)).replace(/\n/g, '<br>');
      result +=
        '<div class="code-block-wrapper">' +
        '<div class="code-block-header">' +
        '<span class="code-lang">' + escapeHtml(lang || 'text') + '</span>' +
        '<button class="btn-copy-code" onclick="copyCode(this)">Copy</button>' +
        '<button class="btn-download-code" onclick="downloadCode(this, \'' + escapeHtml(lang || 'txt') + '\')">Download</button>' +
        '</div>' +
        '<pre><code class="language-' + escapeHtml(lang || 'text') + '">' + escapeHtml(code) + '</code></pre>' +
        '</div>';
      lastIndex = offset + match.length;
    });
    result += escapeHtml(content.slice(lastIndex)).replace(/\n/g, '<br>');
    result = result.replace(/https?:\/\/[^\s<]+/g, '<a href="$&" target="_blank" rel="noopener">$&</a>');
    return result;
  }

  /* =========================================================================
     Send Message (fallback handled by backend)
     ========================================================================= */

  async function sendMessage() {
    const text = els.messageInput.value.trim();
    if (!text && attachedFiles.length === 0) return;
    if (isStreaming) return;
    if (!activeProvider) {
      showToast('No AI provider configured on backend. Add a free API key (Groq/Gemini/OpenRouter)');
      return;
    }

    const userMsg = { role: 'user', content: text, files: [...attachedFiles], timestamp: Date.now() };
    activeChat.messages.push(userMsg);
    activeChat.updatedAt = Date.now();
    window.DolphinStorage.updateChat(activeChat.id, { messages: activeChat.messages, updatedAt: activeChat.updatedAt });
    if (!activeChat.title || activeChat.title === 'New Chat') {
      activeChat.title = text.slice(0, 50) + (text.length > 50 ? '...' : '') || 'New Chat';
      window.DolphinStorage.updateChat(activeChat.id, { title: activeChat.title });
    }

    appendMessageElement('user', text, attachedFiles);
    els.messageInput.value = '';
    els.messageInput.style.height = 'auto';
    clearAttachedFiles(true);
    renderChatList();
    scrollToBottom();

    showTyping(true);
    isStreaming = true;

    try {
      const response = await fetch(window.DolphinConfig.apiBaseUrl + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: activeChat.messages.slice(0, -1),
          files: attachedFiles
        })
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'AI service error');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let aiContent = '';
      let aiMsgDiv = null;

      // Track which provider handled the request
      const providerHeader = response.headers.get('x-ai-provider');
      if (providerHeader) {
        const nameMap = { groq: 'Groq', gemini: 'Google Gemini', openrouter: 'OpenRouter' };
        updateProviderBadge(nameMap[providerHeader] || providerHeader, true);
      }

      activeChat.messages.push({ role: 'assistant', content: '', timestamp: Date.now() });
      window.DolphinStorage.updateChat(activeChat.id, { messages: activeChat.messages, updatedAt: Date.now() });

      showTyping(false);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.type === 'text') {
                aiContent += data.content;
                if (!aiMsgDiv) aiMsgDiv = appendMessageElement('assistant', '', [], Date.now());
                const contentDiv = aiMsgDiv.querySelector('.message-content');
                contentDiv.innerHTML = renderMessageContent(aiContent) + '<div class="message-time"></div>';
                contentDiv.querySelectorAll('pre code').forEach(b => hljs.highlightElement(b));
                scrollToBottom();
              } else if (data.type === 'done') {
                const idx = activeChat.messages.findIndex(m => m.role === 'assistant' && !m.content);
                if (idx >= 0) {
                  activeChat.messages[idx].content = aiContent;
                  activeChat.messages[idx].timestamp = Date.now();
                  activeChat.updatedAt = Date.now();
                  window.DolphinStorage.updateChat(activeChat.id, { messages: activeChat.messages, updatedAt: Date.now() });
                }
                renderChatList();
              }
            } catch (e) { /* ignore incomplete lines */ }
          }
        }
      }

      isStreaming = false;
      scrollToBottom();
    } catch (error) {
      console.error('Send error:', error);
      showTyping(false);
      isStreaming = false;
      showToast(error.message || 'Failed to get AI response.');
      const idx = activeChat.messages.findIndex(m => m.role === 'assistant' && !m.content);
      if (idx >= 0) {
        activeChat.messages.splice(idx, 1);
        window.DolphinStorage.updateChat(activeChat.id, { messages: activeChat.messages, updatedAt: Date.now() });
      }
    }
  }

  function showTyping(show) {
    if (els.typingIndicator) {
      els.typingIndicator.style.display = show ? 'flex' : 'none';
      if (show) scrollToBottom();
    }
  }

  /* =========================================================================
     File Upload Handling
     ========================================================================= */

  function handleFileSelect(e) {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    const maxSize = window.DolphinConfig.maxFileSizeMB * 1024 * 1024;
    const errors = [];
    for (const file of files) {
      const ext = '.' + file.name.split('.').pop().toLowerCase();
      if (!window.DolphinConfig.allowedExtensions.includes(ext) && ext !== '.zip') {
        errors.push('Unsupported: ' + file.name);
        continue;
      }
      if (file.size > maxSize) errors.push('Too large: ' + file.name);
    }
    if (errors.length > 0) {
      showToast(errors.join('\n'));
      e.target.value = '';
      return;
    }

    const readPromises = files.map(file => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve({
        name: file.name, size: file.size, type: file.type,
        content: ev.target.result,
        extension: '.' + file.name.split('.').pop().toLowerCase()
      });
      reader.onerror = () => reject(file.name);
      reader.readAsText(file);
    }));

    Promise.all(readPromises).then(results => {
      attachedFiles = [...attachedFiles, ...results];
      renderAttachedFiles();
      showToast(results.length + ' file(s) attached');
    }).catch(name => showToast('Failed to read: ' + name));

    e.target.value = '';
  }

  function renderAttachedFiles() {
    if (!els.attachedFiles) return;
    if (attachedFiles.length === 0) {
      els.attachedFiles.innerHTML = '';
      if (els.btnClearFiles) els.btnClearFiles.style.display = 'none';
      return;
    }
    els.attachedFiles.innerHTML = attachedFiles.map((f, i) =>
      '<div class="attached-file-chip">' +
      '<span>' + escapeHtml(f.name) + '</span>' +
      '<button class="btn-remove-file" onclick="window.DolphinApp.removeAttachedFile(' + i + ')">×</button>' +
      '</div>').join('');
    if (els.btnClearFiles) els.btnClearFiles.style.display = 'block';
  }

  function removeAttachedFile(index) {
    attachedFiles.splice(index, 1);
    renderAttachedFiles();
  }

  function clearAttachedFiles(silent) {
    attachedFiles = [];
    renderAttachedFiles();
    if (els.fileInput) els.fileInput.value = '';
    if (!silent) showToast('Files cleared');
  }

  /* =========================================================================
     Project Workspace
     ========================================================================= */

  async function loadProjects() {
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project');
      const data = await res.json();
      renderProjectList(data.projects || []);
    } catch (e) {
      console.error('Load projects error:', e);
    }
  }

  function renderProjectList(projects) {
    if (!els.projectList) return;
    els.projectList.innerHTML = '';
    projects.forEach(p => {
      const div = document.createElement('div');
      div.className = 'project-item' + (activeProjectId === p.id ? ' active' : '');
      div.innerHTML =
        '<div class="project-item-name">' + escapeHtml(p.name) + '</div>' +
        '<div class="project-item-meta">' + p.fileCount + ' files • ' + formatDate(p.updatedAt) + '</div>';
      div.onclick = () => openProject(p.id);
      els.projectList.appendChild(div);
    });
  }

  async function openProject(projectId) {
    activeProjectId = projectId;
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId));
      const data = await res.json();
      renderFileExplorer(data.files || [], data.id, data.name);
      // refresh sidebar project list
      const listRes = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project');
      const listData = await listRes.json();
      renderProjectList(listData.projects || []);
      showToast('Project opened: ' + data.name);
    } catch (e) {
      showToast('Failed to open project');
    }
  }

  function renderFileExplorer(files, projectId, projectName) {
    if (!els.projectList) return;

    const header = document.createElement('div');
    header.className = 'project-header';
    header.innerHTML =
      '<div class="project-header-info">' +
      '<div class="project-header-name">' + escapeHtml(projectName) + '</div>' +
      '<div class="project-header-id">ID: ' + escapeHtml(projectId) + '</div>' +
      '</div>' +
      '<div class="project-header-actions">' +
      '<button class="btn-icon" onclick="window.DolphinApp.downloadProjectZip(\'' + escapeHtml(projectId) + '\')" title="Download ZIP">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg></button>' +
      '<button class="btn-icon" onclick="window.DolphinApp.loadProjects()" title="Back to list">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg></button>' +
      '</div>';
    els.projectList.appendChild(header);

    const treeContainer = document.createElement('div');
    treeContainer.className = 'file-tree';
    treeContainer.appendChild(buildFileTreeDOM(files || [], projectId));
    els.projectList.appendChild(treeContainer);
  }

  function buildFileTreeDOM(files, projectId) {
    const ul = document.createElement('ul');
    ul.className = 'file-tree-ul';
    files.forEach(f => {
      if (f.type === 'folder') {
        const li = document.createElement('li');
        li.className = 'file-tree-folder';
        li.innerHTML =
          '<div class="file-tree-node" onclick="window.DolphinApp.toggleFolder(this)">' +
          '<span>▾</span> <span class="folder-icon">📁</span> ' + escapeHtml(f.name) + '</div>' +
          '<ul class="file-tree-children">' +
          (f.children ? buildFileTreeDOM(f.children, projectId).innerHTML : '') +
          '</ul></li>';
        ul.appendChild(li);
      } else {
        const li = document.createElement('li');
        li.className = 'file-tree-file';
        li.innerHTML =
          '<div class="file-tree-node file-node" onclick="window.DolphinApp.openEditorFile(\'' + escapeHtml(projectId) + '\', \'' + escapeHtml(f.path) + '\', \'' + escapeHtml(f.name) + '\')">' +
          '<span class="file-icon">📄</span> ' + escapeHtml(f.name) + '</div>';
        ul.appendChild(li);
      }
    });
    return ul;
  }

  function toggleFolder(el) {
    const children = el.parentElement.querySelector('.file-tree-children');
    if (children) children.style.display = children.style.display === 'none' ? 'block' : 'none';
    const arrow = el.querySelector('span:first-child');
    if (arrow) arrow.textContent = children.style.display === 'none' ? '▸' : '▾';
  }

  async function openEditorFile(projectId, filePath, fileName) {
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId) + '/file?file=' + encodeURIComponent(filePath));
      const data = await res.json();
      editorFile = { projectId: projectId, name: fileName, path: filePath, content: data.content || '' };
      els.editorTitle.textContent = fileName;
      els.editorPanel.style.display = 'flex';
      if (monacoEditor) monacoEditor.setValue(data.content || '');

      const ext = '.' + fileName.split('.').pop().toLowerCase();
      const langMap = { '.py': 'python', '.js': 'javascript', '.ts': 'typescript', '.html': 'html', '.css': 'css', '.json': 'json', '.md': 'markdown', '.xml': 'xml' };
      const lang = langMap[ext] || 'text';
      if (monacoEditor) monacoEditor.getModel().setLanguage(lang);

      activeProjectId = projectId;
      const detRes = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId));
      const detData = await detRes.json();
      renderFileExplorer(detData.files || [], projectId, '');
    } catch (e) {
      showToast('Failed to open file');
    }
  }

  /* Monaco Editor */
  async function initMonaco() {
    window.MonacoEnvironment = { baseUrl: 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.46.0/min/vs' };
    setupMonaco();
  }

  function setupMonaco() {
    require.config({ paths: { 'vs': 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.46.0/min/vs' } });
    require(['vs/editor/editor.main'], function() {
      monacoEditor = monaco.editor.create(document.getElementById('monaco-container'), {
        value: '',
        language: 'text',
        theme: 'vs-dark',
        automaticLayout: true,
        fontSize: 14,
        minimap: { enabled: true }
      });
      if (editorFile) monacoEditor.setValue(editorFile.content);
    });
  }

  /* Editor actions */
  window.DolphinApp.saveEditorFile = function() {
    if (!editorFile || !monacoEditor) return;
    const content = monacoEditor.getValue();
    fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(editorFile.projectId) + '/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editorFile.path, content: content })
    }).then(res => res.json()).then(data => {
      if (data.success) {
        showToast('File saved');
        editorFile.content = content;
      }
    }).catch(() => showToast('Failed to save file'));
  };

  window.DolphinApp.sendEditorToAI = function() {
    if (!editorFile || !monacoEditor) return;
    const content = monacoEditor.getValue();
    els.messageInput.value = 'Analyze and improve this code from file ' + editorFile.name + ':\n\n\`\`\`\n' + content + '\n\`\`\`';
    els.messageInput.style.height = 'auto';
    els.messageInput.style.height = Math.min(els.messageInput.scrollHeight, 120) + 'px';
    els.editorPanel.style.display = 'none';
    els.messageInput.focus();
  };

  window.DolphinApp.downloadEditorFile = function() {
    if (!editorFile) return;
    const blob = new Blob([editorFile.content || ''], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = editorFile.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  window.DolphinApp.closeEditor = function() {
    els.editorPanel.style.display = 'none';
  };

  /* =========================================================================
     Project CRUD
     ========================================================================= */

  async function createProjectFromForm() {
    const input = document.getElementById('input-new-project-name');
    if (!input) return;
    const name = input.value.trim();
    if (!name) { showToast('Enter a project name'); return; }
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name, files: {} })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Project created');
        input.value = '';
        window.DolphinApp.hideNewProjectForm();
        loadProjects();
        openProject(data.project.id);
      } else {
        showToast(data.error || 'Failed to create project');
      }
    } catch (e) {
      showToast('Failed to create project');
    }
  }

  async function downloadProjectZip(projectId) {
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId) + '/zip', {
        method: 'POST'
      });
      if (!res.ok) throw new Error('Failed to create ZIP');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = projectId + '.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      showToast('Failed to download project ZIP');
    }
  }

  function showNewProjectForm() {
    document.getElementById('new-project-form').style.display = 'block';
  }

  function hideNewProjectForm() {
    document.getElementById('new-project-form').style.display = 'none';
    document.getElementById('input-new-project-name').value = '';
  }

  async function deleteProject(projectId) {
    if (!confirm('Delete this project?')) return;
    try {
      await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId), { method: 'DELETE' });
      showToast('Project deleted');
      loadProjects();
      if (activeProjectId === projectId) {
        activeProjectId = null;
        els.projectList.innerHTML = '';
      }
    } catch (e) {
      showToast('Failed to delete project');
    }
  }

  /* =========================================================================
     Projects Modal
     ========================================================================= */

  function openProjectsModal() {
    document.getElementById('projects-modal').style.display = 'flex';
    loadProjects();
  }

  function closeProjectsModal() {
    document.getElementById('projects-modal').style.display = 'none';
  }

  /* =========================================================================
     Public API (for inline HTML handlers)
     ========================================================================= */

  window.insertSuggestion = function(text) {
    els.messageInput.value = text;
    els.messageInput.style.height = 'auto';
    els.messageInput.style.height = Math.min(els.messageInput.scrollHeight, 120) + 'px';
    els.messageInput.focus();
  };

  window.copyCode = function(btn) {
    const wrapper = btn.closest('.code-block-wrapper');
    const code = wrapper.querySelector('code').textContent;
    navigator.clipboard.writeText(code).then(() => {
      const orig = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => btn.textContent = orig, 1500);
    });
  };

  window.downloadCode = function(btn, lang) {
    const wrapper = btn.closest('.code-block-wrapper');
    const code = wrapper.querySelector('code').textContent;
    const ext = lang === 'text' ? 'txt' : lang;
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'code.' + ext;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  window.DolphinApp.init = init;
  window.DolphinApp.createNewChat = createNewChat;
  window.DolphinApp.loadChat = loadChat;
  window.DolphinApp.deleteChat = deleteChat;
  window.DolphinApp.sendMessage = sendMessage;
  window.DolphinApp.removeAttachedFile = removeAttachedFile;
  window.DolphinApp.clearAttachedFiles = clearAttachedFiles;
  window.DolphinApp.openSettings = openSettings;
  window.DolphinApp.closeSettings = closeSettings;
  window.DolphinApp.refreshProviderStatus = refreshProviderStatus;
  window.DolphinApp.loadProjects = loadProjects;
  window.DolphinApp.openProject = openProject;
  window.DolphinApp.openEditorFile = openEditorFile;
  window.DolphinApp.createProjectFromForm = createProjectFromForm;
  window.DolphinApp.showNewProjectForm = showNewProjectForm;
  window.DolphinApp.hideNewProjectForm = hideNewProjectForm;
  window.DolphinApp.deleteProject = deleteProject;
  window.DolphinApp.downloadProjectZip = downloadProjectZip;
  window.DolphinApp.openProjectsModal = openProjectsModal;
  window.DolphinApp.closeProjectsModal = closeProjectsModal;
  window.DolphinApp.get initialized() { return initialized; }

  return { init: init };
})();

  function toggleSidebar() {
    els.sidebar.classList.toggle('open');
  }

  /* =========================================================================
     Settings modal (backend-only keys)
     ========================================================================= */

  function openSettings() {
    document.getElementById('settings-modal').style.display = 'flex';
    refreshProviderStatus();
  }

  function closeSettings() {
    document.getElementById('settings-modal').style.display = 'none';
  }

  /* =========================================================================
     Provider status (backend-only)
     ========================================================================= */

  async function refreshProviderStatus() {
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/settings/providers');
      const data = await res.json();

      // Determine active provider: first configured one
      const avail = data.providers.find(p => p.configured);
      if (avail) {
        activeProvider = { type: avail.type, name: avail.name, configured: true };
        updateProviderBadge(avail.name, true);
      } else {
        activeProvider = null;
        updateProviderBadge('No AI Key', false);
      }

      // If no provider configured, show a discreet notice (not a fake)
      if (!data.anyConfigured) {
        showToast('AI not configured: add a free API key to backend .env', 6000);
      }
    } catch (e) {
      console.error('Provider status error:', e);
      updateProviderBadge('Error', false);
    }
  }

  function updateProviderBadge(name, configured) {
    if (!els.providerText || !els.providerDot) return;
    els.providerText.textContent = name;
    if (els.providerDot) {
      els.providerDot.className = 'provider-dot ' + (configured ? 'online' : 'offline');
    }
  }

  /* =========================================================================
     Chat Management
     ========================================================================= */

  function createNewChat() {
    const chat = window.DolphinStorage.newChat();
    window.DolphinStorage.addChat(chat);
    window.DolphinStorage.setActiveChat(chat.id);
    activeChat = chat;
    activeProjectId = null;
    renderChatList();
    renderMessages();
    scrollToBottom();
  }

  function loadChat(chatId) {
    const chats = window.DolphinStorage.getChats();
    const chat = chats.find(c => c.id === chatId);
    if (!chat) return;
    activeChat = chat;
    activeProjectId = null;
    window.DolphinStorage.setActiveChat(chatId);
    renderChatList();
    renderMessages();
    scrollToBottom();
  }

  function deleteChat(chatId) {
    if (activeChat && activeChat.id === chatId) {
      const chats = window.DolphinStorage.getChats();
      const remaining = chats.filter(c => c.id !== chatId);
      if (remaining.length > 0) loadChat(remaining[0].id);
      else createNewChat();
    }
    window.DolphinStorage.deleteChat(chatId);
    renderChatList();
  }

  function renderChatList() {
    const chats = window.DolphinStorage.getChats().sort((a, b) => b.updatedAt - a.updatedAt);
    els.chatList.innerHTML = '';
    chats.forEach(chat => {
      const li = document.createElement('li');
      li.className = 'chat-item' + (activeChat && activeChat.id === chat.id ? ' active' : '');
      li.innerHTML =
        '<div class="chat-item-title">' + escapeHtml(chat.title || 'New Chat') + '</div>' +
        '<div class="chat-item-meta">' + formatDate(chat.updatedAt) + '</div>' +
        '<button class="btn-delete-chat" title="Delete" onclick="event.stopPropagation(); window.DolphinApp.deleteChat(\'' + chat.id + '\')">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        '<polyline points="3 6 5 6 21 6"></polyline>' +
        '<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>' +
        '</svg></button>';
      li.onclick = () => loadChat(chat.id);
      els.chatList.appendChild(li);
    });
  }

  function renderMessages() {
    if (!activeChat) return;
    if (activeChat.messages.length === 0) {
      els.emptyState.style.display = 'block';
      els.chatMessages.style.display = 'none';
      els.inputArea.style.display = 'none';
    } else {
      els.emptyState.style.display = 'none';
      els.chatMessages.style.display = 'block';
      els.inputArea.style.display = 'block';
      els.chatMessages.innerHTML = '';
      activeChat.messages.forEach(msg => appendMessageElement(msg.role, msg.content, msg.files, msg.timestamp));
      scrollToBottom();
    }
  }

  function appendMessageElement(role, content, files, timestamp) {
    if (els.chatMessages.style.display === 'none') {
      els.emptyState.style.display = 'none';
      els.chatMessages.style.display = 'block';
      els.inputArea.style.display = 'block';
    }

    const div = document.createElement('div');
    div.className = 'message ' + role;
    div.innerHTML =
      '<div class="message-avatar">' + (role === 'user' ? 'You' : 'AI') + '</div>' +
      '<div class="message-content">' + renderMessageContent(content, files) +
      '<div class="message-time">' + formatTime(timestamp || Date.now()) + '</div></div>';
    els.chatMessages.appendChild(div);

    document.querySelectorAll('pre code').forEach(b => hljs.highlightElement(b));
    scrollToBottom();
    return div;
  }

  function renderMessageContent(content, files) {
    let html = '';
    if (files && files.length > 0) {
      html += '<div class="attached-files-display"><strong>📎 Attached files:</strong><ul>';
      files.forEach(f => html += '<li>' + escapeHtml(f.name) + ' (' + formatFileSize(f.size) + ')</li>');
      html += '</ul></div>';
    }

    // Code blocks with copy/download
    const regex = /```(\w+)?\n([\s\S]*?)\n```/g;
    let lastIndex = 0, result = '';
    content.replace(regex, (match, lang, code, offset) => {
      result += escapeHtml(content.slice(lastIndex, offset)).replace(/\n/g, '<br>');
      result +=
        '<div class="code-block-wrapper">' +
        '<div class="code-block-header">' +
        '<span class="code-lang">' + escapeHtml(lang || 'text') + '</span>' +
        '<button class="btn-copy-code" onclick="copyCode(this)">Copy</button>' +
        '<button class="btn-download-code" onclick="downloadCode(this, \'' + escapeHtml(lang || 'txt') + '\')">Download</button>' +
        '</div>' +
        '<pre><code class="language-' + escapeHtml(lang || 'text') + '">' + escapeHtml(code) + '</code></pre>' +
        '</div>';
      lastIndex = offset + match.length;
    });
    result += escapeHtml(content.slice(lastIndex)).replace(/\n/g, '<br>');
    result = result.replace(/https?:\/\/[^\s<]+/g, '<a href="$&" target="_blank" rel="noopener">$&</a>');
    return result;
  }

  /* =========================================================================
     Send Message (fallback handled by backend)
     ========================================================================= */

  async function sendMessage() {
    const text = els.messageInput.value.trim();
    if (!text && attachedFiles.length === 0) return;
    if (isStreaming) return;
    if (!activeProvider) {
      showToast('No AI provider configured on backend. Add a free API key (Groq/Gemini/OpenRouter) to .env');
      return;
    }

    const userMsg = { role: 'user', content: text, files: [...attachedFiles], timestamp: Date.now() };
    activeChat.messages.push(userMsg);
    activeChat.updatedAt = Date.now();
    window.DolphinStorage.updateChat(activeChat.id, { messages: activeChat.messages, updatedAt: activeChat.updatedAt });
    if (!activeChat.title || activeChat.title === 'New Chat') {
      activeChat.title = text.slice(0, 50) + (text.length > 50 ? '...' : '') || 'New Chat';
      window.DolphinStorage.updateChat(activeChat.id, { title: activeChat.title });
    }

    appendMessageElement('user', text, attachedFiles);
    els.messageInput.value = '';
    els.messageInput.style.height = 'auto';
    clearAttachedFiles(true);
    renderChatList();
    scrollToBottom();

    showTyping(true);
    isStreaming = true;

    try {
      const response = await fetch(window.DolphinConfig.apiBaseUrl + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: activeChat.messages.slice(0, -1),
          files: attachedFiles
        })
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'AI service error');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let aiContent = '';
      let aiMsgDiv = null;

      // Track which provider handled the request
      const providerHeader = response.headers.get('x-ai-provider');
      if (providerHeader) {
        const nameMap = { groq: 'Groq', gemini: 'Google Gemini', openrouter: 'OpenRouter' };
        updateProviderBadge(nameMap[providerHeader] || providerHeader, true);
      }

      activeChat.messages.push({ role: 'assistant', content: '', timestamp: Date.now() });
      window.DolphinStorage.updateChat(activeChat.id, { messages: activeChat.messages, updatedAt: Date.now() });

      showTyping(false);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.type === 'text') {
                aiContent += data.content;
                if (!aiMsgDiv) aiMsgDiv = appendMessageElement('assistant', '', [], Date.now());
                const contentDiv = aiMsgDiv.querySelector('.message-content');
                contentDiv.innerHTML = renderMessageContent(aiContent) + '<div class="message-time"></div>';
                contentDiv.querySelectorAll('pre code').forEach(b => hljs.highlightElement(b));
                scrollToBottom();
              } else if (data.type === 'done') {
                const idx = activeChat.messages.findIndex(m => m.role === 'assistant' && !m.content);
                if (idx >= 0) {
                  activeChat.messages[idx].content = aiContent;
                  activeChat.messages[idx].timestamp = Date.now();
                  activeChat.updatedAt = Date.now();
                  window.DolphinStorage.updateChat(activeChat.id, { messages: activeChat.messages, updatedAt: activeChat.updatedAt });
                }
                renderChatList();
              }
            } catch (e) { /* ignore incomplete lines */ }
          }
        }
      }

      isStreaming = false;
      scrollToBottom();
    } catch (error) {
      console.error('Send error:', error);
      showTyping(false);
      isStreaming = false;
      showToast(error.message || 'Failed to get AI response.');
      const idx = activeChat.messages.findIndex(m => m.role === 'assistant' && !m.content);
      if (idx >= 0) {
        activeChat.messages.splice(idx, 1);
        window.DolphinStorage.updateChat(activeChat.id, { messages: activeChat.messages, updatedAt: Date.now() });
      }
    }
  }

  function showTyping(show) {
    if (els.typingIndicator) {
      els.typingIndicator.style.display = show ? 'flex' : 'none';
      if (show) scrollToBottom();
    }
  }

  /* =========================================================================
     File Upload Handling
     ========================================================================= */

  function handleFileSelect(e) {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    const maxSize = window.DolphinConfig.maxFileSizeMB * 1024 * 1024;
    const errors = [];
    for (const file of files) {
      const ext = '.' + file.name.split('.').pop().toLowerCase();
      if (!window.DolphinConfig.allowedExtensions.includes(ext) && ext !== '.zip') {
        errors.push('Unsupported: ' + file.name);
        continue;
      }
      if (file.size > maxSize) errors.push('Too large: ' + file.name);
    }
    if (errors.length > 0) {
      showToast(errors.join('\n'));
      e.target.value = '';
      return;
    }

    const readPromises = files.map(file => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve({
        name: file.name, size: file.size, type: file.type,
        content: ev.target.result,
        extension: '.' + file.name.split('.').pop().toLowerCase()
      });
      reader.onerror = () => reject(file.name);
      reader.readAsText(file);
    }));

    Promise.all(readPromises).then(results => {
      attachedFiles = [...attachedFiles, ...results];
      renderAttachedFiles();
      showToast(results.length + ' file(s) attached');
    }).catch(name => showToast('Failed to read: ' + name));

    e.target.value = '';
  }

  function renderAttachedFiles() {
    if (!els.attachedFiles) return;
    if (attachedFiles.length === 0) {
      els.attachedFiles.innerHTML = '';
      if (els.btnClearFiles) els.btnClearFiles.style.display = 'none';
      return;
    }
    els.attachedFiles.innerHTML = attachedFiles.map((f, i) =>
      '<div class="attached-file-chip">' +
      '<span>' + escapeHtml(f.name) + '</span>' +
      '<button class="btn-remove-file" onclick="window.DolphinApp.removeAttachedFile(' + i + ')">×</button>' +
      '</div>').join('');
    if (els.btnClearFiles) els.btnClearFiles.style.display = 'block';
  }

  function removeAttachedFile(index) {
    attachedFiles.splice(index, 1);
    renderAttachedFiles();
  }

  function clearAttachedFiles(silent) {
    attachedFiles = [];
    renderAttachedFiles();
    if (els.fileInput) els.fileInput.value = '';
    if (!silent) showToast('Files cleared');
  }

  /* =========================================================================
     Project Workspace
     ========================================================================= */

  async function loadProjects() {
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project');
      const data = await res.json();
      renderProjectList(data.projects || []);
    } catch (e) {
      console.error('Load projects error:', e);
    }
  }

  function renderProjectList(projects) {
    if (!els.projectList) return;
    els.projectList.innerHTML = '';
    projects.forEach(p => {
      const div = document.createElement('div');
      div.className = 'project-item' + (activeProjectId === p.id ? ' active' : '');
      div.innerHTML =
        '<div class="project-item-name">' + escapeHtml(p.name) + '</div>' +
        '<div class="project-item-meta">' + p.fileCount + ' files • ' + formatDate(p.updatedAt) + '</div>';
      div.onclick = () => openProject(p.id);
      els.projectList.appendChild(div);
    });
  }

  async function openProject(projectId) {
    activeProjectId = projectId;
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId));
      const data = await res.json();
      renderFileExplorer(data.files || [], data.id, data.name);
      // refresh sidebar project list
      const listRes = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project');
      const listData = await listRes.json();
      renderProjectList(listData.projects || []);
      showToast('Project opened: ' + data.name);
    } catch (e) {
      showToast('Failed to open project');
    }
  }

  function renderFileExplorer(files, projectId, projectName) {
    if (!els.projectList) return;
    els.projectList.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'project-header';
    header.innerHTML =
      '<div class="project-header-info">' +
      '<div class="project-header-name">' + escapeHtml(projectName) + '</div>' +
      '<div class="project-header-id">ID: ' + escapeHtml(projectId) + '</div>' +
      '</div>' +
      '<div class="project-header-actions">' +
      '<button class="btn-icon" onclick="window.DolphinApp.downloadProjectZip(\'' + escapeHtml(projectId) + '\')" title="Download ZIP">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg></button>' +
      '<button class="btn-icon" onclick="window.DolphinApp.loadProjects()" title="Back to list">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg></button>' +
      '</div>';
    els.projectList.appendChild(header);

    const treeContainer = document.createElement('div');
    treeContainer.className = 'file-tree';
    treeContainer.appendChild(buildFileTreeDOM(files || [], projectId));
    els.projectList.appendChild(treeContainer);
  }

  function buildFileTreeDOM(files, projectId) {
    const ul = document.createElement('ul');
    ul.className = 'file-tree-ul';
    files.forEach(f => {
      if (f.type === 'folder') {
        const li = document.createElement('li');
        li.className = 'file-tree-folder';
        li.innerHTML =
          '<div class="file-tree-node" onclick="window.DolphinApp.toggleFolder(this)">' +
          '<span>▾</span> <span class="folder-icon">📁</span> ' + escapeHtml(f.name) + '</div>' +
          '<ul class="file-tree-children">' +
          (f.children ? buildFileTreeDOM(f.children, projectId).innerHTML : '') +
          '</ul></li>';
        ul.appendChild(li);
      } else {
        const li = document.createElement('li');
        li.className = 'file-tree-file';
        li.innerHTML =
          '<div class="file-tree-node file-node" onclick="window.DolphinApp.openEditorFile(\'' + escapeHtml(projectId) + '\', \'' + escapeHtml(f.path) + '\', \'' + escapeHtml(f.name) + '\')">' +
          '<span class="file-icon">📄</span> ' + escapeHtml(f.name) + '</div>';
        ul.appendChild(li);
      }
    });
    return ul;
  }

  function toggleFolder(el) {
    const children = el.parentElement.querySelector('.file-tree-children');
    if (children) children.style.display = children.style.display === 'none' ? 'block' : 'none';
    const arrow = el.querySelector('span:first-child');
    if (arrow) arrow.textContent = children.style.display === 'none' ? '▸' : '▾';
  }

  async function openEditorFile(projectId, filePath, fileName) {
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId) + '/file?file=' + encodeURIComponent(filePath));
      const data = await res.json();
      editorFile = { projectId: projectId, name: fileName, path: filePath, content: data.content || '' };
      els.editorTitle.textContent = fileName;
      els.editorPanel.style.display = 'flex';
      if (monacoEditor) monacoEditor.setValue(data.content || '');

      const ext = '.' + fileName.split('.').pop().toLowerCase();
      const langMap = { '.py': 'python', '.js': 'javascript', '.ts': 'typescript', '.html': 'html', '.css': 'css', '.json': 'json', '.md': 'markdown', '.xml': 'xml' };
      const lang = langMap[ext] || 'text';
      if (monacoEditor) monacoEditor.getModel().setLanguage(lang);

      activeProjectId = projectId;
      const detRes = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId));
      const detData = await detRes.json();
      renderFileExplorer(detData.files || [], projectId, '');
    } catch (e) {
      showToast('Failed to open file');
    }
  }

  /* Monaco Editor */
  async function initMonaco() {
    window.MonacoEnvironment = { baseUrl: 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.46.0/min/vs' };
    setupMonaco();
  }

  function setupMonaco() {
    require.config({ paths: { 'vs': 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.46.0/min/vs' } });
    require(['vs/editor/editor.main'], function() {
      monacoEditor = monaco.editor.create(document.getElementById('monaco-container'), {
        value: '',
        language: 'text',
        theme: 'vs-dark',
        automaticLayout: true,
        fontSize: 14,
        minimap: { enabled: true }
      });
      if (editorFile) monacoEditor.setValue(editorFile.content);
    });
  }

  /* Editor actions */
  window.DolphinApp.saveEditorFile = function() {
    if (!editorFile || !monacoEditor) return;
    const content = monacoEditor.getValue();
    fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(editorFile.projectId) + '/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editorFile.path, content: content })
    }).then(res => res.json()).then(data => {
      if (data.success) {
        showToast('File saved');
        editorFile.content = content;
      }
    }).catch(() => showToast('Failed to save file'));
  };

  window.DolphinApp.sendEditorToAI = function() {
    if (!editorFile || !monacoEditor) return;
    const content = monacoEditor.getValue();
    els.messageInput.value = 'Analyze and improve this code from file ' + editorFile.name + ':\n\n\`\`\`\n' + content + '\n\`\`\`';
    els.messageInput.style.height = 'auto';
    els.messageInput.style.height = Math.min(els.messageInput.scrollHeight, 120) + 'px';
    els.editorPanel.style.display = 'none';
    els.messageInput.focus();
  };

  window.DolphinApp.downloadEditorFile = function() {
    if (!editorFile) return;
    const blob = new Blob([editorFile.content || ''], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = editorFile.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  window.DolphinApp.closeEditor = function() {
    els.editorPanel.style.display = 'none';
  };

  /* =========================================================================
     Project CRUD
     ========================================================================= */

  async function createProjectFromForm() {
    const input = document.getElementById('input-new-project-name');
    if (!input) return;
    const name = input.value.trim();
    if (!name) { showToast('Enter a project name'); return; }
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name, files: {} })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Project created');
        input.value = '';
        window.DolphinApp.hideNewProjectForm();
        loadProjects();
        openProject(data.project.id);
      } else {
        showToast(data.error || 'Failed to create project');
      }
    } catch (e) {
      showToast('Failed to create project');
    }
  }

  async function downloadProjectZip(projectId) {
    try {
      const res = await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId) + '/zip', {
        method: 'POST'
      });
      if (!res.ok) throw new Error('Failed to create ZIP');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = projectId + '.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      showToast('Failed to download project ZIP');
    }
  }

  function showNewProjectForm() {
    document.getElementById('new-project-form').style.display = 'block';
  }

  function hideNewProjectForm() {
    document.getElementById('new-project-form').style.display = 'none';
    document.getElementById('input-new-project-name').value = '';
  }

  async function deleteProject(projectId) {
    if (!confirm('Delete this project?')) return;
    try {
      await fetch(window.DolphinConfig.apiBaseUrl + '/api/project/' + encodeURIComponent(projectId), { method: 'DELETE' });
      showToast('Project deleted');
      loadProjects();
      if (activeProjectId === projectId) {
        activeProjectId = null;
        els.projectList.innerHTML = '';
      }
    } catch (e) {
      showToast('Failed to delete project');
    }
  }

  /* =========================================================================
     Projects Modal
     ========================================================================= */

  function openProjectsModal() {
    document.getElementById('projects-modal').style.display = 'flex';
    loadProjects();
  }

  function closeProjectsModal() {
    document.getElementById('projects-modal').style.display = 'none';
  }

  /* =========================================================================
     Public API (for inline HTML handlers)
     ========================================================================= */

  window.insertSuggestion = function(text) {
    els.messageInput.value = text;
    els.messageInput.style.height = 'auto';
    els.messageInput.style.height = Math.min(els.messageInput.scrollHeight, 120) + 'px';
    els.messageInput.focus();
  };

  window.copyCode = function(btn) {
    const wrapper = btn.closest('.code-block-wrapper');
    const code = wrapper.querySelector('code').textContent;
    navigator.clipboard.writeText(code).then(() => {
      const orig = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => btn.textContent = orig, 1500);
    });
  };

  window.downloadCode = function(btn, lang) {
    const wrapper = btn.closest('.code-block-wrapper');
    const code = wrapper.querySelector('code').textContent;
    const ext = lang === 'text' ? 'txt' : lang;
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'code.' + ext;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  window.DolphinApp.init = init;
  window.DolphinApp.createNewChat = createNewChat;
  window.DolphinApp.loadChat = loadChat;
  window.DolphinApp.deleteChat = deleteChat;
  window.DolphinApp.sendMessage = sendMessage;
  window.DolphinApp.removeAttachedFile = removeAttachedFile;
  window.DolphinApp.clearAttachedFiles = clearAttachedFiles;
  window.DolphinApp.openSettings = openSettings;
  window.DolphinApp.closeSettings = closeSettings;
  window.DolphinApp.refreshProviderStatus = refreshProviderStatus;
  window.DolphinApp.loadProjects = loadProjects;
  window.DolphinApp.openProject = openProject;
  window.DolphinApp.openEditorFile = openEditorFile;
  window.DolphinApp.createProjectFromForm = createProjectFromForm;
  window.DolphinApp.showNewProjectForm = showNewProjectForm;
  window.DolphinApp.hideNewProjectForm = hideNewProjectForm;
  window.DolphinApp.deleteProject = deleteProject;
  window.DolphinApp.downloadProjectZip = downloadProjectZip;
  window.DolphinApp.openProjectsModal = openProjectsModal;
  window.DolphinApp.closeProjectsModal = closeProjectsModal;
  window.DolphinApp.get initialized() { return initialized; }

  return { init: init };
})();

// ============================================================================
// UTILITIES
// ============================================================================
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(timestamp) {
  const d = new Date(timestamp);
  const now = new Date();
  const diff = now - d;
  if (diff < 86400000) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (diff < 172800000) return 'Yesterday';
  return d.toLocaleDateString();
}

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function scrollToBottom() {
  const el = document.getElementById('chat-messages');
  if (el) el.scrollTop = el.scrollHeight;
}

function showToast(message, duration) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), duration || 4000);
}

// Initialize welcome gate
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    if (window.DolphinWelcome) window.DolphinWelcome.init();
  });
} else {
  if (window.DolphinWelcome) window.DolphinWelcome.init();
}
