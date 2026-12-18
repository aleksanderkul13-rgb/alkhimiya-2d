(() => {
  'use strict';
  const STEP = 1 / 60;
  const falling = type => type === 'rock' || type === 'icicle';
  const once = type => falling(type) || type === 'cart';
  const hold = { rock: .77, icicle: .63, cart: 2, jet: .88, spore: 1.2, shell: .63, beam: .9 };
  const hit = { jet: 'fire', spore: 'venom', beam: 'shock', icicle: 'frost' };
  const clamp = (n,min,max) => Math.min(max,Math.max(min,n));

  function create(area, saved, sound = () => {}, positions = {}) {
    const matter = globalThis.Matter;
    const engine = matter?.Engine.create({ gravity: { x: 0, y: area.gravity, scale: .0009 }, enableSleeping: true });
    const traps = area.traps.map(trap => ({...trap, phase: saved[trap.id] ? 'spent' : 'ready', time: 0}));
    const objects = [];
    const size=MaterialWorld.SIZE,cols=Math.ceil(area.width/size);
    const plates = (area.mechanisms || []).filter(item=>item.kind==='plate');
    let tether,world;
    function at(x,y,ignore){
      return objects.find(item=>{
        const {body}=item,b=body.bounds;
        return item!==ignore&&x>=b.min.x&&x<=b.max.x&&y>=b.min.y&&y<=b.max.y&&
          parts(body).some(p=>matter.Vertices.contains(p.vertices,{x,y}));
      });
    }
    function obstruction(x,y,item,p=item.body.position){
      if(world)return world.trace(x,y,p.x,p.y,item);
      const n=Math.ceil(Math.hypot(p.x-x,p.y-y));
      for(let k=0;k<n;k++){
        const px=x+(p.x-x)*k/n,py=y+(p.y-y)*k/n;
        if(area.platforms.some(b=>px>=b.x&&px<b.x+b.w&&py>=b.y&&py<b.y+b.h)||at(px,py,item))return {x:px,y:py};
      }
    }
    function targetFor(player){
      const candidates=objects.filter(item=>!item.trap&&(!item.body.isStatic||item.moored))
        .map(item=>({item,distance:Math.hypot(item.body.position.x-player.x,item.body.position.y-player.y+15)}))
        .filter(({distance})=>distance<110).sort((a,b)=>a.distance-b.distance);
      const x=player.x,y=player.y-15;
      for(const target of candidates){
        const {item}=target,p=item.body.position;
        if(!obstruction(x,y,item))return target;
        // A visible corner can be hooked even when the centre is in cover.
        for(const part of parts(item.body))for(const vertex of part.vertices){
          const point={x:vertex.x*.95+part.position.x*.05,y:vertex.y*.95+part.position.y*.05};
          const distance=Math.hypot(point.x-x,point.y-y);
          if(distance<110&&!obstruction(x,y,item,point))return {item,distance,point};
        }
      }
    }
    // Intersect the whole shoulder span with the underside of each convex
    // part. Include edges of a rotating hull and downward motion since last tick.
    function underside(x,head,next,half=5){
      let limit=null;
      for(const item of objects){
        const {body}=item;
        if(item.trap||body.bounds.max.x<x-half||body.bounds.min.x>x+half||body.bounds.max.y<next)continue;
        for(const part of parts(body)){
          let bottom=-Infinity;
          for(let k=0;k<part.vertices.length;k++){
            const a=part.vertices[k],b=part.vertices[(k+1)%part.vertices.length];
            if(Math.abs(a.x-x)<=half)bottom=Math.max(bottom,a.y);
            for(const px of [x-half,x+half])if((a.x-px)*(b.x-px)<0)
              bottom=Math.max(bottom,a.y+(b.y-a.y)*(px-a.x)/(b.x-a.x));
          }
          const sweep=1+Math.abs(body.position.y-item.prevY)+Math.abs(body.angle-item.prevAngle)*(body.bounds.max.x-body.bounds.min.x);
          if(bottom>=next&&bottom<=head+sweep)limit=Math.max(limit??-Infinity,bottom);
        }
      }
      return limit;
    }
    let remaining = 0;
    let clock = 0;
    const platforms=new Map();
    function updateGeometry(part,added=area.platforms.includes(part)) {
      if (!engine) return;
      const body=platforms.get(part);
      const center={x:part.x+part.w/2,y:part.y+part.h/2};
      if (!added) {
        if(body)matter.Composite.remove(engine.world,body);
        platforms.delete(part);
      } else if (body) {
        matter.Body.setPosition(body,center);
      } else {
        const support=matter.Bodies.rectangle(center.x,center.y,part.w,part.h,{isStatic:true,friction:.58});
        platforms.set(part,support);
        matter.Composite.add(engine.world,support);
      }
    }
    let built=false;
    function build() {
      if(built||!engine)return;
      built=true;
      for(const part of area.platforms)updateGeometry(part,true);
    }
    function rebuild(old,added) {
      if(!built)return;
      for(const p of old)updateGeometry(p,false);
      for(const p of added)updateGeometry(p,true);
      for(const item of objects)if(!item.body.isStatic)matter.Sleeping.set(item.body,false);
    }
    // Only solid cells within reach of moving bodies need Matter fixtures.
    // The cellular world keeps their temperature, phase and mass.
    const supports=new Map();
    function syncSupports(physics) {
      if(!physics?.cells||(!objects.length&&!supports.size))return;
      const wanted=new Set(),padding=Math.ceil(12/size);
      for(const {body} of objects) {
        const {min,max}=body.bounds;
        for(let y=Math.max(1,Math.floor(min.y/size)-padding);y<=Math.ceil((max.y+Math.max(0,body.velocity.y))/size)+padding;y++)
          for(let x=Math.max(1,Math.floor(min.x/size)-padding);x<=Math.min(cols-2,Math.ceil(max.x/size)+padding);x++) {
            const i=y*cols+x;
            const c=physics.cells.get(i);
            if(!c||!MaterialWorld.solid(c.type)&&!physics.settledSand(c))continue;
            // Only boundary grains need a fixture. A removed row exposes
            // the next one on this same tick.
            if(c.type==='sand'&&[i-cols,i-1,i+1,i+cols].every(j=>physics.cells.get(j)?.type==='sand'))continue;
            wanted.add(i);
            if(supports.has(i))continue;
            const fixture=matter.Bodies.rectangle((x+.5)*size,(y+.5)*size,size,size,{isStatic:true,friction:c.type==='ice'?.04:.58});
            supports.set(i,fixture);
            matter.Composite.add(engine.world,fixture);
          }
      }
      for(const [i,fixture] of supports)if(!wanted.has(i)){
        matter.Composite.remove(engine.world,fixture);
        supports.delete(i);
        for(const {body} of objects)if(body.isSleeping&&body.bounds.min.x<fixture.bounds.max.x&&body.bounds.max.x>fixture.bounds.min.x)
          matter.Sleeping.set(body,false);
      }
    }
    function slab(id,list,cols) {
      if(!engine||!list.length||positions[id]?.durability===0){destroyed.add(id);return;}
      const body=Fracture.shape(list,cols,matter);
      const home={...body.position}, saved=positions[id];
      if(saved) {
        matter.Body.setPosition(body,{x:saved.x,y:saved.y});
        matter.Body.setAngle(body,saved.angle||0);
      }
      register(body,{kind:'slab',id,home,durability:saved?.durability??1,units:list.length});
    }
    function parts(body){return body.parts.length>1?body.parts.slice(1):[body];}
    function topAt(item,x) {
      const b=item.body;
      if(x<b.bounds.min.x||x>b.bounds.max.x)return Infinity;
      let top=Infinity;
      for(const part of parts(b))for(let i=0;i<part.vertices.length;i++) {
        const a=part.vertices[i],z=part.vertices[(i+1)%part.vertices.length];
        if(a.x===z.x||x<Math.min(a.x,z.x)||x>Math.max(a.x,z.x))continue;
        top=Math.min(top,a.y+(z.y-a.y)*(x-a.x)/(z.x-a.x));
      }
      return top;
    }
    function pins(item,ends=[true,true]) {
      const {body,home}=item;
      item.ropes=[-1,1].map((sign,i)=>{
        if(!ends[i])return null;
        const joint=matter.Constraint.create({bodyB:body,pointB:{x:sign*72,y:0},
          pointA:{x:home.x+sign*72,y:home.y-66},length:66,stiffness:.9,damping:.28});
        matter.Composite.add(engine.world,joint);
        return joint;
      });
    }
    function sever(x,y,r) {
      for(const item of objects)if(item.ropes)for(const [i,rope] of item.ropes.entries()) {
        if(!rope)continue;
        const a=rope.pointA,b=matter.Constraint.pointBWorld(rope);
        const t=clamp(((x-a.x)*(b.x-a.x)+(y-a.y)*(b.y-a.y))/Math.max(1,(b.x-a.x)**2+(b.y-a.y)**2),0,1);
        if(Math.hypot(x-a.x-(b.x-a.x)*t,y-a.y-(b.y-a.y)*t)>r)continue;
        matter.Composite.remove(engine.world,rope);
        matter.Sleeping.set(item.body,false);
        item.ropes[i]=null;
        return true;
      }
      return false;
    }

    // Matter mutates its vertices on each step. Retain the actual collision
    // polygons at the pose used for both displacement and drawing.
    function rasterize(item,parts,mask,hulls) {
      const {body}=item,{min,max}=body.bounds;
      for(const part of parts)hulls.push(part.vertices.map(({x,y})=>({x,y})));
      // At rest the same cells can be reused even if the body is awake.
      if(item.mask&&item.maskX===body.position.x&&item.maskY===body.position.y&&item.maskAngle===body.angle){
        for(const i of item.mask)mask.push(i);
        return;
      }
      const candidates=[],next=new Set();
      const convex=parts.length===1;
      const edges=convex&&body.vertices.map((a,i,v)=>{
        const b=v[(i+1)%v.length],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
        return {x:a.x,y:a.y,nx:-dy/len,ny:dx/len};
      });
      // Rank cells by signed distance to the true edges. Keeping the number
      // constant prevents a rotating load from pumping water on grid crossings.
      for(let row=Math.max(1,Math.floor(min.y/size)-1);row<=Math.floor(max.y/size)+1;row++)
        for(let col=Math.max(1,Math.floor(min.x/size)-1);col<=Math.min(cols-2,Math.floor(max.x/size)+1);col++) {
          // A flat deck can span more than fifty columns. Stagger the
          // sampling height across them so the whole row cannot enter or
          // leave the pool in a single frame when the deck bobs.
          const phase=item.kind==='bridge' ? ((col*13)%31-15)/31 : 0;
          const i=row*cols+col,x=(col+.5)*size,y=(row+.5+phase)*size;
          if(convex) {
            let margin=Infinity;
            for(const e of edges)margin=Math.min(margin,(x-e.x)*e.nx+(y-e.y)*e.ny);
            if(margin>=-size*.75)candidates.push({i,score:margin+(item.mask?.has(i)?size*.14:0)});
          } else if(parts.some(part=>matter.Vertices.contains(part.vertices,{x,y})))next.add(i);
        }
      if(convex){
        candidates.sort((a,b)=>b.score-a.score);
        const count=Math.min(candidates.length,Math.round(body.area/(size*size)));
        for(let n=0;n<count;n++)next.add(candidates[n].i);
      }
      item.mask=next;
      item.maskX=body.position.x;item.maskY=body.position.y;item.maskAngle=body.angle;
      for(const i of next)mask.push(i);
    }

    // Clip a rotated hull to the water plane. Polygon area and centroid vary
    // continuously even if a crate tips onto its side or a rope is severed.
    function submergedPolygon(vertices,line) {
      const clipped=[];
      let a=vertices[vertices.length-1];
      for(const b of vertices) {
        if((a.y<line)!==(b.y<line)){
          const t=(line-a.y)/(b.y-a.y);
          clipped.push({x:a.x+(b.x-a.x)*t,y:line});
        }
        if(b.y>=line)clipped.push(b);
        a=b;
      }
      return clipped;
    }

    function buoyancy(item,physics,mask,hulls,riders,zone) {
      const {body,kind}=item, p=body.position, {min,max}=body.bounds;
      const flow=physics?.flow;
      if(!flow)return;
      const occupied=parts(body);
      rasterize(item,occupied,mask,hulls);
      const floating=kind==='float'||kind==='crate'||kind==='bridge';
      let total=0,wet=0,cx=0,cy=0;
      const stride=body.area>1400?5:3;
      for(let y=min.y+stride/2;y<max.y;y+=stride)for(let x=min.x+stride/2;x<max.x;x+=stride) {
        if(!occupied.some(part=>matter.Vertices.contains(part.vertices,{x,y})))continue;
        total++;
        if(flow.immersion(x,y)){wet++;cx+=x;cy+=y;}
      }
      const line=floating&&wet ? flow.waterline(min.x,max.x,min.y,max.y) : null;
      if(line!==null) {
        // Filter cell-scale ripples, but react immediately to a rapid rise
        // or a breach that drops the surface by several cells.
        item.line=item.line===undefined||Math.abs(item.line-line)>2*size ? line : item.line+(line-item.line)*.24;
        const clipped=submergedPolygon(body.vertices,item.line);
        total=body.area;
        wet=clipped.length<3?0:matter.Vertices.area(clipped);
        if(wet<.001)wet=0;
        else if(total-wet<.001)wet=total;
        else {
          const center=matter.Vertices.centre(clipped);
          cx=center.x*wet;cy=center.y*wet;
        }
      } else item.line=undefined;
      const fraction=wet/Math.max(1,total);
      if(!item.wet&&wet&&body.velocity.y>1.3)flow.splash(p.x,max.y,body.velocity.y*60);
      item.wet=fraction;
      if(body.isStatic)return;
      const gravity=area.gravity*.0009, raft=kind==='float';
      if(wet) {
        // The shallow current has about 6.5 px of water at the mooring.
        // Keep enough lift for the 22 px hull and its rider to clear the bed.
        const density=raft ? (zone?.kind==='current'&&zone.strength ? .22 : .47) : kind==='crate' ? .66 : kind==='bridge' ? .78 : kind==='minecart' ? 3.2 : 2.55;
        // At full immersion the centre of displaced volume is the centre
        // of a uniform body. Sampling error here slowly rolls resting stones.
        const point=wet===total?p:{x:cx/wet,y:cy/wet};
        const force=body.mass*fraction;
        const current=zone?.kind==='current'?zone.strength/60:0;
        matter.Sleeping.set(body,false);
        matter.Body.applyForce(body,point,{
          x:(current-body.velocity.x)*force*.00043,
          y:-(gravity/density+body.velocity.y*(floating ? .0016 : .00084))*force
        });
        matter.Body.setAngularVelocity(body,body.angularVelocity*(1-fraction*.23));
      }
      if(raft||kind==='bridge'||kind==='crate'||kind==='slab') {
        for(const rider of riders) {
          if(!rider.grounded||Math.abs(rider.y-topAt(item,rider.x))>4)continue;
          const weight=rider.size?clamp(rider.size/65,.13,.55):.30+(rider.load||0)*.55;
          matter.Sleeping.set(body,false);
          matter.Body.applyForce(body,{x:rider.x,y:rider.y},{x:0,y:body.mass*gravity*weight});
        }
      }
      if(raft) {
        const theta=clamp(body.angle,-.23,.23);
        if(body.angle!==theta)matter.Body.setAngle(body,theta);
        matter.Body.setAngularVelocity(body,body.angularVelocity*.74-theta*.012);
      }
    }
    const missionCargo=kind=>kind==='float'||kind==='minecart';
    const destroyed=new Set();
    function register(body, data) {
      build();
      const {x,y}=body.position;
      const old=data.id&&positions[data.id];
      if(old&&!body.isStatic&&Number.isFinite(old.vx)&&Number.isFinite(old.vy)) {
        matter.Body.setVelocity(body,{x:clamp(old.vx,-18,18),y:clamp(old.vy,-18,18)});
        if(Number.isFinite(old.spin))matter.Body.setAngularVelocity(body,clamp(old.spin,-.6,.6));
      }
      const item={body,prevX:x,prevY:y,prevAngle:body.angle,...data};
      objects.push(item);
      matter.Composite.add(engine.world,body);
      return item;
    }

    if (engine) for (const spec of area.mechanisms || []) {
      if (spec.kind==='plate') continue;
      const original={x:spec.x,y:spec.y-12};
      const savedPosition=positions[spec.id];
      const old=(spec.moored&&savedPosition?.moored===undefined ? original : savedPosition) || original;
      if(old.durability===0 && !missionCargo(spec.kind)) {
        destroyed.add(spec.id);
        continue;
      }
      const durability=missionCargo(spec.kind)?1:old.durability??1;
      const options={density:spec.kind==='float' ? .0013 : .004,friction:.62,frictionAir:.027,restitution:.05+durability*.07,angle:old.angle||0};
      const body=spec.kind==='bridge'?matter.Bodies.rectangle(old.x,old.y,156,12,options)
        : spec.kind==='boulder' ? matter.Bodies.polygon(old.x,old.y,8,13,options)
        : matter.Bodies.rectangle(old.x,old.y,spec.kind==='float'?36:spec.kind==='minecart'?33:25,22,options);
      const moored=Boolean(old.moored??spec.moored);
      if(moored)matter.Body.setStatic(body,true);
      const item=register(body,{kind:spec.kind,id:spec.id,home:original,durability,moored});
      if(spec.kind==='bridge')pins(item,Array.isArray(old.ends)?old.ends:undefined);
    }

    function addBody(trap) {
      if (!engine) return;
      const cart = trap.type === 'cart';
      const x = cart ? Math.max(25,trap.x-100) : trap.x;
      const y = cart ? Adventure.groundAt(area,x)-12 : trap.y-92;
      const options = { friction: .65, frictionAir: .025, restitution: cart ? .06 : .17, density: .004 };
      const body = cart ? matter.Bodies.rectangle(x,y,30,18,options) : matter.Bodies.polygon(x,y,7,10,options);
      trap.item = register(body,{kind:trap.type,trap:true,durability:1});
      if (cart) matter.Body.setVelocity(body,{x:4.7,y:0});
    }

    function update(dt, player, disabled, hurt, physics, trigger = () => {}, actors=[]) {
      if(physics&&!world)physics.bind?.(api,undefined,false);
      if(physics)world=physics;
      clock += dt;
      for (const trap of traps) {
        const distance = Math.abs(player.x-trap.x);
        const near = distance < (trap.type === 'cart' ? 100 : trap.type === 'saw' ? 82 : 48)
          && Math.abs(player.y-trap.y) < 70;
        if (disabled && !trap.extension) {
          if (trap.phase === 'active' && trap.item && !trap.item.body.isStatic) {
            matter.Body.setStatic(trap.item.body, true);
          }
          continue;
        }
        trap.time += dt;
        if (trap.type === 'saw' && near && !trap.near) sound('saw',trap.x);
        trap.near=near;
        if (trap.phase === 'ready' && near && trap.type !== 'saw') {
          trap.phase = 'warning'; trap.time = 0;
          sound('warning',trap.x,trap.type);
        } else if (trap.phase === 'warning' && trap.time >= .55) {
          trap.phase = 'active'; trap.time = 0;
          if (once(trap.type)) saved[trap.id] = true;
          if (trap.type === 'cart' || trap.type === 'rock') addBody(trap);
          sound(trap.type,trap.x);
        } else if (trap.phase === 'active' && trap.time >= hold[trap.type]) {
          trap.phase = once(trap.type) ? 'spent' : 'waiting';
          trap.time = 0;
        } else if (trap.phase === 'waiting' && !near) {
          trap.phase = 'ready'; trap.time = 0;
        }
        const pose = poseOf(trap,1);
        if (pose.active && Math.abs(player.x-pose.x) < pose.w && player.y > pose.y-pose.h && player.y-19 < pose.y) {
          hurt(hit[trap.type] || 'impact');
        }
      }
      if (engine) {
        remaining += dt;
        while (remaining + 1e-9 >= STEP) {
          syncSupports(physics);
          const mask=[], hulls=[], riders=[player,...actors.filter(a=>a.hp&&a.grounded)];
          for (const item of objects) {
            item.prevX=item.body.position.x; item.prevY=item.body.position.y; item.prevAngle=item.body.angle;
            const zone=Campaign.zoneAt(area,item.prevX,item.prevY);
            buoyancy(item,physics,mask,hulls,riders,zone);
            if (item.body.isStatic) continue;
            if(item.kind==='slab'&&item.body.velocity.y>1.3) {
              const top=topAt(item,player.x);
              if(player.y>top&&player.y-21<item.body.bounds.max.y)hurt('impact');
            }
            if (zone) {
              const x=['current','draft'].includes(zone.kind)?zone.strength*item.body.mass*(zone.kind==='current'?(item.wet ? .000005 : 0):.000006):0;
              const y=zone.kind==='gravity'?-item.body.mass*.0009*area.gravity*(1-zone.strength/100):0;
              if (x||y) { matter.Sleeping.set(item.body,false);matter.Body.applyForce(item.body,item.body.position,{x,y}); }
            }
            if (item.home && (item.prevY>365 || item.prevX<10 || item.prevX>area.width-10)) {
              matter.Body.setPosition(item.body,item.home);
              matter.Body.setVelocity(item.body,{x:0,y:0});
              matter.Body.setAngle(item.body,0);
              item.prevX=item.home.x;item.prevY=item.home.y;item.prevAngle=0;
            }
          }
          if(objects.length||physics?.flow?.occupied.size){
            physics?.flow?.occupy(mask,hulls);
            for(const item of objects)if(!item.body.isStatic&&physics?.sweepSand?.(item.mask)){
              const v=item.body.velocity;
              matter.Body.setVelocity(item.body,{x:v.x*.91,y:v.y*.88});
            }
          }
          // Suspension ropes pull only. A submerged deck must be able to
          // rise vertically without buckling sideways on rigid struts.
          for(const item of objects)for(const rope of item.ropes||[]) {
            if(!rope)continue;
            const a=rope.pointA,b=matter.Constraint.pointBWorld(rope);
            const taut=Math.hypot(a.x-b.x,a.y-b.y)>rope.length+(item.wet>.78 ? .05 : -.05);
            rope.stiffness=taut ? .9 : 0;
            rope.damping=taut ? .28 : 0;
          }
          if (tether) {
            tether.pointA={x:player.x,y:player.y-15};
            const end=matter.Constraint.pointBWorld(tether);
            const distance=Math.hypot(end.x-player.x,end.y-tether.pointA.y);
            // A slack rope cannot push its load away from its anchor.
            const wasBlocked=tether.blocked;
            tether.blocked=obstruction(player.x,player.y-15,tether.item,end);
            if(tether.blocked&&!wasBlocked)world?.onSnag?.();
            if(wasBlocked&&!tether.blocked)tether.length=Math.max(tether.rest,distance);
            tether.length=Math.max(tether.rest,tether.length-.8);
            const taut=!tether.blocked&&distance>tether.length;
            tether.stiffness=taut?.13:0;
            tether.damping=taut?.23:0;
            if(distance>140){release();world?.onRelease?.();}
          }
          matter.Engine.update(engine,STEP*1000);
          remaining -= STEP;
        }
        for (const plate of plates) {
          if (objects.some(({body})=>Math.abs(body.position.x-plate.x)<14
            && Math.abs(body.bounds.max.y-plate.y)<13 && body.mass>.75)) trigger(plate.target);
        }
      }
    }

    function release() {
      if (tether) matter.Composite.remove(engine.world,tether);
      tether=undefined;
    }

    function hook(player) {
      if (!engine) return false;
      if (tether) { release(); return 'released'; }
      const target=targetFor(player);
      if (!target) return false;
      if(target.item.moored){target.item.moored=false;matter.Body.setStatic(target.item.body,false);}
      matter.Sleeping.set(target.item.body,false);
      const p=target.item.body.position;
      const pointB=target.point?{x:target.point.x-p.x,y:target.point.y-p.y}:{x:0,y:0};
      tether=matter.Constraint.create({pointB,pointA:{x:player.x,y:player.y-15},bodyB:target.item.body,
        length:Math.max(32,target.distance*.76),stiffness:.13,damping:.23});
      tether.item=target.item;tether.rest=tether.length;
      matter.Composite.add(engine.world,tether);
      return 'hooked';
    }

    function push(player,direction=player.direction) {
      if (!engine) return false;
      const item=objects.find(({body,trap,kind})=>!trap && !body.isStatic && kind!=='float' &&
        Math.sign(body.position.x-player.x)===direction && Math.abs(body.position.x-player.x)<23
        && Math.abs(body.position.y-player.y+12)<24);
      if (!item||obstruction(player.x,player.y-12,item)) return false;
      matter.Sleeping.set(item.body,false);
      matter.Body.applyForce(item.body,item.body.position,{x:direction*item.body.mass*.001,y:0});
      return true;
    }

    function strike(x,y,vx,vy) {
      if (!engine) return false;
      const item=objects.find(({body})=>!body.isStatic && x>=body.bounds.min.x && x<=body.bounds.max.x
        && y>=body.bounds.min.y && y<=body.bounds.max.y&&parts(body).some(p=>matter.Vertices.contains(p.vertices,{x,y})));
      if (!item) return false;
      const {body}=item;
      matter.Sleeping.set(body,false);
      matter.Body.applyForce(body,{x,y},{x:clamp(vx/50000,-.006,.006)*body.mass,
        y:clamp(vy/50000,-.006,.006)*body.mass});
      return true;
    }

    function bump(actor,x,direction) {
      if(!engine)return false;
      const item=objects.find(({body,trap})=>!trap && x+actor.size*.66>body.bounds.min.x &&
        x-actor.size*.66<body.bounds.max.x && actor.y-2>body.bounds.min.y &&
        actor.y-actor.size<body.bounds.max.y && Math.sign(body.position.x-actor.x)===direction);
      if(!item)return false;
      if(!item.body.isStatic) {
        const mass=Math.min(item.body.mass,2);
        matter.Sleeping.set(item.body,false);
        matter.Body.applyForce(item.body,item.body.position,{x:direction*mass*actor.size*(actor.rushing?.00042:.00016),y:0});
      }
      return true;
    }

    function actorSupport(x,from,to) {
      let top=null;
      for(const item of objects) {
        const y=topAt(item,x);
        if(!item.trap&&from<=y+1&&to>=y)top=Math.min(top??Infinity,y);
      }
      return top;
    }

    function poseOf(trap, alpha) {
      const item = trap.item;
      const pose = {type:trap.type, origin:trap.x, floor:trap.y, phase:trap.phase,
        warning:trap.phase==='warning', active:trap.phase==='active', x:trap.x, y:trap.y,
        w:12, h:23, angle:0};
      if (trap.type === 'saw') {
        const sweep = Math.sin(clock*1.65)*.85;
        return {...pose, active:true, anchorY:trap.y-79,
          x:trap.x+Math.sin(sweep)*64, y:trap.y-79+Math.cos(sweep)*64+9,
          w:11,h:21,angle:clock*5};
      }
      if (trap.type === 'jet' || trap.type === 'beam') return {...pose,h:trap.type==='jet'?56:40,w:trap.type==='jet'?12:18};
      if (trap.type === 'spore') return {...pose,w:26};
      if (item) {
        const {body,prevX,prevY,prevAngle}=item;
        return {...pose, visible:true, x:prevX+(body.position.x-prevX)*alpha,
          y:prevY+(body.position.y-prevY)*alpha+(trap.type==='cart'?10:9),
          w:trap.type==='cart'?17:11,h:20,angle:prevAngle+(body.angle-prevAngle)*alpha};
      }
      if (falling(trap.type) && pose.active) {
        const drop=clamp(trap.time/hold[trap.type],0,1);
        return {...pose,y:trap.y-80*(1-drop*drop)};
      }
      if (trap.type==='cart' && pose.active) return {...pose,x:trap.x-100+trap.time*95,w:17};
      return pose;
    }
    const api={
      update,
      at,underside,anchor(player){
        if(!engine||tether)return null;
        const target=targetFor(player);
        if(!target)return null;
        return target.point||target.item.body.position;
      },
      bind(physics,initialize){
        world=physics;
        if(!initialize)return;
        const mask=[],hulls=[];
        for(const item of objects)rasterize(item,parts(item.body),mask,hulls);
        if(mask.length){
          physics.flow.occupy(mask,hulls);
          physics.flow.equalize(undefined,true);
        }
      },
      hook, push, strike, bump, actorSupport, updateGeometry,rebuild,slab,sever,
      blocks(x,feet,height=19) {
        return objects.some(item=>{
          const {body}=item;
          if(item.trap||body.bounds.max.y<=feet-height||topAt(item,x)>=feet-4)return false;
          return parts(body).some(part=>{
            for(let y=feet-4;y>feet-height;y-=3)if(matter.Vertices.contains(part.vertices,{x,y}))return true;
            return false;
          });
        });
      },
      position(id) { return objects.find(item=>item.id===id)?.body.position; },
      isHooked(id) { return Boolean(tether && objects.some(item=>item.id===id&&item.body===tether.bodyB)); },
      drive(id,direction) {
        const body=objects.find(item=>item.id===id)?.body;
        if(!body)return;
        matter.Sleeping.set(body,false);
        matter.Body.setVelocity(body,{x:direction*2.7,y:body.velocity.y});
      },
      raftSupport(x,from,to) {
        if(to<from)return null;
        let support=null;
        for(const item of objects)if(!item.trap) {
          const y=topAt(item,x);
          const margin=Math.max(1.5,Math.abs(item.body.position.y-item.prevY)+.8);
          if(from<=y+margin&&to>=y-margin&&(!support||y<support.y))
            support={y,dx:item.body.position.x-item.prevX,kind:item.kind,wet:item.wet||0,
              vy:(item.body.position.y-item.prevY+(x-item.body.position.x)*(item.body.angle-item.prevAngle))/STEP};
        }
        return support;
      },
      props() {
        const alpha=clamp(remaining/STEP,0,1);
        return objects.filter(item=>!item.trap).map(item=>({
          wet:item.wet,units:item.units,
          ropes:item.ropes?.filter(Boolean).map(r=>[r.pointA,matter.Constraint.pointBWorld(r),r.length]),
          polygons:item.kind==='slab'?parts(item.body).map(p=>p.vertices.map(v=>{
            const x=v.x-item.body.position.x,y=v.y-item.body.position.y,a=item.body.angle;
            return [x*Math.cos(a)+y*Math.sin(a),y*Math.cos(a)-x*Math.sin(a)];
          })):undefined,
          id:item.id,kind:item.kind,x:item.prevX+(item.body.position.x-item.prevX)*alpha,
          y:item.prevY+(item.body.position.y-item.prevY)*alpha,
          angle:item.prevAngle+(item.body.angle-item.prevAngle)*alpha,durability:item.durability,
        }));
      },
      plates,
      line() { return tether && {blocked:tether.blocked,length:tether.length,...matter.Constraint.pointBWorld(tether)}; },
      snapshot() {
        const snapshot=Object.fromEntries(objects.filter(item=>item.home).map(({id,body,durability,moored,ropes})=>
          [id,{x:body.position.x,y:body.position.y,angle:body.angle,durability,moored,
            vx:body.velocity.x,vy:body.velocity.y,spin:body.angularVelocity,ends:ropes?.map(Boolean)}]));
        for(const id of destroyed)snapshot[id]={x:0,y:0,durability:0};
        return snapshot;
      },
      poses(disabled) {
        const alpha=clamp(remaining/STEP,0,1);
        return traps.flatMap(trap=>disabled && !trap.extension
          ? (trap.item ? [{...poseOf(trap,alpha),active:false,warning:false}] : []) : [poseOf(trap,alpha)]);
      },
      apply(x,y,material,dose=1) {
        if (!engine) return;
        const effects = material?.effects || [material?.effect];
        const sign = playerX => Math.sign(playerX-x) || 1;
        for (const item of [...objects]) {
          const {body}=item;
          if (body.isStatic || Math.hypot(body.position.x-x,body.position.y-y) > (material?.radius || 35)*Math.sqrt(dose)||obstruction(x,y,item)) continue;
          if (effects.includes('frost')) {
            body.friction+=(.06-body.friction)*dose;
            body.frictionAir+=(.006-body.frictionAir)*dose;
          }
          if (effects.includes('fire')) {
            body.friction+=(.65-body.friction)*dose;
            body.frictionAir+=(.025-body.frictionAir)*dose;
          }
          if (effects.includes('sticky')) {
            body.frictionAir+=(.12-body.frictionAir)*dose;
            body.friction=.98;
          }
          if (effects.includes('acid') && !item.trap && !missionCargo(item.kind)) {
            item.durability=Math.max(0,item.durability-.34*dose);
            body.restitution=.05+item.durability*.07;
            if(!item.durability) {
              if(tether?.bodyB===body)release();
              for(const rope of item.ropes||[])if(rope)matter.Composite.remove(engine.world,rope);
              destroyed.add(item.id);
              matter.Composite.remove(engine.world,body);
              objects.splice(objects.indexOf(item),1);
              sound('rock',body.position.x);
              continue;
            }
          }
          if (effects.includes('fire') || effects.includes('gravity')) {
            matter.Sleeping.set(body,false);
            matter.Body.applyForce(body,body.position,{x:sign(body.position.x)*body.mass*.001*dose,y:-body.mass*.0015*dose});
          }
        }
      },
    };
    return api;
  }
  globalThis.WorldObjects = {create};
})();
