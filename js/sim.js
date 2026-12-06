// Battle rules with no graphics, so whole matches can be simulated in Node.
// Team 0 is blue (base at +z), team 1 is red (base at -z).
const Sim = (() => {
  const BOUNDS = { x: 55, z: 215 };

  // Army and worker units. cost is in metal.
  const TYPES = {
    bot:       { cost: 20,  hp: 34,  speed: 8,   range: 20, dmg: 4,  cool: 0.9, r: 1.1, shot: 44 },
    rocket:    { cost: 35,  hp: 40,  speed: 6,   range: 31, dmg: 13, cool: 2.2, r: 1.2, shot: 36, splash: 2.5 },
    tank:      { cost: 90,  hp: 170, speed: 4.5, range: 27, dmg: 18, cool: 2.4, r: 3.0, shot: 41, splash: 3 },
    gunship:   { cost: 70,  hp: 75,  speed: 10,  range: 22, dmg: 5,  cool: 0.5, r: 1.6, shot: 54, air: true },
    artillery: { cost: 110, hp: 80,  speed: 3.5, range: 55, dmg: 30, cool: 5.5, r: 2.4, lob: 1.4, splash: 6, minRange: 14 },
    commander: { cost: 400, hp: 1300, speed: 4,  range: 30, dmg: 99999, cool: 2.8, r: 3.2, shot: 58, splash: 3,
      // A second weapon: a very fast laser that reaches farther, kills what it hits and passes through every unit in its line.
      laser: { speed: 150, range: 48, cool: 7 } },
    builder:   { cost: 40,  hp: 60,  speed: 7,   r: 1.3, worker: true },
    reclaimer: { cost: 40,  hp: 60,  speed: 7,   r: 1.3, worker: true },
    // A rare healer. It mends friendly units near it, so killing the enemy's pays a bounty.
    medic:     { cost: 60,  hp: 70,  speed: 7.5, r: 1.2, worker: true, heal: 12, healRange: 16 },
  };
  const BUILDINGS = {
    factory: { hp: 600,  r: 6 },
    mex:     { hp: 160,  r: 2.6 },
    silo:    { hp: 600,  r: 3.5 },
    turret:  { hp: 260,  r: 2, range: 33, dmg: 10, cool: 0.9, shot: 41 },
    nano:    { hp: 220,  r: 1.5 },
  };
  // The player drives an ordinary unit: same armor, speed and weapon. The only extra is a short dodge.
  const PLAYER = { dodgeBoost: 2.8, dodgeTime: 0.22, dodgeCool: 2.2, shield: 1, switchTime: 1.4, swapCool: 1 };
  // buildPower is how much metal per second a factory can turn into units. Construction turrets add to it.
  const ECONOMY = { base: 6, perMex: 2, start: 150, mexTime: 7, reclaimRate: 14, wreckShare: 0.4,
    buildPower: 6, nanoPower: 3, nanoMax: 4, nanoCost: 60, nanoTime: 6,
    // Army limit grows with the extractors a side holds.
    armyBase: 14, armyPerMex: 2.4, armyMax: 48,
    // About 50% more grunts: each finished bot brings a free second bot half the time.
    gruntBonus: 0.5 };
  // income and army only change on the red side, and the game shows it when they do.
  const DIFFICULTY = {
    easy:   { income: 0.75, army: -6 },
    medium: { income: 1,    army: 0 },
    hard:   { income: 1.05, army: 1 },
  };
  // Where each factory's construction turrets stand, relative to the factory.
  const NANO_SLOTS = [[-9, 3], [9, 3], [-9, -5], [9, -5]];

  const ROCKS = [[-8, 20, 2.2], [14, -4, 1.7], [-30, -22, 3.2], [8, -62, 2.6], [34, 28, 3], [-36, 62, 2],
    [-4, 76, 1.8], [40, -70, 3.4], [-20, 118, 2.8], [24, -118, 2.8], [30, 110, 2], [-24, -98, 2]]
    .map(([x, z, r]) => ({ x, z, r, kind: 'rock' }));

  // Terrain. Everything blocks ground movement; everything except water also blocks direct fire.
  const OBSTACLES = ROCKS.slice();
  const add = (kind, x, z, r) => OBSTACLES.push({ x, z, r, kind });
  // Units steer around whole groups (a ridge, a copse) so they cannot snag between the pieces.
  const ZONES = ROCKS.slice();
  const zone = (x, z, r) => ZONES.push({ x, z, r });
  for (const side of [1, -1]) {
    for (const [x, z] of [[18, 22], [-32, 72]]) { zone(x, side * z, 7.3); for (const dx of [-4.5, 0, 4.5]) add('ridge', x + dx, side * z, 2.8); }
    for (const [x, z] of [[22, 85], [-45, 28]]) { zone(x, side * z, 7); add('water', x, side * z, 7); }
    for (const [x, z] of [[-10, 60], [8, 68]]) { zone(x, side * z, 4); for (const dx of [-2, 2]) add('ruin', x + dx, side * z, 2); }
    for (const [x, z] of [[-12, 102], [15, 140], [46, 52]]) {
      zone(x, side * z, 5.6);
      for (const [dx, dz] of [[0, 0], [4, 2], [-3, 3], [2, -4], [-4, -2]]) add('tree', x + dx, side * z + dz, 1.1);
    }
  }
  const COVER = OBSTACLES.filter((o) => o.kind !== 'water');
  // Is there a clear line for direct fire from a to b?
  function clearShot(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
    return !OBSTACLES.some((o) => {
      if (o.kind === 'water') return false;
      const f = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.z - a.z) * dz) / len2));
      return (a.x + dx * f - o.x) ** 2 + (a.z + dz * f - o.z) ** 2 < o.r * o.r;
    });
  }

  // Metal spots. The six nearest each base start with extractors on them.
  const SPOTS = [];
  for (const side of [1, -1]) for (const x of [-42, -25, -8, 8, 25, 42]) SPOTS.push({ x, z: side * 207, home: side > 0 ? 0 : 1 });
  for (const [x, z] of [[-38, 0], [0, 0], [38, 0], [-20, 45], [20, 45], [-20, -45], [20, -45], [-40, 95], [40, 95], [-40, -95], [40, -95]]) {
    SPOTS.push({ x, z, home: null });
  }

  const MUZZLE = {
    bot: { y: 1.55, fwd: 1.5, side: 0.9, alt: true }, rocket: { y: 2.5, fwd: 1.4, side: 0.75, alt: true },
    tank: { y: 2.75, fwd: 5.8, side: 0 }, gunship: { y: 5.9, fwd: 2.9, side: 1.5, alt: true },
    artillery: { y: 5.8, fwd: 4.1, side: 0 }, commander: { y: 5, fwd: 3.9, side: 3.4 }, turret: { y: 3.6, fwd: 4.4, side: 0 }, laser: { y: 5, fwd: 3, side: -3.4 },
  };
  const MEDIC_BOUNTY = 50, MEDIC_EVERY = 15, MEDIC_MAX = 1;
  // Nuclear silos: one per base. Each charges once the battle is under way; the strike lands after a visible warning.
  const NUKE = { start: 60, charge: 150, flight: 5.5, kill: 11, radius: 19, unitDmg: 220, buildingDmg: 450, autoLaunch: 20 };
  // Score: what you destroyed (by metal value), a bonus for winning fast, times the difficulty.
  const SCORE = { building: { factory: 400, mex: 120, turret: 200, nano: 80, silo: 350 }, medic: 100, streak: 25, win: 1500, speed: 2,
    mult: { easy: 0.6, medium: 1, hard: 1.6 } };
  // How far a direct-fire shot flies, as a multiple of its weapon's range (was 1.2; 50% farther = 1.8). Artillery lands where aimed.
  const SHOT_REACH = 1.8;
  const OVERTIME = 600; // seconds, after which buildings take double damage so a deadlock ends
  const BUILD_ORDER = ['bot', 'bot', 'rocket', 'bot', 'tank', 'bot', 'gunship', 'rocket', 'artillery'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
  const dirOf = (team) => (team === 0 ? -1 : 1); // which way the team advances
  const homeZ = (team) => (team === 0 ? 1 : -1) * 185;

  // Final score for the player, with the parts that made it up.
  function score(w) {
    const S = w.stats, won = w.over === 'win';
    const parts = {
      destroyed: Math.round(S.killValue),
      medics: S.medics * SCORE.medic,
      streak: S.bestStreak * SCORE.streak,
      victory: won ? SCORE.win : 0,
      speed: won ? Math.max(0, Math.round((900 - w.time) * SCORE.speed)) : 0,
    };
    const base = Object.values(parts).reduce((a, b) => a + b, 0);
    const mult = SCORE.mult[w.difficulty] || 1;
    return { total: Math.round(base * mult), parts, mult, accuracy: S.shots ? S.hits / S.shots : 0 };
  }

  function create({ cap = ECONOMY.armyMax, seed = Date.now(), difficulty = 'medium', friendlyFire = false } = {}) {
    // With friendly fire on, shots and blasts hurt everyone except the unit that fired them.
    const ff = !!friendlyFire;
    const canHit = (shot, e) => (ff ? e.id !== shot.owner : e.team !== shot.team);
    const mode = DIFFICULTY[difficulty] || DIFFICULTY.medium; // unknown names play as Medium
    let s = seed % 2147483647 || 1;
    const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    let nextId = 1;
    const w = { friendlyFire: ff, units: [], buildings: [], shots: [], wrecks: [], events: [], nukes: [], time: 0, over: null, cap, deaths: 0, kills: 0, difficulty,
      stats: { kills: {}, killValue: 0, buildings: 0, medics: 0, shots: 0, hits: 0, damage: 0, streak: 0, bestStreak: 0, nukeKills: 0, commanderTime: 0 } };
    w.spots = SPOTS.map((p) => ({ x: p.x, z: p.z, home: p.home, mex: null }));
    w.teams = [0, 1].map(() => ({ nuke: 0, nukeReady: false, readyAt: 0, metal: ECONOMY.start, income: 0, bonus: 1, power: 0, spend: 0, reclaimed: 0, order: 0, rallied: false }));

    function addBuilding(team, kind, x, z, done = true) {
      const t = BUILDINGS[kind];
      const b = { id: nextId++, team, kind, x, z, r: t.r, hp: done ? t.hp : t.hp * 0.25, max: t.hp, progress: done ? 1 : 0,
        cool: rnd(), job: null, working: null, heading: team === 0 ? Math.PI : 0 };
      w.buildings.push(b);
      return b;
    }
    for (const team of [0, 1]) {
      const side = team === 0 ? 1 : -1;
      for (const x of [-30, 0, 30]) addBuilding(team, 'factory', x, side * 185);
      for (const [x, z] of [[-24, 130], [24, 130], [0, 158]]) addBuilding(team, 'turret', x, side * z);
      addBuilding(team, 'silo', 46, side * 168);
    }
    for (const spot of w.spots) if (spot.home !== null) spot.mex = addBuilding(spot.home, 'mex', spot.x, spot.z);

    function addUnit(team, type, x, z) {
      const t = TYPES[type];
      const u = { id: nextId++, team, type, x, z, r: t.r, hp: t.hp, max: t.hp, cool: rnd() * (t.cool || 1), air: !!t.air,
        lane: clamp(x + (rnd() - 0.5) * 20, -46, 46), heading: team === 0 ? Math.PI : 0, target: null, working: null };
      w.units.push(u);
      return u;
    }
    // Start with the two armies already meeting in the middle, and a builder each.
    for (const team of [0, 1]) {
      const side = team === 0 ? 1 : -1;
      for (let i = 0; i < 12; i++) {
        const type = i % 6 === 5 ? 'tank' : i % 4 === 3 ? 'rocket' : 'bot';
        addUnit(team, type, -40 + (i % 6) * 16 + rnd() * 4, side * (30 + (i % 2) * 14 + rnd() * 6));
      }
      addUnit(team, 'builder', -20, side * 80);
      addUnit(team, 'builder', 20, side * 80);
    }

    // player mirrors whichever unit is being driven, so the rest of the game can read it directly.
    const player = w.player = { team: 0, unit: null, kind: 'bot', x: 0, z: 55, hp: 0, max: 1, r: 1, heading: Math.PI, alive: false,
      wait: 0, swap: 0, shield: 0, dashTime: 0, dashCool: 0, dashX: 0, dashZ: -1, reload: 0, vx: 0, vz: 0 };

    const count = w.count = (team, kind) => w.buildings.filter((b) => b.team === team && b.kind === kind && b.hp > 0 && b.progress >= 1).length;
    w.homeMex = (team) => w.spots.filter((p) => p.home === team && p.mex && p.mex.team === team && p.mex.hp > 0).length;
    const armyLimit = w.armyLimit = (team) => Math.max(8, Math.min(w.cap, Math.round(ECONOMY.armyBase + ECONOMY.armyPerMex * count(team, 'mex')))
      + (team === 1 ? mode.army : 0));
    const armySize = w.armySize = (team) => w.units.filter((u) => u.team === team && !TYPES[u.type].worker).length;

    function muzzleAt(from, kind, heading) {
      const m = MUZZLE[kind];
      let side = m.side;
      if (m.alt) { from.alt = -(from.alt || 1); side *= from.alt; } // twin guns fire in turn
      const sin = Math.sin(heading), cos = Math.cos(heading);
      return { x: from.x + sin * m.fwd + cos * side, z: from.z + cos * m.fwd - sin * side, y: m.y };
    }
    function shoot(team, from, heading, opts) {
      const m = muzzleAt(from, opts.kind, heading);
      if (opts.at) heading = Math.atan2(opts.at.x - m.x, opts.at.z - m.z); // off-centre guns aim from the barrel
      const shot = { team, owner: from.id, x: m.x, z: m.z, ox: m.x, oz: m.z, y: m.y, y0: m.y, range: opts.range,
        vx: Math.sin(heading) * opts.speed, vz: Math.cos(heading) * opts.speed,
        dmg: opts.dmg, splash: opts.splash || 0, kind: opts.kind, mine: !!opts.mine, over: opts.kind === 'gunship' || opts.kind === 'laser' || opts.kind === 'commander', pierce: !!opts.pierce,
        life: (opts.range * SHOT_REACH) / opts.speed };
      w.shots.push(shot);
      if (shot.mine) w.stats.shots++;
      w.events.push({ type: 'fire', id: from.id, kind: opts.kind, team, x: m.x, z: m.z, y: m.y, heading, mine: !!opts.mine });
      return shot;
    }
    function lead(from, target, time) {
      let x = target.x, z = target.z;
      for (let i = 0; i < 3; i++) {
        const t = time(Math.hypot(x - from.x, z - from.z));
        x = target.x + (target.vx || 0) * t;
        z = target.z + (target.vz || 0) * t;
      }
      return { x, z };
    }
    // Artillery arcs over everything and lands where the target was.
    function lob(team, from, at, t) {
      const heading = Math.atan2(at.x - from.x, at.z - from.z), m = muzzleAt(from, 'artillery', heading);
      const spread = from.controlled ? 0 : 2;
      const x = at.x + (rnd() - 0.5) * spread, z = at.z + (rnd() - 0.5) * spread;
      w.shots.push({ team, lob: true, sx: m.x, sz: m.z, ox: m.x, oz: m.z, y0: m.y, y: m.y, tx: x, tz: z, x: m.x, z: m.z, vx: 0, vz: 0,
        age: 0, dur: t.lob, dmg: t.dmg, splash: t.splash, kind: 'artillery', life: t.lob, mine: !!from.controlled, owner: from.id });
      if (from.controlled) w.stats.shots++;
      w.events.push({ type: 'fire', id: from.id, kind: 'artillery', team, x: m.x, z: m.z, y: m.y, heading, mine: !!from.controlled });
    }

    // Nearest living enemy of `team` within range of a point.
    // `ok` can reject targets, for example ones with terrain in the way. It is only tested on candidates that beat the best so far.
    function nearest(team, from, range, ok) {
      let best = null, bd = range * range;
      for (const u of w.units) {
        if (u.team === team || u.hp <= 0) continue;
        // Medics are priority targets, so they count as closer than they are.
        const d = dist2(u, from) * (u.type === 'medic' ? 0.4 : 1);
        if (d < bd && (!ok || ok(u))) { bd = d; best = u; }
      }
      for (const b of w.buildings) {
        if (b.team === team || b.hp <= 0) continue;
        const d = Math.max(0, Math.sqrt(dist2(b, from)) - b.r) ** 2;
        if (d < bd && (!ok || ok(b))) { bd = d; best = b; }
      }
      return best;
    }
    w.nearest = nearest;

    function pushOut(e, circles) {
      for (const o of circles) {
        const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz), min = o.r + e.r;
        if (d < min && d > 0.001) { e.x = o.x + (dx / d) * min; e.z = o.z + (dz / d) * min; }
      }
    }
    // Bend a heading so a ground unit passes around the nearest group of terrain in its way.
    function steer(u, a, reach = Infinity) {
      let first = null, near = Infinity;
      for (const o of ZONES) {
        const gap = Math.hypot(o.x - u.x, o.z - u.z) - o.r - u.r;
        if (gap > 7 || gap > near || gap > reach) continue;
        const to = Math.atan2(o.x - u.x, o.z - u.z);
        const off = Math.atan2(Math.sin(a - to), Math.cos(a - to));
        const width = Math.asin(Math.min(1, (o.r + u.r + 0.6) / Math.hypot(o.x - u.x, o.z - u.z)));
        if (Math.abs(off) < width) { near = gap; first = { to, off, width }; }
      }
      if (!first) return a;
      // Pick the closer side; when heading dead centre, stick to one side per unit.
      const side = Math.abs(first.off) > 0.12 ? Math.sign(first.off) : u.id % 2 ? 1 : -1;
      return first.to + side * (first.width + 0.1);
    }
    w.steer = steer;
    w.clearShot = clearShot;
    function walk(u, goal, dt, speed) {
      let a = Math.atan2(goal.x - u.x, goal.z - u.z);
      if (!u.air) a = steer(u, a, Math.hypot(goal.x - u.x, goal.z - u.z));
      u.heading = a;
      u.x = clamp(u.x + Math.sin(a) * speed * dt, -BOUNDS.x, BOUNDS.x);
      u.z = clamp(u.z + Math.cos(a) * speed * dt, -BOUNDS.z, BOUNDS.z);
    }

    // ---------- Economy ----------
    function updateEconomy(dt) {
      for (const team of [0, 1]) {
        const T = w.teams[team];
        T.bonus = team === 1 ? mode.income : 1;
        T.income = (ECONOMY.base + ECONOMY.perMex * count(team, 'mex')) * T.bonus;
        T.metal = Math.min(600, T.metal + T.income * dt);
        // Reclaim shows as a recent-average rate on the eco panel.
        T.reclaimed *= Math.exp(-dt / 4);
      }
    }

    function nextBuild(team) {
      const mine = (type) => w.units.filter((u) => u.team === team && u.type === type).length
        + w.buildings.filter((b) => b.team === team && b.job && b.job.type === type).length;
      if (mine('builder') < 3) return 'builder';
      if (mine('reclaimer') < 3 && w.wrecks.length > 3) return 'reclaimer';
      const T = w.teams[team];
      if (mine('medic') < MEDIC_MAX && T.order % MEDIC_EVERY === MEDIC_EVERY - 5 && T.medicOrder !== T.order && armySize(team) > 8) return 'medic';
      return BUILD_ORDER[w.teams[team].order % BUILD_ORDER.length];
    }

    const nanosOf = (f) => w.buildings.filter((b) => b.kind === 'nano' && b.factory === f.id && b.hp > 0);
    const powerOf = (f) => ECONOMY.buildPower + ECONOMY.nanoPower * nanosOf(f).filter((n) => n.progress >= 1).length;

    // Factories build gradually, drawing metal as they go. With too little metal they stall.
    function updateFactories(dt) {
      for (const team of [0, 1]) {
        const T = w.teams[team];
        const limit = armyLimit(team);
        let army = armySize(team) + w.buildings.filter((b) => b.team === team && b.job && !TYPES[b.job.type].worker).length;
        let power = 0, spent = 0;
        for (const f of w.buildings) {
          if (f.team !== team || f.kind !== 'factory' || f.hp <= 0) continue;
          const bp = powerOf(f);
          power += bp;
          f.working = false;
          if (!f.job) {
            const type = nextBuild(team);
            if (!TYPES[type].worker) {
              if (army >= limit) continue;
              T.order++; army++;
            }
            if (type === 'medic') T.medicOrder = T.order;
            f.job = { type, done: 0 };
          }
          const cost = TYPES[f.job.type].cost;
          const use = Math.min(bp * dt, cost - f.job.done, T.metal);
          T.metal -= use; f.job.done += use; spent += use;
          f.working = use > 0;
          if (f.job.done < cost - 1e-6) continue;
          const z = f.z + dirOf(team) * (f.r + 3.5);
          addUnit(team, f.job.type, f.x + (rnd() - 0.5) * 6, z);
          w.events.push({ type: 'spawn', x: f.x, z, team, what: f.job.type });
          if (f.job.type === 'bot' && rnd() < ECONOMY.gruntBonus && army < limit + 4) { addUnit(team, 'bot', f.x + (rnd() - 0.5) * 6, z + dirOf(team) * 2.5); army++; }
          f.job = null;
        }
        T.power = power;
        T.full = army >= limit;
        T.spend += ((dt > 0 ? spent / dt : 0) - T.spend) * Math.min(1, dt / 2);
        // Construction turrets glow while their factory is working.
        for (const n of w.buildings) {
          if (n.kind !== 'nano' || n.team !== team) continue;
          const f = w.buildings.find((b) => b.id === n.factory);
          n.working = n.progress >= 1 && f && f.hp > 0 && f.working ? { x: f.x, z: f.z } : null;
        }
      }
    }

    // The next construction turret a builder should work on: finish one, or add one when metal is piling up.
    function nanoJob(u) {
      const factories = w.buildings.filter((b) => b.team === u.team && b.kind === 'factory' && b.hp > 0);
      const unfinished = w.buildings.find((b) => b.team === u.team && b.kind === 'nano' && b.hp > 0 && b.progress < 1);
      if (unfinished) return { x: unfinished.x, z: unfinished.z, nano: unfinished, factory: unfinished.factory };
      // Only worth it when metal is spare, there is room for more units, and build power is not already ample.
      const T = w.teams[u.team], limit = armyLimit(u.team);
      if (T.metal < 200 || armySize(u.team) >= limit - 2 || T.power > T.income * 1.4) return null;
      factories.sort((p, q) => nanosOf(p).length - nanosOf(q).length);
      const f = factories[0];
      if (!f || nanosOf(f).length >= ECONOMY.nanoMax) return null;
      const taken = nanosOf(f);
      for (const [dx, dz] of NANO_SLOTS) {
        const x = f.x + dx, z = f.z + dz * -dirOf(u.team);
        if (!taken.some((n) => Math.abs(n.x - x) < 1 && Math.abs(n.z - z) < 1)) return { x, z, nano: null, factory: f.id };
      }
      return null;
    }

    // Comeback: the first time a side is badly pushed, its commander marches out. Once per battle.
    function updateRally() {
      for (const team of [0, 1]) {
        const T = w.teams[team];
        if (T.rallied || count(team, 'factory') === 0) continue;
        const side = team === 0 ? 1 : -1;
        const invaders = w.units.filter((u) => u.team !== team && !TYPES[u.type].worker && u.z * side > 112).length;
        const hurt = count(team, 'factory') < 3 || w.homeMex(team) < 6;
        if (invaders < 6 && !hurt) continue;
        T.rallied = true;
        addUnit(team, 'commander', 0, side * 168).lane = 0;
        w.events.push({ type: 'rally', team, x: 0, z: side * 168 });
      }
    }

    // ---------- Workers ----------
    const threat = (u, range) => w.units.find((e) => e.team !== u.team && !TYPES[e.type].worker && dist2(e, u) < range * range);
    const retreat = (u, dt) => walk(u, { x: u.x, z: homeZ(u.team) }, dt, TYPES[u.type].speed);

    function updateBuilder(u, dt) {
      u.working = null;
      if (threat(u, 17)) { u.target = null; u.job = null; return retreat(u, dt); }
      // One builder per side goes home to add build power when it is needed.
      if (u.job && u.job.nano && u.job.nano.hp <= 0) u.job = null;
      if (!u.job && !w.units.some((o) => o !== u && o.team === u.team && o.type === 'builder' && o.job)) u.job = nanoJob(u);
      if (u.job) return buildNano(u, dt);
      const open = (p) => !p.mex || p.mex.hp <= 0 || (p.mex.team === u.team && p.mex.progress < 1);
      if (u.target && !open(u.target)) u.target = null;
      if (!u.target) {
        let best = Infinity;
        for (const p of w.spots) {
          if (!open(p)) continue;
          if (w.units.some((o) => o !== u && o.team === u.team && o.type === 'builder' && o.target === p)) continue;
          if (threat({ team: u.team, x: p.x, z: p.z }, 22)) continue;
          // Prefer spots that are close and on our own side.
          const score = Math.sqrt(dist2(u, p)) + Math.max(0, p.z * dirOf(u.team)) * 1.4;
          if (score < best) { best = score; u.target = p; }
        }
      }
      const spot = u.target;
      if (!spot) {
        if (Math.abs(u.z - homeZ(u.team) * 0.75) > 6) walk(u, { x: u.lane, z: homeZ(u.team) * 0.75 }, dt, TYPES.builder.speed);
        return;
      }
      if (dist2(u, spot) > 6 ** 2) return walk(u, spot, dt, TYPES.builder.speed);
      if (!spot.mex || spot.mex.hp <= 0) spot.mex = addBuilding(u.team, 'mex', spot.x, spot.z, false);
      const m = spot.mex, step = dt / ECONOMY.mexTime;
      u.heading = Math.atan2(m.x - u.x, m.z - u.z);
      u.working = { x: m.x, z: m.z };
      m.progress = Math.min(1, m.progress + step);
      m.hp = Math.min(m.max, m.hp + m.max * 0.75 * step);
      if (m.progress >= 1) { w.events.push({ type: 'mex', team: u.team, x: m.x, z: m.z }); u.target = null; }
    }

    function buildNano(u, dt) {
      const job = u.job;
      const f = w.buildings.find((b) => b.id === job.factory);
      if (!f || f.hp <= 0) { u.job = null; return; }
      if (dist2(u, job) > 6 ** 2) return walk(u, job, dt, TYPES.builder.speed);
      const T = w.teams[u.team];
      if (!job.nano) job.nano = Object.assign(addBuilding(u.team, 'nano', job.x, job.z, false), { factory: job.factory });
      const n = job.nano;
      const step = Math.min(dt / ECONOMY.nanoTime, 1 - n.progress, T.metal / ECONOMY.nanoCost);
      T.metal -= step * ECONOMY.nanoCost;
      n.progress += step;
      n.hp = Math.min(n.max, n.hp + n.max * 0.75 * step);
      u.heading = Math.atan2(n.x - u.x, n.z - u.z);
      u.working = { x: n.x, z: n.z };
      if (n.progress >= 1 - 1e-6) { n.progress = 1; u.job = null; w.events.push({ type: 'mex', team: u.team, x: n.x, z: n.z }); }
    }

    function updateMedic(u, dt) {
      const M = TYPES.medic;
      u.working = null;
      if (threat(u, 15)) return retreat(u, dt);
      // Mend the most damaged friendly unit in reach.
      let patient = null, worst = 0.999;
      for (const o of w.units) {
        if (o === u || o.team !== u.team || o.hp >= o.max || dist2(o, u) > M.healRange ** 2) continue;
        if (o.hp / o.max < worst) { worst = o.hp / o.max; patient = o; }
      }
      if (patient) {
        patient.hp = Math.min(patient.max, patient.hp + M.heal * dt);
        u.working = { x: patient.x, z: patient.z };
        u.heading = Math.atan2(patient.x - u.x, patient.z - u.z);
        u.beat = (u.beat || 0) - dt;
        if (u.beat <= 0) { u.beat = 0.7; w.events.push({ type: 'heal', x: u.x, z: u.z, team: u.team }); }
        if (dist2(u, patient) > 8 ** 2) walk(u, patient, dt, M.speed * 0.8);
        return;
      }
      // Otherwise go to the nearest hurt friend, or trail the front of the army from behind.
      let hurt = null, bd = 70 ** 2;
      for (const o of w.units) if (o !== u && o.team === u.team && o.hp < o.max && dist2(o, u) < bd) { bd = dist2(o, u); hurt = o; }
      let goal = hurt;
      if (!goal) {
        const dir = dirOf(u.team);
        const front = w.units.filter((o) => o.team === u.team && !TYPES[o.type].worker && o.type !== 'commander')
          .sort((a, b) => b.z * dir - a.z * dir).slice(0, 5);
        if (!front.length) return;
        const cx = front.reduce((s, o) => s + o.x, 0) / front.length, cz = front.reduce((s, o) => s + o.z, 0) / front.length;
        goal = { x: cx, z: cz - dir * 9 };
      }
      if (dist2(u, goal) > 4 ** 2) walk(u, goal, dt, M.speed);
    }

    function updateReclaimer(u, dt) {
      u.working = null;
      if (threat(u, 15)) { u.target = null; return retreat(u, dt); }
      if (u.target && (u.target.metal <= 0 || !w.wrecks.includes(u.target))) u.target = null;
      if (!u.target) {
        let best = Infinity;
        for (const k of w.wrecks) {
          const d = Math.sqrt(dist2(u, k)) + Math.max(0, k.z * dirOf(u.team)) * 0.6;
          if (d < best && !threat({ team: u.team, x: k.x, z: k.z }, 18)) { best = d; u.target = k; }
        }
      }
      const k = u.target;
      if (!k) {
        if (Math.abs(u.z - homeZ(u.team) * 0.7) > 6) walk(u, { x: u.lane, z: homeZ(u.team) * 0.7 }, dt, TYPES.reclaimer.speed);
        return;
      }
      if (dist2(u, k) > 8 ** 2) return walk(u, k, dt, TYPES.reclaimer.speed);
      const take = Math.min(k.metal, ECONOMY.reclaimRate * dt);
      k.metal -= take;
      const T = w.teams[u.team];
      T.metal = Math.min(600, T.metal + take);
      T.reclaimed += take / 4;
      u.heading = Math.atan2(k.x - u.x, k.z - u.z);
      u.working = { x: k.x, z: k.z };
    }

    // ---------- Army ----------
    function updateSoldier(u, dt) {
      const t = TYPES[u.type];
      u.cool -= dt;
      if (u.type === 'commander') { // the laser fires on its own timer, at anything in its long reach
        const L = t.laser;
        u.cool2 = (u.cool2 === undefined ? 0.5 : u.cool2) - dt;
        const far = u.cool2 <= 0 ? nearest(u.team, u, L.range) : null;
        if (far) {
          const at = lead(u, far, (d) => d / L.speed);
          shoot(u.team, u, Math.atan2(at.x - u.x, at.z - u.z), { speed: L.speed, dmg: 99999, range: L.range, kind: 'laser', pierce: true, at });
          u.cool2 = L.cool;
        }
      }
      // Direct-fire units pick the nearest enemy they can actually see; aircraft, artillery and commanders shoot over terrain.
      const overTerrain = t.air || t.lob || u.type === 'commander';
      // The commander watches a wide area and walks out to meet any fight; others only notice what is close.
      const target = nearest(u.team, u, u.type === 'commander' ? 110 : t.range + 8, overTerrain ? null : (e) => clearShot(u, e));
      const reach = target ? Math.sqrt(dist2(u, target)) - (target.r || 0) : Infinity;
      const visible = !!target;
      if (visible && reach <= t.range && reach >= (t.minRange || 0)) {
        // Gunners lead moving targets.
        const at = lead(u, target, (d) => (t.lob ? t.lob : d / t.shot));
        u.heading = Math.atan2(at.x - u.x, at.z - u.z);
        if (u.cool <= 0) {
          // Half the shots lead the target and half aim straight at it, for a mix of behaviour.
          const aim = rnd() < 0.5 ? at : { x: target.x, z: target.z };
          if (t.lob) lob(u.team, u, aim, t);
          else shoot(u.team, u, Math.atan2(aim.x - u.x, aim.z - u.z) + (rnd() - 0.5) * 0.04,
            { speed: t.shot, dmg: t.dmg, range: t.range, kind: u.type, splash: t.splash, at: aim });
          u.cool = t.cool * (0.85 + rnd() * 0.3);
        }
        return;
      }
      if (target && reach < (t.minRange || 0)) return retreat(u, dt);
      // March up the lane; once near the enemy base, head for a building.
      let goal = { x: u.lane, z: u.z + dirOf(u.team) * 20 };
      if (u.z * dirOf(u.team) > 110) {
        let best = Infinity;
        for (const b of w.buildings) if (b.team !== u.team && b.hp > 0 && dist2(u, b) < best) { best = dist2(u, b); goal = b; }
      }
      if (target) goal = target;
      // The commander is a defender: it advances to fight but does not cross midfield.
      if (u.type === 'commander' && goal.z * dirOf(u.team) > 0) goal = { x: goal.x, z: 0 };
      if (u.type === 'commander' && dist2(u, goal) < 4) return;
      walk(u, goal, dt, t.speed);
    }

    function updateUnits(dt) {
      for (const u of w.units) {
        if (u.hp <= 0 || u.controlled) continue;
        const wasX = u.x, wasZ = u.z;
        if (u.type === 'builder') updateBuilder(u, dt);
        else if (u.type === 'reclaimer') updateReclaimer(u, dt);
        else if (u.type === 'medic') updateMedic(u, dt);
        else updateSoldier(u, dt);
        if (!u.air) pushOut(u, OBSTACLES);
        if (dt > 0) { u.vx = (u.x - wasX) / dt; u.vz = (u.z - wasZ) / dt; }
      }
      // Keep units from stacking, then keep them out of buildings. Aircraft fly over.
      const solid = w.buildings.filter((b) => b.hp > 0);
      for (let i = 0; i < w.units.length; i++) {
        const a = w.units[i];
        for (let j = i + 1; j < w.units.length; j++) {
          const b = w.units[j], min = a.r + b.r, dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
          if (a.air !== b.air || d2 >= min * min || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), push = ((min - d) / d) * 0.5;
          a.x -= dx * push; a.z -= dz * push; b.x += dx * push; b.z += dz * push;
        }
        if (!a.air) pushOut(a, solid);
      }
    }

    function updateTurrets(dt) {
      const t = BUILDINGS.turret;
      for (const b of w.buildings) {
        if (b.kind !== 'turret' || b.hp <= 0) continue;
        b.cool -= dt;
        const target = nearest(b.team, b, t.range, (e) => clearShot(b, e));
        if (!target) continue;
        const at = lead(b, target, (d) => d / t.shot);
        b.heading = Math.atan2(at.x - b.x, at.z - b.z);
        if (b.cool <= 0) {
          const aim = rnd() < 0.5 ? at : { x: target.x, z: target.z };
          shoot(b.team, b, Math.atan2(aim.x - b.x, aim.z - b.z), { speed: t.shot, dmg: t.dmg, range: t.range, kind: 'turret', at: aim });
          b.cool = t.cool;
        }
      }
    }

    // ---------- Damage ----------
    function addWreck(x, z, metal, what, team, heading) {
      w.wrecks.push({ id: nextId++, x, z, metal, what, team, heading, age: 0 });
      if (w.wrecks.length > 45) w.wrecks.shift();
    }

    function damage(e, dmg, mine) {
      if (e.hp <= 0 || e.shield > 0) return;
      const before = e.hp;
      e.hp -= e.kind && w.overtime ? dmg * 2 : dmg;
      e.hitAt = w.time; // drawn as a brief health bar
      if (mine && e.team === 1) w.stats.damage += Math.min(before, before - e.hp);
      if (e.controlled) {
        w.events.push({ type: 'hurt' });
        if (e.hp <= 0) {
          player.alive = false; player.hp = 0; player.wait = PLAYER.switchTime; w.deaths++;
          w.stats.streak = 0;
          w.events.push({ type: 'died', x: e.x, z: e.z });
        }
      }
      if (e.hp > 0) return;
      if (mine && e.team === 1) {
        const S = w.stats, what = e.kind || e.type;
        w.kills++;
        S.kills[what] = (S.kills[what] || 0) + 1;
        S.killValue += e.kind ? SCORE.building[e.kind] || 100 : TYPES[e.type].cost;
        if (e.kind) S.buildings++;
        if (e.type === 'medic') S.medics++;
        S.streak++;
        S.bestStreak = Math.max(S.bestStreak, S.streak);
        w.events.push({ type: 'kill', what, x: e.x, z: e.z, streak: S.streak });
      }
      // A commander's death blast destroys everything close to it, friend or foe.
      if (e.type === 'commander') {
        const near = w.units.filter((u) => u !== e && u.hp > 0 && !u.air && dist2(u, e) < 13 ** 2);
        later.push(() => { for (const u of near) damage(u, 99999, mine && u.team === 1); });
      }
      if (e.kind) w.events.push({ type: 'collapse', x: e.x, z: e.z, team: e.team, what: e.kind });
      else {
        if (e.type === 'medic') {
          const other = w.teams[1 - e.team];
          other.metal = Math.min(600, other.metal + MEDIC_BOUNTY);
          w.events.push({ type: 'bounty', team: 1 - e.team, x: e.x, z: e.z, amount: MEDIC_BOUNTY });
        }
        addWreck(e.x, e.z, TYPES[e.type].cost * ECONOMY.wreckShare, e.type, e.team, e.heading);
        w.events.push({ type: 'boom', x: e.x, z: e.z, what: e.type });
      }
    }

    const later = []; // damage that resolves after the current hit, so blasts do not recurse into each other
    function explode(shot, hit) {
      if (shot.splash) {
        const r2 = shot.splash ** 2, part = shot.lob ? 1 : 0.5;
        for (const u of w.units) if (canHit(shot, u) && u !== hit && !u.air && dist2(u, shot) < r2) damage(u, shot.dmg * part, shot.mine);
        if (shot.lob) for (const b of w.buildings) if (canHit(shot, b) && dist2(b, shot) < (shot.splash + b.r) ** 2) damage(b, shot.dmg, shot.mine);
      }
      if (shot.mine && hit && hit.team === 1) { w.stats.hits++; w.events.push({ type: 'hitmark' }); }
      w.events.push({ type: 'hit', x: shot.x, z: shot.z, team: shot.team, big: shot.splash || 0, kind: shot.kind, mine: shot.mine });
      shot.life = 0;
    }

    function updateShots(dt) {
      for (const p of w.shots) {
        if (p.lob) {
          p.age += dt;
          const f = Math.min(1, p.age / p.dur);
          p.x = p.sx + (p.tx - p.sx) * f; p.z = p.sz + (p.tz - p.sz) * f;
          if (f >= 1) explode(p);
          continue;
        }
        const steps = Math.ceil((Math.hypot(p.vx, p.vz) * dt) / 0.8) || 1;
        for (let i = 0; i < steps && p.life > 0; i++) {
          p.x += (p.vx * dt) / steps; p.z += (p.vz * dt) / steps;
          let hit = null;
          for (const u of w.units) if (canHit(p, u) && u.hp > 0 && dist2(p, u) < (u.r + 0.3) ** 2 && !(p.pierced && p.pierced.has(u.id))) { hit = u; break; }
          if (!hit) for (const b of w.buildings) if (canHit(p, b) && b.hp > 0 && dist2(p, b) < b.r * b.r) { hit = b; break; }
          if (hit && p.pierce && !hit.kind) { // a laser goes straight through units and only stops at buildings
            damage(hit, p.dmg, p.mine);
            (p.pierced = p.pierced || new Set()).add(hit.id);
            w.events.push({ type: 'hit', x: p.x, z: p.z, team: p.team, big: 0, kind: 'laser', mine: p.mine });
          } else if (hit) { damage(hit, p.dmg, p.mine); explode(p, hit); }
          else if (!p.over && COVER.some((o) => dist2(p, o) < o.r * o.r)) explode(p);
        }
        p.life -= dt;
      }
      w.shots = w.shots.filter((p) => p.life > 0);
    }

    // ---------- Player ----------
    const drivable = (u) => u.team === 0 && u.hp > 0 && !TYPES[u.type].worker && u.type !== 'commander';

    function mirror() {
      const u = player.unit;
      if (!u) return;
      Object.assign(player, { kind: u.type, x: u.x, z: u.z, max: u.max, r: u.r, hp: Math.max(0, u.hp), heading: u.heading,
        shield: u.shield || 0, reload: Math.max(0, u.cool), dgun: Math.max(0, u.cool2 || 0) });
    }

    function possess(u, shield) {
      if (player.unit) player.unit.controlled = false;
      u.controlled = true; u.shield = shield;
      Object.assign(player, { unit: u, alive: true, dashTime: 0, vx: 0, vz: 0 });
      mirror();
    }

    // Take over the closest friendly unit, passing over ones that are nearly dead if possible.
    function takeOver(from) {
      const all = w.units.filter(drivable);
      if (!all.length) return false;
      const healthy = all.filter((u) => u.hp > u.max * 0.4);
      const u = (healthy.length ? healthy : all).reduce((best, v) => (dist2(v, from) < dist2(best, from) ? v : best));
      possess(u, PLAYER.shield);
      u.cool = 0.3; player.dashCool = 0;
      w.events.push({ type: 'takeover', x: u.x, z: u.z, kind: u.type, heading: u.heading });
      return true;
    }
    takeOver({ x: 0, z: 55 });

    // Jump to another friendly unit without waiting to die. Units are ordered by how close they are to the enemy,
    // so the first press goes to the next unit nearest the fighting. Shift reverses.
    function switchUnit(dir) {
      const enemyDist = (u) => {
        let d = Infinity;
        for (const e of w.units) if (e.team === 1 && !TYPES[e.type].worker) d = Math.min(d, dist2(e, u));
        for (const b of w.buildings) if (b.team === 1 && b.hp > 0) d = Math.min(d, dist2(b, u));
        return d;
      };
      const list = w.units.filter((u) => drivable(u) || (u.team === 0 && u.type === 'commander' && u.hp > 0)).map((u) => [u, enemyDist(u)]).sort((a, b) => a[1] - b[1]).map((e) => e[0]);
      if (list.length < 2) return;
      const i = Math.max(0, list.indexOf(player.unit));
      const u = list[(i + dir + list.length) % list.length];
      possess(u, 0);
      if (u.type === 'commander') u.cool2 = 0; // taking the commander hands you a charged D-Gun
      player.swap = PLAYER.swapCool;
      w.events.push({ type: 'takeover', x: u.x, z: u.z, kind: u.type, heading: u.heading, swap: true });
    }

    function updatePlayer(dt, input) {
      const p = player;
      if (!p.alive) {
        p.wait -= dt;
        if (p.wait <= 0) takeOver(p);
        return;
      }
      p.swap = Math.max(0, p.swap - dt);
      if (input.switchDir && p.swap <= 0) { switchUnit(input.switchDir); return; }
      const u = p.unit, t = TYPES[u.type];
      u.shield = Math.max(0, u.shield - dt);
      u.cool -= dt;
      if (input.heading !== undefined) u.heading = input.heading;

      p.dashCool = Math.max(0, p.dashCool - dt);
      const mag = Math.hypot(input.mx, input.my);
      if (input.dash && p.dashCool === 0) {
        p.dashX = mag > 0.1 ? input.mx / mag : Math.sin(u.heading);
        p.dashZ = mag > 0.1 ? input.my / mag : Math.cos(u.heading);
        p.dashTime = PLAYER.dodgeTime; p.dashCool = PLAYER.dodgeCool;
        w.events.push({ type: 'dodge', x: u.x, z: u.z });
      }
      p.vx = input.mx * t.speed; p.vz = input.my * t.speed;
      if (p.dashTime > 0) {
        p.dashTime -= dt;
        p.vx = p.dashX * t.speed * PLAYER.dodgeBoost; p.vz = p.dashZ * t.speed * PLAYER.dodgeBoost;
      }
      u.x = clamp(u.x + p.vx * dt, -BOUNDS.x, BOUNDS.x);
      u.z = clamp(u.z + p.vz * dt, -BOUNDS.z, BOUNDS.z);
      u.vx = p.vx; u.vz = p.vz;

      if (u.type === 'commander') { // the D-Gun: the commander's piercing laser, on its own recharge
        w.stats.commanderTime += dt;
        u.cool2 = (u.cool2 || 0) - dt;
        if (input.dgun && u.cool2 <= 0) {
          const L = t.laser;
          shoot(0, u, u.heading, { speed: L.speed, dmg: 99999, range: L.range, kind: 'laser', pierce: true, mine: true });
          u.cool2 = L.cool;
        }
      }
      if (input.fire && u.cool <= 0) {
        const sin = Math.sin(u.heading), cos = Math.cos(u.heading);
        if (t.lob) {
          const d = clamp(input.aimDist || t.range * 0.7, t.minRange, t.range);
          lob(0, u, { x: u.x + sin * d, z: u.z + cos * d }, t);
          w.shots[w.shots.length - 1].mine = true;
        } else {
          shoot(0, u, u.heading, { speed: t.shot, dmg: t.dmg, range: t.range, kind: u.type, splash: t.splash, mine: true });
        }
        u.cool = t.cool;
      }
    }

    // ---------- Nukes ----------
    const siloOf = (team) => w.buildings.find((b) => b.team === team && b.kind === 'silo' && b.hp > 0);
    function launchNuke(team, x, z, byPlayer = false) {
      const T = w.teams[team], silo = siloOf(team);
      if (!T.nukeReady || !silo) return false;
      T.nukeReady = false; T.nuke = 0;
      const tx = clamp(x, -BOUNDS.x, BOUNDS.x), tz = clamp(z, -BOUNDS.z, BOUNDS.z);
      w.nukes.push({ team, sx: silo.x, sz: silo.z, tx, tz, x: silo.x, z: silo.z, age: 0, dur: NUKE.flight, mine: byPlayer }); // only your own launch scores
      w.events.push({ type: 'nukeLaunch', team, x: tx, z: tz });
      return true;
    }
    w.launchNuke = (x, z) => launchNuke(0, x, z, true);
    w.nukeTarget = () => bestNukeTarget(0);
    // Where a side's nuke would do the most harm: the enemy's thickest group of units, or failing that a building.
    function bestNukeTarget(team) {
      const foes = w.units.filter((u) => u.team !== team && !u.air);
      let best = null, most = 2;
      for (const u of foes) {
        let n = 0;
        for (const o of foes) if (dist2(o, u) < NUKE.kill ** 2) n += TYPES[o.type].cost > 80 ? 2 : 1;
        if (n > most) { most = n; best = u; }
      }
      if (best) return { x: best.x, z: best.z };
      const b = w.buildings.find((k) => k.team !== team && k.hp > 0 && k.kind === 'factory');
      return b ? { x: b.x, z: b.z } : null;
    }
    function updateNukes(dt) {
      for (const team of [0, 1]) {
        const T = w.teams[team];
        if (!siloOf(team)) { T.nuke = 0; T.nukeReady = false; continue; }
        if (!T.nukeReady && w.time > NUKE.start) {
          T.nuke = Math.min(1, T.nuke + dt / NUKE.charge);
          if (T.nuke >= 1) { T.nukeReady = true; T.readyAt = w.time; w.events.push({ type: 'nukeReady', team }); }
        }
        // Red fires after a short pause; blue fires on its own if the player has not used it in time.
        const wait = team === 1 ? 3 + ((T.readyAt * 7) % 4) : NUKE.autoLaunch;
        if (T.nukeReady && w.time - T.readyAt > wait) {
          const at = bestNukeTarget(team);
          if (at) launchNuke(team, at.x, at.z);
        }
      }
      for (const n of w.nukes) {
        n.age += dt;
        const f = Math.min(1, n.age / n.dur);
        n.x = n.sx + (n.tx - n.sx) * f; n.z = n.sz + (n.tz - n.sz) * f;
        if (f < 1) continue;
        // Detonation: everything at the centre is destroyed, and damage falls off toward the edge. It spares nobody.
        for (const u of w.units) {
          if (u.hp <= 0) continue;
          const d = Math.sqrt(dist2(u, n));
          if (d > NUKE.radius) continue;
          const mine = n.mine && u.team === 1;
          const before = u.hp;
          damage(u, d < NUKE.kill ? 99999 : NUKE.unitDmg * (1 - (d - NUKE.kill) / (NUKE.radius - NUKE.kill)), mine);
          if (mine && before > 0 && u.hp <= 0) w.stats.nukeKills++;
        }
        for (const b of w.buildings) {
          if (b.hp <= 0) continue;
          const d = Math.max(0, Math.sqrt(dist2(b, n)) - b.r);
          if (d < NUKE.radius) damage(b, NUKE.buildingDmg * (1 - d / NUKE.radius), n.mine && b.team === 1);
        }
        w.events.push({ type: 'nuke', x: n.tx, z: n.tz, team: n.team });
        n.done = true;
      }
      w.nukes = w.nukes.filter((n) => !n.done);
    }

    const beaten = (team) => count(team, 'factory') === 0 && w.homeMex(team) === 0;

    // input: { mx, my, heading, fire, dash }
    w.step = (dt, input) => {
      if (w.over) return;
      w.time += dt;
      if (!w.overtime && w.time > OVERTIME) { w.overtime = true; w.events.push({ type: 'overtime' }); }
      updateEconomy(dt);
      updateFactories(dt);
      updateRally();
      updatePlayer(dt, input);
      if (input.nuke) launchNuke(0, input.nuke.x, input.nuke.z, true);
      updateUnits(dt);
      updateTurrets(dt);
      updateShots(dt);
      updateNukes(dt);
      while (later.length) later.shift()();
      mirror();
      w.units = w.units.filter((u) => u.hp > 0);
      for (const k of w.wrecks) k.age += dt;
      w.wrecks = w.wrecks.filter((k) => k.metal > 0 && k.age < 90);
      for (const p of w.spots) if (p.mex && p.mex.hp <= 0) p.mex = null;
      // Destroyed extractors can be rebuilt, so drop their old records.
      w.buildings = w.buildings.filter((b) => b.hp > 0 || (b.kind !== 'mex' && b.kind !== 'nano'));
      if (beaten(1)) w.over = 'win';
      else if (beaten(0)) w.over = 'lose';
    };
    w.score = () => score(w);
    return w;
  }
  return { create, NUKE, SCORE, BOUNDS, OBSTACLES, MUZZLE, MEDIC_BOUNTY, SPOTS, PLAYER, TYPES, BUILDINGS, ECONOMY, DIFFICULTY };
})();
if (typeof module !== 'undefined') module.exports = Sim;
