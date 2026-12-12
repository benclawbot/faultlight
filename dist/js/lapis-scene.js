// Faultlight • a reversible orthographic globe / great-circle section instrument.
// The material and its lighting are illustrative. Only the USGS records are lights.
// All coordinates below are in CSS pixels unless a dimension is explicitly in km.
const RAD = Math.PI / 180, TAU = 2 * Math.PI, R = 6371.0088;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(x, b));
const lerp = (a, b, t) => a + (b - a) * t;
function ramp(a, b, x) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const COLORS = ['#ffe1a3', '#ff7750', '#64f3fc'];
const views = { tonga: [170, 1, -21], japan: [129, 18, 10], andes: [-90, -7, -9], world: [165, 0, -12] };
const band = e => e.depth < 70 ? 0 : e.depth < 300 ? 1 : 2;
const radius = (m, k) => k * (.78 + .27 * (m - 5.5) + .208 * (m - 5.5) ** 2);

function newCanvas(w, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

function sphere(lon, lat) {
  const a = lon * RAD, b = lat * RAD, c = Math.cos(b);
  return [Math.sin(a) * c, Math.sin(b), Math.cos(a) * c];
}
const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
const unit = v => { const m = Math.hypot(...v); return v.map(x => x / m); };
function camera(lon, lat, tilt) {
  const sl = Math.sin(lon * RAD), cl = Math.cos(lon * RAD);
  const si = Math.sin(lat * RAD), ci = Math.cos(lat * RAD);
  const st = Math.sin(tilt * RAD), ct = Math.cos(tilt * RAD);
  function project([a, b, c]) {
    const v = a * sl + c * cl, x = a * cl - c * sl, y = v * si - b * ci;
    return [ct*x - st*y, st*x + ct*y, v * ci + b * si];
  }
  return { sl, cl, si, ci, st, ct, lon, project };
}

// The longitude/latitude lookup and the event projection are exact inverses.
// Natural Earth polygons become a mask only. No invented land or epicentres.
function raster(land, relief) {
  const w = relief?.naturalWidth || relief?.width || 3072, h = w >> 1;
  const map = newCanvas(w, h), g = map.getContext('2d', {willReadFrequently: true});
  let shade;
  if (relief) {
    g.drawImage(relief, 0, 0, w, h);
    shade = g.getImageData(0, 0, w, h).data;
    g.clearRect(0, 0, w, h);
  }
  g.fillStyle = '#f00'; g.strokeStyle = '#0f0'; g.lineWidth = 1.75;
  for (const f of land?.features || []) {
    const { coordinates, type } = f.geometry;
    for (const p of (type === 'Polygon' ? [coordinates] : coordinates)) {
      g.beginPath();
      for (const ring of p) {
        for (let k = 0; k < ring.length; k++) {
          const x = (ring[k][0] + 180) * w / 360, y = (90 - ring[k][1]) * h / 180;
          if (!k) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.closePath();
      }
      g.fill('evenodd'); g.stroke();
    }
  }
  const rgb = g.getImageData(0, 0, w, h).data;
  // Compact CPU material map. B stores shaded relief, not fitted surface heights.
  for (let i = 0; i < rgb.length; i += 4) {
    rgb[i] = (rgb[i]*rgb[i+3]) >> 8;
    rgb[i+1] = (rgb[i+1]*rgb[i+3]) >> 8;
    rgb[i+2] = shade ? shade[i] : 128;
  }
  map.width = map.height = 1;
  return { w, h, rgb };
}

function shadeSphere(c, view, material) {
  const size = c.width, ctx = c.getContext('2d'), {rgb, w, h} = material;
  const buf = ctx.createImageData(size, size), out = buf.data;
  const { si, ci, st, ct, lon } = view, offset = (lon / 360 + 1.5) * w;
  const inv = 2 / size, k = w / TAU;
  let seed = 823012;
  for (let j = 0; j < size; j++) {
    const y = (j+.5)*inv - 1;
    const rim = Math.sqrt(Math.max(0, 1-y*y));
    const max = Math.min(size, Math.ceil((1+rim)*size*.5));
    for (let i = Math.max(0, Math.floor((1-rim)*size*.5)); i < max; i++) {
      const x = (i+.5)*inv - 1, z2 = 1 - x*x - y*y;
      if (z2 < 0) continue;
      const z = Math.sqrt(z2);
      const u = ct*x + st*y, v = ct*y - st*x;
      const ix = (offset + Math.atan2(u, ci*z+si*v)*k) % w;
      const iy = (h*.5 - Math.asin(clamp(si*z-ci*v, -1, 1))*k);
      const tx = Math.floor(ix), ty = Math.min(h-1, iy|0), p = (ty*w + tx)*4;
      const seam = tx < 2 || tx > w-3;
      const shore = seam ? 0 : rgb[p+1] / 255;
      const land = Math.min(1, (rgb[p] + (seam ? rgb[p+1] : 0))/255);
      const d = rgb[p+2] - 128;
      // A raking key, soft reflected skylight and a cold lower-edge fresnel.
      const key = clamp(-x*.58 - y*.68 + z*.48);
      const facing = z*.86 - x*.385 - y*.332;
      const f2 = facing*facing, f4 = f2*f2, f8 = f4*f4, f16 = f8*f8;
      const glint = (f16*15 + f16*f16*f16*19) * (1-land*.85);
      const edge = (1-z)*(1-z)*(1-z), ambient = .13 + .87*key;
      const back = edge * (.65 + .35*clamp(x*.9+y*.55));
      const mineral = d*(.21+.68*key);
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      const grain = ((seed >>> 24) / 255 - .5) * (4.5 + 4*key);
      const sea = 1-land;
      const gloss = glint + grain + mineral + (land-.22)*2;
      const l = .12 + .88*key;
      const line = shore*(.4 + .6*key);
      const m = (j*size+i)*4;
      out[m]   = sea*(2 + 13*ambient)  + land*(16+194*l)  + gloss*.79 + back*51 + line*153;
      out[m+1] = sea*(10 + 52*ambient) + land*(16+174*l) + gloss*.97 + back*92 + line*139;
      out[m+2] = sea*(26 + 114*ambient) + land*(27+130*l) + gloss + back*102 + line*94;
      out[m+3] = Math.min(255, z2 * size * 110);
    }
  }
  ctx.putImageData(buf, 0, 0);
}

// Rotating the World is a horizontal shift on one precomputed inverse projection.
// Updating this small software texture avoids drawing thousands of separate Canvas
// sprites per finger movement. The crisp version is restored on release.
function orbitMesh(n, view, material) {
  const {w,h}=material, {ct,st}=view;
  const cx=new Int32Array(n*n), cy=new Int32Array(n*n);
  const key=new Float32Array(n*n), gain=new Float32Array(n*n);
  const points=new Uint32Array(n*n); let count=0;
  const body=newCanvas(n), ctx=body.getContext('2d'), buf=ctx.createImageData(n,n);
  for(let j=0; j<n; j++) for(let i=0; i<n; i++) {
    const x=(i+.5)*2/n-1, y=(j+.5)*2/n-1, z2=1-x*x-y*y;
    if(z2<0) continue;
    const z=Math.sqrt(z2), u=ct*x+st*y,v=ct*y-st*x,index=j*n+i;
    cx[index]=Math.floor((1.5+Math.atan2(u,z)/TAU)*w);
    cy[index]=Math.min(h-1,Math.floor((.5-Math.asin(v)/Math.PI)*h))*w;
    key[index]=clamp(-x*.58-y*.68+z*.48);
    gain[index]=Math.pow(1-z,3)*46 + Math.pow(z*.86-x*.385-y*.332,20)*16;
    points[count++]=index;
  }
  return {cx,cy,key,gain,points,count,n,body,ctx,buf};
}
function rotateWorld(mesh,view,material,events,coords) {
  const {cx,cy,key,gain,points,count,n,body,ctx,buf}=mesh;
  const {w,rgb}=material, pixels=buf.data, dx=Math.round(view.lon/360*w);
  for(let j=0; j<count; j++) {
    const i=points[j], p=(cy[i]+(cx[i]+dx)%w)*4, q=i*4;
    const s=key[i], land=(rgb[p]+rgb[p+1])*(.12+s*.88)/255;
    const gloss=(rgb[p+2]-128)*(.18+.58*s)+gain[i];
    pixels[q]=4+12*s+land*179+gloss*.8;
    pixels[q+1]=16+46*s+land*131+gloss;
    pixels[q+2]=39+99*s+land*35+gloss*1.18;
    pixels[q+3]=255;
  }
  const f=n*.5;
  for(const e of events) {
    const [a,b,c]=coords(e), z=a*view.sl+c*view.cl;
    if (z<=0) continue;
    const u=a*view.cl-c*view.sl;
    const x=Math.floor((1+view.ct*u+view.st*b)*f), y=Math.floor((1+view.st*u-view.ct*b)*f);
    const p=(y*n+x)*4;
    const k=band(e);
    pixels[p]=k===2?100:255; pixels[p+1]=k===2?243:k===1?119:225; pixels[p+2]=k===2?252:k===1?80:163;
    if (e.mag>6.4 && x+1<n && y+1<n) {
      pixels[p+4]=pixels[p]; pixels[p+5]=pixels[p+1]; pixels[p+6]=pixels[p+2];
      pixels[p+n*4]=pixels[p]; pixels[p+n*4+1]=pixels[p+1]; pixels[p+n*4+2]=pixels[p+2];
    }
  }
  ctx.putImageData(buf,0,0); return body;
}

function line(g, a, b, color, width = 1) {
  g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
  g.strokeStyle = color; g.lineWidth = width; g.stroke();
}
function poly(g, pts, fill, stroke, width = 1) {
  g.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const [x,y] = pts[i]; if (i) g.lineTo(x,y); else g.moveTo(x,y);
  }
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}
function arc(g, x, y, r, fill, stroke, width = 1, start = 0, end = TAU) {
  g.beginPath(); g.arc(x, y, Math.max(r, .001), start, end);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}
function stops(gr, colors) {
  for (let i=0; i<colors.length; i++) gr.addColorStop(i/(colors.length-1), colors[i]);
  return gr;
}
function shadow(g, x, y, rx, ry, a, rotation = 0) {
  if (a < .001 || rx <= 0 || ry <= 0) return;
  g.save(); g.translate(x, y); g.rotate(rotation); g.scale(rx, ry);
  g.globalAlpha *= a;
  const grad = stops(g.createRadialGradient(0,0,0,0,0,1), ['#2c211d','#3d2a20a6','#38271938','#34231a00']);
  g.fillStyle = grad; g.fillRect(-1,-1,2,2); g.restore();
}
function graticule(g, cam, r) {
  g.save(); g.translate(r, r);
  for (const lat of [false, true]) {
    const n = lat ? 85 : 180; // longitude/latitude graticule every 15 degrees
    for (let a = lat ? -75 : -180; a < n; a += 15) {
      g.beginPath();
      let pen = false;
      for (let b = lat ? -180 : -90; b <= (lat ? 180 : 90); b+=2) {
        const [x,y,z] = cam.project(lat ? sphere(b,a) : sphere(a,b));
        if (z <= 0) { pen = false; continue; }
        if (pen) g.lineTo(x*r, y*r); else g.moveTo(x*r, y*r);
        pen = true;
      }
      g.strokeStyle = a === 0 ? '#ffefc95f' : '#bce9ff31';
      g.lineWidth = r * (a === 0 ? .002 : .0014); g.stroke();
    }
  }
  g.restore();
}

// Pre-rasterised lens glows keep all 23,562 real sources independent and selectable.
function lamps() {
  return COLORS.map(color => {
    const c = newCanvas(48), g = c.getContext('2d');
    const q = g.createRadialGradient(24,24,0,24,24,24);
    for (const [x,s] of [[0,'ff'],[.14,'ff'],[.17,'f5'],[.215,'49'],[.42,'13'],[.75,'03'],[1,'00']])
      q.addColorStop(x, color+s);
    g.fillStyle = q; g.fillRect(0,0,48,48); return c;
  });
}
function light(g, sprites, e, x, y, k) {
  const s = radius(e.mag, k)*5.15;
  g.drawImage(sprites[band(e)], x-s, y-s, s*2,s*2);
}

// Fixed 400 km corridor, projected with exactly the same great-circle basis as data.js.
function corridor(cut, cam) {
  const a = sphere(...cut.a), b = sphere(...cut.b);
  const normal = unit(cross(a,b)), tangent = cross(normal,a);
  const order = cam.project(a)[0] < cam.project(b)[0] ? 1 : -1;
  const width = cut.widthKm, length = cut.lengthKm;
  // Cross-track sign faces the observer: the front edge has positive screen y.
  const side = cam.project(normal)[1] > 0 ? 1 : -1;
  function local(u, v) {
    const km = (u*order+.5)*length, crossKm = v*side*width;
    const angle = km/R, off = crossKm/R;
    return a.map((p,i) => (p*Math.cos(angle) + tangent[i]*Math.sin(angle))*Math.cos(off) + normal[i]*Math.sin(off));
  }
  const loc = (u,v) => cam.project(local(u,v));
  return {loc, local, order, side, length, width};
}

// Render a magnified strip of the actual Natural Earth relief. The texture
// is a shaded illustration only; its brightness is not interpreted as elevation.
function enamel(src, material) {
  const W = 420, H = Math.round(W * src.width/src.length);
  const image = newCanvas(W,H), g=image.getContext('2d');
  const pixels=g.createImageData(W,H), out=pixels.data;
  const {w,h,rgb}=material;
  for (let j=0;j<H;j++) for (let i=0;i<W;i++) {
    const [x,y,z]=src.local((i+.5)/W-.5,(j+.5)/H-.5);
    const u=(Math.atan2(x,z)/TAU+1.5)*w % w;
    const v=(.5-Math.asin(y)/Math.PI)*(h-1);
    const x0=u|0, y0=v|0, x1=(x0+1)%w;
    const row=(x,y)=>(y*w+x)*4;
    const a=row(x0,y0), b=row(x1,y0);
    const sample=ch=>lerp(lerp(rgb[a+ch],rgb[b+ch],u-x0),
      lerp(rgb[a+ch+4*w],rgb[b+ch+4*w],u-x0),v-y0);
    const land=sample(0)/255, shade=sample(2)-128;
    const d=(j*W+i)*4;
    out[d]=23+shade*.88+land*126;
    out[d+1]=71+shade+land*84;
    out[d+2]=104+shade+land*27;
    out[d+3]=255;
  }
  g.putImageData(pixels,0,0); return image;
}
function drape(g, plate, top, point, t) {
  // Affine strips bend the source texture with the same moving mesh as the points.
  const N=21, step=plate.width/N;
  g.save(); poly(g,top); g.clip(); g.globalAlpha=.8*ramp(.06,.3,t)*(1-ramp(.76,.98,t));
  for(let i=0;i<N;i++) {
    const u=i/N-.5, a=point(u,-.5,0), b=point(u+1/N,-.5,0), c=point(u,.5,0);
    g.save(); g.transform((b[0]-a[0])/step,(b[1]-a[1])/step,(c[0]-a[0])/plate.height,(c[1]-a[1])/plate.height,a[0],a[1]);
    g.drawImage(plate,i*step,0,step,plate.height,0,-.75,step+1.0,plate.height+2.0); g.restore();
  }
  g.restore();
}

// Project one continuous mesh. At t=0 the surface lies exactly on the globe; at
// t=1 it is a true-scale vertical section, distance and depth both in kilometres.
function layout(w, h, t) {
  const m = Math.min(w,h);
  const lift = ramp(.02,.53,t), leave = ramp(.5,.96,t);
  const r = m * (.448 - .128*lift - .095*leave);
  const x = w*.5 - .204*m*lift - .34*m*leave;
  const y = h*.485 - .157*m*lift - (.5*h+.29*m)*leave;
  return {x,y,r,m};
}
function projection(w,h,t,globe,src) {
  const {x,y,r,m} = globe;
  const pull = ramp(0,.47,t), turn = ramp(.37,1,t);
  const along = Math.min((w-(w < 480 ? 60 : 95))/src.length, (h-90)/745);
  const scale = Math.max(.03,along);
  const endWidth = scale*src.length, endHeight = 738*scale;
  const midWidth = Math.min(.61*w,.78*m);
  const middleX = Math.min(w*.63, w - .64*midWidth - .015*m);
  const middleY = Math.min(.568*h, h-.585*midWidth);
  const centerX = lerp(middleX, w*.5 + (w<480 ? 13 : 20),turn);
  const centerY = lerp(middleY, h*.5 - endHeight*.5, turn);
  const size = lerp(midWidth, endWidth, turn), k = size/src.length;
  const phase = ramp(.08,.62,t);
  const depth = ramp(.10,.79,t);
  function point(u,v,d,exact) {
    const q = exact || src.loc(u,v);
    const anchor = [x+r*q[0], y+r*q[1]];
    if (t === 0) return anchor;
    // The plate rolls around its long axis from a foreshortened glass volume
    // into an orthographic section. Its curvature is gone only when fully unrolled.
    const roll = 1-turn, skew = .198*roll;
    const perspective = 1 + (.14*u + .07*v)*roll;
    const away = v*src.width*k*roll;
    const z = d*k*(.63+.37*turn)*phase*perspective;
    const px = centerX + size*u + .41*away + .12*z*roll;
    const py = centerY + size*(.185*u*u-skew*u-.052)*roll + .65*away*perspective + z;
    return [lerp(anchor[0],px,pull), lerp(anchor[1],py,pull)];
  }
  const event = e => point((e.alongKm/src.length-.5)*src.order,
    e.crossKm/src.width*src.side, clamp(e.depth,0,738)*depth);
  return {point,event,depth,phase,pull,turn,scale,centerX,centerY,endWidth,endHeight,size};
}

function rim(g, frame) {
  const {x,y,r} = frame;
  g.save(); g.translate(x,y);
  arc(g,0,0,r*1.03,null,'#593f2961',.65);
  arc(g,0,0,r*1.072,null,'#573e243c',.58,.75*Math.PI,1.86*Math.PI);
  for (let j=0; j<180; j++) {
    const a = j*TAU/180, u = Math.sin(a), v = -Math.cos(a);
    const length = j%15 === 0 ? 1.07 : j%5 === 0 ? 1.055 : 1.043;
    line(g,[u*r*1.03,v*r*1.03],[u*r*length,v*r*length],j%5 ? '#5644317f':'#49331fd2',j%15 ? .65:1.1);
  }
  arc(g,0,0,r*1.03,null,'#cf3f22',1.8,4.02,4.34);
  const a = 4.34, c = Math.cos(a), s = Math.sin(a);
  arc(g,r*c*1.03,r*s*1.03,2.45,'#cf3f22');
  g.restore();
}
function curve(fn) { return Array.from({length:25}, (_,i) => fn(i/24-.5)); }
const strip = (pos,la,lb) => curve(u => pos(u,...la)).concat(curve(u => pos(u,...lb)).reverse());

function renderPlate(g, data, stage, metrics) {
  const {point,phase,pull,turn,size} = stage, {x,y,r,m} = metrics;
  const {src,t,section,sprites,selectedId,hit} = data;
  const pos = (u,v) => {const p=src.loc(u,v); return [x+r*p[0],y+r*p[1]];};
  const face = strip(point,[.5,0],[.5,738]);
  const top = strip(point,[-.5,0],[.5,0]);
  const far = strip(point,[-.5,0],[-.5,738]);
  const under = strip(point,[.5,738],[-.5,738]);
  const air = ramp(.01,.25,t)*(1-ramp(.55,.83,t));
  const start = point(-.5,-.5,0), end = point(.5,.5,738);
  if (t < .9) {
    const pit = strip(pos,[-.5],[.5]);
    const hole = stops(g.createLinearGradient(...pos(0,-.5), ...pos(0,.5)),['#070d17','#140e16','#6d2919','#ff5625']);
    poly(g,pit,t>0 ? hole : '#8c341e87','#ffc781',1.15);
    line(g,pos(-.52,0),pos(.52,0),'#ee4522',2);
    if (air>0) {
      g.save(); g.globalAlpha = air;
      for (const side of [-.5,.5]) {
        const a = pos(side,.5), b = point(side,-.5,0);
        line(g,a,b,'#46230c7d',1.65); line(g,a,b,'#f9955d',.82);
        arc(g,...a,2.8,'#f86236','#fff0cd',.9);
      }
      g.restore();
    }
  }
  if (t > .01) {
    const bottom = point(0,.5,738);
    shadow(g,bottom[0]+size*.075,bottom[1]+Math.min(.04*m,15),size*.6,size*.077,.44*pull,-.11*(1-turn));
    // Cast a soft, moving shadow directly onto the ceramic surface.
    if (air > 0) {
      g.save(); arc(g,x,y,r); g.clip();
      g.translate(.04*m*pull, .052*m*pull);
      shadow(g,bottom[0]-.12*size, bottom[1]-.1*size, size*.7, size*.35, .75*air,-.29);
      g.restore();
    }
    const edge = [.5,-.5].map(u => [point(u,-.5,0), point(u,.5,0), point(u,.5,738), point(u,-.5,738)]);
    const faceColor = stops(g.createLinearGradient(...start,...end),['#174e69','#092b42','#071e34','#071827','#0c2e3e']);
    const sideColor = stops(g.createLinearGradient(...point(-.5,-.5,0),...point(-.5,.5,0)),['#071523','#163243','#376074','#143041']);
    const sea = stops(g.createLinearGradient(...start,...point(.5,.5,0)), ['#1d3e54','#286c8b','#326e8b','#0c253b','#123656']);
    poly(g,far,'#062137','#c3cbb0',.8);
    poly(g,under,'#09182b','#709197',.65);
    poly(g,edge[0],'#124056','#7eaaac',.8);
    poly(g,edge[1],sideColor,'#9cb6bc',.8);
    if (t < .94) {
      g.save(); g.globalAlpha = phase * (1-turn);
      for (let km=25; km<730; km+=25) {
        const a = point(-.5,-.5,km), b = point(-.5, .5,km);
        const p = mix(a,b,km % 100 ? .89 : .70);
        line(g,p,b,km % 100 ? '#b1d4dc66' : '#ffedba',km % 100 ? .66 : .9);
      }
      g.restore();
    }
    poly(g,face,faceColor,'#0d2836',1.2);
    // Fresnel lip and a subtle illuminated internal bevel, not a modelled slab.
    const lip = Math.min(1, phase)*Math.min(size*.016,8);
    if (lip > .01) {
      g.save(); poly(g,face); g.clip();
      g.globalAlpha = .48;
      poly(g,face,null,'#508d9c',lip*2);
      const spec = stops(g.createLinearGradient(start[0],start[1],end[0],start[1]*.66+end[1]*.34),['#f8ffff00','#a4c6c008','#c2f7ff1a','#efffff00','#08192641','#97efed0a']);
      poly(g,face,spec);
      g.globalAlpha = .38*phase;
      for (let d = 50; d <= 700; d+=50) {
        const pts = curve(u=>point(u,.5,d));
        g.beginPath(); pts.forEach(([a,b],j)=>j ? g.lineTo(a,b) : g.moveTo(a,b));
        g.strokeStyle = d%100===0 ? '#b4f4ff52':'#b4f4ff22'; g.lineWidth = .62;
        g.stroke();
      }
      g.restore();
    }
    // An illuminated glass edge appears when the plate is edge-on. It is a bevel,
    // not additional mapped depth or a duplicate event field.
    if (turn > .35) {
      g.save(); g.globalAlpha = ramp(.35,.95,turn);
      const a=point(-.5,0,0), b=point(.5,0,0), c=point(.5,0,738);
      const dx = Math.min(9,size*.017), dy = Math.min(12,size*.023);
      const off = p=>[p[0]+dx,p[1]-dy];
      poly(g,[a,b,off(b),off(a)],'#396781','#123047',.7);
      poly(g,[b,c,off(c),off(b)],'#051823','#213e4e',.7);
      line(g,off(a),off(b),'#628d9f',1.25);
      g.restore();
    }
    poly(g,top,sea,'#bad6c9',.8);
    if (t<.98) drape(g,src.plate,top,point,t);
    poly(g,top,null,'#f4ebcdae',.9);
    if (t<.96) {
      g.save(); g.globalAlpha = Math.min(1, 5*pull) * (1-ramp(.73,.95,t));
      poly(g,top); g.clip();
      for (let i=1; i<13; i++) line(g,point(i/13-.5,-.5,0),point(i/13-.5,.5,0),'#a7bfc452',.55);
      g.restore();
    }
    poly(g,face,null,'#b8e3dfab',.84);
    // Lamp glints run along the bevel, never in the measured point field.
    g.save(); g.globalAlpha = phase;
    const edgeGrad = stops(g.createLinearGradient(...point(-.5,.5,0),...point(.5,.5,0)),
      ['#fcd98d8a','#ffffe6','#fde9b867','#c3e2e1ba','#ffffff']);
    const edgeTop=curve(u=>point(u,.5,0));
    g.beginPath(); edgeTop.forEach(([a,b],i)=>i ? g.lineTo(a,b) : g.moveTo(a,b));
    g.strokeStyle = edgeGrad; g.lineWidth=1.45; g.stroke(); g.restore();
  }
  // Rim marker, tonal section cap and geographical trace.
  if (t < .16) {
    g.save(); g.globalAlpha = 1-ramp(.04,.16,t);
    poly(g,top,'#ff4e231e','#ff754a',2);
    const u = point(.5,0,0), left = point(-.5,0,0);
    for (const p of [left,u]) arc(g,...p,3.45,'#f24424','#ffefd4',1.15);
    g.restore();
  }
  if (turn>.62) {
    g.save(); g.globalAlpha=ramp(.62,.975,turn);
    const txt = Math.max(11,Math.min(14,m*.026)), small = m < 450;
    g.font = '500 '+txt+'px ui-monospace, monospace'; g.textBaseline = 'middle'; g.textAlign='right';
    g.fillStyle='#493c30';
    for (let d=0;d<=700;d+=50) {
      const a = point(-.5, .5, d), b = point(.5,.5,d);
      const major = [0,100,300,500,700].includes(d);
      line(g,[a[0]-(major?6:3),a[1]],a,'#493c30',major?1:.7);
      line(g,[b[0]-(major?7:3),b[1]],b,'#c3dde09a',.8);
      if (major && !(d===100 && stage.scale*100<15)) g.fillText(String(d),a[0]-9,a[1]);
    }
    const l = point(-.5,.5,738), rr = point(.5,.5,738);
    g.fillText('km',l[0]-9,l[1]+txt*.94);
    g.textBaseline='top'; g.fillStyle='#493c30';
    const leftCode = src.order === 1 ? 'A' : 'B', rightCode=src.order===1?'B':'A';
    g.textAlign='left'; g.fillText(leftCode,l[0]+2,l[1]+9);
    g.textAlign='right'; g.fillText(rightCode,rr[0]-2,rr[1]+9);
    g.textAlign='center';g.fillText(Math.round(src.length).toLocaleString('en-US')+' km', (l[0]+rr[0])*.5,l[1]+9);
    const pad = small ? 41 : 54;
    if (size>160) {
      line(g,[l[0]+17,l[1]+15],[(l[0]+rr[0])*.5-pad,l[1]+15],'#6c5b4488',.7);
      line(g,[(l[0]+rr[0])*.5+pad,l[1]+15],[rr[0]-17,rr[1]+15],'#6c5b4488',.7);
    }
    g.restore();
  }
  let sel = null;
  const k = lerp(clamp(m/870,.55,.9), clamp(size/390,1.25,2.0),pull);
  g.save(); g.globalAlpha = lerp(.6,.96,ramp(.09,.6,t));
  for (const e of section) {
    const [a,b] = stage.event(e);
    light(g,sprites,e,a,b,k);
    hit.push([a,b,e.id]);
    if (e.id===selectedId) sel=[a,b,e];
  }
  g.restore();
  if (sel && t>.055) {
    const [a,b,e]=sel;
    const u = (e.alongKm/src.length-.5)*src.order, v = e.crossKm/src.width*src.side;
    const start = point(u,v,0);
    line(g,start,[a,b],'#1714097a',2.2);
    line(g,start,[a,b],'#ffd776',1.12);
    arc(g,...start,2.85,'#ffcf6c','#021c29',.9);
  }
  return sel;
}

function highlight(g,x,y,m) {
  const r = clamp(m*.015,6,10);
  arc(g,x,y,r+2,null,'#051b29c4',2.5);
  arc(g,x,y,r+2,null,'#ffe399',1.45);
  arc(g,x,y,2.95,'#ffbd24','#fff9c7',1.1);
  for(let i=0;i<4;i++) {
    const c = Math.cos(i*1.57), s = Math.sin(i*1.57);
    line(g,[x+c*(r+4),y+s*(r+4)],[x+c*(r+7),y+s*(r+7)],'#ffe6ae',1);
  }
}

export function createLapisScene(canvas, {onSelect,onRotate,onFold,onPull}={}) {
  const g = canvas.getContext('2d'), sprites = lamps();
  let model, currentLand, material, relief, world, mesh, drag, destroyed = false;
  let sizeX = 1, sizeY = 1;
  let positions = [], groundHits = [], globe, stage, picked;
  const current = new WeakMap();
  const coords = e => {
    if (!current.has(e)) current.set(e,sphere(e.lon,e.lat));
    return current.get(e);
  };
  function build(model, q, scale, fast) {
    const {events,region,section,orbit,cut} = model;
    const [l,lt,a] = views[region] || views.world;
    const cam = camera(l+(region==='world'?(orbit||0):0),lt,a);
    const size = Math.round(fast ? Math.min(340,q) : clamp(q,160,1500));
    if (fast && region==='world') {
      if(!mesh || mesh.n!==size) mesh=orbitMesh(size,cam,material);
      const body=rotateWorld(mesh,cam,material,events,coords);
      return {body,projected:[],geo:null,region,section,events,orbit,q,fast};
    }
    const body = newCanvas(size), bg = body.getContext('2d');
    shadeSphere(body,cam,material); graticule(bg,cam,size/2);
    const geo = region === 'world' ? null : corridor(cut,cam);
    if (geo) geo.plate = enamel(geo, material);
    const inside = new Set(geo ? section.map(e=>e.id):[]);
    const projected = [], f = size*.5;
    bg.save(); arc(bg,f,f,f); bg.clip();
    const pixelSize = size/Math.max(q/scale, 60)*clamp(q/scale/920,.57,.92);
    for (const e of events) {
      if (inside.has(e.id)) continue;
      const [x,y,z]=cam.project(coords(e));
      if (z<=0) continue;
      projected.push([x,y,e.id]);
      bg.globalAlpha = (e.depth<70 ? .71:.93)*clamp(.25+z*3.8);
      light(bg,sprites,e,(x+1)*f,(y+1)*f,pixelSize);
    }
    bg.restore();
    return {body,projected,geo,region,section,events,orbit,q,fast};
  }
  function draw() {
    if (!model || destroyed) return;
    const rect = canvas.getBoundingClientRect(), w=rect.width, h=rect.height;
    if (w < 2 || h < 2) return;
    sizeX=w;sizeY=h;
    const dpr = clamp(globalThis.devicePixelRatio||1,1,2);
    const cw=Math.round(w*dpr), ch=Math.round(h*dpr);
    if(canvas.width!==cw || canvas.height!==ch) { canvas.width=cw;canvas.height=ch; }
    g.setTransform(cw/w,0,0,ch/h,0,0); g.clearRect(0,0,w,h);
    const {land,region,events,section,orbit,selectedId} = model;
    const q = Math.round(Math.min(w,h)*.896*dpr);
    const t = region==='world'?0:clamp(Number(model.progress)||0);
    if (!material || land!==currentLand) { currentLand=land;material=raster(land,relief);world=mesh=null; }
    const fast=!!drag?.rotate;
    if(!world || world.region!==region || world.events!==events || world.section!==section ||
      world.orbit!==orbit || world.q!==q || (world.fast && !fast)) {
      world = build(model,q,dpr,fast); groundHits=world.projected;
    }
    positions=[];picked=null;
    globe=layout(w,h,t);
    const {x,y,r,m}=globe;
    if (y+r*1.4>0) {
      shadow(g,x+r*.15,y+r*.9,r*1.04,r*.21,.23);
      shadow(g,x+r*.19,y+r*.3,r*1.09,r*.95,.53,-.27);
      rim(g,globe);
      g.drawImage(world.body,x-r,y-r,2*r,2*r);
      const outline = stops(g.createLinearGradient(x-r,y-r,x+r,y+r),['#ffffe5','#9dced8','#202538','#071321','#4f7883']);
      arc(g,x,y,r,null,outline,1.15);
      const s = selectedId && t<.1 && groundHits.find(p=>p[2]===selectedId);
      if (s) picked=[x+s[0]*r,y+s[1]*r];
    }
    if (world.geo) {
      stage=projection(w,h,t,globe,world.geo);
      const inside=renderPlate(g,{src:world.geo,t,section,sprites,selectedId,hit:positions},stage,globe);
      if (inside) picked=inside;
    } else stage=null;
    if (picked) highlight(g,picked[0],picked[1],m);
  }
  function loc(e) { const b=canvas.getBoundingClientRect(); return [e.clientX-b.left,e.clientY-b.top]; }
  function pick(x,y) {
    let best=16*16, id=null;
    const test=(a,b,d)=>{const delta=(x-a)**2+(y-b)**2;if(delta<best){id=d;best=delta;}};
    if (!stage || model.progress<.015) for (const [a,b,id] of groundHits)
      test(globe.x+a*globe.r,globe.y+b*globe.r,id);
    for (const [a,b,id] of positions) test(a,b,id);
    if (id) onSelect?.(id);
    else if (stage && model.progress<.04) {
      const [x0,y0]=stage.point(0,0,0);
      if (Math.hypot(x-x0,y-y0)<globe.r*.2) onFold?.();
    }
  }
  function down(e) {
    if(!model || !globe || drag || e.isPrimary===false || e.button>0) return;
    const [x,y]=loc(e);
    let pull=false;
    if (stage) {
      const [px,py]=stage.point(0,0,0);
      pull = (model.progress>0 && model.progress<1) ||
        (Math.abs(x-px)<Math.max(32,stage.size*.08) && Math.abs(y-py)<Math.max(27,globe.r*.09));
    }
    drag={id:e.pointerId,x,y,last:x,pull,moved:false,initial:model.progress,rotate:false};
    canvas.setPointerCapture?.(e.pointerId);
  }
  function move(e) {
    if (!drag || drag.id!==e.pointerId) return;
    const [x,y]=loc(e),dx=x-drag.x,dy=y-drag.y;
    if (!drag.moved && Math.hypot(dx,dy)<5) return;
    drag.moved=true;
    if (stage && (drag.pull || model.progress>0 || Math.abs(dy)>Math.abs(dx)*1.25)) {
      if (drag.axis===undefined) drag.axis=Math.abs(dx)>Math.abs(dy)?0:1;
      drag.pull=true;
      const v=drag.axis===0?dx:dy;
      if (!drag.sign) drag.sign = drag.initial===0 ? Math.sign(v) :
        drag.initial===1 ? -Math.sign(v) : 1;
      // Either direction can extract the marked transect with one short swipe.
      // Once in motion the same signed distance returns it to its exact start.
      onPull?.(clamp(drag.initial+v*drag.sign/Math.min(192,Math.min(sizeX,sizeY)*.31)));
    } else {
      drag.rotate=true;
      onRotate?.(-(x-drag.last)/Math.max(1,globe.r)*57.29578); drag.last=x;
    }
  }
  function up(e) {
    if (!drag || drag.id!==e.pointerId) return;
    const grab=drag;drag=null;
    if (e.type==='pointerup'&&!grab.moved) pick(...loc(e));
    if(grab.rotate) draw();
  }
  const handlers={pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,lostpointercapture:up};
  for(const [type,handler] of Object.entries(handlers))canvas.addEventListener(type,handler);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(draw) : null;
  observer?.observe(canvas);
  if (typeof Image === 'function') {
    const img=new Image();
    img.onload=()=>{if(!destroyed){relief=img;material=null;draw();}};
    img.src=new URL('../art/relief.webp', import.meta.url).href;
  }
  return {
    render(data) { if(!destroyed) { model=data;draw(); } },
    destroy() {
      destroyed=true;observer?.disconnect();
      for(const [type,handler] of Object.entries(handlers))canvas.removeEventListener(type,handler);
      model=material=world=mesh=relief=null;positions=groundHits=[];
    }
  };
}
