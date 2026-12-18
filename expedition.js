(() => {
  'use strict';
  const goals = [
    null,['collapse','Осыпь'],['smithy','Разбитая кузница'],null,['crossing','Лёд над течением'],
    ['glacier','Святилище льда'],['irrigation','Пересохший ручей'],['nest','Гнездо в кроне'],
    ['spores','Сердце джунглей'],['fragments','Кратер без света'],['orbit','Сломанная орбита'],
    ['prisms','Око туманности'],null,['freight','Вагонетка с грузом'],['counterweight','Смотровая башня'],
    ['crust','Остывающий базальт'],['updraft','Дымоход'],['channels','Логово огнеглота'],
    ['air','Затонувшая лаборатория'],['raft','Холодное течение'],['tide','Песнь Левиафана'],
  ];
  const objectives={
    collapse:'Участок обвала',smithy:'Клинок и Кузнец',crossing:'Дальний берег',glacier:'Ледяной страж',
    irrigation:'Корни у ручья',nest:'Яйцо и гнездо',spores:'Сердце джунглей',fragments:'Осколки метеорита',
    orbit:'Орбитальный разлом',prisms:'Око туманности',freight:'Грузовая штольня',counterweight:'Смотритель шахт',
    crust:'Лавовое русло',updraft:'Верх дымохода',channels:'Огнеглот',air:'Записи лаборатории',
    raft:'Переправа через течение',tide:'Левиафан',
  };
  const labels = {
    cache:'Открыть тайник', 'ledge-cache':'Обыскать нишу', anvil:'Работать на наковальне',
    sluice:'Сдвинуть камень в русле', egg:'Поднять яйцо', nest:'Положить яйцо в гнездо',
    fragment:'Поднять осколок', 'rail-switch':'Перевести стрелку', records:'Забрать записи',
    winch:'Сорвать стопор противовеса', channel:'Перебросить заслонку',
  };
  const near = (a,b,dx=26,dy=25) => Math.abs(a.x-b.x)<=dx&&Math.abs(a.y-b.y)<=dy;
  const floor = (area,x) => Adventure.groundAt(area,x);
  const coords = (area,x,kind,dy=0) => ({x,y:floor(area,x)+dy,w:16,h:16,kind});

  function configure(area) {
    const goal=goals[area.index];
    if(!goal)return area;
    const [kind,title]=goal;
    area.title=title;
    area.goal={kind,instruction:objectives[kind],system:'expedition'};
    area.devices=[];
    area.mechanisms=(area.mechanisms||[]).filter(item=>item.kind!=='plate');
    const center=area.exit-171;
    const add=(offset,art,dy)=>area.sites.push(coords(area,center+offset,art,dy));
    if(kind==='smithy'){add(-88,'cover');add(42,'cover');}
    if(kind==='glacier'){add(-74,'ice-shelf',-38);add(64,'ice-shelf',-37);}
    if(kind==='spores'){add(-55,'weak-root');add(66,'weak-root');}
    if(kind==='prisms'){add(-81,'prism');add(63,'prism');}
    if(kind==='counterweight'){add(36,'weight');add(-38,'winch');}
    if(kind==='channels'){add(-112,'channel');add(101,'channel');}
    if(kind==='freight') {
      area.mechanisms=area.mechanisms.filter(item=>item.kind!=='crate');
      area.mechanisms.push({id:'ore-cart',kind:'minecart',x:789,y:floor(area,789)});
    }
    if(kind==='raft') {
      const current=area.zones.find(zone=>zone.kind==='current');
      if(current){current.x=680;current.y=floor(area,770);current.w=230;current.strength=29;}
      area.mechanisms=area.mechanisms.map(item=>item.kind==='float'?{...item,moored:true}:item);
    }
    return area;
  }

  function create(area,track,api) {
    const kind=area.goal.kind;
    if(track.mission?.kind!==kind){track.mission={kind};track.devices={};}
    const m=track.mission;
    const {player,cues,tell,physics,complete,save}=api;
    const sites=area.sites;
    const get=type=>sites.find(site=>site.kind===type);
    const list=type=>sites.filter(site=>site.kind===type);
    const picked=(site)=>Boolean(m.taken?.[site.x]);
    const takeSite=site=>{(m.taken??={})[site.x]=true;};
    const sound=(name,x=player.x)=>cues(name,x);
    const finish=(message='Задача выполнена.')=>{
      if(m.done)return;
      m.done=true;sound('quest-safe');tell(message);complete();
    };
    const bridges=[];
    const solidArts=new Set(['cover','prism','rail-wall']);
    const effects=[];
    let fallClock=0, flowClock=0, cartClock=0, orbitTime=0, sporeWindow=0, ventTime=0;
    let air=16, currentBoss=null, egg=false, riding=false;
    const cargoType=()=>api.has('coal',2)?'coal':api.has('iron',2)?'iron':null;
    function ledge(x,y,w,art) {
      const solidRock=solidArts.has(art);
      const part={x,y,w,h:solidRock?35:12,art,solidRock};
      bridges.push(part);area.platforms.push(part);
      if(solidRock)area.rock.push(part);
      api.geometry(part);
      return part;
    }
    function remove(part) {
      const index=area.platforms.indexOf(part);
      if(index!==-1)area.platforms.splice(index,1);
      const visible=bridges.indexOf(part);
      if(visible!==-1)bridges.splice(visible,1);
      if(part.solidRock){
        const rock=area.rock.indexOf(part);
        if(rock!==-1)area.rock.splice(rock,1);
      }
      api.geometry(part);
    }
    function rubble() {
      const {x,y}=get('collapse');
      ledge(x-58,y-17,41,'rubble');ledge(x-19,y-32,54,'rubble');ledge(x+29,y-13,42,'rubble');
    }
    function roots() {
      const {x,y}=get('root');
      ledge(x-19,y-28,72,'vine');ledge(x+42,y-52,67,'vine');
    }
    function growNestVines() {
      const vine=get('vine');
      ledge(vine.x-76,vine.y+21,81,'vine');
      ledge(vine.x+12,vine.y-20,91,'vine');
      m.vines=true;
    }
    function basalt() {
      const {x,y}=get('crust');
      ledge(x-46,y-10,92,'basalt');
    }
    if(kind==='nest'&&m.vines)growNestVines();
    if(kind==='collapse'&&m.collapsed)rubble();
    if(kind==='irrigation'&&m.grown)roots();
    if(kind==='crust'&&m.cooled)basalt();
    if(kind==='fragments'&&!m.fragments)m.fragments=0;
    if(kind==='air'&&!m.records)m.records=0;
    if(kind==='smithy')for(const s of list('cover'))if(!picked(s))ledge(s.x-15,s.y-35,31,'cover');
    if(kind==='glacier')for(const s of list('ice-shelf'))if(!picked(s))ledge(s.x-17,s.y,67,'ice-shelf');
    if(kind==='prisms')for(const s of list('prism'))ledge(s.x-10,s.y-35,24,'prism');
    const orbits=kind==='orbit'?list('orbit').map(site=>({site,platform:ledge(site.x-19,site.y,44,'orbit')})):[];
    const stop=get('rail-stop');
    const railWall=stop&&!m.done?ledge(stop.x-6,stop.y-35,20,'rail-wall'):null;

    function action(site,actors) {
      switch(site.kind) {
        case 'cache': case 'ledge-cache':
          takeSite(site);api.give(area.reagents[(area.stage+2)%area.reagents.length],2);
          sound('quest-reward',site.x);save();return;
        case 'anvil':
          if(!api.hasSword()&&!api.forge())return sound('quest-lock',site.x);
          takeSite(site);sound('metal',site.x);finish('Клинок готов.');return;
        case 'sluice':
          if(m.flow)return;
          m.flow=true;takeSite(site);sound('quest-drain',site.x);save();return;
        case 'egg':
          egg=true;sound('deposit-collect',site.x);return;
        case 'nest':
          if(!egg)return sound('quest-lock',site.x);
          egg=false;takeSite(site);finish('Яйцо в гнезде.');return;
        case 'fragment':
          if(!api.lit(site.x,site.y-8))return;
          takeSite(site);m.fragments++;sound('crystal',site.x);save();
          if(m.fragments===list('fragment').length)finish('Осколки собраны.');
          return;
        case 'rail-switch':
          m.rail=true;takeSite(site);sound('lever',site.x);save();return;
        case 'winch': {
          if(picked(site))return;
          takeSite(site);sound('rock',site.x);save();
          const target=get('weight');
          const boss=actors.find(a=>a.boss&&a.hp&&Math.abs(a.x-target.x)<36);
          effects.push({kind:'drop',x:target.x,y:target.y,life:.8,max:.8,width:29});
          if(boss)api.hit(boss,boss.maxHp*.32);
          return;
        }
        case 'channel':
          m.channel=(list('channel').indexOf(site)+1)%2;sound('lever',site.x);save();return;
        case 'records':
          takeSite(site);m.records++;sound('book-discovery',site.x);save();
          if(m.records===list('records').length)finish('Записи в сумке.');return;
      }
    }
    function interact() {
      if(kind==='freight'&&!m.loaded) {
        const cart=api.objects().position('ore-cart'), cargo=cargoType();
        if(cart&&cargo&&near(cart,player,28,30))return {label:'Загрузить руду в вагонетку',action:()=>{
          api.give(cargo,-2);m.loaded=true;sound('metal',cart.x);save();
        }};
      }
      const site=sites.find(s=>labels[s.kind]&&!picked(s)&&near(s,player,25,24)
        && (s.kind!=='fragment'||api.lit(s.x,s.y-8)) && (s.kind!=='egg'||!egg) && (s.kind!=='nest'||egg)
        && (!m.done||['cache','ledge-cache'].includes(s.kind)));
      return site?{label:labels[site.kind],action:()=>action(site,api.actors())}:null;
    }
    function splash(x,y,mods) {
      if(kind==='crossing'&&!m.done&&mods.includes('frost')&&near({x,y},get('icebank'),83,57)){
        m.frozen=true;
        const bank=get('icebank');
        for(let dx=-42;dx<=44;dx+=6)physics().putBlock('ice',bank.x+dx,bank.y-21,'water',-18);
        sound('frost',bank.x);save();return true;
      }
      if(kind==='nest'&&!m.done&&mods.includes('heal')&&!bridges.length&&near({x,y},get('vine'),55,45)){
        growNestVines();save();
        return true;
      }
      if(kind==='crust'&&!m.cooled&&mods.includes('frost')&&near({x,y},get('crust'),81,52)){
        m.cooled=true;basalt();sound('quench',x);save();return true;
      }
      return false;
    }
    function attack(actor) {
      if(!actor.boss)return;
      currentBoss=actor;
      if(kind==='smithy') {
        const cover=list('cover').find(s=>!picked(s)&&Math.abs(s.x-actor.x)<111);
        if(cover){takeSite(cover);const part=bridges.find(b=>b.art==='cover'&&Math.abs(cover.x-b.x)<22);if(part)remove(part);
          physics().shatter(cover.x,cover.y,1.8);sound('rock',cover.x);save();}
      } else if(kind==='glacier') {
        const shelf=list('ice-shelf').find(s=>!picked(s)&&Math.abs(s.x-player.x)<93);
        if(shelf){takeSite(shelf);const part=bridges.find(b=>b.art==='ice-shelf'&&b.x===shelf.x-17);if(part)remove(part);
          physics().shatter(shelf.x,shelf.y,2);sound('icicle',shelf.x);save();}
      } else if(kind==='spores') {
        const root=list('weak-root').reduce((a,b)=>Math.abs(a.x-player.x)>Math.abs(b.x-player.x)?a:b);
        effects.push({kind:'spores',x:player.x,y:floor(area,player.x),life:2.35,max:2.35,width:64});
        sporeWindow=2.35;currentBoss.exposedRoot=root;
      } else if(kind==='prisms') {
        const x=player.x;
        const target=list('prism').find(s=>(s.x-actor.x)*(s.x-x)<0);
        effects.push({kind:'laser',x:actor.x,y:player.y-15,life:.75,max:.75,end:target?.x??x,reflected:Boolean(target)});
      } else if(kind==='channels') {
        const vent=list('channel')[m.channel??0];
        effects.push({kind:'lava',x:vent.x+(vent.x<actor.x?53:-53),y:vent.y,life:2.2,max:2.2,width:85});
      } else if(kind==='tide') {
        const x=player.x;
        effects.push({kind:'wave',x,y:floor(area,x),life:1.55,max:1.55,width:58});
        sound('warning',x);
      }
    }
    function hurtScale(actor) {
      if(kind==='spores'&&actor.boss&&sporeWindow>0&&actor.exposedRoot&&Math.abs(player.x-actor.exposedRoot.x)<43)return 1.65;
      return 1;
    }
    function hot(x,y) {
      if(kind==='crust'&&m.cooled&&Math.abs(x-get('crust').x)<45&&y>get('crust').y-23)return false;
      return Adventure.inside(area.lava,x,y-17,y);
    }
    function wind(x,y) {
      if(kind!=='updraft')return 0;
      const vents=list('updraft');
      const index=vents.findIndex(s=>Math.abs(s.x-x)<32&&y<=s.y+9&&y>s.y-118);
      return index!==-1&&Math.sin(ventTime*2.9+index*2)>-.25?710:0;
    }
    function hit() {
      if(egg){egg=false;sound('quest-wait');tell('Яйцо разбилось.');}
    }
    function fail() {
      egg=false;
      if(kind==='raft'){riding=false;delete m.crossed;}
      if(kind==='air'&&!m.done&&m.records) {
        for(const site of list('records'))delete m.taken?.[site.x];
        const count=m.records;m.records=0;save();
        return 'Потеряно записей — '+count+'. Ищи записи в лаборатории. Сумка и книги при тебе.';
      }
      if(kind==='fragments'&&!m.done&&m.fragments) {
        for(const site of list('fragment'))delete m.taken?.[site.x];
        const count=m.fragments;m.fragments=0;save();
        return 'Потеряно осколков — '+count+'. Ищи осколки в пещере. Сумка и книги при тебе.';
      }
    }
    function update(dt,actors) {
      for (let i=effects.length-1;i>=0;i--) {
        const e=effects[i];e.life-=dt;
        if(e.life<=0){effects.splice(i,1);continue;}
        if(e.kind==='laser') {
          if(e.life<.27&&!e.reflected&&Math.abs(player.y-15-e.y)<10&&player.x>=Math.min(e.x,e.end)-5&&player.x<=Math.max(e.x,e.end)+5)api.hurt('shock');
        } else if(e.kind==='spores'&&e.life<1.85&&Math.abs(player.x-e.x)<e.width&&Math.abs(player.y-e.y)<38)api.hurt('venom');
        else if(e.kind==='lava'&&e.life<1.75&&Math.abs(player.x-e.x)<e.width&&player.y>=e.y-16)api.hurt('fire');
        else if(e.kind==='wave'&&e.life<.7&&Math.abs(player.x-e.x)<e.width&&player.y>e.y-24)api.hurt('impact');
      }
      if(sporeWindow>0){sporeWindow=Math.max(0,sporeWindow-dt);if(!sporeWindow&&currentBoss)currentBoss.exposedRoot=null;}
      if(m.done && !['air','orbit','updraft'].includes(kind))return;
      switch(kind) {
        case 'collapse': {
          const point=get('collapse');
          if(!m.collapsed&&(fallClock||player.x>point.x-112)){
            if(!fallClock)sound('rumble',point.x);
            fallClock+=dt;
            if(fallClock>=1.15) {
              m.collapsed=true;rubble();sound('rock',point.x);save();
              if(Math.abs(player.x-point.x)<66&&!list('shelter').some(s=>near(s,player,27,34)))api.hurt('impact');
            }
          }
          if(m.collapsed&&player.x>point.x+66)finish('Осыпь позади.');
          break;
        }
        case 'crossing':
          if(near(player,get('ridge'),28,16))finish('Озеро пройдено.');
          else if (m.frozen && player.x>get('icebank').x+71) {
            const bank=get('icebank');
            const supported=[-30,0,30].every(dx=>physics().contact(bank.x+dx,bank.y-16).some(c=>c.type==='ice'));
            if(supported)finish('Озеро пройдено.');
            else m.frozen=false;
          }
          break;
        case 'irrigation':
          if(m.flow&&!m.grown){
            const start=get('sluice'), root=get('root');
            const water=physics();
            flowClock+=dt;
            water.stream={start:start.x,end:root.x};
            if(flowClock>=.075) {
              flowClock-=.075;
              water.putBlock('water',start.x,start.y-12);
            }
            if(water.contact(root.x,root.y-8).some(cell=>cell.type==='water')) {
              water.stream=null;
              m.grown=true;roots();sound('quest-plant',root.x);save();
            }
          }
          if(m.grown&&player.x>get('root').x+87)finish('Корни держат переход.');
          break;
        case 'orbit': {
          orbitTime+=dt;
          for(const [index,{site,platform}] of orbits.entries()){
            const old={x:platform.x,y:platform.y}, phase=orbitTime*1.17+index*Math.PI;
            platform.x=site.x-22+Math.sin(phase)*46;
            platform.y=site.y+Math.cos(phase)*13;
            api.geometry(platform);
            if(player.grounded&&player.x>=old.x&&player.x<=old.x+platform.w&&Math.abs(player.y-old.y)<3){
              player.x+=platform.x-old.x;player.y=platform.y;
              m.orbits??={};
              if(!m.orbits[index]){m.orbits[index]=true;sound('beam',site.x);save();}
            }
          }
          if(orbits.every((_,index)=>m.orbits?.[index])&&near(player,list('landing').at(-1),27,18))finish('Орбитальный разлом позади.');
          break;
        }
        case 'freight': {
          if(!m.rail||!m.loaded)break;
          const cart=api.objects().position('ore-cart');
          if(cart && cart.x>=stop.x-25){
            remove(railWall);takeSite(stop);
            effects.push({kind:'drop',x:stop.x,y:stop.y,life:.8,max:.8,width:26});
            sound('rock',stop.x);finish('Вагонетка проломила стену.');
          } else if(cart&&Math.abs(player.x-cart.x)<128) {
            cartClock+=dt;
            if(cartClock>.14){api.objects().drive('ore-cart',1);cartClock=0;}
          }
          break;
        }
        case 'updraft':
          ventTime+=dt;
          if(near(player,get('chimney'),24,13))finish('Верх дымохода достигнут.');
          break;
        case 'crust':
          if(near(player,get('rim'),26,18)||(m.cooled&&player.x>get('crust').x+67))finish('Лавовое русло позади.');
          break;
        case 'air': {
          const pocket=list('air-pocket').find(site=>near(player,site,38,26));
          const submerged=physics().submerged(player.x,player.y-16);
          if(pocket||!submerged){if(air<13&&pocket)sound('quest-oxygen',pocket.x);air=16;}
          else air=Math.max(0,air-dt);
          if(air===0)api.hurt('impact');
          break;
        }
        case 'raft': {
          const raft=api.objects().props().find(body=>body.kind==='float');
          if(raft&&api.objects().isHooked(raft.id))m.roped=true;
          const aboard=raft && player.grounded && Math.abs(raft.x-player.x)<19 && Math.abs(raft.y-11-player.y)<9;
          if(aboard&&riding&&raft.x>=814&&!m.crossed){m.crossed=true;save();}
          if(!aboard)riding=false;
          else if(m.roped && raft.x<814)riding=true;
          if(m.crossed&&player.grounded&&player.x>=815&&(aboard||!player.swimming))finish('Переправа пройдена.');
          break;
        }
        default: break;
      }
    }
    function features(left=-Infinity,right=Infinity) {
      return sites.filter(site=>site.x>left-60&&site.x<right+60&&!picked(site)&&!(site.kind==='egg'&&egg))
        .map(site=>({...site, lit:site.kind!=='fragment'||api.lit(site.x,site.y-8),active:site.kind==='updraft'&&wind(site.x,site.y)>0}));
    }
    const airText=()=>'Воздух '+Math.ceil(air)+' с';
    function view() {
      if(kind==='fragments')return `${m.fragments}/${list('fragment').length}`;
      if(kind==='air')return `${m.records}/${list('records').length} · ${airText()}`;
      if(kind==='nest'&&egg)return 'Яйцо в руках';
      return '';
    }
    return {interact,splash,update,view,airText,features,bridges,effects,attack,hurtScale,hot,wind,hit,fail,
      get carrying(){return egg;}};
  }
  globalThis.Expedition={configure,create,title:index=>goals[index]?.[1]};
})();
