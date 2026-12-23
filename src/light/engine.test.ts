import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAncestralSleep } from '../lib/chronobiology';
import { dayOfYearFor, solarToClockHours } from '../lib/locations';
import * as E from './engine';

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const LONDON = { latitude: 51.5074, longitude: -0.1278 };
// With its time zone, so these pass on a computer anywhere, GitHub's in UTC included.
const CHICAGO = { latitude: 41.85, longitude: -87.65, timezone: 'America/Chicago' };
const SCREEN: E.Screen = { nits: 300, backlight: 0.3, width: 34, height: 19, distance: 60 };

test('sun position, Meeus example 25.a', () => {
  const sun = E.sunPosition(Date.UTC(1992, 9, 13));
  near(sun.ra, 198.38083, 0.03, 'right ascension');
  near(sun.dec, -7.78507, 0.03, 'declination');
});

test('sunrise and sunset, London, 21 December 2026', () => {
  const alt = (m: number) => E.sunAltitude(Date.UTC(2026, 11, 21, 0, m), LONDON.latitude, LONDON.longitude) + 0.833;
  const cross = (a: number, b: number) => { for (let m = a; m < b; m++) if (alt(m) * alt(m + 1) <= 0) return m; return NaN; };
  near(cross(400, 560), 8 * 60 + 4, 2, 'sunrise');
  near(cross(900, 1000), 15 * 60 + 53, 2, 'sunset');
});

test('color temperature', () => {
  E.linearRGB(6500).forEach(v => near(v, 1, 1e-9, '6500K'));
  assert.equal(E.linearRGB(1500)[2], 0);
  for (let K = 1300, last = E.linearRGB(1200); K <= 6500; K += 100) {
    const c = E.linearRGB(K);
    assert.ok(c[1] >= last[1] && c[2] >= last[2], `monotone at ${K}`);
    last = c;
  }
});

const at = (line: Float64Array, m: number) => line[Math.round(m / 2)];
const kelvin = (line: Float64Array, m: number) => E.AXIS.t.fromU(at(line, m));

// The evening minute when the sun sinks past an altitude.
const cross = (day: E.SkyDay, alt: number) => day.sun.findIndex((s, i) => i > 360 && s <= alt) * 2;

test('twilight: full light until sunset, then a steady fade that ends with civil twilight', () => {
  for (const month of [0, 3, 6, 11]) {
    const day = E.skyDay(new Date(2026, month, 22), CHICAGO, 35), { t, b } = E.autoLight(day, SCREEN);
    const set = cross(day, -0.833), dusk = cross(day, -6);
    near(at(b, set - 2), 1, 1e-6, 'just before sunset');
    near(at(b, cross(day, -3.4)), 0.75, 0.05, 'halfway through twilight');
    near(at(b, dusk), 0.5, 1e-6, 'end of twilight');
    for (let m = set; m < dusk; m += 2) assert.ok(at(b, m + 2) <= at(b, m) && at(t, m + 2) <= at(t, m), `fading at ${m}`);
  }
  // Polar night still has a noon twilight; a dark noon farther north does not.
  const noon = (latitude: number) => Math.max(...E.autoLight(E.skyDay(new Date(2026, 11, 21), { latitude, longitude: 0 }, 35), SCREEN).b);
  assert.ok(noon(69) > 0.6 && noon(69) < 1);
  near(noon(75), 0.5, 1e-6, 'latitude 75');
});

test('campfire whenever you are up after dark, the gap between sleeps included, and sleep light while asleep', () => {
  for (const month of [0, 3, 6, 11]) for (const age of [12, 20, 35, 70]) {
    const day = E.skyDay(new Date(2026, month, 22), CHICAGO, age), { t, b } = E.autoLight(day, SCREEN);
    const camp = (from: number, to: number) => {
      for (let m = Math.ceil(Math.max(0, from) / 2) * 2; m <= Math.min(1440, to); m += 2) {
        near(kelvin(t, m), 1900, 1, `campfire color at ${m}`);
        near(at(b, m), 0.5, 1e-6, `campfire brightness at ${m}`);
      }
    };
    assert.equal(at(b, 720), 1);
    near(kelvin(t, 720), 6500, 1, 'midday color');
    camp(cross(day, -6), day.phases.find(p => p.kind === 'first' && p.from > 720)!.from - 20);
    for (const { kind, from, to } of day.phases) {
      if (kind === 'watch') { const glide = Math.min(10, (to - from) / 4); camp(from + glide, to - glide); continue; }
      for (let m = Math.ceil(Math.max(0, from) / 2) * 2; m <= Math.min(1440, to); m += 2) {
        near(kelvin(t, m), 1200, 1, `sleep color at ${m}`);
        near(at(b, m), E.sleepBright(SCREEN), 1e-6, `sleep brightness at ${m}`);
      }
    }
  }
});

test('sleep light stays under the limit on every screen, and readable on a laptop', () => {
  const screens = [[300, 34, 19, 60], [500, 33, 21, 55], [400, 60, 34, 60], [1000, 71, 40, 60], [4000, 71, 40, 50]];
  for (const [nits, width, height, distance] of screens) for (const backlight of [0, 0.5, 1]) {
    const screen = { nits, width, height, distance, backlight };
    assert.ok(E.bodyClockLux(1200, E.sleepBright(screen), screen) <= E.SLEEP_LIMIT + 1e-9, `${nits} nits`);
  }
  for (const [nits, width, height, distance] of screens.slice(0, 2)) assert.equal(E.sleepBright({ nits, width, height, distance, backlight: 1 }), 0.35);
  for (const { K } of [E.CAMPFIRE, E.SLEEP]) assert.equal(E.linearRGB(K)[2], 0, `no blue at ${K} K`);
});

test('where the winter sun stays low, noon is still full daylight', () => {
  const day = E.skyDay(new Date(2026, 11, 21), { latitude: 64.15, longitude: new Date(2026, 11, 21).getTimezoneOffset() / -4 }, 35);
  assert.equal(Math.max(...E.autoLight(day, SCREEN).b), 1);
});

test('sleep follows the wall clock and the sunset on the graph', () => {
  const midnight = new Date(2026, 11, 22), day = E.skyDay(midnight, { latitude: 41.85, longitude: -midnight.getTimezoneOffset() / 4 }, 35);
  const doy = 356, plan = calculateAncestralSleep(41.85, doy, 35), tonight = day.phases.find(p => p.kind === 'first' && p.from > 720)!;
  near(tonight.from - day.set!, plan.onsetAfterSunsetHours! * 60, 3, 'minutes from sunset to sleep');
});

test('the calculator and the sky agree on sunset all year', () => {
  const tz = -new Date(2026, 0, 1).getTimezoneOffset();
  for (const latitude of [-45, 0, 40, 60]) for (let m = 0; m < 12; m++) {
    const date = new Date(2026, m, 10), place = { latitude, longitude: tz / 4 }, day = E.skyDay(date, place, 35), doy = dayOfYearFor(date);
    const plan = calculateAncestralSleep(latitude, doy, 35, solarToClockHours(place.longitude, null, doy));
    near(day.set! / 60, plan.solar.sunset!, 4 / 60, `sunset, latitude ${latitude}, month ${m + 1}`);
  }
});

test('a place in another time zone keeps its own hours', () => {
  const date = new Date(2026, 11, 22), doy = 356;
  for (const place of [
    { latitude: 35.68, longitude: 139.69, timezone: 'Asia/Tokyo' },
    { latitude: 55.9, longitude: -3.19, timezone: 'Europe/London' },
  ]) {
    const day = E.skyDay(date, place, 35), plan = calculateAncestralSleep(place.latitude, doy, 35, solarToClockHours(place.longitude, place.timezone, doy));
    near(day.set! / 60, plan.solar.sunset!, 4 / 60, `${place.timezone} sunset`);
    near(day.phases.find(p => p.kind === 'first' && p.from > 720)!.from / 60, plan.firstSleep.start, 0.01, `${place.timezone} bedtime`);
  }
});

test('curves pass through points, stay in range, and join at midnight', () => {
  const pts = [{ t: 100, u: 0.1 }, { t: 400, u: 1 }, { t: 900, u: 1 }, { t: 1300, u: 0.2 }];
  const f = E.curve(pts);
  pts.forEach(p => near(f(p.t), p.u, 1e-12, 'point'));
  near(f(0), f(1440), 1e-9, 'midnight');
  E.sampleCurve(pts).forEach(u => assert.ok(u >= 0.1 - 1e-9 && u <= 1 + 1e-9));
  assert.equal(E.curve([{ t: 5, u: 0.4 }])(1000), 0.4);
});

test('an automatic line survives being turned into points', () => {
  for (const month of [2, 5, 11]) {
    const day = E.skyDay(new Date(2026, month, 1), CHICAGO, 35), u = E.autoLight(day, SCREEN).b, pts = E.fit(u), back = E.sampleCurve(pts);
    assert.ok(pts.length <= 16);
    let off = 0;
    u.forEach((v, i) => { if (Math.abs(back[i] - v) > 0.06) off++; });
    assert.ok(off < 12, `${off} samples off in month ${month + 1}`);
  }
});

test('polar day and night have no sunrise, and still give a schedule', () => {
  for (const month of [5, 11]) {
    const day = E.skyDay(new Date(2026, month, 21), { latitude: 71, longitude: 0 }, 35);
    assert.equal(day.rise, null);
    assert.equal(day.set, null);
    for (const u of E.autoLight(day, SCREEN).b) assert.ok(u >= E.B_MIN && u <= 1);
  }
});
