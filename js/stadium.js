// Blok stadyum: her 10 sayfa = 1 blok. Bloklar sabit bir sırayla yerleşir.
export const PAGES_PER_BLOCK = 10;
const W = 36, H = 18, C = 10;

function blueprint() {
  const list = [];
  const add = (x, y, type) => list.push({ x, y, type });
  for (let x = 0; x < W; x++) add(x, 17, 'dirt');
  for (let x = 0; x < W; x++) add(x, 16, 'grass');
  // kaleler
  [[8, 15], [8, 14], [8, 13], [9, 13], [10, 13]].forEach(([x, y]) => add(x, y, 'post'));
  [[27, 15], [27, 14], [27, 13], [26, 13], [25, 13]].forEach(([x, y]) => add(x, y, 'post'));
  // tribünler: alttan yukarı, sol ve sağ sırayla
  for (let y = 15; y >= 9; y--) {
    for (let c = 0; c <= 6; c++) {
      const top = 9 + c;
      if (y >= top) {
        const seat = (y + c) % 2 ? 'seatA' : 'seatB';
        add(c, y, seat);
        add(W - 1 - c, y, seat);
      }
    }
  }
  // çatılar
  for (let x = 0; x <= 7; x++) { add(x, 8, 'roof'); add(W - 1 - x, 8, 'roof'); }
  // ışık direkleri
  for (let y = 7; y >= 3; y--) { add(1, y, 'pole'); add(W - 2, y, 'pole'); }
  [0, 1, 2].forEach((x) => { add(x, 2, 'lamp'); add(W - 1 - x, 2, 'lamp'); });
  // skor tabelası
  for (let y = 12; y >= 7; y--) { add(14, y, 'pole'); add(21, y, 'pole'); }
  for (let y = 6; y >= 2; y--) for (let x = 13; x <= 22; x++) add(x, y, y === 2 || y === 6 || x === 13 || x === 22 ? 'frame' : 'board');
  // bayraklar
  for (let y = 7; y >= 5; y--) { add(4, y, 'pole'); add(W - 5, y, 'pole'); }
  add(5, 5, 'flagA'); add(W - 6, 5, 'flagA'); add(5, 6, 'flagB'); add(W - 6, 6, 'flagB');
  return list;
}
export const BLUEPRINT = blueprint();
export const BLOCKS_PER_STADIUM = BLUEPRINT.length;

const shade = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('');
};

export function stadiumInfo(totalPages) {
  const blocks = Math.floor(totalPages / PAGES_PER_BLOCK);
  const season = Math.floor(blocks / BLOCKS_PER_STADIUM) + 1;
  const built = blocks % BLOCKS_PER_STADIUM;
  const toNext = PAGES_PER_BLOCK - (totalPages % PAGES_PER_BLOCK);
  return { blocks, season, built, toNext, total: BLOCKS_PER_STADIUM };
}

export function renderStadium(totalPages, kit, animateFrom = null) {
  const { built } = stadiumInfo(totalPages);
  const colors = {
    dirt: '#8A5A2E', grass: '#3DAA4E', post: '#F8FAFC', seatA: kit.kitMain, seatB: kit.kitAccent,
    roof: '#64748B', pole: '#475569', lamp: '#FDE68A', frame: '#1E293B', board: '#0F172A',
    flagA: '#E11D48', flagB: '#F8FAFC',
  };
  let cells = '';
  BLUEPRINT.forEach((b, i) => {
    const x = b.x * C, y = b.y * C;
    if (i < built) {
      const col = colors[b.type];
      const isNew = animateFrom !== null && i >= animateFrom;
      const delay = isNew ? ` style="animation-delay:${Math.min(i - animateFrom, 40) * 45}ms"` : '';
      cells += `<g class="blk${isNew ? ' drop' : ''}"${delay}><rect x="${x}" y="${y}" width="${C}" height="${C}" fill="${col}"/>` +
        `<rect x="${x}" y="${y}" width="${C}" height="2" fill="${shade(col, 0.14)}"/>` +
        `<rect x="${x}" y="${y + C - 2}" width="${C}" height="2" fill="${shade(col, -0.16)}"/>` +
        `<rect x="${x + 0.25}" y="${y + 0.25}" width="${C - 0.5}" height="${C - 0.5}" fill="none" stroke="rgba(0,0,0,.18)" stroke-width=".5"/></g>`;
    } else {
      cells += `<rect class="ghost${i === built ? ' next' : ''}" x="${x + 1}" y="${y + 1}" width="${C - 2}" height="${C - 2}" rx="1"/>`;
    }
  });
  // top: çim tamamlandıysa sahada dursun
  const ball = built > 72 ? `<g class="ball"><circle cx="180" cy="155.5" r="3.5" fill="#fff" stroke="#0f172a" stroke-width=".8"/><circle cx="180" cy="155.5" r="1.2" fill="#0f172a"/></g>` : '';
  return `<svg viewBox="0 0 ${W * C} ${H * C}" role="img" aria-label="Blok stadyum: ${built} / ${BLOCKS_PER_STADIUM} blok" preserveAspectRatio="xMidYMax meet">
    <rect x="50" y="14" width="2" height="2" fill="#fff" opacity="0.35"/><rect x="96" y="30" width="2" height="2" fill="#fff" opacity="0.70"/><rect x="118" y="10" width="2" height="2" fill="#fff" opacity="0.55"/><rect x="240" y="22" width="2" height="2" fill="#fff" opacity="0.40"/><rect x="262" y="40" width="2" height="2" fill="#fff" opacity="0.75"/><rect x="300" y="12" width="2" height="2" fill="#fff" opacity="0.60"/><rect x="70" y="52" width="2" height="2" fill="#fff" opacity="0.45"/><rect x="330" y="48" width="2" height="2" fill="#fff" opacity="0.80"/><rect x="160" y="70" width="2" height="2" fill="#fff" opacity="0.65"/><rect x="205" y="78" width="2" height="2" fill="#fff" opacity="0.50"/><rect x="40" y="90" width="2" height="2" fill="#fff" opacity="0.35"/><rect x="316" y="86" width="2" height="2" fill="#fff" opacity="0.70"/>
    ${cells}${ball}</svg>`;
}
