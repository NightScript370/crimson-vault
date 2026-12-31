/* PUFFCAP: walks a walkway, or floats. Made to be landed on: any other touch hurts.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { CONFIG, PAL, clamp, Enemy } = kit;

  /** Pink, plump and pleased to be landed on. */
  function draw(view, h, x, t) {
    const up = h.side < 0 ? -1 : 1, base = h.side ? h.y0 + up * 10 : h.y0 + 10 + Math.round(Math.sin(t * 3 + h.x0) * 1);
    const flat = h.squashed && t - h.squashed < 0.5, tall = flat ? 6 : 20, wide = flat ? 19 : 14, step = Math.floor(t * 8 + h.x0) % 2;
    const row = (o, half, k, col) => view.rect(x - half, up > 0 ? base - o - k : base + o, half * 2, k, col);     // o: up from its feet
    if (!h.side && !flat) for (const s of [-1, 1]) { const f = step ? 6 : 2; view.rect(x + s * 17 - 5, base - 12 - f, 10, 4, PAL.k); view.rect(x + s * 17 - 4, base - 11 - f, 8, 2, '#ffffff'); }
    if (!flat) {
      if (h.side) for (const s of [-1, 1]) view.rect(x + s * 5 - 3, up > 0 ? base - 3 - (step === (s > 0 ? 1 : 0) ? 1 : 0) : base, 6, 3, PAL.k);
      row(2, 8, 9, PAL.k); row(3, 7, 8, '#f4dcc0'); row(3, 7, 2, '#c8a488');
      for (const s of [-1, 1]) view.rect(x + s * 3 - 1, up > 0 ? base - 9 : base + 6, 2, 3, PAL.k);
    }
    const o = flat ? 0 : 9, c = tall - o;
    row(o - 1, wide + 1, c - 3, PAL.k); row(o + c - 4, wide - 2, 3, PAL.k); row(o + c - 1, wide - 5, 2, PAL.k);
    row(o, wide, c - 5, PAL.f1); row(o + c - 5, wide - 3, 3, PAL.f1); row(o + c - 2, wide - 6, 1, PAL.f2); row(o, wide, 1, PAL.f0);
    if (!flat) { for (const [dx, dy] of [[-9, 2], [-1, 4], [7, 2]]) view.rect(x + dx, up > 0 ? base - o - dy - 3 : base + o + dy, 4, 3, PAL.f2); }
  }

  function tick(game, h, sprung) {
    const p = game.player;
    if (game.nearing(h.x0)) game.teach('puffcap', 'PUFFCAP', 'LAND ON IT TO BOUNCE');
    if (!sprung || Math.abs(h.cx - p.x) > 24 || Math.abs(h.cy - p.y) > 32) return;
    h.taken = true; h.squashed = game.clock;
    game.reward(CONFIG.SHAVE_BONUS, CONFIG.SHAVE_CHARGE, 'BOUNCE ', p.x, p.y - p.g * 30);
    game.audio.play('squish');
    game.particles.burst(h.cx, h.cy, 14, 120, [PAL.f1, PAL.f2, '#ffffff'], 0.4, 3, 160);
  }

  return {
    name: 'puffcap',
    sizes: { puffcap: { w: 26, h: 20 } },
    hazards: { puffcap: { draw, tick, weight: 2 } },
    sounds: { squish(T) { T(420, 130, 0.09, 'sine', 0.16); T(240, 980, 0.17, 'triangle', 0.12, 0.05); } },
    build: {
      /** A puffcap on a walkway, or floating at height `y`. */
      puffcap(side, y, amp = 0) {
        const t = Enemy.TYPES.puffcap;
        if (!side && y === undefined) y = this.mid;
        const h = new Enemy('puffcap', this.cx, side > 0 ? this.floorY - t.h / 2 : side < 0 ? this.ceilY + t.h / 2 : y, side,
          amp ? { axis: 'x', amp, period: this.v * 1.8, phase: this.rng.range(0, 6.28) } : null);
        h.bounce = true;
        h.shaved = true;                         // brushing past one is not daring
        this.perch(this.cx + this.v * 0.25, h.y0 - (side || 1) * 78);
        this.seg.hazards.push(h);
      },
    },
    patterns: {
      // Something soft to land on. Alone, before trouble, or strung out over a drop.
      puffcaps: {
        feel: 'doing', rooms: ['SUNSET GALLERY', 'FLOWER GALLERY'],
        min: 0.02, weight: () => 2.4,
        build(b) {
          b.widen(); b.gap(b.beat * 0.5);
          const r = b.rng;
          let side = b.side();
          if (b.d > 0.05 && r.chance(0.45)) {
            const n = r.int(3, 4 + Math.round(b.d * 2)), hop = b.v * 0.5, start = b.cx + 20, y = side > 0 ? b.floorY - 26 : b.ceilY + 26;
            b.advance(24);
            for (let i = 0; i < n; i++) { if (i) b.advance(hop); b.puffcap(0, y); }
            if (b.d > 0.12) { const w = Math.floor(b.v * 0.4 / CONFIG.SPIKE_W); b.spikesAt(-side, Math.round(start + hop * r.range(0.8, n - 2)), side > 0 ? b.ceilY : b.floorY, Math.min(6, w)); }
            b.hollow(start, b.cx + b.v * 0.1, side > 0, side < 0);
            b.gap(0.45);
            return;
          }
          const n = r.int(1, 2 + Math.round(b.d * 1.5));
          for (let i = 0; i < n; i++) {
            if (i) b.gap(b.beat * r.range(0.7, 0.9));
            const amp = r.chance(0.6) ? r.range(8, 18) : 0;
            b.advance(amp + 14); b.puffcap(side, undefined, amp); b.advance(amp + 14);
            if (r.chance(0.5)) { b.gap(0.06); b.spikes(side, clamp(Math.floor((b.v * 0.3 - amp) / CONFIG.SPIKE_W), 2, 6)); }
            side = b.turn(side, 0.75);
          }
        },
      },
    },
  };
});
