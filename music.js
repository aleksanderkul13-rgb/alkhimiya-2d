(() => {
  'use strict';
  function create(enabled = true) {
    let active = enabled;
    let unlocked = false;
    let paused = false;
    let preview = false;
    let volume = .36;
    let chapter = 0;
    let playing;
    let playback;

    function sync() {
      if (!unlocked) return;
      if (!active) {
        if (playback !== undefined) playing.stop(playback);
        playback = undefined;
        return;
      }
      if (paused && !preview) {
        if (playback !== undefined) playing.pause(playback);
        return;
      }
      if (!playing) {
        playing = new Howl({
          src: ['audio/bank/theme-' + chapter + '.mp3'],
          loop: true,
          html5: globalThis.location?.protocol === 'file:',
          volume,
          pool: 1,
        });
      }
      if (playback === undefined) playback = playing.play();
      else if (!playing.playing(playback)) playing.play(playback);
    }

    function unlock() {
      if (unlocked || typeof globalThis.Howl !== 'function') return;
      unlocked = true;
      sync();
    }

    function select(index) {
      if (chapter === index) return;
      playing?.unload();
      playing = undefined;
      playback = undefined;
      chapter = index;
      sync();
    }

    function toggle() {
      active = !active;
      if (unlocked) sync();
      else unlock();
      return active;
    }

    return {
      select, unlock, toggle,
      volume(value) { volume = .36 * value; playing?.volume(volume); },
      preview(on) { preview=on; if(on)unlock();sync(); },
      pause(value) {
        if (paused === value) return;
        paused = value;
        sync();
      },
      get enabled() { return active; },
    };
  }
  globalThis.GameMusic = {create};
})();
