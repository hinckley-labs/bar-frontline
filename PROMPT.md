# Frontline Unit: one prompt to build the game

Paste everything below the line into Claude (claude.ai, or Claude Code). It builds a 3D browser game you can play on a phone or a computer.

---

Build me a complete, polished 3D browser game called **Frontline Unit**. It should be a single shareable web page that plays well on both mobile and desktop. Use Three.js r128 from cdnjs. Generate all art and audio in code, with no image or sound files. Keep the game rules in a graphics-free simulation module so they can be tested headlessly, and keep rendering, input, models, sound and the leaderboard in separate modules.

## The idea

It's an unofficial tribute inspired by the RTS *Beyond All Reason*, but every robot design is original. You are **one ordinary robot** in a huge battle between Blue (your side, Armada-style) and Red. Armies keep spawning from factories at both ends of a big battlefield.

- You move, shoot and dodge like everyone else. You are not special: you have the same hit points as any unit of your type.
- When you die, you take over a nearby friendly unit and keep fighting, like Star Wars Battlefront.
- Tab (or a SWITCH button) jumps to another friendly unit at any time, nearest the fighting first.
- Win by pushing Red back and destroying all their factories. Lose if Blue's factories fall.
- There are three missions, each with its own map, look and enemy, all open from the start (see Missions).

## Battlefield and look

- A long battlefield with bases at each end, and terrain to fight around: boulders, pines, ruins, ridges and water.
- Shots are blocked by obstacles. Units path around them.
- Aim for realistic-looking art: MeshStandardMaterial, merged vertex-colored geometry, PCF soft shadows, sRGB output, ACES tone mapping, an environment map, and drifting clouds.
- Use InstancedMesh for shots, particles and health bars, so hundreds of units stay fast.
- Offer a Graphics High/Low option. Low reduces pixel ratio, shadows, particles and lights.

## Units (original designs, each a different role)

- **Bot (grunt):** fast, light blaster.
- **Rocket bot:** slower, harder-hitting rockets.
- **Tank:** tough, with big shells and big explosions.
- **Gunship:** a flying fast attacker.
- **Artillery:** lobs shells in high arcs, has a minimum range, and must not be able to hit things that are too close.
- **Commander:**
  - Each side has one. Normally it sits in base and joins the fight when its base is in trouble. It advances toward the fighting but never past midfield.
  - Its gun one-shots anything.
  - The player can Tab into it and fire a **D-Gun**: a giant laser on a 7-second cooldown (G key or right-click).
  - When it dies it explodes, damaging everything nearby.
- **Construction bot:** builds metal extractors, power and construction turrets.
- **Reclaim bot:** sucks up wreckage and turns it back into metal. This is the comeback mechanic for the losing side.
- **Medic:**
  - Rare: never more than one per side alive at a time.
  - Shown with a green cross. It heals nearby friendly units.
  - Killing an enemy medic pays a 50 metal bounty and bonus score.

Every side spawns lots of grunts: about 50% more than the base rate.

Mission units (see Missions):

- **Strider:** a light walker that climbs straight over rocks and ridges.
- **Flak walker:** weak against ground, deadly against aircraft, and prefers air targets.
- **Hover tank:** skims over water, ice and lava pools that stop other ground units.
- **Juggernaut:** a huge boss walker with a three-shot spread, about 2000 hit points, and a metal bounty when killed.

## Missions

Describe each mission as data (map size, obstacles, metal spots, each side's buildings, build orders, difficulty table, par time, challenge, theme), so the simulation builds any of them from the same code. The start screen shows one card per mission with its stars, a short briefing and an objective line. Each mission has its own sky, ground, scenery, music key and tempo.

1. **Frontline (starter):** the original grassland battle, tuned easier: Red gets about 60% / 80% / 95% income on Easy / Medium / Hard.
2. **Magma Rift (hard), volcanic:**
   - A glowing lava river crosses the middle. Lava burns ground units that wade in. Two bridges and a shallow ford cross it.
   - AI units path to a crossing first. Each side keeps to its own half of a bridge, and a unit that is jammed for a moment sidesteps, so columns never lock up.
   - Two geothermal vents at the ford pay triple metal.
   - Red has a forward factory just past the river and bunkers guarding the bridges. Both sides build striders and flak.
   - Embers rise from the lava.
3. **Fortress Kessel (brutal), frozen:**
   - Snow, frozen lakes and periodic snowstorms that slow ground units.
   - Blue starts with fewer extractors. Red sits behind two rings of breakable walls with gates; its own units pass through, yours must break in.
   - Red has six factories, bunkers, and a **shield dome** that blocks fire from outside it (walk inside to shoot what it protects).
   - A **long-range cannon** shells your army every so often, with a warning ring on the ground first.
   - A **Juggernaut** arrives every few minutes. Blue builds hover tanks.

**Stars:** three per mission, saved on the device: win, win within par time (8 / 10 / 12 minutes), and a challenge (a 5-kill streak; destroy the forward factory yourself; destroy a Juggernaut yourself). Show them on the mission cards and on the end screen, marking new ones.

## Economy (BAR-style, but simple)

- **Metal spots:** placed around the map. Each holds one metal extractor (mex). Mexes give metal income.
- **Army cap:** a base value plus extra per mex, so holding more metal spots means a bigger army.
- **Factories:** turn metal into units. More build power builds faster.
- **Construction (nano) turrets** next to factories add build power.
- **Eco panel:** shows, side by side for Blue and Red:
  - metal stored;
  - income per second;
  - mex count;
  - build power;
  - army size versus cap;
  - wreckage being reclaimed.
- **Income and spending must add up.** The panel must make clear why a side with more mexes can still show lower income, for example when a mex is damaged or under construction, and should explain that in a tooltip or label.
- **Defensive turrets** guard each base.

## Nukes

- Each base has a nuke silo, which charges over a couple of minutes.
- Every kill the player makes adds 1% to Blue's nuke charge. Red's nuke keeps its normal timing.
- When charged, the player can launch it (F key or a NUKE button), aiming where they choose.
- Blue auto-launches if the player waits too long. Red launches a few seconds after its silo is ready.
- Warning: a red target ring on the ground, a siren and a "NUKE INCOMING" banner. Then a slim missile flies in.
- Impact: a white flash, a mushroom cloud, and heavy damage to units and buildings in a large radius.
- Destroying the enemy silo stops their nukes.
- Only nukes the player launches count toward their score.

## Combat feel (this matters most)

- **Projectiles:** visible lasers, bolts and shells that come out of the actual gun barrels.
  - Make them fast and chaotic.
  - Shots travel about 1.8× the unit's targeting range before fading. Artillery is the exception.
- **Leading:** about half of all AI shooters lead their target, so you have to dodge. The other half fire straight at you.
- **Player aim:** many guns sit off to the side of the body (the commander's is on its shoulder). The player's shots must fly from the barrel to the exact point being aimed at, not parallel to the aim line, or they pass beside small targets. The player's shots also count as hitting a little wider than the target's body, the commander's most.
- **Crowds:** friendly units step out of the way of the unit the player drives, so a marching column never shoves the player along. Enemies still block.
- **Muzzle flash and recoil** on every shot. Tanks get bigger shots and bigger explosions than bots.
- **Explosions** differ per unit type, with:
  - debris;
  - smoke;
  - shock rings;
  - a short-lived light.
- **Feedback:**
  - hit markers when your shots land;
  - a red screen-edge flash when you take damage;
  - a kill feed;
  - kill-streak announcements in big text ("DOUBLE KILL", "RAMPAGE", and so on).
- **Friendly fire:** an option on the start screen, **on by default** and remembered between visits. When on, shots and blasts also hurt your own side, though never the unit that fired.
- **Difficulty:** Easy, Medium and Hard. Each changes Red's income and army size. Easy should be reliably winnable, while Hard should be tough.

## Controls

**Desktop**
- WASD to move; the mouse aims; click to fire.
- Space to dodge-dash, with a cooldown.
- Tab to switch unit (Shift+Tab to cycle backwards).
- F for the nuke, and G or right-click for the D-Gun.
- V (or 1 and 3) to toggle between first and third person.
- M for music, N for sound effects, Esc or P to pause.
- A MENU button beside the minimap also pauses. The pause menu has **Quit to main menu**, which takes a second click (or Q) so a battle is never thrown away by accident.
- Key handling must never get stuck after the page loses and regains focus, or after a Cmd shortcut on a Mac (which swallows key releases), and must not capture keys while you type in a text field.

**First person**
- The camera sits at the unit's head, and the crosshair is exactly centered.
- Artillery's first-person camera sits higher, so you can see where shells land.

**Touch (phones)**
- A left thumb stick to move.
- Touch anywhere on the right half to fire instantly and drag to aim. Firing must work on mobile.
- A compact thumb cluster in the bottom right:
  - a big FIRE button;
  - DODGE above it;
  - SWITCH, D-GUN and NUKE beside it.
- A pause button, and the eco panel collapsed into a tap-to-open mini readout.
- Nothing may overlap or be cut off in portrait or landscape, and the layout must respect safe areas.
- Show clear on-screen instructions for touch players on the start screen.

## Sound (Web Audio only, all synthesized)

- **Signal chain:**
  - effects through their own compressor, music beside it, both into a final peak limiter, so a wall of explosions never squashes the music;
  - separate music and effects buses;
  - convolution reverb;
  - light distortion;
  - stereo panning based on where each sound is relative to the camera.
- **Lasers** should sound like Star Wars blasters: FM-synthesized pitch sweeps that dive from high to low. Blue and Red should sound slightly different. They must not sound like squeaks or mice.
- **Explosions:**
  - soft-attack thumps with a roar and a low rumble;
  - no short clicky noise bursts, which sound like popping balloons;
  - bigger units get bigger booms.
- **Other sounds:**
  - a nuke siren, launch and impact;
  - a "nuke ready" cue;
  - kill, hit-marker and streak stingers.
- **Music:**
  - intense battle music at about 150 BPM in A minor;
  - layers that build with how intense the fighting is;
  - scheduled about 1 s ahead, topped up every frame as well as by a timer;
  - explosions dip the music only slightly and only when close to the listener, easing back smoothly;
  - after a slow frame, skip any missed beats rather than playing them all at once.
- **Robustness. Sound must never drop out:**
  - a voice cap and a rate budget for effects, with a separate small cap for explosions; near the cap, only nearby sounds play;
  - if the music ever stops mid-battle, restart it;
  - resume the audio context on any tap, click or key press, and when the device suspends it;
  - a periodic health check that rebuilds the mix if it ever goes silent or produces NaN values;
  - an audio status line in the pause menu, for debugging.

## Screens

- **Start screen:**
  - the title over a live battle running behind it, with the camera orbiting slowly;
  - the mission cards, then the difficulty choice;
  - toggles for music, sound effects, friendly fire and graphics;
  - a big DEPLOY button;
  - "How to fight" and "Know the field" panels;
  - the leaderboard.
- **Pause screen:** resume, sound and view toggles, leave battle, and the audio status line.
- **End screen:**
  - win or loss and the mission name, plus Play Again and Change Mission near the top;
  - the three stars, with new ones marked;
  - a score that counts up, with a breakdown:
    - kills;
    - buildings destroyed;
    - medics;
    - streaks;
    - win bonus;
    - speed bonus;
    - the difficulty multiplier (Easy ×0.6, Medium ×1, Hard ×1.6);
  - a stat grid: accuracy, best streak, time, nuke kills, time as commander;
  - a field to post the score under a callsign of up to 16 characters.

## Leaderboard

- When the page runs as a claude.ai artifact, use the artifact shared database (`db` and `user` capabilities).
  - One top list per mission. Each player keeps one entry per mission: their best score.
  - Store them at `scores/<userId>` (Frontline), `scores-rift/<userId>` and `scores-kessel/<userId>`, with rules so anyone can read but each person can only write their own entry.
- Otherwise, fall back to a local leaderboard in localStorage.
- Show callsigns with textContent only, never as HTML.
- Filter chips: All, Easy, Medium, Hard.

## HUD

- Top left: the current unit's name, health, load and cooldown bars, enemy and friendly counts, and live score.
- Left: the eco panel.
- Top right: a minimap showing units, buildings, metal spots and the frontline.
- Bottom right on desktop: ability tiles for Dodge, Switch, D-Gun and Nuke, with cooldown fill.
- Hide the HUD while on the start screen.

## Quality bar

- Write simulation tests in Node, covering:
  - damage;
  - unit switching;
  - commander one-shots;
  - leading shots;
  - medic healing, bounty and the one-per-side limit;
  - nukes;
  - scoring;
  - friendly fire;
  - each mission: lava burns but bridges don't, units cross at crossings, vents pay triple, the shield blocks outside fire only, hover units cross ice, walls block only the other side, the cannon fires, the Juggernaut spawns, and stars;
  - kills charging the nuke, bridge traffic not jamming, the commander hitting small bots, and crowds not carrying the player.
- Run headless AI-vs-AI balance simulations to tune difficulty.
- Make sure it runs at a smooth frame rate on a laptop and on a mid-range phone.
- Then publish it as a shareable page.
