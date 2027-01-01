// Screen tests (C) for every map, using the Google Maps stand-in (tests/harness/gmaps.js).
'use strict';
process.env.TZ = 'Europe/Vienna';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('../harness/browser');
const { standardTrip } = require('../harness/server');

const VIENNA = { lat: 48.2082, lng: 16.3738 };
const PADDING = { top: 60, right: 50, bottom: 50, left: 50 };

function ci(tripId, name, type, time, extra = {}) {
  return Object.assign({ tripId, name, type, timestamp: time, lat: 48.19, lng: 16.38 }, extra);
}

const mapTrip = (s, id) => {
  s.saveCheckin(ci(id, 'Belvedere', 'museum', '2025-03-10T10:00', { lat: 48.1915, lng: 16.3809, googlePlaceId: 'ChIJbel' }));
  s.saveCheckin(ci(id, 'No GPS cafe', 'restaurant', '2025-03-10T12:00', { lat: null, lng: null }));
  s.saveCheckin(ci(id, 'Hotel Sacher', 'hotel', '2025-03-10T21:00', { lat: 48.2039, lng: 16.3696 }));
  s.saveCheckin(ci(id, 'Prater', 'attraction', '2025-03-11T10:00', { lat: 48.2166, lng: 16.3959 }));
};

async function trackerMap(setup, opts = {}) {
  let id;
  const app = await openApp(Object.assign({ maps: true }, opts, { setup: s => { id = standardTrip(s, opts.trip); if (setup) setup(s, id); } }));
  app.run(`openTrip(${JSON.stringify(id)}); navigate('tracker')`);
  await app.settle(100);
  app.run("switchTrackerTab('map')");
  await app.settle(150);
  app.tripId = id;
  app.map = app.run('S.leafletMap');
  return app;
}

const bankTrip = (s, id) => {
  s.savePlanPlace({ tripId: id, name: 'Schönbrunn', type: 'attraction', lat: 48.1845, lng: 16.3122, description: 'Palace and gardens' });
  s.savePlanPlace({ tripId: id, name: 'Naschmarkt', type: 'restaurant', lat: 48.1985, lng: 16.3631 });
  s.savePlanPlace({ tripId: id, name: 'Somewhere later', type: 'place' });
  const p = s.getPlan(id).bank[0].id;
  s.setPlanDayAssignment(id, '2025-03-12', [p]);
};

async function plannerMap(setup, opts = {}) {
  let id;
  const app = await openApp(Object.assign({ maps: true }, opts, { setup: s => { id = standardTrip(s, opts.trip); if (setup) setup(s, id); } }));
  app.run(`openTrip(${JSON.stringify(id)}); navigate('planner')`);
  await app.settle(100);
  app.run("switchPlannerTab('map')");
  await app.settle(200);
  app.tripId = id;
  app.map = app.run('S.plannerMap');
  app.placeId = name => app.run(`S.planBank.find(p => p.name === ${JSON.stringify(name)}).id`);
  app.pinOf = name => app.maps.pinsOn(app.map).find(m => m._placeId === app.placeId(name));
  return app;
}

const menu = app => app.document.getElementById('plannerContextMenu');
const shown = el => !!el && el.style.display !== 'none';

// ---- G7 My location ----

test('G7.1 map.myLocation.centres: the Tracker map\'s "my location" centres and zooms on the device', async () => {
  const app = await trackerMap(mapTrip, { geo: VIENNA });
  app.run("focusTrackerMapOnMyLocation(document.querySelector('#panel-tracker-map .map-location-btn, .map-location-btn'))");
  await app.settle();
  assert.deepEqual([app.map.center.lat(), app.map.center.lng(), app.map.zoom], [VIENNA.lat, VIENNA.lng, 16]);
  app.close();
});

test('G7.1 map.myLocation.centres: the Planner map\'s "my location" centres and zooms on the device', async () => {
  const app = await plannerMap(bankTrip, { geo: VIENNA });
  app.run('focusPlannerMapOnMyLocation(null)');
  await app.settle();
  assert.deepEqual([app.map.center.lat(), app.map.center.lng(), app.map.zoom], [VIENNA.lat, VIENNA.lng, 16]);
  app.close();
});

test('G7.3 map.myLocation.denied: with location denied, the app says so', async () => {
  const app = await trackerMap(mapTrip);
  app.run('focusTrackerMapOnMyLocation(null)');
  await app.settle();
  assert.match(app.document.getElementById('toast').textContent, /Could not get your location/);
  app.close();
});

// ---- G8 Load failure ----

test('G8.3 map.loadFail.showsRetry / map.retry.reloads: a failed map load shows Retry, and Retry loads the map', async () => {
  let id;
  const app = await openApp({ maps: 'fail', setup: s => { id = standardTrip(s); mapTrip(s, id); } });
  app.run(`openTrip(${JSON.stringify(id)}); navigate('tracker'); switchTrackerTab('map')`);
  await app.settle(150);
  const script = [...app.document.querySelectorAll('script')].reverse().find(s => /maps\.googleapis/.test(s.src || ''));
  assert.ok(script, 'the app asked for the Google Maps library');
  script.onerror();
  const retry = [...app.document.querySelectorAll('#tracker-map button')].find(b => /Retry/.test(b.textContent));
  assert.ok(retry, 'a Retry button is shown in the map');
  const log = app.mapsComeBack();
  retry.click();
  await app.settle(100);
  assert.ok(app.run('S.leafletMap'), 'the map was created after Retry');
  assert.equal(log.pinsOn(app.run('S.leafletMap')).length, 3);
  app.close();
});

// ---- 57–59 Place picker ----

async function picker(opts = {}) {
  const app = await trackerMap(null, opts);
  if (opts.coords) app.run(`S.gpsCoords = ${JSON.stringify(opts.coords)}`);
  app.run("openMapPicker('checkin')");
  await app.settle(200);
  app.pmap = app.run('_mpMap');
  return app;
}

test('57.2 picker.confirmDisabledUntilPin: Confirm stays disabled until a pin is placed', async () => {
  const app = await picker();
  assert.equal(app.document.getElementById('mapPickerConfirmBtn').disabled, true);
  app.pmap.tap(48.2, 16.37);
  assert.equal(app.document.getElementById('mapPickerConfirmBtn').disabled, false);
  app.close();
});

test('57.1 picker.pinSetsLocation: dropping the pin and confirming stores that location on the check-in', async () => {
  const app = await picker();
  app.pmap.tap(48.2001, 16.3701);
  app.run('confirmMapPin()');
  assert.deepEqual(app.json('S.gpsCoords'), { lat: 48.2001, lng: 16.3701 });
  app.close();
});

test('58.1 picker.openAt: with a location, the picker opens there', async () => {
  const app = await picker({ coords: { lat: 48.2, lng: 16.37 } });
  assert.deepEqual([app.pmap.center.lat(), app.pmap.center.lng(), app.pmap.zoom], [48.2, 16.37, 15]);
  app.close();
});

test('58.1 picker.openAt: without a location, the picker opens on the trip country', async () => {
  const app = await picker();
  assert.deepEqual([app.pmap.center.lat(), app.pmap.center.lng()], [47.5, 14.5]);
  app.close();
});

test('58.1 picker.openAt: with no known country, the picker opens on a world view', async () => {
  const app = await picker({ trip: { country: 'Atlantis' } });
  assert.equal(app.pmap.zoom, 2);
  app.close();
});

test('59.1 picker.myLocation.movesPin: "my location" in the picker centres the map and moves the pin there', async () => {
  const app = await picker({ geo: VIENNA });
  app.run('useMyLocationInPicker()');
  await app.settle();
  const pin = app.maps.pinsOn(app.pmap)[0];
  assert.deepEqual([pin.position.lat(), pin.position.lng(), app.pmap.center.lat()], [VIENNA.lat, VIENNA.lng, VIENNA.lat]);
  assert.deepEqual(app.json('_mpCoords'), VIENNA);
  app.close();
});

// ---- 69–72 Tracker map ----

test('69.1 trackerMap.numbering: located check-ins show as pins 1, 2, 3 in visit order, joined by a line in that order', async () => {
  const app = await trackerMap(mapTrip);
  const pins = app.maps.pinsOn(app.map).map(p => [p.title, String(p.label.text).replace(/\D/g, '')]);
  assert.deepEqual(pins, [['Belvedere', '1'], ['Hotel Sacher', '2'], ['Prater', '3']]);
  const line = app.maps.linesOn(app.map)[0];
  assert.deepEqual(line.path.map(p => p.lat()), [48.1915, 48.2039, 48.2166]);
  app.close();
});

test('69.2 trackerMap.skipsUnlocated: a check-in without a location has no pin and is not on the line', async () => {
  const app = await trackerMap(mapTrip);
  assert.ok(!app.maps.pinsOn(app.map).some(p => p.title === 'No GPS cafe'));
  assert.equal(app.maps.linesOn(app.map)[0].path.length, 3);
  app.close();
});

test('71.1 trackerMap.popup.details: tapping a pin shows its name, type, time, Edit, an exact Google Maps link and the photo', async () => {
  const app = await trackerMap(mapTrip, { maps: { places: { photoFor: q => (q === 'Belvedere' ? 'https://photo.example/belvedere.jpg' : null) } } });
  app.maps.pinsOn(app.map).find(p => p.title === 'Belvedere').tap();
  await app.settle(60);
  const info = app.maps.infoWindows.find(w => w.isOpen);
  assert.ok(info, 'details are open');
  assert.match(info.content, /Belvedere/);
  assert.match(info.content, /Museum/i);
  assert.match(info.content, /Edit/);
  assert.match(info.content, /query_place_id=ChIJbel/);
  assert.match(info.content, /<img src="https:\/\/photo\.example\/belvedere\.jpg"/);
  app.close();
});

test('71.2 trackerMap.popup.noPhoto: with no photo, the details show with no empty photo box', async () => {
  const app = await trackerMap(mapTrip);
  app.maps.pinsOn(app.map).find(p => p.title === 'Prater').tap();
  await app.settle(60);
  const info = app.maps.infoWindows.find(w => w.isOpen);
  assert.match(info.content, /Prater/);
  assert.doesNotMatch(info.content, /<img/);
  app.close();
});

test('72.1 trackerMap.emptyCentresCountry: with no located check-ins, the map opens on the trip country', async () => {
  const app = await trackerMap((s, id) => s.saveCheckin(ci(id, 'No GPS', 'place', '2025-03-10T10:00', { lat: null, lng: null })));
  assert.deepEqual([app.map.center.lat(), app.map.center.lng()], [47.5, 14.5]);
  app.close();
});

// ---- 80 Add from the map ----

test('80.1 plan.mapAdd.emptySpot: picking an empty spot offers "Add to Bank" with that location', async () => {
  const app = await plannerMap(bankTrip);
  app.run('_showContextMenu(120, 120, { lat: 48.21, lng: 16.36 }, null)');
  await app.settle();
  assert.ok(shown(menu(app)));
  assert.match(menu(app).textContent, /Add to Bank/);
  assert.match(menu(app).textContent, /48\.21000, 16\.36000/);
  app.run('_contextMenuAddToBank()');
  await app.settle();
  assert.deepEqual(app.json('S.planGpsCoords'), { lat: 48.21, lng: 16.36 });
  assert.equal(app.document.getElementById('plan-form-wrap').style.display, 'block');
  app.close();
});

test('80.2 plan.mapAdd.knownPlace: picking a known place shows its name, photo, website and summary', async () => {
  const details = { ChIJkh: { name: 'Kunsthistorisches Museum', lat: 48.2037, lng: 16.3617, types: ['museum'], website: 'https://www.khm.at/', editorial_summary: { overview: 'Fine art museum' }, photoUrl: 'https://photo.example/khm.jpg', formatted_address: 'Maria-Theresien-Platz' } };
  const app = await plannerMap(bankTrip, { maps: { places: { details } } });
  app.run("_showContextMenu(120, 120, { lat: 48.2037, lng: 16.3617 }, 'ChIJkh')");
  await app.settle(60);
  const html = menu(app).innerHTML;
  assert.match(menu(app).textContent, /Kunsthistorisches Museum/);
  assert.match(menu(app).textContent, /khm\.at/);
  assert.match(menu(app).textContent, /Fine art museum/);
  assert.match(html, /<img src="https:\/\/photo\.example\/khm\.jpg"/);
  app.close();
});

// ---- 92–98 Planner map ----

test('92.1 planMap.pins: every located Bank place has a pin with its type icon; places without a location have none', async () => {
  const app = await plannerMap(bankTrip);
  const pins = app.maps.pinsOn(app.map);
  assert.equal(pins.length, 2);
  assert.equal(app.pinOf('Schönbrunn').label.text, app.run("LOCATION_TYPES['attraction'].icon"));
  assert.equal(app.pinOf('Naschmarkt').label.text, app.run("LOCATION_TYPES['restaurant'].icon"));
  app.close();
});

test('93.1 planMap.popup.contents: tapping a pin shows its description and assigned days', async () => {
  const app = await plannerMap(bankTrip);
  app.pinOf('Schönbrunn').tap();
  await app.settle();
  assert.ok(shown(menu(app)));
  assert.match(menu(app).textContent, /Palace and gardens/);
  assert.match(menu(app).textContent, /Mar 12/);
  app.close();
});

test('93.2 planMap.popup.actions: the pin menu offers Assign, Edit, Mark, Delete and Google Maps; no Waze on a computer', async () => {
  const app = await plannerMap(bankTrip);
  app.pinOf('Schönbrunn').tap();
  await app.settle();
  const t = menu(app).textContent;
  ['Assign', 'Edit', 'Mark', 'Del', 'Google Maps'].forEach(a => assert.match(t, new RegExp(a)));
  assert.doesNotMatch(t, /Waze/);
  app.close();
});

test('93.2 planMap.popup.actions: on a phone the pin menu also offers Waze', async () => {
  const app = await plannerMap(bankTrip, { phone: true });
  app.pinOf('Schönbrunn').tap();
  await app.settle();
  assert.match(menu(app).innerHTML, /waze:\/\/\?ll=48\.1845,16\.3122/);
  app.close();
});

test('93.3 planMap.popup.assignWorks: "Assign" from the pin menu assigns the place to the chosen day', async () => {
  const app = await plannerMap(bankTrip);
  app.pinOf('Naschmarkt').tap();
  await app.settle();
  [...menu(app).querySelectorAll('button')].find(b => /Assign/.test(b.textContent)).click();
  await app.settle();
  const cell = [...app.document.querySelectorAll('#modalBg [onclick^="toggleDayCell"]')].find(d => /'2025-03-11'/.test(d.getAttribute('onclick')));
  assert.ok(cell, 'the day picker shows 11 March');
  cell.click();
  await app.settle(60);
  assert.deepEqual(app.server.getPlan(app.tripId).assignments['2025-03-11'], [app.placeId('Naschmarkt')]);
  app.close();
});

test('94.1 planMap.focus.highlightsAndCentres: locating a place highlights its pin and centres it', async () => {
  const app = await plannerMap(bankTrip);
  app.run(`locatePlaceOnMap(${JSON.stringify(app.placeId('Naschmarkt'))})`);
  await app.settle();
  assert.equal(app.pinOf('Naschmarkt').icon.fillColor, '#FF1744');
  assert.deepEqual([app.map.center.lat(), app.map.center.lng()], [48.1985, 16.3631]);
  app.close();
});

test('94.1 planMap.focus.fromCalendar: locating a place from the calendar switches to the map, highlights and centres it', async () => {
  const app = await plannerMap(bankTrip);
  app.run("switchPlannerTab('cal')");
  await app.settle(60);
  app.run(`locatePlaceOnMap(${JSON.stringify(app.placeId('Naschmarkt'))})`);
  await app.settle(400);
  assert.equal(app.pinOf('Naschmarkt').icon.fillColor, '#FF1744');
  assert.deepEqual([app.map.center.lat(), app.map.center.lng()], [48.1985, 16.3631]);
  app.close();
});

test('95.1 planMap.emptyCentresCountries: with no located places, the map opens on all the trip countries', async () => {
  const app = await plannerMap(null, { trip: { country: 'Austria, Czechia' } });
  const fit = app.map.fits[app.map.fits.length - 1];
  assert.deepEqual(fit.points, [{ lat: 47.5, lng: 14.5 }, { lat: 49.8, lng: 15.5 }]);
  app.close();
});

test('96.1 planMap.newPlaceFocused: after adding a place on the map tab, the map moves to it', async () => {
  const app = await plannerMap(bankTrip);
  app.run("showPlannerForm({ lat: 48.2767, lng: 16.3350 }, 'Kahlenberg', 'place', '')");
  app.run('savePlanPlaceUI()');
  await app.settle(500);
  assert.deepEqual([app.map.center.lat(), app.map.center.lng()], [48.2767, 16.335]);
  app.close();
});

test('98.1 planMap.menu.staysOpenAfterLift: the pin menu stays open when the finger lifts (the map sees a tap right after)', async () => {
  const app = await plannerMap(bankTrip);
  app.pinOf('Schönbrunn').tap();
  app.map.tap(48.1845, 16.3122);
  await app.settle();
  assert.ok(shown(menu(app)));
  app.close();
});

test('98.2 planMap.menu.closesOnDismiss: the pin menu closes when the user taps the map later', async () => {
  const app = await plannerMap(bankTrip);
  app.pinOf('Schönbrunn').tap();
  await new Promise(r => setTimeout(r, 350));
  app.map.tap(48.3, 16.5);
  assert.ok(!shown(menu(app)));
  app.close();
});

test('map.noErrors: opening and redrawing the Planner map raises no errors', async () => {
  const app = await plannerMap(bankTrip);
  app.run('initPlannerMap()');
  await app.settle(60);
  assert.deepEqual(app.errors, []);
  app.close();
});

// ---- G10 The same on every map ----

test('G10.4 map.frame.sameEverywhere: the Tracker map fits its pins like the Planner map: same margin, no closer than street level', async () => {
  const t = await trackerMap(mapTrip);
  const tFit = t.map.fits[t.map.fits.length - 1];
  t.close();
  const p = await plannerMap(bankTrip);
  const pFit = p.map.fits[p.map.fits.length - 1];
  p.close();
  assert.deepEqual(pFit.padding, PADDING);
  assert.deepEqual(tFit.padding, PADDING, 'Tracker margin');
});

test('G10.4 map.frame.streetLevel: a single located check-in is shown no closer than street level (zoom 14)', async () => {
  const app = await trackerMap((s, id) => s.saveCheckin(ci(id, 'Belvedere', 'museum', '2025-03-10T10:00')));
  assert.equal(app.map.zoom, 14);
  app.close();
});

test('G10.4/72 map.frame.emptyAllCountries: with no located check-ins, the Tracker map opens on all the trip countries', async () => {
  const app = await trackerMap(null, { trip: { country: 'Austria, Czechia' } });
  const fit = app.map.fits[app.map.fits.length - 1];
  assert.ok(fit, 'the map was fitted to the countries');
  assert.deepEqual(fit.points, [{ lat: 47.5, lng: 14.5 }, { lat: 49.8, lng: 15.5 }]);
  app.close();
});

test('G10.5 map.pins.typeIconEverywhere: Tracker pins show their type icon and colour, plus the visit number', async () => {
  const app = await trackerMap(mapTrip);
  const pin = app.maps.pinsOn(app.map).find(p => p.title === 'Hotel Sacher');
  const hotel = app.json("LOCATION_TYPES['hotel']");
  assert.ok(String(pin.label.text).includes(hotel.icon), 'icon in the pin: ' + pin.label.text);
  assert.ok(String(pin.label.text).includes('2'), 'number in the pin: ' + pin.label.text);
  assert.equal(pin.icon.strokeColor, hotel.color);
  app.close();
});

test('G10.6 map.details.sameEverywhere: on a phone the Tracker pin details also offer Waze, as the Planner\'s do', async () => {
  const app = await trackerMap(mapTrip, { phone: true });
  app.maps.pinsOn(app.map).find(p => p.title === 'Prater').tap();
  await app.settle(60);
  const info = app.maps.infoWindows.find(w => w.isOpen);
  assert.match(info.content, /waze:\/\/\?ll=48\.2166,16\.3959/);
  app.close();
});

test('G10.6 map.details.sameEverywhere: on a computer the Tracker pin details offer no Waze', async () => {
  const app = await trackerMap(mapTrip);
  app.maps.pinsOn(app.map).find(p => p.title === 'Prater').tap();
  await app.settle(60);
  assert.doesNotMatch(app.maps.infoWindows.find(w => w.isOpen).content, /waze:/);
  app.close();
});

test('G10.7 map.myLocation.sameEverywhere: the place picker uses the same "my location" control as the other maps', async () => {
  const app = await picker();
  const inPicker = app.document.querySelector('#mapPickerOverlay .map-location-btn');
  assert.ok(inPicker, 'the picker has the same floating "my location" button');
  app.close();
});

test('G10.7 map.myLocation.sameZoom: "my location" in the picker zooms to the same level as the other maps, and still moves the pin', async () => {
  const app = await picker({ geo: VIENNA });
  app.document.querySelector('#mapPickerOverlay .map-location-btn').click();
  await app.settle();
  assert.equal(app.pmap.getZoom(), 16);
  assert.deepEqual(app.json('_mpCoords'), VIENNA);
});
