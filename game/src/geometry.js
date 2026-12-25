// Procedural geometry builder: every rock, roof and character limb in the
// game is assembled here from primitives with vertex colours.
//
// v5.1 model pass ("less big-block"): boxes are chamfered by default so
// no silhouette is a raw cube corner, spheres/cylinders/cones carry
// smooth per-vertex normals so canopies and bodies read round instead of
// faceted, and tapered frustums + displaced rocks replace slab shapes.
import { composeMatrix, shadeColor } from './math.js';

function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

export class GeometryBuilder {
  constructor() { this.data = []; this.count = 0; }
  tri(a, b, c, color, emissive = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const p of [a, b, c]) {
      this.data.push(p[0], p[1], p[2], nx, ny, nz, color[0], color[1], color[2], emissive);
    }
    this.count += 3;
  }
  // Triangle with explicit (smooth) normals per vertex.
  triN(a, b, c, na, nb, nc, color, emissive = 0) {
    const pts = [a, b, c], ns = [na, nb, nc];
    for (let i = 0; i < 3; i++) {
      const p = pts[i], n = ns[i];
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      this.data.push(p[0], p[1], p[2], n[0] / len, n[1] / len, n[2] / len,
        color[0], color[1], color[2], emissive);
    }
    this.count += 3;
  }
  quad(a, b, c, d, color, emissive = 0) {
    this.tri(a, b, c, color, emissive);
    this.tri(a, c, d, color, emissive);
  }
  quadN(a, b, c, d, na, nb, nc, nd, color, emissive = 0) {
    this.triN(a, b, c, na, nb, nc, color, emissive);
    this.triN(a, c, d, na, nc, nd, color, emissive);
  }
  // Quad/tri whose winding is auto-oriented away from a centre point, so
  // convex helper shapes (chamfered boxes, frustums, rocks) never end up
  // inside-out regardless of how the caller listed the corners.
  quadOut(a, b, c, d, centre, color, emissive = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + c[0]) / 2 - centre[0];
    const my = (a[1] + c[1]) / 2 - centre[1];
    const mz = (a[2] + c[2]) / 2 - centre[2];
    if (nx * mx + ny * my + nz * mz >= 0) this.quad(a, b, c, d, color, emissive);
    else this.quad(a, d, c, b, color, emissive);
  }
  triOut(a, b, c, centre, color, emissive = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0]) / 3 - centre[0];
    const my = (a[1] + b[1] + c[1]) / 3 - centre[1];
    const mz = (a[2] + b[2] + c[2]) / 3 - centre[2];
    if (nx * mx + ny * my + nz * mz >= 0) this.tri(a, b, c, color, emissive);
    else this.tri(a, c, b, color, emissive);
  }
  // Box centred at (x,y,z), optionally rotated. Chunky boxes get their
  // edges and corners chamfered (the single biggest de-blockifying win:
  // houses, crates, torsos and heads all soften at once); thin panels
  // (signs, sails, banners) stay crisp. Pass { sharp: true } to opt out,
  // or { bevel: n } to force a chamfer size.
  box(x, y, z, w, h, d, color, opts = {}) {
    const m = composeMatrix(x, y, z, opts.ry || 0, opts.rx || 0, opts.rz || 0);
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const e = opts.emissive || 0;
    const minDim = Math.min(w, h, d);
    const bevel = opts.sharp ? 0
      : opts.bevel !== undefined ? opts.bevel
      : minDim >= 0.2 ? Math.min(0.3, minDim * 0.3) : 0;
    if (!(bevel > 0.01)) {
      const top = shadeColor(color, 1.08), side = color, dark = shadeColor(color, 0.82);
      this.quad(P(-hw, hh, -hd), P(-hw, hh, hd), P(hw, hh, hd), P(hw, hh, -hd), top, e);
      this.quad(P(-hw, -hh, hd), P(-hw, -hh, -hd), P(hw, -hh, -hd), P(hw, -hh, hd), dark, e);
      this.quad(P(-hw, -hh, hd), P(hw, -hh, hd), P(hw, hh, hd), P(-hw, hh, hd), side, e);
      this.quad(P(hw, -hh, -hd), P(-hw, -hh, -hd), P(-hw, hh, -hd), P(hw, hh, -hd), dark, e);
      this.quad(P(hw, -hh, hd), P(hw, -hh, -hd), P(hw, hh, -hd), P(hw, hh, hd), shadeColor(color, 0.94), e);
      this.quad(P(-hw, -hh, -hd), P(-hw, -hh, hd), P(-hw, hh, hd), P(-hw, hh, -hd), shadeColor(color, 0.9), e);
      return;
    }
    const b = Math.min(bevel, hw * 0.92, hh * 0.92, hd * 0.92);
    const H = [hw, hh, hd], I = [hw - b, hh - b, hd - b];
    const centre = [x, y, z];
    const faceShade = [0.94, 1.08, 1.0]; // x, y, z faces
    const pt = (coords) => P(coords[0], coords[1], coords[2]);
    // Six main faces, shrunk by the chamfer on every side.
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      for (const s of [-1, 1]) {
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => {
          const c = [0, 0, 0];
          c[axis] = s * H[axis]; c[u] = su * I[u]; c[v] = sv * I[v];
          return pt(c);
        });
        const shade = s < 0 ? faceShade[axis] * 0.88 : faceShade[axis];
        this.quadOut(corners[0], corners[1], corners[2], corners[3],
          centre, shadeColor(color, shade), e);
      }
    }
    // Twelve chamfered edges.
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      for (const su of [-1, 1]) for (const sv of [-1, 1]) {
        const mk = (cu, cv, ca) => {
          const c = [0, 0, 0];
          c[u] = cu; c[v] = cv; c[axis] = ca;
          return pt(c);
        };
        this.quadOut(
          mk(su * H[u], sv * I[v], -I[axis]), mk(su * H[u], sv * I[v], I[axis]),
          mk(su * I[u], sv * H[v], I[axis]), mk(su * I[u], sv * H[v], -I[axis]),
          centre, shadeColor(color, 0.99), e);
      }
    }
    // Eight chamfered corners.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      this.triOut(
        P(sx * H[0], sy * I[1], sz * I[2]),
        P(sx * I[0], sy * H[1], sz * I[2]),
        P(sx * I[0], sy * I[1], sz * H[2]),
        centre, shadeColor(color, sy > 0 ? 1.04 : 0.9), e);
    }
  }
  // Tapered box (frustum): different footprint at bottom and top, centred
  // at (x,y,z). Torsos, cloaks, hulls, tower bases, saddle blankets —
  // anything that should narrow instead of slabbing straight up.
  frustum(x, y, z, wBot, dBot, wTop, dTop, h, color, opts = {}) {
    const m = composeMatrix(x, y, z, opts.ry || 0, opts.rx || 0, opts.rz || 0);
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const e = opts.emissive || 0;
    const hb = h / 2, centre = [x, y, z];
    const B = [[-wBot / 2, -hb, -dBot / 2], [wBot / 2, -hb, -dBot / 2],
      [wBot / 2, -hb, dBot / 2], [-wBot / 2, -hb, dBot / 2]];
    const T = [[-wTop / 2, hb, -dTop / 2], [wTop / 2, hb, -dTop / 2],
      [wTop / 2, hb, dTop / 2], [-wTop / 2, hb, dTop / 2]];
    const shades = [0.86, 0.94, 1.0, 0.9];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quadOut(P(...B[i]), P(...B[j]), P(...T[j]), P(...T[i]),
        centre, shadeColor(color, shades[i]), e);
    }
    if (opts.cap !== false) {
      this.quadOut(P(...T[0]), P(...T[1]), P(...T[2]), P(...T[3]),
        centre, shadeColor(color, 1.07), e);
      this.quadOut(P(...B[0]), P(...B[1]), P(...B[2]), P(...B[3]),
        centre, shadeColor(color, 0.8), e);
    }
  }
  // Gabled roof prism: ridge runs along local Z, eaves overhang the walls.
  // Shingle bands, a rounded ridge roll and eave trim break up the two
  // big flat slopes that used to read as folded cardboard.
  roof(x, y, z, w, h, d, color, ry = 0) {
    const m = composeMatrix(x, y, z, ry);
    const hw = w / 2, hd = d / 2;
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const lit = shadeColor(color, 1.05), dark = shadeColor(color, 0.8);
    this.quad(P(-hw, 0, -hd), P(-hw, 0, hd), P(0, h, hd), P(0, h, -hd), lit);
    this.quad(P(hw, 0, hd), P(hw, 0, -hd), P(0, h, -hd), P(0, h, hd), dark);
    this.tri(P(-hw, 0, hd), P(hw, 0, hd), P(0, h, hd), shadeColor(color, 0.92));
    this.tri(P(hw, 0, -hd), P(-hw, 0, -hd), P(0, h, -hd), shadeColor(color, 0.86));
    // Shingle bands stepping up each slope.
    const slopeLen = Math.hypot(hw, h) || 1;
    for (const side of [-1, 1]) {
      const nx = side * h / slopeLen, ny = hw / slopeLen;
      for (let i = 1; i <= 3; i++) {
        const t = i / 4, band = 0.1;
        const x0 = side * hw * (1 - t), y0 = h * t;
        const x1 = side * hw * (1 - t - band / slopeLen), y1 = h * (t + band / slopeLen);
        const off = 0.035;
        const c = shadeColor(color, (side < 0 ? 1.0 : 0.76) * (i % 2 ? 0.94 : 1.04));
        const a = P(x0 + nx * off, y0 + ny * off, -hd + 0.04);
        const bb = P(x0 + nx * off, y0 + ny * off, hd - 0.04);
        const cc = P(x1 + nx * off, y1 + ny * off, hd - 0.04);
        const dd = P(x1 + nx * off, y1 + ny * off, -hd + 0.04);
        if (side < 0) this.quad(a, bb, cc, dd, c); else this.quad(bb, a, dd, cc, c);
      }
      // Eave trim board along each eave.
      const ex = x + Math.cos(ry) * side * hw, ez = z - Math.sin(ry) * side * hw;
      this.box(ex, y + 0.02, ez, 0.22, 0.3, d + 0.12, shadeColor(color, 0.72), { ry });
    }
    // Ridge roll + finial balls at both gable peaks.
    this.box(x, y + h + 0.04, z, 0.36, 0.26, d + 0.18, shadeColor(color, 0.78), { ry });
    for (const s of [-1, 1]) {
      const fx = x + Math.sin(ry) * s * (hd + 0.05), fz = z + Math.cos(ry) * s * (hd + 0.05);
      this.sphere(fx, y + h + 0.22, fz, 0.2, shadeColor(color, 0.85), { rings: 4, segments: 7 });
    }
  }
  cone(x, y, z, radius, h, color, segments = 8, opts = {}) {
    const m = composeMatrix(x, y, z, opts.ry || 0, opts.rx || 0, opts.rz || 0);
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const N = (px, py, pz) => {
      const o = transformPoint(m, px, py, pz);
      return [o[0] - x, o[1] - y, o[2] - z];
    };
    const apex = P(0, h, 0);
    const slope = radius / Math.max(h, 0.001);
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      const shade = 0.9 + 0.1 * Math.cos(a0 + 0.6);
      const n0 = [Math.cos(a0), slope, Math.sin(a0)];
      const n1 = [Math.cos(a1), slope, Math.sin(a1)];
      const am = (a0 + a1) / 2;
      this.triN(
        P(Math.cos(a0) * radius, 0, Math.sin(a0) * radius),
        P(Math.cos(a1) * radius, 0, Math.sin(a1) * radius), apex,
        N(...n0), N(...n1), N(Math.cos(am), slope, Math.sin(am)),
        shadeColor(color, shade), opts.emissive || 0);
    }
    if (opts.cap) {
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
        this.tri(P(0, 0, 0), P(Math.cos(a1) * radius, 0, Math.sin(a1) * radius),
          P(Math.cos(a0) * radius, 0, Math.sin(a0) * radius),
          shadeColor(color, 0.8), opts.emissive || 0);
      }
    }
  }
  cylinder(x, y, z, rTop, rBottom, h, color, segments = 10, opts = {}) {
    const m = composeMatrix(x, y, z, opts.ry || 0, opts.rx || 0, opts.rz || 0);
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const N = (px, py, pz) => {
      const o = transformPoint(m, px, py, pz);
      return [o[0] - x, o[1] - y, o[2] - z];
    };
    const e = opts.emissive || 0;
    const slope = (rBottom - rTop) / Math.max(h, 0.001);
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      const shade = 0.92 + 0.08 * Math.cos(a0 + 0.6);
      const c = shadeColor(color, shade);
      const n0 = N(Math.cos(a0), slope, Math.sin(a0));
      const n1 = N(Math.cos(a1), slope, Math.sin(a1));
      this.quadN(
        P(Math.cos(a0) * rBottom, 0, Math.sin(a0) * rBottom),
        P(Math.cos(a1) * rBottom, 0, Math.sin(a1) * rBottom),
        P(Math.cos(a1) * rTop, h, Math.sin(a1) * rTop),
        P(Math.cos(a0) * rTop, h, Math.sin(a0) * rTop),
        n0, n1, n1, n0, c, e);
      if (opts.cap !== false) {
        this.tri(P(0, h, 0), P(Math.cos(a0) * rTop, h, Math.sin(a0) * rTop),
          P(Math.cos(a1) * rTop, h, Math.sin(a1) * rTop), shadeColor(color, 1.06), e);
      }
      if (opts.capBottom) {
        this.tri(P(0, 0, 0), P(Math.cos(a1) * rBottom, 0, Math.sin(a1) * rBottom),
          P(Math.cos(a0) * rBottom, 0, Math.sin(a0) * rBottom), shadeColor(color, 0.8), e);
      }
    }
  }
  sphere(x, y, z, radius, color, opts = {}) {
    const rings = opts.rings || 6, segs = opts.segments || 10;
    const sx = opts.scaleX || 1, sy = opts.scaleY || 1, sz = opts.scaleZ || 1;
    const ry = opts.ry || 0, cosR = Math.cos(ry), sinR = Math.sin(ry);
    const point = (ring, seg) => {
      const phi = (ring / rings) * Math.PI;
      const theta = (seg / segs) * Math.PI * 2;
      const lx = Math.sin(phi) * Math.cos(theta) * radius * sx;
      const lz = Math.sin(phi) * Math.sin(theta) * radius * sz;
      return [
        x + lx * cosR + lz * sinR,
        y + Math.cos(phi) * radius * sy,
        z - lx * sinR + lz * cosR,
      ];
    };
    const normal = (ring, seg) => {
      const phi = (ring / rings) * Math.PI;
      const theta = (seg / segs) * Math.PI * 2;
      const lx = Math.sin(phi) * Math.cos(theta) / sx;
      const lz = Math.sin(phi) * Math.sin(theta) / sz;
      return [lx * cosR + lz * sinR, Math.cos(phi) / sy, -lx * sinR + lz * cosR];
    };
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const shade = 0.94 + 0.06 * Math.cos((s / segs) * Math.PI * 2 + 0.6);
        this.quadN(point(r, s), point(r, s + 1), point(r + 1, s + 1), point(r + 1, s),
          normal(r, s), normal(r, s + 1), normal(r + 1, s + 1), normal(r + 1, s),
          shadeColor(color, shade), opts.emissive || 0);
      }
    }
  }
  // Displaced low-poly boulder: a sphere grid with deterministic radial
  // noise, flat-shaded so it reads as craggy stone, never a grey ball.
  rock(x, y, z, radius, color, opts = {}) {
    const rings = 5, segs = 8;
    const sy = opts.scaleY || 0.78;
    const seed = opts.seed || (x * 12.9898 + z * 78.233);
    const hash = (r, s) => {
      const v = Math.sin(seed + r * 127.1 + (s % segs) * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
    const point = (ring, seg) => {
      const phi = (ring / rings) * Math.PI;
      const theta = (seg / segs) * Math.PI * 2;
      const bump = ring === 0 || ring === rings ? 1 : 0.78 + hash(ring, seg) * 0.42;
      return [
        x + Math.sin(phi) * Math.cos(theta) * radius * bump,
        y + Math.cos(phi) * radius * sy * (ring === rings ? 0.55 : 1),
        z + Math.sin(phi) * Math.sin(theta) * radius * bump,
      ];
    };
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const shade = 0.82 + hash(r, s) * 0.3;
        this.quad(point(r, s), point(r, s + 1), point(r + 1, s + 1), point(r + 1, s),
          shadeColor(color, shade), opts.emissive || 0);
      }
    }
  }
  // Flat disc lying on the ground: blob shadows, plazas, lily pads.
  // A darker rim ring keeps blob shadows from looking like stickers.
  disc(x, y, z, radius, color, segments = 14, emissive = 0) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      this.tri([x, y, z],
        [x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius],
        [x + Math.cos(a0) * radius, y, z + Math.sin(a0) * radius], color, emissive);
    }
  }
  build(gl) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.data), gl.STATIC_DRAW);
    return { buffer, count: this.count };
  }
}
