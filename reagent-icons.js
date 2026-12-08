(() => {
  'use strict';
  const silhouettes = {
    water: [[8,1],[14,9],[13,13],[10,15],[5,15],[2,12],[2,9]],
    ember: [[8,1],[9,6],[12,3],[15,9],[14,14],[10,16],[3,15],[1,11],[4,6],[5,10]],
    iron: [[2,6],[10,2],[15,5],[14,11],[6,15],[1,12]],
    crystal: [[8,0],[14,5],[13,12],[7,16],[2,10],[3,4]],
    fungus: [[1,9],[3,5],[7,2],[12,3],[15,6],[16,9],[10,10],[11,15],[5,15],[7,10]],
    salt: [[8,0],[10,5],[16,8],[11,10],[8,16],[5,11],[0,8],[5,5]],
    resin: [[5,1],[11,3],[11,6],[15,10],[14,14],[10,16],[3,15],[1,12],[3,8]],
    quartz: [[1,15],[2,7],[5,9],[8,1],[11,4],[12,9],[14,6],[16,14]],
    spores: [[2,11],[0,8],[3,5],[6,6],[7,2],[11,1],[13,5],[16,7],[15,12],[11,15],[7,14],[4,16]],
    coal: [[1,10],[3,4],[6,3],[10,1],[14,4],[16,10],[12,15],[6,16]],
    alloy: [[2,5],[8,1],[14,3],[16,9],[12,15],[5,15],[1,10],[6,7],[8,10],[12,8],[11,5],[7,4]],
    vial: [[6,1],[10,1],[10,6],[14,10],[14,14],[11,16],[5,16],[2,14],[2,10],[6,6]],
    powder: [[0,14],[4,9],[6,9],[8,5],[11,6],[13,11],[16,14],[16,16],[0,16]],
    steam: [[1,11],[2,7],[5,6],[5,3],[8,1],[11,2],[11,5],[15,7],[16,12],[13,15],[7,15],[4,13]],
  };
  function create(id, material) {
    const canvas = document.createElement('canvas');
    canvas.width=18;canvas.height=18;canvas.className='reagent-icon';canvas.setAttribute('aria-hidden','true');
    const ctx=canvas.getContext('2d');
    const key=silhouettes[id]?id:material.phase==='steam'||material.phase==='smoke'?'steam':material.liquid?'vial':'powder';
    const points=silhouettes[key];
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x+1,y+1):ctx.moveTo(x+1,y+1));
    ctx.closePath();ctx.fillStyle=material.color;ctx.fill();ctx.strokeStyle='#17101f';ctx.lineWidth=1;ctx.stroke();
    ctx.fillStyle='#fff4e1';ctx.globalAlpha=.72;
    if(key==='vial'){ctx.fillRect(6,1,6,2);ctx.fillRect(5,9,2,4);}
    else if(key==='fungus'){ctx.fillRect(5,6,3,2);ctx.fillRect(10,5,2,2);}
    else if(key==='spores'){ctx.fillRect(8,4,2,2);ctx.fillRect(4,9,2,2);ctx.fillRect(12,9,2,2);}
    else {ctx.fillRect(6,5,2,3);ctx.fillRect(4,8,2,1);}
    if(!silhouettes[id]){
      // Effect glyph plus a small formula mark lets equally colored variants be distinguished.
      const hash=Array.from(id).reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619),2166136261);
      const glyph={fire:0x172, frost:0x0ba, heal:0x0ba, acid:0x0d6, gravity:0x075, shock:0x0f3, light:0x145,
        guard:0x1ef, leap:0x057, haste:0x13d, beam:0x111, venom:0x1a3, split:0x155, fury:0x0ce, ricochet:0x079, sticky:0x1e6}[material.effect]??hash;
      ctx.globalAlpha=1;
      for(let i=0;i<9;i++)if(glyph&(1<<i))ctx.fillRect(7+i%3*2,8+Math.floor(i/3)*2,1,1);
      ctx.fillStyle='#190f22';
      for(let i=0;i<5;i++)if(hash&(1<<(i+10)))ctx.fillRect(6+i,15,1,1);
    }
    return canvas;
  }
  globalThis.ReagentIcons={create};
})();
