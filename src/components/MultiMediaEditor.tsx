import React, { useState, useRef, useEffect } from 'react';
import {
  Camera,
  Video,
  Plus,
  Trash2,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Play,
  ImageOff,
  UtensilsCrossed,
  Check,
  Loader2,
  X,
  GripVertical,
  MessageSquareText,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { mediaService, MediaAttachment } from '../services/api';

export const PRESET_FOOD_PHOTOS = [
  {
    label: 'Himalayan Momo',
    url: 'https://images.unsplash.com/photo-1625937659734-026857106093?auto=format&fit=crop&q=80&w=800',
  },
  {
    label: 'Edomae Sushi',
    url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&q=80&w=800',
  },
  {
    label: 'Tonkotsu Ramen',
    url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&q=80&w=800',
  },
  {
    label: 'Hyderabadi Biryani',
    url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&q=80&w=800',
  },
  {
    label: 'Street Tacos',
    url: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?auto=format&fit=crop&q=80&w=800',
  },
  {
    label: 'Wood-Fired Pizza',
    url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&q=80&w=800',
  },
];

interface MultiMediaEditorProps {
  mediaList: MediaAttachment[];
  onChange: (nextMedia: MediaAttachment[]) => void;
  showPresetsWhenEmpty?: boolean;
  selectedPresetUrl?: string;
  onSelectPresetUrl?: (url: string) => void;
  presetCaption?: string;
  onPresetCaptionChange?: (caption: string) => void;
  requireAtLeastOne?: boolean;
  onUploadStateChange?: (uploading: boolean) => void;
  onError?: (message: string | null) => void;
  compact?: boolean;
}

function stampDisplayOrder(items: MediaAttachment[]): MediaAttachment[] {
  return items.map((item, idx) => ({
    ...item,
    caption: typeof item.caption === 'string' ? item.caption : '',
    displayOrder: idx,
  }));
}

export default function MultiMediaEditor({
  mediaList,
  onChange,
  showPresetsWhenEmpty = false,
  selectedPresetUrl = PRESET_FOOD_PHOTOS[0].url,
  onSelectPresetUrl,
  presetCaption = '',
  onPresetCaptionChange,
  requireAtLeastOne = false,
  onUploadStateChange,
  onError,
  compact = false,
}: MultiMediaEditorProps) {
  const { t } = useTranslation();
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);

  const replaceInputRef = useRef<HTMLInputElement>(null);
  const addMoreInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (mediaList.length === 0) {
      setActiveMediaIndex(0);
    } else if (activeMediaIndex >= mediaList.length) {
      setActiveMediaIndex(mediaList.length - 1);
    }
  }, [mediaList.length, activeMediaIndex]);

  useEffect(() => {
    if (previewVideoRef.current && !previewVideoRef.current.paused) {
      previewVideoRef.current.pause();
    }
  }, [activeMediaIndex]);

  const setErrorMessage = (msg: string | null) => {
    setLocalError(msg);
    onError?.(msg);
  };

  const markImageFailed = (url: string) => {
    setFailedImages((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const uploadInChunks = async (files: File[]): Promise<MediaAttachment[]> => {
    const CHUNK_SIZE = 12;
    const uploadedAll: MediaAttachment[] = [];
    for (let i = 0; i < files.length; i += CHUNK_SIZE) {
      const slice = files.slice(i, i + CHUNK_SIZE);
      const res = await mediaService.uploadFiles(slice, (pct) => {
        const overall = Math.round(((i + (pct / 100) * slice.length) / files.length) * 100);
        setUploadProgress(Math.min(100, overall));
      });
      if (Array.isArray(res.data?.files)) {
        uploadedAll.push(...res.data.files);
      }
    }
    return uploadedAll;
  };

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
    replaceTargetId: string | null = null
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    setErrorMessage(null);
    setUploading(true);
    onUploadStateChange?.(true);
    setUploadProgress(0);

    try {
      const uploaded = await uploadInChunks(files);
      if (uploaded.length === 0) {
        setErrorMessage('No media files were uploaded. Please check file formats and try again.');
        return;
      }

      if (replaceTargetId) {
        const targetIdx = mediaList.findIndex((m) => m.id === replaceTargetId);
        if (targetIdx !== -1) {
          const prevItem = mediaList[targetIdx];
          const primaryReplacement: MediaAttachment = {
            ...uploaded[0],
            caption: prevItem.caption || '',
          };
          const extraReplacements: MediaAttachment[] = uploaded.slice(1).map((u) => ({
            ...u,
            caption: '',
          }));
          const copy = [...mediaList];
          copy.splice(targetIdx, 1, primaryReplacement, ...extraReplacements);
          onChange(stampDisplayOrder(copy));
          setActiveMediaIndex(targetIdx);
          return;
        }
      }

      const nextIndex = mediaList.length;
      const prepared = uploaded.map((u) => ({
        ...u,
        caption: typeof u.caption === 'string' ? u.caption : '',
      }));
      onChange(stampDisplayOrder([...mediaList, ...prepared]));
      setActiveMediaIndex(nextIndex);
    } catch (err: any) {
      setErrorMessage(
        err?.response?.data?.error ||
          'Media upload failed. Ensure JPG/PNG/WEBP (<=15MB) or MP4/WEBM/MOV (<=80MB).'
      );
    } finally {
      setUploading(false);
      onUploadStateChange?.(false);
      setReplacingId(null);
      e.target.value = '';
    }
  };

  const triggerReplaceForItem = (id: string) => {
    setReplacingId(id);
    replaceInputRef.current?.click();
  };

  const handleRemoveItem = (id: string) => {
    if (requireAtLeastOne && mediaList.length <= 1) {
      setErrorMessage('A post must keep at least one photo or video. Use Replace to swap this file.');
      return;
    }
    setErrorMessage(null);
    const idx = mediaList.findIndex((m) => m.id === id);
    const next = mediaList.filter((m) => m.id !== id);
    onChange(stampDisplayOrder(next));
    if (idx !== -1 && activeMediaIndex >= next.length) {
      setActiveMediaIndex(Math.max(0, next.length - 1));
    }
  };

  const handleMoveItem = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= mediaList.length) return;
    const copy = [...mediaList];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    onChange(stampDisplayOrder(copy));
    if (activeMediaIndex === index) {
      setActiveMediaIndex(targetIdx);
    } else if (activeMediaIndex === targetIdx) {
      setActiveMediaIndex(index);
    }
  };

  const handleDropOnItem = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const fromIdx = mediaList.findIndex((m) => m.id === draggedId);
    const toIdx = mediaList.findIndex((m) => m.id === targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const activeId = mediaList[activeMediaIndex]?.id;
    const copy = [...mediaList];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    const stamped = stampDisplayOrder(copy);
    onChange(stamped);
    if (activeId) {
      const nextActive = stamped.findIndex((m) => m.id === activeId);
      if (nextActive !== -1) setActiveMediaIndex(nextActive);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleCaptionChange = (id: string, caption: string) => {
    const next = mediaList.map((m) => (m.id === id ? { ...m, caption } : m));
    onChange(stampDisplayOrder(next));
  };

  const activeMedia = mediaList.length > 0 ? mediaList[activeMediaIndex] || mediaList[0] : null;
  const activePreset =
    PRESET_FOOD_PHOTOS.find((p) => p.url === selectedPresetUrl) || PRESET_FOOD_PHOTOS[0];

  return (
    <div className="space-y-4 min-w-0">
      {/* Hidden inputs for Replace and Add More */}
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
        onChange={(e) => handleFilesSelected(e, replacingId || activeMedia?.id || null)}
        className="hidden"
      />
      <input
        ref={addMoreInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
        multiple
        onChange={(e) => handleFilesSelected(e, null)}
        className="hidden"
      />

      {localError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-center justify-between gap-2">
          <span>{localError}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-red-500 hover:text-red-800 flex-shrink-0"
            aria-label="Dismiss media error"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Main Media Preview Stage */}
      {(activeMedia || showPresetsWhenEmpty) && (
        <div
          className={`relative w-full aspect-[16/10] ${
            compact ? 'max-h-[220px] sm:max-h-[260px]' : 'max-h-[250px] sm:max-h-[320px] lg:max-h-[360px]'
          } rounded-2xl overflow-hidden border border-gray-200 bg-stone-100`}
        >
          {activeMedia ? (
            activeMedia.mediaType === 'video' ? (
              <video
                ref={previewVideoRef}
                key={activeMedia.id}
                src={activeMedia.url}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full object-cover bg-black"
              />
            ) : failedImages[activeMedia.url] ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-gradient-to-br from-amber-50 via-stone-100 to-emerald-50">
                <div className="w-12 h-12 rounded-2xl bg-white/90 border border-gray-200 flex items-center justify-center text-gray-500 shadow-xs">
                  <ImageOff size={22} />
                </div>
                <p className="text-xs font-semibold text-gray-600">Preview could not be loaded</p>
                <button
                  type="button"
                  onClick={() => triggerReplaceForItem(activeMedia.id)}
                  className="text-xs font-bold text-[var(--color-brand-primary)] underline"
                >
                  Choose another photo
                </button>
              </div>
            ) : (
              <img
                src={activeMedia.url}
                alt={activeMedia.caption || `Media ${activeMediaIndex + 1}`}
                onError={() => markImageFailed(activeMedia.url)}
                className="w-full h-full object-cover"
              />
            )
          ) : failedImages[activePreset.url] ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-gradient-to-br from-amber-50 via-stone-100 to-emerald-50">
              <div className="w-12 h-12 rounded-2xl bg-white/90 border border-gray-200 flex items-center justify-center text-[var(--color-brand-primary)] shadow-xs">
                <UtensilsCrossed size={22} />
              </div>
              <p className="text-sm font-bold text-gray-800">{activePreset.label}</p>
              <p className="text-xs text-gray-500">
                Upload your own dish photos/videos or pick another cover below
              </p>
            </div>
          ) : (
            <img
              src={activePreset.url}
              alt={activePreset.label}
              onError={() => markImageFailed(activePreset.url)}
              className="w-full h-full object-cover"
            />
          )}

          {/* Top-Left Slide Badge */}
          <div className="absolute top-2.5 start-2.5 pointer-events-none">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-xs text-white text-[11px] font-bold tabular-nums">
              {activeMedia ? (
                <span>
                  {activeMedia.mediaType === 'video' ? 'Video' : 'Photo'} {activeMediaIndex + 1} /{' '}
                  {mediaList.length}
                </span>
              ) : (
                <span>Preset: {activePreset.label}</span>
              )}
            </span>
          </div>

          {/* Top-Right Replace / Remove Controls */}
          <div className="absolute top-2.5 end-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (activeMedia) {
                  triggerReplaceForItem(activeMedia.id);
                } else {
                  addMoreInputRef.current?.click();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-xs text-white text-[11px] font-bold transition min-h-[34px]"
              title={activeMedia ? 'Replace media' : 'Upload photo or video'}
            >
              <RefreshCw size={12} />
              <span>{activeMedia ? 'Replace' : 'Upload'}</span>
            </button>

            {activeMedia && (!requireAtLeastOne || mediaList.length > 1) && (
              <button
                type="button"
                onClick={() => handleRemoveItem(activeMedia.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-red-600/90 hover:bg-red-700 backdrop-blur-xs text-white text-[11px] font-bold transition min-h-[34px]"
                title="Remove media"
                aria-label="Remove active media"
              >
                <Trash2 size={12} />
                <span className="hidden sm:inline">Remove</span>
              </button>
            )}
          </div>

          {/* Preview Stage Prev / Next Chevrons */}
          {mediaList.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setActiveMediaIndex((idx) => (idx - 1 + mediaList.length) % mediaList.length)
                }
                aria-label="Previous media preview"
                className="absolute start-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center transition"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => setActiveMediaIndex((idx) => (idx + 1) % mediaList.length)}
                aria-label="Next media preview"
                className="absolute end-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center transition"
              >
                <ChevronRight size={16} />
              </button>
            </>
          )}
        </div>
      )}

      {/* Upload Progress Indicator */}
      {uploading && (
        <div className="space-y-1.5 bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--color-brand-primary)]">
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={14} className="animate-spin" />
              <span>{t('createPost.uploading', 'Uploading media...')}</span>
            </span>
            <span className="tabular-nums">{uploadProgress}%</span>
          </div>
          <div className="w-full h-2 bg-white rounded-full overflow-hidden border border-emerald-100">
            <div
              className="h-full bg-[var(--color-brand-primary)] transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Horizontal Thumbnail Strip + Ordered Media & Individual Caption Cards */}
      {mediaList.length > 0 ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-gray-800">
              Uploaded Media ({mediaList.length}) • Order &amp; Individual Captions
            </span>
            {!requireAtLeastOne && (
              <button
                type="button"
                onClick={() => {
                  onChange([]);
                  setActiveMediaIndex(0);
                }}
                className="text-[11px] font-semibold text-gray-500 hover:text-red-600 transition"
              >
                Remove all
              </button>
            )}
          </div>

          {/* Quick Horizontal Thumbnails */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {mediaList.map((m, idx) => {
              const isSelected = idx === activeMediaIndex;
              return (
                <div
                  key={m.id}
                  className={`relative w-16 h-16 flex-shrink-0 rounded-xl overflow-hidden border-2 transition ${
                    isSelected
                      ? 'border-[var(--color-brand-primary)] ring-2 ring-[var(--color-brand-primary)]/20'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveMediaIndex(idx)}
                    className="w-full h-full block bg-stone-900 focus:outline-none"
                    aria-label={`Select media ${idx + 1}`}
                  >
                    {m.mediaType === 'video' ? (
                      <div className="w-full h-full relative bg-stone-900 flex items-center justify-center text-white">
                        <video
                          src={m.url}
                          preload="metadata"
                          muted
                          className="w-full h-full object-cover opacity-75"
                        />
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className="w-6 h-6 rounded-full bg-black/70 flex items-center justify-center">
                            <Play size={11} className="fill-white text-white ms-0.5" />
                          </span>
                        </span>
                      </div>
                    ) : failedImages[m.url] ? (
                      <div className="w-full h-full bg-stone-100 flex items-center justify-center text-gray-400">
                        <ImageOff size={16} />
                      </div>
                    ) : (
                      <img
                        src={m.url}
                        alt={`Thumbnail ${idx + 1}`}
                        onError={() => markImageFailed(m.url)}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </button>
                  <span className="absolute bottom-1 start-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold tabular-nums pointer-events-none">
                    {idx + 1}
                  </span>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => addMoreInputRef.current?.click()}
              className="w-16 h-16 flex-shrink-0 rounded-xl border-2 border-dashed border-gray-300 hover:border-[var(--color-brand-primary)] bg-gray-50 hover:bg-emerald-50/40 text-gray-500 hover:text-[var(--color-brand-primary)] flex flex-col items-center justify-center gap-0.5 transition"
              aria-label="Add more photos or videos"
            >
              <Plus size={16} />
              <span className="text-[10px] font-bold">Add</span>
            </button>
          </div>

          {/* Individual Caption & Reorder Cards */}
          <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-0.5">
            {mediaList.map((item, idx) => {
              const isSelected = idx === activeMediaIndex;
              const isDragTarget = dragOverId === item.id && draggedId !== item.id;
              const labelPrefix = item.mediaType === 'video' ? 'Video' : 'Photo';

              return (
                <div
                  key={item.id}
                  draggable={mediaList.length > 1}
                  onDragStart={() => setDraggedId(item.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverId !== item.id) setDragOverId(item.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverId === item.id) setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnItem(item.id);
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  onClick={() => setActiveMediaIndex(idx)}
                  className={`rounded-2xl border p-2.5 sm:p-3 transition bg-gray-50/70 ${
                    isDragTarget
                      ? 'border-amber-500 bg-amber-50/50 ring-2 ring-amber-300/40'
                      : isSelected
                      ? 'border-[var(--color-brand-primary)] bg-emerald-50/30'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-start gap-2.5 sm:gap-3">
                    {/* Drag Grip + Position + Mini Thumbnail */}
                    <div className="flex items-center gap-1.5 flex-shrink-0 pt-0.5">
                      {mediaList.length > 1 && (
                        <span
                          className="hidden sm:flex text-gray-400 cursor-grab active:cursor-grabbing"
                          title="Drag to reorder"
                        >
                          <GripVertical size={15} />
                        </span>
                      )}
                      <div className="relative w-14 h-14 rounded-xl overflow-hidden border border-gray-200 bg-stone-900">
                        {item.mediaType === 'video' ? (
                          <div className="w-full h-full relative flex items-center justify-center text-white">
                            <video
                              src={item.url}
                              preload="metadata"
                              muted
                              className="w-full h-full object-cover opacity-80"
                            />
                            <span className="absolute inset-0 flex items-center justify-center">
                              <Play size={14} className="fill-white text-white" />
                            </span>
                          </div>
                        ) : (
                          <img
                            src={item.url}
                            alt={`${labelPrefix} ${idx + 1}`}
                            onError={() => markImageFailed(item.url)}
                            className="w-full h-full object-cover"
                          />
                        )}
                        <span className="absolute top-1 start-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold tabular-nums">
                          #{idx + 1}
                        </span>
                      </div>
                    </div>

                    {/* Caption Field + Controls */}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-gray-800">
                          <MessageSquareText size={12} className="text-[var(--color-brand-primary)]" />
                          <span>
                            {labelPrefix} {idx + 1} Caption
                          </span>
                          <span className="text-[10px] font-medium text-gray-400">(optional)</span>
                        </span>

                        {/* Reorder / Replace / Remove Buttons */}
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {mediaList.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleMoveItem(idx, -1)}
                                disabled={idx === 0}
                                aria-label={`Move ${labelPrefix} ${idx + 1} earlier`}
                                title="Move earlier"
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-35 text-gray-700 flex items-center justify-center transition"
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveItem(idx, 1)}
                                disabled={idx === mediaList.length - 1}
                                aria-label={`Move ${labelPrefix} ${idx + 1} later`}
                                title="Move later"
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-35 text-gray-700 flex items-center justify-center transition"
                              >
                                <ArrowDown size={13} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => triggerReplaceForItem(item.id)}
                            aria-label={`Replace ${labelPrefix} ${idx + 1}`}
                            title="Replace file"
                            className="w-8 h-8 rounded-lg border border-gray-200 bg-white hover:bg-emerald-50 hover:border-[var(--color-brand-primary)] text-gray-700 flex items-center justify-center transition"
                          >
                            <RefreshCw size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            disabled={requireAtLeastOne && mediaList.length <= 1}
                            aria-label={`Remove ${labelPrefix} ${idx + 1}`}
                            title={
                              requireAtLeastOne && mediaList.length <= 1
                                ? 'At least 1 media file is required'
                                : 'Remove item'
                            }
                            className="w-8 h-8 rounded-lg border border-gray-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-600 disabled:opacity-35 text-gray-600 flex items-center justify-center transition"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          maxLength={500}
                          value={item.caption || ''}
                          onFocus={() => setActiveMediaIndex(idx)}
                          onChange={(e) => handleCaptionChange(item.id, e.target.value)}
                          placeholder={`Describe ${labelPrefix.toLowerCase()} ${idx + 1} (e.g., ingredients, texture, moment)...`}
                          aria-label={`Caption for ${labelPrefix} ${idx + 1}`}
                          className="w-full px-3 py-2 pe-14 rounded-xl text-[14px] sm:text-xs bg-white border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] transition"
                        />
                        <div className="absolute end-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                          {(item.caption || '').length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleCaptionChange(item.id, '')}
                              aria-label={`Clear caption ${idx + 1}`}
                              className="p-0.5 rounded-full text-gray-400 hover:text-gray-700"
                            >
                              <X size={12} />
                            </button>
                          )}
                          <span className="text-[10px] text-gray-400 tabular-nums">
                            {(item.caption || '').length}/500
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : showPresetsWhenEmpty ? (
        <div className="space-y-3">
          {/* Optional caption for preset cover */}
          {onPresetCaptionChange && (
            <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3 space-y-1.5">
              <label
                htmlFor="preset-media-caption"
                className="flex items-center gap-1.5 text-[11px] font-extrabold text-gray-700"
              >
                <MessageSquareText size={12} className="text-[var(--color-brand-primary)]" />
                <span>Photo Caption (Optional)</span>
              </label>
              <input
                id="preset-media-caption"
                type="text"
                maxLength={500}
                value={presetCaption}
                onChange={(e) => onPresetCaptionChange(e.target.value)}
                placeholder="Add a caption for this cover photo..."
                className="w-full px-3 py-2 rounded-xl text-[14px] sm:text-xs bg-white border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] transition"
              />
            </div>
          )}

          {/* Horizontal Preset Food Cover Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-700">Preset Food Covers</span>
              <span className="text-[11px] text-gray-400">Or upload multiple photos/videos below</span>
            </div>
            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5 snap-x">
              {PRESET_FOOD_PHOTOS.map((sample) => {
                const isSelected = selectedPresetUrl === sample.url;
                return (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => onSelectPresetUrl?.(sample.url)}
                    className={`group relative w-28 sm:w-32 flex-shrink-0 snap-start rounded-xl overflow-hidden border-2 bg-white text-start transition ${
                      isSelected
                        ? 'border-[var(--color-brand-primary)] ring-2 ring-[var(--color-brand-primary)]/15'
                        : 'border-gray-200/80 hover:border-gray-300'
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full bg-stone-100 overflow-hidden">
                      {failedImages[sample.url] ? (
                        <div className="w-full h-full flex items-center justify-center text-gray-400 bg-stone-100">
                          <UtensilsCrossed size={18} />
                        </div>
                      ) : (
                        <img
                          src={sample.url}
                          alt={sample.label}
                          onError={() => markImageFailed(sample.url)}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      )}
                      {isSelected && (
                        <span className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-[var(--color-brand-primary)] text-white flex items-center justify-center shadow-xs">
                          <Check size={11} className="stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="px-2 py-1.5 bg-white">
                      <p
                        className={`text-[11px] truncate ${
                          isSelected
                            ? 'font-bold text-[var(--color-brand-primary)]'
                            : 'font-semibold text-gray-700'
                        }`}
                      >
                        {sample.label}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Photo & Video Multi-Upload Action Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-1">
        <label className="cursor-pointer group rounded-2xl border border-gray-200 hover:border-[var(--color-brand-primary)] bg-gray-50/70 hover:bg-emerald-50/35 p-3 sm:p-3.5 flex items-center gap-3 transition min-h-[56px]">
          <div className="w-10 h-10 rounded-xl bg-emerald-100/80 text-[var(--color-brand-primary)] flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
            <Camera size={19} />
          </div>
          <div className="min-w-0">
            <span className="block text-xs sm:text-sm font-bold text-gray-900 truncate">
              {t('createPost.uploadPhotos', 'Upload Photos')}
            </span>
            <span className="block text-[10px] sm:text-[11px] text-gray-500 truncate">
              Multi-select • Up to 15MB
            </span>
          </div>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={(e) => handleFilesSelected(e, null)}
            className="hidden"
          />
        </label>

        <label className="cursor-pointer group rounded-2xl border border-gray-200 hover:border-amber-500 bg-gray-50/70 hover:bg-amber-50/40 p-3 sm:p-3.5 flex items-center gap-3 transition min-h-[56px]">
          <div className="w-10 h-10 rounded-xl bg-amber-100/80 text-amber-700 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
            <Video size={19} />
          </div>
          <div className="min-w-0">
            <span className="block text-xs sm:text-sm font-bold text-gray-900 truncate">
              {t('createPost.uploadVideos', 'Upload Videos')}
            </span>
            <span className="block text-[10px] sm:text-[11px] text-gray-500 truncate">
              Multi-select • Up to 80MB
            </span>
          </div>
          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            multiple
            onChange={(e) => handleFilesSelected(e, null)}
            className="hidden"
          />
        </label>
      </div>
    </div>
  );
}
