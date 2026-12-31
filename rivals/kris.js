/* KRIS, as a rival: blades thrown at where you were, and sword beams that change lanes.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonRivals = globalThis.CrimsonRivals || []).push(kit => {
  'use strict';
  const { PAL, shot, slash, cut, skinned } = kit;

  return {
    name: 'Kris',
    theme: { file: 'rivals/vs-kris.mp3', gain: 0.22, end: 729.1 },
    moves: {
      mirror: m => { const g = cut(m); return [slash(0, 0), shot(g, m.r.pick([1, -1]), 'wave'), slash(g * 2, 1, 'riposte')]; },
      crossing: m => {
        const n = 2 + Math.round(m.k * 2), a = m.r.pick([1, -1]), out = [];
        for (let i = 0; i < n; i++) out.push(skinned('beam', shot(i * m.sp * 1.1, i % 2 ? a : -a, 'bolt', { to: i % 2 ? -a : a })));
        return out.concat(shot(n * m.sp * 1.1 + 0.3, m.r.range(-0.7, 0.7), 'gold'));
      },
    },
    skins: {
      /** A sword's edge, thrown. */
      beam(view, q, x, y, t) {
        for (let i = -9; i <= 9; i++) { const w = 13 - Math.abs(i); view.rect(x - w / 2 + Math.abs(i) * 0.7, y + i, w + 3, 1, Math.abs(i) > 6 ? PAL.t1 : PAL.t2); view.rect(x - w / 2 + Math.abs(i) * 0.7, y + i, 3, 1, '#ffffff'); }
      },
    },
  };
});
