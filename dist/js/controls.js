// Faultlight / The Fold. The instrument relays intent; main.js owns all state.
const START = 1976, END = 2025, YEARS = END - START + 1;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const format = new Intl.NumberFormat('en-US');
const utc = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC'
});
const coordinate = (n, positive, negative) =>
  Math.abs(n).toFixed(2) + '°' + (n > 0 ? positive : n < 0 ? negative : '');

function put(el, value) {
  if (el.textContent !== value) el.textContent = value;
}

function setPressed(buttons, key, value) {
  for (const button of buttons) {
    const pressed = String(button.dataset[key] === value);
    if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
  }
}

// Both end handles and the selected interval can be moved. Selecting a single
// year is valid; the year selectors remain an exact, keyboard-accessible input.
export function brushedYears(gesture, year) {
  const [lo, hi] = gesture.years;
  if (gesture.edge === 'from') return [clamp(year, START, hi), hi];
  if (gesture.edge === 'to') return [lo, clamp(year, lo, END)];
  const shift = clamp(year - gesture.anchor, START - lo, END - hi);
  return [lo + shift, hi + shift];
}

function createBrush(doc, on, emit) {
  const byId = id => doc.getElementById(id);
  const brush = byId('brush'), bank = byId('annual-bars'), marker = byId('year-span');
  const tip = byId('year-hover'), from = byId('year-from'), to = byId('year-to');
  const bars = [];
  let current, gesture = null, previousCounts, previousYears;
  from.replaceChildren();
  to.replaceChildren();
  bank.replaceChildren();
  for (let year = START; year <= END; year++) {
    const bar = doc.createElement('i');
    bank.append(bar);
    bars.push(bar);
    for (const select of [from, to]) {
      const option = doc.createElement('option');
      option.value = String(year);
      option.textContent = String(year);
      select.append(option);
    }
  }
  on(from, 'change', () => {
    const year = Number(from.value);
    emit({years:[year, Math.max(year, current.state.years[1])]});
  });
  on(to, 'change', () => {
    const year = Number(to.value);
    emit({years:[Math.min(current.state.years[0], year), year]});
  });

  function readYear(event) {
    const rect = brush.getBoundingClientRect();
    return clamp(START + Math.floor((event.clientX - rect.left) * YEARS / rect.width), START, END);
  }
  function tooltip(year) {
    const count = (current.yearCounts || current.stats.yearCounts)[year] || 0;
    tip.hidden = false;
    put(tip, year + ' · ' + format.format(count));
    tip.style.setProperty('--hover', (year - START + .5) / YEARS * 100 + '%');
  }
  function move(event) {
    if (!current || (gesture && event.pointerId !== gesture.id)) return;
    const year = readYear(event);
    tooltip(year);
    if (!gesture) return;
    const [lo, hi] = gesture.years;
    if (gesture.edge === 'range' && lo === START && hi === END) {
      // Dragging across an untouched chart draws a fresh interval.
      if (year === gesture.anchor && !gesture.moved) return;
      gesture.moved = true;
      emit({years:[Math.min(gesture.anchor, year), Math.max(gesture.anchor, year)]});
    } else {
      if (year !== gesture.anchor) gesture.moved = true;
      if (gesture.moved) emit({years:brushedYears(gesture, year)});
    }
  }
  on(brush, 'pointerdown', event => {
    if (!current || gesture || event.button !== 0 || event.isPrimary === false) return;
    const anchor = readYear(event);
    const [lo, hi] = current.state.years;
    const rect = marker.getBoundingClientRect();
    const left = Math.abs(event.clientX - rect.left), right = Math.abs(event.clientX - rect.right);
    let edge = 'range';
    if (Math.min(left, right) <= 17 || anchor < lo || anchor > hi) {
      edge = left <= right ? 'from' : 'to';
    }
    gesture = {id:event.pointerId, anchor, edge, years:[lo,hi], moved:false};
    brush.setPointerCapture(event.pointerId);
    brush.dataset.dragging = edge;
    tooltip(anchor);
  });
  on(brush, 'pointermove', move);
  function release(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    if (event.type === 'pointerup' && !gesture.moved) {
      const [lo, hi] = gesture.years;
      const year = gesture.anchor;
      const edge = gesture.edge !== 'range' ? gesture.edge : (year - lo <= hi - year ? 'from' : 'to');
      // A tap outside the band extends its nearer edge. In the band, trim it.
      emit({years:brushedYears({...gesture, edge}, year)});
    }
    gesture = null;
    delete brush.dataset.dragging;
    tip.hidden = true;
  }
  on(brush, 'pointerup', release);
  on(brush, 'pointercancel', release);
  on(brush, 'lostpointercapture', release);
  on(brush, 'pointerleave', () => { if (!gesture) tip.hidden = true; });
  return function updateBrush(vm) {
    current = vm;
    const counts = vm.yearCounts || vm.stats.yearCounts;
    const [lo, hi] = vm.state.years;
    if (previousCounts !== counts) {
      const max = Math.max(1, ...Object.values(counts));
      bars.forEach((bar, i) => {
        const n = counts[START + i] || 0;
        bar.style.height = n ? 'max(2px,' + (n / max * 100).toFixed(2) + '%)' : '0px';
      });
      previousCounts = counts;
    }
    if (previousYears && previousYears[0] === lo && previousYears[1] === hi) return;
    previousYears = [lo, hi];
    from.value = String(lo);
    to.value = String(hi);
    marker.style.left = (lo - START) / YEARS * 100 + '%';
    marker.style.right = (END - hi) / YEARS * 100 + '%';
    bars.forEach((bar, i) => bar.classList.toggle('out', START + i < lo || START + i > hi));
  };
}

export function createControls(host, emit) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const get = id => doc.getElementById(id);
  const listeners = [];
  function on(node, kind, action) {
    node.addEventListener(kind, action);
    listeners.push(() => node.removeEventListener(kind, action));
  }
  const cutButtons = host.querySelectorAll('[data-cut]');
  const depthButtons = get('readout').querySelectorAll('[data-depth]');
  const slider = get('fold-range'), fold = get('fold-toggle'), label = fold.querySelector('span');
  const mag = get('minimum-magnitude'), reset = get('clear-filters'), dialog = get('method');
  const inspect = get('inspect-event'), selection = get('selection'), speak = get('announce');
  const updateBrush = createBrush(doc, on, emit);
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  let vm = null, frame = 0, target = null, recommended = null, alive = true;

  function stop() {
    if (frame) win.cancelAnimationFrame(frame);
    target = null;
    frame = 0;
  }
  function updateFold(value) {
    // Keep the same DOM nodes focused while scrubbing or animating.
    if (Math.abs(Number(slider.value) - value) > .00001) slider.value = String(value);
    const pct = Math.round(value * 100);
    slider.style.setProperty('--progress', pct + '%');
    const title = value === 1 ? 'Depth section' : value === 0 ? 'Map' : pct + '% folded into depth';
    if (slider.getAttribute('aria-valuetext') !== title) slider.setAttribute('aria-valuetext', title);
    const back = target !== null ? target === 1 : value >= .5;
    put(label, back ? 'Return to map' : 'Fold into depth');
    fold.classList.toggle('return', back);
  }
  function animateTo(destination) {
    stop();
    const start = vm.state.fold;
    if (motion.matches || start === destination) {
      emit({fold:destination});
      updateFold(destination);
      return;
    }
    target = destination;
    updateFold(start);
    const duration = Math.max(180, Math.abs(destination - start) * 650);
    const began = win.performance.now();
    function animate(now) {
      if (!alive || target === null) return;
      const t = clamp((now - began) / duration, 0, 1);
      if (t === 1) {
        stop();
        emit({fold:destination});
        return;
      }
      const eased = t * t * (3 - 2 * t);
      emit({fold:start + (destination - start) * eased});
      frame = win.requestAnimationFrame(animate);
    }
    frame = win.requestAnimationFrame(animate);
  }
  on(fold, 'click', () => animateTo(target === null ? (vm.state.fold < .5 ? 1 : 0) : 1 - target));
  on(slider, 'pointerdown', () => { stop(); updateFold(vm.state.fold); });
  on(slider, 'input', () => { stop(); emit({fold:Number(slider.value)}); });
  on(motion, 'change', () => {
    if (motion.matches && target !== null) animateTo(target);
  });
  for (const button of cutButtons) on(button, 'click', () => emit({cutId:button.dataset.cut}));
  for (const button of depthButtons) on(button, 'click', () => {
    const depth = button.dataset.depth;
    emit({depth:depth === vm.state.depth ? 'all' : depth});
  });
  on(mag, 'change', () => emit({minMag:Number(mag.value)}));
  on(reset, 'click', () => emit({years:[START,END], depth:'all', minMag:5.5}));
  on(get('close-event'), 'click', () => {
    emit({selectedId:null});
    const canvas = get('scene').querySelector('canvas');
    (canvas || fold).focus({preventScroll:true});
  });
  on(inspect, 'click', () => {
    if (!recommended) return;
    emit({selectedId:recommended.id});
    const bounds = get('scene').getBoundingClientRect();
    if (bounds.top < -20 || bounds.bottom > win.innerHeight) {
      get('scene').scrollIntoView({block:'center', behavior:motion.matches ? 'instant' : 'smooth'});
    }
  });
  for (const button of doc.querySelectorAll('.methods-opener')) on(button, 'click', event => {
    event.preventDefault();
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  on(dialog, 'click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  });

  function showSelection(next) {
    const id = next.state.selectedId;
    const selected = id && next.filtered.find(event => event.id === id);
    selection.hidden = !selected;
    if (!selected) {
      get('event-source').removeAttribute('href');
      return;
    }
    const point = next.section.points.find(p => p.event.id === id);
    const original = selected.depth < 0 ? ' (shown at surface)' : '';
    const magnitude = 'M' + selected.mag.toFixed(1) + ' · ' + selected.depth + ' km' + original;
    const location = selected.place || 'Location not reported';
    const when = utc.format(selected.ms) + ' UTC';
    const relation = point ? format.format(Math.round(point.km)) + ' km from A' : 'Outside this cut';
    put(get('event-mag'), magnitude);
    put(get('event-place'), location);
    put(get('event-date'), when);
    get('event-date').dateTime = new Date(selected.ms).toISOString();
    put(get('event-coords'), coordinate(selected.lat, 'N', 'S') + ' · ' + coordinate(selected.lon, 'E', 'W'));
    put(get('event-cut'), relation);
    get('event-source').href = 'https://earthquake.usgs.gov/earthquakes/eventpage/' + encodeURIComponent(selected.id) + '/overview';
    put(speak, [location, magnitude, when, relation].join('. '));
  }

  function updateGuide(next) {
    const points = next.section.points;
    recommended = null;
    let deepest = null, largest = null, deep = 0;
    for (const {event} of points) {
      if (!deepest || event.depth > deepest.depth) deepest = event;
      if (!largest || event.mag > largest.mag) largest = event;
      if (event.depth >= 300) deep++;
    }
    const name = next.cut.label;
    const guide = get('guide');
    if (!points.length) {
      put(guide, 'No earthquakes match this cut. Change the depth, magnitude or years, or choose another location.');
      inspect.hidden = true;
      return;
    }
    // Guide the reader to an actual event in the current slice, never a stale
    // example that has been excluded by a year or magnitude filter.
    recommended = next.state.cutId === 'japan' ? largest : deepest;
    const {years, depth, minMag, cutId} = next.state;
    const unfiltered = years[0] === START && years[1] === END && depth === 'all' && minMag === 5.5;
    let copy;
    if (unfiltered && cutId === 'tonga') {
      copy = 'Follow the band from Tonga towards Fiji. Of the ' + format.format(deep) +
        ' deep earthquakes in this cut, ' + format.format(points.filter(p => p.event.depth >= 500).length) +
        ' began at least 500 km down.';
    } else if (unfiltered && cutId === 'japan') {
      copy = 'Depth and magnitude tell different stories. The M' + largest.mag.toFixed(1) +
        ' Tōhoku earthquake began ' + largest.depth + ' km down, while this cut reaches ' + deepest.depth + ' km.';
    } else if (unfiltered && cutId === 'andes') {
      copy = 'Look for the gap in the Andes. This cut has no events between 359 and 559 km. That is a gap in this sample, not a boundary.';
    } else if (points.length === 1) {
      copy = 'One earthquake matches this ' + name + ' cut, at a depth of ' + deepest.depth + ' km.';
    } else {
      copy = 'In the ' + name + ' cut, ' + format.format(deep) + ' of ' + format.format(points.length) +
        ' matching earthquakes reached at least 300 km. Select any dot for its USGS record.';
    }
    put(guide, copy);
    inspect.hidden = false;
    put(inspect, 'Inspect M' + recommended.mag.toFixed(1) + ' at ' + recommended.depth + ' km');
  }

  function update(next) {
    if (!alive) return;
    const prev = vm;
    vm = next;
    const {state, section, filtered} = next;
    if (!prev || prev.state.fold !== state.fold) updateFold(state.fold);
    const changed = !prev || prev.filtered !== filtered || prev.section !== section;
    if (changed) {
      setPressed(cutButtons, 'cut', state.cutId);
      setPressed(depthButtons, 'depth', state.depth);
      mag.value = String(state.minMag);
      reset.disabled = state.years[0] === START && state.years[1] === END && state.depth === 'all' && state.minMag === 5.5;
      put(get('number-world'), format.format(filtered.length));
      put(get('number-cut'), format.format(section.points.length));
      put(get('cut-width'), String(next.cut.widthKm));
      updateBrush(next);
      updateGuide(next);
      if (!state.selectedId) put(speak, format.format(filtered.length) + ' earthquakes worldwide, ' +
        format.format(section.points.length) + ' in the ' + next.cut.label + ' cut.');
    }
    if (changed || prev.state.selectedId !== state.selectedId) {
      showSelection(next);
      if (!changed && !state.selectedId) put(speak, 'Selection cleared.');
    }
  }
  function destroy() {
    alive = false;
    stop();
    listeners.splice(0).forEach(remove => remove());
    if (dialog.open) dialog.close();
  }
  return {update, render:update, destroy};
}
