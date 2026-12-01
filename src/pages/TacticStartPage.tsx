import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { ApprovedCampaignPicker } from '../components/common/ApprovedCampaignPicker';
import { usePlacementsAndCreatives } from '../data/placementCreativeStore';
import { hasTactic } from '../data/approvalStatus';

/**
 * Tactic Creation from the sidebar: pick an approved campaign, and its tactic form opens (a new tactic when the
 * campaign already has one). The form fills in what it can from the campaign; placements come next.
 */
export const TacticStartPage: React.FC = () => {
  const navigate = useNavigate();
  const { campaigns } = usePersona();
  const { placements } = usePlacementsAndCreatives();
  const tacticsOf = (id: string) => campaigns.filter(c => (c.id === id || c.parentCampaignId === id) && hasTactic(c)).length;

  const open = (id: string) => {
    if (!id) return;
    const c = campaigns.find(x => x.id === id);
    navigate(`/campaigns/${id}/tactic${c && hasTactic(c) ? '?new=1' : ''}`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          <Layers />
          Tactic Creation
        </h1>
        <p>Pick an approved campaign to add a tactic to. The tactic takes the campaign's details; its placements are added next, in Placement Creation.</p>
      </div>
      <ApprovedCampaignPicker
        value=""
        onChange={open}
        note={c => {
          const n = tacticsOf(c.id);
          const np = placements.filter(p => p.campaignId === c.id).length;
          return `${n} tactic${n === 1 ? '' : 's'}, ${np} placement${np === 1 ? '' : 's'}`;
        }}
      />
    </div>
  );
};
