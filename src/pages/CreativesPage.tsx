import React, { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Image, Plus, Search, Trash2 } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { useAuth } from '../auth/AuthContext';
import { canAuthor } from '../auth/permissions';
import { ChildFormulaForm, RequestValueButton, missingOf } from '../components/common/ChildFormulaForm';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Pagination, usePaged, useFitRows } from '../components/common/Pagination';
import { CREATIVE_FORMULA, CREATIVE_TEMPLATE } from '../data/taxonomyFormulas';
import { usePlacementsAndCreatives, createCreative, deleteCreative, Creative } from '../data/placementCreativeStore';


const TH = 'px-3 py-2.5 text-left text-[10px] font-semibold text-navy-800 uppercase tracking-wider whitespace-nowrap';
const TD = 'px-3 py-2.5 text-[12px] text-slate-700';

/**
 * Every creative (Kite DSG creative formula), created on its own. A creative is made once, then any number of
 * creatives can be added to any tactic. `?return=<path>` goes back there (e.g. the tactic) once a creative is created,
 * and `?new=1` opens the form straight away.
 */
export const CreativesPage: React.FC = () => {
  const [params] = useSearchParams();
  const returnTo = params.get('return');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeBrand, campaigns, showToast } = usePersona();
  const { creatives } = usePlacementsAndCreatives();
  const author = canAuthor(user?.role);

  const [open, setOpen] = useState(params.get('new') === '1' || !!returnTo);
  const [values, setValues] = useState<Record<string, string>>({});
  const [showErrors, setShowErrors] = useState(false);
  const [query, setQuery] = useState('');
  const [confirmDel, setConfirmDel] = useState<Creative | null>(null);
  // creatives opened to show their full details
  const [expanded, setExpanded] = useState<string[]>([]);
  const toggle = (id: string) => setExpanded(x => (x.includes(id) ? x.filter(y => y !== id) : [...x, id]));

  const usedBy = (cid: string) => campaigns.filter(c => c.tactic?.creativeIds?.includes(cid)).length;
  const mine = useMemo(() => {
    const q = query.trim().toLowerCase();
    // creatives are global: every creative can go on any tactic
    return creatives.filter(c => !q || [c.creativeId, c.name, ...Object.values(c.fields)].join(' ').toLowerCase().includes(q));
  }, [creatives, query]);

  const listRef = useRef<HTMLDivElement>(null);
  const pageSize = useFitRows(listRef, 8);
  const paged = usePaged<Creative>(mine, pageSize, query);
  const missing = missingOf(CREATIVE_FORMULA, values);

  const create = () => {
    if (missing.length) {
      setShowErrors(true);
      showToast(`Please fill in: ${missing.join(', ')}.`, 'error');
      return;
    }
    const c = createCreative(activeBrand?.id || '', values, user?.name || 'User');
    showToast(`Creative ${c.creativeId} created.`, 'success');
    setValues({});
    setShowErrors(false);
    if (returnTo) {
      const sep = returnTo.includes('?') ? '&' : '?';
      navigate(`${returnTo}${sep}creative=${c.id}`);
    } else setOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            <Image />
            Creatives
          </h1>
          <p>Creatives, named by the creative formula (asset ID included). Create a creative once, then add it to as many tactics as you need.</p>
        </div>
        <div className="flex gap-2 shrink-0">
          {returnTo && (
            <button
              type="button"
              onClick={() => navigate(returnTo)}
              className="flex items-center gap-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2 hover:border-navy-300 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to the tactic
            </button>
          )}
          {author && open && !returnTo && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex items-center gap-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2 hover:border-navy-300 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to creatives
            </button>
          )}
          {author && !open && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex items-center gap-2 text-sm font-bold text-white bg-navy-600 hover:bg-navy-700 rounded-xl px-4 py-2.5 shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              New creative
            </button>
          )}
        </div>
      </div>

      {author && open && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 space-y-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">New creative</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">Creative formula (Digital):</p>
              <code className="block mt-1 text-[11px] font-mono text-slate-500 break-all">{CREATIVE_TEMPLATE}</code>
            </div>
          </div>
          <ChildFormulaForm
            formula={CREATIVE_FORMULA}
            values={values}
            onChange={(k, v) => setValues(s => ({ ...s, [k]: v }))}
            showErrors={showErrors}
          />
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-slate-100">
            <p className="text-[11px] text-slate-400">A Creative ID is generated when you create it.</p>
            <div className="flex flex-col sm:flex-row gap-2">
            <RequestValueButton formula={CREATIVE_FORMULA} />
            <button
              type="button"
              onClick={create}
              className="bg-navy-600 hover:bg-navy-700 text-white font-bold text-xs px-6 py-2.5 rounded-xl transition flex items-center justify-center gap-2 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              {returnTo ? 'Create creative and add it to the tactic' : 'Create creative'}
            </button>
            </div>
          </div>
        </div>
      )}

      {/* the listing: hidden while a creative is being created, back when the form closes */}
      {!(author && open) && (
        <>
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search creatives…"
          className="w-full h-9 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[13px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-navy-400 focus:ring-2 focus:ring-navy-100"
        />
      </div>

      <div ref={listRef} className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        {mine.length === 0 ? (
          <p className="px-5 py-10 text-center text-xs text-slate-400">
            {query ? 'No creatives match.' : 'No creatives yet.'} {author && !query && 'Create one with "New creative".'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="bg-navy-100 border-b border-navy-200">
                <tr>
                  <th className={`${TH} w-8`} />
                  <th className={TH}>Creative ID</th>
                  <th className={TH}>Creative name</th>
                  <th className={TH}>Asset ID</th>
                  <th className={TH}>Creative type</th>
                  <th className={TH}>Ad size</th>
                  <th className={TH}>Tactics</th>
                  <th className={TH} />
                </tr>
              </thead>
              <tbody>
                {paged.items.map(c => {
                  const n = usedBy(c.id);
                  const open = expanded.includes(c.id);
                  const tactics = campaigns.filter(t => t.tactic?.creativeIds?.includes(c.id));
                  return (
                    <React.Fragment key={c.id}>
                      <tr
                        data-row
                        onClick={() => toggle(c.id)}
                        aria-expanded={open}
                        className={`border-b border-slate-100 cursor-pointer transition ${open ? 'bg-navy-50/60' : 'hover:bg-slate-50'}`}
                      >
                        <td className={`${TD} pr-0`}>
                          <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`} />
                        </td>
                        <td className={`${TD} font-mono text-[11px] font-semibold text-navy-700 whitespace-nowrap`}>{c.creativeId}</td>
                        <td className={`${TD} font-mono text-[11px] max-w-[22rem] truncate`} title={c.name}>{c.name}</td>
                        <td className={`${TD} font-mono text-[11px] whitespace-nowrap`}>{c.fields.assetId}</td>
                        <td className={`${TD} whitespace-nowrap`}>{c.fields.creativeType}</td>
                        <td className={`${TD} whitespace-nowrap`}>{c.fields.adSize}</td>
                        <td className={TD}>{n}</td>
                        <td className={`${TD} text-right`} onClick={e => e.stopPropagation()}>
                          {author && n === 0 && (
                            <button type="button" onClick={() => setConfirmDel(c)} title="Delete this creative" className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                      {open && (
                        <tr className="border-b border-slate-100 bg-slate-50/60">
                          <td colSpan={8} className="px-5 py-4">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Creative name</div>
                            <code className="block font-mono text-[11px] font-bold text-navy-800 break-all mb-3">{c.name}</code>
                            <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-2.5 text-xs">
                              {CREATIVE_FORMULA.map(t => (
                                <div key={t.key} className="min-w-0">
                                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{t.label}</dt>
                                  <dd className="font-semibold text-slate-800 break-words">{c.fields[t.key] || <span className="text-slate-300">-</span>}</dd>
                                </div>
                              ))}
                              <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Created by</dt>
                                <dd className="font-semibold text-slate-800">{c.createdBy} · {new Date(c.createdAt).toLocaleDateString()}</dd>
                              </div>
                              <div className="col-span-2 md:col-span-3">
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Used in tactics</dt>
                                <dd className="font-mono text-[11px] font-semibold text-slate-800">
                                  {tactics.length ? tactics.map(t => t.tacticId || t.id).join(', ') : <span className="font-sans text-slate-400">Not on any tactic yet</span>}
                                </dd>
                              </div>
                            </dl>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Pagination {...paged} noun="creatives" onPage={paged.setPage} />
        </>
      )}

      {confirmDel && (
        <ConfirmDialog
          title="Delete this creative?"
          message={`${confirmDel.creativeId} is not on any tactic yet. Deleting it cannot be undone.`}
          confirmLabel="Delete"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => {
            deleteCreative(confirmDel.id);
            setConfirmDel(null);
            showToast('Creative deleted.', 'info');
          }}
        />
      )}
    </div>
  );
};
