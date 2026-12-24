# Ember Isles — Relight the Seven Lanterns

An original open-world adventure that runs offline in a desktop browser.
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
| W A S D | Move (W/S sail, A/D steer on the boat) |
| Mouse drag / wheel | Camera orbit / zoom |
| Shift | Sprint |
| Space | Jump; hold in a fall to glide |
| E | Talk, relight a lantern, board or leave the boat |
| F or click | Swing the lantern staff |
| M | Island map |
| Esc | Pause (save, sound, restart) |

Features: a quest chain across twelve named landmarks joined by roads,
villagers with dialogue, ember-sprite combat, collectibles, a sail boat,
day/night cycle with stars, passing rain storms, fireflies, a live
minimap and full island map, compass, procedural music and ambience,
and local save.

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
