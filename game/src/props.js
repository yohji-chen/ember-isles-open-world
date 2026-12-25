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
  b.box(x, y + h / 2, z, w, h, d, wall, { ry });
  // Timber corner posts and a stone footing give houses a built look.
  b.box(x, y + 0.35, z, w + 0.3, 0.7, d + 0.3, C.stone, { ry });
  b.roof(x, y + h, z, w + 1.1, 2.3 * scale, d + 1.1, roof, ry);
  const fx = Math.sin(ry), fz = Math.cos(ry);
  const doorX = x + fx * (d / 2 + 0.06), doorZ = z + fz * (d / 2 + 0.06);
  b.box(doorX, y + 1.15 * scale, doorZ, 1.1 * scale, 2.3 * scale, 0.14, C.door, { ry });
  for (const side of [-1, 1]) {
    const wx = x + Math.cos(ry) * side * w * 0.28 + fx * (d / 2 + 0.06);
    const wz = z - Math.sin(ry) * side * w * 0.28 + fz * (d / 2 + 0.06);
    b.box(wx, y + 2.1 * scale, wz, 1.0 * scale, 1.0 * scale, 0.14, C.windowGlow, { ry, emissive: 0.55 });
    b.box(wx, y + 2.1 * scale, wz, 1.16 * scale, 0.16, 0.18, C.timber, { ry });
  }
  // Chimney with a cap.
  const cx = x + Math.cos(ry) * w * 0.3, cz = z - Math.sin(ry) * w * 0.3;
  b.box(cx, y + h + 1.9 * scale, cz, 0.8, 1.9 * scale, 0.8, C.stoneDark, { ry });
  return { x, z, r: Math.max(w, d) * 0.62 };
}

function tree(b, x, z, rng, kind) {
  const y = heightAt(x, z);
  if (y < 0.7) return;
  const s = rng.range(0.8, 1.5);
  b.cylinder(x, y - 0.2, z, 0.22 * s, 0.34 * s, 2.2 * s, C.trunk, 6);
  if (kind === 'pine') {
    b.cone(x, y + 1.6 * s, z, 1.9 * s, 3.4 * s, C.pine, 8);
    b.cone(x, y + 3.4 * s, z, 1.35 * s, 2.8 * s, shadeColor(C.pine, 1.12), 8);
    b.cone(x, y + 5.0 * s, z, 0.85 * s, 2.2 * s, shadeColor(C.pine, 1.24), 8);
  } else {
    const leaf = kind === 'blossom' ? C.blossom : kind === 'autumn' ? C.autumn
      : rng.chance(0.5) ? C.leaf : C.leafDark;
    b.sphere(x, y + 3.3 * s, z, 1.55 * s, leaf, { rings: 5, segments: 8 });
    b.sphere(x + 0.95 * s, y + 2.65 * s, z + 0.45 * s, 1.05 * s, shadeColor(leaf, 1.1), { rings: 5, segments: 8 });
    b.sphere(x - 0.9 * s, y + 2.85 * s, z - 0.5 * s, 0.95 * s, shadeColor(leaf, 0.92), { rings: 5, segments: 8 });
  }
}

function lampPost(b, x, z) {
  const y = heightAt(x, z);
  b.cylinder(x, y, z, 0.09, 0.13, 3.1, C.darkWood, 6);
  b.box(x, y + 3.35, z, 0.55, 0.65, 0.55, C.windowGlow, { emissive: 0.9 });
  b.cone(x, y + 3.68, z, 0.55, 0.45, C.darkWood, 4);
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
  solid.cylinder(v.x, vy, v.z, 2.2, 2.5, 1.1, C.stone, 12);
  solid.cylinder(v.x, vy + 0.9, v.z, 1.9, 1.9, 0.25, hexColor('#3d7ea6'), 12, { emissive: 0.12 });
  for (const sx of [-2.2, 2.2]) solid.box(v.x + sx, vy + 2.2, v.z, 0.28, 3.4, 0.28, C.timber);
  solid.roof(v.x, vy + 3.9, v.z, 6.4, 1.7, 5.2, C.roofRed, Math.PI / 2);
  addCollider(v.x, v.z, 3);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.7;
    const sx = v.x + Math.cos(a) * 11, sz = v.z + Math.sin(a) * 10;
    const sy = heightAt(sx, sz);
    solid.box(sx, sy + 0.9, sz, 3.6, 1.8, 2.2, C.timber, { ry: -a });
    solid.roof(sx, sy + 2.5, sz, 4.4, 1.1, 3.2, roofs[i % 4], -a + Math.PI / 2);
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
  solid.cylinder(lh.x, ly + 28.8, lh.z, 2.4, 2.4, 0.5, C.stoneDark, 14);
  glow.cylinder(lh.x, ly + 29.3, lh.z, 1.6, 1.6, 2.6, C.windowGlow, 10, { emissive: 1.6 });
  solid.cone(lh.x, ly + 31.9, lh.z, 2.3, 2.6, C.roofTeal, 12);
  house(solid, lh.x - 9, lh.z + 6, 0.7, 0.9, C.plaster, C.roofTeal);
  addCollider(lh.x, lh.z, 3.4);

  // ---- Wheatwhistle Windmill (sails animate separately). ----
  const wm = landmark('windmill');
  const wy = heightAt(wm.x, wm.z);
  solid.cylinder(wm.x, wy, wm.z, 3.3, 4.7, 16.5, C.plasterPink, 12);
  solid.cone(wm.x, wy + 16.5, wm.z, 4.4, 4.0, C.roofGold, 12);
  solid.box(wm.x, wy + 1.6, wm.z + 4.2, 1.6, 3.2, 0.3, C.door);
  solid.box(wm.x + 2.7, wy + 10.5, wm.z + 2.3, 1.1, 1.1, 0.3, C.windowGlow, { ry: 0.7, emissive: 0.6 });
  addCollider(wm.x, wm.z, 4.8);
  const sails = new GeometryBuilder();
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    sails.box(Math.cos(a) * 5.6, Math.sin(a) * 5.6, 0, 9.4, 0.36, 0.2, C.timber, { rz: a });
    sails.box(Math.cos(a) * 7.8 - Math.sin(a) * 1.3, Math.sin(a) * 7.8 + Math.cos(a) * 1.3, 0.12,
      5.6, 2.4, 0.1, C.sail, { rz: a });
  }
  sails.sphere(0, 0, 0.3, 0.8, C.roofRed, { rings: 5, segments: 8 });

  // ---- Sunpatch Farm: barn, crop rows, fence, hay bales. ----
  const fm = landmark('farm');
  const fy = heightAt(fm.x, fm.z);
  solid.box(fm.x - 10, fy + 3, fm.z - 4, 11, 6, 8, C.red, { ry: 0.2 });
  solid.roof(fm.x - 10, fy + 6, fm.z - 4, 12.4, 3.6, 9.4, C.darkWood, 0.2);
  solid.box(fm.x - 10, fy + 2.2, fm.z + 0.2, 3.4, 4.4, 0.3, C.white, { ry: 0.2 });
  addCollider(fm.x - 10, fm.z - 4, 7);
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
  for (const sx of [-3.4, 3.4]) solid.cylinder(sh.x + sx, shy, sh.z, 0.42, 0.5, 7.2, C.red, 8);
  solid.box(sh.x, shy + 7.4, sh.z, 10.5, 0.8, 1.0, C.red);
  solid.box(sh.x, shy + 5.9, sh.z, 8.6, 0.55, 0.8, C.red);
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
      solid.sphere(x, h + 0.25, z, rng.range(0.5, 1.6), C.rock, { rings: 4, segments: 7, scaleY: 0.65 });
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
