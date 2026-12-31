'use strict';
// Controlled lane-entry playtests. Run with node tools/playtest.js.
const {Game, World, Plan, Difficulty:D, CONFIG:C, PATTERNS, HH, TravelEnv, TrajectoryValidator, RNG} = require('../game');
const assert = require('node:assert/strict');
const skyway = process.argv.includes("--skyway");
const newEnemies = process.argv.includes('--enemies');
const rooms = newEnemies ? {pendulums:1,sunskippers:0,tollgate:5} : skyway ? {skyway:2} : {terraces:0,mill:1,eclipse:2,trellis:3,viaduct:4,treasury:5,
  relay:0,chase:1,vigil:2,nursery:3,seedVolley:3,sentries:4,decoy:5};
const game = new Game(), validator = new TrajectoryValidator(), env = new TravelEnv();
const results = [], noise = new RNG(1357);
function trial(name, seed, x) {
  const w = new World(seed), gen = w.gen;
  w.order = Array(1+Math.floor(x/6600)).fill(rooms[name]);
  gen.begin(x);
  gen.choosePattern = () => name;
  for (const f of PATTERNS[name].foes || []) gen.seen[f] = 1;
  const entries = [Plan.at(gen.floorY-HH,1,1),Plan.at(gen.ceilY+HH,-1,-1)];
  gen.entries = entries;
  while (!w.segments.length) gen.generateNext();
  const s = w.segments[0];
  assert.equal(s.pattern, name);
  // No new sections, bosses, assists or haunts. Restore mutable collision state between attempts.
  w.ensure = () => {};
  const objects = [...s.movers,...s.hazards], states = objects.map(o=>({...o}));
  function reset() {
    objects.forEach((o,i)=>{for(const key of Object.keys(o)) if (!(key in states[i])) delete o[key]; Object.assign(o,states[i]);});
  }
  function run(entry, presses) {
    reset();
    game.begin(w,x); game.state='play'; game.pace=1;
    Object.assign(game.player,entry.b[1]);
    game.encounters.hauntIn=Infinity;
    let t=0;
    while(game.player.x < x+s.w && game.state==='play'){
      if(presses.includes(t)) game.action(true);
      game.update(C.DT); t++;
    }
    return game.state==='play';
  }
  const d=D.at(x), j=D.jitterTicks(d);
  return entries.map(entry=>{
    reset();
    const opts={gap:D.switchGap(d),jitter:j,pad:C.HAZARD_PAD,trace:true};
    const res=validator.search([entry],env.begin(null,s,x,x+s.w,q=>D.speed(q)),opts);
    const passive=run(entry,[]);
    if(s.prize) {
      const keeper=s.hazards.find(h=>h.kind==='tollkeeper');
      assert.equal(s.prize.value,2);
      assert.equal(passive,entry.b[1].g!==keeper.side);
      assert.ok(!s.prize.taken);
      const reward=validator.cur.slice(0,validator.n).find(p=>p.b.every(b=>b.refl & s.prize.reflBit));
      assert.ok(reward,'Missing prize route '+seed+' '+x);
      const taps=[];
      for(let a=reward.path;a.prev;a=a.prev)taps.unshift(a.tick+j);
      assert.ok(run(entry,taps) && s.prize.taken);
      assert.equal(game.encounters.flowers,2);
    }
    const paths=[];
    for(let i=0;i<validator.n;i++){
      let p=validator.cur[i], taps=[];
      if(p.wait[2]>=0)continue;
      for(let a=p.path;a.prev;a=a.prev)taps.unshift(a.tick+j);
      paths.push(taps);
    }
    // Prefer the median first press among the shortest traced routes.
    const min=Math.min(...paths.map(p=>p.length));
    const short=paths.filter(p=>p.length===min).sort((a,b)=>a[0]-b[0]);
    const best=short[Math.floor(short.length/2)];
    const row={name,seed,x,side:entry.b[1].g,passive,route:res.ok,clean:false};
    // Start on the Flytrap side. Sweep one switch past Spike, recording when
    // the jaws finish opening relative to the last successful press.
    if(name==='seedVolley' && entry.b[1].g===s.hazards.find(h=>h.kind==='flytrap').side){
      const trap=s.hazards.find(h=>h.kind==='flytrap');
      let px=x, tick=0, opened=-1, first=-1, last=-1;
      while(px<trap.x0-C.HW-trap.bw/2){
        trap.place(px);
        if(trap.bh<trap.open) opened=tick+1;
        if(px>trap.x0-D.speed(x)*1.15 && run(entry,[tick])) {
          if(first<0) first=tick;
          last=tick;
        }
        px+=D.speed(px)*C.DT;tick++;
      }
      row.fly={first,last,opened,contact:tick,margin:last-opened};
    }
    if(!best)return row;
    row.taps=best;
    row.clean=run(entry,best);
    if(!passive && row.clean){
      row.latest=Math.max(...paths.map(p=>p[0]));
      for(const ticks of [6,12,18]){
        row[ticks]=0;
        for(let i=0;i<6;i++) if(run(entry,best.map(t=>Math.max(0,t+noise.int(-ticks,ticks))))) row[ticks]++;
      }
    }
    return row;
  });
}
for(const name in rooms){
  for(const x of [Math.round(-25000*Math.log(1-PATTERNS[name].min-0.08)),57565,200000]){
    for(let seed=1;seed<=12;seed++){
      results.push(...trial(name,seed,x));
    }
  }
}
function stats(group){
  const active=group.filter(r=>r.clean&&!r.passive);
  const rate=k=>Math.round(active.reduce((a,r)=>a+r[k],0)*100/(6*active.length));
  return {entries:group.length,passive:group.filter(r=>r.passive).length,unplanned:group.filter(r=>!r.route).length,
    failed:group.filter(r=>!r.clean).length,multi:active.filter(r=>r.taps.length>=2).length,
    '50ms':rate(6),'100ms':rate(12),'150ms':rate(18)};
}
console.table(Object.fromEntries(Object.keys(rooms).map(name=>[name,stats(results.filter(r=>r.name===name))])));
console.table({
  early:stats(results.filter(r=>r.x<57565)),
  tierX:stats(results.filter(r=>r.x===57565)),
  deep:stats(results.filter(r=>r.x===200000)),
  all:stats(results),
});
const volleys=results.filter(r=>r.fly);
if (volleys.length) console.log('Flytraps fully open after the last safe single switch:',
  volleys.filter(r=>r.fly.margin<0).length, 'of', volleys.length);
assert.equal(results.length,72 * Object.keys(rooms).length);
assert.ok(results.every(r=>r.clean && r.route));
