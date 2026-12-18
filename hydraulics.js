(() => {
  'use strict';
  // This solver only moves existing packets. The surface and spray carry no samples.
  function create({cells,cols,rows,blocked,solid,gaseous,size}) {
    const index=(x,y)=>y*cols+x, column=x=>Math.floor(x/size);
    const directions=[-cols,-1,1,cols];
    const around=[...directions,cols-1,cols+1,-cols-1,-cols+1];
    const occupied=new Set(), waves=[], spray=[];
    let hulls=[], surface=new Map(), clock=0;
    const stamps=new Uint32Array(cols*rows);
    let stamp=0, gas=new Map();
    const outside=i=>i<cols||i>=stamps.length||i%cols===0||i%cols===cols-1;
    const closed=i=>outside(i)||blocked[i]||occupied.has(i);
    const wet=i=>cells.get(i)?.type==='water';
    const liquid=i=>wet(i)||cells.get(i)?.type==='liquid';
    const vacant=i=>!closed(i)&&!cells.has(i);
    const moved=new Set();
    const parent=new Int32Array(cols*rows);
    const visited=new Uint32Array(cols*rows);
    let pool=0, stable=false;
    let revision=0;
    const invalidate=()=>{stable=false;revision++;};

    // Advance a chain into a vacancy, preserving each packet's chemistry and
    // interpolation origin. No packet crosses more than one edge in this pass.
    function shift(start,end,hull=false) {
      for(let j=end;j!==start;j=parent[j]) {
        const i=parent[j], c=cells.get(i);
        moved.add(c);
        // The hull is already rendered at this pose (60 Hz). Applying the
        // older 30 Hz material blend leaves its dry silhouette in the wake.
        c.drawFromX=hull?j%cols:c.x;c.drawFromY=hull?Math.floor(j/cols):c.y;
        c.x=j%cols;c.y=Math.floor(j/cols);
        cells.set(j,c);
      }
      cells.delete(start);invalidate();
    }

    // At a difference of one packet, exchanging two full cells would only
    // reverse the step. Share that last layer by volume across the exposed
    // columns of this pool. Buoyancy, swimming and rendering use one datum.
    function levelAt(x,y) {
      const i=index(x,y), edge=surface.get(i);
      if(!edge||!liquid(i)||!vacant(i-cols))return null;
      const t=Math.min(1,(clock-edge.since)/.48);
      return y*size+(edge.line-y*size)*t*t*(3-2*t);
    }
    function immersed(x,y) {
      const col=column(x),row=column(y);
      const edge=levelAt(col,row)??levelAt(col,row+1);
      return edge===null?liquid(index(col,row)):y>=edge;
    }
    // One pressure step per connected pool. Find a shortest submerged route
    // from the high surface to the low one, including U-shaped passages.
    function equalize(eligible=()=>true,restore=false) {
      if(stable&&!restore)return;
      const component=++stamp, next=new Map();
      pool++;
      stable=true;
      for(const [start,first] of cells) {
        if(visited[start]===pool||!liquid(start)||closed(start))continue;
        const same=j=>first.type==='water'?wet(j):
          cells.get(j)?.type==='liquid'&&cells.get(j).id===first.id;
        const queue=[start];
        visited[start]=pool;
        const crests=[], edges=[];
        let high=rows,low=0;
        for(let k=0;k<queue.length;k++) {
          const i=queue[k];
          if(vacant(i-cols))edges.push(i);
          if(vacant(i-cols)&&!moved.has(cells.get(i))) {
            const row=Math.floor(i/cols);
            if(row<high){high=row;crests.length=0;}
            if(row===high)crests.push(i);
            low=Math.max(low,row);
          }
          for(const d of directions) {
            const j=i+d;
            if(visited[j]!==pool&&same(j)&&!closed(j)){visited[j]=pool;queue.push(j);}
          }
        }
        if(low-high<2){
          if(edges.length>1&&low>=high&&edges.every(i=>{
            const row=Math.floor(i/cols);
            return row>=high&&row<=low;
          })){
            const line=edges.reduce((sum,i)=>sum+Math.floor(i/cols),0)*size/edges.length;
            for(const i of edges){
              const old=surface.get(i);
              next.set(i,{line,since:restore?clock-.48:old?.since??clock});
            }
          }else if(edges.length>1)stable=false;
          continue;
        }
        stable=false;
        if(restore||!eligible(first))continue;
        // Start at every crest so a depression is filled from the nearest
        // high point instead of always draining the left end of a flat bank.
        queue.length=0;
        for(const i of crests){queue.push(i);stamps[i]=component;parent[i]=i;}
        let sink=-1;
        for(let k=0;k<queue.length;k++) {
          const i=queue[k];
          if(Math.floor(i/cols)===low&&vacant(i-cols)){sink=i;break;}
          for(const d of directions) {
            const j=i+d;
            if(stamps[j]===component||!same(j)||closed(j)||moved.has(cells.get(j)))continue;
            parent[j]=i;stamps[j]=component;queue.push(j);
          }
        }
        if(sink===-1)continue;
        let source=sink;
        while(parent[source]!==source)source=parent[source];
        const target=sink-cols;
        parent[target]=sink;
        visited[target]=pool;
        shift(source,target);
      }
      surface=next;
    }

    // A connected void shares pressure, even where steam has not yet reached
    // the lid. Large open caverns and the sky act as atmospheric reservoirs.
    function chambers() {
      gas=new Map();stamp++;
      const open=new Set();
      for(const [start,c] of cells) {
        if(!gaseous(c.type)||stamps[start]===stamp)continue;
        const queue=[start];
        stamps[start]=stamp;
        let energy=0,vent=false;
        for(let k=0;!vent&&k<queue.length;k++) {
          const i=queue[k], packet=cells.get(i);
          if(i<cols*2){vent=true;break;}
          if(packet) {

            energy+=Math.max(0,packet.temperature-50)/(packet.type==='steam'?45:120);
          }
          for(const d of directions) {
            const j=i+d;
            if(open.has(j)){vent=true;break;}
            if(stamps[j]===stamp||closed(j)||cells.has(j)&&!gaseous(cells.get(j).type))continue;
            stamps[j]=stamp;queue.push(j);
          }
        }
        if(vent)for(const i of queue)open.add(i);
        else if(energy)for(const i of queue)gas.set(i,Math.min(4,energy/queue.length));
      }
    }
    // A rigid cluster advances as a unit. Plan all displaced paths before
    // committing any moves. Each liquid/gas packet gets at most one edge,
    // even beside a deep column of sinking metal.
    function translate(group,delta) {
      const reserved=new Set(), paths=[];
      for(const i of group){
        const start=i+delta;
        if(group.has(start))continue;
        if(closed(start))return;
        if(!cells.has(start))continue;
        if(!liquid(start)&&!gaseous(cells.get(start).type)||moved.has(cells.get(start)))return;
        reserved.add(start);
      }
      for(const start of [...reserved]){
        const queue=[start];
        stamp++;stamps[start]=stamp;
        let outlet;
        search:for(let k=0;k<queue.length;k++){
          const i=queue[k];
          for(const d of directions){
            const j=i+d;
            if(closed(j)||stamps[j]===stamp||reserved.has(j)||group.has(j-delta))continue;
            stamps[j]=stamp;parent[j]=i;
            if(!cells.has(j)||group.has(j)){outlet=j;break search;}
            if((liquid(j)||gaseous(cells.get(j).type))&&!moved.has(cells.get(j)))queue.push(j);
          }
        }
        if(outlet===undefined)return;
        for(let j=outlet;j!==start;j=parent[j]){
          reserved.add(j);paths.push([parent[j],j]);
        }
      }
      const cluster=Array.from(group,i=>[i+delta,cells.get(i)]);
      for(const i of group)cells.delete(i);
      for(const [i,j] of paths){
        const c=cells.get(i);
        cells.delete(i);c.x=j%cols;c.y=Math.floor(j/cols);
        cells.set(j,c);moved.add(c);
      }
      for(const [i,c] of cluster){
        c.y+=Math.sign(delta);cells.set(i,c);moved.add(c);
      }
      invalidate();
    }
    function settle() {
      const seen=new Set();
      for(const [start,first] of cells){
        if(!solid(first.type)||seen.has(first))continue;
        const group=new Set([start]);
        let weight=0,submerged=0,frozen=false,plant=false;
        for(const i of group){
          const c=cells.get(i);
          seen.add(c);
          weight+=c.type==='metal'?7.8:c.type==='ice'?.92:.65;
          if(c.type==='plant')plant=true;
          for(const d of directions){
            const j=i+d;
            if(solid(cells.get(j)?.type))group.add(j);
            if(c.type==='ice'&&Math.abs(d)===1&&blocked[j])frozen=true;
          }
        }
        if(frozen)continue;
        // Count submerged rows via the wet flanks, including the interior
        // of a thick piece. Don't lift a raft supported by air alone.
        const wetRows=new Set();
        for(const i of group)if(liquid(i-1)||liquid(i+1)||liquid(i-cols))wetRows.add(Math.floor(i/cols));
        for(const i of group)if(wetRows.has(Math.floor(i/cols)))submerged++;
        const rise=!plant&&submerged>weight;
        if(!rise&&weight<=group.size&&Array.from(group).some(i=>liquid(i+cols)))continue;
        translate(group,rise?-cols:cols);
      }
    }

    // A translating body usually frees space on its trailing face. Route
    // displaced volume around the hull into that wake before raising the
    // surface. A vacancy in air above the hull is not a submerged wake.
    const distance=new Uint16Array(cols*rows);
    function occupy(mask,polygons=[]) {
      hulls=polygons;
      const released=new Set(occupied),oldSize=occupied.size;
      occupied.clear();
      for(const i of mask)if(!outside(i)&&!blocked[i]){
        occupied.add(i);
        released.delete(i);
      }
      if(released.size||occupied.size!==oldSize)invalidate();
      displace(occupied,released);
    }
    // Pair leading and trailing faces by the shortest available wet paths.
    // Re-seeding after each path handles rounded hulls and loads that can
    // displace water on only one side (e.g. a boulder rolling on the bed).
    function returnFlow(released,displaced,busy) {
      if(!released.size||!displaced.length)return;
      const queue=[];
      while(released.size){
        queue.length=0;stamp++;
        for(const {start} of displaced)if(liquid(start)&&!busy.has(cells.get(start))){
          queue.push(start);stamps[start]=stamp;parent[start]=start;
        }
        let target;
        search: for(let k=0;k<queue.length&&k<2048;k++){
          const i=queue[k];
          for(const d of around){
            const j=i+d;
            if(stamps[j]===stamp||closed(j))continue;
            if(Math.abs(d)!==1&&Math.abs(d)!==cols){
              const dy=Math.sign(d)*cols;
              if(closed(i+dy)&&closed(j-dy))continue;
            }
            if(released.has(j)){parent[j]=i;target=j;break search;}
            if(!liquid(j)||busy.has(cells.get(j)))continue;
            stamps[j]=stamp;parent[j]=i;queue.push(j);
          }
        }
        if(target===undefined)break;
        let start=target;
        while(start!==parent[start]){
          start=parent[start];
          busy.add(cells.get(start));
        }
        shift(start,target,true);
        released.delete(target);
      }
    }
    // Both Matter hulls and moving pieces of terrain use the same routes.
    // Only the latter are marked in the static collision grid.
    function displace(mask,released) {
      // Empty enclosed rows through the still-wet boundary first. On the
      // exposed face route corners before inner rows so the latter can take
      // wider paths around packets that have already flowed.
      const displaced=[];
      for(const i of mask)if(liquid(i)) {
        let exits=0;
        for(const d of directions)if(!closed(i+d))exits++;
        // Peel a wide translating face symmetrically from both ends.
        // Reserving its shortest paths for the outermost packets leaves
        // room for the inner rows on both sides of the hull.
        let depth=0;
        if(exits===1){
          const along=!closed(i-1)||!closed(i+1)?cols:1;
          while(depth<24&&mask.has(i-(depth+1)*along)&&mask.has(i+(depth+1)*along))depth++;
        }
        displaced.push({start:i,exits,depth});
      }
      if(mask===occupied&&released.size&&displaced.length){
        // A rotating hull can close two rows at once. Allow a second
        // neighbour transfer only to refill its wake, never to lift a crest.
        // Terrain ledges have their own slower retry in clearLedge.
        for(const i of released)if(!vacant(i)||!directions.some(d=>d!==cols&&liquid(i+d)))released.delete(i);
        returnFlow(released,displaced,moved);
        if(released.size&&displaced.some(p=>liquid(p.start)))returnFlow(released,displaced,new Set());
      }
      displaced.sort((a,b)=>(b.exits||5)-(a.exits||5)||a.depth-b.depth);
      for(const {start,exits} of displaced) {
        if(!liquid(start)||moved.has(cells.get(start)))continue;
        stamp++;
        const queue=[start];stamps[start]=stamp;
        distance[start]=0;
        const row=Math.floor(start/cols);
        let target,cost=Infinity,limit=Infinity;
        for(let k=0;k<queue.length&&k<2048;k++) {
          const i=queue[k], steps=distance[i]+1;
          if(steps>limit)break;
          for(const d of directions) {
            const j=i+d;
            if(stamps[j]===stamp||outside(j))continue;
            if(vacant(j)){
              // Prefer level flow over climbing onto the deck. A nearby
              // low outlet is cheaper than piling up a new column at the bow.
              const dy=Math.floor(j/cols)-row;
              const wake=released.has(j)&&(dy>=0||liquid(j-cols));
              const score=steps+(wake ? (dy===0||start%cols===j%cols ? -32 : -20) : Math.max(0,-dy)*5);
              if(score>=cost)continue;
              cost=score;parent[j]=i;target=j;
              limit=Math.min(limit,steps+24,score+(released.size?32:0));
              continue;
            }
            // A fast entry or a restored submerged load can enclose several
            // wet rows. Let those packets escape from the inside out, never
            // enter the hull from the surrounding liquid.
            if(liquid(j)&&(!closed(j)||!exits&&mask.has(i)&&mask.has(j))&&!moved.has(cells.get(j))){
              parent[j]=i;distance[j]=steps;stamps[j]=stamp;queue.push(j);
            }
          }
        }
        // A rotating edge can isolate a drop behind dry hull cells. Walk
        // it out one cell per step instead of leaving it permanently trapped.
        if(target===undefined&&!exits) {
          queue.length=0;queue.push(start);stamp++;stamps[start]=stamp;
          escape: for(let k=0;k<queue.length;k++){
            const i=queue[k];
            for(const d of directions){
              const j=i+d;
              if(stamps[j]===stamp)continue;
              if(!closed(j)&&(vacant(j)||liquid(j))){
                target=i;
                while(parent[target]!==start)target=parent[target];
                break escape;
              }
              if(mask.has(j)&&!cells.has(j)){
                stamps[j]=stamp;parent[j]=i;queue.push(j);
              }
            }
          }
        }
        if(target!==undefined){shift(start,target,true);released.delete(target);}
      }
    }
    // Sample open columns beyond both sides. A hull crossing a grid line
    // should not turn its own displaced liquid into an extra upward impulse.
    function waterline(left,right,top,bottom) {
      const levels=[];
      const low=Math.min(rows-1,column(bottom)+1), high=Math.max(1,column(top)-1);
      for(const sign of [-1,1]) {
        const edge=column(sign<0?left:right);
        for(let distance=1;distance<=Math.ceil(36/size);distance++) {
          const x=edge+sign*distance;
          if(x<1||x>=cols-1)break;
          if(closed(index(x,column(bottom-3)))&&!liquid(index(x,low-1)))break;
          let y=low;
          while(y>=high&&!liquid(index(x,y)))y--;
          if(y<high)continue;
          while(y>high&&liquid(index(x,y-1)))y--;
          if(distance*size>6)levels.push(levelAt(x,y)??y*size);
        }
      }
      if(!levels.length)return null;
      levels.sort((a,b)=>a-b);
      const trim=levels.length>=5?1:0;
      let sum=0;
      for(let i=trim;i<levels.length-trim;i++)sum+=levels[i];
      return sum/(levels.length-2*trim);
    }
    function immersion(x,y) {
      const i=index(column(x),column(y));
      if(immersed(x,y))return true;
      if(!occupied.has(i))return false;
      for(const d of [-1,1]) {
        let j=i+d;
        for(let n=0;n<60/size&&occupied.has(j);n++)j+=d;
        if(immersed((j%cols+.5)*size,y))return true;
      }
      return false;
    }
    function ripple(x,y,amplitude) {
      waves.push({x,y,amplitude,age:0});
      if(waves.length>24)waves.shift();
    }
    function splash(x,y,speed) {
      const amplitude=Math.min(4,Math.abs(speed)/66);
      if(amplitude<.4)return;
      ripple(x,y,amplitude);
      for(let k=0;k<amplitude*2&&spray.length<72;k++) {
        spray.push({x,y,vx:(k%2?1:-1)*(14+k*7),vy:-amplitude*(16+k%3*7),age:0});
      }
    }
    function advance(dt) {
      clock+=dt;
      moved.clear();
      for(const list of [waves,spray])for(let n=list.length-1;n>=0;n--) {
        const p=list[n]; p.age+=dt;
        if(p.age>(list===waves?1.25:.42))list.splice(n,1);
        else if(list===spray){p.vy+=400*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;}
      }
    }
    function height(x,y,t) {
      let dy=0;
      for(const p of waves)if(Math.abs(p.y-y)<20) {
        const distance=Math.abs(p.x-x)-p.age*84;
        if(Math.abs(distance)>100)continue;
        const n=Math.max(1,Math.ceil(Math.abs(p.x-x)/size));
        let linked=true;
        for(let k=1;k<n;k++){
          const i=index(column(p.x+(x-p.x)*k/n),column(p.y+(y-p.y)*k/n));
          if(![i,i+cols,i-cols,i+2*cols].some(j=>liquid(j)&&!closed(j))){linked=false;break;}
        }
        if(!linked)continue;
        dy+=p.amplitude*Math.cos(distance*.22)*Math.exp(-Math.abs(distance)*.075-p.age*2);
      }
      return Math.max(-4,Math.min(4,dy));
    }
    return {moved,invalidate,equalize,settle,chambers,occupied,occupy,displace,immersion,immersed,levelAt,waterline,splash,ripple,advance,height,spray,
      get revision(){return revision;},
      get hulls(){return hulls;},
      pressure:(x,y)=>gas.get(index(x,y))||0};
  }
  globalThis.Hydraulics={create};
})();
