import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CUTS as currentCuts} from '../dist/js/data.js';
import {CUTS as archivedCuts} from '../dist/archive/js/data.js';

test('earlier editions share the same historical catalog without duplicate downloads',async()=>{
  assert.equal(currentCuts, archivedCuts);
  const archive=new URL('../dist/archive/index.html',import.meta.url);
  const paper=new URL('../dist/paper-atlas/index.html',import.meta.url);
  for(const url of [archive,paper]){
    const html=await readFile(url,'utf8');
    assert.match(html,/aria-label="Faultlight editions"/);
    assert.match(html,/href="\.\.\/"[^>]*>Return to the current Faultlight/);
    for(const [,relPath] of html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)){
      assert.ok((await readFile(new URL(relPath,url))).length>0,relPath);
    }
  }
  const app=await readFile(new URL('./app.js',paper),'utf8');
  for(const name of ['land.geojson','catalog.json']){
    assert.ok(app.includes("'../data/"+name+"'"));
    assert.ok((await readFile(new URL('../data/'+name,paper))).length>0,name);
  }
});
