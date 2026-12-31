/* THE GRAVITY THIEF: turns gravity over, and throws weights that fall whichever way you do.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { PAL, CollisionSystem, R, makeCanvas, shot, mover } = kit;

  /** At this moment, whichever way the player falls, they fall the other. Counted down from a long way off. */
  const flip = at => ({ ...mover(at, 'flip', 0.1, () => {}), tele: 1.25 });
  /** A stolen weight. It drops wherever the player drops. */
  const orb = (at, slot, lane = 0) => shot(at, lane, 'orb', { slot, fall: 150 });
  const moves = {
    heist: m => { const l = m.r.pick([1, -1]); return [flip(0), shot(0.55, l, 'wave'), orb(1.9, 0)]; },
    weights: m => [orb(0, 0, m.r.range(-1, 1)), orb(m.sp * 1.7, 1, m.r.range(-1, 1))],
    double_cross: m => {
      const l = m.r.pick([1, -1]), g = 1.05 * m.v;
      return [flip(0), shot(0.55, l, 'wave'), flip(g), shot(g + 0.55, m.r.pick([l, -l]), 'wave'), orb(g + 1.8, 0)];
    },
    /** The flip comes while a weight is already on its way. */
    pickpocket: m => [orb(0, 0), flip(m.sp), shot(m.sp + 0.55, m.r.pick([1, -1]), 'bolt'), orb(m.sp + 1.9, 1)],
  };

  function sprite() {
    const cv = makeCanvas(72, 78), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 36 + x, y, w, h, k); R(c, 36 - x - w, y, w, h, k); };
    for (let y = 24; y < 78; y++) { const f = (y - 24) / 54, w = Math.floor(8 + 20 * Math.sin(f * 2.2)); for (let x = 0; x < w; x++) if (y < 74 - (x * 5 % 9)) m(x, y, 1, 1, x > w - 3 ? PAL.v2 : (x + (y >> 3)) % 6 < 2 ? PAL.s0 : PAL.v1); }
    m(0, 26, 13, 5, PAL.t1); m(0, 26, 13, 1, PAL.t2); m(6, 31, 4, 14, PAL.t1);
    m(0, 8, 11, 18, PAL.s1); m(0, 14, 10, 6, PAL.void); m(3, 15, 5, 3, PAL.t2); m(4, 15, 2, 2, PAL.t3); m(0, 20, 10, 5, PAL.v1); m(0, 20, 10, 1, PAL.v2);
    m(0, 0, 9, 8, PAL.v1); m(0, 6, 19, 3, PAL.v2); m(0, 5, 9, 2, PAL.t2);
    m(17, 40, 7, 6, PAL.s4); m(22, 38, 4, 3, PAL.s4);
    R(c, 32, 36, 8, 8, PAL.k); for (let i = 0; i < 4; i++) { R(c, 36 - i, 34 + i, i * 2, 1, PAL.t3); R(c, 36 - i, 47 - i, i * 2, 1, PAL.t2); }
    return cv;
  }

  /** Stolen arrows, all pointing different ways. */
  function drawOver(view, b, t, { bx }) {
    for (let i = 0; i < 5; i++) {
      const a = t * 1.3 + i * 1.257, ox = bx + Math.cos(a) * 44, oy = b.y + Math.sin(a) * 30, up = (i + Math.floor(t * 1.5)) % 2 ? 1 : -1;
      for (let k = 0; k < 5; k++) view.rect(ox - k, oy + up * (k - 4), k * 2 + 1, 1, PAL.t2);
      view.rect(ox - 1, Math.min(oy, oy + up * 4), 3, 5, PAL.t1);
    }
  }

  /** Three, two, one: a ring closing on the player, with an arrow showing which way they will be thrown. */
  function countdown(view, game, left, tele, t) {
    const p = game.player, x = view.playerX, r = 18 + left / tele * 44, n = Math.ceil(left / tele * 3), col = n === 1 ? '#ffffff' : PAL.t2;
    for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + t; view.rect(x + Math.cos(a) * r - 1, p.y + Math.sin(a) * r - 1, 3, 3, i % 2 ? col : PAL.v2); }
    const to = -p.g, ay = p.y + to * (30 + Math.floor(t * 10) % 3);
    for (let i = 0; i < 9; i++) view.rect(x - i, ay + to * (8 - i), i * 2 + 1, 1, col);
    view.rect(x - 3, Math.min(ay, ay - to * 8), 7, 8, col);
    for (let i = 0; i < n; i++) view.rect(x - n * 4 + i * 8, p.y - to * 30, 5, 5, PAL.g4);
  }

  /** It has turned the player over. */
  function happens(game) {
    const p = game.player;
    CollisionSystem.forceFlip(p);
    game.audio.play('flip'); game.kick(0.7, 0.3, PAL.t2);
    game.particles.burst(p.x, p.y, 26, 160, [PAL.t2, PAL.t3, PAL.v3], 0.45, 2, 0);
  }

  function drawOrb(view, q, x, y, t, game) {
    const g = game.player.g;
    for (let i = 1; i < 5; i++) view.rect(x - 7 + i, y - g * (8 + i * 5), 14 - i * 2, 3, i > 2 ? PAL.t1 : PAL.t2);
    view.diamond(x, y, 13, PAL.k); view.diamond(x, y, 12, PAL.v1); view.diamond(x, y, 9, PAL.g3); view.diamond(x, y, 6, PAL.g4);
    for (let i = 0; i < 4; i++) view.rect(x - i, y + g * (3 - i), i * 2 + 1, 1, PAL.v1);
  }

  return {
    id: 'thief', order: 7, name: 'THE GRAVITY THIEF', hp: 4, pace: 1.05, w: 40, h: 66, hover: 24, fallback: 'weights',
    // An opportunist: the more you have been getting away, the more it steals.
    odds: b => ({ weights: b.turn ? 0.9 : 9, heist: b.turn ? 1.4 : 0, pickpocket: b.turn > 1 ? 0.4 + b.k + b.hurt : 0, double_cross: b.turn > 1 ? 0.2 + b.k + b.hurt * 1.4 : 0 }),
    drawOver,
    moves,
    shots: {
      // Gravity itself turns over
      flip: {
        w: 0, h: 0, counter: null,
        flips: true, happens, warn: countdown,
      },
      orb: {
        w: 18, h: 18, counter: 'reflect',
        sound: 'orb', lesson: ['STOLEN WEIGHT', 'IT FALLS WITH YOU. SWITCH AS IT ARRIVES'],
        speed: [150, 195], draw: drawOrb,
      },
    },
    sprite,
    // Slips up a step halfway through, when nobody is looking.
    song: { bpm: 122, root: 48, scale: 'dorian', chords: [0, 3, 0, 4], wave: 'square', arp: 0.9, slip: 2,
      lead: ['..0-2.4.-.3.2-0-..3-5.7.-.5.3---', '..7-6.4.-.6.4-2-..1-3.5.-.4-----'], bass: 'r..r..f.o..o..f.', drums: 'k..h.hs..h.k.hs.' },
    sounds: {
      flip(T, N) { N(400, 4000, 0.3, 0.12); T(200, 1600, 0.22, 'sawtooth', 0.05); },
      orb(T) { T(140, 90, 0.35, 'sine', 0.08); T(420, 280, 0.2, 'triangle', 0.04); },
    },
  };
});
