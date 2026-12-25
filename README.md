# Ember Isles — Relight the Seven Lanterns

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/yohji-chen/ember-isles-open-world/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/yohji-chen/ember-isles-open-world/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original open-world adventure that runs offline in a desktop or
phone browser.
The seven great lanterns of Emberfall island have gone dark and ember
sprites nest in the roads. Cross the island on foot and by sail boat —
Lantern Village, Sunpatch Farm, the Wheatwhistle Windmill, Mothwood
Forest, the Ruins of Emberkeep, Cinderpeak volcano, Frostveil Peak,
Mirror Lake, the Shrine of Tides and Dawnspire Lighthouse — help its
people, gather 24 star shards, and relight every lantern.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve the `game/` folder with any static HTTP server. The game makes
no network requests: terrain, buildings, characters, music and weather
are all procedural, rendered with a small hand-written WebGL engine.

| Input | Action |
| --- | --- |
| W A S D | Move relative to the camera (W = screen up; W/S sail, A/D steer on the boat) |
| Mouse drag / wheel | Camera orbit / zoom |
| Shift | Sprint |
| Space | Jump; hold in a fall to glide |
| E | Talk, relight a lantern, board or leave the boat |
| F or click | Swing the lantern staff |
| M | Island map |
| Esc | Pause (save, sound, restart) |

On a phone (touch controls appear automatically): left thumbstick moves
(push it to the rim to sprint), drag the right side of the screen to
orbit the camera, and tap 交互 (talk / relight / sail), 攻击 (swing),
跳跃 (jump; hold to glide), 地图 (map) or Ⅱ (pause). Tapping dialogue
advances it. A gold banner and breadcrumb trail always point to the
current objective, so the first goal — Elder Maren in Lantern Village —
is clear from the first seconds.

Features: a nine-step quest chain across twelve named landmarks joined
by roads, villagers with dialogue, ember-sprite combat, 24 collectible
star shards, a sail boat with wake and steering, swimming and gliding,
a day/night cycle with stars, passing rain storms, fireflies and
blossom petals, a live minimap and full island map painted from the
same heightfield as the terrain, a compass with a quest beacon,
procedural music and ambience, and local save with continue. Guidance
and discovery: an objective banner with distance and direction arrow, a
gold breadcrumb trail, landmark signposts on first arrival, light beams
over dark lanterns and nearby star shards, shard/villager markers on
both maps, and a nearest-shard hint in the quest card. Movement and
camera use frame-rate independent exponential damping (velocity-vector
locomotion, shortest-arc facing, smoothed camera target and focus), so
walking, turning and dragging feel the same at any frame rate.

![Lantern Village road, windmill on the horizon](screenshots/1-cover.jpg)
![Ember sprites at the Ruins of Emberkeep](screenshots/2-ruins.jpg)
![Sailing to Dawnspire Lighthouse](screenshots/3-coast.jpg)
![The island from Frostveil Peak, all seven lanterns lit](screenshots/4-peak.jpg)

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored make.fun library.

## Layout

- `game/src/world.js` — island heightfield, regions, road network
- `game/src/props.js` — buildings, landmarks, forests, scenery
- `game/src/characters.js` — hero, villagers, sprites, boat, gulls
- `game/src/renderer.js` — WebGL renderer, sky, particles pass
- `game/src/main.js` — game loop, movement, combat, quests, HUD
- `game/src/story.js` — lanterns, shards, villagers, quest chain
- `game/src/sky.js`, `audio.js`, `particles.js`, `minimap.js` — systems

MIT licensed; see `LICENSE`.
