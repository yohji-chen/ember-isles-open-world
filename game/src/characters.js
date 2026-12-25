// Animated characters built from boxes each frame: the hero with a lantern
// staff, villagers, wandering ember sprites, gulls and the sail boat.
import { hexColor, shadeColor } from './math.js';

const SKIN = hexColor('#f0c297');
const HAIR = hexColor('#5a3a22');

function limb(b, x, y, z, heading, swing, len, thick, color, side) {
  const px = x + Math.cos(heading) * side;
  const pz = z - Math.sin(heading) * side;
  const cx = px + Math.sin(heading) * Math.sin(swing) * len * 0.42;
  const cy = y - Math.cos(swing) * len * 0.5;
  const cz = pz + Math.cos(heading) * Math.sin(swing) * len * 0.42;
  b.box(cx, cy, cz, thick, len, thick, color, { ry: heading, rx: swing });
  // Rounded joint at the shoulder/hip so limbs grow out of the body.
  b.sphere(px, y - 0.04, pz, thick * 0.62, color, { rings: 5, segments: 8 });
  return [px + Math.sin(heading) * Math.sin(swing) * len * 0.84,
    y - Math.cos(swing) * len, pz + Math.cos(heading) * Math.sin(swing) * len * 0.84];
}

export function drawPerson(b, x, y, z, heading, opts = {}) {
  const t = opts.time || 0;
  const speed = opts.speed || 0;
  // Walk phase is integrated by the caller (phase += dt * strideRate) so
  // speeding up or slowing down never makes the legs jump: sin(t*freq)
  // would teleport the pose whenever speed, and so freq, changes.
  const phase = opts.phase !== undefined ? opts.phase : t * (4 + speed * 1.5);
  const walkAmp = Math.min(1, speed / 5);
  const walk = opts.riding ? 0.85 : Math.sin(phase) * walkAmp * 0.75;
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
  b.disc(x, y + 0.06, z, 0.72 * scale, hexColor('#2c4426'), 14);
  const legL = limb(b, x, baseY + 0.98 * scale, z, heading, walk, 0.95 * scale, 0.3 * scale, trousers, -0.23 * scale);
  const legR = limb(b, x, baseY + 0.98 * scale, z, heading, -walk, 0.95 * scale, 0.3 * scale, trousers, 0.23 * scale);
  // Boots with a toe cap pointing along heading.
  for (const [ex, ey, ez] of [legL, legR]) {
    b.box(ex + Math.sin(heading) * 0.1 * scale, Math.max(ey, y + 0.1 * scale), ez + Math.cos(heading) * 0.1 * scale,
      0.32 * scale, 0.2 * scale, 0.52 * scale, hexColor('#4a3421'), { ry: heading });
  }
  if (opts.hero) {
    // Ember-red scarf ring + twin cloak tails: the hero must read
    // against green hills, and cloth should flutter, not slab.
    const scarf = hexColor('#d94f2e');
    b.cylinder(x, baseY + 1.86 * scale, z, 0.4 * scale, 0.46 * scale, 0.3 * scale,
      scarf, 10, { emissive: 0.12 });
    const sway = Math.sin(t * 3.2) * 0.12 * Math.min(1, speed / 6 + 0.3)
      + (opts.attack ? Math.sin(ap * Math.PI) * 0.85 : 0);
    for (const side of [-1, 1]) {
      const tailSway = sway + Math.sin(t * 4.1 + side * 1.7) * 0.07;
      b.frustum(
        x - Math.sin(upper) * 0.4 * scale + Math.cos(upper) * side * 0.25 * scale,
        baseY + 1.24 * scale,
        z - Math.cos(upper) * 0.4 * scale - Math.sin(upper) * side * 0.25 * scale,
        0.3 * scale, 0.09, 0.17 * scale, 0.12, 1.32 * scale,
        shadeColor(scarf, side < 0 ? 0.76 : 0.86),
        { ry: upper, rx: 0.38 + tailSway, rz: twist * 0.7 + side * 0.18 });
    }
    // Scarf tail over one shoulder.
    b.frustum(x + Math.cos(upper) * 0.34 * scale - Math.sin(upper) * 0.18 * scale,
      baseY + 1.62 * scale,
      z - Math.sin(upper) * 0.34 * scale - Math.cos(upper) * 0.18 * scale,
      0.2 * scale, 0.08, 0.26 * scale, 0.1, 0.62 * scale, shadeColor(scarf, 1.05),
      { ry: upper, rx: 0.3 + sway * 0.7 });
  }
  // Tapered torso (broad shoulders, narrow waist), belt + gold buckle,
  // diagonal satchel strap and a little pouch at the hip.
  b.frustum(x, baseY + 1.44 * scale, z, 0.66 * scale, 0.42 * scale,
    0.84 * scale, 0.5 * scale, 1.02 * scale, tunic, { ry: upper, rx: lean });
  b.cylinder(x, baseY + 0.98 * scale, z, 0.4 * scale, 0.42 * scale, 0.2 * scale,
    hexColor('#6b4a2f'), 10);
  b.box(x + Math.sin(upper) * 0.4 * scale, baseY + 1.08 * scale,
    z + Math.cos(upper) * 0.4 * scale, 0.2 * scale, 0.16 * scale, 0.08,
    hexColor('#ffd23c'), { ry: upper, emissive: 0.35 });
  b.box(x + Math.sin(upper) * 0.3 * scale, baseY + 1.5 * scale,
    z + Math.cos(upper) * 0.3 * scale, 0.16 * scale, 0.95 * scale, 0.07,
    hexColor('#6b4a2f'), { ry: upper, rz: 0.62 });
  b.box(x - Math.cos(upper) * 0.46 * scale, baseY + 1.02 * scale,
    z + Math.sin(upper) * 0.46 * scale, 0.34 * scale, 0.4 * scale, 0.24 * scale,
    hexColor('#8a5a33'), { ry: upper });
  const armSwing = !opts.attack ? -walk * 0.8
    : combo === 2 ? -2.9 + ap * 3.9 : -2.2 + ap * 3.2;
  const handL = limb(b, x, baseY + 1.84 * scale, z, upper, armSwing, 0.85 * scale, 0.25 * scale, shadeColor(tunic, 0.92), -0.52 * scale);
  const staffSwing = opts.attack ? -0.55 - Math.sin(ap * Math.PI) * 0.9
    : opts.holdingStaff ? -0.55 : walk * 0.8;
  const handR = limb(b, x, baseY + 1.84 * scale, z, upper, staffSwing,
    0.85 * scale, 0.25 * scale, shadeColor(tunic, 0.92), 0.52 * scale);
  for (const [hx2, hy2, hz2] of [handL, handR]) {
    b.sphere(hx2, hy2, hz2, 0.15 * scale, SKIN, { rings: 5, segments: 8 });
  }
  // Neck, round head, hair cap with fringe, ears, blush, sparkle eyes.
  const hy = baseY + 2.3 * scale;
  const headHeading = heading + twist * 0.55;
  b.cylinder(x, baseY + 1.92 * scale, z, 0.17 * scale, 0.19 * scale, 0.3 * scale, SKIN, 8);
  b.sphere(x, hy, z, 0.36 * scale, SKIN,
    { rings: 7, segments: 11, scaleY: 1.08, ry: headHeading });
  const hairCol = opts.hair || HAIR;
  b.sphere(x - Math.sin(headHeading) * 0.07 * scale, hy + 0.13 * scale,
    z - Math.cos(headHeading) * 0.07 * scale, 0.385 * scale, hairCol,
    { rings: 7, segments: 11, scaleY: 0.92, ry: headHeading });
  // Fringe tufts + side locks so the hairline is not a helmet rim.
  for (const side of [-1, 0, 1]) {
    b.sphere(x + Math.sin(headHeading) * 0.27 * scale + Math.cos(headHeading) * side * 0.19 * scale,
      hy + 0.24 * scale,
      z + Math.cos(headHeading) * 0.27 * scale - Math.sin(headHeading) * side * 0.19 * scale,
      0.15 * scale, hairCol, { rings: 5, segments: 8, scaleY: 1.25 });
  }
  for (const side of [-1, 1]) {
    b.sphere(x + Math.cos(headHeading) * side * 0.35 * scale, hy - 0.02 * scale,
      z - Math.sin(headHeading) * side * 0.35 * scale, 0.11 * scale, SKIN,
      { rings: 4, segments: 7 });
    b.frustum(x + Math.cos(headHeading) * side * 0.33 * scale
        - Math.sin(headHeading) * 0.1 * scale, hy - 0.18 * scale,
      z - Math.sin(headHeading) * side * 0.33 * scale
        - Math.cos(headHeading) * 0.1 * scale,
      0.13 * scale, 0.13 * scale, 0.2 * scale, 0.2 * scale, 0.55 * scale, hairCol,
      { ry: headHeading });
  }
  const fx = Math.sin(headHeading), fz = Math.cos(headHeading);
  for (const side of [-1, 1]) {
    const ex = x + fx * 0.325 * scale + Math.cos(headHeading) * side * 0.145 * scale;
    const ez = z + fz * 0.325 * scale - Math.sin(headHeading) * side * 0.145 * scale;
    b.sphere(ex, hy + 0.03 * scale, ez, 0.062 * scale, hexColor('#26303a'),
      { rings: 5, segments: 8, scaleY: 1.45, scaleX: 0.8, ry: headHeading });
    b.sphere(ex + fx * 0.035 * scale, hy + 0.075 * scale, ez + fz * 0.035 * scale,
      0.022 * scale, hexColor('#ffffff'), { rings: 4, segments: 6, emissive: 0.7 });
    b.sphere(x + fx * 0.29 * scale + Math.cos(headHeading) * side * 0.25 * scale,
      hy - 0.13 * scale,
      z + fz * 0.29 * scale - Math.sin(headHeading) * side * 0.25 * scale,
      0.075 * scale, hexColor('#f2a08c'),
      { rings: 4, segments: 7, scaleY: 0.6, emissive: 0.18 });
  }
  b.sphere(x + fx * 0.34 * scale, hy - 0.17 * scale, z + fz * 0.34 * scale,
    0.045 * scale, hexColor('#b96a52'), { rings: 4, segments: 7, scaleY: 0.55 });
  if (hat === 'straw') {
    b.cylinder(x, hy + 0.34 * scale, z, 0.74 * scale, 0.8 * scale, 0.09, hexColor('#e8c25e'), 14);
    b.sphere(x, hy + 0.36 * scale, z, 0.42 * scale, hexColor('#dcb44e'),
      { rings: 6, segments: 10, scaleY: 0.72 });
    b.cylinder(x, hy + 0.36 * scale, z, 0.44 * scale, 0.46 * scale, 0.14,
      hexColor('#c2503c'), 12, { cap: false });
  } else if (hat === 'hood') {
    b.cone(x - fx * 0.08 * scale, hy + 0.16 * scale, z - fz * 0.08 * scale,
      0.52 * scale, 0.95 * scale, tunic, 10, { rx: -0.22 });
    b.cylinder(x, hy + 0.22 * scale, z, 0.42 * scale, 0.46 * scale, 0.22 * scale,
      shadeColor(tunic, 1.12), 11, { cap: false });
  } else if (hat === 'cap') {
    b.sphere(x, hy + 0.3 * scale, z, 0.4 * scale, hexColor('#c93b30'),
      { rings: 6, segments: 10, scaleY: 0.68 });
    b.frustum(x + fx * 0.5 * scale, hy + 0.3 * scale, z + fz * 0.5 * scale,
      0.52 * scale, 0.46 * scale, 0.4 * scale, 0.3 * scale, 0.07,
      hexColor('#a52e26'), { ry: heading });
    b.sphere(x, hy + 0.58 * scale, z, 0.09 * scale, hexColor('#ffd23c'),
      { rings: 4, segments: 7 });
  }
  if (opts.holdingStaff) {
    const hx = x + Math.cos(heading) * 0.58 * scale + Math.sin(heading) * 0.34 * scale;
    const hz = z - Math.sin(heading) * 0.58 * scale + Math.cos(heading) * 0.34 * scale;
    b.cylinder(hx, baseY + 0.2, hz, 0.05, 0.075, 2.55 * scale, hexColor('#6b4a2f'), 7);
    b.cylinder(hx, baseY + 1.5 * scale, hz, 0.085, 0.085, 0.16, hexColor('#d99a3d'), 8,
      { emissive: 0.3 });
    // Caged lantern head: glowing orb, corner posts, pagoda cap, ring.
    b.sphere(hx, baseY + 2.82 * scale, hz, 0.24, hexColor('#ffd97a'),
      { rings: 6, segments: 10, emissive: 1.35, scaleY: 1.18 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.box(hx + sx * 0.22, baseY + 2.82 * scale, hz + sz * 0.22, 0.06, 0.62, 0.06,
        hexColor('#2e7d7b'));
    }
    b.box(hx, baseY + 2.46 * scale, hz, 0.62, 0.1, 0.62, hexColor('#2e7d7b'));
    b.cone(hx, baseY + 3.14 * scale, hz, 0.44, 0.38, hexColor('#2e7d7b'), 8);
    b.sphere(hx, baseY + 3.66 * scale, hz, 0.1, hexColor('#ffd23c'),
      { rings: 4, segments: 7, emissive: 0.6 });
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
    // Tapered blade with a bright fuller line and a round guard.
    b.frustum(hx, baseY + 1.35 * scale, hz, 0.2, 0.09, 0.05, 0.04, blen, blade,
      { ry: upper + sweep, rx: tilt, emissive: opts.attack ? 0.85 : 0.18 });
    b.box(hx, baseY + 0.72 * scale, hz, 0.36, 0.1, 0.26, hexColor('#d99a3d'),
      { ry: upper + sweep, rx: tilt, emissive: 0.25 });
    b.cylinder(hx, baseY + 0.55 * scale, hz, 0.06, 0.06, 0.34, hexColor('#5b3d24'), 7,
      { ry: upper + sweep, rx: tilt });
  }
}

export function drawEmberSprite(b, x, y, z, heading, time, hurt, opts = {}) {
  // Kinds read at a glance: orange chasers, teal spitters that keep
  // their distance and lob embers, magenta dashers that telegraph and
  // lunge, violet crowned elites, and the huge horned Ashen Warden.
  const elite = !!opts.elite;
  const kind = opts.kind || (elite ? 'elite' : 'chaser');
  const sc = kind === 'boss' ? 2.7 : elite ? 1.55 : kind === 'dasher' ? 0.9 : 1;
  const hover = Math.sin(time * 3.1 + x) * 0.28 * sc;
  const body = hurt ? hexColor('#ffffff')
    : kind === 'boss' ? hexColor('#3a2438')
    : elite ? hexColor('#6e2a8c')
    : kind === 'spitter' ? hexColor('#1d7a72')
    : kind === 'dasher' ? hexColor('#a52e7a') : hexColor('#b93a0c');
  const flame = kind === 'boss' ? hexColor('#ff5a3c')
    : elite ? hexColor('#7fe3e0')
    : kind === 'spitter' ? hexColor('#aef2c8')
    : kind === 'dasher' ? hexColor('#ffd97a') : hexColor('#ffb03a');
  b.disc(x, y + 0.07, z, 0.62 * sc, hexColor('#2c4426'), 14);
  const squash = 1 + Math.sin(time * 5.2 + x) * 0.05;
  b.sphere(x, y + 1.12 * sc + hover, z, 0.78 * sc, body,
    { rings: 8, segments: 12, emissive: elite ? 0.55 : 0.42, scaleY: 1.12 * squash });
  // Belly glow core + layered three-tongue flame hair.
  b.sphere(x + Math.sin(heading) * 0.42 * sc, y + 0.92 * sc + hover,
    z + Math.cos(heading) * 0.42 * sc, 0.42 * sc, flame,
    { rings: 6, segments: 10, emissive: 0.85, scaleY: 1.15 });
  const flick = Math.sin(time * 11 + x * 2) * 0.09;
  b.cone(x, y + 1.66 * sc + hover, z, 0.52 * sc, 1.25 * sc, flame, 9,
    { emissive: 1.05, rz: flick });
  b.cone(x + Math.cos(heading) * 0.3 * sc, y + 1.58 * sc + hover,
    z - Math.sin(heading) * 0.3 * sc, 0.3 * sc, 0.85 * sc, shadeColor(flame, 1.12), 7,
    { emissive: 1.1, rz: 0.35 + flick });
  b.cone(x - Math.cos(heading) * 0.3 * sc, y + 1.58 * sc + hover,
    z + Math.sin(heading) * 0.3 * sc, 0.3 * sc, 0.8 * sc, shadeColor(flame, 0.92), 7,
    { emissive: 1.0, rz: -0.35 + flick });
  // Little flame tail underneath.
  b.cone(x, y + 0.62 * sc + hover, z, 0.34 * sc, 0.75 * sc, flame, 8,
    { emissive: 0.9, rx: Math.PI });
  const fx = Math.sin(heading), fz = Math.cos(heading);
  for (const side of [-1, 1]) {
    const ex = x + fx * 0.66 * sc + Math.cos(heading) * side * 0.29 * sc;
    const ez = z + fz * 0.66 * sc - Math.sin(heading) * side * 0.29 * sc;
    b.sphere(ex, y + 1.3 * sc + hover, ez, 0.13 * sc, hexColor('#fff6e8'),
      { rings: 5, segments: 8, scaleY: 1.35, emissive: 0.35 });
    b.sphere(ex + fx * 0.07 * sc, y + 1.3 * sc + hover, ez + fz * 0.07 * sc,
      0.075 * sc, elite || kind === 'boss' ? hexColor('#ff3b30') : hexColor('#3a1608'),
      { rings: 5, segments: 8, scaleY: 1.4, emissive: elite ? 0.9 : 0.1 });
    // Stubby arm nubs reaching forward.
    b.sphere(x + fx * 0.55 * sc + Math.cos(heading) * side * 0.72 * sc,
      y + 0.95 * sc + hover + Math.sin(time * 6 + side) * 0.08 * sc,
      z + fz * 0.55 * sc - Math.sin(heading) * side * 0.72 * sc, 0.2 * sc, body,
      { rings: 5, segments: 8, emissive: 0.4, scaleY: 0.85 });
    // Two-lobed ellipsoid wings instead of flat paddles.
    const flap = Math.sin(time * 14 + side) * 0.55;
    const wingCol = elite || kind === 'boss' ? hexColor('#c9a7eb') : hexColor('#ffd97a');
    b.sphere(x + Math.cos(heading) * side * 0.92 * sc,
      y + 1.32 * sc + hover + flap * 0.32 * sc,
      z - Math.sin(heading) * side * 0.92 * sc, 0.52 * sc, wingCol,
      { rings: 5, segments: 9, scaleX: 1.25, scaleY: 0.16, scaleZ: 0.62,
        ry: heading + side * flap * 0.35, emissive: 0.45 });
    b.sphere(x + Math.cos(heading) * side * 0.78 * sc - fx * 0.34 * sc,
      y + 1.08 * sc + hover + flap * 0.22 * sc,
      z - Math.sin(heading) * side * 0.78 * sc - fz * 0.34 * sc, 0.4 * sc,
      shadeColor(wingCol, 0.9),
      { rings: 5, segments: 9, scaleX: 1.1, scaleY: 0.15, scaleZ: 0.55,
        ry: heading + side * flap * 0.3, emissive: 0.4 });
  }
  // Angry brow ridge for elites/boss.
  if (elite || kind === 'boss') {
    b.box(x + fx * 0.68 * sc, y + 1.58 * sc + hover, z + fz * 0.68 * sc,
      0.85 * sc, 0.16 * sc, 0.2 * sc, shadeColor(body, 0.7), { ry: heading });
  }
  if (kind === 'boss') {
    // Curved horns, a molten core and shoulder spikes: a boss, not a sprite.
    for (const side of [-1, 1]) {
      b.cone(x + Math.cos(heading) * side * 1.55, y + 5.6 + hover, z - Math.sin(heading) * side * 1.55,
        0.42, 2.3, hexColor('#e8dcc4'), 6, { rz: side * 0.85, emissive: 0.25 });
      b.cone(x + Math.cos(heading) * side * 2.15, y + 3.4 + hover, z - Math.sin(heading) * side * 2.15,
        0.5, 1.7, hexColor('#6e2a8c'), 5, { rz: side * 1.1, emissive: 0.5 });
    }
    b.sphere(x + fx * 1.75, y + 2.9 + hover, z + fz * 1.75, 0.72,
      hexColor('#ffcf5e'), { rings: 6, segments: 10, emissive: 1.5 });
  }
  if (kind === 'spitter') {
    // A glowing throat sac: it is about to spit.
    b.sphere(x + fx * 0.72, y + 0.82 + hover, z + fz * 0.72, 0.34,
      hexColor('#aef2c8'), { rings: 5, segments: 8, emissive: 1.1 });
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
    b.sphere(x + side * 0.72, y + 0.12 + bob + Math.abs(flap) * 0.18, z - 0.08,
      0.62, hexColor('#f6c8dc'),
      { rings: 5, segments: 9, scaleX: 1.15, scaleY: 0.1, scaleZ: 0.72,
        ry: side * flap * 0.5, emissive: 0.55 });
    b.sphere(x + side * 0.5, y - 0.16 + bob + Math.abs(flap) * 0.1, z - 0.42,
      0.44, hexColor('#ffe9a8'),
      { rings: 5, segments: 9, scaleX: 1.05, scaleY: 0.1, scaleZ: 0.66,
        ry: side * flap * 0.4, emissive: 0.5 });
    b.sphere(x + side * 0.85, y + 0.2 + bob + Math.abs(flap) * 0.2, z - 0.05,
      0.16, hexColor('#ff9ec4'), { rings: 4, segments: 7, scaleY: 0.35, emissive: 0.7 });
  }
}

export function drawBoat(b, x, y, z, heading, time, sailUp) {
  const bob = Math.sin(time * 1.4) * 0.14;
  const roll = Math.sin(time * 1.1) * 0.045;
  const hull = hexColor('#9a5a36');
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const at = (along, up, side = 0) => [
    x + fx * along + Math.cos(heading) * side, y + up + bob,
    z + fz * along - Math.sin(heading) * side];
  // Hull from three tapered sections: narrow bow, broad waist, square
  // stern — a boat silhouette instead of a floating crate.
  const sections = [
    // [along, wBot, wTop, len, shade]
    [-2.55, 1.7, 2.35, 1.9, 0.94], [-0.7, 2.15, 2.75, 2.0, 1.0],
    [1.15, 1.95, 2.6, 1.9, 1.04], [2.75, 0.85, 1.55, 1.7, 1.1],
  ];
  for (const [along, wBot, wTop, len, shade] of sections) {
    const [hx, hy, hz] = at(along, 0.62);
    b.frustum(hx, hy, hz, wBot, len, wTop, len + 0.12, 1.25,
      shadeColor(hull, shade), { ry: heading, rz: roll });
  }
  // Bow prow curving up with a lantern.
  {
    const [hx, hy, hz] = at(3.85, 1.15);
    b.cone(hx, hy - 0.5, hz, 0.55, 1.7, shadeColor(hull, 1.12), 7,
      { ry: heading, rx: 0.7 });
    const [lx, ly, lz] = at(4.15, 1.95);
    b.sphere(lx, ly, lz, 0.24, hexColor('#ffd97a'),
      { rings: 5, segments: 8, emissive: 1.1, scaleY: 1.2 });
  }
  // Teal waterline stripe + gunwale rails following the hull taper.
  for (const [along, wTop, len] of sections.map(([a, , w, l]) => [a, w, l])) {
    const [hx, hy, hz] = at(along, 0.78);
    b.box(hx, hy, hz, wTop + 0.14, 0.3, len + 0.1, hexColor('#2e7d7b'),
      { ry: heading, rz: roll });
    const [dx, dy, dz] = at(along, 1.3);
    b.box(dx, dy, dz, wTop + 0.22, 0.16, len + 0.16, hexColor('#c98d54'),
      { ry: heading, rz: roll });
  }
  // Deck planks, crates and a barrel for cargo storytelling.
  for (let i = -2; i <= 2; i++) {
    const [dx, dy, dz] = at(i * 1.25, 1.42);
    b.box(dx, dy, dz, 2.15, 0.07, 0.16, hexColor('#8a5a33'), { ry: heading });
  }
  {
    const [cx, cy, cz] = at(-2.4, 1.85, 0.55);
    b.box(cx, cy, cz, 1.0, 1.0, 1.0, hexColor('#b07a45'), { ry: heading + 0.3 });
    const [bx, by, bz] = at(-2.5, 1.35, -0.75);
    b.cylinder(bx, by, bz, 0.42, 0.5, 1.05, hexColor('#6b4a2f'), 10);
    b.cylinder(bx, by + 0.75, bz, 0.52, 0.52, 0.12, hexColor('#3a3f46'), 10, { cap: false });
  }
  // Mast with crow's nest, boom, and a sail of three billowed panels.
  b.cylinder(x, y + 1.2 + bob, z, 0.1, 0.16, 6.6, hexColor('#6b4a2f'), 8);
  b.cylinder(x, y + 6.9 + bob, z, 0.55, 0.42, 0.55, hexColor('#8a5a33'), 9);
  if (sailUp) {
    const billow = Math.sin(time * 0.9) * 0.1;
    for (let panel = -1; panel <= 1; panel++) {
      const [sx, sy, sz] = at(-0.25 - Math.abs(panel) * 0.12, 4.55, panel * 1.18);
      b.box(sx, sy, sz, 1.24, 4.35 - Math.abs(panel) * 0.35, 0.09,
        panel === 0 ? hexColor('#fdf6e3') : hexColor('#f3e8cc'),
        { ry: heading + panel * (0.34 + billow), emissive: 0.55 });
    }
    const [ex, ey, ez] = at(-0.42, 4.55);
    b.sphere(ex, ey, ez, 0.62, hexColor('#c93b30'),
      { rings: 6, segments: 10, scaleX: 1, scaleY: 1, scaleZ: 0.22, ry: heading, emissive: 0.2 });
    const [bx2, by2, bz2] = at(-0.3, 2.42);
    b.cylinder(bx2 - Math.cos(heading) * 1.9, by2, bz2 + Math.sin(heading) * 1.9,
      0.07, 0.07, 3.9, hexColor('#6b4a2f'), 7, { rz: Math.PI / 2, ry: heading });
  }
  // Pennant flag streaming from the masthead.
  b.cone(x + Math.cos(heading) * 0.55, y + 7.75 + bob, z - Math.sin(heading) * 0.55,
    0.34, 1.25, hexColor('#2e7d7b'), 6,
    { rz: Math.PI / 2.15, ry: heading, emissive: 0.25 });
}

export function drawGull(b, x, y, z, heading, time) {
  const flap = Math.sin(time * 9 + x * 0.4) * 0.65;
  b.sphere(x, y, z, 0.34, hexColor('#ffffff'),
    { rings: 6, segments: 9, scaleX: 0.72, scaleY: 0.62, scaleZ: 1.5, ry: heading });
  b.sphere(x + Math.sin(heading) * 0.52, y + 0.12, z + Math.cos(heading) * 0.52,
    0.21, hexColor('#ffffff'), { rings: 5, segments: 8 });
  b.frustum(x - Math.sin(heading) * 0.62, y + 0.05, z - Math.cos(heading) * 0.62,
    0.42, 0.4, 0.16, 0.34, 0.08, hexColor('#dfe8ee'), { ry: heading });
  b.cone(x + Math.sin(heading) * 0.85, y + 0.05, z + Math.cos(heading) * 0.85,
    0.1, 0.42, hexColor('#f2a03c'), 5, { rx: Math.PI / 2 });
  for (const side of [-1, 1]) {
    b.sphere(x + Math.cos(heading) * side * 0.88, y + flap * 0.35,
      z - Math.sin(heading) * side * 0.88, 0.62, hexColor('#eef3f7'),
      { rings: 5, segments: 9, scaleX: 1.35, scaleY: 0.12, scaleZ: 0.48,
        ry: heading + side * flap * 0.4 });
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
  b.frustum(x, y + 0.45, z, 1.5, 1.5, 1.05, 1.05, 0.95, hexColor('#6f675e'));
  b.cylinder(x, y + 0.8, z, 0.34, 0.5, 1.9, hexColor('#8d857b'), 9);
  b.cylinder(x, y + 2.62, z, 0.92, 1.05, 0.34, hexColor('#9a9186'), 10);
  const flame = lit ? 1.35 + Math.sin(time * 7 + x) * 0.18 : 0.05;
  b.sphere(x, y + 3.62, z, 0.6, lit ? hexColor('#ffb03a') : hexColor('#8d857b'),
    { rings: 7, segments: 11, emissive: flame, scaleY: 1.15 });
  if (lit) {
    b.sphere(x, y + 3.62, z, 0.34, hexColor('#ffe9a8'),
      { rings: 6, segments: 9, emissive: 1.6, scaleY: 1.3 });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(x + Math.cos(a) * 0.72, y + 3.62, z + Math.sin(a) * 0.72,
      0.13, 1.5, 0.13, hexColor('#5b3d24'), { ry: -a });
  }
  b.cone(x, y + 4.38, z, 1.18, 0.9, hexColor('#2e7d7b'), 10);
  b.sphere(x, y + 5.38, z, 0.17, hexColor('#ffd23c'),
    { rings: 4, segments: 7, emissive: lit ? 0.8 : 0.1 });
}

// Cinder the ember pony: a chunky low-poly mount with a glowing mane.
export function drawPony(b, x, y, z, heading, time, speed = 0, phase = 0) {
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const px = Math.cos(heading), pz = -Math.sin(heading);
  const gallop = Math.min(1, speed / 14);
  const bob = Math.abs(Math.sin(phase)) * 0.22 * gallop + Math.sin(time * 2) * 0.03;
  const coat = hexColor('#8a5a3a'), dark = hexColor('#5b3a22');
  const at = (along, up, side = 0) => [
    x + fx * along + px * side, y + up + bob, z + fz * along + pz * side];
  b.disc(x, y + 0.06, z, 1.3, hexColor('#2c4426'), 14);
  // Barrel body + rounded rump and chest: an animal, not a crate.
  b.sphere(x, y + 1.78 + bob, z, 0.92, coat,
    { rings: 7, segments: 11, scaleX: 0.72, scaleY: 0.78, scaleZ: 1.55, ry: heading });
  {
    const [rx, ry2, rz] = at(-1.18, 1.82);
    b.sphere(rx, ry2, rz, 0.74, shadeColor(coat, 0.96),
      { rings: 6, segments: 10, scaleX: 0.82, scaleY: 0.92, scaleZ: 0.95, ry: heading });
    const [cx, cy, cz] = at(1.12, 1.8);
    b.sphere(cx, cy, cz, 0.7, shadeColor(coat, 1.04),
      { rings: 6, segments: 10, scaleX: 0.85, scaleY: 0.95, scaleZ: 0.9, ry: heading });
  }
  // Arched neck (angled tapered cylinder) into a long head + muzzle.
  {
    const [nx, ny, nz] = at(1.45, 1.95);
    b.cylinder(nx, ny, nz, 0.34, 0.52, 1.35, coat, 9, { ry: heading, rx: 0.72 });
    const [hx, hy, hz] = at(2.0, 2.62);
    b.sphere(hx, hy, hz, 0.46, coat,
      { rings: 6, segments: 10, scaleX: 0.78, scaleY: 0.9, scaleZ: 1.35, ry: heading });
    const [mx, my, mz] = at(2.52, 2.38);
    b.sphere(mx, my, mz, 0.34, hexColor('#a8744a'),
      { rings: 6, segments: 9, scaleX: 0.82, scaleY: 0.78, scaleZ: 1.15, ry: heading });
    for (const side of [-1, 1]) {
      const [ex, ey, ez] = at(2.78, 2.32, side * 0.17);
      b.sphere(ex, ey, ez, 0.075, hexColor('#3a2415'), { rings: 4, segments: 6 });
      const [gx, gy, gz] = at(2.18, 2.78, side * 0.34);
      b.sphere(gx, gy, gz, 0.1, hexColor('#26303a'),
        { rings: 5, segments: 8, scaleY: 1.2 });
      b.sphere(gx + fx * 0.05, gy + 0.045, gz + fz * 0.05, 0.035,
        hexColor('#ffffff'), { rings: 4, segments: 6, emissive: 0.6 });
      const [ax, ay, az] = at(1.72, 3.08, side * 0.26);
      b.cone(ax, ay, az, 0.15, 0.55, dark, 6, { rz: side * 0.22 });
      b.cone(ax, ay + 0.06, az, 0.08, 0.38, hexColor('#e8a7b8'), 5, { rz: side * 0.22 });
    }
    // Bridle band + cheek straps.
    const [bx, by, bz] = at(2.42, 2.48);
    b.cylinder(bx, by - 0.3, bz, 0.37, 0.37, 0.62, hexColor('#c2503c'), 10,
      { ry: heading, rx: 0.5, cap: false });
  }
  // Ember mane: overlapping flame tufts down the neck crest.
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const [mx, my, mz] = at(1.95 - t * 1.05, 3.12 - t * 0.78, 0.16);
    b.sphere(mx, my, mz, 0.3 - t * 0.05, hexColor(i % 2 ? '#ff8a3c' : '#ffb03a'),
      { rings: 5, segments: 8, scaleX: 0.55, scaleY: 1.25, scaleZ: 0.9,
        ry: heading, emissive: 0.75 });
  }
  // Three-segment flowing tail.
  for (let i = 0; i < 3; i++) {
    const [tx, ty, tz] = at(-1.78 - i * 0.22, 2.05 - i * 0.52);
    b.sphere(tx, ty, tz, 0.34 - i * 0.05, hexColor(i % 2 ? '#ffb03a' : '#ff8a3c'),
      { rings: 5, segments: 8, scaleX: 0.7, scaleY: 1.35, scaleZ: 0.85,
        ry: heading, emissive: 0.65 });
  }
  // Saddle blanket (tapered, draped), saddle, girth strap, stirrups.
  b.frustum(x, y + 2.3 + bob, z, 1.36, 1.3, 1.18, 1.12, 0.3,
    hexColor('#c2503c'), { ry: heading });
  b.frustum(x, y + 2.52 + bob, z, 0.95, 1.05, 0.8, 0.9, 0.26,
    hexColor('#6b4a2f'), { ry: heading });
  b.sphere(x + fx * 0.48, y + 2.68 + bob, z + fz * 0.48, 0.16,
    hexColor('#d99a3d'), { rings: 4, segments: 7, emissive: 0.3 });
  // Legs: tapered cylinders, fetlock + dark hoof, diagonal gallop pairs.
  const legPos = [[0.42, 0.95, 0], [-0.42, 0.95, Math.PI], [0.42, -0.95, Math.PI], [-0.42, -0.95, 0]];
  for (const [side, along, off] of legPos) {
    const swing = Math.sin(phase + off) * (0.22 + gallop * 0.72);
    const lift = Math.max(0, Math.cos(phase + off)) * gallop * 0.35;
    const [lx, ly, lz] = at(along + Math.sin(swing) * 0.5, 0.72 + lift, side);
    b.cylinder(lx, ly - 0.62, lz, 0.2, 0.14, 1.35, dark, 8,
      { ry: heading, rx: swing });
    b.sphere(lx + fx * Math.sin(swing) * 0.62, ly - 0.68, lz + fz * Math.sin(swing) * 0.62,
      0.17, hexColor('#3a2a1c'), { rings: 5, segments: 8, scaleY: 0.75 });
    const [kx, ky, kz] = at(along + Math.sin(swing) * 0.18, 1.32 + lift * 0.5, side);
    b.sphere(kx, ky, kz, 0.24, shadeColor(coat, 0.92), { rings: 5, segments: 8 });
  }
}

// Gatherable emberbloom: glowing orange blossoms on green stems.
export function drawHerb(b, x, y, z, time, phase = 0) {
  const sway = Math.sin(time * 2.1 + phase) * 0.08;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + phase;
    const ox = Math.cos(a) * 0.55, oz = Math.sin(a) * 0.55;
    b.cylinder(x + ox, y, z + oz, 0.05, 0.07, 1.05, hexColor('#2c6e3a'), 5);
    b.sphere(x + ox + sway, y + 1.18 + Math.sin(time * 3 + i) * 0.07, z + oz, 0.3,
      hexColor(i % 2 ? '#ffb03a' : '#ff7a4a'), { rings: 5, segments: 8, emissive: 0.95 });
    b.sphere(x + ox + sway, y + 1.3, z + oz, 0.14, hexColor('#ffe9a8'),
      { rings: 4, segments: 6, emissive: 1.2 });
  }
  b.disc(x, y + 0.07, z, 0.95, hexColor('#2c5a2e'), 10, 0.35);
}

// Star crystal cluster: cyan spikes humming with light.
export function drawCrystal(b, x, y, z, time, phase = 0) {
  const pulse = 0.75 + Math.sin(time * 2.6 + phase) * 0.25;
  const spikes = [[0, 0, 1.9, 0], [0.55, 0.3, 1.25, 0.4], [-0.5, -0.25, 1.05, -0.45], [0.15, -0.6, 0.8, 0.2]];
  for (const [ox, oz, h, tilt] of spikes) {
    b.cone(x + ox, y + h / 2, z + oz, 0.34, h, hexColor('#54d8e8'), 5,
      { rz: tilt, emissive: pulse });
  }
  b.disc(x, y + 0.07, z, 0.9, hexColor('#2c5a6a'), 10, 0.35);
}

// A village cookpot over a small fire.
export function drawCookpot(b, x, y, z, time) {
  b.disc(x, y + 0.06, z, 1.05, hexColor('#4a4038'), 12);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.sphere(x + Math.cos(a) * 0.85, y + 0.22, z + Math.sin(a) * 0.85, 0.3,
      hexColor('#8d857b'), { rings: 4, segments: 6 });
  }
  const flick = 1 + Math.sin(time * 11 + x) * 0.22;
  b.cone(x, y + 0.55, z, 0.5, 1.0 * flick, hexColor('#ff8a3c'), 7, { emissive: 1.2 });
  b.cone(x, y + 0.62, z, 0.3, 0.75 * flick, hexColor('#ffd97a'), 6, { emissive: 1.35 });
  b.sphere(x, y + 1.25, z, 0.78, hexColor('#3a3f46'), { rings: 6, segments: 10, scaleY: 0.82 });
  b.cylinder(x, y + 1.72, z, 0.62, 0.62, 0.12, hexColor('#e8763a'), 10, { emissive: 0.35 });
}
