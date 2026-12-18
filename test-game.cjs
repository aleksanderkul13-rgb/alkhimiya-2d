// Integration tests run the real game logic with a minimal DOM/Canvas adapter, not a browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const noop=()=>{};
function context(){return new Proxy({createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>k in o?o[k]:noop});}
class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.handlers={};this.dataset={};this.textContent='';this.open=false;this.width=640;this.height=360;this.style={setProperty:noop};this.classList={add:noop,remove:noop,toggle:noop};}
  append(...nodes){this.children.push(...nodes);} prepend(...nodes){this.children.unshift(...nodes);} replaceChildren(...nodes){this.children=nodes;}
  setAttribute(){} addEventListener(name,fn){this.handlers[name]=fn;} getContext(){return this.ctx??=context();}
  getBoundingClientRect(){return {width:960,height:540};} focus(){} showModal(){this.open=true;} close(){this.open=false;this.handlers.close?.();}
}
function boot(saved,preferences,initial={}){
  const elements=new Map(),storage=new Map(Object.entries(initial));if(saved)storage.set('tigel-glubin-v1',JSON.stringify(saved));
  if(preferences)storage.set('tigel-glubin-settings',JSON.stringify(preferences));
  const document={getElementById:id=>{if(!elements.has(id))elements.set(id,new Element(id==='world'?'canvas':'div'));return elements.get(id);},createElement:tag=>new Element(tag),querySelectorAll:()=>[]};
  const sandbox={console,document,Matter:require('./vendor/matter.min.js'),performance:{now:()=>0},requestAnimationFrame:noop,Image:class{complete=false;naturalWidth=0;},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},matchMedia:()=>({matches:false}),setTimeout:noop,clearTimeout:noop,setInterval:noop,clearInterval:noop};
  sandbox.window=sandbox;sandbox.addEventListener=noop;
  vm.createContext(sandbox);
  for(const name of ['alchemy.js','deep-alchemy.js','vendor/d3-array-3.2.4.min.js','vendor/d3-contour-4.0.2.min.js','vendor/poly-decomp-0.3.0.min.js','hydraulics.js','material-world.js','fracture.js','alchemy-fx.js','adventure.js','level-layouts.js','expedition.js','route-quests.js','campaign.js','music.js','world-objects.js','game-audio.js','pixi-effects.js','scenery.js','cave-view.js','reagent-icons.js','campaign-save.js','game.js']){
    let code=fs.readFileSync(path.join(__dirname,name),'utf8');
    if(name==='game.js')code=code.replace('  enterArea(Number.isInteger',`  globalThis.testGame = { get state(){return state;},get physics(){return physics;},get liveBrew(){return liveBrew;},get fight(){return fight;},get mission(){return mission;},get projectiles(){return projectiles;},get area(){return area;},player,keys,hurt,drink,toggleImmortality,get objects(){return objects;},splash,lightSources,levelDone,interactable,freshExpedition,catalog,enterArea,save,give,loadRecipe,brew,openDialog,renderDialog,usePotion,collectSample,laboratory,resetLaboratory,handle,tick,canMix,
      settings(value){({stir=stir,process=process,trigger=trigger}=value);},get body(){return $('panel-content');} };
  enterArea(Number.isInteger`);
    vm.runInContext(code,sandbox,{filename:name});
  }
  return {game:sandbox.testGame,storage,elements,sandbox};
}
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS',name);}
function nodesOf(node){return [node,...node.children.flatMap(nodesOf)];}
function buttons(node){return [node,...node.children.flatMap(buttons)].filter(n=>n.tagName==='button');}
function standAt(game,point){Object.assign(game.player,{x:point.x,y:point.y,vx:0,vy:0,grounded:true});}
function talk(game,label){
  standAt(game,game.mission.npcAt());
  game.handle('KeyE');game.keys.delete('KeyE');
  const choice=buttons(game.body).find(button=>button.textContent===label);
  assert.ok(choice,label);choice.handlers.click();
}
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
test('Samples consume one dose of world particles and can be used in a new recipe',()=>{
  g.player.x=235;g.player.y=272;const before=g.physics.mass;g.collectSample();
  const id=Object.keys(g.state.created).find(id=>id.startsWith('sample-'));assert.ok(id);assert.equal(g.physics.mass,before-24);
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
test('Pause freezes the clock and laboratory immortality covers combat, acid and overheating',()=>{
  const {game}=boot();
  game.enterArea(18);
  const deep=game.area.sites.find(site=>site.kind==='records');
  standAt(game,deep);
  game.handle('KeyP');
  for(let i=1;i<=1100;i++)game.tick(i*17);
  assert.match(game.mission.view(),/16 с/);
  game.handle('KeyP');
  game.laboratory();game.toggleImmortality();
  const hp=game.player.hp;
  game.hurt('fire');game.drink('acid');
  game.loadRecipe(['ember','coal'],3,0);game.brew();
  assert.equal(game.player.hp,hp);
  game.laboratory();game.player.hurt=0;
  game.hurt('impact');assert.equal(game.player.hp,hp-1);
});
test('Rock stays dormant remotely, warns on approach and falls once; saw swings smoothly',()=>{
  const {game}=boot();
  game.enterArea(1);
  const trap=game.area.traps[0];
  const player={x:trap.x-130,y:trap.y};
  const step=n=>{for(let i=0;i<n;i++)game.objects.update(1/60,player,false,()=>{});};
  step(120);assert.equal(game.objects.poses(false)[0].phase,'ready');
  player.x=trap.x;step(5);assert.equal(game.objects.poses(false)[0].warning,true);
  step(37);const falling=game.objects.poses(false)[0];assert.equal(falling.active,true);
  step(90);assert.equal(game.objects.poses(false)[0].phase,'spent');
  player.x-=140;step(10);player.x+=140;step(130);assert.equal(game.objects.poses(false)[0].phase,'spent');
  game.enterArea(14);const first=game.objects.poses(false).find(p=>p.type==='saw');
  step(8);const moved=game.objects.poses(false).find(p=>p.type==='saw');
  assert.ok(first&&moved&&Math.abs(moved.x-first.x)>0&&Math.abs(moved.x-first.x)<20);
});
test('Authored mechanism uses a Matter body, can be hooked, and preserves its position',()=>{
  const {game}=boot();game.enterArea(13);
  const crate=game.objects.props().find(body=>body.kind==='minecart');
  assert.ok(crate);
  game.player.x=crate.x-55;game.player.y=crate.y+12;
  assert.equal(game.objects.hook(game.player),'hooked');
  for(let i=0;i<24;i++)game.objects.update(1/60,game.player,false,()=>{});
  assert.ok(Math.abs(game.objects.props()[0].x-crate.x)>1);
  assert.equal(game.objects.hook(game.player),'released');
  const moved=game.objects.snapshot();
  game.enterArea(12);game.enterArea(13);
  assert.deepEqual(game.objects.snapshot(),moved);
});

test('Enemy bodies stop movement and take one heart on contact before the hurt cooldown',()=>{
  const {game,sandbox}=boot();game.enterArea(1);
  const enemy=game.fight.actors[0];enemy.stun=5;
  const side=enemy.size*.66+7;
  standAt(game,{x:enemy.x-side-3,y:enemy.y});
  game.handle('KeyD');
  for(let i=1;i<=35;i++)game.tick(i*16.667);
  assert.equal(game.player.hp,4);
  assert.ok(game.player.x<=enemy.x-side);
  enemy.hp=0;
  for(let i=36;i<=54;i++)game.tick(i*16.667);
  assert.ok(game.player.x>enemy.x,'dead enemies stop blocking the ledge');
  const floor={width:500}, actor={size:12,x:220,y:260,hp:3};
  const player={x:220,y:245,vx:0,vy:170,grounded:false};
  let contacts=0;
  sandbox.Adventure.collidePlayer(floor,[actor],player,{x:220,y:239},()=>contacts++);
  assert.equal(contacts,1);assert.ok(player.y<245&&player.vy<0,'landing on a monster bounces off its body');
});
test('All 21 routes have distinct objectives, with accessible mission objects',()=>{
  const {sandbox}=boot();
  const routes=Array.from({length:21},(_,index)=>sandbox.Campaign.prepare(index));
  assert.equal(new Set(routes.map(route=>route.goal.kind)).size,21);
  let checked=0;
  const elevated=new Set(['ice-shelf','orbit','crust','updraft']);
  for(const route of routes) {
    const sites=route.sites.filter(q=>q.kind!=='extension');
    assert.equal(sandbox.Campaign.prepare(route.index).sites.length,route.sites.length,'arena re-entry '+route.title);
    for(const point of [...sites,...route.benches,route.side,{x:route.exit,y:route.exitY},...[route.missionNpc].filter(Boolean)]){
      const label=route.title+' / '+(point.kind||point.name||point.x);
      assert.ok(point.x>0&&point.x<route.width&&point.y>=0&&point.y<=360,label);
      if(elevated.has(point.kind)) {
        assert.ok(!sandbox.Adventure.inside(route.rock,point.x,point.y-20,point.y-2,5),label);
      } else {
        assert.ok(route.platforms.some(floor=>point.x>=floor.x&&point.x<=floor.x+floor.w&&Math.abs(floor.y-point.y)<15),label);
      }
    }
    checked+=sites.length;
  }
  assert.ok(checked>=68);
});

test('Marek waits for the player, retreats to an earned checkpoint, and can still be escorted out',()=>{
  const {game,sandbox}=boot();game.enterArea(12);talk(game,'Идём к укрытию');
  const first=game.mission.npcAt();
  standAt(game,{x:first.x+175,y:first.y});game.mission.update(1,[]);
  assert.equal(game.mission.npcAt().x,first.x);
  function advance(frames){
    for(let i=0;i<frames&&!game.levelDone();i++){
      const x=game.mission.npcAt().x+44;
      standAt(game,{x,y:sandbox.Adventure.groundAt(game.area,x)});game.mission.update(1/60,[]);
    }
  }
  advance(140);
  assert.equal(game.state.levels[12].mission.escort.checkpoint,0);
  const danger={...game.mission.npcAt(),hp:3};
  for(let i=0;i<350;i++)game.mission.update(1/60,[danger]);
  assert.equal(game.mission.npcAt().hp,0);
  assert.equal(game.mission.npcAt().x,game.area.escortPoints[0]);
  talk(game,'Идём к укрытию');advance(360);
  assert.equal(game.levelDone(),true);
});







test('All 21 IntGrid extensions can be crossed by walking and jumping with standard movement',()=>{
  const {game,sandbox}=boot();
  const shapes=new Set();
  let clock=0;
  for(let i=0;i<21;i++) {
    game.enterArea(i);
    const area=game.area;
    const x=area.entranceToExtension-12;
    assert.ok(area.width-area.entranceToExtension>=680&&area.rock.length&&area.landmarks.length);
    shapes.add(JSON.stringify(area.platforms.filter(part=>part.grade&&part.x>=area.entranceToExtension).map(part=>[part.y,part.w])));
    for(const enemy of game.fight.actors)enemy.hp=0;
    standAt(game,{x,y:sandbox.Adventure.groundAt(area,x)});
    game.player.guard=20;
    game.keys.clear();game.handle('KeyD');
    let stuck=0;
    for(let frame=0;frame<650&&game.player.x<area.exit-13;frame++) {
      const before=game.player.x;
      game.tick(clock+=1000/60);
      if(game.player.x-before<.5)stuck++;else stuck=0;
      if(stuck>=3&&game.player.grounded){game.handle('Space');game.keys.delete('Space');}
    }
    game.keys.delete('KeyD');
    assert.ok(game.player.x>=area.exit-13,`${area.title}: x=${Math.round(game.player.x)} / ${area.exit}`);
  }
  assert.equal(shapes.size,21);
});
test('A tunnel roof blocks a jump and a lava bed burns only within its mapped channel',()=>{
  const {game,sandbox}=boot();game.enterArea(12);
  const area=game.area;
  const roof=area.rock.find(block=>{
    const x=block.x+block.w/2;
    const gap=sandbox.Adventure.groundAt(area,x)-block.y-block.h;
    return block.w>=16&&gap>=43&&gap<=80;
  });
  assert.ok(roof);
  const x=roof.x+roof.w/2, bottom=roof.y+roof.h;
  standAt(game,{x,y:sandbox.Adventure.groundAt(area,x)});
  game.handle('Space');
  for(let i=1;i<=38;i++) {
    game.tick(i*16.667);
    assert.ok(game.player.y>=bottom+21.9,'the hero stays below solid rock');
  }
  game.enterArea(15);
  const lava=game.area.lava[0], bank=game.area.entranceToExtension;
  standAt(game,{x:bank,y:sandbox.Adventure.groundAt(game.area,bank)});game.tick(660);
  assert.equal(game.player.hp,5);
  standAt(game,{x:lava.x+lava.w/2,y:lava.y+lava.h});game.tick(677);
  assert.equal(game.player.hp,4);
});
test('The basalt ledges across the first lava channel can be jumped without taking damage',()=>{
  const {game}=boot();game.enterArea(15);
  const start=game.area.entranceToExtension;
  standAt(game,{x:start+198,y:247});
  let clock=0;
  for(const [left,y,width] of [[252,244,79],[352,238,79],[453,219,73]]) {
    game.handle('KeyD');game.handle('Space');game.keys.delete('Space');
    for(let i=0;i<41;i++)game.tick(clock+=1000/60);
    game.keys.delete('KeyD');
    for(let i=0;i<33;i++)game.tick(clock+=1000/60);
    assert.ok(game.player.x>=start+left&&game.player.x<=start+left+width);
    assert.equal(game.player.y,y);
    assert.equal(game.player.hp,5);
  }
});
test('Camera zoom is manual, bounded, and resets without moving the player',()=>{
  const {game,elements,sandbox}=boot();
  for(let i=0;i<50;i++)game.handle('Equal');
  for(let i=1;i<=150;i++)game.tick(i*16.667);
  assert.equal(elements.get('zoom-reset').textContent,'158%');
  game.handle('Digit0');
  for(let i=151;i<=285;i++)game.tick(i*16.667);
  assert.equal(elements.get('zoom-reset').textContent,'100%');
  assert.equal(game.player.x,54);
  assert.equal(sandbox.CaveView.fade(0),0);
  assert.equal(sandbox.CaveView.fade(2.1),1);
});
test('Darkness respects rock and light can uncover all fragments by drinking or spilling a potion',()=>{
  const {game,sandbox}=boot();game.enterArea(9);
  assert.equal(sandbox.CaveView.depthAt(game.area,54),0);
  assert.equal(sandbox.CaveView.depthAt(game.area,1660),1);
  const rock=game.area.rock.find(part=>part.w>=16&&part.h>=16);
  const optics=sandbox.CaveView.create(game.area,{width:640,height:360});
  const source={x:rock.x+5,y:rock.y-10,radius:180};
  assert.equal(optics.visible(source.x,source.y,source),true);
  assert.equal(optics.visible(source.x,rock.y+rock.h+2,source),false);
  const fragments=game.area.sites.filter(site=>site.kind==='fragment');
  standAt(game,fragments[0]);assert.notEqual(game.interactable()?.label,'Поднять осколок');
  game.give('charm-light',1);game.state.active='charm-light';game.state.mode='Выпить';game.usePotion();
  assert.equal(game.state.inventory['charm-light'],0);
  standAt(game,fragments[0]);game.interactable().action();
  game.player.light=0;
  for(const fragment of fragments.slice(1)){
    game.splash(fragment.x,fragment.y-4,'light','#daadff');
    standAt(game,fragment);assert.equal(game.interactable()?.label,'Поднять осколок');
    game.interactable().action();
  }
  assert.equal(game.levelDone(),true);
});
test('Nika can be freed through the upper fissure or by melting the ice below',()=>{
  for(const way of ['fire','crack','delayed']){
    const {game}=boot();game.enterArea(3);
    if(way==='fire'){
      const {x,y}=game.mission.npcAt();game.splash(x,y-8,'fire','#f94');
    }else if(way==='delayed'){
      const {x,y}=game.mission.npcAt();
      game.catalog.latent={...game.catalog.fire,trigger:2};
      game.splash(x,y-20,'fire','#f94','latent');
      assert.ok(game.mission.npcAt().caged);
      game.physics.apply(x,y-27,'water');game.physics.update(.2);
    }else{
      standAt(game,game.area.sites.find(s=>s.kind==='crack'));
      assert.equal(game.interactable().label,'Расшатать тонкий лёд');game.interactable().action();
    }
    assert.equal(game.mission.npcAt().caged,false);
    assert.equal(game.levelDone(),false);
    talk(game,'Помочь выбраться');assert.equal(game.levelDone(),true);
  }
});
test('The forge requires the anvil and the smith, whose blows break the arena cover',()=>{
  const {game}=boot();game.enterArea(2);
  const anvil=game.area.sites.find(site=>site.kind==='anvil');
  standAt(game,anvil);game.interactable().action();
  assert.equal(game.state.sword,false);
  game.give('alloy',1);game.interactable().action();
  assert.equal(game.state.inventory.alloy,0);
  assert.equal(game.state.sword,true);
  assert.equal(game.levelDone(),false);
  const boss=game.fight.actors.find(a=>a.boss);
  boss.x=game.area.sites.find(s=>s.kind==='cover').x;
  const covers=game.mission.bridges.length;
  game.mission.attack(boss);
  assert.ok(game.mission.bridges.length<covers);
  game.state.bosses[game.area.boss]=true;assert.equal(game.levelDone(),true);
});
test('The spring reaches both the physics grid and the roots, and dropped eggs can be recovered',()=>{
  const {game}=boot();game.enterArea(6);
  const src=game.area.sites.find(s=>s.kind==='sluice');
  standAt(game,src);game.interactable().action();
  let clock=0;
  for(let i=0;i<280;i++)game.tick(clock+=1000/60);
  assert.equal(game.mission.bridges.filter(b=>b.art==='vine').length,2);
  const root=game.area.sites.find(s=>s.kind==='root');
  standAt(game,{x:root.x+95,y:root.y});game.mission.update(.02,[]);
  assert.equal(game.levelDone(),true);
  game.enterArea(7);const egg=game.area.sites.find(s=>s.kind==='egg'),nest=game.area.sites.find(s=>s.kind==='nest');
  standAt(game,egg);game.interactable().action();assert.equal(game.mission.carrying,true);
  game.hurt('impact');assert.equal(game.mission.carrying,false);
  standAt(game,nest);assert.notEqual(game.interactable()?.label,'Положить яйцо в гнездо');
  standAt(game,egg);game.interactable().action();standAt(game,nest);game.interactable().action();
  assert.equal(game.levelDone(),true);
});
test('Filling the cart and switching rails moves the real Matter body through the freight wall',()=>{
  const {game,sandbox}=boot();game.enterArea(13);
  standAt(game,game.area.sites.find(s=>s.kind==='rail-switch'));game.interactable().action();
  game.give('coal',2);
  const body=game.objects.position('ore-cart');
  standAt(game,{x:body.x-18,y:body.y+10});game.interactable().action();
  assert.equal(game.state.inventory.coal,0);
  game.player.guard=20;
  for(let i=1;i<=680&&!game.levelDone();i++){
    const x=game.objects.position('ore-cart').x-25;
    standAt(game,{x,y:sandbox.Adventure.groundAt(game.area,x)});game.tick(i*16.667);
  }
  assert.equal(game.levelDone(),true,`cart stopped at ${game.objects.position('ore-cart').x}`);
  assert.equal(game.mission.bridges.some(b=>b.art==='rail-wall'),false);
});
test('Raft crossing requires its rider and is consistent at 30, 60, 120 and 144 Hz',()=>{
  const times=[];
  for(const hz of [30,60,120,144,0]){
    const {game}=boot();game.enterArea(19);
    const first=game.objects.props().find(body=>body.kind==='float');
    game.player.guard=20;
    for(let i=1;i<=180;i++)game.tick(i*1000/60);
    const moored=game.objects.props().find(body=>body.kind==='float');
    assert.equal(moored.x,first.x);
    standAt(game,{x:moored.x,y:moored.y-11});
    game.handle('KeyT');game.keys.delete('KeyT');
    assert.equal(game.objects.isHooked(moored.id),true);
    if(!hz){
      game.tick(3017);
      game.handle('KeyT');game.keys.delete('KeyT');
      standAt(game,{x:1050,y:270});
      for(let i=2;i<=120;i++)game.tick(3000+i*1000/60);
      assert.ok(game.objects.position(moored.id).x>=814);
      assert.equal(Boolean(game.levelDone()),false);
      continue;
    }
    let frames=0;
    while(frames<3*hz&&!game.levelDone())game.tick(3000+(++frames)*1000/hz);
    assert.equal(game.levelDone(),true,hz+' Hz');
    times.push(frames/hz);
  }
  assert.ok(Math.max(...times)-Math.min(...times)<.05,times.join(', '));
});
test('A fatal dive costs the recovered records, but the site can be searched again',()=>{
  const {game}=boot();game.enterArea(18);
  const records=game.area.sites.filter(site=>site.kind==='records');
  standAt(game,records[0]);game.interactable().action();
  assert.equal(game.state.levels[18].mission.records,1);
  game.player.hp=0;game.tick(17);
  assert.equal(game.state.levels[18].mission.records,0);
  for(const record of records){standAt(game,record);game.interactable().action();}
  assert.equal(game.levelDone(),true);
});
test('Volume changes made in the creative pause survive a reload',()=>{
  const {game,storage}=boot();game.laboratory();game.openDialog('pause');
  const nodes=element=>[element,...element.children.flatMap(nodes)];
  const sliders=nodes(game.body).filter(e=>e.type==='range');
  sliders[0].value=25;sliders[0].handlers.input();
  sliders[1].value=0;sliders[1].handlers.input();
  sliders[2].value=75;sliders[2].handlers.input();
  const settings=JSON.parse(storage.get('tigel-glubin-settings'));
  assert.equal(settings.music,.25);assert.equal(settings.sfx,0);assert.equal(settings.ambient,.75);
  const reloaded=boot(undefined,settings).game;reloaded.openDialog('pause');
  assert.deepEqual(nodes(reloaded.body).filter(e=>e.type==='range').map(e=>e.value),[25,0,75]);
});
test('Creative level selection loads locked maps and restores the campaign position on exit',()=>{
  const {game}=boot();game.player.x=230;game.give('water',4);game.laboratory();
  game.player.x=380;game.openDialog('levels');
  const maps=buttons(game.body).filter(b=>b.children.some(c=>c.tagName==='strong'));
  assert.equal(maps.length,21);assert.equal(maps.filter(b=>!b.disabled).length,20);
  maps.at(-1).handlers.click();
  assert.equal(game.area.index,20);assert.ok(game.fight.actors.some(actor=>actor.boss));
  game.resetLaboratory();assert.equal(game.area.index,20);
  game.laboratory();
  assert.equal(game.area.index,0);assert.equal(game.player.x,230);assert.equal(game.state.inventory.water,4);
});
test('Fire, lightning and a glowing coating are useful light sources in a pitch dark cave',()=>{
  const {game}=boot();game.enterArea(9);standAt(game,{x:1530,y:285});
  const light=()=>game.lightSources(1450,1600).find(l=>Math.abs(l.x-1530)<25);
  assert.equal(light(),undefined);
  game.splash(1530,275,'fire','#f94');assert.ok(light().radius>90);
  game.enterArea(9);standAt(game,{x:1530,y:285});
  game.splash(1532,270,'shock','#ffdf81');assert.ok(light().radius>65);
  game.enterArea(9);standAt(game,{x:1530,y:285});game.state.sword=true;
  game.give('fire',1);game.state.active='fire';game.state.mode='Нанести на меч';game.usePotion();
  assert.ok(light().radius>60);
});
test('Pursuing enemies leave their old patrol limits, and advancing contact shoves the hero',()=>{
  const {sandbox}=boot();
  const {Adventure}=sandbox;
  const area={width:700,difficulty:1,encounters:[{id:'crawler',key:'test',x:100,min:70,max:119}],
    platforms:[{x:0,y:272,w:700,h:90}]};
  const hero={x:271,y:272,vx:0,vy:0,direction:1};
  const fight=Adventure.create(area,{}, {hurt(){},signal(){},defeat(){}});
  const crawler=fight.actors[0];
  for(let i=0;i<180;i++)fight.tick(hero,1/60,i/60);
  assert.ok(crawler.x>200);
  crawler.x=hero.x-12;crawler.motion=.8;
  const x=hero.x;let contacts=0;
  Adventure.collidePlayer(area,[crawler],hero,{x,y:272},()=>contacts++);
  assert.equal(contacts,1);assert.ok(hero.x>x&&hero.shove>20);
});
test('A rushing creature pushes a real minecart and a fire enemy ignites the ground',()=>{
  const {game}=boot();game.enterArea(13);
  const cart=game.objects.position('ore-cart'),before=cart.x;
  for(let i=0;i<20;i++) {
    assert.ok(game.objects.bump({x:cart.x-24,y:cart.y+10,size:20,rushing:true},cart.x-22,1));
    game.objects.update(1/60,game.player,false,()=>{},game.physics);
  }
  assert.ok(cart.x>before+3);
  game.enterArea(15);
  const enemy=game.fight.actors.find(a=>a.id==='salamander');
  enemy.x=151;enemy.y=271;enemy.next=0;
  standAt(game,{x:210,y:266});game.player.guard=20;
  for(let i=1;i<=110;i++)game.tick(i*16.667);
  assert.ok(game.lightSources(115,330).some(l=>l.power===.64),'a real fire missile lights the impact');
});
const saveKey='tigel-glubin-v1';
test('Recovery: damaged sections, syntax, storage quota and a stale tab preserve progress',()=>{
  const bad={campaignVersion:2,inventory:null,levels:null,active:'gone',books:{crawler:true},log:[null],materials:{0:{cells:[null]}}};
  const fixed=boot(bad,null,{[saveKey+'-backup']:JSON.stringify({campaignVersion:2,inventory:{salt:3}})});
  assert.equal(fixed.game.state.inventory.salt,3);
  assert.equal(fixed.storage.get(saveKey+'-damaged'),JSON.stringify(bad));
  assert.ok(fixed.game.state.books.crawler);
  fixed.game.openDialog('journal');
  const app=boot(null,null,{[saveKey]:'broken',[saveKey+'-backup']:JSON.stringify({inventory:{iron:5}})});
  assert.equal(app.game.state.inventory.iron,5);assert.equal(app.storage.get(saveKey+'-damaged'),'broken');
  const original=app.storage.get(saveKey);
  const old=boot(JSON.parse(original));
  app.game.give('iron',1);app.game.save();
  assert.equal(app.storage.get(saveKey+'-backup'),original);
  old.sandbox.localStorage=app.sandbox.localStorage;
  old.game.give('coal',1);old.game.save();
  assert.equal(JSON.parse(app.storage.get(saveKey)).inventory.iron,6);
  assert.equal(JSON.parse(app.storage.get(saveKey+'-conflict')).inventory.coal,1);
  assert.equal(old.elements.get('save-status').hidden,false);
  app.sandbox.localStorage.setItem=()=>{throw Error('quota');};
  app.game.give('iron',1);app.game.save();
  assert.equal(JSON.parse(app.storage.get(saveKey)).inventory.iron,6);
  assert.equal(app.elements.get('save-status').hidden,false);
  app.game.openDialog('pause');
  assert.ok(buttons(app.game.body).some(b=>b.textContent==='Скачать кампанию'));
});
test('Recovery: a flask is returned exactly once on reload and spent on impact',()=>{
  const {game,storage}=boot();game.give('fire',1);game.handle('KeyQ');
  assert.equal(game.projectiles.length,1);
  const copy=boot(JSON.parse(storage.get(saveKey)));
  assert.equal(copy.game.state.inventory.fire,1);
  assert.equal(boot(JSON.parse(copy.storage.get(saveKey))).game.state.inventory.fire,1);
  for(let i=1;i<=90;i++)game.tick(i*1000/60);
  assert.equal(game.projectiles.length,0);
  assert.equal(boot(JSON.parse(storage.get(saveKey))).game.state.inventory.fire,0);
});
test('Recovery: laboratory preserves live entities, damage, missiles and carried eggs',()=>{
  const {game}=boot();game.enterArea(7);
  const npc=game.fight.actors[0];npc.hp=1.5;game.player.hp=4;
  standAt(game,game.area.sites.find(s=>s.kind==='egg'));game.interactable().action();
  game.give('fire',2);game.usePotion();const shot=game.projectiles[0],world=game.physics;
  game.laboratory();game.enterArea(13);game.resetLaboratory();game.laboratory();
  assert.equal(game.fight.actors[0],npc);assert.equal(npc.hp,1.5);assert.equal(game.player.hp,4);
  assert.equal(game.projectiles[0],shot);assert.equal(game.physics,world);assert.ok(game.mission.carrying);
});
test('Recovery: book discovery leaves journal replay intact and brewing allows explicit equipping',()=>{
  const {game,storage}=boot();standAt(game,game.area.benches[0]);
  game.give('water',8);game.give('iron',4);game.give('ember',2);
  game.loadRecipe(['water','iron'],1,1);game.brew();
  const id=game.state.log[0].id;
  assert.notEqual(id,'charm-guard');game.state.books.crawler=true;
  game.openDialog('journal');buttons(game.body).find(b=>b.textContent==='Повторить у котла').handlers.click();
  game.brew();assert.equal(game.state.log[0].id,id);
  game.loadRecipe(['water','iron'],1,1);game.brew();assert.equal(game.state.log[0].id,'charm-guard');
  game.loadRecipe(['water','ember'],1,0);game.brew();
  assert.equal(game.state.active,'water');
  buttons(game.body).find(b=>b.textContent.startsWith('Взять в руку')).handlers.click();
  game.handle('KeyQ');assert.equal(game.projectiles[0].id,'fire');
  const reloaded=boot(JSON.parse(storage.get(saveKey))).game;
  for(const name of ['fire','charm-guard',id])for(const field of ['potency','radius','duration']){
    assert.ok(game.catalog[name][field]>0);
    assert.equal(game.catalog[name][field],reloaded.catalog[name][field]);
  }
});
test('Recovery: both creative selectors spawn the same enemies and reset only one map',()=>{
  const {game}=boot();game.laboratory();
  game.state.levels[0].quest='done';game.physics.put('wood',90,150,'resin');
  const count=game.physics.mass;
  game.openDialog('brew');buttons(game.body).find(b=>b.textContent==='У котла').handlers.click();
  const picker=nodesOf(game.body).find(b=>b.tagName==='select'&&b.children.length===21);
  picker.value=5;picker.handlers.change();
  const group=game.fight.actors.map(m=>m.id).join();
  assert.ok(game.fight.actors.some(m=>!m.boss));
  game.resetLaboratory();game.enterArea(0);assert.equal(game.physics.mass,count);
  assert.equal(game.state.levels[0].quest,'done');
  game.openDialog('levels');
  buttons(game.body).filter(b=>b.children.some(c=>c.tagName==='strong'))[5].handlers.click();
  assert.equal(game.fight.actors.map(m=>m.id).join(),group);
});
test('Recovery: NPC request pays once and survives reload, rescue missions keep their own kind',()=>{
  const {game,storage}=boot({campaignVersion:2,levels:{3:{mission:{kind:'devices'}},12:{mission:{kind:'seal'}}}});
  for(const [index,kind] of [[3,'rescue'],[12,'escort']]){game.enterArea(index);assert.equal(game.state.levels[index].mission.kind,kind);}
  game.enterArea(6);
  function choose(label){
    standAt(game,game.area.side);game.handle('KeyE');game.keys.delete('KeyE');
    const btn=buttons(game.body).find(b=>b.textContent===label);assert.ok(btn,label);btn.handlers.click();
  }
  choose('Принять просьбу');game.give(game.area.deposits[0].id,1);choose('Передать находку');
  assert.equal(Object.values(game.state.inventory).reduce((a,b)=>a+b,0),2);
  assert.equal(boot(JSON.parse(storage.get(saveKey))).game.state.levels[6].quest,'done');
  choose('Закончить разговор');assert.equal(Object.values(game.state.inventory).reduce((a,b)=>a+b,0),2);
});
test('Recovery: blocked irrigation, persistent nest vines, dry lake and sunlight after restart',()=>{
  const {game}=boot();game.enterArea(6);
  const dam={x:355,y:0,w:30,h:330};
  game.area.platforms.push(dam);game.physics.updateGeometry(dam);
  standAt(game,game.area.sites.find(s=>s.kind==='sluice'));game.interactable().action();
  for(let i=1;i<=290;i++)game.tick(i*1000/60);
  assert.equal(game.mission.bridges.length,0);
  game.enterArea(7);const vine=game.area.sites.find(s=>s.kind==='vine');
  game.mission.splash(vine.x,vine.y,['heal']);game.enterArea(8);game.enterArea(7);
  assert.equal(game.mission.bridges.length,2);
  game.enterArea(4);const bank=game.area.sites.find(s=>s.kind==='icebank');
  game.mission.splash(bank.x,bank.y,['frost']);
  game.give('fire',2);game.state.active='fire';game.state.mode='Выпить';game.usePotion();
  assert.ok(game.lightSources(0,200).length);
  game.freshExpedition();
  assert.equal(game.lightSources(0,200).length,0);
  assert.equal(game.player.guard,0);assert.equal(game.player.light,0);
  standAt(game,{x:bank.x+100,y:bank.y});game.mission.update(1/60,[]);
  assert.equal(Boolean(game.levelDone()),false);
});
test('Recovery: broken cargo stays broken while quest transport resists acid',()=>{
  const {game}=boot();
  for(const i of [1,13,19]){
    game.enterArea(i);const item=game.objects.props()[0];
    for(let n=0;n<3;n++)game.objects.apply(item.x,item.y,{effect:'acid'});
    game.enterArea(0);game.enterArea(i);
    assert.equal(Boolean(game.objects.position(item.id)),i!==1);
  }
});
test('Recovery: delayed frost reaches the mission only after heating, spray leaves no impossible cells',()=>{
  const {game}=boot();game.enterArea(4);
  const bank=game.area.sites.find(s=>s.kind==='icebank');
  game.catalog.latent={...game.catalog['charm-frost'],trigger:1};
  game.splash(bank.x,bank.y-30,'frost','#ffffff','latent');
  assert.ok(!game.state.levels[4].mission.frozen);
  for(const c of game.physics.cells.values())if(c.id==='latent')c.temperature=90;
  game.physics.update(1/30);
  assert.equal(game.state.levels[4].mission.frozen,true);
  game.enterArea(0);game.player.x=13;game.player.direction=-1;game.give('fire',5);
  game.state.active='fire';game.state.mode='Распылить';
  for(let n=0;n<5;n++){game.usePotion();game.physics.update(1);}
  game.physics.update(2);assert.equal(game.physics.snapshot().pending.length,0);
});
test('Stream: reach the sluice, open it and cross with living enemies using only movement and actions',()=>{
  const {game}=boot();game.enterArea(6);
  let frame=0;const frames=n=>{for(let i=0;i<n;i++)game.tick(++frame*1000/60);};
  const tap=key=>{game.handle(key);game.keys.delete(key);};
  game.handle('KeyD');frames(88);game.keys.delete('KeyD');
  assert.equal(game.interactable().label,'Сдвинуть камень в русле');tap('KeyE');
  frames(278);assert.equal(game.mission.bridges.length,2);
  game.handle('KeyD');game.handle('KeyX');
  for(let i=0;i<200&&!game.levelDone();i++){if(i%49===40)tap('Space');frames(1);}
  assert.equal(game.levelDone(),true);
});
test('Air depends on water at head height, even after collecting the last records',()=>{
  const {game,elements}=boot();game.enterArea(18);
  const dry={x:1506,y:320};
  standAt(game,dry);game.mission.update(17,[]);
  assert.equal(game.player.hp,5);assert.equal(game.mission.airText(),'Воздух 16 с');
  for(const record of game.area.sites.filter(q=>q.kind==='records')){
    standAt(game,record);game.interactable().action();
  }
  assert.ok(game.levelDone());
  standAt(game,dry);assert.ok(game.physics.put('water',dry.x,dry.y-16));
  game.mission.update(4,[]);assert.equal(game.mission.airText(),'Воздух 12 с');
  game.tick(17);assert.match(elements.get('objective').textContent,/Воздух/);
  const pocket=game.area.sites.find(q=>q.kind==='air-pocket');
  standAt(game,pocket);game.mission.update(1,[]);assert.equal(game.mission.airText(),'Воздух 16 с');
});
test('Timing: movement, jump and buffs use the same fixed clock at 20, 60 and 120 fps',()=>{
  const results=[];
  for(const hz of [20,60,120]){
    const {game}=boot();game.player.guard=7;game.handle('KeyD');game.handle('Space');
    for(let i=1;i<=hz;i++)game.tick(i*1000/hz);
    results.push([game.player.x,game.player.y,game.player.guard]);
  }
  assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2]);
  assert.ok(Math.abs(results[0][0]-201)<.1);
});
test('Combat: smith charges right, statuses expire offscreen, bites and beams stop at rock',()=>{
  const {game,sandbox}=boot();game.enterArea(2);
  const boss=game.fight.actors.find(a=>a.boss);standAt(game,{x:2460,y:272});
  boss.hp=5;boss.next=0;const before=boss.x;
  for(let i=0;i<45;i++)game.fight.tick(game.player,1/60,i/60);
  assert.ok(boss.x>before&&boss.dir===1);
  const rock={x:107,y:180,w:4,h:92};
  const area={width:1400,difficulty:1,encounters:[{id:'crawler',key:'test',x:118,min:70,max:130}],
    platforms:[{x:0,y:272,w:1400,h:90}],rock:[rock]};
  let hits=0;const fight=sandbox.Adventure.create(area,{}, {hurt(){hits++;},signal(){},defeat(){}});
  const crawler=fight.actors[0];crawler.next=0;
  standAt(game,{x:100,y:272});
  for(let i=0;i<70;i++)fight.tick(game.player,1/60,i/60);
  assert.equal(hits,0);
  crawler.stun=5;game.player.x=1300;
  for(let i=0;i<370;i++)fight.tick(game.player,1/60,i/60);
  assert.equal(crawler.stun,0);
  game.enterArea(0);game.area.rock.push(rock);standAt(game,{x:100,y:272});
  const target=game.fight.actors[0];target.x=118;target.y=272;
  game.state.sword=true;game.state.blade='beam';
  const hp=target.hp;game.handle('KeyF');assert.equal(target.hp,hp);
  assert.equal(game.projectiles[0].end,rock.x);
});
test('Combat: sword speed bonuses and fractional status duration work with coatings',()=>{
  const {game}=boot();game.state.sword=true;game.state.blade='fury';
  game.handle('KeyX');assert.equal(game.player.strike,.30);
  game.player.strike=0;game.state.blade='ricochet';game.state.coating='charm-haste';
  game.handle('KeyX');assert.equal(game.player.strike,.30);
  const actor=game.fight.actors[0];
  game.fight.hit(actor,0,['fire','shock'],{from:0,dose:1/3});
  assert.equal(actor.burn,1);assert.equal(actor.stun,.25);
});
test('Alchemy: latent samples keep their trigger and dry sediment cannot be drunk',()=>{
  const {game}=boot();game.catalog.food={...game.catalog['charm-heal'],trigger:1};
  game.physics.apply(game.player.x+16,game.player.y-7,'food');
  game.collectSample();
  const id=Object.keys(game.state.created).find(k=>k.startsWith('sample-'));
  assert.equal(game.catalog[id].trigger,1);
  game.give('water',1);game.give('fungus',1);game.loadRecipe(['water','fungus'],0,0);
  game.settings({process:2});game.brew();const sediment=game.state.log[0].id+'-sediment';
  game.state.active=sediment;game.state.mode='Выпить';game.usePotion();
  assert.equal(game.state.inventory[sediment],1);
  game.openDialog('potions');assert.ok(buttons(game.body).find(b=>b.textContent==='Выпить').disabled);
});
test('Journal: 400 discoveries render in pages and quick choices use a small separate save',()=>{
  const {game,storage,sandbox}=boot();
  for(let i=0;i<400;i++){
    const id='batch-'+i;
    game.state.created[id]=game.catalog[id]={...game.catalog.fire,name:id};
    game.state.log.push({id,heat:1,time:0,ingredients:'Вода + мох'});
  }
  game.give('fire',1);game.give('water',2);game.save();
  game.openDialog('journal');
  const more=buttons(game.body).find(b=>b.textContent==='Показать ещё опыты');
  assert.ok(more);
  const count=()=>nodesOf(game.body).filter(e=>e.tagName==='li'&&e.textContent.startsWith('batch-')).length;
  assert.equal(count(),12);more.handlers.click();assert.equal(count(),24);
  const before=storage.get(saveKey);sandbox.setTimeout=fn=>fn();
  game.openDialog('potions');buttons(game.body).find(b=>b.textContent==='Разлить').handlers.click();
  const quick=storage.get(saveKey+'-selection');
  assert.ok(quick.length<130);assert.equal(storage.get(saveKey),before);
  assert.equal(boot(JSON.parse(before),null,{[saveKey+'-selection']:quick}).game.state.mode,'Разлить');
});
test('Excavation updates actors, stone, water and saved terrain. The pause action recovers a blocked route',()=>{
  const {game:g,sandbox:s,storage}=boot();
  const floor=s.Adventure.groundAt(g.area,420);
  standAt(g,{x:420,y:floor});
  g.handle('KeyS');g.handle('KeyG');
  for(let n=1;n<=60;n++)g.tick(n*1000/60);
  g.keys.clear();
  assert.equal(s.Adventure.groundAt(g.area,420),342);
  assert.ok(g.player.grounded&&g.player.y>300&&g.player.y<342);
  assert.equal(g.player.y,g.physics.sandSurface(g.player.x,294,342,5));
  assert.equal(g.area.strata.contains(420,300),false);
  assert.equal(g.area.strata.contains(420,344),true);
  assert.equal(g.physics.put('water',420,294),true);
  g.save();
  const copy=boot(JSON.parse(storage.get('tigel-glubin-v1'))).game;
  assert.equal(s.Adventure.groundAt(copy.area,420),342);
  assert.equal(copy.physics.submerged(420,294),true);
  assert.equal(g.area.strata.removed.size,copy.area.strata.removed.size);
  g.handle('KeyD');
  for(let n=61;n<=66;n++)g.tick(n*1000/60);
  g.handle('KeyW');g.tick(1120);
  assert.ok(g.player.climbing);
  for(let n=68;n<=126;n++)g.tick(n*1000/60);
  assert.ok(g.player.grounded&&g.player.y===floor&&g.player.x>440);
  copy.handle('KeyP');
  buttons(copy.body).find(b=>b.textContent==='Новая вылазка').handlers.click();
  buttons(copy.body).find(b=>b.textContent==='Восстановить уровень').handlers.click();
  assert.equal(copy.area.strata.removed.size,0);
  assert.equal(s.Adventure.groundAt(copy.area,420),floor);
  assert.equal(copy.physics.submerged(420,294),false);
});
test('Settled sand supports walking, landing and jumping, blocks a dash and releases the player after a slide',()=>{
  const {game:g,sandbox:s}=boot();
  g.laboratory();g.enterArea(s.Campaign.size);
  const w=g.physics,size=s.MaterialWorld.SIZE;
  let t=0;const frames=n=>{while(n-->0)g.tick(++t*1000/60);};
  frames(30);
  standAt(g,{x:619,y:216});g.handle('KeyD');frames(16);
  const peak=g.player.y;
  assert.ok(g.player.grounded&&g.player.x>650&&peak<198,'walk onto the laboratory dune');
  frames(9);g.keys.clear();
  assert.ok(g.player.grounded&&g.player.y>peak&&g.player.y<216,'follow the descending slope');
  Object.assign(g.player,{x:657,y:106,grounded:false,vy:295});
  frames(30);
  assert.ok(g.player.grounded&&g.player.y===peak,'land on the dune');
  g.handle('Space');frames(1);g.keys.clear();
  assert.ok(g.player.vy<0&&g.player.y<peak);
  standAt(g,{x:46,y:132});
  for(let x=51;x<108;x+=size)for(let y=108;y<132;y+=size)w.put('sand',x,y,'quartz');
  g.handle('KeyD');g.handle('ShiftLeft');frames(1);
  assert.equal(g.player.x,46,'do not dash into a vertical sand face');
  frames(14);g.keys.clear();
  assert.ok(g.player.grounded&&g.player.x>65&&g.player.y<=117,'climb out as the grains settle');
  standAt(g,{x:144,y:132});
  assert.ok(w.put('sand',144,90,'quartz'));
  assert.equal(w.surface(144,90,132),null,'a falling grain cannot hold the player in midair');
  frames(33);assert.equal(g.player.y,132-size);
});
test('Creative trial from the entrance: push a crate, dive under it, breach the dam, reset, leave',()=>{
  const {game:g,storage}=boot();
  g.laboratory();g.openDialog('levels');
  const campaign=storage.get('tigel-glubin-v1');
  buttons(g.body).find(b=>b.textContent==='Подземный полигон').handlers.click();
  assert.ok(g.area.experiment);
  let frame=0;const frames=n=>{while(n-->0)g.tick(++frame*1000/60);};
  const reservoir=()=>[...g.physics.cells.values()].filter(c=>c.type==='water'&&c.x>=58&&c.x<116).length;
  const total=()=>[...g.physics.cells.values()].filter(c=>c.id==='water').length;
  const count=total(),initial=reservoir();
  g.handle('KeyD');frames(96);
  assert.ok(g.objects.position('box').x>265);
  g.handle('KeyS');frames(66);
  assert.ok(g.player.swimming&&g.player.x>333&&g.player.y>194);
  g.keys.clear();g.handle('KeyG');g.keys.clear();frames(90);
  assert.ok(g.area.strata.removed.size>10&&initial>reservoir());
  const slabs=g.objects.props().filter(p=>p.kind==='slab');
  assert.equal(slabs.length,1);assert.ok(slabs[0].polygons.length&&slabs[0].y>166);
  assert.equal(total(),count);
  g.enterArea(0);g.enterArea(21);
  assert.equal(g.objects.props().filter(p=>p.kind==='slab').length,1);
  assert.equal(g.area.strata.removed.size,g.state.levels[21].geology.holes.length);
  g.resetLaboratory();assert.equal(reservoir(),initial);
  assert.equal(g.area.strata.removed.size,0);
  g.laboratory();assert.equal(g.area.index,0);assert.equal(storage.get('tigel-glubin-v1'),campaign);
});
test('A ledge can be caught, held and climbed. A severed suspension tilts then falls',()=>{
  const {game:g}=boot();
  g.laboratory();g.enterArea(21);
  Object.assign(g.player,{x:342,y:143,grounded:false,vy:30});
  g.handle('KeyW');g.tick(17);assert.ok(g.player.hanging);
  g.keys.clear();g.tick(170);assert.equal(g.player.y,143);
  g.handle('KeyW');g.tick(240);g.keys.clear();
  assert.equal(g.player.y,126);assert.ok(g.player.grounded);
  const bridge=()=>g.objects.props().find(p=>p.kind==='bridge');
  assert.equal(bridge().ropes.length,2);
  assert.ok(g.objects.sever(810,177,6));
  for(let n=16;n<=120;n++)g.tick(n*1000/60);
  assert.equal(bridge().ropes.length,1);assert.ok(Math.abs(bridge().angle)>.12);
  const [a,b]=bridge().ropes[0];
  assert.ok(g.objects.sever((a.x+b.x)/2,(a.y+b.y)/2,5));
  for(let n=121;n<=250;n++)g.tick(n*1000/60);
  assert.equal(bridge().ropes.length,0);assert.ok(bridge().y>245);
});
test('Pressure of the heated chamber lifts a rider, a breach vents it, and fluid mass survives',()=>{
  const {game:g}=boot();
  g.laboratory();g.enterArea(21);
  const medium=()=>[...g.physics.cells.values()].filter(c=>c.id==='water').length;
  const before=medium();
  standAt(g,{x:1140,y:198});g.handle('KeyE');g.keys.clear();
  for(let i=1;i<=120;i++)g.tick(i*1000/60);
  assert.ok(g.area.gauge>.25&&g.area.piston.y<170);
  assert.ok(Math.abs(g.player.y-g.area.piston.y)<2);
  g.splash(1086,232,'acid','#88ff00');
  for(let i=121;i<=230;i++)g.tick(i*1000/60);
  assert.equal(g.area.gauge,0);assert.equal(g.area.piston.y,198);
  assert.equal(medium(),before);
});
test('A thin rock pillar cracks under load and resin keeps a reinforced support intact',()=>{
  for(const sticky of [false,true]) {
    const {game:g}=boot();const a=g.area;
    for(const x of [390,432])a.strata.carve(x,300,17,g.physics,g.objects,true);
    standAt(g,{x:411,y:272});
    if(sticky)g.splash(411,300,'sticky','#efa343');
    const size=a.strata.removed.size;
    for(let i=1;i<=110;i++)g.tick(i*1000/60);
    assert.equal(a.strata.removed.size>size,!sticky);
  }
});
test('Equipment affects movement, a high fall hurts and an ordinary jump does not',()=>{
  const travel=heavy=>{
    const {game:g}=boot();
    if(heavy){g.state.sword=true;g.state.armor='fire';}
    g.handle('KeyD');g.handle('Space');
    let apex=400;
    for(let i=1;i<=75;i++){g.tick(i*1000/60);apex=Math.min(apex,g.player.y);}
    assert.equal(g.player.hp,5);
    return [g.player.x,apex];
  };
  const [x,y]=travel(false),[heavyX,heavyY]=travel(true);
  assert.ok(heavyX<x&&heavyY>y&&heavyX>x*.84);
  const {game:g}=boot();
  Object.assign(g.player,{x:80,y:26,grounded:false,vy:0});
  for(let n=1;n<=64;n++)g.tick(n*1000/60);
  assert.equal(g.player.hp,4);
});
test('A calm pool floats wood without sideways thrust. Stone sinks and water is displaced without loss',()=>{
  const {sandbox:s}=boot();
  for(const kind of ['float','boulder','crate']) {
    const a={width:300,chapter:0,platforms:[{x:0,y:222,w:300,h:90}],pools:[],traps:[],gravity:1,
      lakes:[{x:6,y:126,w:288,h:96}],mechanisms:[{kind,x:110,y:90,id:'load'}]};
    const w=s.MaterialWorld.create(a,s.Alchemy.base),objects=s.WorldObjects.create(a,{}),mass=w.mass;
    for(let i=0;i<180;i++){w.update(1/60);objects.update(1/60,{x:40,y:222},false,()=>{},w);}
    assert.equal(w.mass,mass);
    const item=objects.props()[0];
    assert.ok(kind==='boulder'?item.y>202:item.y<138&&item.y>105);
    if(kind!=='boulder')assert.ok(Math.abs(item.x-110)<1);
    assert.ok(item.wet>0&&w.flow.occupied.size>0);
    assert.ok([...w.cells.keys()].every(i=>!w.flow.occupied.has(i)));
    if(kind==='float') {
      for(let i=0;i<120;i++) {
        const pos=objects.position('load'), x=pos.x+14;
        const y=objects.raftSupport(x,pos.y-30,pos.y+12).y;
        w.update(1/60);
        objects.update(1/60,{x,y,grounded:true,load:.10},false,()=>{},w);
      }
      const deck=objects.props()[0];
      assert.ok(deck.y>item.y+1&&deck.angle>.06&&deck.angle<.25);
      assert.equal(w.mass,mass);
    }
  }
});
test('The same boulder rests on cell ice and sinks when the supporting ice melts',()=>{
  const {sandbox:s}=boot();
  const a={width:300,chapter:0,platforms:[{x:0,y:222,w:300,h:90}],pools:[],traps:[],gravity:1,
    mechanisms:[{kind:'boulder',x:110,y:90,id:'rock'}]};
  const w=s.MaterialWorld.create(a,s.Alchemy.base),objects=s.WorldObjects.create(a,{});
  for(let x=78;x<=138;x+=6)for(let y=126;y<222;y+=6)w.putBlock('ice',x,y,'water',-18);
  const step=()=>{w.update(1/60);objects.update(1/60,{x:40,y:222},false,()=>{},w);};
  for(let i=0;i<100;i++)step();
  assert.ok(Math.abs(objects.position('rock').y-114)<2);
  for(const c of w.cells.values())c.temperature=21;
  for(let i=0;i<240;i++)step();
  assert.ok(objects.position('rock').y>200);
  assert.equal(w.mass,704);
});
test('Swimming, diving and strokes in a potion pool and across a water boundary',()=>{
  const {game:g}=boot();
  g.laboratory();g.enterArea(21);
  const w=g.physics;
  for(const c of w.cells.values())if(c.x>=58&&c.x<116&&c.type==='water'){
    c.type='liquid';c.id='charm-heal';
  }
  standAt(g,{x:219,y:171});g.player.grounded=false;
  g.handle('KeyS');
  for(let n=1;n<=10;n++)g.tick(n*1000/60);
  assert.ok(g.player.swimming&&g.player.vy>0);
  g.keys.clear();g.handle('Space');g.tick(184);
  assert.ok(g.player.vy<0);
  const foot=w.cells.get(Math.floor((g.player.y-4)/3)*484+Math.floor(g.player.x/3));
  foot.type='water';foot.id='water';g.tick(201);
  assert.ok(g.player.swimming);
  assert.equal(w.submerged(640,212),false);
});
test('A raft and crate entering the pool cannot carry water packets repeatedly within one frame',()=>{
  const {sandbox:s}=boot(),a=s.Fracture.laboratory();
  const w=s.MaterialWorld.create(a,s.Alchemy.base),objects=s.WorldObjects.create(a,{}),mass=w.mass;
  for(let n=0;n<120;n++){
    const packets=[...w.cells.values()].filter(c=>c.type==='water').map(c=>[c,c.x,c.y]);
    w.update(1/60);
    objects.update(1/60,{x:54,y:132},false,()=>{},w);
    assert.equal(w.mass,mass);
    for(const [c,x,y] of packets)assert.ok(Math.max(Math.abs(c.x-x),Math.abs(c.y-y))<=1,'jump on frame '+n);
  }
});
test('Moving loads retain volume on turns and cannot drain distant shores',()=>{
  const {sandbox:s}=boot();
  for(const kind of ['boulder','crate','float']){
    const a={width:420,chapter:0,platforms:[{x:0,y:222,w:420,h:90}],pools:[],traps:[],gravity:1,
      lakes:[{x:3,y:150,w:414,h:72}],mechanisms:[{kind,x:140,y:90,id:'load'}]};
    const w=s.MaterialWorld.create(a,s.Alchemy.base),objects=s.WorldObjects.create(a,{}),mass=w.mass;
    let volume,lastY,furthest=0;
    for(let t=0;t<465;t++){
      if(t>=180&&t<360)objects.drive('load',t>=240&&t<300?-1:1);
      w.update(1/60);
      objects.update(1/60,{x:40,y:222},false,noop,w);
      assert.equal(w.mass,mass);
      if(t<180)continue;
      const {x,y}=objects.position('load');
      furthest=Math.max(furthest,x);
      volume??=w.flow.occupied.size;
      assert.equal(w.flow.occupied.size,volume,kind+' changed volume');
      if(lastY!==undefined)assert.ok(Math.abs(lastY-y)<.75,kind+' jumped on frame '+t);
      lastY=y;
      // Check both halves of each original shore sample at y=144 and 150.
      // A partly filled three-pixel surface layer can occupy y=147.
      for(const col of [4,5,12,13,126,127,134,135]){
        assert.ok(!w.cells.has(48*140+col)&&w.cells.has(50*140+col),kind+' disturbed a remote bank');
      }
    }
    assert.ok(furthest>245,kind+' did not traverse the tank');
    for(const i of w.flow.occupied)assert.ok(!w.cells.has(i));
  }
});
test('A tilted crate leaves a level, continuous waterline after the splash fades',()=>{
  const {sandbox:s}=boot(),a=s.Fracture.laboratory();
  a.mechanisms=[{kind:'crate',id:'box',x:262,y:151,moored:true}];
  const w=s.MaterialWorld.create(a,s.Alchemy.base);
  const objects=s.WorldObjects.create(a,{},noop,{box:{moored:true,x:262,y:139,angle:-.41}});
  const mass=w.mass;
  for(let n=0;n<180;n++){
    if(n===60)w.flow.splash(260,136,190);
    w.update(1/60);
    objects.update(1/60,{x:54,y:132},false,noop,w);
  }
  assert.equal(w.mass,mass);
  assert.equal(w.flow.height(260,136,3),0);
  for(const i of w.flow.occupied)assert.ok(!w.cells.has(i));
  const ctx=context(), columns=new Map();
  ctx.getTransform=()=>({a:1});
  ctx.fillRect=function(x,y,width,height){
    if(this.fillStyle==='#3496bf'&&x>=174&&x<348&&y<204){
      assert.ok(!columns.has(x),'gap at x='+x);
      assert.equal(y+height,204,'water does not reach the bottom at x='+x);
      columns.set(x,y);
    }
  };
  w.render(ctx,0,500,3);
  assert.equal(columns.size,174);
  const line=w.flow.waterline(246,278,123,155);
  assert.ok(line>135&&line<138);
  for(const [x,y] of columns)assert.ok(Math.abs(y-line)<.01,'crest at x='+x);
  assert.equal(w.submerged(200,line-.1),false);
  assert.equal(w.submerged(200,line+.1),true);
});
test('A stationary raft, crate and submerged suspension bridge settle without pumping liquid',()=>{
  const {sandbox:s}=boot(),a=s.Fracture.laboratory();
  const w=s.MaterialWorld.create(a,s.Alchemy.base),objects=s.WorldObjects.create(a,{});
  for(let x=684;x<960;x+=6)for(let y=192;y<288;y+=6)w.putBlock('liquid',x,y,'charm-heal');
  const mass=w.mass;
  let still,positions;
  for(let frame=0;frame<800;frame++){
    w.update(1/60);
    objects.update(1/60,{x:54,y:132},false,()=>{},w);
    if(frame<550)continue;
    assert.ok(objects.position('pass').y<208,'submerged bridge should lift on slack cables');
    still??=new Set(w.cells.keys());
    positions??=['raft','box','pass'].map(id=>[id,objects.position(id).y]);
    assert.equal(w.mass,mass);
    for(const i of w.cells.keys())assert.ok(still.has(i),'surface moved on frame '+frame);
    for(const [id,y] of positions)assert.ok(Math.abs(objects.position(id).y-y)<.05,id);
  }
  assert.equal(w.flow.height(465,252,4),0);
  w.flow.splash(465,252,180);
  assert.ok(w.flow.height(465,252,4)>0);
  w.update(1.5);
  assert.equal(w.flow.height(465,252,6),0);
});
test('Audit: swimming under cargo, sampling and spraying at the experimental dam',()=>{
  const {game:g}=boot();g.laboratory();g.enterArea(21);
  const w=g.physics;let t=0;
  const step=()=>g.tick(++t*1000/60);
  for(let i=0;i<30;i++)step();
  Object.assign(g.player,{x:262,y:204,grounded:false});
  g.handle('KeyW');
  for(let i=0;i<60;i++){
    step();assert.ok(!g.objects.blocks(g.player.x,g.player.y));
    assert.ok(g.player.y>g.objects.position('box').y+30);
  }
  g.keys.clear();
  const mass=w.mass;
  standAt(g,{x:375,y:180});g.player.direction=-1;g.collectSample();
  assert.equal(w.mass,mass);
  const before=new Set(w.cells.values());
  standAt(g,{x:340,y:180});g.player.direction=1;
  g.give('water',1);g.state.active='water';g.state.mode='Распылить';g.usePotion();
  assert.equal(w.mass,mass+24);
  for(const c of w.cells.values())if(!before.has(c))assert.ok(c.x*3<348);
  const dam=g.area.rock.find(b=>b.x===348);
  g.area.rock.splice(g.area.rock.indexOf(dam),1);w.updateGeometry(dam,false);
  standAt(g,{x:375,y:180});g.player.direction=-1;g.collectSample();
  assert.equal(w.mass,mass);
});
test('Audit: rope needs an opening, stops pulling behind a wall and releases at range',()=>{
  const {sandbox:s}=boot(),wall={x:120,y:60,w:12,h:162};
  const a={width:300,chapter:0,gravity:1,pools:[],traps:[],zones:[],
    platforms:[{x:0,y:222,w:300,h:90},wall],mechanisms:[{id:'box',kind:'crate',x:155,y:222}]};
  const p={x:85,y:222},w=s.MaterialWorld.create(a,s.Alchemy.base),o=s.WorldObjects.create(a,{});
  const step=()=>o.update(1/60,p,false,noop,w);
  step();assert.equal(o.hook(p),false);
  w.updateGeometry(wall,false);o.updateGeometry(wall,false);
  assert.equal(o.hook(p),'hooked');
  w.updateGeometry(wall,true);o.updateGeometry(wall,true);step();assert.ok(o.line().blocked);
  p.x=5;step();assert.ok(!o.line());
});
test('Audit: sand supports all cargo until the floor is undermined, conserving every grain',()=>{
  const {sandbox:s}=boot();
  for(const kind of ['crate','boulder','float']){
    const floor={x:0,y:222,w:300,h:90};
    const a={width:300,chapter:0,gravity:1,pools:[],traps:[],zones:[],platforms:[floor],mechanisms:[{id:'load',kind,x:150,y:92}]};
    const w=s.MaterialWorld.create(a,s.Alchemy.base),o=s.WorldObjects.create(a,{});
    w.bind(o);
    for(let x=6;x<294;x+=3)for(let y=168;y<222;y+=3)w.put('sand',x,y,'quartz');
    const run=n=>{while(n--){w.update(1/60);o.update(1/60,{x:25,y:222},false,noop,w);}};
    run(160);
    assert.ok(o.position('load').y<160);assert.equal(w.mass,1728);
    for(const i of w.flow.occupied)assert.ok(!w.cells.has(i));
    w.updateGeometry(floor,false);o.updateGeometry(floor,false);
    run(22);assert.ok(o.position('load').y>180);assert.equal(w.mass,1728);
  }
});
test('Audit: projectile paths include metal cells and moving boxes',()=>{
  const {game:g}=boot();g.laboratory();g.enterArea(21);
  for(let x=90;x<102;x+=3)for(let y=72;y<132;y+=3)g.physics.put('metal',x,y,'iron');
  g.state.sword=true;g.state.blade='ricochet';g.handle('KeyF');g.give('water',1);
  g.state.active='water';g.state.mode='Бросить';g.usePotion();
  for(let i=1;i<=13;i++){
    g.tick(i*1000/60);
    assert.ok(g.projectiles.every(p=>p.x<90));
  }
  assert.ok(g.projectiles.some(p=>p.kind==='sword'&&p.vx<0));
  assert.ok(!g.projectiles.some(p=>p.kind==='potion'));
  g.enterArea(4);
  for(let i=14;i<=73;i++)g.tick(i*1000/60);
  standAt(g,{x:1085,y:268});
  g.fight.actors.forEach(a=>a.hp=0);
  const shot={x:970,y:254,vx:105,vy:0,life:1.65,effect:'frost',source:g.fight.actors[0]};
  g.fight.missiles.push(shot);
  for(let i=74;i<144;i++)g.tick(i*1000/60);
  assert.ok(shot.x<1033&&!g.fight.missiles.includes(shot));assert.equal(g.player.hp,5);
});
test('Audit: crawler climbs a sand lip without bypassing a tall wall',()=>{
  const {sandbox:s}=boot(),p={x:210,y:222};
  for(const h of [6,18,120]){
    const a={width:300,chapter:0,difficulty:1,encounters:[{id:'crawler',key:'test',x:85,min:30,max:260}],
      platforms:[{x:0,y:222,w:300,h:90,grade:true}],rock:[],pools:[],traps:[],gravity:1,lakes:[],mechanisms:[]};
    const w=s.MaterialWorld.create(a,s.Alchemy.base);
    for(let x=129;x<174;x+=3)for(let y=222-h;y<222;y+=3)w.put('sand',x,y,'quartz');
    let hits=0;
    const f=s.Adventure.create(a,{}, {hurt(){hits++},signal:noop,defeat:noop,surface:w.surface,
      canEnter:(actor,x,y)=>!w.wallAt(x,y,actor.size)});
    for(let i=0;i<300;i++)f.tick(p,1/60,i/60);
    assert.equal(hits>0,h<120);
  }
});
test('Audit: a jump after crossing is safe, a riderless trip is not credited',()=>{
  const {sandbox:s}=boot(),p={x:803,y:222,grounded:true},raft={x:810,y:233,kind:'float',id:'raft'};
  const a=s.Campaign.prepare(19),track={};
  const api={player:p,save:noop,complete:noop,tell:noop,cues:noop,objects:()=>({props:()=>[raft],isHooked:()=>true})};
  const create=()=>s.Expedition.create(a,track,api);
  let mission=create();
  const step=()=>mission.update(1/60,[]);
  step();p.grounded=false;raft.x=817;step();p.x=824;p.grounded=true;step();
  assert.ok(!track.mission.done);
  raft.x=810;p.x=803;step();raft.x=817;step();
  assert.ok(track.mission.crossed&&!track.mission.done);
  p.grounded=false;step();mission=create();
  raft.x=826;p.x=824;p.grounded=true;step();
  assert.ok(track.mission.done);
});
test('Audit: corrupted maps recover a compatible snapshot, deliberate emptiness stays empty',()=>{
  const backup=boot().storage.get(saveKey),count=JSON.parse(backup).materials[0].cells.length;
  for(const bad of [null,'invented',999999,undefined]){
    const state=JSON.parse(backup),world=state.materials[0];
    if(bad===null)world.cells=[null];
    else if(bad===undefined)world.cells=[];
    else world.cells[0][typeof bad==='string'?2:0]=bad;
    const copy=boot(state,null,{[saveKey+'-backup']:backup});
    assert.equal(copy.game.physics.mass,bad===undefined?0:count);
    assert.equal(copy.storage.has(saveKey+'-damaged'),bad!==undefined);
  }
});
test('Audit: digging chords are order independent and Space is immediate',()=>{
  for(const dir of ['KeyW','KeyS']){
    const coords=[];
    for(const sequence of [[dir,'KeyG'],['KeyG',dir]]){
      const {game:g}=boot();g.laboratory();g.enterArea(21);
      g.handle(sequence[0]);g.tick(17);g.handle(sequence[1]);g.tick(34);
      assert.ok(g.player.aim);g.keys.clear();g.tick(80);
      coords.push([g.player.digX,g.player.digY]);assert.ok(g.player.vy>=0);
    }
    assert.deepEqual(coords[0],coords[1]);assert.equal(coords[0][1],dir==='KeyW'?104:139);
  }
  const {game:g}=boot();g.handle('Space');assert.ok(g.player.vy<0);
});
test('Audit: landing severity depends on support material and actual immersion',()=>{
  const {game:g}=boot();g.laboratory();g.enterArea(21);
  let t=0;
  for(let i=0;i<90;i++)g.tick(++t*1000/60);
  for(const [id,hp] of [['rock',4],['box',5],['raft',5],['floor',4]]){
    const pos=g.objects.position(id)||{x:70},support=g.objects.raftSupport(pos.x,50,300);
    Object.assign(g.player,{x:pos.x,y:(support?.y??132)-3,vy:430,grounded:false,hurt:0,hp:5,swimming:false});
    g.tick(++t*1000/60);
    assert.ok(g.player.grounded);assert.equal(g.player.hp,hp,id);
  }
});
test('Audit: partial sample, lost records and fragments display actual quantities',()=>{
  const {game:g,elements}=boot();
  const w=g.physics;
  for(let x=66;x<78;x+=3)for(let y=258;y<267;y+=3)assert.ok(w.put('water',x,y));
  const mass=w.mass;g.collectSample();
  assert.equal(w.mass,mass);assert.match(elements.get('notice').textContent,/50%/);
  let t=0;
  for(const [index,field] of [[18,'records'],[9,'fragments']]){
    g.enterArea(index);
    const m=g.state.levels[index].mission;
    m[field]=2;g.player.hp=0;g.tick(++t*17);
    assert.equal(m[field],0);
    assert.match(elements.get('notice').textContent,/Потеряно .*2/);
  }
});
test('Audit: restoring the laboratory recomputes immersion with rotated hull masks in place',()=>{
  const {game:g}=boot();g.laboratory();g.enterArea(21);
  const w=g.physics;
  for(let n=0;n<180;n++){
    w.update(1/60);
    g.objects.update(1/60,g.player,false,noop,w);
  }
  g.enterArea(0);g.enterArea(21);
  assert.equal(g.physics.mass,w.mass);
  for(let x=174;x<348;x++)for(let y=126;y<146;y+=.25)assert.equal(g.physics.submerged(x,y),w.submerged(x,y));
});
console.log(`${checks} integration groups passed`);
