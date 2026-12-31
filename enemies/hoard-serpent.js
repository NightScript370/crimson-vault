/* HOARD SERPENT: swims through the walkways towards you. Its head, coils and tail rear up out of the floor and the ceiling in turn.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { PAL, clamp, Enemy, R, makeCanvas, disc, spriteFrom, doubled } = kit;

  const DRIFT = 0.3;                              // how fast it comes at you, next to the runner's own speed
  const RISE = 330, UP = 210;                     // px ahead of the runner at which a coil begins to rise, and is all the way up

  /** One piece of it above the walkway. All of them move as one, so they always keep their distance. */
  class Coil extends Enemy {
    /** It is at `x` as the runner gets there. `part`: 0 the head, 1 a coil, 2 the tail. */
    constructor(x, ground, side, tall, part) {
      super('serpent', x, ground - side * 20, side, null);
      this.ground = ground; this.reach = tall; this.part = part;
      this.bw = [34, 54, 20][part];
      this.amp = 60;
      this.roams = true;
      this.place(-1e6);
    }
    place(px) {
      if (!this.reach) return;                    // still being made
      this.up = clamp((RISE - (this.x0 - px)) / (RISE - UP), 0, 1);
      this.up *= 2 - this.up;                     // quick at first, then easing
      this.cx = this.x0 + (this.x0 - px) * DRIFT;
      this.bh = Math.max(1, this.reach * this.up);
      this.cy = this.ground - this.side * this.bh / 2;
      this.bx = this.cx - this.bw / 2;
      this.by = this.up ? this.cy - this.bh / 2 : -999;
    }
  }

  const HEAD = [
    '.....KKKKKK.....', '..KKKrrrrrrKK...', '.KwwwwrrrrrrrK..', 'KwwKKwwrrrrrrrK.', 'KwwKYwwwwwrrrrK.',
    'KKFKFKKwwwwrrrK.', '.KmmmmmKwwwwrK..', '.KFKFKwwwwwwK...', '..KKwwwwwwwK....', '....KKKKKKK.....'];
  const COLOURS = { r: '#b03044', w: '#e4d4b8', m: '#5c0c1c', F: '#ffffff', Y: '#ff4a3a' };
  /** One round scale of its body: bone, with a red back. */
  function scale(red) {
    const cv = makeCanvas(21, 21), c = cv.getContext('2d');
    disc(c, 10, 10, 9, PAL.k); disc(c, 10, 10, 8, red ? '#8c2234' : '#a89478'); disc(c, 10, 9, 6, red ? '#b03044' : '#e4d4b8'); R(c, 7, 5, 4, 2, red ? '#dc6474' : '#fff8e8');
    return cv;
  }

  function draw(view, h, x, t) {
    if (!h.up) return;
    const c = view.ctx, up = h.side < 0 ? -1 : 1, tall = h.reach * h.up, A = view.art, flow = t * 1.6 % 1;
    c.save();
    c.beginPath(); c.rect(x - 60, up > 0 ? h.ground - 200 : h.ground, 120, 200); c.clip();      // the rest of it is inside the walkway
    c.translate(view.snap(x), view.snap(h.ground)); c.scale(1, up);
    const ball = (i, bx, by) => c.drawImage(A.serpent[i % 3 ? 0 : 1], Math.round(bx) - 10, Math.round(by) - 10);
    if (h.part === 1) {                           // over and down again, its scales running along it towards the head. It carries on out of sight at both ends, so they never pop in
      for (let i = -3; i < 17; i++) { const a = (i + flow * 3) / 15 * Math.PI; ball(i, Math.cos(a) * 24, 8 - Math.sin(a) * (tall - 2)); }
    } else if (h.part === 0) {
      const n = Math.ceil(tall / 9);
      for (let i = 0; i < n; i++) { const k = i / n; ball(i, 12 - k * 6 + Math.sin(k * 5 + t * 4) * 4 * k, 6 - i * 9); }
      c.drawImage(A.serpentHead, -20, -Math.round(tall) - 1 + Math.floor(t * 4) % 2);
    } else {
      const n = 6;
      for (let i = 0; i < n; i++) { const k = i / n, s = 1 - k * 0.65, d = 21 * s; c.drawImage(A.serpent[i % 3 ? 0 : 1], Math.round(Math.sin(k * 3 + t * 6) * 6 * k - d / 2), Math.round(4 - k * tall - d / 2), Math.round(d), Math.round(d)); }
    }
    c.restore();
    for (let i = -3; i <= 3; i++) { const k = 2 + (i * i * 7 + 5) % 3; view.rect(x + i * 9 - 3, up > 0 ? h.ground - k : h.ground, 7, k, i % 2 ? '#5e4822' : '#84683a'); }      // loose coins where it breaks through
  }

  function tick(game, h) {
    const p = game.player;
    h.place(p.x);
    if (!h.up || h.risen || p.x > h.x0) return;
    h.risen = true;
    game.audio.play('hoard');
    game.particles.burst(h.cx, h.ground - h.side * 4, 10, 120, ['#84683a', '#c8a860', PAL.s4], 0.5, 2, 200);
    game.teach('hoard-serpent', 'HOARD SERPENT', 'WEAVE BETWEEN ITS COILS');
  }

  return {
    name: 'hoard-serpent',
    rooms: ['GOLDEN COURT'],
    sizes: { serpent: { w: 54, h: 40 } },
    hazards: { serpent: { draw, tick, weight: 1.5 } },
    sprites: () => ({ serpent: [scale(false), scale(true)], serpentHead: spriteFrom(doubled(HEAD), COLOURS) }),
    sounds: { hoard(T, N) { N(5200, 2600, 0.16, 0.06, 'bandpass'); for (let i = 0; i < 4; i++) T(1500 + i * 260, 1300 + i * 200, 0.05, 'triangle', 0.03, i * 0.04); } },
    build: {
      serpent(side, tall, part) {
        const w = [34, 54, 20][part];
        this.advance(w / 2);
        this.seg.hazards.push(new Coil(this.cx, side > 0 ? this.floorY : this.ceilY, side, tall, part));
        this.perch(this.cx, (side > 0 ? this.floorY : this.ceilY) - side * (tall + 26));
        this.advance(w / 2);
      },
    },
    patterns: {
      // Head first, then its coils, then the tail: mostly on the other side each time.
      serpents: {
        feel: 'reading',
        min: 0.2, weight: () => 0.7,
        build(b) {
          const r = b.rng, coils = b.intro ? 1 : r.int(1, 2 + Math.round(b.d * 2));
          let side = b.side();
          b.widen(171); b.gap(b.beat * 0.2);
          if (!b.intro) b.spring(-side);      // something to play with while it comes up
          b.gap(b.beat * 0.7);
          b.serpent(side, r.int(66, 80), 0);
          for (let i = 0; i <= coils; i++) {
            side = b.turn(side, 0.85);
            b.gap(b.beat * r.range(0.85, 1.05));
            if (i < coils) b.serpent(side, r.int(62, 84), 1); else b.serpent(side, 44, 2);
          }
          b.gap(0.35);                            // solid ground for the tail to come up through
        },
      },
    },
  };
});
