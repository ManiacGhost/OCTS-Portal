export type UserRole = 'agency' | 'marketer' | 'analytics' | 'superadmin';

export interface UserPersona {
  id: string;
  name: string;
  email?: string;
  role: UserRole;
  roleTitle: string;
  department: string;
  organization: string;
  avatarBg: string;
  /** the user's photo, a small square JPEG as a data URL; the initial on avatarBg is shown without one */
  avatarUrl?: string;
  badgeColor: string;
  description: string;
  primaryTasks: string[];
  permissions: string[];
  status?: 'active' | 'inactive' | 'suspended';
  /** basic details the user edits on My profile */
  phone?: string;
  timeZone?: string;
  assignedBrands?: string[];
  assignedTherapeuticAreas?: string[];
  createdAt?: string;
}

export interface AgencyPartner {
  id: string;
  name: string;
  code: string;
  contactEmail: string;
  primaryContact: string;
  assignedBrands: string[];
  assignedTherapeuticAreas: string[];
  status: 'active' | 'pending' | 'suspended';
  regionScope: string;
  activeUsersCount: number;
  campaignsCount: number;
  complianceScore: number;
  onboardedDate: string;
}

export interface TherapeuticArea {
  id: string;
  code: string;
  name: string;
  description: string;
  brands: string[];
}

export interface Brand {
  id: string;
  code: string;
  name: string;
  therapeuticAreaId: string;
  indication: string;
}

// Master Commercial Taxonomy Terminology: Topic & Subtopic Classification
export interface Topic {
  id: string;
  code: string;
  name: string;
  description: string;
  subtopics: Subtopic[];
  subcategories: Subtopic[]; // Alias for backward compatibility
}

export interface Subtopic {
  id: string;
  code: string;
  name: string;
  description: string;
  status: 'active' | 'deprecated' | 'draft';
  targetAudience: string[];
}

export interface AutoTagResult {
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  subcategoryId: string;
  subcategoryCode: string;
  subcategoryName: string;
  confidenceScore: number;
  matchedKeywords: string[];
  suggestedTaxonomyString: string;
}

// Backward compatibility aliases
export type KeyMessageCategory = Topic;
export type KeyMessageSubcategory = Subtopic;

export type MediaChannelType = 'Digital' | 'Social' | 'Search' | 'Email' | 'IVA' | 'Website';

export interface ChannelTaxonomy {
  id: string;
  code: string;
  name: string;
  /** Sub-channels available under this channel (e.g. Meta, TikTok for Social). */
  formats: string[];
  downstreamPlatform: string;
}

export interface ProgramOverview {
  id: string;
  programName: string;
  programCode: string;
  code?: string;
  agencyOwner?: string;
  market?: string;
  therapeuticArea: string;
  brand: string;
  campaignCount: number;
  tacticCount: number;
  status: string;
  description: string;
}

export interface CampaignTaxonomy {
  id: string;
  campaignName: string;
  campaignCode: string;
  therapeuticAreaId: string;
  brandId: string;
  keyMessageCategoryId: string; // Topic ID
  keyMessageSubcategoryId: string; // Subtopic ID
  channelId: string;
  format: string;
  /** Approved-formula channel + sub-channel used by the Campaign Builder. */
  channelType?: MediaChannelType;
  subChannel?: string;
  /** Promotional-asset identifier and the tactic it runs under — the starting point of every
   *  Campaign Builder flow, captured before the campaign context itself. Mirrored into
   *  `formulaInputs.aset_id` / `formulaInputs.tact_id` (the matching C360 dimension codes) so
   *  they auto-populate the Tagging Strategy / Code & UTM Generator. */
  assetId?: string;
  tacticId?: string;
  /** Raw field values captured while building the taxonomy string. */
  formulaInputs?: Record<string, string>;
  targetAudience: string;
  region: string;
  quarter: string;
  agencyOwner: string;
  marketerOwner: string;
  status: 'draft' | 'submitted' | 'approved' | 'rejected' | 'active';
  complianceScore: number;
  taxonomyString: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  contentAssetUrl?: string;
  createdAt: string;
  updatedAt: string;
  notes?: string;
  /** Tactic details (step 2 of the creation flow). The channel / sub-channel / creative-asset live
   *  in `channelId`, `channelType`, `subChannel` and `assetId` above; the rest is here. */
  tactic?: TacticDetails;
  /** Approval status of the tactic, tracked separately from the campaign's `status`. When absent on
   *  a campaign that already has channel details (older records) it follows `status`. */
  tacticStatus?: 'draft' | 'submitted' | 'approved' | 'rejected' | 'active';
  /** Set on a record that exists only to hold an extra tactic: the id of the campaign it belongs to.
   *  Such a record is a tactic, never listed as a campaign of its own. */
  parentCampaignId?: string;
  /** System-generated campaign ID: cp + year + month + running number for the month, e.g. cp202602001. */
  campaignId?: string;
  /** Campaign dates (YYYY-MM-DD). Captured on the campaign but not part of the formula. */
  startDate?: string;
  endDate?: string;
  /** The marketer's latest note on each part, so a rejected part can be read and fixed. */
  reviewNotes?: { campaign?: string; tactic?: string };
}

export interface TacticDetails {
  /** The dictionary channel (chnl) value chosen for this tactic, e.g. 3P EMAIL. */
  channel?: string;
  publisher: string;
  /** the placement's name (from the placement formula), kept for display */
  placement: string;
  /** the placement (placementCreativeStore) this tactic runs on */
  placementId?: string;
  /** the creatives (placementCreativeStore) added to this tactic */
  creativeIds?: string[];
  targetAudience: string;
  /** Email tactics: the Brevo contact list the email goes to (fetched from Brevo on the tactic form). */
  emailAudience?: EmailAudience;
  landingPageUrl: string;
  /** YYYY-MM-DD */
  startDate: string;
  endDate: string;
}

export interface EmailAudience {
  /** the audience's id in the brand's contact lists (src/data/emailAudiences.ts) */
  audienceId: string;
  name: string;
  /** contacts on the list when it was picked */
  contacts: number;
}

export interface AnalyticsSummary {
  totalPrograms: number;
  totalCampaigns: number;
  totalTactics: number;
  activeAgencies: number;
  overallComplianceRate: number; // percentage e.g. 98.4
  autoTagAccuracyRate: number;
  taxonomyErrorsByPlatform: {
    platform: string;
    errorCount: number;
    compliancePct: number;
  }[];
  keyMessageCoverage: {
    categoryName: string; // Topic Name
    campaignCount: number;
    sharePct: number;
  }[];
  agencyComplianceLeaderboard: {
    agencyName: string;
    campaignsSubmitted: number;
    complianceScore: number;
    flaggedErrors: number;
  }[];
  recentDiscrepancies: {
    id: string;
    campaignCode: string;
    platform: string;
    issueType: string;
    detectedAt: string;
    severity: 'critical' | 'warning' | 'info';
    resolved: boolean;
  }[];
}

export interface SystemAuditLog {
  id: string;
  timestamp: string;
  user: string;
  role: UserRole;
  action: string;
  target: string;
  details: string;
}

