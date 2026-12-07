import React, { useState, useEffect } from 'react';
import {
  Tag,
  Calendar,
  HelpCircle,
  Megaphone,
  Gift,
  Plus,
  Edit2,
  Trash2,
  Users,
  X,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';

type CmsTab = 'categories' | 'events' | 'qa' | 'announcements' | 'kuji';

export default function AdminCmsEventsView() {
  const [activeTab, setActiveTab] = useState<CmsTab>('categories');
  const [categories, setCategories] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [qaItems, setQaItems] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [kujiPrizes, setKujiPrizes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [catForm, setCatForm] = useState<any | null>(null);
  const [eventForm, setEventForm] = useState<any | null>(null);
  const [qaForm, setQaForm] = useState<any | null>(null);
  const [annForm, setAnnForm] = useState<any | null>(null);
  const [editingPrize, setEditingPrize] = useState<any | null>(null);
  const [attendeesModal, setAttendeesModal] = useState<{ event: any; list: any[] } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ title: string; onConfirm: () => Promise<void> } | null>(null);
  const [busy, setBusy] = useState(false);

  const showMsg = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [cmsRes, kujiRes] = await Promise.all([
        adminApi.getCmsOverview(),
        adminApi.getKujiPrizes(),
      ]);
      setCategories(cmsRes.data.categories || []);
      setEvents(cmsRes.data.events || []);
      setQaItems(cmsRes.data.qaItems || []);
      setAnnouncements(cmsRes.data.announcements || []);
      setKujiPrizes(kujiRes.data.prizes || []);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to load CMS content.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const handleViewAttendees = async (evt: any) => {
    try {
      const res = await adminApi.getEventRegistrations(evt.id);
      setAttendeesModal({ event: evt, list: res.data.registrations || [] });
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to load attendees.');
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.saveCategory({
        ...catForm,
        order: Number(catForm.order || 0),
      });
      setCatForm(null);
      showMsg('success', 'Category saved and synced.');
      fetchAll();
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to save category.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.saveEvent({
        ...eventForm,
        capacity: Number(eventForm.capacity || 50),
      });
      setEventForm(null);
      showMsg('success', 'Event saved and published.');
      fetchAll();
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to save event.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.saveQa({
        ...qaForm,
        order: Number(qaForm.order || 0),
      });
      setQaForm(null);
      showMsg('success', 'Q&A item saved.');
      fetchAll();
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to save Q&A item.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.saveAnnouncement(annForm);
      setAnnForm(null);
      showMsg('success', 'Announcement saved and broadcast.');
      fetchAll();
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to save announcement.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePrize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPrize) return;
    setBusy(true);
    try {
      await adminApi.updateKujiPrize(editingPrize.id, {
        count: Number(editingPrize.count),
        weight: Number(editingPrize.weight),
        rarity: editingPrize.rarity,
        isActive: editingPrize.isActive,
      });
      setEditingPrize(null);
      showMsg('success', 'Food Kuji pool updated.');
      fetchAll();
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to update Kuji prize.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between ${
            banner.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-600/50 text-emerald-200'
              : 'bg-red-950/60 border-red-600/50 text-red-200'
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-800 pb-4">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { key: 'categories', label: 'Categories', icon: Tag },
            { key: 'events', label: 'Events & Attendees', icon: Calendar },
            { key: 'qa', label: 'Community Q&A', icon: HelpCircle },
            { key: 'announcements', label: 'Announcements', icon: Megaphone },
            { key: 'kuji', label: 'Food Kuji Pools', icon: Gift },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as CmsTab)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  activeTab === tab.key
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'bg-[#161f30] text-gray-400 hover:text-white border border-gray-800'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          onClick={fetchAll}
          className="px-3 py-2 bg-[#161f30] border border-gray-800 rounded-xl text-xs text-gray-300 hover:text-white flex items-center gap-1.5 self-start"
        >
          <RefreshCw size={13} />
          <span>Refresh</span>
        </button>
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs text-gray-400 bg-[#161f30] border border-gray-800 rounded-2xl">
          Loading CMS configuration...
        </div>
      ) : (
        <>
          {/* CATEGORIES */}
          {activeTab === 'categories' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-gray-400">Dynamic food categories visible in Feeds & Create Post.</p>
                <button
                  onClick={() => setCatForm({ name: '', jpName: '', icon: '🍜', order: categories.length + 1, isActive: true })}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold"
                >
                  <Plus size={14} />
                  <span>Add Category</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-2xl">{cat.icon || '🍽️'}</span>
                      <div className="min-w-0">
                        <h4 className="font-bold text-white text-sm truncate">{cat.name}</h4>
                        <p className="text-[11px] text-gray-400">
                          {cat.jpName || '—'} • Order #{cat.order} •{' '}
                          <span className={cat.isActive ? 'text-emerald-400' : 'text-red-400'}>
                            {cat.isActive ? 'Active' : 'Disabled'}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setCatForm({ ...cat })}
                        className="p-1.5 rounded-lg border border-gray-700 text-gray-300 hover:text-blue-400"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() =>
                          setConfirmDelete({
                            title: `Delete Category "${cat.name}"?`,
                            onConfirm: async () => {
                              await adminApi.deleteCategory(cat.id);
                              showMsg('success', 'Category deleted.');
                              fetchAll();
                            },
                          })
                        }
                        className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-red-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* EVENTS */}
          {activeTab === 'events' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-gray-400">Community culinary events, pop-ups & attendee registrations.</p>
                <button
                  onClick={() =>
                    setEventForm({
                      title: '',
                      description: '',
                      location: 'Tokyo, Japan',
                      date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
                      category: categories[0]?.name || 'Traditional',
                      capacity: 40,
                      isFeatured: false,
                      isActive: true,
                    })
                  }
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold"
                >
                  <Plus size={14} />
                  <span>Create Event</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {events.map((evt) => (
                  <div key={evt.id} className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-white text-sm">{evt.title}</h4>
                          {evt.isFeatured && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                              Featured
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-400 flex items-center gap-2 mt-1">
                          <MapPin size={11} />
                          <span>{evt.location}</span>
                          <span>• {evt.date}</span>
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          evt.isActive ? 'bg-emerald-950 text-emerald-400' : 'bg-gray-800 text-gray-400'
                        }`}
                      >
                        {evt.isActive ? 'Active' : 'Hidden'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-300 line-clamp-2">{evt.description}</p>
                    <div className="pt-2 border-t border-gray-800 flex items-center justify-between gap-2 text-xs">
                      <button
                        onClick={() => handleViewAttendees(evt)}
                        className="inline-flex items-center gap-1.5 text-blue-300 hover:text-blue-200 font-semibold"
                      >
                        <Users size={13} />
                        <span>
                          {evt.registrationsCount || 0} / {evt.capacity} Registered
                        </span>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setEventForm({ ...evt })}
                          className="p-1.5 rounded-lg border border-gray-700 text-gray-300 hover:text-blue-400"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmDelete({
                              title: `Delete Event "${evt.title}"?`,
                              onConfirm: async () => {
                                await adminApi.deleteEvent(evt.id);
                                showMsg('success', 'Event deleted.');
                                fetchAll();
                              },
                            })
                          }
                          className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-red-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* COMMUNITY Q&A */}
          {activeTab === 'qa' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-gray-400">Official Q&A accordion shown on the community feed.</p>
                <button
                  onClick={() => setQaForm({ question: '', answer: '', category: 'Platform', order: qaItems.length + 1, isActive: true })}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold"
                >
                  <Plus size={14} />
                  <span>Add Q&A</span>
                </button>
              </div>
              <div className="space-y-3">
                {qaItems.map((qa) => (
                  <div key={qa.id} className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-blue-300">
                          {qa.category}
                        </span>
                        <h4 className="font-bold text-white text-sm">{qa.question}</h4>
                      </div>
                      <p className="text-xs text-gray-300">{qa.answer}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        onClick={() => setQaForm({ ...qa })}
                        className="p-1.5 rounded-lg border border-gray-700 text-gray-300 hover:text-blue-400"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() =>
                          setConfirmDelete({
                            title: 'Delete Q&A Item?',
                            onConfirm: async () => {
                              await adminApi.deleteQa(qa.id);
                              showMsg('success', 'Q&A deleted.');
                              fetchAll();
                            },
                          })
                        }
                        className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-red-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ANNOUNCEMENTS */}
          {activeTab === 'announcements' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-gray-400">Live platform banners synced via WebSockets to all active users.</p>
                <button
                  onClick={() => setAnnForm({ title: '', message: '', type: 'info', isActive: true })}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold"
                >
                  <Plus size={14} />
                  <span>New Announcement</span>
                </button>
              </div>
              <div className="space-y-3">
                {announcements.map((ann) => (
                  <div key={ann.id} className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            ann.type === 'warning'
                              ? 'bg-amber-950 text-amber-300'
                              : ann.type === 'promo'
                              ? 'bg-purple-950 text-purple-300'
                              : 'bg-blue-950 text-blue-300'
                          }`}
                        >
                          {ann.type}
                        </span>
                        <h4 className="font-bold text-white text-sm">{ann.title}</h4>
                        <span
                          className={`text-[10px] font-bold ${
                            ann.isActive ? 'text-emerald-400' : 'text-gray-500'
                          }`}
                        >
                          {ann.isActive ? '• LIVE' : '• PAUSED'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-300">{ann.message}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        onClick={() => setAnnForm({ ...ann })}
                        className="p-1.5 rounded-lg border border-gray-700 text-gray-300 hover:text-blue-400"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() =>
                          setConfirmDelete({
                            title: `Delete Announcement "${ann.title}"?`,
                            onConfirm: async () => {
                              await adminApi.deleteAnnouncement(ann.id);
                              showMsg('success', 'Announcement deleted.');
                              fetchAll();
                            },
                          })
                        }
                        className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-red-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* FOOD KUJI POOLS */}
          {activeTab === 'kuji' && (
            <div className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl shadow-lg">
              <h3 className="text-sm font-bold text-white mb-1">Kuji Lottery Pool Inventory & Weights</h3>
              <p className="text-xs text-gray-400 mb-4">
                Directly control ticket supplies, rarity drops (S/A/B/C), and probability weight distribution.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {kujiPrizes.map((prize) => (
                  <div
                    key={prize.id}
                    className="p-4 bg-[#0f172a] border border-gray-700/80 rounded-2xl flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <span className="text-2xl">{prize.emoji}</span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                              prize.rarity === 'S'
                                ? 'bg-amber-400 text-black'
                                : prize.rarity === 'A'
                                ? 'bg-red-500 text-white'
                                : 'bg-blue-600 text-white'
                            }`}
                          >
                            Tier {prize.rarity}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-gray-800 text-gray-300 text-[10px] font-bold tabular-nums whitespace-nowrap">
                            ¥{prize.budgetTier}
                          </span>
                        </div>
                      </div>
                      <h4 className="font-bold text-white text-sm mb-1">{prize.name}</h4>
                      <p className="text-[11px] text-amber-300/80 mb-2">{prize.jpName}</p>
                      <p className="text-xs text-gray-400 line-clamp-2 mb-3">{prize.description}</p>
                    </div>
                    <div className="pt-3 border-t border-gray-800 flex items-center justify-between text-xs">
                      <span>
                        Tickets: <strong className="text-white">{prize.count}</strong> (w:{prize.weight})
                      </span>
                      <button
                        onClick={() => setEditingPrize({ ...prize })}
                        className="flex items-center gap-1 px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-amber-300 rounded-lg text-xs font-semibold"
                      >
                        <Edit2 size={12} />
                        <span>Edit</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* CATEGORY MODAL */}
      {catForm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveCategory}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-md w-full text-white space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{catForm.id ? 'Edit Category' : 'New Category'}</h3>
              <button type="button" onClick={() => setCatForm(null)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="Category Name"
              value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
              className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Japanese Name"
                value={catForm.jpName || ''}
                onChange={(e) => setCatForm({ ...catForm, jpName: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
              <input
                type="text"
                placeholder="Emoji Icon"
                value={catForm.icon || ''}
                onChange={(e) => setCatForm({ ...catForm, icon: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <input
                type="number"
                placeholder="Sort Order"
                value={catForm.order}
                onChange={(e) => setCatForm({ ...catForm, order: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(catForm.isActive)}
                  onChange={(e) => setCatForm({ ...catForm, isActive: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>Active</span>
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCatForm(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2 bg-emerald-600 text-white font-bold rounded-xl text-xs"
              >
                Save Category
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EVENT MODAL */}
      {eventForm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveEvent}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-lg w-full text-white space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{eventForm.id ? 'Edit Event' : 'Create Event'}</h3>
              <button type="button" onClick={() => setEventForm(null)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="Event Title"
              value={eventForm.title}
              onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
              className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Location"
                value={eventForm.location}
                onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
              <input
                type="date"
                required
                value={eventForm.date}
                onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Category"
                value={eventForm.category}
                onChange={(e) => setEventForm({ ...eventForm, category: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
              <input
                type="number"
                min={1}
                placeholder="Capacity"
                value={eventForm.capacity}
                onChange={(e) => setEventForm({ ...eventForm, capacity: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>
            <textarea
              rows={3}
              required
              placeholder="Event description..."
              value={eventForm.description}
              onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
              className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
            />
            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(eventForm.isActive)}
                  onChange={(e) => setEventForm({ ...eventForm, isActive: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>Active</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(eventForm.isFeatured)}
                  onChange={(e) => setEventForm({ ...eventForm, isFeatured: e.target.checked })}
                  className="accent-amber-400"
                />
                <span>Featured</span>
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEventForm(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2 bg-emerald-600 text-white font-bold rounded-xl text-xs"
              >
                Save Event
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ATTENDEES MODAL */}
      {attendeesModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-gray-700 rounded-3xl p-6 max-w-md w-full text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Attendees: {attendeesModal.event.title}</h3>
              <button onClick={() => setAttendeesModal(null)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            {attendeesModal.list.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">No registrations yet.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {attendeesModal.list.map((reg: any) => (
                  <div
                    key={reg.id}
                    className="p-2.5 rounded-xl bg-[#0f172a] border border-gray-800 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">@{reg.username}</p>
                      <p className="text-[11px] text-gray-400">{reg.email}</p>
                    </div>
                    <span className="text-[10px] text-gray-500">
                      {new Date(reg.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Q&A MODAL */}
      {qaForm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveQa}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-lg w-full text-white space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{qaForm.id ? 'Edit Q&A' : 'New Q&A'}</h3>
              <button type="button" onClick={() => setQaForm(null)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="Question"
              value={qaForm.question}
              onChange={(e) => setQaForm({ ...qaForm, question: e.target.value })}
              className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
            />
            <textarea
              rows={3}
              required
              placeholder="Answer"
              value={qaForm.answer}
              onChange={(e) => setQaForm({ ...qaForm, answer: e.target.value })}
              className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <input
                type="text"
                placeholder="Category"
                value={qaForm.category}
                onChange={(e) => setQaForm({ ...qaForm, category: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(qaForm.isActive)}
                  onChange={(e) => setQaForm({ ...qaForm, isActive: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>Active</span>
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQaForm(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2 bg-emerald-600 text-white font-bold rounded-xl text-xs"
              >
                Save Q&A
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ANNOUNCEMENT MODAL */}
      {annForm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveAnnouncement}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-lg w-full text-white space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{annForm.id ? 'Edit Announcement' : 'New Announcement'}</h3>
              <button type="button" onClick={() => setAnnForm(null)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="Announcement Title"
              value={annForm.title}
              onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
              className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
            />
            <textarea
              rows={3}
              required
              placeholder="Banner message..."
              value={annForm.message}
              onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })}
              className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <select
                value={annForm.type}
                onChange={(e) => setAnnForm({ ...annForm, type: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              >
                <option value="info">Info</option>
                <option value="promo">Promo</option>
                <option value="warning">Warning</option>
              </select>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(annForm.isActive)}
                  onChange={(e) => setAnnForm({ ...annForm, isActive: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>Active Banner</span>
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAnnForm(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2 bg-emerald-600 text-white font-bold rounded-xl text-xs"
              >
                Save Announcement
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT KUJI MODAL */}
      {editingPrize && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSavePrize}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-md w-full text-white space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Adjust Kuji Pool: {editingPrize.name}</h3>
              <button type="button" onClick={() => setEditingPrize(null)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Remaining Count</label>
              <input
                type="number"
                min={0}
                value={editingPrize.count}
                onChange={(e) => setEditingPrize({ ...editingPrize, count: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Lottery Weight</label>
              <input
                type="number"
                min={1}
                value={editingPrize.weight}
                onChange={(e) => setEditingPrize({ ...editingPrize, weight: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Rarity Tier</label>
              <select
                value={editingPrize.rarity}
                onChange={(e) => setEditingPrize({ ...editingPrize, rarity: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              >
                <option value="S">S - Legendary</option>
                <option value="A">A - Super Rare</option>
                <option value="B">B - Rare</option>
                <option value="C">C - Standard</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditingPrize(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2 bg-amber-500 text-black font-bold rounded-xl text-xs"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONFIRM DELETE MODAL */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-red-800/70 rounded-3xl p-6 max-w-sm w-full text-white space-y-4">
            <h3 className="text-sm font-bold text-red-300">{confirmDelete.title}</h3>
            <p className="text-xs text-gray-300">This item will be permanently removed from the CMS.</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await confirmDelete.onConfirm();
                    setConfirmDelete(null);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex-1 py-2 bg-red-600 text-white font-bold rounded-xl text-xs"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
