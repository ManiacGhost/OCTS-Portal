import React, { useRef, useState } from 'react';
import { Card, EmptyState, fieldClass, buttonClass, Label } from '../ui';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Inbox, Link2, Pencil, Search } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { canAuthor } from '../../auth/permissions';
import { usePersona } from '../../context/PersonaContext';
import { CampaignTaxonomy } from '../../types';
import { hasTactic, tacticStatusOf, isApproved, tacticCode, campaignIdOf, channelLabel } from '../../data/approvalStatus';
import { CampaignFlag } from './StatusFlags';
import { fuzzyFilter } from './fuzzy';
import { CampaignDetailModal } from './CampaignsByChannel';
import { Pagination, usePaged, useFitRows } from './Pagination';

/**
 * The tactic listing — every campaign that has a tactic, one row per tactic. Tactics are where a
 * channel lives, so this is where the channel filter is. Newest first, with a fuzzy search box.
 */
export const TacticList: React.FC<{ campaigns: CampaignTaxonomy[] }> = ({ campaigns }) => {
  const { channels, brands } = usePersona();
  const { user } = useAuth();
  const navigate = useNavigate();
  const canUtm = !!user && user.role !== 'superadmin';
  const isAgency = canAuthor(user?.role);
  const [channel, setChannel] = useState('all');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<CampaignTaxonomy | null>(null);

  const brandName = (id: string) => brands.find(b => b.id === id)?.name?.split(' ')[0] || id || '-';
  const withTactic = campaigns
    // only tactics of approved campaigns are listed
    .filter(c => hasTactic(c) && isApproved(c.status))
    .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));

  const inChannel = channel === 'all' ? withTactic : withTactic.filter(c => c.channelId === channel);
  const searchText = (c: CampaignTaxonomy) =>
    [brandName(c.brandId), c.campaignName, channelLabel(c), c.subChannel, c.tactic?.publisher, c.tactic?.placement,
      c.assetId, tacticCode(c), c.tactic?.landingPageUrl, tacticStatusOf(c)].join(' ');
  const visible = query.trim() ? fuzzyFilter(inChannel, query, searchText, true).map(r => r.item) : inChannel;
  const listRef = useRef<HTMLDivElement>(null);
  const pageSize = useFitRows(listRef, 6);
  const paged = usePaged<CampaignTaxonomy>(visible, pageSize, `${channel}|${query}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search tactics…"
            aria-label="Search tactics"
            className={fieldClass(false, 'pl-9')}
          />
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="tactic-channel" className="mb-0 text-slate-500">Channel</Label>
          <select
            id="tactic-channel"
            value={channel}
            onChange={e => setChannel(e.target.value)}
            className={fieldClass(false, 'w-auto pr-8')}
          >
            <option value="all">All channels ({withTactic.length})</option>
            {channels.map(ch => (
              <option key={ch.id} value={ch.id}>
                {ch.name} ({withTactic.filter(c => c.channelId === ch.id).length})
              </option>
            ))}
          </select>
        </div>
      </div>

      {visible.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={<Inbox className="w-5 h-5" />}
            title={query.trim() ? `No tactics match “${query.trim()}”` : 'No tactics in this view'}
            description={query.trim() ? 'Try a shorter search, or another channel.' : 'Tactics appear here once they are added to an approved campaign.'}
          />
        </Card>
      ) : (
        <div ref={listRef} className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="divide-y divide-slate-100">
          {paged.items.map(c => {
            return (
              <div key={c.id} data-row className="group flex items-center gap-2 pr-3 hover:bg-slate-100 transition-colors">
                <button
                  type="button"
                  onClick={() => setDetail(c)}
                  title="View full details"
                  className="flex-1 min-w-0 flex items-center justify-between gap-3 pl-4 pr-1 py-2.5 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-slate-900 truncate group-hover:text-navy-800">
                      <span>{channelLabel(c) || '-'}</span>
                      {c.subChannel && <span className="text-slate-500 font-medium"> · {c.subChannel}</span>}
                      <span className="text-slate-400 font-normal"> · </span>
                      {c.tactic?.publisher || 'Publisher not set'}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                      <span className="text-2xs text-slate-400 shrink-0">Campaign</span>
                      <span className="text-2xs font-medium text-slate-700 truncate">
                        {brandName(c.brandId)} · {c.campaignName} <span className="font-mono text-slate-400">({campaignIdOf(c)})</span>
                      </span>
                      <CampaignFlag status={c.status} />
                    </div>
                    <div className="text-2xs text-slate-500 truncate mt-0.5">
                      <span className="font-mono font-semibold text-slate-700">{tacticCode(c)}</span>
                      {c.assetId && <span className="font-mono"> · {c.assetId}</span>}
                      {c.tactic?.startDate && <span>{' · '}{c.tactic.startDate} → {c.tactic.endDate}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!isApproved(c.status) && <span className="text-2xs text-slate-400">Awaiting campaign approval</span>}
                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500" />
                  </div>
                </button>
                {isAgency && (
                  <button
                    type="button"
                    onClick={() => navigate(`/campaigns/${c.id}/tactic`)}
                    title="Edit this tactic"
                    className={buttonClass('secondary', 'xs', 'shrink-0')}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Edit</span>
                  </button>
                )}
                {canUtm && (
                  <button
                    type="button"
                    onClick={() => navigate(`/utm?tactic=${c.id}`)}
                    title="Open in the UTM Generator"
                    className={buttonClass('secondary', 'xs', 'shrink-0')}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">UTM Generator</span>
                  </button>
                )}
              </div>
            );
          })}
          </div>
          <div className="px-4 py-1 border-t border-slate-100">
            <Pagination {...paged} noun="tactics" onPage={paged.setPage} />
          </div>
        </div>
      )}

      {detail && <CampaignDetailModal campaign={detail} onClose={() => setDetail(null)} />}
    </div>
  );
};
