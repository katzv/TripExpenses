// =============================================
// TripBook - Google Apps Script
// Backend using PropertiesService (no Sheets OAuth scope)
// =============================================

function doGet(e) {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('TripBook')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, user-scalable=no')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ---- Storage helpers ----
// Data is stored as JSON in Script Properties.
// Script Properties are shared across all users of this web app deployment,
// so the owner and wife both read/write the same data.

var props = PropertiesService.getScriptProperties();

// Keep each property value below Apps Script's 9 KB per-value limit. Large
// JSON records are written as versioned chunks, then published by one manifest.
var PROPERTY_CHUNK_BYTES = 7000;
function _chunkManifestKey(key) { return '__json_manifest__' + key; }

function _readChunkManifest(key) {
  var raw = props.getProperty(_chunkManifestKey(key));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch(e) { return null; }
}

function _deleteChunkSet(manifest) {
  if (!manifest || !manifest.prefix || !manifest.count) return;
  for (var i = 0; i < manifest.count; i++) props.deleteProperty(manifest.prefix + i);
}

function _utf8ByteLength(text) {
  var bytes = 0;
  Array.from(text).forEach(function(ch) {
    var cp = ch.codePointAt(0);
    bytes += cp <= 0x7F ? 1 : (cp <= 0x7FF ? 2 : (cp <= 0xFFFF ? 3 : 4));
  });
  return bytes;
}

function _setStoredProperty(key, value) {
  try { props.setProperty(key, value); }
  catch(e) {
    var message = String(e && e.message || e);
    if (/limit|quota|too large|size/i.test(message)) {
      throw new Error('Trip storage is full. Export and remove older trips to free space, then try again.');
    }
    throw e;
  }
}

function load(key, fallback) {
  // Retry once if a writer replaces and cleans up the old chunk set while
  // this read is in flight; the manifest points us at the published set.
  for (var attempt = 0; attempt < 2; attempt++) {
    var manifest = _readChunkManifest(key);
    if (manifest) {
      var parts = [], complete = true;
      for (var i = 0; i < manifest.count; i++) {
        var part = props.getProperty(manifest.prefix + i);
        if (part === null) { complete = false; break; }
        parts.push(part);
      }
      if (!complete) continue;
      try { return JSON.parse(parts.join('')); } catch(e) { return fallback; }
    }
    var raw = props.getProperty(key);
    if (!raw) return fallback;
    try { return JSON.parse(raw); } catch(e) { return fallback; }
  }
  return fallback;
}

function save(key, data) {
  var raw = JSON.stringify(data);
  var oldManifest = _readChunkManifest(key);
  // Small values remain in their existing single-property format.
  if (_utf8ByteLength(raw) <= PROPERTY_CHUNK_BYTES) {
    _setStoredProperty(key, raw);
    props.deleteProperty(_chunkManifestKey(key));
    _deleteChunkSet(oldManifest);
    return;
  }

  // Count UTF-8 bytes by Unicode code point so emoji and non-Latin place names
  // are never split and each property stays safely under the service limit.
  var chars = Array.from(raw), chunks = [], current = [], byteCount = 0;
  chars.forEach(function(ch) {
    var cp = ch.codePointAt(0);
    var bytes = cp <= 0x7F ? 1 : (cp <= 0x7FF ? 2 : (cp <= 0xFFFF ? 3 : 4));
    if (byteCount + bytes > PROPERTY_CHUNK_BYTES) {
      chunks.push(current.join(''));
      current = []; byteCount = 0;
    }
    current.push(ch); byteCount += bytes;
  });
  if (current.length) chunks.push(current.join(''));

  var prefix = '__json_chunk__' + Utilities.getUuid() + '__';
  try {
    chunks.forEach(function(part, i) { _setStoredProperty(prefix + i, part); });
    // Publish the new chunk set only after all chunks are present.
    _setStoredProperty(_chunkManifestKey(key), JSON.stringify({ prefix: prefix, count: chunks.length }));
  } catch(e) {
    for (var j = 0; j < chunks.length; j++) props.deleteProperty(prefix + j);
    throw e;
  }
  props.deleteProperty(key);
  _deleteChunkSet(oldManifest);
}

function removeStored(key) {
  var manifest = _readChunkManifest(key);
  props.deleteProperty(key);
  props.deleteProperty(_chunkManifestKey(key));
  _deleteChunkSet(manifest);
}

function _withDataLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(4000);
  try { return fn(); }
  finally { lock.releaseLock(); }
}

function uuid() {
  return Utilities.getUuid();
}

function nowISO() {
  return new Date().toISOString();
}

// ---- TRIPS ----
// Stored as: props['trips'] = JSON array of trip objects

function _getTripsUnlocked() {
  var trips = load('trips', []);
  migrateCheckinOrder(trips);
  migrateLocationTypes(trips);
  return trips;
}

function getTrips() {
  return _withDataLock(_getTripsUnlocked);
}

function normalizeLocationType(type) {
  var aliases = {
    'petrol': 'gas-station',
    'groceries': 'supermarket',
    'hike': 'nature-hike'
  };
  return aliases[type] || type;
}

// Rewrite legacy duplicate category keys in all saved trips so old records use
// the same canonical types as new Planner and Tracker entries.
function migrateLocationTypes(trips) {
  (trips || []).forEach(function(trip) {
    if (!trip || !trip.id) return;

    var checkins = loadCheckinsMap(trip.id), checkinsChanged = false;
    Object.keys(checkins).forEach(function(id) {
      var currentType = checkins[id] && checkins[id].type;
      var canonicalType = normalizeLocationType(currentType);
      if (currentType !== canonicalType) {
        checkins[id].type = canonicalType;
        checkinsChanged = true;
      }
    });
    if (checkinsChanged) saveCheckinsMap(trip.id, checkins);

    var plan = load('plan_' + trip.id, { bank: [], assignments: {} });
    var planChanged = false;
    (plan.bank || []).forEach(function(place) {
      var canonicalType = normalizeLocationType(place.type);
      if (place.type !== canonicalType) {
        place.type = canonicalType;
        planChanged = true;
      }
    });
    if (planChanged) save('plan_' + trip.id, plan);
  });
}

function updateTripOrder(ids) {
  return _withDataLock(function() {
    var trips = load('trips', []);
    var byId = {};
    trips.forEach(function(trip) { byId[trip.id] = trip; });
    var ordered = [];
    var seen = {};
    (Array.isArray(ids) ? ids : []).forEach(function(id) {
      if (byId[id] && !seen[id]) {
        ordered.push(byId[id]);
        seen[id] = true;
      }
    });
    trips.forEach(function(trip) {
      if (!seen[trip.id]) ordered.push(trip);
    });
    save('trips', ordered);
    return { success: true };
  });
}

// Main time zone of each destination country, used once to turn check-in times
// saved in world time (older versions) into the local time they were made (D1).
var COUNTRY_TIME_ZONES = {
  'austria':'Europe/Vienna','germany':'Europe/Berlin','france':'Europe/Paris','italy':'Europe/Rome',
  'spain':'Europe/Madrid','portugal':'Europe/Lisbon','netherlands':'Europe/Amsterdam','belgium':'Europe/Brussels',
  'greece':'Europe/Athens','finland':'Europe/Helsinki','ireland':'Europe/Dublin','luxembourg':'Europe/Luxembourg',
  'malta':'Europe/Malta','slovakia':'Europe/Bratislava','slovenia':'Europe/Ljubljana','estonia':'Europe/Tallinn',
  'latvia':'Europe/Riga','lithuania':'Europe/Vilnius','croatia':'Europe/Zagreb','cyprus':'Asia/Nicosia',
  'united states':'America/New_York','usa':'America/New_York','us':'America/New_York',
  'united kingdom':'Europe/London','uk':'Europe/London','england':'Europe/London','scotland':'Europe/London','wales':'Europe/London',
  'israel':'Asia/Jerusalem','japan':'Asia/Tokyo','thailand':'Asia/Bangkok','switzerland':'Europe/Zurich',
  'norway':'Europe/Oslo','sweden':'Europe/Stockholm','denmark':'Europe/Copenhagen','poland':'Europe/Warsaw',
  'czech republic':'Europe/Prague','czechia':'Europe/Prague','hungary':'Europe/Budapest','romania':'Europe/Bucharest',
  'bulgaria':'Europe/Sofia','australia':'Australia/Sydney','canada':'America/Toronto','new zealand':'Pacific/Auckland',
  'singapore':'Asia/Singapore','hong kong':'Asia/Hong_Kong','china':'Asia/Shanghai','india':'Asia/Kolkata',
  'south korea':'Asia/Seoul','mexico':'America/Mexico_City','brazil':'America/Sao_Paulo','turkey':'Europe/Istanbul',
  'south africa':'Africa/Johannesburg','indonesia':'Asia/Jakarta','malaysia':'Asia/Kuala_Lumpur',
  'philippines':'Asia/Manila','iceland':'Atlantic/Reykjavik','uae':'Asia/Dubai','qatar':'Asia/Qatar',
  'saudi arabia':'Asia/Riyadh','kuwait':'Asia/Kuwait','bahrain':'Asia/Bahrain','oman':'Asia/Muscat',
  'jordan':'Asia/Amman','egypt':'Africa/Cairo'
};

function _tripTimeZone(trip) {
  var first = String(trip && trip.country || '').split(',')[0].toLowerCase().trim();
  return COUNTRY_TIME_ZONES[first] || Session.getScriptTimeZone();
}

// Local wall-clock time with no time zone, e.g. 2025-03-10T23:30.
function _localTime(date, zone) {
  return Utilities.formatDate(date, zone, "yyyy-MM-dd'T'HH:mm");
}

function _hasTimeZone(ts) {
  return /(Z|[+-]\d\d:?\d\d)$/.test(String(ts || ''));
}

// Bring saved check-ins up to date: times saved in world time by older versions
// become the local time they were made in the trip's country (D1), and the map is
// kept in time order. Called during app startup so already-saved trips are corrected.
function migrateCheckinOrder(trips) {
  (trips || []).forEach(function(trip) {
    if (!trip || !trip.id) return;
    var map = loadCheckinsMap(trip.id);
    var currentIds = Object.keys(map);
    if (!currentIds.length) return;
    var zone = null, converted = false;
    currentIds.forEach(function(id) {
      var c = map[id];
      if (!c || !_hasTimeZone(c.timestamp)) return;
      var when = new Date(c.timestamp);
      if (isNaN(when.getTime())) return;
      zone = zone || _tripTimeZone(trip);
      c.timestamp = _localTime(when, zone);
      converted = true;
    });
    var sorted = orderedCheckinsMap(map);
    if (converted || currentIds.join('\n') !== Object.keys(sorted).join('\n')) {
      save('checkins_' + trip.id, sorted);
    }
  });
}

function createTrip(d) {
  return _withDataLock(function() {
    var trips = _getTripsUnlocked();
    var id = uuid();
    trips.push({
      id:        id,
      title:     d.title,
      country:   d.country,
      currency:  d.currency,
      startDate: d.startDate || '',
      endDate:   d.endDate   || '',
      createdAt: nowISO()
    });
    save('trips', trips);
    return { success: true, id: id };
  });
}

function updateTrip(d) {
  return _withDataLock(function() {
    var trips = _getTripsUnlocked();
    for (var i = 0; i < trips.length; i++) {
      if (trips[i].id === d.id) {
        trips[i].title       = d.title;
        trips[i].country     = d.country     || trips[i].country || '';
        trips[i].startDate   = d.startDate   || '';
        trips[i].endDate     = d.endDate     || '';
        trips[i].defaultView = d.defaultView || '';
        break;
      }
    }
    save('trips', trips);
    return { success: true };
  });
}

function deleteTrip(id) {
  return _withDataLock(function() {
    var trips = _getTripsUnlocked().filter(function(t) { return t.id !== id; });
    save('trips', trips);
    removeStored('exp_' + id);
    deleteCheckinFile(id);
    removeStored('caldesc_' + id);
    removeStored('plan_' + id);
    return { success: true };
  });
}

// ---- CALENDAR DAY DESCRIPTIONS ----
// Stored as: props['caldesc_{tripId}'] = JSON object keyed by date string (YYYY-MM-DD)

function getCalDescs(tripId) {
  return load('caldesc_' + tripId, {});
}

function saveCalDesc(tripId, date, text) {
  return _withDataLock(function() {
    var descs = getCalDescs(tripId);
    var trimmed = (text || '').replace(/^\s+|\s+$/g, '');
    if (trimmed) descs[date] = trimmed;
    else delete descs[date];
    save('caldesc_' + tripId, descs);
    return { success: true };
  });
}

// ---- TRACKER CHECK-INS ----
// Stored as: props['checkins_{tripId}'] = JSON object keyed by check-in ID
//   { "id1": {...}, "id2": {...} }
//
// Keyed storage (vs array) gives O(1) lookup/update/delete without index maintenance.
// loadCheckins() returns a sorted array so the client is unaware of the internal shape.

// Internal: load the {id → entry} map from PropertiesService
function loadCheckinsMap(tripId) {
  return load('checkins_' + tripId, {});
}

// Internal: write the {id → entry} map back to PropertiesService
function saveCheckinsMap(tripId, map) {
  save('checkins_' + tripId, orderedCheckinsMap(map));
}

// Return a new check-in map whose key insertion order is chronological.
function orderedCheckinsMap(map) {
  var sorted = {};
  Object.keys(map).map(function(id) { return map[id]; }).sort(function(a, b) {
    var aTime = Date.parse(a.timestamp), bTime = Date.parse(b.timestamp);
    if (isNaN(aTime)) aTime = 0;
    if (isNaN(bTime)) bTime = 0;
    return aTime - bTime || String(a.id).localeCompare(String(b.id));
  }).forEach(function(checkin) {
    sorted[checkin.id] = checkin;
  });
  return sorted;
}

// ---- Public tracker functions (called via google.script.run) ----

// Returns check-ins in the chronological order persisted in PropertiesService.
function loadCheckins(tripId) {
  var map = loadCheckinsMap(tripId);
  return Object.keys(map).map(function(k) { return map[k]; });
}

function saveCheckin(d) {
  return _withDataLock(function() {
    var map = loadCheckinsMap(d.tripId);
    var id = uuid();
    map[id] = {
    id:        id,
    tripId:    d.tripId,
    timestamp: d.timestamp || _localTime(new Date(), Session.getScriptTimeZone()),
    name:      d.name,
    type:      normalizeLocationType(d.type),
    lat:       d.lat == null || d.lat === '' ? null : d.lat,
    lng:       d.lng == null || d.lng === '' ? null : d.lng,
    googlePlaceId: d.googlePlaceId || null,
    googlePlaceName: d.googlePlaceId ? (d.googlePlaceName || d.name || null) : null,
    gpsSource: d.gpsSource || 'none',
    createdAt: nowISO()
    };
    saveCheckinsMap(d.tripId, map);
    return { success: true, id: id };
  });
}

// O(1) lookup by id — no linear scan needed
function updateCheckin(d) {
  return _withDataLock(function() {
    var map = loadCheckinsMap(d.tripId);
    if (!map[d.id]) return { success: false, error: 'Not found' };
    map[d.id] = {
    id:        d.id,
    tripId:    d.tripId,
    timestamp: d.timestamp,
    name:      d.name,
    type:      normalizeLocationType(d.type),
    lat:       d.lat == null || d.lat === '' ? null : d.lat,
    lng:       d.lng == null || d.lng === '' ? null : d.lng,
    googlePlaceId: d.googlePlaceId || null,
    googlePlaceName: d.googlePlaceId ? (d.googlePlaceName || map[d.id].googlePlaceName || d.name || null) : null,
    gpsSource: d.gpsSource || map[d.id].gpsSource || 'none',
    createdAt: map[d.id].createdAt  // preserve original creation time
    };
    saveCheckinsMap(d.tripId, map);
    return { success: true };
  });
}

// Supplies all GPS check-ins so the browser can validate and repair stale Place IDs.
function getCheckinsForGooglePlaceRepair() {
  var rows = [];
  load('trips', []).forEach(function(trip) {
    if (!trip || !trip.id) return;
    var checkins = loadCheckinsMap(trip.id);
    Object.keys(checkins).forEach(function(id) {
      var c = checkins[id];
      if (c) rows.push({
        tripId: trip.id, tripTitle: trip.title || '', country: trip.country || '',
        id: c.id, name: c.name || '', lat: c.lat, lng: c.lng,
        googlePlaceId: c.googlePlaceId || '', googlePlaceName: c.googlePlaceName || ''
      });
    });
  });
  return rows;
}

// Saves browser-verified Places matches, replacing an ID only if it has not changed since lookup.
function _saveRepairedGooglePlaceIdsUnlocked(updates) {
  var updated = 0, skipped = 0, changedByTrip = {};
  (Array.isArray(updates) ? updates : []).forEach(function(item) {
    if (!item || !item.tripId || !item.checkinId || !item.placeId) { skipped++; return; }
    var map = changedByTrip[item.tripId] || (changedByTrip[item.tripId] = loadCheckinsMap(item.tripId));
    var checkin = map[item.checkinId];
    if (!checkin || String(checkin.googlePlaceId || '') !== String(item.previousPlaceId || '') ||
        String(checkin.googlePlaceName || '') !== String(item.previousPlaceName || '')) { skipped++; return; }
    checkin.googlePlaceId = String(item.placeId);
    if (item.placeName) checkin.googlePlaceName = String(item.placeName);
    if (String(item.previousPlaceId || '') !== String(item.placeId)) updated++;
  });
  Object.keys(changedByTrip).forEach(function(tripId) { saveCheckinsMap(tripId, changedByTrip[tripId]); });
  return { success: true, updated: updated, skipped: skipped };
}

function saveRepairedGooglePlaceIds(updates) {
  return _withDataLock(function() { return _saveRepairedGooglePlaceIdsUnlocked(updates); });
}

// O(1) delete by id
function deleteCheckin(checkinId, tripId) {
  return _withDataLock(function() {
    var map = loadCheckinsMap(tripId);
    delete map[checkinId];
    saveCheckinsMap(tripId, map);
    return { success: true };
  });
}

// Called by deleteTrip — removes checkin data for this trip
function deleteCheckinFile(tripId) {
  removeStored('checkins_' + tripId);
}

// ---- EXPENSES ----
// Stored as: props['exp_{tripId}'] = JSON array of expense objects

function getExpenses(tripId) {
  return load('exp_' + tripId, []);
}

function _addExpenseUnlocked(d) {
  var expenses = getExpenses(d.tripId);
  var id = uuid();
  expenses.push({
    id:         id,
    tripId:     d.tripId,
    date:       d.date,
    expense:    d.expense,
    type:       d.type,
    amount:     d.amount,
    currency:   d.currency,
    amountILS:  d.amountILS,
    rate:       d.rate,
    rateDate:   d.rateDate,
    rateSource: d.rateSource,
    info2:      d.info2  || '',
    info3:      d.info3  || '',
    breakfastIncluded: !!d.breakfastIncluded,
    freeCancelBefore: d.freeCancelBefore || '',
    createdAt:  nowISO()
  });
  save('exp_' + d.tripId, expenses);
  return { success: true, id: id };
}

function addExpense(d) {
  return _withDataLock(function() { return _addExpenseUnlocked(d); });
}

function _updateExpenseUnlocked(d) {
  var expenses = getExpenses(d.tripId);
  var found = false;
  for (var i = 0; i < expenses.length; i++) {
    if (expenses[i].id === d.id) {
      expenses[i] = {
        id:         d.id,
        tripId:     d.tripId,
        date:       d.date,
        expense:    d.expense,
        type:       d.type,
        amount:     d.amount,
        currency:   d.currency,
        amountILS:  d.amountILS,
        rate:       d.rate,
        rateDate:   d.rateDate,
        rateSource: d.rateSource,
        info2:      d.info2  || '',
        info3:      d.info3  || '',
        breakfastIncluded: !!d.breakfastIncluded,
        freeCancelBefore: d.freeCancelBefore || '',
        createdAt:  expenses[i].createdAt
      };
      found = true;
      break;
    }
  }
  if (found) {
    save('exp_' + d.tripId, expenses);
    return { success: true };
  }
  return { success: false, error: 'Not found' };
}

function updateExpense(d) {
  return _withDataLock(function() { return _updateExpenseUnlocked(d); });
}

function _deleteExpenseUnlocked(expenseId, tripId) {
  // tripId passed from client for efficiency; also scan all if missing
  if (tripId) {
    var expenses = getExpenses(tripId).filter(function(e) { return e.id !== expenseId; });
    save('exp_' + tripId, expenses);
    return { success: true };
  }
  // Fallback: scan all trip expense properties
  var allKeys = props.getKeys();
  for (var i = 0; i < allKeys.length; i++) {
    var k = allKeys[i];
    var dataKey = k.indexOf('__json_manifest__exp_') === 0
      ? k.substring('__json_manifest__'.length) : k;
    if (dataKey.indexOf('exp_') === 0 && (k === dataKey || k === _chunkManifestKey(dataKey))) {
      var list = load(dataKey, []);
      var match = list.some(function(e) { return e.id === expenseId; });
      if (match) {
        save(dataKey, list.filter(function(e) { return e.id !== expenseId; }));
        return { success: true };
      }
    }
  }
  return { success: true };
}

function deleteExpense(expenseId, tripId) {
  return _withDataLock(function() { return _deleteExpenseUnlocked(expenseId, tripId); });
}

// ---- EXCHANGE RATES (frankfurter.app — free, no API key needed) ----

function getDefaultRates(tripCurrency) {
  var result = {};
  var currencies = [];
  if (tripCurrency && tripCurrency !== 'ILS') currencies.push(tripCurrency);
  if (currencies.indexOf('EUR') === -1) currencies.push('EUR');
  if (currencies.indexOf('USD') === -1) currencies.push('USD');
  currencies.forEach(function(cur) {
    var r = getExchangeRate(cur, 'ILS', '');
    if (r) result[cur] = r;
  });
  result['ILS'] = { rate: 1, source: 'same', date: Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd') };
  return result;
}

function getExchangeRate(from, to, date) {
  if (from === to) return { rate: 1, source: 'same', date: date };
  try {
    var dateStr = date || Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
    var url = 'https://api.frankfurter.app/' + dateStr +
              '?from=' + encodeURIComponent(from) +
              '&to='   + encodeURIComponent(to);
    var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resp.getResponseCode() === 200) {
      var parsed = JSON.parse(resp.getContentText());
      if (parsed.rates && parsed.rates[to]) {
        var rate = parsed.rates[to];
        saveRateCache(from, to, rate, parsed.date);
        return { rate: rate, source: 'live', date: parsed.date };
      }
    }
  } catch(e) { Logger.log('Rate error: ' + e); }

  var cached = loadRateCache(from, to);
  // The cache holds the newest published rate seen for this pair. When the
  // service is down, use it for any date on or after its publishing date, even
  // several days later, but never for an earlier date.
  if (cached && cached.date && (!dateStr || cached.date <= dateStr)) return { rate: cached.rate, source: 'cached', date: cached.date };
  return null;
}

function getRatesILStoUSDEUR() {
  var result = { USD: null, EUR: null };
  try {
    var url = 'https://api.frankfurter.app/latest?from=ILS&to=USD,EUR';
    var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resp.getResponseCode() === 200) {
      var data = JSON.parse(resp.getContentText());
      result.USD = (data.rates && data.rates.USD) ? data.rates.USD : null;
      result.EUR = (data.rates && data.rates.EUR) ? data.rates.EUR : null;
      if (result.USD) saveRateCache('ILS', 'USD', result.USD, data.date);
      if (result.EUR) saveRateCache('ILS', 'EUR', result.EUR, data.date);
    }
  } catch(e) { Logger.log('Multi-rate error: ' + e); }

  if (!result.USD) { var c = loadRateCache('ILS','USD'); if (c) result.USD = c.rate; }
  if (!result.EUR) { var c2 = loadRateCache('ILS','EUR'); if (c2) result.EUR = c2.rate; }
  return result;
}

// ---- RATE CACHE ----
// Stored inside the 'ratecache' property as a JSON object

function saveRateCache(from, to, rate, date) {
  return _withDataLock(function() {
    var cache = load('ratecache', {});
    var key = from + '_' + to, old = cache[key];
    // Keep only the newest published rate; an older historical lookup never replaces it.
    if (old && old.date && date && date < old.date) return;
    cache[key] = { rate: rate, date: date };
    save('ratecache', cache);
  });
}

function loadRateCache(from, to) {
  var cache = load('ratecache', {});
  return cache[from + '_' + to] || null;
}

// ---- EXPENSE TYPES ----
// Stored inside 'settings' property

function getSettings() {
  return load('settings', {});
}

function getExpenseTypes() {
  var defaults = [
    'Flight','Lodging','Car Rental','Insurance','Petrol',
    'Toll Roads','Parking','Transportation','Meals',
    'Souvenirs','Attractions','Other'
  ];
  var settings = getSettings();
  var custom = settings.customTypes || [];
  return defaults.concat(custom);
}

function _addExpenseTypeUnlocked(name) {
  var trimmed = (name || '').trim();
  if (!trimmed) return getExpenseTypes();
  var settings = getSettings();
  var custom = settings.customTypes || [];
  if (custom.indexOf(trimmed) === -1) {
    custom.push(trimmed);
    settings.customTypes = custom;
    save('settings', settings);
  }
  return getExpenseTypes();
}

function addExpenseType(name) {
  return _withDataLock(function() { return _addExpenseTypeUnlocked(name); });
}

function _deleteExpenseTypeUnlocked(name) {
  var trimmed = (name || '').trim();
  var settings = getSettings();
  var custom = settings.customTypes || [];
  settings.customTypes = custom.filter(function(t) { return t !== trimmed; });
  save('settings', settings);
  return getExpenseTypes();
}

function deleteExpenseType(name) {
  return _withDataLock(function() { return _deleteExpenseTypeUnlocked(name); });
}

// ---- REPORT ----

function getReport(tripId) {
  var trips = getTrips();
  var trip = null;
  for (var i = 0; i < trips.length; i++) {
    if (trips[i].id === tripId) { trip = trips[i]; break; }
  }
  if (!trip) return null;

  var expenses = getExpenses(tripId);

  var days = 0;
  if (trip.startDate && trip.endDate) {
    var ms = new Date(trip.endDate) - new Date(trip.startDate);
    days = Math.round(ms / 86400000) + 1;
  }

  // Each expense is converted to USD and EUR at the rate for its own date (D4).
  // The latest rate is used only for an expense whose date has no rate.
  var rateFor = _buildRateFetcher(['USD', 'EUR'], trip.startDate || '', trip.endDate || '');
  var latest = null;
  function convert(ils, cur, date) {
    if (date) {
      var r = rateFor(cur, date);
      if (r.rateSource !== 'unavailable' && r.rate) return ils / r.rate;
    }
    if (!latest) latest = getRatesILStoUSDEUR();
    return latest[cur] ? ils * latest[cur] : null;
  }

  var byType = {};
  expenses.forEach(function(e) {
    var ils = parseFloat(e.amountILS) || 0;
    if (!byType[e.type]) byType[e.type] = { ils: 0, usd: 0, eur: 0, count: 0 };
    var t = byType[e.type];
    t.ils += ils;
    t.count++;
    var usd = convert(ils, 'USD', e.date), eur = convert(ils, 'EUR', e.date);
    t.usd = (t.usd === null || usd === null) ? null : t.usd + usd;
    t.eur = (t.eur === null || eur === null) ? null : t.eur + eur;
  });

  function round2(x) { return x === null ? null : Math.round(x * 100) / 100; }
  var categories = Object.keys(byType).sort().map(function(type) {
    var t = byType[type];
    return { type: type, count: t.count, totalILS: round2(t.ils), totalUSD: round2(t.usd), totalEUR: round2(t.eur) };
  });
  // Totals are the sum of the rounded rows, so the table always adds up.
  function sum(field) {
    return categories.reduce(function(a, c) { return (a === null || c[field] === null) ? null : a + c[field]; }, 0);
  }

  return {
    trip:         trip,
    days:         days,
    expenseCount: expenses.length,
    categories:   categories,
    totalILS:     round2(sum('totalILS')),
    totalUSD:     round2(sum('totalUSD')),
    totalEUR:     round2(sum('totalEUR')),
    ratesDate:    Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd')
  };
}

// ---- CALENDAR EXPORT TO GOOGLE SHEETS ----
// params: { tripTitle, weeks: [[{dd,mm,inRange,desc,cis:[{name,type}],hasHotel}]] }

function exportCalendarToSheet(params) {
  var tripTitle = params.tripTitle || 'Trip';
  var weeks     = params.weeks     || [];
  if (!weeks.length) return { success: false, error: 'No data' };

  var ss    = SpreadsheetApp.create(tripTitle + ' - Trip Schedule');
  var sheet = ss.getActiveSheet();
  sheet.setName('Calendar');

  function linkedText(text, links, styles, color) {
    var builder = SpreadsheetApp.newRichTextValue().setText(text);
    if (text.length) {
      var style = SpreadsheetApp.newTextStyle().setForegroundColor(color).build();
      builder.setTextStyle(0, text.length, style);
      styles.forEach(function(run) {
        var runStyle = SpreadsheetApp.newTextStyle().setForegroundColor(run.color).build();
        builder.setTextStyle(run.start, run.end, runStyle);
      });
      links.forEach(function(link) {
        builder.setLinkUrl(link.start, link.end, link.url);
        var linkStyle = SpreadsheetApp.newTextStyle().setForegroundColor(link.color || color).build();
        builder.setTextStyle(link.start, link.end, linkStyle);
      });
    }
    return builder.build();
  }

  // Column widths (50% wider than original 115)
  for (var c = 1; c <= 7; c++) sheet.setColumnWidth(c, 172);

  // ---- DOW header row ----
  var DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  var hdr = sheet.getRange(1, 1, 1, 7);
  hdr.setValues([DOW]);
  hdr.setBackground('#F0F4FA');
  hdr.setFontWeight('bold');
  hdr.setFontSize(11);
  hdr.setHorizontalAlignment('center');
  hdr.setFontColor('#6B7280');
  hdr.setBorder(false, false, true, false, false, false, '#D1D5DB',
                SpreadsheetApp.BorderStyle.SOLID);

  // ---- Week rows: 3 rows per week (header / body / footer) ----
  var rowIdx = 2;
  weeks.forEach(function(week) {
    var hdrVals = [], hdrBgs = [], hdrFCs = [];
    var bodyVals = [], bodyRichVals = [], bodyBgs = [], bodyFCs = [];
    var footVals = [], footRichVals = [], footBgs = [], footFCs = [];

    week.forEach(function(day) {
      var inRange = !!day.inRange;

      // --- Header row: DD/MM [– description] ---
      var dateStr = day.dd + '/' + day.mm;
      // Prefix with apostrophe forces Sheets to treat as text, preventing date auto-conversion
      hdrVals.push("'" + dateStr + (day.desc ? '  \u2013  ' + day.desc : ''));
      hdrBgs.push(inRange ? '#DBEAFE' : '#ECEEF3');
      hdrFCs.push(inRange ? '#1E40AF' : '#B0B8C8');

      // --- Body row: non-hotel check-ins ---
      var bodyLines = [], bodyLinks = [], bodyStyles = [], bodyLength = 0;
      day.cis.forEach(function(ci) {
        if (ci.type !== 'hotel') {
          var prefix = (ci.icon || '\u2022') + ' ';
          var name = String(ci.name || '');
          var lineColor = inRange ? (ci.color || '#9E9E9E') : '#B0B8C8';
          bodyLines.push(prefix + name);
          bodyStyles.push({ start: bodyLength, end: bodyLength + prefix.length + name.length, color: lineColor });
          if (name.length) {
            bodyLinks.push({
              start: bodyLength + prefix.length,
              end: bodyLength + prefix.length + name.length,
              url: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name) +
                (ci.googlePlaceId ? '&query_place_id=' + encodeURIComponent(ci.googlePlaceId) : ''),
              color: lineColor
            });
          }
          bodyLength += prefix.length + name.length + 1;
        }
      });
      var bodyText = bodyLines.join('\n');
      bodyVals.push(bodyText);
      bodyBgs.push(inRange ? '#FFFFFF' : '#F4F5F8');
      var bodyColor = inRange ? '#1A1A2E' : '#B0B8C8';
      bodyFCs.push(bodyColor);
      bodyRichVals.push(linkedText(bodyText, bodyLinks, bodyStyles, bodyColor));

      // --- Footer row: hotel check-in ---
      // The day's hotel comes with the day (D6, including one carried over from
      // the night before); older callers only send it among the check-ins.
      var hotelCi = day.hotel || null;
      if (!hotelCi) day.cis.forEach(function(ci) { if (ci.type === 'hotel') hotelCi = ci; });
      var hotelIcon = hotelCi ? (hotelCi.icon || '\uD83D\uDECF\uFE0F') : '\uD83D\uDECF\uFE0F';
      var footText = hotelCi ? (hotelIcon + ' ' + String(hotelCi.name || '')) : '';
      var footLinks = [];
      if (hotelCi && hotelCi.name) {
        var hotelPrefix = hotelIcon + ' ';
        footLinks.push({
          start: hotelPrefix.length,
          end: hotelPrefix.length + String(hotelCi.name).length,
          url: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(String(hotelCi.name)) +
            (hotelCi.googlePlaceId ? '&query_place_id=' + encodeURIComponent(hotelCi.googlePlaceId) : '')
        });
      }
      footVals.push(footText);
      footBgs.push(!inRange ? '#F4F5F8' : (hotelCi ? '#DCFCE7' : '#FFFFFF'));
      var footColor = inRange ? '#166534' : '#B0B8C8';
      footFCs.push(footColor);
      footRichVals.push(linkedText(footText, footLinks, [], footColor));
    });

    // Write header row — number format '@' ensures text even after apostrophe trick
    var rowHdr = sheet.getRange(rowIdx, 1, 1, 7);
    rowHdr.setNumberFormat('@');
    rowHdr.setValues([hdrVals]);
    rowHdr.setBackgrounds([hdrBgs]);
    rowHdr.setFontColors([hdrFCs]);
    rowHdr.setFontWeight('bold');
    rowHdr.setFontSize(10);
    rowHdr.setVerticalAlignment('middle');
    rowHdr.setWrap(true);
    sheet.setRowHeight(rowIdx, 26);

    // Write body row
    var rowBody = sheet.getRange(rowIdx + 1, 1, 1, 7);
    rowBody.setValues([bodyVals]);
    rowBody.setBackgrounds([bodyBgs]);
    rowBody.setFontColors([bodyFCs]);
    rowBody.setFontWeight('normal');
    rowBody.setFontSize(10);
    rowBody.setVerticalAlignment('top');
    rowBody.setWrap(true);
    rowBody.setRichTextValues([bodyRichVals]);
    sheet.setRowHeight(rowIdx + 1, 80);

    // Write footer row
    var rowFoot = sheet.getRange(rowIdx + 2, 1, 1, 7);
    rowFoot.setValues([footVals]);
    rowFoot.setBackgrounds([footBgs]);
    rowFoot.setFontColors([footFCs]);
    rowFoot.setFontWeight('normal');
    rowFoot.setFontSize(10);
    rowFoot.setVerticalAlignment('middle');
    rowFoot.setWrap(true);
    rowFoot.setRichTextValues([footRichVals]);
    sheet.setRowHeight(rowIdx + 2, 26);

    rowIdx += 3;
  });

  sheet.setFrozenRows(1);
  return { success: true, url: ss.getUrl() };
}

// ---- TRIP PLANNER ----
// Stored as: props['plan_{tripId}'] = { bank: [...places], assignments: { "YYYY-MM-DD": [...placeIds] } }

function getPlan(tripId) {
  return load('plan_' + tripId, { bank: [], assignments: {} });
}

// Serializes read-modify-write access to a single plan_{tripId} property. Every
// mutator below does load() -> change one thing -> save() with no atomicity; without
// a lock, two near-simultaneous calls (e.g. owner + wife both viewing the same trip's
// Planner, or two quick actions from the same device) can each read the pre-change
// plan and then both save() — the second save wins and silently reverts whichever
// change finished first. This was the cause of "delete a place, refresh, it's back."
// Note: LockService has no per-key/per-trip lock, only a single script-wide lock, so
// this also (harmlessly) serializes edits across *different* trips. Not worth building
// custom PropertiesService-based keyed locking for a 2-user app; a short 4s wait keeps
// the worst-case cross-trip contention small.
function _withPlanLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(4000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function savePlanPlace(d) {
  console.log('[savePlanPlace] CALLED id=' + d.id + ' name=' + d.name + ' tripId=' + d.tripId);
  return _withPlanLock(function() {
    var plan = load('plan_' + d.tripId, { bank: [], assignments: {} });
    if (d.id) {
      for (var i = 0; i < plan.bank.length; i++) {
        if (plan.bank[i].id === d.id) {
          plan.bank[i].name        = d.name;
          plan.bank[i].type        = normalizeLocationType(d.type);
          plan.bank[i].lat         = d.lat == null || d.lat === '' ? null : d.lat;
          plan.bank[i].lng         = d.lng == null || d.lng === '' ? null : d.lng;
          plan.bank[i].description = d.description || '';
          break;
        }
      }
    } else {
      var newId = uuid();
      console.log('[savePlanPlace] CREATING NEW place id=' + newId + ' name=' + d.name);
      plan.bank.push({
        id:          newId,
        tripId:      d.tripId,
        name:        d.name,
        type:        normalizeLocationType(d.type),
        lat:         d.lat == null || d.lat === '' ? null : d.lat,
        lng:         d.lng == null || d.lng === '' ? null : d.lng,
        description: d.description || '',
        createdAt:   nowISO()
      });
    }
    save('plan_' + d.tripId, plan);
    return { success: true };
  });
}

function deletePlanPlace(placeId, tripId) {
  console.log('[deletePlanPlace] CALLED placeId=' + placeId + ' tripId=' + tripId);
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    var before = plan.bank.length;
    var beforeIds = plan.bank.map(function(p) { return p.id; });
    plan.bank = plan.bank.filter(function(p) { return p.id !== placeId; });
    var after = plan.bank.length;
    console.log('[deletePlanPlace] before=' + before + ' after=' + after +
      ' hadTarget=' + (beforeIds.indexOf(placeId) !== -1));
    Object.keys(plan.assignments).forEach(function(date) {
      plan.assignments[date] = plan.assignments[date].filter(function(id) { return id !== placeId; });
      if (!plan.assignments[date].length) delete plan.assignments[date];
    });
    save('plan_' + tripId, plan);
    var verify = load('plan_' + tripId, { bank: [], assignments: {} });
    console.log('[deletePlanPlace] SAVED. re-read bank length=' + verify.bank.length +
      ' stillHasTarget=' + verify.bank.some(function(p) { return p.id === placeId; }));
    return { success: true, before: before, after: after };
  });
}

function removePlaceFromDay(tripId, date, placeId) {
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    if (plan.assignments[date]) {
      plan.assignments[date] = plan.assignments[date].filter(function(id) { return id !== placeId; });
      if (!plan.assignments[date].length) delete plan.assignments[date];
    }
    save('plan_' + tripId, plan);
    return { success: true };
  });
}

function setPlanDayAssignment(tripId, date, placeIds) {
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    if (placeIds && placeIds.length) {
      plan.assignments[date] = placeIds;
    } else {
      delete plan.assignments[date];
    }
    save('plan_' + tripId, plan);
    return { success: true };
  });
}

// Merges placeIds into a day's existing assignment list (dedup) rather than replacing
// it — used by the Bank multi-select "Assign to Day" bulk action, so assigning a new
// batch of places to a day doesn't wipe out places already assigned there.
function addPlacesToDay(tripId, date, placeIds) {
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    var cur = plan.assignments[date] || [];
    var set = {};
    cur.forEach(function(id) { set[id] = true; });
    (placeIds || []).forEach(function(id) { set[id] = true; });
    var merged = Object.keys(set);
    if (merged.length) plan.assignments[date] = merged;
    else delete plan.assignments[date];
    save('plan_' + tripId, plan);
    return { success: true };
  });
}

function bulkImportPlanPlaces(tripId, placesJson) {
  var incoming;
  try { incoming = JSON.parse(placesJson); } catch(e) { return { success: false, error: 'Invalid JSON' }; }
  if (!Array.isArray(incoming)) return { success: false, error: 'Expected array' };
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    var added = 0;
    incoming.forEach(function(p) {
      if (!p || !p.name) return;
      plan.bank.push({
        id:          uuid(),
        tripId:      tripId,
        name:        String(p.name).trim(),
        type:        normalizeLocationType(p.type || 'place'),
        lat:         (p.lat != null && !isNaN(Number(p.lat))) ? Number(p.lat) : null,
        lng:         (p.lng != null && !isNaN(Number(p.lng))) ? Number(p.lng) : null,
        description: String(p.description || '').trim(),
        createdAt:   nowISO()
      });
      added++;
    });
    save('plan_' + tripId, plan);
    return { success: true, added: added };
  });
}

function savePlanDayNote(tripId, date, text) {
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    if (!plan.notes) plan.notes = {};
    var trimmed = (text || '').replace(/^\s+|\s+$/g, '');
    if (trimmed) {
      plan.notes[date] = trimmed;
    } else {
      delete plan.notes[date];
    }
    save('plan_' + tripId, plan);
    return { success: true };
  });
}

function savePlanDayDrives(tripId, date, drives) {
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    if (!plan.drives) plan.drives = {};
    if (drives && drives.length) plan.drives[date] = drives;
    else delete plan.drives[date];
    save('plan_' + tripId, plan);
    return { success: true };
  });
}

function savePlanDayActivities(tripId, date, activities) {
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    if (!plan.activities) plan.activities = {};
    if (activities && activities.length) plan.activities[date] = activities;
    else delete plan.activities[date];
    save('plan_' + tripId, plan);
    return { success: true };
  });
}

function savePlanDayOrder(tripId, date, order) {
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    if (!plan.orders) plan.orders = {};
    if (order && order.length) plan.orders[date] = order;
    else delete plan.orders[date];
    save('plan_' + tripId, plan);
    return { success: true };
  });
}

function savePlanPlaceMark(placeId, tripId, marked) {
  return _withPlanLock(function() {
    var plan = load('plan_' + tripId, { bank: [], assignments: {} });
    for (var i = 0; i < plan.bank.length; i++) {
      if (plan.bank[i].id === placeId) {
        if (marked) plan.bank[i].marked = true;
        else delete plan.bank[i].marked;
        break;
      }
    }
    save('plan_' + tripId, plan);
    return { success: true };
  });
}

// ---- JSON IMPORT & RE-RATE ----

// Builds a rate-lookup function for a set of currencies over a trip date range.
// One range API call per currency covers all in-trip dates; individual calls handle
// pre-trip bookings (flights, hotels booked months in advance).
function _buildRateFetcher(currencies, startDate, endDate) {
  var rangeMaps   = {};  // { 'EUR': { '2024-06-13': 3.821, ... } }
  var outOfRange  = {};  // { 'EUR|2024-05-06': { rate, rateDate } }

  if (startDate && endDate) {
    currencies.forEach(function(cur) {
      try {
        var url = 'https://api.frankfurter.app/' + startDate + '..' + endDate +
                  '?from=' + encodeURIComponent(cur) + '&to=ILS';
        var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
        if (resp.getResponseCode() === 200) {
          var parsed = JSON.parse(resp.getContentText());
          if (parsed.rates) {
            var map = {};
            Object.keys(parsed.rates).forEach(function(d) {
              if (parsed.rates[d] && parsed.rates[d]['ILS']) map[d] = parsed.rates[d]['ILS'];
            });
            if (Object.keys(map).length) rangeMaps[cur] = map;
          }
        }
      } catch(ex) { Logger.log('Range rate error ' + cur + ': ' + ex); }
    });
  }

  return function(cur, dateStr) {
    if (!cur || cur === 'ILS') return { rate: 1, rateDate: dateStr, rateSource: 'same' };

    var inRange = startDate && endDate && dateStr >= startDate && dateStr <= endDate;

    if (inRange && rangeMaps[cur]) {
      var map = rangeMaps[cur];
      var keys = Object.keys(map).sort();
      // Find rate for this date or nearest prior business day
      for (var i = keys.length - 1; i >= 0; i--) {
        if (keys[i] <= dateStr) return { rate: map[keys[i]], rateDate: keys[i], rateSource: 'historical' };
      }
    }

    // Out-of-range or missing range data: individual call, deduplicated by cache
    var cKey = cur + '|' + dateStr;
    if (outOfRange[cKey]) return outOfRange[cKey];
    var rr = getExchangeRate(cur, 'ILS', dateStr);
    var result = rr
      ? { rate: rr.rate, rateDate: rr.date, rateSource: 'historical' }
      : { rate: 1, rateDate: '', rateSource: 'unavailable' };
    outOfRange[cKey] = result;
    return result;
  };
}

function importFromJson(data) {
  if (!data || !data.expenses || !Array.isArray(data.expenses)) throw new Error('Invalid import file: missing expenses array');
  if (!data.title || !data.country) throw new Error('Invalid import file: missing title or country');

  var validTypes = ['Flight','Lodging','Car Rental','Insurance','Petrol','Toll Roads',
                    'Parking','Transportation','Meals','Souvenirs','Attractions','Phone','Other']
                    .concat(getSettings().customTypes || []);

  var startDate = data.startDate || '';
  var endDate   = data.endDate   || '';

  var currencies = [];
  data.expenses.forEach(function(e) {
    var cur = String(e.currency || 'ILS').trim().toUpperCase();
    if (cur !== 'ILS' && currencies.indexOf(cur) === -1) currencies.push(cur);
  });

  var getRate = _buildRateFetcher(currencies, startDate, endDate);

  var tripId = 'trip_' + uuid();
  var trip = {
    id: tripId,
    title: String(data.title).trim(),
    country: String(data.country).trim(),
    currency: String(data.currency || 'EUR').trim().toUpperCase(),
    startDate: startDate,
    endDate: endDate
  };
  var expenses = [];
  var importedCount = 0;
  var skipped = 0;

  data.expenses.forEach(function(e, idx) {
    var amount = parseFloat(e.amount);
    if (!amount || isNaN(amount)) { skipped++; return; }
    var dateVal = String(e.date || '').trim();
    if (!dateVal) { skipped++; return; }
    var expCur  = String(e.currency || 'ILS').trim().toUpperCase();
    var expType = validTypes.indexOf(e.type) !== -1 ? e.type : 'Other';

    var rateInfo  = getRate(expCur, dateVal);
    if (expCur !== 'ILS' && rateInfo.rateSource === 'unavailable') {
      throw new Error('Could not get the historical ' + expCur + ' to ILS rate for ' + dateVal + '. Import was not saved. Try again later.');
    }
    var amountILS = expCur === 'ILS' ? amount : Math.round(amount * rateInfo.rate * 100) / 100;

    expenses.push({
      id: 'e_' + Date.now() + '_' + idx,
      tripId: tripId,
      date: dateVal,
      expense: String(e.description || '').trim(),
      type: expType,
      amount: Math.round(amount * 100) / 100,
      currency: expCur,
      amountILS: amountILS,
      rate: rateInfo.rate,
      rateDate: rateInfo.rateDate,
      rateSource: rateInfo.rateSource,
      info2: '',
      info3: String(e.notes || '').trim(),
      createdAt: new Date().toISOString()
    });
    importedCount++;
  });

  return _withDataLock(function() {
    var trips = load('trips', []);
    trips.unshift(trip);
    save('exp_' + tripId, expenses);
    try { save('trips', trips); }
    catch(e) { removeStored('exp_' + tripId); throw e; }
    return { imported: importedCount, skipped: skipped, trips: trips };
  });
}

function rerateImportedExpenses(tripId) {
  var trips = getTrips();
  var trip = null;
  for (var i = 0; i < trips.length; i++) {
    if (trips[i].id === tripId) { trip = trips[i]; break; }
  }
  if (!trip) return { success: false, error: 'Trip not found' };

  var expenses = getExpenses(tripId);
  if (!expenses.length) return { success: true, updated: 0 };

  var currencies = [];
  expenses.forEach(function(e) {
    var cur = String(e.currency || 'ILS').trim().toUpperCase();
    if (cur !== 'ILS' && currencies.indexOf(cur) === -1) currencies.push(cur);
  });

  var getRate = _buildRateFetcher(currencies, trip.startDate || '', trip.endDate || '');
  var rateUpdates = {}, unavailableIds = {}, originalById = {};

  expenses.forEach(function(e) {
    var cur = String(e.currency || 'ILS').trim().toUpperCase();
    originalById[e.id] = e;
    if (cur === 'ILS' || e.rateSource === 'manual') return;
    var rateInfo  = getRate(cur, e.date);
    if (rateInfo.rateSource === 'unavailable') { unavailableIds[e.id] = true; return; }
    rateUpdates[e.id] = {
      amount: e.amount, currency: cur, date: e.date, rateInfo: rateInfo
    };
  });

  return _withDataLock(function() {
    var currentExpenses = getExpenses(tripId);
    var updated = 0, unavailable = 0;
    currentExpenses.forEach(function(e) {
      var cur = String(e.currency || 'ILS').trim().toUpperCase();
      var update = rateUpdates[e.id];
      var original = originalById[e.id];
      var unchanged = original && e.amount === original.amount && cur === String(original.currency || 'ILS').trim().toUpperCase() && e.date === original.date;
      if (unavailableIds[e.id] && unchanged) unavailable++;
      if (!update || !unchanged || e.rateSource === 'manual') return;
      e.amountILS = Math.round(e.amount * update.rateInfo.rate * 100) / 100;
      e.rate = update.rateInfo.rate;
      e.rateDate = update.rateInfo.rateDate;
      e.rateSource = update.rateInfo.rateSource;
      updated++;
    });
    if (updated) save('exp_' + tripId, currentExpenses);
    return { success: true, updated: updated, unavailable: unavailable };
  });
}

// ---- COUNTRY → CURRENCY ----

function getCountryCurrency(country) {
  var map = {
    'france':'EUR','germany':'EUR','italy':'EUR','spain':'EUR','portugal':'EUR',
    'netherlands':'EUR','belgium':'EUR','austria':'EUR','greece':'EUR','finland':'EUR',
    'ireland':'EUR','luxembourg':'EUR','malta':'EUR','slovakia':'EUR','slovenia':'EUR',
    'estonia':'EUR','latvia':'EUR','lithuania':'EUR','croatia':'EUR','cyprus':'EUR',
    'united states':'USD','usa':'USD','us':'USD',
    'united kingdom':'GBP','uk':'GBP','england':'GBP','scotland':'GBP','wales':'GBP',
    'israel':'ILS',
    'japan':'JPY','thailand':'THB','switzerland':'CHF','norway':'NOK','sweden':'SEK',
    'denmark':'DKK','poland':'PLN','czech republic':'CZK','czechia':'CZK',
    'hungary':'HUF','romania':'RON','bulgaria':'BGN','australia':'AUD',
    'canada':'CAD','new zealand':'NZD','singapore':'SGD','hong kong':'HKD',
    'china':'CNY','india':'INR','south korea':'KRW','mexico':'MXN',
    'brazil':'BRL','turkey':'TRY','south africa':'ZAR','indonesia':'IDR',
    'malaysia':'MYR','philippines':'PHP','iceland':'ISK',
    'uae':'AED','qatar':'QAR','saudi arabia':'SAR','kuwait':'KWD',
    'bahrain':'BHD','oman':'OMR','jordan':'JOD','egypt':'EGP'
  };
  return map[(country || '').toLowerCase().trim()] || 'EUR';
}
