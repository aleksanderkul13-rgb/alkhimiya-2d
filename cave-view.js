(() => {
  'use strict';
  const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
  const smooth = value => { const t=clamp(value,0,1); return t*t*(3-2*t); };
  const fade = remaining => smooth(remaining/2.1);
  const emission={light:[140,2.1],fire:[106,1.3],beam:[109,.15],shock:[78,.25]};
  function source(mods,x,y,remaining=Infinity,strength=1) {
    let power=0, radius=0;
    for (const effect of mods || []) {
      if(!emission[effect])continue;
      const [reach,fadeTime]=emission[effect], bright=smooth(remaining/fadeTime);
      power=Math.max(power,bright*strength);
      radius=Math.max(radius,(reach*.25+reach*.75*bright)*Math.sqrt(strength));
    }
    return power>0?{x,y,radius,power}:null;
  }
  const depthAt = (area,x) => (area.darkness || []).reduce((value,zone) =>
    Math.max(value,smooth((x-zone.x)/112)*smooth((zone.x+zone.w-x)/94)*zone.strength/100),0);

  function camera() {
    let target=1, scale=1, x=0, y=0;
    return {
      adjust(factor) { target=clamp(target*factor,.76,1.58); },
      reset() { target=1; },
      frame(player,width,height,worldWidth,dt,snap=false) {
        const follow=snap?1:1-Math.exp(-dt*11);
        scale+=(target-scale)*follow;
        if(Math.abs(target-scale)<.001)scale=target;
        const w=width/scale, h=height/scale;
        const wantedX=clamp(player.x-w*.36,0,Math.max(0,worldWidth-w));
        const wantedY=clamp(player.y-h*.7,0,Math.max(0,360-h));
        x=clamp(x+(wantedX-x)*follow,0,Math.max(0,worldWidth-w));
        y=clamp(y+(wantedY-y)*follow,0,Math.max(0,360-h));
        return {x,y:y+Math.min(0,(360-h)/2),w,scale};
      },
    };
  }

  function create(area,canvas) {
    const mask=document.createElement('canvas');
    const dim=mask.getContext('2d');
    const cell=MaterialWorld.SIZE, cols=Math.ceil(area.width/cell), rows=Math.ceil(360/cell);
    const {grid:opaque,update:updateGeometry}=MaterialWorld.geometryGrid(area,cols,rows,true);
    function clearRay(x,y,dx,dy,length) {
      for (let distance=6;distance<length;distance+=4) {
        const col=Math.floor((x+dx*distance)/cell), row=Math.floor((y+dy*distance)/cell);
        if(col>=0&&col<cols&&row>=0&&row<rows&&opaque[row*cols+col])return distance;
      }
      return length;
    }
    function visible(x,y,source) {
      const dx=x-source.x,dy=y-source.y, length=Math.hypot(dx,dy);
      return length<source.radius*.86 && (length<1 || clearRay(source.x,source.y,dx/length,dy/length,length)>=length);
    }
    function render(ctx,view,sources) {
      if (!area.darkness?.some(zone=>zone.x<view.x+view.w && zone.x+zone.w>view.x))return;
      if(mask.width!==canvas.width || mask.height!==canvas.height){mask.width=canvas.width;mask.height=canvas.height;}
      dim.clearRect(0,0,mask.width,mask.height);
      for(let x=0;x<mask.width;x+=4) {
        const depth=depthAt(area,view.x+(x+2)/view.scale);
        if(depth<.01)continue;
        dim.fillStyle=`rgba(4,4,12,${depth})`;dim.fillRect(x,0,4,mask.height);
      }
      dim.globalCompositeOperation='destination-out';
      for(const source of sources) {
        const px=(source.x-view.x)*view.scale,py=(source.y-view.y)*view.scale,r=source.radius*view.scale;
        if(px+r<0||px-r>mask.width)continue;
        dim.save();
        dim.beginPath();
        for(let i=0;i<80;i++) {
          const angle=i*Math.PI/40, dx=Math.cos(angle),dy=Math.sin(angle);
          const d=clearRay(source.x,source.y,dx,dy,source.radius)*view.scale;
          if(i)dim.lineTo(px+d*dx,py+d*dy);else dim.moveTo(px+d*dx,py+d*dy);
        }
        dim.closePath();dim.clip();
        const glow=dim.createRadialGradient(px,py,0,px,py,r);
        glow.addColorStop(0,`rgba(0,0,0,${source.power})`);
        glow.addColorStop(.57,`rgba(0,0,0,${source.power*.94})`);
        glow.addColorStop(1,'transparent');
        dim.fillStyle=glow;dim.fillRect(px-r,py-r,r*2,r*2);
        dim.restore();
      }
      dim.globalCompositeOperation='source-over';
      ctx.drawImage(mask,0,0);
    }
    return {render,visible,updateGeometry};
  }
  globalThis.CaveView={camera,create,depthAt,fade,source};
})();
