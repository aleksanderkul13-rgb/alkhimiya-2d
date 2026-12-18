(() => {
  'use strict';
  const key = 'tigel-glubin-v1';
  const backupKey = key + '-backup';
  const selectionKey = key + '-selection';
  const damagedKey = key + '-damaged';
  const conflictKey = key + '-conflict';
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  const parse = raw => {
    try {
      const data = JSON.parse(raw);
      return record(data) ? data : null;
    } catch { return null; }
  };

  function normalize(data, defaults, getBackup=()=>null) {
    let backup;
    function previousSection(field) {
      if(backup===undefined)backup=getBackup();
      return backup && backup.campaignVersion===data.campaignVersion ? backup[field] : null;
    }
    const state = {...defaults, ...data};
    let repaired = false;
    function reset(target, name, fallback) {
      target[name] = fallback;
      repaired = true;
    }
    for (const field of ['inventory','created','levels','completed','books','bosses','cleared','weaknesses','materials','observations']) {
      if (state[field] === undefined) state[field] = {};
      else if (!record(state[field])) {
        const previous=previousSection(field);
        reset(state,field,record(previous)?previous:{});
      }
    }
    for (const field of ['gathered','log','pendingThrows']) {
      if (state[field] === undefined) state[field] = [];
      else if (!Array.isArray(state[field])) {
        const previous=field!=='pendingThrows' && previousSection(field);
        reset(state,field,Array.isArray(previous)?previous:[]);
      }
    }
    for (const [id, item] of Object.entries(state.created)) {
      if (!record(item) || typeof item.name !== 'string' || typeof item.color !== 'string' ||
          !Array.isArray(item.traits) || item.traits.length !== 4 || !item.traits.every(Number.isFinite) ||
          Object.hasOwn(Alchemy.base,id)) {
        delete state.created[id];
        repaired = true;
        continue;
      }
      if (item.physical) {
        const profile = Alchemy.properties();
        for (const [name,value] of Object.entries(item.physical)) {
          if (Object.hasOwn(profile,name) && Number.isFinite(value)) profile[name]=value;
          else repaired=true;
        }
        profile.heatCapacity = Math.max(.1,profile.heatCapacity);
        profile.boiling = Math.max(profile.boiling,profile.melting + 1);
        item.physical = profile;
      }
      if (item.effects && (!Array.isArray(item.effects) || item.effects.some(e=>typeof e!=='string'||!Object.hasOwn(Alchemy.effects,e)))) {
        reset(item,'effects',Object.hasOwn(Alchemy.effects,item.effect)?[item.effect]:[]);
      }
      if (item.classes && !Array.isArray(item.classes)) reset(item,'classes',[]);
      for(const field of ['potency','radius','duration','glow','storedCharge','trigger']) {
        if(item[field]!==undefined && !Number.isFinite(item[field]))reset(item,field,undefined);
      }
      if (item.effect && !Object.hasOwn(Alchemy.effects,item.effect)) reset(item,'effect',undefined);
    }
    const catalog = {...Alchemy.base, ...state.created};
    const known = id => typeof id === 'string' && Object.hasOwn(catalog,id);
    for (const [id, count] of Object.entries(state.inventory)) {
      if (known(id) && Number.isSafeInteger(count) && count>=0) continue;
      delete state.inventory[id];
      repaired = true;
    }
    // A thrown flask is reserved until impact. Loading cancels just that reservation.
    for (const id of state.pendingThrows) {
      if (known(id)) state.inventory[id]=(state.inventory[id] || 0)+1;
    }
    state.pendingThrows=[];
    if(!['Бросить','Выпить','Разлить','Распылить','Нанести на меч','Нанести на броню'].includes(state.mode))reset(state,'mode','Бросить');
    if (!known(state.active) || !state.inventory[state.active] || !catalog[state.active]?.effect) {
      if(state.active && !known(state.active))repaired=true;
      state.active=Object.keys(state.inventory).find(id=>state.inventory[id]>0&&catalog[id].effect)||'';
    }
    if (state.coating && !known(state.coating)) reset(state,'coating','');
    if (state.armorCoating && (!known(state.armorCoating.id) || !Number.isFinite(state.armorCoating.remaining))) reset(state,'armorCoating',null);
    if (!Object.hasOwn(Alchemy.effects,state.blade)) reset(state,'blade','ricochet');
    if (state.armor && !Object.hasOwn(Alchemy.effects,state.armor)) reset(state,'armor','');
    if (!Number.isInteger(state.unlocked)) reset(state,'unlocked',0);
    if (state.level!=null && (!Number.isInteger(state.level)||state.level<0)) reset(state,'level',0);
    if (state.campaignVersion===2 && state.level>=Campaign.size) reset(state,'level',0);
    if (!Number.isInteger(state.trip) || state.trip<1) reset(state,'trip',1);
    state.log=state.log.filter(entry=>{
      if (!record(entry) || !known(entry.id) || !Number.isInteger(entry.time) || !Number.isInteger(entry.heat) ||
          !Alchemy.timeLabels[entry.time] || !Alchemy.heatLabels[entry.heat]) {
        repaired=true;
        return false;
      }
      const f=entry.formula;
      if (f && (!Array.isArray(f.sequence) || f.sequence.length<2 || f.sequence.length>6 ||
          !f.sequence.every(known) || !Number.isInteger(f.time) || !Number.isInteger(f.heat) ||
          !Alchemy.timeLabels[f.time] || !Alchemy.heatLabels[f.heat] ||
          (f.recipe!=null && !Object.hasOwn(Alchemy.effects,f.recipe)) ||
          [f.stir,f.process,f.trigger].some(n=>n!=null && !Number.isInteger(n))))reset(entry,'formula',null);
      return true;
    });
    for (const [id,notes] of Object.entries(state.observations)) {
      if (!Array.isArray(notes)) reset(state.observations,id,[]);
      else if(notes.some(note=>typeof note!=='string'))reset(state.observations,id,notes.filter(note=>typeof note==='string'));
    }
    for (const [id,track] of Object.entries(state.levels)) {
      if (!record(track)) {delete state.levels[id]; repaired=true; continue;}
      for (const field of ['kills','spentTraps','objectPositions']) {
        if (!record(track[field])) track[field]={};
      }
      for (const [body,pos] of Object.entries(track.objectPositions)) {
        if (!Number.isFinite(pos?.x)||!Number.isFinite(pos?.y)) {delete track.objectPositions[body]; repaired=true;}
        else {
          if(!Number.isFinite(pos.angle))pos.angle=0;
          if(!Number.isFinite(pos.durability)||pos.durability<0||pos.durability>1)pos.durability=1;
        }
      }
      if(track.geology!==undefined) {
        const geo=track.geology;
        const valid=i=>Number.isSafeInteger(i)&&i>=0&&i<100000;
        if(!record(geo)||!Array.isArray(geo.holes)||!geo.holes.every(valid)||!Array.isArray(geo.slabs)) {
          delete track.geology;repaired=true;
        } else {
          const unused=new Set(geo.holes);
          geo.slabs=geo.slabs.map(list=>{
            if(Array.isArray(list)&&list.every(i=>unused.delete(i)))return list;
            repaired=true;return [];
          });
          if(!Array.isArray(geo.bonds))geo.bonds=[];
          geo.bonds=geo.bonds.filter(valid);
        }
      }
      const m=track.mission;
      if (m && !record(m)) reset(track,'mission',null);
      if (record(m)) {
        if (m.taken && !record(m.taken)) reset(m,'taken',{});
        if (m.orbits && !record(m.orbits)) reset(m,'orbits',{});
        if (m.escort && (!Number.isFinite(m.escort.x)||!Number.isFinite(m.escort.hp))) reset(m,'escort',null);
      }
    }
    // A snapshot is one unit with its terrain and moving bodies. Preserve
    // intentionally empty maps, reject invalid coordinates and unknown phases.
    const phases=new Set(['water','liquid','ice','ice-shard','steam','smoke','sand','wood','metal','plant','ash']);
    function validWorld(world,index){
      const width=globalThis.LevelLayouts?.['Route_'+String(+index+1).padStart(2,'0')]?.width;
      if(!width||!Array.isArray(world?.cells)||world.version>7)return false;
      const pitch=world.version>=7?MaterialWorld.SIZE:6;
      const cols=Math.ceil(width/pitch),rows=Math.ceil(354/pitch);
      const positions=new Set();
      for(const row of world.cells){
        const [x,y,type,id]=Array.isArray(row)?row:[row?.x,row?.y,row?.type,row?.id];
        if(!Number.isInteger(x)||!Number.isInteger(y)||x<1||x>=cols-1||y<1||y>=rows||
          !known(id)||!phases.has(type)||positions.has(y*cols+x))return false;
        positions.add(y*cols+x);
        if(Array.isArray(row)?row.length<10||!row.slice(4,10).every(Number.isFinite):!Number.isFinite(row.temperature))return false;
      }
      return world.pending==null||Array.isArray(world.pending)&&world.pending.every(p=>
        known(p?.id)&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=pitch&&p.x<(cols-1)*pitch&&p.y>=pitch&&p.y<rows*pitch);
    }
    for (const index of Object.keys(state.materials)) {
      let world=state.materials[index];
      if(!validWorld(world,index)){
        repaired=true;
        const prior=previousSection('materials')?.[index];
        if(!validWorld(prior,index)){
          delete state.materials[index];
          continue;
        }
        const track=state.levels[index]??={};
        const saved=previousSection('levels')?.[index]||{};
        const conflict=JSON.stringify(track.geology)!==JSON.stringify(saved.geology);
        if(conflict&&typeof globalThis.confirm==='function'&&!globalThis.confirm(
          'Повреждены вещества уровня '+(+index+1)+'. Восстановить рельеф, грузы и вещества из резервной копии? Отмена сохранит текущий рельеф и вернёт исходные вещества уровня.')){
          delete state.materials[index];
          continue;
        }
        // Sanitize the backup track through the same validators, without
        // allowing it to replace the current inventory, quests or journal.
        const clean=normalize({campaignVersion:2,levels:{[index]:saved}},{}).state.levels[index];
        track.objectPositions=clean?.objectPositions||{};
        if(clean?.geology)track.geology=clean.geology;else delete track.geology;
        state.materials[index]=world=prior;
      }
      if(!Number.isSafeInteger(world.tick)||world.tick<0)world.tick=0;
      if(!Number.isSafeInteger(world.batch)||world.batch<0)world.batch=0;
      world.pending??=[];
    }
    return {state, repaired};
  }

  function create(defaults, status) {
    let last = null, lastSelection = null, selectionPending=false, blocked = false, damaged, warning = '';
    function report(message) {
      status.textContent=message;
      status.hidden=!message;
    }
    function load() {
      let recovered;
      try {
        last=localStorage.getItem(key);
        const decoded=parse(last);
        lastSelection=localStorage.getItem(selectionKey);
        if(last===null && !localStorage.getItem(backupKey))return defaults;
        const source=decoded || parse(localStorage.getItem(backupKey)) || {};
        const selection=parse(lastSelection);
        if(decoded && selection && Number.isSafeInteger(decoded.revision) && selection.revision===decoded.revision) {
          selectionPending=true;
          source.active=selection.active;
          source.mode=selection.mode;
        }
        const {state,repaired}=normalize(source,defaults,()=>decoded && parse(localStorage.getItem(backupKey)));
        recovered=state;
        if(last===null) {
          warning='Кампания восстановлена из резервной копии.';
          report(warning);
        } else if (!decoded || repaired) {
          damaged=last;
          warning='Повреждённые данные сохранены отдельно. Проверь прогресс в меню паузы.';
          localStorage.setItem(damagedKey,last);
          report(warning);
        }
        return state;
      } catch {
        blocked=true;
        report('Хранилище недоступно. Экспорт кампании доступен в паузе.');
        return recovered || normalize(parse(last)||{},defaults).state;
      }
    }
    function current(state) {
      if(blocked)return false;
      if(localStorage.getItem(key)===last && localStorage.getItem(selectionKey)===lastSelection)return true;
      blocked=true;
      report('Кампания изменилась в другой вкладке. Экспортируй эту версию в паузе.');
      try{localStorage.setItem(conflictKey,JSON.stringify(state));}catch{ /* Keep the live export available. */ }
      return false;
    }
    const failed=()=>report('Запись не удалась. Проверь свободное место и выгрузи кампанию в паузе.');
    // Selecting a bottle never serializes the whole journal or snapshots the physical maps.
    function select(state) {
      try {
        if(!current(state))return;
        const {revision,active,mode}=state;
        const next=JSON.stringify({revision,active,mode});
        localStorage.setItem(selectionKey,next);
        lastSelection=next;
        selectionPending=true;
      } catch { failed(); }
    }
    function write(state) {
      try {
        if(!current(state))return;
        // Advance the selection revision when folding a quick change into a full save.
        // Changes to the campaign itself are compared directly with the stored text.
        const revision=Number.isSafeInteger(state.revision)?state.revision+Number(selectionPending):1;
        const next=JSON.stringify({...state,revision});
        if(last===next)return;
        if(last && last!==damaged)localStorage.setItem(backupKey,last);
        localStorage.setItem(key,next);
        state.revision=revision;
        selectionPending=false;
        last=next;
        report(warning);
      } catch { failed(); }
    }
    function download(raw,name) {
      const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
      const link=document.createElement('a');
      link.href=url;
      link.download='tigel-'+name+'.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function exports(body,button,state) {
      body.append(button('Скачать кампанию',()=>download(JSON.stringify(state),'campaign')));
      for (const [slot,label,name] of [[backupKey,'Скачать резервную копию','backup'],
        [damagedKey,'Скачать исходную запись','original'],[conflictKey,'Скачать копию из другой вкладки','conflict']]) {
        try {
          const raw=localStorage.getItem(slot);
          if (raw) body.append(button(label,()=>download(raw,name)));
        } catch { break; }
      }
    }
    return {load,write,select,exports};
  }
  globalThis.CampaignSave={create};
})();
