// Server tests (U) for D1: check-in times are kept as the local time they were made.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer, standardTrip } = require('../harness/server');

function legacy(s, tripId, id, timestamp) {
  const map = JSON.parse(s.store.getProperty('checkins_' + tripId) || '{}');
  map[id] = { id, tripId, name: id, type: 'place', timestamp };
  s.store.setProperty('checkins_' + tripId, JSON.stringify(map));
}

test('D1.3 dates.migrateLegacy: an old check-in saved in world time becomes the trip country\'s local time', () => {
  const s = createServer();
  const id = standardTrip(s);
  legacy(s, id, 'dinner', '2025-03-10T22:30:00.000Z'); // 23:30 in Vienna
  s.getTrips();
  assert.equal(s.loadCheckins(id)[0].timestamp, '2025-03-10T23:30');
});

test('D1.3 dates.migrateLegacy: with an unknown country, the app\'s own time zone is used', () => {
  const s = createServer();
  const id = standardTrip(s, { country: 'Atlantis' });
  legacy(s, id, 'x', '2025-03-10T22:30:00.000Z'); // 00:30 next day in Jerusalem
  s.getTrips();
  assert.equal(s.loadCheckins(id)[0].timestamp, '2025-03-11T00:30');
});

test('D1.3 dates.migrateLegacy: the first of several countries decides the time zone', () => {
  const s = createServer();
  const id = standardTrip(s, { country: 'Japan, Austria' });
  legacy(s, id, 'x', '2025-03-10T22:30:00.000Z'); // 07:30 next day in Tokyo
  s.getTrips();
  assert.equal(s.loadCheckins(id)[0].timestamp, '2025-03-11T07:30');
});

test('D1.1 dates.storedAsLocal: a check-in already in local time is never changed', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.saveCheckin({ tripId: id, name: 'Late dinner', type: 'restaurant', timestamp: '2025-03-10T23:30' });
  s.getTrips(); s.getTrips();
  assert.equal(s.loadCheckins(id)[0].timestamp, '2025-03-10T23:30');
});

test('D1.1 dates.storedAsLocal: a check-in saved without a time gets the app\'s local time, with no time zone', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.saveCheckin({ tripId: id, name: 'Now', type: 'place' });
  assert.match(s.loadCheckins(id)[0].timestamp, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
});

test('D1.3 dates.migrateLegacy: check-ins keep their time order after the change', () => {
  const s = createServer();
  const id = standardTrip(s);
  legacy(s, id, 'b', '2025-03-10T12:00:00.000Z');
  legacy(s, id, 'a', '2025-03-10T08:00:00.000Z');
  s.getTrips();
  assert.deepEqual(s.loadCheckins(id).map(c => [c.name, c.timestamp]), [['a', '2025-03-10T09:00'], ['b', '2025-03-10T13:00']]);
});

test('75.1 sheetExport.carriedHotel: a day\'s hotel passed with the day (carried over, D6.2) is written in the footer', () => {
  const s = createServer();
  const day = dd => ({ dd, mm: '03', inRange: true, desc: '', cis: [] });
  const week = ['09', '10', '11', '12', '13', '14', '15'].map(day);
  week[2].hotel = { name: 'Hotel B', googlePlaceId: 'ChIJB', icon: '🏨' };
  s.exportCalendarToSheet({ tripTitle: 'Austria 2025', weeks: [week] });
  const foot = s.sheet.ranges.find(r => r.r === 4 && r.calls.setRichTextValues).calls.setRichTextValues[0][0][0][2];
  assert.match(foot.text, /Hotel B/);
  assert.match(foot.links[0].url, /query_place_id=ChIJB/);
});
