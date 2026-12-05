import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Receipt,
  Wallet,
  FileBarChart2,
  History,
  Building2,
  Code2,
  Sun,
  Moon,
  Globe,
  LogOut,
  MoreHorizontal,
  Settings,
  WifiOff,
  X,
} from 'lucide-react';
import { LoginView } from './components/LoginView';
import { AdminConsole } from './components/AdminConsole';
import { BusinessDashboard } from './components/BusinessDashboard';
import { ProductsView } from './components/ProductsView';
import { PurchasesView } from './components/PurchasesView';
import { SalesView } from './components/SalesView';
import { ExpensesView } from './components/ExpensesView';
import { ReportsView } from './components/ReportsView';
import { AuditView } from './components/AuditView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  getCachedAuthUser,
  logoutSession,
  restoreSession,
  setAuthToken,
  setCachedAuthUser,
} from './lib/api';
import { t } from './i18n/translations';
import type { AuthUser, Language, ThemeMode } from './types';

type BusinessTab = 'dashboard' | 'products' | 'purchases' | 'sales' | 'expenses' | 'reports' | 'audit' | 'settings';
type AdminTab = 'businesses' | 'deliverables';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(() => getCachedAuthUser());
  const [restoringSession, setRestoringSession] = useState<boolean>(() => !getCachedAuthUser());
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = window.localStorage.getItem('hubaal_lang');
      return saved === 'so' || saved === 'en' ? saved : 'en';
    } catch {
      return 'en';
    }
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('hubaal_theme');
      return saved === 'dark' || saved === 'light' ? saved : 'light';
    } catch {
      return 'light';
    }
  });
  const [businessTab, setBusinessTab] = useState<BusinessTab>('dashboard');
  const [adminTab, setAdminTab] = useState<AdminTab>('businesses');
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    let mounted = true;
    restoreSession()
      .then((restored) => {
        if (mounted) {
          setUser(restored);
        }
      })
      .finally(() => {
        if (mounted) setRestoringSession(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('hubaal_lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      window.localStorage.setItem('hubaal_theme', theme);
    } catch {
      // ignore
    }
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  function handleAuthenticated(u: AuthUser) {
    setCachedAuthUser(u);
    setUser(u);
  }

  async function handleLogout() {
    await logoutSession();
    setAuthToken(null);
    setUser(null);
    setBusinessTab('dashboard');
    setAdminTab('businesses');
    setMoreSheetOpen(false);
  }

  if (restoringSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-display font-bold text-sm flex items-center justify-center shadow-sm animate-pulse">
            HS
          </div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, 'loading')}
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginView
          lang={lang}
          setLang={setLang}
          theme={theme}
          setTheme={setTheme}
          onAuthenticated={handleAuthenticated}
        />
        {!isOnline && (
          <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-auto z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>{t(lang, 'offlineNotice')}</span>
          </div>
        )}
      </>
    );
  }

  const isAdmin = user.role === 'super_admin';

  const businessNavItems: Array<{ id: BusinessTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: t(lang, 'dashboard'), icon: LayoutDashboard },
    { id: 'products', label: t(lang, 'products'), icon: Package },
    { id: 'sales', label: t(lang, 'sales'), icon: Receipt },
    { id: 'purchases', label: t(lang, 'purchases'), icon: ShoppingBag },
    { id: 'expenses', label: t(lang, 'expenses'), icon: Wallet },
    { id: 'reports', label: t(lang, 'reports'), icon: FileBarChart2 },
    { id: 'audit', label: t(lang, 'audit'), icon: History },
    { id: 'settings', label: t(lang, 'settings'), icon: Settings },
  ];

  const mobilePrimaryBusinessTabs: Array<{ id: BusinessTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: t(lang, 'dashboard'), icon: LayoutDashboard },
    { id: 'products', label: t(lang, 'products'), icon: Package },
    { id: 'sales', label: t(lang, 'sales'), icon: Receipt },
    { id: 'purchases', label: t(lang, 'purchases'), icon: ShoppingBag },
  ];

  const mobileSecondaryBusinessTabs: Array<{ id: BusinessTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'expenses', label: t(lang, 'expenses'), icon: Wallet },
    { id: 'reports', label: t(lang, 'reports'), icon: FileBarChart2 },
    { id: 'audit', label: t(lang, 'audit'), icon: History },
    { id: 'settings', label: t(lang, 'settings'), icon: Settings },
  ];

  const adminNavItems: Array<{ id: AdminTab; label: string; icon: typeof Building2 }> = [
    { id: 'businesses', label: t(lang, 'businesses'), icon: Building2 },
    { id: 'deliverables', label: t(lang, 'deliverables'), icon: Code2 },
  ];

  const activeLabel = isAdmin
    ? adminNavItems.find((i) => i.id === adminTab)?.label
    : businessNavItems.find((i) => i.id === businessTab)?.label;

  const isMoreActive = !isAdmin && ['expenses', 'reports', 'audit', 'settings'].includes(businessTab);

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-display font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
            HS
          </div>
          <div className="min-w-0">
            <div className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              HUBAAL SALES
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {isAdmin ? 'Super Admin Console' : user.businessName || user.username}
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {isAdmin
            ? adminNavItems.map((item) => {
                const Icon = item.icon;
                const active = adminTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAdminTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })
            : businessNavItems.map((item) => {
                const Icon = item.icon;
                const active = businessTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setBusinessTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="px-2 text-xs text-slate-500 dark:text-slate-400 truncate">
            {user.fullName} · <span className="font-mono">{user.username}</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Top Bar (48px on mobile to stay well within 15% sticky height cap) */}
        <header className="sticky top-0 z-30 h-12 lg:h-auto border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 lg:px-6 lg:py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden font-display text-sm font-bold tracking-tight text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
              HUBAAL
            </span>
            <span className="lg:hidden text-slate-300 dark:text-slate-700">/</span>
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden lg:inline">{isAdmin ? 'Super Admin' : user.businessName || 'Workspace'}</span>
              <span className="hidden lg:inline mx-2 text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton lang={lang} compact />
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'so' : 'en')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] lg:min-h-[34px] px-2.5 lg:px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'SO' : 'EN'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] lg:min-h-[34px] px-2.5 lg:px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{theme === 'light' ? t(lang, 'darkMode') : t(lang, 'lightMode')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-6 max-w-[1440px] w-full mx-auto">
          {isAdmin ? (
            <AdminConsole lang={lang} activeTab={adminTab} />
          ) : businessTab === 'dashboard' ? (
            <BusinessDashboard lang={lang} onNavigate={(tab) => setBusinessTab(tab)} />
          ) : businessTab === 'products' ? (
            <ProductsView lang={lang} />
          ) : businessTab === 'purchases' ? (
            <PurchasesView lang={lang} />
          ) : businessTab === 'sales' ? (
            <SalesView lang={lang} />
          ) : businessTab === 'expenses' ? (
            <ExpensesView lang={lang} />
          ) : businessTab === 'reports' ? (
            <ReportsView lang={lang} businessName={user.businessName || user.username} />
          ) : businessTab === 'settings' ? (
            <SettingsView
              user={user}
              lang={lang}
              setLang={setLang}
              theme={theme}
              setTheme={setTheme}
              onUserUpdated={handleAuthenticated}
              onLogout={handleLogout}
            />
          ) : (
            <AuditView lang={lang} />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb Zone Ergonomics, 56px height) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]"
      >
        {isAdmin ? (
          <div className="grid grid-cols-3 h-14">
            {adminNavItems.map((item) => {
              const Icon = item.icon;
              const active = adminTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setAdminTab(item.id);
                    setMoreSheetOpen(false);
                  }}
                  className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium transition-colors ${
                    active
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="mt-0.5 truncate max-w-[90px]">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              className="flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              <MoreHorizontal className="w-5 h-5" />
              <span className="mt-0.5">{t(lang, 'more')}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-5 h-14">
            {mobilePrimaryBusinessTabs.map((item) => {
              const Icon = item.icon;
              const active = businessTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setBusinessTab(item.id);
                    setMoreSheetOpen(false);
                  }}
                  className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium tracking-tight transition-colors ${
                    active
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="mt-0.5 truncate max-w-[68px]">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium tracking-tight transition-colors ${
                isMoreActive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <MoreHorizontal className="w-5 h-5" />
              <span className="mt-0.5">{t(lang, 'more')}</span>
            </button>
          </div>
        )}
      </nav>

      {/* Mobile "More" Bottom Sheet */}
      {moreSheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-xs">
          <div className="fixed inset-0" onClick={() => setMoreSheetOpen(false)} />
          <div className="relative w-full rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-5 pb-8 space-y-4 z-10">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <div>
                <div className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {isAdmin ? 'Super Admin' : user.businessName || user.username}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {user.fullName} · {user.username}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isAdmin && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {mobileSecondaryBusinessTabs.map((item) => {
                  const Icon = item.icon;
                  const active = businessTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setBusinessTab(item.id);
                        setMoreSheetOpen(false);
                      }}
                      className={`w-full min-h-[52px] px-4 flex items-center gap-3 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <Icon className="w-5 h-5 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <PWAInstallButton lang={lang} />
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 min-h-[44px] flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-red-600 dark:text-red-400"
              >
                <LogOut className="w-4 h-4" />
                <span>{t(lang, 'signOut')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Status Toast */}
      {!isOnline && (
        <div className="fixed bottom-16 lg:bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-auto z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t(lang, 'offlineNotice')}</span>
        </div>
      )}
    </div>
  );
}
