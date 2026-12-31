# Terrain and encounter comparison

Run `node tools/simulate.js` from the project root to sample the current build. The balance pass produced 5,267 challenge sections, 300 mixed encounters, 1,075 solo introductions and zero fallbacks. All 720 rooms contained enemies. Room preferences accounted for 1,646 of 2,768 enemy-free sections (59.5%). Opening counts were unchanged. See the [playtest results](terrain-playtest.md) for the new enemies and timing comparisons.

## Original terrain update

The tables below cover the first terrain update, before the balance pass. The baseline used the same seeds and counting rules before the changes. The script now also checks the new introduction and doorway rules.

## Openings

Seeds 1–300, with terrain generation updated at 120 Hz. The sample skips recovery corridors. An island and a wall in either order fell from 180 openings to 28. The number of distinct first challenges rose from 5 to 11.

## Room identity

Seeds 1–60, each covering two complete six-room rotations at 60 generation updates per second. Room counts use section starts, excluding recovery corridors. Preferred terrain is the fraction of enemy-free sections in the room's preferred pattern list, including its exclusive pattern.

| Room | Preferred before | Preferred after | Exclusive sections | Mixed encounters |
|---|---:|---:|---:|---:|
| Sunset Gallery | 32.7% | 63.2% | 47 | 77 |
| Timber Passage | 42.2% | 59.7% | 80 | 10 |
| Moonlit Chamber | 24.6% | 60.4% | 122 | 33 |
| Glasshouse | 24.6% | 54.8% | 66 | 52 |
| Open Colonnade | 31.4% | 63.8% | 51 | 65 |
| Golden Court | 43.1% | 60.0% | 51 | 52 |
| **All rooms** | **33.0%** | **60.3%** | **417** | **289** |

The same distance contained 5,671 challenges before and 5,396 after. Longer sections account for the lower count. Enemy encounters rose from 2,456 to 2,507. Six rooms previously had no enemies. All 720 had at least one in the new sample.

## Enemy distribution

Each species counts once per section, even in groups. A pair contributes to both species. This includes moving platforms such as pounding Stonefaces.

| Species | Before | After |
|---|---:|---:|
| Puffcap | 433 | 458 |
| Stoneface | 294 | 279 |
| Pogo | 182 | 223 |
| Gargoyle | 145 | 212 |
| Snapshell | 173 | 174 |
| Copycat | 219 | 173 |
| Wraith | 195 | 170 |
| Scarab | 151 | 169 |
| Powder Imp | 110 | 166 |
| Flytrap | 97 | 163 |
| Mimic | 75 | 142 |
| Watcher | 99 | 125 |
| Hoard Serpent | 119 | 119 |
| Hound | 95 | 112 |
| Spike | 69 | 111 |

All seven pairs appeared. Hound with Snapshell (10) and Spike with Flytrap (11) were the rarest. All 899 first encounters were solo introductions. The 15 ordinary species could have appeared 900 times as first encounters across 60 runs.

## Scope

Both versions had zero fallback corridors after failed generation attempts. The script checks room membership, introductions, pair eligibility, growing platform motion and both sides of each doorway. The nominal room boundary can still fall within a section. The displayed room now tracks the arch, and higher-priority notices can defer its title.

These runs assume neutral lane preference and uninterrupted travel. They exclude boss fights, duels, Undertow and player reactions. The results measure generated layouts and encounter frequency. They cannot predict player survival or perceived difficulty.
