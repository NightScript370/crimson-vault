// From the project root, run node tools/audio-test.js with playwright-core and Chromium installed.
const pw = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const assert = require('node:assert/strict');
const errors = [];
const { THEMES, DUELS } = require('../game');
for (const name in DUELS) assert.ok(THEMES[name] && require('fs').existsSync(THEMES[name].file), name + ' has no theme');
(async () => {
  const browser = await pw.chromium.launch({ headless: true }); try {
    const page = await browser.newPage({ viewport: { width: 720, height: 540 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { window.requestAnimationFrame = () => 1 }); await page.goto(require('url').pathToFileURL(process.cwd() + '/index.html').href);
    await page.waitForFunction(() => window.CrimsonVault?.game, {}, { timeout: 5000, polling: 100 });


    const result = await page.evaluate(async () => {
      const { AudioSystem, SONGS } = CrimsonVault, rate = 24000, metrics = {};
      async function render(name, heat, pace, fx = [], secs = 0, room = 0, rate = 24000) {
        const s = SONGS[name], duration = secs || Math.max(s.lead.length * 4, s.chords.length, s.slip ? 16 : 0) * 240 / s.bpm / pace;
        const ctx = new OfflineAudioContext(1, Math.ceil((duration + .12) * rate), rate), a = new AudioSystem(); a.wire(ctx); a.muted = false;
        if (s) { a.band.gain.value = .6; a.music.play(name, heat, pace, room); a.music.fill(duration + .12) }
        for (const [t, k, x] of fx) a.play(k, x || 0, t);
        const y = (await ctx.startRendering()).getChannelData(0);
        let peak = 0, p = 0, rmax = 0, block = 0;
        const db = x => +(10 * Math.log10(x)).toFixed(1);
        for (let i = 0; i < y.length; i++) {
          const z = y[i] ** 2; p += z; peak = Math.max(peak, z); block += z;
          if ((i + 1) % (rate / 20) === 0) { rmax = Math.max(block, rmax); block = 0 }
        }

        return [db(peak), db(p / y.length), db(rmax / (rate / 20))];
      }
      for (const name in SONGS) metrics[name] = await render(name, 0, 1);
      for (let i = 0; i < 6; i++) metrics['room' + i] = await render('run', 0, 1, [], 0, i);
      metrics.late = await render('run', 1, 1.126);
      for (const k of ['up', 'down', 'land', 'ready', 'bloom', 'shave', 'shot', 'charge', 'heavy', 'reflect', 'boom', 'spring', 'growl', 'flytrap', 'tuck', 'clack', 'hurl', 'note', 'toll', 'die', 'win', 'hurt', 'squish', 'gate', 'creak', 'thud', 'clock', 'chain', 'swing', 'chirp', 'dive', 'perch', 'coin', 'prize', 'opening', 'copy', 'wraith', 'gargoyle', 'watcher', 'scarab', 'groan', 'broken', 'flourish']) metrics[k] = await render('', 0, 1, [[0.1, k]], 1);
      metrics.runMix = await render('run', 1, 1.126, [[.45, 'up'], [.82, 'land'], [1, 'growl'], [1.45, 'down'], [1.81, 'land'], [2.3, 'shave'], [2.7, 'skid'], [3.1, 'tuck'], [3.46, 'clack'], [3.55, 'up'], [3.92, 'land']], 4.4);
      metrics.bossMix = await render('ringer', .8, 1.1, [[.4, 'charge'], [.8, 'note', 1], [1.16, 'note', 0], [1.52, 'note', -1], [2.1, 'toll', 1], [2.55, 'toll'], [3, 'toll', -1], [3.42, 'ready'], [3.58, 'up'], [3.68, 'reflect'], [3.92, 'hurt']], 4.4);
      metrics.stack = await render('jesters', 1, 1.11, [[.5, 'boom'], [.5, 'boom'], [.5, 'boom'], [.5, 'heavy'], [.5, 'up'], [.5, 'ready']], 1.3);

      metrics.stack48 = await render('run', 1, 1.12, ['boom', 'boom', 'boom', 'heavy', 'up', 'ready'].map(k => [.55, k]), 1.6, 0, 48000);
      const check = (ok, msg) => { if (!ok) throw Error(msg) };
      for (const [name, values] of Object.entries(metrics)) {
        check(values.every(Number.isFinite) && values[0] <= -1, name + ' silent, non-finite or too loud');
      }
      const bosses = Object.values(SONGS).filter(s => s.boss);
      check(bosses.length === 9 && bosses.every(s => s.lead.length === 8 && s.chords.length === 32 && s.lead.every(p => p.length === 32)), 'boss form');
      check(metrics.up[0] > -20 && metrics.boom[0] < -9 && metrics.stack[0] < -3, 'balance regression');
      const ctx = new OfflineAudioContext(1, rate * 10, rate), a = new AudioSystem(); a.wire(ctx);
      a.band.gain.value = .6;
      for (let i = 0; i < 6; i++) {
        const step = a.music.step;
        a.music.play('run', .35, 1, i);
        if (i) check(a.music.step === step, 'room restarted the clock');
        a.music.fill(1.5 * (i + 1));
        a.landscape(i, 1.5 * i); a.landscape(i, 1.5 * i + .6);
      }
      const mix = await ctx.startRendering();
      check(mix.getChannelData(0).every(x => Number.isFinite(x) && Math.abs(x) < .892), 'transition peak');
      const effects = new AudioSystem(); effects.wire(new OfflineAudioContext(1, rate, rate));
      let calls = 0;
      effects.tone = effects.gust = () => calls++;
      for (const name of ['blade', 'thud', 'hurl', 'toll', 'tuck', 'taut', 'cut', 'boom', 'charge', 'note', 'clack', 'flytrap', 'grip', 'tear', 'strain', 'skid', 'growl', 'chomp', 'hoard', 'orb', 'flip', 'hoop', 'strand', 'thorn', 'rumble', 'slam', 'teeth', 'boing', 'fuse', 'slash', 'land', 'ready', 'shot', 'tick', 'heavy', 'turn', 'spring', 'squish', 'creak', 'crumble', 'die', 'start', 'win', 'gate', 'friend', 'rescue', 'shave', 'hurt', 'stomp', 'reflect', 'up', 'down', 'bloom']) {
        calls = 0; effects.play(name); check(calls > 0, 'missing ' + name);
      }
      calls = 0; effects.play('rumble', 1, .1); effects.play('rumble', -1, .1); check(calls === 1, 'double rumble');
      calls = 0; effects.play('bloom', 2, .2); effects.play('bloom', 3, .2); check(calls === 2, 'double bloom');
      calls = 0; for (const lane of [-1, 0, 1]) effects.play('note', lane, .3);
      check(calls === 6, 'lost lane');
      const triggered = [];
      effects.play = name => triggered.push(name);
      const game = { player: { x: 0 }, speed: 200 };
      for (const kind of ['sunskipper', 'pendulum', 'tollkeeper', 'flytrap', 'copycat', 'bite', 'scarab', 'watcher', 'wraith', 'gargoyle']) {
        const hazard = { kind, x0: 180, cx: 180, ready: true, dive: 0, danger: true, warnFrom: 0, from: 0, late: .36 };
        for (let i = 0; i < 4; i++) {
          game.player.x = i * 50; game.player.since = (i + 1) / 120;
          hazard.dive = i / 3; hazard.bounce = i === 3;
          effects.enemy(hazard, game, 1 / 120);
        }
      }
      for (const name of ['chirp', 'dive', 'perch', 'clock', 'chain', 'swing', 'coin', 'opening', 'copy', 'groan', 'scarab', 'watcher', 'wraith', 'gargoyle']) {
        check(triggered.filter(k => k === name).length === 1, 'trigger count for ' + name);
      }
      const priority = new AudioSystem(), testCtx = new OfflineAudioContext(1, rate, rate);
      priority.wire(testCtx);
      const source = testCtx.createConstantSource(); source.offset.value = .04; source.connect(priority.duck); source.start();
      priority.tone = () => { }; priority.play('ready', 0, .2);
      const y = (await testCtx.startRendering()).getChannelData(0);
      check(y[rate * .3] < y[rate * .1] * .55 && y[rate * .8] > y[rate * .1] * .98, 'duck or recovery');
      return metrics
    });
    console.log(JSON.stringify(result));
    await page.keyboard.press('Space');
    await page.keyboard.press('KeyP');
    await page.locator('#music-volume').focus(); await page.keyboard.press('ArrowDown');
    await page.locator('#effects-volume').focus(); await page.keyboard.press('Home');
    assert.equal(await page.evaluate(() => CrimsonVault.game.state), 'paused');
    await page.reload();
    assert.deepEqual(await page.evaluate(() => CrimsonVault.game.audio.levels), { music: 99, effects: 0 });
    assert.deepEqual(errors, []);
    console.log('Audio checks passed');
  } finally { await browser.close() }
})()
