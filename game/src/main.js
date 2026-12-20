// Solstice Mail Run — main loop and flight model.
// You are the evening post pilot for a coastal valley: take off from
// runway 36 at golden hour, thread glowing rings, drop parcels on village
// greens, skim a main street, and land before dark. Throttle discipline,
// fuel, hull damage, stalls, wind gusts and a combo chain turn the route
// into decisions; the renderer and HUD in their own modules show it all.

import { createAudio } from './audio.js';
import { drawAircraft } from './aircraft.js';
import { drawHud, drawPauseScreen, drawResultScreen, drawStartScreen } from './hud.js';
import { createInput } from './input.js';
import {
  awardLeg, buildRoute, createRun, currentLeg, dropQuality, gradeFor,
  landingQuality, missLeg, ringQuality, tickCombo,
} from './missions.js';
import { createCamera, renderScene } from './render.js';
import { RUNWAY, onRunway, terrainHeight } from './terrain.js';
import { clamp, damp, forwardOf, rightOf, wrapAngle } from './util.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

let viewW = 1280;
let viewH = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const audio = createAudio();
const route = buildRoute();

const sim = {
  mode: 'menu', // menu | flying | paused | result
  time: 0,
  route,
  run: createRun(),
  leg: null,
  legDistance: 0,
  legBearing: 0,
  targetScreen: null,
  plane: freshPlane(),
  fuel: 100,
  hull: 100,
  wind: { direction: 1.35, strength: 4 },
  verticalSpeed: 0,
  groundHeight: RUNWAY.elevation,
  gearDown: true,
  stall: false,
  pullUp: false,
  toast: null,
  toastTimer: 0,
  damageFlash: 0,
  shake: 0,
  parcels: [],
  particles: [],
  birds: makeBirds(),
  crashed: false,
  grade: '',
  shotMode: false,
  camDistance: 1,
  touchdown: null, // {quality, note} while rolling out a landing-leg arrival
  refuelledAtStop: false,
};

function freshPlane() {
  return {
    x: RUNWAY.x,
    z: RUNWAY.z - 350,
    alt: RUNWAY.elevation + 2.2,
    heading: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    airborne: false,
  };
}

function makeBirds() {
  const flocks = [
    { x: -700, y: 240, z: 1900, r: 260, speed: 0.05 },
    { x: 500, y: 300, z: 3300, r: 340, speed: -0.04 },
    { x: -200, y: 210, z: 800, r: 200, speed: 0.06 },
  ];
  const birds = [];
  flocks.forEach((flock, f) => {
    for (let i = 0; i < 7; i++) {
      birds.push({ flock, offset: i * 0.16, phase: i * 1.3 + f * 2, x: 0, y: 0, z: 0 });
    }
  });
  return birds;
}

const cam = { heading: 0, pitch: 0, roll: 0, distance: 1 };

const input = createInput(canvas, {
  onDrop: () => dropParcel(),
  onPause: () => togglePause(),
  onRestart: () => {
    if (sim.mode !== 'menu') startRun();
  },
  onMute: () => {
    const muted = audio.toggleMute();
    showToast(muted ? 'SOUND OFF' : 'SOUND ON', 'M toggles the engine and wind');
  },
  onCamera: () => {
    sim.camDistance = sim.camDistance === 1 ? 0.72 : sim.camDistance === 0.72 ? 1.38 : 1;
    cam.distance = sim.camDistance;
    showToast('CAMERA', sim.camDistance < 1 ? 'Close chase' : sim.camDistance > 1 ? 'Wide chase' : 'Chase');
  },
  onConfirm: () => {
    audio.start();
    if (sim.mode === 'menu' || sim.mode === 'result') startRun();
  },
  onPointer: () => {
    audio.start();
    if (sim.mode === 'menu') startRun();
  },
});

function startRun() {
  sim.run = createRun();
  sim.plane = freshPlane();
  sim.fuel = 100;
  sim.hull = 100;
  sim.parcels = [];
  sim.particles = [];
  sim.crashed = false;
  sim.touchdown = null;
  sim.refuelledAtStop = false;
  sim.mode = 'flying';
  snapCamera();
  showToast('RUNWAY 36', 'Throttle up with SHIFT — ease her off at 55 kt');
  announce('On runway 36. Throttle up and take off north.');
}

function togglePause() {
  if (sim.mode === 'flying') sim.mode = 'paused';
  else if (sim.mode === 'paused') sim.mode = 'flying';
}

function showToast(title, detail) {
  sim.toast = { title, detail };
  sim.toastTimer = 2.6;
}

function announce(message) {
  if (statusEl) statusEl.textContent = message;
}

function snapCamera() {
  cam.heading = sim.plane.heading;
  cam.pitch = sim.plane.pitch * 0.55;
  cam.roll = sim.plane.roll * 0.55;
}

// ---- Flight model ----------------------------------------------------------

function stepFlight(dt) {
  const plane = sim.plane;
  const stick = input.stick();
  plane.throttle = clamp(plane.throttle + input.throttleDelta(dt), 0, 1);
  if (sim.fuel <= 0) plane.throttle = 0;

  // Wind: a westerly sea breeze with slow gusts that shove the plane and
  // swing the windsock.
  const gust = Math.sin(sim.time * 0.37) * 1.8 + Math.sin(sim.time * 1.31 + 2) * 1.1;
  sim.wind.strength = 4.2 + gust;
  sim.wind.direction = 1.35 + Math.sin(sim.time * 0.11) * 0.22;

  const ground = Math.max(terrainHeight(plane.x, plane.z), 0);
  sim.groundHeight = ground;
  const agl = plane.alt - ground;
  sim.stall = plane.airborne && plane.speed < 24;

  if (plane.airborne) {
    // Banked turns: roll is the turn control, speed sets the rate.
    const rollTarget = stick.roll * 1.02;
    plane.roll = damp(plane.roll, rollTarget, stick.roll !== 0 ? 3.4 : 2.1, dt);
    let pitchTarget = stick.pitch * 0.44;
    if (sim.stall) pitchTarget = Math.min(pitchTarget, -0.24); // nose drops
    plane.pitch = damp(plane.pitch, pitchTarget, 2.5, dt);
    const turnRate = clamp((9.81 * Math.tan(plane.roll)) / Math.max(plane.speed, 17), -0.85, 0.85);
    plane.heading = wrapAngle(plane.heading + turnRate * dt);
  } else {
    plane.roll = damp(plane.roll, 0, 5, dt);
    const rotate = plane.speed > 26 ? stick.pitch * 0.3 : 0;
    plane.pitch = damp(plane.pitch, rotate, 3, dt);
    // Nosewheel steering while rolling.
    plane.heading = wrapAngle(plane.heading + stick.roll * dt * 0.3 * clamp(plane.speed / 18, 0, 1));
  }

  // Longitudinal: engine thrust against drag, gravity along the flight path.
  const thrust = plane.throttle * 7.6;
  const drag = 0.00135 * plane.speed * plane.speed + (plane.airborne ? 0 : 0.35);
  const gravityAlong = plane.airborne ? Math.sin(plane.pitch) * 6.4 : 0;
  plane.speed = clamp(plane.speed + (thrust - drag - gravityAlong) * dt, 0, 94);
  if (!plane.airborne && plane.throttle < 0.04) {
    plane.speed = Math.max(0, plane.speed - 3.2 * dt); // brakes / rolling drag
  }

  // Vertical: climb from pitch, sink from stall and the glide polar.
  let vy = 0;
  if (plane.airborne) {
    const stallSink = plane.speed < 27 ? (27 - plane.speed) * 0.62 : 0;
    const glideSink = plane.throttle < 0.08 ? 1.5 : 0.35;
    vy = plane.speed * Math.sin(plane.pitch) - stallSink - glideSink;
    if (sim.stall) vy -= 2.2;
  }
  sim.verticalSpeed = vy;

  const fwd = forwardOf(plane.heading);
  const groundSpeed = plane.speed * Math.cos(plane.pitch);
  const windX = Math.sin(sim.wind.direction) * sim.wind.strength;
  const windZ = Math.cos(sim.wind.direction) * sim.wind.strength;
  const prevX = plane.x;
  const prevZ = plane.z;
  const prevAlt = plane.alt;
  plane.x += (fwd.x * groundSpeed + (plane.airborne ? windX : 0)) * dt;
  plane.z += (fwd.z * groundSpeed + (plane.airborne ? windZ : 0)) * dt;
  plane.alt += vy * dt;

  // Fuel burn follows the throttle; an empty tank is a glider.
  if (plane.throttle > 0.01) {
    sim.fuel = Math.max(0, sim.fuel - (0.02 + Math.pow(plane.throttle, 1.5) * 0.15) * dt);
    if (sim.fuel === 0) showToast('ENGINE OUT', 'Glide to the field — or any flat field');
  }

  sim.gearDown = plane.speed < 44 || agl < 130;
  sim.pullUp = plane.airborne && agl < 52 && vy < -4.5 && !onRunway(plane.x, plane.z);
  sim.shake = sim.stall ? 0.55 : plane.speed > 78 ? 0.28 : Math.max(0, sim.shake - dt * 2.4);

  handleGroundContact(prevAlt, vy);
  checkLegProgress(prevX, prevZ, prevAlt);
  spawnSlipstream(dt);

  if (sim.mode === 'flying') {
    sim.run.elapsed += dt;
    tickCombo(sim.run, dt);
  }
}

function handleGroundContact(prevAlt, vy) {
  const plane = sim.plane;
  const ground = Math.max(terrainHeight(plane.x, plane.z), 0);
  const restAlt = ground + 2.2;

  if (!plane.airborne) {
    plane.alt = restAlt;
    // Lift off when the wing is flying and the nose is up (or speed alone
    // insists at the far hedge).
    if (plane.speed > 27 && plane.pitch > 0.05) {
      plane.airborne = true;
      sim.touchdown = null;
      showToast('AIRBORNE', sim.leg ? sim.leg.detail : 'Bring her home');
    } else if (plane.speed > 42) {
      plane.airborne = true;
      plane.pitch = Math.max(plane.pitch, 0.08);
    }
    // Stopped on the runway: fuel and repairs, and a landing leg completes.
    if (plane.speed < 2.5 && onRunway(plane.x, plane.z)) {
      if (!sim.refuelledAtStop && (sim.fuel < 99 || sim.hull < 99)) {
        sim.fuel = 100;
        sim.hull = Math.min(100, sim.hull + 45);
        sim.refuelledAtStop = true;
        showToast('REFUELLED & PATCHED', 'Full tanks — the route is still waiting');
      }
      if (sim.touchdown && sim.leg && sim.leg.type === 'landing') {
        completeLanding();
      }
    }
    if (plane.speed > 6) sim.refuelledAtStop = false;
    return;
  }

  if (plane.alt > restAlt) return;

  // Touchdown. What happens next depends on where and how hard.
  const sink = Math.max(0, -vy);
  const aligned = Math.abs(wrapAngle(plane.heading)) < 0.42 || Math.abs(wrapAngle(plane.heading - Math.PI)) < 0.42;
  const onStrip = onRunway(plane.x, plane.z);
  plane.alt = restAlt;
  void prevAlt;

  if (sink > 7.5 || plane.speed > 62 || Math.abs(plane.roll) > 0.72) {
    crash(sink > 7.5 ? 'She came down too hard.' : 'Too fast, too banked, too late.');
    return;
  }
  if (onStrip && aligned) {
    const damage = sink > 2.6 ? (sink - 2.6) * 8 : 0;
    applyDamage(damage, sink);
    plane.airborne = false;
    plane.pitch = 0;
    spawnDust(10);
    audio.thud(clamp(sink / 5, 0.15, 1));
    if (sim.leg && sim.leg.type === 'landing') {
      const quality = landingQuality(sink, Math.abs(plane.x - RUNWAY.x));
      sim.touchdown = {
        quality,
        note: sink < 1.1 ? 'A feather arrival on the numbers' : sink < 2.6 ? 'Firm, but the mail survived' : 'A arrival the hangar will hear about',
      };
      showToast('TOUCHDOWN', 'Roll to a stop to finish the run');
    } else {
      showToast('DOWN AT SOLSTICE FIELD', 'Roll to a stop for fuel and repairs');
    }
    return;
  }
  // A field, the beach, or the sea: rough, but survivable if gentle.
  const inWater = terrainHeight(plane.x, plane.z) < 0.4;
  if (inWater || sink > 4.2 || plane.speed > 44) {
    crash(inWater ? 'The sea keeps the mail tonight.' : 'The field was not as flat as it looked.');
    return;
  }
  applyDamage(14 + sink * 4, sink);
  plane.airborne = false;
  plane.pitch = 0;
  plane.speed *= 0.55;
  spawnDust(16);
  audio.thud(0.8);
  showToast('ROUGH FIELD LANDING', 'She can fly again — throttle up when ready');
}

function applyDamage(amount, sink) {
  if (amount <= 0) return;
  sim.hull = Math.max(0, sim.hull - amount);
  sim.damageFlash = clamp(amount / 26, 0.2, 1);
  sim.shake = 1;
  audio.thud(clamp(sink / 4, 0.3, 1));
  if (sim.hull <= 0) crash('The airframe gave up before the pilot did.');
}

function crash(reason) {
  if (sim.mode === 'result') return;
  sim.hull = 0;
  sim.crashed = true;
  sim.plane.speed = 0;
  sim.plane.throttle = 0;
  spawnBurst(sim.plane.x, sim.plane.alt + 3, sim.plane.z, ['#f5a83c', '#c23b2e', '#6d6a63'], 42);
  audio.thud(1);
  finishRun(reason);
}

function finishRun(reason) {
  sim.mode = 'result';
  sim.grade = gradeFor(sim.run, route, sim.hull);
  announce(`${reason} Final score ${sim.run.score}.`);
}

// ---- Legs ------------------------------------------------------------------

function updateLegTarget() {
  sim.leg = currentLeg(sim.run, route);
  if (!sim.leg) {
    sim.legDistance = 0;
    return;
  }
  const dx = sim.leg.x - sim.plane.x;
  const dz = sim.leg.z - sim.plane.z;
  sim.legBearing = Math.atan2(dx, dz);
  const horizontal = Math.hypot(dx, dz);
  sim.legDistance = sim.leg.type === 'ring' || sim.leg.type === 'lowpass'
    ? Math.hypot(horizontal, sim.leg.alt - sim.plane.alt)
    : horizontal;
}

function checkLegProgress(prevX, prevZ, prevAlt) {
  const leg = sim.leg;
  if (!leg || sim.mode !== 'flying') return;
  if (leg.type !== 'ring' && leg.type !== 'lowpass') return;
  const plane = sim.plane;
  const fwd = forwardOf(leg.heading ?? 0);
  const before = (prevX - leg.x) * fwd.x + (prevZ - leg.z) * fwd.z;
  const after = (plane.x - leg.x) * fwd.x + (plane.z - leg.z) * fwd.z;
  const crossed = (before < 0 && after >= 0) || (before > 0 && after <= 0);
  const right = rightOf(leg.heading ?? 0);
  const lateral = (plane.x - leg.x) * right.x + (plane.z - leg.z) * right.z;
  const vertical = plane.alt - leg.alt;
  const offset = Math.hypot(lateral, vertical);
  void prevAlt;

  if (crossed && offset <= leg.radius) {
    if (leg.type === 'lowpass' && plane.alt > 88) {
      missLeg(sim.run, leg, 'Over the rooftops — the banner wanted lower');
      showToast('TOO HIGH', 'The low pass needed below 220 ft');
      return;
    }
    const quality = ringQuality(offset, leg.radius);
    const points = awardLeg(
      sim.run, leg, quality,
      quality > 0.8 ? 'Dead centre — the crowd felt the slipstream'
        : quality > 0.45 ? 'Clean through the hoop' : 'Clipped the edge, but through',
    );
    spawnBurst(leg.x, leg.alt, leg.z, ['#f5b04c', '#fff0c8', '#7fe3d0'], 34);
    audio.chime(quality);
    showToast(`+${points}`, leg.type === 'lowpass' ? 'Larkspur will talk about that pass' : 'Ring threaded');
    announce(`${leg.title} complete, ${points} points.`);
  } else if (crossed && offset <= leg.radius * 2.3) {
    missLeg(sim.run, leg, 'Past the hoop, not through it');
    showToast('MISSED THE RING', 'The combo chain breaks — next leg');
  }
}

function dropParcel() {
  if (sim.mode !== 'flying' || !sim.plane.airborne) return;
  if (sim.run.parcels <= 0) {
    showToast('NO PARCELS LEFT', 'The hold is empty');
    return;
  }
  sim.run.parcels -= 1;
  const plane = sim.plane;
  const fwd = forwardOf(plane.heading);
  sim.parcels.push({
    x: plane.x - fwd.x * 4,
    y: plane.alt - 3,
    z: plane.z - fwd.z * 4,
    vx: fwd.x * plane.speed * 0.92,
    vy: -1,
    vz: fwd.z * plane.speed * 0.92,
    age: 0,
    seed: Math.random() * 10,
    landed: false,
    restTimer: 0,
  });
  audio.dropWhistle();
  showToast('PARCEL AWAY', sim.leg && sim.leg.type === 'drop' ? 'Watch it drift to the green' : 'That was not a drop leg…');
}

function stepParcels(dt) {
  for (const parcel of sim.parcels) {
    if (parcel.landed) {
      parcel.restTimer += dt;
      continue;
    }
    parcel.age += dt;
    const chuteOpen = parcel.age > 0.75;
    const terminal = chuteOpen ? -7.6 : -26;
    parcel.vy = Math.max(terminal, parcel.vy - 9.81 * dt * (chuteOpen ? 0.55 : 1));
    const drag = chuteOpen ? 1.5 : 0.12;
    const windX = Math.sin(sim.wind.direction) * sim.wind.strength;
    const windZ = Math.cos(sim.wind.direction) * sim.wind.strength;
    parcel.vx = damp(parcel.vx, windX, drag, dt);
    parcel.vz = damp(parcel.vz, windZ, drag, dt);
    parcel.x += parcel.vx * dt;
    parcel.z += parcel.vz * dt;
    parcel.y += parcel.vy * dt;
    const ground = Math.max(terrainHeight(parcel.x, parcel.z), 0);
    if (parcel.y <= ground + 1) {
      parcel.y = ground + 1;
      parcel.landed = true;
      settleParcel(parcel);
    }
  }
  sim.parcels = sim.parcels.filter((parcel) => !parcel.landed || parcel.restTimer < 14);
}

function settleParcel(parcel) {
  const leg = sim.leg;
  spawnDustAt(parcel.x, parcel.y, parcel.z, 7);
  if (!leg || leg.type !== 'drop' || sim.mode !== 'flying') return;
  const distance = Math.hypot(parcel.x - leg.x, parcel.z - leg.z);
  if (distance <= leg.radius) {
    const quality = dropQuality(distance, leg.radius);
    const points = awardLeg(
      sim.run, leg, quality,
      distance <= 15 ? 'On the flag — a bullseye delivery'
        : distance <= 45 ? 'On the green, near the flag' : 'On the green, by a hedge',
    );
    spawnBurst(parcel.x, parcel.y + 4, parcel.z, ['#f5b04c', '#8fe388', '#fff0c8'], 26);
    audio.chime(quality);
    showToast(`+${points} · ${Math.round(distance)} M FROM THE FLAG`, 'Parcel delivered');
    announce(`Parcel delivered, ${points} points.`);
  } else if (distance <= leg.radius * 2.4 || sim.run.parcels <= 0) {
    missLeg(sim.run, leg, `In a hedge, ${Math.round(distance)} m from the flag`);
    showToast('PARCEL IN THE HEDGE', 'The village will fetch it at dawn');
  } else {
    showToast(`${Math.round(distance)} M SHORT OF THE GREEN`, 'Circle round and drop again');
  }
}

function completeLanding() {
  const leg = sim.leg;
  const touchdown = sim.touchdown;
  sim.touchdown = null;
  const points = awardLeg(sim.run, leg, touchdown.quality, touchdown.note);
  audio.fanfare();
  showToast(`+${points}`, 'Home before dark');
  finishRun('Mail delivered.');
}

// ---- Particles and birds ---------------------------------------------------

function spawnSlipstream(dt) {
  const plane = sim.plane;
  if (!plane.airborne || plane.speed < 34) return;
  if (Math.random() > dt * 42) return;
  const right = rightOf(plane.heading);
  const side = Math.random() > 0.5 ? 1 : -1;
  sim.particles.push({
    kind: 'slipstream',
    x: plane.x + right.x * side * 7.4,
    y: plane.alt - 0.4,
    z: plane.z + right.z * side * 7.4,
    vx: -Math.sin(plane.heading) * plane.speed,
    vy: 0,
    vz: -Math.cos(plane.heading) * plane.speed,
    life: 0.55,
    maxLife: 0.55,
    size: 1,
  });
}

function spawnBurst(x, y, z, colors, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 6 + Math.random() * 17;
    sim.particles.push({
      kind: 'burst',
      x, y, z,
      vx: Math.cos(a) * speed,
      vy: (Math.random() - 0.35) * 15,
      vz: Math.sin(a) * speed,
      life: 0.9 + Math.random() * 0.7,
      maxLife: 1.5,
      size: 0.55 + Math.random() * 0.8,
      color: colors[i % colors.length],
    });
  }
}

function spawnDust(count) {
  spawnDustAt(sim.plane.x, sim.plane.alt, sim.plane.z, count);
}

function spawnDustAt(x, y, z, count) {
  for (let i = 0; i < count; i++) {
    sim.particles.push({
      kind: 'dust',
      x: x + (Math.random() - 0.5) * 8,
      y: y + Math.random() * 2,
      z: z + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 7,
      vy: 1.5 + Math.random() * 3,
      vz: (Math.random() - 0.5) * 7,
      life: 0.8 + Math.random() * 0.8,
      maxLife: 1.6,
      size: 1.6 + Math.random() * 2.2,
    });
  }
}

function stepParticles(dt) {
  for (const particle of sim.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    if (particle.kind === 'burst') particle.vy -= 9 * dt;
    if (particle.kind === 'dust') particle.vy = damp(particle.vy, 0.4, 1.6, dt);
  }
  sim.particles = sim.particles.filter((particle) => particle.life > 0);
}

function stepBirds() {
  for (const bird of sim.birds) {
    const flock = bird.flock;
    const a = sim.time * flock.speed + bird.offset;
    bird.x = flock.x + Math.cos(a) * flock.r + Math.sin(bird.phase) * 14;
    bird.z = flock.z + Math.sin(a) * flock.r + Math.cos(bird.phase) * 14;
    bird.y = flock.y + Math.sin(sim.time * 0.7 + bird.phase) * 9;
  }
}

// ---- Menu autopilot and screenshot scenes ----------------------------------

function stepMenuDemo(dt) {
  const plane = sim.plane;
  plane.speed = 56;
  plane.throttle = 0.66;
  plane.heading = -0.28 + Math.sin(sim.time * 0.07) * 0.34;
  plane.roll = Math.cos(sim.time * 0.07) * 0.24;
  plane.pitch = Math.sin(sim.time * 0.23) * 0.045;
  plane.alt = 205 + Math.sin(sim.time * 0.17) * 26;
  const fwd = forwardOf(plane.heading);
  plane.x += fwd.x * plane.speed * dt;
  plane.z += fwd.z * plane.speed * dt;
  if (plane.z > 4300 || plane.x < -1500 || plane.x > 2400) {
    plane.x = -120;
    plane.z = 420;
  }
  plane.airborne = true;
  sim.groundHeight = Math.max(terrainHeight(plane.x, plane.z), 0);
  sim.gearDown = false;
  sim.verticalSpeed = Math.cos(sim.time * 0.17) * 4;
}

function setupShotScene(name) {
  sim.shotMode = true;
  const plane = sim.plane;
  const pose = (x, z, alt, heading, speed, throttle, roll, pitch) => {
    Object.assign(plane, { x, z, alt, heading, speed, throttle, roll, pitch, airborne: true });
  };
  if (name === 'cover') {
    sim.mode = 'flying';
    sim.run.legIndex = 0;
    sim.run.score = 0;
    sim.run.combo = 1;
    sim.run.elapsed = 96;
    sim.fuel = 84;
    sim.hull = 100;
    pose(92, 618, 164, -0.1, 61, 0.68, -0.26, 0.035);
    showToast('', '');
    sim.toast = null;
  } else if (name === 'drop') {
    sim.mode = 'flying';
    sim.run.legIndex = 1;
    sim.run.score = 740;
    sim.run.combo = 1.5;
    sim.run.comboTimer = 21;
    sim.run.elapsed = 214;
    sim.run.parcels = 5;
    sim.fuel = 76;
    sim.hull = 96;
    pose(-196, 1306, 152, -0.2, 52, 0.55, -0.16, 0.01);
    sim.parcels.push({
      x: -292, y: 112, z: 1428, vx: 4, vy: -7.4, vz: 9,
      age: 2.4, seed: 3.1, landed: false, restTimer: 0,
    });
    showToast('PARCEL AWAY', 'Drifting for the Brindle Bay green');
  } else if (name === 'landing') {
    sim.mode = 'flying';
    sim.run.legIndex = 6;
    sim.run.score = 3980;
    sim.run.combo = 2.5;
    sim.run.comboTimer = 18;
    sim.run.elapsed = 642;
    sim.run.parcels = 3;
    sim.fuel = 31;
    sim.hull = 88;
    pose(152, -952, 58, -0.16, 33, 0.27, -0.14, -0.045);
    showToast('FINAL APPROACH', 'Runway 36 — PAPI whites and reds');
  } else if (name === 'start') {
    sim.mode = 'menu';
    sim.run.legIndex = 0;
    pose(-120, 470, 205, -0.27, 56, 0.66, -0.14, 0.02);
  } else {
    return;
  }
  sim.run.results = route.slice(0, sim.run.legIndex).map((leg) => ({
    title: leg.title, points: leg.points, quality: 0.8, note: '',
  }));
  updateLegTarget();
  snapCamera();
}

// ---- Frame -----------------------------------------------------------------

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  if (sim.mode === 'paused') {
    draw();
    return;
  }
  sim.time += dt;
  if (sim.toastTimer > 0) sim.toastTimer -= dt;
  sim.damageFlash = Math.max(0, sim.damageFlash - dt * 2.2);

  if (sim.mode === 'menu') {
    if (!sim.shotMode) stepMenuDemo(dt);
    else sim.plane.alt += Math.sin(sim.time * 1.4) * dt * 1.6;
  } else if (sim.mode === 'flying') {
    if (sim.shotMode) {
      // Composed screenshot scenes: the world lives (prop, water, birds,
      // parcel sway) but the aeroplane holds its pose for the camera.
      sim.plane.alt += Math.sin(sim.time * 1.5) * dt * 1.4;
      sim.verticalSpeed = Math.cos(sim.time * 1.5) * 2;
      sim.groundHeight = Math.max(terrainHeight(sim.plane.x, sim.plane.z), 0);
      sim.gearDown = sim.plane.speed < 44;
      sim.run.elapsed += dt;
      if (sim.run.comboTimer > 0) sim.run.comboTimer -= dt;
    } else {
      // Two substeps keep ground contact honest at low frame rates.
      stepFlight(dt / 2);
      stepFlight(dt / 2);
    }
  }
  stepParcels(sim.shotMode ? dt * 0.25 : dt);
  stepParticles(dt);
  stepBirds();
  updateLegTarget();

  // Camera lag: heading, pitch and roll all trail the aeroplane.
  const headingDiff = wrapAngle(sim.plane.heading - cam.heading);
  cam.heading = wrapAngle(cam.heading + headingDiff * (1 - Math.exp(-2.6 * dt)));
  cam.pitch = damp(cam.pitch, sim.plane.pitch * 0.55, 2.8, dt);
  cam.roll = damp(cam.roll, sim.plane.roll * 0.55, 3.1, dt);
  cam.distance = sim.camDistance;

  if (sim.mode === 'flying' && !sim.shotMode) {
    audio.updateFlight(sim.plane.throttle, sim.plane.speed, sim.plane.airborne, sim.time);
    if (sim.stall) audio.stallWarning(sim.time);
  }
  draw();
}

function draw() {
  const camera = createCamera(sim.plane, cam, viewW, viewH, sim.shake, sim.time);
  // Where the active leg sits on screen, for the HUD marker.
  if (sim.leg) {
    const targetY = sim.leg.type === 'drop' ? terrainHeight(sim.leg.x, sim.leg.z) + 8 : sim.leg.alt;
    const projected = camera.project(sim.leg.x, targetY, sim.leg.z);
    sim.targetScreen = projected
      ? { x: projected.x, y: projected.y, behind: false }
      : { x: viewW / 2, y: viewH / 2, behind: true };
  } else {
    sim.targetScreen = null;
  }

  renderScene(ctx, camera, {
    plane: sim.plane,
    leg: sim.leg,
    parcels: sim.parcels,
    particles: sim.particles,
    birds: sim.birds,
    wind: sim.wind,
    time: sim.time,
    damageFlash: sim.damageFlash,
  });

  // The aeroplane, large in frame; shifted right behind the brief panel.
  const planeX = sim.mode === 'menu' ? viewW * 0.64 : viewW / 2;
  const planeY = viewH * 0.615 + Math.sin(sim.time * 2.1) * 2.2;
  const span = clamp(viewW * 0.335, 250, 470) / Math.sqrt(sim.camDistance);
  drawAircraft(ctx, planeX, planeY, span, {
    roll: sim.plane.roll,
    pitch: sim.plane.pitch,
    throttle: sim.plane.throttle,
    gearDown: sim.gearDown,
    hull: sim.hull,
    speed: sim.plane.speed,
  }, sim.time);

  if (sim.mode === 'menu') {
    drawStartScreen(ctx, viewW, viewH, sim);
  } else {
    drawHud(ctx, viewW, viewH, sim);
    if (sim.mode === 'paused') drawPauseScreen(ctx, viewW, viewH);
    if (sim.mode === 'result') drawResultScreen(ctx, viewW, viewH, sim);
  }
}

// Boot: menu demo over the valley, or a composed screenshot scene when the
// URL asks for one (?shot=cover|drop|landing|start).
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot') || (window.location.hash.match(/shot=(\w+)/) || [])[1];
sim.plane = {
  x: -120, z: 470, alt: 205, heading: -0.27, pitch: 0.02, roll: -0.14,
  speed: 56, throttle: 0.66, airborne: true,
};
updateLegTarget();
snapCamera();
if (shot) setupShotScene(shot);
announce('Solstice Mail Run. Press Enter or click to fly the evening post.');
window.__solstice = sim;
requestAnimationFrame(frame);
