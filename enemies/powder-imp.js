/* POWDER IMP: a lit bomb. Be somewhere else when it goes off.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { HW, DEATH, PAL, clamp, Hazard } = kit;

  /**
   * A powder imp. Its fuse is lit as the runner comes near and it goes off just before they
   * arrive, filling its side of the corridor for as long as they take to pass. The only answer
   * is to be somewhere else already. `v` is running speed, so the warning is always as long.
   */
  class Bomb extends Hazard {
    constructor(x, y, side, v) {
      super('bomb', x, y, Bomb.BODY, Bomb.BODY, null);
      this.side = side; this.v = v;
      this.amp = Bomb.REACH - Bomb.BODY / 2;      // so that it is looked at from far enough away
      this.lethal = DEATH.ENEMY;
      this.place(-1e6);
    }
    /** The middle of the blast: against its walkway, or all round it if it floats. */
    get blastY() { return this.y0 - this.side * (Bomb.TALL - Bomb.BODY) / 2; }
    place(px) {
      const away = this.x0 - px, at = Bomb.REACH + HW + this.v * 0.16;
      this.fuse = clamp(1 - (away - at) / (this.v * 1.1), 0, 1);
      this.boom = away <= at && away > -HW;
      this.spent = away <= -HW;
      this.age = (at - away) / this.v;             // seconds since it went off
      this.cx = this.x0; this.cy = this.boom ? this.blastY : this.y0;
      this.bw = this.boom ? Bomb.REACH * 2 : this.spent ? 0 : Bomb.BODY;
      this.bh = this.boom ? Bomb.TALL : this.spent ? 0 : Bomb.BODY;
      this.lethal = this.boom ? DEATH.BLAST : DEATH.ENEMY;
      this.bx = this.cx - this.bw / 2; this.by = this.spent ? -999 : this.cy - this.bh / 2;
    }
  }
  Bomb.BODY = 22; Bomb.REACH = 50; Bomb.TALL = 84;

  /** A powder imp: round, fused, and marking out the ground it is about to fill. */
  function draw(view, h, x, t) {
    const y = h.y0, up = h.side < 0 ? -1 : 1;
    if (h.spent || h.boom) {
      const f = h.age / 0.7;
      if (f >= 1.25) return;
      // Rings of fire that stay solid while they can hurt, then thin out into smoke.
      const top = h.blastY - Bomb.TALL / 2, cols = h.boom ? [PAL.c3, '#ff7a3a', PAL.g3, PAL.g4] : [PAL.s1, PAL.s2];
      cols.forEach((col, i) => {
        const g = Math.min(1, f * 6 + 0.35) * (1 - i * 0.22), w = Bomb.REACH * g, tall = Bomb.TALL * g;
        const base = h.side > 0 ? top + Bomb.TALL - tall : h.side < 0 ? top : top + (Bomb.TALL - tall) / 2;
        for (let r = 0; r < tall; r += 3) {
          const v = (r + 1.5) / tall * 2 - 1, edge = Math.pow(1 - Math.abs(v) ** 3, 0.5), lick = Math.sin(r * 0.7 + t * 40 + i * 2) * 3;
          if (!h.boom && (r / 3 + Math.floor(t * 20)) % 3) continue;
          view.rect(x - w * edge - lick, base + r, w * edge * 2 + lick, 3, col);
        }
      });
      return;
    }
    const hot = h.fuse > 0 && Math.floor(t * (6 + h.fuse * 22)) % 2, swell = Math.round(h.fuse * 3), R1 = 10 + swell;
    if (h.fuse > 0) {        // the reach of the blast, drawn as marching dashes
      const l = x - Bomb.REACH, tp = h.blastY - Bomb.TALL / 2, march = Math.floor(t * 24) % 10, col = h.fuse > 0.6 ? '#ff4a3a' : PAL.g2;
      for (let i = march - 10; i < Bomb.REACH * 2; i += 10) for (const yy of [tp, tp + Bomb.TALL - 2]) { const a = Math.max(0, i), b = Math.min(Bomb.REACH * 2, i + 5); if (b > a) view.rect(l + a, yy, b - a, 2, col); }
      for (let i = march - 10; i < Bomb.TALL; i += 10) for (const xx of [l, l + Bomb.REACH * 2 - 2]) { const a = Math.max(0, i), b = Math.min(Bomb.TALL, i + 5); if (b > a) view.rect(xx, tp + a, 2, b - a, col); }
    }
    const ball = (r, col) => { for (let i = -r; i <= r; i++) { const w = Math.floor(Math.sqrt(r * r - i * i + r * 0.6)); view.rect(x - w, y + i, w * 2 + 1, 1, col); } };
    for (const s of [-1, 1]) view.rect(x + s * 5 - 2, y + up * (R1 - 1) - (up < 0 ? 3 : 0), 5, 4, PAL.k);                          // feet
    ball(R1 + 1, PAL.k); ball(R1, hot ? '#ffffff' : h.fuse > 0.6 ? PAL.c3 : PAL.s1);
    if (!hot) view.rect(x - 6, y - up * 6 - 1, 5, 3, h.fuse > 0.6 ? PAL.p2 : PAL.s3);
    for (const s of [-1, 1]) { view.rect(x - 2 + s * 4, y - 2, 4, 4, hot ? PAL.k : PAL.g4); view.rect(x - 2 + s * 4, y - 1, 2, 2, PAL.k); }   // eyes, on the runner
    view.rect(x - 3, y + up * 4, 7, 2, PAL.k);
    const fy = y - up * (R1 + 4);
    view.rect(x - 1, Math.min(fy, y - up * R1), 2, 5, PAL.wood);
    const sp = 2 + Math.floor(t * 18) % 3;
    view.rect(x - sp / 2, fy - sp / 2, sp, sp, h.fuse > 0 ? '#ffffff' : PAL.g2);
    if (h.fuse > 0) for (let i = 0; i < 4; i++) { const a = t * 17 + i * 1.6; view.rect(x + Math.cos(a) * 6, fy + Math.sin(a) * 6, 2, 2, PAL.g3); }
  }

  /** They are heard as well as seen. */
  function tick(game, h) {
    if (h.heard || h.x0 - game.player.x > 420) return;
    h.place(game.player.x);
    const beep = Math.floor(h.fuse * h.fuse * 7);
    if (beep > (h.beeps || 0) && !h.boom) { h.beeps = beep; game.audio.play('fuse'); game.teach('bomb', 'POWDER IMP', 'GET AWAY BEFORE IT GOES OFF'); }
    if (!h.boom) return;
    h.heard = true;
    game.audio.play('boom');
    game.kick(0.9, 0.25, PAL.g3);
    game.particles.burst(h.x0, h.blastY, 34, 210, [PAL.g4, PAL.g3, '#ff7a3a', PAL.s2], 0.6, 4, 120);
  }

  return {
    name: 'powder-imp',
    rooms: ['GOLDEN COURT'],
    hazards: { bomb: { draw, tick, weight: 1.5 } },
    build: {
      bomb(side) {
        const h = Bomb.BODY / 2, y = side > 0 ? this.floorY - h : side < 0 ? this.ceilY + h : this.mid;
        this.advance(Bomb.REACH);
        this.seg.hazards.push(new Bomb(this.cx, y, side, this.v));
        this.advance(Bomb.REACH);
      },
    },
    patterns: {
      // Get out of the way before they go off.
      bombs: {
        feel: 'reading',
        min: 0.04, weight: () => 1.3,
        build(b) {
          b.open(); b.gap(b.beat * 0.5);
          const n = b.intro ? 1 : b.rng.int(1, 2 + Math.round(b.d * 2));
          let side = b.side();
          for (let i = 0; i < n; i++) {
            if (i) b.gap(b.beat * b.rng.range(0.7, 1));
            b.bomb(!b.intro && b.d > 0.12 && b.rng.chance(0.2) ? 0 : side);
            side = b.turn(side, 0.8);
          }
        },
      },
    },
  };
});
