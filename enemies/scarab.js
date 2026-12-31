/* SCARAB: patrols a short stretch of either surface.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { PAL, spriteFrom, doubled, outlined } = kit;

  const SHAPE = [
    '.....KKKKKKKKKK.....', '...KKrrrrKrrrrKK....', '..KrraarrKrrrrrrK...', '.KrraarrrKrrrrrddK..', 'KRKrrrrrrKrrrrdddK..',
    'KWRKrrrrrKrrrdddddK.', 'KRRKGGGGGKGGGGGGGGK.', '.KKKKKKKKKKKKKKKKKK.', '..KG.KG..KG..KG.KG..', '.KG..KG..KG..KG..KG.', '.K...K...K...K....K.'];

  return {
    name: 'scarab',
    rooms: ['TIMBER PASSAGE'],
    sizes: { scarab: { w: 32, h: 18 } },
    hazards: {
      scarab: { draw(view, h, x, t) { view.creature(view.art.scarab, h, x, { flip: h.dir > 0, bob: Math.floor(t * 10) % 2 }); } },
    },
    sprites: () => ({ scarab: outlined(spriteFrom(doubled(SHAPE)), PAL.p2) }),
    patterns: {
      patrol: {
        feel: 'reading',
        min: 0.12, weight: () => 0.9,
        build(b) {
          const side = b.side(), amp = b.rng.range(14, 28);
          const roam = phase => ({ axis: 'x', amp, period: b.v * 1.8, phase });
          b.advance(amp + 18); b.enemy('scarab', side, roam(b.rng.range(0, 6.28))); b.advance(amp + 18);
          if (!b.intro && b.d > 0.3) { b.gap(b.beat); b.advance(amp + 8); b.enemy('scarab', -side, roam(b.rng.range(0, 6.28))); b.advance(amp + 18); }
        },
      },
    },
  };
});
