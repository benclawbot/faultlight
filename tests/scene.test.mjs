import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
const released=new URL('../dist/archive/js/scene.js',import.meta.url);
const {projection,sectionLayout,corridor,createScene}=await import(existsSync(released)?released:new URL('../js/scene.js',import.meta.url));

const cut={label:'Tonga',a:[-171.2,-20.8],b:[177.8,-19],widthKm:400};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
test('Pacific projection is continuous across 180°; World includes both poles and all longitudes',()=>{
  for(const [w,h] of [[320,350],[390,365],[768,460],[1440,540],[1920,460]]) {
    const p=projection(w,h), full=projection(w,h,true);
    close(p.xy(-179,0)[0]-p.xy(179,0)[0],p.sx*2);
    close(p.xy(-170,-27)[0]-p.xy(174,-12)[0],p.sx*16);
    for(let lon=-180;lon<=180;lon+=5)for(let lat=-90;lat<=90;lat+=10){
      const [x,y]=full.xy(lon,lat);
      assert.ok(x>=-1e-8&&x<=w+1e-8&&y>=-1e-8&&y<=h+1e-8);
    }
    for(const [lon,lat] of [[139,36],[-73,-20],cut.a,cut.b]) {
      const [x,y]=p.xy(lon,lat); assert.ok(x>0&&x<w&&y>0&&y<h);
    }
    const s=sectionLayout(w,h,1167);
    close(s.x(0),s.left);close(s.x(1167),s.right);
    close(s.y(0),s.top);close(s.y(700),s.bottom);
    assert.ok(s.bottom-s.top>140&&s.top>s.strip);
  }
});

test('the two sides of the oblique transect are exactly 400 km apart',()=>{
  const {line,rails}=corridor(cut);
  const rad=Math.PI/180;
  const dist=([a,b],[x,y])=>6371.0088*2*Math.asin(Math.sqrt(
    Math.sin((y-b)*rad/2)**2+Math.cos(y*rad)*Math.cos(b*rad)*Math.sin((x-a)*rad/2)**2));
  line.forEach((v,i)=>{
    close(dist(v,rails[i]),200);
    close(dist(v,rails.at(-i-1)),200);
    close(dist(rails[i],rails.at(-i-1)),400);
  });
});

function fixture(width,height) {
  const win=new EventTarget();
  win.devicePixelRatio=1;
  const box={width,height,left:0,top:0};
  const trace=[];
  function element(tag) {
    const el=new EventTarget(), context=new Proxy({
      arc(x,y,r){trace.push([x,y,r]);},
      measureText(t){return {width:t.length*7};}
    },{get(obj,key){return obj[key]??(()=>{});}});
    return Object.assign(el,{tag,style:{},children:[],classList:{add(){},remove(){},contains(){return false;}},
      setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},
      getBoundingClientRect(){return box;},getContext(){return context;},
      appendChild(child){this.children.push(child);},remove(){}});
  }
  const host=element('div'); host.ownerDocument={createElement:element,defaultView:win};
  const changes=[],scene=createScene(host,patch=>changes.push(patch));
  const [button,canvas]=host.children;
  function fire(target,type,options={}) {
    const event=Object.assign(new Event(type,{cancelable:true}),options);
    target.dispatchEvent(event);
  }
  function tap(x,y,d=0) {
    const e={pointerType:'touch',pointerId:5,button:0,clientX:x,clientY:y};
    fire(canvas,'pointerdown',e);
    fire(canvas,'pointerup',{...e,clientY:y+d});
  }
  return {scene,canvas,button,box,win,changes,fire,tap,trace};
}
test('the same event is pickable throughout folding; world switch, touch scroll, keyboard and cleanup',()=>{
  const {scene,canvas,button,box,win,changes,fire,tap,trace}=fixture(390,365);
  const event={lon:-179,lat:-19,depth:520,mag:6,id:'event_X'};
  const vm={cut,land:{features:[]},filtered:[event,{...event,id:'atlantic',lon:-16,lat:25}],
    section:{lengthKm:1167,points:[{event,km:715,offsetKm:18}]},state:{fold:0,selectedId:null}};
  const p=projection(box.width,box.height),[x,y]=p.xy(event.lon,event.lat);
  const plot=sectionLayout(box.width,box.height,vm.section.lengthKm);
  for(const fold of [0,.2,.5,.8,1]) {
    trace.length=0;
    scene.update({...vm,state:{fold,selectedId:event.id}});
    const cx=x+(plot.x(715)-x)*fold,cy=y+(plot.y(520)-y)*fold;
    assert.ok(trace.some(([a,b])=>Math.hypot(a-cx,b-cy)<1e-5));
    tap(cx,cy); assert.equal(changes.at(-1).selectedId,event.id);
    assert.equal(button.hidden,fold>0);
  }
  tap(x,y,22);assert.equal(changes.length,5,'scroll gestures must not select');
  scene.update(vm);
  fire(button,'click');
  assert.match(canvas['aria-label'],/World map, 2 visible/);
  tap(...projection(box.width,box.height,true).xy(-16,25));
  assert.equal(changes.at(-1).selectedId,'atlantic');
  fire(button,'click');
  assert.match(canvas['aria-label'],/Pacific map, 1 visible/);
  fire(canvas,'keydown',{key:'Enter'});assert.equal(changes.at(-1).selectedId,event.id);
  fire(canvas,'keydown',{key:'Escape'});assert.equal(changes.at(-1).selectedId,null);
  box.width=900;fire(win,'resize');assert.equal(canvas.width,900);
  scene.destroy(); const n=changes.length; tap(x,y);assert.equal(changes.length,n);
});
