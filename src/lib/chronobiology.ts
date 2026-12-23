export type SleepRegime = 'monophasic' | 'transitional' | 'biphasic';

export type SolarRegime = 'normal' | 'polar-day' | 'polar-night';

export interface SolarCycle {
  latitude: number;
  dayOfYear: number;
  declinationDeg: number;
  solarRegime: SolarRegime;
  sunrise: number | null; // True solar hours [0, 24)
  sunset: number | null;
  civilDawn: number | null;
  civilDusk: number | null;
  astronomicalDawn: number | null;
  astronomicalDusk: number | null;
  daylightHours: number;
  scotoperiodHours: number; // Sunset-to-sunrise dark hours
  thermalNadir: number; // Clock hours [0, 24), ambient temperature minimum
  dstOffsetHours: number; // 0 = solar time, 1 = solar + DST, other values = local clock minus solar time
}

export interface AgeCircadianProfile {
  age: number;
  phaseShiftHours: number; // Positive = biological delay (owl), Negative = advance (lark)
  baseSleepHours: number;
  lifeStage: string;
  sentinelRole: string;
}

export interface SleepWindow {
  start: number; // True solar hours [0, 24)
  end: number; // True solar hours [0, 24)
  startRel: number; // Hours relative to solar midnight (e.g., -2.5 = 21:30, +4.5 = 04:30)
  endRel: number;
  durationHours: number;
}

export interface AncestralSleepPlan {
  solar: SolarCycle;
  ageProfile: AgeCircadianProfile;
  regime: SleepRegime;
  bifurcationIndex: number; // 0 = consolidated, 1 = fully bifurcated
  totalSleepHours: number;
  totalNocturnalRestHours: number; // Sleep + quiet Watch
  firstSleep: SleepWindow;
  watchInterval: SleepWindow | null;
  secondSleep: SleepWindow | null;
  onsetAfterSunsetHours: number | null;
  wakeRelativeToDawnHours: number | null; // Negative = before sunrise/dawn
  middayRestNote: string | null;
  polarDecoupled: boolean;
  decouplingNote: string | null;
  dstOffsetHours: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export const BIFURCATION_ONSET_HOURS = 12.9;
export const BIFURCATION_FULL_HOURS = 13.6;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function wrapSolarHour(hour: number): number {
  const mod = hour % 24;
  return mod < 0 ? mod + 24 : mod;
}

/**
 * Computes half-day duration in hours for a given solar altitude threshold (deg).
 * Returns 12 for continuous daylight above threshold, 0 for continuous darkness.
 */
function halfDayHoursForAltitude(latDeg: number, declDeg: number, altitudeDeg: number): number {
  const latRad = clamp(latDeg, -89.5, 89.5) * DEG_TO_RAD;
  const declRad = declDeg * DEG_TO_RAD;
  const altRad = altitudeDeg * DEG_TO_RAD;

  const cosOmega =
    (Math.sin(altRad) - Math.sin(latRad) * Math.sin(declRad)) /
    (Math.cos(latRad) * Math.cos(declRad));

  if (cosOmega <= -1) return 12;
  if (cosOmega >= 1) return 0;

  return (Math.acos(cosOmega) * RAD_TO_DEG) / 15;
}

/**
 * Calculates True Solar Time geometry (Solar Noon = 12:00, Solar Midnight = 00:00)
 * completely independent of modern civil time zones or DST.
 */
export function calculateSolarCycle(
  latitude: number,
  dayOfYear: number,
  dstOffsetHours = 0
): SolarCycle {
  const lat = clamp(latitude, -75, 75);
  const day = clamp(Math.round(dayOfYear), 1, 365);
  const dst = dstOffsetHours;

  // Spencer (1971) declination series, accurate to ~0.03°, so sunset agrees with the sky model
  const g = ((2 * Math.PI) / 365) * (day - 0.5);
  const declinationDeg =
    (0.006918 -
      0.399912 * Math.cos(g) +
      0.070257 * Math.sin(g) -
      0.006758 * Math.cos(2 * g) +
      0.000907 * Math.sin(2 * g) -
      0.002697 * Math.cos(3 * g) +
      0.00148 * Math.sin(3 * g)) *
    RAD_TO_DEG;

  // Sunrise/sunset refraction-adjusted elevation = -0.833°
  const halfDay = halfDayHoursForAltitude(lat, declinationDeg, -0.833);
  const halfCivil = halfDayHoursForAltitude(lat, declinationDeg, -6);
  const halfAstro = halfDayHoursForAltitude(lat, declinationDeg, -18);

  const daylightHours = halfDay * 2;
  const scotoperiodHours = 24 - daylightHours;

  let solarRegime: SolarRegime = 'normal';
  if (halfDay >= 12) solarRegime = 'polar-day';
  else if (halfDay <= 0) solarRegime = 'polar-night';

  const baseSunrise = solarRegime === 'normal' ? 12 - halfDay : null;
  const baseSunset = solarRegime === 'normal' ? 12 + halfDay : null;
  const sunrise = baseSunrise !== null ? wrapSolarHour(baseSunrise + dst) : null;
  const sunset = baseSunset !== null ? wrapSolarHour(baseSunset + dst) : null;
  const civilDawn = halfCivil > 0 && halfCivil < 12 ? wrapSolarHour(12 - halfCivil + dst) : null;
  const civilDusk = halfCivil > 0 && halfCivil < 12 ? wrapSolarHour(12 + halfCivil + dst) : null;
  const astronomicalDawn =
    halfAstro > 0 && halfAstro < 12 ? wrapSolarHour(12 - halfAstro + dst) : null;
  const astronomicalDusk =
    halfAstro > 0 && halfAstro < 12 ? wrapSolarHour(12 + halfAstro + dst) : null;

  // Ambient thermal minimum typically occurs ~30–45 minutes before sunrise (Yetish et al. 2015)
  let baseNadir: number;
  if (solarRegime === 'normal' && baseSunrise !== null) {
    baseNadir = clamp(baseSunrise - 0.45, 2.5, 7.6);
  } else if (solarRegime === 'polar-day') {
    baseNadir = 3.0;
  } else {
    baseNadir = 5.6;
  }
  const thermalNadir = wrapSolarHour(baseNadir + dst);

  return {
    latitude: lat,
    dayOfYear: day,
    declinationDeg,
    solarRegime,
    sunrise,
    sunset,
    civilDawn,
    civilDusk,
    astronomicalDawn,
    astronomicalDusk,
    daylightHours,
    scotoperiodHours,
    thermalNadir,
    dstOffsetHours: dst,
  };
}

/**
 * Models circadian phase shift across the human lifespan based on:
 * - Roenneberg et al. (2004, Current Biology) MCTQ lifespan chronotype trajectory
 *   (sharp delay through adolescence peaking around age 19-20, advancing steadily thereafter)
 * - Samson et al. (2017, Proc. R. Soc. B) Hadza age-structured sentinel chronotypes
 */
export function calculateAgeProfile(ageInput: number): AgeCircadianProfile {
  const age = clamp(Math.round(ageInput), 8, 85);

  // Smooth lifespan curve anchored to midlife baseline (age 35 ≈ 0.0h)
  // Gaussian adolescent delay peaking at age 19.5 (+1.45h) + progressive adult advance
  let phaseShiftHours: number;
  if (age <= 19.5) {
    // Rises from -0.55h at age 8 to +1.45h peak at age 19.5
    const t = (age - 8) / (19.5 - 8);
    // S-curve delay accelerating through puberty (ages 12-18)
    const smooth = t * t * (3 - 2 * t);
    phaseShiftHours = lerp(-0.55, 1.45, smooth);
  } else if (age <= 35) {
    // End-of-adolescence inflection: returns smoothly from +1.45h at 19.5 to 0.0h at 35
    const t = (age - 19.5) / (35 - 19.5);
    const eased = 1 - Math.pow(1 - t, 1.45);
    phaseShiftHours = lerp(1.45, 0.0, eased);
  } else {
    // Progressive midlife-to-elder phase advance: 0.0h at 35 to -1.10h at 85
    const t = (age - 35) / (85 - 35);
    phaseShiftHours = lerp(0.0, -1.1, Math.pow(t, 0.92));
  }

  // Ancestral baseline sleep duration by age (hours)
  let baseSleepHours: number;
  if (age < 13) {
    baseSleepHours = lerp(9.2, 8.7, (age - 8) / 5);
  } else if (age < 20) {
    baseSleepHours = lerp(8.7, 7.9, (age - 13) / 7);
  } else if (age < 35) {
    baseSleepHours = lerp(7.9, 7.2, (age - 20) / 15);
  } else {
    baseSleepHours = lerp(7.2, 6.45, (age - 35) / 50);
  }

  let lifeStage: string;
  let sentinelRole: string;
  if (age <= 12) {
    lifeStage = 'Pre-pubertal Early Phase';
    sentinelRole = 'Early dusk sleeper';
  } else if (age <= 17) {
    lifeStage = 'Adolescent Melatonin Delay';
    sentinelRole = 'Late evening camp watch';
  } else if (age <= 22) {
    lifeStage = 'Peak Chronotype Delay';
    sentinelRole = 'Midnight sentinel peak';
  } else if (age <= 32) {
    lifeStage = 'Young Adult Settling';
    sentinelRole = 'Late-evening transition';
  } else if (age <= 52) {
    lifeStage = 'Midlife Solar Baseline';
    sentinelRole = 'Core nocturnal rest';
  } else if (age <= 67) {
    lifeStage = 'Mature Phase Advance';
    sentinelRole = 'Pre-dawn early riser';
  } else {
    lifeStage = 'Elder Sentinel Advance';
    sentinelRole = 'Dawn hearth watcher';
  }

  return {
    age,
    phaseShiftHours: Number(phaseShiftHours.toFixed(2)),
    baseSleepHours: Number(baseSleepHours.toFixed(2)),
    lifeStage,
    sentinelRole,
  };
}

/**
 * Computes ancestral circadian sleep timing & natural biphasic bifurcation.
 * Integrates:
 * - Yetish et al. (2015) post-sunset onset lag (~3.3h) & pre-dawn thermal nadir wake
 * - Wehr (1992) dual-oscillator scotoperiod bifurcation (>13.6h dark phase)
 * - Ekirch (2005) Northern European winter First Sleep, Watch, and Second Sleep
 * - Roenneberg (2004) / Samson (2017) age-driven phase delay/advance
 */
export function calculateAncestralSleep(
  latitude: number,
  dayOfYear: number,
  age: number,
  dstOffsetHours = 0
): AncestralSleepPlan {
  const dst = dstOffsetHours;
  const solar = calculateSolarCycle(latitude, dayOfYear, dst);
  const ageProfile = calculateAgeProfile(age);

  const night = solar.scotoperiodHours;
  const halfDay = solar.daylightHours / 2;

  // Yetish et al. (2015): ~53 min winter expansion vs summer
  const seasonalDelta = clamp((night - 12) / 6, -0.6, 0.85) * 0.55;
  const totalSleepHours = Number(
    clamp(ageProfile.baseSleepHours + seasonalDelta, 5.8, 9.8).toFixed(2)
  );

  // Determine natural bifurcation regime strictly from scotoperiod duration
  let regime: SleepRegime;
  let bifurcationIndex: number;
  if (night < BIFURCATION_ONSET_HOURS) {
    regime = 'monophasic';
    bifurcationIndex = 0;
  } else if (night < BIFURCATION_FULL_HOURS) {
    regime = 'transitional';
    bifurcationIndex =
      (night - BIFURCATION_ONSET_HOURS) / (BIFURCATION_FULL_HOURS - BIFURCATION_ONSET_HOURS);
  } else {
    regime = 'biphasic';
    bifurcationIndex = 1;
  }

  // Relative solar sunset (hours before solar midnight, negative)
  const solarSunsetRel =
    solar.solarRegime === 'normal'
      ? -(12 - halfDay)
      : solar.solarRegime === 'polar-night'
        ? -8.7
        : -2.4;
  const solarSunriseRel = solar.solarRegime === 'normal' ? 12 - halfDay : null;

  if (regime === 'monophasic') {
    // Dusk lag compresses gracefully during short sub-arctic summer nights,
    // and settles at ~3.25h at the equator (Yetish et al. 2015: 3.3h mean)
    const duskLag = lerp(1.15, 3.25, clamp((night - 5.5) / 6.5, 0, 1));
    const baseOnsetRel = solarSunsetRel + duskLag + ageProfile.phaseShiftHours;
    const baseEndRel = baseOnsetRel + totalSleepHours;

    const onsetRel = baseOnsetRel + dst;
    const endRel = baseEndRel + dst;

    const firstSleep: SleepWindow = {
      start: wrapSolarHour(onsetRel),
      end: wrapSolarHour(endRel),
      startRel: onsetRel,
      endRel,
      durationHours: totalSleepHours,
    };

    const onsetAfterSunsetHours =
      solar.solarRegime === 'normal' ? Number((baseOnsetRel - solarSunsetRel).toFixed(2)) : null;
    const wakeRelativeToDawnHours =
      solarSunriseRel !== null ? Number((baseEndRel - solarSunriseRel).toFixed(2)) : null;

    // Optional thermal midday siesta note on long bright days (>14h daylight) or warm low latitudes
    let middayRestNote: string | null = null;
    if (solar.daylightHours >= 15.5) {
      middayRestNote =
        'Extended high-latitude daylight compresses nocturnal rest; brief afternoon shade rest common.';
    } else if (Math.abs(solar.latitude) <= 23.5) {
      middayRestNote =
        'Equatorial hunter-gatherer pattern: consolidated night rest with occasional midday shade naps (~15% of summer days).';
    }

    const polarDecoupled = solar.solarRegime === 'polar-day';
    const decouplingNote = polarDecoupled
      ? 'Continuous 24h daylight removes dark cues; sleep decouples and relies on social or thermal routines (Paul et al. 2015; Arendt 2012).'
      : null;

    return {
      solar,
      ageProfile,
      regime,
      bifurcationIndex,
      totalSleepHours,
      totalNocturnalRestHours: totalSleepHours,
      firstSleep,
      watchInterval: null,
      secondSleep: null,
      onsetAfterSunsetHours,
      wakeRelativeToDawnHours,
      middayRestNote,
      polarDecoupled,
      decouplingNote,
      dstOffsetHours: dst,
    };
  }

  // Transitional or Full Biphasic regime:
  // Watch duration unzips smoothly from 0.05h at 12.9h scotoperiod to 0.95h at 13.6h,
  // then expands up to 2.35h in deep northern winter (Wehr 1992 / Ekirch 2005)
  let watchDurationHours: number;
  if (regime === 'transitional') {
    watchDurationHours = lerp(0.05, 0.95, bifurcationIndex);
  } else {
    const deepWinterT = clamp((night - BIFURCATION_FULL_HOURS) / 4.4, 0, 1);
    watchDurationHours = lerp(0.95, 2.35, deepWinterT);
  }
  watchDurationHours = Number(watchDurationHours.toFixed(2));

  // Evening oscillator (E) anchors First Sleep ~3.3h to 5.1h after early winter sunset
  // keeping winter bedtime authentically near ~20:30–21:15 solar time for midlife adults (Ekirch 2005)
  const extraWinterHearthLag = clamp((night - BIFURCATION_ONSET_HOURS) * 0.44, 0, 2.35);
  const winterDuskLag = 3.25 + extraWinterHearthLag;
  const baseFirstOnsetRel = solarSunsetRel + winterDuskLag + ageProfile.phaseShiftHours;

  // Wehr (1992): First Sleep (~52%, slow-wave rich) and Second Sleep (~48%, REM rich)
  const firstDuration = Number((totalSleepHours * 0.52).toFixed(2));
  const secondDuration = Number((totalSleepHours - firstDuration).toFixed(2));

  const baseFirstEndRel = baseFirstOnsetRel + firstDuration;
  const baseWatchStartRel = baseFirstEndRel;
  const baseWatchEndRel = baseWatchStartRel + watchDurationHours;
  const baseSecondStartRel = baseWatchEndRel;
  const baseSecondEndRel = baseSecondStartRel + secondDuration;

  const firstOnsetRel = baseFirstOnsetRel + dst;
  const firstEndRel = baseFirstEndRel + dst;
  const watchStartRel = baseWatchStartRel + dst;
  const watchEndRel = baseWatchEndRel + dst;
  const secondStartRel = baseSecondStartRel + dst;
  const secondEndRel = baseSecondEndRel + dst;

  const firstSleep: SleepWindow = {
    start: wrapSolarHour(firstOnsetRel),
    end: wrapSolarHour(firstEndRel),
    startRel: firstOnsetRel,
    endRel: firstEndRel,
    durationHours: firstDuration,
  };

  const watchInterval: SleepWindow = {
    start: wrapSolarHour(watchStartRel),
    end: wrapSolarHour(watchEndRel),
    startRel: watchStartRel,
    endRel: watchEndRel,
    durationHours: watchDurationHours,
  };

  const secondSleep: SleepWindow = {
    start: wrapSolarHour(secondStartRel),
    end: wrapSolarHour(secondEndRel),
    startRel: secondStartRel,
    endRel: secondEndRel,
    durationHours: secondDuration,
  };

  const onsetAfterSunsetHours =
    solar.solarRegime === 'normal'
      ? Number((baseFirstOnsetRel - solarSunsetRel).toFixed(2))
      : null;
  const wakeRelativeToDawnHours =
    solarSunriseRel !== null ? Number((baseSecondEndRel - solarSunriseRel).toFixed(2)) : null;

  const polarDecoupled = solar.solarRegime === 'polar-night';
  const decouplingNote = polarDecoupled
    ? 'Polar night removes sunrise/sunset zeitgebers; circadian rhythms tend to decouple or free-run (~24.2h) unless socially anchored (Bohlen 1970; Arendt 2012).'
    : null;

  return {
    solar,
    ageProfile,
    regime,
    bifurcationIndex: Number(bifurcationIndex.toFixed(2)),
    totalSleepHours,
    totalNocturnalRestHours: Number((totalSleepHours + watchDurationHours).toFixed(2)),
    firstSleep,
    watchInterval,
    secondSleep,
    onsetAfterSunsetHours,
    wakeRelativeToDawnHours,
    middayRestNote: null,
    polarDecoupled,
    decouplingNote,
    dstOffsetHours: dst,
  };
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function dayOfYearToMonthDay(dayOfYear: number): {
  monthIndex: number;
  monthName: string;
  day: number;
} {
  let remaining = clamp(Math.round(dayOfYear), 1, 365);
  for (let m = 0; m < 12; m++) {
    if (remaining <= MONTH_DAYS[m]) {
      return { monthIndex: m, monthName: MONTH_NAMES[m], day: remaining };
    }
    remaining -= MONTH_DAYS[m];
  }
  return { monthIndex: 11, monthName: 'Dec', day: 31 };
}

export function formatDayOfYear(dayOfYear: number): string {
  const { monthName, day } = dayOfYearToMonthDay(dayOfYear);
  return `${monthName} ${day}`;
}

export function formatSolarTime(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return '—';
  const wrapped = wrapSolarHour(hours);
  const totalMinutes = Math.round(wrapped * 60) % (24 * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatSolarTime12h(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return '—';
  const wrapped = wrapSolarHour(hours);
  const totalMinutes = Math.round(wrapped * 60) % (24 * 60);
  const h24 = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatDuration(hours: number): string {
  const absMins = Math.round(Math.abs(hours) * 60);
  const h = Math.floor(absMins / 60);
  const m = absMins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatSignedOffset(hours: number): string {
  const sign = hours > 0.01 ? '+' : hours < -0.01 ? '−' : '±';
  return `${sign}${formatDuration(Math.abs(hours))}`;
}

export function formatLatitude(lat: number): string {
  const abs = Math.abs(lat).toFixed(1);
  if (Math.abs(lat) < 0.05) return '0.0° Eq';
  return `${abs}°${lat >= 0 ? 'N' : 'S'}`;
}
