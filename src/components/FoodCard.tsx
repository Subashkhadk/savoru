import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Heart,
  MessageSquare,
  Bookmark,
  Share2,
  Flag,
  Edit2,
  Trash2,
  UserPlus,
  UserCheck,
  Send,
  CornerDownRight,
  Star,
  Sparkles,
  X,
  Check,
  Languages,
  Loader2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSavedRecipes } from '../hooks/useSavedRecipes';
import { useAuth, useSocialEvent } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { postService, socialService, translationService, SocialPost, PostCommentItem } from '../services/api';
import NutritionInfo from './NutritionInfo';
import { getProfilePath, saveFeedScrollPosition } from '../utils/profileLinks';

export type Post = SocialPost;

interface FoodCardProps {
  post: SocialPost;
  onPostUpdated?: (updated: SocialPost) => void;
  onPostDeleted?: (postId: string) => void;
  onHashtagClick?: (tag: string) => void;
}

export default function FoodCard({
  post: initialPost,
  onPostUpdated,
  onPostDeleted,
  onHashtagClick,
}: FoodCardProps) {
  const { t } = useTranslation();
  const { language, languageMeta, formatDate, formatNumber } = useLanguage();
  const { user, isAuthenticatedActive, isPendingApproval } = useAuth();
  const { isSaved, toggleSave } = useSavedRecipes();

  const [post, setPost] = useState<SocialPost>(initialPost);
  const postRef = useRef<SocialPost>(initialPost);
  postRef.current = post;

  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // On-demand translation state for post & comments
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

  // Comments & Replies state
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<PostCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<PostCommentItem | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  // Edit Post Modal
  const [isEditingPost, setIsEditingPost] = useState(false);
  const [editDish, setEditDish] = useState(post.dish);
  const [editDesc, setEditDesc] = useState(post.description);
  const [editLoc, setEditLoc] = useState(post.location);
  const [savingPost, setSavingPost] = useState(false);

  // Report Post Modal
  const [isReporting, setIsReporting] = useState(false);
  const [reportReason, setReportReason] = useState('Inappropriate or offensive content');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  useEffect(() => {
    setPost(initialPost);
    setTranslatedPost(null);
    setShowOriginalPost(false);
  }, [initialPost]);

  useEffect(() => {
    setTranslatedPost(null);
    setShowOriginalPost(false);
    setCommentTranslations({});
  }, [language]);

  useEffect(() => {
    if (isAuthenticatedActive) {
      setLikeError(null);
    }
  }, [isAuthenticatedActive]);

  const showToast = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 2600);
  };

  const handleTranslatePost = async () => {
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

  // Realtime sync for this card's likes, comments, shares, edits
  useSocialEvent('post:liked', (payload) => {
    const current = postRef.current;
    if (payload?.postId !== current.id) return;
    // Ignore echoed WS updates for our own in-flight toggle; HTTP response reconciles exact state
    if (likeInFlightRef.current && user && payload.actorId === user.id) return;

    const updated: SocialPost = {
      ...current,
      likes: payload.likesCount,
      likesCount: payload.likesCount,
      likedUsersPreview: payload.likedUsersPreview ?? current.likedUsersPreview,
      likedByMe: user && payload.actorId === user.id ? payload.liked : current.likedByMe,
    };
    setPost(updated);
    onPostUpdated?.(updated);
  });

  useSocialEvent('post:shared', (payload) => {
    if (payload?.postId !== post.id) return;
    setPost((prev) => ({ ...prev, sharesCount: payload.sharesCount }));
  });

  useSocialEvent('comment:created', (payload) => {
    if (payload?.postId !== post.id) return;
    setPost((prev) => ({ ...prev, commentsCount: payload.commentsCount }));
    if (payload.comment) {
      setComments((prev) =>
        prev.some((c) => c.id === payload.comment.id) ? prev : [...prev, payload.comment]
      );
    }
  });

  useSocialEvent('comment:updated', (payload) => {
    if (payload?.postId !== post.id || !payload?.comment) return;
    setComments((prev) =>
      prev.map((c) => (c.id === payload.comment.id ? payload.comment : c))
    );
  });

  useSocialEvent('comment:deleted', (payload) => {
    if (payload?.postId !== post.id) return;
    setPost((prev) => ({ ...prev, commentsCount: payload.commentsCount }));
    setComments((prev) =>
      prev.filter((c) => c.id !== payload.commentId && c.parentId !== payload.commentId)
    );
  });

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

  const handleToggleLike = async () => {
    if (!isAuthenticatedActive) {
      const authMessage = !user
        ? 'Please sign in to like posts.'
        : isPendingApproval
        ? 'Refreshing account status. Please try again.'
        : `Your account is currently ${user.status} and cannot like posts.`;
      console.warn('[FoodCard] Like blocked: user not authenticated/active', {
        postId: post.id,
        hasUser: Boolean(user),
        userStatus: user?.status,
        isPendingApproval,
      });
      setLikeError({ message: authMessage, needsAuth: !user });
      showToast(authMessage);
      return;
    }

    if (likeInFlightRef.current || likePending) return;
    likeInFlightRef.current = true;
    setLikePending(true);
    setLikeError(null);

    const previousPost = postRef.current;
    const prevLikesCount = previousPost.likesCount ?? previousPost.likes ?? 0;
    const nextLiked = !previousPost.likedByMe;
    const nextLikesCount = Math.max(0, prevLikesCount + (nextLiked ? 1 : -1));
    const prevPreview = previousPost.likedUsersPreview || [];
    const nextPreview = nextLiked
      ? [
          {
            userId: user!.id,
            username: user!.username,
            avatar: user!.avatar,
          },
          ...prevPreview.filter((u) => u.userId !== user!.id),
        ].slice(0, 5)
      : prevPreview.filter((u) => u.userId !== user!.id);

    const optimisticPost: SocialPost = {
      ...previousPost,
      likedByMe: nextLiked,
      likes: nextLikesCount,
      likesCount: nextLikesCount,
      likedUsersPreview: nextPreview,
    };

    // Optimistic UI update + propagate to parent feed state
    setPost(optimisticPost);
    onPostUpdated?.(optimisticPost);

    try {
      const res = await postService.toggleLike(previousPost.id);
      const confirmedPost: SocialPost = {
        ...previousPost,
        likedByMe: Boolean(res.data.liked),
        likes: Number(res.data.likesCount ?? nextLikesCount),
        likesCount: Number(res.data.likesCount ?? nextLikesCount),
        likedUsersPreview: res.data.likedUsersPreview ?? nextPreview,
      };
      setPost(confirmedPost);
      onPostUpdated?.(confirmedPost);
    } catch (err: any) {
      const status = err?.response?.status;
      const errMsg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        'Could not update like.';
      console.error('[FoodCard] Failed to toggle like:', {
        postId: previousPost.id,
        status,
        error: errMsg,
        err,
      });
      // Rollback optimistic update cleanly on failure
      setPost(previousPost);
      onPostUpdated?.(previousPost);
      setLikeError({ message: errMsg, needsAuth: status === 401 });
      showToast(errMsg);
    } finally {
      likeInFlightRef.current = false;
      setLikePending(false);
    }
  };

  const handleOpenLikers = async () => {
    try {
      const res = await postService.getLikes(post.id);
      setLikersList(res.data?.users || []);
      setShowLikers(true);
    } catch {
      setShowLikers(true);
    }
  };

  const handleToggleComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next) {
      setLoadingComments(true);
      try {
        const res = await postService.getComments(post.id);
        setComments(res.data?.comments || []);
      } catch {
        // ignore
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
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
      setPost((prev) => ({ ...prev, commentsCount: res.data?.commentsCount ?? (prev.commentsCount || 0) + 1 }));
      setCommentText('');
      setReplyTo(null);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to post comment.');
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
      showToast(err.response?.data?.error || 'Could not edit comment.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const res = await postService.deleteComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId && c.parentId !== commentId));
      setPost((prev) => ({ ...prev, commentsCount: res.data?.commentsCount ?? prev.commentsCount }));
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Could not delete comment.');
    }
  };

  const handleToggleFollow = async () => {
    if (!isAuthenticatedActive) {
      showToast(!user ? 'Please sign in to follow creators.' : `Your account is currently ${user.status}.`);
      return;
    }
    if (followPending || !post.author.id || post.author.id === user?.id) return;
    setFollowPending(true);
    try {
      const res = await socialService.toggleFollow(post.author.id);
      setPost((prev) => ({ ...prev, isFollowedByMe: Boolean(res.data?.following) }));
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Could not update follow.');
    } finally {
      setFollowPending(false);
    }
  };

  const handleShare = async () => {
    try {
      await postService.sharePost(post.id);
    } catch {}
    const shareUrl = `${window.location.origin}/#/posts/${post.id}`;
    if (navigator.share) {
      navigator.share({ title: post.dish, text: post.description, url: shareUrl }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(`${post.dish} — ${shareUrl}`).catch(() => {});
      showToast('Dish link copied to clipboard!');
    }
  };

  const handleSavePostEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPost(true);
    try {
      const res = await postService.updatePost(post.id, {
        dish: editDish.trim(),
        description: editDesc.trim(),
        location: editLoc.trim(),
      });
      setPost(res.data);
      setIsEditingPost(false);
      onPostUpdated?.(res.data);
      showToast('Post updated successfully.');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to update post.');
    } finally {
      setSavingPost(false);
    }
  };

  const handleDeletePost = async () => {
    try {
      await postService.deletePost(post.id);
      onPostDeleted?.(post.id);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to delete post.');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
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
      showToast(err.response?.data?.error || 'Could not submit report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const rootComments = comments.filter((c) => !c.parentId);
  const repliesByParent = new Map<string, PostCommentItem[]>();
  for (const c of comments) {
    if (c.parentId) {
      const list = repliesByParent.get(c.parentId) || [];
      list.push(c);
      repliesByParent.set(c.parentId, list);
    }
  }

  const effectiveLikes = post.likesCount ?? post.likes ?? 0;

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-gray-100 flex flex-col h-full relative">
      {/* Inline Feedback Toast */}
      {feedbackMsg && (
        <div className="absolute top-3 left-3 right-3 z-20 px-3 py-2 rounded-xl bg-gray-900/90 text-white text-xs font-semibold text-center shadow-lg">
          {feedbackMsg}
        </div>
      )}

      {/* Author Header */}
      <div className="p-3.5 sm:p-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {post.author.id && post.author.id !== 'anon-user' ? (
            <Link
              to={getProfilePath(post.author.id, user)}
              onClick={saveFeedScrollPosition}
              className="flex-shrink-0 group"
            >
              <img
                src={post.author.avatar}
                alt={post.author.username}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-gray-100 group-hover:ring-2 group-hover:ring-[var(--color-brand-primary)] transition"
              />
            </Link>
          ) : (
            <img
              src={post.author.avatar}
              alt={post.author.username}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover flex-shrink-0 border border-gray-100"
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {post.author.id && post.author.id !== 'anon-user' ? (
                <>
                  <Link
                    to={getProfilePath(post.author.id, user)}
                    onClick={saveFeedScrollPosition}
                    className="font-bold text-sm text-gray-900 hover:text-[var(--color-brand-primary)] hover:underline truncate"
                  >
                    {post.author.name || post.author.username}
                  </Link>
                  <Link
                    to={getProfilePath(post.author.id, user)}
                    onClick={saveFeedScrollPosition}
                    className="text-[11px] text-gray-400 hover:text-gray-700 hover:underline"
                  >
                    @{post.author.username}
                  </Link>
                </>
              ) : (
                <>
                  <span className="font-bold text-sm text-gray-900 truncate">
                    {post.author.name || post.author.username}
                  </span>
                  <span className="text-[11px] text-gray-400">@{post.author.username}</span>
                </>
              )}
            </div>
            <p className="text-[11px] text-gray-500 truncate">
              {post.location}
              {post.createdAt ? ` · ${formatDate(post.createdAt)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {post.isFeatured && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
              <Star size={10} className="fill-amber-500 text-amber-600" /> {t('feed.featured')}
            </span>
          )}
          {post.isSponsored && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
              <Sparkles size={10} /> Sponsored
            </span>
          )}
          {user && user.id !== post.author.id && post.author.id && post.author.id !== 'anon-user' && (
            <button
              type="button"
              onClick={handleToggleFollow}
              disabled={followPending}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                post.isFollowedByMe
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
            >
              {post.isFollowedByMe ? <UserCheck size={12} /> : <UserPlus size={12} />}
              <span>{post.isFollowedByMe ? t('common.following') : t('common.follow')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Media Viewer (Photo or Video with Gallery Dots) */}
      <div className="relative bg-black group">
        {currentMedia?.mediaType === 'video' ? (
          <>
            <video
              src={currentMedia.url}
              controls
              playsInline
              preload="metadata"
              className="w-full h-64 sm:h-72 object-cover bg-black"
            />
            <Link
              to={`/posts/${post.id}`}
              onClick={saveFeedScrollPosition}
              className="absolute top-2.5 right-2.5 text-[10px] font-bold px-2.5 py-1 rounded-full bg-black/65 hover:bg-black/85 text-white backdrop-blur-xs transition"
            >
              Open Post
            </Link>
          </>
        ) : (
          <Link to={`/posts/${post.id}`} onClick={saveFeedScrollPosition} className="block">
            <img
              src={currentMedia?.url || post.image}
              alt={post.dish}
              referrerPolicy="no-referrer"
              className="w-full h-64 sm:h-72 object-cover group-hover:opacity-95 transition"
            />
          </Link>
        )}

        {post.category && (
          <span className="absolute top-2.5 left-2.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-black/60 text-white backdrop-blur-xs pointer-events-none">
            {post.category}
          </span>
        )}

        {mediaItems.length > 1 && (
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/50 px-2.5 py-1 rounded-full">
            {mediaItems.map((m, idx) => (
              <button
                key={m.id || idx}
                type="button"
                onClick={() => setActiveMediaIdx(idx)}
                className={`w-2 h-2 rounded-full transition ${
                  idx === activeMediaIdx ? 'bg-amber-400 scale-110' : 'bg-white/50'
                }`}
                aria-label={`Media ${idx + 1}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Body */}
      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-3">
        <div className="min-w-0">
          <Link
            to={`/posts/${post.id}`}
            onClick={saveFeedScrollPosition}
            className="block group/title"
          >
            <h3 className="text-base sm:text-lg font-extrabold text-gray-900 group-hover/title:text-[var(--color-brand-primary)] transition mb-1 leading-snug break-words">
              {translatedPost && !showOriginalPost ? translatedPost.dish : post.dish}
            </h3>
            {translatedPost && !showOriginalPost && translatedPost.dish !== post.dish && (
              <p className="text-[11px] font-semibold text-amber-700 mb-1">
                {post.dish}
              </p>
            )}
            <p className="text-sm text-gray-700 leading-relaxed mb-2 line-clamp-3">
              {translatedPost && !showOriginalPost ? translatedPost.description : post.description}
            </p>
          </Link>

          <div className="flex items-center gap-2 mb-2.5">
            <button
              type="button"
              onClick={handleTranslatePost}
              disabled={translatingPost}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-brand-primary)] hover:underline disabled:opacity-50"
            >
              {translatingPost ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Languages size={12} />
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
              <span className="text-[10px] text-gray-400">
                • {t('feed.translatedTo', { lang: languageMeta.nativeName })}
              </span>
            )}
          </div>

          {post.hashtags && post.hashtags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {post.hashtags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onHashtagClick?.(tag)}
                  className="text-[11px] font-semibold text-[var(--color-brand-primary)] bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-md transition"
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}

          <NutritionInfo recipe={post} />
        </div>

        {/* Action Row */}
        <div className="space-y-2 pt-2 border-t border-gray-100">
          {likeError && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-700 font-medium">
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
                className="text-red-500 hover:text-red-800 flex-shrink-0"
                aria-label="Dismiss like error"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {post.likedUsersPreview && post.likedUsersPreview.length > 0 && (
            <button
              type="button"
              onClick={handleOpenLikers}
              className="flex items-center gap-1.5 text-[11px] text-gray-500 hover:text-gray-800"
            >
              <div className="flex -space-x-1.5">
                {post.likedUsersPreview.slice(0, 3).map((u) => (
                  <img
                    key={u.userId}
                    src={u.avatar}
                    alt={u.username}
                    className="w-4 h-4 rounded-full object-cover ring-1 ring-white"
                  />
                ))}
              </div>
              <span>
                Liked by <strong>@{post.likedUsersPreview[0].username}</strong>
                {effectiveLikes > 1 ? ` + ${formatNumber(effectiveLikes - 1)}` : ''}
              </span>
            </button>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-gray-500">
            <div className="flex items-center gap-3.5 tabular-nums">
              <button
                type="button"
                onClick={handleToggleLike}
                disabled={likePending}
                aria-pressed={Boolean(post.likedByMe)}
                aria-label={post.likedByMe ? t('feed.liked') : t('feed.like')}
                className={`flex items-center gap-1 text-xs font-bold transition ${
                  post.likedByMe ? 'text-rose-600' : 'hover:text-rose-600'
                }`}
              >
                <Heart size={18} className={post.likedByMe ? 'fill-rose-500 text-rose-500' : ''} />
                <span>{formatNumber(effectiveLikes)}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleComments}
                className={`flex items-center gap-1 text-xs font-bold transition ${
                  showComments ? 'text-[var(--color-brand-primary)]' : 'hover:text-[var(--color-brand-primary)]'
                }`}
              >
                <MessageSquare size={18} />
                <span>{post.commentsCount ?? comments.length}</span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="flex items-center gap-1 text-xs font-bold hover:text-[var(--color-brand-accent)] transition"
                title="Share post"
              >
                <Share2 size={17} />
                {(post.sharesCount || 0) > 0 && <span>{post.sharesCount}</span>}
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button type="button" onClick={() => toggleSave(post.id)} title="Save dish">
                <Bookmark
                  size={18}
                  className={isSaved(post.id) ? 'fill-[var(--color-brand-accent)] text-[var(--color-brand-accent)]' : ''}
                />
              </button>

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
                    className="hover:text-amber-600 transition"
                    title="Edit post"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={handleDeletePost}
                    className="hover:text-red-600 transition"
                    title="Delete post"
                  >
                    <Trash2 size={16} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsReporting(true)}
                  className="hover:text-red-500 transition"
                  title="Report post"
                >
                  <Flag size={16} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Comments & Threaded Replies Section */}
        {showComments && (
          <div className="pt-3 border-t border-gray-100 space-y-3">
            {loadingComments ? (
              <p className="text-xs text-gray-400">Loading discussion...</p>
            ) : rootComments.length === 0 ? (
              <p className="text-xs text-gray-400">No comments yet. Start the culinary conversation!</p>
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {rootComments.map((c) => {
                  const canModify =
                    Boolean(user) &&
                    (user!.id === c.userId || user!.role === 'admin' || user!.role === 'super_admin');
                  const replies = repliesByParent.get(c.id) || [];

                  return (
                    <div key={c.id} className="space-y-1.5">
                      <div className="flex items-start gap-2 bg-gray-50/80 p-2.5 rounded-xl">
                        <Link
                          to={getProfilePath(c.userId, user)}
                          onClick={saveFeedScrollPosition}
                          className="flex-shrink-0"
                        >
                          <img
                            src={c.userAvatar}
                            alt={c.username}
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded-full object-cover"
                          />
                        </Link>
                        <div className="flex-1 min-w-0 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <Link
                              to={getProfilePath(c.userId, user)}
                              onClick={saveFeedScrollPosition}
                              className="font-bold text-gray-900 hover:text-[var(--color-brand-primary)] hover:underline truncate"
                            >
                              {c.userName ? `${c.userName} (@${c.username})` : `@${c.username}`}
                            </Link>
                            <span className="text-[10px] text-gray-400 flex-shrink-0">
                              {formatDate(c.createdAt)}
                            </span>
                          </div>
                          {editingCommentId === c.id ? (
                            <div className="mt-1 flex gap-1.5">
                              <input
                                type="text"
                                value={editingCommentText}
                                onChange={(e) => setEditingCommentText(e.target.value)}
                                className="flex-1 px-2 py-1 text-xs border rounded-lg bg-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveCommentEdit(c.id)}
                                className="p-1 rounded-lg bg-emerald-600 text-white"
                              >
                                <Check size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCommentId(null)}
                                className="p-1 rounded-lg bg-gray-200 text-gray-600"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <p className="text-gray-700 mt-0.5 break-words">
                              {commentTranslations[c.id] && !commentTranslations[c.id].showOriginal
                                ? commentTranslations[c.id].text
                                : c.text}
                            </p>
                          )}

                          <div className="flex items-center gap-3 mt-1 text-[10px] font-bold text-gray-400">
                            <button
                              type="button"
                              onClick={() => setReplyTo(c)}
                              className="hover:text-[var(--color-brand-primary)]"
                            >
                              {t('postDetail.reply')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTranslateComment(c.id, c.text)}
                              disabled={translatingCommentId === c.id}
                              className="hover:text-[var(--color-brand-primary)] inline-flex items-center gap-1"
                            >
                              <Languages size={10} />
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
                                  className="hover:text-amber-600"
                                >
                                  {t('common.edit')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(c.id)}
                                  className="hover:text-red-600"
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
                        return (
                          <div key={r.id} className="ms-5 flex items-start gap-2 bg-amber-50/40 p-2 rounded-xl border border-amber-100/70">
                            <CornerDownRight size={12} className="text-gray-400 mt-1 flex-shrink-0" />
                            <Link
                              to={getProfilePath(r.userId, user)}
                              onClick={saveFeedScrollPosition}
                              className="flex-shrink-0"
                            >
                              <img
                                src={r.userAvatar}
                                alt={r.username}
                                referrerPolicy="no-referrer"
                                className="w-5 h-5 rounded-full object-cover"
                              />
                            </Link>
                            <div className="flex-1 min-w-0 text-xs">
                              <Link
                                to={getProfilePath(r.userId, user)}
                                onClick={saveFeedScrollPosition}
                                className="font-bold text-gray-900 hover:text-[var(--color-brand-primary)] hover:underline"
                              >
                                @{r.username}
                              </Link>{' '}
                              <span className="text-gray-700 break-words">
                                {commentTranslations[r.id] && !commentTranslations[r.id].showOriginal
                                  ? commentTranslations[r.id].text
                                  : r.text}
                              </span>
                              {canModifyReply && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(r.id)}
                                  className="ms-2 text-[10px] font-bold text-red-500 hover:underline"
                                >
                                  {t('common.delete')}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <Link
                to={`/posts/${post.id}`}
                onClick={saveFeedScrollPosition}
                className="text-[11px] font-bold text-[var(--color-brand-primary)] hover:underline"
              >
                Open Full Post &amp; All Comments →
              </Link>
            </div>

            {/* Add Comment Form */}
            {isAuthenticatedActive ? (
              <form onSubmit={handleAddComment} className="space-y-1.5">
                {replyTo && (
                  <div className="flex items-center justify-between text-[11px] bg-amber-50 text-amber-800 px-2.5 py-1 rounded-lg">
                    <span>Replying to @{replyTo.username}</span>
                    <button type="button" onClick={() => setReplyTo(null)} className="font-bold">
                      Cancel
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={replyTo ? `Reply to @${replyTo.username}...` : 'Write a comment...'}
                    className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-none focus:border-[var(--color-brand-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentText.trim()}
                    className="p-2 rounded-xl bg-[var(--color-brand-primary)] text-white disabled:opacity-40 hover:bg-[#122a24] transition"
                    aria-label="Send comment"
                  >
                    <Send size={14} />
                  </button>
                </div>
              </form>
            ) : (
              <div className="text-[11px] text-gray-500 bg-gray-50 p-2 rounded-xl flex items-center justify-between">
                <span>Sign in to comment & reply.</span>
                <Link to="/auth" className="font-bold text-[var(--color-brand-primary)] underline">
                  Sign In
                </Link>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Likers Modal */}
      {showLikers && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-2xl w-full max-w-xs p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-2">
              <h4 className="font-bold text-sm text-gray-900">Liked by ({effectiveLikes})</h4>
              <button type="button" onClick={() => setShowLikers(false)} className="text-gray-400">
                <X size={16} />
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-2">
              {likersList.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-4">Be the first member to like this dish!</p>
              ) : (
                likersList.map((l) => (
                  <Link
                    key={l.userId}
                    to={getProfilePath(l.userId, user)}
                    onClick={() => {
                      saveFeedScrollPosition();
                      setShowLikers(false);
                    }}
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
          <form onSubmit={handleSavePostEdit} className="bg-white rounded-2xl w-full max-w-md p-4 sm:p-5 space-y-3 shadow-2xl max-h-[90dvh] overflow-y-auto">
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
              rows={3}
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

      {/* Report Modal */}
      {isReporting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <form onSubmit={handleSubmitReport} className="bg-white rounded-2xl w-full max-w-sm p-4 sm:p-5 space-y-3 shadow-2xl max-h-[90dvh] overflow-y-auto">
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
