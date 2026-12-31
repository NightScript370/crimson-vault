/* MIMIC: a beam with eyes. It wakes when the runner reaches it, and bites `hold` px later.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { CONFIG, HW, DEATH, PAL, clamp, lerp, Hazard, SegmentPainter } = kit;

  /** A mimic's bite: nothing at all until it snaps, then teeth along both its faces. */
  class Bite extends Hazard {
    constructor(m) {
      super('bite', m.x + m.w / 2, m.y + m.h / 2, m.w, m.h + 18, null);
      this.on = m; this.amp = m.w / 2; this.lethal = DEATH.ENEMY;
      this.place(-1e6);
    }
    place(px) {
      if (!this.on) return;                    // still being made
      this.shut = px > this.on.x + this.on.hold;
      this.cx = this.x0; this.cy = this.y0;
      this.bx = this.on.x; this.by = this.shut ? this.on.y - 9 : -999;
    }
  }

  /** A beam, but for the eyes. */
  function draw(view, m, x, px, t) {
    const c = view.ctx, w = m.w, wake = clamp((px - m.x + HW) / (m.hold + HW), 0, 1), shut = px > m.x + m.hold, since = (px - m.x - m.hold) / m.w;
    const j = wake > 0 && !shut && !view.calm ? Math.round(Math.sin(t * 60) * (0.5 + wake)) : 0;
    c.save(); c.translate(view.snap(x + j), view.snap(m.y));
    SegmentPainter.beam(c, { x: 0, y: 0, w, h: m.h });
    c.restore();
    const reach = shut ? 9 : Math.round(wake * 4);
    if (reach) for (let i = 2; i < w - 8; i += 9) for (const s of [1, -1]) for (let k = 0; k < reach; k += 1) {       // teeth, on both faces
      const half = Math.round((1 - k / reach) * 3.4);
      view.rect(x + j + i + 4 - half, s > 0 ? m.y - 1 - k : m.y + m.h + k, half * 2 + 1, 1, k > reach - 2 ? '#ffffff' : PAL.s4);
    }
    const ex = x + j + Math.min(w / 2, 40), red = shut && since < 1.2;
    for (const s of [-1, 1]) {
      const q = ex + s * 9;
      view.rect(q - 5, m.y + 2, 11, 10, PAL.k);
      if (wake > 0) { view.rect(q - 4, m.y + 3, 9, 8, red ? '#ff4a3a' : PAL.g4); view.rect(q - 1 + (red ? 0 : -2), m.y + 4, 3, 6, PAL.k); }
      else { view.rect(q - 4, m.y + 3, 9, 5, PAL.seam); view.rect(q - 4, m.y + 8, 9, 2, PAL.g4); }                      // half asleep
    }
    if (!wake) for (let i = 0; i < 2; i++) { const f = (t * 0.6 + i * 0.5) % 1, zx = ex + 20 + f * 12, zy = m.y - 6 - f * 18, z = 3 + Math.round(f * 2); view.rect(zx, zy, z, 1, PAL.s4); view.rect(zx + z - 2, zy + 1, 1, 1, PAL.s4); view.rect(zx + 1, zy + 2, 1, 1, PAL.s4); view.rect(zx, zy + 3, z, 1, PAL.s4); }
  }

  function tick(game, h) {
    const x = game.player.x;
    if (game.nearing(h.on.x)) game.teach('mimic', 'MIMIC', 'LEAVE BEFORE IT SNAPS SHUT');
    if (!h.woke && x > h.on.x - HW) { h.woke = true; game.audio.play('creak'); }
    if (!h.heard && x > h.on.x + h.on.hold) { h.heard = true; game.audio.play('chomp'); game.kick(0.5, 0, PAL.k); }
  }

  return {
    name: 'mimic',
    rooms: ['GOLDEN COURT'],
    hazards: { bite: { tick } },            // the teeth, drawn with the beam they belong to
    movers: { mimic: { draw, weight: 2 } },
    sounds: { chomp(T, N) { N(3200, 500, 0.07, 0.24, 'highpass'); T(190, 60, 0.12, 'square', 0.08); } },
    build: {
      mimic(x, y, w) {
        const m = this.mover('mimic', x, y, w, 14, { hold: this.v * lerp(0.52, 0.38, this.d) });
        this.perch(x + w * 0.3, y - 18); this.perch(x + w * 0.3, y + 32);
        this.seg.hazards.push(new Bite(m));
      },
    },
    patterns: {
      // Beams, some of which are asleep.
      mimics: {
        feel: 'doing',
        min: 0.1, weight: () => 2,
        build(b) {
          b.widen(156); b.gap(b.beat * 0.4);
          if (b.intro) { b.mimic(b.cx, b.mid - 7, b.v * 0.75); b.gap(1); return; }
          const r = b.rng, n = r.int(2, 3 + Math.round(b.d * 1.5)), odd = r.int(0, n - 1), start = b.cx + b.v * 0.35;
          let y = b.beamY(14);
          for (let i = 0; i < n; i++) {
            const w = b.v * (lerp(0.52, 0.38, b.d) + r.range(0.1, 0.3));
            if (i === odd || r.chance(0.35)) b.mimic(b.cx, y, w); else b.beam(b.cx, y, w, 14);
            b.advance(w); b.gap(r.range(0.1, 0.24));
            y = clamp(y + r.pick([-1, 1]) * r.int(16, 44), b.ceilY + CONFIG.LANE, b.floorY - CONFIG.LANE - 14);
          }
          if (r.chance(0.6)) { const side = b.side(); b.hollow(start, b.cx - b.v * 0.25, side > 0, side < 0); }
          b.gap(b.beat * 0.4);
        },
      },
    },
  };
});
