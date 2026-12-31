'use strict';
// Run with node tools/simulate.js. Assumes neutral lane preference and uninterrupted travel.
const { World, Difficulty, ROOMS, ENEMIES, PATTERNS } = require('../game');
const assert = require('node:assert/strict');
const species = new Map();
for (const e of ENEMIES) for (const k of [...Object.keys(e.hazards || {}), ...Object.keys(e.movers || {})]) species.set(k, e);
const add = (table, k) => table[k] = (table[k] || 0) + 1;
const openings = {}, counts = {}, encounters = {}, pairs = {}, delays = [];
let familiar = 0, fallback = 0, total = 0, intros = 0, attempts = 0, rushed = 0, blooms = 0;
for (let seed = 1; seed <= 300; seed++) {
  const w = World.fresh(seed);
  for (let x = 0; w.segments.filter(s => s.pattern !== 'recovery').length < 2; x += Difficulty.speed(x) / 120) w.ensure(x);
  const [a, b] = w.segments.filter(s => s.pattern !== 'recovery').map(s => s.pattern);
  add(openings, a);
  if ([a,b].includes('island') && [a,b].some(s => s.endsWith('Wall'))) familiar++;
}
const rows = ROOMS.map(r => ({ room:r.name, land:0, fav:0, exclusive:0, enemy:0, mixed:0, empty:0 }));
for (let seed = 1; seed <= 60; seed++) {
  const w = World.fresh(seed), seen = new Set();
  for (let x = 0; x < 79200; x += Difficulty.speed(x) / 60) w.ensure(x);
  fallback += w.gen.stats.fallbacks;
  attempts += w.gen.stats.attempts;
  rushed += w.gen.stats.rushed;
  for (let i = 0; i < 12; i++) {
    const sections = w.segments.filter(s => s.x >= i*6600 && s.x < (i+1)*6600);
    const r = rows[w.order[i]], before = r.enemy;
    if (i) delays.push((sections[0].x - i*6600) / Difficulty.speed(i*6600));
    for (const s of sections) {
      assert.equal(s.theme, w.order[i]);
      if (s.entry) {
        assert.equal(w.visibleRoom(s.x + 24), s.theme);
        assert.notEqual(w.visibleRoom(s.x + 23), s.theme);
      }
      if (s.pattern === 'recovery') continue;
      total++;
      add(counts, s.pattern);
      const foes = new Set([...s.hazards, ...s.movers].map(h => species.get(h.kind)).filter(Boolean));
      assert.deepEqual([...foes].map(e => e.name).sort(), [...s.foes].sort());
      if (s.intro) {
        assert.equal(foes.size, 1);
        assert.ok(!s.loose && !s.spikes.length && !s.hazards.some(h => h.pickup && h !== s.prize));
      }
      for (const m of s.movers) if (m.kind === 'bloom') {
        blooms++;
        assert.ok(m.yAt(m.x - m.w) > m.yAt(m.x));
        assert.equal(m.yAt(m.x + m.w), m.yAt(m.x + m.w * 2));
      }
      if (!foes.size) {
        r.land++;
        if (ROOMS[s.theme].favours.includes(s.pattern)) r.fav++;
        if (PATTERNS[s.pattern].room != null) {
          assert.equal(PATTERNS[s.pattern].room, s.theme);
          r.exclusive++;
        }
      } else r.enemy++;
      if (foes.size > 1) {
        r.mixed++;
        add(pairs, s.pattern);
        for (const e of foes) assert.ok(seen.has(e));
      }
      for (const e of foes) {
        assert.ok(e.rooms.includes(r.room));
        add(encounters, e.name);
        if (!seen.has(e) && s.intro) intros++;
        assert.equal(s.intro, !seen.has(e));
        seen.add(e);
      }
    }
    if (r.enemy === before) r.empty++;
  }
}
delays.sort((a,b) => a-b);
console.table(rows);
console.log({openings, familiar, total, attempts, fallback, rushed, intros, blooms, pairs, encounters, counts,
  boundaryToSectionSeconds:[delays[330],delays[594],delays.at(-1)]});
