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

  function create(canvas, { area, wall, switchplate, catalog }) {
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
      grades.forEach(({x,y},i)=>i?stone.lineTo(x,y):stone.moveTo(x,y));
      stone.lineTo(width,grades.at(-1).y);stone.lineTo(width,390);stone.lineTo(grades[0].x,390);stone.closePath();
      stone.save();stone.clip();
      stone.fillStyle=area.tint[3];stone.fillRect(0,0,width,390);
      for(const {x,y} of grades){
        for(let band=0;band<7;band++){
          const depth=band*17+noise(x,band)*9;
          stone.fillStyle=band===0?area.highlight:area.tint[1+Math.floor(noise(x,band+9)*5)];
          stone.fillRect(x,y+depth,8,band===0?2:4+noise(x,band+1)*11);
        }
      }
      stone.restore();
    }
    for (const { x, y, w, h, grade } of platforms) {
      if(grade)continue;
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
      rect(x-39,y-50,7,10,'#94788c');
      rect(x+32,y-50,7,10,'#94788c');
      rect(x-34,y-53,68,6,'#a4879d');
      shape([[x-30,y-50],[x-22,y-56],[x+21,y-56],[x+30,y-50],[x+20,y-46],[x-21,y-46]],color);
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

    function adventurer(player, t) {
      const moving = player.grounded && player.vx;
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
      sprite.forEach((line, row) => [...line].forEach((pixel, col) => {
        if (!spriteColors[pixel]) return;
        const foot = row >= 16 && moving ? (col > 7 ? step % 2 : -(step % 2)) : 0;
        rect((col - 8) * 1.2 + foot, row * 1.15, 2, 2, spriteColors[pixel]);
      }));
      ctx.restore();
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

    return ({ player, camera, elapsed: t, particles, field, projectiles, barrier, actors, missiles, exitOpen, switchOpen, progress, trapClock, trapsOff, brewing }) => {
      const w = canvas.width;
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
      for (let i = Math.floor(camera / 10); i < Math.ceil((camera + w) / 10); i++) {
        const x = i * 10 + Math.sin(t * .8 + i) * 8;
        const y = 56 + noise(i, 21) * 214 + Math.sin(t * .9 + i * 7) * 5;
        rect(x, y, i % 5 ? 1 : 2, 1, i % 3 ? '#d0a6fd83' : '#ffc79d8f');
      }
      ctx.drawImage(bed, 0, 0);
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
      if (area.intro && inFrame(switchplate.x)) {
        const color = switchOpen ? '#94f3b3' : '#ffcc80';
        const { x, y, target, height } = switchplate;
        glow(x, y - 3, 24, color, .38);
        rect(x - 10, y - 2, 20, 3, color);
        rect(x + 1, y - 8, 3, 2, color);
        glow(target, height, 25, color, .36);
        shape([[target - 8, height], [target, height - 8], [target + 8, height], [target, height + 8]], color);
        rect(target - 3, height - 3, 6, 6, area.tint[3]);
      }
      if (inFrame(area.exit)) portal(area.exit, t, exitOpen);
      if (area.index && inFrame(26)) portal(26, t, true);
      if (inFrame(area.side.x)) {
        const { x, y, sprite } = area.side;
        if (progress.quest !== 'done') {
          const flag = y - 41 + Math.sin(t * 3) * 3;
          glow(x, flag, 12, '#f9c88c', .44);
          rect(x - 1, flag, 2, 6, '#ffd718');
          rect(x - 1, flag + 8, 2, 2, '#ffd718');
        }
        spriteAt(sprite, x, y, 35, player.x < x ? -1 : 1, 1 + .02 * Math.sin(t * 3));
      }
      for (const mark of area.marks) {
        if (!inFrame(mark.x)) continue;
        const color = progress.marks[mark.id] ? '#ffd392' : '#b783ff';
        rect(mark.x - 3, mark.y - 13, 6, 13, area.tint[6]);
        glow(mark.x, mark.y - 16, 21, color, .34);
        rect(mark.x - 3, mark.y - 17, 6, 4, color);
      }
      for(const device of area.devices) if(inFrame(device.x)){
        const {x,y,effect,id}=device;
        const color=progress.devices?.[id]?'#8de6bd':Alchemy.effects[effect]?.color||'#ffd18a';
        glow(x,y-12,23,color,.38);
        shape([[x-9,y],[x-8,y-20],[x,y-26],[x+8,y-20],[x+9,y]],area.tint[3]);
        rect(x-7,y-4,14,4,area.tint[6]);rect(x-2,y-18,4,12,color);
        rect(x-5,y-15,11,2,color);
      }
      if(!trapsOff)for(const trap of area.traps)if(inFrame(trap.x)){
        const pose=Campaign.trapPose(trap,trapClock);
        const color={rock:'#dfab84',icicle:'#abedff',spore:'#a9dd7b',jet:'#ffa25e',beam:'#e2a8ff',cart:'#dac0a0',shell:'#a6e3d8'}[trap.type];
        const {x,y,h,w}=pose;
        rect(trap.x-7,trap.y-2,14,2,color);
        if(pose.warning){glow(trap.x,trap.y-10,23,color,.48);rect(trap.x-1,trap.y-21,2,7,'#ffecab');rect(trap.x-1,trap.y-12,2,2,'#ffecab');}
        if(!pose.active)continue;
        if(trap.type==='beam'||trap.type==='jet'){
          glow(x,y-h*.6,26,color,.45);
          for(let i=-2;i<=2;i++)shape([[x+i*4-2,y],[x+i*2,y-h+Math.sin(t*21+i)*9],[x+i*4+3,y]],i%2?color:'#fff1d2');
        }else if(trap.type==='spore'){
          for(let i=0;i<17;i++){const a=i*2.39+t;rect(x+Math.cos(a)*w*(i%5)/5,y-11+Math.sin(a)*8,4,3,color);}
        }else if(trap.type==='cart'){
          shape([[x-w,y-17],[x+w,y-17],[x+9,y-4],[x-9,y-4]],color);rect(x-9,y-5,5,5,'#514159');rect(x+4,y-5,5,5,'#514159');
        }else{
          shape([[x-w,y-h],[x+5,y-h-2],[x+w,y-h*.55],[x+1,y],[x-6,y-3]],color);
          rect(x-5,y-h+3,7,2,'#fff0d3');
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
