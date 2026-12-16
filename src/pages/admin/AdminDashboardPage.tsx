import React, { useState } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  LayoutDashboard,
  Users,
  MessageSquare,
  Crown,
  Layers,
  Settings,
  Sparkles,
  ScrollText,
  LogOut,
  ExternalLink,
  Shield,
  Menu,
  X,
  ChevronRight,
  Trophy,
} from 'lucide-react';

// Subviews
import AdminOverviewView from './AdminOverviewView';
import AdminUsersView from './AdminUsersView';
import AdminPostsInteractionsView from './AdminPostsInteractionsView';
import AdminPremiumPointsView from './AdminPremiumPointsView';
import AdminCmsEventsView from './AdminCmsEventsView';
import AdminAiView from './AdminAiView';
import AdminLogsView from './AdminLogsView';
import AdminSettingsView from './AdminSettingsView';
import AdminDailyQuizView from './AdminDailyQuizView';

type TabKey = 'overview' | 'users' | 'moderation' | 'monetization' | 'cms' | 'quiz' | 'system';
type SystemSubTab = 'ai' | 'logs' | 'settings';

interface NavItem {
  key: TabKey;
  labelKey: string;
  fallbackLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { key: 'overview', labelKey: 'admin.overview', icon: LayoutDashboard },
  { key: 'users', labelKey: 'admin.usersApprovals', icon: Users },
  { key: 'moderation', labelKey: 'admin.postsInteractions', icon: MessageSquare },
  { key: 'monetization', labelKey: 'admin.premiumPoints', icon: Crown },
  { key: 'cms', labelKey: 'admin.contentEvents', icon: Layers },
  { key: 'quiz', labelKey: 'admin.dailyQuiz', fallbackLabel: 'Daily Quiz Management', icon: Trophy },
  { key: 'system', labelKey: 'admin.systemSettings', icon: Settings },
];

export const AdminDashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') || 'overview';

  // Backward-compatible mapping from legacy ?tab values
  let currentTab: TabKey = 'overview';
  let defaultSystemSub: SystemSubTab = 'ai';
  if (rawTab === 'users') currentTab = 'users';
  else if (rawTab === 'moderation' || rawTab === 'posts') currentTab = 'moderation';
  else if (rawTab === 'monetization' || rawTab === 'subscriptions') currentTab = 'monetization';
  else if (rawTab === 'cms' || rawTab === 'content') currentTab = 'cms';
  else if (rawTab === 'quiz' || rawTab === 'daily-quiz') currentTab = 'quiz';
  else if (rawTab === 'system') currentTab = 'system';
  else if (rawTab === 'ai') {
    currentTab = 'system';
    defaultSystemSub = 'ai';
  } else if (rawTab === 'logs') {
    currentTab = 'system';
    defaultSystemSub = 'logs';
  } else if (rawTab === 'settings') {
    currentTab = 'system';
    defaultSystemSub = 'settings';
  }

  const [systemSubTab, setSystemSubTab] = useState<SystemSubTab>(defaultSystemSub);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { admin, logout } = useAdminAuth();
  const navigate = useNavigate();
  const rawSub = searchParams.get('sub') || '';

  const handleTabChange = (tab: TabKey) => {
    setSearchParams({ tab });
    setMobileMenuOpen(false);
  };

  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

  return (
    <div className="min-h-dvh w-full bg-slate-950 text-slate-100 flex flex-col relative overflow-x-clip antialiased selection:bg-red-500/30 selection:text-red-200">
      {/* Universal Header Bar with Hamburger Trigger */}
      <div className="flex items-center justify-between p-4 sm:px-6 bg-slate-900 border-b border-slate-800 z-30 sticky top-0 w-full">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center text-white font-black shadow-md shadow-red-900/40">
            S
          </div>
          <div>
            <span className="font-bold text-sm tracking-wide text-white">SAVORU</span>
            <span className="ms-1 text-[10px] uppercase font-bold text-red-400 bg-red-950/80 px-1.5 py-0.5 rounded border border-red-800">
              {t('admin.badge')}
            </span>
          </div>
        </div>
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white focus:outline-none"
          aria-label="Toggle Navigation"
        >
          {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Quick Desktop/Tablet/Mobile Horizontal Tab Strip for Immediate 1-Tap Navigation */}
      <div className="bg-slate-900/70 border-b border-slate-800/80 px-4 sm:px-6 py-2 overflow-x-auto flex items-center gap-1.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => handleTabChange(item.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                isActive
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.fallbackLabel ? t(item.labelKey, item.fallbackLabel) : t(item.labelKey)}</span>
            </button>
          );
        })}
      </div>

      {/* Overlay Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex justify-start">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 sm:w-80 h-full bg-slate-900/95 backdrop-blur-md border-r border-slate-800/80 flex flex-col justify-between z-10 pointer-events-auto shadow-2xl">
            <div className="overflow-y-auto">
              <div className="p-5 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-red-600 to-rose-500 flex items-center justify-center text-white font-black shadow-lg shadow-red-950/60 ring-1 ring-white/20">
                    S
                  </div>
                  <div>
                    <h1 className="font-extrabold text-base tracking-wider text-white flex items-center gap-1.5">
                      SAVORU
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/30">
                        v2.5
                      </span>
                    </h1>
                    <p className="text-[11px] text-slate-400">{t('admin.controlPlane')}</p>
                  </div>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close Navigation"
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-3 py-4 space-y-1">
                <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('admin.badge')}
                </p>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => handleTabChange(item.key)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-red-600 text-white shadow-lg shadow-red-950/50'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                        <span>{item.fallbackLabel ? t(item.labelKey, item.fallbackLabel) : t(item.labelKey)}</span>
                      </div>
                      {isActive && <ChevronRight className="w-4 h-4 text-white/70" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-slate-800 space-y-3">
              <Link
                to="/"
                className="flex items-center justify-center gap-2 w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800/80 hover:bg-slate-800 hover:text-white transition-colors border border-slate-700/60"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t('admin.viewPublicApp')}</span>
              </Link>

              <div className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-red-400 flex-shrink-0">
                    {admin?.username?.slice(0, 2).toUpperCase() || 'AD'}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-200 truncate">
                      @{admin?.username || 'admin'}
                    </p>
                    <p className="text-[10px] text-emerald-400 flex items-center gap-1 font-mono">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      {admin?.role === 'super_admin' ? 'Super Admin' : t('admin.badge')}
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleLogout}
                  title={t('admin.signOutAdmin')}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 w-full">
        <header className="h-11 border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-red-500" />
            <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
              {t('admin.badge')} /{' '}
              {(() => {
                const activeNav = navItems.find((n) => n.key === currentTab);
                if (!activeNav) return t('admin.overview');
                return activeNav.fallbackLabel
                  ? t(activeNav.labelKey, activeNav.fallbackLabel)
                  : t(activeNav.labelKey);
              })()}
            </span>
          </div>
        </header>

        <div className="p-4 sm:p-6 lg:p-8 flex-1 w-full">
          {currentTab === 'overview' && <AdminOverviewView />}
          {currentTab === 'users' && (
            <AdminUsersView initialSubTab={rawSub === 'deleted' ? 'deleted' : 'active'} />
          )}
          {currentTab === 'moderation' && (
            <AdminPostsInteractionsView
              initialSubTab={
                rawSub === 'deleted' || rawSub === 'comments' || rawSub === 'reports'
                  ? rawSub
                  : 'posts'
              }
            />
          )}
          {currentTab === 'monetization' && <AdminPremiumPointsView />}
          {currentTab === 'cms' && (
            <AdminCmsEventsView
              initialSubTab={
                rawSub === 'kuji' || rawSub === 'events' || rawSub === 'qa' || rawSub === 'announcements'
                  ? rawSub
                  : 'categories'
              }
            />
          )}
          {currentTab === 'quiz' && <AdminDailyQuizView />}
          {currentTab === 'system' && (
            <div className="space-y-6">
              <div className="flex items-center gap-2 flex-wrap border-b border-gray-800 pb-4">
                <button
                  onClick={() => setSystemSubTab('ai')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
                    systemSubTab === 'ai'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#161f30] text-gray-400 border border-gray-800 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Config & Telemetry</span>
                </button>
                <button
                  onClick={() => setSystemSubTab('logs')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
                    systemSubTab === 'logs'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#161f30] text-gray-400 border border-gray-800 hover:text-white'
                  }`}
                >
                  <ScrollText className="w-3.5 h-3.5" />
                  <span>Audit Logs</span>
                </button>
                <button
                  onClick={() => setSystemSubTab('settings')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
                    systemSubTab === 'settings'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#161f30] text-gray-400 border border-gray-800 hover:text-white'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Platform Settings</span>
                </button>
              </div>
              {systemSubTab === 'ai' && <AdminAiView />}
              {systemSubTab === 'logs' && <AdminLogsView />}
              {systemSubTab === 'settings' && <AdminSettingsView />}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default AdminDashboardPage;

