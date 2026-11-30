(() => {
  'use strict';

  const rockColors = ['#362a46', '#40334e', '#4e3c58', '#29243b', '#514259', '#322a40', '#5b485d'];
  const sprite = [
    '.......hhh........', '.....hhhhhh.......', '....hhHHHhhh......', '...hhHHHHHhhh.....',
    '..hhHHHhhhhhhh....', '..hhhhhhhSSn......', '..hhhhhhSSSn......', '...dhhhhSSns......',
    '...ddshhhhh.......', '...ddKHHhh...f....', '..ddKHKKHH..fff...', '..ddKHKkSHHffFf...',
    '..ddKKKkSHH.fFf...', '...dKKkKKK..fff...', '...dKKKkkkk.......', '....KKKKKKK.......',
    '....BB.KBB........', '....BB..BB........', '...BBB..BBB.......',
  ];
  const spriteColors = { h: '#93512f', H: '#e49b50', S: '#f8bd93', n: '#4c293b', s: '#c17c69', d: '#483146', K: '#bf7645', k: '#755044', B: '#352738', f: '#ecc7e8', F: '#c575ed' };

  function noise(a, b = 0) {
    const value = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return value - Math.floor(value);
  }

  function create(canvas, { platforms, deposits, pools, camp, wetBench, wall, width, catalog }) {
    const ctx = canvas.getContext('2d');
    const background = new Image();
    background.src = 'cave.png';
    const bed = document.createElement('canvas');
    bed.width = width;
    bed.height = 360;
    const stone = bed.getContext('2d');

    for (const { x, y, w, h } of platforms) {
      stone.fillStyle = '#262037';
      stone.fillRect(x, y, w, h);
      stone.save();
      stone.beginPath();
      stone.rect(x, y, w, h);
      stone.clip();
      for (let row = 0; row * 9 < h; row++) {
        let offset = row % 2 ? -8 : 0;
        while (offset < w) {
          const value = noise(x + offset, row * 11 + y);
          const length = 7 + Math.floor(value * 14);
          stone.fillStyle = rockColors[Math.floor(value * rockColors.length)];
          stone.fillRect(x + offset, y + row * 9 + 1, length - 1, 7 + Number(value > .4));
          stone.fillStyle = row ? '#6c537742' : '#ad779462';
          stone.fillRect(x + offset + 1, y + row * 9 + 1, Math.floor(length * .62), 1);
          stone.fillStyle = '#1a152a55';
          stone.fillRect(x + offset + Math.floor(length * .55), y + row * 9 + 4, Math.floor(length * .4), 2);
          offset += length;
        }
      }
      for (let i = 0; i < w; i += 3) {
        const value = noise(x + i, y);
        stone.fillStyle = value > .6 ? '#b086827f' : value > .2 ? '#7d617d' : '#544560';
        stone.fillRect(x + i, y, 3, value > .7 ? 2 : 1);
      }
      stone.restore();
    }
    for (const { x, w } of pools) {
      const fill = stone.createLinearGradient(0, 272, 0, 298);
      fill.addColorStop(0, '#2c4674');
      fill.addColorStop(1, '#1d2341');
      stone.fillStyle = fill;
      stone.fillRect(x, 268, w, 28);
      stone.fillStyle = '#a3acdb45';
      stone.fillRect(x + 5, 269, w - 10, 1);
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
      if (player.hurt && Math.floor(t * 16) % 2) return;
      const moving = player.grounded && player.vx;
      const step = Math.floor(t * 13) % 4;
      const bounce = moving && step % 2 ? 1 : 0;
      const height = 22 + bounce;
      glow(player.x + player.direction * 4, player.y - 13, player.light ? 97 : 35, player.light ? '#dbb5ff' : '#ffb76f', .38);
      if (player.guard) glow(player.x, player.y - 11, 16, '#f0a964', .5);
      ctx.save();
      ctx.translate(Math.round(player.x), Math.round(player.y - height));
      ctx.scale(player.direction, 1);
      sprite.forEach((line, row) => [...line].forEach((pixel, col) => {
        if (!spriteColors[pixel]) return;
        const foot = row >= 16 && moving ? (col > 7 ? step % 2 : -(step % 2)) : 0;
        rect((col - 8) * 1.2 + foot, row * 1.15, 2, 2, spriteColors[pixel]);
      }));
      ctx.restore();
    }

    return ({ player, camera, elapsed: t, particles, field, projectiles, barrier }) => {
      const w = canvas.width;
      ctx.imageSmoothingEnabled = false;
      rect(0, 0, w, 360, '#1b1833');
      if (background.complete && background.naturalWidth) {
        const backdropWidth = Math.max(w + 340, 880);
        ctx.drawImage(background, -camera * (backdropWidth - w) / Math.max(1, width - w), 0, backdropWidth, 360);
      }
      ctx.save();
      ctx.translate(-Math.floor(camera), 0);
      for (let i = 0; i < 94; i++) {
        const x = 18 + noise(i, 32) * (width - 36) + Math.sin(t * .8 + i) * 8;
        const y = 56 + noise(i, 21) * 214 + Math.sin(t * .9 + i * 7) * 5;
        rect(x, y, i % 5 ? 1 : 2, 1, i % 3 ? '#d0a6fd83' : '#ffc79d8f');
      }
      ctx.drawImage(bed, 0, 0);
      for (const { x, w: poolWidth } of pools) {
        for (let i = 0; i < 14; i++) {
          const ripple = (noise(i, x) * poolWidth + t * (2 + i % 4)) % (poolWidth - 16);
          rect(x + ripple, 270 + i % 6 * 3, 2 + i % 10, 1, i % 3 ? '#8b9bdd65' : '#ceb1e76e');
        }
      }
      for (const { x, y } of [camp, wetBench]) {
        for (let i = 0; i < 6; i++) {
          rect(x - 11 + (i % 2) * 4, y + 3 + i * 2, 13 - i, 1, x === camp.x ? '#ef95563f' : '#b697ef66');
        }
      }
      for (const x of [1020, 1445]) {
        glow(x, 269, 28, '#9ad5ad', .22);
        for (let i = -2; i <= 2; i++) {
          const h = 4 + noise(i, x) * 10;
          shape([[x + i * 5 - 3, 272], [x + i * 5, 272 - h], [x + i * 5 + 3, 272]], '#89b99a');
        }
      }
      kettle(camp, t, false);
      kettle(wetBench, t, true);
      deposits.forEach(item => resource(item, t));
      if (barrier) roots(t);
      for (const zone of field) {
        if (zone.effect === 'fire') fire(zone.x, zone.y, t, .85);
        else {
          glow(zone.x, zone.y, zone.effect === 'light' ? 48 : 23, zone.color, .4);
          rect(zone.x - 9, zone.y, 18, 2, zone.color);
        }
      }
      adventurer(player, t);
      for (const shot of projectiles) {
        glow(shot.x, shot.y, 19, shot.color, .43);
        if (shot.kind === 'potion') {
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
