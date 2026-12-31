// A clockwork sentry. Only the armoured bob hurts.
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { Enemy, PAL, disc, R } = kit;
  const ARC = 1.37;
  class Pendulum extends Enemy {
    constructor(b) {
      super('pendulum', b.cx, b.ceilY + 4, 0, null);
      this.amp = b.H - 22;
      this.period = b.v * (3.3 - 0.65 * b.d);
      // Time the low point or the end of the arc to meet the preferred walkway.
      const high = Math.PI / 2 - 2 * Math.PI * this.amp * Math.sin(ARC) / this.period;
      this.phase = b.intro || b.side() > 0 ? Math.PI : b.rng.pick([high, -high]);
      this.roams = true;
    }
    place(px) {
      const a = ARC * Math.sin((px - this.x0) * 2 * Math.PI / this.period + this.phase);
      this.cx = this.x0 + this.amp * Math.sin(a);
      this.cy = this.y0 + this.amp * Math.cos(a);
      this.bx = this.cx - 14; this.by = this.cy - 14;
    }
  }

  function draw(view, h, x) {
    const c = view.ctx, pivot = h.x0 - view.cam;
    for (let i = -20; i <= 20; i++) {
      const a = i * ARC / 20;
      view.rect(pivot + h.amp * Math.sin(a), h.y0 + h.amp * Math.cos(a), 2, 2, PAL.s3);
    }
    for (let i = 0; i < h.amp; i += 6) {
      const t = i / h.amp, u = pivot + (x - pivot) * t, v = h.y0 + (h.cy - h.y0) * t;
      view.rect(u - 2,v - 2,5,5,PAL.k); view.rect(u - 1,v - 1,3,3,i % 12 ? PAL.s2 : PAL.s3);
    }
    disc(c, Math.round(pivot), h.y0, 6, PAL.g2);
    c.save(); c.translate(view.snap(x), view.snap(h.cy));
    for (const [r, col] of [[17,PAL.k],[16,PAL.s4],[14,PAL.s1],[12,'#874626'],[10,PAL.g2]]) disc(c,0,0,r,col);
    R(c,-12,-5,24,10,PAL.k);
    for (const s of [-1,1]) {
      R(c,s*6-2,-3,4,6,'#ff5a38'); R(c,s*6-1,-2,2,3,'#fff6ad');
      R(c,s*6-3,7,5,2,PAL.g4);
    }
    R(c,-2,-14,4,8,PAL.g4); R(c,-1,6,2,6,PAL.k);
    c.restore();
  }
  return {
    name: 'pendulum', rooms: ['TIMBER PASSAGE'],
    sizes: { pendulum: { w:28, h:28 } },
    hazards: { pendulum: { draw, weight:2, tick(game,h) {
      if (game.nearing(h.x0)) game.teach('pendulum','PENDULUM','PASS THROUGH THE CHAIN. DODGE THE WEIGHT');
    } } },
    patterns: { pendulums: { feel:'reading', min:0.14, weight:()=>1.5, build(b) {
      b.open(); b.advance(b.H);
      b.seg.hazards.push(new Pendulum(b));
      b.perch(b.cx,b.mid);
      b.advance(b.H);
    } } },
  };
});
