// Procedural geometry builder: every rock, roof and character limb in the
// game is assembled here from flat-shaded primitives with vertex colours.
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
  quad(a, b, c, d, color, emissive = 0) {
    this.tri(a, b, c, color, emissive);
    this.tri(a, c, d, color, emissive);
  }
  // Axis-aligned box centred at (x,y,z), optionally rotated. Faces get a
  // gentle baked shade so forms read even before the sun term applies.
  box(x, y, z, w, h, d, color, opts = {}) {
    const m = composeMatrix(x, y, z, opts.ry || 0, opts.rx || 0, opts.rz || 0);
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const e = opts.emissive || 0;
    const top = shadeColor(color, 1.08), side = color, dark = shadeColor(color, 0.82);
    this.quad(P(-hw, hh, -hd), P(-hw, hh, hd), P(hw, hh, hd), P(hw, hh, -hd), top, e);
    this.quad(P(-hw, -hh, hd), P(-hw, -hh, -hd), P(hw, -hh, -hd), P(hw, -hh, hd), dark, e);
    this.quad(P(-hw, -hh, hd), P(hw, -hh, hd), P(hw, hh, hd), P(-hw, hh, hd), side, e);
    this.quad(P(hw, -hh, -hd), P(-hw, -hh, -hd), P(-hw, hh, -hd), P(hw, hh, -hd), dark, e);
    this.quad(P(hw, -hh, hd), P(hw, -hh, -hd), P(hw, hh, -hd), P(hw, hh, hd), shadeColor(color, 0.94), e);
    this.quad(P(-hw, -hh, -hd), P(-hw, -hh, hd), P(-hw, hh, hd), P(-hw, hh, -hd), shadeColor(color, 0.9), e);
  }
  // Gabled roof prism: ridge runs along local Z, eaves overhang the walls.
  roof(x, y, z, w, h, d, color, ry = 0) {
    const m = composeMatrix(x, y, z, ry);
    const hw = w / 2, hd = d / 2;
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const lit = shadeColor(color, 1.05), dark = shadeColor(color, 0.8);
    this.quad(P(-hw, 0, -hd), P(-hw, 0, hd), P(0, h, hd), P(0, h, -hd), lit);
    this.quad(P(hw, 0, hd), P(hw, 0, -hd), P(0, h, -hd), P(0, h, hd), dark);
    this.tri(P(-hw, 0, hd), P(hw, 0, hd), P(0, h, hd), shadeColor(color, 0.92));
    this.tri(P(hw, 0, -hd), P(-hw, 0, -hd), P(0, h, -hd), shadeColor(color, 0.86));
  }
  cone(x, y, z, radius, h, color, segments = 8, opts = {}) {
    const m = composeMatrix(x, y, z, opts.ry || 0, opts.rx || 0, opts.rz || 0);
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const apex = P(0, h, 0);
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      const shade = 0.86 + 0.14 * Math.cos(a0 + 0.6);
      this.tri(P(Math.cos(a0) * radius, 0, Math.sin(a0) * radius),
        P(Math.cos(a1) * radius, 0, Math.sin(a1) * radius), apex,
        shadeColor(color, shade), opts.emissive || 0);
    }
  }
  cylinder(x, y, z, rTop, rBottom, h, color, segments = 10, opts = {}) {
    const m = composeMatrix(x, y, z, opts.ry || 0, opts.rx || 0, opts.rz || 0);
    const P = (px, py, pz) => transformPoint(m, px, py, pz);
    const e = opts.emissive || 0;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      const shade = 0.84 + 0.16 * Math.cos(a0 + 0.6);
      const c = shadeColor(color, shade);
      this.quad(
        P(Math.cos(a0) * rBottom, 0, Math.sin(a0) * rBottom),
        P(Math.cos(a1) * rBottom, 0, Math.sin(a1) * rBottom),
        P(Math.cos(a1) * rTop, h, Math.sin(a1) * rTop),
        P(Math.cos(a0) * rTop, h, Math.sin(a0) * rTop), c, e);
      if (opts.cap !== false) {
        this.tri(P(0, h, 0), P(Math.cos(a0) * rTop, h, Math.sin(a0) * rTop),
          P(Math.cos(a1) * rTop, h, Math.sin(a1) * rTop), shadeColor(color, 1.06), e);
      }
    }
  }
  sphere(x, y, z, radius, color, opts = {}) {
    const rings = opts.rings || 6, segs = opts.segments || 10;
    const sy = opts.scaleY || 1;
    const point = (ring, seg) => {
      const phi = (ring / rings) * Math.PI;
      const theta = (seg / segs) * Math.PI * 2;
      return [
        x + Math.sin(phi) * Math.cos(theta) * radius,
        y + Math.cos(phi) * radius * sy,
        z + Math.sin(phi) * Math.sin(theta) * radius,
      ];
    };
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const shade = 0.88 + 0.12 * Math.cos((s / segs) * Math.PI * 2 + 0.6);
        this.quad(point(r, s), point(r, s + 1), point(r + 1, s + 1), point(r + 1, s),
          shadeColor(color, shade), opts.emissive || 0);
      }
    }
  }
  // Flat disc lying on the ground: blob shadows, plazas, lily pads.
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
