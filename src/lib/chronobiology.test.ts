import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSolarCycle,
  calculateAgeProfile,
  calculateAncestralSleep,
  formatSolarTime,
  formatSolarTime12h,
  formatDuration,
  formatDayOfYear,
} from './chronobiology';

test('solar geometry accuracy at equinox, northern solstices, and southern hemisphere', () => {
  // March equinox (day 80) should have ~12h daylight across mid-latitudes
  const eq = calculateSolarCycle(51.5, 80);
  assert.ok(Math.abs(eq.daylightHours - 12) < 0.35, `Expected ~12h daylight, got ${eq.daylightHours}`);
  assert.equal(eq.solarRegime, 'normal');

  // Northern summer solstice at Edinburgh 55.9°N (day 172): long day (~17.5h), short night (~6.5h)
  const northSummer = calculateSolarCycle(55.9, 172);
  assert.ok(northSummer.daylightHours > 17 && northSummer.daylightHours < 18);
  assert.ok(northSummer.scotoperiodHours < 7);

  // Northern winter solstice at Edinburgh 55.9°N (day 355): short day (~6.8h), long night (~17.2h)
  const northWinter = calculateSolarCycle(55.9, 355);
  assert.ok(northWinter.scotoperiodHours > 16.5 && northWinter.scotoperiodHours < 17.6);

  // Southern hemisphere inversion: -54°S has long night in June (day 172) and short night in Dec (day 355)
  const southWinter = calculateSolarCycle(-54, 172);
  const southSummer = calculateSolarCycle(-54, 355);
  assert.ok(southWinter.scotoperiodHours > 16);
  assert.ok(southSummer.scotoperiodHours < 8);
});

test('polar night and midnight sun edge cases return finite numbers without NaN', () => {
  const polarNight = calculateSolarCycle(71, 355);
  assert.equal(polarNight.solarRegime, 'polar-night');
  assert.equal(polarNight.scotoperiodHours, 24);
  assert.equal(polarNight.daylightHours, 0);

  const polarDay = calculateSolarCycle(71, 172);
  assert.equal(polarDay.solarRegime, 'polar-day');
  assert.equal(polarDay.daylightHours, 24);
  assert.equal(polarDay.scotoperiodHours, 0);

  const planNight = calculateAncestralSleep(71, 355, 30);
  const planDay = calculateAncestralSleep(71, 172, 30);
  assert.ok(Number.isFinite(planNight.firstSleep.start));
  assert.ok(Number.isFinite(planDay.firstSleep.start));
  assert.equal(planNight.regime, 'biphasic');
  assert.equal(planDay.regime, 'monophasic');
});

test('natural bifurcation triggers strictly at high-latitude long nights, not equatorial or summer', () => {
  // Hadza equatorial Tanzania (-3.7°S) stays monophasic across solstices
  const hadzaJun = calculateAncestralSleep(-3.7, 172, 35);
  const hadzaDec = calculateAncestralSleep(-3.7, 355, 35);
  assert.equal(hadzaJun.regime, 'monophasic');
  assert.equal(hadzaDec.regime, 'monophasic');
  assert.equal(hadzaJun.watchInterval, null);
  assert.equal(hadzaJun.secondSleep, null);

  // Northern Europe (55.9°N) is monophasic in June and naturally bifurcates in December
  const edinburghSummer = calculateAncestralSleep(55.9, 172, 35);
  const edinburghWinter = calculateAncestralSleep(55.9, 355, 35);
  assert.equal(edinburghSummer.regime, 'monophasic');
  assert.equal(edinburghWinter.regime, 'biphasic');
  assert.ok(edinburghWinter.watchInterval !== null);
  assert.ok(edinburghWinter.secondSleep !== null);
  assert.ok(
    edinburghWinter.watchInterval.durationHours >= 1.5 &&
      edinburghWinter.watchInterval.durationHours <= 2.5,
    `Expected winter Watch between 1.5h and 2.5h, got ${edinburghWinter.watchInterval.durationHours}`
  );
  // Total nocturnal sleep equals first + second sleep
  assert.ok(
    Math.abs(
      edinburghWinter.firstSleep.durationHours +
        edinburghWinter.secondSleep.durationHours -
        edinburghWinter.totalSleepHours
    ) < 0.05
  );
});

test('age-related circadian phase delay peaks around age 19-20 and advances in older adulthood', () => {
  const child = calculateAgeProfile(9);
  const teen = calculateAgeProfile(16);
  const peak = calculateAgeProfile(20);
  const midlife = calculateAgeProfile(35);
  const elder = calculateAgeProfile(72);

  assert.ok(peak.phaseShiftHours > teen.phaseShiftHours);
  assert.ok(peak.phaseShiftHours > midlife.phaseShiftHours + 1.2);
  assert.ok(elder.phaseShiftHours < midlife.phaseShiftHours - 0.7);
  assert.ok(child.phaseShiftHours < peak.phaseShiftHours);

  // Verify actual sleep onset shifts later for age 20 than age 35 and age 72
  const plan20 = calculateAncestralSleep(55.9, 340, 20);
  const plan35 = calculateAncestralSleep(55.9, 340, 35);
  const plan72 = calculateAncestralSleep(55.9, 340, 72);

  assert.ok(plan20.firstSleep.startRel > plan35.firstSleep.startRel + 1.1);
  assert.ok(plan72.firstSleep.startRel < plan35.firstSleep.startRel - 0.7);
});

test('split nights per year match the README, and formatters produce valid output', () => {
  const splitNights = (latitude: number) =>
    Array.from({ length: 365 }, (_, i) => calculateAncestralSleep(latitude, i + 1, 35)).filter((p) => p.regime === 'biphasic').length;
  assert.deepEqual([0, 20, 30, 40, 51.5, 55.9, 60, 65].map(splitNights), [0, 0, 46, 96, 124, 132, 138, 146]);

  assert.equal(formatSolarTime(0), '00:00');
  assert.equal(formatSolarTime(21.5), '21:30');
  assert.equal(formatDayOfYear(1), 'Jan 1');
  assert.equal(formatDayOfYear(355), 'Dec 21');
});

import {
  placeFromTimezone,
  searchOfflineLocations,
  monthDayToDayOfYear,
  getMonthCalendarCells,
} from './locations';

test('location search and calendar date helpers resolve exact coordinates and days', () => {
  const tokyo = searchOfflineLocations('Tokyo');
  assert.ok(tokyo.length >= 1);
  assert.equal(tokyo[0].name, 'Tokyo');
  assert.ok(Math.abs(tokyo[0].latitude - 35.68) < 0.1);

  const reykjavik = searchOfflineLocations('reyk');
  assert.equal(reykjavik[0].name, 'Reykjavik');
  assert.ok(reykjavik[0].latitude > 64);

  assert.equal(monthDayToDayOfYear(0, 1), 1);
  assert.equal(monthDayToDayOfYear(5, 21), 172); // Jun 21
  assert.equal(monthDayToDayOfYear(11, 6), 340); // Dec 6
  assert.equal(monthDayToDayOfYear(11, 21), 355); // Dec 21
  assert.equal(formatDayOfYear(monthDayToDayOfYear(11, 6)), 'Dec 6');

  const decCells = getMonthCalendarCells(11);
  assert.equal(decCells.filter((c) => c !== null).length, 31);

  // 12-hour standard formatting with no leading zero on hours, and compact duration
  assert.equal(formatSolarTime12h(21.02), '9:01 PM');
  assert.equal(formatSolarTime12h(6.97), '6:58 AM');
  assert.equal(formatSolarTime12h(0.08), '12:05 AM');
  assert.equal(formatSolarTime12h(12.0), '12:00 PM');
  assert.equal(formatDuration(1.0833), '1h 5m');
  assert.equal(formatDuration(4.1333), '4h 8m');

  // High-Arctic Wainwright (Inupiat) polar decoupling
  const wainwright = searchOfflineLocations('Wainwright');
  assert.equal(wainwright[0].name, 'Wainwright');
  const polarWinter = calculateAncestralSleep(wainwright[0].latitude, 355, 35);
  const polarSummer = calculateAncestralSleep(wainwright[0].latitude, 172, 35);
  const edinburghWinter = calculateAncestralSleep(55.95, 355, 35);
  assert.equal(polarWinter.polarDecoupled, true);
  assert.equal(polarSummer.polarDecoupled, true);
  assert.equal(edinburghWinter.polarDecoupled, false);
});

import { timezoneObservesDst, isDstActiveOnDay } from './locations';

test('DST detection recognizes observing vs non-observing zones, hemispheres, and shifts times by +1h', () => {
  // Observing zones
  assert.equal(timezoneObservesDst('Europe/London'), true);
  assert.equal(timezoneObservesDst('America/New_York'), true);
  assert.equal(timezoneObservesDst('Australia/Sydney'), true);

  // Non-observing zones
  assert.equal(timezoneObservesDst('America/Phoenix'), false);
  assert.equal(timezoneObservesDst('Asia/Tokyo'), false);
  assert.equal(timezoneObservesDst('Atlantic/Reykjavik'), false);
  assert.equal(timezoneObservesDst('Africa/Dar_es_Salaam'), false);

  // Northern hemisphere summer vs winter (Jun 21 = day 172, Dec 6 = day 340)
  assert.equal(isDstActiveOnDay('Europe/London', 172), true);
  assert.equal(isDstActiveOnDay('Europe/London', 340), false);

  // Southern hemisphere summer vs winter (Sydney observes DST in Dec, not Jun)
  assert.equal(isDstActiveOnDay('Australia/Sydney', 340), true);
  assert.equal(isDstActiveOnDay('Australia/Sydney', 172), false);

  // Applying +1h DST shifts onset and wake by exactly +1h while keeping durations identical
  const stdPlan = calculateAncestralSleep(55.95, 172, 28, 0);
  const dstPlan = calculateAncestralSleep(55.95, 172, 28, 1);
  assert.equal(dstPlan.dstOffsetHours, 1);
  assert.ok(Math.abs(dstPlan.firstSleep.startRel - (stdPlan.firstSleep.startRel + 1)) < 0.001);
  assert.ok(Math.abs(dstPlan.firstSleep.endRel - (stdPlan.firstSleep.endRel + 1)) < 0.001);
  assert.equal(dstPlan.totalSleepHours, stdPlan.totalSleepHours);
});



test('the first place is guessed from the time zone', () => {
  assert.match(placeFromTimezone('America/New_York').name, /^New York/);
  assert.match(placeFromTimezone('America/Chicago').name, /^Chicago/);
  const unknown = placeFromTimezone('Asia/Kathmandu');
  assert.equal(unknown.longitude, 86.25);
});
