/* GARGOYLE: sits still on the floor, the ceiling or a beam.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { PAL, Enemy, spriteFrom, doubled, outlined } = kit;

  const SHAPE = [
    '..G............G..', '..GG..........GG..', '...GG.KKKKKK.GG...', '...KGKMMMMMMKGK...', '....KMMDDDDMMK....',
    '....KMRRMMRRMK....', '....KMRWMMWRMK....', '....KMMMMMMMMK....', '.KK.KMFKFFKFMK.KK.', 'KMMKKMMMMMMMMKKMMK',
    'KMDMKKMMDDMMKKMDMK', 'KMDDMMMDDDDMMMDDMK', '.KMDDMMDDDDMMDDMK.', '..KMMMMMDDMMMMMK..', '..KMMKMMMMMMKMMK..',
    '.KMMMKMMKKMMKMMMK.', '.KFMFKFMKKMFKFMFK.', '.KKKKKKKKKKKKKKKK.'];

  return {
    name: 'gargoyle',
    rooms: ['OPEN COLONNADE'],
    sizes: { gargoyle: { w: 24, h: 31 } },
    hazards: { gargoyle: { draw(view, h, x) { view.creature(view.art.gargoyle, h, x); } } },
    sprites: () => ({ gargoyle: outlined(spriteFrom(doubled(SHAPE)), PAL.s4) }),
    obstacle(b, side) { b.advance(16); b.enemy('gargoyle', side); b.advance(16); },
    build: {
      guardOn(beam, side, at) {
        const t = Enemy.TYPES.gargoyle, g = new Enemy('gargoyle', beam.x + beam.w * at, side > 0 ? beam.y - t.h / 2 : beam.y + beam.h + t.h / 2, side, null);
        g.on = beam;
        this.seg.hazards.push(g);
      },
    },
    patterns: {
      gargoyles: {
        feel: 'timing',
        min: 0.04, weight: () => 0.9,
        build(b) {
          let side = b.side();
          const n = b.intro ? 1 : b.rng.int(1, 1 + Math.round(b.d * 3));
          for (let i = 0; i < n; i++) {
            if (i) b.gap(b.beat * b.rng.range(0.9, 1.1));
            b.advance(16); b.enemy('gargoyle', side); b.advance(16);
            side = b.turn(side, 0.75);
          }
        },
      },
    },
  };
});
