import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const load=name=>JSON.parse(readFileSync(new URL('../dist/data/'+name,import.meta.url),'utf8'));
const catalog=load('catalog.json');
const events=catalog.shards.flatMap(load);
test("the historical snapshot is complete, unique and chronological",()=>{
 assert.deepEqual(catalog.range,[1976,2025]);
 assert.equal(events.length,catalog.eventCount);
 assert.equal(new Set(events.map(e=>e[5])).size,23562);
 const start=Date.UTC(1976,0,1),end=Date.UTC(2026,0,1);
 for(let i=0;i<events.length;i++){
   const [t,lon,lat,d,m,id,place]=events[i];
   assert.ok(t>=start&&t<end&&(!i||t>=events[i-1][0]));
   assert.ok(Math.abs(lon)<=180&&Math.abs(lat)<=90&&d>=-10&&d<=800&&m>=5.5);
   assert.match(id,/^[a-z0-9_-]+$/i);assert.equal(typeof place,'string');
 }
});
test("depth counts, dateline window, extremes and polar contrast match the snapshot",()=>{
 assert.equal(events.filter(e=>e[3]<70).length,18831);
 assert.equal(events.filter(e=>e[3]>=70&&e[3]<300).length,3306);
 assert.equal(events.filter(e=>e[3]>=300).length,1425);
 assert.equal(events.filter(e=>e[3]>=300&&(e[1]>=174||e[1]<=-170)&&e[2]>=-27&&e[2]<=-12).length,759);
 assert.equal(events.filter(e=>e[2]<-70).length,2);
 assert.equal(Math.max(...events.map(e=>e[3])),700);
 assert.equal(events.filter(e=>e[4]>=8).length,40);
 assert.equal(events.filter(e=>e[4]===9.1).length,2);
});
test('Natural Earth assets and module references exist in the distribution',()=>{
 const geo=load('land.geojson');
 assert.ok(geo.type==='FeatureCollection'&&geo.features.length>50);
 for(const f of ['index.html','app.js','style.css','globe.js','sections.js','icon.svg'])
  assert.ok(readFileSync(new URL('../dist/'+f,import.meta.url)).length>10,f);
});
