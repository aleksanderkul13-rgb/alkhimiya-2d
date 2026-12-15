'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sounds = [];
class Howl {
  constructor(options) {
    this.options=options;
    this.running=false;
    this.level=options.volume;
    sounds.push(this);
  }
  play(id=1) { this.running=true; this.id=id; return id; }
  playing() { return this.running; }
  pause() { this.running=false; }
  stop() { this.running=false; }
  unload() { this.stop(); this.unloaded=true; }
  volume(value) { this.level=value; }
  stereo(value) { this.pan=value; }
}
const context = vm.createContext({Howl,location:{protocol:'file:'}});
for (const name of ['adventure.js','music.js','game-audio.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,name),'utf8'),context,{filename:name});
}
const music=context.GameMusic.create(true);
assert.equal(sounds.length,0);
music.unlock();
const first=sounds.at(-1);
assert.equal(first.options.src[0],'audio/bank/theme-0.mp3');
assert.equal(first.options.loop,true);
assert.equal(first.options.html5,true);
music.pause(true);
assert.equal(first.running,false);
music.pause(false);
assert.equal(first.id,1);
music.volume(.5);
assert.equal(first.level,.18);
music.select(6);
assert.equal(first.unloaded,true);
assert.equal(sounds.at(-1).options.src[0],'audio/bank/theme-6.mp3');
assert.equal(music.toggle(),false);
assert.equal(sounds.at(-1).running,false);
assert.equal(music.toggle(),true);
assert.equal(sounds.at(-1).running,true);

const audio=context.GameAudio.create({ambient:.5,sfx:1});
audio.select(3);
audio.unlock();
const ambient=sounds.at(-1);
assert.equal(ambient.options.src[0],'audio/bank/ambient-3.mp3');
assert.equal(ambient.options.loop,true);
audio.play('frost',135,150);
assert.equal(sounds.at(-1).options.src[0],'audio/bank/frost.mp3');
assert.ok(sounds.at(-1).pan<0);
audio.pause(true);
assert.equal(ambient.running,false);
audio.pause(false);
assert.equal(ambient.running,true);
audio.footsteps(1,{grounded:true,vx:100},false);
assert.equal(sounds.at(-1).options.src[0],'audio/bank/step-crystal.mp3');

const area={encounters:[{id:'crawler',key:'test-crawler',x:84,min:10,max:200}],
  platforms:[{x:0,y:272,w:300,h:90}],difficulty:1,gravity:1,width:300};
const cues=[];
const player={x:99,y:272};
const fight=context.Adventure.create(area,{},{
  cue(actor,event){cues.push(event);audio.enemy(actor,event,player.x);},
  hurt(){},signal(){},
  defeat(actor){cues.push('defeat');audio.enemy(actor,'defeat',player.x);},
});
const actor=fight.actors[0];
actor.next=0;
fight.tick(player,.02,0);
assert.deepEqual(cues,['warn']);
assert.equal(sounds.at(-1).options.src[0],'audio/bank/enemy-crawler-warn.mp3');
fight.tick(player,.53,1);
assert.deepEqual(cues,['warn','attack']);
assert.equal(sounds.at(-1).options.src[0],'audio/bank/enemy-crawler-attack.mp3');
fight.hit(actor,100,[],{from:player.x});
assert.deepEqual(cues,['warn','attack','defeat']);
assert.equal(sounds.at(-1).options.src[0],'audio/bank/enemy-crawler-defeat.mp3');
audio.potion(['frost','fire','frost'],140,150);
assert.ok(sounds.at(-2).options.src[0].endsWith('potion-frost.mp3'));
assert.ok(sounds.at(-1).options.src[0].endsWith('potion-fire.mp3'));
assert.ok(sounds.at(-1).level<sounds.at(-2).level);

const preferences={ambient:.5,sfx:1};
const mixer=context.GameAudio.create(preferences);
mixer.unlock(); const room=sounds.at(-1);
mixer.pause(true);preferences.ambient=.8;mixer.preview('ambient');
assert.equal(room.running,true);
assert.ok(Math.abs(room.level-.336)<1e-8);
preferences.ambient=0;mixer.preview('ambient');
assert.equal(room.running,false);
preferences.sfx=.4;mixer.preview('sfx');
const sample=sounds.at(-1);
assert.ok(sample.options.src[0].endsWith('flask-break.mp3'));
assert.equal(sample.level,.62*.4);
preferences.sfx=0;mixer.preview('sfx');
assert.equal(sample.level,0);
music.pause(true);music.preview(true);assert.equal(sounds.findLast(s=>s.options.src[0].endsWith('theme-6.mp3')).running,true);
music.preview(false);assert.equal(sounds.findLast(s=>s.options.src[0].endsWith('theme-6.mp3')).running,false);

const source=fs.readFileSync(path.join(__dirname,'game-audio.js'),'utf8');
const names=constant=>source.match(new RegExp("const "+constant+" = new Set\\('([^']+)'"))[1].split(' ');
const all=[...names('SOUNDS'), ...names('INTERACTIONS'), ...names('POTION_EFFECTS').map(name=>'potion-'+name)];
for(const [id,enemy] of Object.entries(context.Adventure.enemies)) {
  for(const kind of ['warn','attack','defeat',...(enemy.boss?['phase']:[])]) all.push(`enemy-${id}-${kind}`);
}
for(const name of ['ambient','theme']) for(let i=0;i<7;i++) all.push(name+'-'+i);
for(const name of all) {
  const file=fs.readFileSync(path.join(__dirname,'audio','bank',name+'.mp3'));
  assert.ok(file.length>1024,name);
  assert.ok(file.subarray(0,3).toString()==='ID3' || (file[0]===255 && (file[1]&224)===224), name+' MP3 header');
}
console.log('PASS music and ambience lifecycle, spatial effect playback and all '+all.length+' audio assets');
