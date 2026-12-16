import React, { useState, useEffect, useCallback } from 'react';
import {
  Gift,
  Plus,
  Edit2,
  Trash2,
  Search,
  RefreshCw,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ToggleLeft,
  ToggleRight,
  UtensilsCrossed,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';

interface KujiFormState {
  id?: string;
  name: string;
  jpName: string;
  description: string;
  category: string;
  budgetTier: string;
  price: string;
  rarity: 'S' | 'A' | 'B' | 'C';
  count: number;
  weight: number;
  emoji: string;
  image: string;
  isActive: boolean;
}

const DEFAULT_CATEGORIES = [
  'Japanese',
  'Ramen',
  'Sushi',
  'Curry',
  'Donburi',
  'Yakiniku & Wagyu',
  'Street Food',
  'Izakaya',
  'Desserts',
  'Vegetarian',
];

const PRESET_TIERS = ['500', '1000', '1500', '2000', '3000', '5000'];

function createEmptyForm(): KujiFormState {
  return {
    name: '',
    jpName: '',
    description: '',
    category: 'Japanese',
    budgetTier: '1000',
    price: '¥1,000',
    rarity: 'A',
    count: 50,
    weight: 25,
    emoji: '🍱',
    image: '',
    isActive: true,
  };
}

export default function AdminKujiView() {
  const [prizes, setPrizes] = useState<any[]>([]);
  const [budgetTiers, setBudgetTiers] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });

  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [formModal, setFormModal] = useState<KujiFormState | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const showMsg = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const fetchKuji = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const res = await adminApi.getKujiPrizes({
          query: query.trim() || undefined,
          budgetTier: tierFilter,
          category: categoryFilter,
          status: statusFilter,
          page,
          limit: 12,
        });
        setPrizes(res.data.prizes || []);
        setBudgetTiers(res.data.budgetTiers || []);
        setCategories(res.data.categories || []);
        setTotalCount(res.data.totalCount ?? 0);
        setActiveCount(res.data.activeCount ?? 0);
        if (res.data.pagination) {
          setPagination(res.data.pagination);
        } else {
          setPagination({ page: 1, limit: 12, total: (res.data.prizes || []).length, totalPages: 1 });
        }
      } catch (err: any) {
        showMsg('error', err.response?.data?.error || 'Failed to load Food Kuji dishes.');
      } finally {
        setLoading(false);
      }
    },
    [query, tierFilter, categoryFilter, statusFilter]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchKuji(1);
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchKuji]);

  const handleImageUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !formModal) return;
    const file = files[0];
    setUploadingImage(true);
    try {
      const res = await adminApi.uploadMedia(file);
      const uploadedUrl = res.data?.url || res.data?.file?.url || '';
      if (uploadedUrl) {
        setFormModal((prev) => (prev ? { ...prev, image: uploadedUrl } : prev));
        showMsg('success', 'Dish image uploaded.');
      }
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formModal) return;
    setSavingForm(true);
    try {
      const payload = {
        name: formModal.name.trim(),
        jpName: formModal.jpName.trim() || formModal.name.trim(),
        description: formModal.description.trim(),
        category: formModal.category.trim() || 'Japanese',
        budgetTier: String(formModal.budgetTier).replace(/[^\d]/g, '') || '1000',
        price:
          formModal.price.trim() ||
          `¥${Number(String(formModal.budgetTier).replace(/[^\d]/g, '') || 1000).toLocaleString()}`,
        rarity: formModal.rarity,
        count: Number(formModal.count) || 0,
        weight: Math.max(1, Number(formModal.weight) || 1),
        emoji: formModal.emoji.trim() || '🍱',
        image: formModal.image.trim(),
        isActive: formModal.isActive,
      };

      if (formModal.id) {
        await adminApi.updateKujiPrize(formModal.id, payload);
        showMsg('success', `Updated Food Kuji dish "${payload.name}".`);
      } else {
        await adminApi.createKujiPrize(payload);
        showMsg('success', `Added Food Kuji dish "${payload.name}".`);
      }
      setFormModal(null);
      await fetchKuji(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to save Food Kuji dish.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleActive = async (prize: any) => {
    setBusyId(prize.id);
    try {
      await adminApi.updateKujiPrize(prize.id, { isActive: !prize.isActive });
      showMsg(
        'success',
        `${prize.name} is now ${!prize.isActive ? 'active in Food Kuji' : 'paused'}.`
      );
      await fetchKuji(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to update dish status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await adminApi.deleteKujiPrize(deleteTarget.id);
      showMsg('success', `Deleted "${deleteTarget.name}" from Food Kuji.`);
      setDeleteTarget(null);
      await fetchKuji(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to delete Kuji dish.');
    } finally {
      setBusyId(null);
    }
  };

  const allCategoryChoices = Array.from(new Set([...DEFAULT_CATEGORIES, ...categories])).sort();
  const allTierChoices = Array.from(new Set([...PRESET_TIERS, ...budgetTiers])).sort(
    (a, b) => Number(a) - Number(b)
  );

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-600/50 text-emerald-200'
              : 'bg-red-950/60 border-red-600/50 text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header & Add Dish Action */}
      <div className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Gift size={16} className="text-amber-400" />
            <span>Food Kuji Dishes Catalog</span>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold">
              {activeCount} Active / {totalCount} Total
            </span>
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Create unlimited Kuji dishes with images, categories, budget tiers, rarity weights, and live availability.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchKuji(pagination.page)}
            className="px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-xs text-gray-300 hover:text-white flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setFormModal(createEmptyForm())}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Plus size={14} />
            <span>Add Kuji Dish</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="p-3 bg-[#161f30] border border-gray-800 rounded-2xl flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dish name, Japanese name, category, description..."
            className="w-full pl-9 pr-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="px-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white focus:outline-none"
          >
            <option value="all">All Budget Tiers</option>
            {allTierChoices.map((t) => (
              <option key={t} value={t}>
                ¥{Number(t).toLocaleString()} Tier
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>
      </div>

      {/* Dish Cards Grid */}
      <div className="bg-[#161f30] border border-gray-800 rounded-2xl overflow-hidden shadow-lg p-4">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-400">Loading Food Kuji dishes...</div>
        ) : prizes.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <UtensilsCrossed size={28} className="mx-auto text-gray-500" />
            <p className="text-xs font-semibold text-gray-300">No Food Kuji dishes match your filters.</p>
            <button
              type="button"
              onClick={() => setFormModal(createEmptyForm())}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 mt-2"
            >
              <Plus size={13} />
              <span>Create First Dish</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {prizes.map((prize) => (
              <div
                key={prize.id}
                className={`p-4 bg-[#0f172a] border rounded-2xl flex flex-col justify-between transition ${
                  prize.isActive ? 'border-gray-700/80' : 'border-gray-800/70 opacity-65'
                }`}
              >
                <div>
                  {/* Image or Emoji */}
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-slate-800 border border-gray-700 flex-shrink-0 flex items-center justify-center text-2xl">
                      {prize.image ? (
                        <img src={prize.image} alt={prize.name} className="w-full h-full object-cover" />
                      ) : (
                        <span>{prize.emoji || '🍱'}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1 mb-1">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${
                            prize.rarity === 'S'
                              ? 'bg-amber-400 text-black'
                              : prize.rarity === 'A'
                              ? 'bg-red-500 text-white'
                              : prize.rarity === 'B'
                              ? 'bg-blue-600 text-white'
                              : 'bg-gray-700 text-gray-200'
                          }`}
                        >
                          Tier {prize.rarity}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-gray-800 text-amber-300 text-[10px] font-bold tabular-nums">
                          ¥{Number(prize.budgetTier).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[10px] text-gray-400 truncate">
                        {prize.category || 'Japanese'} • {prize.price}
                      </p>
                    </div>
                  </div>

                  <h4 className="font-bold text-white text-sm leading-snug mb-0.5 line-clamp-1">
                    {prize.name}
                  </h4>
                  <p className="text-[11px] text-amber-300/80 mb-1.5 line-clamp-1">{prize.jpName}</p>
                  <p className="text-xs text-gray-400 line-clamp-2 mb-3">{prize.description}</p>
                </div>

                <div className="pt-3 border-t border-gray-800 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span>
                      Stock: <strong className="text-white">{prize.count}</strong> • Weight:{' '}
                      <strong className="text-white">{prize.weight}</strong>
                    </span>
                    <button
                      type="button"
                      disabled={busyId === prize.id}
                      onClick={() => handleToggleActive(prize)}
                      className={`inline-flex items-center gap-1 font-bold text-[11px] ${
                        prize.isActive ? 'text-emerald-400' : 'text-gray-500'
                      }`}
                      title={prize.isActive ? 'Disable dish' : 'Activate dish'}
                    >
                      {prize.isActive ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                      <span>{prize.isActive ? 'Active' : 'Paused'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFormModal({
                          id: prize.id,
                          name: prize.name || '',
                          jpName: prize.jpName || '',
                          description: prize.description || '',
                          category: prize.category || 'Japanese',
                          budgetTier: String(prize.budgetTier || '1000'),
                          price: prize.price || `¥${prize.budgetTier}`,
                          rarity: (prize.rarity || 'A') as 'S' | 'A' | 'B' | 'C',
                          count: Number(prize.count ?? 0),
                          weight: Number(prize.weight ?? 10),
                          emoji: prize.emoji || '🍱',
                          image: prize.image || '',
                          isActive: Boolean(prize.isActive),
                        })
                      }
                      className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 bg-gray-800 hover:bg-gray-700 text-amber-300 rounded-lg text-xs font-semibold"
                    >
                      <Edit2 size={12} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(prize)}
                      className="px-2.5 py-1.5 bg-gray-800 hover:bg-red-950/70 text-red-400 rounded-lg text-xs font-semibold"
                      title="Delete Dish"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        <div className="mt-4 pt-3 border-t border-gray-800 flex items-center justify-between text-xs text-gray-400">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} dishes shown)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fetchKuji(pagination.page - 1)}
              disabled={pagination.page <= 1 || loading}
              className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => fetchKuji(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages || loading}
              className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* CREATE / EDIT KUJI DISH MODAL */}
      {formModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSubmitForm}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-xl w-full text-white space-y-3.5 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {formModal.id ? `Edit Kuji Dish: ${formModal.name}` : 'Add New Food Kuji Dish'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModal(null)}
                className="text-gray-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Dish Name *
                </label>
                <input
                  type="text"
                  required
                  value={formModal.name}
                  onChange={(e) => setFormModal({ ...formModal, name: e.target.value })}
                  placeholder="e.g. Truffle Tonkotsu Ramen"
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Japanese Name
                </label>
                <input
                  type="text"
                  value={formModal.jpName}
                  onChange={(e) => setFormModal({ ...formModal, jpName: e.target.value })}
                  placeholder="e.g. トリュフ豚骨ラーメン"
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
            </div>

            {/* Dish Image Upload + URL */}
            <div className="p-3 bg-[#0f172a] border border-gray-700 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-gray-300 uppercase font-semibold">
                  Dish Image (Upload or URL)
                </span>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold hover:bg-emerald-600/30">
                  <Upload size={13} />
                  <span>{uploadingImage ? 'Uploading...' : formModal.image ? 'Replace Image' : 'Upload Image'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploadingImage}
                    onChange={(e) => handleImageUpload(e.target.files)}
                  />
                </label>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-800 border border-gray-700 flex items-center justify-center flex-shrink-0 text-2xl">
                  {formModal.image ? (
                    <img src={formModal.image} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <span>{formModal.emoji || '🍱'}</span>
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <input
                    type="text"
                    value={formModal.image}
                    onChange={(e) => setFormModal({ ...formModal, image: e.target.value })}
                    placeholder="Image URL (/uploads/... or https://...)"
                    className="w-full px-3 py-1.5 bg-[#161f30] border border-gray-700 rounded-xl text-xs"
                  />
                  {formModal.image && (
                    <button
                      type="button"
                      onClick={() => setFormModal({ ...formModal, image: '' })}
                      className="text-[11px] text-red-400 hover:underline"
                    >
                      Remove image (use emoji fallback)
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Category
                </label>
                <input
                  type="text"
                  list="kuji-category-list"
                  value={formModal.category}
                  onChange={(e) => setFormModal({ ...formModal, category: e.target.value })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
                <datalist id="kuji-category-list">
                  {allCategoryChoices.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Budget Tier (¥) *
                </label>
                <input
                  type="number"
                  min={100}
                  step={100}
                  required
                  value={formModal.budgetTier}
                  onChange={(e) => setFormModal({ ...formModal, budgetTier: e.target.value })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Display Price
                </label>
                <input
                  type="text"
                  value={formModal.price}
                  onChange={(e) => setFormModal({ ...formModal, price: e.target.value })}
                  placeholder="¥1,000"
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Rarity Tier
                </label>
                <select
                  value={formModal.rarity}
                  onChange={(e) =>
                    setFormModal({ ...formModal, rarity: e.target.value as 'S' | 'A' | 'B' | 'C' })
                  }
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                >
                  <option value="S">S - Legendary</option>
                  <option value="A">A - Super Rare</option>
                  <option value="B">B - Rare</option>
                  <option value="C">C - Standard</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Stock Count
                </label>
                <input
                  type="number"
                  min={0}
                  value={formModal.count}
                  onChange={(e) => setFormModal({ ...formModal, count: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Weight
                </label>
                <input
                  type="number"
                  min={1}
                  value={formModal.weight}
                  onChange={(e) => setFormModal({ ...formModal, weight: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Emoji Fallback
                </label>
                <input
                  type="text"
                  value={formModal.emoji}
                  onChange={(e) => setFormModal({ ...formModal, emoji: e.target.value })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm text-center"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={formModal.description}
                onChange={(e) => setFormModal({ ...formModal, description: e.target.value })}
                placeholder="Describe flavor profile, signature ingredients, and experience..."
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={formModal.isActive}
                onChange={(e) => setFormModal({ ...formModal, isActive: e.target.checked })}
                className="accent-emerald-500"
              />
              <span>Active (eligible for Food Kuji draws immediately)</span>
            </label>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFormModal(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingForm || uploadingImage}
                className="flex-1 py-2 bg-amber-500 hover:bg-amber-400 text-black font-bold rounded-xl text-xs disabled:opacity-50"
              >
                {savingForm ? 'Saving...' : formModal.id ? 'Save Dish Changes' : 'Create Kuji Dish'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONFIRM DELETE DISH MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-red-800/70 rounded-3xl p-6 max-w-sm w-full text-white space-y-4">
            <h3 className="text-sm font-bold text-red-300">Delete Kuji Dish?</h3>
            <p className="text-xs text-gray-300">
              Remove <strong>{deleteTarget.name}</strong> (¥{Number(deleteTarget.budgetTier).toLocaleString()}, Tier{' '}
              {deleteTarget.rarity}) from the Food Kuji pool?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={handleConfirmDelete}
                className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs"
              >
                {busyId === deleteTarget.id ? 'Deleting...' : 'Delete Dish'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
