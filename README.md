# Ember Isles — Relight the Seven Lanterns

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/yohji-chen/ember-isles-open-world/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/yohji-chen/ember-isles-open-world/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**A complete open-world adventure in your browser — no download, no
account, works offline on desktop and phone.** The seven great lanterns
of Emberfall island have gone dark and ember sprites nest in the roads.
Cross the island on foot and by sail boat, help its people, fight the
sprites, gather 24 star shards, and relight every lantern.

![Lantern Village road, windmill on the horizon](screenshots/1-cover.jpg)

| In the game | Count |
| --- | --- |
| Great lanterns to relight | 7 |
| Named landmarks (village, windmill, lighthouse, ruins, volcano, snowpeak, lake, shrine…) | 12 |
| Star shards to collect | 24 |
| Quests in the story chain | 9 |
| Villagers with dialogue | 6 |
| Ember sprites nesting in camps and on roads (incl. 5 violet crowned elites) | 31 |
| Wind rings to glide through for a lift | 8 |
| Golden lantern-moths to catch | 9 |
| Collection-book badges (pause menu) | 12 |
| Island errands on the quest board | 12 |
| Emberbloom herb nodes / star-crystal clusters to gather | 18 / 10 |
| Cookpots (tonics & feasts) / fishing spots | 3 / 4 |
| Rideable pony (Cinder) + party companion (Wren) | 1 + 1 |
| Floor-guardian boss (the Ashen Warden, phased) | 1 |
| Sprite kinds (chaser, spitter, dasher, elite, boss) | 5 |
| Hero levels with sword-skill unlocks | 6 |

**Grow stronger, RPG-style:** every shard, moth, lantern, errand and
sprite scattered earns XP through six levels — Lv.2 unlocks the
**Ember Nova** sword skill (R), Lv.3 the **Whirling Arc** (T), plus a
bigger heart, a harder-hitting staff and faster feet. Gather
emberbloom and star crystals, fish the piers, cook tonics and feasts
at three cookpots, enhance your staff to +5 at the village anvil,
spend a crystal as a **transfer crystal** (C) to blink home, and take
**12 errands** from the quest board. Lantern Village is a safe zone
where sprites lose their nerve and you slowly mend; the wilds are not.
Ride **Cinder the pony**, recruit **Wren** into your party (she
follows and zaps sprites), fast-travel between relit lanterns, answer
rotating island events (farm raids, fallen stars), and face the
**Ashen Warden** in its Emberkeep arena — a phased floor guardian
with minion summons, ember volleys, charges and jumpable shockwaves.
Pause (Esc) is a full status menu: level, inventory, errands,
collection book and fast travel.

Also in the world: a sail boat with wake and steering, swimming,
gliding through eight wind rings that lift you back into the sky,
golden moths fluttering at beloved places (the first waits on the
harbor road), violet elite sprites ruling the great camps, a
collection book of twelve badges in the pause menu, a day/night cycle
with stars and shooting stars, passing rain storms followed by
rainbows, fireflies and blossom petals, a live minimap and full island map painted from the
same heightfield as the terrain, a compass with a quest beacon, gold
breadcrumb guidance to your objective, landmark signposts on first
arrival, procedural music and ambience, and local save with continue.
Everything is procedural — terrain, buildings, characters, music and
weather — rendered with a small hand-written WebGL engine. Models are
built from chamfered, tapered and smooth-shaded primitives (half-timbered
houses with flower-box windows, five-lobed tree canopies, craggy displaced
boulders, a barrel-bodied pony, a three-section sail hull) lit with
wrap-around diffuse and rim light, so the island reads soft and storybook
rather than blocky. The game makes no network requests.

![Ember sprites at the Ruins of Emberkeep](screenshots/2-ruins.jpg)
![Sailing to Dawnspire Lighthouse](screenshots/3-coast.jpg)
![The island from Frostveil Peak, all seven lanterns lit](screenshots/4-peak.jpg)

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve the `game/` folder with any static HTTP server.

**First goal:** catch the golden moth on the harbor road, follow the
gold arrow and breadcrumb trail north to Elder Maren in Lantern
Village, then relight the Village Lantern — the first of seven. A gold objective banner always shows where to go and
how far it is, so you are never lost.

| Input | Action |
| --- | --- |
| W A S D | Move relative to the camera (W = screen up; W/S sail, A/D steer on the boat) |
| Mouse drag / wheel | Camera orbit / zoom |
| Shift | Sprint |
| Space | Jump; hold in a fall to glide |
| E | Talk, relight, gather, cook, fish, ride, quest board, anvil, sail |
| F or click | Three-hit staff combo (sweep → backhand → overhead chop); attack mid-air to dive-chop |
| R | Ember Nova sword skill (Lv.2+, 6 s cooldown) |
| T | Whirling Arc sword skill (Lv.3+, 4 s cooldown) |
| Q | Drink a tonic / eat a feast |
| C | Transfer crystal — spend ◆1, blink to Lantern Village |
| M | Island map (herbs, crystals, boss, events marked) |
| Esc | Status menu: errands, inventory, badges, fast travel |

On a phone, touch controls appear automatically: a visible left
thumbstick moves (push it to the rim to sprint), dragging the right
side of the screen orbits the camera, and labelled buttons tap
交互 (talk / relight / sail), 攻击 (tap repeatedly for the three-hit combo), 跳跃 (jump; hold to
glide), 地图 (map), 技能 (sword skill), 药水 (tonic) and Ⅱ (pause / status menu). Tapping dialogue advances it —
and never attacks by accident. Movement and camera use frame-rate
independent exponential damping, so walking, turning and dragging feel
the same at any frame rate.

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
