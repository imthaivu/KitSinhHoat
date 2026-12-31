(function () {
  'use strict';

  const C = window.MatThuCiphers;
  const P = window.MatThuPigpen;

  const CATEGORIES = [
    {
      id: 'sub',
      label: 'Thay thế',
      tools: [
        { id: 'caesar', label: 'Chữ → Chữ' },
        { id: 'numsub', label: 'Số → Chữ' },
        { id: 'dualsub', label: 'Chữ + Số' },
        { id: 'camranh-s', label: 'Cam Ranh' }
      ]
    },
    {
      id: 'coord',
      label: 'Tọa độ',
      tools: [
        { id: 'polybius', label: 'Bảng tùy chỉnh' },
        { id: 'compass', label: 'Phương hướng' },
        { id: 'triangle', label: 'Tam giác' }
      ]
    },
    {
      id: 'symbol',
      label: 'Ký hiệu',
      tools: [
        { id: 'morse', label: 'Morse' },
        { id: 'magic', label: 'Ma phương' },
        { id: 'pigpen', label: 'Chuồng' }
      ]
    },
    {
      id: 'utils',
      label: 'Tiện ích',
      tools: [
        { id: 'camranh-t', label: 'Cam Ranh (cột)' },
        { id: 'cycle', label: 'Chu kỳ L/B' }
      ]
    }
  ];

  // State shared across tools so switching is smooth
  const state = {
    catId: 'sub',
    toolId: 'caesar',
    lastOutput: '',
    cycle: {
      input: '',
      unit: 'char',
      pattern: 'B1 L1',
      invert: false,
      reverseResult: false
    },
    'camranh-t': {
      input: '',
      keyword: '',
      encodeMode: 'number',
      action: 'decode' // decode | encode
    },
    caesar: {
      input: '',
      plainAnchor: 'C',
      cipherAnchor: 'S',
      reverse: false
    },
    numsub: {
      input: '',
      anchorLetter: 'I',
      anchorNum: 1,
      step: 1,
      reverse: false
    },
    dualsub: {
      input: '',
      plainAnchor: 'I',
      cipherLetterAnchor: 'R',
      cipherNumAnchor: 1,
      step: 1,
      reverseLetter: false,
      reverseNum: false
    },
    'camranh-s': {
      input: '',
      keyword: '',
      action: 'decode'
    },
    polybius: {
      input: '',
      cols: '1, 2, 3, 4, 5',
      rows: '1, 2, 3, 4, 5',
      fillOrder: 'row',
      pairOrder: 'col-row',
      alphabet: C.ALPHABET.slice(0, 25)
    },
    compass: {
      input: '',
      anchorDir: 'Đ',
      anchorRow: 1,
      anchorLetter: 'A'
    },
    triangle: {
      input: ''
    },
    morse: {
      input: '',
      flipped: false,
      customOpen: false,
      dotChars: '',
      dashChars: ''
    },
    magic: {
      input: '',
      reverseAlpha: false
    },
    pigpen: {
      type: 'cow', // cow | dove
      text: ''
    }
  };

  // --- DOM Helpers ---
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  let toastTimer = null;
  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }

  function copyText(text) {
    if (!text) return showToast('Không có nội dung để chép');
    navigator.clipboard?.writeText(text).then(
      () => showToast('Đã sao chép!'),
      () => {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast('Đã sao chép!');
      }
    );
  }

  const COPY_ICON_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
  const CHECK_ICON_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

  function flashCopied(panel) {
    if (!panel) return;
    const icon = panel.querySelector('.copy-icon');
    panel.classList.add('copied');
    if (icon) icon.innerHTML = CHECK_ICON_SVG;
    clearTimeout(panel._copyTimer);
    panel._copyTimer = setTimeout(() => {
      panel.classList.remove('copied');
      if (icon) icon.innerHTML = COPY_ICON_SVG;
    }, 1200);
  }

  // --- Theme & Reference Modal ---
  const themeBtn = $('#themeToggleBtn');
  const syncThemeIcon = () => {
    themeBtn.textContent = document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙';
  };
  syncThemeIcon();
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('kitsinhhoat_theme', next);
    syncThemeIcon();
  });

  const refModal = $('#refModal');
  $('#openRefBtn').addEventListener('click', () => refModal.classList.add('open'));
  $('#closeRefBtn').addEventListener('click', () => refModal.classList.remove('open'));
  refModal.addEventListener('click', (e) => {
    if (e.target === refModal) refModal.classList.remove('open');
  });

  const refAlpha = $('#refAlpha');
  refAlpha.innerHTML = C.ALPHABET.split('').map((ch, i) =>
    `<div class="ref-box"><span class="r-ch">${ch}</span><span class="r-num">${i + 1}</span></div>`
  ).join('');

  // --- Navigation ---
  function renderNav() {
    const catTabs = $('#catTabs');
    catTabs.innerHTML = CATEGORIES.map((c) =>
      `<button type="button" class="cat-tab${c.id === state.catId ? ' active' : ''}" data-cat="${c.id}">${esc(c.label)}</button>`
    ).join('');
    catTabs.querySelectorAll('.cat-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = CATEGORIES.find((c) => c.id === btn.dataset.cat);
        state.catId = cat.id;
        state.toolId = cat.tools[0].id;
        renderNav();
        renderTool();
      });
    });

    const curCat = CATEGORIES.find((c) => c.id === state.catId);
    const subTabs = $('#subTabs');
    if (curCat.tools.length <= 1) {
      subTabs.innerHTML = '';
      return;
    }
    subTabs.innerHTML = curCat.tools.map((t) =>
      `<button type="button" class="sub-tab${t.id === state.toolId ? ' active' : ''}" data-tool="${t.id}">${esc(t.label)}</button>`
    ).join('');
    subTabs.querySelectorAll('.sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.toolId = btn.dataset.tool;
        renderNav();
        renderTool();
      });
    });
  }

  // --- Shared Output Box HTML & Binding ---
  function outputBoxHTML(idPrefix = 'out', showQndt = true) {
    return `
      <div class="output-panel copyable" id="${idPrefix}Panel" role="button" tabindex="0" title="Chạm để sao chép">
        <div class="output-head">
          <span class="output-label">Kết quả</span>
          <span class="copy-icon">${COPY_ICON_SVG}</span>
        </div>
        <div class="output-text mono" id="${idPrefix}Raw"></div>
        ${showQndt ? `
        <div class="output-qndt hidden" id="${idPrefix}QndtWrap" title="Chạm để sao chép bản QNDT">
          <span class="output-qndt-tag">QNDT:</span>
          <span class="output-qndt-text" id="${idPrefix}QndtText"></span>
        </div>` : ''}
      </div>
    `;
  }

  function bindOutputBox(container, idPrefix = 'out', showQndt = true) {
    const panel = $(`#${idPrefix}Panel`, container);
    const qWrap = showQndt ? $(`#${idPrefix}QndtWrap`, container) : null;

    qWrap?.addEventListener('click', (e) => {
      e.stopPropagation();
      const qText = $(`#${idPrefix}QndtText`, container)?.textContent;
      if (qText) {
        copyText(qText);
        flashCopied(panel);
      }
    });

    const handleCopy = () => {
      const text = showQndt
        ? ($(`#${idPrefix}QndtText`, container)?.textContent || state.lastOutput)
        : state.lastOutput;
      if (!text) return;
      copyText(text);
      flashCopied(panel);
    };

    panel?.addEventListener('click', handleCopy);
    panel?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleCopy();
      }
    });
  }

  function updateOutputBox(container, rawText, idPrefix = 'out', showQndt = true) {
    state.lastOutput = rawText || '';
    const rawEl = $(`#${idPrefix}Raw`, container);
    if (rawEl) {
      rawEl.textContent = state.lastOutput || 'Chưa có kết quả';
      rawEl.classList.toggle('empty', !state.lastOutput);
    }
    if (showQndt) {
      const qWrap = $(`#${idPrefix}QndtWrap`, container);
      const qEl = $(`#${idPrefix}QndtText`, container);
      if (state.lastOutput) {
        qWrap.classList.remove('hidden');
        qEl.textContent = C.decodeQNDT(state.lastOutput);
      } else {
        qWrap.classList.add('hidden');
      }
    }
  }

  function segHTML(id, options, activeVal) {
    return `<div class="seg-group" id="${id}" role="radiogroup">${options
      .map(([val, label]) => `<button type="button" class="seg-btn${val === activeVal ? ' active' : ''}" data-val="${esc(val)}" aria-pressed="${val === activeVal}">${esc(label)}</button>`)
      .join('')}</div>`;
  }

  function bindSeg(root, id, onChange) {
    const group = $(`#${id}`, root);
    if (!group) return;
    group.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        group.querySelectorAll('.seg-btn').forEach((b) => {
          const isAct = b === btn;
          b.classList.toggle('active', isAct);
          b.setAttribute('aria-pressed', String(isAct));
        });
        onChange(btn.dataset.val);
      });
    });
  }

  function toolHeaderHTML(_title, desc) {
    return desc ? `<p class="tool-hint">${esc(desc)}</p>` : '';
  }

  // --- Tool Renderers ---
  function renderTool() {
    const root = $('#toolRoot');
    const id = state.toolId;

    if (id === 'cycle') renderCycle(root);
    else if (id === 'camranh-t') renderCamRanhT(root);
    else if (id === 'caesar') renderCaesar(root);
    else if (id === 'numsub') renderNumSub(root);
    else if (id === 'dualsub') renderDualSub(root);
    else if (id === 'camranh-s') renderCamRanhS(root);
    else if (id === 'polybius') renderPolybius(root);
    else if (id === 'compass') renderCompass(root);
    else if (id === 'triangle') renderTriangle(root);
    else if (id === 'morse') renderMorse(root);
    else if (id === 'magic') renderMagic(root);
    else if (id === 'pigpen') renderPigpen(root);
  }

  // 1. Chu kỳ L/B
  function renderCycle(root) {
    const s = state.cycle;
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Chu kỳ L/B', 'Lọc theo nhịp lặp (L = Lấy, B = Bỏ).')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="cyInput" placeholder="Nhập chuỗi hoặc câu...">${esc(s.input)}</textarea>
      </div>
      <div class="preset-row">
        <button type="button" class="preset-btn" data-pat="B1 L1">B1 L1</button>
        <button type="button" class="preset-btn" data-pat="L1 B1">L1 B1</button>
        <button type="button" class="preset-btn" data-pat="B1 L1 B1">B1 L1 B1</button>
        <button type="button" class="preset-btn" data-pat="L3 B2 L2 B3">L3 B2 L2 B3</button>
        <button type="button" class="preset-btn" data-pat="B2 L1">B2 L1</button>
      </div>
      <div class="controls-row">
        <div class="field compact">
          <label>Đơn vị</label>
          ${segHTML('cyUnit', [['char', 'Ký tự'], ['word', 'Từ']], s.unit)}
        </div>
        <div class="field narrow">
          <label>Mẫu (L=Lấy, B=Bỏ)</label>
          <input class="input mono" id="cyPattern" value="${esc(s.pattern)}" placeholder="VD: B1 L1" />
        </div>
        <label class="check-label"><input type="checkbox" id="cyInvert"${s.invert ? ' checked' : ''}/> Đảo L↔B</label>
        <label class="check-label"><input type="checkbox" id="cyRev"${s.reverseResult ? ' checked' : ''}/> Đọc ngược</label>
      </div>
      ${outputBoxHTML()}
      <div class="output-panel copyable hidden" id="cyDroppedPanel" role="button" tabindex="0" title="Chạm để sao chép phần bỏ" style="margin-top:10px;">
        <div class="output-head">
          <span class="output-label">Phần bỏ</span>
          <span class="copy-icon">${COPY_ICON_SVG}</span>
        </div>
        <div class="output-text mono" id="cyDropped" style="font-size:0.9rem;color:var(--text-muted);"></div>
      </div>
    </div>`;

    bindOutputBox(root);
    let lastDropped = '';
    const update = () => {
      s.input = $('#cyInput', root).value;
      s.pattern = $('#cyPattern', root).value;
      s.invert = $('#cyInvert', root).checked;
      s.reverseResult = $('#cyRev', root).checked;

      const normPat = s.pattern.trim().toUpperCase().replace(/\s+/g, ' ');
      root.querySelectorAll('.preset-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.pat === normPat);
      });

      const res = C.applyCyclePattern(s.input, { ...s, keepSpaces: true });
      lastDropped = res.dropped;
      const dropPanel = $('#cyDroppedPanel', root);
      dropPanel.classList.toggle('hidden', !res.dropped);
      $('#cyDropped', root).textContent = res.dropped || '';
      updateOutputBox(root, res.kept);
    };
    bindSeg(root, 'cyUnit', (val) => { s.unit = val; update(); });
    root.querySelectorAll('.preset-btn').forEach((b) => {
      b.addEventListener('click', () => {
        $('#cyPattern', root).value = b.dataset.pat;
        update();
      });
    });
    ['#cyInput', '#cyPattern', '#cyInvert', '#cyRev']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    $('#cyDroppedPanel', root).addEventListener('click', () => {
      if (!lastDropped) return;
      copyText(lastDropped);
      flashCopied($('#cyDroppedPanel', root));
    });
    update();
  }

  // 2. Cam Ranh dịch chuyển
  function renderCamRanhT(root) {
    const s = state['camranh-t'];
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Cam Ranh dịch chuyển', 'Hỗ trợ cả Chữ đối số và Chữ đối chữ.')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="crtInput" placeholder="VD: ABC - DEF - GHI">${esc(s.input)}</textarea>
      </div>
      <div class="controls-row">
        <div class="field">
          <label>Từ khóa</label>
          <input class="input" id="crtKey" value="${esc(s.keyword)}" placeholder="Nhập từ khóa..." />
        </div>
        <div class="field compact hidden" id="crtEncModeWrap">
          <label>Dạng</label>
          ${segHTML('crtEncMode', [['number', 'Đối số'], ['letter', 'Đối chữ']], s.encodeMode)}
        </div>
        <div class="field compact">
          <label>Chế độ</label>
          ${segHTML('crtAction', [['decode', 'Giải mã'], ['encode', 'Mã hóa']], s.action)}
        </div>
      </div>
      <div class="table-scroll" id="crtTableWrap"></div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    const update = () => {
      s.input = $('#crtInput', root).value;
      s.keyword = $('#crtKey', root).value;
      const wrap = $('#crtTableWrap', root);

      const isEncode = s.action === 'encode';
      $('#crtEncModeWrap', root).classList.toggle('hidden', !isEncode);

      if (isEncode) {
        const res = C.encodeCamRanhTransposition(s.input, s.keyword, s.encodeMode);
        wrap.innerHTML = '';
        updateOutputBox(root, res.result);
        return;
      }

      const effMode = C.detectCamRanhMode(s.input, s.keyword);
      const res = C.decodeCamRanhTransposition(s.input, s.keyword, effMode);
      if (res.keyword && res.columns && res.columns.length) {
        const headRow = res.keyword.split('').map((ch) => `<th>${ch}</th>`).join('');
        const rankRow = effMode === 'number' ? `<tr>${res.rank.map((r) => `<th>${r}</th>`).join('')}</tr>` : '';
        const bodyRows = [];
        for (let r = 0; r < res.maxLen; r++) {
          bodyRows.push(`<tr>${res.columns.map((col) => `<td class="mono">${esc(col[r] || '')}</td>`).join('')}</tr>`);
        }
        wrap.innerHTML = `<table class="cipher-table"><thead><tr>${headRow}</tr>${rankRow}</thead><tbody>${bodyRows.join('')}</tbody></table>`;
      } else {
        wrap.innerHTML = '';
      }
      updateOutputBox(root, res.result);
    };
    bindSeg(root, 'crtEncMode', (val) => { s.encodeMode = val; update(); });
    bindSeg(root, 'crtAction', (val) => { s.action = val; update(); });
    ['#crtInput', '#crtKey']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 7. Chữ → Chữ
  function renderCaesar(root) {
    const s = state.caesar;
    const alphaOpts = (sel) => C.ALPHABET.split('').map((c) => `<option value="${c}"${c === sel ? ' selected' : ''}>${c}</option>`).join('');
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Chữ → Chữ', 'Đặt cặp neo (vd: C = S) hoặc chọn nhanh từ 26 khóa bên dưới.')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="csInput" placeholder="VD: ZKH KDR">${esc(s.input)}</textarea>
      </div>
      <div class="controls-row">
        <div class="field compact">
          <label>Bạch văn</label>
          <select class="select" id="csPlain">${alphaOpts(s.plainAnchor)}</select>
        </div>
        <div style="padding-bottom:10px;font-weight:800;">=</div>
        <div class="field compact">
          <label>Bản tin</label>
          <select class="select" id="csCipher">${alphaOpts(s.cipherAnchor)}</select>
        </div>
        <label class="check-label"><input type="checkbox" id="csRev"${s.reverse ? ' checked' : ''}/> Ngược</label>
      </div>
      <div class="table-scroll" id="csTable"></div>
      ${outputBoxHTML()}
      <div class="brute-list hidden" id="csBruteList"></div>
    </div>`;

    bindOutputBox(root);
    const update = () => {
      s.input = $('#csInput', root).value;
      s.plainAnchor = $('#csPlain', root).value;
      s.cipherAnchor = $('#csCipher', root).value;
      s.reverse = $('#csRev', root).checked;

      const pIdx = C.ALPHABET.indexOf(s.plainAnchor);
      const cIdx = C.ALPHABET.indexOf(s.cipherAnchor);
      const shift = s.reverse ? ((cIdx + pIdx) % 26 + 26) % 26 : ((cIdx - pIdx) % 26 + 26) % 26;

      const decoded = C.caesarDecode(s.input, shift, s.reverse);
      updateOutputBox(root, decoded);

      // Show parallel mapping table
      const topRow = C.ALPHABET.slice(0, 13).split('').map((c) => `<th>${c}</th>`).join('');
      const botRow = C.ALPHABET.slice(0, 13).split('').map((c, i) => {
        const mapped = s.reverse ? C.ALPHABET[((shift - i) % 26 + 26) % 26] : C.ALPHABET[(i + shift) % 26];
        return `<td class="mono">${mapped}</td>`;
      }).join('');
      const topRow2 = C.ALPHABET.slice(13).split('').map((c) => `<th>${c}</th>`).join('');
      const botRow2 = C.ALPHABET.slice(13).split('').map((c, i) => {
        const k = i + 13;
        const mapped = s.reverse ? C.ALPHABET[((shift - k) % 26 + 26) % 26] : C.ALPHABET[(k + shift) % 26];
        return `<td class="mono">${mapped}</td>`;
      }).join('');
      $('#csTable', root).innerHTML = `<table class="cipher-table"><tr>${topRow}</tr><tr>${botRow}</tr><tr>${topRow2}</tr><tr>${botRow2}</tr></table>`;

      const bruteList = $('#csBruteList', root);
      if (s.input.trim()) {
        bruteList.classList.remove('hidden');
        const rows = [];
        for (let sh = 0; sh < 26; sh++) {
          const text = C.caesarDecode(s.input, sh, s.reverse);
          const q = C.decodeQNDT(text);
          const score = C.scoreVietnamesePlain(text);
          const anchor = C.ALPHABET[sh];
          rows.push({ sh, text, q, score, label: s.reverse ? `A=${anchor} (ngược)` : `A=${anchor}` });
        }
        rows.sort((a, b) => b.score - a.score);
        bruteList.innerHTML = rows.slice(0, 26).map((r, idx) =>
          `<div class="brute-row${idx === 0 ? ' top' : ''}" data-sh="${r.sh}">
            <span class="brute-shift">${r.label}</span>
            <span class="brute-text mono">${esc(r.q)}</span>
            <button type="button" class="btn btn-sm">Chọn</button>
          </div>`
        ).join('');
        bruteList.querySelectorAll('.brute-row').forEach((row) => {
          row.addEventListener('click', () => {
            const sh = parseInt(row.dataset.sh, 10);
            $('#csPlain', root).value = 'A';
            $('#csCipher', root).value = C.ALPHABET[sh];
            update();
          });
        });
      } else {
        bruteList.classList.add('hidden');
      }
    };
    ['#csInput', '#csPlain', '#csCipher', '#csRev']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 8. Số → Chữ
  function renderNumSub(root) {
    const s = state.numsub;
    const alphaOpts = (sel) => C.ALPHABET.split('').map((c) => `<option value="${c}"${c === sel ? ' selected' : ''}>${c}</option>`).join('');
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Số → Chữ', 'Đặt neo Chữ = Số (vd: I = 1, M = 40 bước 2) hoặc chọn nhanh bên dưới.')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="nsInput" placeholder="VD: 24, 9, 14 / 3, 8, 1, 15">${esc(s.input)}</textarea>
      </div>
      <div class="controls-row">
        <div class="field compact">
          <label>Chữ</label>
          <select class="select" id="nsLetter">${alphaOpts(s.anchorLetter)}</select>
        </div>
        <div style="padding-bottom:10px;font-weight:800;">=</div>
        <div class="field compact">
          <label>Số</label>
          <input class="input" type="number" id="nsNum" value="${s.anchorNum}" />
        </div>
        <div class="field compact">
          <label>Bước</label>
          <input class="input" type="number" min="1" id="nsStep" value="${s.step}" />
        </div>
        <label class="check-label"><input type="checkbox" id="nsRev"${s.reverse ? ' checked' : ''}/> Ngược</label>
      </div>
      <div class="table-scroll" id="nsTable"></div>
      ${outputBoxHTML()}
      <div class="brute-list hidden" id="nsBruteList"></div>
    </div>`;

    bindOutputBox(root);
    const update = () => {
      s.input = $('#nsInput', root).value;
      s.anchorLetter = $('#nsLetter', root).value;
      s.anchorNum = parseInt($('#nsNum', root).value, 10) || 0;
      s.step = Math.max(1, parseInt($('#nsStep', root).value, 10) || 1);
      s.reverse = $('#nsRev', root).checked;

      const decoded = C.letterToNumberDecode(s.input, s.anchorLetter, s.anchorNum, s);
      updateOutputBox(root, decoded);

      // Build reference table
      const aIdx = C.ALPHABET.indexOf(s.anchorLetter);
      const pairs = [];
      for (let i = 0; i < 26; i++) {
        const ch = C.ALPHABET[s.reverse ? ((aIdx - i) % 26 + 26) % 26 : (aIdx + i) % 26];
        let num = s.anchorNum + i * s.step;
        if (s.step === 1) num = ((num - 1) % 26 + 26) % 26 + 1;
        pairs.push({ ch, num });
      }
      pairs.sort((x, y) => x.ch.localeCompare(y.ch));
      const r1 = pairs.slice(0, 13);
      const r2 = pairs.slice(13);
      $('#nsTable', root).innerHTML = `<table class="cipher-table">
        <tr>${r1.map((p) => `<th>${p.ch}</th>`).join('')}</tr>
        <tr>${r1.map((p) => `<td class="mono">${p.num}</td>`).join('')}</tr>
        <tr>${r2.map((p) => `<th>${p.ch}</th>`).join('')}</tr>
        <tr>${r2.map((p) => `<td class="mono">${p.num}</td>`).join('')}</tr>
      </table>`;

      const bruteList = $('#nsBruteList', root);
      if (s.input.trim()) {
        bruteList.classList.remove('hidden');
        const rows = C.ALPHABET.split('').map((ch) => {
          const text = C.letterToNumberDecode(s.input, ch, s.anchorNum, { step: s.step, reverse: s.reverse });
          return { ch, text, q: C.decodeQNDT(text), score: C.scoreVietnamesePlain(text) };
        }).sort((a, b) => b.score - a.score);
        bruteList.innerHTML = rows.map((r, idx) =>
          `<div class="brute-row${idx === 0 ? ' top' : ''}" data-ch="${r.ch}">
            <span class="brute-shift">${r.ch}=${s.anchorNum}</span>
            <span class="brute-text mono">${esc(r.q)}</span>
            <button type="button" class="btn btn-sm">Chọn</button>
          </div>`
        ).join('');
        bruteList.querySelectorAll('.brute-row').forEach((row) => {
          row.addEventListener('click', () => {
            $('#nsLetter', root).value = row.dataset.ch;
            update();
          });
        });
      } else {
        bruteList.classList.add('hidden');
      }
    };
    ['#nsInput', '#nsLetter', '#nsNum', '#nsStep', '#nsRev']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 9. Chữ + Số (Kép)
  function renderDualSub(root) {
    const s = state.dualsub;
    const alphaOpts = (sel) => C.ALPHABET.split('').map((c) => `<option value="${c}"${c === sel ? ' selected' : ''}>${c}</option>`).join('');
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Chữ + Số (Kép)', 'Giải bản tin trộn chữ và số cùng 1 khóa (vd: I = R = 1).')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="dsInput" placeholder="VD: D1 - G2 - J3">${esc(s.input)}</textarea>
      </div>
      <div class="controls-row">
        <div class="field compact">
          <label>Bạch văn</label>
          <select class="select" id="dsPlain">${alphaOpts(s.plainAnchor)}</select>
        </div>
        <div style="padding-bottom:10px;font-weight:800;">=</div>
        <div class="field compact">
          <label>Chữ mã</label>
          <select class="select" id="dsCL">${alphaOpts(s.cipherLetterAnchor)}</select>
        </div>
        <div style="padding-bottom:10px;font-weight:800;">=</div>
        <div class="field compact">
          <label>Số mã</label>
          <input class="input" type="number" id="dsCN" value="${s.cipherNumAnchor}" />
        </div>
        <label class="check-label"><input type="checkbox" id="dsRL"${s.reverseLetter ? ' checked' : ''}/> Ngược chữ</label>
        <label class="check-label"><input type="checkbox" id="dsRN"${s.reverseNum ? ' checked' : ''}/> Ngược số</label>
      </div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    const update = () => {
      s.input = $('#dsInput', root).value;
      s.plainAnchor = $('#dsPlain', root).value;
      s.cipherLetterAnchor = $('#dsCL', root).value;
      s.cipherNumAnchor = parseInt($('#dsCN', root).value, 10) || 1;
      s.reverseLetter = $('#dsRL', root).checked;
      s.reverseNum = $('#dsRN', root).checked;
      const decoded = C.dualSubDecode(s.input, s.plainAnchor, s.cipherLetterAnchor, s.cipherNumAnchor, s);
      updateOutputBox(root, decoded);
    };
    ['#dsInput', '#dsPlain', '#dsCL', '#dsCN', '#dsRL', '#dsRN']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 10. Cam Ranh thay thế
  function renderCamRanhS(root) {
    const s = state['camranh-s'];
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Cam Ranh thay thế', 'Đặt từ khóa (bỏ chữ trùng) dưới bảng A–Z.')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="crsInput" placeholder="VD: AB - CD - EF">${esc(s.input)}</textarea>
      </div>
      <div class="controls-row">
        <div class="field">
          <label>Từ khóa</label>
          <input class="input" id="crsKey" value="${esc(s.keyword)}" placeholder="Nhập từ khóa..." />
        </div>
        <div class="field compact">
          <label>Chế độ</label>
          ${segHTML('crsAction', [['decode', 'Giải mã'], ['encode', 'Mã hóa']], s.action)}
        </div>
      </div>
      <div class="table-scroll" id="crsTable"></div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    const update = () => {
      s.input = $('#crsInput', root).value;
      s.keyword = $('#crsKey', root).value;
      const res = C.camRanhSub(s.input, s.keyword, s.action);
      const a1 = C.ALPHABET.slice(0, 13).split('');
      const a2 = C.ALPHABET.slice(13).split('');
      const c1 = res.cipherAlpha.slice(0, 13).split('');
      const c2 = res.cipherAlpha.slice(13).split('');
      $('#crsTable', root).innerHTML = `<table class="cipher-table">
        <tr>${a1.map((c) => `<th>${c}</th>`).join('')}</tr>
        <tr>${c1.map((c) => `<td class="mono">${c}</td>`).join('')}</tr>
        <tr>${a2.map((c) => `<th>${c}</th>`).join('')}</tr>
        <tr>${c2.map((c) => `<td class="mono">${c}</td>`).join('')}</tr>
      </table>`;
      updateOutputBox(root, res.result);
    };
    bindSeg(root, 'crsAction', (val) => { s.action = val; update(); });
    ['#crsInput', '#crsKey']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 11. Bảng tọa độ tùy chỉnh (Polybius)
  function renderPolybius(root) {
    const s = state.polybius;
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Bảng tọa độ', 'Nhập nhãn cột & hàng hoặc bấm trực tiếp vào ô trong bảng.')}
      <div class="preset-row">
        <button type="button" class="preset-btn" data-cols="1, 2, 3, 4, 5" data-rows="1, 2, 3, 4, 5">5×5</button>
        <button type="button" class="preset-btn" data-cols="1, 2, 3, 4, 5, 6" data-rows="1, 2, 3, 4, 5, 6">6×6</button>
        <button type="button" class="preset-btn" data-cols="A, B, C, D, E" data-rows="1, 2, 3, 4, 5">A–E × 1–5</button>
      </div>
      <div class="controls-row">
        <div class="field">
          <label>Cột</label>
          <input class="input" id="pbCols" value="${esc(s.cols)}" />
        </div>
        <div class="field">
          <label>Hàng</label>
          <input class="input" id="pbRows" value="${esc(s.rows)}" />
        </div>
        <div class="field compact">
          <label>Điền</label>
          ${segHTML('pbFill', [['row', 'Hàng'], ['col', 'Cột']], s.fillOrder)}
        </div>
      </div>
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input" id="pbInput" placeholder="VD: 1 1, 2 2, 3 3 hoặc bấm vào bảng...">${esc(s.input)}</textarea>
      </div>
      <div class="table-scroll" id="pbTableWrap"></div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    let clickedText = '';
    const update = () => {
      s.cols = $('#pbCols', root).value;
      s.rows = $('#pbRows', root).value;
      s.input = $('#pbInput', root).value;

      const colCount = s.cols.split(/[,;\n\r\t|]+/).filter((x) => x.trim()).length;
      const rowCount = s.rows.split(/[,;\n\r\t|]+/).filter((x) => x.trim()).length;
      const alpha = colCount * rowCount > 26
        ? C.ALPHABET + '0123456789'
        : (colCount * rowCount === 25 ? C.ALPHABET.slice(0, 25) : C.ALPHABET);

      const tbl = C.buildCoordTable(s.cols, s.rows, { fillOrder: s.fillOrder, alphabet: alpha });
      const head = `<tr><th></th>${tbl.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>`;
      const body = tbl.rows.map((rn, r) =>
        `<tr><th>${esc(rn)}</th>${tbl.cols.map((_, c) => `<td class="clickable mono" data-ch="${esc(tbl.grid[r][c])}">${esc(tbl.grid[r][c])}</td>`).join('')}</tr>`
      ).join('');
      const wrap = $('#pbTableWrap', root);
      wrap.innerHTML = `<table class="cipher-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
      wrap.querySelectorAll('td.clickable').forEach((td) => {
        td.addEventListener('click', () => {
          clickedText += td.dataset.ch;
          updateOutputBox(root, clickedText);
        });
      });

      if (s.input.trim()) {
        const res = C.decodeCoordText(s.input, tbl, s.pairOrder);
        updateOutputBox(root, res);
      } else {
        updateOutputBox(root, clickedText);
      }
    };
    bindSeg(root, 'pbFill', (val) => { s.fillOrder = val; update(); });
    root.querySelectorAll('.preset-btn').forEach((b) => {
      b.addEventListener('click', () => {
        $('#pbCols', root).value = b.dataset.cols;
        $('#pbRows', root).value = b.dataset.rows;
        clickedText = '';
        update();
      });
    });
    ['#pbCols', '#pbRows', '#pbInput']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 12. Tọa độ phương hướng
  function renderCompass(root) {
    const s = state.compass;
    const dirOpts = C.COMPASS_DIRS.map((d) => `<option value="${d}"${d === s.anchorDir ? ' selected' : ''}>${d}</option>`).join('');
    const alphaOpts = C.ALPHABET.split('').map((c) => `<option value="${c}"${c === s.anchorLetter ? ' selected' : ''}>${c}</option>`).join('');
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Phương hướng', 'Bảng 8 hướng (Đ–T–N–B–ĐN–TN–ĐB–TB), mặc định Đ1 = A.')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="cpInput" placeholder="VD: Đ1 T2 N1 B3">${esc(s.input)}</textarea>
      </div>
      <div class="controls-row">
        <div class="field compact">
          <label>Hướng</label>
          <select class="select" id="cpDir">${dirOpts}</select>
        </div>
        <div class="field compact">
          <label>Hàng</label>
          <select class="select" id="cpRow">
            ${[1, 2, 3, 4].map((n) => `<option value="${n}"${n === s.anchorRow ? ' selected' : ''}>${n}</option>`).join('')}
          </select>
        </div>
        <div style="padding-bottom:10px;font-weight:800;">=</div>
        <div class="field compact">
          <label>Chữ</label>
          <select class="select" id="cpLetter">${alphaOpts}</select>
        </div>
      </div>
      <div class="table-scroll" id="cpTable"></div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    const update = () => {
      s.input = $('#cpInput', root).value;
      s.anchorDir = $('#cpDir', root).value;
      s.anchorRow = parseInt($('#cpRow', root).value, 10) || 1;
      s.anchorLetter = $('#cpLetter', root).value;
      const res = C.decodeCompass(s.input, s.anchorDir, s.anchorRow, s.anchorLetter);
      const head = `<tr><th></th>${C.COMPASS_DIRS.map((d) => `<th>${d}</th>`).join('')}</tr>`;
      const body = res.table.grid.map((row, r) =>
        `<tr><th>${r + 1}</th>${row.map((ch) => `<td class="mono">${esc(ch)}</td>`).join('')}</tr>`
      ).join('');
      $('#cpTable', root).innerHTML = `<table class="cipher-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
      updateOutputBox(root, res.result);
    };
    ['#cpInput', '#cpDir', '#cpRow', '#cpLetter']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 13. Tọa độ Tam giác
  function renderTriangle(root) {
    const s = state.triangle;
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Tam giác (x, y)', 'Đỉnh A ở (0, 5). Hỗ trợ x,y · x.y · x/y hoặc số đơn y.')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="trInput" placeholder="VD: -1,2; 5; 2.2 / 1.3; -2.1">${esc(s.input)}</textarea>
      </div>
      <div class="tri-wrap" id="trDiagram"></div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    const diag = $('#trDiagram', root);
    const rowsHtml = C.TRIANGLE_ROWS.map((row) => {
      const half = (row.chars.length - 1) / 2;
      const cells = [];
      for (let x = -4; x <= 4; x++) {
        if (Math.abs(x) <= half) {
          const ch = row.chars[x + half];
          cells.push(`<button type="button" class="tri-cell" data-ch="${ch}" data-coord="${x === 0 ? row.y : `${x},${row.y}`}"><span class="t-ch">${ch}</span><span class="t-xy">${x},${row.y}</span></button>`);
        } else {
          cells.push(`<div style="width:38px;height:38px;"></div>`);
        }
      }
      return `<div class="tri-row"><span class="tri-y">${row.y}</span>${cells.join('')}</div>`;
    }).join('');
    diag.innerHTML = rowsHtml + `<div class="tri-x-labels">${[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((x) => `<span>${x}</span>`).join('')}</div>`;

    const update = () => {
      s.input = $('#trInput', root).value;
      updateOutputBox(root, C.decodeTriangle(s.input));
    };
    diag.querySelectorAll('.tri-cell').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ta = $('#trInput', root);
        ta.value = ta.value ? `${ta.value.trim()}; ${btn.dataset.coord}` : btn.dataset.coord;
        update();
      });
    });
    $('#trInput', root).addEventListener('input', update);
    update();
  }

  // 14. Morse
  function renderMorse(root) {
    const s = state.morse;
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Morse', 'Hỗ trợ chuẩn (. -), cặp 2 ký hiệu (1/2) hoặc số chẵn/lẻ.')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="mrInput" placeholder="VD: .- -... hoặc 12 2111 hoặc 21 525">${esc(s.input)}</textarea>
      </div>
      <div class="controls-row">
        <button type="button" class="btn btn-sm" id="mrFlipBtn">Đảo . ↔ -</button>
        <button type="button" class="btn btn-sm btn-ghost" id="mrCustomToggle">${s.customOpen ? 'Ẩn tùy chỉnh' : 'Tự nhập . / -'}</button>
      </div>
      <div class="controls-row${s.customOpen ? '' : ' hidden'}" id="mrCustomRow">
        <div class="field compact">
          <label>Tíc (.)</label>
          <input class="input mono" id="mrDot" value="${esc(s.dotChars)}" placeholder="VD: 1" />
        </div>
        <div class="field compact">
          <label>Tè (-)</label>
          <input class="input mono" id="mrDash" value="${esc(s.dashChars)}" placeholder="VD: 2" />
        </div>
      </div>
      <div class="output-panel" style="margin-top:6px;">
        <div class="output-label" style="margin-bottom:4px;">Mã Morse</div>
        <div class="output-text mono" id="mrMid" style="font-size:0.9rem;color:var(--text-muted);"></div>
      </div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    const update = () => {
      s.input = $('#mrInput', root).value;
      s.dotChars = $('#mrDot', root).value;
      s.dashChars = $('#mrDash', root).value;

      let cfg;
      if (s.customOpen && (s.dotChars || s.dashChars)) {
        cfg = {
          preset: 'custom',
          dotChars: s.flipped ? s.dashChars : s.dotChars,
          dashChars: s.flipped ? s.dotChars : s.dashChars
        };
      } else {
        cfg = C.detectMorseConfig(s.input, s.flipped);
      }

      const res = C.decodeCustomMorse(s.input, cfg);
      $('#mrMid', root).textContent = res.morse || '—';
      updateOutputBox(root, res.result);
    };
    $('#mrFlipBtn', root).addEventListener('click', () => {
      s.flipped = !s.flipped;
      update();
    });
    $('#mrCustomToggle', root).addEventListener('click', () => {
      s.customOpen = !s.customOpen;
      $('#mrCustomRow', root).classList.toggle('hidden', !s.customOpen);
      $('#mrCustomToggle', root).textContent = s.customOpen ? 'Ẩn tùy chỉnh' : 'Tự nhập . / -';
      update();
    });
    ['#mrInput', '#mrDot', '#mrDash']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 15. Ma phương 5x5
  function renderMagic(root) {
    const s = state.magic;
    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Ma phương 5×5', 'Bảng 65. Nhập số để giải mã, nhập chữ để mã hóa hoặc bấm vào ô.')}
      <div class="field">
        <label>Bản tin</label>
        <textarea class="input mono" id="mgInput" placeholder="VD: 3.16.9.22 hoặc XIN CHAO">${esc(s.input)}</textarea>
      </div>
      <div class="controls-row">
        <label class="check-label"><input type="checkbox" id="mgRev"${s.reverseAlpha ? ' checked' : ''}/> Ngược (Y→A)</label>
      </div>
      <div class="magic-grid" id="mgGrid"></div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    const update = () => {
      s.reverseAlpha = $('#mgRev', root).checked;
      s.input = $('#mgInput', root).value;
      const effAction = C.detectMagicAction(s.input);

      const gridEl = $('#mgGrid', root);
      const cells = [];
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const num = C.MAGIC_SQUARE_GRID[r][c];
          let ch = C.MAGIC_NUM_TO_CHAR[num];
          if (s.reverseAlpha) ch = C.ALPHABET[24 - C.ALPHABET.indexOf(ch)];
          cells.push(`<button type="button" class="magic-cell" data-num="${num}" data-ch="${ch}"><span class="m-ch">${ch}</span><span class="m-num">${num}</span></button>`);
        }
      }
      gridEl.innerHTML = cells.join('');
      gridEl.querySelectorAll('.magic-cell').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ta = $('#mgInput', root);
          if (effAction === 'decode') {
            ta.value = ta.value ? `${ta.value}.${btn.dataset.num}` : btn.dataset.num;
          } else {
            ta.value += btn.dataset.ch;
          }
          update();
        });
      });

      const out = effAction === 'decode'
        ? C.decodeMagicSquare(s.input, s.reverseAlpha)
        : C.encodeMagicSquare(s.input, s.reverseAlpha);
      updateOutputBox(root, out, 'out', effAction === 'decode');
    };
    ['#mgRev', '#mgInput']
      .forEach((sel) => $(sel, root).addEventListener('input', update));
    update();
  }

  // 16. Chuồng bò / Bồ câu
  function renderPigpen(root) {
    const s = state.pigpen;
    const renderSym = (ch, size = 30) => s.type === 'cow' ? P.renderCowSVG(ch, size) : P.renderDoveSVG(ch, size);

    root.innerHTML = `<div class="tool-card">
      ${toolHeaderHTML('Chuồng', 'Bấm ký hiệu để giải ra chữ, hoặc gõ chữ để hiện ký hiệu.')}
      <div class="controls-row">
        <div class="field compact">
          <label>Loại</label>
          ${segHTML('ppType', [['cow', 'Chuồng bò'], ['dove', 'Bồ câu']], s.type)}
        </div>
        <div class="field" style="flex:2 1 220px;">
          <label>Chữ</label>
          <input class="input mono" id="ppTextInput" value="${esc(s.text)}" placeholder="Gõ chữ hoặc bấm ký hiệu..." />
        </div>
        <button type="button" class="btn btn-sm" id="ppSpaceBtn">Cách</button>
        <button type="button" class="btn btn-sm" id="ppBackBtn">⌫</button>
      </div>
      <div class="pigpen-render" id="ppPreview"></div>
      <div class="pigpen-pad" id="ppPad"></div>
      ${outputBoxHTML()}
    </div>`;

    bindOutputBox(root);
    const update = () => {
      const preview = $('#ppPreview', root);
      const clean = C.stripDiacritics(s.text).toUpperCase();
      if (!clean.trim()) {
        preview.innerHTML = `<span class="text-muted" style="font-size:0.88rem;">Ký hiệu hiển thị ở đây...</span>`;
      } else {
        preview.innerHTML = Array.from(clean).map((ch) => {
          if (ch === ' ') return `<span class="pigpen-word-gap"></span>`;
          if (/[A-Z]/.test(ch)) return renderSym(ch, 36);
          return `<span class="mono" style="font-weight:700;">${esc(ch)}</span>`;
        }).join('');
      }
      updateOutputBox(root, s.text);
    };

    const pad = $('#ppPad', root);
    pad.innerHTML = C.ALPHABET.split('').map((ch) =>
      `<button type="button" class="pigpen-btn" data-ch="${ch}" title="${ch}">${renderSym(ch, 30)}<span>${ch}</span></button>`
    ).join('');
    pad.querySelectorAll('.pigpen-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.text += btn.dataset.ch;
        $('#ppTextInput', root).value = s.text;
        update();
      });
    });

    bindSeg(root, 'ppType', (val) => {
      s.type = val;
      renderPigpen(root);
    });
    $('#ppTextInput', root).addEventListener('input', (e) => {
      s.text = e.target.value;
      update();
    });
    $('#ppSpaceBtn', root).addEventListener('click', () => {
      s.text += ' ';
      $('#ppTextInput', root).value = s.text;
      update();
    });
    $('#ppBackBtn', root).addEventListener('click', () => {
      s.text = s.text.slice(0, -1);
      $('#ppTextInput', root).value = s.text;
      update();
    });
    update();
  }

  // Init
  renderNav();
  renderTool();
})();
