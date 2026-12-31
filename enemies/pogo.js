/* POGO: hops along the way you are going, but slower, so you catch him up and have to get past.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { CONFIG, PAL, clamp, Enemy, R, spriteFrom, doubled, outlined } = kit;

  const PACE = 0.5;                               // his speed, next to the runner's own
  const AHEAD = 480;                              // he sets off this far in front: just past the right edge of the widest screen
  const HOP = 0.95;                               // seconds for one hop
  const HIGH = 132;                               // px. At the top there is only room under him, and at the bottom only over him

  class Pogo extends Enemy {
    /** The runner draws level with him at `x`. He never goes past `stop`. */
    constructor(x, y, side, v, phase, stop) {
      super('pogo', x, y, side, null);
      this.hop = v * HOP; this.turn = phase; this.stop = stop;
      this.amp = AHEAD;
      this.roams = true;
      this.place(-1e6);
    }
    place(px) {
      if (!this.hop) return;                      // still being made
      const at = px / this.hop + this.turn;
      this.hops = Math.floor(at);
      this.u = at - this.hops;                    // 0 to 1 through this hop
      this.cx = Math.min(this.stop, this.x0 + (px - this.x0) * PACE);
      this.gone = this.x0 - px > AHEAD / (1 - PACE);
      this.cy = this.y0 - this.side * HIGH * 4 * this.u * (1 - this.u);
      this.bx = this.cx - this.bw / 2;
      this.by = this.gone ? -999 : this.cy - this.bh / 2;
    }
  }

  const SHAPE = [
    '....KKKKK....', '...KpppppK...', '..KpppPPppK..', '..KKKKKKKKKK.', '..KssKWsKWK..', '..KsssssssK..', '...KssKKKK...',
    '..KKbbbbKKK..', '.KbbbbbbbssK.', '.KbbbbbbKKK..', '..KddddddK...', '..KdKKKddK...', '..KKK.KKKK...'];
  const COLOURS = { p: '#d8a030', P: '#fff0a8', s: '#f0c8a0', b: '#4a6ac8', d: '#2a3a80', W: '#ffffff' };

  function draw(view, h, x, t) {
    if (h.gone) return;
    const c = view.ctx, up = h.side < 0 ? -1 : 1, s = view.art.pogo, low = Math.min(h.u, 1 - h.u), squash = clamp(1 - low / 0.09, 0, 1);
    const ground = h.y0 + up * h.bh / 2, high = Math.abs(h.cy - h.y0);
    const w = Math.round(12 - high / HIGH * 7);   // a mark on the walkway, to show where he will come down
    c.globalAlpha = 0.5; view.rect(x - w, up > 0 ? ground - 2 : ground, w * 2, 2, PAL.g3); c.globalAlpha = 1;
    c.save();
    c.translate(view.snap(x), view.snap(h.cy + up * h.bh / 2));
    c.scale(1, up);
    const seat = Math.round(16 - squash * 8);      // the spring gives as he lands
    R(c, -2, -seat - 24, 5, seat + 24, PAL.k); R(c, -1, -seat - 24, 3, seat + 23, PAL.s3);
    for (let i = 0; i < 4; i++) { const y = -2 - Math.round(i * (seat - 4) / 4); R(c, -5, y - 1, 11, 2, i % 2 ? PAL.s2 : PAL.s4); }
    c.drawImage(s, -(s.width >> 1), -seat - s.height + 2);
    R(c, 3, -seat - 15, 9, 3, PAL.k); R(c, 4, -seat - 14, 7, 1, PAL.s4);      // the handle he hangs on to
    c.restore();
  }

  function tick(game, h) {
    const p = game.player;
    h.place(p.x);
    if (h.gone || h.cx < p.x - 200) return;
    if (h.cx - p.x < 300 && h.cx > p.x) game.teach('pogo', 'POGO', 'GO UNDER WHEN HE IS UP, OVER WHEN HE IS DOWN');
    if (h.hops === h.was) return;
    if (h.was !== undefined) {
      game.audio.play('boing');
      for (let i = 0; i < 5; i++) game.particles.add(h.cx - 6 + i * 3, h.y0 + h.side * h.bh / 2, (i - 2) * 24, -h.side * 20, 0.25, 2, PAL.rail, 0);
    }
    h.was = h.hops;
  }

  return {
    name: 'pogo',
    rooms: ['SUNSET GALLERY'],
    sizes: { pogo: { w: 20, h: 40 } },
    hazards: { pogo: { draw, tick, weight: 2 } },
    sprites: () => ({ pogo: outlined(spriteFrom(doubled(SHAPE), COLOURS), '#ffe0a0') }),
    sounds: { boing(T) { T(150, 420, 0.13, 'triangle', 0.09); T(420, 260, 0.1, 'sine', 0.05, 0.1); } },
    build: {
      pogo(side, stop) {
        const t = Enemy.TYPES.pogo, y = side > 0 ? this.floorY - t.h / 2 : this.ceilY + t.h / 2;
        this.seg.hazards.push(new Pogo(this.cx, y, side, this.v, this.rng.next(), stop));
      },
    },
    patterns: {
      // Someone going your way.
      pogos: {
        feel: 'reading',
        min: 0.08, weight: () => 1.3,
        build(b, paired = false) {
          b.open();
          const r = b.rng, side = b.side(), from = b.cx, two = !b.intro && b.d > (paired ? 0.7 : 0.35) && r.chance(0.45), second = b.v * b.beat * 1.7;
          const level = from + AHEAD, stop = level + (two ? second : 0) + b.v * 0.35;
          // Something to do while he is still ahead, on the side he is not on.
          if (!b.intro && r.chance(0.85)) { const n = r.int(2, 5); b.spikesAt(-side, Math.round(from + AHEAD * r.range(0.4, 0.55)), side > 0 ? b.ceilY : b.floorY, n); }
          b.perch(level - r.int(110, 150), b.mid);
          // And a spring pad to play with first. He hops along here himself before you do, so it has to be something flat.
          if (!b.intro) { b.advance(r.int(24, 60)); b.spring(r.chance(0.5) ? side : -side); }
          b.cx = level;
          b.pogo(side, stop);
          if (two) { b.advance(second); b.pogo(-side, stop); }
          b.gap(0.35); b.advance(14);
        },
      },
    },
  };
});
