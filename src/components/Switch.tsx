import React from 'react';

interface SwitchProps {
  on: boolean;
  label: string;
  onToggle: () => void;
  testId?: string;
}

export const Switch: React.FC<SwitchProps> = ({ on, label, onToggle, testId }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    data-testid={testId}
    onClick={onToggle}
    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B7CFA] ${
      on ? 'bg-[#5B7CFA] border-[#5B7CFA]' : 'bg-[#0C1018] border-[#2A364F]'
    }`}
  >
    <span
      aria-hidden="true"
      className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-[#F8FAFC] transition-transform duration-150 ${
        on ? 'translate-x-5.5' : 'translate-x-1'
      }`}
    />
  </button>
);
