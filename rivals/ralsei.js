/* RALSEI, as a rival: weaving flames, and flowers.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonRivals = globalThis.CrimsonRivals || []).push(kit => {
  'use strict';
  const { PAL, shot, homing, skinned } = kit;

  return {
    name: 'Ralsei',
    theme: { file: 'rivals/vs-ralsei.mp3', gain: 0.30, end: 241 },
    moves: {
      flames: m => {
        const n = 2 + Math.round(m.k * 2 + m.hurt), out = [];
        for (let i = 0; i < n; i++) out.push(skinned('flame', shot(i * m.sp * 1.05, m.r.range(-0.6, 0.6), 'bolt', { wave: m.r.range(20, 42) * m.r.pick([1, -1]) })));
        return out.concat(shot(n * m.sp * 1.05 + 0.4, m.r.range(-0.6, 0.6), 'lotus'));
      },
      bouquet: m => [skinned('flame', shot(0, m.r.pick([1, -1]) * 0.9, 'bolt')), homing(m.sp * 1.5, m.r.range(-1, 1), 'rose', 0)],
    },
    skins: {
      flame(view, q, x, y, t) {
        for (let i = 0; i < 6; i++) { const w = 11 - i * 1.7; view.rect(x + i * 4 - 2, y - w / 2 + Math.sin(t * 18 + i) * 2, 5, w, i > 3 ? PAL.c3 : '#ff7a3a'); }
        view.diamond(x, y, 8, '#ff7a3a'); view.diamond(x, y, 6, PAL.g3); view.diamond(x - 1, y, 3, '#ffffff');
      },
    },
  };
});
