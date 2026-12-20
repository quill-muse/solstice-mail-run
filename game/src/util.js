// Small math helpers shared by every Solstice Mail Run module.
// Angles are radians; headings follow aviation convention (0 = north,
// increasing clockwise through east), positions are metres in a world where
// +x is east and +z is north.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Frame-rate independent smoothing: rate is roughly "per second" strength.
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Wrap an angle to [-PI, PI).
export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

// Heading in degrees 0..359 for the compass tape and readouts.
export function headingDegrees(heading) {
  let d = Math.round((heading / DEG) % 360);
  if (d < 0) d += 360;
  return d;
}

// Forward and right unit vectors for a heading, in world x/z.
export function forwardOf(heading) {
  return { x: Math.sin(heading), z: Math.cos(heading) };
}
export function rightOf(heading) {
  return { x: Math.cos(heading), z: -Math.sin(heading) };
}

// Deterministic 2D hash -> [0,1). The whole valley is built from these, so
// the world is identical on every load and in every screenshot.
export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

export function hash1(n) {
  const h = Math.sin(n * 127.1) * 43758.5453123;
  return h - Math.floor(h);
}

// Smooth value noise built on hash2, for hills and forest patches.
export function valueNoise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

// Fractal noise, 3 octaves, returns roughly [0,1].
export function fbm(x, z) {
  return (
    valueNoise(x, z) * 0.55 +
    valueNoise(x * 2.13 + 7.3, z * 2.13 + 3.1) * 0.3 +
    valueNoise(x * 4.41 + 13.7, z * 4.41 + 9.2) * 0.15
  );
}

// Mix two [r,g,b] colours; returns a CSS rgb() string.
export function mixColor(a, b, t) {
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r},${g},${bl})`;
}

export function shadeColor(c, f) {
  return `rgb(${Math.round(clamp(c[0] * f, 0, 255))},${Math.round(
    clamp(c[1] * f, 0, 255),
  )},${Math.round(clamp(c[2] * f, 0, 255))})`;
}

// Distance from point (px,pz) to segment (ax,az)-(bx,bz).
export function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1);
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return Math.hypot(px - cx, pz - cz);
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return `${m}:${String(rest).padStart(2, '0')}`;
}

export function formatDistance(metres) {
  if (metres >= 1000) return `${(metres / 1000).toFixed(1)} km`;
  return `${Math.round(metres / 10) * 10} m`;
}

// A tiny seeded RNG for particles and other transient scatter.
export function makeRng(seed) {
  let state = seed >>> 0 || 1;
  return function next() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
