(() => {
  'use strict';

  const scores = [
    { bpm: 73, roots: [43, 39, 46, 41], scale: [0, 2, 3, 5, 7, 8, 10], melody: [0, 4, 3, 2, -1, 0, 5, 4], tone: 'stone', rhythm: [0, 2.5] },
    { bpm: 82, roots: [45, 48, 41, 43], scale: [0, 2, 3, 5, 7, 9, 10], melody: [4, 7, 8, 7, 2, 4, 6, 5], tone: 'glass', rhythm: [0, 1.5, 3] },
    { bpm: 101, roots: [45, 43, 48, 40], scale: [0, 2, 4, 7, 9], melody: [0, 2, 3, 1, 4, 3, 2, 0], tone: 'wood', rhythm: [0, .75, 2, 3.25] },
    { bpm: 68, roots: [40, 47, 42, 44], scale: [0, 2, 4, 6, 7, 9, 11], melody: [0, 3, 7, 6, 4, 8, 5, 3], tone: 'pulse', rhythm: [0, 1.5, 3.5] },
    { bpm: 93, roots: [38, 41, 36, 43], scale: [0, 3, 5, 6, 7, 10], melody: [0, 2, 4, 3, 1, 3, 2, 0], tone: 'iron', rhythm: [0, 1, 2.5, 3.5] },
    { bpm: 108, roots: [40, 41, 43, 38], scale: [0, 1, 3, 5, 7, 8, 10], melody: [0, 1, 4, 3, 6, 5, 4, 2], tone: 'ember', rhythm: [0, .5, 1.5, 2.5, 3] },
    { bpm: 63, roots: [42, 45, 38, 40], scale: [0, 2, 3, 5, 7, 9, 10], melody: [2, 4, 7, 5, 1, 3, 5, 4], tone: 'water', rhythm: [0, 1.75, 3.25] },
  ];
  const timbres = {
    stone: [.26, .07, 2.34, .018], glass: [.53, .16, 3.98, .012], wood: [.19, .13, 2.71, .032],
    pulse: [.38, .11, 3.02, .014], iron: [.37, .22, 2.77, .05], ember: [.33, .24, 2.11, .047], water: [.16, .08, 3.12, .009],
  };
  const tau = Math.PI * 2;
  const frequency = note => 440 * 2 ** ((note - 69) / 12);

  function compose(index, sampleRate = 22050) {
    const score = scores[index];
    const beat = 60 / score.bpm;
    const length = Math.round(32 * beat * sampleRate);
    const data = new Float32Array(length);
    const [upper, shimmer, partial, grit] = timbres[score.tone];
    const at = (beatTime, pitch, volume, duration, voice) => {
      const start = Math.round(beatTime * beat * sampleRate);
      const span = Math.ceil(duration * beat * sampleRate);
      const omega = tau * frequency(pitch) / sampleRate;
      const attack = sampleRate * (voice === 'pad' ? .26 : .012);
      let noise = (start + 379) | 0;
      for (let i = 0; i < span; i++) {
        const t = i / span;
        const envelope = Math.min(1, i / attack) * (1 - t) ** (voice === 'lead' ? 1.9 : 1.15);
        const angle = omega * i;
        let value = Math.sin(angle);
        if (voice === 'lead') value += upper * Math.sin(angle * 2) + shimmer * (1 - t) * Math.sin(angle * partial);
        else if (voice === 'pad') value += .28 * Math.sin(angle * 1.004) + .09 * Math.sin(angle * 2.01);
        else if (voice === 'drum') {
          noise = Math.imul(noise ^ (noise >>> 13), 1597334677);
          value = .36 * Math.sin(angle / (1 + t * 1.7)) + grit * 11 * ((noise >>> 0) / 2147483648 - 1);
        }
        data[(start + i) % length] += value * envelope * volume;
      }
    };
    const degree = (number) => score.scale[number % score.scale.length] + 12 * Math.floor(number / score.scale.length);
    for (let bar = 0; bar < 8; bar++) {
      const root = score.roots[Math.floor(bar / 2)];
      at(bar * 4, root, .105, 4.65, 'pad');
      at(bar * 4, root + 7, .047, 4.3, 'pad');
      at(bar * 4 + 1.5, root - 12, .10, 2.5, 'bass');
      for (const [step, offset] of score.rhythm.entries()) {
        at(bar * 4 + offset, (step === 0 ? 34 : 43) + index, step === 0 ? .12 : .064, step === 0 ? .42 : .22, 'drum');
      }
      for (let i = 0; i < 3; i++) {
        const step = score.melody[(bar * 2 + i) % score.melody.length];
        if (step < 0) continue;
        const position = bar * 4 + i * (index % 2 ? 1.25 : 1.5) + .22;
        const pitch = root + 19 + degree(step);
        at(position, pitch, .123, 1.26, 'lead');
        at(position + .63, pitch, .028, 1.34, 'lead');
      }
    }
    return data;
  }

  function create(enabled = true) {
    let active = enabled;
    let context;
    let current;
    let chapter = 0;
    const buffers = new Map();
    function sync() {
      if (!context) return;
      current?.stop();
      current = undefined;
      if (!active) return;
      if (!buffers.has(chapter)) {
        const data = compose(chapter);
        const buffer = context.createBuffer(1, data.length, 22050);
        buffer.copyToChannel(data, 0);
        buffers.set(chapter, buffer);
      }
      const source = context.createBufferSource();
      const gain = context.createGain();
      gain.gain.value = .42;
      source.loop = true;
      source.buffer = buffers.get(chapter);
      source.connect(gain).connect(context.destination);
      source.start();
      current = source;
    }
    function unlock() {
      if (!active || context) return;
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) return;
      try {
        context = new Audio();
        context.resume().then(sync, () => { context = undefined; });
      } catch { context = undefined; }
    }
    function select(index) {
      if (chapter === index) return;
      chapter = index;
      sync();
    }
    function toggle() {
      active = !active;
      if (context) sync();
      else unlock();
      return active;
    }
    return { select, unlock, toggle, get enabled() { return active; } };
  }

  globalThis.GameMusic = { create, compose };
})();
