import React from 'react';
import { Users } from 'lucide-react';
import { audiencesForBrand, audienceById, EmailAudienceList } from '../../data/emailAudiences';
import { EmailAudience } from '../../types';

/** Size, type and the addresses of an audience. */
export const AudienceLine: React.FC<{ a: EmailAudienceList }> = ({ a }) => (
  <div className="mt-1.5 text-2xs text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
    <span className="font-bold text-slate-800">{a.emails.length}</span> contact{a.emails.length === 1 ? '' : 's'} · {a.type}
    {a.test && <span className="ml-1.5 text-2xs font-bold text-amber-800 bg-amber-100 rounded px-1.5 py-0.5">TEST</span>}
    <ul className="mt-1 font-mono text-2xs text-slate-600 space-y-0.5">
      {a.emails.map(e => (
        <li key={e}>{e}</li>
      ))}
    </ul>
  </div>
);

/**
 * Target audience of an email tactic: one of the brand's contact lists (src/data/emailAudiences.ts). When the email
 * is created, its addresses are copied to Brevo and the email is sent to them.
 */
export const EmailAudiencePicker: React.FC<{
  id?: string;
  brandId: string;
  value: EmailAudience | undefined;
  onChange: (a: EmailAudience | undefined) => void;
}> = ({ id = 'email-audience', brandId, value, onChange }) => {
  const list = audiencesForBrand(brandId);
  const current = audienceById(value?.audienceId);

  return (
    <div>
      <select
        id={id}
        aria-label="Email audience"
        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-[13px] text-slate-900 hover:border-slate-400"
        value={value?.audienceId || ''}
        onChange={e => {
          const a = audienceById(e.target.value);
          onChange(a ? { audienceId: a.id, name: a.name, contacts: a.emails.length } : undefined);
        }}
      >
        <option value="">{list.length ? 'Select an audience…' : 'No email audiences for this brand yet'}</option>
        {value && !current && <option value={value.audienceId}>{value.name} (no longer available)</option>}
        {list.map(a => (
          <option key={a.id} value={a.id}>
            {a.name}{a.test ? ' (test)' : ''}: {a.emails.join(', ')}
          </option>
        ))}
      </select>
      {current ? (
        <AudienceLine a={current} />
      ) : (
        <p className="text-2xs text-slate-500 mt-1 inline-flex items-center gap-1">
          <Users className="w-3 h-3" /> The brand&apos;s contact lists. The email goes to everyone on the list who has not unsubscribed.
        </p>
      )}
    </div>
  );
};
