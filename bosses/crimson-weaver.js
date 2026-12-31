/* THE CRIMSON WEAVER: cut its golden threads, and land on its back when it falls.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { CONFIG, PAL, clamp, lerp, R, makeCanvas, disc, shot, mover } = kit;

  /** A thread across the whole corridor. It hangs slack for a moment before it can cut. */
  const strand = (at, hold, l, kind = 'thread', tag) => ({ ...mover(at - 0.75, kind, hold + 0.75, (age, o) => {
    o.x = 0; o.l = l; o.w = 700; o.h = kind === 'glow' ? 6 : 5; o.on = age > 0.75; o.pose = age > 0.75 ? 'taut' : 'slack'; o.z = 0;
  }), tag });
  /** The Weaver swinging past on its line. With `needs` it only falls once every glowing thread is cut. */
  function spider(m, at, needs) {
    const v = lerp(190, 240, m.k) / m.v, from = m.home, p = m.r.range(0, 6.28), sway = needs ? 8 : 30;
    return { ...mover(at - from / v - 0.3, 'spider', (from + 260) / v + 0.3, (age, o) => {
      o.x = from - v * Math.max(0, age - 0.3); o.l = sway * Math.sin(age * 2.4 + p) * clamp(age / 0.4, 0, 1); o.up = 1;
      o.w = 46; o.h = 34; o.on = true; o.pose = 'swing';
    }), needs };
  }
  const moves = {
    /** Cut the gold thread, then choose a side before the violet one goes tight. */
    loom: m => {
      const s = m.r.pick([1, -1]);
      return [strand(0.8, 1.2, 0, 'glow', 'cut'), strand(2.9, 0.9, 0), shot(3.3, s, 'wave'), spider(m, 4.9, 'cut')];
    },
    cradle: m => {
      const s = m.r.pick([1, -1]);
      return [strand(0.8, 1.1, 34 * s, 'glow', 'cut'), strand(0.8, 1.1, -34 * s, 'glow', 'cut'), shot(1.3, s, 'wave'), shot(1.3 + m.sp, -s, 'wave'), spider(m, 3.7, 'cut')];
    },
    swing: m => [strand(0.8, 0.8, 0), shot(1.2, m.r.pick([1, -1]), 'wave'), spider(m, 2.7)],
    spin: m => {
      const n = 2 + Math.round(m.k * 2), out = [strand(0.7, n * m.sp + 0.2, 0, 'glow', 'cut')];
      for (let i = 0; i < n; i++) out.push(shot(1 + i * m.sp, m.r.pick([1, -1]) * m.r.range(0.5, 1), 'bolt'));
      return out.concat(spider(m, 1 + n * m.sp + 1.3, 'cut'));
    },
  };

  function sprite() {
    const cv = makeCanvas(92, 64), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 46 + x, y, w, h, k); R(c, 46 - x - w, y, w, h, k); };
    const leg = (x0, y0, x1, y1, x2, y2) => { for (const [a, b, d, e] of [[x0, y0, x1, y1], [x1, y1, x2, y2]]) for (let i = 0; i <= 20; i++) { const x = Math.round(lerp(a, d, i / 20)), y = Math.round(lerp(b, e, i / 20)); m(x, y, 3, 3, i > 17 ? PAL.p1 : PAL.c1); } };
    leg(14, 30, 27, 8, 34, 26); leg(16, 34, 34, 18, 42, 42); leg(16, 38, 32, 34, 40, 58); leg(12, 42, 24, 44, 28, 62);
    disc(c, 46, 24, 19, PAL.c1); disc(c, 46, 23, 17, PAL.c2); disc(c, 42, 18, 9, PAL.c3);
    for (let i = 0; i < 9; i++) m(0, 14 + i * 2, i < 5 ? 1 + i : 9 - i, 2, i % 2 ? PAL.g3 : PAL.g2);      // hourglass back
    disc(c, 46, 43, 11, PAL.b2); disc(c, 46, 42, 9, PAL.c1);
    m(2, 38, 4, 5, '#ff4a3a'); m(3, 39, 2, 2, PAL.g4); m(7, 41, 2, 3, '#ff4a3a'); m(1, 45, 2, 2, '#ff4a3a'); m(2, 50, 3, 8, PAL.s4); m(3, 56, 1, 4, PAL.v3);
    return cv;
  }

  /** Its line, and where to land. */
  function drawUnder(view, b, t, { img, bx }) {
    view.rect(bx, CONFIG.ARENA_CEIL, 1, Math.max(0, b.y - CONFIG.ARENA_CEIL - 20), PAL.v3);
    if (b.body) { const bob = Math.floor(t * 7) % 2 * 2, hy = b.y - img.height / 2 - 6 - bob; for (let i = 0; i < 6; i++) view.rect(bx - i, hy - i, i * 2 + 1, 1, i < 5 ? '#ffffff' : PAL.f1); }
  }

  function drawThread(view, q, x, y, t) {
    const W = view.W;
    const taut = q.solid, glow = q.kind === 'glow', a = glow ? PAL.g3 : PAL.v2, b = glow ? PAL.g4 : PAL.v3;
    for (let i = 0; i < W; i += 6) {
      const sag = taut ? Math.sin(t * 50 + i) * 0.6 : Math.sin(i * 0.03 + t * 5) * 7 * (1 - q.age / 0.75);
      if (!taut) { if (i % 12) view.rect(i, y + sag, 4, 1, a); continue; }
      view.rect(i, y - 2 + sag, 6, 4, a); view.rect(i, y - 1 + sag, 6, 1, b);
      if (!glow && i % 24 === 0) { view.rect(i, y - 6, 2, 12, a); view.rect(i - 1, y - 1, 4, 2, '#ffffff'); }
      if (glow && (i + Math.floor(t * 90)) % 48 < 6) view.diamond(i, y, 5, b);
    }
  }

  /** The player has cut one of its threads. */
  function snapped(game, q) {
    game.audio.play('cut'); game.kick(0.3, 0.15, PAL.g4);
    for (let i = -8; i < 14; i++) game.particles.add(game.player.x + i * 16, q.y, i * 6, (Math.random() - 0.5) * 120, 0.5, 2, i % 2 ? PAL.g3 : PAL.g4, 200);
    game.teach('snap', 'CUT', 'LAND ON THE WEAVER WHEN IT FALLS');
  }

  return {
    id: 'weaver', order: 6, name: 'THE CRIMSON WEAVER', hp: 3, pace: 1.05, w: 54, h: 44, hover: 14, fallback: 'spin',
    // Patient: swings in person only when its webs have been failing.
    odds: b => ({ loom: b.turn ? 1.2 : 9, cradle: 0.7 + b.hurt, spin: 0.8 + b.k, swing: 0.2 + Math.min(3, b.dodged) * 0.4 }),
    drawUnder,
    moves,
    shots: {
      thread: {
        w: 700, h: 5, counter: null,
        sound: 'strand', lesson: ['SHARP THREAD', 'PICK A SIDE BEFORE IT PULLS TIGHT'],
        draw: drawThread,
        armed(game) { game.audio.play('taut'); },
      },
      // Cross it to cut it
      glow: {
        w: 700, h: 6, counter: 'snap',
        sound: 'strand', lesson: ['GOLDEN THREAD', 'CROSS IT TO CUT IT'],
        draw: drawThread, snapped,
      },
      spider: {
        w: 46, h: 34, counter: 'stomp', slack: 13, body: true,
        lesson: ['THE WEAVER', 'LAND ON ITS BACK'],
      },
    },
    sprite,
    song: { bpm: 144, root: 46, scale: 'phrygian', chords: [0, 1, 0, 6], wave: 'sawtooth', arp: 1.2,
      lead: ['0.1.0.4.....3.1.2.3.4.2.....1.6.', '7.8.7.4.....5.3.4.3.2.0.1.......'], bass: 'r.r.r.o.r.r.r.o.', drums: 'k.hhk.h.s.hhk.h.' },
    sounds: {
      strand(T) { T(180, 420, 0.7, 'triangle', 0.05); },     // drawing tight
      taut(T) { T(990, 960, 0.3, 'sawtooth', 0.035); T(1485, 1440, 0.2, 'triangle', 0.04); },
      cut(T, N) { T(1320, 330, 0.22, 'triangle', 0.1); N(6000, 2000, 0.12, 0.1); },
    },
  };
});
