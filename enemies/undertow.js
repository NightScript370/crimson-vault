/* UNDERTOW: as tall as the corridor. It keeps pace ahead of you, and pins you to your walkway with a beam of dark.
   One switch only shortens the beam. A second, while it is short, gets you across. Three crossings beat it.
   What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { DT, PAL, clamp } = kit;

  const CROSSINGS = 3, STAY = 40;                 // to beat it, and seconds before it gives up
  const SHORT = 0.9;                              // seconds the beam stays short after the first switch
  const BACK = 0.2;                               // seconds before the beam returns that the runner is turned the right way up again
  const FREE = 1.2;                               // seconds after a crossing before it takes hold again
  const REWARD = 3;                               // daisies

  /**
   * state: come (it is on its way), hold, short (one more switch gets away), cross (on the way over), free, beaten, leave.
   * `reach` is the length of the beam: 1 takes in the player.
   */
  const haunt = {
    min: 0.2, every: [55, 90],                   // seconds of running between visits
    begin: (game, gate) => ({ state: 'come', gate, time: 0, stay: 0, count: 0, reach: 0, side: game.player.g, near: 0 }),

    /** The player wants to switch. True if it does not let them. */
    press(game, u) {
      if (u.state !== 'hold' || game.rescuing) {
        if (u.state === 'short') { u.state = 'cross'; u.time = 0; u.to = -game.player.g; game.audio.play('tear'); }
        return false;
      }
      u.state = 'short'; u.time = 0;
      game.audio.play('strain'); game.kick(0.3, 0, null);
      return true;
    },

    /** False once it is gone. */
    tick(game, u) {
      const p = game.player, go = s => { u.state = s; u.time = 0; };
      u.time += DT;
      const leaving = u.state === 'leave' || u.state === 'beaten';
      u.near = clamp(u.near + (leaving ? -DT * 1.6 : DT * 0.7), 0, 1);
      if (u.state !== 'come' && !leaving && (u.stay += DT) > STAY && u.state !== 'cross') { go('leave'); game.ui.notice('UNDERTOW', 'IT SINKS BACK INTO THE DARK', 1.6); }
      if (u.state === 'come' && p.x >= u.gate) { go('hold'); game.audio.play('grip'); game.teach('undertow', 'UNDERTOW', 'SWITCH TWICE, QUICKLY, TO BREAK AWAY'); }
      else if (u.state === 'short' && u.time > SHORT) { go('hold'); game.audio.play('grip'); }
      else if (u.state === 'cross' && p.surface && u.time > 0.1) {
        if (p.surface !== u.to) go('hold');       // they turned back
        else {
          u.count++; go('free');
          game.audio.play('tear'); game.kick(0.6, 0, null);
          game.particles.burst(p.x + 30, p.y, 16, 130, [PAL.v1, PAL.v2, PAL.v3], 0.5, 3, 0);
          if (u.count >= CROSSINGS) {
            go('beaten');
            game.audio.play('win'); game.kick(1, 0.4, PAL.v3);
            game.addFlowers(REWARD);
            game.reward(20, 0, '', p.x, p.y - p.g * 30);
            game.ui.notice('UNDERTOW BEATEN', game.party.rival ? `+${REWARD} DAISIES` : 'THE NEXT GUARDIAN STIRS', 2);
          }
        }
      } else if (u.state === 'free' && u.time > FREE) { go('hold'); game.audio.play('grip'); }
      else if (u.state === 'cross' && u.time > 3) go('hold');
      if (game.rescuing && u.state === 'short') go('hold');
      if (u.state === 'hold') u.side = p.g;
      const want = u.state === 'hold' ? 1 : u.state === 'short' ? 0.42 + 0.25 * Math.max(0, u.time / SHORT - 0.6) : 0;
      u.reach += clamp(want - u.reach, -DT * 7, DT * 3);
      // They turn over, strain harder and harder against it, and are flung back just before it takes hold.
      const straining = u.state === 'short' && u.time < SHORT - BACK;
      if (p.twist && !straining && u.state === 'short') {
        p.squash = 1; game.audio.play('land');
        game.particles.burst(p.x, p.y + p.g * 12, 8, 80, [PAL.v2, PAL.v3], 0.3, 2, 0);
      }
      p.twist = straining;
      p.tremble = straining ? 1 + 2 * u.time / (SHORT - BACK) : 0;
      return !(leaving && u.time > 1.2);
    },

    /** Behind the terrain, so that it never hides anything that hurts. */
    draw(view, u, game, t) {
      const c = view.ctx, W = view.W, x = Math.round(W - 30 + (1 - u.near) * 90), beaten = u.state === 'beaten', shake = beaten ? Math.floor(t * 40) % 2 * 4 - 2 : 0;
      const mid = 131, top = u.side > 0 ? mid : 0, tall = u.side > 0 ? 270 - mid : mid, from = view.originX - 34, span = x - from;
      if (u.reach > 0.01) {
        const len = span * u.reach, n = 14;
        for (let i = 0; i < n; i++) {             // darkest at its hand, in steps
          const a = Math.min(0.92, 0.3 + 0.65 * (1 - i / n));
          c.globalAlpha = a; view.rect(x - len * (i + 1) / n, top, len / n + 1, tall, '#000000');
        }
        c.globalAlpha = 1;
        for (let i = 0; i < 16; i++) {            // motes drawn along it
          const k = (i * 0.137 + t * 0.9) % 1, y = top + 10 + (i * 47) % (tall - 20);
          view.rect(x - len * (1 - k), y, 7, 1, i % 3 ? PAL.v1 : PAL.v2);
        }
        const tip = x - len;
        for (let i = 0; i < tall; i += 6) view.rect(tip - 2 - Math.floor(Math.abs(Math.sin(i * 0.6 + t * 9)) * 6), top + i, 6, 4, u.state === 'short' ? PAL.v3 : PAL.v1);
      }
      // A tall cloak that ripples from top to bottom.
      c.globalAlpha = beaten ? Math.max(0, 1 - u.time) : 0.94;
      for (let y = 0; y < 270; y += 5) {
        const w = 26 + Math.sin(y * 0.05 + t * 3) * 5 + Math.abs(y - 135) * 0.06, X = x + shake;
        view.rect(X - w - 2, y, w * 2 + 60, 5, PAL.v1); view.rect(X - w, y, w * 2 + 60, 5, '#0a0412');
        if (y % 15 === 0) view.rect(X - w + 8, y, 3, 10, '#1c0c30');
      }
      const fy = mid + Math.sin(t * 1.7) * 5, X = x + shake, open = Math.floor(t * 2.3) % 7;
      for (const s of [-1, 1]) { view.rect(X - 6 + s * 9 - 4, fy - 6, 9, open ? 11 : 2, PAL.v3); if (open) view.rect(X - 6 + s * 9 - 4, fy - 6 + (u.side > 0 ? 6 : 1), 4, 4, PAL.k); }
      for (let i = 0; i < CROSSINGS; i++) view.diamond(X - 6 + (i - 1) * 13, fy + 26, 4, i < u.count ? PAL.v1 : PAL.g3);     // seals left to break
      const hy = u.side > 0 ? 196 : 66;
      if (u.reach > 0.01) for (let i = 0; i < 4; i++) view.rect(X - 38 - (i % 2) * 5, hy - 14 + i * 8, 16, 5, PAL.v1);     // its hand
      c.globalAlpha = 1;
    },
  };

  return {
    name: 'undertow',
    rooms: ['MOONLIT CHAMBER'],
    haunt,
    sounds: {
      grip(T, N) { T(140, 45, 0.45, 'sawtooth', 0.06); N(400, 90, 0.4, 0.16, 'lowpass'); },
      strain(T) { T(150, 260, 0.16, 'square', 0.05); T(90, 140, 0.2, 'sawtooth', 0.05); },
      tear(T, N) { N(700, 3200, 0.18, 0.16); T(260, 780, 0.16, 'triangle', 0.1); },
    },
  };
});
