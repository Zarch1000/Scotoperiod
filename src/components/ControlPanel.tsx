import React, { useState, useEffect, useRef } from 'react';
import { Calendar, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import {
  AgeCircadianProfile,
  dayOfYearToMonthDay,
  formatDayOfYear,
  formatLatitude,
  formatSignedOffset,
} from '../lib/chronobiology';
import {
  LocationEntry,
  FULL_MONTH_NAMES,
  getMonthCalendarCells,
  monthDayToDayOfYear,
} from '../lib/locations';
import {
  ECOLOGICAL_PRESETS,
  EcologicalPreset,
  SOLSTICE_EQUINOX_MARKS,
} from '../lib/researchData';
import { LocationSearch } from './LocationSearch';
import { Switch } from './Switch';

interface ControlPanelProps {
  latitude: number;
  locationLabel: string;
  dayOfYear: number;
  age: number;
  activePresetId: string | null;
  ageProfile: AgeCircadianProfile;
  dstActive: boolean;
  dstMode: 'auto' | 'manual';
  locationUsesDst: boolean;
  hasTimezone: boolean;
  clockActive: boolean;
  clockOffsetHours: number;
  today: number;
  screenFollows: boolean;
  onLatitudeChange: (lat: number) => void;
  onSelectLocation: (entry: LocationEntry) => void;
  onToggleClock: () => void;
  onToday: () => void;
  onDayOfYearChange: (day: number) => void;
  onAgeChange: (age: number) => void;
  onToggleDst: () => void;
  onResetDstAuto: () => void;
  onSelectPreset: (preset: EcologicalPreset) => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const SHORT_PRESET_LABELS: Record<string, string> = {
  'northern-europe-winter': 'Edinburgh',
  'hadza-tanzania': 'Hadza',
  'kalahari-san': 'Kalahari San',
  'tsimane-bolivia': 'Tsimane',
  'london-ekirch': 'London',
  'nordic-summer': 'Stockholm',
};

export const ControlPanel: React.FC<ControlPanelProps> = ({
  latitude,
  locationLabel,
  dayOfYear,
  age,
  activePresetId,
  ageProfile,
  dstActive,
  dstMode,
  locationUsesDst,
  hasTimezone,
  clockActive,
  clockOffsetHours,
  today,
  screenFollows,
  onLatitudeChange,
  onSelectLocation,
  onToggleClock,
  onToday,
  onDayOfYearChange,
  onAgeChange,
  onToggleDst,
  onResetDstAuto,
  onSelectPreset,
}) => {
  const isToday = dayOfYear === today;
  const currentMonthDay = dayOfYearToMonthDay(dayOfYear);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(currentMonthDay.monthIndex);

  const pointing = useRef(false);
  const calendarBoxRef = useRef<HTMLDivElement | null>(null);

  // Sync calendar viewed month whenever external dayOfYear changes
  useEffect(() => {
    setViewMonth(dayOfYearToMonthDay(dayOfYear).monthIndex);
  }, [dayOfYear]);

  // Close popovers on outside click or Escape
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (calendarBoxRef.current && !calendarBoxRef.current.contains(e.target as Node)) {
        setCalendarOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCalendarOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const calendarCells = getMonthCalendarCells(viewMonth);

  return (
    <aside
      aria-label="Sleep Calculator Controls"
      className="flex flex-col justify-between gap-5 bg-[#111621] border border-[#1E2738] p-5"
    >
      <div className="flex flex-col gap-5">
        {/* 1. Location Search & Latitude Slider */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="location-search" className="text-sm font-medium text-[#E6ECF5]">
              Location & Latitude
            </label>
            <span
              className="font-mono tabular-nums text-sm font-semibold text-[#E5A93C]"
              data-testid="latitude-readout"
            >
              {formatLatitude(latitude)}
            </span>
          </div>

          <LocationSearch
            id="location-search"
            placeholder="Type a city (e.g. Reykjavik, Tokyo)"
            onSelect={onSelectLocation}
          />

          <div
            className="flex items-center gap-1.5 text-xs text-[#94A3B8] truncate"
            data-testid="active-location-label"
          >
            <MapPin className="w-3 h-3 text-[#7C8BA1] shrink-0" aria-hidden="true" />
            <span className="truncate">{locationLabel}</span>
          </div>

          <input
            id="latitude-slider"
            aria-label="Latitude"
            type="range"
            min={-68}
            max={72}
            step={0.1}
            value={latitude}
            onChange={(e) => onLatitudeChange(parseFloat(e.target.value))}
            className="chrono-slider mt-0.5"
          />
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#7C8BA1]">
            <span>68°S</span>
            <span>0°</span>
            <span>72°N</span>
          </div>
        </div>

        <hr className="border-[#1E2738]" />

        {/* 2. Date Calendar Popup & Time of Year Slider */}
        <div className="flex flex-col gap-2.5 relative" ref={calendarBoxRef}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="day-slider" className="text-sm font-medium text-[#E6ECF5]">
              Date
            </label>
            {!isToday && (
              <button
                type="button"
                onClick={onToday}
                className="ml-auto text-xs text-[#5B7CFA] hover:underline focus-visible:outline-none focus-visible:underline"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={() => setCalendarOpen((prev) => !prev)}
              aria-expanded={calendarOpen}
              aria-label={`Open calendar, current date ${formatDayOfYear(dayOfYear)}`}
              data-testid="calendar-trigger"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0C1018] border border-[#232C3D] hover:border-[#5B7CFA] text-xs font-mono tabular-nums font-medium text-[#F8FAFC] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B7CFA]"
            >
              <Calendar className="w-3.5 h-3.5 text-[#5B7CFA]" aria-hidden="true" />
              <span data-testid="date-readout">{formatDayOfYear(dayOfYear)}</span>
            </button>
          </div>

          {/* Calendar Popup */}
          {calendarOpen && (
            <div
              role="dialog"
              aria-label="Calendar date picker"
              data-testid="calendar-popup"
              className="absolute left-0 right-0 top-9 z-30 bg-[#0E131D] border border-[#2A364F] p-3 shadow-xl"
            >
              <div className="flex items-center justify-between mb-2.5">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => setViewMonth((m) => (m + 11) % 12)}
                  className="p-1 text-[#94A3B8] hover:text-white hover:bg-[#192338]"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="text-xs font-medium text-[#F8FAFC]">
                  {FULL_MONTH_NAMES[viewMonth]}
                </span>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => setViewMonth((m) => (m + 1) % 12)}
                  className="p-1 text-[#94A3B8] hover:text-white hover:bg-[#192338]"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
                {WEEKDAYS.map((wd) => (
                  <span key={wd} className="text-[10px] font-mono text-[#64748B] py-0.5">
                    {wd}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-0.5">
                {calendarCells.map((dayNum, idx) => {
                  if (dayNum === null) {
                    return <span key={`empty-${idx}`} className="h-7" />;
                  }
                  const isSelected =
                    viewMonth === currentMonthDay.monthIndex && dayNum === currentMonthDay.day;
                  return (
                    <button
                      key={dayNum}
                      type="button"
                      onClick={() => {
                        onDayOfYearChange(monthDayToDayOfYear(viewMonth, dayNum));
                        setCalendarOpen(false);
                      }}
                      className={`h-7 text-xs font-mono tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#5B7CFA] ${
                        isSelected
                          ? 'bg-[#5B7CFA] text-white font-semibold'
                          : 'text-[#CBD5E1] hover:bg-[#1A2438] hover:text-white'
                      }`}
                    >
                      {dayNum}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-4 gap-1 mt-2.5 pt-2.5 border-t border-[#1E2738]">
                {SOLSTICE_EQUINOX_MARKS.map((mark) => (
                  <button
                    key={mark.label}
                    type="button"
                    onClick={() => {
                      onDayOfYearChange(mark.dayOfYear);
                      setCalendarOpen(false);
                    }}
                    className="py-1 text-[10px] font-mono tabular-nums text-[#94A3B8] bg-[#131926] hover:text-white hover:bg-[#1E2A42] transition-colors whitespace-nowrap"
                  >
                    {mark.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <input
            id="day-slider"
            type="range"
            min={1}
            max={365}
            step={1}
            value={dayOfYear}
            onPointerDown={() => (pointing.current = true)}
            onKeyDown={() => (pointing.current = false)}
            onChange={(e) => {
              const day = parseInt(e.target.value, 10);
              // A pixel is more than a day, so the mouse catches on today. Arrow keys and the calendar are exact.
              if (pointing.current && Math.abs(day - today) <= 4) onToday();
              else onDayOfYearChange(day);
            }}
            className="chrono-slider"
          />
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#7C8BA1]">
            <span>Jan 1</span>
            <span>Jun 21</span>
            <span>Dec 31</span>
          </div>
          {!isToday && (
            <p className="text-[11px] text-[#E5A93C]" data-testid="other-day">
              Today is {formatDayOfYear(today)}.{screenFollows && ' Your screen stays on it.'}
            </p>
          )}
        </div>

        <hr className="border-[#1E2738]" />

        {/* 3. Biological Age Slider */}
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="age-slider" className="text-sm font-medium text-[#E6ECF5]">
              Age
            </label>
            <div className="flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-sm font-semibold text-[#4FD1C5]" data-testid="age-readout">
                {age} yrs
              </span>
              <span className="text-xs text-[#7C8BA1]">
                {formatSignedOffset(ageProfile.phaseShiftHours)}
              </span>
            </div>
          </div>
          <input
            id="age-slider"
            type="range"
            min={8}
            max={85}
            step={1}
            value={age}
            onChange={(e) => onAgeChange(parseInt(e.target.value, 10))}
            className="chrono-slider"
          />
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#7C8BA1]">
            <span>8y</span>
            <span>20y delay peak</span>
            <span>85y</span>
          </div>
        </div>

        <hr className="border-[#1E2738]" />

        {/* 4. Clock time, or solar time with optional Daylight Saving Time */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-[#E6ECF5]">Clock time</div>
            <div className="text-[11px] text-[#7C8BA1] truncate mt-0.5" data-testid="clock-status-text">
              {clockActive ? `Solar time ${formatSignedOffset(clockOffsetHours)}` : 'Off · True solar time'}
            </div>
          </div>
          <Switch on={clockActive} label="Clock time" onToggle={onToggleClock} testId="clock-toggle" />
        </div>
        {!clockActive && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#E6ECF5]">Daylight Saving Time</div>
              <div
                className="text-[11px] text-[#7C8BA1] truncate mt-0.5"
                data-testid="dst-status-text"
              >
                {dstMode === 'manual' ? (
                  <span>
                    Manual ({dstActive ? '+1h' : 'Off'})
                    {hasTimezone && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          onClick={onResetDstAuto}
                          className="text-[#5B7CFA] hover:underline focus-visible:outline-none focus-visible:underline"
                        >
                          Reset to auto
                        </button>
                      </>
                    )}
                  </span>
                ) : !hasTimezone ? (
                  'Off · Custom latitude'
                ) : !locationUsesDst ? (
                  'Not observed here'
                ) : dstActive ? (
                  'Active (+1h) · Auto'
                ) : (
                  `Inactive on ${formatDayOfYear(dayOfYear)} · Auto`
                )}
              </div>
            </div>
            <Switch on={dstActive} label="Daylight Saving Time" onToggle={onToggleDst} testId="dst-toggle" />
          </div>
        )}

      </div>

      {/* Compact Historical & Field Presets at Bottom */}
      <div className="pt-4 border-t border-[#1E2738]">
        <div className="text-[11px] text-[#7C8BA1] mb-2">Historical presets</div>
        <div className="grid grid-cols-3 gap-1">
          {ECOLOGICAL_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                title={`${preset.name} (${preset.region})`}
                className={`px-2 py-1.5 text-[11px] border transition-colors duration-150 truncate whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B7CFA] ${
                  isActive
                    ? 'bg-[#1A2438] border-[#5B7CFA] text-[#F8FAFC]'
                    : 'bg-[#0C1018] border-[#1E2738] text-[#94A3B8] hover:text-[#E6ECF5] hover:border-[#334155]'
                }`}
              >
                {SHORT_PRESET_LABELS[preset.id] ?? preset.name}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
