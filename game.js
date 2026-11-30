(() => {
  'use strict';
  const { base, heatLabels, timeLabels, react } = Alchemy;
  const $ = id => document.getElementById(id);
  const canvas = $('world');
  const panel = $('panel');
  const saveKey = 'tigel-glubin-v1';
  const camp = { x: 109, y: 272 };
  const wetBench = { x: 1165, y: 272 };
  const wall = { x: 777, y: 136, w: 27, h: 136 };
  const width = 1700;
  const platforms = [
    { x: 0, y: 272, w: 1700, h: 90 }, { x: 297, y: 237, w: 110, h: 11 },
    { x: 483, y: 216, w: 112, h: 14 }, { x: 880, y: 237, w: 108, h: 13 },
    { x: 1048, y: 207, w: 93, h: 13 }, { x: 1275, y: 234, w: 104, h: 13 },
    { x: 1476, y: 216, w: 113, h: 13 },
  ];
  const deposits = [
    ['water', 235, 272], ['ember', 355, 237], ['iron', 442, 272], ['fungus', 544, 216],
    ['water', 616, 272], ['coal', 679, 272], ['resin', 702, 272], ['crystal', 927, 237],
    ['spores', 1034, 272], ['salt', 1101, 207], ['quartz', 1319, 234], ['crystal', 1417, 272],
    ['iron', 1527, 216], ['ember', 1607, 272],
  ].map(([id, x, y]) => ({ id, x, y, taken: false }));
  const pools = [{ x: 186, w: 109 }, { x: 570, w: 75 }, { x: 1078, w: 165 }, { x: 1365, w: 75 }];
  const keys = new Set();
  const player = { x: 54, y: 272, vx: 0, vy: 0, hp: 5, direction: 1, grounded: true, hurt: 0, light: 0, guard: 0 };
  const particles = [];
  const field = [];
  const projectiles = [];
  let state = { inventory: {}, created: {}, log: [], gathered: [], sword: false, trip: 1, barrier: true, active: '', mode: 'Бросить', coating: '', opened: false };
  try {
    const saved = JSON.parse(localStorage.getItem(saveKey));
    if (saved && typeof saved === 'object') state = { ...state, ...saved };
  } catch { /* A fresh game is also playable with storage disabled. */ }
  const catalog = { ...base, ...state.created };
  for (const deposit of deposits) deposit.taken = state.gathered.includes(deposit.x);
  let camera = 0;
  let selectedBench = camp;
  let mixture = [];
  let heat = 1;
  let time = 0;
  let brewResult = '';
  let noticeUntil = 0;
  let elapsed = 0;
  let swordInFlight = false;
  let dialogMode = '';

  function save() {
    try { localStorage.setItem(saveKey, JSON.stringify(state)); } catch { /* Storage is optional. */ }
  }

  function give(id, delta) {
    state.inventory[id] = (state.inventory[id] || 0) + delta;
    if (delta > 0 && catalog[id].effect && !state.inventory[state.active]) state.active = id;
  }

  function tell(message) {
    $('notice').textContent = message;
    $('notice').classList.add('visible');
    noticeUntil = elapsed + 3.4;
  }

  function updateHud() {
    $('expedition').textContent = `Вылазка ${state.trip} · ${player.x < 145 ? 'Лаборатория' : player.x < 800 ? 'Верхняя пещера' : 'Фиолетовые глубины'}`;
    $('health').innerHTML = Array.from({ length: 5 }, (_, i) => `<span class="heart${i >= player.hp ? ' empty' : ''}" aria-hidden="true">♥</span>`).join('');
    $('health').setAttribute('aria-label', `Здоровье ${player.hp} из 5`);
    $('potion-name').textContent = state.inventory[state.active] ? `${catalog[state.active].name} ×${state.inventory[state.active]}` : 'Пусто';
    $('sword-name').textContent = state.sword ? (swordInFlight ? 'В полёте' : 'Рикошетный') : 'Пусто';
    let objective = 'Собери воду и огненный мох. Вернись к котлу.';
    if (state.inventory.water && state.inventory.ember) objective = 'Свари огненное зелье у котла.';
    if (state.opened) objective = state.trip < 2 ? 'У котла начни новую вылазку.' : 'Брось огненное зелье в заслон из корней.';
    if (!state.barrier) objective = 'Найди за заслоном фиолетовый кристалл. Сплавь его с железом.';
    if (state.inventory.alloy) objective = 'Выкуй меч у котла из рикошетного сплава.';
    if (state.sword) objective = 'Испытай меч на стенах или продолжи эксперименты.';
    $('objective').textContent = objective;
  }

  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function button(label, action, className = '', disabled = false) {
    const control = element('button', label, className);
    control.type = 'button';
    control.disabled = disabled;
    control.addEventListener('click', action);
    return control;
  }

  function sampleButton(id, label, action, disabled = false) {
    const control = button(label, action, '', disabled);
    const sample = element('span', '', 'sample');
    sample.style.setProperty('--sample', catalog[id].color);
    control.prepend(sample);
    return control;
  }

  function labeledSelect(label, options, value, change) {
    const wrapper = element('label', label);
    const select = element('select');
    options.forEach((item, index) => {
      const option = element('option', item);
      option.value = index;
      select.append(option);
    });
    select.value = value;
    select.addEventListener('change', () => change(Number(select.value)));
    wrapper.append(select);
    return wrapper;
  }

  function brew() {
    const outcome = react(mixture, catalog, { heat, time, damp: selectedBench === wetBench });
    if (!outcome) return;
    const ingredients = mixture.map(id => catalog[id].name).join(' + ');
    mixture.forEach(id => give(id, -1));
    catalog[outcome.id] = outcome.material;
    if (!base[outcome.id]) state.created[outcome.id] = outcome.material;
    give(outcome.id, 1);
    if (outcome.id === 'fire') state.opened = true;
    if (outcome.danger) {
      player.hp = Math.max(1, player.hp - 1);
      burst(selectedBench.x, selectedBench.y - 22, '#ff7469', 32);
    } else {
      burst(selectedBench.x, selectedBench.y - 22, outcome.material.color, 21);
    }
    state.log.unshift({ id: outcome.id, ingredients, heat, time, damp: selectedBench === wetBench, danger: outcome.danger });
    state.log = state.log.slice(0, 60);
    brewResult = `${outcome.danger ? 'Вспышка обожгла алхимика. ' : ''}Получено: ${outcome.material.name}.`;
    mixture = [];
    save();
    updateHud();
    renderDialog();
  }

  function freshExpedition() {
    for (const deposit of deposits) deposit.taken = false;
    state.gathered = [];
    field.length = 0;
    projectiles.length = 0;
    swordInFlight = false;
    state.trip++;
    Object.assign(player, { x: 54, y: 272, vx: 0, vy: 0, hp: 5, hurt: 0, light: 0, guard: 0, grounded: true });
    camera = 0;
    panel.close();
    save();
    updateHud();
    tell(`Вылазка ${state.trip}. Реагенты снова появились в пещере.`);
  }

  function renderBrew(body) {
    const stash = element('div', '', 'row ingredients');
    const filtered = Object.entries(state.inventory).filter(([, count]) => count > 0);
    for (const [id, count] of filtered) {
      const available = count - mixture.filter(item => item === id).length;
      stash.append(sampleButton(id, `${catalog[id].name} ×${available}`, () => {
        mixture.push(id);
        renderDialog();
      }, !available || mixture.length >= 6));
    }
    if (!filtered.length) stash.append(element('p', 'Сумка пуста. Реагенты можно собрать в пещере.'));
    const slots = element('div', '', 'row mixture');
    mixture.forEach((id, index) => slots.append(sampleButton(id, `${index + 1}. ${catalog[id].name} ×`, () => {
      mixture.splice(index, 1);
      renderDialog();
    })));
    if (!mixture.length) slots.append(element('p', 'Добавь от двух до шести порций. Повторный выбор меняет пропорции.'));
    const settings = element('div', '', 'settings');
    settings.append(labeledSelect('Нагрев', heatLabels, heat, value => { heat = value; }), labeledSelect('Выдержка', timeLabels, time, value => { time = value; }));
    const actions = element('div', '', 'row');
    actions.append(button('Смешать', brew, 'primary', mixture.length < 2));
    if (state.inventory.alloy && !state.sword) actions.append(button('Выковать меч', () => {
      give('alloy', -1);
      state.sword = true;
      brewResult = 'Рикошетный меч готов. Нажми F или на ячейку меча, чтобы бросить его.';
      save();
      updateHud();
      renderDialog();
    }));
    if (selectedBench === camp) actions.append(button('Начать новую вылазку', freshExpedition));
    body.append(element('h3', 'Сумка'), stash, element('h3', 'Порядок в котле'), slots, settings, actions);
    if (brewResult) body.append(element('p', brewResult, 'readout'));
  }

  function renderJournal(body) {
    body.append(element('h3', 'Заметки алхимика'), element('p', 'Добавь пещерную воду, затем огненный мох. Умеренный нагрев и короткая выдержка дадут огненное зелье. Железо с фиолетовым кристаллом дают сплав при сильном нагреве и короткой выдержке.', 'help'));
    body.append(element('p', 'E — собрать реагент или открыть котёл. 1 — выбрать зелье и способ применения. Q — применить выбранное зелье. F — бросить меч. У дальнего котла влажный воздух меняет реакции.', 'help'));
    body.append(element('h3', 'Проведённые опыты'));
    if (!state.log.length) body.append(element('p', 'Записей пока нет.'));
    const entries = element('ul', '', 'log');
    state.log.forEach(entry => {
      const line = element('li', `${catalog[entry.id]?.name ?? entry.id}${entry.danger ? ' · вспышка' : ''}`);
      line.append(element('small', `${entry.ingredients} · ${heatLabels[entry.heat]} · ${timeLabels[entry.time].toLowerCase()} выдержка · ${entry.damp ? 'влажно' : 'сухо'}`));
      entries.append(line);
    });
    if (state.log.length) body.append(entries);
  }

  function renderPotions(body) {
    const stash = element('div', '', 'row ingredients');
    for (const [id, count] of Object.entries(state.inventory)) {
      if (count <= 0 || !catalog[id].effect) continue;
      const control = sampleButton(id, `${catalog[id].name} ×${count}`, () => {
        state.active = id;
        save();
        updateHud();
        renderDialog();
      });
      control.classList.toggle('selected', state.active === id);
      stash.append(control);
    }
    if (!stash.children.length) stash.append(element('p', 'Свари жидкий состав у котла.'));
    const modes = element('div', '', 'row use-modes');
    for (const mode of ['Бросить', 'Выпить', 'Разлить', 'Нанести на меч']) {
      modes.append(button(mode, () => {
        state.mode = mode;
        save();
        renderDialog();
      }, state.mode === mode ? 'selected' : '', mode === 'Нанести на меч' && !state.sword));
    }
    body.append(stash, element('h3', 'При нажатии Q'), modes);
  }

  function renderDialog() {
    const descriptions = {
      brew: [selectedBench === camp ? 'Лаборатория · сухо' : 'Полевой котёл · влажно', 'Алхимический котёл', renderBrew],
      journal: ['Рецепты и записи', 'Журнал алхимика', renderJournal],
      potions: ['Сумка алхимика', 'Зелья', renderPotions],
    };
    const [subtitle, title, render] = descriptions[dialogMode];
    $('panel-subtitle').textContent = subtitle;
    $('panel-title').textContent = title;
    const body = element('div', '', 'panel-body');
    render(body);
    $('panel-content').replaceChildren(body);
  }

  function openDialog(mode) {
    keys.clear();
    dialogMode = mode;
    renderDialog();
    if (!panel.open) panel.showModal();
  }

  function interactable() {
    const near = (x, y, range) => Math.abs(player.x - x) < range && Math.abs(player.y - y) < 25;
    const deposit = deposits.find(item => !item.taken && near(item.x, item.y, 27));
    if (deposit) return { label: `Собрать · ${catalog[deposit.id].name}`, action: () => {
      deposit.taken = true;
      state.gathered.push(deposit.x);
      give(deposit.id, deposit.id === 'water' ? 3 : 2);
      burst(deposit.x, deposit.y - 8, catalog[deposit.id].color, 11);
      tell(`В сумке: ${catalog[deposit.id].name} ×${state.inventory[deposit.id]}`);
      save();
      updateHud();
    } };
    const bench = [camp, wetBench].find(item => near(item.x, item.y, 36));
    if (bench) return { label: 'Открыть котёл', action: () => {
      selectedBench = bench;
      mixture = [];
      heat = 1;
      time = 0;
      brewResult = '';
      openDialog('brew');
    } };
    return null;
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) particles.push({ x, y, vx: (Math.random() - .5) * 120, vy: -20 - Math.random() * 100, life: .3 + Math.random() * .65, color });
  }

  function hurt() {
    if (player.hurt > 0 || player.guard > 0) return;
    player.hurt = 1.05;
    player.hp--;
    if (!player.hp) {
      Object.assign(player, { x: 54, y: 272, hp: 5, vx: 0, vy: 0, grounded: true });
      camera = 0;
      tell('Алхимик очнулся у котла. Сумка при нём.');
    }
    updateHud();
  }

  function splash(x, y, effect, color) {
    burst(x, y, color, 24);
    field.push({ x, y, effect, color, life: effect === 'fire' ? 4.2 : 6 });
    if (effect === 'fire' && state.barrier && x >= wall.x - 55 && x <= wall.x + wall.w + 35 && y >= wall.y - 15) {
      state.barrier = false;
      tell('Корни прогорели. Фиолетовые глубины открыты.');
      burst(wall.x + 13, 224, '#ff9c62', 36);
      save();
      updateHud();
    }
  }

  function usePotion() {
    const id = state.active;
    if (!state.inventory[id]) return tell('В ячейке нет зелья.');
    if (state.mode === 'Нанести на меч' && !state.sword) return tell('Сначала выкуй меч.');
    const { effect, color, name } = catalog[id];
    give(id, -1);
    if (state.mode === 'Бросить') {
      projectiles.push({ kind: 'potion', x: player.x + player.direction * 9, y: player.y - 19, vx: player.direction * 210, vy: -90, effect, color, life: 3 });
    } else if (state.mode === 'Разлить') {
      splash(player.x + player.direction * 19, player.y - 2, effect, color);
    } else if (state.mode === 'Нанести на меч') {
      state.coating = id;
      tell(`На клинке: ${name}.`);
    } else {
      if (effect === 'heal') player.hp = Math.min(5, player.hp + 2);
      if (effect === 'fire' || effect === 'guard') player.guard = 12;
      if (effect === 'light') player.light = 22;
      burst(player.x, player.y - 12, color, 19);
      tell({ heal: 'Восстановлено до двух сердец.', fire: 'Огненная защита на 12 секунд.', guard: 'Каменная кожа на 12 секунд.', light: 'Свечение на 22 секунды.' }[effect]);
    }
    if (!state.inventory[id]) state.active = Object.keys(state.inventory).find(item => state.inventory[item] && catalog[item].effect) || '';
    save();
    updateHud();
  }

  function throwSword() {
    if (!state.sword) return tell('Сначала выкуй меч у котла.');
    if (swordInFlight) return;
    const coating = catalog[state.coating];
    projectiles.push({ kind: 'sword', x: player.x + player.direction * 9, y: player.y - 18, vx: 253 * player.direction, vy: player.grounded ? -88 : -24, life: 5.2, color: coating?.color ?? '#cf93ff', effect: coating?.effect, trail: [] });
    swordInFlight = true;
    state.coating = '';
    save();
    updateHud();
  }

  function handle(key, repeated = false) {
    if (panel.open) return;
    keys.add(key);
    if (repeated) return;
    if (['Space', 'KeyW', 'ArrowUp'].includes(key) && player.grounded) {
      player.vy = -288;
      player.grounded = false;
    }
    if (key === 'KeyE') interactable()?.action();
    if (key === 'KeyQ') usePotion();
    if (key === 'KeyF') throwSword();
    if (key === 'Digit1') openDialog('potions');
    if (key === 'KeyJ') openDialog('journal');
  }

  window.addEventListener('keydown', event => {
    if (panel.open || event.target.closest?.('button') && event.code === 'Space') return;
    if (['Space', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    handle(event.code, event.repeat);
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());
  $('close').addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => canvas.focus({ preventScroll: true }));
  $('journal').addEventListener('click', () => openDialog('journal'));
  $('potion').addEventListener('click', () => openDialog('potions'));
  $('sword').addEventListener('click', throwSword);
  for (const control of document.querySelectorAll('[data-key]')) {
    const key = control.dataset.key;
    control.addEventListener('pointerdown', event => {
      event.preventDefault();
      control.setPointerCapture(event.pointerId);
      handle(key);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) control.addEventListener(event, () => keys.delete(key));
    control.addEventListener('click', event => {
      if (event.detail === 0) { handle(key); keys.delete(key); }
    });
  }

  function updatePlayer(dt) {
    const walking = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    if (walking) player.direction = walking;
    player.vx = walking * 137;
    let nextX = Math.max(13, Math.min(width - 13, player.x + player.vx * dt));
    if (state.barrier && player.y > wall.y) {
      if (player.x <= wall.x - 7) nextX = Math.min(nextX, wall.x - 7);
      if (player.x >= wall.x + wall.w + 7) nextX = Math.max(nextX, wall.x + wall.w + 7);
    }
    player.x = nextX;
    player.vy += 530 * dt;
    const nextY = player.y + player.vy * dt;
    const floor = platforms.find(item => player.x > item.x && player.x < item.x + item.w && player.y <= item.y && nextY >= item.y);
    player.y = floor ? floor.y : nextY;
    player.grounded = Boolean(floor);
    if (floor) player.vy = 0;
    player.hurt = Math.max(0, player.hurt - dt);
    player.light = Math.max(0, player.light - dt);
    player.guard = Math.max(0, player.guard - dt);
    if (player.y > 260 && [1020, 1445].some(x => Math.abs(player.x - x) < 16)) hurt();
    for (const zone of field) {
      if (Math.abs(player.x - zone.x) >= 15 || Math.abs(player.y - zone.y) >= 16) continue;
      if (zone.effect === 'fire') hurt();
      if (zone.effect === 'heal' && player.hp < 5 && !zone.entered) {
        zone.entered = true;
        player.hp++;
        updateHud();
      }
      if (zone.effect === 'light') player.light = Math.max(player.light, 5);
      if (zone.effect === 'guard') player.guard = Math.max(player.guard, 3);
    }
    const target = Math.max(0, Math.min(width - canvas.width, player.x - canvas.width * .36));
    camera += (target - camera) * Math.min(1, dt * 6);
  }

  function updateEffects(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const shot = projectiles[i];
      shot.life -= dt;
      const before = shot.y;
      const previousX = shot.x;
      shot.vy += (shot.kind === 'sword' ? 245 : 470) * dt;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      const floor = platforms.filter(item => shot.x >= item.x && shot.x <= item.x + item.w && before <= item.y && shot.y >= item.y).sort((a, b) => a.y - b.y)[0];
      const rootHit = state.barrier && shot.x > wall.x && shot.x < wall.x + wall.w && shot.y > wall.y;
      const side = shot.x < 8 || shot.x > width - 8 || rootHit;
      if (shot.kind === 'potion' && (floor || side || shot.life <= 0)) {
        splash(shot.x, floor ? floor.y - 2 : shot.y, shot.effect, shot.color);
        projectiles.splice(i, 1);
      } else if (shot.kind === 'sword') {
        if (floor || side) {
          if (floor) { shot.y = floor.y - 1; shot.vy = -Math.max(76, Math.abs(shot.vy) * .83); }
          if (side) { shot.x = previousX; shot.vx *= -1; }
          if (shot.effect) splash(shot.x, shot.y, shot.effect, shot.color);
          else burst(shot.x, shot.y, shot.color, 9);
        }
        shot.trail.push({ x: shot.x, y: shot.y });
        if (shot.trail.length > 13) shot.trail.shift();
        if (shot.life <= 0) {
          projectiles.splice(i, 1);
          swordInFlight = false;
          updateHud();
        }
      }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const particle = particles[i];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 110 * dt;
      if (particle.life < 0) particles.splice(i, 1);
    }
    for (let i = field.length - 1; i >= 0; i--) {
      field[i].life -= dt;
      if (field[i].life < 0) field.splice(i, 1);
    }
  }

  let last = performance.now();
  let lastArea = '';
  const draw = Scenery.create(canvas, { platforms, deposits, pools, camp, wetBench, wall, width, catalog });
  function resizeCanvas() {
    const view = canvas.getBoundingClientRect();
    if (view.height) canvas.width = Math.max(245, Math.min(1120, Math.round(360 * view.width / view.height)));
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  function tick(now) {
    const dt = Math.min(.033, Math.max(0, (now - last) / 1000));
    last = now;
    elapsed += dt;
    if (!panel.open) {
      updatePlayer(dt);
      updateEffects(dt);
      const context = interactable();
      $('context').hidden = !context;
      if (context) $('context').textContent = `E · ${context.label}`;
    }
    if (elapsed >= noticeUntil) $('notice').classList.remove('visible');
    const area = player.x < 145 ? 'camp' : player.x < 800 ? 'near' : 'deep';
    if (lastArea !== area) {
      lastArea = area;
      updateHud();
    }
    draw({ player, camera, elapsed, particles, field, projectiles, barrier: state.barrier });
    requestAnimationFrame(tick);
  }
  updateHud();
  requestAnimationFrame(tick);
})();
