// Quick checks of specific rules: node test/rules.js
const assert = require('assert');
const Sim = require('../js/sim.js');
const idle = { mx: 0, my: 0 };
function empty() {
  const w = Sim.create({ seed: 3 });
  const me = w.player.unit;
  w.units = [me];
  w.buildings = w.buildings.filter((b) => b.kind === 'factory' || b.kind === 'mex' || b.kind === 'silo');
  w.buildings.forEach((b) => { if (b.kind === 'factory') b.job = { type: 'artillery', done: -1e9 }; });
  return { w, me };
}
const soldier = (team, type, x, z, id) => ({ id, team, type, x, z, r: Sim.TYPES[type].r, hp: Sim.TYPES[type].hp, max: Sim.TYPES[type].hp,
  cool: 0, air: !!Sim.TYPES[type].air, lane: x, heading: 0, target: null, working: null });
const run = (w, seconds, input = idle) => { for (let i = 0; i < seconds * 30; i++) w.step(1 / 30, input); };

// The player's unit has exactly a normal unit's armor.
{ const { w, me } = empty(); assert.strictEqual(w.player.max, Sim.TYPES[me.type].hp); }
// Losing it hands you another friendly unit.
{ const { w, me } = empty(); w.units.push(soldier(0, 'tank', 10, me.z, 9001)); me.shield = 0; me.hp = 0.1;
  w.shots.push({ team: 1, x: me.x, z: me.z, vx: 0, vz: 0, dmg: 5, splash: 0, life: 1 }); run(w, 2.5);
  assert.strictEqual(w.player.kind, 'tank'); assert.ok(w.player.alive); }
// A commander destroys even a tank in one hit.
{ const { w, me } = empty(); me.x = 50; me.z = 150; w.units.push(soldier(1, 'commander', 0, -10, 9002), soldier(0, 'tank', 0, 12, 9003));
  run(w, 1.5); assert.ok(!w.units.some((u) => u.id === 9003), 'tank survived the commander'); }
// Enemy gunners lead a moving target: strafing in a straight line still gets hit.
{ const { w, me } = empty(); me.x = -2; me.z = 60; w.player.x = me.x; me.shield = 0; w.units.push(soldier(1, 'bot', -2, 42, 9004));
  const before = me.hp; run(w, 1.2, { mx: 1, my: 0, heading: Math.PI }); assert.ok(me.hp < before, 'moving target was never hit'); }
console.log('rules ok');

// Tab jumps to another unit at once; the old one goes back to the computer.
{ const { w, me } = empty(); w.units.push(soldier(0, 'tank', 10, me.z, 9010), soldier(0, 'bot', -10, me.z, 9011));
  const before = w.player.unit; run(w, 0.1, { mx: 0, my: 0, switchDir: 1 });
  assert.notStrictEqual(w.player.unit, before); assert.ok(!before.controlled); assert.ok(w.player.unit.controlled);
  const now = w.player.unit; run(w, 0.2, { mx: 0, my: 0, switchDir: 1 }); assert.strictEqual(w.player.unit, now, 'switched again too soon');
  run(w, 1.2, { mx: 0, my: 0, switchDir: -1 }); assert.notStrictEqual(w.player.unit, now); }
console.log('switch ok');

// A medic heals friends nearby, and killing one pays the other side a bounty.
{ const { w, me } = empty(); me.x = 50; me.z = 150;
  const medic = soldier(0, 'medic', 0, 100, 9020), hurt = soldier(0, 'tank', 6, 100, 9021); hurt.hp = 50; medic.hp = medic.max = 70; hurt.vx = hurt.vz = 0;
  w.units.push(medic, hurt); run(w, 3); assert.ok(hurt.hp > 70, 'medic did not heal'); 
  const before = w.teams[1].metal; w.units.push(soldier(1, 'bot', 20, 100, 9022));
  w.shots.push({ team: 1, x: medic.x, z: medic.z, ox: medic.x, oz: medic.z, vx: 0, vz: 0, dmg: 9999, splash: 0, kind: 'bot', y0: 1, y: 1, life: 1, range: 20 });
  run(w, 0.2); assert.ok(w.teams[1].metal > before + 40, 'no bounty for killing a medic'); }
// Enemy gunners pick a medic over a nearer ordinary unit.
{ const { w, me } = empty(); me.x = 50; me.z = 150; const gun = soldier(1, 'bot', 0, 0, 9030);
  const near = soldier(0, 'bot', 0, 14, 9031), medic = soldier(0, 'medic', 0, 22, 9032); w.units.push(gun, near, medic);
  assert.strictEqual(w.nearest(1, gun, 30).type, 'medic'); }
console.log('medic ok');

// The commander's laser reaches past its main gun and kills everything along its line.
{ const { w, me } = empty(); me.x = 50; me.z = 150;
  const cmd = soldier(1, 'commander', 0, -40, 9040);
  const far = soldier(0, 'tank', 0, 4, 9041), farther = soldier(0, 'bot', 0, 8, 9042); // 44 and 48 away: beyond the main gun
  w.units.push(cmd, far, farther); run(w, 1.2);
  assert.ok(!w.units.some((u) => u.id === 9041), 'laser missed the first target');
  assert.ok(!w.units.some((u) => u.id === 9042), 'laser stopped at the first target'); }
console.log('laser ok');

// A commander boxed in by trees still shoots: it ignores a gunship it cannot hit and fires at what it can.
{ const { w, me } = empty(); me.x = 50; me.z = 150;
  const cmd = soldier(1, 'commander', 0, -100, 9050);
  const tree = (x, z) => ({ x, z, r: 1.1, kind: 'tree' });
  for (const [x, z] of [[0, -92], [3, -93], [-3, -93]]) { Sim.OBSTACLES.push(tree(x, z)); }
  w.units.push(cmd, soldier(0, 'gunship', 0, -94, 9051), soldier(0, 'tank', 14, -78, 9052));
  run(w, 3);
  assert.ok(!w.units.some((u) => u.id === 9052), 'commander never fired at the tank it could see');
  Sim.OBSTACLES.length -= 3; }
// Ordinary gunners skip a target hidden behind a rock and shoot a visible one.
{ const { w, me } = empty(); me.x = 50; me.z = 150;
  Sim.OBSTACLES.push({ x: 0, z: -80, r: 3, kind: 'rock' });
  const gun = soldier(1, 'tank', 0, -95, 9060), hidden = soldier(0, 'bot', 0, -70, 9061), seen = soldier(0, 'bot', 18, -75, 9062);
  w.units.push(gun, hidden, seen);
  assert.strictEqual(w.nearest(1, gun, 30, (e) => w.clearShot(gun, e)).id, 9062, 'did not skip the hidden target');
  Sim.OBSTACLES.pop(); }
console.log('targeting ok');

// A nuke wipes out the centre, hurts the edge, spares nothing, and counts toward the player's score.
{ const { w, me } = empty(); me.x = 50; me.z = 150;
  const T = w.teams[0]; T.nukeReady = true; T.readyAt = w.time;
  const a = soldier(1, 'tank', 0, 0, 9070), b = soldier(1, 'bot', 15, 0, 9071), far = soldier(1, 'bot', 40, 0, 9072), friend = soldier(0, 'bot', 3, 3, 9073);
  w.units.push(a, b, far, friend);
  run(w, 0.1, { mx: 0, my: 0, nuke: { x: 0, z: 0 } });
  assert.strictEqual(w.nukes.length, 1, 'nuke did not launch');
  run(w, Sim.NUKE.flight - 0.2); // units walk during the flight, which is how you dodge a nuke; put them back for the blast
  for (const [u, x, z] of [[a, 0, 0], [b, 15, 0], [far, 40, 0], [friend, 3, 3]]) { u.x = x; u.z = z; }
  run(w, 0.5);
  assert.ok(!w.units.includes(a) && !w.units.includes(friend), 'centre survived');
  assert.ok(w.units.includes(far), 'nuke reached too far');
  assert.ok(b.hp < b.max, 'edge took no damage');
  assert.ok(w.stats.nukeKills >= 1 && w.score().total > 0, 'nuke kills not scored'); }
// The commander's death blast destroys units close by.
{ const { w, me } = empty(); me.x = 50; me.z = 150;
  const cmd = soldier(1, 'commander', 0, 0, 9080), bystander = soldier(1, 'bot', 6, 0, 9081);
  w.units.push(cmd, bystander);
  w.shots.push({ team: 0, x: 0, z: 0, ox: 0, oz: 0, vx: 0, vz: 0, dmg: 99999, splash: 0, kind: 'bot', y0: 1, y: 1, life: 1, range: 20 });
  run(w, 0.2); assert.ok(!w.units.includes(bystander), 'commander blast spared a bot next to it'); }
// Tab can reach the commander, and its D-Gun fires.
{ const { w, me } = empty(); me.x = 0; me.z = 100;
  const cmd = soldier(0, 'commander', 4, 100, 9090); w.units.push(cmd, soldier(1, 'bot', 0, 40, 9091));
  run(w, 0.1, { mx: 0, my: 0, switchDir: 1 });
  assert.strictEqual(w.player.kind, 'commander', 'could not switch to the commander');
  run(w, 0.1, { mx: 0, my: 0, dgun: true, heading: Math.PI });
  assert.ok(w.shots.some((s) => s.kind === 'laser' && s.mine), 'D-Gun did not fire'); }
console.log('nuke, commander and score ok');

// Friendly fire: off by default; when on, a shot hits an ally in its way but never the unit that fired it.
for (const ff of [false, true]) {
  const w = Sim.create({ seed: 3, friendlyFire: ff });
  const me = w.player.unit; me.x = 50; me.z = 150;
  w.units = [me];
  w.buildings = w.buildings.filter((b) => b.kind === 'factory' || b.kind === 'mex' || b.kind === 'silo');
  w.buildings.forEach((b) => { if (b.kind === 'factory') b.job = { type: 'artillery', done: -1e9 }; });
  const shooter = soldier(0, 'tank', 0, 0, 9100), ally = soldier(0, 'bot', 0, 10, 9101);
  w.units.push(shooter, ally);
  w.shots.push({ team: 0, owner: 9100, x: 0, z: 1, ox: 0, oz: 1, vx: 0, vz: 40, dmg: 50, splash: 0, kind: 'tank', y0: 2, y: 2, life: 1, range: 27 });
  for (let i = 0; i < 15; i++) w.step(1 / 30, { mx: 0, my: 0 });
  assert.strictEqual(shooter.hp, shooter.max, 'a shot hurt the unit that fired it');
  assert.strictEqual(ally.hp < ally.max, ff, ff ? 'friendly fire on, but the ally was not hit' : 'friendly fire off, but the ally was hit');
}
console.log('friendly fire ok');
