// Maps that match the world: the island is painted once from the same
// heightfield the 3D terrain uses, then roads, landmarks, lanterns,
// the quest marker and the player are drawn over it.
import { WORLD_SIZE, LANDMARKS, ROADS, heightAt } from './world.js';

let islandCanvas = null;
function paintIsland() {
  if (islandCanvas) return islandCanvas;
  const S = 360;
  islandCanvas = document.createElement('canvas');
  islandCanvas.width = S; islandCanvas.height = S;
  const ctx = islandCanvas.getContext('2d');
  const img = ctx.createImageData(S, S);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const x = (i / S - 0.5) * WORLD_SIZE;
      const z = (j / S - 0.5) * WORLD_SIZE;
      const h = heightAt(x, z);
      let r, g, b;
      if (h < -2) { r = 38; g = 92; b = 128; }
      else if (h < 0.2) { r = 84; g = 150; b = 178; }
      else if (h < 1.4) { r = 236; g = 210; b = 154; }
      else if (h < 12) { r = 105; g = 180; b = 85; }
      else if (h < 24) { r = 128; g = 150; b = 96; }
      else if (h < 34) { r = 150; g = 140; b = 128; }
      else { r = 244; g = 248; b = 255; }
      const volcano = Math.hypot(x + 128, z + 148);
      if (volcano < 26 && h > 8) { r = 96; g = 74; b = 66; }
      if (volcano < 9) { r = 255; g = 110; b = 40; }
      const o = (j * S + i) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const toPx = (x, z) => [(x / WORLD_SIZE + 0.5) * S, (z / WORLD_SIZE + 0.5) * S];
  ctx.strokeStyle = 'rgba(200,161,101,0.95)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (const road of ROADS) {
    ctx.beginPath();
    road.forEach(([x, z], i) => {
      const [px, py] = toPx(x, z);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
  return islandCanvas;
}

export function drawMap(canvas, state, opts = {}) {
  const ctx = canvas.getContext('2d');
  const S = canvas.width;
  const island = paintIsland();
  ctx.clearRect(0, 0, S, S);
  const toPx = (x, z) => [(x / WORLD_SIZE + 0.5) * S, (z / WORLD_SIZE + 0.5) * S];
  let project;
  if (opts.follow) {
    // Circular minimap follows the player, north stays up.
    const view = 190; // world units across the minimap
    const scale = S / view;
    const srcSize = view / WORLD_SIZE * island.width;
    const srcX = (state.player.x / WORLD_SIZE + 0.5) * island.width - srcSize / 2;
    const srcY = (state.player.z / WORLD_SIZE + 0.5) * island.height - srcSize / 2;
    ctx.fillStyle = '#265c80';
    ctx.fillRect(0, 0, S, S);
    ctx.drawImage(island, srcX, srcY, srcSize, srcSize, 0, 0, S, S);
    project = (x, z) => [S / 2 + (x - state.player.x) * scale, S / 2 + (z - state.player.z) * scale];
  } else {
    ctx.drawImage(island, 0, 0, S, S);
    project = toPx;
  }
  // Lanterns: lit ones glow gold, dark ones are grey.
  for (const l of state.lanterns) {
    const [px, py] = project(l.x, l.z);
    if (px < -10 || py < -10 || px > S + 10 || py > S + 10) continue;
    ctx.beginPath();
    ctx.arc(px, py, opts.follow ? 4.5 : 6, 0, Math.PI * 2);
    ctx.fillStyle = l.lit ? '#ffb03a' : '#6f675e';
    ctx.fill();
    ctx.strokeStyle = '#fff8ea'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  // Untaken star shards: cyan dots, so exploration targets are visible
  // on the minimap nearby and on the big map everywhere.
  if (state.shards) {
    for (const sh of state.shards) {
      if (sh.taken) continue;
      const [sx, sy] = project(sh.x, sh.z);
      if (sx < 6 || sy < 6 || sx > S - 6 || sy > S - 6) continue;
      ctx.beginPath(); ctx.arc(sx, sy, opts.follow ? 3.4 : 3, 0, Math.PI * 2);
      ctx.fillStyle = '#7fe3e0'; ctx.fill();
      ctx.strokeStyle = 'rgba(20,60,60,.8)'; ctx.lineWidth = 1.1; ctx.stroke();
    }
  }
  // Wind rings: hollow cyan hoops (green once flown); moths: gold dots.
  if (state.rings) {
    for (const r of state.rings) {
      const [rx, ry] = project(r.x, r.z);
      if (rx < 6 || ry < 6 || rx > S - 6 || ry > S - 6) continue;
      ctx.beginPath(); ctx.arc(rx, ry, opts.follow ? 4.6 : 4.2, 0, Math.PI * 2);
      ctx.strokeStyle = r.cleared ? '#5da653' : '#1f9db8'; ctx.lineWidth = 2.2; ctx.stroke();
    }
  }
  if (state.moths) {
    for (const m of state.moths) {
      if (m.taken) continue;
      const [mx, my] = project(m.x, m.z);
      if (mx < 6 || my < 6 || mx > S - 6 || my > S - 6) continue;
      ctx.beginPath(); ctx.arc(mx, my, opts.follow ? 3.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffb03a'; ctx.fill();
      ctx.strokeStyle = 'rgba(122,59,30,.85)'; ctx.lineWidth = 1.1; ctx.stroke();
    }
  }
  // Gather nodes: green herb dots, cyan crystal diamonds (big map +
  // nearby minimap), boss crown, event star, pony.
  if (state.herbs) for (const h of state.herbs) {
    if (h.taken) continue;
    const [hx, hy] = project(h.x, h.z);
    if (hx < 5 || hy < 5 || hx > S - 5 || hy > S - 5) continue;
    ctx.beginPath(); ctx.arc(hx, hy, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#57b84a'; ctx.fill();
  }
  if (state.crystals) for (const c of state.crystals) {
    if (c.taken) continue;
    const [cx, cy] = project(c.x, c.z);
    if (cx < 5 || cy < 5 || cx > S - 5 || cy > S - 5) continue;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 4); ctx.lineTo(cx + 3, cy); ctx.lineTo(cx, cy + 4); ctx.lineTo(cx - 3, cy);
    ctx.closePath(); ctx.fillStyle = '#54d8e8'; ctx.fill();
    ctx.strokeStyle = 'rgba(20,60,60,.8)'; ctx.lineWidth = 1; ctx.stroke();
  }
  if (!state.bossDefeated) {
    const [bx, by] = project(18, -150);
    if (bx > 8 && by > 8 && bx < S - 8 && by < S - 8) {
      ctx.font = `${opts.follow ? 13 : 15}px Verdana, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('👑', bx, by + 5);
    }
  }
  if (state.eventMarker) {
    const [ex, ey] = project(state.eventMarker.x, state.eventMarker.z);
    if (ex > 8 && ey > 8 && ex < S - 8 && ey < S - 8) {
      ctx.font = 'bold 16px Verdana, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd23c'; ctx.fillText('★', ex, ey + 6);
    }
  }
  // Villagers: small teal-ringed dots, so people are findable too.
  if (state.npcs) {
    for (const n of state.npcs) {
      const [nx, ny] = project(n.x, n.z);
      if (nx < 6 || ny < 6 || nx > S - 6 || ny > S - 6) continue;
      ctx.beginPath(); ctx.arc(nx, ny, opts.follow ? 3.6 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#fff8ea'; ctx.fill();
      ctx.strokeStyle = '#2e7d7b'; ctx.lineWidth = 1.6; ctx.stroke();
    }
  }
  // Landmark icons and names on the big map.
  if (!opts.follow) {
    ctx.font = 'bold 15px Verdana, sans-serif';
    ctx.textAlign = 'center';
    for (const l of LANDMARKS) {
      const [px, py] = project(l.x, l.z);
      ctx.fillStyle = 'rgba(46,36,24,0.9)';
      ctx.fillText(l.icon, px, py - 8);
      ctx.font = '11px Verdana, sans-serif';
      ctx.fillStyle = 'rgba(46,36,24,0.85)';
      ctx.fillText(l.name, px, py + 16);
      ctx.font = 'bold 15px Verdana, sans-serif';
    }
  }
  // Quest marker: a pulsing gold diamond.
  if (state.questTarget) {
    const [px, py] = project(state.questTarget.x, state.questTarget.z);
    if (px > -20 && py > -20 && px < S + 20 && py < S + 20) {
      const r = (opts.follow ? 7 : 10) + Math.sin(state.time * 4) * 1.6;
      ctx.beginPath();
      ctx.moveTo(px, py - r); ctx.lineTo(px + r * 0.7, py);
      ctx.lineTo(px, py + r); ctx.lineTo(px - r * 0.7, py);
      ctx.closePath();
      ctx.fillStyle = '#ffd23c'; ctx.fill();
      ctx.strokeStyle = '#7a3b1e'; ctx.lineWidth = 2; ctx.stroke();
    } else if (opts.follow) {
      // Edge arrow pointing toward the objective.
      const ang = Math.atan2(py - S / 2, px - S / 2);
      const ex = S / 2 + Math.cos(ang) * (S / 2 - 14);
      const ey = S / 2 + Math.sin(ang) * (S / 2 - 14);
      ctx.save();
      ctx.translate(ex, ey); ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(9, 0); ctx.lineTo(-6, -6); ctx.lineTo(-6, 6); ctx.closePath();
      ctx.fillStyle = '#ffd23c'; ctx.fill();
      ctx.strokeStyle = '#7a3b1e'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.restore();
    }
  }
  // Player arrow, pointing along the hero's facing. Map axes: +x is
  // right (east), +z is down (south), so north (-z) is up. Facing is
  // (sin heading, cos heading) in world (x, z), i.e. the same vector
  // in map pixels. The arrow shape points up (0, -1); rotating it by
  // theta aims it at (sin theta, -cos theta), so theta = PI - heading
  // (heading PI = facing north = arrow up; heading PI/2 = east =
  // arrow right). An extra + PI here aimed it exactly backwards.
  const [px, py] = project(state.player.x, state.player.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.PI - state.player.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7);
  ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.strokeStyle = '#2e7d7b'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,248,234,0.95)';
  ctx.font = 'bold 15px Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', S / 2, 20);
}
