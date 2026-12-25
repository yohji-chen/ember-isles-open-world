// The island of Emberfall: one hand-shaped heightfield with named regions,
// a road network joining every landmark, and colours that change with
// height, slope and distance from the shore.
import { clamp, lerp, smoothstep, hexColor, mixColor } from './math.js';
import { fractalNoise } from './random.js';

export const WORLD_SIZE = 460;
export const WATER_Y = 0;

export const LANDMARKS = [
  { id: 'village', name: 'Lantern Village', x: 0, z: 96, icon: '⌂' },
  { id: 'harbor', name: 'Saltwind Harbor', x: -14, z: 168, icon: '⚓' },
  { id: 'lighthouse', name: 'Dawnspire Lighthouse', x: 168, z: 128, icon: '♜' },
  { id: 'windmill', name: 'Wheatwhistle Windmill', x: -128, z: 62, icon: '✿' },
  { id: 'farm', name: 'Sunpatch Farm', x: -92, z: 108, icon: '❀' },
  { id: 'forest', name: 'Mothwood Forest', x: -138, z: -28, icon: '♣' },
  { id: 'castle', name: 'Ruins of Emberkeep', x: 18, z: -138, icon: '♞' },
  { id: 'volcano', name: 'Cinderpeak', x: -128, z: -148, icon: '▲' },
  { id: 'snowpeak', name: 'Frostveil Peak', x: 138, z: -128, icon: '△' },
  { id: 'lake', name: 'Mirror Lake', x: 84, z: 28, icon: '≈' },
  { id: 'shrine', name: 'Shrine of Tides', x: 128, z: 62, icon: '✦' },
  { id: 'camp', name: 'Ember Sprite Camp', x: -52, z: -78, icon: '☠' },
];
export const landmark = (id) => LANDMARKS.find((l) => l.id === id);

// Roads are polylines through waypoints; terrain flattens and turns to
// packed earth near them so the route network reads from any distance.
export const ROADS = [
  [[-14, 168], [-8, 140], [0, 118], [0, 96]],
  [[0, 96], [34, 92], [72, 84], [104, 74], [128, 62]],
  [[128, 62], [150, 92], [162, 112], [168, 128]],
  [[0, 96], [-38, 102], [-92, 108], [-116, 84], [-128, 62]],
  [[-128, 62], [-134, 22], [-138, -28]],
  [[-138, -28], [-104, -54], [-52, -78], [-18, -108], [18, -138]],
  [[0, 96], [8, 52], [22, 6], [16, -52], [18, -102], [18, -138]],
  [[22, 6], [52, 16], [84, 28]],
  [[84, 28], [104, -18], [122, -72], [138, -128]],
  [[-52, -78], [-92, -112], [-128, -148]],
  [[18, -138], [72, -142], [138, -128]],
];

const PEAKS = [
  { x: -128, z: -148, h: 52, r: 74 },  // Cinderpeak volcano
  { x: 138, z: -128, h: 46, r: 70 },   // Frostveil Peak
  { x: 18, z: -138, h: 20, r: 62 },    // Emberkeep hill
  { x: -128, z: 62, h: 15, r: 56 },    // windmill hill
  { x: -138, z: -28, h: 13, r: 66 },   // Mothwood rise
  { x: 168, z: 128, h: 12, r: 44 },    // lighthouse cape
  { x: 0, z: 96, h: 6, r: 70 },        // village terrace
  { x: -92, z: 108, h: 7, r: 58 },     // farm shelf
];

function rawHeight(x, z) {
  const d = Math.hypot(x, z * 1.04);
  const island = smoothstep(238, 150, d);
  let h = -7 + island * 13;
  h += (fractalNoise(x * 0.011 + 40, z * 0.011 + 9, 11, 4) - 0.5) * 15 * island;
  h += (fractalNoise(x * 0.045, z * 0.045, 23, 3) - 0.5) * 2.6 * island;
  for (const p of PEAKS) {
    const pd = Math.hypot(x - p.x, z - p.z);
    const t = Math.max(0, 1 - pd / p.r);
    h += p.h * t * t * (3 - 2 * t);
  }
  // Volcano crater bowl.
  const crater = Math.hypot(x + 128, z + 148);
  if (crater < 17) h -= (17 - crater) * 0.55;
  // Mirror Lake basin.
  const lake = Math.hypot(x - 84, z - 28);
  h = lerp(-2.4, h, smoothstep(17, 34, lake));
  // Harbor bay cuts into the south shore.
  const bay = Math.hypot(x + 14, z - 196);
  h = lerp(-4.5, h, smoothstep(20, 52, bay));
  return h;
}

function segmentDistance(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
export function roadDistance(x, z) {
  let best = Infinity;
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const d = segmentDistance(x, z, road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]);
      if (d < best) best = d;
    }
  }
  return best;
}

const heightCache = new Map();
export function heightAt(x, z) {
  const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
  const hit = heightCache.get(key);
  if (hit !== undefined) return hit;
  let h = rawHeight(x, z);
  // Flatten a walkable bench along roads and around landmark plazas.
  const rd = roadDistance(x, z);
  if (rd < 7 && h > 0.4) {
    const bench = rawHeight(x, z) * 0.55 + 2.2;
    h = lerp(bench, h, smoothstep(2.6, 7, rd));
  }
  for (const l of LANDMARKS) {
    const d = Math.hypot(x - l.x, z - l.z);
    if (d < 17 && l.id !== 'volcano' && l.id !== 'snowpeak' && l.id !== 'lake') {
      const plaza = Math.max(1.6, rawHeight(l.x, l.z));
      h = lerp(plaza, h, smoothstep(9, 17, d));
    }
  }
  if (heightCache.size > 60000) heightCache.clear();
  heightCache.set(key, h);
  return h;
}
export function slopeAt(x, z) {
  const e = 1.6;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

const PALETTE = {
  deepSand: hexColor('#c9a86a'), sand: hexColor('#ecd29a'),
  grass: hexColor('#4c9c44'), grassDry: hexColor('#8ab854'),
  forestFloor: hexColor('#4c8a4a'), rock: hexColor('#8a7f74'),
  darkRock: hexColor('#5d564f'), snow: hexColor('#f4f8ff'),
  ash: hexColor('#4a403e'), lavaRock: hexColor('#6e3a2e'),
  road: hexColor('#e8cb92'), roadEdge: hexColor('#c9a668'),
  seabed: hexColor('#6f9a8a'), plaza: hexColor('#d9c49a'),
};
export function groundColor(x, z, h, slope) {
  const n = fractalNoise(x * 0.06 + 90, z * 0.06, 41, 3);
  let c;
  if (h < 0.25) c = mixColor(PALETTE.seabed, PALETTE.sand, smoothstep(-3.5, 0.25, h));
  else if (h < 1.5) c = mixColor(PALETTE.sand, PALETTE.grass, smoothstep(0.9, 1.9, h));
  else {
    c = mixColor(PALETTE.grass, PALETTE.grassDry, clamp(n * 1.3 - 0.25, 0, 1));
    const forest = Math.hypot(x + 138, z + 28);
    c = mixColor(PALETTE.forestFloor, c, smoothstep(34, 62, forest));
    c = mixColor(c, PALETTE.rock, smoothstep(0.55, 1.05, slope));
    c = mixColor(c, PALETTE.rock, smoothstep(15, 24, h) * 0.5);
    c = mixColor(c, PALETTE.snow, smoothstep(18, 26, h));
    const volcano = Math.hypot(x + 128, z + 148);
    c = mixColor(PALETTE.ash, c, smoothstep(30, 58, volcano));
    if (volcano < 15) c = mixColor(PALETTE.lavaRock, PALETTE.ash, smoothstep(6, 15, volcano));
    const rd = roadDistance(x, z);
    if (rd < 5.4 && h > 0.5) {
      const roadC = mixColor(PALETTE.road, PALETTE.roadEdge, clamp(n, 0, 1));
      c = mixColor(roadC, c, smoothstep(3.6, 5.4, rd));
    }
    for (const l of LANDMARKS) {
      if (l.id === 'village' || l.id === 'harbor' || l.id === 'shrine') {
        const d = Math.hypot(x - l.x, z - l.z);
        if (d < 13) c = mixColor(PALETTE.plaza, c, smoothstep(9.5, 13, d));
      }
    }
  }
  const vary = 0.94 + n * 0.12;
  return [clamp(c[0] * vary, 0, 1), clamp(c[1] * vary, 0, 1), clamp(c[2] * vary, 0, 1)];
}

// Build the terrain mesh into a GeometryBuilder. A 150x150 grid over the
// island keeps silhouettes smooth while staying one draw call.
export function buildTerrain(builder) {
  const N = 150, half = WORLD_SIZE / 2, step = WORLD_SIZE / N;
  const heights = [];
  for (let j = 0; j <= N; j++) {
    heights.push([]);
    for (let i = 0; i <= N; i++) {
      heights[j].push(heightAt(-half + i * step, -half + j * step));
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = -half + i * step, z = -half + j * step;
      const cx = x + step / 2, cz = z + step / 2;
      const h00 = heights[j][i], h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
      const hc = (h00 + h10 + h01 + h11) / 4;
      if (hc < -6.5) continue; // deep sea floor needs no triangles
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
      const c = groundColor(cx, cz, hc, slope);
      const a = [x, h00, z], b = [x + step, h10, z];
      const d = [x, h01, z + step], e = [x + step, h11, z + step];
      // Smooth vertex normals from the heightfield gradient: hills shade
      // as rolling forms instead of giant flat triangles.
      const nrm = (gx, gz) => {
        const e2 = step * 0.5;
        return [-(heightAt(gx + e2, gz) - heightAt(gx - e2, gz)) / step, 1,
          -(heightAt(gx, gz + e2) - heightAt(gx, gz - e2)) / step];
      };
      const na = nrm(x, z), nb = nrm(x + step, z);
      const nd = nrm(x, z + step), ne = nrm(x + step, z + step);
      builder.triN(a, d, b, na, nd, nb, c);
      builder.triN(b, d, e, nb, nd, ne, c);
    }
  }
}
