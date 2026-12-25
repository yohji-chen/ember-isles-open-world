// Ember Isles — Relight the Seven Lanterns.
// An original open-world adventure: explore Emberfall island on foot and
// by sail boat, help its people, fight ember sprites, gather star shards
// and relight the seven great lanterns. Everything is procedural and
// offline: terrain, buildings, characters, music and weather.
import { Renderer } from './renderer.js';
import { GeometryBuilder } from './geometry.js';
import { buildTerrain, heightAt, slopeAt, landmark, LANDMARKS, WATER_Y } from './world.js';
import { buildScenery } from './props.js';
import { drawPerson, drawEmberSprite, drawBoat, drawGull, drawStarShard, drawLanternPost, drawGoldenMoth, drawPony, drawHerb, drawCrystal, drawCookpot } from './characters.js';
import { LANTERNS, SHARDS, NPCS, QUESTS, WIND_RINGS, GOLDEN_MOTHS, HERBS, CRYSTALS, COOKPOTS, FISH_SPOTS, BOSS_HOME, PONY_HOME } from './story.js';
import { Sky } from './sky.js';
import { Particles } from './particles.js';
import { GameAudio } from './audio.js';
import { drawMap } from './minimap.js';
import { clamp, damp, angleDamp, dist2d, hexColor, shadeColor, mat4Perspective, mat4LookAt, mat4Multiply, composeMatrix } from './math.js';
import { Rng } from './random.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const renderer = new Renderer(canvas);
const gl = renderer.gl;
const audio = new GameAudio();
const sky = new Sky();
const particles = new Particles();
const rng = new Rng(4242);

// ---- Static world meshes (one draw call each) ----
const terrainBuilder = new GeometryBuilder();
buildTerrain(terrainBuilder);
const terrainMesh = terrainBuilder.build(gl);
const scenery = buildScenery();
const sceneryMesh = scenery.solid.build(gl);
const glowMesh = scenery.glow.build(gl);
const sailsMesh = scenery.sails.build(gl);

// Water: a large animated disc built per frame is wasteful, so build a
// ring-grid once and bob it as a whole with a translucent material.
function buildWater() {
  const b = new GeometryBuilder();
  const rings = 34, segs = 80, R = 330;
  const cA = hexColor('#256f96'), cB = hexColor('#2a84ac');
  for (let r = 0; r < rings; r++) {
    const r0 = (r / rings) * R, r1 = ((r + 1) / rings) * R;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
      const c = (r + s) % 2 ? cA : cB;
      b.quad(
        [Math.cos(a0) * r0, 0, Math.sin(a0) * r0],
        [Math.cos(a1) * r0, 0, Math.sin(a1) * r0],
        [Math.cos(a1) * r1, 0, Math.sin(a1) * r1],
        [Math.cos(a0) * r1, 0, Math.sin(a0) * r1], c, 0.1);
    }
  }
  return b.build(gl);
}
const waterMesh = buildWater();

// Clouds: soft flattened spheres drifting over the island.
const clouds = [];
{
  const b = new GeometryBuilder();
  const crng = new Rng(99);
  for (let i = 0; i < 26; i++) {
    const cx = crng.range(-260, 260), cz = crng.range(-260, 260), cy = crng.range(58, 86);
    const s = crng.range(7, 15);
    for (let k = 0; k < 5; k++) {
      b.sphere(cx + crng.range(-s, s), cy + crng.range(-1.5, 1.5), cz + crng.range(-s * 0.4, s * 0.4),
        crng.range(s * 0.4, s * 0.68), hexColor('#ffffff'), { rings: 6, segments: 10, scaleY: 0.52, emissive: 0.58 });
    }
    clouds.push({ x: cx, z: cz });
  }
  var cloudMesh = b.build(gl);
}

// ---- Game state ----
const state = {
  mode: 'title',           // title | play | dialogue | map | pause | ending
  time: 0,
  player: {
    x: 0, z: 116, y: 0, vy: 0, vx: 0, vz: 0, heading: Math.PI, speed: 0,
    walkPhase: 0,
    hearts: 5, maxHearts: 5, attackT: 0, attackDur: 0.34, comboStep: 0, comboT: 0,
    hurtT: 0, gliding: false, onBoat: false,
  },
  // Camera: yaw/pitch/dist are what renders; tYaw/tPitch/tDist are where
  // input wants it. Each frame the rendered values damp toward the
  // targets, so drags glide instead of stepping with input events.
  camera: { yaw: Math.PI, pitch: 0.34, dist: 15, tYaw: Math.PI, tPitch: 0.34, tDist: 15 },
  lanterns: LANTERNS.map((l) => ({ ...l, lit: false })),
  shards: SHARDS.map((s) => ({ ...s })),
  rings: WIND_RINGS.map((r) => ({ ...r })),
  moths: GOLDEN_MOTHS.map((m) => ({ ...m })),
  eliteKills: 0,
  // v5 growth & systems
  xp: 0, level: 1, novaCd: 0,
  inv: { herbs: 0, crystals: 0, fish: 0, tonics: 0, feasts: 0 },
  gathered: 0, crafted: 0, fishCaught: 0, errandsDone: [],
  herbs: HERBS.map((h) => ({ ...h })),
  crystals: CRYSTALS.map((c) => ({ ...c })),
  bossDefeated: false, rodePony: false, feastT: 0, staffPlus: 0, companion: false, whirlCd: 0, drops: [],
  questIndex: 0,
  questTarget: null,
  metMaren: false,
  kills: 0,
  startedAt: 0,
  dialogue: null,
  discovered: new Set(), // landmark signposts, session only, never saved
  npcs: null, // filled below so the minimap can draw villagers
};
const boat = { x: -14, z: 186, heading: 0, speed: 0 }; // bow toward open sea
const pony = { x: PONY_HOME.x, z: PONY_HOME.z, heading: Math.PI, speed: 0, phase: 0, riding: false };
const projectiles = [];   // spitter / boss ember orbs
const shockwaves = [];    // boss ground rings: jump them
let fishing = null;       // { spot, phase: 'wait'|'bite', t }
const islandEvent = { t: 55, kind: null, x: 0, z: 0, ends: 0, round: 0 };
// Town safe zone: inside Lantern Village's lantern-light, wild sprites
// lose interest and the hero slowly mends. Outside is the wilds.
const inSafeZone = (x, z) => dist2d(x, z, 0, 96) < 34;
const companion = { x: -128, z: -18, heading: 0, speed: 0, walkPhase: 0, shootCd: 1 };
const npcs = NPCS.map((n) => ({ ...n, heading: rng.range(0, 6.28), wanderT: rng.range(2, 6), tx: n.x, tz: n.z, speed: 0, walkPhase: rng.range(0, 6.28) }));
state.npcs = npcs;
const sprites = [];
function spawnSprites() {
  // Five camps are ruled by a violet elite: same 31 sprites, but the
  // first sprite of each great camp is a crowned brute (7 hp, harder
  // hits, knockback-resistant) worth hunting for the collection book.
  const camps = [
    [-52, -78, 5, 1], [-128, -30, 3, 0], [18, -122, 4, 1], [-112, -128, 3, 1],
    [126, -104, 3, 1], [150, 108, 3, 1], [-120, 48, 2, 0], [0, 78, 2, 0], [84, 44, 2, 0], [-88, 92, 2, 0], [27, 101, 2, 0],
  ];
  let spawnIdx = 0;
  for (const [cx, cz, n, eliteCamp] of camps) {
    for (let i = 0; i < n; i++) {
      const elite = !!eliteCamp && i === 0;
      // Enemy variety: teal spitters keep range and lob embers,
      // magenta dashers telegraph then lunge. Elites stay chasers.
      const kind = elite ? 'elite'
        : spawnIdx % 7 === 3 ? 'spitter'
        : spawnIdx % 7 === 5 ? 'dasher' : 'chaser';
      spawnIdx++;
      const hp = elite ? 7 : kind === 'dasher' ? 2 : 3;
      sprites.push({
        x: cx + rng.range(-9, 9), z: cz + rng.range(-9, 9),
        homeX: cx, homeZ: cz, hp, maxHp: hp, elite, kind,
        heading: rng.range(0, 6.28),
        state: 'idle', t: rng.range(0, 3), hurtT: 0, attackCd: 0, alive: true, respawnT: 0,
        aggro: false, alertT: 0, shootCd: rng.range(1, 2.4), dashT: 0, dashCd: 0, vx: 0, vz: 0,
      });
    }
  }
}
spawnSprites();
// The Ashen Warden, boss of the Emberkeep ruins. Dormant until the
// hero comes close; phases at 66% / 33% summon minions and enrage.
const boss = {
  x: BOSS_HOME.x, z: BOSS_HOME.z, homeX: BOSS_HOME.x, homeZ: BOSS_HOME.z,
  hp: 34, maxHp: 34, elite: false, kind: 'boss', heading: 0,
  alive: true, aggro: false, alertT: 0, hurtT: 0, attackCd: 0,
  shootCd: 3, shockCd: 6, chargeT: 0, chargeCd: 5, vx: 0, vz: 0,
  summoned66: false, summoned33: false, respawnT: 0, t: 0,
};
const combatants = () => (boss.alive && !state.bossDefeated ? [...sprites, boss] : sprites);
const gulls = Array.from({ length: 14 }, (_, i) => ({
  cx: [-14, 168, 84][i % 3], cz: [180, 128, 28][i % 3],
  r: rng.range(16, 42), h: rng.range(16, 30), a: rng.range(0, 6.28), speed: rng.range(0.14, 0.3),
}));

// ---- Input ----
const keys = new Set();
let dragging = false, lastMouse = null, mouseMoved = 0;
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (state.mode === 'play') {
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyF') attack();
    if (e.code === 'KeyR') emberNova();
    if (e.code === 'KeyT') whirlArc();
    if (e.code === 'KeyC') useTransferCrystal();
    if (e.code === 'KeyQ') useTonic();
    if (e.code === 'KeyM') openMap();
    if (e.code === 'Escape') openPause();
    if (e.code === 'Space') jump();
  } else if (state.mode === 'dialogue' && (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter')) {
    advanceDialogue();
  } else if (state.mode === 'map' && (e.code === 'KeyM' || e.code === 'Escape')) {
    closeOverlay();
  } else if (state.mode === 'pause' && e.code === 'Escape') {
    closeOverlay();
  } else if (state.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
    startGame(false);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// Camera input only moves the target; updateCamera() damps the rendered
// camera toward it every frame. Input events arrive at their own rate
// (and coalesce), so applying them directly made drags step and jitter.
function orbitCamera(dx, dy, gainYaw, gainPitch) {
  const c = state.camera;
  c.tYaw -= dx * gainYaw;
  c.tPitch = clamp(c.tPitch + dy * gainPitch, 0.06, 1.25);
}
function snapCamera() {
  const c = state.camera;
  c.tYaw = c.yaw; c.tPitch = c.pitch; c.tDist = c.dist;
  camFocus = null; // re-seed the smoothed focus on the next frame
}
// Smoothed camera focus (see cameraPose): damps terrain bobbing out of
// the view while still tracking the hero tightly.
let camFocus = null;
function updateCamera(dt) {
  const c = state.camera;
  if (state.mode === 'title') { snapCameraTargetsOnly(); return; }
  // Lambda ~16/s: reaches the target in ~0.2 s, fast enough to feel
  // direct, slow enough to absorb per-event steps. Shortest-arc for yaw.
  c.yaw = angleDamp(c.yaw, c.tYaw, 16, dt);
  c.pitch = damp(c.pitch, c.tPitch, 16, dt);
  c.dist = damp(c.dist, c.tDist, 9, dt);
}
function snapCameraTargetsOnly() {
  const c = state.camera;
  c.tYaw = c.yaw; c.tPitch = c.pitch; c.tDist = c.dist;
}

// Pointer events also fire for touch. They must not drive the camera or
// attacks alongside the touch handlers below — that double-driving was a
// main source of touch camera judder (and tap-to-attack). Mouse/pen only.
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') return;
  dragging = true; mouseMoved = 0; lastMouse = [e.clientX, e.clientY];
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || !dragging || !lastMouse) return;
  const dx = e.clientX - lastMouse[0], dy = e.clientY - lastMouse[1];
  mouseMoved += Math.abs(dx) + Math.abs(dy);
  lastMouse = [e.clientX, e.clientY];
  orbitCamera(dx, dy, 0.0046, 0.0038);
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') return;
  dragging = false;
  if (state.mode === 'play' && mouseMoved < 6) attack();
});
canvas.addEventListener('pointercancel', () => { dragging = false; });
canvas.addEventListener('wheel', (e) => {
  const c = state.camera;
  c.tDist = clamp(c.tDist + Math.sign(e.deltaY) * 2.2, 8, 34);
}, { passive: true });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Touch: left half is a floating virtual stick (the visible base moves
// to the thumb), right half drags the camera. Touches are tracked by
// identifier so moving and looking at once never steal each other.
// Buttons (below) own their touches and stop them reaching the canvas.
let touchStick = null, touchCam = null;
const STICK_RADIUS = 46;   // px of thumb travel for full deflection
const STICK_DEAD = 0.14;   // dead zone, as a fraction of the radius
function shapeStick(rawX, rawY) {
  // Dead zone + response curve: gentle near the centre for precise
  // walking, full speed only near the rim (which also sprints).
  const mag = Math.hypot(rawX, rawY);
  if (mag < STICK_DEAD) return [0, 0];
  const scaled = Math.min(1, (mag - STICK_DEAD) / (1 - STICK_DEAD));
  const curved = Math.pow(scaled, 1.1);
  return [(rawX / mag) * curved, (rawY / mag) * curved];
}
function moveStickVisual(cx, cy, dx, dy) {
  const base = $('joyBase'), knob = $('joyKnob');
  if (!base || !knob) return;
  if (cx !== null) {
    base.style.left = `${cx - 59}px`;
    base.style.top = `${cy - 59}px`;
    base.style.bottom = 'auto';
  }
  knob.style.transform = `translate(calc(-50% + ${dx * 34}px), calc(-50% + ${dy * 34}px))`;
}
function resetStickVisual() {
  const base = $('joyBase'), knob = $('joyKnob');
  if (!base || !knob) return;
  base.style.left = '22px'; base.style.top = 'auto'; base.style.bottom = '28px';
  knob.style.transform = 'translate(-50%,-50%)';
}
canvas.addEventListener('touchstart', (e) => {
  for (const t of e.changedTouches) {
    // A touch already tracked must never be re-assigned to the other role.
    if ((touchStick && t.identifier === touchStick.id) ||
        (touchCam && t.identifier === touchCam.id)) continue;
    if (t.clientX < window.innerWidth / 2 && !touchStick) {
      touchStick = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 };
      moveStickVisual(t.clientX, t.clientY, 0, 0);
    } else if (!touchCam) {
      touchCam = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (touchStick && t.identifier === touchStick.id) {
      const rawX = clamp((t.clientX - touchStick.x) / STICK_RADIUS, -1, 1);
      const rawY = clamp((t.clientY - touchStick.y) / STICK_RADIUS, -1, 1);
      [touchStick.dx, touchStick.dy] = shapeStick(rawX, rawY);
      moveStickVisual(null, null, rawX, rawY);
    }
    if (touchCam && t.identifier === touchCam.id) {
      orbitCamera(t.clientX - touchCam.x, t.clientY - touchCam.y, 0.0048, 0.0038);
      touchCam.x = t.clientX; touchCam.y = t.clientY;
    }
  }
  e.preventDefault();
}, { passive: false });
function endTouch(e) {
  for (const t of e.changedTouches) {
    if (touchStick && t.identifier === touchStick.id) { touchStick = null; resetStickVisual(); }
    if (touchCam && t.identifier === touchCam.id) touchCam = null;
  }
}
canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);

// Touch buttons: one tap, one meaning. They stop propagation so a tap
// never falls through to the canvas (camera/attack), and dialogue taps
// advance dialogue only.
function bindTouchButton(id, down, up) {
  const el = $(id);
  if (!el) return;
  el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (down) down(); }, { passive: false });
  el.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); if (up) up(); }, { passive: false });
  el.addEventListener('touchcancel', (e) => { e.stopPropagation(); if (up) up(); }, { passive: false });
  el.addEventListener('mousedown', (e) => { e.preventDefault(); if (down) down(); });
  el.addEventListener('mouseup', (e) => { e.preventDefault(); if (up) up(); });
}
bindTouchButton('btnInteract', () => {
  if (state.mode === 'dialogue') advanceDialogue();
  else if (state.mode === 'play') interact();
});
bindTouchButton('btnAttack', () => { if (state.mode === 'play') attack(); });
bindTouchButton('btnSkill', () => { if (state.mode === 'play') emberNova(); });
bindTouchButton('btnTonic', () => { if (state.mode === 'play') useTonic(); });
bindTouchButton('btnJump',
  () => { keys.add('Space'); if (state.mode === 'play') jump(); },
  () => keys.delete('Space'));
bindTouchButton('btnMap', () => {
  if (state.mode === 'play') openMap();
  else if (state.mode === 'map') closeOverlay();
});
bindTouchButton('btnPause', () => {
  if (state.mode === 'play') openPause();
  else if (state.mode === 'pause') closeOverlay();
});
$('prompt').addEventListener('click', () => { if (state.mode === 'play') interact(); });
$('dialogue').addEventListener('touchstart', (e) => {
  e.preventDefault(); e.stopPropagation();
  if (state.mode === 'dialogue') advanceDialogue();
}, { passive: false });
$('mapOverlay').addEventListener('click', () => { if (state.mode === 'map') closeOverlay(); });

// ---- HUD ----
function toast(title, sub = '') {
  const el = $('toast');
  el.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`;
  el.classList.remove('hidden');
  el.style.opacity = '1';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.style.opacity = '0'; }, 2600);
}
function currentQuest() { return QUESTS[state.questIndex]; }
function refreshQuest() {
  const q = currentQuest();
  $('questKicker').textContent = `QUEST ${state.questIndex + 1} / ${QUESTS.length}`;
  $('questTitle').textContent = q.title;
  $('questText').textContent = q.text;
  state.questTarget = q.target();
}
function refreshHud() {
  const p = state.player;
  $('hearts').innerHTML = Array.from({ length: p.maxHearts }, (_, i) =>
    i < Math.ceil(p.hearts) ? '♥' : '<span class="lost">♥</span>').join('');
  const got = state.shards.filter((s) => s.taken).length;
  $('shards').textContent = `◆ ${got}/${state.shards.length}`;
  $('lanterns').textContent = `✦ ${state.lanterns.filter((l) => l.lit).length}/7`;
  $('clock').textContent = `${sky.isNight ? '☾' : '☀'} ${sky.clockLabel()}${sky.weather > 0.4 ? ' 🌧' : ''}`;
  $('levelBadge').textContent = `Lv.${state.level} · 🌿${state.inv.herbs} 🍵${state.inv.tonics}`;
  {
    const cur = LEVEL_XP[state.level - 1] || 0;
    const next = LEVEL_XP[state.level];
    $('xpFill').style.width = next ? `${Math.min(100, (state.xp - cur) / (next - cur) * 100)}%` : '100%';
    const nextErrand = ERRANDS.findIndex((e, i) => !state.errandsDone.includes(i));
    $('errandLine').textContent = nextErrand >= 0
      ? `📜 ${ERRANDS[nextErrand][1]} ${Math.min(ERRANDS[nextErrand][2](), ERRANDS[nextErrand][3])}/${ERRANDS[nextErrand][3]} · errands ${state.errandsDone.length}/${ERRANDS.length}`
      : `📜 All ${ERRANDS.length} errands complete!`;
    const skillBtn = $('btnSkill');
    if (skillBtn) skillBtn.textContent = state.level < 2 ? '技能🔒'
      : state.novaCd > 0 ? `技能${Math.ceil(state.novaCd)}` : '技能';
    const tonicBtn = $('btnTonic');
    if (tonicBtn) tonicBtn.textContent = `药水${state.inv.tonics + state.inv.feasts || ''}`;
    state.eventMarker = islandEvent.kind ? { x: islandEvent.x, z: islandEvent.z } : null;
    const bossOn = boss.alive && boss.aggro && !state.bossDefeated;
    $('bossBar').classList.toggle('hidden', !bossOn);
    if (bossOn) $('bossFill').style.width = `${Math.max(0, boss.hp / boss.maxHp * 100)}%`;
  }
  // No banner once the quest chain is done: free exploration.
  $('objectiveBanner').style.display =
    state.questIndex >= QUESTS.length - 1 ? 'none' : '';
  if (state.questTarget) {
    const q = state.questTarget;
    const d = Math.round(dist2d(p.x, p.z, q.x, q.z));
    $('questDistance').textContent = state.questIndex >= QUESTS.length - 1
      ? '◆ Free exploration — all seven lanterns lit'
      : d > 6 ? `◆ ${d} m to your objective` : '◆ You have arrived';
    // Objective banner: label, live distance, arrow relative to camera,
    // so the first 30 seconds always answer "where do I go?".
    const label = q.label || q.name || currentQuest().title;
    $('objectiveLabel').textContent = d > 6 ? label : `${label} — here!`;
    $('objectiveDist').textContent = d > 6 ? `${d} m` : '';
    let rel = Math.atan2(q.x - p.x, q.z - p.z) - state.camera.yaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    $('objectiveArrow').style.transform = `rotate(${-90 - rel * 180 / Math.PI}deg)`;
  }
  // Exploration hint: nearest untaken shard (the original 24; count and
  // indices unchanged, so old saves stay valid) + landmarks found.
  {
    let best = null, bestD = 1e9;
    for (const sh of state.shards) {
      if (sh.taken) continue;
      const dd = dist2d(p.x, p.z, sh.x, sh.z);
      if (dd < bestD) { bestD = dd; best = sh; }
    }
    const found = ` · ⌂ ${state.discovered.size}/${LANDMARKS.length}`;
    const hint = $('questHint');
    if (best && bestD <= 85) {
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const dir = dirs[Math.round(((Math.atan2(best.x - p.x, -(best.z - p.z)) * 180 / Math.PI) + 360) % 360 / 45) % 8];
      hint.textContent = `◆ Shard ${Math.round(bestD)} m ${dir}${found} landmarks`;
    } else if (best) {
      hint.textContent = `◆ ${state.shards.length - got} shards hidden${found} landmarks`;
    } else {
      hint.textContent = `◆ Every shard found!${found} landmarks`;
    }
  }
  // Compass strip slides with camera yaw (duplicated once for wrap).
  const strip = $('compassStrip');
  if (!strip.dataset.doubled) {
    strip.textContent = strip.textContent.replace(/ · · · N$/, '') + ' · · · ';
    strip.textContent += strip.textContent;
    strip.dataset.doubled = '1';
  }
  const segW = strip.scrollWidth / 2;
  const frac = ((state.camera.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
  strip.style.transform = `translateX(${($('compass').clientWidth || 258) / 2 - frac * segW - segW / 2}px)`;
}

// First arrival at each landmark names it and points at what is there.
const LANDMARK_HINTS = {
  village: 'Elder Maren waits by the plaza — follow the gold arrow',
  harbor: 'Pip the Fisher and a sail boat at the pier',
  lighthouse: 'Dawnspire Lantern — the last of the seven',
  windmill: 'Bram the Miller · Windmill Lantern on the hill',
  farm: 'Sella the Farmer · sprites in the pumpkin rows',
  forest: 'Wren of Mothwood · Mothwood Lantern in the trees',
  castle: 'Emberkeep Lantern among the ruins',
  volcano: 'Cinderpeak Lantern — mind the lava and sprites',
  snowpeak: 'Frostveil Lantern on the summit',
  lake: 'Mirror Lake — a shard glints near the shore',
  shrine: 'Shrine of Tides on the east road',
  camp: 'Ember sprites nest here — swing with F / 攻击',
};
function checkDiscovery() {
  if (state.mode !== 'play' || state.time - state.startedAt < 4) return;
  const p = state.player;
  for (const l of LANDMARKS) {
    if (state.discovered.has(l.id)) continue;
    if (dist2d(p.x, p.z, l.x, l.z) < 24) {
      state.discovered.add(l.id);
      toast(`${l.icon} ${l.name}  (${state.discovered.size}/${LANDMARKS.length})`, LANDMARK_HINTS[l.id] || '');
      break;
    }
  }
}


// ---- v5: growth, errands, nova, tonics ----
// XP comes from everything the island asks of you. Levels unlock real
// power: Lv.2 Ember Nova, Lv.3 +1 heart, Lv.4 stronger staff,
// Lv.5 faster feet, Lv.6 a bigger Nova.
const LEVEL_XP = [0, 40, 100, 180, 300, 450];
function levelForXp(xp) {
  let lv = 1;
  for (let i = 0; i < LEVEL_XP.length; i++) if (xp >= LEVEL_XP[i]) lv = i + 1;
  return lv;
}
function gainXp(n, why = '') {
  const before = state.level;
  state.xp += n;
  state.level = levelForXp(state.xp);
  if (state.level > before) {
    const unlocks = { 2: 'Ember Nova unlocked — R / 技能', 3: '+1 max heart',
      4: 'Staff strikes harder', 5: 'Faster feet', 6: 'Grand Nova — wider and stronger' };
    if (state.level >= 3) state.player.maxHearts = Math.max(state.player.maxHearts, 6);
    state.player.hearts = Math.min(state.player.maxHearts, state.player.hearts + 1);
    toast(`✦ Level ${state.level}!`, unlocks[state.level] || why);
    audio.levelUp();
    particles.burst(state.player.x, state.player.y + 2.4, state.player.z, [1, 0.85, 0.4], 46, 4.5);
  }
  refreshHud();
}
// Twelve island errands: side goals that turn wandering into a plan.
// Every one is tracked from real state and pays XP on completion.
const ERRANDS = [
  ['🌿', 'Herb gatherer', () => state.gathered, 8, 25],
  ['🍵', 'Tonic brewer', () => state.crafted, 3, 30],
  ['🎣', 'Patient angler', () => state.fishCaught, 3, 30],
  ['⚔', 'Sprite scatterer', () => state.kills, 15, 35],
  ['♛', 'Elite hunter', () => state.eliteKills, 3, 45],
  ['◎', 'Wind rider', () => state.rings.filter((r) => r.cleared).length, 4, 35],
  ['🦋', 'Moth friend', () => state.moths.filter((m) => m.taken).length, 5, 30],
  ['◆', 'Shard hunter', () => state.shards.filter((x) => x.taken).length, 12, 40],
  ['⌂', 'Island explorer', () => state.discovered.size, 8, 35],
  ['✦', 'Lantern keeper', () => state.lanterns.filter((l) => l.lit).length, 4, 50],
  ['🐴', 'Pony rider', () => (state.rodePony ? 1 : 0), 1, 15],
  ['👑', 'Warden breaker', () => (state.bossDefeated ? 1 : 0), 1, 90],
];
function checkErrands() {
  ERRANDS.forEach(([icon, name, get, goal, xp], i) => {
    if (state.errandsDone.includes(i)) return;
    if (get() >= goal) {
      state.errandsDone.push(i);
      toast(`📜 Errand complete: ${name}`, `+${xp} XP · ${state.errandsDone.length}/${ERRANDS.length} errands`);
      audio.quest();
      gainXp(xp, name);
      saveGame(true);
    }
  });
}
function emberNova() {
  const p = state.player;
  if (p.onBoat || pony.riding) { toast('Ember Nova', 'Dismount first'); return; }
  if (state.level < 2) { toast('🔒 Ember Nova', 'Reach Lv.2 — gather, fight, explore'); return; }
  if (state.novaCd > 0) return;
  state.novaCd = 6;
  const radius = state.level >= 6 ? 11 : 8.5;
  const dmg = state.level >= 6 ? 3 : 2;
  audio.nova();
  hitstop = Math.max(hitstop, 0.05);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    particles.spawn(p.x + Math.sin(a) * 1.2, p.y + 1.2, p.z + Math.cos(a) * 1.2,
      { color: [1, 0.62, 0.25], vx: Math.sin(a) * 13, vz: Math.cos(a) * 13,
        vy: 1.6, spread: 0.4, ttl: 0.55, size: 1.05, gravity: 0, drag: 2.2 });
  }
  particles.burst(p.x, p.y + 2, p.z, [1, 0.85, 0.4], 30, 5);
  for (const s of combatants()) {
    if (!s.alive) continue;
    const d = dist2d(p.x, p.z, s.x, s.z);
    if (d < radius) damageSprite(s, dmg, Math.atan2(s.x - p.x, s.z - p.z), s.kind === 'boss' ? 0.4 : 4.2);
  }
  refreshHud();
}
// Second sword skill: a whirling arc that hits everything around you.
function whirlArc() {
  const p = state.player;
  if (p.onBoat || pony.riding) return;
  if (state.level < 3) { toast('🔒 Whirling Arc', 'Reach Lv.3 to learn this sword skill'); return; }
  if (state.whirlCd > 0) return;
  state.whirlCd = 4;
  p.attackDur = 0.42; p.attackT = 0.42; p.comboStep = 1; p.comboT = 0;
  audio.swing(1); audio.dash();
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    particles.spawn(p.x + Math.sin(a) * 2.6, p.y + 1.7, p.z + Math.cos(a) * 2.6,
      { color: [0.55, 0.95, 0.95], vx: Math.sin(a) * 5, vz: Math.cos(a) * 5,
        vy: 0.6, spread: 0.3, ttl: 0.4, size: 0.9, gravity: 0, drag: 2.4 });
  }
  for (const s of combatants()) {
    if (s.alive && dist2d(p.x, p.z, s.x, s.z) < 5.2) {
      damageSprite(s, 1.5 + state.staffPlus * 0.25, Math.atan2(s.x - p.x, s.z - p.z), 3);
    }
  }
}
// Transfer crystal: spend a star crystal to blink back to the village.
function useTransferCrystal() {
  const p = state.player;
  if (p.onBoat || pony.riding) { toast('◆ Transfer crystal', 'Dismount first'); return; }
  if (state.inv.crystals < 1) { toast('◆ Transfer crystal', 'Needs 1 star crystal — harvest a cluster'); return; }
  state.inv.crystals--;
  particles.burst(p.x, p.y + 2, p.z, [0.5, 0.95, 0.95], 40, 4);
  p.x = 0; p.z = 108; p.vx = 0; p.vz = 0; p.y = heightAt(0, 108); camFocus = null;
  if (state.companion) { companion.x = 3; companion.z = 110; }
  toast('◆ Transfer!', 'Lantern Village safe zone');
  audio.ring(); refreshHud(); saveGame(true);
}
function useTonic() {
  const p = state.player;
  if (state.inv.tonics > 0 && p.hearts < p.maxHearts) {
    state.inv.tonics--;
    p.hearts = Math.min(p.maxHearts, p.hearts + 2);
    toast('🍵 Ember tonic', '♥♥ warmth restored');
    audio.craft();
    particles.burst(p.x, p.y + 2, p.z, [0.65, 1, 0.6], 24, 2.6);
  } else if (state.inv.feasts > 0) {
    state.inv.feasts--;
    p.hearts = p.maxHearts;
    state.feastT = 45; // well-fed: faster for a while
    toast('🍲 Star feast', 'Full hearts · swift feet for 45 s');
    audio.craft();
    particles.burst(p.x, p.y + 2, p.z, [1, 0.85, 0.4], 30, 3);
  } else {
    toast('No tonic', 'Gather 🌿 emberbloom, cook at a cookpot');
  }
  refreshHud();
}
// Shared damage path for combo, Nova and everything else.
function damageSprite(s, dmg, dirA, knock) {
  const p = state.player;
  s.aggro = true; s.alertT = 0;
  s.hp -= dmg;
  s.hurtT = 0.28;
  const k = knock * (s.elite ? 0.4 : s.kind === 'boss' ? 0.06 : 1);
  s.x += Math.sin(dirA) * k; s.z += Math.cos(dirA) * k;
  const sy = heightAt(s.x, s.z) + (s.kind === 'boss' ? 3.4 : 1.5);
  particles.burst(s.x, sy, s.z, [1, 0.75, 0.3], 18, 3.6);
  floaters.push({ x: s.x, y: sy + 1.1, z: s.z, t: 0,
    text: String(dmg).replace(/\.0$/, '') + (dmg >= 2 ? '!' : ''), big: dmg >= 2 });
  if (s.hp > 0) return false;
  s.alive = false; s.respawnT = 45; state.kills++;
  // Drops: sprites sometimes leave herbs or a star crystal behind.
  if (s.kind !== 'boss' && Math.random() < (s.elite ? 0.9 : 0.34)) {
    state.drops.push({ x: s.x, z: s.z, kind: Math.random() < 0.45 ? 'crystal' : 'herb', t: 0 });
  }
  particles.burst(s.x, sy, s.z, [1, 0.75, 0.3], 42, 4.6);
  if (s.kind === 'boss') {
    state.bossDefeated = true;
    state.player.maxHearts = Math.max(state.player.maxHearts, 7);
    p.hearts = p.maxHearts;
    particles.burst(s.x, sy + 1, s.z, [1, 0.85, 0.3], 90, 7);
    particles.burst(s.x, sy + 1, s.z, [0.72, 0.5, 0.95], 60, 5.5);
    audio.eliteDown(); audio.bossRoar();
    toast('👑 The Ashen Warden falls!', '+1 max heart · the ruins breathe again');
    gainXp(90, 'Boss defeated');
    saveGame(true);
  } else if (s.elite) {
    state.eliteKills++;
    particles.burst(s.x, sy + 1, s.z, [0.72, 0.5, 0.95], 46, 5.4);
    audio.eliteDown();
    p.hearts = Math.min(p.maxHearts, p.hearts + 1);
    toast('♛ Elite sprite scattered!', `${state.eliteKills}/5 elites · ♥ warmth restored`);
    gainXp(18, 'Elite scattered');
    saveGame(true);
  } else {
    gainXp(s.kind === 'spitter' || s.kind === 'dasher' ? 7 : 5);
    if (state.kills % 6 === 0 && p.hearts < p.maxHearts) {
      p.hearts++; toast('♥ Warmth restored', 'The lantern light mends you');
    }
    if (s.event) onEventSpriteDown();
  }
  checkErrands();
  refreshHud();
  return true;
}

// ---- Dialogue & interaction ----
const NPC_TIPS = {
  maren: 'Island errands are in your pause menu (Ⅱ / Esc). Finish them and your staff-light grows — at Lv.2 you can unleash an Ember Nova.',
  pip: 'Fish bite at the pier, Mirror Lake and the shrine shallows. Cast with E, strike when you see the ! — then cook the catch.',
  bram: 'Cinder the pony waits by the harbor road. Ride her and the island shrinks. Lit lanterns also carry you home — fast travel from the pause menu.',
  wren: 'Emberbloom glows orange in the grass. Gather it, brew tonics at a cookpot, and mind the teal spitters — they keep their distance.',
  sella: 'Magenta dashers flash before they lunge. Sidestep, then punish them. And cook: two herbs make a tonic, fish and herb make a feast.',
  odo: 'Something old nests in the Emberkeep ruins — the Ashen Warden. Do not face it hungry or unlevelled, keeper to keeper.',
};
function startDialogue(npc) {
  state.mode = 'dialogue';
  const lines = NPC_TIPS[npc.id] ? [...npc.lines, NPC_TIPS[npc.id]] : npc.lines;
  state.dialogue = { npc: { ...npc, lines }, line: 0 };
  $('dialogue').classList.remove('hidden');
  $('dialogueName').textContent = npc.name;
  $('dialogueText').textContent = npc.lines[0];
  audio.talk();
}
function advanceDialogue() {
  const d = state.dialogue;
  if (!d) return;
  d.line++;
  if (d.line >= d.npc.lines.length) {
    $('dialogue').classList.add('hidden');
    state.mode = 'play';
    if (d.npc.id === 'wren' && !state.companion) {
      state.companion = true;
      companion.x = d.npc.x; companion.z = d.npc.z;
      toast('🦋 Wren joins your party!', 'She follows and zaps sprites with moth-light');
      audio.quest(); gainXp(15, 'Party formed'); saveGame(true);
    }
    if (d.npc.id === 'maren' && !state.metMaren) {
      state.metMaren = true;
      if (state.questIndex === 0) { state.questIndex = 1; refreshQuest(); audio.quest(); toast('Quest updated', 'Follow the gold trail — relight the Village Lantern'); }
    }
    state.dialogue = null;
  } else {
    $('dialogueText').textContent = d.npc.lines[d.line];
    audio.talk();
  }
}
$('dialogue').addEventListener('click', advanceDialogue);

function nearestInteractable() {
  const p = state.player;
  if (fishing) {
    return { kind: 'fish', label: fishing.phase === 'bite' ? '🎣 ! Strike! (E / 交互)' : '🎣 Waiting for a bite… (E to reel in)' };
  }
  if (p.onBoat) return { kind: 'boat', label: 'E / 交互 — Step ashore' };
  if (pony.riding) return { kind: 'pony', label: 'E / 交互 — Dismount Cinder' };
  const cands = [];
  for (const l of state.lanterns) {
    if (!l.lit) cands.push({ kind: 'lantern', lantern: l, x: l.x, z: l.z, r: 5.2, label: `E / 交互 — Relight the ${l.name}` });
  }
  for (const n of npcs) cands.push({ kind: 'npc', npc: n, x: n.x, z: n.z, r: 4.6, label: `E / 交互 — Talk to ${n.name}` });
  cands.push({ kind: 'pony', x: pony.x, z: pony.z, r: 4.6, label: 'E / 交互 — Ride Cinder 🐴' });
  for (const c of COOKPOTS) cands.push({ kind: 'cookpot', pot: c, x: c.x, z: c.z, r: 4.2,
    label: state.inv.fish > 0 && state.inv.herbs > 0 ? 'E / 交互 — Cook a star feast 🍲'
      : state.inv.herbs >= 2 ? 'E / 交互 — Brew an ember tonic 🍵'
      : 'Cookpot — needs 🌿🌿 (tonic) or 🐟+🌿 (feast)' });
  for (const h of state.herbs) if (!h.taken) cands.push({ kind: 'herb', node: h, x: h.x, z: h.z, r: 3.4, label: 'E / 交互 — Gather emberbloom 🌿' });
  for (const c of state.crystals) if (!c.taken) cands.push({ kind: 'crystal', node: c, x: c.x, z: c.z, r: 3.4, label: 'E / 交互 — Harvest star crystal ◆' });
  for (const f of FISH_SPOTS) cands.push({ kind: 'fishspot', spot: f, x: f.x, z: f.z, r: 5, label: `E / 交互 — Fish at ${f.name} 🎣` });
  cands.push({ kind: 'board', x: 5, z: 99, r: 4.4, label: 'E / 交互 — Quest board 📜 (12 errands)' });
  cands.push({ kind: 'anvil', x: -11, z: 98, r: 4.4,
    label: state.staffPlus >= 5 ? `Lantern staff +${state.staffPlus} (max)`
      : `E / 交互 — Enhance staff +${state.staffPlus}→+${state.staffPlus + 1} (◆ ${state.staffPlus + 1} crystals)` });
  cands.push({ kind: 'boat', x: boat.x, z: boat.z, r: 7, label: 'E / 交互 — Sail the boat' });
  let best = null, bestD = 1e9;
  for (const c of cands) {
    const d = dist2d(p.x, p.z, c.x, c.z);
    if (d < c.r && d < bestD) { best = c; bestD = d; }
  }
  return best;
}
function interact() {
  if (state.mode === 'dialogue') { advanceDialogue(); return; }
  if (state.mode !== 'play') return;
  const it = nearestInteractable();
  if (!it) return;
  const p = state.player;
  if (it.kind === 'fish') {
    if (fishing.phase === 'bite') {
      fishing = null;
      state.inv.fish++; state.fishCaught++;
      toast('🎣 Caught a lantern-fish!', `Fish ${state.inv.fish} · cook it with 🌿 for a feast`);
      audio.pickup(); gainXp(6, 'Shard found'); checkErrands(); gainXp(8, 'Fish caught'); checkErrands();
      particles.burst(p.x, p.y + 1.6, p.z, [0.6, 0.9, 1], 22, 3);
    } else {
      fishing = null;
      toast('🎣 Reeled in', 'The fish keeps its secrets');
    }
    refreshHud();
  }
  else if (it.kind === 'fishspot') {
    fishing = { spot: it.spot, phase: 'wait', t: 1.6 + Math.random() * 2.6 };
    p.heading = Math.atan2(it.spot.x - p.x, it.spot.z - p.z);
    toast('🎣 Cast!', 'Wait for the ! then strike with E / 交互');
    audio.splash();
  }
  else if (it.kind === 'pony') {
    pony.riding = !pony.riding;
    if (pony.riding) {
      state.rodePony = true;
      toast('🐴 Riding Cinder', 'Stick / WASD gallop · E / 交互 dismount');
      audio.neigh(); checkErrands();
    } else {
      pony.x = p.x + Math.cos(p.heading) * 2.2; pony.z = p.z - Math.sin(p.heading) * 2.2;
      pony.heading = p.heading; pony.speed = 0;
    }
    refreshHud();
  }
  else if (it.kind === 'herb' || it.kind === 'crystal') {
    it.node.taken = true; it.node.respawnT = 90;
    const ny = heightAt(it.node.x, it.node.z);
    if (it.kind === 'herb') {
      state.inv.herbs++; state.gathered++;
      toast(`🌿 Emberbloom gathered (${state.inv.herbs})`, 'Two herbs + a cookpot = an ember tonic');
      particles.burst(it.node.x, ny + 1.3, it.node.z, [1, 0.72, 0.3], 20, 2.6);
    } else {
      state.inv.crystals++; state.gathered++;
      toast(`◆ Star crystal harvested (${state.inv.crystals})`, 'It hums with lantern-light');
      particles.burst(it.node.x, ny + 1.4, it.node.z, [0.5, 0.95, 0.95], 24, 3);
    }
    audio.gather(); gainXp(4, 'Gathered'); checkErrands(); refreshHud();
  }
  else if (it.kind === 'cookpot') {
    if (state.inv.fish > 0 && state.inv.herbs > 0) {
      state.inv.fish--; state.inv.herbs--; state.inv.feasts++; state.crafted++;
      toast('🍲 Star feast cooked!', 'Press Q / 药水 to eat: full hearts + swift feet');
    } else if (state.inv.herbs >= 2) {
      state.inv.herbs -= 2; state.inv.tonics++; state.crafted++;
      toast('🍵 Ember tonic brewed!', 'Press Q / 药水 to drink: ♥♥');
    } else {
      toast('Cookpot', 'Needs 🌿🌿 for a tonic, or 🐟+🌿 for a feast');
      return;
    }
    audio.craft(); gainXp(10, 'Cooked'); checkErrands(); refreshHud(); saveGame(true);
  }
  else if (it.kind === 'board') { openPause(); }
  else if (it.kind === 'anvil') {
    const cost = state.staffPlus + 1;
    if (state.staffPlus >= 5) toast('⚒ Lantern staff +5', 'Fully enhanced');
    else if (state.inv.crystals >= cost) {
      state.inv.crystals -= cost; state.staffPlus++;
      toast(`⚒ Staff enhanced to +${state.staffPlus}!`, 'Every swing bites deeper');
      audio.craft(); gainXp(12, 'Staff enhanced');
      particles.burst(p.x, p.y + 2.2, p.z, [0.5, 0.95, 0.95], 34, 3.4);
      saveGame(true);
    } else toast('⚒ Enhance staff', `Needs ◆ ${cost} star crystals (you have ${state.inv.crystals}) — harvest crystal clusters`);
    refreshHud();
  }
  else if (it.kind === 'npc') startDialogue(it.npc);
  else if (it.kind === 'boat') {
    p.onBoat = !p.onBoat;
    if (p.onBoat) {
      toast('Sailing', 'W/S or stick sail · A/D steer · E / 交互 step ashore'); audio.splash();
      state.camera.tYaw = boat.heading; // swing smoothly behind the boat
    }
    else {
      // Step ashore toward the nearest land.
      let best = null;
      for (let a = 0; a < Math.PI * 2; a += 0.4) {
        const x = boat.x + Math.sin(a) * 6, z = boat.z + Math.cos(a) * 6;
        const h = heightAt(x, z);
        if (!best || h > best.h) best = { x, z, h };
      }
      p.x = best.x; p.z = best.z; p.vx = 0; p.vz = 0;
      audio.splash();
    }
  } else if (it.kind === 'lantern') {
    it.lantern.lit = true;
    const y = heightAt(it.lantern.x, it.lantern.z);
    particles.burst(it.lantern.x, y + 3.6, it.lantern.z, [1, 0.72, 0.3], 60, 5);
    particles.burst(it.lantern.x, y + 3.6, it.lantern.z, [1, 0.9, 0.55], 34, 3);
    audio.lantern();
    const lit = state.lanterns.filter((l) => l.lit).length;
    toast(`✦ ${it.lantern.name} relit`, `${lit} of 7 lanterns burn again`);
    p.hearts = Math.min(p.maxHearts, p.hearts + 1);
    gainXp(30, 'Lantern relit'); checkErrands();
    advanceQuestForLantern(it.lantern.id);
    refreshHud();
    saveGame(true);
  }
}
function advanceQuestForLantern(id) {
  const order = ['village', 'windmill', 'forest', 'castle', 'volcano', 'snowpeak', 'lighthouse'];
  const idx = order.indexOf(id);
  // <=, not ===: relighting a lantern before its quest comes up (the
  // village lantern is steps from Elder Maren) must still advance the
  // chain, or the quest would point at an already-lit lantern forever.
  if (state.questIndex <= idx + 1) {
    state.questIndex = idx + 2;
    refreshQuest();
    if (state.questIndex >= QUESTS.length - 1) finishGame();
    else setTimeout(() => toast('New quest', currentQuest().title), 2900);
  }
}
function finishGame() {
  state.mode = 'ending';
  const mins = Math.max(1, Math.round((state.time - state.startedAt) / 60));
  const got = state.shards.filter((s) => s.taken).length;
  $('endingText').textContent =
    `All seven lanterns burn over Emberfall once more. You gathered ${got} of ${state.shards.length} star shards, ` +
    `scattered ${state.kills} ember sprites, and crossed the island in about ${mins} minute${mins === 1 ? '' : 's'}. ` +
    `The moths have their moons back, the ships can find the harbor, and Lantern Village glows like a held breath released.`;
  $('ending').classList.remove('hidden');
  audio.levelUp();
  for (const l of state.lanterns) {
    particles.burst(l.x, heightAt(l.x, l.z) + 5, l.z, [1, 0.8, 0.4], 40, 6);
  }
}
$('freeRoamBtn').addEventListener('click', () => {
  $('ending').classList.add('hidden');
  state.mode = 'play';
});

// ---- Combat & movement ----
// Three-hit combo: sweep, backhand sweep, overhead chop. Pressing
// attack again within 0.8 s of the last swing (or in its recovery
// tail) advances the string; letting the window lapse resets it.
// Step 3 hits harder, knocks sprites flying and briefly freezes
// time (hitstop). Attacking mid-air always becomes the chop and
// dives, so jumping into a fight feels deliberate.
const COMBO = [
  { dur: 0.34, dmg: 1, knock: 1.7, range: 3.7, arc: 0.2, lunge: 3.2, color: [1, 0.85, 0.45] },
  { dur: 0.34, dmg: 1, knock: 1.7, range: 3.7, arc: 0.2, lunge: 3.2, color: [0.5, 0.9, 0.9] },
  { dur: 0.46, dmg: 1.5, knock: 4.6, range: 4.1, arc: -0.05, lunge: 5.2, color: [1, 0.5, 0.22] },
];
let hitstop = 0;
let rainbowT = 0; // seconds of rainbow left after a storm clears
let prevWeather = 0;
const floaters = []; // damage numbers, projected in render()
function attack() {
  const p = state.player;
  if (p.onBoat || pony.riding || p.attackT > 0.13) return; // recovery tail can chain
  const floor = Math.max(heightAt(p.x, p.z), WATER_Y - 0.55);
  const airborne = p.y > floor + 0.35;
  p.comboStep = airborne ? 2 : (p.comboT > 0 ? (p.comboStep + 1) % 3 : 0);
  const step = COMBO[p.comboStep];
  p.attackDur = step.dur;
  p.attackT = step.dur;
  p.comboT = step.dur + 0.8;
  audio.swing(p.comboStep);
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  if (airborne) p.vy = Math.min(p.vy, -7.5); // dive chop
  else { p.vx += fx * step.lunge; p.vz += fz * step.lunge; }
  let hitAny = false;
  const dmgBonus = (state.level >= 4 ? 0.5 : 0) + state.staffPlus * 0.25;
  for (const s of combatants()) {
    if (!s.alive) continue;
    const d = dist2d(p.x, p.z, s.x, s.z);
    const dot = ((s.x - p.x) * fx + (s.z - p.z) * fz) / (d || 1);
    const range = step.range + (s.kind === 'boss' ? 2.2 : 0);
    if (d < range && dot > step.arc && Math.abs(p.y - heightAt(s.x, s.z)) < 5.5) {
      hitAny = true;
      const sy = heightAt(s.x, s.z) + (s.kind === 'boss' ? 3.4 : 1.5);
      particles.burst(s.x, sy, s.z, step.color, p.comboStep === 2 ? 30 : 16, p.comboStep === 2 ? 5 : 3.2);
      particles.burst(s.x, sy, s.z, [1, 1, 1], 6, 2.2);
      audio.hit(p.comboStep);
      damageSprite(s, step.dmg + dmgBonus, p.heading, step.knock);
    }
  }
  if (hitAny && p.comboStep === 2) hitstop = 0.07;
  if (p.comboStep === 2) p.comboT = 0; // string ends; next press restarts
}
function jump() {
  const p = state.player;
  const ground = Math.max(heightAt(p.x, p.z), WATER_Y - 0.4) + (pony.riding ? 1.62 : 0); // p.y includes saddle offset here
  if (!p.onBoat && Math.abs(p.y - ground) < 0.3) {
    p.vy = 8.6;
    particles.burst(p.x, p.y + 0.3, p.z, [0.85, 0.8, 0.65], 8, 1.6);
  }
}
function hurtPlayer(fromX, fromZ, dmg = 0.5) {
  const p = state.player;
  if (p.hurtT > 0) return;
  p.hurtT = 1.1;
  p.hearts -= dmg;
  const a = Math.atan2(p.x - fromX, p.z - fromZ);
  p.x += Math.sin(a) * 2.2; p.z += Math.cos(a) * 2.2;
  $('hurtFlash').style.opacity = '1';
  setTimeout(() => { $('hurtFlash').style.opacity = '0'; }, 160);
  audio.hurt();
  refreshHud();
  if (p.hearts <= 0) {
    toast('The light flickers…', 'You wake in Lantern Village');
    p.x = 0; p.z = 108; p.vx = 0; p.vz = 0; p.hearts = p.maxHearts; p.onBoat = false; pony.riding = false; fishing = null; camFocus = null;
    sky.time = 0.36;
  }
}
function collide(x, z, radius) {
  for (const c of scenery.colliders) {
    const d = dist2d(x, z, c.x, c.z);
    if (d < c.r + radius && d > 0.001) {
      const push = (c.r + radius - d);
      x += ((x - c.x) / d) * push;
      z += ((z - c.z) / d) * push;
    }
  }
  return [clamp(x, -228, 228), clamp(z, -228, 228)];
}

function updatePlayer(dt) {
  const p = state.player;
  if (pony.riding) p.y -= 1.62; // undo saddle offset; re-added below
  p.attackT = Math.max(0, p.attackT - dt);
  p.comboT = Math.max(0, p.comboT - dt);
  if (p.comboT <= 0 && p.attackT <= 0) p.comboStep = 0;
  p.hurtT = Math.max(0, p.hurtT - dt);
  state.novaCd = Math.max(0, state.novaCd - dt);
  state.feastT = Math.max(0, (state.feastT || 0) - dt);
  if (p.attackT > 0) {
    // Glowing tip trail along the swing arc, coloured per combo step.
    const prog = 1 - p.attackT / p.attackDur;
    const sweepA = p.comboStep === 0 ? 1.25 - prog * 2.5
      : p.comboStep === 1 ? -1.25 + prog * 2.5 : 0;
    const a = p.heading + sweepA;
    const tipY = p.comboStep === 2
      ? p.y + 3.4 - prog * 2.6 : p.y + 1.9 + Math.sin(prog * Math.PI) * 0.5;
    for (let i = 0; i < 3; i++) {
      particles.spawn(p.x + Math.sin(a) * 2.5, tipY, p.z + Math.cos(a) * 2.5,
        { color: COMBO[p.comboStep].color, vy: 0.2, spread: 0.35,
          ttl: 0.32, size: p.comboStep === 2 ? 1.15 : 0.85, gravity: 0, drag: 2.5 });
    }
  }
  let ix = 0, iz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  if (touchStick) { ix += touchStick.dx; iz -= touchStick.dy; }
  const mag = Math.hypot(ix, iz);
  if (mag > 1) { ix /= mag; iz /= mag; }

  if (p.onBoat) {
    const thrust = iz * 8.5;
    boat.speed = damp(boat.speed, thrust, 1.1, dt);
    // Steer toward the screen side pressed: with the camera behind the
    // boat, screen-right is decreasing heading (see the basis vectors
    // below), so D / stick-right subtracts. Reversing flips the rudder.
    boat.heading -= ix * dt * (0.55 + Math.abs(boat.speed) * 0.05) * (boat.speed < 0 ? -1 : 1);
    const nx = boat.x + Math.sin(boat.heading) * boat.speed * dt;
    const nz = boat.z + Math.cos(boat.heading) * boat.speed * dt;
    if (heightAt(nx, nz) < -0.9) { boat.x = nx; boat.z = nz; }
    else boat.speed *= 0.4;
    p.x = boat.x; p.z = boat.z; p.y = 1.35; p.heading = boat.heading;
    p.vx = Math.sin(boat.heading) * boat.speed;
    p.vz = Math.cos(boat.heading) * boat.speed;
    p.speed = Math.abs(boat.speed);
    if (Math.abs(boat.speed) > 2 && Math.random() < 0.5) {
      particles.spawn(boat.x - Math.sin(boat.heading) * 3, 0.25, boat.z - Math.cos(boat.heading) * 3,
        { color: [0.85, 0.95, 1], vy: 0.7, spread: 0.7, ttl: 0.9, size: 0.9, gravity: -1.6 });
    }
    return;
  }

  // Sprint: Shift, or pushing the touch stick to its rim.
  const stickMag = touchStick ? Math.hypot(touchStick.dx, touchStick.dy) : 0;
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || stickMag > 0.92;
  const groundH = heightAt(p.x, p.z);
  const inWater = groundH < WATER_Y - 0.55;
  const mountMul = pony.riding ? 2.35 : 1;
  const feastMul = state.feastT > 0 ? 1.22 : 1;
  const levelMul = state.level >= 5 ? 1.12 : 1;
  const maxSpeed = (sprint ? 13.5 : 8.2) * mountMul * feastMul * levelMul
    * (inWater ? (pony.riding ? 0.3 : 0.45) : 1) * (slopeAt(p.x, p.z) > 0.85 ? 0.55 : 1);
  // Camera-relative movement: input is read in screen space, never in
  // the hero's facing space. From cameraPose()/mat4LookAt(), the
  // camera looks along (sin yaw, cos yaw) and screen-right is
  // (-cos yaw, sin yaw), so W / stick-up runs away from the camera
  // (screen up), S toward it, and A/D / stick left-right run toward
  // the screen edges. (The ix terms were previously sign-flipped, so
  // left/right ran opposite the screen — it felt facing-relative.)
  // Basis is the rendered yaw, not the drag target tYaw: it is what
  // the player actually sees this frame, so screen directions stay
  // true while the camera damps toward its target and the run curves
  // naturally as the view swings. Using tYaw would rotate the run
  // ahead of the visible camera. There is no feedback loop either
  // way — the camera target never reads the hero's heading.
  const camYaw = state.camera.yaw;
  const wx = Math.sin(camYaw) * iz - Math.cos(camYaw) * ix;
  const wz = Math.cos(camYaw) * iz + Math.sin(camYaw) * ix;
  const moving = mag > 0.08;
  // Desired velocity from input, then damp the actual velocity vector
  // toward it (lambda 9/s on the ground, gentler in the air). The old
  // model moved along the facing at a lerped scalar speed, so turning
  // the camera swung the hero in arcs and every input change stepped
  // the speed; a damped vector accelerates, stops and strafes smoothly
  // at any frame rate, and direction changes curve instead of snapping.
  const wantVx = moving ? wx * maxSpeed : 0;
  const wantVz = moving ? wz * maxSpeed : 0;
  const grounded = p.y <= Math.max(groundH, WATER_Y - 0.55) + 0.15;
  const lambda = pony.riding ? 3.4 : grounded ? 9 : 2.2;
  p.vx = damp(p.vx, wantVx, lambda, dt);
  p.vz = damp(p.vz, wantVz, lambda, dt);
  if (Math.abs(p.vx) < 0.02 && !moving) p.vx = 0;
  if (Math.abs(p.vz) < 0.02 && !moving) p.vz = 0;
  p.speed = Math.hypot(p.vx, p.vz);
  // Facing chases the travel direction on the shortest arc, damped, so
  // turns are quick but never snap or oscillate around the target.
  if (p.speed > 0.6) {
    p.heading = angleDamp(p.heading, Math.atan2(p.vx, p.vz), 13, dt);
  }
  // Stride phase integrates with speed: legs never jump pose when the
  // hero accelerates or the frame rate changes.
  p.walkPhase += dt * (2.2 + p.speed * 1.55) * Math.min(1, p.speed / 3);
  let nx = p.x + p.vx * dt;
  let nz = p.z + p.vz * dt;
  // Steep rock faces block the direct line; the roads and passes do
  // not. Slide along the face (axis-separated) instead of stopping
  // dead, which felt like hitting an invisible wall at full speed.
  if (heightAt(nx, nz) - groundH > 2.6) {
    if (heightAt(nx, p.z) - groundH <= 2.6) { nz = p.z; p.vz *= 0.2; }
    else if (heightAt(p.x, nz) - groundH <= 2.6) { nx = p.x; p.vx *= 0.2; }
    else { nx = p.x; nz = p.z; p.vx *= 0.2; p.vz *= 0.2; }
  }
  [nx, nz] = collide(nx, nz, 0.75);
  p.x = nx; p.z = nz;
  const floor = Math.max(heightAt(p.x, p.z), WATER_Y - 0.55);
  const gliding = keys.has('Space') && p.vy < -0.6 && p.y > floor + 2.2;
  p.gliding = gliding;
  // Gliding settles into a gentle sink (-2.6 m/s) instead of
  // accelerating downward forever, so hilltop launches actually
  // carry across valleys and through wind rings.
  if (gliding) p.vy = damp(p.vy, -2.6, 2.4, dt);
  else p.vy -= 24 * dt;
  p.y += p.vy * dt;
  if (p.y <= floor) {
    if (p.vy < -13) particles.burst(p.x, floor + 0.3, p.z, [0.85, 0.8, 0.65], 14, 2.2);
    p.y = floor; p.vy = 0;
  }
  if (p.speed > 2 && p.y <= floor + 0.1 && Math.random() < dt * (sprint ? 9 : 5)) {
    particles.spawn(p.x, p.y + 0.25, p.z, { color: [0.88, 0.82, 0.66], vy: 0.8, spread: 0.5, ttl: 0.55, size: 0.6 });
  }
  if (pony.riding) {
    pony.x = p.x; pony.z = p.z; pony.speed = p.speed;
    pony.heading = angleDamp(pony.heading, p.heading, 7, dt);
    pony.phase += dt * (3 + p.speed * 0.85) * Math.min(1, p.speed / 4);
    p.y += 1.62; // seated on the saddle (render + prompts use p.y)
    if (p.speed > 9 && Math.random() < dt * 12) {
      particles.spawn(p.x - Math.sin(p.heading) * 1.6, heightAt(p.x, p.z) + 0.4,
        p.z - Math.cos(p.heading) * 1.6,
        { color: [1, 0.72, 0.35], vy: 1.1, spread: 0.5, ttl: 0.6, size: 0.65, gravity: 0.4 });
    }
  }
  // Star shard pickup.
  for (const s of state.shards) {
    if (!s.taken && dist2d(p.x, p.z, s.x, s.z) < 2.4 && Math.abs(p.y - heightAt(s.x, s.z)) < 4) {
      s.taken = true;
      particles.burst(s.x, heightAt(s.x, s.z) + 1.6, s.z, [0.5, 0.95, 0.95], 30, 3.4);
      audio.pickup();
      const got = state.shards.filter((x) => x.taken).length;
      const milestones = { 1: 'First shard! 23 more hide at landmarks and along roads',
        6: 'A quarter found — keep checking landmarks', 12: 'Half the shards found!',
        18: 'Three quarters — nearly there', 23: 'One shard left!' };
      toast(`◆ Star shard ${got}/${state.shards.length}`,
        got === state.shards.length ? 'Every shard found — Emberfall sparkles!' : (milestones[got] || ''));
      refreshHud();
    }
  }
  // Golden moths: flutter around their anchor; walking through the
  // glow catches one. The first waits on the harbor road, so a new
  // player gets a small win inside the first thirty seconds.
  for (const m of state.moths) {
    if (m.taken) continue;
    const [mx, my, mz] = mothPos(m);
    if (dist2d(p.x, p.z, mx, mz) < 2.7 && Math.abs(p.y + 1.4 - my) < 3.2) {
      m.taken = true;
      const got = state.moths.filter((x) => x.taken).length;
      particles.burst(mx, my, mz, [1, 0.85, 0.4], 30, 3);
      particles.burst(mx, my, mz, [0.98, 0.72, 0.82], 16, 2.2);
      audio.moth(got - 1); gainXp(6, 'Moth caught'); checkErrands();
      if (got % 3 === 0 && p.hearts < p.maxHearts) p.hearts = Math.min(p.maxHearts, p.hearts + 0.5);
      toast(`🦋 Golden moth ${got}/${state.moths.length}`,
        got === 1 ? 'Lantern-moths love the light — nine hide at beloved places'
        : got === state.moths.length ? 'Every moth found — they follow your lantern now'
        : got % 3 === 0 ? '♥ A little warmth returns' : '');
      saveGame(true);
    }
  }
  // Wind rings: glide (or fall) through the hoop for a lift. Cleared
  // rings stay cleared; every pass still boosts, with a short
  // cooldown so one crossing cannot retrigger itself.
  for (const r of state.rings) {
    r.coolT = Math.max(0, r.coolT - dt);
    if (r.coolT > 0 || p.onBoat) continue;
    const cy = heightAt(r.x, r.z) + r.lift;
    const dFlat = dist2d(p.x, p.z, r.x, r.z);
    // The ring breathes: an updraft column under the hoop lifts a
    // jumping hero through it, so rings are reachable from the
    // ground, not only from perfect hilltop glides.
    if (dFlat < 5.6 && p.y < cy + 1 && p.y > floor + 0.4) {
      p.vy = Math.max(p.vy, 6.9); // strong enough to beat gravity each substep
      if (Math.random() < 0.4) {
        particles.spawn(r.x + (Math.random() - 0.5) * 7, p.y + Math.random() * 3,
          r.z + (Math.random() - 0.5) * 7,
          { color: [0.65, 0.95, 0.95], vy: 5.5, spread: 0.4, ttl: 0.9, size: 0.45, gravity: 0.6 });
      }
    }
    if (dFlat < 19 && p.y <= floor + 0.4 && !r.hinted) {
      r.hinted = true;
      toast(`◎ ${r.name}`, 'Jump into the updraft under the ring, then glide through it');
    }
    const d3 = Math.hypot(p.x - r.x, p.y + 1.4 - cy, p.z - r.z);
    if (d3 < 3.7 && p.y > floor + 1.1) {
      r.coolT = 2.5;
      p.vy = Math.max(p.vy, 7.2);
      const sp = Math.hypot(p.vx, p.vz);
      const bx = sp > 2 ? p.vx / sp : Math.sin(r.axis);
      const bz = sp > 2 ? p.vz / sp : Math.cos(r.axis);
      p.vx += bx * 6.5; p.vz += bz * 6.5;
      particles.burst(r.x, cy, r.z, [0.5, 0.95, 0.95], 36, 4.2);
      particles.burst(r.x, cy, r.z, [1, 0.9, 0.55], 20, 3);
      audio.ring();
      if (!r.cleared) {
        r.cleared = true;
        const got = state.rings.filter((x) => x.cleared).length;
        toast(`◎ ${r.name}!`, got === state.rings.length
          ? 'Every wind ring flown — Wind Rider!'
          : `${got}/${state.rings.length} wind rings · hold Space to glide to the next`);
        gainXp(12, 'Wind ring flown'); checkErrands(); saveGame(true);
      } else {
        floaters.push({ x: r.x, y: cy + 2.4, z: r.z, t: 0, text: '◎ lift!', big: false });
      }
    }
  }
}
function mothPos(m) {
  const t = state.time;
  const x = m.x + Math.sin(t * 0.7 + m.phase) * 2.3;
  const z = m.z + Math.cos(t * 0.53 + m.phase * 1.3) * 2.3;
  const y = heightAt(m.x, m.z) + 2.1 + Math.sin(t * 1.9 + m.phase) * 0.55;
  return [x, y, z];
}

function updateNpcs(dt) {
  for (const n of npcs) {
    n.wanderT -= dt;
    const dHome = dist2d(n.x, n.z, n.tx, n.tz);
    if (n.wanderT <= 0) {
      n.wanderT = rng.range(3, 8);
      // Day/night schedule: by day they work near home; at night the
      // village folk gather by the lit lantern, others stay close in.
      const home = landmark(n.home);
      const anchor = sky.isNight && (n.home === 'village' || n.home === 'farm' || n.home === 'harbor')
        ? { x: 2, z: 90 } : home;
      n.tx = anchor.x + rng.range(-8, 8); n.tz = anchor.z + rng.range(-8, 8);
      if (dist2d(n.tx, n.tz, anchor.x, anchor.z) > 26) { n.tx = anchor.x; n.tz = anchor.z; }
    }
    const p = state.player;
    if (dist2d(n.x, n.z, p.x, p.z) < 5) {
      n.heading = angleDamp(n.heading, Math.atan2(p.x - n.x, p.z - n.z), 6, dt);
      n.speed = damp(n.speed, 0, 7, dt);
    } else if (dHome > 1.2) {
      n.heading = angleDamp(n.heading, Math.atan2(n.tx - n.x, n.tz - n.z), 5, dt);
      n.speed = damp(n.speed, 2.1, 5, dt);
      n.x += Math.sin(n.heading) * n.speed * dt;
      n.z += Math.cos(n.heading) * n.speed * dt;
    } else n.speed = damp(n.speed, 0, 7, dt);
    n.walkPhase += dt * (2.2 + n.speed * 1.55) * Math.min(1, n.speed / 2);
  }
}

function updateSprites(dt) {
  const p = state.player;
  const safe = inSafeZone(p.x, p.z);
  for (const s of sprites) {
    if (!s.alive) {
      s.respawnT -= dt;
      if (!s.event && s.respawnT <= 0 && dist2d(p.x, p.z, s.homeX, s.homeZ) > 46) {
        s.alive = true; s.hp = s.maxHp; s.x = s.homeX; s.z = s.homeZ; s.aggro = false; s.alertT = 0;
      }
      continue;
    }
    s.hurtT = Math.max(0, s.hurtT - dt);
    s.attackCd = Math.max(0, s.attackCd - dt);
    s.shootCd = Math.max(0, (s.shootCd || 0) - dt);
    s.dashCd = Math.max(0, (s.dashCd || 0) - dt);
    const d = dist2d(s.x, s.z, p.x, p.z);
    const nightBoost = sky.isNight ? 1.35 : 1;
    // Town safe zone: lantern-light breaks their nerve.
    if (safe && !s.event) { s.aggro = false; s.alertT = 0; }
    if (d > 34) { s.aggro = false; s.alertT = 0; }
    if (d < 26 && !p.onBoat && !s.aggro && !(safe && !s.event)) {
      s.aggro = true;
      if (s.hp >= s.maxHp && s.hurtT <= 0) {
        s.alertT = 1.0;
        audio.alert();
        particles.burst(s.x, heightAt(s.x, s.z) + 3.1, s.z, [1, 0.85, 0.25], 10, 1.6);
      }
    }
    if (s.alertT > 0) {
      s.alertT = Math.max(0, s.alertT - dt);
      s.heading = angleDamp(s.heading, Math.atan2(p.x - s.x, p.z - s.z), 7, dt);
      continue;
    }
    // Dasher lunge in progress.
    if (s.dashT > 0) {
      s.dashT -= dt;
      s.x += s.vx * dt; s.z += s.vz * dt;
      particles.spawn(s.x, heightAt(s.x, s.z) + 1.1, s.z,
        { color: [0.95, 0.45, 0.85], vy: 0.4, spread: 0.4, ttl: 0.4, size: 0.8, gravity: 0 });
      if (d < 2.2 && s.attackCd <= 0) { s.attackCd = 1.3; hurtPlayer(s.x, s.z, 0.5); }
      continue;
    }
    if (d < 26 && !p.onBoat && s.aggro) {
      s.heading = angleDamp(s.heading, Math.atan2(p.x - s.x, p.z - s.z), 4.2, dt);
      if (s.kind === 'spitter') {
        // Keep 11-15 m and lob ember orbs.
        const want = d < 11 ? -1 : d > 15 ? 1 : 0;
        s.x += Math.sin(s.heading) * want * 3.4 * dt;
        s.z += Math.cos(s.heading) * want * 3.4 * dt;
        if (s.shootCd <= 0 && d < 24) {
          s.shootCd = 2.4;
          const sy = heightAt(s.x, s.z) + 1.4;
          const tx = p.x + p.vx * 0.35, tz = p.z + p.vz * 0.35;
          const dd = Math.max(1, dist2d(s.x, s.z, tx, tz));
          projectiles.push({ x: s.x, y: sy, z: s.z,
            vx: (tx - s.x) / dd * 15, vz: (tz - s.z) / dd * 15, vy: 3.2, hostile: true, t: 0 });
          audio.spit();
        }
      } else if (s.kind === 'dasher' && d > 6.5 && d < 15 && s.dashCd <= 0) {
        // Telegraph flash, then lunge.
        s.dashCd = 2.6; s.dashT = 0.42;
        s.vx = Math.sin(s.heading) * 21; s.vz = Math.cos(s.heading) * 21;
        audio.dash();
        particles.burst(s.x, heightAt(s.x, s.z) + 1.2, s.z, [0.95, 0.45, 0.85], 14, 2.4);
      } else {
        const speed = (s.elite ? 5.3 : s.kind === 'dasher' ? 5.0 : 4.6) * nightBoost;
        if (d > (s.elite ? 3.0 : 2.1)) { s.x += Math.sin(s.heading) * speed * dt; s.z += Math.cos(s.heading) * speed * dt; }
        else if (s.attackCd <= 0) {
          s.attackCd = s.elite ? 1.35 : 1.15;
          hurtPlayer(s.x, s.z, s.elite ? 1 : 0.5);
        }
      }
    } else {
      s.t -= dt;
      if (s.t <= 0) { s.t = rng.range(1.6, 4); s.heading = rng.range(0, Math.PI * 2); }
      const nx = s.x + Math.sin(s.heading) * 1.7 * dt;
      const nz = s.z + Math.cos(s.heading) * 1.7 * dt;
      if (dist2d(nx, nz, s.homeX, s.homeZ) < 17) { s.x = nx; s.z = nz; }
      else s.heading += Math.PI;
    }
  }
  updateBoss(dt);
  updateProjectiles(dt);
  updateSystems(dt);
}

// Boss: the Ashen Warden guards the Emberkeep arena like a floor
// guardian — dormant until approached, phases summon minions, shock-
// wave rings must be jumped, and below a third it enrages.
function updateBoss(dt) {
  if (!boss.alive || state.bossDefeated) return;
  const p = state.player;
  boss.hurtT = Math.max(0, boss.hurtT - dt);
  boss.attackCd = Math.max(0, boss.attackCd - dt);
  boss.shootCd = Math.max(0, boss.shootCd - dt);
  boss.shockCd = Math.max(0, boss.shockCd - dt);
  boss.chargeCd = Math.max(0, boss.chargeCd - dt);
  const d = dist2d(boss.x, boss.z, p.x, p.z);
  if (!boss.aggro) {
    if (d < 32 && !p.onBoat) {
      boss.aggro = true; boss.alertT = 1.2;
      toast('👑 The Ashen Warden wakes!', 'Floor guardian of Emberkeep — jump its shockwaves');
      audio.bossRoar();
    } else return;
  }
  if (d > 70) { boss.aggro = false; boss.hp = Math.min(boss.maxHp, boss.hp + dt * 2); return; }
  if (boss.alertT > 0) {
    boss.alertT = Math.max(0, boss.alertT - dt);
    boss.heading = angleDamp(boss.heading, Math.atan2(p.x - boss.x, p.z - boss.z), 5, dt);
    return;
  }
  const frac = boss.hp / boss.maxHp;
  for (const [flag, at] of [['summoned66', 0.66], ['summoned33', 0.33]]) {
    if (!boss[flag] && frac <= at) {
      boss[flag] = true;
      toast(at > 0.5 ? '👑 The Warden calls its brood!' : '👑 The Warden enrages!', '');
      audio.bossRoar();
      for (let i = 0; i < 2; i++) {
        sprites.push({ x: boss.x + (i ? 7 : -7), z: boss.z + 5, homeX: boss.x, homeZ: boss.z,
          hp: 3, maxHp: 3, elite: false, kind: i ? 'spitter' : 'dasher', heading: 0,
          state: 'idle', t: 1, hurtT: 0, attackCd: 0, alive: true, respawnT: 0,
          aggro: true, alertT: 0.6, shootCd: 1.5, dashT: 0, dashCd: 1, vx: 0, vz: 0, event: true });
      }
      shockwaves.push({ x: boss.x, z: boss.z, r: 2, hit: false });
    }
  }
  boss.heading = angleDamp(boss.heading, Math.atan2(p.x - boss.x, p.z - boss.z), 3.4, dt);
  if (boss.chargeT > 0) {
    boss.chargeT -= dt;
    boss.x += boss.vx * dt; boss.z += boss.vz * dt;
    particles.spawn(boss.x, heightAt(boss.x, boss.z) + 1.6, boss.z,
      { color: [1, 0.5, 0.25], vy: 1, spread: 0.8, ttl: 0.6, size: 1.3, gravity: 0 });
    if (d < 4.4 && boss.attackCd <= 0) { boss.attackCd = 1.4; hurtPlayer(boss.x, boss.z, 1); }
    return;
  }
  const enraged = frac <= 0.33;
  const speed = enraged ? 6.4 : 4.4;
  if (d > 4.2) { boss.x += Math.sin(boss.heading) * speed * dt; boss.z += Math.cos(boss.heading) * speed * dt; }
  else if (boss.attackCd <= 0) { boss.attackCd = 1.5; hurtPlayer(boss.x, boss.z, 1); }
  if (boss.chargeCd <= 0 && d > 12 && d < 30) {
    boss.chargeCd = enraged ? 4.5 : 6.5; boss.chargeT = 0.75;
    boss.vx = Math.sin(boss.heading) * 19; boss.vz = Math.cos(boss.heading) * 19;
    audio.dash();
    toast('👑 Charge incoming!', 'Sidestep!');
  }
  if (boss.shootCd <= 0 && d > 9 && d < 34) {
    boss.shootCd = enraged ? 2.2 : 3.2;
    for (const off of [-0.22, 0, 0.22]) {
      const a = Math.atan2(p.x - boss.x, p.z - boss.z) + off;
      projectiles.push({ x: boss.x, y: heightAt(boss.x, boss.z) + 3.6, z: boss.z,
        vx: Math.sin(a) * 16, vz: Math.cos(a) * 16, vy: 2.6, hostile: true, t: 0, big: true });
    }
    audio.spit();
  }
  if (boss.shockCd <= 0 && d < 26) {
    boss.shockCd = enraged ? 5 : 7;
    shockwaves.push({ x: boss.x, z: boss.z, r: 2, hit: false });
    audio.nova();
  }
}
function updateProjectiles(dt) {
  const p = state.player;
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i];
    pr.t += dt;
    pr.vy -= 9.5 * dt;
    pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt;
    particles.spawn(pr.x, pr.y, pr.z,
      { color: pr.friendly ? [0.65, 1, 0.75] : [1, 0.6, 0.25], vy: 0.2, spread: 0.25, ttl: 0.4, size: 0.7, gravity: 0 });
    let dead = pr.t > 3.2 || pr.y < heightAt(pr.x, pr.z) + 0.2;
    if (!dead && pr.hostile && dist2d(pr.x, pr.z, p.x, p.z) < 1.35 && Math.abs(pr.y - (p.y + 1.4)) < 1.7) {
      hurtPlayer(pr.x - pr.vx * 0.1, pr.z - pr.vz * 0.1, pr.big ? 1 : 0.5);
      dead = true;
    }
    if (!dead && pr.friendly) {
      for (const s of combatants()) {
        if (s.alive && dist2d(pr.x, pr.z, s.x, s.z) < (s.kind === 'boss' ? 3.4 : 1.6)) {
          damageSprite(s, 1, Math.atan2(pr.vx, pr.vz), 1.2);
          dead = true; break;
        }
      }
    }
    if (dead) {
      particles.burst(pr.x, Math.max(pr.y, heightAt(pr.x, pr.z) + 0.6), pr.z,
        pr.friendly ? [0.65, 1, 0.75] : [1, 0.6, 0.25], 10, 2.2);
      projectiles.splice(i, 1);
    }
  }
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const w = shockwaves[i];
    w.r += 13 * dt;
    const d = dist2d(p.x, p.z, w.x, w.z);
    const floor = Math.max(heightAt(p.x, p.z), WATER_Y - 0.55) + (pony.riding ? 1.62 : 0);
    if (!w.hit && Math.abs(d - w.r) < 1.5 && p.y < floor + 1.1 && !p.onBoat) {
      w.hit = true;
      hurtPlayer(w.x, w.z, 1);
    }
    if (w.r > 30) shockwaves.splice(i, 1);
  }
}
// Island events, companion, fishing, nodes, drops, safe-zone healing.
function onEventSpriteDown() {
  if (islandEvent.kind !== 'raid') return;
  if (!sprites.some((s) => s.event && s.raid && s.alive)) {
    islandEvent.kind = null; islandEvent.t = 95;
    toast('★ Raid repelled!', '+40 XP · the village cheers');
    gainXp(40, 'Raid repelled'); saveGame(true);
  }
}
function updateSystems(dt) {
  const p = state.player;
  state.whirlCd = Math.max(0, (state.whirlCd || 0) - dt);
  // Safe-zone mending.
  if (inSafeZone(p.x, p.z) && p.hearts < p.maxHearts && state.mode === 'play') {
    p.hearts = Math.min(p.maxHearts, p.hearts + dt * 0.12);
  }
  // Node regrowth.
  for (const n of [...state.herbs, ...state.crystals]) {
    if (n.taken) { n.respawnT -= dt; if (n.respawnT <= 0) n.taken = false; }
  }
  // Drops drift to the hero and collect.
  for (let i = state.drops.length - 1; i >= 0; i--) {
    const dr = state.drops[i];
    dr.t += dt;
    const d = dist2d(p.x, p.z, dr.x, dr.z);
    if (d < 6 && d > 0.01) { dr.x += (p.x - dr.x) / d * dt * 7; dr.z += (p.z - dr.z) / d * dt * 7; }
    if (d < 1.6) {
      if (dr.kind === 'crystal') { state.inv.crystals++; toast('◆ Star crystal drop', `Crystals ${state.inv.crystals}`); }
      else { state.inv.herbs++; toast('🌿 Emberbloom drop', `Herbs ${state.inv.herbs}`); }
      audio.gather(); state.drops.splice(i, 1); refreshHud();
    } else if (dr.t > 60) state.drops.splice(i, 1);
  }
  // Fishing bite timing.
  if (fishing) {
    fishing.t -= dt;
    if (fishing.phase === 'wait' && fishing.t <= 0) {
      fishing.phase = 'bite'; fishing.t = 0.95;
      audio.fishBite();
      floaters.push({ x: p.x, y: p.y + 3.4, z: p.z, t: 0, text: '🎣 !', big: true });
    } else if (fishing.phase === 'bite' && fishing.t <= 0) {
      fishing = null;
      toast('🎣 It slipped away…', 'Strike faster next time');
    }
  }
  // Companion Wren: follows, keeps her distance, zaps sprites.
  if (state.companion) {
    const c = companion;
    const d = dist2d(c.x, c.z, p.x, p.z);
    if (d > 42) { c.x = p.x + 3; c.z = p.z + 3; }
    else if (d > 5.5) {
      c.heading = angleDamp(c.heading, Math.atan2(p.x - c.x, p.z - c.z), 6, dt);
      c.speed = damp(c.speed, d > 14 ? 12.5 : 7.5, 5, dt);
      c.x += Math.sin(c.heading) * c.speed * dt;
      c.z += Math.cos(c.heading) * c.speed * dt;
    } else {
      c.speed = damp(c.speed, 0, 7, dt);
      c.heading = angleDamp(c.heading, p.heading, 4, dt);
    }
    c.walkPhase += dt * (2.2 + c.speed * 1.55) * Math.min(1, c.speed / 2);
    c.shootCd = Math.max(0, c.shootCd - dt);
    if (c.shootCd <= 0) {
      let best = null, bestD = 24;
      for (const s of combatants()) {
        if (!s.alive || !s.aggro) continue;
        const dd = dist2d(c.x, c.z, s.x, s.z);
        if (dd < bestD) { best = s; bestD = dd; }
      }
      if (best) {
        c.shootCd = 1.7;
        c.heading = Math.atan2(best.x - c.x, best.z - c.z);
        const dd = Math.max(1, bestD);
        projectiles.push({ x: c.x, y: heightAt(c.x, c.z) + 2.1, z: c.z,
          vx: (best.x - c.x) / dd * 19, vz: (best.z - c.z) / dd * 19, vy: 2.2, friendly: true, t: 0 });
        audio.moth(4);
      }
    }
  }
  // Rotating island events.
  if (state.mode === 'play' && !shotMode) {
    if (!islandEvent.kind) {
      islandEvent.t -= dt;
      if (islandEvent.t <= 0) {
        islandEvent.round++;
        if (islandEvent.round % 2 === 1) {
          islandEvent.kind = 'raid'; islandEvent.x = -70; islandEvent.z = 104; islandEvent.ends = 150;
          toast('★ Sprite raid at Sunpatch Farm!', 'Defend the pumpkins — marker on your map');
          audio.alert();
          for (let i = 0; i < 4; i++) {
            sprites.push({ x: -70 + (i - 1.5) * 5, z: 96 + i * 3, homeX: -70, homeZ: 104,
              hp: 3, maxHp: 3, elite: false, kind: i === 3 ? 'dasher' : 'chaser', heading: 0,
              state: 'idle', t: 1, hurtT: 0, attackCd: 0, alive: true, respawnT: 0,
              aggro: true, alertT: 0.8, shootCd: 1.5, dashT: 0, dashCd: 1, vx: 0, vz: 0, event: true, raid: true });
          }
        } else {
          islandEvent.kind = 'star';
          islandEvent.x = p.x + (Math.random() - 0.5) * 150;
          islandEvent.z = p.z + (Math.random() - 0.5) * 150;
          islandEvent.ends = 90;
          toast('★ A star fell nearby!', 'Reach the marker before it cools');
          audio.quest();
        }
        refreshHud();
      }
    } else {
      islandEvent.ends -= dt;
      if (islandEvent.kind === 'star' && dist2d(p.x, p.z, islandEvent.x, islandEvent.z) < 4) {
        islandEvent.kind = null; islandEvent.t = 95;
        state.inv.crystals += 2;
        toast('★ Fallen star claimed!', '+2 ◆ crystals · +25 XP');
        gainXp(25, 'Fallen star'); saveGame(true);
      } else if (islandEvent.ends <= 0) {
        if (islandEvent.kind === 'raid') {
          for (const s of sprites) if (s.raid) s.alive = false;
          toast('★ The raid melts away…', '');
        }
        islandEvent.kind = null; islandEvent.t = 95;
      }
    }
  }
}

// ---- Overlays, save, start ----
function openMap() {
  state.mode = 'map';
  $('mapOverlay').classList.remove('hidden');
  drawMap($('bigmap'), { ...state, questTarget: state.questTarget }, {});
}
// The collection book: nine badges that turn wandering into goals.
// Progress is derived from state, so old saves earn badges retroactively.
function achievements() {
  const lit = state.lanterns.filter((l) => l.lit).length;
  const shards = state.shards.filter((s) => s.taken).length;
  const rings = state.rings.filter((r) => r.cleared).length;
  const moths = state.moths.filter((m) => m.taken).length;
  return [
    ['✦', 'First Light', lit, 1], ['☀', 'Lantern Keeper', lit, 7],
    ['◆', 'Shard Hunter', shards, 12], ['💎', 'Star Collector', shards, 24],
    ['🦋', 'Moth Friend', moths, 9], ['◎', 'Wind Rider', rings, 8],
    ['♛', 'Elite Hunter', state.eliteKills, 5], ['⚔', 'Sprite Scatterer', state.kills, 25],
    ['⌂', 'Explorer', state.discovered.size, LANDMARKS.length],
    ['📜', 'Errand Runner', state.errandsDone.length, ERRANDS.length],
    ['👑', 'Warden Breaker', state.bossDefeated ? 1 : 0, 1],
    ['✦', 'Lantern Adept', state.level, 5],
  ];
}
function openPause() {
  state.mode = 'pause';
  $('pause').classList.remove('hidden');
  const got = state.shards.filter((s) => s.taken).length;
  const rings = state.rings.filter((r) => r.cleared).length;
  const moths = state.moths.filter((m) => m.taken).length;
  $('pauseStats').innerHTML =
    `Lanterns ${state.lanterns.filter((l) => l.lit).length}/7 · Shards ${got}/${state.shards.length} · ` +
    `Moths ${moths}/${state.moths.length} · Wind rings ${rings}/${state.rings.length}<br>` +
    `Sprites scattered ${state.kills} (elites ${state.eliteKills}/5) · Landmarks ${state.discovered.size}/${LANDMARKS.length}<br>Quest: ${currentQuest().title}`;
  $('pauseStats').innerHTML +=
    `<br><b>Lv.${state.level}</b> · XP ${state.xp} · Staff +${state.staffPlus}` +
    ` · Nova ${state.level >= 2 ? 'ready (R)' : 'Lv.2'} · Whirl ${state.level >= 3 ? 'ready (T)' : 'Lv.3'}` +
    `${state.companion ? ' · 🦋 Wren in party' : ''}`;
  $('pauseInventory').innerHTML =
    `🌿 Herbs ${state.inv.herbs} · ◆ Crystals ${state.inv.crystals} · 🐟 Fish ${state.inv.fish}` +
    ` · 🍵 Tonics ${state.inv.tonics} · 🍲 Feasts ${state.inv.feasts}<br>` +
    `Cook at a cookpot (🌿🌿 tonic · 🐟+🌿 feast) · Q / 药水 use · C transfer crystal (◆1 → village)`;
  $('pauseErrands').innerHTML = ERRANDS.map(([icon, name, get, goal, xp], i) => {
    const done = state.errandsDone.includes(i);
    return `<div class="errand${done ? ' done' : ''}">${done ? '✅' : icon} ${name} — ${Math.min(get(), goal)}/${goal} · +${xp} XP</div>`;
  }).join('');
  $('pauseTravel').innerHTML = state.lanterns.filter((l) => l.lit).length
    ? state.lanterns.filter((l) => l.lit).map((l) =>
        `<button data-travel="${l.id}" type="button">✦ ${l.name}</button>`).join('')
    : '<span style="font-family:Verdana,sans-serif;font-size:12px;color:#8a6a38">Relight a lantern to unlock fast travel</span>';
  $('pauseTravel').querySelectorAll('[data-travel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const l = state.lanterns.find((x) => x.id === btn.dataset.travel);
      if (!l) return;
      const pl = state.player;
      pl.x = l.x + 3; pl.z = l.z + 3; pl.vx = 0; pl.vz = 0; pl.onBoat = false;
      pony.riding = false; camFocus = null;
      closeOverlay();
      toast(`✦ Fast travel — ${l.name}`, 'The lantern-light carries you');
      audio.ring(); refreshHud();
    });
  });
  $('pauseAchievements').innerHTML = achievements().map(([icon, name, cur, goal]) => {
    const done = cur >= goal;
    return `<div class="badge${done ? ' done' : ''}"><span class="badgeIcon">${icon}</span>` +
      `<span class="badgeName">${name}</span><span class="badgeProg">${Math.min(cur, goal)}/${goal}</span></div>`;
  }).join('');
}
function closeOverlay() {
  $('mapOverlay').classList.add('hidden');
  $('pause').classList.add('hidden');
  if (state.mode === 'map' || state.mode === 'pause') state.mode = 'play';
}
$('resumeBtn').addEventListener('click', closeOverlay);
$('soundBtn').addEventListener('click', (e) => {
  audio.setMuted(!audio.muted);
  e.target.textContent = `Sound: ${audio.muted ? 'off' : 'on'}`;
});
$('restartBtn').addEventListener('click', () => {
  const p = state.player;
  p.x = 0; p.z = 108; p.vx = 0; p.vz = 0; p.onBoat = false; p.hearts = p.maxHearts; camFocus = null;
  closeOverlay();
  toast('Lantern Village', 'Home again');
});
$('saveBtn').addEventListener('click', () => { saveGame(false); toast('Journey saved', ''); });

const SAVE_KEY = 'ember-isles-save-v1';
function saveGame(quiet) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      x: state.player.x, z: state.player.z, hearts: state.player.hearts,
      questIndex: state.questIndex, metMaren: state.metMaren, kills: state.kills,
      lanterns: state.lanterns.map((l) => l.lit),
      shards: state.shards.map((s) => s.taken),
      rings: state.rings.map((r) => r.cleared),
      moths: state.moths.map((m) => m.taken),
      eliteKills: state.eliteKills,
      xp: state.xp, level: state.level, inv: state.inv,
      gathered: state.gathered, crafted: state.crafted, fishCaught: state.fishCaught,
      errandsDone: state.errandsDone, bossDefeated: state.bossDefeated,
      rodePony: state.rodePony, staffPlus: state.staffPlus, companion: state.companion,
      maxHearts: state.player.maxHearts,
      skyTime: sky.time,
    }));
  } catch { if (!quiet) toast('Save unavailable', 'This browser blocks local storage'); }
}
function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    state.player.x = s.x; state.player.z = s.z;
    state.player.hearts = s.hearts ?? 5;
    state.questIndex = clamp(s.questIndex ?? 0, 0, QUESTS.length - 1);
    state.metMaren = !!s.metMaren;
    state.kills = s.kills || 0;
    s.lanterns?.forEach((lit, i) => { if (state.lanterns[i]) state.lanterns[i].lit = !!lit; });
    s.shards?.forEach((taken, i) => { if (state.shards[i]) state.shards[i].taken = !!taken; });
    s.rings?.forEach((cleared, i) => { if (state.rings[i]) state.rings[i].cleared = !!cleared; });
    s.moths?.forEach((taken, i) => { if (state.moths[i]) state.moths[i].taken = !!taken; });
    state.eliteKills = s.eliteKills || 0;
    state.xp = s.xp || 0;
    state.level = levelForXp(state.xp);
    if (s.inv) state.inv = { herbs: 0, crystals: 0, fish: 0, tonics: 0, feasts: 0, ...s.inv };
    state.gathered = s.gathered || 0;
    state.crafted = s.crafted || 0;
    state.fishCaught = s.fishCaught || 0;
    state.errandsDone = Array.isArray(s.errandsDone) ? s.errandsDone : [];
    state.bossDefeated = !!s.bossDefeated;
    if (state.bossDefeated) boss.alive = false;
    state.rodePony = !!s.rodePony;
    state.staffPlus = s.staffPlus || 0;
    state.companion = !!s.companion;
    if (state.companion) { companion.x = state.player.x + 3; companion.z = state.player.z + 3; }
    state.player.maxHearts = Math.max(5, s.maxHearts || 5,
      state.level >= 3 ? 6 : 5, state.bossDefeated ? 7 : 5);
    if (typeof s.skyTime === 'number') sky.time = s.skyTime;
    return true;
  } catch { return false; }
}
function startGame(continueSave) {
  audio.start();
  if (continueSave) loadGame();
  else {
    sky.time = 0.4; // bright mid-morning: best colours for first sight
    // The title screen orbits the hero for show; a fresh journey begins
    // on the harbor road south of the village. The camera sits a touch
    // south-east and looks north-west, so the first frame layers the
    // pennant road, Lantern Village, the windmill and the far peaks,
    // with a star shard glinting just ahead and Maren's beacon beyond.
    const p = state.player;
    p.x = 3; p.z = 136; p.y = heightAt(3, 136); p.vy = 0;
    p.heading = Math.PI; p.speed = 0; p.vx = 0; p.vz = 0;
    p.hearts = p.maxHearts; p.onBoat = false;
    state.rings.forEach((r) => { r.cleared = false; r.coolT = 0; });
    state.moths.forEach((m) => { m.taken = false; });
    state.eliteKills = 0;
    state.xp = 0; state.level = 1; state.novaCd = 0; state.whirlCd = 0;
    state.inv = { herbs: 0, crystals: 0, fish: 0, tonics: 0, feasts: 0 };
    state.gathered = 0; state.crafted = 0; state.fishCaught = 0;
    state.errandsDone = []; state.bossDefeated = false; state.rodePony = false;
    state.staffPlus = 0; state.companion = false; state.feastT = 0; state.drops = [];
    state.herbs.forEach((h) => { h.taken = false; });
    state.crystals.forEach((c) => { c.taken = false; });
    boss.alive = true; boss.hp = boss.maxHp; boss.aggro = false;
    boss.x = BOSS_HOME.x; boss.z = BOSS_HOME.z;
    boss.summoned66 = false; boss.summoned33 = false;
    pony.x = PONY_HOME.x; pony.z = PONY_HOME.z; pony.riding = false; pony.speed = 0;
    p.maxHearts = 5;
    const yaw0 = Math.PI + 0.3;
    state.camera = { yaw: yaw0, pitch: 0.2, dist: 13, tYaw: yaw0, tPitch: 0.2, tDist: 13 };
  }
  if (continueSave) { state.camera.yaw = state.player.heading; }
  snapCamera();
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  state.mode = 'play';
  state.startedAt = state.time;
  refreshQuest();
  refreshHud();
  drawMap($('minimap'), state, { follow: true });
  toast(continueSave ? 'Ember Isles' : '✦ First goal: Elder Maren',
    continueSave ? currentQuest().text : 'Follow the gold arrow and trail north');
}
$('playBtn').addEventListener('click', () => startGame(false));
$('continueBtn').addEventListener('click', () => startGame(true));
try {
  if (localStorage.getItem(SAVE_KEY)) $('continueBtn').classList.remove('hidden');
} catch { /* storage unavailable: fresh start only */ }

// ---- Screenshot staging (?shot=cover|ruins|coast|peak) ----
// Deterministic camera and world state so the maker's screenshots show
// the game exactly as players see it, HUD and quest card included.
const shotMode = new URLSearchParams(location.search).get('shot');
function stageShot(name) {
  const p = state.player;
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  state.mode = 'play';
  state.metMaren = true;
  const face = (x, z) => Math.atan2(x - p.x, z - p.z);
  // Discovered landmarks match each shot's place in the journey, so the
  // quest card never claims 0/12 at the end of the game.
  const found = (ids) => { state.discovered = new Set(ids); };
  if (name === 'cover') {
    // The opening vista, a few minutes in: pennant road and blossom
    // trees in front, Lantern Village ahead, windmill and the northern
    // peaks layered behind, village lantern lit and beaming.
    sky.time = 0.6;
    state.lanterns[0].lit = true;
    state.questIndex = 2;
    found(['village', 'harbor', 'farm']);
    p.x = 3; p.z = 135; p.heading = Math.PI + 0.38;
    p.speed = 6;
    state.camera = { yaw: p.heading + 0.14, pitch: 0.19, dist: 12.5 };
    state.shards.slice(0, 5).forEach((s) => { s.taken = true; });
    state.moths.slice(0, 3).forEach((m) => { m.taken = true; });
    state.rings[0].cleared = true;
    state.xp = 55; state.level = 2; state.inv.herbs = 3; state.inv.tonics = 1; state.gathered = 4;
    pony.x = 8.5; pony.z = 129; pony.heading = Math.PI + 0.5;
  } else if (name === 'ruins') {
    // Golden-hour combat at Emberkeep: hero mid-swing in the open,
    // ember sprites closing from three sides, broken towers behind.
    sky.time = 0.66;
    state.lanterns.forEach((l, i) => { l.lit = i < 3; });
    state.questIndex = 4;
    found(['village', 'harbor', 'farm', 'windmill', 'forest', 'camp']);
    p.x = 27; p.z = -90; p.heading = face(8, -130);
    p.comboStep = 2; p.attackDur = 0.46; p.attackT = 0.33;
    floaters.push({ x: 23.5, y: heightAt(23.5, -96) + 3.2, z: -96, t: -4.65, text: '1.5!', big: true });
    particles.burst(23.5, heightAt(23.5, -96) + 1.8, -96, [1, 0.5, 0.22], 26, 4.4);
    state.camera = { yaw: p.heading - 0.18, pitch: 0.13, dist: 15 };
    const spots = [[19, -100], [31, -101], [17, -93], [34, -94]];
    spots.forEach(([sx, sz], i) => {
      const s = sprites[i];
      s.alive = true; s.x = sx; s.z = sz;
      s.heading = Math.atan2(p.x - sx, p.z - sz);
      if (i === 0) { s.elite = true; s.hp = 5.5; s.maxHp = 7; s.aggro = true; }
    });
    state.moths.slice(0, 5).forEach((m) => { m.taken = true; });
    state.rings.slice(0, 3).forEach((r) => { r.cleared = true; });
    state.eliteKills = 1;
    state.xp = 210; state.level = 4; state.staffPlus = 2; state.companion = true; state.gathered = 9; state.errandsDone = [0, 6, 10]; state.rodePony = true;
    companion.x = 33; companion.z = -90; companion.heading = face(18, -130);
    boss.x = 15; boss.z = -105; boss.hp = 21; boss.aggro = true;
    boss.heading = Math.atan2(p.x - boss.x, p.z - boss.z);
    state.shards.slice(0, 9).forEach((s) => { s.taken = true; });
  } else if (name === 'coast') {
    // Bright morning sail: boat big in the foreground, the whole
    // lighthouse and curving coast ahead, wake trailing.
    sky.time = 0.72; // golden hour: rainbow hangs opposite the sun, ahead of the boat
    state.lanterns.forEach((l, i) => { l.lit = i < 6; });
    state.questIndex = 7;
    found(['village', 'harbor', 'farm', 'windmill', 'forest', 'camp',
      'castle', 'volcano', 'snowpeak', 'lake']);
    p.onBoat = true;
    boat.x = 96; boat.z = 196; boat.heading = Math.atan2(168 - 96, 128 - 196);
    boat.speed = 6;
    p.x = boat.x; p.z = boat.z; p.heading = boat.heading; p.speed = 6;
    state.camera = { yaw: boat.heading - 0.42, pitch: 0.17, dist: 24 };
    state.shards.slice(0, 15).forEach((s) => { s.taken = true; });
    state.moths.slice(0, 7).forEach((m) => { m.taken = true; });
    state.rings.slice(0, 6).forEach((r) => { r.cleared = true; });
    state.eliteKills = 4;
    state.xp = 330; state.level = 5; state.inv.fish = 2; state.gathered = 12; state.errandsDone = [0, 2, 6, 7, 10]; state.rodePony = true;
    rainbowT = 42; // post-storm rainbow over the coast
    for (let i = 0; i < 34; i++) {
      const back = i * 0.55;
      particles.spawn(
        boat.x - Math.sin(boat.heading) * (3 + back) + (Math.random() - 0.5) * (1 + back * 0.16),
        0.3,
        boat.z - Math.cos(boat.heading) * (3 + back) + (Math.random() - 0.5) * (1 + back * 0.16),
        { color: [0.82, 0.93, 1], vy: 0.25, spread: 0.15, ttl: 1.9, size: 0.42, gravity: -0.4 });
    }
  } else if (name === 'peak') {
    // Summit vista in warm afternoon light: hero on the Frostveil
    // shoulder, windmill, village, Emberkeep and the sea spread west.
    sky.time = 0.62;
    state.lanterns.forEach((l) => { l.lit = true; });
    state.questIndex = 8;
    found(LANDMARKS.map((l) => l.id));
    p.x = 124; p.z = -112; p.heading = -0.57;
    // Keep the summit vista clear: camp sprites wait downhill.
    for (const sp of sprites) {
      if (dist2d(sp.x, sp.z, p.x, p.z) < 34) { sp.x -= 38; sp.z += 26; }
    }
    state.camera = { yaw: p.heading - 0.8, pitch: 0.06, dist: 10 };
    state.shards.slice(0, 19).forEach((s) => { s.taken = true; });
    state.moths.forEach((m) => { m.taken = true; });
    state.rings.forEach((r) => { r.cleared = true; });
    state.eliteKills = 5;
    state.xp = 470; state.level = 6; state.bossDefeated = true; boss.alive = false;
    state.errandsDone = ERRANDS.map((_, i) => i); state.rodePony = true; state.gathered = 16;
  }
  // Optional staging overrides (?px=&pz=&yaw=&pitch=&dist=&time=) so
  // the maker can tune screenshot composition without code edits.
  const q = new URLSearchParams(location.search);
  if (q.has('px')) { p.x = Number(q.get('px')); if (p.onBoat) boat.x = p.x; }
  if (q.has('pz')) { p.z = Number(q.get('pz')); if (p.onBoat) boat.z = p.z; }
  if (q.has('yaw')) state.camera.yaw = p.heading + Number(q.get('yaw'));
  if (q.has('pitch')) state.camera.pitch = Number(q.get('pitch'));
  if (q.has('dist')) state.camera.dist = Number(q.get('dist'));
  if (q.has('time')) sky.time = Number(q.get('time'));
  p.y = p.onBoat ? 1.35 : Math.max(heightAt(p.x, p.z), WATER_Y);
  p.vx = Math.sin(p.heading) * p.speed;
  p.vz = Math.cos(p.heading) * p.speed;
  snapCamera();
  refreshQuest();
  refreshHud();
  drawMap($('minimap'), state, { follow: true });
}

// ---- Rendering ----
function cameraPose(dt) {
  const p = state.player;
  const { yaw, pitch, dist } = state.camera;
  // Damp the focus point: x/z track tightly, y more loosely, so running
  // over bumps and steps does not bob the whole view. Teleports (focus
  // far from the hero) snap instead of swooping across the island.
  const want = [p.x, p.y + 2.6, p.z];
  if (!camFocus || dist2d(camFocus[0], camFocus[2], p.x, p.z) > 26) {
    camFocus = want.slice();
  } else if (dt > 0) {
    camFocus[0] = damp(camFocus[0], want[0], 18, dt);
    camFocus[1] = damp(camFocus[1], want[1], 7, dt);
    camFocus[2] = damp(camFocus[2], want[2], 18, dt);
  }
  const focus = camFocus;
  let eye = [
    focus[0] - Math.sin(yaw) * Math.cos(pitch) * dist,
    focus[1] + Math.sin(pitch) * dist,
    focus[2] - Math.cos(yaw) * Math.cos(pitch) * dist,
  ];
  const floorY = Math.max(heightAt(eye[0], eye[2]) + 1.6, WATER_Y + 1.2);
  if (eye[1] < floorY) eye[1] = floorY;
  return { eye, focus };
}

function render(dt) {
  renderer.resize();
  const palette = sky.palette();
  const sunDir = sky.sunDirection();
  const { eye, focus } = cameraPose(dt);
  const proj = mat4Perspective(1.08, renderer.aspect, 0.1, 900);
  const view = mat4LookAt(eye, focus, [0, 1, 0]);
  const viewProj = mat4Multiply(proj, view);
  gl.clearColor(palette.fog[0], palette.fog[1], palette.fog[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  renderer.drawSky(viewProj, palette, sunDir);
  renderer.beginLit(viewProj, palette, sunDir, eye);
  const identity = composeMatrix(0, 0, 0);
  renderer.drawMesh(terrainMesh, identity);
  renderer.drawMesh(sceneryMesh, identity);
  renderer.drawMesh(glowMesh, identity);
  // Windmill sails turn; lighthouse beam sweeps at night.
  const wm = scenery.windmill;
  renderer.drawMesh(sailsMesh, composeMatrix(wm.x, wm.y, wm.z, 0, 0, state.time * 0.55));
  // Clouds drift slowly east.
  renderer.setAlpha(0.9);
  renderer.drawMesh(cloudMesh, composeMatrix((state.time * 1.1) % 60 - 30, 0, 0));
  renderer.setAlpha(1);
  // Water with a gentle bob.
  renderer.setAlpha(0.84);
  renderer.drawMesh(waterMesh, composeMatrix(0, WATER_Y + Math.sin(state.time * 0.9) * 0.07, 0));
  renderer.setAlpha(1);

  // Dynamic entities in one builder, one upload.
  const dyn = new GeometryBuilder();
  const p = state.player;
  drawBoat(dyn, boat.x, WATER_Y, boat.z, boat.heading, state.time, p.onBoat);
  for (const l of state.lanterns) {
    const ly = heightAt(l.x, l.z);
    drawLanternPost(dyn, l.x, ly, l.z, l.lit, state.time);
    if (!l.lit && dist2d(p.x, p.z, l.x, l.z) < 240) {
      // A faint beam over each dark lantern: goals pull from the horizon.
      dyn.cylinder(l.x, ly + 4.2, l.z, 0.1, 0.72, 21, hexColor('#d9ae4e'), 6, { emissive: 0.55, cap: false });
    }
    if (l.lit) {
      // A halo of lantern light: the game's signature on the horizon.
      const pulse = 1 + Math.sin(state.time * 1.7 + l.x) * 0.1;
      dyn.sphere(l.x, ly + 3.9, l.z, 1.15 * pulse, hexColor('#ffe2a0'), { rings: 6, segments: 10, emissive: 1.15 });
      dyn.cone(l.x, ly + 4.6, l.z, 0.5, 2.6, hexColor('#ffcf7a'), 6, { emissive: 0.7 });
    }
  }
  // Quest beacon: a slim gold pillar over the current objective.
  if (state.questTarget && state.mode === 'play') {
    const q = state.questTarget;
    if (dist2d(p.x, p.z, q.x, q.z) > 14) {
      const bob = Math.sin(state.time * 2.4) * 0.8;
      const qy = heightAt(q.x, q.z);
      dyn.cone(q.x, qy + 9.5 + bob, q.z, 1.35, 3.2, hexColor('#ffd23c'), 4, { rx: Math.PI, emissive: 1.0 });
      dyn.sphere(q.x, qy + 13.4 + bob, q.z, 0.58, hexColor('#ffe9a8'), { rings: 6, segments: 10, emissive: 1.15 });
    }
  }
  // Gold breadcrumb trail toward the objective: always during the
  // opening two quests, then only for the final approach (<55 m) so it
  // never pretends a straight line crosses the whole island.
  if (state.questTarget && (state.mode === 'play' || state.mode === 'dialogue')) {
    const q = state.questTarget;
    const qd = dist2d(p.x, p.z, q.x, q.z);
    if (qd > 7 && (state.questIndex <= 1 || qd < 55)) {
      const steps = Math.min(9, Math.floor(qd / 5));
      for (let i = 1; i <= steps; i++) {
        const t = i / (steps + 1);
        const tx = p.x + (q.x - p.x) * t, tz = p.z + (q.z - p.z) * t;
        const pulse = 0.31 + 0.13 * Math.sin(state.time * 4 - i * 0.9);
        dyn.sphere(tx, heightAt(tx, tz) + 0.85 + Math.sin(state.time * 3 - i) * 0.18, tz,
          pulse, hexColor('#ffd23c'), { rings: 6, segments: 8, emissive: 1.0 });
      }
    }
  }
  for (const s of state.shards) {
    if (s.taken) continue;
    const sy = heightAt(s.x, s.z);
    drawStarShard(dyn, s.x, sy, s.z, state.time);
    // A slim cyan beam makes a nearby shard findable through trees.
    if (dist2d(p.x, p.z, s.x, s.z) < 55) {
      dyn.cylinder(s.x, sy + 1.2, s.z, 0.03, 0.1, 3.6, hexColor('#7fe3e0'), 6, { emissive: 0.45, cap: false });
    }
  }
  for (const n of npcs) {
    drawPerson(dyn, n.x, heightAt(n.x, n.z), n.z, n.heading, {
      time: state.time + n.x, speed: n.speed, phase: n.walkPhase,
      tunic: hexColor(n.tunic), hat: n.hat, hair: n.hair ? hexColor(n.hair) : undefined,
    });
    // A small teal marker over villagers nearby: people worth talking to.
    if (dist2d(p.x, p.z, n.x, n.z) < 55 && !(n.id === 'maren' && !state.metMaren)) {
      const bob = Math.sin(state.time * 2.6 + n.x) * 0.18;
      dyn.cone(n.x, heightAt(n.x, n.z) + 3.7 + bob, n.z, 0.3, 0.65, hexColor('#7fe3e0'), 4,
        { rx: Math.PI, emissive: 0.8 });
    }
    // Quest-style marker over Elder Maren until first talk.
    if (n.id === 'maren' && !state.metMaren) {
      const bob = Math.sin(state.time * 3) * 0.25;
      dyn.cone(n.x, heightAt(n.x, n.z) + 3.9 + bob, n.z, 0.42, 0.9, hexColor('#ffd23c'), 4,
        { rx: Math.PI, emissive: 0.9 });
    }
  }
  // Golden moths flutter at their anchors, trailing sparkle.
  for (const m of state.moths) {
    if (m.taken || dist2d(m.x, m.z, p.x, p.z) > 120) continue;
    const [mx, my, mz] = mothPos(m);
    drawGoldenMoth(dyn, mx, my, mz, state.time, m.phase);
    dyn.sphere(mx, my, mz, 0.44 + Math.sin(state.time * 3 + m.phase) * 0.07,
      hexColor('#ffe9a8'), { rings: 5, segments: 8, emissive: 0.55 });
  }
  // Wind rings: glowing hoops on the glide lines. Cyan until flown,
  // soft green after; pennants on top so they read from the ground.
  for (const r of state.rings) {
    if (dist2d(r.x, r.z, p.x, p.z) > 260) continue;
    const cy = heightAt(r.x, r.z) + r.lift + Math.sin(state.time * 1.3 + r.x) * 0.35;
    const R = 3.3 + Math.sin(state.time * 2.2 + r.z) * 0.12;
    const col = hexColor(r.cleared ? '#8fe388' : '#54d8e8');
    const px = Math.cos(r.axis), pz = -Math.sin(r.axis); // ring-plane horizontal
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + state.time * 0.25;
      const ox = px * Math.cos(a) * R, oy = Math.sin(a) * R, oz = pz * Math.cos(a) * R;
      dyn.box(r.x + ox, cy + oy, r.z + oz, 0.98, 0.34, 0.34,
        i % 3 === 0 ? hexColor('#ffd97a') : col,
        { ry: r.axis, rz: a + Math.PI / 2, emissive: r.cleared ? 0.38 : 0.9 });
    }
    dyn.cone(r.x, cy + R + 0.7, r.z, 0.55, 1.5, hexColor('#ff8a5c'), 4,
      { rx: Math.PI, emissive: 0.7 });
    if (!r.cleared && dist2d(r.x, r.z, p.x, p.z) < 70 && Math.random() < 0.35) {
      particles.spawn(r.x + (Math.random() - 0.5) * 5, cy + (Math.random() - 0.5) * 5,
        r.z + (Math.random() - 0.5) * 5,
        { color: [0.5, 0.95, 0.95], vy: 0.4, spread: 0.3, ttl: 1.1, size: 0.6, gravity: 0 });
    }
  }
  // Rainbow after rain: a low-poly arc hung opposite the sun.
  if (rainbowT > 0) {
    const fade = Math.min(1, rainbowT / 6);
    const sd = sky.sunDirection();
    let dx = -sd[0], dz = -sd[2];
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const cx = p.x + dx * 215, cz = p.z + dz * 215;
    const rx = dz, rz = -dx;
    const bands = ['#ff6b5e', '#ffb03a', '#ffe066', '#7ed957', '#54b8e8', '#9a7ee8'];
    bands.forEach((hex, band) => {
      const R = 152 - band * 3.4;
      const col = shadeColor(hexColor(hex), 0.62 + fade * 0.3);
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI;
        dyn.box(cx + rx * Math.cos(a) * R, Math.sin(a) * R * 0.56 - 4, cz + rz * Math.cos(a) * R,
          9.5, 2.3, 1.6, col, { ry: Math.atan2(dx, dz), rz: a - Math.PI / 2, emissive: 0.34 * fade });
      }
    });
  }
  // v5 world dressing: gather nodes, cookpots, quest board, anvil,
  // pony, companion, drops, projectiles, shockwaves, event marker.
  for (const h of state.herbs) {
    if (!h.taken && dist2d(h.x, h.z, p.x, p.z) < 130) drawHerb(dyn, h.x, heightAt(h.x, h.z), h.z, state.time, h.id * 1.3);
  }
  for (const c of state.crystals) {
    if (!c.taken && dist2d(c.x, c.z, p.x, p.z) < 150) drawCrystal(dyn, c.x, heightAt(c.x, c.z), c.z, state.time, c.id * 1.7);
  }
  for (const c of COOKPOTS) {
    if (dist2d(c.x, c.z, p.x, p.z) < 90) drawCookpot(dyn, c.x, heightAt(c.x, c.z), c.z, state.time);
  }
  if (dist2d(5, 99, p.x, p.z) < 80) {
    const by = heightAt(5, 99);
    dyn.box(5, by + 1.5, 99, 2.6, 2.0, 0.22, hexColor('#8a5a3a'), { ry: 0.5 });
    dyn.box(5, by + 1.55, 98.86, 2.25, 1.65, 0.1, hexColor('#f6e8c8'), { ry: 0.5, emissive: 0.35 });
    dyn.box(5, by + 2.75, 99, 3.0, 0.22, 0.7, hexColor('#c2503c'), { ry: 0.5 });
    for (const off of [-1.05, 1.05]) dyn.cylinder(5 + off, by, 99, 0.11, 0.13, 2.6, hexColor('#6b4a2f'), 6);
  }
  if (dist2d(-11, 98, p.x, p.z) < 80) {
    const ay = heightAt(-11, 98);
    dyn.box(-11, ay + 0.45, 98, 1.5, 0.9, 1.1, hexColor('#6b4a2f'), {});
    dyn.box(-11, ay + 1.15, 98, 1.9, 0.5, 0.8, hexColor('#3a3f46'), {});
    dyn.cone(-9.9, ay + 1.15, 98, 0.32, 1.1, hexColor('#3a3f46'), 6, { rz: -Math.PI / 2 });
    dyn.sphere(-11, ay + 1.75 + Math.sin(state.time * 3) * 0.12, 98, 0.3,
      hexColor('#7fe3e0'), { rings: 5, segments: 8, emissive: 0.9 });
  }
  drawPony(dyn, pony.x, heightAt(pony.x, pony.z), pony.z, pony.heading, state.time,
    pony.riding ? p.speed : 0, pony.phase);
  if (state.companion) {
    drawPerson(dyn, companion.x, heightAt(companion.x, companion.z), companion.z, companion.heading, {
      time: state.time + 7, speed: companion.speed, phase: companion.walkPhase,
      tunic: hexColor('#2c6e3a'), hat: 'hood', scale: 0.96,
    });
    const bob = Math.sin(state.time * 3.2) * 0.2;
    dyn.sphere(companion.x, heightAt(companion.x, companion.z) + 3.35 + bob, companion.z, 0.24,
      hexColor('#aef2c8'), { rings: 5, segments: 8, emissive: 1.1 });
  }
  for (const dr of state.drops) {
    const dy = heightAt(dr.x, dr.z) + 0.9 + Math.sin(state.time * 4 + dr.x) * 0.18;
    if (dr.kind === 'crystal') drawCrystal(dyn, dr.x, dy - 0.7, dr.z, state.time, dr.x);
    else dyn.sphere(dr.x, dy, dr.z, 0.34, hexColor('#ffb03a'), { rings: 5, segments: 8, emissive: 1.0 });
  }
  for (const pr of projectiles) {
    dyn.sphere(pr.x, pr.y, pr.z, pr.big ? 0.55 : 0.38,
      hexColor(pr.friendly ? '#aef2c8' : '#ff8a3c'), { rings: 6, segments: 9, emissive: 1.35 });
  }
  for (const w of shockwaves) {
    const wy = heightAt(w.x, w.z);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const sx = w.x + Math.sin(a) * w.r, sz = w.z + Math.cos(a) * w.r;
      dyn.box(sx, heightAt(sx, sz) + 0.75, sz, 1.15, 1.5, 0.4,
        hexColor('#ff7a3c'), { ry: a, emissive: 0.95 });
    }
    void wy;
  }
  if (islandEvent.kind) {
    const ey = heightAt(islandEvent.x, islandEvent.z);
    const bob = Math.sin(state.time * 3.4) * 0.7;
    dyn.cone(islandEvent.x, ey + 10 + bob, islandEvent.z, 1.5, 3.6, hexColor('#ffd23c'), 4,
      { rx: Math.PI, emissive: 1.0 });
    dyn.cylinder(islandEvent.x, ey, islandEvent.z, 0.08, 0.6, 17, hexColor('#ffd97a'), 6,
      { emissive: 0.5, cap: false });
  }
  // Boss arena ring at Emberkeep.
  if (dist2d(BOSS_HOME.x, BOSS_HOME.z, p.x, p.z) < 170 && !state.bossDefeated) {
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + state.time * 0.12;
      const sx = BOSS_HOME.x + Math.sin(a) * 24, sz = BOSS_HOME.z + Math.cos(a) * 24;
      dyn.box(sx, heightAt(sx, sz) + 1.1 + Math.sin(state.time * 2.4 + i) * 0.25, sz,
        0.55, 2.2, 0.55, hexColor(boss.aggro ? '#ff5a3c' : '#8a6ee8'), { ry: a, emissive: 0.8 });
    }
  }
  for (const s of combatants()) {
    if (s.alive && dist2d(s.x, s.z, p.x, p.z) < 190) {
      const shake = s.hurtT > 0 ? Math.sin(state.time * 70 + s.x) * 0.14 : 0;
      drawEmberSprite(dyn, s.x + shake, heightAt(s.x, s.z), s.z, s.heading, state.time, s.hurtT > 0, { elite: s.elite, kind: s.kind });
      if ((s.elite || s.kind === 'boss' || s.aggro) && (s.aggro || s.hp < s.maxHp)) {
        // Elite health bar, billboarded to the camera.
        const hy = heightAt(s.x, s.z) + (s.kind === 'boss' ? 7.6 : 4.6);
        const frac = Math.max(0, s.hp / s.maxHp);
        dyn.box(s.x, hy, s.z, 3.4, 0.42, 0.16, hexColor('#2c1a30'), { ry: state.camera.yaw, emissive: 0.25 });
        const off = (1 - frac) * 1.6;
        dyn.box(s.x + Math.cos(state.camera.yaw) * off, hy, s.z - Math.sin(state.camera.yaw) * off,
          3.2 * frac, 0.3, 0.2, hexColor(frac > 0.35 ? '#b06ee8' : '#ff5a3c'),
          { ry: state.camera.yaw, emissive: 0.85 });
      }
      if (s.alertT > 0) {
        // Big bouncing exclamation, readable even on a phone screen.
        const bounce = Math.abs(Math.sin((1 - s.alertT) * 9)) * 0.45;
        const pop = 1 + Math.sin(Math.min(1, (1 - s.alertT) * 4) * Math.PI) * 0.35;
        const ay = heightAt(s.x, s.z) + 3.3 + bounce;
        const face = state.camera.yaw;
        dyn.box(s.x, ay + 0.72 * pop, s.z, 0.52 * pop, 1.5 * pop, 0.22,
          hexColor('#ffd23c'), { ry: face, emissive: 1.6 });
        dyn.box(s.x, ay - 0.38 * pop, s.z, 0.56 * pop, 0.56 * pop, 0.22,
          hexColor('#ff5a3c'), { ry: face, emissive: 1.6 });
      }
    }
  }
  if (p.attackT > 0) {
    // Swoosh arc: emissive segments trailing the blade, shrinking and
    // darkening behind it. Sweeps are horizontal crescents (gold,
    // then cyan); the chop is a vertical ember arc.
    const prog = 1 - p.attackT / p.attackDur;
    const cols = ['#ffd97a', '#7fe3e0', '#ff7a3c'];
    for (let i = 0; i < 7; i++) {
      const back = i * 0.045;
      const q = prog - back;
      if (q < 0) continue;
      const fade = 1 - i / 7;
      const col = shadeColor(hexColor(cols[p.comboStep]), 0.35 + fade * 0.65);
      if (p.comboStep === 2) {
        const tilt = -2.7 + (1 - Math.pow(1 - q, 3)) * 4.1;
        const r = 2.6;
        dyn.box(p.x + Math.sin(p.heading) * Math.sin(tilt) * r,
          p.y + 1.7 + Math.cos(tilt) * r * 0.82,
          p.z + Math.cos(p.heading) * Math.sin(tilt) * r,
          0.24, 1.5 * fade + 0.3, 0.65, col,
          { ry: p.heading, rx: tilt, emissive: 1.15 * fade });
      } else {
        const sweepA = (p.comboStep === 0 ? 1.25 - q * 2.5 : -1.25 + q * 2.5);
        const a = p.heading + sweepA;
        dyn.box(p.x + Math.sin(a) * 2.55, p.y + 2.0 + Math.sin(q * Math.PI) * 0.45,
          p.z + Math.cos(a) * 2.55, 0.55, 0.85 * fade + 0.2, 0.14, col,
          { ry: a, emissive: 1.15 * fade });
      }
    }
  }
  for (const g of gulls) {
    const a = g.a + state.time * g.speed;
    drawGull(dyn, g.cx + Math.cos(a) * g.r, g.h + Math.sin(state.time + g.r) * 1.6,
      g.cz + Math.sin(a) * g.r, a + Math.PI / 2, state.time);
  }
  drawPerson(dyn, p.x, p.y, p.z, p.heading, {
    time: state.time, speed: p.speed, phase: p.walkPhase,
    holdingStaff: true, sword: true, hero: true, scale: 1.16,
    tunic: hexColor('#2e7d7b'), hat: 'hood', riding: pony.riding,
    attack: p.attackT > 0, attackT: 1 - p.attackT / p.attackDur, combo: p.comboStep,
  });
  if (p.gliding) {
    // Lantern-glider canopy while holding Space in a fall.
    dyn.box(p.x, p.y + 3.4, p.z, 4.6, 0.14, 1.7, hexColor('#e8763a'), { ry: p.heading, emissive: 0.2 });
    dyn.box(p.x, p.y + 3.4, p.z, 1.4, 0.16, 1.9, hexColor('#fdf6e3'), { ry: p.heading });
  }
  renderer.drawDynamic(dyn);
  renderer.endLit();
  renderer.drawPoints(viewProj, particles.data, particles.fill());
  updateFloaters(viewProj, dt);
}
const floaterLayer = document.createElement('div');
floaterLayer.id = 'floaters';
document.body.appendChild(floaterLayer);
function updateFloaters(m, dt) {
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.t += dt; if (f.t < 0) continue; f.y += dt * 1.7;
    if (f.t > 0.85) { f.el?.remove(); floaters.splice(i, 1); continue; }
    const cw = m[3] * f.x + m[7] * f.y + m[11] * f.z + m[15];
    if (cw <= 0) { if (f.el) f.el.style.display = 'none'; continue; }
    const nx = (m[0] * f.x + m[4] * f.y + m[8] * f.z + m[12]) / cw;
    const ny = (m[1] * f.x + m[5] * f.y + m[9] * f.z + m[13]) / cw;
    if (!f.el) {
      f.el = document.createElement('div');
      f.el.className = 'floater' + (f.big ? ' big' : '');
      f.el.textContent = f.text;
      floaterLayer.appendChild(f.el);
    }
    f.el.style.display = 'block';
    f.el.style.left = `${(nx * 0.5 + 0.5) * innerWidth}px`;
    f.el.style.top = `${(0.5 - ny * 0.5) * innerHeight}px`;
    f.el.style.opacity = String(1 - f.t / 0.85);
  }
}

// Ambient particle life: embers at lit lanterns, fireflies at night,
// rain in a storm, petals in Mothwood.
function ambientParticles(dt) {
  const p = state.player;
  for (const l of state.lanterns) {
    if (l.lit && Math.random() < dt * 7 && dist2d(p.x, p.z, l.x, l.z) < 90) {
      particles.spawn(l.x, heightAt(l.x, l.z) + 3.7, l.z,
        { color: [1, 0.72, 0.3], vy: 1.5, spread: 0.35, ttl: 1.7, size: 0.75, gravity: 0.35 });
    }
  }
  if (sky.isNight && Math.random() < dt * 16) {
    const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 30;
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    particles.spawn(x, heightAt(x, z) + 1 + Math.random() * 2.4, z,
      { color: [0.75, 1, 0.55], vy: 0.15, spread: 0.5, ttl: 2.6, size: 0.55, gravity: 0 });
  }
  if (sky.weather > 0.25) {
    const n = Math.floor(sky.weather * 26);
    for (let i = 0; i < n; i++) {
      particles.spawn(p.x + (Math.random() - 0.5) * 70, p.y + 24, p.z + (Math.random() - 0.5) * 70,
        { color: [0.75, 0.85, 1], vy: -26, vx: 4, spread: 0.2, ttl: 1.1, size: 0.42, gravity: -6, drag: 0 });
    }
  }
  if (dist2d(p.x, p.z, 0, 108) < 78 && Math.random() < dt * 8) {
    // Blossom petals and gold pollen drift over the village road.
    particles.spawn(p.x + (Math.random() - 0.5) * 36, p.y + 2.5 + Math.random() * 4, p.z + (Math.random() - 0.5) * 36,
      { color: Math.random() < 0.55 ? [0.98, 0.72, 0.82] : [1, 0.85, 0.45],
        vy: -0.55, vx: 0.7, spread: 0.5, ttl: 3.6, size: 0.55, gravity: -0.2 });
  }
  if (dist2d(p.x, p.z, -138, -28) < 60 && Math.random() < dt * 9) {
    particles.spawn(p.x + (Math.random() - 0.5) * 44, p.y + 7, p.z + (Math.random() - 0.5) * 44,
      { color: [0.98, 0.72, 0.82], vy: -0.7, spread: 0.8, ttl: 3.4, size: 0.6, gravity: -0.25 });
  }
  // Storm clears in daylight -> rainbow for ~40 s, once per storm.
  if (prevWeather > 0.35 && sky.weather <= 0.35 && sky.weatherTarget === 0 && !sky.isNight && rainbowT <= 0) {
    rainbowT = 42;
    toast('🌈 Rainbow over Emberfall', 'The island dries its eyes');
    audio.quest();
  }
  prevWeather = sky.weather;
  if (sky.isNight && Math.random() < dt * 0.22) {
    // Shooting star streaking over the island.
    const sx = p.x + (Math.random() - 0.5) * 160, sz = p.z - 90 - Math.random() * 60;
    for (let i = 0; i < 9; i++) {
      particles.spawn(sx - i * 2.4, 74 - i * 1.5, sz,
        { color: [0.9, 0.95, 1], vx: 26, vy: -7, spread: 0.12, ttl: 0.85, size: 0.85 - i * 0.06, gravity: 0, drag: 0 });
    }
  }
  const vc = landmark('volcano');
  if (Math.random() < dt * 10 && dist2d(p.x, p.z, vc.x, vc.z) < 190) {
    particles.spawn(vc.x + (Math.random() - 0.5) * 8, heightAt(vc.x, vc.z) + 3, vc.z + (Math.random() - 0.5) * 8,
      { color: [0.45, 0.42, 0.42], vy: 4.2, vx: 1.6, spread: 0.7, ttl: 4.5, size: 2.6, gravity: 0.5 });
  }
}

// ---- Main loop ----
let lastTs = 0;
let hudTimer = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  // Clamp both ways: the first rAF timestamp can predate script start
  // after the heavy world build, which would make dt negative. The cap
  // is 0.34 s (not 0.1): on a slow device the game now keeps real time
  // via substeps instead of dropping into slow motion, while a long
  // tab-switch hitch still cannot teleport the hero.
  const dt = lastTs ? clamp((ts - lastTs) / 1000, 0, 0.34) : 0.016;
  lastTs = ts;
  // Hitstop: the combo finisher freezes the world for a beat.
  let simDt = dt;
  if (hitstop > 0) { hitstop -= dt; simDt = dt * 0.12; }
  state.time += dt;
  const playing = state.mode === 'play' || state.mode === 'dialogue' || state.mode === 'ending';
  if (state.mode === 'title') {
    // Slow cinematic orbit behind the title card.
    const t = state.time * 0.04;
    state.player.x = Math.sin(t) * 72;
    state.player.z = 72 + Math.cos(t) * 46;
    state.player.y = Math.max(heightAt(state.player.x, state.player.z), 1);
    state.player.heading = t + Math.PI / 2;
    state.camera.yaw = t + 2.4;
    state.camera.pitch = 0.27;
    state.camera.dist = 33;
    sky.time = 0.62 + Math.sin(state.time * 0.01) * 0.03;
  }
  // Damp the camera before moving the hero, so camera-relative input
  // uses exactly the yaw rendered this frame (no one-frame lag).
  updateCamera(dt);
  if (playing) {
    if (!shotMode) sky.update(dt); // screenshot staging stays deterministic
    // Substep at up to 60 Hz so slow frames still move at full speed
    // without tunnelling, and integration is frame-rate independent.
    const steps = Math.min(21, Math.max(1, Math.ceil(simDt / (1 / 60))));
    for (let i = 0; i < steps; i++) {
      // In screenshot staging the hero and sprites hold their pose.
      if (state.mode === 'play' && !shotMode) updatePlayer(simDt / steps);
      updateNpcs(simDt / steps);
      if (!shotMode) updateSprites(simDt / steps);
    }
    ambientParticles(dt);
    audio.updateMusic(sky.isNight);
    const it = state.mode === 'play' ? nearestInteractable() : null;
    const prompt = $('prompt');
    if (it) { prompt.textContent = it.label; prompt.classList.remove('hidden'); }
    else prompt.classList.add('hidden');
    hudTimer -= dt;
    if (hudTimer <= 0) {
      hudTimer = 0.18;
      refreshHud();
      checkDiscovery();
      drawMap($('minimap'), state, { follow: true });
    }
  }
  // Touch controls only while they can be used (not over title/pause).
  const touchUi = state.mode === 'play' || state.mode === 'dialogue' || state.mode === 'map';
  if (document.body.classList.contains('touch-ui') !== touchUi) {
    document.body.classList.toggle('touch-ui', touchUi);
  }
  rainbowT = Math.max(0, rainbowT - dt);
  particles.update(simDt);
  render(dt);
}
// Debug/testing handle (also handy for curious players in devtools).
window.__ember = { state, boat, sprites, npcs, sky, heightAt, keys, attack, interact, achievements, boss, pony, companion, projectiles, shockwaves, islandEvent, gainXp, emberNova, whirlArc, useTonic, useTransferCrystal, checkErrands, ERRANDS, damageSprite,
  get rainbowT() { return rainbowT; }, set rainbowT(v) { rainbowT = v; },
  get touchStick() { return touchStick; }, get touchCam() { return touchCam; } };
if (shotMode) stageShot(shotMode);
else refreshQuest();
requestAnimationFrame(frame);
