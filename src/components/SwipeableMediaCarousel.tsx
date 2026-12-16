import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  X,
  ImageOff,
  ExternalLink,
  Languages,
} from 'lucide-react';
import { MediaAttachment } from '../services/api';
import { saveFeedScrollPosition } from '../utils/profileLinks';

interface SwipeableMediaCarouselProps {
  mediaItems: MediaAttachment[];
  fallbackImage?: string;
  dishTitle: string;
  category?: string;
  postId: string;
  translatedCaptions?: Record<string, string>;
  isTranslated?: boolean;
  aspectClass?: string;
  objectFit?: 'cover' | 'contain';
  showOpenPostLink?: boolean;
  captionPanelVariant?: 'light' | 'dark';
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest('button, a, input, textarea, select, [data-carousel-interactive="true"]')
  );
}

function isInsideVideoControlsArea(target: EventTarget | null, clientY: number): boolean {
  if (!(target instanceof HTMLVideoElement)) return false;
  const rect = target.getBoundingClientRect();
  // Bottom 52px of native video player hosts play/scrub/volume/fullscreen controls
  return rect.bottom - clientY <= 52;
}

export default function SwipeableMediaCarousel({
  mediaItems,
  fallbackImage = '',
  dishTitle,
  category,
  postId,
  translatedCaptions,
  isTranslated = false,
  aspectClass = 'h-64 sm:h-72',
  objectFit = 'cover',
  showOpenPostLink = true,
  captionPanelVariant = 'light',
}: SwipeableMediaCarouselProps) {
  const safeItems: MediaAttachment[] =
    mediaItems.length > 0
      ? mediaItems
      : [{ id: `fallback-${postId}`, url: fallbackImage, mediaType: 'image', caption: '' }];

  const [activeIdx, setActiveIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxDragX, setLightboxDragX] = useState(0);
  const [isLightboxDragging, setIsLightboxDragging] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  const inlineStageRef = useRef<HTMLDivElement>(null);
  const lightboxStageRef = useRef<HTMLDivElement>(null);
  const inlineVideoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const lightboxVideoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  const gestureRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    lock: 'none' | 'horizontal' | 'vertical';
    movedBeyondTap: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    lock: 'none',
    movedBeyondTap: false,
  });

  const lightboxGestureRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    lock: 'none' | 'horizontal' | 'vertical';
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    lock: 'none',
  });

  // Keep activeIdx within bounds when media items change
  useEffect(() => {
    if (activeIdx >= safeItems.length) {
      setActiveIdx(Math.max(0, safeItems.length - 1));
    }
  }, [safeItems.length, activeIdx]);

  const pauseAllInlineVideos = useCallback((exceptKey?: string) => {
    Object.entries(inlineVideoRefs.current).forEach(([key, video]) => {
      if (key !== exceptKey && video && !video.paused) {
        video.pause();
      }
    });
  }, []);

  const pauseAllLightboxVideos = useCallback((exceptKey?: string) => {
    Object.entries(lightboxVideoRefs.current).forEach(([key, video]) => {
      if (key !== exceptKey && video && !video.paused) {
        video.pause();
      }
    });
  }, []);

  // Pause non-active videos whenever activeIdx or lightboxOpen changes
  useEffect(() => {
    const activeKey = `${safeItems[activeIdx]?.id || activeIdx}-${activeIdx}`;
    if (lightboxOpen) {
      pauseAllInlineVideos();
      pauseAllLightboxVideos(activeKey);
    } else {
      pauseAllLightboxVideos();
      pauseAllInlineVideos(activeKey);
    }
  }, [activeIdx, lightboxOpen, safeItems, pauseAllInlineVideos, pauseAllLightboxVideos]);

  const goToSlide = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(safeItems.length - 1, nextIdx));
      if (clamped !== activeIdx) {
        pauseAllInlineVideos();
        pauseAllLightboxVideos();
      }
      setActiveIdx(clamped);
    },
    [safeItems.length, activeIdx, pauseAllInlineVideos, pauseAllLightboxVideos]
  );

  // Lightbox body scroll lock + keyboard navigation
  useEffect(() => {
    if (!lightboxOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        pauseAllLightboxVideos();
        setLightboxOpen(false);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToSlide(activeIdx - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToSlide(activeIdx + 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightboxOpen, activeIdx, goToSlide, pauseAllLightboxVideos]);

  const finishInlineSwipe = useCallback(
    (deltaX: number) => {
      const width = inlineStageRef.current?.clientWidth || 320;
      const elapsed = Date.now() - gestureRef.current.startTime;
      const threshold = Math.min(72, width * 0.2);
      const isQuickFlick = Math.abs(deltaX) > 28 && elapsed < 260;

      if (safeItems.length > 1 && (Math.abs(deltaX) > threshold || isQuickFlick)) {
        if (deltaX < 0 && activeIdx < safeItems.length - 1) {
          goToSlide(activeIdx + 1);
        } else if (deltaX > 0 && activeIdx > 0) {
          goToSlide(activeIdx - 1);
        }
      }
      gestureRef.current.active = false;
      gestureRef.current.lock = 'none';
      setIsDragging(false);
      setDragOffsetX(0);
    },
    [activeIdx, safeItems.length, goToSlide]
  );

  const applyInlineDelta = useCallback(
    (dx: number, dy: number) => {
      if (!gestureRef.current.active) return;

      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        gestureRef.current.movedBeyondTap = true;
      }

      if (gestureRef.current.lock === 'none') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.1 && safeItems.length > 1) {
          gestureRef.current.lock = 'horizontal';
          setIsDragging(true);
        } else {
          gestureRef.current.lock = 'vertical';
          gestureRef.current.active = false;
          setIsDragging(false);
          setDragOffsetX(0);
          return;
        }
      }

      if (gestureRef.current.lock === 'horizontal') {
        const atStartEdge = activeIdx === 0 && dx > 0;
        const atEndEdge = activeIdx === safeItems.length - 1 && dx < 0;
        const resisted = atStartEdge || atEndEdge ? dx * 0.28 : dx;
        setDragOffsetX(resisted);
      }
    },
    [activeIdx, safeItems.length]
  );

  // Inline Touch handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    if (isInteractiveControl(e.target)) return;
    const touch = e.touches[0];
    if (isInsideVideoControlsArea(e.target, touch.clientY)) return;

    gestureRef.current = {
      active: true,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lock: 'none',
      movedBeyondTap: false,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!gestureRef.current.active || e.touches.length !== 1) return;
    const touch = e.touches[0];
    applyInlineDelta(
      touch.clientX - gestureRef.current.startX,
      touch.clientY - gestureRef.current.startY
    );
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!gestureRef.current.active) return;
    const touch = e.changedTouches[0];
    const dx = touch ? touch.clientX - gestureRef.current.startX : dragOffsetX;
    if (gestureRef.current.lock === 'horizontal') {
      finishInlineSwipe(dx);
    } else {
      gestureRef.current.active = false;
      gestureRef.current.lock = 'none';
      setIsDragging(false);
      setDragOffsetX(0);
    }
  };

  // Inline Desktop Mouse Drag handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || safeItems.length <= 1) return;
    if (isInteractiveControl(e.target)) return;
    if (isInsideVideoControlsArea(e.target, e.clientY)) return;

    gestureRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      lock: 'none',
      movedBeyondTap: false,
    };

    const onWindowMouseMove = (moveEvt: MouseEvent) => {
      if (!gestureRef.current.active) return;
      applyInlineDelta(
        moveEvt.clientX - gestureRef.current.startX,
        moveEvt.clientY - gestureRef.current.startY
      );
    };

    const onWindowMouseUp = (upEvt: MouseEvent) => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      if (!gestureRef.current.active) return;
      const dx = upEvt.clientX - gestureRef.current.startX;
      if (gestureRef.current.lock === 'horizontal') {
        finishInlineSwipe(dx);
      } else {
        gestureRef.current.active = false;
        gestureRef.current.lock = 'none';
        setIsDragging(false);
        setDragOffsetX(0);
      }
    };

    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
  };

  const openLightbox = () => {
    pauseAllInlineVideos();
    setLightboxOpen(true);
  };

  const closeLightbox = () => {
    pauseAllLightboxVideos();
    setLightboxOpen(false);
  };

  // Lightbox Swipe Handlers
  const finishLightboxSwipe = useCallback(
    (deltaX: number) => {
      const width = lightboxStageRef.current?.clientWidth || window.innerWidth || 360;
      const elapsed = Date.now() - lightboxGestureRef.current.startTime;
      const threshold = Math.min(80, width * 0.18);
      const isQuickFlick = Math.abs(deltaX) > 28 && elapsed < 260;

      if (safeItems.length > 1 && (Math.abs(deltaX) > threshold || isQuickFlick)) {
        if (deltaX < 0 && activeIdx < safeItems.length - 1) {
          goToSlide(activeIdx + 1);
        } else if (deltaX > 0 && activeIdx > 0) {
          goToSlide(activeIdx - 1);
        }
      }
      lightboxGestureRef.current.active = false;
      lightboxGestureRef.current.lock = 'none';
      setIsLightboxDragging(false);
      setLightboxDragX(0);
    },
    [activeIdx, safeItems.length, goToSlide]
  );

  const handleLightboxTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || safeItems.length <= 1) return;
    if (isInteractiveControl(e.target)) return;
    const touch = e.touches[0];
    if (isInsideVideoControlsArea(e.target, touch.clientY)) return;

    lightboxGestureRef.current = {
      active: true,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lock: 'none',
    };
  };

  const handleLightboxTouchMove = (e: React.TouchEvent) => {
    if (!lightboxGestureRef.current.active || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - lightboxGestureRef.current.startX;
    const dy = touch.clientY - lightboxGestureRef.current.startY;
    if (lightboxGestureRef.current.lock === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        lightboxGestureRef.current.lock = 'horizontal';
        setIsLightboxDragging(true);
      } else {
        lightboxGestureRef.current.lock = 'vertical';
        lightboxGestureRef.current.active = false;
        return;
      }
    }
    if (lightboxGestureRef.current.lock === 'horizontal') {
      const atEdge =
        (activeIdx === 0 && dx > 0) || (activeIdx === safeItems.length - 1 && dx < 0);
      setLightboxDragX(atEdge ? dx * 0.28 : dx);
    }
  };

  const handleLightboxTouchEnd = (e: React.TouchEvent) => {
    if (!lightboxGestureRef.current.active) return;
    const touch = e.changedTouches[0];
    const dx = touch ? touch.clientX - lightboxGestureRef.current.startX : lightboxDragX;
    if (lightboxGestureRef.current.lock === 'horizontal') {
      finishLightboxSwipe(dx);
    } else {
      lightboxGestureRef.current.active = false;
      lightboxGestureRef.current.lock = 'none';
      setIsLightboxDragging(false);
      setLightboxDragX(0);
    }
  };

  const handleLightboxMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || safeItems.length <= 1) return;
    if (isInteractiveControl(e.target)) return;
    if (isInsideVideoControlsArea(e.target, e.clientY)) return;

    lightboxGestureRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      lock: 'none',
    };

    const onMove = (me: MouseEvent) => {
      if (!lightboxGestureRef.current.active) return;
      const dx = me.clientX - lightboxGestureRef.current.startX;
      const dy = me.clientY - lightboxGestureRef.current.startY;
      if (lightboxGestureRef.current.lock === 'none') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          lightboxGestureRef.current.lock = 'horizontal';
          setIsLightboxDragging(true);
        } else {
          lightboxGestureRef.current.lock = 'vertical';
          lightboxGestureRef.current.active = false;
          return;
        }
      }
      if (lightboxGestureRef.current.lock === 'horizontal') {
        const atEdge =
          (activeIdx === 0 && dx > 0) || (activeIdx === safeItems.length - 1 && dx < 0);
        setLightboxDragX(atEdge ? dx * 0.28 : dx);
      }
    };

    const onUp = (ue: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (!lightboxGestureRef.current.active) return;
      const dx = ue.clientX - lightboxGestureRef.current.startX;
      if (lightboxGestureRef.current.lock === 'horizontal') {
        finishLightboxSwipe(dx);
      } else {
        lightboxGestureRef.current.active = false;
        lightboxGestureRef.current.lock = 'none';
        setIsLightboxDragging(false);
        setLightboxDragX(0);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const currentMedia = safeItems[activeIdx] || safeItems[0];
  const rawCurrentCaption = currentMedia?.caption?.trim() || '';
  const displayedCaption =
    isTranslated && currentMedia?.id && translatedCaptions?.[currentMedia.id]
      ? translatedCaptions[currentMedia.id]
      : rawCurrentCaption;

  const trackTransform = `translate3d(calc(-${activeIdx * 100}% + ${dragOffsetX}px), 0, 0)`;
  const lightboxTrackTransform = `translate3d(calc(-${activeIdx * 100}% + ${lightboxDragX}px), 0, 0)`;

  return (
    <div className="w-full min-w-0">
      {/* Inline Swipeable Viewport */}
      <div
        ref={inlineStageRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          gestureRef.current.active = false;
          gestureRef.current.lock = 'none';
          setIsDragging(false);
          setDragOffsetX(0);
        }}
        onMouseDown={handleMouseDown}
        style={{ touchAction: 'pan-y' }}
        className={`relative bg-black overflow-hidden select-none group ${aspectClass}`}
      >
        {/* Slides Track */}
        <div
          className={`flex w-full h-full ${
            isDragging ? '' : 'transition-transform duration-300 ease-out'
          }`}
          style={{ transform: trackTransform }}
        >
          {safeItems.map((m, idx) => {
            const slideKey = `${m.id || idx}-${idx}`;
            const imgSrc = m.url || fallbackImage;

            return (
              <div
                key={slideKey}
                className="w-full h-full flex-shrink-0 relative bg-black flex items-center justify-center"
              >
                {m.mediaType === 'video' ? (
                  <video
                    ref={(el) => {
                      inlineVideoRefs.current[slideKey] = el;
                    }}
                    src={m.url}
                    controls
                    playsInline
                    preload="metadata"
                    className={`w-full h-full bg-black ${
                      objectFit === 'contain' ? 'object-contain' : 'object-cover'
                    }`}
                  />
                ) : failedUrls[imgSrc] ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!gestureRef.current.movedBeyondTap) openLightbox();
                    }}
                    className="w-full h-full flex flex-col items-center justify-center gap-2 bg-stone-900 text-stone-400"
                  >
                    <ImageOff size={26} />
                    <span className="text-xs font-medium">{dishTitle}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!gestureRef.current.movedBeyondTap) openLightbox();
                    }}
                    aria-label={`View ${dishTitle} media ${idx + 1} full screen`}
                    className="w-full h-full block focus:outline-none cursor-zoom-in"
                  >
                    <img
                      src={imgSrc}
                      alt={m.caption || dishTitle}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedUrls((prev) => ({ ...prev, [imgSrc]: true }))
                      }
                      className={`w-full h-full ${
                        objectFit === 'contain' ? 'object-contain' : 'object-cover'
                      }`}
                    />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Top-Left Category Badge */}
        {category && (
          <span className="absolute top-2.5 start-2.5 text-[10px] font-bold px-2.5 py-1 rounded-full bg-black/60 text-white backdrop-blur-xs pointer-events-none">
            {category}
          </span>
        )}

        {/* Top-Right Counter + Expand + Optional Open Post */}
        <div
          data-carousel-interactive="true"
          className="absolute top-2.5 end-2.5 flex items-center gap-1.5"
        >
          {safeItems.length > 1 && (
            <span className="px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-xs text-white text-[11px] font-bold tabular-nums pointer-events-none">
              {activeIdx + 1} / {safeItems.length}
            </span>
          )}

          <button
            type="button"
            onClick={openLightbox}
            aria-label="Open full-screen viewer"
            title="Full screen"
            className="w-8 h-8 rounded-full bg-black/60 hover:bg-black/85 backdrop-blur-xs text-white flex items-center justify-center transition"
          >
            <Maximize2 size={13} />
          </button>

          {showOpenPostLink && (
            <Link
              to={`/posts/${postId}`}
              onClick={saveFeedScrollPosition}
              className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-black/60 hover:bg-black/85 text-white backdrop-blur-xs transition min-h-[30px]"
            >
              <span>Post</span>
              <ExternalLink size={10} />
            </Link>
          )}
        </div>

        {/* Desktop / Tap Prev & Next Chevrons */}
        {safeItems.length > 1 && (
          <>
            {activeIdx > 0 && (
              <button
                type="button"
                data-carousel-interactive="true"
                onClick={(e) => {
                  e.stopPropagation();
                  goToSlide(activeIdx - 1);
                }}
                aria-label="Previous slide"
                className="absolute start-2 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center transition opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
              >
                <ChevronLeft size={18} />
              </button>
            )}
            {activeIdx < safeItems.length - 1 && (
              <button
                type="button"
                data-carousel-interactive="true"
                onClick={(e) => {
                  e.stopPropagation();
                  goToSlide(activeIdx + 1);
                }}
                aria-label="Next slide"
                className="absolute end-2 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center transition opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
              >
                <ChevronRight size={18} />
              </button>
            )}
          </>
        )}

        {/* Pagination Dots */}
        {safeItems.length > 1 && (
          <div
            data-carousel-interactive="true"
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/50 backdrop-blur-xs px-2.5 py-1 rounded-full"
          >
            {safeItems.map((m, idx) => (
              <button
                key={m.id || idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToSlide(idx);
                }}
                aria-label={`Go to media ${idx + 1}`}
                className={`h-2 rounded-full transition-all ${
                  idx === activeIdx
                    ? 'w-4 bg-amber-400'
                    : 'w-2 bg-white/55 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Individual Media Caption Strip (Distinct from Main Post Caption) */}
      {displayedCaption && (
        <div
          className={
            captionPanelVariant === 'dark'
              ? 'px-4 py-2.5 bg-stone-950 text-stone-100 border-t border-white/10'
              : 'px-3.5 sm:px-4 py-2.5 bg-stone-50/90 border-b border-gray-100'
          }
        >
          <div className="flex items-start gap-2">
            {safeItems.length > 1 && (
              <span
                className={`inline-flex items-center flex-shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums mt-0.5 ${
                  captionPanelVariant === 'dark'
                    ? 'bg-white/15 text-amber-300'
                    : 'bg-amber-100/80 text-amber-900'
                }`}
              >
                {activeIdx + 1}/{safeItems.length}
              </span>
            )}
            <p
              dir="auto"
              className={`text-xs sm:text-[13px] font-medium leading-snug break-words flex-1 ${
                captionPanelVariant === 'dark' ? 'text-stone-100' : 'text-gray-800'
              }`}
            >
              {isTranslated && (
                <Languages
                  size={11}
                  className="inline me-1 text-emerald-600 align-text-top"
                />
              )}
              {displayedCaption}
            </p>
          </div>
        </div>
      )}

      {/* Full-Screen Lightbox Viewer */}
      {lightboxOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${dishTitle} media viewer`}
            className="fixed inset-0 z-[90] bg-black/95 text-white flex flex-col select-none"
          >
            {/* Top Bar */}
            <header className="shrink-0 flex items-center justify-between gap-3 px-3 sm:px-6 py-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] border-b border-white/10 bg-black/60 backdrop-blur-md">
              <div className="min-w-0 flex items-center gap-2.5">
                {safeItems.length > 1 && (
                  <span className="px-2.5 py-1 rounded-full bg-white/15 text-amber-300 text-xs font-extrabold tabular-nums flex-shrink-0">
                    {activeIdx + 1} / {safeItems.length}
                  </span>
                )}
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  {dishTitle}
                </h3>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {showOpenPostLink && (
                  <Link
                    to={`/posts/${postId}`}
                    onClick={() => {
                      saveFeedScrollPosition();
                      closeLightbox();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition min-h-[40px]"
                  >
                    <span>Open Post</span>
                    <ExternalLink size={13} />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={closeLightbox}
                  aria-label="Close full-screen viewer"
                  className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
                >
                  <X size={20} />
                </button>
              </div>
            </header>

            {/* Swipeable Full-Screen Media Stage */}
            <div
              ref={lightboxStageRef}
              onTouchStart={handleLightboxTouchStart}
              onTouchMove={handleLightboxTouchMove}
              onTouchEnd={handleLightboxTouchEnd}
              onMouseDown={handleLightboxMouseDown}
              style={{ touchAction: 'pan-y' }}
              className="relative flex-1 min-h-0 overflow-hidden"
            >
              <div
                className={`flex w-full h-full ${
                  isLightboxDragging ? '' : 'transition-transform duration-300 ease-out'
                }`}
                style={{ transform: lightboxTrackTransform }}
              >
                {safeItems.map((m, idx) => {
                  const slideKey = `${m.id || idx}-${idx}`;
                  const imgSrc = m.url || fallbackImage;

                  return (
                    <div
                      key={slideKey}
                      className="w-full h-full flex-shrink-0 flex items-center justify-center p-2 sm:p-6"
                    >
                      {m.mediaType === 'video' ? (
                        <video
                          ref={(el) => {
                            lightboxVideoRefs.current[slideKey] = el;
                          }}
                          src={m.url}
                          controls
                          playsInline
                          preload="metadata"
                          className="max-w-full max-h-full w-auto h-auto rounded-lg bg-black"
                        />
                      ) : failedUrls[imgSrc] ? (
                        <div className="flex flex-col items-center justify-center gap-2 text-stone-400">
                          <ImageOff size={34} />
                          <span className="text-sm">{dishTitle}</span>
                        </div>
                      ) : (
                        <img
                          src={imgSrc}
                          alt={m.caption || dishTitle}
                          draggable={false}
                          referrerPolicy="no-referrer"
                          className="max-w-full max-h-full w-auto h-auto object-contain rounded-lg"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Lightbox Prev / Next Chevrons */}
              {safeItems.length > 1 && (
                <>
                  {activeIdx > 0 && (
                    <button
                      type="button"
                      data-carousel-interactive="true"
                      onClick={() => goToSlide(activeIdx - 1)}
                      aria-label="Previous full-screen media"
                      className="absolute start-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 text-white flex items-center justify-center transition"
                    >
                      <ChevronLeft size={22} />
                    </button>
                  )}
                  {activeIdx < safeItems.length - 1 && (
                    <button
                      type="button"
                      data-carousel-interactive="true"
                      onClick={() => goToSlide(activeIdx + 1)}
                      aria-label="Next full-screen media"
                      className="absolute end-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 text-white flex items-center justify-center transition"
                    >
                      <ChevronRight size={22} />
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Bottom Caption + Dot Indicators */}
            <footer className="shrink-0 px-4 sm:px-8 py-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))] border-t border-white/10 bg-black/75 backdrop-blur-md space-y-2.5">
              {displayedCaption ? (
                <p
                  dir="auto"
                  className="text-sm sm:text-base text-white/95 font-medium text-center max-w-3xl mx-auto leading-relaxed break-words"
                >
                  {displayedCaption}
                </p>
              ) : (
                <p className="text-xs text-white/50 text-center">
                  {currentMedia?.mediaType === 'video' ? 'Video' : 'Photo'} {activeIdx + 1} of{' '}
                  {safeItems.length}
                </p>
              )}

              {safeItems.length > 1 && (
                <div className="flex items-center justify-center gap-1.5">
                  {safeItems.map((m, idx) => (
                    <button
                      key={m.id || idx}
                      type="button"
                      onClick={() => goToSlide(idx)}
                      aria-label={`View slide ${idx + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeIdx
                          ? 'w-5 bg-amber-400'
                          : 'w-2 bg-white/40 hover:bg-white/75'
                      }`}
                    />
                  ))}
                </div>
              )}
            </footer>
          </div>,
          document.body
        )}
    </div>
  );
}
