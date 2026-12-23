import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, FolderOpen, Search, Upload, X, Mail, RefreshCw } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { canAuthor } from '../auth/permissions';
import { usePersona } from '../context/PersonaContext';
import { useAssetLibrary, uploadAsset, LibraryAsset, ACCEPT, MAX_UPLOAD_BYTES, formatBytes, KIND_LABEL } from '../services/assets/assetLibrary';
import { AssetBanner } from '../components/common/AssetBanner';
import { Button, Card, EmptyState, Field, Input, Notice, PageHeader, Tabs, fieldClass } from '../components/ui';
import { useRecordHighlight } from '../components/common/recordHighlight';

type KindFilter = 'all' | LibraryAsset['kind'];

const Thumb: React.FC<{ a: LibraryAsset }> = ({ a }) =>
  a.kind === 'image' && a.fileUrl ? (
    <img src={a.fileUrl} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
  ) : a.kind === 'email' && a.thumbUrl ? (
    <img src={a.thumbUrl} alt="" loading="lazy" className="max-h-full max-w-full object-contain rounded" />
  ) : a.kind === 'pdf' ? (
    <FileText className="w-9 h-9 text-red-400" />
  ) : (
    <Mail className="w-9 h-9 text-navy-400" />
  );

/** Upload one file into the library. */
export const UploadDialog: React.FC<{ initialId?: string; onClose: () => void; onDone: (a: LibraryAsset) => void }> = ({ initialId, onClose, onDone }) => {
  const { user } = useAuth();
  const { activeBrand } = usePersona();
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [assetId, setAssetId] = useState(initialId || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const brand = activeBrand?.name.split(/[ (®]/)[0] || '';

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) return setPreview('');
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (f: File | undefined) => {
    setError('');
    if (!f) return;
    if (!ACCEPT.split(',').includes(f.type)) return setError('Use a PNG, JPG, GIF, WebP or PDF file.');
    if (f.size > MAX_UPLOAD_BYTES) return setError(`The file is ${formatBytes(f.size)}; the limit is 4 MB.`);
    setFile(f);
    if (!name) setName(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      onDone(await uploadAsset(file, { name, assetId: assetId.trim() || undefined, brand, uploadedBy: user?.name || 'User' }));
    } catch (err: any) {
      setError(err?.message || 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="upload-title">
      <form onSubmit={submit} className="w-full max-w-lg bg-white rounded-2xl shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 id="upload-title" className="text-[15px] font-semibold text-slate-900">Upload an asset</h2>
          <button type="button" onClick={onClose} aria-label="Close" className={`${'w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100'}`}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              pick(e.dataTransfer.files?.[0]);
            }}
            onClick={() => inputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 hover:border-navy-400 bg-slate-50 h-40 flex items-center justify-center text-center p-4 transition-colors"
          >
            {file ? (
              preview ? (
                <img src={preview} alt="" className="max-h-full max-w-full object-contain rounded" />
              ) : (
                <span className="flex flex-col items-center gap-1 text-xs text-slate-600">
                  <FileText className="w-8 h-8 text-red-400" />
                  {file.name} · {formatBytes(file.size)}
                </span>
              )
            ) : (
              <span className="flex flex-col items-center gap-1.5 text-xs text-slate-500">
                <Upload className="w-6 h-6 text-slate-400" />
                <span>
                  <span className="font-semibold text-navy-700">Choose a file</span> or drop it here
                </span>
                <span className="text-2xs text-slate-400">PNG, JPG, GIF, WebP or PDF, up to 4 MB</span>
              </span>
            )}
            <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" onChange={e => pick(e.target.files?.[0])} />
          </div>

          <Field label="Asset name" htmlFor="up-name" required>
            <Input id="up-name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Yescarta 2L LBCL banner 728x90" />
          </Field>
          <Field label="Asset ID" htmlFor="up-id" hint={`Leave empty to number it automatically (e.g. US-${(brand.slice(0, 3) || 'AST').toUpperCase()}-00001). Use the Veeva ID if it has one.`}>
            <Input id="up-id" value={assetId} onChange={e => setAssetId(e.target.value)} className="font-mono" placeholder="Automatic" />
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!file || !name.trim()} icon={<Upload className="w-4 h-4" />}>
            Upload
          </Button>
        </div>
      </form>
    </div>
  );
};

/** Asset library: every file a creative can point to, with its preview. */
export const AssetLibraryPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = usePersona();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const lib = useAssetLibrary();
  const [kind, setKind] = useState<KindFilter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const author = canAuthor(user?.role);
  const uploading = author && params.get('upload') === '1';
  const returnTo = params.get('returnTo');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lib.assets.filter(a => (kind === 'all' || a.kind === kind) && (!q || `${a.assetId} ${a.name} ${a.fileName || ''}`.toLowerCase().includes(q)));
  }, [lib.assets, kind, query]);
  const count = (k: KindFilter) => lib.assets.filter(a => k === 'all' || a.kind === k).length;
  // a link to one asset (?highlight=<asset ID>) flashes its tile
  useRecordHighlight<LibraryAsset>({
    items: visible,
    keyOf: a => a.assetId,
    reveal: () => {
      setQuery('');
      setKind('all');
    },
  });

  const closeUpload = () => {
    params.delete('upload');
    params.delete('assetId');
    setParams(params, { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<FolderOpen />}
        title="Asset library"
        description="Banners, images and documents your creatives use. Upload a file once; every creative with its asset ID shows it."
        actions={
          author && (
            <Button
              variant="primary"
              icon={<Upload className="w-4 h-4" />}
              onClick={() => {
                params.set('upload', '1');
                setParams(params);
              }}
            >
              Upload asset
            </Button>
          )
        }
      />

      {lib.error && (
        <Notice tone="warning">
          {lib.error} Uploaded files cannot be listed right now; the built-in email assets are still shown.
        </Notice>
      )}

      {selected && <AssetBanner assetId={selected} />}

      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label="Asset type"
          value={kind}
          onChange={setKind}
          tabs={[
            { key: 'all', label: 'All', count: count('all') },
            { key: 'image', label: 'Images', count: count('image') },
            { key: 'pdf', label: 'PDFs', count: count('pdf') },
            { key: 'email', label: 'Emails', count: count('email') },
          ]}
        />
        <div className="relative w-full sm:w-72 sm:ml-auto">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search assets…" aria-label="Search assets" className={fieldClass(false, 'pl-9')} />
        </div>
      </div>

      {lib.loading && !lib.assets.length ? (
        <Card className="flex items-center justify-center gap-2 text-xs text-slate-500 py-10">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading the asset library…
        </Card>
      ) : visible.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={<FolderOpen className="w-5 h-5" />}
            title={query || kind !== 'all' ? 'No assets match' : 'The library is empty'}
            description={query || kind !== 'all' ? 'Try another search or type.' : 'Upload a banner or document to use it on creatives.'}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {visible.map(a => {
            const on = selected === a.assetId;
            return (
              <button
                key={a.assetId}
                data-record-key={a.assetId}
                type="button"
                onClick={() => setSelected(on ? null : a.assetId)}
                aria-pressed={on}
                className={`group text-left bg-white border rounded-2xl overflow-hidden shadow-sm transition-colors ${on ? 'border-navy-500 ring-1 ring-navy-500' : 'border-slate-200 hover:border-navy-300'}`}
              >
                <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center p-3 overflow-hidden">
                  <Thumb a={a} />
                </div>
                <div className="px-3 py-2.5 border-t border-slate-100">
                  <div className="text-[13px] font-semibold text-slate-900 truncate group-hover:text-navy-800" title={a.name}>
                    {a.name}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="font-mono text-2xs text-slate-500 truncate">{a.assetId}</span>
                    <span className="text-2xs text-slate-400 shrink-0">{a.kind === 'email' ? KIND_LABEL.email : `${KIND_LABEL[a.kind]} · ${formatBytes(a.size)}`}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {uploading && (
        <UploadDialog
          initialId={params.get('assetId') || undefined}
          onClose={closeUpload}
          onDone={a => {
            showToast(`Asset ${a.assetId} uploaded.`, 'success');
            if (returnTo) navigate(returnTo.startsWith('/') ? returnTo : '/creatives');
            else {
              closeUpload();
              setSelected(a.assetId);
            }
          }}
        />
      )}
    </div>
  );
};
