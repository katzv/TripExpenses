// Screen test (C) for D1.2: the same trip opened on a device in another time zone.
'use strict';
process.env.TZ = 'Asia/Tokyo'; // the viewing device; the check-in was made in Vienna
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('../harness/browser');
const { standardTrip } = require('../harness/server');

test('D1.2 dates.otherTimezone.unchanged: a check-in made at 23:30 in Vienna still shows 2025-03-10 23:30 in Tokyo', async () => {
  let id;
  const app = await openApp({ setup: s => {
    id = standardTrip(s);
    // What the check-in form stores for 23:30 on 2025-03-10 entered in Vienna (UTC+1).
    s.saveCheckin({ tripId: id, name: 'Late dinner', type: 'restaurant', timestamp: new Date('2025-03-10T23:30:00+01:00').toISOString() });
  } });
  app.run(`openTrip(${JSON.stringify(id)}); navigate('tracker')`);
  await app.settle(100);
  assert.equal(app.run('localDateStr(S.checkins[0].timestamp)'), '2025-03-10');
  assert.match(app.run('fmtCheckinTime(S.checkins[0].timestamp)'), /11:30\s*PM|23:30/);
  app.close();
});

test('D1.1 dates.storedAsLocal: a check-in entered as 2025-03-10 23:30 is saved as exactly that, with no time zone', async () => {
  let id;
  const app = await openApp({ setup: s => { id = standardTrip(s); } });
  app.run(`openTrip(${JSON.stringify(id)}); navigate('tracker')`);
  await app.settle(100);
  const d = app.document;
  d.getElementById('ciName').value = 'Late dinner';
  d.getElementById('ciDate').value = '2025-03-10';
  d.getElementById('ciTime').value = '23:30';
  app.run('saveCheckinUI()');
  await app.settle(80);
  assert.equal(app.server.loadCheckins(id)[0].timestamp, '2025-03-10T23:30');
  app.close();
});
