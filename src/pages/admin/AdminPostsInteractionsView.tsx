import React, { useState, useEffect } from 'react';
import {
  FileText,
  MessageSquare,
  Flag,
  Plus,
  Trash2,
  CheckCircle,
  AlertTriangle,
  EyeOff,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
  Edit2,
  MapPin,
  Heart,
  Star,
  Megaphone,
  Upload,
  Film,
  Image as ImageIcon,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { mediaService, MediaAttachment } from '../../services/api';
import AdminDeletedPostsView from './AdminDeletedPostsView';

type ModerationTab = 'posts' | 'comments' | 'reports' | 'deleted';

export default function AdminPostsInteractionsView({
  initialSubTab,
}: {
  initialSubTab?: ModerationTab;
}) {
  const [activeTab, setActiveTab] = useState<ModerationTab>(initialSubTab || 'posts');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Posts state
  const [posts, setPosts] = useState<any[]>([]);
  const [deletedPostsCount, setDeletedPostsCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [postSearch, setPostSearch] = useState('');
  const [postStatusFilter, setPostStatusFilter] = useState('all');
  const [postsLoading, setPostsLoading] = useState(true);
  const [categories, setCategories] = useState<string[]>([
    'Traditional',
    'Street Food',
    'Ramen & Noodles',
    'Sushi & Seafood',
    'Desserts & Matcha',
    'Vegan / Plant-Based',
  ]);

  // Curate & Edit modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPost, setNewPost] = useState({
    dish: '',
    description: '',
    location: '',
    category: 'Traditional',
    image: '',
    hashtags: '',
    isFeatured: false,
    isSponsored: false,
  });
  const [uploadedMedia, setUploadedMedia] = useState<MediaAttachment[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [editingPost, setEditingPost] = useState<any | null>(null);

  // Comments state
  const [comments, setComments] = useState<any[]>([]);
  const [commentQuery, setCommentQuery] = useState('');
  const [commentsLoading, setCommentsLoading] = useState(false);

  // Reports state
  const [reports, setReports] = useState<any[]>([]);
  const [reportFilter, setReportFilter] = useState<'all' | 'open' | 'resolved' | 'dismissed'>('all');
  const [reportsLoading, setReportsLoading] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  // Confirm delete modal
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const showMsg = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const fetchCategories = async () => {
    try {
      const res = await adminApi.getCmsOverview();
      if (Array.isArray(res.data?.categories) && res.data.categories.length > 0) {
        setCategories(res.data.categories.map((c: any) => c.name));
      }
    } catch {
      // keep defaults
    }
  };

  const fetchPosts = async (page = 1) => {
    setPostsLoading(true);
    try {
      const res = await adminApi.getPosts({
        page,
        limit: 12,
        query: postSearch,
        status: postStatusFilter,
      });
      setPosts(res.data.posts || []);
      if (typeof res.data.deletedCount === 'number') {
        setDeletedPostsCount(res.data.deletedCount);
      }
      setPagination(res.data.pagination || { page: 1, limit: 12, total: 0, totalPages: 1 });
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to load posts.');
    } finally {
      setPostsLoading(false);
    }
  };

  const fetchComments = async () => {
    setCommentsLoading(true);
    try {
      const res = await adminApi.getComments({ query: commentQuery });
      setComments(res.data.comments || []);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to load comments.');
    } finally {
      setCommentsLoading(false);
    }
  };

  const fetchReports = async () => {
    setReportsLoading(true);
    try {
      const res = await adminApi.getReports(reportFilter);
      setReports(res.data.reports || []);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to load reports.');
    } finally {
      setReportsLoading(false);
    }
  };

  useEffect(() => {
    if (initialSubTab) {
      setActiveTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    fetchCategories();
    fetchReports();
    fetchPosts(1);
  }, []);

  useEffect(() => {
    if (activeTab === 'posts') fetchPosts(1);
    if (activeTab === 'comments') fetchComments();
    if (activeTab === 'reports') fetchReports();
  }, [activeTab, postStatusFilter, reportFilter]);

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingMedia(true);
    setUploadProgress(0);
    try {
      const res = await mediaService.uploadFiles(Array.from(files), setUploadProgress);
      setUploadedMedia((prev) => [...prev, ...(res.data.files || [])]);
      showMsg('success', `Uploaded ${res.data.files?.length || 0} media file(s).`);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Media upload failed.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPost.dish.trim() || !newPost.description.trim()) return;
    setActionBusy(true);
    try {
      const firstImage = uploadedMedia.find((m) => m.mediaType === 'image')?.url || newPost.image.trim();
      const firstVideo = uploadedMedia.find((m) => m.mediaType === 'video')?.url;
      await adminApi.createPost({
        dish: newPost.dish.trim(),
        description: newPost.description.trim(),
        location: newPost.location.trim(),
        category: newPost.category,
        image: firstImage || undefined,
        videoUrl: firstVideo || undefined,
        media: uploadedMedia.length > 0 ? uploadedMedia : undefined,
        hashtags: newPost.hashtags
          .split(',')
          .map((t) => t.replace(/^#/, '').trim())
          .filter(Boolean),
        isFeatured: newPost.isFeatured,
        isSponsored: newPost.isSponsored,
      });
      setShowCreateModal(false);
      setNewPost({
        dish: '',
        description: '',
        location: '',
        category: categories[0] || 'Traditional',
        image: '',
        hashtags: '',
        isFeatured: false,
        isSponsored: false,
      });
      setUploadedMedia([]);
      showMsg('success', 'Official curated post published.');
      fetchPosts(1);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to publish official post.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleTogglePostFlag = async (post: any, field: 'isFeatured' | 'isSponsored') => {
    try {
      await adminApi.editPost(post.id, { [field]: !post[field] });
      showMsg('success', `Updated ${field === 'isFeatured' ? 'Featured' : 'Sponsored'} status for "${post.dish}".`);
      fetchPosts(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to update post highlight.');
    }
  };

  const handleSaveEditPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost) return;
    setActionBusy(true);
    try {
      await adminApi.editPost(editingPost.id, {
        dish: editingPost.dish,
        description: editingPost.description,
        location: editingPost.location,
        category: editingPost.category,
        status: editingPost.status,
        isFeatured: Boolean(editingPost.isFeatured),
        isSponsored: Boolean(editingPost.isSponsored),
        hashtags: String(editingPost.hashtagsInput || '')
          .split(',')
          .map((t) => t.replace(/^#/, '').trim())
          .filter(Boolean),
      });
      setEditingPost(null);
      showMsg('success', 'Post updated successfully.');
      fetchPosts(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to update post.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleUpdatePostStatus = async (id: string, status: 'published' | 'flagged' | 'hidden') => {
    try {
      await adminApi.updatePostStatus(id, status);
      showMsg('success', `Post marked as ${status}.`);
      fetchPosts(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to update post status.');
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: 'resolved' | 'dismissed',
    action?: 'hide' | 'delete'
  ) => {
    try {
      await adminApi.resolveReport(reportId, {
        status,
        action,
        resolutionNote: resolutionNotes[reportId] || undefined,
      });
      showMsg('success', `Report marked ${status}${action ? ` (${action})` : ''}.`);
      fetchReports();
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to resolve report.');
    }
  };

  const openReportsCount = reports.filter((r) => r.status === 'open').length;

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
          <button onClick={() => setBanner(null)} className="text-current opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Sub-tab navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-800 pb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setActiveTab('posts')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'posts'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-[#161f30] text-gray-400 hover:text-white border border-gray-800'
            }`}
          >
            <FileText size={15} />
            <span>Posts Management</span>
          </button>

          <button
            onClick={() => setActiveTab('comments')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'comments'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-[#161f30] text-gray-400 hover:text-white border border-gray-800'
            }`}
          >
            <MessageSquare size={15} />
            <span>Comments Moderation</span>
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'reports'
                ? 'bg-red-600 text-white shadow-md'
                : 'bg-[#161f30] text-gray-400 hover:text-white border border-gray-800'
            }`}
          >
            <Flag size={15} />
            <span>Reports Queue</span>
            {openReportsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-black">
                {openReportsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('deleted')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'deleted'
                ? 'bg-rose-700 text-white shadow-md'
                : 'bg-[#161f30] text-gray-400 hover:text-white border border-gray-800'
            }`}
          >
            <Trash2 size={15} />
            <span>Deleted Posts</span>
            {deletedPostsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-red-950 text-red-200 border border-red-400/40">
                {deletedPostsCount}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'posts' && (
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
          >
            <Plus size={15} />
            <span>Curate Official Post</span>
          </button>
        )}
      </div>

      {/* ======================================= */}
      {/* TAB 1: POSTS MANAGEMENT */}
      {/* ======================================= */}
      {activeTab === 'posts' && (
        <div className="space-y-4">
          <div className="p-3 bg-[#161f30] border border-gray-800 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchPosts(1);
              }}
              className="relative flex-1 w-full"
            >
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={postSearch}
                onChange={(e) => setPostSearch(e.target.value)}
                placeholder="Search dish, caption, #hashtag, @author, or city..."
                className="w-full pl-9 pr-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
              />
            </form>

            <select
              value={postStatusFilter}
              onChange={(e) => setPostStatusFilter(e.target.value)}
              className="px-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white focus:outline-none cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="flagged">Flagged</option>
              <option value="hidden">Hidden</option>
            </select>

            <button
              onClick={() => fetchPosts(pagination.page)}
              className="px-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-gray-300 hover:text-white flex items-center justify-center gap-1.5"
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="bg-[#161f30] border border-gray-800 rounded-2xl overflow-hidden shadow-lg">
            {postsLoading ? (
              <div className="p-12 text-center text-xs text-gray-400">Loading posts...</div>
            ) : posts.length === 0 ? (
              <div className="p-12 text-center text-xs text-gray-500">No posts match the criteria.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider font-semibold">
                      <th className="py-3 px-4">Dish & Media</th>
                      <th className="py-3 px-4">Author</th>
                      <th className="py-3 px-4">Placement</th>
                      <th className="py-3 px-4">Engagement</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60">
                    {posts.map((post) => {
                      const hasVideo =
                        Boolean(post.videoUrl) ||
                        (Array.isArray(post.media) && post.media.some((m: any) => m.mediaType === 'video'));
                      return (
                        <tr key={post.id} className="hover:bg-gray-800/20 transition">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-gray-700 flex-shrink-0 bg-slate-900">
                                {post.image ? (
                                  <img src={post.image} alt={post.dish} className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-gray-500">
                                    <ImageIcon size={16} />
                                  </div>
                                )}
                                {hasVideo && (
                                  <span className="absolute bottom-0.5 right-0.5 bg-black/80 text-white px-1 rounded text-[9px] font-bold flex items-center gap-0.5">
                                    <Film size={9} />
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 max-w-xs">
                                <h4 className="font-bold text-white text-xs truncate">{post.dish}</h4>
                                <p className="text-gray-400 text-[11px] truncate">{post.description}</p>
                                <div className="flex items-center gap-2 mt-0.5 text-[10px] text-gray-500">
                                  <span className="flex items-center gap-0.5 truncate">
                                    <MapPin size={10} />
                                    {post.location}
                                  </span>
                                  <span>• {post.category}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-gray-300">
                            <div className="flex items-center gap-2">
                              <img
                                src={post.author?.avatar}
                                alt={post.author?.username}
                                className="w-6 h-6 rounded-full object-cover"
                              />
                              <span>@{post.author?.username}</span>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                onClick={() => handleTogglePostFlag(post, 'isFeatured')}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border transition ${
                                  post.isFeatured
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                    : 'bg-slate-900 text-gray-500 border-gray-700 hover:text-gray-300'
                                }`}
                              >
                                <Star size={10} />
                                <span>Featured</span>
                              </button>
                              <button
                                onClick={() => handleTogglePostFlag(post, 'isSponsored')}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border transition ${
                                  post.isSponsored
                                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                                    : 'bg-slate-900 text-gray-500 border-gray-700 hover:text-gray-300'
                                }`}
                              >
                                <Megaphone size={10} />
                                <span>Sponsored</span>
                              </button>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-gray-300 text-[11px]">
                            <div className="flex items-center gap-3">
                              <span className="flex items-center gap-1">
                                <Heart size={12} className="text-red-400" />
                                {post.likesCount ?? post.likes ?? 0}
                              </span>
                              <span className="flex items-center gap-1 text-blue-300">
                                <MessageSquare size={12} />
                                {post.commentsCount ?? 0}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                post.status === 'published'
                                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                                  : post.status === 'flagged'
                                  ? 'bg-amber-950 text-amber-400 border border-amber-500/30'
                                  : 'bg-red-950 text-red-400 border border-red-500/30'
                              }`}
                            >
                              {post.status}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() =>
                                  setEditingPost({
                                    ...post,
                                    hashtagsInput: (post.hashtags || []).join(', '),
                                  })
                                }
                                title="Edit Post"
                                className="p-1.5 rounded-lg border border-gray-700 text-gray-300 hover:text-blue-400 hover:bg-blue-950/30 transition"
                              >
                                <Edit2 size={14} />
                              </button>

                              {post.status !== 'published' && (
                                <button
                                  onClick={() => handleUpdatePostStatus(post.id, 'published')}
                                  title="Approve & Publish"
                                  className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-emerald-400 hover:bg-emerald-950/30 transition"
                                >
                                  <CheckCircle size={14} />
                                </button>
                              )}

                              {post.status !== 'flagged' && (
                                <button
                                  onClick={() => handleUpdatePostStatus(post.id, 'flagged')}
                                  title="Flag for Review"
                                  className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-amber-400 hover:bg-amber-950/30 transition"
                                >
                                  <AlertTriangle size={14} />
                                </button>
                              )}

                              {post.status !== 'hidden' && (
                                <button
                                  onClick={() => handleUpdatePostStatus(post.id, 'hidden')}
                                  title="Hide from Feeds"
                                  className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-gray-200 hover:bg-gray-800 transition"
                                >
                                  <EyeOff size={14} />
                                </button>
                              )}

                              <button
                                onClick={() =>
                                  setConfirmModal({
                                    title: 'Move Post to Deleted Posts?',
                                    message: `"${post.dish}" will be hidden from all feeds, profiles, and Meal Planner recommendations while preserving its media and IDs. You can restore or permanently delete it from Deleted Posts.`,
                                    onConfirm: async () => {
                                      const res = await adminApi.deletePost(post.id);
                                      showMsg('success', res.data?.message || `Moved "${post.dish}" to Deleted Posts.`);
                                      fetchPosts(pagination.page);
                                    },
                                  })
                                }
                                title="Move Post to Trash"
                                className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-red-400 hover:bg-red-950/40 transition"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="p-3 bg-[#0f172a] border-t border-gray-800 flex items-center justify-between text-xs text-gray-400">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} posts)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => fetchPosts(pagination.page - 1)}
                  disabled={pagination.page <= 1}
                  className="p-1 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  onClick={() => fetchPosts(pagination.page + 1)}
                  disabled={pagination.page >= pagination.totalPages}
                  className="p-1 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================= */}
      {/* TAB 2: COMMENTS MODERATION */}
      {/* ======================================= */}
      {activeTab === 'comments' && (
        <div className="space-y-4">
          <div className="p-3 bg-[#161f30] border border-gray-800 rounded-2xl flex flex-col sm:flex-row gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchComments();
              }}
              className="relative flex-1"
            >
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={commentQuery}
                onChange={(e) => setCommentQuery(e.target.value)}
                placeholder="Search comment text or @username..."
                className="w-full pl-9 pr-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
            </form>
            <button
              onClick={fetchComments}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition"
            >
              Search Comments
            </button>
          </div>

          <div className="bg-[#161f30] border border-gray-800 rounded-2xl overflow-hidden shadow-lg">
            {commentsLoading ? (
              <div className="p-12 text-center text-xs text-gray-400">Loading comments...</div>
            ) : comments.length === 0 ? (
              <div className="p-12 text-center text-xs text-gray-500">No comments found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider font-semibold">
                      <th className="py-3 px-4">Author</th>
                      <th className="py-3 px-4">Dish / Post</th>
                      <th className="py-3 px-4">Comment</th>
                      <th className="py-3 px-4">Created</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60">
                    {comments.map((c) => (
                      <tr key={c.id} className="hover:bg-gray-800/20 transition">
                        <td className="py-3 px-4 text-gray-200 font-semibold">@{c.username}</td>
                        <td className="py-3 px-4 text-gray-400 max-w-[180px] truncate">{c.postDish}</td>
                        <td className="py-3 px-4 text-white max-w-md">
                          <div className="flex items-center gap-2">
                            {c.parentId && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-blue-300 font-mono">
                                Reply
                              </span>
                            )}
                            <span className="break-words">{c.text}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-gray-500 text-[11px] whitespace-nowrap">
                          {new Date(c.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() =>
                              setConfirmModal({
                                title: 'Delete Comment',
                                message: `Remove comment by @${c.username}: "${c.text.slice(0, 80)}"?`,
                                onConfirm: async () => {
                                  await adminApi.deleteComment(c.id);
                                  showMsg('success', 'Comment removed.');
                                  fetchComments();
                                },
                              })
                            }
                            className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-red-400 hover:bg-red-950/40 transition"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================================= */}
      {/* TAB 3: REPORTS QUEUE */}
      {/* ======================================= */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              {(['all', 'open', 'resolved', 'dismissed'] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => setReportFilter(status)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition ${
                    reportFilter === status
                      ? 'bg-red-600 text-white'
                      : 'bg-[#161f30] text-gray-400 border border-gray-800 hover:text-white'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            <button
              onClick={fetchReports}
              className="px-3 py-1.5 bg-[#161f30] border border-gray-800 rounded-xl text-xs text-gray-300 hover:text-white flex items-center gap-1.5"
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
          </div>

          {reportsLoading ? (
            <div className="p-12 text-center text-xs text-gray-400 bg-[#161f30] border border-gray-800 rounded-2xl">
              Loading moderation reports...
            </div>
          ) : reports.length === 0 ? (
            <div className="p-12 text-center bg-[#161f30] border border-gray-800 rounded-2xl space-y-2">
              <ShieldCheck size={32} className="mx-auto text-emerald-400" />
              <p className="text-xs font-semibold text-gray-300">No reports in this queue.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                          rep.status === 'open'
                            ? 'bg-red-950 text-red-400 border border-red-500/40'
                            : rep.status === 'resolved'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/40'
                            : 'bg-gray-800 text-gray-400'
                        }`}
                      >
                        {rep.status}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-bold uppercase text-amber-300">
                        {rep.targetType}
                      </span>
                      <span className="text-xs font-bold text-white">{rep.reason}</span>
                    </div>
                    <span className="text-[11px] text-gray-500">
                      Reported by @{rep.reporterUsername} • {new Date(rep.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#0f172a] border border-gray-800 text-xs text-gray-300">
                    <span className="text-[10px] uppercase tracking-wider text-gray-500 block mb-0.5">Target</span>
                    <strong className="text-white">{rep.targetPreview}</strong>
                    {rep.details && <p className="text-gray-400 mt-1">{rep.details}</p>}
                  </div>

                  {rep.status === 'open' ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={resolutionNotes[rep.id] || ''}
                        onChange={(e) => setResolutionNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))}
                        placeholder="Optional resolution note..."
                        className="flex-1 px-3 py-1.5 bg-[#0f172a] border border-gray-700 rounded-xl text-xs text-white placeholder-gray-500"
                      />
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          onClick={() => handleResolveReport(rep.id, 'dismissed')}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-gray-200 text-xs font-bold transition"
                        >
                          Dismiss
                        </button>
                        {rep.targetType === 'post' && (
                          <button
                            onClick={() => handleResolveReport(rep.id, 'resolved', 'hide')}
                            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition"
                          >
                            Resolve & Hide Post
                          </button>
                        )}
                        {(rep.targetType === 'post' || rep.targetType === 'comment') && (
                          <button
                            onClick={() => handleResolveReport(rep.id, 'resolved', 'delete')}
                            className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition"
                          >
                            Resolve & Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-gray-500">
                      Handled by {rep.resolvedBy || 'Admin'}
                      {rep.resolutionNote ? ` — "${rep.resolutionNote}"` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================================= */}
      {/* TAB 4: DELETED POSTS TRASH */}
      {/* ======================================= */}
      {activeTab === 'deleted' && (
        <AdminDeletedPostsView onCountChange={setDeletedPostsCount} />
      )}

      {/* ======================================= */}
      {/* CURATE OFFICIAL POST MODAL */}
      {/* ======================================= */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePost}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-6 max-w-lg w-full shadow-2xl text-white space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Curate Official Food Discovery</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-gray-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Dish Name</label>
                <input
                  type="text"
                  required
                  value={newPost.dish}
                  onChange={(e) => setNewPost({ ...newPost, dish: e.target.value })}
                  placeholder="e.g. Kyoto Duck Soba"
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Category</label>
                <select
                  value={newPost.category}
                  onChange={(e) => setNewPost({ ...newPost, category: e.target.value })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Location</label>
                <input
                  type="text"
                  value={newPost.location}
                  onChange={(e) => setNewPost({ ...newPost, location: e.target.value })}
                  placeholder="e.g. Kyoto, Japan"
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                  Hashtags (comma separated)
                </label>
                <input
                  type="text"
                  value={newPost.hashtags}
                  onChange={(e) => setNewPost({ ...newPost, hashtags: e.target.value })}
                  placeholder="soba, kyoto, artisan"
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
            </div>

            {/* Real photo/video upload + optional URL */}
            <div className="p-3 bg-[#0f172a] border border-gray-700 rounded-2xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-gray-300 font-semibold uppercase">Upload Photos / Videos</span>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold hover:bg-emerald-600/30">
                  <Upload size={13} />
                  <span>{uploadingMedia ? `${uploadProgress}%` : 'Choose Media'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => handleUploadFiles(e.target.files)}
                  />
                </label>
              </div>

              {uploadedMedia.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {uploadedMedia.map((m) => (
                    <div key={m.id} className="relative w-16 h-16 rounded-xl overflow-hidden border border-gray-700">
                      {m.mediaType === 'video' ? (
                        <video src={m.url} className="w-full h-full object-cover" />
                      ) : (
                        <img src={m.url} alt="" className="w-full h-full object-cover" />
                      )}
                      <button
                        type="button"
                        onClick={() => setUploadedMedia((prev) => prev.filter((item) => item.id !== m.id))}
                        className="absolute top-0.5 right-0.5 bg-black/80 rounded-full p-0.5 text-white"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <input
                type="url"
                value={newPost.image}
                onChange={(e) => setNewPost({ ...newPost, image: e.target.value })}
                placeholder="Or paste external image URL (https://...)"
                className="w-full px-3 py-1.5 bg-[#161f30] border border-gray-700 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Description</label>
              <textarea
                required
                rows={3}
                value={newPost.description}
                onChange={(e) => setNewPost({ ...newPost, description: e.target.value })}
                placeholder="Details about flavor profile, craftsmanship, and dining tips..."
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>

            <div className="flex items-center gap-4 text-xs text-gray-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPost.isFeatured}
                  onChange={(e) => setNewPost({ ...newPost, isFeatured: e.target.checked })}
                  className="accent-amber-400"
                />
                <span>Featured Highlight</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPost.isSponsored}
                  onChange={(e) => setNewPost({ ...newPost, isSponsored: e.target.checked })}
                  className="accent-purple-400"
                />
                <span>Sponsored Partner</span>
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex-1 py-2 px-3 border border-gray-700 rounded-xl text-xs hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy || uploadingMedia}
                className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs disabled:opacity-50"
              >
                {actionBusy ? 'Publishing...' : 'Publish Official Post'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================= */}
      {/* EDIT POST MODAL */}
      {/* ======================================= */}
      {editingPost && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveEditPost}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-lg w-full shadow-2xl text-white space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Edit Post & Placement</h3>
              <button type="button" onClick={() => setEditingPost(null)} className="text-gray-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Dish Name</label>
              <input
                type="text"
                required
                value={editingPost.dish}
                onChange={(e) => setEditingPost({ ...editingPost, dish: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Category</label>
                <select
                  value={editingPost.category}
                  onChange={(e) => setEditingPost({ ...editingPost, category: e.target.value })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Status</label>
                <select
                  value={editingPost.status}
                  onChange={(e) => setEditingPost({ ...editingPost, status: e.target.value })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                >
                  <option value="published">Published</option>
                  <option value="flagged">Flagged</option>
                  <option value="hidden">Hidden</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Location</label>
                <input
                  type="text"
                  value={editingPost.location}
                  onChange={(e) => setEditingPost({ ...editingPost, location: e.target.value })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Hashtags</label>
                <input
                  type="text"
                  value={editingPost.hashtagsInput}
                  onChange={(e) => setEditingPost({ ...editingPost, hashtagsInput: e.target.value })}
                  className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Caption</label>
              <textarea
                rows={3}
                required
                value={editingPost.description}
                onChange={(e) => setEditingPost({ ...editingPost, description: e.target.value })}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>

            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingPost.isFeatured)}
                  onChange={(e) => setEditingPost({ ...editingPost, isFeatured: e.target.checked })}
                  className="accent-amber-400"
                />
                <span>Featured</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingPost.isSponsored)}
                  onChange={(e) => setEditingPost({ ...editingPost, isSponsored: e.target.checked })}
                  className="accent-purple-400"
                />
                <span>Sponsored</span>
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPost(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs"
              >
                {actionBusy ? 'Saving...' : 'Save Post'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================= */}
      {/* CONFIRM DELETE MODAL */}
      {/* ======================================= */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-red-800/70 rounded-3xl p-6 max-w-sm w-full shadow-2xl text-white space-y-4">
            <h3 className="text-sm font-bold text-red-300">{confirmModal.title}</h3>
            <p className="text-xs text-gray-300">{confirmModal.message}</p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={async () => {
                  setActionBusy(true);
                  try {
                    await confirmModal.onConfirm();
                    setConfirmModal(null);
                  } catch (err: any) {
                    showMsg('error', err.response?.data?.error || 'Action failed.');
                  } finally {
                    setActionBusy(false);
                  }
                }}
                className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs"
              >
                {actionBusy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
