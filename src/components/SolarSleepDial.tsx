import React, { useState, useRef } from 'react';
import {
  AncestralSleepPlan,
  formatSolarTime,
  formatDuration,
  wrapSolarHour,
} from '../lib/chronobiology';

interface SolarSleepDialProps {
  plan: AncestralSleepPlan;
  clockTime: boolean;
}

const CX = 280;
const CY = 280;
const R_SOLAR = 192;
const R_SLEEP = 154;
const R_INNER = 118;

function solarHourToRad(hour: number): number {
  // 00:00 (Solar Midnight) at top (-90 deg), clockwise 24h
  const deg = (wrapSolarHour(hour) / 24) * 360 - 90;
  return (deg * Math.PI) / 180;
}

function polarToCartesian(cx: number, cy: number, r: number, hour: number) {
  const rad = solarHourToRad(hour);
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArcByDuration(
  cx: number,
  cy: number,
  r: number,
  startHour: number,
  durationHours: number
): string {
  const clampedDur = Math.max(0.02, Math.min(23.98, durationHours));
  const endHour = startHour + clampedDur;
  const start = polarToCartesian(cx, cy, r, startHour);
  const end = polarToCartesian(cx, cy, r, endHour);
  const largeArcFlag = clampedDur > 12 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function getBiologicalStateAtHour(plan: AncestralSleepPlan, hour: number): {
  phase: string;
  light: string;
} {
  // Convert hovered hour [0, 24) to midnight-centered [-12, +12)
  const rel = hour >= 12 ? hour - 24 : hour;

  // Light state
  const { solar } = plan;
  let light = 'Astronomical Scotoperiod';
  if (solar.solarRegime === 'polar-day') {
    light = 'Continuous Polar Daylight';
  } else if (solar.solarRegime === 'polar-night') {
    light = 'Polar Night Darkness';
  } else if (solar.sunrise !== null && solar.sunset !== null) {
    const sinceSunrise = wrapSolarHour(hour - solar.sunrise);
    if (sinceSunrise <= solar.daylightHours) {
      light = 'Direct Solar Daylight';
    } else if (
      solar.civilDawn !== null &&
      solar.civilDusk !== null &&
      wrapSolarHour(hour - solar.civilDawn) <= wrapSolarHour(solar.civilDusk - solar.civilDawn)
    ) {
      light = 'Civil Twilight';
    } else if (
      solar.astronomicalDawn !== null &&
      solar.astronomicalDusk !== null &&
      wrapSolarHour(hour - solar.astronomicalDawn) <=
        wrapSolarHour(solar.astronomicalDusk - solar.astronomicalDawn)
    ) {
      light = 'Nautical / Astro Twilight';
    }
  }

  // Sleep state
  const { firstSleep, watchInterval, secondSleep } = plan;
  if (rel >= firstSleep.startRel && rel <= firstSleep.endRel) {
    return {
      phase:
        watchInterval !== null
          ? 'First Sleep · Slow-Wave Dominant'
          : 'Consolidated Nocturnal Sleep',
      light,
    };
  }
  if (watchInterval && rel > watchInterval.startRel && rel < watchInterval.endRel) {
    return {
      phase: 'The Watch · Quiet Prolactin Wakefulness',
      light,
    };
  }
  if (secondSleep && rel >= secondSleep.startRel && rel <= secondSleep.endRel) {
    return {
      phase: 'Second Sleep · REM-Rich Morning Rest',
      light,
    };
  }
  if (rel >= firstSleep.startRel - 2.5 && rel < firstSleep.startRel) {
    return {
      phase: 'Evening Hearth · Falling Temperature & Melatonin Rise',
      light,
    };
  }
  const finalWake = secondSleep ? secondSleep.endRel : firstSleep.endRel;
  if (rel > finalWake && rel <= finalWake + 2.0) {
    return {
      phase: 'Dawn Emergence · Thermal Nadir Transition',
      light,
    };
  }
  return {
    phase: 'Solar Diurnal Activity',
    light,
  };
}

export const SolarSleepDial: React.FC<SolarSleepDialProps> = ({ plan, clockTime }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverHour, setHoverHour] = useState<number | null>(null);

  const { solar, firstSleep, watchInterval, secondSleep, regime } = plan;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 560 - CX;
    const y = ((e.clientY - rect.top) / rect.height) * 560 - CY;
    const dist = Math.hypot(x, y);
    if (dist < 65 || dist > 265) {
      setHoverHour(null);
      return;
    }
    let deg = (Math.atan2(y, x) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    setHoverHour((deg / 360) * 24);
  };

  // Build solar light arcs (wrap-safe when DST shifts late sub-arctic dusk past 00:00)
  const civilDur =
    solar.civilDawn !== null && solar.civilDusk !== null
      ? wrapSolarHour(solar.civilDusk - solar.civilDawn)
      : solar.solarRegime === 'polar-day'
        ? 24
        : 0;

  const astroDur =
    solar.astronomicalDawn !== null && solar.astronomicalDusk !== null
      ? wrapSolarHour(solar.astronomicalDusk - solar.astronomicalDawn)
      : solar.solarRegime === 'polar-day'
        ? 24
        : 0;

  const nadirPos = polarToCartesian(CX, CY, R_SOLAR, solar.thermalNadir);
  const nadirInner = polarToCartesian(CX, CY, R_INNER + 4, solar.thermalNadir);

  const sunsetPos = solar.sunset !== null ? polarToCartesian(CX, CY, R_SOLAR + 15, solar.sunset) : null;
  const sunrisePos = solar.sunrise !== null ? polarToCartesian(CX, CY, R_SOLAR + 15, solar.sunrise) : null;

  const hoverInfo = hoverHour !== null ? getBiologicalStateAtHour(plan, hoverHour) : null;
  const hoverOuter = hoverHour !== null ? polarToCartesian(CX, CY, R_SOLAR + 12, hoverHour) : null;
  const hoverInner = hoverHour !== null ? polarToCartesian(CX, CY, R_INNER - 6, hoverHour) : null;

  const regimeHeadline = plan.polarDecoupled
    ? regime === 'biphasic'
      ? 'Decoupled Split'
      : 'Decoupled Rest'
    : regime === 'biphasic'
      ? 'Biphasic Split'
      : regime === 'transitional'
        ? 'Transitional Split'
        : 'Monophasic Rest';

  const regimeAccent = plan.polarDecoupled
    ? '#E5A93C'
    : regime === 'biphasic'
      ? '#4FD1C5'
      : regime === 'transitional'
        ? '#E5A93C'
        : '#7B96FF';

  const cardinalHours = [0, 3, 6, 9, 12, 15, 18, 21];

  return (
    <div className="flex flex-col items-center w-full">
      <div className="relative w-full max-w-[440px] aspect-square">
        <svg
          ref={svgRef}
          viewBox="0 0 560 560"
          className="w-full h-full select-none cursor-crosshair"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverHour(null)}
          role="img"
          aria-label={`24-hour Solar Sleep Dial showing ${regimeHeadline}. Night length ${formatDuration(solar.scotoperiodHours)}, total sleep ${formatDuration(plan.totalSleepHours)}.`}
          data-testid="solar-sleep-dial"
          data-regime={regime}
          data-decoupled={plan.polarDecoupled ? 'true' : 'false'}
        >
          {/* Subtle calibration rings */}
          <circle cx={CX} cy={CY} r={R_SOLAR + 24} fill="none" stroke="#1A2232" strokeWidth="1" />
          <circle cx={CX} cy={CY} r={R_SOLAR} fill="none" stroke="#131A29" strokeWidth="18" />
          <circle cx={CX} cy={CY} r={R_SLEEP} fill="none" stroke="#121824" strokeWidth="26" />
          <circle cx={CX} cy={CY} r={R_INNER} fill="none" stroke="#1E2738" strokeWidth="1" strokeDasharray="2 4" />

          {/* Meridian crosshairs (Midnight-Noon & 06:00-18:00) */}
          <line x1={CX} y1={CY - R_SOLAR - 14} x2={CX} y2={CY - R_INNER} stroke="#243045" strokeWidth="1" />
          <line x1={CX} y1={CY + R_INNER} x2={CX} y2={CY + R_SOLAR + 14} stroke="#243045" strokeWidth="1" />
          <line x1={CX - R_SOLAR - 14} y1={CY} x2={CX - R_INNER} y2={CY} stroke="#1B2435" strokeWidth="1" />
          <line x1={CX + R_INNER} y1={CY} x2={CX + R_SOLAR + 14} y2={CY} stroke="#1B2435" strokeWidth="1" />

          {/* Astronomical Twilight Arc */}
          {astroDur > 0 && solar.astronomicalDawn !== null && (
            <path
              d={describeArcByDuration(CX, CY, R_SOLAR, solar.astronomicalDawn, astroDur)}
              fill="none"
              stroke="#1E2D4A"
              strokeWidth="18"
              strokeLinecap="butt"
            />
          )}

          {/* Civil Twilight Arc */}
          {civilDur > 0 && solar.civilDawn !== null && (
            <path
              d={describeArcByDuration(CX, CY, R_SOLAR, solar.civilDawn, civilDur)}
              fill="none"
              stroke="#7A5A2F"
              strokeWidth="18"
              strokeLinecap="butt"
            />
          )}

          {/* Solar Daylight Arc */}
          {solar.daylightHours > 0 && (
            <path
              d={
                solar.solarRegime === 'polar-day'
                  ? describeArcByDuration(CX, CY, R_SOLAR, 0, 23.98)
                  : describeArcByDuration(CX, CY, R_SOLAR, solar.sunrise ?? 6, solar.daylightHours)
              }
              fill="none"
              stroke="#E5A93C"
              strokeWidth="18"
              strokeLinecap="butt"
            />
          )}

          {/* 24-Hour Radial Tick Marks */}
          {Array.from({ length: 24 }, (_, h) => {
            const isMajor = h % 3 === 0;
            const p1 = polarToCartesian(CX, CY, R_SOLAR + 10, h);
            const p2 = polarToCartesian(CX, CY, R_SOLAR + (isMajor ? 20 : 15), h);
            return (
              <line
                key={h}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={isMajor ? '#64748B' : '#2C374D'}
                strokeWidth={isMajor ? 1.5 : 1}
              />
            );
          })}

          {/* Cardinal Solar Hour Labels */}
          {cardinalHours.map((h) => {
            const pos = polarToCartesian(CX, CY, R_SOLAR + 34, h);
            const label = `${String(h).padStart(2, '0')}:00`;
            return (
              <text
                key={h}
                x={pos.x}
                y={pos.y}
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-[#94A3B8] font-mono text-[11px]"
              >
                {label}
              </text>
            );
          })}

          {/* Midnight & Noon annotations */}
          <text
            x={CX}
            y={CY - R_SOLAR - 50}
            textAnchor="middle"
            className="fill-[#64748B] text-[10px] tracking-wider"
          >
            {clockTime ? 'Midnight' : plan.dstOffsetHours > 0 ? 'Clock Midnight (DST)' : 'Solar Midnight'}
          </text>
          <text
            x={CX}
            y={CY + R_SOLAR + 52}
            textAnchor="middle"
            className="fill-[#9A7A42] text-[10px] tracking-wider"
          >
            {clockTime ? 'Noon' : plan.dstOffsetHours > 0 ? 'Noon (Solar 1:00 PM)' : 'Solar Noon'}
          </text>

          {/* First Sleep (or Consolidated Sleep) Arc */}
          <path
            d={describeArcByDuration(CX, CY, R_SLEEP, firstSleep.start, firstSleep.durationHours)}
            fill="none"
            stroke="#5B7CFA"
            strokeWidth="24"
            strokeLinecap="butt"
          />

          {/* The Watch (Quiet Wakefulness) Arc when bifurcated or transitional */}
          {watchInterval && (
            <path
              d={describeArcByDuration(
                CX,
                CY,
                R_SLEEP,
                watchInterval.start,
                watchInterval.durationHours
              )}
              fill="none"
              stroke="#4FD1C5"
              strokeWidth="10"
              strokeDasharray="4 4"
              strokeLinecap="butt"
            />
          )}

          {/* Second Sleep Arc when bifurcated or transitional */}
          {secondSleep && (
            <path
              d={describeArcByDuration(
                CX,
                CY,
                R_SLEEP,
                secondSleep.start,
                secondSleep.durationHours
              )}
              fill="none"
              stroke="#819BFF"
              strokeWidth="24"
              strokeLinecap="butt"
            />
          )}

          {/* Sleep Onset & Final Wake precision boundary needles */}
          {[
            { hour: firstSleep.start, color: '#93B4FF', label: 'Onset' },
            {
              hour: secondSleep ? secondSleep.end : firstSleep.end,
              color: '#C7D8FF',
              label: 'Wake',
            },
          ].map((marker) => {
            const pIn = polarToCartesian(CX, CY, R_SLEEP - 16, marker.hour);
            const pOut = polarToCartesian(CX, CY, R_SLEEP + 16, marker.hour);
            return (
              <line
                key={marker.label}
                x1={pIn.x}
                y1={pIn.y}
                x2={pOut.x}
                y2={pOut.y}
                stroke={marker.color}
                strokeWidth="2"
              />
            );
          })}

          {/* Thermal Nadir Marker (Yetish et al. pre-dawn minimum) */}
          <line
            x1={nadirInner.x}
            y1={nadirInner.y}
            x2={nadirPos.x}
            y2={nadirPos.y}
            stroke="#E07A5F"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <circle cx={nadirPos.x} cy={nadirPos.y} r="4.5" fill="#0B0E14" stroke="#E07A5F" strokeWidth="2" />

          {/* Sunset & Sunrise Diamond Indicators */}
          {sunsetPos && (
            <circle cx={sunsetPos.x} cy={sunsetPos.y} r="3.5" fill="#E5A93C" />
          )}
          {sunrisePos && (
            <circle cx={sunrisePos.x} cy={sunrisePos.y} r="3.5" fill="#E5A93C" />
          )}

          {/* Interactive Crosshair Needle */}
          {hoverOuter && hoverInner && (
            <line
              x1={hoverInner.x}
              y1={hoverInner.y}
              x2={hoverOuter.x}
              y2={hoverOuter.y}
              stroke="#E6ECF5"
              strokeWidth="1.25"
              pointerEvents="none"
            />
          )}

          {/* Center Telemetry Disc */}
          <circle cx={CX} cy={CY} r={104} fill="#0E131D" stroke="#232C3D" strokeWidth="1" />

          <text
            x={CX}
            y={CY - 40}
            textAnchor="middle"
            fill={regimeAccent}
            className="text-[11px] font-medium tracking-wide"
          >
            {plan.polarDecoupled
              ? solar.solarRegime === 'polar-night'
                ? 'Polar Night · Decoupled'
                : 'Midnight Sun · Decoupled'
              : regime === 'biphasic'
                ? 'Segmented Night'
                : regime === 'transitional'
                  ? 'Uncoupling Threshold'
                  : 'Consolidated Night'}
          </text>

          <text
            x={CX}
            y={CY - 12}
            textAnchor="middle"
            className="fill-[#F8FAFC] font-serif text-[21px] font-medium"
          >
            {regimeHeadline}
          </text>

          <line x1={CX - 48} y1={CY + 4} x2={CX + 48} y2={CY + 4} stroke="#232C3D" strokeWidth="1" />

          <text
            x={CX}
            y={CY + 26}
            textAnchor="middle"
            className="fill-[#E6ECF5] font-mono text-[14px] font-medium"
          >
            {formatDuration(solar.scotoperiodHours)} night
          </text>

          <text
            x={CX}
            y={CY + 46}
            textAnchor="middle"
            className="fill-[#94A3B8] font-mono text-[11px]"
          >
            {formatDuration(plan.totalSleepHours)} sleep
            {watchInterval ? ` · ${formatDuration(watchInterval.durationHours)} watch` : ''}
          </text>

          <text
            x={CX}
            y={CY + 66}
            textAnchor="middle"
            className="fill-[#E07A5F] font-mono text-[11px]"
          >
            Nadir {formatSolarTime(solar.thermalNadir)}
          </text>
        </svg>
      </div>

      {/* Interactive Probe & Clean Legend Strip */}
      <div className="w-full max-w-[540px] mt-2 pt-3 border-t border-[#1E2738] flex flex-col gap-2">
        <div className="min-h-[24px] flex items-center justify-between gap-4 text-xs">
          {hoverHour !== null && hoverInfo ? (
            <>
              <span className="font-mono tabular-nums text-[#E6ECF5] shrink-0">
                {clockTime ? '' : 'Solar '}
                {formatSolarTime(hoverHour)}
              </span>
              <span className="text-[#CBD5E1] truncate">{hoverInfo.phase}</span>
              <span className="text-[#94A3B8] shrink-0 hidden sm:inline">{hoverInfo.light}</span>
            </>
          ) : (
            <span className="text-[#7C8BA1]">
              Hover the dial to inspect solar elevation and circadian phase at any hour.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#94A3B8]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#E5A93C] inline-block" aria-hidden="true" />
            Solar Daylight
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#5B7CFA] inline-block" aria-hidden="true" />
            {watchInterval ? 'First Sleep' : 'Consolidated Sleep'}
          </span>
          {watchInterval && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-1.5 bg-[#4FD1C5] inline-block" aria-hidden="true" />
                The Watch
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#819BFF] inline-block" aria-hidden="true" />
                Second Sleep
              </span>
            </>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full border-2 border-[#E07A5F] inline-block"
              aria-hidden="true"
            />
            Thermal Nadir
          </span>
        </div>
      </div>
    </div>
  );
};
