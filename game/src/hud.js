// Instruments and screens: the lit glass-and-brass cockpit furniture the
// pilot actually flies by — compass tape, airspeed and altitude tapes with
// big digital readouts, an attitude ball, throttle/fuel/hull bars, the
// mission card, target arrow, warnings, and the brief / pause / debrief
// screens. Everything is drawn in screen space over the valley.

import { clamp, formatDistance, formatTime, headingDegrees, lerp, wrapAngle } from './util.js';
import { MISSION_TYPES } from './missions.js';

const PANEL = 'rgba(9,28,34,0.74)';
const PANEL_EDGE = 'rgba(245,190,110,0.55)';
const CREAM = '#f7ecd2';
const AMBER = '#f5b04c';
const CYAN = '#7fe3d0';
const RED = '#ff6a55';
const GREEN = '#8fe388';

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function text(ctx, value, x, y, size, color = CREAM, align = 'left', weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(value, x, y);
}

export function drawHud(ctx, W, H, sim) {
  drawCompassTape(ctx, W, sim);
  drawMissionCard(ctx, sim);
  drawScoreCard(ctx, W, sim);
  drawSpeedTape(ctx, H, sim);
  drawAltitudeTape(ctx, W, H, sim);
  drawInstrumentCluster(ctx, W, H, sim);
  drawTargetMarker(ctx, W, H, sim);
  drawWarnings(ctx, W, H, sim);
  drawToast(ctx, W, H, sim);
  drawFlightPathMarker(ctx, W, H, sim);
}

function drawCompassTape(ctx, W, sim) {
  const w = Math.min(460, W * 0.42);
  const x = W / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 40, 10);
  const heading = headingDegrees(sim.plane.heading);
  const pxPerDeg = w / 90;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 3, w - 8, 34, 8);
  ctx.clip();
  // Tick on absolute compass degrees so labels land on round numbers.
  const exactHeading = ((sim.plane.heading * 180) / Math.PI % 360 + 360) % 360;
  const firstTick = Math.floor((exactHeading - 50) / 5) * 5;
  for (let tick = firstTick; tick <= exactHeading + 50; tick += 5) {
    const deg = ((tick % 360) + 360) % 360;
    const exact = W / 2 + (tick - exactHeading) * pxPerDeg;
    if (deg % 30 === 0) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
      text(ctx, label, exact, y + 20, deg % 90 === 0 ? 16 : 13, deg % 90 === 0 ? AMBER : CREAM, 'center', 800);
      ctx.fillStyle = AMBER;
      ctx.fillRect(exact - 1, y + 24, 2, 8);
    } else if (deg % 10 === 0) {
      ctx.fillStyle = 'rgba(247,236,210,0.75)';
      ctx.fillRect(exact - 0.75, y + 26, 1.5, 6);
    }
  }
  ctx.restore();
  // Heading bug and digital readout.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, y + 40);
  ctx.lineTo(W / 2 + 8, y + 40);
  ctx.lineTo(W / 2, y + 50);
  ctx.closePath();
  ctx.fill();
  panel(ctx, W / 2 - 52, y + 52, 104, 30, 8);
  text(ctx, `HDG ${String(heading).padStart(3, '0')}°`, W / 2, y + 74, 18, CREAM, 'center', 800);
}

function drawMissionCard(ctx, sim) {
  const x = 16;
  const y = 16;
  const w = 318;
  panel(ctx, x, y, w, 118, 14);
  text(ctx, '✉ SOLSTICE MAIL RUN', x + 16, y + 28, 15, AMBER, 'left', 800);
  const leg = sim.leg;
  if (!leg) {
    text(ctx, 'Route complete', x + 16, y + 58, 21, CREAM, 'left', 800);
    text(ctx, 'Bring her home and shut down.', x + 16, y + 84, 14, CYAN, 'left', 600);
    return;
  }
  text(ctx, `LEG ${sim.run.legIndex + 1} / ${sim.route.length}`, x + w - 16, y + 28, 14, CYAN, 'right', 800);
  text(ctx, leg.title, x + 16, y + 58, 21, CREAM, 'left', 800);
  text(ctx, MISSION_TYPES[leg.type].label, x + 16, y + 80, 13, AMBER, 'left', 800);
  text(ctx, leg.detail, x + 16, y + 101, 13.5, 'rgba(247,236,210,0.88)', 'left', 600);
  // Distance and a bearing arrow to the leg.
  const dist = sim.legDistance;
  text(ctx, formatDistance(dist), x + w - 16, y + 80, 17, CREAM, 'right', 800);
  const rel = wrapAngle(sim.legBearing - sim.plane.heading);
  ctx.save();
  ctx.translate(x + w - 24, y + 100);
  ctx.rotate(rel);
  ctx.fillStyle = CYAN;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawScoreCard(ctx, W, sim) {
  const w = 238;
  const x = W - w - 16;
  const y = 16;
  panel(ctx, x, y, w, 118, 14);
  text(ctx, 'SCORE', x + 16, y + 28, 13, AMBER, 'left', 800);
  text(ctx, String(sim.run.score).padStart(6, '0'), x + w - 16, y + 34, 27, CREAM, 'right', 800);
  const combo = sim.run.combo;
  text(ctx, combo > 1 ? `COMBO ×${combo.toFixed(1)}` : 'COMBO ×1.0', x + 16, y + 62, 16, combo > 1 ? GREEN : 'rgba(247,236,210,0.6)', 'left', 800);
  if (sim.run.comboTimer > 0) {
    ctx.fillStyle = 'rgba(143,227,136,0.25)';
    ctx.fillRect(x + 16, y + 70, w - 32, 5);
    ctx.fillStyle = GREEN;
    ctx.fillRect(x + 16, y + 70, (w - 32) * clamp(sim.run.comboTimer / 30, 0, 1), 5);
  }
  text(ctx, `TIME ${formatTime(sim.run.elapsed)}`, x + 16, y + 98, 14, CREAM, 'left', 700);
  // Parcels remaining, drawn as little envelopes.
  for (let i = 0; i < 6; i++) {
    const ex = x + w - 18 - i * 21;
    const ey = y + 84;
    ctx.fillStyle = i < sim.run.parcels ? '#e8c98a' : 'rgba(247,236,210,0.18)';
    ctx.beginPath();
    ctx.roundRect(ex - 8, ey, 16, 12, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(93,70,48,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ex - 8, ey + 1);
    ctx.lineTo(ex, ey + 7);
    ctx.lineTo(ex + 8, ey + 1);
    ctx.stroke();
  }
}

function tape(ctx, x, y, w, h, value, step, label, unit, colorFor) {
  panel(ctx, x, y, w, h, 12);
  const cy = y + h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 10);
  ctx.clip();
  const pxPerUnit = h / (step * 6);
  const base = Math.round(value / step) * step;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const sy = cy - (v - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(247,236,210,0.65)';
    ctx.fillRect(x + w - 18, sy - 0.75, 12, 1.5);
    text(ctx, String(v), x + w - 24, sy + 5, 13, 'rgba(247,236,210,0.85)', 'right', 700);
  }
  ctx.restore();
  // Current-value window.
  ctx.beginPath();
  ctx.roundRect(x + 6, cy - 21, w - 12, 42, 8);
  ctx.fillStyle = 'rgba(6,20,24,0.92)';
  ctx.fill();
  ctx.strokeStyle = colorFor ? colorFor(value) : AMBER;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, label, x + w / 2, cy - 4, 11, AMBER, 'center', 800);
  text(ctx, `${Math.round(value)} ${unit}`, x + w / 2, cy + 16, 19, CREAM, 'center', 800);
}

function drawSpeedTape(ctx, H, sim) {
  const knots = sim.plane.speed * 1.944;
  tape(ctx, 16, H / 2 - 118, 104, 236, knots, 20, 'SPD', 'KT', (v) =>
    v < 47 ? RED : v > 175 ? RED : AMBER);
  // Stall band marker.
  if (sim.stall) text(ctx, 'STALL', 68, H / 2 + 146, 16, RED, 'center', 800);
}

function drawAltitudeTape(ctx, W, H, sim) {
  const feet = Math.max(0, sim.plane.alt * 3.281);
  tape(ctx, W - 120, H / 2 - 118, 104, 236, feet, 200, 'ALT', 'FT');
  const agl = Math.max(0, (sim.plane.alt - sim.groundHeight) * 3.281);
  text(ctx, `AGL ${Math.round(agl)} FT`, W - 68, H / 2 + 146, 13, agl < 160 ? RED : CYAN, 'center', 800);
}

function drawInstrumentCluster(ctx, W, H, sim) {
  const w = 590;
  const h = 112;
  const x = W / 2 - w / 2;
  const y = H - h - 14;
  panel(ctx, x, y, w, h, 16);
  drawAttitudeBall(ctx, x + 72, y + h / 2, 46, sim);
  // Bars: throttle, fuel, hull.
  const bars = [
    { label: 'THROTTLE', value: sim.plane.throttle, color: AMBER, display: `${Math.round(sim.plane.throttle * 100)}%` },
    { label: 'FUEL', value: sim.fuel / 100, color: sim.fuel < 18 ? RED : GREEN, display: `${Math.round(sim.fuel)}%` },
    { label: 'HULL', value: sim.hull / 100, color: sim.hull < 35 ? RED : CYAN, display: `${Math.round(sim.hull)}%` },
  ];
  bars.forEach((bar, i) => {
    const bx = x + 140;
    const by = y + 22 + i * 32;
    text(ctx, bar.label, bx, by + 5, 12, 'rgba(247,236,210,0.85)', 'left', 800);
    const trackX = bx + 86;
    const trackW = 198;
    ctx.beginPath();
    ctx.roundRect(trackX, by - 8, trackW, 15, 7);
    ctx.fillStyle = 'rgba(247,236,210,0.14)';
    ctx.fill();
    const fillW = trackW * clamp(bar.value, 0, 1);
    if (fillW > 4) {
      ctx.beginPath();
      ctx.roundRect(trackX, by - 8, fillW, 15, 7);
      ctx.fillStyle = bar.color;
      ctx.fill();
    }
    text(ctx, bar.display, trackX + trackW + 12, by + 5, 15, CREAM, 'left', 800);
  });
  // Right-hand readouts: vertical speed, wind, gear.
  const rx = x + w - 102;
  const vsFpm = Math.round(sim.verticalSpeed * 196.85);
  text(ctx, 'V/S', rx, y + 27, 11, AMBER, 'left', 800);
  text(ctx, `${vsFpm >= 0 ? '+' : ''}${vsFpm}`, rx + 34, y + 27, 16, CREAM, 'left', 800);
  text(ctx, 'WIND', rx, y + 57, 11, AMBER, 'left', 800);
  text(ctx, `${Math.round(Math.abs(sim.wind.strength) * 1.944)} KT`, rx + 34, y + 57, 16, CREAM, 'left', 800);
  const gearColor = sim.gearDown ? GREEN : 'rgba(247,236,210,0.4)';
  ctx.beginPath();
  ctx.arc(rx + 8, y + 86, 7, 0, Math.PI * 2);
  ctx.fillStyle = gearColor;
  ctx.fill();
  text(ctx, sim.gearDown ? 'GEAR DOWN' : 'GEAR UP', rx + 22, y + 92, 12, gearColor, 'left', 800);
}

function drawAttitudeBall(ctx, cx, cy, r, sim) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-sim.plane.roll);
  const pitchPx = clamp(sim.plane.pitch, -0.6, 0.6) * r * 1.5;
  ctx.fillStyle = '#5d84ad';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#f9dcab';
  ctx.fillRect(-r * 1.6, pitchPx - 1.5, r * 3.2, 3);
  // Pitch ladder.
  ctx.strokeStyle = 'rgba(247,236,210,0.8)';
  ctx.lineWidth = 1.4;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = pitchPx - deg * r * 0.026;
    const half = deg % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath();
    ctx.moveTo(-half, ly);
    ctx.lineTo(half, ly);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Bank ticks.
  for (const deg of [-60, -30, 0, 30, 60]) {
    const a = (deg * Math.PI) / 180 - Math.PI / 2;
    ctx.strokeStyle = deg === 0 ? AMBER : 'rgba(247,236,210,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }
}

function drawTargetMarker(ctx, W, H, sim) {
  if (!sim.leg || !sim.targetScreen) return;
  const { x, y, behind } = sim.targetScreen;
  const margin = 86;
  const offscreen = behind || x < margin || x > W - margin || y < 120 || y > H - 150;
  if (!offscreen) {
    // Small diamond riding the target itself.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = 'rgba(127,227,208,0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-9, -9, 18, 18);
    ctx.restore();
    text(ctx, formatDistance(sim.legDistance), x, y - 20, 13, CYAN, 'center', 800);
    return;
  }
  // Edge arrow pointing the way to turn.
  const cx = W / 2;
  const cy = H / 2 - 30;
  let angle;
  if (behind) {
    const rel = wrapAngle(sim.legBearing - sim.plane.heading);
    angle = rel >= 0 ? 0 : Math.PI;
  } else {
    angle = Math.atan2(y - cy, x - cx);
  }
  const ex = clamp(cx + Math.cos(angle) * (W / 2 - margin), margin, W - margin);
  const ey = clamp(cy + Math.sin(angle) * (H / 2 - 150), 140, H - 170);
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(angle + Math.PI / 2);
  ctx.fillStyle = CYAN;
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(12, 12);
  ctx.lineTo(0, 5);
  ctx.lineTo(-12, 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, formatDistance(sim.legDistance), ex, ey + 34, 13, CYAN, 'center', 800);
}

function drawWarnings(ctx, W, H, sim) {
  const warnings = [];
  if (sim.stall) warnings.push({ label: '⚠ STALL — LOWER THE NOSE', color: RED });
  if (sim.fuel <= 0) warnings.push({ label: 'ENGINE OUT — GLIDE HOME', color: RED });
  else if (sim.fuel < 18) warnings.push({ label: 'LOW FUEL — LAND TO REFUEL', color: AMBER });
  if (sim.pullUp) warnings.push({ label: '⚠ PULL UP — TERRAIN', color: RED });
  if (sim.hull < 35 && sim.hull > 0) warnings.push({ label: 'HULL CRITICAL — LAND GENTLY', color: AMBER });
  warnings.forEach((warning, i) => {
    const y = H * 0.3 + i * 40;
    const flash = Math.sin(sim.time * 7) > -0.35;
    if (!flash) return;
    const w = 380;
    panel(ctx, W / 2 - w / 2, y - 26, w, 36, 10);
    text(ctx, warning.label, W / 2, y, 17, warning.color, 'center', 800);
  });
}

function drawToast(ctx, W, H, sim) {
  if (!sim.toast || sim.toastTimer <= 0) return;
  const alpha = clamp(sim.toastTimer / 0.6, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  const rise = (2.6 - sim.toastTimer) * 12;
  text(ctx, sim.toast.title, W / 2, H * 0.24 - rise, 34, AMBER, 'center', 800);
  if (sim.toast.detail) {
    text(ctx, sim.toast.detail, W / 2, H * 0.24 + 30 - rise, 17, CREAM, 'center', 700);
  }
  ctx.restore();
}

function drawFlightPathMarker(ctx, W, H, sim) {
  const x = W / 2 + Math.sin(sim.plane.roll) * 26;
  const y = H * 0.44 - sim.plane.pitch * 120;
  ctx.strokeStyle = 'rgba(127,227,208,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.moveTo(x - 24, y);
  ctx.lineTo(x - 11, y);
  ctx.moveTo(x + 11, y);
  ctx.lineTo(x + 24, y);
  ctx.moveTo(x, y - 11);
  ctx.lineTo(x, y - 19);
  ctx.stroke();
}

// ---- Screens -------------------------------------------------------------

export function drawStartScreen(ctx, W, H, sim) {
  const panelW = Math.min(560, W * 0.52);
  const grad = ctx.createLinearGradient(0, 0, panelW * 1.25, 0);
  grad.addColorStop(0, 'rgba(7,24,30,0.92)');
  grad.addColorStop(0.82, 'rgba(7,24,30,0.86)');
  grad.addColorStop(1, 'rgba(7,24,30,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, panelW * 1.25, H);

  const x = 44;
  text(ctx, '✉  THE EVENING POST', x, 74, 15, AMBER, 'left', 800);
  text(ctx, 'SOLSTICE', x, 128, 58, CREAM, 'left', 800);
  text(ctx, 'MAIL RUN', x, 186, 58, AMBER, 'left', 800);
  text(ctx, 'Seven legs over the valley before the light goes:', x, 222, 16, 'rgba(247,236,210,0.92)', 'left', 600);
  text(ctx, 'thread the rings, drop the parcels, skim Larkspur,', x, 246, 16, 'rgba(247,236,210,0.92)', 'left', 600);
  text(ctx, 'and bring her home to runway 36.', x, 270, 16, 'rgba(247,236,210,0.92)', 'left', 600);

  let y = 308;
  sim.route.forEach((leg, i) => {
    text(ctx, `${i + 1}`, x + 4, y, 14, AMBER, 'center', 800);
    text(ctx, leg.title, x + 26, y, 15, CREAM, 'left', 700);
    text(ctx, MISSION_TYPES[leg.type].label, x + 330, y, 11.5, CYAN, 'left', 800);
    y += 25;
  });

  y += 12;
  const controls = [
    ['A / D or ← →', 'bank & turn'],
    ['W / S or ↑ ↓', 'climb / descend'],
    ['SHIFT / CTRL · wheel', 'throttle'],
    ['Hold mouse', 'steer with the mouse'],
    ['SPACE', 'drop parcel'],
    ['P pause · R restart · M mute', ''],
  ];
  controls.forEach(([key, action]) => {
    text(ctx, key, x, y, 14, AMBER, 'left', 800);
    text(ctx, action, x + 232, y, 14, 'rgba(247,236,210,0.9)', 'left', 600);
    y += 24;
  });

  const pulse = 0.72 + 0.28 * Math.sin(sim.time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  panel(ctx, x, H - 92, 400, 52, 14);
  text(ctx, 'CLICK OR PRESS ENTER TO FLY', x + 200, H - 58, 19, CREAM, 'center', 800);
  ctx.restore();
  text(ctx, 'You start on runway 36 — throttle up, ease her off at 55 kt.', x, H - 18, 13, 'rgba(247,236,210,0.75)', 'left', 600);
}

export function drawPauseScreen(ctx, W, H) {
  ctx.fillStyle = 'rgba(7,20,26,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 210, H / 2 - 110, 420, 220, 18);
  text(ctx, 'PAUSED', W / 2, H / 2 - 48, 36, CREAM, 'center', 800);
  text(ctx, 'The valley waits. The light does not.', W / 2, H / 2 - 14, 15, CYAN, 'center', 600);
  text(ctx, 'P — resume      R — restart the run', W / 2, H / 2 + 30, 16, AMBER, 'center', 800);
  text(ctx, 'A/D bank · W/S pitch · SHIFT/CTRL throttle · SPACE drop', W / 2, H / 2 + 62, 13, 'rgba(247,236,210,0.85)', 'center', 600);
}

export function drawResultScreen(ctx, W, H, sim) {
  ctx.fillStyle = 'rgba(7,20,26,0.45)';
  ctx.fillRect(0, 0, W, H);
  const w = 560;
  const h = 118 + sim.run.results.length * 34 + 120;
  const x = W / 2 - w / 2;
  const y = Math.max(24, H / 2 - h / 2);
  panel(ctx, x, y, w, h, 20);
  text(ctx, sim.crashed ? 'THE RUN ENDS EARLY' : 'MAIL DELIVERED', W / 2, y + 52, 34, sim.crashed ? RED : AMBER, 'center', 800);
  text(ctx, sim.grade, W / 2, y + 84, 18, CYAN, 'center', 700);
  let rowY = y + 124;
  for (const result of sim.run.results) {
    text(ctx, result.title, x + 36, rowY, 15.5, CREAM, 'left', 700);
    text(ctx, result.note, x + 36, rowY + 17, 12, 'rgba(247,236,210,0.65)', 'left', 600);
    text(ctx, result.points > 0 ? `+${result.points}` : '—', x + w - 36, rowY + 4, 17, result.points > 0 ? GREEN : RED, 'right', 800);
    // Quality bar.
    ctx.fillStyle = 'rgba(247,236,210,0.14)';
    ctx.fillRect(x + w - 196, rowY + 12, 110, 5);
    ctx.fillStyle = AMBER;
    ctx.fillRect(x + w - 196, rowY + 12, 110 * clamp(result.quality, 0, 1), 5);
    rowY += 34;
  }
  rowY += 8;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.beginPath();
  ctx.moveTo(x + 36, rowY);
  ctx.lineTo(x + w - 36, rowY);
  ctx.stroke();
  rowY += 36;
  text(ctx, 'FINAL SCORE', x + 36, rowY, 16, AMBER, 'left', 800);
  text(ctx, String(sim.run.score), x + w - 36, rowY + 4, 30, CREAM, 'right', 800);
  rowY += 32;
  text(
    ctx,
    `Time ${formatTime(sim.run.elapsed)} · Best combo ×${sim.run.bestCombo.toFixed(1)} · Hull ${Math.round(sim.hull)}% · Fuel ${Math.round(sim.fuel)}%`,
    W / 2, rowY, 14, 'rgba(247,236,210,0.88)', 'center', 600,
  );
  rowY += 38;
  const pulse = 0.75 + 0.25 * Math.sin(sim.time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  text(ctx, 'PRESS R OR ENTER TO FLY THE RUN AGAIN', W / 2, rowY, 16, CREAM, 'center', 800);
  ctx.restore();
  void lerp;
}
