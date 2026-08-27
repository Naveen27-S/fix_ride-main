/* ═══════════════════════════════════════════════════════════
   Fix_Ride - main.js
   Global utilities: theme, auth, toast, chatbot, section nav
   ═══════════════════════════════════════════════════════════ */

// ── Theme Management ────────────────────────────────────────
(function initTheme() {
  const saved = localStorage.getItem('theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  
  window.addEventListener('DOMContentLoaded', () => {
    const iconSpan = document.querySelector('.theme-icon');
    if (iconSpan) iconSpan.textContent = saved === 'light' ? '☀️' : '🌙';
  });
})();

document.getElementById('themeToggle')?.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
  
  const iconSpan = document.querySelector('.theme-icon');
  if (iconSpan) iconSpan.textContent = next === 'light' ? '☀️' : '🌙';
});

// ── Auth State ──────────────────────────────────────────────
function getToken() { return localStorage.getItem('access_token'); }
function getUserRole() { return localStorage.getItem('user_role'); }

function logout() {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user_role');
  localStorage.removeItem('user_name');
  window.location.href = '/auth/login/';
}

// Update navbar based on auth state
(function updateNavbar() {
  const token = getToken();
  const role = getUserRole();
  const name = localStorage.getItem('user_name') || '';
  const authBtns = document.getElementById('navAuthButtons');
  const userMenu = document.getElementById('navUserMenu');
  const navUsername = document.getElementById('navUsername');
  const dashLink = document.getElementById('navDashboardLink');

  if (token) {
    if (authBtns) authBtns.classList.add('hidden');
    if (userMenu) userMenu.classList.remove('hidden');
    if (navUsername) navUsername.textContent = name;
    const urls = { customer: '/customer/dashboard/', mechanic: '/mechanic/dashboard/', admin: '/admin-panel/', tow: '/tow/dashboard/' };
    const targetUrl = urls[role] || '/customer/dashboard/';
    if (dashLink) {
      dashLink.href = targetUrl;
    }
    const logoLink = document.querySelector('.nav-logo');
    if (logoLink) {
      logoLink.href = targetUrl;
    }
    
    // Explicitly hide landing page links if logged in
    document.querySelectorAll('#navLinks li').forEach(li => {
      const link = li.querySelector('a');
      const href = link ? link.getAttribute('href') : '';
      if (link && (href === '/' || href.startsWith('#') || href.startsWith('/#'))) {
        li.style.display = 'none';
      }
    });
  }
})();

// ── API Helper ──────────────────────────────────────────────
async function apiRequest(url, method = 'GET', body = null, auth = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
  }
  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);
  try {
    const r = await fetch(url, opts);
    if (r.status === 401) {
      // Try token refresh
      const refresh = localStorage.getItem('refresh_token');
      if (refresh) {
        const rr = await fetch('/api/auth/token/refresh/', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh })
        });
        if (rr.ok) {
          const d = await rr.json();
          localStorage.setItem('access_token', d.access);
          headers['Authorization'] = 'Bearer ' + d.access;
          const r2 = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
          return r2;
        }
      }
      logout();
      return null;
    }
    return r;
  } catch (err) {
    showToast('Network error. Check your connection.', 'error');
    return null;
  }
}

// ── Toast Notifications ─────────────────────────────────────
function showToast(message, type = 'info', duration = 4000) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(20px)';
    toast.style.transition = 'all 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ── Section Navigation (dashboards) ────────────────────────
function showSection(name) {
  document.querySelectorAll('.section-panel').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.sidebar-item').forEach(el => el.classList.remove('active'));
  const panel = document.getElementById('section-' + name);
  if (panel) panel.classList.add('active');
  const btn = document.getElementById('nav-' + name);
  if (btn) btn.classList.add('active');
  
  // Fix for partial map loading - invalidate at start and after animation completes
  const invalidate = () => {
    if (typeof map !== 'undefined' && map) map.invalidateSize();
    if (typeof statusMap !== 'undefined' && statusMap) statusMap.invalidateSize();
    if (typeof mechMap !== 'undefined' && mechMap) mechMap.invalidateSize();
    if (typeof towMap !== 'undefined' && towMap) towMap.invalidateSize();
  };
  
  setTimeout(invalidate, 100);
  setTimeout(invalidate, 450);
}

// ═══════════════════════════════════════════════════════════
//  Multilingual Voice Chatbot
// ═══════════════════════════════════════════════════════════

// Supported languages: native display names, speech-recognition codes,
// and a localized greeting shown in the initial bubble.
const CHAT_LANGS = { en: 'English', ta: 'தமிழ்', hi: 'हिन्दी', te: 'తెలుగు' };
const DISPLAY_NAMES = { en: 'English', ta: 'Tamil', hi: 'Hindi', te: 'Telugu' };
const STT_LANGS  = { en: 'en-IN', ta: 'ta-IN', hi: 'hi-IN', te: 'te-IN' };
const GREETINGS = {
  en: "👋 Hi! I'm your Fix Ride assistant. Type help to see what I can do!",
  ta: "👋 வணக்கம்! நான் உங்கள் Fix Ride உதவியாளர். என்னால் என்ன செய்ய முடியும் என்பதற்கு help என்று தட்டச்சு செய்யுங்கள்!",
  hi: "👋 नमस्ते! मैं आपका Fix Ride सहायक हूं। मैं क्या कर सकता हूं यह जानने के लिए help टाइप करें!",
  te: "👋 నమస్కారం! నేను మీ Fix Ride అసిస్టెంట్ను. నేను ఏమి చేయగలనో తెలుసుకోవడానికి help టైప్ చేయండి!"
};

// The language of the current conversation. Auto-detected from the user's
// message and kept until the user switches language. No manual selection.
let currentLang  = localStorage.getItem('chat_lang') || 'en';
let sttLang      = STT_LANGS[currentLang] || 'en-IN';   // speech-recognition code
let autoSpeak    = localStorage.getItem('chat_autospeak') !== 'off';
let lastReply    = '';                 // last AI reply (for Replay)
let lastReplyLang = 'en';

let recognition = null;
let currentUtterance = null;
let activeSpeakerBtn = null;

function normLang(code) {
  code = String(code || 'en').toLowerCase().split('-')[0];
  return CHAT_LANGS[code] ? code : 'en';
}

// Client-side script detection (mirrors the backend).
function detectLangFromText(text) {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';   // Tamil
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';   // Telugu
  if (/[\u0900-\u097F]/.test(text)) return 'hi';   // Hindi / Devanagari
  return 'en';
}

// ── Widget open/close ───────────────────────────────────────
window.closeChatbot = function(e) {
  if (e && typeof e.stopPropagation === 'function') {
    e.stopPropagation();
  }
  const win = document.getElementById('chatbotWindow');
  if (win) {
    win.classList.remove('open');
    win.style.setProperty('display', 'none', 'important');
    win.style.setProperty('visibility', 'hidden', 'important');
  }
  // Stop speaking immediately and cancel all queued speech responses
  try {
    window.stopSpeaking();
  } catch (err) {
    console.warn('Speech cancellation error:', err);
  }
  // Also stop mic recording if listening
  try {
    if (typeof window.stopVoiceInput === 'function') {
      window.stopVoiceInput();
    }
  } catch (err) {
    console.warn('Mic stop error:', err);
  }
};

window.openChatbot = function(e) {
  if (e && typeof e.stopPropagation === 'function') {
    e.stopPropagation();
  }
  const win = document.getElementById('chatbotWindow');
  if (win) {
    // Start fresh: cancel any legacy speaking state before opening
    try {
      window.stopSpeaking();
    } catch (err) {}
    win.classList.add('open');
    win.style.setProperty('display', 'flex', 'important');
    win.style.setProperty('visibility', 'visible', 'important');
  }
};

window.toggleChatbot = function(e) {
  if (e && typeof e.stopPropagation === 'function') {
    e.stopPropagation();
  }
  const win = document.getElementById('chatbotWindow');
  if (!win) return;
  const isOpen = win.classList.contains('open') || win.style.display === 'flex';
  if (isOpen) {
    window.closeChatbot(e);
  } else {
    window.openChatbot(e);
  }
};

// Close chatbot when pressing ESC key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const win = document.getElementById('chatbotWindow');
    if (win && (win.classList.contains('open') || win.style.display === 'flex')) {
      window.closeChatbot(e);
    }
  }
});

// Close chatbot when clicking outside the window
document.addEventListener('click', (e) => {
  const win = document.getElementById('chatbotWindow');
  if (win && (win.classList.contains('open') || win.style.display === 'flex')) {
    const isClickInsideWin = win.contains(e.target);
    const isClickToggleBtn = !!e.target.closest('#chatbotToggle');
    const isClickCloseBtn = !!e.target.closest('#chatbotCloseBtn');
    if (!isClickInsideWin && !isClickToggleBtn && !isClickCloseBtn) {
      window.closeChatbot(e);
    }
  }
});

// ── Automatic language state ────────────────────────────────
function setConversationLang(lang) {
  const code = normLang(lang);
  currentLang = code;
  localStorage.setItem('chat_lang', code);
  sttLang = STT_LANGS[code] || 'en-IN';
  if (recognition) recognition.lang = sttLang;
  const label = document.getElementById('chatDetectLabel');
  if (label) label.textContent = DISPLAY_NAMES[code] + ' detected';
}

function updateGreeting() {
  const bubble = document.getElementById('chatbotGreeting');
  if (!bubble) return;
  const textSpan = bubble.querySelector('.bubble-text');
  if (textSpan) textSpan.textContent = GREETINGS[currentLang];
  const speakerBtn = document.getElementById('greetingSpeakerBtn');
  if (speakerBtn) {
    speakerBtn.onclick = () => window.speakText(textSpan.textContent, speakerBtn, currentLang);
  }
}

// ── Send / receive messages ─────────────────────────────────
async function sendChatbotMsg() {
  const input = document.getElementById('chatbotInput');
  const msg = input.value.trim();
  if (!msg) return;
  input.value = '';

  // Handle typed exit commands
  const lowerMsg = msg.toLowerCase();
  if (['close', 'exit', 'quit', 'bye', 'close chat'].includes(lowerMsg)) {
    appendChatbotMsg(msg, 'sent');
    appendChatbotMsg('Goodbye! Closing chatbot window...', 'received', currentLang);
    setTimeout(() => {
      window.closeChatbot();
    }, 1000);
    return;
  }

  // Auto-detect language from what the user typed and switch immediately
  const typedLang = detectLangFromText(msg);
  if (typedLang !== currentLang) {
    setConversationLang(typedLang);
  }

  appendChatbotMsg(msg, 'sent');

  try {
    const r = await fetch('/api/chatbot/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg, auto_detect: true })
    });
    const data = await r.json();
    const rlang = normLang(data.lang);
    setConversationLang(rlang);
    lastReply = data.reply || 'Sorry, try again.';
    lastReplyLang = rlang;
    appendChatbotMsg(lastReply, 'received', rlang);
  } catch {
    lastReply = 'Could not reach assistant. Try again.';
    lastReplyLang = 'en';
    appendChatbotMsg(lastReply, 'received', 'en');
  }
}

function appendChatbotMsg(text, type, lang = 'en') {
  const container = document.getElementById('chatbotMessages');
  if (!container) return;
  const div = document.createElement('div');
  div.className = 'chat-bubble ' + type;

  if (type === 'received') {
    // Wrap text in a span so the speaker button sits inline
    const textSpan = document.createElement('span');
    textSpan.className = 'bubble-text';
    textSpan.textContent = text;
    div.appendChild(textSpan);

    // Speaker button — only if TTS is supported
    if (window.speechSynthesis) {
      const speakerBtn = document.createElement('button');
      speakerBtn.className = 'speaker-btn';
      speakerBtn.title = 'Read aloud';
      speakerBtn.setAttribute('aria-label', 'Read message aloud');
      speakerBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`;
      speakerBtn.onclick = () => window.speakText(text, speakerBtn, lang);
      div.appendChild(speakerBtn);
    }

    container.appendChild(div);
    container.scrollTop = container.scrollHeight;

    // Auto-speak new AI responses in the detected/selected language ONLY if window is open
    const chatbotWin = document.getElementById('chatbotWindow');
    if (window.speechSynthesis && autoSpeak && chatbotWin && chatbotWin.classList.contains('open')) {
      const speakerBtn = div.querySelector('.speaker-btn');
      window.speakText(text, speakerBtn, lang);
    }
  } else {
    div.textContent = text;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }
}

// ── Speech Synthesis (TTS) ──────────────────────────────────
function pickVoice(lang) {
  const voices = window.speechSynthesis.getVoices();
  const want = (lang || 'en').toLowerCase();
  // 1) exact-language native voice (e.g. hi-IN, ta-IN, te-IN)
  return voices.find(v => (v.lang || '').toLowerCase() === want + '-in')
      // 2) any voice for that language
      || voices.find(v => (v.lang || '').toLowerCase().startsWith(want))
      // 3) a local English voice (more natural than network ones)
      || voices.find(v => v.lang.startsWith('en') && v.localService)
      // 4) any English voice
      || voices.find(v => v.lang.startsWith('en'))
      || null;
}

window.speakText = function (text, speakerBtn, lang = 'en') {
  if (!window.speechSynthesis) return;

  // Cancel any active speech or speech queue first
  window.stopSpeaking();

  // Guard: if auto-triggered (no speakerBtn passed) and window is closed, do not start TTS
  const chatbotWin = document.getElementById('chatbotWindow');
  if (!speakerBtn && chatbotWin && !chatbotWin.classList.contains('open')) {
    return;
  }

  // Strip common emoji so TTS doesn't read them as "emoji name"
  const cleanText = text.replace(/[\u{1F300}-\u{1FFFF}]/gu, '').trim();
  if (!cleanText) return;

  const utter = new SpeechSynthesisUtterance(cleanText);
  utter.lang   = STT_LANGS[normLang(lang)] || 'en-IN';
  utter.rate   = 1.0;
  utter.pitch  = 1.0;
  utter.volume = 1.0;

  const voice = pickVoice(lang);
  if (voice) utter.voice = voice;

  currentUtterance = utter;
  activeSpeakerBtn = speakerBtn || null;
  if (activeSpeakerBtn) activeSpeakerBtn.classList.add('speaking');

  const ss = document.getElementById('speakingStatus');
  if (ss) ss.style.display = 'flex';

  utter.onend   = _resetTTSState;
  utter.onerror = _resetTTSState;

  window.speechSynthesis.speak(utter);
  updatePauseBtn();
};

window.stopSpeaking = function () {
  if (currentUtterance) {
    currentUtterance.onend = null;
    currentUtterance.onerror = null;
  }
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  _resetTTSState();
};

function _resetTTSState() {
  currentUtterance = null;
  if (activeSpeakerBtn) {
    activeSpeakerBtn.classList.remove('speaking');
    activeSpeakerBtn = null;
  }
  document.querySelectorAll('.speaker-btn.speaking').forEach(btn => btn.classList.remove('speaking'));
  const ss = document.getElementById('speakingStatus');
  if (ss) ss.style.display = 'none';
  updatePauseBtn();
}

// Play / Pause / Stop / Replay / Mute controls
function updatePauseBtn() {
  const btn = document.getElementById('ttsPause');
  if (!btn) return;
  const ss = window.speechSynthesis;
  if (ss && ss.speaking && ss.paused) {
    btn.textContent = 'Play';
  } else if (ss && ss.speaking) {
    btn.textContent = 'Pause';
  } else {
    btn.textContent = 'Play';
  }
}

window.togglePlayPause = function () {
  const ss = window.speechSynthesis;
  if (!ss) return;
  if (ss.speaking && ss.paused) {
    ss.resume();
  } else if (ss.speaking && !ss.paused) {
    ss.pause();
  } else if (lastReply) {
    window.speakText(lastReply, null, lastReplyLang);
  }
  updatePauseBtn();
};

window.replayLast = function () {
  if (lastReply) window.speakText(lastReply, null, lastReplyLang);
};

window.toggleMute = function () {
  autoSpeak = !autoSpeak;
  localStorage.setItem('chat_autospeak', autoSpeak ? 'on' : 'off');
  if (!autoSpeak) window.stopSpeaking();
  const btn = document.getElementById('ttsMute');
  if (btn) {
    btn.textContent = autoSpeak ? 'Mute' : 'Unmute';
    btn.classList.toggle('active', !autoSpeak);
  }
  showToast(autoSpeak ? 'Voice responses on' : 'Voice responses muted', 'info', 2000);
};

// Chrome loads voices asynchronously — register handler so they're ready
if (window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => { /* voices now loaded */ };
}

// ── Speech Recognition (STT) ────────────────────────────────
document.addEventListener('DOMContentLoaded', function initVoiceAssistant() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = document.getElementById('micBtn');
  let isRecording = false;

  if (!SpeechRecognition) {
    // Browser doesn't support STT — hide mic button gracefully
    if (micBtn) micBtn.style.display = 'none';
  } else {
    recognition = new SpeechRecognition();
    recognition.continuous      = false;   // stop after first result
    recognition.interimResults  = true;    // show partial results as user speaks
    recognition.lang            = sttLang; // uses the detected conversation language
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isRecording = true;
      if (micBtn) micBtn.classList.add('recording');
      const ls = document.getElementById('listeningStatus');
      if (ls) ls.style.display = 'flex';
      showToast('🎤 Listening… Speak now!', 'info', 2500);
    };

    recognition.onresult = (e) => {
      let transcript = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      const chatInput = document.getElementById('chatbotInput');
      if (chatInput) {
        chatInput.value = transcript;
        chatInput.focus();
      }
      // Auto-detect the spoken language from the transcript and switch
      // the conversation language so the AI replies in the same language.
      if (transcript.trim()) {
        const detected = detectLangFromText(transcript);
        if (detected !== currentLang) {
          setConversationLang(detected);
          showToast('Detected: ' + DISPLAY_NAMES[detected], 'info', 2000);
        }
      }
    };

    recognition.onerror = (e) => {
      let msg = 'Voice input error.';
      if (e.error === 'not-allowed' || e.error === 'permission-denied')
        msg = '🚫 Microphone access denied. Please allow it in your browser settings.';
      else if (e.error === 'no-speech')
        msg = '🔇 No speech detected. Please try again.';
      else if (e.error === 'network')
        msg = '🌐 Network error during voice recognition.';
      else if (e.error === 'aborted')
        msg = null;   // user manually stopped — no toast needed
      if (msg) showToast(msg, 'error', 4000);
      _resetMicState();
    };

    recognition.onend = () => {
      _resetMicState();
    };
  }

  function _resetMicState() {
    isRecording = false;
    if (micBtn) micBtn.classList.remove('recording');
    const ls = document.getElementById('listeningStatus');
    if (ls) ls.style.display = 'none';
  }

  window.toggleVoiceInput = function () {
    if (!recognition) {
      showToast('Voice input is not supported in this browser. Try Chrome.', 'error');
      return;
    }
    if (isRecording) {
      window.stopVoiceInput();
    } else {
      window.startVoiceInput();
    }
  };

  window.startVoiceInput = function () {
    if (!recognition || isRecording) return;
    // Always use the current conversation language for STT.
    // Language detection happens from the transcript text (in onresult),
    // so the user can switch language mid-conversation naturally.
    recognition.lang = sttLang;
    try {
      recognition.start();
    } catch (err) {
      showToast('Could not start voice input: ' + err.message, 'error');
    }
  };

  window.stopVoiceInput = function () {
    isRecording = false;
    if (recognition) {
      try { recognition.abort(); } catch (_) {}
    }
    _resetMicState();
  };

  // Sync the persisted conversation language + mute state into the UI
  setConversationLang(currentLang);
  updateGreeting();

  const muteBtn = document.getElementById('ttsMute');
  if (muteBtn) {
    muteBtn.textContent = autoSpeak ? 'Mute' : 'Unmute';
    muteBtn.classList.toggle('active', !autoSpeak);
  }
  updatePauseBtn();

  // Bind explicit click & pointerdown handlers to Close button for instant single-click response
  const closeBtn = document.getElementById('chatbotCloseBtn');
  if (closeBtn) {
    const handleClose = (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.closeChatbot(e);
    };
    closeBtn.addEventListener('click', handleClose);
    closeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

}); // end DOMContentLoaded → initVoiceAssistant

// ── Responsive Interaction ─────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const mobileMenuToggle = document.getElementById('mobileMenuToggle');
  const navLinks = document.getElementById('navLinks');
  const isDashboard = !!document.querySelector('.dashboard-wrapper');

  if (mobileMenuToggle) {
    mobileMenuToggle.onclick = () => {
      if (isDashboard) {
        toggleSidebar();
      } else if (navLinks) {
        navLinks.classList.toggle('mobile-open');
      }
    }
  }

  // Hide landing page links on Dashboard
  if (isDashboard) {
    document.querySelectorAll('#navLinks li').forEach(li => {
      const link = li.querySelector('a');
      const href = link ? link.getAttribute('href') : '';
      if (link && (href.startsWith('#') || href.startsWith('/#'))) {
        li.style.display = 'none';
      }
    });
  }

  // Reposition or hide chatbot on mobile to avoid SOS overlap
  const chatbotBtn = document.getElementById('chatbotToggle');
  const isHomePage = window.location.pathname === '/' || window.location.pathname === '/index.html';
  
  if (chatbotBtn && window.innerWidth <= 768) {
    if (isHomePage) {
      chatbotBtn.style.display = 'none';
    } else {
      chatbotBtn.style.bottom = '20px';
      chatbotBtn.style.right = '20px';
      chatbotBtn.style.width = '48px';
      chatbotBtn.style.height = '48px';
    }
  }
});

function toggleSidebar() {
  const sidebar = document.querySelector('.sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (sidebar && overlay) {
    sidebar.classList.toggle('open');
    overlay.style.display = sidebar.classList.contains('open') ? 'block' : 'none';
  }
}

window.addEventListener('resize', () => {
  const isMobile = window.innerWidth <= 768;
  const navLinks = document.getElementById('navLinks');
  const sidebar = document.querySelector('.sidebar');
  const overlay = document.getElementById('sidebarOverlay');

  if (!isMobile) {
    if (navLinks) navLinks.classList.remove('mobile-open');
    if (sidebar) sidebar.classList.remove('open');
    if (overlay) overlay.style.display = 'none';
  }
});

// ── Utility functions ───────────────────────────────────────
function formatDate(dateStr) {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function statusBadge(status) {
  return `<span class="badge badge-${status}">${status.replace('_', ' ')}</span>`;
}

// Auth guard for protected pages
function requireAuth(allowedRoles = []) {
  const token = getToken();
  if (!token) { window.location.href = '/auth/login/'; return false; }
  const role = getUserRole();
  if (allowedRoles.length && !allowedRoles.includes(role)) {
    window.location.href = '/auth/login/';
    return false;
  }
  return true;
}
