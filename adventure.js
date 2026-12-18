(() => {
  'use strict';

  const floor = (x, y, w, h = 12) => ({ x, y, w, h });
  const cave = {
    id: 'cave', name: 'Фиолетовые глубины', background: 'cave.png', width: 1700,
    tint: ['#362a46', '#40334e', '#4e3c58', '#29243b', '#514259', '#322a40', '#5b485d'],
    highlight: '#ae849d', water: '#2c4674', glow: '#c084fa',
    benches: [{ x: 109, y: 272, camp: true }, { x: 1165, y: 272, damp: true }],
    platforms: [floor(0, 272, 1700, 90), floor(297, 237, 110), floor(483, 216, 112), floor(880, 237, 108), floor(1048, 207, 93), floor(1275, 234, 104), floor(1476, 216, 113)],
    deposits: [['water', 235, 272], ['ember', 355, 237], ['iron', 442, 272], ['fungus', 544, 216], ['water', 616, 272], ['coal', 679, 272], ['resin', 702, 272], ['crystal', 927, 237], ['spores', 1034, 272], ['salt', 1101, 207], ['quartz', 1319, 234], ['crystal', 1417, 272], ['iron', 1527, 216], ['ember', 1607, 272]],
    pools: [[186, 109, 272], [570, 75, 272], [1078, 165, 272]],
    encounters: [['crawler', 850, 810, 895], ['moth', 997, 940, 1070], ['beetle', 1242, 1195, 1330], ['shade', 1432, 1385, 1480], ['smith', 1558, 1488, 1615]],
    hazard: [1063], boss: 'smith', next: 'ice',
  };
  const ice = {
    id: 'ice', name: 'Ледяное святилище', background: 'ice.png', width: 1590,
    tint: ['#21425b', '#2c5b73', '#306781', '#193449', '#39778d', '#18425e', '#4f8292'],
    highlight: '#a3f3ff', water: '#215477', glow: '#78e5fa',
    benches: [{ x: 110, y: 272 }, { x: 1063, y: 272 }],
    platforms: [floor(0, 272, 370, 90), floor(370, 293, 310, 70), floor(680, 272, 910, 90), floor(283, 228, 86), floor(440, 247, 72), floor(567, 246, 78), floor(731, 222, 125), floor(897, 188, 78), floor(1080, 235, 98), floor(1231, 206, 93)],
    deposits: [['quartz', 211, 272], ['water', 407, 293], ['salt', 474, 247], ['quartz', 792, 222], ['crystal', 944, 188], ['quartz', 1134, 235], ['iron', 1279, 206]],
    pools: [[370, 310, 293]],
    encounters: [['frostling', 277, 206, 360], ['skater', 577, 402, 643], ['wisp', 834, 726, 970], ['guardian', 1376, 1250, 1510]],
    hazard: [], boss: 'guardian', next: 'jungle',
  };
  const jungle = {
    id: 'jungle', name: 'Корневые джунгли', background: 'jungle.png', width: 1740,
    tint: ['#243f35', '#325442', '#42633d', '#233a32', '#536c43', '#304535', '#617a48'],
    highlight: '#b5c878', water: '#275a54', glow: '#adf477',
    benches: [{ x: 114, y: 272, damp: true }, { x: 1160, y: 272, damp: true }],
    platforms: [floor(0, 272, 440, 90), floor(440, 300, 235, 70), floor(675, 272, 1065, 90), floor(201, 228, 105), floor(340, 199, 110), floor(503, 245, 104), floor(714, 239, 124), floor(879, 207, 109), floor(1035, 180, 90), floor(1240, 228, 105), floor(1446, 221, 130)],
    deposits: [['fungus', 244, 228], ['spores', 387, 199], ['resin', 549, 245], ['water', 627, 300], ['resin', 771, 239], ['spores', 928, 207], ['ember', 1085, 180], ['fungus', 1289, 228], ['salt', 1506, 221]],
    pools: [[440, 235, 300], [934, 92, 272]],
    encounters: [['spitter', 324, 218, 418], ['raptor', 762, 700, 862], ['bloom', 992, 916, 1055], ['warden', 1490, 1370, 1630]],
    hazard: [484, 1000, 1320], boss: 'warden',
  };

  const enemies = {
    crawler: { name: 'Камнеед', shape: 'crawler', color: '#c38a76', hp: 3, size: 10, speed: 43, attack: 'bite', climb: true, book: 'guard', drop: 'iron' },
    moth: { name: 'Слюдяная моль', shape: 'wing', color: '#c88de5', hp: 4, size: 9, speed: 45, attack: 'dive', book: 'leap', drop: 'fungus' },
    beetle: { name: 'Панцирник', shape: 'shell', color: '#dbb56a', hp: 7, size: 13, speed: 21, attack: 'bite', plate: 'shock', book: 'shock', drop: 'salt' },
    shade: { name: 'Теневая личинка', shape: 'shade', color: '#a28bd9', hp: 5, size: 11, speed: 37, attack: 'dive', veil: true, book: 'light', drop: 'spores' },
    frostling: { name: 'Ледяной тролль', shape: 'brute', color: '#8de5f4', hp: 9, size: 15, speed: 23, attack: 'slam', plate: 'fire', book: 'frost', drop: 'quartz' },
    skater: { name: 'Инеевый гончий', shape: 'runner', color: '#a5b8fd', hp: 5, size: 10, speed: 55, attack: 'charge', book: 'haste', drop: 'quartz' },
    wisp: { name: 'Северный огонёк', shape: 'orb', color: '#8af6f7', hp: 5, size: 9, speed: 30, attack: 'bolt', book: 'beam', drop: 'crystal' },
    spitter: { name: 'Болотный плевун', shape: 'spitter', color: '#a6d378', hp: 6, size: 12, speed: 19, attack: 'spit', book: 'venom', drop: 'resin' },
    raptor: { name: 'Лианный прыгун', shape: 'runner', color: '#f0ce72', hp: 7, size: 12, speed: 55, attack: 'pounce', book: 'split', drop: 'spores' },
    bloom: { name: 'Укусистый цветок', shape: 'plant', color: '#f98c9e', hp: 8, size: 14, speed: 11, attack: 'burst', book: 'heal', drop: 'fungus' },
    comet: { name: 'Кометный скат', color: '#e9c2ff', hp: 6, size: 13, speed: 58, attack: 'dive', book: 'beam', drop: 'crystal' },
    arachnid: { name: 'Астральный паук', color: '#c191ff', hp: 8, size: 15, speed: 52, attack: 'pounce', climb: true, book: 'light', drop: 'salt' },
    burrow: { name: 'Угольный крот', color: '#d8a779', hp: 9, size: 15, speed: 48, attack: 'ambush', climb: true, book: 'leap', drop: 'coal' },
    minercrab: { name: 'Ламповый краб', color: '#f2bb7b', hp: 11, size: 15, speed: 36, attack: 'bolt', plate: 'shock', book: 'shock', drop: 'iron' },
    salamander: { name: 'Лавовая саламандра', color: '#fa8d64', hp: 10, size: 14, speed: 57, attack: 'flame', plate: 'frost', book: 'fire', drop: 'ember' },
    ram: { name: 'Базальтовый баран', color: '#e69d87', hp: 12, size: 16, speed: 43, attack: 'charge', climb: true, book: 'fury', drop: 'coal' },
    angler: { name: 'Светящийся удильщик', color: '#83eec7', hp: 8, size: 14, speed: 63, attack: 'dive', book: 'haste', drop: 'water' },
    tidecrab: { name: 'Приливный краб', color: '#ed9f98', hp: 10, size: 16, speed: 39, attack: 'spit', plate: 'shock', book: 'guard', drop: 'quartz' },
    smith: { name: 'Пещерный кузнец', shape: 'smith', boss: true, color: '#f7a576', hp: 22, size: 22, speed: 27, attack: 'slam', phase: 'charge', plate: 'ricochet', book: 'fire', drop: 'crystal' },
    guardian: { name: 'Ледяной страж', shape: 'guardian', boss: true, color: '#97e6ff', hp: 27, size: 25, speed: 25, attack: 'slam', phase: 'bolt', plate: 'fire', book: 'fury', drop: 'quartz' },
    warden: { name: 'Сердце джунглей', shape: 'warden', boss: true, color: '#b8ee7f', hp: 30, size: 26, speed: 18, attack: 'spit', phase: 'burst', book: 'ricochet', drop: 'resin' },
    nova: { name: 'Око туманности', boss: true, color: '#dfb1ff', hp: 26, size: 24, speed: 36, attack: 'bolt', phase: 'dive', book: 'beam', drop: 'crystal' },
    overseer: { name: 'Смотритель шахт', boss: true, color: '#e6b487', hp: 28, size: 24, speed: 35, attack: 'ambush', phase: 'charge', plate: 'shock', book: 'split', drop: 'coal' },
    inferno: { name: 'Огнеглот', boss: true, color: '#ff9a65', hp: 30, size: 26, speed: 28, attack: 'flame', phase: 'slam', plate: 'frost', book: 'fire', drop: 'ember' },
    leviathan: { name: 'Приливный левиафан', boss: true, color: '#9cf4df', hp: 32, size: 26, speed: 41, attack: 'dive', phase: 'burst', book: 'heal', drop: 'quartz' },
  };
  const attacks = {
    bite: { reach: 30, prepare: .48, rest: 1.15 },
    dive: { reach: 110, prepare: .68, rest: 1.1, velocity: 150, length: .62 },
    slam: { reach: 78, prepare: .74, rest: 1.35, radius: 61 },
    charge: { reach: 135, prepare: .61, rest: 1.25, velocity: 213, length: .66 },
    pounce: { reach: 112, prepare: .48, rest: 1.2, velocity: 154, length: .58 },
    bolt: { reach: 155, prepare: .68, rest: 1.45, shot: 'frost' },
    spit: { reach: 155, prepare: .74, rest: 1.36, shot: 'venom' },
    burst: { reach: 91, prepare: .8, rest: 1.4, radius: 81, shot: 'venom' },
    ambush: { reach: 125, prepare: .58, rest: 1.35, velocity: 188, length: .62, vault: true },
    flame: { reach: 150, prepare: .75, rest: 1.4, shot: 'fire' },
  };
  const flyingKinds=new Set(['comet','angler','nova','leviathan']);
  const flies=actor=>actor.shape==='wing'||actor.shape==='orb'||flyingKinds.has(actor.id);

  function groundAt(area, x) {
    return area.platforms.find(block => !block.solidRock && (block.grade || block.h >= 65) && x >= block.x && x < block.x + block.w)?.y ?? 272;
  }

  function inside(items, x, top, bottom=top, margin=0) {
    return items?.some(item=>x+margin>item.x && x-margin<item.x+item.w && top<item.y+item.h && bottom>item.y) ?? false;
  }

  function ceilingAt(area, x, top, next, margin=0) {
    let height=null;
    for (const block of area.rock || []) {
      const lower = block.y + block.h;
      if (x + margin > block.x && x - margin < block.x + block.w && top >= lower && next < lower) height=Math.max(height??lower,lower);
    }
    return height;
  }
  function clearPath(area,x,y,targetX,targetY) {
    const steps=Math.ceil(Math.hypot(targetX-x,targetY-y));
    for(let i=1;i<steps;i++) {
      const px=x+(targetX-x)*i/steps, py=y+(targetY-y)*i/steps;
      if(inside(area.rock,px,py)||groundAt(area,px)<py)return false;
    }
    return true;
  }
  function clampActor(area,actor,x) {
    const min=actor.boss?actor.min:actor.size;
    const max=actor.boss?actor.max:area.width-actor.size;
    return Math.max(min,Math.min(max,x));
  }

  function collidePlayer(area, actors, player, previous, onContact, canStand = () => true) {
    const bodyWidth=7, bodyHeight=23;
    for (const actor of actors) {
      if (!actor.hp) continue;
      const half=Math.max(8,actor.size*.66);
      const top=actor.y-actor.size*(actor.boss?1.64:1.55);
      if (player.y<top-.25 || player.y-bodyHeight>=actor.y-2 || Math.abs(player.x-actor.x)>half+bodyWidth+.15) continue;
      onContact(actor);
      if (previous.y<=top+.5 && player.y>=previous.y) {
        player.y=top;
        if (player.vy>0) player.vy=-65;
        player.grounded=false;
        continue;
      }
      const side=Math.sign(previous.x-actor.x) || -(player.direction || 1);
      const edge=actor.x+side*(half+bodyWidth+.2);
      if (edge>=13 && edge<=area.width-13 && canStand(edge)) {
        player.x=edge;
        if(Math.sign(actor.motion)===side) {
          const force=actor.rushing?130:Math.min(76,actor.size*3.1);
          player.shove=side*Math.max(Math.abs(player.shove||0),force);
        }
      }
      else {
        // Keep the hero on the terrain when a body would push it into a wall.
        player.x=previous.x;
        const pushed=player.x-side*(half+bodyWidth+.2);
        if(pushed>=half && pushed<=area.width-half && !inside(area.rock,pushed,top,actor.y-2,half)) actor.x=pushed;
      }
      if (Math.sign(player.vx)===-side) player.vx=0;
    }
  }

  function create(area, defeated, callbacks) {
    const actors = area.encounters.filter(item => !defeated[item.key] && !(enemies[item.id].boss && defeated[item.id])).map(item => {
      const { id, x, min, max, y, key, guard, attack } = item;
      const details = enemies[id];
      const hp = Math.ceil(details.hp * area.difficulty);
      return { ...details, attack:attack ?? details.attack, id, key, guard, x, home: x, y: y ?? groundAt(area, x), min, max, hp, maxHp: hp,
        dir: -1, timer: 0, next: .5, burn: 0, burnTick: 0, cold: 0, toxin: 0, toxinTick: 0, stun: 0, reveal: 0, flash: 0, vy: 0, grounded: true,
      };
    });
    const missiles = [];

    function damage(actor, amount) {
      if (actor.hp <= 0) return;
      actor.hp = Math.max(0, actor.hp - amount * (callbacks.damageScale?.(actor) ?? 1));
      actor.flash = .16;
      if (!actor.hp) callbacks.defeat(actor);
    }

    function hit(actor, amount, effects, contact) {
      if (!actor.hp) return;
      const { from, bounced = false, dose=1 } = contact;
      const blockedFromFront = Math.sign(from - actor.x) === actor.dir || actor.id === 'guardian' || actor.id === 'frostling';
      if (actor.plate === 'ricochet' && bounced) {
        actor.plate = '';
        callbacks.cue?.(actor,'armor-break');
      }
      for (const effect of new Set(effects)) {
        if (actor.plate && actor.plate === effect && effect !== 'ricochet') {
          actor.plate = '';
          callbacks.cue?.(actor,'armor-break');
          callbacks.signal(actor, effect === 'fire' ? 'Ледяная броня растаяла' : 'Панцирь треснул');
        }
        if (effect === 'fire') {
          if (!actor.burn) actor.burnTick = .4;
          actor.burn = Math.max(actor.burn,3*dose);
        }
        if (effect === 'frost') actor.cold = Math.max(actor.cold,3.2*dose);
        if (effect === 'light' || effect === 'beam') actor.reveal = Math.max(actor.reveal,5*dose);
        if (effect === 'shock') actor.stun = Math.max(actor.stun,.75*dose);
        if (effect === 'heal') actor.hp = Math.min(actor.maxHp,actor.hp+dose);
        if (effect === 'acid') { actor.plate = ''; if(!actor.toxin)actor.toxinTick=.6; actor.toxin=Math.max(actor.toxin,2*dose); }
        if (effect === 'sticky') { actor.sticky = Math.max(actor.sticky||0,2.8*dose); actor.stun = Math.max(actor.stun,.33*dose); }
        if (effect === 'gravity') { actor.vy = -145*dose; actor.grounded = false; actor.stun = Math.max(actor.stun,.3*dose); }
        if (effect === 'venom') {
          if (!actor.toxin) actor.toxinTick = .75;
          actor.toxin = Math.max(actor.toxin,4*dose);
        }
      }
      if (actor.plate && blockedFromFront || actor.veil && !actor.reveal) amount *= .5;
      damage(actor, amount);
    }

    function closeTo(x, y, radius) {
      return actors.filter(actor => actor.hp && Math.hypot(actor.x - x, actor.y - actor.size - y) < radius + actor.size * .58);
    }

    function ranged(actor, effect, direction, targetY) {
      const y = actor.y - actor.size;
      missiles.push({ origin:actor.x, x: actor.x + direction * actor.size, y, vx: direction * (effect === 'frost' ? 128 : 105), vy: Math.max(-65, Math.min(42, (targetY - y) * 1.05)), life: 1.65, effect, source:actor });
    }

    function move(actor, speed, targetY, dt) {
      const direction=Math.sign(speed);
      const x=clampActor(area,actor,actor.x+speed*dt);
      const radius=actor.size*.4;
      const pass=(px,y)=>!inside(area.rock,px,y-actor.size,y-2,radius) && (callbacks.canEnter?.(actor,px,y)??true);
      if (flies(actor)) {
        const ahead=actor.x+direction*22;
        const blocking=area.rock?.find(part=>inside([part],ahead,actor.y-actor.size,actor.y-2,radius));
        if (pass(x,actor.y))actor.x=x;
        const height = Math.min(groundAt(area, actor.x) - 7, targetY - (actor.rushing ? 0 : 13));
        let target=Math.max(42,height);
        if(blocking) {
          const under=blocking.y+blocking.h+actor.size+5;
          target=under<groundAt(area,ahead)-5?under:blocking.y-6;
        }
        const proposed = actor.y + (target-actor.y) * dt * 3.2;
        if (pass(actor.x,proposed)) actor.y=proposed;
        return;
      }
      const terrain = groundAt(area, x);
      const rise=actor.y-groundAt(area,actor.x+direction*19);
      const ledge=targetY<actor.y-20&&direction&&area.platforms.some(part=>
        !part.grade&&part.y<actor.y-17&&part.y>=actor.y-77&&
        Math.max(part.x,actor.x-7)<=actor.x+Math.max(0,direction*96)+9&&
        part.x+part.w>=actor.x+Math.min(0,direction*96)-9);
      const gradeJump=direction&&rise>19&&(!actor.boss||actor.climb||actor.rushing);
      const stuckJump=actor.stuck>.28&&!actor.boss&&(actor.climb||targetY<actor.y-12||actor.stuck>.6);
      if (actor.grounded && (!actor.gummed||actor.stuck>.8) &&
          (gradeJump || ledge && (actor.climb||!actor.boss) || stuckJump || actor.rushing?.vault || actor.rushing===attacks.pounce)) {
        actor.vy=actor.climb?-295:-259;
        actor.grounded = false;
      }
      const jammed=direction&&callbacks.bump?.(actor,x,direction);
      if(direction&&actor.grounded&&!jammed&&callbacks.surface){
        const step=actor.climb?12:actor.boss?9:6;
        const lip=callbacks.surface(x,actor.y-step,actor.y);
        if(lip!=null&&lip<actor.y&&pass(x,lip)&&
           ceilingAt(area,x,actor.y-actor.size,lip-actor.size,radius)===null)actor.y=lip;
      }
      if (direction&&actor.y<=terrain+24&&pass(x,actor.y)&&!jammed) {
        actor.stuck=0;actor.x=x;
      } else if(direction)actor.stuck=(actor.stuck||0)+dt;
      if(jammed&&actor.grounded&&actor.stuck>.35&&!actor.boss){actor.vy=-250;actor.grounded=false;}
      actor.vy += 460 * dt;
      let next = actor.y + actor.vy * dt;
      const ceiling=ceilingAt(area,actor.x,actor.y-actor.size,next-actor.size,actor.size*.4);
      if (ceiling!==null) { next=ceiling+actor.size;actor.vy=0; }
      let surface = area.platforms.find(part => actor.x >= part.x && actor.x < part.x + part.w && next >= part.y && actor.y <= part.y);
      const materialFloor = callbacks.surface?.(actor.x, actor.y, next);
      if(materialFloor != null && (!surface || materialFloor<surface.y))surface={y:materialFloor};
      const step = groundAt(area, actor.x);
      actor.grounded = Boolean(surface || actor.y > step && actor.vy >= 0);
      actor.y = surface?.y ?? (actor.grounded ? step : next);
      if (actor.grounded) actor.vy = 0;
    }

    function tickActor(actor, player, dt, elapsed) {
      for (const key of ['cold', 'stun', 'reveal', 'flash']) actor[key] = Math.max(0, actor[key] - dt);
      actor.sticky=Math.max(0,(actor.sticky||0)-dt);
      for (const [effect, tick, rate] of [['burn', 'burnTick', .6], ['toxin', 'toxinTick', .85]]) {
        if (!actor[effect]) continue;
        actor[effect] = Math.max(0, actor[effect] - dt);
        actor[tick] -= dt;
        if (actor[tick] <= 0) {
          actor[tick] += rate;
          damage(actor, effect === 'burn' ? .72 : .5);
        }
      }
      if (!actor.hp || Math.abs(actor.x-player.x)>=730) return;
      if(actor.stun){if(!flies(actor))move(actor,0,actor.y,dt);return;}
      const distance = player.x - actor.x;
      const dir = Math.sign(distance) || actor.dir;
      const traction=callbacks.traction?.(actor);
      actor.gummed=Boolean(traction?.glue>.56||actor.sticky);
      const speed = (actor.cold ? .52 : 1) * (actor.sticky ? .56 : 1) * (traction?.speed??1) * Math.min(1.48,1+(area.difficulty-1)*.28);
      const reactionTime = dt * (actor.cold ? .66 : 1) * Math.min(1.4, 1 + (area.difficulty - 1) * .22);
      if(Math.abs(distance)<255&&Math.abs(player.y-actor.y)<190)actor.alert=7;
      else actor.alert=Math.max(0,(actor.alert||0)-dt);
      const active=actor.boss ? player.x>actor.min-112&&player.x<actor.max+105 : actor.alert>0;
      const targetY = active ? player.y : groundAt(area, actor.home) + Math.sin(elapsed * 3 + actor.home) * 7;

      if (actor.rushing) {
        move(actor, actor.dir * actor.rushing.velocity * speed, targetY, dt);
        actor.rushTime -= reactionTime;
        if (Math.abs(player.x - actor.x) < actor.size + 9 && Math.abs(player.y - actor.y) < actor.size + 16) callbacks.hurt('impact');
        if (actor.rushTime <= 0) actor.rushing = null;
        return;
      }

      if (actor.preparing) {
        move(actor, 0, targetY, dt);
        actor.timer -= reactionTime;
        if (actor.timer > 0) return;
        const action = actor.preparing;
        callbacks.cue?.(actor,'attack');
        actor.preparing = null;
        actor.next = action.rest;
        if (action.velocity) {
          actor.rushing = action;
          actor.rushTime = action.length;
        }
        if (action.shot) {
          ranged(actor, action.shot, actor.dir, player.y - 13);
          if (action === attacks.burst) ranged(actor, action.shot, -actor.dir, player.y - 13);
        }
        if ((action.radius || action === attacks.bite) && Math.abs(distance) < (action.radius ?? action.reach) && Math.abs(player.y - actor.y) < 24 &&
            clearPath(area,actor.x,actor.y-actor.size,player.x,player.y-12)) {
          callbacks.hurt('impact');
        }
        return;
      }

      actor.next -= reactionTime;
      const raging = actor.phase && actor.hp <= actor.maxHp / 2;
      const action = attacks[raging ? actor.phase : actor.attack];
      if (active && actor.next <= 0 && Math.abs(distance) < action.reach && Math.abs(player.y - actor.y) < (actor.boss ? 70 : 47)) {
        actor.preparing = action;
        callbacks.cue?.(actor,'warn');
        actor.timer = action.prepare;
        actor.dir = dir;
      } else if (active && !actor.boss && action.shot && !action.radius && Math.abs(distance) < 52 && Math.abs(targetY - actor.y) < 34) {
        actor.dir = dir;
        move(actor, -dir * actor.speed * speed * .74, targetY, dt);
      } else if (active && (Math.abs(distance) > Math.min(32, action.reach * .60) || Math.abs(targetY - actor.y) > 29)) {
        actor.dir = dir;
        move(actor, dir * actor.speed * speed, targetY, dt);
      } else if (!active && !actor.boss) {
        const target=actor.patrolDirection===-1?actor.min:actor.max;
        if(Math.abs(target-actor.x)<6||actor.stuck>.8)actor.patrolDirection=(actor.patrolDirection===-1?1:-1);
        actor.dir=Math.sign((actor.patrolDirection===-1?actor.min:actor.max)-actor.x)||actor.dir;
        move(actor,actor.dir*actor.speed*speed*.43,targetY,dt);
      } else move(actor, 0, targetY, dt);
    }

    function tick(player, dt, elapsed) {
      for (const actor of actors) {
        actor.motion=0;
        if(!actor.hp)continue;
        const before=actor.x;
        tickActor(actor,player,dt,elapsed);
        actor.motion=actor.x-before;
        if(actor.hp&&Math.abs(actor.x-player.x)<730)callbacks.move?.(actor,dt);
      }
      for (let i = missiles.length - 1; i >= 0; i--) {
        const shot = missiles[i];
        shot.life -= dt;
        const previousY=shot.y,previousX=shot.origin??shot.x;
        delete shot.origin;
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
        const terrain=area.platforms.find(part=>shot.x>=part.x&&shot.x<part.x+part.w&&previousY<=part.y&&shot.y>=part.y);
        const hit=callbacks.trace?.(previousX,previousY,shot.x,shot.y);
        if(hit){shot.x=hit.x;shot.y=hit.y;}
        const blocked=hit||terrain||inside(area.rock,shot.x,shot.y);
        const contact = Math.abs(player.x - shot.x) < 9 && Math.abs(player.y - 12 - shot.y) < 11;
        if (contact&&!blocked) callbacks.hurt(shot.effect);
        if (contact||shot.life<=0||blocked) {
          if(shot.effect==='fire')callbacks.ignite?.(shot.x,hit?.y??terrain?.y??shot.y,shot.source);
          missiles.splice(i,1);
        }
      }
    }

    return { actors, missiles, tick, hit, closeTo };
  }

  const areas = { cave, ice, jungle };
  globalThis.Adventure = { areas, enemies, create, groundAt, clearPath, collidePlayer, inside, ceilingAt, clampActor };
})();
