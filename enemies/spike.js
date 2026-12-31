/* SPIKE: stands still and throws spiked balls that fall his way up, then roll along his walkway at you.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { CONFIG, PAL, clamp, Enemy, disc, R, makeCanvas, spriteFrom, doubled, outlined } = kit;

  const LIFT = 34;                                // how high over his feet he holds a ball, to its middle
  const WIND = 0.55;                              // seconds he holds it up for before he throws

  /** One ball. It meets the runner `ahead` px before Spike, and is gone once it reaches `stop`. */
  class SpikeBall extends Enemy {
    constructor(spike, ahead, v, stop) {
      super('spikeball', spike.x0, spike.y0 + spike.side * (spike.bh - 18) / 2, spike.side, null);
      this.k = Math.min(1, 300 / v);              // rolling speed, next to the runner's own
      this.wind = v * WIND;
      this.thrown = this.x0 - ahead - ahead / this.k;      // where the runner is when he lets go
      this.stop = stop;
      this.amp = Math.max(0, this.x0 - stop);
      this.place(-1e6);
    }
    place(px) {
      if (!this.k) return;                        // still being made
      const run = Math.max(0, px - this.thrown), far = run * this.k, drop = clamp(run / 60, 0, 1);
      this.held = run === 0;
      this.shown = px > this.thrown - this.wind;
      this.cx = this.x0 - far;
      this.cy = this.y0 - this.side * (LIFT - 9) * (1 - drop * drop);
      this.gone = !this.shown || this.cx < this.stop;
      this.bx = this.cx - this.bw / 2;
      this.by = this.gone ? -999 : this.cy - this.bh / 2;
    }
  }

  const SHAPE = [
    '..K........K..', '.KYK.KKKK.KYK.', '.KYYKmmmmKYYK.', '..KKmmmmmmKK..', '..KmmmmmmmmK..', '..KWWmmWWmmK..', '..KWKmmWKmmK..',
    '..KmmmmmmmdK..', '..KFKFKFmmdK..', '..KKKKKKmmdK..', '.KmKLLLLKddmK.', '.KmKLLLLLdKmK.', '..KKLLLLddKK..', '.KmmmKKKmmmmK.', '.KKKKK..KKKKK.'];
  const COLOURS = { m: '#4a9a6a', d: '#28604a', L: '#f0dca0', Y: '#f0c860' };

  function ballSprite() {
    const cv = makeCanvas(24, 24), c = cv.getContext('2d');
    for (let i = 0; i < 8; i++) for (const [r, col] of [[11, PAL.s4], [9, PAL.s3]]) { const a = i / 8 * Math.PI * 2; c.fillStyle = col; c.fillRect(Math.round(12 + Math.cos(a) * r) - 1, Math.round(12 + Math.sin(a) * r) - 1, 2, 2); }
    disc(c, 12, 12, 8, PAL.k); disc(c, 12, 12, 7, PAL.s2); disc(c, 11, 10, 4, PAL.s3);
    return outlined(cv, PAL.k);
  }

  function draw(view, h, x, t) {
    const flat = h.squashed && t - h.squashed < 0.5, c = view.ctx, img = view.art.spike;
    if (h.squashed && !flat) return;
    c.save();
    c.translate(view.snap(x), view.snap(h.cy + h.side * (h.bh / 2 + 1)));
    c.scale(1, (h.side < 0 ? -1 : 1) * (flat ? 0.35 : 1));
    c.drawImage(img, -(img.width >> 1), -img.height - (h.arms ? Math.floor(t * 12) % 2 : 0));
    if (h.arms && !flat) for (const s of [-1, 1]) { R(c, s * 11 - 3, -30, 6, 16, PAL.k); R(c, s * 11 - 2, -29, 4, 14, COLOURS.m); }      // a ball held up high
    c.restore();
  }
  function drawBall(view, h, x, t) {
    if (h.gone) return;
    const c = view.ctx, s = view.art.spikeball;
    c.save();
    c.translate(view.snap(x), view.snap(h.cy));
    c.rotate(h.held ? 0 : -Math.floor((h.x0 - h.cx) / 9) * Math.PI / 8);
    c.drawImage(s, -(s.width >> 1), -(s.height >> 1));
    c.restore();
  }

  function tick(game, h, sprung) {
    if (game.nearing(h.x0)) game.teach('spike', 'SPIKE', 'DODGE THE SPIKED BALLS, THEN LAND ON HIM');
    h.arms = h.balls.some(b => b.shown && b.held);
    const p = game.player;
    if (!sprung || Math.abs(h.cx - p.x) > 26 || Math.abs(h.cy - p.y) > 40) return;
    h.taken = true; h.squashed = game.clock;
    for (const b of h.balls) if (b.held) b.taken = true;
    game.onBounce(h);
  }
  function tickBall(game, h) {
    h.place(game.player.x);
    if (h.held || h.heard) return;
    h.heard = true;
    if (!h.gone) game.audio.play('hurl');
  }

  return {
    name: 'spike',
    rooms: ['GLASSHOUSE'],
    sizes: { spike: { w: 24, h: 28 }, spikeball: { w: 16, h: 18 } },
    hazards: { spikeball: { draw: drawBall, tick: tickBall }, spike: { draw, tick, weight: 2 } },
    sprites: () => ({ spike: outlined(spriteFrom(doubled(SHAPE), COLOURS), '#c8f0b0'), spikeball: ballSprite() }),
    sounds: { hurl(T, N) { T(300, 110, 0.14, 'square', 0.05); N(900, 300, 0.12, 0.12); } },
    build: {
      /** Spike on a walkway. Each of `aheads` is how far in front of him, in px, one of his balls meets the runner. */
      spike(side, aheads, stop) {
        const t = Enemy.TYPES.spike, y = side > 0 ? this.floorY - t.h / 2 : this.ceilY + t.h / 2, h = new Enemy('spike', this.cx, y, side, null);
        h.bounce = true; h.shaved = true;
        h.balls = aheads.map(a => new SpikeBall(h, a, this.v, stop));
        this.seg.hazards.push(h, ...h.balls);
        this.perch(this.cx, y - side * 66);
      },
    },
    patterns: {
      // Off his walkway for each ball, and back on it for whatever is waiting on the other side.
      spikes_thrown: {
        feel: 'timing',
        min: 0.05, weight: () => 1.4,
        build(b) {
          b.widen(156);
          const r = b.rng, side = b.side(), start = b.cx + 14, step = b.v * b.beat, n = !b.intro && b.d > 0.2 && r.chance(0.6) ? 2 : 1, aheads = [];
          b.gap(0.2);
          for (let i = 0; i < n; i++) {
            if (i || !b.intro && b.d > 0.12 && r.chance(0.7)) {
              const w = r.int(2, 4);
              b.advance(step * r.range(0.75, 0.95));
              b.spikesAt(-side, Math.round(b.cx - w * CONFIG.SPIKE_W / 2), side > 0 ? b.ceilY : b.floorY, w);
            }
            b.advance(step * r.range(0.75, 0.95));
            aheads.push(b.cx);
          }
          b.advance(Math.min(step * r.range(0.7, 0.85), 150));        // the last throw should be seen
          b.spike(side, aheads.map(x => b.cx - x), start);
          b.advance(20);
        },
      },
    },
  };
});
