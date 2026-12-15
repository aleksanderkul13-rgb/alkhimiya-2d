(() => {
  'use strict';
  const STEP_MATERIAL = ['step','step-ice','step-root','step-crystal','step-rail','step-ash','step-wet'];
  const SOUNDS = new Set('water powder crystal metal bubble stir filter distill quench ready warning rock icicle cart jet spore shell beam saw fire frost shock acid heal step jump hit ricochet lever boss growth steam rumble step-ice step-root step-crystal step-rail step-ash step-wet'.split(' '));
  const POTION_EFFECTS = new Set('water fire frost shock heal acid venom light beam guard leap haste fury split ricochet gravity sticky'.split(' '));
  const INTERACTIONS = new Set('flask-throw flask-break flask-pour flask-drink flask-spray flask-coat flask-latent armor-break blade-swing fist-swing sample-collect deposit-collect book-discovery gate-unlock quest-reward menu-tap quest-talk quest-ice-cage quest-traveler quest-wait quest-safe quest-oxygen quest-plant quest-lock quest-low quest-middle quest-high quest-drain'.split(' '));
  const ENEMY_EVENTS = new Set(['warn','attack','defeat','phase']);
  function supported(name) {
    if (SOUNDS.has(name) || INTERACTIONS.has(name)) return true;
    if (name.startsWith('potion-')) return POTION_EFFECTS.has(name.slice(7));
    const match = /^enemy-([a-z]+)-([a-z]+)$/.exec(name);
    if (!match) return false;
    const [ , kind, event] = match;
    const enemy = globalThis.Adventure?.enemies[kind];
    return Boolean(enemy && ENEMY_EVENTS.has(event) && (event !== 'phase' || enemy.boss));
  }
  function create(settings) {
    const bank = new Map();
    const lastPlayed = new Map();
    const activeEffects = [];
    let active = false;
    let frozen = false;
    let chapter = 0;
    let ambience;
    let roomSound;
    let lastStep = -100;
    let lastBubble = -100;
    function sound(name, options) {
      if (!bank.has(name)) bank.set(name,new Howl({src:['audio/bank/'+name+'.mp3'],preload:true,
        html5:globalThis.location?.protocol === 'file:',pool:3,...options}));
      return bank.get(name);
    }
    function syncRoom(preview=false) {
      if (!active) return;
      if (ambience && (frozen && !preview || !settings.ambient)) {
        ambience.volume(0,roomSound);
        ambience.pause(roomSound);
      }
      if (frozen && !preview || !settings.ambient) return;
      const next = sound('ambient-'+chapter,{loop:true,volume:0});
      if (ambience && ambience !== next) ambience.stop(roomSound);
      if (ambience !== next || roomSound === undefined) roomSound=next.play();
      else if (!next.playing(roomSound)) next.play(roomSound);
      ambience=next;
      ambience.volume(.42*settings.ambient,roomSound);
    }
    function unlock() {
      if (active || typeof globalThis.Howl !== 'function') return;
      active=true;
      syncRoom();
    }
    function syncEffects() {
      for (let i=activeEffects.length-1;i>=0;i--) {
        const {clip,id,gain}=activeEffects[i];
        if (!clip.playing(id)) activeEffects.splice(i,1);
        else clip.volume(gain*settings.sfx,id);
      }
    }
    function play(name, x, listener, level=.5, preview=false) {
      if (!active || frozen && name!=='menu-tap' && !preview || !settings.sfx || !supported(name)) return;
      const distance = x === undefined ? 0 : x-listener;
      const audible = Math.max(0,1-Math.abs(distance)/225);
      if (!audible) return;
      const time = globalThis.performance?.now() ?? Date.now();
      if (time - (lastPlayed.get(name) ?? -Infinity) < (name.startsWith('enemy-') ? 140 : 85)) return;
      lastPlayed.set(name,time);
      const effect = sound(name);
      if (effect.playing() && (name.startsWith('step') || ['bubble','warning','rock'].includes(name))) return;
      const id=effect.play();
      syncEffects();
      const gain=level*audible;
      effect.volume(gain*settings.sfx,id);
      activeEffects.push({clip:effect,id,gain});
      if (effect.stereo) effect.stereo(Math.min(1,Math.max(-1,distance/145)),id);
    }
    function enemy(actor, event, listener) {
      const gain = {warn:.63,attack:.71,defeat:.68,phase:.87}[event];
      play('enemy-'+actor.id+'-'+event,actor.x,listener,gain);
    }
    function potion(effects, x, listener, gain=.56) {
      const cues=[...new Set(effects)].filter(effect=>POTION_EFFECTS.has(effect));
      if (!cues.length) return;
      play('potion-'+cues[0],x,listener,gain);
      if (cues[1]) play('potion-'+cues[1],x,listener,gain*.38);
    }
    return {
      unlock,play,enemy,potion,
      select(index) { chapter=index; lastStep=-100;lastBubble=-100;syncRoom(); },
      sync() { syncEffects();syncRoom(); },
      preview(channel) {
        unlock();syncEffects();
        if (channel==='ambient') syncRoom(true);
        if (channel==='sfx') play('flask-break',undefined,0,.62,true);
      },
      endPreview() { if(frozen)syncRoom(); },
      pause(on) {
        if (frozen === on) return;
        frozen=on;
        if (on) for (const clip of bank.values()) {
          if (clip===ambience) clip.pause(roomSound);
          else clip.stop();
        }
        else syncRoom();
      },
      footsteps(time,player,water) {
        if (!player.grounded || Math.abs(player.vx)<20 || time-lastStep<.29) return;
        lastStep=time;
        play(water?'step-wet':STEP_MATERIAL[chapter] || 'step',undefined,0,.2);
      },
      kettle(time,heat,stir) {
        if ((!heat&&!stir)||time-lastBubble<.9-heat*.17) return;
        lastBubble=time;
        play(stir?'stir':'bubble',undefined,0,.21);
      },
    };
  }
  globalThis.GameAudio={create};
})();
