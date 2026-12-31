/* STONEFACE: the wall has a face. He lies down as a bridge, falls on to marked ground, or pounds a steady beat.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { HW, DEATH, PAL, clamp, lerp, Hazard } = kit;

  /**
   * Stoneface, late: he drops out of the back wall on to a marked stretch of walkway just before
   * the runner gets there, and lies on it like spikes. (Early, he is a Solid of the kind 'flat'.)
   */
  class Slam extends Hazard {
    constructor(x, wall, side, w, v) {
      super('slam', x + w / 2, wall - side * 8, w - 6, 16, null);
      this.side = side; this.wall = wall; this.w = w; this.v = v; this.amp = w / 2; this.lethal = DEATH.ENEMY;
      this.place(-1e6);
    }
    place(px) {
      const away = this.x0 - this.w / 2 - px, at = HW + this.v * 0.16;
      this.fuse = clamp(1 - (away - at) / (this.v * 1.1), 0, 1);
      this.down = away <= at;
      this.age = (at - away) / this.v;
      this.cx = this.x0; this.cy = this.y0; this.bx = this.x0 - this.bw / 2; this.by = this.down ? this.y0 - 8 : -999;
    }
  }

  /** Stoneface's beat, as fractions of it: he waits, drops from DROP to LAND, lies until RISE, and grinds back up. */
  const POUND = { SHAKE: 0.1, HANG: 0.2, DROP: 0.26, LAND: 0.34, RISE: 0.54 };
  /** How many beats he is into his pounding. Each one: wait, drop, lie, rise (see POUND). */
  const beatAt = (m, px) => px / m.period + m.phase;
  /** How far across he is: 0 at home, 1 down. */
  function fallen(m, px) {
    const b = beatAt(m, px), u = b - Math.floor(b), { DROP, LAND, RISE } = POUND;
    if (u < DROP) return 0;
    if (u < LAND) return ((u - DROP) / (LAND - DROP)) ** 2;
    return u < RISE ? 1 : 1 - (u - RISE) / (1 - RISE);
  }

  /** The face in the wall, `h` px tall just now. Angry, or merely tired. */
  function drawFace(view, x, y, w, h, angry, t) {
    w = Math.round(w); h = Math.round(h);
    const a = angry ? ['#5c4a56', '#806a78', '#a08a94'] : ['#6a7270', '#8c9690', '#b8c2b8'], f = h / 78, cx = x + w / 2;
    view.rect(x - 1, y - 1, w + 2, h + 2, PAL.k); view.rect(x, y, w, h, a[1]);
    view.rect(x, y, w, Math.max(2, h * 0.05), a[2]); view.rect(x, y + h - Math.max(2, h * 0.07), w, Math.max(2, h * 0.07), a[0]);
    for (let i = 14; i < w - 6; i += 22) view.rect(x + i, y + 2, 1, h - 4, a[0]);
    const eh = Math.max(3, Math.round((angry ? 13 : 6) * Math.sqrt(f)));
    for (const s of [-1, 1]) {
      const ex = cx + s * 14;
      view.rect(ex - 8, y + h * 0.28, 16, eh + 2, PAL.k); view.rect(ex - 6, y + h * 0.28 + 1, 12, eh, angry ? '#ff4a3a' : PAL.g4);
      view.rect(ex - 2, y + h * 0.28 + 1, 4, eh, PAL.k);
      if (h > 24) for (let i = 0; i < 9; i++) view.rect(ex - s * (i * 2 - 8) - 1, y + h * 0.28 - 3 - (angry ? 5 - i * 0.7 : 1), 3, 3, a[0]);     // brows
    }
    if (h < 24) return;
    view.rect(cx - 4, y + h * 0.42, 8, h * 0.18, a[0]); view.rect(cx - 4, y + h * 0.42, 2, h * 0.18, a[2]);
    view.rect(cx - 16, y + h * 0.7, 32, h * 0.13, PAL.k);
    if (angry) for (let i = -14; i < 14; i += 7) view.rect(cx + i, y + h * 0.7, 5, h * 0.07, PAL.s4);
  }

  /** Where he has landed: the walkway has split, away from the middle. `k` 0..1 is how far the cracks have run. */
  function cracks(view, x, wall, side, w, k) {
    for (const s of [-1, 1]) for (const [from, len, seed] of [[0.5, 30, 3], [0.3, 17, 5], [0.05, 12, 7]]) {
      let cx = x + s * w * from, d = 2;
      for (let i = 0; i < len * k; i += 3) {
        const down = (i / 3 * seed + seed) % 5 < 2 ? 2 : 0;
        view.rect(cx, side > 0 ? wall + d : wall - d - 1, 3, 1, PAL.k);
        if (down) { view.rect(cx, side > 0 ? wall + d : wall - d - down, 1, down, PAL.k); d += down; }
        cx += s * 3;
      }
      view.rect(x + s * w * from - 1, side > 0 ? wall : wall - 3, 2, 3, PAL.k);
    }
  }

  function drawFlat(view, m, x, px, t) {         // out of the wall and down, well before anyone gets here
    const w = m.w;
    const f = clamp((px - (m.x - m.hold * 1.12)) / (m.hold * 0.4), 0, 1), k = f * f, tall = Math.round(lerp(78, m.h, k));
    if (f < 1) for (let i = 0; i < w; i += 10) for (const o of [0, m.h - 2]) view.rect(x + i, m.y + o, Math.min(6, w - i), 2, PAL.t2);      // where he means to lie
    drawFace(view, x + w / 2 - lerp(Math.min(w, 64), w, k) / 2, lerp(m.y - 52, m.y, k), lerp(Math.min(w, 64), w, k), tall, false, t);
  }

  /** Stoneface on his feet: he trembles, hangs a moment, and drops. */
  function drawPound(view, m, x, px, t) {
    const b = beatAt(m, px), u = b - Math.floor(b), f = m.heavy, y = m.yAt(px), { SHAKE, HANG, DROP, LAND, RISE } = POUND;
    const angry = u > SHAKE && u < RISE, j = u > SHAKE && u < HANG && !view.calm ? Math.round(Math.sin(t * 60) * 1.5) : 0;
    const wall = f > 0 ? m.y0 + m.amp + m.h : m.y0 - m.amp, home = f > 0 ? m.y0 : m.y0 + m.h, far = f > 0 ? y : y + m.h;
    cracks(view, x + m.w / 2, wall, f, m.w, 1);
    for (const ax of [x + 14, x + m.w - 19]) {                      // the irons that haul him back
      const a = Math.min(home, far), h = Math.abs(far - home);
      if (h > 1) { view.rect(ax - 1, a, 7, h, PAL.k); view.rect(ax, a, 5, h, PAL.s1); for (let i = 2; i < h - 1; i += 6) view.rect(ax + 1, a + i, 3, 3, PAL.s3); }
    }
    if (angry && u < LAND) { const march = Math.floor(t * 24) % 10; for (let i = march - 10; i < m.w; i += 10) { const a = Math.max(0, i), e = Math.min(m.w, i + 6); if (e > a) view.rect(x + a, f > 0 ? wall - 2 : wall, e - a, 2, '#ff4a3a'); } }
    if (u > DROP && u < LAND) for (let i = 6; i < m.w; i += 12) view.rect(x + i, f > 0 ? y - 22 : y + m.h + 4, 1, 18, PAL.s4);      // speed
    const face = f > 0 ? y + m.h : y;
    if (u < LAND || u > RISE + 0.03) for (let i = 1; i < m.w - 6; i += 10) for (let k = 0; k < 5; k++) { const half = Math.round((1 - k / 5) * 4); view.rect(x + j + i + 5 - half, f > 0 ? face + k : face - 1 - k, half * 2 + 1, 1, k > 2 ? '#ffffff' : PAL.s3); }
    drawFace(view, x + j, y, m.w, m.h, angry, t);
  }

  /** Stoneface, late: he glares, marks his ground, rears back, hangs, and falls on it. */
  function drawSlam(view, h, x, t) {
    const w = h.w, l = x - w / 2, s = h.side, face = Math.min(70, Math.max(46, w)), f = h.down ? 1 : 0;
    if (!f) {
      const lean = clamp((h.fuse - 0.88) / 0.12, 0, 1), hang = h.fuse > 0.72 ? Math.min(1, (h.fuse - 0.72) / 0.06) * (1 - lean) : 0, k = lean * lean, tall = lerp(78, 18, k), wide = lerp(face, w, k), j = h.fuse > 0.25 && !hang && !lean && !view.calm ? Math.round(Math.sin(t * 55) * h.fuse * 1.6) : 0;
      const away = lerp(56, 0, k) + hang * 7, y = s > 0 ? h.wall - away - tall : h.wall + away;
      if (h.fuse > 0) {
        const march = Math.floor(t * 24) % 10, col = h.fuse > 0.55 ? '#ff4a3a' : PAL.g2;
        for (let i = march - 10; i < w; i += 10) { const a = Math.max(0, i), b = Math.min(w, i + 6); if (b > a) for (const o of [2, 18]) view.rect(l + a, s > 0 ? h.wall - o : h.wall + o - 2, b - a, 2, col); }
      }
      drawFace(view, x - wide / 2 + j, y, wide, tall, h.fuse > 0, t);
      return;
    }
    const top = s > 0 ? h.wall - 11 : h.wall;
    cracks(view, x, h.wall, s, w, clamp(h.age / 0.12, 0, 1));
    drawFace(view, l, top, w, 11, true, t);
    for (let i = 2; i < w - 8; i += 10) for (let k = 0; k < 7; k++) { const half = Math.round((1 - k / 7) * 3.6); view.rect(l + i + 4 - half, s > 0 ? top - 1 - k : top + 11 + k, half * 2 + 1, 1, k > 4 ? '#ffffff' : PAL.s3); }
  }

  /** What flies up when Stoneface lands: chips from under him, and dust rolling away on both sides. */
  function dust(game, x, wall, side, w, k) {
    for (let i = 0; i < w; i += 7) game.particles.add(x - w / 2 + i, wall - side * 4, (Math.random() - 0.5) * 110, -side * Math.random() * 130 * k, 0.5, 3, i % 2 ? PAL.s2 : PAL.s3, side * 320);
    for (let i = 0; i < 12 * k; i++) for (const s of [-1, 1]) game.particles.add(x + s * w / 2, wall - side * 3, s * (40 + Math.random() * 120), -side * Math.random() * 26, 0.35 + Math.random() * 0.3, 4, i % 2 ? PAL.s3 : PAL.s4, 0);
  }

  function tickSlam(game, h) {
    h.place(game.player.x);
    if (h.fuse > 0) game.teach('slam', 'STONEFACE', 'KEEP OFF THE MARKED GROUND');
    if (h.heard || !h.down) return;
    h.heard = true; game.audio.play('thud'); game.kick(1.5, 0, PAL.k); dust(game, h.x0, h.wall, h.side, h.w, 1);
    for (let i = 0; i < h.w; i += 7) game.particles.add(h.x0 - h.w / 2 + i, h.wall - h.side * 4, (Math.random() - 0.5) * 90, -h.side * Math.random() * 90, 0.45, 3, i % 2 ? PAL.s2 : PAL.s3, h.side * 260);
  }
  function tickFlat(game, m) {
    if (!m.broken && game.player.x > m.x - m.hold * 0.72) { m.broken = true; game.audio.play('thud', 0.4); game.kick(0.5, 0, PAL.k); }
  }
  function tickPound(game, m) {
    const x = game.player.x, away = Math.max(0, m.x - x, x - m.x - m.w), beat = Math.floor(beatAt(m, x) - POUND.LAND);
    if (away < game.speed * 1.4 && m.x > x) game.teach('pound', 'STONEFACE', m.heavy > 0 ? 'DUCK UNDER, OR GO OVER WHEN HE IS DOWN' : 'HE POUNDS THE CEILING. TIME IT');
    if (m.beat !== beat && m.beat !== -99 && away < 420) {
      const k = 1 - away / 420;
      game.audio.play('thud', 0.75 * (1 - k)); game.kick(0.3 + 1.1 * k, 0, PAL.k);
      dust(game, m.x + m.w / 2, m.heavy > 0 ? m.y0 + m.amp + m.h : m.y0 - m.amp, m.heavy, m.w, k);
    }
    m.beat = beat;
  }

  return {
    name: 'stoneface',
    hazards: { slam: { draw: drawSlam, tick: tickSlam, weight: 2 } },
    movers: {
      flat: { draw: drawFlat, tick: tickFlat, weight: 2 },               // already lying down: an honest platform
      // Still standing. Deadly under his face (the `heavy` side) while it falls, and a lift the rest of the time.
      pound: { draw: drawPound, tick: tickPound, weight: 2, path: (m, px) => m.y0 + m.amp * m.heavy * fallen(m, px) },
    },
    sounds: {
      thud(T, N, x) {                       // x: 0 right here, up to 1 far away
        const k = 1 - x;
        N(900, 60, 0.36, 0.38 * k, 'lowpass'); T(92, 28, 0.34, 'triangle', 0.18 * k); N(2400, 700, 0.16, 0.09 * k, 'bandpass', 0.05);
      },
    },
    build: {
      /** Stoneface comes down late, across the way. */
      slam(side, w) {
        w = Math.round(w);
        const y = side > 0 ? this.floorY : this.ceilY;
        this.perch(this.cx + w / 2, y - side * 38);
        this.seg.hazards.push(new Slam(this.cx, y, side, w, this.v));
        this.advance(w);
      },
      /**
       * Stoneface pounding away, `heavy` 1 on to the floor or -1 on to the ceiling. His beat is set so that he
       * is plainly either down (`over`: he has just landed, and starts to rise under whoever is on him) or
       * safely up (he is still waiting when they come out the other side) as the runner gets there.
       */
      pound(heavy, over) {
        const w = 62, h = 42, r = this.rng, period = this.v * lerp(1.9, 1.6, this.d), x = Math.round(this.cx);
        const at = over ? POUND.LAND + r.range(0.32, 0.4) * this.v / period : POUND.DROP - (w + HW * 2 + this.v * r.range(0.1, 0.16)) / period;
        this.perch(x + w + 26, heavy > 0 ? this.ceilY + 34 : this.floorY - 34);       // just past him, for whoever went over
        this.mover('pound', x, heavy > 0 ? this.ceilY : this.floorY - h, w, h, { heavy, amp: this.H - h, period, phase: 1 + (at % 1) - (x - HW) / period });
        this.advance(w);
      },
      /** Stoneface comes down early, and is only a platform. */
      flat(x, y, w) {
        this.perch(x + w / 2, y - 18); this.perch(x + w / 2, y + 30);
        return this.mover('flat', x, y, w, 12, { hold: this.v });
      },
    },
    patterns: {
      // The wall has a face, and wants to lie down: ahead of you as a bridge, or on top of you.
      stoneface: {
        feel: 'reading', rooms: ['TIMBER PASSAGE', 'CHAMBER OF WINDOWS'],
        min: 0.1, weight: () => 2,
        build(b) {
          b.widen(); b.gap(b.beat * 0.5);
          const r = b.rng, n = r.int(1, 2 + Math.round(b.d * 2));
          let side = b.side(), early = r.chance(0.5);
          for (let i = 0; i < n; i++) {
            if (i) b.gap(b.beat * r.range(0.7, 0.95));
            if (early) {
              const w = b.v * r.range(0.6, 0.9), x = b.cx;
              b.flat(x, b.beamY(12), w);
              b.advance(w * 0.3);
              if (r.chance(0.6)) b.pit(side, w * 0.45); else b.spikes(side, r.int(2, 5));
              b.cx = Math.max(b.cx, Math.round(x + w));
            } else b.slam(side, b.v * r.range(0.26, 0.42));
            side = b.turn(side, 0.75); early = r.chance(0.75) ? !early : early;
          }
          b.gap(b.beat * 0.3);
        },
      },
      // And once you know him: Stoneface on his feet, pounding a beat. Under him, or over him.
      pounding: {
        feel: 'doing', rooms: ['TIMBER PASSAGE', 'CHAMBER OF WINDOWS'],
        min: 0.35, weight: () => 1.8,
        build(b) {
          b.widen(); b.gap(b.beat * 0.7);
          const r = b.rng, n = r.int(1, 2 + Math.round(b.d * 1.5));
          let heavy = r.chance(0.7) ? 1 : -1, over = r.chance(0.5);
          for (let i = 0; i < n; i++) {
            if (i) b.gap(b.beat * r.range(0.9, 1.15));
            b.pound(heavy, over);
            if (r.chance(0.7)) over = !over; else heavy = -heavy;
          }
          b.gap(b.beat * 0.5);
        },
      },
    },
  };
});
