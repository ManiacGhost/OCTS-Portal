import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Users, Send, Loader2, CheckCircle2, AlertTriangle, RefreshCw, Eye, FlaskConical, ExternalLink, RotateCcw, Image, Pencil } from 'lucide-react';
import { CampaignTaxonomy } from '../../types';
import { campaignIdOf, tacticCode } from '../../data/approvalStatus';
import { usePlacementsAndCreatives, Creative } from '../../data/placementCreativeStore';
import {
  brevoApi,
  BrevoAccount,
  BrevoSender,
  BrevoEmailRecord,
  emailHtmlForAsset,
  useBrevoEmails,
  saveBrevoEmail,
  loadBrevoSettings,
  saveBrevoSettings,
} from '../../services/brevo/client';
import { AudienceLine } from './EmailAudiencePicker';
import { audienceById } from '../../data/emailAudiences';
import { EmailAssetCard } from './EmailAssetCard';
import { useEmailAsset } from '../../services/assets/emailAssets';
import { usePersona } from '../../context/PersonaContext';

export { isEmailTactic } from '../../services/brevo/client';

const input = 'w-full bg-white border border-slate-300 hover:border-slate-400 rounded-xl px-3 py-2 text-[13px] text-slate-900 transition-colors';
const label = 'block text-2xs font-bold text-slate-600 mb-1';
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

const STATUS_TEXT: Record<string, string> = {
  draft: 'Draft in Brevo',
  queued: 'Scheduled',
  in_process: 'Sending',
  sent: 'Sent',
  suspended: 'Suspended by Brevo',
  archive: 'Archived',
};

/** "Queued" with a send time still ahead is a scheduled email; otherwise Brevo is about to send it (Send now). */
const isScheduled = (rec: BrevoEmailRecord) => rec.status === 'queued' && !!rec.scheduledAt && new Date(rec.scheduledAt).getTime() > Date.now() + 60_000;
/** Sending normally takes under two minutes; after five, Brevo is holding it (often a content review). */
const isHeld = (rec: BrevoEmailRecord) =>
  (rec.status === 'in_process' || (rec.status === 'queued' && !isScheduled(rec))) && Date.now() - new Date(rec.sendRequestedAt || rec.createdAt).getTime() > 5 * 60_000;
const statusText = (rec: BrevoEmailRecord) =>
  isHeld(rec)
    ? 'Still processing at Brevo'
    : isScheduled(rec)
    ? `Scheduled for ${new Date(rec.scheduledAt!).toLocaleString()}`
    : rec.status === 'queued'
      ? 'Queued for sending'
      : STATUS_TEXT[rec.status] || rec.status;

/** The creative (and its asset ID) an email is built from, as shown in the testing window. */
const CreativeCard: React.FC<{ creativeId: string; name?: string; assetId: string }> = ({ creativeId, name, assetId }) => (
  <div className="flex items-start gap-2.5 bg-white border border-slate-200 rounded-lg px-3 py-2">
    <Image className="w-4 h-4 text-navy-600 mt-0.5 shrink-0" />
    <div className="min-w-0 text-2xs">
      <div>
        <span className="font-mono font-bold text-navy-700">{creativeId}</span>
        <span className="text-slate-400"> · </span>
        <span className="text-slate-500">Asset ID </span>
        <span className="font-mono font-bold text-slate-900">{assetId || 'not set'}</span>
      </div>
      {name && <div className="text-slate-500 break-all">{name}</div>}
    </div>
  </div>
);

/**
 * "Send with Brevo" (UTM Generator, email tactics). Everything comes from the tactic: the audience is the Brevo list
 * picked on the tactic, the email is built from one of the tactic's creatives (its asset ID goes in the footer and in
 * the testing window), and the button uses the tactic's tracking URL. Create it in Brevo, send a test, send it, and
 * read its numbers back from Brevo.
 */
export const BrevoEmailPanel: React.FC<{ tactic: CampaignTaxonomy; campaign: CampaignTaxonomy; trackingUrl: string }> = ({ tactic, campaign, trackingUrl }) => {
  const { showToast } = usePersona();
  const records = useBrevoEmails();
  const rec: BrevoEmailRecord | undefined = records[tactic.id];
  const tacticEditUrl = `/campaigns/${tactic.id}/tactic`;

  // ---------------------------------------------------------------- from the tactic
  const audience = tactic.tactic?.emailAudience;
  const audienceInfo = audienceById(audience?.audienceId);
  const { creatives } = usePlacementsAndCreatives();
  const linked: Creative[] = useMemo(
    () => (tactic.tactic?.creativeIds || []).map(id => creatives.find(c => c.id === id)).filter((c): c is Creative => !!c),
    [tactic, creatives]
  );
  const [creativeRecId, setCreativeRecId] = useState('');
  useEffect(() => {
    if (!linked.some(c => c.id === creativeRecId)) setCreativeRecId(linked[0]?.id || '');
  }, [linked, creativeRecId]);
  const creative = linked.find(c => c.id === creativeRecId);
  const assetId = creative?.fields.assetId || '';
  // the email's content is the asset's, looked up by the creative's asset ID
  const asset = useEmailAsset(assetId || undefined);
  const sentAsset = useEmailAsset(rec?.assetId || undefined);

  // ---------------------------------------------------------------- what Brevo has
  const [account, setAccount] = useState<BrevoAccount | null>(null);
  const [senders, setSenders] = useState<BrevoSender[]>([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadBrevo = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [a, s] = await Promise.all([brevoApi.account(), brevoApi.senders()]);
      setAccount(a);
      setSenders(s.filter(x => x.active));
    } catch (e: any) {
      setLoadError(e.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadBrevo();
  }, []);

  // ---------------------------------------------------------------- the email being written
  const saved = useMemo(loadBrevoSettings, []);
  const [senderId, setSenderId] = useState(saved.senderId);
  const [address, setAddress] = useState(saved.address);
  const [consent, setConsent] = useState(false);
  const [when, setWhen] = useState<'draft' | 'schedule'>('draft');
  const [scheduledAt, setScheduledAt] = useState('');
  const [showHtml, setShowHtml] = useState(false);

  const [busy, setBusy] = useState<'' | 'create' | 'test' | 'send' | 'stats'>('');
  const [confirmSend, setConfirmSend] = useState(false);
  const [testEmail, setTestEmail] = useState(saved.testEmail);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!senders.some(s => String(s.id) === senderId) && senders.length) setSenderId(String(senders[0].id));
  }, [senders, senderId]);

  const subject = asset?.subject || '';
  const html = useMemo(
    () =>
      asset
        ? emailHtmlForAsset(asset, { buttonUrl: trackingUrl, address })
        : '',
    [asset, trackingUrl, address]
  );
  // what goes to Brevo: the same email, minus an image on a local address (see localImages)
  const sendHtml = useMemo(() => (asset ? emailHtmlForAsset(asset, { buttonUrl: trackingUrl, address, forSending: true }) : ''), [asset, trackingUrl, address]);
  // the asset carries the sender's postal address: fill it in when the field is still empty
  useEffect(() => {
    if (asset?.postalAddress && !address.trim()) setAddress(asset.postalAddress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset]);
  // email clients fetch images from the internet: a localhost image shows here but not in a real inbox
  const localImages = !!asset?.heroImage && !/^https?:/i.test(asset.heroImage) && /^(localhost|127\.)/.test(window.location.hostname);

  const missing = [
    (!audience || !audienceInfo) && 'the email audience (on the tactic)',
    !creative && 'a creative (on the tactic)',
    creative && !assetId && 'the creative\'s asset ID',
    assetId && asset === null && 'email content for the asset (asset library)',
    !senderId && 'a sender',
    !address.trim() && 'the postal address',
    !consent && 'the consent confirmation',
    when === 'schedule' && !scheduledAt && 'a send time',
  ].filter(Boolean) as string[];

  // ---------------------------------------------------------------- actions
  const refresh = async (id = rec?.brevoCampaignId, base = rec) => {
    if (!id || !base) return;
    setBusy('stats');
    try {
      const r = await brevoApi.report(id);
      saveBrevoEmail(tactic.id, { ...base, status: r.status, scheduledAt: r.scheduledAt, sentAt: r.sentDate, stats: r.stats, statsAt: new Date().toISOString() });
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setBusy('');
    }
  };
  // numbers are read from Brevo when the panel opens
  // while Brevo is sending, check again every 10 seconds; after 5 minutes every minute, for up to an hour
  const sending = !!rec && (rec.status === 'in_process' || (rec.status === 'queued' && !isScheduled(rec)));
  const held = !!rec && isHeld(rec);
  useEffect(() => {
    if (!sending) return;
    const started = Date.now();
    const t = setInterval(() => {
      if (Date.now() - started > 60 * 60_000) return clearInterval(t);
      refresh();
    }, held ? 60_000 : 10_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sending, held, rec?.brevoCampaignId]);

  useEffect(() => {
    if (rec && rec.status !== 'draft') refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tactic.id]);

  const create = async () => {
    if (missing.length || !audience || !creative || !asset) return;
    setBusy('create');
    setActionError('');
    saveBrevoSettings({ senderId, address, testEmail });
    try {
      const { id, brevoListId, contacts } = await brevoApi.createCampaign({
        name: `${campaignIdOf(campaign)} | ${tacticCode(tactic)} | ${creative.creativeId} | ${subject.trim()}`,
        subject: subject.trim(),
        previewText: asset?.previewText?.trim() || undefined,
        senderId: Number(senderId),
        audience: { id: audienceInfo!.id, name: audienceInfo!.name, emails: audienceInfo!.emails },
        htmlContent: sendHtml,
        scheduledAt: when === 'schedule' ? new Date(scheduledAt).toISOString() : undefined,
      });
      saveBrevoEmail(tactic.id, {
        brevoCampaignId: id,
        audienceId: audience.audienceId,
        listName: audience.name,
        listId: brevoListId,
        audienceSize: contacts,
        subject: subject.trim(),
        creativeId: creative.creativeId,
        assetId,
        createdAt: new Date().toISOString(),
        status: when === 'schedule' ? 'queued' : 'draft',
        scheduledAt: when === 'schedule' ? new Date(scheduledAt).toISOString() : null,
      });
      showToast(when === 'schedule' ? 'Email scheduled in Brevo' : 'Email created in Brevo', 'success');
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setBusy('');
    }
  };

  const sendTest = async () => {
    if (!rec) return;
    setBusy('test');
    setActionError('');
    saveBrevoSettings({ senderId, address, testEmail });
    try {
      await brevoApi.sendTest(rec.brevoCampaignId, [testEmail.trim()]);
      showToast(`Test sent to ${testEmail.trim()}`, 'success');
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setBusy('');
    }
  };

  const sendNow = async () => {
    if (!rec) return;
    setBusy('send');
    setActionError('');
    setConfirmSend(false);
    try {
      await brevoApi.sendNow(rec.brevoCampaignId);
      const next = { ...rec, status: 'in_process', sendRequestedAt: new Date().toISOString() };
      saveBrevoEmail(tactic.id, next);
      showToast('Sending with Brevo', 'success');
      setTimeout(() => refresh(rec.brevoCampaignId, next), 4000);
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setBusy('');
    }
  };

  // ---------------------------------------------------------------- layout
  return (
    <div className="border border-navy-200 bg-navy-50/40 rounded-xl p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-2xs font-semibold text-navy-800 uppercase tracking-wider">
            <Mail className="w-3.5 h-3.5" /> Send with Brevo
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Built from this tactic: its email audience, its creative (asset ID) and its tracking URL, so every click shows up under its UTMs.
          </p>
        </div>
        <div className="text-2xs text-right shrink-0">
          {loading ? (
            <span className="inline-flex items-center gap-1 text-slate-500">
              <Loader2 className="w-3 h-3 animate-spin" /> Connecting to Brevo…
            </span>
          ) : account ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Connected{account.company ? `: ${account.company}` : ''}
              {account.plan && <span className="font-normal text-slate-500"> ({account.plan} plan{account.credits != null ? `, ${account.credits} credits` : ''})</span>}
            </span>
          ) : null}
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <div className="flex-1">{loadError}</div>
          <button type="button" onClick={loadBrevo} className="font-bold underline shrink-0">
            Try again
          </button>
        </div>
      )}

      {/* ---------------- already created in Brevo: the testing window, send, numbers */}
      {rec && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs">
              <span className="font-bold text-slate-900">{rec.subject}</span>
              <span className="text-slate-500">
                {' '}
                · to <span className="font-semibold text-slate-700">{rec.listName}</span> ({rec.audienceSize} contact{rec.audienceSize === 1 ? '' : 's'}) · Brevo
                campaign <span className="font-mono">{rec.brevoCampaignId}</span>
              </span>
            </div>
            <span
              className={`text-2xs font-bold px-2 py-0.5 rounded-full ${
                rec.status === 'sent' ? 'bg-emerald-100 text-emerald-800' : rec.status === 'draft' ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {statusText(rec)}
            </span>
          </div>
          {held && (
            <p className="text-2xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Brevo has accepted the email{rec.stats?.sent ? ` and counted ${rec.stats.sent} as sent` : ''}, but has not finished it. Brevo sometimes holds a campaign to review its content. Open the campaign in
              Brevo (Campaigns) to see why; this panel keeps checking every minute.
            </p>
          )}

          <CreativeCard creativeId={rec.creativeId} name={creatives.find(c => c.creativeId === rec.creativeId)?.name} assetId={rec.assetId} />
          {rec.assetId && <EmailAssetCard assetId={rec.assetId} asset={sentAsset} compact />}

          {rec.status === 'draft' && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[220px]">
                <label className={label} htmlFor="brevo-test">
                  Send a test first
                </label>
                <input id="brevo-test" className={input} type="email" placeholder="you@example.com" value={testEmail} onChange={e => setTestEmail(e.target.value)} />
              </div>
              <button
                type="button"
                onClick={sendTest}
                disabled={!!busy || !isEmail(testEmail)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-800 bg-white border border-navy-200 hover:bg-navy-50 disabled:opacity-50 rounded-lg px-3 py-2"
              >
                {busy === 'test' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />} Send test
              </button>
              {!confirmSend ? (
                <button
                  type="button"
                  onClick={() => setConfirmSend(true)}
                  disabled={!!busy}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-navy-700 hover:bg-navy-800 disabled:opacity-50 rounded-lg px-4 py-2 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" /> Send now
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                  <span>
                    Send to <span className="font-bold">{rec.audienceSize}</span> contact{rec.audienceSize === 1 ? '' : 's'} in {rec.listName}?
                  </span>
                  <button type="button" onClick={sendNow} className="font-bold text-white bg-navy-700 hover:bg-navy-800 rounded-md px-2.5 py-1">
                    {busy === 'send' ? 'Sending…' : 'Yes, send'}
                  </button>
                  <button type="button" onClick={() => setConfirmSend(false)} className="font-bold underline">
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}

          {rec.status !== 'draft' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-2xs font-semibold text-slate-600 uppercase tracking-wider">Results from Brevo</span>
                <button
                  type="button"
                  onClick={() => refresh()}
                  disabled={!!busy}
                  className="inline-flex items-center gap-1 text-2xs font-bold text-navy-800 hover:text-navy-900 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${busy === 'stats' ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    ['Sent', rec.stats?.sent],
                    ['Delivered', rec.stats?.delivered],
                    ['Unique opens', rec.stats?.opens],
                    ['Unique clicks', rec.stats?.clicks],
                    ['Bounces', rec.stats ? rec.stats.hardBounces + rec.stats.softBounces : undefined],
                    ['Unsubscribes', rec.stats?.unsubscribes],
                    ['Spam complaints', rec.stats?.complaints],
                    ['Click rate', rec.stats && rec.stats.delivered ? `${((rec.stats.clicks / rec.stats.delivered) * 100).toFixed(1)}%` : undefined],
                  ] as [string, number | string | undefined][]
                ).map(([k, v]) => (
                  <div key={k} className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <div className="text-2xs font-semibold text-slate-500 uppercase tracking-wider">{k}</div>
                    <div className="text-base font-semibold text-slate-900">{v ?? '-'}</div>
                  </div>
                ))}
              </div>
              <p className="text-2xs text-slate-500">
                {rec.statsAt ? `Updated ${new Date(rec.statsAt).toLocaleString()}. ` : ''}Opens are approximate (some email apps load images automatically); clicks are the
                reliable measure. Brevo may take a few minutes to count.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-100">
            <a href="https://app.brevo.com/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-2xs font-bold text-navy-800 hover:underline mt-2">
              <ExternalLink className="w-3 h-3" /> Open Brevo
            </a>
            <button
              type="button"
              onClick={() => saveBrevoEmail(tactic.id, null)}
              className="inline-flex items-center gap-1 text-2xs font-bold text-slate-500 hover:text-slate-800 mt-2"
              title="Write a new email for this tactic. The one already in Brevo stays there."
            >
              <RotateCcw className="w-3 h-3" /> Write a new email
            </button>
          </div>
        </div>
      )}

      {/* ---------------- not created yet: what the tactic gives, the email, checks, create */}
      {!rec && account && (
        <div className="space-y-4">
          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <span className={label}>
                <Users className="w-3 h-3 inline -mt-0.5 mr-1" />
                Email audience (from the tactic)
              </span>
              {audience ? (
                <>
                  <div className="flex items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded-lg px-3 py-2">
                    <span className="font-bold text-slate-900">{audience.name}</span>
                    <Link to={tacticEditUrl} className="inline-flex items-center gap-1 text-2xs font-bold text-navy-700 hover:underline shrink-0">
                      <Pencil className="w-3 h-3" /> Change on the tactic
                    </Link>
                  </div>
                  {audienceInfo ? <AudienceLine a={audienceInfo} /> : <p className="text-2xs text-red-700 mt-1">This audience no longer exists. Choose another on the tactic.</p>}
                </>
              ) : (
                <div className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
                  No email audience on this tactic.{' '}
                  <Link to={tacticEditUrl} className="font-bold underline">
                    Choose it on the tactic
                  </Link>
                  .
                </div>
              )}
            </div>
            <div>
              <label className={label} htmlFor="brevo-sender">
                Sender
              </label>
              <select id="brevo-sender" className={input} value={senderId} onChange={e => setSenderId(e.target.value)}>
                {!senders.length && <option value="">No verified sender in Brevo</option>}
                {senders.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} &lt;{s.email}&gt;
                  </option>
                ))}
              </select>
              {!senders.length && <p className="text-2xs text-amber-700 mt-1">Add and verify a sender in Brevo (Senders, domains and dedicated IPs), then try again.</p>}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <div className="space-y-3">
              <div>
                <span className={label}>Email content (from the asset)</span>
                {!creative ? (
                  <p className="text-2xs text-slate-500">Shown once the tactic has a creative.</p>
                ) : !assetId ? (
                  <p className="text-2xs text-amber-800">The creative has no asset ID.</p>
                ) : (
                  <EmailAssetCard assetId={assetId} asset={asset} />
                )}
                <p className="text-2xs text-slate-500 mt-1 break-all">The button links to: {trackingUrl}</p>
              </div>
              <div>
                <label className={label} htmlFor="brevo-address">
                  Postal address (required in every email)
                </label>
                <textarea id="brevo-address" className={`${input} min-h-[50px]`} value={address} onChange={e => setAddress(e.target.value)} />
                {asset?.postalAddress && address === asset.postalAddress && <p className="text-2xs text-slate-500 mt-1">Filled in from the asset. Change it if this email goes from another address.</p>}
                {localImages && (
                  <p className="text-2xs text-amber-700 mt-1">
                    The image is on this computer (localhost): it shows in this preview, but it is left out of the email sent to Brevo, because no inbox can load it. Send from the deployed site to include it.
                  </p>
                )}
              </div>
            </div>

            {/* the testing window: the creative and its asset ID, then the email as it will look */}
            <div className="space-y-2">
              <div>
                <span className={label}>
                  <Image className="w-3 h-3 inline -mt-0.5 mr-1" />
                  Creative (from the tactic)
                </span>
                {linked.length === 0 ? (
                  <div className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
                    No creative on this tactic.{' '}
                    <Link to={tacticEditUrl} className="font-bold underline">
                      Add one on the tactic
                    </Link>
                    .
                  </div>
                ) : (
                  <>
                    {linked.length > 1 && (
                      <select aria-label="Creative" className={`${input} mb-1.5`} value={creativeRecId} onChange={e => setCreativeRecId(e.target.value)}>
                        {linked.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.creativeId} · {c.fields.assetId || 'no asset ID'}
                          </option>
                        ))}
                      </select>
                    )}
                    {creative && <CreativeCard creativeId={creative.creativeId} name={creative.name} assetId={assetId} />}
                  </>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className={label}>
                  <Eye className="w-3 h-3 inline -mt-0.5 mr-1" />
                  Preview
                </span>
                <button type="button" onClick={() => setShowHtml(v => !v)} className="text-2xs font-bold text-slate-500 hover:text-slate-800">
                  {showHtml ? 'Show email' : 'Show HTML'}
                </button>
              </div>
              {showHtml && html ? (
                <pre className="h-[400px] overflow-auto text-2xs bg-white border border-slate-200 rounded-lg p-2 whitespace-pre-wrap break-all">{html}</pre>
              ) : (
                html ? (
                  <iframe title="Email preview" sandbox="" srcDoc={html} className="w-full h-[400px] bg-white border border-slate-200 rounded-lg" />
                ) : (
                  <div className="h-[400px] flex items-center justify-center text-2xs text-slate-500 bg-white border border-dashed border-slate-300 rounded-lg px-4 text-center">
                    The preview appears once the creative's asset is found in the asset library.
                  </div>
                )
              )}
              <p className="text-2xs text-slate-500">The asset ID is printed in the email&apos;s footer.</p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-3">
            <div>
              <span className={label}>When</span>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input type="radio" checked={when === 'draft'} onChange={() => setWhen('draft')} /> Create, then test and send
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="radio" checked={when === 'schedule'} onChange={() => setWhen('schedule')} /> Schedule
                </label>
                {when === 'schedule' && (
                  <input type="datetime-local" aria-label="Send time" className={`${input} w-auto`} value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} />
                )}
              </div>
            </div>
            <label className="flex items-start gap-2 text-xs text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={consent} onChange={e => setConsent(e.target.checked)} />
              <span>Everyone on this list agreed to receive these emails. Brevo does not allow bought or rented lists.</span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-2xs text-slate-500">{missing.length ? `Still needed: ${missing.join(', ')}.` : 'Ready. Every email carries the postal address, the asset ID and an unsubscribe link.'}</p>
              <button
                type="button"
                onClick={create}
                disabled={!!missing.length || !!busy}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-navy-700 hover:bg-navy-800 disabled:opacity-50 rounded-lg px-4 py-2 shadow-sm"
              >
                {busy === 'create' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                {when === 'schedule' ? 'Schedule in Brevo' : 'Create in Brevo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}
    </div>
  );
};
