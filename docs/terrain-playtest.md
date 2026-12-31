# Terrain playtest and balance comparison

All 1,224 exact replays cleared. The biggest improvement was Skyway. The Flytrap now provides earlier information, though mistimed switches can still be punishing. The comparisons below use the build immediately before the balance pass as the baseline.

## How to reproduce

- `node tools/playtest.js` checks six terrain patterns and seven enemy pairs.
- `node tools/playtest.js --skyway` checks Skyway.
- `node tools/playtest.js --enemies` checks the three new enemies and the Tollkeeper reward.
- `node tools/continuous.js` checks ordinary generation and section transitions.

Each isolated pattern uses 12 seeds, both standard walkway entries and three speeds. The speeds correspond to eight difficulty points after unlock on a 0–100 scale, the beginning of Tier X and 20,000 m. Both enemies in a pair are marked as previously introduced.

The planner knows the full section. The test replays one short traced route via the game’s action and update methods at 120 Hz. It also tries staying put. On entries requiring action, six more attempts per error range randomize each planned switch independently, uniformly in whole ticks. This measures tolerance to execution errors on a known route. A player must also recognize the cues and choose a route. Rates are rounded and small changes can reflect different routes or random samples.

## Before → after

The second column counts entries out of 72 that clear without a press. Percentages describe whole-section clears among the remaining entries.

| Pattern | No input | ±50 ms | ±100 ms | ±150 ms |
|---|---:|---:|---:|---:|
| Terraces | 12 → 12 | 100 → 100% | 83 → 86% | 72 → 77% |
| Mill | 12 → 12 | 98 → 98% | 83 → 83% | 69 → 69% |
| Eclipse | 12 → 12 | 99 → 99% | 90 → 90% | 80 → 80% |
| Trellis | 48 → 48 | 98 → 98% | 85 → 85% | 86 → 86% |
| Viaduct | 20 → 20 | 98 → 98% | 88 → 88% | 82 → 82% |
| Treasury | 36 → 36 | 100 → 100% | 97 → 97% | 89 → 89% |
| Pogo + Puffcap | 0 → 0 | 94 → 100% | 86 → 86% | 69 → 72% |
| Hound + Snapshell | 0 → 0 | 91 → 96% | 76 → 79% | 66 → 67% |
| Watcher + Wraith | 46 → 41 | 100 → 100% | 97 → 92% | 92 → 88% |
| Puffcap + Flytrap | 0 → 0 | 100 → 100% | 94 → 91% | 85 → 78% |
| Spike + Flytrap | 0 → 0 | 98 → 96% | 94 → 89% | 86 → 84% |
| Gargoyle + Stoneface | 36 → 36 | 100 → 100% | 96 → 97% | 89 → 89% |
| Mimic + Powder Imp | 36 → 36 | 100 → 100% | 94 → 97% | 88 → 84% |
| Skyway | 0 → 0 | 62 → 96% | 41 → 65% | 25 → 46% |

Across the original 936 cases, active clears went from 98% to 99% at ±50 ms, stayed at 88% at ±100 ms and stayed at 79% at ±150 ms. Tier X Skyway improved from 41% to 97% at ±50 ms and from 24% to 56% at ±100 ms. Travel validation now checks both alternating early/late orders alongside consistent early, central and late inputs. These five samples do not cover every possible sequence.

## Reaction check

For Spike + Flytrap, the runner starts on the Flytrap side and sweeps a single switch in one-tick increments. In the original build, the jaws finished opening after the last safe press in 15 of 36 cases. That fell to 0 of 36.

In Chromium at 20,000 m and seed 1, the first visible warning was at tick 154 on 360-, 480- and 640-unit views. Space at tick 240 cleared and tick 241 failed, giving about 717 ms from the warning. The original 158, 375 and 658 ms respectively used the first view of the entire collision width as the cue. The new marker supplies earlier information. Physical input and display latency are excluded.

## New enemies

| Enemy | Exact clears | No input | Encounters in 720 rooms |
|---|---:|---:|---:|
| Pendulum | 72/72 | 26/72 | 95 |
| Sunskipper | 72/72 | 36/72 | 76 |
| Tollkeeper | 72/72 | 36/72 | 67 |

All three rounded to 100% on planned active routes at all three error ranges. The safe route can usually be taken with one early switch. The optional challenges require tighter timing. Every Tollkeeper entry also had a separate successful double-daisy replay, and all opposite-side entries could pass without pressing or collecting. Separate single-switch sweeps confirmed successful Sunskipper bounces and Pendulum close shaves at 500, 5,756.5 and 20,000 m.

## Continuous runs

Seeds 1–10 started at each of Tier I and Tier X. The driver replanned at section boundaries, stopping after the section crossing 55 seconds, a boss or duel approach, Undertow, or death. All 20 exact runs reached a non-death cutoff in each build. With independent timing variation up to 100 ms, Tier I deaths stayed at 4/10 and Tier X deaths fell from 9/10 to 8/10. Skyway accounted for one Tier X death, down from three. The generated sections differ between builds, and haunt timing varies independently of the world seed. These small samples cannot establish a player survival rate. Boss fights, active haunts and human learning remain untested.
