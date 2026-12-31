/* SNAPSHELL: tucks itself in, spins away, and comes straight back off the wall.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { PAL, clamp, Enemy, R, spriteFrom, doubled, outlined } = kit;

  /**
   * A snapshell. It ambles about until the runner comes near, tucks itself in, and spins away faster
   * than they can run. Then it hits the wall `reach` px along its walkway and comes straight back.
   * mode: walk, tuck, flee, back.
   */
  class Shell extends Enemy {
    constructor(x, y, side, reach, v) {
      super('shell', x, y, side, null);
      this.reach = this.amp = reach;              // it always meets the runner somewhere along this stretch
      // The faster the runner, the sooner it notices and the slower it comes back, so there is always time to react.
      this.notice = clamp(v * 0.85, Shell.NOTICE, 235);
      this.back = Shell.BACK * Math.min(1, 300 / v);
      this.hide = Math.min(v * Shell.HIDE, 62);
      this.place(-1e6);
    }
    place(px) {
      if (!this.hide) return;                     // still being made
      const s = px - this.x0 + this.notice, run = s - this.hide, out = this.reach / Shell.AWAY;
      this.mode = s < 0 ? 'walk' : run < 0 ? 'tuck' : run < out ? 'flee' : 'back';
      this.tucked = clamp(s / this.hide, 0, 1);
      this.cx = this.x0 + (s < 0 ? 10 * Math.sin(s / 24) : run < 0 ? 0 : run < out ? run * Shell.AWAY : this.reach - (run - out) * this.back);
      this.dir = s < 0 ? (Math.cos(s / 24) >= 0 ? 1 : -1) : this.mode === 'flee' ? 1 : -1;      // it looks at the runner before it hides
      this.cy = this.y0;
      this.bx = this.cx - this.bw / 2; this.by = this.cy - this.bh / 2;
    }
  }
  Shell.NOTICE = 190;                             // how near the runner gets, in px, at an ordinary speed
  Shell.HIDE = 0.24;                              // seconds spent tucking in
  Shell.AWAY = 2.1; Shell.BACK = 0.7;             // spinning speed, next to the runner's own

  const SHAPE = [
    '......KKKKKK....', '....KKmLLmmmKK..', '...KmLLmKmmmmmK.', '.KKKmLmKmKmmmdK.', 'KssKmmKmmmKmddK.',
    'KskKmmmKmKmmddKK', 'KsssKGGGGGGGGGGK', '.KKKsKKKKKKKKKsK', '...KssK....KssK.', '...KKKK....KKKK.'];
  const TUCKED = [
    '....KKKKKK....', '..KKmLLmmmKK..', '.KmLLmmmmmmmK.', '.KmLmmmmmmmdK.', 'KmmmmmmmmmmddK',
    'KmmmmmmmmmdddK', 'KGGGGGGGGGGGGK', 'KkkkkkkkkkkkkK', '.KssssssssssK.', '..KKKKKKKKKK..'];
  const COLOURS = { m: '#4f8a4a', L: '#a8d878', d: '#2f5636', s: '#e8c890' };

  /** A snapshell: on foot, shivering in its shell, or spinning with a streak behind it. */
  function draw(view, h, x, t) {
    const c = view.ctx, A = view.art, up = h.side < 0 ? -1 : 1, spin = h.mode === 'flee' || h.mode === 'back', walk = h.tucked < 0.3;
    const s = walk ? A.shell : A.tucked[spin ? (Math.floor(t * 26) * h.dir & 3) : 0];
    if (spin) for (let i = 0; i < 4; i++) {
      const w = 16 - i * 3, back = 16 + (i * 7 + Math.floor(t * 30) * 5) % 18;
      view.rect(h.dir > 0 ? x - back - w : x + back, h.cy + up * (i * 5 - 7), w, 1, i % 2 ? '#a8d878' : PAL.g4);
    }
    c.save();
    c.translate(view.snap(x + (h.mode === 'tuck' && !walk ? Math.floor(t * 30) % 2 * 2 - 1 : 0)), view.snap(h.cy));
    c.scale(walk && h.dir > 0 ? -1 : 1, up);
    c.drawImage(s, -(s.width >> 1), Math.round(h.bh / 2) + 1 - s.height - (h.mode === 'walk' ? Math.floor(t * 6) % 2 : 0));
    if (h.mode === 'tuck' && !walk) for (const e of [-7, 1]) R(c, e, 4, 3, 2, PAL.g4);      // eyes in the dark
    c.restore();
  }

  function tick(game, h) {
    h.place(game.player.x);
    const was = h.was;
    h.was = h.mode;
    if (!was || was === h.mode) return;
    if (h.mode === 'tuck') { game.audio.play('tuck'); game.teach('shell', 'SNAPSHELL', 'IT RUNS AWAY, THEN COMES RIGHT BACK'); }
    else if (h.mode === 'back') {
      game.audio.play('clack'); game.kick(0.4, 0, PAL.k);
      game.particles.burst(h.x0 + h.reach + h.bw / 2, h.cy, 14, 130, [PAL.g4, '#a8d878', PAL.s3], 0.35, 2, 200);
    }
  }

  return {
    name: 'snapshell',
    rooms: ['TIMBER PASSAGE'],
    sizes: { shell: { w: 28, h: 20 } },
    hazards: { shell: { draw, tick, weight: 2 } },
    sprites: () => ({
      shell: outlined(spriteFrom(doubled(SHAPE), COLOURS), '#d8f0a0'),
      // Its plates slide past as it spins.
      tucked: [0, 1, 2, 3].map(i => outlined(spriteFrom(doubled(TUCKED.map((row, y) => y < 1 || y > 5 ? row
        : [...row].map((c, x) => (/[mLd]/.test(c) && (x + i) % 4 === 0 ? 'K' : c)).join(''))), COLOURS), '#d8f0a0')),
    }),
    sounds: {
      tuck(T) { T(520, 210, 0.1, 'square', 0.05); T(210, 640, 0.18, 'triangle', 0.08, 0.1); },
      clack(T, N) { N(2600, 500, 0.09, 0.3); T(330, 130, 0.12, 'square', 0.08); T(980, 700, 0.07, 'triangle', 0.08); },
    },
    build: {
      /** A snapshell, and the wall it will come back off. */
      shell(side, spikes = true) {
        const t = Enemy.TYPES.shell, r = this.rng, reach = r.int(150, 220), x = this.cx, y = side > 0 ? this.floorY : this.ceilY;
        this.seg.hazards.push(new Shell(x, y - side * t.h / 2, side, reach, this.v));
        this.perch(x + reach * 0.5, y - side * 24);
        // Sometimes the other walkway is no place to wait for it.
        if (spikes && !this.intro && this.d > 0.15 && r.chance(0.55)) this.spikesAt(-side, x - r.int(30, 60), side > 0 ? this.ceilY : this.floorY, r.int(2, 4));
        this.advance(reach + t.w / 2);
        this.wall(side, r.range(18, 30), this.wallHeight(0.26, 0.42));
      },
    },
    patterns: {
      // They run away from you. Then they run out of room.
      shells: {
        feel: 'reading',
        min: 0.05, weight: () => 1.4,
        build(b) {
          let side = b.side();
          const n = !b.intro && b.d > 0.25 && b.rng.chance(0.5) ? 2 : 1;
          for (let i = 0; i < n; i++) { b.gap(b.beat * (i ? 0.9 : 0.4)); b.shell(side); side = -side; }
        },
      },
    },
  };
});
