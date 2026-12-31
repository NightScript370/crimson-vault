/* WRAITH: drifts between floor and ceiling.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { PAL, lerp, spriteFrom, doubled, outlined } = kit;

  const SHAPE = [
    '.....KKKKKK.....', '...KKPPPPPPKK...', '..KPPPPPPPPPPK..', '.KPPPPPPPPPPPPK.', '.KPKKKPPPPKKKPK.',
    '.KPKRKPPPPKRKPK.', '.KPPKKPPPPKKPPK.', '.KQPPPPPPPPPPQK.', '.KQPPPKKKKPPPQK.', '.KQPPKKKKKKPPQK.',
    '.KQQPPKKKKPPQQK.', '.KQQPPPPPPPPQQK.', '.KQQQPPPPPPQQQK.', '.KVQQQQPPQQQQVK.', '.KVKQQQQQQQQKVK.',
    '.KK.KVQKKQVK.KK.', '.....KVK.KVK....', '......K...K.....'];

  return {
    name: 'wraith',
    sizes: { wraith: { w: 22, h: 28 } },
    hazards: { wraith: { draw(view, h, x) { view.creature(view.art.wraith, h, x); } } },
    sprites: () => ({ wraith: outlined(spriteFrom(doubled(SHAPE)), PAL.v2) }),
    patterns: {
      wraith: {
        feel: 'reading', rooms: ['CHAMBER OF WINDOWS', 'OPEN COLONNADE'],
        min: 0.4, weight: () => 0.9,
        build(b) {
          const n = b.rng.int(1, 1 + Math.round(b.d * 1.6));
          for (let i = 0; i < n; i++) {
            if (i) b.gap(b.beat);
            b.advance(12);
            b.enemy('wraith', 0, { axis: 'y', amp: b.H / 2 - 18, period: b.v * lerp(2.8, 2, b.d), phase: b.rng.range(0, 6.28) });
            b.advance(12);
          }
        },
      },
    },
  };
});
