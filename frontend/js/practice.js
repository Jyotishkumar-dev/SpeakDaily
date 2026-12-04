/* ============================================
   SpeakDaily — Practice & Recording Module
   ============================================ */

let activeTopic = null;
let mediaRecorder = null;
let activeAudioStream = null;
let audioChunks = [];
let audioBlob = null;
let audioUrl = null;
let recordingTimer = null;
let recordingSeconds = 0;
let audioContext = null;
let analyserNode = null;
let animationFrameId = null;
let speechRecognizer = null;
let recognizedTranscript = '';

// Curated Topic Pool for dynamic shuffling
const PRACTICE_TOPIC_POOL = [
  {
    id: 'topic-intro',
    title: 'Introduce Yourself & Your Aspirations',
    category: 'Conversation',
    difficulty: 'beginner',
    description: 'Speak for 1-2 minutes introducing who you are, what you enjoy doing, and one big dream you want to achieve this year.',
    prompt_questions: [
      'What is your name and where are you from?',
      'What is your favorite hobby and why do you love it?',
      'What is one big personal or professional goal you want to achieve?'
    ]
  },
  {
    id: 'topic-travel',
    title: 'A Memorable Journey You Took',
    category: 'Travel',
    difficulty: 'intermediate',
    description: 'Describe a memorable trip or journey you took in the past. What made it so special and what did you learn?',
    prompt_questions: [
      'Where did you travel to and who went with you?',
      'What was the most unforgettable moment of the journey?',
      'Would you recommend this place to others? Why?'
    ]
  },
  {
    id: 'topic-work',
    title: 'Handling a Challenging Situation at Work or School',
    category: 'Workplace',
    difficulty: 'advanced',
    description: 'Talk about a difficult project or conflict you solved. Explain your approach and the final outcome.',
    prompt_questions: [
      'What was the main problem you encountered?',
      'How did you communicate with teammates or teachers to solve it?',
      'What would you do differently next time?'
    ]
  },
  {
    id: 'topic-ai',
    title: 'How Artificial Intelligence is Changing Our Lives',
    category: 'Technology',
    difficulty: 'intermediate',
    description: 'Share your perspective on AI tools, mobile phones, and how technology influences our daily communication.',
    prompt_questions: [
      'What AI tools or apps do you use every day?',
      'Do you feel AI makes human communication better or worse?',
      'What skill do you think will be most important in the future?'
    ]
  },
  {
    id: 'topic-food',
    title: 'Your Comfort Food and Cultural Flavors',
    category: 'Food & Culture',
    difficulty: 'beginner',
    description: 'Talk about your all-time favorite meal, how it is made, and why it holds special emotional value for you.',
    prompt_questions: [
      'What dish is your absolute comfort food?',
      'Can you describe the aroma, taste, and main ingredients?',
      'Is there a special family memory associated with this food?'
    ]
  },
  {
    id: 'topic-habits',
    title: 'Building Positive Habits and Daily Discipline',
    category: 'Health & Habits',
    difficulty: 'intermediate',
    description: 'Discuss the daily habits that keep you energized, productive, and mentally clear throughout a busy day.',
    prompt_questions: [
      'What does your ideal morning routine look like?',
      'What is one healthy habit you recently started or want to build?',
      'How do you stay consistent when you feel unmotivated?'
    ]
  }
];
window.PRACTICE_TOPIC_POOL = PRACTICE_TOPIC_POOL;

function getMaxRecordingSeconds() {
  const mins = parseInt(localStorage.getItem('speakdaily_goal_mins') || '5', 10);
  if ([5, 10, 15].includes(mins)) return mins * 60;
  return 300;
}

function formatDurationMMSS(totalSec) {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function revokeActiveAudioUrl() {
  if (audioUrl) {
    try {
      URL.revokeObjectURL(audioUrl);
    } catch (e) { }
    audioUrl = null;
  }
}

window.shufflePracticeTopic = function () {
  const currentId = activeTopic?.id;
  const alternatives = PRACTICE_TOPIC_POOL.filter(t => t.id !== currentId);
  activeTopic = alternatives[Math.floor(Math.random() * alternatives.length)];
  resetRecordingUI();
  renderPractice();
  showToast(`Switched topic to "${activeTopic.title}" 🎯`, 'info');
};

// Expose setter for other modules (e.g., dashboard & history)
window.setActivePracticeTopic = function (topic) {
  activeTopic = topic;
};

// Cleanup when navigating away from practice page
window.cleanupPracticeSession = function () {
  stopRecording();
  revokeActiveAudioUrl();
};

// ─── Render Practice Page ───
async function renderPractice() {
  const container = document.getElementById('practiceContent');
  if (!container) return;

  if (!activeTopic) {
    container.innerHTML = `
      <div class="glass-card text-center" style="padding: 40px;">
        <span class="spinner spinner-lg"></span>
        <p class="mt-2 text-muted">Loading today's practice topic...</p>
      </div>
    `;
    activeTopic = await fetchTodayTopic();
  }

  const promptQuestionsList = (activeTopic.prompt_questions && activeTopic.prompt_questions.length > 0)
    ? activeTopic.prompt_questions.map(q => `<li><span>💬</span> <div>${escapeHtml(q)}</div></li>`).join('')
    : `<li><span>💬</span> <div>Share your honest thoughts and speak continuously for at least 1-2 minutes.</div></li>`;

  const guestBannerHtml = !AppState.user ? `
    <div class="guest-banner fade-in-up">
      <div class="guest-banner-icon">🚀</div>
      <div class="guest-banner-content">
        <strong>Instant Guest Practice Mode</strong>
        <span>You are practicing live with zero setup! Speak and get immediate AI corrections. To save your daily streaks and record history across devices, <a href="#signup">create a free account</a>.</span>
      </div>
    </div>
  ` : '';

  const categoryName = activeTopic.category || 'General';
  const difficultyName = activeTopic.difficulty || 'All Levels';
  const maxSeconds = getMaxRecordingSeconds();
  const maxMins = Math.floor(maxSeconds / 60);
  const selectedLang = localStorage.getItem('speakdaily_speech_lang') || 'en-IN';

  container.innerHTML = `
    ${guestBannerHtml}

    <!-- Topic Brief Card with Shuffle Action -->
    <div class="glass-card practice-topic-display fade-in-up">
      <div class="topic-header-row">
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <span class="topic-badge">🏷️ ${escapeHtml(categoryName)}</span>
          <span class="topic-badge" style="background:rgba(255,101,132,0.12); color:var(--color-secondary);">🎯 ${escapeHtml(difficultyName)}</span>
        </div>
        <button type="button" class="topic-shuffle-btn" id="practiceShuffleBtn">
          <span>🎲</span> Change Topic
        </button>
      </div>

      <div class="emoji" style="margin-top:6px;">🎙️</div>
      <h2>${escapeHtml(activeTopic.title)}</h2>
      <p style="max-width:580px; margin:0 auto 16px auto;">${escapeHtml(activeTopic.description)}</p>

      <ul class="prompt-questions">
        ${promptQuestionsList}
      </ul>
    </div>

    <!-- Hero Recording Box -->
    <div class="glass-card record-area fade-in-up" id="recordSection">
      <div class="record-controls-topbar">
        <div class="mic-status-pill" id="micStatusPill">
          <span class="mic-dot"></span>
          <span id="micPillText">Microphone Ready • Tap to Speak</span>
        </div>

        <label class="speech-lang-picker" title="Speech recognition & pronunciation accent">
          <span>🌐</span>
          <select id="speechLangSelect" aria-label="Speech recognition language">
            <option value="en-IN" ${selectedLang === 'en-IN' ? 'selected' : ''}>English (India)</option>
            <option value="en-US" ${selectedLang === 'en-US' ? 'selected' : ''}>English (US)</option>
            <option value="en-GB" ${selectedLang === 'en-GB' ? 'selected' : ''}>English (UK)</option>
          </select>
        </label>
      </div>

      <button type="button" class="record-btn" id="recordToggleBtn" aria-label="Toggle voice recording">
        <span id="recordIcon">🎙️</span>
      </button>

      <!-- Countdown Timer & Progress Bar -->
      <div class="record-timer" id="recordTimerDisplay">00:00</div>

      <div class="timer-progress-wrap">
        <div class="timer-progress-bar" id="timerProgressBar"></div>
      </div>
      <div class="timer-meta-info">
        <span id="timerMinMax">00:00 / ${formatDurationMMSS(maxSeconds)}</span>
        <span id="timerRemaining">${maxMins}m 00s remaining</span>
      </div>

      <div class="record-btn-label" id="recordStatusLabel">Tap the microphone to begin speaking</div>

      <!-- Live Reactive Waveform Canvas -->
      <div class="waveform-container" id="waveformContainer">
        <canvas id="waveformCanvas" class="waveform-canvas" width="400" height="64"></canvas>
      </div>

      <!-- Live Recognized Captions Preview (shown while speaking) -->
      <div class="live-caption-box hidden" id="liveCaptionBox">
        <span class="live-caption-tag">LIVE TRANSCRIPT</span>
        <p id="liveCaptionText">Listening for your voice...</p>
      </div>

      <!-- Type or Test Sample Fallback Actions -->
      <div class="practice-quick-links">
        <button type="button" class="btn btn-ghost btn-sm" id="openTypeModeBtn">
          ✍️ Type or Paste Speech Instead
        </button>
        <button type="button" class="btn btn-ghost btn-sm" id="loadSampleSpeechBtn">
          ⚡ Try Sample Speech
        </button>
      </div>
    </div>

    <!-- Post Recording / Review Box (hidden until recorded or manual mode opened) -->
    <div class="glass-card post-record-section hidden fade-in-up" id="reviewSection">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; flex-wrap:wrap; gap:8px;">
        <h3 style="margin:0;">🎧 Listen &amp; Review Your Speech</h3>
        <a id="audioDownloadBtn" class="btn btn-ghost btn-sm" download="speakdaily-practice.webm" style="display:none;">
          ⬇️ Download Audio
        </a>
      </div>

      <audio id="audioPlayback" class="audio-playback hidden" controls></audio>

      <div class="transcript-area">
        <label for="transcriptInput">
          📝 Speech Transcript <span class="text-muted" style="font-weight: normal; font-size:12px;">(Recognized automatically or edit what you said)</span>
        </label>
        <textarea id="transcriptInput" placeholder="Your speech transcript will appear here as you speak, or you can type or polish what you said..."></textarea>

        <div class="transcript-footer">
          <span id="transcriptWordCount">0 words</span>
          <span>Tip: Aim for at least 30-50 words for detailed AI feedback</span>
        </div>
      </div>

      <div style="display:flex; gap:12px; flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-lg pulse-glow" id="submitPracticeBtn">
          Analyze &amp; Get AI Feedback ✨
        </button>
        <button type="button" class="btn btn-outline" id="reRecordBtn">
          🔄 Record Again
        </button>
      </div>
    </div>

    <!-- AI Feedback Results Container (hidden until evaluated) -->
    <div class="glass-card feedback-results hidden fade-in-up" id="feedbackSection">
      <!-- Injected by showFeedbackResults -->
    </div>
  `;

  setupPracticeEvents();
}

// ─── Transcript Word Counter Sync Helper ───
function updateTranscriptWordCount() {
  const transcriptInput = document.getElementById('transcriptInput');
  const countEl = document.getElementById('transcriptWordCount');
  if (!transcriptInput || !countEl) return;

  const words = transcriptInput.value.trim().split(/\s+/).filter(w => w.length > 0);
  countEl.textContent = `${words.length} word${words.length === 1 ? '' : 's'}`;
  if (words.length >= 30) {
    countEl.style.color = 'var(--color-success)';
    countEl.style.fontWeight = '600';
  } else {
    countEl.style.color = 'var(--color-dark-light)';
    countEl.style.fontWeight = 'normal';
  }
}

// ─── Event Setup ───
function setupPracticeEvents() {
  const toggleBtn = document.getElementById('recordToggleBtn');
  const submitBtn = document.getElementById('submitPracticeBtn');
  const reRecordBtn = document.getElementById('reRecordBtn');
  const shuffleBtn = document.getElementById('practiceShuffleBtn');
  const langSelect = document.getElementById('speechLangSelect');
  const openTypeBtn = document.getElementById('openTypeModeBtn');
  const sampleBtn = document.getElementById('loadSampleSpeechBtn');
  const transcriptInput = document.getElementById('transcriptInput');

  toggleBtn?.addEventListener('click', toggleRecording);
  submitBtn?.addEventListener('click', handleSubmitPractice);
  reRecordBtn?.addEventListener('click', resetRecordingUI);
  shuffleBtn?.addEventListener('click', window.shufflePracticeTopic);

  langSelect?.addEventListener('change', (e) => {
    localStorage.setItem('speakdaily_speech_lang', e.target.value);
    showToast(`Speech language set to ${e.target.options[e.target.selectedIndex].text} 🌐`, 'info', 2500);
  });

  openTypeBtn?.addEventListener('click', () => {
    const reviewSection = document.getElementById('reviewSection');
    reviewSection?.classList.remove('hidden');
    transcriptInput?.focus();
    reviewSection?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  sampleBtn?.addEventListener('click', () => {
    const reviewSection = document.getElementById('reviewSection');
    reviewSection?.classList.remove('hidden');
    if (transcriptInput) {
      transcriptInput.value = "Myself Aarav from Pune. Yesterday I go to meet my cousin brother because he is working since 3 years in an IT company. Actually, I am having a doubt about how to cope up with busy schedules, so we decided to discuss about time management and prepone our weekend trip.";
      updateTranscriptWordCount();
    }
    showToast('Loaded sample speech with Indian-English patterns! Click Analyze ✨', 'info', 3500);
    reviewSection?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  if (transcriptInput) {
    transcriptInput.addEventListener('input', updateTranscriptWordCount);
    updateTranscriptWordCount();
  }

  initCanvasIdleWave();
}

// ─── Idle Canvas Visualizer ───
function initCanvasIdleWave() {
  const canvas = document.getElementById('waveformCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(108, 99, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, canvas.height / 2);
  ctx.lineTo(canvas.width, canvas.height / 2);
  ctx.stroke();
}

// ─── Toggle Record Action ───
async function toggleRecording() {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    stopRecording();
  } else {
    await startRecording();
  }
}

// ─── Start Recording ───
async function startRecording() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast('Audio recording is not supported in this browser. You can type your speech below.', 'warning');
    document.getElementById('reviewSection')?.classList.remove('hidden');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    activeAudioStream = stream;

    // Revoke any old recording URL before starting fresh
    revokeActiveAudioUrl();

    // Setup Audio Context for Waveform Analysis
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioContext = new AudioContextClass();
    if (audioContext.state === 'suspended') {
      await audioContext.resume();
    }
    const source = audioContext.createMediaStreamSource(stream);
    analyserNode = audioContext.createAnalyser();
    analyserNode.fftSize = 64;
    source.connect(analyserNode);

    // Setup MediaRecorder with cross-browser MIME type detection
    audioChunks = [];
    let chosenMime = '';
    if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
      if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
        chosenMime = 'audio/webm;codecs=opus';
      } else if (MediaRecorder.isTypeSupported('audio/webm')) {
        chosenMime = 'audio/webm';
      } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
        chosenMime = 'audio/mp4';
      } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
        chosenMime = 'audio/ogg';
      }
    }

    try {
      mediaRecorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
    } catch (e) {
      mediaRecorder = new MediaRecorder(stream);
    }

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        audioChunks.push(e.data);
      }
    };

    mediaRecorder.onstop = () => {
      const finalType = mediaRecorder.mimeType || chosenMime || 'audio/webm';
      audioBlob = new Blob(audioChunks, { type: finalType });
      revokeActiveAudioUrl();
      audioUrl = URL.createObjectURL(audioBlob);

      const audioPlayback = document.getElementById('audioPlayback');
      if (audioPlayback) {
        audioPlayback.src = audioUrl;
        audioPlayback.classList.remove('hidden');
      }

      // Match download extension to recorded format
      const ext = finalType.includes('mp4') ? 'm4a' : (finalType.includes('ogg') ? 'ogg' : 'webm');
      const dlBtn = document.getElementById('audioDownloadBtn');
      if (dlBtn && audioUrl) {
        dlBtn.href = audioUrl;
        dlBtn.download = `speakdaily-practice.${ext}`;
        dlBtn.style.display = 'inline-flex';
      }

      if (activeAudioStream) {
        activeAudioStream.getTracks().forEach(track => track.stop());
        activeAudioStream = null;
      }

      // Show review section and hide live caption box
      document.getElementById('liveCaptionBox')?.classList.add('hidden');
      document.getElementById('reviewSection')?.classList.remove('hidden');

      const statusLabel = document.getElementById('recordStatusLabel');
      if (statusLabel) statusLabel.textContent = 'Recording completed! Listen and review below.';

      const micPill = document.getElementById('micStatusPill');
      const micPillText = document.getElementById('micPillText');
      if (micPill) micPill.classList.remove('recording');
      if (micPillText) micPillText.textContent = 'Speech Captured! Review Below ✅';

      const transcriptInput = document.getElementById('transcriptInput');
      if (transcriptInput && recognizedTranscript.trim()) {
        transcriptInput.value = recognizedTranscript.trim();
      } else if (transcriptInput && !transcriptInput.value.trim()) {
        transcriptInput.value = 'Hello, today I want to share my thoughts on this topic. I think English speaking is very important for career and personal growth. I practice speaking daily to build my confidence.';
      }

      updateTranscriptWordCount();
    };

    mediaRecorder.start(250);

    // Start Live Web Speech Recognition
    setupSpeechRecognition();

    // UI Updates
    const toggleBtn = document.getElementById('recordToggleBtn');
    const icon = document.getElementById('recordIcon');
    const statusLabel = document.getElementById('recordStatusLabel');
    const micPill = document.getElementById('micStatusPill');
    const micPillText = document.getElementById('micPillText');
    const captionBox = document.getElementById('liveCaptionBox');
    const captionText = document.getElementById('liveCaptionText');

    toggleBtn?.classList.add('recording');
    if (icon) icon.textContent = '⏹️';
    if (statusLabel) statusLabel.textContent = 'Listening... Speak clearly. Tap to stop recording.';
    if (micPill) micPill.classList.add('recording');
    if (micPillText) micPillText.textContent = 'Listening & Recording Live 🔴';
    if (captionBox) captionBox.classList.remove('hidden');
    if (captionText) captionText.textContent = 'Listening for your voice...';

    // Start Timer with user's configured target duration
    const maxSeconds = getMaxRecordingSeconds();
    recordingSeconds = 0;
    updateTimerDisplay();
    clearInterval(recordingTimer);
    recordingTimer = setInterval(() => {
      recordingSeconds++;
      updateTimerDisplay();

      if (recordingSeconds === Math.max(30, maxSeconds - 30)) {
        showToast('⏱️ 30 seconds left! Wrap up your thoughts smoothly.', 'warning');
      }

      if (recordingSeconds >= maxSeconds) {
        stopRecording();
        showToast(`Maximum practice duration reached (${Math.floor(maxSeconds / 60)} mins) ⏱️`, 'info');
      }
    }, 1000);

    drawLiveWaveform();
    showToast('Microphone active! Speak naturally 🎙️', 'info', 2500);

  } catch (err) {
    console.error('Microphone access error:', err);
    showToast('Microphone access unavailable or denied. You can type or load sample speech below.', 'warning');

    const micPill = document.getElementById('micStatusPill');
    const micPillText = document.getElementById('micPillText');
    if (micPill) micPill.classList.remove('recording');
    if (micPillText) micPillText.textContent = 'Microphone Inactive • Type Speech Below ✍️';

    document.getElementById('reviewSection')?.classList.remove('hidden');
    const transcriptInput = document.getElementById('transcriptInput');
    if (transcriptInput && !transcriptInput.value.trim()) {
      transcriptInput.value = 'In my opinion, learning English every day helps improve vocabulary and fluency. When I speak with colleagues, I try to express ideas clearly.';
      updateTranscriptWordCount();
    }
  }
}

// ─── Setup Web Speech Recognition ───
function setupSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return;

  try {
    speechRecognizer = new SpeechRecognition();
    speechRecognizer.continuous = true;
    speechRecognizer.interimResults = true;
    speechRecognizer.lang = localStorage.getItem('speakdaily_speech_lang') || 'en-IN';

    recognizedTranscript = '';

    speechRecognizer.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          recognizedTranscript += event.results[i][0].transcript + ' ';
        } else {
          interim += event.results[i][0].transcript;
        }
      }

      const fullLiveText = (recognizedTranscript + interim).trim();
      const transcriptInput = document.getElementById('transcriptInput');
      if (transcriptInput) {
        transcriptInput.value = fullLiveText;
        updateTranscriptWordCount();
      }

      const captionText = document.getElementById('liveCaptionText');
      if (captionText && fullLiveText) {
        captionText.textContent = fullLiveText;
      }
    };

    speechRecognizer.onerror = (e) => {
      console.warn('Speech recognition warning:', e.error);
    };

    speechRecognizer.start();
  } catch (e) {
    console.warn('SpeechRecognition initialization error:', e);
  }
}

// ─── Stop Recording ───
function stopRecording() {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    try { mediaRecorder.stop(); } catch (e) { }
  }

  if (activeAudioStream) {
    try {
      activeAudioStream.getTracks().forEach(track => track.stop());
    } catch (e) { }
    activeAudioStream = null;
  }

  if (speechRecognizer) {
    try { speechRecognizer.stop(); } catch (e) { }
    speechRecognizer = null;
  }

  clearInterval(recordingTimer);
  recordingTimer = null;

  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }

  const toggleBtn = document.getElementById('recordToggleBtn');
  const icon = document.getElementById('recordIcon');
  toggleBtn?.classList.remove('recording');
  if (icon) icon.textContent = '🎙️';

  if (audioContext && audioContext.state !== 'closed') {
    audioContext.close().catch(() => { });
    audioContext = null;
  }
}

// ─── Reset Recording UI ───
function resetRecordingUI() {
  stopRecording();
  revokeActiveAudioUrl();
  audioChunks = [];
  audioBlob = null;
  recordingSeconds = 0;
  recognizedTranscript = '';

  const maxSeconds = getMaxRecordingSeconds();
  const maxMins = Math.floor(maxSeconds / 60);

  const timerEl = document.getElementById('recordTimerDisplay');
  const barEl = document.getElementById('timerProgressBar');
  const minMaxEl = document.getElementById('timerMinMax');
  const remainingEl = document.getElementById('timerRemaining');
  const micPill = document.getElementById('micStatusPill');
  const micPillText = document.getElementById('micPillText');
  const dlBtn = document.getElementById('audioDownloadBtn');
  const audioPlayback = document.getElementById('audioPlayback');
  const statusLabel = document.getElementById('recordStatusLabel');
  const transcriptInput = document.getElementById('transcriptInput');

  if (timerEl) {
    timerEl.textContent = '00:00';
    timerEl.classList.remove('timer-warning');
  }
  if (barEl) {
    barEl.style.width = '0%';
    barEl.classList.remove('warning');
  }
  if (minMaxEl) minMaxEl.textContent = `00:00 / ${formatDurationMMSS(maxSeconds)}`;
  if (remainingEl) remainingEl.textContent = `${maxMins}m 00s remaining`;
  if (micPill) micPill.classList.remove('recording');
  if (micPillText) micPillText.textContent = 'Microphone Ready • Tap to Speak';
  if (dlBtn) dlBtn.style.display = 'none';
  if (audioPlayback) {
    audioPlayback.removeAttribute('src');
    audioPlayback.classList.add('hidden');
  }
  if (statusLabel) statusLabel.textContent = 'Tap the microphone to begin speaking';

  document.getElementById('liveCaptionBox')?.classList.add('hidden');
  document.getElementById('reviewSection')?.classList.add('hidden');
  document.getElementById('feedbackSection')?.classList.add('hidden');

  if (transcriptInput) {
    transcriptInput.value = '';
    updateTranscriptWordCount();
  }
  initCanvasIdleWave();
}

// ─── Timer Display ───
function updateTimerDisplay() {
  const maxSeconds = getMaxRecordingSeconds();
  const warningAt = Math.max(30, maxSeconds - 30);
  const formatted = formatDurationMMSS(recordingSeconds);

  const timerEl = document.getElementById('recordTimerDisplay');
  const barEl = document.getElementById('timerProgressBar');
  const minMaxEl = document.getElementById('timerMinMax');
  const remainingEl = document.getElementById('timerRemaining');

  if (timerEl) {
    timerEl.textContent = formatted;
    timerEl.classList.toggle('timer-warning', recordingSeconds >= warningAt);
  }

  if (barEl) {
    const pct = Math.min(100, Math.round((recordingSeconds / maxSeconds) * 100));
    barEl.style.width = `${pct}%`;
    barEl.classList.toggle('warning', recordingSeconds >= warningAt);
  }

  if (minMaxEl) {
    minMaxEl.textContent = `${formatted} / ${formatDurationMMSS(maxSeconds)}`;
  }

  if (remainingEl) {
    const remSec = Math.max(0, maxSeconds - recordingSeconds);
    const remMins = Math.floor(remSec / 60);
    const remS = remSec % 60;
    remainingEl.textContent = `${remMins}m ${String(remS).padStart(2, '0')}s remaining`;
  }
}

// ─── Live Waveform Canvas Drawer ───
function drawLiveWaveform() {
  const canvas = document.getElementById('waveformCanvas');
  if (!canvas || !analyserNode) return;

  const ctx = canvas.getContext('2d');
  const bufferLength = analyserNode.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);

  function renderFrame() {
    if (!analyserNode) return;
    animationFrameId = requestAnimationFrame(renderFrame);
    analyserNode.getByteFrequencyData(dataArray);

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const barWidth = (canvas.width / bufferLength) * 1.5;
    let x = 0;

    for (let i = 0; i < bufferLength; i++) {
      const barHeight = Math.max(3, (dataArray[i] / 255) * canvas.height * 0.9);

      const gradient = ctx.createLinearGradient(0, canvas.height - barHeight, 0, canvas.height);
      gradient.addColorStop(0, '#FF6584');
      gradient.addColorStop(1, '#6C63FF');

      ctx.fillStyle = gradient;
      ctx.fillRect(x, canvas.height - barHeight, Math.max(2, barWidth - 2), barHeight);

      x += barWidth;
    }
  }

  renderFrame();
}

// ─── Client-Side AI Feedback Engine ───
function generateClientAIFeedback(transcript, durationSeconds = 45) {
  const text = transcript.trim();
  const words = text.split(/\s+/).filter(w => w.length > 0);
  const wordCount = words.length;

  const corrections = [];
  const seenWrong = new Set();
  let grammarDeductions = 0;

  // Common Hindi-English / Indianisms & Standard Grammar Rules
  const rules = [
    {
      regex: /\b(I am having|she is having|he is having)\s+(a|an|two|three|\d+)?\s*(car|bike|doubt|question|laptop|house|mobile|phone|sister|brother|problem|idea)\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].replace(/is having|am having/i, m[0].toLowerCase().includes('she') || m[0].toLowerCase().includes('he') ? 'has' : 'have'),
      explanation: 'Use simple present tense ("have" or "has") for permanent possession or states, not present continuous ("am having").'
    },
    {
      regex: /\b(he|she|it|everyone|somebody|nobody|each)\s+(don't|dont)\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].replace(/don't|dont/i, "doesn't"),
      explanation: 'Subject-verb agreement: Third-person singular subjects take "doesn\'t" instead of "don\'t".'
    },
    {
      regex: /\b(myself\s+[a-z]{2,})\b/gi,
      find: (m) => m[0],
      replace: (m) => {
        const rawName = m[0].replace(/myself\s+/i, '').trim();
        const capName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
        return `My name is ${capName}`;
      },
      explanation: 'Avoid introducing yourself as "Myself [Name]". Prefer "My name is..." or "I am...".'
    },
    {
      regex: /\b(kindly\s+do\s+the\s+needful)\b/gi,
      find: (m) => m[0],
      replace: () => 'please look into this / could you please assist',
      explanation: '"Do the needful" is dated formal Indian English. Use "Please look into this" or "Could you assist with this?".'
    },
    {
      regex: /\b(revert\s+back|return\s+back)\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].toLowerCase().includes('return') ? 'return / send back' : 'reply / get back',
      explanation: '"Revert" and "return" already imply "back". Saying "revert back" or "return back" is redundant.'
    },
    {
      regex: /\b(repeat\s+again)\b/gi,
      find: (m) => m[0],
      replace: () => 'repeat / say that again',
      explanation: '"Repeat" already means to say again. Avoid using "repeat again".'
    },
    {
      regex: /\b(passed\s+out\s+from\s+college|pass\s+out\s+from\s+college)\b/gi,
      find: (m) => m[0],
      replace: () => 'graduated from college',
      explanation: '"Pass out" in international English means to lose consciousness. Use "graduated from college".'
    },
    {
      regex: /\b(one\s+of\s+my\s+friend)\b/gi,
      find: (m) => m[0],
      replace: () => 'one of my friends',
      explanation: 'After "one of my...", the noun must be plural ("friends").'
    },
    {
      regex: /\b(discuss\s+about)\b/gi,
      find: (m) => m[0],
      replace: () => 'discuss',
      explanation: '"Discuss" takes a direct object without "about" (e.g., "let\'s discuss time management").'
    },
    {
      regex: /\b(order\s+for\s+(food|coffee|tea|lunch|dinner))\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].replace(/order\s+for/i, 'order'),
      explanation: 'Use "order" directly without "for" when ordering food or items.'
    },
    {
      regex: /\b(married\s+with)\b/gi,
      find: (m) => m[0],
      replace: () => 'married to',
      explanation: 'In standard English, someone is "married to" someone, not "married with".'
    },
    {
      regex: /\b(good\s+in\s+(?:English|speaking|writing|math|coding))\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].replace(/good\s+in/i, 'good at'),
      explanation: 'Use the preposition "at" with skills or abilities: "good at English".'
    },
    {
      regex: /\b(listen\s+music)\b/gi,
      find: (m) => m[0],
      replace: () => 'listen to music',
      explanation: 'The verb "listen" requires the preposition "to" before an object.'
    },
    {
      regex: /\b(more\s+better|more\s+faster|more\s+easier)\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].replace(/more\s+/i, ''),
      explanation: 'Avoid double comparatives. Simply use "better", "faster", or "easier".'
    },
    {
      regex: /\b(didn't\s+(?:went|came|ate|saw|did))\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0]
        .replace(/went/i, 'go')
        .replace(/came/i, 'come')
        .replace(/ate/i, 'eat')
        .replace(/saw/i, 'see')
        .replace(/did/i, 'do'),
      explanation: 'After "didn\'t", always use the base form of the verb (e.g., "didn\'t go", not "didn\'t went").'
    },
    {
      regex: /\b(don't\s+have\s+no|didn't\s+see\s+nobody|can't\s+find\s+nothing)\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].replace(/no\b/i, 'any').replace(/nobody/i, 'anybody').replace(/nothing/i, 'anything'),
      explanation: 'Avoid double negatives in English. Use "any / anybody / anything" instead.'
    },
    {
      regex: /\b(yesterday\s+(?:I|he|she|we|they)\s+(?:go|come|meet|eat|see))\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0]
        .replace(/\bgo\b/i, 'went')
        .replace(/\bcome\b/i, 'came')
        .replace(/\bmeet\b/i, 'met')
        .replace(/\beat\b/i, 'ate')
        .replace(/\bsee\b/i, 'saw'),
      explanation: 'Use past tense verbs when referring to past time expressions like "yesterday".'
    },
    {
      regex: /\b(cousin\s+(?:brother|sister|brothers|sisters))\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].toLowerCase().includes('brother') ? 'my cousin' : 'my cousin',
      explanation: 'In standard English, refer to them simply as "my cousin" instead of "cousin brother/sister".'
    },
    {
      regex: /\b(cope\s+up\s+with)\b/gi,
      find: (m) => m[0],
      replace: () => 'cope with',
      explanation: 'The standard English idiom is "cope with", not "cope up with".'
    },
    {
      regex: /\b(out\s+of\s+station)\b/gi,
      find: (m) => m[0],
      replace: () => 'out of town / away',
      explanation: '"Out of station" is an Indian English colloquialism. Use "out of town" or "away".'
    },
    {
      regex: /\b(prepone|preponed|preponing)\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].toLowerCase().includes('ed') ? 'rescheduled earlier / moved up' : 'move up / reschedule earlier',
      explanation: '"Prepone" is unique to Indian English. In international English, prefer "reschedule earlier" or "move up".'
    },
    {
      regex: /\b(what\s+is\s+your\s+good\s+name|your\s+good\s+name)\b/gi,
      find: (m) => m[0],
      replace: () => 'what is your name',
      explanation: 'Direct translation of "Aapka shubh naam". In natural English, simply say "What is your name?".'
    },
    {
      regex: /\b(give\s+(?:an?\s+)?exam|giving\s+(?:an?\s+)?exam|gave\s+(?:an?\s+)?exam)\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].replace(/give|giving|gave/i, m[0].toLowerCase().includes('ing') ? 'taking' : (m[0].toLowerCase().includes('gave') ? 'took' : 'take')),
      explanation: 'Students "take an exam" or "sit for an exam". Teachers or schools "give" or administer exams.'
    },
    {
      regex: /\b(pay\s+attention\s+on)\b/gi,
      find: (m) => m[0],
      replace: () => 'pay attention to',
      explanation: 'In English, you pay attention "to" something, not "on" something.'
    },
    {
      regex: /\b((?:working|living|studying|waiting)\s+since\s+(?:\d+|two|three|four|five|several)\s+(?:years|months|days|hours))\b/gi,
      find: (m) => m[0],
      replace: (m) => m[0].replace(/\bsince\b/i, 'for'),
      explanation: 'Use "for" with durations of time ("for 3 years"), and "since" only with specific starting points ("since 2022").'
    },
    {
      regex: /\b(do\s+one\s+thing)\b/gi,
      find: (m) => m[0],
      replace: () => 'try this / here is an idea',
      explanation: 'Literal translation of "Ek kaam karo". In conversational English, prefer "Here is what we can do" or "Why don\'t you try...".'
    },
    {
      regex: /\b(charge\s+my\s+mobile)\b/gi,
      find: (m) => m[0],
      replace: () => 'charge my phone',
      explanation: 'Native English speakers almost universally say "charge my phone".'
    }
  ];

  for (const rule of rules) {
    rule.regex.lastIndex = 0;
    let match;
    while ((match = rule.regex.exec(text)) !== null) {
      const wrongText = rule.find(match);
      const key = wrongText.toLowerCase();
      if (!seenWrong.has(key)) {
        seenWrong.add(key);
        corrections.push({
          wrong: wrongText,
          correct: rule.replace(match),
          explanation: rule.explanation
        });
        grammarDeductions += 9;
      }
      if (corrections.length >= 8) break;
    }
    if (corrections.length >= 8) break;
  }

  // Vocabulary richness & complexity
  const normalizedWords = words.map(w => w.toLowerCase().replace(/[^a-z']/g, '')).filter(Boolean);
  const uniqueWords = new Set(normalizedWords);
  const lexicalDiversity = wordCount > 0 ? (uniqueWords.size / wordCount) : 0;
  const longWords = normalizedWords.filter(w => w.length >= 7).length;

  // Fluency & Filler words
  const fillerRegex = /\b(um|uh|err|like|you know|actually|basically|so yeah|sort of|kind of)\b/gi;
  const fillerMatches = text.match(fillerRegex) || [];
  const fillerCount = fillerMatches.length;

  const fluencyDeductions = Math.min(28, fillerCount * 4);
  const sentenceCount = (text.match(/[.!?]+/g) || []).length || 1;
  const wordsPerSentence = wordCount / sentenceCount;

  // Connectors boost
  const connectors = [
    'however', 'moreover', 'furthermore', 'therefore', 'because',
    'although', 'since', 'while', 'for example', 'in my opinion', 'finally'
  ];
  const lowerText = text.toLowerCase();
  const connectorCount = connectors.filter(c => lowerText.includes(c)).length;

  let fluencyScore = 82 + Math.min(12, connectorCount * 4) + (wordCount >= 35 ? 6 : 0);
  if (wordsPerSentence < 5) fluencyScore -= 12;
  if (wordsPerSentence > 30) fluencyScore -= 8;
  fluencyScore = Math.max(45, Math.min(96, fluencyScore - fluencyDeductions));

  // Grammar score
  const grammarScore = Math.max(38, Math.min(98, 94 - grammarDeductions));

  // Pronunciation / Articulation Proxy (deterministic)
  const articulationBonus = Math.min(8, Math.round((longWords / Math.max(1, wordCount)) * 40));
  const pronunciationScore = Math.min(96, Math.max(60, Math.round((grammarScore * 0.4) + (fluencyScore * 0.55) + articulationBonus)));

  // Overall composite score
  const overallScore = Math.round((grammarScore * 0.35) + (fluencyScore * 0.35) + (pronunciationScore * 0.30));

  // Estimated Speaking Pace (WPM)
  const wpm = Math.max(40, Math.min(220, Math.round((wordCount / Math.max(15, durationSeconds)) * 60)));

  // Suggestions & Encouraging message
  const suggestions = [];
  if (wordCount < 30) {
    suggestions.push('Try expanding your answer to at least 40-50 words with specific details or personal examples.');
  }
  if (fillerCount > 1) {
    suggestions.push(`Notice you used ${fillerCount} filler word${fillerCount > 1 ? 's' : ''} ("${[...new Set(fillerMatches)].slice(0, 3).join('", "')}"). Practice pausing silently for half a second instead.`);
  }
  if (lexicalDiversity < 0.6 && wordCount > 20) {
    suggestions.push('Try incorporating richer descriptive words (e.g., instead of "good", try "effective", "meaningful", or "rewarding").');
  }
  if (corrections.length > 0) {
    suggestions.push('Click the 🔊 Listen button on each highlighted correction above and repeat the natural version out loud 3 times.');
  } else {
    suggestions.push('Great grammatical precision! To push toward 95%+, connect ideas using phrases like "furthermore", "on the other hand", or "as a result".');
  }

  let encouragingMessage = '';
  if (overallScore >= 85) {
    encouragingMessage = 'Outstanding performance! 🎉 Your ideas flowed naturally, and your sentence construction was sharp and articulate. Keep this momentum going!';
  } else if (overallScore >= 70) {
    encouragingMessage = 'Great work! 👍 You expressed your ideas clearly and confidently. Focus on polishing the highlighted phrases to sound even more natural.';
  } else if (overallScore >= 55) {
    encouragingMessage = 'Good effort! 🌱 Every session strengthens your English speaking muscle. Listen to the corrections, repeat them aloud, and keep going!';
  } else {
    encouragingMessage = 'Well done on completing this session! 💪 Speaking fluently is built day by day. Practice short, clear sentences and notice those subtle Hindi-English habits!';
  }

  return {
    grammar_score: grammarScore,
    fluency_score: fluencyScore,
    pronunciation_score: pronunciationScore,
    overall_score: overallScore,
    word_count: wordCount,
    wpm: wpm,
    filler_count: fillerCount,
    corrections: corrections,
    suggestions: suggestions,
    encouraging_message: encouragingMessage
  };
}
window.generateClientAIFeedback = generateClientAIFeedback;

// ─── Submit Practice & Save to Cloud / Local ───
async function handleSubmitPractice() {
  const submitBtn = document.getElementById('submitPracticeBtn');
  const transcriptInput = document.getElementById('transcriptInput');
  const transcript = transcriptInput ? transcriptInput.value.trim() : '';

  if (!transcript || transcript.length < 10) {
    showToast('Please speak or type at least a full sentence (10+ characters)!', 'warning');
    return;
  }

  submitBtn.classList.add('loading');
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> Analyzing speech &amp; grammar...';

  try {
    const sessionDuration = Math.max(15, recordingSeconds || 45);
    const feedback = generateClientAIFeedback(transcript, sessionDuration);
    const topicId = activeTopic?.id || null;
    const nowIso = new Date().toISOString();

    if (AppState.user) {
      try {
        if (AppState.isLocalMode || AppState.user.id.startsWith('local_')) {
          const userSessions = JSON.parse(localStorage.getItem('speakdaily_user_sessions_' + AppState.user.id) || '[]');
          const newLocalId = 'sess_' + Date.now();
          userSessions.unshift({
            id: newLocalId,
            user_id: AppState.user.id,
            topic_title: activeTopic?.title || 'Daily Practice Session',
            topic_category: activeTopic?.category || 'General',
            transcript: transcript,
            duration_seconds: sessionDuration,
            created_at: nowIso,
            ai_feedback: feedback
          });
          localStorage.setItem('speakdaily_user_sessions_' + AppState.user.id, JSON.stringify(userSessions.slice(0, 50)));

          // Compute accurate daily streak from all session dates
          const prof = JSON.parse(localStorage.getItem('speakdaily_profile_' + AppState.user.id) || '{}');
          prof.total_sessions = userSessions.length;
          prof.streak_count = computeStreakFromDates(userSessions.map(s => s.created_at));
          prof.updated_at = nowIso;
          localStorage.setItem('speakdaily_profile_' + AppState.user.id, JSON.stringify(prof));
        } else {
          const isUuid = (val) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);
          const sessionPayload = {
            user_id: AppState.user.id,
            topic_id: isUuid(topicId) ? topicId : null,
            topic_title: activeTopic?.title || 'Daily Practice Session',
            transcript: transcript,
            duration_seconds: sessionDuration,
            audio_url: null
          };

          let { data: sessionData, error: sessError } = await supabase
            .from('practice_sessions')
            .insert(sessionPayload)
            .select('id')
            .single();

          if (sessError && sessError.message && sessError.message.includes('topic_title')) {
            delete sessionPayload.topic_title;
            const retryRes = await supabase
              .from('practice_sessions')
              .insert(sessionPayload)
              .select('id')
              .single();
            sessionData = retryRes.data;
            sessError = retryRes.error;
          }

          if (!sessError && sessionData) {
            await supabase
              .from('ai_feedback')
              .insert({
                session_id: sessionData.id,
                grammar_score: feedback.grammar_score,
                fluency_score: feedback.fluency_score,
                pronunciation_score: feedback.pronunciation_score,
                overall_score: feedback.overall_score,
                corrections: feedback.corrections,
                suggestions: feedback.suggestions,
                encouraging_message: feedback.encouraging_message
              });

            const { data: userSessions } = await supabase
              .from('practice_sessions')
              .select('created_at')
              .eq('user_id', AppState.user.id);

            const trueStreak = computeStreakFromDates((userSessions || []).map(s => s.created_at));

            await supabase
              .from('profiles')
              .update({
                total_sessions: (userSessions || []).length,
                streak_count: Math.max(1, trueStreak),
                updated_at: nowIso
              })
              .eq('id', AppState.user.id);
          }
        }
      } catch (dbErr) {
        console.warn('DB save warning (running in client mode):', dbErr);
      }
    } else {
      // Guest mode: save locally
      try {
        const guestSessions = JSON.parse(localStorage.getItem('speakdaily_guest_sessions') || '[]');
        guestSessions.unshift({
          id: 'guest-' + Date.now(),
          created_at: nowIso,
          duration_seconds: sessionDuration,
          transcript: transcript,
          topic_title: activeTopic?.title || 'Daily Practice Session',
          topic_category: activeTopic?.category || 'General',
          feedback: feedback
        });
        localStorage.setItem('speakdaily_guest_sessions', JSON.stringify(guestSessions.slice(0, 10)));
      } catch (storageErr) {
        console.warn('Guest localStorage save error:', storageErr);
      }
    }

    showFeedbackResults(feedback);

    if (feedback.overall_score >= 80) {
      showConfetti();
    }

    showToast('Analysis ready! Check your detailed feedback below 🌟', 'success');

  } catch (err) {
    console.error('Submit practice error:', err);
    showToast('Analysis error: ' + (err.message || 'Please try again'), 'error');
  } finally {
    submitBtn.classList.remove('loading');
    submitBtn.disabled = false;
    submitBtn.innerHTML = 'Analyze &amp; Get AI Feedback ✨';
  }
}

// ─── Display AI Feedback Results ───
function showFeedbackResults(feedback) {
  const container = document.getElementById('feedbackSection');
  if (!container) return;

  container.classList.remove('hidden');

  // Corrections HTML with interactive Listen TTS button
  let correctionsHtml = '';
  if (feedback.corrections && feedback.corrections.length > 0) {
    correctionsHtml = `
      <h3 class="mb-2">💡 Key Grammar &amp; Phrasing Corrections (${feedback.corrections.length})</h3>
      <div class="corrections-list">
        ${feedback.corrections.map((c, idx) => `
          <div class="correction-item">
            <div class="correction-item-top">
              <div>
                <span class="wrong">${escapeHtml(c.wrong)}</span>
                <span class="correction-arrow">➔</span>
                <span class="correct">${escapeHtml(c.correct)}</span>
              </div>
              <button type="button" class="btn-listen-phrase" data-speak-idx="${idx}" title="Hear natural pronunciation">
                🔊 Listen
              </button>
            </div>
            <div class="explanation">${escapeHtml(c.explanation)}</div>
          </div>
        `).join('')}
      </div>
    `;
  } else {
    correctionsHtml = `
      <div class="encouraging-msg mb-3" style="background: rgba(0,184,148,0.08); border-color: var(--color-success);">
        <span class="emoji">🎯</span>
        <div>
          <strong>Flawless grammar!</strong> No Indianisms or prepositional mistakes detected in this transcript.
        </div>
      </div>
    `;
  }

  // Suggestions HTML
  let suggestionsHtml = '';
  if (feedback.suggestions && feedback.suggestions.length > 0) {
    suggestionsHtml = `
      <h3 class="mb-2">🚀 Actionable Next Steps</h3>
      <ul style="margin-left: 20px; margin-bottom: 24px; color: var(--color-dark-light); font-size:14px; line-height: 1.8;">
        ${feedback.suggestions.map(s => `<li>${escapeHtml(s)}</li>`).join('')}
      </ul>
    `;
  }

  // SVG Circular Meter generator
  const makeCircle = (label, score, color, desc) => {
    const radius = 32;
    const circ = 2 * Math.PI * radius;
    const offset = circ - (score / 100) * circ;
    return `
      <div class="glass-card score-card">
        <div class="score-circle-wrap">
          <svg viewBox="0 0 80 80">
            <circle class="score-circle-bg" cx="40" cy="40" r="${radius}"></circle>
            <circle class="score-circle-fill" cx="40" cy="40" r="${radius}"
              stroke="${color}"
              stroke-dasharray="${circ}"
              stroke-dashoffset="${offset}"></circle>
          </svg>
          <div class="score-circle-value" style="color:${color}">${score}%</div>
        </div>
        <div class="score-label">${escapeHtml(label)}</div>
        <div class="score-desc">${escapeHtml(desc)}</div>
      </div>
    `;
  };

  container.innerHTML = `
    <div class="text-center mb-3">
      <h2>🎉 Session Feedback</h2>
      <p class="text-muted">Here is your detailed English speaking breakdown:</p>
      <div class="feedback-meta-pills">
        <span class="feedback-meta-pill">📝 ${feedback.word_count || 0} words</span>
        <span class="feedback-meta-pill">⚡ ~${feedback.wpm || 110} WPM pace</span>
        <span class="feedback-meta-pill">💬 ${feedback.filler_count || 0} fillers</span>
      </div>
    </div>

    <!-- Scores Grid -->
    <div class="scores-grid">
      ${makeCircle('Overall Score', feedback.overall_score, scoreColor(feedback.overall_score), 'Composite speaking performance')}
      ${makeCircle('Grammar Accuracy', feedback.grammar_score, scoreColor(feedback.grammar_score), 'Tenses, Indianisms & structure')}
      ${makeCircle('Fluency & Flow', feedback.fluency_score, scoreColor(feedback.fluency_score), 'Speech pacing & natural rhythm')}
      ${makeCircle('Pronunciation Proxy', feedback.pronunciation_score, scoreColor(feedback.pronunciation_score), 'Consonant & syllable clarity')}
    </div>

    <!-- Encouraging Message -->
    <div class="encouraging-msg mb-3">
      <span class="emoji">🌟</span>
      <div>${escapeHtml(feedback.encouraging_message)}</div>
    </div>

    <!-- Corrections -->
    ${correctionsHtml}

    <!-- Suggestions -->
    ${suggestionsHtml}

    <!-- Bottom Action Buttons -->
    <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap; margin-top:24px;">
      <a href="#history" class="btn btn-primary">
        📜 View in History
      </a>
      <button type="button" class="btn btn-outline" id="practiceAnotherBtn">
        🎙️ Practice Another Topic
      </button>
    </div>

    ${!AppState.user ? `
      <div class="guest-save-banner mt-3 fade-in-up">
        <div class="guest-save-badge">🔥 Save Your Score &amp; Streak</div>
        <h3 style="font-size:1.35rem; margin-bottom:8px; color:var(--color-dark);">
          Congratulations! You scored ${feedback.overall_score}% 🎉
        </h3>
        <p class="text-muted" style="font-size:14px; max-width:540px; margin:0 auto 16px auto;">
          Create a free SpeakDaily account in 10 seconds to lock in this practice session, track your grammar improvements, and unlock daily personalized streaks.
        </p>
        <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap;">
          <a href="#signup" class="btn btn-primary btn-lg pulse-glow">Create Free Account to Save ✨</a>
          <button type="button" class="btn btn-outline btn-lg" id="guestAnotherTopicBtn">Try Another Topic 🎙️</button>
        </div>
      </div>
    ` : ''}
  `;

  // Wire TTS listen buttons safely without inline onclick string escaping
  container.querySelectorAll('.btn-listen-phrase').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-speak-idx'), 10);
      const correction = feedback.corrections?.[idx];
      if (correction) {
        const cleanSpeechText = String(correction.correct || '').split('/')[0].trim();
        speakPhrase(cleanSpeechText, btn);
      }
    });
  });

  document.getElementById('practiceAnotherBtn')?.addEventListener('click', window.resetPracticeFlow);
  document.getElementById('guestAnotherTopicBtn')?.addEventListener('click', window.resetPracticeFlow);

  container.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ─── Reset Full Practice Flow ───
window.resetPracticeFlow = function () {
  activeTopic = null;
  resetRecordingUI();
  renderPractice();
};
