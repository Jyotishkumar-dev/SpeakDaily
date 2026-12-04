/* ============================================
   SpeakDaily — Profile & Settings Module
   ============================================ */

let currentProfile = null;

// ─── Fetch Profile (Dual-Mode: Cloud & Local) ───
async function fetchProfile() {
  if (!AppState.user) {
    const guestSessions = JSON.parse(localStorage.getItem('speakdaily_guest_sessions') || '[]');
    return {
      id: 'guest',
      full_name: 'Guest Speaker',
      username: 'guest',
      avatar_url: null,
      streak_count: computeStreakFromDates(guestSessions.map(s => s.created_at)),
      total_sessions: guestSessions.length,
      created_at: new Date().toISOString()
    };
  }

  // Local mode profile lookup
  if (AppState.isLocalMode || AppState.user.id.startsWith('local_')) {
    try {
      const prof = JSON.parse(localStorage.getItem('speakdaily_profile_' + AppState.user.id) || '{}');
      const localSessions = JSON.parse(localStorage.getItem('speakdaily_user_sessions_' + AppState.user.id) || '[]');
      const computedStreak = computeStreakFromDates(localSessions.map(s => s.created_at));

      currentProfile = {
        id: AppState.user.id,
        full_name: prof.full_name || AppState.user.user_metadata?.full_name || AppState.user.email?.split('@')[0] || 'Speaker',
        username: prof.username || AppState.user.email?.split('@')[0] || 'speaker',
        avatar_url: null,
        streak_count: Math.max(prof.streak_count || 0, computedStreak),
        total_sessions: localSessions.length,
        created_at: prof.created_at || AppState.user.created_at || new Date().toISOString()
      };
      return currentProfile;
    } catch (e) {
      console.warn('Local profile read error:', e);
    }
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', AppState.user.id)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      console.warn('fetchProfile error:', error);
    }

    currentProfile = data || {
      id: AppState.user.id,
      full_name: AppState.user.user_metadata?.full_name || AppState.user.email?.split('@')[0] || 'English Learner',
      username: AppState.user.email?.split('@')[0] || 'speaker',
      avatar_url: null,
      streak_count: 0,
      total_sessions: 0,
      created_at: AppState.user.created_at || new Date().toISOString()
    };

    return currentProfile;
  } catch (err) {
    console.error('fetchProfile exception:', err);
    return null;
  }
}

// ─── Update Profile (Dual-Mode) ───
async function updateProfile(data) {
  if (!AppState.user) {
    showToast('Saved preferences locally in guest mode', 'info');
    return true;
  }

  // Local mode update
  if (AppState.isLocalMode || AppState.user.id.startsWith('local_')) {
    const profKey = 'speakdaily_profile_' + AppState.user.id;
    const existingProf = JSON.parse(localStorage.getItem(profKey) || '{}');
    const updatedProf = {
      ...existingProf,
      id: AppState.user.id,
      ...data,
      updated_at: new Date().toISOString()
    };
    localStorage.setItem(profKey, JSON.stringify(updatedProf));

    // Sync full_name in local session & user state
    if (data.full_name) {
      AppState.user.user_metadata = { ...AppState.user.user_metadata, full_name: data.full_name };
      const rawSess = localStorage.getItem('speakdaily_local_session');
      if (rawSess) {
        const sessObj = JSON.parse(rawSess);
        if (sessObj.user) {
          sessObj.user.user_metadata = { ...sessObj.user.user_metadata, full_name: data.full_name };
          localStorage.setItem('speakdaily_local_session', JSON.stringify(sessObj));
        }
      }

      // Also update in local users registry
      const users = JSON.parse(localStorage.getItem('speakdaily_local_users') || '[]');
      const idx = users.findIndex(u => u.id === AppState.user.id);
      if (idx !== -1) {
        users[idx].full_name = data.full_name;
        localStorage.setItem('speakdaily_local_users', JSON.stringify(users));
      }
    }

    currentProfile = updatedProf;
    return true;
  }

  try {
    const { error } = await supabase
      .from('profiles')
      .upsert({
        id: AppState.user.id,
        ...data,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });

    if (error) throw error;

    if (data.full_name) {
      await supabase.auth.updateUser({
        data: { full_name: data.full_name }
      });
      if (AppState.user.user_metadata) {
        AppState.user.user_metadata.full_name = data.full_name;
      }
    }

    return true;
  } catch (err) {
    console.error('updateProfile error:', err);
    throw err;
  }
}

// ─── Fetch 28-Day Calendar-Aligned Consistency Activity ───
async function fetch28DayActivity() {
  const days = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = getLocalDateKey(today);

  // Align grid to Monday–Sunday columns:
  // Find Monday of current week, then go back 3 more weeks (28 cells total)
  const dayOfWeekMon0 = (today.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const startMonday = new Date(today);
  startMonday.setDate(today.getDate() - dayOfWeekMon0 - 21);

  const sessionCountByDate = {};
  for (let i = 0; i < 28; i++) {
    const d = new Date(startMonday);
    d.setDate(startMonday.getDate() + i);
    const dateKey = getLocalDateKey(d);
    sessionCountByDate[dateKey] = 0;
    days.push({
      dateStr: dateKey,
      dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' }),
      isToday: dateKey === todayKey,
      isFuture: d > today,
      count: 0,
      level: 0
    });
  }

  const incrementDateCounts = (sessions) => {
    sessions.forEach(s => {
      const dateKey = getLocalDateKey(s.created_at);
      if (dateKey && Object.prototype.hasOwnProperty.call(sessionCountByDate, dateKey)) {
        sessionCountByDate[dateKey] = (sessionCountByDate[dateKey] || 0) + 1;
      }
    });
  };

  if (!AppState.user) {
    try {
      const guestSessions = JSON.parse(localStorage.getItem('speakdaily_guest_sessions') || '[]');
      incrementDateCounts(guestSessions);
    } catch (e) { }
  } else if (AppState.isLocalMode || AppState.user.id.startsWith('local_')) {
    try {
      const localSessions = JSON.parse(localStorage.getItem('speakdaily_user_sessions_' + AppState.user.id) || '[]');
      incrementDateCounts(localSessions);
    } catch (e) { }
  } else {
    try {
      const cutoffDate = startMonday.toISOString();
      const { data: sessions } = await supabase
        .from('practice_sessions')
        .select('created_at')
        .eq('user_id', AppState.user.id)
        .gte('created_at', cutoffDate);

      if (sessions && sessions.length > 0) {
        incrementDateCounts(sessions);
      }
    } catch (err) {
      console.warn('fetch28DayActivity error:', err);
    }
  }

  days.forEach(day => {
    if (day.isFuture) {
      day.level = -1;
      return;
    }
    day.count = sessionCountByDate[day.dateStr] || 0;
    if (day.count === 0) day.level = 0;
    else if (day.count === 1) day.level = 1;
    else if (day.count === 2) day.level = 2;
    else day.level = 3;
  });

  return days;
}

// ─── Render 28-day Streak Grid ───
function renderStreakCalendar(activityDays) {
  const dayHeaders = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const cellsHtml = activityDays.map(d => {
    const tooltip = d.isFuture
      ? `${d.dateLabel} (upcoming)`
      : `${d.count} session${d.count !== 1 ? 's' : ''} on ${d.dateLabel}`;
    const levelClass = d.isFuture ? 'is-future' : `lvl-${d.level}`;
    return `
      <div class="streak-day ${levelClass} ${d.isToday ? 'is-today' : ''}" title="${escapeHtml(tooltip)}"></div>
    `;
  }).join('');

  return `
    <div class="heatmap-wrapper">
      <div class="heatmap-header-days">
        ${dayHeaders.map(dh => `<span>${dh}</span>`).join('')}
      </div>
      <div class="streak-calendar">
        ${cellsHtml}
      </div>
      <div class="heatmap-footer-legend">
        <span>4-week calendar view • Consistency builds fluency</span>
        <div class="heatmap-legend-scale">
          <span>Less</span>
          <div class="legend-box" style="background:rgba(0,0,0,0.05);"></div>
          <div class="legend-box" style="background:rgba(0,184,148,0.25);"></div>
          <div class="legend-box" style="background:rgba(0,184,148,0.65);"></div>
          <div class="legend-box" style="background:#00B894;"></div>
          <span>More</span>
        </div>
      </div>
    </div>
  `;
}

// ─── Render Profile Page ───
async function renderProfile() {
  const container = document.getElementById('profileContent');
  if (!container) return;

  container.innerHTML = `
    <div class="glass-card skeleton-card skeleton mb-3" style="height:140px;"></div>
    <div class="glass-card skeleton-card skeleton mb-3" style="height:200px;"></div>
    <div class="glass-card skeleton-card skeleton" style="height:200px;"></div>
  `;

  const [profile, activityDays] = await Promise.all([
    fetchProfile(),
    fetch28DayActivity()
  ]);

  const email = AppState.user?.email || 'Guest Mode (Not Signed In)';
  const name = profile?.full_name || AppState.user?.user_metadata?.full_name || 'English Speaker';
  const initial = name.charAt(0).toUpperCase();
  const streak = profile?.streak_count || 0;
  const sessions = profile?.total_sessions || 0;
  const joinDate = formatDate(profile?.created_at || new Date());

  let fluencyBadge = '🌱 Beginner Explorer';
  if (sessions >= 15 || streak >= 7) {
    fluencyBadge = '🌟 Fluent Speaker';
  } else if (sessions >= 5 || streak >= 3) {
    fluencyBadge = '🚀 Dedicated Learner';
  }

  const savedGoal = localStorage.getItem('speakdaily_goal_mins') || '5';
  const savedAccent = localStorage.getItem('speakdaily_accent_pref') || 'general';
  const savedSpeechLang = localStorage.getItem('speakdaily_speech_lang') || 'en-IN';

  container.innerHTML = `
    <!-- Profile Header Card -->
    <div class="glass-card-static profile-header fade-in-up">
      <div class="profile-avatar-large">
        ${escapeHtml(initial)}
      </div>
      <div class="profile-info">
        <h2 id="profileDisplayHeaderName">${escapeHtml(name)}</h2>
        <p>📧 ${escapeHtml(email)}</p>
        <p style="margin-top:2px;">📅 Member since ${joinDate}</p>

        <div class="profile-badges-row">
          <span class="profile-badge">${fluencyBadge}</span>
          <span class="profile-badge">🔥 ${streak} Day Streak</span>
          <span class="profile-badge">🎙️ ${sessions} Sessions</span>
        </div>
      </div>
    </div>

    <!-- Streak Calendar Heatmap -->
    <div class="glass-card fade-in-up mt-3">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; flex-wrap:wrap; gap:8px;">
        <h3>🔥 28-Day Practice Consistency Heatmap</h3>
        <span class="text-muted" style="font-size:12px;">Active Streak: ${streak} days</span>
      </div>
      <p class="text-muted" style="font-size:13px; margin-bottom:8px;">
        Daily speaking builds permanent neural pathways for spontaneous, natural articulation.
      </p>
      ${renderStreakCalendar(activityDays)}
    </div>

    <!-- Edit Profile & Preferences -->
    <div class="glass-card fade-in-up mt-3">
      <h3 class="mb-2">👤 Account &amp; Speaking Preferences</h3>
      <form id="profileUpdateForm">
        <div class="form-group">
          <label for="profileFullName">Full Name</label>
          <input type="text" id="profileFullName" class="form-input" value="${escapeHtml(name)}" required autocomplete="name">
        </div>

        <div class="form-group">
          <label for="profileUsername">Username / Nickname</label>
          <input type="text" id="profileUsername" class="form-input" value="${escapeHtml(profile?.username || '')}">
        </div>

        <div class="form-group">
          <label for="profileGoal">Daily Practice Session Limit</label>
          <select id="profileGoal" class="form-input">
            <option value="5" ${savedGoal === '5' ? 'selected' : ''}>⚡ 5 Minutes / Session (Recommended)</option>
            <option value="10" ${savedGoal === '10' ? 'selected' : ''}>🎯 10 Minutes / Session</option>
            <option value="15" ${savedGoal === '15' ? 'selected' : ''}>🚀 15 Minutes / Session (Deep Practice)</option>
          </select>
        </div>

        <div class="form-group">
          <label for="profileSpeechLang">Speech Recognition &amp; Voice Accent</label>
          <select id="profileSpeechLang" class="form-input">
            <option value="en-IN" ${savedSpeechLang === 'en-IN' ? 'selected' : ''}>🇮🇳 English (India)</option>
            <option value="en-US" ${savedSpeechLang === 'en-US' ? 'selected' : ''}>🇺🇸 English (US)</option>
            <option value="en-GB" ${savedSpeechLang === 'en-GB' ? 'selected' : ''}>🇬🇧 English (UK)</option>
          </select>
        </div>

        <div class="form-group">
          <label for="profileAccent">Speaking Focus Area</label>
          <select id="profileAccent" class="form-input">
            <option value="general" ${savedAccent === 'general' ? 'selected' : ''}>🗣️ General Conversational English</option>
            <option value="business" ${savedAccent === 'business' ? 'selected' : ''}>💼 International Business English</option>
            <option value="interview" ${savedAccent === 'interview' ? 'selected' : ''}>🎯 Job Interviews &amp; Career Pitching</option>
            <option value="ielts" ${savedAccent === 'ielts' ? 'selected' : ''}>🎓 IELTS / TOEFL Speaking Test Prep</option>
          </select>
        </div>

        <div class="form-group">
          <label for="profileEmail">Email Address (Read-only)</label>
          <input type="email" id="profileEmail" class="form-input" value="${escapeHtml(email)}" disabled style="background:#f0f2f5; opacity:0.8;">
        </div>

        <button type="submit" class="btn btn-primary" id="saveProfileBtn">
          💾 Save Changes
        </button>
      </form>
    </div>

    <!-- Change Password Section -->
    ${AppState.user ? `
      <div class="glass-card fade-in-up mt-3">
        <h3 class="mb-2">🔒 Change Password</h3>
        <form id="changePasswordForm">
          <div class="form-group">
            <label for="newPassword">New Password</label>
            <div class="input-password-wrap">
              <input type="password" id="newPassword" class="form-input" placeholder="Min 6 characters" required autocomplete="new-password">
              <button type="button" class="btn-password-toggle" data-target="newPassword" aria-label="Toggle password visibility">
                ${EYE_ICON}
              </button>
            </div>
            <div class="form-error">Password must be at least 6 characters</div>
          </div>

          <div class="form-group">
            <label for="confirmPassword">Confirm New Password</label>
            <div class="input-password-wrap">
              <input type="password" id="confirmPassword" class="form-input" placeholder="Repeat new password" required autocomplete="new-password">
              <button type="button" class="btn-password-toggle" data-target="confirmPassword" aria-label="Toggle password visibility">
                ${EYE_ICON}
              </button>
            </div>
            <div class="form-error">Passwords do not match</div>
          </div>

          <button type="submit" class="btn btn-outline" id="changePasswordBtn">
            🔑 Update Password
          </button>
        </form>
      </div>
    ` : ''}

    <!-- Danger Zone / Sign Out -->
    <div class="glass-card danger-zone-card fade-in-up">
      <h3 style="color:var(--color-danger); margin-bottom:8px;">⚠️ Account Actions</h3>
      <p style="font-size:13px; color:var(--color-dark-light); margin-bottom:16px;">
        ${AppState.user ? 'Sign out of your active session safely.' : 'Clear local guest practice sessions saved in this browser.'}
      </p>
      <div style="display:flex; gap:12px; flex-wrap:wrap;">
        ${AppState.user ? `
          <button type="button" class="btn btn-outline" id="profileSignOutBtn">
            👋 Sign Out
          </button>
        ` : `
          <button type="button" class="btn btn-outline" id="clearGuestCacheBtn">
            🧹 Clear Guest Practice Cache
          </button>
        `}
      </div>
    </div>
  `;

  attachPasswordToggles(container);
  setupProfileListeners();
}

// ─── Setup Profile Event Listeners ───
function setupProfileListeners() {
  const profileForm = document.getElementById('profileUpdateForm');
  const passwordForm = document.getElementById('changePasswordForm');

  document.getElementById('profileSignOutBtn')?.addEventListener('click', handleSignOut);
  document.getElementById('clearGuestCacheBtn')?.addEventListener('click', window.clearGuestCache);

  if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('saveProfileBtn');
      const fullName = document.getElementById('profileFullName').value.trim();
      const username = document.getElementById('profileUsername').value.trim();
      const goal = document.getElementById('profileGoal')?.value || '5';
      const accent = document.getElementById('profileAccent')?.value || 'general';
      const speechLang = document.getElementById('profileSpeechLang')?.value || 'en-IN';

      if (!fullName) {
        showToast('Full name cannot be empty', 'warning');
        return;
      }

      localStorage.setItem('speakdaily_goal_mins', goal);
      localStorage.setItem('speakdaily_accent_pref', accent);
      localStorage.setItem('speakdaily_speech_lang', speechLang);

      btn.classList.add('loading');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Saving...';

      try {
        await updateProfile({ full_name: fullName, username: username });
        const headerNameEl = document.getElementById('profileDisplayHeaderName');
        if (headerNameEl) headerNameEl.textContent = fullName;
        showToast('Profile & preferences updated successfully! ✨', 'success');
        updateNav();
      } catch (err) {
        showToast('Failed to update profile: ' + (err.message || 'Error'), 'error');
      } finally {
        btn.classList.remove('loading');
        btn.disabled = false;
        btn.innerHTML = '💾 Save Changes';
      }
    });
  }

  if (passwordForm) {
    passwordForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('changePasswordBtn');
      const newPwd = document.getElementById('newPassword');
      const confirmPwd = document.getElementById('confirmPassword');

      clearAllErrors(passwordForm);

      let valid = true;
      if (newPwd.value.length < 6) {
        showFieldError(newPwd, 'Password must be at least 6 characters');
        valid = false;
      }
      if (newPwd.value !== confirmPwd.value) {
        showFieldError(confirmPwd, 'Passwords do not match');
        valid = false;
      }

      if (!valid) return;

      btn.classList.add('loading');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Updating...';

      try {
        if (AppState.isLocalMode || AppState.user?.id?.startsWith('local_')) {
          if (AppState.user.id === 'local_demo_user') {
            showToast('Demo account password cannot be changed. Create a free account to customize credentials!', 'info');
            return;
          }
          const users = JSON.parse(localStorage.getItem('speakdaily_local_users') || '[]');
          const idx = users.findIndex(u => u.id === AppState.user.id);
          if (idx !== -1) {
            users[idx].password = newPwd.value;
            localStorage.setItem('speakdaily_local_users', JSON.stringify(users));
          }
          showToast('Password updated successfully! 🔒', 'success');
        } else {
          const { error } = await supabase.auth.updateUser({
            password: newPwd.value
          });
          if (error) throw error;
          showToast('Password updated successfully! 🔒', 'success');
        }
        newPwd.value = '';
        confirmPwd.value = '';
      } catch (err) {
        showToast('Password update failed: ' + (err.message || 'Error'), 'error');
      } finally {
        btn.classList.remove('loading');
        btn.disabled = false;
        btn.innerHTML = '🔑 Update Password';
      }
    });
  }
}

// ─── Clear Guest Cache Helper ───
window.clearGuestCache = async function () {
  const confirmed = await showConfirmDialog({
    title: 'Clear Guest Practice History',
    message: 'Are you sure you want to delete all local guest practice sessions saved in this browser?',
    confirmText: 'Clear Cache',
    isDanger: true
  });

  if (confirmed) {
    localStorage.removeItem('speakdaily_guest_sessions');
    showToast('Local guest sessions cleared 🧹', 'info');
    renderProfile();
  }
};
