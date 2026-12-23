import React from 'react';
import {
  AncestralSleepPlan,
  formatSolarTime12h,
  formatDuration,
  formatSignedOffset,
} from '../lib/chronobiology';

interface SleepSummaryPanelProps {
  plan: AncestralSleepPlan;
  clockTime: boolean;
}

export const SleepSummaryPanel: React.FC<SleepSummaryPanelProps> = ({
  plan,
  clockTime,
}) => {
  const {
    firstSleep,
    watchInterval,
    secondSleep,
    solar,
    onsetAfterSunsetHours,
    wakeRelativeToDawnHours,
    polarDecoupled,
  } = plan;

  const finalWake = secondSleep ? secondSleep.end : firstSleep.end;

  const sleepCue =
    onsetAfterSunsetHours !== null && solar.sunset !== null
      ? `Sunset ${formatSolarTime12h(solar.sunset)} + ${formatDuration(onsetAfterSunsetHours)}`
      : solar.solarRegime === 'polar-night'
        ? 'No sunset · social/hearth anchor'
        : '24h daylight · decoupled cue';

  const wakeCue =
    wakeRelativeToDawnHours !== null && solar.sunrise !== null
      ? `Sunrise ${formatSolarTime12h(solar.sunrise)} (${formatSignedOffset(wakeRelativeToDawnHours)})`
      : `Thermal nadir ${formatSolarTime12h(solar.thermalNadir)}`;

  return (
    <aside
      aria-label="Calculated Sleep Times"
      className="bg-[#111621] border border-[#1E2738] p-5 flex flex-col justify-between gap-6"
      data-testid="sleep-summary-panel"
    >
      <div className="flex flex-col divide-y divide-[#1E2738]">
        {/* 1. Go to Sleep */}
        <div className="pb-5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[#94A3B8]">Go to sleep</span>
            {!clockTime && plan.dstOffsetHours > 0 && (
              <span
                className="text-[11px] font-mono text-[#E5A93C]"
                data-testid="summary-dst-label"
              >
                DST +1h
              </span>
            )}
          </div>
          <div
            className="font-mono tabular-nums text-[34px] leading-tight font-semibold text-[#F8FAFC] tracking-tight mt-1 whitespace-nowrap"
            data-testid="summary-bedtime"
          >
            {formatSolarTime12h(firstSleep.start)}
          </div>
          <div className="text-xs font-mono tabular-nums text-[#7C8BA1] mt-1.5">
            {sleepCue}
          </div>
        </div>

        {/* 2. Wake Up */}
        <div className="py-5">
          <div className="text-xs text-[#94A3B8]">Wake up</div>
          <div
            className="font-mono tabular-nums text-[34px] leading-tight font-semibold text-[#F8FAFC] tracking-tight mt-1 whitespace-nowrap"
            data-testid="summary-waketime"
          >
            {formatSolarTime12h(finalWake)}
          </div>
          <div className="text-xs font-mono tabular-nums text-[#7C8BA1] mt-1.5">
            {wakeCue}
          </div>
        </div>

        {/* 3. Biphasic Wake-Up Duration */}
        <div className="pt-5">
          <div className="text-xs text-[#94A3B8]">Biphasic wake-up duration</div>
          <div
            className={`font-mono tabular-nums text-[34px] leading-tight font-semibold tracking-tight mt-1 whitespace-nowrap ${
              watchInterval ? 'text-[#4FD1C5]' : 'text-[#64748B]'
            }`}
            data-testid="summary-watch-duration"
          >
            {watchInterval ? formatDuration(watchInterval.durationHours) : 'None'}
          </div>
          <div className="text-xs font-mono tabular-nums text-[#7C8BA1] mt-1.5">
            {watchInterval
              ? `Awake ${formatSolarTime12h(watchInterval.start)}–${formatSolarTime12h(watchInterval.end)}`
              : 'Consolidated single sleep'}
          </div>
          {polarDecoupled && (
            <div
              className="text-xs text-[#E5A93C] mt-2 leading-snug"
              data-testid="polar-decoupled-note"
            >
              {solar.solarRegime === 'polar-night'
                ? 'Polar night decoupling: solar cues absent (~24.2h free-run drift unless socially anchored).'
                : 'Midnight sun decoupling: 24h daylight removes dark cues; rest shifts to thermal or social cues.'}
            </div>
          )}
        </div>
      </div>

      {/* Compact Segment Breakdown */}
      <div className="pt-4 border-t border-[#1E2738]">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs">
          {watchInterval && secondSleep ? (
            <>
              <div>
                <dt className="text-[#7C8BA1]">First sleep</dt>
                <dd className="font-mono tabular-nums text-[#E6ECF5] mt-0.5">
                  {formatDuration(firstSleep.durationHours)}
                </dd>
              </div>
              <div>
                <dt className="text-[#7C8BA1]">Second sleep</dt>
                <dd className="font-mono tabular-nums text-[#E6ECF5] mt-0.5">
                  {formatDuration(secondSleep.durationHours)}
                </dd>
              </div>
            </>
          ) : null}
          <div>
            <dt className="text-[#7C8BA1]">Total sleep</dt>
            <dd className="font-mono tabular-nums text-[#E6ECF5] mt-0.5">
              {formatDuration(plan.totalSleepHours)}
            </dd>
          </div>
          <div>
            <dt className="text-[#7C8BA1]">Night length</dt>
            <dd className="font-mono tabular-nums text-[#E6ECF5] mt-0.5">
              {formatDuration(solar.scotoperiodHours)}
            </dd>
          </div>
        </dl>
      </div>
    </aside>
  );
};
