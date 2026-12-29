(() => {
  'use strict';

  // International Morse Code (ITU-R M.1677-1)
  const MORSE_MAP = {
    A: '.-',    B: '-...',  C: '-.-.',  D: '-..',   E: '.',
    F: '..-.',  G: '--.',   H: '....',  I: '..',    J: '.---',
    K: '-.-',   L: '.-..',  M: '--',    N: '-.',    O: '---',
    P: '.--.',  Q: '--.-',  R: '.-.',   S: '...',   T: '-',
    U: '..-',   V: '...-',  W: '.--',   X: '-..-',  Y: '-.--',
    Z: '--..',
    0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
    5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
    '.': '.-.-.-', ',': '--..--', ':': '---...', '?': '..--..',
    "'": '.----.', '-': '-....-', '/': '-..-.',  '(': '-.--.',
    ')': '-.--.-', '"': '.-..-.', '=': '-...-',  '+': '.-.-.',
    '@': '.--.-.'
  };

  // Vietnamese combining diacritics -> Telex (automatic, hidden from user)
  const TONE_MARKS = {
    '\u0301': 'S',
    '\u0300': 'F',
    '\u0309': 'R',
    '\u0303': 'X',
    '\u0323': 'J'
  };

  const SHAPE_MARKS = {
    '\u0306': { A: 'AW' },
    '\u0302': { A: 'AA', E: 'EE', O: 'OO' },
    '\u031B': { O: 'OW', U: 'UW' }
  };

  // Sample phrases for random listening practice
  const SAMPLE_PHRASES = [
    'Xin chào',
    'Cảm ơn',
    'Hẹn gặp lại',
    'Chúc ngủ ngon',
    'Việt Nam',
    'Hòa bình',
    'Tình bạn',
    'Cố lên',
    'Khỏe không',
    'An toàn',
    'Bình minh',
    'Cầu vồng',
    'Mùa xuân',
    'Đoàn kết',
    'Tiếng Việt',
    'SOS',
    'HELLO',
    'Chào buổi sáng',
    'Đi học',
    'Yêu thương',
    'Tự tin',
    'Kiên trì',
    'Hạnh phúc',
    'Thành công',
    'Tạm biệt'
  ];

  // Fixed optimal audio defaults (no extra config needed)
  const FIXED_FREQ = 600;
  const FIXED_WAVE = 'sine';
  const FIXED_VOL = 0.85;

  // DOM references
  const inputArea = document.getElementById('input-area');
  const btnRandom = document.getElementById('btn-random');
  const practiceLabel = document.getElementById('practice-label');
  const practiceIcon = document.getElementById('practice-icon');
  const HEADPHONE_ICON_HTML = practiceIcon.innerHTML;
  const NEXT_ICON_HTML = '<polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>';
  const btnReveal = document.getElementById('btn-reveal');
  const textInput = document.getElementById('text-input');
  const btnClear = document.getElementById('btn-clear');
  const speedBtns = Array.from(document.querySelectorAll('.speed-btn'));
  const btnPlay = document.getElementById('btn-play');
  const playLabel = document.getElementById('play-label');
  const playIconPath = document.getElementById('play-icon-path');
  const btnCopy = document.getElementById('btn-copy');
  const morseMaskNote = document.getElementById('morse-mask-note');
  const copyIconSvg = document.getElementById('copy-icon-svg');
  const copyIconWrap = copyIconSvg.parentElement;
  const COPY_ICON_HTML = copyIconSvg.innerHTML;
  const CHECK_ICON_HTML = '<polyline points="20 6 9 17 4 12"></polyline>';
  let copyIconTimer = null;
  const morseDisplay = document.getElementById('morse-display');
  const unknownHint = document.getElementById('unknown-hint');
  const signalLed = document.getElementById('signal-led');
  const progressFill = document.getElementById('progress-fill');
  const timeDisplay = document.getElementById('time-display');
  const toastEl = document.getElementById('toast');

  // State
  let currentWpm = 20;
  let currentMorseString = '';
  let currentTokens = [];
  let audioCtx = null;
  let scheduledNodes = [];
  let isPlaying = false;
  let playbackTimer = null;
  let rafId = null;
  let playbackStartCtxTime = 0;
  let playbackDuration = 0;
  let timeline = [];
  let lastActiveTokenIdx = -1;
  let toastTimer = null;
  let isAnswerHidden = false;
  let lastRandomPhrase = '';

  // --- Vietnamese -> Telex ---
  function convertSyllableToTelex(token) {
    const pre = token.replace(/đ/gi, 'DD');
    const nfd = pre.normalize('NFD');
    let out = '';
    let tone = '';

    for (let i = 0; i < nfd.length; i++) {
      const ch = nfd[i];
      if (TONE_MARKS[ch]) {
        tone += TONE_MARKS[ch];
        continue;
      }
      if (SHAPE_MARKS[ch] && out.length > 0) {
        const last = out[out.length - 1];
        const replacement = SHAPE_MARKS[ch][last];
        if (replacement) {
          out = out.slice(0, -1) + replacement;
          continue;
        }
      }
      if (/[\u0300-\u036f]/.test(ch)) {
        continue;
      }
      out += ch.toUpperCase();
    }

    return out + tone;
  }

  function toTelex(input) {
    const parts = input.split(/(\s+|[.,:?'"\-/()=+@!;&%$#*_{}\[\]\\<>~`^|]+)/);
    return parts.map((part) => {
      if (!part || /\s+/.test(part) || /^[.,:?'"\-/()=+@!;&%$#*_{}\[\]\\<>~`^|]+$/.test(part)) {
        return part;
      }
      return convertSyllableToTelex(part);
    }).join('');
  }

  // --- Encoding & UI sync ---
  function updateOutput() {
    const trimmed = textInput.value.trim();
    btnClear.hidden = textInput.value.length === 0;

    if (!trimmed) {
      currentMorseString = '';
      currentTokens = [];
      morseDisplay.innerHTML = '<span class="placeholder">Mã Morse sẽ hiện ở đây...</span>';
      unknownHint.hidden = true;
      btnPlay.disabled = true;
      btnCopy.disabled = true;
      stopPlayback();
      updateDurationPreview();
      return;
    }

    const telex = toTelex(trimmed);
    const words = telex.split(/\s+/).filter(Boolean);
    currentTokens = [];
    const morseWords = [];
    let hasUnknown = false;

    words.forEach((word, wIdx) => {
      if (wIdx > 0) {
        currentTokens.push({ isWordSep: true });
      }
      const morseChars = [];
      for (const ch of word) {
        const code = MORSE_MAP[ch];
        if (code) {
          morseChars.push(code);
          currentTokens.push({ char: ch, code, unknown: false, isWordSep: false });
        } else {
          morseChars.push('#');
          currentTokens.push({ char: ch, code: '#', unknown: true, isWordSep: false });
          hasUnknown = true;
        }
      }
      morseWords.push(morseChars.join(' '));
    });

    currentMorseString = morseWords.join(' / ');

    const frag = document.createDocumentFragment();
    currentTokens.forEach((tok, idx) => {
      if (tok.isWordSep) {
        const sep = document.createElement('span');
        sep.className = 'm-sep';
        sep.textContent = '/';
        frag.appendChild(sep);
      } else {
        const span = document.createElement('span');
        span.className = 'm-token' + (tok.unknown ? ' is-unknown' : '');
        span.textContent = tok.code;
        tok.el = span;
        frag.appendChild(span);
        const next = currentTokens[idx + 1];
        if (next && !next.isWordSep) {
          frag.appendChild(document.createTextNode(' '));
        }
      }
    });

    morseDisplay.innerHTML = '';
    morseDisplay.appendChild(frag);
    unknownHint.hidden = !hasUnknown;

    const hasPlayable = currentTokens.some((t) => !t.isWordSep && !t.unknown);
    btnPlay.disabled = !hasPlayable;
    btnCopy.disabled = !currentMorseString;

    if (isPlaying) stopPlayback();
    updateDurationPreview();
  }

  // --- Timing (ITU standard: dot = 1200 / WPM ms) ---
  function getDotSec() {
    return 1.2 / currentWpm;
  }

  function buildTimeline() {
    const dot = getDotSec();
    const events = [];
    let t = 0;

    for (let i = 0; i < currentTokens.length; i++) {
      const tok = currentTokens[i];
      if (tok.isWordSep) {
        t += dot * 4;
        continue;
      }
      if (tok.unknown) {
        continue;
      }
      for (let s = 0; s < tok.code.length; s++) {
        const dur = tok.code[s] === '-' ? dot * 3 : dot;
        events.push({ start: t, end: t + dur, tokenIdx: i });
        t += dur;
        if (s < tok.code.length - 1) t += dot;
      }
      if (currentTokens[i + 1]) t += dot * 3;
    }

    return { events, duration: t };
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function updateDurationPreview() {
    if (!isPlaying) {
      const { duration } = buildTimeline();
      timeDisplay.textContent = formatTime(duration);
    }
  }

  // --- Audio playback ---
  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function startPlayback(resumeFromUnits = 0) {
    const built = buildTimeline();
    if (built.events.length === 0) return;

    stopPlayback(true);
    ensureAudioContext();

    timeline = built.events;
    playbackDuration = built.duration;
    const dot = getDotSec();
    const resumeSec = Math.max(0, Math.min(playbackDuration, resumeFromUnits * dot));
    const startOffset = 0.02;
    const now = audioCtx.currentTime;
    playbackStartCtxTime = now + startOffset - resumeSec;
    const fade = Math.min(0.004, dot * 0.15);

    const osc = audioCtx.createOscillator();
    osc.type = FIXED_WAVE;
    osc.frequency.setValueAtTime(FIXED_FREQ, now + startOffset);

    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0, now);

    for (const ev of timeline) {
      if (ev.end <= resumeSec) continue;
      const clampedStart = Math.max(ev.start, resumeSec);
      const s = playbackStartCtxTime + clampedStart;
      const e = playbackStartCtxTime + ev.end;
      const dur = e - s;
      if (dur <= 0.001) continue;
      const actualFade = Math.min(fade, dur * 0.4);
      env.gain.setValueAtTime(0, s);
      env.gain.linearRampToValueAtTime(FIXED_VOL, s + actualFade);
      env.gain.setValueAtTime(FIXED_VOL, Math.max(s + actualFade, e - actualFade));
      env.gain.linearRampToValueAtTime(0, e);
    }

    const remainingSec = Math.max(0, playbackDuration - resumeSec);
    osc.connect(env);
    env.connect(audioCtx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + remainingSec + 0.05);
    scheduledNodes = [osc, env];

    isPlaying = true;
    btnPlay.classList.add('is-playing');
    playLabel.textContent = 'Dừng';
    playIconPath.setAttribute('d', 'M6 6h12v12H6z');

    playbackTimer = setTimeout(() => stopPlayback(), (remainingSec + startOffset) * 1000 + 80);
    renderLoop();
  }

  function stopPlayback(silent = false) {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (playbackTimer) {
      clearTimeout(playbackTimer);
      playbackTimer = null;
    }
    if (scheduledNodes.length > 0) {
      const [osc, env] = scheduledNodes;
      try {
        if (env && audioCtx) {
          const now = audioCtx.currentTime;
          env.gain.cancelScheduledValues(now);
          env.gain.setValueAtTime(0, now);
        }
        if (osc) {
          osc.stop();
          osc.disconnect();
        }
        if (env) env.disconnect();
      } catch (_) {}
      scheduledNodes = [];
    }

    isPlaying = false;
    lastActiveTokenIdx = -1;
    clearActiveHighlights();
    signalLed.classList.remove('on');

    if (!silent) {
      btnPlay.classList.remove('is-playing');
      playLabel.textContent = 'Phát';
      playIconPath.setAttribute('d', 'M8 5v14l11-7z');
      progressFill.style.width = '0%';
      updateDurationPreview();
    }
  }

  function clearActiveHighlights() {
    for (const tok of currentTokens) {
      if (tok.el) tok.el.classList.remove('is-active');
    }
  }

  function renderLoop() {
    if (!isPlaying) return;
    rafId = requestAnimationFrame(renderLoop);

    const elapsed = Math.max(0, audioCtx.currentTime - playbackStartCtxTime);
    const pct = playbackDuration > 0 ? Math.min(100, (elapsed / playbackDuration) * 100) : 0;
    progressFill.style.width = `${pct}%`;
    timeDisplay.textContent = formatTime(Math.max(0, playbackDuration - elapsed));

    let activeEv = null;
    for (const ev of timeline) {
      if (elapsed >= ev.start && elapsed <= ev.end) {
        activeEv = ev;
        break;
      }
      if (ev.start > elapsed) break;
    }

    if (activeEv) {
      signalLed.classList.add('on');
      if (lastActiveTokenIdx !== activeEv.tokenIdx) {
        clearActiveHighlights();
        const el = currentTokens[activeEv.tokenIdx]?.el;
        if (el) el.classList.add('is-active');
        lastActiveTokenIdx = activeEv.tokenIdx;
      }
    } else {
      signalLed.classList.remove('on');
      if (lastActiveTokenIdx !== -1) {
        clearActiveHighlights();
        lastActiveTokenIdx = -1;
      }
    }
  }

  function setAnswerHidden(hidden) {
    isAnswerHidden = hidden;
    inputArea.classList.toggle('is-masked', hidden);
    btnCopy.classList.toggle('is-masked', hidden);
    btnReveal.hidden = !hidden;
    morseMaskNote.hidden = !hidden;
    btnRandom.classList.toggle('is-practicing', hidden);
    practiceLabel.textContent = hidden ? 'Câu mới' : 'Luyện tập';
    practiceIcon.innerHTML = hidden ? NEXT_ICON_HTML : HEADPHONE_ICON_HTML;
    btnCopy.title = hidden ? 'Hiện đáp án' : 'Sao chép mã Morse';
    btnCopy.setAttribute('aria-label', hidden ? 'Hiện đáp án' : 'Sao chép mã Morse');
  }

  function startRandomPractice() {
    let pool = SAMPLE_PHRASES.filter((p) => p !== lastRandomPhrase);
    if (pool.length === 0) pool = SAMPLE_PHRASES;
    const phrase = pool[Math.floor(Math.random() * pool.length)];
    lastRandomPhrase = phrase;

    textInput.value = phrase;
    autoSizeInput();
    updateOutput();
    setAnswerHidden(true);
    startPlayback();
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  function autoSizeInput() {
    textInput.style.height = 'auto';
    textInput.style.height = `${textInput.scrollHeight}px`;
  }

  // --- Events ---
  textInput.addEventListener('input', () => {
    if (isAnswerHidden) setAnswerHidden(false);
    autoSizeInput();
    updateOutput();
  });

  btnClear.addEventListener('click', () => {
    textInput.value = '';
    autoSizeInput();
    updateOutput();
    textInput.focus();
  });

  speedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextWpm = Number(btn.dataset.wpm);
      if (nextWpm === currentWpm) return;

      const wasPlaying = isPlaying;
      let resumeUnits = 0;
      if (wasPlaying && audioCtx) {
        const elapsedSec = Math.max(0, audioCtx.currentTime - playbackStartCtxTime);
        resumeUnits = elapsedSec / getDotSec();
      }

      currentWpm = nextWpm;
      speedBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });

      if (wasPlaying) {
        startPlayback(resumeUnits);
      } else {
        updateDurationPreview();
      }
    });
  });

  btnPlay.addEventListener('click', () => {
    if (isPlaying) stopPlayback();
    else startPlayback();
  });

  btnRandom.addEventListener('click', startRandomPractice);

  btnReveal.addEventListener('click', () => setAnswerHidden(false));

  btnCopy.addEventListener('click', async () => {
    if (isAnswerHidden) {
      setAnswerHidden(false);
      return;
    }
    if (!currentMorseString) return;
    try {
      await navigator.clipboard.writeText(currentMorseString);
      copyIconSvg.innerHTML = CHECK_ICON_HTML;
      copyIconWrap.classList.add('copied');
      clearTimeout(copyIconTimer);
      copyIconTimer = setTimeout(() => {
        copyIconSvg.innerHTML = COPY_ICON_HTML;
        copyIconWrap.classList.remove('copied');
      }, 1500);
      showToast('Đã sao chép mã Morse');
    } catch (_) {
      showToast('Không thể sao chép');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = document.activeElement?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'BUTTON') return;
      if (btnPlay.disabled) return;
      e.preventDefault();
      if (isPlaying) stopPlayback();
      else startPlayback();
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      if (btnPlay.disabled) return;
      e.preventDefault();
      if (isPlaying) stopPlayback();
      else startPlayback();
    }
  });

  // Init
  autoSizeInput();
  updateOutput();
})();
