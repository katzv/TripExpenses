// Screen tests (C) for the new-trip form: currency suggestion (6).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('../harness/browser');

async function newTripForm() {
  const app = await openApp();
  app.run("navigate('new-trip'); clearTripForm()");
  await app.settle();
  app.document.getElementById('fTripTitle').value = 'Test trip';
  return app;
}
const cur = app => app.document.getElementById('fTripCurrency').value;

test('6.1 currency.suggest.fromFirstCountry: adding Austria selects EUR; Czechia CZK; Japan JPY', async () => {
  const app = await newTripForm();
  const got = [];
  ['Austria', 'Czechia', 'Japan'].forEach(c => { app.run('_ctagList = []; renderCtags()'); app.run(`addCtag(${JSON.stringify(c)})`); got.push(cur(app)); });
  assert.deepEqual(got, ['EUR', 'CZK', 'JPY']);
  app.close();
});

test('6.2 currency.suggest.unknown: an unknown country selects no currency, and saving asks for one', async () => {
  const app = await newTripForm();
  app.run("addCtag('Atlantis')");
  assert.equal(cur(app), '');
  app.run('saveTrip()');
  await app.settle(50);
  assert.equal(app.server.getTrips().length, 0);
  app.document.getElementById('fTripCurrency').value = 'USD';
  app.run('saveTrip()');
  await app.settle(80);
  assert.equal(app.server.getTrips()[0].currency, 'USD');
  app.close();
});

test('6.3 currency.suggest.overridable: the suggested currency can be changed before saving, and a second country does not undo it', async () => {
  const app = await newTripForm();
  app.run("addCtag('Austria')");
  const sel = app.document.getElementById('fTripCurrency');
  sel.value = 'CHF';
  sel.dispatchEvent(new app.window.Event('change'));
  app.run("addCtag('Czechia')");
  assert.equal(cur(app), 'CHF');
  app.run('saveTrip()');
  await app.settle(80);
  assert.equal(app.server.getTrips()[0].currency, 'CHF');
  app.close();
});
