/* FLYTRAP: opens nearly right across the corridor, and snaps shut again, to a steady beat. Shut, it can be landed on.
   Whichever it is, the other side of the corridor is always clear. What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { HW, PAL, lerp, Enemy } = kit;

  const LANE = 48;                                // px left free on the far side of an open one
  const SETTLED = 0.55;                           // seconds it has been open or shut already, at the least, as the runner gets to it
  /** Its beat, as fractions of it: open until SNAP, shut from SHUT, and opening up again from WAKE. */
  const BEAT = { SNAP: 0.42, SHUT: 0.47, WAKE: 0.86 };

  class Flytrap extends Enemy {
    /** `ground` is the walkway it grows on, and `open` how tall it stands with its jaws apart. */
    constructor(x, ground, side, open, period, phase) {
      super('flytrap', x, ground - side * Enemy.TYPES.flytrap.h / 2, side, null);
      this.ground = ground; this.open = open; this.low = this.bh;
      this.period = period; this.phase = phase;
      this.tall = this.roams = true;              // no loose platform may get in the way of seeing it, or of leaving its side
      this.place(-1e6);
    }
    place(px) {
      if (!this.open) return;                     // still being made
      const at = px / this.period + this.phase, u = this.u = at - Math.floor(at);
      this.beat = Math.floor(at);
      const k = u < BEAT.SNAP ? 1 : u < BEAT.SHUT ? 1 - (u - BEAT.SNAP) / (BEAT.SHUT - BEAT.SNAP) : u < BEAT.WAKE ? 0 : (u - BEAT.WAKE) / (1 - BEAT.WAKE);
      this.bounce = k === 0;
      this.bh = lerp(this.low, this.open, k);
      this.cy = this.ground - this.side * this.bh / 2;
      this.cx = this.x0; this.bx = this.x0 - this.bw / 2; this.by = this.cy - this.bh / 2;
    }
  }

  const SKIN = '#b8e068', SKIN2 = '#5c9438', MOUTH = '#a81c48', MOUTH2 = '#6c1030', TOOTH = '#fff4d8';

  function draw(view, h, x, t) {
    const up = h.side < 0 ? -1 : 1, flat = h.squashed !== undefined, c = view.ctx;
    const row = (dx, o, w, k, col) => view.rect(x + dx, up > 0 ? h.ground - o - k : h.ground + o, w, k, col);      // o: up from its roots
    for (const s of [-1, 1]) { row(s > 0 ? 6 : -20, 0, 14, 4, PAL.k); row(s > 0 ? 6 : -19, 1, 13, 2, SKIN2); }      // leaves along the ground
    if (h.bounce || flat) {                       // a fat bud, pink on top like everything else that is good to land on
      const stir = !flat && h.u > BEAT.WAKE - 0.1 ? Math.floor(t * 40) % 2 : 0, top = (flat ? 12 : 30) + stir * 2, o = 4;      // it stirs before it opens
      row(-14, o, 28, top - 6, PAL.k); row(-16, o + 3, 32, top - 11, PAL.k); row(-10, o, 20, top - 4, PAL.k);
      row(-13, o + 1, 26, top - 8, SKIN2); row(-15, o + 4, 30, Math.max(1, top - 14), SKIN);
      row(-13, top - 6, 26, 3, PAL.f1); row(-9, top - 3, 18, 2, PAL.f2);
      if (!flat) for (let i = 0; i < 6; i++) { row(-1 + (i % 2 ? -4 : 1), o + 2 + i * 3, 5, 2, TOOTH); row(-1, o + 1 + i * 3, 2, 3, MOUTH2); }
      return;
    }
    // Two long jaws, apart, with teeth all the way up the inside. They tremble just before they shut.
    const H = Math.round(h.bh), shake = h.u > BEAT.SNAP - 0.1 && h.u < BEAT.SNAP ? Math.floor(t * 40) % 2 * 2 - 1 : 0;
    for (let y = 0; y < H; y += 3) {
      const k = y / H, half = Math.round(6 + 10 * Math.sin(Math.min(1, k * 1.5) * Math.PI / 2)), n = Math.min(3, H - y), sway = Math.round(Math.sin(t * 2 + k * 3) * k) + (k > 0.3 ? shake : 0);
      row(sway - half - 1, y, half * 2 + 2, n, PAL.k);
      row(sway - half, y, half * 2, n, k < 0.12 ? SKIN2 : MOUTH2);
      if (k < 0.12) continue;
      row(sway - half + 5, y, half * 2 - 10, n, y % 12 < 6 ? MOUTH : MOUTH2);
      for (const s of [-1, 1]) { row(sway + (s > 0 ? half - 4 : -half), y, 4, n, SKIN); row(sway + (s > 0 ? half - 5 : -half + 4), y, 1, n, SKIN2); }
      if (y % 12 === 3) row(sway - half + 4, y, 6, 2, TOOTH);
      if (y % 12 === 9) row(sway + half - 10, y, 6, 2, TOOTH);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) row(s * (15 - i * 5) - 1 + shake, H, 2, 4 - i, TOOTH);
  }

  // Forecast the jaws at contact, even on a screen too narrow to see the plant.
  // Follow the bud inward until the jaws are tall enough to speak for themselves.
  function overlay(view, h, t) {
    const px = view.cam + view.playerX, x = h.x0 - view.cam;
    if (!h.danger || px < h.warnFrom || px >= h.x0 || (x < view.W - 18 && h.bh >= h.open - 1)) return;
    const cx = Math.min(view.W - 16, x), cy = h.ground - h.side * 46;
    const box = (dx, dy, w, height, color) => view.rect(cx + dx, cy + dy, w, height, color);
    for (let y = -10; y <= 10; y++) {
      const w = 11 - Math.abs(y);
      box(-w, y, 2*w+1, 1, PAL.k);
      if (w > 2) box(2-w, y, 2*w-3, 1, Math.floor(t*6)%2 ? MOUTH : '#e04642');
    }
    box(-1,-5,3,7,TOOTH); box(-1,4,3,2,TOOTH);
    for (let i = 0; i < 3; i++) box(-4+i, (13+i)*h.side, 9-2*i, 1, TOOTH);
  }

  function tick(game, h, sprung) {
    const p = game.player;
    h.place(p.x);
    if (game.nearing(h.x0)) game.teach('flytrap', 'FLYTRAP', 'THE OTHER SIDE IS ALWAYS CLEAR. SHUT: BOUNCE ON IT');
    if (h.bounce && h.u < BEAT.SHUT + 0.1 && h.snaps !== h.beat && Math.abs(h.x0 - p.x) < 420) { h.snaps = h.beat; game.audio.play('flytrap'); }
    if (!sprung || !h.bounce || Math.abs(h.cx - p.x) > 28 || Math.abs(h.cy - p.y) > 38) return;
    h.taken = true; h.squashed = game.clock;
    game.onBounce(h);
  }

  return {
    name: 'flytrap',
    rooms: ['GLASSHOUSE'],
    sizes: { flytrap: { w: 30, h: 30 } },
    hazards: { flytrap: { draw, tick, overlay, weight: 2 } },
    sounds: { flytrap(T, N) { N(2600, 500, 0.07, 0.16, 'bandpass'); T(240, 90, 0.09, 'square', 0.05); } },
    build: {
      /** One that is plainly either shut or open for as long as the runner is passing. */
      flytrap(side, shut) {
        const t = Enemy.TYPES.flytrap, r = this.rng, period = this.v * lerp(2.3, 2.05, this.d), x = this.cx + t.w / 2;
        const pass = (t.w + HW * 2) / period, spare = 0.08 * this.v / period;
        const since = Math.min(SETTLED * this.v / period, (shut ? BEAT.WAKE - BEAT.SHUT : BEAT.SNAP) - pass - spare);
        const at = shut ? r.range(BEAT.SHUT + since, BEAT.WAKE - pass - spare) : r.range(since, BEAT.SNAP - pass - spare);
        const h = new Flytrap(x, side > 0 ? this.floorY : this.ceilY, side, this.H - LANE, period, 1 + at - ((x - t.w / 2 - HW) / period) % 1);
        h.danger = !shut;
        h.warnFrom = x - t.w / 2 - HW - this.v * 1.12;
        if (shut) this.perch(x + this.v * 0.25, h.ground - side * 100);
        this.seg.hazards.push(h);
        this.advance(t.w);
      },
    },
    patterns: {
      // Now on one side, now on the other. Never put anything across from one: from afar nobody can tell if it will be shut.
      flytraps: {
        feel: 'timing',
        min: 0.08, weight: () => 2,
        build(b) {
          b.widen(156); b.gap(b.beat * 0.5);
          const r = b.rng, n = b.intro ? 1 : r.int(1, 2 + Math.round(b.d * 1.6));
          let side = b.side(), shut = !b.intro && r.chance(0.5);
          for (let i = 0; i < n; i++) {
            if (i) b.gap(b.beat * r.range(0.9, 1.15));
            b.flytrap(side, shut);
            side = b.turn(side, 0.7); shut = r.chance(0.65) ? !shut : shut;
          }
          b.gap(0.2);
        },
      },
    },
  };
});
