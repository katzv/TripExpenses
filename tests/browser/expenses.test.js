// Screen tests (C) for expenses, rates and the report. They drive the real page in jsdom.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('../harness/browser');
const { standardTrip, expense } = require('../harness/server');

const NEW = { todo: 'not built yet (status: new)' };

async function openTrip(setup, opts = {}) {
  let id;
  const app = await openApp(Object.assign({ setup: s => { id = standardTrip(s); if (setup) setup(s, id); } }, opts));
  app.run(`openTrip(${JSON.stringify(id)})`);
  await app.settle(80);
  app.tripId = id;
  return app;
}

async function addExpense(app, { date = '2025-03-10', name = 'Lunch', type = 'Meals', amount = '100', currency = 'EUR', manualIls } = {}) {
  app.run('showAddExpense()');
  await app.settle();
  const d = app.document;
  d.getElementById('fDate').value = date;
  d.getElementById('fName').value = name;
  d.getElementById('fType').value = type;
  d.getElementById('fCurrency').value = currency;
  d.getElementById('fAmount').value = amount;
  app.run('scheduleRate()');
  await app.settle(50);
  if (manualIls != null) {
    d.getElementById('fILS').value = String(manualIls);
    app.run('onManualILS()');
  }
  app.run('saveExpense()');
  await app.settle(80);
  return app.server.getExpenses(app.tripId);
}

test('25.2 expense.save.ils: 100 ILS is saved as 100 ILS', async () => {
  const app = await openTrip();
  const [e] = await addExpense(app, { currency: 'ILS' });
  assert.deepEqual([e.amountILS, e.rate], [100, 1]);
  app.close();
});

test('25.1 expense.save.rate: 100 EUR on 2025-03-10 uses that date\'s 3.95', async () => {
  const app = await openTrip();
  const [e] = await addExpense(app);
  assert.deepEqual([e.rate, e.amountILS], [3.95, 395]);
  app.close();
});

test('25.1/D3.1 expense.save.rateAndFee: with the 1% fee, 100 EUR on 2025-03-10 is saved as 398.95', NEW, async () => {
  const app = await openTrip();
  const [e] = await addExpense(app);
  assert.equal(e.amountILS, 398.95);
  app.close();
});

test('25.3 expense.save.weekendRate: an expense on Sat 2025-03-08 uses Friday\'s 3.90', async () => {
  const app = await openTrip();
  const [e] = await addExpense(app, { date: '2025-03-08' });
  assert.deepEqual([e.rate, e.rateDate, e.amountILS], [3.9, '2025-03-07', 390]);
  app.close();
});

test('26.1 expense.manualIls.entry: 410 ILS typed by hand for 100 EUR is saved as 410', async () => {
  const app = await openTrip();
  const [e] = await addExpense(app, { manualIls: 410 });
  assert.deepEqual([e.amountILS, e.rateSource], [410, 'manual']);
  app.close();
});

test('26.2 expense.manualIls.survivesEdit: editing only the note of a hand-typed expense keeps 410', async () => {
  const app = await openTrip((s, id) => s.addExpense(expense(id, { amountILS: 410, rate: 4.1, rateSource: 'manual' })));
  const eid = app.server.getExpenses(app.tripId)[0].id;
  app.run(`editExpense(${JSON.stringify(eid)})`);
  await app.settle();
  app.document.getElementById('fNotes').value = 'Booking ABC123';
  app.run('saveExpense()');
  await app.settle(80);
  const e = app.server.getExpenses(app.tripId)[0];
  assert.equal(e.info3, 'Booking ABC123');
  assert.equal(e.amountILS, 410);
  app.close();
});

test('28.1 expense.save.outage: with the service down, the last published rate is used', async () => {
  const app = await openTrip(s => { s.getExchangeRate('EUR', 'ILS', '2025-03-10'); s.fetch.outage = true; });
  const [e] = await addExpense(app, { date: '2025-03-12' });
  assert.deepEqual([e.rate, e.rateSource], [3.95, 'cached']);
  app.close();
});

test('28.2 expense.save.noRate: with no rate at all, a shekel amount typed by hand is saved', async () => {
  const app = await openTrip(null, { serverOptions: { outage: true } });
  const [e] = await addExpense(app, { manualIls: 400 });
  assert.deepEqual([e.amountILS, e.rateSource], [400, 'manual']);
  app.close();
});

test('30.1 expense.currencies.listed: the currency list offers all 39 currencies', async () => {
  const app = await openTrip();
  app.run('showAddExpense()');
  assert.equal(app.document.getElementById('fCurrency').options.length, 39);
  app.close();
});

test('32.1 categories.builtIn.all13: all 13 built-in categories are offered, Phone included', async () => {
  const app = await openTrip();
  app.run('showAddExpense()');
  const opts = [...app.document.getElementById('fType').options].map(o => o.value).filter(Boolean);
  assert.equal(opts.length, 13, opts.join(', '));
  assert.ok(opts.includes('Phone'));
  app.close();
});

// ---- Report (D5, 45, 48, 49) ----

async function openReport(setup) {
  const app = await openTrip(setup);
  app.run('loadReport()');
  await app.settle(80);
  return app;
}

test('D5.2/45.1 report.avgPerDay: 700 ILS of meals on the 7-day trip shows ₪100 per day', async () => {
  const app = await openReport((s, id) => s.addExpense(expense(id, { amountILS: 700 })));
  assert.match(app.text(), /ILS ₪ ?700 100(\.00)?\/day/);
  app.close();
});

test('D5.2/48.2 report.lodging.perNight: 1,200 ILS of lodging on the 6-night trip shows ₪200 per night', NEW, async () => {
  const app = await openReport((s, id) => s.addExpense(expense(id, { type: 'Lodging', amountILS: 1200 })));
  assert.match(app.text(), /₪200(\.00)?[^0-9]*night/);
  app.close();
});

test('49.2 report.hotelList.perNight: a 3-night stay of 900 ILS shows ₪300 per night; stays without dates are left out', async () => {
  const app = await openReport((s, id) => {
    s.addExpense(expense(id, { type: 'Lodging', expense: 'Hotel Sacher', amountILS: 900, info2: '2025-03-09 to 2025-03-12' }));
    s.addExpense(expense(id, { type: 'Lodging', expense: 'No Dates Inn', amountILS: 500, info2: '' }));
  });
  app.run('showHotelAverages()');
  await app.settle();
  const text = app.document.querySelector('#modalBg .modal').textContent;
  assert.match(text, /Hotel Sacher\s*₪300(\.00)? \(3 nights\)/);
  assert.doesNotMatch(text, /No Dates Inn/);
  app.close();
});
