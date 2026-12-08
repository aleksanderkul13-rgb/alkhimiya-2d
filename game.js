(() => {
  'use strict';
  const { base, heatLabels, timeLabels, effects, react } = Alchemy;
  const $ = id => document.getElementById(id);
  const canvas = $('world');
  const panel = $('panel');
  const saveKey = 'tigel-glubin-v1';
  const wall = { x: 777, y: 136, w: 27, h: 136 };
  const switchplate = { x: 1228, y: 272, target: 1512, height: 252 };
  const keys = new Set();
  const player = { x: 54, y: 272, vx: 0, vy: 0, hp: 5, direction: 1, grounded: true, hurt: 0, light: 0, guard: 0, slow: 0, haste: 0, leap: 0, fury: 0, dash: 0, dashRest: 0, drop: 0, strike: 0, armorRest: 0 };
  const particles = [];
  const field = [];
  const projectiles = [];
  let state = { inventory: {}, created: {}, log: [], gathered: [], sword: false, trip: 1, barrier: true, active: '', mode: 'Бросить', coating: '', opened: false,
    area: 'cave', books: {}, bosses: {}, cleared: {}, blade: 'ricochet', armor: '', switchOpen: false, weaknesses: {},
    level: null, unlocked: 0, levels: {}, completed: {}, music: true };
  try {
    const saved = JSON.parse(localStorage.getItem(saveKey));
    if (saved && typeof saved === 'object') state = { ...state, ...saved };
  } catch { /* A fresh game is also playable with storage disabled. */ }
  if (state.campaignVersion !== 2) {
    const priorLevel = state.level ?? (state.area === 'jungle' ? 20 : state.area === 'ice' ? 10 : 0);
    const completed = {};
    for (let chapter = 0; chapter < Campaign.chapters.length; chapter++) {
      if (state.completed[chapter * 10 + 9] || state.bosses[Campaign.chapters[chapter].boss]) {
        for (let stage = 0; stage < 3; stage++) completed[chapter * 3 + stage] = true;
      }
    }
    const lastCleared = Math.max(-1, ...Object.keys(completed).map(Number));
    state.level = Campaign.oldIndex(priorLevel);
    state.unlocked = Math.min(Campaign.size - 1, Math.max(state.level, Campaign.oldIndex(state.unlocked), lastCleared + 1));
    state.completed = completed;
    state.levels = {};
    state.materials = {};
    state.gathered = state.gathered.filter(key => typeof key === 'number');
    state.cleared = Object.fromEntries(Object.entries(state.cleared).filter(([id]) => !id.includes('/') || id.startsWith('0/')));
    state.campaignVersion = 2;
  }
  const catalog = { ...base, ...state.created };
  const music = GameMusic.create(state.music);
  let camera = 0;
  let area;
  let fight;
  let draw;
  let selectedBench;
  let mixture = [];
  let heat = 1;
  let time = 0;
  let brewResult = '';
  let brewPreview = null, brewFlashUntil = 0;
  let liveBrew = null;
  let kettlePour = null;
  let brewTab = 'reagents';

  function refreshBrewPreview() {
    liveBrew = { bench: selectedBench, counts: mixture.length, heat, stir, material: brewPreview, sample: null };
    if (mixture.length < 2) return;
    const outcome = react(mixture, catalog, options());
    if (!outcome) return;
    liveBrew.material = outcome.material;
    liveBrew.danger = outcome.danger;
    const material = outcome.material;
    if (outcome.danger || !material.effect || [1, 2].includes(material.trigger)) return;

    const reactions = new Set(material.effects || [material.effect]);
    const cellSize = MaterialWorld.SIZE;
    const suitable = [...physics.cells.values()].filter(cell => {
      const distance = Math.abs(cell.x * cellSize - selectedBench.x);
      if (distance < 45 || distance > Math.min(205, canvas.width * .34)) return false;
      if (Math.abs(cell.y * cellSize - selectedBench.y) > 85) return false;
      return reactions.has('frost') && cell.type === 'water'
        || reactions.has('fire') && (cell.type === 'ice' || cell.fuel > 0)
        || reactions.has('shock') && Alchemy.properties(catalog[cell.id]).electrical > .2
        || reactions.has('acid') && ['metal', 'wood'].includes(cell.type)
        || reactions.has('heal') && cell.type === 'plant';
    });
    suitable.sort((a,b) => Math.abs(a.x * cellSize - selectedBench.x) - Math.abs(b.x * cellSize - selectedBench.x));
    const target = suitable[0];
    if (!target) return;

    const x = target.x * cellSize + 3;
    const y = target.y * cellSize + 3;
    const snapshot = physics.snapshot();
    // Simulate the same splash in a disposable copy. The campaign receives neither matter nor discoveries.
    const demo = MaterialWorld.create(area, { ...catalog, [outcome.id]: material }, snapshot);
    demo.apply(x, y, outcome.id);
    for (let frame = 0; frame < 24; frame++) demo.update(MaterialWorld.STEP);
    const changed = [];
    for (const cell of demo.cells.values()) {
      if (Math.hypot(cell.x * cellSize + 3 - x, cell.y * cellSize + 3 - y) > 66) continue;
      const before = physics.cells.get(cell.y * Math.ceil(area.width / cellSize) + cell.x);
      if (cell.type === 'ice' && before?.type !== 'ice') changed.push({...cell, ghost: 'ice'});
      else if (cell.type === 'steam' && before?.type !== 'steam') changed.push({...cell, ghost: 'steam'});
      else if (cell.charge > .35 && (before?.charge || 0) < cell.charge) changed.push({...cell, ghost: 'shock'});
      else if (cell.fuel > 0 && cell.temperature >= Alchemy.properties(catalog[cell.id] || material).ignition) changed.push({...cell, ghost: 'fire'});
      else if (cell.type === 'plant' && before?.type !== 'plant') changed.push({...cell, ghost: 'plant'});
      else if (cell.type !== before?.type && before && ['metal', 'wood', 'ice'].includes(before.type)) changed.push({...cell, ghost: 'changed'});
    }
    liveBrew.sample = { x, y, changed, color: material.color };
  }

  function updateBrewScene() {
    refreshBrewPreview();
    const caption = $('brew-scene-note');
    if (!caption) return;
    if (liveBrew.danger) caption.textContent = 'Смесь близка к вспышке. Уменьши нагрев.';
    else if (liveBrew.sample?.changed.length) caption.textContent = 'Пунктир указывает на пробу реакции. Нажми «Сварить», чтобы получить флакон.';
    else if (liveBrew.sample) caption.textContent = 'На этом участке быстрая проба не показала видимых изменений.';
    else if (mixture.length >= 2) caption.textContent = 'Изменения смеси видны в котле.';
    else caption.textContent = 'Выбери реагенты, чтобы добавить их прямо в котёл.';
  }

  let noticeUntil = 0;
  let elapsed = 0;
  let swordInFlight = false;
  let dialogMode = '';
  let exactHint = false;
  let healingHits = 0;
  let trapClock = 0, syncUntil = 0;
  let physics;
  let stir = 0, process = 0, trigger = 0;
  let sandboxBackup = null;
  state.materials ??= {};
  state.observations ??= {};
  const ambient = () => [20, 3, 28, 10, 30, 65, 12][area.chapter];
  const options = () => ({ heat, time, damp: Boolean(selectedBench.damp), stir, process, trigger, ambient: ambient(), known: knownEffects() });
  function observe(id, message) {
    const notes = state.observations[id] ??= [];
    if (!notes.includes(message)) { notes.push(message); tell(message); }
  }
  function collectSample() {
    const sample = physics.collect(player.x + player.direction * 16, player.y - 7);
    if (!sample) return tell('Подойди к веществу: для образца нужны шесть частиц. Поглотитель · R.');
    const source = catalog[sample.id];
    // Samples preserve the actual phase and temperature instead of turning every substance into water.
    const origin = source.sourceName || source.name;
    const physical = { ...Alchemy.properties(source), temperature: Math.round(sample.temperature / 5) * 5,
      fuel:sample.fuel, cold:sample.cold, life:sample.life, acidity:Alchemy.properties(source).acidity*sample.health };
    const mods=(source.effects || [source.effect]).filter(e=>e && (e!=='fire'||sample.fuel>.05) && (e!=='frost'||sample.cold>.05) && (e!=='shock'||sample.charge>.1) && (e!=='heal'||sample.life>.05));
    const id = `sample-${Alchemy.identity(JSON.stringify([origin,sample.type,physical,sample.charge]))}`;
    catalog[id] = { ...source, sourceName:origin, name: `${origin} · образец ${Math.round(sample.temperature)}°`,
      liquid: ['water', 'liquid', 'steam'].includes(sample.type), phase: sample.type,
      physical, storedCharge:sample.charge, effects:mods, effect:mods[0], trigger:0 };
    state.created[id] = catalog[id]; give(id, 1);
    tell(`Собран образец: ${source.name}. Добавь его в следующую смесь.`); save(); updateHud();
  }
  function laboratory() {
    if (sandboxBackup) {
      const backup = sandboxBackup; sandboxBackup = null; physics = null;
      state = backup.state;
      for (const id of Object.keys(catalog)) delete catalog[id];
      Object.assign(catalog, base, state.created);
      panel.close(); enterArea(state.level, backup.player.x); Object.assign(player, backup.player);
      tell('Возвращение в кампанию. Запасы и открытия сохранены.'); return;
    }
    state.materials[area.index] = physics.snapshot();
    sandboxBackup = { state: JSON.parse(JSON.stringify(state)), player: { ...player } };
    state = JSON.parse(JSON.stringify(state)); state.materials = {}; physics = null;
    for (const id of Object.keys(base)) state.inventory[id] = 100;
    state.books = Object.fromEntries(Object.keys(Adventure.enemies).map(id => [id, true]));
    panel.close(); enterArea(0); fight.actors.length = 0;
    tell('Лаборатория: реагенты не расходуются. Вернуться можно у котла или в журнале.');
  }
  function resetLaboratory() {
    if (!sandboxBackup) return;
    physics = null; state.materials = {};
    for (const id of Object.keys(base)) state.inventory[id] = 100;
    panel.close(); enterArea(0); fight.actors.length = 0;
  }
  function propertiesCard(id) {
    const details = element('details', '', 'physical-card');
    details.append(element('summary', `${catalog[id].name} · свойства`));
    const grid = element('div', '', 'property-grid');
    for (const [key, value] of Object.entries(Alchemy.properties(catalog[id]))) {
      grid.append(element('span', `${Alchemy.propertyLabels[key]}: ${Number(value.toFixed(2))}`));
    }
    details.append(grid); return details;
  }


  const knownEffects = () => [...new Set(Object.keys(state.books).filter(id => state.books[id] && Adventure.enemies[id]).map(id => Adventure.enemies[id].book))];
  const wearing = effect => state.armor === effect || state.armorCoating?.remaining > 0 && (catalog[state.armorCoating.id]?.effects || [catalog[state.armorCoating.id]?.effect]).includes(effect);
  const blocked = () => area.intro && state.barrier;
  const depositKey = x => area.intro ? x : `${area.id}:${x}`;
  const progress = () => state.levels[area.index] ??= { marks: {}, kills: {}, guard: false, seal: false, quest: 'new' };
  const levelDone = () => state.completed[area.index] || Campaign.isComplete(area, progress(), state);

  function enterArea(index, spawn = 54) {
    trapClock = 0;
    syncUntil = 0;
    if (physics && area) state.materials[area.index] = physics.snapshot();
    physics = null;
    area = Campaign.prepare(index);
    state.level = index;
    state.area = area.id;
    for (const deposit of area.deposits) deposit.taken = state.gathered.includes(depositKey(deposit.x));
    fight = Adventure.create(area, { ...state.cleared, ...state.bosses }, { hurt, defeat, signal, surface: (x,from,to)=>physics?.surface(x,from,to) });
    draw = Scenery.create(canvas, { area, wall, switchplate, catalog });
    selectedBench = area.benches[0];
    physics = MaterialWorld.create(area, catalog, state.materials[area.index], observe);
    AlchemyFX.clear();
    field.length = 0;
    projectiles.length = 0;
    particles.length = 0;
    swordInFlight = false;
    music.select(area.chapter);
    Object.assign(player, { x: spawn, y: Adventure.groundAt(area, spawn), vx: 0, vy: 0, grounded: true, dash: 0, drop: 0 });
    camera = Math.max(0, Math.min(area.width - canvas.width, spawn - canvas.width * .36));
    save();
    updateHud();
  }

  function save() {
    if (physics && area) state.materials[area.index] = physics.snapshot();
    if (sandboxBackup) return;
    try { localStorage.setItem(saveKey, JSON.stringify(state)); } catch { /* Storage is optional. */ }
  }

  function give(id, delta) {
    state.inventory[id] = sandboxBackup ? 100 : (state.inventory[id] || 0) + delta;
    if (delta > 0 && catalog[id].effect && !state.inventory[state.active]) state.active = id;
    if (delta < 0 && state.active === id && !state.inventory[id]) {
      state.active = Object.keys(state.inventory).find(item => state.inventory[item] > 0 && catalog[item].effect) || '';
    }
  }

  function tell(message) {
    $('notice').textContent = message;
    $('notice').classList.add('visible');
    noticeUntil = elapsed + 3.4;
  }

  function objectiveText() {
    if (state.completed[area.index] && area.index === Campaign.size - 1) return 'Кампания пройдена. Возвращайся на открытые уровни за реагентами и заданиями.';
    if (levelDone()) return 'Цель выполнена. Дальний выход справа открыт.';
    if (!area.intro) return Campaign.describe(area, progress(), state);
    if (state.barrier) {
      const fireReady = Object.entries(state.inventory).some(([id, count]) => count > 0 && catalog[id]?.effect === 'fire');
      if (fireReady) {
        if (state.trip === 1) return 'Огненное зелье готово. Начни новую вылазку у котла.';
        if (catalog[state.active]?.effect !== 'fire' || state.mode !== 'Бросить') return 'Открой сумку · 1. Выбери огненное зелье и способ «Бросить».';
        return 'Повернись к корням и брось в них огненное зелье · Q.';
      }
      if (state.inventory.water && state.inventory.ember) return 'Вернись к котлу. Рецепт огненного зелья есть во вкладке «У котла».';
      return state.opened ? 'Зелье кончилось. Собери воду и мох или обнови запасы новой вылазкой у котла.' : 'Собери воду у лужи и огненный мох на первом уступе · E.';
    }
    if (!state.books.crawler && !state.sword) return 'Подойди к камнееду и удерживай X для удара. Первая победа даст книгу.';
    if (!state.sword) {
      if (state.inventory.alloy) return 'У любого котла выкуй меч из рикошетного сплава.';
      return 'Собери железо и фиолетовый кристалл. Рецепт сплава есть во вкладке «У котла».';
    }
    if (!state.switchOpen) return 'Испытай рикошет. Встань на золотую отметку и брось меч вправо · F.';
    return 'Первая книга и меч готовы. Найди дальний выход.';
  }

  function updateHud() {
    const books = Object.keys(state.books).length;
    $('expedition').textContent = `${area.name} · ${area.stage + 1}/${Campaign.perChapter} · ${area.title} · Книги ${books}`;
    $('music').setAttribute('aria-pressed', String(music.enabled));
    $('health').innerHTML = Array.from({ length: 5 }, (_, i) => `<span class="heart${i >= player.hp ? ' empty' : ''}" aria-hidden="true">♥</span>`).join('');
    $('health').setAttribute('aria-label', `Здоровье ${player.hp} из 5`);
    $('potion-name').textContent = state.inventory[state.active] ? `${catalog[state.active].name} ×${state.inventory[state.active]}` : 'Пусто';
    $('sword-name').textContent = state.sword ? (swordInFlight ? 'В полёте' : effects[state.blade].name) : 'Кулаки · X';
    $('objective').textContent = objectiveText();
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
    const sample = ReagentIcons.create(id, catalog[id]);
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
    const damp = Boolean(selectedBench.damp);
    if (!canMix(mixture)) return tell('Не хватает ингредиентов для этой формулы.');
    const outcome = react(mixture, catalog, options());
    if (!outcome) return;
    const ingredients = mixture.map(id => catalog[id].name).join(' + ');
    mixture.forEach(id => give(id, -1));
    catalog[outcome.id] = outcome.material;
    brewPreview=outcome.material;brewFlashUntil=elapsed+2.4;
    if (!base[outcome.id]) state.created[outcome.id] = outcome.material;
    give(outcome.id, outcome.yieldCount || 1);
    if (outcome.byproduct?.count) {
      const residue = outcome.byproduct;
      catalog[residue.id] = residue.material; state.created[residue.id] = residue.material; give(residue.id, residue.count);
    }
    if (outcome.id === 'fire') state.opened = true;
    if (outcome.danger) {
      player.hp = Math.max(1, player.hp - 1);
      burst(selectedBench.x, selectedBench.y - 22, '#ff7469', 32);
    } else {
      burst(selectedBench.x, selectedBench.y - 22, outcome.material.color, 21);
    }
    const entry = { id: outcome.id, ingredients, heat, time, damp, danger: outcome.danger, formula: outcome.formula };
    const previous = state.log.findIndex(item => item.id === outcome.id && JSON.stringify(item.formula) === JSON.stringify(entry.formula));
    if (previous >= 0) state.log.splice(previous, 1);
    state.log.unshift(entry);
    AlchemyFX.emit(selectedBench.x, selectedBench.y - 22, outcome.material.effect, outcome.material.color, 1.5);
    brewResult = `${outcome.danger ? 'Вспышка обожгла алхимика. ' : ''}Получено: ${outcome.material.name} ×${outcome.yieldCount || 1}. ${outcome.notes || ''}${outcome.byproduct ? ' Отделён осадок для следующих опытов.' : ''}`;
    mixture = [];
    save();
    updateHud();
    renderDialog();
    $('brew-tab-' + brewTab)?.focus({preventScroll:true});
  }

  function freshExpedition() {
    state.gathered = state.gathered.filter(key => area.intro ? typeof key !== 'number' : !String(key).startsWith(`${area.id}:`));
    for (const key of Object.keys(state.cleared)) if (key.startsWith(`${area.index}/`)) delete state.cleared[key];
    delete state.materials[area.index];
    physics = null;
    state.trip++;
    Object.assign(player, { hp: 5, hurt: 0, light: 0, guard: 0, slow: 0, haste: 0, leap: 0, fury: 0, dashRest: 0, strike: 0 });
    panel.close();
    enterArea(area.index);
    tell(`Вылазка ${state.trip}. Реагенты и обычные враги вернулись.`);
  }

  function renderHint(body) {
    if (!area.intro && state.sword) return;
    const fire = state.barrier;
    if (!fire && state.sword) return;
    const row = element('div', '', 'row');
    row.append(element('p', fire ? 'Вода удерживает искры мха при умеренном нагреве.' : 'Фиолетовый кристалл меняет свойства раскалённого железа.'));
    row.append(button(exactHint ? 'Скрыть рецепт' : 'Показать рецепт', () => {
      exactHint = !exactHint;
      renderDialog();
    }));
    body.append(row);
    if (exactHint) {
      body.append(element('p', fire ? 'Пещерная вода → огненный мох. Умеренный нагрев, короткая выдержка.' : 'Железо → фиолетовый кристалл. Сильный нагрев, короткая выдержка.', 'readout'));
      if (dialogMode === 'brew') body.append(button('Настроить варку по рецепту', () => loadRecipe(fire ? ['water', 'ember'] : ['iron', 'crystal'], fire ? 1 : 2, 0), '', !canMix(fire ? ['water', 'ember'] : ['iron', 'crystal'])));
    }
  }

  const canMix = pair => pair.every(id => (state.inventory[id] || 0) >= pair.filter(item => item === id).length);

  function loadRecipe(pair, recipeHeat, recipeTime) {
    mixture = [...pair];
    stir = process = trigger = 0;
    heat = recipeHeat;
    time = recipeTime;
    openDialog('brew');
  }

  function renderBrew(body) {
    body.className = 'brew-workbench';
    const tabs = element('nav', '', 'brew-tabs');
    tabs.setAttribute('aria-label', 'Управление котлом');
    for (const [id,label] of [['reagents','Реагенты'],['controls','Режим варки'],['station','У котла']]) {
      const control = button(label, () => {
        brewTab = id;
        renderDialog();
        $('brew-tab-' + id)?.focus();
      }, brewTab === id ? 'selected' : '');
      control.id = 'brew-tab-' + id;
      control.setAttribute('aria-pressed', String(brewTab === id));
      tabs.append(control);
    }
    const caption = element('p', '', 'brew-scene-note');
    caption.id = 'brew-scene-note';
    caption.setAttribute('role','status');

    const workspace = element('section', '', 'brew-workspace');
    workspace.setAttribute('aria-label','Параметры варки');
    if (brewTab === 'reagents') {
      const stash = element('div', '', 'brew-stock');
      const availableIds = Object.keys(state.inventory).filter(id => state.inventory[id] > 0);
      if (!availableIds.length) stash.append(element('p', 'Собери реагенты в пещере, затем вернись к котлу.'));
      for (const id of availableIds) {
        const material = catalog[id];
        const available = state.inventory[id] - mixture.filter(item => item === id).length;
        const card = button('', () => {
          const scrollLeft = stash.scrollLeft;
          mixture.push(id);
          kettlePour = { color: material.color, at: elapsed };
          renderDialog();
          const next = $(card.id);
          if (next) next.parentElement.scrollLeft = scrollLeft;
          if (next && !next.disabled) next.focus({preventScroll:true});
          else $('brew-tab-reagents')?.focus({preventScroll:true});
        }, 'brew-card', !available || mixture.length >= 6);
        card.id = 'brew-card-' + id;
        card.style.setProperty('--reagent', material.color);
        card.append(ReagentIcons.create(id, material), element('span',material.name,'brew-card-name'),
          element('small', '×' + available, 'brew-card-count'));
        stash.append(card);
      }
      workspace.append(stash);
    } else if (brewTab === 'controls') {
      const settings = element('div', '', 'brew-settings');
      for (const [label, labels, selected, change] of [
        ['Нагрев', heatLabels, heat, value => { heat = value; }],
        ['Выдержка', timeLabels, time, value => { time = value; }],
        ['Перемешивание', Alchemy.stirring, stir, value => { stir = value; }],
        ['Обработка', Alchemy.processing, process, value => { process = value; }],
        ['Активация', Alchemy.triggers, trigger, value => { trigger = value; }],
      ]) {
        const entry = element('fieldset', '', 'brew-setting');
        entry.append(element('legend',label));
        labels.forEach((value,i) => {
          const control = button(value, () => {
            change(i);
            [...entry.children].slice(1).forEach((item, index) => {
              item.classList.toggle('selected', index === i);
              item.setAttribute('aria-pressed', String(index === i));
            });
            updateBrewScene();
            const hud = $('brew-heat-value');
            if (hud) hud.textContent = heatLabels[heat];
          }, i === selected ? 'selected' : '');
          control.setAttribute('aria-pressed', String(i === selected));
          entry.append(control);
        });
        settings.append(entry);
      }
      workspace.append(settings);
    } else {
      const actions = element('div', '', 'brew-service');
      if (state.inventory.alloy && !state.sword) actions.append(button('Выковать меч', () => {
        give('alloy', -1);
        state.sword = true;
        brewResult = 'Рикошетный меч готов. Нажми F, чтобы бросить его.';
        save(); updateHud(); renderDialog();
      }));
      if (knownEffects().length) actions.append(button('Книги и зачарования', () => openDialog('charms')));
      actions.append(button('Карта глав', () => openDialog('levels')));
      actions.append(button(sandboxBackup ? 'Вернуться в кампанию' : 'Войти в лабораторию', laboratory));
      if (sandboxBackup) actions.append(button('Сбросить опыт', resetLaboratory));
      if (!sandboxBackup && selectedBench === area.benches[0]) actions.append(button('Начать новую вылазку', freshExpedition));
      workspace.append(actions);
      if (sandboxBackup) {
        const stand = element('div', '', 'brew-service');
        const types = [['Вода','water','water',20],['Лёд','ice','water',-20],['Пар','steam','water',130],
          ['Дерево','wood','resin',20],['Металл','metal','iron',20],['Песок','sand','quartz',20],['Растение','plant','fungus',20]];
        for (const [label,type,id,temp] of types) stand.append(sampleButton(id, label, () => {
          for (let x=0;x<6;x++) for (let y=0;y<3;y++) physics.put(type, player.x+40+x*6, player.y-6-y*6, id, temp);
          panel.close(); tell(label + ': образец появился справа.');
        }));
        workspace.append(element('h3','Испытательный стенд'),stand,
          labeledSelect('Среда главы',Campaign.chapters.map(c=>c.name),area.chapter,value=>{
            enterArea(value*Campaign.perChapter); fight.actors.length=0; openDialog('brew');
          }));
      }
      for (const id of new Set(mixture)) workspace.append(propertiesCard(id));
      renderHint(workspace);
    }

    const recipe = element('section', '', 'brew-recipe');
    const heatValue = element('span',heatLabels[heat],'brew-heat-value');
    heatValue.id = 'brew-heat-value';
    const heatControl = button('', () => {
      brewTab = 'controls'; renderDialog(); $('brew-tab-controls')?.focus();
    }, 'brew-heat-control');
    heatControl.append(element('small','НАГРЕВ'),heatValue);
    const slots = element('div', '', 'brew-slots');
    for (let i=0;i<6;i++) {
      const id = mixture[i];
      if (!id) {
        slots.append(element('span', String(i + 1), 'brew-slot empty-slot'));
        continue;
      }
      const material = catalog[id];
      const slot = button('', () => { mixture.splice(i,1); renderDialog(); $('brew-tab-'+brewTab)?.focus(); }, 'brew-slot');
      slot.title = material.name + ' · убрать';
      slot.setAttribute('aria-label', 'Убрать порцию ' + (i+1) + ': ' + material.name);
      slot.append(ReagentIcons.create(id,material),element('small',String(i+1)));
      slots.append(slot);
    }
    const brewButton = button('Сварить', brew, 'brew-confirm', mixture.length < 2);
    recipe.append(heatControl, slots, brewButton);
    body.append(tabs,caption,workspace,recipe);
    if (brewResult) {
      const result = element('p',brewResult,'brew-result');
      result.setAttribute('role','status');
      body.append(result);
    }
  }

  function renderJournal(body) {
    body.append(button('Карта глав', () => openDialog('levels')));
    body.append(button(sandboxBackup ? 'Вернуться в кампанию' : 'Лаборатория', laboratory));
    body.append(element('p', 'R — собрать образец из мира. У котла меняй пропорции, порядок, обработку и активацию. Наблюдения появляются только после опыта.', 'help'));
    const worldNotes = element('ul', '', 'log');
    for (const [id, notes] of Object.entries(state.observations)) for (const note of notes) worldNotes.append(element('li', `${catalog[id]?.name || id}: ${note}`));
    body.append(worldNotes);
    body.append(element('h3', 'Заметки алхимика'), element('p', 'Чем глубже спускаюсь, тем страннее ведут себя смеси. Если узнаешь что-то в бою, запиши это и возьми результат на следующую вылазку.', 'help'));
    renderHint(body);
    if (progress().quest === 'active') {
      body.append(element('h3', `Просьба · ${area.side.name}`), element('p', questTask().task));
    }
    body.append(element('p', 'E — собрать реагент, открыть котёл или перейти в другую локацию. 1 — выбрать зелье. Q — применить его. X — ближний удар. F — бросок меча. Shift — рывок. S — спуститься сквозь платформу.', 'help'));
    body.append(element('h3', 'Книги и наблюдения'));
    const records = Object.keys(state.books).filter(id => Adventure.enemies[id]);
    if (!records.length) body.append(element('p', 'Первая победа над новым видом даёт его книгу. Используй её у котла.'));
    const observations = element('ul', '', 'log');
    for (const id of new Set([...records, ...Object.keys(state.weaknesses)])) {
      const enemy = Adventure.enemies[id];
      if (!enemy) continue;
      const summary = element('li', `${enemy.name}${state.books[id] ? ` · книга «${effects[enemy.book].name}»` : ''}`);
      if (state.weaknesses[id]) summary.append(element('small', state.weaknesses[id]));
      observations.append(summary);
    }
    if (observations.children.length) body.append(observations);
    body.append(element('h3', 'Проведённые опыты'));
    if (!state.log.length) body.append(element('p', 'Записей пока нет.'));
    const entries = element('ul', '', 'log');
    const groups = new Map();
    for (const entry of state.log) { if (!groups.has(entry.id)) groups.set(entry.id, []); groups.get(entry.id).push(entry); }
    for (const [id, variants] of groups) {
      const line = element('li', `${catalog[id]?.name ?? id}${variants[0].danger ? ' · вспышка' : ''}${variants.length>1 ? ` · способов: ${variants.length}` : ''}`);
      for (const entry of variants) {
        const detail = variants.length>1 ? element('details') : element('div');
        if(variants.length>1)detail.append(element('summary',entry.ingredients));
        detail.append(element('small', `${entry.ingredients} · ${heatLabels[entry.heat]} · ${timeLabels[entry.time].toLowerCase()} выдержка · ${entry.damp ? 'влажно' : 'сухо'}`));
        if (entry.formula) {
          const f=entry.formula;
          detail.append(element('small', `${Alchemy.processing[f.process || 0]} · ${Alchemy.stirring[f.stir || 0]} · ${Alchemy.triggers[f.trigger || 0]} · среда ${f.ambient}°`));
          const near=area.benches.find(b=>Math.abs(b.x-player.x)<38 && Math.abs(b.y-player.y)<24);
          detail.append(button('Повторить у котла',()=>{
            selectedBench=near;mixture=[...f.sequence];heat=f.heat;time=f.time;stir=f.stir||0;process=f.process||0;trigger=f.trigger||0;
            brewResult=f.ambient!==ambient()||f.damp!==Boolean(near.damp)?'Условия этого котла отличаются от записанных: результат может измениться.':'';
            openDialog('brew');
          },'',!near||!canMix(f.sequence)));
        }
        line.append(detail);
      }
      if(catalog[id]) {line.append(element('small',Alchemy.describe(catalog[id])));line.append(propertiesCard(id));}
      entries.append(line);
    }
    if(state.log.length>1){
      const a=catalog[state.log[0].id],b=catalog[state.log[1].id];
      if(a&&b){
        const comparison=element('details','','physical-card');comparison.append(element('summary','Сравнить последние два опыта'));
        comparison.append(element('p',`${b.name} → ${a.name}`));
        const p=Alchemy.properties(a),q=Alchemy.properties(b);let changes=0;
        for(const key of Object.keys(p))if(Math.abs(p[key]-q[key])>.005){comparison.append(element('p',`${Alchemy.propertyLabels[key]}: ${q[key].toFixed(2)} → ${p[key].toFixed(2)}`));changes++;}
        if(!changes)comparison.append(element('p','Физические свойства совпадают. Сравни условия активации и эффекты.'));
        body.append(comparison);
      }
    }
    if (state.log.length) body.append(entries);
  }

  function renderLevels(body) {
    body.append(element('p', 'Выбрать открытый уровень можно у котла. Книги и снаряжение остаются с тобой.'));
    const nearKettle = area.benches.some(bench => Math.abs(bench.x - player.x) < 38 && Math.abs(bench.y - player.y) < 24);
    Campaign.chapters.forEach((chapter, number) => {
      const section = element('section', '', 'charm');
      const row = element('div', '', 'row level-list');
      chapter.levels.forEach((title, offset) => {
        const index = number * Campaign.perChapter + offset;
        const control = button(`${offset + 1}${state.completed[index] ? ' ✓' : ''}`, () => {
          panel.close();
          enterArea(index);
          tell(`${area.name} · ${area.title}`);
        }, index === area.index ? 'selected' : '', !nearKettle || index === area.index || index > state.unlocked);
        control.title = title;
        control.setAttribute('aria-label', `${offset + 1}. ${title}`);
        row.append(control);
      });
      section.append(element('h3', chapter.name), row);
      body.append(section);
    });
  }

  function questTask() {
    const track = progress();
    const quest = area.quest;
    if (quest.kind === 'deliver') {
      return { task: `Принеси реагент «${catalog[quest.request].name}» ×${quest.count}. Посмотри на уступах, там часто остаются реагенты.`,
        ready: (state.inventory[quest.request] || 0) >= quest.count };
    }
    if (quest.kind === 'hunt') return { task: `Одолей на этом уровне врага вида «${Adventure.enemies[quest.enemy].name}».`, ready: Object.values(track.kills).includes(quest.enemy) };
    return { task: 'Зажги дальний путевой маяк на высоком выступе. Хочу знать, что туда ещё можно забраться.', ready: Boolean(track.marks[quest.mark]) };
  }

  function renderQuest(body) {
    const track = progress();
    const quest = area.quest;
    const { task, ready } = questTask();
    if (track.quest === 'done') {
      body.append(element('p', 'Спасибо, что помог. Когда пойдёшь глубже, загляни ко мне снова.'));
      return;
    }
    const actions = element('div', '', 'row');
    body.append(element('p', task), element('p', `Награда · ${catalog[quest.reward].name} ×3 и вода ×2`));
    if (track.quest === 'new') actions.append(button('Принять просьбу', () => {
      track.quest = 'active';
      save();
      renderDialog();
    }, 'primary'));
    else actions.append(button('Получить награду', () => {
      if (quest.kind === 'deliver') give(quest.request, -quest.count);
      give(quest.reward, 3);
      give('water', 2);
      track.quest = 'done';
      save();
      updateHud();
      renderDialog();
    }, 'primary', !ready));
    body.append(actions);
  }

  function enchant(effect, slot) {
    give(`charm-${effect}`, -1);
    state[slot] = effect;
    player.armorRest = 0;
    brewResult = `${slot === 'blade' ? 'Клинок' : 'Броня'} · ${effects[effect].name}.`;
    save();
    updateHud();
    renderDialog();
  }

  function renderCharms(body) {
    const info = element('div', '', 'row');
    info.append(button('К котлу', () => openDialog('brew')));
    if (state.sword && state.blade !== 'ricochet') info.append(button('Вернуть рикошетный клинок', () => {
      state.blade = 'ricochet';
      save();
      updateHud();
      renderDialog();
    }));
    body.append(info, element('p', `Броня: ${effects[state.armor]?.name ?? 'без зачарования'}${state.sword ? ` · Клинок: ${effects[state.blade].name}` : ''}`));
    if (brewResult) body.append(element('p', brewResult, 'readout'));
    if (!knownEffects().length) body.append(element('p', 'У каждой книги свой рецепт. Книга остаётся у тебя после варки и зачарования.'));
    for (const effect of knownEffects()) {
      const recipe = effects[effect];
      const id = `charm-${effect}`;
      const count = state.inventory[id] || 0;
      const section = element('section', '', 'charm');
      const actions = element('div', '', 'row');
      actions.append(button('Настроить варку', () => loadRecipe(recipe.pair, recipe.heat, 1), '', !canMix(recipe.pair)));
      if (state.sword) actions.append(button('Зачаровать меч', () => enchant(effect, 'blade'), '', !count || state.blade === effect));
      actions.append(button('Зачаровать броню', () => enchant(effect, 'armor'), '', !count || state.armor === effect));
      section.append(element('h3', `${recipe.name} · ${recipe.potion} ×${count}`),
        element('p', `${recipe.pair.map(part => catalog[part].name).join(' → ')} · ${heatLabels[recipe.heat]} нагрев · долгая выдержка`),
        element('p', `Меч ${recipe.blade}. Броня ${recipe.armor}.`), actions);
      body.append(section);
    }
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
    for (const mode of ['Бросить', 'Выпить', 'Разлить', 'Распылить', 'Нанести на меч', 'Нанести на броню']) {
      modes.append(button(mode, () => {
        state.mode = mode;
        save();
        renderDialog();
      }, state.mode === mode ? 'selected' : '', mode === 'Нанести на меч' && !state.sword));
    }
    body.append(stash, element('h3', 'При нажатии Q'), modes);
    if(state.armorCoating?.remaining>0)body.append(element('p',`Покрытие брони: ${catalog[state.armorCoating.id].name}, ещё ${Math.ceil(state.armorCoating.remaining)} с. Книги дают постоянные зачарования.`));
    if (catalog[state.active]) {
      body.append(propertiesCard(state.active));
      const m=catalog[state.active];
      body.append(element('p', `Эффекты: ${(m.effects || [m.effect]).map(e=>effects[e]?.name || e).join(', ')}. ${Alchemy.triggers[m.trigger || 0]}. Распылитель делит одну порцию на три слабых облака.`));
    }
    body.append(button('Собрать образец · R', () => { panel.close(); collectSample(); }));
  }

  function renderDialog() {
    const descriptions = {
      brew: [`${area.name} · ${selectedBench.damp ? 'влажно' : 'сухо'}`, 'Алхимический котёл', renderBrew],
      charms: ['Рецепты из книг', 'Книги и зачарования', renderCharms],
      levels: ['Пройденные и открытые уровни', 'Карта глав', renderLevels],
      quest: ['Побочная просьба', area.side.name, renderQuest],
      journal: ['Рецепты и записи', 'Журнал алхимика', renderJournal],
      potions: ['Сумка алхимика', 'Зелья', renderPotions],
    };
    const [subtitle, title, render] = descriptions[dialogMode];
    $('panel-subtitle').textContent = subtitle;
    $('panel-title').textContent = title;
    const body = element('div', '', 'panel-body');
    render(body);
    $('panel-content').replaceChildren(body);
    panel.classList.toggle('brew-in-world', dialogMode === 'brew');
    panel.scrollTop = 0;
    if (dialogMode === 'brew') updateBrewScene();
  }

  function openDialog(mode) {
    if (mode === 'brew' && (!panel.open || dialogMode !== 'brew')) brewTab = 'reagents';
    keys.clear();
    dialogMode = mode;
    renderDialog();
    if (!panel.open) panel.showModal();
  }

  function interactable() {
    const near = (x, y, range) => Math.abs(player.x - x) < range && Math.abs(player.y - y) < 25;
    const deposit = area.deposits.find(item => !item.taken && near(item.x, item.y, 27));
    if (deposit) return { label: `Собрать · ${catalog[deposit.id].name}`, action: () => {
      deposit.taken = true;
      state.gathered.push(depositKey(deposit.x));
      give(deposit.id, deposit.id === 'water' ? 3 : 2);
      burst(deposit.x, deposit.y - 8, catalog[deposit.id].color, 11);
      tell(`В сумке: ${catalog[deposit.id].name} ×${state.inventory[deposit.id]}`);
      save();
      updateHud();
    } };
    const device = area.devices.find(item => !progress().devices?.[item.id] && near(item.x,item.y,25));
    if (device && !(device.effect && area.goal.kind === 'seal')) return {
      label: device.name, action: () => activateDevice(device),
    };
    const mark = area.marks.find(item => !progress().marks[item.id] && near(item.x, item.y, 22));
    if (mark) return { label: 'Зажечь путевой маяк', action: () => {
      progress().marks[mark.id] = true;
      burst(mark.x, mark.y - 12, '#ffd392', 17);
      tell('Путевой маяк зажжён.');
      save();
      updateHud();
    } };
    if (near(area.side.x, area.side.y, 21)) return { label: `Поговорить · ${area.side.name}`, action: () => openDialog('quest') };
    const bench = area.benches.find(item => near(item.x, item.y, 36));
    if (bench) return { label: 'Открыть котёл', action: () => {
      selectedBench = bench;
      mixture = [];
      heat = 1;
      time = 0;
      stir = process = trigger = 0;
      brewPreview=null;
      kettlePour=null;
      brewResult = '';
      exactHint = false;
      if (wearing('heal') && !player.armorRest) {
        player.hp = Math.min(5, player.hp + 1);
        player.armorRest = 20;
        updateHud();
      }
      openDialog('brew');
    } };
    if (near(area.exit, area.exitY, 41)) return {
      label: levelDone() ? (area.index + 1 < Campaign.size ? 'Перейти на следующий уровень' : 'Завершить кампанию') : 'Выход закрыт · выполни цель уровня',
      action: () => {
        if (!levelDone()) return tell('Дальний выход откроется после выполнения цели.');
        state.completed[area.index] = true;
        if (area.index + 1 === Campaign.size) {
          save();
          updateHud();
          return tell('Все семь глав пройдены.');
        }
        state.unlocked = Math.max(state.unlocked, area.index + 1);
        enterArea(area.index + 1);
        tell(`${area.name} · ${area.title}`);
      },
    };
    if (area.index && near(26, Adventure.groundAt(area,26), 23)) return {
      label: 'Вернуться на предыдущий уровень', action: () => { enterArea(area.index - 1); tell(`${area.name} · ${area.title}`); },
    };
    return null;
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) particles.push({ x, y, vx: (Math.random() - .5) * 120, vy: -20 - Math.random() * 100, life: .3 + Math.random() * .65, color });
  }

  function signal(actor, message) {
    state.weaknesses[actor.id] = message;
    save();
    tell(message);
  }

  function defeat(actor) {
    if (actor.boss) state.bosses[actor.id] = true;
    state.cleared[actor.key] = true;
    progress().kills[actor.key] = actor.id;
    if (actor.guard) progress().guard = true;
    const first = !state.books[actor.id];
    state.books[actor.id] = true;
    give(actor.drop, actor.boss ? 3 : 1);
    burst(actor.x, actor.y - actor.size, actor.color, actor.boss ? 45 : 17);
    if (actor.boss) player.hp = 5;
    tell(first ? `Книга · ${actor.name}. У котла открыты чары «${effects[actor.book].name}».` : `Получено: ${catalog[actor.drop].name}.`);
    save();
    updateHud();
  }

  function hurt(effect = 'impact') {
    if (!player.hp || player.hurt || player.guard || player.dash) return;
    if (wearing(effect) && ['fire', 'venom', 'acid', 'shock'].includes(effect)) return;
    if (wearing('beam') && ['frost', 'venom'].includes(effect) && !player.armorRest) {
      player.armorRest = 7;
      return;
    }
    if (wearing('guard') && !player.armorRest) {
      player.armorRest = 10;
      player.hurt = .55;
      tell('Каменная броня приняла удар.');
      return;
    }
    if (effect === 'frost' && !wearing('frost')) player.slow = 2.5;
    if (wearing('shock')) for (const actor of fight.closeTo(player.x, player.y - 12, 21)) actor.stun = 1;
    player.hurt = wearing('split') ? 1.5 : 1.05;
    player.hp--;
    updateHud();
  }

  function activateDevice(device) {
    const track = progress();
    const flags = track.devices ??= {};
    if (flags[device.id]) return;
    if (Campaign.ordered(area.goal.kind) && area.devices.slice(0,device.id).some(item=>!flags[item.id])) {
      return tell(`Сначала: ${area.devices.find(item=>!flags[item.id]).name}.`);
    }
    flags[device.id] = true;
    if (Campaign.timed(area.goal.kind) && !area.devices.every(item=>flags[item.id])) syncUntil=trapClock+16;
    burst(device.x,device.y-12,'#8ee2bb',18);
    if (area.goal.kind === 'relay' && device.id === 0) tell(`Взято: ${device.name}. Донеси до «${area.devices[1].name}».`);
    else tell(`${device.name} · готово.`);
    save(); updateHud();
  }

  function splash(x, y, effect, color, id = '', scale = 1) {
    const material = catalog[id];
    const mods = material?.effects || [effect];
    const radius = (material?.radius || 35) * Math.sqrt(scale);
    const potency = (material?.potency || 1) * scale;
    if (id) physics.apply(x, y, id, scale);
    AlchemyFX.emit(x, y, effect, color, Math.sqrt(scale));
    burst(x, y, color, 10);
    if (material?.trigger === 1 || material?.trigger === 2) return;
    const touched = new Set();
    for (const actor of fight.closeTo(x, y, radius)) {
      fight.hit(actor, mods.some(e=>!['water','heal'].includes(e)) ? 2 * potency : 0, mods, { from: x });
      if(id) observe(id, `${mods.map(e=>effects[e]?.name || e).join(' + ')}: испытано на противнике.`);
      touched.add(actor);
    }
    field.push({ x, y, effect, color, touched, mods, radius, potency, life: material?.duration || (effect === 'fire' ? 4.2 : 6) });
    for(const device of area.devices) {
      if (mods.includes(device.effect) && Math.hypot(x-device.x,y-device.y+12)<58) activateDevice(device);
    }
    if (mods.includes('fire') && blocked() && x >= wall.x - 55 && x <= wall.x + wall.w + 35 && y >= wall.y - 15) {
      state.barrier = false;
      tell('Корни прогорели. Дорога вглубь открыта.');
      burst(wall.x + 13, 224, '#ff9c62', 36);
      save();
      updateHud();
    }
  }

  function drink(effect) {
    switch (effect) {
      case 'water': player.slow = 0; return 'Вода смыла замедляющее покрытие.';
      case 'gravity': player.leap = 16; return 'Облегчение: прыжок выше на 16 секунд.';
      case 'acid': player.hp = Math.max(1, player.hp - 1); return 'Кислоту опасно пить: потеряно сердце.';
      case 'sticky': player.slow = 5; return 'Смола сковывает движения на 5 секунд.';
      case 'heal': player.hp = Math.min(5, player.hp + 2); return 'Восстановлено до двух сердец.';
      case 'fire': case 'guard': player.guard = 9; return 'Защита действует 9 секунд.';
      case 'frost': player.slow = 0; player.guard = 4; return 'Холод прошёл. Временная защита на 4 секунды.';
      case 'haste': player.haste = 23; return 'Бег быстрее на 23 секунды.';
      case 'leap': player.leap = 23; return 'Прыжок выше на 23 секунды.';
      case 'fury': case 'shock': player.fury = 23; return 'Удары быстрее на 23 секунды.';
      case 'venom': player.guard = 6; return 'Защита действует 6 секунд.';
      case 'split': case 'ricochet': player.dashRest = 0; player.haste = 12; return 'Рывок готов. Небольшое ускорение на 12 секунд.';
      default: player.light = 22; return 'Свечение на 22 секунды.';
    }
  }

  function usePotion() {
    const id = state.active;
    if (!state.inventory[id]) return tell('В ячейке нет зелья.');
    if (state.mode === 'Нанести на меч' && !state.sword) return tell('Сначала выкуй меч.');
    if ([1,2].includes(catalog[id].trigger) && ['Выпить','Нанести на меч','Нанести на броню'].includes(state.mode)) return tell('Отложенный состав применяется снаружи: брось, разлей или распыли, затем активируй теплом или водой.');
    const { effect, color, name } = catalog[id];
    const mods = catalog[id].effects || [effect];
    give(id, -1);
    if (state.mode === 'Бросить') {
      projectiles.push({ kind: 'potion', x: player.x + player.direction * 9, y: player.y - 19, vx: player.direction * 210, vy: -90, effect, color, id, life: 3 });
    } else if (state.mode === 'Разлить') {
      splash(player.x + player.direction * 19, player.y - 2, effect, color, id);
    } else if (state.mode === 'Распылить') {
      for (let i=0;i<3;i++) splash(player.x+player.direction*(24+i*18),player.y-8,effect,color,id,1/3);
    } else if (state.mode === 'Нанести на броню') {
      state.armorCoating = effect === 'water' ? null : {id, remaining:catalog[id].duration || 12}; tell(`Покрытие брони: ${name}. Зачарование сохранено.`);
    } else if (state.mode === 'Нанести на меч') {
      state.coating = id;
      tell(`На клинке: ${name}.`);
    } else {
      burst(player.x, player.y - 12, color, 19);
      tell(mods.map(drink).join(' '));
      const factor = Math.min(1.5, Math.max(.5, (catalog[id].duration || 9) / 9));
      const timers={fire:['guard'],guard:['guard'],frost:['guard'],haste:['haste'],leap:['leap'],gravity:['leap'],fury:['fury'],shock:['fury'],venom:['guard'],split:['haste'],ricochet:['haste'],light:['light'],beam:['light'],sticky:['slow']};
      for(const stat of new Set(mods.flatMap(e=>timers[e]||[])))player[stat]=Math.min(stat==='guard'?18:35,player[stat]*factor);
      observe(id, 'Проверено действие при употреблении.');
    }
    save();
    updateHud();
  }

  function bladeEffects() {
    const coating = catalog[state.coating];
    return [...new Set([state.blade, ...(coating?.effects || [coating?.effect])].filter(Boolean))];
  }

  function bladeHit(actor, amount, modifiers, from, bounced = false) {
    fight.hit(actor, amount + (modifiers.includes('fury') ? .6 : 0), modifiers, { from, bounced });
    if (modifiers.includes('leap') || modifiers.includes('guard')) {
      actor.x = Math.min(actor.max, Math.max(actor.min, actor.x + Math.sign(actor.x - from) * 13));
      actor.stun = Math.max(actor.stun, .2);
    }
    if (modifiers.includes('heal') && ++healingHits % 4 === 0) {
      player.hp = Math.min(5, player.hp + 1);
      updateHud();
    }
    AlchemyFX.emit(actor.x, actor.y-actor.size, modifiers.at(-1), effects[modifiers.at(-1)]?.color || '#e5c4a6', .4);
    physics.shatter(actor.x, actor.y, amount * .15);
    burst(actor.x, actor.y - actor.size, modifiers.length ? effects[modifiers.at(-1)].color : '#e5c4a6', 7);
  }

  function melee() {
    if (player.strike || !player.hp) return;
    const armed = state.sword && !swordInFlight;
    const boosted = player.fury || wearing('fury') || armed && state.blade === 'haste';
    player.strike = boosted ? .30 : .39;
    const reach = armed ? 15 : 10;
    const x = player.x + player.direction * (armed ? 20 : 13);
    const modifiers = armed ? bladeEffects() : [];
    burst(x, player.y - 12, armed ? effects[state.blade].color : '#e5c4a6', 5);
    const facing = fight.closeTo(x, player.y - 12, reach).filter(actor => (actor.x - player.x) * player.direction >= -actor.size * .5);
    const overlapping = fight.closeTo(player.x, player.y - 12, 8);
    const hits = new Set([...facing, ...overlapping]);
    for (const actor of hits) bladeHit(actor, armed ? 2.8 : 1, modifiers, player.x);
    if (armed && hits.size && state.coating) {
      state.coating = '';
      save();
    }
  }

  function throwSword() {
    if (!state.sword) return melee();
    if (swordInFlight || player.strike) return;
    const mods = bladeEffects();
    const color = effects[mods.at(-1)].color;
    player.strike = .45;
    if (mods.includes('beam')) {
      const end = Math.max(8, Math.min(blocked() && player.x < wall.x && player.direction > 0 ? wall.x : area.width - 8, player.x + player.direction * 204));
      const y = player.y - 17;
      for (const actor of fight.actors) {
        if (actor.hp && (actor.x - player.x) * player.direction > 0 && (end - actor.x) * player.direction >= 0 && Math.abs(actor.y - actor.size - y) < 10 + actor.size) {
          bladeHit(actor, 3.2, mods, player.x);
        }
      }
      projectiles.push({ kind: 'beam', x: player.x, y, end, life: .20, color });
    }
    if (!mods.includes('beam') || mods.includes('split')) {
      const split = mods.includes('split');
      for (const angle of split ? [-25, 30] : [0]) {
        projectiles.push({ kind: 'sword', x: player.x + player.direction * 9, y: player.y - 18, vx: 253 * player.direction,
          vy: (player.grounded ? -88 : -24) + angle - (mods.includes('leap') ? 45 : 0),
          life: mods.includes('ricochet') ? 4.1 : 1.45, color, mods, split, trail: [], touched: new Set(), bounces: 0 });
      }
      swordInFlight = true;
    }
    state.coating = '';
    save();
    updateHud();
  }

  function handle(key, repeated = false) {
    if (key !== 'KeyM') music.unlock();
    if (panel.open) return;
    keys.add(key);
    if (repeated) return;
    if (['Space', 'KeyW', 'ArrowUp'].includes(key) && player.grounded) {
      player.vy = -288 * (player.leap ? 1.17 : wearing('leap') ? 1.10 : 1);
      player.grounded = false;
    }
    if (['KeyS', 'ArrowDown'].includes(key) && player.grounded && player.y < Adventure.groundAt(area, player.x)) {
      player.drop = .27;
      player.vy = 34;
      player.grounded = false;
    }
    if (['ShiftLeft', 'ShiftRight'].includes(key) && !player.dashRest) {
      player.dash = wearing('ricochet') ? .22 : .16;
      player.dashRest = .95;
    }
    if (key === 'KeyX') melee();
    if (key === 'KeyE') interactable()?.action();
    if (key === 'KeyQ') usePotion();
    if (key === 'KeyR') collectSample();
    if (key === 'KeyF') throwSword();
    if (key === 'Digit1') openDialog('potions');
    if (key === 'KeyJ') openDialog('journal');
    if (key === 'KeyM') toggleMusic();
  }

  function toggleMusic() {
    state.music = music.toggle();
    updateHud();
    save();
  }

  window.addEventListener('keydown', event => {
    if (panel.open || event.target.closest?.('button') && event.code === 'Space') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    handle(event.code, event.repeat);
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());
  $('close').addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => canvas.focus({ preventScroll: true }));
  $('journal').addEventListener('click', () => openDialog('journal'));
  $('music').addEventListener('click', toggleMusic);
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
    if(state.armorCoating?.remaining>0){state.armorCoating.remaining=Math.max(0,state.armorCoating.remaining-dt);if(!state.armorCoating.remaining){state.armorCoating=null;save();}}
    const walking = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    if (walking && !player.dash) player.direction = walking;
    const dragging = area.chapter === 6 && area.pools.some(pool => player.x >= pool.x && player.x <= pool.x + pool.w && player.y >= pool.y - 14);
    const carrying = area.goal.kind === 'relay' && progress().devices?.[0] && !progress().devices?.[1];
    const speed = (carrying ? 136 : 147) * (player.haste ? 1.18 : wearing('haste') ? 1.10 : 1) * (player.slow ? .68 : 1) * (dragging ? .84 : 1);
    const priorSpeed = player.vx;
    player.vx = player.dash ? player.direction * 270 : walking * speed;
    if (area.chapter === 1 && player.grounded && !wearing('frost') && !player.dash && Math.abs(priorSpeed - player.vx) > 3) {
      player.vx = priorSpeed + (player.vx - priorSpeed) * Math.min(1, dt * 10);
    }
    const slippery=physics.contact(player.x,player.y).find(c=>c.type==='ice'||c.type==='liquid');
    if(slippery && player.grounded && state.armor!=='sticky' && !player.dash){
      const friction=slippery.type==='ice'?.1:Alchemy.properties(catalog[slippery.id]).friction;
      player.vx=priorSpeed*(1-friction)+player.vx*friction;
    }
    let nextX = Math.max(13, Math.min(area.width - 13, player.x + player.vx * dt));
    if(physics.wallAt(nextX+Math.sign(player.vx)*5,player.y) && !physics.wallAt(player.x+Math.sign(player.vx)*5,player.y))nextX=player.x;
    if (blocked() && player.y > wall.y) {
      if (player.x <= wall.x - 7) nextX = Math.min(nextX, wall.x - 7);
      if (player.x >= wall.x + wall.w + 7) nextX = Math.max(nextX, wall.x + wall.w + 7);
    }
    if (player.y <= Adventure.groundAt(area, nextX) + 28) player.x = nextX;
    player.vy += 530 * area.gravity * dt;
    const nextY = player.y + player.vy * dt;
    let floor = area.platforms.find(item => (!player.drop || item.h >= 65) && player.x >= item.x && player.x <= item.x + item.w && player.y <= item.y && nextY >= item.y);
    const raisedGround = Adventure.groundAt(area, player.x);
    if (!floor && player.y > raisedGround && player.y - raisedGround <= 28 && player.vy >= 0) floor = { y: raisedGround };
    const materialFloor = physics.surface(player.x, player.y, nextY);
    if (materialFloor !== null && (!floor || materialFloor < floor.y)) floor = { y: materialFloor };
    player.y = floor ? floor.y : nextY;
    player.grounded = Boolean(floor);
    const impact = player.vy;
    if (floor) player.vy = 0;
    const support = physics.contact(player.x,player.y).find(c=>['ice','metal','wood','plant'].includes(c.type));
    if (materialFloor !== null && support && impact>120) {
      const properties=Alchemy.properties(catalog[support.id]);
      if(properties.elasticity>.5) { player.vy=-Math.min(180,impact*properties.elasticity); player.grounded=false; }
    }
    for (const c of physics.contact(player.x, player.y - 5)) {
      const p=Alchemy.properties(catalog[c.id]);
      if (c.temperature>100) hurt('fire');
      if (c.charge>1) hurt('shock');
      if (c.activated && p.acidity>.5 && c.health>0) hurt('acid');
      if(c.type==='water' && player.vy>0)player.vy*=.94;
      if (p.adhesion>.5 && c.type==='liquid') player.slow = Math.max(player.slow,.2);
    }
    for (const key of ['hurt', 'light', 'guard', 'slow', 'haste', 'leap', 'fury', 'dash', 'dashRest', 'drop', 'strike', 'armorRest']) {
      player[key] = Math.max(0, player[key] - dt);
    }
    if (keys.has('KeyX')) melee();
    if (wearing('light') || player.light) for (const actor of fight.closeTo(player.x, player.y - 12, 46)) {
      if (actor.veil) actor.reveal = Math.max(actor.reveal, .35);
    }
    if (player.y >= raisedGround - 10 && area.hazard.some(x => Math.abs(player.x - x) < 13)) hurt(area.chapter === 5 ? 'fire' : area.chapter === 2 ? 'venom' : 'impact');
    for (const zone of field) {
      if (Math.abs(player.x - zone.x) >= 15 || Math.abs(player.y - zone.y) >= 16) continue;
      if (zone.effect === 'fire' || zone.effect === 'venom') hurt(zone.effect);
      if (zone.effect === 'heal' && player.hp < 5 && !zone.entered) {
        zone.entered = true;
        player.hp++;
        updateHud();
      }
      if (zone.effect === 'light') player.light = Math.max(player.light, 5);
      if (zone.effect === 'guard') player.guard = Math.max(player.guard, 3);
    }
    const target = Math.max(0, Math.min(area.width - canvas.width, player.x - canvas.width * .36));
    camera += (target - camera) * Math.min(1, dt * 6);
  }

  function updateEffects(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const shot = projectiles[i];
      shot.life -= dt;
      if (shot.kind === 'beam') {
        if (shot.life <= 0) projectiles.splice(i, 1);
        continue;
      }
      const before = shot.y;
      const previousX = shot.x;
      shot.vy += (shot.kind === 'sword' ? 245 : 470) * area.gravity * dt;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      const floor = area.platforms.filter(item => shot.x >= item.x && shot.x <= item.x + item.w && before <= item.y && shot.y >= item.y).sort((a, b) => a.y - b.y)[0];
      const rootHit = blocked() && shot.x > wall.x && shot.x < wall.x + wall.w && shot.y > wall.y;
      const side = shot.x < 8 || shot.x > area.width - 8 || rootHit;
      const target = area.devices.find(device=>device.effect && !progress().devices?.[device.id] && Math.hypot(shot.x-device.x,shot.y-device.y+12)<18);
      const meetsSeal = Boolean(target);
      if (shot.kind === 'potion' && (floor || side || shot.life <= 0 || meetsSeal || fight.closeTo(shot.x, shot.y, 7).length)) {
        splash(shot.x, floor ? floor.y - 2 : shot.y, shot.effect, shot.color, shot.id);
        projectiles.splice(i, 1);
      } else if (shot.kind === 'sword') {
        if (target && shot.mods.includes(target.effect)) activateDevice(target);
        for (const actor of fight.closeTo(shot.x, shot.y, 8)) {
          if (shot.touched.has(actor)) continue;
          shot.touched.add(actor);
          bladeHit(actor, shot.split ? 2 : 3.5, shot.mods, previousX, shot.bounces > 0);
        }
        if (floor || side) {
          if (shot.mods.includes('ricochet')) {
            if (floor) { shot.y = floor.y - 1; shot.vy = -Math.max(76, Math.abs(shot.vy) * .83); }
            if (side) { shot.x = previousX; shot.vx *= -1; }
            shot.bounces++;
            shot.touched.clear();
          } else shot.life = 0;
          if (shot.mods.includes('fire')) splash(shot.x, shot.y, 'fire', effects.fire.color);
          else burst(shot.x, shot.y, shot.color, 9);
        }
        if (area.intro && !state.switchOpen && shot.bounces && Math.hypot(shot.x - switchplate.target, shot.y - switchplate.height) < 22) {
          state.switchOpen = true;
          give('water', 2);
          give('quartz', 2);
          burst(switchplate.target, switchplate.height, '#f8cc8a', 26);
          tell('Механизм открыт. Награда: вода и ледяной кварц для следующей варки.');
          save();
          updateHud();
        }
        shot.trail.push({ x: shot.x, y: shot.y });
        if (shot.trail.length > 13) shot.trail.shift();
        if (shot.life <= 0) projectiles.splice(i, 1);
      }
    }
    if (swordInFlight && !projectiles.some(item => item.kind === 'sword')) {
      swordInFlight = false;
      updateHud();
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
      const zone = field[i];
      zone.life -= dt;
      if (zone.life < 0) { field.splice(i, 1); continue; }
      for (const actor of fight.closeTo(zone.x, zone.y, zone.radius || 21)) {
        if (zone.touched.has(actor)) continue;
        zone.touched.add(actor);
        fight.hit(actor, ['water','heal'].includes(zone.effect) ? 0 : 1.25 * (zone.potency || 1), zone.mods || [zone.effect], { from: zone.x });
      }
    }
  }

  let last = performance.now();
  let lastArea = '';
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
      trapClock += dt;
      const track=progress();
      if (Campaign.timed(area.goal.kind) && track.devices && !area.devices.every(item=>track.devices[item.id])) {
        if (!syncUntil || syncUntil<=trapClock) {
          if(Object.keys(track.devices).length) { track.devices={}; save(); updateHud(); tell('Антенна погасла. Попробуй снова.'); }
        } else $('objective').textContent=objectiveText()+` · ${Math.ceil(syncUntil-trapClock)} с`;
      }
      physics.update(dt);
      AlchemyFX.update(dt);
      updatePlayer(dt);
      const shutoff = ['heart','chimney','foundry','brakes'].includes(area.goal.kind) && area.devices.every(d=>track.devices?.[d.id]);
      if (!shutoff) for(const trap of area.traps) {
        const pose=Campaign.trapPose(trap,trapClock);
        if(pose.active && Math.abs(player.x-pose.x)<pose.w && player.y>pose.y-pose.h && player.y-19<pose.y) {
          hurt(trap.type==='jet'?'fire':trap.type==='spore'?'venom':trap.type==='beam'?'shock':trap.type==='icicle'?'frost':'impact');
        }
      }
      updateEffects(dt);
      fight.tick(player, dt, elapsed);
      for (const actor of fight.actors) if (actor.hp) {
        actor.materialRest = Math.max(0, (actor.materialRest || 0)-dt);
        if (!actor.materialRest) {
          const contacts=physics.contact(actor.x,actor.y-5);
          const hot=contacts.find(c=>c.temperature>100), cold=contacts.find(c=>c.type==='ice'), charged=contacts.find(c=>c.charge>1);
          const active=contacts.find(c=>c.activated && c.type==='liquid' && catalog[c.id]?.effect && catalog[c.id].effect!=='water');
          const mods = [...new Set([...(hot?['fire']:[]),...(cold?['frost']:[]),...(charged?['shock']:[]),...(active?(catalog[active.id].effects||[catalog[active.id].effect]):[])])];
          if(mods.length) { fight.hit(actor,.25,mods,{from:actor.x}); actor.materialRest=.7; }
          if(actor.boss && actor.rushing) physics.shatter(actor.x,actor.y,1);
        }
      }
      if (!player.hp || player.y > 365) {
        Object.assign(player, { hp: 5, hurt: 1.2, guard: 0, slow: 0, light: 0, haste: 0, leap: 0, fury: 0 });
        enterArea(area.index);
        tell('Алхимик очнулся у входа. Книги и сумка при нём.');
      }
      const context = interactable();
      $('context').hidden = !context;
      if (context) $('context').textContent = `E · ${context.label}`;
    }
    if (elapsed >= noticeUntil) $('notice').classList.remove('visible');
    const region = area.id;
    if (lastArea !== region) {
      lastArea = region;
      updateHud();
    }
    const boss = fight.actors.find(actor => actor.boss && actor.hp > 0 && Math.abs(actor.x - player.x) < 168);
    $('boss').hidden = !boss;
    if (boss) {
      $('boss-name').textContent = boss.name;
      $('boss-hp').max = boss.maxHp;
      $('boss-hp').value = boss.hp;
    }
    const brewing = panel.open && dialogMode === 'brew' && liveBrew;
    const compact = canvas.getBoundingClientRect().width <= 760;
    const sceneCamera = brewing ? selectedBench.x - canvas.width * (compact ? .44 : .42) : camera;
    const rise = brewing ? (compact ? 94 : 70) : 0;
    const ctx = canvas.getContext('2d');
    ctx.save();
    if (rise) ctx.translate(0,-rise);
    draw({ player, camera: sceneCamera, elapsed, brewing: brewing ? { ...liveBrew, pour: kettlePour, reaction: Math.max(0, brewFlashUntil - elapsed) } : null, particles, field, projectiles, barrier: blocked(), actors: fight.actors, missiles: fight.missiles,
      exitOpen: levelDone(), switchOpen: state.switchOpen, progress: progress(), trapClock, trapsOff: ['heart','chimney','foundry','brakes'].includes(area.goal.kind) && area.devices.every(d=>progress().devices?.[d.id]) });
    physics.render(ctx,sceneCamera,canvas.width,elapsed);
    AlchemyFX.render(ctx,sceneCamera,canvas.width,elapsed,player,field,catalog[state.coating] || base[`charm-${state.blade}`]);
    if (brewing && liveBrew.sample?.changed.length) AlchemyFX.worldPreview(ctx, sceneCamera, elapsed, selectedBench, liveBrew.sample);
    ctx.restore();
    requestAnimationFrame(tick);
  }
  window.addEventListener('pagehide', save);
  enterArea(Number.isInteger(state.level) && state.level >= 0 && state.level < Campaign.size ? state.level : 0);
  requestAnimationFrame(tick);
})();
