/* Faultlight / The Fold. Geographic and section coordinates stay independent;
   only the screen positions of the same catalog records interpolate. */
const ink = '#0B0C16', landInk = '#21243A', ivory = '#F1F0FA', gold = '#FFE69B';
const deep = '#FF9157', mid = '#B592FF', near = '#81AFFE';
const mono = '"SFMono-Regular",Consolas,"Liberation Mono",monospace';
const sans = 'Arial,Helvetica,sans-serif';
const DEG = Math.PI / 180, R = 6371.0088, tau = Math.PI * 2;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const mix = (a, b, t) => a + (b - a) * t;
const ease = n => { const t = clamp(n, 0, 1); return t*t*(3 - 2*t); };
const band = d => d < 70 ? 0 : d < 300 ? 1 : 2;
const colors = [near, mid, deep];
const wrap = (lon, center) => lon + 360 * Math.round((center - lon) / 360);
const fmt = n => Math.round(n).toLocaleString('en-US');
const label = (c, str, x, y, color, font, align='left') => {
  c.font=font; c.fillStyle=color; c.textAlign=align; c.textBaseline='middle'; c.fillText(str,x,y);
};
function edge(c,a,b,col,weight=1) {
  c.beginPath(); c.moveTo(a[0],a[1]); c.lineTo(b[0],b[1]);
  c.strokeStyle=col; c.lineWidth=weight; c.stroke();
}
function dot(c,x,y,r,fill,stroke='',weight=1) {
  c.beginPath(); c.arc(x,y,r,0,tau);
  if (fill) { c.fillStyle=fill; c.fill(); }
  if (stroke) { c.lineWidth=weight; c.strokeStyle=stroke; c.stroke(); }
}

// A Pacific-centered cylindrical map. Use the continuous branch through 180°,
// not the raw longitude difference: -179° is just east of +179°.
export function projection(w,h,world=false) {
  const aspect=w/h, span=world?360:clamp(127*aspect,196,335);
  const center=world?180:mix(206,190,ease((span-196)/95));
  const vertical=world?180:clamp(span/aspect,108,156);
  const west=center-span/2, north=world?90:4+vertical/2;
  const sx=w/span, sy=world?Math.min(h/vertical,w/276):h/vertical;
  const inset=(h-vertical*sy)/2;
  const xy=(lon,lat)=>[(wrap(lon,center)-west)*sx,(north-lat)*sy+inset];
  return {w,h,west,north,sx,sy,center,xy,inset,world};
}

// Compute both offset rails on the same sphere as the catalog filter. A simple
// y±200 km rectangle would be wrong for oblique or dateline-crossing cuts.
export function corridor(cut) {
  const cart=([lon,lat]) => [Math.cos(lat*DEG)*Math.cos(lon*DEG),
    Math.cos(lat*DEG)*Math.sin(lon*DEG), Math.sin(lat*DEG)];
  const u=cart(cut.a), v=cart(cut.b);
  const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const len=Math.hypot(...cross);
  const normal=cross.map(x=>x/len), width=cut.widthKm/(2*R);
  const path=offset=>Array.from({length:33},(_,i)=>{
    const q=u.map((n,j)=>mix(n,v[j],i/32)), l=Math.hypot(...q);
    const [x,y,z]=q.map((n,j)=>Math.cos(offset)*n/l+Math.sin(offset)*normal[j]);
    return [Math.atan2(y,x)/DEG,Math.atan2(z,Math.hypot(x,y))/DEG];
  });
  return {line:path(0),rails:path(width).concat(path(-width).reverse())};
}

export function sectionLayout(w,h,lengthKm) {
  const small=w<650;
  const strip=clamp(Math.round(h*.25),68,164);
  const top=strip+30, bottom=h-44, left=small?44:72, right=w-(small?19:52);
  return {strip,top,bottom,left,right,
    x:km=>left+(right-left)*km/lengthKm,
    y:depth=>top+(bottom-top)*depth/700};
}

function coast(c,geo,p) {
  c.fillStyle=ink; c.fillRect(0,0,p.w,p.h);
  c.fillStyle=landInk; c.strokeStyle='#414562'; c.lineWidth=.68;
  // Natural Earth source polygons are already split along the international
  // date line. Draw whole copies instead of wrapping vertices independently.
  for (const f of geo.features) {
    const g=f.geometry;
    if (!g) continue;
    const polys=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
    for (const poly of polys) {
      const first=poly[0][0][0], shift=wrap(first,p.center)-first;
      const shifts=(poly[0].length>120||p.world&&poly[0].some(q=>q[0]*first<0))?[shift-360,shift,shift+360]:[shift];
      for (const offset of shifts) {
        c.beginPath();
        for (const ring of poly) {
          let start=true;
          for (const [lon,lat] of ring) {
            const x=(lon+offset-p.west)*p.sx, y=(p.north-lat)*p.sy+p.inset;
            if (start) { c.moveTo(x,y); start=false; } else c.lineTo(x,y);
          }
          c.closePath();
        }
        c.fill('evenodd'); c.stroke();
      }
    }
  }
  // The equator and dateline are the only major rules.
  for(let lon=0;lon<360;lon+=15) {
    const x=p.xy(lon,0)[0];
    if(x<0||x>p.w) continue;
    if(lon===180) c.setLineDash([3,5]);
    edge(c,[x,p.inset],[x,p.h-p.inset],lon===180?'#b4beee56':lon%30?'#7183b311':'#7183b32c',.9);
    c.setLineDash([]);
  }
  for(let lat=-75;lat<=75;lat+=15) {
    const y=p.xy(180,lat)[1];
    edge(c,[0,y],[p.w,y],lat===0?'#b4beee49':lat%30?'#7183b311':'#7183b32c',.9);
  }
}

function mapType(c,p,cut) {
  const small=p.w<650, huge=p.w>1100;
  const names=[['JAPAN',139,36,-14,-12,'right'],['ANDES',-64,-26,6,-1,'left'],
    ['AUSTRALIA',133,-25,0,0,'center'],['NORTH AMERICA',-103,47,0,0,'center'],
    ['SOUTH AMERICA',-53,-9,0,0,'center'],['ASIA',100,46,0,0,'center']];
  for (const [name,lon,lat,dx,dy,side] of names) {
    if((name==='JAPAN'&&cut.a[1]>0)||(name==='ANDES'&&cut.b[0]<0)) continue;
    if(small&&!['JAPAN','ANDES'].includes(name)) continue;
    if(p.world&&small&&name==='ANDES')continue;
    const [x,y]=p.xy(lon,lat);
    const key=['JAPAN','ANDES'].includes(name);
    const font=`${key?600:400} ${huge?13:12}px ${sans}`;
    c.font=font;
    const tw=c.measureText(name).width;
    if (y<24||y>p.h-24) continue;
    if (!key&&(x<tw/2+8||x>p.w-tw/2-8)) continue;
    if (name==='ANDES'&&x+dx+tw>p.w-9) {
      if(!small) label(c,name,p.xy(-80,-26)[0],y,'#b1b9d6',font,'right');
      continue;
    }
    const at=name==='JAPAN'?Math.max(tw+7,x+dx):x+dx;
    label(c,name,at,y+dy,key?'#b1b9d6':'#8b92b0',font,side);
  }
  const [ox,oy]=p.xy(small?-142:-144,13);
  if(p.world&&small)return;
  label(c,'Pacific Ocean',ox,oy,'#878fae',`italic ${small?16:huge?27:21}px Georgia,"Times New Roman",serif`,'center');
  if (!small) {
    const [x,y]=p.xy(80,-24);
    if(x>85) label(c,'Indian Ocean',x,y,'#7984a4',`italic 19px Georgia,"Times New Roman",serif`,'center');
  }
}

function mapTicks(c,p) {
  const small=p.w<650;
  for(let lon=0;lon<360;lon+=5) {
    const x=p.xy(lon,0)[0]; if(x<4||x>p.w-4) continue;
    const main=lon%(small?(p.world&&p.w<395?90:60):30)===0;
    edge(c,[x,p.inset],[x,p.inset+(main?6:3)],'#a1aacf83',.9);
    edge(c,[x,p.h-p.inset],[x,p.h-p.inset-(main?6:3)],'#a1aacf83',.9);
    if(main&&x>31&&x<p.w-31) {
      const str=lon===180||lon===0?lon+'°':lon<180?lon+'°E':(360-lon)+'°W';
      label(c,str,x,p.inset>22?p.inset-11:17+p.inset,'#a4adcd',`12px ${mono}`,'center');
    }
  }
  for(let lat=-80;lat<=80;lat+=5) {
    const y=p.xy(180,lat)[1]; if(y<6||y>p.h-6) continue;
    const main=lat%30===0;
    for(const x of [0,p.w]) edge(c,[x,y],[x+(x?-1:1)*(main?6:3),y],'#a1aacf83',.9);
    if(main&&y>32&&y<p.h-22&&!small)
      label(c,lat===0?'0°':Math.abs(lat)+'°'+(lat>0?'N':'S'),12,y,'#a4adcd',`12px ${mono}`);
  }
}

function callout(c,ax,ay,bx,by,str,color,size,side) {
  const dx=side==='left'?1:-1;
  edge(c,[ax,ay],[bx-dx*8,by],color,.75);
  edge(c,[bx-dx*8,by],[bx-dx*2,by],color,.75);
  c.font=`600 ${size}px ${sans}`;
  c.textAlign=side; c.textBaseline='middle'; c.lineJoin='round';
  c.lineWidth=3; c.strokeStyle=ink; c.strokeText(str,bx+dx*3,by);
  c.fillStyle=color; c.fillText(str,bx+dx*3,by);
}

function mapMarks(c,p,cut,rails,showLabels=1) {
  const small=p.w<650;
  const [l,t]=p.xy(174,-12), [r,b]=p.xy(-170,-27);
  const a=p.xy(...cut.a), z=p.xy(...cut.b);
  const isFiji=cut.a[1]<0&&cut.b[0]>0;
  c.save();
  c.fillStyle='#ff915710'; c.fillRect(l,t,r-l,b-t);
  c.strokeStyle=deep; c.lineWidth=1.25; c.strokeRect(l,t,r-l,b-t);
  for(const x of [l,r]) for(const y of [t,b]) {
    edge(c,[x,y],[x+(x===l?1:-1)*5,y],deep,2);
    edge(c,[x,y],[x,y+(y===t?1:-1)*5],deep,2);
  }
  const path=(arr,close=false)=>{
    c.beginPath(); arr.forEach((q,i)=>{const [x,y]=p.xy(...q); if(i)c.lineTo(x,y);else c.moveTo(x,y);});
    if(close)c.closePath();
  };
  path(rails.rails,true); c.fillStyle='#f1f0fa24'; c.fill(); c.strokeStyle='#edeaffb3'; c.lineWidth=.7;
  c.setLineDash([3,2]);c.stroke(); c.setLineDash([]);
  path(rails.line); c.lineWidth=2.6; c.strokeStyle=ink;c.stroke(); c.lineWidth=1.2;c.strokeStyle=ivory;c.stroke();
  const sign=a[0]>z[0]?1:-1;
  for(const [name,q,s] of [['A',a,sign],['B',z,-sign]]) {
    dot(c,...q,2.7,ivory,ink,1.1);
    let x=q[0]+s*(small?12:14), y=q[1];
    if(x>p.w-10||x<10) { x=clamp(q[0],10,p.w-10); y-=15; }
    dot(c,x,y,8.2,ink,'#dee1fbba',.85);
    label(c,name,x,y+.4,ivory,`600 12px ${sans}`,'center');
  }
  if (showLabels>0) {
    c.globalAlpha*=showLabels;
    const qRight=r+clamp(p.w*.042,18,58);
    callout(c,r,t,qRight,t-16,'Fiji–Tonga window',deep,small?12:14,'left');
    const rightmost=Math.max(a[0],z[0]);
    const cx=(a[0]+z[0])/2, cy=(a[1]+z[1])/2;
    const side=rightmost+178<p.w?'left':'right';
    const bx=isFiji?qRight:cx+(side==='left'?1:-1)*clamp(p.w*.05,18,66);
    const by=isFiji?b+18:cy+(cut.a[1]>0?35:42);
    callout(c,cx,cy,bx,by,`${cut.widthKm} km corridor`,ivory,small?12:14,side);
  }
  c.restore();
}

function sectionGrid(c,layout,section,w,h) {
  const {left,right,top,bottom,x,y}=layout, span=right-left, small=w<650;
  const font=`12px ${mono}`, color='#b9c1dd';
  for(let depth=0;depth<=700;depth+=100) {
    const dy=y(depth);
    edge(c,[left-5,dy],[right,dy],depth===0?'#babeda':depth===700?'#6e789f':'#383e58',depth===0?1:.8);
    if ((bottom-top)>=147||depth===0||depth===700||(depth%200===0&&depth!==600))
      label(c,''+depth,left-10,dy,color,font,'right');
  }
  const step=([100,200,250,400,500,750,1000].find(v=>span*v/section.lengthKm>53)||1000);
  const ticks=[0];
  for(let km=step;km<section.lengthKm;km+=step) if(right-x(km)>(small?66:45))ticks.push(km);
  ticks.push(section.lengthKm);
  for(const km of ticks) {
    const xx=x(km);
    edge(c,[xx,top],[xx,bottom+5],km===0||km===section.lengthKm?'#6e789f':'#333851',.75);
    label(c,fmt(km),xx,bottom+15,color,font,km===section.lengthKm&&small?'right':'center');
  }
  label(c,'A',left,top-14,ivory,`bold 14px ${sans}`,'center');
  label(c,'B',right,top-14,ivory,`bold 14px ${sans}`,'center');
  label(c,'DEPTH (km)',left+17,top-14,color,font);
  label(c,'DISTANCE FROM A (km)',(left+right)/2,h-10,color,font,'center');
}

function measurePoints(vm,p,layout) {
  const cutById=new Map(vm.section.points.map(q=>[q.event.id,q]));
  const points=[], slice=[], byId=new Map(), scale=clamp(p.w/1100,.79,1.18);
  for (const event of vm.filtered) {
    const [x,y]=p.xy(event.lon,event.lat), q=cutById.get(event.id);
    if(!q&&(x<0||x>p.w||y<0||y>p.h)) continue;
    const depth=band(event.depth), radius=scale*(1.01+depth*.16+Math.max(0,event.mag-5.5)*.65);
    const pt={event,x,y,radius,depth};
    if(q) {
      pt.x2=layout.x(q.km); pt.y2=layout.y(event.depth);
      pt.r2=scale*(2.25+(event.mag-5.5)*.77);
      slice.push(pt);
    }
    points.push(pt); byId.set(event.id,pt);
  }
  const sort=(a,b)=>a.depth-b.depth||a.event.mag-b.event.mag;
  points.sort(sort); slice.sort(sort);
  return {points,slice,byId};
}

function plotPoints(c,points,moving,t=0) {
  c.save();
  c.globalAlpha=moving?mix(.86,.95,t):.81;
  c.strokeStyle=moving?'#090a19bd':'#0a0b1d92'; c.lineWidth=moving?mix(.4,.8,t):.38;
  for(const pt of points) {
    if(!moving&&pt.x2!=null)continue;
    const x=moving?mix(pt.x,pt.x2,t):pt.x, y=moving?mix(pt.y,pt.y2,t):pt.y;
    const r=moving?mix(pt.radius,pt.r2,t):pt.radius;
    c.beginPath(); c.arc(x,y,r,0,tau);c.fillStyle=colors[pt.depth];c.fill();
    if(r>1.05)c.stroke();
  }
  c.restore();
}

function makeBuffer(canvas,w,h,dpr) {
  canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
  const c=canvas.getContext('2d');
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0); return c;
}
function visible(pt,t) { return t===0||pt.x2!=null; }

function focusMark(c,pt,t,dy,layout,p,selected) {
  if (!pt) return;
  const {event}=pt, color=selected?gold:ivory;
  const x=pt.x2==null?pt.x:mix(pt.x,pt.x2,t);
  const y=pt.x2==null?pt.y+dy:mix(pt.y,pt.y2,t);
  c.save();
  if(pt.x2==null&&t>0&&(y<0||y>mix(p.h,layout.strip,t))) { c.restore(); return; }
  if(t>.15&&pt.x2!=null&&selected) {
    c.globalAlpha=ease((t-.15)/.7);
    dot(c,pt.x,pt.y+dy,5,ink,gold,1.6);
    c.setLineDash([3,4]);
    edge(c,[pt.x,pt.y+dy+5],[x,layout.top],gold+'ac',1);
    edge(c,[x,layout.top],[x,y],gold+'bd',1);
    edge(c,[layout.left,y],[x,y],gold+'99',1);
    c.setLineDash([]); c.globalAlpha=1;
  }
  dot(c,x,y,7,ink,color,1.35);
  dot(c,x,y,3,color);
  for(const s of [-1,1]) {
    edge(c,[x+s*8,y],[x+s*12,y],color,1.1);
    edge(c,[x,y+s*8],[x,y+s*12],color,1.1);
  }
  const str='M'+event.mag.toFixed(1)+' · '+fmt(event.depth)+' km';
  const font=`600 12px ${mono}`; c.font=font;
  const width=c.measureText(str).width+16;
  const lx=clamp(x+width+19>p.w?x-width-14:x+14,4,p.w-width-4);
  const ly=clamp(t>.85&&y<layout.top+37?y+26:y-21,16,p.h-16);
  c.fillStyle=ink; c.fillRect(lx,ly-12,width,24);
  label(c,str,lx+8,ly+.5,color,font);
  c.restore();
}

export function createScene(host,emit) {
  const doc=host.ownerDocument||document;
  const win=doc.defaultView||window;
  const canvas=doc.createElement('canvas'), base=doc.createElement('canvas'), map=doc.createElement('canvas');
  const hadClass=host.classList.contains('fl-scene'), originalHeight=host.style.height;
  host.classList.add('fl-scene');
  canvas.className='fl-plate';canvas.tabIndex=0;
  canvas.setAttribute('role','application');
  canvas.setAttribute('aria-keyshortcuts','ArrowRight ArrowLeft ArrowDown ArrowUp Enter Escape');
  canvas.textContent='Pacific earthquakes. Arrow keys to inspect individual events. Escape to clear.';
  const scope=doc.createElement('button');
  scope.type='button'; scope.className='fl-scope';
  const scopeText=doc.createElement('span');
  scope.appendChild(scopeText);
  host.appendChild(scope);host.appendChild(canvas);
  let vm=null,p,layout,rails,pts,c,dpr,hover=null,frame=0,down=null,dead=false;
  let initial=true, fallbackHeight=false, geo=null, world=false;
  const listeners=[];
  function on(el,name,fn,options) {
    el.addEventListener(name,fn,options);
    listeners.push(()=>el.removeEventListener(name,fn,options));
  }
  const fraction=()=>clamp(+vm.state.fold||0,0,1);
  const displayed=()=>fraction()===0?pts.points:pts.slice;
  function setup() {
    const {w,h}=p;
    if(geo!==vm.land) {
      coast(makeBuffer(base,w,h,dpr),vm.land,p);
      geo=vm.land;
    }
    layout=sectionLayout(w,h,vm.section.lengthKm); rails=corridor(vm.cut);
    pts=measurePoints(vm,p,layout);
    const bg=makeBuffer(map,w,h,dpr); bg.drawImage(base,0,0,w,h);
    mapType(bg,p,vm.cut);
    plotPoints(bg,pts.points,false); hover=null;
  }
  function draw() {
    if(dead||!vm||!p||!pts) return;
    const {w,h}=p, t=fraction();
    const place=p.xy(...vm.cut.a), end=p.xy(...vm.cut.b);
    const scroll=clamp((place[1]+end[1])/2-layout.strip/2,0,h-layout.strip);
    const dy=-scroll*t, height=mix(h,layout.strip,t);
    c.fillStyle=ink; c.fillRect(0,0,w,h);
    c.save(); c.beginPath(); c.rect(0,0,w,height); c.clip();
    c.translate(0,dy);
    c.drawImage(map,0,0,w,h);
    if(t>.02) { c.fillStyle='rgba(11,12,22,'+(t*.20)+')';c.fillRect(0,0,w,h); }
    if(t===0) plotPoints(c,pts.slice,true,0);
    mapMarks(c,p,vm.cut,rails,1-ease(t*2.3));
    if(t<.35) { c.globalAlpha=1-ease(t/.35);mapTicks(c,p); }
    c.restore();
    if(t>0) {
      c.save();
      edge(c,[0,height-.5],[w,height-.5],'#5e658b',1);
      c.globalAlpha=ease((t-.46)/.54);
      sectionGrid(c,layout,vm.section,w,h);
      c.restore();
      plotPoints(c,pts.slice,true,t);
    }
    const selected=pts.byId.get(vm.state.selectedId);
    if (hover&&hover!==selected)focusMark(c,hover,t,dy,layout,p,false);
    focusMark(c,selected,t,dy,layout,p,true);
  }
  function resize() {
    if(dead)return;
    const box=host.getBoundingClientRect();
    if(!box.height&&!fallbackHeight) {
      fallbackHeight=true; host.style.height='clamp(350px, 52svh, 760px)';
    }
    const w=Math.round(box.width), h=Math.round(box.height||host.getBoundingClientRect().height);
    if(!w||!h)return;
    const ratio=Math.min(win.devicePixelRatio||1,2.5,Math.sqrt(3500000/(w*h)));
    if(p&&w===p.w&&h===p.h&&ratio===dpr&&world===p.world)return;
    p=projection(w,h,world); dpr=ratio; geo=null; c=makeBuffer(canvas,w,h,dpr);
    if(vm) { setup(); draw(); }
  }
  function describeMap() {
    if(!vm||!pts)return;
    const folded=fraction()>.5;
    scope.hidden=fraction()>0;
    const describe=folded?vm.cut.label+' section, '+fmt(pts.slice.length)+' earthquakes, depth zero to 700 kilometers.':
      (world?'World':'Pacific')+' map, '+fmt(pts.points.length)+' visible earthquakes, '+vm.cut.label+' cut.';
    canvas.setAttribute('aria-label',describe+' Select a dot, or use arrow keys to inspect. Escape clears selection.');
  }
  function scopeLabel() {
    scopeText.textContent=world?'View Pacific':'View world';
    scope.setAttribute('aria-label',world?'View Pacific map':'View world map');
  }
  scopeLabel();
  on(scope,'click',()=>{
    world=!world; scopeLabel(); resize(); describeMap();
  });
  function update(next) {
    if(dead)return;
    const before=vm; vm=next;
    const rebuild=!before||before.land!==vm.land||before.filtered!==vm.filtered||
      before.section!==vm.section||before.cut!==vm.cut;
    if(!p)resize(); else if(rebuild)setup();
    if(!p)return;
    if(rebuild||before.state.fold!==vm.state.fold) {
      hover=null; canvas.removeAttribute('data-point');
      describeMap();
    }
    draw();
    if(initial) { initial=false; canvas.classList.add('is-entering'); }
  }
  function nearest(e) {
    if(!vm||!pts)return null;
    const rect=canvas.getBoundingClientRect(), t=fraction();
    const x=(e.clientX-rect.left)*p.w/rect.width, y=(e.clientY-rect.top)*p.h/rect.height;
    let result=null,min=(e.pointerType==='touch'?21:12)**2;
    for(const pt of displayed()) {
      const px=t?mix(pt.x,pt.x2,t):pt.x, py=t?mix(pt.y,pt.y2,t):pt.y;
      const dist=(x-px)**2+(y-py)**2;
      if (dist<=min) { min=dist; result=pt; }
    }
    return result;
  }
  function pointAt(pt) {
    if(hover!==pt){
      hover=pt;
      if(hover)canvas.setAttribute('data-point','');else canvas.removeAttribute('data-point');
      draw();
    }
  }
  on(canvas,'pointerdown',e=>{
    down=e.isPrimary!==false&&e.button===0?{x:e.clientX,y:e.clientY,id:e.pointerId}:null;
  });
  on(canvas,'pointerup',e=>{
    if(!down||down.id!==e.pointerId)return;
    const moved=Math.hypot(e.clientX-down.x,e.clientY-down.y);down=null;
    if(moved>10)return;
    const pt=nearest(e); hover=null;
    emit({selectedId:pt?.event.id??null});
  });
  on(canvas,'pointermove',e=>{
    if(e.pointerType==='touch'||e.buttons||!vm||!pts)return;
    if(frame)win.cancelAnimationFrame(frame);
    frame=win.requestAnimationFrame(()=>{frame=0;pointAt(nearest(e));});
  });
  function leave() {
    down=null;
    if(frame)win.cancelAnimationFrame(frame);
    frame=0;pointAt(null);
  }
  on(canvas,'pointerleave',leave);on(canvas,'pointercancel',leave);
  on(canvas,'keydown',e=>{
    if(!vm||!pts||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Escape') { e.preventDefault(); hover=null; emit({selectedId:null}); return; }
    if(!['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
    const pool=displayed();
    if(!pool.length)return;
    e.preventDefault();
    const pt=pts.byId.get(vm.state.selectedId);
    let at=pt&&visible(pt,fraction())?pool.indexOf(pt):-1;
    if(e.key==='Home')at=0;
    else if(e.key==='End')at=pool.length-1;
    else if(e.key==='Enter'||e.key===' ') {
      if(hover)at=pool.indexOf(hover);
      else if(at<0)at=pool.indexOf(pts.slice.at(-1));
    }
    else if(e.key==='ArrowLeft'||e.key==='ArrowUp')at=at<=0?pool.length-1:at-1;
    else at=(at+1)%pool.length;
    hover=null;emit({selectedId:pool[Math.max(0,at)].event.id});
  });
  const watch=win.ResizeObserver?new win.ResizeObserver(resize):null;
  watch?.observe(host); on(win,'resize',resize,{passive:true});
  resize();
  function destroy() {
    if(dead)return;
    dead=true;watch?.disconnect();listeners.forEach(remove=>remove());
    if(frame)win.cancelAnimationFrame(frame);
    canvas.remove();scope.remove();if(!hadClass)host.classList.remove('fl-scene');
    if(fallbackHeight)host.style.height=originalHeight;
    canvas.width=map.width=base.width=0; pts=vm=geo=null;
  }
  return {update,render:update,destroy};
}
