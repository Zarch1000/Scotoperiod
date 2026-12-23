// Sky, light and curve math for the screen. No DOM in here, so it can be tested in Node.
import { calculateAncestralSleep } from '../lib/chronobiology';
import { dayOfYearFor, getTimezoneOffsetMinutes, solarToClockHours } from '../lib/locations';

export type Axis = 't' | 'b';
export interface Pt { t: number; u: number }              // minute of the day, height on the axis 0..1
export interface Lines { t: Float64Array; b: Float64Array }
export interface Screen { nits: number; backlight: number; width: number; height: number; distance: number }
export interface Phase { kind: 'first' | 'watch' | 'second'; from: number; to: number }   // minutes from today's midnight
export interface SkyDay { sun: Float64Array; rise: number | null; set: number | null; phases: Phase[] }
export interface Place { latitude: number; longitude: number; timezone?: string | null }
type RGB = [number, number, number];

export const DAY = 1440;            // minutes
export const STEP = 2;              // minutes between samples
export const N = DAY / STEP + 1;    // samples per day, both midnights included
export const GAMMA = 2.2;

const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);
const atan2 = (y: number, x: number) => Math.atan2(y, x) / RAD;
const asin = (x: number) => Math.asin(Math.max(-1, Math.min(1, x))) / RAD;
const wrap = (d: number) => ((d % 360) + 360) % 360;
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/* ---------- sun ---------- */

// Paul Schlyter's method, about 1' off.
export function sunPosition(ms: number) {
  const d = ms / 864e5 + 2440587.5 - 2451543.5;
  const ecl = 23.4393 - 3.563e-7 * d;
  const w = 282.9404 + 4.70935e-5 * d;
  const e = 0.016709 - 1.151e-9 * d;
  const M = wrap(356.0470 + 0.9856002585 * d);
  const E = M + e / RAD * sin(M) * (1 + e * cos(M));
  const lon = wrap(atan2(Math.sqrt(1 - e * e) * sin(E), cos(E) - e) + w);
  return {
    gmst: wrap(M + w + 180 + (d - Math.floor(d)) * 360),
    ra: wrap(atan2(sin(lon) * cos(ecl), cos(lon))), dec: asin(sin(lon) * sin(ecl)),
  };
}

export function sunAltitude(ms: number, lat: number, lon: number) {
  const { gmst, ra, dec } = sunPosition(ms);
  return asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(gmst + lon - ra));
}

/* ---------- light at the eye ---------- */

export const whiteNits = ({ nits, backlight }: Screen) =>
  nits * (0.04 + 0.96 * clamp(backlight, 0, 1));                      // panels don't reach zero

// All the light of a white screen with no tint or dimming, in lux.
export function screenLux(s: Screen) {
  const { width, height, distance } = s;
  const X = width / 2 / distance, Y = height / 2 / distance;
  const a = Math.sqrt(1 + X * X), b = Math.sqrt(1 + Y * Y);
  return whiteNits(s) * 2 * (X / a * Math.atan(Y / a) + Y / b * Math.atan(X / b));
}

// How strongly each primary drives the body clock, as melanopic lux per lux. Rounded up
// from the melanopsin curve: green is the narrow, bluish green of the worst screens.
const MELANOPIC: RGB = [0.02, 1, 20];

// Light that reaches the body clock from a white page, in melanopic lux.
export function bodyClockLux(K: number, bright: number, screen: Screen) {
  const [r, g, b] = linearRGB(K);
  return screenLux(screen) * bright ** GAMMA
    * (0.2126 * r * MELANOPIC[0] + 0.7152 * g * MELANOPIC[1] + 0.0722 * b * MELANOPIC[2]);
}

/* ---------- color temperature ---------- */

export const K_MIN = 1200, K_MAX = 6500;
const K_STEP = 10;

// Planck spectrum -> CIE 1931 (Wyman 2013 fit) -> linear sRGB, 6500 K = white.
const TABLE: RGB[] = (() => {
  const g = (x: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
  const raw = (K: number) => {
    let X = 0, Y = 0, Z = 0;
    for (let nm = 380; nm <= 780; nm += 5) {
      const p = nm ** -5 / (Math.exp(1.438777e7 / (nm * K)) - 1);
      X += p * (0.362 * g(nm, 442, 0.0624, 0.0374) + 1.056 * g(nm, 599.8, 0.0264, 0.0323) - 0.065 * g(nm, 501.1, 0.049, 0.0382));
      Y += p * (0.821 * g(nm, 568.8, 0.0213, 0.0247) + 0.286 * g(nm, 530.9, 0.0613, 0.0322));
      Z += p * (1.217 * g(nm, 437, 0.0845, 0.0278) + 0.681 * g(nm, 459, 0.0385, 0.0725));
    }
    return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
  };
  const white = raw(K_MAX), out: RGB[] = [];
  for (let K = K_MIN; K <= K_MAX; K += K_STEP) {
    const c = raw(K).map((v, i) => Math.max(0, v / white[i]));
    const m = Math.max(...c);
    out.push(c.map(v => v / m) as RGB);
  }
  return out;
})();

export function linearRGB(K: number): RGB {
  const x = (clamp(K, K_MIN, K_MAX) - K_MIN) / K_STEP;
  const i = Math.min(Math.floor(x), TABLE.length - 2), f = x - i;
  return TABLE[i].map((v, j) => lerp(v, TABLE[i + 1][j], f)) as RGB;
}

// The multipliers that go to the screen.
export const tint = (K: number, bright: number) => linearRGB(K).map(v => bright * v ** (1 / GAMMA));

/* ---------- axes ---------- */

// The dimmest the screen ever gets, as a share of its signal.
export const B_MIN = 0.04;

export const AXIS = {
  t: {
    ticks: [6500, 5000, 4000, 3000, 2000, 1200],
    toU: (v: number) => Math.log(v / K_MIN) / Math.log(K_MAX / K_MIN),
    fromU: (u: number) => K_MIN * (K_MAX / K_MIN) ** clamp(u, 0, 1),
    text: (v: number) => Math.round(v / 10) * 10 + 'K',
  },
  b: {
    ticks: [1, 0.75, 0.5, 0.25, 0],
    toU: (v: number) => v,
    fromU: (u: number) => clamp(u, B_MIN, 1),
    text: (v: number) => Math.round(v * 100) + '%',
  },
};

/* ---------- curves ---------- */

// Monotone cubic through the points, joined across midnight. Never overshoots.
export function curve(pts: Pt[]): (t: number) => number {
  const n = pts.length;
  if (n === 1) return () => pts[0].u;
  const h = pts.map((p, i) => (i < n - 1 ? pts[i + 1].t : pts[0].t + DAY) - p.t);
  const s = pts.map((p, i) => (pts[(i + 1) % n].u - p.u) / h[i]);
  const m = pts.map((_, i) => {
    const j = (i + n - 1) % n;
    if (s[j] * s[i] <= 0) return 0;
    const a = 2 * h[i] + h[j], b = h[i] + 2 * h[j];
    return (a + b) / (a / s[j] + b / s[i]);
  });
  return t => {
    let i = n - 1;
    while (i > 0 && pts[i].t > t) i--;
    if (t < pts[0].t) { i = n - 1; t += DAY; }
    const j = (i + 1) % n, x = (t - pts[i].t) / h[i], y = 1 - x;
    return (1 + 2 * x) * y * y * pts[i].u + x * y * y * h[i] * m[i]
      + x * x * (3 - 2 * x) * pts[j].u - x * x * y * h[i] * m[j];
  };
}

export const sampleCurve = (pts: Pt[]) => {
  const f = curve(pts);
  return Float64Array.from({ length: N }, (_, i) => f(i * STEP));
};

// A few points that trace the samples, so an automatic line can be edited. They
// start at the corners, are added where the trace is worst, then thinned out.
export function fit(u: Float64Array, tolerance = 0.03, most = 16): Pt[] {
  const bend = (i: number) => (i < 6 || i >= N - 6 ? 0 : Math.abs(u[i - 6] - 2 * u[i] + u[i + 6]));
  let at: number[] = [];
  for (let i = 6; i < N - 6; i++) {
    const b = bend(i);
    let peak = b > 0.02;
    for (let j = 1; peak && j <= 10; j++) peak = b > bend(i - j) && b >= bend(i + j);
    if (peak) at.push(Math.abs(u[i - 6] - u[i]) < Math.abs(u[i + 6] - u[i]) ? i - 4 : i + 4);   // onto the flat side
  }
  if (!at.length) at = [u.indexOf(Math.max(...u))];

  const pts = (list: number[]): Pt[] => list.map(i => ({ t: i * STEP, u: u[i] }));
  const worst = (list: number[]) => {
    const s = sampleCurve(pts(list)), w = { err: 0, i: -1 };
    for (let i = 0; i < N - 1; i++) {
      const err = Math.abs(s[i] - u[i]);
      if (err > w.err && list.every(j => Math.abs(j - i) > 4)) { w.err = err; w.i = i; }
    }
    return w;
  };
  for (let w = worst(at); w.err > tolerance && at.length < most; w = worst(at)) {
    at.push(w.i);
    at.sort((a, b) => a - b);
  }
  for (;;) {
    let best = Infinity, fewer = at;
    if (at.length > 1) for (const drop of at) {
      const rest = at.filter(i => i !== drop), { err } = worst(rest);
      if (err < best) { best = err; fewer = rest; }
    }
    if (best > tolerance) return pts(at);
    at = fewer;
  }
}

/* ---------- one day at one place ---------- */

export const minuteToMs = (midnight: Date, m: number) =>
  new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate(), 0, m).getTime();

// A far-off place is lived at its own hours: 9 PM here gets the sky of 9 PM there, which
// keeps the screen on the times the calculator shows. Zero in your own time zone.
export function clockShift(midnight: Date, timezone?: string | null) {
  if (!timezone) return 0;
  const [y, m, d] = [midnight.getFullYear(), midnight.getMonth(), midnight.getDate()];
  const here = -new Date(y, m, d, 12).getTimezoneOffset();
  return (here - (getTimezoneOffsetMinutes(timezone, m, d, y) ?? here)) * 6e4;
}

// Last night's and tonight's sleep from the calculator, on the place's clock.
export function sleepPhases(midnight: Date, { latitude, longitude, timezone }: Place, age: number): Phase[] {
  return [0, 1].flatMap(night => {
    const eve = new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() + night - 1);
    const day = dayOfYearFor(eve);
    const plan = calculateAncestralSleep(latitude, day, age, solarToClockHours(longitude, timezone, day));
    const span = (kind: Phase['kind'], w: { startRel: number; endRel: number } | null) =>
      (w ? [{ kind, from: night * DAY + w.startRel * 60, to: night * DAY + w.endRel * 60 }] : []);
    return [...span('first', plan.firstSleep), ...span('watch', plan.watchInterval), ...span('second', plan.secondSleep)];
  });
}

export function skyDay(midnight: Date, place: Place, age: number): SkyDay {
  const shift = clockShift(midnight, place.timezone);
  const sun = Float64Array.from({ length: N }, (_, i) =>
    sunAltitude(minuteToMs(midnight, i * STEP) + shift, place.latitude, place.longitude));
  const cross = (up: boolean) => {
    for (let i = 1; i < N; i++) {
      const a = sun[i - 1] + 0.833, b = sun[i] + 0.833;
      if (up ? a < 0 && b >= 0 : a >= 0 && b < 0) return (i - 1 + a / (a - b)) * STEP;
    }
    return null;
  };
  return { sun, rise: cross(true), set: cross(false), phases: sleepPhases(midnight, place, age) };
}

/* ---------- automatic light ---------- */

// Neither color has any blue in it. 1900 K is the coolest that doesn't.
export const CAMPFIRE = { K: 1900, bright: 0.5 };   // awake after dark, the gap between two sleeps included
export const SLEEP = { K: K_MIN, bright: 0.35 };

// The most light the body clock should get while asleep, in melanopic lux (Brown 2022).
export const SLEEP_LIMIT = 1;
const GLIDE = 20;   // minutes from campfire to sleep light, ending at bedtime, and back after waking

// Dimmer than usual only on a screen so bright, big or close that it would pass the limit.
export const sleepBright = (screen: Screen) =>
  clamp((SLEEP_LIMIT / bodyClockLux(SLEEP.K, 1, screen)) ** (1 / GAMMA), B_MIN, SLEEP.bright);

// 0 while the sun is up, 1 once it is 6 degrees down, where civil twilight ends and people
// need a fire to see by. In between, the screen fades with the sky.
export const darkness = (sunAlt: number) => smooth((-0.833 - sunAlt) / (6 - 0.833));

// How far into sleep light a minute is, 0..1.
export function asleep(phases: Phase[], m: number) {
  const glide = (edge: number) => {
    const gap = phases.find(p => p.kind === 'watch' && (p.from === edge || p.to === edge));
    return gap ? Math.min(GLIDE / 2, (gap.to - gap.from) / 4) : GLIDE;    // quicker, so the gap gets its campfire
  };
  return phases.filter(p => p.kind !== 'watch').reduce((most, { from, to }) =>
    Math.max(most, m < from ? smooth(1 - (from - m) / glide(from)) : m > to ? smooth(1 - (m - to) / glide(to)) : 1), 0);
}

// Full by day, a campfire once twilight is over, and light the body clock ignores while asleep.
export function autoLight(day: SkyDay, screen: Screen): Lines {
  const dark = day.sun.map(darkness), rest = dark.map((_, i) => asleep(day.phases, i * STEP));
  const line = (camp: number, sleep: number) => dark.map((d, i) => lerp(lerp(1, camp, d), sleep, rest[i]));
  return {
    t: line(AXIS.t.toU(CAMPFIRE.K), AXIS.t.toU(SLEEP.K)),
    b: line(CAMPFIRE.bright, sleepBright(screen)),
  };
}
