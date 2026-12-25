// Small math helpers shared by every system in Ember Isles.
export const TAU = Math.PI * 2;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export function angleLerp(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}
// Frame-rate independent exponential damping: damp(a,b,lambda,dt) moves
// a toward b with time constant 1/lambda seconds, identically at any fps
// (unlike lerp(a,b,dt*k), whose feel changes with the frame rate).
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export function angleDamp(a, b, lambda, dt) {
  return a + angleDelta(a, b) * (1 - Math.exp(-lambda * dt));
}
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
// Column-major 4x4 matrices, the layout WebGL expects.
export function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
export function mat4Multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
export function mat4Perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f;
  o[10] = (far + near) / (near - far); o[11] = -1;
  o[14] = (2 * far * near) / (near - far);
  return o;
}
export function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1; zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1; xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const o = mat4Identity();
  o[0] = xx; o[4] = xy; o[8] = xz;
  o[1] = yx; o[5] = yy; o[9] = yz;
  o[2] = zx; o[6] = zy; o[10] = zz;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  return o;
}
export function mat4Translate(x, y, z) {
  const o = mat4Identity(); o[12] = x; o[13] = y; o[14] = z; return o;
}
export function mat4RotateY(a) {
  const c = Math.cos(a), s = Math.sin(a), o = mat4Identity();
  o[0] = c; o[8] = s; o[2] = -s; o[10] = c; return o;
}
export function mat4RotateX(a) {
  const c = Math.cos(a), s = Math.sin(a), o = mat4Identity();
  o[5] = c; o[9] = s; o[6] = -s; o[10] = c; return o;
}
export function mat4RotateZ(a) {
  const c = Math.cos(a), s = Math.sin(a), o = mat4Identity();
  o[0] = c; o[4] = s; o[1] = -s; o[5] = c; return o;
}
export function mat4Scale(x, y, z) {
  const o = mat4Identity(); o[0] = x; o[5] = y; o[10] = z; return o;
}
// Compose translate * rotY * rotX * rotZ * scale in one call for entity parts.
export function composeMatrix(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  let m = mat4Translate(x, y, z);
  if (ry) m = mat4Multiply(m, mat4RotateY(ry));
  if (rx) m = mat4Multiply(m, mat4RotateX(rx));
  if (rz) m = mat4Multiply(m, mat4RotateZ(rz));
  if (sx !== 1 || sy !== 1 || sz !== 1) m = mat4Multiply(m, mat4Scale(sx, sy, sz));
  return m;
}
export function hexColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function mixColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
export function shadeColor(c, f) {
  return [clamp(c[0] * f, 0, 1), clamp(c[1] * f, 0, 1), clamp(c[2] * f, 0, 1)];
}
