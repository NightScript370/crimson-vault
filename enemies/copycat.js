/* COPYCAT: your own shadow, coming the other way. It switches sides whenever you do, a moment late.
   On trial: it only turns up when the page is opened with ?try=copycat. What each part is for: see ENEMIES in game.js. */
(globalThis.CrimsonEnemies = globalThis.CrimsonEnemies || []).push(kit => {
  'use strict';
  const { PAL, Enemy, makeCanvas } = kit;

  const LATE = 0.36, RUSH = 430;                  // seconds before it follows, and how fast it crosses, in px a second

  /** The runner's own pose, blacked out. Made once for each picture. */
  const shadows = new Map();
  function shadow(img) {
    if (!shadows.has(img)) {
      const cv = makeCanvas(img.width, img.height), c = cv.getContext('2d');
      c.drawImage(img, 0, 0);
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = '#1c0a2c'; c.fillRect(0, 0, cv.width, cv.height);
      cv.ax = img.ax; cv.ay = img.ay;
      shadows.set(img, cv);
    }
    return shadows.get(img);
  }

  function draw(view, h, x, t) {
    if (!h.pose) return;
    const c = view.ctx, up = h.now > h.mid ? 1 : -1, s = shadow(h.pose.ghost);
    for (const [dx, a] of [[9, 0.25], [5, 0.45], [0, 1]]) {
      c.save();
      c.globalAlpha = a;
      c.translate(view.snap(x + dx), view.snap(h.now));
      c.scale(-1, up);
      if (!dx) for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) c.drawImage(h.pose.edge, ox - s.ax, oy - s.ay);
      c.drawImage(s, -s.ax, -s.ay);
      c.restore();
    }
    const blink = Math.floor(t * 3 + h.x0) % 9 === 0;
    if (!blink) for (const e of [-7, -2]) view.rect(x + e, h.now - up * 7 - 1, 3, 3, '#ff4a6a');
  }
  const edges = new Map();
  function edge(img) {
    if (!edges.has(img)) {
      const cv = makeCanvas(img.width, img.height), c = cv.getContext('2d');
      c.drawImage(img, 0, 0);
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = PAL.v2; c.fillRect(0, 0, cv.width, cv.height);
      edges.set(img, cv);
    }
    return edges.get(img);
  }

  function tick(game, h) {
    const p = game.player;
    if (game.nearing(h.x0)) game.teach('copycat', 'COPYCAT', 'IT FOLLOWS YOU: SWITCH AT THE LAST MOMENT');
    h.now = p.aim && p.x < h.x0 + 60 ? p.aim : h.now || (p.g > 0 ? h.low : h.high);
    if (!game.view) return;
    const pose = game.view.art.look(game.hero, false).pose(p.run, Math.abs(h.now - h.low) > 2 && Math.abs(h.now - h.high) > 2);
    h.pose = { ghost: pose.ghost, edge: edge(pose.ghost) };
  }

  return {
    name: 'copycat',
    trial: true,
    sizes: { copycat: { w: 18, h: 28 } },
    hazards: { copycat: { draw, tick, weight: 2 } },
    build: {
      copycat(from) {
        const t = Enemy.TYPES.copycat, h = new Enemy('copycat', this.cx, this.mid, 0, null);
        h.copies = true; h.from = from; h.late = LATE; h.rush = RUSH; h.mid = this.mid;
        h.low = this.floorY - t.h / 2; h.high = this.ceilY + t.h / 2;      // where it stands on either walkway
        this.seg.hazards.push(h);
      },
    },
    patterns: {
      copycats: {
        feel: 'timing', rooms: ['CHAMBER OF WINDOWS'],
        min: 0.3, weight: () => 1.2,
        build(b) {
          b.widen(); b.gap(b.beat);
          const from = b.x + 4, n = b.d > 0.4 && b.rng.chance(0.5) ? 2 : 1;
          for (let i = 0; i < n; i++) { if (i) b.gap(b.beat * 1.7); b.copycat(from); }
          b.advance(16);
        },
      },
    },
  };
});
