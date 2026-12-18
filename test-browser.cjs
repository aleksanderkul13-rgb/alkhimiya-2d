// Run only against our own loopback server and a disposable Chromium profile.
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {setTimeout:delay} = require('node:timers/promises');
const {once} = require('node:events');
const executable = [process.env.CHROME_BIN,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p=>p && fs.existsSync(p));
if (!executable) throw Error('Set CHROME_BIN to an installed Chromium browser');
const types = {'.mp3':'audio/mpeg','.png':'image/png','.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript; charset=utf-8'};
const server=http.createServer((req,res)=>{
  const name=req.url==='/'?'index.html':req.url.slice(1);
  if (!/^(?:(?:assets|vendor|audio\/bank)\/)?[\w.-]+\.(?:png|mp3|js|css|html)$/.test(name)) {
    res.writeHead(404).end();return;
  }
  fs.readFile(path.join(__dirname,name),(err,data)=>{
    if(err)res.writeHead(404).end();
    else res.writeHead(200,{'Content-Type':types[path.extname(name)]}).end(data);
  });
});
async function waitFor(description,probe) {
  const end=Date.now()+14000;
  do {
    const value=await probe();
    if(value)return value;
    await delay(80);
  } while(Date.now()<end);
  throw Error('Timeout: '+description);
}
async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address='http://127.0.0.1:'+server.address().port+'/';
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tigel-test-'));
  const child=spawn(executable,['--headless','--no-default-browser-check','--no-first-run',
    '--disable-extensions','--disable-background-networking','--mute-audio','--remote-debugging-port=0',
    '--user-data-dir='+dir,'about:blank'],{stdio:'ignore',windowsHide:true});
  const exit=once(child,'exit');
  let socket,send;
  try {
    const port=await waitFor('browser start',()=>{
      if(child.exitCode)throw Error('Chromium exited '+child.exitCode);
      try{return Number(fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8').split('\n')[0]);}catch{}
    });
    const target=await waitFor('test page',async()=>{
      const list=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
      return list.find(item=>item.type==='page' && item.url==='about:blank');
    });
    socket=new WebSocket(target.webSocketDebuggerUrl);
    await once(socket,'open');
    let seq=0;
    const pending=new Map(),errors=[];
    socket.onmessage=({data})=>{
      const {id,result,error,method,params}=JSON.parse(data);
      if(method==='Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description||params.exceptionDetails.text);
      if(!pending.has(id))return;
      const {resolve,reject,timer}=pending.get(id);pending.delete(id);clearTimeout(timer);
      if(error)reject(Error(error.message));else resolve(result);
    };
    send=(method,params={})=>new Promise((resolve,reject)=>{
      const id=++seq;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Timeout: '+method));},14000);
      pending.set(id,{resolve,reject,timer});
      socket.send(JSON.stringify({id,method,params}));
    });
    const read=async expression=>{
      const v=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description||v.exceptionDetails.text);
      return v.result.value;
    };
    const key=async (code,key,windowsVirtualKeyCode)=>{
      for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key,windowsVirtualKeyCode});
    };
    await send('Runtime.enable');
    await send('Page.navigate',{url:address});
    await waitFor('startup',()=>read("document.getElementById('expedition')?.textContent && document.readyState==='complete'"));
    await waitFor('canvas',()=>read("document.querySelector('#world').getContext('2d').getImageData(320,180,1,1).data[3]"));
    assert.ok(await read("performance.getEntriesByType('resource').some(r=>r.name.endsWith('.png') && r.decodedBodySize>0)"));
    const zoom=await read("(()=>{const b=document.querySelector('#zoom-in').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};})()");
    for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...zoom});
    assert.equal(await read("document.activeElement.id"),'world');
    await key('Space',' ',32);
    await delay(120);
    await read("document.querySelector('#zoom-reset').focus()");
    await key('Space',' ',32);
    await waitFor('keyboard zoom reset',()=>read("document.activeElement.id==='zoom-reset'&&document.activeElement.textContent==='100%'"));
    await key('Equal','=',187);
    assert.notEqual(await read("document.querySelector('#zoom-reset').textContent"),'100%');
    await waitFor('game audio after keyboard gesture',()=>read("Howler.ctx?.state==='running' && Howler._howls.some(h=>h.state()==='loaded' && h.playing() && h._webAudio)"));
    await key('Digit0','0',48);
    const pixi=await read("document.createElement('canvas').getContext('webgl2')!==null");
    if(pixi)await waitFor('PixiJS',()=>read("!document.querySelector('#world-fx').hidden"));
    await key('KeyP','p',80);
    assert.ok(await read("document.querySelector('#panel').open"));
    await read("document.querySelectorAll('input[type=range]')[1].focus()");
    const volume=await read("document.activeElement.value");
    await key('ArrowLeft','ArrowLeft',37);
    assert.equal(await read("JSON.parse(localStorage.getItem('tigel-glubin-settings')).sfx"),(Number(volume)-5)/100);
    const clickLabel=label=>read("[...document.querySelectorAll('#panel-content button')].find(b=>b.textContent.includes("+JSON.stringify(label)+")).click()");
    await clickLabel('Творческий режим');
    await waitFor('lab entry',()=>read("!document.querySelector('#panel').open"));
    await key('KeyP','p',80);
    await clickLabel('Подземный полигон');
    await waitFor('experimental cave',()=>read("document.querySelector('#expedition').textContent.includes('Подземный полигон')"));
    assert.ok(await read("typeof d3.contours==='function' && typeof decomp.quickDecomp==='function'"));
    await delay(450);
    if(process.argv.includes('--measure')){
      const times=await read(`new Promise(resolve=>{
        const times=[],raf=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=fn=>raf(time=>{
          const start=performance.now();
          fn(time);
          if(fn.name==='tick'&&times.push(performance.now()-start)===100){
            window.requestAnimationFrame=raf;
            resolve(times.slice(20).sort((a,b)=>a-b));
          }
        });
      })`);
      console.log('Lab frame JS work (ms), median',times[40], 'p95',times[75]);
    }
    if(process.argv.includes('--preview')) {
      fs.mkdirSync(path.join(__dirname,'dist'),{recursive:true});
      const capture=async name=>{
        const screenshot=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(__dirname,'dist',name),Buffer.from(screenshot.data,'base64'));
      };
      await capture('physics-preview.png');
      await delay(2400);
      await capture('water-rest.png');
      for(let i=0;i<3;i++)await key('Minus','-',189);
      await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyD',key:'d',windowsVirtualKeyCode:68});
      await delay(2400);
      await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyD',key:'d',windowsVirtualKeyCode:68});
      await delay(300);
      await capture('fluid-preview.png');
      await delay(2800);
      await capture('water-after-push.png');
      await key('Digit0','0',48);
    }
    await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyS',key:'s',windowsVirtualKeyCode:83});
    await key('KeyG','g',71);
    await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyS',key:'s',windowsVirtualKeyCode:83});
    await key('KeyP','p',80);
    await clickLabel('Сбросить опыт');
    await waitFor('reset experiment',()=>read("!document.querySelector('#panel').open"));
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    await send('Emulation.setDeviceMetricsOverride',{width:780,height:420,deviceScaleFactor:1,mobile:true});
    await waitFor('touch layout',()=>read("document.querySelector('[data-key=KeyD]').offsetWidth>0"));
    const point=await read("(()=>{const r=document.querySelector('[data-key=KeyD]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
    const touch=(type,touchPoints)=>send('Input.dispatchTouchEvent',{type,touchPoints});
    await touch('touchStart',[point]);
    await waitFor('walk to cauldron',()=>read("!document.querySelector('#context').hidden && document.querySelector('#context').textContent.includes('котёл')"));
    await touch('touchEnd',[]);
    const mid={x:390,y:190};
    await touch('touchStart',[{...mid,x:340},{...mid,x:440}]);
    const oldZoom=await read("document.querySelector('#zoom-reset').textContent");
    await touch('touchMove',[{...mid,x:305},{...mid,x:475}]);await touch('touchEnd',[]);
    await waitFor('pinch zoom',async()=>oldZoom!==await read("document.querySelector('#zoom-reset').textContent"));
    await key('KeyE','e',69);
    await clickLabel('Пещерная вода');await clickLabel('Огненный мох');await clickLabel('Сварить');
    await waitFor('brew result',()=>read("document.querySelector('#panel-content').textContent.includes('Получено')"));
    const bank=fs.readdirSync(path.join(__dirname,'audio','bank')).filter(n=>n.endsWith('.mp3'));
    for(let i=0;i<bank.length;i+=8){
      const files=JSON.stringify(bank.slice(i,i+8));
      const decoded=await read("Promise.all("+files+".map(async name=>{const r=await fetch('audio/bank/'+name);const sound=await Howler.ctx.decodeAudioData(await r.arrayBuffer());return sound.duration>0;}))");
      assert.ok(decoded.every(Boolean));
    }
    const html=require('node:url').pathToFileURL(path.join(__dirname,'index.html')).href;
    await send('Page.navigate',{url:html});
    await waitFor('offline copy',()=>read("location.protocol==='file:' && document.readyState==='complete' && document.querySelector('#expedition')?.textContent"));
    await key('KeyP','p',80);
    await clickLabel('Творческий режим');
    await key('KeyP','p',80);
    await clickLabel('Подземный полигон');
    await waitFor('offline physics',()=>read("document.querySelector('#expedition').textContent.includes('Подземный полигон')"));
    console.log('PASS offline HTML, experimental cave, D3 and decomp, excavation controls, reset, keyboard, touch movement, pinch zoom, cauldron, volume, Howler playback, textures, Canvas. Decoded MP3:',bank.length,'PixiJS:',pixi?'passed':'WebGL unavailable');
    assert.deepEqual(errors,[]);
  } finally {
    if(socket?.readyState===1 && send)await send('Browser.close').catch(()=>{});
    socket?.close();
    if(child.exitCode===null)await Promise.race([exit,delay(1500)]);
    if(child.exitCode===null){child.kill();await exit;}
    await delay(800);
    if(path.dirname(dir)===path.resolve(os.tmpdir()) && path.basename(dir).startsWith('tigel-test-'))
      await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:2,retryDelay:200})
        .catch(err=>console.warn('Temporary browser folder retained:',dir,err.code));
  }
}
run().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.close());
