'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {build}=require('./build-levels.cjs');
const source=JSON.parse(fs.readFileSync(path.join(__dirname,'levels','tigel.ldtk'),'utf8'));
const entities=(project,n)=>project.levels.find(l=>l.identifier==='Route_'+n).layerInstances.flatMap(l=>l.entityInstances||[]);
const kind=item=>item.fieldInstances.find(f=>f.__identifier==='kind');
function rejects(change,message) {
  const copy=structuredClone(source);
  change(copy);
  assert.throws(()=>build(copy),message);
}
rejects(p=>{p.levels=p.levels.filter(l=>l.identifier!=='Route_14');},/Missing LDtk levels: Route_14/);
rejects(p=>{kind(entities(p,'01').find(i=>i.__identifier==='Deposit')).__value='unknown';},/Route_01 Deposit unknown reagent/);
rejects(p=>{kind(entities(p,'07').find(i=>i.__identifier==='Site'&&kind(i).__value==='sluice')).__value='sluce';},/Route_07 unexpected Site: sluce/);
rejects(p=>{kind(entities(p,'10').find(i=>i.__identifier==='Site'&&kind(i).__value==='fragment')).__value='cache';},/Route_10 Site fragment expected 3, got 2/);
rejects(p=>{kind(entities(p,'20').find(i=>i.__identifier==='Mechanism')).__value='crate';},/Route_20 requires Mechanism float/);
console.log('PASS LDtk export rejects missing levels, bad reagents, incorrect sites and missing transport');
