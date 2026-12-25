// Buildings and scenery: village houses, lighthouse, windmill, castle
// ruins, harbor, farm, forest and every landmark the roads lead to.
// Static geometry is merged into a few builders; moving parts (windmill
// sails, lighthouse beam, boat) are returned separately for animation.
import { hexColor, shadeColor } from './math.js';
import { Rng } from './random.js';
import { GeometryBuilder } from './geometry.js';
import { heightAt, roadDistance, landmark, LANDMARKS } from './world.js';

const C = {
  plaster: hexColor('#f3e5c8'), plasterPink: hexColor('#f2d3b8'),
  timber: hexColor('#7a5230'), darkWood: hexColor('#5b3d24'),
  roofRed: hexColor('#c2503c'), roofTeal: hexColor('#2e7d7b'),
  roofPlum: hexColor('#7a4a72'), roofGold: hexColor('#d99a3d'),
  stone: hexColor('#9a9186'), stoneDark: hexColor('#6f675e'),
  white: hexColor('#faf6ec'), red: hexColor('#c93b30'),
  leaf: hexColor('#3f9142'), leafDark: hexColor('#2c6e3a'),
  pine: hexColor('#2e6b4f'), trunk: hexColor('#6b4a2f'),
  blossom: hexColor('#f2a7c3'), autumn: hexColor('#e08a3c'),
  wheat: hexColor('#e8c25e'), soil: hexColor('#7c5a38'),
  windowGlow: hexColor('#ffd97a'), door: hexColor('#8a5a33'),
  rock: hexColor('#8d857b'), crystal: hexColor('#7fe3e0'),
  ember: hexColor('#ff7a33'), lava: hexColor('#ff5a1f'),
  sail: hexColor('#fdf6e3'), hull: hexColor('#9a5a36'),
};

function house(b, x, z, ry, scale, wall, roof) {
  const y = heightAt(x, z);
  const w = 6.4 * scale, d = 5.4 * scale, h = 3.6 * scale;
  // Local frame: lx across the facade, lz out of the front door.
  const L = (lx, ly, lz) => [
    x + lx * Math.cos(ry) + lz * Math.sin(ry), y + ly,
    z - lx * Math.sin(ry) + lz * Math.cos(ry)];
  const boxAt = (lx, ly, lz, bw, bh, bd, color, opts = {}) => {
    const [wx, wy, wz] = L(lx, ly, lz);
    b.box(wx, wy, wz, bw, bh, bd, color, { ry, ...opts });
  };
  // Tapered stone footing + chamfered plaster walls.
  b.frustum(x, y + 0.4, z, w + 0.55, d + 0.55, w + 0.25, d + 0.25, 0.85, C.stone, { ry });
  b.box(x, y + h / 2 + 0.3, z, w, h, d, wall, { ry });
  // Half-timbered frame: corner posts, sill and top beams front/back,
  // diagonal braces — the facade stops being one flat slab.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    boxAt(sx * (w / 2 - 0.14), h / 2 + 0.3, sz * (d / 2 - 0.14),
      0.34 * scale, h, 0.34 * scale, C.timber);
  }
  for (const sz of [-1, 1]) {
    boxAt(0, 0.95 * scale, sz * (d / 2 + 0.05), w - 0.2, 0.3 * scale, 0.16, C.timber);
    boxAt(0, h + 0.12, sz * (d / 2 + 0.05), w - 0.2, 0.34 * scale, 0.16, C.timber);
    for (const sx of [-1, 1]) {
      boxAt(sx * w * 0.36, 1.75 * scale, sz * (d / 2 + 0.05),
        0.22 * scale, 1.7 * scale, 0.14, C.timber, { rz: sx * 0.6 });
    }
  }
  b.roof(x, y + h + 0.3, z, w + 1.15, 2.35 * scale, d + 1.15, roof, ry);
  // Arched plank door with frame, knob, stone step and a little porch.
  boxAt(0, 1.32 * scale, d / 2 + 0.1, 1.42 * scale, 2.75 * scale, 0.18, C.timber);
  boxAt(0, 1.28 * scale, d / 2 + 0.16, 1.12 * scale, 2.5 * scale, 0.16, C.door);
  for (const px of [-0.28, 0, 0.28]) {
    boxAt(px * scale, 1.28 * scale, d / 2 + 0.26, 0.07, 2.3 * scale, 0.05, C.darkWood);
  }
  {
    const [kx, ky, kz] = L(0.4 * scale, 1.3 * scale, d / 2 + 0.32);
    b.sphere(kx, ky, kz, 0.09 * scale, C.roofGold, { rings: 4, segments: 7, emissive: 0.3 });
    const [ax, ay, az] = L(0, 2.62 * scale, d / 2 + 0.14);
    b.cylinder(ax, ay, az, 0.72 * scale, 0.72 * scale, 0.2, C.timber, 10,
      { ry, rx: Math.PI / 2 });
  }
  boxAt(0, 0.16, d / 2 + 0.75, 1.9 * scale, 0.32, 1.1, C.stone);
  for (const sx of [-1, 1]) {
    const [px, py, pz] = L(sx * 1.15 * scale, 0, d / 2 + 1.05);
    b.cylinder(px, py + 0.2, pz, 0.11, 0.14, 2.9 * scale, C.timber, 7);
  }
  {
    const [px, py, pz] = L(0, 3.05 * scale, d / 2 + 0.62);
    b.roof(px, py, pz, 3.1 * scale, 0.75 * scale, 1.9, roof, ry + Math.PI / 2);
  }
  // Windows: glowing pane, timber frame, cross mullions, sill, flower box.
  const windowAt = (lx, ly, lz, facing) => {
    const rot = facing === 'front' || facing === 'back' ? ry : ry + Math.PI / 2;
    const put = (ox, oy, oz, bw, bh, bd, color, opts = {}) => {
      const [wx, wy, wz] = L(lx + ox, ly + oy, lz + oz);
      b.box(wx, wy, wz, bw, bh, bd, color, { ry: rot, ...opts });
    };
    const out = facing === 'front' ? 1 : facing === 'back' ? -1 : 0;
    const side = facing === 'left' ? -1 : facing === 'right' ? 1 : 0;
    const fx = out, fz = side; // offset dir in local frame (lz, lx)
    const at = (dist, oy, along, bw, bh, bd, color, opts) => {
      const [wx, wy, wz] = L(lx + side * dist + (side ? 0 : along),
        ly + oy, lz + out * dist + (out ? 0 : along));
      b.box(wx, wy, wz, bw, bh, bd, color, { ry: rot, ...opts });
    };
    at(0.1, 0, 0, 1.2 * scale, 1.3 * scale, 0.16, C.timber);
    at(0.17, 0, 0, 1.0 * scale, 1.12 * scale, 0.12, C.windowGlow, { emissive: 0.55 });
    at(0.24, 0, 0, 0.09, 1.12 * scale, 0.06, C.timber);
    at(0.24, 0, 0, 1.0 * scale, 0.09, 0.06, C.timber);
    at(0.22, -0.72 * scale, 0, 1.35 * scale, 0.16, 0.34, C.timber);
    at(0.3, -0.92 * scale, 0, 1.25 * scale, 0.3 * scale, 0.42, C.darkWood);
    for (let i = -1; i <= 1; i++) {
      const [wx, wy, wz] = L(lx + side * 0.34 + (side ? 0 : i * 0.38 * scale),
        ly - 0.68 * scale, lz + out * 0.34 + (out ? 0 : i * 0.38 * scale));
      b.sphere(wx, wy, wz, 0.17 * scale,
        [C.blossom, C.roofRed, C.wheat][i + 1], { rings: 4, segments: 7, emissive: 0.15 });
    }
  };
  windowAt(-w * 0.3, 2.25 * scale, d / 2, 'front');
  windowAt(w * 0.3, 2.25 * scale, d / 2, 'front');
  windowAt(-w * 0.28, 2.25 * scale, -d / 2, 'back');
  windowAt(w * 0.28, 2.25 * scale, -d / 2, 'back');
  windowAt(-w / 2, 2.25 * scale, 0, 'left');
  windowAt(w / 2, 2.25 * scale, 0, 'right');
  // Round attic window in the front gable.
  {
    const [gx, gy, gz] = L(0, h + 1.25 * scale, (d + 1.15) / 2 - 0.55);
    b.cylinder(gx, gy, gz, 0.42 * scale, 0.42 * scale, 0.18, C.windowGlow, 12,
      { ry, rx: Math.PI / 2, emissive: 0.6 });
    b.cylinder(gx, gy, gz, 0.52 * scale, 0.52 * scale, 0.1, C.timber, 12,
      { ry, rx: Math.PI / 2 });
  }
  // Chimney with cap slab and a wisp of storybook smoke.
  const cx = x + Math.cos(ry) * w * 0.3, cz = z - Math.sin(ry) * w * 0.3;
  b.box(cx, y + h + 2.0 * scale, cz, 0.85, 2.1 * scale, 0.85, C.stoneDark, { ry });
  b.box(cx, y + h + 3.1 * scale, cz, 1.15, 0.28, 1.15, C.stone, { ry });
  for (let i = 0; i < 3; i++) {
    b.sphere(cx + i * 0.35, y + h + 3.7 * scale + i * 0.75, cz - i * 0.2,
      0.42 + i * 0.22, hexColor('#f4f1ea'), { rings: 5, segments: 8, emissive: 0.5, scaleY: 0.8 });
  }
  return { x, z, r: Math.max(w, d) * 0.62 };
}

function tree(b, x, z, rng, kind) {
  const y = heightAt(x, z);
  if (y < 0.7) return;
  const s = rng.range(0.8, 1.5);
  // Tapered trunk with root flare and angled branches into the canopy.
  b.cylinder(x, y - 0.25, z, 0.2 * s, 0.42 * s, 2.4 * s, C.trunk, 7);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng.range(0, 1);
    b.cone(x + Math.cos(a) * 0.42 * s, y - 0.15, z + Math.sin(a) * 0.42 * s,
      0.2 * s, 0.85 * s, shadeColor(C.trunk, 0.9), 5,
      { rz: Math.cos(a) * 0.7, rx: -Math.sin(a) * 0.7 });
  }
  if (kind === 'pine') {
    // Four drooping tiers, each a wide cone over a skirt disc.
    const tiers = [[2.05, 2.6, 1.5], [1.65, 2.4, 3.1], [1.2, 2.2, 4.6], [0.72, 1.9, 6.0]];
    tiers.forEach(([r, hgt, base], i) => {
      const col = shadeColor(C.pine, 0.92 + i * 0.11);
      b.cone(x, y + base * s, z, r * s, hgt * s, col, 9);
      b.cylinder(x, y + (base - 0.12) * s, z, r * 0.82 * s, r * 1.02 * s, 0.34 * s,
        shadeColor(col, 0.88), 9);
    });
    b.sphere(x, y + 7.95 * s, z, 0.22 * s, shadeColor(C.pine, 1.35),
      { rings: 4, segments: 7, scaleY: 1.5 });
  } else {
    const leaf = kind === 'blossom' ? C.blossom : kind === 'autumn' ? C.autumn
      : rng.chance(0.5) ? C.leaf : C.leafDark;
    for (let i = 0; i < 3; i++) {
      const a = rng.range(0, Math.PI * 2);
      b.cylinder(x, y + 1.9 * s, z, 0.09 * s, 0.16 * s, 1.7 * s, C.trunk, 6,
        { rz: Math.cos(a) * 0.75, rx: -Math.sin(a) * 0.75 });
    }
    // Five-lobed canopy: one crown, three shoulders at varied heights and
    // shades — a cloud silhouette, not a lollipop ball.
    const lobes = [
      [0, 3.75, 0, 1.5, 1.06], [1.05, 3.0, 0.5, 1.02, 1.14],
      [-1.0, 3.2, -0.55, 0.95, 0.94], [-0.55, 2.9, 0.95, 0.88, 1.1],
      [0.1, 4.55, -0.2, 0.9, 1.18],
    ];
    for (const [ox, oy, oz, r, shade] of lobes) {
      b.sphere(x + ox * s, y + oy * s, z + oz * s, r * s, shadeColor(leaf, shade),
        { rings: 4, segments: 6, scaleY: 0.92 });
    }
    if (kind === 'blossom') {
      for (let i = 0; i < 5; i++) {
        const a = rng.range(0, Math.PI * 2);
        b.sphere(x + Math.cos(a) * 1.5 * s, y + rng.range(2.6, 4.2) * s,
          z + Math.sin(a) * 1.5 * s, 0.34 * s, hexColor('#f8c8da'),
          { rings: 4, segments: 7, emissive: 0.22 });
      }
    }
  }
}

function lampPost(b, x, z) {
  const y = heightAt(x, z);
  b.frustum(x, y + 0.3, z, 0.85, 0.85, 0.55, 0.55, 0.6, C.stone);
  b.cylinder(x, y + 0.4, z, 0.08, 0.14, 2.9, C.darkWood, 7);
  b.cylinder(x, y + 2.55, z, 0.2, 0.2, 0.14, C.roofGold, 8, { emissive: 0.25 });
  // Caged lantern: corner posts, glowing core, pagoda cap, finial.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(x + sx * 0.3, y + 3.5, z + sz * 0.3, 0.09, 0.85, 0.09, C.darkWood);
  }
  b.sphere(x, y + 3.5, z, 0.34, C.windowGlow, { rings: 6, segments: 9, emissive: 1.0, scaleY: 1.2 });
  b.box(x, y + 3.06, z, 0.78, 0.12, 0.78, C.darkWood);
  b.cone(x, y + 3.95, z, 0.68, 0.55, C.roofTeal, 8);
  b.sphere(x, y + 4.58, z, 0.13, C.roofGold, { rings: 4, segments: 7, emissive: 0.4 });
}

export function buildScenery() {
  const solid = new GeometryBuilder();
  const glow = new GeometryBuilder();
  const colliders = [];
  const rng = new Rng(20261224);
  const addCollider = (x, z, r) => colliders.push({ x, z, r });

  // ---- Lantern Village: a ring of houses around the plaza well. ----
  const v = landmark('village');
  const roofs = [C.roofRed, C.roofTeal, C.roofPlum, C.roofGold];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.28;
    if (Math.abs(((a + Math.PI) % (Math.PI * 2)) - Math.PI) < 0.35) continue; // keep road gap
    const hx = v.x + Math.cos(a) * rng.range(19, 27);
    const hz = v.z + Math.sin(a) * rng.range(17, 24);
    if (hz > v.z + 13 && Math.abs(hx - v.x) < 11) continue; // keep the harbor road clear
    const c = house(solid, hx, hz, -a + Math.PI / 2 + rng.range(-0.2, 0.2),
      rng.range(0.85, 1.25), i % 3 ? C.plaster : C.plasterPink, roofs[i % 4]);
    addCollider(c.x, c.z, c.r);
  }
  // Plaza well, market stalls and bunting poles.
  const vy = heightAt(v.x, v.z);
  solid.cylinder(v.x, vy, v.z, 2.2, 2.55, 1.15, C.stone, 14);
  solid.cylinder(v.x, vy + 1.05, v.z, 2.42, 2.42, 0.3, C.stoneDark, 14);
  solid.cylinder(v.x, vy + 0.92, v.z, 1.9, 1.9, 0.22, hexColor('#3d7ea6'), 14, { emissive: 0.12 });
  for (const sx of [-2.2, 2.2]) {
    solid.cylinder(v.x + sx, vy, v.z, 0.17, 0.22, 4.1, C.timber, 8);
    solid.sphere(v.x + sx, vy + 4.2, v.z, 0.24, C.roofGold, { rings: 4, segments: 7 });
  }
  solid.cylinder(v.x - 2.2, vy + 3.35, v.z, 0.13, 0.13, 4.4, C.darkWood, 7, { rz: Math.PI / 2 });
  solid.cylinder(v.x, vy + 2.15, v.z, 0.42, 0.34, 0.62, C.timber, 9);
  solid.cylinder(v.x, vy + 2.72, v.z, 0.05, 0.05, 0.65, C.darkWood, 5);
  solid.roof(v.x, vy + 4.05, v.z, 6.6, 1.8, 5.4, C.roofRed, Math.PI / 2);
  addCollider(v.x, v.z, 3);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.7;
    const sx = v.x + Math.cos(a) * 11, sz = v.z + Math.sin(a) * 10;
    const sy = heightAt(sx, sz);
    solid.frustum(sx, sy + 0.85, sz, 3.7, 2.3, 3.4, 2.05, 1.7, C.timber, { ry: -a });
    solid.box(sx, sy + 1.78, sz, 3.95, 0.18, 2.55, C.darkWood, { ry: -a });
    for (const px of [-1.85, 1.85]) for (const pz of [-1.25, 1.25]) {
      solid.cylinder(sx + Math.cos(a) * px + Math.sin(a) * pz, sy,
        sz - Math.sin(a) * px + Math.cos(a) * pz, 0.09, 0.12, 3.3, C.darkWood, 6);
    }
    solid.roof(sx, sy + 2.95, sz, 4.7, 1.15, 3.5, roofs[i % 4], -a + Math.PI / 2);
    for (let stripe = -2; stripe <= 2; stripe++) {
      if (stripe % 2) continue;
      solid.box(sx + Math.sin(a) * stripe * 0.62, sy + 3.62, sz + Math.cos(a) * stripe * 0.62,
        0.55, 0.1, 3.55, C.white, { ry: -a, rz: 0.0 });
    }
    for (let k = 0; k < 5; k++) {
      solid.sphere(sx + rng.range(-1.3, 1.3), sy + 2.0, sz + rng.range(-0.7, 0.7), 0.32,
        [C.ember, C.wheat, C.blossom, C.crystal][k % 4], { rings: 4, segments: 6 });
    }
    addCollider(sx, sz, 2.4);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    lampPost(solid, v.x + Math.cos(a) * 14.5, v.z + Math.sin(a) * 13);
  }

  // ---- Dawnspire Lighthouse on the east cape. ----
  const lh = landmark('lighthouse');
  const ly = heightAt(lh.x, lh.z);
  for (let i = 0; i < 8; i++) {
    solid.cylinder(lh.x, ly + i * 3.6, lh.z, 2.6 - i * 0.15, 2.8 - i * 0.15, 3.6,
      i % 2 ? C.red : C.white, 14);
  }
  solid.cylinder(lh.x, ly + 28.8, lh.z, 2.55, 2.3, 0.55, C.stoneDark, 16);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    solid.cylinder(lh.x + Math.cos(a) * 2.42, ly + 29.3, lh.z + Math.sin(a) * 2.42,
      0.05, 0.05, 1.0, C.darkWood, 5);
  }
  solid.cylinder(lh.x, ly + 30.22, lh.z, 2.48, 2.48, 0.09, C.darkWood, 16, { cap: false });
  glow.cylinder(lh.x, ly + 29.35, lh.z, 1.55, 1.55, 2.5, C.windowGlow, 12, { emissive: 1.6 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    solid.box(lh.x + Math.cos(a) * 1.58, ly + 30.6, lh.z + Math.sin(a) * 1.58,
      0.14, 2.6, 0.14, C.darkWood, { ry: -a });
  }
  solid.cone(lh.x, ly + 31.85, lh.z, 2.35, 2.7, C.roofTeal, 14);
  solid.sphere(lh.x, ly + 34.75, lh.z, 0.34, C.roofGold, { rings: 5, segments: 8, emissive: 0.5 });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.25 + 0.5, wy2 = ly + 5 + i * 5.2, wr = 2.78 - (5 + i * 5.2) * 0.042;
    glow.box(lh.x + Math.cos(a) * wr, wy2, lh.z + Math.sin(a) * wr, 0.72, 1.05, 0.72,
      C.windowGlow, { ry: -a, emissive: 0.75 });
    solid.box(lh.x + Math.cos(a) * (wr + 0.06), wy2 + 0.68, lh.z + Math.sin(a) * (wr + 0.06),
      0.95, 0.2, 0.95, C.stoneDark, { ry: -a });
  }
  solid.box(lh.x, ly + 1.7, lh.z + 2.85, 1.5, 3.4, 0.35, C.door);
  solid.cylinder(lh.x, ly + 3.4, lh.z + 2.85, 0.78, 0.78, 0.36, C.timber, 10, { rx: Math.PI / 2 });
  for (let i = 0; i < 7; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(4.5, 8);
    const rx2 = lh.x + Math.cos(a) * r, rz2 = lh.z + Math.sin(a) * r;
    solid.rock(rx2, heightAt(rx2, rz2) + 0.4, rz2, rng.range(0.9, 1.9), C.rock, { seed: i * 7.3 });
  }
  house(solid, lh.x - 9, lh.z + 6, 0.7, 0.9, C.plaster, C.roofTeal);
  addCollider(lh.x, lh.z, 3.4);

  // ---- Wheatwhistle Windmill (sails animate separately). ----
  const wm = landmark('windmill');
  const wy = heightAt(wm.x, wm.z);
  solid.frustum(wm.x, wy + 0.7, wm.z, 10.6, 10.6, 9.4, 9.4, 1.5, C.stone);
  solid.cylinder(wm.x, wy + 0.8, wm.z, 3.25, 4.7, 15.9, C.plasterPink, 16);
  solid.cylinder(wm.x, wy + 8.2, wm.z, 4.05, 4.2, 0.42, C.timber, 16);
  solid.cylinder(wm.x, wy + 16.35, wm.z, 3.85, 3.6, 0.5, C.timber, 16);
  solid.cone(wm.x, wy + 16.7, wm.z, 4.45, 4.1, C.roofGold, 16);
  solid.sphere(wm.x, wy + 21.0, wm.z, 0.42, C.roofRed, { rings: 5, segments: 8, emissive: 0.3 });
  solid.box(wm.x, wy + 1.75, wm.z + 4.35, 1.7, 3.5, 0.35, C.door);
  solid.cylinder(wm.x, wy + 3.5, wm.z + 4.35, 0.88, 0.88, 0.36, C.timber, 10, { rx: Math.PI / 2 });
  for (const [wa, wh] of [[0.7, 10.5], [2.4, 12.6], [-0.9, 6.2], [3.6, 8.8]]) {
    const wr = 4.7 - wh * 0.088;
    solid.box(wm.x + Math.sin(wa) * wr, wy + wh, wm.z + Math.cos(wa) * wr,
      1.25, 1.45, 1.25, C.timber, { ry: wa });
    solid.box(wm.x + Math.sin(wa) * (wr + 0.1), wy + wh, wm.z + Math.cos(wa) * (wr + 0.1),
      1.0, 1.2, 1.0, C.windowGlow, { ry: wa, emissive: 0.6 });
  }
  addCollider(wm.x, wm.z, 4.8);
  const sails = new GeometryBuilder();
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    sails.box(Math.cos(a) * 5.6, Math.sin(a) * 5.6, 0, 9.4, 0.36, 0.2, C.timber, { rz: a });
    sails.box(Math.cos(a) * 7.8 - Math.sin(a) * 1.3, Math.sin(a) * 7.8 + Math.cos(a) * 1.3, 0.12,
      5.6, 2.4, 0.1, C.sail, { rz: a });
    // Lattice frame over the cloth so sails read as built, not slabs.
    for (let bar = -2; bar <= 2; bar++) {
      sails.box(Math.cos(a) * (7.8 + bar * 1.25) - Math.sin(a) * 1.3,
        Math.sin(a) * (7.8 + bar * 1.25) + Math.cos(a) * 1.3, 0.22,
        0.16, 2.55, 0.08, C.timber, { rz: a });
    }
    sails.box(Math.cos(a) * 7.8 - Math.sin(a) * 2.45, Math.sin(a) * 7.8 + Math.cos(a) * 2.45, 0.22,
      5.7, 0.18, 0.08, C.timber, { rz: a });
  }
  sails.sphere(0, 0, 0.3, 0.8, C.roofRed, { rings: 5, segments: 8 });

  // ---- Sunpatch Farm: barn, crop rows, fence, hay bales. ----
  const fm = landmark('farm');
  const fy = heightAt(fm.x, fm.z);
  solid.box(fm.x - 10, fy + 3, fm.z - 4, 11, 6, 8, C.red, { ry: 0.2 });
  solid.roof(fm.x - 10, fy + 6, fm.z - 4, 12.4, 3.6, 9.4, C.darkWood, 0.2);
  solid.box(fm.x - 10, fy + 2.2, fm.z + 0.2, 3.4, 4.4, 0.3, C.white, { ry: 0.2 });
  for (const diag of [-1, 1]) {
    solid.box(fm.x - 10, fy + 2.2, fm.z + 0.42, 0.42, 5.4, 0.14, C.red,
      { ry: 0.2, rz: diag * 0.66 });
  }
  solid.box(fm.x - 10, fy + 5.1, fm.z + 0.25, 1.5, 1.5, 0.28, C.windowGlow, { ry: 0.2, emissive: 0.5 });
  solid.cylinder(fm.x - 18.5, fy, fm.z - 6, 2.3, 2.5, 11.5, hexColor('#c8cdd2'), 14);
  solid.cone(fm.x - 18.5, fy + 11.5, fm.z - 6, 2.65, 2.6, C.roofRed, 14);
  for (let band = 1; band <= 3; band++) {
    solid.cylinder(fm.x - 18.5, fy + band * 3.1, fm.z - 6, 2.52 - band * 0.05,
      2.52 - band * 0.05, 0.22, C.stoneDark, 14, { cap: false });
  }
  addCollider(fm.x - 10, fm.z - 4, 7);
  addCollider(fm.x - 18.5, fm.z - 6, 2.9);
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 12; col++) {
      const cx = fm.x - 2 + col * 2.1, cz = fm.z - 8 + row * 2.6;
      const cy = heightAt(cx, cz);
      solid.box(cx, cy + 0.08, cz, 1.9, 0.16, 2.2, row % 2 ? C.soil : hexColor('#8a6a42'));
      if (row % 3 === 2) {
        solid.sphere(cx, cy + 0.42, cz, 0.55, hexColor('#e8763a'), { rings: 5, segments: 8, scaleY: 0.8 });
        solid.cone(cx, cy + 0.8, cz, 0.16, 0.4, C.leafDark, 5);
      } else {
        solid.cone(cx, cy + 0.15, cz, 0.62, rng.range(1.5, 2.1), row % 2 ? C.wheat : hexColor('#7cb85c'), 6);
        solid.cone(cx + 0.5, cy + 0.15, cz + 0.4, 0.45, rng.range(1.1, 1.6), C.wheat, 6);
      }
    }
  }
  for (let i = 0; i < 5; i++) {
    const hx = fm.x + rng.range(-16, 16), hz = fm.z + rng.range(8, 15);
    solid.cylinder(hx, heightAt(hx, hz) + 0.9, hz, 0.95, 0.95, 1.5, C.wheat, 10, { rx: Math.PI / 2 });
  }

  // ---- Saltwind Harbor: pier, crates, moored boats, crane. ----
  const hb = landmark('harbor');
  const hy = heightAt(hb.x, hb.z);
  for (let i = 0; i < 9; i++) {
    solid.box(hb.x, 0.85, hb.z + 4 + i * 3.1, 5.2, 0.35, 3.0, C.timber);
    for (const sx of [-2.3, 2.3]) solid.cylinder(hb.x + sx, -1.4, hb.z + 4 + i * 3.1, 0.22, 0.22, 2.4, C.darkWood, 6);
  }
  for (let i = 0; i < 8; i++) {
    const cx = hb.x + rng.range(-9, 9), cz = hb.z + rng.range(-6, 3);
    solid.box(cx, heightAt(cx, cz) + 0.8, cz, 1.6, 1.6, 1.6, i % 2 ? C.timber : C.soil, { ry: rng.range(0, 3) });
    solid.cylinder(cx + 2, heightAt(cx + 2, cz) + 0.7, cz + 1, 0.62, 0.72, 1.4, C.darkWood, 9);
  }
  house(solid, hb.x - 13, hb.z - 8, 0.4, 1.0, C.plaster, C.roofTeal);
  house(solid, hb.x + 12, hb.z - 10, -0.5, 0.9, C.plasterPink, C.roofRed);
  lampPost(solid, hb.x - 3.4, hb.z + 8);
  lampPost(solid, hb.x + 3.4, hb.z + 20);

  // ---- Ruins of Emberkeep: broken towers and curtain walls. ----
  const cs = landmark('castle');
  const cy = heightAt(cs.x, cs.z);
  const tower = (tx, tz, hgt, broken) => {
    const ty = heightAt(tx, tz);
    solid.cylinder(tx, ty - 1, tz, 4.2, 5.0, hgt, C.stone, 12);
    for (let i = 0; i < 8; i++) {
      if (broken && i % 3 === 0) continue;
      const a = (i / 8) * Math.PI * 2;
      solid.box(tx + Math.cos(a) * 4.1, ty + hgt - 0.4, tz + Math.sin(a) * 4.1, 1.5, 1.8, 1.0, C.stoneDark, { ry: -a });
    }
    glow.box(tx + 4.35, ty + hgt * 0.62, tz, 0.3, 1.7, 0.9, C.windowGlow, { emissive: 0.8 });
    addCollider(tx, tz, 5.4);
  };
  tower(cs.x - 15, cs.z - 10, 21, true);
  tower(cs.x + 15, cs.z - 10, 16, true);
  tower(cs.x - 15, cs.z + 12, 13, true);
  tower(cs.x + 15, cs.z + 12, 28, false);
  solid.box(cs.x, cy + 5.5, cs.z - 10, 26, 11, 3.4, C.stone);
  for (let i = 0; i < 11; i++) {
    solid.box(cs.x - 12 + i * 2.4, cy + 11.7, cs.z - 10, 1.5, 1.5, 3.0, C.stoneDark);
    solid.box(cs.x - 15, cy + 9.7, cs.z - 8 + i * 1.9, 3.0, 1.5, 1.3, C.stoneDark);
    solid.box(cs.x + 15, cy + 9.7, cs.z - 8 + i * 1.9, 3.0, 1.5, 1.3, C.stone);
  }
  for (const courseY of [3.2, 6.4]) {
    solid.box(cs.x, cy + courseY, cs.z - 8.15, 26.2, 0.5, 0.35, C.stoneDark);
    solid.box(cs.x - 13.15, cy + courseY, cs.z + 1, 0.35, 0.5, 19.2, C.stoneDark);
    solid.box(cs.x + 13.15, cy + courseY, cs.z + 1, 0.35, 0.5, 19.2, C.stoneDark);
  }
  // Arched gate in the south wall: dark mouth, stone surround, portcullis bars.
  solid.box(cs.x, cy + 3.1, cs.z + 12, 5.6, 6.2, 3.9, hexColor('#2c2430'));
  solid.cylinder(cs.x, cy + 6.2, cs.z + 12, 2.8, 2.8, 3.9, hexColor('#2c2430'), 12, { rx: Math.PI / 2 });
  for (const gx of [-2.2, -1.1, 0, 1.1, 2.2]) {
    solid.box(cs.x + gx, cy + 4.6, cs.z + 13.6, 0.22, 5.6, 0.22, C.stoneDark);
  }
  solid.box(cs.x, cy + 7.6, cs.z + 13.6, 6.4, 0.6, 0.5, C.stoneDark);
  for (let i = 0; i < 16; i++) {
    const ix = cs.x + rng.range(-16, 16), iz = cs.z + rng.range(-12, 14);
    if (Math.abs(ix - cs.x) < 6 && Math.abs(iz - cs.z) < 6) continue;
    solid.sphere(ix, heightAt(ix, iz) + rng.range(1.5, 6.5), iz, rng.range(0.9, 1.8),
      rng.chance(0.5) ? C.leafDark : C.leaf, { rings: 5, segments: 8, scaleY: 0.75 });
  }
  for (let i = 0; i < 10; i++) {
    const rx3 = cs.x + rng.range(-22, 22), rz3 = cs.z + rng.range(-18, 20);
    solid.rock(rx3, heightAt(rx3, rz3) + 0.35, rz3, rng.range(0.7, 1.7), C.stone,
      { seed: i * 3.7 });
  }
  solid.box(cs.x - 15, cy + 4.5, cs.z + 1, 3.4, 9, 19, C.stone);
  solid.box(cs.x + 15, cy + 4.5, cs.z + 1, 3.4, 9, 19, C.stoneDark);
  solid.box(cs.x - 7.5, cy + 4, cs.z + 12, 12, 8, 3.4, C.stone);
  solid.box(cs.x + 8.5, cy + 3, cs.z + 12, 10, 6, 3.4, C.stoneDark);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    solid.box(cs.x + Math.cos(a) * 6.5, cy + 0.8, cs.z + Math.sin(a) * 6.5, 1.1, 1.6, 1.1, C.stoneDark, { ry: a });
  }
  glow.sphere(cs.x, cy + 3.4, cs.z, 1.15, C.ember, { rings: 6, segments: 10, emissive: 1.5 });
  // Tattered ember banners so the ruins read from the road.
  for (const [bx, bz] of [[cs.x - 15, cs.z - 5.6], [cs.x + 15, cs.z + 6.4], [cs.x, cs.z - 8.1]]) {
    solid.box(bx, heightAt(bx, bz) + 12.5, bz, 2.0, 5.2, 0.16, hexColor('#c2503c'), { emissive: 0.12 });
    solid.box(bx, heightAt(bx, bz) + 13.6, bz + 0.1, 1.1, 1.1, 0.1, C.windowGlow, { emissive: 0.5 });
  }

  // ---- Shrine of Tides: torii-like gate and crystal. ----
  const sh = landmark('shrine');
  const shy = heightAt(sh.x, sh.z);
  for (const sx of [-3.4, 3.4]) {
    solid.cylinder(sh.x + sx, shy - 0.3, sh.z, 0.4, 0.58, 7.5, C.red, 10);
    solid.frustum(sh.x + sx, shy + 0.25, sh.z, 1.5, 1.5, 1.1, 1.1, 0.55, C.stone);
    solid.cylinder(sh.x + sx, shy + 5.55, sh.z, 0.52, 0.52, 0.35, C.roofGold, 10, { emissive: 0.2 });
  }
  solid.box(sh.x, shy + 7.45, sh.z, 7.6, 0.85, 1.05, C.red);
  for (const sx of [-1, 1]) {
    solid.box(sh.x + sx * 4.9, shy + 7.85, sh.z, 3.4, 0.8, 1.0, C.red, { rz: sx * 0.16 });
  }
  solid.box(sh.x, shy + 5.95, sh.z, 8.6, 0.55, 0.8, C.red);
  solid.box(sh.x, shy + 6.7, sh.z, 0.7, 1.0, 0.7, C.red);
  for (const sx of [-5.6, 5.6]) lampPost(solid, sh.x + sx, sh.z + 2.5);
  solid.cylinder(sh.x, shy, sh.z - 7, 3.4, 4.0, 1.0, C.stone, 12);
  glow.cone(sh.x, shy + 1.0, sh.z - 7, 1.25, 4.6, C.crystal, 6, { emissive: 0.9 });
  glow.cone(sh.x + 2.2, shy + 1.0, sh.z - 6, 0.7, 2.8, C.crystal, 6, { emissive: 0.8, rz: 0.24 });
  glow.cone(sh.x - 2.2, shy + 1.0, sh.z - 8, 0.6, 2.3, C.crystal, 6, { emissive: 0.8, rz: -0.3 });
  addCollider(sh.x, sh.z - 7, 4.2);

  // ---- Cinderpeak: lava pool, obsidian shards, ember vents. ----
  const vc = landmark('volcano');
  const vyTop = heightAt(vc.x, vc.z);
  glow.disc(vc.x, vyTop + 0.4, vc.z, 8.5, C.lava, 18, 1.6);
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(14, 52);
    const sx = vc.x + Math.cos(a) * r, sz = vc.z + Math.sin(a) * r;
    solid.cone(sx, heightAt(sx, sz) - 0.4, sz, rng.range(0.8, 2.0), rng.range(2.4, 6.5),
      C.darkWood, 5, { rz: rng.range(-0.25, 0.25) });
  }

  // ---- Frostveil: ice crystals and a summit cairn. ----
  const sn = landmark('snowpeak');
  for (let i = 0; i < 20; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(8, 44);
    const sx = sn.x + Math.cos(a) * r, sz = sn.z + Math.sin(a) * r;
    glow.cone(sx, heightAt(sx, sz) - 0.3, sz, rng.range(0.6, 1.5), rng.range(2, 5.5),
      hexColor('#bfe6ff'), 6, { emissive: 0.35, rz: rng.range(-0.3, 0.3) });
  }

  // ---- Mirror Lake: dock, reeds, lily pads. ----
  const lk = landmark('lake');
  for (let i = 0; i < 5; i++) solid.box(lk.x - 16 + i * 2.6, 0.7, lk.z + 6, 2.5, 0.3, 3.4, C.timber);
  for (let i = 0; i < 42; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(13, 19);
    const rx = lk.x + Math.cos(a) * r, rz = lk.z + Math.sin(a) * r;
    solid.cone(rx, Math.max(0, heightAt(rx, rz)), rz, 0.32, rng.range(1.4, 2.4), C.leafDark, 5);
  }
  for (let i = 0; i < 16; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(2, 12);
    solid.disc(lk.x + Math.cos(a) * r, 0.16, lk.z + Math.sin(a) * r, rng.range(0.7, 1.4), C.leaf, 9);
  }

  // ---- Forests and scattered nature across the whole island. ----
  let placed = 0, guard = 0;
  while (placed < 620 && guard++ < 6000) {
    const x = rng.range(-215, 215), z = rng.range(-215, 215);
    const h = heightAt(x, z);
    if (h < 1.1 || h > 26) continue;
    if (roadDistance(x, z) < 5.2) continue;
    // Vista corridors: no random tree may swallow the hero or camera on
    // the harbor road (opening frame) or the Emberkeep approach.
    if (z > 86 && z < 162 && x > -28 && x < 36 && roadDistance(x, z) < 13) continue;
    if (Math.hypot(x - 3, z - 138) < 25) continue; // spawn camera clearing
    if (z > -126 && z < -76 && x > -6 && x < 38 && roadDistance(x, z) < 9.5) continue;
    let nearLandmark = false;
    for (const l of LANDMARKS) {
      if (Math.hypot(x - l.x, z - l.z) < 15) { nearLandmark = true; break; }
    }
    if (nearLandmark) continue;
    const forestD = Math.hypot(x + 138, z + 28);
    const density = forestD < 58 ? 0.96 : h > 15 ? 0.35 : 0.62;
    if (!rng.chance(density)) continue;
    const kind = h > 13 ? 'pine' : forestD < 50 && rng.chance(0.22) ? 'blossom'
      : rng.chance(0.14) ? 'autumn' : rng.chance(0.3) ? 'pine' : 'oak';
    tree(solid, x, z, rng, kind);
    if (placed % 3 === 0) addCollider(x, z, 0.85);
    placed++;
  }
  for (let i = 0; i < 260; i++) {
    const x = rng.range(-215, 215), z = rng.range(-215, 215);
    const h = heightAt(x, z);
    if (h < 0.6 || roadDistance(x, z) < 4) continue;
    if (rng.chance(0.55)) {
      solid.rock(x, h + 0.3, z, rng.range(0.55, 1.7), C.rock, { seed: i * 1.37 });
    } else {
      const flower = [C.blossom, C.wheat, hexColor('#ffffff'), hexColor('#b48ce8')][i % 4];
      solid.cone(x, h, z, 0.42, 0.85, flower, 6);
      solid.cone(x + 0.5, h, z + 0.3, 0.3, 0.65, C.leaf, 5);
    }
  }
  // Signposts where roads meet: the route network teaches itself.
  const signs = [[2, 92, 'Village'], [26, 8, 'Lake'], [-40, 100, 'Farm'], [-132, 16, 'Mothwood'],
    [-56, -74, 'Camp'], [16, -100, 'Emberkeep'], [104, 70, 'Shrine'], [122, -70, 'Frostveil']];
  for (const [sx, sz] of signs) {
    const sy = heightAt(sx, sz);
    solid.cylinder(sx, sy, sz, 0.11, 0.14, 2.9, C.darkWood, 6);
    solid.box(sx + 0.75, sy + 2.55, sz, 1.9, 0.5, 0.12, C.timber, { ry: rng.range(-0.6, 0.6) });
    solid.box(sx - 0.7, sy + 2.0, sz, 1.7, 0.45, 0.12, C.timber, { ry: rng.range(-0.6, 0.6) });
  }
  // Roadside lanterns along the main routes.
  for (const [lx, lz] of [[-6, 132], [40, 90], [86, 80], [146, 96], [-70, 104], [-133, 40],
    [14, 30], [18, -70], [66, 20], [-90, -108], [70, -140]]) {
    lampPost(solid, lx, lz);
  }

  // ---- Harbor-road dressing: the first screen a new player sees. ----
  // Blossom/autumn trees, flower meadows, fences, pennant strings and a
  // hand cart flank the road from spawn to Lantern Village, so the
  // opening vista reads inhabited and festive, not empty grass.
  for (const [tx, tz, kind] of [[-11, 129, 'blossom'], [13, 123, 'autumn'],
      [-14, 113, 'blossom'], [16, 109, 'oak'], [-18, 139, 'oak'], [12, 141, 'blossom'],
      [-20, 121, 'autumn'], [20, 131, 'oak']]) {
    tree(solid, tx, tz, rng, kind);
    addCollider(tx, tz, 0.9);
  }
  const petalCols = [C.blossom, C.wheat, hexColor('#ffffff'), hexColor('#b48ce8'), hexColor('#ff8a5c')];
  for (const [mx, mz] of [[-9, 121], [10, 117], [-7, 135], [14, 131], [-16, 105], [18, 99], [8, 143]]) {
    for (let i = 0; i < 16; i++) {
      const fx = mx + rng.range(-3.4, 3.4), fz = mz + rng.range(-3.4, 3.4);
      const fy = heightAt(fx, fz);
      if (fy < 0.6 || roadDistance(fx, fz) < 3.4) continue;
      solid.cone(fx, fy, fz, 0.3, rng.range(0.5, 0.85), petalCols[i % 5], 6);
      solid.sphere(fx, fy + rng.range(0.55, 0.9), fz, 0.16, petalCols[(i + 2) % 5],
        { rings: 4, segments: 6, emissive: 0.18 });
    }
  }
  // Split-rail fences guiding the eye up the road to the village.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const fz = 112 + i * 4.4;
      const roadX = fz > 118 ? -8 + (140 - fz) / 22 * 8 : 0;
      const fx = roadX + side * 5.6;
      const fy = heightAt(fx, fz);
      solid.box(fx, fy + 0.55, fz, 0.22, 1.1, 0.22, C.darkWood);
      if (i < 5) {
        const nz = fz + 4.4, nRoadX = nz > 118 ? -8 + (140 - nz) / 22 * 8 : 0;
        const nx = nRoadX + side * 5.6;
        const midX = (fx + nx) / 2, midZ = (fz + nz) / 2;
        const ang = Math.atan2(nx - fx, nz - fz);
        solid.box(midX, heightAt(midX, midZ) + 0.82, midZ, 0.14, 0.16, 4.6, C.timber, { ry: ang });
        solid.box(midX, heightAt(midX, midZ) + 0.42, midZ, 0.14, 0.14, 4.6, C.timber, { ry: ang });
      }
    }
  }
  // Pennant strings across the road: festival bunting over the route in.
  for (const [z0, cx] of [[125, -2.6], [109, 0]]) {
    const x0 = cx - 6.4, x1 = cx + 6.4;
    for (const px of [x0, x1]) {
      const py = heightAt(px, z0);
      solid.cylinder(px, py, z0, 0.13, 0.17, 5.4, C.darkWood, 6);
      solid.sphere(px, py + 5.55, z0, 0.3, C.windowGlow, { rings: 5, segments: 8, emissive: 0.8 });
      addCollider(px, z0, 0.5);
    }
    const y0 = heightAt(x0, z0) + 5.3, y1 = heightAt(x1, z0) + 5.3;
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 0.85;
      solid.cone(px, py - 0.95, z0, 0.42, 0.95, [C.roofRed, C.roofGold, C.roofTeal, C.blossom][i % 4],
        4, { rx: Math.PI, emissive: 0.15 });
    }
  }
  // Hand cart, crates and barrels waiting by the roadside.
  {
    const cx = 9.5, cz = 127, cy = heightAt(cx, cz);
    solid.box(cx, cy + 0.95, cz, 2.6, 0.5, 1.7, C.timber, { ry: 0.5 });
    solid.box(cx, cy + 1.45, cz, 2.3, 0.55, 1.45, C.wheat, { ry: 0.5 });
    for (const s of [-1, 1]) {
      solid.cylinder(cx + Math.cos(0.5) * s * 0.95, cy + 0.55, cz - Math.sin(0.5) * s * 0.95,
        0.55, 0.55, 0.16, C.darkWood, 10, { rz: Math.PI / 2, ry: 0.5 });
    }
    solid.box(cx + 2.6, heightAt(cx + 2.6, cz + 1) + 0.7, cz + 1, 1.4, 1.4, 1.4, C.soil, { ry: 0.4 });
    solid.cylinder(cx - 2.4, heightAt(cx - 2.4, cz + 1.6), cz + 1.6, 0.55, 0.65, 1.25, C.darkWood, 9);
    addCollider(cx, cz, 1.7);
  }
  lampPost(solid, -6.5, 118);
  lampPost(solid, 6.5, 111);

  return { solid, glow, sails, colliders, windmill: { x: wm.x, y: wy + 14.6, z: wm.z + 3.6 } };
}
