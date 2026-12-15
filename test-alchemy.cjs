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
test('Freeze, walk on ice, melt and conserve mass',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  for(let i=0;i<6;i++)world.put('water',120+i*6,174,'water',-5);
  const mass=world.mass;run(world,.1);
  assert.equal([...world.cells.values()].filter(c=>c.type==='ice').length,6);
  assert.equal(world.surface(123,160,180),174);
  for(const c of world.cells.values())c.temperature=10;
  run(world,.1);assert.equal(world.surface(123,160,180),null);assert.equal(world.mass,mass);
});
test('Heat transfer conserves energy between different heat capacities',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.put('metal',120,174,'iron',90);world.put('ice',126,174,'water',-90);
  const heat=()=>[...world.cells.values()].reduce((s,c)=>s+c.temperature*Alchemy.properties(catalog[c.id]).heatCapacity,0);
  const before=heat();world.update(1/30);assert.ok(Math.abs(heat()-before)<1e-8);
});
test('Boil and condense without deleting water',()=>{
  const world=MaterialWorld.create(room,catalog,empty);world.put('water',120,174,'water',120);run(world,.1);
  assert.equal([...world.cells.values()][0].type,'steam');
  for(const c of world.cells.values())c.temperature=50;
  run(world,.1);assert.equal([...world.cells.values()][0].type,'water');assert.equal(world.mass,1);
});
test('Dense material sinks, samples consume material, reload retains state',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  for(let i=0;i<6;i++)world.put('water',120+i*6,174);
  const sample=world.collect(135,174);assert.equal(sample.id,'water');assert.equal(world.mass,0);assert.equal(world.collect(135,174),null);
  world.put('sand',120,150,'iron');run(world,1);assert.equal([...world.cells.values()][0].y,29);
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
  for(let i=0;i<6;i++)world.put('wood',120+i*6,174,'resin',250);
  run(world,5);assert.equal(world.mass,6);
  for(const c of world.cells.values())assert.ok(c.fuel<.001);
  const cells=[...world.cells.values()];
  const sample=world.collect(cells[0].x*6,cells[0].y*6);
  // Smoke can separate while rising; where collected, the remaining energy must stay exhausted.
  if(sample)assert.ok(sample.fuel<.001);
});
test('Electrical conduction, corrosion, plant growth and melting change materials',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.put('metal',120,174,'iron',20);world.put('metal',126,174,'iron',20);
  const [a,b]=[...world.cells.values()];a.charge=8;world.update(1/30);assert.ok(b.charge>0);assert.ok(a.charge+b.charge<8);
  a.temperature=700;world.update(1/30);assert.equal(a.type,'liquid');a.temperature=20;world.update(1/30);assert.equal(a.type,'metal');
  a.health=.01;const acid=brew(['resin','resin','water'],{stir:1});catalog[acid.id]=acid.material;
  world.apply(120,174,acid.id);assert.equal(a.type,'sand');
  const garden=MaterialWorld.create(room,catalog,empty);garden.put('plant',120,174,'fungus');garden.put('liquid',126,174,'charm-heal');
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
  world.put('steam',120,174,'water',140);world.put('metal',114,174,'iron',140);world.put('metal',126,174,'iron',140);world.put('ice',120,168,'water',-40);
  const lid=[...world.cells.values()].find(c=>c.type==='ice');lid.health=.001;
  world.update(1/30);assert.equal(lid.type,'ice-shard');assert.equal(world.mass,4);
  const other=MaterialWorld.create(room,catalog,empty);other.put('ice',120,174,'water',-30);other.shatter(120,174,3);run(other,.2);
  assert.equal([...other.cells.values()][0].type,'ice-shard');
});
test('New lakes contain water only and legacy bank props are removed without deleting native water',()=>{
  const a=Campaign.prepare(0);
  const world=MaterialWorld.create(a,catalog);
  assert.ok(world.mass>0 && [...world.cells.values()].every(cell=>cell.type==='water'));
  const pool=a.pools[0];
  const bankX=pool.x+pool.w+18;
  assert.ok(world.put('metal',bankX,pool.y-6,'iron',20));
  const snapshot=world.snapshot();snapshot.version=2;
  const restored=MaterialWorld.create(a,catalog,snapshot);
  assert.equal(restored.mass,world.mass-1);
  assert.ok([...restored.cells.values()].every(cell=>cell.type==='water'));
});
test('IntGrid lakes seed a legacy save once and preserve changes after reopening',()=>{
  const area=Campaign.prepare(3);
  assert.ok(area.lakes.length);
  const before=MaterialWorld.create(area,catalog);
  const legacy=before.snapshot();
  legacy.version=3;legacy.cells=legacy.cells.filter(([column])=>column*6<area.entranceToExtension);
  const upgraded=MaterialWorld.create(area,catalog,legacy);
  assert.equal(upgraded.mass,before.mass);
  upgraded.drain(area.entranceToExtension,area.width,10000);
  const restored=MaterialWorld.create(area,catalog,upgraded.snapshot());
  assert.equal(restored.mass,upgraded.mass);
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
  for(let i=0;i<6;i++)pool.put('water',126+i*6,174);
  pool.apply(120,172,'charm-shock');
  assert.ok([...pool.cells.values()].some(c=>c.type==='water'&&c.charge>1));
});
test('A complete sample wins over nearer grains. Decanting and spraying preserve charge',()=>{
  const world=MaterialWorld.create(room,catalog,empty);
  world.put('sand',120,155,'quartz');
  for(let i=0;i<6;i++)world.put('water',114+i*6,174);
  for(const cell of world.cells.values())if(cell.type==='water')cell.charge=1;
  const sample=world.collect(120,155);assert.equal(sample.id,'water');assert.equal(world.mass,1);
  const materials={...catalog,sample:{...catalog['charm-shock'],storedCharge:sample.charge}};
  for(const portions of [1,3]){
    const pool=MaterialWorld.create(room,materials,empty);
    for(let i=0;i<6;i++)pool.put('water',126+i*6,174);
    for(let i=0;i<portions;i++)pool.apply(120+i*6,165,'sample',1/portions);
    assert.equal([...pool.cells.values()].reduce((v,c)=>v+c.charge,0),6);
  }
});
test('Dormant nutrients require heat and adjacent wood cannot corrode itself',()=>{
  const materials={...catalog,food:{...catalog['charm-heal'],trigger:1}};
  const world=MaterialWorld.create(room,materials,empty);
  world.put('plant',114,174,'fungus');world.apply(126,174,'food');
  world.put('wood',240,174,'resin');world.put('wood',246,174,'resin');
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
    for(let y=18;y<30;y++)for(let x=1;x<14;x++)w.put('water',x*6,y*6);
    run(w,10);
    const cells=[...w.cells.values()];
    const height=x=>30-Math.min(30,...cells.filter(c=>c.x>=x&&c.x<x+13).map(c=>c.y));
    assert.equal(w.mass,156);
    if(!gap)assert.deepEqual([height(1),height(16)],[12,0]);
    else assert.ok(height(16)>0&&Math.abs(height(1)-height(16))<=1);
  }
});
test('Ice, sand and wooden platforms lose support and settle with no lost particles',()=>{
  for(const type of ['ice','wood','sand']){
    const block={x:120,y:90,w:72,h:12};
    const a={width:300,chapter:0,platforms:[{x:0,y:222,w:300,h:90},block],pools:[]};
    const w=MaterialWorld.create(a,catalog);
    for(let i=0;i<9;i++)w.put(type,126+i*6,84,type==='ice'?'water':type==='wood'?'resin':'quartz',type==='ice'?-7:20);
    run(w,.2);assert.ok([...w.cells.values()].every(c=>c.y*6===84));
    a.platforms.pop();w.updateGeometry(block);run(w,1.5);
    assert.ok([...w.cells.values()].every(c=>c.y*6===216));
    assert.equal(w.mass,9);
  }
});
console.log(`${checks} groups passed`);
