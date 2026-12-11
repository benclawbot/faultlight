/* Faultlight · trench-normal earthquake sections. No external dependencies.
   Catalog rows: [epochMs, longitude, latitude, depthKm, magnitude, id, place?].
   Profile axes are surface arc distance and reported depth (not a Cartesian
   slice through a spherical Earth). Every mark is a catalog event. */
const RAD = Math.PI / 180, KM = 6371.0088; // IUGG mean Earth radius
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const dot = (u, v) => u[0]*v[0] + u[1]*v[1] + u[2]*v[2];
const cross = (u, v) => [u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0]];
const unit = (v) => { const scale = 1 / Math.hypot(...v); return v.map(n => n * scale); };
const xyz = (lon, lat) => {
  const a = lon * RAD, b = lat * RAD, c = Math.cos(b);
  return [c * Math.cos(a), c * Math.sin(a), Math.sin(b)];
};

/** Build a shortest-arc section. Width is the *full* corridor, not a radius. */
export function makeTransect(spec) {
  const start = xyz(...spec.from), end = xyz(...spec.to);
  const axis = cross(start, end);
  const lengthKm = KM * Math.atan2(Math.hypot(...axis), dot(start, end));
  if (!(lengthKm > 0 && lengthKm < Math.PI * KM && spec.widthKm > 0))
    throw new RangeError('A transect needs two distinct, non-antipodal ends and a positive width.');
  const normal = unit(axis), forward = cross(normal, start);
  const mid = unit(start.map((n, i) => n + end[i]));
  const center = [Math.atan2(mid[1], mid[0]) / RAD, Math.asin(clamp(mid[2], -1, 1)) / RAD];
  // A cheap spherical cap enclosing the entire swath rejects distant events.
  const cap = Math.cos(Math.min(Math.PI, (lengthKm + spec.widthKm) / (2 * KM))) - 1e-12;
  function project(lon, lat) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90) return null;
    const point = xyz(lon, lat);
    if (dot(point, mid) < cap) return null;
    const crossKm = KM * Math.asin(clamp(dot(point, normal), -1, 1));
    if (Math.abs(crossKm) > spec.widthKm / 2 + 1e-7) return null;
    const xKm = KM * Math.atan2(dot(point, forward), dot(point, start));
    if (xKm < -1e-7 || xKm > lengthKm + 1e-7) return null;
    return {xKm: clamp(xKm, 0, lengthKm), crossKm};
  }
  return Object.freeze({...spec, center, lengthKm, project});
}

export const transects = [
  {
    id: 'tonga', name: 'Tonga', from: [-171.2, -20.8], to: [177.8, -19], widthKm: 400,
    start: 'Pacific', end: 'Fiji', note: 'The Pacific plate sinks west beneath Tonga. Look for a trail of earthquakes reaching deep into the mantle toward Fiji.',
  },
  {
    id: 'japan', name: 'Japan', from: [146.8, 37.5], to: [129.7, 42.6], widthKm: 400,
    start: 'Pacific', end: 'East Asia', note: 'The Pacific plate dives west beneath northern Honshu. The shallow earthquakes cluster offshore, while deeper ones extend beneath the Sea of Japan.',
  },
  {
    id: 'andes', name: 'Andes', from: [-73.2, -20.2], to: [-61.5, -19.2], widthKm: 400,
    start: 'Pacific', end: 'Bolivia', note: 'Here the Nazca plate sinks east beneath South America. Deep events beneath Bolivia can be separated from the shallower band by a striking gap.',
  },
].map(makeTransect);

export function sampleSection(rows, transect) {
  const points = [];
  for (const row of rows) {
    if (!row || !Number.isFinite(row[3]) || !Number.isFinite(row[4]) || !Number.isFinite(row[0])) continue;
    const p = transect.project(row[1], row[2]);
    if (p) points.push({...p, row});
  }
  return points.sort((a, b) => a.xKm - b.xKm || a.row[3] - b.row[3] || a.row[0] - b.row[0]);
}

const depthColor = z => z < 70 ? '#966011' : z < 300 ? '#a82819' : '#08768a';
const num = n => n.toLocaleString('en-US', {maximumFractionDigits: 2});
const utc = new Intl.DateTimeFormat('en-GB', {timeZone:'UTC',year:'numeric',month:'short',day:'numeric'});
const coords = ([lon, lat]) => Math.abs(lat) + '°' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lon) + '°' + (lon >= 0 ? 'E' : 'W');
const round = n => Math.round(n * 10) / 10;
const safeColor = c => /^#[a-f\d]{3,8}$/i.test(c) ? c : '#191711';
const bands = ['Shallow', 'Intermediate', 'Deep'];
const band = z => z < 70 ? 0 : z < 300 ? 1 : 2;


// Use the same physical axes when space allows, and explicitly label any
// different vertical scale. The aligned horizontal ticks measure surface km.
function layout(width, points, profile) {
  const left = width < 420 ? 37 : 63;
  const right = width - (width < 400 ? 14 : 23);
  const top = 42, span = right - left;
  let minZ = 0, maxZ = 700;
  for (const p of points) {
    minZ = Math.min(minZ, p.row[3]);
    maxZ = Math.max(maxZ, p.row[3]);
  }
  minZ = Math.floor(minZ / 10) * 10;
  maxZ = Math.ceil(maxZ / 100) * 100;
  const natural = span * (maxZ - minZ) / profile.lengthKm;
  const plotHeight = clamp(natural, 213, 363);
  const bottom = top + plotHeight, height = Math.ceil(bottom + 49);
  const x = v => left + span * v / profile.lengthKm;
  const y = v => top + plotHeight * (v - minZ) / (maxZ - minZ);
  for (const p of points) {
    p.x = round(x(p.xKm));
    p.y = round(y(p.row[3]));
    p.r = round((width < 520 ? 1.42 : 1.8) + Math.max(0, p.row[4] - 5.5) ** 1.3 * (width < 520 ? 1.1 : 1.6));
  }
  return {left, right, top, bottom, height, width, span, x, y, minZ, maxZ, scale:plotHeight / natural};
}

// SVG keeps fine detail and typography sharp at any pixel ratio. Geometry and
// trusted preset names only; catalog text goes to textContent outside the SVG.
function plot(g, points, profile, color) {
  const {width, height, left, right, span, top, bottom, maxZ, x, y} = g;
  const tight = width < 410;
  const line = (x1, y1, x2, y2, c, dash = '') =>
    '<path d="M' + round(x1) + ' ' + round(y1) + 'L' + round(x2) + ' ' + round(y2) + '" stroke="' + c + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
  const label = (x1, y1, s, anchor = 'middle', c = '#3b362c', attr = '') =>
    '<text x="' + round(x1) + '" y="' + round(y1) + '" text-anchor="' + anchor + '" fill="' + c + '" ' + attr + '>' + s + '</text>';
  let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" aria-hidden="true" style="display:block;width:100%;height:auto;pointer-events:none;overflow:visible" font-family="ui-monospace,Consolas,monospace" font-size="' + (tight ? 10 : 11) + '">';
  // Colour is reserved for observations. Fine rules are never plate models.
  s += '<rect width="' + span + '" height="' + round(bottom - top) + '" x="' + left + '" y="' + top + '" fill="#f2ebdb"/>';
  const axisColor = '#302c23';
  const grid = '#c9bfa9';
  if (width >= 420) {
    s += '<text transform="translate(14 ' + round((top+bottom)/2) + ') rotate(-90)" text-anchor="middle" fill="#302c23" letter-spacing="1.25">DEPTH (km)</text>';
  }
  const step = profile.lengthKm / Math.max(1, span / (tight ? 68 : 88));
  const tick = [100, 200, 250, 300, 400, 500, 750, 1000, 1500].find(n => n >= step) || 1500;
  for (let d = 0; d < profile.lengthKm; d += tick) {
    const xx = x(d);
    if (xx > right - 40) break;
    s += line(xx, top, xx, bottom + 5, d ? grid : axisColor);
    s += label(xx, bottom + 19, num(d));
  }
  s += line(right, top, right, bottom + 5, axisColor);
  s += label(right, bottom + 19, num(Math.round(profile.lengthKm)), 'end');
  s += label(left + span / 2, bottom + 38, 'DISTANCE ALONG SECTION (km)', 'middle', '#3b362c', 'letter-spacing="1"');
  for (let z = 0; z <= maxZ; z += 100) {
    const yy = y(z);
    if (z === 100 && y(100) - y(70) < 16) continue;
    if (z !== 300) s += line(left, yy, right, yy, (!z || z === maxZ) ? axisColor : grid);
    s += line(left-5, yy, left, yy, axisColor);
    s += label(left - 9, yy + 4, num(z), 'end');
  }
  for (const z of [70, 300]) {
    const yy = y(z);
    s += line(left, yy, right, yy, '#79715f', '4 5');
    if (z === 70) s += label(left - 9, yy + 4, '70', 'end');
  }
  if (width < 420) s += label(left - 9, 23, '↓km', 'end', '#302c23');
  s += label(left + 2, 23, profile.start.toUpperCase(), 'start', '#191711', 'letter-spacing="1.2" font-weight="bold"');
  s += label(right, 23, profile.end.toUpperCase(), 'end', '#191711', 'letter-spacing="1.2" font-weight="bold"');
  const a = left + 69, b = right - profile.end.length * 8 - 14;
  if (b - a > 30) s += line(a, 19, b, 19, axisColor) + line(b-5,15,b,19,axisColor) + line(b-5,23,b,19,axisColor);
  // Small events first so high magnitudes cannot be completely obscured.
  for (const p of points.slice().sort((a,b) => a.row[4] - b.row[4])) {
    const tone = safeColor(color(p.row[3]));
    s += '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + p.r + '" fill="' + tone + '" fill-opacity="' + (p.r >= 4 ? '.97' : '.82') + '" stroke="#f2ebdb" stroke-width="' + (p.r >= 4 ? .8 : .33) + '" stroke-opacity=".9"/>';
  }
  s += '<g data-fl-reticle="" fill="none"></g></svg>';
  return s;
}

function marker(p, g) {
  const r = Math.ceil(p.r + 5), halo = r + 3;
  return '<path d="M' + g.left + ' ' + p.y + 'H' + (p.x - halo) + 'M' + p.x + ' ' + (p.y + halo) + 'V' + round(g.bottom) + '" stroke="#191711" stroke-dasharray="2 4" opacity=".62"/>' +
    '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + r + '" stroke="#fff9e9" stroke-width="4" stroke-opacity=".96"/>' +
    '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + r + '" stroke="#191711" stroke-width="1.6"/>';
}

const styles = `
.flx {
  --s-line:#504938; --s-muted:#514a3b; --s-ink:#191711; --s-paper:#eee5d1;
  --s-accent:#a82819; --s-mono:var(--mono,ui-monospace,monospace);
  container:flx / inline-size; color:var(--s-ink); border:1px solid var(--s-line);
  background:var(--s-paper);color-scheme:light; border-top:2px solid var(--s-ink); min-width:0; font-size:15px; line-height:1.45;
}
.flx * {box-sizing:border-box}
.flx button, .flx a {display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;touch-action:manipulation}
.flx button {border:none;font:inherit;cursor:pointer;padding:0 15px;color:var(--s-muted);background:none;border-radius:0}
.flx button:disabled {cursor:default;opacity:.42}
.flx button:not(:disabled):hover {color:var(--s-ink);background:#1917110e}
.flx button:focus-visible,.flx [tabindex]:focus-visible,.flx a:focus-visible,.flx summary:focus-visible {outline:2px solid var(--s-accent);outline-offset:-2px}
.flx .flx-top {display:flex;align-items:center;justify-content:space-between;gap:14px;border-bottom:1px solid var(--s-line);background:var(--s-paper)}
.flx .flx-choices {display:flex;align-items:stretch}
.flx .flx-choices button {padding:0 24px;min-height:51px;font:600 13px/1.3 var(--s-mono);text-transform:uppercase;letter-spacing:.065em;position:relative;border-right:1px solid var(--s-line)}
.flx .flx-choices button[aria-pressed=true] {color:#fff7e6;background:var(--s-accent)}
.flx .flx-total,.flx .flx-kicker {font:600 11px/1.4 var(--s-mono);letter-spacing:.095em;text-transform:uppercase}
.flx .flx-total {color:var(--s-ink);margin-right:20px}
.flx .flx-choices button[aria-pressed=true]:focus-visible {outline-color:#fff7e6;outline-offset:-5px}
.flx .flx-layout {display:grid;grid-template-columns:minmax(0,1fr) clamp(248px,26%,330px);grid-template-rows:auto auto}
.flx .flx-chart {position:relative;min-width:0;display:flex;align-items:center;padding:10px 0 0 8px;background:var(--s-paper)}
.flx .flx-graphic {flex:1;cursor:crosshair;min-width:0;position:relative;user-select:none;-webkit-user-select:none;touch-action:pan-y pinch-zoom}
.flx .flx-graphic svg {display:block;width:100%;height:auto}
.flx .flx-empty {position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#eee5d1f2;border:1px solid var(--s-line);color:var(--s-muted);padding:12px 17px;text-align:center;width:min(83%,345px);text-wrap:balance;font-size:14px}
.flx .flx-insight {grid-area:1 / 2 / 3 / 3;border-left:1px solid var(--s-line);padding:clamp(17px,2.1cqi,27px);display:flex;flex-direction:column;justify-content:center;gap:19px}
.flx .flx-kicker {display:block;color:var(--s-accent);margin-bottom:9px}
.flx .flx-interpret {margin:0;font:400 clamp(18px,1.6cqi,21px)/1.31 var(--serif,Georgia,serif);letter-spacing:-.01em}
.flx .flx-breakdown {display:grid;gap:6px}
.flx .flx-share {display:flex;height:5px;overflow:hidden;background:#19171114;margin-bottom:5px}
.flx .flx-share span {min-width:0}
.flx .flx-depth {display:flex;gap:9px;align-items:center;font-size:14px;color:var(--s-ink)}
.flx .flx-depth i {height:8px;width:8px;border-radius:50%;flex:none}
.flx .flx-depth b {font:500 14px/1.3 var(--s-mono);color:var(--s-ink);margin-left:auto}
.flx .flx-shortcuts {display:flex;gap:0;border-block:1px solid var(--s-line)}
.flx .flx-shortcuts button {display:flex;flex-direction:column;flex:1;align-items:flex-start;text-align:left;border:0;padding:10px 9px;gap:4px;font:600 11px/1.4 var(--s-mono);text-transform:uppercase;letter-spacing:.05em}
.flx .flx-shortcuts button + button {border-left:1px solid var(--s-line)}
.flx .flx-shortcuts button:not(:disabled):hover strong {color:var(--s-accent)}
.flx .flx-shortcuts strong {font:400 20px/1.17 var(--serif,Georgia,serif);color:var(--s-ink);white-space:nowrap;text-transform:none;letter-spacing:0}
.flx .flx-inspector {border-top:1px solid var(--s-line);display:flex;align-items:center;gap:16px;padding:12px 18px;min-width:0}
.flx .flx-read {min-width:0;flex:1;display:grid;gap:3px}
.flx .flx-measure {font:600 14px/1.4 var(--s-mono);font-variant-numeric:tabular-nums}
.flx .flx-place {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;font-size:13px;color:var(--s-muted)}
.flx .flx-cursor {display:flex;align-items:center;gap:0}
.flx .flx-cursor button + button {border-left:0}
.flx .flx-cursor button {padding:0;width:44px;font:20px/1 var(--s-mono);background:none;border:1px solid var(--s-line);color:var(--s-ink)}
.flx .flx-link {text-decoration:underline;text-underline-offset:3px;font:600 13px/1.4 var(--s-mono);white-space:nowrap;color:var(--s-accent);min-width:61px}
.flx .flx-link:hover,.flx summary:hover {text-decoration:underline}
.flx [hidden] {display:none!important}
.flx .flx-foot {border-top:1px solid var(--s-line);font-size:13px;color:var(--s-muted);padding:2px 18px}
.flx .flx-foot summary {font:500 12px/1.6 var(--s-mono);color:var(--s-ink)}
.flx summary {cursor:pointer;line-height:1.6;padding:11px 0}
.flx .flx-method {max-width:90ch;padding:0 0 12px;line-height:1.55}
.flx .flx-method p {margin:0 0 7px}
@container flx (max-width:775px) {
  .flx .flx-layout {display:flex;flex-direction:column}
  .flx .flx-insight {border-left:0;border-top:1px solid var(--s-line);display:grid;grid-template-columns:1.2fr 1fr;gap:15px;align-items:center}
  .flx .flx-note {grid-row:span 2}
  .flx .flx-chart {padding:6px 0 0}
  .flx .flx-total {margin-right:15px}
  .flx .flx-choices button {padding:0 18px}
}
@container flx (max-width:539px) {
  .flx .flx-top {display:block}
  .flx .flx-choices button {flex:1;min-height:46px;padding:0 8px;font-size:12px}
  .flx .flx-choices button:last-child {border-right:0}
  .flx .flx-total {display:none}
  .flx .flx-insight {display:flex;align-items:stretch;gap:16px;padding:16px 14px}
  .flx .flx-inspector {display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;row-gap:2px;column-gap:8px;padding:11px 14px 8px}
  .flx .flx-read {grid-column:span 2}
  .flx .flx-place {line-height:1.6}
  .flx .flx-measure {font-size:13px}
  .flx .flx-link {justify-self:start}
  .flx .flx-cursor {justify-self:end}
  .flx .flx-foot {padding:0 14px;font-size:12px}
  .flx .flx-kicker {margin-bottom:6px}
}
`;

const shell = `
<div class="flx-top">
  <div class="flx-choices" role="group" aria-label="Cross-section location"></div>
  <span class="flx-total"></span>
</div>
<div class="flx-layout">
  <div class="flx-chart">
    <div class="flx-graphic" tabindex="0" role="slider" aria-orientation="horizontal"></div>
    <div class="flx-empty" hidden>No events in this slice. Try another region or widen the filters above.</div>
  </div>
  <div class="flx-inspector">
    <div class="flx-read"><span class="flx-measure"></span><span class="flx-place"></span></div>
    <a class="flx-link" target="_blank" rel="noopener noreferrer" hidden>USGS ↗</a>
    <div class="flx-cursor">
      <button type="button" aria-label="Previous earthquake along section" title="Previous earthquake">←</button>
      <button type="button" aria-label="Next earthquake along section" title="Next earthquake">→</button>
    </div>
  </div>
  <div class="flx-insight">
    <div class="flx-note"><span class="flx-kicker"></span><p class="flx-interpret"></p></div>
    <div class="flx-breakdown">
      <div class="flx-share" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="flx-depth"><i></i>Shallow<b></b></div>
      <div class="flx-depth"><i></i>Intermediate<b></b></div>
      <div class="flx-depth"><i></i>Deep<b></b></div>
    </div>
    <div class="flx-shortcuts">
      <button type="button" title="Inspect largest magnitude">Largest<strong></strong></button>
      <button type="button" title="Inspect deepest origin">Deepest<strong></strong></button>
    </div>
  </div>
</div>
<details class="flx-foot">
  <summary></summary>
  <div class="flx-method">
    <p class="flx-route"></p>
    <p class="flx-units"></p>
    <p>Marks grow with magnitude and may overlap. The diagram plots observations, not a fitted plate surface. Depths are catalog estimates; reference levels and uncertainty vary.</p>
    <p>Tap a dot or use the arrows to inspect it. With the chart focused, use Home and End to reach either end and Enter to select the event on the globe.</p>
  </div>
</details>`;

/**
 * Mount one self-contained section. Only user actions invoke callbacks:
 * onViewChange receives the full transect; onPick the untouched catalog row.
 */
export function makeSection(container, {onPick, onViewChange, colorForDepth = depthColor} = {}) {
  const root = document.createElement('div');
  root.className = 'flx';
  root.innerHTML = '<style>' + styles + '</style>' + shell;
  container.replaceChildren(root);
  const $ = s => root.querySelector(s);
  const all = s => Array.from(root.querySelectorAll(s));
  const graphic = $('.flx-graphic');
  const [prev, next] = all('.flx-cursor button');
  const [largest, deepest] = all('.flx-shortcuts button');
  const counts = all('.flx-depth b'), shares = all('.flx-share span');
  const measure = $('.flx-measure'), place = $('.flx-place'), link = $('.flx-link');
  const color = z => {
    const ink = safeColor(colorForDepth(z));
    // A globe rendered on black can supply luminous colors unsuitable for paper.
    return /^#(ffd078|ff7558|54dce3)$/i.test(ink) ? depthColor(z) : ink;
  };
  const colors = [0, 70, 300].map(color);
  all('.flx-depth i').forEach((dot, i) => {
    dot.style.backgroundColor = shares[i].style.backgroundColor = colors[i];
  });
  let profile = transects[0], rows = [], points = [], frame = null, reticle = null;
  let biggest = -1, lowest = -1, active = -1, pinned = -1, chosen = null;
  let destroyed = false;
  const choices = transects.map(t => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t.name;
    b.addEventListener('click', () => {
      setTransect(t.id);
      onViewChange?.(t);
    });
    $('.flx-choices').append(b);
    return b;
  });
  const activeIndex = () => {
    if (chosen == null) return biggest;
    const i = points.findIndex(p => p.row[5] === chosen);
    return i < 0 ? biggest : i;
  };
  const show = (i, force = false) => {
    if (!force && active === i) return;
    active = i;
    const p = points[i];
    prev.disabled = i <= 0;
    next.disabled = !p || i >= points.length - 1;
    if (reticle) reticle.innerHTML = p ? marker(p, frame) : '';
    link.hidden = !p || !p.row[5];
    graphic.setAttribute('aria-valuenow', p ? i + 1 : 0);
    if (!p) {
      graphic.setAttribute('aria-valuetext','No matching events');
      measure.style.color = '';
      measure.textContent = 'No earthquake selected';
      place.textContent = profile.name + ' · 0 events';
      place.removeAttribute('title');
      link.removeAttribute('href');
      return;
    }
    const [time,lon,lat,z,mag,id,title] = p.row;
    const where = title || coords([lon,lat]);
    const day = utc.format(time);
    measure.textContent = 'M' + mag.toFixed(1) + ' · ' + num(z) + ' km · ' + day;
    measure.style.color = color(z);
    place.textContent = place.title = where;
    graphic.setAttribute('aria-valuetext', [
      where, day + ' UTC', 'magnitude ' + mag.toFixed(1), num(z) + ' km deep',
      num(Math.round(p.xKm)) + ' km along section', 'event ' + (i+1) + ' of ' + points.length
    ].join(', '));
    if (id) {
      link.href = 'https://earthquake.usgs.gov/earthquakes/eventpage/' + encodeURIComponent(id) + '/overview';
      link.setAttribute('aria-label', 'USGS catalog record: ' + where + ', ' + day + ' (opens in new tab)');
    }
  };
  function resize(force = false) {
    if (destroyed) return;
    const width = Math.max(216, Math.floor(graphic.clientWidth || container.clientWidth || 640));
    if (frame && width === frame.width && force !== true) return;
    frame = layout(width, points, profile);
    graphic.innerHTML = plot(frame, points, profile, color);
    reticle = graphic.querySelector('[data-fl-reticle]');
    const scale = frame.scale.toFixed(2) + '×';
    $('.flx-foot summary').textContent = profile.widthKm + ' km wide · Vertical scale ' + scale + ' · Method';
    $('.flx-route').textContent = profile.start + ' (' + coords(profile.from) + ') → ' + profile.end +
      ' (' + coords(profile.to) + '). This ' + num(Math.round(profile.lengthKm)) +
      ' km route follows a great circle on a sphere of radius 6,371 km. Earthquakes within ' +
      (profile.widthKm / 2) + ' km of either side project perpendicularly onto that arc, between the endpoints.';
    $('.flx-units').textContent = 'Horizontal: distance along the surface. Vertical: reported depth in km, increasing downwards. A vertical kilometre is drawn ' +
      scale + ' the length of a horizontal kilometre. The dashed lines separate shallow (<70 km), intermediate (70 to <300 km) and deep (≥300 km) origins.';
    show(active, true);
  }
  function fill() {
    points = sampleSection(rows, profile);
    const n = points.length, totals = [0,0,0];
    biggest = lowest = n ? 0 : -1;
    points.forEach(({row}, i) => {
      totals[band(row[3])]++;
      if (row[4] > points[biggest].row[4]) biggest = i;
      if (row[3] > points[lowest].row[3]) lowest = i;
    });
    choices.forEach((b,i) => b.setAttribute('aria-pressed', String(transects[i] === profile)));
    counts.forEach((b,i) => {
      b.textContent = num(totals[i]);
      shares[i].style.width = (n ? totals[i] / n * 100 : 0) + '%';
    });
    const amount = num(n) + (n === 1 ? ' event' : ' events');
    $('.flx-total').textContent = 'Plate II.' + String.fromCharCode(65 + transects.indexOf(profile)) + '  /  ' + amount;
    $('.flx-kicker').textContent = n ? amount + ' · ' + num(round(100 * totals[2] / n)) + '% deep' : profile.name + ' · Regional context';
    $('.flx-interpret').textContent = profile.note;
    largest.disabled = deepest.disabled = !n;
    largest.querySelector('strong').textContent = n ? 'M' + points[biggest].row[4].toFixed(1) : '—';
    deepest.querySelector('strong').textContent = n ? num(points[lowest].row[3]) + ' km' : '—';
    $('.flx-empty').hidden = n !== 0;
    graphic.setAttribute('aria-label', profile.name + ' section: ' + amount + '. Select by distance using arrow keys.');
    graphic.setAttribute('aria-valuemin', n ? 1 : 0);
    graphic.setAttribute('aria-valuemax', n);
    graphic.setAttribute('aria-disabled', String(n === 0));
    graphic.tabIndex = n ? 0 : -1;
    graphic.style.cursor = n ? 'crosshair' : 'default';
    active = pinned = activeIndex();
    resize(true);
  }
  function setTransect(input) {
    const next = transects.find(t => t.id === (input?.id || input));
    if (!next || destroyed) return false;
    if (next !== profile) { profile = next; fill(); }
    return true;
  }
  function commit(i) {
    if (!points[i]) return;
    chosen = points[i].row[5];
    show(pinned = i);
    onPick?.(points[i].row);
  }
  function nearest(ev) {
    const rect = graphic.getBoundingClientRect();
    if (!frame || !rect.width || !rect.height) return -1;
    const x = (ev.clientX - rect.left) * frame.width / rect.width;
    const y = (ev.clientY - rect.top) * frame.height / rect.height;
    let candidate = -1, score = Infinity;
    const pad = ev.pointerType === 'mouse' ? 12 : 23;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const d = (x - p.x) ** 2 + (y - p.y) ** 2;
      if (d <= (p.r + pad) ** 2 && d < score) { candidate = i; score = d; }
    }
    return candidate;
  }
  graphic.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const i = nearest(e);
    show(i < 0 ? pinned : i);
  });
  graphic.addEventListener('pointerleave', () => show(pinned));
  graphic.addEventListener('click', e => commit(nearest(e)));
  graphic.addEventListener('keydown', e => {
    if (!points.length || e.altKey || e.ctrlKey || e.metaKey) return;
    let i = active;
    switch (e.key) {
      case 'ArrowRight': case 'ArrowUp': i++; break;
      case 'ArrowLeft': case 'ArrowDown': i--; break;
      case 'PageUp': i+=10; break;
      case 'PageDown': i-=10; break;
      case 'Home': i = 0; break;
      case 'End': i = points.length - 1; break;
      case 'Enter': case ' ': e.preventDefault(); commit(active); return;
      case 'Escape': i = activeIndex(); break;
      default: return;
    }
    e.preventDefault();
    show(pinned = clamp(i, 0, points.length - 1));
  });
  prev.addEventListener('click', () => commit(active - 1));
  next.addEventListener('click', () => commit(active + 1));
  largest.addEventListener('click', () => commit(biggest));
  deepest.addEventListener('click', () => commit(lowest));
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => resize());
  if (observer) observer.observe(graphic);
  else window.addEventListener('resize', resize);
  fill();
  return {
    setEvents(events) {
      if (destroyed) return;
      rows = events || [];
      fill();
    },
    setTransect,
    select(row) {
      if (destroyed) return;
      chosen = Array.isArray(row) ? row[5] : row?.id ?? row ?? null;
      show(pinned = activeIndex());
    },
    resize,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      observer?.disconnect();
      if (!observer) window.removeEventListener('resize', resize);
      root.remove();
      points = rows = [];
      reticle = frame = null;
    }
  };
}
