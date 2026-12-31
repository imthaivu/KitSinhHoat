(function (global) {
  'use strict';

  // Chuồng bò (PDF trang 28-29):
  // 3x3 grid: AB | CD | EF / GH | IJ | KL / MN | OP | QR
  // X grid: ST (top), WX (left), YZ (right), UV (bottom)
  // First letter in cell = dot on left (or top for vertical pair? PDF p.29 shows dot on left = 1st, dot on right = 2nd)
  const COW_CELLS = [
    { chars: 'AB', borders: 'rb' },
    { chars: 'CD', borders: 'lrb' },
    { chars: 'EF', borders: 'lb' },
    { chars: 'GH', borders: 'trb' },
    { chars: 'IJ', borders: 'tlrb' },
    { chars: 'KL', borders: 'tlb' },
    { chars: 'MN', borders: 'tr' },
    { chars: 'OP', borders: 'tlr' },
    { chars: 'QR', borders: 'tl' }
  ];

  const COW_X = [
    { chars: 'ST', shape: 'top' },
    { chars: 'WX', shape: 'left' },
    { chars: 'YZ', shape: 'right' },
    { chars: 'UV', shape: 'bottom' }
  ];

  const COW_MAP = {};
  COW_CELLS.forEach((cell) => {
    COW_MAP[cell.chars[0]] = { type: 'grid', borders: cell.borders, dot: 0 };
    COW_MAP[cell.chars[1]] = { type: 'grid', borders: cell.borders, dot: 1 };
  });
  COW_X.forEach((cell) => {
    COW_MAP[cell.chars[0]] = { type: 'x', shape: cell.shape, dot: 0 };
    COW_MAP[cell.chars[1]] = { type: 'x', shape: cell.shape, dot: 1 };
  });

  function renderCowSVG(letter, size = 34) {
    const ch = (letter || '').toUpperCase();
    const spec = COW_MAP[ch];
    if (!spec) return '';
    const stroke = 'currentColor';
    const sw = 2.6;
    let body = '';

    if (spec.type === 'grid') {
      const b = spec.borders;
      if (b.includes('t')) body += `<line x1="6" y1="6" x2="34" y2="6" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
      if (b.includes('b')) body += `<line x1="6" y1="34" x2="34" y2="34" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
      if (b.includes('l')) body += `<line x1="6" y1="6" x2="6" y2="34" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
      if (b.includes('r')) body += `<line x1="34" y1="6" x2="34" y2="34" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
      const dx = spec.dot === 0 ? 15 : 25;
      body += `<circle cx="${dx}" cy="20" r="2.7" fill="${stroke}"/>`;
    } else {
      if (spec.shape === 'top') {
        body += `<polyline points="6,8 20,30 34,8" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
        const dx = spec.dot === 0 ? 16 : 24;
        body += `<circle cx="${dx}" cy="13" r="2.5" fill="${stroke}"/>`;
      } else if (spec.shape === 'bottom') {
        body += `<polyline points="6,32 20,10 34,32" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
        const dx = spec.dot === 0 ? 16 : 24;
        body += `<circle cx="${dx}" cy="27" r="2.5" fill="${stroke}"/>`;
      } else if (spec.shape === 'left') {
        body += `<polyline points="8,6 30,20 8,34" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
        const dy = spec.dot === 0 ? 15.5 : 24.5;
        body += `<circle cx="14" cy="${dy}" r="2.5" fill="${stroke}"/>`;
      } else if (spec.shape === 'right') {
        body += `<polyline points="32,6 10,20 32,34" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
        const dy = spec.dot === 0 ? 15.5 : 24.5;
        body += `<circle cx="26" cy="${dy}" r="2.5" fill="${stroke}"/>`;
      }
    }

    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
  }

  // Chuồng bồ câu (PDF trang 28):
  // Grid 1 (nét thẳng): A B C / D E F / G H I
  // Grid 2 (nét cong/tròn ở góc giao): J K L / M N O / P Q R (J,K,L,M,O,P,Q,R have curved sides near center N circle)
  // Grid 3 (nét xiên chéo): S T U / V W X / Y Z
  const DOVE_CELLS_1 = [
    { ch: 'A', b: 'rb' }, { ch: 'B', b: 'lrb' }, { ch: 'C', b: 'lb' },
    { ch: 'D', b: 'trb' }, { ch: 'E', b: 'tlrb' }, { ch: 'F', b: 'tlb' },
    { ch: 'G', b: 'tr' }, { ch: 'H', b: 'tlr' }, { ch: 'I', b: 'tl' }
  ];

  const DOVE_MAP = {};
  DOVE_CELLS_1.forEach((c) => {
    DOVE_MAP[c.ch] = { set: 1, b: c.b };
  });

  // Set 2 (J..R): circle intersects a 3x3 cross
  const DOVE_CELLS_2 = [
    { ch: 'J', b: 'rb' }, { ch: 'K', b: 'lrb' }, { ch: 'L', b: 'lb' },
    { ch: 'M', b: 'trb' }, { ch: 'N', b: 'circle' }, { ch: 'O', b: 'tlb' },
    { ch: 'P', b: 'tr' }, { ch: 'Q', b: 'tlr' }, { ch: 'R', b: 'tl' }
  ];
  DOVE_CELLS_2.forEach((c) => {
    DOVE_MAP[c.ch] = { set: 2, b: c.b };
  });

  // Set 3 (S..Z): slanted / tilted cross lines
  const DOVE_CELLS_3 = [
    { ch: 'S', b: 'rb' }, { ch: 'T', b: 'lrb' }, { ch: 'U', b: 'lb' },
    { ch: 'V', b: 'trb' }, { ch: 'W', b: 'tlrb' }, { ch: 'X', b: 'tlb' },
    { ch: 'Y', b: 'tr' }, { ch: 'Z', b: 'tl' }
  ];
  DOVE_CELLS_3.forEach((c) => {
    DOVE_MAP[c.ch] = { set: 3, b: c.b };
  });

  function renderDoveSVG(letter, size = 34) {
    const ch = (letter || '').toUpperCase();
    const spec = DOVE_MAP[ch];
    if (!spec) return '';
    const stroke = 'currentColor';
    const sw = 2.5;
    let body = '';

    if (spec.set === 1) {
      const b = spec.b;
      if (b.includes('t')) body += `<line x1="6" y1="6" x2="34" y2="6" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
      if (b.includes('b')) body += `<line x1="6" y1="34" x2="34" y2="34" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
      if (b.includes('l')) body += `<line x1="6" y1="6" x2="6" y2="34" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
      if (b.includes('r')) body += `<line x1="34" y1="6" x2="34" y2="34" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
    } else if (spec.set === 2) {
      // Drawn using curved inner corners / circle motif matching PDF p.28
      const b = spec.b;
      if (b === 'circle') {
        body += `<circle cx="20" cy="20" r="12" fill="none" stroke="${stroke}" stroke-width="${sw}"/>`;
      } else if (ch === 'J') {
        body += `<path d="M 32 6 L 26 24 Q 24 28 6 32" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'K') {
        body += `<path d="M 8 6 L 14 26 Q 20 34 26 26 L 32 6" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'L') {
        body += `<path d="M 8 6 L 14 24 Q 16 28 34 32" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'M') {
        body += `<path d="M 6 10 Q 26 12 26 20 Q 26 28 6 30" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'O') {
        body += `<path d="M 34 10 Q 14 12 14 20 Q 14 28 34 30" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'P') {
        body += `<path d="M 6 8 Q 24 12 26 16 L 32 34" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'Q') {
        body += `<path d="M 8 34 L 14 14 Q 20 6 26 14 L 32 34" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'R') {
        body += `<path d="M 34 8 Q 16 12 14 16 L 8 34" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      }
    } else if (spec.set === 3) {
      // Slanted / concave diamond-grid motif (PDF p.28: S T U / V W X / Y Z)
      if (ch === 'S') {
        body += `<path d="M 6 30 L 34 30 M 32 6 L 26 30" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'T') {
        body += `<path d="M 8 6 L 13 30 L 27 30 L 32 6" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'U') {
        body += `<path d="M 8 6 L 14 30 L 34 30" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'V') {
        body += `<path d="M 6 10 Q 18 10 20 6 Q 22 20 34 30 M 6 30 L 34 30" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'W') {
        body += `<path d="M 6 10 L 34 10 M 6 30 L 34 30 M 12 10 L 14 30 M 28 10 L 26 30" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'X') {
        body += `<path d="M 6 30 L 34 30 M 20 6 L 6 30 M 20 6 Q 22 20 34 10" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'Y') {
        body += `<path d="M 8 10 L 32 10 M 16 10 L 8 34 M 28 10 L 32 34" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      } else if (ch === 'Z') {
        body += `<path d="M 8 10 L 32 10 M 12 10 L 8 34 M 24 10 L 32 34" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      }
    }

    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
  }

  global.MatThuPigpen = {
    COW_MAP,
    DOVE_MAP,
    renderCowSVG,
    renderDoveSVG
  };
})(window);
