// Stay opposite the merchant for a free pass, or cross behind the orbiting seals for a double daisy.
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { Enemy, Blossom, PAL, disc, R } = kit;
  const RADIUS = 44;
  class Seal extends Enemy {
    constructor(keeper, speed, phase) {
      super('seal', keeper.x0, keeper.y0, keeper.side, null);
      this.amp = RADIUS;
      this.period = speed * 1.9;
      this.phase = phase;
      this.roams = true;
    }
    place(px) {
      const a = (px - this.x0) * Math.PI * 2 / this.period + this.phase;
      this.cx = this.x0 + this.amp * Math.sin(a);
      this.cy = this.y0 + this.amp * Math.cos(a);
      this.bx = this.cx - 9; this.by = this.cy - 9;
    }
  }
  function drawSeal(view, h, x) {
    const c = view.ctx;
    c.save(); c.translate(view.snap(x), view.snap(h.cy));
    for (const [r,col] of [[11,PAL.k],[10,'#ff594a'],[7,'#781c30']]) disc(c,0,0,r,col);
    for (let i=-4; i<=4; i++) R(c,-4+Math.abs(i),i,9-2*Math.abs(i),1,'#ffe594');
    c.restore();
  }
  function draw(view, h, x, t) {
    const c = view.ctx;
    c.save(); c.translate(view.snap(x), view.snap(h.cy));
    for (let i=0; i<36; i++) {
      const a = i * Math.PI / 18;
      R(c,Math.round(RADIUS*Math.sin(a)),Math.round(RADIUS*Math.cos(a)),2,2,'#c58b5e');
    }
    const violet = '#814ca6', gold = '#f5c25a';
    for (let i=-14; i<=13; i++) {
      const w = 9 + Math.floor((i+14)/5);
      R(c,-w-2,i,2*w+4,1,PAL.k); R(c,-w,i,2*w,1,i<-6 ? violet : '#45245f');
    }
    for (let i=-1; i<=1; i++) {
      const y = Math.round(13+2*Math.sin(t*5+i));
      R(c,i*9-4,y,8,4,PAL.k); R(c,i*9-3,y,6,2,violet);
    }
    R(c,-12,-15,24,4,gold); R(c,-15,-11,30,3,PAL.g2);
    R(c,-10,-7,20,11,PAL.k);
    for (const d of [-1,1]) {
      R(c,d*5-2,-4,4,5,'#9effda'); R(c,d*13-2,4,5,6,gold);
    }
    disc(c,0,8,4,gold); R(c,-1,6,3,5,PAL.k);
    c.restore();
  }
  return {
    name:'tollkeeper', rooms:['GOLDEN COURT'],
    sizes:{tollkeeper:{w:26,h:30},seal:{w:18,h:18}},
    hazards:{
      tollkeeper:{draw, weight:2, tick(game,h) {
        if (game.nearing(h.x0)) game.teach('tollkeeper','TOLLKEEPER','PASS OPPOSITE OR CROSS BEHIND FOR TWO DAISIES');
      }},
      seal:{draw:drawSeal},
    },
    patterns:{tollgate:{feel:'timing', min:0.18, weight:()=>1.4, build(b) {
      b.open(); b.gap(0.62);
      const side=b.side(), keeper=new Enemy('tollkeeper',b.cx,b.mid+side*36,side,null);
      b.seg.hazards.push(keeper,new Seal(keeper,b.v,0),new Seal(keeper,b.v,Math.PI));
      b.gap(0.63);
      const prize=new Blossom(b.cx,side>0 ? b.floorY-20 : b.ceilY+20,1);
      prize.value=2;
      b.seg.prize=prize;
      b.seg.hazards.push(prize);
      b.gap(0.4);
    }}},
  };
});
