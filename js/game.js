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
    p.id = 'daily-' + t.num;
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
    p.id = `free-${cur.size}-${cur.seed}`;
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
    afterChange();
  };
  $('hintBtn').onclick = () => {
    if (solved || Date.now() < hintReadyAt) return;
    hintReadyAt = Date.now() + HINT_COOLDOWN;
    updateHintBtn();
    const h = findHint();
    if (!h) return;
    pushHistory();
    hints++;
    marks[h.cell] = h.set;
    afterChange();
    showHint(h);
  };

  // Tahtanın durumuna göre en yararlı ipucunu bul:
  // 1) yanlış taç, 2) taç olması gereken yere konmuş ✕,
  // 3) taç için tek yeri kalmış satır/sütun/bölge, 4) en dar bölgenin tacı.
  function findHint() {
    const n = puzzle.size, sol = puzzle.solution, reg = puzzle.regions;
    const isSol = (i) => sol[Math.floor(i / n)] === i % n;
    const rowOf = (i) => Math.floor(i / n), colOf = (i) => i % n;

    const wrongQueen = marks.findIndex((m, i) => m === QUEEN && !isSol(i));
    if (wrongQueen >= 0) {
      return { cell: wrongQueen, set: EMPTY, group: [wrongQueen],
        text: 'Bu taç yanlış yerdeydi, kaldırdım. Bu hücreye taç gelemez.' };
    }
    const wrongMark = marks.findIndex((m, i) => m === MARK && isSol(i));
    if (wrongMark >= 0) {
      return { cell: wrongMark, set: QUEEN, group: [wrongMark],
        text: 'Bu hücreye ✕ koymuştun ama taç buraya gelmeli.' };
    }

    // Mevcut (doğru) taçların etkilemediği, ✕ konmamış boş hücreler aday.
    const queens = [];
    marks.forEach((m, i) => { if (m === QUEEN) queens.push(i); });
    const blocked = (i) => queens.some(q => rowOf(q) === rowOf(i) || colOf(q) === colOf(i) || reg[q] === reg[i]
      || (Math.abs(rowOf(q) - rowOf(i)) <= 1 && Math.abs(colOf(q) - colOf(i)) <= 1));
    const isCandidate = (i) => marks[i] === EMPTY && !blocked(i);

    const groups = [];
    for (let k = 0; k < n; k++) {
      groups.push({ name: 'bölgede', cells: [...Array(n * n).keys()].filter(i => reg[i] === k) });
      groups.push({ name: 'satırda', cells: [...Array(n).keys()].map(c => k * n + c) });
      groups.push({ name: 'sütunda', cells: [...Array(n).keys()].map(r => r * n + k) });
    }
    const open = groups
      .filter(g => !g.cells.some(i => marks[i] === QUEEN))
      .map(g => ({ ...g, cand: g.cells.filter(isCandidate), target: g.cells.find(isSol) }));
    if (!open.length) return null;

    const forced = open.filter(g => g.cand.length === 1);
    if (forced.length) {
      const g = forced[Math.floor(Math.random() * forced.length)];
      return { cell: g.target, set: QUEEN, group: g.cells,
        text: `Bu ${g.name} taç için tek bir yer kalmıştı.` };
    }
    // Zorunlu hamle yoksa: aday sayısı en az olan bölgeyi seç (eşitlikte rastgele).
    const regs = open.filter(g => g.name === 'bölgede');
    const pool = regs.length ? regs : open;
    const min = Math.min(...pool.map(g => g.cand.length || Infinity));
    const best = pool.filter(g => (g.cand.length || Infinity) === min);
    const g = best[Math.floor(Math.random() * best.length)];
    return { cell: g.target, set: QUEEN, group: g.cells,
      text: `Bu ${g.name} tacın yeri burası.` };
  }

  let hintMsgTimer = null;
  function showHint(h) {
    for (const i of h.group) {
      const el = cells[i];
      el.classList.remove('hint', 'hint-area'); void el.offsetWidth;
      el.classList.add(i === h.cell ? 'hint' : 'hint-area');
    }
    const msg = $('hintMsg');
    msg.textContent = '💡 ' + h.text;
    msg.hidden = false;
    clearTimeout(hintMsgTimer);
    hintMsgTimer = setTimeout(() => { msg.hidden = true; }, 6000);
  }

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
