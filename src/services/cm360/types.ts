/**
 * Campaign Manager 360 (dfareporting API v4) resource shapes used by the Tagging360 sync. Field names, nesting and
 * enum values follow Google's API reference (campaigns, placementGroups, placements, ads, creatives,
 * advertiserLandingPages, campaignCreativeAssociations, sites). Only the fields the sync sets or reads are typed;
 * the mock server stores whatever is sent, like the real API.
 *
 * Hierarchy in CM360:  Advertiser > Campaign > Placement group > Placement > Ad > Creative (assigned through the
 * ad's creative rotation). Sites and landing pages are advertiser/account level and referenced by id.
 */

export type Int64 = string; // CM360 sends int64 ids as strings

export interface Cm360Size {
  kind?: 'dfareporting#size';
  id?: Int64;
  width?: number;
  height?: number;
}

export type PricingType =
  | 'PRICING_TYPE_CPM'
  | 'PRICING_TYPE_CPC'
  | 'PRICING_TYPE_CPA'
  | 'PRICING_TYPE_FLAT_RATE_IMPRESSIONS'
  | 'PRICING_TYPE_FLAT_RATE_CLICKS'
  | 'PRICING_TYPE_CPM_ACTIVEVIEW';

export interface PricingSchedule {
  startDate: string; // YYYY-MM-DD
  endDate: string;
  pricingType: PricingType;
  capCostOption?: 'CAP_COST_NONE' | 'CAP_COST_MONTHLY' | 'CAP_COST_CUMULATIVE';
  flighted?: boolean;
}

export interface Cm360Advertiser {
  kind: 'dfareporting#advertiser';
  id?: Int64;
  accountId?: Int64;
  name: string;
  status?: 'APPROVED' | 'ON_HOLD';
}

export interface Cm360Site {
  kind: 'dfareporting#site';
  id?: Int64;
  accountId?: Int64;
  name: string;
  directorySiteId: Int64;
  approved?: boolean;
  keyName?: string;
}

export interface Cm360LandingPage {
  kind: 'dfareporting#landingPage';
  id?: Int64;
  advertiserId: Int64;
  name: string;
  url: string;
  archived?: boolean;
}

export interface Cm360Campaign {
  kind: 'dfareporting#campaign';
  id?: Int64;
  accountId?: Int64;
  advertiserId: Int64;
  name: string;
  startDate: string;
  endDate: string;
  archived?: boolean;
  comment?: string;
  externalId?: string;
  defaultLandingPageId?: Int64;
}

export interface Cm360Creative {
  kind: 'dfareporting#creative';
  id?: Int64;
  accountId?: Int64;
  advertiserId: Int64;
  name: string;
  type: 'DISPLAY' | 'INSTREAM_VIDEO' | 'TRACKING_TEXT';
  size?: Cm360Size;
  active?: boolean;
  archived?: boolean;
  version?: number;
  creativeAssets?: {
    assetIdentifier: { name: string; type: 'HTML_IMAGE' | 'IMAGE' | 'VIDEO' | 'HTML' };
    role: 'PRIMARY' | 'BACKUP_IMAGE' | 'PARENT_VIDEO';
  }[];
}

export interface Cm360PlacementGroup {
  kind: 'dfareporting#placementGroup';
  id?: Int64;
  accountId?: Int64;
  advertiserId: Int64;
  campaignId: Int64;
  siteId: Int64;
  name: string;
  placementGroupType: 'PLACEMENT_PACKAGE' | 'PLACEMENT_ROADBLOCK';
  pricingSchedule: PricingSchedule;
  childPlacementIds?: Int64[];
  primaryPlacementId?: Int64;
  externalId?: string;
  comment?: string;
  activeStatus?: PlacementActiveStatus;
}

export type PlacementActiveStatus =
  | 'PLACEMENT_STATUS_ACTIVE'
  | 'PLACEMENT_STATUS_INACTIVE'
  | 'PLACEMENT_STATUS_ARCHIVED'
  | 'PLACEMENT_STATUS_PERMANENTLY_ARCHIVED';

export interface Cm360Placement {
  kind: 'dfareporting#placement';
  id?: Int64;
  accountId?: Int64;
  advertiserId?: Int64;
  campaignId: Int64;
  siteId: Int64;
  placementGroupId?: Int64;
  name: string;
  compatibility: 'DISPLAY' | 'DISPLAY_INTERSTITIAL' | 'IN_STREAM_VIDEO';
  size: Cm360Size;
  paymentSource: 'PLACEMENT_AGENCY_PAID' | 'PLACEMENT_PUBLISHER_PAID';
  tagFormats: string[];
  pricingSchedule: PricingSchedule;
  keyName?: string;
  externalId?: string;
  comment?: string;
  activeStatus?: PlacementActiveStatus;
}

export interface ClickThroughUrl {
  defaultLandingPage?: boolean;
  landingPageId?: Int64;
  customClickThroughUrl?: string;
  computedClickThroughUrl?: string; // read-only
}

export interface Cm360Ad {
  kind: 'dfareporting#ad';
  id?: Int64;
  accountId?: Int64;
  advertiserId: Int64;
  campaignId: Int64;
  name: string;
  active?: boolean;
  archived?: boolean;
  comments?: string;
  type: 'AD_SERVING_STANDARD_AD' | 'AD_SERVING_DEFAULT_AD' | 'AD_SERVING_CLICK_TRACKER' | 'AD_SERVING_TRACKING';
  startTime: string; // RFC 3339
  endTime: string;
  deliverySchedule: { impressionRatio: string; priority: string; hardCutoff?: boolean };
  placementAssignments: { placementId: Int64; active?: boolean }[];
  creativeRotation: {
    type: 'CREATIVE_ROTATION_TYPE_RANDOM' | 'CREATIVE_ROTATION_TYPE_SEQUENTIAL';
    weightCalculationStrategy: 'WEIGHT_STRATEGY_EQUAL' | 'WEIGHT_STRATEGY_CUSTOM' | 'WEIGHT_STRATEGY_HIGHEST_CTR' | 'WEIGHT_STRATEGY_OPTIMIZED';
    creativeAssignments: { creativeId: Int64; active?: boolean; weight?: number; clickThroughUrl?: ClickThroughUrl }[];
  };
}

/** A Google API style error body: { error: { code, message, status, errors[] } }. */
export interface Cm360ErrorBody {
  error: { code: number; message: string; status: string; errors: { message: string; domain: string; reason: string }[] };
}

export interface Cm360Request {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  /** full URL, e.g. https://dfareporting.googleapis.com/dfareporting/v4/userprofiles/123/campaigns?id=9 */
  url: string;
  body?: unknown;
}

export interface Cm360Response {
  status: number;
  body: any;
}

/** Where requests go: the in-browser mock today, Google's API (through a server holding the OAuth token) later. */
export interface Cm360Transport {
  readonly label: string;
  send(req: Cm360Request): Promise<Cm360Response>;
}
