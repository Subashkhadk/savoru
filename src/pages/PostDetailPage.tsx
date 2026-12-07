import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Heart,
  MessageSquare,
  Share2,
  Bookmark,
  UserPlus,
  UserCheck,
  Send,
  CornerDownRight,
  MapPin,
  Clock,
  Star,
  Sparkles,
  Edit2,
  Trash2,
  Flag,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Check,
  X,
  Languages,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { postService, socialService, translationService, SocialPost, PostCommentItem } from '../services/api';
import { useAuth, useSocialEvent } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useSavedRecipes } from '../hooks/useSavedRecipes';
import NutritionInfo from '../components/NutritionInfo';
import { getProfilePath } from '../utils/profileLinks';

const COMMENTS_PAGE_SIZE = 10;

export default function PostDetailPage() {
  const { postId } = useParams<{ postId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { language, languageMeta, formatDateTime, formatNumber } = useLanguage();
  const { user, isAuthenticatedActive, isPendingApproval } = useAuth();
  const { isSaved, toggleSave } = useSavedRecipes();

  const [post, setPost] = useState<SocialPost | null>(null);
  const postRef = useRef<SocialPost | null>(null);
  postRef.current = post;

  const [loadingPost, setLoadingPost] = useState(true);
  const [postError, setPostError] = useState<string | null>(null);
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // On-demand translation state
  const [translatingPost, setTranslatingPost] = useState(false);
  const [translatedPost, setTranslatedPost] = useState<{
    dish: string;
    description: string;
    targetLang: string;
  } | null>(null);
  const [showOriginalPost, setShowOriginalPost] = useState(false);
  const [translatingCommentId, setTranslatingCommentId] = useState<string | null>(null);
  const [commentTranslations, setCommentTranslations] = useState<
    Record<string, { text: string; targetLang: string; showOriginal?: boolean }>
  >({});

  // Like state
  const [likePending, setLikePending] = useState(false);
  const likeInFlightRef = useRef(false);
  const [likeError, setLikeError] = useState<{ message: string; needsAuth?: boolean } | null>(null);
  const [showLikers, setShowLikers] = useState(false);
  const [likersList, setLikersList] = useState<Array<{ userId: string; username: string; avatar: string }>>([]);

  // Follow state
  const [followPending, setFollowPending] = useState(false);

  // Paginated Chronological Comments state
  const [comments, setComments] = useState<PostCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [hasMoreComments, setHasMoreComments] = useState(false);
  const [totalCommentsCount, setTotalCommentsCount] = useState(0);
  const [totalRootCount, setTotalRootCount] = useState(0);
  const [loadedRootCount, setLoadedRootCount] = useState(0);

  // Comment composer / edit / reply state
  const commentInputRef = useRef<HTMLInputElement>(null);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<PostCommentItem | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  // Edit post modal
  const [isEditingPost, setIsEditingPost] = useState(false);
  const [editDish, setEditDish] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLoc, setEditLoc] = useState('');
  const [savingPost, setSavingPost] = useState(false);

  // Report modal
  const [isReporting, setIsReporting] = useState(false);
  const [reportReason, setReportReason] = useState('Inappropriate or offensive content');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const fetchPostAndInitialComments = useCallback(async () => {
    if (!postId) return;
    setLoadingPost(true);
    setLoadingComments(true);
    setPostError(null);
    setActiveMediaIdx(0);
    try {
      const [postRes, commentsRes] = await Promise.all([
        postService.getPostById(postId),
        postService.getComments(postId, { limit: COMMENTS_PAGE_SIZE, offset: 0 }),
      ]);
      setPost(postRes.data);
      const initialComments = commentsRes.data?.comments || [];
      setComments(initialComments);
      setTotalCommentsCount(commentsRes.data?.totalCount ?? postRes.data?.commentsCount ?? initialComments.length);
      setTotalRootCount(
        commentsRes.data?.totalRootCount ?? initialComments.filter((c) => !c.parentId).length
      );
      setLoadedRootCount(initialComments.filter((c) => !c.parentId).length);
      setHasMoreComments(Boolean(commentsRes.data?.hasMore));
    } catch (err: any) {
      setPost(null);
      setPostError(err?.response?.data?.error || 'This post could not be found.');
    } finally {
      setLoadingPost(false);
      setLoadingComments(false);
    }
  }, [postId]);

  useEffect(() => {
    fetchPostAndInitialComments();
  }, [fetchPostAndInitialComments]);

  useEffect(() => {
    if (isAuthenticatedActive) {
      setLikeError(null);
    }
  }, [isAuthenticatedActive]);

  useEffect(() => {
    setTranslatedPost(null);
    setShowOriginalPost(false);
    setCommentTranslations({});
  }, [language, postId]);

  const handleTranslatePost = async () => {
    if (!post) return;
    if (translatedPost && translatedPost.targetLang === language) {
      setShowOriginalPost((prev) => !prev);
      return;
    }
    setTranslatingPost(true);
    try {
      const res = await translationService.translate({
        texts: [post.dish, post.description],
        targetLang: language,
      });
      const translations = res.data?.translations || [];
      setTranslatedPost({
        dish: translations[0]?.translated || post.dish,
        description: translations[1]?.translated || post.description,
        targetLang: language,
      });
      setShowOriginalPost(false);
    } catch {
      showToast('Unable to translate post right now.');
    } finally {
      setTranslatingPost(false);
    }
  };

  const handleTranslateComment = async (commentId: string, originalText: string) => {
    const existing = commentTranslations[commentId];
    if (existing && existing.targetLang === language) {
      setCommentTranslations((prev) => ({
        ...prev,
        [commentId]: { ...existing, showOriginal: !existing.showOriginal },
      }));
      return;
    }
    setTranslatingCommentId(commentId);
    try {
      const res = await translationService.translate({
        text: originalText,
        targetLang: language,
      });
      setCommentTranslations((prev) => ({
        ...prev,
        [commentId]: {
          text: res.data?.translatedText || originalText,
          targetLang: language,
          showOriginal: false,
        },
      }));
    } catch {
      showToast('Unable to translate comment right now.');
    } finally {
      setTranslatingCommentId(null);
    }
  };

  // Real-time WebSocket updates
  useSocialEvent('post:liked', (payload) => {
    const current = postRef.current;
    if (!current || payload?.postId !== current.id) return;
    if (likeInFlightRef.current && user && payload.actorId === user.id) return;
    setPost({
      ...current,
      likes: payload.likesCount,
      likesCount: payload.likesCount,
      likedUsersPreview: payload.likedUsersPreview ?? current.likedUsersPreview,
      likedByMe: user && payload.actorId === user.id ? payload.liked : current.likedByMe,
    });
  });

  useSocialEvent('post:updated', (payload) => {
    if (!payload?.post || !postRef.current || payload.post.id !== postRef.current.id) return;
    setPost(payload.post);
  });

  useSocialEvent('post:deleted', (payload) => {
    if (!payload?.postId || payload.postId !== postId) return;
    setPost(null);
    setPostError('This post has been removed.');
  });

  useSocialEvent('post:shared', (payload) => {
    if (!postRef.current || payload?.postId !== postRef.current.id) return;
    setPost((prev) => (prev ? { ...prev, sharesCount: payload.sharesCount } : prev));
  });

  useSocialEvent('comment:created', (payload) => {
    if (payload?.postId !== postId) return;
    if (typeof payload.commentsCount === 'number') {
      setTotalCommentsCount(payload.commentsCount);
      setPost((prev) => (prev ? { ...prev, commentsCount: payload.commentsCount } : prev));
    }
    if (payload.comment) {
      setComments((prev) =>
        prev.some((c) => c.id === payload.comment.id) ? prev : [...prev, payload.comment]
      );
    }
  });

  useSocialEvent('comment:updated', (payload) => {
    if (payload?.postId !== postId || !payload?.comment) return;
    setComments((prev) => prev.map((c) => (c.id === payload.comment.id ? payload.comment : c)));
  });

  useSocialEvent('comment:deleted', (payload) => {
    if (payload?.postId !== postId) return;
    if (typeof payload.commentsCount === 'number') {
      setTotalCommentsCount(payload.commentsCount);
      setPost((prev) => (prev ? { ...prev, commentsCount: payload.commentsCount } : prev));
    }
    setComments((prev) =>
      prev.filter((c) => c.id !== payload.commentId && c.parentId !== payload.commentId)
    );
  });

  useSocialEvent('user:follow_updated', (payload) => {
    if (!postRef.current || payload?.targetUserId !== postRef.current.author.id) return;
    if (user && payload.followerId === user.id) {
      setPost((prev) => (prev ? { ...prev, isFollowedByMe: Boolean(payload.following) } : prev));
    }
  });

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const handleLoadMoreComments = async () => {
    if (!postId || loadingMoreComments || !hasMoreComments) return;
    setLoadingMoreComments(true);
    try {
      const res = await postService.getComments(postId, {
        limit: COMMENTS_PAGE_SIZE,
        offset: loadedRootCount,
      });
      const nextBatch = res.data?.comments || [];
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const merged = [...prev];
        for (const item of nextBatch) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      });
      setLoadedRootCount((prev) => prev + nextBatch.filter((c) => !c.parentId).length);
      if (typeof res.data?.totalCount === 'number') {
        setTotalCommentsCount(res.data.totalCount);
      }
      if (typeof res.data?.totalRootCount === 'number') {
        setTotalRootCount(res.data.totalRootCount);
      }
      setHasMoreComments(Boolean(res.data?.hasMore));
    } catch {
      showToast('Could not load additional comments.');
    } finally {
      setLoadingMoreComments(false);
    }
  };

  const handleToggleLike = async () => {
    const current = postRef.current;
    if (!current) return;
    if (!isAuthenticatedActive) {
      const authMessage = !user
        ? 'Please sign in to like posts.'
        : isPendingApproval
        ? 'Refreshing account status. Please try again.'
        : `Your account is currently ${user.status} and cannot like posts.`;
      setLikeError({ message: authMessage, needsAuth: !user });
      showToast(authMessage);
      return;
    }

    if (likeInFlightRef.current || likePending) return;
    likeInFlightRef.current = true;
    setLikePending(true);
    setLikeError(null);

    const prevLikesCount = current.likesCount ?? current.likes ?? 0;
    const nextLiked = !current.likedByMe;
    const nextLikesCount = Math.max(0, prevLikesCount + (nextLiked ? 1 : -1));
    const prevPreview = current.likedUsersPreview || [];
    const nextPreview = nextLiked
      ? [
          { userId: user!.id, username: user!.username, avatar: user!.avatar },
          ...prevPreview.filter((u) => u.userId !== user!.id),
        ].slice(0, 5)
      : prevPreview.filter((u) => u.userId !== user!.id);

    setPost({
      ...current,
      likedByMe: nextLiked,
      likes: nextLikesCount,
      likesCount: nextLikesCount,
      likedUsersPreview: nextPreview,
    });

    try {
      const res = await postService.toggleLike(current.id);
      setPost((prev) =>
        prev
          ? {
              ...prev,
              likedByMe: Boolean(res.data.liked),
              likes: Number(res.data.likesCount ?? nextLikesCount),
              likesCount: Number(res.data.likesCount ?? nextLikesCount),
              likedUsersPreview: res.data.likedUsersPreview ?? nextPreview,
            }
          : prev
      );
    } catch (err: any) {
      setPost(current);
      const errMsg = err?.response?.data?.error || 'Could not update like.';
      setLikeError({ message: errMsg, needsAuth: err?.response?.status === 401 });
      showToast(errMsg);
    } finally {
      likeInFlightRef.current = false;
      setLikePending(false);
    }
  };

  const handleOpenLikers = async () => {
    if (!post) return;
    try {
      const res = await postService.getLikes(post.id);
      setLikersList(res.data?.users || []);
      setShowLikers(true);
    } catch {
      setShowLikers(true);
    }
  };

  const handleToggleFollow = async () => {
    if (!post) return;
    if (!isAuthenticatedActive) {
      showToast('Please sign in to follow creators.');
      return;
    }
    if (followPending || !post.author.id || post.author.id === user?.id) return;
    setFollowPending(true);
    try {
      const res = await socialService.toggleFollow(post.author.id);
      setPost((prev) => (prev ? { ...prev, isFollowedByMe: Boolean(res.data?.following) } : prev));
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not update follow.');
    } finally {
      setFollowPending(false);
    }
  };

  const handleShare = async () => {
    if (!post) return;
    try {
      await postService.sharePost(post.id);
    } catch {}
    const shareUrl = `${window.location.origin}/#/posts/${post.id}`;
    if (navigator.share) {
      navigator.share({ title: post.dish, text: post.description, url: shareUrl }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(`${post.dish} — ${shareUrl}`).catch(() => {});
      showToast('Post link copied to clipboard!');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post) return;
    if (!isAuthenticatedActive) {
      showToast(!user ? 'Please sign in to comment.' : `Your account is currently ${user.status}.`);
      return;
    }
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      const res = await postService.addComment(post.id, commentText.trim(), replyTo?.id || null);
      if (res.data?.comment) {
        setComments((prev) =>
          prev.some((c) => c.id === res.data.comment.id) ? prev : [...prev, res.data.comment]
        );
      }
      const nextCount = res.data?.commentsCount ?? totalCommentsCount + 1;
      setTotalCommentsCount(nextCount);
      setPost((prev) => (prev ? { ...prev, commentsCount: nextCount } : prev));
      setCommentText('');
      setReplyTo(null);
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleSaveCommentEdit = async (commentId: string) => {
    if (!editingCommentText.trim()) return;
    try {
      const res = await postService.editComment(commentId, editingCommentText.trim());
      if (res.data?.comment) {
        setComments((prev) => prev.map((c) => (c.id === commentId ? res.data.comment : c)));
      }
      setEditingCommentId(null);
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not edit comment.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const res = await postService.deleteComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId && c.parentId !== commentId));
      const nextCount = res.data?.commentsCount ?? Math.max(0, totalCommentsCount - 1);
      setTotalCommentsCount(nextCount);
      setPost((prev) => (prev ? { ...prev, commentsCount: nextCount } : prev));
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not delete comment.');
    }
  };

  const handleSavePostEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post) return;
    setSavingPost(true);
    try {
      const res = await postService.updatePost(post.id, {
        dish: editDish.trim(),
        description: editDesc.trim(),
        location: editLoc.trim(),
      });
      setPost(res.data);
      setIsEditingPost(false);
      showToast('Post updated successfully.');
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to update post.');
    } finally {
      setSavingPost(false);
    }
  };

  const handleDeletePost = async () => {
    if (!post) return;
    try {
      await postService.deletePost(post.id);
      navigate('/', { replace: true });
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to delete post.');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post) return;
    if (!isAuthenticatedActive) {
      showToast('Sign in to report content.');
      return;
    }
    setSubmittingReport(true);
    try {
      await socialService.reportContent({
        targetType: 'post',
        targetId: post.id,
        reason: reportReason,
        details: reportDetails,
      });
      setIsReporting(false);
      setReportDetails('');
      showToast('Report submitted for moderation review.');
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not submit report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  if (loadingPost) {
    return (
      <div className="space-y-4">
        <div className="h-11 w-28 bg-white rounded-xl border border-gray-100 animate-pulse" />
        <div className="bg-white rounded-3xl border border-gray-100 overflow-hidden grid grid-cols-1 lg:grid-cols-12 animate-pulse">
          <div className="lg:col-span-7 h-80 sm:h-[520px] bg-gray-200" />
          <div className="lg:col-span-5 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-gray-200" />
              <div className="space-y-2 flex-1">
                <div className="h-4 w-36 bg-gray-200 rounded" />
                <div className="h-3 w-24 bg-gray-100 rounded" />
              </div>
            </div>
            <div className="h-6 w-3/4 bg-gray-200 rounded" />
            <div className="h-24 w-full bg-gray-100 rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (postError || !post) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition min-h-[44px]"
        >
          <ArrowLeft size={16} />
          <span>Back to Feed</span>
        </button>

        <div className="bg-white rounded-3xl border border-gray-100 p-10 text-center space-y-3 shadow-xs">
          <MessageSquare size={38} className="text-gray-300 mx-auto" />
          <h2 className="text-lg font-black text-gray-900">Post Unavailable</h2>
          <p className="text-xs text-gray-500 max-w-md mx-auto">
            {postError || 'This dish post may have been deleted or is no longer public.'}
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold hover:bg-[#122a24] transition"
          >
            Explore Food Feed
          </Link>
        </div>
      </div>
    );
  }

  const mediaItems =
    post.media && post.media.length > 0
      ? post.media
      : post.videoUrl
      ? [{ id: 'vid', url: post.videoUrl, mediaType: 'video' as const }]
      : [{ id: 'img', url: post.image, mediaType: 'image' as const }];

  const currentMedia = mediaItems[activeMediaIdx] || mediaItems[0];
  const isOwnerOrAdmin =
    Boolean(user) &&
    (user!.id === post.author.id || user!.role === 'admin' || user!.role === 'super_admin');
  const effectiveLikes = post.likesCount ?? post.likes ?? 0;
  const authorProfilePath = getProfilePath(post.author.id, user);

  const rootComments = comments.filter((c) => !c.parentId);
  const repliesByParent = new Map<string, PostCommentItem[]>();
  for (const c of comments) {
    if (c.parentId) {
      const list = repliesByParent.get(c.parentId) || [];
      list.push(c);
      repliesByParent.set(c.parentId, list);
    }
  }
  const remainingRootComments = Math.max(0, totalRootCount - rootComments.length);

  return (
    <div className="space-y-4">
      {/* Top Navigation & Share Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition shadow-2xs min-h-[44px]"
        >
          <ArrowLeft size={16} />
          <span>{t('common.backToFeed')}</span>
        </button>

        <div className="flex items-center gap-2">
          {toastMsg && (
            <div className="px-3.5 py-2 rounded-xl bg-gray-900 text-white text-xs font-semibold shadow-md">
              {toastMsg}
            </div>
          )}
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition min-h-[44px]"
          >
            <Share2 size={15} />
            <span>{t('common.share')}</span>
          </button>
        </div>
      </div>

      {/* Facebook-Style Dedicated Post Detail View (Split Media + Discussion Panel on Desktop, Full-Screen Stacked on Mobile) */}
      <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Media Stage */}
        <div className="lg:col-span-7 bg-black flex flex-col justify-between relative min-h-[300px] sm:min-h-[440px] lg:min-h-[620px]">
          <div className="relative flex-1 flex items-center justify-center overflow-hidden">
            {currentMedia?.mediaType === 'video' ? (
              <video
                src={currentMedia.url}
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-[75vh] object-contain bg-black"
              />
            ) : (
              <img
                src={currentMedia?.url || post.image}
                alt={post.dish}
                referrerPolicy="no-referrer"
                className="w-full max-h-[75vh] object-contain bg-black"
              />
            )}

            {post.category && (
              <span className="absolute top-3.5 left-3.5 text-xs font-bold px-3 py-1 rounded-full bg-black/65 text-white backdrop-blur-xs">
                {post.category}
              </span>
            )}

            {mediaItems.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveMediaIdx((idx) => (idx - 1 + mediaItems.length) % mediaItems.length)
                  }
                  aria-label="Previous media"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center transition"
                >
                  <ChevronLeft size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMediaIdx((idx) => (idx + 1) % mediaItems.length)}
                  aria-label="Next media"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center transition"
                >
                  <ChevronRight size={20} />
                </button>
              </>
            )}
          </div>

          {mediaItems.length > 1 && (
            <div className="flex items-center justify-center gap-2 p-3 bg-black/90 border-t border-white/10 overflow-x-auto">
              {mediaItems.map((m, idx) => (
                <button
                  key={m.id || idx}
                  type="button"
                  onClick={() => setActiveMediaIdx(idx)}
                  className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition flex-shrink-0 ${
                    idx === activeMediaIdx ? 'border-amber-400 scale-105' : 'border-transparent opacity-60 hover:opacity-90'
                  }`}
                >
                  {m.mediaType === 'video' ? (
                    <video src={m.url} className="w-full h-full object-cover" />
                  ) : (
                    <img src={m.url} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Details, Engagement & Chronological Comments Panel */}
        <div className="lg:col-span-5 flex flex-col border-t lg:border-t-0 lg:border-l border-gray-100 lg:max-h-[82vh]">
          {/* Author Header */}
          <div className="p-4 sm:p-5 border-b border-gray-100 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link to={authorProfilePath} className="flex-shrink-0 group">
                <img
                  src={post.author.avatar}
                  alt={post.author.username}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover border border-gray-200 group-hover:ring-2 group-hover:ring-[var(--color-brand-primary)] transition"
                />
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Link
                    to={authorProfilePath}
                    className="font-extrabold text-sm text-gray-900 hover:text-[var(--color-brand-primary)] hover:underline truncate"
                  >
                    {post.author.name || post.author.username}
                  </Link>
                  <Link
                    to={authorProfilePath}
                    className="text-xs text-gray-400 hover:text-gray-700 hover:underline"
                  >
                    @{post.author.username}
                  </Link>
                </div>
                <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-gray-500 mt-0.5">
                  {post.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={11} className="text-gray-400" />
                      <span>{post.location}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Clock size={11} className="text-gray-400" />
                    <span>{formatDateTime(post.createdAt)}</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              {user && user.id !== post.author.id && post.author.id && post.author.id !== 'anon-user' && (
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  disabled={followPending}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition min-h-[36px] ${
                    post.isFollowedByMe
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-gray-100 hover:bg-gray-200 text-gray-800'
                  }`}
                >
                  {post.isFollowedByMe ? <UserCheck size={13} /> : <UserPlus size={13} />}
                  <span>{post.isFollowedByMe ? 'Following' : 'Follow'}</span>
                </button>
              )}

              {isOwnerOrAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditDish(post.dish);
                      setEditDesc(post.description);
                      setEditLoc(post.location);
                      setIsEditingPost(true);
                    }}
                    className="p-2 rounded-lg text-gray-500 hover:text-amber-600 hover:bg-amber-50 transition"
                    title="Edit post"
                  >
                    <Edit2 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={handleDeletePost}
                    className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 transition"
                    title="Delete post"
                  >
                    <Trash2 size={15} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsReporting(true)}
                  className="p-2 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition"
                  title="Report post"
                >
                  <Flag size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Body + Engagement + Comment Thread */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* Badges */}
            {(post.isFeatured || post.isSponsored) && (
              <div className="flex items-center gap-2 flex-wrap">
                {post.isFeatured && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    <Star size={11} className="fill-amber-500 text-amber-600" /> Featured Dish
                  </span>
                )}
                {post.isSponsored && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                    <Sparkles size={11} /> Sponsored
                  </span>
                )}
              </div>
            )}

            {/* Full Post Content */}
            <div className="space-y-2.5">
              <h1 className="text-xl sm:text-2xl font-black text-gray-900 leading-tight">
                {translatedPost && !showOriginalPost ? translatedPost.dish : post.dish}
              </h1>
              {translatedPost && !showOriginalPost && translatedPost.dish !== post.dish && (
                <p className="text-xs font-semibold text-amber-700">{post.dish}</p>
              )}
              <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">
                {translatedPost && !showOriginalPost ? translatedPost.description : post.description}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTranslatePost}
                  disabled={translatingPost}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-[var(--color-brand-primary)] transition disabled:opacity-50"
                >
                  {translatingPost ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Languages size={13} />
                  )}
                  <span>
                    {translatingPost
                      ? t('feed.translating')
                      : translatedPost && !showOriginalPost
                      ? t('feed.showOriginal')
                      : t('feed.translate')}
                  </span>
                </button>
                {translatedPost && !showOriginalPost && (
                  <span className="text-[11px] text-gray-400">
                    {t('feed.translatedTo', { lang: languageMeta.nativeName })}
                  </span>
                )}
              </div>

              {post.hashtags && post.hashtags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {post.hashtags.map((tag) => (
                    <Link
                      key={tag}
                      to={`/search?q=${encodeURIComponent(tag)}`}
                      className="text-xs font-semibold text-[var(--color-brand-primary)] bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg transition"
                    >
                      #{tag}
                    </Link>
                  ))}
                </div>
              )}

              <div className="pt-1">
                <NutritionInfo recipe={post} />
              </div>
            </div>

            {/* Likes & Comments Summary Bar */}
            <div className="pt-3 border-t border-gray-100 space-y-2.5">
              {likeError && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  <span>
                    {likeError.message}{' '}
                    {likeError.needsAuth && (
                      <Link to="/auth" className="font-bold underline text-red-800">
                        Sign in
                      </Link>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLikeError(null)}
                    className="text-red-500 hover:text-red-800"
                    aria-label="Dismiss error"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-gray-500">
                <button
                  type="button"
                  onClick={handleOpenLikers}
                  className="flex items-center gap-2 hover:text-gray-900 transition"
                >
                  {post.likedUsersPreview && post.likedUsersPreview.length > 0 ? (
                    <div className="flex -space-x-1.5">
                      {post.likedUsersPreview.slice(0, 3).map((u) => (
                        <img
                          key={u.userId}
                          src={u.avatar}
                          alt={u.username}
                          referrerPolicy="no-referrer"
                          className="w-5 h-5 rounded-full object-cover ring-1 ring-white"
                        />
                      ))}
                    </div>
                  ) : (
                    <Heart size={14} className="text-rose-500 fill-rose-500" />
                  )}
                  <span className="font-semibold">
                    {t('postDetail.likeCountLabel', { count: effectiveLikes })}
                  </span>
                </button>

                <div className="flex items-center gap-3 font-semibold">
                  <span>{t('postDetail.commentCountLabel', { count: totalCommentsCount })}</span>
                  {(post.sharesCount || 0) > 0 && (
                    <span>{t('postDetail.shareCountLabel', { count: post.sharesCount || 0 })}</span>
                  )}
                </div>
              </div>

              {/* Facebook-Style Action Row */}
              <div className="grid grid-cols-4 gap-1 sm:gap-1.5 py-1.5 border-y border-gray-100">
                <button
                  type="button"
                  onClick={handleToggleLike}
                  disabled={likePending}
                  aria-pressed={Boolean(post.likedByMe)}
                  className={`min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition min-h-[42px] ${
                    post.likedByMe
                      ? 'bg-rose-50 text-rose-600'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-rose-600'
                  }`}
                >
                  <Heart size={15} className={`flex-shrink-0 ${post.likedByMe ? 'fill-rose-500 text-rose-500' : ''}`} />
                  <span className="truncate">{post.likedByMe ? t('feed.liked') : t('feed.like')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => commentInputRef.current?.focus()}
                  className="min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold text-gray-600 hover:bg-gray-50 hover:text-[var(--color-brand-primary)] transition min-h-[42px]"
                >
                  <MessageSquare size={15} className="flex-shrink-0" />
                  <span className="truncate">{t('feed.comment')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  className="min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold text-gray-600 hover:bg-gray-50 hover:text-[var(--color-brand-accent)] transition min-h-[42px]"
                >
                  <Share2 size={15} className="flex-shrink-0" />
                  <span className="truncate">Share</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleSave(post.id)}
                  className={`min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition min-h-[42px] ${
                    isSaved(post.id)
                      ? 'bg-amber-50 text-amber-800'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <Bookmark
                    size={16}
                    className={isSaved(post.id) ? 'fill-[var(--color-brand-accent)] text-[var(--color-brand-accent)]' : ''}
                  />
                  <span>{isSaved(post.id) ? 'Saved' : 'Save'}</span>
                </button>
              </div>
            </div>

            {/* Chronological Comment Section */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Comments ({totalCommentsCount})
                </h2>
                <span className="text-[11px] text-gray-400">Chronological order</span>
              </div>

              {loadingComments ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-gray-400">
                  <Loader2 size={15} className="animate-spin" />
                  <span>Loading comments...</span>
                </div>
              ) : rootComments.length === 0 ? (
                <div className="bg-gray-50/80 rounded-2xl p-5 text-center text-xs text-gray-500">
                  No comments yet. Be the first member to share your thoughts!
                </div>
              ) : (
                <div className="space-y-3">
                  {rootComments.map((c) => {
                    const canModify =
                      Boolean(user) &&
                      (user!.id === c.userId || user!.role === 'admin' || user!.role === 'super_admin');
                    const replies = repliesByParent.get(c.id) || [];
                    const commentProfilePath = getProfilePath(c.userId, user);

                    return (
                      <div key={c.id} className="space-y-2">
                        <div className="flex items-start gap-2.5 bg-gray-50/90 p-3 rounded-2xl border border-gray-100">
                          <Link to={commentProfilePath} className="flex-shrink-0">
                            <img
                              src={c.userAvatar}
                              alt={c.username}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-gray-200"
                            />
                          </Link>

                          <div className="flex-1 min-w-0 text-xs">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Link
                                  to={commentProfilePath}
                                  className="font-bold text-gray-900 hover:text-[var(--color-brand-primary)] hover:underline truncate"
                                >
                                  {c.userName || c.username}
                                </Link>
                                <Link
                                  to={commentProfilePath}
                                  className="text-[11px] text-gray-400 hover:underline"
                                >
                                  @{c.username}
                                </Link>
                              </div>
                              <span className="text-[10px] text-gray-400 flex-shrink-0">
                                {formatDateTime(c.createdAt)}
                              </span>
                            </div>

                            {editingCommentId === c.id ? (
                              <div className="mt-1.5 flex gap-1.5">
                                <input
                                  type="text"
                                  value={editingCommentText}
                                  onChange={(e) => setEditingCommentText(e.target.value)}
                                  className="flex-1 px-2.5 py-1.5 text-xs border rounded-xl bg-white focus:outline-none focus:border-[var(--color-brand-primary)]"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveCommentEdit(c.id)}
                                  className="p-1.5 rounded-xl bg-emerald-600 text-white"
                                  aria-label="Save edit"
                                >
                                  <Check size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCommentId(null)}
                                  className="p-1.5 rounded-xl bg-gray-200 text-gray-700"
                                  aria-label="Cancel edit"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            ) : (
                              <p className="text-gray-700 mt-1 break-words leading-relaxed">
                                {commentTranslations[c.id] && !commentTranslations[c.id].showOriginal
                                  ? commentTranslations[c.id].text
                                  : c.text}
                              </p>
                            )}

                            <div className="flex items-center gap-3.5 mt-1.5 text-[11px] font-bold text-gray-400">
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTo(c);
                                  commentInputRef.current?.focus();
                                }}
                                className="hover:text-[var(--color-brand-primary)] transition"
                              >
                                {t('postDetail.reply')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTranslateComment(c.id, c.text)}
                                disabled={translatingCommentId === c.id}
                                className="hover:text-[var(--color-brand-primary)] transition inline-flex items-center gap-1"
                              >
                                <Languages size={11} />
                                <span>
                                  {translatingCommentId === c.id
                                    ? t('feed.translating')
                                    : commentTranslations[c.id] && !commentTranslations[c.id].showOriginal
                                    ? t('feed.showOriginal')
                                    : t('feed.translate')}
                                </span>
                              </button>
                              {canModify && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCommentId(c.id);
                                      setEditingCommentText(c.text);
                                    }}
                                    className="hover:text-amber-600 transition"
                                  >
                                    {t('common.edit')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteComment(c.id)}
                                    className="hover:text-red-600 transition"
                                  >
                                    {t('common.delete')}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Nested Replies */}
                        {replies.map((r) => {
                          const canModifyReply =
                            Boolean(user) &&
                            (user!.id === r.userId || user!.role === 'admin' || user!.role === 'super_admin');
                          const replyProfilePath = getProfilePath(r.userId, user);
                          return (
                            <div
                              key={r.id}
                              className="ms-6 flex items-start gap-2 bg-amber-50/40 p-2.5 rounded-xl border border-amber-100/80"
                            >
                              <CornerDownRight size={13} className="text-gray-400 mt-1 flex-shrink-0" />
                              <Link to={replyProfilePath} className="flex-shrink-0">
                                <img
                                  src={r.userAvatar}
                                  alt={r.username}
                                  referrerPolicy="no-referrer"
                                  className="w-6 h-6 rounded-full object-cover border border-gray-200"
                                />
                              </Link>
                              <div className="flex-1 min-w-0 text-xs">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-1.5">
                                    <Link
                                      to={replyProfilePath}
                                      className="font-bold text-gray-900 hover:text-[var(--color-brand-primary)] hover:underline"
                                    >
                                      {r.userName || r.username}
                                    </Link>
                                    <Link
                                      to={replyProfilePath}
                                      className="text-[10px] text-gray-400 hover:underline"
                                    >
                                      @{r.username}
                                    </Link>
                                  </div>
                                  <span className="text-[10px] text-gray-400">
                                    {formatDateTime(r.createdAt)}
                                  </span>
                                </div>
                                <p className="text-gray-700 mt-0.5 break-words">
                                  {commentTranslations[r.id] && !commentTranslations[r.id].showOriginal
                                    ? commentTranslations[r.id].text
                                    : r.text}
                                </p>
                                <div className="flex items-center gap-3 mt-1">
                                  <button
                                    type="button"
                                    onClick={() => handleTranslateComment(r.id, r.text)}
                                    disabled={translatingCommentId === r.id}
                                    className="text-[10px] font-bold text-gray-400 hover:text-[var(--color-brand-primary)] inline-flex items-center gap-1"
                                  >
                                    <Languages size={10} />
                                    <span>
                                      {translatingCommentId === r.id
                                        ? t('feed.translating')
                                        : commentTranslations[r.id] && !commentTranslations[r.id].showOriginal
                                        ? t('feed.showOriginal')
                                        : t('feed.translate')}
                                    </span>
                                  </button>
                                  {canModifyReply && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteComment(r.id)}
                                      className="text-[10px] font-bold text-red-500 hover:underline"
                                    >
                                      {t('common.delete')}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}

                  {hasMoreComments && (
                    <button
                      type="button"
                      onClick={handleLoadMoreComments}
                      disabled={loadingMoreComments}
                      className="w-full py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-[var(--color-brand-primary)] transition flex items-center justify-center gap-2 min-h-[42px]"
                    >
                      {loadingMoreComments ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Loading more comments...</span>
                        </>
                      ) : (
                        <span>
                          Load more comments ({remainingRootComments > 0 ? `${remainingRootComments} more` : 'next batch'})
                        </span>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Docked Accessible Comment Input Box */}
          <div className="p-3.5 sm:p-4 border-t border-gray-100 bg-gray-50/70">
            {isAuthenticatedActive ? (
              <form onSubmit={handleAddComment} className="space-y-2">
                {replyTo && (
                  <div className="flex items-center justify-between text-xs bg-amber-50 text-amber-900 border border-amber-200 px-3 py-1.5 rounded-xl">
                    <span>
                      Replying to <strong>@{replyTo.username}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="font-bold text-amber-800 hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <img
                    src={user?.avatar}
                    alt={user?.username}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover flex-shrink-0 border border-gray-200 hidden sm:block"
                  />
                  <input
                    ref={commentInputRef}
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      replyTo
                        ? t('postDetail.replyPlaceholder', { username: replyTo.username })
                        : t('postDetail.writeCommentPlaceholder')
                    }
                    className="flex-1 px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] min-h-[44px]"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentText.trim()}
                    aria-label={t('postDetail.postComment')}
                    className="px-4 py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold disabled:opacity-40 hover:bg-[#122a24] transition flex items-center gap-1.5 min-h-[44px]"
                  >
                    <Send size={15} />
                    <span className="hidden sm:inline">{t('postDetail.postComment')}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="text-xs text-gray-600 bg-white border border-gray-200 p-3 rounded-xl flex items-center justify-between gap-3">
                <span>Sign in to join the discussion and leave a comment.</span>
                <Link
                  to="/auth"
                  className="px-3.5 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white font-bold flex-shrink-0"
                >
                  Sign In
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Likers Modal (All names/avatars link cleanly to public profiles) */}
      {showLikers && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-2xl w-full max-w-xs p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-2">
              <h4 className="font-bold text-sm text-gray-900">Liked by ({effectiveLikes})</h4>
              <button type="button" onClick={() => setShowLikers(false)} className="text-gray-400">
                <X size={16} />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {likersList.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-4">Be the first member to like this dish!</p>
              ) : (
                likersList.map((l) => (
                  <Link
                    key={l.userId}
                    to={getProfilePath(l.userId, user)}
                    onClick={() => setShowLikers(false)}
                    className="flex items-center gap-2.5 text-xs p-1.5 rounded-xl hover:bg-gray-50 transition"
                  >
                    <img
                      src={l.avatar}
                      alt={l.username}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover"
                    />
                    <span className="font-bold text-gray-800 hover:text-[var(--color-brand-primary)]">
                      @{l.username}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Post Modal */}
      {isEditingPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <form onSubmit={handleSavePostEdit} className="bg-white rounded-2xl w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="font-black text-sm text-gray-900">Edit Dish Post</h4>
              <button type="button" onClick={() => setIsEditingPost(false)} className="text-gray-400">
                <X size={16} />
              </button>
            </div>
            <input
              type="text"
              required
              value={editDish}
              onChange={(e) => setEditDish(e.target.value)}
              className="w-full px-3 py-2 text-sm border rounded-xl"
              placeholder="Dish name"
            />
            <input
              type="text"
              value={editLoc}
              onChange={(e) => setEditLoc(e.target.value)}
              className="w-full px-3 py-2 text-sm border rounded-xl"
              placeholder="Location"
            />
            <textarea
              required
              rows={4}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border rounded-xl"
              placeholder="Caption"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingPost(false)}
                className="px-4 py-2 rounded-xl border text-xs font-bold text-gray-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPost}
                className="px-4 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold"
              >
                {savingPost ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Report Post Modal */}
      {isReporting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <form onSubmit={handleSubmitReport} className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="font-black text-sm text-gray-900">Report Post</h4>
              <button type="button" onClick={() => setIsReporting(false)} className="text-gray-400">
                <X size={16} />
              </button>
            </div>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full px-3 py-2 text-xs border rounded-xl bg-white"
            >
              <option value="Inappropriate or offensive content">Inappropriate or offensive content</option>
              <option value="Spam or misleading promotion">Spam or misleading promotion</option>
              <option value="Misinformation or food safety hazard">Misinformation or food safety hazard</option>
              <option value="Copyright / stolen media">Copyright / stolen media</option>
            </select>
            <textarea
              rows={2}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Optional details for moderators..."
              className="w-full px-3 py-2 text-xs border rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsReporting(false)}
                className="px-3.5 py-2 rounded-xl border text-xs font-bold text-gray-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
              >
                {submittingReport ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
