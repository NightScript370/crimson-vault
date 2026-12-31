// A perched bird signals its diagonal dive. Pink feathers mark a safe bounce after landing.
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { Enemy, PAL, R, clamp } = kit;
  class Sunskipper extends Enemy {
    constructor(b, side) {
      super('sunskipper', b.cx, side > 0 ? b.floorY - 10 : b.ceilY + 10, side, null);
      this.startY = side > 0 ? b.ceilY + 10 : b.floorY - 10;
      this.amp = Math.round(b.v * 0.38);
      this.v = b.v; this.roams = this.shaved = true;
    }
    place(px) {
      if (!this.v) return;
      const until = (this.x0 - px) / this.v;
      this.dive = clamp((0.67 - until) / 0.55, 0, 1);
      this.ready = until < 1.24;
      this.bounce = this.dive === 1;
      this.cx = this.x0 - this.amp * (1 - this.dive);
      this.cy = this.startY + (this.y0 - this.startY) * this.dive;
      this.bx = this.cx - 11; this.by = this.cy - 10;
    }
  }
  function draw(view,h,x,t) {
    const c = view.ctx;
    if (h.ready && !h.bounce) {
      for (let i = 1; i < 13; i++) {
        const k = i / 13;
        if (k > h.dive) view.rect(h.x0-view.cam-h.amp*(1-k),h.startY+(h.y0-h.startY)*k,3,3,PAL.g4);
      }
      view.rect(h.x0-view.cam-11,h.y0+h.side*7,22,3,PAL.f2);
    }
    c.save(); c.translate(view.snap(x),view.snap(h.cy));
    c.scale(1,h.dive === 0 ? -h.side : h.side);
    const flap = h.ready && !h.bounce ? Math.floor(t*14)%2*4 : 0;
    const row = (x,y,w,col) => R(c,x,y,w,1,col);
    // Split tail, a cream bib and three separate flight feathers.
    for (let i = 0; i < 2; i++) {
      R(c,-19+i*3,i*4,12,5,PAL.k);
      R(c,-18+i*3,1+i*4,10,2,i ? '#e05a21' : '#ffb932');
    }
    for (let y = -10; y <= 9; y++) {
      const w = Math.round(Math.sqrt(110-y*y)), x = y < 0 ? 2 : 0;
      row(x-w-1,y,2*w+2,PAL.k);
      if (y>-10 && y<9) row(x-w+1,y,2*w-2,y>2 ? '#fff0b2' : y<0 ? '#ffbc3c' : '#e65b22');
    }
    R(c,4,-6,5,6,PAL.k); R(c,5,-5,2,2,'white');
    R(c,9,-1,7,4,PAL.k); R(c,10,0,5,2,PAL.g4);
    const up = h.ready && !h.bounce ? 9+flap : 0;
    for (let i=0; i<3; i++) {
      const top = -5-up+i*3;
      for (let j=top; j<=3+i; j++) {
        const x = -5-i*2 + Math.round((j-top)*0.55);
        row(x-5,j,8,PAL.k); row(x-4,j,5,j===top ? PAL.k : j<top+4 ? '#ffe075' : i===1 ? '#ee6527' : '#ab3021');
      }
    }
    if (h.bounce) { R(c,-9,-10,18,4,PAL.f1); R(c,-7,-10,14,2,PAL.f2); }
    c.restore();
  }
  return {
    name:'sunskipper', rooms:['SUNSET GALLERY'],
    sizes:{sunskipper:{w:22,h:20}},
    hazards:{sunskipper:{draw, weight:2, tick(game,h,sprung) {
      const p=game.player;
      h.place(p.x);
      if (game.nearing(h.x0)) game.teach('sunskipper','SUNSKIPPER','WATCH THE DIVE. BOUNCE WHEN PINK');
      if (sprung && h.bounce && Math.abs(h.cx-p.x)<22 && Math.abs(h.cy-p.y)<26) {
        h.taken=true; game.onBounce(h);
      }
    }}},
    patterns:{sunskippers:{feel:'reading', min:0.045,weight:()=>1.6, build(b) {
      b.open(); b.gap(1.15);
      const side=b.side();
      b.seg.hazards.push(new Sunskipper(b,side));
      b.perch(b.cx+b.v*0.25,b.mid);
      b.gap(0.42);
    }}},
  };
});
