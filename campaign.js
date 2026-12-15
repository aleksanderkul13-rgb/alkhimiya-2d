(() => {
  'use strict';

  const { cave, ice, jungle } = Adventure.areas;
  const chapters = [
    { ...cave, name: 'Каменная пещера', npc: 'Геолог Тихон', boss: 'smith', fauna: ['crawler', 'moth', 'beetle', 'shade'], reagents: ['iron', 'ember', 'crystal', 'coal', 'salt'] },
    { ...ice, name: 'Ледяная пещера', npc: 'Следопыт Иней', boss: 'guardian', fauna: ['frostling', 'skater', 'wisp', 'beetle'], reagents: ['quartz', 'salt', 'crystal', 'ember', 'water'] },
    { ...jungle, name: 'Джунгли', npc: 'Травница Мята', boss: 'warden', fauna: ['spitter', 'raptor', 'bloom', 'moth'], reagents: ['fungus', 'resin', 'spores', 'ember', 'water'] },
    { id: 'space', name: 'Космическая пещера', npc: 'Звездочёт Небо', boss: 'nova', fauna: ['comet', 'arachnid', 'wisp', 'shade'], reagents: ['crystal', 'salt', 'quartz', 'spores', 'iron'], background: 'chapters-atlas.png', panel: 0,
      tint: ['#303752', '#493564', '#5b4788', '#22213f', '#68589c', '#392957', '#7669a8'], highlight: '#dabdff', glow: '#c4a4ff', water: '#3d3973' },
    { id: 'coal', name: 'Угольные шахты', npc: 'Шахтёр Грач', boss: 'overseer', fauna: ['burrow', 'minercrab', 'crawler', 'beetle'], reagents: ['coal', 'iron', 'resin', 'salt', 'fungus'], background: 'chapters-atlas.png', panel: 1,
      tint: ['#423028', '#4f3729', '#634a35', '#302522', '#77523a', '#49352d', '#876747'], highlight: '#e5b573', glow: '#f5bc70', water: '#554934' },
    { id: 'volcano', name: 'Вулканическая пещера', npc: 'Кузнец Искор', boss: 'inferno', fauna: ['salamander', 'ram', 'minercrab', 'bloom'], reagents: ['ember', 'coal', 'iron', 'salt', 'resin'], background: 'chapters-atlas.png', panel: 2,
      tint: ['#4f2c2d', '#603537', '#794440', '#311e27', '#915141', '#4c2b31', '#996951'], highlight: '#ffac78', glow: '#ff9868', water: '#a43832' },
    { id: 'ocean', name: 'Подводный мир', npc: 'Водолаз Ракушка', boss: 'leviathan', fauna: ['angler', 'tidecrab', 'comet', 'spitter'], reagents: ['water', 'quartz', 'spores', 'salt', 'crystal'], background: 'chapters-atlas.png', panel: 3,
      tint: ['#1e4046', '#28545c', '#326773', '#17343c', '#40877e', '#214751', '#5a918a'], highlight: '#a4f3df', glow: '#78f0cb', water: '#1e6272' },
  ];

  const perChapter = 3;
  const remarks=[
    ['В этих пещерах жили кузнецы. Теперь их штреки ведут к подземной реке.','Сегодня гора гудит даже у входа.','Уголь здесь горит синим, когда в железе попадаются кристаллы.'],
    ['Мы с Никой спустились с разницей в час. Её следы обрываются здесь.','Подо льдом всё ещё течёт вода.','Лёд иногда гудит, когда в глубине просыпается страж.'],
    ['Ручей исчез после последней осыпи.','Ночью слышно, как гнездящиеся птицы отвечают друг другу.','Эти корни старше всех пещер вокруг.'],
    ['Обломки падали сюда несколько ночей подряд.','Вниз здесь каждый раз находится в другом месте.','Обсерваторию построили вокруг первого кристалла.'],
    ['Марек ушёл осматривать старую крепь и не вернулся.','На рельсах осталась свежая колея.','Смотритель всё ещё слышит звон цепей.'],
    ['Раньше здесь была чёрная река. Теперь вся порода дышит жаром.','Пар слышно раньше, чем видно.','Если жерло затихло, внизу меняется течение.'],
    ['Я нашёл окна лаборатории у самого рифа.','Течение каждую ночь меняет направление.','Сегодня косяки поднялись к самому потолку.'],
  ];
  const chapterOf = index => Math.floor(index / perChapter);
  const size=chapters.length*perChapter;
  for (const [i,chapter] of chapters.entries()) {
    chapter.levels=Array.from({length:perChapter},(_,stage)=>RouteQuests.title(i*perChapter+stage));
  }
  const block = (x, y, w, h = 14) => ({x,y,w,h});
  function prepare(index) {
    const chapter = chapterOf(index), stage = index % perChapter, intro = index === 0;
    const base = chapters[chapter];
    const layout = LevelLayouts['Route_' + String(index+1).padStart(2,'0')];
    const title = base.levels[stage];
    const terrain = layout.Grade.map(({x,y})=>[x,y]);
    const ledges = layout.Ledge.map(({x,y,w})=>[x,y,w]);
    const width = layout.width, exit = width - 58;
    const platforms = intro ? [...cave.platforms] : [];
    for (let i=1;i<terrain.length;i++) {
      const [x0,y0]=terrain[i-1], [x1,y1]=terrain[i];
      for(let x=x0;x<x1;x+=8){
        const f=(x-x0)/(x1-x0);
        const y=Math.round(y0+(y1-y0)*f+Math.sin(f*Math.PI*4)*2);
        platforms.push({...block(x,y,Math.min(8,x1-x),390-y),grade:true});
      }
    }
    for (const [x,y,w] of ledges) platforms.push(block(x,y,w));
    const groundExtension = layout?.Ground || [];
    const rocks = layout?.Rock || [];
    if (groundExtension.length) {
      const [x,y]=terrain.at(-1);
      const join=groundExtension[0].x-x;
      if (join>0) platforms.push({...block(x,y,join,390-y),grade:true});
      for (const step of groundExtension) platforms.push({...step,h:390-step.y,grade:true});
    }
    const rockBodies=rocks.map(item=>({...item,solidRock:true}));
    platforms.push(...rockBodies);
    const contour = groundExtension.length ? [...terrain,...groundExtension.filter(step=>step.x>terrain.at(-1)[0])
      .map(({x,y})=>[x,y]),[width,groundExtension.at(-1).y]] : terrain;
    const area = { ...base,index,chapter,stage,id:intro?'cave':`${base.id}-route-${stage+1}`,title,width,exit,intro,platforms,terrain:contour,
      difficulty:1+chapter*.30+stage*.08,gravity:chapter===3?.78:chapter===6?.70:1, goal:{kind:'intro',instruction:'Огненный настой'},
      hazard:intro?[...cave.hazard]:[], props:[],marks:[], rock:rockBodies,lava:layout?.Lava || [],lakes:layout?.Lake || [],
      entranceToExtension:groundExtension[0]?.x, landmarks:layout?.Landmark || [],
      darkness:layout?.Depth || [], sites:layout.Site.map(site=>({...site})),
      addedTerrainAt:layout?.Site?.find(site=>site.kind==='extension')?.x };
    const ground = x => Adventure.groundAt(area,x);
    area.exitY=ground(exit);
    area.props=terrain.slice(1,-1).map(([x],i)=>({x,y:ground(x),variant:(i+stage)%4}));
    area.benches=layout.Bench.map(({x,y,damp},id)=>({x,y,damp,camp:id===0}));
    area.traps=layout.Trap.map(({x,y,kind},id)=>({x,y,type:kind,id,extension:x>=area.entranceToExtension}));
    area.devices=[];
    area.pools=layout.Pool.map(({x,y,w})=>({x,y,w}));
    area.deposits=layout.Deposit.map(({x,y,kind})=>({x,y,id:kind}));
    area.mechanisms=layout.Mechanism.map(item=>({...item}));
    area.zones=layout.Zone.map(zone=>({...zone}));
    area.materials=layout.Material.map(({x,y,w,kind,reagent,temperature})=>({x,y,w,kind,reagent,temperature}));
    area.side={x:intro?154:153,y:ground(intro?154:153),name:base.npc,sprite:`npc-${base.id}`,line:remarks[chapter][stage]};
    const encounters=intro?cave.encounters.filter(([id])=>id!=='smith'):[];
    for(const [i,[x,y,w]] of ledges.filter(([x])=>!area.entranceToExtension||x<area.entranceToExtension).entries()) {
      if(i%2===0) encounters.push([base.fauna[(i+stage)%4],x+w*.7,x+8,x+w-5,y]);
    }
    if(stage===2) encounters.push([base.boss,exit-175,exit-245,exit-40]);
    area.encounters=encounters.map(([id,x,min,max,y],slot)=>({id,x,min,max,y,key:`${index}/${slot}`,guard:stage===2&&slot===encounters.length-1}));
    for (const patrol of layout?.Patrol || []) area.encounters.push({id:patrol.kind,x:patrol.x,
      min:patrol.x-patrol.w/2,max:patrol.x+patrol.w/2,y:patrol.y,key:`${index}/patrol-${patrol.id}`});
    return RouteQuests.configure(area);
  }
  function zoneAt(area,x,y) {
    return area.zones?.find(zone=>x>=zone.x && x<=zone.x+zone.w && Math.abs(y-zone.y)<43);
  }
  function isComplete(area, progress, state) {
    if(area.intro)return !state.barrier;
    const boss=area.stage!==2||Boolean(state.bosses[area.boss]);
    return boss&&(Boolean(progress.mission?.done)||area.stage===2&&area.goal.kind!=='smithy');
  }
  const describe = area => area.goal.instruction;
  function oldIndex(index) {
    index=Math.max(0,Math.min(69,Number(index)||0));
    return Math.floor(index/10)*3+(index%10===9?2:index%10>=3?1:0);
  }
  globalThis.Campaign={chapters,prepare,isComplete,describe,oldIndex,perChapter,zoneAt,size};
})();
