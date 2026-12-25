// Tiny WebGL renderer written for this game: one lit vertex-colour shader
// with sun, hemisphere ambient, distance fog and an emissive channel, plus
// a gradient sky dome and a points pass for particles and rain.
import { mat4Multiply, mat4Identity } from './math.js';
const VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec4 aColor;
uniform mat4 uMVP;
uniform mat4 uModel;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec4 vColor;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNormal);
  vColor = aColor;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;
const FRAG = `
precision mediump float;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec4 vColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
uniform vec3 uCameraPos;
uniform float uAlpha;
void main() {
  vec3 n = normalize(vNormal);
  // Half-Lambert wrap: light bleeds a little around silhouettes, so
  // curved/chamfered forms shade in a gradient instead of snapping
  // between flat lit/unlit facets (the old "big block" look).
  float wrap = clamp(dot(n, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
  float diff = pow(wrap, 1.7);
  float hemi = 0.5 + 0.5 * n.y;
  vec3 light = uAmbient * (0.75 + 0.45 * hemi) + uSunColor * diff;
  vec3 col = vColor.rgb * light + vColor.rgb * vColor.a;
  // Warm rim light separates models from the background at glancing
  // angles; a whisper of sun specular gives roofs/water a sheen.
  vec3 viewDir = normalize(uCameraPos - vWorld);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
  col += uSunColor * rim * 0.10;
  vec3 halfVec = normalize(uSunDir + viewDir);
  col += uSunColor * pow(max(dot(n, halfVec), 0.0), 42.0) * 0.07;
  // Gentle saturation + warmth lift: flat-shaded colours read vivid
  // instead of washed out, without touching the palette itself.
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, 1.08) * vec3(1.02, 1.0, 0.98);
  float dist = length(vWorld - uCameraPos);
  float fog = smoothstep(uFogRange.x, uFogRange.y, dist);
  col = mix(col, uFogColor, fog);
  gl_FragColor = vec4(col, uAlpha);
}`;
const SKY_VERT = `
attribute vec3 aPos;
uniform mat4 uMVP;
varying vec3 vDir;
void main() {
  vDir = aPos;
  vec4 p = uMVP * vec4(aPos, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FRAG = `
precision mediump float;
varying vec3 vDir;
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uSunDir;
uniform vec3 uSunGlow;
uniform float uStars;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.08, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(max(h, 0.0), 0.42));
  float sunAmount = max(dot(d, uSunDir), 0.0);
  col += uSunGlow * (pow(sunAmount, 350.0) * 2.2 + pow(sunAmount, 24.0) * 0.45 + pow(sunAmount, 6.0) * 0.18);
  if (uStars > 0.01 && d.y > 0.02) {
    vec3 cell = floor(d * 90.0);
    float star = step(0.997, hash(cell)) * uStars * smoothstep(0.02, 0.35, d.y);
    col += vec3(star);
  }
  gl_FragColor = vec4(col, 1.0);
}`;
const POINT_VERT = `
attribute vec3 aPos;
attribute vec4 aColor;
attribute float aSize;
uniform mat4 uMVP;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 p = uMVP * vec4(aPos, 1.0);
  gl_PointSize = aSize * 140.0 / max(1.0, -p.z);
  gl_Position = p;
}`;
const POINT_FRAG = `
precision mediump float;
varying vec4 vColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.08, length(d)) * vColor.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor.rgb, a);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}
function program(gl, vert, frag) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  const uniforms = {};
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { program: p, uniforms };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL is not available in this browser.');
    this.gl = gl;
    this.lit = program(gl, VERT, FRAG);
    this.sky = program(gl, SKY_VERT, SKY_FRAG);
    this.points = program(gl, POINT_VERT, POINT_FRAG);
    this.skyBuffer = this.makeSkyBuffer();
    this.pointBuffer = gl.createBuffer();
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.resize();
  }
  makeSkyBuffer() {
    const gl = this.gl;
    const verts = [];
    const rings = 12, segs = 24;
    const point = (r, s) => {
      const phi = (r / rings) * Math.PI;
      const theta = (s / segs) * Math.PI * 2;
      return [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
    };
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        verts.push(...point(r, s), ...point(r + 1, s), ...point(r, s + 1));
        verts.push(...point(r, s + 1), ...point(r + 1, s), ...point(r + 1, s + 1));
      }
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    return { buffer, count: verts.length / 3 };
  }
  resize() {
    // Cap the pixel ratio: at phone DPR 3 the extra pixels cost far more
    // frame time than they add sharpness, and a lower, steadier frame
    // rate reads as smoother movement. Coarse-pointer (touch) screens
    // get 1.5, desktop 2.
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.aspect = this.canvas.width / Math.max(1, this.canvas.height);
  }
  drawSky(viewProj, palette, sunDir) {
    const gl = this.gl;
    gl.useProgram(this.sky.program);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    const u = this.sky.uniforms;
    gl.uniformMatrix4fv(u.uMVP, false, viewProj);
    gl.uniform3fv(u.uHorizon, palette.horizon);
    gl.uniform3fv(u.uZenith, palette.zenith);
    gl.uniform3fv(u.uSunDir, sunDir);
    gl.uniform3fv(u.uSunGlow, palette.sunGlow);
    gl.uniform1f(u.uStars, palette.stars);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer.buffer);
    const loc = gl.getAttribLocation(this.sky.program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, this.skyBuffer.count);
    gl.disableVertexAttribArray(loc);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }
  beginLit(viewProj, palette, sunDir, cameraPos) {
    const gl = this.gl;
    gl.useProgram(this.lit.program);
    const u = this.lit.uniforms;
    this.viewProj = viewProj;
    gl.uniform3fv(u.uSunDir, sunDir);
    gl.uniform3fv(u.uSunColor, palette.sun);
    gl.uniform3fv(u.uAmbient, palette.ambient);
    gl.uniform3fv(u.uFogColor, palette.fog);
    gl.uniform2f(u.uFogRange, palette.fogNear, palette.fogFar);
    gl.uniform3fv(u.uCameraPos, cameraPos);
    gl.uniform1f(u.uAlpha, 1);
    this.attribs = {
      pos: gl.getAttribLocation(this.lit.program, 'aPos'),
      normal: gl.getAttribLocation(this.lit.program, 'aNormal'),
      color: gl.getAttribLocation(this.lit.program, 'aColor'),
    };
    for (const loc of Object.values(this.attribs)) gl.enableVertexAttribArray(loc);
  }
  // Upload a freshly built GeometryBuilder (characters, boat, shards)
  // into a reusable dynamic buffer and draw it in world space.
  drawDynamic(builder) {
    const gl = this.gl;
    if (!this.dynamicBuffer) this.dynamicBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(builder.data), gl.DYNAMIC_DRAW);
    const model = mat4Identity();
    gl.uniformMatrix4fv(this.lit.uniforms.uMVP, false, mat4Multiply(this.viewProj, model));
    gl.uniformMatrix4fv(this.lit.uniforms.uModel, false, model);
    const stride = 10 * 4;
    gl.vertexAttribPointer(this.attribs.pos, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(this.attribs.normal, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.vertexAttribPointer(this.attribs.color, 4, gl.FLOAT, false, stride, 6 * 4);
    gl.drawArrays(gl.TRIANGLES, 0, builder.count);
  }
  drawMesh(mesh, model) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.lit.uniforms.uMVP, false, mat4Multiply(this.viewProj, model));
    gl.uniformMatrix4fv(this.lit.uniforms.uModel, false, model);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    const stride = 10 * 4;
    gl.vertexAttribPointer(this.attribs.pos, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(this.attribs.normal, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.vertexAttribPointer(this.attribs.color, 4, gl.FLOAT, false, stride, 6 * 4);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
  setAlpha(a) {
    const gl = this.gl;
    if (a < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    else { gl.disable(gl.BLEND); gl.depthMask(true); }
    gl.uniform1f(this.lit.uniforms.uAlpha, a);
  }
  endLit() {
    const gl = this.gl;
    for (const loc of Object.values(this.attribs)) gl.disableVertexAttribArray(loc);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
  drawPoints(viewProj, data, count) {
    if (!count) return;
    const gl = this.gl;
    gl.useProgram(this.points.program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniformMatrix4fv(this.points.uniforms.uMVP, false, viewProj);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const pos = gl.getAttribLocation(this.points.program, 'aPos');
    const color = gl.getAttribLocation(this.points.program, 'aColor');
    const size = gl.getAttribLocation(this.points.program, 'aSize');
    gl.enableVertexAttribArray(pos);
    gl.enableVertexAttribArray(color);
    gl.enableVertexAttribArray(size);
    const stride = 8 * 4;
    gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(color, 4, gl.FLOAT, false, stride, 3 * 4);
    gl.vertexAttribPointer(size, 1, gl.FLOAT, false, stride, 7 * 4);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.disableVertexAttribArray(pos);
    gl.disableVertexAttribArray(color);
    gl.disableVertexAttribArray(size);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
}
