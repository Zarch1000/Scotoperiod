import { useEffect, useState, useMemo } from 'react';
import {
  calculateAncestralSleep,
  formatLatitude,
  formatSolarTime,
} from './lib/chronobiology';
import { LocationEntry, dayOfYearFor, isDstActiveOnDay, solarToClockHours, timezoneObservesDst } from './lib/locations';
import { EcologicalPreset } from './lib/researchData';
import { ControlPanel } from './components/ControlPanel';
import { SolarSleepDial } from './components/SolarSleepDial';
import { SleepSummaryPanel } from './components/SleepSummaryPanel';
import { LightGraphs } from './components/LightGraphs';
import { TopBar } from './components/TopBar';
import { Start, listen } from './light/bridge';
import { useScreenLight } from './light/useScreenLight';

type DstMode = 'auto' | 'manual';

export default function App({ start }: { start: Start }) {
  const light = useScreenLight(start);
  const { name: locationLabel, latitude, longitude, timezone, age } = light.plan;
  const today = dayOfYearFor(light.now);
  // null follows today, by the computer's clock
  const [pickedDay, setDayOfYear] = useState<number | null>(null);
  const dayOfYear = pickedDay ?? today;
  // Another date is only for a look: a new day or reopening the window goes back to today.
  useEffect(() => setDayOfYear(null), [today]);
  useEffect(() => listen((m) => m.type === 'shown' && setDayOfYear(null)), []);
  const [clockActive, setClockActive] = useState<boolean>(true);
  const [dstMode, setDstMode] = useState<DstMode>('auto');
  const [manualDst, setManualDst] = useState<boolean>(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const locationUsesDst = useMemo(() => timezoneObservesDst(timezone), [timezone]);
  const autoDstActive = useMemo(
    () => isDstActiveOnDay(timezone, dayOfYear),
    [timezone, dayOfYear]
  );
  const dstActive = dstMode === 'auto' ? autoDstActive : manualDst;
  const dstOffsetHours = clockActive ? solarToClockHours(longitude, timezone, dayOfYear) : dstActive ? 1 : 0;

  const plan = useMemo(
    () => calculateAncestralSleep(latitude, dayOfYear, age, dstOffsetHours),
    [latitude, dayOfYear, age, dstOffsetHours]
  );

  // Slides along the same meridian, so the clock stays put while the seasons change.
  const handleLatitudeChange = (lat: number) => {
    light.setPlan({ ...light.plan, name: `Latitude ${formatLatitude(lat)}`, latitude: lat });
    setActivePresetId(null);
  };

  const handleSelectLocation = (entry: LocationEntry) => {
    light.setPlan({
      name: [entry.name, entry.region].filter(Boolean).join(', '),
      latitude: entry.latitude,
      longitude: entry.longitude ?? 0,
      timezone: entry.timezone ?? null,
      age,
    });
    setDstMode('auto');
    setActivePresetId(null);
  };

  const handleDayChange = (day: number | null) => {
    setDayOfYear(day);
    setActivePresetId(null);
  };

  const handleAgeChange = (newAge: number) => {
    light.setPlan({ ...light.plan, age: newAge });
    setActivePresetId(null);
  };

  const handleToggleDst = () => {
    setManualDst(!dstActive);
    setDstMode('manual');
  };

  const handleResetDstAuto = () => {
    setDstMode('auto');
  };

  const handleSelectPreset = (preset: EcologicalPreset) => {
    light.setPlan({
      name: `${preset.name} (${preset.region})`,
      latitude: preset.latitude,
      longitude: preset.longitude,
      timezone: preset.timezone,
      age: preset.age,
    });
    setDayOfYear(preset.dayOfYear);
    setDstMode('auto');
    setActivePresetId(preset.id);
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#E6ECF5] flex flex-col">
      <TopBar light={light} startup={start.startup} hotkey={start.hotkey} />

      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 flex flex-col gap-5">
        {/* The calculator: location, date and age, the 24-hour dial, and the times */}
        <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)_270px] gap-5 items-stretch">
          <ControlPanel
            latitude={latitude}
            locationLabel={locationLabel}
            dayOfYear={dayOfYear}
            age={age}
            activePresetId={activePresetId}
            ageProfile={plan.ageProfile}
            dstActive={dstActive}
            dstMode={dstMode}
            locationUsesDst={locationUsesDst}
            hasTimezone={timezone !== null}
            clockActive={clockActive}
            clockOffsetHours={dstOffsetHours}
            today={today}
            screenFollows={light.settings.auto}
            onLatitudeChange={handleLatitudeChange}
            onSelectLocation={handleSelectLocation}
            onToggleClock={() => setClockActive(!clockActive)}
            onToday={() => handleDayChange(null)}
            onDayOfYearChange={handleDayChange}
            onAgeChange={handleAgeChange}
            onToggleDst={handleToggleDst}
            onResetDstAuto={handleResetDstAuto}
            onSelectPreset={handleSelectPreset}
          />

          {/* Center: 24-Hour Solar Sleep Diagram */}
          <section
            aria-label="Solar Sleep Diagram"
            className="bg-[#111621] border border-[#1E2738] p-5 flex flex-col justify-between gap-3"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-3 border-b border-[#1A2232]">
              <h1 className="text-sm font-medium text-[#F8FAFC] truncate max-w-[65%]">
                {locationLabel}
              </h1>
              <div className="text-xs font-mono tabular-nums text-[#94A3B8] shrink-0">
                Sunrise {formatSolarTime(plan.solar.sunrise)} · Sunset{' '}
                {formatSolarTime(plan.solar.sunset)}
                {!clockActive && dstActive ? ' · DST' : ''}
              </div>
            </div>

            <div className="flex-1 flex items-center justify-center py-1">
              <SolarSleepDial plan={plan} clockTime={clockActive} />
            </div>
          </section>

          {/* Right: Go to sleep, Wake up, Biphasic wake-up duration */}
          <SleepSummaryPanel plan={plan} clockTime={clockActive} />
        </div>

        {/* The real screen's light over today */}
        <div className={`transition-opacity ${light.settings.paused ? 'opacity-45' : ''}`} data-testid="light">
          <LightGraphs light={light} />
        </div>
      </main>
    </div>
  );
}
