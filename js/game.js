(function () {
  'use strict';

  const EMPTY = 0, MARK = 1, QUEEN = 2;
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* yoksay */ } },
  };

  let mode = 'daily';
  let puzzle = null;        // { size, regions, solution, id, label }
  let marks = [];           // hücre durumları
  let history = [];
  let solved = false;
  let hints = 0;
  let elapsed = 0;          // ms
  let startedAt = null;     // çalışıyorsa zaman damgası
  let cells = [];
  let autoX = store.get('cg:autoX', false);
  const HINT_COOLDOWN = 15000;   // ipuçları arası bekleme (ms)
  const NEXT_DELAY = 3;          // çözdükten sonra yeni bulmacaya geçiş (sn)
  let hintReadyAt = 0;
  let nextTimer = null;

  // ---------- Bulmaca seçimi ----------
  function todayKey() {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), num: d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() };
  }

  function loadDaily() {
    const t = todayKey();
    const sizes = [7, 8, 8, 9];
    const size = sizes[(t.num * 2654435761 >>> 0) % sizes.length];
    const p = CrownGen.generate(size, t.num);
    p.id = `daily-v${CrownGen.VERSION}-${t.num}`;
    p.label = `${t.d} ${MONTHS[t.m]} · ${size}×${size}`;
    startPuzzle(p);
  }

  function loadFree(forceNew) {
    let cur = store.get('cg:free', null);
    const size = +$('sizeSelect').value;
    if (forceNew || !cur || cur.size !== size) {
      cur = { size, seed: Math.floor(Math.random() * 2 ** 31) };
      store.set('cg:free', cur);
    }
    const p = CrownGen.generate(cur.size, cur.seed);
    p.id = `free-v${CrownGen.VERSION}-${cur.size}-${cur.seed}`;
    p.label = `Serbest · ${cur.size}×${cur.size}`;
    startPuzzle(p);
  }

  function startPuzzle(p) {
    saveProgress();
    puzzle = p;
    const n = p.size;
    const saved = store.get('cg:state:' + p.id, null);
    marks = saved && saved.marks.length === n * n ? saved.marks : new Array(n * n).fill(EMPTY);
    elapsed = saved ? saved.elapsed : 0;
    solved = saved ? !!saved.solved : false;
    hints = saved ? saved.hints || 0 : 0;
    startedAt = null;
    history = [];
    hintReadyAt = 0;
    activeHint = null;
    lastHintKind = null;
    $('hintMsg').hidden = true;
    clearTimeout(nextTimer);
    nextTimer = null;
    $('winOverlay').hidden = true;
    $('puzzleLabel').textContent = p.label;
    buildBoard();
    render();
    if (!solved && marks.some(m => m !== EMPTY)) startTimer();
    updateTimer();
    updateBest();
    // Daha önce çözülmüş bir bulmaca açıldıysa takılı kalmasın: yeni bulmaca kartını göster.
    if (solved) {
      $('winText').textContent = `Bu bulmacayı çözdün · Süre: ${fmt(elapsed)}`;
      $('winNext').textContent = '';
      $('winOverlay').hidden = false;
    }
  }

  // ---------- Tahta ----------
  function buildBoard() {
    const n = puzzle.size, reg = puzzle.regions;
    boardEl.innerHTML = '';
    boardEl.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    boardEl.style.gridTemplateRows = `repeat(${n}, 1fr)`;
    boardEl.classList.toggle('solved', solved);
    cells = [];
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n;
      const el = document.createElement('div');
      el.className = 'cell';
      el.dataset.i = i;
      el.style.background = `var(--r${reg[i]})`;
      if (r > 0 && reg[i - n] !== reg[i]) el.classList.add('bt');
      if (r < n - 1 && reg[i + n] !== reg[i]) el.classList.add('bb');
      if (c > 0 && reg[i - 1] !== reg[i]) el.classList.add('bl');
      if (c < n - 1 && reg[i + 1] !== reg[i]) el.classList.add('br');
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', `Satır ${r + 1}, sütun ${c + 1}`);
      boardEl.appendChild(el);
      cells.push(el);
    }
  }

  function analyze() {
    const n = puzzle.size, reg = puzzle.regions;
    const queens = [];
    marks.forEach((m, i) => { if (m === QUEEN) queens.push(i); });
    const rowC = new Array(n).fill(0), colC = new Array(n).fill(0), regC = new Array(n).fill(0);
    for (const q of queens) { rowC[Math.floor(q / n)]++; colC[q % n]++; regC[reg[q]]++; }
    const area = new Set(), bad = new Set(), attacked = new Set();
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n;
      if (rowC[r] > 1 || colC[c] > 1 || regC[reg[i]] > 1) area.add(i);
    }
    for (const q of queens) {
      const qr = Math.floor(q / n), qc = q % n;
      if (rowC[qr] > 1 || colC[qc] > 1 || regC[reg[q]] > 1) bad.add(q);
      for (const p of queens) {
        if (p !== q && Math.abs(Math.floor(p / n) - qr) <= 1 && Math.abs(p % n - qc) <= 1) {
          bad.add(q); area.add(q);
        }
      }
      for (let i = 0; i < n * n; i++) {
        const r = Math.floor(i / n), c = i % n;
        if (i !== q && (r === qr || c === qc || reg[i] === reg[q] || (Math.abs(r - qr) <= 1 && Math.abs(c - qc) <= 1))) attacked.add(i);
      }
    }
    return { queens, area, bad, attacked };
  }

  function displayed(i, info) {
    if (marks[i] === QUEEN) return QUEEN;
    if (marks[i] === MARK) return MARK;
    if (autoX && info.attacked.has(i)) return MARK;
    return EMPTY;
  }

  function render() {
    const info = analyze();
    cells.forEach((el, i) => {
      const d = displayed(i, info);
      const want = d === QUEEN ? 'q' : d === MARK ? (marks[i] === MARK ? 'x' : 'ax') : '';
      if (el.dataset.s !== want) {
        el.dataset.s = want;
        el.classList.toggle('auto', want === 'ax');
        el.innerHTML = d === QUEEN ? '<svg viewBox="0 0 24 24"><use href="#crown"/></svg>'
          : d === MARK ? '<span class="x">✕</span>' : '';
      }
      el.classList.toggle('conflict-area', info.area.has(i));
      el.classList.toggle('bad', info.bad.has(i));
    });
    // İpucu vurguları
    if (activeHint && activeHint.targets.every(t => targetDone(t, info))) clearHint();
    const pending = new Map();
    if (activeHint) for (const t of activeHint.targets) if (!targetDone(t, info)) pending.set(t.i, t.want);
    const area = new Set(activeHint ? activeHint.area : []);
    cells.forEach((el, i) => {
      el.classList.toggle('hint-area', area.has(i));
      el.classList.toggle('hint-target', pending.has(i));
      if (pending.has(i)) el.dataset.hint = pending.get(i); else delete el.dataset.hint;
    });
    return info;
  }

  // ---------- Hamleler ----------
  function pushHistory() {
    history.push(marks.slice());
    if (history.length > 300) history.shift();
  }

  function afterChange() {
    if (solved) return;
    startTimer();
    const info = render();
    const n = puzzle.size;
    if (info.queens.length === n && info.bad.size === 0) win();
    saveProgress();
  }

  function cycle(i) {
    const d = displayed(i, analyze());
    marks[i] = d === EMPTY ? MARK : d === MARK ? QUEEN : EMPTY;
  }

  // İşaretleme / sürükleme
  let drag = null;
  function cellAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const c = el && el.closest && el.closest('.cell');
    return c && boardEl.contains(c) ? +c.dataset.i : -1;
  }
  boardEl.addEventListener('pointerdown', (e) => {
    if (solved || e.button > 0) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i < 0) return;
    e.preventDefault();
    boardEl.setPointerCapture(e.pointerId);
    drag = { start: i, last: i, active: false, erase: marks[i] === MARK };
  });
  boardEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i < 0 || i === drag.last) return;
    if (!drag.active) {
      drag.active = true;
      pushHistory();
      paint(drag.start);
    }
    drag.last = i;
    paint(i);
    afterChange();
  });
  function paint(i) {
    if (marks[i] === QUEEN) return;
    marks[i] = drag.erase ? EMPTY : MARK;
  }
  function endDrag() {
    if (!drag) return;
    if (!drag.active) {
      pushHistory();
      cycle(drag.start);
      afterChange();
    }
    drag = null;
  }
  boardEl.addEventListener('pointerup', endDrag);
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  boardEl.addEventListener('pointercancel', () => { drag = null; });

  $('undoBtn').onclick = () => {
    if (solved || !history.length) return;
    marks = history.pop();
    afterChange();
  };
  $('clearBtn').onclick = () => {
    if (solved || marks.every(m => m === EMPTY)) return;
    pushHistory();
    marks.fill(EMPTY);
    clearHint();
    afterChange();
  };
  // ---------- İpucu ----------
  // İpucu tahtayı değiştirmez: ne yapılacağını vurgular ve nedenini açıklar,
  // uygulamak oyuncuya kalır. Vurgu, istenen hamleler yapılınca kendiliğinden kalkar.
  let activeHint = null;   // { kind, targets: [{ i, want }], area: [], text }
  let lastHintKind = null;

  $('hintBtn').onclick = () => {
    if (solved || Date.now() < hintReadyAt) return;
    const h = findHint();
    if (!h) return;
    hintReadyAt = Date.now() + HINT_COOLDOWN;
    updateHintBtn();
    hints++;
    lastHintKind = h.kind;
    activeHint = h;
    $('hintMsg').textContent = '💡 ' + h.text;
    $('hintMsg').hidden = false;
    for (const t of h.targets) { const el = cells[t.i]; el.classList.remove('hint-target'); void el.offsetWidth; }
    render();
    saveProgress();
  };

  function clearHint() {
    activeHint = null;
    $('hintMsg').hidden = true;
  }

  // Hedef hücre istenen duruma geldi mi?
  function targetDone(t, info) {
    const d = displayed(t.i, info);
    if (t.want === 'x') return d === MARK;
    if (t.want === 'q') return marks[t.i] === QUEEN;
    if (t.want === 'remove') return marks[t.i] !== QUEEN;
    if (t.want === 'clear') return marks[t.i] !== MARK;
    return true;
  }

  function findHint() {
    const n = puzzle.size, sol = puzzle.solution, reg = puzzle.regions;
    const info = analyze();
    const R = (i) => Math.floor(i / n), C = (i) => i % n;
    const isSol = (i) => sol[R(i)] === C(i);
    const all = [...Array(n * n).keys()];
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const attacks = (a, b) => R(a) === R(b) || C(a) === C(b) || reg[a] === reg[b]
      || (Math.abs(R(a) - R(b)) <= 1 && Math.abs(C(a) - C(b)) <= 1);

    // 1) Hatalar: yanlış taç, yanlış ✕
    const wrongQ = all.filter(i => marks[i] === QUEEN && !isSol(i));
    if (wrongQ.length) {
      const i = wrongQ[0];
      return { kind: 'fix', targets: [{ i, want: 'remove' }], area: [],
        text: info.bad.has(i)
          ? 'Çerçeveli taç başka bir taçla çakışıyor ve doğru yerde değil. Onu kaldır.'
          : 'Çerçeveli taç yanlış yerde: burada kalırsa bulmaca çözülemez. Onu kaldır.' };
    }
    const wrongX = all.filter(i => marks[i] === MARK && isSol(i));
    if (wrongX.length) {
      return { kind: 'fix', targets: [{ i: wrongX[0], want: 'clear' }], area: [],
        text: 'Çerçeveli hücredeki ✕ hatalı. Onu kaldır.' };
    }

    // Aday: boş, ✕ yok ve hiçbir tacın etkisinde değil.
    const cand = (i) => marks[i] === EMPTY && !info.attacked.has(i);
    const groups = [];
    for (let k = 0; k < n; k++) {
      groups.push({ type: 'region', label: 'vurgulanan bölgede', cells: all.filter(i => reg[i] === k) });
      groups.push({ type: 'row', label: `vurgulanan ${k + 1}. satırda`, cells: [...Array(n).keys()].map(c => k * n + c) });
      groups.push({ type: 'col', label: `vurgulanan ${k + 1}. sütunda`, cells: [...Array(n).keys()].map(r => r * n + k) });
    }
    const open = groups.filter(g => !g.cells.some(i => marks[i] === QUEEN))
      .map(g => ({ ...g, cand: g.cells.filter(cand) }));
    if (!open.length) return null;

    // 2) Zorunlu taç: tek adayı kalmış grup
    const forced = open.filter(g => g.cand.length === 1).map(g => ({
      kind: 'q', targets: [{ i: g.cand[0], want: 'q' }], area: g.cells,
      text: `${cap(g.label)} taç için tek bir yer kaldı: çerçeveli hücreye taç koy.` }));

    // 3) ✕ çıkarımları
    const smart = [];
    const byRow = (cs) => [...new Set(cs.map(R))], byCol = (cs) => [...new Set(cs.map(C))];
    for (const g of open) {
      if (g.cand.length < 2) continue;
      if (g.type === 'region') {
        // Bölgenin tüm adayları tek satırda/sütunda → o satırın/sütunun bölge dışındaki adayları ✕
        const rs = byRow(g.cand), cs = byCol(g.cand);
        if (rs.length === 1) {
          const t = all.filter(i => R(i) === rs[0] && reg[i] !== reg[g.cells[0]] && cand(i));
          if (t.length) smart.push({ kind: 'x', targets: t.map(i => ({ i, want: 'x' })), area: g.cells,
            text: `Vurgulanan bölgenin tacı yalnızca ${rs[0] + 1}. satırda olabilir. Bu satırın tacı da o bölgeden gelecek, yani satırdaki çerçeveli hücrelere taç gelemez: onlara ✕ koy.` });
        }
        if (cs.length === 1) {
          const t = all.filter(i => C(i) === cs[0] && reg[i] !== reg[g.cells[0]] && cand(i));
          if (t.length) smart.push({ kind: 'x', targets: t.map(i => ({ i, want: 'x' })), area: g.cells,
            text: `Vurgulanan bölgenin tacı yalnızca ${cs[0] + 1}. sütunda olabilir. Bu sütunun tacı da o bölgeden gelecek, yani sütundaki çerçeveli hücrelere taç gelemez: onlara ✕ koy.` });
        }
      } else {
        // Satırın/sütunun tüm adayları tek bölgede → bölgenin diğer adayları ✕
        const rgs = [...new Set(g.cand.map(i => reg[i]))];
        if (rgs.length === 1) {
          const t = all.filter(i => reg[i] === rgs[0] && !g.cells.includes(i) && cand(i));
          const name = g.type === 'row' ? 'satırın' : 'sütunun';
          if (t.length) smart.push({ kind: 'x', targets: t.map(i => ({ i, want: 'x' })), area: g.cells,
            text: `Vurgulanan ${name} tacı yalnızca tek bir renk bölgesinde olabilir. O bölgenin tacı da buradan gelecek, yani bölgenin çerçeveli hücrelerine taç gelemez: onlara ✕ koy.` });
        }
      }
      // Bu hücreye taç konursa grubun tüm adaylarını kapatıyorsa → ✕
      const killers = all.filter(c => cand(c) && !g.cells.includes(c) && g.cand.every(j => attacks(c, j)));
      if (killers.length) smart.push({ kind: 'x', targets: killers.map(i => ({ i, want: 'x' })), area: g.cells,
        text: `Çerçeveli hücrelerden birine taç koyarsan ${g.label} taç için yer kalmaz. Bu yüzden onlara ✕ koy.` });
    }

    // 4) Taçların kapattığı ama henüz ✕ konmamış hücreler
    const tidy = [];
    for (const q of info.queens) {
      const t = all.filter(i => i !== q && attacks(q, i) && displayed(i, info) === EMPTY);
      if (t.length) tidy.push({ kind: 'x', targets: t.map(i => ({ i, want: 'x' })), area: [q],
        text: 'Bir taç kendi satırını, sütununu, renk bölgesini ve çevresindeki 8 hücreyi kapatır. Vurgulanan tacın kapattığı çerçeveli hücrelere ✕ koy.' });
    }

    // Seçim: ✕ ve taç ipuçlarını sırayla dönüşümlü ver.
    if (smart.length && forced.length) return lastHintKind === 'x' ? pick(forced) : pick(smart);
    if (smart.length) return pick(smart);
    if (forced.length) return pick(forced);
    if (tidy.length) return tidy[0];

    // Kesin çıkarım yoksa: en dar bölgenin tacını göster.
    const regs = open.filter(g => g.type === 'region');
    const pool = regs.length ? regs : open;
    const min = Math.min(...pool.map(g => g.cand.length || Infinity));
    const g = pick(pool.filter(x => (x.cand.length || Infinity) === min));
    return { kind: 'q', targets: [{ i: g.cells.find(isSol), want: 'q' }], area: g.cells,
      text: 'Şu an kesin bir çıkarım yok. Vurgulanan bölgenin tacı çerçeveli hücrede: oraya taç koy.' };
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function updateHintBtn() {
    const btn = $('hintBtn');
    const left = Math.ceil((hintReadyAt - Date.now()) / 1000);
    const wait = left > 0 && !solved;
    btn.disabled = wait;
    const text = wait ? `💡 ${left} sn` : '💡 İpucu';
    if (btn.textContent !== text) btn.textContent = text;
  }

  // ---------- Kazanma ----------
  function win() {
    stopTimer();
    solved = true;
    boardEl.classList.add('solved');
    const bestKey = 'cg:best:' + puzzle.size;
    const best = store.get(bestKey, null);
    const isRecord = hints === 0 && (best === null || elapsed < best);
    if (isRecord) store.set(bestKey, elapsed);
    let text = `Süre: ${fmt(elapsed)}`;
    if (hints) text += ` · ${hints} ipucu`;
    if (isRecord) text += ' · Yeni rekor! 🎉';
    $('winText').textContent = text;
    updateBest();
    saveProgress();
    // Kutlama animasyonundan sonra kartı göster ve geri sayımla yeni bulmacaya geç.
    let left = NEXT_DELAY;
    const tick = () => {
      $('winNext').textContent = `Yeni bulmaca ${left} sn içinde açılıyor…`;
      if (left-- <= 0) nextPuzzle();
      else nextTimer = setTimeout(tick, 1000);
    };
    nextTimer = setTimeout(() => { $('winOverlay').hidden = false; tick(); }, 700);
  }
  function nextPuzzle() {
    clearTimeout(nextTimer);
    nextTimer = null;
    const size = String(puzzle.size);
    if ([...$('sizeSelect').options].some(o => o.value === size)) $('sizeSelect').value = size;
    store.set('cg:size', $('sizeSelect').value);
    if (mode === 'daily') { mode = 'free'; setModeUI(); store.set('cg:mode', 'free'); }
    loadFree(true);
  }
  $('winNew').onclick = nextPuzzle;

  // ---------- Zamanlayıcı ----------
  function now() { return elapsed + (startedAt ? Date.now() - startedAt : 0); }
  function startTimer() { if (!startedAt && !solved) startedAt = Date.now(); }
  function stopTimer() { if (startedAt) { elapsed += Date.now() - startedAt; startedAt = null; } }
  function fmt(ms) {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  function updateTimer() { $('timer').textContent = fmt(now()); updateHintBtn(); }
  setInterval(updateTimer, 250);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopTimer(); saveProgress(); }
    else if (!solved && marks.some(m => m !== EMPTY)) startTimer();
  });
  window.addEventListener('pagehide', saveProgress);

  function saveProgress() {
    if (!puzzle) return;
    store.set('cg:state:' + puzzle.id, { marks, elapsed: now(), solved, hints });
  }

  function updateBest() {
    const n = puzzle.size, b = store.get('cg:best:' + n, null);
    $('bestLine').textContent = b !== null ? `${n}×${n} en iyi süren (ipuçsuz): ${fmt(b)}` : '';
  }

  // ---------- Mod, tema, ayarlar ----------
  function setModeUI() {
    document.querySelectorAll('.mode').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    $('freeControls').hidden = mode !== 'free';
  }
  function setMode(m) {
    mode = m;
    store.set('cg:mode', m);
    setModeUI();
    stopTimer();
    if (m === 'daily') loadDaily(); else loadFree(false);
  }
  document.querySelectorAll('.mode').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  $('sizeSelect').onchange = () => { store.set('cg:size', $('sizeSelect').value); loadFree(false); };
  $('newBtn').onclick = () => loadFree(true);

  $('autoX').checked = autoX;
  $('autoX').onchange = () => { autoX = $('autoX').checked; store.set('cg:autoX', autoX); render(); };

  function applyTheme(t) {
    if (t) document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
  }
  applyTheme(store.get('cg:theme', null));
  $('themeBtn').onclick = () => {
    const dark = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    const t = dark ? 'light' : 'dark';
    store.set('cg:theme', t);
    applyTheme(t);
  };

  const savedSize = store.get('cg:size', null);
  if (savedSize) $('sizeSelect').value = savedSize;
  const savedFree = store.get('cg:free', null);
  if (savedFree) $('sizeSelect').value = String(savedFree.size);
  setMode(store.get('cg:mode', 'daily'));
})();
