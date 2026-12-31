/* ============================================================================
   CRIMSON VAULT: a gravity-switching endless runner. No dependencies.

   Contents
     1. CONFIG, helpers, Difficulty
     2. CollisionSystem     the one physics/collision step used by EVERYTHING
     3. Hazard, Enemy       deterministic obstacles. The enemies themselves are in enemies/
     4. Env classes         "what surrounds the player this tick"
     5. TrajectoryValidator reachable-state search over the real physics
     6. SectionBuilder, PATTERNS, LevelGenerator, World
     7. Player, Projectile, ProjectileSystem
     8. MOVES, Boss         how a boss fight runs. The bosses themselves are in bosses/, the duels in rivals/
     9. EncounterManager, Party, ParticleSystem, AudioSystem
    10. PixelFont, UIManager
    11. Art, SegmentPainter, Backdrop, Renderer
    12. ENEMIES, BOSSES     how the files in enemies/, bosses/ and rivals/ plug in; Game, input, boot

   Units: world pixels and seconds. +y is down. gravity g is +1 (down) or -1.
   ========================================================================== */
(function () {
'use strict';

/* ======================================================= 1. CONFIG & HELPERS */

const CONFIG = {
  VIEW_H: 270, VIEW_W_MIN: 360, VIEW_W_MAX: 640,
  PLAYER_SCREEN: 0.28,          // player's fixed position across the screen
  UNITS_PER_M: 10,
  DT: 1 / 120, MAX_FRAME: 0.1,  // fixed physics step; longest frame we catch up on

  GRAVITY: 2000, VMAX: 520,
  SWITCH_KEEP: 0.35,            // share of vertical speed kept through a mid-air switch
  HW: 8, HH: 14,                // half width / height of the player's collision box
  HABIT_TIME: 6,                // seconds over which the side the player favours is averaged
  LEAN: 0.35,                   // how far that tips each choice of side: 85/15 at most, about 60/40 overall once alternating patterns are counted
  LANE: 42,                     // least height left open beside anything in mid-corridor

  SPEED_MIN: 215, SPEED_MAX: 330,
  SPEED_EXTRA: 90, EXTRA_SCALE: 16000,   // after the difficulty has levelled off, speed creeps up this much more, over this many metres
  DIFFICULTY_SCALE: 2500,       // metres for difficulty to cover ~63% of its range

  FLOOR_MIN: 194, FLOOR_MAX: 224, CEIL_MIN: 38, CEIL_MAX: 68,
  FLOOR_START: 209, CEIL_START: 53,
  STEP: 15,                     // walkway heights sit on this grid, so every step is plain to see
  CLIMB: 8,                     // a lip this low is stepped over, not crashed into
  SPIKE_W: 11, SPIKE_H: 17,
  SPRING: 500,                  // speed off a spring pad: half a second in the air, 62 px up
  SCREEN: 420,                  // there should be something to jump to at least this often

  LOOKAHEAD: 1500, KEEP_BEHIND: 260,
  IN_VIEW: 500,                 // terrain nearer than this is on screen and never rewritten

  // Risk and reward. The boss meter fills with running time; risks fill it a little faster.
  BOSS_FIRST: 75, BOSS_STEP: 11, BOSS_MOST: 130,       // seconds of running before each boss
  FLOWERS: 12,                  // daisies that call a rival to a duel. With no rivals left, they hurry the boss instead
  CALM: 7,                      // seconds of running, at least, between one fight and the next
  SHAVE_REACH: 8,               // passing an obstacle closer than this is a close shave
  SHAVE_CHARGE: 0.015, SHAVE_BONUS: 5,
  BLOSSOM_CHARGE: 0.03, BLOSSOM_BONUS: 10,
  // Risks taken in a row (close shaves, bounces, daisies near danger) are a streak, and each is worth more than the last.
  // Play safe for too long and it is lost.
  DARE_TIME: 5, DARE_MOST: 5, DARE_DAISY: 6,      // seconds to take the next one; the most a risk is multiplied by; every so many earn a daisy
  DARE_REACH: 0.5,              // a daisy with something dangerous within this many seconds of it is a risk
  CHAIN_TIME: 2.5, CHAIN_FROM: 3,       // enemies bounced on within this many seconds of each other are a chain. From this one on, each is worth a daisy
  BOSS_BONUS: 250,              // for beating a boss with a full party, or nobody in reserve

  MAX_FRIENDS: 2,               // running with you at once. Anyone else you have beaten waits in reserve
  RESCUE_TIME: 1.2,
  STOMP_BOUNCE: 220,            // hop after landing on a lotus shot

  // Validation. A section is accepted only if one plan survives with every
  // switch pressed early, on time AND late (total slack = 2 x jitter).
  GAP_EASY: 0.46, GAP_HARD: 0.31,        // least time between two required switches
  JITTER_EASY: 0.066, JITTER_HARD: 0.042,
  HAZARD_PAD: 2,                         // hazards are this much fatter for the validator
  GAP_HAUNTED: 0.75, DEPTH_HAUNTED: 0.18,   // the same, and the most difficult the terrain gets, while something is interfering with the switch
  DECISION_TICKS: 5, MAX_STATES: 420, BOSS_STATES: 240, MAX_ATTEMPTS: 6, CHOICES: 4,
  ENEMY_SHARE: 0.45,            // base chance before pacing and unlocks
  NOVELTY: 0.9,                 // how much repeating itself counts against a section, next to one switch too many or too few
  WAIT_EASY: 4, WAIT_HARD: 3,  // seconds either side should stay safe for someone who never switches
  WAIT_COST: 0.8,               // how much each second beyond that counts against a section
  TERRAIN_WORK: 1500, PLAN_WORK: 1500,   // validation done per tick, small enough never to hold up a frame

  REFLECT_WINDOW: 0.15,
  REFLECT_FRONT: 9, REFLECT_BACK: 7, REFLECT_V: 10,  // reach beyond the collision box
  REFLECT_SPEED: 420,
  PACES: [1, 0.85, 0.7],         // game speeds on offer. Everything slows together, so nothing else changes
  RESUME_TIME: 1.5,             // countdown after a pause
  RING_TIME: 0.5,               // how long the ring around the Jesters' bomb takes to close
  SEEK_RATE: 170, SEEK_COMMIT: 105,      // how fast a loose homing shot steers, and how near it commits

  ARENA_FLOOR: 224, ARENA_CEIL: 38,   // the widest the corridor gets, so entering is never a step in
};

/**
 * Your characters. Add a line for each one: they all show up in the title screen picker, and
 * the ones you are not playing turn up as rivals, and are on your side once beaten in a duel (see rivals/).
 *   name   shown in the game's own font, which has A-Z, 0-9 and simple punctuation
 *   src    image file, drawn facing right, feet touching the bottom edge. Animated PNGs play every frame
 *   x      the column of the image that sits on the character's centre (default: the middle)
 *   air    frame shown in mid-air, counting from 1 (default 1)
 *   idle   frame shown standing still, counting from 1 (default 1)
 *   color  their friend marker in the HUD (default gold)
 *   boss   a second set of art, worn from the boss gate until the boss is gone: { src, x, air, idle }
 * With only one of the two sets, that one is worn all the time.
 * The size is free: only the picture changes, never the collision box.
 */
const CHARACTERS = [
  { name: 'Kris', src: 'kris_run.png', x: 16, air: 1, idle: 5, color: '#e8e0e4',
    boss: { src: 'ref.png', x: 24, air: 1, idle: 3 } },
  { name: 'Susie', src: 'susie_run.png', x: 22, air: 1, idle: 3, color: '#d850b8',
    boss: { src: 'susie_serious.png', x: 22, air: 1, idle: 3 } },
  { name: 'Ralsei', src: 'ralsei_run.png', x: 17, air: 1, idle: 3, color: '#4ccc90',
    boss: { src: 'ralsei_boss.png', x: 17, air: 1, idle: 3 } },
  { name: 'Noelle', src: 'noelle_run.png', x: 19, air: 2, idle: 1, color: '#eefc9c' },
  { name: 'Clover', src: 'clover_run.png', x: 10, air: 2, idle: 1, color: '#ffd21c',
    boss: { src: 'clover_serious.png', x: 10, air: 2, idle: 1 } },
];
/** Drawn by the game itself. Always playable; friends only while there are too few of your own. */
const BUILT_IN = [
];
const ROSTER = CHARACTERS.concat(BUILT_IN);
/** A name as the bitmap font can show it: capitals, accents dropped. */
const label = who => who.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

const DT = CONFIG.DT, HW = CONFIG.HW, HH = CONFIG.HH;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

/** Small seeded generator, so any run can be reproduced from its seed. */
class RNG {
  constructor(seed) { this.s = seed >>> 0; }
  next() {
    let t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  chance(p) { return this.next() < p; }
  pick(list) { return list[Math.floor(this.next() * list.length)]; }
}

/** Everything that scales is a smooth function of distance. */
const Difficulty = {
  at(x) { return 1 - Math.exp(-Math.max(0, x) / CONFIG.UNITS_PER_M / CONFIG.DIFFICULTY_SCALE); },
  /** Where a tier begins, in px. */
  startOf(tier) { return -Math.log(1 - (tier - 1) / 10) * CONFIG.DIFFICULTY_SCALE * CONFIG.UNITS_PER_M; },
  speed(x) {
    const late = Math.max(0, x) / CONFIG.UNITS_PER_M / CONFIG.EXTRA_SCALE;
    return lerp(CONFIG.SPEED_MIN, CONFIG.SPEED_MAX, Difficulty.at(x)) + CONFIG.SPEED_EXTRA * (1 - Math.exp(-late * late));
  },
  tier(x) { return Math.min(10, Math.floor(Difficulty.at(x) * 10) + 1); },
  switchGap(d) { return lerp(CONFIG.GAP_EASY, CONFIG.GAP_HARD, d); },
  jitterTicks(d) { return Math.round(lerp(CONFIG.JITTER_EASY, CONFIG.JITTER_HARD, d) / DT); },
  beat(d) { return lerp(0.86, 0.56, d); },      // seconds between forced switches
  /** Gravity switches a second the terrain should force on you, on average. */
  demand(d) { return lerp(0.16, 0.85, d); },
  /** The longest anyone should get by without switching. */
  wait(d) { return lerp(CONFIG.WAIT_EASY, CONFIG.WAIT_HARD, d); },
  lead(d) { return lerp(0.80, 0.42, d); },      // clear run-in at the start of a section
  settle(d) { return lerp(0.34, 0.24, d); },    // see TrajectoryValidator.exportStates
  hardStreak(d) { return Math.round(lerp(2, 5, d)); },
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/* ========================================================= 2. COLLISIONSYSTEM */

const DEATH = { NONE: 0, WALL: 1, HAZARD: 2, FALL: 3, ENEMY: 4, SHOT: 5, BLAST: 6 };
const DEATH_TEXT = ['', 'BROKEN AGAINST THE STONE', 'CUT DOWN BY A TRAP', 'LOST BEYOND THE WALKWAY',
                    'CLAIMED BY THE CASTLE GUARD', 'STRUCK DOWN BY A GUARDIAN', 'CAUGHT IN THE BLAST'];

/** The vertical state of a runner. The player IS a body; so is every validator ghost. */
function makeBody() { return { y: 0, vy: 0, g: 1, since: 9, surface: 0, refl: 0, aim: 0, aim2: 0, impact: 0, sprung: false }; }
function copyBody(a, b) {
  a.y = b.y; a.vy = b.vy; a.g = b.g; a.since = b.since; a.surface = b.surface; a.refl = b.refl; a.aim = b.aim; a.aim2 = b.aim2;
}
function bodyLike(b) { const a = makeBody(); copyBody(a, b); return a; }

const ARENA_MID = (CONFIG.ARENA_FLOOR + CONFIG.ARENA_CEIL) / 2;

/**
 * Where a homing shot is, given where it was and where its target is now. `age` is negative
 * until it is let go. A charged one matches the target's height until just before that; a
 * loose one steers after them, then commits to its line once it is close. Either way the
 * dodge is the same: move once it can no longer follow.
 */
function steer(shot, aim, targetY, age, distance, g) {
  // An echo looks once, a moment before it is let go, and flies at whatever height it saw.
  if (shot.echo) return age > -shot.echo - DT && age <= -shot.echo ? targetY : aim;
  if (shot.fast) return age < -shot.lock ? targetY : aim;
  if (age < 0) return shot.y;
  // Loose weights fall whichever way the player's own gravity points.
  if (shot.fall) return clamp(aim + g * shot.fall * DT, CONFIG.ARENA_CEIL + 14, CONFIG.ARENA_FLOOR - 14);
  // A bloom stops following sooner, and floats up into the open.
  if (shot.bloom && distance <= shot.bloom) return aim + clamp(ARENA_MID - aim, -95 * DT, 95 * DT);
  return distance > CONFIG.SEEK_COMMIT ? aim + clamp(targetY - aim, -CONFIG.SEEK_RATE * DT, CONFIG.SEEK_RATE * DT) : aim;
}

const CollisionSystem = {
  switchGravity(b) {
    b.g = -b.g;
    b.vy *= CONFIG.SWITCH_KEEP;
    b.since = 0;
    b.surface = 0;
  },

  /** Gravity turned over by someone else. It does not count as the player's own switch. */
  forceFlip(b) { b.g = -b.g; b.vy *= CONFIG.SWITCH_KEEP; b.surface = 0; },

  /**
   * Advance one body by one tick through env. Returns a DEATH code.
   *
   * The two axes are resolved separately, which is what tells a landing from a
   * crash: vertical motion against a horizontal face lands; horizontal motion
   * into anything solid is a vertical face, and always fatal. A tick moves at
   * most ~3.5px across and ~4.3px vertically (and the vertical test is swept),
   * so nothing can be tunnelled through.
   */
  step(b, env, pad) {
    b.since += DT;
    if (env.flip) CollisionSystem.forceFlip(b);
    if (env.copying) {                   // a copycat is about: `aim` is how high up this body has made it stand
      const c = env.copying, side = b.g > 0 ? c.low : c.high;
      if (!b.aim) b.aim = side; else if (b.since >= c.late) b.aim += clamp(side - b.aim, -c.rush * DT, c.rush * DT);
    } else if (env.copying === null) b.aim = 0;
    b.vy = clamp(b.vy + b.g * CONFIG.GRAVITY * DT, -CONFIG.VMAX, CONFIG.VMAX);
    const solids = env.solids, n = env.nSolids;
    for (let i = 0; i < n; i++) {        // a lift carries whoever is on it, and pushes whoever is in its way: it never crushes
      const s = solids[i];
      if (s.dy === 0 || s.x >= env.xR || s.x + s.w <= env.xL) continue;
      const above = s.y - s.dy - b.y - HH, below = b.y - HH - (s.y + s.h - s.dy);      // how clear of it they were
      if (s.heavy && s.dy * s.heavy > 0 && (s.heavy > 0 ? below > -0.6 && b.y - HH < s.y + s.h + pad : above > -0.6 && b.y + HH > s.y - pad)) return DEATH.ENEMY;   // under something heavy as it comes down
      if (above > -0.6) { if (b.surface > 0 && above < 0.6) b.y += s.dy; else b.y = Math.min(b.y, s.y - HH); }
      else if (below > -0.6) { if (b.surface < 0 && below < 0.6) b.y += s.dy; else b.y = Math.max(b.y, s.y + s.h + HH); }
    }
    const oldY = b.y;
    let on = null;
    let ny = oldY + b.vy * DT, hit = 0;

    if (b.vy > 0) {
      const from = oldY + HH - 0.06;      // a touch more than the overlap that is let pass below
      for (let i = 0; i < n; i++) {
        const s = solids[i];
        if (s.x < env.xR && s.x + s.w > env.xL && s.y - Math.min(0, s.dy) >= from && s.y <= ny + HH) { ny = s.y - HH; hit = 1; on = s; }
      }
    } else if (b.vy < 0) {
      const from = oldY - HH + 0.06;
      for (let i = 0; i < n; i++) {
        const s = solids[i], bot = s.y + s.h;
        if (s.x < env.xR && s.x + s.w > env.xL && bot - Math.max(0, s.dy) <= from && bot >= ny - HH) { ny = bot + HH; hit = -1; on = s; }
      }
    }
    b.y = ny;
    b.surface = 0;
    if (hit) {
      b.impact = Math.abs(b.vy);
      b.vy = 0;
      if (hit === b.g) { if (on.spring) { b.vy = -b.g * CONFIG.SPRING; b.sprung = true; } else b.surface = hit; }
    }

    let top = ny - HH + 0.05, bottom = ny + HH - 0.05, lift = 0;
    for (let i = 0; i < n; i++) {
      const s = solids[i];
      if (!(s.x < env.nxR && s.x + s.w > env.nxL && s.y < bottom && s.y + s.h > top)) continue;
      if (s.spring) {            // run into from the side, a pad throws you just the same
        if (b.vy * b.g >= 0) { b.vy = -b.g * CONFIG.SPRING; b.surface = 0; b.sprung = true; }
        continue;
      }
      const over = b.g > 0 ? ny + HH - s.y : s.y + s.h - ny + HH;
      if (over > CONFIG.CLIMB || b.vy * b.g < 0) return DEATH.WALL;
      lift = Math.max(lift, over);
    }
    if (lift) {      // only a low lip underfoot: step onto it, if there is headroom
      b.y = ny -= b.g * lift;
      if (!b.surface) b.impact = Math.abs(b.vy);
      b.vy = 0; b.surface = b.g;
      top = ny - HH + 0.05; bottom = ny + HH - 0.05;
      for (let i = 0; i < n; i++) {
        const s = solids[i];
        if (!s.spring && s.x < env.nxR && s.x + s.w > env.nxL && s.y < bottom && s.y + s.h > top) return DEATH.WALL;
      }
    }
    if (ny > CONFIG.VIEW_H + 24 || ny < -24) return DEATH.FALL;

    // Hazards use the box swept between the old and new x.
    const hz = env.hazards, m = env.nHazards;
    for (let i = 0; i < m; i++) {
      const h = hz[i];
      if (h.needs && (b.refl & h.needs) !== h.needs || h.unless && b.refl & h.unless) continue;   // only there for some
      if (h.seek) {                // every body has its own idea of where this one is
        let aim = h.path.slot ? b.aim2 : b.aim;
        if (h.leads) {             // the rest of its group flies in formation round the same aim
          aim = steer(h.path, aim, ny, h.now, h.bx + h.bw / 2 - env.nx, b.g);
          if (h.path.slot) b.aim2 = aim; else b.aim = aim;
        }
        if (h.now < 0) continue;
        h.by = aim + h.off - h.bh / 2;
      }
      if (h.copies) h.by = b.aim - h.bh / 2;
      if (h.bounce) {              // made to be landed on: come down on it and be thrown back up. Any other touch hurts
        const deep = b.g > 0 ? ny + HH - h.by : h.by + h.bh - ny + HH;
        if (deep <= 9) {
          if (deep >= 0 && b.vy * b.g >= 0 && h.bx < env.nxR && h.bx + h.bw > env.nxL) { b.vy = -b.g * CONFIG.SPRING; b.surface = 0; b.sprung = true; }
          continue;
        }
      }
      if (h.pickup) {
        if (CollisionSystem.hitsBody(env.nx, ny, h)) b.refl |= h.reflBit;
        continue;
      }
      if (h.reflBit) {
        if (b.refl & h.reflBit) continue;
        if (h.stomp) {
          if (env.allowReflect && CollisionSystem.landsOn(oldY, ny, b.g, env.nx, h, pad)) {
            b.refl |= h.reflBit;
            b.vy = -b.g * CONFIG.STOMP_BOUNCE;
            continue;
          }
        } else
        if (env.allowReflect && b.since <= CONFIG.REFLECT_WINDOW && CollisionSystem.inReflectBox(env.nx, ny, h)) {
          b.refl |= h.reflBit;
          continue;
        }
      }
      if (h.bx - pad < env.nxR && h.bx + h.bw + pad > env.xL &&
          h.by - pad < ny + HH && h.by + h.bh + pad > ny - HH) return h.lethal || DEATH.HAZARD;
    }
    return DEATH.NONE;
  },

  inReflectBox(x, y, h) {
    return h.bx < x + HW + CONFIG.REFLECT_FRONT && h.bx + h.bw > x - HW - CONFIG.REFLECT_BACK &&
           h.by < y + HH + CONFIG.REFLECT_V && h.by + h.bh > y - HH - CONFIG.REFLECT_V;
  },
  /**
   * Landing on a shot: the feet (whichever way gravity points) cross its near
   * face this tick. Touching it any other way is an ordinary hit. Something as big as a boss
   * is a little forgiving about how late the feet arrive.
   */
  landsOn(oldY, y, g, x, h, pad = 0) {
    if (h.bx >= x + HW || h.bx + h.bw <= x - HW || (y - oldY) * g <= 0) return false;
    const face = g > 0 ? h.by : h.by + h.bh;
    return (oldY + g * HH - face) * g <= (h.slack || 2) && (y + g * HH - face) * g >= -pad;
  },
  /** Within `reach` of an obstacle's box. */
  near(x, y, bx, by, bw, bh, reach) {
    return bx - reach < x + HW && bx + bw + reach > x - HW && by - reach < y + HH && by + bh + reach > y - HH;
  },
  hitsBody(x, y, h) {
    return h.bx < x + HW && h.bx + h.bw > x - HW && h.by < y + HH && h.by + h.bh > y - HH;
  },
};

/* ========================================================= 3. HAZARD & ENEMY */

/**
 * Obstacles move as a pure function of the runner's world x, not of a clock.
 * The runner's x only ever advances, at a speed that is itself a function of x,
 * so this looks like ordinary timed motion while making "where will the blade
 * be when the player gets there" exactly the same for validator and game.
 */
class Hazard {
  constructor(kind, x, y, w, h, motion) {
    this.kind = kind;
    this.x0 = x; this.y0 = y; this.bw = w; this.bh = h;
    this.axis = motion ? motion.axis : null;
    this.amp = motion ? motion.amp : 0;
    this.period = motion ? motion.period : 1;   // in px of runner travel
    this.phase = motion ? motion.phase : 0;
    this.lethal = DEATH.HAZARD;
    this.bounce = false;       // true for something made to be landed on
    this.reflBit = 0;
    this.dir = 1;
    this.place(0);
  }
  place(px) {
    const a = this.axis ? Math.PI * 2 * px / this.period + this.phase : 0;
    const o = this.axis ? this.amp * Math.sin(a) : 0;
    this.cx = this.x0 + (this.axis === 'x' ? o : 0);
    this.cy = this.y0 + (this.axis === 'y' ? o : 0);
    this.dir = Math.cos(a) >= 0 ? 1 : -1;
    this.bx = this.cx - this.bw / 2;
    this.by = this.cy - this.bh / 2;
  }
}

/** Castle inhabitants. `side` is the surface they stand on: 1 floor, -1 ceiling, 0 floating. */
class Enemy extends Hazard {
  constructor(type, x, y, side, motion) {
    const t = Enemy.TYPES[type];
    super(type, x, y, t.w, t.h, motion);
    this.side = side;
    this.lethal = DEATH.ENEMY;
  }
}
Enemy.TYPES = {};             // width and height of each, from the files in enemies/

/** Motion shared by the validator and renderer. Enemies supply additional paths. */
const MOVER_PATHS = {
  bloom(m, px) {
    const t = clamp((px - m.x) / m.w + 0.55, 0, 1);
    return m.y0 - m.amp * t * t * (3 - 2 * t);
  },
};

/**
 * Anything solid. `side`: 1 floor or -1 ceiling (walls), 2 mid-corridor, 0 the walkways themselves.
 * Every one is made here, with the same fields, because the validator reads them millions of times.
 * Those with a `kind` do something. Like the hazards, it goes by the runner's x and nothing else.
 *   lift     drifts up and down, carrying whoever is on (or under) it
 *   bloom    a Glasshouse platform that rises once as its stem grows
 *   crumble  cracked stone: it gives way `hold` px after the runner reaches it
 *   spring   a lily pad that throws you back up without a switch
 * Enemies that are part of the terrain add kinds of their own: see `movers` in ENEMIES.
 */
class Solid {
  constructor(x, y, w, h, side, kind = '', o = null) {
    this.kind = kind; this.spring = kind === 'spring'; this.path = MOVER_PATHS[kind] || null;   // path(solid, px): its height, if it moves in a way of its own
    this.x = x; this.y = this.y0 = y; this.w = w; this.h = h;
    this.side = side; this.shaved = side === 2; this.facing = 1;
    this.amp = 0; this.period = 1; this.phase = 0; this.hold = 0; this.dy = 0; this.gone = false; this.heavy = 0;      // heavy: 1 or -1 if it crushes whoever is under (or over) it as it comes
    this.pressed = -9; this.beat = -99; this.creaked = this.broken = false;
    if (o) Object.assign(this, o);
  }
  yAt(px) {
    if (this.path) return this.path(this, px);
    return this.y0 + this.amp * Math.sin(Math.PI * 2 * px / this.period + this.phase);
  }
  brokenAt(px) { return this.kind === 'crumble' && px > this.x + this.hold; }
  place(px, from) {
    if (this.kind === 'lift' || this.path) { this.y = this.yAt(px); this.dy = this.y - this.yAt(from); }
    else this.gone = this.brokenAt(px);
  }
}

/** A daisy hung somewhere awkward. Kept only if the validator proves it can be taken safely. */
class Blossom extends Hazard {
  constructor(x, y, bit) {
    super('blossom', x, y, 16, 16, null);
    this.pickup = true; this.taken = false; this.reflBit = bit;
  }
}

/* ============================================================ 4. ENVIRONMENTS */

/** The solids and hazards close to the runner for one tick. Reused, never reallocated. */
class Env {
  constructor() {
    this.solids = []; this.nSolids = 0;
    this.hazards = []; this.nHazards = 0;
    this.xL = 0; this.xR = 0; this.nx = 0; this.nxL = 0; this.nxR = 0;
    this.allowReflect = false;
    this.copying = null;       // the copycat that is watching the runner, if any
  }
  gather(segments, x, nx) {
    this.xL = x - HW; this.xR = x + HW;
    this.nx = nx; this.nxL = nx - HW; this.nxR = nx + HW;
    const lo = this.xL - 10, hi = this.nxR + 10;
    let n = 0, m = 0;
    this.copying = null;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || seg.x > hi || seg.x + seg.w < lo) continue;
      const S = seg.solids;
      for (let j = 0; j < S.length; j++) {
        const s = S[j];
        if (s.x >= hi || s.x + s.w <= lo) continue;
        if (s.kind) { s.place(nx, x); if (s.gone) continue; }
        this.solids[n++] = s;
      }
      const H = seg.hazards;
      for (let j = 0; j < H.length; j++) {
        const h = H[j];
        if (h.copies && nx > h.from && nx < h.x0 + 60) this.copying = h;
        if (h.taken || h.x0 - h.amp - 40 > hi || h.x0 + h.amp + 40 < lo) continue;
        h.place(nx);
        if (h.bx < hi && h.bx + h.bw > lo) this.hazards[m++] = h;
      }
    }
    this.nSolids = n; this.nHazards = m;
  }
}

/** Validator view of running through terrain at the real speed. */
class TravelEnv extends Env {
  constructor() { super(); this.pair = [null, null]; }
  begin(prev, seg, x, end, speedAt) {
    this.pair[0] = prev; this.pair[1] = seg;
    this.px = x; this.end = end; this.speedAt = speedAt;
    return this;
  }
  /** The same, across terrain that has already been laid. */
  beginAcross(segments, x, seconds, speedAt) {
    this.pair = segments;
    this.px = x; this.end = x + speedAt(x) * seconds; this.speedAt = speedAt;
    return this;
  }
  advance() {
    if (this.px >= this.end) return false;
    const nx = this.px + this.speedAt(this.px) * DT;
    this.gather(this.pair, this.px, nx);
    this.px = nx;
    return true;
  }
}

/**
 * Validator view of a planned boss attack. The boss keeps pace with the runner
 * over flat ground, so everything is worked out in the runner's own frame.
 */
class ArenaEnv extends Env {
  constructor() {
    super(); this.copying = undefined;
    this.solids = [new Solid(0, 0, 0, 300, 0), new Solid(0, 0, 0, 300, 0)];
    this.nSolids = 2;
    this.boxes = [];
    this.aiming = [false, false];     // whether anything in each homing group can still use its aim: see merge()
  }
  /** shots: planned flights (see Boss.script), t from now. The first `skip` seconds must be harmless. */
  begin(x, floorY, ceilY, shots, muzzle, skip) {
    this.xL = this.nxL = x - HW; this.xR = this.nxR = x + HW; this.nx = x;
    this.solids[0].x = this.solids[1].x = x - 100;
    this.solids[0].w = this.solids[1].w = 200;
    this.solids[0].y = floorY; this.solids[1].y = ceilY - 300;
    this.boxes.length = 0; this.aim = this.aim2 = 0; this.goal = 0; this.flip = false;
    let bit = 1, end = 0;
    const tags = {};
    const led = [false, false];
    for (const path of shots) {
      const k = Projectile.KINDS[path.kind];
      this.boxes.push({ sx: x + muzzle, path, t: path.t, bw: k.w, bh: k.h, bx: 0, by: 0, bounce: false, flips: !!k.flips, reflBit: k.counter && bit < 16 ? bit : 0,
                        stomp: k.counter === 'stomp', slack: k.slack, seek: !!path.seek, leads: false, off: 0, now: 0, lethal: DEATH.SHOT });
      if (path.seek && !led[path.slot]) {
        led[path.slot] = this.boxes[this.boxes.length - 1].leads = true;
        if (path.slot) this.aim2 = path.y; else this.aim = path.y;
      }
      const box = this.boxes[this.boxes.length - 1];
      if (path.echo) box.leads = true;
      if (k.counter === 'snap') box.pickup = true;
      else if (k.counter) this.goal |= bit;
      if (path.trap !== undefined) {           // see Boss.spring: it counts if the player was HERE at this moment
        this.boxes.push({ path, t: path.t, trap: path.t + path.trap, pickup: true, reflBit: bit, bw: 60, bh: 26, bx: x - 30, by: path.move(0).y - 13 });
        this.goal |= bit; bit <<= 1;
      }
      if (path.tag && k.counter) tags[path.tag] = (tags[path.tag] || 0) | bit;
      if (k.counter) bit <<= 1;
      end = Math.max(end, path.t + (path.move ? path.life : (muzzle + 50) / path.speed));
    }
    for (const b of this.boxes) { b.needs = tags[b.path.needs] || 0; b.unless = tags[b.path.unless] || 0; }
    this.ticks = Math.ceil((end + 0.1) / DT);
    this.i = Math.round(skip / DT);
    return this;
  }
  advance() {
    if (this.i >= this.ticks) return false;
    const t = ++this.i * DT;
    let m = 0;
    this.flip = false;
    this.aiming[0] = this.aiming[1] = false;
    for (const b of this.boxes) {
      const age = t - b.t;
      if (b.trap !== undefined) { if (t >= b.trap && t - DT < b.trap) this.hazards[m++] = b; continue; }
      if (b.flips) { if (age >= 0 && age < DT) this.flip = !this.flip; continue; }
      if (b.path.move) {
        if (age < 0 || age > b.path.life) continue;
        const o = b.path.move(age);
        if (!o.on) continue;
        b.bw = o.w; b.bh = o.h;
        b.bx = this.nx + o.x - o.w / 2; b.by = o.y - o.h / 2;
      } else {
        if (age < 0 && !b.seek) continue;
        b.bx = b.sx - b.path.speed * Math.max(0, age) - b.bw / 2;
        if (b.seek) {
          if (age >= -Math.max(1, b.path.echo) && !(b.path.echo && age <= -b.path.echo - DT) && b.bx + b.bw > this.xL - 12) this.aiming[b.path.slot] = true;
          b.now = age; b.off = b.path.sway ? b.path.sway(age) : 0;
          if (b.bx + b.bw > this.xL - 40) this.hazards[m++] = b;
          continue;
        }
        b.by = flightY(b.path, age) - b.bh / 2;
      }
      if (b.bx < this.nxR + 40 && b.bx + b.bw > this.xL - 40) this.hazards[m++] = b;
    }
    this.nHazards = m;
    return true;
  }
}

/* ====================================================== 5. TRAJECTORYVALIDATOR */

/** Early, on time and late. Travel also tests early/late and late/early on successive switches. */
class Plan {
  constructor() { this.b = Array.from({ length: 5 }, makeBody); this.wait = [-1, -1, -1, -1, -1]; this.alternate = false; this.mask = 0; this.turns = 0; this.path = null; }
  copy(o) {
    this.alternate = o.alternate;
    for (let i = 0; i < this.b.length; i++) { copyBody(this.b[i], o.b[i]); this.wait[i] = o.wait[i]; }
    this.mask = o.mask; this.turns = o.turns; this.path = o.path;
    return this;
  }
  static at(y, g, surface) {
    const p = new Plan();
    for (const b of p.b) { b.y = y; b.g = g; b.surface = surface; }
    return p;
  }
  static from(body) { const p = new Plan(); for (const b of p.b) copyBody(b, body); return p; }
}

/**
 * Breadth-first search over gravity-switch timings, using CollisionSystem.step.
 *
 * Every few ticks each surviving plan forks into "keep going" and "switch now".
 * Near-identical plans are merged, so the frontier stays at a few dozen states.
 * Every plan remembers (as a bitmask) which entry states can lead to it; `ok`
 * is true only when EVERY entry state still has a survivor. That stops a
 * section from being accepted because it works for ceiling runners while anyone
 * arriving on the floor is doomed.
 */
class TrajectoryValidator {
  constructor() {
    this.cur = Array.from({ length: CONFIG.MAX_STATES }, () => new Plan());
    this.seen = new Map();
    this.spare = [];
    this.n = 0;
  }

  search(entries, env, opts) { this.start(entries, env, opts); return this.run(Infinity); }

  /** The same search in instalments: start() once, then run() until it returns a result.
      `work` is roughly how many plans to move on by one tick, so every instalment takes about as long. */
  start(entries, env, opts) {
    const cur = this.cur, n = Math.min(entries.length, opts.states || CONFIG.MAX_STATES);
    this.samples = env instanceof TravelEnv ? 5 : 3;
    this.env = env; this.opts = opts; this.gap = opts.gap;
    let full = 0;
    for (let i = 0; i < n; i++) {
      cur[i].copy(entries[i]);
      cur[i].mask = 1 << (i % 30);
      cur[i].path = opts.trace ? { tick: -1, from: i, prev: null } : null;     // each switch, back to the entry it began at
      full |= cur[i].mask;
      for (const b of cur[i].b) { b.refl = 0; b.aim = env.aim || 0; b.aim2 = env.aim2 || 0; }
    }
    this.n = n; this.full = full; this.tick = 0;
  }
  run(work) {
    const { gap, jitter, pad } = this.opts, env = this.env, cur = this.cur, full = this.full;
    const D = CONFIG.DECISION_TICKS, MAX = this.opts.states || CONFIG.MAX_STATES;
    let n = this.n, tick = this.tick;
    while (n && env.advance()) {
      if (tick % D === 0) {
        for (let i = 0, m = n; i < m && n < MAX; i++) {
          const s = cur[i];
          if (s.wait[2] >= 0 || s.b[1].since < gap) continue;
          const c = cur[n++].copy(s);
          c.wait[0] = 0; c.wait[1] = jitter; c.wait[2] = 2 * jitter; c.turns++;
          if (this.samples === 5) {
            c.wait[3] = c.alternate ? 2 * jitter : 0;
            c.wait[4] = 2 * jitter - c.wait[3];
            c.alternate = !c.alternate;
          }
          if (s.path) c.path = { tick, from: 0, prev: s.path };
        }
      }
      let w = 0;
      for (let i = 0; i < n; i++) {
        const s = cur[i];
        let alive = true;
        for (let k = 0; k < this.samples && alive; k++) {
          const b = s.b[k];
          if (s.wait[k] === 0) CollisionSystem.switchGravity(b);
          if (s.wait[k] >= 0) s.wait[k]--;
          alive = CollisionSystem.step(b, env, pad) === DEATH.NONE;
        }
        if (alive) { if (w !== i) { cur[i] = cur[w]; cur[w] = s; } w++; }
      }
      n = w;
      if (tick % D === D - 1) n = this.merge(n);
      tick++;
      if ((work -= n + 12) <= 0 && n) { this.n = n; this.tick = tick; return null; }
    }
    n = this.merge(n);
    this.n = n;
    let cover = 0, refl = 0, reflMask = 0, turns = n ? Infinity : 0;   // turns: fewest switches that get you through
    const goal = env.goal === undefined ? -1 : env.goal;     // counters that actually wound a boss
    for (let i = 0; i < n; i++) {
      const p = cur[i], r = p.b[0].refl & p.b[1].refl & p.b[2].refl & goal & (this.samples === 5 ? p.b[3].refl & p.b[4].refl : -1);
      cover |= p.mask; turns = Math.min(turns, p.turns);
      if (r) { refl |= r; reflMask |= p.mask; }
    }
    return { ok: n > 0 && cover === full, full, cover, refl, reflMask, turns };
  }

  merge(n) {
    const cur = this.cur, seen = this.seen, aiming = this.env.aiming || [true, true];     // where a spent shot was aimed tells nobody apart
    seen.clear();
    let w = 0;
    for (let i = 0; i < n; i++) {
      const p = cur[i], m = p.b[1];
      let key = Math.round((m.y + 24) / 3);
      key = key * 15 + Math.round(m.vy / 80) + 7;
      key = key * 2 + (m.g > 0 ? 1 : 0);
      key = key * 12 + (m.since >= this.gap ? 11 : Math.floor(m.since / 0.05));  // past the gap, its age no longer matters
      key = key * 120 + Math.round((p.b[0].y + 24) / 3);
      key = key * 120 + Math.round((p.b[2].y + 24) / 3);
      key = key * 32 + p.wait[2] + 1;
      key = (key * 16 + (m.refl & 15)) * 16 + (p.b[0].refl & m.refl & p.b[2].refl & 15);
      key = (key * 35 + (aiming[0] ? Math.round(clamp(m.aim, 0, 272) / 8) : 0)) * 35 + (aiming[1] ? Math.round(clamp(m.aim2, 0, 272) / 8) : 0);
      const at = seen.get(key);
      if (at !== undefined) { cur[at].mask |= p.mask; cur[at].turns = Math.min(cur[at].turns, p.turns); continue; }
      seen.set(key, w);
      if (w !== i) { cur[i] = cur[w]; cur[w] = p; }
      w++;
    }
    return w;
  }

  /** After a traced search: the switches of a good route to show someone who comes in with gravity `g`, or null.
      A little busier than it has to be. */
  route(entries, g) {
    let best = null, score = Infinity, least = Infinity;
    const count = p => { let n = 0; for (let o = p.path; o.prev; o = o.prev) n++; return n; };
    const root = p => { let o = p.path; while (o.prev) o = o.prev; return entries[o.from].b[1]; };
    const fits = this.cur.slice(0, this.n).filter(p => p.wait[2] < 0 && root(p).g === g && root(p).surface);
    for (const p of fits) least = Math.min(least, count(p));
    for (const p of fits) {
      const n = count(p);
      if (!n) continue;
      let gap = 90;
      for (let o = p.path; o.prev; o = o.prev) gap = Math.min(gap, o.tick - o.prev.tick);
      const k = Math.abs(n - least - 1) * 30 - gap;
      if (k < score) { score = k; best = p; }
    }
    if (!best) return null;
    const ticks = [];
    let o = best.path;
    for (; o.prev; o = o.prev) ticks.unshift(o.tick);
    return { from: o.from, ticks };
  }

  /**
   * Snapshot the reachable states, to become the next section's entry states.
   * Plans that switched within the last `settle` seconds are left out: by then
   * the next section was already in full view, so flying into it is an ordinary
   * misplay, not something the generator has to rescue.
   */
  exportStates(settle) {
    const out = [];
    for (let i = 0; i < this.n; i++) {
      const p = this.cur[i];
      if (p.wait[2] < 0 && p.b[2].since >= settle) out.push((this.spare.pop() || new Plan()).copy(p));
    }
    return out;
  }
  /** Take back exported states nobody needs any more, to save the garbage collector the work. */
  recycle(states) { if (states && this.spare.length < 6000) for (const p of states) this.spare.push(p); }
}

/* ============================================ 6. TERRAIN: BUILDER & PATTERNS */

let nextSegmentId = 1;

/** Lays one section left to right. Horizontal amounts are in seconds of travel. */
class SectionBuilder {
  constructor(x, floorY, ceilY, speed, d, rng, lean = 0, room = 0) {
    this.room = room;
    this.shape = shapeAt(room, x);
    this.lean = lean;                          // -LEAN..LEAN: which side trouble prefers, + being the floor
    this.x = this.cx = x;
    this.floorY = floorY; this.ceilY = ceilY;
    this.v = speed; this.d = d; this.rng = rng;
    this.beat = Difficulty.beat(d);
    this.fx = this.ux = x;
    this.fHole = this.uHole = false;
    this.seg = {
      id: nextSegmentId++, x, w: 0, kind: 'run', pattern: '',
      floorPieces: [], ceilPieces: [], beams: [], movers: [], loose: null, solids: [], hazards: [], walls: [], spikes: [], saws: [], perches: [],
      floorY, ceilY, theme: 0, canvas: null, dirty: false, moth: null, out: null,   // out: reachable states at the far end
    };
  }
  /** A side to put trouble on: more often than not, the one the player has been keeping to. */
  side() { return this.rng.chance(0.5 + this.lean) ? 1 : -1; }
  /** The side for the next piece of trouble: the other one with chance `p`, more or less. */
  turn(side, p) { return this.rng.chance(clamp(p - side * this.lean * 0.7, 0, 1)) ? -side : side; }

  get H() { return this.floorY - this.ceilY; }
  get mid() { return (this.floorY + this.ceilY) / 2; }

  /** Remember a tempting, risky spot where a blossom could hang. */
  perch(x, y) { this.seg.perches.push({ x: Math.round(x), y: Math.round(y) }); }
  /** Hang up to two blossoms on this section's perches. */
  hangBlossoms(must) {
    const spots = this.seg.perches;
    for (let bit = 1; bit <= 2 && spots.length; bit <<= 1) {
      if (!(must && bit === 1) && !this.rng.chance(0.55)) continue;
      const s = spots.splice(this.rng.int(0, spots.length - 1), 1)[0];
      this.seg.hazards.push(new Blossom(s.x, s.y, bit));
    }
  }

  gap(seconds) { this.cx += Math.max(4, Math.round(this.v * seconds)); }
  advance(px) { this.cx += Math.round(px); }

  closeFloor() {
    if (this.cx > this.fx) this.seg.floorPieces.push({ x: this.fx, w: this.cx - this.fx, y: this.floorY, hole: this.fHole });
    this.fx = this.cx;
  }
  closeCeil() {
    if (this.cx > this.ux) this.seg.ceilPieces.push({ x: this.ux, w: this.cx - this.ux, y: this.ceilY, hole: this.uHole });
    this.ux = this.cx;
  }
  setFloor(y) {
    y = CONFIG.FLOOR_MIN + CONFIG.STEP * Math.round((clamp(y, CONFIG.FLOOR_MIN, CONFIG.FLOOR_MAX) - CONFIG.FLOOR_MIN) / CONFIG.STEP);
    if (y !== this.floorY) { this.closeFloor(); this.floorY = y; }
  }
  setCeil(y) {
    y = CONFIG.CEIL_MIN + CONFIG.STEP * Math.round((clamp(y, CONFIG.CEIL_MIN, CONFIG.CEIL_MAX) - CONFIG.CEIL_MIN) / CONFIG.STEP);
    if (y !== this.ceilY) { this.closeCeil(); this.ceilY = y; }
  }
  /** side: 1 floor, -1 ceiling */
  pit(side, px) {
    this.perch(this.cx + px / 2, side > 0 ? this.floorY - 20 : this.ceilY + 20);
    if (side > 0) { this.closeFloor(); this.fHole = true; } else { this.closeCeil(); this.uHole = true; }
    this.advance(px);
    if (side > 0) { this.closeFloor(); this.fHole = false; } else { this.closeCeil(); this.uHole = false; }
  }
  wallAt(side, x, w, h) {
    h = Math.round(h);
    const s = new Solid(x, side > 0 ? this.floorY - h : this.ceilY, w, h, side);
    this.perch(x + w / 2, side > 0 ? s.y - 18 : s.y + h + 18);
    this.seg.solids.push(s);
    this.seg.walls.push(s);
  }
  wall(side, w, h) { w = Math.round(w); this.wallAt(side, this.cx, w, h); this.advance(w); }
  /** Highest wall that still leaves a comfortable lane past its tip. */
  wallHeight(lo, hi) { return clamp(this.H * this.rng.range(lo, hi), 24, this.H - HH * 2 - 26); }

  spikes(side, count) {
    const y = side > 0 ? this.floorY : this.ceilY;
    this.perch(this.cx + count * CONFIG.SPIKE_W / 2, y - side * 36);
    this.spikesAt(side, this.cx, y, count);
    this.advance(count * CONFIG.SPIKE_W);
  }
  /** Spikes pointing away from a face at height y. side 1 points up. `on`: the beam they grow from. */
  spikesAt(side, x, y, count, on) {
    const w = count * CONFIG.SPIKE_W, h = new Hazard('spikes', x + w / 2, y - side * 7, w - 5, 14);
    h.on = on;
    this.seg.hazards.push(h);
    this.seg.spikes.push({ x, count, side, y, on });
  }

  /* Mid-corridor terrain. Beams can be run along on top and underneath; their ends are walls. */
  beam(x, y, w, h) {
    const s = new Solid(Math.round(x), Math.round(y), Math.round(w), Math.round(h), 2);
    this.perch(s.x + s.w / 2, s.y - 18);
    this.perch(s.x + s.w / 2, s.y + s.h + 18);
    this.seg.solids.push(s);
    this.seg.beams.push(s);
    return s;
  }
  mover(kind, x, y, w, h, o) {
    const p = new Solid(Math.round(x), Math.round(y), Math.round(w), h, 2, kind, o);
    this.seg.solids.push(p);
    this.seg.movers.push(p);
    return p;
  }
  /** A platform that rides up and down, as far as `reach` either way if there is room for it. */
  lift(x, y, w, reach) {
    const h = 14, lo = this.ceilY + CONFIG.LANE, hi = this.floorY - CONFIG.LANE - h, amp = Math.min(reach, (hi - lo) / 2);
    y = clamp(y, lo + amp, hi - amp);
    this.perch(x + w / 2, y - amp - 20); this.perch(x + w / 2, y + amp + h + 20);
    return this.mover('lift', x, y, w, h, { amp, period: this.v * lerp(3.2, 2.2, this.d), phase: this.rng.range(0, 6.28) });
  }
  crumble(x, y, w) {
    this.perch(x + w * 0.35, y - 18); this.perch(x + w * 0.35, y + 32);
    return this.mover('crumble', x, y, w, 14, { hold: this.v * lerp(0.5, 0.36, this.d) });
  }
  /** A pad on a walkway (or on the face of a beam at height `y`). The top of its throw is a good place for a daisy. */
  spring(side, y = side > 0 ? this.floorY : this.ceilY) {
    const p = this.mover('spring', this.cx, side > 0 ? y - 6 : y, 22, 6, { facing: side });
    this.perch(this.cx + this.v * 0.25, y - side * 82);
    this.advance(22);
    return p;
  }
  /** An ordinary beam, or now and then one that does something. */
  plank(x, y, w) {
    if (this.d < 0.1 || !this.rng.chance(0.25)) return this.beam(x, y, w, 14);
    return this.rng.chance(0.5) ? this.lift(x, y, w, this.rng.int(10, 20)) : this.crumble(x, y, w);
  }
  /** Take the walkways away between two points already passed. */
  hollow(from, to, floor, ceil) {
    const end = this.cx;
    this.cx = Math.round(from); if (floor) { this.closeFloor(); this.fHole = true; } if (ceil) { this.closeCeil(); this.uHole = true; }
    this.cx = Math.round(to); if (floor) { this.closeFloor(); this.fHole = false; } if (ceil) { this.closeCeil(); this.uHole = false; }
    this.cx = end;
  }
  /** Something harmless to play with, for a stretch with nothing else in it. */
  toy() {
    const r = this.rng, w = r.int(70, 120), y = this.beamY(14), pick = r.next();
    if (pick < 0.35) this.spring(r.pick([1, -1]));
    else { if (pick < 0.7) this.lift(this.cx, y, w, r.int(12, 24)); else this.beam(this.cx, y, w, 14); this.advance(w); }
  }
  /** Open right out. Outward steps are always safe. */
  open() { this.setFloor(CONFIG.FLOOR_MAX); this.setCeil(CONFIG.CEIL_MIN); }
  /**
   * Make room for a middle at least `need` high, and otherwise go back to the shape of the room: see ROOMS.
   * A step in is fatal to whoever is on that side, so there is only ever one at a time, with a beat after it.
   */
  widen(need) {
    let { floor, ceil } = this.shape;
    while (floor - ceil < need) {              // open the side that is open already, if there is one
      if (floor < CONFIG.FLOOR_MAX && (this.floorY > floor || ceil <= CONFIG.CEIL_MIN || this.ceilY >= ceil)) floor += CONFIG.STEP;
      else if (ceil > CONFIG.CEIL_MIN) ceil -= CONFIG.STEP;
      else break;
    }
    this.setFloor(Math.max(this.floorY, floor)); this.setCeil(Math.min(this.ceilY, ceil));
    const low = this.floorY > floor, high = this.ceilY < ceil;
    if (!low && !high || !this.rng.chance(0.5)) return;
    if (low && (!high || this.side() > 0)) this.setFloor(floor); else this.setCeil(ceil);
    this.gap(this.beat * 0.9);
  }
  /** A height for a beam `h` thick with a full lane on either side of it. */
  beamY(h) { return this.rng.int(this.ceilY + CONFIG.LANE, this.floorY - CONFIG.LANE - h); }
  /** A stretch of spikes on one face of a beam, `at` and `to` as fractions of its length. */
  spikesOn(beam, side, at, to) {
    const room = beam.w * (to - at) - 8, count = Math.floor(Math.min(room, 66) / CONFIG.SPIKE_W);
    if (count >= 2) this.spikesAt(side, Math.round(beam.x + beam.w * at + 4), side > 0 ? beam.y : beam.y + beam.h, count, beam);
  }
  /** Slip one loose beam or block between the obstacles of any other pattern, if there is room. */
  addLoose(from) {
    const r = this.rng, end = this.cx - 30;
    if (end - from < 60 || this.seg.hazards.some(h => h.roams)) return;      // nothing in the way of an enemy that needs the whole corridor
    const w = r.int(34, Math.min(130, end - from)), x = r.int(from, end - w), h = r.chance(0.7) ? 14 : r.int(24, 38);
    const over = p => p.x < x + w + 10 && p.x + p.w > x - 10, S = this.seg;
    const floor = Math.min(this.fx < x + w + 10 ? this.floorY : 999, ...S.floorPieces.filter(over).map(p => p.y));
    const ceil = Math.max(this.ux < x + w + 10 ? this.ceilY : 0, ...S.ceilPieces.filter(over).map(p => p.y));
    if (floor - ceil - h < CONFIG.LANE * 2) return;
    const y = r.int(ceil + CONFIG.LANE, floor - CONFIG.LANE - h), M = 16;
    if (S.walls.some(o => o.x < x + w + M && o.x + o.w > x - M && o.y < y + h + M && o.y + o.h > y - M)) return;
    if (S.hazards.some(o => {
      const ax = o.bw / 2 + (o.axis === 'x' ? o.amp : 0) + M, ay = o.copies || o.tall ? 999 : o.bh / 2 + (o.axis === 'y' ? o.amp : 0) + 4;      // a copycat crosses from one walkway to the other, and a flytrap nearly reaches
      return o.x0 - ax < x + w && o.x0 + ax > x && o.y0 - ay < y + h && o.y0 + ay > y;
    })) return;
    S.loose = this.beam(x, y, w, h);
  }

  saw(seconds, phase) {
    const top = this.ceilY, bot = this.floorY;
    this.seg.hazards.push(new Hazard('saw', this.cx, this.mid, 22, 22,
      { axis: 'y', amp: this.H / 2 - 15, period: this.v * seconds, phase }));
    this.seg.saws.push({ x: this.cx, top, bot });
  }
  /** A blade that runs side to side: along a walkway, or down the middle if side is 0. */
  sweep(side, amp, seconds, phase) {
    const y = side > 0 ? this.floorY - 9 : side < 0 ? this.ceilY + 9 : this.mid;
    this.advance(amp + 12);
    this.perch(this.cx, y - (side || 1) * 40);
    this.seg.hazards.push(new Hazard('saw', this.cx, y, 22, 22, { axis: 'x', amp, period: this.v * seconds, phase }));
    this.seg.saws.push({ x: this.cx, y, amp });
    this.advance(amp + 12);
  }
  enemy(type, side, motion) {
    const t = Enemy.TYPES[type];
    const y = side > 0 ? this.floorY - t.h / 2 : side < 0 ? this.ceilY + t.h / 2 : this.mid;
    this.seg.hazards.push(new Enemy(type, this.cx, y, side, motion));
  }
  finish() {
    this.closeFloor(); this.closeCeil();
    const s = this.seg;
    s.w = this.cx - this.x;
    for (const p of s.floorPieces) if (!p.hole) s.solids.push(new Solid(p.x, p.y, p.w, 300, 0));
    for (const p of s.ceilPieces) if (!p.hole) s.solids.push(new Solid(p.x, p.y - 300, p.w, 300, 0));
    s.floorY = this.floorY; s.ceilY = this.ceilY;
    return s;
  }
}

/** Enemies that will do as one obstacle among others, by name: (builder, side). Filled in by ENEMIES. */
const OBSTACLES = {};
/** One obstacle on one side, used by the composite patterns. */
function placeObstacle(b, side, allow) {
  const r = b.rng, kind = r.pick(allow);
  if (kind === 'wall') b.wall(side, r.range(14, 30), b.wallHeight(0.26, 0.5));
  else if (kind === 'spikes') b.spikes(side, r.int(3, 6));
  else if (kind === 'pit') b.pit(side, b.v * r.range(0.22, 0.34));
  else OBSTACLES[kind](b, side);
}

/**
 * Hand-designed patterns with random parameters. `min` is the difficulty at
 * which a pattern starts to appear (its weight fades in from there). Patterns
 * only propose: TrajectoryValidator decides.
 */
const PATTERNS = {
  corridor: { min: 0, weight: d => 0.5 - 0.4 * d, build(b) { b.gap(b.beat * b.rng.range(1, 1.6)); } },

  floorWall: { min: 0, weight: d => 1.5 - d, build(b) { b.wall(1, b.rng.range(18, 44), b.wallHeight(0.25, 0.48)); } },
  ceilWall:  { min: 0, weight: d => 1.5 - d, build(b) { b.wall(-1, b.rng.range(18, 44), b.wallHeight(0.25, 0.48)); } },

  spikeField: { min: 0.02, weight: () => 1, build(b) {
    let side = b.side();
    const n = 1 + Math.round(b.d * 2 + b.rng.next());
    for (let i = 0; i < n; i++) { if (i) b.gap(b.beat); b.spikes(side, b.rng.int(3, 5 + Math.round(b.d * 5))); side = -side; }
  } },

  alternate: { min: 0.06, weight: () => 1.3, build(b) {
    let side = b.side();
    const n = b.rng.int(2, 2 + Math.round(b.d * 3));
    for (let i = 0; i < n; i++) {
      if (i) b.gap(b.beat * b.rng.range(0.95, 1.2));
      b.wall(side, b.rng.range(14, 26), b.wallHeight(0.28, 0.55));
      side = -side;
    }
  } },

  open: { min: 0.05, weight: () => 0.8, build(b) {
    b.open();
    b.gap(b.beat * 0.7);
    const side = b.side();
    b.spikes(side, b.rng.int(3, 6));
    b.gap(b.beat);
    b.wall(-side, b.rng.range(18, 34), b.wallHeight(0.3, 0.55));
  } },

  // Fatal inward steps are staggered: rise under one lane, then fall over the other.
  narrow: { min: 0.2, weight: d => 1 - 0.3 * d, build(b) {
    const first = b.side(), depth = CONFIG.STEP * b.rng.int(1, 2);
    const f0 = b.floorY, c0 = b.ceilY;
    const squeeze = side => (side > 0 ? b.setFloor(b.floorY - depth) : b.setCeil(b.ceilY + depth));
    squeeze(first); b.gap(b.beat * 1.05); squeeze(-first); b.gap(b.beat * 0.9);
    if (b.d > 0.2) { b.spikes(b.side(), b.rng.int(2, 4)); b.gap(b.beat * 0.7); }
    b.setFloor(f0); b.setCeil(c0);
  } },

  elevate: { min: 0.1, weight: () => 1, build(b) {
    const amount = CONFIG.STEP * b.rng.int(1, 2);
    const up = b.floorY === CONFIG.FLOOR_MAX ? true : b.floorY === CONFIG.FLOOR_MIN ? false : b.rng.chance(0.5);
    if (up) { b.setCeil(b.ceilY - amount); b.gap(0.2); b.setFloor(b.floorY - amount); }
    else { b.setFloor(b.floorY + amount); b.gap(0.2); b.setCeil(b.ceilY + amount); }
    b.gap(b.beat * 0.6);
  } },

  pits: { min: 0.15, weight: () => 1.1, build(b) {
    let side = b.side();
    const n = b.d < 0.25 ? 1 : b.rng.int(1, 3);
    for (let i = 0; i < n; i++) { if (i) b.gap(b.beat * 0.95); b.pit(side, b.v * b.rng.range(0.26, 0.42)); side = -side; }
  } },

  saws: { min: 0.3, weight: () => 1, build(b) {
    const n = b.rng.int(1, 1 + Math.round(b.d * 2));
    const seconds = lerp(2.6, 1.7, b.d), phase = b.rng.range(0, 6.28);
    for (let i = 0; i < n; i++) { if (i) b.gap(b.beat * 1.05); b.advance(14); b.saw(seconds, phase + i * b.rng.range(0.5, 2)); b.advance(14); }
  } },

  // Blades that patrol sideways instead of up and down.
  sweepers: { min: 0.03, weight: () => 1.3, build(b) {
    const n = b.rng.int(1, 2 + Math.round(b.d * 2));
    let side = b.side();
    for (let i = 0; i < n; i++) {
      if (i) b.gap(b.beat * b.rng.range(0.6, 0.9));
      if (b.d > 0.15 && b.rng.chance(0.25)) { b.widen(156); b.gap(b.beat * 0.4); b.sweep(0, b.rng.range(24, 48), lerp(2.2, 1.6, b.d), b.rng.range(0, 6.28)); }
      else b.sweep(side, b.rng.range(28, 60), lerp(2.2, 1.6, b.d), b.rng.range(0, 6.28));
      side = -side;
    }
  } },

  // Walls from both sides: must be crossed in mid-air through the window.
  window: { min: 0.48, weight: d => 0.5 * d + 0.2, build(b) {
    b.widen(156);
    b.gap(b.beat * 0.8);
    const open = b.rng.int(98, 108), h = Math.floor((b.H - open) / 2);
    b.wallAt(1, b.cx, 12, h); b.wallAt(-1, b.cx, 12, h); b.advance(12);
  } },

  /* ---- terrain in the middle of the corridor ---- */

  // One platform, with one of the two lanes beside it made hostile.
  island: { min: 0, weight: d => 2 - d, build(b) {
    b.widen(141); b.gap(b.beat * 0.5);
    const w = b.v * b.rng.range(0.7, 1.3), p = b.beam(b.cx, b.beamY(14), w, 14), side = b.side(), x = b.cx;
    b.advance(w * b.rng.range(0.3, 0.5));
    if (b.rng.chance(0.75)) b.spikes(side, b.rng.int(2, 4));
    if (b.d > 0.1 && b.rng.chance(0.5)) b.spikesOn(p, side, 0.55, 0.95);
    b.cx = Math.max(b.cx, Math.round(x + w));
    b.gap(b.beat * 0.4);
  } },

  // The walkways give out: ride the middle across.
  causeway: { min: 0.08, weight: () => 1.3, build(b) {
    b.widen(141); b.gap(b.beat * 0.4);
    const lead = b.v * b.beat * 0.9, hole = b.v * b.rng.range(0.45, 0.8), side = b.side(), both = b.d > 0.12 && b.rng.chance(0.5);
    const p = b.beam(b.cx, b.beamY(14), lead + hole + b.v * 0.3, 14), x = b.cx;
    b.advance(lead);
    if (both) { b.closeCeil(); b.uHole = true; b.closeFloor(); b.fHole = true; b.advance(hole); b.closeCeil(); b.uHole = false; b.closeFloor(); b.fHole = false; }
    else b.pit(side, hole);
    b.cx = p.x + p.w;
    b.gap(b.beat * 0.5);
  } },

  // Platforms at wandering heights over patches of spikes.
  steps: { min: 0.02, weight: () => 1.4, build(b) {
    b.widen(156); b.gap(b.beat * 0.4);
    const n = b.rng.int(2, 3 + Math.round(b.d * 2));
    let y = b.beamY(14);
    for (let i = 0; i < n; i++) {
      const w = b.v * b.rng.range(0.35, 0.7);
      b.plank(b.cx, y, w);
      if (b.rng.chance(0.4 + b.d * 0.45)) {
        const side = b.side();
        b.spikesAt(side, Math.round(b.cx + w * 0.4), side > 0 ? b.floorY : b.ceilY, b.rng.int(2, 4));
      }
      b.advance(w); b.gap(b.rng.range(0.16, 0.34));
      y = clamp(y + b.rng.pick([-1, 1]) * b.rng.int(16, 40), b.ceilY + CONFIG.LANE, b.floorY - CONFIG.LANE - 14);
    }
  } },

  // A long divider: two narrow corridors with trouble of their own.
  fork: { min: 0.3, weight: () => 1.2, build(b) {
    b.widen(186); b.gap(b.beat * 0.5);
    const n = 2 + Math.round(b.d * 2), step = b.v * b.beat * 1.15, h = 16;
    const y = Math.round(b.mid - h / 2 + b.rng.range(-6, 6)), p = b.beam(b.cx, y, step * (n + 0.6), h);
    for (const lane of [1, -1]) {           // 1: below the divider, -1: above it
      let outer = b.rng.chance(0.5);
      for (let i = 0; i < n; i++) {
        const x = p.x + step * (i + 0.7 + b.rng.range(-0.1, 0.1)), count = b.rng.int(2, 3);
        if (outer) b.spikesAt(lane, Math.round(x), lane > 0 ? b.floorY : b.ceilY, count);
        else b.spikesAt(-lane, Math.round(x), lane > 0 ? p.y + p.h : p.y, count, p);
        outer = b.rng.chance(0.8) ? !outer : outer;
      }
    }
    b.cx = p.x + p.w;
    b.gap(b.beat * 0.4);
  } },

  // No floor, no ceiling: only platforms. Each one is far enough above or below the last
  // that whoever rides on top and whoever hangs underneath both have somewhere to go.
  skyway: { min: 0.2, weight: d => 1.3 + 0.5 * d, build(b) {
    b.widen(171); b.gap(b.beat * 0.3);
    const r = b.rng, n = r.int(3, b.d > 0.55 ? 5 : 4), h = 14;
    const lead = b.v * 0.68, start = b.cx + lead;
    const step = r.int(24, 34), direction = b.side();
    let moving = false, middle;
    for (let i = 0; i < n; i++) {
      const rest = i === Math.floor(n / 2);
      const w = (i ? 0 : lead) + b.v * (rest ? 1.05 : r.range(0.6, 0.76));
      const y = b.mid - h / 2 + direction * (i % 2 ? step / 2 : -step / 2);
      // A solid midpoint and no spikes on the bridge. Never chain two movers.
      const p = !i || rest || moving ? b.beam(b.cx, y, w, h) : b.plank(b.cx, y, w);
      if (rest) middle = p;
      moving = !!p.kind;
      b.advance(w);
      if (i < n - 1) b.gap(r.range(0.17, 0.23));
    }
    // Restore both walkways around the landing so a missed transfer can be recovered.
    b.hollow(start, middle.x - b.v * 0.2, true, true);
    b.hollow(middle.x + middle.w + b.v * 0.2, b.cx - b.v * 0.38, true, true);
    b.gap(b.beat * 0.5);
  } },

  // Platforms on the move. Later on there is nothing but them.
  lifts: { min: 0.03, weight: () => 2.4, build(b) {
    b.widen(156); b.gap(b.beat * 0.4);
    const r = b.rng, n = r.int(2, 3 + Math.round(b.d * 2)), lead = b.v * b.beat * 0.8, start = b.cx + lead;
    for (let i = 0; i < n; i++) {
      const w = (i ? 0 : lead) + b.v * r.range(0.5, 0.85);
      b.lift(b.cx, b.beamY(14), w, r.int(14, 24 + Math.round(b.d * 14)));
      b.advance(w); b.gap(r.range(0.08, 0.24));
    }
    if (b.d > 0.1 && r.chance(0.4 + b.d * 0.5)) {
      const side = b.side(), both = b.d > 0.3 && r.chance(0.5);
      b.hollow(start, b.cx - b.v * 0.35, both || side > 0, both || side < 0);
    }
    b.gap(b.beat * 0.4);
  } },

  // Cracked stone over a drop: step on, and be gone before it is.
  crumbling: { min: 0.08, weight: () => 2.4, build(b) {
    b.widen(156); b.gap(b.beat * 0.4);
    const r = b.rng, n = r.int(2, 3 + Math.round(b.d * 2)), start = b.cx + b.v * 0.3, hold = lerp(0.5, 0.36, b.d);
    let y = b.beamY(14);
    for (let i = 0; i < n; i++) {
      const w = b.v * (hold + r.range(0.05, 0.2));
      b.crumble(b.cx, y, w); b.advance(w); b.gap(r.range(0.04, 0.16));
      y = clamp(y + r.pick([-1, 1]) * r.int(16, 44), b.ceilY + CONFIG.LANE, b.floorY - CONFIG.LANE - 14);
    }
    const side = b.side(), both = b.d > 0.3 && r.chance(0.4);
    b.hollow(start, b.cx - b.v * 0.2, both || side > 0, both || side < 0);
    b.gap(b.beat * 0.5);
  } },

  // Pads that throw you over trouble, or up onto a ledge.
  springs: { min: 0.01, weight: () => 2.2, build(b) {
    b.widen(156); b.gap(b.beat * 0.4);
    const r = b.rng, n = 1 + Math.round(b.d * 1.6 + r.next() * 0.8);
    let side = b.side();
    for (let i = 0; i < n; i++) {
      if (i) b.gap(b.beat * r.range(0.5, 0.8));
      const x = b.cx;
      b.spring(side);
      if (r.chance(0.5)) {                  // onto a ledge
        const w = b.v * r.range(0.5, 0.8), y = side > 0 ? b.floorY - CONFIG.LANE - 14 : b.ceilY + CONFIG.LANE;
        b.cx = Math.round(x + b.v * 0.27);
        b.beam(b.cx, y, w, 14);
        if (b.d > 0.08 && r.chance(0.6)) b.spikesAt(side, Math.round(b.cx + w * 0.35), side > 0 ? b.floorY : b.ceilY, r.int(2, 4));
        b.advance(w);
      } else {                              // over something
        b.gap(0.05);
        const room = b.v * 0.34 - 36, kind = r.pick(['spikes', 'wall', 'pit']);
        if (kind === 'spikes') b.spikes(side, Math.floor(room / CONFIG.SPIKE_W));
        else if (kind === 'wall') b.wall(side, Math.min(room, r.range(14, 26)), r.int(20, 32));
        else b.pit(side, room);
        b.gap(0.25);
      }
      side = b.turn(side, 0.7);
    }
  } },

  // Chunks of masonry hanging at any height, most of them with one way past spiked shut.
  blocks: { min: 0.35, weight: () => 1.2, build(b) {
    b.widen(171);
    const n = b.rng.int(2, 3 + Math.round(b.d * 2));
    let side = b.side();
    for (let i = 0; i < n; i++) {
      b.gap(b.beat * b.rng.range(0.6, 0.85));
      const h = b.rng.int(28, 60), w = b.rng.int(28, 52);
      b.beam(b.cx, b.beamY(h), w, h);
      if (b.rng.chance(0.75)) {
        const count = b.rng.int(2, 3);
        b.spikesAt(side, Math.round(b.cx + (w - count * CONFIG.SPIKE_W) / 2), side > 0 ? b.floorY : b.ceilY, count);
        side = b.turn(side, 0.85);
      }
      b.advance(w);
    }
    b.gap(b.beat * 0.3);
  } },

  // Free-form: beams and blocks laid at random, with trouble on any face.
  ruins: { min: 0.42, weight: d => 1 + d, build(b) {
    b.widen(156); b.gap(b.beat * 0.4);
    const r = b.rng, n = r.int(3, 4 + Math.round(b.d * 3));
    for (let i = 0; i < n; i++) {
      const thick = r.chance(0.3), h = thick ? r.int(26, 50) : r.int(12, 18), w = thick ? r.int(28, 60) : b.v * r.range(0.3, 0.9);
      const p = b.beam(b.cx, b.beamY(h), w, h);
      if (!thick && r.chance(0.45)) { if (r.chance(0.6)) b.spikesOn(p, b.side(), 0.45, 1); else if (w > 90 && b.guardOn && b.seen?.gargoyle && livesIn('gargoyle', b.room)) b.guardOn(p, b.side(), 0.7); }
      if (r.chance(0.55)) { const side = b.side(); b.spikesAt(side, Math.round(p.x + w * r.range(0.1, 0.6)), side > 0 ? b.floorY : b.ceilY, r.int(2, 4)); }
      b.advance(w); b.gap(b.beat * r.range(0.25, 0.6));
    }
  } },

  // Each room also has a gentle version of its signature obstacle for the opening.
  terraces: { room: 0, min: 0, weight: () => 3.2, build(b) {
    b.open();
    const side = b.side();
    for (let i = 1; i <= 2; i++) {
      b.gap(b.beat * 0.95);
      if (side > 0) b.setFloor(b.floorY - CONFIG.STEP);
      else b.setCeil(b.ceilY + CONFIG.STEP);
      if (i === 1) { b.beam(b.cx, b.mid - 7, b.v * 0.56, 14); b.gap(0.6); }
    }
    if (b.d > 0.24) { b.gap(b.beat); b.spikes(-side, 3); }
  } },
  mill: { room: 1, min: 0, weight: () => 1.5, build(b) {
    b.widen(141);
    const side = b.side(), w = b.v * b.rng.range(0.65, 0.9);
    b.lift(b.cx, b.mid - 7, w, 18);
    b.advance(w); b.gap(0.26);
    b.wall(side, 26, b.H * 0.32);
    if (b.d > 0.25) { b.gap(b.beat); b.sweep(-side, 24, 1.6, 0); }
  } },
  eclipse: { room: 2, min: 0, weight: () => 1.7, build(b) {
    b.open();
    const side = b.side();
    for (const lane of [side, -side]) {
      const w = b.v * b.rng.range(0.4, 0.65);
      b.beam(b.cx, b.mid - 7 + lane * 30, w, 14);
      b.advance(w); b.gap(b.beat * 0.6);
      if (b.d > 0.18 || lane === side) b.wall(lane, 16, b.H * 0.34);
      b.gap(b.beat * 0.6);
    }
  } },
  trellis: { room: 3, min: 0, weight: () => 1.7, build(b) {
    b.widen(156);
    const side = b.side();
    for (let i = 0; i < 2; i++) {
      b.spring(side); b.gap(0.08); b.spikes(side, 2 + Math.round(b.d * 2));
      b.gap(0.58);
    }
    if (b.d > 0.2) {
      // The stem grows once, then stays at full height. Both faces remain usable.
      const y = b.mid + 15;
      b.mover('bloom', b.cx, y, b.v * 0.65, 14, { amp: 44, root: b.floorY });
      b.perch(b.cx + b.v * 0.45, y - 62);
      b.gap(0.3); b.spikes(-side, 3); b.gap(0.35);
    }
  } },
  viaduct: { room: 4, min: 0, weight: () => 1.65, build(b) {
    b.widen(156);
    const side = b.side(), start = b.cx, w = b.v * b.rng.range(0.8, 1.1);
    b.beam(start, b.mid - 7, w, 14); b.advance(w);
    if (b.d > 0.14) {
      b.gap(0.12); b.crumble(b.cx, b.mid - 7 - side * 16, b.v * 0.58); b.gap(0.58);
    }
    b.hollow(start + b.v * 0.35, b.cx - b.v * 0.16, side > 0, side < 0);
    b.gap(0.35);
  } },
  treasury: { room: 5, min: 0, weight: () => 1.5, build(b) {
    b.widen(171);
    const side = b.side(), p = b.beam(b.cx, b.mid - 8, b.v * 1.15, 16);
    b.gap(0.35);
    b.sweep(side, 18, 1.8, b.rng.range(0, 6.28));
    if (b.d > 0.16) b.spikesOn(p, side, 0.68, 0.95);
    b.cx = p.x + p.w;
    b.gap(0.35);
  } },

  gauntlet: { min: 0.5, weight: d => 1.6 * d, build(b) {
    let side = b.side();
    const n = b.rng.int(3, 3 + Math.round(b.d * 2));
    for (let i = 0; i < n; i++) {
      if (i) b.gap(b.beat * b.rng.range(0.85, 1.05));
      placeObstacle(b, side, ['wall', 'spikes', 'pit', ...Object.keys(OBSTACLES).filter(name => b.seen?.[name] && livesIn(name, b.room))]);
      side = b.turn(side, 0.85);
    }
  } },
};
// A pair shares one lead-in and one validation pass. Keep the opposite lane clear at a flytrap.
const PAIRS = {
  relay: { foes: ['pogo', 'puffcap'], min: 0.23, build(b) {
    PATTERNS.pogos.build(b, true);
    b.gap(0.3); b.puffcap(b.side()); b.gap(0.45);
  } },
  chase: { foes: ['hound', 'snapshell'], min: 0.55, build(b) {
    b.open();
    const side = b.side(), from = b.cx + 20, skid = b.v * b.beat * 1.9;
    b.gap(1.15); b.hound(side, skid, from);
    b.advance(skid + 24); b.gap(b.beat + 0.27); b.shell(-side, false);
  } },
  vigil: { foes: ['watcher', 'wraith'], min: 0.28, build(b) {
    b.open(); b.gap(b.beat); b.enemy('watcher', 0);
    b.gap(b.beat * 1.35);
    const period = b.v * 2.5;
    // Sometimes drift across the favoured walkway just as the runner arrives.
    const phase = b.rng.chance(0.65) ? b.side() * Math.PI / 2 - 2 * Math.PI * b.cx / period : b.rng.range(0, 6.28);
    b.enemy('wraith', 0, { axis: 'y', amp: b.H / 2 - 18, period, phase });
    b.advance(18);
  } },
  nursery: { foes: ['flytrap', 'puffcap'], min: 0.24, weight: () => 1.2, build(b) {
    const side = b.side();
    b.open(); b.gap(0.3); b.puffcap(side);
    b.gap(b.beat * 1.3 + 0.16); b.flytrap(-side, b.rng.chance(0.5));
    b.gap(0.26); b.spring(side); b.gap(0.45);
  } },
  seedVolley: { foes: ['spike', 'flytrap'], min: 0.32, build(b) {
    b.open();
    const side = b.side(), start = b.cx;
    b.gap(b.beat + 0.45);
    b.spike(side, [Math.round(b.v * 0.44)], start);
    b.gap(b.beat * 1.35 + 0.22); b.flytrap(-side, false); b.gap(0.3);
  } },
  sentries: { foes: ['stoneface', 'gargoyle'], min: 0.26, build(b) {
    b.open();
    const side = b.side(), p = b.beam(b.cx, b.mid - 7, b.v * 1.15, 14);
    b.guardOn(p, side, 0.68);
    b.perch(p.x + p.w * 0.68, side > 0 ? p.y + 32 : p.y - 18);
    b.advance(p.w); b.gap(b.beat); b.slam(-side, b.v * 0.32);
  } },
  decoy: { foes: ['mimic', 'powder-imp'], min: 0.28, build(b) {
    b.open();
    const side = b.side();
    b.mimic(b.cx, b.mid - 7, b.v * 0.68);
    b.gap(0.85); b.bomb(side);
  } },
};
for (const [name, pair] of Object.entries(PAIRS)) PATTERNS[name] = { weight: () => 2.6, ...pair };
const PATTERN_NAMES = Object.keys(PATTERNS);
/** What a pattern feels like to play. Neighbours should not feel the same. */
const FEEL = {};
for (const [feel, names] of Object.entries({
  timing: 'floorWall ceilWall spikeField alternate pits gauntlet open', reading: 'saws sweepers',
  riding: 'island causeway steps skyway blocks ruins fork terraces viaduct', doing: 'lifts crumbling springs trellis mill', squeeze: 'narrow elevate window eclipse treasury',
  paired: Object.keys(PAIRS).join(' '),
})) for (const n of names.split(' ')) FEEL[n] = feel;

/**
 * The rooms of the castle, in a new order each run. Each has a look of its own (see ROOM_LOOKS), leans on some patterns,
 * and is home to its own enemies: those that name it in `rooms`. An enemy that names none turns up everywhere.
 * `shapes` are the [floor, ceiling] heights its corridor keeps coming back to, taking turns: see SectionBuilder.widen.
 */
const ROOMS = [
  { name: 'SUNSET GALLERY', shapes: [[224, 38], [224, 53]], favours: ['floorWall', 'ceilWall', 'island', 'steps', 'springs'] },
  { name: 'TIMBER PASSAGE', shapes: [[209, 53], [224, 68]], favours: ['narrow', 'elevate', 'saws', 'sweepers', 'fork', 'lifts'] },
  { name: 'MOONLIT CHAMBER', shapes: [[224, 68], [224, 53]], favours: ['open', 'window', 'blocks', 'skyway'] },
  { name: 'GLASSHOUSE', shapes: [[209, 53], [224, 53]], favours: ['alternate', 'steps', 'springs', 'spikeField'] },
  { name: 'OPEN COLONNADE', shapes: [[194, 38], [209, 38]], favours: ['pits', 'causeway', 'skyway', 'crumbling'] },
  { name: 'GOLDEN COURT', shapes: [[224, 38], [209, 53]], favours: ['sweepers', 'gauntlet', 'ruins', 'fork', 'crumbling', 'lifts'] },
];
for (const [name, p] of Object.entries(PATTERNS)) if (p.room != null) ROOMS[p.room].favours.push(name);
/** Patterns that can often be sat out, on one side at least. See LevelGenerator.sting. */
const CALM = new Set(['corridor', 'springs', 'lifts', 'island', 'sweepers', 'saws', 'crumbling', 'trellis', 'viaduct', 'treasury', 'causeway', 'watcher', 'mimics', 'wraith']);
const DOOR_OFFSET = 24;
const ROOM_LENGTH = 6600;                       // px of running. Fights don't count
const SHAPE_LENGTH = 2200;                      // px before a room goes on to its next shape
const shapeAt = (room, x) => { const S = ROOMS[room].shapes, [floor, ceil] = S[Math.floor(Math.max(0, x) / SHAPE_LENGTH) % S.length]; return { floor, ceil }; };
/** Which rooms each enemy pattern, obstacle and haunt belongs to, by name. null is everywhere. Filled in by ENEMIES. */
const HOMES = {};
const livesIn = (name, room) => !HOMES[name] || HOMES[name].includes(room);

/** Running distance (px) that fills the boss meter on its own: longer for later bosses, and the faster you go. */
const bossMeter = (i, speed) => speed * Math.min(CONFIG.BOSS_MOST, CONFIG.BOSS_FIRST + CONFIG.BOSS_STEP * i);
/** Settled on either surface of the boss corridor. */
const settledPlans = () => [Plan.at(CONFIG.ARENA_FLOOR - HH, 1, 1), Plan.at(CONFIG.ARENA_CEIL + HH, -1, -1)];

/** Enemies that keep pace with the runner. Filled in by ENEMIES. */
const HAUNTS = [];
/** The one enemy being tried out, if the page was opened with ?try= and its name. */
let trying = null;
/** Kinds of enemy that count as something of their own when sections are compared: { kind, weight, mover }. Filled in by ENEMIES. */
const DISTINCT = [];

class LevelGenerator {
  constructor(world, seed) {
    this.world = world;
    this.rng = new RNG(seed);
    this.validator = new TrajectoryValidator();
    this.env = new TravelEnv();
    this.stats = { sections: 0, attempts: 0, rejected: 0, fallbacks: 0, rushed: 0, worstMs: 0, byPattern: {} };
    this.speedAt = x => world.speedAt(x);
    this.hurry = false;
    this.haunted = false;                      // something is making switches harder: go easy
    this.habit = 0;                            // 1: the player has kept to the floor lately, -1: to the ceiling
    this.opening = 260;                        // nothing but plain corridor before this
  }

  begin(x) {
    this.x = x; this.floorY = CONFIG.FLOOR_START; this.ceilY = CONFIG.CEIL_START;
    this.fresh();
    this.prev = null; this.last = ''; this.streak = 0; this.arena = false;
    this.recent = [];                          // the last few sections, newest first: { name, mix }
    this.seen = {};                           // last section number for each species, restored on rewind
    this.unguided = 0;                         // sections since the last lantern moth
    this.toyAt = x;                            // where the last thing to jump to ended
    this.owed = 0;                             // switches the terrain is behind (or ahead of) Difficulty.demand
    this.entries = [Plan.at(this.floorY - HH, 1, 1)];
    this.idlers = [];                          // see wait()
  }

  builder() {
    const d = this.depth(this.x);
    return new SectionBuilder(this.x, this.floorY, this.ceilY, Difficulty.speed(this.x), d, this.rng, this.lean(d), this.world.roomAt(this.x));
  }
  /** Which side trouble should prefer: the one that has been safe for too long, or else the one the player keeps to. */
  lean(d) {
    const usual = this.habit * CONFIG.LEAN;
    if (this.haunted) return usual;
    const [floor, ceil] = [1, -1].map(g => Math.max(0, ...this.idlers.filter(o => o.b.g === g).map(o => o.t)));
    // A section takes a second or two to bite, so start early.
    return Math.max(floor, ceil) < Difficulty.wait(d) * 0.4 || Math.abs(floor - ceil) < 0.3 ? usual : floor > ceil ? 0.45 : -0.45;
  }

  /** Finish a calm section with one plain obstacle on the side that has been safe for too long. */
  sting(b, d, more = 0) {
    const lean = this.lean(d);
    if (this.haunted || Math.abs(lean) < 0.45) return;
    const side = Math.sign(lean);
    b.gap(b.beat * 0.8 + more);
    if (this.rng.chance(0.5)) b.spikes(side, this.rng.int(2, 4)); else b.wall(side, 16, b.H * 0.3);
    b.gap(0.2);
  }

  /**
   * Send runners who never switch through `seg`: those still going from the sections before it, and
   * some who have only just arrived. Returns the ones who come out, and `over`: how many seconds past
   * Difficulty.wait each side stayed safe, added up.
   */
  wait(seg) {
    const all = this.idlers.map(o => ({ b: bodyLike(o.b), t: o.t }));
    const known = new Set(all.map(o => o.b.g + ':' + Math.round(o.b.y / 4)));
    for (const p of this.entries) {
      const b = p.b[1], key = b.g + ':' + Math.round(b.y / 4);
      if (!b.surface || known.has(key) || all.length >= 10) continue;
      known.add(key); all.push({ b: bodyLike(b), t: 0 });
    }
    const env = this.env.begin(this.prev, seg, seg.x, seg.x + seg.w, this.speedAt), longest = [0, 0];
    const most = Difficulty.wait(this.depth(seg.x));
    let live = all;
    while (live.length && env.advance()) {
      live = live.filter(o => {
        const side = o.b.g > 0 ? 0 : 1;
        o.t += DT;
        longest[side] = Math.max(longest[side], o.t);
        if (CollisionSystem.step(o.b, env, 0)) return false;
        if (o.b.sprung) { o.t = Math.min(o.t, most * 0.4); o.b.sprung = false; }     // being thrown about is not waiting
        return true;
      });
    }
    // Of those who end up in the same place, only the one who has waited longest matters.
    const out = new Map();
    for (const o of live) { const key = o.b.g + ':' + Math.round(o.b.y / 4), p = out.get(key); if (!p || p.t < o.t) out.set(key, o); }
    return { idlers: [...out.values()], over: Math.max(0, longest[0] - most) + Math.max(0, longest[1] - most) };
  }

  /** How difficult to make the terrain at `x`. */
  depth(x) { return this.haunted ? Math.min(CONFIG.DEPTH_HAUNTED, Difficulty.at(x)) : Difficulty.at(x); }

  /** Forget any sections being weighed up. */
  fresh() { this.tried = []; this.guide = false; this.job = this.best = null; this.fair = this.tries = 0; }

  push(seg) {
    this.fresh();
    // Only committed sections count. Share snapshots until the next encounter.
    if (seg.foes?.length) {
      this.seen = { ...this.seen };
      for (const foe of seg.foes) this.seen[foe] = this.stats.sections + 1;
    }
    seg.seen = this.seen;
    seg.theme = this.world.roomAt(seg.x);
    seg.entry = !!this.prev && this.prev.theme !== seg.theme;
    this.toyAt = Math.max(this.toyAt, ...this.toys(seg).map(t => t[1]));
    this.world.segments.push(seg);
    this.prev = seg;
    this.x = seg.x + seg.w;
    this.floorY = seg.floorY; this.ceilY = seg.ceilY;
    this.stats.sections++;
  }

  /** Start checking a section. generateNext() sees it through, then calls `done` with the result. */
  validate(seg, done) {
    const d = this.depth(seg.x);
    this.env.begin(this.prev, seg, seg.x, seg.x + seg.w, this.speedAt);
    this.job = done;
    this.validator.start(this.entries, this.env,
      { gap: this.haunted ? CONFIG.GAP_HAUNTED : Difficulty.switchGap(d), jitter: Difficulty.jitterTicks(d), pad: CONFIG.HAZARD_PAD, trace: this.guide });
  }

  /** A lantern moth to lead the way: routes through `seg` that have just been proven, one for each side to start from. */
  lantern(seg) {
    if (seg.w < this.speedAt(seg.x) * 1.5) return null;
    // Recheck the guide from the central entry, including independently jittered presses.
    const J = this.validator.opts.jitter, r = this.rng;
    const slips = [k => k % 2 * 2 * J, k => (k + 1) % 2 * 2 * J, ...Array.from({ length: 6 }, () => () => r.int(0, 2 * J))];
    const ways = [1, -1].map(g => {
      const plan = this.validator.route(this.entries, g), ys = this.retrace(seg, plan, () => J);
      return ys && slips.every(slip => this.retrace(seg, plan, slip)) ? ys : null;
    });
    return ways[0] || ways[1] ? { x: seg.x, ways, ys: null, near: 0, seen: 0, done: false } : null;
  }
  /** The heights along one route, every 4 px, and where on it to switch. */
  retrace(seg, plan, slip) {
    if (!plan) return null;
    const env = this.env.begin(this.prev, seg, seg.x, seg.x + seg.w, this.speedAt), b = makeBody(), ys = [];
    ys.turns = [];
    copyBody(b, this.entries[plan.from].b[1]);
    b.refl = 0;
    for (let tick = 0, k = 0, wait = -1; env.advance(); tick++) {
      if (tick === plan.ticks[k]) wait = slip(k++);
      if (wait === 0) { CollisionSystem.switchGravity(b); ys.turns.push({ x: env.px, y: b.y, g: b.g }); }
      if (wait >= 0) wait--;
      if (CollisionSystem.step(b, env, 0)) return null;
      const at = Math.floor((env.px - seg.x) / 4);
      while (ys.length <= at) ys.push(b.y);
    }
    return ys;
  }

  reachable(seg) { return this.validator.exportStates(Difficulty.settle(this.depth(seg.x))); }
  /** What would be owed after this section. */
  owedAfter(seg, turns) {
    return clamp(this.owed + Difficulty.demand(this.depth(seg.x)) * seg.w / this.speedAt(seg.x) - turns, -2, 2);
  }
  accept(seg, turns, out = this.reachable(seg)) {
    this.owed = this.owedAfter(seg, turns);
    const least = out.reduce((m, p) => Math.min(m, p.turns), Infinity);
    for (const p of out) p.turns -= least;      // the next section counts from here
    seg.idlers = this.idlers = seg.pattern === 'approach' ? [] : this.wait(seg).idlers;
    this.entries = seg.out = out;
    this.push(seg);
  }

  /** Everything in a section worth jumping to, as [from, to]. */
  toys(seg) {
    return seg.beams.concat(seg.movers).map(b => [b.x, b.x + b.w]).concat(seg.hazards.filter(h => h.pickup || h.bounce).map(h => [h.x0, h.x0]));
  }
  /** What a section is made of, per screen of it, so that two can be compared. */
  mix(seg) {
    const per = 300 / seg.w, H = seg.hazards, M = seg.movers, some = (list, f) => list.filter(f).length;
    return [seg.walls.length, seg.spikes.length, some(seg.floorPieces, p => p.hole) + some(seg.ceilPieces, p => p.hole), seg.beams.length,
      1.5 * some(H, h => h.kind === 'saw'), 1.5 * some(H, h => Enemy.TYPES[h.kind]),
      1.5 * some(M, m => m.kind === 'lift' || m.kind === 'bloom'), 1.5 * some(M, m => m.kind === 'crumble'), 2 * some(M, m => m.kind === 'spring'),
      ...DISTINCT.map(k => k.weight * some(k.mover ? M : H, o => o.kind === k.kind))].map(n => Math.min(2, n * per));
  }
  /** 0 for something quite new, 1 for more of what has just been. */
  sameness(seg) {
    const a = this.mix(seg);
    let sum = 0;
    this.recent.forEach((o, i) => {
      let dot = 0, p = 0, q = 0;
      for (let k = 0; k < a.length; k++) { dot += a[k] * o.mix[k]; p += a[k] * a[k]; q += o.mix[k] * o.mix[k]; }
      if (p && q) sum = Math.max(sum, dot / Math.sqrt(p * q) * [1, 0.6, 0.35][i]);
    });
    return sum;
  }
  /** How long the player would wait for something to jump to: 0 is a screen or less. */
  dullness(seg) {
    const from = Math.min(seg.x + seg.w, ...this.toys(seg).map(t => t[0]));
    return clamp((from - this.toyAt - CONFIG.SCREEN * 0.8) / 200, 0, 2);
  }

  choosePattern(d) {
    if (trying && trying.patterns) return this.rng.pick(Object.keys(trying.patterns));
    const room = this.world.roomAt(this.x), fav = ROOMS[room].favours;
    let land = 0, foes = 0, awake = 0;
    const w = this.w || (this.w = new Array(PATTERN_NAMES.length)), lean = this.lean(d);
    for (let i = 0; i < PATTERN_NAMES.length; i++) {
      const name = PATTERN_NAMES[i], p = PATTERNS[name];
      if ((p.room != null && p.room !== room) || p.foes?.some(f => !livesIn(f, room) || (!this.seen[f] && (this.haunted || p.foes.length > 1)))) {
        w[i] = 0; continue;
      }
      const fade = p.min === 0 ? 1 : clamp((d - p.min) / 0.08, 0, 1);
      // Rooms with more favoured patterns need less weight per pattern.
      const bias = fav.includes(name) ? (fav.length >= 7 ? 4 : 6) : 1;
      w[i] = name === this.last || !livesIn(name, room) ? 0 : Math.max(0, p.weight(d)) * fade * bias;
      if (p.foes) {
        // Give new and long-absent enemies priority. Leave space after a pair.
        const age = Math.min(...p.foes.map(f => this.stats.sections - (this.seen[f] ?? -8)));
        w[i] *= age === 0 ? 0.18 : 1 + Math.min(8, age) * 0.36;
        if (p.foes.length > 1 && (this.haunted || this.prev?.foes?.length)) w[i] = 0;
      }
      if (name === 'floorWall' || name === 'ceilWall') w[i] *= 1 + (name === 'floorWall' ? 2 : -2) * lean;
      if (this.tried.includes(name)) w[i] *= 0.3;            // compare different things
      this.recent.forEach((o, k) => { if (o.name === name) w[i] *= [0, 0.25, 0.5][k]; else if (!k && FEEL[o.name] === FEEL[name]) w[i] *= 0.4; });
      if (p.foes) { foes += w[i]; if (w[i]) awake = Math.max(awake, fade); } else land += w[i];
    }
    // Encourage a follow-up, then a traversal break. Raise the odds after a dry stretch.
    const recent = this.recent.map(o => PATTERNS[o.name].foes?.length || 0);
    const pace = recent[0] > 1 || (recent[0] && recent[1]) ? 0.22 :
      recent[0] ? 1.1 : recent.length >= 2 && !recent[1] ? 1.58 : 0.95;
    const share = CONFIG.ENEMY_SHARE * awake * pace, k = foes ? share / (1 - share) * land / foes : 0;
    for (let i = 0; i < w.length; i++) if (PATTERNS[PATTERN_NAMES[i]].foes) w[i] *= k;
    let r = this.rng.next() * (land + foes * k);
    for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return PATTERN_NAMES[i];
    return 'corridor';
  }

  /** One step of work: lays a piece of terrain, or weighs up one candidate for it. Bounded by MAX_ATTEMPTS. */
  generateNext(work = Infinity) {
    const now = typeof performance !== 'undefined' ? () => performance.now() : () => 0, t0 = now();
    if (this.job) {
      const result = this.validator.run(work), done = this.job;
      if (result) { this.job = null; done(result); }
    } else if (this.arena) this.emitArena();
    else this.emitSection();
    this.stats.worstMs = Math.max(this.stats.worstMs, now() - t0);
  }

  emitSection() {
    const d = this.depth(this.x);
    if (this.prev?.restAfter) {
      this.emitCorridor(0.92);
      return;
    }
    if (this.x < this.opening || this.streak >= Difficulty.hardStreak(d)) {
      this.emitCorridor(this.x < this.opening ? 1 : lerp(0.7, 0.35, d), this.x >= this.opening);
      return;
    }
    // Of a few fair sections, lay the one that best keeps to the difficulty of this distance,
    // is least like the ones before it, and leaves no screen without something to jump to.
    // One is tried per call, so that no single frame does all the work.
    if (!this.tries) this.tried = [];
    if (!this.tries) this.guide = !this.haunted && d > 0.015 && this.unguided >= 4 && this.rng.chance(0.4);
    const name = this.choosePattern(d), b = this.builder();
    this.tried.push(name);
    b.seen = this.seen;
    b.intro = !trying && !!PATTERNS[name].foes?.some(f => !this.seen[f]);
    b.gap(b.intro ? 0.9 : Difficulty.lead(d));
    const from = b.cx;
    PATTERNS[name].build(b);
    if (!b.intro && CALM.has(name)) this.sting(b, d);
    b.gap(b.intro ? 0.48 : 0.18);
    const bare = !b.seg.beams.length && !b.seg.movers.length, due = bare && b.cx - this.toyAt > CONFIG.SCREEN * 0.6;
    if (!b.intro && bare && name !== 'window') for (let i = due ? 5 : this.rng.chance(lerp(0.2, 0.7, d)) ? 1 : 0; i > 0 && !b.seg.loose; i--) b.addLoose(from);
    if (!b.intro && !b.seg.prize) b.hangBlossoms(due || !!PAIRS[name]);
    const seg = b.finish();
    if (!this.stats.byPattern[name]) this.stats.byPattern[name] = [0, 0];
    seg.pattern = name;
    seg.intro = b.intro;
    seg.foes = PATTERNS[name].foes || (seg.hazards.some(h => h.kind === 'gargoyle') ? ['gargoyle'] : []);
    this.stats.attempts++;
    this.validate(seg, result => {
      if (result.ok || !seg.loose) return this.weigh(seg, result);
      seg.solids = seg.solids.filter(o => o !== seg.loose);     // the extra beam spoiled it: try the plain pattern
      seg.beams.length = 0; seg.loose = null;
      seg.hazards = seg.hazards.filter(h => !h.pickup);
      this.validate(seg, again => this.weigh(seg, again));
    });
  }
  weigh(seg, result) {
    const tally = this.stats.byPattern[seg.pattern];
    if (result.ok && (!seg.prize || (result.refl & seg.prize.reflBit))) {
      // A blossom stays only if some comfortable route collects it and lives.
      seg.hazards = seg.hazards.filter(h => !h.pickup || (result.refl & h.reflBit));
      tally[0]++; this.fair++;
      const off = Math.abs(this.owedAfter(seg, result.turns)) + this.sameness(seg) * CONFIG.NOVELTY + (seg.intro ? -0.65 : this.dullness(seg))
        + (this.haunted ? 0 : Math.min(4, this.wait(seg).over) * CONFIG.WAIT_COST);
      if (this.best && off < this.best.off) { this.validator.recycle(this.best.out); this.best = null; }
      if (!this.best) {
        this.best = { off, seg, turns: result.turns, out: this.reachable(seg) };
        if (this.guide) seg.moth = this.lantern(seg);
      }
      if (off < 0.6 || this.hurry) this.fair = CONFIG.CHOICES;
    } else {
      tally[1]++;
      this.stats.rejected++;
    }
    if (++this.tries < CONFIG.MAX_ATTEMPTS && this.fair < CONFIG.CHOICES) return;
    const best = this.best;
    if (best) {
      this.last = best.seg.pattern;
      this.recent.unshift({ name: this.last, mix: this.mix(best.seg) }); this.recent.length = Math.min(3, this.recent.length);
      best.seg.restAfter = best.turns >= 3 || ['skyway', 'chase', 'relay'].includes(this.last);
      this.streak++;
      this.unguided = best.seg.moth ? 0 : this.unguided + 1;
      this.accept(best.seg, best.turns, best.out);
      return;
    }
    this.stats.fallbacks++;
    this.emitCorridor(0.9);
  }

  /** A breather, with something harmless to play with. Plain corridor is the fallback when all else fails. */
  emitCorridor(seconds, toy = false) {
    const b = this.builder();
    if (toy) {
      b.gap(0.3); b.toy(); b.hangBlossoms(true);
      // Breathers come so often early on that together they would leave nothing to do.
      const d = this.depth(this.x);
      if (d < 0.3) this.sting(b, d, 0.5);
    }
    b.gap(seconds);
    const seg = b.finish();
    seg.pattern = 'recovery';
    this.streak = 0;
    this.validate(seg, result => {
      if (toy && !result.ok) return this.emitCorridor(seconds);
      seg.hazards = seg.hazards.filter(h => !h.pickup || (result.refl & h.reflBit));
      this.accept(seg, result.turns);
    });
  }

  /** Widen out into the boss corridor. Outward steps only: safe on either surface. */
  emitApproach() {
    const b = this.builder();
    b.gap(0.35);
    b.setFloor(CONFIG.ARENA_FLOOR); b.setCeil(CONFIG.ARENA_CEIL);
    b.gap(0.75);
    const gateX = b.cx;
    b.gap(0.4);
    const seg = b.finish();
    seg.pattern = 'approach';
    seg.gateX = gateX;
    this.accept(seg, 0, settledPlans());       // nothing in it to survive
    this.arena = true;
    return gateX;
  }

  /** Flat boss ground, laid piece by piece for as long as the fight lasts. */
  emitArena() {
    const b = this.builder();
    b.advance(260);
    const seg = b.finish();
    seg.pattern = 'arena';
    seg.out = this.entries = settledPlans();
    this.push(seg);
  }

  /** Carry on from the end of `seg`, forgetting everything laid after it. */
  rewindTo(seg) {
    this.fresh();
    this.prev = seg; this.x = seg.x + seg.w;
    this.floorY = seg.floorY; this.ceilY = seg.ceilY;
    this.entries = seg.out;
    this.idlers = seg.idlers || [];
    this.seen = seg.seen;
    this.last = ''; this.streak = 0; this.toyAt = this.x;
  }
}

/** Owns terrain in world coordinates and answers "how fast are we moving at x". */
class World {
  constructor(seed) {
    this.seed = seed;
    this.segments = [];
    this.env = new Env();
    this.order = []; this.deal = new RNG(seed ^ 0x5f3759df);      // the rooms, as they are dealt out
    this.start = 0; this.skip = 0; this.held = Infinity;          // see roomAt
    this.gen = new LevelGenerator(this, seed);
  }
  /** `at`: where the runner starts, in px. Beyond 0 only for runs from the level select. */
  static fresh(seed, at = 0) {
    const w = new World(seed);
    w.skip = at;
    w.gen.begin(at - 420);
    w.gen.opening = at + 260;
    w.ensure(at);
    return w;
  }
  /** Generate ahead of the camera; a little at a time. */
  ensure(x) {
    const room = this.gen.x - x;
    this.gen.hurry = room < CONFIG.IN_VIEW + 300;      // no time to be choosy
    if (room >= CONFIG.LOOKAHEAD) return;
    if (room < CONFIG.IN_VIEW && ++this.gen.stats.rushed) while (this.gen.x < x + CONFIG.IN_VIEW) this.gen.generateNext();   // never let the end be seen
    else this.gen.generateNext(CONFIG.TERRAIN_WORK * (room < CONFIG.IN_VIEW + 200 ? 5 : room < CONFIG.IN_VIEW + 500 ? 2.5 : 1));
  }
  cull(x) {
    while (this.segments.length > 2 && this.segments[0].x + this.segments[0].w < x - CONFIG.KEEP_BEHIND) this.segments.shift();
  }
  speedAt(x) { return Difficulty.speed(x); }

  /** The room at `x`: an index into ROOMS. The whole of a fight is in the room it began in. */
  roomAt(x) {
    const k = Math.floor(Math.max(this.start, Math.min(x, this.held) - this.skip) / ROOM_LENGTH), O = this.order;
    while (O.length <= k) {                    // every room once, in any order, before any comes round again
      const bag = ROOMS.map((_, i) => i).filter(i => !trying || livesIn(trying.name, i));
      for (let i = bag.length - 1; i > 0; i--) { const j = this.deal.int(0, i); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      if (bag.length > 1 && bag[0] === O[O.length - 1]) bag.push(bag.shift());
      O.push(...bag);
    }
    return O[k];
  }

  /** The visible room changes at the arch, even when a section spans a nominal boundary. */
  visibleRoom(x) {
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const s = this.segments[i];
      if (s.x + DOOR_OFFSET <= x) return s.theme;
    }
    return this.segments[0]?.theme ?? this.roomAt(x);
  }

  /** Drop terrain that is still off screen, so a change of plan arrives promptly. */
  rewrite(x) {
    const S = this.segments;
    while (S.length > 1 && S[S.length - 1].x > x + CONFIG.IN_VIEW) S.pop();
    this.gen.rewindTo(S[S.length - 1]);
  }
  /** Returns the world x of the boss gate. */
  callBoss(x) { this.rewrite(x); this.held = this.gen.x; return this.gen.emitApproach(); }
  /** Easier terrain, while something is haunting the runner. Returns where it starts. */
  haunt(x) {
    this.gen.haunted = true;
    this.rewrite(x);
    const from = this.gen.x;
    this.gen.emitCorridor(0.9);
    return from;
  }
  endBoss(x) {
    this.rewrite(x);
    if (this.held < Infinity) {                // carry on through the room from where the fight broke in
      this.start = this.held - this.skip;
      this.skip += this.gen.x - this.held; this.held = Infinity;
    }
    this.gen.arena = false;
    this.gen.emitCorridor(0.7);
  }

  /** Floor and ceiling heights under a runner at x, treating gaps as bridged. */
  levels(x) {
    let floor = 0, ceil = 0;
    for (const s of this.segments) {
      if (s.x > x + HW || s.x + s.w < x - HW) continue;
      for (const p of s.floorPieces) if (p.x < x + HW && p.x + p.w > x - HW) floor = floor ? Math.min(floor, p.y) : p.y;
      for (const p of s.ceilPieces) if (p.x < x + HW && p.x + p.w > x - HW) ceil = Math.max(ceil, p.y);
    }
    return { floor: floor || CONFIG.FLOOR_START, ceil: ceil || CONFIG.CEIL_START };
  }
  /** Shatter every wall, trap and guard between two points. Returns what was broken. */
  blast(from, to) {
    const broken = [];
    for (const s of this.segments) {
      if (s.x > to || s.x + s.w < from) continue;
      const hit = o => o.x < to && o.x + o.w > from;
      const n = s.solids.length + s.hazards.length;
      s.solids = s.solids.filter(o => !(o.side && hit(o) && broken.push({ x: o.x + o.w / 2, y: o.y + o.h / 2, r: o.h / 2 })));
      const down = o => o.on && hit(o.on);          // whatever grew on a broken beam goes with it
      s.hazards = s.hazards.filter(h => !(!h.pickup && (down(h) || (h.x0 + h.amp + h.bw / 2 > from && h.x0 - h.amp - h.bw / 2 < to)) && broken.push({ x: h.cx, y: h.cy, r: 8 })));
      if (s.solids.length + s.hazards.length === n) continue;
      s.walls = s.walls.filter(o => !hit(o));
      s.beams = s.beams.filter(o => !hit(o));
      s.movers = s.movers.filter(o => !hit(o));
      s.spikes = s.spikes.filter(o => !(down(o) || (o.x < to && o.x + o.count * CONFIG.SPIKE_W > from)));
      s.saws = s.saws.filter(o => !(o.x - 8 - (o.amp || 0) < to && o.x + 8 + (o.amp || 0) > from));
      s.dirty = true; s.moth = null;
    }
    return broken;
  }
}

/* ==================================================== 7. PLAYER & PROJECTILES */

class Player {
  constructor(x, y) {
    Object.assign(this, makeBody());
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.surface = 1;
    this.flip = 1;             // drawn orientation, eases toward g
    this.run = 0; this.squash = 0; this.flash = 0;
    this.path = Array.from({ length: 72 }, () => ({ y, g: 1, air: false }));   // one entry per tick, for followers
    this.pathAt = 0;
    this.trail = new Float32Array(24);
    this.trail.fill(y);
    this.trailTick = 0;
    this.twist = false;        // drawn the other way up without having switched
    this.tremble = 0;          // how far the picture shakes, in px
    this.reflectReady = false; // true while this switch's window is still open
  }
  /** Where the player was `ticks` ago. */
  past(ticks) { const n = this.path.length; return this.path[(this.pathAt - Math.min(n - 1, Math.round(ticks)) + n) % n]; }
  get reflecting() { return this.reflectReady && this.since <= CONFIG.REFLECT_WINDOW; }

  switchGravity() {
    CollisionSystem.switchGravity(this);
    this.reflectReady = true;
  }

  /** Carried by a friend: same gravity, but gaps are bridged and steps are cushioned. */
  glide(levels) {
    this.since += DT;
    this.vy = clamp(this.vy + this.g * CONFIG.GRAVITY * DT, -CONFIG.VMAX, CONFIG.VMAX);
    this.y += this.vy * DT;
    this.surface = 0;
    const lo = levels.ceil + HH, hi = levels.floor - HH;
    if (this.y >= hi) { this.y = hi; this.vy = 0; if (this.g > 0) this.surface = 1; }
    else if (this.y <= lo) { this.y = lo; this.vy = 0; if (this.g < 0) this.surface = -1; }
    return DEATH.NONE;
  }

  /** Physics first (shared with the validator), then purely visual state. */
  tick(env, speed, levels) {
    const wasAirborne = this.surface === 0;
    const death = levels ? this.glide(levels) : CollisionSystem.step(this, env, 0);
    const landed = wasAirborne && this.surface !== 0;
    const turn = this.twist ? -this.g : this.g;
    this.flip += clamp(turn - this.flip, -DT * 15, DT * 15);
    this.run += Math.max(speed, 105) * DT / 13;
    this.squash = landed ? 1 : Math.max(0, this.squash - DT * 7);
    this.flash = Math.max(0, this.flash - DT * 5);
    const step = this.path[this.pathAt = (this.pathAt + 1) % this.path.length];
    step.y = this.y; step.g = this.g; step.air = this.surface === 0;
    if (++this.trailTick % 3 === 0) { this.trail.copyWithin(1, 0); this.trail[0] = this.y; }
    const sprung = this.sprung; this.sprung = false;
    return { death, landed, sprung };
  }
}

/**
 * Height of a shot `age` seconds after leaving the muzzle: it can cross from one lane to
 * another and weave on the way. Shared by the game, the validator and the warning line.
 */
const flightY = (f, age) => f.y + (f.y2 - f.y) * Math.min(1, age * f.speed / f.range) + f.amp * Math.sin(age * f.freq);

class Projectile {
  constructor() { this.active = false; this.reflBit = 0; }
  launch(shot, x) {
    const k = Projectile.KINDS[shot.kind];
    this.active = true; this.kind = shot.kind; this.counter = k.counter; this.slack = k.slack; this.shaved = false;
    this.path = shot; this.fast = shot.fast;
    this.x = this.prevX = x; this.y = this.prevY = this.aim = shot.y;
    this.vx = -shot.speed; this.vy = 0; this.bw = k.w; this.bh = k.h;
    this.reflected = false; this.age = 0;
    this.solid = !shot.move; this.cued = false; this.due = this.opens = this.side = 0; this.turned = false;    // turned: a hex that has become something to send back
    this.z = 0; this.up = 1; this.pose = ''; this.fade = false;
    this.fresh = true;
    this.sync();
  }
  sync() { this.bx = this.x - this.bw / 2; this.by = this.y - this.bh / 2; }
  /** carry: how far the chase itself moved this tick. Shots fly relative to it. */
  move(carry, target) {
    this.prevX = this.x; this.prevY = this.y;
    this.age += DT;
    if (this.path.move && !this.reflected) {
      const o = this.path.move(this.age);
      this.x = target.x + o.x; this.y = o.y; this.bw = o.w; this.bh = o.h;
      this.solid = o.on; this.z = o.z; this.up = o.up; this.pose = o.pose; this.fade = o.fade;
      if (this.fresh) { this.prevX = this.x; this.prevY = this.y; this.fresh = false; }
      if (this.age > this.path.life) this.active = false;
      return this.sync();
    }
    this.x += this.vx * DT + carry;
    if (this.reflected) this.y += this.vy * DT;
    else if (this.path.seek) {
      this.aim = steer(this.path, this.aim, target.y, this.age, this.x - target.x, target.g);
      this.y = this.aim + (this.path.sway ? this.path.sway(this.age) : 0);
    } else this.y = flightY(this.path, this.age);
    this.sync();
  }
  /** Turn it round and send it at the boss. Hostile no longer. */
  reflect(tx, ty) {
    const dx = Math.max(20, tx - this.x), dy = ty - this.y, l = Math.hypot(dx, dy);
    this.reflected = true;
    this.vx = dx / l * CONFIG.REFLECT_SPEED; this.vy = dy / l * CONFIG.REFLECT_SPEED;
  }
}
/**
 * Shots that anyone may use. Those that belong to one boss are in its file, and can say more about themselves: see BOSSES.
 * counter: how to turn it on whoever sent it. speed and fast: px a second at the start of the game and late on, as a loose shot and a charged one.
 */
Projectile.KINDS = {
  bolt:  { w: 14, h: 9,  counter: null, speed: [150, 215] },        // plain: avoid
  wave:  { w: 22, h: 26, counter: null, speed: [185, 260] },        // a shockwave running along a walkway
  gold:  { w: 18, h: 18, counter: 'reflect', speed: [135, 185] },   // gold: switch gravity as it arrives
  lotus: { w: 40, h: 14, counter: 'stomp', speed: [120, 150] },     // pink: fall onto it
  seeker: { w: 15, h: 15, counter: null, speed: [165, 215], fast: [420, 560] },       // red: homes in; dodge once it has committed
  hex:   { w: 17, h: 17, counter: 'reflect', speed: [165, 215] },   // homes in, then turns gold as it commits
  rose:  { w: 40, h: 14, counter: 'stomp', speed: [165, 215] },     // homes in, then opens into a lotus
  slash: { w: 12, h: 34, counter: null, speed: [330, 430], sound: 'slash' },        // the Mirror Knight's blade, at the height you were
  riposte: { w: 18, h: 26, counter: 'reflect', speed: [330, 430], sound: 'slash' },
};

class ProjectileSystem {
  constructor() { this.pool = Array.from({ length: 48 }, () => new Projectile()); }
  fire(shot, x) {
    const p = this.pool.find(q => !q.active);
    if (p) p.launch(shot, x);
    return p;
  }
  clear() { for (const p of this.pool) p.active = false; }
  get hostile() { let n = 0; for (const p of this.pool) if (p.active && !p.reflected) n++; return n; }

  /** Order matters: reflection is resolved before damage. Returns true if the player was hit. */
  update(game, carry) {
    const pl = game.player, boss = game.boss;
    let hit = false;
    for (const p of this.pool) {
      if (!p.active) continue;
      const armed = p.solid;
      p.move(carry, pl);
      if (!p.active) continue;
      if (p.solid && !armed && Projectile.KINDS[p.kind].armed) Projectile.KINDS[p.kind].armed(game, p);
      if (Projectile.KINDS[p.kind].tick) Projectile.KINDS[p.kind].tick(p, pl, game);
      // A bell just before something golden can be knocked back.
      if (p.counter === 'reflect' && !p.path.move && !p.cued && !p.reflected && p.x - pl.x - 26 < -p.vx * 0.28) { p.cued = true; game.audio.play('ready'); }
      if ((p.kind === 'hex' || p.kind === 'rose') && !p.turned && !p.reflected && p.x - pl.x <= (p.path.bloom || CONFIG.SEEK_COMMIT)) { p.turned = true; game.onHexTurn(p); }
      if (p.reflected) {
        if (boss && boss.hp > 0 && boss.contains(p.x, p.y)) { p.active = false; game.onBossHit(p); }
        else if (p.x > pl.x + 700 || p.y < 0 || p.y > CONFIG.VIEW_H) p.active = false;
        continue;
      }
      const stomped = p.counter === 'stomp' && CollisionSystem.landsOn(pl.prevY, pl.y, pl.g, pl.x, p);
      if (stomped || (p.counter === 'reflect' && pl.reflecting && CollisionSystem.inReflectBox(pl.x, pl.y, p))) {
        if (stomped) { pl.vy = -pl.g * CONFIG.STOMP_BOUNCE; pl.surface = 0; }
        if (Projectile.KINDS[p.kind].body) { p.active = false; game.onCounter(p, true); game.onBossHit(p); continue; }
        p.reflect(boss ? boss.x : pl.x + 300, boss ? boss.y : p.y);
        game.onCounter(p, stomped);
        continue;
      }
      if (!p.solid) continue;
      if (p.counter === 'snap') { if (CollisionSystem.hitsBody(pl.x, pl.y, p)) { p.active = false; p.path.cut = true; Projectile.KINDS[p.kind].snapped(game, p); } continue; }
      if (CollisionSystem.hitsBody(pl.x, pl.y, p)) hit = true;
      else if (!p.shaved && p.bw < 200 && CollisionSystem.near(pl.x, pl.y, p.bx, p.by, p.bw, p.bh, 5)) { p.shaved = true; game.onShave(p.x, p.y); }
      else if (p.x < pl.x - 240) p.active = false;
    }
    return hit;
  }
}

/* =================================================================== 8. BOSSES */

/**
 * Every boss fights in its own way, and every attack is one coordinated piece: a list of
 * shots timed by when they REACH the player, laid out by a function in MOVES.
 *
 *   shot(at, lane, kind, options)   something that flies in from the boss. Lanes run from 1
 *        (the side the player is on) through 0 (the middle) to -1 (the other side)
 *        fast   charged up first, with its path marked, then very quick
 *        to     lane it has crossed to by the time it arrives
 *        wave   weaves this many px either side of its path
 *        slot   0 or 1: which of two homing groups it belongs to. A group shares one aim
 *        sway   age => px it keeps from that aim, so a group can fly in formation
 *   mover(at, kind, life, move)     anything else. It starts `at`, and move(age, o) says where
 *        it is, relative to the player: o.x, o.l (px from the middle, + is the player's
 *        side), o.w, o.h, o.z (depth, 1 is nearest the camera) and o.on (can it hurt?)
 *
 * Attacks are written for a player on the floor and mirrored for one on the ceiling.
 * m holds: r (the boss's RNG), k (0..1, how far into the game), sp (current spacing),
 * home (px from player to boss), flight (seconds a hex takes to arrive), hurt (0..1) and v
 * (a slowing factor for second tries).
 */
const shot = (at, lane, kind, options) => ({ at, lane, kind, ...options });
const mover = (at, kind, life, move) => ({ at, kind, life, move });

const homing = (at, lane, kind, slot, sway) => shot(at, lane, kind, { slot, sway });
/** Every attack there is, by name. Filled in by the files in bosses/ and rivals/. */
const MOVES = {};

/**
 * A blade that goes where the player was ECHO seconds before it was thrown. Two homing slots are
 * shared by turns, so every other one must be over before the next is aimed: see cut.
 */
const ECHO = 0.55;
const slash = (at, i, kind = 'slash') => shot(at, 0, kind, { slot: i % 2, echo: ECHO });
/** The least time between one blade and the next. */
const cut = m => Math.max(m.sp, (ECHO + m.flightOf('slash') + 0.2) / 2);
/** A shot that only looks different: `skin` is one of SKINS. */
const skinned = (skin, s) => ({ ...s, skin });

/** Something that can be sent back, to end an attack that has nothing of the kind. */
const offering = (m, at) => (m.r.chance(0.6) ? shot(at, m.r.range(-0.8, 0.8), 'gold') : shot(at, m.r.range(-0.6, 0.6), 'lotus'));

/**
 * `odds` is how each boss makes up its mind: weights for its next move. b.hurt is how worn
 * down it is, b.k how far into the game, b.turn how many attacks it has made, b.ago(move)
 * how many attacks since it last used one, and b.dodged how many in a row did it no harm.
 */
const BOSS_TYPES = [];           // filled in by the files in bosses/, in their `order`

/**
 * How each character fights when you are not playing them: two signature moves, the first of them the
 * one they open with. Anyone added to CHARACTERS without a file in rivals/ borrows Kris's.
 */
const DUELS = {};                // filled in by the files in rivals/
/** A duel is a short boss fight. */
const duelType = who => {
  const [a, b] = DUELS[who.name] || DUELS.Kris || Object.values(DUELS)[0];
  return { id: 'duel', who, name: label(who), hp: 2, pace: 1.05, w: 36, h: 42, hover: 1, fallback: a, odds: o => ({ [a]: o.turn ? 1 : 9, [b]: 1 }) };
};

/**
 * Who comes next. The first is one of the three plainest; after that anyone may turn up, and
 * nobody returns until all have been met. Every fourth fight is against the Vault itself.
 */
class Lineup {
  constructor(rng) { this.rng = rng; this.bag = []; this.order = []; }
  /** Level select: this one next, and then back to the usual order. */
  fix(index, type) { this.fixedAt = index; this.fixed = type; }
  at(index) {
    if (index === this.fixedAt) return this.fixed;
    while (this.order.length <= index) {
      const n = this.order.length;
      const last = BOSS_TYPES.findIndex(t => t.finale);
      if (n % 4 === 3 && last >= 0) { this.order.push(last); continue; }
      if (!this.bag.length) this.bag = BOSS_TYPES.map((t, i) => i).filter(i => !BOSS_TYPES[i].finale);
      this.order.push(this.bag.splice(n ? this.rng.int(0, this.bag.length - 1) : this.rng.int(0, Math.min(2, this.bag.length - 1)), 1)[0]);
    }
    return this.order[index];
  }
}

class Boss {
  /** arena: {floorY, ceilY}. offset: how far ahead of the player the boss keeps. type: an index into BOSS_TYPES, or a duelType. */
  constructor(index, arena, offset, rng, validator, type = index) {
    this.type = typeof type === 'object' ? type : BOSS_TYPES[type % BOSS_TYPES.length];
    this.duel = this.type.id === 'duel';
    this.seat = 1;                                // a rival stands on either walkway: 1 floor, -1 ceiling
    this.index = index;
    this.k = clamp(index / 9, 0, 1);
    this.name = this.type.name;
    this.maxHp = this.hp = this.type.hp + (this.duel ? 0 : Math.min(3, Math.floor(index / 3)));
    this.arena = arena; this.rng = rng; this.mid = (arena.floorY + arena.ceilY) / 2;
    this.playerX = 0;
    this.charge = lerp(0.9, 0.6, this.k);         // wind-up of a charged shot; the rest barely have one
    this.rest = lerp(0.55, 0.25, this.k);
    this.spacing = lerp(0.86, 0.6, this.k) * this.type.pace;
    this.speeds = { slow: {}, fast: {} };
    for (const kind in Projectile.KINDS) {
      const { speed, fast } = Projectile.KINDS[kind];
      if (speed) this.speeds.slow[kind] = lerp(speed[0], speed[1], this.k);
      if (fast) this.speeds.fast[kind] = lerp(fast[0], fast[1], this.k);
    }
    this.offset = offset; this.muzzle = offset - 42;
    this.state = 'intro'; this.time = 0; this.age = 0; this.wait = this.rest;
    this.enter = 1;                 // 1 = off to the right, 0 = in place
    this.dx = offset + 170;         // where it is, relative to the player
    this.up = 1;                    // -1 while it runs along the ceiling
    this.pose = ''; this.body = null; this.hoverAt = 0; this.blink = 0;
    this.shots = []; this.last = ''; this.turn = 0; this.used = {}; this.dodged = 0;
    this.flash = 0; this.casting = 0; this.stride = 0;
    this.validator = validator || new TrajectoryValidator();
    this.env = new ArenaEnv();
    this.done = new Set();                        // tags of threads cut and bombs knocked back in this attack
    this.past = new Float32Array(Math.round(ECHO / DT)).fill(arena.floorY - HH); this.now = 0;   // where the player has been
    this.job = null; this.next = null; this.tries = 0;
    this.stats = { attacks: 0, slowed: 0, held: 0, worstMs: 0, moves: {} };
    if (this.type.setup) this.type.setup(this);
    this.floatY();
  }
  get lead() { return this.dx; }
  get x() { return this.playerX + this.dx; }
  get hurt() { return 1 - this.hp / this.maxHp; }
  ago(name) { return this.turn - (name in this.used ? this.used[name] : -2); }

  floatY() {
    const t = this.type;
    this.y = t.hover ? this.mid + this.hoverAt + Math.sin(this.age * 1.7) * t.hover : this.arena.floorY - 44;
  }
  contains(x, y) {
    return Math.abs(x - this.x) < this.type.w / 2 && Math.abs(y - this.y) < this.type.h / 2 + 8;
  }

  /** Turn an attack into flights with release times, for a player whose gravity is `side`. */
  script(list, home, side) {
    const mid = this.mid, reach = (this.arena.floorY - this.arena.ceilY) / 2 - 13, muzzle = home - 42;
    const shots = list.map(s => {
      if (s.move) {
        const o = { x: 0, y: 0, l: 0, w: 0, h: 0, z: 0, up: 1, on: false, pose: '', fade: false };
        return { kind: s.kind, t: s.at, tele: s.tele || 0, life: s.life, fired: false, tag: s.tag, needs: s.needs, unless: s.unless, trap: s.trap,
                 move: age => { s.move(age, o); o.y = mid + side * o.l; o.up = side * (o.l < 0 ? -1 : 1); return o; } };
      }
      const speed = this.speeds[s.fast ? 'fast' : 'slow'][s.kind];
      const y = mid + clamp(s.lane, -1, 1) * side * reach, y2 = s.to === undefined ? y : mid + clamp(s.to, -1, 1) * side * reach;
      const room = reach - Math.max(Math.abs(y - mid), Math.abs(y2 - mid)), wave = (s.wave || 0) * side;
      return {
        kind: s.kind, skin: s.skin, fast: !!s.fast, y, y2, speed, range: muzzle,
        amp: Math.sign(wave) * Math.min(Math.abs(wave), room), freq: s.fast ? 11 : 4.2,
        t: s.at - muzzle / speed, tele: s.fast ? this.charge : s.echo ? ECHO + 0.1 : 0.2, fired: false, warned: false,
        seek: s.slot !== undefined, echo: s.echo || 0, fall: s.fall || 0, bloom: s.kind === 'rose' ? 165 : 0, slot: s.slot || 0, sway: s.sway ? age => side * s.sway(age) : null, lock: 0.12,
      };
    });
    // The first wind-up begins once the player has had time to come to rest.
    const start = Boss.SETTLE + Math.max(...shots.map(s => s.tele - s.t));
    for (const s of shots) s.t += start;
    return shots;
  }

  /**
   * Plans the next attack a little at a time, while the present one is still going on. It is
   * used only if, from either walkway, the player can (a) live through it without striking
   * back and (b) strike back. Bosses wait for the air to clear, so nothing else matters.
   */
  plan() {
    if (this.next) { if (this.next.home === this.offset) return; this.next = null; }
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (!this.job) {
      const stretch = [1, 1.08, 1.18, 1.3][this.tries] || 1.35;
      const name = this.tries < 4 ? this.choose() : this.type.fallback, home = this.offset;
      const list = MOVES[name]({ r: this.rng, k: this.k, sp: this.spacing * stretch, v: stretch, home, hurt: this.hurt, flight: (home - 42) / this.speeds.slow.hex, flightOf: kind => (home - 42) / this.speeds.slow[kind] });
      this.job = { name, list, home, stage: 0, shots: this.script(list, home, 1) };
      this.examine(false);
    }
    const result = this.validator.run(CONFIG.PLAN_WORK * (this.state === 'idle' ? this.time > this.wait * 0.6 ? 4 : 2 : 1)), job = this.job;
    if (result) {
      if (!(job.stage ? result.reflMask === result.full : result.ok)) {
        this.stats.slowed++; this.job = null;
        if (++this.tries > 5) { this.tries = 0; this.stats.held++; }
      } else if (!job.stage) { job.stage = 1; this.examine(true); }
      else { this.next = job; this.job = null; this.tries = 0; }
    }
    this.stats.worstMs = Math.max(this.stats.worstMs, (typeof performance !== 'undefined' ? performance.now() : 0) - t0);
  }
  examine(allowReflect) {
    const a = this.arena;
    this.env.allowReflect = allowReflect;
    this.env.begin(0, a.floorY, a.ceilY, this.job.shots, this.job.home - 42, Boss.SETTLE);
    this.validator.start([Plan.at(a.floorY - HH, 1, 1), Plan.at(a.ceilY + HH, -1, -1)], this.env,
      { gap: lerp(0.4, 0.3, this.k), jitter: allowReflect ? 4 : Math.round(lerp(7, 5, this.k)), pad: 1, states: CONFIG.BOSS_STATES });
  }
  choose() {
    const odds = this.type.odds(this);
    let total = 0;
    for (const n in odds) { if (n === this.last) odds[n] *= 0.2; total += odds[n]; }
    let r = this.rng.next() * total;
    for (const n in odds) if ((r -= odds[n]) < 0) return n;
    return this.type.fallback;
  }

  begin(game) {
    const { name, list, home } = this.next;
    this.next = null;
    this.muzzle = home - 42;
    this.shots = this.script(list, home, game.player.g);
    this.state = 'attack'; this.time = 0; this.done.clear();
    this.used[name] = this.turn++; this.last = name; this.dodged++;
    this.stats.attacks++; this.stats.moves[name] = (this.stats.moves[name] || 0) + 1;
    // A rival changes sides now and then, but not while a shot is on its way back to them.
    if (this.duel && this.rng.chance(0.6) && !game.projectiles.pool.some(p => p.active && p.reflected)) this.seat = -this.seat;
    if (this.type.begin) this.type.begin(this);
  }
  rested(extra) { this.state = 'idle'; this.time = 0; this.wait = this.rest + (extra || 0); }
  /** Come back into place from off to the right. */
  comeBack(extra) { this.state = 'return'; this.time = 0; this.up = 1; this.pose = ''; this.body = null; this.extra = extra || 0; }

  update(game) {
    this.playerX = game.player.x;
    this.past[this.now] = game.player.y; this.now = (this.now + 1) % this.past.length;
    this.age += DT; this.time += DT; this.stride += game.speed * DT / 34;
    this.flash = Math.max(0, this.flash - DT * 4);
    this.casting = Math.max(0, this.casting - DT * 4);
    this.blink = Math.max(0, this.blink - DT * 3);
    if (this.state === 'dead') return;
    this.plan();
    if (this.state === 'away') {          // knocked past the player, tumbling
      this.dx -= 520 * DT;
      if (this.dx < -230) this.comeBack(0.2);
      return;
    }
    if (this.state === 'intro' || this.state === 'return') {
      const intro = this.state === 'intro';
      this.enter = Math.pow(1 - clamp(this.time / (intro ? 1.1 : 0.7), 0, 1), 2);
      if (this.time > (intro ? 1.5 : 0.7)) this.rested(intro ? 0 : this.extra);
    }
    if (this.state === 'idle' && this.time >= this.wait && this.next && !game.projectiles.hostile) this.begin(game);
    if (this.state === 'attack') this.attack(game);
    if (this.body) {
      const b = this.body;
      if (b.pose !== this.pose) { this.pose = b.pose; if (b.pose === 'dash') game.onBossDash(); }
      this.dx = b.x - game.player.x; this.y = b.y - b.up * 6; this.up = b.up;
    } else if (this.state !== 'away') {
      this.dx = this.offset + this.enter * 170 + (this.type.hover > 1 ? Math.sin(this.age * 0.9) * 7 : 0);
      this.floatY();
      if (this.type.place) this.type.place(this, game);
      if (this.duel) { this.up += clamp(this.seat - this.up, -DT * 5, DT * 5); this.y = this.mid + this.up * ((this.arena.floorY - this.arena.ceilY) / 2 - HH); }
    }
  }
  /** A trap has reached the boss. Was it led onto it? */
  spring(game, s) {
    s.sprung = true;
    const p = game.projectiles.pool.find(q => q.active && q.path === s);
    if (!p || Math.abs(this.past[this.now] - p.y) >= HH + 13) return;
    p.active = false;
    game.onCounter(p, false); game.onBossHit(p);
  }
  attack(game) {
    let pending = false;
    for (const s of this.shots) {
      if (s.trap !== undefined && !s.sprung && this.hp > 0) {
        if (this.time >= s.t + s.trap + ECHO) this.spring(game, s); else pending = true;
        if (!this.shots.length) return;
      }
      if (s.fired) continue;
      if (s.echo) s.y = s.y2 = steer(s, s.y, game.player.y, this.time - s.t);
      if (s.seek && s.fast && !s.echo) s.y = s.y2 = steer(s, s.y, game.player.y, this.time - s.t, Infinity);
      if (s.fast && !s.warned && this.time >= s.t - s.tele) { s.warned = true; game.onBossCharge(); }
      const kind = Projectile.KINDS[s.kind];
      if (kind.flips && this.time >= s.t - s.tele && this.time < s.t) {
        const n = Math.ceil((s.t - this.time) / s.tele * 3);
        if (n !== s.count) { s.count = n; game.audio.play('tick', n); }
      }
      if (this.time < s.t) { pending = true; continue; }
      s.fired = true;
      if (s.needs && !this.shots.every(q => q.tag !== s.needs || q.cut) || s.unless && this.done.has(s.unless)) continue;
      if (kind.flips) { kind.happens(game); continue; }
      this.casting = 1;
      const p = game.projectiles.fire(s, this.playerX + this.muzzle);
      if (p && Projectile.KINDS[s.kind].body) this.body = p;
      game.onBossFire(s);
    }
    if (this.body && !this.body.active && !pending) this.comeBack();
    else if (!pending && !this.body) this.rested();
  }
  /** A friend stepped in: drop the current attack and give the player a breather. */
  interrupt() {
    if (this.state !== 'attack' && this.state !== 'idle') return;
    this.shots = [];
    if (!this.body) return this.rested(0.6);
    this.body = null;
    if (this.dx > this.offset) this.comeBack(0.6); else this.state = 'away';
  }
  damage(stomped) {
    this.hp--; this.flash = 1; this.dodged = 0;
    if (stomped) { this.body = null; this.shots = []; this.state = 'away'; this.pose = 'away'; }
    if (this.hp <= 0) { this.hp = 0; this.state = 'dead'; this.time = 0; this.shots = []; this.body = null; }
    return this.hp === 0;
  }
}
Boss.SETTLE = 0.35;

/* ===================================== 9. ENCOUNTERS, PARTY, PARTICLES, AUDIO */

/**
 * Drives run -> approach -> boss -> victory -> run without the world ever
 * stopping. `charge` (0..1) is the boss meter: running fills it, risks top it up.
 * `flowers` is the other meter: once full, whoever is next in the party's list of rivals
 * comes for a duel, which runs through the same phases as a boss.
 */
class EncounterManager {
  constructor() { this.reset(); }
  reset() { this.index = 0; this.charge = 0; this.flowers = 0; this.duels = 0; this.rival = null; this.calm = 0; this.gateX = 0; this.lineup = new Lineup(new RNG(Math.floor(Math.random() * 2 ** 31))); this.nextHaunt(); }
  /** How long until the next enemy that haunts the runner, in seconds of running. */
  nextHaunt() { this.hauntIn = trying ? 3 : HAUNTS.length ? new RNG(Math.floor(Math.random() * 2 ** 31)).range(...HAUNTS[0].haunt.every) * 0.6 : Infinity; }
  risk(amount) { this.charge = Math.min(1, this.charge + amount); }

  update(game, dx) {
    const p = game.player;
    if (game.phase === 'run') {
      if (trying) this.charge = this.flowers = 0;            // nobody else gets in the way of a trial
      this.charge = Math.min(1, this.charge + dx / bossMeter(this.index, game.speed));
      if (!game.haunt && !game.rescuing && p.x >= this.calm && (this.hauntIn -= DT) <= 0) this.haunt(game);
      const rival = this.flowers >= CONFIG.FLOWERS ? game.party.rival : null;
      if ((rival || this.charge >= 1) && !game.rescuing && !game.haunt && p.x >= this.calm) {
        this.rival = rival;                      // a duel goes first; the boss can wait
        this.gateX = game.world.callBoss(p.x);
        game.phase = 'approach';
      }
    } else if (game.phase === 'approach' && p.x >= this.gateX) {
      game.phase = 'boss';
      game.startBoss(this.index);
    } else if (game.phase === 'victory' && game.boss.time > 1.7) {
      game.phase = 'run';
      game.boss = null;
      game.ui.boss(null);
    }
  }
  /** Let in one of the enemies that keep pace with the runner, if it is time for any. Not when a fight is nearly due. */
  haunt(game) {
    // Check the room where the rewritten corridor will start, not a nominal boundary mid-section.
    const d = Difficulty.at(game.player.x), w = game.world;
    const last = w.segments.findLast(s => s.x <= game.player.x + CONFIG.IN_VIEW);
    const room = w.roomAt(last.x + last.w);
    const fits = HAUNTS.filter(e => trying ? e === trying : d >= e.haunt.min && !e.trial && livesIn(e.name, room));
    if (!fits.length || this.charge > 0.75 || this.flowers >= CONFIG.FLOWERS) { this.hauntIn = 1; return; }
    const e = fits[Math.floor(Math.random() * fits.length)];
    game.haunt = Object.assign(e.haunt.begin(game, game.world.haunt(game.player.x)), { type: e.haunt });
  }
  /** Boss or rival beaten: new terrain starts just out of view. */
  clear(game) {
    if (this.rival) { this.flowers = 0; this.duels++; this.rival = null; } else { this.index++; this.charge = 0; }
    this.calm = game.player.x + game.speed * CONFIG.CALM;
    game.world.endBoss(game.player.x);
  }
}

/**
 * Friends who run behind the player. Each one is an extra life. Everybody else starts a run as a rival,
 * and is on your side for good once beaten in a duel: with you if there is room, or else in `reserve`.
 * Whoever saves the player goes into reserve too. Beating a boss brings one of them in.
 */
class Party {
  constructor() { this.members = []; this.reserve = []; this.rivals = []; this.reset(ROSTER[0]); }
  /** Anyone but the character being played can turn up, in a new order each run. */
  reset(hero) {
    this.members.length = this.reserve.length = 0; this.gone = null;
    this.rivals = ROSTER.filter(w => w !== hero);
    for (let i = this.rivals.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.rivals[i], this.rivals[j]] = [this.rivals[j], this.rivals[i]]; }
  }
  /** Who the next duel is against. Null once everybody has been beaten. */
  get rival() { return this.rivals[0] || null; }
  get full() { return this.members.length >= CONFIG.MAX_FRIENDS; }
  /** Who beating a boss would bring in: the last to fall, before anyone who has yet to run. Null if there is no room, or nobody. */
  get next() { return this.full ? null : this.reserve[this.reserve.length - 1] || null; }
  /** How far behind the player friend `i` runs. */
  place(i) { return 38 + i * 32; }
  /** `from`: how far behind the player they start; negative is in front. */
  add(who, from = 190, y = 0, g = 1) { this.members.push({ who, back: from, y, g, flip: g, air: false, run: Math.random() * 4 }); return who; }
  /** The next rival changes sides. With no room for them they leap away, into reserve. */
  join(from, y, g) {
    const who = this.rivals.shift();
    if (!this.full) return this.add(who, from, y, g);
    this.reserve.unshift(who);
    this.gone = { who, back: from, y, vy: -g * 150, g, t: 0 };
    return who;
  }
  /** Somebody comes in from reserve. Null if nobody can. */
  revive() { return this.next && this.add(this.reserve.pop()); }
  /** The nearest friend gives themself up for the player. */
  spend(player) {
    const m = this.members.shift();
    if (m) { this.reserve.push(m.who); this.gone = { who: m.who, back: m.back, y: m.y, vy: -player.g * 150, g: m.g, t: 0 }; }
    return m;
  }
  update(player, speed) {
    this.members.forEach((m, i) => {
      m.back += (this.place(i) - m.back) * DT * 3;                // catch up, or drop back, into place
      const past = player.past(Math.max(0, m.back) / Math.max(60, speed) / DT);  // then retrace the player's path
      if (m.back < 20) m.y += (past.y - m.y) * DT * 7; else m.y = past.y;        // a beaten rival comes across from the front
      m.g = past.g; m.air = past.air;
      m.flip += clamp(m.g - m.flip, -DT * 15, DT * 15);
      m.run += speed * DT / 13;
    });
    const o = this.gone;
    if (o && (o.t += DT) > 0) { o.back -= 420 * DT; o.y += o.vy * DT; o.vy += o.g * 500 * DT; if (o.t > 0.8) this.gone = null; }
  }
}

class ParticleSystem {
  constructor() {
    this.pool = Array.from({ length: 320 }, () => ({ life: 0, max: 1, x: 0, y: 0, vx: 0, vy: 0, grav: 0, size: 1, color: '#fff' }));
    this.next = 0;
  }
  add(x, y, vx, vy, life, size, color, grav) {
    const p = this.pool[this.next];
    this.next = (this.next + 1) % this.pool.length;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.size = size; p.color = color; p.grav = grav || 0;
  }
  burst(x, y, n, speed, colors, life, size, grav) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      this.add(x, y, Math.cos(a) * v, Math.sin(a) * v, life * (0.5 + Math.random() * 0.5),
        1 + Math.floor(Math.random() * size), colors[i % colors.length], grav);
    }
  }
  update(dt) {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt; p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }
  clear() { for (const p of this.pool) p.life = 0; }
}

/**
 * The soundtrack, written out as text and played by a handful of oscillators.
 *
 *   chords  scale degree of each bar's chord (0 is the home note)
 *   lead    four bars a line, one character per eighth: a scale degree (0-9, a = 10, b = 11),
 *           '-' holds the last note and '.' is silence. Lines are played in turn.
 *   bass    sixteenths, one bar: r root, o octave above, f fifth
 *   drums   sixteenths, one bar: k kick, s snare, h hat
 */
const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], phrygian: [0, 1, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
const SONGS = {
  title: { bpm: 84, root: 50, scale: 'harmonic', chords: [0, 3, 5, 4], wave: 'triangle', arp: 0.8,
    lead: ['4---2-3-5---3---7---5-4-4-------', '4---7-6-5---7-8-7---5-3-4-------'], bass: 'r.......f.......', drums: '' },
  run: { bpm: 126, root: 50, scale: 'minor', chords: [0, 5, 2, 6, 0, 5, 3, 4], wave: 'square', arp: 1,
    lead: ['0.2.4--.5.4.2--.4.2.4.6-8---6---', '7.6.4--.5.7.9--.7.5.3.5-4-------', '................................', '4-4.2.4.5-5.4.5.6-4.2-4-6-8-6-4-'],
    bass: 'r.r.o.r.r.r.o.f.', drums: 'k.h.s.h.k.k.s.h.' },
  over: { bpm: 66, root: 50, scale: 'harmonic', chords: [0, 5, 3, 4], wave: 'triangle', arp: 0.5, lead: ['7---4---5---7---3---5---6---4---'], bass: 'r...............', drums: '' },
  // A friendly fight, but a fight.
  duel: { bpm: 148, root: 52, scale: 'dorian', chords: [0, 3, 5, 6, 0, 3, 6, 4], wave: 'square', arp: 1,
    lead: ['4.4-7-6.4-2-3-..5.5-7-5.3-1-2-..', '7.7-9-8.7-4-5-..6.8-7-6.4-3-4---'], bass: 'r.o.r.r.f.o.r.f.', drums: 'k.h.s.hkk.h.s.hh' },
};

class Music {
  /** ctx: an audio context. out: the node to play into. */
  constructor(ctx, out) {
    this.ctx = ctx; this.out = out;
    this.song = null; this.name = ''; this.heat = 0;
    const n = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate), d = n.getChannelData(0);
    for (let i = 0, q = 1; i < d.length; i++) { q = (q * 16807) % 2147483647; d[i] = q / 1073741823.5 - 1; }
    this.noise = n;
  }
  /** heat 0..1 brings in more of the band. pace speeds the whole thing up a little. */
  play(name, heat = 0, pace = 1) {
    this.heat = heat; this.pace = pace;
    if (name === this.name) return;
    const t = this.ctx.currentTime;
    if (this.bus) {          // let the old one go, taking everything already scheduled with it
      const old = this.bus;
      old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(1, t); old.gain.linearRampToValueAtTime(0, t + 0.25);
      setTimeout(() => old.disconnect(), 700);
    }
    this.name = name; this.song = SONGS[name] || null;
    if (!this.song) { this.bus = null; return; }
    this.bus = this.ctx.createGain(); this.bus.connect(this.out);
    this.step = 0; this.next = t + 0.12;
  }
  /** Write out everything due before `until`. */
  fill(until) {
    if (!this.song) return;
    if (this.next < this.ctx.currentTime) this.next = this.ctx.currentTime + 0.02;       // the page was busy: carry on from here
    while (this.next < until) {
      this.sixteenth(this.step++, this.next);
      this.next += 15 / (this.song.bpm * this.pace);
    }
  }
  pitch(degree, octave, slip) {
    const s = SCALES[this.song.scale];
    return 440 * 2 ** ((this.song.root + slip + s[((degree % 7) + 7) % 7] + 12 * (Math.floor(degree / 7) + octave) - 69) / 12);
  }
  sixteenth(step, t) {
    const S = this.song, unit = 15 / (S.bpm * this.pace), at = step % 16, bar = Math.floor(step / 16), chord = S.chords[bar % S.chords.length];
    const slip = S.slip && Math.floor(bar / 4) % 4 > 1 ? S.slip : 0, h = this.heat;
    const b = S.bass[at];
    if (b && b !== '.') this.voice('triangle', this.pitch(chord + (b === 'f' ? 4 : 0), b === 'o' ? 0 : -1, slip), t, unit * 1.7, 0.1);
    if (S.arp && (h > 0.3 || step % 2 === 0)) this.voice('square', this.pitch(chord + [0, 2, 4, 7, 4, 2, 4, 2][Math.floor(step / (h > 0.3 ? 1 : 2)) % 8], 1, slip), t, unit * 0.9, 0.011 * S.arp);
    if (S.lead.length && step % 2 === 0) {
      this.lead(step, t, unit, slip, 1);
      if (S.echo && step >= S.echo * 2) this.lead(step - S.echo * 2, t, unit, slip, 0.5);
    }
    const d = S.drums[at];
    if (d === 'k') this.kick(t); else if (d === 's') this.hiss(t, 0.13, 0.05, 1400); else if (d === 'h' || (h > 0.6 && S.drums && at % 2 === 1)) this.hiss(t, 0.035, 0.02, 7000);
  }
  lead(step, t, unit, slip, share) {
    const S = this.song, line = S.lead[Math.floor(step / 64) % S.lead.length], i = step % 64 / 2, c = line[i];
    if (c === '.' || c === '-') return;
    let n = 1; while (line[i + n] === '-') n++;
    const f = this.pitch(parseInt(c, 16), 1, slip), len = unit * 2 * n * 0.92, vol = { square: 0.026, sawtooth: 0.024, triangle: 0.06 }[S.wave] * share;
    if (S.bells) { this.voice('sine', f, t, 1.4, 0.06, true); this.voice('sine', f * 2.76, t, 0.5, 0.016, true); this.voice('sine', f * 5.4, t, 0.2, 0.008, true); }
    else this.voice(S.wave, share < 1 ? f * 2 : f, t, len, vol);
  }
  voice(type, freq, t, len, vol, ring) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.value = 0; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008);
    if (!ring) g.gain.exponentialRampToValueAtTime(vol * 0.55, t + Math.max(0.02, len * 0.7));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.04, len));
    o.connect(g).connect(this.bus); o.start(t); o.stop(t + len + 0.05);
  }
  kick(t) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.value = 0; g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.18);
  }
  hiss(t, len, vol, above) {
    const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    n.buffer = this.noise; f.type = 'highpass'; f.frequency.value = above;
    g.gain.value = 0; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(f).connect(g).connect(this.bus); n.start(t); n.stop(t + len + 0.02);
  }
}

/** Synthesised effects and music. Silent until the first user gesture unlocks audio. */
/** Noises that belong to one enemy or boss, by name. Filled in from their files. */
const MORE_SOUNDS = {};

class AudioSystem {
  constructor() { this.ctx = null; this.muted = Storage.get('muted') === '1'; this.musicOff = Storage.get('music') === '0'; }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.wire(new AC()); } catch (e) { return; }
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
  }
  /** Everything passes through one gentle limiter, so a busy moment never crackles. */
  wire(ctx) {
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -16; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.15;
    const out = ctx.createGain(); out.gain.value = 0.8;
    limit.connect(out).connect(ctx.destination);
    this.effects = ctx.createGain(); this.effects.gain.value = 2.2; this.effects.connect(limit);
    this.band = ctx.createGain(); this.band.gain.value = 0; this.band.connect(limit);
    this.music = new Music(ctx, this.band);
    this.ctx = ctx;
  }
  toggle() { this.muted = !this.muted; Storage.set('muted', this.muted ? '1' : '0'); return this.muted; }
  toggleMusic() { this.musicOff = !this.musicOff; Storage.set('music', this.musicOff ? '0' : '1'); return !this.musicOff; }
  /** The page has been hidden or shown again. */
  sleep(hidden) { if (this.ctx) hidden ? this.ctx.suspend() : this.ctx.resume(); }

  /** Called many times a second: choose the right music for what is going on, and keep it topped up. */
  score(game) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const b = game.boss, t = this.ctx.currentTime;
    let name = 'run', heat = clamp((game.tier - 1) / 6, 0, 1), pace = 1 + (game.tier - 1) * 0.014, vol = 0.6;
    if (game.state === 'title' || game.state === 'levels') { name = 'title'; pace = 1; }
    else if (game.state === 'over') { name = 'over'; pace = 1; }
    else if (game.state === 'dying') name = '';
    else if (game.phase === 'victory') name = '';                         // leave room for the fanfare
    else if (game.phase === 'approach') vol = 0.25;                       // it is getting close
    else if (b) { name = b.type.id; heat = b.hurt; pace = 1 + b.k * 0.06 + (b.hurt >= 0.6 ? 0.05 : 0); }
    if (game.state === 'paused') vol *= 0.3;
    if (this.muted || this.musicOff) { name = ''; vol = 0; }
    this.band.gain.setTargetAtTime(vol, t, 0.12);
    this.music.play(name, heat, pace);
    this.music.fill(t + 0.3);
  }

  tone(from, to, dur, type, vol, delay) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + (delay || 0), o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.value = 0; g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.effects);
    o.start(t); o.stop(t + dur + 0.02);
  }
  /** A burst of noise: `high` is where the filter starts, sweeping to `low`. */
  gust(high, low, dur, vol, type = 'bandpass', delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay, n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    n.buffer = this.music.noise; n.loop = true; f.type = type; f.Q.value = 0.9;
    f.frequency.setValueAtTime(high, t); f.frequency.exponentialRampToValueAtTime(low, t + dur);
    g.gain.value = 0; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(g).connect(this.effects); n.start(t); n.stop(t + dur + 0.02);
  }
  /** `x` tells some sounds how: a lane (1 high, 0 middle, -1 low), or a countdown. */
  play(name, x = 0) {
    const T = (...a) => this.tone(...a), N = (...a) => this.gust(...a);
    switch (name) {
      case 'up': T(240, 520, 0.1, 'square', 0.035); break;
      case 'down': T(520, 240, 0.1, 'square', 0.035); break;
      case 'spring': T(260, 920, 0.16, 'triangle', 0.13); T(520, 1500, 0.12, 'square', 0.03, 0.03); break;
      case 'squish': T(420, 130, 0.09, 'sine', 0.16); T(240, 980, 0.17, 'triangle', 0.12, 0.05); break;
      case 'creak': N(1500, 500, 0.12, 0.09, 'bandpass'); T(170, 120, 0.12, 'sawtooth', 0.025); break;
      case 'crumble': N(1800, 160, 0.3, 0.2, 'lowpass'); T(110, 45, 0.18, 'triangle', 0.09); break;
      case 'land': N(700, 200, 0.05, 0.07); T(120, 60, 0.06, 'triangle', 0.09); break;
      case 'die': T(300, 40, 0.45, 'sawtooth', 0.09); T(90, 30, 0.5, 'square', 0.06); break;
      case 'shot': T(330, 150, 0.12, 'square', 0.03); break;
      case 'charge': T(220, 660, 0.4, 'triangle', 0.035); break;
      case 'heavy': T(190, 80, 0.25, 'sawtooth', 0.05); break;
      case 'turn': T(520, 1560, 0.14, 'triangle', 0.08); T(1560, 1560, 0.1, 'square', 0.02, 0.1); break;
      case 'ready': T(1760, 1760, 0.09, 'triangle', 0.14); T(2637, 2637, 0.12, 'triangle', 0.1, 0.05); break;        // about to arrive: switch
      case 'tick': T(x > 1 ? 523 : 1047, x > 1 ? 523 : 1047, 0.1, 'square', 0.05); break;                         // three, two, one
      case 'slash': N(5000, 900, 0.18, 0.16); T(1400, 500, 0.12, 'triangle', 0.03); break;
      case 'fuse': T(900, 1100, 0.06, 'square', 0.045); break;
      case 'boom': N(2600, 70, 0.55, 0.4, 'lowpass'); T(140, 30, 0.4, 'sawtooth', 0.09); T(70, 25, 0.45, 'square', 0.06); break;
      case 'reflect': T(700, 1400, 0.12, 'square', 0.06); T(1050, 2100, 0.16, 'triangle', 0.08, 0.04); break;
      case 'hurt': T(260, 70, 0.22, 'sawtooth', 0.08); break;
      case 'stomp': T(180, 620, 0.14, 'square', 0.06); T(900, 1500, 0.14, 'triangle', 0.08, 0.05); break;
      case 'shave': T(1200, 1700, 0.06, 'triangle', 0.09); break;
      case 'bloom': T(880, 880, 0.08, 'triangle', 0.08); T(1319, 1319, 0.14, 'triangle', 0.08, 0.06); break;
      case 'friend': [523, 659, 784].forEach((f, i) => T(f, f, 0.16, 'triangle', 0.09, 0.5 + i * 0.09)); break;
      case 'rescue': T(200, 900, 0.25, 'sawtooth', 0.06); T(784, 392, 0.4, 'triangle', 0.09, 0.1); break;
      case 'gate': [392, 494, 587, 784].forEach((f, i) => T(f, f, 0.3, 'triangle', 0.08, i * 0.09)); break;
      case 'win': [392, 523, 659, 784, 1047].forEach((f, i) => T(f, f, 0.35, 'square', 0.04, i * 0.11)); break;
      case 'start': T(196, 392, 0.2, 'triangle', 0.09); break;
      default: if (MORE_SOUNDS[name]) MORE_SOUNDS[name](T, N, x);
    }
  }
}

/** localStorage that cannot throw (private windows, blocked storage, file://). */
const Storage = {
  get(k) { try { return localStorage.getItem('crimson-vault.' + k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem('crimson-vault.' + k, v); } catch (e) { /* score just won't persist */ } },
};

/* ============================================================ 10. FONT & UI */

const PAL = {
  void: '#050204', k: '#0d0508', k2: '#1a080e',
  b1: '#2a0a14', b2: '#42101c', c1: '#6a1626', c2: '#8f1f30', c3: '#b93444', p1: '#d8606a', p2: '#f0a0a0',
  g0: '#4a3010', g1: '#7d5518', g2: '#b8842a', g3: '#e8bc4a', g4: '#fff0a8',
  s0: '#241c28', s1: '#3a3440', s2: '#6c6474', s3: '#a8a0ac', s4: '#e8e0e4',
  v1: '#4a2266', v2: '#9458c8', v3: '#dcc0ff',
  t1: '#1e6a70', t2: '#59d8c8', t3: '#d8fff4',
  f0: '#a02860', f1: '#ff78a8', f2: '#ffd0e0',                       // lotus
  rail: '#b46a3c', railHi: '#f0b078', railLo: '#5e2a1c', plank: '#6a1f28', plankLo: '#4c151d', seam: '#c85a54',
  wood: '#4a2c10', wood2: '#2e1a0c', moss: '#54704a', moss2: '#34462f',
  water: '#7a7786', waterLo: '#646172', foam: '#d0dce4', pad: '#58683c', pad2: '#70824a',
  sky: ['#70284e', '#98344e', '#c04c40', '#dc7044'],
};

/**
 * What sets each room apart, in the order of ROOMS. `pal` stands in for those colours of PAL while its terrain is painted: walkways,
 * walls, platforms, water and sky. The bright faces that kill are left alone, so they mean the same everywhere.
 * `ramp` recolours the wall behind, from its shadows to its lights, by as much as `mix`.
 */
const ROOM_LOOKS = [
  { pal: {} },
  { mix: 0.6, ramp: ['#0c0602', '#5a3816', '#e0a050'], pal: {
    rail: '#a8763a', railHi: '#e8c080', railLo: '#4e3014', plank: '#6e4420', plankLo: '#4a2c12', seam: '#a87038', c1: '#4a2c12', c2: '#6e4420', c3: '#8e5c2c', b2: '#2e1a0c',
    wood: '#5a3a18', wood2: '#38220e', moss: '#7a6a3a', moss2: '#4a4024', water: '#5c5044', waterLo: '#4a3e34', sky: ['#5a3018', '#7c4420', '#a4642c', '#cc8c44'] } },
  { mix: 0.88, ramp: ['#04060f', '#28386c', '#a8c0f0'], pal: {
    rail: '#6c7cb8', railHi: '#b8c8f8', railLo: '#2c3468', plank: '#2c3464', plankLo: '#1e2448', seam: '#5a6cb0', c1: '#28305c', c2: '#3a4684', c3: '#5464a8', b2: '#1a2044',
    wood: '#242c50', wood2: '#161c38', moss: '#3c5470', moss2: '#26384c', water: '#4a5a88', waterLo: '#364470', sky: ['#141c44', '#1e2c60', '#30447c', '#4c64a0'] } },
  { mix: 0.8, ramp: ['#040c08', '#2c5c3c', '#b0d890'], pal: {
    rail: '#7a9a48', railHi: '#c8e090', railLo: '#34481c', plank: '#2e5430', plankLo: '#1e3c22', seam: '#6aa05a', c1: '#24482c', c2: '#366c40', c3: '#4e9058', b2: '#18301e',
    wood: '#2e4420', wood2: '#1c2c14', moss: '#6a9a4a', moss2: '#3c6030', water: '#5a8878', waterLo: '#467064', sky: ['#3a6a5a', '#5a9070', '#8ab880', '#c0dc98'] } },
  { mix: 0.9, ramp: ['#071417', '#235052', '#8cbc9c'], pal: {
    rail: '#5cae8c', railHi: '#b8f0c4', railLo: '#235448', plank: '#7a3a28', plankLo: '#54261c', seam: '#b8683c', c1: '#5a2a20', c2: '#7e4030', c3: '#a45c40', b2: '#381812',
    wood: '#5a3428', wood2: '#38201c', moss: '#4c9c70', moss2: '#2c6450', water: '#3c8088', waterLo: '#2c6870', sky: ['#1c3c54', '#28586a', '#467c7c', '#8ca08c'] } },
  { mix: 0.85, ramp: ['#0a0608', '#3a2a1a', '#7c6238'], pal: {
    rail: '#c89838', railHi: '#ffe898', railLo: '#6a4814', plank: '#5e2a72', plankLo: '#421a52', seam: '#a06cb0', c1: '#3c1a48', c2: '#5c2c6c', c3: '#80489a', b2: '#281030',
    wood: '#3c2440', wood2: '#241428', moss: '#8a6a30', moss2: '#5a4420', water: '#6a5a78', waterLo: '#524460', sky: ['#4a2458', '#7c3c6c', '#b86060', '#e8a050'] } },
];
/** Do some painting in the colours of a room. */
function inRoom(room, paint) {
  const pal = ROOM_LOOKS[room].pal, was = {};
  for (const k in pal) { was[k] = PAL[k]; PAL[k] = pal[k]; }
  paint();
  Object.assign(PAL, was);
}

/** 5x7 bitmap font. Two hex digits per row. */
const PixelFont = {
  glyphs: {
    A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1E11111111111E', E: '1F10101E10101F',
    F: '1F10101E101010', G: '0E11101711110F', H: '1111111F111111', I: '0E04040404040E', J: '0702020202120C',
    K: '11121418141211', L: '1010101010101F', M: '111B1515111111', N: '11191915131311', O: '0E11111111110E',
    P: '1E11111E101010', Q: '0E11111115120D', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404',
    U: '1111111111110E', V: '11111111110A04', W: '11111115151B11', X: '11110A040A1111', Y: '11110A04040404',
    Z: '1F01020408101F', 0: '0E11131519110E', 1: '040C040404040E', 2: '0E11010204081F', 3: '1F02040201110E',
    4: '02060A121F0202', 5: '1F101E0101110E', 6: '0608101E11110E', 7: '1F010204080808', 8: '0E11110E11110E',
    9: '0E11110F01020C', '.': '00000000000C0C', ',': '000000000C0408', '!': '04040404040004', '-': '0000001F000000',
    ':': '000C0C000C0C00', '/': '00010204081000', "'": '0C040800000000', '+': '0004041F040400', '%': '18190204081303',
  },
  inks: {
    gold: Array(7).fill(PAL.g3), rose: Array(7).fill(PAL.p1), bone: Array(7).fill(PAL.s4),
    title: [PAL.g4, PAL.g4, PAL.g3, PAL.g3, PAL.g2, PAL.g2, PAL.g1],
  },
  bounds: {},
  bound(ch) {
    if (this.bounds[ch]) return this.bounds[ch];
    const g = this.glyphs[ch];
    if (!g) return (this.bounds[ch] = [0, 2]);
    let bits = 0;
    for (let r = 0; r < 7; r++) bits |= parseInt(g.substr(r * 2, 2), 16);
    let lo = 0, hi = 4;
    while (!(bits & (16 >> lo))) lo++;
    while (!(bits & (16 >> hi))) hi--;
    return (this.bounds[ch] = [lo, hi]);
  },
  draw(canvas, text, ink) {
    let w = 1;
    for (const ch of text) { const [a, b] = this.bound(ch); w += b - a + 2; }
    canvas.width = Math.max(1, w); canvas.height = 9;
    const c = canvas.getContext('2d'), ramp = this.inks[ink] || this.inks.bone;
    for (const pass of [1, 0]) {
      let x = 0;
      for (const ch of text) {
        const [a, b] = this.bound(ch), g = this.glyphs[ch];
        if (g) for (let r = 0; r < 7; r++) {
          const row = parseInt(g.substr(r * 2, 2), 16);
          c.fillStyle = pass ? PAL.b2 : ramp[r];
          for (let i = a; i <= b; i++) if (row & (16 >> i)) c.fillRect(x + i - a + pass, r + pass, 1, 1);
        }
        x += b - a + 2;
      }
    }
  },
};

class UIManager {
  constructor() {
    this.el = id => document.getElementById(id);
    document.querySelectorAll('[data-px]').forEach(e => this.text(e, e.textContent.trim()));
    for (const name of ['OPEN CORRIDOR', ...BOSS_TYPES.map(t => t.name.replace('THE ', '')), 'FLOWER DUEL']) {
      const row = document.createElement('button'), text = document.createElement('span');
      row.type = 'button';
      text.dataset.px = '1'; text.dataset.ink = 'bone';
      row.appendChild(text); this.text(text, name); this.el('level-list').appendChild(row);
    }
    this.noticeTimer = 0;
    this.pips = [];
    // Room for the longest name, so the arrows stay put while stepping through.
    const name = this.el('pick-name');
    let widest = 0;
    for (const who of ROSTER) { this.text(name, label(who)); widest = Math.max(widest, name._canvas.width); }
    name.style.minWidth = `calc(var(--u) * ${widest})`;
  }
  character(who) { this.text('pick-name', label(who)); }
  /** Read out by screen readers. The words on screen are pictures, which they do not announce. */
  say(words) { this.el('say').textContent = words; }
  pace(p) { for (const id of ['speed-label', 'title-speed-label']) this.text(id, `SPEED: ${Math.round(p * 100)}%`); }
  text(target, str) {
    const e = typeof target === 'string' ? this.el(target) : target;
    if (e._text === str) return;
    e._text = str;
    if (!e._canvas) {
      e._canvas = document.createElement('canvas');
      e.textContent = '';
      e.setAttribute('role', 'img');
      e.appendChild(e._canvas);
    }
    e.setAttribute('aria-label', str);
    PixelFont.draw(e._canvas, str, e.dataset.ink);
    const k = +e.dataset.px;
    e._canvas.style.width = `calc(var(--u) * ${e._canvas.width * k})`;
    e._canvas.style.height = `calc(var(--u) * ${e._canvas.height * k})`;
  }
  show(screen) {
    for (const s of ['title', 'levels', 'pause', 'over']) this.el('screen-' + s).hidden = s !== screen;
    const menu = screen === 'title' || screen === 'levels';
    document.documentElement.classList.toggle('playing', screen === 'none');
    this.el('hud').hidden = menu;
    if (menu) this.el('meter').hidden = true;
    this.el(screen === 'none' ? 'game' : 'screen-' + screen).focus({ preventScroll: true });
  }
  metres(m) { return Math.floor(m) + ' M'; }

  hud(game) {
    this.text('hud-distance', this.metres(game.score));
    const pct = game.phase === 'run' || game.encounters.rival ? Math.floor(game.encounters.charge * 50) * 2 : 100;
    if (pct !== this.wasPct) { this.wasPct = pct; this.el('meter-fill').style.width = pct + '%'; }
    this.flowers(game);
    this.dares(game);
    this.party(game.party);
    this.el('meter').hidden = game.phase !== 'run' && game.phase !== 'approach';
    this.text('hud-tier', 'TIER ' + ROMAN[game.tier]);
    const up = game.player.g < 0;
    if (up !== this.wasUp) {
      this.wasUp = up;
      const g = this.el('hud-gravity');
      g.classList.toggle('is-up', up);
      g.setAttribute('aria-label', up ? 'Gravity up' : 'Gravity down');
    }
    const lit = game.phase === 'boss' && game.player.reflecting;
    if (lit !== this.wasLit) { this.wasLit = lit; this.el('reflect-lamp').classList.toggle('lit', lit); }
  }
  /** The streak of risks, and how long there is left to add to it. */
  dares(game) {
    const on = game.dares > 1;
    this.el('dare-row').hidden = !on;
    if (!on) return;
    this.text('dare-label', 'DARING X' + game.daring);
    this.el('dare-fill').style.width = Math.max(0, game.dareLeft) / CONFIG.DARE_TIME * 100 + '%';
  }
  /** The flower meter, for as long as there is anyone left to duel. */
  flowers(game) {
    const n = game.party.rival || game.encounters.rival ? Math.min(CONFIG.FLOWERS, game.encounters.flowers) : -1;
    if (n === this.wasFlowers) return;
    this.wasFlowers = n;
    this.el('flower-row').hidden = n < 0;
    this.el('flower-fill').style.width = Math.max(0, n) / CONFIG.FLOWERS * 100 + '%';
  }
  party({ members, reserve }) {
    const key = members.map(m => ROSTER.indexOf(m.who)).join() + '/' + reserve.map(w => ROSTER.indexOf(w)).join();
    if (key === this.wasParty) return;
    this.wasParty = key;
    // One marker for each place in the party, then a faint one for everybody in reserve.
    const box = this.el('hud-friends'), n = CONFIG.MAX_FRIENDS, all = [...Array.from({ length: n }, (_, i) => members[i] && members[i].who), ...reserve];
    while (box.children.length < all.length) box.appendChild(document.createElement('i'));
    while (box.children.length > all.length) box.lastChild.remove();
    [...box.children].forEach((e, i) => { e.style.background = all[i] ? all[i].color || PAL.g3 : ''; e.classList.toggle('reserve', i >= n); });
    box.setAttribute('aria-label', `Friends: ${members.length} of ${n}${reserve.length ? `, ${reserve.length} in reserve` : ''}`);
  }
  boss(boss) {
    this.el('boss-hud').hidden = !boss;
    this.el('meter').hidden = true;
    if (!boss) return;
    this.text('boss-name', boss.name);
    const box = this.el('boss-pips');
    while (box.children.length < boss.maxHp) box.appendChild(document.createElement('i'));
    while (box.children.length > boss.maxHp) box.lastChild.remove();
    [...box.children].forEach((p, i) => p.classList.toggle('full', i < boss.hp));
    box.setAttribute('aria-label', `Boss health ${boss.hp} of ${boss.maxHp}`);
  }
  notice(main, sub, seconds) {
    this.text('notice-main', main);
    this.text('notice-sub', sub || '');
    this.el('notice').classList.add('show');
    this.say(sub ? `${main}. ${sub}` : main);
    this.noticeTimer = seconds;
  }
  tick(dt) { if (this.noticeTimer > 0 && (this.noticeTimer -= dt) <= 0) this.el('notice').classList.remove('show'); }
  clearNotice() { this.noticeTimer = 0; this.el('notice').classList.remove('show'); }

  best(best) { this.text('title-best', trying ? 'TRYING OUT: ' + trying.name.toUpperCase().replace('-', ' ') : 'BEST ' + this.metres(best)); }
  title(best) { this.best(best); this.show('title'); }
  levels(choice) {
    this.text('level-tier', 'TIER ' + ROMAN[choice.tier]);
    this.text('level-friends', ['NO FRIENDS', '1 FRIEND'][choice.friends] || choice.friends + ' FRIENDS');
    [...this.el('level-list').children].forEach((row, i) => { row.classList.toggle('chosen', i - 1 === choice.boss); row.setAttribute('aria-pressed', i - 1 === choice.boss); });
    const opening = this.el('screen-levels').hidden;
    if (opening) this.show('levels');
    if (opening || choice.boss !== this.wasBoss) this.el('level-list').children[choice.boss + 1].focus({ preventScroll: true });
    else this.say(`${this.el('level-tier')._text}, ${this.el('level-friends')._text}`);
    this.wasBoss = choice.boss;
  }
  over(game, record) {
    this.text('over-cause', record ? 'A NEW BEST!' : DEATH_TEXT[game.cause]);
    this.text('over-distance', this.metres(game.distance));
    this.text('over-bonus', '+' + this.metres(game.stats.bonus));
    this.text('over-total', this.metres(game.score));
    this.text('over-best', game.level ? 'NOT COUNTED' : this.metres(game.best) + (game.runPace < 1 ? ` AT ${Math.round(game.runPace * 100)}%` : ''));
    this.text('over-bosses', String(game.stats.bosses));
    this.text('over-counters', String(game.stats.counters));
    this.show('over');
  }
}

/* ================================================================= 11. ART */

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function R(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); }

const SPRITE_KEY = {
  o: PAL.k, K: PAL.k, h: PAL.t1, H: PAL.t2, w: PAL.s4, k: PAL.void, t: PAL.t3, c: PAL.s3, C: PAL.s4, g: PAL.g3, a: PAL.p2,
  B: PAL.s2, S: PAL.s1, D: PAL.s3, M: PAL.s2, Y: PAL.g3, W: PAL.g4, F: PAL.s4,
  P: PAL.v3, Q: PAL.v2, V: PAL.v1, R: '#ff4a3a', G: PAL.g2, r: PAL.c3, d: PAL.c1,
};

const SHAPES = {
  body: [
    '....ooooo.......', '...ohhhhho......', '..ohHHHHhho.....', '..ohHHwwwwo.....', '..ohHwwkwko.....',
    '..ohHwwkwko.....', '..ohHHwwwwo.....', '...ottttto......', '..oCCCCCCo......', '..oCcCCgCCo.....',
    '..oCcCCgCaao....', '..oCcCCCCaao....', '..occCCCCo......', '..oggggggo......'],
  legs: [
    ['..oBBooBBo......', '..oBBo.oBBo.....', '.oBBo...oBBo....', '.oBo.....oBBo...', 'oBBo......oBBo..', 'ooo........ooo..'],
    ['...oBBBBo.......', '..oBBoBBo.......', '.oBBo.oBBo......', '.oBo...oBo......', '..oo...oBBo.....', '........ooo.....'],
    ['...oBBBBo.......', '...oBBBBo.......', '..oBBoBBo.......', '..oBBooBo.......', '...ooooBBo......', '......oooo......'],
  ],
  air: ['..oBBBBBBo......', '..oBBoBBBBo.....', '...oBBooBBo.....', '....oBBooo......', '.....ooo........', '................'],
  // Heads for the friends; they share the runner's coat and legs.
  thistle: ['....o...o.......', '...oHo.oHo......', '..ohHHoHHho.....', '..ohHHwwwwo.....', '..ohHwwkwko.....', '..ohHwwkwko.....', '..oohHwwwwo.....'],
  ember: ['.....oo.........', '....oHHo.o......', '...ohHHhoHo.....', '..ohHHwwwwo.....', '..ohHwwkwko.....', '..ohHwwkwko.....', '...ohHwwwwo.....'],
  moth: ['..oo......oo....', '...oo.oo.oo.....', '..ooHHHHHoo.....', '.ohHHHwwwwo.....', '.ohHHwwkwko.....', '.ohHHwwkwko.....', '..ohHHwwwwo.....'],
};

const FRIEND_COLOURS = {
  thistle: { h: '#3c6a34', H: '#8cc45c', t: '#e8f0a0', C: '#d8c8a0', c: '#a08c60' },
  ember: { h: '#b8501c', H: '#ffb43c', t: '#ffe890', C: '#8c4a5c', c: '#5c2c40' },
  moth: { h: '#5a3c84', H: '#b490e4', t: '#ecdcff', C: '#5c6c94', c: '#3c4668' },
};

function spriteFrom(rows, swap) {
  const w = Math.max(...rows.map(r => r.length)), cv = makeCanvas(w, rows.length), c = cv.getContext('2d');
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] !== '.') R(c, x, y, 1, 1, (swap && swap[row[x]]) || SPRITE_KEY[row[x]]); });
  return cv;
}
/** Doubles pixel art while keeping its diagonals crisp (the EPX rule), so it matches finer sprites. */
function doubled(rows) {
  const w = Math.max(...rows.map(r => r.length)), at = (x, y) => (rows[y] && rows[y][x]) || '.', out = [];
  rows.forEach((_, y) => {
    let a = '', b = '';
    for (let x = 0; x < w; x++) {
      const p = at(x, y), U = at(x, y - 1), r = at(x + 1, y), l = at(x - 1, y), D = at(x, y + 1);
      a += (l === U && l !== D && U !== r ? U : p) + (U === r && U !== l && r !== D ? r : p);
      b += (D === l && D !== r && l !== U ? l : p) + (r === D && r !== U && D !== l ? D : p);
    }
    out.push(a, b);
  });
  return out;
}
function tinted(src, color) {
  const cv = makeCanvas(src.width, src.height), c = cv.getContext('2d');
  c.drawImage(src, 0, 0);
  c.globalCompositeOperation = 'source-in';
  R(c, 0, 0, cv.width, cv.height, color);
  return cv;
}
function outlined(src, color) {
  const cv = makeCanvas(src.width + 2, src.height + 2), c = cv.getContext('2d'), t = tinted(src, color);
  for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) c.drawImage(t, x, y);
  c.drawImage(src, 1, 1);
  return cv;
}
/** The same character with a bright edge, so that whoever is being played stands out from dark walls. */
function rimmed(img) { const cv = outlined(img, PAL.t2); cv.ax = img.ax + 1; cv.ay = img.ay + 1; return cv; }
/** Draw a character with its feet on the bottom of the collision box. */
function stand(c, img) { c.drawImage(img, -img.ax, -img.ay); }

/** Splits an animated PNG into standalone PNGs, since a canvas only ever draws its first frame. */
async function decodeFrames(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer), SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  const still = async () => { const img = await createImageBitmap(new Blob([bytes])); return [{ img, ms: 100 }]; };
  if (SIG.some((b, i) => bytes[i] !== b)) return still();
  let header = null;
  const shared = [], frames = [];           // shared: palette, transparency and colour chunks
  for (let p = 8; p + 12 <= bytes.length;) {
    const size = view.getUint32(p), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8)), at = p + 8, data = bytes.subarray(at, at + size);
    const f = frames[frames.length - 1];
    if (type === 'IHDR') header = data;
    else if (type === 'fcTL') {
      const u = o => view.getUint32(at + o), num = view.getUint16(at + 20), den = view.getUint16(at + 22) || 100;
      frames.push({ w: u(4), h: u(8), x: u(12), y: u(16), ms: Math.max(10, num / den * 1000), dispose: data[24], blend: data[25], parts: [] });
    }
    else if (type === 'IDAT') { if (f) f.parts.push(data); }
    else if (type === 'fdAT') f.parts.push(data.subarray(4));
    else if (!frames.length && type !== 'acTL') shared.push([type, data]);
    p += size + 12;
  }
  if (!frames.length) return still();

  const chunk = (type, data) => {
    const out = new Uint8Array(data.length + 12), v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    let crc = -1;
    for (let i = 4; i < data.length + 8; i++) { crc ^= out[i]; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0); }
    v.setUint32(data.length + 8, ~crc >>> 0);
    return out;
  };
  const size = new DataView(header.buffer, header.byteOffset), W = size.getUint32(0), H = size.getUint32(4);
  const page = makeCanvas(W, H), c = page.getContext('2d'), out = [];
  for (const f of frames) {
    const head = header.slice(), hv = new DataView(head.buffer);
    hv.setUint32(0, f.w); hv.setUint32(4, f.h);
    const img = await createImageBitmap(new Blob([new Uint8Array(SIG), chunk('IHDR', head), ...shared.map(s => chunk(...s)),
      ...f.parts.map(d => chunk('IDAT', d)), chunk('IEND', new Uint8Array(0))], { type: 'image/png' }));
    const before = f.dispose === 2 ? copyOf(page) : null;
    if (f.blend === 0) c.clearRect(f.x, f.y, f.w, f.h);
    c.drawImage(img, f.x, f.y);
    out.push({ img: copyOf(page), ms: f.ms });
    if (f.dispose === 1) c.clearRect(f.x, f.y, f.w, f.h);
    else if (before) { c.clearRect(0, 0, W, H); c.drawImage(before, 0, 0); }
  }
  return out;
}
function copyOf(src) { const cv = makeCanvas(src.width, src.height); cv.getContext('2d').drawImage(src, 0, 0); return cv; }

/** One character drawn from the shapes above. Answers pose() just like CharacterSprite. */
class BuiltInSprite {
  constructor(torso, colours) {
    const rows = torso.filter((_, i) => i !== 9 && i !== 11);     // a shorter coat, to stand as tall as the image sprites
    const anchor = cv => { cv.ax = 14; cv.ay = cv.height - HH; return cv; };
    const frame = legs => { const img = anchor(spriteFrom(doubled(rows.concat(legs)), colours)); return { img, lit: rimmed(img), white: anchor(tinted(img, '#ffffff')), ghost: anchor(tinted(img, PAL.t1)) }; };
    this.run = SHAPES.legs.map(frame);
    this.air = frame(SHAPES.air);
  }
  pose(run, air, moving = true) { return air ? this.air : this.run[moving ? [0, 1, 2, 1][Math.floor(run) % 4] : 2]; }
}

/** One character drawn from an image file. See CHARACTERS. */
class CharacterSprite {
  static async load(spec) {
    let frames;
    try {
      const res = await fetch(spec.src, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      frames = await decodeFrames(await res.arrayBuffer());
    } catch (e) {
      // Opened straight from disk, the browser won't hand over the bytes: settle for a still picture.
      const img = new Image();
      img.src = spec.src;
      await img.decode();
      frames = [{ img, ms: 100 }];
    }
    return new CharacterSprite(spec, frames);
  }
  constructor(spec, frames) {
    const anchor = cv => { cv.ax = spec.x ?? cv.width >> 1; cv.ay = cv.height - HH; return cv; };
    this.frames = frames.map(f => {
      const img = anchor(copyOf(f.img));
      return { ms: f.ms, img, lit: rimmed(img), white: anchor(tinted(f.img, '#ffffff')), ghost: anchor(tinted(f.img, PAL.t1)) };
    });
    this.length = frames.reduce((n, f) => n + f.ms, 0);
    const nth = n => this.frames[clamp((n || 1) - 1, 0, frames.length - 1)];
    this.air = nth(spec.air); this.idle = nth(spec.idle);
  }
  /** `run` counts 13 px strides; the file's own timing applies at the starting speed. */
  pose(run, air, moving = true) {
    if (air) return this.air;
    if (!moving) return this.idle;
    let ms = run * 13 / CONFIG.SPEED_MIN * 1000 % this.length;
    return this.frames.find(f => (ms -= f.ms) < 0) || this.frames[0];
  }
}

/** Filled pixel disc / ring, one row at a time. */
function disc(c, cx, cy, r, col) {
  for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r - y * y + r * 0.6)); R(c, cx - w, cy + y, w * 2 + 1, 1, col); }
}

/** Each boss, drawn once, by id. Filled in by the files in bosses/. */
const BossArt = {};

class SpriteBank {
  constructor() {
    const S = SHAPES;
    this.builtIn = { runner: new BuiltInSprite(S.body) };
    for (const n in FRIEND_COLOURS) this.builtIn[n] = new BuiltInSprite(S[n].concat(S.body.slice(7)), FRIEND_COLOURS[n]);
    this.lotus = this.makeLotus();
    this.blossom = [0, 1].map(i => this.makeBlossom(i));
    this.words = {};
    for (const e of ENEMIES) if (e.sprites) Object.assign(this, e.sprites());
    this.saw = [0, 1].map(i => this.makeSaw(i));
    this.boss = {};
    for (const id in BossArt) {
      const s = outlined(BossArt[id](), PAL.k);
      this.boss[id] = { img: s, white: tinted(s, '#ffffff') };
    }
    this.custom = new Map();        // filled in as image files arrive; built-in art until then
    for (const who of CHARACTERS) {
      const sets = {};
      this.custom.set(who, sets);
      for (const [set, spec] of [['run', who], ['boss', who.boss]]) {
        if (spec && spec.src) CharacterSprite.load(spec).then(
          s => { sets[set] = s; },
          () => console.warn(`Could not load ${spec.src} for ${who.name}; using other art instead.`));
      }
    }
  }
  /** The sprite for a roster entry, in its boss art while `fighting` if it has any. */
  look(who, fighting) {
    const sets = this.custom.get(who) || {};
    return (fighting ? sets.boss || sets.run : sets.run || sets.boss) || this.builtIn[who.art] || this.builtIn.runner;
  }
  /** A flat water-lily, the same from above and below, so it can be landed on either way up. */
  makeLotus() {
    const cv = makeCanvas(48, 26), c = cv.getContext('2d');
    for (let i = 0; i < 15; i++) {
      const w = Math.round(21 * Math.sqrt(1 - ((i - 7) / 8.4) ** 2));
      R(c, 23 - w, 5 + i, w * 2 + 2, 1, '#ffffff'); R(c, 24 - w, 5 + i, w * 2, 1, i < 3 || i > 11 ? PAL.f2 : PAL.f1);
    }
    for (const x of [6, 15, 24, 33, 42]) { const e = Math.abs(x - 24) >> 2; R(c, x - 3, 4 + e, 6, 17 - e * 2, PAL.f2); R(c, x - 2, 6 + e, 4, 13 - e * 2, PAL.f1); }
    for (const x of [10, 19, 28, 37]) R(c, x, 8, 1, 9, PAL.f0);
    R(c, 20, 1, 8, 4, '#ffffff'); R(c, 20, 21, 8, 4, '#ffffff'); R(c, 18, 10, 12, 6, PAL.g3); R(c, 21, 11, 6, 3, PAL.g4);
    return cv;
  }
  makeBlossom(f) {
    const cv = makeCanvas(21, 21), c = cv.getContext('2d');
    for (let i = 0; i < 8; i++) { const a = (i + f * 0.5) / 8 * Math.PI * 2; R(c, Math.round(10 + Math.cos(a) * 7) - 2, Math.round(10 + Math.sin(a) * 7) - 2, 5, 5, '#ffffff'); }
    disc(c, 10, 10, 5, '#ffffff'); disc(c, 10, 10, 3, PAL.g3); R(c, 8, 8, 3, 3, PAL.g4);
    return cv;
  }
  /** Cached canvas for a floating word. */
  word(text) {
    if (!this.words[text]) PixelFont.draw(this.words[text] = makeCanvas(1, 1), text, 'title');
    return this.words[text];
  }
  makeSaw(f) {
    const cv = makeCanvas(31, 31), c = cv.getContext('2d');
    for (let i = 0; i < 10; i++) {
      const a = (i + f * 0.5) / 10 * Math.PI * 2;
      for (let r = 9; r < 15; r++) { const w = r < 12 ? 4 : 2; R(c, Math.round(15 + Math.cos(a) * r) - (w >> 1), Math.round(15 + Math.sin(a) * r) - (w >> 1), w, w, r > 11 ? PAL.s4 : PAL.s3); }
    }
    disc(c, 15, 15, 9, PAL.s3); disc(c, 15, 15, 8, PAL.s2); disc(c, 15, 15, 5, PAL.c3); R(c, 13, 13, 5, 5, PAL.g3);
    return cv;
  }
}

/** Paints a section's static architecture once, into its own strip. */
const SegmentPainter = {
  spare: [],
  paint(seg) { inRoom(seg.theme, () => this.paintAll(seg)); },
  paintAll(seg) {
    const cv = seg.canvas || this.spare.pop() || makeCanvas(1, 1);
    cv.width = seg.w; cv.height = CONFIG.VIEW_H;   // also clears
    const c = cv.getContext('2d');
    c.save();
    c.translate(-seg.x, 0);
    this.posts(c, seg);
    if (seg.entry) this.arch(c, seg);
    for (const s of seg.saws) if (!s.amp) { R(c, s.x - 1, s.top, 3, s.bot - s.top, PAL.k); for (let y = s.top + 3; y < s.bot; y += 6) R(c, s.x, y, 1, 2, PAL.s2); }
    if (seg.gateX) this.gate(c, seg.gateX, CONFIG.ARENA_CEIL, CONFIG.ARENA_FLOOR);
    for (const m of seg.movers) if (m.kind === 'lift') for (const x of [m.x + 14, m.x + m.w - 17]) {      // the rails a lift runs on
      const top = m.y0 - m.amp - 4, h = m.amp * 2 + m.h + 8;
      R(c, x - 1, top, 5, h, PAL.k); R(c, x, top, 3, h, PAL.s1);
      for (let y = top + 3; y < top + h - 2; y += 5) R(c, x, y, 3, 1, PAL.s2);
      R(c, x - 3, top - 2, 9, 3, PAL.g2); R(c, x - 3, top + h - 1, 9, 3, PAL.g2);
    }
    for (const b of seg.beams) this.chains(c, seg, b);
    this.slabs(c, seg, 1); this.slabs(c, seg, -1);
    for (const b of seg.beams) this.beam(c, b, seg.theme);
    for (const w of seg.walls) this.wall(c, w);
    for (const s of seg.saws) if (s.amp) this.rail(c, s);
    for (const s of seg.spikes) this.spikes(c, s);
    c.restore();
    seg.canvas = cv; seg.dirty = false;
  },
  release(seg) { if (seg.canvas) { if (this.spare.length < 6) this.spare.push(seg.canvas); seg.canvas = null; } },

  /** Slim timber posts tying the lower walkway to the upper one. Dim on purpose. */
  posts(c, seg) {
    const step = 132;
    for (let x = Math.ceil((seg.x - 8) / step) * step; x < seg.x + seg.w; x += step) {
      const f = this.levelAt(seg.floorPieces, x + 3), u = this.levelAt(seg.ceilPieces, x + 3);
      if (f === null || u === null) continue;
      R(c, x, u, 7, f - u, '#1c0c08'); R(c, x + 1, u, 2, f - u, PAL.wood);
      R(c, x - 3, u, 13, 3, PAL.wood); R(c, x - 3, f - 3, 13, 3, PAL.wood); R(c, x - 1, u + 3, 9, 2, PAL.wood2);
    }
  },
  /** The way into another room, standing behind the runner. */
  arch(c, seg) {
    const x = seg.x + DOOR_OFFSET, f = this.levelAt(seg.floorPieces, x), u = this.levelAt(seg.ceilPieces, x);
    if (f === null || u === null) return;
    R(c, x - 17, u, 34, f - u, PAL.k); R(c, x - 15, u, 30, f - u, PAL.wood2); R(c, x - 15, u, 4, f - u, PAL.wood); R(c, x + 11, u, 4, f - u, PAL.wood);
    for (let y = u + 14; y < f - 8; y += 22) { R(c, x - 11, y, 22, 1, PAL.wood); this.stud(c, x, y + 11); }
    for (const y of [u, f - 8]) { R(c, x - 21, y, 42, 8, PAL.k); R(c, x - 20, y + 1, 40, 6, PAL.rail); R(c, x - 20, y + 1, 40, 1, PAL.railHi); }
  },
  stud(c, x, y) { for (let i = -4; i <= 4; i++) { const w = 4 - Math.abs(i); R(c, x - w, y + i, w * 2 + 1, 1, PAL.railLo); } R(c, x - 1, y - 1, 3, 3, PAL.rail); },
  levelAt(pieces, x) { for (const p of pieces) if (x >= p.x && x < p.x + p.w) return p.hole ? null : p.y; return null; },

  /**
   * One walkway: orange rail, red planks, orange rail. Below the lower one lies
   * the lily pond; above the upper one, a mossy ledge and dark timber.
   */
  slabs(c, seg, side) {
    const pieces = side > 0 ? seg.floorPieces : seg.ceilPieces, H = CONFIG.VIEW_H;
    pieces.forEach((p, i) => {
      const at = (off, h) => (side > 0 ? p.y + off : p.y - off - h);
      c.save();
      c.beginPath(); c.rect(p.x, 0, p.w, H); c.clip();
      if (p.hole) {
        if (side > 0) this.pond(c, p, p.y + 16); else this.sky(c, p.x, p.w, 0, p.y - 10);
        c.restore();
        return;
      }
      if (side > 0) this.pond(c, p, p.y + 28); else this.eaves(c, p, p.y - 28);
      R(c, p.x, at(0, 29), p.w, 29, PAL.k);
      R(c, p.x, at(0, 5), p.w, 5, PAL.rail); R(c, p.x, at(0, 1), p.w, 1, PAL.railHi); R(c, p.x, at(4, 1), p.w, 1, PAL.railLo);
      R(c, p.x, at(6, 15), p.w, 15, PAL.plank); R(c, p.x, at(6, 2), p.w, 2, PAL.plankLo);
      for (let x = Math.ceil(p.x / 10) * 10; x < p.x + p.w; x += 10) R(c, x, at(6, 15), 1, 15, PAL.seam);
      R(c, p.x, at(22, 4), p.w, 4, PAL.rail); R(c, p.x, at(22, 1), p.w, 1, PAL.railHi); R(c, p.x, at(26, 2), p.w, 2, PAL.railLo);
      c.restore();
    });
    pieces.forEach((p, i) => {
      if (p.hole) return;
      const at = (off, h) => (side > 0 ? p.y + off : p.y - off - h);
      // Exposed vertical faces: bright on the side you would run into.
      const edge = (x, left, q) => {
        const reach = q.hole ? 28 : side * (q.y - p.y);
        if (reach <= 0) return;
        R(c, left ? x : x - 4, at(0, reach), 4, reach, left ? PAL.p1 : PAL.railLo);
        if (left) R(c, x, at(0, reach), 1, reach, PAL.p2);
        R(c, left ? x : x - 7, at(0, 4), 7, 4, PAL.g3); R(c, left ? x : x - 7, at(0, 1), 7, 1, PAL.g4);
      };
      if (i > 0) edge(p.x, true, pieces[i - 1]);
      if (i < pieces.length - 1) edge(p.x + p.w, false, pieces[i + 1]);
    });
  },

  /** Still lilac water. Its plants sit on a world grid, so they run across sections. */
  pond(c, p, y) {
    const H = CONFIG.VIEW_H;
    R(c, p.x, y, p.w, H - y, PAL.water); R(c, p.x, y, p.w, 8, PAL.waterLo); R(c, p.x, y, p.w, 1, '#8f8c9c');
    for (let k = Math.floor((p.x - 40) / 34); k * 34 < p.x + p.w; k++) {
      const h = (Math.imul(k, 2654435761) >>> 0) / 4294967296, x = k * 34 + Math.floor(h * 14), wy = H - 5 - Math.floor((h * 97) % 1 * 24);
      if (wy < y + 12) continue;
      const pick = Math.floor((h * 31) % 1 * 7);
      if (pick < 2) { this.pad(c, x, wy, 7); this.pad(c, x + 14, wy + 3, 4); if (pick) this.pad(c, x + 9, wy - 6, 3); }
      else if (pick === 2) this.pad(c, x + 4, wy, 7);
      else if (pick === 3 && wy > y + 16) this.rock(c, x, wy);
      else if (pick === 4) { for (const s of [-1, 1]) { R(c, x + 10 + s * 10, wy - 2, 1, 4, PAL.foam); R(c, x + 10 + s * 8 - 1, wy - 3, 3, 1, PAL.foam); R(c, x + 10 + s * 8 - 1, wy + 2, 3, 1, PAL.foam); } }
      else if (pick === 5 && wy > y + 18) this.leaf(c, x + 8, wy);
    }
  },
  pad(c, x, y, r) {
    const h = Math.max(1, r >> 1);
    for (let i = -h; i <= h; i++) { const w = Math.round(r * Math.sqrt(1 - (i / (h + 0.6)) ** 2)); R(c, x - w, y + i, w * 2, 1, i < 0 ? PAL.pad2 : PAL.pad); }
    R(c, x - r, y, r - 1, 1, PAL.water);
  },
  rock(c, x, y) {
    for (let i = 0; i < 11; i++) {
      const w = Math.round(9 * Math.sqrt(1 - ((10 - i) / 11.5) ** 2)) + (i > 7 ? 1 : 0), top = y - 11 + i;
      R(c, x + 10 - w - 1, top, w * 2 + 2, 1, '#3a1c14'); R(c, x + 10 - w, top, w * 2, 1, i < 7 ? '#a89858' : '#6a5c48');
      if (i > 1 && i < 7) R(c, x + 10 - w + 2 + i % 3, top, 5, 1, '#7c8a4c');
    }
    R(c, x - 2, y, 25, 1, PAL.foam);
  },
  leaf(c, x, y) {
    for (let i = 0; i < 15; i++) { const o = Math.round(i * i / 34); R(c, x - o - 1, y - i, 3, 1, '#3a2018'); R(c, x - o, y - i, 1, 1, '#7c9a5c'); if (i < 11) { R(c, x + o, y - i, 3, 1, '#3a2018'); R(c, x + o + 1, y - i, 1, 1, '#5f7a4c'); } }
    R(c, x - 3, y, 7, 1, PAL.foam);
  },

  /** Open air where the upper walkway is missing. */
  sky(c, x, w, y, h) {
    PAL.sky.forEach((col, i) => R(c, x, y + Math.floor(h * i / 4), w, Math.ceil(h / 4) + 1, col));
    for (let k = Math.floor(x / 26); k * 26 < x + w; k++) { const o = (k * 7) % 5; R(c, k * 26, y + h * (0.2 + o * 0.13), 18, 2, PAL.sky[3 - (o % 3)]); }
  },
  eaves(c, p, y) {
    R(c, p.x, 0, p.w, y, '#1e0c08');
    for (let x = Math.floor(p.x / 16) * 16; x < p.x + p.w; x += 16) { R(c, x, 0, 14, y, PAL.wood2); R(c, x + 4 + (x / 16 & 3), 0, 1, y, '#1e0c08'); R(c, x + 11, 0, 1, y, PAL.wood); }
    R(c, p.x, y - 9, p.w, 9, PAL.moss2);
    for (let x = Math.floor(p.x / 9) * 9; x < p.x + p.w; x += 9) { const k = (x / 9) & 3; R(c, x, y - 9 + k, 5, 3, PAL.moss); R(c, x + 5, y - 5 + (k >> 1), 3, 2, '#6a3a2a'); R(c, x + 2, y - 3, 4, 2, k & 1 ? PAL.moss : '#4a2418'); }
    R(c, p.x, y - 10, p.w, 1, PAL.moss);
  },

  /** A solid block: pale leading edge, fluted body, gold capital at the tip. */
  wall(c, s) {
    const { x, y, w, h, side } = s, tip = (off, t) => (side > 0 ? y + off : y + h - off - t);
    R(c, x - 1, y - (side > 0 ? 1 : 0), w + 2, h + 1, PAL.k);
    R(c, x, y, w, h, PAL.c2);
    for (let i = 5; i < w - 3; i += 5) { R(c, x + i, y, 2, h, PAL.c1); R(c, x + i + 2, y, 1, h, PAL.c3); }
    for (let o = 22; o < h - 4; o += 16) { R(c, x, tip(o, 2), w, 2, PAL.b2); R(c, x, tip(o - 1, 1), w, 1, PAL.c3); }
    R(c, x + w - 2, y, 2, h, PAL.b2);
    R(c, x, y, 3, h, PAL.p1); R(c, x, y, 1, h, PAL.p2);
    R(c, x, tip(0, 9), w, 9, PAL.g1); R(c, x, tip(0, 3), w, 3, PAL.g3); R(c, x, tip(0, 1), w, 1, PAL.g4); R(c, x, tip(8, 1), w, 1, PAL.g0);
    for (let i = 2; i < w - 2; i += 4) R(c, x + i, tip(4, 3), 2, 3, PAL.g3);
  },
  /** What holds a beam up: dim chains to the upper walkway, or to the sky beyond it. */
  chains(c, seg, b) {
    for (const x of b.w > 70 ? [b.x + 12, b.x + b.w - 14] : [b.x + (b.w >> 1) - 1]) {
      const top = this.levelAt(seg.ceilPieces, x) || 0;
      R(c, x - 1, top, 4, b.y - top, PAL.k);
      for (let y = top; y < b.y; y += 5) { R(c, x, y, 2, 3, PAL.s1); R(c, x, y, 1, 1, PAL.s2); }
    }
  },
  /** Mid-corridor terrain: railed top and bottom because both are walkable, bright on the fatal end. */
  beam(c, b, room) {
    const { x, y, w, h } = b, thick = h > 22;
    R(c, x - 1, y - 1, w + 2, h + 2, PAL.k);
    R(c, x, y, w, h, thick ? PAL.c1 : PAL.plank);
    if (thick) {
      for (let r = 0, yy = y + 5; yy < y + h - 5; r++, yy += 8) { R(c, x, yy + 7, w, 1, PAL.b2); for (let i = r % 2 ? 6 : 13; i < w; i += 14) R(c, x + i, yy, 1, 7, PAL.b2); R(c, x, yy, w, 1, PAL.c2); }
    } else {
      // Confine decoration to the inset between the two landing rails.
      const cy = y + (h >> 1), span = [18, 24, 26, 16, 20, 22][room] || 16;
      for (let a = x + 8; a + span <= x + w - 4; a += span) {
        if (room === 0) { // fanlights
          for (let i = -5; i <= 5; i++) R(c, a + 6 + i, cy - 2 + Math.floor(i*i/10), 1, 2, PAL.seam);
        } else if (room === 1) { // timber braces and bolts
          for (let i = 0; i < 5; i++) for (const dir of [-1, 1]) R(c, a + 10 + dir * i * 2, cy + i - 2, 3, 1, PAL.seam);
          R(c, a, cy - 1, 2, 2, PAL.railHi);
        } else if (room === 2) {
          disc(c, a + 5, cy, 2, PAL.railHi); disc(c, a + 4, cy - 1, 2, PAL.plank);
          R(c, a + 16, cy, 2, 1, PAL.seam);
        } else if (room === 3) {
          R(c, a, cy, span, 1, PAL.seam);
          for (const d of [-1, 1]) R(c, a + 6 + d * 3, cy + d * 2 - (d > 0 ? 1 : 0), 4, 2, PAL.moss);
        } else if (room === 4) {
          // riveted plate, with a shoot growing through it
          R(c, a, y + 4, 1, h - 8, PAL.b2); R(c, a + 3, cy - 1, 2, 2, PAL.seam); R(c, a + 16, cy - 1, 2, 2, PAL.seam);
          R(c, a + 8, cy, 5, 1, PAL.rail); R(c, a + 7, cy - 1, 2, 1, PAL.rail); R(c, a + 12, cy + 1, 2, 1, PAL.rail);
        } else {
          for (let i = -2; i <= 2; i++) R(c, a + Math.abs(i), cy + i, 9 - 2 * Math.abs(i), 1, PAL.rail);
          R(c, a + 3, cy - 1, 3, 3, PAL.plankLo);
        }
      }
    }
    for (const yy of [y, y + h - 4]) { R(c, x, yy, w, 4, PAL.rail); R(c, x, yy, w, 1, PAL.railHi); R(c, x, yy + 3, w, 1, PAL.railLo); }
    R(c, x, y, 4, h, PAL.p1); R(c, x, y, 1, h, PAL.p2); R(c, x + w - 3, y, 3, h, PAL.railLo);
    for (const cx of [x, x + w - 7]) for (const yy of [y, y + h - 4]) { R(c, cx, yy, 7, 4, PAL.g3); R(c, cx, yy, 7, 1, PAL.g4); }
  },
  /** The slot a sideways blade runs in, with a stop at either end. */
  rail(c, s) {
    const x = Math.round(s.x - s.amp), w = Math.round(s.amp * 2), y = Math.round(s.y);
    R(c, x - 3, y - 2, w + 6, 5, PAL.k); R(c, x, y - 1, w, 1, PAL.s2); R(c, x, y + 1, w, 1, PAL.s0);
    for (let i = 4; i < w; i += 8) R(c, x + i, y - 1, 3, 3, PAL.s1);
    for (const e of [x - 5, x + w]) { R(c, e, y - 5, 6, 11, PAL.k); R(c, e + 1, y - 4, 4, 9, PAL.g2); R(c, e + 1, y - 4, 4, 2, PAL.g4); }
  },
  spikes(c, s) {
    const at = (off, h) => (s.side > 0 ? s.y - off - h : s.y + off), W = CONFIG.SPIKE_W, H = CONFIG.SPIKE_H, half = W >> 1;
    for (let i = 0; i < s.count; i++) {
      const x = s.x + i * W;
      for (let r = 0; r < H; r++) { const w = Math.max(1, Math.round((H - r) * 0.58)); R(c, x + half - Math.ceil(w / 2) + 1, at(r, 1), w, 1, r > H - 4 ? '#ffffff' : r > 4 ? PAL.s4 : PAL.s3); if (w > 2) R(c, x + half + Math.floor(w / 2) - 1, at(r, 1), 2, 1, PAL.s2); }
    }
    R(c, s.x, at(0, 2), s.count * W, 2, PAL.g2);
  },

  /** The boss gate: a timber moon gate wound with flowers, standing behind the runner. */
  gate(c, x, top, floor) {
    const h = floor - top;
    for (const px of [x - 46, x + 30]) {
      R(c, px - 2, top, 20, h, PAL.k); R(c, px, top, 16, h, PAL.wood); R(c, px + 2, top, 3, h, '#6e4420'); R(c, px + 10, top, 2, h, PAL.wood2);
      for (let y = top + 14; y < floor - 6; y += 15) { const o = (y * 5) % 14; R(c, px - 2 + o, y, 8, 5, PAL.moss); R(c, px + o, y - 1, 4, 4, y % 2 ? PAL.f1 : PAL.f2); R(c, px + 1 + o, y, 2, 2, PAL.g3); }
      R(c, px - 4, floor - 7, 24, 7, PAL.railLo); R(c, px - 4, floor - 7, 24, 1, PAL.rail);
    }
    for (let i = 0; i < 28; i++) {
      const open = Math.round(30 * Math.sqrt(1 - Math.pow((28 - i) / 28, 2)));
      R(c, x - 30, top + i, 30 - open, 1, PAL.wood); R(c, x + open, top + i, 30 - open, 1, PAL.wood);
      R(c, x - open - 1, top + i, 2, 1, PAL.g2); R(c, x + open - 1, top + i, 2, 1, PAL.g2);
    }
  },
};

/** Tiled parallax layers. Every tile picks its room from where in the castle it is. */
class Backdrop {
  constructor() {
    this.farW = 256; this.midW = 320;
    this.far = this.paintFar(ROOMS.findIndex(o => o.name === 'OPEN COLONNADE'));      // the only room you can see out of
    this.mid = ROOMS.map((_, i) => this.paintMid(i));
  }
  tile(w) { const cv = makeCanvas(w, CONFIG.VIEW_H); return [cv, cv.getContext('2d')]; }

  /** Sunset in flat, stepped bands of cloud. */
  sunset(c, x, y, w, h, seed) {
    const S = PAL.sky;
    S.forEach((col, i) => R(c, x, y + Math.round(h * i / 4), w, Math.ceil(h / 4), col));
    for (let i = 0; i < w * h / 260; i++) {
      const a = (seed * 13 + i * 37) % 101 / 101, b = (seed * 7 + i * 53) % 97 / 97, len = 6 + (i * 5) % 14, px = Math.floor(a * w), py = Math.floor(b * (h - 3));
      R(c, x + px, y + py, Math.min(len, w - px), 1 + i % 2, S[clamp(Math.floor(b * 4) + (i % 2 ? 1 : -1), 0, 3)]);
    }
  }
  /** A giant fern, still curled up at the tip. `k`: 1 curls to the right, -1 to the left. */
  curl(c, x, base, h, r, k, col, hi, thick = 4) {
    const lean = i => Math.round(Math.sin(i / h * 2.2) * h * 0.07 * -k), X = x + lean(h), Y = base - h, turns = 13;
    for (let i = 0; i < h; i++) { const w = thick + Math.round((1 - i / h) * 2), a = x + lean(i); R(c, a - (w >> 1), base - i, w, 1, col); R(c, a - (w >> 1), base - i, 1, 1, hi); }
    for (let a = 0; a < turns; a += 0.5 / r) {
      const t = a / turns, d = r * (1 - t * 0.92), w = Math.max(2, Math.round(thick * (1 - t * 0.6)));
      const px = Math.round(X + k * r - k * d * Math.cos(a)), py = Math.round(Y - d * Math.sin(a));
      R(c, px - (w >> 1), py - (w >> 1), w, w, col);
      if (Math.sin(a) > 0.3) R(c, px - (w >> 1), py - (w >> 1), 1, 1, hi);
    }
  }
  /** Seen only through the open colonnade: a wide evening, cranes, and ferns as tall as they are. */
  paintFar(room) {
    const [cv, c] = this.tile(this.farW), W = this.farW;
    inRoom(room, () => this.sunset(c, 0, 0, W, 210, room + 3));
    disc(c, 196, 92, 17, '#4a7c80'); disc(c, 196, 92, 15, '#6c9890'); disc(c, 191, 88, 4, '#5c8a88');     // a ringed moon
    for (let i = -27; i <= 27; i++) if (Math.abs(i) > 13) R(c, 196 + i, 92 - Math.round(i * 0.3), 1, 2, '#7ca49a');
    // Two cranes, left where they stood.
    const iron = '#33424c', dim = '#2a3640';
    for (const [x, top, arm] of [[52, 88, 62], [222, 108, -44]]) {
      R(c, x, top, 2, 120, iron); R(c, x + 7, top, 2, 120, iron);
      for (let y = top; y < 206; y += 7) for (let i = 0; i < 7; i++) R(c, x + 1 + i, y + i, 1, 1, dim);
      const from = Math.min(x - Math.sign(arm) * 16, x + arm), w = Math.abs(arm) + 16;
      R(c, from, top - 3, w, 2, iron); R(c, from, top + 3, w, 2, iron);
      for (let i = 0; i < w; i += 6) R(c, from + i, top - 2, 1, 6, dim);
      R(c, x + Math.round(arm * 0.8), top + 4, 1, 26, dim); R(c, x + Math.round(arm * 0.8) - 2, top + 30, 5, 4, iron);
    }
    for (const [x, h, r, k] of [[18, 62, 15, 1], [98, 78, 20, 1], [150, 46, 12, -1], [186, 38, 10, 1], [250, 70, 16, -1]]) this.curl(c, x, 206, h, r, k, '#24504e', '#3a6c62');
    for (let i = 0; i < 22; i++) { const x = i * 47 % W, r = 9 + i * 5 % 8; for (const o of [-W, 0, W]) disc(c, x + o, 190 + i * 3 % 8, r, i % 3 ? '#1e4444' : '#26504a'); }
    R(c, 0, 196, W, 74, '#16302f');
    return cv;
  }

  /** Give a finished picture the room's own range of colours. */
  recolour(cv, room) {
    const { ramp, mix } = ROOM_LOOKS[room];
    if (!ramp) return;
    const c = cv.getContext('2d'), im = c.getImageData(0, 0, cv.width, cv.height), d = im.data;
    const [lo, mid, hi] = ramp.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.min(1, (d[i] * 0.35 + d[i + 1] * 0.5 + d[i + 2] * 0.15) / 190), [a, b, k] = v < 0.4 ? [lo, mid, v / 0.4] : [mid, hi, (v - 0.4) / 0.6];
      for (let j = 0; j < 3; j++) d[i + j] = lerp(d[i + j], lerp(a[j], b[j], k), mix);
    }
    c.putImageData(im, 0, 0);
  }
  /** Things only this room has, in their own colours. Muted, like the rest of the wall. */
  furnish(c, room, W, panel) {
    if (room === 1) {                       // stores: crates and barrels
      const crate = (x, y, n) => { R(c, x, y, n, n, '#2a180a'); R(c, x + 1, y + 1, n - 2, n - 2, '#6a4420'); for (let i = 7; i < n - 2; i += 7) R(c, x + i, y + 1, 1, n - 2, '#3a220e'); R(c, x + 1, y + 1, n - 2, 3, '#8a5c2c'); R(c, x + 1, y + n - 4, n - 2, 3, '#8a5c2c'); };
      const barrel = (x, y) => { R(c, x, y + 2, 22, 26, '#2a180a'); R(c, x + 1, y, 20, 30, '#2a180a'); R(c, x + 2, y + 1, 18, 28, '#74481e'); R(c, x + 6, y + 1, 2, 28, '#8e5e2c'); for (const o of [5, 21]) R(c, x + 1, y + o, 20, 3, '#54504a'); };
      crate(40, 157, 28); crate(72, 163, 22); crate(48, 133, 24); barrel(150, 155); barrel(176, 155); crate(252, 157, 28); crate(262, 131, 26); barrel(294, 155);
    } else if (room === 2) {                // one moon, and stars
      const pane = [[128, 62], [22, 62], [234, 62]];
      if (!panel) {
        disc(c, 158, 92, 15, '#7c90c8'); disc(c, 158, 92, 13, '#c4d2f4'); disc(c, 153, 88, 3, '#a4b4e0'); disc(c, 163, 97, 2, '#a4b4e0');
      }
      for (const [x, y] of pane) for (let i = 0; i < 9; i++) { const X = x + 4 + (i * 23 + x) % 50, Y = y + 4 + (i * 31 + x) % 74; if (Math.hypot(X - 158, Y - 92) > 20) R(c, X, Y, 1 + i % 2, 1 + i % 2, '#a8bcf0'); }
      for (const [x, y] of pane) { for (let i = 12; i < 58; i += 13) R(c, x + i, y, 2, 104, '#080c1c'); for (let j = 14; j < 104; j += 15) R(c, x, y + j, 58, 2, '#080c1c'); }
      for (const [x] of pane) for (let i = 0; i < 6; i++) { c.globalAlpha = 0.1; R(c, x - 6 - i * 3, 170 + i * 16, 58, 16, '#a8c0f0'); c.globalAlpha = 1; }      // moonlight on the wall
    } else if (room === 3) {                // glass from end to end, and what grows behind it
      for (let x = 0; x < W; x += 40) {
        R(c, x, 40, 3, 146, '#12281a'); R(c, x + 3, 40, 1, 146, '#5a8c5c');
        for (let i = 0; i < 40; i++) { const y = 74 - Math.round(24 * Math.sin(i / 40 * Math.PI)); R(c, x + i, y, 1, 3, '#12281a'); R(c, x + i, y + 3, 1, 1, '#5a8c5c'); }
      }
      for (const [x, h, k] of [[20, 92, 1], [104, 70, -1], [178, 100, 1], [262, 78, -1]]) {      // palms
        for (let i = 0; i < h; i++) R(c, x + Math.round(Math.sin(i / h * 2) * 6 * k), 186 - i, 3, 1, i % 6 ? '#3a4a24' : '#54683a');
        const X = x + Math.round(Math.sin(2) * 6 * k), Y = 186 - h;
        for (const [dx, dy] of [[1, -0.5], [-1, -0.5], [1, 0.15], [-1, 0.15], [0.4, -1], [-0.4, -1]]) for (let i = 0; i < 28; i++) { const px = X + dx * i, py = Y + dy * i + i * i * 0.022; R(c, Math.round(px), Math.round(py), 3, 3 + (i % 3), i % 4 ? '#3c7040' : '#5a9450'); }
      }
      for (const [x, col] of [[62, '#a85a78'], [146, '#b8a04c'], [226, '#a85a78'], [304, '#b8a04c']]) { R(c, x, 40, 1, 40, '#3c5c34'); R(c, x - 6, 78, 13, 6, '#5c4028'); for (let i = 0; i < 5; i++) { R(c, x - 8 + i * 4, 82 + (i * 5) % 9, 2, 6, '#4c7c3c'); R(c, x - 8 + i * 4, 88 + (i * 5) % 9, 3, 3, col); } }
    } else if (room === 4) {                // ironwork, and the jungle that is taking it back
      const G = ['#1c4438', '#2a6048', '#3e7e58', '#5a9a68'];
      for (const [x, h, r, k] of [[58, 60, 15, 1], [144, 84, 19, -1], [212, 50, 13, 1], [302, 72, 16, -1]]) this.curl(c, x, 186, h, r, k, G[1], G[3], 5);
      [10, 90, 170, 250].forEach((x, i) => {
        if (i % 2) {                        // a girder tower
          R(c, x - 1, 64, 22, 206, '#160f10');
          for (let y = 68; y < 270; y += 20) for (let j = 0; j < 20; j++) { R(c, x + j, y + j, 2, 2, '#33262a'); R(c, x + 18 - j, y + j, 2, 2, '#3c2c2e'); }
          for (const o of [0, 15]) { R(c, x + o, 64, 5, 206, '#4c3534'); R(c, x + o, 64, 1, 206, '#65493f'); for (let y = 70; y < 270; y += 10) R(c, x + o + 2, y, 1, 2, '#3c1e1a'); }
        } else {                            // a pipe
          R(c, x - 1, 64, 22, 206, '#160f10'); R(c, x, 64, 20, 206, '#443034'); R(c, x + 3, 64, 4, 206, '#584040'); R(c, x + 4, 64, 1, 206, '#6c5450'); R(c, x + 14, 64, 6, 206, '#2e2026');
          for (const y of [88, 142]) { R(c, x - 3, y, 26, 7, '#160f10'); R(c, x - 2, y + 1, 24, 5, '#3a4e4e'); R(c, x - 2, y + 1, 24, 1, '#56706c'); for (let j = 1; j < 24; j += 5) R(c, x - 2 + j, y + 3, 2, 2, '#26383a'); }
        }
        for (let y = 72; y < 190; y++) {    // a creeper winding round it
          const a = y * 0.105 + i * 1.7, X = x + 9 + Math.round(12 * Math.sin(a));
          if (Math.cos(a) < -0.1) continue;
          R(c, X, y, 3, 2, G[2]);
          if (y % 8 === 0) { R(c, X - 4, y - 1, 5, 3, G[3]); R(c, X + 3, y + 1, 5, 3, G[1]); }
        }
      });
      for (let i = 0; i < 26; i++) disc(c, i * 83 % W, 56 + i * 5 % 9, 9 + i * 7 % 10, '#17382f');      // leaves crowding in from above
      for (let i = 0; i < 90; i++) {
        const x = i * 59 % W, y = 50 + i * 29 % 28, n = 3 + i % 3;
        for (let j = 0; j < n; j++) R(c, x + (i % 2 ? j : -j) * 2, y + j, 4, 2, y > 70 ? G[2] : G[i % 5 ? 0 : 1]);
      }
      [[40, 30], [73, 16], [128, 24], [158, 40], [208, 20], [236, 36], [288, 18]].forEach(([x, h], i) => {      // pods, faintly alight
        R(c, x, 64, 1, h + 8, G[2]);
        const col = i % 3 === 1 ? ['#4c3c54', '#64506c'] : ['#2c5c5c', '#407874'];
        disc(c, x, 73 + h, 3, '#143230'); disc(c, x, 73 + h, 2, col[0]); R(c, x - 1, 74 + h, 3, 5, col[0]); R(c, x, 72 + h, 1, 6, col[1]); R(c, x - 3, 68 + h, 7, 2, G[3]);
      });
      for (const [x, k] of [[44, 0], [120, 1], [198, 1], [278, 0]]) {      // broad leaves and shut flowers at the foot
        for (let j = -4; j <= 4; j++) for (let i = 0; i < 17 - Math.abs(j); i++) R(c, Math.round(x + j * i * 0.36), Math.round(186 - i * (1.1 - Math.abs(j) * 0.16)), 2, 2, G[Math.abs(j) % 3 + (i > 11 ? 1 : 0)]);
        R(c, x, 160, 2, 26, G[2]); disc(c, x + 1, 158, 4, k ? '#604560' : '#6a5a44'); R(c, x, 152, 2, 4, k ? '#785878' : '#84714e');
      }
    } else if (room === 5) {                // banners, and a hoard along the wall. Darker than real gold, and never purple: that is what you run on
      for (const x of [62, 142, 222, 302]) {
        R(c, x - 14, 40, 28, 74, '#12080a'); R(c, x - 12, 40, 24, 70, '#3c181c'); R(c, x - 12, 40, 3, 70, '#5c4420'); R(c, x + 9, 40, 3, 70, '#5c4420');
        for (let i = 0; i < 12; i++) R(c, x - 12 + i, 110 + i, 24 - i * 2, 1, '#3c181c');
        for (let i = -9; i <= 9; i++) { const w = 9 - Math.abs(i); R(c, x - (w >> 1), 74 + i, w, 1, '#6e5428'); }
      }
      for (const [x, w, h] of [[20, 58, 24], [108, 40, 15], [180, 66, 28], [270, 46, 18]]) for (let i = 0; i < h; i += 3) {
        const k = Math.round(w * (1 - (i / h) ** 1.6));
        for (let j = 0; j < k; j += 5) R(c, x + (w - k) / 2 + j + (i % 2) * 2, 184 - i, 4, 2, (i + j) % 4 === 0 ? '#84683a' : (i + j) % 3 ? '#5e4822' : '#443214');
      }
    }
  }

  /* ---- wall furniture. All muted: anything bright in this game is worth reacting to ---- */
  shelves(c, x, w) {
    R(c, x, 0, w, 270, '#1c0407');
    for (const y of [60, 98, 136, 174]) { R(c, x, y, w, 1, '#6e2c16'); R(c, x, y + 1, w, 3, '#2c1a0c'); }
  }
  boards(c, x, w) {
    R(c, x, 0, w, 270, '#170908');
    for (let i = 0; i < w - 6; i += 14) {
      R(c, x + i + 1, 0, 12, 270, '#33200e'); R(c, x + i + 1, 0, 2, 270, '#3f2912');
      for (let y = (i * 5) % 11; y < 270; y += 17) { R(c, x + i + 5 + (y % 3), y, 1, 9, '#22140a'); R(c, x + i + 9 - (y % 2), y + 6, 1, 6, '#22140a'); }
      R(c, x + i, 70 + (i * 11) % 40, 14, 2, '#3c1c24');
    }
  }
  pillar(c, x) {
    this.boards(c, x, 20);
    R(c, x, 104, 20, 1, '#8a4018'); R(c, x, 105, 20, 2, '#170504');
    const T = ['#3f2218', '#4c2c20', '#2c140e', '#170504', '#44281a'];
    for (let y = 107; y < 270; y += 5) for (let i = 0; i < 4; i++) R(c, x + i * 5, y, 4, 4, T[(i * 7 + y * 3 + ((y * i) >> 3)) % 5]);
  }
  window(c, x, y, w, h, seed) {
    R(c, x - 5, y - 5, w + 10, h + 10, '#170305');
    this.sunset(c, x, y, w, h, seed);
    R(c, x, y, w, h, 'rgb(30 4 14 / .3)');
    for (let i = 12; i < w; i += 13) R(c, x + i, y, 2, h, '#170305');
    for (let j = 14; j < h; j += 15) { R(c, x, y + j, w, 2, '#170305'); R(c, x, y + j - 1, w, 1, '#7a3418'); }
    R(c, x - 6, y + h + 3, w + 12, 2, '#8a4018');
  }
  /** Box of flowers on the dado. kind 0 white, 1 rose, 2 gold. */
  planter(c, x, w, kind) {
    const y = 178, F = [['#c8bcb4', '#a88890'], ['#a83c54', '#7c2840'], ['#a87c34', '#7c5820']][kind];
    for (let i = 0; i < w; i += 3) R(c, x + i, y - 5 - (i * 5) % 4, 3, 7, i % 2 ? '#3c5434' : '#54683c');
    for (let i = 1; i < w - 4; i += 5) { const o = (i * 7) % 6; R(c, x + i, y - 9 - o, 4, 4, F[0]); R(c, x + i + 1, y - 8 - o, 2, 2, F[1]); }
    R(c, x - 1, y, w + 2, 8, '#4a2a1c'); R(c, x - 1, y, w + 2, 1, '#7a4a30'); R(c, x - 1, y + 7, w + 2, 1, '#2c140e');
  }
  vine(c, x, base, h) {
    for (let i = 0; i < h; i++) { const o = Math.round(Math.sin(i * 0.24) * 3); R(c, x + o, base - i, 2, 1, '#34503c'); if (i % 9 === 4) { R(c, x + o - 5, base - i, 5, 2, '#46643f'); R(c, x + o + 2, base - i - 3, 5, 2, '#34503c'); } }
    R(c, x - 5, base - h - 3, 9, 7, '#34503c'); R(c, x - 3, base - h - 1, 5, 3, '#1c2c24');
  }
  reeds(c, x, base, h) {
    for (let i = 0; i < h; i++) { const o = Math.round(i * i / (h * 6)); R(c, x + o, base - i, 1, 1, '#7a5c28'); if (i > h * 0.62) R(c, x + o - 1 + (i % 2), base - i, 3, 1, '#9a7834'); }
  }
  wisteria(c, x, w) {
    for (let i = 0; i < w; i += 6) { const h = 14 + (i * 13) % 26; for (let j = 0; j < h; j += 3) { const s = Math.max(1, 4 - Math.floor(j / h * 4)); R(c, x + i + (j % 2), 48 + j, s + 1, 2, j % 6 ? '#6c3c60' : '#8a5478'); } R(c, x + i, 44, 7, 5, '#3c5434'); }
  }
  lantern(c, x, y) {
    R(c, x, 0, 1, y, '#3a2016'); R(c, x - 5, y, 11, 2, '#6e4420'); R(c, x - 4, y + 2, 9, 11, '#8a4a20'); R(c, x - 2, y + 3, 5, 9, '#c88838'); R(c, x - 1, y + 5, 3, 5, '#e8c070'); R(c, x - 5, y + 13, 11, 2, '#6e4420'); R(c, x, y + 15, 1, 6, '#7c2840');
  }
  doorway(c, x) {
    const y = 104, w = 38;
    R(c, x - 6, y - 5, w + 12, 170, '#4c2c14'); R(c, x - 6, y - 5, w + 12, 1, '#8a5a28'); R(c, x - 3, y - 2, w + 6, 170, '#170504');
    R(c, x, y, w, 170, '#54240f'); R(c, x + 6, y + 10, w - 12, 170, '#7c3c18'); R(c, x + 13, y + 22, w - 26, 170, '#a8622a');
    R(c, x + w / 2 - 6, y - 12, 12, 8, '#8a6220'); R(c, x + w / 2 - 3, y - 10, 6, 4, '#c0923c');
  }
  /** Mossy ledge and stone foot along the bottom of every wall. */
  dado(c, W) {
    R(c, 0, 186, W, 9, '#2c3c2c');
    for (let x = 0; x < W; x += 8) { const k = (x >> 3) * 5 % 4; R(c, x, 186 + k, 5, 2, '#46603f'); R(c, x + 4, 191 - k, 4, 2, '#542c20'); }
    R(c, 0, 185, W, 1, '#54704a'); R(c, 0, 195, W, 75, '#1a0a0c'); R(c, 0, 195, W, 1, '#42201a');
    for (let x = 0; x < W; x += 20) R(c, x, 196, 1, 74, '#0f0506');
  }

  paintMid(room) {
    const [cv, c] = this.tile(this.midW * 3);
    for (let panel = 0; panel < 3; panel++) {
      c.save();
      c.translate(this.midW * (panel === 2 ? 3 : panel), 0);
      if (panel === 2) c.scale(-1, 1);
      c.drawImage(this.bay(room, panel), 0, 0);
      c.restore();
    }
    return cv;
  }

  bay(room, panel) {
    const [cv, c] = this.tile(this.midW), W = this.midW;
    if (room === 0) {                       // sunset gallery
      this.shelves(c, 0, W);
      this.pillar(c, 0); this.pillar(c, 108); this.boards(c, 128, 44); this.pillar(c, 172); this.boards(c, 290, 30);
      this.window(c, 30, 72, 32, 78, 1); this.window(c, 70, 72, 32, 78, 2); this.window(c, 204, 72, 32, 78, 3); this.window(c, 244, 72, 32, 78, 4);
      this.planter(c, 26, 36, 0); this.vine(c, 92, 178, 46); this.planter(c, 134, 32, 1); this.planter(c, 206, 40, 2); this.reeds(c, 262, 186, 66); this.reeds(c, 270, 186, 48);
    } else if (room === 1) {                // timber passage
      this.boards(c, 0, W);
      for (const x of [20, 126, 232]) this.pillar(c, x);
      for (const x of [66, 172, 278]) { this.lantern(c, x, 86); this.planter(c, x - 14, 28, x % 3); }
      this.reeds(c, 104, 186, 60); this.vine(c, 214, 180, 54);
    } else if (room === 2) {                // chamber of tall windows
      this.shelves(c, 0, W);
      for (const x of [22, 128, 234]) this.window(c, x, 62, 58, 104, x);
      for (const x of [96, 202, 308]) this.boards(c, x - 6, 22);
      this.wisteria(c, 90, 28); this.wisteria(c, 196, 28); this.planter(c, 24, 54, 1); this.planter(c, 132, 50, 0); this.planter(c, 238, 50, 1);
    } else if (room === 3) {                // flower gallery
      this.shelves(c, 0, W);
      this.boards(c, 0, 46); this.pillar(c, 46); this.pillar(c, 206); this.boards(c, 226, 44); this.doorway(c, 116);
      for (const [x, y, k] of [[74, 94, 1], [88, 132, 0], [172, 94, 2], [186, 132, 1], [280, 94, 0], [298, 132, 2]]) { R(c, x, y - 9, 11, 7, '#46603f'); R(c, x + 1, y - 13, 4, 5, ['#c8bcb4', '#a83c54', '#a87c34'][k]); R(c, x + 6, y - 11, 4, 4, ['#c8bcb4', '#a83c54', '#a87c34'][k]); R(c, x, y - 3, 11, 4, '#5c3222'); }
      this.planter(c, 6, 36, 0); this.planter(c, 72, 34, 1); this.planter(c, 168, 32, 2); this.planter(c, 232, 34, 0); this.vine(c, 288, 180, 40);
    } else if (room === 4) {                // open colonnade: evening shows through
      R(c, 0, 0, W, 62, '#1c0407'); R(c, 0, 62, W, 2, '#6e2c16'); R(c, 0, 64, W, 3, '#170305');
    } else {                                // golden court
      this.boards(c, 0, W);
      this.window(c, 34, 74, 45, 76, 9); this.window(c, 194, 74, 45, 76, 11); this.doorway(c, 118);
      this.pillar(c, 0); this.pillar(c, 88); this.pillar(c, 166); this.pillar(c, 252);
      this.lantern(c, 292, 90); for (const x of [44, 204]) this.planter(c, x - 6, 40, 2);
      for (let x = 0; x < W; x += 20) { R(c, x + 3, 60, 14, 1, '#8a6220'); R(c, x + 9, 61, 2, 4, '#6b4713'); R(c, x + 8, 65, 4, 2, '#a87c34'); }
    }
    if (panel === 2) {
      if (room !== 4) this.doorway(c, 112);
      if (room !== 4) for (const x of [50, 246]) this.wisteria(c, x, 36);
    }
    this.dado(c, W);
    this.recolour(cv, room);
    this.furnish(c, room, W, panel);
    if (panel === 1) this.landmark(c, room);
    return cv;
  }

  landmark(c, room) {
    const [dark, mid, light] = ROOM_LOOKS[room].ramp || ['#210d14', '#763224', '#c8683c'];
    c.save();
    c.globalAlpha = 0.72;
    if (room === 3) { // a flowering tree
      R(c, 155, 104, 9, 82, '#392b1b');
      for (const [x,y,r] of [[137,112,22],[182,110,24],[158,90,27],[160,118,20]]) {
        disc(c, x, y, r, '#20462a');
        for (let i = 0; i < 9; i++) disc(c, x + i*13%28 - 14, y + i*7%23 - 10, 3, i%2 ? '#98566a' : '#61844a');
      }
    } else if (room === 4) { // a great cogwheel, seized up long ago, with ferns through it
      for (let a = 0; a < 1440; a++) {
        const t = a * Math.PI / 720, tooth = Math.floor(a / 60) % 2 ? 44 : 38;
        for (let d = 27; d < tooth; d++) R(c, Math.round(140 + d * Math.cos(t)), Math.round(134 + d * Math.sin(t)), 1, 1, d < 29 || d > tooth - 2 ? '#604440' : '#432f32');
        if (a % 240 < 28) for (let d = 8; d < 27; d++) R(c, Math.round(140 + d * Math.cos(t)), Math.round(134 + d * Math.sin(t)), 1, 1, '#432f32');
      }
      disc(c, 140, 134, 9, '#604440'); disc(c, 140, 134, 5, '#2c1816');
      this.curl(c, 122, 186, 74, 17, 1, '#2a6048', '#5a9a68', 5); this.curl(c, 166, 186, 44, 11, -1, '#1c4438', '#3e7e58', 4);
    } else {
      // A rose window, mill wheel, star chart or royal seal.
      const spokes = [12, 8, 5, 0, 0, 4][room];
      disc(c, 160, 118, 43, dark); disc(c, 160, 118, 39, mid); disc(c, 160, 118, 35, dark);
      for (let i = 0; i < spokes; i++) {
        const angle = i * Math.PI * 2 / spokes;
        for (let j = 0; j <= 34; j++) {
          const x = Math.round(160 + j * Math.sin(angle)), y = Math.round(118 - j * Math.cos(angle));
          R(c, x - 1, y - 1, 3, 3, mid);
          if (j === 27) disc(c, x, y, room === 2 ? 2 : 4, room === 1 ? mid : light);
        }
      }
      disc(c, 160, 118, 11, mid); disc(c, 160, 118, 6, dark);
    }
    c.restore();
  }
}

/** Ways for a shot to look other than its own, by name: (view, q, x, y, t). One may return false to leave it as it is. Filled in by the files in rivals/. */
const SKINS = {};

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.art = new SpriteBank();
    this.backdrop = new Backdrop();
    this.calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.shake = 0; this.flash = 0; this.flashColor = '#fff';
    this.owned = new Set();   // segments currently holding a painted strip
    this.resize();
  }

  /** Height is always 270 logical px; width follows the window. World data is untouched. */
  resize() {
    // The body is as big as what can be seen (100dvh in style.css). The root's clientHeight can leave out the strip
    // under a phone's browser bars after they slide away, and window.innerWidth can change when the page is zoomed.
    const page = document.body;
    const cw = Math.max(1, page.clientWidth), ch = Math.max(1, page.clientHeight), H = CONFIG.VIEW_H;
    this.W = clamp(Math.round(H * cw / ch), CONFIG.VIEW_W_MIN, CONFIG.VIEW_W_MAX);
    const scale = Math.min(cw / this.W, ch / H);
    this.S = clamp(Math.round(scale * (window.devicePixelRatio || 1)), 1, 4);
    this.canvas.width = this.W * this.S; this.canvas.height = H * this.S;
    this.canvas.style.width = this.W * scale + 'px'; this.canvas.style.height = H * scale + 'px';
    this.ctx.imageSmoothingEnabled = false;
    const u = Math.max(scale, Math.min(1.9, cw / 250, ch / 190));
    document.documentElement.style.setProperty('--u', u.toFixed(3) + 'px');
    // On a tall screen there is room for the boss's name underneath, clear of the lower walkway.
    document.documentElement.classList.toggle('tall', (ch - H * scale) / 2 > u * 52);
    this.originX = Math.round(this.W * CONFIG.PLAYER_SCREEN);
  }
  /** Round to a real canvas pixel, so everything moves in step without shimmer. */
  snap(v) { return Math.round(v * this.S) / this.S; }
  img(img, x, y) { this.ctx.drawImage(img, this.snap(x), this.snap(y)); }
  rect(x, y, w, h, col) { this.ctx.fillStyle = col; this.ctx.fillRect(this.snap(x), this.snap(y), w, h); }

  /** Distance from player to boss that keeps the boss on screen. */
  bossOffset() { return Math.min(330, this.W - this.originX - 54); }

  layer(img, factor, cam) {
    const off = this.snap(cam * factor), w = img.width;
    for (let i = Math.floor(off / w); i * w - off < this.W; i++) this.ctx.drawImage(img, i * w - off, 0);
  }
  /** The wall behind, changing from one room's to the next's at the doorway between them. */
  walls(world, cam) {
    const c = this.ctx, mid = this.backdrop.mid;
    let from = 0, room = -1;
    const show = to => {
      if (room >= 0 && to > from) { c.save(); c.beginPath(); c.rect(from, 0, to - from, CONFIG.VIEW_H); c.clip(); this.layer(mid[room], 0.45, cam); c.restore(); }
      from = Math.max(from, to);
    };
    for (const s of world.segments) if (s.theme !== room) { show(Math.min(this.W, this.snap(s.x + DOOR_OFFSET - cam))); room = s.theme; }
    show(this.W);
  }

  draw(game, alpha) {
    const c = this.ctx, S = this.S, p = game.player, t = game.clock;
    const px = lerp(p.prevX, p.x, alpha), py = lerp(p.prevY, p.y, alpha);
    const cam = this.snap(px - this.originX);
    this.playerX = px - cam;
    this.cam = cam;
    const amp = this.calm ? 0 : this.shake * 4;
    c.setTransform(S, 0, 0, S, Math.round((Math.random() - 0.5) * amp) * S, Math.round((Math.random() - 0.5) * amp) * S);

    const b = this.backdrop;
    this.layer(b.far, 0.2, cam);
    this.walls(game.world, cam);

    if (game.haunt) game.haunt.type.draw(this, game.haunt, game, t);
    const segs = game.world.segments;
    for (const s of this.owned) if (!segs.includes(s)) { SegmentPainter.release(s); this.owned.delete(s); }
    for (const s of segs) {
      if (s.x > cam + this.W || s.x + s.w < cam) continue;
      if (!s.canvas || s.dirty) { SegmentPainter.paint(s); this.owned.add(s); }
      c.drawImage(s.canvas, s.x - cam, 0);
    }
    for (const s of segs) for (const m of s.movers) if (m.x < cam + this.W + 8 && m.x + m.w > cam - 8) inRoom(s.theme, () => this.platform(m, cam, px, t, s.theme));
    for (const s of segs) {
      if (s.x > cam + this.W + 60 || s.x + s.w < cam - 60) continue;
      for (const h of s.hazards) if (h.kind !== 'spikes' && !(ENEMY_HAZARDS[h.kind] && !ENEMY_HAZARDS[h.kind].draw) && (!h.taken || h.squashed && t - h.squashed < 0.5)) { h.place(px); this.hazard(h, cam, t); }
      if (s.moth) this.lanternMoth(s.moth, cam, px, t);
    }
    if (game.boss) this.boss(game.boss, cam, t, game);
    this.shots(game, cam, alpha, t, true);
    this.friends(game, px - cam);
    if (game.state !== 'dying' && game.state !== 'over') this.player(p, px - cam, py, game);
    this.shots(game, cam, alpha, t, false);
    for (const s of segs) for (const h of s.hazards) { const k = ENEMY_HAZARDS[h.kind]; if (k && k.overlay && !h.taken) { h.place(px); k.overlay(this, h, t); } }
    for (const q of game.particles.pool) {
      if (q.life <= 0) continue;
      const s = q.life < q.max * 0.35 ? Math.max(1, q.size - 1) : q.size;
      this.rect(q.x - cam, q.y, s, s, q.color);
    }
    for (const o of game.popups) { const w = this.art.word(o.text); if (o.life > 0.25 || Math.floor(t * 20) % 2) this.img(w, o.x - cam - w.width / 2, o.y); }
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (this.flash > 0) {
      c.globalAlpha = Math.min(this.calm ? 0.12 : 0.32, Math.ceil(this.flash * 4) / 4 * 0.4);
      R(c, 0, 0, this.canvas.width, this.canvas.height, this.flashColor);
      c.globalAlpha = 1;
    }
  }

  /** Mirror image in the polished walkway and the pond beyond it. */
  reflection(img, x, y, sy, levels, ground) {
    const c = this.ctx, face = ground > 0 ? levels.floor : levels.ceil, away = Math.abs(face - y);
    if (away > 70) return;
    c.save();
    c.globalAlpha = away < HH + 5 ? 0.3 : 0.18;
    c.translate(this.snap(x), this.snap(2 * face - y));
    c.scale(1, -sy);
    stand(c, img);
    c.restore();
  }

  friends(game, x) {
    const c = this.ctx, put = (m, px, sy) => {
      const img = this.art.look(m.who, !!game.boss).pose(m.run || 0, m.air || m.t !== undefined).img;
      c.save(); c.translate(this.snap(px), this.snap(m.y)); c.scale(1, Math.abs(sy) < 0.2 ? 0.2 * m.g : sy); stand(c, img); c.restore();
      return img;
    };
    const party = game.party.members;
    for (let i = party.length - 1; i >= 0; i--) {
      const m = party[i], img = put(m, x - m.back, m.flip);
      if (!m.air) this.reflection(img, x - m.back, m.y, m.g, game.world.levels(game.player.x - m.back), m.g);
    }
    const o = game.party.gone;
    if (o) for (let i = 2; i >= 0; i--) { c.globalAlpha = i ? 0.3 : 1; put(o, x - o.back - i * 9, o.g); c.globalAlpha = 1; }
  }

  /** Lifts, cracked stone and spring pads: everything in the terrain that will not keep still. */
  platform(m, cam, px, t, room) {
    const c = this.ctx, x = m.x - cam, w = m.w;
    if (m.kind === 'bloom') {
      const top = this.snap(m.yAt(px)), cx = this.snap(x + w / 2);
      for (let i = Math.floor(top) + m.h; i < m.root; i++) {
        const stem = cx + Math.round(Math.sin((m.root - i) / 10) * 4);
        R(c, stem - 2, i, 5, 1, PAL.wood); R(c, stem, i, 2, 1, PAL.moss2);
        if ((m.root - i) % 16 === 0) R(c, stem - ((m.root - i) % 32 ? 7 : 0), i, 8, 3, PAL.moss2);
      }
      SegmentPainter.beam(c, { x: this.snap(x), y: top, w, h: m.h }, room);
      return;
    }
    if (m.kind === 'lift') {
      const y = m.yAt(px), up = m.yAt(px + 4) < y;
      c.save(); c.translate(this.snap(x), this.snap(y));
      SegmentPainter.beam(c, { x: 0, y: 0, w, h: m.h }, room);
      for (const ax of [w >> 1, (w >> 1) - 16, (w >> 1) + 16]) for (let i = 0; i < 3; i++) R(c, ax - i, up ? 5 + i : 8 - i, i * 2 + 1, 1, PAL.g4);     // which way it is going
      c.restore();
      return;
    }
    if (ENEMY_MOVERS[m.kind]) return ENEMY_MOVERS[m.kind].draw(this, m, x, px, t);
    if (m.kind === 'crumble') {
      if (m.brokenAt(px)) return;
      const near = px > m.x - HW, far = near ? clamp((px - m.x) / m.hold, 0, 1) : 0, j = near && !this.calm ? Math.round(Math.sin(t * 70) * (0.6 + far)) : 0;
      for (let i = 0, k = 0; i < w; i += 16, k++) {          // loose blocks, further apart as it goes
        const bw = Math.min(16, w - i), dy = near ? Math.round(Math.sin(t * 50 + k * 2) * far * 1.6) : 0;
        this.rect(x + i + j - 1, m.y - 1 + dy, bw + 2, 16, PAL.k);
        this.rect(x + i + j, m.y + dy, bw - 1, 14, k % 2 ? '#8a7674' : '#a08c88');
        this.rect(x + i + j, m.y + dy, bw - 1, 2, '#d0c0b8'); this.rect(x + i + j, m.y + 12 + dy, bw - 1, 2, '#5c484a');
        this.rect(x + i + j + 5, m.y + 2 + dy, 1, 5, PAL.k2); this.rect(x + i + j + 6, m.y + 6 + dy, 3, 1, PAL.k2); this.rect(x + i + j + 9, m.y + 7 + dy, 1, 5, PAL.k2);
      }
      this.rect(x + j, m.y, 3, 14, PAL.p1);                   // the end you would run into
      return;
    }
    const since = t - m.pressed, f = m.facing, low = since < 0.08, tall = since < 0.25 && !low;
    const h = low ? 4 : tall ? 13 : 8 + Math.floor(t * 3 + m.x) % 2, base = f > 0 ? m.y + 6 : m.y, at = (o, k) => (f > 0 ? base - o - k : base + o);
    this.rect(x + 6, at(0, h), 10, h, '#3c5434'); this.rect(x + 9, at(0, h), 3, h, '#7c9a5c');
    this.rect(x - 4, at(h - 3, 6), 30, 6, PAL.k); this.rect(x - 3, at(h - 2, 4), 28, 4, PAL.f1); this.rect(x - 3, at(h + 1, 1), 28, 1, PAL.f2);
    for (const i of [-3, 5, 13, 21]) this.rect(x + i, at(h + 1, 3), 4, 3, PAL.f2);
    this.rect(x + 7, at(h + 2, 2), 8, 2, PAL.g3);
  }

  /** A golden moth a little way ahead, and the way it has come. */
  lanternMoth(q, cam, px, t) {
    if (!q.ys) return;
    const lead = 86, end = q.ys.length - 1, at = x => q.ys[clamp(Math.floor((x - q.x) / 4), 0, end)];
    if (px + lead < q.x - 120 || px > q.x + end * 4) return;
    const mx = Math.max(q.x, px + lead), over = Math.max(0, mx - q.x - end * 4), my = at(mx) - over * 0.9 + Math.sin(t * 6) * 2;
    for (let d = Math.ceil(Math.max(q.x, px + 14) / 13) * 13; d < Math.min(mx - 6, q.x + end * 4); d += 13) this.rect(d - cam - 1, at(d) - 1, 3, 3, Math.floor(t * 8 + d / 13) % 3 ? PAL.g3 : PAL.g4);
    for (const o of q.ys.turns) if (o.x > px - 10 && o.x < mx + 30) {          // switch here
      const ax = o.x - cam, ay = o.y - o.g * 2;
      for (let i = -1; i < 7; i++) this.rect(ax - Math.max(0, i) - 1, ay + o.g * (5 - i), Math.max(0, i) * 2 + 3, 1, PAL.k);
      for (let i = 0; i < 6; i++) this.rect(ax - i, ay + o.g * (5 - i), i * 2 + 1, 1, PAL.t2);
    }
    const x = mx - cam, f = Math.floor(t * 14) % 2;
    this.ctx.globalAlpha = 0.25; this.diamond(x, my, 13 + f, PAL.g3); this.ctx.globalAlpha = 1;
    for (const s of [-1, 1]) { this.rect(x + (s > 0 ? 1 : f ? -7 : -9), my - (f ? 9 : 5), f ? 6 : 8, f ? 8 : 6, PAL.g2); this.rect(x + (s > 0 ? 2 : f ? -6 : -8), my - (f ? 8 : 4), f ? 4 : 6, f ? 5 : 3, PAL.g4); }
    this.rect(x - 1, my - 4, 3, 9, PAL.wood); this.rect(x - 2, my + 3, 5, 5, '#ffffff'); this.rect(x + 2, my - 7, 1, 3, PAL.g1); this.rect(x - 2, my - 7, 1, 3, PAL.g1);
  }

  hazard(h, cam, t) {
    const x = h.cx - cam;
    if (x < -90 - h.amp || x > this.W + 60 + h.amp) return;
    const A = this.art;
    if (h.kind === 'blossom') {
      if (h.value > 1) this.diamond(x, h.cy, 17, PAL.g3);
      this.diamond(x, h.cy, 13 + Math.floor(t * 4) % 2, PAL.g0);
      this.img(A.blossom[Math.floor(t * 5) % 2], x - 10, h.cy - 10 + Math.sin(t * 4 + h.x0) * 1.5);
      return;
    }
    if (h.kind === 'saw') { this.img(A.saw[Math.floor(t * 16) % 2], x - 15, h.cy - 15); return; }
    if (ENEMY_HAZARDS[h.kind]) ENEMY_HAZARDS[h.kind].draw(this, h, x, t);
  }
  /** An enemy drawn straight from its sprite, the right way up for the side it is on. */
  creature(img, h, x, { flip = false, bob = 0 } = {}) {
    const c = this.ctx;
    c.save();
    c.translate(this.snap(x), this.snap(h.cy));
    c.scale(flip ? -1 : 1, h.side < 0 ? -1 : 1);
    c.drawImage(img, -(img.width >> 1), h.side ? Math.round(h.bh / 2) + 1 - img.height - bob : -(img.height >> 1));
    c.restore();
  }

  boss(b, cam, t, game) {
    if (b.duel) return this.rival(b, t);
    const T = b.type;
    if (T.draw && T.draw(this, b, t)) return;
    const art = this.art.boss[b.type.id], img = b.flash > 0 && Math.floor(b.flash * 8) % 2 ? art.white : art.img;
    const c = this.ctx, bx = this.playerX + b.lead, x = bx - img.width / 2, y = b.y - img.height / 2 + (b.type.hover ? 0 : 1);
    if (b.state === 'dead') {
      // Fall apart in horizontal bands.
      const f = clamp(b.time / 1.7, 0, 1);
      for (let r = 0; r < img.height; r += 6) {
        const k = clamp(f * 2.2 - (1 - r / img.height) * 0.9, 0, 1), off = ((r * 37) % 23 - 11) * k * 3;
        if (k >= 1) continue;
        c.drawImage(b.time < 0.5 && Math.floor(t * 20) % 2 ? art.white : art.img, 0, r, img.width, 6, this.snap(x + off), this.snap(y + r + k * k * 70), img.width, 6);
      }
      return;
    }
    if (b.dx < -200) return;
    const jolt = b.flash > 0 ? 3 : b.casting > 0 ? -Math.round(b.casting * 4) : 0;
    if (b.blink > 0) for (const s of [-1, 1]) { c.globalAlpha = 0.35 * b.blink; this.img(img, x + s * b.blink * 26, y); c.globalAlpha = 1; }
    const at = { img, bx, x, y, jolt };             // what a boss needs to draw itself its own way
    if (T.drawUnder) T.drawUnder(this, b, t, at);
    if (T.drawBody) T.drawBody(this, b, t, at); else this.img(img, x + jolt, y);
    if (T.drawOver) T.drawOver(this, b, t, at, game);
  }

  /** Somebody you could have been playing, facing you. Once beaten they are drawn with the friends. */
  rival(b, t) {
    if (b.state === 'dead') return;
    const c = this.ctx, bx = this.playerX + b.lead, air = Math.abs(b.up) < 0.95, up = Math.abs(b.up) < 0.2 ? 0.2 * b.seat : b.up;
    const pose = this.art.look(b.type.who, true).pose(b.stride * 34 / 13, air), white = b.flash > 0 && Math.floor(b.flash * 8) % 2;
    c.save();
    c.translate(this.snap(bx + (b.flash > 0 ? 3 : 0) - Math.round(b.casting * 5)), this.snap(b.y)); c.scale(-1, up);
    stand(c, white ? pose.white : pose.lit);
    c.restore();
  }

  /** Roses and blades. Returns true if it drew this one. */
  trick(q, x, y, t, game) {
    switch (q.kind) {
      case 'rose': {
        if (q.turned) {
          const bob = Math.floor(t * 6) % 2;
          for (const s of [-1, 1]) for (let i = 0; i < 3; i++) this.rect(x - i, y + s * (19 + bob) - s * i, i * 2 + 1, 1, '#ffffff');
          this.img(this.art.lotus, x - 24, y - 13);
        } else {              // the same flame as a hex, but pink, and closed like a bud
          for (let i = 1; i < 7; i++) { const w = 9 - i; this.rect(x + 3 + i * 4, y - w / 2 + Math.sin(t * 16 + i) * 2, 4, w, i > 3 ? PAL.f0 : PAL.f1); }
          this.diamond(x, y, 12, PAL.k); this.diamond(x, y, 11, PAL.f0); this.diamond(x, y - 1, 8, PAL.f1); this.rect(x - 1, y - 8, 2, 15, PAL.f0);
          const look = clamp((game.player.y - y) / 20, -1, 1) * 2; this.rect(x - 5, y - 3 + look, 5, 6, '#ffffff'); this.rect(x - 4, y - 2 + look, 2, 4, PAL.k);
        }
        return true;
      }
      case 'slash': case 'riposte': {
        const gold = q.kind === 'riposte', [a, b, c] = gold ? [PAL.g2, PAL.g3, PAL.g4] : [PAL.t1, PAL.t2, '#ffffff'], h = gold ? 16 : 20;
        for (let i = -h; i <= h; i += 2) { const f = 1 - (i / h) ** 2, w = 2 + f * 8, bx = x - f * 9 + 5; this.rect(bx + 5, y + i, w + 6, 2, a); this.rect(bx, y + i, w, 2, b); this.rect(bx, y + i, 2 + f * 2, 2, c); }
        if (gold) this.diamond(x + 2, y, 5 + Math.floor(t * 12) % 2, PAL.g4);
        return true;
      }
    }
    return false;
  }

  /** Shots behind the runner (depth < 0) are drawn before them, everything else after. */
  shots(game, cam, alpha, t, behind) {
    const b = game.boss, dress = b && b.type.dress || {};      // what this boss makes shared shots look like
    if (!behind && b && b.state === 'attack') for (const s of b.shots) {
      // Telegraph: a sigil that closes in on the muzzle, and its lane marked out.
      const left = s.t - b.time;
      const { warn } = Projectile.KINDS[s.kind];
      if (warn && !s.fired && left <= s.tele) { warn(this, game, left, s.tele, t); continue; }
      if (s.fired || s.move || left > s.tele) continue;
      const f = 1 - left / s.tele, x = this.playerX + b.muzzle, gold = s.kind === 'gold' || s.kind === 'lotus';
      const [hot, dim, mid] = s.echo || s.fall ? [PAL.t2, PAL.t1, PAL.t3] : s.seek && s.kind !== 'rose' ? ['#ff4a3a', PAL.c2, PAL.p2] : s.kind === 'lotus' || s.kind === 'rose' ? [PAL.f1, PAL.f0, PAL.f2] : gold ? [PAL.g3, PAL.g1, PAL.g4] : [PAL.v2, PAL.v1, PAL.v3];
      if (s.fast) {
        const r = Math.round(24 - f * 14), lit = Math.floor(t * 12) % 2 || f > 0.75;
        for (let lx = x - 16; lx > this.originX - 40; lx -= 12) this.rect(lx, flightY(s, (x - lx) / s.speed) - 1, 7, f > 0.75 ? 3 : 2, lit ? hot : dim);
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + t * 3; this.rect(x + Math.cos(a) * r - 1, s.y + Math.sin(a) * r - 1, 3, 3, hot); }
      }
      if (s.seek && s.fast) this.reticle(this.playerX, s.y, b.time >= s.t - s.lock ? 17 : 26 - Math.round(f * 6), hot);
      const core = Math.round(f * (gold ? 8 : 6));
      this.rect(x - core, s.y - core, core * 2, core * 2, mid);
    }
    for (const q of game.projectiles.pool) {
      if (!q.active || q.z < 0 !== behind || Projectile.KINDS[q.kind].body) continue;
      const x = lerp(q.prevX, q.x, alpha) - cam, y = lerp(q.prevY, q.y, alpha);
      if (q.bw < 200 && (x < -50 || x > this.W + 50)) continue;
      if (q.reflected) {
        for (let i = 3; i > 0; i--) this.rect(x - q.vx * 0.014 * i - 3, y - q.vy * 0.014 * i - 3, 7 - i, 7 - i, i > 1 ? PAL.t1 : PAL.t2);
        this.diamond(x, y, 8, PAL.t2); this.diamond(x, y, 5, PAL.t3);
        continue;
      }
      if (q.fast) {         // a charged shot tears a bright streak behind it
        const [a, b2] = q.path.seek ? [PAL.c2, '#ff4a3a'] : q.kind === 'lotus' ? [PAL.f0, PAL.f1] : q.kind === 'gold' ? [PAL.g1, PAL.g3] : [PAL.v1, PAL.v2];
        for (let i = 1; i <= 9; i++) this.rect(x + i * 6, flightY(q.path, Math.max(0, q.age - i * 6 / q.path.speed)) - (i < 5 ? 2 : 1), 6, i < 5 ? 4 : 2, i < 5 ? b2 : a);
      }
      if (q.path.skin && SKINS[q.path.skin](this, q, x, y, t) !== false) continue;
      const own = dress[q.kind] || Projectile.KINDS[q.kind].draw;
      if (own) { own(this, q, x, y, t, game); continue; }
      if (this.trick(q, x, y, t, game)) continue;
      if (q.kind === 'wave') {
        // Splintered stone bursting out of the walkway and rolling along it.
        const up = y > CONFIG.VIEW_H / 2 ? 1 : -1, base = y + up * 13;
        for (let i = 0; i < 5; i++) {
          const tall = [13, 24, 29, 20, 10][i] + (Math.floor(t * 18 + i) % 2) * 3, px = x - 15 + i * 6;
          for (let j = 0; j < tall; j += 2) { const w = Math.max(1, 7 * (1 - j / tall)); this.rect(px + 3 - w / 2 - j * 0.12, up > 0 ? base - j - 2 : base + j, w, 2, j > tall - 7 ? PAL.s4 : i % 2 ? PAL.s2 : PAL.s3); }
        }
        for (let i = 0; i < 6; i++) { const f = (t * 2.6 + i * 0.29) % 1; this.rect(x + 8 + f * 34, base - up * (2 + Math.sin(f * 3.1) * (8 + i * 3)), 3, 3, i % 2 ? PAL.rail : PAL.s2); }
        continue;
      }
      if (q.kind === 'hex') {
        if (q.turned) {        // gold now: a spinning star, ready to be sent back
          const r = 11 + (Math.floor(t * 12) % 2) * 2;
          for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + t * 5; for (let k = 6; k < (i % 2 ? r : r + 7); k += 3) this.rect(x + Math.cos(a) * k - 1.5, y + Math.sin(a) * k - 1.5, 3, 3, i % 2 ? PAL.g2 : PAL.g4); }
          this.diamond(x, y, 9, PAL.g3); this.diamond(x, y, 6, PAL.g4); this.rect(x - 1, y - 1, 3, 3, '#ffffff');
        } else {               // a lantern flame with an eye in it, watching you
          for (let i = 1; i < 7; i++) { const w = 9 - i; this.rect(x + 3 + i * 4, y - w / 2 + Math.sin(t * 16 + i) * 2, 4, w, i > 3 ? PAL.v1 : PAL.v2); }
          this.diamond(x, y, 12, PAL.k); this.diamond(x, y, 11, PAL.v2); this.diamond(x, y, 7, PAL.s4);
          const look = clamp((game.player.y - y) / 20, -1, 1) * 2; this.rect(x - 4, y - 3 + look, 5, 6, '#ff4a3a'); this.rect(x - 3, y - 2 + look, 2, 4, PAL.k);
        }
        continue;
      }
      if (q.kind === 'bolt') {                              // a shard of stained glass, point first
        for (let i = 0; i < 22; i++) { const h = i < 9 ? i * 1.3 : (22 - i) * 0.85; this.rect(x - 11 + i, y - h / 2 - 1, 1, h + 2, PAL.k); this.rect(x - 11 + i, y - h / 2, 1, h, i < 7 ? '#ffffff' : i < 13 ? PAL.p2 : PAL.c3); }
        continue;
      }
      if (q.path.seek) {
        // An eye while it is still following, a closed blade once it has committed.
        const loose = !q.fast && q.x - game.player.x > CONFIG.SEEK_COMMIT, r = 10 + (loose ? Math.floor(t * 12) % 2 : 0);
        for (let i = 1; i < 5; i++) this.rect(x + 6 + i * 5, y - 2 + (Math.floor(t * 14 + i) % 3) - 1, 4, 3, i > 2 ? PAL.c1 : PAL.c3);
        this.diamond(x, y, r + 1, PAL.k); this.diamond(x, y, r, loose ? '#ff4a3a' : PAL.p2); this.diamond(x, y, 5, loose ? PAL.g4 : '#ffffff');
        if (loose) { const look = clamp((game.player.y - y) / 20, -1, 1) * 2; this.rect(x - 3, y - 2 + look, 3, 4, PAL.k); }
        continue;
      }
      if (q.counter === 'stomp') {
        const bob = Math.floor(t * 6) % 2;
        for (let i = 1; i < 4; i++) this.rect(x + 20 + i * 6, y - 1 + (Math.floor(t * 12 + i) % 3) - 1, 3, 2, i > 1 ? PAL.f0 : PAL.f1);
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) this.rect(x - i, y + s * (19 + bob) - s * i, i * 2 + 1, 1, '#ffffff');   // "land here" from either side
        this.img(this.art.lotus, x - 24, y - 13);
      } else if (q.counter) {
        const r = 12 + (Math.floor(t * 10) % 2);
        for (let i = 1; i < 4; i++) this.rect(x + 9 + i * 5, y - 2 + (Math.floor(t * 14 + i) % 3) - 1, 3, 3, i > 1 ? PAL.g1 : PAL.g2);
        this.diamond(x, y, r + 2, PAL.c2); this.diamond(x, y, r, PAL.g3); this.diamond(x, y, 7, PAL.g4); this.rect(x - 1, y - 1, 3, 3, '#ffffff');
      }
    }
  }
  /** Four corners closing on whoever is being aimed at. */
  reticle(x, y, r, col) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { this.rect(x + sx * r - (sx > 0 ? 6 : 0), y + sy * r, 7, 2, col); this.rect(x + sx * r, y + sy * r - (sy > 0 ? 5 : 0), 2, 7, col); }
  }
  diamond(x, y, r, col) { for (let i = -r; i <= r; i++) { const w = r - Math.abs(i); this.rect(x - w, y + i, w * 2 + 1, 1, col); } }

  player(p, x, y, game) {
    if (p.tremble && !this.calm) { x += Math.sin(game.clock * 95) * p.tremble; y += Math.sin(game.clock * 71) * p.tremble * 0.4; }
    const c = this.ctx, look = this.art.look(game.hero, !!game.boss), air = p.surface === 0;
    const f = Math.abs(p.flip) < 0.2 ? 0.2 * (p.g || 1) : p.flip;
    const moving = game.state !== 'play' || game.speed > 1 || air || game.phase === 'boss';
    if (game.rescuing && Math.floor(game.clock * 16) % 2) c.globalAlpha = 0.45;
    const put = (img, px, py, sy) => { c.save(); c.translate(this.snap(px), this.snap(py)); c.scale(1, sy); stand(c, img); c.restore(); };
    const pose = look.pose(p.run, air, moving);
    if (air && p.since < 0.4) for (const i of [5, 2]) { c.globalAlpha = i > 2 ? 0.25 : 0.5; put(pose.ghost, x - i * 4, p.trail[i], f); }
    c.globalAlpha = game.rescuing && Math.floor(game.clock * 16) % 2 ? 0.45 : 1;
    // Scarf: a ribbon that lags behind the head. Only the built-in runner wears it.
    if (look === this.art.builtIn.runner) for (let i = 1; i < 8; i++) {
      const wave = Math.sin(game.clock * 11 - i * 0.9) * 1.6, lag = clamp(p.trail[Math.min(23, i)] - y, -26, 26);
      this.rect(x - 5 - i * 4, y - 9 * f + lag * 0.8 + wave, 4, i > 5 ? 2 : 3, i % 3 === 2 ? PAL.t3 : PAL.t2);
    }
    const flash = p.flash > 0 && Math.floor(p.flash * 8) % 2;
    const img = flash ? pose.white : pose.img;
    const sq = p.squash > 0.5 ? 0.88 : 1;
    put(flash ? img : pose.lit, x, y + (sq < 1 ? p.g : 0), f * sq);
    c.globalAlpha = 1;
    this.reflection(img, x, y, f, game.world.levels(p.x), p.g);
    if (game.rescuing) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + game.clock * 6; this.rect(x + Math.cos(a) * 26 - 1, y + Math.sin(a) * 26 - 1, 3, 3, i % 2 ? PAL.t3 : PAL.g3); }
    if (p.reflecting && (game.phase === 'boss')) {
      const k = p.since / CONFIG.REFLECT_WINDOW, r = 24 + Math.round(k * 6);
      for (let i = -5; i <= 5; i++) { const a = i / 5 * 1.25; this.rect(x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 2, k < 0.6 ? PAL.g4 : PAL.g2); }
    }
  }
}

/* =================================================================== ENEMIES */

/**
 * Every enemy lives in a file of its own in enemies/, loaded before this one. Each file adds one function to
 * CrimsonEnemies. It is given KIT and returns everything there is to know about that enemy. Only `name` is a must:
 *   name       also settles the order they are added in, so it never depends on which file loads first
 *   sizes      { kind: { w, h } } for those that are a plain Enemy: see SectionBuilder.enemy
 *   hazards    { kind: { draw(view, h, x, t), tick(game, h, sprung), overlay(view, h, t), weight } } things that hurt. x is
 *              on screen. Leave out draw if something else draws it. overlay is for a warning drawn over everything.
 *              One that can be landed on has `bounce`, and calls game.onBounce when it is
 *   movers     { kind: { draw(view, m, x, px, t), tick(game, m), path(m, px), weight } } things that are solid
 *   build      { method } added to SectionBuilder, to be called by patterns
 *   rooms      [names] the only rooms it turns up in: see ROOMS. Leave it out for everywhere
 *   patterns   { name: { min, weight(d), build(b), feel } } see PATTERNS and FEEL
 *   obstacle   (b, side) => {} if it will also do as one obstacle among others in a gauntlet
 *   sprites    () => ({ name: canvas }) added to view.art
 *   haunt      { min, every, begin, press, tick, draw } for one that keeps pace with the runner and meddles with the switch
 *              instead of standing in the way: see enemies/undertow.js. The terrain is gentler until it goes
 *   trial      true if it is not in the game yet: it only turns up when the page is opened with ?try= and its name
 *   sounds     { name(T, N, x) } for game.audio.play. T is a tone and N is noise: see AudioSystem
 * `weight`, for a hazard or mover, is how much it stands out when the generator looks for variety.
 * The validator has to agree with the game, so where an enemy is may depend on the runner's x and nothing else.
 * (The copycat is the one exception: CollisionSystem.step works out where it is for each body.)
 */
const ENEMIES = [], ENEMY_HAZARDS = {}, ENEMY_MOVERS = {};

/** Copy `from` into `to`, but never over something that is there already. */
function addNew(to, from, what, who) {
  for (const k in from) {
    if (k in to) throw new Error(`${who}: there is already a ${what} called ${k}`);
    to[k] = from[k];
  }
}
function addEnemy(e) {
  ENEMIES.push(e);
  if (e.haunt) HAUNTS.push(e);
  addNew(Enemy.TYPES, e.sizes, 'size', e.name);
  addNew(ENEMY_HAZARDS, e.hazards, 'hazard', e.name);
  addNew(ENEMY_MOVERS, e.movers, 'mover', e.name);
  addNew(SectionBuilder.prototype, e.build, 'builder method', e.name);
  addNew(PATTERNS, e.patterns, 'pattern', e.name);
  addNew(MORE_SOUNDS, e.sounds, 'sound', e.name);
  if (e.obstacle) OBSTACLES[e.name] = e.obstacle;
  for (const kind in e.hazards) if (e.hazards[kind].weight) DISTINCT.push({ kind, weight: e.hazards[kind].weight, mover: false });
  for (const kind in e.movers) {
    if (e.movers[kind].weight) DISTINCT.push({ kind, weight: e.movers[kind].weight, mover: true });
    if (e.movers[kind].path) MOVER_PATHS[kind] = e.movers[kind].path;
  }
  const homes = e.rooms ? e.rooms.map(room => {
    const i = ROOMS.findIndex(o => o.name === room);
    if (i < 0) throw new Error(`${e.name}: there is no room called ${room}`);
    return i;
  }) : null;
  for (const name of [e.name, ...Object.keys(e.patterns || {})]) HOMES[name] = homes;
  if (e.trial) return;                        // its patterns can be built, but are never chosen
  for (const name in e.patterns) {
    const p = e.patterns[name];
    p.foes = [e.name];
    PATTERN_NAMES.push(name);
    FEEL[name] = p.feel;
  }
}

/* ==================================================================== BOSSES */

/**
 * Every boss has a file of its own in bosses/, which adds one function to CrimsonBosses. It is given KIT and returns the
 * boss's entry in BOSS_TYPES:
 *   id, name, hp, w, h        w and h are what a returned shot has to hit
 *   order                     its place in the level select. The first three are the ones a run may open with
 *   pace, hover, fallback     how spread out its attacks are, how far it bobs (0: it stands on the floor), and the attack it falls back on
 *   odds(b)                   weights for its next attack: see above BOSS_TYPES
 *   finale, tip               true for the one that comes every fourth fight. A hint for the way in
 *   setup(b), begin(b), place(b, game)       when it arrives, as an attack begins, and every tick to say where it is
 *   draw(view, b, t)          draws all of it, and returns true. Or, to change only a part (`at` holds img, bx, x, y and jolt):
 *   drawUnder, drawBody, drawOver            (view, b, t, at, game)
 *   dress                     { kind: (view, q, x, y, t) } its own look for shots that others use too
 * and what goes with it:
 *   moves      { name: m => [...] } added to MOVES
 *   shots      { kind: { w, h, counter, ... } } added to Projectile.KINDS. Besides what is there, a kind may have
 *                draw(view, q, x, y, t, game), warn(view, game, left, tele, t)
 *                sound, sparks, lesson: what is heard, seen and explained as it is let go
 *                tick(q, player, game), fired(game, s), armed(game, q), countered(game), snapped(game, q)
 *                flips: true if it turns gravity over instead of flying, and then happens(game)
 *   sprite     () => canvas
 *   song       see SONGS
 *   sounds     as for an enemy
 *
 * A rival has a file in rivals/, which adds to CrimsonRivals in the same way:
 *   name       as in CHARACTERS
 *   moves      as for a boss: two of them, the first being the one they open with
 *   skins      { name: (view, q, x, y, t) } added to SKINS, for skinned()
 */
function addBoss({ moves, shots, sprite, song, sounds, ...type }) {
  BOSS_TYPES.push(type);
  addNew(MOVES, moves, 'move', type.id);
  addNew(Projectile.KINDS, shots, 'shot', type.id);
  addNew(BossArt, { [type.id]: sprite }, 'boss', type.id);
  addNew(SONGS, { [type.id]: song }, 'song', type.id);
  addNew(MORE_SOUNDS, sounds, 'sound', type.id);
}
function addRival({ name, moves, skins }) {
  addNew(DUELS, { [name]: Object.keys(moves) }, 'rival', name);
  addNew(MOVES, moves, 'move', name);
  addNew(SKINS, skins, 'skin', name);
}

/** What the files in enemies/, bosses/ and rivals/ have to work with. */
const KIT = {
  CONFIG, DT, HW, HH, DEATH, PAL, ARENA_MID, clamp, lerp, CollisionSystem,
  Hazard, Enemy, Blossom, SegmentPainter, R, makeCanvas, disc, spriteFrom, doubled, outlined,
  shot, mover, homing, slash, cut, ECHO, offering, skinned,
};
if (typeof module !== 'undefined' && module.exports) {       // in a browser, index.html has loaded them
  const path = require('path'), fs = require('fs');
  for (const name of ['enemies', 'bosses', 'rivals']) {
    const dir = path.join(__dirname, name);
    for (const file of fs.readdirSync(dir)) if (file.endsWith('.js')) require(path.join(dir, file));
  }
}
const made = list => (list || []).map(make => make(KIT)), byName = (a, b) => (a.name < b.name ? -1 : 1);
made(globalThis.CrimsonEnemies).sort(byName).forEach(addEnemy);
made(globalThis.CrimsonBosses).sort((a, b) => a.order - b.order).forEach(addBoss);
made(globalThis.CrimsonRivals).sort(byName).forEach(addRival);
/** Runs with one enemy and nothing else, starting where it would first turn up. They never set a best. */
const tryOut = name => { trying = ENEMIES.find(e => e.name === name) || null; };
if (typeof location !== 'undefined') tryOut(new URLSearchParams(location.search).get('try'));

/* ================================================================= 12. GAME */

const NULL_UI = new Proxy({}, { get: () => () => {} });

class Game {
  /** view/ui/audio are optional, so the whole game can run headless in tests. */
  constructor({ renderer, ui, audio } = {}) {
    this.view = renderer || null;
    this.ui = ui || NULL_UI;
    this.audio = audio || { play() {}, unlock() {}, toggle() {} };
    this.particles = new ParticleSystem();
    this.projectiles = new ProjectileSystem();
    this.encounters = new EncounterManager();
    this.party = new Party();
    this.validator = new TrajectoryValidator();   // reused by every rescue
    this.planner = new TrajectoryValidator();     // reused by every boss, which plans over many frames
    this.ahead = new TravelEnv();
    this.popups = [];
    this.level = null; this.choice = { boss: -1, tier: 1, friends: 0 };   // see openLevels
    this.taught = {};                             // shot kinds already explained
    this.bests = {};                              // one for each speed: see get best
    this.pace = CONFIG.PACES.find(p => String(p) === Storage.get('speed')) || 1;
    this.hold = 0;                                // countdown left before play carries on
    this.clock = 0; this.acc = 0; this.state = 'title';
    this.hero = ROSTER.find(w => w.name === Storage.get('character')) || ROSTER[0];
    this.ui.character(this.hero); this.ui.pace(this.pace);
    this.begin(World.fresh(this.newSeed()));
    this.ui.title(this.best);
  }
  /** Exercise boss validation once at load, so the first real attack causes no hitch. */
  warmUp() {
    const arena = { floorY: CONFIG.ARENA_FLOOR, ceilY: CONFIG.ARENA_CEIL };
    for (let i = 0; i < BOSS_TYPES.length; i++) { const b = new Boss(i, arena, 290, new RNG(i), this.planner); for (let j = 0; j < 40 && !b.next; j++) b.plan(); }
  }
  newSeed() { return (Math.random() * 4294967296) >>> 0; }

  begin(world, at = 0) {
    this.world = world;
    this.player = new Player(at, world.levels(at).floor - HH);
    this.boss = null; this.haunt = null; this.room = -1; this.chain = 0; this.chainEnd = 0; this.dares = 0; this.dareLeft = 0; this.phase = 'run'; this.speed = 0; this.cause = 0; this.queued = false; this.acc = 0;
    this.rescue = 0; this.rescuing = false; this.hold = 0; this.runPace = this.pace;
    this.stats = { bosses: 0, counters: 0, bonus: 0 };
    this.distance = at / CONFIG.UNITS_PER_M;
    this.tier = Difficulty.tier(at + 1);
    this.encounters.reset(); this.party.reset(this.hero);
    this.projectiles.clear(); this.particles.clear(); this.popups.length = 0;
    this.ui.boss(null);
    this.ui.clearNotice();
  }
  /** What the HUD shows and what "best" compares: metres run plus metres earned by risk. */
  get score() { return this.distance + this.stats.bonus; }

  /** Best score at the slowest speed used in this run. Slower runs keep a record of their own. */
  get bestKey() { return this.runPace < 1 ? 'best-run-' + Math.round(this.runPace * 100) : 'best-run'; }
  get best() { const k = this.bestKey; return k in this.bests ? this.bests[k] : (this.bests[k] = parseInt(Storage.get(k), 10) || 0); }
  set best(v) { this.bests[this.bestKey] = v; Storage.set(this.bestKey, String(v)); }
  /** Step to the next game speed, from the title or the pause menu. */
  nextPace() {
    this.pace = CONFIG.PACES[(CONFIG.PACES.indexOf(this.pace) + 1) % CONFIG.PACES.length];
    Storage.set('speed', String(this.pace));
    this.runPace = this.state === 'paused' ? Math.min(this.runPace, this.pace) : this.pace;
    this.ui.pace(this.pace); this.ui.say(`Speed ${Math.round(this.pace * 100)} percent`);
    if (this.state === 'title') this.ui.best(this.best);
  }

  startRun(seed) {
    if (trying && !this.level) {
      const min = Math.max(0, ...Object.values(trying.patterns || {}).map(p => p.min), trying.haunt ? trying.haunt.min : 0);
      this.level = { boss: -1, tier: Math.min(10, Math.ceil(min * 10) + 2), friends: CONFIG.MAX_FRIENDS };
    }
    const level = this.level, at = level ? Difficulty.startOf(level.tier) : 0;
    this.begin(World.fresh(seed === undefined ? this.newSeed() : seed, at), at);
    if (level) {
      this.encounters.index = level.tier - 1;                  // later bosses are quicker and tougher
      const duel = level.boss === BOSS_TYPES.length;
      for (let i = 0; i < level.friends; i++) this.party.join();
      this.party.members.forEach((m, i) => { m.back = this.party.place(i); });
      if (duel) this.encounters.flowers = CONFIG.FLOWERS;
      else if (level.boss >= 0) { this.encounters.lineup.fix(level.tier - 1, level.boss); this.encounters.charge = 1; }
    }
    this.state = 'play';
    this.ui.show('none');
    this.audio.unlock(); this.audio.play('start');
  }
  /** Back to the title screen, dropping any run in progress. */
  toTitle() {
    this.level = null;
    this.begin(World.fresh(this.newSeed()));
    this.state = 'title';
    this.ui.title(this.best);
  }
  /**
   * Level select, reached with PRACTICE on the title screen, or by typing PROCEED there. `choice` is remembered between
   * visits: boss -1 is the open corridor, and one past the last boss is a duel. Runs started here can be retried but never set a best.
   */
  openLevels() {
    if (this.state !== 'title') return;
    this.state = 'levels';
    this.audio.unlock(); this.audio.play('gate');
    this.ui.levels(this.choice);
  }
  chooseLevel(boss, tier, friends = this.choice.friends) {
    if (this.state !== 'levels') return;
    const n = BOSS_TYPES.length + 2;
    this.choice = { boss: (boss + 1 + n) % n - 1, tier: clamp(tier, 1, 10), friends: clamp(friends, 0, CONFIG.MAX_FRIENDS) };
    this.audio.play('shave');
    this.ui.levels(this.choice);
  }
  startLevel() {
    if (this.state !== 'levels') return;
    this.level = { ...this.choice };
    this.startRun();
  }
  pause() { if (this.state === 'play') { this.state = 'paused'; this.ui.show('pause'); } }
  resume() { if (this.state === 'paused') { this.state = 'play'; this.queued = false; this.hold = CONFIG.RESUME_TIME; this.count = 0; this.ui.show('none'); } }

  /** Title screen only: step through the roster. */
  pick(step) {
    if (this.state !== 'title') return;
    this.hero = ROSTER[(ROSTER.indexOf(this.hero) + step + ROSTER.length) % ROSTER.length];
    this.party.reset(this.hero);
    Storage.set('character', this.hero.name);
    this.ui.character(this.hero); this.ui.say(label(this.hero));
  }

  /** The one action: SPACE / UP / tap. `strong` is false for a stray tap on a menu backdrop. */
  action(strong) {
    this.audio.unlock();
    if (this.state === 'title') this.startRun();
    else if (this.state === 'play') this.queued = this.hold <= 0;
    else if (this.state === 'paused') this.resume();
    else if (this.state === 'over' && strong) this.startRun();
  }

  /* ---- events raised by the subsystems ---- */
  kick(shake, flash, color) {
    if (!this.view) return;
    this.view.shake = Math.max(this.view.shake, shake);
    if (flash) { this.view.flash = flash; this.view.flashColor = color; }
  }
  popup(text, x, y) {
    if (this.popups.length > 6) this.popups.shift();
    this.popups.push({ text, x, y, life: 0.9 });
  }
  reward(metres, charge, label, x, y) {
    this.stats.bonus += metres;
    if (this.phase === 'run') this.encounters.risk(charge);
    this.popup(`${label}+${metres}`, x, y);
  }
  /** A risk that came off. Returns what to multiply its reward by. Fights neither add to a streak nor end one. */
  dare() {
    if (this.phase !== 'run') return 1;
    this.dares++;
    this.dareLeft = CONFIG.DARE_TIME;
    if (this.dares === 2) this.teach('dare', 'DARING', 'KEEP TAKING RISKS AND EACH IS WORTH MORE');
    if (this.dares % CONFIG.DARE_DAISY === 0) {
      this.addFlowers(1);
      this.popup('+1 DAISY', this.player.x, this.player.y - 43);
      this.audio.play('bloom');
    }
    return this.daring;
  }
  get daring() { return clamp(this.dares, 1, CONFIG.DARE_MOST); }
  tickDares() {
    if (this.phase === 'run' && !this.rescuing && this.dares && (this.dareLeft -= DT) <= 0) this.dares = 0;
  }
  onShave(x, y) {
    if (this.rescuing) return;
    const k = this.dare();
    this.reward(CONFIG.SHAVE_BONUS * k, CONFIG.SHAVE_CHARGE, k > 1 ? `CLOSE X${k} ` : 'CLOSE ', this.player.x, this.player.y - 30);
    this.audio.play('shave');
    this.particles.burst((x + this.player.x) / 2, (y + this.player.y) / 2, 8, 110, [PAL.g4, PAL.t3], 0.25, 2, 0);
  }
  /** Daisies call the next rival. With nobody left to duel, they hurry the boss instead. */
  addFlowers(n) {
    const e = this.encounters;
    if (this.phase !== 'run') return;
    if (this.party.rival) e.flowers = Math.min(CONFIG.FLOWERS, e.flowers + n);
    else e.risk(CONFIG.BLOSSOM_CHARGE * n);
  }
  /** An enemy landed on. Several in quick succession are a chain, which earns daisies. */
  onBounce(h) {
    const p = this.player, y = p.y - p.g * 30;
    this.chain = this.clock <= this.chainEnd ? this.chain + 1 : 1;
    this.chainEnd = this.clock + CONFIG.CHAIN_TIME;
    const n = this.chain, paid = n >= CONFIG.CHAIN_FROM;
    this.reward(CONFIG.SHAVE_BONUS * this.dare(), CONFIG.SHAVE_CHARGE, n > 1 ? `CHAIN ${n} ` : 'BOUNCE ', p.x, y);
    this.audio.play('squish');
    this.particles.burst(h.cx, h.cy, 14, 120, [PAL.f1, PAL.f2, '#ffffff'], 0.4, 3, 160);
    if (!paid) return;
    this.addFlowers(1);
    this.popup('+1 DAISY', p.x, y - 13);
    this.teach('chain', 'CHAIN', `FROM ${CONFIG.CHAIN_FROM} IN A ROW, EACH EARNS A DAISY`);
    this.audio.play('bloom');
    this.particles.burst(h.cx, h.cy, 14, 100, ['#ffffff', PAL.g3, PAL.g4], 0.5, 2, 60);
  }
  /** Whether there is anything to be afraid of around a daisy: a trap, an enemy, a wall or a drop. */
  perilous(h) {
    const reach = this.speed * CONFIG.DARE_REACH, from = h.x0 - reach, to = h.x0 + reach;
    const by = o => o.x < to && o.x + o.w > from;
    return this.world.segments.some(s => s.x < to && s.x + s.w > from && (
      s.hazards.some(o => !o.pickup && o.x0 - o.amp < to && o.x0 + o.amp > from) || s.walls.some(by) ||
      s.floorPieces.some(p => p.hole && by(p)) || s.ceilPieces.some(p => p.hole && by(p))));
  }
  onBlossom(h) {
    h.taken = true;
    const value = h.value || 1, k = this.perilous(h) ? this.dare() : 1;      // one over empty ground is a present, not a risk
    this.reward(CONFIG.BLOSSOM_BONUS * value * k, 0, value > 1 ? 'TOLL ' : '', h.cx, h.cy - 10);
    this.addFlowers(value);
    if (this.party.rival) this.teach('daisy', 'DAISY', `${CONFIG.FLOWERS} OF THEM CALL A RIVAL TO A DUEL`);
    this.audio.play('bloom');
    this.particles.burst(h.cx, h.cy, 16, 100, ['#ffffff', PAL.g3, PAL.g4], 0.5, 2, 60);
  }
  startBoss(index) {
    const rival = this.encounters.rival, next = this.party.next;
    this.boss = new Boss(index + (rival ? this.encounters.duels : 0), { floorY: CONFIG.ARENA_FLOOR, ceilY: CONFIG.ARENA_CEIL },
      this.view ? this.view.bossOffset() : 290, new RNG(this.newSeed()), this.planner, rival ? duelType(rival) : this.encounters.lineup.at(index));
    this.boss.playerX = this.player.x; this.boss.past.fill(this.player.y);
    this.ui.boss(this.boss);
    const tip = this.boss.type.tip;              // shown on the way in when a hint later on would hide the action
    this.ui.notice(this.boss.name, rival ? 'WIN THE DUEL TO GET THEM ON YOUR SIDE' : tip || (next ? `BEAT IT TO BRING IN ${label(next)}` : 'BEAT IT FOR A DISTANCE BONUS'), tip ? 2.4 : 1.8);
    this.kick(0.6, 0.5, PAL.g4);
    this.audio.play('gate');
  }
  onBossCharge() {
    this.audio.play('charge');
    if (this.taught.charge) return;
    this.taught.charge = true;
    this.ui.notice('CHARGING', 'A MARKED PATH MEANS A FAST SHOT', 1.9);
  }
  /** Explain something the first time it turns up. */
  teach(key, title, text) {
    if (this.taught[key]) return;
    this.taught[key] = true;
    this.ui.notice(title, text, 2.2);
  }
  onBossFire(s) {
    const kind = Projectile.KINDS[s.kind], { sound } = kind;
    this.audio.play(sound ? sound : s.fast || s.kind !== 'bolt' ? 'heavy' : 'shot', s.move ? Math.sign(Math.round((ARENA_MID - s.move(0).y) / 30)) : 0);
    const lesson = s.skin && s.echo ? ['AIMED SHOT', 'IT GOES WHERE YOU JUST WERE'] : {
      bolt: ['SHARDS', 'GET OUT OF THEIR WAY'], gold: ['GOLD', 'SWITCH GRAVITY JUST AS IT REACHES YOU'], lotus: ['LOTUS', 'FALL ONTO IT AS IT PASSES'],
      seeker: ['HOMING', 'DODGE WHEN IT IS TOO CLOSE TO TURN'], hex: ['HEX', 'IT FOLLOWS YOU. WAIT FOR IT TO TURN GOLD'],
      wave: ['SHOCKWAVE', 'LEAVE THE WALKWAY IT RUNS ALONG'],
      rose: ['ROSE CURSE', 'IT FOLLOWS YOU. WAIT FOR IT TO BLOOM'],
      slash: ['MIRRORED', 'BLADES GO WHERE YOU JUST WERE'], riposte: ['GOLD', 'SWITCH GRAVITY JUST AS IT REACHES YOU'],
    }[s.kind] || kind.lesson;
    if (kind.fired) kind.fired(this, s);
    if (lesson) this.teach(lesson[0] === 'AIMED SHOT' ? 'aimed' : s.kind, lesson[0], lesson[1]);
    if (s.move) return;
    this.particles.burst(this.player.x + this.boss.muzzle, s.y, 8, 70,
      { bolt: [PAL.v2, PAL.v3], gold: [PAL.g3, PAL.g4], lotus: [PAL.f1, PAL.f2], wave: [PAL.s2, PAL.rail] }[s.kind] || kind.sparks || ['#ff4a3a', PAL.p2], 0.3, 2, 0);
  }
  onBossDash() { this.kick(0.35, 0, null); this.audio.play('heavy'); }
  /** A hex has stopped following and turned to gold. */
  onHexTurn(p) {
    this.audio.play('turn');
    const rose = p.kind === 'rose';
    this.particles.burst(p.x, p.y, 14, 100, rose ? [PAL.f1, PAL.f2, '#ffffff'] : [PAL.g3, PAL.g4, '#ffffff'], 0.35, 2, 0);
    if (rose) this.teach('bloom', 'IT BLOOMS', 'FALL ONTO IT AS IT PASSES'); else this.teach('turn', 'NOW IT IS GOLD', 'SWITCH GRAVITY JUST AS IT REACHES YOU');
  }
  /** A shot was sent back, by reflection or by being landed on. */
  onCounter(p, stomped) {
    if (this.boss && p.path.tag) this.boss.done.add(p.path.tag);
    this.stats.counters++;
    if (Projectile.KINDS[p.kind].countered) Projectile.KINDS[p.kind].countered(this);
    this.player.flash = 1;
    this.kick(0.7, 0.35, PAL.g4);
    this.audio.play(stomped ? 'stomp' : 'reflect');
    this.particles.burst(p.x, p.y, 22, 190, stomped ? [PAL.f1, PAL.f2, '#ffffff'] : [PAL.t2, PAL.t3, PAL.g4], 0.4, 3, 0);
  }
  onBossHit(p) {
    const b = this.boss, dead = b.damage(!!Projectile.KINDS[p.kind].body);
    this.particles.burst(p.x, p.y, 26, 170, [PAL.t2, PAL.g3, PAL.p1], 0.6, 3, 260);
    this.kick(1, 0, null);
    this.audio.play('hurt');
    this.ui.boss(b);
    if (!dead) return;
    const duel = b.duel;
    if (!duel) this.stats.bosses++;
    this.clearShots();
    this.phase = 'victory';
    this.encounters.clear(this);
    this.kick(1.6, 0.8, PAL.g4);
    this.audio.play('win');
    if (duel) {                                  // straight from where they stand to behind the player
      const room = !this.party.full, who = label(this.party.join(-b.dx, b.y, b.seat));
      this.ui.notice(`${who} ${room ? 'JOINS YOU' : 'IS ON YOUR SIDE'}`, room ? 'ONE EXTRA LIFE' : 'READY TO STEP IN AFTER A BOSS', 2.2);
      this.audio.play('friend');
      return;
    }
    const back = this.party.revive();
    if (back) { this.ui.notice('VICTORY', `${label(back)} JOINS YOU: ONE EXTRA LIFE`, 2.2); this.audio.play('friend'); return; }
    this.stats.bonus += CONFIG.BOSS_BONUS;
    this.ui.notice('VICTORY', `DISTANCE BONUS: +${CONFIG.BOSS_BONUS} M`, 2.2);
  }
  clearShots() {
    for (const q of this.projectiles.pool) if (q.active && !q.reflected) {
      q.active = false;
      this.particles.burst(q.x, q.y, 10, 90, [PAL.v2, PAL.g3], 0.4, 2, 0);
    }
  }

  /** Something fatal happened. A friend can take the blow; otherwise the run is over. */
  strike(cause) {
    const friend = this.party.spend(this.player);
    if (!friend) return this.die(cause);
    this.rescue = CONFIG.RESCUE_TIME; this.rescuing = true;
    this.shatter(this.speed * CONFIG.RESCUE_TIME);
    this.clearShots();
    if (this.boss) this.boss.interrupt();
    this.kick(1.6, 0.7, PAL.t3);
    this.audio.play('rescue');
    this.particles.burst(this.player.x, this.player.y, 40, 220, [PAL.t2, PAL.t3, PAL.g4], 0.7, 3, 120);
    this.ui.notice('SAVED', `${label(friend.who)} CLEARED THE WAY`, 1.6);
  }
  /** Break everything from the player to `ahead` px in front. */
  shatter(ahead) {
    for (const o of this.world.blast(this.player.x - 24, this.player.x + ahead)) this.particles.burst(o.x, o.y, 14, 60 + o.r * 3, [PAL.c2, PAL.p1, PAL.g3, PAL.s3], 0.7, 4, 420);
  }
  /** Hand control back only where the road ahead can really be survived. */
  tickRescue() {
    this.rescue -= DT;
    if (this.rescue > 0) return;
    const d = Difficulty.at(this.player.x);
    this.ahead.aim = this.player.aim;
    this.ahead.beginAcross(this.world.segments, this.player.x, 1.2, Difficulty.speed);
    if (this.validator.search([Plan.from(this.player)], this.ahead, { gap: this.haunt ? CONFIG.GAP_HAUNTED : 0.25, jitter: Difficulty.jitterTicks(d), pad: CONFIG.HAZARD_PAD, states: 120 }).ok) this.rescuing = false;
    else { this.rescue = 0.1; this.shatter(this.speed * 0.5); }
  }

  die(cause) {
    const p = this.player;
    this.cause = cause; this.state = 'dying'; this.dying = 0.75;
    this.kick(1.8, 0.8, PAL.c3);
    this.audio.play('die');
    this.particles.burst(p.x, p.y, 60, 230, [PAL.t2, PAL.t3, PAL.s4, PAL.c3], 0.8, 4, 420);
    this.record = !this.level && Math.floor(this.score) > this.best;
    if (this.record) { this.best = Math.floor(this.score); }
  }

  /** Close shaves and blossoms, judged on the same surroundings the physics just used. */
  tickRisks(env) {
    this.tickDares();
    const p = this.player, reach = CONFIG.SHAVE_REACH;
    for (let i = 0; i < env.nHazards; i++) {
      const h = env.hazards[i];
      if (h.pickup) { if (!h.taken && CollisionSystem.near(p.x, p.y, h.bx, h.by, h.bw, h.bh, 3)) this.onBlossom(h); }
      else if (!h.shaved && CollisionSystem.near(p.x, p.y, h.bx, h.by, h.bw, h.bh, reach)) { h.shaved = true; this.onShave(h.cx, h.cy); }
    }
    for (let i = 0; i < env.nSolids; i++) {
      const s = env.solids[i];
      if (s.side && !s.shaved && CollisionSystem.near(p.x, p.y, s.x, s.y, s.w, s.h, reach)) { s.shaved = true; this.onShave(s.x, clamp(p.y, s.y, s.y + s.h)); }
    }
  }

  /** Spring pads and cracked stone: what they sound like. */
  tickPlatforms(sprung) {
    const p = this.player;
    for (const s of this.world.segments) for (const m of s.movers) {
      if (m.x > p.x + 260 || m.x + m.w < p.x - 60) continue;
      if (m.spring && sprung && Math.abs(m.x + m.w / 2 - p.x) < 24 && m.facing === p.g) {
        m.pressed = this.clock;
        this.audio.play('spring');
        this.particles.burst(p.x, m.y + 3, 12, 110, [PAL.f1, PAL.f2, '#ffffff'], 0.35, 2, 120);
      }
      if (m.kind !== 'crumble' || m.broken) continue;
      if (!m.creaked && p.x > m.x - HW) { m.creaked = true; this.audio.play('creak'); }
      if (!m.brokenAt(p.x)) continue;
      m.broken = true;
      this.audio.play('crumble');
      for (let i = 0; i < m.w; i += 9) this.particles.add(m.x + i, m.y + 7, (Math.random() - 0.5) * 50, Math.random() * 60 - 30, 0.6, 5, i % 2 ? '#a08c88' : '#6e5a5c', 700);
    }
  }
  /** Whether something at `x0` is about to be met: the moment to explain it. */
  nearing(x0) { return x0 > this.player.x && x0 - this.player.x < this.speed * 1.5; }
  /** Enemies, and the lantern moth: what they sound like, and what they are worth. */
  tickCreatures(sprung) {
    const p = this.player, x = p.x;
    for (const s of this.world.segments) {
      if (s.x > x + 700 || s.x + s.w < x - 200) continue;
      for (const h of s.hazards) { const k = ENEMY_HAZARDS[h.kind]; if (k && k.tick && !h.taken) k.tick(this, h, sprung); }
      for (const m of s.movers) { const k = ENEMY_MOVERS[m.kind]; if (k && k.tick) k.tick(this, m); }
      const q = s.moth, at = q ? Math.floor((x - q.x) / 4) : -1;
      if (!q || q.done) continue;
      if (at < 0 || !q.ys) q.ys = q.ways[p.g > 0 ? 0 : 1] || q.ways[p.g > 0 ? 1 : 0];      // it starts from whichever side they are on
      if (at < 0) continue;
      this.teach('moth', 'LANTERN MOTH', 'SWITCH AT EACH ARROW FOR A REWARD');
      if (this.rescuing) { s.moth = null; continue; }
      if (at < q.ys.length) { q.seen++; if (Math.abs(q.ys[at] - p.y) < 28) q.near++; continue; }
      q.done = true;
      if (q.near < q.seen * 0.6) continue;
      this.reward(CONFIG.BLOSSOM_BONUS, CONFIG.BLOSSOM_CHARGE, 'GUIDED ', x, p.y - 30);
      this.audio.play('bloom');
      this.particles.burst(x + 60, p.y, 22, 120, ['#ffffff', PAL.g3, PAL.g4], 0.6, 2, 60);
    }
  }

  /** One fixed physics step. */
  tick() {
    const p = this.player, w = this.world;
    if (this.queued) {
      this.queued = false;
      if (!this.haunt || !this.haunt.type.press(this, this.haunt)) { p.switchGravity(); this.audio.play(p.g < 0 ? 'up' : 'down'); }
      for (let i = 0; i < 10; i++) this.particles.add(p.x + (i - 5) * 1.6, p.y - p.g * HH, (Math.random() - 0.5) * 60 - 20, -p.g * (20 + Math.random() * 70), 0.32, 2, i % 3 ? PAL.t2 : PAL.t3, 0);
    }
    this.speed = w.speedAt(p.x);
    p.prevX = p.x; p.prevY = p.y;
    const dx = this.speed * DT, nx = p.x + dx;
    w.env.gather(w.segments, p.x, nx);
    const { death, landed, sprung } = p.tick(w.env, this.speed, this.rescuing ? w.levels(nx) : null);
    p.x = nx;
    if (this.phase === 'run' && !this.rescuing) w.gen.habit += (p.g - w.gen.habit) * DT / CONFIG.HABIT_TIME;
    this.distance = p.x / CONFIG.UNITS_PER_M;
    this.tier = Difficulty.tier(p.x);
    if (this.rescuing) this.tickRescue();
    if (death) { this.strike(death); if (this.state !== 'play') return; }
    else this.tickRisks(w.env);
    if (landed) {
      this.audio.play('land');
      for (let i = 0; i < 7; i++) this.particles.add(p.x - 4 + i, p.y + p.g * HH, (Math.random() - 0.7) * 90, -p.g * Math.random() * 45, 0.28, 2, i % 2 ? PAL.rail : PAL.p2, 0);
    }
    this.tickPlatforms(sprung);
    this.tickCreatures(sprung);
    if (this.haunt && !this.haunt.type.tick(this, this.haunt)) { this.haunt = null; p.twist = false; p.tremble = 0; w.gen.haunted = false; this.encounters.nextHaunt(); }
    this.party.update(p, this.speed);
    if (this.projectiles.update(this, dx) && this.phase === 'boss' && !this.rescuing) { this.strike(DEATH.SHOT); if (this.state !== 'play') return; }
    if (this.boss) {
      const b = this.boss;
      b.update(this);
      if (b.duel) ; else if (b.state === 'dead' && Math.random() < 0.12) this.particles.burst(b.x + (Math.random() - 0.5) * 50, b.y + (Math.random() - 0.5) * 70, 10, 120, [PAL.g3, PAL.g4, PAL.c3], 0.5, 4, 100);
      else if (b.state !== 'dead' && Math.random() < 0.15) this.particles.add(b.x + (Math.random() - 0.5) * 34, b.type.hover ? b.y + b.type.h / 2 : b.arena.floorY - 2, -30, -20 * Math.random(), 0.5, 3, b.type.hover ? PAL.f1 : PAL.rail, b.type.hover ? 60 : 0);
    }
    const room = w.visibleRoom(p.x);
    if (this.phase === 'run' && room !== this.room && !this.haunt && !(this.ui.noticeTimer > 0)) { this.room = room; this.ui.notice(ROOMS[room].name, '', 1.5); }
    this.encounters.update(this, dx);
    w.ensure(p.x);
    w.cull(p.x);
  }

  /** Advance by real time. Physics runs in whole ticks; the remainder is interpolated. */
  update(dt) {
    dt = Math.min(dt, CONFIG.MAX_FRAME);
    if (this.state === 'paused') return;
    if (this.state === 'play' && this.hold > 0) {       // three, two, one, after a pause
      const n = Math.ceil(this.hold / CONFIG.RESUME_TIME * 3);
      if (n !== this.count) { this.count = n; this.ui.notice(String(n), 'GET READY', 0.1); this.audio.play('tick', n); }
      this.hold -= dt;
      return;
    }
    if (this.state === 'play') dt *= this.pace;
    this.clock += dt;
    if (this.state === 'play') {
      this.acc += dt;
      while (this.acc >= DT && this.state === 'play') { this.tick(); this.acc -= DT; }
      this.ui.hud(this);
    } else if (this.state === 'dying') {
      this.acc = DT;
      if ((this.dying -= dt) <= 0) { this.state = 'over'; this.ui.clearNotice(); this.ui.boss(null); this.ui.over(this, this.record); }
    } else if (this.state === 'title' || this.state === 'levels') this.player.run += 150 * dt / 13;
    this.particles.update(dt);
    for (const o of this.popups) { o.life -= dt; o.y -= 26 * dt; }
    while (this.popups.length && this.popups[0].life <= 0) this.popups.shift();
    this.ui.tick(dt);
    if (this.view) { this.view.shake = Math.max(0, this.view.shake - dt * 3.5); this.view.flash = Math.max(0, this.view.flash - dt * 2.6); }
  }

  draw() { if (this.view) this.view.draw(this, this.state === 'play' || this.state === 'paused' ? this.acc / DT : 1); }

  resize() {
    if (!this.view) return;
    this.view.resize();
    if (this.boss) this.boss.offset = this.view.bossOffset();   // the attack in progress keeps its muzzle
  }
}

function boot() {
  const ui = new UIManager(), renderer = new Renderer(document.getElementById('game')), audio = new AudioSystem();
  const game = new Game({ renderer, ui, audio }), on = (id, fn) => document.getElementById(id).addEventListener('click', e => {
    const button = e.currentTarget;
    fn();
    // After a mouse or a tap, or in play, the keys belong to the game again. From the keyboard, focus stays put.
    if (document.activeElement === button && (e.detail || game.state === 'play')) game.state === 'play' ? document.getElementById('game').focus() : button.blur();
  });

  const ACTION = new Set(['Space', 'ArrowUp', 'Enter', 'NumpadEnter']);
  const held = new Set(), WORD = 'PROCEED';
  let typed = '';
  /** Keys on the level select. True if this one was used. */
  const levelKey = e => {
    const { boss, tier, friends } = game.choice;
    switch (e.code) {
      case 'ArrowUp': game.chooseLevel(boss - 1, tier); return true;
      case 'ArrowDown': game.chooseLevel(boss + 1, tier); return true;
      case 'ArrowLeft': game.chooseLevel(boss, tier - 1); return true;
      case 'ArrowRight': game.chooseLevel(boss, tier + 1); return true;
      case 'KeyF': if (!e.repeat) game.chooseLevel(boss, tier, (friends + 1) % (CONFIG.MAX_FRIENDS + 1)); return true;
      case 'Escape': if (!e.repeat) game.toTitle(); return true;
      case 'Space': case 'Enter': case 'NumpadEnter': if (e.target instanceof HTMLButtonElement && !e.repeat) return false; if (!e.repeat) { held.add(e.code); game.startLevel(); } return true;
    }
    return false;
  };
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    audio.unlock();
    if (game.state === 'levels' && levelKey(e)) { e.preventDefault(); return; }
    if (game.state !== 'title') typed = '';
    else if (!e.repeat && e.key.length === 1) {
      typed = (typed + e.key.toUpperCase()).slice(-WORD.length);
      if (typed === WORD) { typed = ''; game.openLevels(); return; }
    }
    if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) game.state === 'paused' ? game.resume() : game.pause(); return; }
    if (e.code === 'KeyN') { if (!e.repeat) music(); return; }
    if (e.code === 'KeyM') { if (!e.repeat) mute(); return; }
    if (game.state === 'title' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { e.preventDefault(); game.pick(e.code === 'ArrowLeft' ? -1 : 1); return; }
    if (!ACTION.has(e.code)) return;
    // A button reached with Tab keeps its native Enter/Space behaviour, once per press.
    if (e.target instanceof HTMLButtonElement && e.code !== 'ArrowUp') { if (e.repeat) e.preventDefault(); return; }
    e.preventDefault();
    if (e.repeat || held.has(e.code)) return;       // one press, one switch
    held.add(e.code);
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
    if (enter && game.state === 'play') return;
    if (e.code === 'ArrowUp' && game.state === 'over') return;
    game.action(true);
  });
  window.addEventListener('keyup', e => held.delete(e.code));
  window.addEventListener('blur', () => { held.clear(); game.pause(); });

  window.addEventListener('pointerdown', e => {
    audio.unlock();
    if (game.state !== 'play' || e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    pressed = true;
    game.action(false);
  });
  // Menus wait for a whole tap, so that two fingers can zoom them. `pressed`: this tap was already used in play.
  let pressed = false;
  window.addEventListener('click', e => {
    const used = pressed; pressed = false;
    if (!used && game.state !== 'play' && !e.target.closest('button, .picker, .tools')) game.action(false);
  });
  for (const type of ['touchmove', 'gesturestart', 'dblclick']) document.addEventListener(type, e => { if (game.state === 'play') e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());

  const showMute = () => { for (const id of ['btn-mute', 'btn-title-mute']) { const b = document.getElementById(id); b.classList.toggle('is-off', audio.muted); b.setAttribute('aria-pressed', audio.muted); } };
  const mute = () => { audio.toggle(); showMute(); ui.say(audio.muted ? 'Sound off' : 'Sound on'); };
  showMute();
  const showMusic = () => ui.text('music-label', audio.musicOff ? 'MUSIC: OFF' : 'MUSIC: ON');
  const music = () => { audio.toggleMusic(); showMusic(); };
  showMusic();
  on('btn-music', music);
  on('btn-mute', mute); on('btn-title-mute', mute);
  on('btn-speed', () => game.nextPace()); on('btn-title-speed', () => game.nextPace());
  on('btn-practice', () => game.openLevels()); on('btn-levels-back', () => game.toTitle());
  on('pick-prev', () => game.pick(-1));
  on('pick-next', () => game.pick(1));
  [...document.getElementById('level-list').children].forEach((row, i) => row.addEventListener('click', () => { game.chooseLevel(i - 1, game.choice.tier); game.startLevel(); }));
  on('tier-prev', () => game.chooseLevel(game.choice.boss, game.choice.tier - 1));
  on('tier-next', () => game.chooseLevel(game.choice.boss, game.choice.tier + 1));
  on('friends-prev', () => game.chooseLevel(game.choice.boss, game.choice.tier, game.choice.friends - 1));
  on('friends-next', () => game.chooseLevel(game.choice.boss, game.choice.tier, game.choice.friends + 1));
  on('btn-pause', () => game.pause());
  on('btn-resume', () => game.resume());
  on('btn-quit', () => game.startRun());
  on('btn-retry', () => game.startRun());
  on('btn-pause-title', () => game.toTitle());
  on('btn-over-title', () => game.toTitle());

  const resize = () => game.resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  if (window.ResizeObserver) new ResizeObserver(() => { resize(); game.draw(); }).observe(document.body);   // browser bars; runs after the frame, so draw again
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(); audio.sleep(document.hidden); });

  // On its own clock, so that slow drawing never leaves holes in the music.
  setInterval(() => audio.score(game), 60);

  let last = 0;
  game.warmUp();
  const frame = now => {
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    game.update(dt);
    game.draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return game;
}

const API = { CONFIG, DEATH, Difficulty, World, Game, Boss, Plan, Env, TravelEnv, ArenaEnv, TrajectoryValidator, CollisionSystem, SectionBuilder, ENEMIES, ROOMS, tryOut, Projectile, PATTERNS, BOSS_TYPES, DUELS, duelType, SONGS, SCALES, Solid, AudioSystem, MOVES, Lineup, Party, RNG, ROSTER, HW, HH };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else window.CrimsonVault = Object.assign(API, { game: boot() });
})();
