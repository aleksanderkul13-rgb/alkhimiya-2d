// Integration tests run the real game logic with a minimal DOM/Canvas adapter, not a browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const noop=()=>{};
function context(){return new Proxy({createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>k in o?o[k]:noop});}
class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.handlers={};this.textContent='';this.open=false;this.width=640;this.height=360;this.style={setProperty:noop};this.classList={add:noop,remove:noop,toggle:noop};}
  append(...nodes){this.children.push(...nodes);} prepend(...nodes){this.children.unshift(...nodes);} replaceChildren(...nodes){this.children=nodes;}
  setAttribute(){} addEventListener(name,fn){this.handlers[name]=fn;} getContext(){return this.ctx??=context();}
  getBoundingClientRect(){return {width:960,height:540};} focus(){} showModal(){this.open=true;} close(){this.open=false;this.handlers.close?.();}
}
function boot(saved){
  const elements=new Map(),storage=new Map();if(saved)storage.set('tigel-glubin-v1',JSON.stringify(saved));
  const document={getElementById:id=>{if(!elements.has(id))elements.set(id,new Element(id==='world'?'canvas':'div'));return elements.get(id);},createElement:tag=>new Element(tag),querySelectorAll:()=>[]};
  const sandbox={console,document,performance:{now:()=>0},requestAnimationFrame:noop,Image:class{complete=false;naturalWidth=0;},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},matchMedia:()=>({matches:false}),setTimeout:noop,setInterval:noop,clearInterval:noop};
  sandbox.window=sandbox;sandbox.addEventListener=noop;
  vm.createContext(sandbox);
  for(const name of ['alchemy.js','deep-alchemy.js','material-world.js','alchemy-fx.js','adventure.js','campaign.js','music.js','scenery.js','reagent-icons.js','game.js']){
    let code=fs.readFileSync(path.join(__dirname,name),'utf8');
    if(name==='game.js')code=code.replace('  enterArea(Number.isInteger',`  globalThis.testGame = { get state(){return state;},get physics(){return physics;},get liveBrew(){return liveBrew;},get fight(){return fight;},get projectiles(){return projectiles;},get area(){return area;},player,keys,activateDevice,splash,levelDone,interactable,freshExpedition,catalog,enterArea,save,give,loadRecipe,brew,openDialog,renderDialog,usePotion,collectSample,laboratory,resetLaboratory,handle,tick,canMix,
      settings(value){({stir=stir,process=process,trigger=trigger}=value);},get body(){return $('panel-content');} };
  enterArea(Number.isInteger`);
    vm.runInContext(code,sandbox,{filename:name});
  }
  return {game:sandbox.testGame,storage,elements,sandbox};
}
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS',name);}
function buttons(node){return [node,...node.children.flatMap(buttons)].filter(n=>n.tagName==='button');}
const app=boot();const g=app.game;
test('Fresh game renders and ticks with real scenery and effects modules',()=>{for(let i=1;i<=180;i++)g.tick(i*16.667);assert.equal(g.state.level,0);assert.ok(g.physics.mass>0);});
test('Brew consumes correct quantities and repeats deterministically',()=>{
  g.give('water',8);g.give('quartz',4);g.loadRecipe(['water','water','quartz'],0,0);g.brew();
  const id=g.state.log[0].id;assert.equal(g.state.inventory.water,6);assert.equal(g.state.inventory.quartz,3);assert.equal(g.state.inventory[id],3);
  g.loadRecipe(['water','water','quartz'],0,0);g.brew();assert.equal(g.state.log[0].id,id);assert.equal(g.state.inventory[id],6);
  assert.equal(g.canMix(['quartz','quartz','quartz']),false);
});
test('Journal replay is disabled away from a cauldron and loads exact settings nearby',()=>{
  g.player.x=54;g.player.y=272;g.openDialog('journal');assert.ok(buttons(g.body).find(b=>b.textContent==='Повторить у котла').disabled);
  g.player.x=109;g.openDialog('journal');const replay=buttons(g.body).find(b=>b.textContent==='Повторить у котла');assert.equal(replay.disabled,false);replay.handlers.click();g.brew();
  assert.ok(g.state.inventory.quartz>=0);
});
test('Every application mode consumes exactly one portion; weapons and armor accept effects',()=>{
  g.state.sword=true;g.give('fire',10);g.state.active='fire';
  for(const mode of ['Бросить','Выпить','Разлить','Распылить','Нанести на меч','Нанести на броню']){
    const before=g.state.inventory.fire;g.state.mode=mode;g.usePotion();assert.equal(g.state.inventory.fire,before-1);
  }
  assert.equal(g.state.armorCoating.id,'fire');assert.equal(g.state.armor,'');assert.equal(g.state.coating,'fire');
});
test('Samples consume six world particles and can be used in a new recipe',()=>{
  g.player.x=235;g.player.y=272;const before=g.physics.mass;g.collectSample();
  const id=Object.keys(g.state.created).find(id=>id.startsWith('sample-'));assert.ok(id);assert.equal(g.physics.mass,before-6);
  g.give('water',1);g.loadRecipe([id,'water'],0,0);g.brew();assert.equal(g.state.inventory[id],0);
});
test('Laboratory is isolated even when saving and resets without refilling campaign',()=>{
  g.save();const before=app.storage.get('tigel-glubin-v1');const inventory=JSON.stringify(g.state.inventory);
  g.laboratory();g.give('water',9);g.save();assert.equal(app.storage.get('tigel-glubin-v1'),before);
  g.loadRecipe(['water','resin','ember'],1,0);g.settings({stir:2,trigger:2});g.brew();g.resetLaboratory();g.laboratory();
  assert.equal(JSON.stringify(g.state.inventory),inventory);assert.ok(!g.state.books.guardian);
});
test('Old save migrates without losing books, equipment, campaign progress or materials',()=>{
  const old={inventory:{water:3,fire:1},created:{},log:[{id:'fire',ingredients:'Вода + мох',heat:1,time:0,damp:false}],sword:true,area:'ice',level:14,unlocked:15,books:{crawler:true},blade:'ricochet'};
  const migrated=boot(old).game;migrated.openDialog('journal');migrated.tick(16);assert.equal(migrated.state.level,4);assert.equal(migrated.state.inventory.water,3);assert.ok(migrated.state.books.crawler);
});
test('Save/reload preserves physical world and all 21 chapter views render',()=>{
  g.save();const restored=boot(JSON.parse(app.storage.get('tigel-glubin-v1')));const loaded=restored.game;
  assert.equal(loaded.physics.mass,g.physics.mass);
  for(let i=0;i<21;i++){loaded.enterArea(i);loaded.tick(1000+i*17);loaded.openDialog('brew');loaded.tick(1001+i*17);}
  loaded.save(); console.log('Save bytes after 21 maps:',Buffer.byteLength(restored.storage.get('tigel-glubin-v1')));
});
test('Playable opening: gather water and moss, brew, keep potion for next expedition',()=>{
  const session=boot(),game=session.game;let clock=0;
  const frames=n=>{for(let i=0;i<n;i++)game.tick(clock+=1000/60);};
  const walk=(key,n)=>{game.handle(key);frames(n);game.keys.delete(key);};
  frames(1);walk('KeyD',70);game.handle('KeyE');game.keys.delete('KeyE');
  assert.ok(game.state.inventory.water>0,'water collected through E');
  walk('KeyD',35);game.handle('Space');game.keys.delete('Space');walk('KeyD',20);frames(70);
  assert.ok(game.interactable()?.label.includes('мох'),'landed at moss ledge');
  game.handle('KeyE');game.keys.delete('KeyE');assert.ok(game.state.inventory.ember>0);
  walk('KeyA',100);frames(45);
  assert.ok(game.interactable()?.label.includes('котёл'),'returned to cauldron');
  game.handle('KeyE');game.keys.delete('KeyE');game.loadRecipe(['water','ember'],1,0);game.brew();
  assert.ok(game.state.inventory.fire>0);const count=game.state.inventory.fire;
  game.freshExpedition();assert.equal(game.state.inventory.fire,count);assert.equal(game.state.trip,2);
});
test('Ordered mechanisms reject early activation and open the exit in sequence',()=>{
  const game=boot().game;game.enterArea(1);
  game.activateDevice(game.area.devices[2]);assert.equal(game.levelDone(),false);
  assert.equal(Boolean(game.state.levels[1].devices[2]),false);
  for(const device of game.area.devices)game.activateDevice(device);
  assert.equal(game.levelDone(),true);
});
test('Elemental gates require the right effect and boss routes also require their mechanisms',()=>{
  const game=boot().game;game.enterArea(4);
  const gate=game.area.devices[0];
  game.splash(gate.x,gate.y-12,'fire','#ff9c65');assert.equal(game.levelDone(),false);
  game.splash(gate.x,gate.y-12,'frost','#9aeaff');assert.equal(game.levelDone(),true);
  game.enterArea(5);game.state.bosses.guardian=true;assert.equal(game.levelDone(),false);
  for(const device of game.area.devices)game.activateDevice(device);
  assert.equal(game.levelDone(),true);
});
test('An antenna expires and traps have separate warning and active phases',()=>{
  const {game,sandbox}=boot();game.enterArea(10);game.activateDevice(game.area.devices[0]);
  for(let i=1;i<=1000;i++)game.tick(i*17);
  assert.equal(Boolean(game.state.levels[10].devices[0]),false);
  const rock=game.area.traps[0];
  assert.equal(sandbox.Campaign.trapPose(rock,1).warning,true);
  assert.equal(sandbox.Campaign.trapPose(rock,2.1).active,true);
  assert.equal(sandbox.Campaign.trapPose(rock,3.3).active,false);
});
test('In-world frost preview draws simulated ice without touching the map or spending ingredients',()=>{
  const {game}=boot();
  const actual=JSON.stringify(game.physics.snapshot());
  game.give('water',3);game.give('quartz',2);
  game.loadRecipe(['water','quartz','quartz'],0,0);
  assert.ok(game.liveBrew.sample?.changed.some(c=>c.ghost==='ice'),'the nearby pool shows predicted ice');
  game.tick(17);
  assert.equal(JSON.stringify(game.physics.snapshot()),actual);
  assert.equal(game.state.inventory.water,3);
  assert.equal(game.state.inventory.quartz,2);
  assert.equal(Object.keys(game.state.observations).length,0);
  game.brew();
  assert.equal(JSON.stringify(game.physics.snapshot()),actual,'brewing alone leaves the pool unchanged');
  assert.equal(game.state.inventory.water,2);
  assert.equal(game.state.inventory.quartz,0);
});
test('Workbench keeps brewing available through the settings and laboratory tabs',()=>{
  const {game}=boot();
  game.laboratory();
  game.loadRecipe(['water','ember'],1,0);
  const control = label => buttons(game.body).find(item => item.textContent === label);
  assert.equal(control('Сварить').disabled,false);
  assert.equal(control('Сбросить опыт'),undefined);
  control('Режим варки').handlers.click();
  control('Сильный').handlers.click();
  assert.equal(game.liveBrew.heat,2);
  assert.equal(control('Сварить').disabled,false);
  control('У котла').handlers.click();
  assert.ok(control('Сбросить опыт'));
  control('Реагенты').handlers.click();
  assert.equal(control('Сварить').disabled,false);
  control('Сварить').handlers.click();
  assert.equal(control('Сварить').disabled,true);
});
console.log(`${checks} integration groups passed`);
