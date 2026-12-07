import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import TopBar from '../components/TopBar';
import BottomNav from '../components/BottomNav';
import CreatePostModal from '../components/CreatePostModal';
import { Megaphone, Clock, X } from 'lucide-react';
import { socialService } from '../services/api';
import { useAuth, useSocialEvent } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user, isPendingApproval } = useAuth();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [announcements, setAnnouncements] = useState<Array<{ id: string; title: string; message: string; type: string }>>([]);
  const [dismissedAnn, setDismissedAnn] = useState<string[]>([]);

  const loadAnnouncements = useCallback(async () => {
    try {
      const res = await socialService.getPublicCms();
      setAnnouncements(res.data?.announcements || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  useSocialEvent('cms:updated', () => {
    loadAnnouncements();
  });

  const visibleAnnouncements = announcements.filter((a) => !dismissedAnn.includes(a.id));

  return (
    <div className="min-h-dvh w-full bg-[var(--color-brand-background,#fdfaf6)] flex flex-col antialiased text-gray-800 overflow-x-clip relative">
      {/* Top Bar with Search, Notifications & Hamburger Navigation */}
      <TopBar onOpenCreatePost={() => setIsCreateModalOpen(true)} />

      {/* Pending Registration Notice Banner */}
      {user && isPendingApproval && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock size={14} className="text-amber-600 flex-shrink-0" />
            <span>
              {t('nav.pendingBanner', { username: user.username })}
            </span>
          </div>
          <Link to="/auth" className="font-bold underline flex-shrink-0">
            {t('nav.viewStatus')}
          </Link>
        </div>
      )}

      {/* Active CMS Announcements */}
      {visibleAnnouncements.slice(0, 1).map((ann) => (
        <div
          key={ann.id}
          className={`px-4 py-2 text-xs flex items-center justify-between gap-3 border-b ${
            ann.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : ann.type === 'promo'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Megaphone size={14} className="flex-shrink-0" />
            <span className="truncate">
              <strong>{ann.title}:</strong> {ann.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedAnn((prev) => [...prev, ann.id])}
            className="p-0.5 rounded hover:bg-black/5 flex-shrink-0"
            aria-label={t('common.close')}
          >
            <X size={13} />
          </button>
        </div>
      ))}

      {/* Main Page Body (Bottom clearance prevents fixed mobile/tablet bar from covering last items) */}
      <main className="flex-1 w-full p-3 sm:p-5 lg:p-6 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-8 min-w-0">
        {children}
      </main>

      {/* Responsive Navigation: Fixed Bottom Bar (< lg) & Normal-Flow Footer (lg+) */}
      <BottomNav onOpenCreatePost={() => setIsCreateModalOpen(true)} />

      {/* Global Post Creation Modal */}
      <CreatePostModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onPostCreated={() => {
          window.dispatchEvent(new CustomEvent('savoru-post-created'));
        }}
      />
    </div>
  );
}
