import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, LayoutGrid, Plus, Save } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { useAuth } from '../auth/AuthContext';
import { CreationStepper } from '../components/common/CreationStepper';
import { ChildFormulaForm, RequestValueButton, missingOf } from '../components/common/ChildFormulaForm';
import { ApprovedCampaignPicker } from '../components/common/ApprovedCampaignPicker';
import { PLACEMENT_FORMULA, PLACEMENT_TEMPLATE } from '../data/taxonomyFormulas';
import { usePlacementsAndCreatives, createPlacement, updatePlacement, rootCampaignId } from '../data/placementCreativeStore';
import { isApproved, campaignIdOf, hasTactic } from '../data/approvalStatus';
import { publishersFor } from '../data/channelPublishers';
import { useDictValues } from '../data/kiteDictionary';


/**
 * Placement Creation: its own page (sidebar), not part of creating a campaign. Pick an approved campaign, then
 * create its placement (one per campaign; if it already has one, it opens for editing). Every tactic of the
 * campaign then runs on that placement. `?tactic=<id>` goes back to that tactic afterwards.
 */
export const PlacementPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const backToTactic = params.get('tactic');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { campaigns, isLoading, showToast } = usePersona();
  const { placements } = usePlacementsAndCreatives();

  const record = id ? campaigns.find(c => c.id === id) : undefined;
  const campaign = record ? campaigns.find(c => c.id === rootCampaignId(record)) || record : undefined;
  // a campaign can have several placements (listed in the campaign's details)
  const mine = campaign ? placements.filter(p => p.campaignId === campaign.id) : [];
  // ?edit=<placement id> (Edit placement in the campaign details) opens that placement
  const [editingId, setEditingId] = useState(params.get('edit') || '');
  const existing = mine.find(p => p.id === editingId);

  const [values, setValues] = useState<Record<string, string>>({});
  // site / publisher follows the client's channel / sub-channel / publisher mapping, as in the tactic form
  const sources = useDictValues('src');
  const pubsOf = (channel: string) => publishersFor(channel, '', sources);
  const setField = (k: string, v: string) =>
    setValues(s => {
      const next = { ...s, [k]: v };
      if (k === 'channel') {
        const pubs = pubsOf(v);
        // the channel's own publisher when it has one only (or it is fixed), else keep a still-valid pick
        if (pubs.available.length === 1) next.publisher = pubs.available[0];
        else if (pubs.mapped && next.publisher && !pubs.available.includes(next.publisher)) next.publisher = '';
      }
      return next;
    });
  const restrict = (key: string) => {
    if (key !== 'publisher') return undefined;
    if (!values.channel) return { options: [], hint: 'Choose the channel first.' };
    const pubs = pubsOf(values.channel);
    if (!pubs.mapped) return undefined;
    return {
      options: pubs.available,
      locked: pubs.auto,
      hint: pubs.auto ? `Set by the channel (${pubs.channelType.toLowerCase()}).` : `Publishers of ${values.channel} in the channel mapping.`,
    };
  };
  const [showErrors, setShowErrors] = useState(false);
  // a new placement starts empty; an opened one shows its fields
  useEffect(() => {
    setValues(existing ? { ...existing.fields } : {});
    setShowErrors(false);
  }, [existing?.id, campaign?.id]);
  const firstCampaign = useRef(campaign?.id);
  useEffect(() => {
    // switching to another campaign starts a new placement (the first render keeps ?edit=)
    if (firstCampaign.current !== campaign?.id) setEditingId('');
    firstCampaign.current = campaign?.id;
  }, [campaign?.id]);

  const countOf = (cid: string) => placements.filter(p => p.campaignId === cid).length;
  const pick = (cid: string) => navigate(cid ? `/campaigns/${cid}/placement` : '/placements');
  const tacticPath = (c: { id: string }) => `/campaigns/${c.id}/tactic${campaigns.find(x => x.id === c.id && hasTactic(x)) ? '?new=1' : ''}`;

  if (isLoading) return <div className="p-10 text-center text-sm text-slate-400">Loading…</div>;

  const missing = missingOf(PLACEMENT_FORMULA, values);
  const changed = !!existing && PLACEMENT_FORMULA.some(t => (values[t.key] || '') !== (existing.fields[t.key] || ''));

  const save = () => {
    if (!campaign) return;
    if (missing.length) {
      setShowErrors(true);
      showToast(`Please fill in: ${missing.join(', ')}.`, 'error');
      return;
    }
    const pubs = pubsOf(values.channel || '');
    if (pubs.mapped && !pubs.available.includes(values.publisher || '')) {
      setShowErrors(true);
      showToast(`${values.publisher} is not a publisher of ${values.channel}. Pick one of its publishers.`, 'error');
      return;
    }
    let savedId = '';
    if (existing) {
      updatePlacement(existing.id, values);
      savedId = existing.id;
      showToast(`Placement ${existing.placementId} updated.`, 'success');
    } else {
      const p = createPlacement(campaign.id, campaign.brandId, values, user?.name || 'User');
      savedId = p.id;
      showToast(`Placement ${p.placementId} created.`, 'success');
    }
    // ready for the next one
    setEditingId('');
    setValues({});
    setShowErrors(false);
    if (backToTactic) navigate(`/campaigns/${backToTactic}/tactic?placement=${savedId}${params.get('new') ? '&new=1' : ''}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            <LayoutGrid />
            Placement Creation
          </h1>
          <p>Placements of an approved campaign, named by the placement formula. A campaign can have several; each tactic picks one.</p>
        </div>
        {backToTactic && (
          <button
            type="button"
            onClick={() => navigate(`/campaigns/${backToTactic}/tactic${params.get('new') ? '?new=1' : ''}`)}
            className="shrink-0 flex items-center gap-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2 hover:border-navy-300 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to the tactic
          </button>
        )}
      </div>

      <ApprovedCampaignPicker
        value={campaign?.id || ''}
        onChange={pick}
        note={c => {
          const n = countOf(c.id);
          return n ? `${n} placement${n === 1 ? '' : 's'}` : 'no placement yet';
        }}
      />

      {id && !campaign && <p className="text-sm text-slate-500">That campaign could not be found.</p>}
      {campaign && !isApproved(campaign.status) && (
        <p className="text-sm text-slate-500">This campaign is yet to be approved. It can get a placement once the Marketer/Admin approves it.</p>
      )}

      {campaign && isApproved(campaign.status) && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 space-y-6 shadow-sm">
          {/* same layout as the campaign and tactic forms: heading, formula, then the step bar across the width */}
          <div className="border-b border-slate-100 pb-5 space-y-4">
            <div className="min-w-0">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <LayoutGrid className="w-5 h-5 text-navy-600" />
                {existing ? (
                  <>
                    Edit placement <span className="font-mono text-navy-700">{existing.placementId}</span>
                  </>
                ) : (
                  'New placement'
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {campaign.campaignName} <span className="font-mono">({campaignIdOf(campaign)})</span>
              </p>
              <div className="mt-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Placement formula</div>
                <code className="block mt-0.5 text-[11px] font-mono text-slate-600 break-words whitespace-normal">{PLACEMENT_TEMPLATE}</code>
              </div>
            </div>
            <CreationStepper current={2} campaignId={campaign.id} />
          </div>

          <ChildFormulaForm
            formula={PLACEMENT_FORMULA}
            values={values}
            onChange={setField}
            showErrors={showErrors}
            restrict={restrict}
          />

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-slate-100">
            <p className="text-[11px] text-slate-400 max-w-md">
              {existing ? 'Changes keep the same Placement ID.' : 'A Placement ID is generated when you create it.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              {existing && (
                <button
                  type="button"
                  onClick={() => setEditingId('')}
                  className="bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl border border-slate-200 transition"
                >
                  Cancel
                </button>
              )}
              {!existing && mine.length > 0 && !backToTactic && (
                <button
                  type="button"
                  onClick={() => navigate(tacticPath(campaign))}
                  className="bg-white hover:bg-navy-50 text-navy-700 font-bold text-xs px-5 py-2.5 rounded-xl border border-navy-200 transition flex items-center justify-center gap-2"
                >
                  Go to tactic creation
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              {/* placement publisher follows the channel mapping, so it is not requested here */}
              <RequestValueButton formula={PLACEMENT_FORMULA} exclude={['publisher']} />
              {(!existing || changed) && (
                <button
                  type="button"
                  onClick={save}
                  className="bg-navy-600 hover:bg-navy-700 text-white font-bold text-xs px-6 py-2.5 rounded-xl transition flex items-center justify-center gap-2 shadow-sm"
                >
                  {existing ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  {existing ? 'Save changes' : 'Create placement'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
