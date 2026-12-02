// Pure logic for the expense page. Loaded by index.html (window.ExpCore) and by
// the unit tests (require). No DOM, no network.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExpCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SPLITS = ['ทั้ง 4 คน', 'เราสองคน', 'ส่วนตัว'];
  const SHARE = { 'ทั้ง 4 คน': 4, 'เราสองคน': 2, 'ส่วนตัว': 1 };
  const MAX_DIGITS = 7;

  /** Calendar date (yyyy-mm-dd) in Taiwan for a given instant. */
  function todayTW(now) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now || new Date());
  }

  /** Keypad: append a key ('0'-'9', '00') or 'del' to the amount string. */
  function pressKey(amount, key) {
    amount = amount || '';
    if (key === 'del') return amount.slice(0, -1);
    if (!/^(\d|00)$/.test(key)) return amount;
    const next = (amount + key).replace(/^0+/, '');
    return next.length > MAX_DIGITS ? amount : next;
  }

  /** What one person pays for this entry under its split. */
  function perPerson(amount, split) {
    return amount / (SHARE[split] || 1);
  }

  function nextSplit(split) {
    const i = SPLITS.indexOf(split);
    return SPLITS[(i + 1) % SPLITS.length];
  }

  /** Server entries overlaid with entries still waiting to be sent. */
  function view(store, outbox) {
    const m = Object.assign({}, store, outbox);
    return Object.keys(m).map(k => m[k])
      .sort((a, b) => (b.date + (b.created || '')).localeCompare(a.date + (a.created || '')));
  }

  function totals(entries, today) {
    let day = 0, dayShared = 0, trip = 0;
    entries.forEach(x => {
      if (x.cancelled) return;
      trip += x.amount;
      if (x.date === today) {
        day += x.amount;
        if (x.split === 'ทั้ง 4 คน') dayShared += x.amount;
      }
    });
    return { today: day, todayPer: dayShared / 4, trip: trip };
  }

  /** Days newest first, each with its live total. */
  function groupByDay(entries) {
    const by = {};
    entries.forEach(x => { (by[x.date] = by[x.date] || []).push(x); });
    return Object.keys(by).sort().reverse().map(date => ({
      date: date,
      items: by[date],
      total: by[date].filter(x => !x.cancelled).reduce((s, x) => s + x.amount, 0),
    }));
  }

  /** Put a new or changed entry in the outbox, bumping its local version. */
  function enqueue(outbox, entry) {
    const prev = outbox[entry.id];
    const v = Math.max(entry.v || 0, prev ? prev.v : 0) + 1;
    const next = Object.assign({}, outbox);
    next[entry.id] = Object.assign({}, entry, { v: v });
    return next;
  }

  /**
   * After a successful sync: the server list becomes the store, and each sent
   * entry leaves the outbox unless it was rejected or changed again meanwhile.
   */
  function applySync(outbox, sent, data) {
    const store = {};
    (data.entries || []).forEach(x => { store[x.id] = x; });
    const rejected = new Set(data.rejected || []);
    const next = Object.assign({}, outbox);
    sent.forEach(x => {
      if (!rejected.has(x.id) && next[x.id] && next[x.id].v === x.v) delete next[x.id];
    });
    return { store: store, outbox: next };
  }

  /** Setup link hash: #u=<web app url>&t=<token>&s=<sheet url> */
  function parseSetupHash(hash) {
    const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    const u = p.get('u'), t = p.get('t');
    if (!u || !t) return null;
    return { url: u, token: t, sheet: p.get('s') || '' };
  }

  return { SPLITS, todayTW, pressKey, perPerson, nextSplit, view, totals, groupByDay, enqueue, applySync, parseSetupHash };
});
