/**
 * Faultlight • orthographic Earth, in CSS pixels. No network or framework.
 * Coordinates are geocentric unit vectors, +Y north and +Z at 0°N 0°E.
 * Rows: [epochMs, longitude, latitude, depthKm, magnitude, id, ...].
 * Epicentres are on the surface; colour, not radial position, encodes depth.
 */
const DEG = Math.PI / 180, TAU = Math.PI * 2;
const COLORS = ['#ffd078', '#ff7558', '#54dce3'];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = lon => (lon % 360 + 540) % 360 - 180;
const band = depth => depth < 70 ? 0 : depth < 300 ? 1 : 2;
export const depthColor = depthKm => COLORS[band(depthKm)];
const size = m => .76 * 2 ** ((m - 5.5) * .76);
const home = {lon: 170, lat: 14, zoom: 1};

function unit(lon, lat) {
  const a = lon * DEG, b = lat * DEG, c = Math.cos(b);
  return [c * Math.sin(a), Math.sin(b), c * Math.cos(a)];
}
function basis({lon, lat}) {
  return {
    s: Math.sin(lon * DEG), c: Math.cos(lon * DEG),
    a: Math.sin(lat * DEG), b: Math.cos(lat * DEG)
  };
}

function lines(points, ring = false, tolerance = 0) {
  const vertices = [];
  let area = 0, prev = points[points.length - 1];
  for (const curr of points) {
    const [lon, lat] = curr;
    area += prev[0]*lat - prev[1]*lon;
    prev = curr;
    const [x,y,z] = unit(lon, lat), seam = Math.abs(lon) >= 179.999;
    const n = vertices.length;
    if (tolerance && n && !seam && !vertices[n-1] &&
        (x-vertices[n-4])**2 + (y-vertices[n-3])**2 + (z-vertices[n-2])**2 < tolerance) continue;
    vertices.push(x,y,z,seam ? 1 : 0);
  }
  // Closed GeoJSON rings repeat the first vertex. Store the closure implicitly.
  const n = vertices.length;
  if (ring && vertices[0] === vertices[n-4] && vertices[1] === vertices[n-3] && vertices[2] === vertices[n-2]) vertices.length -= 4;
  if (vertices.length < (ring ? 12 : 8)) return null;
  return {v: new Float32Array(vertices), ring, ccw: area > 0};
}

function geography(geoJSON) {
  const full = [], light = [];
  function visit(g) {
    if (!g) return;
    switch (g.type) {
      case 'FeatureCollection': g.features.forEach(visit); return;
      case 'Feature': visit(g.geometry); return;
      case 'GeometryCollection': g.geometries.forEach(visit); return;
      case 'MultiPolygon': g.coordinates.forEach(p => visit({type:'Polygon', coordinates:p})); return;
      case 'Polygon': case 'LineString': case 'MultiLineString': {
        const list = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
        for (const p of list) {
          const ring = g.type === 'Polygon';
          if (p.length < 2) continue;
          const a = lines(p, ring), b = lines(p, ring, .008 ** 2);
          if (a) full.push(a);
          if (b) light.push(b);
        }
      }
    }
  }
  visit(geoJSON);
  return {full, light};
}

function graticule() {
  const major = [], minor = [];
  for (let lat=-75; lat<=75; lat+=15) {
    const pts = [];
    for (let lon=-180; lon<=180; lon++) pts.push([lon,lat]);
    (lat === 0 ? major : minor).push(lines(pts));
  }
  for (let lon=-180; lon<180; lon+=15) {
    const pts = [];
    for (let lat=-90; lat<=90; lat++) pts.push([lon,lat]);
    minor.push(lines(pts));
  }
  return {major,minor};
}

/**
 * Clip each coastline at the limb. Connecting the first and last point with
 * a straight chord would put enormous wedges of land on the ocean. Instead,
 * each exit continues around the horizon to the next entry in ring order
 * (clockwise for Natural Earth's exterior rings). The horizon is never
 * stroked as coast; neither are artificial seams through the dateline.
 */
function projectLines(lines, {s,c,a,b}, r, fillLand) {
  const ink = new Path2D(), land = fillLand ? new Path2D() : null;
  let xy = new Float64Array(0);
  for (const {v,ring,ccw} of lines) {
    const n = v.length;
    if (xy.length < n) xy = new Float64Array(n);
    let hidden = -1, visible = false;
    for (let i=0; i<n; i+=4) {
      const w = s*v[i] + c*v[i+2];
      xy[i] = r*(c*v[i]-s*v[i+2]);
      xy[i+1] = r*(a*w-b*v[i+1]);
      xy[i+2] = b*w + a*v[i+1];
      if (xy[i+2] < 0) hidden = i;
      else visible = true;
    }
    if (!visible) continue;
    const closed = ring && land;
    if (hidden === -1) {
      ink.moveTo(xy[0],xy[1]);
      if (closed) land.moveTo(xy[0],xy[1]);
      for (let i=4; i<n; i+=4) {
        if (v[i-1] && v[i+3]) ink.moveTo(xy[i],xy[i+1]);
        else ink.lineTo(xy[i],xy[i+1]);
        if (closed) land.lineTo(xy[i],xy[i+1]);
      }
      if (closed) {
        land.closePath();
        if (!(v[n-1] && v[3])) ink.lineTo(xy[0],xy[1]);
      }
      continue;
    }
    const fragments = [];
    let prev = ring ? hidden : 0, part;
    if (xy[prev+2] >= 0) ink.moveTo(xy[prev],xy[prev+1]);
    for (let k=4; k<=(ring ? n : n-4); k+=4) {
      const i = prev+4 === n ? 0 : prev+4;
      const z0 = xy[prev+2], z1 = xy[i+2];
      const seam = v[prev+3] && v[i+3];
      if ((z0<0) !== (z1<0)) {
        const t = z0 / (z0-z1);
        const angle = Math.atan2((1-t)*xy[prev+1]+t*xy[i+1], (1-t)*xy[prev]+t*xy[i]);
        const x = r*Math.cos(angle), y = r*Math.sin(angle);
        if (z1>=0) {
          ink.moveTo(x,y);
          if (closed) {
            part = {angle, begin:i, x, y, used:false};
            fragments.push(part);
          }
        } else {
          if (!seam) ink.lineTo(x,y);
          if (closed) Object.assign(part,{end:i,exit:angle,ex:x,ey:y});
        }
      }
      if (z1>=0) {
        if (seam) ink.moveTo(xy[i],xy[i+1]);
        else ink.lineTo(xy[i],xy[i+1]);
      }
      prev = i;
    }
    for (const first of fragments) {
      if (first.used) continue;
      land.moveTo(first.x,first.y);
      part = first;
      while (!part.used) {
        part.used = true;
        for (let i=part.begin; i!==part.end; i=(i+4)%n) land.lineTo(xy[i],xy[i+1]);
        land.lineTo(part.ex,part.ey);
        let nearest = Infinity, next = first;
        for (const f of fragments) {
          if (f.used && f!==first) continue;
          const d = ((ccw ? -1 : 1)*(f.angle-part.exit)+TAU) % TAU;
          if (d<nearest) { nearest=d; next=f; }
        }
        if (nearest > 1e-10) land.arc(0,0,r,part.exit,next.angle,ccw);
        part = next;
      }
      land.closePath();
    }
  }
  return {ink,land};
}

function paintEarth(ctx, r, basis, world, grid, quick) {
  const circle = new Path2D();
  circle.arc(0,0,r,0,TAU);
  const stroke = (path, style, width) => {
    ctx.strokeStyle=style; ctx.lineWidth=width; ctx.stroke(path);
  };
  function radial(x,y,inner,outer,stops) {
    const g=ctx.createRadialGradient(x*r,y*r,inner*r,x*r,y*r,outer*r);
    for (const [at,color] of stops) g.addColorStop(at,color);
    return g;
  }
  // An engraved limb on paper, with four bearing indexes and fine divisions.
  // The scale is fixed to the view, not a representation of plate boundaries.
  ctx.save();
  const outer=new Path2D(), ticks=new Path2D(), marks=new Path2D();
  outer.arc(0,0,r*1.058,0,TAU);
  for (let i=0;i<180;i++) {
    const a=i*TAU/180, x=Math.sin(a)*r, y=-Math.cos(a)*r;
    const mark = i%5===0 ? marks : ticks;
    const length=i%45===0 ? .044 : i%15===0 ? .036 : i%5===0 ? .024 : .012;
    mark.moveTo(x*1.058,y*1.058);
    mark.lineTo(x*(1.058-length),y*(1.058-length));
  }
  stroke(outer,'#101827bb',.8);
  stroke(ticks,'#10182788',.58);
  stroke(marks,'#101827d6',.95);
  ctx.restore();
  ctx.fillStyle=radial(-.42,-.56,0,1.68,[[0,'#182f55'],[.45,'#0e1e3b'],[.75,'#07132b'],[1,'#020a19']]);
  ctx.fill(circle);
  ctx.save();
  ctx.clip(circle);
  ctx.lineJoin='round'; ctx.lineCap='round';
  const {ink,land}=projectLines(quick ? world.light : world.full,basis,r,true);
  const scale = clamp(r/320,.65,1.55);
  if (!quick) {
    stroke(ink,'#7392d51e',4.8*scale);
    stroke(ink,'#b1b8d41f',2.4*scale);
  }
  ctx.fillStyle=radial(-.42,-.56,0,1.68,[[0,'#495a78'],[.40,'#334563'],[.72,'#1c2d4b'],[1,'#101d35']]);
  ctx.fill(land);
  stroke(ink,'#f7e9cba0',.65*scale);
  stroke(projectLines(grid.minor,basis,r,false).ink,'#dfdfdf33',.62);
  stroke(projectLines(grid.major,basis,r,false).ink,'#f8e9cb5f',.82);
  ctx.fillStyle=radial(0,0,0,1,[[0,'#00031300'],[.72,'#00041600'],[.91,'#00061838'],[.988,'#00041b85'],[1,'#00051e90']]);
  ctx.fill(circle);
  ctx.fillStyle=radial(0,0,0,1,[[0,'#96bafa00'],[.938,'#96bafa00'],[.984,'#7798ea23'],[.997,'#b4cafa50'],[1,'#f7e9cba0']]);
  ctx.fill(circle);
  ctx.restore();
  const rim = ctx.createLinearGradient(-r*.3,-r,r*.85,r*.85);
  rim.addColorStop(0,'#fff0cedb'); rim.addColorStop(.48,'#b6bee8ab'); rim.addColorStop(1,'#62709194');
  stroke(circle,'#070f21',2.4);
  stroke(circle,rim,.68);
}

// A small alpha mask per magnitude, reused across all three depth bands.
// Blending the masks in one ImageData buffer keeps 20k+ tiny points from
// causing thousands of canvas state changes or per-frame path allocations.
const rgb = COLORS.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)));
function marker(mag, scale, dpr) {
  const radius=size(mag)*scale, r=radius*dpr;
  const large=mag>=7, giant=mag>=8;
  const half=Math.ceil(r*(large ? 3.05 : 1)+.6);
  const side=2*half+1, alpha=new Uint8Array(side*side);
  const opacity=clamp(.58+(mag-5.5)*.19,.56,.98);
  for (let y=-half; y<=half; y++) {
    for (let x=-half; x<=half; x++) {
      const distance=Math.sqrt(x*x+y*y);
      const dot=clamp(r+.5-distance,0,1)*opacity;
      const glow=large ? .33*Math.max(0,1-distance/(r*3.05))**2 : 0;
      const ring=giant ? .8*clamp(.37*dpr+.5-Math.abs(distance-r*1.6),0,1) : 0;
      alpha[(y+half)*side+x+half]=Math.round(255*(1-(1-dot)*(1-glow)*(1-ring)));
    }
  }
  return {radius,alpha,half,side};
}

function stamp({data,width,height}, {alpha,half,side}, cx, cy, group, limb) {
  const color=rgb[group], left=cx-half, top=cy-half;
  const minX=Math.max(0,-left), maxX=Math.min(side,width-left);
  const minY=Math.max(0,-top), maxY=Math.min(side,height-top);
  for (let y=minY;y<maxY;y++) {
    let q=4*((top+y)*width+left+minX);
    for (let x=minX;x<maxX;x++,q+=4) {
      const src=alpha[y*side+x]*limb;
      if (!src) continue;
      const old=data[q+3];
      if (!old || src===255) {
        data[q]=color[0]; data[q+1]=color[1]; data[q+2]=color[2]; data[q+3]=src;
      } else {
        const total=src+old*(1-src/255), t=src/total;
        data[q]+=(color[0]-data[q])*t;
        data[q+1]+=(color[1]-data[q+1])*t;
        data[q+2]+=(color[2]-data[q+2])*t;
        data[q+3]=total;
      }
    }
  }
}

function normalized(next, fallback) {
  const valid = key => Number.isFinite(next[key]) ? next[key] : fallback[key];
  return {lon:wrap(valid('lon')),lat:clamp(valid('lat'),-90,90),zoom:clamp(valid('zoom'),.85,6)};
}

/** Create one interactive view. Geometry and events may be loaded separately. */
export function makeGlobe(canvas, options={}) {
  const ctx=canvas.getContext('2d');
  const backing=document.createElement('canvas'), scene=document.createElement('canvas');
  const bg=backing.getContext('2d'), ink=scene.getContext('2d');
  const start=normalized(options.view || home,home), grid=graticule();
  const cache=new WeakMap(), pointers=new Map(), listeners=[];
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const original={cursor:canvas.style.cursor,touchAction:canvas.style.touchAction,tabIndex:canvas.getAttribute('tabindex')};
  let world=geography(options.land), view={...start}, frame=0, animation, cooldown;
  let points=[], visible=[], selected=null, hover=null, pixels;
  let width=0,height=0,dpr=1,r=0,cx=0,cy=0,icons=[],iconScale=0;
  let backgroundDirty=true, pointsDirty=true, dragging=false, enabled=true, quick=false, dead=false;
  let moved=false, startPoint, previous;
  const getView=()=>({...view});
  const listen=(type,handler,flags)=>{
    canvas.addEventListener(type,handler,flags);
    listeners.push(()=>canvas.removeEventListener(type,handler,flags));
  };
  const schedule=()=>{
    if (!dead && !frame && width && height) frame=requestAnimationFrame(draw);
  };
  function refresh() {
    backgroundDirty=pointsDirty=true;
    schedule();
  }
  function change(next, motion=false) {
    view=normalized(next,view);
    r=.455*Math.min(width,height)*view.zoom;
    if (motion) {
      quick=true;
      clearTimeout(cooldown);
      cooldown=setTimeout(()=>{quick=false; refresh();},125);
    } else {
      quick=false; clearTimeout(cooldown);
    }
    refresh();
    options.onViewChange?.(getView());
  }
  function resize() {
    const box=canvas.getBoundingClientRect();
    if (box.width<=0 || box.height<=0) return;
    const density=Math.min(2.5,globalThis.devicePixelRatio || 1,Math.sqrt(2450000/(box.width*box.height)));
    if (width===box.width && height===box.height && dpr===density) return;
    width=box.width; height=box.height; dpr=density;
    cx=width/2; cy=height/2; r=.455*Math.min(width,height)*view.zoom;
    for (const layer of [canvas,scene]) {
      layer.width=Math.round(width*dpr); layer.height=Math.round(height*dpr);
    }
    pixels=ink.createImageData(canvas.width,canvas.height);
    iconScale=0; refresh();
  }
  function setEvents(rows) {
    const bins=[];
    for (const row of rows ?? []) {
      if (!row || row[1]==null || row[2]==null || row[3]==null || row[4]==null) continue;
      let p=cache.get(row);
      if (!p) {
        const [,lon,lat,depth,mag]=row;
        if (![lon,lat,depth,mag].every(Number.isFinite)) continue;
        const [x,y,z]=unit(lon,lat);
        const m=clamp(Math.round(mag*10),0,100);
        p={row,x,y,z,m,group:band(depth),sx:0,sy:0,radius:0};
        cache.set(row,p);
      }
      (bins[p.m] ??= []).push(p);
    }
    points=bins.flat();
    if (hover) setHover(null);
    pointsDirty=true; schedule();
  }
  function project(row) {
    if (!row) return null;
    const {s,c,a,b}=basis(view);
    const [x,y,z]=unit(row[1],row[2]), w=s*x+c*z;
    const left=cx+r*(c*x-s*z), top=cy+r*(a*w-b*y);
    return b*w+a*y>=0 && left>=0 && left<=width && top>=0 && top<=height ? {x:left,y:top} : null;
  }
  function renderPoints(pose) {
    pixels.data.fill(0);
    const {s,c,a,b}=pose;
    const scale=Math.round(20*clamp(Math.sqrt(r/315),.79,1.6))/20;
    if (iconScale!==scale) {iconScale=scale; icons=[];}
    visible.length=0;
    for (const p of points) {
      const w=s*p.x+c*p.z;
      const z=b*w+a*p.y;
      if (z<0) continue;
      const x=cx+r*(c*p.x-s*p.z), y=cy+r*(a*w-b*p.y);
      if (x<0||x>width||y<0||y>height) continue;
      p.sx=x; p.sy=y;
      visible.push(p);
      const sprite=icons[p.m] ??= marker(p.m/10,scale,dpr);
      p.radius=sprite.radius;
      stamp(pixels,sprite,Math.round(x*dpr),Math.round(y*dpr),p.group,Math.min(1,.35+z*13));
    }
    ink.putImageData(pixels,0,0);
  }
  function highlight(row,active) {
    const loc=project(row);
    if (!loc) return;
    const {x,y}=loc;
    const radius=Math.max(8,size(row[4])*iconScale+4.5);
    ctx.save(); ctx.scale(dpr,dpr); ctx.translate(x,y);
    ctx.beginPath(); ctx.arc(0,0,radius,0,TAU);
    ctx.strokeStyle='#00131ee6'; ctx.lineWidth=3.5; ctx.stroke();
    ctx.strokeStyle=active ? '#fffdf1' : '#ecfaf5cb'; ctx.lineWidth=1.4; ctx.stroke();
    if (active) {
      ctx.beginPath();
      for (let i=0;i<4;i++) {
        ctx.moveTo(radius+2.6,0);ctx.lineTo(radius+6.2,0);ctx.rotate(Math.PI/2);
      }
      ctx.lineWidth=1.7; ctx.stroke();
      ctx.fillStyle=depthColor(row[3]);
      ctx.beginPath(); ctx.arc(0,0,Math.max(2.3,size(row[4])*iconScale),0,TAU); ctx.fill();
    }
    ctx.restore();
  }
  function draw(now) {
    frame=0;
    if (dead) return;
    if (animation) {
      const {from,to,t,duration}=animation;
      const k=clamp((now-t)/duration,0,1);
      const u=k*k*(3-2*k);
      if (k<1) change({
        lon:from.lon+wrap(to.lon-from.lon)*u,
        lat:from.lat+(to.lat-from.lat)*u,
        zoom:Math.exp(Math.log(from.zoom)*(1-u)+Math.log(to.zoom)*u)
      },true);
      else {animation=null;change(to);}
    }
    const pose=basis(view);
    if (backgroundDirty) {
      const ratio=quick ? Math.min(dpr,1.2) : dpr;
      const w=Math.round(width*ratio),h=Math.round(height*ratio);
      if (backing.width!==w || backing.height!==h) {backing.width=w;backing.height=h;}
      else bg.clearRect(0,0,w,h);
      bg.save(); bg.scale(ratio,ratio); bg.translate(cx,cy);
      paintEarth(bg,r,pose,world,grid,quick);
      bg.restore();
      backgroundDirty=false;
    }
    if (pointsDirty) {renderPoints(pose); pointsDirty=false;}
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(backing,0,0,canvas.width,canvas.height);
    ctx.drawImage(scene,0,0);
    if (selected) highlight(selected,true);
    if (hover && hover!==selected) highlight(hover,false);
  }
  function nearest(x,y,tolerance) {
    let best=null, bestScore=Infinity;
    for (const p of visible) {
      const dx=x-p.sx,dy=y-p.sy, dist=dx*dx+dy*dy;
      if (dist>(tolerance+p.radius)**2) continue;
      const score=dist/((1+p.radius*.34)**2);
      if (score<=bestScore) {best=p;bestScore=score;}
    }
    return best;
  }
  function setHover(point) {
    const row=point?.row || null;
    if (row===hover) return;
    hover=row;
    if (!dragging && enabled) canvas.style.cursor=hover ? 'pointer' : 'grab';
    schedule();
    options.onHover?.(hover, point ? {x:point.sx,y:point.sy} : null);
  }
  function select(row) {
    selected=row || null; schedule();
  }
  function pick(point) {
    select(point?.row);
    options.onPick?.(selected,point ? {x:point.sx,y:point.sy} : null);
  }
  function setFocus(next, opts={}) {
    const to=normalized(next,view);
    animation=null;
    setHover(null);
    const animate=typeof opts==='boolean' ? opts : opts.animate ?? next.animate ?? true;
    if (!animate || reduced?.matches || opts.duration===0) {change(to);return;}
    animation={from:getView(),to,t:performance.now(),duration:opts.duration || 560};
    schedule();
  }
  function nudge(next) {animation=null;setHover(null);change(next,true);}
  function rotateBy(dlon,dlat) {nudge({lon:view.lon+dlon,lat:view.lat+dlat});}
  function zoomBy(factor) {nudge({zoom:view.zoom*factor});}
  const reset=opts=>setFocus(start,opts);
  function coordinates(e) {
    const box=canvas.getBoundingClientRect();
    return {x:e.clientX-box.left,y:e.clientY-box.top};
  }
  function gesture() {
    const [a,b]=pointers.values();
    if (!a || !b) return a;
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function down(e) {
    if (!enabled || e.button>0 || pointers.size>=2) return;
    animation=null; setHover(null);
    const p=coordinates(e);
    if (!pointers.size) {
      moved=false; startPoint=p;
      if (e.pointerType==='mouse') canvas.focus?.({preventScroll:true});
    } else moved=true;
    pointers.set(e.pointerId,p);
    canvas.setPointerCapture?.(e.pointerId);
    previous=gesture(); dragging=true; canvas.style.cursor='grabbing';
  }
  function move(e) {
    if (!enabled) return;
    const p=coordinates(e);
    if (!pointers.has(e.pointerId)) {
      if (!dragging && e.pointerType!=='touch') setHover(nearest(p.x,p.y,6));
      return;
    }
    pointers.set(e.pointerId,p);
    if (!moved && Math.hypot(p.x-startPoint.x,p.y-startPoint.y)<(e.pointerType==='touch'?6:3)) return;
    moved=true;
    const q=gesture();
    const dx=q.x-previous.x,dy=q.y-previous.y;
    const factor=q.span && previous.span ? q.span/previous.span : 1;
    const steer=1/(r*DEG);
    const east=clamp(Math.cos(view.lat*DEG),.42,1);
    nudge({lon:view.lon-dx*steer/east,lat:view.lat+dy*steer,zoom:view.zoom*factor});
    previous=q;
  }
  function up(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) {previous=gesture();return;}
    dragging=false; canvas.style.cursor='grab';
    if (!moved && e.type==='pointerup') {
      const p=coordinates(e);
      pick(nearest(p.x,p.y,e.pointerType==='touch'?16:8));
    }
  }
  function wheel(e) {
    if (!enabled || e.ctrlKey || e.metaKey) return;
    const p=coordinates(e);
    if ((p.x-cx)**2+(p.y-cy)**2>r*r) return;
    const zoom=clamp(view.zoom*Math.exp(-clamp(e.deltaY*(e.deltaMode ? 16 : 1),-120,120)*.002),.85,6);
    if (zoom===view.zoom) return;
    e.preventDefault();
    nudge({zoom});
  }
  function key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const step=(e.shiftKey ? 25 : 8)/view.zoom;
    switch(e.key) {
      case 'ArrowRight': rotateBy(step,0);break;
      case 'ArrowLeft': rotateBy(-step,0);break;
      case 'ArrowUp': rotateBy(0,step);break;
      case 'ArrowDown': rotateBy(0,-step);break;
      case '=': case '+': zoomBy(1.25);break;
      case '-': case '_': zoomBy(.8);break;
      case 'Home': reset();break;
      case 'Enter': pick(nearest(cx,cy,Infinity));break;
      case 'Escape': setHover(null);pick(null);break;
      default:return;
    }
    e.preventDefault();
  }
  function setInteraction(value) {
    enabled=!!value;
    pointers.clear(); dragging=false; setHover(null);
    canvas.style.cursor=enabled ? 'grab' : 'default';
    canvas.style.touchAction=enabled ? options.touchAction || 'none' : 'auto';
  }
  listen('pointerdown',down); listen('pointermove',move);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) listen(type,up);
  listen('pointerleave',()=>{if (!dragging) setHover(null);});
  listen('wheel',wheel,{passive:false}); listen('keydown',key);
  if (original.tabIndex===null) canvas.tabIndex=0;
  setInteraction(true);
  const observer=typeof ResizeObserver!=='undefined' ? new ResizeObserver(resize) : null;
  observer?.observe(canvas);
  globalThis.addEventListener?.('resize',resize);
  resize();
  if (options.events) setEvents(options.events);
  return {
    setEvents,setFocus,select,zoomBy,rotateBy,reset,resize,project,getView,setInteraction,
    setLand(geoJSON) {world=geography(geoJSON); refresh();},
    destroy() {
      dead=true; clearTimeout(cooldown); cancelAnimationFrame(frame); observer?.disconnect();
      globalThis.removeEventListener?.('resize',resize); listeners.forEach(remove=>remove());
      pointers.clear(); points=[]; visible=[]; icons=[]; world=null; pixels=null;
      backing.width=scene.width=0;
      canvas.style.cursor=original.cursor; canvas.style.touchAction=original.touchAction;
      if (original.tabIndex===null) canvas.removeAttribute('tabindex');
    }
  };
}
