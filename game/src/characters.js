// Animated characters built from boxes each frame: the hero with a lantern
// staff, villagers, wandering ember sprites, gulls and the sail boat.
import { hexColor, shadeColor } from './math.js';

const SKIN = hexColor('#f0c297');
const HAIR = hexColor('#5a3a22');

function limb(b, x, y, z, heading, swing, len, thick, color, side) {
  const px = x + Math.cos(heading) * side;
  const pz = z - Math.sin(heading) * side;
  b.box(px + Math.sin(heading) * Math.sin(swing) * len * 0.42,
    y - Math.cos(swing) * len * 0.5,
    pz + Math.cos(heading) * Math.sin(swing) * len * 0.42,
    thick, len, thick, color, { ry: heading, rx: swing });
}

export function drawPerson(b, x, y, z, heading, opts = {}) {
  const t = opts.time || 0;
  const speed = opts.speed || 0;
  // Walk phase is integrated by the caller (phase += dt * strideRate) so
  // speeding up or slowing down never makes the legs jump: sin(t*freq)
  // would teleport the pose whenever speed, and so freq, changes.
  const phase = opts.phase !== undefined ? opts.phase : t * (4 + speed * 1.5);
  const walkAmp = Math.min(1, speed / 5);
  const walk = Math.sin(phase) * walkAmp * 0.75;
  const bob = Math.abs(Math.sin(phase)) * 0.09 * walkAmp;
  const tunic = opts.tunic || hexColor('#2e7d7b');
  const trousers = opts.trousers || hexColor('#5b4632');
  const hat = opts.hat;
  const scale = opts.scale || 1;
  const baseY = y + bob * scale;
  // Combo pose: each swing twists the upper body a different way.
  // Step 0 sweeps left-to-right, step 1 answers right-to-left, step 2
  // is an overhead chop with a forward lean. ap eases out so the
  // strike snaps and the recovery settles.
  const combo = opts.combo || 0;
  const apRaw = opts.attack ? Math.min(1, Math.max(0, opts.attackT || 0)) : 0;
  const ap = 1 - Math.pow(1 - apRaw, 3);
  const twist = !opts.attack ? 0
    : combo === 0 ? -0.55 + ap * 1.15
    : combo === 1 ? 0.6 - ap * 1.2
    : Math.sin(ap * Math.PI) * 0.12;
  const lean = opts.attack && combo === 2 ? -0.18 + ap * 0.55 : 0;
  const upper = heading + twist;
  // Blob shadow anchors the character to the ground.
  b.disc(x, y + 0.06, z, 0.72 * scale, hexColor('#2c4426'), 12);
  limb(b, x, baseY + 0.95 * scale, z, heading, walk, 0.95 * scale, 0.3 * scale, trousers, -0.24 * scale);
  limb(b, x, baseY + 0.95 * scale, z, heading, -walk, 0.95 * scale, 0.3 * scale, trousers, 0.24 * scale);
  if (opts.hero) {
    // Ember-red scarf and cloak: the hero must read against green hills.
    const scarf = hexColor('#d94f2e');
    b.box(x, baseY + 1.94 * scale, z, 0.86 * scale, 0.34 * scale, 0.62 * scale, scarf, { ry: upper, emissive: 0.12 });
    const sway = Math.sin(t * 3.2) * 0.12 * Math.min(1, speed / 6 + 0.3)
      + (opts.attack ? Math.sin(ap * Math.PI) * 0.85 : 0);
    b.box(x - Math.sin(upper) * 0.42 * scale, baseY + 1.28 * scale, z - Math.cos(upper) * 0.42 * scale,
      0.8 * scale, 1.5 * scale, 0.14, shadeColor(scarf, 0.88), { ry: upper, rx: 0.16 + sway, rz: twist * 0.7 });
  }
  // Torso with a belt and a satchel strap.
  b.box(x, baseY + 1.42 * scale, z, 0.78 * scale, 1.0 * scale, 0.46 * scale, tunic, { ry: upper, rx: lean });
  b.box(x, baseY + 1.02 * scale, z, 0.82 * scale, 0.18 * scale, 0.5 * scale, hexColor('#6b4a2f'), { ry: upper });
  const armSwing = !opts.attack ? -walk * 0.8
    : combo === 2 ? -2.9 + ap * 3.9 : -2.2 + ap * 3.2;
  limb(b, x, baseY + 1.82 * scale, z, upper, armSwing, 0.85 * scale, 0.24 * scale, shadeColor(tunic, 0.92), -0.52 * scale);
  const staffSwing = opts.attack ? -0.55 - Math.sin(ap * Math.PI) * 0.9
    : opts.holdingStaff ? -0.55 : walk * 0.8;
  limb(b, x, baseY + 1.82 * scale, z, upper, staffSwing,
    0.85 * scale, 0.24 * scale, shadeColor(tunic, 0.92), 0.52 * scale);
  // Head, hair and a face that reads at screenshot distance.
  const hy = baseY + 2.28 * scale;
  b.box(x, hy, z, 0.62 * scale, 0.62 * scale, 0.58 * scale, SKIN, { ry: heading + twist * 0.55, rx: lean * 0.6 });
  b.box(x - Math.sin(heading) * 0.05, hy + 0.34 * scale, z - Math.cos(heading) * 0.05,
    0.68 * scale, 0.24 * scale, 0.64 * scale, opts.hair || HAIR, { ry: heading });
  const fx = Math.sin(heading), fz = Math.cos(heading);
  for (const side of [-1, 1]) {
    b.box(x + fx * 0.3 * scale + Math.cos(heading) * side * 0.16 * scale, hy + 0.04 * scale,
      z + fz * 0.3 * scale - Math.sin(heading) * side * 0.16 * scale,
      0.09 * scale, 0.13 * scale, 0.05, hexColor('#26303a'), { ry: heading });
  }
  if (hat === 'straw') {
    b.cylinder(x, hy + 0.42 * scale, z, 0.72 * scale, 0.78 * scale, 0.1, hexColor('#e8c25e'), 12);
    b.cylinder(x, hy + 0.5 * scale, z, 0.36 * scale, 0.42 * scale, 0.34 * scale, hexColor('#dcb44e'), 10);
  } else if (hat === 'hood') {
    b.cone(x, hy + 0.28 * scale, z, 0.55 * scale, 0.85 * scale, tunic, 8);
  } else if (hat === 'cap') {
    b.cylinder(x, hy + 0.4 * scale, z, 0.4 * scale, 0.44 * scale, 0.26 * scale, hexColor('#c93b30'), 10);
    b.box(x + fx * 0.48 * scale, hy + 0.36 * scale, z + fz * 0.48 * scale,
      0.5 * scale, 0.08, 0.42 * scale, hexColor('#a52e26'), { ry: heading });
  }
  if (opts.holdingStaff) {
    const hx = x + Math.cos(heading) * 0.58 * scale + fx * 0.34 * scale;
    const hz = z - Math.sin(heading) * 0.58 * scale + fz * 0.34 * scale;
    b.cylinder(hx, baseY + 0.25, hz, 0.055, 0.07, 2.5 * scale, hexColor('#6b4a2f'), 6);
    b.box(hx, baseY + 2.72 * scale, hz, 0.42, 0.52, 0.42, hexColor('#ffd97a'), { emissive: 1.25 });
    b.cone(hx, baseY + 2.98 * scale, hz, 0.4, 0.34, hexColor('#2e7d7b'), 4);
  }
  if (opts.sword) {
    const hx = x - Math.cos(upper) * 0.58 * scale + Math.sin(upper) * 0.4 * scale;
    const hz = z + Math.sin(upper) * 0.58 * scale + Math.cos(upper) * 0.4 * scale;
    // Step 0/1: horizontal sweeps in opposite directions (ry arc).
    // Step 2: overhead chop (rx arc), longer and ember-bright.
    const tilt = !opts.attack ? 0.5
      : combo === 2 ? -2.7 + ap * 4.1 : -1.55 + Math.sin(ap * Math.PI) * 0.35;
    const sweep = !opts.attack ? 0
      : combo === 0 ? 1.25 - ap * 2.5
      : combo === 1 ? -1.25 + ap * 2.5 : 0;
    const blade = !opts.attack ? hexColor('#cfd8e3')
      : [hexColor('#ffd97a'), hexColor('#7fe3e0'), hexColor('#ff7a3c')][combo];
    const blen = (combo === 2 && opts.attack ? 1.85 : 1.5) * scale;
    b.box(hx, baseY + 1.35 * scale, hz, 0.09, blen, 0.2, blade,
      { ry: upper + sweep, rx: tilt, emissive: opts.attack ? 0.85 : 0.18 });
    b.box(hx, baseY + 0.72 * scale, hz, 0.34, 0.1, 0.26, hexColor('#d99a3d'),
      { ry: upper + sweep, rx: tilt });
  }
}

export function drawEmberSprite(b, x, y, z, heading, time, hurt, opts = {}) {
  // Elite sprites are the violet crowned brutes nesting at the great
  // camps: bigger, tougher, and readable as a threat from far off.
  const elite = !!opts.elite;
  const sc = elite ? 1.55 : 1;
  const hover = Math.sin(time * 3.1 + x) * 0.28 * sc;
  const body = hurt ? hexColor('#ffffff') : elite ? hexColor('#6e2a8c') : hexColor('#b93a0c');
  const flame = elite ? hexColor('#7fe3e0') : hexColor('#ffb03a');
  b.disc(x, y + 0.07, z, 0.62 * sc, hexColor('#2c4426'), 12);
  b.sphere(x, y + 1.12 * sc + hover, z, 0.78 * sc, body, { rings: 6, segments: 10, emissive: elite ? 0.55 : 0.42, scaleY: 1.12 });
  b.cone(x, y + 1.72 * sc + hover, z, 0.5 * sc, 1.15 * sc, flame, 8, { emissive: 1.05 });
  const fx = Math.sin(heading), fz = Math.cos(heading);
  for (const side of [-1, 1]) {
    b.box(x + fx * 0.62 * sc + Math.cos(heading) * side * 0.28 * sc, y + 1.26 * sc + hover,
      z + fz * 0.62 * sc - Math.sin(heading) * side * 0.28 * sc, 0.15 * sc, 0.23 * sc, 0.08,
      elite ? hexColor('#ff3b30') : hexColor('#3a1608'), { ry: heading, emissive: elite ? 0.9 : 0 });
    const flap = Math.sin(time * 14 + side) * 0.55;
    b.box(x + Math.cos(heading) * side * 0.85 * sc, y + 1.25 * sc + hover + flap * 0.3 * sc,
      z - Math.sin(heading) * side * 0.85 * sc, 0.75 * sc, 0.08, 0.42 * sc,
      elite ? hexColor('#c9a7eb') : hexColor('#ffd97a'), { ry: heading, rz: side * (0.5 + flap * 0.4), emissive: 0.4 });
  }
  if (elite) {
    // A crooked gold crown, so "that one is different" needs no words.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + time * 0.4;
      b.cone(x + Math.cos(a) * 0.6, y + 3.05 + hover, z + Math.sin(a) * 0.6,
        0.17, 0.55, hexColor('#ffd23c'), 4, { emissive: 0.75 });
    }
  }
}

// A golden lantern-moth: tiny glowing body, broad soft wings, always
// fluttering around its anchor point.
export function drawGoldenMoth(b, x, y, z, time, phase = 0) {
  const flap = Math.sin(time * 16 + phase) * 0.85;
  const bob = Math.sin(time * 2.7 + phase) * 0.22;
  b.sphere(x, y + bob, z, 0.3, hexColor('#ffd97a'), { rings: 5, segments: 8, emissive: 1.25, scaleY: 1.25 });
  b.sphere(x, y + 0.34 + bob, z, 0.17, hexColor('#fff3c4'), { rings: 4, segments: 7, emissive: 1.1 });
  for (const side of [-1, 1]) {
    b.box(x + side * 0.72, y + 0.12 + bob + Math.abs(flap) * 0.18, z - 0.08,
      1.3, 0.06, 0.85, hexColor('#f6c8dc'), { rz: side * flap, emissive: 0.55 });
    b.box(x + side * 0.5, y - 0.16 + bob + Math.abs(flap) * 0.1, z - 0.42,
      0.8, 0.05, 0.55, hexColor('#ffe9a8'), { rz: side * flap * 0.8, emissive: 0.5 });
  }
}

export function drawBoat(b, x, y, z, heading, time, sailUp) {
  const bob = Math.sin(time * 1.4) * 0.14;
  const roll = Math.sin(time * 1.1) * 0.045;
  const hull = hexColor('#9a5a36');
  b.box(x, y + 0.55 + bob, z, 2.6, 1.1, 6.4, hull, { ry: heading, rz: roll });
  b.box(x + Math.sin(heading) * 3.6, y + 0.8 + bob, z + Math.cos(heading) * 3.6,
    1.7, 1.0, 1.9, shadeColor(hull, 1.08), { ry: heading + Math.PI / 4, rz: roll });
  b.box(x, y + 1.18 + bob, z, 2.9, 0.22, 6.7, hexColor('#c98d54'), { ry: heading, rz: roll });
  b.box(x, y + 0.62 + bob, z, 2.72, 0.34, 6.45, hexColor('#2e7d7b'), { ry: heading, rz: roll });
  b.box(x - Math.sin(heading) * 3.1, y + 0.75 + bob, z - Math.cos(heading) * 3.1,
    2.2, 1.15, 1.4, shadeColor(hull, 0.94), { ry: heading, rz: roll });
  b.cylinder(x, y + 1.1 + bob, z, 0.11, 0.14, 6.4, hexColor('#6b4a2f'), 7);
  if (sailUp) {
    const sx = x - Math.sin(heading) * 0.2, sz = z - Math.cos(heading) * 0.2;
    b.box(sx + Math.cos(heading) * 0.05, y + 4.5 + bob, sz - Math.sin(heading) * 0.05,
      3.6, 4.4, 0.1, hexColor('#fdf6e3'), { ry: heading + Math.PI / 2 + Math.sin(time * 0.9) * 0.08, emissive: 0.62 });
    b.box(sx, y + 4.5 + bob, sz, 1.15, 1.15, 0.14, hexColor('#c93b30'),
      { ry: heading + Math.PI / 2, emissive: 0.15 });
  }
  b.cone(x, y + 7.5 + bob, z, 0.5, 1.1, hexColor('#2e7d7b'), 4, { rz: Math.PI / 2.4 });
}

export function drawGull(b, x, y, z, heading, time) {
  const flap = Math.sin(time * 9 + x * 0.4) * 0.65;
  b.box(x, y, z, 0.34, 0.26, 0.95, hexColor('#ffffff'), { ry: heading });
  b.box(x + Math.sin(heading) * 0.55, y + 0.1, z + Math.cos(heading) * 0.55,
    0.3, 0.3, 0.34, hexColor('#ffffff'), { ry: heading });
  b.cone(x + Math.sin(heading) * 0.85, y + 0.05, z + Math.cos(heading) * 0.85,
    0.1, 0.42, hexColor('#f2a03c'), 5, { rx: Math.PI / 2 });
  for (const side of [-1, 1]) {
    b.box(x + Math.cos(heading) * side * 0.85, y + flap * 0.35, z - Math.sin(heading) * side * 0.85,
      1.55, 0.07, 0.5, hexColor('#eef3f7'), { ry: heading, rz: side * flap });
  }
}

export function drawStarShard(b, x, y, z, time) {
  const spin = time * 2.2;
  const bob = Math.sin(time * 2.6 + x) * 0.22;
  b.cone(x, y + 0.75 + bob, z, 0.42, 1.05, hexColor('#7fe3e0'), 5, { ry: spin, emissive: 0.95 });
  b.cone(x, y + 0.75 + bob, z, 0.42, 1.05, hexColor('#4fc9d8'), 5,
    { ry: spin, rx: Math.PI, emissive: 0.8 });
  b.disc(x, y + 0.08, z, 0.55, hexColor('#2c5a4a'), 10, 0.25);
}

export function drawLanternPost(b, x, y, z, lit, time) {
  b.cylinder(x, y, z, 0.3, 0.45, 2.6, hexColor('#6f675e'), 8);
  b.cylinder(x, y + 2.6, z, 0.85, 1.0, 0.35, hexColor('#9a9186'), 8);
  const flame = lit ? 1.35 + Math.sin(time * 7 + x) * 0.18 : 0.05;
  b.sphere(x, y + 3.55, z, 0.62, lit ? hexColor('#ffb03a') : hexColor('#8d857b'),
    { rings: 6, segments: 10, emissive: flame });
  b.cone(x, y + 4.25, z, 1.05, 0.8, hexColor('#2e7d7b'), 8);
}
