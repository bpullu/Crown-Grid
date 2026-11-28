/* Bulmaca üretici ve çözücü. Tarayıcıda window.CrownGen, Node'da module.exports. */
(function (root) {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rnd) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // Her satırda bir kraliçe; sütunlar benzersiz; ardışık satırlarda sütun farkı > 1.
  function randomQueens(n, rnd) {
    const cols = new Array(n);
    const used = new Array(n).fill(false);
    function place(r) {
      if (r === n) return true;
      const order = shuffle([...Array(n).keys()], rnd);
      for (const c of order) {
        if (used[c]) continue;
        if (r > 0 && Math.abs(cols[r - 1] - c) <= 1) continue;
        used[c] = true; cols[r] = c;
        if (place(r + 1)) return true;
        used[c] = false;
      }
      return false;
    }
    place(0);
    return cols;
  }

  // En küçük bölge boyutu: tek hücreli (ya da çok küçük) bölgeler bulmacayı fazla kolaylaştırır.
  function minRegionSize(n) { return n <= 5 ? 2 : 3; }

  // Kraliçe hücrelerinden başlayarak bölgeleri rastgele büyüt.
  // Önce her bölge en küçük boyuta ulaşır, sonra ağırlıklı rastgele büyüme sürer.
  function growRegions(n, queens, rnd) {
    const minSize = minRegionSize(n);
    const size = new Array(n).fill(1);
    const regions = new Array(n * n).fill(-1);
    const frontier = [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    // Bölge başına büyüme ağırlığı: bölge boyutlarında çeşitlilik sağlar.
    const weight = [];
    for (let r = 0; r < n; r++) {
      regions[r * n + queens[r]] = r;
      weight[r] = 0.4 + rnd() * 1.4;
    }
    const pushNeighbors = (idx, reg) => {
      const r = Math.floor(idx / n), c = idx % n;
      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
        const ni = nr * n + nc;
        if (regions[ni] === -1) frontier.push([ni, reg]);
      }
    };
    for (let r = 0; r < n; r++) pushNeighbors(r * n + queens[r], r);
    let remaining = n * n - n;
    while (remaining > 0) {
      // Ağırlıklı rastgele seçim
      // En küçük boyuta ulaşmamış bölgeler öncelikli büyür.
      const w = (reg) => (size[reg] < minSize ? 1000 : weight[reg]);
      let total = 0;
      for (const f of frontier) total += w(f[1]);
      let pick = rnd() * total, k = 0;
      for (; k < frontier.length - 1; k++) {
        pick -= w(frontier[k][1]);
        if (pick <= 0) break;
      }
      const [idx, reg] = frontier[k];
      frontier[k] = frontier[frontier.length - 1];
      frontier.pop();
      if (regions[idx] !== -1) continue;
      regions[idx] = reg;
      size[reg]++;
      remaining--;
      pushNeighbors(idx, reg);
    }
    return regions;
  }

  // Çözüm sayısını say (limit'e ulaşınca dur). Çözümleri sütun dizisi olarak döndürür.
  // Satır satır ilerler; sütun ve bölge kullanımını bit maskesiyle tutar. Son satırı
  // geride kalmış ama hâlâ tacı olmayan bir bölge varsa o dal hemen kesilir.
  function solve(n, regions, limit = 2) {
    const solutions = [];
    const cols = new Array(n);
    const lastRow = new Array(n).fill(-1);
    for (let i = 0; i < n * n; i++) lastRow[regions[i]] = Math.floor(i / n);
    // mustBefore[r]: r. satıra gelmeden tacı konmuş olması gereken bölgeler
    const mustBefore = new Array(n + 1).fill(0);
    for (let r = 0; r <= n; r++) {
      for (let k = 0; k < n; k++) if (lastRow[k] < r) mustBefore[r] |= 1 << k;
    }
    function rec(r, colMask, regMask, prev) {
      if ((regMask & mustBefore[r]) !== mustBefore[r]) return;
      if (r === n) { solutions.push(cols.slice()); return; }
      const base = r * n;
      for (let c = 0; c < n; c++) {
        if (colMask & (1 << c)) continue;
        if (prev >= 0 && (c === prev || c === prev - 1 || c === prev + 1)) continue;
        const rb = 1 << regions[base + c];
        if (regMask & rb) continue;
        cols[r] = c;
        rec(r + 1, colMask | (1 << c), regMask | rb, c);
        if (solutions.length >= limit) return;
      }
    }
    rec(0, 0, 0, -1);
    return solutions;
  }

  function isConnected(n, regions, reg, skip) {
    const cells = [];
    for (let i = 0; i < n * n; i++) if (regions[i] === reg && i !== skip) cells.push(i);
    if (cells.length === 0) return false;
    const set = new Set(cells), seen = new Set([cells[0]]), stack = [cells[0]];
    while (stack.length) {
      const i = stack.pop(), r = Math.floor(i / n), c = i % n;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
        const ni = nr * n + nc;
        if (set.has(ni) && !seen.has(ni)) { seen.add(ni); stack.push(ni); }
      }
    }
    return seen.size === cells.length;
  }

  // Tek çözümlü bir bulmaca üret.
  function generate(n, seed) {
    const rnd = mulberry32(seed);
    for (let attempt = 0; attempt < 500; attempt++) {
      const queens = randomQueens(n, rnd);
      const regions = growRegions(n, queens, rnd);
      const minSize = minRegionSize(n);
      const sizes = new Array(n).fill(0);
      regions.forEach(r => sizes[r]++);
      if (Math.min(...sizes) < minSize) continue;   // bir bölge sıkışıp büyüyemediyse yeniden dene
      const queenCells = new Set(queens.map((c, r) => r * n + c));
      // Çok çözümlüyse sınır hücrelerini komşu bölgeye kaydırarak düzeltmeye çalış.
      for (let step = 0; step < n * n * 3; step++) {
        const sols = solve(n, regions, 2);
        if (sols.length === 1) {
          return { size: n, seed, regions, solution: sols[0] };
        }
        // Alternatif çözümdeki, bizim çözümümüzle çakışmayan bir kraliçeyi bozmayı hedefle.
        const alt = sols.find(s => s.some((c, r) => c !== queens[r]));
        let targets;
        if (alt) {
          targets = [];
          alt.forEach((c, r) => { if (c !== queens[r]) targets.push(r * n + c); });
        } else {
          targets = [...Array(n * n).keys()];
        }
        shuffle(targets, rnd);
        let moved = false;
        for (const t of targets) {
          if (queenCells.has(t)) continue;
          const r = Math.floor(t / n), c = t % n;
          const neigh = [];
          for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
            const nreg = regions[nr * n + nc];
            if (nreg !== regions[t]) neigh.push(nreg);
          }
          if (!neigh.length) continue;
          if (sizes[regions[t]] - 1 < minSize) continue;   // bölgeyi en küçük boyutun altına düşürme
          if (!isConnected(n, regions, regions[t], t)) continue;
          const to = neigh[Math.floor(rnd() * neigh.length)];
          sizes[regions[t]]--; sizes[to]++;
          regions[t] = to;
          moved = true;
          break;
        }
        if (!moved) break;
      }
    }
    throw new Error('Bulmaca üretilemedi');
  }

  // Üretici değiştiğinde artır: aynı tohum farklı bulmaca verir, eski kayıtlar karışmasın.
  const VERSION = 2;
  const api = { generate, solve, mulberry32, minRegionSize, VERSION };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CrownGen = api;
})(typeof window !== 'undefined' ? window : globalThis);
