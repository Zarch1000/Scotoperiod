import { clamp, dayOfYearToMonthDay } from './chronobiology';

export interface LocationEntry {
  name: string;
  region: string;
  latitude: number;
  longitude?: number;
  timezone?: string;
}

export const WORLD_LOCATIONS: LocationEntry[] = [
  // Northern Europe & Arctic
  { name: 'Edinburgh', region: 'Scotland, UK', latitude: 55.95, longitude: -3.19, timezone: 'Europe/London' },
  { name: 'London', region: 'England, UK', latitude: 51.51, longitude: -0.13, timezone: 'Europe/London' },
  { name: 'Dublin', region: 'Ireland', latitude: 53.35, longitude: -6.26, timezone: 'Europe/Dublin' },
  { name: 'Manchester', region: 'England, UK', latitude: 53.48, longitude: -2.24, timezone: 'Europe/London' },
  { name: 'Reykjavik', region: 'Iceland', latitude: 64.15, longitude: -21.9, timezone: 'Atlantic/Reykjavik' },
  { name: 'Tromsø', region: 'Norway', latitude: 69.65, longitude: 18.96, timezone: 'Europe/Oslo' },
  { name: 'Oslo', region: 'Norway', latitude: 59.91, longitude: 10.75, timezone: 'Europe/Oslo' },
  { name: 'Bergen', region: 'Norway', latitude: 60.39, longitude: 5.32, timezone: 'Europe/Oslo' },
  { name: 'Stockholm', region: 'Sweden', latitude: 59.33, longitude: 18.07, timezone: 'Europe/Stockholm' },
  { name: 'Gothenburg', region: 'Sweden', latitude: 57.71, longitude: 11.97, timezone: 'Europe/Stockholm' },
  { name: 'Helsinki', region: 'Finland', latitude: 60.17, longitude: 24.94, timezone: 'Europe/Helsinki' },
  { name: 'Oulu', region: 'Finland', latitude: 65.01, longitude: 25.47, timezone: 'Europe/Helsinki' },
  { name: 'Copenhagen', region: 'Denmark', latitude: 55.68, longitude: 12.57, timezone: 'Europe/Copenhagen' },
  { name: 'Amsterdam', region: 'Netherlands', latitude: 52.37, longitude: 4.9, timezone: 'Europe/Amsterdam' },
  { name: 'Brussels', region: 'Belgium', latitude: 50.85, longitude: 4.35, timezone: 'Europe/Brussels' },
  { name: 'Paris', region: 'France', latitude: 48.86, longitude: 2.35, timezone: 'Europe/Paris' },
  { name: 'Berlin', region: 'Germany', latitude: 52.52, longitude: 13.4, timezone: 'Europe/Berlin' },
  { name: 'Munich', region: 'Germany', latitude: 48.14, longitude: 11.58, timezone: 'Europe/Berlin' },
  { name: 'Hamburg', region: 'Germany', latitude: 53.55, longitude: 9.99, timezone: 'Europe/Berlin' },
  { name: 'Zurich', region: 'Switzerland', latitude: 47.37, longitude: 8.54, timezone: 'Europe/Zurich' },
  { name: 'Vienna', region: 'Austria', latitude: 48.21, longitude: 16.37, timezone: 'Europe/Vienna' },
  { name: 'Prague', region: 'Czechia', latitude: 50.08, longitude: 14.42, timezone: 'Europe/Prague' },
  { name: 'Warsaw', region: 'Poland', latitude: 52.23, longitude: 21.01, timezone: 'Europe/Warsaw' },
  { name: 'Tallinn', region: 'Estonia', latitude: 59.44, longitude: 24.75, timezone: 'Europe/Tallinn' },
  { name: 'Riga', region: 'Latvia', latitude: 56.95, longitude: 24.11, timezone: 'Europe/Riga' },
  { name: 'Moscow', region: 'Russia', latitude: 55.76, longitude: 37.62, timezone: 'Europe/Moscow' },
  { name: 'Saint Petersburg', region: 'Russia', latitude: 59.93, longitude: 30.32, timezone: 'Europe/Moscow' },
  // Southern Europe & Mediterranean
  { name: 'Madrid', region: 'Spain', latitude: 40.42, longitude: -3.7, timezone: 'Europe/Madrid' },
  { name: 'Barcelona', region: 'Spain', latitude: 41.39, longitude: 2.17, timezone: 'Europe/Madrid' },
  { name: 'Lisbon', region: 'Portugal', latitude: 38.72, longitude: -9.14, timezone: 'Europe/Lisbon' },
  { name: 'Rome', region: 'Italy', latitude: 41.9, longitude: 12.5, timezone: 'Europe/Rome' },
  { name: 'Milan', region: 'Italy', latitude: 45.46, longitude: 9.19, timezone: 'Europe/Rome' },
  { name: 'Athens', region: 'Greece', latitude: 37.98, longitude: 23.73, timezone: 'Europe/Athens' },
  { name: 'Istanbul', region: 'Turkey', latitude: 41.01, longitude: 28.98, timezone: 'Europe/Istanbul' },
  // North America & Arctic Inuit Communities
  { name: 'Utqiaġvik (Barrow)', region: 'Alaska, USA', latitude: 71.29, longitude: -156.79, timezone: 'America/Anchorage' },
  { name: 'Wainwright', region: 'Alaska, USA', latitude: 70.64, longitude: -160.02, timezone: 'America/Anchorage' },
  { name: 'Iqaluit', region: 'Nunavut, Canada', latitude: 63.75, longitude: -68.52, timezone: 'America/Iqaluit' },
  { name: 'Anchorage', region: 'Alaska, USA', latitude: 61.22, longitude: -149.9, timezone: 'America/Anchorage' },
  { name: 'Fairbanks', region: 'Alaska, USA', latitude: 64.84, longitude: -147.72, timezone: 'America/Anchorage' },
  { name: 'Juneau', region: 'Alaska, USA', latitude: 58.3, longitude: -134.42, timezone: 'America/Juneau' },
  { name: 'Seattle', region: 'Washington, USA', latitude: 47.61, longitude: -122.33, timezone: 'America/Los_Angeles' },
  { name: 'Portland', region: 'Oregon, USA', latitude: 45.52, longitude: -122.68, timezone: 'America/Los_Angeles' },
  { name: 'San Francisco', region: 'California, USA', latitude: 37.77, longitude: -122.42, timezone: 'America/Los_Angeles' },
  { name: 'Los Angeles', region: 'California, USA', latitude: 34.05, longitude: -118.24, timezone: 'America/Los_Angeles' },
  { name: 'San Diego', region: 'California, USA', latitude: 32.72, longitude: -117.16, timezone: 'America/Los_Angeles' },
  { name: 'Denver', region: 'Colorado, USA', latitude: 39.74, longitude: -104.99, timezone: 'America/Denver' },
  { name: 'Phoenix', region: 'Arizona, USA', latitude: 33.45, longitude: -112.07, timezone: 'America/Phoenix' },
  { name: 'Austin', region: 'Texas, USA', latitude: 30.27, longitude: -97.74, timezone: 'America/Chicago' },
  { name: 'Dallas', region: 'Texas, USA', latitude: 32.78, longitude: -96.8, timezone: 'America/Chicago' },
  { name: 'Houston', region: 'Texas, USA', latitude: 29.76, longitude: -95.37, timezone: 'America/Chicago' },
  { name: 'Minneapolis', region: 'Minnesota, USA', latitude: 44.98, longitude: -93.27, timezone: 'America/Chicago' },
  { name: 'Chicago', region: 'Illinois, USA', latitude: 41.88, longitude: -87.65, timezone: 'America/Chicago' },
  { name: 'Detroit', region: 'Michigan, USA', latitude: 42.33, longitude: -83.05, timezone: 'America/Detroit' },
  { name: 'Atlanta', region: 'Georgia, USA', latitude: 33.75, longitude: -84.39, timezone: 'America/New_York' },
  { name: 'Miami', region: 'Florida, USA', latitude: 25.76, longitude: -80.19, timezone: 'America/New_York' },
  { name: 'Washington, D.C.', region: 'USA', latitude: 38.91, longitude: -77.04, timezone: 'America/New_York' },
  { name: 'Philadelphia', region: 'Pennsylvania, USA', latitude: 39.95, longitude: -75.16, timezone: 'America/New_York' },
  { name: 'New York', region: 'New York, USA', latitude: 40.71, longitude: -74.01, timezone: 'America/New_York' },
  { name: 'Boston', region: 'Massachusetts, USA', latitude: 42.36, longitude: -71.06, timezone: 'America/New_York' },
  { name: 'Honolulu', region: 'Hawaii, USA', latitude: 21.31, longitude: -157.86, timezone: 'Pacific/Honolulu' },
  { name: 'Vancouver', region: 'British Columbia, Canada', latitude: 49.28, longitude: -123.12, timezone: 'America/Vancouver' },
  { name: 'Calgary', region: 'Alberta, Canada', latitude: 51.05, longitude: -114.07, timezone: 'America/Edmonton' },
  { name: 'Edmonton', region: 'Alberta, Canada', latitude: 53.55, longitude: -113.49, timezone: 'America/Edmonton' },
  { name: 'Toronto', region: 'Ontario, Canada', latitude: 43.65, longitude: -79.38, timezone: 'America/Toronto' },
  { name: 'Ottawa', region: 'Ontario, Canada', latitude: 45.42, longitude: -75.7, timezone: 'America/Toronto' },
  { name: 'Montreal', region: 'Quebec, Canada', latitude: 45.5, longitude: -73.57, timezone: 'America/Toronto' },
  { name: 'Yellowknife', region: 'Northwest Territories, Canada', latitude: 62.45, longitude: -114.37, timezone: 'America/Yellowknife' },
  { name: 'Mexico City', region: 'Mexico', latitude: 19.43, longitude: -99.13, timezone: 'America/Mexico_City' },
  // South America & Field Sites
  { name: 'Bogotá', region: 'Colombia', latitude: 4.71, longitude: -74.07, timezone: 'America/Bogota' },
  { name: 'Quito', region: 'Ecuador', latitude: -0.18, longitude: -78.47, timezone: 'America/Guayaquil' },
  { name: 'Lima', region: 'Peru', latitude: -12.05, longitude: -77.04, timezone: 'America/Lima' },
  { name: 'Tsimane Territory', region: 'Beni, Bolivia', latitude: -15.0, longitude: -66.8, timezone: 'America/La_Paz' },
  { name: 'La Paz', region: 'Bolivia', latitude: -16.49, longitude: -68.15, timezone: 'America/La_Paz' },
  { name: 'São Paulo', region: 'Brazil', latitude: -23.55, longitude: -46.63, timezone: 'America/Sao_Paulo' },
  { name: 'Rio de Janeiro', region: 'Brazil', latitude: -22.91, longitude: -43.17, timezone: 'America/Sao_Paulo' },
  { name: 'Santiago', region: 'Chile', latitude: -33.45, longitude: -70.67, timezone: 'America/Santiago' },
  { name: 'Buenos Aires', region: 'Argentina', latitude: -34.6, longitude: -58.38, timezone: 'America/Argentina/Buenos_Aires' },
  { name: 'Punta Arenas', region: 'Chile', latitude: -53.16, longitude: -70.91, timezone: 'America/Punta_Arenas' },
  { name: 'Ushuaia', region: 'Argentina', latitude: -54.8, longitude: -68.3, timezone: 'America/Argentina/Ushuaia' },
  // Africa & Field Sites
  { name: 'Cairo', region: 'Egypt', latitude: 30.04, longitude: 31.24, timezone: 'Africa/Cairo' },
  { name: 'Casablanca', region: 'Morocco', latitude: 33.57, longitude: -7.59, timezone: 'Africa/Casablanca' },
  { name: 'Lagos', region: 'Nigeria', latitude: 6.52, longitude: 3.38, timezone: 'Africa/Lagos' },
  { name: 'Addis Ababa', region: 'Ethiopia', latitude: 9.03, longitude: 38.75, timezone: 'Africa/Addis_Ababa' },
  { name: 'Nairobi', region: 'Kenya', latitude: -1.29, longitude: 36.82, timezone: 'Africa/Nairobi' },
  { name: 'Lake Eyasi (Hadza)', region: 'Tanzania', latitude: -3.7, longitude: 35.1, timezone: 'Africa/Dar_es_Salaam' },
  { name: 'Windhoek (Kalahari San)', region: 'Namibia', latitude: -20.0, longitude: 17.08, timezone: 'Africa/Windhoek' },
  { name: 'Johannesburg', region: 'South Africa', latitude: -26.2, longitude: 28.05, timezone: 'Africa/Johannesburg' },
  { name: 'Cape Town', region: 'South Africa', latitude: -33.92, longitude: 18.42, timezone: 'Africa/Johannesburg' },
  // Asia & Oceania
  { name: 'Dubai', region: 'UAE', latitude: 25.2, longitude: 55.27, timezone: 'Asia/Dubai' },
  { name: 'Mumbai', region: 'India', latitude: 19.08, longitude: 72.88, timezone: 'Asia/Kolkata' },
  { name: 'New Delhi', region: 'India', latitude: 28.61, longitude: 77.21, timezone: 'Asia/Kolkata' },
  { name: 'Bengaluru', region: 'India', latitude: 12.97, longitude: 77.59, timezone: 'Asia/Kolkata' },
  { name: 'Bangkok', region: 'Thailand', latitude: 13.76, longitude: 100.5, timezone: 'Asia/Bangkok' },
  { name: 'Singapore', region: 'Singapore', latitude: 1.35, longitude: 103.82, timezone: 'Asia/Singapore' },
  { name: 'Jakarta', region: 'Indonesia', latitude: -6.21, longitude: 106.85, timezone: 'Asia/Jakarta' },
  { name: 'Manila', region: 'Philippines', latitude: 14.6, longitude: 120.98, timezone: 'Asia/Manila' },
  { name: 'Hong Kong', region: 'China', latitude: 22.32, longitude: 114.17, timezone: 'Asia/Hong_Kong' },
  { name: 'Taipei', region: 'Taiwan', latitude: 25.03, longitude: 121.57, timezone: 'Asia/Taipei' },
  { name: 'Shanghai', region: 'China', latitude: 31.23, longitude: 121.47, timezone: 'Asia/Shanghai' },
  { name: 'Beijing', region: 'China', latitude: 39.9, longitude: 116.41, timezone: 'Asia/Shanghai' },
  { name: 'Seoul', region: 'South Korea', latitude: 37.57, longitude: 126.98, timezone: 'Asia/Seoul' },
  { name: 'Tokyo', region: 'Japan', latitude: 35.68, longitude: 139.69, timezone: 'Asia/Tokyo' },
  { name: 'Sapporo', region: 'Japan', latitude: 43.06, longitude: 141.35, timezone: 'Asia/Tokyo' },
  { name: 'Sydney', region: 'Australia', latitude: -33.87, longitude: 151.21, timezone: 'Australia/Sydney' },
  { name: 'Melbourne', region: 'Australia', latitude: -37.81, longitude: 144.96, timezone: 'Australia/Melbourne' },
  { name: 'Brisbane', region: 'Australia', latitude: -27.47, longitude: 153.03, timezone: 'Australia/Brisbane' },
  { name: 'Perth', region: 'Australia', latitude: -31.95, longitude: 115.86, timezone: 'Australia/Perth' },
  { name: 'Hobart', region: 'Tasmania, Australia', latitude: -42.88, longitude: 147.33, timezone: 'Australia/Hobart' },
  { name: 'Auckland', region: 'New Zealand', latitude: -36.85, longitude: 174.76, timezone: 'Pacific/Auckland' },
  { name: 'Wellington', region: 'New Zealand', latitude: -41.29, longitude: 174.78, timezone: 'Pacific/Auckland' },
  { name: 'Queenstown', region: 'New Zealand', latitude: -45.03, longitude: 168.66, timezone: 'Pacific/Auckland' },
];

export function searchOfflineLocations(query: string, limit = 6): LocationEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const scored: { entry: LocationEntry; score: number }[] = [];
  for (const entry of WORLD_LOCATIONS) {
    const nameL = entry.name.toLowerCase();
    const regionL = entry.region.toLowerCase();
    const combined = `${nameL} ${regionL}`;

    if (nameL === normalized) {
      scored.push({ entry, score: 100 });
    } else if (nameL.startsWith(normalized)) {
      scored.push({ entry, score: 80 });
    } else if (nameL.includes(normalized)) {
      scored.push({ entry, score: 60 });
    } else if (combined.includes(normalized)) {
      scored.push({ entry, score: 40 });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
    .slice(0, limit)
    .map((s) => s.entry);
}

/**
 * Queries Open-Meteo's free, keyless geocoding API for any town/city worldwide
 * (including exact IANA timezone for automatic DST detection),
 * falling back cleanly to the built-in offline directory if unreachable.
 */
export async function geocodeLocation(
  query: string,
  signal?: AbortSignal
): Promise<LocationEntry[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const offline = searchOfflineLocations(trimmed, 6);

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      trimmed
    )}&count=6&language=en&format=json`;
    const res = await fetch(url, { signal });
    if (!res.ok) return offline;
    const data = (await res.json()) as {
      results?: Array<{
        name: string;
        admin1?: string;
        country?: string;
        latitude: number;
        longitude?: number;
        timezone?: string;
      }>;
    };

    if (!data.results || data.results.length === 0) return offline;

    return data.results.map((r) => ({
      name: r.name,
      region: [r.admin1, r.country].filter(Boolean).join(', ') || 'Earth',
      latitude: Number(clamp(r.latitude, -72, 72).toFixed(2)),
      longitude: r.longitude,
      timezone: r.timezone,
    }));
  } catch {
    return offline;
  }
}

const REFERENCE_YEAR = new Date().getFullYear();

/** A first guess at where this computer is, from its time zone. */
export function placeFromTimezone(timezone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const cities = WORLD_LOCATIONS.filter((l) => l.timezone === timezone);
  const namesake = timezone.split('/').pop()!.replace(/_/g, ' ');
  const city = cities.find((l) => l.name === namesake) ?? cities[0];
  if (city) return { name: `${city.name}, ${city.region}`, latitude: city.latitude, longitude: city.longitude ?? 0, timezone };
  const january = getTimezoneOffsetMinutes(timezone, 0, 15) ?? 0;
  const july = getTimezoneOffsetMinutes(timezone, 6, 15) ?? 0;
  return { name: namesake, latitude: 40, longitude: Math.min(january, july) / 4, timezone };
}

/**
 * Computes the UTC offset in minutes for an IANA timezone on a specific calendar date.
 */
export function getTimezoneOffsetMinutes(
  timezone: string,
  monthIndex: number,
  day: number,
  year = REFERENCE_YEAR
): number | null {
  try {
    const utcDate = new Date(Date.UTC(year, monthIndex, day, 12, 0, 0));
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(utcDate);

    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = parseInt(p.value, 10);
    }
    const localAsUtc = Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, 0);
    return Math.round((localAsUtc - utcDate.getTime()) / 60000);
  } catch {
    return null;
  }
}

/**
 * Returns true if the given IANA timezone legally observes Daylight Saving Time at any point in the year.
 */
export function timezoneObservesDst(timezone: string | null | undefined): boolean {
  if (!timezone) return false;
  const jan = getTimezoneOffsetMinutes(timezone, 0, 15);
  const jul = getTimezoneOffsetMinutes(timezone, 6, 15);
  if (jan === null || jul === null) return false;
  return jan !== jul;
}

/**
 * Returns true if Daylight Saving Time is actively in effect in the given IANA timezone on `dayOfYear`.
 */
export function isDstActiveOnDay(
  timezone: string | null | undefined,
  dayOfYear: number
): boolean {
  if (!timezone) return false;
  const jan = getTimezoneOffsetMinutes(timezone, 0, 15);
  const jul = getTimezoneOffsetMinutes(timezone, 6, 15);
  if (jan === null || jul === null || jan === jul) return false;

  const standardOffset = Math.min(jan, jul);
  const { monthIndex, day } = dayOfYearToMonthDay(dayOfYear);
  const currentOffset = getTimezoneOffsetMinutes(timezone, monthIndex, day);
  if (currentOffset === null) return false;
  return currentOffset > standardOffset;
}

/** Minutes the sundial runs ahead of an even clock on a given day. */
export function equationOfTimeMinutes(dayOfYear: number): number {
  const b = ((2 * Math.PI) / 364) * (dayOfYear - 81);
  return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
}

/**
 * Hours to add to true solar time to get the time on the wall, daylight saving included.
 * Uses this computer's time zone when none is given.
 */
export function solarToClockHours(
  longitude: number,
  timezone: string | null | undefined,
  dayOfYear: number
): number {
  const { monthIndex, day } = dayOfYearToMonthDay(dayOfYear);
  const named = timezone ? getTimezoneOffsetMinutes(timezone, monthIndex, day) : null;
  const zone = named ?? -new Date(REFERENCE_YEAR, monthIndex, day, 12).getTimezoneOffset();
  return (zone - equationOfTimeMinutes(dayOfYear)) / 60 - longitude / 15;
}

export function dayOfYearFor(date: Date): number {
  return monthDayToDayOfYear(date.getMonth(), date.getDate());
}

export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const FULL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Converts a 0-indexed month (0..11) and 1-indexed day into a 1..365 day of year.
 */
export function monthDayToDayOfYear(monthIndex: number, day: number): number {
  const m = clamp(Math.floor(monthIndex), 0, 11);
  const d = clamp(Math.floor(day), 1, DAYS_IN_MONTH[m]);
  let total = 0;
  for (let i = 0; i < m; i++) {
    total += DAYS_IN_MONTH[i];
  }
  return clamp(total + d, 1, 365);
}

/**
 * Returns leading empty weekday slots (for the current year)
 * plus days 1..N for rendering a clean monthly calendar grid.
 */
export function getMonthCalendarCells(monthIndex: number): Array<number | null> {
  const m = clamp(Math.floor(monthIndex), 0, 11);
  const firstWeekday = new Date(Date.UTC(REFERENCE_YEAR, m, 1)).getUTCDay(); // 0=Sun..6=Sat
  const days = DAYS_IN_MONTH[m];
  const cells: Array<number | null> = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= days; d++) {
    cells.push(d);
  }
  return cells;
}
