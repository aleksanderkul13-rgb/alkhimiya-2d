const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
for (const file of ['alchemy.js','deep-alchemy.js','material-world.js','adventure.js','campaign.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname,file),'utf8'),{filename:file});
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
console.log(`${checks} groups passed`);
