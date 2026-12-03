// Pure logic for the expense app, shared by every trip. Loaded by
// expense/app.js in the browser (window.ExpCore) and by the unit tests
// (require). No DOM, no network.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExpCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Version of this app (expense/core.js + app.js + app.css). Bump on every change. */
  const APP_VERSION = '2.0.0';
  /**
   * Request/response format between the app and backend.gs ("API").
   * - The app sends `api: current` with every request. A backend that can no
   *   longer serve that API refuses with error "app_old" (reload the page).
   * - The backend reports its own `api`. Below `minBackend` the app stops
   *   sending ("backend_old": paste the new backend.gs and deploy).
   * Bump `current` only when the format changes; a backend that does not
   * report `api` is the first Taipei 2026 one, which speaks API 1.
   */
  const API = { current: 1, minBackend: 1 };
  const MAX_DIGITS = 7;

  // ---------------------------------------------------------------- trip config

  /**
   * Fill in defaults and check a trip config (the JSON in the trip's
   * expense/index.html). Throws with a readable message if something required
   * is missing, so a broken trip page fails loudly on the owner's own phone.
   */
  function normalizeTrip(t) {
    if (!t || typeof t !== 'object') throw new Error('trip config missing');
    const need = ['id', 'title', 'timeZone', 'currency', 'cats', 'splits'];
    need.forEach(k => { if (!t[k] || (Array.isArray(t[k]) && !t[k].length)) throw new Error('trip config: ' + k + ' missing'); });
    const splits = t.splits.map(s => ({ id: s.id, label: s.label || s.id, n: Number(s.n) || 1 }));
    const cats = t.cats.map(c => ({ id: c.id, icon: c.icon || '•' }));
    return {
      id: t.id,
      title: t.title,
      timeZone: t.timeZone,
      currency: t.currency,
      symbol: t.symbol || t.currency + ' ',
      home: t.home || 'THB',
      homeSymbol: t.homeSymbol || '฿',
      rate: Number(t.rate) || 0,
      cats: cats,
      splits: splits,
      quick: (t.quick || []).filter(q => cats.some(c => c.id === q.cat)),
      recorders: t.recorders || [],
      storeKey: t.storeKey || 'exp:' + t.id,
    };
  }

  // ---------------------------------------------------------------- helpers

  /** Calendar date (yyyy-mm-dd) in the trip's time zone for a given instant. */
  function today(timeZone, now) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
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

  function splitOf(trip, id) {
    return trip.splits.find(s => s.id === id) || null;
  }

  /** What one person pays for this entry under its split. */
  function perPerson(trip, amount, split) {
    const s = splitOf(trip, split);
    return amount / (s ? s.n : 1);
  }

  function nextSplit(trip, split) {
    const ids = trip.splits.map(s => s.id);
    return ids[(ids.indexOf(split) + 1) % ids.length];
  }

  /** Server entries overlaid with entries still waiting to be sent. */
  function view(store, outbox) {
    const m = Object.assign({}, store, outbox);
    return Object.keys(m).map(k => m[k])
      .sort((a, b) => (b.date + (b.created || '')).localeCompare(a.date + (a.created || '')));
  }

  /** Today, today per person (first split only, e.g. "everyone"), whole trip. */
  function totals(trip, entries, day) {
    const main = trip.splits[0];
    let sum = 0, shared = 0, trip_ = 0;
    entries.forEach(x => {
      if (x.cancelled) return;
      trip_ += x.amount;
      if (x.date === day) {
        sum += x.amount;
        if (x.split === main.id) shared += x.amount;
      }
    });
    return { today: sum, todayPer: shared / main.n, trip: trip_ };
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
    return { store: store, outbox: next, rejected: Array.from(rejected).filter(id => next[id]) };
  }

  /** Setup link hash: #u=<web app url>&t=<token>&s=<sheet url> */
  function parseSetupHash(hash) {
    const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    const u = p.get('u'), t = p.get('t');
    if (!u || !t) return null;
    return { url: u, token: t, sheet: p.get('s') || '' };
  }

  // ---------------------------------------------------------------- compatibility

  /**
   * Read the version block a backend sends with every reply and decide whether
   * this app can work with it.
   *   ok: false  -> stop sending (entries stay on the phone), show `problem`
   *   warnings   -> keep working, show them in settings
   */
  function checkServer(trip, data) {
    const info = {
      api: Number(data && data.api) || 1,
      backend: (data && data.backend) || '1.x',
      schema: Number(data && data.schema) || 1,
      trip: (data && data.trip) || '',
    };
    const out = { ok: true, problem: '', warnings: [], info: info };
    if (info.api < API.minBackend) {
      out.ok = false;
      out.problem = 'backend_old';
    }
    if (info.trip && info.trip !== trip.id) {
      out.ok = false;
      out.problem = out.problem || 'wrong_trip';
    }
    // A backend that reports its lists: anything the page offers but the Sheet
    // would refuse is worth a warning before money gets logged against it.
    if (data && Array.isArray(data.cats)) {
      trip.cats.filter(c => data.cats.indexOf(c.id) < 0)
        .forEach(c => out.warnings.push('หมวด "' + c.id + '" ไม่มีใน Sheet'));
    }
    if (data && Array.isArray(data.splits)) {
      trip.splits.filter(s => data.splits.indexOf(s.id) < 0)
        .forEach(s => out.warnings.push('วิธีหาร "' + s.id + '" ไม่มีใน Sheet'));
    }
    return out;
  }

  return {
    APP_VERSION, API, normalizeTrip, today, pressKey, splitOf, perPerson, nextSplit,
    view, totals, groupByDay, enqueue, applySync, parseSetupHash, checkServer,
  };
});
