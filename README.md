# Frontline Unit

A small 3D browser game: you are one robot in a much bigger battle.
Unofficial fan tribute inspired by [Beyond All Reason](https://www.beyondallreason.info/).
All models are original and built in code; no BAR art is used.

## Run locally

    python3 -m http.server 8137

Then open http://localhost:8137

## Plan

- [x] 1. Feel: one unit moving, shooting and dashing on phone and computer
- [x] 2. Battle: both armies, factories and economy, damage, death and respawn, win or lose
- [x] 3. Variety and economy: metal spots, builders, reclaimers, new units, four player robots, commanders
- [ ] 4. Polish: effects, sound, menus, phone performance
- [ ] Giant walker as a final boss (still scenery)

Decisions: a winnable battle; player is Armada (blue) first, Cortex later.

## Tests

    node test/balance.js

Simulates whole matches to check the battle is winnable.

## Economy rules

- Income per second: 6 + 2 for each metal extractor (Hard gives red +5%, Easy -25%).
- Army limit: 12 + 2 for each extractor, up to 40 (red +1 on Hard, -6 on Easy).
- After 10 minutes, buildings take double damage.
- The player drives an ordinary unit and takes over a nearby one when it is destroyed.
- Each factory spends up to 6 metal per second on its current unit; each construction turret adds 3 (max 4 per factory).
- With no stored metal, factories stall.

## Keyboard focus check

Open http://localhost:8137/test/frame.html, start a battle, click outside the game, click back and press WASD.

## Controls

- Move WASD, aim with the mouse, click to fire, Space to dodge.
- Tab (Shift+Tab) jumps to another friendly unit, nearest the fighting first.
- V toggles first person; 1 and 3 pick first and third person directly.

## Weapons

- Projectiles are about 1.7x faster than before. Half of all enemy shots lead a moving target; half aim straight at it.
- Shots leave the barrel (see `MUZZLE` in `js/sim.js`).
- In first person, artillery uses an elevated chase view; look up and down to change its range.

## Sound

- `js/sound.js` synthesizes all effects and the battle music with the Web Audio API (no audio files).
- Audio starts on the Start button because browsers require a click. M toggles music, N toggles effects.
- Music gets more intense as the fighting heats up.

## Medics and the commander

- A medic (green cross) appears now and then, never more than one per side at a time. It heals friendly units in reach; killing one pays 50 metal.
- The commander also has a long-range laser that kills what it hits and passes through every unit in its line. It recharges every 7 seconds; at 1 to 3.5 seconds matches stalled.
- The commander watches a wide area and walks out to meet any fight, but never crosses midfield.

## Overhaul (score, leaderboard, nukes, commander)

- **Score**: metal value of what you destroy, +100 per medic, +25 per best-streak kill, +1500 for a win plus a speed bonus; times 0.6 / 1 / 1.6 for Easy / Medium / Hard. Only nukes you launch yourself count.
- **Leaderboard** (`js/board.js`): the artifact's shared `db`, collection `scores`, one document per player (their best run), id = the player's user id. Rules: everyone reads; each player writes only their own; the owner can remove any. Viewers who can't write (view-only, signed out, or outside claude.ai) get this device's best runs instead.
- **Nukes**: a silo in each base charges from 60 s for 150 s. F launches yours at the cursor (phones: their biggest group). Red fires a few seconds after it is ready; blue fires itself after 20 s if you don't. Destroying a silo stops that side's nukes.
- **Commander**: Tab can switch into your commander; G or right click fires the D-Gun (7 s recharge). A commander's death blast destroys everything within 13.
- **Graphics**: High / Low on the start screen (Low by default on phones).
- Esc or P pauses.
- **Friendly fire** (start screen, on by default): shots and blasts also hit your own side, never the unit that fired.
- **More grunts**: each finished bot brings a free second bot half the time; the army limit is 14 + 2.4 per extractor, up to 48.
- Direct-fire shots fly 1.8× their weapon's range before fading (artillery lands where aimed).

## Missions

Each mission is a description in `MISSIONS` in `js/sim.js`: map size, terrain, metal spots, each side's buildings, build orders, difficulty settings, par time and a challenge. `Sim.create({ mission })` builds the battle from it, and the game rebuilds its scenery (sky, ground, mountains, terrain) when the mission changes.

1. **Frontline** (starter): the original grassland. Red is weaker here: income ×0.62 / 0.8 / 0.95 and army −8 / −4 / −1 on Easy / Medium / Hard.
2. **Magma Rift** (hard): a lava river across the middle with two bridges and a ford. Lava burns ground units (30/s); AI units walk to a crossing first. Two geothermal vents at the ford pay triple metal. Red has a forward factory just past the river and bunkers at its bridges. New units for both sides: the **strider** (climbs over rocks and ridges) and the **flak walker** (shreds aircraft).
3. **Fortress Kessel** (brutal): snow, frozen lakes and storms that slow ground units. Blue starts with 3 extractors. Red sits behind two rings of walls with gates (its own units pass; yours must break through), six factories, bunkers, a **shield dome** that stops fire from outside it (walk in to shoot), a **long-range cannon** that shells your army every 18 s with a warning ring, and a **Juggernaut** boss every 150 s (from 2:00; +150 metal for killing it). Blue builds **hover tanks** that skim water and ice.

**Stars** (saved on the device): win, win within par (8:00 / 10:00 / 12:00), and a challenge (a 5-kill streak; destroy the forward factory yourself; destroy a Juggernaut yourself).

**Leaderboards**: one per mission. Frontline keeps the `scores` collection; the others use `scores-rift` and `scores-kessel`, with the same rules.

Each mission has its own music key and tempo (A minor 150, G minor 160, E minor 138).

    MISSION=rift DIFF=medium STYLE=good SEEDS=3 node test/balance.js
