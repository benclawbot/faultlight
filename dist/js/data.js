// Faultlight · The Fold. One catalogue, two different geographical questions.
const FIRST_YEAR = 1976;
const LAST_YEAR = 2025;
const BASE_MAG = 5.5;
const SCHEMA = ['epochMs', 'longitude', 'latitude', 'depthKm', 'mag', 'id', 'place'];
const EARTH_KM = 6371.0088; // IUGG mean radius, spherical great-circle distances
const RAD = Math.PI / 180;
const YEAR_START = Array.from({ length: LAST_YEAR - FIRST_YEAR + 2 },
  (_, i) => Date.UTC(FIRST_YEAR + i, 0, 1));

function transect(label, a, b) {
  return Object.freeze({ label, a: Object.freeze(a), b: Object.freeze(b), widthKm: 400 });
}

export const CUTS = Object.freeze({
  tonga: transect('Tonga', [-171.2, -20.8], [177.8, -19]),
  japan: transect('Japan', [146.8, 37.5], [129.7, 42.6]),
  andes: transect('Andes', [-73.2, -20.2], [-61.5, -19.2])
});

// This inclusive rectangle crosses the antimeridian. It is NOT the Tonga transect.
export function inFijiTongaWindow({ lon, lat }) {
  return lat >= -27 && lat <= -12 && (lon >= 174 || lon <= -170);
}

async function readLocal(name, signal) {
  const response = await fetch(new URL('../data/' + name, import.meta.url), { signal });
  if (!response.ok) throw new Error(name + ': HTTP ' + response.status);
  try {
    return await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(name + ': invalid JSON', { cause: error });
  }
}

function checkCatalogue(meta) {
  const shards = meta?.shards;
  if (meta?.range?.[0] !== FIRST_YEAR || meta?.range?.[1] !== LAST_YEAR ||
      meta?.minMagnitude !== BASE_MAG || !Number.isSafeInteger(meta?.eventCount) ||
      meta.eventCount <= 0 || !Array.isArray(meta.schema) ||
      meta.schema.length !== SCHEMA.length || !SCHEMA.every((key, i) => meta.schema[i] === key) ||
      !Array.isArray(shards) || !shards.length || new Set(shards).size !== shards.length ||
      !shards.every(name => typeof name === 'string' && /^events-\d+\.json$/.test(name))) {
    throw new Error('catalog.json: incompatible catalogue');
  }
}

function checkLand(land) {
  const validPosition = p => Array.isArray(p) && Number.isFinite(p[0]) && Math.abs(p[0]) <= 180 &&
    Number.isFinite(p[1]) && Math.abs(p[1]) <= 90;
  const validPolygon = polygon => Array.isArray(polygon) && polygon.length &&
    polygon.every(ring => Array.isArray(ring) && ring.length >= 4 && ring.every(validPosition));
  if (land?.type !== 'FeatureCollection' || !Array.isArray(land.features) || !land.features.length ||
      !land.features.every(feature => {
        const geometry = feature?.geometry;
        if (geometry?.type === 'Polygon') return validPolygon(geometry.coordinates);
        return geometry?.type === 'MultiPolygon' && Array.isArray(geometry.coordinates) &&
          geometry.coordinates.length && geometry.coordinates.every(validPolygon);
      })) {
    throw new Error('land.geojson: invalid coastlines');
  }
  return land;
}

function unpack(groups, meta) {
  const events = [];
  const seen = new Set();
  for (let i = 0; i < groups.length; i++) {
    const rows = groups[i];
    if (!Array.isArray(rows)) throw new Error(meta.shards[i] + ': invalid shard');
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== SCHEMA.length) {
        throw new Error(meta.shards[i] + ': invalid event schema');
      }
      const [ms, lon, lat, depth, mag, id, place] = row;
      if (!Number.isSafeInteger(ms) || ms < YEAR_START[0] || ms >= YEAR_START.at(-1) ||
          !Number.isFinite(lon) || Math.abs(lon) > 180 || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
          !Number.isFinite(depth) || !Number.isFinite(mag) || mag < BASE_MAG ||
          typeof id !== 'string' || !id || seen.has(id) || typeof place !== 'string') {
        throw new Error(meta.shards[i] + ': invalid or duplicate event');
      }
      seen.add(id);
      // USGS can report a signed shallow depth; never round or clamp a measurement.
      events.push({ id, ms, lon, lat, depth, mag, place });
    }
  }
  if (events.length !== meta.eventCount) throw new Error('Incomplete earthquake catalogue');
  return events;
}

// Never show a partial catalogue as a scientific result. On rejection callers may retry.
export async function loadData(onProgress, onValidate) {
  const controller = new AbortController();
  const { signal } = controller;
  const timeout = setTimeout(() => controller.abort(new Error('Catalogue download timed out')), 30000);
  try {
    const meta = await readLocal('catalog.json', signal);
    checkCatalogue(meta);
    const count = meta.shards.length;
    let loaded = 0;
    const report = () => {
      if (typeof onProgress === 'function' && !signal.aborted) onProgress(loaded, count);
    };
    report();
    const [land, groups] = await Promise.all([
      readLocal('land.geojson', signal).then(checkLand),
      Promise.all(meta.shards.map(async name => {
        const rows = await readLocal(name, signal);
        loaded++;
        report();
        return rows;
      }))
    ]);
    if (typeof onValidate === 'function') await onValidate(count);
    if (signal.aborted) throw signal.reason;
    // Promise.all preserves manifest order regardless of the network completion order.
    return { events: unpack(groups, meta), land };
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function filterEvents(events, state = {}) {
  const { years = [FIRST_YEAR, LAST_YEAR], minMag = BASE_MAG, depth = 'all' } = state;
  const from = Date.UTC(Number(years[0]), 0, 1);
  const until = Date.UTC(Number(years[1]) + 1, 0, 1);
  return events.filter(e => e.ms >= from && e.ms < until && e.mag >= minMag && (
    depth === 'all' ||
    (depth === 'shallow' && e.depth < 70) ||
    (depth === 'intermediate' && e.depth >= 70 && e.depth < 300) ||
    (depth === 'deep' && e.depth >= 300)
  ));
}

export function summarize(events) {
  const yearCounts = {};
  for (let y = FIRST_YEAR; y <= LAST_YEAR; y++) yearCounts[y] = 0;
  let deep = 0, windowDeep = 0;
  const date = new Date(0);
  for (const e of events) {
    date.setTime(e.ms);
    const year = date.getUTCFullYear();
    if (year >= FIRST_YEAR && year <= LAST_YEAR) yearCounts[year]++;
    if (e.depth >= 300) {
      deep++;
      if (inFijiTongaWindow(e)) windowDeep++;
    }
  }
  return { total: events.length, deep, windowDeep, yearCounts };
}

function unit([lon, lat]) {
  const phi = lat * RAD, lambda = lon * RAD;
  return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]
];

// Surface projection onto the shorter great-circle arc A→B, perpendicular end caps.
// The unit normal points left of the course. Cartesian geometry avoids a ±180° seam.
export function section(events, cut) {
  if (!Number.isFinite(cut?.widthKm) || cut.widthKm < 0 ||
      ![cut.a, cut.b].every(p => Array.isArray(p) && p.length === 2 &&
        p.every(Number.isFinite) && Math.abs(p[1]) <= 90)) {
    throw new RangeError('Invalid transect');
  }
  const a = unit(cut.a), b = unit(cut.b);
  const axis = cross(a, b);
  const sine = Math.hypot(...axis);
  if (sine < 1e-12) throw new RangeError('Transect endpoints must be distinct and not antipodal');
  const normal = axis.map(x => x / sine);
  const tangent = cross(normal, a);
  const lengthKm = EARTH_KM * Math.atan2(sine, dot(a, b));
  const halfWidth = cut.widthKm / 2;
  const epsilon = 1e-8; // km, for round-off at the four inclusive boundaries
  const limit = Math.sin(Math.min(Math.PI / 2, (halfWidth + epsilon) / EARTH_KM));
  const points = [];
  for (const event of events) {
    const phi = event.lat * RAD, lambda = event.lon * RAD, c = Math.cos(phi);
    const x = c * Math.cos(lambda), y = c * Math.sin(lambda), z = Math.sin(phi);
    const side = x * normal[0] + y * normal[1] + z * normal[2];
    if (Math.abs(side) > limit) continue;
    const km = EARTH_KM * Math.atan2(
      x * tangent[0] + y * tangent[1] + z * tangent[2],
      x * a[0] + y * a[1] + z * a[2]
    );
    if (km < -epsilon || km > lengthKm + epsilon) continue;
    const offsetKm = Math.asin(side) * EARTH_KM;
    points.push({ event, km: Math.max(0, Math.min(lengthKm, km)), offsetKm });
  }
  points.sort((p, q) => p.km - q.km ||
    (p.event.id < q.event.id ? -1 : p.event.id > q.event.id ? 1 : 0));
  return { lengthKm, points };
}
