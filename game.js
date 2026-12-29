/* ============================================================================
   CRIMSON VAULT: a gravity-switching endless runner. No dependencies.

   Contents
     1. CONFIG, helpers, Difficulty
     2. CollisionSystem     the one physics/collision step used by EVERYTHING
     3. Hazard, Enemy       deterministic obstacles
     4. Env classes         "what surrounds the player this tick"
     5. TrajectoryValidator reachable-state search over the real physics
     6. SectionBuilder, PATTERNS, LevelGenerator, World
     7. Player, Projectile, ProjectileSystem
     8. ATTACKS, BOSS_TYPES, Boss
     9. EncounterManager, Party, ParticleSystem, AudioSystem
    10. PixelFont, UIManager
    11. Art, SegmentPainter, Backdrop, Renderer
    12. Game, input, boot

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
  HW: 5, HH: 9,                 // half width / height of the player's collision box

  SPEED_MIN: 215, SPEED_MAX: 330,
  DIFFICULTY_SCALE: 2500,       // metres for difficulty to cover ~63% of its range

  FLOOR_MIN: 184, FLOOR_MAX: 218, CEIL_MIN: 52, CEIL_MAX: 88,
  FLOOR_START: 200, CEIL_START: 68,

  LOOKAHEAD: 1000, KEEP_BEHIND: 260,
  IN_VIEW: 500,                 // terrain nearer than this is on screen and never rewritten

  // Risk and reward. The boss meter fills with distance; risks fill it faster.
  BOSS_FIRST: 4200, BOSS_STEP: 500, BOSS_MOST: 7000,   // px of running per boss
  SHAVE_REACH: 7,               // passing an obstacle closer than this is a close shave
  SHAVE_CHARGE: 0.07, SHAVE_BONUS: 5,
  BLOSSOM_CHARGE: 0.1, BLOSSOM_BONUS: 10,
  FULL_PARTY_BONUS: 100,        // for beating a boss with no room for another friend

  MAX_FRIENDS: 2, RESCUE_TIME: 1.2,
  STOMP_BOUNCE: 190,            // hop after landing on a lotus shot

  // Validation. A section is accepted only if one plan survives with every
  // switch pressed early, on time AND late (total slack = 2 x jitter).
  GAP_EASY: 0.46, GAP_HARD: 0.31,        // least time between two required switches
  JITTER_EASY: 0.066, JITTER_HARD: 0.042,
  HAZARD_PAD: 2,                         // hazards are this much fatter for the validator
  DECISION_TICKS: 5, MAX_STATES: 420, MAX_ATTEMPTS: 6,

  REFLECT_WINDOW: 0.15,
  REFLECT_FRONT: 7, REFLECT_BACK: 6, REFLECT_V: 8,  // reach beyond the collision box
  REFLECT_SPEED: 420,

  ARENA_FLOOR: 218, ARENA_CEIL: 52,
};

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
  speed(x) { return lerp(CONFIG.SPEED_MIN, CONFIG.SPEED_MAX, Difficulty.at(x)); },
  tier(x) { return Math.min(10, Math.floor(Difficulty.at(x) * 10) + 1); },
  switchGap(d) { return lerp(CONFIG.GAP_EASY, CONFIG.GAP_HARD, d); },
  jitterTicks(d) { return Math.round(lerp(CONFIG.JITTER_EASY, CONFIG.JITTER_HARD, d) / DT); },
  beat(d) { return lerp(0.86, 0.56, d); },      // seconds between forced switches
  lead(d) { return lerp(0.70, 0.48, d); },      // clear run-in at the start of a section
  settle(d) { return lerp(0.34, 0.24, d); },    // see TrajectoryValidator.exportStates
  hardStreak(d) { return Math.round(lerp(2, 5, d)); },
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/* ========================================================= 2. COLLISIONSYSTEM */

const DEATH = { NONE: 0, WALL: 1, HAZARD: 2, FALL: 3, ENEMY: 4, SHOT: 5 };
const DEATH_TEXT = ['', 'BROKEN AGAINST THE STONE', 'CUT DOWN BY A TRAP', 'LOST BEYOND THE WALKWAY',
                    'CLAIMED BY THE CASTLE GUARD', 'STRUCK BY A CURSED SHOT'];

/** The vertical state of a runner. The player IS a body; so is every validator ghost. */
function makeBody() { return { y: 0, vy: 0, g: 1, since: 9, surface: 0, refl: 0, impact: 0 }; }
function copyBody(a, b) {
  a.y = b.y; a.vy = b.vy; a.g = b.g; a.since = b.since; a.surface = b.surface; a.refl = b.refl;
}

const CollisionSystem = {
  switchGravity(b) {
    b.g = -b.g;
    b.vy *= CONFIG.SWITCH_KEEP;
    b.since = 0;
    b.surface = 0;
  },

  /**
   * Advance one body by one tick through env. Returns a DEATH code.
   *
   * The two axes are resolved separately, which is what tells a landing from a
   * crash: vertical motion against a horizontal face lands; horizontal motion
   * into anything solid is a vertical face, and always fatal. A tick moves at
   * most ~2.5px across and ~4.3px vertically (and the vertical test is swept),
   * so nothing can be tunnelled through.
   */
  step(b, env, pad) {
    b.since += DT;
    b.vy = clamp(b.vy + b.g * CONFIG.GRAVITY * DT, -CONFIG.VMAX, CONFIG.VMAX);
    const oldY = b.y, solids = env.solids, n = env.nSolids;
    let ny = oldY + b.vy * DT, hit = 0;

    if (b.vy > 0) {
      const from = oldY + HH - 0.01;
      for (let i = 0; i < n; i++) {
        const s = solids[i];
        if (s.x < env.xR && s.x + s.w > env.xL && s.y >= from && s.y <= ny + HH) { ny = s.y - HH; hit = 1; }
      }
    } else if (b.vy < 0) {
      const from = oldY - HH + 0.01;
      for (let i = 0; i < n; i++) {
        const s = solids[i], bot = s.y + s.h;
        if (s.x < env.xR && s.x + s.w > env.xL && bot <= from && bot >= ny - HH) { ny = bot + HH; hit = -1; }
      }
    }
    b.y = ny;
    b.surface = 0;
    if (hit) {
      b.impact = Math.abs(b.vy);
      b.vy = 0;
      if (hit === b.g) b.surface = hit;
    }

    const top = ny - HH + 0.05, bottom = ny + HH - 0.05;
    for (let i = 0; i < n; i++) {
      const s = solids[i];
      if (s.x < env.nxR && s.x + s.w > env.nxL && s.y < bottom && s.y + s.h > top) return DEATH.WALL;
    }
    if (ny > CONFIG.VIEW_H + 24 || ny < -24) return DEATH.FALL;

    // Hazards use the box swept between the old and new x.
    const hz = env.hazards, m = env.nHazards;
    for (let i = 0; i < m; i++) {
      const h = hz[i];
      if (h.pickup) {
        if (CollisionSystem.hitsBody(env.nx, ny, h)) b.refl |= h.reflBit;
        continue;
      }
      if (h.reflBit) {
        if (b.refl & h.reflBit) continue;
        if (h.stomp) {
          if (env.allowReflect && CollisionSystem.landsOn(oldY, ny, b.g, env.nx, h)) {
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
   * face this tick. Touching it any other way is an ordinary hit.
   */
  landsOn(oldY, y, g, x, h) {
    if (h.bx >= x + HW || h.bx + h.bw <= x - HW || (y - oldY) * g <= 0) return false;
    const face = g > 0 ? h.by : h.by + h.bh;
    return (oldY + g * HH - face) * g <= 2 && (y + g * HH - face) * g >= 0;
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
Enemy.TYPES = {
  gargoyle: { w: 13, h: 16 },   // stationary, floor or ceiling
  wraith:   { w: 12, h: 15 },   // drifts between floor and ceiling
  scarab:   { w: 17, h: 10 },   // patrols a short stretch of either surface
  watcher:  { w: 24, h: 24 },   // hangs in mid-corridor and forbids crossing
};

/** A daisy hung somewhere awkward. Kept only if the validator proves it can be taken safely. */
class Blossom extends Hazard {
  constructor(x, y, bit) {
    super('blossom', x, y, 11, 11, null);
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
  }
  gather(segments, x, nx) {
    this.xL = x - HW; this.xR = x + HW;
    this.nx = nx; this.nxL = nx - HW; this.nxR = nx + HW;
    const lo = this.xL - 10, hi = this.nxR + 10;
    let n = 0, m = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || seg.x > hi || seg.x + seg.w < lo) continue;
      const S = seg.solids;
      for (let j = 0; j < S.length; j++) {
        const s = S[j];
        if (s.x < hi && s.x + s.w > lo) this.solids[n++] = s;
      }
      const H = seg.hazards;
      for (let j = 0; j < H.length; j++) {
        const h = H[j];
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
    super();
    this.solids = [{ x: 0, y: 0, w: 0, h: 300 }, { x: 0, y: 0, w: 0, h: 300 }];
    this.nSolids = 2;
    this.boxes = [];
  }
  /** shots: planned [{t,y,speed,kind}], t from now. live: projectiles already in flight. */
  begin(x, floorY, ceilY, shots, live, muzzleX) {
    this.xL = this.nxL = x - HW; this.xR = this.nxR = x + HW; this.nx = x;
    this.solids[0].x = this.solids[1].x = x - 100;
    this.solids[0].w = this.solids[1].w = 200;
    this.solids[0].y = floorY; this.solids[1].y = ceilY - 300;
    this.boxes.length = 0;
    let bit = 1, end = 0;
    const add = (sx, y, speed, kind, t) => {
      const k = Projectile.KINDS[kind];
      this.boxes.push({ sx, t, speed, bw: k.w, bh: k.h, bx: 0, by: y - k.h / 2,
                        reflBit: k.counter && bit < 16 ? bit : 0, stomp: k.counter === 'stomp', lethal: DEATH.SHOT });
      if (k.counter) bit <<= 1;
      end = Math.max(end, t + (sx - x + 40) / speed);
    };
    for (const p of live) if (p.active && !p.reflected && p.x > x - 20) add(p.x, p.y, -p.vx, p.kind, 0);
    for (const s of shots) add(muzzleX, s.y, s.speed, s.kind, s.t);
    this.ticks = Math.ceil((end + 0.1) / DT);
    this.i = 0;
    return this;
  }
  advance() {
    if (this.i >= this.ticks) return false;
    const t = ++this.i * DT;
    let m = 0;
    for (const b of this.boxes) {
      if (t < b.t) continue;
      b.bx = b.sx - b.speed * (t - b.t) - b.bw / 2;
      if (b.bx < this.nxR + 40 && b.bx + b.bw > this.xL - 40) this.hazards[m++] = b;
    }
    this.nHazards = m;
    return true;
  }
}

/* ====================================================== 5. TRAJECTORYVALIDATOR */

/** Three ghosts of one plan: each switch pressed early, on time, and late. */
class Plan {
  constructor() { this.b = [makeBody(), makeBody(), makeBody()]; this.wait = [-1, -1, -1]; this.mask = 0; }
  copy(o) {
    for (let i = 0; i < 3; i++) { copyBody(this.b[i], o.b[i]); this.wait[i] = o.wait[i]; }
    this.mask = o.mask;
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
    this.n = 0;
  }

  search(entries, env, opts) {
    const { gap, jitter, pad } = opts, cur = this.cur, D = CONFIG.DECISION_TICKS, MAX = CONFIG.MAX_STATES;
    this.gap = gap;
    let n = Math.min(entries.length, MAX), full = 0, tick = 0;
    for (let i = 0; i < n; i++) {
      cur[i].copy(entries[i]);
      cur[i].mask = 1 << (i % 30);
      full |= cur[i].mask;
      for (const b of cur[i].b) b.refl = 0;
    }
    while (n && env.advance()) {
      if (tick % D === 0) {
        for (let i = 0, m = n; i < m && n < MAX; i++) {
          const s = cur[i];
          if (s.wait[2] >= 0 || s.b[1].since < gap) continue;
          const c = cur[n++].copy(s);
          c.wait[0] = 0; c.wait[1] = jitter; c.wait[2] = 2 * jitter;
        }
      }
      let w = 0;
      for (let i = 0; i < n; i++) {
        const s = cur[i];
        let alive = true;
        for (let k = 0; k < 3 && alive; k++) {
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
    }
    n = this.merge(n);
    this.n = n;
    let cover = 0, refl = 0, reflMask = 0;
    for (let i = 0; i < n; i++) {
      const p = cur[i], r = p.b[0].refl & p.b[1].refl & p.b[2].refl;
      cover |= p.mask;
      if (r) { refl |= r; reflMask |= p.mask; }
    }
    return { ok: n > 0 && cover === full, cover, refl, reflMask };
  }

  merge(n) {
    const cur = this.cur, seen = this.seen;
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
      const at = seen.get(key);
      if (at !== undefined) { cur[at].mask |= p.mask; continue; }
      seen.set(key, w);
      if (w !== i) { cur[i] = cur[w]; cur[w] = p; }
      w++;
    }
    return w;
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
      if (p.wait[2] < 0 && p.b[2].since >= settle) out.push(new Plan().copy(p));
    }
    return out;
  }
}

/* ============================================ 6. TERRAIN: BUILDER & PATTERNS */

let nextSegmentId = 1;

/** Lays one section left to right. Horizontal amounts are in seconds of travel. */
class SectionBuilder {
  constructor(x, floorY, ceilY, speed, d, rng) {
    this.x = this.cx = x;
    this.floorY = floorY; this.ceilY = ceilY;
    this.v = speed; this.d = d; this.rng = rng;
    this.beat = Difficulty.beat(d);
    this.fx = this.ux = x;
    this.fHole = this.uHole = false;
    this.seg = {
      id: nextSegmentId++, x, w: 0, kind: 'run', pattern: '',
      floorPieces: [], ceilPieces: [], solids: [], hazards: [], walls: [], spikes: [], saws: [], perches: [],
      floorY, ceilY, theme: 0, canvas: null, dirty: false, out: null,   // out: reachable states at the far end
    };
  }
  get H() { return this.floorY - this.ceilY; }
  get mid() { return (this.floorY + this.ceilY) / 2; }

  /** Remember a tempting, risky spot where a blossom could hang. */
  perch(x, y) { this.seg.perches.push({ x: Math.round(x), y: Math.round(y) }); }
  /** Hang up to two blossoms on this section's perches. */
  hangBlossoms() {
    const spots = this.seg.perches;
    for (let bit = 1; bit <= 2 && spots.length; bit <<= 1) {
      if (!this.rng.chance(0.55)) continue;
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
    y = Math.round(clamp(y, CONFIG.FLOOR_MIN, CONFIG.FLOOR_MAX));
    if (y !== this.floorY) { this.closeFloor(); this.floorY = y; }
  }
  setCeil(y) {
    y = Math.round(clamp(y, CONFIG.CEIL_MIN, CONFIG.CEIL_MAX));
    if (y !== this.ceilY) { this.closeCeil(); this.ceilY = y; }
  }
  /** side: 1 floor, -1 ceiling */
  pit(side, px) {
    this.perch(this.cx + px / 2, side > 0 ? this.floorY - 14 : this.ceilY + 14);
    if (side > 0) { this.closeFloor(); this.fHole = true; } else { this.closeCeil(); this.uHole = true; }
    this.advance(px);
    if (side > 0) { this.closeFloor(); this.fHole = false; } else { this.closeCeil(); this.uHole = false; }
  }
  wallAt(side, x, w, h) {
    h = Math.round(h);
    const s = { x, y: side > 0 ? this.floorY - h : this.ceilY, w, h, side, shaved: false };
    this.perch(x + w / 2, side > 0 ? s.y - 12 : s.y + h + 12);
    this.seg.solids.push(s);
    this.seg.walls.push(s);
  }
  wall(side, w, h) { w = Math.round(w); this.wallAt(side, this.cx, w, h); this.advance(w); }
  /** Highest wall that still leaves a comfortable lane past its tip. */
  wallHeight(lo, hi) { return clamp(this.H * this.rng.range(lo, hi), 24, this.H - HH * 2 - 26); }

  spikes(side, count) {
    const w = count * 8;
    this.perch(this.cx + w / 2, side > 0 ? this.floorY - 24 : this.ceilY + 24);
    const h = new Hazard('spikes', this.cx + w / 2, side > 0 ? this.floorY - 5 : this.ceilY + 5, w - 4, 10);
    this.seg.hazards.push(h);
    this.seg.spikes.push({ x: this.cx, count, side, y: side > 0 ? this.floorY : this.ceilY });
    this.advance(w);
  }
  saw(seconds, phase) {
    const top = this.ceilY, bot = this.floorY;
    this.seg.hazards.push(new Hazard('saw', this.cx, this.mid, 15, 15,
      { axis: 'y', amp: this.H / 2 - 11, period: this.v * seconds, phase }));
    this.seg.saws.push({ x: this.cx, top, bot });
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
    for (const p of s.floorPieces) if (!p.hole) s.solids.push({ x: p.x, y: p.y, w: p.w, h: 300, side: 0 });
    for (const p of s.ceilPieces) if (!p.hole) s.solids.push({ x: p.x, y: p.y - 300, w: p.w, h: 300, side: 0 });
    s.floorY = this.floorY; s.ceilY = this.ceilY;
    return s;
  }
}

/** One obstacle on one side, used by the composite patterns. */
function placeObstacle(b, side, allow) {
  const r = b.rng, kind = r.pick(allow);
  if (kind === 'wall') b.wall(side, r.range(14, 30), b.wallHeight(0.26, 0.5));
  else if (kind === 'spikes') b.spikes(side, r.int(3, 6));
  else if (kind === 'pit') b.pit(side, b.v * r.range(0.22, 0.34));
  else { b.advance(10); b.enemy('gargoyle', side); b.advance(10); }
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
    let side = b.rng.pick([1, -1]);
    const n = 1 + Math.round(b.d * 2 + b.rng.next());
    for (let i = 0; i < n; i++) { if (i) b.gap(b.beat); b.spikes(side, b.rng.int(3, 5 + Math.round(b.d * 5))); side = -side; }
  } },

  alternate: { min: 0.05, weight: () => 1.3, build(b) {
    let side = b.rng.pick([1, -1]);
    const n = b.rng.int(2, 2 + Math.round(b.d * 3));
    for (let i = 0; i < n; i++) {
      if (i) b.gap(b.beat * b.rng.range(0.95, 1.2));
      b.wall(side, b.rng.range(14, 26), b.wallHeight(0.28, 0.55));
      side = -side;
    }
  } },

  open: { min: 0.04, weight: () => 0.8, build(b) {
    b.setFloor(218); b.setCeil(52);
    b.gap(b.beat * 0.7);
    const side = b.rng.pick([1, -1]);
    b.spikes(side, b.rng.int(3, 6));
    b.gap(b.beat);
    b.wall(-side, b.rng.range(18, 34), b.wallHeight(0.3, 0.55));
  } },

  // Fatal inward steps are staggered: rise under one lane, then fall over the other.
  narrow: { min: 0.08, weight: d => 1 - 0.3 * d, build(b) {
    const first = b.rng.pick([1, -1]), depth = b.rng.pick([12, 16, 20]);
    const f0 = b.floorY, c0 = b.ceilY;
    const squeeze = side => (side > 0 ? b.setFloor(Math.min(b.floorY, 200) - depth) : b.setCeil(Math.max(b.ceilY, 68) + depth));
    squeeze(first); b.gap(b.beat * 1.05); squeeze(-first); b.gap(b.beat * 0.9);
    if (b.d > 0.2) { b.spikes(b.rng.pick([1, -1]), b.rng.int(2, 4)); b.gap(b.beat * 0.7); }
    b.setFloor(f0); b.setCeil(c0);
  } },

  elevate: { min: 0.06, weight: () => 1, build(b) {
    const amount = b.rng.pick([14, 18, 24]);
    const up = b.floorY > 200 ? true : b.floorY < 192 ? false : b.rng.chance(0.5);
    if (up) { b.setCeil(b.ceilY - amount); b.gap(0.2); b.setFloor(b.floorY - amount); }
    else { b.setFloor(b.floorY + amount); b.gap(0.2); b.setCeil(b.ceilY + amount); }
    b.gap(b.beat * 0.6);
  } },

  pits: { min: 0.1, weight: () => 1.1, build(b) {
    let side = b.rng.pick([1, -1]);
    const n = b.d < 0.25 ? 1 : b.rng.int(1, 3);
    for (let i = 0; i < n; i++) { if (i) b.gap(b.beat * 0.95); b.pit(side, b.v * b.rng.range(0.26, 0.42)); side = -side; }
  } },

  saws: { min: 0.18, weight: () => 1, build(b) {
    const n = b.rng.int(1, 1 + Math.round(b.d * 2));
    const seconds = lerp(2.6, 1.7, b.d), phase = b.rng.range(0, 6.28);
    for (let i = 0; i < n; i++) { if (i) b.gap(b.beat * 1.05); b.advance(10); b.saw(seconds, phase + i * b.rng.range(0.5, 2)); b.advance(10); }
  } },

  gargoyles: { min: 0.08, weight: () => 0.9, build(b) {
    let side = b.rng.pick([1, -1]);
    const n = b.rng.int(1, 1 + Math.round(b.d * 3));
    for (let i = 0; i < n; i++) {
      if (i) b.gap(b.beat * b.rng.range(0.9, 1.1));
      b.advance(10); b.enemy('gargoyle', side); b.advance(10);
      side = b.rng.chance(0.75) ? -side : side;
    }
  } },

  patrol: { min: 0.14, weight: () => 0.9, build(b) {
    const side = b.rng.pick([1, -1]), amp = b.rng.range(14, 28);
    const roam = phase => ({ axis: 'x', amp, period: b.v * 1.8, phase });
    b.advance(amp + 10); b.enemy('scarab', side, roam(b.rng.range(0, 6.28))); b.advance(amp + 10);
    if (b.d > 0.3) { b.gap(b.beat); b.advance(amp); b.enemy('scarab', -side, roam(b.rng.range(0, 6.28))); b.advance(amp + 10); }
  } },

  wraith: { min: 0.2, weight: () => 0.9, build(b) {
    const n = b.rng.int(1, 1 + Math.round(b.d * 1.6));
    for (let i = 0; i < n; i++) {
      if (i) b.gap(b.beat);
      b.advance(12);
      b.enemy('wraith', 0, { axis: 'y', amp: b.H / 2 - 12, period: b.v * lerp(2.8, 2, b.d), phase: b.rng.range(0, 6.28) });
      b.advance(12);
    }
  } },

  watcher: { min: 0.22, weight: () => 0.7, build(b) {
    b.setFloor(Math.max(b.floorY, 206)); b.setCeil(Math.min(b.ceilY, 62));
    b.gap(b.beat * 0.7); b.advance(14); b.enemy('watcher', 0); b.advance(14);
    b.gap(b.beat * 0.5); b.spikes(b.rng.pick([1, -1]), b.rng.int(3, 5));
  } },

  // Walls from both sides: must be crossed in mid-air through the window.
  window: { min: 0.34, weight: d => 0.5 * d + 0.2, build(b) {
    b.setFloor(216); b.setCeil(54);
    b.gap(b.beat * 0.8);
    const open = b.rng.int(78, 86), h = Math.floor((b.H - open) / 2);
    b.wallAt(1, b.cx, 12, h); b.wallAt(-1, b.cx, 12, h); b.advance(12);
  } },

  gauntlet: { min: 0.4, weight: d => 1.6 * d, build(b) {
    let side = b.rng.pick([1, -1]);
    const n = b.rng.int(3, 3 + Math.round(b.d * 2));
    for (let i = 0; i < n; i++) {
      if (i) b.gap(b.beat * b.rng.range(0.85, 1.05));
      placeObstacle(b, side, ['wall', 'spikes', 'pit', 'gargoyle']);
      side = b.rng.chance(0.85) ? -side : side;
    }
  } },
};
const PATTERN_NAMES = Object.keys(PATTERNS);

/** Six rooms the castle cycles through. Each leans on some patterns. */
const ROOMS = [
  { name: 'SUNSET GALLERY', favours: ['floorWall', 'ceilWall', 'open'] },
  { name: 'TIMBER PASSAGE', favours: ['narrow', 'elevate', 'saws'] },
  { name: 'CHAMBER OF WINDOWS', favours: ['open', 'watcher', 'wraith', 'window'] },
  { name: 'FLOWER GALLERY', favours: ['gargoyles', 'alternate', 'patrol'] },
  { name: 'OPEN COLONNADE', favours: ['pits', 'wraith', 'alternate'] },
  { name: 'GOLDEN COURT', favours: ['spikeField', 'patrol', 'gauntlet'] },
];
const ROOM_LENGTH = 4200;
const roomAt = x => Math.floor(Math.max(0, x) / ROOM_LENGTH) % ROOMS.length;

/** Running distance (px) that fills the boss meter on its own. */
const bossMeter = i => Math.min(CONFIG.BOSS_MOST, CONFIG.BOSS_FIRST + CONFIG.BOSS_STEP * i);
/** Settled on either surface of the boss corridor. */
const settledPlans = () => [Plan.at(CONFIG.ARENA_FLOOR - HH, 1, 1), Plan.at(CONFIG.ARENA_CEIL + HH, -1, -1)];

class LevelGenerator {
  constructor(world, seed) {
    this.world = world;
    this.rng = new RNG(seed);
    this.validator = new TrajectoryValidator();
    this.env = new TravelEnv();
    this.stats = { sections: 0, attempts: 0, rejected: 0, fallbacks: 0, worstMs: 0, byPattern: {} };
    this.speedAt = x => world.speedAt(x);
  }

  begin(x) {
    this.x = x; this.floorY = CONFIG.FLOOR_START; this.ceilY = CONFIG.CEIL_START;
    this.prev = null; this.last = ''; this.streak = 0; this.arena = false;
    this.entries = [Plan.at(this.floorY - HH, 1, 1)];
  }

  builder() {
    const d = Difficulty.at(this.x);
    return new SectionBuilder(this.x, this.floorY, this.ceilY, Difficulty.speed(this.x), d, this.rng);
  }

  push(seg) {
    seg.theme = roomAt(seg.x);
    this.world.segments.push(seg);
    this.prev = seg;
    this.x = seg.x + seg.w;
    this.floorY = seg.floorY; this.ceilY = seg.ceilY;
    this.stats.sections++;
  }

  validate(seg) {
    const d = Difficulty.at(seg.x);
    this.env.begin(this.prev, seg, seg.x, seg.x + seg.w, this.speedAt);
    return this.validator.search(this.entries, this.env,
      { gap: Difficulty.switchGap(d), jitter: Difficulty.jitterTicks(d), pad: CONFIG.HAZARD_PAD });
  }

  accept(seg) {
    this.entries = seg.out = this.validator.exportStates(Difficulty.settle(Difficulty.at(seg.x)));
    this.push(seg);
  }

  choosePattern(d) {
    const fav = ROOMS[roomAt(this.x)].favours;
    let total = 0;
    const w = this.w || (this.w = new Array(PATTERN_NAMES.length));
    for (let i = 0; i < PATTERN_NAMES.length; i++) {
      const name = PATTERN_NAMES[i], p = PATTERNS[name];
      const fade = p.min === 0 ? 1 : clamp((d - p.min) / 0.08, 0, 1);
      w[i] = name === this.last ? 0 : Math.max(0, p.weight(d)) * fade * (fav.includes(name) ? 1.9 : 1);
      total += w[i];
    }
    let r = this.rng.next() * total;
    for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return PATTERN_NAMES[i];
    return 'corridor';
  }

  /** Emit exactly one step of terrain. Work is bounded by MAX_ATTEMPTS. */
  generateNext() {
    const now = typeof performance !== 'undefined' ? () => performance.now() : () => 0, t0 = now();
    if (this.arena) this.emitArena();
    else this.emitSection();
    this.stats.worstMs = Math.max(this.stats.worstMs, now() - t0);
  }

  emitSection() {
    const d = Difficulty.at(this.x);
    if (this.x < 260 || this.streak >= Difficulty.hardStreak(d)) {
      this.emitCorridor(this.x < 260 ? 1 : lerp(1.1, 0.55, d));
      return;
    }
    for (let i = 0; i < CONFIG.MAX_ATTEMPTS; i++) {
      const name = this.choosePattern(d), b = this.builder();
      b.gap(Difficulty.lead(d));
      PATTERNS[name].build(b);
      b.gap(0.18);
      b.hangBlossoms();
      const seg = b.finish(), s = this.stats.byPattern[name] || (this.stats.byPattern[name] = [0, 0]);
      seg.pattern = name;
      this.stats.attempts++;
      const result = this.validate(seg);
      if (result.ok) {
        // A blossom stays only if some comfortable route collects it and lives.
        seg.hazards = seg.hazards.filter(h => !h.pickup || (result.refl & h.reflBit));
        s[0]++;
        this.last = name;
        this.streak++;
        this.accept(seg);
        return;
      }
      s[1]++;
      this.stats.rejected++;
    }
    this.stats.fallbacks++;
    this.emitCorridor(0.9);
  }

  /** Plain corridor: recovery stretch, and the fallback when validation keeps failing. */
  emitCorridor(seconds) {
    const b = this.builder();
    b.gap(seconds);
    const seg = b.finish();
    seg.pattern = 'recovery';
    this.streak = 0;
    this.validate(seg);
    this.accept(seg);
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
    this.validate(seg);
    this.accept(seg);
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
    this.prev = seg; this.x = seg.x + seg.w;
    this.floorY = seg.floorY; this.ceilY = seg.ceilY;
    this.entries = seg.out;
    this.last = ''; this.streak = 0;
  }
}

/** Owns terrain in world coordinates and answers "how fast are we moving at x". */
class World {
  constructor(seed) {
    this.seed = seed;
    this.segments = [];
    this.env = new Env();
    this.gen = new LevelGenerator(this, seed);
  }
  static fresh(seed) {
    const w = new World(seed);
    w.gen.begin(-420);
    w.ensure(0, 99);
    return w;
  }
  /** Generate ahead of the camera; at most `limit` sections per call. */
  ensure(x, limit) {
    while (limit-- > 0 && this.gen.x < x + CONFIG.LOOKAHEAD) this.gen.generateNext();
  }
  cull(x) {
    while (this.segments.length > 2 && this.segments[0].x + this.segments[0].w < x - CONFIG.KEEP_BEHIND) this.segments.shift();
  }
  speedAt(x) { return Difficulty.speed(x); }

  /** Drop terrain that is still off screen, so a change of plan arrives promptly. */
  rewrite(x) {
    const S = this.segments;
    while (S.length > 1 && S[S.length - 1].x > x + CONFIG.IN_VIEW) S.pop();
    this.gen.rewindTo(S[S.length - 1]);
  }
  /** Returns the world x of the boss gate. */
  callBoss(x) { this.rewrite(x); return this.gen.emitApproach(); }
  endBoss(x) {
    this.rewrite(x);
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
      s.hazards = s.hazards.filter(h => !(!h.pickup && h.x0 + h.amp + h.bw / 2 > from && h.x0 - h.amp - h.bw / 2 < to && broken.push({ x: h.cx, y: h.cy, r: 8 })));
      if (s.solids.length + s.hazards.length === n) continue;
      s.walls = s.walls.filter(o => !hit(o));
      s.spikes = s.spikes.filter(o => !(o.x < to && o.x + o.count * 8 > from));
      s.saws = s.saws.filter(o => !(o.x - 8 < to && o.x + 8 > from));
      s.dirty = true;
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
    this.flip += clamp(this.g - this.flip, -DT * 15, DT * 15);
    this.run += Math.max(speed, 105) * DT / 13;
    this.squash = landed ? 1 : Math.max(0, this.squash - DT * 7);
    this.flash = Math.max(0, this.flash - DT * 5);
    const step = this.path[this.pathAt = (this.pathAt + 1) % this.path.length];
    step.y = this.y; step.g = this.g; step.air = this.surface === 0;
    if (++this.trailTick % 3 === 0) { this.trail.copyWithin(1, 0); this.trail[0] = this.y; }
    return { death, landed };
  }
}

class Projectile {
  constructor() { this.active = false; this.reflBit = 0; }
  launch(kind, x, y, speed) {
    const k = Projectile.KINDS[kind];
    this.active = true; this.kind = kind; this.counter = k.counter; this.shaved = false;
    this.x = this.prevX = x; this.y = this.prevY = y;
    this.vx = -speed; this.vy = 0; this.bw = k.w; this.bh = k.h;
    this.reflected = false; this.age = 0;
    this.sync();
  }
  sync() { this.bx = this.x - this.bw / 2; this.by = this.y - this.bh / 2; }
  /** carry: how far the chase itself moved this tick. Shots fly relative to it. */
  move(carry) {
    this.prevX = this.x; this.prevY = this.y;
    this.x += this.vx * DT + carry; this.y += this.vy * DT;
    this.age += DT;
    this.sync();
  }
  /** Turn it round and send it at the boss. Hostile no longer. */
  reflect(tx, ty) {
    const dx = Math.max(20, tx - this.x), dy = ty - this.y, l = Math.hypot(dx, dy);
    this.reflected = true;
    this.vx = dx / l * CONFIG.REFLECT_SPEED; this.vy = dy / l * CONFIG.REFLECT_SPEED;
  }
}
Projectile.KINDS = {
  bolt:    { w: 10, h: 6,  counter: null },        // violet: avoid
  charged: { w: 12, h: 12, counter: 'reflect' },   // gold: switch gravity as it arrives
  lotus:   { w: 28, h: 10, counter: 'stomp' },     // pink: fall onto it
};

class ProjectileSystem {
  constructor() { this.pool = Array.from({ length: 48 }, () => new Projectile()); }
  fire(kind, x, y, speed) {
    const p = this.pool.find(q => !q.active);
    if (p) p.launch(kind, x, y, speed);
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
      p.move(carry);
      if (p.reflected) {
        if (boss && boss.hp > 0 && boss.contains(p.x, p.y)) { p.active = false; game.onBossHit(p); }
        else if (p.x > pl.x + 700 || p.y < 0 || p.y > CONFIG.VIEW_H) p.active = false;
        continue;
      }
      const stomped = p.counter === 'stomp' && CollisionSystem.landsOn(pl.prevY, pl.y, pl.g, pl.x, p);
      if (stomped || (p.counter === 'reflect' && pl.reflecting && CollisionSystem.inReflectBox(pl.x, pl.y, p))) {
        if (stomped) { pl.vy = -pl.g * CONFIG.STOMP_BOUNCE; pl.surface = 0; }
        p.reflect(boss ? boss.x : pl.x + 300, boss ? boss.y : p.y);
        game.onCounter(p, stomped);
        continue;
      }
      if (CollisionSystem.hitsBody(pl.x, pl.y, p)) hit = true;
      else if (!p.shaved && CollisionSystem.near(pl.x, pl.y, p.bx, p.by, p.bw, p.bh, 5)) { p.shaved = true; game.onShave(p.x, p.y); }
      else if (p.x < pl.x - 240) p.active = false;
    }
    return hit;
  }
}

/* =================================================================== 8. BOSSES */

/**
 * Attack scripts. Each returns shots {t, lane, kind}. t is seconds after the
 * first possible shot; `sp` is the current spacing. Lanes are relative to the
 * side the player is on when the attack is chosen: 1 = their side, -1 = the
 * other, 0 = the middle. "charged" (gold) and "lotus" (pink) can be sent back.
 */
const shot = (t, lane, kind) => ({ t, lane, kind });
const ATTACKS = {
  heavy: () => [shot(0, 1, 'charged')],
  heavyPair: ({ sp }) => [shot(0, 1, 'charged'), shot(sp * 1.8, -1, 'charged')],
  guard: ({ sp }) => [shot(0, 1, 'bolt'), shot(sp * 1.5, -1, 'charged')],

  lotus: () => [shot(0, 0, 'lotus')],
  lotusGuard: ({ sp }) => [shot(0, 1, 'bolt'), shot(sp * 1.7, 0, 'lotus')],
  lotusPair: ({ sp }) => [shot(0, 0, 'lotus'), shot(sp * 2, 1, 'bolt'), shot(sp * 3.4, 0, 'lotus')],
  bouquet: ({ sp }) => [shot(0, 1, 'charged'), shot(sp * 2.4, 0, 'lotus')],

  alternate: ({ sp, k }) => {
    const n = 3 + Math.round(k * 3), out = [];
    for (let i = 0; i < n; i++) out.push(shot(i * sp, i % 2 ? -1 : 1, 'bolt'));
    out.push(shot(n * sp + sp * 0.2, n % 2 ? -1 : 1, 'charged'));
    return out;
  },
  volley: ({ sp }) => [shot(0, 1, 'bolt'), shot(0.17, 1, 'bolt'), shot(0.34, 1, 'bolt'), shot(0.34 + sp * 1.3, -1, 'charged')],
  midlock: ({ sp, k }) => {
    const out = [];
    for (let i = 0; i < 2 + Math.round(k * 2); i++) out.push(shot(i * 0.3, 0, 'bolt'));
    out.push(shot(out.length * 0.3 + sp, 1, 'charged'));
    return out;
  },
  pincer: ({ sp }) => [shot(0, 1, 'bolt'), shot(0, 0, 'bolt'), shot(sp * 1.7, -1, 'bolt'), shot(sp * 1.7, 0, 'bolt'),
                       shot(sp * 3.1, 1, 'charged')],
  stair: ({ sp }) => [shot(0, 1, 'bolt'), shot(sp * 0.45, 0, 'bolt'), shot(sp * 1.6, -1, 'bolt'), shot(sp * 2.05, 0, 'bolt'),
                      shot(sp * 3, 1, 'charged'), shot(sp * 4.7, -1, 'charged')],
  decree: ({ sp }) => [shot(0, 1, 'bolt'), shot(0.16, 1, 'bolt'), shot(0.16 + sp * 1.2, -1, 'bolt'), shot(0.32 + sp * 1.2, -1, 'bolt'),
                       shot(0.32 + sp * 2.5, 1, 'charged'), shot(0.32 + sp * 4.1, -1, 'charged')],
};

const BOSS_TYPES = [
  { id: 'sentinel', name: 'THE CASTLE SENTINEL', hp: 3, pace: 1.12, w: 40, h: 78, hover: 0,
    attacks: ['heavy', 'lotus', 'guard', 'lotusGuard'] },
  { id: 'warden', name: 'THE CRIMSON WARDEN', hp: 4, pace: 1, w: 38, h: 74, hover: 20,
    attacks: ['alternate', 'volley', 'lotusGuard', 'midlock', 'lotusPair'] },
  { id: 'sovereign', name: 'THE GOLDEN SOVEREIGN', hp: 5, pace: 0.96, w: 42, h: 80, hover: 10,
    attacks: ['pincer', 'stair', 'bouquet', 'decree', 'lotusPair'] },
];

class Boss {
  /** arena: {floorY, ceilY}. offset: how far ahead of the player the boss flies. */
  constructor(index, arena, offset, rng, validator) {
    this.type = BOSS_TYPES[index % BOSS_TYPES.length];
    this.index = index;
    this.k = clamp(index / 9, 0, 1);
    this.name = this.type.name;
    this.maxHp = this.hp = this.type.hp + Math.min(3, Math.floor(index / BOSS_TYPES.length));
    this.arena = arena; this.rng = rng;
    this.playerX = 0;
    this.tele = lerp(0.95, 0.58, this.k);
    this.rest = lerp(0.8, 0.45, this.k);
    this.spacing = lerp(0.86, 0.6, this.k) * this.type.pace;
    this.boltSpeed = lerp(170, 265, this.k);
    this.slowSpeed = { charged: lerp(135, 190, this.k), lotus: lerp(118, 150, this.k) };
    this.offset = this.muzzle = offset;
    this.state = 'intro'; this.time = 0; this.age = 0;
    this.enter = 1;                 // 1 = off to the right, 0 = in place
    this.shots = []; this.last = '';
    this.flash = 0; this.casting = 0; this.stride = 0;
    this.validator = validator || new TrajectoryValidator();
    this.env = new ArenaEnv();
    this.stats = { attacks: 0, slowed: 0, held: 0, worstMs: 0 };
    this.floatY();
  }
  /** Position relative to the player. It drifts, but shots always leave from `muzzle`. */
  get lead() { return this.offset + this.enter * 170 + Math.sin(this.age * 0.9) * 7; }
  get x() { return this.playerX + this.lead; }

  floatY() {
    const a = this.arena, t = this.type;
    const base = t.hover ? (a.floorY + a.ceilY) / 2 : a.floorY - 44;
    this.y = base + (t.hover ? Math.sin(this.age * 1.7) * t.hover : 0);
  }
  contains(x, y) {
    return Math.abs(x - this.x) < this.type.w / 2 && Math.abs(y - this.y) < this.type.h / 2 + 8;
  }
  laneY(lane) {
    const a = this.arena;
    return lane > 0 ? a.floorY - 10 : lane < 0 ? a.ceilY + 10 : (a.floorY + a.ceilY) / 2;
  }

  /** Turn an attack into timed shots with world lanes. stretch > 1 slows it down. */
  script(name, side, stretch) {
    return ATTACKS[name]({ sp: this.spacing * stretch, k: this.k }).map(s => ({
      t: this.tele + s.t, lane: s.lane * side, y: this.laneY(s.lane * side), kind: s.kind,
      speed: this.slowSpeed[s.kind] || this.boltSpeed, fired: false,
    }));
  }

  /**
   * An attack is used only if a player in their present state can (a) live
   * through it without reflecting anything and (b) reach a reflection in it.
   * With nothing else in flight, (a) must also hold from both surfaces.
   */
  validate(shots, game) {
    const a = this.arena, pl = game.player, live = game.projectiles.pool;
    const opts = { gap: lerp(0.4, 0.3, this.k), jitter: Math.round(lerp(7, 5, this.k)), pad: 1 };
    const entries = [Plan.from(pl)];
    if (!game.projectiles.hostile) entries.push(Plan.at(a.floorY - HH, 1, 1), Plan.at(a.ceilY + HH, -1, -1));
    this.env.allowReflect = false;
    this.env.begin(pl.x, a.floorY, a.ceilY, shots, live, pl.x + this.muzzle);
    if (!this.validator.search(entries, this.env, opts).ok) return false;
    this.env.allowReflect = true;
    this.env.begin(pl.x, a.floorY, a.ceilY, shots, live, pl.x + this.muzzle);
    return this.validator.search([entries[0]], this.env, opts).refl !== 0;
  }

  chooseAttack(game) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const side = game.player.g, list = this.type.attacks;
    this.muzzle = this.offset - 42;
    let name;
    do name = this.rng.pick(list); while (list.length > 1 && name === this.last);
    let shots = null;
    for (const stretch of [1, 1.2, 1.45]) {
      const s = this.script(name, side, stretch);
      if (this.validate(s, game)) { shots = s; break; }
      this.stats.slowed++;
    }
    if (!shots) { name = 'heavy'; const s = this.script(name, side, 1); if (this.validate(s, game)) shots = s; }
    this.stats.worstMs = Math.max(this.stats.worstMs, (typeof performance !== 'undefined' ? performance.now() : 0) - t0);
    if (!shots) { this.stats.held++; this.state = 'idle'; this.time = this.rest - 0.25; return; }
    this.last = name;
    this.shots = shots;
    this.state = 'attack'; this.time = 0;
    this.stats.attacks++;
  }

  update(game) {
    this.playerX = game.player.x;
    this.age += DT; this.time += DT; this.stride += game.speed * DT / 34;
    this.flash = Math.max(0, this.flash - DT * 4);
    this.casting = Math.max(0, this.casting - DT * 4);
    if (this.state !== 'dead') this.floatY();
    if (this.state === 'intro') {
      this.enter = Math.pow(1 - clamp(this.time / 1.1, 0, 1), 2);
      if (this.time > 1.5) { this.state = 'idle'; this.time = this.rest; }
    } else if (this.state === 'idle') {
      // Early bosses let the air clear before starting again.
      if (this.time >= this.rest && (this.k > 0.3 || !game.projectiles.hostile)) this.chooseAttack(game);
    } else if (this.state === 'attack') {
      let pending = false;
      for (const s of this.shots) {
        if (s.fired) continue;
        if (this.time >= s.t) {
          s.fired = true; this.casting = 1;
          game.projectiles.fire(s.kind, this.playerX + this.muzzle, s.y, s.speed);
          game.onBossFire(s);
        } else pending = true;
      }
      if (!pending) { this.state = 'idle'; this.time = 0; }
    }
  }
  /** A friend stepped in: drop the current attack and give the player a breather. */
  interrupt() { if (this.state === 'attack' || this.state === 'idle') { this.state = 'idle'; this.time = -0.6; this.shots = []; } }
  damage() {
    this.hp--; this.flash = 1;
    if (this.hp <= 0) { this.hp = 0; this.state = 'dead'; this.time = 0; this.shots = []; }
    return this.hp === 0;
  }
}

/* ===================================== 9. ENCOUNTERS, PARTY, PARTICLES, AUDIO */

/**
 * Drives run -> approach -> boss -> victory -> run without the world ever
 * stopping. `charge` (0..1) is the boss meter: distance fills it, risks top it up.
 */
class EncounterManager {
  constructor() { this.reset(); }
  reset() { this.index = 0; this.charge = 0; this.gateX = 0; }
  risk(amount) { this.charge = Math.min(1, this.charge + amount); }

  update(game, dx) {
    const p = game.player;
    if (game.phase === 'run') {
      this.charge = Math.min(1, this.charge + dx / bossMeter(this.index));
      if (this.charge >= 1 && !game.rescuing) {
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
  /** Boss beaten: new terrain starts just out of view. */
  clear(game) { this.index++; this.charge = 0; game.world.endBoss(game.player.x); }
}

/** Friends who run behind the player. Each one is an extra life. */
class Party {
  constructor() { this.members = []; this.gone = null; this.met = 0; }
  static get CAST() { return ['thistle', 'ember', 'moth']; }
  reset() { this.members.length = 0; this.gone = null; this.met = 0; }
  get full() { return this.members.length >= CONFIG.MAX_FRIENDS; }
  join() {
    const free = Party.CAST.filter(n => !this.members.some(m => m.name === n));
    const name = free[this.met++ % free.length];
    this.members.push({ name, back: 190, y: 0, g: 1, flip: 1, air: false, run: Math.random() * 4 });
    return name;
  }
  /** The nearest friend gives themself up for the player. */
  spend(player) {
    const m = this.members.shift();
    if (m) this.gone = { name: m.name, back: m.back, y: m.y, vy: -player.g * 150, g: m.g, t: 0 };
    return m;
  }
  update(player, speed) {
    this.members.forEach((m, i) => {
      m.back += (24 + i * 22 - m.back) * DT * 3;                  // catch up into place
      const past = player.past(m.back / Math.max(60, speed) / DT);  // then retrace the player's path
      m.y = past.y; m.g = past.g; m.air = past.air;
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

/** Tiny synthesised effects. Silent until the first user gesture unlocks audio. */
class AudioSystem {
  constructor() { this.ctx = null; this.muted = Storage.get('muted') === '1'; }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  toggle() { this.muted = !this.muted; Storage.set('muted', this.muted ? '1' : '0'); return this.muted; }
  tone(from, to, dur, type, vol, delay) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + (delay || 0), o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  play(name) {
    const T = (...a) => this.tone(...a);
    switch (name) {
      case 'up': T(240, 520, 0.1, 'square', 0.035); break;
      case 'down': T(520, 240, 0.1, 'square', 0.035); break;
      case 'land': T(120, 60, 0.06, 'triangle', 0.09); break;
      case 'die': T(300, 40, 0.45, 'sawtooth', 0.09); T(90, 30, 0.5, 'square', 0.06); break;
      case 'shot': T(330, 150, 0.12, 'square', 0.03); break;
      case 'heavy': T(190, 80, 0.25, 'sawtooth', 0.05); break;
      case 'reflect': T(700, 1400, 0.12, 'square', 0.06); T(1050, 2100, 0.16, 'triangle', 0.08, 0.04); break;
      case 'hurt': T(260, 70, 0.22, 'sawtooth', 0.08); break;
      case 'stomp': T(180, 620, 0.14, 'square', 0.06); T(900, 1500, 0.14, 'triangle', 0.08, 0.05); break;
      case 'shave': T(1200, 1700, 0.05, 'triangle', 0.05); break;
      case 'bloom': T(880, 880, 0.08, 'triangle', 0.08); T(1319, 1319, 0.14, 'triangle', 0.08, 0.06); break;
      case 'friend': [523, 659, 784].forEach((f, i) => T(f, f, 0.16, 'triangle', 0.09, 0.5 + i * 0.09)); break;
      case 'rescue': T(200, 900, 0.25, 'sawtooth', 0.06); T(784, 392, 0.4, 'triangle', 0.09, 0.1); break;
      case 'gate': [392, 494, 587, 784].forEach((f, i) => T(f, f, 0.3, 'triangle', 0.08, i * 0.09)); break;
      case 'win': [392, 523, 659, 784, 1047].forEach((f, i) => T(f, f, 0.35, 'square', 0.04, i * 0.11)); break;
      case 'start': T(196, 392, 0.2, 'triangle', 0.09); break;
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
    ':': '000C0C000C0C00', '/': '00010204081000', "'": '0C040800000000', '+': '0004041F040400',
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
    this.noticeTimer = 0;
    this.pips = [];
  }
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
    for (const s of ['title', 'pause', 'over']) this.el('screen-' + s).hidden = s !== screen;
    this.el('hud').hidden = screen === 'title';
    if (screen === 'title') this.el('meter').hidden = true;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
  metres(m) { return Math.floor(m) + ' M'; }

  hud(game) {
    this.text('hud-distance', this.metres(game.score));
    const pct = game.phase === 'run' ? Math.floor(game.encounters.charge * 50) * 2 : 100;
    if (pct !== this.wasPct) { this.wasPct = pct; this.el('meter-fill').style.width = pct + '%'; }
    this.party(game.party.members);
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
  party(members) {
    const key = members.map(m => m.name).join();
    if (key === this.wasParty) return;
    this.wasParty = key;
    [...this.el('hud-friends').children].forEach((e, i) => { e.className = members[i] ? members[i].name : ''; });
    this.el('hud-friends').setAttribute('aria-label', `Friends: ${members.length} of ${CONFIG.MAX_FRIENDS}`);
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
    this.noticeTimer = seconds;
  }
  tick(dt) { if (this.noticeTimer > 0 && (this.noticeTimer -= dt) <= 0) this.el('notice').classList.remove('show'); }
  clearNotice() { this.noticeTimer = 0; this.el('notice').classList.remove('show'); }

  title(best) { this.text('title-best', 'BEST ' + this.metres(best)); this.show('title'); }
  over(game, record) {
    this.text('over-cause', record ? 'A NEW BEST!' : DEATH_TEXT[game.cause]);
    this.text('over-distance', this.metres(game.distance));
    this.text('over-bonus', '+' + this.metres(game.stats.bonus));
    this.text('over-total', this.metres(game.score));
    this.text('over-best', this.metres(game.best));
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
  gargoyle: [
    '..G............G..', '..GG..........GG..', '...GG.KKKKKK.GG...', '...KGKMMMMMMKGK...', '....KMMDDDDMMK....',
    '....KMRRMMRRMK....', '....KMRWMMWRMK....', '....KMMMMMMMMK....', '.KK.KMFKFFKFMK.KK.', 'KMMKKMMMMMMMMKKMMK',
    'KMDMKKMMDDMMKKMDMK', 'KMDDMMMDDDDMMMDDMK', '.KMDDMMDDDDMMDDMK.', '..KMMMMMDDMMMMMK..', '..KMMKMMMMMMKMMK..',
    '.KMMMKMMKKMMKMMMK.', '.KFMFKFMKKMFKFMFK.', '.KKKKKKKKKKKKKKKK.'],
  wraith: [
    '.....KKKKKK.....', '...KKPPPPPPKK...', '..KPPPPPPPPPPK..', '.KPPPPPPPPPPPPK.', '.KPKKKPPPPKKKPK.',
    '.KPKRKPPPPKRKPK.', '.KPPKKPPPPKKPPK.', '.KQPPPPPPPPPPQK.', '.KQPPPKKKKPPPQK.', '.KQPPKKKKKKPPQK.',
    '.KQQPPKKKKPPQQK.', '.KQQPPPPPPPPQQK.', '.KQQQPPPPPPQQQK.', '.KVQQQQPPQQQQVK.', '.KVKQQQQQQQQKVK.',
    '.KK.KVQKKQVK.KK.', '.....KVK.KVK....', '......K...K.....'],
  scarab: [
    '.....KKKKKKKKKK.....', '...KKrrrrKrrrrKK....', '..KrraarrKrrrrrrK...', '.KrraarrrKrrrrrddK..', 'KRKrrrrrrKrrrrdddK..',
    'KWRKrrrrrKrrrdddddK.', 'KRRKGGGGGKGGGGGGGGK.', '.KKKKKKKKKKKKKKKKKK.', '..KG.KG..KG..KG.KG..', '.KG..KG..KG..KG..KG.', '.K...K...K...K....K.'],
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
/** Filled pixel disc / ring, one row at a time. */
function disc(c, cx, cy, r, col) {
  for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r - y * y + r * 0.6)); R(c, cx - w, cy + y, w * 2 + 1, 1, col); }
}

const BossArt = {
  sentinel() {
    const cv = makeCanvas(76, 90), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 38 + x, y, w, h, k); R(c, 38 - x - w, y, w, h, k); };
    m(26, 18, 3, 12, PAL.s4); m(29, 14, 2, 8, PAL.s4);
    m(4, 66, 12, 18, PAL.s1); m(5, 66, 3, 18, PAL.s2); m(2, 82, 17, 8, PAL.s2); m(2, 82, 17, 2, PAL.s3); m(3, 71, 14, 4, PAL.g2); m(3, 71, 14, 1, PAL.g4);
    m(24, 42, 10, 22, PAL.s1); m(25, 42, 3, 22, PAL.s2); m(23, 60, 13, 11, PAL.g1); m(23, 60, 13, 3, PAL.g3); m(24, 66, 3, 5, PAL.g3);
    m(0, 34, 19, 34, PAL.c1); m(13, 36, 5, 30, PAL.c2); m(0, 38, 13, 20, PAL.s2); m(0, 38, 11, 3, PAL.s4); m(10, 41, 2, 15, PAL.s3);
    m(0, 57, 19, 3, PAL.g3); m(0, 60, 19, 1, PAL.g0); m(0, 63, 19, 5, PAL.g2); m(0, 63, 19, 1, PAL.g4);
    for (let i = 2; i < 18; i += 4) m(i, 68, 3, 6 - i / 4, PAL.c2);
    m(15, 28, 20, 15, PAL.s2); m(15, 28, 20, 3, PAL.g3); m(17, 32, 16, 2, PAL.s4); m(20, 36, 11, 4, PAL.g2); m(15, 41, 20, 2, PAL.s1);
    m(0, 9, 12, 22, PAL.s2); m(0, 9, 10, 3, PAL.s4); m(9, 12, 3, 17, PAL.s1); m(0, 17, 10, 5, PAL.void); m(3, 18, 4, 3, '#ff4a3a'); m(4, 18, 2, 1, PAL.g4);
    m(0, 24, 1, 7, PAL.void); m(3, 25, 1, 5, PAL.void); m(6, 25, 1, 4, PAL.void); m(0, 14, 12, 2, PAL.g3);
    m(11, 5, 4, 11, PAL.g2); m(14, 0, 3, 9, PAL.g3); m(16, 0, 2, 4, PAL.g4);
    R(c, 36, 0, 4, 12, PAL.c3); R(c, 37, 0, 2, 10, PAL.p1);
    R(c, 34, 44, 8, 10, PAL.g1); R(c, 35, 45, 6, 8, PAL.g3); R(c, 36, 47, 4, 4, PAL.g4);
    return cv;
  },
  warden() {
    const cv = makeCanvas(76, 90), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 38 + x, y, w, h, k); R(c, 38 - x - w, y, w, h, k); };
    for (let y = 28; y < 90; y++) {
      const w = Math.floor(13 + (y - 28) * 0.28);
      for (let x = 0; x < w; x++) {
        if (y > 90 - 4 - ((x * 7 + 3) % 13)) continue;      // torn hem
        const fold = (x + Math.floor(y / 14)) % 7;
        m(x, y, 1, 1, x > w - 3 ? PAL.c3 : fold < 2 ? PAL.b2 : fold < 5 ? PAL.c1 : PAL.c2);
      }
    }
    m(13, 30, 15, 9, PAL.c2); m(13, 30, 15, 2, PAL.p1); m(22, 36, 9, 16, PAL.c1); m(28, 38, 3, 14, PAL.c3);
    m(24, 51, 8, 7, PAL.s3); m(24, 57, 2, 4, PAL.s4); m(27, 57, 2, 5, PAL.s4); m(30, 57, 2, 4, PAL.s4);
    for (let y = 32; y < 74; y += 5) { m(18, y, 3, 3, PAL.s2); m(19, y + 1, 1, 1, PAL.k); }
    m(0, 4, 15, 26, PAL.c2); m(12, 6, 3, 22, PAL.c1); m(0, 2, 11, 3, PAL.c3); m(0, 9, 10, 20, PAL.void); m(9, 8, 2, 20, PAL.g2);
    m(0, 7, 10, 2, PAL.g3); m(3, 15, 5, 3, PAL.g3); m(4, 15, 3, 2, PAL.g4); m(2, 23, 1, 3, PAL.c3); m(5, 22, 1, 3, PAL.c3);
    m(14, 0, 3, 12, PAL.g2); m(17, -2, 3, 9, PAL.g3); m(0, 29, 16, 4, PAL.g3); m(0, 32, 16, 1, PAL.g0);
    R(c, 36, 33, 4, 9, PAL.g2); R(c, 32, 42, 12, 15, PAL.g1); R(c, 33, 43, 10, 13, PAL.g3); R(c, 34, 45, 8, 9, PAL.c3); R(c, 36, 47, 4, 5, PAL.g4);
    return cv;
  },
  sovereign() {
    const cv = makeCanvas(84, 92), c = cv.getContext('2d'), m = (x, y, w, h, k) => { R(c, 42 + x, y, w, h, k); R(c, 42 - x - w, y, w, h, k); };
    for (let i = 0; i < 24; i++) {        // sunburst halo
      const a = i / 24 * Math.PI * 2, len = i % 2 ? 33 : 39;
      for (let r = 27; r < len; r++) R(c, Math.round(42 + Math.cos(a) * r) - 1, Math.round(38 + Math.sin(a) * r) - 1, 2, 2, r > 31 ? PAL.g1 : PAL.g2);
    }
    disc(c, 42, 38, 28, PAL.g2); disc(c, 42, 38, 26, PAL.b2); disc(c, 42, 38, 24, PAL.b1);
    for (let y = 36; y < 92; y++) {
      const w = Math.floor(12 + Math.sqrt(y - 36) * 2.6);
      for (let x = 0; x < w; x++) m(x, y, 1, 1, x > w - 3 ? PAL.g3 : x > w - 5 ? PAL.g1 : x < 6 ? ((y >> 2) % 2 ? PAL.g2 : PAL.g3) : (x + (y >> 3)) % 6 < 2 ? PAL.c1 : PAL.c3);
    }
    m(0, 40, 2, 48, PAL.g4); m(12, 38, 17, 6, PAL.g3); m(12, 38, 17, 2, PAL.g4); m(16, 44, 11, 4, PAL.g1); m(26, 34, 4, 8, PAL.g2);
    m(24, 46, 7, 12, PAL.c2); m(25, 57, 6, 6, PAL.s4);
    m(0, 18, 10, 19, PAL.s4); m(8, 20, 3, 14, PAL.s3); m(3, 25, 5, 3, PAL.void); m(4, 26, 3, 1, PAL.g3); m(0, 33, 4, 1, PAL.c3); m(0, 28, 1, 4, PAL.s3); m(5, 29, 1, 5, PAL.c3);
    m(0, 12, 13, 7, PAL.g3); m(0, 17, 13, 2, PAL.g1); m(0, 12, 13, 1, PAL.g4); m(0, 2, 2, 11, PAL.g3); m(5, 5, 3, 8, PAL.g3); m(11, 3, 3, 10, PAL.g3);
    m(0, 0, 1, 3, PAL.g4); m(6, 3, 1, 3, PAL.p1); m(12, 1, 1, 3, PAL.g4); m(3, 14, 2, 2, PAL.c3); m(9, 14, 2, 2, PAL.c3);
    R(c, 14, 20, 2, 68, PAL.g2); disc(c, 14, 17, 5, PAL.g3); disc(c, 14, 17, 3, PAL.c3); R(c, 13, 15, 2, 2, PAL.p2);
    return cv;
  },
};

class SpriteBank {
  constructor() {
    const S = SHAPES;
    this.run = [0, 1, 2, 1].map(i => spriteFrom(S.body.concat(S.legs[i])));
    this.air = spriteFrom(S.body.concat(S.air));
    this.ghost = tinted(this.air, PAL.t1);
    this.friends = {};
    for (const n in FRIEND_COLOURS) {
      const torso = S[n].concat(S.body.slice(7)), col = FRIEND_COLOURS[n];
      this.friends[n] = { run: [0, 1, 2, 1].map(i => spriteFrom(torso.concat(S.legs[i]), col)), air: spriteFrom(torso.concat(S.air), col) };
    }
    this.lotus = this.makeLotus();
    this.blossom = [0, 1].map(i => this.makeBlossom(i));
    this.words = {};
    this.runFlash = this.run.map(s => tinted(s, '#ffffff'));
    this.airFlash = tinted(this.air, '#ffffff');
    this.gargoyle = outlined(spriteFrom(S.gargoyle), PAL.s4);
    this.wraith = outlined(spriteFrom(S.wraith), PAL.v2);
    this.scarab = outlined(spriteFrom(S.scarab), PAL.p2);
    this.watcher = this.makeWatcher();
    this.saw = [0, 1].map(i => this.makeSaw(i));
    this.boss = {};
    for (const id in BossArt) {
      const s = outlined(BossArt[id](), PAL.k);
      this.boss[id] = { img: s, white: tinted(s, '#ffffff') };
    }
  }
  /** A flat water-lily, the same from above and below, so it can be landed on either way up. */
  makeLotus() {
    const cv = makeCanvas(34, 18), c = cv.getContext('2d');
    const rows = [6, 10, 13, 15, 16, 15, 13, 10, 6];
    rows.forEach((w, i) => { R(c, 17 - w - 1, 4 + i, w * 2 + 2, 1, '#ffffff'); R(c, 17 - w, 4 + i, w * 2, 1, i < 2 || i > 6 ? PAL.f2 : PAL.f1); });
    for (const x of [4, 10, 17, 24, 30]) { const e = Math.abs(x - 17); R(c, x - 2, 3 + (e >> 2), 4, 12 - (e >> 2) * 2, PAL.f2); R(c, x - 1, 5 + (e >> 2), 2, 8 - (e >> 2) * 2, PAL.f1); }
    for (const x of [7, 14, 20, 27]) R(c, x, 6, 1, 6, PAL.f0);
    R(c, 14, 1, 6, 3, '#ffffff'); R(c, 14, 14, 6, 3, '#ffffff'); R(c, 13, 7, 8, 4, PAL.g3); R(c, 15, 8, 4, 2, PAL.g4);
    return cv;
  }
  makeBlossom(f) {
    const cv = makeCanvas(15, 15), c = cv.getContext('2d');
    for (let i = 0; i < 8; i++) { const a = (i + f * 0.5) / 8 * Math.PI * 2; R(c, Math.round(7 + Math.cos(a) * 4.6) - 1, Math.round(7 + Math.sin(a) * 4.6) - 1, 3, 3, '#ffffff'); }
    R(c, 4, 4, 7, 7, '#ffffff'); R(c, 5, 5, 5, 5, PAL.g3); R(c, 6, 6, 2, 2, PAL.g4);
    return cv;
  }
  /** Cached canvas for a floating word. */
  word(text) {
    if (!this.words[text]) PixelFont.draw(this.words[text] = makeCanvas(1, 1), text, 'title');
    return this.words[text];
  }
  makeWatcher() {
    const cv = makeCanvas(32, 32), c = cv.getContext('2d');
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      for (let r = 12; r < 16; r++) R(c, Math.round(15.5 + Math.cos(a) * r) - (r < 14 ? 1 : 0), Math.round(15.5 + Math.sin(a) * r) - (r < 14 ? 1 : 0), r < 14 ? 3 : 1, r < 14 ? 3 : 1, r > 13 ? PAL.s4 : PAL.g2);
    }
    disc(c, 16, 16, 12, PAL.k); disc(c, 16, 16, 11, PAL.c2); disc(c, 16, 16, 9, PAL.s4); R(c, 9, 20, 15, 3, PAL.s3);
    return cv;
  }
  makeSaw(f) {
    const cv = makeCanvas(21, 21), c = cv.getContext('2d');
    for (let i = 0; i < 8; i++) {
      const a = (i + f * 0.5) / 8 * Math.PI * 2;
      for (let r = 6; r < 10; r++) R(c, Math.round(10 + Math.cos(a) * r - (r < 8 ? 1 : 0)), Math.round(10 + Math.sin(a) * r - (r < 8 ? 1 : 0)), r < 8 ? 3 : 2, r < 8 ? 3 : 2, r > 7 ? PAL.s4 : PAL.s3);
    }
    disc(c, 10, 10, 6, PAL.s3); disc(c, 10, 10, 5, PAL.s2); disc(c, 10, 10, 3, PAL.c3); R(c, 9, 9, 3, 3, PAL.g3);
    return cv;
  }
}

/** Paints a section's static architecture once, into its own strip. */
const SegmentPainter = {
  spare: [],
  paint(seg) {
    const cv = seg.canvas || this.spare.pop() || makeCanvas(1, 1);
    cv.width = seg.w; cv.height = CONFIG.VIEW_H;   // also clears
    const c = cv.getContext('2d');
    c.save();
    c.translate(-seg.x, 0);
    this.posts(c, seg);
    for (const s of seg.saws) { R(c, s.x - 1, s.top, 3, s.bot - s.top, PAL.k); for (let y = s.top + 3; y < s.bot; y += 6) R(c, s.x, y, 1, 2, PAL.s2); }
    if (seg.gateX) this.gate(c, seg.gateX, CONFIG.ARENA_CEIL, CONFIG.ARENA_FLOOR);
    this.slabs(c, seg, 1); this.slabs(c, seg, -1);
    for (const w of seg.walls) this.wall(c, w);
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
  spikes(c, s) {
    const at = (off, h) => (s.side > 0 ? s.y - off - h : s.y + off);
    for (let i = 0; i < s.count; i++) {
      const x = s.x + i * 8;
      for (let r = 0; r < 12; r++) { const w = Math.max(1, Math.round((12 - r) * 0.6)); R(c, x + 4 - Math.ceil(w / 2), at(r, 1), w, 1, r > 8 ? '#ffffff' : r > 3 ? PAL.s4 : PAL.s3); if (w > 2) R(c, x + 4 + Math.floor(w / 2) - 1, at(r, 1), 1, 1, PAL.s2); }
    }
    R(c, s.x, at(0, 2), s.count * 8, 2, PAL.g2);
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
    this.far = ROOMS.map((_, i) => this.paintFar(i));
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
  /** Seen only through the open colonnades: evening sky, far pillars, garden hedges. */
  paintFar(room) {
    const [cv, c] = this.tile(this.farW);
    this.sunset(c, 0, 0, this.farW, 210, room + 3);
    R(c, 0, 0, this.farW, 270, 'rgb(24 4 14 / .55)');
    for (let x = 0; x < this.farW; x += 8) { const h = 20 + Math.round(8 * Math.sin(x / 256 * Math.PI * 6) + 5 * Math.sin(x / 256 * Math.PI * 14)); R(c, x, 200 - h, 8, h + 70, '#241420'); }
    for (const x of [30, 158]) { R(c, x, 0, 14, 270, '#2c1018'); R(c, x + 2, 0, 3, 270, '#3c1820'); R(c, x - 3, 66, 20, 4, '#3c1820'); }
    return cv;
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
      for (const x of [10, 90, 170, 250]) this.pillar(c, x);
      this.wisteria(c, 36, 48); this.wisteria(c, 196, 48); this.reeds(c, 134, 186, 74); this.reeds(c, 144, 186, 52); this.reeds(c, 292, 186, 64); this.planter(c, 38, 44, 0); this.planter(c, 200, 40, 1);
    } else {                                // golden court
      this.boards(c, 0, W);
      this.window(c, 34, 74, 45, 76, 9); this.window(c, 194, 74, 45, 76, 11); this.doorway(c, 118);
      this.pillar(c, 0); this.pillar(c, 88); this.pillar(c, 166); this.pillar(c, 252);
      this.lantern(c, 292, 90); for (const x of [44, 204]) this.planter(c, x - 6, 40, 2);
      for (let x = 0; x < W; x += 20) { R(c, x + 3, 60, 14, 1, '#8a6220'); R(c, x + 9, 61, 2, 4, '#6b4713'); R(c, x + 8, 65, 4, 2, '#a87c34'); }
    }
    this.dado(c, W);
    return cv;
  }
}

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
    const cw = Math.max(1, window.innerWidth), ch = Math.max(1, window.innerHeight), H = CONFIG.VIEW_H;
    this.W = clamp(Math.round(H * cw / ch), CONFIG.VIEW_W_MIN, CONFIG.VIEW_W_MAX);
    const scale = Math.min(cw / this.W, ch / H);
    this.S = clamp(Math.round(scale * (window.devicePixelRatio || 1)), 1, 4);
    this.canvas.width = this.W * this.S; this.canvas.height = H * this.S;
    this.canvas.style.width = this.W * scale + 'px'; this.canvas.style.height = H * scale + 'px';
    this.ctx.imageSmoothingEnabled = false;
    const u = Math.max(scale, Math.min(1.9, cw / 250, ch / 190));
    document.documentElement.style.setProperty('--u', u.toFixed(3) + 'px');
    this.originX = Math.round(this.W * CONFIG.PLAYER_SCREEN);
  }
  /** Round to a real canvas pixel, so everything moves in step without shimmer. */
  snap(v) { return Math.round(v * this.S) / this.S; }
  img(img, x, y) { this.ctx.drawImage(img, this.snap(x), this.snap(y)); }
  rect(x, y, w, h, col) { this.ctx.fillStyle = col; this.ctx.fillRect(this.snap(x), this.snap(y), w, h); }

  /** Distance from player to boss that keeps the boss on screen. */
  bossOffset() { return Math.min(330, this.W - this.originX - 54); }

  layer(pick, tileW, factor, cam) {
    const off = this.snap(cam * factor);
    for (let i = Math.floor(off / tileW); i * tileW - off < this.W; i++) this.ctx.drawImage(pick(i * tileW / factor), i * tileW - off, 0);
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
    this.layer(x => b.far[roomAt(x)], b.farW, 0.2, cam);
    this.layer(x => b.mid[roomAt(x)], b.midW, 0.45, cam);

    const segs = game.world.segments;
    for (const s of this.owned) if (!segs.includes(s)) { SegmentPainter.release(s); this.owned.delete(s); }
    for (const s of segs) {
      if (s.x > cam + this.W || s.x + s.w < cam) continue;
      if (!s.canvas || s.dirty) { SegmentPainter.paint(s); this.owned.add(s); }
      c.drawImage(s.canvas, s.x - cam, 0);
    }
    for (const s of segs) {
      if (s.x > cam + this.W + 60 || s.x + s.w < cam - 60) continue;
      for (const h of s.hazards) if (h.kind !== 'spikes' && !h.taken) { h.place(px); this.hazard(h, cam, t); }
    }
    if (game.boss) this.boss(game.boss, cam, t, game);
    this.shots(game, cam, alpha, t);
    this.friends(game, px - cam);
    if (game.state !== 'dying' && game.state !== 'over') this.player(p, px - cam, py, game);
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
    if (away > 60) return;
    c.save();
    c.globalAlpha = away < 14 ? 0.3 : 0.18;
    c.translate(this.snap(x), this.snap(2 * face - y));
    c.scale(1, -sy);
    c.drawImage(img, -7, -11);
    c.restore();
  }

  friends(game, x) {
    const c = this.ctx, A = this.art.friends, put = (m, px, sy) => {
      const img = m.air || m.t !== undefined ? A[m.name].air : A[m.name].run[Math.floor(m.run) % 4];
      c.save(); c.translate(this.snap(px), this.snap(m.y)); c.scale(1, Math.abs(sy) < 0.2 ? 0.2 * m.g : sy); c.drawImage(img, -7, -11); c.restore();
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

  hazard(h, cam, t) {
    const x = h.cx - cam;
    if (x < -40 || x > this.W + 40) return;
    const c = this.ctx, A = this.art;
    if (h.kind === 'blossom') {
      this.diamond(x, h.cy, 9 + Math.floor(t * 4) % 2, PAL.g0);
      this.img(A.blossom[Math.floor(t * 5) % 2], x - 7, h.cy - 7 + Math.sin(t * 4 + h.x0) * 1.5);
      return;
    }
    if (h.kind === 'saw') { this.img(A.saw[Math.floor(t * 16) % 2], x - 10, h.cy - 10); return; }
    if (h.kind === 'watcher') {
      const y = h.cy;
      this.img(A.watcher, x - 16, y - 16);
      const look = clamp((this.originX - x) / 60, -1, 1) * 4;
      this.rect(x - 4 + look, y - 5, 9, 11, PAL.c3); this.rect(x - 2 + look, y - 5, 4, 11, PAL.k); this.rect(x + 1 + look, y - 3, 2, 2, '#ffffff');
      return;
    }
    const s = A[h.kind], up = h.side < 0, flip = h.kind === 'scarab' && h.dir > 0;
    const bob = h.kind === 'gargoyle' ? 0 : h.kind === 'wraith' ? 0 : Math.floor(t * 10) % 2;
    c.save();
    c.translate(this.snap(x), this.snap(h.cy));
    c.scale(flip ? -1 : 1, up ? -1 : 1);
    c.drawImage(s, -(s.width >> 1), h.side ? Math.round(h.bh / 2) + 1 - s.height - bob : -(s.height >> 1));
    c.restore();
  }

  boss(b, cam, t, game) {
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
    const jolt = b.flash > 0 ? 3 : b.casting > 0 ? -Math.round(b.casting * 4) : 0;
    if (b.type.hover) this.img(img, x + jolt, y);
    else {
      // The Sentinel marches backwards in front of you: body bobs, legs alternate.
      const cut = 67, w = img.width, half = w >> 1, step = Math.sin(b.stride * Math.PI), bob = Math.round(Math.abs(step) * 2);
      for (const [sx, k] of [[0, step], [half, -step]]) c.drawImage(img, sx, cut, half, img.height - cut, this.snap(x + jolt + sx + Math.round(k * 3)), this.snap(y + cut - Math.max(0, Math.round(k * 6))), half, img.height - cut);
      c.drawImage(img, 0, 0, w, cut + 2, this.snap(x + jolt), this.snap(y - bob), w, cut + 2);
    }
    if (b.type.id === 'warden') for (const s of [-1, 1]) {      // orbiting lanterns
      const ox = bx + Math.cos(t * 1.6 + s) * 34, oy = b.y + s * 34 + Math.sin(t * 2.3) * 5;
      this.rect(ox - 3, oy - 4, 7, 9, PAL.g1); this.rect(ox - 2, oy - 3, 5, 7, PAL.g3); this.rect(ox - 1, oy - 1, 3, 3, PAL.g4);
    }
  }

  shots(game, cam, alpha, t) {
    const b = game.boss;
    if (b && b.state === 'attack') for (const s of b.shots) {
      // Telegraph: a sigil that closes in on the muzzle, and its lane marked out.
      const left = s.t - b.time;
      if (s.fired || left > b.tele) continue;
      const f = 1 - left / b.tele, x = this.playerX + b.muzzle, gold = s.kind !== 'bolt';
      const [hot, dim, mid] = s.kind === 'lotus' ? [PAL.f1, PAL.f0, PAL.f2] : gold ? [PAL.g3, PAL.g1, PAL.g4] : [PAL.v2, PAL.v1, PAL.v3], r = Math.round(18 - f * 11);
      for (let lx = x - 16; lx > this.originX - 40; lx -= 12) this.rect(lx, s.y - (gold ? 1 : 0), 6, gold ? 2 : 1, Math.floor(t * 12) % 2 || f > 0.75 ? hot : dim);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + t * 3; this.rect(x + Math.cos(a) * r - 1, s.y + Math.sin(a) * r - 1, 3, 3, hot); }
      const core = Math.round(f * (gold ? 6 : 4));
      this.rect(x - core, s.y - core, core * 2, core * 2, mid);
    }
    for (const q of game.projectiles.pool) {
      if (!q.active) continue;
      const x = lerp(q.prevX, q.x, alpha) - cam, y = lerp(q.prevY, q.y, alpha);
      if (x < -30 || x > this.W + 30) continue;
      if (q.reflected) {
        for (let i = 3; i > 0; i--) this.rect(x - q.vx * 0.014 * i - 3, y - q.vy * 0.014 * i - 3, 7 - i, 7 - i, i > 1 ? PAL.t1 : PAL.t2);
        this.diamond(x, y, 8, PAL.t2); this.diamond(x, y, 5, PAL.t3);
      } else if (q.counter === 'stomp') {
        const bob = Math.floor(t * 6) % 2;
        for (let i = 1; i < 4; i++) this.rect(x + 14 + i * 6, y - 1 + (Math.floor(t * 12 + i) % 3) - 1, 3, 2, i > 1 ? PAL.f0 : PAL.f1);
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) this.rect(x - i, y + s * (15 + bob) - s * i, i * 2 + 1, 1, '#ffffff');   // "land here" from either side
        this.img(this.art.lotus, x - 17, y - 9);
      } else if (q.counter) {
        const r = 9 + (Math.floor(t * 10) % 2);
        for (let i = 1; i < 4; i++) this.rect(x + 6 + i * 5, y - 2 + (Math.floor(t * 14 + i) % 3) - 1, 3, 3, i > 1 ? PAL.g1 : PAL.g2);
        this.diamond(x, y, r + 2, PAL.c2); this.diamond(x, y, r, PAL.g3); this.diamond(x, y, 5, PAL.g4); this.rect(x - 1, y - 1, 3, 3, '#ffffff');
      } else {
        this.rect(x - 6, y - 4, 14, 8, PAL.v1); this.rect(x - 7, y - 3, 13, 6, PAL.v2); this.rect(x - 7, y - 2, 8, 4, PAL.v3);
        this.rect(x + 8, y - 2, 4, 3, PAL.v1); this.rect(x + 14, y - 1, 3, 1, PAL.v1);
      }
    }
  }
  diamond(x, y, r, col) { for (let i = -r; i <= r; i++) { const w = r - Math.abs(i); this.rect(x - w, y + i, w * 2 + 1, 1, col); } }

  player(p, x, y, game) {
    const c = this.ctx, A = this.art, air = p.surface === 0;
    const f = Math.abs(p.flip) < 0.2 ? 0.2 * (p.g || 1) : p.flip, frame = Math.floor(p.run) % 4;
    const moving = game.state !== 'play' || game.speed > 1 || air || game.phase === 'boss';
    if (game.rescuing && Math.floor(game.clock * 16) % 2) c.globalAlpha = 0.45;
    const put = (img, px, py, sy) => { c.save(); c.translate(this.snap(px), this.snap(py)); c.scale(1, sy); c.drawImage(img, -7, -11); c.restore(); };
    if (air && p.since < 0.4) for (const i of [5, 2]) { c.globalAlpha = i > 2 ? 0.25 : 0.5; put(A.ghost, x - i * 4, p.trail[i], f); }
    c.globalAlpha = game.rescuing && Math.floor(game.clock * 16) % 2 ? 0.45 : 1;
    // Scarf: a ribbon that lags behind the head.
    for (let i = 1; i < 8; i++) {
      const wave = Math.sin(game.clock * 11 - i * 0.9) * 1.6, lag = clamp(p.trail[Math.min(23, i)] - y, -26, 26);
      this.rect(x - 4 - i * 3, y - 3 * f + lag * 0.8 + wave, 3, i > 5 ? 1 : 2, i % 3 === 2 ? PAL.t3 : PAL.t2);
    }
    const flash = p.flash > 0 && Math.floor(p.flash * 8) % 2;
    const img = air ? (flash ? A.airFlash : A.air) : (flash ? A.runFlash : A.run)[moving ? frame : 2];
    const sq = p.squash > 0.5 ? 0.88 : 1;
    put(img, x, y + (sq < 1 ? p.g : 0), f * sq);
    c.globalAlpha = 1;
    this.reflection(img, x, y, f, game.world.levels(p.x), p.g);
    if (game.rescuing) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + game.clock * 6; this.rect(x + Math.cos(a) * 17 - 1, y + Math.sin(a) * 17 - 1, 3, 3, i % 2 ? PAL.t3 : PAL.g3); }
    if (p.reflecting && (game.phase === 'boss')) {
      const k = p.since / CONFIG.REFLECT_WINDOW, r = 15 + Math.round(k * 5);
      for (let i = -5; i <= 5; i++) { const a = i / 5 * 1.25; this.rect(x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 2, k < 0.6 ? PAL.g4 : PAL.g2); }
    }
  }
}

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
    this.validator = new TrajectoryValidator();   // reused by every boss and rescue
    this.ahead = new TravelEnv();
    this.popups = [];
    this.taught = {};                             // shot kinds already explained
    this.best = parseInt(Storage.get('best-run'), 10) || 0;
    this.clock = 0; this.acc = 0; this.state = 'title';
    this.begin(World.fresh(this.newSeed()));
    this.ui.title(this.best);
  }
  /** Exercise boss validation once at load, so the first real attack causes no hitch. */
  warmUp() {
    const arena = { floorY: CONFIG.ARENA_FLOOR, ceilY: CONFIG.ARENA_CEIL };
    for (let i = 0; i < 6; i++) new Boss(i % 3, arena, 290, new RNG(i), this.validator).chooseAttack(this);
  }
  newSeed() { return (Math.random() * 4294967296) >>> 0; }

  begin(world) {
    this.world = world;
    this.player = new Player(0, world.levels(0).floor - HH);
    this.boss = null; this.phase = 'run'; this.speed = 0; this.cause = 0; this.queued = false; this.acc = 0;
    this.rescue = 0; this.rescuing = false;
    this.stats = { bosses: 0, counters: 0, bonus: 0 };
    this.distance = 0;
    this.tier = 1;
    this.encounters.reset(); this.party.reset();
    this.projectiles.clear(); this.particles.clear(); this.popups.length = 0;
    this.ui.boss(null);
    this.ui.clearNotice();
  }
  /** What the HUD shows and what "best" compares: metres run plus metres earned by risk. */
  get score() { return this.distance + this.stats.bonus; }

  startRun(seed) {
    this.begin(World.fresh(seed === undefined ? this.newSeed() : seed));
    this.state = 'play';
    this.ui.show('none');
    this.audio.unlock(); this.audio.play('start');
  }
  pause() { if (this.state === 'play') { this.state = 'paused'; this.ui.show('pause'); } }
  resume() { if (this.state === 'paused') { this.state = 'play'; this.queued = false; this.ui.show('none'); } }

  /** The one action: SPACE / UP / tap. `strong` is false for a stray tap on a menu backdrop. */
  action(strong) {
    this.audio.unlock();
    if (this.state === 'title') this.startRun();
    else if (this.state === 'play') this.queued = true;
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
  onShave(x, y) {
    if (this.rescuing) return;
    this.reward(CONFIG.SHAVE_BONUS, CONFIG.SHAVE_CHARGE, 'CLOSE ', this.player.x, this.player.y - 20);
    this.audio.play('shave');
    this.particles.burst((x + this.player.x) / 2, (y + this.player.y) / 2, 8, 110, [PAL.g4, PAL.t3], 0.25, 2, 0);
  }
  onBlossom(h) {
    h.taken = true;
    this.reward(CONFIG.BLOSSOM_BONUS, CONFIG.BLOSSOM_CHARGE, '', h.cx, h.cy - 10);
    this.audio.play('bloom');
    this.particles.burst(h.cx, h.cy, 16, 100, ['#ffffff', PAL.g3, PAL.g4], 0.5, 2, 60);
  }
  startBoss(index) {
    this.boss = new Boss(index, { floorY: CONFIG.ARENA_FLOOR, ceilY: CONFIG.ARENA_CEIL },
      this.view ? this.view.bossOffset() : 290, new RNG(this.newSeed()), this.validator);
    this.boss.playerX = this.player.x;
    this.ui.boss(this.boss);
    this.ui.notice(this.boss.name, 'BEAT IT TO WIN A FRIEND', 1.8);
    this.kick(0.6, 0.5, PAL.g4);
    this.audio.play('gate');
  }
  onBossFire(s) {
    this.audio.play(s.kind === 'bolt' ? 'shot' : 'heavy');
    if (!this.taught[s.kind]) {
      this.taught[s.kind] = true;
      const lesson = { bolt: ['VIOLET', 'GET OUT OF ITS WAY'], charged: ['GOLD', 'SWITCH GRAVITY JUST AS IT REACHES YOU'], lotus: ['LOTUS', 'FALL ONTO IT AS IT PASSES'] }[s.kind];
      this.ui.notice(lesson[0], lesson[1], 1.9);
    }
    this.particles.burst(this.player.x + this.boss.muzzle, s.y, 8, 70,
      { bolt: [PAL.v2, PAL.v3], charged: [PAL.g3, PAL.g4], lotus: [PAL.f1, PAL.f2] }[s.kind], 0.3, 2, 0);
  }
  /** A shot was sent back, by reflection or by being landed on. */
  onCounter(p, stomped) {
    this.stats.counters++;
    this.player.flash = 1;
    this.kick(0.7, 0.35, PAL.g4);
    this.audio.play(stomped ? 'stomp' : 'reflect');
    this.particles.burst(p.x, p.y, 22, 190, stomped ? [PAL.f1, PAL.f2, '#ffffff'] : [PAL.t2, PAL.t3, PAL.g4], 0.4, 3, 0);
  }
  onBossHit(p) {
    const b = this.boss, dead = b.damage();
    this.particles.burst(p.x, p.y, 26, 170, [PAL.t2, PAL.g3, PAL.p1], 0.6, 3, 260);
    this.kick(1, 0, null);
    this.audio.play('hurt');
    this.ui.boss(b);
    if (!dead) return;
    this.stats.bosses++;
    this.clearShots();
    this.phase = 'victory';
    this.encounters.clear(this);
    this.kick(1.6, 0.8, PAL.g4);
    this.audio.play('win');
    if (this.party.full) {
      this.stats.bonus += CONFIG.FULL_PARTY_BONUS;
      this.ui.notice('VICTORY', `YOUR PARTY IS FULL. +${CONFIG.FULL_PARTY_BONUS} M`, 2.2);
    } else {
      this.ui.notice('VICTORY', `${this.party.join().toUpperCase()} JOINS YOU: ONE EXTRA LIFE`, 2.2);
      this.audio.play('friend');
    }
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
    this.ui.notice('SAVED', `${friend.name.toUpperCase()} CLEARED THE WAY`, 1.6);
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
    this.ahead.beginAcross(this.world.segments, this.player.x, 1.2, Difficulty.speed);
    if (this.validator.search([Plan.from(this.player)], this.ahead, { gap: 0.25, jitter: Difficulty.jitterTicks(d), pad: CONFIG.HAZARD_PAD }).ok) this.rescuing = false;
    else { this.rescue = 0.1; this.shatter(this.speed * 0.5); }
  }

  die(cause) {
    const p = this.player;
    this.cause = cause; this.state = 'dying'; this.dying = 0.75;
    this.kick(1.8, 0.8, PAL.c3);
    this.audio.play('die');
    this.particles.burst(p.x, p.y, 60, 230, [PAL.t2, PAL.t3, PAL.s4, PAL.c3], 0.8, 4, 420);
    this.record = Math.floor(this.score) > this.best;
    if (this.record) { this.best = Math.floor(this.score); Storage.set('best-run', String(this.best)); }
  }

  /** Close shaves and blossoms, judged on the same surroundings the physics just used. */
  tickRisks(env) {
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

  /** One fixed physics step. */
  tick() {
    const p = this.player, w = this.world;
    if (this.queued) {
      this.queued = false;
      p.switchGravity();
      this.audio.play(p.g < 0 ? 'up' : 'down');
      for (let i = 0; i < 10; i++) this.particles.add(p.x + (i - 5) * 1.6, p.y - p.g * HH, (Math.random() - 0.5) * 60 - 20, -p.g * (20 + Math.random() * 70), 0.32, 2, i % 3 ? PAL.t2 : PAL.t3, 0);
    }
    this.speed = w.speedAt(p.x);
    p.prevX = p.x; p.prevY = p.y;
    const dx = this.speed * DT, nx = p.x + dx;
    w.env.gather(w.segments, p.x, nx);
    const { death, landed } = p.tick(w.env, this.speed, this.rescuing ? w.levels(nx) : null);
    p.x = nx;
    this.distance = p.x / CONFIG.UNITS_PER_M;
    this.tier = Difficulty.tier(p.x);
    if (this.rescuing) this.tickRescue();
    if (death) { this.strike(death); if (this.state !== 'play') return; }
    else this.tickRisks(w.env);
    if (landed) {
      this.audio.play('land');
      for (let i = 0; i < 7; i++) this.particles.add(p.x - 4 + i, p.y + p.g * HH, (Math.random() - 0.7) * 90, -p.g * Math.random() * 45, 0.28, 2, i % 2 ? PAL.rail : PAL.p2, 0);
    }
    this.party.update(p, this.speed);
    if (this.projectiles.update(this, dx) && this.phase === 'boss' && !this.rescuing) { this.strike(DEATH.SHOT); if (this.state !== 'play') return; }
    if (this.boss) {
      const b = this.boss;
      b.update(this);
      if (b.state === 'dead' && Math.random() < 0.12) this.particles.burst(b.x + (Math.random() - 0.5) * 50, b.y + (Math.random() - 0.5) * 70, 10, 120, [PAL.g3, PAL.g4, PAL.c3], 0.5, 4, 100);
      else if (b.state !== 'dead' && Math.random() < 0.15) this.particles.add(b.x + (Math.random() - 0.5) * 34, b.type.hover ? b.y + b.type.h / 2 : b.arena.floorY - 2, -30, -20 * Math.random(), 0.5, 3, b.type.hover ? PAL.f1 : PAL.rail, b.type.hover ? 60 : 0);
    }
    this.encounters.update(this, dx);
    w.ensure(p.x, 1);
    w.cull(p.x);
  }

  /** Advance by real time. Physics runs in whole ticks; the remainder is interpolated. */
  update(dt) {
    dt = Math.min(dt, CONFIG.MAX_FRAME);
    if (this.state === 'paused') return;
    this.clock += dt;
    if (this.state === 'play') {
      this.acc += dt;
      while (this.acc >= DT && this.state === 'play') { this.tick(); this.acc -= DT; }
      this.ui.hud(this);
    } else if (this.state === 'dying') {
      this.acc = DT;
      if ((this.dying -= dt) <= 0) { this.state = 'over'; this.ui.clearNotice(); this.ui.boss(null); this.ui.over(this, this.record); }
    } else if (this.state === 'title') this.player.run += 150 * dt / 13;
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
  const game = new Game({ renderer, ui, audio }), on = (id, fn) => document.getElementById(id).addEventListener('click', e => { e.currentTarget.blur(); fn(); });

  const ACTION = new Set(['Space', 'ArrowUp', 'Enter', 'NumpadEnter']);
  const held = new Set();
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) game.state === 'paused' ? game.resume() : game.pause(); return; }
    if (e.code === 'KeyM') { if (!e.repeat) mute(); return; }
    if (!ACTION.has(e.code)) return;
    // A button reached with Tab keeps its native Enter/Space behaviour.
    if (e.target instanceof HTMLButtonElement && e.code !== 'ArrowUp') return;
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
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    game.action(false);
  });
  for (const type of ['touchmove', 'gesturestart', 'dblclick']) document.addEventListener(type, e => e.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());

  const mute = () => { const m = audio.toggle(); document.getElementById('btn-mute').classList.toggle('is-off', m); };
  document.getElementById('btn-mute').classList.toggle('is-off', audio.muted);
  on('btn-mute', mute);
  on('btn-pause', () => game.pause());
  on('btn-resume', () => game.resume());
  on('btn-quit', () => game.startRun());
  on('btn-retry', () => game.startRun());

  const resize = () => game.resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(); });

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

const API = { CONFIG, DEATH, Difficulty, World, Game, Boss, Plan, Env, TravelEnv, ArenaEnv, TrajectoryValidator, CollisionSystem, Projectile, PATTERNS, BOSS_TYPES, ATTACKS, Party, RNG };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else window.CrimsonVault = Object.assign(API, { game: boot() });
})();
