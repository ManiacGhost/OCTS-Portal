import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Activity, Plus, ListChecks, CloudUpload, AlertTriangle } from 'lucide-react';
import { Cm360BulkExportDialog, useExportData } from '../components/common/Cm360BulkExport';
import { useCm360ExportStates } from '../services/cm360/exportStatus';
import { useAuth } from '../auth/AuthContext';
import { canAuthor } from '../auth/permissions';
import { usePersona } from '../context/PersonaContext';
import { TacticList } from '../components/common/TacticList';
import { hasTactic, isApproved } from '../data/approvalStatus';
import {
  CampaignList,
  CampaignStatusFilter,
  matchesStatus,
} from '../components/common/CampaignsByChannel';
import { Button, PageHeader, Notice, Tabs, StatTile, Card, EmptyState } from '../components/ui';

interface Stat {
  label: string;
  value: string | number;
  hint?: string;
  /** When set, clicking the tile filters the campaign list below to this status. */
  filter?: CampaignStatusFilter;
}

// the number takes the colour of its status flag in the listing
const STAT_COLOR: Record<string, string> = {
  submitted: 'text-amber-600',
  approved: 'text-emerald-600',
  rejected: 'text-red-600',
  draft: 'text-slate-500',
};

export const OverviewPage: React.FC = () => {
  const { user } = useAuth();
  const [exportOpen, setExportOpen] = useState(false);
  const exportStates = useCm360ExportStates(useExportData());
  const changedSinceExport = Object.entries(exportStates).filter(([, v]) => v.state === 'changed').map(([id]) => id);
  const navigate = useNavigate();
  const { isLoading, campaigns, analytics, agencies, personas, keyMessages, auditLogs } = usePersona();

  const [statusFilter, setStatusFilter] = useState<CampaignStatusFilter>('all');
  const [listTab, setListTab] = useState<'campaigns' | 'tactics'>('campaigns');

  if (!user) return null;

  if (isLoading) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 text-slate-500">
        <RefreshCw className="w-7 h-7 animate-spin text-navy-600" />
        <p className="text-xs font-semibold">Loading your overview…</p>
      </div>
    );
  }

  // extra-tactic records are tactics, not campaigns
  const topLevel = campaigns.filter(c => !c.parentCampaignId);
  const countFor = (f: CampaignStatusFilter) => topLevel.filter(c => matchesStatus(c, f)).length;

  let stats: Stat[] = [];
  switch (user.role) {
    case 'agency':
      stats = [
        { label: 'All my campaigns', value: topLevel.length, hint: 'Everything I have created', filter: 'all' },
        { label: 'Pending review', value: countFor('submitted'), hint: "Waiting for Brand's action", filter: 'submitted' },
        { label: 'Approved', value: countFor('approved'), hint: 'Ready to run', filter: 'approved' },
        { label: 'Rejected', value: countFor('rejected'), hint: 'Sent back to me', filter: 'rejected' },
        { label: 'Drafts', value: countFor('draft'), hint: 'Not submitted yet', filter: 'draft' },
      ];
      break;
    case 'marketer':
      stats = [
        { label: 'All campaigns', value: topLevel.length, hint: 'Across every agency', filter: 'all' },
        { label: 'Awaiting my approval', value: countFor('submitted'), hint: 'Action needed', filter: 'submitted' },
        { label: 'Approved', value: countFor('approved'), hint: 'Signed off', filter: 'approved' },
        { label: 'Rejected', value: countFor('rejected'), hint: 'Sent back to agency', filter: 'rejected' },
      ];
      break;
    case 'analytics':
      stats = [
        { label: 'All campaigns', value: topLevel.length, hint: 'Across every agency', filter: 'all' },
        { label: 'Overall compliance', value: analytics ? `${analytics.overallComplianceRate}%` : '-', hint: 'Target > 95%' },
        { label: 'Open discrepancies', value: analytics ? analytics.recentDiscrepancies.filter(d => !d.resolved).length : 0, hint: 'Needs resolution' },
        { label: 'Active agencies', value: analytics?.activeAgencies ?? agencies.length, hint: 'Partner agencies' },
      ];
      break;
    case 'superadmin':
      stats = [
        { label: 'All campaigns', value: topLevel.length, hint: 'Across every agency', filter: 'all' },
        { label: 'Partner agencies', value: agencies.length, hint: 'Onboarded' },
        { label: 'Marketer/Admin', value: personas.filter(p => p.role === 'marketer').length, hint: 'Brand approvers' },
        { label: 'Master topics', value: keyMessages.length, hint: 'Taxonomy categories' },
      ];
      break;
  }

  const activity = auditLogs.slice(0, 4);

  const tacticCount = campaigns.filter(c => hasTactic(c) && isApproved(c.status)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<ListChecks />}
        title="Campaigns"
        description="Campaigns with their approval status, and their tactics."
        actions={
          canAuthor(user.role) && (
            <>
              <Button icon={<CloudUpload className="w-4 h-4" />} onClick={() => setExportOpen(true)}>
                Export to CM360
              </Button>
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => navigate('/campaigns/new')}>
                Create campaign
              </Button>
            </>
          )
        }
      />

      {/* campaigns changed after their last CM360 export */}
      {canAuthor(user.role) && changedSinceExport.length > 0 && (
        <Notice tone="warning" icon={<AlertTriangle className="w-4 h-4" />}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-semibold">
                {changedSinceExport.length} campaign{changedSinceExport.length === 1 ? ' has' : 's have'} changed since the last CM360 export.
              </span>{' '}
              CM360 does not have these changes yet.
            </span>
            <Button size="sm" icon={<CloudUpload className="w-3.5 h-3.5" />} onClick={() => setExportOpen(true)}>
              Export changes
            </Button>
          </div>
        </Notice>
      )}
      {exportOpen && <Cm360BulkExportDialog onClose={() => setExportOpen(false)} />}

      {/* headline numbers; the status ones filter the list below */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 gap-3 ${stats.length > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
        {stats.map(s => (
          <StatTile
            key={s.label}
            label={s.label}
            value={s.value}
            hint={s.hint}
            valueClass={s.filter ? STAT_COLOR[s.filter] || 'text-slate-900' : 'text-slate-900'}
            active={!!s.filter && statusFilter === s.filter}
            onClick={
              s.filter
                ? () => {
                    setStatusFilter(s.filter!);
                    setListTab('campaigns');
                  }
                : undefined
            }
          />
        ))}
      </div>

      {/* campaign listing / tactic listing */}
      <div className="space-y-3">
        <Tabs
          label="Listing"
          value={listTab}
          onChange={setListTab}
          tabs={[
            { key: 'campaigns', label: 'Campaigns', count: topLevel.length },
            { key: 'tactics', label: 'Tactics', count: tacticCount },
          ]}
        />
        {listTab === 'campaigns' ? (
          <CampaignList campaigns={campaigns} statusFilter={statusFilter} onStatusFilterChange={setStatusFilter} />
        ) : (
          <TacticList campaigns={campaigns} />
        )}
      </div>

      {/* recent activity: superadmin only */}
      {user.role === 'superadmin' && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-slate-400" />
            Recent activity
          </h2>
          <Card padded={false} className="divide-y divide-slate-100">
            {activity.length === 0 && <EmptyState title="No recent activity" />}
            {activity.map(log => (
              <div key={log.id} className="px-4 py-3 space-y-0.5">
                <div className="text-2xs font-mono font-semibold text-navy-700">{log.action}</div>
                <div className="text-[13px] text-slate-700">{log.details}</div>
                <div className="text-2xs text-slate-400">
                  {log.user} · {log.timestamp}
                </div>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
};
