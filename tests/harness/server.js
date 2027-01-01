// Loads Code.gs into Node with fake Google services (see docs/AcceptanceCriteria.md A2).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const CODE = fs.readFileSync(path.join(ROOT, 'Code.gs'), 'utf8');

// Google's documented limits for Script Properties.
const VALUE_LIMIT_BYTES = 9 * 1024;
const TOTAL_LIMIT_BYTES = 500 * 1024;

// Standard test rates (B3), ILS per unit, by ECB publishing date.
const STANDARD_RATES = {
  EUR: { '2025-01-15': 3.80, '2025-03-07': 3.90, '2025-03-10': 3.95, '2025-03-11': 4.00 },
  USD: { '2025-01-15': 3.50, '2025-03-07': 3.60, '2025-03-10': 3.62, '2025-03-11': 3.64 },
};
const LATEST_DATE = '2025-03-11';

function bytes(s) { return Buffer.byteLength(String(s), 'utf8'); }

function makeStore(opts) {
  const map = new Map();
  const limits = Object.assign({ value: VALUE_LIMIT_BYTES, total: TOTAL_LIMIT_BYTES }, opts);
  const total = () => { let n = 0; map.forEach((v, k) => { n += bytes(k) + bytes(v); }); return n; };
  return {
    map,
    limits,
    getProperty: k => (map.has(k) ? map.get(k) : null),
    setProperty(k, v) {
      v = String(v);
      if (bytes(v) > limits.value) throw new Error('Argument too large: value');
      const prev = map.has(k) ? bytes(k) + bytes(map.get(k)) : 0;
      if (total() - prev + bytes(k) + bytes(v) > limits.total) {
        throw new Error('You have exceeded the property storage quota. Please remove some properties and try again.');
      }
      map.set(k, v);
    },
    deleteProperty: k => { map.delete(k); },
    getKeys: () => Array.from(map.keys()),
    snapshot: () => new Map(map),
  };
}

// Emulates api.frankfurter.app: a date returns the nearest earlier publishing day,
// a future date returns the latest, a range returns the publishing days inside it.
function makeFetch(rates, state) {
  function pub(cur) { return Object.keys(rates[cur] || {}).sort(); }
  function onOrBefore(cur, d) { const ds = pub(cur).filter(x => x <= d); return ds[ds.length - 1]; }
  function toIls(cur, d) { return rates[cur] && rates[cur][d]; }
  function response(code, body) {
    return { getResponseCode: () => code, getContentText: () => JSON.stringify(body) };
  }
  return {
    calls: state.calls,
    fetch(url) {
      state.calls.push(url);
      if (state.outage) throw new Error('Address unavailable: ' + url);
      const u = new URL(url);
      const p = u.pathname.replace(/^\//, '');
      const from = u.searchParams.get('from');
      const to = u.searchParams.get('to').split(',');
      if (p.includes('..')) {
        const [a, b] = p.split('..');
        const out = {};
        pub(from).filter(d => d >= a && d <= b).forEach(d => { out[d] = { ILS: toIls(from, d) }; });
        return response(200, { start_date: a, end_date: b, rates: out });
      }
      if (from === 'ILS') {
        const d = LATEST_DATE, out = {};
        to.forEach(t => { const r = toIls(t, onOrBefore(t, d)); if (r) out[t] = Math.round(1 / r * 1e6) / 1e6; });
        return response(200, { date: d, rates: out });
      }
      const want = p === 'latest' ? LATEST_DATE : p;
      const d = onOrBefore(from, want > LATEST_DATE ? LATEST_DATE : want);
      if (!d) return response(404, { message: 'not found' });
      return response(200, { date: d, rates: { [to[0]]: toIls(from, d) } });
    },
  };
}

// Records everything written to a spreadsheet so export tests can inspect it.
function makeSpreadsheetApp(log) {
  function range(r, c, nr, nc) {
    const rec = { r, c, nr, nc, calls: {} };
    log.ranges.push(rec);
    return new Proxy({}, {
      get(_, name) {
        return (...args) => { (rec.calls[name] = rec.calls[name] || []).push(args); return this; };
      },
    });
  }
  const sheet = {
    setName: n => { log.sheetName = n; },
    setColumnWidth() {}, setRowHeight() {}, setFrozenRows() {},
    getRange: range,
  };
  function richText() {
    const rt = { text: '', links: [], styles: [] };
    const b = {
      setText(t) { rt.text = t; return b; },
      setTextStyle(s, e, st) { rt.styles.push({ s, e, st }); return b; },
      setLinkUrl(s, e, url) { rt.links.push({ s, e, url }); return b; },
      build: () => rt,
    };
    return b;
  }
  function textStyle() {
    const st = {};
    const b = { setForegroundColor(c) { st.color = c; return b; }, build: () => st };
    return b;
  }
  return {
    create(name) { log.created = name; return { getActiveSheet: () => sheet, getUrl: () => 'https://sheet.example/' + encodeURIComponent(name) }; },
    newRichTextValue: richText,
    newTextStyle: textStyle,
    BorderStyle: { SOLID: 'SOLID' },
  };
}

// createServer({ rates, outage, limits }) -> { fn..., fakes }
// Every call runs Code.gs fresh, with its own empty storage unless a store is passed.
function createServer(opts = {}) {
  const store = opts.store || makeStore(opts.limits);
  const fetchState = { calls: [], outage: !!opts.outage };
  const lockState = { depth: 0, acquired: 0, writesOutsideLock: [] };
  const sheetLog = { ranges: [] };
  let uuidN = 0;

  // Track writes that happen while nobody holds the lock (D7).
  const guardedStore = Object.assign({}, store, {
    setProperty(k, v) { if (lockState.depth === 0) lockState.writesOutsideLock.push(k); return store.setProperty(k, v); },
    deleteProperty(k) { if (lockState.depth === 0) lockState.writesOutsideLock.push('-' + k); return store.deleteProperty(k); },
  });

  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => guardedStore },
    LockService: {
      getScriptLock: () => ({
        waitLock() { lockState.depth++; lockState.acquired++; },
        releaseLock() { lockState.depth--; },
      }),
    },
    UrlFetchApp: makeFetch(opts.rates || STANDARD_RATES, fetchState),
    Utilities: {
      getUuid: () => 'id' + String(++uuidN).padStart(4, '0'),
      // Supports the patterns Code.gs uses: yyyy-MM-dd and yyyy-MM-dd'T'HH:mm.
      formatDate(d, tz, fmt) {
        const parts = {};
        new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
          .formatToParts(d).forEach(p => { parts[p.type] = p.value; });
        return fmt.replace('yyyy', parts.year).replace('MM', parts.month).replace('dd', parts.day)
          .replace("'T'", 'T').replace('HH', parts.hour).replace('mm', parts.minute);
      },
    },
    Session: { getScriptTimeZone: () => 'Asia/Jerusalem' },
    SpreadsheetApp: makeSpreadsheetApp(sheetLog),
    HtmlService: {},
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'Code.gs' });
  // Values returned from the sandbox come from another realm; copy them to plain
  // objects so assert.deepStrictEqual compares content, not prototypes.
  const plain = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const api = {};
  Object.keys(ctx).forEach(k => {
    if (typeof ctx[k] === 'function') api[k] = (...a) => plain(ctx[k](...a.map(plain)));
  });
  api.raw = ctx;
  api.store = store;
  api.fetch = fetchState;
  api.lock = lockState;
  api.sheet = sheetLog;
  return api;
}

// The standard test trip (B3).
function standardTrip(server, extra = {}) {
  return server.createTrip(Object.assign({
    title: 'Austria 2025', country: 'Austria', currency: 'EUR',
    startDate: '2025-03-09', endDate: '2025-03-15', fee: 1,
  }, extra)).id;
}

function expense(tripId, extra = {}) {
  return Object.assign({
    tripId, date: '2025-03-10', expense: 'Lunch', type: 'Meals',
    amount: 100, currency: 'EUR', amountILS: 398.95, rate: 3.95,
    rateDate: '2025-03-10', rateSource: 'live',
  }, extra);
}

module.exports = { createServer, makeStore, standardTrip, expense, STANDARD_RATES, VALUE_LIMIT_BYTES };
