import test, {before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createInstrument, startInstrument} from '../dist/js/main.js';
import {loadData} from '../dist/js/data.js';

let data;
const fiji = 'usp0002m15', tohoku = 'official20110311054624120_30';

before(async () => {
  const restore = globalThis.fetch;
  try {
    globalThis.fetch = async url => {
      assert.equal(url.protocol, 'file:');
      return new Response(await readFile(url));
    };
    data = await loadData();
  } finally { globalThis.fetch = restore; }
});

test('Lapis: a single source drives all three measured cuts and the full event tour', () => {
  const instrument = createInstrument(data);
  assert.equal(instrument.model.events.length, 23562);
  assert.equal(instrument.model.land, data.land);
  for (const [region, total, deep, id] of [
    ['tonga', 767, 361, fiji], ['japan', 457, 25, tohoku], ['andes', 164, 8, 'usp000h408']
  ]) {
    instrument.choose(region);
    const {cut, section} = instrument.model;
    assert.equal(section.length, total);
    assert.equal(cut.widthKm, 400);
    assert.equal(section.filter(p => p.depth >= 300).length, deep);
    assert.equal(instrument.selected.id, id);
    assert.ok(section.every(p => p.alongKm >= 0 && p.alongKm <= cut.lengthKm && Math.abs(p.crossKm) <= 200));
    const visited = new Set();
    for (let i = 0; i < total; i++) {
      visited.add(instrument.selected.id);
      instrument.step(1);
    }
    assert.equal(visited.size, total);
    assert.equal(instrument.selected.id, id);
    instrument.step(-1);
    instrument.step(1);
    assert.equal(instrument.selected.id, id);
  }
});

test('Lapis: reversible geometry, selection memory, and safe out-of-profile inspection', () => {
  const instrument = createInstrument(data);
  const {events, section, cut} = instrument.model;
  assert.equal(instrument.selected.depth, 700);
  instrument.step(1);
  assert.equal(instrument.selected.id, 'us1000gcii');
  for (let i = 0; i <= 200; i++) {
    const p = 1 - Math.abs(100 - i)/100;
    instrument.pull(p);
    assert.equal(instrument.model.progress, p);
    assert.equal(instrument.model.section, section);
    assert.equal(instrument.model.cut, cut);
    assert.equal(instrument.model.events, events);
    assert.equal(instrument.selected.id, 'us1000gcii');
  }
  instrument.select(tohoku);
  assert.ok(instrument.outside);
  instrument.pull(0.13);
  // Pulling Fiji must not fabricate a projected point for a Japan event.
  assert.equal(instrument.selected.id, 'us1000gcii');
  instrument.select(tohoku);
  assert.equal(instrument.selected.id, 'us1000gcii');
  instrument.pull(4);
  instrument.choose('japan');
  assert.equal(instrument.model.progress, 1);
  assert.equal(instrument.selected.id, tohoku);
  instrument.choose('tonga');
  assert.equal(instrument.selected.id, 'us1000gcii');
  const snapshot = instrument.model;
  instrument.choose('constructor');
  instrument.choose('__proto__');
  instrument.select('not-a-quake');
  instrument.pull(NaN);
  instrument.rotate(Infinity);
  instrument.rotate(-10);
  assert.equal(instrument.model, snapshot);
});

test('Lapis: whole-Earth view cannot be pulled; keyboard steps retain the true longitude', () => {
  const instrument = createInstrument(data);
  instrument.rotate(5);
  assert.equal(instrument.model.region, 'world');
  assert.equal(instrument.model.section.length, 0);
  instrument.pull(1);
  assert.equal(instrument.model.progress, 0);
  instrument.step(1);
  instrument.step(-1);
  assert.equal(instrument.selected.id, fiji);
  const orbit = instrument.model.orbit;
  instrument.rotate(721);
  assert.ok(Math.abs(instrument.model.orbit - orbit - 1) < 1e-6);
  assert.ok(Math.abs(Math.sin((165 + orbit - instrument.selected.lon)*Math.PI/360)) < 1e-6);
  instrument.select(tohoku);
  instrument.choose('japan');
  assert.equal(instrument.selected.id, tohoku);
  instrument.choose('world');
  instrument.select('usp00012fp');
  instrument.choose('japan');
  instrument.choose('andes');
  instrument.choose('japan');
  assert.equal(instrument.selected.id, 'usp00012fp');
});

test('Lapis: the shipped shell exposes every control with a unique ID and all four regions', async () => {
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const id of 'scene stage scene-status pull-toggle pull-toggle-label pull regions deeper event-previous rotate-left rotate-right event-title event-depth event-magnitude event-meta event-link section-count section-length'.split(' ')) {
    assert.ok(ids.includes(id), 'Missing interface target: ' + id);
  }
  assert.deepEqual([...html.matchAll(/<button[^>]*data-region="([^"]+)"/g)].map(m=>m[1]).sort(),
    ['andes','japan','tonga','world']);
  assert.match(html, /<input[^>]*id="pull"[^>]*type="range"[^>]*min="0"[^>]*max="100"/);
  assert.match(html, /<script[^>]*type="module"[^>]*src="\.\/js\/main\.js"/);
});

function rig() {
  let now = 0, sequence = 0;
  const frames = new Map(), media = Object.assign(new EventTarget(), {matches: false});
  const callbacks = {}, renders = [], properties = {};
  const win = {
    matchMedia: () => media, performance: {now: () => now},
    requestAnimationFrame(fn){ frames.set(++sequence, fn); return sequence; },
    cancelAnimationFrame(id){ frames.delete(id); }
  };
  function advance(ms) {
    now += ms;
    const todo = [...frames.values()];
    frames.clear();
    for (const fn of todo) fn(now);
  }
  class Element extends EventTarget {
    dataset = {}; value = ''; attrs = {}; children = [];
    setAttribute(key, value) {this.attrs[key] = value;}
    removeAttribute(key) {delete this.attrs[key];}
    fire(type, props) {this.dispatchEvent(Object.assign(new Event(type), props));}
    append(child) {this.children.push(child);}
  }
  const buttons = ['tonga','japan','andes','world'].map(region => Object.assign(new Element(), {dataset:{region}}));
  const ids = Object.fromEntries('scene stage scene-status pull-toggle pull-toggle-label pull regions deeper event-previous rotate-left rotate-right event-title event-depth event-magnitude event-meta event-link section-count section-length'.split(' ').map(id=>[id, new Element()]));
  ids.regions.querySelectorAll = () => buttons;
  const doc = {
    getElementById: id => ids[id], defaultView: win, body: new Element(), createElement: () => new Element(),
    documentElement: {style: {setProperty: (k, v) => {properties[k] = v;}}}
  };
  const draw = (canvas, handlers) => {
    assert.equal(canvas, ids.scene);
    Object.assign(callbacks, handlers);
    return {render: m => renders.push(m), destroy() {callbacks.destroyed = true;}};
  };
  return {doc, draw, ids, buttons, media, advance, callbacks, frames, renders, properties};
}

test('Lapis: touch scrub, time reversal, section changes, event links, and reduced motion', async () => {
  const {doc, draw, ids, buttons, media, advance, callbacks, frames, renders, properties} = rig();
  const boot = startInstrument(doc, async () => data, draw);
  assert.equal(ids.pull.disabled, true);
  const destroy = await boot;
  assert.equal(ids['scene-status'].hidden, true);
  assert.equal(ids.pull.disabled, false);
  assert.equal(ids['event-depth'].textContent, '700 km');
  assert.match(ids['event-link'].href, /usp0002m15\/overview$/);
  assert.equal(ids['section-count'].textContent, '767');
  assert.equal(ids['section-length'].textContent, '1,167 km');
  assert.equal(ids['pull-toggle-label'].textContent, 'Open section');
  ids['pull-toggle'].fire('click');
  advance(725);
  assert.equal(doc.body.dataset.progress, 'mid');
  assert.equal(ids.stage.dataset.mode, 'lifting');
  assert.equal(renders.at(-1).progress, 0.5);
  assert.equal(properties['--pull'], '50%');
  ids['pull-toggle'].fire('click');
  advance(2000);
  assert.equal(renders.at(-1).progress, 0);
  assert.equal(frames.size, 0);
  callbacks.onFold();
  advance(150);
  ids.pull.fire('pointerdown');
  ids.pull.value = '72';
  ids.pull.fire('input');
  advance(3000);
  assert.equal(renders.at(-1).progress, 0.72);
  assert.equal(frames.size, 0);
  callbacks.onPull(0.23);
  ids.scene.fire('keydown', {key:'Enter'});
  advance(200);
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  assert.equal(renders.at(-1).progress, 1);
  assert.equal(doc.body.dataset.progress, 'depth');
  assert.equal(frames.size, 0);
  buttons[1].fire('click');
  assert.equal(buttons[1].attrs['aria-pressed'], 'true');
  assert.equal(buttons[0].attrs['aria-pressed'], 'false');
  assert.equal(doc.body.dataset.region, 'japan');
  assert.equal(renders.at(-1).progress, 1);
  assert.equal(ids['event-depth'].textContent, '29 km');
  assert.equal(ids['event-magnitude'].textContent, 'M9.1');
  assert.ok(ids['event-link'].href.includes(tohoku));
  assert.match(ids['event-meta'].textContent, /11 Mar 2011.*05:46 UTC.*38.30°N.*142.37°E/);
  ids.deeper.fire('click');
  assert.equal(ids['event-depth'].textContent, '588 km');
  ids['event-previous'].fire('click');
  assert.ok(ids['event-link'].href.includes(tohoku));
  ids['pull-toggle'].fire('click');
  assert.equal(renders.at(-1).progress, 0);
  callbacks.onRotate(7);
  assert.equal(ids.pull.disabled, true);
  assert.equal(ids['section-count'].textContent, '23,562');
  assert.equal(doc.body.dataset.region, 'world');
  callbacks.onSelect('ci3031111');
  assert.equal(ids['event-depth'].textContent, '-0.097 km');
  assert.match(ids['event-meta'].textContent, /Plotted at surface/);
  destroy();
  assert.equal(callbacks.destroyed, true);
  const n = renders.length;
  buttons[0].fire('click');
  assert.equal(renders.length, n);
});

test('Lapis: failure offers retry, never a partial chart', async t => {
  const {doc, draw, ids, renders} = rig();
  t.mock.method(console, 'error', () => {});
  await startInstrument(doc, async () => {throw new Error('Missing shard');}, draw);
  assert.equal(ids['scene-status'].hidden, false);
  assert.equal(ids['scene-status'].children[0].textContent, 'Try again');
  assert.equal(ids.pull.disabled, true);
  assert.equal(renders.length, 0);
});
