import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  UtensilsCrossed,
  MapPin,
  Tag,
  Hash,
  AlertCircle,
  Loader2,
  Check,
  ChevronDown,
} from 'lucide-react';
import {
  SocialPost,
  MediaAttachment,
  postService,
  socialService,
} from '../services/api';
import MultiMediaEditor from './MultiMediaEditor';

interface EditPostModalProps {
  post: SocialPost;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (updated: SocialPost) => void;
}

function buildInitialMediaList(post: SocialPost): MediaAttachment[] {
  if (Array.isArray(post.media) && post.media.length > 0) {
    return [...post.media]
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((m, idx) => ({
        ...m,
        caption: typeof m.caption === 'string' ? m.caption : '',
        displayOrder: idx,
      }));
  }
  if (post.videoUrl) {
    return [
      {
        id: `pm-${post.id}-0`,
        postId: post.id,
        url: post.videoUrl,
        mediaType: 'video',
        caption: '',
        displayOrder: 0,
      },
    ];
  }
  if (post.image) {
    return [
      {
        id: `pm-${post.id}-0`,
        postId: post.id,
        url: post.image,
        mediaType: 'image',
        caption: '',
        displayOrder: 0,
      },
    ];
  }
  return [];
}

export default function EditPostModal({
  post,
  isOpen,
  onClose,
  onSaved,
}: EditPostModalProps) {
  const [dish, setDish] = useState(post.dish);
  const [description, setDescription] = useState(post.description || '');
  const [location, setLocation] = useState(post.location || '');
  const [category, setCategory] = useState(post.category || 'Traditional');
  const [hashtagsInput, setHashtagsInput] = useState(
    (post.hashtags || []).map((t) => `#${t}`).join(' ')
  );
  const [mediaList, setMediaList] = useState<MediaAttachment[]>(() =>
    buildInitialMediaList(post)
  );
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDish(post.dish);
    setDescription(post.description || '');
    setLocation(post.location || '');
    setCategory(post.category || 'Traditional');
    setHashtagsInput((post.hashtags || []).map((t) => `#${t}`).join(' '));
    setMediaList(buildInitialMediaList(post));
    setError(null);

    socialService
      .getPublicCms()
      .then((res) => {
        if (res.data?.categories?.length) {
          setCategories(res.data.categories);
        }
      })
      .catch(() => {});

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, post, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dish.trim()) {
      setError('Dish name is required.');
      return;
    }
    if (mediaList.length === 0) {
      setError('Please keep or upload at least one photo or video.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const normalizedPayloadMedia = mediaList.map((m, idx) => ({
        ...m,
        postId: post.id,
        caption: typeof m.caption === 'string' ? m.caption.trim() : '',
        displayOrder: idx,
      }));

      const res = await postService.updatePost(post.id, {
        dish: dish.trim(),
        description: description.trim(),
        location: location.trim(),
        category: category.trim() || post.category,
        hashtags: hashtagsInput,
        media: normalizedPayloadMedia,
      });

      onSaved(res.data);
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          'Failed to save changes. Please verify your media and try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-post-modal-title"
      className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-xs"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-4xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden text-gray-900"
      >
        {/* Header */}
        <header className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-gray-200 flex items-center justify-between gap-3 bg-white">
          <div className="min-w-0">
            <h3
              id="edit-post-modal-title"
              className="font-black text-base sm:text-lg text-gray-900 truncate"
            >
              Edit Dish Post
            </h3>
            <p className="text-xs text-gray-500 truncate">
              Update dish details, edit individual captions, or reorder &amp; manage photos/videos
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center flex-shrink-0 transition"
          >
            <X size={18} />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-start gap-2">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Media & Individual Captions Editor */}
            <div className="lg:col-span-7 space-y-2">
              <MultiMediaEditor
                mediaList={mediaList}
                onChange={setMediaList}
                requireAtLeastOne
                onUploadStateChange={setUploadingMedia}
                onError={(msg) => {
                  if (msg) setError(msg);
                }}
                compact
              />
            </div>

            {/* Post Metadata Fields */}
            <div className="lg:col-span-5 space-y-3.5">
              <div>
                <label
                  htmlFor="edit-post-dish"
                  className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1"
                >
                  Dish Name *
                </label>
                <div className="relative">
                  <UtensilsCrossed
                    size={15}
                    className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    id="edit-post-dish"
                    type="text"
                    required
                    value={dish}
                    onChange={(e) => setDish(e.target.value)}
                    placeholder="Dish name"
                    className="w-full ps-9 pe-3 py-2.5 min-h-[44px] rounded-xl text-[15px] sm:text-sm bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="edit-post-description"
                    className="text-xs font-bold uppercase tracking-wider text-gray-600"
                  >
                    Main Post Caption (Optional)
                  </label>
                  <span className="text-[11px] text-gray-400 tabular-nums">
                    {description.length}
                  </span>
                </div>
                <textarea
                  id="edit-post-description"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional overall story or tasting notes (leave blank if using photo captions only)..."
                  className="w-full px-3 py-2.5 rounded-xl text-[15px] sm:text-sm bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] resize-y min-h-[96px]"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-post-category"
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-600 mb-1"
                >
                  <Tag size={12} />
                  <span>Category</span>
                </label>
                <div className="relative">
                  <select
                    id="edit-post-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full appearance-none ps-3 pe-9 py-2.5 min-h-[44px] rounded-xl text-[15px] sm:text-sm bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:border-[var(--color-brand-primary)]"
                  >
                    {categories.length > 0 ? (
                      categories.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="Traditional">Traditional</option>
                        <option value="Street Food">Street Food</option>
                        <option value="Fine Dining">Fine Dining</option>
                        <option value="Noodles & Ramen">Noodles &amp; Ramen</option>
                        <option value="Dessert & Sweets">Dessert &amp; Sweets</option>
                      </>
                    )}
                  </select>
                  <ChevronDown
                    size={15}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-post-location"
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-600 mb-1"
                >
                  <MapPin size={12} />
                  <span>Location</span>
                </label>
                <div className="relative">
                  <MapPin
                    size={15}
                    className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    id="edit-post-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="City or restaurant location"
                    className="w-full ps-9 pe-3 py-2.5 min-h-[44px] rounded-xl text-[15px] sm:text-sm bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-post-hashtags"
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-600 mb-1"
                >
                  <Hash size={12} />
                  <span>Hashtags</span>
                </label>
                <div className="relative">
                  <Hash
                    size={15}
                    className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    id="edit-post-hashtags"
                    type="text"
                    value={hashtagsInput}
                    onChange={(e) => setHashtagsInput(e.target.value)}
                    placeholder="#ramen #tokyo"
                    className="w-full ps-9 pe-3 py-2.5 min-h-[44px] rounded-xl text-[15px] sm:text-sm bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="shrink-0 px-4 sm:px-6 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] border-t border-gray-200 bg-gray-50/90 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-100 text-xs sm:text-sm font-bold text-gray-700 min-h-[44px] transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || uploadingMedia || mediaList.length === 0}
            className="px-5 py-2.5 rounded-xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-xs sm:text-sm font-bold min-h-[44px] disabled:opacity-50 flex items-center gap-2 transition shadow-sm"
          >
            {saving ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                <span>Saving Changes...</span>
              </>
            ) : (
              <>
                <Check size={15} />
                <span>Save Changes</span>
              </>
            )}
          </button>
        </footer>
      </form>
    </div>,
    document.body
  );
}
