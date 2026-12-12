// Optional integration check for the static client. No browser, bundler or network.
// From the assembled project root: node /path/to/interaction-smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const dist = pathToFileURL(process.cwd() + '/dist/archive/');
const { startApp } = await import(new URL('js/main.js', dist));
const { projection } = await import(new URL('js/scene.js', dist));
const markup = await readFile(new URL('index.html', dist), 'utf8');
const identity = 'official20110311054624120_30';
globalThis.fetch = async url => {
  assert.equal(url.protocol, 'file:');
  return new Response(await readFile(url));
};

// Only stand in for platform primitives, not the controls, renderer or model.
function harness(width, height, reduced) {
  const calls = [], pending = new Map(), media = Object.assign(new EventTarget(), {matches: reduced});
  let time = 0, token = 0, arcs = 0;
  const tick = ms => {
    time += ms;
    const work = [...pending.values()];
    pending.clear();
    for (const fn of work) fn(time);
  };
  const win = Object.assign(new EventTarget(), {
    innerHeight: 844, devicePixelRatio: 2, performance: {now: () => time},
    matchMedia: () => media,
    requestAnimationFrame: fn => { pending.set(++token, fn); return token; },
    cancelAnimationFrame: id => pending.delete(id)
  });
  const ctx = {globalAlpha: 1, measureText: s => ({width: s.length * 6.5})};
  for (const method of ['arc','moveTo','lineTo','setTransform','translate','fillRect','strokeRect',
      'save','restore','setLineDash','fill','stroke','fillText','strokeText','beginPath','closePath',
      'drawImage','clip','rect']) {
    ctx[method] = (...args) => {
      for (const arg of args) if (typeof arg === 'number') assert.ok(Number.isFinite(arg), method);
      if (method === 'arc') arcs++;
    };
  }
  class Node extends EventTarget {
    dataset = {}; children = []; attrs = {}; style = {setProperty() {}};
    classList = {contains: () => false, add(){}, remove(){}, toggle(){}};
    textContent = ''; value = ''; hidden = false;
    constructor(tag = 'div') {super(); this.tag = tag; this.ownerDocument = doc;}
    setAttribute(k, v) { this.attrs[k] = v; }
    getAttribute(k) { return this.attrs[k]; }
    removeAttribute(k) { delete this.attrs[k]; if (k === 'href') delete this.href; }
    append(child) { this.children.push(child); }
    appendChild(child) { this.append(child); }
    replaceChildren(...children) { this.children = children; }
    querySelector(tag) { return this.children.find(n => n.tag === tag); }
    querySelectorAll(selector) { return groups[selector] || []; }
    getBoundingClientRect() { return {left:0, right:width, top:0, bottom:height, width, height}; }
    getContext() { return ctx; }
    focus() { calls.push('focus'); }
    showModal() { this.open = true; }
    close() { this.open = false; }
    setPointerCapture() {}
    remove() {}
    fire(type, fields = {}) { this.dispatchEvent(Object.assign(new Event(type), fields)); }
  }
  const doc = {
    defaultView: win, createElement: tag => new Node(tag), getElementById: id => ids[id],
    querySelectorAll: selector => groups[selector] || []
  };
  const ids = Object.fromEntries([...markup.matchAll(/\sid="([^"]+)"/g)].map(m => [m[1], new Node()]));
  const groups = {'.methods-opener': [new Node('button')]};
  for (const key of ['cut', 'depth']) {
    groups['[data-' + key + ']'] = [...markup.matchAll(new RegExp('data-' + key + '="([^"]+)"', 'g'))]
      .map(m => Object.assign(new Node('button'), {dataset:{[key]: m[1]}}));
  }
  ids['fold-toggle'].append(new Node('span'));
  ids['fold-range'].value = '0';
  const choose = (key, value) => groups['[data-' + key + ']'].find(n => n.dataset[key] === value).fire('click');
  const change = (id, value, type = 'change') => {ids[id].value = String(value); ids[id].fire(type);};
  return {doc, ids, choose, change, tick, pending, media, groups, calls, nArcs: () => arcs};
}

for (const [w,h,reduced] of [[390,385,true],[1300,640,false]]) {
  const {doc, ids, choose, change, tick, pending, media, groups, calls, nArcs} = harness(w,h,reduced);
  const start = startApp(doc);
  assert.equal(ids.controls.inert, true);
  assert.equal(ids.readout.inert, true);
  groups['.methods-opener'][0].fire('click');
  assert.equal(ids.method.open, true);
  ids.method.close();
  const stop = await start;
  assert.equal(ids.status.dataset.state, 'ready', ids.status.textContent);
  assert.equal(ids.controls.inert, false);
  assert.equal(ids.readout.inert, false);
  assert.equal(ids['number-world'].textContent, '23,562');
  assert.equal(ids['number-cut'].textContent, '767');
  assert.equal(ids['year-to'].children.length, 50);
  assert.equal(ids['year-to'].children.at(-1).value, '2025');
  assert.ok(nArcs() > 10000);
  const canvas = ids.scene.querySelector('canvas');
  canvas.fire('keydown', {key:'ArrowRight'});
  assert.ok(!ids.selection.hidden);
  canvas.fire('keydown', {key:'Escape'});
  assert.ok(ids.selection.hidden);
  choose('cut', 'japan');
  change('minimum-magnitude', 9);
  change('year-from', 2011);
  assert.equal(ids['number-world'].textContent, '1');
  assert.equal(ids['number-cut'].textContent, '1');
  const [clientX,clientY] = projection(w,h).xy(142.373,38.297);
  const pointer = {clientX, clientY, button:0, pointerId:1, pointerType:'touch'};
  canvas.fire('pointerdown', pointer);
  canvas.fire('pointerup', pointer);
  assert.ok(ids['event-source'].href.includes(identity));
  assert.ok(ids['event-place'].textContent.includes('Tohoku'));
  ids['close-event'].fire('click');
  assert.deepEqual(calls, ['focus']);
  ids['inspect-event'].fire('click');
  assert.ok(ids['event-source'].href.includes(identity));
  ids['fold-toggle'].fire('click');
  if (!reduced) {
    tick(325);
    assert.equal(Number(ids['fold-range'].value), .5);
    tick(326);
  }
  assert.equal(Number(ids['fold-range'].value), 1);
  assert.equal(pending.size, 0);
  assert.equal(ids['fold-range'].getAttribute('aria-valuetext'), 'Depth section');
  assert.ok(ids['event-source'].href.includes(identity));
  choose('cut', 'tonga');
  assert.equal(ids['event-cut'].textContent, 'Outside this cut');
  assert.equal(ids.status.dataset.state, 'empty');
  choose('depth', 'deep');
  assert.equal(ids['number-world'].textContent, '0');
  assert.ok(ids.selection.hidden);
  assert.equal(ids['event-source'].href, undefined);
  assert.equal(ids['inspect-event'].hidden, true);
  ids['clear-filters'].fire('click');
  assert.equal(ids.status.dataset.state, 'ready');
  assert.equal(ids['number-world'].textContent, '23,562');
  assert.equal(ids['number-cut'].textContent, '767');
  choose('cut', 'andes');
  assert.equal(ids['number-cut'].textContent, '164');
  ids['fold-toggle'].fire('click');
  if (!reduced) {
    tick(120);
    media.matches = true;
    media.dispatchEvent(new Event('change'));
  }
  assert.equal(Number(ids['fold-range'].value), 0);
  assert.equal(pending.size, 0);
  change('fold-range', .37, 'input');
  assert.match(ids['fold-range'].getAttribute('aria-valuetext'), /37%/);
  assert.equal(ids.scene.querySelector('canvas'), canvas);
  stop();
  console.log('Passed: ' + w + 'px, reduced=' + reduced + ', ' + nArcs() + ' finite arcs');
}
