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
  const aspects = [
    { adjective: 'Огненный', color: '#ff8c4e', effect: 'fire' },
    { adjective: 'Ледяной', color: '#7de2ff', effect: 'heal' },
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

  function react(sequence, catalog, { heat, time, damp }) {
    if (sequence.length < 2) return null;
    const key = `${sequence.join(',')}|${heat}|${time}|${Number(damp)}`;
    const id = `mix-${fingerprint(key)}`;
    const first = sequence[0];
    const second = sequence[1];
    const pair = (a, b) => sequence.length === 2 && first === a && second === b;
    if (pair('water', 'ember') && heat === 1 && time === 0) {
      return { id: 'fire', material: base.fire, danger: false };
    }
    if ((pair('iron', 'crystal') || pair('crystal', 'iron')) && heat === 2 && time === 0) {
      return { id: 'alloy', material: base.alloy, danger: false };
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

  globalThis.Alchemy = { base, heatLabels, timeLabels, react };
})();
