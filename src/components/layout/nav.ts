import {
  CheckSquare,
  BarChart3,
  BookOpen,
  ShieldAlert,
  Tags,
  Database,
  FileText,
  LifeBuoy,
  Link2,
  Link,
  ListChecks,
  FilePlus,
  LayoutList,
  Presentation,
  MousePointerClick,
  Image,
  LayoutGrid,
  Layers,
  Braces,
  FolderOpen,
  LucideIcon,
} from 'lucide-react';
import { UserRole } from '../../types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: UserRole[];
  /** a short line shown under the label when the item sits inside a group */
  description?: string;
  /** sub-items: when present the item is a dropdown group (its own `to` is only the fallback link) */
  children?: NavItem[];
}

const LAUNCHER_ROLES: UserRole[] = ['agency', 'marketer', 'analytics'];

/** Mirrors the landing-page tiles: the four components of the tagging & taxonomy model, then the rest. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/tagging-strategy', label: 'Brand Tagging Strategy (Summary)', icon: LayoutList, roles: LAUNCHER_ROLES },
  // dropdown: the campaign listing, the creation flow (agencies) and the UTM Generator
  {
    to: '/overview',
    label: 'Campaign Management (GA/UTM)',
    icon: Link2,
    roles: ['agency', 'marketer', 'analytics', 'superadmin'],
    children: [
      { to: '/overview', label: 'Campaign Listing', icon: ListChecks, roles: ['agency', 'marketer', 'analytics', 'superadmin'], description: 'Campaigns and tactics, with their status' },
      { to: '/campaigns/new', label: 'Campaign Creation', icon: FilePlus, roles: ['agency', 'marketer'], description: 'Create a campaign from the formula' },
      { to: '/tactics/new', label: 'Tactic Creation', icon: Layers, roles: ['agency', 'marketer'], description: 'Add a tactic to an approved campaign' },
      { to: '/placements', label: 'Placement Creation', icon: LayoutGrid, roles: ['agency', 'marketer'], description: 'Placements of a campaign\'s tactics' },
      { to: '/creatives', label: 'Creatives', icon: Image, roles: LAUNCHER_ROLES, description: 'Creatives to add to tactics' },
      { to: '/assets', label: 'Asset Library', icon: FolderOpen, roles: LAUNCHER_ROLES, description: 'Banners and files creatives use' },
      { to: '/utm', label: 'UTM Generator', icon: Link, roles: LAUNCHER_ROLES, description: 'Tracking link for a saved tactic' },
      { to: '/payload-builder', label: 'Payload Builder', icon: Braces, roles: LAUNCHER_ROLES, description: 'Campaign payloads for any system' },
    ],
  },
  // dropdown: the parts of content tagging / mapping
  {
    to: '/content-mdm',
    label: 'Content Tagging/Mapping',
    icon: Tags,
    roles: LAUNCHER_ROLES,
    children: [
      { to: '/content-mdm', label: 'Content MDM', icon: Database, roles: LAUNCHER_ROLES, description: 'Latest content metadata from VVPM' },
      { to: '/content-metadata', label: 'Journey Metadata', icon: FileText, roles: LAUNCHER_ROLES, description: 'Data that follows each audience journey' },
      { to: '/autotag', label: 'IVA', icon: Presentation, roles: LAUNCHER_ROLES, description: 'Tagging of IVA decks' },
      { to: '/hva', label: 'HVA', icon: MousePointerClick, roles: LAUNCHER_ROLES, description: 'Website pages and high-value actions' },
    ],
  },
  { to: '/approvals', label: 'Approvals', icon: CheckSquare, roles: ['marketer'] },
  { to: '/compliance', label: 'Compliance', icon: BarChart3, roles: ['analytics'] },
  { to: '/admin', label: 'Administration', icon: ShieldAlert, roles: ['superadmin'] },
  { to: '/dictionary', label: 'Dictionary and Templates', icon: BookOpen, roles: ['agency', 'marketer', 'analytics', 'superadmin'] },
  { to: '/help', label: 'Help', icon: LifeBuoy, roles: LAUNCHER_ROLES },
];

export function navItemsForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter(item => item.roles.includes(role)).map(item =>
    item.children ? { ...item, children: item.children.filter(c => c.roles.includes(role)) } : item
  );
}
