// Expense app shared by every trip. A trip's expense/index.html supplies the
// trip config (<script type="application/json" id="trip-config">) and its
// theme; this file builds the page. Needs expense/core.js loaded first.
(() => {
  'use strict';
  const C = window.ExpCore;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let trip;
  try {
    trip = C.normalizeTrip(JSON.parse($('trip-config').textContent));
  } catch (err) {
    document.body.innerHTML = `<div class="fatal">ตั้งค่าทริปในหน้านี้ไม่ครบ: ${esc(err.message)}</div>`;
    return;
  }

  const MAIN = trip.splits[0].id;
  const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  const CHART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/></svg>';
  const DEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="m17 9-6 6M11 9l6 6"/></svg>';

  // ---------- markup ----------
  const root = document.createElement('div');
  root.innerHTML = `
<div class="app">
  <header class="top">
    <div class="top-row">
      <h1>${esc(trip.title)}</h1>
      <button class="pill" id="syncPill" data-state="ok"><span class="dot"></span><span id="syncText">ซิงก์แล้ว</span></button>
      <button class="gear" id="sumBtn" aria-label="สรุป">${CHART}</button>
      <button class="gear" id="gearBtn" aria-label="ตั้งค่า">${GEAR}</button>
    </div>
  </header>
  <div class="top-stats">
    <div class="stats">
      <div class="stat"><small>วันนี้ รวม</small><b id="statToday"></b></div>
      <div class="stat"><small>เฉลี่ยต่อคนวันนี้</small><b id="statPer"></b></div>
      <div class="stat"><small>ต่อคน ทั้งทริป</small><b id="statTrip"></b></div>
    </div>
  </div>
  <main>
    <section class="entry" aria-label="จดรายการ">
      <div class="editing-bar" id="editBar" hidden>
        <span>กำลังแก้รายการ · แตะหมวดเพื่อบันทึก</span>
        <button id="cancelEdit">ยกเลิก</button>
      </div>
      <div class="amount" aria-live="polite">
        <span class="cur">${esc(trip.symbol.trim())}</span><span class="num zero" id="amountNum" data-testid="amount">0</span>
      </div>
      <div class="sub" id="sub"></div>
      <div class="row2">
        <label class="chip" id="dateChip">
          <span id="dateText">📅 วันนี้</span>
          <input type="date" id="dateInput" aria-label="วันที่จ่าย">
        </label>
        <button class="chip" id="splitBtn" aria-label="วิธีหาร แตะเพื่อเปลี่ยน"></button>
        <input class="note" id="note" type="text" maxlength="120" placeholder="จ่ายค่าอะไร เช่น ข้าวเย็น" autocomplete="off" enterkeyhint="done">
      </div>
      <div class="pad" id="pad"></div>
      <div class="cats off" id="cats"></div>
      <div class="quick" id="quick"></div>
      <div class="hint" id="hint" aria-live="assertive"></div>
    </section>
    <section class="list" id="list" aria-label="รายการที่จดแล้ว"></section>
  </main>
</div>
<div class="overlay" id="settings" hidden>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="setTitle">
    <h2 id="setTitle">ตั้งค่า</h2>
    <p id="setIntro">ใครเป็นคนจดในเครื่องนี้</p>
    <div class="names" id="names">${trip.recorders.map(n => `<button data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div>
    <label for="nameInput">${trip.recorders.length ? 'หรือพิมพ์ชื่อ' : 'ชื่อคนจด'}</label>
    <input type="text" id="nameInput" maxlength="30" autocomplete="off">
    <details id="connBox">
      <summary style="margin-top:14px;font-size:14px;font-weight:600;color:var(--primary)">การเชื่อมต่อ</summary>
      <label for="urlInput">Web app URL</label>
      <input type="url" id="urlInput" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off">
      <label for="tokenInput">รหัสลับ</label>
      <input type="password" id="tokenInput" autocomplete="off">
    </details>
    <div class="warns" id="warns" hidden></div>
    <div class="msg" id="setMsg"></div>
    <button class="btn" id="setSave">บันทึกการตั้งค่า</button>
    <a class="btn ghost" id="sheetLink" target="_blank" rel="noopener" hidden>เปิด Google Sheet สรุป</a>
    <div class="ver" id="ver"></div>
  </div>
</div>
<div class="panel" id="summary" hidden role="dialog" aria-modal="true" aria-labelledby="sumTitle">
  <div class="panel-top">
    <h2 id="sumTitle">สรุป</h2>
    <button class="close" id="sumClose" aria-label="ปิด">✕</button>
  </div>
  <div class="panel-body" id="sumBody"></div>
</div>
<div class="toast" id="toast" hidden><span id="toastText"></span><button id="toastBtn" hidden></button></div>`;
  while (root.firstChild) document.body.appendChild(root.firstChild);

  // ---------- state ----------
  const K = { cfg: trip.storeKey + '.cfg', store: trip.storeKey + '.store', outbox: trip.storeKey + '.outbox' };
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } };

  let cfg = load(K.cfg, {});        // { url, token, by, sheet, backend }
  let store = load(K.store, {});    // id -> entry as last seen on the server
  let outbox = load(K.outbox, {});  // id -> entry waiting to be sent
  let syncing = false, syncAgain = false, lastError = '', rejected = [];

  const form = { amount: '', split: MAIN, date: null, note: '', editId: null };

  const fmt = n => trip.symbol + (Math.round(n * 100) / 100).toLocaleString('en-US');
  const showHome = trip.rate > 0 && trip.home !== trip.currency;
  const thaiDate = iso => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
  };
  // One formatter for the whole list: building one per row is most of renderList's cost.
  const timeFmt = new Intl.DateTimeFormat('th-TH', { timeZone: trip.timeZone, hour: '2-digit', minute: '2-digit' });
  const timeAt = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? 'Invalid Date' : timeFmt.format(d);   // format() throws on a bad date
  };
  const todayHere = () => C.today(trip.timeZone);
  const newId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, '');
  const catIc = id => (trip.cats.find(c => c.id === id) || trip.prepaid.find(c => c.cat === id) || { icon: '•' }).icon;
  const splitLabel = id => (C.splitOf(trip, id) || { label: id }).label;
  const splitIcon = id => ((C.splitOf(trip, id) || { n: 1 }).n === 1 ? '👤 ' : '👥 ');

  // ---------- controls ----------
  $('cats').innerHTML = trip.cats.map(c =>
    `<button class="cat" data-cat="${esc(c.id)}"><span class="ic" aria-hidden="true">${esc(c.icon)}</span>${esc(c.id)}</button>`).join('');
  $('quick').innerHTML = trip.quick.map((q, i) => `<button data-q="${i}">${esc(q.label)}</button>`).join('');
  $('quick').hidden = !trip.quick.length;
  $('pad').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'].map(k => k === 'del'
    ? `<button class="del" data-k="del" aria-label="ลบตัวเลข">${DEL}</button>`
    : `<button data-k="${k}">${k}</button>`).join('');

  function renderForm() {
    const n = Number(form.amount || 0);
    $('amountNum').textContent = n.toLocaleString('en-US');
    $('amountNum').classList.toggle('zero', n === 0);
    let sub = 'ใส่จำนวนเงินและโน้ต แล้วแตะหมวดเพื่อบันทึก';
    if (n) {
      const parts = [];
      if (showHome) parts.push(`≈ ${trip.homeSymbol}${Math.round(n * trip.rate).toLocaleString('en-US')}`);
      const s = C.splitOf(trip, form.split);
      if (s && s.n > 1) parts.push(`คนละ ${fmt(C.perPerson(trip, n, form.split))}`);
      sub = parts.join(' · ');
    }
    $('sub').textContent = sub;
    const today = todayHere();
    const d = form.date || today;
    $('dateText').textContent = d === today ? '📅 วันนี้' : '📅 ' + thaiDate(d);
    $('dateChip').classList.toggle('other', d !== today);
    $('dateInput').value = d;
    $('splitBtn').textContent = splitIcon(form.split) + splitLabel(form.split);
    $('splitBtn').classList.toggle('other', form.split !== MAIN);
    if ($('note').value !== form.note) $('note').value = form.note;
    $('cats').classList.toggle('off', !n);
    const cur = form.editId ? (outbox[form.editId] || store[form.editId] || {}).cat : null;
    document.querySelectorAll('.cat').forEach(b => b.classList.toggle('current', b.dataset.cat === cur));
    $('editBar').hidden = !form.editId;
    $('hint').textContent = '';
  }

  function resetForm() {
    form.amount = ''; form.split = MAIN; form.date = null; form.note = ''; form.editId = null;
    renderForm();
  }

  function press(k) {
    form.amount = C.pressKey(form.amount, k);
    renderForm();
  }

  /** Saving happens when a category (or a quick preset) is tapped. */
  function commit(cat, presetNote) {
    const n = Number(form.amount || 0);
    if (!(n > 0)) {
      $('hint').textContent = 'ใส่จำนวนเงินก่อน';
      const a = document.querySelector('.amount');
      a.classList.remove('shake'); void a.offsetWidth; a.classList.add('shake');
      return;
    }
    const note = form.note.trim() || presetNote || '';
    if (!note) {
      $('hint').textContent = 'ใส่โน้ตก่อนว่าจ่ายค่าอะไร';
      const el = $('note');
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      el.focus();
      return;
    }
    const prev = form.editId ? (outbox[form.editId] || store[form.editId]) : null;
    const entry = {
      id: form.editId || newId(),
      date: form.date || todayHere(),
      amount: n,
      cat: cat,
      split: form.split,
      note: note,
      by: prev ? prev.by : (cfg.by || ''),
      created: prev ? prev.created : new Date().toISOString(),
      cancelled: prev ? prev.cancelled : false,
      v: prev ? prev.v : 0,
    };
    const wasEdit = !!form.editId;
    queue(entry);
    if (navigator.vibrate) navigator.vibrate(15);
    resetForm();
    toast(`${wasEdit ? 'แก้แล้ว' : 'บันทึกแล้ว'} ${fmt(n)} · ${cat}`, 'แก้', () => startEdit(entry.id));
  }

  function startEdit(id) {
    const x = outbox[id] || store[id]; if (!x) return;
    Object.assign(form, { amount: String(x.amount), split: C.splitOf(trip, x.split) ? x.split : MAIN, date: x.date, note: x.note || '', editId: x.id });
    renderForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $('pad').addEventListener('click', e => { const b = e.target.closest('button'); if (b) press(b.dataset.k); });
  $('cats').addEventListener('click', e => { const b = e.target.closest('.cat'); if (b) commit(b.dataset.cat); });
  $('quick').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const q = trip.quick[Number(b.dataset.q)];
    commit(q.cat, q.note);
  });
  $('splitBtn').addEventListener('click', () => { form.split = C.nextSplit(trip, form.split); renderForm(); });
  $('note').addEventListener('input', e => { form.note = e.target.value; });
  $('note').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('dateInput').addEventListener('change', e => { form.date = e.target.value || null; renderForm(); });
  $('cancelEdit').addEventListener('click', resetForm);
  // Desktop keyboard: digits and Backspace go to the amount.
  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input, .overlay')) return;
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('del');
  });

  // ---------- list ----------
  function renderList() {
    const today = todayHere();
    const all = C.view(store, outbox);
    const t = C.totals(trip, all, today);
    // Deleted entries stay in the Sheet (column ยกเลิก) but leave the phone's list; the toast offers undo.
    const items = all.filter(x => !x.cancelled);
    $('statToday').textContent = fmt(t.today);
    $('statPer').textContent = fmt(t.todayPer);
    // Same figure as the summary's ต่อคน: shared entries + prepaid, each ÷ its split; personal ones left out.
    $('statTrip').textContent = fmt(C.summary(trip, all).perHead);
    if (!items.length) { $('list').innerHTML = '<div class="empty">ยังไม่มีรายการ</div>'; return; }
    $('list').innerHTML = C.groupByDay(items).map(g =>
      `<div class="day-h" data-date="${esc(g.date)}"><span>${g.date === today ? 'วันนี้ · ' : ''}${esc(thaiDate(g.date))}</span><span class="amt">${fmt(g.total)}</span></div>` +
      g.items.map(x => `
        <div class="item" data-id="${esc(x.id)}">
          <span class="ic" aria-hidden="true">${esc(catIc(x.cat))}</span>
          <div class="body">
            <div class="title">${esc(x.note || x.cat)}</div>
            <div class="meta">${esc(x.cat)}${x.split !== MAIN ? ' · <b>' + esc(splitLabel(x.split)) + '</b>' : ''}${x.by ? ' · ' + esc(x.by) : ''}${x.created ? ' · ' + timeAt(x.created) : ''}${outbox[x.id] ? `<span class="tag">${rejected.indexOf(x.id) >= 0 ? 'ส่งไม่ผ่าน' : 'รอส่ง'}</span>` : ''}</div>
          </div>
          <div>
            <div class="amt">${fmt(x.amount)}</div>
            <div class="acts"><button data-edit="${esc(x.id)}">แก้</button><button data-del="${esc(x.id)}">ลบ</button></div>
          </div>
        </div>`).join('')
    ).join('');
  }

  $('list').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const id = b.dataset.edit || b.dataset.del;
    const x = outbox[id] || store[id]; if (!x) return;
    if (b.dataset.edit) startEdit(id);
    else if (b.dataset.del) {
      queue(Object.assign({}, x, { cancelled: true }));
      toast('ลบแล้ว', 'เอาคืน', () => queue(Object.assign({}, outbox[id] || store[id], { cancelled: false })));
    }
  });

  // ---------- sync ----------
  const WRONG_TRIP = 'Web app URL นี้เป็นของทริปอื่น ตรวจลิงก์ตั้งค่าอีกครั้ง รายการที่จดไว้ยังอยู่ในเครื่อง';

  function queue(entry) {
    const s = C.splitOf(trip, entry.split);
    outbox = C.enqueue(outbox, Object.assign({}, entry, { n: s ? s.n : 1 }));
    save(K.outbox, outbox);
    renderList(); renderPill();
    sync();
  }

  function renderPill() {
    const n = Object.keys(outbox).length;
    let state = 'ok', text = 'ซิงก์แล้ว';
    if (!cfg.url || !cfg.token) { state = 'error'; text = 'ยังไม่ได้ตั้งค่า'; }
    else if (syncing) { state = 'syncing'; text = n ? `กำลังส่ง ${n}` : 'กำลังโหลด'; }
    else if (lastError === 'unauthorized') { state = 'error'; text = 'รหัสลับไม่ถูก'; }
    else if (lastError === 'wrong_trip') { state = 'error'; text = 'Sheet ผิดทริป'; }
    else if (rejected.length) { state = 'error'; text = `ส่งไม่ผ่าน ${rejected.length}`; }
    else if (n) { state = 'pending'; text = `รอส่ง ${n}`; }
    else if (lastError) { state = 'pending'; text = 'ออฟไลน์'; }
    $('syncPill').dataset.state = state;
    $('syncText').textContent = text;
  }

  async function sync() {
    if (!cfg.url || !cfg.token) { renderPill(); return; }
    if (syncing) { syncAgain = true; return; }
    syncing = true; renderPill();
    const sent = Object.keys(outbox).map(k => Object.assign({}, outbox[k]));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: cfg.token, app: C.APP_VERSION, trip: trip.id, puts: sent }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'error');
      const r = C.applySync(outbox, sent, data);
      store = r.store; outbox = r.outbox; rejected = r.rejected;
      cfg = Object.assign({}, cfg, { backend: data.backend || '1.x' });
      save(K.store, store); save(K.outbox, outbox); save(K.cfg, cfg);
      lastError = '';
    } catch (err) {
      lastError = String((err && err.message) || err);
    } finally {
      clearTimeout(timer);
      syncing = false;
      renderPill(); renderList();
      if (!$('summary').hidden) renderSummary();
      if (syncAgain) { syncAgain = false; sync(); }
    }
  }

  $('syncPill').addEventListener('click', () => {
    if (!cfg.url || lastError === 'wrong_trip' || lastError === 'unauthorized') openSettings();
    else sync();
  });
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  setInterval(() => { if (Object.keys(outbox).length) sync(); }, 30000);

  // ---------- toast ----------
  let toastTimer;
  function toast(text, action, fn) {
    $('toastText').textContent = text;
    const b = $('toastBtn');
    b.hidden = !action; b.textContent = action || '';
    b.onclick = () => { $('toast').hidden = true; if (fn) fn(); };
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
  }

  // ---------- summary ----------
  let sumDay = null;   // selected date, or null for the whole trip
  const home = n => (showHome ? ` ≈ ${trip.homeSymbol}${Math.round(n * trip.rate).toLocaleString('en-US')}` : '');
  const bars = (rows, max, label, attr) => rows.map(r => `
      <${attr ? 'button' : 'div'} class="bar-row${attr && r.key === sumDay ? ' on' : ''}"${attr ? ` data-day="${esc(r.key)}"` : ''}>
        <span class="bar-label">${label(r)}</span>
        <span class="bar-track"><span class="bar" style="width:${max ? Math.max(2, r.total / max * 100) : 0}%">${r.pre
          ? `<span class="bar-pre" style="width:${r.pre / r.total * 100}%"></span>` : ''}</span></span>
        <span class="bar-val">${fmt(r.total)}</span>
      </${attr ? 'button' : 'div'}>`).join('');

  function renderSummary() {
    const items = C.view(store, outbox);
    const s = C.summary(trip, items, sumDay);
    if (!s.days.length && !s.prepaid) { $('sumBody').innerHTML = '<div class="empty">ยังไม่มีรายการ</div>'; return; }
    if (sumDay && !s.days.some(d => d.date === sumDay)) { sumDay = null; return renderSummary(); }
    const today = todayHere();
    const dayMax = s.days.length ? Math.max(...s.days.map(d => d.total)) : 0;
    const prePct = s.total ? s.prepaid / s.total * 100 : 0;
    const catMax = s.cats.length ? s.cats[0].total : 0;
    $('sumBody').innerHTML = `
      <div class="hero">
        <div><small>ทั้งทริป</small><b>${fmt(s.total)}</b><span>${esc(home(s.total))}</span></div>
        <div><small>ต่อคน (ไม่รวมของส่วนตัว)</small><b>${fmt(s.perHead)}</b><span>${esc(home(s.perHead))}</span></div>
      </div>
      ${s.prepaid ? `<div class="split" aria-hidden="true"><span class="split-pre" style="width:${prePct}%"></span></div>
      <p class="split-key"><span><i class="k-pre"></i>จ่ายล่วงหน้า <b>${fmt(s.prepaid)}</b></span>
        <span><i class="k-spent"></i>ระหว่างทริป <b>${fmt(s.spent)}</b></span></p>` : ''}
      <h3>รายวัน <small>${s.days.length ? 'แตะวันเพื่อดูแยกหมวด' : 'ยังไม่มีรายการ'}</small></h3>
      <div class="bars">${bars(s.days.map(d => ({ key: d.date, total: d.total })), dayMax,
        r => esc((r.key === today ? 'วันนี้ ' : '') + thaiDate(r.key)), true)}</div>
      <h3>ตามหมวด · ${sumDay ? esc(thaiDate(sumDay)) : 'ทั้งทริป'}${!sumDay && s.prepaid ? ' <small>สีอ่อน = จ่ายล่วงหน้า</small>' : ''}</h3>
      <div class="bars">${bars(s.cats.map(c => ({ key: c.id, total: c.total, pre: c.pre })), catMax,
        r => `<span aria-hidden="true">${esc(catIc(r.key))}</span> ${esc(r.key)}`, false)}</div>
      ${sumDay ? `<button class="btn ghost" id="sumGo">ดูรายการวันที่ ${esc(thaiDate(sumDay))}</button>` : ''}
      <p class="note-s">${trip.prepaid.length
        ? 'ระหว่างทริปนับจากรายการในเครื่องนี้ จ่ายล่วงหน้าเป็นยอดที่ตั้งไว้ในแอป ถ้าแก้ใน Google Sheet ยอดที่นั่นอาจต่างจากนี้'
        : 'ตัวเลขจากรายการในเครื่องนี้ ไม่รวมค่าที่จ่ายล่วงหน้า ยอดเต็มดูใน Google Sheet'}</p>`;
  }

  $('sumBtn').addEventListener('click', () => { sumDay = null; renderSummary(); $('summary').hidden = false; });
  $('sumClose').addEventListener('click', () => { $('summary').hidden = true; });
  $('sumBody').addEventListener('click', e => {
    if (e.target.closest('#sumGo')) {
      const day = sumDay;
      $('summary').hidden = true;
      const h = document.querySelector(`.day-h[data-date="${day}"]`);
      if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const b = e.target.closest('[data-day]'); if (!b) return;
    sumDay = sumDay === b.dataset.day ? null : b.dataset.day;
    renderSummary();
  });

  // ---------- settings ----------
  function renderAbout() {
    $('ver').innerHTML = [`แอป ${C.APP_VERSION} · ${trip.id}`].concat(cfg.backend ? [`Script ${cfg.backend}`] : []).map(esc).join('<br>');
    const warns = [];
    if (lastError === 'wrong_trip') warns.push(WRONG_TRIP);
    if (rejected.length) warns.push(`มี ${rejected.length} รายการที่ Sheet ไม่รับ ยังเก็บไว้ในเครื่อง`);
    $('warns').innerHTML = warns.map(w => `<div>${esc(w)}</div>`).join('');
    $('warns').hidden = !warns.length;
  }

  let pickedName = '';
  function markNames() {
    document.querySelectorAll('#names button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.name === pickedName)));
  }
  function openSettings(intro) {
    pickedName = cfg.by || '';
    $('nameInput').value = trip.recorders.indexOf(pickedName) >= 0 ? '' : pickedName;
    markNames();
    $('urlInput').value = cfg.url || '';
    $('tokenInput').value = cfg.token || '';
    $('connBox').open = !cfg.url || !cfg.token;
    $('setIntro').textContent = intro || 'ใครเป็นคนจดในเครื่องนี้';
    $('setMsg').textContent = ''; $('setMsg').className = 'msg';
    $('sheetLink').hidden = !cfg.sheet;
    if (cfg.sheet) $('sheetLink').href = cfg.sheet;
    renderAbout();
    $('settings').hidden = false;
  }
  $('names').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    pickedName = b.dataset.name; $('nameInput').value = ''; markNames();
  });
  $('nameInput').addEventListener('input', e => { pickedName = e.target.value.trim(); markNames(); });
  $('gearBtn').addEventListener('click', () => openSettings());
  $('settings').addEventListener('click', e => { if (e.target === $('settings') && cfg.by && cfg.url) $('settings').hidden = true; });
  $('setSave').addEventListener('click', async () => {
    const url = $('urlInput').value.trim();
    const token = $('tokenInput').value.trim();
    const msg = $('setMsg');
    if (!pickedName) { msg.className = 'msg err'; msg.textContent = 'เลือกชื่อคนจดก่อน'; return; }
    if (!/^https?:\/\//.test(url) || !token) {
      msg.className = 'msg err'; msg.textContent = 'ใส่ Web app URL และรหัสลับให้ครบ'; $('connBox').open = true; return;
    }
    cfg = Object.assign({}, cfg, { url: url, token: token, by: pickedName });
    save(K.cfg, cfg);
    msg.className = 'msg'; msg.textContent = 'กำลังทดสอบการเชื่อมต่อ…';
    await sync();
    renderAbout();
    if (lastError === 'unauthorized') { msg.className = 'msg err'; msg.textContent = 'รหัสลับไม่ถูก'; return; }
    if (lastError === 'wrong_trip') { msg.className = 'msg err'; msg.textContent = 'Sheet ผิดทริป'; return; }
    if (lastError) { msg.className = 'msg err'; msg.textContent = 'ยังเชื่อมต่อไม่ได้ ตอนนี้จดเก็บไว้ในเครื่องก่อนได้'; setTimeout(() => { $('settings').hidden = true; }, 1500); return; }
    msg.className = 'msg ok'; msg.textContent = 'เชื่อมต่อแล้ว ✓';
    if ($('warns').hidden) setTimeout(() => { $('settings').hidden = true; }, 600);
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  // ---------- start ----------
  const link = C.parseSetupHash(location.hash);
  if (link) {
    cfg = Object.assign({}, cfg, { url: link.url, token: link.token, sheet: link.sheet || cfg.sheet });
    save(K.cfg, cfg);
    history.replaceState(null, '', location.pathname);
  }
  renderForm(); renderList(); renderPill();
  if (!cfg.by || !cfg.url || !cfg.token) openSettings(link ? 'เชื่อมต่อแล้ว เลือกชื่อคนจดในเครื่องนี้' : undefined);
  else sync();
})();
