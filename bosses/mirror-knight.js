/* THE MIRROR KNIGHT: does whatever the player did ECHO seconds ago, and lets its blades go from there.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { HH, PAL, ARENA_MID, clamp, lerp, R, makeCanvas, mover, slash, cut, ECHO } = kit;

  /** Thorns creeping in along a walkway. They reach the Knight first, and it does not look where it is going. */
  function thorns(m, at, lane) {
    const v = lerp(165, 215, m.k) / m.v, from = m.home + 150;
    return { ...mover(at - from / v, 'thorn', (from + 260) / v, (age, o) => { o.x = from - v * age; o.l = lane * 80; o.w = o.h = 26; o.on = true; }), trap: 150 / v - ECHO };
  }
  const moves = {
    /** After only two blades the thorns wait longer: otherwise the first blade pins the player away from them. */
    echo: m => {
      const n = 2 + Math.round(m.k + m.hurt), g = cut(m), out = [];
      for (let i = 0; i < n; i++) out.push(slash(i * g, i));
      return out.concat(thorns(m, n * g + (n > 2 ? 0.5 : 1.5), m.r.pick([1, -1])));
    },
    snare: m => {
      const g = cut(m), a = m.r.pick([1, -1]);
      return [thorns(m, 0, a), slash(g * 0.8, 0), thorns(m, g * 2, -a), slash(g * 2.8, 1)];
    },
    /** Blade after blade, and the last of them can be knocked back. */
    duel: m => {
      const n = 2 + Math.round(m.k * 2 + m.hurt), g = cut(m), out = [];
      for (let i = 0; i < n; i++) out.push(slash(i * g, i, i === n - 1 ? 'riposte' : 'slash'));
      return out;
    },
    parade: m => { const g = cut(m), a = m.r.pick([1, -1]); return [slash(0, 0, 'riposte'), thorns(m, g, a), slash(g * 2, 0, 'riposte')]; },
  };

  /** Silver plate, a looking-glass for a face, and a crescent blade. */
  function sprite() {
    const cv = makeCanvas(60, 62), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 30 + x, y, w, h, k); R(c, 30 - x - w, y, w, h, k); };
    for (let y = 20; y < 56; y++) { const w = 9 + Math.floor((y - 20) * 0.32) + (y % 5 === 0 ? 1 : 0); R(c, 32, y, w, 1, y % 4 ? PAL.t1 : PAL.s0); }     // cloak, trailing behind
    m(2, 42, 6, 15, PAL.s2); m(2, 42, 2, 15, PAL.s3); m(1, 56, 9, 6, PAL.s3); m(1, 56, 9, 2, PAL.s4); m(2, 48, 6, 2, PAL.t2);
    m(0, 22, 11, 21, PAL.s2); m(0, 22, 9, 3, PAL.s4); m(0, 26, 8, 12, PAL.s3); m(0, 38, 11, 4, PAL.s1); m(0, 41, 11, 1, PAL.t2);
    m(10, 21, 8, 8, PAL.s3); m(10, 21, 8, 2, PAL.s4); m(12, 29, 5, 12, PAL.s2); m(12, 39, 6, 5, PAL.s4);
    m(0, 3, 9, 18, PAL.s3); m(0, 1, 7, 3, PAL.s4); m(8, 6, 2, 12, PAL.s1);
    m(0, 6, 7, 12, PAL.t1); m(0, 6, 7, 1, PAL.s4); for (let i = 0; i < 6; i++) R(c, 25 + i, 15 - i, 3, 2, i % 3 ? PAL.t2 : PAL.t3);              // the mirror
    m(9, 0, 3, 9, PAL.s4); m(12, -1, 2, 5, PAL.t3);
    for (let i = 0; i < 30; i++) { const x = 9 - Math.round(Math.sin(i / 29 * Math.PI) * 8); R(c, x, 14 + i, 4, 1, PAL.t2); R(c, x, 14 + i, 2, 1, '#ffffff'); }
    R(c, 9, 40, 5, 4, PAL.g2);
    return cv;
  }

  function thorn(view, q, x, y, t) {
    const s = y > ARENA_MID ? 1 : -1, base = y + s * 13;
    for (let i = 0; i < 5; i++) for (let j = 0; j < [16, 24, 28, 22, 14][i]; j += 2) { const px = x - 14 + i * 7 + Math.sin(j * 0.4 + i) * 2, w = Math.max(1, 5 - j * 0.16); view.rect(px - w / 2, s > 0 ? base - j - 2 : base + j, w, 2, j > 16 ? PAL.p2 : i % 2 ? PAL.moss : PAL.moss2); if (j % 8 === 4) view.rect(px + (i % 2 ? 2 : -5), s > 0 ? base - j - 2 : base + j, 3, 2, PAL.p1); }
  }

  /** It copies the player's footing, with a silver after-image. */
  function draw(view, b, t) {
    if (b.state === 'dead') return false;
    const art = view.art.boss.knight, img = b.flash > 0 && Math.floor(b.flash * 8) % 2 ? art.white : art.img, c = view.ctx, bx = view.playerX + b.lead;
    const up = Math.abs(b.up) < 0.25 ? 0.25 * (Math.sign(b.up) || 1) : b.up, lean = b.casting * -0.25;
    for (const [dx, alpha] of [[14, 0.15], [7, 0.3], [0, 1]]) { c.globalAlpha = alpha; c.save(); c.translate(view.snap(bx + dx), view.snap(b.y + Math.round(Math.abs(Math.sin(b.stride * Math.PI)) * 2))); c.rotate(lean); c.scale(1, up); c.drawImage(img, -img.width / 2, -img.height / 2); c.restore(); }
    c.globalAlpha = 1;
    if (Math.floor(t * 6) % 9 === 0) view.rect(bx - 6, b.y - 18 * up, 3, 3, '#ffffff');
    return true;
  }

  return {
    id: 'knight', order: 4, name: 'THE MIRROR KNIGHT', hp: 3, pace: 1, w: 40, h: 60, hover: 1, fallback: 'duel',
    // Takes its cue from the player: plain copying at first, then cleverer uses of it.
    odds: b => ({ echo: b.turn ? 1.2 : 9, snare: 0.5 + b.hurt + b.dodged * 0.2, duel: 0.8 + b.k, parade: b.hurt + b.k }),
    /** The Mirror Knight stands wherever the player stood a moment ago. */
    place(b) {
      const y = b.past[b.now], side = clamp((y - b.mid) / 30, -1, 1);
      b.up = side || 1; b.y = y - side * (b.type.h / 2 - HH);
    },
    draw,
    moves,
    shots: {
      // Hurts whoever is standing there, knights included
      thorn: {
        w: 26, h: 26, counter: null,
        sound: 'thorn', lesson: ['THORNS', 'THE KNIGHT COPIES YOU. LEAD IT ONTO THEM'],
        draw: thorn,
      },
    },
    sprite,
    // A tune answered by itself a moment later: see `echo`.
    song: { bpm: 128, root: 52, scale: 'dorian', chords: [0, 6, 5, 6], wave: 'square', arp: 0.6, echo: 4,
      lead: ['0-2-4---....6-4-5---....4-2-1---', '7-6-4---....5-4-2---....1-2-0---'], bass: 'r.r...o.r.r...f.', drums: 'k.hhs.h.k.hhs.hh' },
    sounds: {
      thorn(T, N) { for (let i = 0; i < 4; i++) N(2600, 1200, 0.06, 0.22, 'bandpass', i * 0.06); },
    },
  };
});
