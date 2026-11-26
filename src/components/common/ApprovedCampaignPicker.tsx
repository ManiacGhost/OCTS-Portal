import React from 'react';
import { usePersona } from '../../context/PersonaContext';
import { isApproved, campaignIdOf } from '../../data/approvalStatus';
import { CampaignTaxonomy } from '../../types';

const FIELD_CLS =
  'w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-500 font-medium';

/** The approved campaigns of the active brand (one per campaign, not its extra-tactic records), newest first. */
export function useApprovedCampaigns(): CampaignTaxonomy[] {
  const { campaigns, activeBrand } = usePersona();
  return campaigns
    .filter(c => !c.parentCampaignId && isApproved(c.status) && (!activeBrand || c.brandId === activeBrand.id))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/** Pick one of the brand's approved campaigns (placements and tactics can only be added to those). */
export const ApprovedCampaignPicker: React.FC<{
  value: string;
  onChange: (id: string) => void;
  /** a short note after each campaign, e.g. whether it has a placement */
  note?: (c: CampaignTaxonomy) => string;
}> = ({ value, onChange, note }) => {
  const list = useApprovedCampaigns();
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-2">
      <label htmlFor="pick-campaign" className="block text-xs font-bold text-slate-700">
        Campaign <span className="font-normal text-slate-400">(approved campaigns only)</span>
      </label>
      {list.length === 0 ? (
        <p className="text-xs text-slate-500">No approved campaigns for this brand yet. A campaign has to be approved before it gets a placement or tactics.</p>
      ) : (
        <select id="pick-campaign" value={value} onChange={e => onChange(e.target.value)} className={FIELD_CLS}>
          <option value="">Select a campaign…</option>
          {list.map(c => (
            <option key={c.id} value={c.id}>
              {campaignIdOf(c)} · {c.campaignName}
              {note ? ` · ${note(c)}` : ''}
            </option>
          ))}
        </select>
      )}
    </div>
  );
};
