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
    const plates = (area.mechanisms || []).filter(item=>item.kind==='plate');
    let tether;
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
      const wanted=new Set(),cols=Math.ceil(area.width/6);
      for(const {body} of objects) {
        const {min,max}=body.bounds;
        for(let y=Math.max(1,Math.floor(min.y/6)-2);y<=Math.min(58,Math.ceil(max.y/6)+2);y++)
          for(let x=Math.max(1,Math.floor(min.x/6)-2);x<=Math.min(cols-2,Math.ceil(max.x/6)+2);x++) {
            const i=y*cols+x;
            const c=physics.cells.get(i);
            if(!c||!MaterialWorld.solid(c.type))continue;
            wanted.add(i);
            if(supports.has(i))continue;
            const fixture=matter.Bodies.rectangle(x*6+3,y*6+3,6,6,{isStatic:true,friction:c.type==='ice'?.04:.58});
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

    // Integrate over the rotated shape. Forces act through the wet centroid,
    // with an independent point load for every rider.
    function buoyancy(item,physics,mask,riders,zone) {
      const {body,kind}=item, p=body.position, {min,max}=body.bounds;
      const flow=physics?.flow;
      if(!flow)return;
      const occupied=parts(body), cols=Math.ceil(area.width/6);
      let total=0,wet=0,cx=0,cy=0;
      const inside=v=>occupied.some(part=>matter.Vertices.contains(part.vertices,v));
      for(let y=Math.max(9,Math.ceil((min.y-3)/6)*6+3);y<max.y;y+=6)
        for(let x=Math.max(9,Math.ceil((min.x-3)/6)*6+3);x<max.x;x+=6)
          if(inside({x,y}))mask.push(Math.floor(y/6)*cols+Math.floor(x/6));
      const stride=body.area>1400?5:3;
      for(let y=min.y+stride/2;y<max.y;y+=stride)for(let x=min.x+stride/2;x<max.x;x+=stride) {
        if(!inside({x,y}))continue;
        total++;
        if(flow.immersion(x,y)){wet++;cx+=x;cy+=y;}
      }
      const fraction=wet/Math.max(1,total);
      if(!item.wet&&wet&&body.velocity.y>1.3)flow.splash(p.x,max.y,body.velocity.y*60);
      item.wet=fraction;
      if(body.isStatic)return;
      const gravity=area.gravity*.0009, raft=kind==='float';
      if(wet) {
        const density=raft ? .47 : kind==='crate' ? .66 : kind==='bridge' ? .78 : kind==='minecart' ? 3.2 : 2.55;
        const point={x:cx/wet,y:cy/wet};
        const force=body.mass*fraction;
        const current=zone?.kind==='current'?zone.strength/60:0;
        matter.Sleeping.set(body,false);
        matter.Body.applyForce(body,point,{
          x:(current-body.velocity.x)*force*.00043,
          y:-(gravity/density+body.velocity.y*.00084)*force
        });
        matter.Body.setAngularVelocity(body,body.angularVelocity*(1-fraction*.23));
      }
      if(raft||kind==='bridge'||kind==='crate'||kind==='slab') {
        for(const rider of riders) {
          if(!rider.grounded||Math.abs(rider.y-topAt(item,rider.x))>4)continue;
          const weight=rider.size?clamp(rider.size/65,.13,.55):.23+(rider.load||0)*.55;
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
          const mask=[], riders=[player,...actors.filter(a=>a.hp&&a.grounded)];
          for (const item of objects) {
            item.prevX=item.body.position.x; item.prevY=item.body.position.y; item.prevAngle=item.body.angle;
            const zone=Campaign.zoneAt(area,item.prevX,item.prevY);
            buoyancy(item,physics,mask,riders,zone);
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
          if(objects.length||physics?.flow?.occupied.size)physics?.flow?.occupy(mask);
          if (tether) {
            tether.pointA={x:player.x,y:player.y-15};
            const distance=Math.hypot(tether.bodyB.position.x-player.x,tether.bodyB.position.y-tether.pointA.y);
            // A slack rope cannot push its load away from its anchor.
            tether.stiffness=distance>tether.length?.13:0;
            tether.damping=distance>tether.length?.23:0;
            if (distance>140)release();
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
      const target=objects.filter(item=>!item.trap && (!item.body.isStatic||item.moored))
        .map(item=>({item,distance:Math.hypot(item.body.position.x-player.x,item.body.position.y-player.y+15)}))
        .filter(({distance})=>distance<110).sort((a,b)=>a.distance-b.distance)[0];
      if (!target) return false;
      if(target.item.moored){target.item.moored=false;matter.Body.setStatic(target.item.body,false);}
      matter.Sleeping.set(target.item.body,false);
      tether=matter.Constraint.create({pointA:{x:player.x,y:player.y-15},bodyB:target.item.body,
        length:Math.max(32,target.distance*.76),stiffness:.13,damping:.23});
      matter.Composite.add(engine.world,tether);
      return 'hooked';
    }

    function push(player,direction=player.direction) {
      if (!engine) return false;
      const item=objects.find(({body,trap,kind})=>!trap && !body.isStatic && kind!=='float' &&
        Math.sign(body.position.x-player.x)===direction && Math.abs(body.position.x-player.x)<23
        && Math.abs(body.position.y-player.y+12)<24);
      if (!item) return false;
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
    return {
      update,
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
            support={y,dx:item.body.position.x-item.prevX,kind:item.kind};
        }
        return support;
      },
      props() {
        const alpha=clamp(remaining/STEP,0,1);
        return objects.filter(item=>!item.trap).map(item=>({
          wet:item.wet,units:item.units,
          ropes:item.ropes?.filter(Boolean).map(r=>[r.pointA,matter.Constraint.pointBWorld(r)]),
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
      line() { return tether && {length:tether.length,x:tether.bodyB.position.x,y:tether.bodyB.position.y}; },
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
          if (body.isStatic || Math.hypot(body.position.x-x,body.position.y-y) > (material?.radius || 35)*Math.sqrt(dose)) continue;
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
  }
  globalThis.WorldObjects = {create};
})();
