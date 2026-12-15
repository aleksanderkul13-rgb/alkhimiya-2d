(() => {
  'use strict';

  const sprite = [
    '.......hhh........', '.....hhhhhh.......', '....hhHHHhhh......', '...hhHHHHHhhh.....',
    '..hhHHHhhhhhhh....', '..hhhhhhhSSn......', '..hhhhhhSSSn......', '...dhhhhSSns......',
    '...ddshhhhh.......', '...ddKHHhh...f....', '..ddKHKKHH..fff...', '..ddKHKkSHHffFf...',
    '..ddKKKkSHH.fFf...', '...dKKkKKK..fff...', '...dKKKkkkk.......', '....KKKKKKK.......',
    '....BB.KBB........', '....BB..BB........', '...BBB..BBB.......',
  ];
  const spriteColors = { h: '#93512f', H: '#e49b50', S: '#f8bd93', n: '#4c293b', s: '#c17c69', d: '#483146', K: '#bf7645', k: '#755044', B: '#352738', f: '#ecc7e8', F: '#c575ed' };
  const atlas = new Map();
  const atlases = [
    ['cave', ['crawler', 'moth', 'beetle', 'shade', 'frostling', 'skater', 'wisp', 'smith'], [[28,140,420,356],[36,68,416,384],[20,168,404,364],[12,116,416,372],[24,52,404,392],[24,100,424,340],[20,76,396,328],[12,36,428,392]]],
    ['wild', ['spitter', 'raptor', 'bloom', 'comet', 'arachnid', 'burrow', 'minercrab', 'guardian'], [[36,84,400,372],[32,76,404,376],[24,44,416,408],[20,76,416,376],[28,48,412,400],[24,56,392,392],[28,96,408,392],[28,12,416,408]]],
    ['depths', ['salamander', 'ram', 'angler', 'tidecrab', 'warden', 'nova', 'overseer', 'inferno'], [[24,184,408,368],[44,80,392,372],[36,124,412,372],[40,84,412,372],[16,24,432,380],[12,36,428,376],[0,60,440,376],[0,68,428,364]]],
    ['tide', ['leviathan', 'npc-cave', 'npc-ice', 'npc-jungle', 'npc-space', 'npc-coal', 'npc-volcano', 'npc-ocean'], [[20,28,420,404],[60,52,388,404],[48,48,372,400],[84,44,356,404],[28,32,364,408],[56,36,388,408],[92,32,348,408],[80,28,348,408]]],
  ];
  for (const [file, names, bounds] of atlases) {
    const sheet = new Image();
    sheet.src = `bestiary-${file}.png`;
    names.forEach((name, index) => atlas.set(name, { sheet, index, box: bounds[index] }));
  }

  function noise(a, b = 0) {
    const value = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return value - Math.floor(value);
  }

  const formation = {
    spire: [[0,1],[.12,.77],[.23,.69],[.36,.41],[.43,.44],[.55,.05],[.62,.24],[.69,.2],[.78,.53],[.86,.64],[1,1]],
    glacier: [[0,.96],[.08,.62],[.2,.51],[.27,.13],[.38,.2],[.47,.01],[.55,.26],[.7,.3],[.76,.52],[.88,.5],[1,1]],
    roots: [[0,1],[.11,.85],[.27,.72],[.34,.47],[.23,.21],[.29,.1],[.42,.34],[.51,.34],[.55,.04],[.65,.03],[.66,.47],[.82,.76],[1,1]],
    crater: [[0,1],[.12,.75],[.23,.73],[.32,.37],[.39,.43],[.5,.18],[.57,.28],[.73,.26],[.79,.61],[.87,.6],[1,1]],
    mine: [[0,1],[.1,.68],[.14,.47],[.29,.43],[.34,.25],[.4,.28],[.5,.08],[.57,.18],[.72,.22],[.79,.41],[.93,.62],[1,1]],
    volcano: [[0,1],[.1,.93],[.17,.77],[.31,.69],[.46,.29],[.51,.23],[.55,.31],[.59,.23],[.64,.25],[.74,.56],[.86,.65],[1,1]],
    reef: [[0,1],[.12,.72],[.19,.76],[.24,.48],[.34,.54],[.39,.34],[.51,.5],[.57,.09],[.65,.17],[.72,.43],[.81,.36],[.9,.65],[1,1]],
  };

  function create(canvas, { area, wall, catalog }) {
    const { platforms, deposits, pools, benches, width } = area;
    const ctx = canvas.getContext('2d');
    const background = new Image();
    background.src = area.background;
    const bed = document.createElement('canvas');
    bed.width = width;
    bed.height = 360;
    const stone = bed.getContext('2d');

    const grades=platforms.filter(block=>block.grade);
    if(grades.length){
      stone.beginPath();
      grades.forEach(({x,y,w},i)=>{
        if(i)stone.lineTo(x,y);
        else stone.moveTo(x,y);
        stone.lineTo(x+w,y);
      });
      stone.lineTo(width,grades.at(-1).y);stone.lineTo(width,390);stone.lineTo(grades[0].x,390);stone.closePath();
      stone.save();stone.clip();
      stone.fillStyle=area.tint[3];stone.fillRect(0,0,width,390);
      for(const {x:start,y,w:span} of grades)for(let x=start;x<start+span;x+=8){
        for(let band=0;band<7;band++){
          const depth=band*17+noise(x,band)*9;
          stone.fillStyle=band===0?area.highlight:area.tint[1+Math.floor(noise(x,band+9)*5)];
          stone.fillRect(x,y+depth,Math.min(8,start+span-x),band===0?2:4+noise(x,band+1)*11);
        }
      }
      stone.restore();
    }
    for (const {x,y,w,h} of area.rock || []) {
      stone.fillStyle=area.tint[3];stone.fillRect(x,y,w,h);
      for(let xx=x;xx<x+w;xx+=4) {
        const bend=4*Math.sin(xx*.044)+9*Math.sin(xx*.015);
        for(let yy=y;yy<y+h;yy+=2) {
          const depth=yy+bend;
          const stratum=Math.floor(depth/13);
          const seam=depth-stratum*13;
          if(seam<1.6)stone.fillStyle=area.tint[5];
          else if(seam<6 && noise(stratum,32)>.35)stone.fillStyle=area.tint[0];
          else if(noise(Math.floor(xx/12),yy)>.93)stone.fillStyle=area.tint[1];
          else continue;
          stone.fillRect(xx,yy,4,2);
        }
        if(!Adventure.inside(area.rock,xx+2,y+h+1)) {
          stone.fillStyle=area.tint[6];stone.fillRect(xx,y+h-2,4,2);
          stone.fillStyle=area.tint[3];stone.fillRect(xx,y+h-4,4,1);
        }
        if(!Adventure.inside(area.rock,xx+2,y-1)) {
          stone.fillStyle=area.highlight;stone.fillRect(xx,y,4,1);
        }
        if(noise(xx,y)>.88) {
          stone.fillStyle=area.tint[5];stone.fillRect(xx,y+2,1,Math.min(h-2,11));
        }
      }
    }
    for (const { x, y, w, h, grade, solidRock } of platforms) {
      if(grade||solidRock)continue;
      stone.fillStyle = area.tint[3];
      if(h>=65)stone.fillRect(x,y,w,h);
      else {
        stone.beginPath();stone.moveTo(x,y);stone.lineTo(x+w,y);stone.lineTo(x+w-9,y+h*.7);
        stone.lineTo(x+w*.67,y+h+8);stone.lineTo(x+w*.29,y+h);stone.lineTo(x+6,y+h*.55);stone.closePath();stone.fill();
      }
      stone.save();
      stone.beginPath();
      if(h>=65)stone.rect(x,y,w,h);
      else {
        stone.moveTo(x,y);stone.lineTo(x+w,y);stone.lineTo(x+w-9,y+h*.7);
        stone.lineTo(x+w*.67,y+h+8);stone.lineTo(x+w*.29,y+h);stone.lineTo(x+6,y+h*.55);stone.closePath();
      }
      stone.clip();
      for (let row = 0; row * 9 < h; row++) {
        let offset = row % 2 ? -8 : 0;
        while (offset < w) {
          const value = noise(x + offset, row * 11 + y);
          const length = 7 + Math.floor(value * 14);
          stone.fillStyle = area.tint[Math.floor(value * area.tint.length)];
          stone.fillRect(x + offset, y + row * 9 + 1, length - 1, 7 + Number(value > .4));
          stone.fillStyle = row ? `${area.highlight}31` : `${area.highlight}62`;
          stone.fillRect(x + offset + 1, y + row * 9 + 1, Math.floor(length * .62), 1);
          stone.fillStyle = '#1a152a55';
          stone.fillRect(x + offset + Math.floor(length * .55), y + row * 9 + 4, Math.floor(length * .4), 2);
          offset += length;
        }
      }
      for (let i = 0; i < w; i += 3) {
        const value = noise(x + i, y);
        stone.fillStyle = value > .6 ? area.highlight : value > .2 ? area.tint[6] : area.tint[1];
        stone.fillRect(x + i, y, 3, value > .7 ? 2 : 1);
      }
      stone.restore();
    }
    function rect(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x), Math.round(y), w, h);
    }

    function shape(points, color) {
      ctx.beginPath();
      points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }

    function vista({x,y,w,h,kind},t) {
      const top=y-h;
      const outline=formation[kind].map(([u,v])=>[x+u*w,top+v*h]);
      ctx.save();
      ctx.globalAlpha=.78;
      shape(outline,area.tint[3]);
      for(let i=1;i<outline.length-1;i++) {
        const [px,py]=outline[i], [nx,ny]=outline[i+1];
        const lean=(noise(i,x)-.5)*w*.22;
        shape([[px,py],[nx,ny],[nx+lean*.6,y],[px+lean,y]],area.tint[i%2?1:0]);
        for(let band=1;band<=8;band++) {
          const fraction=band/9;
          const qx=px+fraction*lean, qy=py+fraction*(y-py);
          rect(qx,qy,3+noise(i,band+x)*13,1,`${area.highlight}47`);
        }
      }
      ctx.globalAlpha=1;
      if(kind==='volcano') {
        const ventX=x+w*.55, ventY=top+h*.29;
        glow(ventX,ventY,42,'#ee6d32',.52);
        shape([[ventX-7,ventY],[ventX+9,ventY],[ventX+12,ventY+49],[ventX-3,ventY+78],[ventX+3,ventY+29]],'#c44727');
        for(let i=0;i<20;i++) {
          const phase=(t*.34+i/20)%1;
          const lift=Math.sin(phase*Math.PI);
          rect(ventX+Math.sin(i*2.7+t*.74)*(7+phase*29),ventY-phase*87,2,2,i%3?'#eda262':'#e26d48');
          if (i%5===0)glow(ventX+phase*17,ventY-phase*75,12+phase*22,'#bb5f58',lift*.19);
        }
      } else if (kind==='mine') {
        const span=Math.min(w*.23,112), height=h*.28;
        for(let i=0;i<3;i++) {
          const px=x+w*.31+i*span*.66, py=y-height-i*12;
          rect(px,py,6,height+12,area.tint[6]);rect(px-3,py,span,5,area.tint[5]);
          rect(px+11,py+9,3,7,'#c38d55');
        }
      } else {
        for(let i=0;i<18;i++) {
          const p=outline[1+i%(outline.length-2)];
          const px=p[0]+noise(i,x)*17,py=p[1]+h*(.09+noise(i,y)*.52);
          rect(px,py,2,3+noise(i,7)*12,`${area.highlight}69`);
        }
      }
      ctx.restore();
    }

    function spriteAt(id, x, y, height, face = 1, squash = 1) {
      const { sheet, index, box } = atlas.get(id) ?? {};
      if (!sheet?.complete || !sheet.naturalWidth) return;
      const col = index % 4;
      const row = Math.floor(index / 4);
      const [left, top, right, bottom] = box;
      const cropX = Math.max(0, left - 4);
      const cropY = Math.max(0, top - 4);
      const cropW = Math.min(Math.floor(sheet.naturalWidth / 4), right + 5) - cropX;
      const cropH = bottom + 5 - cropY;
      const width = Math.min(height * 1.94, height * cropW / cropH);
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.scale(face, squash);
      ctx.drawImage(sheet, Math.floor(sheet.naturalWidth * col / 4) + cropX, Math.floor(sheet.naturalHeight * row / 2) + cropY,
        cropW, cropH, Math.round(-width / 2), -height, Math.ceil(width), height);
      ctx.restore();
    }

    function glow(x, y, radius, color, strength = .5) {
      const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
      light.addColorStop(0, color);
      light.addColorStop(1, `${color}00`);
      ctx.globalAlpha = strength;
      ctx.fillStyle = light;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      ctx.globalAlpha = 1;
    }

    function fire(x, y, t, scale = 1) {
      const flicker = Math.sin(t * 19 + x) * 2;
      glow(x, y - 5, 32 * scale, '#ff813d', .35);
      for (let i = -2; i <= 2; i++) {
        const height = (5 + 3 * Math.cos(t * 15 + i * 2) + (i === 0 ? 4 : 0)) * scale;
        rect(x + i * 3 * scale, y - height, 3 * scale, height, i % 2 ? '#ee613a' : '#ff9d50');
      }
      rect(x - 3 * scale, y - 4 * scale, 6 * scale, 3 * scale, '#ffe29a');
      rect(x + flicker, y - 13 * scale, scale + 1, scale + 1, '#ffb366');
    }

    function kettle({ x, y }, t, wet) {
      glow(x, y - 17, 65, wet ? '#7445ff' : '#fa9b52', .45);
      rect(x - 13, y - 3, 26, 3, '#342339');
      fire(x, y - 2, t);
      shape([[x - 15, y - 24], [x + 15, y - 24], [x + 12, y - 13], [x + 7, y - 10], [x - 7, y - 10], [x - 12, y - 13]], '#2b2438');
      rect(x - 17, y - 25, 34, 3, '#82647f');
      rect(x - 11, y - 20, 2, 5, '#544359');
      rect(x - 7, y - 13, 15, 1, '#ef8f55');
      rect(x - 12, y - 24, 24, 1, wet ? '#bb92ff' : '#ffb879');
      for (let i = 0; i < 4; i++) {
        const lift = (t * (8 + i * 2) + i * 7) % 24;
        rect(x + Math.sin(lift * .27 + i) * 7, y - 29 - lift, 1 + i % 2, 2, wet ? '#b59aec96' : '#d8b0d580');
      }
    }

    function activeKettle({x,y}, t, brew) {
      const color = brew.danger ? '#ff9067' : brew.material?.color || '#8acfdc';
      const agitation = 1 + brew.stir + brew.heat + brew.reaction;
      glow(x,y-38,83,color,.38);
      rect(x-32,y-4,64,5,'#302335');
      if (brew.heat) fire(x,y-3,t,1.3+brew.heat*.23);
      shape([[x-36,y-52],[x+36,y-52],[x+31,y-27],[x+21,y-15],[x+13,y-12],[x-13,y-12],[x-23,y-17],[x-31,y-29]],'#30273c');
      shape([[x-34,y-46],[x-24,y-47],[x-21,y-27],[x-12,y-17],[x+16,y-16],[x+12,y-13],[x-21,y-18],[x-29,y-29]],'#69526a');
      for (let i=0;i<18;i++) {
        const seed=noise(i,7);
        const yy=y-42+seed*25;
        const span=31-(yy-(y-42))*.55;
        const xx=x-span+noise(i,9)*span*2;
        rect(xx,yy,2+Math.floor(seed*4),1,i%3?'#5c4754':'#786070');
      }
      shape([[x-25,y-31],[x-12,y-27],[x+10,y-27],[x+28,y-32],[x+26,y-28],[x+9,y-23],[x-14,y-24],[x-25,y-28]],'#9e7764');
      rect(x-12,y-20,24,3,'#554153');
      for (const dx of [-26,-15,14,25]) rect(x+dx,y-34,2,2,'#dab184');
      rect(x-39,y-50,7,10,'#94788c');
      rect(x+32,y-50,7,10,'#94788c');
      rect(x-34,y-53,68,6,'#a4879d');
      shape([[x-30,y-50],[x-22,y-56],[x+21,y-56],[x+30,y-50],[x+20,y-46],[x-21,y-46]],color);
      // Thin bands stay inside the exposed bowl and make the direction of stirring visible.
      for(let i=0;i<11;i++){
        const step=(t*(2+brew.stir*3)+i*.8)%12;
        const offset=Math.sin(t*2+i*1.9)*(16+i%3*3);
        rect(x+offset,y-54+Math.floor(step*.62),2+i%4,1,i%2?'#e7e2ca':color+'b0');
      }
      for(let i=0;i<8;i++){
        const phase=(t*(.55+agitation*.10)+i*.163)%1;
        const dx=(i-3.5)*7 + Math.sin(t*5+i)*2;
        rect(x+dx,y-51+Math.sin(i+t*agitation)*2,3+phase*4,1,'#f8e9da');
        const rise=phase*(14+agitation*2.7);
        ctx.globalAlpha=(1-phase)*.65;
        rect(x+dx*.7+Math.sin(phase*5+i)*4,y-56-rise,2+Math.floor(phase*3),2,color);
      }
      ctx.globalAlpha=1;
      const age = brew.pour ? t-brew.pour.at : 2;
      if(age >= 0 && age < .55){
        const dropY=y-82+Math.min(age/.37,1)*32;
        for(let i=0;i<5;i++) rect(x-6+i*2,dropY-i*2,3,4,brew.pour.color);
        if(age>.28) {
          const splash=Math.min(1,(age-.28)/.27);
          rect(x-13*splash,y-54,5,2,'#fff6dd');
          rect(x+12*splash,y-55,5,2,'#fff6dd');
        }
      }
      for(let i=0;i<4;i++) rect(x-14+i*8,y-24,5,3,i<=brew.heat?color:'#665268');
      if(brew.danger) {
        rect(x-1,y-92,3,7,'#ffb88c');
        rect(x-1,y-82,3,2,'#ffb88c');
      }
    }

    function cluster(x, y, scale, color) {
      for (const [dx, dy, size] of [[-6, -2, .62], [4, 0, .6], [0, 0, 1]]) {
        const s = size * scale;
        const px = x + dx * scale;
        const py = y + dy * scale;
        shape([[px - 4 * s, py], [px - 5 * s, py - 8 * s], [px - 1 * s, py - 17 * s], [px + 5 * s, py - 11 * s], [px + 5 * s, py]], color);
        shape([[px - 1 * s, py - 16 * s], [px + 2 * s, py - 10 * s], [px + s, py], [px - 3 * s, py]], '#f2c9ff8f');
        rect(px - s, py - 11 * s, s, 5 * s, '#f8dcff');
      }
    }

    function resource({ x, y, id, taken }, t) {
      if (taken) return;
      const { color } = catalog[id];
      glow(x, y - 6, id === 'crystal' ? 42 : 23, color, .28);
      if (id === 'water') {
        shape([[x, y - 15], [x + 5, y - 7], [x + 3, y - 4], [x - 3, y - 4], [x - 5, y - 7]], '#77d7ff');
        rect(x - 1, y - 11, 1, 3, '#e2fdff');
      } else if (['crystal', 'quartz', 'salt'].includes(id)) {
        cluster(x, y - 1, id === 'crystal' ? 1.7 : .9, color);
      } else if (id === 'fungus' || id === 'spores') {
        for (const [dx, dy, w] of [[-7, 2, 8], [1, 9, 12], [9, 3, 6]]) {
          rect(x + dx, y - dy - 4, 2, dy + 4, '#a38c9f');
          rect(x + dx - w / 2, y - dy - 7, w, 4, color);
          rect(x + dx - w / 2 + 2, y - dy - 8, w - 4, 1, '#d2ffe1');
        }
      } else if (id === 'ember') {
        for (let i = -3; i <= 3; i++) {
          const height = 2 + noise(i, x) * 8;
          rect(x + i * 3, y - height, 4, height, i % 2 ? '#e87950' : '#ffb452');
        }
      } else {
        shape([[x - 11, y - 2], [x - 8, y - 9], [x + 5, y - 11], [x + 11, y - 3], [x + 8, y]], color);
        rect(x - 6, y - 8, 11, 1, '#fff3d5a6');
        rect(x - 5, y - 3, 9, 2, '#261b315f');
      }
      const spark = (t * 7 + x) % 19;
      rect(x + Math.sin(spark / 4) * 10, y - 13 - spark, 1, 1, color);
    }

    function roots(t) {
      glow(wall.x + 11, 224, 50, '#e89865', .18);
      for (let i = 0; i < 11; i++) {
        const x = wall.x + i * 2.4;
        for (let y = wall.y; y < 273; y += 4) {
          const wiggle = Math.sin(y * .07 + i * 2) * 4;
          rect(x + wiggle, y, 3 + (i % 2), 5, ['#5a393f', '#845347', '#c3895b', '#472d3f'][i % 4]);
        }
      }
      for (let i = 0; i < 6; i++) {
        const y = 160 + i * 17;
        rect(wall.x - 7 + Math.sin(t + i) * 3, y, 2, 1, '#f39b7f');
      }
    }

    let painted=0;
    function excavations() {
      const field=area.strata;
      if(!field||painted===field.removed.size)return;
      const holes=Array.from(field.removed).slice(painted);
      painted=field.removed.size;
      for(const i of holes) {
        // The original hand-drawn surface can start between two simulation rows.
        const overhang=field.stone[i-field.cols]?0:5;
        stone.clearRect(field.px(i),field.py(i)-overhang,6,6+overhang);
      }
      for(const i of holes) {
        const x=field.px(i),y=field.py(i);
        if(field.stone[i+field.cols]) {
          stone.fillStyle=area.highlight;stone.fillRect(x,y+6,6,1);
          stone.fillStyle=area.tint[5];stone.fillRect(x,y+7,4+noise(x,y)*2,2);
        }
        stone.fillStyle=area.tint[1];
        if(field.stone[i-field.cols])stone.fillRect(x,y-2,6,2);
        if(field.stone[i-1])stone.fillRect(x-2,y,2,6);
        if(field.stone[i+1])stone.fillRect(x+6,y,2,6);
      }
    }
    function laboratoryBackdrop(t) {
      // Survey marks and riveted frames behind the water show changes of depth.
      for(const [x,y,w,h] of [[174,103,174,101],[366,201,252,69],[804,121,156,167],[1092,210,96,72]]){
        ctx.save();
        ctx.globalAlpha=.78;
        for(let dx=2;dx<w;dx+=38){
          rect(x+dx,y+9,8,h-7,'#282337');
          rect(x+dx+2,y+9,1,h-7,'#514259');
          for(let n=0;n<Math.min(31,w-dx-7);n+=3)rect(x+dx+7+n,y+10+n,4,5,'#3a3347');
        }
        rect(x,y+5,w,5,'#281f30');rect(x,y+4,w,1,'#716070');
        for(let dx=2;dx<w-1;dx+=12)rect(x+dx,y+6,2,2,'#ac8161');
        ctx.restore();
        rect(x+w-16,y+11,7,h-10,'#332438');
        rect(x+w-15,y+12,1,h-10,'#c89465');
        for(let n=0;n<h-16;n+=6)rect(x+w-14,y+h-n-5,n%18?3:6,1,n%18?'#a58065':'#f1c884');
        for(const lx of [x+6,x+w-15]) {
          rect(lx-1,y+8,2,13,'#362337');
          rect(lx-4,y+19,8,11,'#44313a');rect(lx-2,y+21,4,7,'#e29755');
          rect(lx-3,y+22,6,3,'#ffecae');glow(lx,y+23,26+Math.sin(t*4+lx)*2,'#ffb35f',.36);
        }
      }
    }
    function laboratory(t) {
      // Copper clamps and a deep seam mark the dam and the two load-bearing columns.
      for(const [x,y,h] of [[354,126,77],[621,216,54],[677,228,42]]) {
        for(let i=0;i<h-4;i+=5) {
          if(!area.strata.contains(x,y+i+3))continue;
          const dx=Math.round(Math.sin(i*.26)*2);
          rect(x+dx,y+i,2,5,'#35253b');
          rect(x+dx+2,y+i,1,3,'#e1ac75');
          if(i%20===0)rect(x-3,y+i,8,2,'#be8151');
        }
      }
      const lift=area.piston,p=area.gauge||0;
      for(const x of [1123,1151]){
        rect(x,lift.y+4,6,198-lift.y,'#4e3950');rect(x+1,lift.y+4,2,198-lift.y,'#c38b63');
      }
      rect(lift.x,lift.y,lift.w,8,'#513842');rect(lift.x,lift.y,lift.w,2,'#ffd484');
      for(let x=lift.x+3;x<lift.x+lift.w;x+=8)rect(x,lift.y+3,4,3,'#9b6150');
      rect(1108,222,64,6,'#291f38');rect(1110,223,Math.min(60,p*60),4,p>.8?'#ff8b5a':'#6adee9');
      for(let i=0;i<5;i++)rect(1119+i*12,222,1,6,'#ac8975');
      glow(1140,263,18+Math.min(p,1)*18,'#ffb669',.25+Math.sin(t*5)*.09);
      for(let i=0;i<4;i++) {
        const x=1126+i*8;
        rect(x,263+Math.sin(i+t*6)*2,4,5,'#f49354');
      }
    }
    function adventurer(player, t) {
      const moving = player.grounded && player.vx||player.swimming||player.climbing;
      const step = Math.floor(t * 13) % 4;
      const bounce = moving && step % 2 ? 1 : 0;
      const height = 22 + bounce;
      glow(player.x + player.direction * 4, player.y - 13, player.light ? 97 : 35, player.light ? '#dbb5ff' : '#ffb76f', .38);
      if (player.guard) glow(player.x, player.y - 11, 16, '#f0a964', .5);
      if (player.dash) {
        for (let i = 1; i < 5; i++) rect(player.x - player.direction * (5 + i * 6), player.y - 11 - i % 2 * 4, 8, 2, '#f0c89865');
      }
      ctx.save();
      if (player.hurt && Math.floor(t * 16) % 2) ctx.globalAlpha = .52;
      ctx.translate(Math.round(player.x), Math.round(player.y - height));
      ctx.scale(player.direction, 1);
      if(player.swimming){ctx.translate(0,11);ctx.rotate(.55*Math.sign(player.vx||.15)*player.direction);ctx.translate(0,-11);}
      sprite.forEach((line, row) => [...line].forEach((pixel, col) => {
        if (!spriteColors[pixel]) return;
        const foot = row >= 16 && moving ? (col > 7 ? step % 2 : -(step % 2)) : 0;
        rect((col - 8) * 1.2 + foot, row * 1.15, 2, 2, spriteColors[pixel]);
      }));
      if(player.hanging||player.climbing||player.swimming) {
        const reach=player.hanging?1:Math.round(Math.sin(t*12)*3);
        rect(4,4+reach,4,10-reach,'#bd743c');rect(6,2+reach,4,4,'#ffbf81');
      }
      ctx.restore();
      if(player.toolRest>0) {
        const a=player.toolRest/.24;
        const x=player.digX,y=player.digY;
        ctx.strokeStyle='#ffdd99';ctx.lineWidth=1;
        ctx.beginPath();ctx.arc(x,y,15-a*4,-a,Math.PI*2-a*2);ctx.stroke();
        ctx.beginPath();ctx.moveTo(player.x,player.y-10);ctx.lineTo(x,y);ctx.stroke();
        rect(x-2,y-2,4,4,'#fff0c1');
      }
    }

    function creature(actor, t) {
      if (!actor.hp) return;
      const { x, y, size, dir } = actor;
      const height = Math.round(size * (actor.boss ? 3.05 : 2.45));
      const top = y - height;
      ctx.save();
      if (actor.boss || actor.cold || actor.reveal) glow(x, y - size, size * 2.4, actor.cold ? '#80e7ff' : actor.color, .22);
      if (actor.preparing) {
        const warning = actor.preparing.radius ?? (actor.preparing.velocity ? 42 : 18);
        const center = actor.preparing.velocity ? x + dir * 38 : x;
        rect(center - warning, y - 2, warning * 2, 1, '#ffb17a');
        glow(x, top, size * 2.1, '#ff9168', .43 + .19 * Math.sin(t * 22));
      }
      rect(x - size, y - 1, size * 2, 2, '#1012226b');
      if (actor.veil && !actor.reveal) ctx.globalAlpha = .54;
      if (actor.flash) ctx.filter = 'brightness(1.65) saturate(.72)';
      const digging = actor.attack === 'ambush' && actor.preparing;
      if (digging) {
        for (let i = 0; i < 6; i++) rect(x + (noise(i, 41) - .5) * size * 2, y - (t * 15 + i * 7) % 12, 2, 1, actor.color);
      }
      const squash = digging ? .64 : actor.preparing ? .93 : actor.rushing ? 1.09 : 1 + .037 * Math.sin(t * (actor.speed ? 8 : 4) + x * .03);
      spriteAt(actor.id, x + (actor.rushing ? dir * 3 : 0), y, height, dir, squash);
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
      if (actor.burn) fire(x + size * .4, y - 3, t, .55);
      if (actor.gummed) {
        const drag=Math.min(13,Math.abs(actor.motion||0)*6+3);
        shape([[x-size*.8,y],[x-dir*drag,y-6],[x+size*.7,y-2],[x+size,y+1]],'#9c6e4a');
        rect(x-dir*drag,y-4,5,1,'#e7b373');
      }
      if (actor.cold) rect(x - size, top, size * 2, 2, '#abf2ff');
      if (actor.toxin) rect(x + size * .55, top + 6, 4, 4, '#c6ed76');
      if (actor.stun) rect(x - 2 + Math.sin(t * 10) * 4, top - 6, 3, 2, '#ffdb83');
      if (!actor.boss && actor.hp < actor.maxHp) {
        rect(x - size, top - 5, size * 2, 2, '#371f35');
        rect(x - size, top - 5, size * 2 * actor.hp / actor.maxHp, 2, '#f0ad9a');
      }
      ctx.restore();
    }

    function portal(x, t, opened, y = Adventure.groundAt(area,x)) {
      ctx.save();ctx.translate(0,y-272);
      const color = opened ? area.glow : area.tint[6];
      rect(x - 11, 244, 22, 28, area.tint[3]);
      rect(x - 13, 244, 3, 28, color);
      rect(x + 10, 244, 3, 28, color);
      rect(x - 10, 241, 20, 3, color);
      if (opened) {
        glow(x, 255, 31, color, .30);
        rect(x - 7, 259 - Math.sin(t * 5) * 8, 14, 1, color);
      }
      ctx.restore();
    }

    function landmark({ x, y, variant }, t) {
      const ink = area.tint[6];
      const accent = area.highlight;
      const height = 15 + variant * 7;
      if (area.chapter === 2 || area.chapter === 6) {
        for (let stem = -2; stem <= 2; stem++) {
          const endX = x + stem * (7 + variant);
          const endY = y - height - Math.abs(stem) * 2 + Math.sin(t * (area.chapter === 6 ? 1.8 : .9) + stem) * 4;
          shape([[x - 3, y], [endX - 2, endY + 9], [endX, endY], [endX + 6, endY + 1], [endX + 2, endY + 11], [x + 3, y]], ink);
          rect(endX - 2, endY + 1, 5, 1, accent);
        }
        return;
      }
      if (area.chapter === 4) {
        const span = 32 + variant * 3;
        for (const pillar of [x - 13, x + span - 13]) {
          rect(pillar, y - 45, 7, 45, '#47372d');
          rect(pillar + 1, y - 44, 2, 43, ink);
        }
        rect(x - 17, y - 46, span + 13, 6, ink);
        rect(x - 7, y - 47, span / 2, 1, accent);
        glow(x, y - 32, 16, '#dfa35e', .32);
        rect(x - 3, y - 36, 5, 7, '#ecba71');
        return;
      }
      if (area.chapter === 1 || area.chapter === 3) {
        glow(x, y - 9, 21, area.glow, .24);
        cluster(x, y, .7 + variant * .21, area.glow);
        return;
      }
      for (let ridge = -1; ridge <= 1; ridge++) {
        const ox = x + ridge * 11;
        const ry = y - height - ridge * 3;
        shape([[ox - 9, y], [ox - 6, ry + 7], [ox, ry], [ox + 5, ry + 5], [ox + 9, y]], ink);
        shape([[ox - 6, ry + 8], [ox, ry], [ox + 2, ry + 5], [ox - 4, y - 5]], `${accent}81`);
      }
    }

    function questSite(site,t) {
      const {x,y,kind,lit,active}=site;
      if(lit===false)return;
      const light=area.highlight, shadow=area.tint[3], metal='#958779';
      switch(kind) {
        case 'tracks':
          for(let i=0;i<5;i++)rect(x-25+i*11,y-2-i%2,5,2,'#ac8c75');
          break;
        case 'pack': case 'cache': case 'ledge-cache':
          shape([[x-12,y],[x-11,y-13],[x-6,y-17],[x+5,y-15],[x+10,y-9],[x+11,y]],'#53392f');
          rect(x-9,y-12,16,5,'#96734c');rect(x+1,y-13,3,7,'#e1b284');
          rect(x-6,y-12,2,12,'#745343');break;
        case 'collapse':
          for(let i=0;i<8;i++){const dx=i*15-55;shape([[x+dx-5,y-65],[x+dx,y-79],[x+dx+6,y-67]],area.tint[i%2?6:1]);}
          break;
        case 'shelter':
          shape([[x-26,y],[x-24,y-31],[x-13,y-44],[x+14,y-37],[x+26,y]],shadow);
          rect(x-17,y-30,4,30,metal);rect(x+14,y-29,3,29,metal);rect(x-18,y-32,35,3,metal);
          break;
        case 'anvil':
          rect(x-15,y-5,30,5,'#5d4942');
          shape([[x-19,y-22],[x+18,y-22],[x+9,y-15],[x+3,y-14],[x+7,y-6],[x-8,y-6],[x-5,y-15],[x-17,y-15]],'#827988');
          rect(x-15,y-23,28,2,'#c7bac0');glow(x-3,y-10,23,'#f9a365',.21);break;
        case 'crack':
          shape([[x-10,y],[x-9,y-29],[x,y-41],[x+14,y-31],[x+20,y]],'#5197aa76');
          shape([[x-2,y-36],[x+5,y-24],[x,y-16],[x+7,y-3],[x+1,y-14],[x+7,y-25]],'#d2f6ff');break;
        case 'icebank': case 'ridge': case 'crust': case 'rim':
          for(let i=0;i<5;i++){const dx=i*12-24;shape([[x+dx-5,y],[x+dx-3,y-7-i%3*3],[x+dx+4,y-10],[x+dx+8,y]],i%2?light:area.tint[6]);}
          break;
        case 'sluice':
          shape([[x-14,y],[x-12,y-10],[x-5,y-15],[x+8,y-14],[x+14,y-7],[x+18,y]],'#706654');
          rect(x-21,y-2,12,2,'#8bd5ad');break;
        case 'reed': case 'vine': case 'root': case 'weak-root':
          for(let i=0;i<6;i++) {
            const dx=i*8-20, top=y-8-noise(i,x)*17;
            shape([[x+dx-4,y],[x+dx-1,top],[x+dx+5,top-5],[x+dx+2,y]],i%2?'#78623c':'#5f9761');
            rect(x+dx+3,top,5,2,'#a2c579');
          }
          break;
        case 'egg':
          shape([[x-8,y-2],[x-7,y-10],[x-3,y-17],[x+3,y-17],[x+7,y-9],[x+8,y-3],[x+4,y]],'#d7cab5');
          rect(x-2,y-12,3,2,'#9b8064');rect(x+3,y-7,2,3,'#9b8064');break;
        case 'nest':
          shape([[x-24,y-8],[x-9,y-5],[x+12,y-5],[x+23,y-13],[x+15,y-2],[x-14,y]],'#97784d');
          rect(x-17,y-5,31,2,'#c7a664');rect(x-7,y-4,10,2,'#755136');break;
        case 'fragment':
          glow(x,y-10,25,'#ddb4ff',.68);
          shape([[x-11,y-3],[x-8,y-12],[x+1,y-19],[x+8,y-10],[x+4,y]],'#e4c1ff');
          rect(x-4,y-11,4,4,'#fff2fd');break;
        case 'landing':
          rect(x-14,y-2,28,2,'#b1a2ed');rect(x-7,y-4,14,2,'#7164b7');break;
        case 'rail-switch': case 'channel': case 'winch':
          rect(x-12,y-4,24,4,metal);
          shape([[x-2,y-4],[x-4,y-9],[x+7,y-22],[x+10,y-18],[x+3,y-4]],'#a19080');
          rect(x+4,y-24,8,4,kind==='channel'?'#f9ad69':'#926d54');
          if(kind==='channel')rect(x-20,y-5,41,2,'#e96536');break;
        case 'rail-stop':
          for(let i=-1;i<2;i++)shape([[x-12+i*11,y],[x-9+i*11,y-32],[x+i*11,y-26],[x+2+i*11,y]],area.tint[i+4]);break;
        case 'weight':
          for(let i=7;i<=50;i+=5)rect(x-1,y-i-27,3,4,metal);
          shape([[x-13,y-56],[x+13,y-56],[x+15,y-40],[x+9,y-33],[x-12,y-33]],'#827386');break;
        case 'updraft':
          if(active)for(let i=0;i<13;i++) {
            const phase=(t*.86+i/13)%1;
            rect(x+(noise(i,x)-.5)*41,y-phase*112,4,2,`rgba(242,189,145,${Math.sin(phase*Math.PI)*.65})`);
          }break;
        case 'air-pocket':
          for(let i=0;i<7;i++){const phase=(t*.46+i/7)%1;rect(x+(noise(i,x)-.5)*30,y-phase*35,2+i%3,2,'#a7e9ef');}
          break;
        case 'records':
          shape([[x-11,y-2],[x-6,y-12],[x+8,y-14],[x+12,y-6],[x+7,y]],'#bd9f76');
          rect(x-4,y-8,11,2,'#e6d9aa');rect(x-5,y-5,7,1,'#886e63');break;
        case 'rope-post':
          rect(x-3,y-15,7,15,'#866447');rect(x-5,y-12,11,3,'#bb956b');break;
        default: break;
      }
    }

    return ({ player, camera, viewportWidth=canvas.width, elapsed: t, particles, field, projectiles, barrier, actors, missiles, exitOpen, trapPoses, moving, plates, tether, missionNpc, missionItems, missionBridges, missionEffects, brewing }) => {
      const w = viewportWidth;
      ctx.imageSmoothingEnabled = false;
      rect(0, 0, w, 360, area.tint[3]);
      if (background.complete && background.naturalWidth) {
        const backdropWidth = Math.max(w + 340, 880);
        const x = -Math.max(0,camera) * (backdropWidth - w) / Math.max(1, width - w);
        if (area.panel === undefined) ctx.drawImage(background, x, 0, backdropWidth, 360);
        else {
          const sw = background.naturalWidth / 2;
          const sh = background.naturalHeight / 2;
          ctx.drawImage(background, sw * (area.panel % 2), sh * Math.floor(area.panel / 2), sw, sh, x, 0, backdropWidth, 360);
        }
      }
      const inFrame = x => x >= camera - 130 && x <= camera + w + 130;
      ctx.save();
      ctx.translate(-Math.floor(camera), 0);
      for(const feature of area.landmarks || []) if(feature.x+feature.w>=camera&&feature.x<=camera+w) vista(feature,t);
      for (let i = Math.floor(camera / 10); i < Math.ceil((camera + w) / 10); i++) {
        const x = i * 10 + Math.sin(t * .8 + i) * 8;
        const y = 56 + noise(i, 21) * 214 + Math.sin(t * .9 + i * 7) * 5;
        rect(x, y, i % 5 ? 1 : 2, 1, i % 3 ? '#d0a6fd83' : '#ffc79d8f');
      }
      if(area.experiment)laboratoryBackdrop(t);
      excavations();
      ctx.drawImage(bed, 0, 0);
      if(area.experiment)laboratory(t);
      for(const {x,y,time,bonded} of area.strata?.necks.values()||[]) {
        if(!inFrame(x))continue;
        if(bonded){rect(x-3,y-2,6,5,'#c88245');rect(x-2,y-2,4,1,'#ffde86');continue;}
        const crack=time>0?'#ffc083':'#291d37';
        rect(x-3,y-3,3,2,crack);rect(x-1,y-2,2,3,crack);rect(x,y,3,1,crack);
        if(time>0)rect(x+3,y+Math.floor(t*22)%12,1,2,'#d59d74');
      }
      for(const {x,y,w:span,h} of area.lava || []) if (x+span>=camera && x<=camera+w) {
        rect(x,y,span,h,'#a43726');
        for(let dx=0;dx<span;dx+=4) {
          const wave=Math.sin((x+dx)*.095-t*4.4);
          rect(x+dx,y+2,4,2+Math.round(wave*2),wave>.3?'#ffbf68':'#e16f35');
          if(noise(x+dx,y)>.77) {
            const phase=(t*.74+noise(x+dx,y+1))%1;
            rect(x+dx+phase*5,y-phase*18,2,2,'#ffb366');
          }
        }
      }
      for (const prop of area.props) if (inFrame(prop.x)) landmark(prop, t);
      for (const { x, y, damp } of benches) {
        if (!inFrame(x)) continue;
        for (let i = 0; i < 6; i++) {
          rect(x - 11 + (i % 2) * 4, y + 3 + i * 2, 13 - i, 1, damp ? '#b697ef66' : '#ef95563f');
        }
      }
      for (const x of area.hazard) {
        if (!inFrame(x)) continue;
        const ground = Adventure.groundAt(area, x);
        if (area.chapter === 5) { fire(x, ground, t, 1.2); continue; }
        glow(x, ground - 3, 28, '#9ad5ad', .22);
        for (let i = -2; i <= 2; i++) {
          const h = 4 + noise(i, x) * 10;
          shape([[x + i * 5 - 3, ground], [x + i * 5, ground - h], [x + i * 5 + 3, ground]], '#89b99a');
        }
      }
      for (const bench of benches) if (inFrame(bench.x)) {
        if (brewing?.bench === bench) {
          ctx.save();
          ctx.translate(bench.x,bench.y);
          ctx.scale(1.7,1.7);
          activeKettle({x:0,y:0},t,brewing);
          ctx.restore();
        }
        else kettle(bench,t,bench.damp);
      }
      for (const item of deposits) if (inFrame(item.x)) resource(item, t);
      if (barrier) roots(t);
      if (inFrame(area.exit)) portal(area.exit, t, exitOpen);
      if (area.index && inFrame(26)) portal(26, t, true);
      if (missionNpc && inFrame(missionNpc.x)) {
        const {x,y,sprite,caged,rescued,hp}=missionNpc;
        glow(x,y-19,28,caged?'#7ecbed':rescued?'#9ae6b1':'#edc68d',.25);
        spriteAt(sprite,x,y,32,1);
        if(caged) {
          shape([[x-25,y],[x-22,y-22],[x-14,y-36],[x-6,y-33],[x+8,y-48],[x+26,y-28],[x+31,y]],'#73b9da7f');
          shape([[x-11,y-38],[x-5,y-23],[x+3,y-20],[x-2,y-17],[x+7,y],[x+4,y-14],[x+7,y-22],[x-3,y-24]],'#b4f0ff');
          rect(x+15,y-25,2,19,'#9bddf8a0');
        } else if(Number.isFinite(hp)&&!rescued) {
          rect(x-12,y-39,24,3,'#39293e');
          rect(x-12,y-39,6*hp,2,'#9bdfaf');
        }
      }
      for(const item of missionItems || [])if(inFrame(item.x))questSite(item,t);
      for(const {x,y,w,art} of missionBridges || [])if(inFrame(x)||inFrame(x+w)){
        const hue={vine:'#7ba378',basalt:'#795265',orbit:'#8166ae',cover:'#7b5d53','ice-shelf':'#80c6e8',prism:'#ac8ce9',rubble:'#947667','rail-wall':'#64475a'}[art];
        const rise=['cover','prism','rail-wall'].includes(art)?35:12;
        shape([[x,y+3],[x+4,y],[x+w-6,y],[x+w,y+5],[x+w-12,y+rise],[x+10,y+rise],[x+2,y+7]],hue);
        for(let i=3;i<w-3;i+=8){
          rect(x+i,y,Math.min(w-i,6),2,area.highlight);
          rect(x+i+2,y+6,3,Math.min(rise-6,9),area.tint[3]);
        }
      }
      for(const fx of missionEffects || [])if(inFrame(fx.x)||inFrame(fx.end??fx.x)){
        const {x,y,kind,width,life,max,end,reflected}=fx;
        const age=1-life/max;
        if(kind==='laser'){
          const color=age<.62?'#bf92ea81':'#f3d9ff';
          shape([[x,y],[end,y-1],[end,y+(age<.62?2:5)],[x,y+2]],color);
          if(reflected)shape([[end-2,y],[end-51,y-43],[end-44,y-48],[end+3,y]],color);
        } else if(kind==='drop'){
          const sy=y-64+Math.min(1,age*2.7)*64;
          shape([[x-12,sy-13],[x+12,sy-13],[x+14,sy-4],[x+7,sy],[x-12,sy]],'#936d63');
          glow(x,sy,19,'#dc9f7a',.25);
        } else {
          const tint=kind==='lava'?'#ff8b49':kind==='spores'?'#a1be73':'#a0e3f4';
          const active=age>(kind==='wave'?.54:.22);
          const height=active?(kind==='wave'?30:19):4;
          glow(x,y-5,width,tint,active?.39:.18);
          for(let index=0;index<19;index++){
            const phase=(index/19+t*.44)%1, dx=(noise(index,x)-.5)*width*2;
            rect(x+dx,y-phase*height,3+index%4,2,tint);
          }
        }
      }
      if (inFrame(area.side.x)) {
        const {x,y,sprite}=area.side;
        spriteAt(sprite,x,y,35,player.x<x?-1:1,1+.02*Math.sin(t*3));
      }
      for(const zone of area.zones || []) if(inFrame(zone.x) || inFrame(zone.x+zone.w)) {
        const color={draft:'#d3c9cc',current:'#7ad7ed',gravity:'#caa2fc',heat:'#ff985e',cold:'#b7e7fa'}[zone.kind];
        const direction=zone.kind==='gravity'?-1:Math.sign(zone.strength)||1;
        for(let i=0;i<9;i++){
          const phase=(t*.35+i/9)%1;
          ctx.globalAlpha=Math.sin(phase*Math.PI)*.52;
          const x=zone.x+(zone.kind==='gravity'?noise(i,5):direction>0?phase:1-phase)*zone.w;
          const y=zone.y-(zone.kind==='gravity'?phase*56:5+noise(i,3)*33);
          rect(x,y,zone.kind==='gravity'?2:5,zone.kind==='gravity'?5:1,color);
        }
        ctx.globalAlpha=1;
      }
      for(const plate of plates || []) if(inFrame(plate.x)){
        const active=progress.devices?.[plate.target];
        rect(plate.x-13,plate.y-2,26,3,'#574145');
        rect(plate.x-10,plate.y-(active?3:6),20,2,active?'#9ae0b0':'#eab880');
      }
      for(const prop of moving || []) if(inFrame(prop.x)){
        for(const [a,b] of prop.ropes||[]) {
          ctx.strokeStyle='#926351';ctx.lineWidth=2;
          ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
          rect(a.x-4,a.y-3,8,5,'#ce9e71');rect(a.x-2,a.y-1,4,2,'#62434b');
          for(let n=1;n<9;n++)rect(a.x+(b.x-a.x)*n/9-1,a.y+(b.y-a.y)*n/9,3,2,'#e1b478');
        }
        ctx.save();ctx.translate(prop.x,prop.y);ctx.rotate(prop.angle);
        if(prop.kind==='slab') {
          for(const polygon of prop.polygons){
            shape(polygon,area.tint[3]);
            ctx.beginPath();ctx.moveTo(...polygon[0]);
            for(const point of polygon.slice(1))ctx.lineTo(...point);
            ctx.closePath();ctx.strokeStyle=area.tint[5];ctx.lineWidth=1;ctx.stroke();
          }
        } else if(prop.kind==='bridge') {
          rect(-78,-6,156,12,'#553c3a');
          for(let x=-78;x<77;x+=12){
            rect(x,-6,11,7,x%8?'#a16a49':'#946044');rect(x,-6,11,2,'#e6b07a');rect(x+4,-3,2,2,'#433344');
          }
        } else if(prop.kind==='minecart') {
          shape([[-17,-10],[17,-10],[12,7],[-12,7]],'#62515e');
          rect(-16,-11,32,3,'#b3a08d');rect(-12,-7,8,2,'#bc7f5a');
          rect(-11,7,6,6,'#392c3a');rect(5,7,6,6,'#392c3a');
        } else if(prop.kind==='float') {
          rect(-18,-10,36,4,'#583b39');
          for(let n=-18;n<18;n+=9) {
            rect(n,-8,8,16,'#a46743');rect(n+1,-6,2,11,'#c99258');
            rect(n,-10,8,2,'#f3c083');rect(n,6,8,3,'#36213a');
          }
          for(const y of [-5,3])rect(-18,y,36,2,'#433341');
          for(const x of [-15,11])rect(x,-9,3,16,'#d7b173');
          rect(-15,-18,2,9,'#7d5140');
          shape([[-14,-18],[-6,-16],[-14,-13]],'#f0724a');
        } else if(prop.kind==='boulder') {
          shape([[-12,-5],[-7,-11],[5,-12],[12,-5],[13,5],[6,12],[-7,10],[-13,3]],'#706375');
          shape([[-11,-4],[-6,-9],[5,-10],[8,-6],[-4,-3]],'#ba9ca3');
          rect(-7,4,10,2,'#494353');
        } else {
          const half=12;
          rect(-half,-9,half*2,18,'#7a523c');
          rect(-half,-9,half*2,3,'#b68353');rect(-half,7,half*2,3,'#4c3437');
          rect(-half+3,-8,2,16,'#a4a0a9');rect(half-5,-8,2,16,'#a4a0a9');
          rect(-4,-2,8,2,'#d4ab72');
        }
        ctx.restore();
      }
      if(tether){
        const slack=Math.max(0,tether.length-Math.hypot(player.x-tether.x,player.y-15-tether.y));
        ctx.beginPath();ctx.moveTo(player.x,player.y-15);
        ctx.quadraticCurveTo((player.x+tether.x)/2,(player.y-15+tether.y)/2+slack*.8,tether.x,tether.y);
        ctx.strokeStyle='#e7bb83';ctx.lineWidth=1.5;ctx.stroke();
      }
      for(const pose of trapPoses || []) if(inFrame(pose.x) || inFrame(pose.origin)) {
        const {type,x,y,w,h,origin,floor}=pose;
        const color={rock:'#dfab84',icicle:'#abedff',spore:'#a9dd7b',jet:'#ffa25e',beam:'#e2a8ff',cart:'#dac0a0',shell:'#a6e3d8',saw:'#d5b9a2'}[type];
        if(pose.warning) {
          glow(origin,floor-12,32,color,.55);
          rect(origin-1,floor-29,3,10,'#ffecab');
          rect(origin-1,floor-16,3,3,'#ffecab');
        }
        if(type==='saw'){
          ctx.beginPath();ctx.moveTo(origin,pose.anchorY);ctx.lineTo(x,y-9);ctx.strokeStyle='#c19f84';ctx.lineWidth=2;ctx.stroke();
          rect(origin-7,pose.anchorY-3,14,6,'#665063');
          const teeth=Array.from({length:24},(_,i)=>{
            const a=pose.angle+i*Math.PI/12,r=i%2?7:11;
            return [x+Math.cos(a)*r,y-9+Math.sin(a)*r];
          });
          shape(teeth,'#b4a1a1');rect(x-2,y-11,4,4,'#61525d');continue;
        }
        if(!pose.active&&!pose.visible)continue;
        if(type==='beam'||type==='jet'){
          glow(x,y-h*.6,26,color,.45);
          for(let i=-2;i<=2;i++)shape([[x+i*4-2,y],[x+i*2,y-h+Math.sin(t*21+i)*9],[x+i*4+3,y]],i%2?color:'#fff1d2');
        }else if(type==='spore'){
          for(let i=0;i<17;i++){const a=i*2.39+t;rect(x+Math.cos(a)*w*(i%5)/5,y-11+Math.sin(a)*8,4,3,color);}
        }else if(type==='cart'){
          ctx.save();ctx.translate(x,y-10);ctx.rotate(pose.angle);
          shape([[-16,-8],[16,-8],[10,7],[-10,7]],'#725853');
          rect(-14,-10,28,3,color);rect(-10,6,6,5,'#302135');rect(4,6,6,5,'#302135');
          rect(-6,-3,13,2,'#aa8c76');ctx.restore();
        }else{
          ctx.save();ctx.translate(x,y-10);ctx.rotate(pose.angle);
          shape([[-w,-h/2],[5,-h/2-2],[w,-1],[1,10],[-6,7]],color);
          rect(-5,-h/2+3,7,2,'#fff0d3');ctx.restore();
        }
      }
      for (const zone of field) {
        if (zone.effect === 'fire') fire(zone.x, zone.y, t, .85);
        else {
          glow(zone.x, zone.y, zone.effect === 'light' ? 48 : 23, zone.color, .4);
          rect(zone.x - 9, zone.y, 18, 2, zone.color);
        }
      }
      for (const actor of actors) if (inFrame(actor.x)) creature(actor, t);
      for (const shot of missiles) {
        const color = shot.effect === 'frost' ? '#9aebff' : shot.effect === 'fire' ? '#ffa269' : '#c1e981';
        glow(shot.x, shot.y, 13, color, .40);
        rect(shot.x - 4, shot.y - 2, 8, 4, color);
      }
      adventurer(player, t);
      for (const shot of projectiles) {
        glow(shot.x, shot.y, 19, shot.color, .43);
        if (shot.kind === 'beam') {
          const left = Math.min(shot.x, shot.end);
          const length = Math.abs(shot.end - shot.x);
          rect(left, shot.y - 2, length, 5, `${shot.color}80`);
          rect(left, shot.y, length, 1, '#efffff');
          glow(shot.end, shot.y, 22, shot.color, .55);
        } else if (shot.kind === 'potion') {
          rect(shot.x - 3, shot.y - 3, 6, 6, '#efdaf8');
          rect(shot.x - 2, shot.y - 1, 4, 4, shot.color);
          rect(shot.x - 1, shot.y - 5, 2, 2, '#dab0a3');
        } else {
          ctx.globalAlpha = .48;
          shot.trail.forEach((point, i) => { if (i % 2) rect(point.x, point.y, 1 + i / 5, 1, shot.color); });
          ctx.globalAlpha = 1;
          ctx.save();
          ctx.translate(shot.x, shot.y);
          ctx.rotate(Math.atan2(shot.vy, shot.vx));
          rect(-8, -1, 16, 2, shot.color);
          rect(-1, -1, 8, 1, '#f0dbff');
          rect(-6, -3, 1, 6, '#ffbd8d');
          ctx.restore();
        }
      }
      for (const particle of particles) {
        ctx.globalAlpha = Math.min(1, particle.life * 2);
        rect(particle.x, particle.y, 2, 2, particle.color);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    };
  }

  globalThis.Scenery = { create };
})();
