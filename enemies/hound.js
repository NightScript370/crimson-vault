/* HOUND: charges up from behind along one walkway, then skids to a stop ahead and stands there panting.
   On trial: it only turns up when the page is opened with ?try=hound. What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { CONFIG, PAL, Enemy, spriteFrom, doubled, outlined } = kit;

  const FAST = 1.8, WARN = 1.3;                   // speed next to the runner's own, and seconds of growling before it draws level

  class Hound extends Enemy {
    /** It draws level with the runner at `x`, and stops `skid` px further on. */
    constructor(x, y, side, skid, v, from) {
      super('hound', x, y, side, null);
      this.skid = skid; this.warn = v * WARN; this.from = from;
      this.amp = Math.max(skid, x - from);
      this.place(-1e6);
    }
    place(px) {
      if (!this.skid) return;                     // still being made
      const far = (px - this.x0) * FAST;
      this.cx = this.x0 + Math.min(this.skid, far);
      this.stopped = far >= this.skid;
      this.bounce = this.stopped;                 // worn out, it can be landed on
      this.growling = px > this.x0 - this.warn && px < this.x0;
      this.gone = this.cx < this.from;
      this.cy = this.y0;
      this.bx = this.cx - this.bw / 2; this.by = this.gone ? -999 : this.cy - this.bh / 2;
    }
  }

  const BODY = [
    '...........KK.KK..', '..........KrrKrK..', 'K.........KrrrrrK.', 'KK....KKKKKrrWKrKK', '.KKKKKrrrrrrrrrrrK',
    '..KrrrrrrrrrrrFKFK', '..KrrrrrrrrrddKKK.', '..KrrddddrrrdK....'];
  const LEGS = [['.KrK..KrK.KrK.KrK.', '.KK...KK...KK..KK.'], ['..KrKKrK..KrKKrK..', '...KKKK....KKKK...'], ['..KrK.KrK.KrKKrK..', '..KKK.KKK.KKKKKK..']];
  const COLOURS = { r: '#8a2a3a', d: '#4a1020', W: '#fff0a8', F: '#e8e0e4' };

  function draw(view, h, x, t) {
    if (h.gone || h.squashed && t - h.squashed > 0.4) return;
    const c = view.ctx, up = h.side < 0 ? -1 : 1, s = view.art.hound[h.stopped ? 2 : Math.floor(t * 14) % 2];
    if (!h.stopped) for (let i = 0; i < 5; i++) view.rect(x - 24 - (i * 9 + Math.floor(t * 40)) % 40, h.cy + up * (10 - i * 3), 10 - i, 1, i % 2 ? PAL.s3 : PAL.p1);
    c.save();
    c.translate(view.snap(x), view.snap(h.cy + up * (h.bh / 2 + 1)));
    c.scale(h.stopped ? -1 : 1, up * (h.squashed ? 0.4 : 1));
    c.drawImage(s, -(s.width >> 1), -s.height + (h.stopped ? Math.floor(t * 5) % 2 : 0));
    c.restore();
  }

  function tick(game, h, sprung) {
    const p = game.player;
    h.place(p.x);
    if (h.growling && !h.heard) { h.heard = true; game.audio.play('growl'); game.teach('hound', 'HOUND', 'BEHIND YOU! LET IT PASS'); }
    if (h.stopped && !h.skidded) {
      h.skidded = true; game.audio.play('skid');
      game.particles.burst(h.cx + 10, h.cy + h.side * 8, 12, 110, [PAL.s3, PAL.rail, PAL.s4], 0.4, 3, 100);
    }
    if (!sprung || !h.stopped || Math.abs(h.cx - p.x) > 30 || Math.abs(h.cy - p.y) > 36) return;
    h.taken = true; h.squashed = game.clock;
    game.onBounce(h);
  }

  /** The warning: a pair of eyes and a glow at the left edge, on the walkway it is about to use. */
  function overlay(view, h, t) {
    if (!h.growling || !h.gone && h.cx > view.cam + 6) return;
    const on = Math.floor(t * 12) % 2;
    for (let i = 0; i < 6; i++) { view.ctx.globalAlpha = (on ? 0.6 : 0.35) * (1 - i / 6); view.rect(i * 5, h.y0 - 16, 5, 32, '#ff3a4a'); }
    view.ctx.globalAlpha = 1;
    for (const e of [5, 13]) view.rect(e, h.y0 - h.side * 5 - 2, 5, 3, on ? PAL.g4 : PAL.g3);
  }

  return {
    name: 'hound',
    trial: true,
    sizes: { hound: { w: 34, h: 20 } },
    hazards: { hound: { draw, tick, overlay, weight: 2 } },
    sprites: () => ({ hound: LEGS.map(l => outlined(spriteFrom(doubled(BODY.concat(l)), COLOURS), '#ff9aa8')) }),
    sounds: {
      growl(T, N) { T(95, 60, 0.5, 'sawtooth', 0.09); T(70, 110, 0.3, 'square', 0.04, 0.15); N(500, 200, 0.4, 0.12, 'lowpass'); },
      skid(T, N) { N(3000, 700, 0.25, 0.14); },
    },
    build: {
      hound(side, skid, from) {
        const t = Enemy.TYPES.hound;
        this.seg.hazards.push(new Hound(this.cx, side > 0 ? this.floorY - t.h / 2 : this.ceilY + t.h / 2, side, skid, this.v, from));
      },
    },
    patterns: {
      // Out of its way, back behind it, and then over it.
      hounds: {
        feel: 'reading', rooms: ['TIMBER PASSAGE'],
        min: 0.51, weight: () => 1.1,
        build(b) {
          b.widen();
          const from = b.cx + 20, side = b.side();
          b.gap(1.15);
          const skid = b.v * b.beat * 1.9;
          b.hound(side, skid, from);
          b.advance(skid * 0.5);
          b.spikesAt(-side, Math.round(b.cx), side > 0 ? b.ceilY : b.floorY, b.rng.int(2, 3));
          b.advance(skid * 0.5 + 22);
        },
      },
    },
  };
});
