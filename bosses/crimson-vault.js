/* THE CRIMSON VAULT: the corridor itself. Every fourth fight is against it.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { CONFIG, PAL, ARENA_MID, clamp, lerp, R, makeCanvas, disc, shot, mover, offering } = kit;

  /** One half of the corridor slams shut. It shivers and sheds dust first. */
  const slab = (m, at, side) => {
    const warn = lerp(0.8, 0.62, m.k) * m.v, hold = 0.34;
    return mover(at - warn, 'slab', warn + hold + 0.3, (age, o) => {
      const out = clamp((age - warn) / 0.08, 0, 1) * (1 - clamp((age - warn - hold) / 0.3, 0, 1));
      o.z = age < warn ? -age / warn : out; o.h = Math.max(1, 92 * out); o.w = 900; o.x = 0; o.l = side * (93 - o.h / 2); o.on = out > 0;
      if (o.z < 0) o.z = 0; o.pose = age < warn ? 'warn' : 'slam'; o.fade = age < warn;
    });
  };
  /** Spikes along both walkways at once, for a blink. Be in the air. */
  const teeth = (m, at) => [1, -1].map(side => mover(at - 0.9, 'teeth', 1.12, (age, o) => {
    o.x = 0; o.l = side * 86.5; o.w = 900; o.h = 13; o.on = age > 0.9; o.pose = o.on ? 'out' : 'warn'; o.fade = !o.on;
  }));
  /** The eye opens at the end of every ordeal, and weeps gold or a lotus. */
  const moves = {
    press: m => {
      const n = 3 + Math.round(m.k * 2 + m.hurt * 2), g = Math.max(0.62, m.sp * 0.95), out = [];
      for (let i = 0; i < n; i++) out.push(slab(m, i * g, m.r.pick([1, -1])));
      return out.concat(offering(m, n * g + 0.9));
    },
    jaws: m => {
      const g = Math.max(0.8, m.sp * 1.25), s = m.r.pick([1, -1]);
      return [...teeth(m, 0), slab(m, g, s), ...teeth(m, g * 2.1), offering(m, g * 2.1 + 1.3)];
    },
    machinery: m => {
      const s = m.r.pick([1, -1]), g = m.sp;
      return [shot(0, m.r.range(-0.3, 0.3), 'blade', { wave: 46 * s }), slab(m, g * 1.2, s), shot(g * 2.4, m.r.range(-0.3, 0.3), 'blade', { wave: -46 * s }), slab(m, g * 3.6, -s), offering(m, g * 3.6 + 1.2)];
    },
    glare: m => [shot(0, 0, 'seeker', { fast: true, slot: 0 }), slab(m, m.sp * 1.3, m.r.pick([1, -1])), shot(m.sp * 2.8, 0, 'seeker', { fast: true, slot: 1 }), offering(m, m.sp * 2.8 + 1.4)],
  };

  /** The great door at the end of the corridor. The eye is drawn live. */
  function sprite() {
    const cv = makeCanvas(104, 176), c = cv.getContext('2d');
    R(c, 0, 0, 104, 176, PAL.s0); R(c, 3, 0, 98, 176, PAL.s1); R(c, 3, 0, 4, 176, PAL.s2); R(c, 97, 0, 4, 176, PAL.k2);
    for (let y = 6; y < 176; y += 16) for (const x of [9, 90]) { R(c, x, y, 5, 5, PAL.g1); R(c, x, y, 4, 4, PAL.g3); R(c, x, y, 2, 2, PAL.g4); }
    disc(c, 52, 88, 46, PAL.k); disc(c, 52, 88, 44, PAL.g1); disc(c, 51, 87, 42, PAL.g3); disc(c, 52, 88, 39, PAL.c1); disc(c, 52, 88, 36, PAL.c2);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; for (let q = 28; q < 36; q++) R(c, Math.round(52 + Math.cos(a) * q) - 2, Math.round(88 + Math.sin(a) * q) - 2, 4, 4, q > 33 ? PAL.g4 : PAL.g2); }
    disc(c, 52, 88, 26, PAL.g1); disc(c, 52, 88, 24, PAL.void);
    for (const y of [12, 146]) { R(c, 20, y, 64, 18, PAL.k); R(c, 22, y + 2, 60, 14, PAL.c1); for (let i = 0; i < 7; i++) R(c, 25 + i * 8, y + 4, 4, 10, i % 2 ? PAL.s3 : PAL.s4); }
    return cv;
  }

  /** The eye opens when it has something to give. */
  function drawOver(view, b, t, { bx, jolt }, game) {
    const open = b.casting > 0 || b.hp / b.maxHp < 0.99 || b.state === 'attack' ? 1 : 0.35, h = Math.max(2, Math.round(17 * (Math.sin(t * 0.9) > 0.985 ? 0.1 : open)));
    for (let i = -h; i <= h; i++) { const w = Math.floor(23 * Math.sqrt(1 - (i / (h + 1)) ** 2)); view.rect(bx - w + jolt, b.y + i, w * 2, 1, Math.abs(i) > h - 3 ? PAL.p2 : PAL.s4); }
    if (h > 6) { const ly = clamp((game.player.y - b.y) / 9, -7, 7), lx = bx - 9 + jolt; view.diamond(lx, b.y + ly, 9, PAL.c3); view.diamond(lx, b.y + ly, 6, '#ff4a3a'); view.rect(lx - 1, b.y + ly - 5, 3, 11, PAL.k); view.rect(lx - 4, b.y + ly - 3, 2, 2, '#ffffff'); }
  }

  function drawSlab(view, q, x, y, t, game) {
    const W = view.W;
    const s = y > ARENA_MID ? 1 : -1, wall = s > 0 ? CONFIG.ARENA_FLOOR : CONFIG.ARENA_CEIL, warn = q.pose === 'warn';
    if (warn) {
      view.ctx.globalAlpha = 0.16 + (Math.floor(t * 12) % 2) * 0.12; view.rect(0, s > 0 ? wall - 92 : wall, W, 92, '#ff4a3a'); view.ctx.globalAlpha = 1;
      for (let i = 0; i < W; i += 14) { view.rect(i + Math.floor(t * 40) % 14, wall - s * 92 - 1, 8, 2, '#ff4a3a'); const f = (t * 2 + i * 0.13) % 1; view.rect(i, wall - s * f * 34, 2, 2, PAL.s3); }
      return;
    }
    const h = q.bh, top = s > 0 ? wall - h : wall;
    view.rect(0, top, W, h, PAL.s1);
    for (let i = -(Math.floor(game.player.x) % 48); i < W; i += 48) { view.rect(i, top, 2, h, PAL.s0); view.rect(i + 2, top, 2, h, PAL.s2); view.rect(i + 20, s > 0 ? top + 16 : top + h - 24, 8, 8, PAL.g2); view.rect(i + 20, s > 0 ? top + 16 : top + h - 24, 6, 2, PAL.g4); }
    view.rect(0, s > 0 ? top : top + h - 7, W, 7, PAL.g2); view.rect(0, s > 0 ? top : top + h - 7, W, 2, PAL.g4);
  }

  function drawTeeth(view, q, x, y, t, game) {
    const W = view.W;
    const s = y > ARENA_MID ? 1 : -1, wall = s > 0 ? CONFIG.ARENA_FLOOR : CONFIG.ARENA_CEIL, tall = q.solid ? 15 : 3 + Math.floor(t * 14) % 2;
    for (let i = -(Math.floor(game.player.x) % 12); i < W; i += 12) for (let j = 0; j < tall; j += 2) { const w = q.solid ? 10 * (1 - j / tall) + 1 : 3; view.rect(i + 6 - w / 2, s > 0 ? wall - j - 2 : wall + j, w, 2, q.solid ? (j > 9 ? '#ffffff' : PAL.s3) : '#ff4a3a'); }
  }

  function drawBlade(view, q, x, y, t) {
    view.ctx.save(); view.ctx.translate(view.snap(x), view.snap(y)); view.ctx.rotate(-t * 9);
    for (let i = 0; i < 8; i++) { view.ctx.rotate(Math.PI / 4); view.ctx.fillStyle = PAL.s4; view.ctx.fillRect(9, -3, 6, 4); }
    view.ctx.restore(); view.diamond(x, y, 13, PAL.s2); view.diamond(x, y, 9, PAL.s1); view.diamond(x, y, 5, PAL.c3); view.rect(x - 1, y - 1, 3, 3, PAL.g3);
  }

  return {
    id: 'vault', order: 9, name: 'THE CRIMSON VAULT', hp: 5, pace: 1.05, w: 70, h: 120, hover: 1, fallback: 'press', finale: true,
    // The corridor itself, in order: every part of the machine takes its turn.
    odds: b => { const o = { press: 0.3, jaws: 0.3, machinery: 0.3, glare: 0.3 }; o[['press', 'jaws', 'machinery', 'glare'][b.turn % 4]] = 4; return o; },
    drawOver,
    moves,
    shots: {
      slab: {
        w: 900, h: 90, counter: null,
        sound: 'rumble', lesson: ['THE WALLS MOVE', 'GET TO THE OTHER HALF'],
        draw: drawSlab,
        armed(game) { game.audio.play('slam'); game.kick(0.8, 0, null); },
      },
      teeth: {
        w: 900, h: 13, counter: null,
        sound: 'rumble', lesson: ['TEETH', 'BE IN THE AIR WHEN THEY BITE'],
        draw: drawTeeth,
        armed(game, q) { if (q.y >= ARENA_MID) { game.audio.play('teeth'); game.kick(0.4, 0, null); } },         // they come in pairs
      },
      blade: {
        w: 24, h: 24, counter: null,
        sound: 'blade',
        speed: [180, 240], draw: drawBlade,
      },
    },
    sprite,
    song: { bpm: 140, root: 43, scale: 'phrygian', chords: [0, 0, 1, 1, 5, 5, 4, 6], wave: 'sawtooth', arp: 1.1,
      lead: ['0---4---3-1-0---1---5---4-3-1---', '5-7-9---8-7-5---4-6-8---b---a---'], bass: 'rrr.rrr.rrr.o.f.', drums: 'k.kkh.s.k.kks.ss' },
    sounds: {
      rumble(T, N) { N(240, 110, 0.6, 0.3, 'lowpass'); },
      slam(T, N) { N(1800, 90, 0.35, 0.35, 'lowpass'); T(110, 34, 0.3, 'square', 0.09); },
      teeth(T, N) { N(6000, 2500, 0.09, 0.2); T(900, 300, 0.09, 'square', 0.05); },
      blade(T, N) { N(3000, 3800, 0.4, 0.1); },
    },
  };
});
