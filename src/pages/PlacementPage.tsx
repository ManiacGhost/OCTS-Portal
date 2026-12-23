import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Layers, LayoutGrid, Plus, Save } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { useAuth } from '../auth/AuthContext';
import { CreationStepper } from '../components/common/CreationStepper';
import { ChildFormulaForm, RequestValueButton, missingOf } from '../components/common/ChildFormulaForm';
import { ApprovedCampaignPicker } from '../components/common/ApprovedCampaignPicker';
import { MultiSelectDropdown } from '../components/common/MultiSelectDropdown';
import { PLACEMENT_FORMULA, PLACEMENT_TEMPLATE } from '../data/taxonomyFormulas';
import { usePlacementsAndCreatives, createPlacement, updatePlacement, rootCampaignId } from '../data/placementCreativeStore';
import { isApproved, campaignIdOf, hasTactic, tacticCode, channelLabel } from '../data/approvalStatus';
import { CampaignTaxonomy } from '../types';
import { channelFromType } from '../data/kiteDictionary';

/** A tactic's channel and publisher, the two things a placement takes from it. */
// (an older tactic only knows the portal category, e.g. Digital: use its dictionary channel)
const chOf = (t: CampaignTaxonomy) => t.tactic?.channel || channelFromType(t.channelType) || channelLabel(t) || '';
const pubOf = (t: CampaignTaxonomy) => t.tactic?.publisher || '';

/**
 * Placement Creation (step 3: Campaign > Tactic > Placement). Pick an approved campaign, then the tactics the
 * placement runs under (one or more; a tactic can have several placements too). The placement takes its channel and
 * site / publisher from those tactics, so they must share them. `?tactic=<id>` comes from a tactic's
 * "Save & add placement" and selects it; `?edit=<placement id>` opens a placement to edit.
 */
export const PlacementPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const fromTactic = params.get('tactic');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { campaigns, isLoading, showToast } = usePersona();
  const { placements } = usePlacementsAndCreatives();

  const record = id ? campaigns.find(c => c.id === id) : undefined;
  const campaign = record ? campaigns.find(c => c.id === rootCampaignId(record)) || record : undefined;
  const mine = campaign ? placements.filter(p => p.campaignId === campaign.id) : [];
  // the campaign's tactics (its own record and its extra-tactic records)
  const campaignTactics = useMemo(
    () => (campaign ? campaigns.filter(c => rootCampaignId(c) === campaign.id && hasTactic(c)) : []),
    [campaigns, campaign]
  );

  const [editingId, setEditingId] = useState(params.get('edit') || '');
  const existing = mine.find(p => p.id === editingId);
  const [values, setValues] = useState<Record<string, string>>({});
  const [tacticIds, setTacticIds] = useState<string[]>(fromTactic ? [fromTactic] : []);
  const [showErrors, setShowErrors] = useState(false);

  // a new placement starts empty; an opened one shows its fields and tactics
  useEffect(() => {
    setValues(existing ? { ...existing.fields } : {});
    if (existing) setTacticIds(existing.tacticIds.length ? existing.tacticIds : campaignTactics.filter(t => t.tactic?.placementId === existing.id).map(t => t.id));
    setShowErrors(false);
  }, [existing?.id, campaign?.id]);
  const firstCampaign = useRef(campaign?.id);
  useEffect(() => {
    // switching to another campaign starts over (the first render keeps ?edit= / ?tactic=)
    if (firstCampaign.current !== campaign?.id) {
      setEditingId('');
      setTacticIds([]);
    }
    firstCampaign.current = campaign?.id;
  }, [campaign?.id]);

  // channel and publisher come from the chosen tactics: only tactics on the same channel and publisher go together
  const chosen = tacticIds.map(tid => campaignTactics.find(t => t.id === tid)).filter((t): t is CampaignTaxonomy => !!t);
  const lead = chosen[0];
  const tacticOptions = lead ? campaignTactics.filter(t => chOf(t) === chOf(lead) && pubOf(t) === pubOf(lead)) : campaignTactics;
  const fullValues = { ...values, channel: lead ? chOf(lead) : '', publisher: lead ? pubOf(lead) : '' };
  const restrict = (key: string) => {
    if (key !== 'channel' && key !== 'publisher') return undefined;
    const v = fullValues[key];
    if (!lead) return { options: [], locked: true, hint: 'Choose the tactic(s) first.' };
    if (!v) return { options: [], locked: true, hint: `Tactic ${tacticCode(lead)} has no ${key === 'channel' ? 'channel' : 'publisher'} yet: set it in the tactic first.` };
    return { options: [v], locked: true, hint: 'From the tactic.' };
  };
  const setField = (k: string, v: string) => {
    if (k === 'channel' || k === 'publisher') return;
    setValues(s => ({ ...s, [k]: v }));
  };

  if (isLoading) return <div className="p-10 text-center text-sm text-slate-400">Loading…</div>;

  const missing = [...(chosen.length ? [] : ['Tactics']), ...missingOf(PLACEMENT_FORMULA, fullValues)];
  const changed =
    !!existing &&
    (PLACEMENT_FORMULA.some(t => (fullValues[t.key] || '') !== (existing.fields[t.key] || '')) || tacticIds.join('|') !== existing.tacticIds.join('|'));

  const save = () => {
    if (!campaign) return;
    if (missing.length) {
      setShowErrors(true);
      showToast(`Please fill in: ${missing.join(', ')}.`, 'error');
      return;
    }
    const ids = chosen.map(t => t.id);
    if (existing) {
      updatePlacement(existing.id, fullValues, ids);
      showToast(`Placement ${existing.placementId} updated.`, 'success');
    } else {
      const p = createPlacement(campaign.id, campaign.brandId, fullValues, ids, user?.name || 'User');
      showToast(`Placement ${p.placementId} created for ${ids.length} tactic${ids.length === 1 ? '' : 's'}.`, 'success');
    }
    // ready for the next placement of the same tactics
    setEditingId('');
    setValues({});
    setShowErrors(false);
  };

  const tacticLabel = (t: CampaignTaxonomy) => `${tacticCode(t)}`;
  const tacticDetail = (t: CampaignTaxonomy) => [chOf(t), t.subChannel, pubOf(t)].filter(Boolean).join(' · ');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            <LayoutGrid />
            Placement Creation
          </h1>
          <p>Placements of a campaign's tactics, named by the placement formula. A placement can run under several tactics, and a tactic can have several placements.</p>
        </div>
        {fromTactic && (
          <button
            type="button"
            onClick={() => navigate(`/campaigns/${fromTactic}/tactic`)}
            className="shrink-0 flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:border-navy-300 transition-colors h-8 px-3 shadow-sm whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to the tactic
          </button>
        )}
      </div>

      <ApprovedCampaignPicker
        value={campaign?.id || ''}
        onChange={cid => navigate(cid ? `/campaigns/${cid}/placement` : '/placements')}
        note={c => {
          const nt = campaigns.filter(x => rootCampaignId(x) === c.id && hasTactic(x)).length;
          const np = placements.filter(p => p.campaignId === c.id).length;
          return nt ? `${nt} tactic${nt === 1 ? '' : 's'}, ${np} placement${np === 1 ? '' : 's'}` : 'no tactic yet';
        }}
      />

      {id && !campaign && <p className="text-sm text-slate-500">That campaign could not be found.</p>}
      {campaign && !isApproved(campaign.status) && (
        <p className="text-sm text-slate-500">This campaign is yet to be approved. It can get tactics and placements once the Marketer/Admin approves it.</p>
      )}
      {campaign && isApproved(campaign.status) && campaignTactics.length === 0 && (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm text-slate-600">This campaign has no tactics yet. A placement runs under a tactic, so create a tactic first.</p>
          <button
            type="button"
            onClick={() => navigate(`/campaigns/${campaign.id}/tactic`)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-700 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 h-8 px-3 shadow-sm whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" /> Go to tactic creation
          </button>
        </div>
      )}

      {campaign && isApproved(campaign.status) && campaignTactics.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 space-y-6 shadow-sm">
          {/* same layout as the campaign and tactic forms: heading, formula, then the step bar across the width */}
          <div className="border-b border-slate-100 pb-5 space-y-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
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
                <div className="text-2xs font-semibold uppercase tracking-wider text-slate-500">Placement formula</div>
                <code className="block mt-0.5 text-2xs font-mono text-slate-600 break-words whitespace-normal">{PLACEMENT_TEMPLATE}</code>
              </div>
            </div>
            <CreationStepper current={3} campaignId={campaign.id} />
          </div>

          {/* the tactics this placement runs under */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1">
              Tactics<span className="text-navy-500"> *</span> <span className="font-normal text-slate-400">(the placement runs under each of them)</span>
            </span>
            <MultiSelectDropdown
              ariaLabel="Tactics"
              placeholder="Select the tactics…"
              options={tacticOptions.map(t => ({ id: t.id, label: tacticLabel(t), detail: tacticDetail(t) }))}
              value={tacticIds}
              onChange={setTacticIds}
              invalid={showErrors && chosen.length === 0}
            />
            <p className="text-2xs text-slate-500 mt-1">
              {lead
                ? `Only tactics on ${chOf(lead)} · ${pubOf(lead) || 'no publisher'} can share this placement.`
                : 'The placement takes its channel and site / publisher from the tactics, so they must share them.'}
            </p>
          </div>

          <ChildFormulaForm formula={PLACEMENT_FORMULA} values={fullValues} onChange={setField} showErrors={showErrors} restrict={restrict} />

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-slate-100">
            <p className="text-2xs text-slate-400 max-w-md">
              {existing ? 'Changes keep the same Placement ID.' : 'A Placement ID is generated when you create it.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              {existing && (
                <button
                  type="button"
                  onClick={() => setEditingId('')}
                  className="bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[13px] rounded-xl border border-slate-300 transition-colors h-9 px-4 whitespace-nowrap shadow-sm inline-flex items-center justify-center gap-1.5"
                >
                  Cancel
                </button>
              )}
              {!existing && mine.length > 0 && lead && (
                <button
                  type="button"
                  onClick={() => navigate(`/utm?tactic=${lead.id}`)}
                  className="bg-white hover:bg-navy-50 text-navy-700 font-semibold text-[13px] rounded-xl border border-navy-200 transition-colors flex items-center justify-center gap-2 h-9 px-4 whitespace-nowrap shadow-sm"
                >
                  Go to UTM generation
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              {/* channel and publisher come from the tactics, so they are not requested here */}
              <RequestValueButton formula={PLACEMENT_FORMULA} exclude={['channel', 'publisher']} />
              {(!existing || changed) && (
                <button
                  type="button"
                  onClick={save}
                  className="bg-navy-700 hover:bg-navy-800 text-white font-semibold text-[13px] rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm h-9 px-4 whitespace-nowrap"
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
