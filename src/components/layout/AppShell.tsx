import React, { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { ThemeToggle } from '../../theme/ThemeToggle';
import { ChevronDown, LogOut, Globe, ArrowLeftRight, Bell, UserCircle } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { homePathFor } from '../../auth/home';
import { usePersona } from '../../context/PersonaContext';
import { NotificationToastContainer } from '../common/NotificationToast';
import { Sidebar } from './Sidebar';
import { BrandLogo } from '../common/BrandLogo';
import { useNotifications } from '../../data/kiteDictionary';
import { roleLabel } from '../../auth/permissions';

export const AppShell: React.FC = () => {
  const { user, logout } = useAuth();
  const { selectedMarket, activeBrand, allowedBrands, setBrandPickerOpen } = usePersona();
  const navigate = useNavigate();
  const { unread } = useNotifications(user ? { name: user.name, role: user.role } : null);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  if (!user) return null;

  return (
    // a fixed-height app frame: the footer stays at the bottom of the screen and only the page content scrolls
    <div className="h-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900">
     <div className="flex flex-1 min-h-0">
      <Sidebar />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top bar: a flat bar across the top, level with the sidebar's logo row */}
        <header data-shell="header" className="relative z-30 shrink-0 bg-white border-b border-slate-200">
          <div className="flex items-center justify-between gap-4 h-16 px-4 sm:px-6">
            <Link to={homePathFor(user.role)} className="flex items-center gap-2 lg:hidden" title="Home">
              <img src="/logo-icon.png" alt="Tagging360" className="h-8 w-auto logo-on-light" />
            </Link>

            {/* where you are working: the market and the brand */}
            <div className="flex items-center min-w-0 h-10 gap-4">
              <div className="hidden lg:flex items-center gap-2">
                <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-2xs font-semibold text-slate-400 uppercase tracking-wider">Market</span>
                <span className="text-[13px] font-semibold text-slate-800 whitespace-nowrap">{selectedMarket}</span>
              </div>

              {activeBrand && (
                <div className="flex items-center gap-2.5 lg:pl-4 lg:border-l border-slate-200 h-8">
                  <span className="hidden sm:inline text-2xs font-semibold text-slate-400 uppercase tracking-wider">Brand</span>
                  <span className="flex items-center" title={activeBrand.name}>
                    <BrandLogo brand={activeBrand} size="md" />
                  </span>
                  {allowedBrands.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setBrandPickerOpen(true)}
                      title="Change brand"
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 hover:text-navy-800 border border-slate-300 rounded-lg shadow-sm transition-colors"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Switch</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <ThemeToggle />
              <button
                type="button"
                onClick={() => navigate('/dictionary?tab=notifications')}
                title={unread > 0 ? `${unread} new notification${unread === 1 ? '' : 's'}` : 'Notifications'}
                aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
                className="relative w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-navy-800 hover:bg-slate-100 transition-colors"
              >
                <Bell className="w-[18px] h-[18px]" />
                {unread > 0 && (
                  <span className="absolute top-0.5 right-0.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-red-600 text-white text-2xs font-semibold flex items-center justify-center">
                    {unread}
                  </span>
                )}
              </button>

              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setMenuOpen(o => !o)}
                  className="flex items-center gap-2.5 h-10 pl-1 pr-2 rounded-xl hover:bg-slate-100 transition-colors text-left"
                >
                  <div className={`w-8 h-8 rounded-full ${user.avatarBg || 'bg-navy-600'} text-white flex items-center justify-center font-semibold text-[13px] shrink-0`}>
                    {user.name.charAt(0)}
                  </div>
                  <div className="hidden sm:block leading-tight">
                    <div className="text-[13px] font-semibold text-slate-900">{user.name}</div>
                    <div className="text-2xs text-slate-500">{roleLabel(user.role)}</div>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden z-40">
                    <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
                      <div className={`w-10 h-10 rounded-full ${user.avatarBg || 'bg-navy-600'} text-white flex items-center justify-center font-semibold shrink-0`}>
                        {user.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">{user.name}</div>
                        <div className="text-xs text-slate-600 truncate">{user.roleTitle}</div>
                        <div className="text-2xs text-slate-400 truncate">{user.organization}</div>
                      </div>
                    </div>
                    <Link
                      to="/profile"
                      onClick={() => setMenuOpen(false)}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-navy-800 transition-colors"
                    >
                      <UserCircle className="w-4 h-4" />
                      <span>My profile</span>
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-navy-800 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Log out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <Sidebar variant="mobile" />
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto">
          <div data-shell="content" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <Outlet />
          </div>
        </main>

      </div>
     </div>

      <footer data-shell="footer" className="shrink-0 bg-white border-t border-slate-200 text-slate-500 text-2xs h-9 px-4 sm:px-6 flex items-center">
        <div className="w-full flex items-center justify-between gap-2">
          <span>
            <span className="font-semibold text-slate-700">Tagging360</span> · Digital Content Taxonomy &amp; Metadata (DCTM)
          </span>
          <span className="font-mono text-slate-400">v2.4</span>
        </div>
      </footer>
      <NotificationToastContainer />
    </div>
  );
};
