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
  if (state.level === null) {
    state.level = state.area === 'jungle' ? 20 : state.area === 'ice' ? 10 : 0;
    state.unlocked = Math.max(state.level, state.bosses.guardian ? 20 : state.bosses.smith ? 10 : 0);
    for (const [slot, id] of ['crawler', 'moth', 'beetle', 'shade'].entries()) {
      if (state.cleared[id]) state.cleared[`0/${slot}`] = true;
    }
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
  let noticeUntil = 0;
  let elapsed = 0;
  let swordInFlight = false;
  let dialogMode = '';
  let exactHint = false;
  let healingHits = 0;

  const knownEffects = () => [...new Set(Object.keys(state.books).filter(id => state.books[id] && Adventure.enemies[id]).map(id => Adventure.enemies[id].book))];
  const blocked = () => area.intro && state.barrier;
  const depositKey = x => area.intro ? x : `${area.id}:${x}`;
  const progress = () => state.levels[area.index] ??= { marks: {}, kills: {}, guard: false, seal: false, quest: 'new' };
  const levelDone = () => state.completed[area.index] || Campaign.isComplete(area, progress(), state);

  function enterArea(index, spawn = 54) {
    area = Campaign.prepare(index);
    state.level = index;
    state.area = area.id;
    for (const deposit of area.deposits) deposit.taken = state.gathered.includes(depositKey(deposit.x));
    fight = Adventure.create(area, { ...state.cleared, ...state.bosses }, { hurt, defeat, signal });
    draw = Scenery.create(canvas, { area, wall, switchplate, catalog });
    selectedBench = area.benches[0];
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
    try { localStorage.setItem(saveKey, JSON.stringify(state)); } catch { /* Storage is optional. */ }
  }

  function give(id, delta) {
    state.inventory[id] = (state.inventory[id] || 0) + delta;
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
    if (!area.intro) return Campaign.describe(area, progress());
    if (state.barrier) {
      const fireReady = Object.entries(state.inventory).some(([id, count]) => count > 0 && catalog[id]?.effect === 'fire');
      if (fireReady) {
        if (state.trip === 1) return 'Огненное зелье готово. Начни новую вылазку у котла.';
        if (catalog[state.active]?.effect !== 'fire' || state.mode !== 'Бросить') return 'Открой сумку · 1. Выбери огненное зелье и способ «Бросить».';
        return 'Повернись к корням и брось в них огненное зелье · Q.';
      }
      if (state.inventory.water && state.inventory.ember) return 'Вернись к котлу. Подсказка к огненному зелью появится при варке.';
      return state.opened ? 'Зелье кончилось. Собери воду и мох или обнови запасы новой вылазкой у котла.' : 'Собери воду у лужи и огненный мох на первом уступе · E.';
    }
    if (!state.books.crawler && !state.sword) return 'Подойди к камнееду и удерживай X для удара. Первая победа даст книгу.';
    if (!state.sword) {
      if (state.inventory.alloy) return 'У любого котла выкуй меч из рикошетного сплава.';
      return 'Собери железо и фиолетовый кристалл. Подсказка к сплаву есть у котла.';
    }
    if (!state.switchOpen) return 'Испытай рикошет. Встань на золотую отметку и брось меч вправо · F.';
    return 'Первая книга и меч готовы. Найди дальний выход.';
  }

  function updateHud() {
    const books = Object.keys(state.books).length;
    $('expedition').textContent = `${area.name} · ${area.stage + 1}/10 · ${area.title} · Книги ${books}`;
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
    const damp = Boolean(selectedBench.damp);
    const outcome = react(mixture, catalog, { heat, time, damp, known: knownEffects() });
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
    state.log.unshift({ id: outcome.id, ingredients, heat, time, damp, danger: outcome.danger });
    state.log = state.log.slice(0, 60);
    brewResult = `${outcome.danger ? 'Вспышка обожгла алхимика. ' : ''}Получено: ${outcome.material.name}.`;
    mixture = [];
    save();
    updateHud();
    renderDialog();
  }

  function freshExpedition() {
    state.gathered = state.gathered.filter(key => area.intro ? typeof key !== 'number' : !String(key).startsWith(`${area.id}:`));
    for (const key of Object.keys(state.cleared)) if (key.startsWith(`${area.index}/`)) delete state.cleared[key];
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

  const canMix = pair => pair.every(id => state.inventory[id] > 0);

  function loadRecipe(pair, recipeHeat, recipeTime) {
    mixture = [...pair];
    heat = recipeHeat;
    time = recipeTime;
    openDialog('brew');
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
    if (knownEffects().length) actions.append(button('Книги и зачарования', () => openDialog('charms')));
    actions.append(button('Карта глав', () => openDialog('levels')));
    if (selectedBench === area.benches[0]) actions.append(button('Начать новую вылазку', freshExpedition));
    body.append(element('h3', 'Сумка'), stash, element('h3', 'Порядок в котле'), slots, settings, actions);
    if (brewResult) body.append(element('p', brewResult, 'readout'));
    renderHint(body);
  }

  function renderJournal(body) {
    body.append(button('Карта глав', () => openDialog('levels')));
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
    state.log.forEach(entry => {
      const line = element('li', `${catalog[entry.id]?.name ?? entry.id}${entry.danger ? ' · вспышка' : ''}`);
      line.append(element('small', `${entry.ingredients} · ${heatLabels[entry.heat]} · ${timeLabels[entry.time].toLowerCase()} выдержка · ${entry.damp ? 'влажно' : 'сухо'}`));
      entries.append(line);
    });
    if (state.log.length) body.append(entries);
  }

  function renderLevels(body) {
    body.append(element('p', 'Выбрать открытый уровень можно у котла. Книги и снаряжение остаются с тобой.'));
    const nearKettle = area.benches.some(bench => Math.abs(bench.x - player.x) < 38 && Math.abs(bench.y - player.y) < 24);
    Campaign.chapters.forEach((chapter, number) => {
      const section = element('section', '', 'charm');
      const row = element('div', '', 'row level-list');
      chapter.levels.forEach((title, offset) => {
        const index = number * 10 + offset;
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
  }

  function openDialog(mode) {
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
      brewResult = '';
      exactHint = false;
      if (state.armor === 'heal' && !player.armorRest) {
        player.hp = Math.min(5, player.hp + 1);
        player.armorRest = 20;
        updateHud();
      }
      openDialog('brew');
    } };
    if (near(area.exit, 272, 41)) return {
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
    if (area.index && near(26, 272, 23)) return {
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
    if (state.armor === effect && ['fire', 'venom'].includes(effect)) return;
    if (state.armor === 'beam' && ['frost', 'venom'].includes(effect) && !player.armorRest) {
      player.armorRest = 7;
      return;
    }
    if (state.armor === 'guard' && !player.armorRest) {
      player.armorRest = 10;
      player.hurt = .55;
      tell('Каменная броня приняла удар.');
      return;
    }
    if (effect === 'frost' && state.armor !== 'frost') player.slow = 2.5;
    if (state.armor === 'shock') for (const actor of fight.closeTo(player.x, player.y - 12, 21)) actor.stun = 1;
    player.hurt = state.armor === 'split' ? 1.5 : 1.05;
    player.hp--;
    updateHud();
  }

  function splash(x, y, effect, color) {
    burst(x, y, color, 24);
    const touched = new Set();
    for (const actor of fight.closeTo(x, y, 35)) {
      fight.hit(actor, 2, [effect], { from: x });
      touched.add(actor);
    }
    field.push({ x, y, effect, color, touched, life: effect === 'fire' ? 4.2 : 6 });
    if (area.goal.kind === 'seal' && effect === area.seal.effect && !progress().seal && Math.hypot(x - area.seal.x, y - area.seal.y) < 58) {
      progress().seal = true;
      tell('Затвор сработал. Выход открыт.');
      save();
      updateHud();
    }
    if (effect === 'fire' && blocked() && x >= wall.x - 55 && x <= wall.x + wall.w + 35 && y >= wall.y - 15) {
      state.barrier = false;
      tell('Корни прогорели. Дорога вглубь открыта.');
      burst(wall.x + 13, 224, '#ff9c62', 36);
      save();
      updateHud();
    }
  }

  function drink(effect) {
    switch (effect) {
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
      burst(player.x, player.y - 12, color, 19);
      tell(drink(effect));
    }
    save();
    updateHud();
  }

  function bladeEffects() {
    const coating = catalog[state.coating];
    return [...new Set([state.blade, coating?.effect].filter(Boolean))];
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
    burst(actor.x, actor.y - actor.size, modifiers.length ? effects[modifiers.at(-1)].color : '#e5c4a6', 7);
  }

  function melee() {
    if (player.strike || !player.hp) return;
    const armed = state.sword && !swordInFlight;
    const boosted = player.fury || state.armor === 'fury' || armed && state.blade === 'haste';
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
      player.vy = -288 * (player.leap ? 1.17 : state.armor === 'leap' ? 1.10 : 1);
      player.grounded = false;
    }
    if (['KeyS', 'ArrowDown'].includes(key) && player.grounded && player.y < Adventure.groundAt(area, player.x)) {
      player.drop = .27;
      player.vy = 34;
      player.grounded = false;
    }
    if (['ShiftLeft', 'ShiftRight'].includes(key) && !player.dashRest) {
      player.dash = state.armor === 'ricochet' ? .22 : .16;
      player.dashRest = .95;
    }
    if (key === 'KeyX') melee();
    if (key === 'KeyE') interactable()?.action();
    if (key === 'KeyQ') usePotion();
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
    const walking = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    if (walking && !player.dash) player.direction = walking;
    const dragging = area.chapter === 6 && area.pools.some(pool => player.x >= pool.x && player.x <= pool.x + pool.w && player.y >= pool.y - 14);
    const speed = 147 * (player.haste ? 1.18 : state.armor === 'haste' ? 1.10 : 1) * (player.slow ? .68 : 1) * (dragging ? .84 : 1);
    const priorSpeed = player.vx;
    player.vx = player.dash ? player.direction * 270 : walking * speed;
    if (area.chapter === 1 && player.grounded && state.armor !== 'frost' && !player.dash && Math.abs(priorSpeed - player.vx) > 3) {
      player.vx = priorSpeed + (player.vx - priorSpeed) * Math.min(1, dt * 10);
    }
    let nextX = Math.max(13, Math.min(area.width - 13, player.x + player.vx * dt));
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
    player.y = floor ? floor.y : nextY;
    player.grounded = Boolean(floor);
    if (floor) player.vy = 0;
    for (const key of ['hurt', 'light', 'guard', 'slow', 'haste', 'leap', 'fury', 'dash', 'dashRest', 'drop', 'strike', 'armorRest']) {
      player[key] = Math.max(0, player[key] - dt);
    }
    if (keys.has('KeyX')) melee();
    if (state.armor === 'light' || player.light) for (const actor of fight.closeTo(player.x, player.y - 12, 46)) {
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
      const meetsSeal = area.goal.kind === 'seal' && !progress().seal && Math.hypot(shot.x - area.seal.x, shot.y - area.seal.y) < 17;
      if (shot.kind === 'potion' && (floor || side || shot.life <= 0 || meetsSeal || fight.closeTo(shot.x, shot.y, 7).length)) {
        splash(shot.x, floor ? floor.y - 2 : shot.y, shot.effect, shot.color);
        projectiles.splice(i, 1);
      } else if (shot.kind === 'sword') {
        if (meetsSeal && shot.mods.includes(area.seal.effect)) splash(shot.x, shot.y, area.seal.effect, effects[area.seal.effect].color);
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
      for (const actor of fight.closeTo(zone.x, zone.y, 21)) {
        if (zone.touched.has(actor)) continue;
        zone.touched.add(actor);
        fight.hit(actor, 1.25, [zone.effect], { from: zone.x });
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
      updatePlayer(dt);
      updateEffects(dt);
      fight.tick(player, dt, elapsed);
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
    draw({ player, camera, elapsed, particles, field, projectiles, barrier: blocked(), actors: fight.actors, missiles: fight.missiles,
      exitOpen: levelDone(), switchOpen: state.switchOpen, progress: progress() });
    requestAnimationFrame(tick);
  }
  enterArea(Number.isInteger(state.level) && state.level >= 0 && state.level < Campaign.size ? state.level : 0);
  requestAnimationFrame(tick);
})();
