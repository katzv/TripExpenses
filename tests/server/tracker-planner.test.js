// Server tests (U) for D1, Tracker 51–76, Planner 77–90, types 100, and not-yet-built 102–109.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer, standardTrip } = require('../harness/server');

function checkin(tripId, extra = {}) {
  return Object.assign({ tripId, name: 'Belvedere', type: 'museum', timestamp: '2025-03-10T10:00', lat: 48.191, lng: 16.381, gpsSource: 'gps' }, extra);
}

// ---- Check-ins (D1, 51, 60, 62, 67, 100) ----

test('D1.1 dates.storedAsLocal: a check-in at 23:30 local on 2025-03-10 is stored as 2025-03-10 23:30', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.saveCheckin(checkin(id, { timestamp: '2025-03-10T23:30' }));
  assert.equal(s.loadCheckins(id)[0].timestamp, '2025-03-10T23:30');
});

test('51.1 checkin.add.storesFields: name, time, type and location are stored', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.saveCheckin(checkin(id, { googlePlaceId: 'ChIJ1', googlePlaceName: 'Belvedere Palace' }));
  const c = s.loadCheckins(id)[0];
  assert.deepEqual([c.name, c.type, c.timestamp, c.lat, c.lng, c.googlePlaceId], ['Belvedere', 'museum', '2025-03-10T10:00', 48.191, 16.381, 'ChIJ1']);
});

test('51.1 checkin.add.noLocation: a check-in without a location is stored with no coordinates', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.saveCheckin(checkin(id, { lat: '', lng: undefined }));
  const c = s.loadCheckins(id)[0];
  assert.deepEqual([c.lat, c.lng], [null, null]);
});

test('63.1 checkins.timeOrder: check-ins load in time order, whatever order they were entered in', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.saveCheckin(checkin(id, { name: 'C', timestamp: '2025-03-11T09:00' }));
  s.saveCheckin(checkin(id, { name: 'A', timestamp: '2025-03-10T08:00' }));
  s.saveCheckin(checkin(id, { name: 'B', timestamp: '2025-03-10T18:00' }));
  assert.deepEqual(s.loadCheckins(id).map(c => c.name), ['A', 'B', 'C']);
});

test('60.1 checkin.update: editing changes the check-in and keeps its creation time and place link', () => {
  const s = createServer();
  const id = standardTrip(s);
  const cid = s.saveCheckin(checkin(id, { googlePlaceId: 'ChIJ1', googlePlaceName: 'Belvedere Palace' })).id;
  const before = s.loadCheckins(id)[0];
  s.updateCheckin(checkin(id, { id: cid, name: 'Upper Belvedere', googlePlaceId: 'ChIJ1' }));
  const c = s.loadCheckins(id)[0];
  assert.deepEqual([c.name, c.createdAt, c.googlePlaceName], ['Upper Belvedere', before.createdAt, 'Belvedere Palace']);
});

test('60.1 checkin.delete: a deleted check-in is gone', () => {
  const s = createServer();
  const id = standardTrip(s);
  const cid = s.saveCheckin(checkin(id)).id;
  s.saveCheckin(checkin(id, { name: 'Keep' }));
  s.deleteCheckin(cid, id);
  assert.deepEqual(s.loadCheckins(id).map(c => c.name), ['Keep']);
});

test('62.1 repair.replacesCloseMatch: a verified new place link replaces the broken one', () => {
  const s = createServer();
  const id = standardTrip(s);
  const cid = s.saveCheckin(checkin(id, { googlePlaceId: 'OLD', googlePlaceName: 'Belvedere' })).id;
  const r = s.saveRepairedGooglePlaceIds([{ tripId: id, checkinId: cid, placeId: 'NEW', placeName: 'Belvedere', previousPlaceId: 'OLD', previousPlaceName: 'Belvedere' }]);
  assert.equal(r.updated, 1);
  assert.equal(s.loadCheckins(id)[0].googlePlaceId, 'NEW');
});

test('62.2 repair.keepsUnmatched: a check-in changed since the lookup is left as it is', () => {
  const s = createServer();
  const id = standardTrip(s);
  const cid = s.saveCheckin(checkin(id, { googlePlaceId: 'EDITED', googlePlaceName: 'Belvedere' })).id;
  const r = s.saveRepairedGooglePlaceIds([{ tripId: id, checkinId: cid, placeId: 'NEW', previousPlaceId: 'OLD', previousPlaceName: 'Belvedere' }]);
  assert.deepEqual([r.updated, r.skipped], [0, 1]);
  assert.equal(s.loadCheckins(id)[0].googlePlaceId, 'EDITED');
});

test('67.1 calDesc.saveAndClear: a day description is saved, trimmed, and cleared when emptied', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.saveCalDesc(id, '2025-03-10', '  Vienna  ');
  assert.equal(s.getCalDescs(id)['2025-03-10'], 'Vienna');
  s.saveCalDesc(id, '2025-03-10', '   ');
  assert.deepEqual(s.getCalDescs(id), {});
});

test('100.1 types.migrateLegacy: "petrol", "groceries", "hike" load as the current types, in check-ins and the Bank', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.store.setProperty('checkins_' + id, JSON.stringify({
    a: { id: 'a', tripId: id, name: 'OMV', type: 'petrol', timestamp: '2025-03-10T08:00' },
    b: { id: 'b', tripId: id, name: 'Billa', type: 'groceries', timestamp: '2025-03-10T09:00' },
    c: { id: 'c', tripId: id, name: 'Trail', type: 'hike', timestamp: '2025-03-10T10:00' },
  }));
  s.store.setProperty('plan_' + id, JSON.stringify({ bank: [{ id: 'p', name: 'Spar', type: 'groceries' }], assignments: {} }));
  s.getTrips();
  assert.deepEqual(s.loadCheckins(id).map(c => c.type), ['gas-station', 'supermarket', 'nature-hike']);
  assert.equal(s.getPlan(id).bank[0].type, 'supermarket');
});

test('100.1 types.migrateLegacy: a new check-in saved with an old type name is stored with the current name', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.saveCheckin(checkin(id, { type: 'petrol' }));
  assert.equal(s.loadCheckins(id)[0].type, 'gas-station');
});

// ---- Calendar export to Sheets (75, 76) ----

function exportWeek() {
  const day = (dd, extra) => Object.assign({ dd, mm: '03', inRange: true, desc: '', cis: [] }, extra);
  return {
    tripTitle: 'Austria 2025',
    weeks: [[
      day('09', { desc: 'Vienna', cis: [{ name: 'Belvedere', type: 'museum', googlePlaceId: 'ChIJ1', color: '#8E24AA' }, { name: 'Hotel Sacher', type: 'hotel' }] }),
      day('10'), day('11'), day('12'), day('13'), day('14'),
      day('15', { inRange: false }),
    ]],
  };
}

function rangeCall(s, row, name) {
  const r = s.sheet.ranges.find(x => x.r === row && x.nc === 7 && x.calls[name]);
  return r && r.calls[name][0][0][0];
}

test('75.1 sheetExport.contents: descriptions, check-ins, hotels and exact Google Maps links are written', () => {
  const s = createServer();
  const r = s.exportCalendarToSheet(exportWeek());
  assert.equal(r.success, true);
  assert.equal(s.sheet.created, 'Austria 2025 - Trip Schedule');
  assert.match(rangeCall(s, 2, 'setValues')[0], /09\/03.*Vienna/);
  const body = rangeCall(s, 3, 'setRichTextValues')[0];
  assert.match(body.text, /Belvedere/);
  assert.match(body.links[0].url, /query_place_id=ChIJ1/);
  const foot = rangeCall(s, 4, 'setRichTextValues')[0];
  assert.match(foot.text, /Hotel Sacher/);
  assert.match(foot.links[0].url, /query=Hotel%20Sacher/);
});

test('75.2 sheetExport.outsideGrey: days outside the range are greyed out', () => {
  const s = createServer();
  s.exportCalendarToSheet(exportWeek());
  const bgs = rangeCall(s, 2, 'setBackgrounds');
  assert.equal(bgs[6], '#ECEEF3');
  assert.notEqual(bgs[0], bgs[6]);
});

test('76.1 sheetExport.datesAreDates: day headers show as dd/mm text, never as a serial number like 45726', () => {
  const s = createServer();
  s.exportCalendarToSheet(exportWeek());
  const hdr = rangeCall(s, 2, 'setValues');
  hdr.forEach(v => assert.match(v, /^'\d\d\/\d\d/));
  assert.equal(rangeCall(s, 2, 'setNumberFormat'), '@', 'header cells are set to plain text');
});

test('75 sheetExport.empty: exporting with no days returns an error instead of an empty sheet', () => {
  const s = createServer();
  assert.deepEqual(s.exportCalendarToSheet({ tripTitle: 'X', weeks: [] }), { success: false, error: 'No data' });
  assert.equal(s.sheet.created, undefined);
});

// ---- Planner (77–90) ----

test('77.1 plan.place.save: a place is saved with name, type, location and description', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.savePlanPlace({ tripId: id, name: 'Belvedere', type: 'museum', lat: 48.191, lng: 16.381, description: 'Klimt' });
  const p = s.getPlan(id).bank[0];
  assert.deepEqual([p.name, p.type, p.lat, p.lng, p.description], ['Belvedere', 'museum', 48.191, 16.381, 'Klimt']);
});

test('82.1 plan.place.update: editing a place changes it, and it stays on its assigned days', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.savePlanPlace({ tripId: id, name: 'Belvedere', type: 'museum' });
  const pid = s.getPlan(id).bank[0].id;
  s.setPlanDayAssignment(id, '2025-03-10', [pid]);
  s.savePlanPlace({ id: pid, tripId: id, name: 'Upper Belvedere', type: 'museum' });
  const plan = s.getPlan(id);
  assert.equal(plan.bank.length, 1);
  assert.equal(plan.bank[0].name, 'Upper Belvedere');
  assert.deepEqual(plan.assignments['2025-03-10'], [pid]);
});

test('82.2 plan.place.removeCascades: removing a place takes it off every day', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.savePlanPlace({ tripId: id, name: 'A', type: 'museum' });
  s.savePlanPlace({ tripId: id, name: 'B', type: 'museum' });
  const [a, b] = s.getPlan(id).bank.map(p => p.id);
  s.setPlanDayAssignment(id, '2025-03-10', [a, b]);
  s.setPlanDayAssignment(id, '2025-03-12', [a]);
  s.deletePlanPlace(a, id);
  const plan = s.getPlan(id);
  assert.deepEqual(plan.bank.map(p => p.name), ['B']);
  assert.deepEqual(plan.assignments, { '2025-03-10': [b] });
});

test('83.1 plan.mark.saved: marking and unmarking a priority place is stored', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.savePlanPlace({ tripId: id, name: 'A', type: 'museum' });
  const a = s.getPlan(id).bank[0].id;
  s.savePlanPlaceMark(a, id, true);
  assert.equal(s.getPlan(id).bank[0].marked, true);
  s.savePlanPlaceMark(a, id, false);
  assert.equal(s.getPlan(id).bank[0].marked, undefined);
});

test('85.1 plan.assign.multiDay: a place assigned to 03-10 and 03-12 is on both days', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.savePlanPlace({ tripId: id, name: 'A', type: 'museum' });
  const a = s.getPlan(id).bank[0].id;
  s.addPlacesToDay(id, '2025-03-10', [a]);
  s.addPlacesToDay(id, '2025-03-12', [a]);
  assert.deepEqual(Object.keys(s.getPlan(id).assignments).sort(), ['2025-03-10', '2025-03-12']);
});

test('86.1/86.2 plan.addMany: adding B and C keeps A, and adding A again does not duplicate it', () => {
  const s = createServer();
  const id = standardTrip(s);
  ['A', 'B', 'C'].forEach(n => s.savePlanPlace({ tripId: id, name: n, type: 'museum' }));
  const [a, b, c] = s.getPlan(id).bank.map(p => p.id);
  s.addPlacesToDay(id, '2025-03-10', [a]);
  s.addPlacesToDay(id, '2025-03-10', [b, c, a]);
  assert.deepEqual(s.getPlan(id).assignments['2025-03-10'], [a, b, c]);
});

test('88.1 plan.removeFromDay: a place removed from one day stays in the Bank and on other days', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.savePlanPlace({ tripId: id, name: 'A', type: 'museum' });
  const a = s.getPlan(id).bank[0].id;
  s.addPlacesToDay(id, '2025-03-10', [a]);
  s.addPlacesToDay(id, '2025-03-12', [a]);
  s.removePlaceFromDay(id, '2025-03-10', a);
  const plan = s.getPlan(id);
  assert.equal(plan.bank.length, 1);
  assert.deepEqual(plan.assignments, { '2025-03-12': [a] });
});

test('89.1/89.2 plan.day.items: notes, drives and activities are saved, edited and cleared', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.savePlanDayNote(id, '2025-03-10', ' Early start ');
  s.savePlanDayDrives(id, '2025-03-10', [{ from: 'Vienna', to: 'Graz' }]);
  s.savePlanDayActivities(id, '2025-03-10', [{ text: 'Opera' }]);
  let plan = s.getPlan(id);
  assert.equal(plan.notes['2025-03-10'], 'Early start');
  assert.equal(plan.drives['2025-03-10'][0].to, 'Graz');
  assert.equal(plan.activities['2025-03-10'][0].text, 'Opera');
  s.savePlanDayActivities(id, '2025-03-10', [{ text: 'Concert' }]);
  s.savePlanDayNote(id, '2025-03-10', '');
  s.savePlanDayDrives(id, '2025-03-10', []);
  plan = s.getPlan(id);
  assert.equal(plan.activities['2025-03-10'][0].text, 'Concert');
  assert.equal(plan.notes['2025-03-10'], undefined);
  assert.equal(plan.drives['2025-03-10'], undefined);
});

test('90.1 plan.day.orderSaved: a day\'s item order is stored and the same after reloading', () => {
  const s = createServer();
  const id = standardTrip(s);
  const order = [{ type: 'activity', id: '1' }, { type: 'place', id: 'a' }];
  s.savePlanDayOrder(id, '2025-03-10', order);
  assert.deepEqual(s.getPlan(id).orders['2025-03-10'], order);
});

test('81.1 plan.import.json: places from a JSON list are added; rows without a name are skipped', () => {
  const s = createServer();
  const id = standardTrip(s);
  const r = s.bulkImportPlanPlaces(id, JSON.stringify([
    { name: ' Belvedere ', type: 'museum', lat: '48.191', lng: '16.381' },
    { name: 'Prater', type: 'hike' },
    { type: 'museum' },
  ]));
  assert.equal(r.added, 2);
  const bank = s.getPlan(id).bank;
  assert.deepEqual(bank.map(p => [p.name, p.type, p.lat]), [['Belvedere', 'museum', 48.191], ['Prater', 'nature-hike', null]]);
});

test('81.1 plan.import.invalid: text that is not a JSON list is refused', () => {
  const s = createServer();
  const id = standardTrip(s);
  assert.equal(s.bulkImportPlanPlaces(id, 'not json').success, false);
  assert.equal(s.bulkImportPlanPlaces(id, '{"name":"x"}').success, false);
  assert.equal(s.getPlan(id).bank.length, 0);
});

// ---- Not built yet: no server operation exists to test (status: new) ----

test.todo('102.1 summary.spending.matchesReport: no trip summary exists yet');
test.todo('103.1 summary.hotels.perNight: no trip summary exists yet');
test.todo('103.2 summary.hotels.mergeByName: no trip summary exists yet');
test.todo('105.1–105.5 drive.*: no driving-distance estimate exists yet');
test.todo('107.1 summary.export.partsSelected / summary.export.sheet: no summary export exists yet');
test.todo('108.1 backup.complete / 108.2 backup.roundTrip: no backup exists yet');
test.todo('109.1–109.3 restore.*: no restore exists yet');
