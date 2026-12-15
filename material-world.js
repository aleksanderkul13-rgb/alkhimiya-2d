(() => {
  'use strict';
  const SIZE = 6, STEP = 1 / 30;
  const colors = { water: '#54b5dd', ice: '#a1e2ed', 'ice-shard': '#c6f4ff', steam: '#d6e5ec', smoke: '#796d83', sand: '#cba36c', wood: '#a57c51', metal: '#9daab8', plant: '#77ad68', ash: '#8d7e83' };
  const solid = type => ['ice', 'wood', 'metal', 'plant'].includes(type);
  const gaseous = type => ['steam', 'smoke'].includes(type);
  const fields=['x','y','type','id','temperature','fuel','charge','cold','life','health','activated','impulse',
    'solidType','vaporType','glow','batch','dose','fall'];
  // A moving ledge only changes its old and new grid cells. Overlapping terrain
  // keeps a separate count so that removing one support cannot erase another.
  function geometryGrid(area,cols,rows,light=false) {
    const grid=new Uint16Array(cols*rows), previous=new WeakMap();
    function paint(box,amount){
      for(let y=box.top;y<box.bottom;y++)for(let x=box.left;x<box.right;x++)grid[y*cols+x]+=amount;
    }
    function update(b,added=area.platforms.includes(b)){
      const old=previous.get(b);
      const box=added && {
        left:Math.max(0,light?Math.floor(b.x/SIZE):Math.ceil((b.x-(b.grade?SIZE/2:0))/SIZE)),
        right:Math.min(cols,light?Math.ceil((b.x+b.w)/SIZE):b.grade?Math.ceil((b.x+b.w-SIZE/2)/SIZE):Math.floor((b.x+b.w)/SIZE)),
        top:Math.max(0,Math.ceil(b.y/SIZE)),bottom:Math.min(rows,Math.ceil((b.y+b.h)/SIZE))
      };
      if(old && box && old.left===box.left && old.right===box.right && old.top===box.top && old.bottom===box.bottom)return;
      if(old)paint(old,-1);
      previous.delete(b);
      if(box){paint(box,1);previous.set(b,box);return box;}
    }
    for(const part of area.platforms)update(part,true);
    return {grid,update};
  }
  function create(area, catalog, snapshot, observe = () => {}, onActivate = () => {}) {
    const cells = new Map(), cols = Math.ceil(area.width / SIZE), rows = 59;
    const terrain=geometryGrid(area,cols,rows), blocked=terrain.grid;
    const flow=Hydraulics.create({cells,cols,rows,blocked,solid,gaseous,size:SIZE});
    let tick = snapshot?.tick || 0, accumulator = 0;
    const pending = [], events = [];
    let batch=snapshot?.batch || 0, stream=null;
    const activations=new Map();
    const propertyCache = new Map();
    function properties(id) {
      const material=catalog[id];
      let entry=propertyCache.get(id);
      if (!entry || entry.material!==material) {
        entry={material,values:Alchemy.properties(material)};
        propertyCache.set(id,entry);
      }
      return entry.values;
    }
    const key = (x, y) => y * cols + x;
    function updateGeometry(part,added) {
      const box=terrain.update(part,added);
      if(!box)return;
      // Displace only particles actually covered by the new ledge.
      for(let row=box.top;row<box.bottom;row++)for(let x=box.left;x<box.right;x++) {
        const index=key(x,row), c=cells.get(index);
        if(!c)continue;
        let y=c.y;
        while(y>0 && (blocked[key(c.x,y)] || cells.has(key(c.x,y)))) y--;
        if(y>0) {
          cells.delete(index);
          c.y=y;
          cells.set(key(c.x,y),c);
        }
      }
    }
    const outside = (x, y) => x < 1 || x >= cols - 1 || y < 1 || y >= rows;
    const wall = (x, y) => outside(x, y) || blocked[key(x, y)] || flow.occupied.has(key(x,y));
    const ambient = [20, 3, 28, 10, 30, 65, 12][area.chapter] ?? 20;
    function lightTime(id) {
      const m=catalog[id];
      if (!(m?.effects || [m?.effect]).some(effect=>effect==='light'||effect==='beam')) return 0;
      return m.glow ?? (m.effect==='light'?14:m.duration??6);
    }
    function make(type, x, y, id = 'water', temperature = ambient) {
      const p = properties(id);
      return { x, y, type, id, temperature, fuel: type === 'wood' ? .8 : type === 'plant' ? .4 : p.fuel,
        charge: 0, cold: 0, impulse: p.impulse * 5, life: type === 'plant' ? .2 : p.life, health: 1, activated: true, glow:lightTime(id) };
    }
    function put(type, x, y, id = 'water', temp = ambient) {
      x = Math.floor(x / SIZE); y = Math.floor(y / SIZE);
      if (wall(x, y) || cells.has(key(x, y))) return false;
      cells.set(key(x, y), make(type, x, y, id, temp)); return true;
    }
    if (snapshot?.cells) {
      for (const row of snapshot.cells) {
        const c = Array.isArray(row) ? Object.fromEntries(fields.map((k,i)=>[k,row[i]])) : {...row};
        c.glow ??= c.activated ? lightTime(c.id) : 0;
        const oldPoolProp = snapshot.version < 3 && area.pools.some(pool => {
          const x = c.x * SIZE;
          const y = c.y * SIZE;
          const pristine = c.health === 1 && c.temperature === ambient;
          const bankX=pool.x+pool.w+(c.type==='metal'?18:6);
          const nearBank=x===Math.floor(bankX/SIZE)*SIZE;
          const legacySand = c.type==='sand' && c.id==='quartz'
            && x >= pool.x-18 && x <= pool.x+6 && y >= pool.y-12 && y <= pool.y+6;
          return pristine && (legacySand || nearBank && y >= pool.y - 24 && y <= pool.y - 5
            && ((c.type === 'wood' && c.id === 'resin') || (c.type === 'metal' && c.id === 'iron')
              || (c.type === 'plant' && c.id === 'fungus')));
        });
        if (catalog[c.id] && !outside(c.x,c.y) && !oldPoolProp) cells.set(key(c.x,c.y),c);
      }
      for (const packet of snapshot.pending || []) {
        if (canPlace(packet)) pending.push({...packet});
      }
    } else {
      for (const pool of area.pools) {
        for (let x = pool.x + 6; x < pool.x + pool.w - 6; x += SIZE) for (let dy = 6; dy <= 18; dy += SIZE) put('water', x, pool.y - dy);

      }
      for (const sample of area.materials || []) {
        for (let x=sample.x; x<sample.x+sample.w; x+=SIZE) {
          put(sample.kind,x,sample.y,sample.reagent,sample.temperature);
        }
      }
    }
    const newShore=!snapshot?.cells||(snapshot.version??0)<4 ? 0
      : snapshot.version<5 ? area.addedTerrainAt??Infinity : Infinity;
    for (const lake of area.lakes || []) {
      for (let x=Math.ceil(Math.max(lake.x,newShore)/SIZE)*SIZE;x<lake.x+lake.w;x+=SIZE) {
        for (let y=Math.ceil(lake.y/SIZE)*SIZE;y<lake.y+lake.h;y+=SIZE) put('water',x,y);
      }
    }
    const notify = (c, message) => observe(c.id, message, c.x * SIZE + SIZE/2);
    function change(c, type, message) {
      c.type = type;
      if (message) notify(c, message);
      events.push({ x: c.x * SIZE + 3, y: c.y * SIZE, type, life: .65 });
    }
    function neighbors(c) { return [[c.x + 1,c.y], [c.x-1,c.y], [c.x,c.y+1], [c.x,c.y-1]].map(([x,y]) => cells.get(key(x,y))).filter(Boolean); }
    function density(c) {
      return c.type === 'metal' ? 7.8 : c.type === 'ice' ? .92 : gaseous(c.type) ? .02 : properties(c.id).density;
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
    function liquidHead(x, y, type) {
      let head = 0;
      while (head < y && cells.get(key(x, y - head - 1))?.type === type) head++;
      return head;
    }
    function canSpread(c, dx) {
      if (gaseous(c.type)) return true;
      const x = c.x + dx;
      if (wall(x, c.y) || cells.has(key(x, c.y))) return false;
      // Seek a lower cell before allowing a surface particle to spread on flat ground.
      for (let offset = 1; offset <= 4; offset++) {
        const column = c.x + dx * offset;
        if (wall(column, c.y)) break;
        if (!wall(column, c.y + 1) && !cells.has(key(column, c.y + 1))) return true;
      }
      return liquidHead(c.x, c.y, c.type) > liquidHead(x, c.y, c.type) + 1;
    }
    function step() {
      tick++;
      const list = [...cells.values()].sort((a,b) => b.y-a.y || (tick % 2 ? a.x-b.x : b.x-a.x));
      const moved = new Set();
      for (const c of list) { c.drawFromX = c.x; c.drawFromY = c.y; }
      let hasSolid=false,hasWater=false;
      if(tick%3===1)flow.chambers();
      // Pairwise heat exchange conserves heat before explicit fuel/cooling sources.
      for (const c of list) {
        const p = properties(c.id);
        for (const n of [cells.get(key(c.x+1,c.y)), cells.get(key(c.x,c.y+1))].filter(Boolean)) {
          const q = properties(n.id);
          const heat = (c.temperature-n.temperature) * Math.min(p.conductivity,q.conductivity) * .1;
          c.temperature -= heat / p.heatCapacity; n.temperature += heat / q.heatCapacity;
          if (p.electrical > .2 && q.electrical > .2) {
            const charge = (c.charge-n.charge) * Math.min(p.electrical,q.electrical) * .2;
            c.charge -= charge; n.charge += charge;
          }
        }
      }
      for (const c of list) {
        const p = properties(c.id);
        const near = neighbors(c);
        if(c.glow>0)c.glow=Math.max(0,c.glow-STEP);
        const zone=globalThis.Campaign?.zoneAt(area,c.x*SIZE,c.y*SIZE);
        if (zone?.kind==='cold'||zone?.kind==='heat') c.temperature+=(zone.strength-c.temperature)*.008/p.heatCapacity;
        if (area.lava?.length && Adventure.inside(area.lava,c.x*SIZE+3,c.y*SIZE+3)) c.temperature+=(400-c.temperature)*.24/p.heatCapacity;
        c.charge *= 1-.025/(1+p.capacitance*4);
        if (c.cold > 0) { const take = Math.min(c.cold, 4); c.temperature -= take / p.heatCapacity; c.cold -= take; }
        if (c.type === 'water' && c.temperature <= p.melting) change(c,'ice','Холод превращает воду в опорный лёд.');
        else if (c.type === 'ice' && c.temperature > p.melting + 2) change(c,'water','Нагрев плавит лёд; вода сохраняется.');
        else if (c.type === 'water' && c.temperature >= p.boiling) change(c,'steam','Кипение превращает воду в пар.');
        else if (c.type === 'steam' && c.temperature < p.boiling - 12) change(c,c.vaporType || 'water','Остывший пар конденсируется.');
        if(c.type==='ice-shard' && c.temperature>p.melting+2)change(c,'water','Ледяная крошка растаяла.');
        if ((c.type === 'metal' || c.type === 'sand') && c.temperature >= p.melting) {
          c.solidType = c.type; change(c,'liquid','Нагрев расплавил материал.');
        } else if (c.type === 'liquid' && c.solidType && c.temperature < p.melting-5) change(c,c.solidType,'Расплав остыл и затвердел.');
        if (c.type === 'liquid' && c.temperature >= p.boiling && (c.solidType || p.volatility > .25)) {
          c.vaporType = 'liquid'; change(c,'steam','Летучая часть смеси испарилась.');
        }
        if (c.activated && c.fuel > 0 && c.temperature >= p.ignition) {
          const use = Math.min(c.fuel, .008); c.fuel -= use; c.temperature = Math.min(650,c.temperature + use * 550 / p.heatCapacity);
          for(const n of near)if(n.fuel>0&&n.activated&&n.temperature<c.temperature) {
            n.temperature+=Math.min(14,(c.temperature-n.temperature)*.08/properties(n.id).heatCapacity);
          }
          if (c.fuel <= 0 && c.type !== 'water') change(c,'smoke','Горение расходует топливо и оставляет дым.');
        }
        if (c.activated && c.impulse > .1 && !solid(c.type) && tick % 3 === 0) {
          if(move(c,c.x+(tick%2?1:-1),c.y-1,moved))c.impulse-=.1;
        }
        if(gaseous(c.type)&&c.temperature>105) {
          const confinement=near.length+[[1,0],[-1,0],[0,1],[0,-1]].filter(([dx,dy])=>wall(c.x+dx,c.y+dy)).length;
          const weak=near.find(n=>solid(n.type)&&(n.type==='ice'||properties(n.id).brittleness>.4));
          if((confinement>=4||pressure(c)>.65)&&weak) {
            weak.health-=.005*c.temperature/100;
            if(weak.health<=0)change(weak,weak.type==='ice'?'ice-shard':'sand','Давление пара разрушило хрупкую перегородку.');
          }
        }
        if (c.type === 'steam') c.temperature += (ambient-c.temperature) * .001;
        if (c.activated && c.type==='liquid' && p.acidity > .25 && c.health > 0) {
          const target = near.find(n => n.type === 'metal' || n.type === 'wood');
          if (target) {
            const amount = Math.min(c.health, .005 * p.acidity); target.health -= amount; c.health -= amount;
            if (target.health <= 0) change(target,'sand','Кислота разъела материал и истощилась.');
          }
        }
        if (c.activated && c.life > .15 && near.some(n => n.type === 'plant') && c.type === 'liquid') {
          c.life -= .15; change(c,'plant','Питательный раствор превратился в росток.');
        }
        if (!c.activated) {
          const trigger = catalog[c.id]?.trigger;
          const below=cells.get(key(c.x,c.y+1));
          const landed=wall(c.x,c.y+1)||solid(below?.type)||below && below.batch!==c.batch;
          if(trigger===3 && !landed && c.fall!==-1) c.fall=(c.fall||0)+1;
          const ready=trigger===1 && c.temperature>65 ||
            trigger===2 && near.some(n=>n.type==='water') ||
            trigger===3 && (c.fall===-1 || landed && c.fall>0);
          if (ready) {
            const group=c.batch ?? c;
            if(!activations.has(group)) activations.set(group,c);
          }
        }
        if(solid(c.type)) {
          hasSolid=true;
          if(tick%3===1&&c.type==='ice') {
            const stress=Math.max(pressure({x:c.x,y:c.y+1}),pressure({x:c.x,y:c.y-1}));
            if(stress>.65) {
              c.health-=.035*stress;
              if(c.health<=0)change(c,'ice-shard','Напор пара расколол ледяной свод.');
            }
          }
          continue;
        }
        if(c.type==='water')hasWater=true;
        if (moved.has(c)) continue;
        const fluid = !['sand','ash','ice-shard'].includes(c.type);
        if (fluid && !gaseous(c.type) && tick % (1+Math.floor(p.viscosity*5))) continue;
        if (p.adhesion > .5 && near.some(n => solid(n.type)) && tick % 5) continue;
        const direction = gaseous(c.type) || c.activated && p.gravity < -.45 && p.magic > .3 ? -1 : 1;
        if (stream && c.type==='water' && c.x*SIZE>=stream.start-SIZE && c.x*SIZE<stream.end) {
          if(move(c,c.x,c.y+1,moved))continue;
          if(tick%2===0 && !move(c,c.x+1,c.y,moved))move(c,c.x+1,c.y-1,moved);
          continue;
        }
        const driven=zone?.kind==='current' || zone?.kind==='draft' && gaseous(c.type);
        const side = driven ? Math.sign(zone.strength) : tick % 2 ? 1 : -1;
        if (driven && fluid && tick%4===0 && move(c,c.x+side,c.y,moved)) continue;
        if (move(c,c.x,c.y+direction,moved)) continue;
        if(c.type==='sand' && near.some(n=>n.type==='water') && (near.some(n=>n.type==='sand')||tick%4))continue;
        if (move(c,c.x+side,c.y+direction,moved) || move(c,c.x-side,c.y+direction,moved)) continue;
        if (fluid) {
          if (canSpread(c, side) && move(c,c.x+side,c.y,moved)) continue;
          if (canSpread(c, -side)) move(c,c.x-side,c.y,moved);
        }
      }
      for (const [group,source] of activations) {
        const material=catalog[source.id];
        const x=source.x*SIZE+3, y=source.y*SIZE+3;
        const dose=source.dose??1;
        for (const cell of list) {
          if (cell.activated || (cell.batch??cell)!==group) continue;
          cell.activated=true;
          energize(cell,material);
        }
        for(const packet of pending)if(packet.batch===group)packet.active=true;
        affectNearby(x,y,material,dose);
        notify(source,'Сработало условие активации состава.');
        onActivate(x,y,source.id,dose);
      }
      activations.clear();
      if(hasSolid)flow.settle();
      if(hasWater&&tick%3===0&&!stream)flow.equalize();
      for (let i=pending.length-1;i>=0;i--) {
        const packet=pending[i];
        if (inject(packet)) pending.splice(i,1);
      }
    }
    function energize(c,m) {
      const p=properties(c.id);
      c.cold=p.cold*200;
      c.charge=m.storedCharge ?? p.electrical*p.magic*8;
      c.glow=lightTime(c.id);
      if ((m.effects||[m.effect]).includes('fire') && c.fuel>0) c.temperature=Math.max(c.temperature,p.ignition+10);
    }

    function canPlace(packet) {
      return Number.isFinite(packet.x)&&Number.isFinite(packet.y)&&packet.x>=SIZE&&packet.x<(cols-1)*SIZE&&packet.y>=SIZE&&packet.y<rows*SIZE;
    }
    function inject(packet) {
      const m=catalog[packet.id]; if (!m) return true;
      for (let radius=0;radius<8;radius++) for (let dx=-radius;dx<=radius;dx++) {
        const x=Math.floor(packet.x/SIZE)+dx,y=Math.floor(packet.y/SIZE)-radius;
        if (wall(x,y)||cells.has(key(x,y))) continue;
        const p=Alchemy.properties(m), type=packet.id==='water'||m.phase==='water'?'water':['steam','smoke','ice-shard'].includes(m.phase)?m.phase:m.liquid?'liquid':p.strength>.65?'metal':'sand';
        const c=make(type,x,y,packet.id,p.temperature);
        c.activated=packet.active ?? !m.trigger;
        c.dose=packet.dose??1;
        if(c.activated) energize(c,m);
        else {
          c.glow=0;
          c.batch=packet.batch;
        }
        cells.set(key(x,y),c); return true;
      }
      return false;
    }
    function affectNearby(x,y,material,scale) {
      const mods=material.effects || [material.effect];
      const p=Alchemy.properties(material), radius=(material.radius||36)*Math.sqrt(scale);
      const targets=[...cells.values()].filter(c=>Math.hypot(c.x*SIZE-x,c.y*SIZE-y)<radius);
      const totalWeight = Math.max(1, targets.reduce((sum,c)=>sum+1-Math.hypot(c.x*SIZE-x,c.y*SIZE-y)/(radius+1),0));
      for(const c of targets) {
        const falloff=1-Math.hypot(c.x*SIZE-x,c.y*SIZE-y)/(radius+1);
        if(mods.includes('frost')) c.cold+=1800*p.cold*(material.potency||1)*falloff*scale/totalWeight;
        if(mods.includes('fire')) c.temperature+=1800*p.fuel*(material.potency||1)*falloff*scale/totalWeight/properties(c.id).heatCapacity;
        if(mods.includes('water')) { c.temperature += (20-c.temperature)*.6*falloff*scale;  }
        // Collected charge enters via the six new particles and diffuses from there.
        if(mods.includes('shock') && material.storedCharge==null) c.charge+=30*p.electrical*p.magic*falloff*scale/totalWeight;
        if(mods.includes('acid') && ['metal','wood'].includes(c.type)) { c.health-=p.acidity*falloff*scale; if(c.health<=0)change(c,'sand','Кислота разъела преграду.'); }
      }
      return targets.length;
    }
    function apply(x,y,id,scale=1,impact=false) {
      const material=catalog[id];
      if(!material)return 0;
      const active=!material.trigger || material.trigger===3 && impact;
      const affected=active ? affectNearby(x,y,material,scale) : 0;
      const serial=++batch;
      const count=Math.max(1,Math.round(6*scale));
      for(let i=0;i<count;i++) {
        const packet={
          x:Math.max(SIZE,Math.min((cols-2)*SIZE,x+(i%3-1)*SIZE)),
          y:Math.max(SIZE,Math.min((rows-1)*SIZE,y-Math.floor(i/3)*SIZE)),
          id,batch:serial,dose:scale,active,
        };
        if(!inject(packet))pending.push(packet);
      }
      return affected;
    }
    function collect(x,y) {
      const distance=c=>Math.hypot(c.x*SIZE-x,c.y*SIZE-y);
      const groups=new Map();
      for(const cell of cells.values()) {
        if(solid(cell.type)||distance(cell)>=36)continue;
        const tag=[cell.id,cell.type,cell.activated].join('/');
        if(!groups.has(tag))groups.set(tag,[]);
        groups.get(tag).push(cell);
      }
      let group;
      for(const candidates of groups.values()) {
        if(candidates.length<6)continue;
        candidates.sort((a,b)=>distance(a)-distance(b));
        if(!group||distance(candidates[0])<distance(group[0]))group=candidates.slice(0,6);
      }
      if(!group)return null;
      const target=group[0];
      for(const c of group)cells.delete(key(c.x,c.y));
      notify(target,'Поглотитель собрал образец: вещества в мире стало меньше.');
      const average = property => group.reduce((sum,c)=>sum+(c[property]||0),0)/group.length;
      return { id:target.id, type:target.type, activated:target.activated, glow:average('glow'), temperature:average('temperature'), fuel:average('fuel'), cold:average('cold')/200,
        life:average('life'), health:average('health'), charge:average('charge') };
    }
    function drain(left,right,count) {
      const water=[...cells.entries()].filter(([,cell])=>cell.type==='water' && cell.x*SIZE>=left && cell.x*SIZE<=right)
        .sort((a,b)=>b[1].y-a[1].y);
      for(const [key] of water.slice(0,count)) cells.delete(key);
      return Math.max(0,water.length-count);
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
    function contact(x,y) {
      const nearby=[];
      for(let row=Math.max(1,Math.floor((y-19)/SIZE)+1);row<rows&&row*SIZE<y+19;row++) {
        for(let col=Math.max(1,Math.floor((x-10)/SIZE)+1);col<cols-1&&col*SIZE<x+10;col++) {
          const cell=cells.get(key(col,row));
          if(cell) nearby.push(cell);
        }
      }
      return nearby;
    }
    function pressure(c) { return flow.pressure(c.x,c.y); }
    function heatAt(x,y,strength=1) {
      for(const c of contact(x,y)) {
        const p=properties(c.id);
        const target=c.fuel>0?Math.max(145,p.ignition+33):125;
        if(c.temperature<target)c.temperature+=(target-c.temperature)*strength;
      }
    }
    function traction(x,y) {
      let glue=0, wet=0;
      for(const c of contact(x,y-5)) {
        if(c.type==='water')wet+=.09;
        if(c.activated&&c.type==='liquid')glue=Math.max(glue,properties(c.id).adhesion);
      }
      return { glue, speed:Math.max(.16,1-Math.min(.31,wet)-Math.max(0,glue-.42)*1.32) };
    }
    function displace(x,y,direction,strength) {
      if(!direction||strength<.12)return 0;
      const moved=new Set();
      const candidates=contact(x+direction*9,y-7)
        .sort((a,b)=>(b.x-a.x)*direction||b.y-a.y);
      for(const c of candidates) {
        const grain=['sand','ash','ice-shard'].includes(c.type);
        if(!grain&&!['water','liquid'].includes(c.type) || grain&&strength<.46)continue;
        if(moved.size>=Math.ceil(strength*5))break;
        if(!move(c,c.x+direction,c.y,moved))move(c,c.x+direction,c.y-1,moved);
      }
      return moved.size;
    }
    function luminous(left,right) {
      const areas=new Map();
      for(const c of cells.values()) {
        const x=c.x*SIZE;
        if(x<left||x>right||!c.activated)continue;
        const burning=c.fuel>0&&c.temperature>=properties(c.id).ignition;
        const material=catalog[c.id], mods=material?.effects||[material?.effect];
        const emissive=c.type!=='ash'&&c.type!=='smoke'&&mods.find(effect=>
          ((effect==='light'||effect==='beam')&&c.glow>0)||effect==='shock'&&c.charge>.22);
        const effect=burning||c.type==='liquid'&&c.temperature>220?'fire':emissive;
        if(!effect)continue;
        const key=Math.floor(x/36);
        if(!areas.has(key))areas.set(key,{x:x+2,y:c.y*SIZE-3,effect,remaining:effect==='light'||effect==='beam'?c.glow:Infinity,strength:burning?.63:.45});
      }
      return [...areas.values()];
    }
    function shatter(x,y,force) {
      for(const c of contact(x,y)) {
        if(!c.activated && catalog[c.id]?.trigger===3 && force>.1)c.fall=-1;
        if(!solid(c.type))continue;
        const p=properties(c.id);
        c.health-=force*(c.type==='ice'?.9:p.brittleness)/(1+p.strength);
        if(c.health<=0)change(c,c.type==='ice'?'ice-shard':'sand','Тяжёлый удар разрушил хрупкую опору.');
      }
    }
    function update(dt) { flow.advance(dt); accumulator+=dt; while(accumulator+1e-9>=STEP){step();accumulator-=STEP;} for(let i=events.length-1;i>=0;i--)if((events[i].life-=dt)<=0)events.splice(i,1); }
    const accents=[];
    function render(ctx,camera,width,t,capacity=0) {
      let count=0;
      // Reuse a bounded pool for the optional WebGL overlay. Canvas always
      // draws the material itself, including when zoomed or in a dark room.
      function accent(x,y,w,h,color,alpha,angle=0) {
        if(count>=capacity)return;
        const fx=accents[count++]??={};
        fx.x=x;fx.y=y;fx.w=w;fx.h=h;fx.color=color;fx.alpha=alpha;fx.angle=angle;
      }
      for(const p of flow.spray)if(p.x>=camera&&p.x<camera+width)
        accent(p.x,p.y,1,3,0xe4fdff,.8*(1-p.age/.42),-Math.atan2(p.vx,p.vy));
      ctx.save();ctx.translate(-Math.floor(camera),0);
      const blend = Math.max(0, Math.min(1, accumulator / STEP));
      function bank(c,dx) {
        const i=key(c.x+dx,c.y);
        if(cells.get(i-cols)?.type===c.type&&!cells.has(i-2*cols))return -SIZE/2;
        if(!cells.has(i)&&cells.get(i+cols)?.type===c.type)return SIZE/2;
        return 0;
      }
      for(const c of cells.values()) {
        const x=Math.round(((c.drawFromX ?? c.x)*(1-blend)+c.x*blend)*SIZE);
        const y=Math.round(((c.drawFromY ?? c.y)*(1-blend)+c.y*blend)*SIZE);
        if(x<camera-20||x>camera+width+20)continue;
        const p=properties(c.id);
        ctx.globalAlpha=gaseous(c.type)?.28+pressure(c)*.16:c.type==='water'?.68:.92;
        ctx.fillStyle=colors[c.type]||catalog[c.id]?.color||'#ddaaff';
        const sway=gaseous(c.type)?Math.sin(t*2+c.x+c.y)*2:0;
        if(count<capacity&&gaseous(c.type)) {
          const phase=(t*.83+c.x*.53+c.y*.17)%1;
          accent(x+sway+phase*3,y-phase*9,4+phase*3,3+phase*2,c.type==='steam'?0xe2fbff:0x9a8ba9,.36*(1-phase),sway*.22);
        }
        const free=(c.type==='water'||c.type==='liquid')&&!cells.has(key(c.x,c.y-1))&&!wall(c.x,c.y-1);
        if(c.type==='water') {
          const i=key(c.x,c.y);
          ctx.fillStyle=free?'#70cfed':cells.get(i-4*cols)?.type==='water'?'#297ba5':'#3aa2cc';
          if(cells.get(i-8*cols)?.type==='water')ctx.fillStyle='#285b8a';
          ctx.globalAlpha=.61;
        }
        if(!free)ctx.fillRect(x+sway,y,SIZE,gaseous(c.type)?SIZE+2:SIZE);
        if(c.type==='water'||c.type==='liquid') {
          if(free) {
            const a=y+Math.min(5,flow.height(x,y,t)+bank(c,-1));
            const b=y+Math.min(5,flow.height(x+SIZE,y,t)+bank(c,1));
            ctx.beginPath();ctx.moveTo(x,a);ctx.lineTo(x+SIZE,b);
            ctx.lineTo(x+SIZE,y+SIZE);ctx.lineTo(x,y+SIZE);ctx.fill();
            ctx.globalAlpha=.85;ctx.strokeStyle='#c2f6ff';ctx.lineWidth=1;
            ctx.beginPath();ctx.moveTo(x,a);ctx.lineTo(x+SIZE,b);ctx.stroke();
            if(count<capacity&&Math.cos(x*.17-t*2.5)>.22)
              accent(x,(a+b)*.5,5,1,0xebffff,.52,Math.atan2(b-a,SIZE));
            if(Math.sin(x*.14+t*2.1)>.25){ctx.globalAlpha=.28;ctx.fillStyle='#e2ffff';ctx.fillRect(x+1,(a+b)*.5+2,4,1);}
          } else if(c.type==='water'&&Math.sin(c.x*.98+c.y*3+t*2)>.93){
            ctx.globalAlpha=.18;ctx.fillStyle='#9eeeff';ctx.fillRect(x,y+2,4,1);
          }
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
      ctx.fillStyle='#b8f5ff';
      for(const p of flow.spray){ctx.globalAlpha=Math.max(0,1-p.age/.42);ctx.fillRect(p.x,p.y,2,2);}
      for(const e of events){ctx.globalAlpha=e.life;ctx.strokeStyle=colors[e.type]||'#e4caff';ctx.strokeRect(e.x-4-e.life*4,e.y-4-e.life*4,8+e.life*8,8+e.life*8);}
      ctx.restore();
      accents.length=count;
      return accents;
    }
    function snapshotOf(x,y,radius) {
      const rows=[];
      for (const cell of cells.values()) {
        if (radius && (Math.abs(cell.x*SIZE-x)>radius || Math.abs(cell.y*SIZE-y)>radius)) continue;
        rows.push(fields.map(k=>cell[k] ?? null));
      }
      return {version:6,tick,batch,cells:rows,pending:pending.filter(p=>!radius||Math.hypot(p.x-x,p.y-y)<radius).map(p=>({...p}))};
    }
    function submerged(x,y) {
      const col=Math.floor(x/SIZE),row=Math.floor(y/SIZE);
      return cells.get(key(col,row))?.type==='water';
    }
    return { update, apply, collect, drain, surface, wallAt, contact, shatter, render, put, cells, pressure, heatAt, traction, displace, luminous,
      snapshot:snapshotOf,updateGeometry,submerged,flow,
      pressureAt:(x,y)=>flow.pressure(Math.floor(x/SIZE),Math.floor(y/SIZE)),
      set stream(channel){stream=channel;},
      get mass(){return cells.size+pending.length;} };
  }
  globalThis.MaterialWorld={create,SIZE,STEP,geometryGrid,solid};
})();
