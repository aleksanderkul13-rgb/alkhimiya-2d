(() => {
  'use strict';
  const MAX_PARTICLES = 260, MAX_FLUID_FX=176;
  function create(canvas) {
    let app, layer;
    let ready = false;
    const particles = [];
    const library = globalThis.PIXI;
    const overlay = document.getElementById('world-fx');
    if (library?.Application && overlay?.tagName === 'CANVAS') start();
    async function start() {
      try {
        app = new library.Application();
        await app.init({canvas:overlay,width:canvas.width,height:canvas.height,
          backgroundAlpha:0,antialias:false,autoStart:false,sharedTicker:false,preference:'webgl'});
        const texture = library.Texture.WHITE;
        layer = new library.ParticleContainer({texture,
          dynamicProperties:{position:true,rotation:true,vertex:true,color:true}});
        for (let i=0;i<MAX_PARTICLES+MAX_FLUID_FX;i++) {
          const particle = new library.Particle({texture,x:-100,y:-100,scaleX:1,scaleY:1,tint:0xffffff,alpha:0});
          particles.push(particle);
          layer.addParticle(particle);
        }
        app.stage.addChild(layer);
        overlay.addEventListener('webglcontextlost',()=>{ready=false;overlay.hidden=true;});
        overlay.hidden=false;
        ready=true;
      } catch {
        // The original Canvas effects cover browsers with no usable WebGL renderer.
        overlay.hidden=true;
      }
    }
    function render(camera,rise,motes,enabled,accents=[]) {
      if (!ready) return false;
      if (!enabled) { overlay.hidden=true; return false; }
      overlay.hidden=false;
      if (app.screen.width!==canvas.width || app.screen.height!==canvas.height) app.renderer.resize(canvas.width,canvas.height);
      for (let i=0;i<MAX_PARTICLES;i++) {
        const sprite=particles[i];
        const mote=motes[motes.length-1-i];
        if (!mote) { sprite.alpha=0; continue; }
        const progress=mote.age/mote.life;
        sprite.x=Math.round(mote.x-camera);
        sprite.y=Math.round(mote.y-rise);
        sprite.tint=Number.parseInt(mote.color.slice(1,7),16)||0xffffff;
        sprite.scaleX=1.5+(1-progress)*1.5;
        sprite.scaleY=mote.effect==='fire' ? 5 : 2;
        sprite.rotation=mote.effect==='shock' ? progress*3 : 0;
        sprite.alpha=Math.max(0,1-progress);
      }
      for(let i=0;i<MAX_FLUID_FX;i++) {
        const sprite=particles[MAX_PARTICLES+i], fx=accents[i];
        if(!fx){sprite.alpha=0;continue;}
        sprite.x=Math.round(fx.x-camera);sprite.y=Math.round(fx.y-rise);
        sprite.tint=fx.color;sprite.alpha=fx.alpha;
        sprite.scaleX=fx.w;sprite.scaleY=fx.h;sprite.rotation=fx.angle;
      }
      try { app.render(); }
      catch { ready=false;overlay.hidden=true;return false; }
      return true;
    }
    return {render,get ready(){return ready;},capacity:MAX_FLUID_FX};
  }
  globalThis.PixiEffects={create};
})();
