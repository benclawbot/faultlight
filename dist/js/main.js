import { loadData, CUTS, section, filterEvents, summarize } from './data.js';
import { createScene } from './scene.js';
import { createControls } from './controls.js';

const firstYear = 1976, lastYear = 2025;
const depths = new Set(['all', 'shallow', 'intermediate', 'deep']);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function yearRange(input, fallback) {
  if (!Array.isArray(input) || input.length !== 2 ||
      !Number.isInteger(input[0]) || !Number.isInteger(input[1])) return fallback;
  const start = clamp(Math.min(...input), firstYear, lastYear);
  const end = clamp(Math.max(...input), firstYear, lastYear);
  return start === fallback[0] && end === fallback[1] ? fallback : [start, end];
}

// The headline describes the complete catalogue, not the active filter or the cut.
export function initialView({ events, land }) {
  const state = {
    cutId: 'tonga', fold: 0, years: [firstYear, lastYear],
    minMag: 5.5, depth: 'all', selectedId: null
  };
  const cut = CUTS[state.cutId];
  const filtered = filterEvents(events, state);
  const stats = summarize(events);
  return {
    events, land, filtered, cut, section: section(filtered, cut), stats, state,
    timelineEvents: filtered, yearCounts: stats.yearCounts
  };
}

// Both inputs publish partial changes. Never scan the catalogue during a fold.
// Stable array/object identity also lets the renderer keep its projected geometry.
export function nextView(vm, patch) {
  if (!patch || typeof patch !== 'object') return vm;
  const old = vm.state;
  const cutId = typeof patch.cutId === 'string' && Object.hasOwn(CUTS, patch.cutId)
    ? patch.cutId : old.cutId;
  const fold = Number.isFinite(patch.fold) ? clamp(patch.fold, 0, 1) : old.fold;
  const depth = depths.has(patch.depth) ? patch.depth : old.depth;
  const years = yearRange(patch.years, old.years);
  const minMag = Number.isFinite(patch.minMag) && patch.minMag >= 5.5 &&
    patch.minMag <= 9 && Number.isInteger(patch.minMag * 2) ? patch.minMag : old.minMag;
  // Keep the year histogram in context while a reader brushes its date range.
  const rebin = depth !== old.depth || minMag !== old.minMag;
  const refilter = rebin || years !== old.years;
  const timelineEvents = rebin ? filterEvents(vm.events, { depth, minMag }) : vm.timelineEvents;
  const yearCounts = !rebin ? vm.yearCounts : depth === 'all' && minMag === 5.5
    ? vm.stats.yearCounts : summarize(timelineEvents).yearCounts;
  const filtered = !refilter ? vm.filtered : years[0] === firstYear && years[1] === lastYear
    ? timelineEvents : filterEvents(timelineEvents, { years });

  // An earthquake outside the active corridor is still selectable on the map.
  // Keep the exact provider ID, including underscores in historic event IDs.
  let selectedId = old.selectedId;
  if (patch.selectedId === null) selectedId = null;
  else if (typeof patch.selectedId === 'string' && patch.selectedId !== selectedId &&
           filtered.some(e => e.id === patch.selectedId)) selectedId = patch.selectedId;
  if (refilter && selectedId !== null && !filtered.some(e => e.id === selectedId)) selectedId = null;

  if (!refilter && old.cutId === cutId && old.fold === fold && old.selectedId === selectedId) return vm;
  const cut = CUTS[cutId];
  return {
    ...vm, filtered, cut, timelineEvents, yearCounts,
    section: refilter || cut !== vm.cut ? section(filtered, cut) : vm.section,
    state: { cutId, fold, years, minMag, depth, selectedId }
  };
}

function message(status, state, text) {
  if (status.dataset.state === state && status.textContent === text) return;
  status.dataset.state = state;
  status.textContent = text;
  status.hidden = state === 'ready';
}

function reportResults(status, vm) {
  if (!vm.filtered.length) {
    message(status, 'empty', 'No matching earthquakes. Widen the years or relax a filter.');
  } else if (vm.state.fold === 1 && !vm.section.points.length) {
    message(status, 'empty', 'No matches in this cut. Choose another cut or change the filters.');
  } else {
    message(status, 'ready', '');
  }
}

export async function startApp(root = document, read = loadData, draw = createScene, edit = createControls) {
  const status = root.getElementById('status');
  const sceneHost = root.getElementById('scene');
  const controlsHost = root.getElementById('controls');
  const readout = root.getElementById('readout');
  function lockInputs(locked) {
    controlsHost.inert = locked;
    if (readout) readout.inert = locked;
  }
  status.setAttribute('role', 'status');
  message(status, 'loading', 'Loading the earthquake catalogue…');
  lockInputs(true);
  let scene, controls, vm;
  try {
    function render() {
      controls.update(vm);
      scene.update(vm);
      reportResults(status, vm);
    }
    function emit(patch) {
      if (!vm) return;
      const next = nextView(vm, patch);
      if (next === vm) return;
      vm = next;
      if (scene && controls) render();
    }

    // The methodology and sources are readable even if the network is slow.
    controls = edit(controlsHost, emit);
    const data = await read((done, total) => {
      if (status.dataset.state === 'loading') {
        message(status, 'loading', 'Loading the earthquake catalogue… ' + done + ' / ' + total);
      }
    });
    vm = initialView(data);
    scene = draw(sceneHost, emit);
    lockInputs(false);
    render();
    return () => {
      controls.destroy?.();
      scene.destroy?.();
    };
  } catch (error) {
    if (vm) controls?.destroy?.();
    scene?.destroy?.();
    lockInputs(true);
    console.error('Faultlight:', error);
    message(status, 'error', vm ? 'The map could not be drawn. ' : 'The complete catalogue could not load. ');
    const retry = root.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.addEventListener('click', () => root.defaultView.location.reload());
    status.append(retry);
  }
}

if (typeof document !== 'undefined') void startApp();
