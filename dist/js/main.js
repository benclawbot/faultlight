// Faultlight. The instrument has a single moving part: the pull position.
// Geometry and point identities survive the entire reversible movement.
import { CUTS, loadData, section } from './data.js';
import { createLapisScene } from './lapis-scene.js';

const count = new Intl.NumberFormat('en-US');
const date = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
});
const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', timeZone: 'UTC'
});
const angle = (v, pos, neg) => Math.abs(v).toFixed(2) + '°' + (v > 0 ? pos : v < 0 ? neg : '');
const wrap = degrees => ((degrees + 180) % 360 + 360) % 360 - 180;
const clamp = p => Math.max(0, Math.min(1, p));
// Surface camera longitudes, as framed in lapis-scene.js.
const meridian = {tonga: 170, japan: 129, andes: -90, world: 165};

// Give the first few presses on “next” a point of view. Show the deepest,
// largest, and largest shallow event, then walk along the line from A to B.
// Every point remains reachable, and stepping backward is an exact inverse.
function tour(points, startLargest) {
  let deepest, largest, shallow;
  for (const e of points) {
    if (!deepest || e.depth > deepest.depth) deepest = e;
    if (!largest || e.mag > largest.mag) largest = e;
    if (e.depth < 70 && (!shallow || e.mag > shallow.mag)) shallow = e;
  }
  const first = startLargest ? [largest, deepest, shallow] : [deepest, largest, shallow];
  return [...new Set([...first.filter(Boolean), ...points])];
}

export function createInstrument({ events, land }) {
  if (!events?.length) throw new Error('No earthquake observations');
  const index = new Map(events.map(e => [e.id, e]));
  const profiles = new Map();
  for (const [key, def] of Object.entries(CUTS)) {
    const { points, lengthKm } = section(events, def);
    const slice = points.map(({event, km, offsetKm}) => ({...event, alongKm: km, crossKm: offsetKm}));
    profiles.set(key, {
      cut: { ...def, lengthKm }, section: slice, order: tour(slice, key === 'japan'),
      ids: new Set(slice.map(e => e.id))
    });
  }
  // World has no transect. Pass a valid geometry for scene initialization,
  // while the region flag and empty slice explicitly disable its extraction.
  profiles.set('world', {cut: profiles.get('tonga').cut, section: [], order: events});
  let model = {events, land, progress: 0, orbit: 0};
  const set = patch => { model = { ...model, ...patch }; };
  const remembered = new Map();
  function choose(region) {
    if (!profiles.has(region) || region === model.region) return;
    const { order, cut, section, ids } = profiles.get(region);
    const world = region === 'world';
    const selectedId = world ? model.selectedId : ids.has(model.selectedId)
      ? model.selectedId : remembered.get(region) ?? order[0]?.id ?? null;
    const orbit = world && selectedId ? wrap(index.get(selectedId).lon - meridian.world) : 0;
    if (!world && selectedId) remembered.set(region, selectedId);
    set({region, cut, section, selectedId, orbit, progress: world ? 0 : model.progress});
  }
  function select(id) {
    if (!index.has(id) || id === model.selectedId) return;
    const { ids } = profiles.get(model.region);
    if (ids?.has(id)) remembered.set(model.region, id);
    else if (model.progress > 0) return; // No off-transect point belongs in an open slice.
    set({selectedId: id});
  }
  function step(delta) {
    const { order } = profiles.get(model.region);
    if (!order.length) return;
    const current = order.findIndex(e => e.id === model.selectedId);
    const next = current === -1 ? (delta < 0 ? order.length - 1 : 0)
      : (current + (delta < 0 ? -1 : 1) + order.length) % order.length;
    select(order[next].id);
    if (model.region === 'world') set({orbit: wrap(order[next].lon - meridian.world)});
  }
  function pull(p) {
    if (model.region === 'world' || !Number.isFinite(p) || model.progress === clamp(p)) return;
    const { ids, order } = profiles.get(model.region);
    // A surface tap may inspect another part of the Earth. Opening a section
    // always features a genuine point in the section, never a fabricated depth.
    const selectedId = ids.has(model.selectedId) ? model.selectedId
      : remembered.get(model.region) ?? order[0]?.id ?? null;
    set({progress: clamp(p), selectedId});
  }
  function rotate(delta) {
    if (model.progress !== 0 || !Number.isFinite(delta) || delta === 0) return;
    const offset = meridian[model.region] - meridian.world + model.orbit;
    if (model.region !== 'world') choose('world');
    set({orbit: wrap(offset + delta)});
  }
  choose('tonga');
  return {
    choose, select, step, pull, rotate,
    get model() { return model; },
    get selected() { return index.get(model.selectedId); },
    get outside() { return profiles.get(model.region).ids?.has(model.selectedId) === false; }
  };
}

// Encode only this instrument, never unrelated search parameters from a visitor's URL.
function viewURL(base, model) {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('region', model.region);
  if (model.selectedId) url.searchParams.set('event', model.selectedId);
  url.searchParams.set('section', String(model.progress));
  if (model.region === 'world') url.searchParams.set('orbit', String(model.orbit));
  return url.href;
}

function restoreView(instrument, search) {
  const params = new URLSearchParams(search);
  const region = params.get('region');
  if (!Object.hasOwn(meridian, region)) return;
  instrument.choose(region);
  const id = params.get('event');
  if (id) instrument.select(id); // Unknown IDs never enter the model.
  if (region === 'world') {
    const orbit = Number(params.get('orbit'));
    const target = params.has('orbit') && Number.isFinite(orbit) && Math.abs(orbit) <= 180
      ? orbit : wrap(instrument.selected.lon - meridian.world);
    instrument.rotate(target - instrument.model.orbit);
  } else {
    const position = Number(params.get('section'));
    if (position >= 0 && position <= 1) instrument.pull(position);
  }
  if (id && instrument.model.selectedId !== id) return 'Linked event unavailable here. Showing a regional selection.';
}

export async function startInstrument(root = document, read = loadData, draw = createLapisScene) {
  const win = root.defaultView;
  const get = id => root.getElementById(id);
  const canvas = get('scene'), stage = get('stage'), status = get('scene-status');
  const toggle = get('pull-toggle'), range = get('pull');
  const regions = [...get('regions').querySelectorAll('button[data-region]')];
  const buttons = [toggle, range, ...regions, get('deeper'), get('event-previous'),
    get('rotate-left'), get('rotate-right')].filter(Boolean);
  const media = win.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = [];
  const viewLink = get('view-link');
  let fallbackNotice;
  let lastMilestone = -1;
  function progress(done, total) {
    const label = 'Loaded ' + done + ' of ' + total + ' catalogue files.';
    put('scene-status', label);
    // The stage is aria-busy. Announce only quarter marks in a separate live region.
    const milestone = Math.floor(done * 4 / total);
    if (milestone > lastMilestone) put('catalogue-status', label);
    lastMilestone = milestone;
  }
  function validating(total) {
    const label = 'Loaded ' + total + ' of ' + total + ' files. Validating the catalogue…';
    put('scene-status', label);
    put('catalogue-status', label);
    // Give the browser a paint before synchronous validation, even on cached loads.
    if (!root.hidden && win.requestAnimationFrame && win.setTimeout) {
      return new Promise(resolve => {
        const fallback = win.setTimeout(resolve, 100);
        win.requestAnimationFrame(() => {
          win.clearTimeout(fallback);
          win.setTimeout(resolve, 0);
        });
      });
    }
  }
  function on(el, type, fn) {
    if (!el?.addEventListener) return;
    el.addEventListener(type, fn);
    listeners.push(() => el.removeEventListener(type, fn));
  }
  function put(id, text) {
    const el = get(id);
    if (el && el.textContent !== text) el.textContent = text;
  }
  function pending(lock) {
    for (const input of buttons) input.disabled = lock;
    stage.setAttribute('aria-busy', String(lock));
    status.hidden = !lock;
    canvas.hidden = lock;
  }
  let instrument, scene, previous, frame = null, goal = null;
  function stop() {
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = goal = null;
  }
  function destroy() {
    stop();
    for (const remove of listeners.splice(0)) remove();
    scene?.destroy?.();
  }
  function describe() {
    const e = instrument.selected;
    const link = get('event-link');
    link.hidden = !e;
    if (!e) {
      link.removeAttribute('href');
      put('event-title', 'No earthquake in this section');
      for (const id of ['event-meta', 'event-magnitude', 'event-depth']) put(id, '');
      return;
    }
    put('event-title', e.place || 'Location not reported');
    put('event-depth', e.depth + ' km');
    put('event-magnitude', 'M' + (Number.isInteger(e.mag) ? e.mag.toFixed(1) : e.mag));
    put('event-meta', (fallbackNotice ? fallbackNotice + ' ' : '') + date.format(e.ms) + ' · ' + clock.format(e.ms) + ' UTC · ' +
      angle(e.lat, 'N', 'S') + ', ' + angle(e.lon, 'E', 'W') +
      (e.depth < 0 ? ' · Plotted at surface' : '') + (instrument.outside ? ' · Outside section' : ''));
    link.href = 'https://earthquake.usgs.gov/earthquakes/eventpage/' + encodeURIComponent(e.id) + '/overview';
  }
  function render() {
    const m = instrument.model;
    const world = m.region === 'world', pct = Math.round(m.progress * 100);
    const mode = m.progress === 0 ? 'surface' : m.progress === 1 ? 'depth' : 'lifting';
    for (const el of [root.body, stage]) {
      if (el.dataset.mode !== mode || !el.dataset.progress) {
        el.dataset.mode = mode;
        el.dataset.progress = mode === 'lifting' ? 'mid' : mode;
      }
      if (el.dataset.region !== m.region) el.dataset.region = m.region;
    }
    if (m.region !== previous?.region) {
      for (const button of regions) button.setAttribute('aria-pressed', String(button.dataset.region === m.region));
      put('section-count', count.format(world ? m.events.length : m.section.length));
      put('section-length', world ? '—' : count.format(Math.round(m.cut.lengthKm)) + ' km');
      toggle.disabled = range.disabled = world || !m.section.length;
      canvas.setAttribute('aria-label', world
        ? 'Earthquake globe. Drag or press left and right to rotate. Up and down change earthquakes.'
        : m.cut.label + ' earthquakes. Use left and right to inspect points. Press Enter to open or close the section.');
    }
    if (m.region !== previous?.region || previous?.selectedId !== m.selectedId) {
      if (previous) fallbackNotice = '';
      describe();
    }
    if (viewLink && win.location?.href && previous !== m) {
      viewLink.href = viewURL(win.location.href, m);
      viewLink.hidden = !m.selectedId;
    }
    if (m.progress !== previous?.progress || m.region !== previous?.region) {
      root.documentElement.style.setProperty('--pull', pct + '%');
      if (range.value !== String(pct)) range.value = String(pct);
      range.setAttribute('aria-valuetext', mode === 'surface' ? 'Surface' : mode === 'depth'
        ? 'Depth section' : pct + '% open');
    }
    const open = goal === 1 || (goal === null && m.progress >= 0.5);
    put(get('pull-toggle-label') ? 'pull-toggle-label' : 'pull-toggle', open ? 'Close section' : 'Open section');
    if (previous !== m) scene.render(m);
    previous = m;
  }
  const apply = (method, value) => { instrument[method](value); render(); };
  function finish() {
    if (goal === null) return;
    const target = goal;
    stop();
    apply('pull', target);
  }
  function animate() {
    const { region, progress } = instrument.model;
    if (region === 'world') return;
    const target = goal === null ? (progress >= 0.5 ? 0 : 1) : 1 - goal;
    stop();
    goal = target;
    if (media.matches || target === progress) return finish();
    const start = win.performance.now();
    const duration = 1450 * Math.abs(target - progress);
    function tick(now) {
      const t = clamp((now - start) / duration);
      if (t >= 1) return finish();
      apply('pull', progress + (target - progress) * t * t * (3 - 2 * t));
      frame = win.requestAnimationFrame(tick);
    }
    render();
    frame = win.requestAnimationFrame(tick);
  }
  pending(true);
  put('scene-status', 'Loading the earthquake catalogue…');
  try {
    instrument = createInstrument(await read(progress, validating));
    fallbackNotice = restoreView(instrument, win.location?.search);
    canvas.hidden = false;
    scene = draw(canvas, {
      onSelect: id => apply('select', id),
      onRotate: delta => {
        if (instrument.model.progress > 0 || !delta) return;
        stop();
        apply('rotate', delta);
      },
      onFold: animate,
      onPull: p => { stop(); apply('pull', p); }
    });
    pending(false);
    render();
    put('catalogue-status', 'Catalogue validated. Globe ready.');
    for (const button of regions) on(button, 'click', () => {
      if (button.dataset.region === instrument.model.region) return;
      stop();
      apply('choose', button.dataset.region);
    });
    on(range, 'pointerdown', () => { stop(); render(); });
    on(range, 'input', () => { stop(); apply('pull', Number(range.value) / 100); });
    on(toggle, 'click', animate);
    on(get('deeper'), 'click', () => apply('step', 1));
    on(get('event-previous'), 'click', () => apply('step', -1));
    on(get('rotate-left'), 'click', () => apply('rotate', -18));
    on(get('rotate-right'), 'click', () => apply('rotate', 18));
    on(media, 'change', () => { if (media.matches) finish(); });
    on(canvas, 'keydown', event => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return;
      const world = instrument.model.region === 'world';
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const sign = event.key === 'ArrowLeft' ? -1 : 1;
        if (world) apply('rotate', sign * 12); else apply('step', sign);
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        apply('step', event.key === 'ArrowUp' ? -1 : 1);
      } else if (!world && ['Enter', ' '].includes(event.key)) {
        if (!event.repeat) animate();
      } else return;
      event.preventDefault();
    });
    return destroy;
  } catch (error) {
    destroy();
    pending(true);
    stage.setAttribute('aria-busy', 'false');
    put('scene-status', instrument ? 'Could not draw the globe. ' : 'The complete catalogue could not load. ');
    put('catalogue-status', status.textContent + 'Try again.');
    const retry = root.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.addEventListener('click', () => win.location.reload());
    status.append(retry);
    console.error('Faultlight:', error);
  }
}

if (typeof document !== 'undefined') void startInstrument();
