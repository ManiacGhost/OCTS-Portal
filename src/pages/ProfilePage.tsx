import React, { useEffect, useMemo, useState } from 'react';
import { UserCircle, Lock, Check } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { usePersona } from '../context/PersonaContext';
import { roleLabel } from '../auth/permissions';
import { Button, Card, CardHeader, Field, Input, Select, PageHeader, Badge, Notice } from '../components/ui';

/** Avatar colours (listed in full so Tailwind keeps the classes). */
const AVATAR_COLOURS = ['bg-navy-600', 'bg-sky-600', 'bg-teal-600', 'bg-emerald-600', 'bg-amber-600', 'bg-rose-600', 'bg-violet-600', 'bg-slate-600'];

const TIME_ZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Australia/Sydney',
];

const ReadOnly: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="py-2.5 border-b border-slate-100 last:border-0">
    <div className="text-2xs font-semibold text-slate-500 uppercase tracking-wider">{label}</div>
    <div className="text-[13px] text-slate-800 mt-0.5">{children}</div>
  </div>
);

/**
 * My profile: users change their own basic details (name, job title, department, phone, time zone, avatar colour).
 * Email, role, organisation and brand access are managed by the administrator and only shown here.
 */
export const ProfilePage: React.FC = () => {
  const { user, updateProfile } = useAuth();
  const { brands, showToast } = usePersona();

  const initial = useMemo(
    () => ({
      name: user?.name || '',
      roleTitle: user?.roleTitle || '',
      department: user?.department || '',
      phone: user?.phone || '',
      timeZone: user?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      avatarBg: user?.avatarBg || 'bg-navy-600',
    }),
    [user]
  );
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setForm(initial), [initial]);

  if (!user) return null;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  const dirty = (Object.keys(form) as (keyof typeof form)[]).some(k => form[k].trim() !== initial[k]);
  const problems = {
    name: !form.name.trim() ? 'Enter your name.' : '',
    roleTitle: !form.roleTitle.trim() ? 'Enter your job title.' : '',
    phone: form.phone.trim() && !/^[+()\d\s.-]{6,20}$/.test(form.phone.trim()) ? 'Use digits, spaces and + ( ) - only.' : '',
  };
  const invalid = Object.values(problems).some(Boolean);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (invalid || !dirty) return;
    setSaving(true);
    setError('');
    try {
      await updateProfile(form);
      showToast('Profile saved', 'success');
    } catch (err: any) {
      setError(err?.message || 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const zones = TIME_ZONES.includes(form.timeZone) || !form.timeZone ? TIME_ZONES : [form.timeZone, ...TIME_ZONES];
  const brandNames = (user.assignedBrands || []).map(id => brands.find(b => b.id === id)?.name.split(/[ (]/)[0] || id);

  return (
    <div className="space-y-6">
      <PageHeader icon={<UserCircle />} title="My profile" description="Your basic details. Your role, email and access are managed by your administrator." />

      <div className="grid lg:grid-cols-3 gap-6 items-start">
        <Card className="lg:col-span-2">
          <form onSubmit={save} className="space-y-5">
            <CardHeader title="Basic details" description="Shown across the portal, for example on approvals and in the audit log." />

            <div className="flex items-center gap-4">
              <div className={`w-14 h-14 rounded-full ${form.avatarBg} text-white flex items-center justify-center text-xl font-semibold shrink-0`}>
                {(form.name.trim() || user.name).charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">Avatar colour</div>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Avatar colour">
                  {AVATAR_COLOURS.map(c => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={form.avatarBg === c}
                      aria-label={c.replace('bg-', '').replace('-600', '')}
                      onClick={() => setForm(f => ({ ...f, avatarBg: c }))}
                      className={`w-7 h-7 rounded-full ${c} flex items-center justify-center ring-offset-2 ${form.avatarBg === c ? 'ring-2 ring-navy-500' : 'hover:ring-2 hover:ring-slate-300'}`}
                    >
                      {form.avatarBg === c && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Full name" htmlFor="p-name" required error={problems.name}>
                <Input id="p-name" value={form.name} onChange={set('name')} invalid={!!problems.name} autoComplete="name" />
              </Field>
              <Field label="Job title" htmlFor="p-title" required error={problems.roleTitle}>
                <Input id="p-title" value={form.roleTitle} onChange={set('roleTitle')} invalid={!!problems.roleTitle} autoComplete="organization-title" />
              </Field>
              <Field label="Department" htmlFor="p-dept">
                <Input id="p-dept" value={form.department} onChange={set('department')} />
              </Field>
              <Field label="Phone" htmlFor="p-phone" error={problems.phone} hint="Optional">
                <Input id="p-phone" type="tel" value={form.phone} onChange={set('phone')} invalid={!!problems.phone} autoComplete="tel" placeholder="+1 555 010 0000" />
              </Field>
              <Field label="Time zone" htmlFor="p-tz" hint="Used for dates and times you see.">
                <Select id="p-tz" value={form.timeZone} onChange={set('timeZone')}>
                  {zones.map(z => (
                    <option key={z} value={z}>
                      {z.replace(/_/g, ' ')}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {error && <Notice tone="error">{error}</Notice>}

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
              <Button onClick={() => setForm(initial)} disabled={!dirty || saving}>
                Discard changes
              </Button>
              <Button type="submit" variant="primary" loading={saving} disabled={!dirty || invalid}>
                Save changes
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="Account" icon={<Lock className="w-4 h-4" />} description="Managed by your administrator." />
          <div className="mt-3">
            <ReadOnly label="Email">{user.email || 'Not set'}</ReadOnly>
            <ReadOnly label="Role">
              <Badge tone="navy">{roleLabel(user.role)}</Badge>
            </ReadOnly>
            <ReadOnly label="Organisation">{user.organization}</ReadOnly>
            <ReadOnly label="Brand access">{brandNames.length ? brandNames.join(', ') : 'All brands'}</ReadOnly>
          </div>
          <p className="text-2xs text-slate-500 mt-3">To change any of these, or to remove your account, contact your Tagging360 administrator.</p>
        </Card>
      </div>
    </div>
  );
};
