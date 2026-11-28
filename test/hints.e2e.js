// İpucu testi: yalnızca ipuçlarını uygulayan bir oyuncu bulmacayı çözebilmeli,
// ipucu tahtayı kendisi değiştirmemeli ve önerilen her hamle doğru olmalı.
// Kullanım: node test/hints.e2e.js
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const { solve } = require('../js/generator.js');

async function playWithHints(page, stats) {
  const n = Math.sqrt(await page.$$eval('.cell', c => c.length));
  const regions = await page.$$eval('.cell', cs => cs.map(c => c.style.background.match(/r(\d+)/)[1] | 0));
  const [sol] = solve(n, regions, 1);
  const isSol = (i) => sol[Math.floor(i / n)] === i % n;
  const state = () => page.$$eval('.cell', cs => cs.map(c => c.dataset.s || ''));
  const cell = (i) => page.locator('.cell').nth(i);

  for (let step = 0; step < 200; step++) {
    if (await page.evaluate(() => document.querySelector('.board').classList.contains('solved'))) return step;
    await page.clock.fastForward(16000);
    const before = await state();
    await page.click('#hintBtn');
    assert.deepStrictEqual(await state(), before, 'ipucu tahtayı değiştirmemeli');
    assert(await page.isVisible('#hintMsg'), 'açıklama görünmeli');
    const targets = await page.$$eval('.cell.hint-target', cs => cs.map(c => [+c.dataset.i, c.dataset.hint]));
    assert(targets.length > 0, 'vurgulanan hücre olmalı');
    for (const [i, want] of targets) {
      stats[want] = (stats[want] || 0) + 1;
      if (want === 'x') { assert(!isSol(i), `✕ önerisi çözüm hücresine: ${i}`); await cell(i).click(); }
      else if (want === 'q') { assert(isSol(i), `taç önerisi yanlış: ${i}`); while ((await cell(i).getAttribute('data-s')) !== 'q') await cell(i).click(); }
      else if (want === 'remove') { await cell(i).click(); }
      else if (want === 'clear') { await cell(i).click(); await cell(i).click(); }
    }
    assert.strictEqual(await page.$$eval('.cell.hint-target', c => c.length), 0, 'uygulanınca vurgu kalkmalı');
  }
  throw new Error('ipuçlarıyla çözülemedi');
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.clock.install();
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  const stats = {};

  // Hata düzeltme: yanlış taç ve yanlış ✕ önce gösterilmeli
  const n0 = Math.sqrt(await page.$$eval('.cell', c => c.length));
  const regions = await page.$$eval('.cell', cs => cs.map(c => c.style.background.match(/r(\d+)/)[1] | 0));
  const [sol0] = solve(n0, regions, 1);
  const wrong = sol0[0] === 0 ? 1 : 0;
  await page.locator('.cell').nth(wrong).click(); await page.locator('.cell').nth(wrong).click();
  await page.click('#hintBtn');
  assert.deepStrictEqual(await page.$$eval('.cell.hint-target', cs => cs.map(c => [+c.dataset.i, c.dataset.hint])), [[wrong, 'remove']]);
  await page.locator('.cell').nth(wrong).click();
  assert.strictEqual(await page.isHidden('#hintMsg'), true, 'hedef tamamlanınca açıklama kapanmalı');

  // Günün bulmacası + serbest modda çeşitli boyutlar
  let solvedCount = 0;
  console.log('günlük:', await playWithHints(page, stats), 'ipucu'); solvedCount++;
  await page.waitForFunction(() => document.querySelector('#puzzleLabel').textContent.startsWith('Serbest'), null, { timeout: 10000 }).catch(() => {});
  await page.clock.fastForward(5000);
  for (const size of ['5', '6', '8', '9', '10']) {
    for (let k = 0; k < 2; k++) {
      await page.selectOption('#sizeSelect', size);
      await page.click('#newBtn');
      const steps = await playWithHints(page, stats);
      solvedCount++;
      console.log(`${size}×${size}: ${steps} ipucuyla çözüldü`);
      await page.clock.fastForward(5000);
    }
  }
  console.log('hedef türleri:', stats);
  assert(stats.x > 0 && stats.q > 0, 'hem ✕ hem taç ipuçları verilmeli');
  assert.deepStrictEqual(errors, []);
  console.log(`İpucu testleri geçti (${solvedCount} bulmaca)`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
