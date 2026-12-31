/* WATCHER: an eye that hangs in mid-corridor and forbids crossing.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { PAL, clamp, R, makeCanvas, disc } = kit;

  function sprite() {
    const cv = makeCanvas(46, 46), c = cv.getContext('2d');
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      for (let r = 17; r < 23; r++) { const w = r < 20 ? 3 : 1; R(c, Math.round(22.5 + Math.cos(a) * r) - (w >> 1), Math.round(22.5 + Math.sin(a) * r) - (w >> 1), w, w, r > 19 ? PAL.s4 : PAL.g2); }
    }
    disc(c, 23, 23, 17, PAL.k); disc(c, 23, 23, 16, PAL.c2); disc(c, 23, 23, 13, PAL.s4); R(c, 13, 29, 21, 4, PAL.s3);
    return cv;
  }

  function draw(view, h, x) {
    const y = h.cy;
    view.img(view.art.watcher, x - 23, y - 23);
    const look = clamp((view.originX - x) / 60, -1, 1) * 6;
    view.rect(x - 6 + look, y - 7, 13, 15, PAL.c3); view.rect(x - 3 + look, y - 7, 6, 15, PAL.k); view.rect(x + 1 + look, y - 5, 3, 3, '#ffffff');
  }

  return {
    name: 'watcher',
    rooms: ['MOONLIT CHAMBER'],
    sizes: { watcher: { w: 34, h: 34 } },
    hazards: { watcher: { draw } },
    sprites: () => ({ watcher: sprite() }),
    patterns: {
      watcher: {
        feel: 'reading',
        min: 0.16, weight: () => 0.7,
        build(b) {
          b.widen(156);
          b.gap(b.beat * 0.7); b.advance(20); b.enemy('watcher', 0); b.advance(20);
          b.gap(b.beat * 0.5); if (!b.intro) b.spikes(b.side(), b.rng.int(3, 5));
        },
      },
    },
  };
});
