'use strict';
// A seeded input driver for the ordinary game loop. Stop before haunts and fights.
// Usage: node tools/continuous.js
const {Game, Plan, TravelEnv, TrajectoryValidator, CONFIG, Difficulty, RNG} = require('../game');
const game = new Game(), validator = new TrajectoryValidator(), env = new TravelEnv();

function plan(section) {
  const {world, player} = game, x = player.x;
  const duration = (section.x + section.w - x) / world.speedAt(x);
  const d = Difficulty.at(x), paths = [];
  for (const pad of [2, 0]) {
    const jitter = pad ? Difficulty.jitterTicks(d) : 0;
    env.beginAcross(world.segments, x, duration, q => Difficulty.speed(q));
    validator.search([Plan.from(player)], env, {
      gap: pad ? Difficulty.switchGap(d) : 0.2, jitter, pad, trace:true
    });
    for (let i = 0; i < validator.n; i++) {
      const p = validator.cur[i], ticks = [];
      if (p.wait[2] >= 0) continue;
      for (let a = p.path; a.prev; a = a.prev) ticks.unshift(a.tick + jitter);
      paths.push(ticks);
    }
    if (paths.length) break;
  }
  const shortest = Math.min(...paths.map(p => p.length));
  const choices = paths.filter(p => p.length === shortest).sort((a,b) => a[0] - b[0]);
  return choices[choices.length >> 1];
}

function run(seed, tier, error, totals) {
  game.level = { boss:-1, tier, friends:0 };
  game.startRun(seed);
  game.pace = 1;
  const rng = new RNG(700 + seed);
  let elapsed = 0;
  while (elapsed < 55 / CONFIG.DT) {
    const {player, world} = game;
    const section = world.segments.find(s => s.x + s.w > player.x);
    const route = plan(section);
    if (!route) return 'no route ' + section.pattern;
    const taps = route.map(t => Math.max(0, t + rng.int(-error, error)));
    totals.sections++;
    for (let t = 0; player.x < section.x + section.w; t++, elapsed++) {
      if (taps.includes(t)) { game.action(true); totals.switches++; }
      game.update(CONFIG.DT);
      if (game.state !== 'play') return 'died ' + section.pattern;
      if (game.haunt) return 'haunt';
      if (game.phase !== 'run') return game.phase;
    }
  }
  return 'time';
}

for (const error of [0,12]) for (const tier of [1,10]) {
  const totals = { tier, errorMs:error * CONFIG.DT * 1000, sections:0, switches:0, end:{} };
  for (let seed=1; seed<=10; seed++) {
    const reason = run(seed,tier,error,totals);
    totals.end[reason] = (totals.end[reason] || 0) + 1;
  }
  console.log(totals);
}
