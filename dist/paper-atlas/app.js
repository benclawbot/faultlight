import {makeGlobe, depthColor} from './globe.js';
import {makeSection, transects} from './sections.js';

const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('en-US');
const utc=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const year=e=>new Date(e[0]).getUTCFullYear();
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const guide={
  tonga:{lat:-24,lon:-176,zoom:1.38},
  japan:{lat:36,lon:141,zoom:1.44},
  andes:{lat:-25,lon:-72,zoom:1.4},
  antarctica:{lat:-73,lon:3,zoom:1.08}
};
const state={events:[],from:1976,to:2025,min:5.5,depth:'all',picked:null,timer:0,lastFilter:null,visible:[],yearMin:1976,yearMax:2025};
const coords=(n,axis)=>Math.abs(n).toFixed(1)+'° '+(axis==='lat'?(n<0?'S':'N'):(n<0?'W':'E'));
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
const globe=makeGlobe($('earth'),{onPick:row=>{if(row)selectEvent(row);else{state.picked=null;setSelected();clearDetails()}},onViewChange:({lat,lon})=>{$('view-coord').textContent=coords(lat,'lat')+' / '+coords(lon,'lon')}});
const section=makeSection($('section-chart'),{colorForDepth:depthColor,onPick:row=>{if(row)selectEvent(row,true);},onViewChange:profile=>{
  const dest=guide[profile?.id||profile];
  if(dest)focusRegion(profile?.id||profile,false);
}});
let spinning=0, previousOrbit=0;
function stopOrbit(){
 if(spinning)cancelAnimationFrame(spinning);
 spinning=previousOrbit=0;const b=$('orbit');b.setAttribute('aria-pressed','false');b.textContent='Orbit';
}
function orbitFrame(ts){
 if(!spinning)return;
 if(ts-previousOrbit>=50){
  const now=globe.getView();
  const dt=previousOrbit?Math.min(0.09,(ts-previousOrbit)/1000):0;
  previousOrbit=ts;
  globe.setFocus({...now,lon:now.lon+dt*12},{animate:false});
 }
 spinning=requestAnimationFrame(orbitFrame);
}
$('orbit').onclick=()=>{
 if(spinning)return stopOrbit();
 if(reduce.matches){globe.rotateBy(24,0);return;}
 const b=$('orbit');b.setAttribute('aria-pressed','true');b.textContent='Stop orbit';spinning=requestAnimationFrame(orbitFrame);
};
reduce.addEventListener?.('change',()=>{if(reduce.matches)stopOrbit()});
$('earth').addEventListener('pointerdown',stopOrbit);
$('earth').addEventListener('keydown',stopOrbit);
const chosenDepth=z=>state.depth==='all'||(state.depth==='shallow'?z<70:state.depth==='middle'?z>=70&&z<300:z>=300);
const setSelected=()=>{globe.select(state.picked);section.select(state.picked);};
const clearDetails=()=>{
  const label=make('span','EVENT INSPECTOR','eyebrow'),line=make('p','Tap an earthquake on the globe or in a cross-section to see the original catalog entry.');
  $('selection').replaceChildren(label,line);
};
function selectEvent(row,fromSection=false){
  stopOrbit();state.picked=row;setSelected();
  const [time,lon,lat,depth,mag,id,place]=row;
  const label=make('span','EVENT INSPECTOR','eyebrow');
  const title=make('h3','M'+mag.toFixed(1)+' · '+depth.toFixed(depth%1===0?0:1)+' km');
  title.style.color=depth<70?'#77450a':depth<300?'#a52c1d':'#085d76';
  const location=make('p',place||coords(lat,'lat')+' / '+coords(lon,'lon'));
  const date=make('p',utc.format(new Date(time))+' UTC · '+coords(lat,'lat')+' / '+coords(lon,'lon'));
  const a=make('a','USGS event details','external');
  a.href='https://earthquake.usgs.gov/earthquakes/eventpage/'+encodeURIComponent(id)+'/overview';
  a.target='_blank';a.rel='noopener noreferrer';
  $('selection').replaceChildren(label,title,location,date,a);
  if(fromSection)globe.setFocus({lat,lon,zoom:1.6},{animate:!reduce.matches});
}
const buttons=[...document.querySelectorAll('[data-lens]')];
function focusRegion(id, updateSection=true){
  if(!guide[id])return;
  stopOrbit();globe.setFocus(guide[id],{animate:!reduce.matches});
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.lens===id));
  if(updateSection&&id!=='antarctica')section.setTransect(id);
}
for(const b of buttons){
 b.setAttribute('aria-pressed','false');
 b.onclick=()=>{focusRegion(b.dataset.lens);$('observatory').scrollIntoView({behavior:reduce.matches?'instant':'smooth'});};
}
const controls={
 'rotate-west':()=>globe.rotateBy(-18,0),'rotate-east':()=>globe.rotateBy(18,0),
 'rotate-north':()=>globe.rotateBy(0,14),'rotate-south':()=>globe.rotateBy(0,-14),
 'zoom-in':()=>globe.zoomBy(1.22),'zoom-out':()=>globe.zoomBy(1/1.22),
 'reset-map':()=>{globe.reset();for(const b of buttons)b.setAttribute('aria-pressed','false');}
};
for(const [id,fn] of Object.entries(controls))$(id).onclick=()=>{stopOrbit();fn()};

const hist=$('year-bars'),bars=[];
for(let y=1976;y<=2025;y++){
 const b=make('button'),mark=make('b');
 b.type='button';b.tabIndex=y===2025?0:-1;b.append(mark);b.dataset.year=y;
 b.setAttribute('aria-label','Show through '+y);
 const choose=()=>{stop();state.to=y;state.from=Math.min(state.from,y);sync();};
 b.onclick=choose;
 b.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();let next=e.key==='Home'?state.yearMin:e.key==='End'?state.yearMax:y+(e.key==='ArrowLeft'?-1:1);
  next=Math.max(state.yearMin,Math.min(state.yearMax,next));
  bars[next-state.yearMin].click();bars[next-state.yearMin].focus();
 };
 bars.push(b);hist.append(b);
}
function renderHist(counts, max){
 for(const b of bars){
  const y=+b.dataset.year, n=counts[y-state.yearMin]||0;
  b.style.setProperty('--bar',Math.max(2,100*n/Math.max(1,max)).toFixed(2)+'%');
  b.classList.toggle('on',y>=state.from&&y<=state.to);
  b.tabIndex=y===state.to?0:-1;b.setAttribute('aria-current',y===state.to?'true':'false');
  b.setAttribute('aria-label',y+': '+fmt.format(n)+' matching earthquakes. Show through this year.');
  b.title=y+' · '+fmt.format(n)+' matching events';
 }
}
function sync(){
 const filterSig=state.min+'/'+state.depth;
 if(state.lastFilter!==filterSig){
   const counts=new Uint32Array(state.yearMax-state.yearMin+1);
   state.filtered=state.events.filter(e=>{
     if(e[4]<state.min||!chosenDepth(e[3]))return false;
     counts[e.y-state.yearMin]++;return true;
   });
   state.counts=counts;state.histMax=Math.max(...counts);state.lastFilter=filterSig;
 }
 const visible=(state.filtered||[]).filter(e=>e.y>=state.from&&e.y<=state.to);
 state.visible=visible;
 if(state.picked&&!visible.includes(state.picked)){state.picked=null;setSelected();clearDetails();}
 $('event-count').textContent=fmt.format(visible.length);
 $('window-range').textContent=(state.from===state.to?state.to:state.from+'–'+state.to)+' · M'+state.min.toFixed(1)+'+';
 $('from-read').value=$('year-from').value=state.from;
 $('to-read').value=$('year-to').value=state.to;
 $('mag-read').value=state.min.toFixed(1);
 if(state.counts)renderHist(state.counts,state.histMax);
 globe.setEvents(visible);section.setEvents(visible);
 if(state.picked)setSelected();
}
$('mag').oninput=e=>{state.min=+e.target.value;sync()};
$('year-from').oninput=e=>{stop();state.from=+e.target.value;state.to=Math.max(state.from,state.to);sync()};
$('year-to').oninput=e=>{stop();state.to=+e.target.value;state.from=Math.min(state.from,state.to);sync()};
for(const b of document.querySelectorAll('[data-depth]'))b.onclick=()=>{
 state.depth=b.dataset.depth;
 for(const x of document.querySelectorAll('[data-depth]'))x.setAttribute('aria-pressed',String(x===b));
 sync();
};
function stop(){
 if(state.timer){clearInterval(state.timer);state.timer=0;}
 $('play').textContent=state.to===state.yearMax?'▷ Play from start':'▷ Play';
 $('play').setAttribute('aria-pressed','false');
}
$('show-all').onclick=()=>{stop();state.from=state.yearMin;state.to=state.yearMax;sync();stop()};
$('play').onclick=()=>{
 if(state.timer)return stop();
 if(state.from>=state.yearMax)state.from=state.yearMin;
 if(state.to>=state.yearMax){state.to=state.from;sync();}
 $('play').textContent='Ⅱ Pause';$('play').setAttribute('aria-pressed','true');
 state.timer=setInterval(()=>{state.to++;sync();if(state.to>=state.yearMax)stop();},reduce.matches?520:300);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();stopOrbit()}});

$('play').disabled=true;
const get=async url=>{const response=await fetch(url);if(!response.ok)throw Error('Catalog resource unavailable');return response.json();};
get('../data/land.geojson').then(geo=>globe.setLand(geo)).catch(()=>{});
get('../data/catalog.json').then(async data=>{
 const chunks=await Promise.all(data.shards.map(path=>get('../data/'+path)));
 data.events=chunks.flat();
 if(data.events.length!==data.eventCount)throw Error('Incomplete catalog');
 const download=$('download-catalog');
 download.disabled=false;
 download.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
   const a=Object.assign(document.createElement('a'),{href:url,download:'faultlight-usgs-1976-2025.json'}); document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);};
 if(!Array.isArray(data.events)||!data.events.length)throw Error('No observations');
 state.events=data.events.filter(e=>Array.isArray(e)&&e.slice(0,5).every(Number.isFinite)&&typeof e[5]==='string');
 for(const e of state.events)e.y=year(e);
 if(!state.events.length)throw Error('Invalid catalog');
 $('dataset-status').textContent=fmt.format(state.events.length)+' USGS records';
 $('play').disabled=false;
 sync();
 const extreme=state.events.reduce((a,b)=>b[3]>a[3]?b:a);
 const deep=state.events.filter(e=>e[3]>=300).length;
 const feature=make('div',null,'deep-feature');
 const fiji=state.events.filter(e=>e[3]>=300&&(e[1]>=174||e[1]<=-170)&&e[2]>=-27&&e[2]<=-12).length;
 const polar=state.events.filter(e=>e[2]<-70).length;
 const info=make('div');
 info.append(make('span','FROM THE CATALOG','eyebrow'),make('h3',fmt.format(deep)+' earthquakes at 300 km or deeper'),make('p','The deepest listed origin in this extract is '+extreme[3].toLocaleString("en-US",{maximumFractionDigits:1})+' km. Look at it from above, then switch to the depth slices for the regional pattern.'));
 const showLandmark=row=>{
   stop();
   if(!state.visible.includes(row)){
      state.from=state.yearMin;state.to=state.yearMax;state.min=5.5;state.depth='all';$('mag').value=5.5;
      for(const x of document.querySelectorAll('[data-depth]'))x.setAttribute('aria-pressed',String(x.dataset.depth==='all'));
      sync();stop();
   }
   selectEvent(row,true);$('observatory').scrollIntoView({behavior:reduce.matches?'instant':'smooth'});
 };
 const see=make('button','Find the deepest event');see.type='button';see.onclick=()=>showLandmark(extreme);
 const eventStrip=$('landmarks');eventStrip.append(make('span','PLATES IN THE RECORD','eyebrow'));
 const highlights=[
   [state.events.find(e=>e.y===2004&&e[4]===9.1),'2004 · Sumatra'],
   [state.events.find(e=>e.y===2011&&e[4]===9.1),'2011 · Tohoku'],
   [state.events.find(e=>e[5]==='usb000h4jh'),'2013 · Sea of Okhotsk'],
   [state.events.find(e=>e[5]==='us1000gcii'),'2018 · Deep Fiji']
 ];
 for(const [e,title] of highlights){
   if(!e)continue;
   const b=make('button');b.type='button';
   b.append(make('strong',title),make('span','M'+e[4].toFixed(1)+' / '+e[3].toFixed(0)+' km'));
   b.onclick=()=>showLandmark(e);eventStrip.append(b);
 }
 feature.append(info,see);$('section-chart').after(feature);
 const readings=make('div',null,'reading-cards');
 const readingsData=[
 ['FIJI–TONGA', Math.round(100*fiji/deep)+'%', 'of the deep events fell in one small catalog window, 27°S–12°S and 174°E–170°W. It crosses the date line.'],
 ['SOUTH OF 70°S',fmt.format(polar), 'earthquakes at M5.5+ in this extract. A quiet-looking catalog is not proof that the Antarctic interior never moves.'],
 ['M8+ EVENTS',fmt.format(state.events.filter(e=>e[4]>=8).length),'in the full sample. The number includes the two M9.1 entries, Sumatra in 2004 and Tohoku in 2011.']
 ];
 for(const [tag,value,note] of readingsData){const c=make('article');c.append(make('span',tag,'eyebrow'),make('strong',value),make('p',note));readings.append(c)}
 feature.after(readings);
}).catch(()=>{$('dataset-status').textContent='Catalog unavailable';clearDetails();$('selection').append(make('p','Reload to retry the data download.'))});
