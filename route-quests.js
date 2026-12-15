(() => {
  'use strict';
  function configure(area) {
    if(![3,12].includes(area.index))return Expedition.configure(area);
    const isNika=area.index===3;
    const site=area.sites.find(s=>s.kind===(isNika?'fissure':'marek'));
    area.goal={kind:isNika?'rescue':'escort',instruction:isNika?'Разведчица Ника':'Пропавший шахтёр',system:'rescue'};
    area.devices=[];
    area.missionNpc={x:site.x,y:site.y,name:isNika?'Разведчица Ника':'Шахтёр Марек',sprite:isNika?'npc-ice':'npc-coal'};
    if(isNika){
      for(const [id,x] of [['ember',202],['water',239]])area.deposits.push({id,x,y:Adventure.groundAt(area,x)});
    } else {
      area.escortPoints=[750,983,1232];
      for(const [i,x] of [673,902,1095].entries())area.encounters.push({
        id:['crawler','burrow','minercrab'][i],x,min:x-42,max:x+63,key:area.index+'/escort-'+i,
      });
    }
    return area;
  }

  function create(area,track,api) {
    if(area.goal.system==='expedition')return Expedition.create(area,track,api);
    const {kind,system}=area.goal;
    if(system!=='rescue')return null;
    const {player,cues,tell,complete,dialog,save}=api;
    if(track.mission?.kind!==kind) {
      const old=track.mission;
      track.mission={kind,done:Boolean(old?.done),cache:Boolean(old?.cache)};
      if(kind==='rescue') track.mission.cage=Boolean(old?.cage||old?.done);
      if(kind==='escort'&&old?.escort) track.mission.escort=old.escort;
    }
    track.devices={};
    const m=track.mission;
    const site=area.missionNpc;
    const near=(a,b,x=29,y=26)=>Math.abs(a.x-b.x)<=x&&Math.abs(a.y-b.y)<=y;
    if(kind==='escort'&&!m.escort)m.escort={x:site.x,hp:4,checkpoint:-1,following:false};
    let wait=false, hitRest=0, callRest=0;
    const status=(text,sound,x=player.x)=>{tell(text);if(sound)cues(sound,x);};
    function done(text) {
      m.done=true;status(text,'quest-safe');complete();
    }
    function openFissure() {
      if(m.cage)return;
      m.cage=true;status('Лёд обрушился.','quest-ice-cage',site.x);save();
    }
    function npcAt() {
      if(kind==='rescue')return {...site,caged:!m.cage,rescued:m.done};
      const e=m.escort;
      const base=Adventure.groundAt(area,e.x);
      const high=e.high&&e.x>=652&&e.x<=978;
      if(!high)return {...site,x:e.x,y:base,hp:e.hp,rescued:m.done};
      const climb=Math.min(1,(e.x-652)/48,(978-e.x)/70);
      return {...site,x:e.x,y:base-(e.x>815?62:46)*climb,hp:e.hp,rescued:m.done};
    }
    function interact() {
      const cache=area.sites.find(s=>s.kind==='cache'&&near(s,player,22)&&!m.cache);
      if(cache)return {label:'Открыть тайник',action:()=>{m.cache=true;api.give(area.reagents[2],2);cues('quest-reward',cache.x);save();}};
      if(m.done)return null;
      const crack=area.sites.find(s=>s.kind==='crack');
      if(kind==='rescue'&&!m.cage&&near(crack,player,22))return {label:'Расшатать тонкий лёд',action:openFissure};
      const npc=npcAt();
      if(npc.caged||!near(npc,player))return null;
      if(kind==='rescue')return {label:'Поговорить · '+npc.name,action:()=>{
        cues('quest-talk',npc.x);
        dialog(npc.name,'Я в порядке. Видела, где лёд тоньше, но до верхнего лаза отсюда не дотянуться.','Помочь выбраться',()=>done('Ника спасена.'));
      }};
      const e=m.escort, lane=area.sites.find(s=>s.kind==='escort-lane'&&near(s,player,34,25));
      if(e.following) {
        if(lane&&!e.high)return {label:'Позвать Марека к верхней штольне',action:()=>{e.high=true;save();cues('quest-traveler',lane.x);}};
        return null;
      }
      return {label:'Поговорить · '+npc.name,action:()=>{
        cues('quest-talk',npc.x);
        dialog(npc.name,'Я доберусь до укрытия, если путь будет свободен.','Идём к укрытию',()=>{
          e.following=true;e.hp=4;hitRest=1;cues('quest-traveler',npc.x);save();
        });
      }};
    }
    function splash(x,y,mods) {
      if(kind==='rescue'&&!m.cage&&mods.includes('fire')&&near({x,y},site,55,47)){openFissure();return true;}
      return false;
    }
    function update(dt,actors) {
      if(m.done)return;
      callRest=Math.max(0,callRest-dt);
      if(kind==='rescue'){
        if(!callRest&&!m.cage&&Math.abs(player.x-site.x)<140){callRest=4;cues('quest-talk',site.x);}
        return;
      }
      const e=m.escort;
      if(!callRest&&!e.following&&Math.abs(player.x-e.x)<145){callRest=3;cues('metal',e.x);}
      if(!e.following)return;
      const {x,y}=npcAt();
      if(!e.high&&x<779&&x>650&&player.x>x&&player.y<y-32&&player.x<845)e.high=true;
      const threat=actors.some(a=>a.hp&&Math.abs(a.x-x)<31&&Math.abs(a.y-y)<31);
      const danger=threat||Math.abs(player.x-x)>110;
      if(danger&&!wait)cues('quest-wait',x);
      wait=danger;hitRest=Math.max(0,hitRest-dt);
      if(threat&&!hitRest){
        e.hp--;hitRest=1.5;
        if(!e.hp){
          e.following=false;e.x=area.escortPoints[e.checkpoint]??site.x;
          e.high=false;status('Марек отступил в укрытие.','quest-wait',e.x);save();return;
        }
      }
      if(danger||!player.hp)return;
      const delta=player.x-x;
      if(Math.abs(delta)>16)e.x+=Math.sign(delta)*Math.min(Math.abs(delta)-16,108*dt);
      const point=area.escortPoints[e.checkpoint+1];
      if(point&&e.x>=point-21){
        e.checkpoint++;
        if(e.checkpoint===area.escortPoints.length-1)done('Марек в укрытии.');
        else {cues('quest-traveler',e.x);save();}
      }
    }
    return {interact,splash,update,npcAt,
      view:()=>kind==='escort'&&m.escort.following?`${m.escort.hp}/4 здоровья · ${m.escort.checkpoint+1}/3 укрытия`:'',
      features:()=>area.sites.filter(s=>!(s.kind==='cache'&&m.cache)&&!(m.cage&&s.kind==='crack')),
    };
  }
  function title(index) {
    return ({0:'Первый спуск',3:'Синяя трещина',12:'Обвал крепи'})[index] ?? Expedition.title(index);
  }
  globalThis.RouteQuests={configure,create,title};
})();
