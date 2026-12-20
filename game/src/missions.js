// The evening mail run: seven legs over the Solstice valley, each a
// different flying problem — thread a ring, drop a parcel on a village
// green, skim a main street, then bring the aeroplane home before dark.
// Scoring lives here too: accuracy pays, combos multiply, and a smooth
// landing is worth more than a fast one.

import { coastX, riverX, RUNWAY } from './terrain.js';

export const MISSION_TYPES = {
  ring: { label: 'THREAD THE RING', verb: 'Fly through the glowing ring' },
  drop: { label: 'PARCEL DROP', verb: 'Press SPACE over the green to drop the parcel' },
  lowpass: { label: 'LOW PASS', verb: 'Cross the banner below 220 ft' },
  landing: { label: 'FINAL APPROACH', verb: 'Land on runway 36 and roll to a stop' },
};

// Legs are placed against the terrain features they celebrate: the coast
// ring hangs over Brindle Bay's harbour mouth, the Millford ring over the
// river bridge, the saddle ring in the gap the evening light pours through.
export function buildRoute() {
  return [
    {
      type: 'ring',
      title: 'Brindle Harbour Ring',
      detail: 'Thread the ring over the harbour mouth',
      x: coastX(1180) + 430,
      z: 1180,
      alt: 185,
      radius: 55,
      heading: 0.12,
      points: 600,
    },
    {
      type: 'drop',
      title: 'Brindle Bay Green',
      detail: 'Drop the parcel on the village green',
      x: -360,
      z: 1760,
      alt: 0,
      radius: 85,
      points: 800,
    },
    {
      type: 'ring',
      title: 'Millford Bridge Ring',
      detail: 'Thread the ring above the river bridge',
      x: riverX(2720),
      z: 2720,
      alt: 175,
      radius: 42,
      heading: -0.35,
      points: 700,
    },
    {
      type: 'lowpass',
      title: 'Larkspur Main Street',
      detail: 'Cross the banner low, below 220 ft',
      x: -120,
      z: 3920,
      alt: 58,
      radius: 60,
      heading: 0,
      points: 900,
    },
    {
      type: 'ring',
      title: 'Solstice Saddle Ring',
      detail: 'Thread the ring in the mountain saddle',
      x: 1050,
      z: 4520,
      alt: 360,
      radius: 48,
      heading: 2.5,
      points: 900,
    },
    {
      type: 'drop',
      title: 'Millford Market Square',
      detail: 'One more parcel, on the market square',
      x: 760,
      z: 2820,
      alt: 0,
      radius: 80,
      points: 800,
    },
    {
      type: 'landing',
      title: 'Home to Solstice Field',
      detail: 'Land on runway 36 before the light goes',
      x: RUNWAY.x,
      z: RUNWAY.z - 240,
      alt: RUNWAY.elevation,
      radius: 130,
      points: 1000,
    },
  ];
}

// A fresh run's bookkeeping: score, combo chain, per-leg results for the
// debrief screen, and the clock the valley's light is measured against.
export function createRun() {
  return {
    legIndex: 0,
    score: 0,
    combo: 1,
    comboTimer: 0,
    bestCombo: 1,
    parcels: 6,
    results: [],
    elapsed: 0,
    finished: false,
    verdict: '',
  };
}

export function currentLeg(run, route) {
  return run.legIndex < route.length ? route[run.legIndex] : null;
}

// Award points for a completed leg. `quality` is 0..1 (1 = dead centre /
// feather landing); the combo multiplier rewards keeping the chain alive.
export function awardLeg(run, leg, quality, note) {
  const base = Math.round(leg.points * (0.45 + 0.55 * quality));
  const total = Math.round(base * run.combo);
  run.score += total;
  run.results.push({ title: leg.title, points: total, quality, note });
  run.combo = Math.min(4, run.combo + 0.5);
  run.bestCombo = Math.max(run.bestCombo, run.combo);
  run.comboTimer = 30;
  run.legIndex += 1;
  return total;
}

// A missed ring or a parcel in a hedge: the leg still counts as flown, the
// combo chain breaks, and the debrief remembers.
export function missLeg(run, leg, note) {
  run.results.push({ title: leg.title, points: 0, quality: 0, note });
  run.combo = 1;
  run.comboTimer = 0;
  run.legIndex += 1;
}

export function tickCombo(run, dt) {
  if (run.comboTimer > 0) {
    run.comboTimer -= dt;
    if (run.comboTimer <= 0) run.combo = 1;
  }
}

// Ring quality from how close to the centre the crossing was.
export function ringQuality(offset, radius) {
  return Math.max(0, 1 - offset / radius);
}

// Drop quality from landing distance: inside 15 m is a bullseye.
export function dropQuality(distance, radius) {
  if (distance <= 15) return 1;
  return Math.max(0, 1 - (distance - 15) / Math.max(1, radius - 15));
}

// Landing quality from touchdown sink rate and centreline offset.
export function landingQuality(sinkRate, centreOffset) {
  const sinkScore = Math.max(0, 1 - Math.max(0, sinkRate - 0.6) / 3.4);
  const lineScore = Math.max(0, 1 - centreOffset / 24);
  return sinkScore * 0.7 + lineScore * 0.3;
}

export function gradeFor(run, route, hull) {
  const maxScore = route.reduce((sum, leg) => sum + leg.points, 0) * 2.2;
  const ratio = run.score / maxScore;
  if (hull <= 0) return 'The mail did not get through';
  if (ratio > 0.72) return 'Postmaster of the Solstice';
  if (ratio > 0.52) return 'First-class mail pilot';
  if (ratio > 0.34) return 'Reliable evening post';
  if (ratio > 0.16) return 'Mostly delivered';
  return 'The valley keeps its secrets';
}
