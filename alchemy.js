(() => {
  'use strict';

  const base = {
    water: { name: 'Пещерная вода', color: '#70cfff', liquid: true, traits: [0, 3, 0, 0] },
    ember: { name: 'Огненный мох', color: '#ff9a57', traits: [4, 0, 1, 0] },
    iron: { name: 'Железо', color: '#c1c8d0', traits: [0, 0, 0, 4] },
    crystal: { name: 'Фиолетовый кристалл', color: '#c38aff', traits: [0, 0, 4, 1] },
    fungus: { name: 'Лунный гриб', color: '#73e7cb', traits: [0, 2, 2, 0] },
    salt: { name: 'Искристая соль', color: '#ffe09a', traits: [2, 0, 2, 1] },
    resin: { name: 'Смола', color: '#f9ae65', traits: [2, 1, 0, 1] },
    quartz: { name: 'Ледяной кварц', color: '#90dcef', traits: [0, 4, 1, 2] },
    spores: { name: 'Сонные споры', color: '#b2b7fa', traits: [0, 2, 3, 0] },
    coal: { name: 'Уголь', color: '#bd9290', traits: [3, 0, 0, 2] },
    fire: { name: 'Огненное зелье', color: '#ff8c4e', liquid: true, effect: 'fire', traits: [5, 1, 1, 0] },
    alloy: { name: 'Рикошетный сплав', color: '#da9bff', traits: [1, 0, 4, 5] },
  };
  const heatLabels = ['Без огня', 'Умеренный', 'Сильный', 'Предельный'];
  const timeLabels = ['Короткая', 'Долгая'];
  const effects = {
    guard: { name: 'Камень', potion: 'Настой каменной кожи', color: '#ded3c6', pair: ['water', 'iron'], heat: 1, blade: 'отбрасывает врага', armor: 'смягчает первый удар, затем восстанавливается' },
    leap: { name: 'Прыжок', potion: 'Зелье лёгкого шага', color: '#e5afe7', pair: ['water', 'fungus'], heat: 0, blade: 'подбрасывает врага дугой клинка', armor: 'чуть усиливает прыжок' },
    shock: { name: 'Разряд', potion: 'Штормовой настой', color: '#ffe394', pair: ['water', 'salt'], heat: 2, blade: 'оглушает и раскалывает панцирь', armor: 'оглушает нападающего вблизи' },
    light: { name: 'Свет', potion: 'Настой откровения', color: '#daa6ff', pair: ['water', 'crystal'], heat: 0, blade: 'раскрывает теневых врагов', armor: 'подсвечивает теневых врагов вблизи' },
    frost: { name: 'Холод', potion: 'Морозное зелье', color: '#9aeaff', pair: ['water', 'quartz'], heat: 0, blade: 'замедляет противника', armor: 'защищает от замедления' },
    haste: { name: 'Скорость', potion: 'Настой стремительности', color: '#f6c887', pair: ['water', 'quartz'], heat: 1, blade: 'слегка ускоряет удары', armor: 'немного ускоряет бег' },
    beam: { name: 'Луч', potion: 'Призматическое зелье', color: '#c4f9ff', pair: ['water', 'crystal'], heat: 2, blade: 'выпускает световой луч', armor: 'помогает против дальних атак' },
    venom: { name: 'Яд', potion: 'Ядовитая вытяжка', color: '#b8ee7f', pair: ['water', 'resin'], heat: 1, blade: 'наносит урон с задержкой', armor: 'ослабляет ядовитые атаки' },
    split: { name: 'Двойник', potion: 'Зелье двойника', color: '#e8a7ff', pair: ['water', 'spores'], heat: 1, blade: 'раздваивает летящий клинок', armor: 'помогает восстановиться после попадания' },
    heal: { name: 'Жизнь', potion: 'Живой настой', color: '#85f0b5', pair: ['water', 'fungus'], heat: 1, blade: 'восстанавливает сердце после серии попаданий', armor: 'восстанавливает сердце у котла' },
    fire: { name: 'Огонь', potion: 'Кузнечное пламя', color: '#ff9c65', pair: ['fire', 'coal'], heat: 2, blade: 'поджигает врагов и плавит ледяную броню', armor: 'защищает от огненных луж' },
    fury: { name: 'Натиск', potion: 'Настой натиска', color: '#ffadac', pair: ['fire', 'quartz'], heat: 2, blade: 'немного усиливает и ускоряет удар', armor: 'немного ускоряет атаки' },
    ricochet: { name: 'Рикошет', potion: 'Пружинный настой', color: '#da9bff', pair: ['water', 'resin'], heat: 2, blade: 'отскакивает от поверхностей', armor: 'удлиняет рывок' },
  };
  for (const [effect, recipe] of Object.entries(effects)) {
    base[`charm-${effect}`] = { name: recipe.potion, color: recipe.color, liquid: true, effect, traits: [1, 2, 2, 1] };
  }
  const aspects = [
    { adjective: 'Огненный', color: '#ff8c4e', effect: 'fire' },
    { adjective: 'Ледяной', color: '#7de2ff', effect: 'frost' },
    { adjective: 'Сияющий', color: '#d39bff', effect: 'light' },
    { adjective: 'Каменный', color: '#ccd2e5', effect: 'guard' },
  ];

  function fingerprint(value) {
    let a = 2166136261;
    let b = 0x9e3779b9;
    for (let i = 0; i < value.length; i++) {
      a = Math.imul(a ^ value.charCodeAt(i), 16777619);
      b = Math.imul(b ^ value.charCodeAt(i), 0x85ebca6b);
      b ^= b >>> 13;
    }
    return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36).padStart(7, '0')}`;
  }

  function react(sequence, catalog, { heat, time, damp, known = [] }) {
    if (sequence.length < 2) return null;
    const key = `${sequence.join(',')}|${heat}|${time}|${Number(damp)}`;
    const id = `mix-${fingerprint(key)}`;
    const first = sequence[0];
    const second = sequence[1];
    const pair = (a, b) => sequence.length === 2 && first === a && second === b;
    if (pair('water', 'ember') && heat === 1 && time === 0) {
      return { id: 'fire', material: base.fire, danger: false };
    }
    if (pair('water','crystal') && heat===0 && time===1) {
      return {id:'charm-light',material:base['charm-light'],danger:false};
    }
    if ((pair('iron', 'crystal') || pair('crystal', 'iron')) && heat === 2 && time === 0) {
      return { id: 'alloy', material: base.alloy, danger: false };
    }
    if (time === 1) {
      const effect = known.find(item => effects[item]?.heat === heat && pair(...effects[item].pair));
      if (effect) {
        const special = `charm-${effect}`;
        return { id: special, material: base[special], danger: false };
      }
    }

    const traits = [heat, time + Number(damp), Number(time && damp), 0];
    const volatile = heat === 3 && sequence.some(part => catalog[part]?.traits[0] >= 3);
    let liquid = Boolean(damp && heat < 3);
    for (let index = 0; index < sequence.length; index++) {
      const material = catalog[sequence[index]];
      if (!material) return null;
      for (let trait = 0; trait < traits.length; trait++) {
        traits[trait] += material.traits[trait] * (1 + (sequence.length - index - 1) / sequence.length);
      }
      liquid ||= Boolean(material.liquid && heat < 3);
    }
    const strongest = traits.indexOf(Math.max(...traits));
    const aspect = aspects[strongest];
    const name = volatile ? 'Обожжённый остаток' : `${aspect.adjective} ${liquid ? 'настой' : 'осадок'}`;
    return {
      id,
      danger: volatile,
      material: {
        name: `${name} · ${id.slice(-5).toUpperCase()}`,
        color: volatile ? '#cf9392' : aspect.color,
        traits: traits.map(value => Math.min(7, Math.floor(value / sequence.length))),
        liquid: liquid && !volatile,
        effect: liquid && !volatile ? aspect.effect : undefined,
      },
    };
  }

  globalThis.Alchemy = { base, heatLabels, timeLabels, effects, react };
})();
