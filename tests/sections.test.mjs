import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeTransect, sampleSection, transects} from '../dist/sections.js';
const load = file => JSON.parse(readFileSync(new URL('../dist/data/' + file, import.meta.url), 'utf8'));
const rows = load('catalog.json').shards.flatMap(load);
const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) < eps, actual + ' ≠ ' + expected);

test('section is bounded by perpendiculars through both ends and ± half its full width', () => {
  const t = makeTransect({from:[0,0],to:[10,0],widthKm:400});
  const degree = 6371.0088 * Math.PI / 180;
  close(t.lengthKm, 10 * degree);
  close(t.project(5, 0).xKm, 5 * degree);
  close(t.project(5,-1).crossKm, -degree);
  close(t.project(0, 200 / degree).crossKm, 200);
  close(t.project(10, -200 / degree).xKm, t.lengthKm);
  for (const pair of [[-.001,0],[10.001,0],[5,200.01/degree],[5,-200.01/degree],[5,NaN],[180,0]]) {
    assert.equal(t.project(...pair), null);
  }
  assert.throws(() => makeTransect({from:[0,0],to:[0,0],widthKm:10}), RangeError);
  assert.throws(() => makeTransect({from:[0,0],to:[180,0],widthKm:10}), RangeError);
});

test('a short arc crossing the date line stays short and has no Greenwich artifact', () => {
  const t = makeTransect({from:[179,0],to:[-179,0],widthKm:400});
  close(t.lengthKm, 222.39016, .0001);
  close(t.project(180,0).xKm, t.lengthKm / 2);
  close(t.project(-180,0).xKm, t.lengthKm / 2);
  assert.equal(t.project(0,0),null);
  assert.ok(t.project(179.5,0).xKm < t.project(-179.5,0).xKm);
});

test('every preset has a spherical midpoint and reproduces the published depth bands', () => {
  const expected = {tonga:[294,112,361,700,8.2], japan:[415,17,25,588,9.1], andes:[70,86,8,608,8.2]};
  for (const t of transects) {
    close(t.project(...t.center).xKm,t.lengthKm / 2);
    close(t.project(...t.center).crossKm,0);
    const section = sampleSection(rows,t);
    const z = section.map(({row}) => row[3]);
    assert.deepEqual([
      z.filter(d => d < 70).length, z.filter(d => d >= 70 && d < 300).length,
      z.filter(d => d >= 300).length, Math.max(...z), Math.max(...section.map(({row}) => row[4]))
    ], expected[t.id], t.name);
    assert.ok(section.every((p,i) => Math.abs(p.crossKm) <= 200 && p.xKm >= 0 && p.xKm <= t.lengthKm && (!i || p.xKm >= section[i-1].xKm)));
  }
});

test('catalog filtering and raw-row identity survive projection and sorting', () => {
  const tonga = transects.find(t => t.id === 'tonga');
  const fiji = rows.find(row => row[5] === 'usp0002m15');
  const pts = sampleSection(rows.filter(row => row[3] >= 700), tonga);
  assert.equal(pts.length, 1);
  assert.equal(pts[0].row, fiji);
  assert.deepEqual(sampleSection([], tonga), []);
});

test('swapping endpoints reverses distances and cross-track signs, preserving all records', () => {
  for (const t of transects) {
    const reversed = makeTransect({...t, from:t.to,to:t.from});
    const pts = sampleSection(rows,t);
    const rev = new Map(sampleSection(rows,reversed).map(p => [p.row[5],p]));
    assert.equal(pts.length,rev.size);
    for(const p of pts){
      const q = rev.get(p.row[5]);
      close(p.xKm + q.xKm,t.lengthKm);
      close(p.crossKm,-q.crossKm);
    }
  }
});
