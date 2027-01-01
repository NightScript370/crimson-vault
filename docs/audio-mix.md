# Crimson Vault audio comparison

The late-run replay gained 5.3 dB of peak headroom while its average level changed by only 0.1 dB.

## Chromium offline renders

All figures are dBFS at the default slider settings. The 24 kHz mono renders use the same event times before and after. Each isolated cue has a one-second window plus 120 ms of padding. The mixed clips cover 4.4 seconds plus padding. RMS includes quiet time.

| Test | Old peak | New peak | Old RMS | New RMS |
|---|---:|---:|---:|---:|
| Switch up | -23.9 | -18.3 | -45.9 | -40.8 |
| Switch down | -23.9 | -18.3 | -45.9 | -40.8 |
| Shot | -25.2 | -20.9 | -46.3 | -42.3 |
| Charge | -23.7 | -20.2 | -42.9 | -39.7 |
| Reflect warning | -12 | -12 | -36 | -36 |
| Explosion | -3.4 | -10.9 | -27.1 | -34.3 |
| Stoneface impact | -5.1 | -10.6 | -29.3 | -34.7 |
| Clack | -5.7 | -11.5 | -34.9 | -40.3 |
| Late run | -5.8 | -11.1 | -30.8 | -30.7 |
| Bell Ringer | -8.4 | -8.7 | -28.3 | -28.5 |
| Simultaneous effects | 1.4 | -5.9 | -22.5 | -31 |

The simultaneous test fires three explosions, a heavy shot, a switch and the reflect warning together over the Jesters. The separate 48 kHz version over running music went from +0.6 to −6.1 dBFS. The previous overload occurred in deliberate stress tests. Both ordinary replays stayed below full scale in both versions.

## Rival themes

The artists are listed in [CREDITS.md](../CREDITS.md).

Each duel plays its recording from the start, and loops. The recordings are not in the repository: a local copy of the game looks in `rivals/`, and the live one at `deltarun.nightscri.pt`, which has to send `Access-Control-Allow-Origin` for the mixer to use them. The recordings stream through the same mixer as everything else, so the Music slider, mute, pause and warning ducking all apply. If one is missing or not ready, the written duel music plays instead.

The files range from −15.6 to −7.8 LUFS. The `gain` in each rival's file brings them all to about −21 LUFS before the mixer. Clover, Kris, Noelle and Ralsei end in silence, so their `end` loops them before it.

## Coverage

- The six running arrangements share a clock. Their full-loop RMS levels span −33.2 to −32.4 dBFS without ambience. The transition test adds the ambient layers.
- Nine boss scores now run 32 bars each, about 49–65 seconds at base tempo. The five rivals each have a separate 16-bar arrangement. A victory counts as perfect if the player took no strike during that fight, including strikes absorbed by a friend.
- The test checks duplicate suppression, distinct Bell Ringer lanes, warning attenuation and recovery, ten enemy trigger sequences, and slider persistence. The Effects slider includes ambience, rewards and warnings.

Run `node tools/audio-test.js` from the repository root with Playwright Core and its Chromium installed. Set `PLAYWRIGHT_CORE` to the package directory if installed outside Node's search path. Each output array contains sample peak, full-window RMS and the highest RMS across consecutive 50 ms blocks.

These measurements do not establish perceived loudness, warning recognition, hardware latency or comfort over long sessions.
