/* THE CRIMSON WARDEN: curses that follow you, and can be sent back once they turn.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { CONFIG, PAL, clamp, lerp, R, makeCanvas, shot, homing } = kit;

  /** The Warden's curses end in gold or in bloom. The colour of the flame says which. */
  const curse = (m, at, lane, slot) => homing(at, lane, m.r.chance(0.45) ? 'rose' : 'hex', slot);
  const circling = (r, w, p) => age => r * Math.sin(age * w + p);

  const moves = {
    hex: m => [curse(m, 0, m.r.range(-1, 1), 0)],
    garden: m => [homing(0, m.r.range(-1, 1), 'rose', 0), homing(m.sp * 2.3, m.r.range(-1, 1), 'rose', 1)],
    twins: m => [curse(m, 0, m.r.range(0.2, 1), 0), curse(m, m.sp * 2, m.r.range(-1, -0.2), 1)],
    /** A hex with two moths circling it. */
    escort: m => {
      const w = lerp(3.4, 4.6, m.k), lane = m.r.range(-0.5, 0.5), p = Math.PI / 2 - w * m.flight + m.r.range(-0.4, 0.4);   // spread wide as they arrive
      return [homing(0, lane, 'hex', 0), homing(0, lane, 'moth', 0, circling(74, w, p)), homing(0, lane, 'moth', 0, circling(74, w, p + Math.PI))];
    },
    /** Moths above and below pin you where you are while a hex closes in. */
    bracket: m => [homing(0, 0, 'moth', 0, () => 50), homing(0, 0, 'moth', 0, () => -50), curse(m, m.sp * 1.6, m.r.range(-0.6, 0.6), 1)],
    lance: m => [shot(0, 0, 'seeker', { fast: true, slot: 0 }), curse(m, m.sp * 1.9, m.r.range(-1, 1), 1)],
    swarm: m => {
      const n = 2 + Math.round(m.k * 2), out = [];
      for (let i = 0; i < n; i++) out.push(shot(i * m.sp, m.r.range(-0.6, 0.6), 'bolt', { wave: m.r.range(22, 46) * m.r.pick([1, -1]) }));
      return out.concat(curse(m, n * m.sp + 0.3, m.r.range(-1, 1), 0));
    },
  };

  function sprite() {
    const cv = makeCanvas(76, 90), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 38 + x, y, w, h, k); R(c, 38 - x - w, y, w, h, k); };
    for (let y = 28; y < 90; y++) {
      const w = Math.floor(13 + (y - 28) * 0.28);
      for (let x = 0; x < w; x++) {
        if (y > 90 - 4 - ((x * 7 + 3) % 13)) continue;      // torn hem
        const fold = (x + Math.floor(y / 14)) % 7;
        m(x, y, 1, 1, x > w - 3 ? PAL.c3 : fold < 2 ? PAL.b2 : fold < 5 ? PAL.c1 : PAL.c2);
      }
    }
    m(13, 30, 15, 9, PAL.c2); m(13, 30, 15, 2, PAL.p1); m(22, 36, 9, 16, PAL.c1); m(28, 38, 3, 14, PAL.c3);
    m(24, 51, 8, 7, PAL.s3); m(24, 57, 2, 4, PAL.s4); m(27, 57, 2, 5, PAL.s4); m(30, 57, 2, 4, PAL.s4);
    for (let y = 32; y < 74; y += 5) { m(18, y, 3, 3, PAL.s2); m(19, y + 1, 1, 1, PAL.k); }
    m(0, 4, 15, 26, PAL.c2); m(12, 6, 3, 22, PAL.c1); m(0, 2, 11, 3, PAL.c3); m(0, 9, 10, 20, PAL.void); m(9, 8, 2, 20, PAL.g2);
    m(0, 7, 10, 2, PAL.g3); m(3, 15, 5, 3, PAL.g3); m(4, 15, 3, 2, PAL.g4); m(2, 23, 1, 3, PAL.c3); m(5, 22, 1, 3, PAL.c3);
    m(14, 0, 3, 12, PAL.g2); m(17, -2, 3, 9, PAL.g3); m(0, 29, 16, 4, PAL.g3); m(0, 32, 16, 1, PAL.g0);
    R(c, 36, 33, 4, 9, PAL.g2); R(c, 32, 42, 12, 15, PAL.g1); R(c, 33, 43, 10, 13, PAL.g3); R(c, 34, 45, 8, 9, PAL.c3); R(c, 36, 47, 4, 5, PAL.g4);
    return cv;
  }

  /** Orbiting lanterns. */
  function drawOver(view, b, t, { bx }) {
    for (const s of [-1, 1]) {
      const ox = bx + Math.cos(t * 1.6 + s) * 34, oy = b.y + s * 34 + Math.sin(t * 2.3) * 5;
      view.rect(ox - 3, oy - 4, 7, 9, PAL.g1); view.rect(ox - 2, oy - 3, 5, 7, PAL.g3); view.rect(ox - 1, oy - 1, 3, 3, PAL.g4);
    }
  }

  function moth(view, x, y, t, big) {
    const f = Math.floor(t * 14) % 2 ? 1 : 0.45, w = Math.round((big ? 11 : 9) * f);
    for (const s of [-1, 1]) for (let i = 0; i < w; i++) { const tall = 9 - Math.abs(i - w * 0.6) * (8 / Math.max(3, w)); view.rect(x + s * (i + 2) - 0.5, y - tall * 0.7, 1, tall, i > w - 3 ? PAL.v1 : i % 3 ? PAL.v2 : PAL.v3); }
    view.rect(x - 1, y - 5, 3, 11, PAL.k); view.rect(x - 2, y - 6, 1, 2, PAL.v3); view.rect(x + 2, y - 6, 1, 2, PAL.v3); view.rect(x - 1, y - 3, 1, 1, '#ff4a3a'); view.rect(x + 1, y - 3, 1, 1, '#ff4a3a');
  }

  return {
    id: 'warden', order: 2, name: 'THE CRIMSON WARDEN', hp: 4, pace: 1, w: 38, h: 74, hover: 20, fallback: 'hex',
    // Works through its book: the longer a spell has gone unused, the likelier it is.
    odds: b => {
      const due = (name, base) => base * Math.min(5, b.ago(name)) ** 1.5;
      return { hex: b.turn ? due('hex', 0.6 - 0.4 * b.k) : 9, twins: due('twins', 0.8 + b.hurt), escort: due('escort', 0.8), bracket: due('bracket', 0.7 + b.k), lance: due('lance', 0.3 + b.k + b.hurt), swarm: due('swarm', 0.6), garden: due('garden', 0.7) };
    },
    begin(b) { b.blink = 1; b.hoverAt = clamp(b.shots[0].y - b.mid, -34, 34); },         // it is suddenly somewhere else
    drawOver,
    dress: { bolt(view, q, x, y, t) { moth(view, x, y, t + q.path.freq, true); } },
    moves,
    shots: {
      // Flies in formation with something that homes
      moth: {
        w: 13, h: 13, counter: null,
        sound: 'shot',
        speed: [165, 215], sparks: [PAL.v2, PAL.v3],
        draw(view, q, x, y, t) { if (y > CONFIG.ARENA_CEIL && y < CONFIG.ARENA_FLOOR) moth(view, x, y, t + q.path.y, false); },    // out of sight inside a wall
      },
    },
    sprite,
    // Something circling.
    song: { bpm: 118, root: 49, scale: 'harmonic', chords: [0, 1, 0, 4], wave: 'triangle', arp: 1.3,
      lead: ['4-5-4-2-1-----3-2-4-2-0-4-------', '7-8-7-4-3-----5-4-7-4-2-6-------'], bass: 'r...f...o...f...', drums: 'k...h.h.s...h.hh' },
  };
});
