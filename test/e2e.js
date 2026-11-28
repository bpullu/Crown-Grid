// Kullanım: node test/e2e.js [ekran-görüntüsü-klasörü]
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const out = process.argv[2] || path.join(__dirname, 'shots');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  const n = await page.$$eval('.cell', c => Math.sqrt(c.length));
  const cell = (i) => page.locator('.cell').nth(i);

  // Tek tık = ✕, iki tık = taç, üç tık = boş
  await cell(0).click();
  assert.strictEqual(await cell(0).getAttribute('data-s'), 'x');
  await cell(0).click();
  assert.strictEqual(await cell(0).getAttribute('data-s'), 'q');
  // Komşuya taç → çakışma
  await cell(1).click(); await cell(1).click();
  assert(await cell(0).evaluate(e => e.classList.contains('bad')), 'çakışma işaretlenmeli');
  await page.screenshot({ path: path.join(out, 'conflict.png') });
  // Geri al
  await page.click('#undoBtn');
  assert.strictEqual(await cell(1).getAttribute('data-s'), 'x');
  await page.click('#clearBtn');

  // Sürükleme ile ✕
  const b0 = await cell(n * 2).boundingBox(), b1 = await cell(n * 2 + 3).boundingBox();
  await page.mouse.move(b0.x + 5, b0.y + 5); await page.mouse.down();
  await page.mouse.move(b1.x + 5, b1.y + 5, { steps: 8 }); await page.mouse.up();
  for (let k = 0; k <= 3; k++) assert.strictEqual(await cell(n * 2 + k).getAttribute('data-s'), 'x', 'sürükleme ✕');
  await page.click('#clearBtn');

  // Otomatik ✕ ile bir taç ve ekran görüntüsü
  await page.check('#autoX');
  await page.click('#hintBtn');
  await page.screenshot({ path: path.join(out, 'autox.png') });
  // İpucu bekleme süresi: buton devre dışı ve geri sayım gösterir
  assert(await page.isDisabled('#hintBtn'), 'ipucu sonrası buton beklemeli');
  assert(/\d+ sn/.test(await page.textContent('#hintBtn')), 'geri sayım görünmeli');
  assert(await page.isVisible('#hintMsg'), 'ipucu açıklaması görünmeli');
  assert((await page.textContent('#hintMsg')).length > 5);
  // Çift dokunuş zoom'u kapalı
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction), 'manipulation');
  await page.uncheck('#autoX');
  await page.click('#clearBtn');

  // Çözümü yerleştir
  const label = await page.textContent('#puzzleLabel');
  const regions = await page.$$eval('.cell', cs => cs.map(c => c.style.background.match(/r(\d+)/)[1] | 0));
  const { solve } = require('../js/generator.js');
  const s = solve(n, regions, 2);
  assert.strictEqual(s.length, 1);
  for (let r = 0; r < n; r++) { await cell(r * n + s[0][r]).click(); await cell(r * n + s[0][r]).click(); }
  await page.waitForSelector('#winOverlay:not([hidden])');
  await page.waitForTimeout(400);
  console.log('Kazanma:', label, '-', await page.textContent('#winText'));
  await page.screenshot({ path: path.join(out, 'win.png') });

  // Çözdükten sonra otomatik olarak yeni (serbest) bulmaca açılmalı, ipucu yeniden hazır olmalı
  await page.waitForFunction(() => document.querySelector('#puzzleLabel').textContent.startsWith('Serbest'), null, { timeout: 6000 });
  assert(await page.isHidden('#winOverlay'));
  assert.strictEqual(await page.$$eval('.cell', c => c.length), n * n, 'aynı boyutta yeni bulmaca');
  assert(!(await page.isDisabled('#hintBtn')), 'yeni bulmacada ipucu hazır');
  console.log('Otomatik yeni bulmaca:', await page.textContent('#puzzleLabel'));

  // Çözülmüş günün bulmacasına geri dönünce takılı kalmamalı: yeni bulmaca kartı görünmeli
  await page.click('.mode[data-mode="daily"]');
  assert(await page.isVisible('#winOverlay'), 'çözülmüş bulmacada kart görünmeli');
  await page.reload();
  await page.click('.mode[data-mode="daily"]');
  assert(await page.isVisible('#winOverlay'), 'yenilemeden sonra da kart görünmeli');
  await page.click('#winNew');
  assert(await page.isHidden('#winOverlay'));
  assert((await page.textContent('#puzzleLabel')).startsWith('Serbest'));

  // Serbest mod + koyu tema
  await page.selectOption('#sizeSelect', '10');
  await page.click('#themeBtn');
  await page.screenshot({ path: path.join(out, 'free-dark.png') });
  assert.strictEqual(await page.$$eval('.cell', c => c.length), 100);

  assert.deepStrictEqual(errors, [], 'sayfa hatası olmamalı');
  console.log('E2E testleri geçti');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
