/* THE BELL RINGER: plays a tune, then plays it again, and that time it is real.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { CONFIG, PAL, ARENA_MID, lerp, R, makeCanvas, disc, shot, mover } = kit;

  /** A peal along one half of the corridor (lane 1 or -1), or down the middle (0). */
  function toll(m, at, lane) {
    const v = lerp(310, 410, m.k) / m.v, from = m.home - 34;
    return mover(at - from / v, 'toll', (from + 230) / v, (age, o) => { o.x = from - v * age; o.l = lane * 55; o.w = 16; o.h = lane ? 76 : 66; o.on = true; });
  }
  const note = (at, lane, i) => mover(at, 'note', 0.42, (age, o) => { o.x = 96; o.l = lane * 60; o.z = i; o.w = o.h = 10; o.on = false; });
  /** First the tune, shown but harmless. Then the same tune again, and this time it is real. */
  function tune(m, lanes, beat) {
    const show = 0.36, out = lanes.map((l, i) => note(i * show, l, i)), first = lanes.length * show + 0.55 + (m.home - 34) / (lerp(310, 410, m.k) / m.v);
    lanes.forEach((l, i) => out.push(toll(m, first + i * beat, l)));
    return { out, end: first + lanes.length * beat };
  }
  const notes = (m, extra) => 3 + Math.round(m.k * 2 + m.hurt * 1.5) + (extra || 0);
  const chime = (m, at) => shot(at, m.r.range(-0.7, 0.7), 'chime');
  const moves = {
    peal: m => {
      const lanes = Array.from({ length: notes(m) }, () => m.r.pick([1, -1])), t = tune(m, lanes, m.sp * 0.95);
      return t.out.concat(chime(m, t.end + 0.35));
    },
    /** With notes down the middle, which mean: stay where you are. */
    scale: m => {
      const lanes = Array.from({ length: notes(m) }, () => m.r.pick([1, 0, -1])), t = tune(m, lanes, m.sp);
      return t.out.concat(chime(m, t.end + 0.35));
    },
    /** High, low, high, low: quick, but there is no tune to remember. */
    alarm: m => {
      const a = m.r.pick([1, -1]), t = tune(m, Array.from({ length: notes(m, 1) }, (_, i) => (i % 2 ? -a : a)), m.sp * 0.82);
      return t.out.concat(chime(m, t.end + 0.35));
    },
  };

  /** A great bell with a face, under a yoke. */
  function sprite() {
    const cv = makeCanvas(82, 90), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 41 + x, y, w, h, k); R(c, 41 - x - w, y, w, h, k); };
    m(0, 4, 32, 8, PAL.wood); m(0, 4, 32, 2, PAL.rail); m(27, 0, 7, 16, PAL.c2); m(27, 0, 7, 2, PAL.p1); m(0, 10, 6, 10, PAL.g1); m(0, 12, 3, 6, PAL.void);
    for (let y = 18; y < 72; y++) {
      const f = (y - 18) / 54, w = Math.floor(13 + 9 * Math.min(1, f * 4) + 13 * f ** 3);
      for (let x = 0; x < w; x++) m(x, y, 1, 1, x > w - 3 ? PAL.g0 : x > w * 0.66 ? PAL.g1 : x > w * 0.3 ? PAL.g2 : PAL.g3);
    }
    R(c, 26, 24, 4, 40, PAL.g4); m(0, 28, 23, 2, PAL.g0); m(0, 62, 29, 2, PAL.g0); m(0, 72, 37, 5, PAL.g3); m(0, 72, 37, 1, PAL.g4); m(0, 76, 37, 2, PAL.g0);
    m(5, 36, 9, 8, PAL.void); m(8, 38, 4, 4, '#ff4a3a'); m(9, 38, 2, 2, PAL.g4); m(4, 33, 11, 2, PAL.g0); m(13, 34, 3, 2, PAL.g0);
    m(0, 50, 12, 7, PAL.void); for (let x = 1; x < 12; x += 4) m(x, 50, 2, 3, PAL.s4);
    m(0, 78, 4, 4, PAL.g1); disc(c, 41, 84, 6, PAL.s1); disc(c, 40, 83, 4, PAL.s2);
    return cv;
  }

  /** It swings from its yoke, harder as it rings. */
  function drawBody(view, b, t, { img, bx, y, jolt }) {
    const c = view.ctx;
    c.save(); c.translate(view.snap(bx + jolt), view.snap(y + 8)); c.rotate(Math.sin(t * (b.state === 'attack' ? 7 : 2)) * (0.05 + b.casting * 0.16)); c.drawImage(img, -img.width / 2, -8); c.restore();
    for (const s of [-1, 1]) view.rect(bx + s * 28, CONFIG.ARENA_CEIL, 2, Math.max(0, y - CONFIG.ARENA_CEIL + 4), PAL.s2);
  }

  /** A rehearsal: which half will ring. */
  function drawNote(view, q, x, y, t) {
    const W = view.W;
    const k = 1 - q.age / 0.42, r = 12 + (1 - k) * 20, high = y < ARENA_MID - 10, low = y > ARENA_MID + 10;
    view.ctx.globalAlpha = 0.3 * k; view.rect(0, high ? CONFIG.ARENA_CEIL : low ? ARENA_MID + 16 : ARENA_MID - 33, W, high || low ? 77 : 66, PAL.g3); view.ctx.globalAlpha = 1;
    for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; view.rect(x + Math.cos(a) * r - 1, y + Math.sin(a) * r - 1, 2, 2, PAL.g3); }
    view.diamond(x - 3, y + 6, 5, PAL.g4); view.rect(x + 1, y - 10, 2, 16, PAL.g4); view.rect(x + 1, y - 10, 7, 3, PAL.g4);
  }

  function drawToll(view, q, x, y, t) {
    const h = q.bh;
    for (let k = 0; k < 4; k++) for (let i = -h / 2; i < h / 2; i += 3) { const f = 1 - (i / (h / 2)) ** 2; view.rect(x - 6 + k * 8 - f * 9 + 5, y + i, k ? 3 : 6, 3, k ? [0, PAL.g3, PAL.g2, PAL.g1][k] : (i / 3 + Math.floor(t * 20)) % 4 ? '#ff7a3a' : PAL.g4); }
  }

  function drawChime(view, q, x, y, t) {
    const r = 14 + Math.floor(t * 10) % 3;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + t * 3; view.rect(x + Math.cos(a) * r - 1, y + Math.sin(a) * r - 1, 3, 3, i % 2 ? PAL.g2 : PAL.g4); }
    for (let i = -8; i < 8; i++) { const w = i < 5 ? 3 + (i + 8) * 0.42 : 10; view.rect(x - w, y + i, w * 2, 1, i > 4 ? PAL.g2 : PAL.g3); } view.rect(x - 4, y - 5, 2, 9, PAL.g4); view.rect(x - 2, y + 8, 4, 3, PAL.g1);
  }

  /** The tune can be followed by ear: high notes strike the ceiling, low ones the floor. */
  const pitch = x => [392, 587, 880][Math.sign(x) + 1];

  return {
    id: 'ringer', order: 5, name: 'THE BELL RINGER', hp: 4, pace: 1, w: 56, h: 74, hover: 6, fallback: 'peal',
    // Verse, verse, chorus.
    odds: b => (b.turn % 3 === 2 ? { alarm: 4, scale: 1 } : { peal: b.turn ? 1.4 - b.hurt : 9, scale: 0.5 + b.hurt + b.k, alarm: 0.1 }),
    drawBody,
    moves,
    shots: {
      // A peal that fills half the corridor
      toll: {
        w: 16, h: 76, counter: null,
        sound: 'toll',
        draw: drawToll,
      },
      // A rehearsal: never touches anyone
      note: {
        w: 10, h: 10, counter: null,
        sound: 'note', lesson: ['LISTEN', 'REMEMBER THE TUNE. IT COMES BACK FOR REAL'],
        draw: drawNote,
      },
      chime: {
        w: 20, h: 20, counter: 'reflect',
        lesson: ['GOLD', 'SWITCH GRAVITY JUST AS IT REACHES YOU'],
        speed: [170, 220], draw: drawChime,
      },
    },
    sprite,
    // Change-ringing.
    song: { bpm: 120, root: 48, scale: 'minor', chords: [0, 0, 3, 4], wave: 'triangle', arp: 0.4, bells: true,
      lead: ['7-6-4-5-4-3-2-1-7-5-3-6-8-7-6-4-', '7-5-4-6-2-4-0-3-5-7-3-2-4-1-6-8-'], bass: 'r.......r.......', drums: 'k.......s.......' },
    sounds: {
      note(T, N, x) { const p = pitch(x); T(p, p, 0.32, 'triangle', 0.1); T(p * 2, p * 2, 0.12, 'sine', 0.04); },
      toll(T, N, x) { const p = pitch(x); T(p, p * 0.995, 0.7, 'triangle', 0.12); T(p * 2.76, p * 2.7, 0.3, 'sine', 0.05); T(p / 2, p / 2, 0.4, 'square', 0.02); },
    },
  };
});
