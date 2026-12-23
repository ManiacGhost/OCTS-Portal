import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Code, Copy, Check, Link2, Layers } from 'lucide-react';
import { usePersona } from '../../context/PersonaContext';
import { CAMPAIGN_FORMULA } from '../../data/taxonomyFormulas';
import { hasTactic, isApproved, tacticStatusOf, tacticCode, campaignIdOf, channelLabel } from '../../data/approvalStatus';
import { CreationStepper } from './CreationStepper';
import { Cm360SyncPanel } from './Cm360SyncPanel';
import { BrevoEmailPanel, isEmailTactic } from './BrevoEmailPanel';
import { usePlacementsAndCreatives, placementsOfTactic } from '../../data/placementCreativeStore';
import { CampaignTaxonomy } from '../../types';
import { utmParamsOf, trackingUrlOf } from '../../data/utm';

const Row: React.FC<{ label: string; children: React.ReactNode; mono?: boolean }> = ({ label, children, mono }) => (
  <div className="grid grid-cols-3 gap-3 py-2 border-b border-slate-100 last:border-0">
    <div className="text-xs text-slate-500">{label}</div>
    <div className={`col-span-2 text-xs text-slate-900 break-words ${mono ? 'font-mono' : 'font-medium'}`}>
      {children || <span className="text-slate-300">-</span>}
    </div>
  </div>
);

const tacticTitle = (t: CampaignTaxonomy): string =>
  `${tacticCode(t)}: ` + [
    [channelLabel(t) || 'Tactic', t.subChannel].filter(Boolean).join(' · '),
    t.tactic?.publisher || 'Publisher not set',
  ].join(' · ');

/**
 * Tactic-based UTM generator: pick a tactic, see its campaign and its own details, and build the
 * tracking link from the tactic.
 */
export const TaxonomyCodeGenerator: React.FC = () => {
  const { brands, campaigns, showToast } = usePersona();
  const { placements } = usePlacementsAndCreatives();
  const [searchParams, setSearchParams] = useSearchParams();
  // links from the campaign / tactic screens pass the tactic's record id
  const wantedId = searchParams.get('tactic') || searchParams.get('campaign') || '';

  const [tacticId, setTacticId] = useState('');
  const [copied, setCopied] = useState(false);

  const parentOf = (t: CampaignTaxonomy) => campaigns.find(c => c.id === (t.parentCampaignId ?? t.id)) || t;

  // tactics of approved campaigns (plus the one we were sent here with); tactics need no approval
  const tactics = useMemo(
    () =>
      campaigns.filter(
        t =>
          hasTactic(t) &&
          ((isApproved(tacticStatusOf(t)) && isApproved(parentOf(t).status)) || t.id === wantedId)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [campaigns, wantedId]
  );

  useEffect(() => {
    if (wantedId && tactics.some(t => t.id === wantedId)) setTacticId(wantedId);
  }, [wantedId, tactics]);

  /** Pick a tactic: kept in the address too, so a reload (or the step bar) comes back to it. */
  const chooseTactic = (id: string) => {
    setTacticId(id);
    setSearchParams(id ? { tactic: id } : {}, { replace: true });
  };
  const tactic = tactics.find(t => t.id === tacticId) || null;
  const campaign = tactic ? parentOf(tactic) : null;
  const brand = campaign ? brands.find(b => b.id === campaign.brandId) : undefined;

  // the parameters and the link are shared with the CM360 sync (data/utm.ts)
  const utmParams = useMemo(() => (tactic && campaign ? utmParamsOf(tactic, campaign) : []), [tactic, campaign]);
  const trackingUrl = useMemo(() => (tactic && campaign ? trackingUrlOf(tactic, campaign, brand?.code) : ''), [tactic, campaign, brand]);

  const copy = () => {
    navigator.clipboard?.writeText(trackingUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    showToast('Tracking URL copied', 'success');
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 space-y-5 shadow-sm text-slate-900">
      {/* same layout as the campaign, placement and tactic forms: heading, then the step bar across the width */}
      <div className="border-b border-slate-100 pb-5 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Code className="w-5 h-5 text-navy-600" />
            Tracking link
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">Pick a tactic and generate its tracking link.</p>
        </div>
        <CreationStepper current={4} campaignId={tactic ? tactic.id : undefined} />
      </div>

      {/* Tactic picker — the campaign it belongs to is shown on top once one is picked */}
      <div className="bg-navy-50/60 border border-navy-100 rounded-xl p-3 space-y-2">
        {campaign && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs bg-white border border-navy-200 rounded-lg px-3 py-2">
            <span className="text-xs text-slate-500">Campaign</span>
            <span className="font-bold text-slate-900">{campaign.campaignName}</span>
            <span className="font-mono text-2xs font-bold text-navy-700">{campaignIdOf(campaign)}</span>
          </div>
        )}
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Layers className="w-3.5 h-3.5" /> Tactic
        </label>
        <select
          id="utm-tactic"
          aria-label="Tactic"
          value={tacticId}
          onChange={e => chooseTactic(e.target.value)}
          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-[13px] text-slate-900 hover:border-slate-400"
        >
          <option value="">{tactics.length ? 'Select a tactic…' : 'No tactics yet'}</option>
          {tactics.map(t => (
            <option key={t.id} value={t.id}>
              {tacticTitle(t)} ({parentOf(t).campaignName})
            </option>
          ))}
        </select>
        {tactics.length === 0 && (
          <p className="text-2xs text-slate-500">
            No tactics yet. A tactic appears here once its campaign is approved and the tactic is saved.
          </p>
        )}
      </div>

      {tactic && campaign && (
        <>
          <div>
            <h4 className="text-xs font-semibold text-slate-900 mb-1">Campaign details</h4>
            <Row label="Product">{brand ? `${brand.name} (${brand.code})` : campaign.brandId}</Row>
            {CAMPAIGN_FORMULA.filter(f => f.source !== 'brand').map(f => (
              <Row key={f.key} label={f.label} mono>
                {campaign.formulaInputs?.[f.key]}
              </Row>
            ))}
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-900 mb-1">Tactic details</h4>
            <Row label="Tactic ID" mono>{tacticCode(tactic)}</Row>
            <Row label="Channel">{channelLabel(tactic)}</Row>
            <Row label="Sub-channel">{tactic.subChannel}</Row>
            <Row label="Publisher / Platform">{tactic.tactic?.publisher}</Row>
            <Row label="Placements" mono>{placementsOfTactic(placements, tactic).map(p => p.placementId).join(', ') || undefined}</Row>
            <Row label="Asset ID" mono>{tactic.assetId}</Row>
            <Row label="Landing page URL" mono>{tactic.tactic?.landingPageUrl}</Row>
            <Row label="Start – end">{tactic.tactic ? `${tactic.tactic.startDate} → ${tactic.tactic.endDate}` : ''}</Row>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-900 mb-1">UTM parameters</h4>
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left text-2xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-2">Parameter</th>
                    <th className="text-left text-2xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-2">Value</th>
                    <th className="text-left text-2xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-2">Taken from</th>
                  </tr>
                </thead>
                <tbody>
                  {utmParams.map(p => (
                    <tr key={p.name} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-1.5 text-xs font-mono font-bold text-navy-700">{p.name}</td>
                      <td className="px-3 py-1.5 text-xs font-mono text-slate-900 break-all">{p.value}</td>
                      <td className="px-3 py-1.5 text-xs text-slate-500">{p.from}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Link2 className="w-3.5 h-3.5" /> Tracking URL
              </span>
              <button
                type="button"
                onClick={copy}
                className="text-xs text-navy-800 hover:text-navy-900 flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg border border-slate-200 font-bold shadow-sm"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <div className="font-mono text-xs text-slate-800 bg-white p-3 rounded-lg border border-slate-200 break-all font-medium shadow-sm">
              {trackingUrl}
            </div>
          </div>

          {/* send the campaign (and this tactic) to CM360 through its API */}
          <Cm360SyncPanel campaign={campaign} />

          {/* email tactics: send the email through Brevo and read its results back */}
          {isEmailTactic(channelLabel(tactic)) && <BrevoEmailPanel key={tactic.id} tactic={tactic} campaign={campaign} trackingUrl={trackingUrl} />}
        </>
      )}
    </div>
  );
};
