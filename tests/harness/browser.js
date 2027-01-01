// Runs the app's real page in jsdom, with its server calls routed into the
// server harness (see docs/AcceptanceCriteria.md A3). No network, no Google Maps.
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { createServer } = require('./server');
const { makeGoogleMaps } = require('./gmaps');

const ROOT = path.join(__dirname, '..', '..');

function buildHtml() {
  const index = fs.readFileSync(path.join(ROOT, 'Index.html'), 'utf8');
  return index.replace(/<\?!=\s*include\('([^']+)'\)\s*\?>/g, (_, name) =>
    fs.readFileSync(path.join(ROOT, name + '.html'), 'utf8'));
}
const HTML = buildHtml();

// google.script.run: each call goes to the server harness on the next tick,
// then to the page's success or failure handler, like the real bridge.
function makeBridge(server, calls, failing) {
  function runner(ok, fail) {
    return new Proxy({}, {
      get(_, name) {
        if (name === 'withSuccessHandler') return fn => runner(fn, fail);
        if (name === 'withFailureHandler') return fn => runner(ok, fn);
        if (name === 'withUserObject') return () => runner(ok, fail);
        return (...args) => {
          calls.push({ name, args });
          setTimeout(() => {
            try {
              if (failing.has(name)) throw new Error(name + ' failed (test)');
              if (typeof server[name] !== 'function') throw new Error('No server function ' + name);
              const res = server[name](...args);
              if (ok) ok(res);
            } catch (e) { if (fail) fail(e); }
          }, 0);
        };
      },
    });
  }
  return { script: { run: runner(null, null), host: { close() {}, setHeight() {} }, url: { getLocation() {} } } };
}

// openApp({ server, setup, maps, geo, phone })
//   maps:  true (stand-in Google Maps), { places } (stand-in with place data), or 'fail' (never loads)
//   geo:   { lat, lng } device location, or left out for "location denied"
//   phone: true to look like an Android phone
// → { window, document, S, server, calls, errors, settle, maps }
async function openApp(opts = {}) {
  const gm = opts.maps && opts.maps !== 'fail' ? makeGoogleMaps(typeof opts.maps === 'object' ? opts.maps : {}) : null;
  const server = opts.server || createServer(opts.serverOptions);
  if (opts.setup) opts.setup(server);
  const calls = [], errors = [], failing = new Set(opts.failing || []);
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e && (e.message || e))));
  vc.on('error', e => errors.push(String(e)));
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://script.google.com/macros/s/test/exec',
    virtualConsole: vc,
    beforeParse(w) {
      w.google = makeBridge(server, calls, failing);
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = function () {};
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      const geo = opts.geo;
      w.navigator.geolocation = {
        getCurrentPosition: (ok, fail) => setTimeout(() => (geo ? ok({ coords: { latitude: geo.lat, longitude: geo.lng, accuracy: 10 } }) : fail && fail({ code: 1, message: 'denied (test)' })), 0),
        watchPosition() { return 0; }, clearWatch() {},
      };
      if (gm) w.google.maps = gm.maps;
      if (opts.phone) Object.defineProperty(w.navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile' });
      w.URL.createObjectURL = blob => { (w.__downloads = w.__downloads || []).push(blob); return 'blob:test'; };
      w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = function () {};
      w.alert = () => {}; w.confirm = () => true;
    },
  });
  const w = dom.window;
  const settle = async (ms = 30) => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, ms / 5)); };
  await settle(60);
  return {
    window: w, document: w.document, server, calls, errors, settle, maps: gm && gm.log,
    // Makes Google Maps load after a failure, as if the connection came back.
    mapsComeBack(o = {}) { const g = makeGoogleMaps(o); w.google.maps = g.maps; this.maps = g.log; return g.log; },
    get S() { return w.eval('S'); },
    run: code => w.eval(code),
    // Like run, but returns a plain copy that compares correctly outside the page.
    json: code => JSON.parse(w.eval('JSON.stringify(' + code + ')') || 'null'),
    // What a user can read: page text without scripts and styles.
    text() {
      const c = w.document.body.cloneNode(true);
      c.querySelectorAll('script,style,template').forEach(n => n.remove());
      return c.textContent.replace(/\s+/g, ' ');
    },
    close: () => w.close(),
  };
}

module.exports = { openApp };
