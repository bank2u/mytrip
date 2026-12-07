// Pure logic for the expense app, shared by every trip. Loaded by
// expense/app.js in the browser (window.ExpCore) and by the unit tests
// (require). No DOM, no network.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExpCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Version of this app (expense/core.js + app.js + app.css). Bump on every change. */
  const APP_VERSION = '3.5.0';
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
    const rate = Number(t.rate) || 0;
    const home = t.home || 'THB';
    // Paid before the trip, in whole units of the trip currency. An amount in
    // the home currency is converted with the app's rate (skipped if no rate).
    const prepaid = (t.prepaid || []).map(p => {
      let amount = Number(p.amount) || 0;
      if (p.currency && p.currency !== t.currency) amount = p.currency === home && rate > 0 ? amount / rate : 0;
      const known = cats.find(c => c.id === p.cat);
      return { cat: p.cat, icon: p.icon || (known ? known.icon : '•'), amount: Math.round(amount), n: Number(p.n) || 1 };
    }).filter(p => p.cat && p.amount > 0);
    return {
      id: t.id,
      title: t.title,
      timeZone: t.timeZone,
      currency: t.currency,
      symbol: t.symbol || t.currency + ' ',
      home: home,
      homeSymbol: t.homeSymbol || '฿',
      rate: rate,
      cats: cats,
      prepaid: prepaid,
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

  // ---------------------------------------------------------------- summary screen

  /**
   * Numbers for the summary screen, from the entries on this phone (works
   * offline) plus the trip's prepaid items. `day` limits the category
   * breakdown to one date (prepaid items belong to no day, so they drop out).
   *   days:     [{ date, total }] oldest first, entries only
   *   cats:     [{ id, total, pre? }] largest first, only categories with
   *             spending; `pre` = the prepaid part of `total`, when there is one
   *   spent:    entries on this phone
   *   prepaid:  paid before the trip
   *   total:    whole trip (spent + prepaid)
   *   perHead:  what one person on our side pays: every shared entry or
   *             prepaid item ÷ its split size; personal ones left out
   */
  function summary(trip, entries, day) {
    const live = entries.filter(x => !x.cancelled);
    const byDay = {}, byCat = {}, preCat = {};
    let spent = 0, prepaid = 0, perHead = 0;
    live.forEach(x => {
      spent += x.amount;
      byDay[x.date] = (byDay[x.date] || 0) + x.amount;
      const s = splitOf(trip, x.split);
      if (s && s.n > 1) perHead += x.amount / s.n;
      if (!day || x.date === day) byCat[x.cat] = (byCat[x.cat] || 0) + x.amount;
    });
    (trip.prepaid || []).forEach(p => {
      prepaid += p.amount;
      if (p.n > 1) perHead += p.amount / p.n;
      if (!day) {
        byCat[p.cat] = (byCat[p.cat] || 0) + p.amount;
        preCat[p.cat] = (preCat[p.cat] || 0) + p.amount;
      }
    });
    const order = trip.cats.map(c => c.id);
    return {
      total: spent + prepaid,
      spent: spent,
      prepaid: prepaid,
      perHead: perHead,
      days: Object.keys(byDay).sort().map(d => ({ date: d, total: byDay[d] })),
      cats: Object.keys(byCat).map(id => (preCat[id] ? { id: id, total: byCat[id], pre: preCat[id] } : { id: id, total: byCat[id] }))
        .sort((a, b) => b.total - a.total || order.indexOf(a.id) - order.indexOf(b.id)),
    };
  }

  return {
    APP_VERSION, normalizeTrip, today, pressKey, splitOf, perPerson, nextSplit,
    view, totals, groupByDay, enqueue, applySync, parseSetupHash, summary,
  };
});
