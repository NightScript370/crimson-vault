/* THE TWIN JESTERS: juggle a lit bomb past you. Knock it back as the gold ring closes.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonBosses = globalThis.CrimsonBosses || []).push(kit => {
  'use strict';
  const { CONFIG, DT, PAL, ARENA_MID, clamp, lerp, CollisionSystem, R, makeCanvas, shot, mover } = kit;

  const JESTER_X = 104;
  /**
   * A lit bomb thrown to and fro between the twins. It passes close by the player on the way:
   * that is the moment to knock it back. If nobody does, it goes off in the hands of whoever
   * has it, taking that half of the corridor with it.
   */
  function juggle(m, at, { tosses, beat, hold = 0.5, tag }) {
    const s0 = m.r.pick([1, -1]), come = 0.7, end = come + tosses * beat + hold, last = tosses % 2 ? -s0 : s0;
    const bomb = { ...mover(at, 'firebomb', end, (age, o) => {
      const t = age - come, i = clamp(Math.floor(t / beat), 0, tosses), u = i >= tosses ? 0 : clamp((t - i * beat) / (beat * 0.72), 0, 1), s = (i % 2 ? -s0 : s0);
      const arrive = clamp(age / come, 0, 1);
      o.x = lerp(m.home, JESTER_X, 1 - (1 - arrive) ** 2) - (JESTER_X - 6) * Math.pow(Math.sin(Math.PI * u), 0.55);
      o.l = s * 58 * (t < 0 ? 1 : Math.cos(Math.PI * u));
      o.w = o.h = 18; o.on = true; o.z = 0; o.fade = end - age < 0.8; o.pose = s > 0 ? 'near' : 'far';
    }), tag };
    const boom = { ...mover(at + end, 'blast', 0.4, (age, o) => { o.x = 50; o.l = last * 49; o.w = 220; o.h = 88; o.on = age < 0.3; o.z = age; }), unless: tag };
    return [bomb, boom];
  }
  const tempo = m => lerp(0.92, 0.72, m.k) * m.v * (m.hurt >= 0.5 ? 0.88 : 1);      // the one left alone hurries
  const moves = {
    toss: m => juggle(m, 0, { tosses: 2 + m.r.int(0, 1) + Math.round(m.k), beat: tempo(m), tag: 'a' }),
    /** Held just that bit longer than you would like. */
    tease: m => juggle(m, 0, { tosses: 1 + m.r.int(0, 2), beat: tempo(m), hold: 1.1, tag: 'a' }),
    cards: m => {
      const b = tempo(m), out = juggle(m, 0, { tosses: 3, beat: b, tag: 'a' });
      for (let i = 0; i < 2; i++) out.push(shot(0.7 + b * (i + 0.95), m.r.pick([1, -1]) * m.r.range(0.6, 1), 'bolt'));
      return out;
    },
    encore: m => { const b = tempo(m); return juggle(m, 0, { tosses: 1, beat: b, tag: 'a' }).concat(juggle(m, 1.9 + b, { tosses: 2, beat: b, tag: 'b' })); },
  };

  /** Drawn once. Its twin hangs from the ceiling in the other colour. */
  function sprite() {
    const cv = makeCanvas(54, 62), c = cv.getContext('2d'), h = (x, y, w, ht, a, b) => { R(c, 27, y, 0, 0, a); R(c, 27 + x, y, w, ht, a); R(c, 27 - x - w, y, w, ht, b); };
    const A = PAL.c3, B = PAL.g3;
    h(2, 44, 6, 12, A, B); h(2, 54, 9, 4, B, A); h(10, 51, 4, 4, B, A); h(13, 48, 3, 3, PAL.g4, PAL.g4);
    h(0, 28, 10, 17, A, B); for (let y = 28; y < 45; y += 6) { h(0, y, 5, 3, B, A); h(5, y + 3, 5, 3, B, A); }
    h(9, 28, 6, 4, B, A); h(13, 31, 4, 10, A, B); h(13, 40, 5, 5, PAL.s4, PAL.s4);
    for (let i = 0; i < 6; i++) h(i * 2, 25 + (i % 2), 2, 4, PAL.s4, PAL.s3);
    h(0, 11, 9, 14, PAL.s4, PAL.s4); h(3, 15, 3, 4, PAL.k, PAL.k); h(3, 19, 1, 3, A, A); h(0, 21, 6, 1, PAL.k, PAL.k); h(6, 20, 1, 1, PAL.k, PAL.k);
    for (let i = 0; i < 9; i++) { h(0, 11 - i, 10 - Math.floor(i / 2), 1, A, B); h(8 + i, 9 - Math.round(Math.sin(i / 8 * 2.6) * 7), 4, 5, A, B); }
    h(17, 8, 5, 5, PAL.g4, PAL.g4); R(c, 25, 0, 4, 4, PAL.g4);
    return cv;
  }

  /** One on each walkway. Below half health there is only one left. */
  function draw(view, b, t) {
    const art = view.art.boss.jesters, c = view.ctx, alone = b.hp / b.maxHp <= 0.5, bx = view.playerX + b.lead, bomb = b.shots.find(s => s.kind === 'firebomb');
    for (const s of [1, -1]) {
      const dead = b.state === 'dead', gone = alone && s < 0 && !dead;
      const img = b.flash > 0 && Math.floor(b.flash * 8) % 2 ? art.white : art.img, wall = s > 0 ? b.arena.floorY : b.arena.ceilY;
      const hop = Math.abs(Math.sin(t * (b.near > 0.5 ? 9 : 5) + s)) * 5, fall = dead ? b.time ** 2 * 190 : 0;
      if (dead && s < 0 && alone) continue;
      c.save();
      c.globalAlpha = gone ? 0.35 : dead ? clamp(1.4 - b.time, 0, 1) : 1;           // the lost twin fights on as a ghost
      c.translate(view.snap(bx + s * 5 * (1 - b.near)), view.snap(wall - s * (img.height / 2 + hop) + fall * s));
      c.scale(s, s); c.rotate(dead ? b.time * 7 : bomb && b.near > 0.5 ? Math.sin(t * 9) * 0.12 : 0);
      c.drawImage(img, -img.width / 2, -img.height / 2);
      c.restore();
    }
    c.globalAlpha = 1;
    return true;
  }

  function drawBomb(view, q, x, y, t) {
    const hot = q.fade && Math.floor(t * 18) % 2, left = q.due - q.age;
    for (let i = -10; i <= 10; i++) { const w = Math.floor(Math.sqrt(108 - i * i)); view.rect(x - w, y + i, w * 2 + 1, 1, hot ? '#ffffff' : Math.abs(i) > 8 ? PAL.k : PAL.s1); }
    view.rect(x - 6, y - 6, 4, 4, PAL.s3); view.rect(x + 5, y - 14, 3, 6, PAL.wood);
    for (let i = 0; i < 5; i++) { const a = t * 19 + i * 1.3; view.rect(x + 7 + Math.cos(a) * 5, y - 15 + Math.sin(a) * 5, 2, 2, i % 2 ? PAL.g3 : '#ff7a3a'); }
    if (q.due && left > -0.1) {        // closes on the bomb at the moment to switch, then flares
      const now = left < 0.07, far = 15 + Math.max(0, left) / CONFIG.RING_TIME * 46, n = now ? 20 : 24, z = 4;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; view.rect(x + Math.cos(a) * far - z / 2 - 1, y + Math.sin(a) * far - z / 2 - 1, z + 2, z + 2, PAL.k); } for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; view.rect(x + Math.cos(a) * far - z / 2, y + Math.sin(a) * far - z / 2, z, z, now ? '#ffffff' : left < 0.25 ? PAL.g4 : PAL.g3); }
    }
    if (q.fade) {         // the half it is about to take
      const top = y < ARENA_MID ? CONFIG.ARENA_CEIL + 2 : CONFIG.ARENA_FLOOR - 90, l = view.playerX - 60;
      for (let i = Math.floor(t * 24) % 10 - 10; i < 220; i += 10) for (const yy of [top, top + 86]) view.rect(l + Math.max(0, i), yy, 5, 2, hot ? '#ff4a3a' : PAL.g2);
    }
  }

  function drawBlast(view, q, x, y, t) {
    const f = q.age / 0.4; if (f > 1) return;
    [PAL.c3, '#ff7a3a', PAL.g3, PAL.g4].forEach((col, i) => { const k = Math.min(1, f * 5 + 0.3) * (1 - i * 0.2) * (f > 0.75 ? (1 - f) * 4 : 1), w = 110 * k, h = 44 * k; for (let j = -h; j < h; j += 3) { const e = Math.sqrt(Math.max(0, 1 - Math.abs(j / h) ** 3)), z = Math.sin(j * 0.6 + t * 40 + i) * 4; view.rect(x - w * e - z, y + j, w * e * 2, 3, col); } });
  }

  /**
   * Find the next good moment to knock it back, a little ahead of time, so that
   * a ring can close on it (see drawBomb). `due` is the age at which to switch, 0 for none.
   */
  function foresee(q, pl, game) {
    if (!pl.surface || pl.g !== q.side) { q.side = pl.surface ? pl.g : 0; q.due = q.opens = 0; if (!pl.surface) return; }
    if (q.due && q.age > q.due + 0.1) q.due = q.opens = 0;
    if (!q.opens && catchable(q, pl, q.age + CONFIG.RING_TIME)) {
      q.opens = q.age + CONFIG.RING_TIME; q.due = q.opens + 0.06; q.cued = false;
    }
    if (q.due && !q.cued && q.age > q.due - 0.16) { q.cued = true; game.audio.play('ready'); }
  }

  /** Would a switch at `age`, from the walkway the player is on, send this back? Only counts throws coming their way. */
  function catchable(q, pl, age) {
    const at = q.path.move, y0 = at(age).y;
    if (age + 0.2 > q.path.life || (at(age + DT).y - y0) * pl.g <= 0) return false;
    let y = pl.y, vy = 0;
    for (let t = DT; t <= CONFIG.REFLECT_WINDOW; t += DT) {
      vy = Math.min(CONFIG.VMAX, vy + CONFIG.GRAVITY * DT); y -= pl.g * vy * DT;
      const o = at(age + t);
      const h = { bx: pl.x + o.x - o.w / 2, by: o.y - o.h / 2, bw: o.w, bh: o.h };
      if (CollisionSystem.inReflectBox(pl.x, y, h)) return true;
    }
    return false;
  }

  function tickBomb(q, pl, game) {
    if (!q.reflected) foresee(q, pl, game);
    if (q.fade && Math.floor(q.age * 9) !== Math.floor((q.age - DT) * 9)) game.audio.play('fuse');
  }
  function fired(game, s) {
    game.taught.blast = game.taught.caught;      // until it has been done once, keep saying so
    game.kick(1.1, 0.35, PAL.g3); game.particles.burst(game.player.x + 60, s.move(0).y, 40, 240, [PAL.g4, PAL.g3, '#ff7a3a', PAL.s2], 0.6, 4, 120);
  }

  return {
    id: 'jesters', order: 8, name: 'THE TWIN JESTERS', hp: 4, pace: 1, w: 54, h: 170, hover: 1, fallback: 'toss', tip: 'SWITCH AS THE GOLD RING CLOSES',
    odds: b => ({ toss: b.turn ? 1.2 : 9, tease: b.turn ? 0.9 : 0, cards: 0.4 + b.k + b.hurt, encore: b.hurt * 1.6 + b.k }),
    setup(b) { b.near = 0; },                 // 0 keeping their distance, 1 juggling
    place(b, game) {
      b.near += clamp((game.projectiles.pool.some(p => p.active && p.kind === 'firebomb' && !p.reflected) ? 1 : 0) - b.near, -DT * 2.2, DT * 1.8);
      b.dx = lerp(b.dx, JESTER_X + 14, b.near * b.near * (3 - 2 * b.near));
    },
    draw,
    moves,
    shots: {
      firebomb: {
        w: 18, h: 18, counter: 'reflect',
        sound: 'fuse',
        draw: drawBomb, tick: tickBomb,
        countered(game) { game.taught.caught = true; },
      },
      blast: {
        w: 220, h: 88, counter: null,
        sound: 'boom', lesson: ['KNOCK IT BACK', 'SWITCH AS THE GOLD RING CLOSES'],
        draw: drawBlast, fired,
      },
    },
    sprite,
    song: { bpm: 156, root: 50, scale: 'harmonic', chords: [0, 4, 0, 4, 3, 0, 4, 0], wave: 'square', arp: 1,
      lead: ['0.4.2.4.1.4.6.4.0.4.2.4.6-4-6-8-', '9.7.5.7.7.4.2.4.6.8.6.4.7---7---'], bass: 'r...f...r...f...', drums: 'k.h.s.h.k.h.s.hs' },
  };
});
