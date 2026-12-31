/* SUSIE, as a rival: everything she has, along whichever walkway you like best.
   What each part is for: see BOSSES in game.js. */
(globalThis.CrimsonRivals = globalThis.CrimsonRivals || []).push(kit => {
  'use strict';
  const { ARENA_MID, shot, skinned } = kit;

  return {
    name: 'Susie',
    theme: { file: 'rivals/vs-susie.mp3', gain: 0.30 },
    moves: {
      cleave: m => {
        const n = 2 + Math.round(m.k * 2 + m.hurt), a = m.r.pick([1, -1]), out = [];
        for (let i = 0; i < n; i++) out.push(skinned('axe', shot(i * m.sp, i % 2 ? -a : a, 'wave')));
        return out.concat(shot(n * m.sp + 0.35, m.r.range(-0.7, 0.7), 'gold'));
      },
      buster: m => [skinned('buster', shot(0, 0, 'seeker', { fast: true, slot: 0 })), skinned('axe', shot(m.sp * 1.4, m.r.pick([1, -1]), 'wave')), shot(m.sp * 2.4, m.r.range(-0.7, 0.7), 'gold')],
    },
    skins: {
      /** A crescent tearing along the walkway. */
      axe(view, q, x, y, t) {
        const f = Math.floor(t * 16) % 2;
        const s = y > ARENA_MID ? 1 : -1, base = y + s * 13;
        for (let j = 0; j < 30; j += 2) { const k = j / 30, bend = Math.sin(k * Math.PI) * 11, w = 4 + Math.sin(k * Math.PI) * 9; view.rect(x + 7 - bend, s > 0 ? base - j - 2 : base + j, w + 4, 2, '#7c1f78'); view.rect(x + 7 - bend, s > 0 ? base - j - 2 : base + j, w, 2, '#e860d0'); view.rect(x + 7 - bend, s > 0 ? base - j - 2 : base + j, 2, 2, '#ffffff'); }
        for (let i = 0; i < 3; i++) view.rect(x + 16 + i * 8, base - s * (3 + (i + f) % 3 * 5), 5, 2, '#e860d0');
      },
      buster(view, q, x, y, t) {
        const f = Math.floor(t * 16) % 2;
        for (let i = 1; i < 6; i++) view.rect(x + i * 8, y - 8 + i, 8, 16 - i * 2, i % 2 ? '#e860d0' : '#7c1f78');
        view.diamond(x, y, 14 + f, '#7c1f78'); view.diamond(x, y, 11, '#e860d0'); view.diamond(x - 2, y, 6, '#ffffff');
      },
    },
  };
});
