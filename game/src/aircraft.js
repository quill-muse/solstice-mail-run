// The mail plane herself: a cream-and-teal high-wing monoplane drawn in
// chase view, tail toward the camera, prop disc shimmering at the nose.
// She banks and pitches with the controls, blinks her nav lights, trails
// exhaust when the engine works hard and smokes when the hull is hurt.

import { clamp } from './util.js';

const CREAM = '#f3e5c3';
const CREAM_SHADE = '#dcc493';
const TEAL = '#14655f';
const TEAL_DARK = '#0d4a46';
const AMBER = '#e8912d';
const INK = '#24313a';

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

// span is the full wingspan in pixels; (cx, cy) is the wing-root centre.
export function drawAircraft(ctx, cx, cy, span, state, time) {
  const { roll, pitch, throttle, gearDown, hull, speed } = state;
  const u = span / 100; // one unit = 1% of wingspan
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll * 0.88);
  // Pitch shows as the nose rising/falling against the horizon and the
  // whole airframe foreshortening a touch.
  ctx.translate(0, -pitch * 26 * u * 0.14);
  ctx.scale(1, 1 - Math.abs(pitch) * 0.12);

  drawPropDisc(ctx, u, throttle, time);
  drawWing(ctx, u, -1, time);
  drawWing(ctx, u, 1, time);
  drawStruts(ctx, u);
  drawFuselage(ctx, u);
  drawCanopy(ctx, u);
  drawTail(ctx, u);
  if (gearDown) drawGear(ctx, u);
  drawNavLights(ctx, u, time);
  if (hull < 45) drawDamageSmoke(ctx, u, time, hull);
  if (throttle > 0.72 && speed > 18) drawExhaust(ctx, u, time);

  ctx.restore();
}

function drawPropDisc(ctx, u, throttle, time) {
  // The blurred disc sits ahead of the cowling, up-screen from the wings.
  const y = -34 * u;
  const r = 14.5 * u;
  ctx.save();
  ctx.globalAlpha = 0.09 + throttle * 0.09;
  ellipse(ctx, 0, y, r, r * 0.92, '#2b3438');
  ctx.globalAlpha = 0.1 + throttle * 0.1;
  ctx.strokeStyle = '#10181c';
  ctx.lineWidth = 1.6 * u;
  ctx.beginPath();
  ctx.ellipse(0, y, r, r * 0.92, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Two ghost blades sweeping the disc.
  const a = time * (14 + throttle * 46);
  ctx.globalAlpha = 0.34;
  ctx.strokeStyle = '#1c262b';
  ctx.lineWidth = 3.4 * u;
  ctx.lineCap = 'round';
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(a + off) * r * 0.16, y + Math.sin(a + off) * r * 0.15);
    ctx.lineTo(Math.cos(a + off) * r * 0.96, y + Math.sin(a + off) * r * 0.88);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWing(ctx, u, side, time) {
  // Tapered high wing with a slight dihedral, teal tip and amber cheatline.
  const rootX = side * 4.5 * u;
  const tipX = side * 50 * u;
  const rootLead = -9.5 * u;
  const rootTrail = 3.5 * u;
  const tipLead = -12.5 * u;
  const tipTrail = -4.5 * u;
  poly(ctx, [
    [rootX, rootLead],
    [tipX, tipLead],
    [tipX, tipTrail],
    [rootX, rootTrail],
  ], CREAM);
  // Shaded underside strip along the trailing edge.
  poly(ctx, [
    [rootX, rootTrail - 3.4 * u],
    [tipX, tipTrail - 2.2 * u],
    [tipX, tipTrail],
    [rootX, rootTrail],
  ], CREAM_SHADE);
  // Teal tip cap.
  const capX = side * 41 * u;
  poly(ctx, [
    [capX, -11.9 * u],
    [tipX, tipLead],
    [tipX, tipTrail],
    [capX, -5.1 * u],
  ], TEAL);
  // Amber cheatline following the leading edge.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.7 * u;
  ctx.beginPath();
  ctx.moveTo(rootX, rootLead + 2.6 * u);
  ctx.lineTo(tipX - side * 1 * u, tipLead + 2.2 * u);
  ctx.stroke();
  // Aileron hinge line and a mail roundel.
  ctx.strokeStyle = 'rgba(36,49,58,0.35)';
  ctx.lineWidth = 0.7 * u;
  ctx.beginPath();
  ctx.moveTo(side * 24 * u, -3.4 * u);
  ctx.lineTo(side * 47 * u, -6.2 * u);
  ctx.stroke();
  const roundelX = side * 37 * u;
  ellipse(ctx, roundelX, -8.2 * u, 4.6 * u, 2.5 * u, TEAL);
  ellipse(ctx, roundelX, -8.2 * u, 3.1 * u, 1.65 * u, AMBER);
  ellipse(ctx, roundelX, -8.2 * u, 1.5 * u, 0.8 * u, CREAM);
  // Wing lettering on the right wing, reading from behind.
  if (side > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(20,101,95,0.85)';
    ctx.font = `700 ${3.9 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.translate(21 * u, -6.4 * u);
    ctx.rotate(-0.045);
    ctx.fillText('SOLSTICE POST', 0, 0);
    ctx.restore();
  }
  void time;
}

function drawStruts(ctx, u) {
  ctx.strokeStyle = TEAL_DARK;
  ctx.lineWidth = 1.5 * u;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 5 * u, 7 * u);
    ctx.lineTo(side * 22 * u, -3.5 * u);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 5 * u, 9.5 * u);
    ctx.lineTo(side * 22 * u, -1.5 * u);
    ctx.stroke();
  }
}

function drawFuselage(ctx, u) {
  // Foreshortened body: broad shoulders at the wing, tapering to the tail
  // cone nearest the camera, cowling and spinner at the far end.
  const body = ctx.createLinearGradient(-8 * u, 0, 8 * u, 0);
  body.addColorStop(0, CREAM_SHADE);
  body.addColorStop(0.38, CREAM);
  body.addColorStop(0.62, '#f8eed2');
  body.addColorStop(1, CREAM_SHADE);
  poly(ctx, [
    [-4.2 * u, -30 * u],
    [4.2 * u, -30 * u],
    [7.6 * u, -8 * u],
    [6.4 * u, 12 * u],
    [3.1 * u, 30 * u],
    [-3.1 * u, 30 * u],
    [-6.4 * u, 12 * u],
    [-7.6 * u, -8 * u],
  ], body);
  // Teal cheatline sweeping down each flank.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = TEAL;
    ctx.lineWidth = 2.1 * u;
    ctx.beginPath();
    ctx.moveTo(side * 4.4 * u, -27 * u);
    ctx.quadraticCurveTo(side * 7.4 * u, -4 * u, side * 3.4 * u, 27 * u);
    ctx.stroke();
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 0.9 * u;
    ctx.beginPath();
    ctx.moveTo(side * 4.9 * u, -27 * u);
    ctx.quadraticCurveTo(side * 7.9 * u, -4 * u, side * 3.9 * u, 27 * u);
    ctx.stroke();
  }
  // Engine cowling face and spinner.
  ellipse(ctx, 0, -31.5 * u, 5.6 * u, 4.6 * u, TEAL);
  ellipse(ctx, 0, -32.4 * u, 4.4 * u, 3.4 * u, TEAL_DARK);
  ellipse(ctx, 0, -34 * u, 2.1 * u, 2.6 * u, AMBER);
  ellipse(ctx, -0.7 * u, -35 * u, 0.7 * u, 1.1 * u, '#ffd9a0');
  // Cooling slots either side of the spinner.
  ctx.fillStyle = INK;
  ellipse(ctx, -3.4 * u, -31.8 * u, 1.1 * u, 0.8 * u, INK);
  ellipse(ctx, 3.4 * u, -31.8 * u, 1.1 * u, 0.8 * u, INK);
}

function drawCanopy(ctx, u) {
  // Greenhouse glass with the pilot's head and shoulders inside, sun glint
  // raking across from the west.
  const glass = ctx.createLinearGradient(-5 * u, -22 * u, 5 * u, -6 * u);
  glass.addColorStop(0, '#9fd4d8');
  glass.addColorStop(0.45, '#3d7d8c');
  glass.addColorStop(1, '#1d4552');
  poly(ctx, [
    [-4.6 * u, -21 * u],
    [4.6 * u, -21 * u],
    [5.6 * u, -9 * u],
    [3.4 * u, -4.5 * u],
    [-3.4 * u, -4.5 * u],
    [-5.6 * u, -9 * u],
  ], glass);
  // Pilot: helmet, scarf, shoulders.
  ellipse(ctx, 0, -13.5 * u, 3.3 * u, 3.1 * u, '#5b3a28'); // leather helmet
  ellipse(ctx, 0, -11.6 * u, 2.5 * u, 1.5 * u, '#e8b98d'); // face in shadow
  poly(ctx, [[-3.6 * u, -5 * u], [3.6 * u, -5 * u], [2.4 * u, -9.5 * u], [-2.4 * u, -9.5 * u]], '#7a4a2b');
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.3 * u;
  ctx.beginPath();
  ctx.moveTo(-2.6 * u, -9.8 * u);
  ctx.quadraticCurveTo(0, -8.4 * u, 2.6 * u, -9.8 * u);
  ctx.stroke();
  // Frame mullions and the glint.
  ctx.strokeStyle = 'rgba(20,40,48,0.8)';
  ctx.lineWidth = 0.8 * u;
  ctx.beginPath();
  ctx.moveTo(0, -21 * u);
  ctx.lineTo(0, -5 * u);
  ctx.moveTo(-5.2 * u, -14 * u);
  ctx.lineTo(5.2 * u, -14 * u);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,244,214,0.75)';
  ctx.lineWidth = 1.6 * u;
  ctx.beginPath();
  ctx.moveTo(-4.2 * u, -20 * u);
  ctx.lineTo(-1.4 * u, -8 * u);
  ctx.stroke();
}

function drawTail(ctx, u) {
  // Tailplane with teal tips and elevators, tall fin with the post horn.
  for (const side of [-1, 1]) {
    poly(ctx, [
      [side * 2.6 * u, 24 * u],
      [side * 19 * u, 21.5 * u],
      [side * 19 * u, 26.5 * u],
      [side * 2.6 * u, 30 * u],
    ], CREAM);
    poly(ctx, [
      [side * 15.5 * u, 22.1 * u],
      [side * 19 * u, 21.5 * u],
      [side * 19 * u, 26.5 * u],
      [side * 15.5 * u, 26.9 * u],
    ], TEAL);
  }
  // Fin rises toward the camera, so it reads large at the bottom centre.
  poly(ctx, [
    [-1.7 * u, 13 * u],
    [1.7 * u, 13 * u],
    [2.6 * u, 31 * u],
    [-2.6 * u, 31 * u],
  ], TEAL);
  poly(ctx, [
    [-1.7 * u, 13 * u],
    [0, 13 * u],
    [0, 31 * u],
    [-2.6 * u, 31 * u],
  ], TEAL_DARK);
  ctx.fillStyle = CREAM;
  ctx.font = `800 ${3.6 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SM-7', 0, 23.5 * u);
  // Rudder hinge and trim tab.
  ctx.strokeStyle = 'rgba(10,30,34,0.55)';
  ctx.lineWidth = 0.7 * u;
  ctx.beginPath();
  ctx.moveTo(0, 15 * u);
  ctx.lineTo(0, 30.5 * u);
  ctx.stroke();
}

function drawGear(ctx, u) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8 * u;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 5.5 * u, 4 * u);
    ctx.lineTo(side * 11 * u, 15 * u);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 6.5 * u, 10 * u);
    ctx.lineTo(side * 11 * u, 15 * u);
    ctx.stroke();
    // Spatted wheel.
    ellipse(ctx, side * 11.5 * u, 17.5 * u, 3.4 * u, 4.6 * u, TEAL);
    ellipse(ctx, side * 11.5 * u, 19.4 * u, 2.5 * u, 2.6 * u, '#1a2126');
    ellipse(ctx, side * 11.5 * u, 19.4 * u, 1.1 * u, 1.1 * u, '#c8ccd0');
  }
  // Tailwheel.
  ctx.beginPath();
  ctx.moveTo(0, 29 * u);
  ctx.lineTo(0, 33 * u);
  ctx.stroke();
  ellipse(ctx, 0, 34 * u, 1.4 * u, 1.8 * u, '#1a2126');
}

function drawNavLights(ctx, u, time) {
  const blink = (time % 1.4) < 0.12;
  const glow = (x, y, color, r) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ellipse(ctx, x, y, r, r, '#ffffff');
  };
  glow(-50 * u, -8.5 * u, 'rgba(255,64,48,0.85)', 1.15 * u); // port red
  glow(50 * u, -8.5 * u, 'rgba(64,255,140,0.85)', 1.15 * u); // starboard green
  if (blink) glow(0, 31.5 * u, 'rgba(255,255,255,0.95)', 1.3 * u); // tail strobe
  // Amber beacon on the fin, pulsing.
  const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
  glow(0, 13.5 * u, `rgba(255,150,40,${0.35 + pulse * 0.5})`, 1.0 * u);
}

function drawDamageSmoke(ctx, u, time, hull) {
  const severity = clamp((45 - hull) / 45, 0, 1);
  ctx.save();
  for (let i = 0; i < 7; i++) {
    const phase = (time * 0.9 + i / 7) % 1;
    const x = Math.sin(phase * 9 + i) * 3.5 * u * phase;
    const y = (-30 + phase * 52) * u;
    const r = (2.5 + phase * 7) * u;
    ctx.globalAlpha = (1 - phase) * 0.34 * severity;
    ellipse(ctx, x, y, r, r * 0.8, hull < 22 ? '#2e2a26' : '#6d6a63');
  }
  ctx.restore();
}

function drawExhaust(ctx, u, time) {
  ctx.save();
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const phase = (time * 2.6 + i / 4 + (side > 0 ? 0.5 : 0)) % 1;
      const x = side * (5.5 + phase * 3) * u;
      const y = (-27 + phase * 30) * u;
      ctx.globalAlpha = (1 - phase) * 0.16;
      ellipse(ctx, x, y, (1.6 + phase * 3.4) * u, (1.2 + phase * 2.4) * u, '#cfd6d2');
    }
  }
  ctx.restore();
}

// A parcel under its little parachute, drawn wherever it is falling.
export function drawParcel(ctx, x, y, size, sway, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sway);
  const s = size;
  // Canopy: striped half-dome.
  for (let i = 0; i < 5; i++) {
    const a0 = Math.PI + (i / 5) * Math.PI;
    const a1 = Math.PI + ((i + 1) / 5) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.2);
    ctx.arc(0, -s * 0.2, s, a0, a1);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#e8912d' : '#f3e5c3';
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(36,49,58,0.7)';
  ctx.lineWidth = Math.max(1, s * 0.045);
  for (const fx of [-0.92, -0.45, 0, 0.45, 0.92]) {
    ctx.beginPath();
    ctx.moveTo(fx * s, -s * 0.2 - Math.sqrt(Math.max(0, 1 - fx * fx)) * s * 0.55);
    ctx.lineTo(0, s * 0.62);
    ctx.stroke();
  }
  // The parcel itself: brown paper, string, a red FRAGILE-ish stamp.
  ctx.fillStyle = '#b98a56';
  ctx.fillRect(-s * 0.42, s * 0.62, s * 0.84, s * 0.66);
  ctx.fillStyle = '#a1763f';
  ctx.fillRect(-s * 0.42, s * 0.62, s * 0.84, s * 0.16);
  ctx.strokeStyle = '#6d4c26';
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.strokeRect(-s * 0.42, s * 0.62, s * 0.84, s * 0.66);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.62);
  ctx.lineTo(0, s * 1.28);
  ctx.moveTo(-s * 0.42, s * 0.95);
  ctx.lineTo(s * 0.42, s * 0.95);
  ctx.stroke();
  ctx.fillStyle = '#c23b2e';
  ctx.font = `800 ${Math.max(6, s * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('MAIL', 0, s * 1.18);
  void time;
  ctx.restore();
}
