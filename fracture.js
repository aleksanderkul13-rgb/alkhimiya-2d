(() => {
  'use strict';
  const size=6, rows=59, foundation=57;

  // A separate creative scene never occupies a campaign save slot.
  function laboratory() {
    const area=Campaign.prepare(0);
    const floors=[[0,132],[174,204],[366,270],[738,222],[804,288],[960,222],[1068,282],[1224,252],[1452,252]];
    const platforms=floors.slice(0,-1).map(([x,y],i)=>({x,y,w:floors[i+1][0]-x,h:390-y,grade:true}));
    const rock=[[348,126,18,78],[618,216,12,54],[624,216,60,12],[672,228,12,42],
      [1080,198,12,84],[1188,198,12,84],[1092,198,96,12]].map(([x,y,w,h])=>({x,y,w,h,solidRock:true}));
    const materials=[];
    for(let i=0;i<5;i++)materials.push({kind:'sand',x:630+i*6,y:210-i*6,w:54-i*12,reagent:'quartz',temperature:20});
    for(let y=270;y<282;y+=6)materials.push({kind:'water',x:1092,y,w:96,reagent:'water',temperature:20});
    for(let y=246;y<258;y+=6)materials.push({kind:'ice',x:552,y,w:48,reagent:'water',temperature:-22});
    return Object.assign(area,{id:'hydrolab',index:Campaign.size,experiment:true,intro:false,
      title:'Подземный полигон',width:1452,exit:1392,exitY:252,terrain:floors,rock,
      platforms:[...platforms,...rock,{x:1002,y:180,w:66,h:12},{x:1206,y:216,w:66,h:12}],
      benches:[{x:102,y:132,camp:true}],side:{...area.side,x:1320,y:252},
      goal:{kind:'lab',instruction:'Подземный полигон'},props:[],darkness:[],hazard:[],deposits:[],pools:[],
      landmarks:[],sites:[],traps:[],materials,lava:[],zones:[],entranceToExtension:0,
      lakes:[{x:174,y:138,w:174,h:66},{x:366,y:252,w:252,h:18}],
      mechanisms:[{id:'raft',kind:'float',x:465,y:248},{id:'rock',kind:'boulder',x:714,y:264},
        {id:'box',kind:'crate',x:262,y:126},{id:'pass',kind:'bridge',x:882,y:222}],
      encounters:[{id:'crawler',key:'lab/crawler',x:1010,min:962,max:1062},{id:'moth',key:'lab/moth',x:1280,min:1224,max:1350}]});
  }

  function create(area,track,notify) {
    const cols=Math.ceil(area.width/size), count=cols*rows;
    const base=area.platforms.slice();
    let current=base;
    const stone=new Uint8Array(count), pins=new Uint8Array(count), rim=new Set();
    const offsets=[-cols,-1,1,cols];
    const px=i=>i%cols*size, py=i=>Math.floor(i/cols)*size;
    const anchors=[{x:54,y:Adventure.groundAt(area,54)},{x:area.exit,y:area.exitY},...area.benches];
    const fixed=i=>Math.floor(i/cols)>=foundation || i%cols<1 || i%cols>=cols-1 ||
      anchors.some(p=>Math.abs(p.x-px(i)-3)<18 && py(i)+6>=p.y && py(i)<p.y+12);
    const data=track.geology??={holes:[],slabs:[]};
    const grid=MaterialWorld.geometryGrid(area,cols,rows,false,size).grid;
    for(let i=0;i<count;i++)if(grid[i]||i>=foundation*cols) {
      stone[i]=1;
      if(fixed(i))pins[i]=1;
    }
    function islands(visitor) {
      const visited=new Uint8Array(count);
      for(let start=0;start<count;start++) {
        if(!stone[start]||visited[start])continue;
        const queue=[start];
        let rooted=false;
        visited[start]=1;
        for(let k=0;k<queue.length;k++) {
          const i=queue[k];
          if(pins[i])rooted=true;
          for(const d of offsets) {
            const j=i+d;
            if(!stone[j]||visited[j]||Math.abs(i%cols-j%cols)>1)continue;
            visited[j]=1;queue.push(j);
          }
        }
        if(!rooted)visitor(queue);
      }
    }
    // LDtk ledges already floating in the background are pinned at their outer ends.
    islands(list=>{
      let l=list[0],r=l;
      for(const i of list){if(px(i)<px(l))l=i;if(px(i)>px(r))r=i;}
      pins[l]=pins[r]=1;
    });
    const removed=new Set();
    function cut(i) {
      if(!stone[i]||pins[i]&&fixed(i))return false;
      removed.add(i);stone[i]=0;rim.add(i%cols);
      return true;
    }
    // Only evaluate newly exposed necks. A thin post can take a short hit
    // but sustained weight cracks it. Resin bonds the remaining stone.
    const necks=new Map();
    const bonds=new Set(data.bonds||[]);
    function inspect() {
      const old=new Map(necks);
      necks.clear();
      for(const hole of removed)for(const d of [-1,1]) {
        const i=hole+d;
        if(!stone[i]||fixed(i)||!stone[i-cols]||!stone[i+cols]||stone[i+d])continue;
        let roof=i-cols;
        while(roof>=cols&&stone[roof-cols])roof-=cols;
        if(i-roof<2*cols)continue;
        const x=px(i)+3,y=py(i)+3;
        let load=0;
        for(let j=roof;j<i;j+=cols)for(let k=-2;k<=2;k++)if(stone[j+k])load++;
        const prior=old.get(i);
        necks.set(i,{x,y,top:py(roof),load,time:prior?.time||0,bonded:bonds.has(i)});
      }
    }
    function reinforce(x,y,radius) {
      for(const [i,n] of necks)if(Math.hypot(n.x-x,n.y-y)<=radius) {
        n.bonded=true;n.time=0;bonds.add(i);
      }
      data.bonds=[...bonds];
    }
    function stress(dt,player,actors,warn) {
      for(const n of necks.values()) {
        if(n.bonded)continue;
        const resting=p=>p.grounded&&Math.abs(n.x-p.x)<23&&Math.abs(n.top-p.y)<9;
        let load=n.load+(resting(player)?12+player.load*30:0);
        for(const actor of actors)if(actor.hp&&resting(actor))load+=actor.size;
        if(load<13){n.time=Math.max(0,n.time-dt*.3);continue;}
        if(!n.time)warn(n);
        n.time+=dt*Math.min(2,load/20);
        if(n.time>1.3)return n;
      }
    }
    function rebuild(live) {
      const pieces=[];
      for(const part of base) {
        let start=part.x;
        const end=start+part.w;
        for(let x=Math.floor(start/size);x*size<end;x++) {
          if(!rim.has(x))continue;
          if(x*size>start)pieces.push({...part,x:start,w:x*size-start});
          start=Math.min(end,(x+1)*size);
        }
        if(start===part.x)pieces.push(part);
        else if(start<end)pieces.push({...part,x:start,w:end-start});
      }
      for(const x of rim) {
        let bottom=rows;
        while(bottom>0) {
          const last=bottom;
          while(bottom>0&&stone[(bottom-1)*cols+x])bottom--;
          if(bottom<last)pieces.push({x:x*size,y:bottom*size,w:size,h:(last-bottom)*size,
            grade:last===rows,solidRock:last!==rows,cut:true});
          bottom--;
        }
      }
      // Keep old fixtures outside the cut, including split columns from older edits.
      const hash=p=>[p.x,p.y,p.w,p.h,p.grade,p.solidRock].join('/');
      const previous=new Set(current);
      const cache=new Map(current.map(p=>[hash(p),p]));
      for(let n=0;n<pieces.length;n++)if(!previous.has(pieces[n]))pieces[n]=cache.get(hash(pieces[n]))||pieces[n];
      const next=new Set(pieces);
      const devices=area.platforms.filter(p=>!previous.has(p));
      area.platforms=[...pieces,...devices];
      area.rock=area.platforms.filter(p=>p.solidRock);
      if(live)notify(current.filter(p=>!next.has(p)),pieces.filter(p=>!previous.has(p)));
      current=pieces;
      data.holes=[...removed];
      inspect();
    }
    for(const i of data.holes)if(Number.isInteger(i)&&i>=0&&i<count)cut(i);
    if(removed.size)rebuild(false);
    data.slabs=data.slabs.map(list=>list.filter(i=>removed.has(i)));
    function carve(x,y,radius,physics,objects,shaft=false) {
      const chips=[],slabs=[];
      for(let iy=Math.max(1,Math.floor((y-radius)/size));iy<foundation&&iy*size<=y+radius;iy++) {
        for(let ix=Math.max(1,Math.floor((x-radius)/size));ix<cols-1&&ix*size<=x+radius;ix++) {
          const i=iy*cols+ix;
          const dx=px(i)+3-x,dy=py(i)+3-y;
          const distance=shaft?Math.max(Math.abs(dx),Math.abs(dy)):Math.hypot(dx,dy);
          if(distance<=radius&&cut(i))chips.push(i);
        }
      }
      if(!chips.length)return 0;
      islands(list=>{
        for(const i of list)cut(i);
        if(list.length<5)chips.push(...list);
        else slabs.push(list);
      });
      rebuild(true);
      for(const list of slabs) {
        const id='slab-'+data.slabs.length;
        data.slabs.push(list);
        objects.slab(id,list,cols);
      }
      for(let n=0;n<chips.length;n+=6)physics.putBlock('sand',px(chips[n]),py(chips[n]),'quartz');
      return chips.length;
    }
    return {carve,cols,removed,stone,slabs:data.slabs,px,py,necks,reinforce,stress,
      nearCut:x=>rim.has(Math.floor(x/size)),
      contains:(x,y)=>Boolean(stone[Math.floor(y/size)*cols+Math.floor(x/size)])};
  }

  // Closed contours without holes can be decomposed. Exact run rectangles
  // preserve shafts, interior holes and complex shapes at the same cell scale.
  function shape(list,cols,matter) {
    const points=list.map(i=>[i%cols,Math.floor(i/cols)]);
    let x0=cols,y0=rows,x1=0,y1=0;
    for(const [x,y] of points){x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);}
    const w=x1-x0+1,h=y1-y0+1, mask=new Uint8Array(w*h);
    for(const [x,y] of points)mask[(y-y0)*w+x-x0]=1;
    const options={density:.004,friction:.83,frictionAir:.027,restitution:.03};
    const {d3,decomp}=globalThis;
    if(d3?.contours&&decomp&&list.length<350) {
      const polygons=d3.contours().size([w,h]).contour(mask,.5).coordinates;
      if(polygons.length===1 && polygons[0].length===1) {
        const ring=polygons[0][0].slice(0,-1);
        decomp.removeCollinearPoints(ring,.001);
        if(ring.length>=3&&ring.length<72&&decomp.isSimple(ring)) {
          matter.Common.setDecomp(decomp);
          const vertices=ring.map(([x,y])=>({x:size*(x+x0),y:size*(y+y0)}));
          const center=matter.Vertices.centre(vertices);
          const body=matter.Bodies.fromVertices(center.x,center.y,[vertices],options,true,.01,1,.01);
          if(body&&Number.isFinite(body.mass))return body;
        }
      }
    }
    const parts=[];
    for(let y=0;y<h;y++)for(let x=0;x<w;) {
      const start=x;
      if(!mask[y*w+x]){x++;continue;}
      while(x<w&&mask[y*w+x])x++;
      parts.push(matter.Bodies.rectangle((x0+(start+x)/2)*size,(y0+y+.5)*size,(x-start)*size,size,options));
    }
    return matter.Body.create({...options,parts});
  }
  globalThis.Fracture={create,laboratory,shape};
})();
