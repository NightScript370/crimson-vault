/* NOELLE, as a rival: a flurry with one way through, and snow that drifts after you.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonRivals = globalThis.CrimsonRivals || []).push(kit => {
  'use strict';
  const { shot, homing, skinned } = kit;

  return {
    name: 'Noelle',
    theme: { file: 'rivals/vs-noelle.mp3', gain: 0.37, end: 141.7 },
    moves: {
      flurry: m => {
        const n = m.k + m.hurt > 0.4 ? 2 : 1, out = [];
        let gap = m.r.pick([1, -1]) * m.r.range(0.6, 1);
        for (let i = 0; i < n; i++, gap = -gap) for (let l = -1; l <= 1.01; l += 0.4) if (Math.abs(l - gap) > 0.62) out.push(skinned('snow', shot(i * m.sp * 1.9, l, 'bolt')));
        return out.concat(shot(n * m.sp * 1.9, m.r.range(-0.7, 0.7), 'gold'));
      },
      snowfall: m => [skinned('snow', homing(0, m.r.range(-1, 1), 'hex', 0)), skinned('snow', shot(m.sp * 1.1, m.r.pick([1, -1]) * 0.9, 'bolt')), skinned('snow', homing(m.sp * 2.4, m.r.range(-1, 1), 'hex', 1))],
    },
    skins: {
      snow(view, q, x, y, t) {
        if (q.turned) return false;            // gold now, and looks it
        const r = q.kind === 'hex' ? 12 : 8;
        view.diamond(x, y, r - 1, '#2c5a86');
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + t * 2; for (let k = 2; k <= r; k += 2) view.rect(x + Math.cos(a) * k - 1, y + Math.sin(a) * k - 1, 2, 2, k > r - 3 ? '#ffffff' : '#9cdcff'); }
        view.rect(x - 2, y - 2, 4, 4, '#ffffff');
        if (r > 8) for (let i = 1; i < 4; i++) view.rect(x + 10 + i * 6, y - 3 + (i * 5 + Math.floor(t * 12)) % 7, 2, 2, '#9cdcff');
      },
    },
  };
});
