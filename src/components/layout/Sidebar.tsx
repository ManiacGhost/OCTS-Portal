import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { homePathFor } from '../../auth/home';
import { navItemsForRole, NavItem } from './nav';

interface SidebarProps {
  variant?: 'desktop' | 'mobile';
  onNavigate?: () => void;
}

const itemCls = (active: boolean) =>
  `group flex items-center gap-2.5 min-h-9 py-1.5 px-2.5 rounded-xl text-[13px] font-medium transition-colors ${
    active ? 'bg-navy-50 text-navy-900 font-semibold' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`;
const iconCls = (active: boolean) => `w-4 h-4 shrink-0 ${active ? 'text-navy-700' : 'text-slate-400 group-hover:text-slate-600'}`;

const isUnder = (pathname: string, to: string) => pathname === to || pathname.startsWith(to + '/');
const groupOf = (items: NavItem[], pathname: string) =>
  items.find(i => i.children?.some(c => isUnder(pathname, c.to)))?.label ?? null;

/** A nav item with sub-items: a row that expands to show them, each with its description. */
const NavGroup: React.FC<{ item: NavItem; expanded: boolean; onToggle: () => void }> = ({ item, expanded, onToggle }) => {
  const { pathname } = useLocation();
  const children = item.children || [];
  const childActive = children.some(c => isUnder(pathname, c.to));
  const Icon = item.icon;

  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={expanded} className={`w-full ${itemCls(childActive)}`}>
        <Icon className={iconCls(childActive)} />
        <span className="flex-1 text-left leading-snug">{item.label}</span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="mt-0.5 mb-1 ml-[18px] pl-3 border-l border-slate-200 space-y-0.5">
          {children.map(({ to, label, description }) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                `relative block rounded-lg px-2.5 py-1.5 transition-colors ${isActive ? 'bg-navy-50 text-navy-900' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`
              }
            >
              {({ isActive }) => (
                <>
                  {/* a short bar on the guide line marks the open sub-page */}
                  {isActive && <span className="absolute -left-[13px] top-1.5 bottom-1.5 w-[2px] rounded-full bg-navy-600" />}
                  <span className={`block text-[13px] leading-snug ${isActive ? 'font-semibold' : 'font-medium'}`}>{label}</span>
                  {description && <span className="block text-2xs leading-snug mt-0.5 text-slate-400">{description}</span>}
                </>
              )}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({ variant = 'desktop', onNavigate }) => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const items = user ? navItemsForRole(user.role) : [];
  // only one main section is open at a time; going to a page opens the section it belongs to
  const [openGroup, setOpenGroup] = useState<string | null>(() => groupOf(items, pathname));
  const current = groupOf(items, pathname);
  useEffect(() => setOpenGroup(current), [current, pathname]);
  if (!user) return null;

  if (variant === 'mobile') {
    // a horizontal strip has no room for dropdowns: show a group's children inline instead
    const flat = items.flatMap(item => (item.children ? item.children : [item]));
    return (
      <nav className="flex items-center gap-1 overflow-x-auto px-3 py-2 border-t border-slate-200 lg:hidden">
        {flat.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-1.5 whitespace-nowrap px-2.5 h-8 rounded-lg text-xs font-semibold transition-colors ${
                isActive ? 'bg-navy-50 text-navy-900' : 'text-slate-600 hover:bg-slate-100'
              }`
            }
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    );
  }

  return (
    // a full-height panel along the left edge
    <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 min-h-0">
      <div className="h-16 px-5 flex items-center border-b border-slate-200 shrink-0">
        <Link to={homePathFor(user.role)} className="flex items-center gap-2.5" title="Home">
          <img src="/logo-icon.png" alt="" className="h-8 w-auto logo-on-light" />
          <span className="leading-tight">
            <span className="block font-wordmark text-[17px] font-semibold text-navy-900">Tagging360</span>
            <span className="block text-2xs text-slate-400">DCTM</span>
          </span>
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5" aria-label="Main">
        {items.map(item =>
          item.children ? (
            <NavGroup
              key={item.label}
              item={item}
              expanded={openGroup === item.label}
              onToggle={() => setOpenGroup(g => (g === item.label ? null : item.label))}
            />
          ) : (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => itemCls(isActive)}>
              {({ isActive }) => (
                <>
                  <item.icon className={iconCls(isActive)} />
                  <span className="leading-snug">{item.label}</span>
                </>
              )}
            </NavLink>
          )
        )}
      </nav>

      <div className="px-5 py-3 border-t border-slate-200 text-2xs text-slate-400">Digital Content Taxonomy &amp; Metadata</div>
    </aside>
  );
};
