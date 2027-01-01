(function (global) {
  'use strict';

  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  const MORSE_TO_CHAR = {
    '.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E',
    '..-.': 'F', '--.': 'G', '....': 'H', '..': 'I', '.---': 'J',
    '-.-': 'K', '.-..': 'L', '--': 'M', '-.': 'N', '---': 'O',
    '.--.': 'P', '--.-': 'Q', '.-.': 'R', '...': 'S', '-': 'T',
    '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X', '-.--': 'Y',
    '--..': 'Z',
    '-----': '0', '.----': '1', '..---': '2', '...--': '3', '....-': '4',
    '.....': '5', '-....': '6', '--...': '7', '---..': '8', '----.': '9',
    '.-.-.-': '.', '--..--': ',', '..--..': '?', '-.-.--': '!', '-....-': '-',
    '-..-.': '/', '-.--.': '(', '-.--.-': ')'
  };

  const CHAR_TO_MORSE = {};
  Object.keys(MORSE_TO_CHAR).forEach((k) => {
    CHAR_TO_MORSE[MORSE_TO_CHAR[k]] = k;
  });

  // Ma phương 5x5 chuẩn (tổng hàng = cột = chéo = 65)
  const MAGIC_SQUARE_GRID = [
    [3, 16, 9, 22, 15],
    [20, 8, 21, 14, 2],
    [7, 25, 13, 1, 19],
    [24, 12, 5, 18, 6],
    [11, 4, 17, 10, 23]
  ];

  // Tọa độ phương hướng chuẩn
  const COMPASS_DIRS = ['Đ', 'T', 'N', 'B', 'ĐN', 'TN', 'ĐB', 'TB'];

  // Tọa độ tam giác chuẩn (theo PDF Mật thư Thánh Kinh, trang 38)
  const TRIANGLE_ROWS = [
    { y: 5, chars: 'A' },
    { y: 4, chars: 'BDC' },
    { y: 3, chars: 'EGIHF' },
    { y: 2, chars: 'JLNPOMK' },
    { y: 1, chars: 'QSUWYXVTR' }
  ];

  const TRIANGLE_COORDS = [];
  const TRIANGLE_BY_XY = {};
  const TRIANGLE_BY_CHAR = {};
  TRIANGLE_ROWS.forEach((row) => {
    const half = (row.chars.length - 1) / 2;
    for (let i = 0; i < row.chars.length; i++) {
      const x = i - half;
      const y = row.y;
      const ch = row.chars[i];
      const item = { x, y, ch };
      TRIANGLE_COORDS.push(item);
      TRIANGLE_BY_XY[`${x},${y}`] = ch;
      TRIANGLE_BY_CHAR[ch] = item;
    }
  });

  // --- Helpers ---
  function stripDiacritics(str) {
    return (str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D');
  }

  function alphaOnlyUpper(str) {
    return stripDiacritics(str).toUpperCase().replace(/[^A-Z]/g, '');
  }

  function mod26(n) {
    return ((n % 26) + 26) % 26;
  }

  // --- Quốc ngữ điện tín (QNDT / Telex) ---
  const TONE_MAP = {
    s: 1, f: 2, r: 3, x: 4, j: 5,
    S: 1, F: 2, R: 3, X: 4, J: 5
  };

  const VOWEL_TONES = {
    a: ['a', 'á', 'à', 'ả', 'ã', 'ạ'],
    ă: ['ă', 'ắ', 'ằ', 'ẳ', 'ẵ', 'ặ'],
    â: ['â', 'ấ', 'ầ', 'ẩ', 'ẫ', 'ậ'],
    e: ['e', 'é', 'è', 'ẻ', 'ẽ', 'ẹ'],
    ê: ['ê', 'ế', 'ề', 'ể', 'ễ', 'ệ'],
    i: ['i', 'í', 'ì', 'ỉ', 'ĩ', 'ị'],
    o: ['o', 'ó', 'ò', 'ỏ', 'õ', 'ọ'],
    ô: ['ô', 'ố', 'ồ', 'ổ', 'ỗ', 'ộ'],
    ơ: ['ơ', 'ớ', 'ờ', 'ở', 'ỡ', 'ợ'],
    u: ['u', 'ú', 'ù', 'ủ', 'ũ', 'ụ'],
    ư: ['ư', 'ứ', 'ừ', 'ử', 'ữ', 'ự'],
    y: ['y', 'ý', 'ỳ', 'ỷ', 'ỹ', 'ỵ']
  };

  const VOWEL_SET = new Set(Object.keys(VOWEL_TONES));

  function matchCase(ch, isUpper) {
    return isUpper ? ch.toUpperCase() : ch;
  }

  function decodeQNDTWord(word) {
    if (!word) return '';
    // Preserve leading/trailing punctuation
    const match = word.match(/^([^A-Za-z]*)([A-Za-z]+)([^A-Za-z]*)$/);
    if (!match) return word;
    const [, pre, core, post] = match;
    if (core.length <= 1) return word;

    const allUpper = core === core.toUpperCase() && core !== core.toLowerCase();
    const isTitle = !allUpper && core[0] === core[0].toUpperCase();

    let s = core.toLowerCase();

    // Extract trailing tone mark (s, f, r, x, j) when a vowel precedes it
    let tone = 0;
    const lastCh = s[s.length - 1];
    if (TONE_MAP[lastCh]) {
      const before = s.slice(0, -1);
      if (/[aeiouwy]/.test(before)) {
        tone = TONE_MAP[lastCh];
        s = before;
      }
    }

    // Check DD -> đ
    s = s.replace(/dd/g, 'đ');

    // Check vowel diacritics (longer patterns first)
    s = s
      .replace(/uow/g, 'ươ')
      .replace(/uw/g, 'ư')
      .replace(/ow/g, 'ơ')
      .replace(/aw/g, 'ă')
      .replace(/aa/g, 'â')
      .replace(/ee/g, 'ê')
      .replace(/oo/g, 'ô');

    // Standalone W as ư (when adjacent to consonant/vowel and not starting English word)
    s = s.replace(/w/g, 'ư');

    // Fix common QNDT edge case: "ươ" written as "uơ" or "ưo"
    s = s.replace(/uơ/g, 'ươ').replace(/ưo/g, 'ươ');

    // Find vowel cluster to place tone mark
    if (tone > 0) {
      const chars = Array.from(s);
      const vowelIndices = [];
      for (let i = 0; i < chars.length; i++) {
        if (VOWEL_SET.has(chars[i])) vowelIndices.push(i);
      }

      // Skip 'u' in 'qu' and 'i' in 'gi' if another vowel follows
      let candidates = vowelIndices.slice();
      if (candidates.length > 1) {
        if (chars[0] === 'q' && chars[1] === 'u' && candidates[0] === 1) {
          candidates.shift();
        } else if (chars[0] === 'g' && chars[1] === 'i' && candidates[0] === 1) {
          candidates.shift();
        }
      }

      if (candidates.length > 0) {
        let targetIdx = candidates[0];
        if (candidates.length === 1) {
          targetIdx = candidates[0];
        } else {
          // Priority: vowel with diacritic (ă â ê ô ơ ư)
          const diacIdx = candidates.find((idx) => 'ăâêôơư'.includes(chars[idx]));
          if (diacIdx !== undefined) {
            // Special case: 'ươ' -> put tone on 'ơ'
            const uoIdx = candidates.find((idx) => chars[idx] === 'ơ' && idx > 0 && chars[idx - 1] === 'ư');
            targetIdx = uoIdx !== undefined ? uoIdx : diacIdx;
          } else {
            const hasTrailingConsonant = candidates[candidates.length - 1] < chars.length - 1;
            if (hasTrailingConsonant || candidates.length >= 3) {
              targetIdx = candidates[1];
            } else {
              targetIdx = candidates[0];
            }
          }
        }
        const base = chars[targetIdx];
        if (VOWEL_TONES[base]) {
          chars[targetIdx] = VOWEL_TONES[base][tone];
        }
      }
      s = chars.join('');
    }

    if (allUpper) {
      s = s.toUpperCase();
    } else if (isTitle) {
      s = s.charAt(0).toUpperCase() + s.slice(1);
    }

    return pre + s + post;
  }

  function decodeQNDT(text) {
    if (!text) return '';
    return text.split(/(\s+)/).map((tok) => {
      if (/^\s+$/.test(tok)) return tok;
      return decodeQNDTWord(tok);
    }).join('');
  }

  const REVERSE_VOWEL_MAP = {};
  Object.keys(VOWEL_TONES).forEach((base) => {
    VOWEL_TONES[base].forEach((ch, toneIdx) => {
      REVERSE_VOWEL_MAP[ch] = { base, tone: toneIdx };
    });
  });

  function encodeQNDTWord(word) {
    const match = word.match(/^([^A-Za-zÀ-ỹĐđ]*)([A-Za-zÀ-ỹĐđ]+)([^A-Za-zÀ-ỹĐđ]*)$/);
    if (!match) return word;
    const [, pre, core, post] = match;
    const allUpper = core === core.toUpperCase() && core !== core.toLowerCase();
    const isTitle = !allUpper && core[0] === core[0].toUpperCase();

    const toneSuffix = ['', 's', 'f', 'r', 'x', 'j'];
    let tone = 0;
    let out = '';

    for (const ch of core.toLowerCase()) {
      if (ch === 'đ') {
        out += 'dd';
        continue;
      }
      const info = REVERSE_VOWEL_MAP[ch];
      if (!info) {
        out += ch;
        continue;
      }
      if (info.tone > 0) tone = info.tone;
      switch (info.base) {
        case 'ă': out += 'aw'; break;
        case 'â': out += 'aa'; break;
        case 'ê': out += 'ee'; break;
        case 'ô': out += 'oo'; break;
        case 'ơ': out += 'ow'; break;
        case 'ư': out += 'w'; break;
        default: out += info.base;
      }
    }
    out = out.replace(/wow/g, 'uow');
    if (tone > 0) out += toneSuffix[tone];

    if (allUpper) return pre + out.toUpperCase() + post;
    if (isTitle) return pre + out.charAt(0).toUpperCase() + out.slice(1) + post;
    return pre + out + post;
  }

  function encodeQNDT(text) {
    if (!text) return '';
    return text.split(/(\s+)/).map((tok) => (/^\s+$/.test(tok) ? tok : encodeQNDTWord(tok))).join('');
  }

  // --- Phần 1: Hệ thống Ẩn dấu ---
  function detectCamRanhMode(text, keyword) {
    const kw = alphaOnlyUpper(keyword);
    const segments = splitTokens(text, 'auto');
    if (!kw || !segments.length || segments.length !== kw.length) return 'number';
    const heads = segments.map((seg) => {
      const clean = seg.replace(/[^A-Za-z]/g, '').toUpperCase();
      return clean[0] || '';
    }).sort().join('');
    const sortedKw = kw.split('').sort().join('');
    return heads === sortedKw ? 'letter' : 'number';
  }

  function detectMorseConfig(text, flipped) {
    const t = (text || '').trim();
    if (!t) {
      return { preset: 'standard', dotChars: '.', dashChars: '-', label: 'Chuẩn (. và -)' };
    }
    const stripped = t.replace(/[\s,;/]+/g, '');
    if (!stripped) {
      return { preset: 'standard', dotChars: '.', dashChars: '-', label: 'Chuẩn (. và -)' };
    }
    // 1) Standard Morse symbols
    if (/^[.·•\-_–—−]+$/.test(stripped)) {
      if (flipped) {
        return { preset: 'custom', dotChars: '-_–—−', dashChars: '.·•', label: 'Chuẩn (đã đảo)' };
      }
      return { preset: 'standard', dotChars: '.', dashChars: '-', label: 'Chuẩn (. và -)' };
    }
    // Remove trailing sentence punctuation (. ? !) for non-standard Morse detection
    const core = stripped.replace(/[.?!]+$/g, '') || stripped;
    // 2) Exactly 2 unique symbols (e.g., 1 & 2, A & B, x & o)
    const uniq = Array.from(new Set(Array.from(core)));
    if (uniq.length === 2) {
      uniq.sort();
      const dot = flipped ? uniq[1] : uniq[0];
      const dash = flipped ? uniq[0] : uniq[1];
      return { preset: 'custom', dotChars: dot, dashChars: dash, label: `${dot} = . / ${dash} = -` };
    }
    // 3) Multiple digits -> even/odd
    if (/^[0-9]+$/.test(core)) {
      if (flipped) {
        return { preset: 'oddeven', dotChars: '', dashChars: '', label: 'Số lẻ = . / Số chẵn = -' };
      }
      return { preset: 'evenodd', dotChars: '', dashChars: '', label: 'Số chẵn = . / Số lẻ = -' };
    }
    return { preset: 'custom', dotChars: uniq[0] || '.', dashChars: uniq[1] || '-', label: 'Tự định nghĩa' };
  }

  function detectMagicAction(text) {
    const t = (text || '').trim();
    if (!t) return 'decode';
    const hasDigits = /\d/.test(t);
    const hasLetters = /[A-Za-zÀ-ỹĐđ]/.test(t);
    if (hasDigits && !hasLetters) return 'decode';
    if (hasLetters && !hasDigits) return 'encode';
    return 'decode';
  }

  function detectQndtMode(text) {
    const t = (text || '').trim();
    if (!t) return 'decode';
    // Contains any Vietnamese diacritic or đ/Đ -> encode to QNDT
    if (/[À-ỹĐđ]/.test(t)) return 'encode';
    return 'decode';
  }

  function splitTokens(text, delimiter) {
    const t = (text || '').trim();
    if (!t) return [];
    if (delimiter === 'dash') {
      return t.split(/\s*[-–—]\s*/).filter(Boolean);
    }
    if (delimiter === 'comma') {
      return t.split(/\s*[,;]\s*/).filter(Boolean);
    }
    if (delimiter === 'slash') {
      return t.split(/\s*\/\s*/).filter(Boolean);
    }
    if (delimiter === 'space') {
      return t.split(/\s+/).filter(Boolean);
    }
    if (delimiter === 'line') {
      return t.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    }
    // auto: prefer dash/slash/comma if present, otherwise whitespace
    if (/[-–—]/.test(t)) return t.split(/\s*[-–—]\s*/).filter(Boolean);
    if (/\//.test(t)) return t.split(/\s*\/\s*/).filter(Boolean);
    if (/[,;]/.test(t)) return t.split(/\s*[,;]\s*/).filter(Boolean);
    return t.split(/\s+/).filter(Boolean);
  }

  function parseCyclePattern(patternStr) {
    // Supports "B1 L1", "L3 B2 L2 B3", "1b 1l", "t3 s2" (take/skip)
    const str = (patternStr || '').trim().toUpperCase();
    const steps = [];
    const re = /([LBTSK])\s*(\d+)|(\d+)\s*([LBTSK])/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      const letter = m[1] || m[4];
      const count = parseInt(m[2] || m[3], 10);
      if (count > 0) {
        const take = letter === 'L' || letter === 'T';
        steps.push({ take, count });
      }
    }
    return steps;
  }

  function applyCyclePattern(text, opts) {
    const {
      unit = 'char', // 'char' | 'word'
      pattern = 'B1 L1',
      keepSpaces = false,
      invert = false,
      reverseResult = false
    } = opts || {};

    const steps = parseCyclePattern(pattern);
    if (!steps.length) return { kept: '', dropped: '', steps: [] };

    if (unit === 'word') {
      const items = (text || '').trim().split(/[\s,;]+/).filter(Boolean);
      const kept = [];
      const dropped = [];
      let idx = 0;
      let stepIdx = 0;
      while (idx < items.length) {
        const st = steps[stepIdx % steps.length];
        const isTake = invert ? !st.take : st.take;
        for (let c = 0; c < st.count && idx < items.length; c++, idx++) {
          if (isTake) kept.push(items[idx]);
          else dropped.push(items[idx]);
        }
        stepIdx++;
      }
      if (reverseResult) {
        kept.reverse();
        dropped.reverse();
      }
      return { kept: kept.join(' '), dropped: dropped.join(' '), steps };
    }

    // Character mode: keep whitespace as word separators without consuming cycle steps,
    // and ignore group separator punctuation (-, –, —, /, ,, ., ;, ?, !)
    const kept = [];
    const dropped = [];
    let stepIdx = 0;
    let remaining = steps[0].count;
    let currentTake = invert ? !steps[0].take : steps[0].take;

    for (const ch of Array.from(text || '')) {
      if (/\s/.test(ch)) {
        if (keepSpaces) {
          if (kept.length && kept[kept.length - 1] !== ' ') kept.push(' ');
          if (dropped.length && dropped[dropped.length - 1] !== ' ') dropped.push(' ');
        }
        continue;
      }
      if (/[-–—/,.;:?!]/.test(ch)) {
        continue;
      }
      if (currentTake) kept.push(ch);
      else dropped.push(ch);

      remaining--;
      if (remaining <= 0) {
        stepIdx++;
        const next = steps[stepIdx % steps.length];
        remaining = next.count;
        currentTake = invert ? !next.take : next.take;
      }
    }

    let keptStr = kept.join('').trim();
    let droppedStr = dropped.join('').trim();
    if (reverseResult) {
      keptStr = Array.from(keptStr).reverse().join('');
      droppedStr = Array.from(droppedStr).reverse().join('');
    }
    return { kept: keptStr, dropped: droppedStr, steps };
  }

  function getKeywordOrder(keyword) {
    const kw = alphaOnlyUpper(keyword);
    const indexed = kw.split('').map((ch, idx) => ({ ch, idx }));
    indexed.sort((a, b) => (a.ch === b.ch ? a.idx - b.idx : a.ch.localeCompare(b.ch)));
    const rank = new Array(kw.length);
    indexed.forEach((item, pos) => {
      rank[item.idx] = pos + 1; // 1-based
    });
    return { keyword: kw, rank };
  }

  function decodeCamRanhTransposition(text, keyword, mode) {
    const kw = alphaOnlyUpper(keyword);
    if (!kw) return { error: 'Vui lòng nhập từ khoá', result: '', table: [] };

    const segments = splitTokens(text, 'auto');
    if (!segments.length) return { result: '', table: [], keyword: kw };

    const { rank } = getKeywordOrder(kw);
    let columns = [];

    if (mode === 'letter') {
      // Chữ đối chữ: mỗi đoạn bắt đầu bằng 1 chữ trong từ khoá
      const used = new Set();
      const mapByChar = {};
      segments.forEach((seg) => {
        const clean = seg.replace(/[^A-Za-z]/g, '').toUpperCase();
        if (!clean) return;
        const head = clean[0];
        const body = clean.slice(1);
        if (!mapByChar[head]) mapByChar[head] = [];
        mapByChar[head].push(body);
      });
      columns = kw.split('').map((ch) => {
        const list = mapByChar[ch];
        if (list && list.length) return list.shift();
        used.add(ch);
        return '';
      });
    } else {
      // Chữ đối số: đoạn 1 ứng với rank=1, đoạn 2 ứng với rank=2...
      columns = rank.map((r) => {
        const seg = segments[r - 1] || '';
        return seg.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      });
    }

    const maxLen = Math.max(...columns.map((c) => c.length), 0);
    const rows = [];
    for (let r = 0; r < maxLen; r++) {
      let line = '';
      for (let c = 0; c < columns.length; c++) {
        line += columns[c][r] || '';
      }
      rows.push(line);
    }

    return {
      result: rows.join(''),
      keyword: kw,
      rank,
      columns,
      maxLen
    };
  }

  function encodeCamRanhTransposition(text, keyword, mode) {
    const kw = alphaOnlyUpper(keyword);
    const clean = alphaOnlyUpper(text);
    if (!kw || !clean) return { result: '', keyword: kw, rank: [] };

    const { rank } = getKeywordOrder(kw);
    const cols = Array.from({ length: kw.length }, () => '');
    for (let i = 0; i < clean.length; i++) {
      cols[i % kw.length] += clean[i];
    }

    if (mode === 'letter') {
      return {
        result: cols.map((col, idx) => kw[idx] + col).join(' - '),
        keyword: kw,
        rank
      };
    }

    const ordered = new Array(kw.length);
    rank.forEach((r, idx) => {
      ordered[r - 1] = cols[idx];
    });
    return {
      result: ordered.join(' - '),
      keyword: kw,
      rank
    };
  }

  // --- Phần 3: Hệ thống Thay thế ---
  function caesarDecode(text, shift, reverse) {
    // shift: plainIdx = (cipherIdx - shift) mod 26, or reverse: plainIdx = mod26(shift - cipherIdx)
    return Array.from(text || '').map((ch) => {
      const upper = ch.toUpperCase();
      const idx = ALPHABET.indexOf(upper);
      if (idx === -1) return ch;
      const plainIdx = reverse ? mod26(shift - idx) : mod26(idx - shift);
      const out = ALPHABET[plainIdx];
      return ch === ch.toLowerCase() ? out.toLowerCase() : out;
    }).join('');
  }

  function scoreVietnamesePlain(text) {
    // Simple heuristic to float likely Vietnamese/QNDT solutions to the top
    const upper = (text || '').toUpperCase();
    let score = 0;
    const common = ['LA', 'VA', 'CO', 'CUA', 'NGUOI', 'TRONG', 'KHONG', 'THAY', 'ANH', 'EM', 'TEN', 'NAY', 'HAY', 'DEN', 'CHO', 'VOI', 'MOI', 'NHU', 'CON', 'TIN', 'GI', 'AI', 'LAF', 'VAF', 'DDEEN', 'DD', 'NG', 'NH', 'TH', 'CH', 'PH', 'TR'];
    common.forEach((tok) => {
      if (upper.includes(tok)) score += tok.length;
    });
    const rare = (upper.match(/[QZWJK]/g) || []).length;
    score -= rare * 1.5;
    return score;
  }

  function compactDecodedLetters(str) {
    // Collapse separators between decoded letters inside words, turn word separators (-, /) into spaces
    return (str || '')
      .replace(/([A-Za-z])[.,;\s]+(?=[A-Za-z](?:\b|[.,;\s]|$))/g, '$1')
      .replace(/\s*[-\/–—]\s*/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function letterToNumberDecode(text, anchorLetter, anchorNum, opts) {
    const { step = 1, reverse = false, joinLetters = true } = opts || {};
    const aIdx = ALPHABET.indexOf(alphaOnlyUpper(anchorLetter)[0] || 'A');
    const numStep = Math.max(1, parseInt(step, 10) || 1);
    const numAnchor = parseInt(anchorNum, 10);

    // Replace all integer sequences inside text using exact offset math
    const raw = (text || '').replace(/\d+/g, (m) => {
      const n = parseInt(m, 10);
      const rawDiff = n - numAnchor;
      if (numStep > 1) {
        if (rawDiff % numStep !== 0) return m;
        const offset = rawDiff / numStep;
        const idx = reverse ? mod26(aIdx - offset) : mod26(aIdx + offset);
        return ALPHABET[idx];
      }
      const idx = reverse ? mod26(aIdx - rawDiff) : mod26(aIdx + rawDiff);
      return ALPHABET[idx];
    });
    return joinLetters ? compactDecodedLetters(raw) : raw;
  }

  function dualSubDecode(text, plainAnchor, cipherLetterAnchor, cipherNumAnchor, opts) {
    // Example: I (bạch văn) = R (chữ mã) = 1 (số mã)
    const pIdx = ALPHABET.indexOf(alphaOnlyUpper(plainAnchor)[0] || 'A');
    const cIdx = ALPHABET.indexOf(alphaOnlyUpper(cipherLetterAnchor)[0] || 'A');
    const numAnchor = parseInt(cipherNumAnchor, 10) || 1;
    const step = Math.max(1, parseInt((opts && opts.step) || 1, 10));
    const reverseLetter = !!(opts && opts.reverseLetter);
    const reverseNum = !!(opts && opts.reverseNum);

    const numToChar = {};
    for (let i = 0; i < 26; i++) {
      const ch = ALPHABET[reverseNum ? mod26(pIdx - i) : mod26(pIdx + i)];
      const n = numAnchor + i * step;
      numToChar[n] = ch;
      if (step === 1) {
        const w = ((n - 1) % 26 + 26) % 26 + 1;
        if (numToChar[w] === undefined) numToChar[w] = ch;
      }
    }

    const letterShift = mod26(cIdx - pIdx);

    return (text || '').replace(/\d+|[A-Za-z]/g, (tok) => {
      if (/^\d+$/.test(tok)) {
        const n = parseInt(tok, 10);
        if (numToChar[n] !== undefined) return numToChar[n];
        const w = ((n - 1) % 26 + 26) % 26 + 1;
        return numToChar[w] || tok;
      }
      const idx = ALPHABET.indexOf(tok.toUpperCase());
      const outIdx = reverseLetter ? mod26(cIdx + pIdx - idx) : mod26(idx - letterShift);
      return ALPHABET[outIdx];
    });
  }

  function buildCamRanhSubMap(keyword) {
    const kw = alphaOnlyUpper(keyword);
    const seen = new Set();
    const cipherAlpha = [];
    for (const ch of kw + ALPHABET) {
      if (!seen.has(ch)) {
        seen.add(ch);
        cipherAlpha.push(ch);
      }
    }
    const encodeMap = {};
    const decodeMap = {};
    for (let i = 0; i < 26; i++) {
      encodeMap[ALPHABET[i]] = cipherAlpha[i];
      decodeMap[cipherAlpha[i]] = ALPHABET[i];
    }
    return { cipherAlpha: cipherAlpha.join(''), encodeMap, decodeMap };
  }

  function camRanhSub(text, keyword, mode) {
    const { cipherAlpha, encodeMap, decodeMap } = buildCamRanhSubMap(keyword);
    const map = mode === 'encode' ? encodeMap : decodeMap;
    const result = Array.from(text || '').map((ch) => {
      const up = ch.toUpperCase();
      if (!map[up]) return ch;
      const out = map[up];
      return ch === ch.toLowerCase() ? out.toLowerCase() : out;
    }).join('');
    return { result, cipherAlpha };
  }

  // --- Morse biến thể ---
  function decodeCustomMorse(text, opts) {
    const {
      preset = 'standard', // 'standard' | 'evenodd' | 'oddeven' | 'custom'
      dotChars = '.',
      dashChars = '-',
      sep = ''
    } = opts || {};

    let isDot = () => false;
    let isDash = () => false;

    if (preset === 'standard') {
      isDot = (c) => c === '.' || c === '·' || c === '•';
      isDash = (c) => c === '-' || c === '_' || c === '–' || c === '—' || c === '−';
    } else if (preset === 'evenodd') {
      isDot = (c) => /[02468]/.test(c);
      isDash = (c) => /[13579]/.test(c);
    } else if (preset === 'oddeven') {
      isDot = (c) => /[13579]/.test(c);
      isDash = (c) => /[02468]/.test(c);
    } else {
      const dSet = new Set(Array.from(dotChars || ''));
      const tSet = new Set(Array.from(dashChars || ''));
      isDot = (c) => dSet.has(c) || dSet.has(c.toUpperCase()) || dSet.has(c.toLowerCase());
      isDash = (c) => tSet.has(c) || tSet.has(c.toUpperCase()) || tSet.has(c.toLowerCase());
    }

    const words = (text || '').trim().split(/\s*\/\s*|\s{2,}/);
    const decodedWords = [];
    const morseWords = [];

    words.forEach((w) => {
      if (!w.trim()) return;
      const tokens = sep
        ? w.split(sep).filter(Boolean)
        : w.split(/[,;\s]+/).filter(Boolean);
      const mChars = [];
      const dChars = [];
      tokens.forEach((tok) => {
        let m = '';
        for (const c of tok) {
          if (isDot(c)) m += '.';
          else if (isDash(c)) m += '-';
        }
        if (m) {
          mChars.push(m);
          dChars.push(MORSE_TO_CHAR[m] || '?');
        }
      });
      morseWords.push(mChars.join(' '));
      decodedWords.push(dChars.join(''));
    });

    return {
      morse: morseWords.join(' / '),
      result: decodedWords.join(' ')
    };
  }

  // --- Ma phương 5x5 ---
  const MAGIC_NUM_TO_CHAR = {};
  const MAGIC_CHAR_TO_NUM = {};
  (function initMagic() {
    let idx = 0;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const ch = ALPHABET[idx++]; // A..Y
        const num = MAGIC_SQUARE_GRID[r][c];
        MAGIC_NUM_TO_CHAR[num] = ch;
        MAGIC_CHAR_TO_NUM[ch] = num;
      }
    }
  })();

  function decodeMagicSquare(text, reverseAlpha) {
    const raw = (text || '').replace(/\d+/g, (tok) => {
      const n = parseInt(tok, 10);
      const ch = MAGIC_NUM_TO_CHAR[n];
      if (!ch) return tok;
      if (!reverseAlpha) return ch;
      const idx = 24 - ALPHABET.indexOf(ch);
      return ALPHABET[idx] || ch;
    });
    return compactDecodedLetters(raw);
  }

  function encodeMagicSquare(text, reverseAlpha) {
    const clean = stripDiacritics(text || '').toUpperCase();
    return clean.split(/\s+/).map((word) => {
      const nums = [];
      for (const ch of word) {
        if (!/[A-Z]/.test(ch)) continue;
        let lookup = ch === 'Z' ? 'Y' : ch;
        if (reverseAlpha) {
          lookup = ALPHABET[24 - ALPHABET.indexOf(lookup)];
        }
        nums.push(MAGIC_CHAR_TO_NUM[lookup]);
      }
      return nums.join('.');
    }).filter(Boolean).join(' - ');
  }

  // --- Phần 4: Hệ thống Tọa độ ---
  function buildCoordTable(colsRaw, rowsRaw, opts) {
    const { fillOrder = 'row', alphabet = ALPHABET.slice(0, 25) } = opts || {};
    const cols = (colsRaw || '').split(/[,;\n\r\t|]+/).map((s) => s.trim()).filter(Boolean);
    const rows = (rowsRaw || '').split(/[,;\n\r\t|]+/).map((s) => s.trim()).filter(Boolean);
    const alpha = alphabet;
    const grid = [];
    for (let r = 0; r < rows.length; r++) {
      grid.push(new Array(cols.length).fill(''));
    }
    let idx = 0;
    if (fillOrder === 'col') {
      for (let c = 0; c < cols.length; c++) {
        for (let r = 0; r < rows.length; r++) {
          if (idx < alpha.length) grid[r][c] = alpha[idx++];
        }
      }
    } else {
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < cols.length; c++) {
          if (idx < alpha.length) grid[r][c] = alpha[idx++];
        }
      }
    }
    return { cols, rows, grid };
  }

  function decodeCoordText(text, table, pairOrder) {
    // pairOrder: 'col-row' | 'row-col'
    const { cols, rows, grid } = table;
    if (!cols.length || !rows.length) return '';

    const norm = (s) => s.toLowerCase().trim();
    const normCols = cols.map((label, idx) => ({ label: norm(label), idx })).sort((a, b) => b.label.length - a.label.length);
    const normRows = rows.map((label, idx) => ({ label: norm(label), idx })).sort((a, b) => b.label.length - a.label.length);

    const segments = splitTokens(text, 'comma');
    const out = segments.map((seg) => {
      const s = norm(seg);
      // 1) Fast exact-pair match when segment has two tokens like "1 2" or "1/2"
      const pair = s.split(/[\s./-]+/).filter(Boolean);
      if (pair.length === 2) {
        const a = pair[0];
        const b = pair[1];
        const cFirst = normCols.find((c) => c.label === a);
        const rSecond = normRows.find((r) => r.label === b);
        const rFirst = normRows.find((r) => r.label === a);
        const cSecond = normCols.find((c) => c.label === b);
        if (pairOrder === 'row-col' && rFirst && cSecond && grid[rFirst.idx] && grid[rFirst.idx][cSecond.idx]) {
          return grid[rFirst.idx][cSecond.idx];
        }
        if (cFirst && rSecond && grid[rSecond.idx] && grid[rSecond.idx][cFirst.idx]) {
          return grid[rSecond.idx][cFirst.idx];
        }
        if (rFirst && cSecond && grid[rFirst.idx] && grid[rFirst.idx][cSecond.idx]) {
          return grid[rFirst.idx][cSecond.idx];
        }
      }

      // 2) General phrase match: longest label first, non-overlapping spans
      const firstList = pairOrder === 'row-col' ? normRows : normCols;
      const secondList = pairOrder === 'row-col' ? normCols : normRows;
      let firstIdx = -1;
      let usedStart = -1;
      let usedEnd = -1;
      for (const item of firstList) {
        const pos = s.indexOf(item.label);
        if (pos !== -1) {
          firstIdx = item.idx;
          usedStart = pos;
          usedEnd = pos + item.label.length;
          break;
        }
      }
      if (firstIdx === -1) return '';

      // Mask matched region so shorter/same labels match the OTHER coordinate
      const masked = s.slice(0, usedStart) + '\u0000'.repeat(usedEnd - usedStart) + s.slice(usedEnd);
      let secondIdx = -1;
      for (const item of secondList) {
        if (masked.indexOf(item.label) !== -1) {
          secondIdx = item.idx;
          break;
        }
      }
      if (secondIdx === -1) return '';

      const rIdx = pairOrder === 'row-col' ? firstIdx : secondIdx;
      const cIdx = pairOrder === 'row-col' ? secondIdx : firstIdx;
      return (grid[rIdx] && grid[rIdx][cIdx]) || '';
    });
    return out.join('');
  }

  function buildCompassTable(anchorDir, anchorRow, anchorLetter) {
    const dirIdx = Math.max(0, COMPASS_DIRS.indexOf(anchorDir || 'Đ'));
    const rowIdx = Math.max(0, (parseInt(anchorRow, 10) || 1) - 1);
    const letterIdx = Math.max(0, ALPHABET.indexOf(alphaOnlyUpper(anchorLetter || 'A')[0] || 'A'));

    const anchorSlot = rowIdx * 8 + dirIdx;
    const totalSlots = 32; // 4 rows x 8 cols
    const grid = Array.from({ length: 4 }, () => Array(8).fill(''));
    const map = {};

    for (let slot = 0; slot < totalSlots; slot++) {
      const r = Math.floor(slot / 8);
      const c = slot % 8;
      // Only fill 26 letters starting from offset
      const offset = slot - anchorSlot;
      if (offset >= 0 && offset + letterIdx < 26) {
        const ch = ALPHABET[offset + letterIdx];
        grid[r][c] = ch;
        map[`${COMPASS_DIRS[c]}${r + 1}`] = ch;
      } else if (anchorSlot > 0) {
        // Wrap around A-Z so shifting anchor fills the entire 26-letter sequence
        const alphaPos = mod26(letterIdx + offset);
        const ch = ALPHABET[alphaPos];
        grid[r][c] = ch;
        map[`${COMPASS_DIRS[c]}${r + 1}`] = ch;
      }
    }
    return { dirs: COMPASS_DIRS, grid, map };
  }

  function decodeCompass(text, anchorDir, anchorRow, anchorLetter) {
    const table = buildCompassTable(anchorDir, anchorRow, anchorLetter);
    // Match optional repeat count + direction + row number, e.g. 2B1, ĐN3, TN2, Đ1
    const re = /(\d+)?(ĐN|TN|ĐB|TB|Đ|T|N|B)(\d)/gi;
    const raw = (text || '').replace(re, (full, repeat, dir, row) => {
      const key = dir.toUpperCase() + row;
      const ch = table.map[key];
      if (!ch) return full;
      const count = repeat ? parseInt(repeat, 10) : 1;
      return ch.repeat(Math.min(count, 10));
    });
    return { result: compactDecodedLetters(raw), table };
  }

  function decodeTriangle(text) {
    // Supports "-1,2; 5; -1,1; 2.2 / ..." and "3/2, 3/3, 4/2"
    const groups = (text || '').split(/\s*[-–—]\s*|\s*\/\s*(?![^\s,;])/);
    // Better: split by word separators ' - ' or ' / ' (only when surrounded by spaces or standalone slash with coords using comma/dot)
    const usesSlashForPair = /\d+\/\d+/.test(text || '');
    const wordChunks = usesSlashForPair
      ? (text || '').split(/\s*[-–—]\s*/)
      : (text || '').split(/\s*\/\s*/);

    const decodedWords = wordChunks.map((chunk) => {
      const tokens = chunk.split(/[;\s]+/).filter(Boolean);
      const chars = [];
      tokens.forEach((raw) => {
        const clean = raw.replace(/[.?]+$/g, '').trim();
        if (!clean) return;
        // Handle "x,y" or "x.y" or "x/y" or single "y"
        const m = clean.match(/^(-?\d+)(?:[,./](\d+))?$/);
        if (m) {
          let x, y;
          if (m[2] !== undefined) {
            x = parseInt(m[1], 10);
            y = parseInt(m[2], 10);
          } else {
            x = 0;
            y = parseInt(m[1], 10);
          }
          const ch = TRIANGLE_BY_XY[`${x},${y}`];
          if (ch) chars.push(ch);
          else chars.push(`[${clean}]`);
        }
      });
      return chars.join('');
    });

    return decodedWords.filter(Boolean).join(' ');
  }

  global.MatThuCiphers = {
    ALPHABET,
    MORSE_TO_CHAR,
    CHAR_TO_MORSE,
    MAGIC_SQUARE_GRID,
    MAGIC_NUM_TO_CHAR,
    MAGIC_CHAR_TO_NUM,
    COMPASS_DIRS,
    TRIANGLE_ROWS,
    TRIANGLE_COORDS,
    TRIANGLE_BY_XY,
    TRIANGLE_BY_CHAR,
    stripDiacritics,
    alphaOnlyUpper,
    decodeQNDT,
    encodeQNDT,

    detectCamRanhMode,
    detectMorseConfig,
    detectMagicAction,
    detectQndtMode,
    splitTokens,
    parseCyclePattern,
    applyCyclePattern,




    getKeywordOrder,
    decodeCamRanhTransposition,
    encodeCamRanhTransposition,
    caesarDecode,
    scoreVietnamesePlain,
    letterToNumberDecode,
    dualSubDecode,
    buildCamRanhSubMap,
    camRanhSub,
    decodeCustomMorse,
    decodeMagicSquare,
    encodeMagicSquare,
    buildCoordTable,
    decodeCoordText,
    buildCompassTable,
    decodeCompass,
    decodeTriangle
  };
})(window);
