/* CLOVER, as a rival: never still, and never misses where you were.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonRivals = globalThis.CrimsonRivals || []).push(kit => {
  'use strict';
  const { PAL, shot, slash, cut, skinned } = kit;

  return {
    name: 'Clover',
    theme: { file: 'rivals/vs-clover.mp3', gain: 0.54, end: 141.1 },
    moves: {
      volley: m => {
        const n = 2 + Math.round(m.k * 2 + m.hurt), g = cut(m), out = [];
        for (let i = 0; i < n; i++) out.push(i < n - 1 ? skinned('bullet', slash(i * g, i)) : slash(i * g, i, 'riposte'));
        return out;
      },
      showdown: m => [skinned('bullet', shot(0, 0, 'seeker', { fast: true, slot: 0 })), skinned('bullet', shot(m.sp * 1.5, 0, 'seeker', { fast: true, slot: 1 })), shot(m.sp * 2.6, m.r.range(-0.7, 0.7), 'gold')],
    },
    skins: {
      bullet(view, q, x, y, t) {
        for (let i = 0; i < 4; i++) view.rect(x + 8 + i * 8, y - 1, 6, 2, i > 1 ? PAL.g1 : PAL.g3);
        view.rect(x - 9, y - 4, 18, 9, PAL.k); view.rect(x - 11, y - 2, 4, 5, PAL.k);
        view.rect(x - 7, y - 3, 15, 7, '#ff9a3c'); view.rect(x - 10, y - 1, 4, 3, '#ffffff'); view.rect(x - 7, y - 3, 15, 2, PAL.g4);
      },
    },
  };
});
