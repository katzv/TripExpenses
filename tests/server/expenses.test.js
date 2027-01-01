// Server tests (U) for D2–D4, D7, Expenses 22–44, Report 44–49, Import 15–20.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer, makeStore, standardTrip, expense } = require('../harness/server');

const NEW = { todo: 'not built yet (status: new)' };

// ---- Rates (D2, 28, 29) ----

test('D2.1 rate.exactDate: Mon 2025-03-10 gives 3.95', () => {
  const r = createServer().getExchangeRate('EUR', 'ILS', '2025-03-10');
  assert.deepEqual([r.rate, r.date], [3.95, '2025-03-10']);
});

test('D2.2 rate.weekendUsesPrior: Sat 2025-03-08 gives Friday\'s 3.90', () => {
  const r = createServer().getExchangeRate('EUR', 'ILS', '2025-03-08');
  assert.deepEqual([r.rate, r.date], [3.9, '2025-03-07']);
});

test('D2.3 rate.futureUsesLatest: a future date gives the latest published rate', () => {
  const r = createServer().getExchangeRate('EUR', 'ILS', '2030-01-01');
  assert.equal(r.rate, 4.0);
});

test('29.1 expense.ils.noLookup: ILS to ILS is rate 1, with no call to the rate service', () => {
  const s = createServer();
  assert.equal(s.getExchangeRate('ILS', 'ILS', '2025-03-10').rate, 1);
  assert.equal(s.fetch.calls.length, 0);
});

test('28.1 rate.outage.usesCache: service down, same date fetched before → stored rate, source "cached"', () => {
  const s = createServer();
  s.getExchangeRate('EUR', 'ILS', '2025-03-10');
  s.fetch.outage = true;
  const r = s.getExchangeRate('EUR', 'ILS', '2025-03-10');
  assert.deepEqual([r.rate, r.source], [3.95, 'cached']);
});

test('28.1 rate.outage.usesLastPublished: service down, last stored rate is 4 days old → it is used, with its own date', () => {
  const s = createServer();
  s.getExchangeRate('EUR', 'ILS', '2025-03-10');
  s.fetch.outage = true;
  const r = s.getExchangeRate('EUR', 'ILS', '2025-03-14');
  assert.ok(r, 'expected the last published rate, got none');
  assert.deepEqual([r.rate, r.source, r.date], [3.95, 'cached', '2025-03-10']);
});

test('28.1 rate.outage.usesLastPublished: an expense with no date (today) also gets the stored rate', () => {
  const s = createServer();
  s.getExchangeRate('EUR', 'ILS', '2025-03-10');
  s.fetch.outage = true;
  assert.equal(s.getExchangeRate('EUR', 'ILS', '').rate, 3.95);
});

test('28.1 rate.outage.keepsNewest: looking up an old date later does not replace the newer stored rate', () => {
  const s = createServer();
  s.getExchangeRate('EUR', 'ILS', '2025-03-11');
  s.getExchangeRate('EUR', 'ILS', '2025-01-15');
  s.fetch.outage = true;
  const r = s.getExchangeRate('EUR', 'ILS', '2025-03-14');
  assert.deepEqual([r.rate, r.date], [4.0, '2025-03-11']);
});

test('28.1 rate.outage.noLaterRate: a rate published after the expense date is never used for it', () => {
  const s = createServer();
  s.getExchangeRate('EUR', 'ILS', '2025-03-11');
  s.fetch.outage = true;
  assert.equal(s.getExchangeRate('EUR', 'ILS', '2025-03-07'), null);
});

test('28.2 rate.outage.noCache: service down with nothing stored → no rate (saved as "unavailable")', () => {
  const s = createServer({ outage: true });
  assert.equal(s.getExchangeRate('EUR', 'ILS', '2025-03-10'), null);
});

// ---- Expenses (23, 26, 35, 37, 38, 42) ----

test('23.1 expense.add.storesFields: date, description, category, amount, currency are stored', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id));
  const e = s.getExpenses(id)[0];
  assert.deepEqual([e.date, e.expense, e.type, e.amount, e.currency, e.amountILS], ['2025-03-10', 'Lunch', 'Meals', 100, 'EUR', 398.95]);
});

test('26.1 expense.manualIls.kept: 410 ILS typed by hand for 100 EUR is saved as 410', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { amountILS: 410, rateSource: 'manual' }));
  assert.equal(s.getExpenses(id)[0].amountILS, 410);
});

test('35.1 lodging.storesStayAndBreakfast: stay dates and "breakfast included" are stored', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { type: 'Lodging', info2: '2025-03-09 to 2025-03-12', breakfastIncluded: true, freeCancelBefore: '2025-03-05' }));
  const e = s.getExpenses(id)[0];
  assert.deepEqual([e.info2, e.breakfastIncluded, e.freeCancelBefore], ['2025-03-09 to 2025-03-12', true, '2025-03-05']);
});

test('37.1 expense.extraFields: meal type and litres are stored', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { info2: 'Dinner' }));
  s.addExpense(expense(id, { type: 'Petrol', info2: '42' }));
  assert.deepEqual(s.getExpenses(id).map(e => e.info2), ['Dinner', '42']);
});

test('38.1 expense.note.saved: a note is stored', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { info3: 'Booking ABC123' }));
  assert.equal(s.getExpenses(id)[0].info3, 'Booking ABC123');
});

test('42.1 expense.update: editing changes the fields and keeps the creation time', () => {
  const s = createServer();
  const id = standardTrip(s);
  const eid = s.addExpense(expense(id)).id;
  const before = s.getExpenses(id)[0].createdAt;
  s.updateExpense(expense(id, { id: eid, expense: 'Dinner', amount: 50, amountILS: 199.48 }));
  const e = s.getExpenses(id)[0];
  assert.deepEqual([e.expense, e.amount, e.amountILS, e.createdAt], ['Dinner', 50, 199.48, before]);
});

test('42.2 expense.delete: a deleted expense is gone', () => {
  const s = createServer();
  const id = standardTrip(s);
  const eid = s.addExpense(expense(id)).id;
  s.addExpense(expense(id, { expense: 'Keep' }));
  s.deleteExpense(eid, id);
  assert.deepEqual(s.getExpenses(id).map(e => e.expense), ['Keep']);
});

test('42.2 expense.delete: delete works when the trip is not given', () => {
  const s = createServer();
  const id = standardTrip(s);
  const eid = s.addExpense(expense(id)).id;
  s.deleteExpense(eid);
  assert.equal(s.getExpenses(id).length, 0);
});

// ---- Simultaneous edits (D7) ----

test('D7.1 concurrency.lastSaveWins: two edits of one expense → the later one is kept', () => {
  const s = createServer();
  const id = standardTrip(s);
  const eid = s.addExpense(expense(id)).id;
  s.updateExpense(expense(id, { id: eid, expense: 'From A' }));
  s.updateExpense(expense(id, { id: eid, expense: 'From B' }));
  assert.equal(s.getExpenses(id)[0].expense, 'From B');
});

test('D7.1 concurrency.loserNotified: the earlier editor is told their change was replaced', NEW, () => {
  const s = createServer();
  const id = standardTrip(s);
  const eid = s.addExpense(expense(id)).id;
  const seen = s.getExpenses(id)[0];
  s.updateExpense(expense(id, { id: eid, expense: 'From B' }));
  const res = s.updateExpense(expense(id, { id: eid, expense: 'From A', basedOn: seen.updatedAt || seen.createdAt }));
  assert.ok(res.conflict, 'expected a conflict notice for the stale edit');
});

test('D7.2 concurrency.deleteBeatsEdit: an edit after a delete does not bring the expense back, and fails', () => {
  const s = createServer();
  const id = standardTrip(s);
  const eid = s.addExpense(expense(id)).id;
  s.deleteExpense(eid, id);
  const res = s.updateExpense(expense(id, { id: eid, expense: 'Edited' }));
  assert.equal(res.success, false);
  assert.equal(s.getExpenses(id).length, 0);
});

test('D7.2 concurrency.deleteBeatsEdit: the same holds for check-ins', () => {
  const s = createServer();
  const id = standardTrip(s);
  const cid = s.saveCheckin({ tripId: id, name: 'Belvedere', type: 'museum', timestamp: '2025-03-10T10:00' }).id;
  s.deleteCheckin(cid, id);
  const res = s.updateCheckin({ id: cid, tripId: id, name: 'Edited', type: 'museum', timestamp: '2025-03-10T10:00' });
  assert.equal(res.success, false);
  assert.equal(s.loadCheckins(id).length, 0);
});

test('D7.3 concurrency.parallelAddsKept: two adds at once are both kept', () => {
  const store = makeStore();
  const a = createServer({ store }), b = createServer({ store });
  const id = standardTrip(a);
  a.addExpense(expense(id, { expense: 'A' }));
  b.addExpense(expense(id, { expense: 'B' }));
  assert.deepEqual(a.getExpenses(id).map(e => e.expense), ['A', 'B']);
});

test('D7.3 concurrency.writesLocked: every change to stored data happens while the lock is held', () => {
  const s = createServer();
  const id = standardTrip(s);
  const eid = s.addExpense(expense(id)).id;
  s.updateExpense(expense(id, { id: eid }));
  s.deleteExpense(eid, id);
  s.saveCheckin({ tripId: id, name: 'X', type: 'place', timestamp: '2025-03-10T10:00' });
  s.saveCalDesc(id, '2025-03-10', 'Vienna');
  s.savePlanPlace({ tripId: id, name: 'Belvedere', type: 'museum' });
  s.addExpenseType('Spa');
  s.getReport(id);
  s.importFromJson({ title: 'Imported', country: 'Austria', currency: 'EUR', startDate: '2025-03-09', endDate: '2025-03-15', expenses: [{ date: '2025-03-10', amount: 10, currency: 'EUR', type: 'Meals' }] });
  s.rerateImportedExpenses(id);
  s.updateTripOrder([id]);
  s.deleteTrip(id);
  assert.deepEqual(s.lock.writesOutsideLock, []);
});

function importData(extra = {}) {
  return Object.assign({
    title: 'Austria 2025', country: 'Austria', currency: 'EUR',
    startDate: '2025-03-09', endDate: '2025-03-15',
    expenses: [
      { date: '2025-03-10', description: 'Lunch', type: 'Meals', amount: 100, currency: 'EUR' },
      { date: '2025-01-15', description: 'Flight', type: 'Flight', amount: 100, currency: 'EUR' },
      { date: '2025-03-11', description: 'Tickets', type: 'Attractions', amount: 50, currency: 'ILS' },
    ],
  }, extra);
}

// ---- Categories (32–34) ----

test('33.1 category.custom.add: "Spa" becomes selectable', () => {
  const s = createServer();
  assert.ok(s.addExpenseType('Spa').includes('Spa'));
  assert.ok(s.getExpenseTypes().includes('Spa'));
});

test('33.1 category.custom.add: adding an existing name again does not duplicate it', () => {
  const s = createServer();
  s.addExpenseType('Spa'); s.addExpenseType(' Spa ');
  assert.equal(s.getExpenseTypes().filter(t => t === 'Spa').length, 1);
});

test('33.2 category.custom.removeMovesToOther: removing "Spa" moves its 3 expenses to Other', NEW, () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpenseType('Spa');
  for (let i = 0; i < 3; i++) s.addExpense(expense(id, { type: 'Spa' }));
  s.addExpense(expense(id));
  s.deleteExpenseType('Spa');
  assert.deepEqual(s.getExpenses(id).map(e => e.type), ['Other', 'Other', 'Other', 'Meals']);
});

test('32.1/34.1 import.builtIns.all13: import recognises all 13 built-in categories, Phone included', () => {
  const s = createServer();
  const all = ['Flight','Lodging','Car Rental','Insurance','Petrol','Toll Roads','Parking','Transportation','Meals','Souvenirs','Attractions','Phone','Other'];
  s.importFromJson(importData({ expenses: all.map(type => ({ date: '2025-03-10', amount: 10, currency: 'ILS', type })) }));
  assert.deepEqual(s.getExpenses(s.getTrips()[0].id).map(e => e.type), all);
});

// ---- Import (15–20) ----

test('15.1 import.file: a valid file creates the trip with its expenses', () => {
  const s = createServer();
  const r = s.importFromJson(importData());
  assert.equal(r.imported, 3);
  const t = s.getTrips()[0];
  assert.equal(t.title, 'Austria 2025');
  assert.equal(s.getExpenses(t.id).length, 3);
});

test('15.2 import.duplicateTitleSuffix: importing an existing title twice gives "(2)" then "(3)"', NEW, () => {
  const s = createServer();
  s.importFromJson(importData()); s.importFromJson(importData()); s.importFromJson(importData());
  assert.deepEqual(s.getTrips().map(t => t.title).sort(), ['Austria 2025', 'Austria 2025 (2)', 'Austria 2025 (3)']);
});

test('15.3 import.invalidRejected: a file without expenses or title is refused and nothing is created', () => {
  const s = createServer();
  assert.throws(() => s.importFromJson({ title: 'X', country: 'Austria' }), /missing expenses/);
  assert.throws(() => s.importFromJson({ expenses: [] }), /missing title/);
  assert.deepEqual(s.getTrips(), []);
});

test('17.1 import.skipsIncompleteRows: of 10 rows, 1 without date and 1 without amount → 8 in, 2 skipped', () => {
  const s = createServer();
  const rows = Array.from({ length: 8 }, (_, i) => ({ date: '2025-03-10', amount: 10 + i, currency: 'ILS', type: 'Meals' }));
  rows.push({ amount: 5, currency: 'ILS' }, { date: '2025-03-10', currency: 'ILS' });
  const r = s.importFromJson(importData({ expenses: rows }));
  assert.deepEqual([r.imported, r.skipped], [8, 2]);
});

test('18.1 import.unknownCategoryOther: category "Spa" imports as Other', () => {
  const s = createServer();
  s.importFromJson(importData({ expenses: [{ date: '2025-03-10', amount: 10, currency: 'ILS', type: 'Spa' }] }));
  assert.equal(s.getExpenses(s.getTrips()[0].id)[0].type, 'Other');
});

test('18.1 import.customCategoryKept: a custom category the user added is kept, not turned into Other', () => {
  const s = createServer();
  s.addExpenseType('Spa');
  s.importFromJson(importData({ expenses: [{ date: '2025-03-10', amount: 10, currency: 'ILS', type: 'Spa' }] }));
  assert.equal(s.getExpenses(s.getTrips()[0].id)[0].type, 'Spa');
});

test('19.1 import.rate.perExpenseDate: 100 EUR on 2025-03-10 uses 3.95', () => {
  const s = createServer();
  s.importFromJson(importData());
  const e = s.getExpenses(s.getTrips()[0].id).find(x => x.date === '2025-03-10');
  assert.deepEqual([e.rate, e.amountILS], [3.95, 395]);
});

test('19.1 import.rate.preTrip: a flight on 2025-01-15 uses that day\'s rate', () => {
  const s = createServer();
  s.importFromJson(importData());
  const e = s.getExpenses(s.getTrips()[0].id).find(x => x.date === '2025-01-15');
  assert.deepEqual([e.rate, e.rateDate], [3.8, '2025-01-15']);
});

test('19.1/D2.2 import.rate.weekend: an expense on Sun 2025-03-09 uses Friday\'s 3.90', () => {
  const s = createServer();
  s.importFromJson(importData({ expenses: [{ date: '2025-03-09', amount: 100, currency: 'EUR', type: 'Meals' }] }));
  const e = s.getExpenses(s.getTrips()[0].id)[0];
  assert.deepEqual([e.rate, e.rateDate], [3.9, '2025-03-07']);
});

test('D3.1 fee.addedToForeign (import): 100 EUR on 2025-03-10 with a 1% fee → 398.95 ILS', NEW, () => {
  const s = createServer();
  s.importFromJson(importData({ fee: 1 }));
  const e = s.getExpenses(s.getTrips()[0].id).find(x => x.date === '2025-03-10');
  assert.equal(e.amountILS, 398.95);
});

test('D3.2 fee.notOnIls: 50 ILS stays 50 ILS', () => {
  const s = createServer();
  s.importFromJson(importData({ fee: 1 }));
  const e = s.getExpenses(s.getTrips()[0].id).find(x => x.currency === 'ILS');
  assert.equal(e.amountILS, 50);
});

test('20.1 import.keepsOriginal: every expense keeps its original amount and currency', () => {
  const s = createServer();
  s.importFromJson(importData());
  const list = s.getExpenses(s.getTrips()[0].id);
  assert.deepEqual(list.map(e => [e.amount, e.currency]), [[100, 'EUR'], [100, 'EUR'], [50, 'ILS']]);
});

test('28 import.outage.notSaved: with the rate service down, a foreign import is refused and nothing is saved', () => {
  const s = createServer({ outage: true });
  assert.throws(() => s.importFromJson(importData()), /Could not get the historical EUR/);
  assert.deepEqual(s.getTrips(), []);
});

test('3.2 import.storageFull.noPartialWrite: if the trip list cannot be saved, the imported expenses are removed too', () => {
  const s = createServer({ limits: { total: 3 * 1024 } });
  const rows = Array.from({ length: 12 }, () => ({ date: '2025-03-10', amount: 10, currency: 'ILS', type: 'Meals', notes: 'n'.repeat(100) }));
  assert.throws(() => s.importFromJson(importData({ expenses: rows, title: 'T'.repeat(800) })));
  assert.deepEqual(s.store.getKeys().filter(k => k.startsWith('exp_') || k.includes('exp_')), []);
});

// ---- Re-rate (22, 26.2) ----

test('22.1 rerate.updatesForeign: each foreign expense gets its own date\'s rate, and the count is reported', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { date: '2025-03-10', amountILS: 1, rate: 0 }));
  s.addExpense(expense(id, { date: '2025-03-11', amountILS: 1, rate: 0 }));
  const r = s.rerateImportedExpenses(id);
  assert.equal(r.updated, 2);
  assert.deepEqual(s.getExpenses(id).map(e => e.amountILS), [395, 400]);
});

test('22.2 rerate.skipsIls: shekel expenses are never changed', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { currency: 'ILS', amount: 50, amountILS: 50, rate: 1 }));
  s.rerateImportedExpenses(id);
  assert.equal(s.getExpenses(id)[0].amountILS, 50);
});

test('22.2/26.2 rerate.skipsManual: a shekel amount typed by hand (410 for 100 EUR) survives a re-rate', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { amountILS: 410, rateSource: 'manual' }));
  s.rerateImportedExpenses(id);
  assert.equal(s.getExpenses(id)[0].amountILS, 410);
});

test('22.3 rerate.unavailableLeftAlone: with no rate available, the expense is unchanged and counted', () => {
  const s = createServer({ outage: true });
  const id = standardTrip(s);
  s.addExpense(expense(id, { amountILS: 398.95 }));
  const r = s.rerateImportedExpenses(id);
  assert.deepEqual([r.updated, r.unavailable], [0, 1]);
  assert.equal(s.getExpenses(id)[0].amountILS, 398.95);
});

test('22.1/D3 rerate.appliesFee: re-rating adds the trip\'s 1% fee (100 EUR on 03-10 → 398.95)', NEW, () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { amountILS: 1 }));
  s.rerateImportedExpenses(id);
  assert.equal(s.getExpenses(id)[0].amountILS, 398.95);
});

// ---- Report (D4, 44–49) ----

test('44.1 report.totals: the ILS total adds up every expense, with USD and EUR totals given', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { amountILS: 398.95 }));
  s.addExpense(expense(id, { date: '2025-03-11', amountILS: 404 }));
  const r = s.getReport(id);
  assert.equal(r.totalILS, 802.95);
  assert.ok(r.totalUSD > 0 && r.totalEUR > 0);
});

test('D4.1/D4.2 report.usdEur.perExpenseDate: EUR total uses each expense\'s own date (2 × 100 EUR → 200 EUR before fee)', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { date: '2025-03-10', amountILS: 395 }));
  s.addExpense(expense(id, { date: '2025-03-11', amountILS: 400 }));
  assert.equal(s.getReport(id).totalEUR, 200);
});

test('45.1 report.avgPerDay: 7,000 ILS over the 7-day trip gives the numbers for 1,000 per day', () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { amountILS: 7000 }));
  const r = s.getReport(id);
  assert.equal(r.totalILS / r.days, 1000);
});

test('48.1 report.category.shareAndAvg: category totals add up to the trip total (shares = 100%)', () => {
  const s = createServer();
  const id = standardTrip(s);
  [100.1, 200.2, 300.3].forEach((v, i) => s.addExpense(expense(id, { amountILS: v, type: ['Meals', 'Lodging', 'Parking'][i] })));
  const r = s.getReport(id);
  const sum = r.categories.reduce((a, c) => a + c.totalILS, 0);
  assert.equal(Math.round(sum * 100) / 100, r.totalILS);
});

test('49.1 report.table.totalsMatch: USD and EUR category rows add up to the total row', () => {
  const s = createServer();
  const id = standardTrip(s);
  [33.33, 33.33, 33.34, 10.01, 7.77].forEach((v, i) => s.addExpense(expense(id, { amountILS: v, type: ['Meals', 'Lodging', 'Parking', 'Flight', 'Other'][i] })));
  const r = s.getReport(id);
  const round = x => Math.round(x * 100) / 100;
  assert.equal(round(r.categories.reduce((a, c) => a + c.totalUSD, 0)), r.totalUSD, 'USD');
  assert.equal(round(r.categories.reduce((a, c) => a + c.totalEUR, 0)), r.totalEUR, 'EUR');
});

test('48.2 report.lodging.perNight: 1,200 ILS of lodging on the standard trip → 200 ILS per night', NEW, () => {
  const s = createServer();
  const id = standardTrip(s);
  s.addExpense(expense(id, { type: 'Lodging', amountILS: 1200 }));
  const lodging = s.getReport(id).categories.find(c => c.type === 'Lodging');
  assert.equal(lodging.perNightILS, 200);
});
