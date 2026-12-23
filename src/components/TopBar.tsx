import React, { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { isNative, send } from '../light/bridge';
import { ScreenLight } from '../light/useScreenLight';
import { Switch } from './Switch';

/** Who sets the screen's light, the calculator or you, and the few controls that go with it. */
export const TopBar: React.FC<{ light: ScreenLight; startup: boolean; hotkey: string | null }> = ({ light, startup: atStart, hotkey }) => {
  const { plan, settings, setSettings, device } = light;
  const { auto: on, paused } = settings;
  const [startup, setStartup] = useState(atStart);

  const { blocked } = device;
  const status = blocked
    ? blocked === true ? 'Another app is tinting your screen. Close it to use this one.' : blocked
    : paused
      ? 'Paused, so your screen is at full light.'
      : on
        ? `Your screen follows ${plan.name}, age ${plan.age}, and updates every day.`
        : 'You set the light. Drag the lines below to change it.';

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-150 ${
        on ? 'bg-[#1A2650] border-[#5B7CFA]' : 'bg-[#111621] border-[#2A364F]'
      }`}
    >
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Auto"
          aria-describedby="auto-status"
          data-testid="auto"
          onClick={light.toggleAuto}
          className="flex-1 min-w-[300px] flex items-center gap-5 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B7CFA]"
        >
          <span
            aria-hidden="true"
            className={`inline-flex h-9 w-17 shrink-0 items-center rounded-full border transition-colors duration-150 ${
              on ? 'bg-[#5B7CFA] border-[#5B7CFA]' : 'bg-[#0C1018] border-[#3A4867]'
            }`}
          >
            <span
              className={`h-7 w-7 rounded-full bg-[#F8FAFC] transition-transform duration-150 ${on ? 'translate-x-9' : 'translate-x-1'}`}
            />
          </span>
          <span className="font-serif text-3xl leading-none font-medium text-[#F8FAFC]">Auto</span>
          <span
            id="auto-status"
            data-testid="auto-status"
            className={`min-w-0 text-sm leading-snug ${blocked ? 'text-[#E5A93C]' : 'text-[#CBD5E1]'}`}
          >
            {status}
          </span>
        </button>

        {isNative && (
          <div className="flex items-center gap-3 text-xs text-[#CBD5E1] whitespace-nowrap">
            Open at startup
            <Switch
              on={startup}
              label="Open at startup"
              testId="startup"
              onToggle={() => {
                send({ type: 'startup', on: !startup });
                setStartup(!startup);
              }}
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => setSettings({ ...settings, paused: !paused })}
          title={hotkey ?? undefined}
          data-testid="pause"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E6ECF5] bg-[#0C1018]/60 border border-[#3A4867] hover:border-[#5B7CFA] hover:text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B7CFA]"
        >
          {paused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
          {paused ? 'Resume light' : 'Pause light'}
        </button>
      </div>
    </header>
  );
};
