(() => {
  'use strict';
  // This solver only moves existing packets. The surface and spray carry no samples.
  function create({cells,cols,rows,blocked,solid,gaseous,size}) {
    const index=(x,y)=>y*cols+x, column=x=>Math.floor(x/size);
    const directions=[-cols,-1,1,cols];
    const occupied=new Set(), waves=[], spray=[];
    const stamps=new Uint32Array(cols*rows);
    let stamp=0, gas=new Map();
    const outside=i=>i<cols||i>=stamps.length||i%cols===0||i%cols===cols-1;
    const closed=i=>outside(i)||blocked[i]||occupied.has(i);
    const wet=i=>cells.get(i)?.type==='water';
    const liquid=i=>wet(i)||cells.get(i)?.type==='liquid';
    const vacant=i=>!closed(i)&&!cells.has(i);
    function transfer(c,i) {
      cells.delete(index(c.x,c.y));
      c.drawFromX=c.x=i%cols;
      c.drawFromY=c.y=Math.floor(i/cols);
      cells.set(i,c);
    }

    // Follow a connected column through submerged passages. Move a whole free
    // surface packet per pressure difference. Never jump between components.
    function equalize() {
      stamp++;
      for(const [start,first] of cells) {
        if(first.type!=='water'||stamps[start]===stamp)continue;
        const queue=[start], sources=[], sinks=[];
        stamps[start]=stamp;
        let head=rows;
        for(let k=0;k<queue.length;k++) {
          const i=queue[k], y=Math.floor(i/cols);
          if(vacant(i-cols)) {
            if(y<head){head=y;sources.length=0;}
            if(y===head)sources.push(i);
            sinks.push(i-cols);
          }
          for(const d of directions) {
            const j=i+d;
            if(stamps[j]!==stamp && wet(j) && !closed(j)) {
              stamps[j]=stamp;queue.push(j);
            }
          }
        }
        if(!sources.length)continue;
        // The lowest free surface gets priority. Limit flow through a narrow neck.
        let budget=3;
        for(let n=0;n<sinks.length&&sources.length&&budget;n++) {
          let target=sinks[n];
          if(Math.floor(target/cols)<=head)continue;
          for(let m=n+1;m<sinks.length;m++)if(sinks[m]>target) {
            sinks[n]=sinks[m];sinks[m]=target;target=sinks[n];
          }
          const src=sources.pop(), c=cells.get(src);
          if(!c||!vacant(target))continue;
          stamps[target]=stamp;
          transfer(c,target);
          budget--;
        }
      }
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
          if(i<cols*2||queue.length>1800){vent=true;break;}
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
    function settle() {
      stamp++;
      for(const [start,first] of cells) {
        if(!solid(first.type)||stamps[start]===stamp)continue;
        const queue=[start], group=[];
        let supported=false;
        stamps[start]=stamp;
        for(let k=0;k<queue.length;k++) {
          const i=queue[k], c=cells.get(i);
          group.push(c);
          const base=i+cols, below=cells.get(base);
          if(closed(base)||below&&!solid(below.type)&&!gaseous(below.type)&&!(liquid(base)&&c.type==='metal'))supported=true;
          for(const d of directions) {
            const j=i+d;
            if(stamps[j]!==stamp&&solid(cells.get(j)?.type)) {
              stamps[j]=stamp;queue.push(j);
            }
          }
        }
        if(supported)continue;
        group.sort((a,b)=>b.y-a.y);
        for(const c of group) {
          const i=index(c.x,c.y), other=cells.get(i+cols);
          if(other){other.y--;cells.set(i,other);}else cells.delete(i);
          c.y++;cells.set(i+cols,c);stamps[i+cols]=stamp;
        }
      }
    }

    // Bodies exclude fluid. Push an intersected packet toward the nearest
    // free space along a path through fluid, or leave it in a full sealed tank.
    function occupy(mask) {
      occupied.clear();
      for(const i of mask)if(!outside(i)&&!blocked[i])occupied.add(i);
      for(const start of occupied) {
        if(!liquid(start))continue;
        stamp++;
        const queue=[start];stamps[start]=stamp;
        let target;
        for(let k=0;k<queue.length && k<512 && target===undefined;k++) {
          for(const d of directions) {
            const j=queue[k]+d;
            if(stamps[j]===stamp||outside(j)||blocked[j])continue;
            if(vacant(j)){target=j;break;}
            if(liquid(j)||occupied.has(j)){stamps[j]=stamp;queue.push(j);}
          }
        }
        if(target!==undefined)transfer(cells.get(start),target);
      }
    }
    function immersion(x,y) {
      const i=index(column(x),column(y));
      if(liquid(i))return true;
      if(!occupied.has(i))return false;
      for(const d of [-1,1]) {
        let j=i+d;
        for(let n=0;n<10&&occupied.has(j);n++)j+=d;
        if(liquid(j))return true;
      }
      return false;
    }
    function splash(x,y,speed) {
      const amplitude=Math.min(4,Math.abs(speed)/66);
      if(amplitude<.4)return;
      waves.push({x,y,amplitude,age:0});
      if(waves.length>24)waves.shift();
      for(let k=0;k<amplitude*2&&spray.length<72;k++) {
        spray.push({x,y,vx:(k%2?1:-1)*(14+k*7),vy:-amplitude*(16+k%3*7),age:0});
      }
    }
    function advance(dt) {
      for(const list of [waves,spray])for(let n=list.length-1;n>=0;n--) {
        const p=list[n]; p.age+=dt;
        if(p.age>(list===waves?1.25:.42))list.splice(n,1);
        else if(list===spray){p.vy+=400*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;}
      }
    }
    function height(x,y,t) {
      let dy=Math.sin(t*2.7+x*.065)*.42;
      for(const p of waves)if(Math.abs(p.y-y)<20) {
        const distance=Math.abs(p.x-x)-p.age*84;
        dy+=p.amplitude*Math.cos(distance*.22)*Math.exp(-Math.abs(distance)*.075-p.age*2);
      }
      return Math.max(-4,Math.min(4,dy));
    }
    return {equalize,settle,chambers,occupied,occupy,immersion,splash,advance,height,spray,
      pressure:(x,y)=>gas.get(index(x,y))||0};
  }
  globalThis.Hydraulics={create};
})();
