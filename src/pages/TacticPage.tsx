import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Layers, Link2, Send, Plus, LayoutGrid } from 'lucide-react';
import { MultiSelectDropdown } from '../components/common/MultiSelectDropdown';
import { ApprovedCampaignPicker } from '../components/common/ApprovedCampaignPicker';
import { usePlacementsAndCreatives, rootCampaignId } from '../data/placementCreativeStore';
import { usePersona } from '../context/PersonaContext';
import { CreationStepper } from '../components/common/CreationStepper';
import { useDictValues, channelTypeOf, channelFromType } from '../data/kiteDictionary';
import { hasTactic, isApproved, tacticStatusOf, tacticCode, campaignIdOf, campaignDates } from '../data/approvalStatus';
import { StatusFlags } from '../components/common/StatusFlags';
import type { MediaChannelType } from '../types';
import { publishersFor, subChannelsFor } from '../data/channelPublishers';

const CHANNEL_ID: Record<MediaChannelType, string> = {
  Digital: 'chan-digital',
  Social: 'chan-social',
  Search: 'chan-search',
  Email: 'chan-email',
  IVA: 'chan-iva',
  Website: 'chan-website',
};

const FIELD_CLS =
  'w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-500 font-medium';

/** Dropdown options: the dictionary's values, plus a value an older tactic already holds so it isn't lost. */
const withCurrent = (list: string[], current: string) => (current && !list.includes(current) ? [...list, current] : list);

/** A fresh form for every campaign / tactic (switching the campaign in the dropdown keeps this page mounted). */
export const TacticPage: React.FC = () => {
  const { id = '' } = useParams();
  const [sp] = useSearchParams();
  return <TacticForm key={`${id}|${sp.get('new') || ''}`} />;
};

const TacticForm: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { campaigns, isLoading, saveTactic, showToast, brands } = usePersona();
  const campaign = campaigns.find(c => c.id === id);
  const [searchParams] = useSearchParams();
  // "Add tactic" on a campaign that already has one: build a new tactic instead of editing the first
  const isNew = searchParams.get('new') === '1' && !!campaign && hasTactic(campaign);
  // once a new tactic is saved, everything after (submit, UTM) acts on that record
  const newId = useRef<string | null>(null);
  const targetId = () => newId.current ?? campaign!.id;

  // every field here except placement, landing page and dates is a dropdown fed by the dictionary
  const channels = useDictValues('chnl');
  const subChannels = useDictValues('sub_chnl');
  const publishers = useDictValues('src');

  const [channel, setChannel] = useState('');
  // the portal's own channel category follows the dictionary channel
  const channelType: MediaChannelType = channelTypeOf(channel);
  const [subChannel, setSubChannel] = useState('');
  const [publisher, setPublisher] = useState('');
  // the client's channel / sub-channel / publisher mapping: only the sub-channels of the chosen channel, then
  // only the publishers of the chosen sub-channel, are offered
  const subsForChannel = useMemo(() => subChannelsFor(channel, subChannels), [channel, subChannels]);
  const needsSub = !subsForChannel.mapped || subsForChannel.available.length > 0;
  const forChannel = useMemo(() => publishersFor(channel, subChannel, publishers), [channel, subChannel, publishers]);
  /** Keep the sub-channel and publisher valid; an owned / field channel's publisher is filled in (or a lone one). */
  const settle = (ch: string, sub: string) => {
    const subs = subChannelsFor(ch, subChannels);
    const nextSub = sub && subs.mapped && !subs.available.includes(sub) ? '' : !sub && subs.available.length === 1 ? subs.available[0] : sub;
    setSubChannel(nextSub);
    const pubs = publishersFor(ch, nextSub, publishers);
    setPublisher(cur => (pubs.auto || (nextSub && pubs.available.length === 1) ? pubs.available[0] : cur && pubs.mapped && !pubs.available.includes(cur) ? '' : cur));
  };
  const chooseChannel = (next: string) => {
    setChannel(next);
    settle(next, subChannel);
  };
  // with a placement picked, its publisher stays: only the sub-channel changes
  const chooseSubChannel = (next: string) => (chosenPlacement ? setSubChannel(next) : settle(channel, next));
  // placements are made in the campaign flow (one per campaign): the tactic picks one, and the placement's details
  // fill the tactic. Creatives are made on their own; any of them can be added (they carry the asset ID).
  const { placements: allPlacements, creatives: allCreatives } = usePlacementsAndCreatives();
  const ownPlacements = useMemo(
    () => (campaign ? allPlacements.filter(p => p.campaignId === rootCampaignId(campaign)) : []),
    [allPlacements, campaign]
  );
  // a campaign with a single placement has it picked for a new tactic
  const ownPlacement = ownPlacements.length === 1 ? ownPlacements[0] : undefined;
  // the campaign's own placements first, then every other one
  const placementOptions = useMemo(
    () => [...ownPlacements, ...allPlacements.filter(p => !ownPlacements.includes(p))],
    [allPlacements, ownPlacements]
  );
  const [placementId, setPlacementId] = useState('');
  const chosenPlacement = allPlacements.find(p => p.id === placementId);
  const placement = chosenPlacement?.name || '';
  const creativeOptions = allCreatives;
  /** Fill the tactic from a placement: its channel, its publisher, and the sub-channel when the channel has one only. */
  /** The sub-channels of a channel that a publisher delivers (all of the channel's when no publisher is given). */
  const subsDeliveredBy = (ch: string, pub: string) => {
    const all = subChannelsFor(ch, subChannels).available;
    return pub ? all.filter(sb => publishersFor(ch, sb, publishers).available.includes(pub)) : all;
  };
  /** Fill the tactic from a placement: its channel and publisher (which the placement fixes), and the sub-channel
   *  when only one sub-channel of that channel is delivered by that publisher. */
  const fillFromPlacement = (pl: { fields: Record<string, string> }) => {
    const ch = pl.fields.channel || '';
    const pub = pl.fields.publisher || '';
    const subs = subsDeliveredBy(ch, pub);
    setChannel(ch);
    setPublisher(pub);
    setSubChannel(cur => (subs.includes(cur) ? cur : subs.length === 1 ? subs[0] : ''));
  };
  const choosePlacement = (pid: string) => {
    setPlacementId(pid);
    const pl = allPlacements.find(p => p.id === pid);
    if (pl) fillFromPlacement(pl);
  };
  // channel and publisher come from the placement (shown locked); the sub-channels on offer are those its publisher delivers
  const fromPlacement = !!chosenPlacement;
  const subOptions = chosenPlacement ? subsDeliveredBy(channel, chosenPlacement.fields.publisher || '') : subsForChannel.available;
  const [creativeIds, setCreativeIds] = useState<string[]>([]);
  // the asset ID comes from the creatives (the first one selected); older tactics keep the one they were saved with
  const creativeAsset = creativeIds.map(cid => allCreatives.find(c => c.id === cid)?.fields.assetId).find(Boolean) || '';
  const assetId = creativeAsset || (campaign && !isNew ? campaign.assetId || '' : '');
  const [targetAudience, setTargetAudience] = useState('');
  const [landingPageUrl, setLandingPageUrl] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // which action is waiting on the 'submit changes to an approved tactic?' pop-up

  // what is being filled in is kept while the user goes off to create a placement or creative
  const draftKey = `tagging360.tacticDraft.${id}${isNew ? '.new' : ''}`;
  const saveDraft = () => {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ channel, subChannel, publisher, landingPageUrl, startDate, endDate, placementId, creativeIds }));
    } catch {
      /* storage unavailable: the form starts over */
    }
  };
  const goCreatePlacement = () => {
    saveDraft();
    navigate(`/campaigns/${campaign ? rootCampaignId(campaign) : id}/placement?tactic=${id}${isNew ? '&new=1' : ''}`);
  };
  const goCreateCreative = () => {
    saveDraft();
    navigate(`/creatives?return=${encodeURIComponent(`/campaigns/${id}/tactic${isNew ? '?new=1' : ''}`)}`);
  };

  const draftRef = useRef<Record<string, any> | null | undefined>(undefined);
  // Fill from the saved tactic (editing) or sensible defaults from the campaign (first time).
  useEffect(() => {
    if (!campaign || loaded) return;
    setLoaded(true);
    const t = isNew ? undefined : campaign.tactic;
    if (!isNew) {
      setChannel(campaign.tactic?.channel || channelFromType(campaign.channelType));
      setSubChannel(campaign.subChannel || '');
    }
    const cd = campaignDates(campaign);
    setStartDate(t?.startDate || cd.start);
    setEndDate(t?.endDate || cd.end);
    // the audience belongs to the campaign; the tactic just carries it along
    setTargetAudience(campaign.formulaInputs?.audience || t?.targetAudience || campaign.targetAudience || '');
    setPublisher(t?.publisher || '');
    setLandingPageUrl(t?.landingPageUrl || campaign.contentAssetUrl || '');
    setPlacementId(t?.placementId || '');
    setCreativeIds(t?.creativeIds || []);
    // back from creating a placement / creative: restore what was being filled in, then pick the new one
    // read once (the effect can run twice in development), then applied on every run
    if (draftRef.current === undefined) {
      try {
        const raw = sessionStorage.getItem(draftKey);
        draftRef.current = raw ? JSON.parse(raw) : null;
        sessionStorage.removeItem(draftKey);
      } catch {
        draftRef.current = null;
      }
    }
    {
      const d = draftRef.current;
      if (d) {
        setChannel(d.channel || '');
        setSubChannel(d.subChannel || '');
        setPublisher(d.publisher || '');
        setLandingPageUrl(d.landingPageUrl || '');
        if (d.startDate) setStartDate(d.startDate);
        if (d.endDate) setEndDate(d.endDate);
        setPlacementId(d.placementId || '');
        setCreativeIds(Array.isArray(d.creativeIds) ? d.creativeIds : []);
      }
    }
    // a new tactic (or one back from creating the campaign's placement) starts from the campaign's own placement
    const d = draftRef.current;
    if (ownPlacement && ((!t && !d) || (d && !d.placementId))) {
      setPlacementId(ownPlacement.id);
      fillFromPlacement(ownPlacement);
    }
    // back from creating a placement for this tactic: use it
    const qp = searchParams.get('placement');
    const qpl = qp ? allPlacements.find(p => p.id === qp) : undefined;
    if (qpl) {
      setPlacementId(qpl.id);
      fillFromPlacement(qpl);
    }
    const qc = searchParams.get('creative');
    if (qc) setCreativeIds(ids => (ids.includes(qc) ? ids : [...ids, qc]));
  }, [campaign, loaded]);

  const problems = useMemo(() => {
    const p: Record<string, string> = {};
    if (!channel) p.channel = 'Choose the channel.';
    if (!subChannel && needsSub) p.subChannel = 'Choose the sub-channel.';
    else if (subChannel && channel && subsForChannel.mapped && !subOptions.includes(subChannel))
      p.subChannel = chosenPlacement
        ? `${chosenPlacement.fields.publisher} does not deliver ${subChannel} on ${channel}. Pick one of the sub-channels listed.`
        : `${subChannel} is not a sub-channel of ${channel}. Pick one of its sub-channels.`;
    if (!publisher.trim()) p.publisher = channel && forChannel.mapped && forChannel.available.length === 0 ? `No publisher is set up for ${channel} yet.` : 'Choose the publisher or platform.';
    else if (channel && forChannel.mapped && !forChannel.available.includes(publisher)) p.publisher = `${publisher} does not deliver ${subChannel || channel}. Pick one of its publishers.`;
    if (!chosenPlacement) p.placement = allPlacements.length ? 'Choose the placement.' : 'No placements yet. Create the campaign\'s placement first.';
    if (!/^https?:\/\/\S+\.\S+/i.test(landingPageUrl.trim())) p.landingPageUrl = 'Enter a full URL, starting with https://';
    if (!startDate) p.startDate = 'Pick a start date.';
    if (!endDate) p.endDate = 'Pick an end date.';
    else if (startDate && endDate < startDate) p.endDate = 'The end date is before the start date.';
    return p;
  }, [channel, subChannel, publisher, placement, targetAudience, assetId, landingPageUrl, startDate, endDate, forChannel, subsForChannel, needsSub, chosenPlacement, allPlacements, subOptions]);

  if (isLoading) return <div className="p-10 text-center text-sm text-slate-400">Loading…</div>;
  if (!campaign) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
        <p className="text-sm text-slate-600">That campaign could not be found.</p>
        <button
          type="button"
          onClick={() => navigate('/overview')}
          className="text-xs font-bold text-navy-700 underline underline-offset-2"
        >
          Back to the campaign listing
        </button>
      </div>
    );
  }

  // tactics can only be created for an approved campaign (an existing tactic can still be edited)
  if (!isApproved(campaign.status) && !hasTactic(campaign)) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
        <p className="text-sm text-slate-600">
          This campaign is yet to be approved. Tactics can be added once the marketer approves it.
        </p>
        <button
          type="button"
          onClick={() => navigate('/overview')}
          className="text-xs font-bold text-navy-700 underline underline-offset-2"
        >
          Back to the campaign listing
        </button>
      </div>
    );
  }

  const brand = brands.find(b => b.id === campaign.brandId);
  const tStatus = isNew && !newId.current ? undefined : tacticStatusOf(campaign);

  // Has anything in the tactic changed since it was last saved?
  const saved = isNew && !newId.current ? undefined : campaign.tactic;
  const changed =
    !saved ||
    channel !== (saved.channel ?? channelFromType(campaign.channelType)) ||
    subChannel !== (campaign.subChannel || '') ||
    publisher.trim() !== saved.publisher ||
    placementId !== (saved.placementId || '') ||
    creativeIds.join('|') !== (saved.creativeIds || []).join('|') ||
    targetAudience !== saved.targetAudience ||
    landingPageUrl.trim() !== saved.landingPageUrl ||
    startDate !== saved.startDate ||
    endDate !== saved.endDate;
  const tacticApproved = isApproved(tStatus);

  const persist = async (resubmit = false): Promise<boolean> => {
    if (Object.keys(problems).length) {
      setShowErrors(true);
      showToast('Please complete the highlighted tactic fields.', 'error');
      return false;
    }
    const result = await saveTactic(targetId(), {
      resubmit,
      asNew: isNew && !newId.current,
      channelId: CHANNEL_ID[channelType],
      channelType,
      subChannel,
      assetId,
      tactic: {
        channel,
        publisher: publisher.trim(),
        placement,
        placementId,
        creativeIds,
        targetAudience,
        landingPageUrl: landingPageUrl.trim(),
        startDate,
        endDate,
      },
    });
    if (result) newId.current = result.id;
    return !!result;
  };

  const goUtm = () => navigate(`/utm?tactic=${targetId()}`);
  /** Another campaign picked in the dropdown: open a tactic form for it (a new tactic when it already has one). */
  const openCampaign = (cid: string) => {
    if (!cid || cid === rootCampaignId(campaign)) return;
    const c = campaigns.find(x => x.id === cid);
    navigate(`/campaigns/${cid}/tactic${c && hasTactic(c) ? '?new=1' : ''}`);
  };

  /** Run an action, asking first when it would change an approved tactic. */
  const guard = (action: 'utm' | 'submit') => {
    if (Object.keys(problems).length) {
      setShowErrors(true);
      showToast('Please complete the highlighted tactic fields.', 'error');
      return;
    }
    if (tacticApproved && !changed) {
      showToast('No changes to the tactic.', 'info');
      if (action === 'utm') goUtm();
      else navigate('/overview');
      return;
    }
    run(action);
  };

  // tactics need no approval: saving is all there is
  const run = async (action: 'utm' | 'submit') => {
    setBusy(true);
    try {
      if (!(await persist())) return;
      showToast('Tactic saved.', 'success');
      if (action === 'utm') goUtm();
      else navigate('/overview');
    } finally {
      setBusy(false);
    }
  };

  const fieldErr = (k: string) => (showErrors && problems[k] ? 'border-red-400 ring-1 ring-red-100' : '');
  const errMsg = (k: string) =>
    showErrors && problems[k] ? <p className="text-[11px] font-bold text-red-600 mt-1">{problems[k]}</p> : null;
  const req = <span className="text-navy-500"> *</span>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
            <Layers />
            Tactic Creation
          </h1>
          <p className="text-sm text-slate-500 mt-0.5 truncate">
            {brand?.name.split(/[ (]/)[0]} &middot; {campaign.campaignName}
          </p>
          {hasTactic(campaign) && !isNew && (
            <p className="text-[11px] font-mono font-bold text-navy-700 mt-0.5">Campaign ID: {campaignIdOf(campaign)} · Tactic ID: {tacticCode(campaign)}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => navigate('/overview')}
          className="shrink-0 flex items-center gap-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2 hover:border-navy-300 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Campaign listing
        </button>
      </div>

      {/* the campaign stays switchable here, as on Tactic Creation */}
      <ApprovedCampaignPicker value={rootCampaignId(campaign)} onChange={openCampaign} />

      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-sm">
        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">Status</span>
        <StatusFlags campaign={campaign} />
        <span className="text-[11px] text-slate-500">Tactics need no approval: a saved tactic is ready for UTMs.</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 space-y-6 shadow-sm text-slate-900">
        <div className="border-b border-slate-100 pb-5 space-y-4">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Layers className="w-5 h-5 text-navy-600" />
              Tactic details
            </h3>
            <code className="block mt-1 text-[11px] font-mono text-slate-500 break-all">{campaign.taxonomyString}</code>
          </div>
          <CreationStepper current={3} campaignId={campaign.id} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="t-placement" className="block text-xs font-bold text-slate-700">
                Placement{req} <span className="font-normal text-slate-400">(its details fill in the tactic)</span>
              </label>
              <button type="button" onClick={goCreatePlacement} className="inline-flex items-center gap-1 text-[11px] font-bold text-navy-600 hover:text-navy-800">
                <LayoutGrid className="w-3 h-3" /> {ownPlacements.length ? 'Create another placement' : 'Create this campaign\'s placement'}
              </button>
            </div>
            <select
              id="t-placement"
              value={placementId}
              onChange={e => choosePlacement(e.target.value)}
              className={`${FIELD_CLS} ${fieldErr('placement')}`}
            >
              <option value="">{placementOptions.length ? 'Select…' : 'No placements yet'}</option>
              {placementOptions.map(p => (
                <option key={p.id} value={p.id}>
                  {p.placementId} · {p.fields.channel} · {p.fields.publisher}
                  {!ownPlacements.includes(p) && ` (${campaigns.find(c => c.id === p.campaignId)?.campaignName || 'another campaign'})`}
                </option>
              ))}
            </select>
            {chosenPlacement && <code className="block mt-1 text-[10px] font-mono text-slate-500 break-all">{chosenPlacement.name}</code>}
            {!chosenPlacement && saved?.placement && (
              <p className="text-[11px] text-amber-700 mt-1">Saved before placements existed: “{saved.placement}”.</p>
            )}
            {errMsg('placement')}
          </div>

          <div>
            <label htmlFor="t-channel" className="block text-xs font-bold text-slate-700 mb-1">Channel{req}</label>
            <select
              id="t-channel"
              value={channel}
              onChange={e => chooseChannel(e.target.value)}
              disabled={fromPlacement}
              className={`${FIELD_CLS} ${fieldErr('channel')} disabled:bg-slate-50 disabled:text-slate-600`}
            >
              <option value="">Select…</option>
              {withCurrent(channels, channel).map(v => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            {fromPlacement && <p className="text-[11px] text-slate-500 mt-1">From the placement.</p>}
            {errMsg('channel')}
          </div>

          <div>
            <label htmlFor="t-subchannel" className="block text-xs font-bold text-slate-700 mb-1">Sub-channel{needsSub && req}</label>
            <select
              id="t-subchannel"
              value={subChannel}
              onChange={e => chooseSubChannel(e.target.value)}
              disabled={!channel || !needsSub}
              className={`${FIELD_CLS} ${fieldErr('subChannel')} disabled:bg-slate-50 disabled:text-slate-400`}
            >
              <option value="">{!channel ? 'Choose the channel first' : needsSub ? 'Select…' : `No sub-channel for ${channel}`}</option>
              {withCurrent(subsForChannel.mapped ? subOptions : subChannels, subChannel).map(v => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            {errMsg('subChannel')}
          </div>

          <div>
            <label htmlFor="t-publisher" className="block text-xs font-bold text-slate-700 mb-1">Publisher / Platform{req}</label>
            <select
              id="t-publisher"
              value={publisher}
              onChange={e => setPublisher(e.target.value)}
              disabled={!channel || forChannel.auto || fromPlacement}
              className={`${FIELD_CLS} ${fieldErr('publisher')} disabled:bg-slate-50 disabled:text-slate-600`}
            >
              <option value="">{channel ? 'Select…' : 'Choose the channel first'}</option>
              {withCurrent(forChannel.mapped ? forChannel.available : publishers, publisher).map(v => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            {fromPlacement ? (
              <p className="text-[11px] text-slate-500 mt-1">From the placement.</p>
            ) : (
              channel && forChannel.auto && <p className="text-[11px] text-slate-500 mt-1">Set by the channel ({forChannel.channelType.toLowerCase()}).</p>
            )}
            {channel && !forChannel.mapped && (
              <p className="text-[11px] text-amber-700 mt-1">No publishers are mapped to {channel} yet.</p>
            )}
            {errMsg('publisher')}
          </div>

          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <span className="block text-xs font-bold text-slate-700">
                Creatives <span className="font-normal text-slate-400">(select as many as you need)</span>
              </span>
              <button type="button" onClick={goCreateCreative} className="inline-flex items-center gap-1 text-[11px] font-bold text-navy-600 hover:text-navy-800">
                <Plus className="w-3 h-3" /> Create creative
              </button>
            </div>
            {creativeOptions.length === 0 ? (
              <div className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl px-3.5 py-3">
                No creatives yet. Create one, then select it here.
              </div>
            ) : (
              <MultiSelectDropdown
                ariaLabel="Creatives"
                placeholder="Select creatives…"
                options={creativeOptions.map(c => ({ id: c.id, label: c.creativeId, detail: c.name }))}
                value={creativeIds}
                onChange={setCreativeIds}
              />
            )}
            {assetId && (
              <p className="text-[11px] text-slate-500 mt-1">
                Asset ID: <span className="font-mono font-semibold text-slate-700">{assetId}</span>{creativeAsset ? ' (from the first creative)' : ''}
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="t-url" className="block text-xs font-bold text-slate-700 mb-1">Landing page URL{req}</label>
            <input
              id="t-url"
              type="url"
              value={landingPageUrl}
              onChange={e => setLandingPageUrl(e.target.value)}
              placeholder="https://www.yescarta.com/…"
              className={`${FIELD_CLS} ${fieldErr('landingPageUrl')}`}
            />
            {errMsg('landingPageUrl')}
          </div>

          <div>
            <label htmlFor="t-start" className="block text-xs font-bold text-slate-700 mb-1">Start date{req}</label>
            <input
              id="t-start"
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={e => setStartDate(e.target.value)}
              className={`${FIELD_CLS} ${fieldErr('startDate')}`}
            />
            {errMsg('startDate')}
          </div>
          <div>
            <label htmlFor="t-end" className="block text-xs font-bold text-slate-700 mb-1">End date{req}</label>
            <input
              id="t-end"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={e => setEndDate(e.target.value)}
              className={`${FIELD_CLS} ${fieldErr('endDate')}`}
            />
            {errMsg('endDate')}
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-slate-100">
          <p className="text-[11px] text-slate-400 max-w-sm">
            Tactics and UTMs need no approval: save the tactic, then generate its UTMs now or later.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => guard('utm')}
              disabled={busy}
              className="bg-white hover:bg-navy-50 disabled:opacity-60 text-navy-700 font-bold text-xs px-5 py-2.5 rounded-xl border border-navy-200 transition flex items-center justify-center gap-2"
            >
              <Link2 className="w-4 h-4" />
              Save &amp; go to UTM Generator
            </button>
            <button
              type="button"
              onClick={() => guard('submit')}
              disabled={busy}
              className="bg-navy-600 hover:bg-navy-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs px-6 py-2.5 rounded-xl transition flex items-center justify-center gap-2 shadow-sm"
            >
              <Send className="w-4 h-4" />
              {tacticApproved ? 'Save changes' : 'Save tactic'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
