// Server tests (U) for Global G6, D5, Trips 5–14, Storage 3. IDs match docs/AcceptanceCriteria.md.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer, makeStore, standardTrip, expense } = require('../harness/server');

const NEW = { todo: 'not built yet (status: new)' };

test('G6.1 shared.twoClients.seeSameData: a trip made by one user loads for another', () => {
  const store = makeStore();
  const a = createServer({ store });
  standardTrip(a);
  const b = createServer({ store });
  assert.deepEqual(b.getTrips().map(t => t.title), ['Austria 2025']);
});

test('5.1 trip.create.storesFields: title, country, currency and dates are stored', () => {
  const s = createServer();
  const id = standardTrip(s);
  const t = s.getTrips().find(x => x.id === id);
  assert.equal(t.title, 'Austria 2025');
  assert.equal(t.country, 'Austria');
  assert.equal(t.currency, 'EUR');
  assert.equal(t.startDate, '2025-03-09');
  assert.equal(t.endDate, '2025-03-15');
});

test('5.2 trip.create.multiCountry: several countries are kept', () => {
  const s = createServer();
  const id = standardTrip(s, { country: 'Austria, Czechia' });
  assert.equal(s.getTrips().find(x => x.id === id).country, 'Austria, Czechia');
});

test('5.1/D3.4 trip.create.feeStored: a new trip stores the conversion fee, default 1%', NEW, () => {
  const s = createServer();
  const id = s.createTrip({ title: 'T', country: 'Austria', currency: 'EUR' }).id;
  assert.equal(s.getTrips().find(x => x.id === id).fee, 1);
});

test('5.4 trip.create.feeStored: a fee of 2.5 is stored as 2.5', NEW, () => {
  const s = createServer();
  const id = standardTrip(s, { fee: 2.5 });
  assert.equal(s.getTrips().find(x => x.id === id).fee, 2.5);
});

test('9.1/9.2 trip.order.saved: moving C above A gives C, A, B on every device', () => {
  const store = makeStore();
  const s = createServer({ store });
  const a = s.createTrip({ title: 'A' }).id, b = s.createTrip({ title: 'B' }).id, c = s.createTrip({ title: 'C' }).id;
  s.updateTripOrder([c, a, b]);
  assert.deepEqual(createServer({ store }).getTrips().map(t => t.title), ['C', 'A', 'B']);
});

test('9.1 trip.order.saved: trips missing from the new order are kept at the end', () => {
  const s = createServer();
  const a = s.createTrip({ title: 'A' }).id; s.createTrip({ title: 'B' }); const c = s.createTrip({ title: 'C' }).id;
  s.updateTripOrder([c, a]);
  assert.deepEqual(s.getTrips().map(t => t.title), ['C', 'A', 'B']);
});

test('12 trip.update.fields: title, countries, dates and default area change', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.updateTrip({ id, title: 'Austria & Czechia', country: 'Austria, Czechia', startDate: '2025-03-09', endDate: '2025-03-13', defaultView: 'planner' });
  const t = s.getTrips().find(x => x.id === id);
  assert.equal(t.title, 'Austria & Czechia');
  assert.equal(t.country, 'Austria, Czechia');
  assert.equal(t.endDate, '2025-03-13');
  assert.equal(t.defaultView, 'planner');
});

test('12 trip.update.fields: editing a trip keeps its currency', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.updateTrip({ id, title: 'Austria 2025', country: 'Austria', startDate: '2025-03-09', endDate: '2025-03-15' });
  assert.equal(s.getTrips().find(x => x.id === id).currency, 'EUR');
});

test('12.2 trip.update.feeRecalc: fee 1% → 2% makes 100 EUR on 2025-03-10 = 402.90 ILS', NEW, () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id));
  s.updateTrip({ id, title: 'Austria 2025', country: 'Austria', startDate: '2025-03-09', endDate: '2025-03-15', fee: 2 });
  assert.equal(s.getExpenses(id)[0].amountILS, 402.9);
});

test('12.3 trip.update.shrinkKeepsPlan: shortening the trip keeps plans for the removed days', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.savePlanDayNote(id, '2025-03-14', 'Salzburg');
  s.updateTrip({ id, title: 'Austria 2025', country: 'Austria', startDate: '2025-03-09', endDate: '2025-03-13' });
  assert.equal(s.getPlan(id).notes['2025-03-14'], 'Salzburg');
});

test('14.2 trip.delete.cascade: expenses, check-ins, day notes and plan are removed', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id));
  s.saveCheckin({ tripId: id, name: 'Belvedere', type: 'museum', timestamp: '2025-03-10T10:00' });
  s.saveCalDesc(id, '2025-03-10', 'Vienna');
  s.savePlanDayNote(id, '2025-03-10', 'Vienna');
  s.deleteTrip(id);
  const left = s.store.getKeys().filter(k => k.includes(id));
  assert.deepEqual(left, []);
  assert.deepEqual(s.getTrips(), []);
});

test('14.3 trip.delete.othersIntact: other trips keep all their data', () => {
  const s = createServer();
  const a = standardTrip(s), b = standardTrip(s, { title: 'Italy 2024' });
  s.addExpense(expense(b));
  s.saveCheckin({ tripId: b, name: 'Colosseum', type: 'attraction', timestamp: '2024-05-01T10:00' });
  s.deleteTrip(a);
  assert.equal(s.getExpenses(b).length, 1);
  assert.equal(s.loadCheckins(b).length, 1);
  assert.deepEqual(s.getTrips().map(t => t.title), ['Italy 2024']);
});

test('3.1 storage.full.friendlyError: a save past the storage limit says "Trip storage is full"', () => {
  const s = createServer({ limits: { total: 20 * 1024 } });
  const id = standardTrip(s);
  const big = 'x'.repeat(6000);
  assert.throws(() => { for (let i = 0; i < 10; i++) s.addExpense(expense(id, { info3: big })); }, /Trip storage is full/);
});

test('3.2 storage.full.noPartialWrite: after a failed save, earlier data is unchanged', () => {
  const s = createServer({ limits: { total: 20 * 1024 } });
  const id = standardTrip(s);
  const big = 'x'.repeat(6000);
  let saved = 0;
  try { for (let i = 0; i < 10; i++) { s.addExpense(expense(id, { info3: big, expense: 'E' + i })); saved++; } } catch (e) { /* expected */ }
  const list = s.getExpenses(id);
  assert.equal(list.length, saved);
  assert.deepEqual(list.map(e => e.expense), Array.from({ length: saved }, (_, i) => 'E' + i));
  const orphans = s.store.getKeys().filter(k => k.startsWith('__json_chunk__'));
  const manifest = JSON.parse(s.store.getProperty('__json_manifest__exp_' + id) || '{"count":0}');
  assert.equal(orphans.length, manifest.count, 'no orphaned chunks left behind');
});

test('3 storage.largeRecord.roundTrip: a trip bigger than one storage value (Hebrew, emoji) reads back intact', () => {
  const s = createServer();
  const id = standardTrip(s);
  for (let i = 0; i < 60; i++) s.addExpense(expense(id, { expense: 'ארוחת ערב 🍝 ' + i, info3: 'Pravčická brána' }));
  const list = s.getExpenses(id);
  assert.equal(list.length, 60);
  assert.equal(list[59].expense, 'ארוחת ערב 🍝 59');
  s.store.getKeys().forEach(k => assert.ok(Buffer.byteLength(s.store.getProperty(k)) <= 9 * 1024, k));
});

test('3 storage.shrink.cleansUp: when a large record becomes small again, no leftover pieces stay', () => {
  const s = createServer();
  const id = standardTrip(s);
  const ids = [];
  for (let i = 0; i < 60; i++) ids.push(s.addExpense(expense(id)).id);
  ids.slice(1).forEach(e => s.deleteExpense(e, id));
  assert.equal(s.getExpenses(id).length, 1);
  assert.deepEqual(s.store.getKeys().filter(k => k.startsWith('__json_')), []);
});

test('D5.1 days.inclusive: the standard trip has 7 days', () => {
  const s = createServer();
  const id = standardTrip(s);
  assert.equal(s.getReport(id).days, 7);
});

test('D5.4 nights.zeroSafe: a one-day trip has 1 day', () => {
  const s = createServer();
  const id = standardTrip(s, { startDate: '2025-03-10', endDate: '2025-03-10' });
  assert.equal(s.getReport(id).days, 1);
});

test('D5.1 nights.daysMinusOne: the report gives 6 nights for the standard trip', NEW, () => {
  const s = createServer();
  const id = standardTrip(s);
  assert.equal(s.getReport(id).nights, 6);
});

test('D5.3 totals.includePreTrip: a flight booked on 2025-01-15 counts in the trip total', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { date: '2025-01-15', type: 'Flight', amountILS: 1000 }));
  s.addExpense(expense(id, { amountILS: 398.95 }));
  assert.equal(s.getReport(id).totalILS, 1398.95);
});
