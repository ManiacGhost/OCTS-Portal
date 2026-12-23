import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';

const STEPS = [
  { n: 1, label: 'Campaign creation' },
  { n: 2, label: 'Tactic creation' },
  { n: 3, label: 'Placement creation' },
  { n: 4, label: 'UTM generation' },
] as const;

/**
 * The four stages of the creation flow (campaign, tactic, placement, UTMs: Campaign > Tactic > Placement). Stages after the campaign are only reachable once a
 * campaign exists (`campaignId`), so they're clickable then.
 */
export const CreationStepper: React.FC<{ current: 1 | 2 | 3 | 4; campaignId?: string }> = ({ current, campaignId }) => {
  const navigate = useNavigate();
  const go = (n: number) => {
    if (!campaignId) return;
    if (n === 2) navigate(`/campaigns/${campaignId}/tactic`);
    if (n === 3) navigate(`/campaigns/${campaignId}/placement`);
    if (n === 4) navigate(`/utm?tactic=${campaignId}`);
  };
  return (
    <ol className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2" aria-label="Creation steps">
      {STEPS.map(s => {
        const done = s.n < current;
        const active = s.n === current;
        const clickable = !!campaignId && s.n > 1 && !active;
        return (
          <li key={s.n}>
            {/* a progress line on top of each step: navy for done and current, grey for later */}
            <button
              type="button"
              disabled={!clickable}
              onClick={() => go(s.n)}
              aria-current={active ? 'step' : undefined}
              className={`group w-full pt-2.5 border-t-2 text-left flex items-center gap-2 transition-colors ${
                active ? 'border-navy-600' : done ? 'border-navy-300' : 'border-slate-200'
              } ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span
                className={`w-5 h-5 rounded-full text-2xs font-semibold flex items-center justify-center shrink-0 ${
                  active ? 'bg-navy-700 text-white' : done ? 'bg-navy-100 text-navy-800' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {done ? <Check className="w-3 h-3" /> : s.n}
              </span>
              <span
                className={`text-xs leading-tight ${
                  active ? 'font-semibold text-navy-900' : done ? 'font-medium text-navy-800' : 'font-medium text-slate-500'
                } ${clickable ? 'group-hover:text-navy-700 group-hover:underline underline-offset-2' : ''}`}
              >
                {s.label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
};
