import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FileText, ImageOff, Loader2, Mail, Upload } from 'lucide-react';
import { useLibraryAsset, formatBytes, KIND_LABEL, LibraryAsset } from '../../services/assets/assetLibrary';
import { useEmailAsset } from '../../services/assets/emailAssets';
import { emailHtmlForAsset } from '../../services/brevo/client';
import { Badge, buttonClass } from '../ui';

/** A built-in email asset, drawn as the email itself (scaled down, read-only). */
const EmailThumb: React.FC<{ assetId: string }> = ({ assetId }) => {
  const e = useEmailAsset(assetId);
  if (e === undefined) return <Loader2 className="w-5 h-5 animate-spin text-slate-400" />;
  if (!e) return <Mail className="w-8 h-8 text-slate-300" />;
  const html = emailHtmlForAsset(e, { buttonUrl: e.buttonText ? '#' : '' });
  return (
    // a 600px email shown at half size; the frame cannot run script or be clicked
    <div className="relative w-[300px] h-full overflow-hidden pointer-events-none" aria-hidden="true">
      <iframe title={`Email ${assetId}`} srcDoc={html} sandbox="" className="absolute top-0 left-0 w-[600px] h-[900px] origin-top-left scale-50 bg-white" />
    </div>
  );
};

const Preview: React.FC<{ a: LibraryAsset }> = ({ a }) => {
  if (a.kind === 'image' && a.fileUrl)
    return <img src={a.fileUrl} alt={a.name} loading="lazy" className="max-h-full max-w-full object-contain rounded-md shadow-sm" />;
  if (a.kind === 'email') return <EmailThumb assetId={a.assetId} />;
  return (
    <div className="flex flex-col items-center gap-2 text-slate-500">
      <FileText className="w-10 h-10 text-red-400" />
      <span className="text-2xs font-semibold">PDF document</span>
    </div>
  );
};

const Meta: React.FC<{ k: string; children: React.ReactNode }> = ({ k, children }) => (
  <div className="min-w-0">
    <dt className="text-2xs text-slate-500">{k}</dt>
    <dd className="text-[13px] text-slate-800 truncate">{children}</dd>
  </div>
);

/**
 * The asset behind an asset ID, as a banner: a large preview on the left, what it is on the right. Shown when a
 * creative is opened and when an asset is picked for a new creative.
 */
export const AssetBanner: React.FC<{ assetId?: string; className?: string }> = ({ assetId, className = '' }) => {
  const a = useLibraryAsset(assetId);
  const frame = `flex flex-col sm:flex-row bg-white border border-slate-200 rounded-2xl overflow-hidden ${className}`;

  if (!assetId) return null;
  if (a === undefined)
    return (
      <div className={`${frame} items-center gap-2 px-4 py-6 text-xs text-slate-500`}>
        <Loader2 className="w-4 h-4 animate-spin" /> Loading asset {assetId}…
      </div>
    );
  if (!a)
    return (
      <div className={`${frame} sm:items-center gap-3 px-4 py-4`}>
        <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
          <ImageOff className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-slate-800">
            No file for <span className="font-mono">{assetId}</span> in the asset library yet
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Upload it with this asset ID and it shows here, on the creative and wherever the creative is used.</p>
        </div>
        <Link to={`/assets?upload=1&assetId=${encodeURIComponent(assetId)}`} className={buttonClass('secondary', 'sm', 'shrink-0')}>
          <Upload className="w-3.5 h-3.5" /> Upload asset
        </Link>
      </div>
    );

  return (
    <div className={frame}>
      <div className="sm:w-[340px] h-56 shrink-0 bg-slate-100 border-b sm:border-b-0 sm:border-r border-slate-200 flex items-center justify-center p-3 overflow-hidden">
        <Preview a={a} />
      </div>
      <div className="flex-1 min-w-0 p-4 flex flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="navy">{KIND_LABEL[a.kind]}</Badge>
          <span className="font-mono text-2xs text-slate-500">{a.assetId}</span>
        </div>
        <h4 className="text-[15px] font-semibold text-slate-900 mt-1.5 break-words">{a.name}</h4>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 mt-3">
          {a.kind === 'email' ? (
            <>
              <Meta k="Source">Email asset library</Meta>
              <Meta k="Used for">Email campaigns (Brevo)</Meta>
            </>
          ) : (
            <>
              <Meta k="File">{a.fileName}</Meta>
              <Meta k="Size">{formatBytes(a.size)}</Meta>
              <Meta k="Uploaded by">{a.uploadedBy}</Meta>
              <Meta k="Uploaded">{a.uploadedAt ? new Date(a.uploadedAt).toLocaleDateString() : ''}</Meta>
            </>
          )}
        </dl>
        {a.fileUrl && (
          <div className="mt-auto pt-3">
            <a href={a.fileUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
              <ExternalLink className="w-3.5 h-3.5" /> Open full size
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
