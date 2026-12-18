(() => {
  'use strict';
  const motes = [];
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function emit(x,y,effect,color,scale=1) {
    const count=reduced?6:Math.round(22*scale);
    for(let i=0;i<count;i++) {
      const angle=i*2.39996, speed=18+(i*17%67);
      motes.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-15,effect,color,age:0,life:.55+(i%7)*.13,seed:i});
    }
    if(motes.length>650)motes.splice(0,motes.length-650);
  }
  function update(dt){for(let i=motes.length-1;i>=0;i--){const p=motes[i];p.age+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=Math.exp(-dt*2);p.vy+=(p.effect==='fire'?-35:28)*dt;if(p.age>=p.life)motes.splice(i,1);}}
  function render(ctx,camera,width,t,player,field,coating,gpu=false) {
    ctx.save();ctx.translate(-Math.floor(camera),0);
    for(const z of field) {
      if(z.x<camera-80||z.x>camera+width+80)continue;
      const radius=z.radius||28;
      ctx.globalAlpha=Math.min(.35,z.life*.2);ctx.strokeStyle=z.color;ctx.lineWidth=1;
      ctx.beginPath();ctx.ellipse(z.x,z.y,radius,4,0,0,Math.PI*2);ctx.stroke();
      for(let i=0;i<(reduced?3:9);i++) {
        const x=z.x+Math.sin(i*7.1)*radius, phase=(t*(z.effect==='fire'?1.5:.6)+i*.17)%1;
        const y=z.y-phase*(z.effect==='fire'?24:12);
        ctx.globalAlpha=(1-phase)*Math.min(.8,z.life*.3);ctx.fillStyle=z.color;
        if(z.effect==='frost') {ctx.fillRect(x-2,y,5,1);ctx.fillRect(x,y-2,1,5);}
        else if(z.effect==='shock'){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+3,y-4);ctx.lineTo(x+1,y-7);ctx.stroke();}
        else {ctx.fillRect(x,y,2+(i%2),z.effect==='fire'?6:2);}
      }
    }
    if (!gpu) for(const p of motes) {
      ctx.globalAlpha=Math.max(0,1-p.age/p.life);ctx.strokeStyle=p.color;ctx.fillStyle=p.color;ctx.lineWidth=1;
      if(p.effect==='frost'){ctx.fillRect(p.x-2,p.y,5,1);ctx.fillRect(p.x,p.y-2,1,5);}
      else if(p.effect==='shock'){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x-3,p.y+4);ctx.lineTo(p.x+2,p.y+6);ctx.stroke();}
      else if(p.effect==='gravity'){ctx.beginPath();ctx.arc(p.x,p.y,1+p.age*3,0,Math.PI*1.5);ctx.stroke();}
      else {ctx.fillRect(Math.round(p.x),Math.round(p.y),p.effect==='fire'?3:2,p.effect==='fire'?5:3);}
    }
    if(coating&&player.strike>0) {
      ctx.globalAlpha=Math.min(.8,player.strike*3);ctx.strokeStyle=coating.color;ctx.lineWidth=2;
      const dir=player.direction;ctx.beginPath();ctx.arc(player.x,player.y-15,21,dir>0?-1.4:1.8,dir>0?1.1:4.2);ctx.stroke();
    }
    ctx.restore();
  }
  function worldPreview(ctx,camera,t,bench,sample) {
    ctx.save();
    ctx.translate(-Math.floor(camera),0);
    ctx.strokeStyle=sample.color;
    ctx.globalAlpha=.72;
    ctx.lineWidth=1.5;
    ctx.setLineDash([4,5]);
    ctx.lineDashOffset=reduced ? 0 : -t*14;
    ctx.beginPath();
    ctx.moveTo(bench.x,bench.y-91);
    ctx.quadraticCurveTo((bench.x+sample.x)/2,Math.min(bench.y,sample.y)-105,sample.x,sample.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const color={ice:'#b9f4ff',steam:'#edf2f2',shock:'#fff1a0',fire:'#ff9d54',plant:'#aced83',changed:'#e1b5ff'};
    for(const [index, cell] of sample.changed.entries()){
      const x=cell.x*MaterialWorld.SIZE, y=cell.y*MaterialWorld.SIZE;
      const phase=reduced ? .5 : .5+.5*Math.sin(t*3-index*.31);
      ctx.globalAlpha=.28+phase*.40;
      ctx.fillStyle=color[cell.ghost] || sample.color;
      ctx.fillRect(x,y,MaterialWorld.SIZE,MaterialWorld.SIZE);
      ctx.fillStyle='#fff5dc';
      ctx.fillRect(x+1,y+1,MaterialWorld.SIZE-1,1);
    }
    ctx.restore();
  }
  globalThis.AlchemyFX={emit,update,render,worldPreview,motes,clear:()=>{motes.length=0;}};
})();
