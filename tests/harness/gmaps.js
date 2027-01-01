// A stand-in for the Google Maps JavaScript library (see docs/AcceptanceCriteria.md A3).
// It draws nothing: it records maps, pins, route lines, details panels and framing,
// and lets a test click a pin or the map like a user would.
'use strict';

function makeGoogleMaps(opts = {}) {
  const log = { maps: [], markers: [], polylines: [], infoWindows: [], placeQueries: [] };
  const places = opts.places || {}; // { photoFor: name => url|null, details: { placeId: {...} } }

  class LatLng {
    constructor(lat, lng) { this._lat = Number(lat); this._lng = Number(lng); }
    lat() { return this._lat; }
    lng() { return this._lng; }
    toJSON() { return { lat: this._lat, lng: this._lng }; }
  }
  const toLatLng = p => (p instanceof LatLng ? p : p && new LatLng(typeof p.lat === 'function' ? p.lat() : p.lat, typeof p.lng === 'function' ? p.lng() : p.lng));

  // Listener support shared by maps, pins and panels.
  function listenable(obj) {
    obj._listeners = {};
    obj.addListener = (name, fn) => {
      (obj._listeners[name] = obj._listeners[name] || []).push(fn);
      return { remove() { obj._listeners[name] = (obj._listeners[name] || []).filter(f => f !== fn); } };
    };
    return obj;
  }
  function fire(obj, name, ...args) {
    ((obj && obj._listeners && obj._listeners[name]) || []).slice().forEach(fn => fn(...args));
  }

  class LatLngBounds {
    constructor() { this.points = []; }
    extend(p) { this.points.push(toLatLng(p)); return this; }
    isEmpty() { return !this.points.length; }
    getNorthEast() { return new LatLng(Math.max(...this.points.map(p => p.lat())), Math.max(...this.points.map(p => p.lng()))); }
    getSouthWest() { return new LatLng(Math.min(...this.points.map(p => p.lat())), Math.min(...this.points.map(p => p.lng()))); }
    getCenter() { const ne = this.getNorthEast(), sw = this.getSouthWest(); return new LatLng((ne.lat() + sw.lat()) / 2, (ne.lng() + sw.lng()) / 2); }
    contains(p) { p = toLatLng(p); const ne = this.getNorthEast(), sw = this.getSouthWest(); return p.lat() <= ne.lat() && p.lat() >= sw.lat() && p.lng() <= ne.lng() && p.lng() >= sw.lng(); }
  }

  class GMap {
    constructor(div, o = {}) {
      listenable(this);
      this.div = div; this.opts = o; this.fits = [];
      this.center = toLatLng(o.center || { lat: 0, lng: 0 }); this.zoom = o.zoom == null ? 2 : o.zoom;
      log.maps.push(this);
    }
    getDiv() { return this.div; }
    setCenter(c) { this.center = toLatLng(c); }
    panTo(c) { this.center = toLatLng(c); }
    panBy() {}
    getCenter() { return this.center; }
    setZoom(z) { this.zoom = z; }
    getZoom() { return this.zoom; }
    getBounds() { const b = new LatLngBounds(); b.extend({ lat: this.center.lat() - 1, lng: this.center.lng() - 1 }); b.extend({ lat: this.center.lat() + 1, lng: this.center.lng() + 1 }); return b; }
    // Fitting a single point zooms in to street level or closer, as Google does,
    // so the app's "no closer than street level" rule can be seen working.
    fitBounds(bounds, padding) {
      this.fits.push({ points: bounds.points.map(p => p.toJSON()), padding: padding === undefined ? null : JSON.parse(JSON.stringify(padding)) });
      this.center = bounds.getCenter();
      const ne = bounds.getNorthEast(), sw = bounds.getSouthWest();
      const span = Math.max(ne.lat() - sw.lat(), ne.lng() - sw.lng());
      this.zoom = span < 0.001 ? 19 : span < 0.05 ? 15 : span < 1 ? 11 : span < 5 ? 7 : 5;
      setTimeout(() => fire(this, 'bounds_changed'), 0);
    }
    // Test helper: a tap on the map at a location.
    tap(lat, lng, extra = {}) { fire(this, 'click', Object.assign({ latLng: new LatLng(lat, lng), stop() {} }, extra)); }
  }

  class Marker {
    constructor(o = {}) {
      listenable(this);
      Object.assign(this, { position: toLatLng(o.position), map: o.map || null, icon: o.icon || null, label: o.label || null, title: o.title || '', draggable: !!o.draggable, zIndex: null });
      log.markers.push(this);
    }
    setMap(m) { this.map = m; }
    getMap() { return this.map; }
    setIcon(i) { this.icon = i; }
    setLabel(l) { this.label = l; }
    setZIndex(z) { this.zIndex = z; }
    setPosition(p) { this.position = toLatLng(p); }
    getPosition() { return this.position; }
    setAnimation() {}
    // Test helper: a tap on this pin.
    tap(domEvent) { fire(this, 'click', { domEvent: domEvent || { clientX: 100, clientY: 100 } }); }
  }

  class Polyline {
    constructor(o = {}) { this.path = Array.from(o.path || [], toLatLng); this.map = o.map || null; log.polylines.push(this); }
    setMap(m) { this.map = m; }
  }

  class InfoWindow {
    constructor(o = {}) { listenable(this); this.opts = o; this.content = ''; this.isOpen = false; this.anchor = null; log.infoWindows.push(this); }
    setContent(c) { this.content = c; }
    open(map, anchor) { this.isOpen = true; this.map = map; this.anchor = anchor || null; }
    close() { this.isOpen = false; }
  }

  const Status = { OK: 'OK', ZERO_RESULTS: 'ZERO_RESULTS', NOT_FOUND: 'NOT_FOUND' };
  const photo = url => ({ getUrl: () => url });

  class PlacesService {
    findPlaceFromQuery(req, cb) {
      log.placeQueries.push(req);
      const url = places.photoFor ? places.photoFor(req.query) : null;
      setTimeout(() => cb([{ name: req.query, photos: url ? [photo(url)] : [] }], Status.OK), 0);
    }
    nearbySearch(req, cb) { setTimeout(() => cb(places.nearby || [], (places.nearby || []).length ? Status.OK : Status.ZERO_RESULTS), 0); }
    textSearch(req, cb) { setTimeout(() => cb([], Status.ZERO_RESULTS), 0); }
    getDetails(req, cb) {
      const d = (places.details || {})[req.placeId];
      setTimeout(() => {
        if (!d) { cb(null, Status.NOT_FOUND); return; }
        cb(Object.assign({}, d, {
          geometry: { location: new LatLng(d.lat, d.lng) },
          photos: d.photoUrl ? [photo(d.photoUrl)] : [],
        }), Status.OK);
      }, 0);
    }
  }
  class AutocompleteService { getPlacePredictions(req, cb) { setTimeout(() => cb([], Status.ZERO_RESULTS), 0); } }
  class AutocompleteSessionToken {}

  const maps = {
    Map: GMap, Marker, Polyline, InfoWindow, LatLng, LatLngBounds,
    SymbolPath: { CIRCLE: 0 },
    Animation: { BOUNCE: 1, DROP: 2 },
    event: {
      addListener: (obj, name, fn) => obj.addListener(name, fn),
      addListenerOnce(obj, name, fn) { const h = obj.addListener(name, (...a) => { h.remove(); fn(...a); }); return h; },
      trigger: (obj, name, ...args) => fire(obj, name, ...args),
      clearListeners(obj, name) { if (obj && obj._listeners) obj._listeners[name] = []; },
    },
    places: { PlacesService, AutocompleteService, AutocompleteSessionToken, PlacesServiceStatus: Status },
  };
  // Pins and route lines currently shown on a given map.
  log.pinsOn = map => log.markers.filter(m => m.map === map);
  log.linesOn = map => log.polylines.filter(p => p.map === map);
  return { maps, log };
}

module.exports = { makeGoogleMaps };
