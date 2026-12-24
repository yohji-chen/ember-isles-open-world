// Ember Isles — Relight the Seven Lanterns.
// An original open-world adventure: explore Emberfall island on foot and
// by sail boat, help its people, fight ember sprites, gather star shards
// and relight the seven great lanterns. Everything is procedural and
// offline: terrain, buildings, characters, music and weather.
import { Renderer } from './renderer.js';
import { GeometryBuilder } from './geometry.js';
import { buildTerrain, heightAt, slopeAt, landmark, WATER_Y } from './world.js';
import { buildScenery } from './props.js';
import { drawPerson, drawEmberSprite, drawBoat, drawGull, drawStarShard, drawLanternPost } from './characters.js';
import { LANTERNS, SHARDS, NPCS, QUESTS } from './story.js';
import { Sky } from './sky.js';
import { Particles } from './particles.js';
import { GameAudio } from './audio.js';
import { drawMap } from './minimap.js';
import { clamp, lerp, angleLerp, dist2d, hexColor, mat4Perspective, mat4LookAt, mat4Multiply, composeMatrix } from './math.js';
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
  const rings = 26, segs = 64, R = 330;
  const cA = hexColor('#2b7fa8'), cB = hexColor('#358cb4');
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
    x: 0, z: 116, y: 0, vy: 0, heading: Math.PI, speed: 0,
    hearts: 5, maxHearts: 5, attackT: 0, hurtT: 0, gliding: false, onBoat: false,
  },
  camera: { yaw: Math.PI, pitch: 0.34, dist: 15 },
  lanterns: LANTERNS.map((l) => ({ ...l, lit: false })),
  shards: SHARDS.map((s) => ({ ...s })),
  questIndex: 0,
  questTarget: null,
  metMaren: false,
  kills: 0,
  startedAt: 0,
  dialogue: null,
};
const boat = { x: -14, z: 186, heading: 0, speed: 0 }; // bow toward open sea
const npcs = NPCS.map((n) => ({ ...n, heading: rng.range(0, 6.28), wanderT: rng.range(2, 6), tx: n.x, tz: n.z, speed: 0 }));
const sprites = [];
function spawnSprites() {
  const camps = [
    [-52, -78, 5], [-128, -30, 3], [18, -122, 4], [-112, -128, 3],
    [126, -104, 3], [150, 108, 3], [-120, 48, 2], [0, 78, 2], [84, 44, 2], [-88, 92, 2],
  ];
  for (const [cx, cz, n] of camps) {
    for (let i = 0; i < n; i++) {
      sprites.push({
        x: cx + rng.range(-9, 9), z: cz + rng.range(-9, 9),
        homeX: cx, homeZ: cz, hp: 3, heading: rng.range(0, 6.28),
        state: 'idle', t: rng.range(0, 3), hurtT: 0, attackCd: 0, alive: true, respawnT: 0,
      });
    }
  }
}
spawnSprites();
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
canvas.addEventListener('pointerdown', (e) => {
  dragging = true; mouseMoved = 0; lastMouse = [e.clientX, e.clientY];
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging || !lastMouse) return;
  const dx = e.clientX - lastMouse[0], dy = e.clientY - lastMouse[1];
  mouseMoved += Math.abs(dx) + Math.abs(dy);
  lastMouse = [e.clientX, e.clientY];
  state.camera.yaw -= dx * 0.0052;
  state.camera.pitch = clamp(state.camera.pitch + dy * 0.004, 0.06, 1.25);
});
canvas.addEventListener('pointerup', () => {
  dragging = false;
  if (state.mode === 'play' && mouseMoved < 6) attack();
});
canvas.addEventListener('wheel', (e) => {
  state.camera.dist = clamp(state.camera.dist + Math.sign(e.deltaY) * 2.2, 8, 34);
}, { passive: true });

// Touch: left half virtual stick, right half camera drag, tap to interact.
let touchStick = null, touchCam = null;
canvas.addEventListener('touchstart', (e) => {
  for (const t of e.changedTouches) {
    if (t.clientX < window.innerWidth / 2 && !touchStick) touchStick = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 };
    else if (!touchCam) touchCam = { id: t.identifier, x: t.clientX, y: t.clientY };
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (touchStick && t.identifier === touchStick.id) {
      touchStick.dx = clamp((t.clientX - touchStick.x) / 46, -1, 1);
      touchStick.dy = clamp((t.clientY - touchStick.y) / 46, -1, 1);
    }
    if (touchCam && t.identifier === touchCam.id) {
      state.camera.yaw -= (t.clientX - touchCam.x) * 0.008;
      state.camera.pitch = clamp(state.camera.pitch + (t.clientY - touchCam.y) * 0.006, 0.06, 1.25);
      touchCam.x = t.clientX; touchCam.y = t.clientY;
    }
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) {
    if (touchStick && t.identifier === touchStick.id) touchStick = null;
    if (touchCam && t.identifier === touchCam.id) touchCam = null;
  }
});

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
  if (state.questTarget) {
    const d = Math.round(dist2d(p.x, p.z, state.questTarget.x, state.questTarget.z));
    $('questDistance').textContent = d > 6 ? `◆ ${d} m to your objective` : '◆ You have arrived';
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
  strip.style.transform = `translateX(${170 - frac * segW - segW / 2}px)`;
}

// ---- Dialogue & interaction ----
function startDialogue(npc) {
  state.mode = 'dialogue';
  state.dialogue = { npc, line: 0 };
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
    if (d.npc.id === 'maren' && !state.metMaren) {
      state.metMaren = true;
      if (state.questIndex === 0) { state.questIndex = 1; refreshQuest(); audio.quest(); toast('Quest updated', 'Relight the Village Lantern'); }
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
  if (p.onBoat) return { kind: 'boat', label: 'E — Step ashore' };
  for (const l of state.lanterns) {
    if (!l.lit && dist2d(p.x, p.z, l.x, l.z) < 5.2) return { kind: 'lantern', lantern: l, label: `E — Relight the ${l.name}` };
  }
  for (const n of npcs) {
    if (dist2d(p.x, p.z, n.x, n.z) < 4.6) return { kind: 'npc', npc: n, label: `E — Talk to ${n.name}` };
  }
  if (dist2d(p.x, p.z, boat.x, boat.z) < 7) return { kind: 'boat', label: 'E — Sail the boat' };
  return null;
}
function interact() {
  const it = nearestInteractable();
  if (!it) return;
  const p = state.player;
  if (it.kind === 'npc') startDialogue(it.npc);
  else if (it.kind === 'boat') {
    p.onBoat = !p.onBoat;
    if (p.onBoat) {
      toast('Sailing', 'W/S sail · A/D steer · E step ashore'); audio.splash();
      state.camera.yaw = boat.heading;
    }
    else {
      // Step ashore toward the nearest land.
      let best = null;
      for (let a = 0; a < Math.PI * 2; a += 0.4) {
        const x = boat.x + Math.sin(a) * 6, z = boat.z + Math.cos(a) * 6;
        const h = heightAt(x, z);
        if (!best || h > best.h) best = { x, z, h };
      }
      p.x = best.x; p.z = best.z;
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
    advanceQuestForLantern(it.lantern.id);
    refreshHud();
    saveGame(true);
  }
}
function advanceQuestForLantern(id) {
  const order = ['village', 'windmill', 'forest', 'castle', 'volcano', 'snowpeak', 'lighthouse'];
  const idx = order.indexOf(id);
  if (state.questIndex === idx + 1) {
    state.questIndex++;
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
function attack() {
  const p = state.player;
  if (p.attackT > 0 || p.onBoat) return;
  p.attackT = 0.38;
  audio.swing();
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  for (const s of sprites) {
    if (!s.alive) continue;
    const d = dist2d(p.x, p.z, s.x, s.z);
    const dot = ((s.x - p.x) * fx + (s.z - p.z) * fz) / (d || 1);
    if (d < 3.6 && dot > 0.25) {
      s.hp--;
      s.hurtT = 0.25;
      s.x += fx * 2.4; s.z += fz * 2.4;
      particles.burst(s.x, heightAt(s.x, s.z) + 1.4, s.z, [1, 0.55, 0.2], 16, 3);
      audio.hit();
      if (s.hp <= 0) {
        s.alive = false; s.respawnT = 45; state.kills++;
        particles.burst(s.x, heightAt(s.x, s.z) + 1.4, s.z, [1, 0.75, 0.3], 42, 4.6);
        if (state.kills % 6 === 0 && p.hearts < p.maxHearts) {
          p.hearts++; toast('♥ Warmth restored', 'The lantern light mends you');
        }
      }
    }
  }
}
function jump() {
  const p = state.player;
  const ground = Math.max(heightAt(p.x, p.z), WATER_Y - 0.4);
  if (!p.onBoat && Math.abs(p.y - ground) < 0.25) {
    p.vy = 8.6;
    particles.burst(p.x, p.y + 0.3, p.z, [0.85, 0.8, 0.65], 8, 1.6);
  }
}
function hurtPlayer(fromX, fromZ) {
  const p = state.player;
  if (p.hurtT > 0) return;
  p.hurtT = 1.1;
  p.hearts -= 0.5;
  const a = Math.atan2(p.x - fromX, p.z - fromZ);
  p.x += Math.sin(a) * 2.2; p.z += Math.cos(a) * 2.2;
  $('hurtFlash').style.opacity = '1';
  setTimeout(() => { $('hurtFlash').style.opacity = '0'; }, 160);
  audio.hurt();
  refreshHud();
  if (p.hearts <= 0) {
    toast('The light flickers…', 'You wake in Lantern Village');
    p.x = 0; p.z = 108; p.hearts = p.maxHearts; p.onBoat = false;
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
  p.attackT = Math.max(0, p.attackT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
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
    boat.speed = lerp(boat.speed, thrust, Math.min(1, dt * 1.5));
    boat.heading += ix * dt * (0.55 + Math.abs(boat.speed) * 0.05) * (boat.speed < 0 ? -1 : 1);
    const nx = boat.x + Math.sin(boat.heading) * boat.speed * dt;
    const nz = boat.z + Math.cos(boat.heading) * boat.speed * dt;
    if (heightAt(nx, nz) < -0.9) { boat.x = nx; boat.z = nz; }
    else boat.speed *= 0.4;
    p.x = boat.x; p.z = boat.z; p.y = 1.35; p.heading = boat.heading;
    p.speed = Math.abs(boat.speed);
    if (Math.abs(boat.speed) > 2 && Math.random() < 0.5) {
      particles.spawn(boat.x - Math.sin(boat.heading) * 3, 0.25, boat.z - Math.cos(boat.heading) * 3,
        { color: [0.85, 0.95, 1], vy: 0.7, spread: 0.7, ttl: 0.9, size: 0.9, gravity: -1.6 });
    }
    return;
  }

  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const groundH = heightAt(p.x, p.z);
  const inWater = groundH < WATER_Y - 0.55;
  const maxSpeed = (sprint ? 13.5 : 8.2) * (inWater ? 0.45 : 1) * (slopeAt(p.x, p.z) > 0.85 ? 0.55 : 1);
  const camYaw = state.camera.yaw;
  const wx = Math.sin(camYaw) * iz + Math.cos(camYaw) * ix;
  const wz = Math.cos(camYaw) * iz - Math.sin(camYaw) * ix;
  const moving = mag > 0.08;
  if (moving) {
    const targetHeading = Math.atan2(wx, wz);
    p.heading = angleLerp(p.heading, targetHeading, Math.min(1, dt * 11));
  }
  p.speed = lerp(p.speed, moving ? maxSpeed * Math.min(1, mag) : 0, Math.min(1, dt * 7));
  let nx = p.x + Math.sin(p.heading) * p.speed * dt * (moving ? 1 : 0);
  let nz = p.z + Math.cos(p.heading) * p.speed * dt * (moving ? 1 : 0);
  // Steep rock faces block the direct line; the roads and passes do not.
  if (heightAt(nx, nz) - groundH > 2.6) { nx = p.x; nz = p.z; }
  [nx, nz] = collide(nx, nz, 0.75);
  p.x = nx; p.z = nz;
  const floor = Math.max(heightAt(p.x, p.z), WATER_Y - 0.55);
  const gliding = keys.has('Space') && p.vy < -1 && p.y > floor + 2.2;
  p.gliding = gliding;
  p.vy -= (gliding ? 5.5 : 24) * dt;
  p.y += p.vy * dt;
  if (p.y <= floor) {
    if (p.vy < -13) particles.burst(p.x, floor + 0.3, p.z, [0.85, 0.8, 0.65], 14, 2.2);
    p.y = floor; p.vy = 0;
  }
  if (moving && p.y <= floor + 0.1 && Math.random() < dt * (sprint ? 9 : 5)) {
    particles.spawn(p.x, p.y + 0.25, p.z, { color: [0.88, 0.82, 0.66], vy: 0.8, spread: 0.5, ttl: 0.55, size: 0.6 });
  }
  // Star shard pickup.
  for (const s of state.shards) {
    if (!s.taken && dist2d(p.x, p.z, s.x, s.z) < 2.4 && Math.abs(p.y - heightAt(s.x, s.z)) < 4) {
      s.taken = true;
      particles.burst(s.x, heightAt(s.x, s.z) + 1.6, s.z, [0.5, 0.95, 0.95], 30, 3.4);
      audio.pickup();
      const got = state.shards.filter((x) => x.taken).length;
      toast(`◆ Star shard ${got}/${state.shards.length}`, got === state.shards.length ? 'Every shard found — Emberfall sparkles!' : '');
      refreshHud();
    }
  }
}

function updateNpcs(dt) {
  for (const n of npcs) {
    n.wanderT -= dt;
    const dHome = dist2d(n.x, n.z, n.tx, n.tz);
    if (n.wanderT <= 0) {
      n.wanderT = rng.range(3, 8);
      n.tx = n.x + rng.range(-7, 7); n.tz = n.z + rng.range(-7, 7);
      const home = landmark(n.home);
      if (dist2d(n.tx, n.tz, home.x, home.z) > 26) { n.tx = home.x; n.tz = home.z; }
    }
    const p = state.player;
    if (dist2d(n.x, n.z, p.x, p.z) < 5) {
      n.heading = angleLerp(n.heading, Math.atan2(p.x - n.x, p.z - n.z), dt * 5);
      n.speed = lerp(n.speed, 0, dt * 6);
    } else if (dHome > 1.2) {
      n.heading = angleLerp(n.heading, Math.atan2(n.tx - n.x, n.tz - n.z), dt * 4);
      n.speed = lerp(n.speed, 2.1, dt * 4);
      n.x += Math.sin(n.heading) * n.speed * dt;
      n.z += Math.cos(n.heading) * n.speed * dt;
    } else n.speed = lerp(n.speed, 0, dt * 6);
  }
}

function updateSprites(dt) {
  const p = state.player;
  for (const s of sprites) {
    if (!s.alive) {
      s.respawnT -= dt;
      if (s.respawnT <= 0 && dist2d(p.x, p.z, s.homeX, s.homeZ) > 46) {
        s.alive = true; s.hp = 3; s.x = s.homeX; s.z = s.homeZ;
      }
      continue;
    }
    s.hurtT = Math.max(0, s.hurtT - dt);
    s.attackCd = Math.max(0, s.attackCd - dt);
    const d = dist2d(s.x, s.z, p.x, p.z);
    const nightBoost = sky.isNight ? 1.35 : 1;
    if (d < 26 && !p.onBoat) {
      s.heading = angleLerp(s.heading, Math.atan2(p.x - s.x, p.z - s.z), dt * 3.4);
      const speed = 4.6 * nightBoost;
      if (d > 2.1) { s.x += Math.sin(s.heading) * speed * dt; s.z += Math.cos(s.heading) * speed * dt; }
      else if (s.attackCd <= 0) {
        s.attackCd = 1.15;
        hurtPlayer(s.x, s.z);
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
}

// ---- Overlays, save, start ----
function openMap() {
  state.mode = 'map';
  $('mapOverlay').classList.remove('hidden');
  drawMap($('bigmap'), { ...state, questTarget: state.questTarget }, {});
}
function openPause() {
  state.mode = 'pause';
  $('pause').classList.remove('hidden');
  const got = state.shards.filter((s) => s.taken).length;
  $('pauseStats').innerHTML =
    `Lanterns relit: ${state.lanterns.filter((l) => l.lit).length}/7 · Star shards: ${got}/${state.shards.length}<br>` +
    `Ember sprites scattered: ${state.kills} · Quest: ${currentQuest().title}`;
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
  p.x = 0; p.z = 108; p.onBoat = false; p.hearts = p.maxHearts;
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
    if (typeof s.skyTime === 'number') sky.time = s.skyTime;
    return true;
  } catch { return false; }
}
function startGame(continueSave) {
  audio.start();
  if (continueSave) loadGame();
  else {
    sky.time = 0.38;
    // The title screen orbits the hero for show; a fresh journey always
    // begins on the harbor road south of the village, facing Maren.
    const p = state.player;
    p.x = -2; p.z = 124; p.y = heightAt(-2, 124); p.vy = 0;
    p.heading = Math.PI; p.speed = 0; p.hearts = p.maxHearts; p.onBoat = false;
    state.camera = { yaw: Math.PI, pitch: 0.3, dist: 15 };
  }
  if (continueSave) state.camera.yaw = state.player.heading;
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  state.mode = 'play';
  state.startedAt = state.time;
  refreshQuest();
  refreshHud();
  drawMap($('minimap'), state, { follow: true });
  toast('Ember Isles', currentQuest().text);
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
  if (name === 'cover') {
    // Hero large on the harbor road, village ahead, windmill and the
    // northern peaks on the horizon, lit village lantern beaming.
    sky.time = 0.63;
    state.lanterns[0].lit = true;
    state.questIndex = 2;
    p.x = -8; p.z = 136; p.heading = face(-30, 60);
    p.speed = 6;
    state.camera = { yaw: p.heading + 0.5, pitch: 0.16, dist: 15 };
    state.shards.slice(0, 5).forEach((s) => { s.taken = true; });
  } else if (name === 'ruins') {
    // Blue-hour combat at Emberkeep: hero mid-swing, ember sprites
    // closing in, broken towers and banners behind.
    sky.time = 0.79;
    state.lanterns.forEach((l, i) => { l.lit = i < 3; });
    state.questIndex = 4;
    p.x = 11; p.z = -99; p.heading = face(20, -134);
    p.attackT = 0.16;
    state.camera = { yaw: p.heading - 0.28, pitch: 0.15, dist: 19 };
    const spots = [[17, -107], [7, -108], [21, -103], [4, -101]];
    spots.forEach(([sx, sz], i) => {
      const s = sprites[i];
      s.alive = true; s.x = sx; s.z = sz;
      s.heading = Math.atan2(p.x - sx, p.z - sz);
    });
    state.shards.slice(0, 9).forEach((s) => { s.taken = true; });
  } else if (name === 'coast') {
    // Morning sail: boat big in the foreground, whole lighthouse and
    // curving coast ahead, wake trailing.
    sky.time = 0.44;
    state.lanterns.forEach((l, i) => { l.lit = i < 6; });
    state.questIndex = 7;
    p.onBoat = true;
    boat.x = 114; boat.z = 190; boat.heading = Math.atan2(168 - 114, 128 - 190);
    boat.speed = 6;
    p.x = boat.x; p.z = boat.z; p.heading = boat.heading; p.speed = 6;
    state.camera = { yaw: boat.heading - 0.42, pitch: 0.19, dist: 21 };
    state.shards.slice(0, 15).forEach((s) => { s.taken = true; });
    for (let i = 0; i < 30; i++) {
      const back = i * 0.55;
      particles.spawn(
        boat.x - Math.sin(boat.heading) * (3 + back) + (Math.random() - 0.5) * (1 + back * 0.16),
        0.3,
        boat.z - Math.cos(boat.heading) * (3 + back) + (Math.random() - 0.5) * (1 + back * 0.16),
        { color: [0.82, 0.93, 1], vy: 0.25, spread: 0.15, ttl: 1.9, size: 0.38, gravity: -0.4 });
    }
  } else if (name === 'peak') {
    // Summit vista at blue hour: lit Frostveil lantern beside the hero,
    // Mirror Lake and the whole island spread out below.
    sky.time = 0.75;
    state.lanterns.forEach((l) => { l.lit = true; });
    state.questIndex = 8;
    p.x = 120; p.z = -96; p.heading = face(84, 28);
    state.camera = { yaw: p.heading + 0.32, pitch: 0.15, dist: 14.5 };
    state.shards.slice(0, 19).forEach((s) => { s.taken = true; });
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
  refreshQuest();
  refreshHud();
  drawMap($('minimap'), state, { follow: true });
}

// ---- Rendering ----
function cameraPose() {
  const p = state.player;
  const { yaw, pitch, dist } = state.camera;
  const focus = [p.x, p.y + 2.6, p.z];
  let eye = [
    focus[0] - Math.sin(yaw) * Math.cos(pitch) * dist,
    focus[1] + Math.sin(pitch) * dist,
    focus[2] - Math.cos(yaw) * Math.cos(pitch) * dist,
  ];
  const floorY = Math.max(heightAt(eye[0], eye[2]) + 1.6, WATER_Y + 1.2);
  if (eye[1] < floorY) eye[1] = floorY;
  return { eye, focus };
}

function render() {
  renderer.resize();
  const palette = sky.palette();
  const sunDir = sky.sunDirection();
  const { eye, focus } = cameraPose();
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
      dyn.cone(q.x, qy + 9 + bob, q.z, 1.5, 3.4, hexColor('#ffd23c'), 4, { rx: Math.PI, emissive: 0.95 });
      dyn.sphere(q.x, qy + 13.4 + bob, q.z, 0.62, hexColor('#ffe9a8'), { rings: 6, segments: 10, emissive: 1.1 });
    }
  }
  for (const s of state.shards) {
    if (!s.taken) drawStarShard(dyn, s.x, heightAt(s.x, s.z), s.z, state.time);
  }
  for (const n of npcs) {
    drawPerson(dyn, n.x, heightAt(n.x, n.z), n.z, n.heading, {
      time: state.time + n.x, speed: n.speed,
      tunic: hexColor(n.tunic), hat: n.hat, hair: n.hair ? hexColor(n.hair) : undefined,
    });
    // Quest-style marker over Elder Maren until first talk.
    if (n.id === 'maren' && !state.metMaren) {
      const bob = Math.sin(state.time * 3) * 0.25;
      dyn.cone(n.x, heightAt(n.x, n.z) + 3.9 + bob, n.z, 0.42, 0.9, hexColor('#ffd23c'), 4,
        { rx: Math.PI, emissive: 0.9 });
    }
  }
  for (const s of sprites) {
    if (s.alive && dist2d(s.x, s.z, p.x, p.z) < 190) {
      drawEmberSprite(dyn, s.x, heightAt(s.x, s.z), s.z, s.heading, state.time, s.hurtT > 0);
    }
  }
  for (const g of gulls) {
    const a = g.a + state.time * g.speed;
    drawGull(dyn, g.cx + Math.cos(a) * g.r, g.h + Math.sin(state.time + g.r) * 1.6,
      g.cz + Math.sin(a) * g.r, a + Math.PI / 2, state.time);
  }
  drawPerson(dyn, p.x, p.y, p.z, p.heading, {
    time: state.time, speed: p.speed, holdingStaff: true, sword: true, hero: true, scale: 1.16,
    tunic: hexColor('#2e7d7b'), hat: 'hood',
    attack: p.attackT > 0, attackT: 1 - p.attackT / 0.38,
  });
  if (p.gliding) {
    // Lantern-glider canopy while holding Space in a fall.
    dyn.box(p.x, p.y + 3.4, p.z, 4.6, 0.14, 1.7, hexColor('#e8763a'), { ry: p.heading, emissive: 0.2 });
    dyn.box(p.x, p.y + 3.4, p.z, 1.4, 0.16, 1.9, hexColor('#fdf6e3'), { ry: p.heading });
  }
  renderer.drawDynamic(dyn);
  renderer.endLit();
  renderer.drawPoints(viewProj, particles.data, particles.fill());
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
  if (dist2d(p.x, p.z, -138, -28) < 60 && Math.random() < dt * 9) {
    particles.spawn(p.x + (Math.random() - 0.5) * 44, p.y + 7, p.z + (Math.random() - 0.5) * 44,
      { color: [0.98, 0.72, 0.82], vy: -0.7, spread: 0.8, ttl: 3.4, size: 0.6, gravity: -0.25 });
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
  // after the heavy world build, which would make dt negative.
  const dt = lastTs ? clamp((ts - lastTs) / 1000, 0, 0.1) : 0.016;
  lastTs = ts;
  state.time += dt;
  const playing = state.mode === 'play' || state.mode === 'dialogue' || state.mode === 'ending';
  if (state.mode === 'title') {
    // Slow cinematic orbit behind the title card.
    const t = state.time * 0.045;
    state.player.x = Math.sin(t) * 86;
    state.player.z = 66 + Math.cos(t) * 52;
    state.player.y = Math.max(heightAt(state.player.x, state.player.z), 1);
    state.player.heading = t + Math.PI / 2;
    state.camera.yaw = t + 2.4;
    state.camera.pitch = 0.34;
    state.camera.dist = 30;
    sky.time = 0.7 + Math.sin(state.time * 0.01) * 0.04;
  }
  if (playing) {
    sky.update(dt);
    // Substep so slow frames still move at full speed without tunnelling.
    const steps = Math.max(1, Math.ceil(dt / 0.033));
    for (let i = 0; i < steps; i++) {
      if (state.mode === 'play') updatePlayer(dt / steps);
      updateNpcs(dt / steps);
      updateSprites(dt / steps);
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
      drawMap($('minimap'), state, { follow: true });
    }
  }
  particles.update(dt);
  render();
}
// Debug/testing handle (also handy for curious players in devtools).
window.__ember = { state, boat, sprites, npcs, sky, heightAt };
if (shotMode) stageShot(shotMode);
else refreshQuest();
requestAnimationFrame(frame);
