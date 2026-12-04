/* ============================================
   SpeakDaily — Main Application Controller
   ============================================ */

// ─── Supabase Client ───
const SUPABASE_URL = 'https://jpbgvropizffgdffwgvt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_RZqdWfJMc2Ohb24XKGDfnA_d91usQ9v';

let supabase;

function createSafeMockSupabase() {
  const emptyRes = async () => ({ data: null, error: null });

  const queryBuilder = {
    select: () => queryBuilder,
    insert: () => queryBuilder,
    update: () => queryBuilder,
    upsert: () => queryBuilder,
    delete: () => queryBuilder,
    eq: () => queryBuilder,
    neq: () => queryBuilder,
    gte: () => queryBuilder,
    order: () => queryBuilder,
    limit: () => queryBuilder,
    single: emptyRes,
    maybeSingle: emptyRes,
    then: (resolve) => resolve({ data: [], error: null })
  };

  return {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => { } } } }),
      signUp: async () => { throw new Error('Supabase client could not connect. Please check your internet connection.'); },
      signInWithPassword: async () => { throw new Error('Supabase client could not connect. Please check your internet connection.'); },
      signOut: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
      resetPasswordForEmail: async () => ({ error: null }),
    },
    from: () => queryBuilder
  };
}

if (window.supabase && typeof window.supabase.createClient === 'function') {
  try {
    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  } catch (err) {
    console.error('Supabase initialization error:', err);
    supabase = createSafeMockSupabase();
  }
} else {
  console.warn('Supabase JS library not loaded from CDN or offline. Operating in fallback mode.');
  supabase = createSafeMockSupabase();
}

// ─── Utility: Global HTML Escaper ───
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
window.escapeHtml = escapeHtml;

// ─── Utility: Local Timezone Date Helpers & Streak Calculator ───
function getLocalDateKey(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
window.getLocalDateKey = getLocalDateKey;

function computeStreakFromDates(dateInputs) {
  if (!Array.isArray(dateInputs) || dateInputs.length === 0) return 0;

  const uniqueDays = new Set(
    dateInputs
      .map(d => getLocalDateKey(d))
      .filter(Boolean)
  );

  if (uniqueDays.size === 0) return 0;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = getLocalDateKey(today);

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yesterday);

  // Streak is active only if user practiced today or yesterday
  let cursor = null;
  if (uniqueDays.has(todayKey)) {
    cursor = new Date(today);
  } else if (uniqueDays.has(yesterdayKey)) {
    cursor = new Date(yesterday);
  } else {
    return 0;
  }

  let streak = 0;
  while (uniqueDays.has(getLocalDateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
window.computeStreakFromDates = computeStreakFromDates;

// ─── Utility: Text-to-Speech Pronunciation Player ───
function speakPhrase(text, btnEl) {
  if (!text) return;
  if (!('speechSynthesis' in window)) {
    showToast('Voice playback is not supported in this browser.', 'warning');
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(String(text));
    const accentPref = localStorage.getItem('speakdaily_speech_lang') || 'en-IN';
    utterance.lang = accentPref;
    utterance.rate = 0.92;
    utterance.pitch = 1.0;

    if (btnEl) {
      const originalHtml = btnEl.dataset.originalHtml || btnEl.innerHTML;
      btnEl.dataset.originalHtml = originalHtml;
      btnEl.classList.add('speaking');
      btnEl.innerHTML = '🔊 Playing...';
      utterance.onend = () => {
        btnEl.classList.remove('speaking');
        btnEl.innerHTML = originalHtml;
      };
      utterance.onerror = () => {
        btnEl.classList.remove('speaking');
        btnEl.innerHTML = originalHtml;
      };
    }

    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn('Speech synthesis error:', err);
  }
}
window.speakPhrase = speakPhrase;

// ─── Utility: Accessible Glassmorphic Confirm Modal ───
function showConfirmDialog({ title = 'Confirm Action', message = 'Are you sure?', confirmText = 'Confirm', isDanger = false } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('confirmModalBackdrop');
    const titleEl = document.getElementById('confirmModalTitle');
    const msgEl = document.getElementById('confirmModalMessage');
    const okBtn = document.getElementById('confirmModalOkBtn');
    const cancelBtn = document.getElementById('confirmModalCancelBtn');

    if (!backdrop || !okBtn || !cancelBtn) {
      resolve(window.confirm(message));
      return;
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmText;
    okBtn.className = isDanger ? 'btn btn-danger btn-sm' : 'btn btn-primary btn-sm';

    backdrop.classList.remove('hidden');
    cancelBtn.focus();

    const cleanup = (result) => {
      backdrop.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      backdrop.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKeyDown);
      resolve(result);
    };

    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => {
      if (e.target === backdrop) cleanup(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') cleanup(false);
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    backdrop.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeyDown);
  });
}
window.showConfirmDialog = showConfirmDialog;

// ─── Form Helpers ───
function showFieldError(field, message) {
  const group = field.closest('.form-group');
  const errorEl = group ? group.querySelector('.form-error') : field.parentElement?.querySelector('.form-error');
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.classList.add('visible');
  }
  field.classList.add('error');
}
window.showFieldError = showFieldError;

function clearFieldError(field) {
  const group = field.closest('.form-group');
  const errorEl = group ? group.querySelector('.form-error') : field.parentElement?.querySelector('.form-error');
  if (errorEl) {
    errorEl.classList.remove('visible');
  }
  field.classList.remove('error');
}
window.clearFieldError = clearFieldError;

function clearAllErrors(form) {
  if (!form) return;
  form.querySelectorAll('.form-error').forEach(e => e.classList.remove('visible'));
  form.querySelectorAll('.form-input').forEach(e => e.classList.remove('error'));
}
window.clearAllErrors = clearAllErrors;

// ─── App State ───
const AppState = {
  user: null,
  session: null,
  currentPage: 'landing',
  loading: true,
  isLocalMode: false,
};

// ─── DOM Refs ───
const $navLinks = document.getElementById('navLinks');
const $navUser = document.getElementById('navUser');
const $main = document.getElementById('appMain');
const $footer = document.getElementById('appFooter');
const $mobileToggle = document.getElementById('mobileToggle');

// Public pages (no auth required — allows seamless guest practice & history review)
const PUBLIC_PAGES = ['landing', 'login', 'signup', 'practice', 'history'];
// Pages requiring auth
const AUTH_PAGES = ['dashboard', 'profile'];
const ALL_PAGES = [...PUBLIC_PAGES, ...AUTH_PAGES];

// ─── Router ───
function getHashRoute() {
  const raw = window.location.hash.replace('#', '').trim() || 'landing';
  return ALL_PAGES.includes(raw) ? raw : 'landing';
}

function navigate(page) {
  const targetHash = '#' + page;
  if (window.location.hash === targetHash) {
    handleRoute();
  } else {
    window.location.hash = targetHash;
  }
}

function handleRoute() {
  const page = getHashRoute();

  // Auth guard
  if (AUTH_PAGES.includes(page) && !AppState.user) {
    navigate('login');
    return;
  }

  // Already logged in → redirect away from auth/landing pages to dashboard
  if (['login', 'signup', 'landing'].includes(page) && AppState.user) {
    navigate('dashboard');
    return;
  }

  showPage(page);
}

function showPage(page) {
  const prevPage = AppState.currentPage;

  // Clean up background timers / streams when leaving active views
  if (prevPage === 'practice' && page !== 'practice' && typeof window.cleanupPracticeSession === 'function') {
    window.cleanupPracticeSession();
  }
  if (prevPage === 'dashboard' && page !== 'dashboard' && typeof window.cleanupDashboardTimers === 'function') {
    window.cleanupDashboardTimers();
  }

  AppState.currentPage = page;

  // Hide all sections
  document.querySelectorAll('.page-section').forEach(s => {
    s.classList.remove('active');
  });

  const target = document.getElementById('page-' + page);
  if (target) {
    target.classList.add('active');
    const inner = target.querySelector('.page-enter');
    if (inner) {
      inner.style.animation = 'none';
      requestAnimationFrame(() => { inner.style.animation = ''; });
    }
  }

  // Render page content safely
  try {
    switch (page) {
      case 'login':
        if (typeof renderLoginPage === 'function') renderLoginPage();
        break;
      case 'signup':
        if (typeof renderSignupPage === 'function') renderSignupPage();
        break;
      case 'dashboard':
        if (typeof renderDashboard === 'function') renderDashboard();
        break;
      case 'practice':
        if (typeof renderPractice === 'function') renderPractice();
        break;
      case 'history':
        if (typeof renderHistory === 'function') renderHistory();
        break;
      case 'profile':
        if (typeof renderProfile === 'function') renderProfile();
        break;
    }
  } catch (renderErr) {
    console.error('Page render error for ' + page + ':', renderErr);
  }

  updateNav();
  closeMobileMenu();

  // Scroll to top
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ─── Navigation ───
function updateNav() {
  if (AppState.user) {
    const name = AppState.user.user_metadata?.full_name || AppState.user.email?.split('@')[0] || 'User';
    const initial = name.charAt(0).toUpperCase();

    $navLinks.innerHTML = `
      <a href="#dashboard" class="${AppState.currentPage === 'dashboard' ? 'active' : ''}">Dashboard</a>
      <a href="#practice" class="${AppState.currentPage === 'practice' ? 'active' : ''}">Practice</a>
      <a href="#history" class="${AppState.currentPage === 'history' ? 'active' : ''}">History</a>
      <a href="#profile" class="${AppState.currentPage === 'profile' ? 'active' : ''}">Profile</a>
    `;

    $navUser.innerHTML = `
      <a href="#profile" class="nav-avatar" title="${escapeHtml(name)}">${escapeHtml(initial)}</a>
      <button class="btn btn-ghost btn-sm" id="logoutBtn">Logout</button>
    `;

    document.getElementById('logoutBtn')?.addEventListener('click', handleSignOut);
  } else {
    $navLinks.innerHTML = `
      <a href="#landing" class="${AppState.currentPage === 'landing' ? 'active' : ''}">Home</a>
      <a href="#practice" class="${AppState.currentPage === 'practice' ? 'active' : ''}">🎙️ Practice</a>
      <a href="#history" class="${AppState.currentPage === 'history' ? 'active' : ''}">📜 History</a>
      <a href="#login" class="mobile-only-link">Sign In</a>
      <a href="#signup" class="mobile-only-link">Create Account ✨</a>
    `;
    $navUser.innerHTML = `
      <a href="#login" class="btn btn-ghost btn-sm">Sign In</a>
      <a href="#signup" class="btn btn-primary btn-sm">Get Started</a>
    `;
  }
}

// ─── Mobile Menu Toggle ───
function closeMobileMenu() {
  $navLinks?.classList.remove('open');
  $mobileToggle?.classList.remove('open');
  $mobileToggle?.setAttribute('aria-expanded', 'false');
}

$mobileToggle?.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = $navLinks.classList.toggle('open');
  $mobileToggle.classList.toggle('open', isOpen);
  $mobileToggle.setAttribute('aria-expanded', String(isOpen));
});

document.addEventListener('click', (e) => {
  if ($navLinks?.classList.contains('open') && !e.target.closest('.navbar')) {
    closeMobileMenu();
  }
});

// ─── Toast Notification System ───
const $toastContainer = document.getElementById('toastContainer');

function showToast(message, type = 'info', duration = 4000) {
  if (!$toastContainer) return;
  const emojis = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };

  const toast = document.createElement('div');
  toast.className = `toast ${type} toast-enter`;

  const emojiSpan = document.createElement('span');
  emojiSpan.className = 'toast-emoji';
  emojiSpan.textContent = emojis[type] || '💬';

  const msgSpan = document.createElement('span');
  msgSpan.textContent = String(message || '');

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.innerHTML = '&times;';

  toast.appendChild(emojiSpan);
  toast.appendChild(msgSpan);
  toast.appendChild(closeBtn);

  $toastContainer.appendChild(toast);

  const close = () => {
    toast.classList.remove('toast-enter');
    toast.classList.add('toast-exit');
    setTimeout(() => toast.remove(), 300);
  };

  closeBtn.addEventListener('click', close);
  setTimeout(close, duration);
}

// ─── Confetti Effect ───
function showConfetti() {
  const colors = ['#6C63FF', '#FF6584', '#00B894', '#FDCB6E', '#e17055', '#8b7fff'];
  for (let i = 0; i < 40; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.left = Math.random() * 100 + 'vw';
    piece.style.background = colors[Math.floor(Math.random() * colors.length)];
    piece.style.animationDelay = (Math.random() * 1.5) + 's';
    piece.style.animationDuration = (2 + Math.random() * 2) + 's';
    piece.style.width = (6 + Math.random() * 8) + 'px';
    piece.style.height = (6 + Math.random() * 8) + 'px';
    piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
    document.body.appendChild(piece);
    setTimeout(() => piece.remove(), 4000);
  }
}

// ─── Utility: Relative Time ───
function timeAgo(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const diff = Math.floor((now - date) / 1000);

  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ─── Utility: Format Date ───
function formatDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
}

// ─── Utility: Score color class ───
function scoreClass(score) {
  if (score >= 75) return 'high';
  if (score >= 50) return 'medium';
  return 'low';
}

// ─── Utility: Score color hex ───
function scoreColor(score) {
  const num = typeof score === 'number' ? score : parseInt(score, 10);
  if (isNaN(num)) return '#b2bec3';
  if (num >= 75) return '#00B894';
  if (num >= 50) return '#FDCB6E';
  return '#e17055';
}

// ─── Skeleton Loading Helpers ───
function skeletonCard(count = 1) {
  return Array(count).fill(`
    <div class="glass-card skeleton-card skeleton" style="height:140px;"></div>
  `).join('');
}

function skeletonLines(count = 3) {
  const widths = ['long', 'medium', 'short'];
  return Array(count).fill(0).map((_, i) =>
    `<div class="skeleton skeleton-text ${widths[i % 3]}"></div>`
  ).join('');
}

// ─── Auth State Listener ───
try {
  supabase.auth.onAuthStateChange(async (event, session) => {
    if (AppState.isLocalMode && !session) return;

    AppState.session = session;
    AppState.user = session?.user || null;
    AppState.loading = false;

    if (event === 'SIGNED_IN' && session?.user && typeof syncGuestSessions === 'function') {
      try {
        await syncGuestSessions(session.user);
      } catch (syncErr) {
        console.warn('Sync on auth state change failed:', syncErr);
      }
    }

    updateNav();
    handleRoute();
  });
} catch (e) {
  console.warn('onAuthStateChange listener error:', e);
}

// ─── Init ───
async function initApp() {
  // 1. Render immediate visual state first so user sees the page instantly (0ms delay)
  handleRoute();
  updateNav();

  // 2. First check for saved local offline session
  try {
    const rawLocalSession = localStorage.getItem('speakdaily_local_session');
    if (rawLocalSession) {
      const localSess = JSON.parse(rawLocalSession);
      if (localSess && localSess.user) {
        AppState.session = localSess;
        AppState.user = localSess.user;
        AppState.isLocalMode = true;
        updateNav();
        handleRoute();
        AppState.loading = false;
        return;
      }
    }
  } catch (localErr) {
    console.warn('Local session parse warning:', localErr);
  }

  // 3. Otherwise check Supabase session in the background
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session) {
      AppState.session = data.session;
      AppState.user = data.session.user;
      AppState.isLocalMode = false;
      if (typeof syncGuestSessions === 'function') {
        syncGuestSessions(data.session.user).catch(e => console.warn('Init sync error:', e));
      }
      updateNav();
      handleRoute();
    }
  } catch (err) {
    console.warn('getSession check error:', err);
  } finally {
    AppState.loading = false;
  }
}

// Listen for hash changes
window.addEventListener('hashchange', handleRoute);

// Start when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
