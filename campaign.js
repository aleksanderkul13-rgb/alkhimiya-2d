(() => {
  'use strict';

  const { cave, ice, jungle } = Adventure.areas;
  const chapters = [
    { ...cave, name: 'Каменная пещера', npc: 'Геолог Тихон', boss: 'smith', fauna: ['crawler', 'moth', 'beetle', 'shade'], reagents: ['iron', 'ember', 'crystal', 'coal', 'salt'],
      levels: ['Первый спуск', 'Галерея осыпей', 'Каменные карманы', 'Ворота жилы', 'Звонкое ущелье', 'Соляной провал', 'Дымная штольня', 'Каменный колодец', 'Подступы к плавильне', 'Кузница под скалой'] },
    { ...ice, name: 'Ледяная пещера', npc: 'Следопыт Иней', boss: 'guardian', fauna: ['frostling', 'skater', 'wisp', 'beetle'], reagents: ['quartz', 'salt', 'crystal', 'ember', 'water'],
      levels: ['Порог инея', 'Синяя трещина', 'Замёрзшие карнизы', 'Лёд под ногами', 'Зал сосулек', 'Гул озера', 'Хрустальный подъём', 'Промёрзший мост', 'Следы стража', 'Святилище льда'] },
    { ...jungle, name: 'Джунгли', npc: 'Травница Мята', boss: 'warden', fauna: ['spitter', 'raptor', 'bloom', 'moth'], reagents: ['fungus', 'resin', 'spores', 'ember', 'water'],
      levels: ['Заросший вход', 'Мшистый каскад', 'Цветущая арка', 'Корневая цепь', 'Большая крона', 'Споровая ложбина', 'Мокрые руины', 'Гнездовье', 'К алтарю корней', 'Сердце джунглей'] },
    { id: 'space', name: 'Космическая пещера', npc: 'Звездочёт Небо', boss: 'nova', fauna: ['comet', 'arachnid', 'wisp', 'shade'], reagents: ['crystal', 'salt', 'quartz', 'spores', 'iron'], background: 'chapters-atlas.png', panel: 0,
      tint: ['#303752', '#493564', '#5b4788', '#22213f', '#68589c', '#392957', '#7669a8'], highlight: '#dabdff', glow: '#c4a4ff', water: '#3d3973',
      levels: ['Тихий кратер', 'Сломанная орбита', 'Звёздные уступы', 'Нулевая шахта', 'Нити кометы', 'Хвост метеора', 'Пыль созвездий', 'Обломки обсерватории', 'Край пустоты', 'Око туманности'] },
    { id: 'coal', name: 'Угольные шахты', npc: 'Шахтёр Грач', boss: 'overseer', fauna: ['burrow', 'minercrab', 'crawler', 'beetle'], reagents: ['coal', 'iron', 'resin', 'salt', 'fungus'], background: 'chapters-atlas.png', panel: 1,
      tint: ['#423028', '#4f3729', '#634a35', '#302522', '#77523a', '#49352d', '#876747'], highlight: '#e5b573', glow: '#f5bc70', water: '#554934',
      levels: ['Старая проходная', 'Брошенные вагонетки', 'Ламповая ниша', 'Обвал крепи', 'Глубокая жила', 'Угольный откос', 'Подъёмный штрек', 'Забитый ствол', 'Последний забой', 'Цепи смотрителя'] },
    { id: 'volcano', name: 'Вулканическая пещера', npc: 'Кузнец Искор', boss: 'inferno', fauna: ['salamander', 'ram', 'minercrab', 'bloom'], reagents: ['ember', 'coal', 'iron', 'salt', 'resin'], background: 'chapters-atlas.png', panel: 2,
      tint: ['#4f2c2d', '#603537', '#794440', '#311e27', '#915141', '#4c2b31', '#996951'], highlight: '#ffac78', glow: '#ff9868', water: '#a43832',
      levels: ['Дыхание вулкана', 'Чёрный базальт', 'Пепельные трещины', 'Тёплый обрыв', 'Лавовые террасы', 'Каменный дымоход', 'Серный уступ', 'Застывшая река', 'Раскалённый хребет', 'Логово огнеглота'] },
    { id: 'ocean', name: 'Подводный мир', npc: 'Водолаз Ракушка', boss: 'leviathan', fauna: ['angler', 'tidecrab', 'comet', 'spitter'], reagents: ['water', 'quartz', 'spores', 'salt', 'crystal'], background: 'chapters-atlas.png', panel: 3,
      tint: ['#1e4046', '#28545c', '#326773', '#17343c', '#40877e', '#214751', '#5a918a'], highlight: '#a4f3df', glow: '#78f0cb', water: '#1e6272',
      levels: ['Затонувший порог', 'Коралловый гребень', 'Сад трубочников', 'Стеклянный буй', 'Холодное течение', 'Затонувшая шахта', 'Тропа медуз', 'Провал прилива', 'Темень под рифом', 'Песнь левиафана'] },
  ];

  const relief = [
    { terrain: [272, 298, 271, 250, 272], ledges: [[75, 43, 99], [195, 70, 96], [329, 112, 121], [476, 63, 117]] },
    { terrain: [264, 243, 264, 291, 272], ledges: [[109, 52, 140], [268, 91, 96], [396, 51, 135], [519, 115, 82]] },
    { terrain: [272, 294, 305, 276, 251], ledges: [[70, 48, 96], [198, 104, 96], [325, 142, 116], [489, 106, 96]] },
    { terrain: [250, 275, 253, 229, 254], ledges: [[91, 35, 91], [212, 81, 119], [357, 127, 105], [489, 72, 108]] },
    { terrain: [272, 249, 272, 252, 275], ledges: [[61, 43, 83], [188, 88, 125], [348, 127, 93], [460, 45, 122]] },
    { terrain: [274, 302, 281, 257, 272], ledges: [[83, 60, 104], [201, 111, 95], [338, 106, 115], [479, 82, 103]] },
  ];
  const block = (x, y, w, h = 14) => ({ x, y, w, h });
  const chapterOf = index => Math.floor(index / 10);
  const idOf = index => index === 0 ? 'cave' : `${chapters[chapterOf(index)].id}-${index % 10 + 1}`;
  const seals = [
    { effect: 'fire', name: 'восковую печать', instruction: 'Плесни огненным зельем. Вода → мох, умеренный нагрев, короткая выдержка.', material: 'ember', color: '#fa8460' },
    { effect: 'frost', name: 'кипящий затвор', instruction: 'Охлади морозным настоем. Вода → кварц, без огня, короткая выдержка.', material: 'quartz', color: '#91e5ff' },
    { effect: 'light', name: 'печать тени', instruction: 'Освети её сияющим настоем. Кристалл → вода, без огня, короткая выдержка.', material: 'crystal', color: '#d9a8ff' },
  ];

  function prepare(index) {
    const chapter = chapterOf(index);
    const stage = index % 10;
    const base = chapters[chapter];
    const intro = index === 0;
    const start = intro ? 1700 : 650;
    const chunks = (intro ? 5 : 6) + (stage % 3) + Number(stage === 9);
    const exit = start + chunks * 640 + 300;
    const area = {
      ...base, index, chapter, stage, id: idOf(index), title: base.levels[stage], width: exit + 72, exit, intro,
      difficulty: 1 + chapter * .30 + stage * .029, gravity: chapter === 3 ? .78 : chapter === 6 ? .70 : 1,
      benches: intro ? [...cave.benches] : [{ x: 118, y: 272, damp: [2, 6].includes(chapter) }],
      platforms: intro ? [...cave.platforms] : [block(0, 272, start, 96), block(248, 229, 126), block(460, 215, 110)],
      deposits: intro ? [...cave.deposits] : [['water', 205, 272], ['ember', 291, 229], [base.reagents[stage % 5], 505, 215]],
      pools: intro ? [...cave.pools] : [],
      hazard: intro ? [...cave.hazard] : [],
      encounters: intro ? cave.encounters.filter(([id]) => id !== 'smith') : [],
      marks: [], props: [],
    };

    const addEncounter = (id, x, from, to, top) => area.encounters.push([id, x, from, to, top]);
    for (let section = 0; section < chunks; section++) {
      const x = start + section * 640;
      const zone = relief[(index * 5 + section * 3 + Math.floor(section / 2)) % relief.length];
      const ground = zone.terrain.map((y, slot) => {
        const bias = chapter === 5 && slot === 2 ? 10 : chapter === 6 && slot === 1 ? 8 : 0;
        return Math.min(311, y + bias);
      });
      const boundaries = [0, 128, 256, 384, 512, 640];
      ground.forEach((y, slot) => area.platforms.push(block(x + boundaries[slot], y, 128, 102)));
      zone.ledges.forEach(([offset, raise, width], slot) => {
        const y = Math.max(108, 279 - raise + ((stage + slot + section) % 3 - 1) * 4);
        area.platforms.push(block(x + offset, y, Math.min(width, 633 - offset)));
        if (slot === 2 || (slot + stage + section) % 4 === 1) {
          area.deposits.push([base.reagents[(stage + slot + section) % 5], x + offset + 27, y]);
        }
        if (section % 2 === 0 && slot === 2) area.marks.push({ x: x + offset + 62, y, id: `beacon-${section}` });
      });
      if (section % 2 || chapter === 6 || chapter === 1) area.pools.push([x + 143, 88, ground[1]]);
      if (section % 3 === 1 || chapter === 5) area.hazard.push(x + 316);
      area.props.push({ x: x + 24, y: ground[0], variant: (index + section) % 4 });
      area.props.push({ x: x + 602, y: ground[4], variant: (index + section + 2) % 4 });
      const first = base.fauna[(section + stage) % base.fauna.length];
      addEncounter(first, x + 208, x + 90, x + 352);
      if ((section + stage) % 2 === 1) {
        const second = base.fauna[(section + stage + 2) % base.fauna.length];
        const ledge = area.platforms.find(part => part.x === x + zone.ledges[2][0]);
        addEncounter(second, ledge.x + 25, x + 285, x + 582, ledge.y);
      }
    }

    const arena = start + chunks * 640;
    area.platforms.push(block(arena, 272, 372, 96), block(arena + 60, 222, 91), block(arena + 190, 216, 72));
    area.benches.push({ x: start + Math.floor(chunks / 2) * 640 + 31, y: 272, damp: [1, 2, 6].includes(chapter) });
    area.benches.at(-1).y = Adventure.groundAt(area, area.benches.at(-1).x);
    area.guardX = arena + 181;
    area.guardType = stage === 9 ? base.boss : base.fauna[(stage + 2) % 4];
    addEncounter(area.guardType, area.guardX, arena + 88, arena + 259);

    const mark = area.marks.at(-1);
    area.seal = { ...seals[(chapter + Number(stage === 7)) % seals.length], x: arena + 268, y: 252 };
    area.side = { x: base.benches?.[0]?.x + 45 || 172, y: 272, name: base.npc, sprite: `npc-${base.id}` };
    const reward = base.reagents[(stage + 3) % 5];
    const request = base.reagents[stage % 5];
    area.quest = stage % 3 === 0 ? { kind: 'deliver', request, count: 2, reward } : stage % 3 === 1 ?
      { kind: 'hunt', enemy: base.fauna[stage % 4], reward } : { kind: 'survey', mark: mark.id, reward };
    area.goal = stage === 9 ? { kind: 'boss' } : intro ? { kind: 'intro' } : [
      { kind: 'guard' }, { kind: 'mark', count: 2 + chapter % 2 }, { kind: 'guard' }, { kind: 'seal' }, { kind: 'mark', count: 3 + chapter % 2 },
      { kind: 'hunt', count: 4 + chapter % 3 }, { kind: 'guard' }, { kind: 'seal' }, { kind: 'hunt', count: 5 + chapter % 3 },
    ][stage];
    if (area.goal.kind === 'seal') {
      const bench = area.benches.at(-1);
      area.deposits.push(['water', bench.x + 27, bench.y], [area.seal.material, bench.x - 26, Adventure.groundAt(area, bench.x - 26)]);
      area.deposits.push(['water', 388, 272], [area.seal.material, 548, 215]);
    }
    return {
      ...area,
      deposits: area.deposits.map(([id, x, y]) => ({ id, x, y, taken: false })),
      pools: area.pools.map(([x, w, y]) => ({ x, w, y })),
      encounters: area.encounters.map(([id, x, min, max, y], slot) => ({ id, key: `${index}/${slot}`, x, min, max, y, guard: slot === area.encounters.length - 1 })),
    };
  }

  function isComplete(area, progress, state) {
    switch (area.goal.kind) {
      case 'intro': return !state.barrier && state.books.crawler && state.switchOpen;
      case 'mark': return Object.keys(progress.marks).length >= area.goal.count;
      case 'hunt': return Object.keys(progress.kills).length >= area.goal.count;
      case 'seal': return progress.seal;
      case 'guard': return progress.guard;
      case 'boss': return progress.guard || Boolean(state.bosses[area.boss]);
    }
  }

  function describe(area, progress) {
    switch (area.goal.kind) {
      case 'mark': return `Зажги путевые маяки · ${Object.keys(progress.marks).length}/${area.goal.count}. Ищи фиолетовые огни на выступах.`;
      case 'hunt': return `Расчисти путь · ${Math.min(area.goal.count, Object.keys(progress.kills).length)}/${area.goal.count} врагов.`;
      case 'seal': return `У выхода найди ${area.seal.name}. ${area.seal.instruction}`;
      case 'guard': return `Доберись до выхода и победи стража · ${Adventure.enemies[area.guardType].name}.`;
      case 'boss': return `Победи босса главы · ${Adventure.enemies[area.boss].name}.`;
      default: return 'Испытай рикошетный меч и найди дальний выход.';
    }
  }

  globalThis.Campaign = { chapters, prepare, isComplete, describe, size: chapters.length * 10 };
})();
