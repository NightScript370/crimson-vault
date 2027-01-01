// Shared by the browser and the headless game. No audio context until a user gesture.
function createCrimsonAudio(Storage, clamp) {
  'use strict';

  /**
   * The soundtrack, written out as text and played by a handful of oscillators.
   *
   *   chords  scale degree of each bar's chord (0 is the home note)
   *   lead    four bars a line, one character per eighth: a scale degree (0-9, a = 10, b = 11),
   *           '-' holds the last note and '.' is silence. Lines are played in turn.
   *   bass    sixteenths, one bar: r root, o octave above, f fifth
   *   drums   sixteenths, one bar: k kick, s snare, h hat
   */
  const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], phrygian: [0, 1, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
  const SONGS = {
    title: {
      bpm: 84, root: 50, scale: 'harmonic', chords: [0, 3, 5, 4], wave: 'triangle', arp: 0.8,
      lead: ['4---2-3-5---3---7---5-4-4-------', '4---7-6-5---7-8-7---5-3-4-------'], bass: 'r.......f.......', drums: ''
    },
    run: {
      bpm: 126, root: 50, scale: 'minor', chords: [0, 5, 2, 6, 0, 5, 3, 4], wave: 'square', arp: 1,
      lead: ['0.2.4--.5.4.2--.4.2.4.6-8---6---', '7.6.4--.5.7.9--.7.5.3.5-4-------', '................................', '4-4.2.4.5-5.4.5.6-4.2-4-6-8-6-4-'],
      bass: 'r.r.o.r.r.r.o.f.', drums: 'k.h.s.h.k.k.s.h.'
    },
    over: { bpm: 66, root: 50, scale: 'harmonic', chords: [0, 5, 3, 4], wave: 'triangle', arp: 0.5, lead: ['7---4---5---7---3---5---6---4---'], bass: 'r...............', drums: '' },
    // A friendly fight, but a fight.
    duel: {
      bpm: 148, root: 52, scale: 'dorian', chords: [0, 3, 5, 6, 0, 3, 6, 4], wave: 'square', arp: 1,
      lead: ['4.4-7-6.4-2-3-..5.5-7-5.3-1-2-..', '7.7-9-8.7-4-5-..6.8-7-6.4-3-4---'], bass: 'r.o.r.r.f.o.r.f.', drums: 'k.h.s.hkk.h.s.hh'
    },
  };

  // Four bars of eighth notes. All arrangements follow the same transport.
  const phrase = bars => bars.split(' ').join('');
  const answer = (line, interval) => line.replace(/[0-9ab]/g, n => clamp(parseInt(n, 16) + interval, 0, 13).toString(16));
  const rooms = [
    // lead, accompaniment, arpeggio order, percussion
    ['pulse', 'pad', [0, 2, 4, 7, 9, 7, 4, 2], 'k.h.s.h.k.k.s.h.'],
    ['pluck', 'wood', [0, 4, 2, 7, 0, 4, 7, 2], 'k.w.s.wwk.w.s.w.'],
    ['celesta', 'pad', [7, 4, 2, 0, 4, 2, 7, 9], 'k.......s....h..'],
    ['flute', 'mallet', [2, 4, 7, 4, 9, 7, 4, 0], 'k..hs.h.k..hs.h.'],
    ['brass', 'pad', [0, 7, 4, 2, 0, 4, 7, 9], 'k.t.s..tk.t.stt.'],
    ['harpsi', 'bell', [0, 4, 7, 9, 7, 4, 2, 4], 'k.h.s.t.k.hksth.'],
  ];

  // A shared duel refrain returns after each rival's own call.
  const rivals = {
    Kris: [146, 48, 'dorian', 'pulse', '4..20-4. 5-7.4-2. 1.3.6-5. 4---2-0-', 'k..hs.hk..k.s.hh'],
    Susie: [154, 43, 'phrygian', 'brass', '0-0.1.4. 5-4.1-0. 0.7.6-4- 1.0.4---', 'k.ktst..kk.ts.t.'],
    Ralsei: [134, 50, 'dorian', 'flute', '2-4-7--. 9-8.7-4. 5--.2-3. 4-2.0---', 'k..hs..hk.h.s...'],
    Noelle: [140, 53, 'minor', 'celesta', '7-.4.2-4 6.8.7--- 5-.2.4-7 9.8.4---', 'k...s.h...k.s.h.'],
    Clover: [150, 45, 'harmonic', 'pluck', '0.42.0.4 5-2.4-1. 3.64.2.6 7-4.0---', 'k.w.s..wk.kws.w.'],
  };
  for (const [who, [bpm, root, scale, voice, call, drums]] of Object.entries(rivals)) {
    const motif = phrase(call);
    SONGS['duel-' + who] = {
      ...SONGS.duel, bpm, root, scale, voice, drums,
      lead: [motif, SONGS.duel.lead[0], answer(motif, 2), SONGS.duel.lead[1]]
    };
  }
  SONGS.levels = {
    ...SONGS.title, bpm: 96, voice: 'pluck', arp: 0.45,
    lead: [phrase('2--.4.5. 7---4-2. 3-2-0.3. 4-------'), answer(SONGS.title.lead[0], 2)]
  };
  SONGS.victory = {
    ...SONGS.title, bpm: 138, root: 48, scale: 'major', voice: 'bell', arp: 0,
    lead: [phrase('0.247-9- 7------- ........ ........')], drums: 'k...t.t.........'
  };
  SONGS.perfect = {
    ...SONGS.victory, bpm: 148, voice: 'brass', arp: 0.8,
    lead: [phrase('0.247.9. b-9.7--- ........ ........')], drums: 'k..tt.k.s.......'
  };

  // Each boss retains its original eight bars. The bridge introduces a new motif
  // and harmony. A quieter break sets up the last eight bars.
  const bridges = {
    sentinel: ['brass', '0-4.0-5. 6-5-4--- 2.4.6.7. 5---4-1-', [5, 3, 1, 4]],
    warden: ['flute', '6---4.3. 2-1-0--- 3--.5--. 6-4.1---', [3, 5, 1, 4]],
    sovereign: ['harpsi', '7.49.7.4 6-8-9--- 8.57.4.2 3-1-4---', [5, 2, 3, 4]],
    knight: ['pulse', '2-5.8-5. 2---0-2- 7-4.1-4. 7---5-4-', [2, 5, 4, 6]],
    ringer: ['bell', '0---...4 7---.5-3 6---...2 4---1---', [5, 0, 3, 4]],
    weaver: ['pluck', '1.04.15. 4.20.1-- 6.51.40. 3.12.0--', [1, 5, 3, 6]],
    thief: ['mallet', '4--.7-2. 5--.1-6. 0--.5-3. 2.4.6---', [6, 2, 5, 0]],
    jesters: ['pulse', '4.7.5.4. 1-6.2-5. 3.8.6.3. 0-4.1-7.', [3, 0, 5, 4]],
    vault: ['brass', '0-----1. 4-5-6--- 8---7-5- 4.1.0---', [1, 0, 6, 4]],
  };
  function arrangeBoss(id, song) {
    if (!bridges[id]) return song;
    const [voice, bars, harmony] = bridges[id], bridge = phrase(bars), [a, b] = song.lead;
    const sparse = line => line.match(/.{8}/g).map(bar => (bar.match(/[0-9ab]/)?.[0] || '.') + '---....').join('').replaceAll('.---', '....');
    const chords = Array.from({ length: 32 }, (_, i) => i >= 12 && i < 24 ? harmony[i % 4] : song.chords[(i + 4) % song.chords.length]);
    return {
      ...song, chords, voice, boss: true,
      lead: [sparse(a), a, b, bridge, answer(bridge, 2), sparse(b), answer(a, 2), b]
    };
  }

  class Music {
    /** ctx: an audio context. out: the node to play into. */
    constructor(ctx, out) {
      this.ctx = ctx; this.out = out;
      this.song = null; this.name = ''; this.heat = 0;
      const n = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate), d = n.getChannelData(0);
      for (let i = 0, q = 1; i < d.length; i++) { q = (q * 16807) % 2147483647; d[i] = q / 1073741823.5 - 1; }
      this.noise = n;
      this.waves = new Map();
      const impulse = ctx.createBuffer(1, d.length, ctx.sampleRate);
      impulse.getChannelData(0).set(d.map((v, i) => v * (1 - i / d.length) ** 4));
      const room = ctx.createConvolver(), echo = ctx.createDelay();
      room.buffer = impulse; echo.delayTime.value = 0.21;
      this.send = ctx.createGain();
      for (const [node, level] of [[room, 0.09], [echo, 0.12]]) {
        const wet = ctx.createGain(); wet.gain.value = level;
        this.send.connect(node).connect(wet).connect(out);
      }
    }
    /** heat 0..1 brings in more of the band. pace speeds the whole thing up a little. */
    play(name, heat = 0, pace = 1, room = 0) {
      this.heat = heat; this.pace = pace;
      if (name === this.name) {
        if (name === 'run' && room !== this.room) {
          this.previous = this.room; this.room = room; this.change = this.step;
        }
        return;
      }
      this.room = room; this.change = -16;
      const t = this.ctx.currentTime;
      if (this.bus) {          // let the old one go, taking everything already scheduled with it
        const old = this.bus;
        old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(1, t); old.gain.linearRampToValueAtTime(0, t + 0.25);
        setTimeout(() => old.disconnect(), 700);
      }
      this.name = name; this.song = SONGS[name] || null;
      if (!this.song) { this.bus = null; return; }
      this.bus = this.ctx.createGain(); this.bus.connect(this.out); this.bus.connect(this.send);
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
      const section = bar % 32;
      const quiet = S.boss && (section < 4 || section >= 20 && section < 24) && h < 0.6;
      const finale = S.boss && (section >= 24 || h >= 0.6);
      const b = S.bass[at];
      if (b && b !== '.' && (!quiet || at % 4 === 0))
        this.voice('triangle', this.pitch(chord + (b === 'f' ? 4 : 0), b === 'o' ? 0 : -1, slip), t, unit * 1.7, 0.1);
      const running = this.name === 'run', blend = Math.min(1, (step - this.change + 1) / 16);
      const layer = (room, gain) => {
        const [lead, arp, order, rhythm] = running ? rooms[room] : [S.voice || S.wave, 'pulse', rooms[0][2], S.drums];
        const stride = h > 0.3 || finale ? 1 : 2;
        if (S.arp && !quiet && step % stride === 0) {
          const note = chord + order[step / stride % 8];
          this.voice(arp === 'pad' ? 'triangle' : arp, this.pitch(note, 1, slip), t, unit * 1.5, 0.017 * S.arp * gain);
        }
        if (at % 8 === 0 && (arp === 'pad' || quiet || this.name === 'title')) {
          for (const n of [0, 2, 4]) this.voice('pad', this.pitch(chord + n, 0, slip), t, unit * 10, 0.014 * gain);
        }
        if (running && room === 2 && step % 32 === 12) this.voice('bell', this.pitch(chord + 4, 2, slip), t, 1.7, 0.015 * gain);
        if (S.lead.length && step % 2 === 0) {
          this.lead(step, t, unit, slip, gain, lead);
          if (S.echo && step >= S.echo * 2) this.lead(step - S.echo * 2, t, unit, slip, gain * 0.45, lead, 2);
          if (finale) this.lead(step, t, unit, slip, gain * 0.44, 'triangle', 0);
        }
        const drum = rhythm[at];
        if (quiet && at !== 0) return;
        if (drum === 'k') this.kick(t, gain);
        else if (drum === 's') {
          this.hiss(t, 0.13, 0.05 * gain, 1400);
          this.voice('sine', 178, t, 0.095, 0.038 * gain, true);
        } else if (drum === 't' || drum === 'w' || finale && at >= 13) {
          this.voice(drum === 'w' ? 'wood' : 'tom', drum === 'w' ? 690 : 155 - (at % 4) * 14, t, 0.2, 0.065 * gain);
        } else if (drum === 'h' || (h > 0.6 && rhythm && at % 2)) this.hiss(t, 0.035, 0.02 * gain, 7000);
      };
      layer(this.room, blend);
      if (blend < 1) layer(this.previous, 1 - blend);
    }
    lead(step, t, unit, slip, gain, type, octave = 1) {
      const S = this.song, line = S.lead[Math.floor(step / 64) % S.lead.length], i = step % 64 / 2, c = line[i];
      if (!c || c === '.' || c === '-') return;
      let n = 1; while (line[i + n] === '-') n++;
      const f = this.pitch(parseInt(c, 16), octave, slip);
      this.voice(type, f, t, S.bells ? 1.4 : unit * 2 * n * 0.92, gain * (['pulse', 'harpsi', 'brass'].includes(type) ? 0.038 : 0.062));
    }
    voice(type, freq, t, len, vol, ring = false) {
      const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = freq;
      if (type === 'pulse' || type === 'harpsi') {
        const width = type === 'harpsi' ? 0.16 : this.step % 8 < 4 ? 0.32 : 0.44;
        if (!this.waves.has(width)) {
          const re = Float32Array.from({ length: 48 }, (_, k) => k ? Math.sin(Math.PI * k * width) / k : 0);
          this.waves.set(width, ctx.createPeriodicWave(re, new Float32Array(re.length)));
        }
        o.setPeriodicWave(this.waves.get(width));
        ring = type === 'harpsi';
      } else if (['bell', 'celesta', 'wood', 'mallet', 'pluck'].includes(type)) {
        const m = ctx.createOscillator(), depth = ctx.createGain();
        m.frequency.value = freq * ({ bell: 2.76, celesta: 3.01, wood: 3.8, mallet: 3, pluck: 2 }[type]);
        depth.gain.setValueAtTime(freq * (type === 'bell' ? 2 : 1.1), t);
        depth.gain.exponentialRampToValueAtTime(0.01, t + len * 0.65);
        m.connect(depth).connect(o.frequency); m.start(t); m.stop(t + len);
        ring = true;
        if (type === 'wood') len = Math.min(len, 0.082);
      } else if (type === 'tom') {
        o.frequency.setValueAtTime(freq * 1.45, t);
        o.frequency.exponentialRampToValueAtTime(freq * 0.68, t + len); ring = true;
      } else if (type === 'flute' || type === 'brass' || type === 'pad') {
        o.type = type === 'brass' ? 'sawtooth' : 'sine';
        o.detune.setValueAtTime(type === 'brass' ? -85 : -8, t);
        for (let i = 1; i * 0.05 < len; i++) o.detune.linearRampToValueAtTime(9 * Math.sin(i * 1.6), t + i * 0.05);
      } else o.type = type;
      const attack = type === 'pad' ? len * 0.25 : Math.min(0.008, len / 4);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack);
      if (!ring) g.gain.exponentialRampToValueAtTime(vol * 0.58, t + len * 0.7);
      g.gain.exponentialRampToValueAtTime(0.00001, t + len);
      o.connect(g).connect(this.bus); o.start(t); o.stop(t + len + 0.01);
    }
    kick(t, gain) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
      g.gain.value = 0; g.gain.setValueAtTime(0.16 * gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.18);
    }
    hiss(t, len, vol, above) {
      const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      n.buffer = this.noise; f.type = 'highpass'; f.frequency.value = above;
      g.gain.value = 0; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      n.connect(f).connect(g).connect(this.bus); n.start(t); n.stop(t + len + 0.02);
    }
  }

  /** A recording for each rival's duel, by name: { file, gain, end }. Filled in from the files in rivals/. */
  const THEMES = {};
  // The recordings are not in the repository. A copy of the game on your own computer looks for them beside it; the live one, here.
  const THEME_HOST = 'https://deltarun.nightscri.pt/';

  /**
   * Plays those recordings, one at a time, through one media element: they stream, so a long one costs no memory.
   * Until a recording is ready, or if it cannot be had at all, the written duel music stands in.
   */
  class Recording {
    constructor(ctx, out) {
      this.ctx = ctx; this.who = this.loaded = null; this.broken = new Set(); this.starting = false;
      const el = this.el = new Audio();
      el.preload = 'auto';
      el.addEventListener('error', () => { if (this.loaded) this.broken.add(this.loaded); });
      this.fade = ctx.createGain(); this.fade.gain.value = 0;
      // A page opened straight from disk may play a file, but not pass it through the mixer.
      this.direct = location.protocol === 'file:';
      this.from = this.direct || ['localhost', '127.0.0.1'].includes(location.hostname) ? document.baseURI : THEME_HOST;
      if (!this.direct) el.crossOrigin = 'anonymous';          // or the mixer would only hear silence from another site
      if (!this.direct) ctx.createMediaElementSource(el).connect(this.fade).connect(out);
    }
    /** Get a recording ready. Never interrupts one that is playing. */
    cue(who) {
      if (this.who || who === this.loaded || !THEMES[who] || this.broken.has(who)) return;
      clearTimeout(this.stopping);
      this.loaded = who; this.el.src = new URL(THEMES[who].file, this.from).href; this.el.load();
    }
    /** Called many times a second. who: whose recording to play, or null. Returns whether it is playing. */
    play(who, hush, volume) {
      const el = this.el, t = this.ctx.currentTime, song = THEMES[who];
      if (who !== this.who) {
        if (this.who) this.stop();
        if (!song || this.broken.has(who)) return false;
        if (this.loaded !== who) this.cue(who);
        if (el.readyState < 3) return false;
        clearTimeout(this.stopping);
        this.who = who;
        if (el.currentTime > 0) el.currentTime = 0;
      }
      if (!who) return false;
      if (this.broken.has(who)) { this.stop(); return false; }
      if (hush) { if (!el.paused) el.pause(); return true; }          // it picks up from here when the sound is back
      if (this.direct) el.volume = clamp(song.gain * volume, 0, 1);
      else this.fade.gain.setTargetAtTime(song.gain, t, 0.05);
      if (el.ended || (song.end && el.currentTime >= song.end)) el.currentTime = 0;
      if (el.paused && !this.starting) {
        this.starting = true;
        el.play().catch(e => { if (e.name !== 'AbortError') this.broken.add(who); }).finally(() => { this.starting = false; });
      }
      return true;
    }
    stop() {
      this.who = null;
      this.fade.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      clearTimeout(this.stopping);
      this.stopping = setTimeout(() => this.el.pause(), this.direct ? 0 : 400);
    }
  }

  /** Synthesised effects and music. Silent until the first user gesture unlocks audio. */
  /** Noises that belong to one enemy or boss, by name. Filled in from their files. */
  const MORE_SOUNDS = {};

  const voicedEnemies = new Set('sunskipper pendulum tollkeeper flytrap copycat bite scarab watcher wraith gargoyle'.split(' '));
  const warnings = new Set('ready charge shot heavy rumble orb hoop blade strand thorn taut note toll fuse growl flytrap tuck tick hurl opening clock chirp dive watcher wraith gargoyle groan'.split(' '));
  const rewards = new Set('bloom shave friend squish win gate flourish broken prize coin'.split(' '));
  const trims = { up: 1.9, down: 1.9, boom: 0.37, thud: 0.49, clack: 0.5, slam: 0.52, shot: 1.65, charge: 1.5 };

  class AudioSystem {
    constructor() {
      this.ctx = null; this.muted = Storage.get('muted') === '1'; this.musicOff = Storage.get('music') === '0';
      this.levels = {};
      for (const key of ['music', 'effects']) this.levels[key] = clamp(Number(Storage.get(key + 'Level') ?? 100) || 0, 0, 100);
      this.last = new Map(); this.heard = new WeakMap();
    }
    setLevel(key, value) {
      const level = this.levels[key] = clamp(Number(value) || 0, 0, 100);
      Storage.set(key + 'Level', String(level));
      if (this.ctx) this[key + 'Level'].gain.setTargetAtTime(level / 100, this.ctx.currentTime, 0.015);
    }
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try { this.wire(new AC()); } catch (e) { return; }
        this.recording = new Recording(this.ctx, this.band);
      }
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
    }
    /** Everything passes through one gentle limiter, so a busy moment never crackles. */
    wire(ctx) {
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -16; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.15;
      const out = ctx.createGain(); out.gain.value = 0.8;
      const ceiling = ctx.createWaveShaper();
      ceiling.curve = Float32Array.from({ length: 4097 }, (_, i) => {
        const x = i / 2048 - 1;
        return Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.19 * Math.tanh((Math.abs(x) - 0.7) / 0.19));
      });
      this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 1;
      limit.connect(out).connect(ceiling).connect(this.master).connect(ctx.destination);
      const bus = (dest, gain = 1) => {
        const node = ctx.createGain(); node.gain.value = gain; node.connect(dest); return node;
      };
      this.effectsLevel = bus(limit, this.levels.effects / 100);
      this.effects = bus(this.effectsLevel, 2.2);
      this.warnings = bus(this.effects);
      this.gameplay = bus(this.effects);
      this.rewards = bus(this.effects, 0.9);
      this.ambient = bus(this.effectsLevel, 0.45);
      this.duck = bus(limit);
      this.musicLevel = bus(this.duck, this.levels.music / 100);
      this.band = bus(this.musicLevel, 0);
      this.music = new Music(ctx, this.band);
      this.ctx = ctx;
    }
    toggle() {
      this.muted = !this.muted;
      if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.006);
      Storage.set('muted', this.muted ? '1' : '0'); return this.muted;
    }
    toggleMusic() { this.musicOff = !this.musicOff; Storage.set('music', this.musicOff ? '0' : '1'); return !this.musicOff; }
    /** The page has been hidden or shown again. */
    sleep(hidden) { if (hidden) this.recording?.el.pause(); if (this.ctx) hidden ? this.ctx.suspend() : this.ctx.resume(); }

    /** Called many times a second: choose the right music for what is going on, and keep it topped up. */
    score(game) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const b = game.boss, t = this.ctx.currentTime;
      let name = 'run', heat = clamp((game.tier - 1) / 6, 0, 1), pace = 1 + (game.tier - 1) * 0.014, vol = 0.6;
      if (game.state === 'title' || game.state === 'levels') { name = game.state; pace = 1; }
      else if (game.state === 'over') { name = 'over'; pace = 1; }
      else if (game.state === 'dying') name = '';
      else if (game.phase === 'victory') { name = b?.perfect ? 'perfect' : 'victory'; pace = 1; }
      else if (game.phase === 'approach') vol = 0.25;                       // it is getting close
      else if (b) { name = b.type.id === 'duel' ? 'duel-' + b.type.who.name : b.type.id; heat = b.hurt; pace = 1 + b.k * 0.06 + (b.hurt >= 0.6 ? 0.05 : 0); }
      if (game.state === 'paused') vol *= 0.3;
      const room = name === 'run' ? game.world.visibleRoom(game.player.x) : 0;
      this.landscape(game.state === 'play' && game.phase === 'run' && !this.muted ? room : -1, t);
      const hush = this.muted || this.musicOff, who = b && name === 'duel-' + b.type.who?.name ? b.type.who.name : null;
      const next = game.encounters.rival || (game.encounters.flowers >= 8 && game.party.rival);       // a duel is not far off
      if (next && !hush) this.recording?.cue(next.name);
      const played = this.recording?.play(who, hush, vol * this.levels.music / 100);
      if (hush) { name = ''; vol = 0; } else if (played) name = '';
      this.band.gain.setTargetAtTime(vol, t, 0.12);
      this.music.play(name, heat, pace, room);
      this.music.fill(t + 0.3);
    }

    landscape(room, t) {
      if (room !== this.scene) {
        if (this.breeze) {
          this.air.gain.setTargetAtTime(0, t, 0.1); this.breeze.stop(t + 0.6); this.breeze = null;
        }
        this.scene = room; this.accent = t + 0.55;
        if (room < 0) return;
        const ctx = this.ctx, n = this.breeze = ctx.createBufferSource(), f = ctx.createBiquadFilter();
        this.air = ctx.createGain(); this.air.gain.value = 0;
        this.air.gain.setTargetAtTime(0.032, t, 0.4);
        if (!this.wind) {
          this.wind = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
          const samples = this.wind.getChannelData(0);
          for (let i = 0, seed = 37; i < samples.length; i++) {
            seed = seed * 16807 % 2147483647;
            samples[i] = (seed / 1073741823.5 - 1) * (0.76 + 0.24 * Math.sin(2 * Math.PI * i / samples.length));
          }
        }
        n.buffer = this.wind; n.loop = true;
        f.type = 'bandpass'; f.frequency.value = [580, 260, 430, 1600, 330, 750][room];
        n.connect(f).connect(this.air).connect(this.ambient); n.start(t);
      }
      if (room < 0 || t < this.accent) return;
      this.accent = t + [5.2, 2.8, 6, 3.9, 7, 2][room];
      this.target = this.ambient;
      const ping = (a, b, d, delay = 0) => this.tone(a, b, d, 'sine', 0.028, delay);
      switch (room) {
        case 0: ping(1560, 2400, 0.16); ping(1900, 2600, 0.14, 0.19); break;
        case 1: this.gust(740, 220, 0.45, 0.06); ping(380, 240, 0.12, 0.31); break;
        case 2: ping(880, 880, 1.8); ping(1320, 1320, 1.6, 0.34); break;
        case 3: ping(620, 1100, 0.12); this.gust(3200, 1200, 0.7, 0.035, 'bandpass', 0.35); break;
        case 4: ping(920, 540, 0.66); this.gust(450, 220, 1.3, 0.08); break;
        case 5: ping(2050, 2000, 0.065); ping(1560, 1540, 0.07, 1); break;
      }
    }
    enemy(h, game, gameStep) {
      if (!this.ctx || this.muted || game.rescuing || !voicedEnemies.has(h.kind)) return;
      const p = game.player, eta = (h.x0 - p.x) / Math.max(1, game.speed);
      if (eta > 1.6 || eta < -0.05) return;
      let seen = this.heard.get(h);
      if (!seen) this.heard.set(h, seen = new Set());
      const once = key => { if (!seen.has(key)) { seen.add(key); this.play(key); } };
      switch (h.kind) {
        case 'sunskipper':
          if (h.ready && !h.dive) once('chirp');
          if (h.bounce) once('perch'); else if (h.dive) once('dive');
          break;
        case 'pendulum':
          once('clock');
          if (eta < 0.95) once('chain');
          if (Math.abs(h.cx - p.x) < game.speed * 0.35) once('swing');
          break;
        case 'tollkeeper': if (eta < 1.15) once('coin'); break;
        case 'flytrap': if (h.danger && p.x >= h.warnFrom && eta > 0) once('opening'); break;
        case 'copycat':
          if (p.since > 0 && p.since <= gameStep && eta > 0 && p.x >= h.from) this.play('copy', p.g, h.late);
          break;
        case 'bite': if (eta < 1.1 && !h.woke) once('groan'); break;
        case 'scarab': case 'watcher': case 'wraith': case 'gargoyle':
          if (eta < 1.05) once(h.kind);
          break;
      }
    }
    tone(from, to, dur, type, vol, delay) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime + (delay || 0), o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
      g.gain.value = 0; g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.target);
      o.start(t); o.stop(t + dur + 0.02);
    }
    /** A burst of noise: `high` is where the filter starts, sweeping to `low`. */
    gust(high, low, dur, vol, type = 'bandpass', delay = 0) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime + delay, n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      n.buffer = this.music.noise; n.loop = true; f.type = type; f.Q.value = 0.9;
      f.frequency.setValueAtTime(high, t); f.frequency.exponentialRampToValueAtTime(low, t + dur);
      g.gain.value = 0; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      n.connect(f).connect(g).connect(this.target); n.start(t); n.stop(t + dur + 0.02);
    }
    /** `x` tells some sounds how: a lane (1 high, 0 middle, -1 low), or a countdown. */
    play(name, x = 0, delay = 0) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime + delay, key = name === 'note' || name === 'toll' ? name + ':' + x : name;
      if (Math.abs(t - this.last.get(key)) < 0.025) return;
      this.last.set(key, t);
      const warning = warnings.has(name);
      this.target = warning ? this.warnings : rewards.has(name) ? this.rewards : this.gameplay;
      if (warning && this.levels.effects > 0) {
        for (const [node, level] of [[this.duck, 0.48], [this.gameplay, 0.72]]) {
          node.gain.cancelScheduledValues(t);
          node.gain.setTargetAtTime(level, t, 0.009);
          node.gain.setTargetAtTime(1, t + 0.14, 0.085);
        }
      }
      const trim = trims[name] ?? 1;
      const T = (a, b, d, w, v, l = 0) => this.tone(a, b, d, w, v * trim, delay + l);
      const N = (a, b, d, v, w, l = 0) => this.gust(a, b, d, v * trim, w, delay + l);
      const chime = (notes, v = 0.06, gap = 0.08) => notes.forEach((f, i) => T(f, f, 0.24, 'sine', v, gap * i));
      const rise = 2 ** (clamp(x - 1, 0, 6) / 6);
      switch (name) {
        case 'clock': chime([1230, 860], 0.063, 0.36); N(3000, 900, 0.08, 0.06); break;
        case 'chain': chime([2750, 1830, 2620], 0.032, 0.047); break;
        case 'swing': N(3200, 230, 0.43, 0.13); break;
        case 'chirp': T(970, 2100, 0.19, 'triangle', 0.09); for (let i = 0; i < 4; i++) N(2600, 750, 0.08, 0.075, 'bandpass', 0.06 * i); break;
        case 'dive': T(1860, 370, 0.54, 'sine', 0.085); N(3500, 730, 0.48, 0.07); break;
        case 'perch': T(290, 90, 0.11, 'triangle', 0.09); break;
        case 'coin': chime([1480, 2220, 2960], 0.05, 0.055); break;
        case 'prize': chime([880, 1319, 1760, 2637], 0.085); break;
        case 'opening': N(550, 3400, 0.28, 0.16); T(430, 950, 0.3, 'triangle', 0.082); break;
        case 'copy': T(x > 0 ? 480 : 225, x > 0 ? 225 : 480, 0.17, 'sawtooth', 0.052); N(1100, 520, 0.16, 0.047); break;
        case 'wraith': for (let i = 0; i < 5; i++) T(330 + i * 25, 560, 0.36, 'sine', 0.014 * (i + 1), i * 0.085); break;
        case 'gargoyle': N(1200, 180, 0.55, 0.16, 'lowpass'); T(110, 66, 0.4, 'sawtooth', 0.035); break;
        case 'watcher': chime([740, 740, 988], 0.069, 0.135); break;
        case 'scarab': for (let i = 0; i < 5; i++) N(4200, 700, 0.046, 0.075, 'bandpass', i * 0.09); break;
        case 'groan': T(135, 62, 0.5, 'triangle', 0.1); N(600, 220, 0.38, 0.11); break;
        case 'broken': chime([580, 435], 0.029); break;
        case 'flourish': chime([784, 988, 1175, 1568], 0.052, 0.064); break;
        case 'up': T(240, 520, 0.1, 'square', 0.035); break;
        case 'down': T(520, 240, 0.1, 'square', 0.035); break;
        case 'spring': T(260, 920, 0.16, 'triangle', 0.13); T(520, 1500, 0.12, 'square', 0.03, 0.03); break;
        case 'squish': T(420, 130, 0.09, 'sine', 0.16); T(240 * rise, 980 * rise, 0.17, 'triangle', 0.12, 0.05); break;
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
        case 'shave': T(1200 * rise, 1700 * rise, 0.06, 'triangle', 0.09); break;
        case 'bloom': T(880 * rise, 880 * rise, 0.08, 'triangle', 0.08); T(1319 * rise, 1319 * rise, 0.14, 'triangle', 0.08, 0.06); break;
        case 'friend': [523, 659, 784].forEach((f, i) => T(f, f, 0.16, 'triangle', 0.09, 0.5 + i * 0.09)); break;
        case 'rescue': T(200, 900, 0.25, 'sawtooth', 0.06); T(784, 392, 0.4, 'triangle', 0.09, 0.1); break;
        case 'gate': [392, 494, 587, 784].forEach((f, i) => T(f, f, 0.3, 'triangle', 0.08, i * 0.09)); break;
        case 'win': [392, 523, 659, 784, 1047].forEach((f, i) => T(f, f, 0.35, 'square', 0.04, i * 0.11)); break;
        case 'start': T(196, 392, 0.2, 'triangle', 0.09); break;
        default: if (MORE_SOUNDS[name]) MORE_SOUNDS[name](T, N, x);
      }
    }
  }


  return { AudioSystem, SONGS, THEMES, SCALES, MORE_SOUNDS, arrangeBoss };
}
if (typeof module !== 'undefined' && module.exports) module.exports = createCrimsonAudio;
else window.CrimsonAudio = createCrimsonAudio;
