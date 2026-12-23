export interface EcologicalPreset {
  id: string;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
  timezone: string;
  dayOfYear: number;
  age: number;
}

export const ECOLOGICAL_PRESETS: EcologicalPreset[] = [
  {
    id: 'northern-europe-winter',
    name: 'Northern Europe',
    region: 'Edinburgh · 55.9°N',
    latitude: 55.9,
    longitude: -3.19,
    timezone: 'Europe/London',
    dayOfYear: 340, // Dec 6
    age: 28,
  },
  {
    id: 'hadza-tanzania',
    name: 'Hadza Camp',
    region: 'Tanzania · 3.7°S',
    latitude: -3.7,
    longitude: 35.1,
    timezone: 'Africa/Dar_es_Salaam',
    dayOfYear: 196, // Jul 15
    age: 35,
  },
  {
    id: 'kalahari-san',
    name: 'Kalahari San',
    region: 'Namibia · 20.0°S',
    latitude: -20.0,
    longitude: 20.5,
    timezone: 'Africa/Windhoek',
    dayOfYear: 172, // Jun 21 austral winter
    age: 35,
  },
  {
    id: 'tsimane-bolivia',
    name: 'Tsimane',
    region: 'Bolivia · 15.0°S',
    latitude: -15.0,
    longitude: -66.8,
    timezone: 'America/La_Paz',
    dayOfYear: 15, // Jan 15 austral summer
    age: 32,
  },
  {
    id: 'london-ekirch',
    name: 'Pre-Industrial London',
    region: 'England · 51.5°N',
    latitude: 51.5,
    longitude: -0.13,
    timezone: 'Europe/London',
    dayOfYear: 355, // Dec 21
    age: 35,
  },
  {
    id: 'nordic-summer',
    name: 'Stockholm Summer',
    region: 'Sweden · 59.3°N',
    latitude: 59.3,
    longitude: 18.07,
    timezone: 'Europe/Stockholm',
    dayOfYear: 172, // Jun 21
    age: 20,
  },
];

export const SOLSTICE_EQUINOX_MARKS = [
  { label: 'Mar 20', title: 'March Equinox', dayOfYear: 79 },
  { label: 'Jun 21', title: 'June Solstice', dayOfYear: 172 },
  { label: 'Sep 22', title: 'September Equinox', dayOfYear: 265 },
  { label: 'Dec 21', title: 'December Solstice', dayOfYear: 355 },
];
