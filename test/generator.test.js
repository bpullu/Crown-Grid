const assert = require('assert');
const { generate, solve, minRegionSize } = require('../js/generator.js');

function checkPuzzle(p) {
  const n = p.size;
  assert.strictEqual(p.regions.length, n * n);
  assert.strictEqual(new Set(p.regions).size, n, 'N bölge olmalı');
  const sizes = new Array(n).fill(0); p.regions.forEach(r => sizes[r]++);
  assert(Math.min(...sizes) >= minRegionSize(n), `bölgeler en az ${minRegionSize(n)} hücre olmalı: ${sizes}`);
  const sols = solve(n, p.regions, 2);
  assert.strictEqual(sols.length, 1, 'tek çözüm olmalı');
  const s = p.solution;
  assert.strictEqual(new Set(s).size, n, 'sütunlar benzersiz');
  assert.strictEqual(new Set(s.map((c, r) => p.regions[r * n + c])).size, n, 'bölgeler benzersiz');
  for (let r = 1; r < n; r++) assert(Math.abs(s[r] - s[r - 1]) > 1, 'komşuluk yok');
}

for (const n of [5, 6, 7, 8, 9, 10]) {
  const t0 = Date.now();
  let worst = 0;
  for (let seed = 1; seed <= 15; seed++) {
    const a = Date.now();
    const p = generate(n, seed * 7919 + n);
    worst = Math.max(worst, Date.now() - a);
    checkPuzzle(p);
  }
  // Aynı seed aynı bulmacayı üretmeli
  assert.deepStrictEqual(generate(n, 42).regions, generate(n, 42).regions);
  console.log(`${n}x${n}: 15 bulmaca OK, toplam ${Date.now() - t0}ms, en kötü ${worst}ms`);
}
console.log('Tüm testler geçti');
