// The Solstice valley: one deterministic heightfield plus the places in it.
// A sea coast to the west, a river winding north through patchwork fields,
// four villages, and mountains closing the valley to the east and north.
// Everything here is pure data and pure functions of position — the renderer
// asks "how high, what colour" and this module answers.

import { clamp, fbm, hash2, lerp, smoothstep } from './util.js';

export const RUNWAY = {
  x: 0,
  z: 0,
  heading: 0, // runway 36, pointing north
  length: 920,
  width: 48,
  elevation: 14,
};

export const TOWNS = [
  { name: 'Solstice Field', x: 430, z: 140, radius: 340, houses: 46, seed: 11 },
  { name: 'Brindle Bay', x: -360, z: 1680, radius: 330, houses: 58, seed: 23 },
  { name: 'Millford', x: 760, z: 2720, radius: 360, houses: 64, seed: 37 },
  { name: 'Larkspur', x: -120, z: 3920, radius: 320, houses: 52, seed: 51 },
];

// The coastline wanders as it runs north; west of it is open sea.
export function coastX(z) {
  return -980 + 300 * Math.sin(z * 0.00042 + 0.6) + 120 * Math.sin(z * 0.0011);
}

// The river S-curves down the valley floor from the northern mountains.
export function riverX(z) {
  return 620 + 430 * Math.sin(z * 0.00058 + 1.15) + 90 * Math.sin(z * 0.0017);
}

function mountainMask(x, z) {
  const east = smoothstep(1500, 4300, x);
  const north = smoothstep(4700, 7200, z);
  const south = smoothstep(-2600, -5200, z) * 0.55;
  return clamp(Math.max(east, north) + south * 0.4, 0, 1);
}

// Ground elevation in metres. Sea floor is negative; the water surface is 0.
export function terrainHeight(x, z) {
  const coast = coastX(z);
  const seaT = smoothstep(coast - 260, coast + 420, x);
  let h = -7 + seaT * 26; // seabed up through beach to valley floor
  h += (fbm(x * 0.00045, z * 0.00045) - 0.45) * 46 * seaT; // rolling farmland
  h += (fbm(x * 0.0022 + 4, z * 0.0022) - 0.5) * 9 * seaT; // small undulations

  const mask = mountainMask(x, z);
  if (mask > 0) {
    const ridge = fbm(x * 0.00085 + 9, z * 0.00085 + 2);
    h += mask * mask * (340 + ridge * 780);
  }

  // Carve the river channel, but not through the mountains or the sea.
  const riverDist = Math.abs(x - riverX(z));
  const riverT = smoothstep(150, 42, riverDist) * seaT * (1 - mask);
  h = lerp(h, 3.5, riverT * 0.92);

  // Flatten ground under villages so houses sit level.
  for (const town of TOWNS) {
    const d = Math.hypot(x - town.x, z - town.z);
    if (d < town.radius * 1.35) {
      const t = smoothstep(town.radius * 1.35, town.radius * 0.45, d);
      h = lerp(h, 19, t * 0.82);
    }
  }

  // The airfield is dead flat: runway, apron and the grass around it.
  const fieldDx = Math.abs(x - RUNWAY.x);
  const fieldDz = Math.abs(z - RUNWAY.z);
  const fieldT =
    smoothstep(330, 130, fieldDx) * smoothstep(760, 520, fieldDz);
  h = lerp(h, RUNWAY.elevation, clamp(fieldT, 0, 1));

  return h;
}

export function isWater(x, z) {
  if (terrainHeight(x, z) < 0.4) return true;
  const riverDist = Math.abs(x - riverX(z));
  return riverDist < 46 && x > coastX(z) + 60 && mountainMask(x, z) < 0.35;
}

export function onRunway(x, z) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + 4 &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2
  );
}

const FIELD_PALETTE = [
  [104, 148, 62], // young wheat green
  [140, 166, 70], // meadow
  [196, 164, 84], // ripe barley gold
  [86, 128, 58], // pasture
  [168, 132, 74], // ploughed ochre
  [118, 156, 92], // clover
  [210, 182, 104], // straw
  [76, 116, 64], // deep grass
];

// Base ground colour at a point, before slope shading and fog.
// `time` lets the sea and river glitter.
export function groundColor(x, z, height, time) {
  const coast = coastX(z);

  // Sea: deep teal near the shore lightening over sandbanks, sun glitter.
  if (height < 0.4) {
    const depthT = clamp(-height / 9, 0, 1);
    const sparkle = hash2(Math.floor(x / 55), Math.floor(z / 55));
    const glint = sparkle > 0.86 ? 26 * (0.5 + 0.5 * Math.sin(time * 2.2 + sparkle * 40)) : 0;
    return [
      lerp(64, 22, depthT) + glint,
      lerp(138, 92, depthT) + glint,
      lerp(150, 128, depthT) + glint * 0.8,
    ];
  }

  // River: brighter, faster-looking water with pale riffles.
  const riverDist = Math.abs(x - riverX(z));
  if (riverDist < 52 && mountainMask(x, z) < 0.35) {
    const riffle = hash2(Math.floor(x / 34), Math.floor(z / 34 + time * 0.6));
    const edge = smoothstep(52, 30, riverDist);
    return [
      lerp(96, 52, edge) + (riffle > 0.8 ? 22 : 0),
      lerp(150, 128, edge) + (riffle > 0.8 ? 18 : 0),
      lerp(140, 142, edge),
    ];
  }

  // Beach sand and the pale shingle just above the waterline.
  if (x < coast + 130 && height < 9) {
    const t = clamp(height / 9, 0, 1);
    return [lerp(226, 198, t), lerp(196, 168, t), lerp(146, 118, t)];
  }

  // Airfield grass, mown in alternating strips beside the runway.
  const fieldDx = Math.abs(x - RUNWAY.x);
  const fieldDz = Math.abs(z - RUNWAY.z);
  if (fieldDx < 210 && fieldDz < 620) {
    const strip = Math.floor((z + 620) / 62) % 2 === 0;
    return strip ? [96, 142, 66] : [84, 130, 58];
  }

  // Village ground: warm grey lanes and gardens.
  for (const town of TOWNS) {
    const d = Math.hypot(x - town.x, z - town.z);
    if (d < town.radius) {
      const garden = hash2(Math.floor(x / 68), Math.floor(z / 68));
      if (garden > 0.62) return [112, 146, 78];
      return [154, 140, 118];
    }
  }

  // Mountains: grass giving way to scree, rock and a dusting of snow.
  if (height > 150) {
    const rockT = smoothstep(330, 640, height);
    const snowT = smoothstep(700, 940, height + (fbm(x * 0.004, z * 0.004) - 0.5) * 160);
    const moor = fbm(x * 0.0016 + 31, z * 0.0016 + 7);
    let c = [
      lerp(84 + moor * 34, 116, rockT),
      lerp(118 + moor * 26, 102, rockT),
      lerp(66 + moor * 18, 94, rockT),
    ];
    c = [lerp(c[0], 238, snowT), lerp(c[1], 240, snowT), lerp(c[2], 246, snowT)];
    return c;
  }

  // Forest patches on the valley shoulders.
  const forest = fbm(x * 0.0009 + 21, z * 0.0009 + 5);
  if (forest > 0.62 && height > 26) {
    const fleck = hash2(Math.floor(x / 26), Math.floor(z / 26));
    return [52 + fleck * 22, 92 + fleck * 30, 52 + fleck * 16];
  }

  // Patchwork fields: one crop per parcel, dark hedgerow on the boundary.
  const cell = 198;
  const cx = Math.floor(x / cell);
  const cz = Math.floor(z / cell);
  const pick = FIELD_PALETTE[Math.floor(hash2(cx * 3.7, cz * 9.1) * FIELD_PALETTE.length)];
  const fx = (x / cell) % 1;
  const fz = (z / cell) % 1;
  const edgeDist = Math.min(fx, 1 - fx, fz, 1 - fz) * cell;
  const rowShade = 0.94 + 0.06 * Math.sin(x * 0.55 + hash2(cx, cz) * 9);
  if (edgeDist < 7) return [62, 96, 48]; // hedgerow
  return [pick[0] * rowShade, pick[1] * rowShade, pick[2] * rowShade];
}

// ---- Deterministic scatter: houses, trees, boats, landmarks -------------

function scatterInTown(town) {
  const houses = [];
  for (let i = 0; i < town.houses; i++) {
    const a = hash2(town.seed, i * 1.37) * Math.PI * 2;
    const r = Math.sqrt(hash2(town.seed + 5, i * 2.91)) * town.radius * 0.86;
    const x = town.x + Math.cos(a) * r;
    const z = town.z + Math.sin(a) * r * 0.82;
    houses.push({
      x,
      z,
      w: 13 + hash2(i, town.seed) * 13,
      d: 11 + hash2(i + 40, town.seed) * 10,
      h: 7 + hash2(i + 80, town.seed) * 8,
      rot: Math.floor(hash2(i + 120, town.seed) * 4) * (Math.PI / 2) + (hash2(i, 7) - 0.5) * 0.24,
      wall: Math.floor(hash2(i + 160, town.seed) * 5),
      roof: Math.floor(hash2(i + 200, town.seed) * 4),
    });
  }
  return houses;
}

export const HOUSES = TOWNS.flatMap(scatterInTown);

export const WALL_COLORS = ['#e8dcc4', '#dfc9a8', '#e6e2d6', '#d9b48f', '#cfd6cf'];
export const ROOF_COLORS = ['#9c4a34', '#7c4a3a', '#5d6670', '#a85f3c'];

// Trees favour forest patches, riverbanks, hedgerows and village edges.
export const TREES = (() => {
  const trees = [];
  for (let i = 0; i < 2600 && trees.length < 1150; i++) {
    const x = -1500 + hash2(i * 1.91, 3.3) * 5200;
    const z = -2200 + hash2(i * 2.47, 8.9) * 8200;
    const h = terrainHeight(x, z);
    if (h < 4 || h > 300) continue;
    if (Math.abs(x - riverX(z)) < 62) continue;
    if (Math.abs(x) < 240 && Math.abs(z) < 640) continue; // keep the field clear
    const forest = fbm(x * 0.0009 + 21, z * 0.0009 + 5);
    const nearTown = TOWNS.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius * 1.15);
    if (forest < 0.56 && !nearTown && hash2(i, 44) > 0.22) continue;
    trees.push({
      x,
      z,
      h,
      size: 9 + hash2(i, 12) * 11,
      pine: hash2(i, 18) > 0.45,
      tone: hash2(i, 24),
    });
  }
  return trees;
})();

export const BOATS = (() => {
  const boats = [];
  for (let i = 0; i < 14; i++) {
    const z = -900 + i * 460 + hash2(i, 31) * 260;
    boats.push({
      x: coastX(z) - 320 - hash2(i, 37) * 900,
      z,
      heading: hash2(i, 41) * Math.PI * 2,
      sail: hash2(i, 43) > 0.3,
    });
  }
  return boats;
})();

export const LANDMARKS = [
  { kind: 'lighthouse', x: coastX(2150) + 40, z: 2150, name: 'Brindle Light' },
  { kind: 'windmill', x: 1180, z: 2050, name: 'Millford windmill' },
  { kind: 'watertower', x: 300, z: -420, name: 'Field water tower' },
  { kind: 'spire', x: -120, z: 3920, name: 'Larkspur spire' },
  { kind: 'spire', x: 760, z: 2720, name: 'Millford spire' },
  { kind: 'hangar', x: 150, z: -260, name: 'Mail hangar' },
  { kind: 'hangar', x: 168, z: -120, name: 'Fuel hangar' },
];

// Roads as polylines: the coast road, the valley road, village spurs.
export const ROADS = (() => {
  const coast = [];
  for (let z = -1800; z <= 5600; z += 300) coast.push([coastX(z) + 240, z]);
  const valley = [];
  for (let z = -1600; z <= 5200; z += 300) valley.push([riverX(z) - 190, z]);
  return [
    coast,
    valley,
    [[210, -60], [430, 60], [620, 420], [700, 1100], [760, 2000], [760, 2720]],
    [[-360, 1680], [-160, 2100], [180, 2500], [620, 2660], [760, 2720]],
    [[-120, 3920], [240, 3500], [560, 3120], [760, 2720]],
    [[120, 40], [430, 140]],
  ];
})();

// The Millford bridge: a deck crossing the river east of the village.
export const BRIDGE = { z: 2720, halfSpan: 150 };
