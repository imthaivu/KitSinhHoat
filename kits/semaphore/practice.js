(() => {
  'use strict';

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

  const HEADPHONE_ICON =
    '<path d="M3 18v-6a9 9 0 0 1 18 0v6"></path>' +
    '<path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path>';
  const NEXT_ICON =
    '<polyline points="23 4 23 10 17 10"></polyline>' +
    '<path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>';

  const btnPractice = document.getElementById('btn-practice');
  const practiceIcon = document.getElementById('practice-icon');
  const practiceLabel = document.getElementById('practice-label');
  const inputWrap = document.getElementById('input-wrap');
  const vnInput = document.getElementById('vn-input');
  const btnReveal = document.getElementById('btn-reveal');
  const btnRestart = document.getElementById('btn-restart');
  const sequenceWrap = document.getElementById('sequence-wrap');
  const sequenceMaskNote = document.getElementById('sequence-mask-note');
  const speedSlider = document.getElementById('speed-slider');
  const speedBtns = Array.from(document.querySelectorAll('.speed-btn'));

  let isAnswerHidden = false;
  let lastPhrase = '';

  function setAnswerHidden(hidden) {
    isAnswerHidden = hidden;
    inputWrap.classList.toggle('is-masked', hidden);
    sequenceWrap.classList.toggle('is-masked', hidden);
    btnReveal.hidden = !hidden;
    sequenceMaskNote.hidden = !hidden;
    btnPractice.classList.toggle('is-practicing', hidden);
    practiceLabel.textContent = hidden ? 'Câu mới' : 'Luyện tập';
    practiceIcon.innerHTML = hidden ? NEXT_ICON : HEADPHONE_ICON;
  }

  function startRandomPractice() {
    let pool = SAMPLE_PHRASES.filter((p) => p !== lastPhrase);
    if (pool.length === 0) pool = SAMPLE_PHRASES;
    const phrase = pool[Math.floor(Math.random() * pool.length)];
    lastPhrase = phrase;

    vnInput.value = phrase;
    vnInput.dispatchEvent(new Event('input', { bubbles: true }));
    setAnswerHidden(true);
    btnRestart.click();
  }

  function applySpeed(speedVal) {
    speedSlider.value = String(speedVal);
    speedSlider.dispatchEvent(new Event('input', { bubbles: true }));
    speedBtns.forEach((btn) => {
      const active = Number(btn.dataset.speed) === Number(speedVal);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  btnPractice.addEventListener('click', startRandomPractice);

  btnReveal.addEventListener('click', () => {
    setAnswerHidden(false);
  });

  sequenceMaskNote.addEventListener('click', () => {
    if (isAnswerHidden) setAnswerHidden(false);
  });

  vnInput.addEventListener('input', (e) => {
    if (e.isTrusted && isAnswerHidden) setAnswerHidden(false);
  });

  speedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      applySpeed(btn.dataset.speed);
    });
  });

  applySpeed(1.0);
})();
