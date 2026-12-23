import React from 'react';
import { CampaignTaxonomy } from '../../types';
import { statusLabel, hasTactic } from '../../data/approvalStatus';

export const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  submitted: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
};

const pill = 'inline-flex items-center text-2xs leading-4 font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap capitalize';

export const CampaignFlag: React.FC<{ status: string; plain?: boolean }> = ({ status, plain }) => (
  <span title="Campaign approval status" className={`${pill} ${STATUS_BADGE[status] || STATUS_BADGE.draft}`}>
    {plain ? '' : 'Campaign · '}{statusLabel(status)}
  </span>
);

/** The campaign's approval flag (tactics need no approval); a campaign with no tactic shows a dashed "No tactic" marker. */
export const StatusFlags: React.FC<{ campaign: CampaignTaxonomy }> = ({ campaign: c }) => (
  <>
    <CampaignFlag status={c.status} />
    {!hasTactic(c) && <span className={`${pill} border-dashed border-slate-300 text-slate-400`}>No tactic</span>}
  </>
);
