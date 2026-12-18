(() => {
  'use strict';
  const SIZE=3, STEP=1/30, MOTION=1/60;
  // Old saves and level definitions use six-pixel patches. Alchemy still
  // consumes the same volume per dose, independently of particle resolution.
  const PATCH=6, SCALE=PATCH/SIZE, DOSE=6*SCALE*SCALE;
  const colors = { water: '#54b5dd', ice: '#a1e2ed', 'ice-shard': '#c6f4ff', steam: '#d6e5ec', smoke: '#796d83', sand: '#cba36c', wood: '#a57c51', metal: '#9daab8', plant: '#77ad68', ash: '#8d7e83' };
  const fluid=type=>type==='water'||type==='liquid';
  const solid = type => ['ice', 'wood', 'metal', 'plant'].includes(type);
  const gaseous = type => ['steam', 'smoke'].includes(type);
  const fields=['x','y','type','id','temperature','fuel','charge','cold','life','health','activated','impulse',
    'solidType','vaporType','glow','batch','dose','fall'];
  // A moving ledge only changes its old and new grid cells. Overlapping terrain
  // keeps a separate count so that removing one support cannot erase another.
  function geometryGrid(area,cols,rows,light=false,pitch=SIZE) {
    const grid=new Uint16Array(cols*rows), previous=new WeakMap();
    function paint(box,amount){
      for(let y=box.top;y<box.bottom;y++)for(let x=box.left;x<box.right;x++)grid[y*cols+x]+=amount;
    }
    function update(b,added=area.platforms.includes(b)){
      const old=previous.get(b);
      const box=added && {
        left:Math.max(0,light?Math.floor(b.x/pitch):Math.ceil((b.x-(b.grade?pitch/2:0))/pitch)),
        right:Math.min(cols,light?Math.ceil((b.x+b.w)/pitch):b.grade?Math.ceil((b.x+b.w-pitch/2)/pitch):Math.floor((b.x+b.w)/pitch)),
        top:Math.max(0,Math.ceil(b.y/pitch)),bottom:Math.min(rows,Math.ceil((b.y+b.h)/pitch))
      };
      if(old && box && old.left===box.left && old.right===box.right && old.top===box.top && old.bottom===box.bottom)return;
      if(old)paint(old,-1);
      previous.delete(b);
      if(box){paint(box,1);previous.set(b,box);return {...box,old};}
    }
    for(const part of area.platforms)update(part,true);
    return {grid,update};
  }
  function create(area, catalog, snapshot, observe = () => {}, onActivate = () => {}) {
    const cells = new Map(), cols = Math.ceil(area.width / SIZE), rows = Math.ceil(354/SIZE);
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
    const wetLedges=new Map();
    function clearLedge(part,mask,released) {
      flow.displace(mask,released);
      for(const i of mask)if(fluid(cells.get(i)?.type)){
        wetLedges.set(part,{mask,released});
        return;
      }
      wetLedges.delete(part);
    }
    function updateGeometry(part,added=area.platforms.includes(part)) {
      const box=terrain.update(part,added);
      if(box||!added)flow.invalidate();
      if(!added)wetLedges.delete(part);
      if(!box)return;
      if(box.old) {
        const mask=new Set(),released=new Set();
        for(let y=box.top;y<box.bottom;y++)for(let x=box.left;x<box.right;x++){
          const i=key(x,y);
          if(blocked[i]===1&&!flow.occupied.has(i))mask.add(i);
        }
        for(let y=box.old.top;y<box.old.bottom;y++)for(let x=box.old.left;x<box.old.right;x++){
          if(!wall(x,y))released.add(key(x,y));
        }
        clearLedge(part,mask,released);
      }
      // Displace only particles actually covered by the new ledge.
      for(let row=box.top;row<box.bottom;row++)for(let x=box.left;x<box.right;x++) {
        const index=key(x,row), c=cells.get(index);
        if(!c||box.old&&fluid(c.type))continue;
        // Exit through the nearest face of the moving ledge. Never scan
        // through a separate roof or overwrite a packet already outside.
        const queue=[index],seen=new Set(queue);
        let exit;
        for(let k=0;k<queue.length&&exit===undefined;k++) {
          const i=queue[k];
          for(const d of [-cols,-1,1,cols]) {
            const j=i+d,xx=j%cols,yy=Math.floor(j/cols);
            if(outside(xx,yy)||seen.has(j)||flow.occupied.has(j))continue;
            if(!blocked[j]&&!cells.has(j)){exit=j;break;}
            if(blocked[j]===1&&xx>=box.left&&xx<box.right&&yy>=box.top&&yy<box.bottom) {
              seen.add(j);queue.push(j);
            }
          }
        }
        if(exit!==undefined) {
          cells.delete(index);
          c.drawFromX=c.x;c.drawFromY=c.y;
          c.x=exit%cols;c.y=Math.floor(exit/cols);
          cells.set(exit,c);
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
      flow.invalidate();
      cells.set(key(x, y), make(type, x, y, id, temp)); return true;
    }
    function putBlock(type,x,y,id,temp) {
      let count=0;
      for(let dx=0;dx<PATCH;dx+=SIZE)for(let dy=0;dy<PATCH;dy+=SIZE)
        if(put(type,x+dx,y+dy,id,temp))count++;
      return count;
    }
    if (snapshot?.cells) {
      const ratio=snapshot.version>=7 ? 1 : SCALE;
      for (const row of snapshot.cells) {
        const c = Array.isArray(row) ? Object.fromEntries(fields.map((k,i)=>[k,row[i]])) : {...row};
        c.glow ??= c.activated ? lightTime(c.id) : 0;
        const oldPoolProp = snapshot.version < 3 && area.pools.some(pool => {
          const x = c.x * PATCH;
          const y = c.y * PATCH;
          const pristine = c.health === 1 && c.temperature === ambient;
          const bankX=pool.x+pool.w+(c.type==='metal'?18:6);
          const nearBank=x===Math.floor(bankX/PATCH)*PATCH;
          const legacySand = c.type==='sand' && c.id==='quartz'
            && x >= pool.x-18 && x <= pool.x+6 && y >= pool.y-12 && y <= pool.y+6;
          return pristine && (legacySand || nearBank && y >= pool.y - 24 && y <= pool.y - 5
            && ((c.type === 'wood' && c.id === 'resin') || (c.type === 'metal' && c.id === 'iron')
              || (c.type === 'plant' && c.id === 'fungus')));
        });
        if(!catalog[c.id]||oldPoolProp)continue;
        for(let dx=0;dx<ratio;dx++)for(let dy=0;dy<ratio;dy++){
          const x=c.x*ratio+dx,y=c.y*ratio+dy;
          if(!outside(x,y))cells.set(key(x,y),ratio===1?c:{...c,x,y});
        }
      }
      for (const packet of snapshot.pending || []) {
        if(canPlace(packet))for(let i=0;i<ratio*ratio;i++)pending.push({...packet});
      }
    } else {
      for (const pool of area.pools) {
        for (let x = pool.x + 6; x < pool.x + pool.w - 6; x += SIZE) for (let dy = SIZE; dy <= 18; dy += SIZE) put('water', x, pool.y - dy);

      }
      for (const sample of area.materials || []) {
        for (let x=sample.x; x<sample.x+sample.w; x+=SIZE) {
          for(let dy=0;dy<PATCH;dy+=SIZE)put(sample.kind,x,sample.y+dy,sample.reagent,sample.temperature);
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
      flow.invalidate();
      c.type = type;
      if (message) notify(c, message);
      events.push({ x: c.x * SIZE + 3, y: c.y * SIZE, type, life: .65 });
    }
    // Trace from hand to target, including the first and last cells. Terrain
    // and materials share a grid. Bodies use their actual convex parts.
    let bodies,extraBarrier;
    function bind(objects,barrier,initialize=true) {
      bodies=objects;extraBarrier=barrier;
      objects.bind?.(api,initialize);
    }
    function obstacle(x,y,ignore) {
      const col=Math.floor(x/SIZE),row=Math.floor(y/SIZE),i=key(col,row);
      if(outside(col,row)||blocked[i]||extraBarrier?.(x,y))return 'terrain';
      const c=cells.get(i);
      if(c&&(solid(c.type)||settledSand(c)))return c;
      return bodies?bodies.at(x,y,ignore):flow.occupied.has(i);
    }
    function trace(ax,ay,bx,by,ignore) {
      const dx=bx-ax,dy=by-ay,n=Math.max(1,Math.ceil(Math.hypot(dx,dy)*2));
      let x=ax,y=ay;
      for(let k=0;k<=n;k++){
        const px=ax+dx*k/n,py=ay+dy*k/n;
        const hit=obstacle(px,py,ignore);
        if(hit)return {hit,x,y,px,py,vertical:dy!==0&&(!dx||!obstacle(px,y,ignore))};
        x=px;y=py;
      }
      return null;
    }
    function reaches(x,y,c) {
      const hit=trace(x,y,(c.x+.5)*SIZE,(c.y+.5)*SIZE);
      return !hit||hit.hit===c;
    }
    function neighbors(c) {
      const i=key(c.x,c.y);
      return [cells.get(i+1),cells.get(i-1),cells.get(i+cols),cells.get(i-cols)].filter(Boolean);
    }
    function density(c) {
      return c.type === 'metal' ? 7.8 : c.type === 'ice' ? .92 : gaseous(c.type) ? .02 : properties(c.id).density;
    }
    // A lateral opening can advance by one column per material step.
    // Otherwise an entire row can follow one vacated cell in scan order,
    // draining a distant bank in the same frame that a load moves.
    const vacated=new Set();
    function move(c, x, y, moved) {
      if (wall(x, y)) return false;
      if(x!==c.x&&fluid(c.type)&&vacated.has(key(x,y)))return false;
      if(x!==c.x&&y!==c.y&&wall(x,c.y)&&wall(c.x,y))return false;
      const target = cells.get(key(x,y));
      if (target) {
        const sinks=y>c.y&&density(c)>density(target)+.01;
        const rises=y<c.y&&density(c)<density(target)-.01;
        if(solid(target.type)||moved.has(target)||!(sinks||rises))return false;
      }
      flow.invalidate();
      const old = key(c.x,c.y);
      if (target) { target.x = c.x; target.y = c.y; cells.set(old,target); moved.add(target); }
      else {
        cells.delete(old);
        if(fluid(c.type))vacated.add(old);
      }
      c.x = x; c.y = y; cells.set(key(x,y),c); moved.add(c); return true;
    }
    function liquidHead(x, y, type) {
      let head = 0;
      while (head < 2 && head < y && cells.get(key(x, y - head - 1))?.type === type) head++;
      return head;
    }
    // Select the nearest downhill path before using the alternating tie
    // breaker. Otherwise a single crest can shuttle forever between two gaps.
    function dropDistance(c,dx) {
      if(gaseous(c.type))return 1;
      for(let distance=1;distance<=4*SCALE;distance++){
        const x=c.x+dx*distance;
        if(wall(x,c.y)||cells.has(key(x,c.y)))break;
        if(!wall(x,c.y+1)&&!cells.has(key(x,c.y+1)))return distance;
      }
      return Infinity;
    }
    function react(c,p,zone,near,moved) {
      if(c.glow>0)c.glow=Math.max(0,c.glow-STEP);
      if (zone?.kind==='cold'||zone?.kind==='heat') c.temperature+=(zone.strength-c.temperature)*.008/p.heatCapacity;
      if (area.lava?.length && Adventure.inside(area.lava,c.x*SIZE+SIZE/2,c.y*SIZE+SIZE/2)) c.temperature+=(400-c.temperature)*.24/p.heatCapacity;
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
    }
    // Smaller grains travel once per rigid-body tick. Thermal, electrical
    // and reaction rates still use the original 30 Hz clock.
    const orders=[];
    let pendingRevision=-1;
    let halfStep=snapshot?.halfStep===true;
    function step() {
      const chemistry=!halfStep;
      halfStep=!halfStep;
      if(chemistry)tick++;
      vacated.clear();
      const parity=tick%2;
      if(orders[parity]?.revision!==flow.revision||orders[parity].list.length!==cells.size) {
        const list=[...cells.values()].sort((a,b)=>b.y-a.y||(parity?a.x-b.x:b.x-a.x));
        orders[parity]={list,revision:flow.revision};
      }
      const {list}=orders[parity];
      const {moved}=flow;
      moved.clear();
      for (const c of list) { c.drawFromX = c.x; c.drawFromY = c.y; }
      // Wide ledges may need several disjoint passes to clear a row.
      // Retry before gravity, even after the platform has stopped.
      for(const [part,{mask,released}] of wetLedges)clearLedge(part,mask,released);
      let hasSolid=false,hasLiquid=false;
      if(chemistry&&tick%3===1)flow.chambers();
      // Pairwise heat exchange conserves heat before explicit fuel/cooling sources.
      if(chemistry)for (const c of list) {
        const p = properties(c.id);
        const i=key(c.x,c.y);
        for(let edge=0;edge<2;edge++){
          const n=cells.get(i+(edge?cols:1));
          if(!n||c.temperature===n.temperature&&c.charge===n.charge)continue;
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
        const passive=c.type==='water'&&c.activated&&!c.fuel&&c.temperature>p.melting&&c.temperature<p.boiling&&!c.cold&&!c.charge&&!c.glow&&!(c.impulse>.1)&&!area.lava?.length;
        const near = (!passive&&chemistry)||c.type==='sand'||p.adhesion>.5?neighbors(c):null;
        const zone=area.zones?.length?globalThis.Campaign?.zoneAt(area,c.x*SIZE,c.y*SIZE):null;
        if(chemistry&&(!passive||zone))react(c,p,zone,near??neighbors(c),moved);
        if(solid(c.type)) {
          hasSolid=true;
          if(chemistry&&tick%3===1&&c.type==='ice') {
            const stress=Math.max(pressure({x:c.x,y:c.y+1}),pressure({x:c.x,y:c.y-1}));
            if(stress>.65) {
              c.health-=.035*stress;
              if(c.health<=0)change(c,'ice-shard','Напор пара расколол ледяной свод.');
            }
          }
          continue;
        }
        if(fluid(c.type))hasLiquid=true;
        if (moved.has(c)) continue;
        if(c.type==='water'&&!stream&&!zone){
          const i=key(c.x,c.y);
          // Skip pressure-neutral interior water, including large deep lakes.
          if(cells.has(i-1)&&cells.has(i+1)&&cells.get(i+cols)?.type==='water'&&
            cells.get(i+cols-1)?.type==='water'&&cells.get(i+cols+1)?.type==='water')continue;
        }
        const mobile = !['sand','ash','ice-shard'].includes(c.type);
        if (mobile && !gaseous(c.type) && tick % (1+Math.floor(p.viscosity*5))) continue;
        if (p.adhesion > .5 && near.some(n => solid(n.type)) && tick % 5) continue;
        const direction = gaseous(c.type) || c.activated && p.gravity < -.45 && p.magic > .3 ? -1 : 1;
        if (stream && c.type==='water' && c.x*SIZE>=stream.start-SIZE && c.x*SIZE<stream.end) {
          if(move(c,c.x,c.y+1,moved))continue;
          if(tick%2===0 && !move(c,c.x+1,c.y,moved))move(c,c.x+1,c.y-1,moved);
          continue;
        }
        const driven=zone?.kind==='current' || zone?.kind==='draft' && gaseous(c.type);
        const side = driven ? Math.sign(zone.strength) : tick % 2 ? 1 : -1;
        if (driven && mobile && tick%4===0 && move(c,c.x+side,c.y,moved)) continue;
        if (move(c,c.x,c.y+direction,moved)) continue;
        if(c.type==='sand' && near.some(n=>n.type==='water') && (near.some(n=>n.type==='sand')||tick%4))continue;
        if (move(c,c.x+side,c.y+direction,moved) || move(c,c.x-side,c.y+direction,moved)) continue;
        if (mobile) {
          // A single drop can rest on a stepped hull even when the pool
          // is one cell below it. Let it join that pool over the lip.
          if(direction===1&&fluid(c.type)&&flow.occupied.has(key(c.x,c.y+1))){
            let joined=false;
            for(const dx of [side,-side]){
              const below=cells.get(key(c.x+dx,c.y+1));
              if(below?.type===c.type&&below.id===c.id&&move(c,c.x+dx,c.y,moved)){
                joined=true;break;
              }
            }
            if(joined)continue;
          }
          const forward=dropDistance(c,side),backward=dropDistance(c,-side);
          if(forward===Infinity&&backward===Infinity&&liquidHead(c.x,c.y,c.type)<2)continue;
          const dx=backward<forward?-side:side;
          if(!move(c,c.x+dx,c.y,moved))move(c,c.x-dx,c.y,moved);
        }
      }
      for (const [group,source] of activations) {
        const material=catalog[source.id];
        const x=source.x*SIZE+SIZE/2, y=source.y*SIZE+SIZE/2;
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
      if(hasLiquid&&!stream)flow.equalize(c=>{
        if(c.type==='water')return true;
        const p=properties(c.id);
        return !(p.gravity<-.45&&p.magic>.3)&&tick%(1+Math.floor(p.viscosity*5))===0;
      });
      if(pending.length&&pendingRevision!==flow.revision){
        // Retry each outlet once, regardless of how many doses await space.
        const waiting=pending.splice(0), blockedOutlets=new Set();
        for(const packet of waiting){
          const outlet=key(Math.floor(packet.x/SIZE),Math.floor(packet.y/SIZE));
          if(blockedOutlets.has(outlet)||!inject(packet)){
            blockedOutlets.add(outlet);pending.push(packet);
          }
        }
        pendingRevision=flow.revision;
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
    // Search along connected free space or through liquid, never across a
    // wall or a packed solid. Unplaced material stays at its original outlet.
    function slots(x,y,count) {
      const start=key(Math.floor(x/SIZE),Math.floor(y/SIZE));
      const queue=[start],seen=new Set(queue),result=[];
      for(let k=0;k<queue.length&&result.length<count;k++){
        const i=queue[k],col=i%cols,row=Math.floor(i/cols),c=cells.get(i);
        if(wall(col,row)||extraBarrier?.((col+.5)*SIZE,(row+.5)*SIZE)||
           c&&(solid(c.type)||settledSand(c)))continue;
        if(!c&&!trace(x,y,(col+.5)*SIZE,(row+.5)*SIZE))result.push(i);
        if(Math.abs(col-start%cols)+Math.abs(row-Math.floor(start/cols))>=24)continue;
        for(const d of [-cols,-1,1,cols])if(!seen.has(i+d)){seen.add(i+d);queue.push(i+d);}
      }
      return result;
    }
    function inject(packet,slot=slots(packet.x,packet.y,1)[0]) {
      const m=catalog[packet.id]; if (!m) return true;
      if(slot===undefined)return false;
      const x=slot%cols,y=Math.floor(slot/cols);
      flow.invalidate();
      const p=properties(packet.id);
      const type=packet.id==='water'||m.phase==='water'?'water':['steam','smoke','ice-shard'].includes(m.phase)?m.phase:m.liquid?'liquid':p.strength>.65?'metal':'sand';
      const c=make(type,x,y,packet.id,p.temperature);
      c.activated=packet.active ?? !m.trigger;
      c.dose=packet.dose??1;
      if(c.activated)energize(c,m);
      else {
        c.glow=0;
        c.batch=packet.batch;
      }
      cells.set(slot,c);
      return true;
    }
    function affectNearby(x,y,material,scale) {
      const mods=material.effects || [material.effect];
      const p=Alchemy.properties(material), radius=(material.radius||36)*Math.sqrt(scale);
      const targets=[...cells.values()].filter(c=>Math.hypot(c.x*SIZE-x,c.y*SIZE-y)<radius&&reaches(x,y,c));
      const totalWeight = Math.max(1, targets.reduce((sum,c)=>sum+1-Math.hypot(c.x*SIZE-x,c.y*SIZE-y)/(radius+1),0)/(SCALE*SCALE));
      for(const c of targets) {
        const falloff=1-Math.hypot(c.x*SIZE-x,c.y*SIZE-y)/(radius+1);
        if(mods.includes('frost')) c.cold+=1800*p.cold*(material.potency||1)*falloff*scale/totalWeight;
        if(mods.includes('fire')) c.temperature+=1800*p.fuel*(material.potency||1)*falloff*scale/totalWeight/properties(c.id).heatCapacity;
        if(mods.includes('water')) { c.temperature += (20-c.temperature)*.6*falloff*scale;  }
        // Collected charge enters via the injected dose and diffuses from there.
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
      const count=Math.max(1,Math.round(6*scale))*SCALE*SCALE;
      const originX=Math.max(SIZE,Math.min((cols-2)*SIZE,x));
      const originY=Math.max(SIZE,Math.min((rows-1)*SIZE,y));
      const space=slots(originX,originY,count);
      for(let i=0;i<count;i++) {
        const packet={x:originX,y:originY,id,batch:serial,dose:scale,active};
        if(i>=space.length||!inject(packet,space[i]))pending.push(packet);
      }
      return affected;
    }
    function collect(x,y,handX=x,handY=y,progress={}) {
      const distance=c=>Math.hypot(c.x*SIZE-x,c.y*SIZE-y);
      const groups=new Map();
      for(const cell of cells.values()) {
        if(solid(cell.type)||distance(cell)>=36||!reaches(handX,handY,cell))continue;
        const tag=[cell.id,cell.type,cell.activated].join('/');
        if(!groups.has(tag))groups.set(tag,[]);
        groups.get(tag).push(cell);
      }
      let group;
      for(const candidates of groups.values()) {
        if(!progress.count||candidates.length>progress.count){
          progress.count=candidates.length;progress.id=candidates[0].id;
        }
        if(candidates.length<DOSE)continue;
        candidates.sort((a,b)=>distance(a)-distance(b));
        if(!group||distance(candidates[0])<distance(group[0]))group=candidates.slice(0,DOSE);
      }
      if(!group)return null;
      flow.invalidate();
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
      flow.invalidate();
      for(const [key] of water.slice(0,count)) cells.delete(key);
      return Math.max(0,water.length-count);
    }
    // Sand keeps flowing in the material solver. It can bear a foot only
    // while the whole column underneath reaches a floor or a rigid body.
    function settledSand(c) {
      if(c?.type!=='sand')return false;
      for(let y=c.y+1;y<rows;y++){
        if(wall(c.x,y))return true;
        const type=cells.get(key(c.x,y))?.type;
        if(type!=='sand')return solid(type);
      }
      return true;
    }
    function sweepSand(mask){
      let resistance=0;
      for(const i of mask||[]){
        const c=cells.get(i);
        if(c?.type!=='sand')continue;
        resistance++;
        // Move trapped loose grains toward an open face, one cell per tick.
        if(flow.moved.has(c))continue;
        for(const d of [-cols,-1,1,cols]){
          const j=i+d;
          if(blocked[j]||outside(j%cols,Math.floor(j/cols))||cells.has(j))continue;
          if(flow.occupied.has(j)&&(!flow.occupied.has(i-cols)||d!==-cols))continue;
          cells.delete(i);c.x=j%cols;c.y=Math.floor(j/cols);
          cells.set(j,c);flow.moved.add(c);flow.invalidate();break;
        }
      }
      return resistance;
    }
    function sandSurface(x,from,to,halfWidth=0) {
      const left=Math.max(1,Math.floor((x-halfWidth)/SIZE));
      const right=Math.min(cols-2,halfWidth?Math.ceil((x+halfWidth)/SIZE)-1:left);
      for(let row=Math.max(1,Math.floor(from/SIZE));row<rows&&row*SIZE<=to;row++){
        for(let col=left;col<=right;col++)if(settledSand(cells.get(key(col,row))))return row*SIZE;
      }
      return null;
    }
    function surface(x,from,to,halfWidth=0) {
      if(to<from)return null;
      const col=Math.floor(x/SIZE);
      for(let row=Math.max(0,Math.floor(from/SIZE));row<=Math.min(rows-1,Math.ceil(to/SIZE));row++) {
        const c=cells.get(key(col,row));
        if(row*SIZE<from-.5||row*SIZE>to)continue;
        if(c&&(solid(c.type)||settledSand(c)))return row*SIZE;
        if(halfWidth&&sandSurface(x,row*SIZE,row*SIZE,halfWidth)!==null)return row*SIZE;
      }
      return null;
    }
    function wallAt(x,feet,height=19) {
      const col=Math.floor(x/SIZE);
      for(let row=Math.floor((feet-height)/SIZE);row<Math.floor((feet-2)/SIZE);row++){
        const c=cells.get(key(col,row)); if(c&&(solid(c.type)||settledSand(c)))return c;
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
        if(!reaches(x,y,c))continue;
        const p=properties(c.id);
        const target=c.fuel>0?Math.max(145,p.ignition+33):125;
        if(c.temperature<target)c.temperature+=(target-c.temperature)*strength;
      }
    }
    function traction(x,y) {
      let glue=0, wet=0;
      for(const c of contact(x,y-5)) {
        if(fluid(c.type))wet+=.09/(SCALE*SCALE);
        if(c.activated&&c.type==='liquid')glue=Math.max(glue,properties(c.id).adhesion);
      }
      return { glue, speed:Math.max(.16,1-Math.min(.31,wet)-Math.max(0,glue-.42)*1.32) };
    }
    function displace(x,y,direction,strength) {
      if(!direction||strength<.12)return 0;
      // Creatures, gravity and rigid bodies share the same movement budget.
      // A second creature cannot pass the same packet on again this frame.
      const {moved}=flow;
      const before=moved.size;
      let wake=false;
      const candidates=contact(x+direction*9,y-7)
        .sort((a,b)=>(b.x-a.x)*direction||b.y-a.y);
      for(const c of candidates) {
        if(moved.has(c))continue;
        const grain=['sand','ash','ice-shard'].includes(c.type);
        if(!grain&&!fluid(c.type) || grain&&strength<.46)continue;
        if(moved.size-before>=Math.ceil(strength*5))break;
        if(move(c,c.x+direction,c.y,moved))continue;
        if(grain)move(c,c.x+direction,c.y-1,moved);
        else if(!wake&&!wall(c.x,c.y-1)&&!cells.has(key(c.x,c.y-1))) {
          // A full pool has no room to move horizontally. Form a small
          // surface wake instead of lifting a whole packet over a neighbour.
          flow.ripple(c.x*SIZE+SIZE/2,c.y*SIZE,Math.min(1.3,strength));
          wake=true;
        }
      }
      return moved.size-before;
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
    function update(dt) { flow.advance(dt); accumulator+=dt; while(accumulator+1e-9>=MOTION){step();accumulator-=MOTION;} for(let i=events.length-1;i>=0;i--)if((events[i].life-=dt)<=0)events.splice(i,1); }
    // Resolve the moving boundary at native pixel precision.
    const pitch=1;
    let surfaceLayer;
    let coverage=new Float32Array(0), peak, pigment;
    function drawFluid(ctx,camera,width,blend,t,accent) {
      const left=Math.floor(camera/pitch)*pitch-12;
      const stride=Math.ceil(width/pitch)+26, height=rows*SIZE/pitch;
      const length=stride*height;
      if(coverage.length<length) {
        coverage=new Float32Array(length);
        peak=new Float32Array(length);
        pigment=new Array(length);
      }
      coverage.fill(0,0,length);peak.fill(0,0,length);
      let lo=height,hi=0;
      for(const c of cells.values()) {
        if(!fluid(c.type))continue;
        const x=((c.drawFromX??c.x)*(1-blend)+c.x*blend)*SIZE+SIZE/2;
        if(x<left+6||x>left+stride*pitch-6)continue;
        const y=((c.drawFromY??c.y)*(1-blend)+c.y*blend)*SIZE+SIZE/2;
        const color=c.type==='water'?null:catalog[c.id]?.color||'#ddaaff';
        const start=Math.floor((x-left)/pitch)-3;
        const top=Math.max(0,Math.floor(y/pitch)-3),end=Math.min(height,top+7);
        lo=Math.min(lo,top);hi=Math.max(hi,end);
        for(let v=top;v<end;v++) {
          const wy=1-Math.abs(v*pitch+.5-y)/SIZE;
          if(wy<=0)continue;
          for(let u=start;u<=start+6;u++) {
            const w=wy*(1-Math.abs(left+u*pitch+.5-x)/SIZE);
            if(w<=0)continue;
            const i=v*stride+u;
            coverage[i]+=w;
            if(w>peak[i]){peak[i]=w;pigment[i]=color;}
          }
        }
      }
      const filled=i=>i>=0&&i<length&&coverage[i]>.43;
      // The collision grid excludes entire cells. Trace the actual rotated
      // hull at pixel centres so its wet underside joins the pool without a
      // stair-stepped strip of background. This pass never creates particles.
      const wetEdge=new Map();
      for(const polygon of flow.hulls){
        let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
        for(const p of polygon){
          minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);
          minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);
        }
        if(maxX<left||minX>=left+stride)continue;
        const line=flow.waterline(minX,maxX,minY,maxY);
        if(line===null||line>maxY+1)continue;
        for(let u=Math.max(1,Math.floor(minX-left)-SIZE);u<stride-1&&u+left<maxX+SIZE;u++){
          const x=Math.min(maxX-.01,Math.max(minX+.01,left+u+.5));
          let first=Infinity,last=-Infinity;
          for(let k=0;k<polygon.length;k++){
            const a=polygon[k],b=polygon[(k+1)%polygon.length];
            if(a.x===b.x||x<Math.min(a.x,b.x)||x>Math.max(a.x,b.x))continue;
            const y=a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x);
            first=Math.min(first,y);last=Math.max(last,y);
          }
          // Include the coarse mask's rim as well as the exact outline:
          // a tilted corner can be part of a cell outside the polygon.
          const col=Math.floor((left+u)/SIZE);
          if(left+u+.5<minX||left+u+.5>maxX)first=last=line;
          for(let row=Math.floor(minY/SIZE)-1;row<=Math.floor(maxY/SIZE)+1;row++){
            if(!flow.occupied.has(key(col,row)))continue;
            first=Math.min(first,row*SIZE);
            last=Math.max(last,(row+1)*SIZE);
          }
          if(last<line-2*SIZE)continue;
          last=Math.max(last,line);
          const start=Math.max(0,Math.floor(Math.max(first-.5,line)));
          // Only extend up from existing liquid directly below the hull.
          let end=Math.max(start,Math.ceil(last));
          while(end<height&&end<=last+2*SIZE&&!filled(end*stride+u)){
            const at=key(Math.floor(x/SIZE),Math.floor(end/SIZE));
            if(blocked[at]||solid(cells.get(at)?.type))break;
            end++;
          }
          if(end>=height||!filled(end*stride+u))continue;
          let sealed=false;
          for(let row=Math.floor(start/SIZE);row*SIZE<end;row++){
            const at=key(col,row);
            if(blocked[at]||solid(cells.get(at)?.type)){sealed=true;break;}
          }
          if(sealed)continue;
          const color=pigment[end*stride+u];
          // A grid corner under the top of a tilted crate may lie inside
          // its dry silhouette. Clip just that rim to the actual waterline.
          for(let v=Math.max(0,Math.floor(first),start-2*SIZE);v<start;v++){
            const at=key(col,Math.floor(v/SIZE));
            if(flow.occupied.has(at)||flow.occupied.has(at-cols)||flow.occupied.has(at-2*cols))coverage[v*stride+u]=0;
          }
          for(let v=start;v<end;v++){
            const i=v*stride+u;
            if(!filled(i)){coverage[i]=1;pigment[i]=color;}
          }
          if(first<=line+.5)wetEdge.set(start*stride+u,line);
          lo=Math.min(lo,start);
        }
      }
      // Follow a connected free surface, averaging the local crest rather
      // than drawing every displaced packet as a full-height step. Stop at
      // a hull, a bank, a different pigment, a thin film or a waterfall.
      function surfaceY(u,v,color) {
        const radius=7;
        let sum=v*(radius+1),weight=radius+1;
        for(const sign of [-1,1]) {
          let row=v;
          for(let d=1;d<=radius;d++) {
            const col=u+sign*d;
            if(col<1||col>=stride-1)break;
            const last=row;
            if(filled(row*stride+col)){
              while(row>v-9&&filled((row-1)*stride+col))row--;
            } else {
              while(row<v+9&&!filled(row*stride+col))row++;
            }
            const j=row*stride+col, overlap=Math.max(row,last)*stride+col;
            if(!filled(j)||filled(j-stride)||pigment[j]!==color||
              !filled(overlap)||!filled(overlap-sign)||!filled(j+3*stride)||
              wall(Math.floor((left+col*pitch)/SIZE),Math.floor((row*pitch-1)/SIZE)))break;
            const w=radius+1-d;
            sum+=row*w;weight+=w;
          }
        }
        return sum*pitch/weight;
      }
      for(let u=2;u<stride-2;u++) {
        const x=left+u*pitch;
        for(let v=lo;v<hi;) {
          const i=v*stride+u;
          if(!filled(i)){v++;continue;}
          const start=v,color=pigment[i];
          do{v++;}while(v<hi&&filled(v*stride+u)&&pigment[v*stride+u]===color);
          const y=start*pitch, bottom=v*pitch;
          const edge=wetEdge.get(i);
          const col=Math.floor(x/SIZE);
          const free=!filled(i-stride)&&(edge!==undefined||!wall(col,Math.floor((y-1)/SIZE)));
          const level=free ? edge??flow.levelAt(col,Math.round(y/SIZE)) : null;
          const surface=level??(free&&v-start>3?surfaceY(u,start,color):y);
          const top=free?Math.min(bottom-1,surface+flow.height(x,y,t)):y;
          if(free&&v-start<=3&&!filled(i-2)&&!filled(i+2)){
            ctx.fillStyle=color||'#75d4f5';ctx.globalAlpha=.76;
            ctx.fillRect(x,top,pitch,Math.max(1,bottom-top));
            continue;
          }
          ctx.globalAlpha=color ? .78 : .62;
          ctx.fillStyle=color||'#3496bf';
          ctx.fillRect(x,top,pitch,bottom-top);
          if(!color&&bottom-top>10) {
            ctx.fillStyle='#153c70';
            // Align depth bands across columns. A fractional surface must
            // not move every shading seam all the way down to the lake bed.
            for(let line=Math.ceil((top+6)/4)*4;line<bottom;line+=4) {
              ctx.globalAlpha=Math.min(.56,(line-top-6)*.009);
              ctx.fillRect(x,line,pitch,Math.min(4,bottom-line));
            }
          }
          if(!free)continue;
          ctx.globalAlpha=.85;ctx.fillStyle=color?'#fceaff':'#bcf7ff';
          ctx.fillRect(x,top,pitch,1);
          if(bottom-top>4){
            ctx.globalAlpha=.19;ctx.fillRect(x,top+1,pitch,2);
            if(Math.sin(x*.15+t*2)>.72)accent(x,top,pitch,1,0xebffff,.52);
          }
        }
      }
    }

    function grains(ctx,c,x,y) {
      const sand=c.type==='sand', i=key(c.x,c.y);
      const above=cells.get(i-cols)?.type===c.type;
      const packed=!above&&sand&&settledSand(c);
      if(!above&&sand&&!packed){
        ctx.fillStyle='#be905f';ctx.fillRect(x+1,y-2,1,1);
      }
      const shades=sand?['#a5784a','#c7975c','#d9af71','#eed096']:['#7c7785','#94868b','#afa0a0','#cec1b5'];
      for(let dx=0;dx<SIZE;dx++) {
        const d=dx===0?-1:dx===SIZE-1?1:0;
        const slope=above||!d?0:cells.get(i+d-cols)?.type===c.type?-1:
          !cells.has(i+d)&&cells.get(i+d+cols)?.type===c.type?1:0;
        for(let dy=slope;dy<SIZE;dy++){
          const seed=Math.imul(i*23+dx*7+dy,0x45d9f3b);
          ctx.fillStyle=shades[packed&&dy===slope?3:(seed>>>23)%3];
          ctx.fillRect(x+dx,y+dy,1,1);
        }
      }
    }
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
      const blend = Math.max(0, Math.min(1, accumulator / MOTION));
      // Compose translucent columns at native scale before zooming. Scaling
      // the columns individually leaves seams from antialiasing at their edges.
      if(typeof document!=='undefined'&&ctx.getTransform?.()?.a!==1) {
        surfaceLayer??=document.createElement('canvas');
        const w=Math.ceil(width)+32;
        if(surfaceLayer.width<w||surfaceLayer.height!==rows*SIZE) {
          surfaceLayer.width=w;surfaceLayer.height=rows*SIZE;
        }
        const layer=surfaceLayer.getContext('2d'), origin=Math.floor(camera)-16;
        layer.clearRect(0,0,w,surfaceLayer.height);
        layer.save();layer.translate(-origin,0);
        drawFluid(layer,camera,width,blend,t,accent);
        layer.restore();
        ctx.drawImage(surfaceLayer,0,0,w,surfaceLayer.height,origin,0,w,surfaceLayer.height);
      } else drawFluid(ctx,camera,width,blend,t,accent);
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
        if(c.type==='sand'||c.type==='ash')grains(ctx,c,x,y);
        else if(gaseous(c.type)) {
          ctx.beginPath();ctx.arc(x+SIZE/2+sway,y+SIZE/2,1.9,0,Math.PI*2);ctx.fill();
        } else if(c.type==='ice-shard') {
          ctx.beginPath();ctx.moveTo(x,y+3);ctx.lineTo(x+1,y);ctx.lineTo(x+3,y+2);ctx.fill();
        } else if(solid(c.type)) {
          const i=key(c.x,c.y),top=cells.get(i-cols)?.type!==c.type;
          const left=top&&cells.get(i-1)?.type!==c.type?1:0;
          const right=top&&cells.get(i+1)?.type!==c.type?1:0;
          ctx.fillRect(x,y+1,SIZE,SIZE-1);ctx.fillRect(x+left,y,SIZE-left-right,1);
          ctx.globalAlpha=.6;ctx.fillStyle=top?'#fffbd9':'#254a6c';
          if(top)ctx.fillRect(x+left,y,SIZE-left-right,1);
          if(c.type==='ice') {
            ctx.globalAlpha=.42;ctx.strokeStyle=c.temperature>0?'#48718f':'#eaffff';ctx.lineWidth=1;
            if((c.x+c.y)%3===0) {
              ctx.beginPath();ctx.moveTo(x,y+3);ctx.lineTo(x+1,y+1);ctx.lineTo(x+3,y+2);ctx.stroke();
            }
          } else {
            ctx.globalAlpha=.33;ctx.fillStyle='#372338';
            ctx.fillRect(x+(i%2),y+1+i%2,2,1);
          }
        } else if(p.viscosity>.5){ctx.globalAlpha=.4;ctx.fillStyle='#ffdcaa';ctx.fillRect(x+1,y+1,1,1);}
        if(c.fuel>0&&c.temperature>=p.ignition) {
          const h=5+Math.sin(t*13+c.x)*3;ctx.globalAlpha=.85;
          ctx.fillStyle='#fa703e';ctx.fillRect(x,y-h,SIZE,h);ctx.fillStyle='#ffe1a0';ctx.fillRect(x+2,y-h/2,2,h/2);
        }
        if(c.charge>.2) {
          ctx.globalAlpha=Math.min(.9,c.charge/2);ctx.strokeStyle='#e7faff';ctx.beginPath();
          ctx.moveTo(x,y+2);ctx.lineTo(x+1,y+(Math.floor(t*12)%2?0:3));ctx.lineTo(x+3,y+2);ctx.stroke();
        }
        if(!c.activated){ctx.globalAlpha=.6+.3*Math.sin(t*4);ctx.fillStyle='#ffffff';ctx.fillRect(x+1,y+1,1,1);}
      }
      ctx.fillStyle='#b8f5ff';
      for(const p of flow.spray){ctx.globalAlpha=Math.max(0,1-p.age/.42);ctx.fillRect(p.x,p.y,1,1);}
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
      return {version:7,tick,halfStep,batch,cells:rows,pending:pending.filter(p=>!radius||Math.hypot(p.x-x,p.y-y)<radius).map(p=>({...p}))};
    }
    function submerged(x,y) {
      return flow.immersed(x,y);
    }
    if(snapshot?.cells)flow.equalize(undefined,true);
    const api={bind,trace,slots,settledSand,sweepSand,update, apply, collect, drain, surface, sandSurface, wallAt, contact, shatter, render, put, cells, pressure, heatAt, traction, displace, luminous,
      snapshot:snapshotOf,putBlock,updateGeometry,submerged,flow,
      pressureAt:(x,y)=>flow.pressure(Math.floor(x/SIZE),Math.floor(y/SIZE)),
      set stream(channel){stream=channel;},
      get mass(){return cells.size+pending.length;} };
    return api;
  }
  globalThis.MaterialWorld={create,SIZE,STEP,DOSE,geometryGrid,solid,fluid};
})();
