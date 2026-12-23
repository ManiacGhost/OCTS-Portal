import React, { useState } from 'react';
import { MessageSquarePlus, X } from 'lucide-react';
import { useDictionary, proposeChange } from '../../data/kiteDictionary';
import { useAuth } from '../../auth/AuthContext';
import { usePersona } from '../../context/PersonaContext';
import { ChildToken, buildChildName, normalizeToken } from '../../data/taxonomyFormulas';
import { fieldClass } from '../ui';

/** Channel, sub-channel and publisher come from the client's channel mapping file, not from requests. */
const MAPPING_FIELDS = new Set(['chnl', 'sub_chnl', 'src']);

export const FIELD_CLS = fieldClass();

/**
 * The fields of a placement or creative formula: a dropdown per field, fed by the dictionary (a free-text box for
 * a field the dictionary has no list for), and the name the formula builds from them, token by token.
 */
export const ChildFormulaForm: React.FC<{
  formula: ChildToken[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  showErrors: boolean;
  /** fields that are optional (every other one is required) */
  optional?: string[];
  /** narrow a field's dropdown (e.g. publishers of the chosen channel); undefined keeps the dictionary's list */
  restrict?: (key: string, dictionaryOptions: string[]) => { options: string[]; locked?: boolean; hint?: string } | undefined;
}> = ({ formula, values, onChange, showErrors, optional = [], restrict }) => {
  const dict = useDictionary();
  const optionsOf = (dictKey?: string) => (dictKey ? (dict.fields.find(f => f.key === dictKey)?.attributes || []).map(a => a.value) : []);
  const name = buildChildName(formula, values);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {formula.map(t => {
          const narrowed = restrict?.(t.key, optionsOf(t.dictKey));
          const opts = narrowed ? narrowed.options : optionsOf(t.dictKey);
          const v = values[t.key] || '';
          const required = !optional.includes(t.key);
          const bad = showErrors && required && !v.trim();
          return (
            <div key={t.key}>
              <label htmlFor={`cf-${t.key}`} className="block text-xs font-semibold text-slate-700 mb-1">
                {t.label}
                {required ? <span className="text-navy-500"> *</span> : <span className="text-slate-400 font-normal"> (optional)</span>}
              </label>
              {t.dictKey ? (
                <select
                  id={`cf-${t.key}`}
                  value={v}
                  onChange={e => onChange(t.key, e.target.value)}
                  disabled={narrowed?.locked}
                  className={`${FIELD_CLS}  ${bad ? '!border-red-400 ring-1 ring-red-100' : ''} disabled:bg-slate-50 disabled:text-slate-500`}
                >
                  <option value="">Select…</option>
                  {(v && !opts.includes(v) ? [...opts, v] : opts).map(o => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`cf-${t.key}`}
                  value={v}
                  onChange={e => onChange(t.key, e.target.value)}
                  placeholder="Free text"
                  className={`${FIELD_CLS}  ${bad ? '!border-red-400 ring-1 ring-red-100' : ''}`}
                />
              )}
              {narrowed?.hint && <p className="text-2xs text-slate-500 mt-1">{narrowed.hint}</p>}
              {bad && <p className="text-2xs font-bold text-red-600 mt-1">Required.</p>}
            </div>
          );
        })}
      </div>

      {/* the name as the formula builds it */}
      <div className="rounded-xl border border-navy-200 bg-navy-50/60 p-3.5 space-y-2">
        <div className="text-2xs font-semibold uppercase tracking-wider text-navy-800">Name from the formula</div>
        <div className="flex flex-wrap gap-1.5">
          {formula.map(t => (
            <span key={t.key} className="inline-flex flex-col rounded-lg border border-navy-100 bg-white px-2 py-1">
              <span className="text-2xs font-semibold uppercase tracking-wide text-slate-500">{t.name}</span>
              <span className={`font-mono text-2xs font-bold ${values[t.key] ? 'text-navy-700' : 'text-slate-300'}`}>
                {normalizeToken(values[t.key])}
              </span>
            </span>
          ))}
        </div>
        <code className="block font-mono text-2xs font-bold text-navy-800 break-all">{name}</code>
      </div>
    </div>
  );
};

/** The required fields of a formula still empty. */
export const missingOf = (formula: ChildToken[], values: Record<string, string>, optional: string[] = []) =>
  formula.filter(t => !optional.includes(t.key) && !(values[t.key] || '').trim()).map(t => t.label);

/**
 * "Request a missing value": one button for a whole placement / creative form. Pick the field, type the value; the
 * request goes through the dictionary's approval flow (Marketer/Admin), then the value shows in the dropdown.
 * Requests still waiting are counted on the button and listed in its tooltip.
 */
export const RequestValueButton: React.FC<{ formula: ChildToken[]; exclude?: string[] }> = ({ formula, exclude = [] }) => {
  const dict = useDictionary();
  const { user } = useAuth();
  const { showToast } = usePersona();
  const [open, setOpen] = useState(false);
  const fields = formula.filter(t => t.dictKey && !MAPPING_FIELDS.has(t.dictKey) && !exclude.includes(t.key));
  const labelOf = (dictKey: string) => fields.find(t => t.dictKey === dictKey)?.label || dictKey;
  const pending = dict.changes.filter(c => c.status === 'pending' && c.type === 'add_value' && fields.some(t => t.dictKey === c.fieldKey));
  if (!fields.length) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={pending.length ? `Waiting for approval: ${pending.map(c => `“${c.value}” (${labelOf(c.fieldKey)})`).join(', ')}` : 'Ask for a value a dropdown is missing'}
        className="bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[13px] rounded-xl border border-slate-300 transition-colors flex items-center justify-center gap-2 h-9 px-4 whitespace-nowrap shadow-sm"
      >
        <MessageSquarePlus className="w-4 h-4" />
        Request a missing value
        {pending.length > 0 && (
          <span className="text-2xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-1.5">{pending.length} waiting</span>
        )}
      </button>
      {open && (
        <RequestValueDialog
          fields={fields.map(t => ({ dictKey: t.dictKey!, label: t.label }))}
          onClose={() => setOpen(false)}
          onSubmit={(dictKey, value, reason) => {
            if (!user) return 'Sign in to request a value.';
            const res = proposeChange({ type: 'add_value', fieldKey: dictKey, value, reason }, { name: user.name, role: user.role });
            if (!res.ok) return res.error || 'The request could not be sent.';
            showToast(`Request sent: “${value}” for ${labelOf(dictKey)}. It shows in the dropdown once approved.`, 'success');
            setOpen(false);
            return null;
          }}
        />
      )}
    </>
  );
};

/** Ask for a new value in a dictionary field: it goes to the Marketer/Admin for approval, then shows in the dropdown. */
const RequestValueDialog: React.FC<{
  fields: { dictKey: string; label: string }[];
  onClose: () => void;
  /** returns an error message, or null when the request was sent */
  onSubmit: (dictKey: string, value: string, reason: string) => string | null;
}> = ({ fields, onClose, onSubmit }) => {
  const [dictKey, setDictKey] = useState('');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const send = () => {
    if (!dictKey) return setError('Choose the field the value is for.');
    if (!value.trim()) return setError('Enter the value you need.');
    const err = onSubmit(dictKey, value.trim(), reason.trim());
    if (err) setError(err);
    else setSent(value.trim());
  };
  return (
    <div className="fixed inset-0 z-[130] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Request a missing value">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Request a missing value</h3>
            <p className="text-xs text-slate-500 mt-0.5">It is added to the dictionary, and to the dropdown, once the Marketer/Admin approves it.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div>
          <label htmlFor="rv-field" className="block text-xs font-semibold text-slate-700 mb-1">Field *</label>
          <select
            id="rv-field"
            value={dictKey}
            onChange={e => {
              setDictKey(e.target.value);
              setError('');
            }}
            className={FIELD_CLS}
          >
            <option value="">Select the field…</option>
            {fields.map(f => (
              <option key={f.dictKey} value={f.dictKey}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rv-value" className="block text-xs font-semibold text-slate-700 mb-1">New value *</label>
          <input
            id="rv-value"
            value={value}
            onChange={e => {
              setValue(e.target.value);
              setError('');
            }}
            className={`${FIELD_CLS}  ${error ? '!border-red-400 ring-1 ring-red-100' : ''}`}
          />
        </div>
        <div>
          <label htmlFor="rv-reason" className="block text-xs font-semibold text-slate-700 mb-1">Why is it needed? <span className="font-normal text-slate-400">(optional)</span></label>
          <textarea id="rv-reason" rows={2} value={reason} onChange={e => setReason(e.target.value)} className={FIELD_CLS} />
        </div>
        {error && <p className="text-2xs font-bold text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="bg-white hover:bg-slate-50 text-slate-800 text-[13px] font-semibold rounded-xl border border-slate-300 h-9 px-4 whitespace-nowrap shadow-sm inline-flex items-center justify-center gap-1.5">
            Cancel
          </button>
          <button type="button" onClick={send} className="bg-navy-700 hover:bg-navy-800 text-white text-[13px] font-semibold rounded-xl shadow-sm h-9 px-4 whitespace-nowrap inline-flex items-center justify-center gap-1.5">
            Send request
          </button>
        </div>
        {sent && <p className="sr-only">Request for {sent} sent.</p>}
      </div>
    </div>
  );
};
