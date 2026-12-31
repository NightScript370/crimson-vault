/* THE GOLDEN SOVEREIGN: keeps you hanging in the air between its hoops.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { PAL, clamp, lerp, R, makeCanvas, disc, shot, mover, offering } = kit;

  /**
   * Two jewels swung round the player like hula hoops. They circle in depth, so each pass goes
   * in front (large) or behind (small), one high and one low at the same moment. Both walkways
   * are struck on every beat: the only safe place is the air between them.
   */
  function hoops(m, { beats, style }) {
    const H = lerp(0.62, 0.54, m.k) * m.v, first = 1.25, reach = 115, last = first + (beats - 1) * H, spin = m.r.pick([1, -1]);
    const lean = m.r.pick([1, -1]) * lerp(13, 22, m.k), phase = m.r.range(0, 6.28);
    return [1, -1].map(who => mover(0, 'jewel', last + 0.45, (age, o) => {
      const a = Math.PI * (age - first) / H + Math.PI / 2, c = Math.cos(a) * who * spin;
      const come = clamp(age / 0.7, 0, 1), far = m.home * Math.pow(1 - come, 3);
      o.z = Math.sin(a) * who;
      o.x = far + reach * come * c;
      // hoops: two level rings. halo: one tilted ring. sway: the pair drifts up and down together.
      o.l = come * (style === 'halo' ? o.z * 79 : clamp(who * 78 + (style === 'sway' ? lean * Math.sin(age * 2.6 + phase) : 0), -81, 81));
      o.w = o.h = 22 * (1 + 0.4 * o.z);
      o.on = age > first - H * 0.4 && age < last + H * 0.35;      // a ghost until the first beat
      o.fade = age > last + H * 0.35;
    }));
  }
  const hoopsEnd = (m, beats) => 1.25 + beats * lerp(0.62, 0.54, m.k) * m.v;

  /** How long the hoops keep turning: longer late in the game, and as the Sovereign weakens. */
  const beats = m => 3 + Math.round(m.k * 2 + m.hurt * 2);

  const moves = {
    hoops: m => { const n = beats(m); return [...hoops(m, { beats: n, style: 'hoops' }), offering(m, hoopsEnd(m, n) + 0.3)]; },
    halo: m => { const n = beats(m); return [...hoops(m, { beats: n, style: 'halo' }), offering(m, hoopsEnd(m, n) + 0.3)]; },
    sway: m => { const n = beats(m); return [...hoops(m, { beats: n, style: 'sway' }), offering(m, hoopsEnd(m, n) + 0.3)]; },
    /** A sun sent through the middle of the hoops, to be returned from mid-air. */
    eclipse: m => {
      const n = beats(m) + 1, H = lerp(0.62, 0.54, m.k) * m.v;
      return [...hoops(m, { beats: n, style: 'hoops' }), shot(1.25 + H * (Math.floor(n / 2) + 0.5), 0, 'gold'), offering(m, hoopsEnd(m, n) + 0.3)];
    },
    /** A wall of shards with one way through. */
    decree: m => {
      const out = [], n = m.k + m.hurt > 0.4 ? 2 : 1;
      let gap = -m.r.range(0.6, 1);
      for (let i = 0; i < n; i++, gap = -gap) for (let l = -1; l <= 1.01; l += 0.4) if (Math.abs(l - gap) > 0.62) out.push(shot(i * m.sp * 1.9, l, 'bolt'));
      return out.concat(offering(m, n * m.sp * 1.9));
    },
  };

  function sprite() {
    const cv = makeCanvas(84, 92), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 42 + x, y, w, h, k); R(c, 42 - x - w, y, w, h, k); };
    for (let i = 0; i < 24; i++) {        // sunburst halo
      const a = i / 24 * Math.PI * 2, len = i % 2 ? 33 : 39;
      for (let r = 27; r < len; r++) R(c, Math.round(42 + Math.cos(a) * r) - 1, Math.round(38 + Math.sin(a) * r) - 1, 2, 2, r > 31 ? PAL.g1 : PAL.g2);
    }
    disc(c, 42, 38, 28, PAL.g2); disc(c, 42, 38, 26, PAL.b2); disc(c, 42, 38, 24, PAL.b1);
    for (let y = 36; y < 92; y++) {
      const w = Math.floor(12 + Math.sqrt(y - 36) * 2.6);
      for (let x = 0; x < w; x++) m(x, y, 1, 1, x > w - 3 ? PAL.g3 : x > w - 5 ? PAL.g1 : x < 6 ? ((y >> 2) % 2 ? PAL.g2 : PAL.g3) : (x + (y >> 3)) % 6 < 2 ? PAL.c1 : PAL.c3);
    }
    m(0, 40, 2, 48, PAL.g4); m(12, 38, 17, 6, PAL.g3); m(12, 38, 17, 2, PAL.g4); m(16, 44, 11, 4, PAL.g1); m(26, 34, 4, 8, PAL.g2);
    m(24, 46, 7, 12, PAL.c2); m(25, 57, 6, 6, PAL.s4);
    m(0, 18, 10, 19, PAL.s4); m(8, 20, 3, 14, PAL.s3); m(3, 25, 5, 3, PAL.void); m(4, 26, 3, 1, PAL.g3); m(0, 33, 4, 1, PAL.c3); m(0, 28, 1, 4, PAL.s3); m(5, 29, 1, 5, PAL.c3);
    m(0, 12, 13, 7, PAL.g3); m(0, 17, 13, 2, PAL.g1); m(0, 12, 13, 1, PAL.g4); m(0, 2, 2, 11, PAL.g3); m(5, 5, 3, 8, PAL.g3); m(11, 3, 3, 10, PAL.g3);
    m(0, 0, 1, 3, PAL.g4); m(6, 3, 1, 3, PAL.p1); m(12, 1, 1, 3, PAL.g4); m(3, 14, 2, 2, PAL.c3); m(9, 14, 2, 2, PAL.c3);
    R(c, 14, 20, 2, 68, PAL.g2); disc(c, 14, 17, 5, PAL.g3); disc(c, 14, 17, 3, PAL.c3); R(c, 13, 15, 2, 2, PAL.p2);
    return cv;
  }

  /** One of a pair of hoops: a jewel on its ring, larger the nearer it swings to the camera. */
  function jewel(view, q, x, y) {
    const ghost = !q.solid;
    for (let i = 14; i > 0; i--) {             // the ring it runs round, brightest just behind it
      const age = q.age - i * 0.022;
      if (age < 0) continue;
      const o = q.path.move(age), s = (1.6 + o.z) * (1.5 - i * 0.07);
      view.rect(view.playerX + o.x - s / 2, o.y - s / 2, s, s, ghost ? PAL.c1 : i > 8 ? PAL.c2 : i > 3 ? PAL.c3 : PAL.p1);
    }
    q.path.move(q.age);
    const r = Math.round((ghost ? 9 : 13) * (1 + 0.4 * q.z));
    if (q.fade && Math.floor(q.age * 30) % 2) return;
    if (ghost) { view.diamond(x, y, r, PAL.c1); view.diamond(x, y, r - 3, PAL.b1); return; }
    view.diamond(x, y, r + 1, PAL.k); view.diamond(x, y, r, PAL.c3); view.diamond(x, y, Math.round(r * 0.66), '#ff4a5a');
    view.rect(x - r * 0.45, y - r * 0.45, r * 0.4, r * 0.3, '#ffffff'); view.rect(x - 1, y - r - 3, 2, 3, PAL.g3); view.rect(x - 1, y + r + 1, 2, 3, PAL.g3);
  }

  /** Its gold is a little sun. */
  function sun(view, q, x, y, t) {
    const a0 = t * 2.4;
    for (let i = 0; i < 12; i++) { const a = a0 + i / 12 * Math.PI * 2, l = i % 2 ? 15 : 20; for (let k = 11; k < l; k += 2) view.rect(x + Math.cos(a) * k - 1, y + Math.sin(a) * k - 1, 2, 2, k > 15 ? PAL.g2 : PAL.g3); }
    for (let i = -10; i <= 10; i++) { const w = Math.floor(Math.sqrt(105 - i * i)); view.rect(x - w, y + i, w * 2 + 1, 1, Math.abs(i) > 7 ? PAL.g2 : PAL.g3); }
    view.diamond(x, y, 6, PAL.g4); view.rect(x - 1, y - 1, 3, 3, '#ffffff');
  }

  return {
    id: 'sovereign', order: 3, name: 'THE GOLDEN SOVEREIGN', hp: 4, pace: 0.96, w: 42, h: 80, hover: 10, fallback: 'hoops',
    // Keeps to a ceremony: two rites of the hoops, then a decree. Grander as it weakens.
    odds: b => {
      const rite = b.turn % 3 < 2 ? 1 : 0.05;
      return { hoops: rite * (b.turn ? 1.4 - b.hurt : 9), halo: rite * (0.7 + b.hurt), sway: rite * (0.2 + b.hurt + b.k), eclipse: rite * (b.hurt + b.k), decree: 1.05 - rite };
    },
    dress: { gold: sun },
    moves,
    shots: {
      // Half of a pair of hoops
      jewel: {
        w: 22, h: 22, counter: null,
        sound: 'hoop', lesson: ['HOOPS', 'KEEP SWITCHING TO HOVER BETWEEN THEM'],
        draw: jewel,
      },
    },
    sprite,
    // A court dance, turning like the hoops.
    song: { bpm: 138, root: 47, scale: 'harmonic', chords: [0, 4, 5, 4, 0, 3, 4, 0], wave: 'square', arp: 1.1,
      lead: ['7--4--7-8--6--4-9--7--5-8--6--4-', '7--9--b-a--8--7-6--8--6-7-------'], bass: 'r..f..o.r..f..o.', drums: 'k..h..s.k..h..s.' },
    sounds: {
      hoop(T) { T(330, 495, 0.35, 'triangle', 0.05); },
    },
  };
});
