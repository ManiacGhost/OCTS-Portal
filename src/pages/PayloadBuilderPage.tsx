import React, { useEffect, useMemo, useState } from 'react';
import { Braces, Download, Save, CopyPlus, Trash2, RotateCcw, ArrowUp, ArrowDown, X, Plus, Lock, Info, FileJson, CheckCircle2 } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { usePlacementsAndCreatives } from '../data/placementCreativeStore';
import { useApprovedCampaigns } from '../components/common/ApprovedCampaignPicker';
import { CampaignMultiPicker } from '../components/common/CampaignMultiPicker';
import { buildCanonical, CanonicalCampaign } from '../services/export/canonical';
import {
  BUILT_IN_PROFILES,
  useCustomProfiles,
  saveProfile,
  deleteProfile,
  ExportProfile,
  ProfileColumn,
  ROW_LEVELS,
  RowLevel,
  FORMATS,
  FormatId,
  FIELDS,
  FIELD_GROUPS,
  buildSheet,
  sheetToCsv,
  sheetToJson,
  newColumnId,
} from '../services/export/profiles';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

const FIELD = 'w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-navy-500 font-medium disabled:bg-slate-50 disabled:text-slate-600';
const TH = 'px-3 py-2 text-left text-[10px] font-semibold text-navy-800 uppercase tracking-wider whitespace-nowrap';
const BTN = 'inline-flex items-center gap-1.5 text-xs font-bold rounded-lg px-3 py-2 transition';
const PREVIEW_ROWS = 50;

type Draft = Pick<ExportProfile, 'name' | 'system' | 'rowLevel' | 'columns'>;
const draftOf = (p: ExportProfile): Draft => ({ name: p.name, system: p.system, rowLevel: p.rowLevel, columns: p.columns.map(c => ({ ...c })) });

const Step: React.FC<{ n: number; title: string; children?: React.ReactNode }> = ({ n, title, children }) => (
  <div className="flex items-center justify-between gap-3 flex-wrap">
    <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
      <span className="w-6 h-6 rounded-full bg-navy-600 text-white text-xs flex items-center justify-center">{n}</span>
      {title}
    </h3>
    {children}
  </div>
);

/**
 * Payload Builder: make the file another campaign system imports, without any code. Pick a campaign and a profile
 * (the list of columns that system wants); preview and download. Profiles can be copied and changed: rename columns,
 * choose what fills them, add, remove and reorder. Separate from the CM360 sync.
 */
export const PayloadBuilderPage: React.FC = () => {
  const { campaigns, brands, selectedMarket, showToast } = usePersona();
  const { placements, creatives } = usePlacementsAndCreatives();
  const approved = useApprovedCampaigns();
  const custom = useCustomProfiles();
  const profiles = [...BUILT_IN_PROFILES, ...custom];

  const [campaignIds, setCampaignIds] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  const [profileId, setProfileId] = useState(BUILT_IN_PROFILES[0].id);
  const profile = profiles.find(p => p.id === profileId) || BUILT_IN_PROFILES[0];
  const [draft, setDraft] = useState<Draft>(draftOf(profile));
  const [confirmDel, setConfirmDel] = useState(false);
  const locked = !!profile.builtIn;

  useEffect(() => {
    // start with the newest campaign ticked (until the user changes the selection)
    if (!touched && !campaignIds.length && approved[0]) setCampaignIds([approved[0].id]);
  }, [approved, campaignIds, touched]);
  const pickCampaigns = (ids: string[]) => {
    setTouched(true);
    setCampaignIds(ids);
  };
  useEffect(() => setDraft(draftOf(profile)), [profileId]);

  const dirty = !locked && JSON.stringify(draft) !== JSON.stringify(draftOf(profile));
  // the selected campaigns, in the list's order (newest first)
  const canonicals = useMemo(
    () =>
      approved
        .filter(c => campaignIds.includes(c.id))
        .map(c => buildCanonical(c.id, { campaigns, brands, placements, creatives, market: selectedMarket }))
        .filter((c): c is CanonicalCampaign => !!c),
    [approved, campaignIds, campaigns, brands, placements, creatives, selectedMarket]
  );
  // one file: every selected campaign's rows, one after another
  const sheet = useMemo(() => {
    if (!canonicals.length) return null;
    const parts = canonicals.map(c => buildSheet(draft, c));
    return { columns: parts[0].columns, rows: parts.flatMap(p => p.rows) };
  }, [canonicals, draft]);

  /* ---------- editing */
  const setCol = (id: string, patch: Partial<ProfileColumn>) => setDraft(d => ({ ...d, columns: d.columns.map(c => (c.id === id ? { ...c, ...patch } : c)) }));
  const move = (i: number, by: number) =>
    setDraft(d => {
      const cols = [...d.columns];
      const j = i + by;
      if (j < 0 || j >= cols.length) return d;
      [cols[i], cols[j]] = [cols[j], cols[i]];
      return { ...d, columns: cols };
    });
  const remove = (id: string) => setDraft(d => ({ ...d, columns: d.columns.filter(c => c.id !== id) }));
  const add = () => setDraft(d => ({ ...d, columns: [...d.columns, { id: newColumnId(), name: 'New column', source: 'campaign.taxonomyName', format: 'asis' }] }));

  // "Make my own copy": confirm first, then the copy is made and its name can be edited
  const [copyStep, setCopyStep] = useState<null | 'confirm' | 'done'>(null);
  const [copy, setCopy] = useState<{ id: string; name: string } | null>(null);
  const makeCopy = () => setCopyStep('confirm');
  const confirmCopy = () => {
    const p = saveProfile({ ...draftOf(profile), name: `${profile.name} - copy` });
    setCopy({ id: p.id, name: p.name });
    setProfileId(p.id);
    setCopyStep('done');
  };
  const finishCopy = () => {
    if (!copy) return setCopyStep(null);
    const name = copy.name.trim();
    if (!name) return showToast('Give the copy a name.', 'error');
    const saved = custom.find(x => x.id === copy.id);
    if (saved && saved.name !== name) {
      saveProfile({ ...draftOf(saved), name, id: saved.id });
      setDraft(d => ({ ...d, name }));
    }
    setCopyStep(null);
    setCopy(null);
    showToast(`"${name}" is ready. Change its columns as you like.`, 'success');
  };
  const save = () => {
    if (!draft.name.trim()) return showToast('Give the profile a name.', 'error');
    if (draft.columns.some(c => !c.name.trim())) return showToast('Every column needs a name.', 'error');
    saveProfile({ ...draft, id: profile.id });
    showToast('Profile saved.', 'success');
  };

  /* ---------- output */
  const fileBase = canonicals.length ? `${canonicals.length === 1 ? canonicals[0].campaign.id : `${canonicals.length}-campaigns`}_${draft.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}` : 'export';
  const download = (kind: 'csv' | 'json') => {
    if (!sheet) return;
    const text = kind === 'csv' ? '﻿' + sheetToCsv(sheet) : sheetToJson(sheet);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: kind === 'csv' ? 'text/csv' : 'application/json' }));
    a.download = `${fileBase}.${kind}`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
          <Braces className="w-6 h-6 text-navy-600" />
          Payload Builder
        </h1>
        <p className="text-sm text-slate-500 mt-1">Make the file another campaign system can import. Pick one or more campaigns, pick a profile, then download.</p>
      </div>

      {/* step 1 + 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Step n={1} title="Choose campaigns" />
          <CampaignMultiPicker campaigns={approved} value={campaignIds} onChange={pickCampaigns} />
        </div>
        <div className="space-y-2">
          <Step n={2} title="Choose a profile" />
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-2">
            <label htmlFor="pb-profile" className="block text-xs font-bold text-slate-700">
              Profile <span className="font-normal text-slate-400">(the columns a system expects)</span>
            </label>
            <select id="pb-profile" value={profileId} onChange={e => setProfileId(e.target.value)} className={FIELD}>
              <optgroup label="Ready-made">
                {BUILT_IN_PROFILES.map(p => (
                  <option key={p.id} value={p.id}>{p.name} ({p.system})</option>
                ))}
              </optgroup>
              {custom.length > 0 && (
                <optgroup label="My profiles">
                  {custom.map(p => (
                    <option key={p.id} value={p.id}>{p.name}{p.system ? ` (${p.system})` : ''}</option>
                  ))}
                </optgroup>
              )}
            </select>
            <p className="text-[11px] text-slate-500">
              {draft.columns.length} columns · one row for {ROW_LEVELS.find(l => l.id === draft.rowLevel)?.label.toLowerCase()}
            </p>
          </div>
        </div>
      </div>

      {/* step 3: the profile */}
      <div className="space-y-2">
        <Step n={3} title={locked ? 'Check the columns' : 'Change the columns if needed'}>
          {!locked && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setConfirmDel(true)} className={`${BTN} text-red-700 bg-white border border-red-200 hover:bg-red-50`}>
                <Trash2 className="w-3.5 h-3.5" /> Delete profile
              </button>
              {dirty && (
                <button type="button" onClick={() => setDraft(draftOf(profile))} className={`${BTN} text-slate-600 bg-white border border-slate-200 hover:bg-slate-50`}>
                  <RotateCcw className="w-3.5 h-3.5" /> Undo changes
                </button>
              )}
              <button type="button" onClick={save} disabled={!dirty} className={`${BTN} text-white bg-navy-600 hover:bg-navy-700 disabled:bg-slate-300`}>
                <Save className="w-3.5 h-3.5" /> {dirty ? 'Save changes' : 'Saved'}
              </button>
            </div>
          )}
        </Step>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          {locked && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-200 bg-navy-50 px-4 py-3">
              <Lock className="w-4 h-4 text-navy-600 shrink-0" />
              <p className="flex-1 min-w-0 text-xs text-navy-900">
                <span className="font-bold">This is a ready-made profile.</span> To rename columns, add or remove them, make your own copy.
              </p>
              <button type="button" onClick={makeCopy} className={`${BTN} text-white bg-navy-600 hover:bg-navy-700`}>
                <CopyPlus className="w-3.5 h-3.5" /> Make my own copy
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="pb-name" className="block text-[11px] font-bold text-slate-600 mb-1">Profile name</label>
              <input id="pb-name" value={draft.name} disabled={locked} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} className={FIELD} />
            </div>
            <div>
              <label htmlFor="pb-system" className="block text-[11px] font-bold text-slate-600 mb-1">Used for (system)</label>
              <input id="pb-system" value={draft.system} disabled={locked} onChange={e => setDraft(d => ({ ...d, system: e.target.value }))} placeholder="e.g. Flashtalking" className={FIELD} />
            </div>
            <div>
              <label htmlFor="pb-level" className="block text-[11px] font-bold text-slate-600 mb-1">One row for</label>
              <select id="pb-level" value={draft.rowLevel} disabled={locked} onChange={e => setDraft(d => ({ ...d, rowLevel: e.target.value as RowLevel }))} className={FIELD}>
                {ROW_LEVELS.map(l => (
                  <option key={l.id} value={l.id}>{l.label}</option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-400">{ROW_LEVELS.find(l => l.id === draft.rowLevel)?.hint}</p>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full min-w-[44rem]">
              <thead className="bg-navy-100 border-b border-navy-200">
                <tr>
                  <th className={`${TH} w-10`}>#</th>
                  <th className={TH}>Column name in the file</th>
                  <th className={TH}>Fill it with</th>
                  <th className={`${TH} w-44`}>Format</th>
                  {!locked && <th className={`${TH} w-28 text-right`}>Order</th>}
                </tr>
              </thead>
              <tbody>
                {draft.columns.map((c, i) => (
                  <tr key={c.id} className="border-b border-slate-100 last:border-0 align-top">
                    <td className="px-3 py-2 text-[11px] font-bold text-slate-400">{i + 1}</td>
                    <td className="px-2 py-1.5">
                      <input aria-label={`Column ${i + 1} name`} value={c.name} disabled={locked} onChange={e => setCol(c.id, { name: e.target.value })} className={FIELD} />
                    </td>
                    <td className="px-2 py-1.5 space-y-1.5">
                      <select aria-label={`Column ${i + 1} value`} value={c.source} disabled={locked} onChange={e => setCol(c.id, { source: e.target.value })} className={FIELD}>
                        {FIELD_GROUPS.map(g => (
                          <optgroup key={g} label={g}>
                            {FIELDS.filter(f => f.group === g).map(f => (
                              <option key={f.id} value={f.id}>{f.label}</option>
                            ))}
                          </optgroup>
                        ))}
                        <optgroup label="Other">
                          <option value="text">The same text on every row…</option>
                        </optgroup>
                      </select>
                      {c.source === 'text' && (
                        <input aria-label={`Column ${i + 1} text`} value={c.text || ''} disabled={locked} onChange={e => setCol(c.id, { text: e.target.value })} placeholder="Type the text" className={FIELD} />
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <select aria-label={`Column ${i + 1} format`} value={c.format || 'asis'} disabled={locked} onChange={e => setCol(c.id, { format: e.target.value as FormatId })} className={FIELD}>
                        {FORMATS.map(f => (
                          <option key={f.id} value={f.id}>{f.label}</option>
                        ))}
                      </select>
                    </td>
                    {!locked && (
                      <td className="px-2 py-1.5">
                        <div className="flex justify-end gap-1">
                          <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ArrowUp className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => move(i, 1)} disabled={i === draft.columns.length - 1} aria-label="Move down" className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ArrowDown className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => remove(c.id)} aria-label="Remove column" className="p-1.5 rounded-md text-red-600 hover:bg-red-50"><X className="w-3.5 h-3.5" /></button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!locked && (
            <button type="button" onClick={add} className={`${BTN} text-navy-700 bg-white border border-dashed border-navy-300 hover:bg-navy-50`}>
              <Plus className="w-3.5 h-3.5" /> Add column
            </button>
          )}
        </div>
      </div>

      {/* step 4: preview + download */}
      <div className="space-y-2">
        <Step n={4} title="Preview and download">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => download('json')} disabled={!sheet} className={`${BTN} text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50`}>
              <FileJson className="w-3.5 h-3.5" /> JSON file
            </button>
            <button type="button" onClick={() => download('csv')} disabled={!sheet} className={`${BTN} text-white bg-navy-600 hover:bg-navy-700 disabled:bg-slate-300`}>
              <Download className="w-3.5 h-3.5" /> Download for Excel (.csv)
            </button>
          </div>
        </Step>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-2">
          {dirty && (
            <p className="flex items-center gap-1.5 text-[11px] text-amber-800">
              <Info className="w-3.5 h-3.5" /> The preview shows your unsaved changes.
            </p>
          )}
          {!sheet ? (
            <p className="py-8 text-center text-sm text-slate-500">Choose at least one campaign to see the file.</p>
          ) : sheet.rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">The selected campaigns have no tactics yet, so there are no rows.</p>
          ) : (
            <>
              <div className="overflow-auto max-h-[32rem] border border-slate-200 rounded-xl">
                <table className="w-max min-w-full border-collapse">
                  <thead className="bg-navy-100 border-b border-navy-200 sticky top-0">
                    <tr>{sheet.columns.map((c, i) => <th key={i} className={TH}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {sheet.rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0">
                        {r.map((v, j) => (
                          <td key={j} className="px-3 py-1.5 text-[11px] text-slate-700 whitespace-nowrap max-w-[22rem] truncate" title={v}>{v || <span className="text-slate-300">empty</span>}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-400">
                {canonicals.length} campaign{canonicals.length === 1 ? '' : 's'} · {sheet.rows.length} row{sheet.rows.length === 1 ? '' : 's'} · {sheet.columns.length} columns
                {sheet.rows.length > PREVIEW_ROWS ? ` · showing the first ${PREVIEW_ROWS}` : ''}
              </p>
            </>
          )}
        </div>
      </div>

      {copyStep && (
        <div className="fixed inset-0 z-[140] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Make my own copy">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Step {copyStep === 'confirm' ? 1 : 2} of 2</p>
            {copyStep === 'confirm' ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-navy-50 border border-navy-200 text-navy-600 flex items-center justify-center shrink-0">
                    <CopyPlus className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">Make your own copy?</h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      A copy of <span className="font-bold">"{profile.name}"</span> will be added to My profiles. You can change its columns; the ready-made profile stays as it is.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setCopyStep(null)} className={`${BTN} text-slate-700 bg-white border border-slate-200 hover:bg-slate-50`}>No, cancel</button>
                  <button type="button" onClick={confirmCopy} autoFocus className={`${BTN} text-white bg-navy-600 hover:bg-navy-700`}>
                    <CopyPlus className="w-3.5 h-3.5" /> Yes, make a copy
                  </button>
                </div>
              </>
            ) : (
              <form
                onSubmit={e => {
                  e.preventDefault();
                  finishCopy();
                }}
                className="space-y-4"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">Copy created</h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">Your copy is saved in My profiles. Change its name below if you like.</p>
                  </div>
                </div>
                <div>
                  <label htmlFor="pb-copy-name" className="block text-[11px] font-bold text-slate-600 mb-1">Profile name</label>
                  <input
                    id="pb-copy-name"
                    autoFocus
                    value={copy?.name || ''}
                    onChange={e => setCopy(c => (c ? { ...c, name: e.target.value } : c))}
                    onFocus={e => e.currentTarget.select()}
                    className={FIELD}
                  />
                </div>
                <div className="flex justify-end">
                  <button type="submit" disabled={!copy?.name.trim()} className={`${BTN} text-white bg-navy-600 hover:bg-navy-700 disabled:bg-slate-300`}>
                    <Save className="w-3.5 h-3.5" /> Save name
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {confirmDel && (
        <ConfirmDialog
          title="Delete this profile?"
          message={`"${profile.name}" will be removed from your profiles. This cannot be undone.`}
          confirmLabel="Delete"
          onCancel={() => setConfirmDel(false)}
          onConfirm={() => {
            deleteProfile(profile.id);
            setProfileId(BUILT_IN_PROFILES[0].id);
            setConfirmDel(false);
          }}
        />
      )}
    </div>
  );
};
