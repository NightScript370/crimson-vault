/* THE CASTLE SENTINEL: runs you down. Get out of the way, or land on its head.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { PAL, clamp, lerp, R, makeCanvas, shot, mover } = kit;

  /** The Sentinel itself, running at the player. Its head is always the far end from its feet. */
  const RAM = { w: 48, h: 76, stand: 55 };
  const ramSpeed = m => lerp(310, 440, m.k) / m.v;
  function ram(m, at, { side = 1, style = 'charge', off = false }) {
    const v = ramSpeed(m), wind = off ? 0.1 : lerp(0.8, 0.55, m.k), from = m.home + (off ? 150 : 26);
    const pause = style === 'feint' ? 0.42 : 0, stop = from * 0.52, arrive = wind + pause + from / v;
    return mover(at - arrive, 'ram', arrive + 260 / v, (age, o) => {
      let run = Math.max(0, age - wind) * v;
      o.pose = age < wind ? 'wind' : 'dash';
      if (pause && run > from - stop) {             // digs its heels in, then comes on again
        const held = (run - (from - stop)) / v;
        if (held < pause) { run = from - stop - Math.sin(held / pause * Math.PI) * 16; o.pose = 'wind'; }
        else run -= pause * v;
      }
      o.x = off ? from - run : age < wind ? m.home + 26 * Math.sin(age / wind * Math.PI / 2) : from - run;
      let at1 = side;
      if (style === 'vault') {                      // leaps to the other walkway on the way
        const u = clamp((age - (arrive - 0.82)) / 0.36, 0, 1);
        at1 = side * (1 - 2 * u);
        if (u > 0 && u < 1) o.pose = 'leap';
      }
      o.l = RAM.stand * at1; o.up = at1 >= 0 ? 1 : -1;
      o.w = RAM.w; o.h = RAM.h; o.on = true;
    });
  }

  const moves = {
    charge: m => [ram(m, 0, {})],
    feint: m => [ram(m, 0, { style: 'feint' })],
    vault: m => [ram(m, 0, { style: 'vault' })],
    /** Shockwaves along both walkways herd you about, then it follows them in. */
    quake: m => {
      const n = 2 + Math.round(m.k * 2 + m.hurt), out = [];
      for (let i = 0; i < n; i++) out.push(shot(i * m.sp, i % 2 ? -1 : 1, 'wave'));
      return out.concat(ram(m, n * m.sp + 0.25, { side: n % 2 ? -1 : 1 }));
    },
    /** Straight through and back again along the other walkway. */
    double: m => [ram(m, 0, {}), ram(m, (m.home + 410) / ramSpeed(m) + 0.2, { side: -1, off: true })],
  };

  function sprite() {
    const cv = makeCanvas(76, 90), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 38 + x, y, w, h, k); R(c, 38 - x - w, y, w, h, k); };
    m(26, 18, 3, 12, PAL.s4); m(29, 14, 2, 8, PAL.s4);
    m(4, 66, 12, 18, PAL.s1); m(5, 66, 3, 18, PAL.s2); m(2, 82, 17, 8, PAL.s2); m(2, 82, 17, 2, PAL.s3); m(3, 71, 14, 4, PAL.g2); m(3, 71, 14, 1, PAL.g4);
    m(24, 42, 10, 22, PAL.s1); m(25, 42, 3, 22, PAL.s2); m(23, 60, 13, 11, PAL.g1); m(23, 60, 13, 3, PAL.g3); m(24, 66, 3, 5, PAL.g3);
    m(0, 34, 19, 34, PAL.c1); m(13, 36, 5, 30, PAL.c2); m(0, 38, 13, 20, PAL.s2); m(0, 38, 11, 3, PAL.s4); m(10, 41, 2, 15, PAL.s3);
    m(0, 57, 19, 3, PAL.g3); m(0, 60, 19, 1, PAL.g0); m(0, 63, 19, 5, PAL.g2); m(0, 63, 19, 1, PAL.g4);
    for (let i = 2; i < 18; i += 4) m(i, 68, 3, 6 - i / 4, PAL.c2);
    m(15, 28, 20, 15, PAL.s2); m(15, 28, 20, 3, PAL.g3); m(17, 32, 16, 2, PAL.s4); m(20, 36, 11, 4, PAL.g2); m(15, 41, 20, 2, PAL.s1);
    m(0, 9, 12, 22, PAL.s2); m(0, 9, 10, 3, PAL.s4); m(9, 12, 3, 17, PAL.s1); m(0, 17, 10, 5, PAL.void); m(3, 18, 4, 3, '#ff4a3a'); m(4, 18, 2, 1, PAL.g4);
    m(0, 24, 1, 7, PAL.void); m(3, 25, 1, 5, PAL.void); m(6, 25, 1, 4, PAL.void); m(0, 14, 12, 2, PAL.g3);
    m(11, 5, 4, 11, PAL.g2); m(14, 0, 3, 9, PAL.g3); m(16, 0, 2, 4, PAL.g4);
    R(c, 36, 0, 4, 12, PAL.c3); R(c, 37, 0, 2, 10, PAL.p1);
    R(c, 34, 44, 8, 10, PAL.g1); R(c, 35, 45, 6, 8, PAL.g3); R(c, 36, 47, 4, 4, PAL.g4);
    return cv;
  }

  /** It marches backwards in front of you: body bobs, legs alternate. */
  function drawBody(view, b, t, { img, bx, x, y, jolt }) {
    if (b.body || b.state === 'away') return charger(view, b, img, bx, t);
    const c = view.ctx;
    const cut = 67, w = img.width, half = w >> 1, step = Math.sin(b.stride * Math.PI), bob = Math.round(Math.abs(step) * 2);
    for (const [sx, k] of [[0, step], [half, -step]]) c.drawImage(img, sx, cut, half, img.height - cut, view.snap(x + jolt + sx + Math.round(k * 3)), view.snap(y + cut - Math.max(0, Math.round(k * 6))), half, img.height - cut);
    c.drawImage(img, 0, 0, w, cut + 2, view.snap(x + jolt), view.snap(y - bob), w, cut + 2);
  }

  /** The Sentinel on the attack: leaning into its run, feet on whichever walkway it is using. */
  function charger(view, b, img, x, t) {
    const c = view.ctx, away = b.state === 'away', dash = b.pose === 'dash' || b.pose === 'leap', w = img.width, h = img.height, cut = 67, half = w >> 1;
    const step = Math.sin(t * (dash ? 34 : 16)), shiver = b.pose === 'wind' ? (Math.floor(t * 40) % 2) * 2 : 0;
    const wall = b.up > 0 ? b.arena.floorY : b.arena.ceilY;
    if (dash) for (let i = 1; i < 4; i++) { c.globalAlpha = 0.28 - i * 0.07; c.save(); c.translate(view.snap(x + i * 13), view.snap(b.y)); c.scale(1, b.up); c.drawImage(img, -half, -h / 2); c.restore(); c.globalAlpha = 1; }
    c.save();
    c.translate(view.snap(x + shiver), view.snap(b.y));
    c.scale(1, b.up);
    c.rotate(away ? t * -9 : b.pose === 'wind' ? 0.1 : dash ? -0.13 : 0);
    for (const [sx, k] of [[0, step], [half, -step]]) c.drawImage(img, sx, cut, half, h - cut, -half + sx + Math.round(k * 7), -h / 2 + cut - Math.max(0, Math.round(k * 9)), half, h - cut);
    c.drawImage(img, 0, 0, w, cut + 2, -half, -h / 2, w, cut + 2);
    c.restore();
    if (away) return;
    // Dust at its heels, and the place to land.
    for (let i = 0; i < 5; i++) { const q = (t * 3 + i * 0.37) % 1; view.rect(x + 18 + q * 46, wall - b.up * (3 + q * 14 * ((i % 3) + 1) / 2), 4 - q * 2, 4 - q * 2, i % 2 ? PAL.rail : PAL.s3); }
    if (b.pose === 'wind') { const e = Math.floor(t * 14) % 2 ? 5 : 3; for (const s of [-7, 5]) view.rect(x + s - 1, b.y - b.up * 26 - e / 2, e, e, '#ff4a3a'); }
    const bob = Math.floor(t * 7) % 2 * 2, head = b.y - b.up * (h / 2 + 7 + bob);
    for (let i = 0; i < 6; i++) view.rect(x - i, head - b.up * i, i * 2 + 1, 1, i < 5 ? '#ffffff' : PAL.f1);
  }

  return {
    id: 'sentinel', order: 1, name: 'THE CASTLE SENTINEL', hp: 3, pace: 1.1, w: 40, h: 78, hover: 0, fallback: 'charge',
    // Straightforward while it is winning. Pain and frustration make it cunning.
    odds: b => {
      const temper = b.hurt + b.k + Math.min(3, b.dodged) * 0.25;
      return { charge: b.turn ? 2.2 / (1 + temper * 2) : 9, feint: 0.5 + temper * 1.4, vault: temper * 1.3, quake: 0.8 + b.k * 2, double: temper * 1.5 };
    },
    drawBody,
    moves,
    shots: {
      // The Sentinel itself: land on its head
      ram: {
        w: 48, h: 76, counter: 'stomp', slack: 13, body: true,
        sound: 'charge', lesson: ['IT CHARGES', 'GET CLEAR, OR LAND ON ITS HEAD'],
      },
    },
    sprite,
    // Heavy boots.
    song: { bpm: 132, root: 45, scale: 'harmonic', chords: [0, 0, 5, 4], wave: 'sawtooth', arp: 0.7,
      lead: ['0-0.0-2-4---2-0-5-5.5-4-4---6---', '7-7.7-6-7---4---5-4.5-7-8---6---'], bass: 'r.rrr.r.r.rrf.f.', drums: 'k..kk.s.k..kk.s.' },
  };
});
