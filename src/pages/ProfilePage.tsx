import React, { useEffect, useMemo, useRef, useState } from 'react';
import { UserCircle, Lock, Check, Camera, Trash2 } from 'lucide-react';
import { UserAvatar, toAvatarDataUrl } from '../components/common/UserAvatar';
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
 * My profile: users change their own basic details (name, job title, department, phone, time zone, photo and avatar colour).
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
      avatarUrl: user?.avatarUrl || '',
    }),
    [user]
  );
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [reading, setReading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setForm(initial), [initial]);

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError('');
    setReading(true);
    try {
      const avatarUrl = await toAvatarDataUrl(file);
      setForm(f => ({ ...f, avatarUrl }));
    } catch (err: any) {
      setPhotoError(err?.message || "That image couldn't be used.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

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

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault();
                  pickPhoto(e.dataTransfer.files?.[0]);
                }}
                className="group relative w-20 h-20 rounded-full shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-navy-500 focus-visible:ring-offset-2"
                aria-label={form.avatarUrl ? 'Change your photo' : 'Upload a photo'}
                title={form.avatarUrl ? 'Change your photo (or drop an image here)' : 'Upload a photo (or drop an image here)'}
              >
                <UserAvatar user={{ name: form.name.trim() || user.name, avatarBg: form.avatarBg, avatarUrl: form.avatarUrl }} className="w-20 h-20 text-2xl" />
                <span className="absolute inset-0 rounded-full bg-slate-900/45 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition">
                  <Camera className="w-5 h-5" />
                </span>
              </button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={e => pickPhoto(e.target.files?.[0])} />
              <div className="space-y-2.5 min-w-0">
                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">Profile photo</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" icon={<Camera className="w-3.5 h-3.5" />} loading={reading} onClick={() => fileRef.current?.click()}>
                      {form.avatarUrl ? 'Change photo' : 'Upload photo'}
                    </Button>
                    {form.avatarUrl && (
                      <Button type="button" size="sm" variant="ghost" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setForm(f => ({ ...f, avatarUrl: '' }))}>
                        Remove photo
                      </Button>
                    )}
                  </div>
                  <p className={`text-2xs mt-1 ${photoError ? 'text-red-600' : 'text-slate-400'}`}>
                    {photoError || 'JPEG, PNG, WebP or GIF. It is cropped to a square from the centre.'}
                  </p>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">Avatar colour{form.avatarUrl ? ' (shown when there is no photo)' : ''}</div>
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
