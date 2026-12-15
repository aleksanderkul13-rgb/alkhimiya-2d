'use strict';
const fs = require('node:fs');
const path = require('node:path');
require('./adventure.js');
require('./alchemy.js');
require('./deep-alchemy.js');
require('./expedition.js');
require('./route-quests.js');
require('./campaign.js');
const root = __dirname;
const source = path.join(root, 'levels', 'tigel.ldtk');
const output = path.join(root, 'level-layouts.js');
const types = {
  Trap: ['kind'], Device: ['id','name','effect'], Bench: ['damp'], Deposit: ['kind'],
  Pool: [], Grade: [], Ledge: [], Material: ['kind','reagent','temperature'], Mechanism: ['kind','target'], Zone: ['kind','strength'],
  Landmark: ['kind'], Patrol: ['kind'], Depth: ['strength'], Site: ['kind'],
};
const kinds = new Set(['rock','icicle','cart','jet','spore','shell','beam','saw']);
const landmarks = new Set(['spire','glacier','roots','crater','mine','volcano','reef']);
const requiredSites = [
  'tracks pack','collapse shelter shelter ledge-cache','anvil',
  'fissure crack','icebank ridge tracks','',
  'sluice reed reed root','egg vine nest','',
  'fragment fragment fragment','orbit orbit landing landing','',
  'marek escort-lane escort-lane','rail-switch rail-stop','',
  'crust rim','updraft updraft chimney','',
  'air-pocket air-pocket air-pocket records records','rope-post rope-post','',
];
const routeIds = Array.from({length:Campaign.size},(_,i)=>'Route_'+String(i+1).padStart(2,'0'));
const materials = new Set(['water','ice','steam','metal','wood','sand','plant']);
function validateQuest(id,map) {
  const index=Number(id.slice(-2))-1;
  const counts=new Map();
  for(const kind of requiredSites[index].split(' ').filter(Boolean)) counts.set(kind,(counts.get(kind)||0)+1);
  if(index) counts.set('extension',1);
  const items=new Set();
  for(const {kind,x} of map.Site) {
    if(!counts.has(kind)&&kind!=='cache') throw Error(id+' unexpected Site: '+kind);
    if(['cache','ledge-cache','fragment','records','egg','sluice'].includes(kind)) {
      if(items.has(x)) throw Error(id+' overlapping Site pickup at x='+x+' ('+kind+')');
      items.add(x);
    }
  }
  for(const [kind,count] of counts) {
    const found=map.Site.filter(s=>s.kind===kind).length;
    if(found!==count) throw Error(id+' Site '+kind+' expected '+count+', got '+found);
  }
  if(index===19 && (map.Mechanism.filter(m=>m.kind==='float').length!==1 || !map.Zone.some(z=>z.kind==='current'))) {
    throw Error(id+' requires Mechanism float and Zone current');
  }
}

function readCavern(level, map) {
  const layer = level.layerInstances?.find(item=>item.__identifier==='Cavern');
  const grid = layer?.__gridSize;
  const rows = layer?.__cHei, columns = layer?.__cWid;
  const cells = layer?.intGridCsv;
  const fail = detail => { throw Error(`${level.identifier} Cavern: ${detail}`); };
  if (layer?.__type!=='IntGrid' || grid!==8 || columns*grid!==level.pxWid || rows*grid!==level.pxHei ||
      layer.__pxTotalOffsetX || layer.__pxTotalOffsetY || cells?.length!==rows*columns) fail('invalid grid size or offset');
  const values = {1:'Rock',2:'Lava',3:'Ground',4:'Lake'};
  const rects = {Rock:[], Lava:[], Lake:[]};
  const ground = [];
  let active = new Map();
  for (let row=0; row<rows; row++) {
    const current = new Map();
    for (let start=0; start<columns;) {
      const value = cells[row*columns+start];
      if (value!==0 && !values[value]) fail(`unknown tile value ${value}`);
      let end=start+1;
      while (end<columns && cells[row*columns+end]===value) end++;
      if (value===3) for (let col=start;col<end;col++) ground[col] ??= row;
      if (rects[values[value]]) {
        const key = `${value}/${start}/${end}`;
        const previous = active.get(key);
        const rect = previous ?? {x:start*grid,y:row*grid,w:(end-start)*grid,h:0};
        rect.h+=grid;
        current.set(key,rect);
        if (!previous) rects[values[value]].push(rect);
      }
      start=end;
    }
    active=current;
  }
  const anchor = map.Grade.at(-1);
  const first = Math.ceil(anchor.x/grid);
  if (ground.length!==columns || ground.findIndex(value=>value!==undefined)!==first) fail('new ground must start at the last Grade and extend to the right edge');
  const floor = [];
  for (let col=first;col<columns;col++) {
    const row=ground[col];
    if (row<8 || row>43 || row===undefined) fail(`missing or unsafe ground at x=${col*grid}`);
    for (let y=row;y<rows;y++) if (cells[y*columns+col]!==3) fail(`hole below ground at x=${col*grid}`);
    const previous = floor.at(-1);
    if (previous?.y===row*grid) previous.w+=grid;
    else floor.push({x:col*grid,y:row*grid,w:grid});
  }
  if (Math.abs(floor[0].y-anchor.y)>8 || level.pxWid-floor.at(-1).x<64) fail('route needs a level entrance and exit');
  return {...rects, Ground:floor};
}

function build(project) {
  const levels = {};
  const routes = new Set(routeIds);
  for (const level of project.levels) {
    if (!routes.delete(level.identifier)) throw Error('Invalid or duplicate level ' + level.identifier);
    const map = Object.fromEntries(Object.keys(types).map(type => [type,[]]));
    for (const layer of level.layerInstances || []) {
      for (const item of layer.entityInstances || []) {
        const type = item.__identifier;
        if (!Object.hasOwn(map,type)) throw Error(level.identifier+' unknown entity: '+type);
        const [x,y] = item.px;
        const fields = Object.fromEntries(item.fieldInstances.map(field=>[field.__identifier,field.__value]));
        if (!Number.isFinite(x) || !Number.isFinite(y) || x<0 || x>level.pxWid || y<0 || y>level.pxHei) throw Error(level.identifier+' invalid position: '+type);
        if (types[type].some(field=>!(field in fields))) throw Error(level.identifier+' missing field: '+type);
        const reagent=type==='Material'?fields.reagent:fields.kind;
        if ((type==='Deposit'||type==='Material') && !Object.hasOwn(Alchemy.base,reagent)) {
          throw Error(level.identifier+' '+type+' unknown reagent: '+reagent);
        }
        if (type==='Material' && (!materials.has(fields.kind)||!Number.isFinite(fields.temperature))) {
          throw Error(level.identifier+' invalid Material: '+fields.kind+' at x='+x);
        }
        if (type==='Trap' && !kinds.has(fields.kind)) throw Error(level.identifier+' unknown trap: '+fields.kind);
        if (type==='Landmark' && !landmarks.has(fields.kind)) throw Error(level.identifier+' unknown landmark: '+fields.kind);
        if (type==='Depth' && (item.width<224 || x+item.width>level.pxWid || !Number.isFinite(fields.strength) || fields.strength<1 || fields.strength>100)) {
          throw Error(level.identifier+' invalid darkness region');
        }
        if (type==='Patrol' && (!Adventure.enemies[fields.kind] || Adventure.enemies[fields.kind].boss || x-item.width/2<0 || x+item.width/2>level.pxWid)) {
          throw Error(level.identifier+' invalid patrol: '+fields.kind);
        }
        map[type].push({x,y,w:item.width,...(['Landmark','Site'].includes(type)?{h:item.height}:{}),...fields,
          ...(['Mechanism','Patrol'].includes(type)?{id:item.iid}:{})});
      }
    }
    if (!map.Bench.length || map.Grade.length<2) throw Error(level.identifier+' needs a bench and terrain');
    if (new Set(map.Device.map(item=>item.id)).size!==map.Device.length) throw Error(level.identifier+' duplicate device id');
    for (const item of map.Mechanism) {
      if (!['crate','boulder','float','plate'].includes(item.kind)) throw Error(level.identifier+' unknown mechanism');
      if (item.kind==='plate' && !map.Device.some(device=>device.id===item.target)) throw Error(level.identifier+' missing plate target');
    }
    for (const zone of map.Zone) {
      if (!['draft','current','gravity','heat','cold'].includes(zone.kind) || zone.w<=0 || !Number.isFinite(zone.strength)) {
        throw Error(level.identifier+' invalid environment zone');
      }
    }
    validateQuest(level.identifier,map);
    map.Grade.sort((a,b)=>a.x-b.x);
    if (map.Grade.some((item,index)=>index && map.Grade[index-1].x===item.x)) throw Error(level.identifier+' duplicate grade x');
    levels[level.identifier]={...map,width:level.pxWid,...readCavern(level,map)};
  }
  if(routes.size) throw Error('Missing LDtk levels: '+[...routes].join(', '));
  return levels;
}

module.exports={build};
if(require.main===module) {
  const levels=build(JSON.parse(fs.readFileSync(source,'utf8')));
  const result = '// Generated from levels/tigel.ldtk with npm run levels.\n' +
    'globalThis.LevelLayouts = '+JSON.stringify(levels,null,2)+';\n';
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(output,'utf8')!==result) throw Error('Level export is stale; run npm run levels');
  } else fs.writeFileSync(output,result);
}
