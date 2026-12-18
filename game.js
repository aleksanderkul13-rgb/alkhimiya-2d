(() => {
  'use strict';
  const { base, heatLabels, timeLabels, effects, react } = Alchemy;
  const $ = id => document.getElementById(id);
  const canvas = $('world');
  const panel = $('panel');
  const wall = { x: 777, y: 136, w: 27, h: 136 };
  const keys = new Set();
  const player = { x: 54, y: 272, vx: 0, vy: 0, hp: 5, direction: 1, grounded: true, hurt: 0, light: 0, guard: 0, slow: 0, haste: 0, leap: 0, fury: 0, dash: 0, dashRest: 0, drop: 0, strike: 0, armorRest: 0 };
  let particles = [];
  let field = [];
  let projectiles = [];
  let potionGlow={};
  const campaignSave = CampaignSave.create({ inventory: {}, created: {}, log: [], gathered: [], sword: false, trip: 1, barrier: true, active: '', mode: 'Бросить', coating: '', opened: false,
    area: 'cave', books: {}, bosses: {}, cleared: {}, blade: 'ricochet', armor: '', switchOpen: false, weaknesses: {},
    level: null, unlocked: 0, levels: {}, completed: {}, music: true }, $('save-status'));
  let state=campaignSave.load();
  if (state.campaignVersion !== 2) {
    const priorLevel = state.level ?? (state.area === 'jungle' ? 20 : state.area === 'ice' ? 10 : 0);
    const completed = {};
    for (let chapter = 0; chapter < Campaign.chapters.length; chapter++) {
      if (state.completed[chapter * 10 + 9] || state.bosses[Campaign.chapters[chapter].boss]) {
        for (let stage = 0; stage < 3; stage++) completed[chapter * 3 + stage] = true;
      }
    }
    const lastCleared = Math.max(-1, ...Object.keys(completed).map(Number));
    state.level = Campaign.oldIndex(priorLevel);
    state.unlocked = Math.min(Campaign.size - 1, Math.max(state.level, Campaign.oldIndex(state.unlocked), lastCleared + 1));
    state.completed = completed;
    state.levels = {};
    state.materials = {};
    state.gathered = state.gathered.filter(key => typeof key === 'number');
    state.cleared = Object.fromEntries(Object.entries(state.cleared).filter(([id]) => !id.includes('/') || id.startsWith('0/')));
    state.campaignVersion = 2;
  }
  let catalog = { ...base, ...state.created };
  const preferences = { music:1, sfx:.8, ambient:.65, gpu:true, ...state.preferences };
  const preferencesKey='tigel-glubin-settings';
  try { Object.assign(preferences,JSON.parse(localStorage.getItem(preferencesKey))||{}); } catch { /* Optional storage. */ }
  for(const key of ['music','sfx','ambient']) {
    const value=Number(preferences[key]);
    preferences[key]=Number.isFinite(value)?Math.min(1,Math.max(0,value)):0;
  }
  const music = GameMusic.create(preferences.musicEnabled??state.music);
  state.music=music.enabled;
  state.preferences = preferences;
  const sound = GameAudio.create(preferences);
  const gpu = PixiEffects.create(canvas);
  music.volume(preferences.music);
  const viewCamera=CaveView.camera();
  let lighting;
  let area;
  let fight;
  let draw;
  let selectedBench;
  let mixture = [];
  let heat = 1;
  let time = 0;
  let brewResult = '';
  let brewPreview = null, brewFlashUntil = 0;
  let liveBrew = null;
  let kettlePour = null;
  let brewTab = 'reagents';
  let replayRecipe, lastBrewId, previewCache;
  let stepTime=0, simulating=false, saveRequested=false, saveTimer;
  let lightCache;

  function refreshBrewPreview() {
    liveBrew = { bench: selectedBench, counts: mixture.length, heat, stir, material: brewPreview, sample: null };
    if (mixture.length < 2) return;
    const outcome = react(mixture, catalog, options());
    if (!outcome) return;
    liveBrew.material = outcome.material;
    liveBrew.danger = outcome.danger;
    const material = outcome.material;
    if (outcome.danger || !material.effect || material.trigger) return;
    if (previewCache?.id===outcome.id && previewCache.bench===selectedBench) {
      liveBrew.sample=previewCache.sample;
      return;
    }

    const reactions = new Set(material.effects || [material.effect]);
    const cellSize = MaterialWorld.SIZE;
    const suitable = [...physics.cells.values()].filter(cell => {
      const distance = Math.abs(cell.x * cellSize - selectedBench.x);
      if (distance < 45 || distance > Math.min(205, canvas.width * .34)) return false;
      if (Math.abs(cell.y * cellSize - selectedBench.y) > 85) return false;
      return reactions.has('frost') && cell.type === 'water'
        || reactions.has('fire') && (cell.type === 'ice' || cell.fuel > 0)
        || reactions.has('shock') && Alchemy.properties(catalog[cell.id]).electrical > .2
        || reactions.has('acid') && ['metal', 'wood'].includes(cell.type)
        || reactions.has('heal') && cell.type === 'plant';
    });
    suitable.sort((a,b) => Math.abs(a.x * cellSize - selectedBench.x) - Math.abs(b.x * cellSize - selectedBench.x));
    const target = suitable[0];
    if (!target) return;

    const x = target.x * cellSize + cellSize/2;
    const y = target.y * cellSize + cellSize/2;
    const snapshot = physics.snapshot(x,y,162);
    // Simulate the same splash in a disposable copy. The campaign receives neither matter nor discoveries.
    const demo = MaterialWorld.create(area, { ...catalog, [outcome.id]: material }, snapshot);
    demo.apply(x, y, outcome.id);
    for (let frame = 0; frame < 24; frame++) demo.update(MaterialWorld.STEP);
    const changed = [];
    for (const cell of demo.cells.values()) {
      if (Math.hypot(cell.x * cellSize + cellSize/2 - x, cell.y * cellSize + cellSize/2 - y) > 66) continue;
      const before = physics.cells.get(cell.y * Math.ceil(area.width / cellSize) + cell.x);
      if (cell.type === 'ice' && before?.type !== 'ice') changed.push({...cell, ghost: 'ice'});
      else if (cell.type === 'steam' && before?.type !== 'steam') changed.push({...cell, ghost: 'steam'});
      else if (cell.charge > .35 && (before?.charge || 0) < cell.charge) changed.push({...cell, ghost: 'shock'});
      else if (cell.fuel > 0 && cell.temperature >= Alchemy.properties(catalog[cell.id] || material).ignition) changed.push({...cell, ghost: 'fire'});
      else if (cell.type === 'plant' && before?.type !== 'plant') changed.push({...cell, ghost: 'plant'});
      else if (cell.type !== before?.type && before && ['metal', 'wood', 'ice'].includes(before.type)) changed.push({...cell, ghost: 'changed'});
    }
    liveBrew.sample = { x, y, changed, color: material.color };
    previewCache={id:outcome.id,bench:selectedBench,sample:liveBrew.sample};
  }

  function updateBrewScene() {
    refreshBrewPreview();
    const caption = $('brew-scene-note');
    if (!caption) return;
    if (liveBrew.danger) caption.textContent = 'Смесь близка к вспышке. Уменьши нагрев.';
    else if (liveBrew.sample?.changed.length) caption.textContent = 'Пунктир указывает на пробу реакции. Нажми «Сварить», чтобы получить флакон.';
    else if (liveBrew.sample) caption.textContent = 'На этом участке быстрая проба не показала видимых изменений.';
    else if (mixture.length >= 2) caption.textContent = 'Изменения смеси видны в котле.';
    else caption.textContent = 'Выбери реагенты, чтобы добавить их прямо в котёл.';
  }

  let noticeUntil = 0;
  let elapsed = 0;
  let swordInFlight = false;
  let dialogMode = '';
  let exactHint = false;
  let healingHits = 0;
  let physics;
  let stir = 0, process = 0, trigger = 0;
  let sandboxBackup = null;
  let immortal = false;
  let objects;
  let mission = null, conversation = null;
  let lastPhase = '';
  state.materials ??= {};
  state.observations ??= {};
  const ambient = () => [20, 3, 28, 10, 30, 65, 12][area.chapter];
  const options = () => ({ heat, time, damp: Boolean(selectedBench.damp), stir, process, trigger, ambient: ambient(), known: knownEffects(), recipe: replayRecipe });
  function observe(id, message, x) {
    const notes = state.observations[id] ??= [];
    if (!notes.includes(message)) { notes.push(message); tell(message); }
    const cue=[['замороз','frost'],['Лёд','frost'],['Холод','frost'],['пар','steam'],['горен','fire'],['рост','growth'],['Кислота','acid']]
      .find(([word])=>message.includes(word));
    if(cue)sound.play(cue[1],x,player.x,.24);
  }
  function collectSample() {
    const info={};
    const sample=physics.collect(player.x+player.direction*16,player.y-7,player.x,player.y-12,info);
    if(!sample){
      const amount=Math.round(100*(info.count||0)/MaterialWorld.DOSE);
      return tell(amount?catalog[info.id].name+' · '+amount+'% дозы. Подойди ближе.':'В пределах досягаемости нет вещества для пробы.');
    }
    const source = catalog[sample.id];
    // Samples preserve the actual phase and temperature instead of turning every substance into water.
    const origin = source.sourceName || source.name;
    const physical = { ...Alchemy.properties(source), temperature: Math.round(sample.temperature / 5) * 5,
      fuel:sample.fuel, cold:sample.activated?sample.cold:Alchemy.properties(source).cold, life:sample.life, acidity:Alchemy.properties(source).acidity*sample.health };
    const mods=(source.effects || [source.effect]).filter(e=>e && (!sample.activated || (e!=='fire'||sample.fuel>.05) && (e!=='frost'||sample.cold>.05) && (e!=='shock'||sample.charge>.1) && (e!=='heal'||sample.life>.05) && (!['light','beam'].includes(e)||sample.glow>0)));
    const condition=sample.activated?0:source.trigger;
    const id = `sample-${Alchemy.identity(JSON.stringify([origin,sample.type,physical,sample.charge,mods,condition,sample.glow]))}`;
    catalog[id] = { ...source, sourceName:origin, name: `${origin} · образец ${Math.round(sample.temperature)}°`,
      liquid: ['water', 'liquid', 'steam'].includes(sample.type), phase: sample.type,
      physical, storedCharge:sample.activated?sample.charge:source.storedCharge, effects:mods, effect:mods[0],
      glow:sample.activated?sample.glow:source.glow, trigger:condition };
    state.created[id] = catalog[id]; give(id, 1);
    sound.play('sample-collect',undefined,0,.53);
    tell(`Собран образец: ${source.name}. Добавь его в следующую смесь.`); save(); updateHud();
  }
  function laboratory() {
    panel.close();
    immortal=false;
    lightCache=previewCache=null;
    if (sandboxBackup) {
      const backup=sandboxBackup;
      sandboxBackup=null;
      ({state,catalog,area,fight,draw,physics,objects,mission,lighting,selectedBench,
        particles,field,projectiles,potionGlow,swordInFlight,elapsed,lastPhase,healingHits,stepTime}=backup);
      Object.assign(player,backup.player);
      AlchemyFX.clear();
      AlchemyFX.motes.push(...backup.motes);
      state.music=music.enabled;
      sound.select(area.chapter);
      music.select(area.chapter);
      viewCamera.frame(player,canvas.width,canvas.height,area.width,0,true);
      updateHud();
      tell('Возвращение в кампанию. Запасы и открытия сохранены.');
      return;
    }
    save();
    // Mission callbacks retain live actors, the tether and all transient quest state.
    sandboxBackup={state,catalog,area,fight,draw,physics,objects,mission,lighting,selectedBench,
      particles,field,projectiles,potionGlow,swordInFlight,elapsed,lastPhase,healingHits,stepTime,
      player:{...player},motes:[...AlchemyFX.motes]};
    state=JSON.parse(JSON.stringify(state));
    Object.assign(state,{preferences,materials:{},levels:{},cleared:{},bosses:{},gathered:[],
      completed:{},pendingThrows:[],barrier:false,sword:true});
    catalog={...base,...state.created};
    particles=[];field=[];projectiles=[];potionGlow={};
    physics=null;
    healingHits=0;
    for (const id of Object.keys(base)) state.inventory[id]=100;
    state.books=Object.fromEntries(Object.keys(Adventure.enemies).map(id=>[id,true]));
    resetPlayer();
    enterArea(state.level);
    tell('Творческий режим. Все уровни доступны на карте глав.');
  }
  function resetLaboratory() {
    if (!sandboxBackup) return;
    delete state.levels[area.index];
    delete state.completed[area.index];
    if (area.stage===2) delete state.bosses[area.boss];
    resetMap();
    resetPlayer();
    panel.close();
    enterArea(area.index);
  }
  function propertiesCard(id) {
    const details = element('details', '', 'physical-card');
    details.append(element('summary', `${catalog[id].name} · свойства`));
    const grid = element('div', '', 'property-grid');
    const material=catalog[id], profile=Alchemy.properties(material);
    const waterPhase=id==='water'||['water','ice','ice-shard','steam'].includes(material.phase);
    for (const [key, value] of Object.entries(profile)) {
      if(material.liquid&&!waterPhase) {
        if(key==='melting')continue;
        if(key==='boiling'&&profile.volatility<=.25){
          grid.append(element('span','Нелетучая жидкость'));
          continue;
        }
      }
      grid.append(element('span', `${Alchemy.propertyLabels[key]}: ${Number(value.toFixed(2))}`));
    }
    details.append(grid); return details;
  }


  const knownEffects = () => [...new Set(Object.keys(state.books).filter(id => state.books[id] && Adventure.enemies[id]).map(id => Adventure.enemies[id].book))];
  const wearing = effect => state.armor === effect || state.armorCoating?.remaining > 0 && (catalog[state.armorCoating.id]?.effects || [catalog[state.armorCoating.id]?.effect]).includes(effect);
  function sceneLights() {
    if(!lightCache)lightCache=lightSources(0,area.width);
    return lightCache;
  }
  function lightSources(left,right) {
    const sources=[];
    function add(mods,x,y,life,strength) {
      if(x<left-144||x>right+144)return;
      const source=CaveView.source(mods,x,y,life,strength);
      if(source)sources.push(source);
    }
    add(['light'],player.x,player.y-15,player.light);
    for (const [effect,remaining] of Object.entries(potionGlow))add([effect],player.x,player.y-15,remaining);
    add(['light','fire','shock','beam'].filter(wearing),player.x,player.y-16,Infinity,.55);
    if(state.sword&&!swordInFlight)add(bladeEffects(),player.x+player.direction*13,player.y-12,Infinity,.46);
    for(const zone of field)add(zone.mods,zone.x,zone.y-9,zone.life,zone.lightStrength??1);
    for(const shot of projectiles) {
      const material=catalog[shot.id];
      if(shot.kind==='beam'){
        for(let x=Math.min(shot.x,shot.end);x<=Math.max(shot.x,shot.end);x+=45)add(['beam'],x,shot.y,shot.life,.66);
      } else if(!material?.trigger)add(shot.mods||material?.effects||[shot.effect],shot.x,shot.y,shot.life,.43);
    }
    for(const shot of fight.missiles)add([shot.effect],shot.x,shot.y,shot.life,.56);
    for(const actor of fight.actors)if(actor.hp&&actor.burn)add(['fire'],actor.x,actor.y-actor.size,actor.burn,.58);
    for(const c of physics.luminous(left-144,right+144))add([c.effect],c.x,c.y,c.remaining,c.strength);
    for(const pool of area.lava)if(pool.x+pool.w>left-110&&pool.x<right+110) {
      for(let x=pool.x+8;x<pool.x+pool.w;x+=42)add(['fire'],x,pool.y-5,Infinity,.6);
    }
    return sources.sort((a,b)=>b.power-a.power);
  }
  const blocked = () => area.intro && state.barrier;
  const depositKey = x => area.intro ? x : `${area.id}:${x}`;
  const progress = () => state.levels[area.index] ??= { marks: {}, kills: {}, guard: false, seal: false, quest: 'new' };
  const levelDone = () => sandboxBackup || state.completed[area.index] || Campaign.isComplete(area, progress(), state);

  function enterArea(index, spawn = 54) {
    lightCache=previewCache=null;
    replayRecipe=lastBrewId=undefined;
    for(const shot of projectiles) if(shot.kind==='potion') give(shot.id,1);
    if (physics && area) {
      state.materials[area.index] = physics.snapshot();
      progress().objectPositions = objects?.snapshot() || {};
    }
    physics = null;
    area = sandboxBackup&&index===Campaign.size?Fracture.laboratory():Campaign.prepare(index);
    // Bake the intact map once so excavation can remove pixels without repainting the cavern.
    draw = Scenery.create(canvas, { area, wall, catalog });
    area.strata=Fracture.create(area,progress(),(old,added)=>{
      for(const p of old){physics.updateGeometry(p,false);lighting.updateGeometry(p,false);}
      for(const p of added){physics.updateGeometry(p,true);lighting.updateGeometry(p,true);}
      objects.rebuild(old,added);
    });
    if(area.experiment) {
      area.piston={x:1110,y:198,w:60,h:8,art:'piston'};
      area.platforms.push(area.piston);
    }
    state.level = index;
    state.area = area.id;
    for (const deposit of area.deposits) deposit.taken = state.gathered.includes(depositKey(deposit.x));
    fight = Adventure.create(area, { ...state.cleared, ...state.bosses }, { hurt, defeat, signal,
      surface:(x,from,to)=>{
        const y=Math.min(physics?.surface(x,from,to)??Infinity,objects?.actorSupport(x,from,to)??Infinity);
        return Number.isFinite(y)?y:null;
      },
      trace:(...points)=>physics.trace(...points),
      traction:actor=>physics.traction(actor.x,actor.y),
      canEnter:(actor,x,y)=>{
        if(blocked()&&x+actor.size*.55>wall.x&&x-actor.size*.55<wall.x+wall.w&&y>wall.y)return false;
        return !physics.wallAt(x,y,actor.size);
      },
      bump:(actor,x,direction)=>objects.bump(actor,x,direction),
      move:displaceByEnemy, ignite:igniteTerrain,
      damageScale:actor=>mission?.hurtScale?.(actor),
      cue:(actor,event)=>{
        if(event==='attack')mission?.attack?.(actor);
        if(event==='armor-break')sound.play(event,actor.x,player.x,.54);
        else sound.enemy(actor,event,player.x);
      } });
    selectedBench = area.benches[0];
    physics = MaterialWorld.create(area, catalog, state.materials[area.index], observe, activateMixture);
    AlchemyFX.clear();
    field.length = 0;
    projectiles.length = 0;
    particles.length = 0;
    swordInFlight = false;
    objects = WorldObjects.create(area, progress().spentTraps ??= {}, (name,x)=>sound.play(name,x,player.x), progress().objectPositions || {});
    area.strata.slabs.forEach((list,n)=>objects.slab('slab-'+n,list,area.strata.cols));
    physics.bind(objects,(x,y)=>Adventure.inside(area.rock,x,y)||blocked()&&x>=wall.x&&x<wall.x+wall.w&&y>wall.y);
    physics.onRelease=()=>tell("Груз слишком далеко. Трос отцепился.");
    physics.onSnag=()=>tell('Трос упёрся в преграду. Обойди угол, чтобы продолжить тягу.');
    lighting=null;
    mission = RouteQuests.create(area,progress(),{
      player, tell, save, physics:()=>physics,
      give, has:(id,count)=>state.inventory[id]>=count, hasSword:()=>state.sword, forge, hurt, actors:()=>fight.actors, objects:()=>objects,
      hit:(actor,amount)=>fight.hit(actor,amount,[],{from:player.x}),
      lit:(x,y)=>sceneLights().some(source=>lighting.visible(x,y,source)),
      geometry:part=>{
        physics.updateGeometry(part);
        lighting?.updateGeometry(part);
        objects.updateGeometry(part);
      },
      cues:(name,x)=>sound.play(name,x,player.x,.63),
      complete:()=>{save();updateHud();},
      dialog:(name,text,label,action)=>{
        conversation={name,text,label,action};
        openDialog('conversation');
      },
    });
    lighting=CaveView.create(area,canvas);
    music.select(area.chapter);
    sound.select(area.chapter);
    lastPhase='';
    Object.assign(player, { x: spawn, y: Adventure.groundAt(area, spawn), vx: 0, vy: 0, grounded: true, dash: 0, drop: 0, swimming:false, climbing:false, hanging:false, toolRest:0, aim:null, aimTime:0, directionKey:null, gripRest:0, grip:0, stroke:0, load:loadFactor() });
    viewCamera.frame(player,canvas.width,canvas.height,area.width,0,true);
    save();
    updateHud();
  }

  function saveSoon() {
    if (sandboxBackup) return;
    clearTimeout(saveTimer);
    saveTimer=setTimeout(()=>campaignSave.select(state),180);
  }

  function save() {
    if (sandboxBackup) return;
    if (simulating) { saveRequested=true; return; }
    clearTimeout(saveTimer);
    saveRequested=false;
    if (physics && area) {
      state.materials[area.index]=physics.snapshot();
      progress().objectPositions=objects.snapshot();
      state.pendingThrows=projectiles.filter(shot=>shot.kind==='potion').map(shot=>shot.id);
    }
    campaignSave.write(state);
  }

  function displaceByEnemy(actor,dt) {
    actor.worldRest=Math.max(0,(actor.worldRest||0)-dt);
    if(actor.worldRest)return;
    const speed=Math.abs(actor.motion)/Math.max(dt,.001);
    if(speed>9) {
      const force=Math.min(1.35,speed/67*(actor.size/15)*(actor.rushing?1.32:1));
      physics.displace(actor.x,actor.y,Math.sign(actor.motion),force);
    }
    if(actor.burn&&(actor.motion||actor.grounded))physics.heatAt(actor.x,actor.y-5,.38);
    actor.worldRest=.095;
  }

  function igniteTerrain(x,y,source) {
    if(x<8||x>=area.width-8)return;
    const ground=Adventure.groundAt(area,x);
    if(y<ground&&ground-y<54)y=ground-1;
    physics.heatAt(x,y-4,.93);
    field.push({x,y,effect:'fire',mods:['fire'],color:effects.fire.color,touched:new Set([source]),
      radius:19,potency:.45,life:2.6,lightStrength:.64});
    AlchemyFX.emit(x,y,'fire',effects.fire.color,.65);
  }

  function give(id, delta) {
    state.inventory[id] = sandboxBackup ? 100 : (state.inventory[id] || 0) + delta;
    if (delta > 0 && catalog[id].effect && !state.inventory[state.active]) state.active = id;
    if (delta < 0 && state.active === id && !state.inventory[id]) {
      state.active = Object.keys(state.inventory).find(item => state.inventory[item] > 0 && catalog[item].effect) || '';
    }
  }

  function forge() {
    if(state.sword||!state.inventory.alloy)return false;
    give('alloy',-1);state.sword=true;state.blade='ricochet';
    save();updateHud();return true;
  }

  function tell(message) {
    $('notice').textContent = message;
    $('notice').classList.add('visible');
    noticeUntil = elapsed + 3.4;
  }

  function objectiveText() {
    const air=area.goal.kind==='air'?' · '+mission.airText():'';
    if(area.experiment)return 'G — разбить плотину или трос · T — зацепить груз · E — нагреть подъёмник';
    if (sandboxBackup) return 'Свободный опыт. Испытай смесь у котла или зацепи груз тросом · T.'+air;
    if (state.completed[area.index] && area.index === Campaign.size - 1) return 'Кампания пройдена. Возвращайся на открытые уровни за реагентами и заданиями.';
    if (levelDone()) return 'Цель выполнена. Дальний выход справа открыт.'+air;
    if (!area.intro) {
      const description=Campaign.describe(area,progress(),state);
      const detail=progress().mission?.done?'':mission?.view();
      return detail?description+' '+detail:description;
    }
    return 'Огненный настой';
  }

  function updateHud() {
    const books = Object.keys(state.books).length;
    $('expedition').textContent = area.experiment?'Творческий режим · Подземный полигон':`${area.name} · ${area.stage + 1}/${Campaign.perChapter} · ${area.title} · Книги ${books}`;
    $('music').setAttribute('aria-pressed', String(music.enabled));
    $('health').innerHTML = Array.from({ length: 5 }, (_, i) => `<span class="heart${i >= player.hp ? ' empty' : ''}" aria-hidden="true">♥</span>`).join('');
    $('immortal-status').hidden = !(sandboxBackup && immortal);
    $('health').setAttribute('aria-label', `Здоровье ${player.hp} из 5`);
    $('potion-name').textContent = state.inventory[state.active] ? `${catalog[state.active].name} ×${state.inventory[state.active]}` : 'Пусто';
    $('sword-name').textContent = state.sword ? (swordInFlight ? 'В полёте' : effects[state.blade].name) : 'Кулаки · X';
    $('objective').textContent = objectiveText();
  }

  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function button(label, action, className = '', disabled = false) {
    const control = element('button', label, className);
    control.type = 'button';
    control.disabled = disabled;
    control.addEventListener('click', event => {
      sound.play('menu-tap',undefined,0,.23);
      action(event);
    });
    return control;
  }

  function sampleButton(id, label, action, disabled = false) {
    const control = button(label, action, '', disabled);
    const sample = ReagentIcons.create(id, catalog[id]);
    control.prepend(sample);
    return control;
  }

  function labeledSelect(label, options, value, change) {
    const wrapper = element('label', label);
    const select = element('select');
    options.forEach((item, index) => {
      const option = element('option', item);
      option.value = index;
      select.append(option);
    });
    select.value = value;
    select.addEventListener('change', () => change(Number(select.value)));
    wrapper.append(select);
    return wrapper;
  }

  function brew() {
    const damp = Boolean(selectedBench.damp);
    if (!canMix(mixture)) return tell('Не хватает ингредиентов для этой формулы.');
    const outcome = react(mixture, catalog, options());
    if (!outcome) return;
    lastBrewId=outcome.id;
    replayRecipe=undefined;
    const ingredients = mixture.map(id => catalog[id].name).join(' + ');
    mixture.forEach(id => give(id, -1));
    catalog[outcome.id] = outcome.material;
    const processingSound = [null,'powder','filter','steam','distill','quench'][process];
    sound.play(outcome.danger ? 'fire' : processingSound || 'ready');
    brewPreview=outcome.material;brewFlashUntil=elapsed+2.4;
    if (!base[outcome.id]) state.created[outcome.id] = outcome.material;
    give(outcome.id, outcome.yieldCount || 1);
    if (outcome.byproduct?.count) {
      const residue = outcome.byproduct;
      catalog[residue.id] = residue.material; state.created[residue.id] = residue.material; give(residue.id, residue.count);
    }
    if (outcome.id === 'fire') state.opened = true;
    if (outcome.danger) {
      if (!(sandboxBackup && immortal)) player.hp = Math.max(1, player.hp - 1);
      burst(selectedBench.x, selectedBench.y - 22, '#ff7469', 32);
    } else {
      burst(selectedBench.x, selectedBench.y - 22, outcome.material.color, 21);
    }
    const entry = { id: outcome.id, ingredients, heat, time, damp, danger: outcome.danger, formula: outcome.formula };
    const previous = state.log.findIndex(item => item.id === outcome.id && JSON.stringify(item.formula) === JSON.stringify(entry.formula));
    if (previous >= 0) state.log.splice(previous, 1);
    state.log.unshift(entry);
    AlchemyFX.emit(selectedBench.x, selectedBench.y - 22, outcome.material.effect, outcome.material.color, 1.5);
    brewResult = `${outcome.danger ? 'Вспышка обожгла алхимика. ' : ''}Получено: ${outcome.material.name} ×${outcome.yieldCount || 1}. ${outcome.notes || ''}${outcome.byproduct ? ' Отделён осадок для следующих опытов.' : ''}`;
    mixture = [];
    save();
    updateHud();
    renderDialog();
    $('brew-tab-' + brewTab)?.focus({preventScroll:true});
  }

  function resetMap() {
    delete progress().mission?.frozen;
    delete progress().mission?.roped;
    delete progress().mission?.onRaft;
    delete progress().mission?.crossed;
    state.gathered = state.gathered.filter(key => area.intro ? typeof key !== 'number' : !String(key).startsWith(`${area.id}:`));
    for (const key of Object.keys(state.cleared)) if (key.startsWith(`${area.index}/`)) delete state.cleared[key];
    delete state.materials[area.index];
    progress().spentTraps = {};
    progress().objectPositions = {};
    delete progress().geology;
    physics = null;
  }
  function resetPlayer() {
    potionGlow={};
    Object.assign(player,{hp:5,hurt:0,light:0,guard:0,slow:0,haste:0,leap:0,fury:0,
      dashRest:0,strike:0,shove:0,armorRest:0});
  }
  function freshExpedition() {
    resetMap();
    resetPlayer();
    state.trip++;
    panel.close();
    enterArea(area.index);
    tell(`Вылазка ${state.trip}. Реагенты и обычные враги вернулись.`);
  }

  function renderHint(body) {
    if (!area.intro && state.sword) return;
    const fire = state.barrier;
    if (!fire && state.sword) return;
    const row = element('div', '', 'row');
    row.append(element('p', fire ? 'Вода удерживает искры мха при умеренном нагреве.' : 'Фиолетовый кристалл меняет свойства раскалённого железа.'));
    row.append(button(exactHint ? 'Скрыть рецепт' : 'Показать рецепт', () => {
      exactHint = !exactHint;
      renderDialog();
    }));
    body.append(row);
    if (exactHint) {
      body.append(element('p', fire ? 'Пещерная вода → огненный мох. Умеренный нагрев, короткая выдержка.' : 'Железо → фиолетовый кристалл. Сильный нагрев, короткая выдержка.', 'readout'));
      if (dialogMode === 'brew') body.append(button('Настроить варку по рецепту', () => loadRecipe(fire ? ['water', 'ember'] : ['iron', 'crystal'], fire ? 1 : 2, 0), '', !canMix(fire ? ['water', 'ember'] : ['iron', 'crystal'])));
    }
  }

  const canMix = pair => pair.every(id => (state.inventory[id] || 0) >= pair.filter(item => item === id).length);

  function loadRecipe(pair, recipeHeat, recipeTime) {
    replayRecipe=lastBrewId=undefined;
    mixture = [...pair];
    stir = process = trigger = 0;
    heat = recipeHeat;
    time = recipeTime;
    openDialog('brew');
  }

  function renderBrew(body) {
    body.className = 'brew-workbench';
    const tabs = element('nav', '', 'brew-tabs');
    tabs.setAttribute('aria-label', 'Управление котлом');
    for (const [id,label] of [['reagents','Реагенты'],['controls','Режим варки'],['station','У котла']]) {
      const control = button(label, () => {
        brewTab = id;
        renderDialog();
        $('brew-tab-' + id)?.focus();
      }, brewTab === id ? 'selected' : '');
      control.id = 'brew-tab-' + id;
      control.setAttribute('aria-pressed', String(brewTab === id));
      tabs.append(control);
    }
    const caption = element('p', '', 'brew-scene-note');
    caption.id = 'brew-scene-note';
    caption.setAttribute('role','status');

    const workspace = element('section', '', 'brew-workspace');
    workspace.setAttribute('aria-label','Параметры варки');
    if (brewTab === 'reagents') {
      const stash = element('div', '', 'brew-stock');
      const availableIds = Object.keys(state.inventory).filter(id => state.inventory[id] > 0);
      if (!availableIds.length) stash.append(element('p', 'Собери реагенты в пещере, затем вернись к котлу.'));
      for (const id of availableIds) {
        const material = catalog[id];
        const available = state.inventory[id] - mixture.filter(item => item === id).length;
        const card = button('', () => {
          const scrollLeft = stash.scrollLeft;
          replayRecipe=undefined;
          mixture.push(id);
          kettlePour = { color: material.color, at: elapsed };
          sound.play(material.liquid ? 'water' : ['crystal','quartz','salt'].includes(id) ? 'crystal' : ['iron','alloy'].includes(id) ? 'metal' : 'powder');
          renderDialog();
          const next = $(card.id);
          if (next) next.parentElement.scrollLeft = scrollLeft;
          if (next && !next.disabled) next.focus({preventScroll:true});
          else $('brew-tab-reagents')?.focus({preventScroll:true});
        }, 'brew-card', !available || mixture.length >= 6);
        card.id = 'brew-card-' + id;
        card.style.setProperty('--reagent', material.color);
        card.append(ReagentIcons.create(id, material), element('span',material.name,'brew-card-name'),
          element('small', '×' + available, 'brew-card-count'));
        stash.append(card);
      }
      workspace.append(stash);
    } else if (brewTab === 'controls') {
      const settings = element('div', '', 'brew-settings');
      for (const [label, labels, selected, change] of [
        ['Нагрев', heatLabels, heat, value => { heat = value; }],
        ['Выдержка', timeLabels, time, value => { time = value; }],
        ['Перемешивание', Alchemy.stirring, stir, value => { stir = value; }],
        ['Обработка', Alchemy.processing, process, value => { process = value; }],
        ['Активация', Alchemy.triggers, trigger, value => { trigger = value; }],
      ]) {
        const entry = element('fieldset', '', 'brew-setting');
        entry.append(element('legend',label));
        labels.forEach((value,i) => {
          const control = button(value, () => {
            replayRecipe=undefined;
            change(i);
            [...entry.children].slice(1).forEach((item, index) => {
              item.classList.toggle('selected', index === i);
              item.setAttribute('aria-pressed', String(index === i));
            });
            updateBrewScene();
            const hud = $('brew-heat-value');
            if (hud) hud.textContent = heatLabels[heat];
          }, i === selected ? 'selected' : '');
          control.setAttribute('aria-pressed', String(i === selected));
          entry.append(control);
        });
        settings.append(entry);
      }
      workspace.append(settings);
    } else {
      const actions = element('div', '', 'brew-service');
      if (state.inventory.alloy && !state.sword && area.goal.kind!=='smithy') actions.append(button('Выковать меч', () => {
        if(forge())brewResult = 'Рикошетный меч готов.';
        renderDialog();
      }));
      if (knownEffects().length) actions.append(button('Книги и зачарования', () => openDialog('charms')));
      actions.append(button('Карта глав', () => openDialog('levels')));
      actions.append(button(sandboxBackup ? 'Вернуться в кампанию' : 'Войти в лабораторию', laboratory));
      if (sandboxBackup) {
        const protection=button(immortal?'Бессмертие включено':'Бессмертие выключено',toggleImmortality,immortal?'selected':'');
        protection.setAttribute('aria-pressed',String(immortal));
        actions.append(protection,button('Сбросить опыт', resetLaboratory));
      }
      if (!sandboxBackup && selectedBench === area.benches[0]) actions.append(button('Начать новую вылазку', freshExpedition));
      workspace.append(actions);
      if (sandboxBackup) {
        const stand = element('div', '', 'brew-service');
        const types = [['Вода','water','water',20],['Лёд','ice','water',-20],['Пар','steam','water',130],
          ['Дерево','wood','resin',20],['Металл','metal','iron',20],['Песок','sand','quartz',20],['Растение','plant','fungus',20]];
        for (const [label,type,id,temp] of types) stand.append(sampleButton(id, label, () => {
          for (let x=0;x<6;x++) for (let y=0;y<3;y++) physics.putBlock(type, player.x+40+x*6, player.y-6-y*6, id, temp);
          panel.close(); tell(label + ': образец появился справа.');
        }));
        workspace.append(element('h3','Испытательный стенд'),stand,
          labeledSelect('Испытательная площадка',Campaign.chapters.flatMap(chapter=>chapter.levels.map(title=>chapter.name+' · '+title)),area.index,value=>{
            selectLevel(value);
          }));
      }
      for (const id of new Set(mixture)) workspace.append(propertiesCard(id));
      renderHint(workspace);
    }

    const recipe = element('section', '', 'brew-recipe');
    const heatValue = element('span',heatLabels[heat],'brew-heat-value');
    heatValue.id = 'brew-heat-value';
    const heatControl = button('', () => {
      brewTab = 'controls'; renderDialog(); $('brew-tab-controls')?.focus();
    }, 'brew-heat-control');
    heatControl.append(element('small','НАГРЕВ'),heatValue);
    const slots = element('div', '', 'brew-slots');
    for (let i=0;i<6;i++) {
      const id = mixture[i];
      if (!id) {
        slots.append(element('span', String(i + 1), 'brew-slot empty-slot'));
        continue;
      }
      const material = catalog[id];
      const slot = button('', () => { replayRecipe=undefined; mixture.splice(i,1); renderDialog(); $('brew-tab-'+brewTab)?.focus(); }, 'brew-slot');
      slot.title = material.name + ' · убрать';
      slot.setAttribute('aria-label', 'Убрать порцию ' + (i+1) + ': ' + material.name);
      slot.append(ReagentIcons.create(id,material),element('small',String(i+1)));
      slots.append(slot);
    }
    const brewButton = button('Сварить', brew, 'brew-confirm', mixture.length < 2);
    recipe.append(heatControl, slots, brewButton);
    body.append(tabs,caption,workspace,recipe);
    if (brewResult) {
      const result = element('div','','brew-result');
      result.append(element('span',brewResult));
      result.setAttribute('role','status');
      if (catalog[lastBrewId]?.effect && state.inventory[lastBrewId] && state.active!==lastBrewId) {
        result.append(button('Взять в руку · '+(validMode(catalog[lastBrewId],state.mode)?state.mode:'Бросить'),()=>{
          state.active=lastBrewId;
          if(!validMode(catalog[lastBrewId],state.mode))state.mode='Бросить';
          saveSoon();
          updateHud();
          panel.close();
        },'primary'));
      }
      body.append(result);
    }
  }

  function renderJournal(body) {
    body.append(element('h3','Основное задание'),element('p',objectiveText()));
    if(['raft','freight'].includes(area.goal.kind))body.append(element('p','Вагонетка и плот защищены от кислоты. Обычные грузы могут разрушиться.','help'));
    if(progress().quest==='accepted')body.append(element('h3',area.side.name),element('p',sideRequest().text));
    body.append(button('Карта глав', () => openDialog('levels')));
    body.append(button(sandboxBackup ? 'Вернуться в кампанию' : 'Лаборатория', laboratory));
    body.append(element('p', 'R — собрать образец из мира. У котла меняй пропорции, порядок, обработку и активацию. Наблюдения появляются только после опыта.', 'help'));
    const worldNotes = element('ul', '', 'log');
    function* notes() {
      for (const id of Object.keys(state.observations)) for (const note of state.observations[id])yield [id,note];
    }
    const nextNote=notes();
    const moreNotes=button('Показать ещё наблюдения',showNotes);
    function showNotes(){
      for(let i=0;i<20;i++){
        const next=nextNote.next();
        if(next.done){moreNotes.hidden=true;return;}
        const [id,note]=next.value;
        worldNotes.append(element('li',(catalog[id]?.name || id)+': '+note));
      }
    }
    showNotes();body.append(worldNotes,moreNotes);
    body.append(element('h3', 'Заметки алхимика'), element('p', 'Чем глубже спускаюсь, тем страннее ведут себя смеси. Если узнаешь что-то в бою, запиши это и возьми результат на следующую вылазку.', 'help'));
    renderHint(body);
    body.append(element('p', 'E — собрать реагент, открыть котёл или перейти в другую локацию. 1 — выбрать зелье. Q — применить его. X — ближний удар. F — бросок меча. T — зацепить груз. Shift — рывок. S — спуститься сквозь платформу.', 'help'));
    body.append(element('h3', 'Книги и наблюдения'));
    const records = Object.keys(state.books).filter(id => Adventure.enemies[id]);
    if (!records.length) body.append(element('p', 'Первая победа над новым видом даёт его книгу. Используй её у котла.'));
    const observations = element('ul', '', 'log');
    for (const id of new Set([...records, ...Object.keys(state.weaknesses)])) {
      const enemy = Adventure.enemies[id];
      if (!enemy) continue;
      const summary = element('li', `${enemy.name}${state.books[id] ? ` · книга «${effects[enemy.book].name}»` : ''}`);
      if (state.weaknesses[id]) summary.append(element('small', state.weaknesses[id]));
      observations.append(summary);
    }
    if (observations.children.length) body.append(observations);
    body.append(element('h3', 'Проведённые опыты'));
    if (!state.log.length) body.append(element('p', 'Записей пока нет.'));
    const entries = element('ul', '', 'log');
    const groups = new Map();
    for (const entry of state.log) { if (!groups.has(entry.id)) groups.set(entry.id, []); groups.get(entry.id).push(entry); }
    const iterator=groups.entries();
    const more=button('Показать ещё опыты',renderPage);
    function renderPage() {
      for(let i=0;i<12;i++) {
        const {value,done}=iterator.next();
        if(done){more.hidden=true;return;}
        renderGroup(...value);
      }
    }
    function renderGroup(id,variants) {
      const line = element('li', `${catalog[id]?.name ?? id}${variants[0].danger ? ' · вспышка' : ''}${variants.length>1 ? ` · способов: ${variants.length}` : ''}`);
      for (const entry of variants) {
        const detail = variants.length>1 ? element('details') : element('div');
        line.append(detail);
        if(variants.length>1){
          detail.append(element('summary',entry.ingredients));
          detail.addEventListener('toggle',()=>{if(detail.open&&detail.children.length===1)describe();});
        } else describe();
        function describe() {
          detail.append(element('small', `${entry.ingredients} · ${heatLabels[entry.heat]} · ${timeLabels[entry.time].toLowerCase()} выдержка · ${entry.damp ? 'влажно' : 'сухо'}`));
          if (entry.formula) {
            const f=entry.formula;
            detail.append(element('small', `${Alchemy.processing[f.process || 0]} · ${Alchemy.stirring[f.stir || 0]} · ${Alchemy.triggers[f.trigger || 0]} · среда ${f.ambient}°`));
            const near=area.benches.find(b=>Math.abs(b.x-player.x)<38 && Math.abs(b.y-player.y)<24);
            detail.append(button('Повторить у котла',()=>{
              replayRecipe=f.recipe ?? (entry.id.startsWith('charm-')?entry.id.slice(6):null);
              lastBrewId=undefined;
              selectedBench=near;mixture=[...f.sequence];heat=f.heat;time=f.time;stir=f.stir||0;process=f.process||0;trigger=f.trigger||0;
              brewResult=f.ambient!==ambient()||f.damp!==Boolean(near.damp)?'Условия этого котла отличаются от записанных: результат может измениться.':'';
              openDialog('brew');
            },'',!near||!canMix(f.sequence)));
          }
        }
      }
      if(catalog[id]) {line.append(element('small',Alchemy.describe(catalog[id])));line.append(propertiesCard(id));}
      entries.append(line);
    }
    if(state.log.length>1){
      const a=catalog[state.log[0].id],b=catalog[state.log[1].id];
      if(a&&b){
        const comparison=element('details','','physical-card');comparison.append(element('summary','Сравнить последние два опыта'));
        comparison.append(element('p',`${b.name} → ${a.name}`));
        const p=Alchemy.properties(a),q=Alchemy.properties(b);let changes=0;
        for(const key of Object.keys(p))if(Math.abs(p[key]-q[key])>.005){comparison.append(element('p',`${Alchemy.propertyLabels[key]}: ${q[key].toFixed(2)} → ${p[key].toFixed(2)}`));changes++;}
        if(!changes)comparison.append(element('p','Физические свойства совпадают. Сравни условия активации и эффекты.'));
        body.append(comparison);
      }
    }
    if (state.log.length) {
      renderPage();
      body.append(entries);
      if(groups.size>12)body.append(more);
    }
  }

  function selectLevel(index) {
    panel.close();
    enterArea(index);
    if(!area.experiment)tell(area.name+' · '+area.title);
    else noticeUntil=0;
  }

  function renderLevels(body) {
    body.append(element('p', sandboxBackup?'Выбери любой уровень для опытов.':'Выбрать открытый уровень можно у котла. Книги и снаряжение остаются с тобой.'));
    if(sandboxBackup)body.append(button('Подземный полигон',()=>selectLevel(Campaign.size),'primary',area.experiment));
    const nearKettle = area.benches.some(bench => Math.abs(bench.x - player.x) < 38 && Math.abs(bench.y - player.y) < 24);
    const grid=element('div','','chapter-grid');
    Campaign.chapters.forEach((chapter, number) => {
      const section = element('section', '', 'charm chapter-card');
      const row = element('div', '', 'row level-list');
      chapter.levels.forEach((title, offset) => {
        const index = number * Campaign.perChapter + offset;
        const control = button('', () => selectLevel(index), index === area.index ? 'selected' : '', index===area.index || !sandboxBackup && (!nearKettle || index>state.unlocked));
        const label = index===area.index?'Текущий уровень':sandboxBackup?'Доступен':state.completed[index]?'Пройден':index<=state.unlocked?'Открыт':'Закрыт';
        control.append(element('strong',title),element('small',label));
        control.title = title;
        control.setAttribute('aria-label', `${offset + 1}. ${title}`);
        row.append(control);
      });
      section.append(element('h3', chapter.name), row);
      grid.append(section);
    });
    body.append(grid);
  }

  function enchant(effect, slot) {
    give(`charm-${effect}`, -1);
    state[slot] = effect;
    player.armorRest = 0;
    brewResult = `${slot === 'blade' ? 'Клинок' : 'Броня'} · ${effects[effect].name}.`;
    save();
    updateHud();
    renderDialog();
  }

  function renderCharms(body) {
    const info = element('div', '', 'row');
    info.append(button('К котлу', () => openDialog('brew')));
    if (state.sword && state.blade !== 'ricochet') info.append(button('Вернуть рикошетный клинок', () => {
      state.blade = 'ricochet';
      save();
      updateHud();
      renderDialog();
    }));
    body.append(info, element('p', `Броня: ${effects[state.armor]?.name ?? 'без зачарования'}${state.sword ? ` · Клинок: ${effects[state.blade].name}` : ''}`));
    if (brewResult) body.append(element('p', brewResult, 'readout'));
    if (!knownEffects().length) body.append(element('p', 'У каждой книги свой рецепт. Книга остаётся у тебя после варки и зачарования.'));
    for (const effect of knownEffects()) {
      const recipe = effects[effect];
      const id = `charm-${effect}`;
      const count = state.inventory[id] || 0;
      const section = element('section', '', 'charm');
      const actions = element('div', '', 'row');
      actions.append(button('Настроить варку', () => loadRecipe(recipe.pair, recipe.heat, 1), '', !canMix(recipe.pair)));
      if (state.sword) actions.append(button('Зачаровать меч', () => enchant(effect, 'blade'), '', !count || state.blade === effect));
      actions.append(button('Зачаровать броню', () => enchant(effect, 'armor'), '', !count || state.armor === effect));
      section.append(element('h3', `${recipe.name} · ${recipe.potion} ×${count}`),
        element('p', `${recipe.pair.map(part => catalog[part].name).join(' → ')} · ${heatLabels[recipe.heat]} нагрев · долгая выдержка`),
        element('p', `Меч ${recipe.blade}. Броня ${recipe.armor}.`), actions);
      body.append(section);
    }
  }

  function renderPotions(body) {
    body.append(element('p',`Нагрузка снаряжения · −${Math.round(loadFactor()*100)}% к бегу, −${Math.round(loadFactor()*55)}% к прыжку. Учитываются меч, броня, покрытие и выбранная колба.`,'help'));
    const stash = element('div', '', 'inventory-grid');
    for (const [id, count] of Object.entries(state.inventory)) {
      if (count <= 0 || !catalog[id].effect) continue;
      const control = sampleButton(id, `${catalog[id].name} ×${count}`, () => {
        state.active = id;
        if(!validMode(catalog[id],state.mode))state.mode='Бросить';
        saveSoon();
        updateHud();
        renderDialog();
      });
      control.classList.toggle('selected', state.active === id);
      control.setAttribute('aria-pressed', String(state.active===id));
      stash.append(control);
    }
    if (!stash.children.length) stash.append(element('p', 'Свари жидкий состав у котла.'));
    const modes = element('div', '', 'row use-modes');
    for (const mode of ['Бросить', 'Выпить', 'Разлить', 'Распылить', 'Нанести на меч', 'Нанести на броню']) {
      modes.append(button(mode, () => {
        state.mode = mode;
        saveSoon();
        renderDialog();
      }, state.mode === mode ? 'selected' : '', !validMode(catalog[state.active],mode)));
    }
    body.append(stash, element('h3', 'При нажатии Q'), modes);
    if(state.armorCoating?.remaining>0)body.append(element('p',`Покрытие брони: ${catalog[state.armorCoating.id].name}, ещё ${Math.ceil(state.armorCoating.remaining)} с. Книги дают постоянные зачарования.`));
    if (catalog[state.active]) {
      body.append(propertiesCard(state.active));
      if(!validMode(catalog[state.active],'Выпить'))body.append(element('p','Только наружное применение. Сухой осадок можно растворить у котла.'));
      const m=catalog[state.active];
      body.append(element('p', `Эффекты: ${(m.effects || [m.effect]).map(e=>effects[e]?.name || e).join(', ')}. ${Alchemy.triggers[m.trigger || 0]}. Распылитель делит одну порцию на три слабых облака.`));
    }
    body.append(button('Собрать образец · R', () => { panel.close(); collectSample(); }));
  }

  function toggleImmortality() {
    if (!sandboxBackup) return;
    immortal = !immortal;
    if (immortal) { player.hp=5; player.hurt=0; player.slow=0; }
    updateHud();
    renderDialog();
  }

  function renderPause(body) {
    body.append(button('Продолжить',()=>panel.close(),'primary'));
    const destinations = element('nav','','screen-actions');
    destinations.setAttribute('aria-label','Разделы');
    for (const [label,mode] of [['Сумка','potions'],['Журнал','journal'],['Карта глав','levels']]) {
      destinations.append(button(label,()=>openDialog(mode)));
    }
    destinations.append(button(sandboxBackup?'Вернуться в кампанию':'Творческий режим',laboratory));
    if(sandboxBackup&&!area.experiment)destinations.append(button('Подземный полигон',()=>selectLevel(Campaign.size)));
    destinations.append(button(sandboxBackup?'Сбросить опыт':'Новая вылазка',()=>{
      if(sandboxBackup){resetLaboratory();return;}
      const confirm=element('div','','row');
      confirm.append(element('p','Восстановить рельеф, воду и врагов этого уровня? Сумка и книги сохранятся.'),
        button('Восстановить уровень',freshExpedition),button('Отмена',renderDialog));
      destinations.replaceChildren(confirm);
    }));
    body.append(destinations);
    body.append(element('p','G — копать перед собой, G с W или S — вверх или вниз. W — карабкаться и подтянуться за край. В воде W поднимает, S погружает, пробел даёт толчок. Высокое падение опасно.','help'));
    if (sandboxBackup) {
      const control = button(immortal?'Бессмертие включено':'Бессмертие выключено',toggleImmortality,immortal?'selected':'');
      control.setAttribute('aria-pressed',String(immortal));
      body.append(control,element('p','Защита действует в творческом режиме. При падении за пределы карты алхимик вернётся ко входу.'));
    }
    const audio = element('section','','settings menu-settings');
    for (const [key,label] of [['music','Музыка'],['sfx','Эффекты'],['ambient','Звуки пещеры']]) {
      const row = element('label',label);
      const volume = element('input');
      volume.type='range';volume.min=0;volume.max=100;volume.step=5;volume.value=Math.round(preferences[key]*100);
      volume.setAttribute('aria-label',label);
      const value=element('output',volume.value+'%');
      volume.addEventListener('input',()=>{
        if(audioPreviewChannel!==key)stopAudioPreview();
        audioPreviewChannel=key;
        preferences[key]=Number(volume.value)/100;value.textContent=volume.value+'%';
        music.volume(preferences.music);
        if(key==='music')music.preview(true);
        else sound.preview(key);
        clearTimeout(audioPreviewTimer);
        audioPreviewTimer=setTimeout(stopAudioPreview,1200);
        savePreferences();
      });
      row.append(volume,value);audio.append(row);
    }
    body.append(element('h3','Громкость'),audio);
    const graphics = button(preferences.gpu?'Графика эффектов · расширенная':'Графика эффектов · базовая',()=>{
      preferences.gpu=!preferences.gpu;savePreferences();renderDialog();
    },preferences.gpu?'selected':'');
    graphics.setAttribute('aria-pressed',String(preferences.gpu));
    body.append(graphics);
    if (!sandboxBackup) {
      if (!$('save-status').hidden) body.append(element('p',$('save-status').textContent,'readout'));
      campaignSave.exports(body,button,state);
    }
  }

  let audioPreviewTimer, audioPreviewChannel;
  function stopAudioPreview() {
    clearTimeout(audioPreviewTimer);audioPreviewChannel=undefined;music.preview(false);sound.endPreview();
  }
  function savePreferences() {
    try { localStorage.setItem(preferencesKey,JSON.stringify(preferences)); } catch { /* Optional storage. */ }
  }

  function togglePause() {
    if (panel.open && dialogMode === 'pause') panel.close();
    else openDialog('pause');
  }

  function renderDialog() {
    const descriptions = {
      pause: [sandboxBackup?'Творческий режим':'Кампания', 'Пауза', renderPause],
      brew: [`${area.name} · ${selectedBench.damp ? 'влажно' : 'сухо'}`, 'Алхимический котёл', renderBrew],
      charms: ['Рецепты из книг', 'Книги и зачарования', renderCharms],
      levels: [sandboxBackup?'Творческий режим':'Пройденные и открытые уровни', 'Карта глав', renderLevels],

      conversation: ['Разговор', conversation?.name || '', body=>{
        if(!conversation)return;
        body.append(element('p',conversation.text,'quest-sheet'),button(conversation.label,()=>{
          const {action}=conversation;
          conversation=null;panel.close();action();
        },'primary'));
      }],
      journal: ['Рецепты и записи', 'Журнал алхимика', renderJournal],
      potions: ['Сумка алхимика', 'Зелья', renderPotions],
    };
    const [subtitle, title, render] = descriptions[dialogMode];
    $('panel-subtitle').textContent = subtitle;
    $('panel-title').textContent = title;
    const body = element('div', '', 'panel-body');
    render(body);
    if (!['brew','pause','conversation'].includes(dialogMode)) {
      const back = button('← В меню',()=>openDialog('pause'),'menu-back');
      body.prepend(back);
    }
    $('panel-content').replaceChildren(body);
    panel.dataset.screen=dialogMode;
    panel.classList.toggle('brew-in-world', dialogMode === 'brew');
    panel.scrollTop = 0;
    if (dialogMode === 'brew') updateBrewScene();
  }

  function openDialog(mode) {
    if(mode==='pause'&&!panel.open)save();
    if(mode!=='pause')stopAudioPreview();
    sound.unlock();
    sound.pause(mode!=='brew' && mode!=='conversation');
    music.pause(mode==='pause');
    if (mode === 'brew' && (!panel.open || dialogMode !== 'brew')) brewTab = 'reagents';
    keys.clear();player.aim=null;player.directionKey=null;
    dialogMode = mode;
    renderDialog();
    if (!panel.open) panel.showModal();
  }

  function sideRequest() {
    const track=progress(), npc=area.side;
    const requested=area.deposits[area.stage%area.deposits.length]?.id || area.reagents[0];
    const reward=area.reagents.find(id=>id!==requested && !area.deposits.some(d=>d.id===id))
      || area.reagents.find(id=>id!==requested);
    const count=area.stage===2?2:1;
    const request=catalog[requested].name+' ×'+count;
    let text=npc.line, label='Закончить разговор', action=()=>{};
    if(track.quest==='done') text+=' Спасибо за помощь!';
    else if(track.quest!=='accepted') {
      text+=' Мне нужно собрать '+request+'. Взамен отдам '+catalog[reward].name+' ×2.';
      label='Принять просьбу';
      action=()=>{track.quest='accepted';save();tell('Просьба принята · '+request);};
    } else if((state.inventory[requested]||0)>=count) {
      text+=' Принёс '+request+'?';
      label='Передать находку';
      action=()=>{
        if (track.quest!=='accepted'||state.inventory[requested]<count)return;
        give(requested,-count);
        give(reward,2);
        track.quest='done';
        sound.play('quest-reward',npc.x,player.x);
        save();updateHud();
        tell('Получено · '+catalog[reward].name+' ×2');
      };
    } else text+=' Я всё ещё жду '+request+'.';
    return {name:npc.name,text,label,action};
  }

  function interactable() {
    const near = (x, y, range) => Math.abs(player.x - x) < range && Math.abs(player.y - y) < 25;
    if(area.experiment&&near(1140,area.piston.y,43))return {label:'Подать жар · давление '+Math.round((area.gauge||0)*100)+'%',action:()=>{
      let heated=0;
      for(const c of physics.cells.values())if(c.x*MaterialWorld.SIZE>=1092&&c.x*MaterialWorld.SIZE<1188&&c.y*MaterialWorld.SIZE>=210&&c.y*MaterialWorld.SIZE<282&&['water','steam'].includes(c.type)){
        c.temperature=Math.min(250,c.temperature+120);heated++;
      }
      sound.play('fire',player.x,player.x,.45);
      if(!heated)tell('Камера пуста.');
    }};
    const interaction = mission?.interact();
    if (interaction) return interaction;
    const deposit = area.deposits.find(item => !item.taken && near(item.x, item.y, 27));
    if (deposit) return { label: `Собрать · ${catalog[deposit.id].name}`, action: () => {
      deposit.taken = true;
      sound.play('deposit-collect',deposit.x,player.x,.46);
      state.gathered.push(depositKey(deposit.x));
      give(deposit.id, deposit.id === 'water' ? 3 : 2);
      burst(deposit.x, deposit.y - 8, catalog[deposit.id].color, 11);
      tell(`В сумке: ${catalog[deposit.id].name} ×${state.inventory[deposit.id]}`);
      save();
      updateHud();
    } };
    if (near(area.side.x, area.side.y, 21)) return { label: `Поговорить · ${area.side.name}`, action: () => {
      sound.play('quest-talk',area.side.x,player.x,.6);
      conversation=sideRequest();
      openDialog('conversation');
    } };
    const bench = area.benches.find(item => near(item.x, item.y, 36));
    if (bench) return { label: 'Открыть котёл', action: () => {
      replayRecipe=lastBrewId=undefined;
      previewCache=null;
      selectedBench = bench;
      mixture = [];
      heat = 1;
      time = 0;
      stir = process = trigger = 0;
      brewPreview=null;
      kettlePour=null;
      brewResult = '';
      exactHint = false;
      if (wearing('heal') && !player.armorRest) {
        player.hp = Math.min(5, player.hp + 1);
        player.armorRest = 20;
        updateHud();
      }
      openDialog('brew');
    } };
    if(area.experiment&&near(area.exit,area.exitY,41))return {label:'Карта глав',action:()=>openDialog('levels')};
    if (near(area.exit, area.exitY, 41)) return {
      label: levelDone() ? (area.index + 1 < Campaign.size ? 'Перейти на следующий уровень' : 'Завершить кампанию') : 'Выход закрыт · выполни цель уровня',
      action: () => {
        if (!levelDone()) return tell('Дальний выход откроется после выполнения цели.');
        state.completed[area.index] = true;
        if (area.index + 1 === Campaign.size) {
          save();
          updateHud();
          return tell('Все семь глав пройдены.');
        }
        state.unlocked = Math.max(state.unlocked, area.index + 1);
        sound.play('gate-unlock',undefined,0,.57);
        enterArea(area.index + 1);
        tell(`${area.name} · ${area.title}`);
      },
    };
    if (area.index && near(26, Adventure.groundAt(area,26), 23)) return {
      label: 'Вернуться на предыдущий уровень', action: () => { enterArea(area.index - 1); tell(`${area.name} · ${area.title}`); },
    };
    return null;
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) particles.push({ x, y, vx: (Math.random() - .5) * 120, vy: -20 - Math.random() * 100, life: .3 + Math.random() * .65, color });
  }

  function signal(actor, message) {
    state.weaknesses[actor.id] = message;
    save();
    tell(message);
  }

  function defeat(actor) {
    if (actor.boss) state.bosses[actor.id] = true;
    state.cleared[actor.key] = true;
    progress().kills[actor.key] = actor.id;
    if (actor.guard) progress().guard = true;
    const first = !state.books[actor.id];
    sound.enemy(actor,'defeat',player.x);
    if (first) sound.play('book-discovery',actor.x,player.x,.37);
    state.books[actor.id] = true;
    give(actor.drop, actor.boss ? 3 : 1);
    burst(actor.x, actor.y - actor.size, actor.color, actor.boss ? 45 : 17);
    if (actor.boss && player.hp>0) player.hp = 5;
    tell(first ? `Книга · ${actor.name}. У котла открыты чары «${effects[actor.book].name}».` : `Получено: ${catalog[actor.drop].name}.`);
    save();
    updateHud();
  }

  function hurt(effect = 'impact', bodyContact = false) {
    if (sandboxBackup && immortal) return;
    if (!player.hp || player.hurt || player.guard || player.dash && !bodyContact) return;
    if (wearing(effect) && ['fire', 'venom', 'acid', 'shock'].includes(effect)) return;
    if (wearing('beam') && ['frost', 'venom'].includes(effect) && !player.armorRest) {
      player.armorRest = 7;
      return;
    }
    if (wearing('guard') && !player.armorRest) {
      player.armorRest = 10;
      player.hurt = .55;
      tell('Каменная броня приняла удар.');
      return;
    }
    if (effect === 'frost' && !wearing('frost')) player.slow = 2.5;
    if (wearing('shock')) for (const actor of fight.closeTo(player.x, player.y - 12, 21)) actor.stun = 1;
    player.hurt = wearing('split') ? 1.5 : 1.05;
    player.hp--;
    mission?.hit?.();
    sound.play('hit',player.x,player.x,.55);
    updateHud();
  }

  function activateMixture(x,y,id,dose) {
    const m=catalog[id];
    splash(x,y,m.effect,m.color,id,dose,false,true);
  }

  function splash(x, y, effect, color, id = '', scale = 1, impact=false, activated=false) {
    lightCache=null;
    const material = catalog[id];
    const mods = material?.effects || [effect];
    const radius = (material?.radius || 35) * Math.sqrt(scale);
    const potency = (material?.potency || 1) * scale;
    if (id && !activated) physics.apply(x,y,id,scale,impact);
    AlchemyFX.emit(x, y, effect, color, Math.sqrt(scale));
    burst(x, y, color, 10);
    if (!activated && material?.trigger && !(material.trigger===3 && impact)) {
      sound.play('flask-latent',x,player.x,.36*Math.sqrt(scale));
      return;
    }
    if(mods.includes('fire'))physics.heatAt(x,y,.76*scale);
    objects.apply(x,y,material || {effect,radius},scale);
    if(mods.includes('sticky'))area.strata.reinforce(x,y,radius);
    if(mods.includes('acid'))breakRock(x,y,Math.min(38,radius*.72));
    sound.potion(mods,x,player.x,.58*Math.sqrt(scale));
    const touched = new Set();
    for (const actor of fight.closeTo(x, y, radius)) {
      if(physics.trace(x,y,actor.x,actor.y-actor.size*.65))continue;
      fight.hit(actor, mods.some(e=>!['water','heal'].includes(e)) ? 2 * potency : 0, mods, { from: x, dose:scale });
      if(id) observe(id, `${mods.map(e=>effects[e]?.name || e).join(' + ')}: испытано на противнике.`);
      touched.add(actor);
    }
    field.push({ x, y, effect, color, touched, mods, radius, potency, dose:scale,
      life:material?.glow>0 ? material.glow : mods.includes('light') ? Math.max(6,14*Math.sqrt(scale)) : material?.duration || (effect === 'fire' ? 4.2 : 6) });
    mission?.splash(x,y,mods,scale);
    if (mods.includes('fire') && blocked() && x >= wall.x - 55 && x <= wall.x + wall.w + 35 && y >= wall.y - 15) {
      state.barrier = false;
      sound.play('gate-unlock',x,player.x,.64);
      tell('Корни прогорели. Дорога вглубь открыта.');
      burst(wall.x + 13, 224, '#ff9c62', 36);
      save();
      updateHud();
    }
  }

  const drinkTimers={
    gravity:['leap',16],sticky:['slow',5],fire:['guard',9],guard:['guard',9],
    frost:['guard',4],haste:['haste',23],leap:['leap',23],fury:['fury',23],shock:['fury',23],
    venom:['guard',6],split:['haste',12],ricochet:['haste',12],light:['light',22],beam:['light',22],
  };
  const buffNames={guard:'Защита',leap:'Высокий прыжок',slow:'Замедление',haste:'Ускорение',fury:'Быстрые удары',light:'Свечение'};
  function drink(effect,factor=1) {
    if (effect==='water'||effect==='frost')player.slow=0;
    if (effect==='water')return 'Вода смыла замедляющее покрытие.';
    if (effect==='acid') {
      if(sandboxBackup&&immortal)return 'Бессмертие поглотило урон.';
      player.hp=Math.max(1,player.hp-1);
      return 'Кислоту опасно пить.';
    }
    if (effect==='heal') {
      player.hp=Math.min(5,player.hp+2);
      return 'Восстановлено до двух сердец.';
    }
    if (['split','ricochet'].includes(effect)) player.dashRest=0;
    if (!drinkTimers[effect])return '';
    const [stat,seconds]=drinkTimers[effect];
    player[stat]=Math.max(player[stat],Math.min(stat==='guard'?18:35,seconds*factor));
    return stat;
  }

  function validMode(material,mode) {
    if(!material || !['Бросить','Выпить','Разлить','Распылить','Нанести на меч','Нанести на броню'].includes(mode))return false;
    if (mode==='Нанести на меч'&&!state.sword)return false;
    if(material.trigger && ['Выпить','Нанести на меч','Нанести на броню'].includes(mode))return false;
    if (mode==='Выпить') return material.liquid && !['steam','smoke','powder','ice-shard'].includes(material.phase);
    return true;
  }

  function usePotion() {
    const id = state.active;
    if (!state.inventory[id]) return tell('В ячейке нет зелья.');
    if (state.mode === 'Нанести на меч' && !state.sword) return tell('Сначала выкуй меч.');
    if (!validMode(catalog[id],state.mode)) return tell('Для этого состава выбери другой способ применения в сумке.');
    lightCache=null;
    const { effect, color, name } = catalog[id];
    const mods = catalog[id].effects || [effect];
    const spray=state.mode==='Распылить',pour=state.mode==='Разлить';
    const targets=[];
    if(spray||pour){
      const reserved=new Set();
      for(let i=0;i<(spray?3:1);i++){
        const x=player.x+player.direction*(spray?24+i*18:19),y=player.y-(spray?8:2);
        const point=physics.trace(player.x,player.y-12,x,y)||{x,y};
        const need=MaterialWorld.DOSE/(spray?3:1);
        const slots=physics.slots(point.x,point.y,MaterialWorld.DOSE).filter(j=>!reserved.has(j));
        if(slots.length<need)return tell('Здесь нет места для полной дозы. Зелье осталось в сумке.');
        for(const j of slots.slice(0,need))reserved.add(j);
        targets.push(point);
      }
    }
    give(id, -1);
    if (state.mode === 'Бросить') {
      sound.play('flask-throw',undefined,0,.45);
      projectiles.push({ kind: 'potion', origin:player.x, x: player.x + player.direction * 9, y: player.y - 19, vx: player.direction * 210, vy: -90, effect, color, id, life: 3 });
    } else if (state.mode === 'Разлить') {
      sound.play('flask-pour',undefined,0,.43);
      splash(targets[0].x,targets[0].y,effect,color,id);
    } else if (state.mode === 'Распылить') {
      sound.play('flask-spray',undefined,0,.46);
      for(const {x,y} of targets)splash(x,y,effect,color,id,1/3);
    } else if (state.mode === 'Нанести на броню') {
      sound.play('flask-coat',undefined,0,.42);
      state.armorCoating = effect === 'water' ? null : {id, remaining:catalog[id].duration || 12}; tell(`Покрытие брони: ${name}. Зачарование сохранено.`);
    } else if (state.mode === 'Нанести на меч') {
      sound.play('flask-coat',undefined,0,.42);
      state.coating = id;
      tell(`На клинке: ${name}.`);
    } else {
      burst(player.x, player.y - 12, color, 19);
      sound.play('flask-drink',undefined,0,.42);
      sound.potion(mods,undefined,0,.44);
      const factor = Math.min(1.5, Math.max(.5, (catalog[id].duration || 9) / 9));
      for(const effect of mods)if(effect==='fire'||effect==='shock') {
        potionGlow[effect]=Math.max(potionGlow[effect]||0,(effect==='fire'?12:7)*factor);
      }
      const stats=new Set(mods.map(effect=>drink(effect,factor)));
      observe(id, 'Проверено действие при употреблении.');
      tell([...stats].map(stat=>buffNames[stat]?buffNames[stat]+' · '+player[stat].toFixed(1)+' с':stat).join(' '));
    }
    save();
    updateHud();
  }

  function bladeEffects() {
    const coating = catalog[state.coating];
    return [...new Set([state.blade, ...(coating?.effects || [coating?.effect])].filter(Boolean))];
  }

  function bladeHit(actor, amount, modifiers, from, bounced = false) {
    sound.potion(modifiers,actor.x,player.x,.34);
    fight.hit(actor, amount + (modifiers.includes('fury') ? .6 : 0), modifiers, { from, bounced });
    if(modifiers.includes('water'))physics.apply(actor.x,actor.y-5,'water',1/3);
    if(modifiers.includes('leap')){actor.vy=-135;actor.grounded=false;}
    if (modifiers.includes('leap') || modifiers.includes('guard')) {
      const nx=Adventure.clampActor(area,actor,actor.x+Math.sign(actor.x-from)*13);
      if(!Adventure.inside(area.rock,nx,actor.y-actor.size,actor.y-2,actor.size*.4))actor.x=nx;
      actor.stun = Math.max(actor.stun, .2);
    }
    if (modifiers.includes('heal') && ++healingHits % 4 === 0) {
      player.hp = Math.min(5, player.hp + 1);
      updateHud();
    }
    AlchemyFX.emit(actor.x, actor.y-actor.size, modifiers.at(-1), effects[modifiers.at(-1)]?.color || '#e5c4a6', .4);
    physics.shatter(actor.x, actor.y, amount * .15);
    burst(actor.x, actor.y - actor.size, modifiers.length ? effects[modifiers.at(-1)].color : '#e5c4a6', 7);
  }

  function melee() {
    if (player.strike || !player.hp) return;
    const armed = state.sword && !swordInFlight;
    const modifiers = armed ? bladeEffects() : [];
    const boosted = player.fury || wearing('fury') || modifiers.includes('haste') || modifiers.includes('fury');
    player.strike = boosted ? .30 : .39;
    sound.play(armed?'blade-swing':'fist-swing',undefined,0,.36);
    const reach = armed ? 15 : 10;
    const x = player.x + player.direction * (armed ? 20 : 13);
    burst(x, player.y - 12, armed ? effects[state.blade].color : '#e5c4a6', 5);
    const facing = fight.closeTo(x, player.y - 12, reach).filter(actor => (actor.x - player.x) * player.direction >= -actor.size * .5);
    mission?.strike?.(x,player.y-12);
    const overlapping = fight.closeTo(player.x, player.y - 12, 8);
    const hits = new Set([...facing, ...overlapping]);
    for (const actor of hits) {
      if (physics.trace(player.x,player.y-12,actor.x,actor.y-actor.size))hits.delete(actor);
      else bladeHit(actor, armed ? 2.8 : 1, modifiers, player.x);
    }
    if (armed && hits.size && state.coating) {
      state.coating = '';
      save();
    }
  }

  function throwSword() {
    if (!state.sword) return melee();
    if (swordInFlight || player.strike) return;
    const mods = bladeEffects();
    const color = effects[mods.at(-1)].color;
    player.strike = (mods.includes('haste')||mods.includes('fury')||wearing('fury')||player.fury) ? .35 : .45;
    if (mods.includes('beam')) {
      let end = Math.max(8, Math.min(blocked() && player.x < wall.x && player.direction > 0 ? wall.x : area.width - 8, player.x + player.direction * 204));
      const y = player.y - 17;
      const stop=physics.trace(player.x,y,end,y);
      if(stop)end=stop.x;
      for (const actor of fight.actors) {
        if (actor.hp && (actor.x - player.x) * player.direction > 0 && (end - actor.x) * player.direction >= 0 && Math.abs(actor.y - actor.size - y) < 10 + actor.size) {
          bladeHit(actor, 3.2, mods, player.x);
        }
      }
      projectiles.push({ kind: 'beam', x: player.x, y, end, life: .20, color });
    }
    if (!mods.includes('beam') || mods.includes('split')) {
      const split = mods.includes('split');
      for (const angle of split ? [-25, 30] : [0]) {
        projectiles.push({ kind: 'sword', origin:player.x, x: player.x + player.direction * 9, y: player.y - 18, vx: 253 * player.direction,
          vy: (player.grounded ? -88 : -24) + angle - (mods.includes('leap') ? 45 : 0),
          life: mods.includes('ricochet') ? 4.1 : 1.45, color, mods, split, trail: [], touched: new Set(), bounces: 0 });
      }
      swordInFlight = true;
    }
    state.coating = '';
    save();
    updateHud();
  }

  function loadFactor() {
    const bottle=state.inventory[state.active]?catalog[state.active]:null;
    return Math.min(.13,(state.sword ? .04 : 0)+(state.armor ? .045 : 0)+(state.armorCoating?.remaining ? .015 : 0)
      +(bottle?Math.min(.03,.008*Alchemy.properties(bottle).density):0));
  }
  function breakRock(x,y,radius,tool=false,shaft=false) {
    const cut=objects.sever(x,y,radius);
    const count= cut&&tool ? 0 : area.strata.carve(x,y,radius,physics,objects,shaft);
    if(!cut&&!count)return false;
    lightCache=null;
    burst(x,y,area.highlight,Math.min(18,count+5));
    sound.play(cut?'metal':'rock',x,player.x,.43);
    save();
    return true;
  }
  function aim() {
    const up=keys.has('KeyW')||keys.has('ArrowUp'), down=keys.has('KeyS')||keys.has('ArrowDown');
    const horizontal=keys.has('KeyA')||keys.has('KeyD')||keys.has('ArrowLeft')||keys.has('ArrowRight');
    const x=player.x+player.direction*(up||down?horizontal?12:0:16);
    const y=player.y+(down?7:up?-28:-10);
    return {x,y,shaft:(up||down)&&!horizontal};
  }
  function dig(target){
    if(player.toolRest>0)return;
    const {x,y,shaft}=target;
    player.digX=x;player.digY=y;player.toolRest=.24;
    physics.shatter(x,y,1.9);
    if(!breakRock(x,y,17,true,shaft))sound.play('metal',x,player.x,.16);
  }
  function steamLift(dt) {
    const lift=area.piston;
    if(!lift)return;
    const p=physics.pressureAt(1140,240);
    const old=lift.y;
    area.gauge=p;
    lift.y+=Math.max(-46*dt,Math.min(46*dt,198-Math.min(91,p*120)-lift.y));
    if(Math.abs(lift.y-old)<.0001)return;
    if(player.grounded&&Math.abs(player.y-old)<2&&player.x>=lift.x&&player.x<=lift.x+lift.w)player.y=lift.y;
    physics.updateGeometry(lift);
    lighting.updateGeometry(lift);
    objects.updateGeometry(lift);
  }

  function jump(){
    if(player.climbing||player.hanging)player.gripRest=.28;
    player.hanging=player.climbing=false;
    player.vy=-288*(1-loadFactor()*.55)*(player.leap?1.17:wearing('leap')?1.10:1);
    player.grounded=false;
    sound.play('jump',undefined,0,.24);
  }
  function handle(key, repeated = false) {
    if (key === 'KeyP' || key === 'Escape') {
      if (!repeated) togglePause();
      return;
    }
    sound.unlock();
    if (key !== 'KeyM') music.unlock();
    if (panel.open) return;
    keys.add(key);
    if (repeated) return;
    if(key==='KeyG'){
      player.aim=aim();player.aimTime=.05;player.directionKey=null;
    }
    const vertical=['KeyW','ArrowUp','KeyS','ArrowDown'].includes(key);
    if(vertical&&player.aim)player.aim=aim();
    if(vertical&&player.grounded&&!player.aim&&!keys.has('KeyG')){
      player.directionKey=key;player.directionTime=.05;
    }
    if(key==='Space')player.directionKey=null;
    if(key==='Space'&&player.swimming) {
      player.stroke=.23;
      player.vy=-163;
    } else if(key==='Space'&&(player.grounded||player.climbing||player.hanging))jump();
    if (['ShiftLeft', 'ShiftRight'].includes(key) && !player.dashRest) {
      player.dash = wearing('ricochet') ? .22 : .16;
      player.dashRest = .95;
    }
    if (key === 'KeyX') melee();
    if (key === 'KeyE') interactable()?.action();
    if (key === 'KeyQ') usePotion();
    if (key === 'KeyT') {
      const result=objects.hook(player);
      if (result==='released') tell('Трос отпущен.');
      else if(result==='hooked') { sound.play('metal',undefined,0,.32); tell('Трос натянут. Отойди, чтобы потянуть груз · T отпустить.'); }
      else tell('Подойди ближе. Между рукой и грузом нужен свободный путь.');
    }
    if (key === 'KeyR') collectSample();
    if (key === 'KeyF') throwSword();
    if (key === 'Digit1') openDialog('potions');
    if (key === 'KeyJ') openDialog('journal');
    if (key === 'KeyM') toggleMusic();
    if (key === 'Equal' || key === 'NumpadAdd')viewCamera.adjust(1.13);
    if (key === 'Minus' || key === 'NumpadSubtract')viewCamera.adjust(1/1.13);
    if (key === 'Digit0' || key === 'Numpad0')viewCamera.reset();
  }

  function toggleMusic() {
    state.music = music.toggle();
    preferences.musicEnabled=state.music;savePreferences();
    updateHud();
  }

  window.addEventListener('keydown', event => {
    if (event.code === 'KeyP' && !['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName)
      || event.code === 'Escape' && !panel.open) {
      event.preventDefault();
      handle(event.code,event.repeat);
      return;
    }
    if (panel.open || event.target.closest?.('button') && event.code === 'Space') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    handle(event.code, event.repeat);
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur',()=>{keys.clear();player.aim=null;player.directionKey=null;});
  $('close').addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => {
    if (panel.open) return;
    stopAudioPreview();
    sound.pause(false); music.pause(false);
    canvas.focus({ preventScroll: true });
  });
  $('pause').addEventListener('click',togglePause);
  $('journal').addEventListener('click', () => openDialog('journal'));
  $('music').addEventListener('click', toggleMusic);
  $('potion').addEventListener('click', () => openDialog('potions'));
  $('sword').addEventListener('click', throwSword);
  for(const [id,factor] of [['zoom-out',1/1.13],['zoom-in',1.13],['zoom-reset',0]]){
    $(id).addEventListener('click',event=>{
      if(factor)viewCamera.adjust(factor);else viewCamera.reset();
      if(event?.detail>0)canvas.focus({preventScroll:true});
    });
  }
  canvas.addEventListener('wheel',event=>{
    if(panel.open)return;
    event.preventDefault();
    viewCamera.adjust(Math.exp(-Math.max(-120,Math.min(120,event.deltaY))*.0014));
  },{passive:false});
  let pinchSpan=0;
  for(const name of ['touchstart','touchmove','touchend','touchcancel'])canvas.addEventListener(name,event=>{
    if(panel.open||event.touches.length!==2){pinchSpan=0;return;}
    event.preventDefault();
    const [a,b]=event.touches, span=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    if(pinchSpan>0&&span>0)viewCamera.adjust(span/pinchSpan);
    pinchSpan=span;
  },{passive:false});
  for (const control of document.querySelectorAll('[data-key]')) {
    const key = control.dataset.key;
    control.addEventListener('pointerdown', event => {
      event.preventDefault();
      control.setPointerCapture(event.pointerId);
      handle(key);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) control.addEventListener(event, () => keys.delete(key));
    control.addEventListener('click', event => {
      if (event.detail === 0) { handle(key); keys.delete(key); }
    });
  }

  function updatePlayer(dt) {
    if(state.armorCoating?.remaining>0){state.armorCoating.remaining=Math.max(0,state.armorCoating.remaining-dt);if(!state.armorCoating.remaining){state.armorCoating=null;save();}}
    player.load=loadFactor();
    for(const k of ['gripRest','toolRest','stroke'])player[k]=Math.max(0,(player[k]||0)-dt);
    const mining=keys.has('KeyG')||Boolean(player.aim);
    if(player.directionKey&&(player.directionTime-=dt)<=1e-8){
      if(player.grounded&&!mining){
        if(['KeyW','ArrowUp'].includes(player.directionKey))jump();
        else if(player.y<Adventure.groundAt(area,player.x)){
          player.drop=.27;player.vy=34;player.grounded=false;
        }
      }
      player.directionKey=null;
    }
    const up=!mining&&(keys.has('KeyW')||keys.has('ArrowUp'));
    const down=!mining&&(keys.has('KeyS')||keys.has('ArrowDown'));
    const walking = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    if (walking && !player.dash) player.direction = walking;
    if(mining){
      if(keys.has('KeyG')&&(!player.aim||keys.has('KeyW')||keys.has('ArrowUp')||keys.has('KeyS')||keys.has('ArrowDown')))player.aim=aim();
      if((player.aimTime-=dt)<=1e-8&&player.aim){
        dig(player.aim);player.aim=null;
      }
    }
    const wasSwimming=player.swimming;
    const dragging=physics.submerged(player.x,player.y-4);
    if(walking&&(player.grounded||dragging)&&!objects.line())objects.push(player,walking);
    player.swimming=dragging&&physics.submerged(player.x,player.y-(wasSwimming?7:13));
    if(!wasSwimming&&player.swimming&&Math.abs(player.vy)>79){
      physics.flow.splash(player.x,player.y-10,player.vy);
      sound.play('water',player.x,player.x,.31);
    }
    const carrying = mission?.carrying;
    const speed = (carrying ? 136 : 147) * (player.haste ? 1.18 : wearing('haste') ? 1.10 : 1) * (player.slow ? .68 : 1) * (player.swimming ? .84 : dragging ? .89 : 1)*(1-player.load);
    const localZone=Campaign.zoneAt(area,player.x,player.y);
    const priorSpeed = player.vx;
    player.vx = (player.dash ? player.direction * 270 : walking * speed)+(player.shove||0);
    player.shove=(player.shove||0)*Math.exp(-dt*9);
    const aboard=player.grounded && objects.raftSupport(player.x,player.y,player.y+1);
    if(localZone?.kind==='draft'||localZone?.kind==='current'&&!aboard) player.vx+=localZone.strength;
    if (area.chapter === 1 && player.grounded && !wearing('frost') && !player.dash && Math.abs(priorSpeed - player.vx) > 3) {
      player.vx = priorSpeed + (player.vx - priorSpeed) * Math.min(1, dt * 10);
    }
    const slippery=physics.contact(player.x,player.y).find(c=>c.type==='ice'||c.type==='liquid');
    if(slippery && player.grounded && !wearing('sticky') && !player.dash){
      const friction=slippery.type==='ice'?.1:Alchemy.properties(catalog[slippery.id]).friction;
      player.vx=priorSpeed*(1-friction)+player.vx*friction;
    }
    let nextX = Math.max(13, Math.min(area.width - 13, player.x + player.vx * dt));
    const bodyHeight=22,footRadius=5,stepHeight=6;
    if (Adventure.inside(area.rock,nextX,player.y-bodyHeight,player.y-2,5)) nextX=player.x;
    const side=nextX+Math.sign(player.vx)*5;
    const obstacle=physics.wallAt(side,player.y);
    if(obstacle&&obstacle.type!=='sand'&&!physics.wallAt(player.x+Math.sign(player.vx)*5,player.y))nextX=player.x;
    if(objects.blocks(side,player.y)&&!objects.blocks(player.x,player.y))nextX=player.x;
    if (blocked() && player.y > wall.y) {
      if (player.x <= wall.x - 7) nextX = Math.min(nextX, wall.x - 7);
      if (player.x >= wall.x + wall.w + 7) nextX = Math.max(nextX, wall.x + wall.w + 7);
    }
    // Sample the whole boot, including during a dash. Loose grains can
    // settle under a stationary player, so check even without input.
    const currentSand=physics.sandSurface(player.x,player.y-bodyHeight,player.y,footRadius);
    let slope=nextX===player.x?currentSand:physics.sandSurface(nextX,player.y-bodyHeight,player.y,footRadius);
    const followSand=walking&&player.grounded&&!player.dash&&currentSand===player.y;
    let stepY=player.y;
    if(slope!==null&&slope<player.y) {
      if((currentSand===null||slope<=currentSand)&&(!player.grounded||player.y-slope>stepHeight)) {
        nextX=player.x;
        slope=currentSand;
      }
      if(slope!==null&&slope<player.y&&player.vy>=0) {
        // An avalanche can raise the bed faster than one walking step.
        // Recover gradually, without lifting the player through a ceiling.
        if(!Adventure.inside(area.rock,nextX,slope-bodyHeight,player.y-2,footRadius)
          && !physics.wallAt(nextX,slope,bodyHeight) && !objects.blocks(nextX,slope))
          stepY=Math.max(slope,player.y-stepHeight);
        else if(currentSand===null||slope<currentSand)nextX=player.x;
      }
    }
    const ahead=player.x+player.direction*8;
    const tall=Adventure.groundAt(area,ahead);
    const wallHere=player.y>tall+5 || Adventure.inside(area.rock,ahead,player.y-18,player.y-2)
      ||physics.wallAt(ahead,player.y);
    const reach=area.platforms.find(b=>ahead>=b.x&&ahead<b.x+b.w&&player.y-b.y>=12&&player.y-b.y<=23
      && !Adventure.inside(area.rock,ahead,b.y-21,b.y-1,4));
    const overhead=objects.underside(player.x,player.y-bodyHeight,player.y-bodyHeight-27);
    const handhold=overhead===null&&objects.raftSupport(ahead,player.y-27,player.y-7);
    const grip=!player.drop&&!player.gripRest&&!player.dash&&!down&&!mining;
    if(!player.hanging&&up&&grip&&reach&&!player.grounded&&player.vy>=0)player.grip=.16;
    player.hanging=Boolean(grip&&reach&&!player.swimming&&(player.hanging||player.grip>0));
    if(player.hanging) {
      player.grip=Math.max(0,player.grip-dt);
      if(up&&!player.grip)player.hanging=false;
    } else player.grip=0;
    player.climbing=Boolean(grip&&up&&!player.hanging&&(wallHere||reach||handhold));
    const ledge=reach||handhold;
    if(player.climbing&&ledge&&overhead===null&&!objects.blocks(ahead,ledge.y)&&!physics.wallAt(ahead,ledge.y)&&!Adventure.inside(area.rock,ahead,ledge.y-21,ledge.y-1,4)) {
      player.x=Math.max(13,Math.min(area.width-13,ahead));
      player.y=ledge.y;
      player.vy=0;player.climbing=false;
    } else if(!player.hanging&&!player.climbing && player.y <= Adventure.groundAt(area, nextX) + (area.strata.nearCut(player.x)||area.strata.nearCut(nextX)?9:28)) {
      player.x=nextX;
      player.y=stepY;
    }
    player.vy += 530 * area.gravity * (localZone?.kind==='gravity' ? localZone.strength/100 : 1) * dt;
    if(wearing('gravity'))player.vy=Math.min(145,player.vy);
    const lift=mission?.wind?.(player.x,player.y)??0;
    if(lift)player.vy=Math.max(-275,player.vy-lift*dt);
    if(player.swimming) {
      const surfacing=physics.submerged(player.x,player.y-14);
      const target=player.stroke?-150:down?90:up?-140:(surfacing?-70:-21)+player.load*48;
      player.vy+=(target-player.vy)*Math.min(1,dt*11);
    }
    if(wasSwimming&&!player.swimming&&up&&player.vy<0&&!player.climbing)player.vy=Math.min(player.vy,-183);
    if(player.hanging)player.vy=0;
    if(player.climbing)player.vy=-84*(1-player.load);
    let nextY = player.y + player.vy * dt;
    if(followSand&&nextY>=player.y) {
      const lower=physics.sandSurface(player.x,player.y,player.y+stepHeight,footRadius);
      if(lower!==null)nextY=Math.max(nextY,lower);
    }
    let ceiling=Adventure.ceilingAt(area,player.x,player.y-bodyHeight,nextY-bodyHeight,5);
    const hull=objects.underside(player.x,player.y-bodyHeight,nextY-bodyHeight);
    if(hull!==null)ceiling=Math.max(ceiling??-Infinity,hull);
    if(nextY<player.y)for(const dx of [-5,0,5]){
      const head=player.y-bodyHeight;
      const cap=physics.trace(player.x+dx,head,player.x+dx,nextY-bodyHeight);
      if(cap?.hit.type)ceiling=Math.max(ceiling??-Infinity,cap.y);
    }
    if (ceiling!==null) { nextY=ceiling+bodyHeight;player.vy=0; }
    let floor = area.platforms.find(item => (!player.drop || item.grade || item.solidRock || item.h >= 65) && player.x >= item.x && player.x < item.x + item.w && player.y <= item.y && nextY >= item.y);
    const raisedGround = Adventure.groundAt(area, player.x);
    if (!floor && player.y > raisedGround && player.y - raisedGround <= 28 && player.vy >= 0) floor = { y: raisedGround };
    const materialFloor = physics.surface(player.x, player.y, nextY,footRadius);
    if (materialFloor !== null && (!floor || materialFloor < floor.y)) floor = { y: materialFloor };
    const raft=objects.raftSupport(player.x,player.y,nextY);
    if(raft&&(!floor||raft.y<floor.y)){floor=raft;player.x+=raft.dx;}
    player.y = floor ? floor.y : nextY;
    player.grounded = Boolean(floor);
    if(floor&&materialFloor===floor.y&&walking&&physics.sandSurface(player.x,floor.y,floor.y,footRadius)!==null){
      if(Math.floor(elapsed*12)!==Math.floor((elapsed-dt)*12)){
        particles.push({x:player.x-walking*4,y:floor.y-1,vx:-walking*23,vy:-19,life:.27,color:'#edc58b'});
      }
    }
    const cushion=['float','crate','bridge'].includes(floor?.kind)?(1-.55*floor.wet):1;
    const impact = (player.vy-(floor?.vy||0))*cushion;
    if(floor) {
      player.vy=0;
      if(impact>397-player.load*185&&!dragging&&!player.swimming) {
        hurt('impact');
        physics.shatter(player.x,player.y,1.3);
        burst(player.x,player.y-2,area.highlight,7);
      }
    }
    const support = physics.contact(player.x,player.y).find(c=>['ice','metal','wood','plant'].includes(c.type));
    if (materialFloor !== null && support && impact>120) {
      const properties=Alchemy.properties(catalog[support.id]);
      if(properties.elasticity>.5) { player.vy=-Math.min(180,impact*properties.elasticity); player.grounded=false; }
    }
    for (const c of physics.contact(player.x, player.y - 5)) {
      const p=Alchemy.properties(catalog[c.id]);
      if (c.temperature>100) hurt('fire');
      if (c.charge>1) hurt('shock');
      if (c.activated && c.type==='liquid' && p.acidity>.5 && c.health>0) hurt('acid');
      if(MaterialWorld.fluid(c.type)&&player.vy>0&&!player.swimming&&dragging)player.vy*=.975;
      if (p.adhesion>.5 && c.type==='liquid') player.slow = Math.max(player.slow,.2);
    }
    for (const key of ['hurt', 'light', 'guard', 'slow', 'haste', 'leap', 'fury', 'dash', 'dashRest', 'drop', 'strike', 'armorRest']) {
      player[key] = Math.max(0, player[key] - dt);
    }
    for(const effect of Object.keys(potionGlow)) {
      potionGlow[effect]-=dt;
      if(potionGlow[effect]<=0)delete potionGlow[effect];
    }
    if (keys.has('KeyX')) melee();
    if (wearing('light') || player.light) for (const actor of fight.closeTo(player.x, player.y - 12, 46)) {
      if (actor.veil) actor.reveal = Math.max(actor.reveal, .35);
    }
    if (player.y >= raisedGround - 10 && area.hazard.some(x => Math.abs(player.x - x) < 13)) hurt(area.chapter === 5 ? 'fire' : area.chapter === 2 ? 'venom' : 'impact');
    if (mission?.hot ? mission.hot(player.x,player.y) : Adventure.inside(area.lava,player.x,player.y-17,player.y)) hurt('fire');
    for (const zone of field) {
      if(Math.hypot(player.x-zone.x,player.y-12-zone.y)>=zone.radius+7||physics.trace(zone.x,zone.y,player.x,player.y-12))continue;
      const mods=zone.mods||[zone.effect];
      if(mods.includes('fire'))hurt('fire');
      if(mods.includes('venom'))hurt('venom');
      if(mods.includes('heal') && player.hp<5 && !zone.entered) {
        zone.entered=true;
        player.hp++;
        updateHud();
      }
      if(mods.includes('guard'))player.guard=Math.max(player.guard,3*(zone.dose??1));
    }
  }

  function updateEffects(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const shot = projectiles[i];
      shot.life -= dt;
      if (shot.kind === 'beam') {
        if (shot.life <= 0) projectiles.splice(i, 1);
        continue;
      }
      const before = shot.y;
      const previousX = shot.x;
      shot.vy += (shot.kind === 'sword' ? 245 : 470) * area.gravity * dt;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      const stop=physics.trace(shot.origin??previousX,before,shot.x,shot.y);
      delete shot.origin;
      if(stop){
        shot.x=stop.x;shot.y=stop.y;
        if(stop.hit.body)objects.strike(stop.px,stop.py,shot.vx,shot.vy);
      }
      const side=shot.x<8||shot.x>area.width-8;
      const collided=side||Boolean(stop);
      if (shot.kind==='potion'&&(collided||shot.life<=0||fight.closeTo(shot.x,shot.y,7).length)){
        sound.play('flask-break',shot.x,player.x,.62);
        projectiles.splice(i,1);
        splash(shot.x,shot.y,shot.effect,shot.color,shot.id,1,collided||fight.closeTo(shot.x,shot.y,7).length>0);
        save();
      } else if (shot.kind === 'sword') {
        for (const actor of fight.closeTo(shot.x, shot.y, 8)) {
          if (shot.touched.has(actor)||physics.trace(shot.x,shot.y,actor.x,actor.y-actor.size*.65)) continue;
          shot.touched.add(actor);
          bladeHit(actor, shot.split ? 2 : 3.5, shot.mods, previousX, shot.bounces > 0);
        }
        if(collided){
          if (shot.mods.includes('ricochet')) {
            if(stop?.vertical)shot.vy=-Math.sign(shot.vy)*Math.max(76,Math.abs(shot.vy)*.83);
            else {shot.x=stop?.x??previousX;shot.vx*=-1;}
            shot.bounces++;
            sound.play('ricochet',shot.x,player.x,.4);
            shot.touched.clear();
          } else shot.life = 0;
          if (shot.mods.includes('fire')) splash(shot.x, shot.y, 'fire', effects.fire.color);
          else burst(shot.x, shot.y, shot.color, 9);
        }
        shot.trail.push({ x: shot.x, y: shot.y });
        if (shot.trail.length > 13) shot.trail.shift();
        if (shot.life <= 0) projectiles.splice(i, 1);
      }
    }
    if (swordInFlight && !projectiles.some(item => item.kind === 'sword')) {
      swordInFlight = false;
      updateHud();
    }
    updateParticles(dt);
    updateZones(dt);
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const particle = particles[i];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 110 * dt;
      if (particle.life < 0) particles.splice(i, 1);
    }
  }
  function updateZones(dt) {
    for (let i = field.length - 1; i >= 0; i--) {
      const zone = field[i];
      zone.life -= dt;
      if (zone.life < 0) { field.splice(i, 1); continue; }
      for (const actor of fight.closeTo(zone.x, zone.y, zone.radius || 21)) {
        if (zone.touched.has(actor)||physics.trace(zone.x,zone.y,actor.x,actor.y-actor.size*.65)) continue;
        zone.touched.add(actor);
        const mods=zone.mods||[zone.effect];
        const harmful=mods.some(e=>!['water','heal'].includes(e));
        fight.hit(actor,harmful?1.25*(zone.potency||1):0,mods,{from:zone.x,dose:zone.dose??1});
      }
    }
  }

  let last = performance.now();
  let lastArea = '';
  function resizeCanvas() {
    const view = canvas.getBoundingClientRect();
    if (view.height) canvas.width = Math.max(245, Math.min(1120, Math.round(360 * view.width / view.height)));
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  const fixedStep=1/60;
  function simulate(dt) {
      elapsed+=dt;
      lightCache=previewCache=null;
      physics.update(dt);
      if(area.experiment)steamLift(dt);
      if(area.strata.necks.size) {
        const weak=area.strata.stress(dt,player,fight.actors,n=>{
          sound.play('rumble',n.x,player.x,.22);
          burst(n.x,n.y,area.highlight,4);
        });
        if(weak)breakRock(weak.x,weak.y,5);
      }
      AlchemyFX.update(dt);
      const previous = {x:player.x,y:player.y};
      updatePlayer(dt);
      objects.update(dt,player,false,hurt,physics,undefined,fight.actors);
      sound.footsteps(elapsed,player,physics.contact(player.x,player.y-5).some(c=>MaterialWorld.fluid(c.type)));
      updateEffects(dt);
      fight.tick(player, dt, elapsed);
      Adventure.collidePlayer(area,fight.actors,player,previous,()=>hurt('impact',true),x=>{
        const withinRoots=blocked()&&x>wall.x-7&&x<wall.x+wall.w+7;
        return !withinRoots && Adventure.groundAt(area,x)>=player.y-2 && !physics.wallAt(x,player.y) && !Adventure.inside(area.rock,x,player.y-22,player.y-2,5);
      });
      mission?.update(dt,fight.actors);
      if (mission) {
        const objective=$('objective');
        const text=objectiveText();
        if (objective.textContent!==text) objective.textContent=text;
      }
      const phaseBoss=fight.actors.find(actor=>actor.boss && actor.hp>0 && actor.hp<actor.maxHp*.5);
      if (phaseBoss && lastPhase!==phaseBoss.key) {
        lastPhase=phaseBoss.key;
        sound.enemy(phaseBoss,'phase',player.x);
      }
      for (const actor of fight.actors) if (actor.hp) {
        actor.materialRest = Math.max(0, (actor.materialRest || 0)-dt);
        if (!actor.materialRest) {
          const contacts=physics.contact(actor.x,actor.y-5);
          const hot=contacts.find(c=>c.temperature>100), cold=contacts.find(c=>c.type==='ice'), charged=contacts.find(c=>c.charge>1);
          const doses=new Map();
          const expose=(effect,cell)=>doses.set(effect,Math.max(doses.get(effect)||0,cell.dose??1));
          if(hot)expose('fire',hot);
          if(cold)expose('frost',cold);
          if(charged) {
            expose('shock',charged);
            charged.charge=Math.max(0,charged.charge-1);
          }
          for(const cell of contacts) {
            if(!cell.activated || cell.type!=='liquid')continue;
            const material=catalog[cell.id];
            for(const effect of material.effects||[material.effect]) {
              if(!effect || ['water','shock','fire'].includes(effect))continue;
              if(effect==='frost' && cell.cold<=0)continue;
              if(effect==='acid' && cell.health<=0)continue;
              if(effect==='heal' && cell.life<=0)continue;
              if((effect==='light'||effect==='beam') && cell.glow<=0)continue;
              expose(effect,cell);
            }
          }
          if(doses.size) {
            // Contact damage occurs once. Overlapping doses refresh only the strongest status.
            const damage=Math.max(0,...[...doses].map(([effect,dose])=>effect==='heal'?0:dose))*.25;
            for(const dose of new Set(doses.values())) {
              const mods=[...doses.keys()].filter(effect=>doses.get(effect)===dose);
              fight.hit(actor,0,mods,{from:actor.x,dose});
            }
            if(damage)fight.hit(actor,damage,[],{from:actor.x});
            actor.materialRest=.7;
          }
          if(actor.boss && actor.rushing) {
            physics.shatter(actor.x,actor.y,1);
            if(!(actor.breakAfter>elapsed)){
              actor.breakAfter=elapsed+.65;
              breakRock(actor.x+actor.dir*actor.size,actor.y-5,13);
            }
          }
        }
      }
      if (!player.hp || player.y > 365) {
        const loss=mission?.fail?.();
        potionGlow={};
        Object.assign(player, { hp: 5, hurt: 1.2, guard: 0, slow: 0, light: 0, haste: 0, leap: 0, fury: 0, shove:0 });
        enterArea(area.index);
        tell(loss||'Алхимик очнулся у входа. Книги и сумка при нём.');
      }
  }
  function tick(now) {
    const dt=Math.max(0,Math.min(.25,(now-last)/1000));
    last=now;
    if(!panel.open) {
      stepTime+=dt;
      simulating=true;
      while(stepTime+1e-8>=fixedStep) {
        stepTime-=fixedStep;
        simulate(fixedStep);
      }
      simulating=false;
      if(saveRequested)save();
      const context = interactable();
      $('context').hidden = !context;
      if (context) $('context').textContent = `E · ${context.label}`;
    } else if(dialogMode==='brew') {
      elapsed+=dt;
      AlchemyFX.update(dt);
      updateParticles(dt);
    }
    if (elapsed >= noticeUntil) $('notice').classList.remove('visible');
    const region = area.id;
    if (lastArea !== region) {
      lastArea = region;
      updateHud();
    }
    const boss = fight.actors.find(actor => actor.boss && actor.hp > 0 && Math.abs(actor.x - player.x) < 168);
    $('boss').hidden = !boss;
    if (boss) {
      $('boss-name').textContent = boss.name;
      $('boss-hp').max = boss.maxHp;
      $('boss-hp').value = boss.hp;
    }
    const brewing = panel.open && dialogMode === 'brew' && liveBrew;
    const compact = canvas.getBoundingClientRect().width <= 760;
    const rise = brewing ? (compact ? 94 : 70) : 0;
    const frame=viewCamera.frame(player,canvas.width,canvas.height,area.width,dt);
    const zoomLabel=Math.round(frame.scale*100)+'%';
    const zoomReset=$('zoom-reset');
    if(zoomReset.textContent!==zoomLabel)zoomReset.textContent=zoomLabel;
    const view=brewing ? {x:selectedBench.x-canvas.width*(compact?.44:.42),y:rise,w:canvas.width,scale:1} : frame;
    const sceneCamera=view.x;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle='#100b1f';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.save();
    ctx.scale(view.scale,view.scale);ctx.translate(0,-view.y);
    draw({ player, camera: sceneCamera, viewportWidth:view.w, elapsed, brewing: brewing ? { ...liveBrew, pour: kettlePour, reaction: Math.max(0, brewFlashUntil - elapsed) } : null, particles, field, projectiles, barrier: blocked(), actors: fight.actors, missiles: fight.missiles,
      exitOpen: levelDone(), trapPoses:objects.poses(false), moving:objects.props(), plates:objects.plates, tether:objects.line(), anchor:brewing?null:objects.anchor(player), missionNpc:mission?.npcAt?.(),
      missionItems:mission?.features?.(view.x,view.x+view.w) ?? area.sites, missionBridges:mission?.bridges, missionEffects:mission?.effects });
    const dark=area.darkness?.some(zone=>zone.x<view.x+view.w && zone.x+zone.w>view.x);
    const enabled=preferences.gpu&&view.scale===1&&!dark;
    const accents=physics.render(ctx,sceneCamera,view.w,elapsed,enabled&&gpu.ready?gpu.capacity:0);
    const usingGPU=gpu.render(sceneCamera,rise,AlchemyFX.motes,enabled,accents);
    AlchemyFX.render(ctx,sceneCamera,view.w,elapsed,player,field,catalog[state.coating] || base[`charm-${state.blade}`],usingGPU);
    if (brewing) sound.kettle(elapsed,heat,stir);
    if (brewing && liveBrew.sample?.changed.length) AlchemyFX.worldPreview(ctx, sceneCamera, elapsed, selectedBench, liveBrew.sample);
    ctx.restore();
    if (!brewing&&dark) {
      const visible=sceneLights().filter(source=>source.x+source.radius>=view.x && source.x-source.radius<=view.x+view.w);
      lighting.render(ctx,view,visible.slice(0,20));
    }
    requestAnimationFrame(tick);
  }
  window.addEventListener('pagehide',()=>save());
  document.addEventListener?.('visibilitychange',()=>{
    last=performance.now();
    if(document.hidden){keys.clear();player.aim=null;player.directionKey=null;save();}
  });
  enterArea(Number.isInteger(state.level) && state.level >= 0 && state.level < Campaign.size ? state.level : 0);
  requestAnimationFrame(tick);
})();
