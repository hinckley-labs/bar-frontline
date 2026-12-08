// Simulates whole matches: node test/balance.js
const Sim = require('../js/sim.js');

// Stand-ins for a person: "idle" never plays, "casual" and "good" fight and push.
function brain(w, style, t) {
  const p = w.player, input = { mx: 0, my: 0, fire: false, dash: false };
  if (style === 'idle' || !p.alive) return input;
  let target = w.nearest(0, p, 34, (e) => !w.blocked(0, p, e));
  if (!target) {
    let best = Infinity;
    for (const b of w.buildings) {
      const d = (b.x - p.x) ** 2 + (b.z - p.z) ** 2;
      const goal = b.kind === 'factory' || (b.kind === 'mex' && b.z < -200);
      if (b.team === 1 && b.hp > 0 && goal && d < best) { best = d; target = b; }
      if (b.team === 1 && b.hp > 0 && b.kind === 'shield') { target = b; break; } // the shield generator comes first
    }
  }
  if (!target) return input;
  const dx = target.x - p.x, dz = target.z - p.z, d = Math.hypot(dx, dz) - target.r;
  input.heading = Math.atan2(dx, dz);
  const range = Sim.TYPES[p.kind].range;
  input.fire = d < range;
  input.aimDist = d + target.r;
  const keep = p.hp < p.max * 0.4 ? range + 12 : range * 0.75;
  const toward = d > keep ? 1 : -0.7, strafe = Math.sin(t * (style === 'good' ? 2.2 : 0.8));
  const len = Math.hypot(dx, dz) || 1;
  input.mx = (dx / len) * toward + (-dz / len) * strafe * 0.8;
  input.my = (dz / len) * toward + (dx / len) * strafe * 0.8;
  // Don't shoot into rocks: slide sideways until the line is clear.
  if (!p.unit.air && !Sim.TYPES[p.kind].lob && !w.clearShot(p, target)) { input.fire = false; input.mx = dx / len; input.my = dz / len; }
  if (!p.unit.air) {
    const a = w.steer(p.unit, Math.atan2(input.mx, input.my)), len2 = Math.hypot(input.mx, input.my);
    input.mx = Math.sin(a) * len2; input.my = Math.cos(a) * len2;
  }
  const m = Math.hypot(input.mx, input.my);
  if (m > 1) { input.mx /= m; input.my /= m; }
  if (style === 'casual') { input.fire = input.fire && t % 3 < 1.6; }
  if (style === 'good') input.dash = w.shots.some((s) => s.team === 1 && (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < 12);
  return input;
}

if (require.main !== module) { module.exports = { brain }; return; }
const SEEDS = Number(process.env.SEEDS || 6);
const MISSIONS = (process.env.MISSION || Sim.MISSION_ORDER.join(',')).split(',');
const DIFFS = (process.env.DIFF || 'easy,medium,hard').split(',');
const STYLES = (process.env.STYLE || 'idle,casual,good').split(',');
for (const mission of MISSIONS) for (const cap of [40]) for (const difficulty of DIFFS) {
  for (const style of STYLES) {
    let built = 0, reclaim = 0, rallies = 0;
    const rows = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const w = Sim.create({ cap, difficulty, mission, seed: seed * 7919 });
      const dt = 1 / 30;
      while (!w.over && w.time < 1200) {
        w.step(dt, brain(w, style, w.time));
        for (const e of w.events) { if (e.type === 'mex') built++; if (e.type === 'rally') rallies++; }
        reclaim += (w.teams[0].reclaimed + w.teams[1].reclaimed) * dt;
        w.events.length = 0;
      }
      rows.push(`${w.over || 'draw'} ${(w.time / 60).toFixed(1)}m d${w.deaths} ${w.medals().map((m) => (m ? '*' : '.')).join('')}`);
    }
    console.log(`${mission.padEnd(9)} ${difficulty.padEnd(6)} ${style.padEnd(6)}`, rows.join(' | '), `// per match: mex built ${(built / SEEDS).toFixed(0)}, reclaimed ${(reclaim / SEEDS).toFixed(0)}, commanders ${(rallies / SEEDS).toFixed(1)}`);
  }
}
