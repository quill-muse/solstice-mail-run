// Rendering the golden-hour valley: a painted sky with the sun going down
// over the sea, a heightfield ground mesh coloured field by field, then
// villages, trees, boats, landmarks, the runway and the glowing mail
// rings, all projected from the chase camera and painter-sorted by depth.
// Everything is canvas 2D, drawn fresh each frame; no images, no assets.

import {
  BOATS, BRIDGE, HOUSES, LANDMARKS, ROADS, ROOF_COLORS, RUNWAY, TREES,
  WALL_COLORS, groundColor, riverX, terrainHeight,
} from './terrain.js';
import { drawParcel } from './aircraft.js';
import {
  clamp, fbm, forwardOf, hash2, lerp, mixColor, rightOf, shadeColor, wrapAngle,
} from './util.js';

const HORIZON_FOG = [240, 190, 142];
const SUN_HEADING = -0.95; // west-northwest: the solstice sunset over the sea

// The chase camera: behind and a little above the plane, lagging its turns
// so the world swings gently instead of snapping. project() turns a world
// point into screen space, or null when it is behind the camera.
export function createCamera(plane, cam, width, height, shake, time) {
  const focal = height * 1.04;
  const cx = width / 2;
  const cy = height * 0.52;
  const horizonY = height * 0.442 + Math.sin(cam.pitch) * focal * 0.82;
  const fwd = forwardOf(cam.heading);
  const right = rightOf(cam.heading);
  const camDist = 47 * (cam.distance || 1);
  const camX = plane.x - fwd.x * camDist;
  const camZ = plane.z - fwd.z * camDist;
  const camAlt = plane.alt + 6.5 * (cam.distance || 1) - Math.sin(cam.pitch) * 10;
  const shakeX = shake > 0 ? Math.sin(time * 71) * shake * 7 : 0;
  const shakeY = shake > 0 ? Math.cos(time * 83) * shake * 5 : 0;
  const cosR = Math.cos(-cam.roll);
  const sinR = Math.sin(-cam.roll);

  function project(x, y, z) {
    const dx = x - camX;
    const dz = z - camZ;
    const depth = dx * fwd.x + dz * fwd.z;
    if (depth < 2) return null;
    const lateral = dx * right.x + dz * right.z;
    let sx = cx + (lateral / depth) * focal;
    let sy = horizonY - ((y - camAlt) / depth) * focal;
    // Bank: the world tilts against the plane's roll.
    const rx = sx - cx;
    const ry = sy - cy;
    sx = cx + rx * cosR - ry * sinR + shakeX;
    sy = cy + rx * sinR + ry * cosR + shakeY;
    return { x: sx, y: sy, depth, scale: focal / depth };
  }

  return {
    project, focal, cx, cy, horizonY, camX, camZ, camAlt,
    heading: cam.heading, roll: cam.roll, width, height,
  };
}

export function renderScene(ctx, camera, view) {
  const { width: W, height: H } = camera;
  drawSky(ctx, camera, view.time);
  drawDistantRidges(ctx, camera);
  drawGroundMesh(ctx, camera, view.time);
  drawRoads(ctx, camera);
  drawRunway(ctx, camera, view);
  drawBridge(ctx, camera);
  drawObjects(ctx, camera, view);
  drawLegTarget(ctx, camera, view);
  drawParcelsAndParticles(ctx, camera, view);
  drawPlaneShadow(ctx, camera, view.plane);
  drawClouds(ctx, camera, view.time);
  drawBirds(ctx, camera, view);
  drawAtmosphere(ctx, camera, view);
}

// ---- Sky -----------------------------------------------------------------

function drawSky(ctx, camera, time) {
  const { width: W, horizonY } = camera;
  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizonY * 1.15));
  sky.addColorStop(0, '#27456e');
  sky.addColorStop(0.34, '#5d84ad');
  sky.addColorStop(0.62, '#c99a7a');
  sky.addColorStop(0.86, '#f4bd7e');
  sky.addColorStop(1, '#f9dcab');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, Math.max(horizonY, 0) + 2);
  // Below the horizon line the ground mesh takes over; paint a fog base so
  // any gap at the mesh edge reads as haze, not a hole.
  ctx.fillStyle = mixColor(HORIZON_FOG, [214, 164, 116], 0.4);
  ctx.fillRect(0, Math.max(horizonY, 0), W, camera.height - horizonY);

  // Early stars up high, away from the sunset.
  ctx.save();
  for (let i = 0; i < 70; i++) {
    const sx = hash2(i, 71) * W;
    const sy = hash2(i, 73) * horizonY * 0.42;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.7 + i * 2.3));
    ctx.globalAlpha = 0.5 * tw * (1 - sy / (horizonY * 0.5 + 1));
    ctx.fillStyle = '#eef3ff';
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.restore();

  // The sun, low over the sea to the west-northwest.
  const rel = wrapAngle(SUN_HEADING - camera.heading);
  if (Math.abs(rel) < 1.35) {
    const sx = camera.cx + Math.tan(rel) * camera.focal;
    const sy = horizonY - camera.height * 0.085;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, camera.height * 0.62);
    glow.addColorStop(0, 'rgba(255,214,150,0.85)');
    glow.addColorStop(0.25, 'rgba(255,178,102,0.42)');
    glow.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, horizonY + 40);
    const disc = ctx.createRadialGradient(sx, sy, 0, sx, sy, camera.height * 0.052);
    disc.addColorStop(0, '#fff6dc');
    disc.addColorStop(0.8, '#ffd98f');
    disc.addColorStop(1, 'rgba(255,190,110,0.15)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sx, sy, camera.height * 0.052, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDistantRidges(ctx, camera) {
  const { width: W, horizonY } = camera;
  const layers = [
    { amp: 0.13, base: 0.01, color: 'rgba(96,92,128,0.38)', seed: 3.1, freq: 1.6 },
    { amp: 0.08, base: 0.002, color: 'rgba(74,84,104,0.5)', seed: 8.7, freq: 2.6 },
  ];
  for (const layer of layers) {
    ctx.beginPath();
    ctx.moveTo(-4, horizonY + 3);
    for (let sx = -4; sx <= W + 4; sx += 14) {
      const bearing = camera.heading + Math.atan((sx - camera.cx) / camera.focal);
      const n = fbm(Math.cos(bearing) * layer.freq + layer.seed, Math.sin(bearing) * layer.freq);
      const ridgeH = camera.height * (layer.base + Math.max(0, n - 0.34) * layer.amp * 2.1);
      ctx.lineTo(sx, horizonY - ridgeH + camera.roll * (sx - camera.cx) * 0.9);
    }
    ctx.lineTo(W + 4, horizonY + 3);
    ctx.closePath();
    ctx.fillStyle = layer.color;
    ctx.fill();
  }
}

// ---- Ground --------------------------------------------------------------

const DEPTH_ROWS = (() => {
  const rows = [];
  let d = 13;
  while (d < 7600) {
    rows.push(d);
    d *= 1.132;
  }
  rows.push(7600);
  return rows;
})();
const LATERAL_COLS = 49;

function drawGroundMesh(ctx, camera, time) {
  const fwd = forwardOf(camera.heading);
  const right = rightOf(camera.heading);
  // Build the vertex grid once, then paint quads far to near.
  const grid = DEPTH_ROWS.map((depth) => {
    const row = [];
    for (let c = 0; c < LATERAL_COLS; c++) {
      const lat = ((c / (LATERAL_COLS - 1)) * 2 - 1) * depth * 1.22;
      const x = camera.camX + fwd.x * depth + right.x * lat;
      const z = camera.camZ + fwd.z * depth + right.z * lat;
      const h = terrainHeight(x, z);
      const p = camera.project(x, Math.max(h, 0), z);
      row.push({ x, z, h, p });
    }
    return row;
  });

  for (let r = DEPTH_ROWS.length - 2; r >= 0; r--) {
    const near = grid[r];
    const far = grid[r + 1];
    const depth = DEPTH_ROWS[r];
    const fogT = 1 - Math.exp(-depth / 4700);
    for (let c = 0; c < LATERAL_COLS - 1; c++) {
      const a = near[c];
      const b = near[c + 1];
      const d = far[c + 1];
      const e = far[c];
      if (!a.p || !b.p || !d.p || !e.p) continue;
      // Skip quads entirely off-screen.
      const minX = Math.min(a.p.x, b.p.x, d.p.x, e.p.x);
      const maxX = Math.max(a.p.x, b.p.x, d.p.x, e.p.x);
      const minY = Math.min(a.p.y, b.p.y, d.p.y, e.p.y);
      if (maxX < -60 || minX > camera.width + 60 || minY > camera.height + 80) continue;

      const cxw = (a.x + d.x) / 2;
      const czw = (a.z + d.z) / 2;
      const chw = (a.h + b.h + d.h + e.h) / 4;
      let color = groundColor(cxw, czw, chw, time);
      // Slope shading: west-facing slopes catch the sunset.
      const slope = clamp(1 + ((a.h + e.h) - (b.h + d.h)) * 0.0035, 0.72, 1.22);
      const heightShade = clamp(0.92 + chw * 0.00022, 0.92, 1.12);
      color = [
        lerp(color[0] * slope * heightShade, HORIZON_FOG[0], fogT),
        lerp(color[1] * slope * heightShade, HORIZON_FOG[1], fogT),
        lerp(color[2] * slope * heightShade, HORIZON_FOG[2], fogT),
      ];
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y);
      ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(d.p.x, d.p.y);
      ctx.lineTo(e.p.x, e.p.y);
      ctx.closePath();
      ctx.fillStyle = `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;
      ctx.fill();
      // A hairline stroke in the same colour hides mesh seams.
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

// ---- Roads, runway, bridge ----------------------------------------------

function strokeGroundLine(ctx, camera, points, widthM, color) {
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const pa = camera.project(ax, terrainHeight(ax, az) + 1.2, az);
    const pb = camera.project(bx, terrainHeight(bx, bz) + 1.2, bz);
    if (!pa || !pb) continue;
    if (pa.depth > 5200 && pb.depth > 5200) continue;
    ctx.strokeStyle = color;
    ctx.lineWidth = clamp(widthM * ((pa.scale + pb.scale) / 2), 1, 26);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }
}

function drawRoads(ctx, camera) {
  for (const road of ROADS) {
    strokeGroundLine(ctx, camera, road, 11, 'rgba(196,182,158,0.9)');
    strokeGroundLine(ctx, camera, road, 7.5, 'rgba(120,116,110,0.95)');
  }
}

function groundPoly(ctx, camera, corners, fill) {
  const pts = corners.map(([x, z, y]) => camera.project(x, y ?? terrainHeight(x, z) + 0.6, z));
  if (pts.some((p) => !p)) return null;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return pts;
}

function drawRunway(ctx, camera, view) {
  const half = RUNWAY.length / 2;
  const hw = RUNWAY.width / 2;
  const y = RUNWAY.elevation + 0.7;
  // Apron and taxiway to the hangars.
  groundPoly(ctx, camera, [[hw, -330, y], [210, -330, y], [210, -60, y], [hw, -60, y]], '#565b60');
  // The strip itself.
  const strip = groundPoly(ctx, camera, [
    [-hw, -half, y], [hw, -half, y], [hw, half, y], [-hw, half, y],
  ], '#3d4249');
  if (!strip) return;
  // Edge lines.
  for (const side of [-1, 1]) {
    strokeGroundLine(ctx, camera, [[side * (hw - 2), -half], [side * (hw - 2), half]], 1.1, 'rgba(240,240,235,0.9)');
  }
  // Threshold piano keys at both ends.
  for (const end of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x0 = -hw + 5 + i * ((RUNWAY.width - 10) / 6);
      groundPoly(ctx, camera, [
        [x0, end * (half - 34), y + 0.15],
        [x0 + 3.4, end * (half - 34), y + 0.15],
        [x0 + 3.4, end * (half - 6), y + 0.15],
        [x0, end * (half - 6), y + 0.15],
      ], 'rgba(245,245,240,0.92)');
    }
  }
  // Centreline dashes and touchdown-zone marks.
  for (let z = -half + 70; z < half - 60; z += 56) {
    groundPoly(ctx, camera, [
      [-1.1, z, y + 0.15], [1.1, z, y + 0.15], [1.1, z + 30, y + 0.15], [-1.1, z + 30, y + 0.15],
    ], 'rgba(245,245,240,0.9)');
  }
  for (const side of [-1, 1]) {
    groundPoly(ctx, camera, [
      [side * 9 - 2, -half + 130, y + 0.15], [side * 9 + 2, -half + 130, y + 0.15],
      [side * 9 + 2, -half + 175, y + 0.15], [side * 9 - 2, -half + 175, y + 0.15],
    ], 'rgba(245,245,240,0.85)');
  }
  // Runway number, painted flat, readable on final.
  const numP = camera.project(0, y + 0.2, -half + 105);
  if (numP && numP.depth < 2600) {
    ctx.save();
    ctx.translate(numP.x, numP.y);
    ctx.rotate(wrapAngle(0 - camera.heading) * 0.9);
    ctx.scale(1, 0.42);
    ctx.fillStyle = 'rgba(245,245,240,0.92)';
    ctx.font = `800 ${clamp(30 * numP.scale, 4, 90)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }
  // Edge lights glowing in the dusk, and PAPI boxes by the threshold.
  const blink = (view.time % 1.6) < 1.25;
  for (let z = -half; z <= half; z += 76) {
    for (const side of [-1, 1]) {
      const p = camera.project(side * (hw + 5), y + 1.4, z);
      if (!p || p.depth > 3400) continue;
      const r = clamp(1.5 * p.scale, 1.2, 5);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
      g.addColorStop(0, blink ? 'rgba(255,196,96,0.95)' : 'rgba(255,196,96,0.4)');
      g.addColorStop(1, 'rgba(255,196,96,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // PAPI: white above the glidepath, red below — judged from the plane.
  const glide = view.plane.alt - RUNWAY.elevation;
  const distToThreshold = Math.max(60, -(view.plane.z + half));
  const onPath = glide / distToThreshold;
  for (let i = 0; i < 4; i++) {
    const p = camera.project(-hw - 14 - i * 7, y + 1.6, -half + 120);
    if (!p || p.depth > 3000) continue;
    const white = onPath > 0.052 - i * 0.006;
    ctx.fillStyle = white ? '#ffffff' : '#ff4438';
    const r = clamp(2.2 * p.scale, 1.6, 7);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  drawWindsock(ctx, camera, view);
}

function drawWindsock(ctx, camera, view) {
  const base = camera.project(74, RUNWAY.elevation, -180);
  const top = camera.project(74, RUNWAY.elevation + 13, -180);
  if (!base || !top || base.depth > 2600) return;
  ctx.strokeStyle = '#e8e4da';
  ctx.lineWidth = clamp(0.5 * base.scale, 1, 4);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  const wind = view.wind;
  const droop = clamp(1 - Math.abs(wind.strength) / 9, 0.15, 0.85);
  const len = clamp(11 * base.scale, 4, 60);
  const dirX = Math.sin(wind.direction - camera.heading);
  for (let i = 0; i < 4; i++) {
    const t0 = i / 4;
    const t1 = (i + 1) / 4;
    const x0 = top.x + dirX * len * t0;
    const y0 = top.y + droop * len * t0 * t0;
    const x1 = top.x + dirX * len * t1;
    const y1 = top.y + droop * len * t1 * t1;
    ctx.strokeStyle = i % 2 === 0 ? '#e8912d' : '#f3e5c3';
    ctx.lineWidth = clamp((2.6 - t0 * 1.5) * base.scale, 1.4, 13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
}

function drawBridge(ctx, camera) {
  const cx = riverX(BRIDGE.z);
  const deckY = 26;
  groundPoly(ctx, camera, [
    [cx - BRIDGE.halfSpan, BRIDGE.z - 9, deckY],
    [cx + BRIDGE.halfSpan, BRIDGE.z - 9, deckY],
    [cx + BRIDGE.halfSpan, BRIDGE.z + 9, deckY],
    [cx - BRIDGE.halfSpan, BRIDGE.z + 9, deckY],
  ], '#6b6f74');
  for (const fx of [-0.62, 0, 0.62]) {
    const px = cx + fx * BRIDGE.halfSpan;
    const top = camera.project(px, deckY, BRIDGE.z);
    const bottom = camera.project(px, 2, BRIDGE.z);
    if (!top || !bottom) continue;
    ctx.strokeStyle = '#8b8f94';
    ctx.lineWidth = clamp(7 * top.scale, 1, 20);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.stroke();
  }
}

// ---- Villages, trees, boats, landmarks -----------------------------------

function drawObjects(ctx, camera, view) {
  const items = [];
  const plane = view.plane;
  const consider = (kind, obj, maxDepth) => {
    const dx = obj.x - plane.x;
    const dz = obj.z - plane.z;
    const dist2 = dx * dx + dz * dz;
    if (dist2 > maxDepth * maxDepth) return;
    const baseY = obj.h !== undefined && kind === 'tree' ? obj.h : terrainHeight(obj.x, obj.z);
    const p = camera.project(obj.x, baseY, obj.z);
    if (!p) return;
    if (p.x < -160 || p.x > camera.width + 160 || p.y < -220 || p.y > camera.height + 160) return;
    items.push({ kind, obj, p, baseY });
  };
  for (const house of HOUSES) consider('house', house, 3000);
  for (const tree of TREES) consider('tree', tree, 2100);
  for (const boat of BOATS) consider('boat', boat, 4200);
  for (const mark of LANDMARKS) consider('landmark', mark, 4600);
  items.sort((a, b) => b.p.depth - a.p.depth);
  for (const item of items) {
    if (item.kind === 'house') drawHouse(ctx, camera, item);
    else if (item.kind === 'tree') drawTree(ctx, item);
    else if (item.kind === 'boat') drawBoat(ctx, item, view.time);
    else drawLandmark(ctx, camera, item, view.time);
  }
}

function drawHouse(ctx, camera, { obj, p, baseY }) {
  const s = p.scale;
  const w = obj.w * s;
  if (w < 2.2) return;
  const h = obj.h * s;
  const roofH = obj.h * 0.52 * s;
  const sideShift = Math.sin(obj.rot - camera.heading) * obj.d * s * 0.42;
  const x = p.x - w / 2;
  const y = p.y;
  // Side wall first, then the lit front face.
  ctx.fillStyle = shadeColor(hexToRgb(WALL_COLORS[obj.wall]), 0.72);
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w + sideShift, y - h * 0.82);
  ctx.lineTo(x + w + sideShift, y - h * 1.64);
  ctx.lineTo(x + w, y - h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = WALL_COLORS[obj.wall];
  ctx.fillRect(x, y - h, w, h);
  // Roof: a warm prism with a sunlit slope.
  ctx.fillStyle = ROOF_COLORS[obj.roof];
  ctx.beginPath();
  ctx.moveTo(x - w * 0.08, y - h);
  ctx.lineTo(x + w * 0.5 + sideShift * 0.5, y - h - roofH);
  ctx.lineTo(x + w * 1.08 + sideShift, y - h * 0.94);
  ctx.lineTo(x + w + sideShift, y - h * 1.64 + roofH * 0.32);
  ctx.lineTo(x + w * 0.5 + sideShift * 0.5, y - h - roofH);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,190,120,0.28)';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.08, y - h);
  ctx.lineTo(x + w * 0.5 + sideShift * 0.5, y - h - roofH);
  ctx.lineTo(x + w * 0.5, y - h);
  ctx.closePath();
  ctx.fill();
  // Windows lit against the dusk, and a door.
  if (w > 9) {
    const cols = Math.max(1, Math.floor(obj.w / 6));
    const rows = Math.max(1, Math.floor(obj.h / 5));
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const lit = hash2(obj.x + i * 3.1, obj.z + j * 7.7) > 0.42;
        ctx.fillStyle = lit ? '#ffd98a' : 'rgba(40,54,66,0.85)';
        const ww = Math.max(1.4, w * 0.13);
        const wh = Math.max(1.8, h * 0.2);
        ctx.fillRect(
          x + w * (0.14 + (i * 0.72) / Math.max(1, cols - 0.4)),
          y - h * (0.78 - j * 0.34),
          ww, wh,
        );
      }
    }
    ctx.fillStyle = '#5d4630';
    ctx.fillRect(x + w * 0.44, y - h * 0.42, Math.max(2, w * 0.13), h * 0.42);
  }
  void baseY;
}

function hexToRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function drawTree(ctx, { obj, p }) {
  const s = p.scale;
  const size = obj.size * s;
  if (size < 2.4) return;
  const x = p.x;
  const y = p.y;
  ctx.strokeStyle = '#5d4630';
  ctx.lineWidth = clamp(0.9 * s, 0.7, 5);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - size * 0.42);
  ctx.stroke();
  if (obj.pine) {
    const greens = ['#2e5c3e', '#35684a', '#2a5238'];
    for (let i = 0; i < 3; i++) {
      const wTier = size * (0.62 - i * 0.15);
      const yBase = y - size * (0.3 + i * 0.24);
      ctx.fillStyle = greens[i];
      ctx.beginPath();
      ctx.moveTo(x - wTier / 2, yBase);
      ctx.lineTo(x + wTier / 2, yBase);
      ctx.lineTo(x, yBase - size * 0.42);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const autumn = obj.tone > 0.82;
    const blobs = [
      [0, -0.78, 0.42], [-0.3, -0.58, 0.3], [0.3, -0.6, 0.32], [0.05, -0.95, 0.3],
    ];
    for (const [fx, fy, fr] of blobs) {
      ctx.fillStyle = autumn
        ? (fx === 0 ? '#c07a2e' : '#a86428')
        : (fx === 0 ? '#4a7d3c' : '#3d6d34');
      ctx.beginPath();
      ctx.arc(x + fx * size, y + fy * size, fr * size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,196,120,0.35)';
    ctx.beginPath();
    ctx.arc(x - size * 0.14, y - size * 0.86, size * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBoat(ctx, { obj, p }, time) {
  const s = p.scale;
  const len = 26 * s;
  if (len < 3) return;
  const bob = Math.sin(time * 1.3 + obj.x) * 1.4 * s;
  const x = p.x;
  const y = p.y + bob;
  // Wake.
  ctx.strokeStyle = 'rgba(240,248,250,0.4)';
  ctx.lineWidth = clamp(1.6 * s, 0.8, 5);
  ctx.beginPath();
  ctx.moveTo(x - len * 0.5, y + 2 * s);
  ctx.lineTo(x - len * 1.7, y + 5 * s);
  ctx.moveTo(x - len * 0.5, y + 2 * s);
  ctx.lineTo(x - len * 1.6, y - 1 * s);
  ctx.stroke();
  // Hull.
  ctx.fillStyle = '#7c4a34';
  ctx.beginPath();
  ctx.moveTo(x - len * 0.55, y);
  ctx.lineTo(x + len * 0.55, y);
  ctx.lineTo(x + len * 0.38, y + 4.5 * s);
  ctx.lineTo(x - len * 0.38, y + 4.5 * s);
  ctx.closePath();
  ctx.fill();
  if (obj.sail) {
    ctx.strokeStyle = '#4a3a2a';
    ctx.lineWidth = clamp(0.7 * s, 0.8, 3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 21 * s);
    ctx.stroke();
    ctx.fillStyle = '#f6efdd';
    ctx.beginPath();
    ctx.moveTo(x, y - 21 * s);
    ctx.lineTo(x, y - 1 * s);
    ctx.lineTo(x + len * 0.44, y - 1.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath();
    ctx.moveTo(x, y - 19 * s);
    ctx.lineTo(x, y - 1 * s);
    ctx.lineTo(x - len * 0.34, y - 1.5 * s);
    ctx.closePath();
    ctx.fill();
  }
}

function drawLandmark(ctx, camera, { obj, p, baseY }, time) {
  const s = p.scale;
  const x = p.x;
  const y = p.y;
  if (obj.kind === 'lighthouse') {
    const h = 44 * s;
    if (h < 4) return;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#e8e2d4' : '#c23b2e';
      const wBot = (7.5 - i * 0.55) * s;
      const wTop = (7.5 - (i + 1) * 0.55) * s;
      ctx.beginPath();
      ctx.moveTo(x - wBot / 2, y - (h / 5) * i);
      ctx.lineTo(x + wBot / 2, y - (h / 5) * i);
      ctx.lineTo(x + wTop / 2, y - (h / 5) * (i + 1));
      ctx.lineTo(x - wTop / 2, y - (h / 5) * (i + 1));
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#24313a';
    ctx.fillRect(x - 3.4 * s, y - h - 5 * s, 6.8 * s, 5 * s);
    const lampY = y - h - 2.5 * s;
    const beamA = time * 0.55;
    const beamLen = 190 * s;
    const grad = ctx.createLinearGradient(x, lampY, x + Math.cos(beamA) * beamLen, lampY + Math.sin(beamA) * beamLen * 0.24);
    grad.addColorStop(0, 'rgba(255,240,190,0.55)');
    grad.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, lampY);
    ctx.lineTo(x + Math.cos(beamA) * beamLen, lampY + Math.sin(beamA) * beamLen * 0.24 - 9 * s);
    ctx.lineTo(x + Math.cos(beamA) * beamLen, lampY + Math.sin(beamA) * beamLen * 0.24 + 9 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(x, lampY, clamp(2.4 * s, 1.4, 8), 0, Math.PI * 2);
    ctx.fill();
  } else if (obj.kind === 'windmill') {
    const h = 34 * s;
    if (h < 4) return;
    ctx.fillStyle = '#e2d6bc';
    ctx.beginPath();
    ctx.moveTo(x - 7 * s, y);
    ctx.lineTo(x + 7 * s, y);
    ctx.lineTo(x + 4.4 * s, y - h);
    ctx.lineTo(x - 4.4 * s, y - h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7c4a3a';
    ctx.beginPath();
    ctx.moveTo(x - 5.4 * s, y - h);
    ctx.lineTo(x + 5.4 * s, y - h);
    ctx.lineTo(x, y - h - 7 * s);
    ctx.closePath();
    ctx.fill();
    const hubY = y - h - 2 * s;
    ctx.strokeStyle = '#5d4630';
    ctx.lineWidth = clamp(1.1 * s, 1, 5);
    for (let i = 0; i < 4; i++) {
      const a = time * 0.7 + (i * Math.PI) / 2;
      const tipX = x + Math.cos(a) * 19 * s;
      const tipY = hubY + Math.sin(a) * 19 * s;
      ctx.beginPath();
      ctx.moveTo(x, hubY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.fillStyle = 'rgba(246,239,221,0.9)';
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 6 * s, hubY + Math.sin(a) * 6 * s);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(tipX + Math.cos(a + Math.PI / 2) * 4.4 * s, tipY + Math.sin(a + Math.PI / 2) * 4.4 * s);
      ctx.closePath();
      ctx.fill();
    }
  } else if (obj.kind === 'watertower') {
    const h = 30 * s;
    if (h < 4) return;
    ctx.strokeStyle = '#6d5540';
    ctx.lineWidth = clamp(1.2 * s, 1, 5);
    for (const fx of [-0.42, 0.42]) {
      ctx.beginPath();
      ctx.moveTo(x + fx * 16 * s, y);
      ctx.lineTo(x + fx * 9 * s, y - h * 0.72);
      ctx.stroke();
    }
    ctx.fillStyle = '#9c6a44';
    ctx.fillRect(x - 9 * s, y - h, 18 * s, h * 0.3);
    ctx.fillStyle = '#7c4a3a';
    ctx.beginPath();
    ctx.moveTo(x - 10 * s, y - h);
    ctx.lineTo(x + 10 * s, y - h);
    ctx.lineTo(x, y - h - 6.5 * s);
    ctx.closePath();
    ctx.fill();
  } else if (obj.kind === 'spire') {
    const h = 40 * s;
    if (h < 4) return;
    ctx.fillStyle = '#cfc4ae';
    ctx.fillRect(x - 6 * s, y - h * 0.55, 12 * s, h * 0.55);
    ctx.fillStyle = '#4a5a66';
    ctx.beginPath();
    ctx.moveTo(x - 7 * s, y - h * 0.55);
    ctx.lineTo(x + 7 * s, y - h * 0.55);
    ctx.lineTo(x, y - h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(x - 1.8 * s, y - h * 0.42, 3.6 * s, 6 * s);
    ctx.strokeStyle = '#e8dcc0';
    ctx.lineWidth = clamp(0.7 * s, 0.8, 3);
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.lineTo(x, y - h - 4.4 * s);
    ctx.moveTo(x - 2 * s, y - h - 2.8 * s);
    ctx.lineTo(x + 2 * s, y - h - 2.8 * s);
    ctx.stroke();
  } else if (obj.kind === 'hangar') {
    const w = 54 * s;
    const h = 19 * s;
    if (w < 5) return;
    ctx.fillStyle = '#7d8a84';
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.quadraticCurveTo(x - w / 2, y - h, x, y - h);
    ctx.quadraticCurveTo(x + w / 2, y - h, x + w / 2, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#66736d';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.34, y);
    ctx.quadraticCurveTo(x - w * 0.34, y - h * 0.82, x, y - h * 0.82);
    ctx.quadraticCurveTo(x + w * 0.34, y - h * 0.82, x + w * 0.34, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,217,138,0.9)';
    ctx.fillRect(x - w * 0.2, y - h * 0.34, w * 0.4, h * 0.1);
  }
  void baseY;
  void camera;
}

// ---- The active leg: rings, drop zones, banner ---------------------------

function drawLegTarget(ctx, camera, view) {
  const leg = view.leg;
  if (!leg) return;
  const time = view.time;
  if (leg.type === 'ring' || leg.type === 'lowpass') {
    drawRing(ctx, camera, leg, time, leg.type === 'lowpass');
  } else if (leg.type === 'drop') {
    drawDropZone(ctx, camera, leg, time);
  } else if (leg.type === 'landing') {
    // A gentle glidepath ribbon guiding the eye to the threshold.
    for (let i = 0; i < 7; i++) {
      const z = -RUNWAY.length / 2 - 90 - i * 190;
      const alt = RUNWAY.elevation + 8 + i * 17;
      const p = camera.project(0, alt, z);
      if (!p) continue;
      const w = clamp(26 * p.scale, 2, 90);
      ctx.strokeStyle = `rgba(120,230,200,${0.55 - i * 0.055})`;
      ctx.lineWidth = clamp(1.8 * p.scale, 1.4, 6);
      ctx.beginPath();
      ctx.moveTo(p.x - w / 2, p.y);
      ctx.lineTo(p.x + w / 2, p.y);
      ctx.stroke();
    }
  }
}

function drawRing(ctx, camera, leg, time, isBanner) {
  const right = rightOf(leg.heading ?? 0);
  const points = [];
  const segments = 44;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = leg.x + right.x * Math.cos(a) * leg.radius;
    const z = leg.z + right.z * Math.cos(a) * leg.radius;
    const y = leg.alt + Math.sin(a) * leg.radius;
    points.push(camera.project(x, y, z));
  }
  if (points.some((p) => !p)) return;
  const centre = camera.project(leg.x, leg.alt, leg.z);
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.4);

  // Translucent disc so the hoop reads from any angle.
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fillStyle = `rgba(255,196,84,${0.07 + pulse * 0.05})`;
  ctx.fill();

  // Glow pass, body pass, hot core.
  const passes = [
    { width: 15, color: `rgba(255,160,50,${0.22 + pulse * 0.16})` },
    { width: 7.5, color: '#f5a83c' },
    { width: 3, color: '#fff0c8' },
  ];
  for (const pass of passes) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = clamp(pass.width * (centre ? centre.scale : 1), 1.4, 30);
    ctx.stroke();
  }
  // Chevrons around the hoop pointing through it, chasing each other.
  if (centre && centre.depth < 2400) {
    for (let i = 0; i < 8; i++) {
      const phase = ((i / 8 + time * 0.07) % 1 + 1) % 1;
      const idx = Math.min(segments - 1, Math.floor(phase * segments));
      const p = points[idx];
      const size = clamp(7 * centre.scale, 3, 22);
      ctx.fillStyle = 'rgba(255,240,200,0.95)';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - size * 0.6);
      ctx.lineTo(p.x + size * 0.55, p.y + size * 0.45);
      ctx.lineTo(p.x - size * 0.55, p.y + size * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (isBanner) drawBannerPylons(ctx, camera, leg, time);
}

function drawBannerPylons(ctx, camera, leg, time) {
  const right = rightOf(leg.heading ?? 0);
  const tops = [];
  for (const side of [-1, 1]) {
    const x = leg.x + right.x * side * (leg.radius + 6);
    const z = leg.z + right.z * side * (leg.radius + 6);
    const groundY = terrainHeight(x, z);
    const base = camera.project(x, groundY, z);
    const top = camera.project(x, leg.alt + leg.radius * 0.72, z);
    if (!base || !top) continue;
    tops.push(top);
    ctx.strokeStyle = '#e8e2d4';
    ctx.lineWidth = clamp(2.2 * base.scale, 1.4, 9);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    // Pennant flags fluttering down the pylon.
    for (let i = 0; i < 5; i++) {
      const t = 0.14 + i * 0.19;
      const fx = lerp(base.x, top.x, t);
      const fy = lerp(base.y, top.y, t);
      const flap = Math.sin(time * 7 + i * 1.7 + side) * 4 * base.scale;
      ctx.fillStyle = i % 2 === 0 ? '#c23b2e' : '#f5a83c';
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + side * clamp(13 * base.scale, 3, 34), fy + 3 * base.scale + flap * 0.3);
      ctx.lineTo(fx, fy + clamp(7 * base.scale, 2, 18));
      ctx.closePath();
      ctx.fill();
    }
  }
  if (tops.length === 2) {
    const midX = (tops[0].x + tops[1].x) / 2;
    const midY = (tops[0].y + tops[1].y) / 2;
    const w = Math.abs(tops[1].x - tops[0].x);
    if (w > 46) {
      ctx.fillStyle = '#14655f';
      ctx.fillRect(midX - w / 2, midY - clamp(w * 0.055, 7, 30), w, clamp(w * 0.11, 14, 60));
      ctx.fillStyle = '#f9dcab';
      ctx.font = `800 ${clamp(w * 0.075, 9, 40)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('LARKSPUR · LOW PASS', midX, midY + clamp(w * 0.028, 4, 15));
    }
  }
}

function drawDropZone(ctx, camera, leg, time) {
  const segments = 40;
  const groundY = terrainHeight(leg.x, leg.z);
  const ringPoints = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = leg.x + Math.cos(a) * leg.radius;
    const z = leg.z + Math.sin(a) * leg.radius;
    ringPoints.push(camera.project(x, terrainHeight(x, z) + 1.6, z));
  }
  if (ringPoints.some((p) => !p)) return;
  const centre = camera.project(leg.x, groundY + 2, leg.z);
  // Painted target circles on the green.
  for (const [frac, color] of [[1, 'rgba(245,168,60,0.5)'], [0.62, 'rgba(255,240,200,0.45)'], [0.3, 'rgba(194,59,46,0.55)']]) {
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = leg.x + Math.cos(a) * leg.radius * frac;
      const z = leg.z + Math.sin(a) * leg.radius * frac;
      const p = camera.project(x, terrainHeight(x, z) + 1.8, z);
      if (!p) continue;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  // Light column so the green can be found from altitude.
  const top = camera.project(leg.x, groundY + 230, leg.z);
  if (centre && top) {
    const grad = ctx.createLinearGradient(0, top.y, 0, centre.y);
    grad.addColorStop(0, 'rgba(255,210,120,0)');
    grad.addColorStop(1, 'rgba(255,210,120,0.34)');
    ctx.fillStyle = grad;
    const halfW = clamp(leg.radius * 0.5 * centre.scale, 3, 130);
    ctx.beginPath();
    ctx.moveTo(centre.x - halfW, centre.y);
    ctx.lineTo(top.x - halfW * 0.32, top.y);
    ctx.lineTo(top.x + halfW * 0.32, top.y);
    ctx.lineTo(centre.x + halfW, centre.y);
    ctx.closePath();
    ctx.fill();
  }
  // Expanding pulse ring and the village flag at the centre.
  const pulseR = ((time * 0.45) % 1) * leg.radius;
  ctx.beginPath();
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = leg.x + Math.cos(a) * pulseR;
    const z = leg.z + Math.sin(a) * pulseR;
    const p = camera.project(x, terrainHeight(x, z) + 2.4, z);
    if (!p) continue;
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = `rgba(255,240,200,${0.75 * (1 - pulseR / leg.radius)})`;
  ctx.lineWidth = 3;
  ctx.stroke();
  if (centre) {
    const poleTop = camera.project(leg.x, groundY + 26, leg.z);
    if (poleTop) {
      ctx.strokeStyle = '#f3e5c3';
      ctx.lineWidth = clamp(1.4 * centre.scale, 1.2, 6);
      ctx.beginPath();
      ctx.moveTo(centre.x, centre.y);
      ctx.lineTo(poleTop.x, poleTop.y);
      ctx.stroke();
      const flagW = clamp(17 * centre.scale, 5, 52);
      const wave = Math.sin(time * 6) * flagW * 0.12;
      ctx.fillStyle = '#c23b2e';
      ctx.beginPath();
      ctx.moveTo(poleTop.x, poleTop.y);
      ctx.lineTo(poleTop.x + flagW, poleTop.y + flagW * 0.2 + wave);
      ctx.lineTo(poleTop.x, poleTop.y + flagW * 0.44);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// ---- Parcels, particles, shadow, clouds, birds ---------------------------

function drawParcelsAndParticles(ctx, camera, view) {
  const sorted = [...view.parcels].sort((a, b) => {
    const da = Math.hypot(a.x - view.plane.x, a.z - view.plane.z);
    const db = Math.hypot(b.x - view.plane.x, b.z - view.plane.z);
    return db - da;
  });
  for (const parcel of sorted) {
    const p = camera.project(parcel.x, parcel.y, parcel.z);
    if (!p) continue;
    const size = clamp(4.6 * p.scale, 3, 64);
    drawParcel(ctx, p.x, p.y, size, Math.sin(view.time * 2.1 + parcel.seed) * 0.16, view.time);
  }
  for (const particle of view.particles) {
    const p = camera.project(particle.x, particle.y, particle.z);
    if (!p) continue;
    const alpha = clamp(particle.life / particle.maxLife, 0, 1);
    if (particle.kind === 'slipstream') {
      ctx.strokeStyle = `rgba(255,248,230,${alpha * 0.4})`;
      ctx.lineWidth = clamp(0.5 * p.scale, 0.7, 3);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - particle.vx * 0.0016 * p.scale * 60, p.y + particle.vy * 0.0016 * p.scale * 60);
      ctx.stroke();
    } else if (particle.kind === 'burst') {
      ctx.fillStyle = particle.color;
      ctx.globalAlpha = alpha;
      const r = clamp(particle.size * p.scale, 1, 9);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = particle.kind === 'dust' ? `rgba(196,164,116,${alpha * 0.5})` : `rgba(240,248,250,${alpha * 0.55})`;
      const r = clamp(particle.size * p.scale * (1.6 - alpha * 0.6), 1, 26);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPlaneShadow(ctx, camera, plane) {
  const groundY = Math.max(terrainHeight(plane.x, plane.z), 0);
  const heightAbove = plane.alt - groundY;
  if (heightAbove > 420) return;
  // The low sun throws the shadow long toward the east.
  const shadowX = plane.x + heightAbove * 0.85;
  const shadowZ = plane.z + heightAbove * 0.28;
  const p = camera.project(shadowX, groundY + 1, shadowZ);
  if (!p) return;
  const span = clamp(15 * p.scale, 4, 210);
  const alpha = clamp(0.42 - heightAbove * 0.0008, 0.05, 0.42);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(wrapAngle(plane.heading - camera.heading));
  ctx.scale(1, 0.34);
  ctx.fillStyle = `rgba(24,32,30,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, span * 0.5, span * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, span * 0.3, span * 0.2, span * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const CLOUDS = (() => {
  const clouds = [];
  for (let i = 0; i < 64; i++) {
    clouds.push({
      x: -3600 + hash2(i, 101) * 8600,
      z: -3200 + hash2(i, 103) * 9800,
      y: 660 + hash2(i, 107) * 360,
      size: 130 + hash2(i, 109) * 220,
      drift: 2 + hash2(i, 113) * 3,
      seed: i * 1.37,
    });
  }
  return clouds;
})();

function drawClouds(ctx, camera, time) {
  const sorted = CLOUDS
    .map((cloud) => {
      const x = cloud.x + ((time * cloud.drift) % 9000);
      const wrappedX = x > 5200 ? x - 9000 : x;
      return { cloud, p: camera.project(wrappedX, cloud.y, cloud.z) };
    })
    .filter((entry) => entry.p && entry.p.depth < 9500)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { cloud, p } of sorted) {
    const w = cloud.size * p.scale;
    if (w < 12) continue;
    const puffs = 6;
    for (let i = 0; i < puffs; i++) {
      const fx = (i / (puffs - 1) - 0.5) * 1.5;
      const fy = Math.sin(cloud.seed + i * 2.1) * 0.13 - Math.abs(fx) * 0.1;
      const r = w * (0.34 - Math.abs(fx) * 0.13);
      const grad = ctx.createRadialGradient(
        p.x + fx * w, p.y + fy * w - r * 0.4, r * 0.1,
        p.x + fx * w, p.y + fy * w, r,
      );
      grad.addColorStop(0, 'rgba(255,236,214,0.88)');
      grad.addColorStop(0.55, 'rgba(244,205,178,0.55)');
      grad.addColorStop(1, 'rgba(232,186,168,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x + fx * w, p.y + fy * w, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Flat-ish shaded base, classic fair-weather cumulus.
    ctx.fillStyle = 'rgba(150,132,150,0.16)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + w * 0.14, w * 0.72, w * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBirds(ctx, camera, view) {
  ctx.strokeStyle = 'rgba(36,42,52,0.85)';
  ctx.lineCap = 'round';
  for (const bird of view.birds) {
    const p = camera.project(bird.x, bird.y, bird.z);
    if (!p || p.depth > 1500) continue;
    const size = clamp(2.6 * p.scale, 2, 26);
    const flap = Math.sin(view.time * 9 + bird.phase) * size * 0.55;
    ctx.lineWidth = clamp(0.32 * p.scale, 1, 3.4);
    ctx.beginPath();
    ctx.moveTo(p.x - size, p.y - flap);
    ctx.quadraticCurveTo(p.x - size * 0.4, p.y + size * 0.18, p.x, p.y);
    ctx.quadraticCurveTo(p.x + size * 0.4, p.y + size * 0.18, p.x + size, p.y - flap);
    ctx.stroke();
  }
}

function drawAtmosphere(ctx, camera, view) {
  const { width: W, height: H } = camera;
  // Warm vignette to seat the scene in the evening.
  const vignette = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.42, W / 2, H * 0.52, H * 0.98);
  vignette.addColorStop(0, 'rgba(30,18,10,0)');
  vignette.addColorStop(1, 'rgba(30,18,10,0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
  // Speed streaks at the frame edges when the mail is really moving.
  if (view.plane.speed > 68) {
    const strength = clamp((view.plane.speed - 68) / 40, 0, 1);
    ctx.strokeStyle = `rgba(255,248,230,${0.16 * strength})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? 0 : 1;
      const y = hash2(i, Math.floor(view.time * 9)) * H;
      const len = 40 + hash2(i, 55) * 90 * strength;
      const x = side === 0 ? 0 : W;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (side === 0 ? len : -len), y + (H / 2 - y) * 0.06);
      ctx.stroke();
    }
  }
  // Damage flash.
  if (view.damageFlash > 0) {
    ctx.fillStyle = `rgba(194,59,46,${view.damageFlash * 0.32})`;
    ctx.fillRect(0, 0, W, H);
  }
}
