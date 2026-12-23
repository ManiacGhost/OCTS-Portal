import React from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { EmailAsset } from '../../services/assets/emailAssets';

const Line: React.FC<{ k: string; v?: string }> = ({ k, v }) =>
  v ? (
    <div className="grid grid-cols-[110px_1fr] gap-2 py-1 border-b border-slate-100 last:border-0">
      <span className="text-2xs font-semibold text-slate-500 uppercase tracking-wider pt-0.5">{k}</span>
      <span className="text-2xs text-slate-800 whitespace-pre-line break-words">{v}</span>
    </div>
  ) : null;

/** An email asset's details from the asset library (read-only): what the email will say. */
export const EmailAssetCard: React.FC<{ assetId: string; asset: EmailAsset | null | undefined; compact?: boolean }> = ({ assetId, asset, compact }) => {
  if (asset === undefined)
    return (
      <p className="text-2xs text-slate-500 inline-flex items-center gap-1">
        <Loader2 className="w-3 h-3 animate-spin" /> Loading asset {assetId}…
      </p>
    );
  if (!asset)
    return (
      <div className="text-2xs text-slate-600 bg-slate-50 border border-dashed border-slate-300 rounded-lg px-3 py-2">
        No email content for asset <span className="font-mono font-bold">{assetId}</span> in the asset library (public/email-assets).
      </div>
    );
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <span className="inline-flex items-center gap-1.5 text-2xs font-bold text-navy-800">
          <FileText className="w-3.5 h-3.5" /> {asset.name}
        </span>
        <span className="text-2xs text-slate-500">
          <span className="font-mono font-bold text-slate-700">{asset.assetId}</span>
          {asset.version ? ` · v${asset.version}` : ''}
          {asset.status ? ` · ${asset.status}` : ''}
          {asset.approvedOn ? ` ${asset.approvedOn}` : ''}
        </span>
      </div>
      <Line k="Subject" v={asset.subject} />
      <Line k="Preview text" v={asset.previewText} />
      {!compact && <Line k="Heading" v={asset.heading} />}
      {!compact && <Line k="Message" v={asset.message} />}
      <Line k="Button" v={asset.buttonText} />
      {!compact && <Line k="Safety info" v={asset.safetyText} />}
    </div>
  );
};
