// Run from the assembled project with: node --test tests/integration.test.mjs
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadData } from '../dist/js/data.js';
import { initialView, nextView, startApp } from '../dist/archive/js/main.js';

let data, atlas;
const tohoku = 'official20110311054624120_30';
const sum = counts => Object.values(counts).reduce((x, y) => x + y, 0);

before(async () => {
  // Exercise the actual reader and every shipped shard; no network or live catalogue.
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async url => {
      assert.equal(url.protocol, 'file:');
      return new Response(await readFile(url));
    };
    data = await loadData();
    atlas = initialView(data);
  } finally {
    globalThis.fetch = original;
  }
});

test('fits the full historical catalogue without confusing the Tonga cut and window', () => {
  assert.deepEqual(atlas.state, {
    cutId: 'tonga', fold: 0, years: [1976, 2025], minMag: 5.5, depth: 'all', selectedId: null
  });
  const { total, deep, windowDeep, yearCounts } = atlas.stats;
  assert.deepEqual([total, deep, windowDeep], [23562, 1425, 759]);
  assert.equal(atlas.filtered.length, total);
  assert.equal(sum(yearCounts), total);
  assert.deepEqual(Object.keys(yearCounts), Array.from({length: 50}, (_, i) => String(1976 + i)));
  assert.equal(atlas.section.points.length, 767);
  assert.notEqual(atlas.section.points.filter(p => p.event.depth >= 300).length, windowDeep);
});

test('selection and cached geometry survive a round-trip fold, even outside the cut', () => {
  let vm = nextView(atlas, {selectedId: tohoku});
  assert.ok(!vm.section.points.some(p => p.event.id === tohoku));
  for (let frame = 0; frame <= 120; frame++) {
    const fold = 1 - Math.abs(60 - frame) / 60;
    vm = nextView(vm, {fold, years: [1976, 2025], selectedId: undefined});
    assert.equal(vm.state.fold, fold);
    assert.equal(vm.state.selectedId, tohoku);
    for (const key of ['stats', 'yearCounts', 'timelineEvents', 'filtered', 'section', 'cut']) {
      assert.equal(vm[key], atlas[key], key);
    }
  }
  const japan = nextView(vm, {cutId: 'japan'});
  assert.equal(japan.filtered, vm.filtered);
  assert.notEqual(japan.section, vm.section);
  assert.equal(japan.section.points.length, 457);
  const point = japan.section.points.find(p => p.event.id === tohoku);
  assert.equal(point.event, vm.events.find(e => e.id === tohoku));
  assert.equal(nextView(japan, {cutId: 'andes'}).section.points.length, 164);
  assert.equal(nextView(japan, {selectedId: null}).state.selectedId, null);
});

test('only meaningful changes redraw; invalid updates cannot erase the current selection', () => {
  const vm = nextView(atlas, {selectedId: tohoku, fold: 0.45});
  for (const patch of [
    null, {}, {fold: NaN}, {fold: null}, {fold: Infinity}, {years: [1999, NaN]},
    {years: ['1980', 1985]}, {years: [1976]}, {years: [1970, 2026]},
    {minMag: null}, {minMag: 0}, {minMag: 6.25}, {minMag: Infinity},
    {cutId: '__proto__'}, {cutId: 'constructor'}, {depth: 'unknown'},
    {selectedId: undefined}, {selectedId: 'made-up'}, {selectedId: tohoku},
    {selectedId: 0}, {depth: 'all', years: [1976, 2025]}
  ]) assert.equal(nextView(vm, patch), vm);
  assert.equal(nextView(vm, {fold: -2}).state.fold, 0);
  assert.equal(nextView(vm, {fold: 2}).state.fold, 1);
  assert.deepEqual(nextView(vm, {years: [2026, 2001]}).state.years, [2001, 2025]);
});

test('year brushing and filtering agree with the source while the headline stays fixed', () => {
  const vm = nextView(atlas, {minMag: 9, depth: 'shallow', selectedId: tohoku});
  assert.equal(vm.filtered.length, 2);
  assert.equal(vm.yearCounts[2004], 1);
  assert.equal(vm.yearCounts[2011], 1);
  const one = nextView(vm, {years: [2011, 2011]});
  assert.equal(one.yearCounts, vm.yearCounts);
  assert.equal(one.timelineEvents, vm.timelineEvents);
  assert.deepEqual(one.filtered.map(e => e.id), [tohoku]);
  assert.equal(one.state.selectedId, tohoku);
  const empty = nextView(one, {depth: 'deep'});
  assert.equal(empty.filtered.length, 0);
  assert.equal(empty.section.points.length, 0);
  assert.equal(sum(empty.yearCounts), 0);
  assert.equal(empty.state.selectedId, null);
  assert.equal(empty.stats, atlas.stats);
  const restored = nextView(empty, {depth: 'all', minMag: 5.5, years: [1976, 2025]});
  assert.equal(restored.state.selectedId, null);
  assert.equal(restored.yearCounts, atlas.stats.yearCounts);
  assert.equal(restored.filtered.length, 23562);
});

test('every cut is recomputed against the active filters, not the original catalogue', () => {
  for (const depth of ['shallow', 'intermediate', 'deep']) {
    const vm = nextView(atlas, {depth, minMag: 6, years: [1999, 2013]});
    const eligible = atlas.events.filter(e => e.mag >= 6 &&
      (e.depth < 70 ? 'shallow' : e.depth < 300 ? 'intermediate' : 'deep') === depth);
    const active = eligible.filter(e => e.ms >= Date.UTC(1999,0) && e.ms < Date.UTC(2014,0));
    assert.equal(sum(vm.yearCounts), eligible.length);
    assert.deepEqual(vm.filtered, active);
    const included = new Set(active);
    for (const cutId of ['tonga', 'japan', 'andes']) {
      const current = nextView(vm, {cutId});
      assert.ok(current.section.points.every(p => included.has(p.event)));
      assert.equal(current.filtered, vm.filtered);
      assert.equal(current.yearCounts, vm.yearCounts);
    }
  }
});

function fixture() {
  const status = {
    dataset: {}, setAttribute(name, value) { this[name] = value; },
    append(button) { this.button = button; }
  };
  const nodes = {status, controls: {}, scene: {}};
  const root = {
    getElementById: id => nodes[id],
    createElement: tag => ({tag, addEventListener(name, fn) { this[name] = fn; }})
  };
  const mount = (host, emit) => {
    host.emit = emit;
    host.frames = [];
    return {
      update: vm => host.frames.push(vm),
      destroy: () => { host.destroyed = true; }
    };
  };
  return {root, ...nodes, mount};
}

test('the two inputs share one connected view, including both kinds of empty results', async () => {
  const {root, status, controls, scene, mount} = fixture();
  const stop = await startApp(root, async progress => {
    assert.equal(controls.inert, true);
    assert.equal(status.dataset.state, 'loading');
    progress(7, 14);
    assert.match(status.textContent, /7 \/ 14/);
    return data;
  }, mount, mount);
  assert.equal(controls.inert, false);
  assert.equal(status.role, 'status');
  assert.equal(status.hidden, true);
  scene.emit({selectedId: tohoku});
  assert.equal(controls.frames.at(-1).state.selectedId, tohoku);
  controls.emit({minMag: 9, fold: 1});
  assert.equal(status.dataset.state, 'empty');
  assert.match(status.textContent, /cut/);
  assert.equal(scene.frames.at(-1).filtered.length, 2);
  controls.emit({cutId: 'japan'});
  assert.equal(status.hidden, true);
  controls.emit({depth: 'deep'});
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /earthquakes/);
  controls.emit({depth: 'all', fold: 0});
  assert.equal(status.dataset.state, 'ready');
  assert.equal(status.hidden, true);
  controls.emit({fold: 0});
  assert.equal(scene.frames.length, 6);
  assert.ok(scene.frames.every((vm, i) => vm === controls.frames[i]));
  stop();
  assert.ok(controls.destroyed && scene.destroyed);
});

test('a failed read never presents partial results and offers an actionable retry', async t => {
  const {root, status, controls, scene, mount} = fixture();
  let retries = 0, progress;
  root.defaultView = {location: {reload() { retries++; }}};
  t.mock.method(console, 'error', () => {});
  await startApp(root, async report => {
    progress = report;
    throw new Error('missing shard');
  }, mount, mount);
  progress(13, 14);
  assert.equal(status.dataset.state, 'error');
  assert.equal(status.hidden, false);
  assert.equal(controls.inert, true);
  assert.equal(scene.frames, undefined);
  assert.equal(status.button.tag, 'button');
  status.button.click();
  assert.equal(retries, 1);
});
