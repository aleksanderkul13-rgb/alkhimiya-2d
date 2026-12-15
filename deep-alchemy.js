(() => {
  'use strict';
  const A = Alchemy;
  const originalReact = A.react;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const defaults = {
    density: 1, viscosity: .15, adhesion: .05, solubility: .7,
    heatCapacity: 1, conductivity: .25, melting: 80, boiling: 100, ignition: 220,
    fuel: 0, acidity: 0, reactivity: .25, stability: .8, volatility: .15,
    strength: .3, brittleness: .3, elasticity: .1, friction: .5,
    electrical: .05, capacitance: .1, magic: 0, gravity: 0, impulse: 0,
    cold: 0, life: 0, temperature: 20,
  };
  const profiles = {
    water: { density: 1, melting: 0, heatCapacity: 4, conductivity: .6, electrical: .3, solubility: 1, cold: .3 },
    ember: { density: .6, fuel: 1, ignition: 75, volatility: .6, reactivity: .8, stability: .4, solubility: .5 },
    iron: { density: 7.8, conductivity: .95, electrical: .95, capacitance: .7, strength: .95, melting: 550, boiling: 1200, solubility: .05, brittleness: .2 },
    crystal: { density: 2.8, magic: 1, capacitance: .9, gravity: -.5, impulse: .6, brittleness: .9, melting: 300, boiling: 900, solubility: .4 },
    fungus: { density: .7, life: 1, solubility: .9, fuel: .2, stability: .9 },
    salt: { density: 2.1, electrical: .85, reactivity: .8, capacitance: .8, solubility: 1, magic: .25 },
    resin: { density: .9, viscosity: .95, adhesion: .95, friction: .95, fuel: .7, acidity: .8, solubility: .2, elasticity: .7, ignition: 110 },
    quartz: { density: 2.6, cold: 1, magic: .35, heatCapacity: 2, friction: .05, brittleness: .95, melting: 350, boiling: 980, solubility: .6 },
    spores: { density: .15, volatility: 1, life: .5, magic: .7, gravity: -.8, impulse: .4, stability: .3, reactivity: .7 },
    coal: { density: 1.4, fuel: 1, ignition: 160, solubility: .05, strength: .5, brittleness: .85 },
    fire: { fuel: .85, temperature: 90, ignition: 100, volatility: .55 },
    alloy: { density: 5.2, elasticity: .95, impulse: .8, strength: .9, conductivity: .8, electrical: .8, magic: .7, melting: 500, boiling: 1350, solubility: .05 },
  };
  const extraEffects = {
    water: { name: 'Вода', potion: 'Пещерная вода', color: '#70cfff', blade: 'смачивает поверхность', armor: 'смывает временное покрытие' },
    acid: { name: 'Кислота', potion: 'Едкий раствор', color: '#b5ef62', blade: 'разъедает панцирь', armor: 'защищает от кислоты' },
    gravity: { name: 'Гравитация', potion: 'Невесомый настой', color: '#cd9bff', blade: 'подбрасывает врага', armor: 'смягчает падение' },
    sticky: { name: 'Смола', potion: 'Липкий настой', color: '#e8b465', blade: 'сковывает врага', armor: 'снижает скольжение' },
  };
  Object.assign(A.effects, extraEffects);
  A.base.water.effect = 'water';
  const labels = {
    density: 'Плотность', viscosity: 'Вязкость', adhesion: 'Липкость', solubility: 'Растворимость',
    heatCapacity: 'Теплоёмкость', conductivity: 'Теплопроводность', melting: 'Плавление °', boiling: 'Кипение °', ignition: 'Воспламенение °',
    fuel: 'Запас топлива', acidity: 'Кислотность', reactivity: 'Активность', stability: 'Стабильность', volatility: 'Летучесть',
    strength: 'Прочность', brittleness: 'Хрупкость', elasticity: 'Упругость', friction: 'Трение',
    electrical: 'Проводимость', capacitance: 'Ёмкость заряда', magic: 'Магическая активность', gravity: 'Гравитация', impulse: 'Импульс',
    cold: 'Запас холода', life: 'Жизненная энергия', temperature: 'Температура °',
  };
  function properties(material) {
    return { ...defaults, ...(material?.physical || {}) };
  }
  for (const [id, material] of Object.entries(A.base)) {
    material.physical = { ...defaults, ...(profiles[id] || {}) };
    if (material.effect) {
      const p = material.physical;
      if (material.effect === 'frost') p.cold = 1;
      if (material.effect === 'heal') p.life = 1;
      if (material.effect === 'fire') p.fuel = .85;
      if (material.effect === 'shock') {
        p.electrical = .9;
        p.magic = 1;
      }
      material.effects = [material.effect];
    }
  }
  const processing = ['Без обработки', 'Измельчить', 'Фильтровать', 'Выпарить', 'Перегнать', 'Закалить'];
  const stirring = ['Не перемешивать', 'Медленно', 'Интенсивно'];
  const triggers = ['При контакте', 'От нагрева', 'От воды', 'От удара'];
  function hash(text) {
    let value = 2166136261, second = 0x9e3779b9;
    for (const c of text) { value = Math.imul(value ^ c.charCodeAt(0), 16777619); second = Math.imul(second ^ c.charCodeAt(0), 0x85ebca6b); second ^= second >>> 13; }
    return (value >>> 0).toString(36) + (second >>> 0).toString(36);
  }
  function react(sequence, catalog, options = {}) {
    if (sequence.length < 2 || sequence.some(id => !catalog[id])) return null;
    const o = { heat: 1, time: 0, damp: false, stir: 0, process: 0, trigger: 0, ambient: 20, ...options };
    if (o.recipe !== undefined) o.known = o.recipe ? [o.recipe] : [];
    const legacy = originalReact(sequence, catalog, o);
    if (!legacy) return null;
    const canonical = !legacy.id.startsWith('mix-') && !o.stir && !o.process && !o.trigger;
    const p = { ...defaults };
    for (const key of Object.keys(p)) p[key] = sequence.reduce((sum, id) => sum + properties(catalog[id])[key], 0) / sequence.length;
    // Quantities are portions. Concentration changes, but repeated recycling cannot create energy.
    const water = sequence.filter(id => id === 'water').length / sequence.length;
    const dissolved = clamp(p.solubility + o.stir * .12 + o.time * .15 + (sequence.includes('salt') ? .1 : 0) + (o.process === 1 ? .2 : 0), .1, 1);
    const first = properties(catalog[sequence[0]]);
    const coating = first.adhesion > .6 && water > 0;
    const thermalMass = sequence.reduce((sum,id)=>sum+properties(catalog[id]).heatCapacity,0);
    const mixedTemperature = sequence.reduce((sum,id)=>{const v=properties(catalog[id]);return sum+v.temperature*v.heatCapacity;},0)/thermalMass;
    p.temperature = [mixedTemperature+(o.ambient-20)*.5, 65, 160, 340][o.heat];
    if (o.process === 5) p.temperature = o.ambient - p.cold * 30;
    p.stability = clamp(p.stability + o.time * .1 - o.heat * p.reactivity * .06 + water * .12, .05, 1);
    p.viscosity = clamp(p.viscosity + (coating ? .2 : 0) - o.stir * .035, .02, 1);
    p.adhesion = clamp(p.adhesion + (coating ? .15 : 0), 0, 1);
    p.cold *= o.heat >= 2 ? .4 : 1;
    if (o.process === 1) p.reactivity = clamp(p.reactivity + .15, 0, 1);
    if (o.process === 2) { p.stability = clamp(p.stability + .15, 0, 1); p.viscosity *= .55; p.adhesion *= .6; }
    if (o.process === 3) { p.viscosity = clamp(p.viscosity * 1.4, 0, 1); p.volatility *= .5; }
    if (o.process === 4) { p.volatility = clamp(p.volatility + .3, 0, 1); p.density *= .8; p.adhesion *= .3; }
    if (o.process === 5) { p.brittleness = clamp(p.brittleness + .2, 0, 1); p.strength = clamp(p.strength + .1, 0, 1); }
    const energy = p.fuel + p.cold + p.magic + p.life + p.acidity;
    const danger = o.heat === 3 && p.fuel * p.reactivity > .12;
    const candidates = [
      ['fire', p.fuel * (o.heat ? 1 : .65)], ['frost', p.cold], ['heal', p.life], ['acid', p.acidity],
      ['shock', p.electrical * p.magic * 1.4], ['gravity', Math.abs(p.gravity) * p.magic],
      ['sticky', p.adhesion], ['light', p.magic * .65], ['guard', p.strength * .45],
    ].filter(([, value]) => value >= .25).sort((a, b) => b[1] - a[1]);
    // Existing gate and book effects remain valid, with secondary physical effects alongside them.
    const main = canonical ? legacy.material.effect : candidates[0]?.[0] || legacy.material.effect;
    const modifiers = [...new Set([main, ...candidates.slice(0, 2).map(([id]) => id)].filter(Boolean))].slice(0, 3);
    const liquid = !danger && (sequence.some(id => catalog[id].liquid) || o.damp) && o.process !== 5;
    const physical = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
    if(danger)physical.fuel *= .15;
    const delivery = p.adhesion > .4 ? 'липкий' : p.volatility > .5 ? 'летучий' : 'текучий';
    const potency = clamp((.65 + energy * dissolved) * (o.process === 3 ? 1.25 : 1) / Math.max(1, modifiers.length * .65), .45, 2.4);
    const duration = clamp(3 + p.stability * 6 + p.adhesion * 5 + water * 8 - p.volatility * 3 - p.cold * 2, 2, 18);
    const radius = clamp(22 + water * 27 + p.volatility * 12 - p.viscosity * 14, 14, 60);
    // Traits also affect later reactions, even for mixtures that look alike now.
    const signature=[physical, modifiers, potency, duration, radius, liquid, o.trigger, legacy.material.traits];
    const id = canonical ? legacy.id : 'deep-' + hash(JSON.stringify(signature));
    const color = danger ? '#b29385' : A.effects[main]?.color || legacy.material.color;
    const name = canonical ? legacy.material.name : `${danger ? 'Обожжённый остаток' : liquid ? `${A.effects[main]?.name || 'Смешанный'} · ${delivery} настой` : 'Реактивный осадок'} ${id.slice(-4).toUpperCase()}`;
    const material = { ...legacy.material, name, color, physical, liquid,
      effect: danger ? undefined : main, effects: danger ? [] : modifiers, potency, duration, radius,
      trigger: o.trigger, portions: 1, phase: liquid ? 'liquid' : 'powder',
      classes: [...new Set([...modifiers.map(e => e === 'heal' ? 'Восстановление' : ['gravity','leap','haste','fury','ricochet'].includes(e) ? 'Физика' : e === 'guard' ? 'Защита' : ['sticky','split','light','beam'].includes(e) ? 'Трансформация' : 'Стихии'), ...(o.trigger || danger ? ['Реактивное'] : [])])],
    };
    // Canonical identities keep immutable parameters across recipes and old saves.
    if (canonical) {
      Object.assign(material, A.base[id], { physical: { ...A.base[id].physical } });
      if (!material.effect) material.effects=[];
    }
    const yieldCount = o.process === 2 || o.process === 3 || o.process === 4 ? Math.max(1, Math.floor(sequence.length / 2)) : sequence.length;
    const byproduct = [2,4].includes(o.process) ? {
      id: `${id}-sediment`, count: sequence.length-yieldCount,
      material: {...material, name: `Осадок · ${material.name}`, liquid:false, phase:'powder', trigger:0,
        physical:{...physical, viscosity:Math.min(1,physical.viscosity+.2), volatility:physical.volatility*.3, solubility:physical.solubility*.5} }
    } : null;
    return { id, material, danger, yieldCount, byproduct, formula: { sequence: [...sequence], ...o, known: undefined, version: 2,
      recipe: legacy.id.startsWith('charm-') ? legacy.material.effect : null },
      notes: `${delivery}; ${danger ? 'перегрев топлива' : `сила ${potency.toFixed(1)}, радиус ${Math.round(radius)}, действие ${duration.toFixed(1)} с`}` };
  }
  // Named potions have the same complete profile at startup and after brewing.
  for (const [effect, recipe] of Object.entries(A.effects)) {
    if (!recipe.pair) continue;
    const outcome=react(recipe.pair,A.base,{heat:recipe.heat,time:1,known:[effect]});
    A.base[outcome.id]=outcome.material;
  }
  A.base.fire=react(['water','ember'],A.base,{heat:1}).material;
  A.base.alloy=react(['iron','crystal'],A.base,{heat:2}).material;

  function describe(material) {
    const p = properties(material);
    return `Плотность ${p.density.toFixed(1)} · вязкость ${Math.round(p.viscosity * 100)}% · липкость ${Math.round(p.adhesion * 100)}% · устойчивость ${Math.round(p.stability * 100)}%`;
  }
  Object.assign(A, { react, properties, identity: hash, propertyLabels: labels, processing, stirring, triggers, describe, clamp });
})();
