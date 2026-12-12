// Exercise the shipping ES module and real catalogue, without external HTTP requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  CUTS, filterEvents, inFijiTongaWindow, loadData, section, summarize
} from '../dist/js/data.js';

const dataDir = new URL('../dist/data/', import.meta.url);
const json = data => new Response(JSON.stringify(data));
const manifest = JSON.parse(await readFile(new URL('catalog.json', dataDir), 'utf8'));
const firstChunk = JSON.parse(await readFile(new URL(manifest.shards[0], dataDir), 'utf8'));

function localFiles(t, overrides = {}) {
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    assert.equal(new URL('.', url).href, dataDir.href, 'Only local data URLs');
    const name = url.pathname.split('/').at(-1);
    if (Object.hasOwn(overrides, name)) return overrides[name]();
    return new Response(await readFile(url, { signal }));
  });
}

function close(actual, expected, precision = 1e-6) {
  assert.ok(Math.abs(actual - expected) < precision, actual + ' ≠ ' + expected);
}

test('the bundled snapshot loads in manifest order, preserves identity and reproduces the finding', async t => {
  localFiles(t, {
    // Deliberately deliver an early shard late, to catch unstable array/selection order.
    'events-01.json': async () => {
      await new Promise(resolve => setTimeout(resolve, 15));
      return json(firstChunk);
    }
  });
  const progress = [];
  const { events, land } = await loadData((n, count) => progress.push([n, count]));
  assert.deepEqual(progress, Array.from({ length: 15 }, (_, i) => [i, 14]));
  assert.equal(land.type, 'FeatureCollection');
  assert.equal(land.features.length, 1024);
  assert.equal(events.length, 23562);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  assert.ok(events.every((e, i) => i === 0 || events[i - 1].ms <= e.ms));
  assert.deepEqual(events[0], {
    id: 'usp0000e7f', ms: 189307779600, lon: -177.638, lat: -28.611,
    depth: 59, mag: 6.2, place: 'Kermadec Islands region'
  });
  assert.equal(events.at(-1).id, 'us7000rlq3');
  assert.equal(events.filter(e => e.depth < 0).length, 5);
  assert.equal(events.filter(e => e.depth === 0).length, 6);
  assert.equal(events.find(e => e.depth === 700).id, 'usp0002m15');
  assert.deepEqual(['shallow', 'intermediate', 'deep'].map(depth =>
    filterEvents(events, { depth }).length), [18831, 3306, 1425]);
  assert.equal(filterEvents(events, { minMag: 9.1 }).length, 2);
  const { total, deep, windowDeep, yearCounts } = summarize(events);
  assert.deepEqual([total, deep, windowDeep], [23562, 1425, 759]);
  assert.equal(Object.keys(yearCounts).length, 50);
  assert.deepEqual([yearCounts[1976], yearCounts[2011], yearCounts[2025]], [450, 714, 514]);
  assert.equal(Object.values(yearCounts).reduce((a, b) => a + b, 0), total);
  const byId = new Map(events.map(e => [e.id, e]));
  for (const [id, count, deepCount, distance] of [
    ['tonga', 767, 361, 1167.128348],
    ['japan', 457, 25, 1558.596672],
    ['andes', 164, 8, 1229.610460]
  ]) {
    const { lengthKm, points } = section(events, CUTS[id]);
    close(lengthKm, distance);
    assert.equal(points.length, count);
    assert.equal(points.filter(p => p.event.depth >= 300).length, deepCount);
    assert.ok(points.every((p, i) => p.km >= 0 && p.km <= lengthKm &&
      (!i || points[i - 1].km <= p.km) && Math.abs(p.offsetKm) <= 200 &&
      byId.get(p.event.id) === p.event));
    const onlyDeep = section(filterEvents(events, { depth: 'deep' }), CUTS[id]);
    assert.deepEqual(onlyDeep.points, points.filter(p => p.event.depth >= 300));
  }
});

test('Fiji–Tonga window includes all four edges and both sides of 180°', () => {
  const check = (lon, lat) => inFijiTongaWindow({ lon, lat });
  for (const lon of [174, 179, 180, -180, -177, -170]) {
    assert.ok(check(lon, -27) && check(lon, -12));
    assert.ok(!check(lon, -27.001) && !check(lon, -11.999));
  }
  for (const lon of [-169.999, 0, 173.999]) assert.ok(!check(lon, -20));
});

test('filters include exact UTC years, magnitude and depth boundaries; no result stays empty', () => {
  const base = { ms: Date.UTC(2019, 0, 1), lon: -175, lat: -20, mag: 6 };
  const events = [-1, 0, 69.999, 70, 299.999, 300].map((depth, i) => ({
    ...base, id: 'id-' + i, depth
  }));
  events.unshift({ ...events[0], ms: base.ms - 1, id: 'previous' });
  events.push({ ...events[0], ms: Date.UTC(2020, 0, 1) - 1, id: 'last', depth: 450 });
  events.push({ ...events[0], ms: Date.UTC(2020, 0, 1), id: 'next' });
  const selected = filterEvents(events, { years: [2019, 2019], minMag: 6 });
  assert.equal(selected.length, 7);
  assert.equal(selected[0], events[1]);
  assert.equal(selected.at(-1).id, 'last');
  assert.deepEqual(['shallow', 'intermediate', 'deep'].map(depth =>
    filterEvents(selected, { depth }).length), [3, 2, 2]);
  const stats = summarize(selected);
  assert.deepEqual([stats.windowDeep, stats.yearCounts[2019], stats.yearCounts[2020]], [2, 7, 0]);
  const empty = filterEvents(events, { minMag: 6.1 });
  assert.equal(empty.length, 0);
  const { total, deep, windowDeep, yearCounts } = summarize(empty);
  assert.deepEqual([total, deep, windowDeep], [0, 0, 0]);
  assert.deepEqual(Object.values(yearCounts), new Array(50).fill(0));
  assert.equal(section(empty, CUTS.andes).points.length, 0);
});

test('dateline profile has perpendicular end caps, ±200 km limits and reversible orientation', () => {
  const cut = { a: [170, 0], b: [-170, 0], widthKm: 400 };
  const deg = 6371.0088 * Math.PI / 180;
  const events = [
    ['a', 170, 0], ['b', -170, 0], ['center', 180, 0],
    ['north', 178, 200 / deg], ['south', -178, -200 / deg],
    ['too far', -178, -200.01 / deg], ['before', 169.9999, 0], ['after', -169.9999, 0],
    ['far side', 0, 0]
  ].map(([id, lon, lat]) => ({ id, lon, lat }));
  const { lengthKm, points } = section(events, cut);
  close(lengthKm, 20 * deg);
  assert.deepEqual(points.map(p => p.event.id), ['a', 'north', 'center', 'south', 'b']);
  close(points[1].offsetKm, 200);
  close(points[2].km, lengthKm / 2);
  close(points[3].offsetKm, -200);
  const backwards = section(events, { ...cut, a: cut.b, b: cut.a }).points.reverse();
  points.forEach((p, i) => {
    assert.equal(backwards[i].event, p.event);
    close(backwards[i].km, lengthKm - p.km);
    close(backwards[i].offsetKm, -p.offsetKm);
  });
  assert.deepEqual(section(events, { ...cut, widthKm: 0 }).points.map(p => p.event.id),
    ['a', 'center', 'b']);
  for (const b of [[170, 0], [-10, 0]]) {
    assert.throws(() => section(events, { ...cut, b }), RangeError);
  }
});

test('no incomplete or invalid result is exposed; a fresh retry works', async t => {
  const overrides = {};
  localFiles(t, overrides);
  for (const [name, replacement, expected] of [
    ['catalog.json', () => json({ ...manifest, shards: ['../elsewhere.json'] }), /incompatible/],
    ['land.geojson', () => json({ type: 'FeatureCollection', features: [] }), /coastlines/],
    ['events-02.json', () => new Response('', { status: 503 }), /events-02.json: HTTP 503/],
    ['events-03.json', () => new Response('not json'), /invalid JSON/],
    ['events-01.json', () => json(firstChunk.slice(1)), /Incomplete/],
    ['events-01.json', () => json([firstChunk[0], ...firstChunk]), /duplicate/],
    ['events-01.json', () => json([[...firstChunk[0].slice(0, 3), null, ...firstChunk[0].slice(4)]]), /invalid/]
  ]) {
    overrides[name] = replacement;
    await assert.rejects(loadData(), expected);
    delete overrides[name];
  }
  assert.equal((await loadData()).events.length, 23562);
});
