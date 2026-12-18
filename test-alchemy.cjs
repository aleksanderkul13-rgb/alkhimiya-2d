const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
for (const file of ['alchemy.js','deep-alchemy.js','hydraulics.js','material-world.js','adventure.js','level-layouts.js','expedition.js','route-quests.js','campaign.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname,file),'utf8'),{filename:file});
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS',name);}
const catalog={...Alchemy.base};
const brew=(parts,options={})=>Alchemy.react(parts,catalog,{heat:0,time:0,damp:false,...options});
test('Old campaign recipes and all books',()=>{
  assert.equal(brew(['water','ember'],{heat:1}).id,'fire');
  assert.equal(brew(['iron','crystal'],{heat:2}).id,'alloy');
  assert.equal(brew(['water','quartz']).material.effect,'frost');
  assert.equal(brew(['crystal','water']).material.effect,'light');
  for(const [id,r] of Object.entries(Alchemy.effects))if(r.pair)assert.equal(brew(r.pair,{heat:r.heat,time:1,known:[id]}).id,`charm-${id}`);
});
test('Repeatable formulas, proportions and processing',()=>{
  const a=brew(['water','quartz','quartz']);
  assert.deepEqual(a,brew(['water','quartz','quartz']));
  const b=brew(['water','water','quartz']);
  assert.notEqual(a.id,b.id);assert.ok(a.material.physical.cold>b.material.physical.cold);
  assert.ok(b.material.radius>a.material.radius);
  assert.notEqual(brew(['resin','water']).material.physical.adhesion,brew(['water','resin']).material.physical.adhesion);
  for(let process=1;process<6;process++)assert.notEqual(brew(['water','resin'],{process}).id,brew(['water','resin']).id);
  assert.equal(brew(['ember','coal'],{heat:3}).danger,true);
  assert.equal(brew(['water','quartz'],{heat:0}).danger,false);
});
test('Intermediates, multiple effects and finite recipe yields',()=>{
  const first=brew(['water','resin','ember'],{heat:1,stir:1});catalog[first.id]=first.material;
  const next=brew([first.id,'quartz','ember'],{heat:0});
  assert.ok(next.material.effects.length>=2);
  for(let process=0;process<6;process++)assert.ok(brew(['water','water','resin'],{process}).yieldCount<=3);
  for(const v of Object.values(next.material.physical))assert.ok(Number.isFinite(v));
  assert.equal(brew(['missing','water']),null);
});
const room={width:300,chapter:0,platforms:[{x:0,y:180,w:300,h:90}],pools:[]};
const empty={version:1,tick:0,cells:[],pending:[]};
const run=(world,seconds)=>{for(let n=0;n<seconds*30;n++)world.update(1/30);};
const cell=MaterialWorld.SIZE,cols=Math.ceil(room.width/cell);
const oldCell=6,split=(oldCell/cell)**2,portion=6*split;
const bed=180-cell;
// Keep the physical area of each fixture when changing the particle grid.
function fill(world,type,x,y,width,height,id,temp){
  for(let px=x;px<x+width;px+=cell)for(let py=y;py<y+height;py+=cell)
    assert.ok(world.put(type,px,py,id,temp),`blocked ${type} at ${px},${py}`);
}
test('Four independently addressable particles fit each former cell and a dose keeps its area',()=>{
  assert.equal(cell,3);
  const w=MaterialWorld.create(room,catalog,empty);
  for(const [x,y,type,id] of [[120,150,'water','water'],[123,150,'sand','quartz'],
    [120,153,'metal','iron'],[123,153,'liquid','charm-heal']]){
    assert.ok(w.put(type,x,y,id));
    assert.equal(w.cells.get(y/cell*cols+x/cell).type,type);
    assert.equal(w.put(type,x+2,y+2,id),false);
  }
  assert.equal(w.mass,4);
  const dose=MaterialWorld.create(room,catalog,empty);
  dose.apply(120,120,'water');
  assert.equal(dose.mass,24);
  assert.equal(dose.collect(120,120).id,'water');
  assert.equal(dose.mass,0);
  fill(dose,'water',120,150,18,12);
  dose.drain(120,138,1);
  assert.equal(dose.mass,23);
  assert.equal(dose.collect(120,150),null);
});
test('Loading v6 splits each cell and pending portion once, preserving properties and location',()=>{
  const values=['liquid','charm-heal',28,.5,2,.25,.3,.75,false,0,null,null,3,7,.5,2];
  const legacy={version:6,tick:11,batch:7,cells:[[20,25,...values]],
    pending:[{x:204,y:120,id:'water',batch:6,dose:1,active:true}]};
  const world=MaterialWorld.create(room,catalog,legacy);
  const snapshot=world.snapshot();
  assert.ok(snapshot.version>=7);
  assert.equal(snapshot.tick,11);
  assert.equal(snapshot.batch,7);
  assert.equal(world.mass,8);
  assert.equal(snapshot.cells.length,4);
  assert.deepEqual(snapshot.cells.map(([x,y])=>[x,y]).sort(),[[40,50],[40,51],[41,50],[41,51]]);
  for(const row of snapshot.cells)assert.deepEqual(row.slice(2),values);
  assert.equal(snapshot.pending.length,4);
  assert.ok(snapshot.pending.every(p=>p.id==='water'&&p.batch===6&&p.dose===1&&p.active));
  const restored=MaterialWorld.create(room,catalog,JSON.parse(JSON.stringify(snapshot)));
  assert.deepEqual(restored.snapshot(),snapshot);
  restored.update(1/30);
  assert.equal(restored.mass,8);
  assert.equal(restored.snapshot().pending.length,0);
});
test('Freeze, walk on ice, melt and conserve mass',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  fill(world,'water',120,174,36,6,'water',-5);
  const mass=world.mass;run(world,.1);
  assert.equal([...world.cells.values()].filter(c=>c.type==='ice').length,portion);
  assert.equal(world.surface(123,160,180),174);
  for(const c of world.cells.values())c.temperature=10;
  run(world,.1);assert.equal(world.surface(123,160,180),null);assert.equal(world.mass,mass);
});
test('Heat transfer conserves energy between different heat capacities',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.put('metal',120,bed,'iron',90);world.put('ice',120+cell,bed,'water',-90);
  const heat=()=>[...world.cells.values()].reduce((s,c)=>s+c.temperature*Alchemy.properties(catalog[c.id]).heatCapacity,0);
  const before=heat();world.update(1/30);assert.ok(Math.abs(heat()-before)<1e-8);
  assert.ok([...world.cells.values()].every(c=>Math.abs(c.temperature)<90));
});
test('Boil and condense without deleting water',()=>{
  const world=MaterialWorld.create(room,catalog,empty);world.put('water',120,174,'water',120);run(world,.1);
  assert.equal([...world.cells.values()][0].type,'steam');
  for(const c of world.cells.values())c.temperature=50;
  run(world,.1);assert.equal([...world.cells.values()][0].type,'water');assert.equal(world.mass,1);
});
test('Dense material sinks, samples consume material, reload retains state',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  fill(world,'water',120,174,36,6);
  const sample=world.collect(135,174);assert.equal(sample.id,'water');assert.equal(world.mass,0);assert.equal(world.collect(135,174),null);
  world.put('sand',120,150,'iron');run(world,1);assert.equal([...world.cells.values()][0].y*cell,bed);
  const restored=MaterialWorld.create(room,catalog,world.snapshot());assert.deepEqual(restored.snapshot(),world.snapshot());
});
test('Fixed timestep is independent of render update grouping',()=>{
  const a=MaterialWorld.create(room,catalog,empty), b=MaterialWorld.create(room,catalog,empty);
  for(const w of [a,b]){w.put('water',120,120);w.put('sand',126,120,'iron');}
  for(let i=0;i<120;i++)a.update(1/60);
  for(let i=0;i<30;i++)b.update(1/15);
  assert.deepEqual(a.snapshot(),b.snapshot());
});
test('All 21 campaign maps initialize and retain finite, bounded material states',()=>{
  for(let i=0;i<Campaign.size;i++){
    const world=MaterialWorld.create(Campaign.prepare(i),catalog);const initial=world.mass;run(world,.2);
    assert.equal(world.mass,initial);
    for(const c of world.cells.values())assert.ok(Number.isFinite(c.temperature)&&c.temperature<1e6);
  }
});
test('Old created materials without physical metadata remain usable',()=>{
  catalog.old={name:'Старый настой',traits:[0,5,0,0],effect:'frost',liquid:true,color:'#abcdef'};
  assert.ok(brew(['old','water']).material);
});
test('Fuel is exhausted and collecting spent matter cannot refill its fuel',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  fill(world,'wood',120,174,36,6,'resin',250);
  run(world,5);assert.equal(world.mass,portion);
  for(const c of world.cells.values())assert.ok(c.fuel<.001);
  const cells=[...world.cells.values()];
  const sample=world.collect(cells[0].x*cell,cells[0].y*cell);
  // Smoke can separate while rising; where collected, the remaining energy must stay exhausted.
  if(sample)assert.ok(sample.fuel<.001);
});
test('Electrical conduction, corrosion, plant growth and melting change materials',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.put('metal',120,bed,'iron',20);world.put('metal',120+cell,bed,'iron',20);
  const [a,b]=[...world.cells.values()];a.charge=8;world.update(1/30);assert.ok(b.charge>0);assert.ok(a.charge+b.charge<8);
  a.temperature=700;world.update(1/30);assert.equal(a.type,'liquid');a.temperature=20;world.update(1/30);assert.equal(a.type,'metal');
  a.health=.01;const acid=brew(['resin','resin','water'],{stir:1});catalog[acid.id]=acid.material;
  world.apply(120,174,acid.id);assert.equal(a.type,'sand');
  const garden=MaterialWorld.create(room,catalog,empty);garden.put('plant',120,bed,'fungus');garden.put('liquid',120+cell,bed,'charm-heal');
  run(garden,.1);assert.equal([...garden.cells.values()].filter(c=>c.type==='plant').length,2);
});
test('Latent compounds wait for activation, and separation yields no extra portions',()=>{
  const material=brew(['water','ember','resin'],{trigger:1});catalog[material.id]=material.material;
  const world=MaterialWorld.create(room,catalog,empty);world.apply(120,174,material.id);
  assert.ok([...world.cells.values()].every(c=>!c.activated));
  for(const c of world.cells.values())c.temperature=80;
  run(world,.1);assert.ok([...world.cells.values()].some(c=>c.activated));
  for(const process of [2,4]){
    const result=brew(['water','iron','resin','resin'],{process});
    assert.equal(result.yieldCount+result.byproduct.count,4);assert.equal(result.byproduct.material.liquid,false);
  }
});
test('Equivalent behavior shares identity while preserving each exact formula',()=>{
  const a=brew(['water','quartz']),b=brew(['quartz','water']);
  assert.equal(a.id,b.id);assert.notDeepEqual(a.formula.sequence,b.formula.sequence);
});
test('Pressure and heavy impacts break ice into persistent shards rather than refreezing instantly',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.put('steam',120,bed,'water',140);world.put('metal',120-cell,bed,'iron',140);world.put('metal',120+cell,bed,'iron',140);world.put('ice',120,bed-cell,'water',-40);
  const lid=[...world.cells.values()].find(c=>c.type==='ice');lid.health=.001;
  world.update(1/30);assert.equal(lid.type,'ice-shard');assert.equal(world.mass,4);
  const other=MaterialWorld.create(room,catalog,empty);other.put('ice',120,174,'water',-30);other.shatter(120,174,3);run(other,.2);
  assert.equal([...other.cells.values()][0].type,'ice-shard');
});
// A legacy save uses old grid coordinates. Relabelling a current snapshot
// would both rescale the terrain and count the new IntGrid lakes twice.
function savedPools(area,version,ambient){
  const cells=[];
  for(const p of area.pools){
    for(let x=p.x+oldCell;x<p.x+p.w-oldCell;x+=oldCell)
      for(let y=p.y-oldCell;y>=p.y-18;y-=oldCell)
        cells.push([Math.floor(x/oldCell),Math.floor(y/oldCell),'water','water',ambient,0,0,0,0,1,true,0]);
  }
  return {version,tick:0,cells,pending:[]};
}
test('New lakes contain water only and legacy bank props are removed without deleting native water',()=>{
  const a=Campaign.prepare(0);
  const world=MaterialWorld.create(a,catalog);
  assert.ok(world.mass>0 && [...world.cells.values()].every(cell=>cell.type==='water'));
  const pool=a.pools[0];
  const bankX=pool.x+pool.w+18;
  const snapshot=savedPools(a,2,20);
  const water=snapshot.cells.length*split;
  snapshot.cells.push([Math.floor(bankX/oldCell),Math.floor((pool.y-6)/oldCell),'metal','iron',20,0,0,0,0,1,true,0]);
  const restored=MaterialWorld.create(a,catalog,snapshot);
  assert.equal(restored.mass,water+MaterialWorld.create({...a,pools:[]},catalog).mass);
  assert.ok([...restored.cells.values()].every(cell=>cell.type==='water'));
});
test('IntGrid lakes seed a legacy save once and preserve changes after reopening',()=>{
  const area=Campaign.prepare(3);
  assert.ok(area.lakes.length);
  const before=MaterialWorld.create(area,catalog);
  const legacy=savedPools(area,3,3);
  const upgraded=MaterialWorld.create(area,catalog,legacy);
  const extension=w=>[...w.cells.keys()].filter(i=>i%Math.ceil(area.width/cell)*cell>=area.entranceToExtension).sort((a,b)=>a-b);
  assert.deepEqual(extension(upgraded),extension(before));
  assert.equal(upgraded.mass,legacy.cells.length*split+extension(before).length);
  upgraded.drain(area.entranceToExtension,area.width,10000);
  const restored=MaterialWorld.create(area,catalog,upgraded.snapshot());
  assert.equal(restored.mass,upgraded.mass);
  assert.equal(restored.mass,legacy.cells.length*split);
  assert.ok(restored.mass<before.mass);
});
test('A direct light potion can be discovered before obtaining an enchantment book',()=>{
  assert.equal(brew(['water','crystal'],{heat:0,time:1}).id,'charm-light');
});
test('Creature forces move water and loose grains without deleting mass, and resin grips',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.put('water',120,155);
  world.put('sand',126,162,'quartz');
  world.put('liquid',102,163,'resin');
  assert.ok(world.traction(104,168).speed<.6);
  const original=[...world.cells.values()].filter(c=>c.type!=='liquid').map(c=>c.x);
  assert.equal(world.displace(117,165,1,.9),2);
  assert.equal(world.mass,3);
  assert.deepEqual([...world.cells.values()].filter(c=>c.type!=='liquid').map(c=>c.x).sort(),original.map(x=>x+1).sort());
  world.put('wood',144,162,'resin');
  world.heatAt(144,162,1);
  assert.ok(world.luminous(130,170).some(source=>source.effect==='fire'));
});
test('The order of reagents cannot overwrite a batch with distinct traits',()=>{
  const first=brew(['water','ember']),second=brew(['ember','water']);
  catalog[first.id]=first.material;
  const before=brew([first.id,'water']);
  catalog[second.id]=second.material;
  assert.notEqual(first.id,second.id);
  assert.deepEqual(brew([first.id,'water']),before);
  for(const id of Object.keys(Alchemy.base)){
    const p=Alchemy.properties(Alchemy.base[id]);
    assert.ok(p.melting<p.boiling,id);
  }
});
test('Impact waits for contact, fires once per batch, and survives a save in mid-air',()=>{
  const materials={...catalog,impact:{...catalog['charm-light'],trigger:3}};
  let calls=0;
  let world=MaterialWorld.create(room,materials,empty,()=>{},()=>calls++);
  world.apply(120,72,'impact');
  run(world,.1);assert.equal(calls,0);
  assert.ok([...world.cells.values()].every(c=>!c.activated));
  world=MaterialWorld.create(room,materials,world.snapshot(),()=>{},()=>calls++);
  run(world,2);assert.equal(calls,1);
  assert.ok([...world.cells.values()].every(c=>c.activated));
  const struck=MaterialWorld.create(room,materials,empty,()=>{},()=>calls++);
  struck.apply(120,90,'impact');struck.shatter(120,90,.5);
  run(struck,.05);assert.equal(calls,2);
});
test('Stored light fades on a reloaded map, while a storm potion charges real water',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.apply(120,120,'charm-light');
  run(world,6);
  assert.ok(world.luminous(0,300).some(c=>c.remaining>0&&c.remaining<10));
  const after=MaterialWorld.create(room,catalog,world.snapshot());run(after,10);
  assert.equal(after.luminous(0,300).length,0);
  const pool=MaterialWorld.create(room,catalog,empty);
  fill(pool,'water',126,174,36,6);
  pool.apply(120,172,'charm-shock');
  assert.ok([...pool.cells.values()].some(c=>c.type==='water'&&c.charge>1));
});
test('A complete sample wins over nearer grains. Decanting and spraying preserve charge',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.put('sand',120,155,'quartz');
  fill(world,'water',114,174,36,6);
  for(const cell of world.cells.values())if(cell.type==='water')cell.charge=1;
  const sample=world.collect(120,155);assert.equal(sample.id,'water');assert.equal(world.mass,1);
  const materials={...catalog,sample:{...catalog['charm-shock'],storedCharge:sample.charge}};
  for(const portions of [1,3]){
    const pool=MaterialWorld.create(room,materials,empty);
    fill(pool,'water',126,174,36,6);
    for(let i=0;i<portions;i++)pool.apply(120+i*6,165,'sample',1/portions);
    assert.equal(pool.mass,portion*2);
    assert.equal([...pool.cells.values()].reduce((v,c)=>v+c.charge,0),portion);
  }
});
test('Dormant nutrients require heat and adjacent wood cannot corrode itself',()=>{
  const materials={...catalog,food:{...catalog['charm-heal'],trigger:1}};
  const world=MaterialWorld.create(room,materials,empty);
  world.put('plant',114,bed,'fungus');world.apply(126,bed,'food');
  world.put('wood',240,bed,'resin');world.put('wood',240+cell,bed,'resin');
  run(world,.1);
  assert.equal([...world.cells.values()].filter(c=>c.type==='plant').length,1);
  for(const c of world.cells.values())if(c.id==='food')c.temperature=80;
  run(world,.2);
  assert.ok([...world.cells.values()].some(c=>c.type==='plant'&&c.id==='food'));
  run(world,10);
  assert.ok([...world.cells.values()].filter(c=>c.id==='resin').every(c=>c.type==='wood'&&c.health===1));
});
test('Overlapping moving and removed ledges do not erase static terrain',()=>{
  const a={x:114,y:66,w:48,h:18},b={...a};
  const area={...room,platforms:[...room.platforms,a,b]};
  const world=MaterialWorld.create(area,catalog,empty);
  assert.equal(world.put('sand',120,72,'quartz'),false);
  a.x=180;world.updateGeometry(a);
  assert.equal(world.put('sand',120,72,'quartz'),false);
  area.platforms.pop();world.updateGeometry(b);
  assert.equal(world.put('sand',120,72,'quartz'),true);
  assert.equal(world.put('sand',186,72,'quartz'),false);
});
test('All 1152 basic recipes have ordered phase thresholds and quartz boils after melting',()=>{
  const base=Object.keys(Alchemy.base).filter(k=>!k.startsWith('charm-'));
  let count=0;
  for(const a of base)for(const b of base)for(const heat of [0,1,2,3])for(const time of [0,1]){
    const p=Alchemy.properties(brew([a,b],{heat,time}).material);
    assert.ok(p.melting<p.boiling,[a,b,heat,time]);count++;
  }
  assert.equal(count,1152);
  const world=MaterialWorld.create(room,catalog,empty);
  const p=Alchemy.properties(catalog.quartz);
  world.put('sand',120,174,'quartz',p.melting+5);
  const c=[...world.cells.values()][0];
  world.update(1/30);assert.equal(c.type,'liquid');
  c.temperature=p.boiling+5;world.update(1/30);assert.equal(c.type,'steam');
});
test('Communicating vessels settle across openings, never through an intact wall',()=>{
  for(const gap of [0,2,4,8]){
    const area={width:180,chapter:0,platforms:[{x:0,y:180,w:180,h:100},{x:84,y:6,w:12,h:174-gap*6}],pools:[]};
    const w=MaterialWorld.create(area,catalog);
    fill(w,'water',cell,108,84-cell,72);
    run(w,10);
    const cells=[...w.cells.values()];
    const height=(lo,hi)=>180-Math.min(180,...cells.filter(c=>c.x*cell>=lo&&c.x*cell<hi).map(c=>c.y*cell));
    const left=height(0,84),right=height(96,180);
    assert.equal(w.mass*cell*cell,(84-cell)*72);
    if(!gap)assert.deepEqual([left,right],[72,0]);
    else assert.ok(right>0&&Math.abs(left-right)<=cell);
  }
});
test('Ice, sand and wooden platforms lose support and settle with no lost particles',()=>{
  for(const type of ['ice','wood','sand']){
    const block={x:120,y:90,w:72,h:12};
    const a={width:300,chapter:0,platforms:[{x:0,y:222,w:300,h:90},block],pools:[]};
    const w=MaterialWorld.create(a,catalog);
    fill(w,type,126,90-cell,54,cell,type==='ice'?'water':type==='wood'?'resin':'quartz',type==='ice'?-7:20);
    run(w,.2);assert.ok([...w.cells.values()].every(c=>c.y*cell===90-cell));
    a.platforms.pop();w.updateGeometry(block);run(w,1.5);
    assert.ok([...w.cells.values()].every(c=>c.y*cell===222-cell));
    assert.equal(w.mass,54/cell);
  }
});
test('Pressure and body displacement move identifiable packets by one edge',()=>{
  const w=MaterialWorld.create(room,catalog,empty);
  fill(w,'water',36,108,54,72);
  fill(w,'water',90,150,162,30);
  function trace(action) {
    const before=[...w.cells.values()].map(c=>[c,c.x,c.y]);
    action();
    assert.equal(w.mass,before.length);
    assert.ok(before.some(([c,x,y])=>x!==c.x||y!==c.y));
    for(const [c,x,y] of before) {
      assert.ok(Math.abs(x-c.x)+Math.abs(y-c.y)<=1);
      assert.equal(w.cells.get(c.y*cols+c.x),c);
    }
  }
  trace(()=>w.flow.equalize());
  const index=168/cell*cols+66/cell;
  trace(()=>w.flow.occupy([index]));
  assert.ok(!w.cells.has(index));
});
test('A submerged load fills its own wake on both passes without pumping the surface',()=>{
  const tank={...room,platforms:[{x:0,y:222,w:300,h:90}]};
  for(const type of ['water','liquid'])for(const width of [4,24/cell]){
    const w=MaterialWorld.create(tank,catalog,empty);
    fill(w,type,cell,126,tank.width-2*cell,96,type==='water'?'water':'charm-heal');
    const mass=w.mass;
    let surface;
    for(let t=0;t<=320;t++){
      const x=Math.floor((60+Math.max(0,Math.min(t-120,320-t))*1.5)/cell);
      const mask=[];
      for(let j=150/cell;j<150/cell+width;j++)for(let i=x;i<x+width;i++)mask.push(j*cols+i);
      w.update(1/60);
      w.flow.occupy(mask);
      assert.equal(w.mass,mass);
      if(t<120)continue;
      for(const i of mask)assert.ok(!w.cells.has(i),'liquid trapped inside load');
      const top=[...w.cells.keys()].filter(i=>i<126/cell*cols).sort((a,b)=>a-b);
      surface??=top;
      assert.deepEqual(top,surface,'surface shifted on frame '+t);
      assert.equal(top.length,mask.length);
    }
  }
});
test('Two moving creatures cannot relay a packet or lift a flat lake over itself',()=>{
  const w=MaterialWorld.create(room,catalog,empty);
  w.put('water',120,155);
  const particle=[...w.cells.values()][0];
  assert.equal(w.displace(117,165,1,.9),1);
  assert.equal(w.displace(123,165,1,.9),0);
  assert.equal(particle.x*cell,120+cell);
  const lake=MaterialWorld.create(room,catalog,empty);
  fill(lake,'water',cell,150,room.width-2*cell,30);
  const before=new Set(lake.cells.keys());
  for(let x=60;x<=210;x+=6){
    lake.update(1/60);
    lake.displace(x,164,1,1);
    assert.equal(lake.mass,before.size);
    for(const i of lake.cells.keys())assert.ok(before.has(i));
  }
});
test('Submerged platforms route water round their sides and clear remaining overlaps after stopping',()=>{
  for(const wide of [false,true]){
    const ledge={x:60,y:150,w:wide?72:24,h:wide?12:24};
    const tank={...room,platforms:[{x:0,y:222,w:300,h:90},ledge]};
    const w=MaterialWorld.create(tank,catalog,empty);
    for(let x=cell;x<tank.width-cell;x+=cell)for(let y=126;y<222;y+=cell)w.put('water',x,y);
    const mass=w.mass;
    for(let t=0;t<45;t++){
      const before=[...w.cells.values()].map(c=>[c,c.x,c.y]);
      w.update(1/60);
      for(const [c,x,y] of before)assert.ok(Math.max(Math.abs(c.x-x),Math.abs(c.y-y))*cell<=6);
      if(t%12===0&&t<30){
        const entering=[...w.cells.values()].map(c=>[c,c.x,c.y]);
        if(wide)ledge.y+=6;else ledge.x+=6;
        w.updateGeometry(ledge);
        for(const [c,x,y] of entering)assert.ok(Math.abs(c.x-x)+Math.abs(c.y-y)<=1);
      }
      assert.equal(w.mass,mass);
      for(const [c,x,y] of before)assert.ok(Math.max(Math.abs(c.x-x),Math.abs(c.y-y))*cell<=6);
    }
    for(let x=ledge.x;x<ledge.x+ledge.w;x+=cell)
      for(let y=ledge.y;y<ledge.y+ledge.h;y+=cell)assert.equal(w.submerged(x,y),false);
  }
});
test('A moving ledge cannot push water through a sealed ceiling',()=>{
  const roof={x:48,y:114,w:150,h:12};
  const a={...room,platforms:[...room.platforms,roof]};
  const w=MaterialWorld.create(a,catalog,empty);
  w.put('water',120,126);
  const ledge={x:108,y:126,w:30,h:12};
  a.platforms.push(ledge);w.updateGeometry(ledge);
  assert.equal(w.mass,1);
  const packet=[...w.cells.values()][0];
  assert.ok(packet.y*cell>=ledge.y);
  assert.ok(packet.y*cell>=ledge.y+ledge.h||packet.x*cell<ledge.x||packet.x*cell>=ledge.x+ledge.w);
});
test('Sinking a column never relays the same water packet through the stack',()=>{
  const w=MaterialWorld.create(room,catalog);
  fill(w,'water',3,120,294,60);
  fill(w,'metal',90,84,cell,36,'iron');
  const tracer=w.cells.get(40*cols+30),mass=w.mass;
  tracer.charge=.7;tracer.temperature=40;
  const before=[...w.cells.values()].map(c=>[c,c.x,c.y]);
  w.flow.settle();
  for(const [c,x,y] of before)assert.ok(Math.abs(c.x-x)+Math.abs(c.y-y)<=1);
  assert.equal(w.mass,mass);assert.equal(tracer.charge,.7);assert.equal(tracer.temperature,40);
  assert.equal(w.cells.get(40*cols+30).type,'metal');
  run(w,.5);assert.equal(w.mass,mass);
  assert.ok([...w.cells.values()].some(c=>c.type==='metal'&&c.y*cell===bed));
});
test('A full sealed chamber queues the dose locally until a real opening exists',()=>{
  const lid={x:0,y:120,w:150,h:9},barrier={x:150,y:120,w:9,h:60};
  const a={...room,platforms:[...room.platforms,lid,barrier]};
  const w=MaterialWorld.create(a,catalog);
  fill(w,'water',3,129,147,51);
  const mass=w.mass;
  w.apply(132,144,'water');run(w,.2);
  assert.equal(w.mass,mass+portion);assert.equal(w.snapshot().pending.length,portion);
  assert.ok([...w.cells.values()].every(c=>c.x*cell<150&&c.y*cell>=129));
  w.updateGeometry(barrier,false);run(w,.5);
  assert.equal(w.mass,mass+portion);assert.equal(w.snapshot().pending.length,0);
});
test('One wall insulates the other pool from fire, waves, and sampling until removed',()=>{
  const wall={x:150,y:60,w:9,h:120};
  const w=MaterialWorld.create({...room,platforms:[...room.platforms,wall]},catalog);
  fill(w,'water',159,150,18,30);
  const target=w.cells.get(50*cols+54);
  assert.equal(w.collect(164,150,141,150),null);
  w.apply(141,150,'fire');w.heatAt(146,150);
  assert.equal(target.temperature,20);
  w.flow.splash(141,150,180);w.flow.advance(.25);
  assert.equal(w.flow.height(162,150),0);
  w.updateGeometry(wall,false);
  w.apply(141,150,'fire');
  assert.ok(target.temperature>20);
  assert.equal(w.collect(164,150,141,150).id,'water');
});
test('Restoring an uneven last layer does not change submersion for the first half second',()=>{
  const w=MaterialWorld.create(room,catalog);
  fill(w,'water',3,135,294,45);w.put('water',60,132);run(w,1);
  const copy=MaterialWorld.create(room,catalog,w.snapshot());
  assert.equal(w.submerged(60,133),false);
  for(let i=0;i<32;i++){
    for(let x=3;x<297;x+=3)for(let y=132;y<=136;y+=.25)assert.equal(copy.submerged(x,y),w.submerged(x,y));
    copy.update(1/60);
  }
});
test('The atmosphere requires an actual vent even for large steam chambers',()=>{
  function pressure(width){
    const ceiling={x:3,y:9,w:width,h:3};
    const w=MaterialWorld.create({...room,width:width+6,platforms:[ceiling,{x:0,y:282,w:width+6,h:72}]},catalog);
    fill(w,'steam',3,12,120,180,'water',150);w.flow.chambers();
    const p=w.pressureAt(66,66);
    w.updateGeometry(ceiling,false);w.flow.chambers();assert.equal(w.pressureAt(66,66),0);
    return p;
  }
  const a=pressure(240),b=pressure(243);
  assert.ok(a>.7&&b>.7&&b<a&&a-b<.02);
});
test('Free wood and ice float, bank ice stays anchored until the bank breaks',()=>{
  for(const type of ['wood','ice']){
    const bank={x:87,y:135,w:3,h:24};
    const w=MaterialWorld.create({...room,platforms:[...room.platforms,bank]},catalog);
    w.put(type,90,150,type==='ice'?'water':'resin',-50);
    const piece=[...w.cells.values()][0];
    for(let x=3;x<297;x+=3)for(let y=120;y<180;y+=3)w.put('water',x,y);
    w.update(1/60);
    assert.equal(piece.y*cell,type==='ice'?150:147);
    w.updateGeometry(bank,false);run(w,.5);assert.ok(piece.y*cell<=120);
  }
});
console.log(`${checks} groups passed`);
