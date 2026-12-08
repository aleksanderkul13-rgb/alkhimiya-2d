(() => {
  'use strict';
  const SIZE = 6, STEP = 1 / 30;
  const colors = { water: '#54b5dd', ice: '#a1e2ed', 'ice-shard': '#c6f4ff', steam: '#d6e5ec', smoke: '#796d83', sand: '#cba36c', wood: '#a57c51', metal: '#9daab8', plant: '#77ad68', ash: '#8d7e83' };
  const solid = type => ['ice', 'wood', 'metal', 'plant'].includes(type);
  const gaseous = type => ['steam', 'smoke'].includes(type);
  function create(area, catalog, snapshot, observe = () => {}) {
    const cells = new Map(), cols = Math.ceil(area.width / SIZE), rows = 59;
    const blocked = new Uint8Array(cols * rows);
    let tick = snapshot?.tick || 0, accumulator = 0;
    const pending = [], events = [];
    const key = (x, y) => y * cols + x;
    for (const b of area.platforms) {
      for (let y = Math.ceil(b.y / SIZE); y < Math.min(rows, Math.ceil((b.y + b.h) / SIZE)); y++) {
        const first = Math.ceil((b.x - (b.grade ? SIZE / 2 : 0)) / SIZE);
        const end = b.grade ? Math.ceil((b.x + b.w - SIZE / 2) / SIZE) : Math.floor((b.x + b.w) / SIZE);
        for (let x = Math.max(0, first); x < Math.min(cols, end); x++) blocked[key(x, y)] = 1;
      }
    }
    const outside = (x, y) => x < 1 || x >= cols - 1 || y < 1 || y >= rows;
    const wall = (x, y) => outside(x, y) || blocked[key(x, y)];
    const ambient = [20, 3, 28, 10, 30, 65, 12][area.chapter] ?? 20;
    function make(type, x, y, id = 'water', temperature = ambient) {
      const p = Alchemy.properties(catalog[id]);
      return { x, y, type, id, temperature, fuel: type === 'wood' ? .8 : type === 'plant' ? .4 : p.fuel,
        charge: 0, cold: 0, impulse: p.impulse * 5, life: type === 'plant' ? .2 : p.life, health: 1, activated: true };
    }
    function put(type, x, y, id = 'water', temp = ambient) {
      x = Math.floor(x / SIZE); y = Math.floor(y / SIZE);
      if (wall(x, y) || cells.has(key(x, y))) return false;
      cells.set(key(x, y), make(type, x, y, id, temp)); return true;
    }
    if (snapshot?.cells) {
      for (const row of snapshot.cells) {
        const c = Array.isArray(row) ? Object.fromEntries(['x','y','type','id','temperature','fuel','charge','cold','life','health','activated','impulse','solidType','vaporType'].map((k,i)=>[k,row[i]])) : {...row};
        if (catalog[c.id] && !outside(c.x,c.y)) cells.set(key(c.x,c.y),c);
      }
      pending.push(...(snapshot.pending || []));
    } else {
      for (const pool of area.pools) {
        for (let x = pool.x + 6; x < pool.x + pool.w - 6; x += SIZE) for (let dy = 6; dy <= 18; dy += SIZE) put('water', x, pool.y - dy);
        for (let dx = 0; dx < 18; dx += SIZE) {
          put('sand', pool.x - 12 + dx, pool.y - 6, 'quartz');
          put(area.chapter === 2 ? 'plant' : 'wood', pool.x + pool.w + 6, pool.y - 6 - dx, area.chapter === 2 ? 'fungus' : 'resin');
          put('metal', pool.x + pool.w + 18, pool.y - 6 - dx, 'iron');
        }
      }
    }
    const notify = (c, message) => observe(c.id, message);
    function change(c, type, message) {
      c.type = type;
      if (message) notify(c, message);
      events.push({ x: c.x * SIZE + 3, y: c.y * SIZE, type, life: .65 });
    }
    function neighbors(c) { return [[c.x + 1,c.y], [c.x-1,c.y], [c.x,c.y+1], [c.x,c.y-1]].map(([x,y]) => cells.get(key(x,y))).filter(Boolean); }
    function density(c) {
      return c.type === 'metal' ? 7.8 : c.type === 'ice' ? .92 : gaseous(c.type) ? .02 : Alchemy.properties(catalog[c.id]).density;
    }
    function move(c, x, y, moved) {
      if (wall(x, y)) return false;
      const target = cells.get(key(x,y));
      if (target) {
        const sinks=y>c.y&&density(c)>density(target)+.01;
        const rises=y<c.y&&density(c)<density(target)-.01;
        if(solid(target.type)||moved.has(target)||!(sinks||rises))return false;
      }
      const old = key(c.x,c.y);
      if (target) { target.x = c.x; target.y = c.y; cells.set(old,target); moved.add(target); }
      else cells.delete(old);
      c.x = x; c.y = y; cells.set(key(x,y),c); moved.add(c); return true;
    }
    function step() {
      tick++;
      const list = [...cells.values()].sort((a,b) => b.y-a.y || (tick % 2 ? a.x-b.x : b.x-a.x));
      const moved = new Set();
      // Pairwise heat exchange conserves heat before explicit fuel/cooling sources.
      for (const c of list) {
        const p = Alchemy.properties(catalog[c.id]);
        for (const n of [cells.get(key(c.x+1,c.y)), cells.get(key(c.x,c.y+1))].filter(Boolean)) {
          const q = Alchemy.properties(catalog[n.id]);
          const heat = (c.temperature-n.temperature) * Math.min(p.conductivity,q.conductivity) * .1;
          c.temperature -= heat / p.heatCapacity; n.temperature += heat / q.heatCapacity;
          if (p.electrical > .2 && q.electrical > .2) {
            const charge = (c.charge-n.charge) * Math.min(p.electrical,q.electrical) * .2;
            c.charge -= charge; n.charge += charge;
          }
        }
      }
      for (const c of list) {
        const p = Alchemy.properties(catalog[c.id]);
        const near = neighbors(c);
        c.charge *= 1-.025/(1+p.capacitance*4);
        if (c.cold > 0) { const take = Math.min(c.cold, 4); c.temperature -= take / p.heatCapacity; c.cold -= take; }
        if (c.type === 'water' && c.temperature <= p.melting) change(c,'ice','Холод превращает воду в опорный лёд.');
        else if (c.type === 'ice' && c.temperature > p.melting + 2) change(c,'water','Нагрев плавит лёд; вода сохраняется.');
        else if (c.type === 'water' && c.temperature >= p.boiling) change(c,'steam','Кипение превращает воду в пар.');
        else if (c.type === 'steam' && c.temperature < p.boiling - 12) change(c,c.vaporType || 'water','Остывший пар конденсируется.');
        if(c.type==='ice-shard' && c.temperature>p.melting+2)change(c,'water','Ледяная крошка растаяла.');
        if ((c.type === 'metal' || c.type === 'sand') && c.temperature >= p.melting && c.id !== 'quartz') {
          c.solidType = c.type; change(c,'liquid','Нагрев расплавил материал.');
        } else if (c.type === 'liquid' && c.solidType && c.temperature < p.melting-5) change(c,c.solidType,'Расплав остыл и затвердел.');
        if (c.type === 'liquid' && c.temperature >= p.boiling && p.volatility > .25) {
          c.vaporType = 'liquid'; change(c,'steam','Летучая часть смеси испарилась.');
        }
        if (c.activated && c.fuel > 0 && c.temperature >= p.ignition) {
          const use = Math.min(c.fuel, .008); c.fuel -= use; c.temperature = Math.min(650,c.temperature + use * 550 / p.heatCapacity);
          if (c.fuel <= 0 && c.type !== 'water') change(c,'smoke','Горение расходует топливо и оставляет дым.');
        }
        if (c.activated && c.impulse > .1 && !solid(c.type) && tick % 3 === 0) {
          if(move(c,c.x+(tick%2?1:-1),c.y-1,moved))c.impulse-=.1;
        }
        if(gaseous(c.type)&&c.temperature>105) {
          const confinement=near.length+[[1,0],[-1,0],[0,1],[0,-1]].filter(([dx,dy])=>wall(c.x+dx,c.y+dy)).length;
          const weak=near.find(n=>solid(n.type)&&(n.type==='ice'||Alchemy.properties(catalog[n.id]).brittleness>.4));
          if(confinement>=4&&weak) {
            weak.health-=.005*c.temperature/100;
            if(weak.health<=0)change(weak,weak.type==='ice'?'ice-shard':'sand','Давление пара разрушило хрупкую перегородку.');
          }
        }
        if (c.type === 'steam') c.temperature += (ambient-c.temperature) * .001;
        if (c.activated && p.acidity > .25 && c.health > 0) {
          const target = near.find(n => n.type === 'metal' || n.type === 'wood');
          if (target) {
            const amount = Math.min(c.health, .005 * p.acidity); target.health -= amount; c.health -= amount;
            if (target.health <= 0) change(target,'sand','Кислота разъела материал и истощилась.');
          }
        }
        if (c.life > .15 && near.some(n => n.type === 'plant') && c.type === 'liquid') {
          c.life -= .15; change(c,'plant','Питательный раствор превратился в росток.');
        }
        if (!c.activated) {
          const trigger = catalog[c.id]?.trigger;
          if (trigger === 1 && c.temperature > 65 || trigger === 2 && near.some(n => n.type === 'water') || trigger === 3 && wall(c.x,c.y+1)) {
            c.activated = true; c.temperature += p.fuel * 90; c.cold += p.cold * 90; c.charge += p.electrical * p.magic * 5;
            notify(c,'Сработало условие активации состава.');
          }
        }
        if (solid(c.type) || moved.has(c)) continue;
        const fluid = !['sand','ash','ice-shard'].includes(c.type);
        if (fluid && !gaseous(c.type) && tick % (1+Math.floor(p.viscosity*5))) continue;
        if (p.adhesion > .5 && near.some(n => solid(n.type)) && tick % 5) continue;
        const direction = gaseous(c.type) || c.activated && p.gravity < -.45 && p.magic > .3 ? -1 : 1;
        const side = tick % 2 ? 1 : -1;
        if (move(c,c.x,c.y+direction,moved)) continue;
        if (move(c,c.x+side,c.y+direction,moved) || move(c,c.x-side,c.y+direction,moved)) continue;
        if (fluid) { if (!move(c,c.x+side,c.y,moved)) move(c,c.x-side,c.y,moved); }
      }
      for (let i=pending.length-1;i>=0;i--) {
        const packet=pending[i];
        if (inject(packet)) pending.splice(i,1);
      }
    }
    function inject(packet) {
      const m=catalog[packet.id]; if (!m) return true;
      for (let radius=0;radius<8;radius++) for (let dx=-radius;dx<=radius;dx++) {
        const x=Math.floor(packet.x/SIZE)+dx,y=Math.floor(packet.y/SIZE)-radius;
        if (wall(x,y)||cells.has(key(x,y))) continue;
        const p=Alchemy.properties(m), type=packet.id==='water'||m.phase==='water'?'water':['steam','smoke','ice-shard'].includes(m.phase)?m.phase:m.liquid?'liquid':p.strength>.65?'metal':'sand';
        const c=make(type,x,y,packet.id,p.temperature);
        c.activated=!m.trigger || m.trigger===3;
        if(c.activated) { c.cold=p.cold*200; c.charge=m.storedCharge ?? p.electrical*p.magic*8; if(m.effects?.includes('fire')||m.effect==='fire') c.temperature=Math.max(c.temperature,p.ignition+10); }
        cells.set(key(x,y),c); return true;
      }
      return false;
    }
    function apply(x,y,id,scale=1) {
      const material=catalog[id]; if(!material)return;
      const mods=material.effects || [material.effect];
      const p=Alchemy.properties(material), radius=(material.radius||36)*Math.sqrt(scale);
      const targets=[...cells.values()].filter(c=>Math.hypot(c.x*SIZE-x,c.y*SIZE-y)<radius);
      const totalWeight = Math.max(1, targets.reduce((sum,c)=>sum+1-Math.hypot(c.x*SIZE-x,c.y*SIZE-y)/(radius+1),0));
      if(!material.trigger || material.trigger===3) for(const c of targets) {
        const falloff=1-Math.hypot(c.x*SIZE-x,c.y*SIZE-y)/(radius+1);
        if(mods.includes('frost')) c.cold+=1800*p.cold*(material.potency||1)*falloff*scale/totalWeight;
        if(mods.includes('fire')) c.temperature+=1800*p.fuel*(material.potency||1)*falloff*scale/totalWeight/Alchemy.properties(catalog[c.id]).heatCapacity;
        if(mods.includes('water')) { c.temperature += (20-c.temperature)*.6*falloff*scale;  }
        if(mods.includes('shock')) c.charge+=(material.storedCharge ?? 30*p.electrical*p.magic)*falloff*scale/totalWeight;
        if(mods.includes('acid') && ['metal','wood'].includes(c.type)) { c.health-=p.acidity*falloff*scale; if(c.health<=0)change(c,'sand','Кислота разъела преграду.'); }
      }
      for(let i=0;i<Math.max(1,Math.round(6*scale));i++) { const packet={x:x+(i%3-1)*SIZE,y:y-Math.floor(i/3)*SIZE,id}; if(!inject(packet))pending.push(packet); }
      return targets.length;
    }
    function collect(x,y) {
      const target=[...cells.values()].filter(c=>!solid(c.type)&&Math.hypot(c.x*SIZE-x,c.y*SIZE-y)<30).sort((a,b)=>Math.hypot(a.x*SIZE-x,a.y*SIZE-y)-Math.hypot(b.x*SIZE-x,b.y*SIZE-y))[0];
      if(!target)return null;
      const group=[...cells.values()].filter(c=>c.id===target.id&&c.type===target.type&&Math.hypot(c.x*SIZE-x,c.y*SIZE-y)<36).slice(0,6);
      if(group.length<6)return null;
      for(const c of group)cells.delete(key(c.x,c.y));
      notify(target,'Поглотитель собрал образец: вещества в мире стало меньше.');
      const average = property => group.reduce((sum,c)=>sum+(c[property]||0),0)/group.length;
      return { id:target.id, type:target.type, temperature:average('temperature'), fuel:average('fuel'), cold:average('cold')/200,
        life:average('life'), health:average('health'), charge:average('charge') };
    }
    function surface(x,from,to) {
      if(to<from)return null;
      const col=Math.floor(x/SIZE);
      for(let row=Math.max(0,Math.floor(from/SIZE));row<=Math.min(rows-1,Math.ceil(to/SIZE));row++) {
        const c=cells.get(key(col,row));
        if(c&&solid(c.type)&&row*SIZE>=from-.5&&row*SIZE<=to) return row*SIZE;
      }
      return null;
    }
    function wallAt(x,feet,height=19) {
      const col=Math.floor(x/SIZE);
      for(let row=Math.floor((feet-height)/SIZE);row<Math.floor((feet-2)/SIZE);row++){
        const c=cells.get(key(col,row)); if(c&&solid(c.type))return c;
      }
      return null;
    }
    function contact(x,y) { return [...cells.values()].filter(c=>Math.abs(c.x*SIZE-x)<10&&Math.abs(c.y*SIZE-y)<19); }
    function pressure(c) { return neighbors(c).filter(n=>gaseous(n.type)).length / 4; }
    function shatter(x,y,force) {
      for(const c of contact(x,y))if(solid(c.type)) {
        const p=Alchemy.properties(catalog[c.id]);
        c.health-=force*(c.type==='ice'?.9:p.brittleness)/(1+p.strength);
        if(c.health<=0)change(c,c.type==='ice'?'ice-shard':'sand','Тяжёлый удар разрушил хрупкую опору.');
      }
    }
    function update(dt) { accumulator+=dt; while(accumulator+1e-9>=STEP){step();accumulator-=STEP;} for(let i=events.length-1;i>=0;i--)if((events[i].life-=dt)<=0)events.splice(i,1); }
    function render(ctx,camera,width,t) {
      ctx.save();ctx.translate(-Math.floor(camera),0);
      for(const c of cells.values()) {
        const x=c.x*SIZE,y=c.y*SIZE;if(x<camera-20||x>camera+width+20)continue;
        const p=Alchemy.properties(catalog[c.id]);
        ctx.globalAlpha=gaseous(c.type)?.28+pressure(c)*.16:c.type==='water'?.68:.92;
        ctx.fillStyle=colors[c.type]||catalog[c.id]?.color||'#ddaaff';
        const sway=gaseous(c.type)?Math.sin(t*2+c.x+c.y)*2:0;
        ctx.fillRect(x+sway,y,SIZE,gaseous(c.type)?SIZE+2:SIZE);
        if(c.type==='water'||c.type==='liquid') {
          if(!cells.has(key(c.x,c.y-1))) { ctx.fillStyle='#d5faff';ctx.globalAlpha=.5;ctx.fillRect(x,y+Math.sin(t*3+c.x)*.6,4,1); }
          if(p.viscosity>.5){ctx.fillStyle='#ffdcaa';ctx.fillRect(x+2,y+2,1,2);}
        }
        if(c.type==='ice') {
          ctx.globalAlpha=.8;ctx.strokeStyle=c.temperature>0?'#48718f':'#eaffff';ctx.lineWidth=1;
          ctx.beginPath();ctx.moveTo(x,y+5);ctx.lineTo(x+3,y+2);ctx.lineTo(x+5,y+4);ctx.stroke();
        }
        if(c.fuel>0&&c.temperature>=p.ignition) {
          const h=5+Math.sin(t*13+c.x)*3;ctx.globalAlpha=.85;
          ctx.fillStyle='#fa703e';ctx.fillRect(x,y-h,SIZE,h);ctx.fillStyle='#ffe1a0';ctx.fillRect(x+2,y-h/2,2,h/2);
        }
        if(c.charge>.2) {
          ctx.globalAlpha=Math.min(.9,c.charge/2);ctx.strokeStyle='#e7faff';ctx.beginPath();
          ctx.moveTo(x,y+2);ctx.lineTo(x+2,y+(Math.floor(t*12)%2?0:5));ctx.lineTo(x+5,y+3);ctx.stroke();
        }
        if(!c.activated){ctx.globalAlpha=.6+.3*Math.sin(t*4);ctx.fillStyle='#ffffff';ctx.fillRect(x+2,y+2,2,2);}
      }
      for(const e of events){ctx.globalAlpha=e.life;ctx.strokeStyle=colors[e.type]||'#e4caff';ctx.strokeRect(e.x-4-e.life*4,e.y-4-e.life*4,8+e.life*8,8+e.life*8);}
      ctx.restore();
    }
    return { update, apply, collect, surface, wallAt, contact, shatter, render, put, cells, pressure,
      snapshot:()=>({version:2,tick,cells:[...cells.values()].map(c=>['x','y','type','id','temperature','fuel','charge','cold','life','health','activated','impulse','solidType','vaporType'].map(k=>c[k] ?? null)),pending:pending.map(p=>({...p}))}),
      get mass(){return cells.size+pending.length;} };
  }
  globalThis.MaterialWorld={create,SIZE,STEP};
})();
