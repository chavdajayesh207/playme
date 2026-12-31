import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAudioPlayer, useAudioTime } from './AudioPlayerContext';

export interface PodcastChapter {
  title: string;
  startSec: number;
  thumbnail?: string;
}

interface PodcastDetails {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  viewsLabel: string;
  likeCountLabel: string;
  publishDate: string;
  description: string;
  chapters: PodcastChapter[];
}

interface PodcastPlayerViewProps {
  onBack: () => void;
  onOpenQueue: () => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 1.75, 2, 0.75];

function formatPodcastTime(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${m}:${String(r).padStart(2, '0')}`;
}

function parseTsToSeconds(ts: string): number {
  const parts = ts.split(':').map((n) => Number(n));
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function formatPublishDate(iso: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return iso;
  }
}

const DescriptionWithTimestamps: React.FC<{
  text: string;
  onSeek: (sec: number) => void;
}> = ({ text, onSeek }) => {
  const parts = useMemo(() => {
    const re = /\b((?:\d{1,2}:)?\d{1,2}:\d{2})\b/g;
    const nodes: Array<{ type: 'text' | 'ts'; value: string; sec?: number }> = [];
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) {
        nodes.push({ type: 'text', value: text.slice(last, m.index) });
      }
      nodes.push({ type: 'ts', value: m[1], sec: parseTsToSeconds(m[1]) });
      last = m.index + m[0].length;
    }
    if (last < text.length) {
      nodes.push({ type: 'text', value: text.slice(last) });
    }
    return nodes;
  }, [text]);

  return (
    <p className="text-[12.5px] leading-relaxed text-white/75 whitespace-pre-wrap break-words">
      {parts.map((part, i) =>
        part.type === 'ts' && part.sec !== undefined ? (
          <button
            key={i}
            type="button"
            onClick={() => onSeek(part.sec!)}
            className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md bg-[#00f2ff]/12 hover:bg-[#00f2ff]/25 text-[#00f2ff] font-mono text-[11px] font-semibold transition-colors cursor-pointer"
          >
            {part.value}
          </button>
        ) : (
          <React.Fragment key={i}>{part.value}</React.Fragment>
        )
      )}
    </p>
  );
};

export const PodcastPlayerView: React.FC<PodcastPlayerViewProps> = ({
  onBack,
  onOpenQueue,
  onFullscreenChange,
}) => {
  const {
    currentTrack,
    isPlaying,
    togglePlay,
    seek,
    volume,
    toggleMute,
    playbackRate,
    setPlaybackRate,
    toggleFavorite,
    isFavorite,
    youtubeCaptionsEnabled,
    toggleYoutubeCaptions,
    setPlaceholderRect,
  } = useAudioPlayer();
  const { currentTime, duration } = useAudioTime();

  const [details, setDetails] = useState<PodcastDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [showAllChapters, setShowAllChapters] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [isTheaterFullscreen, setIsTheaterFullscreen] = useState(false);

  // Butter-smooth pointer drag-to-scrub + hover chapter preview (zero lag)
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [previewAnchor, setPreviewAnchor] = useState<{ left: number; width: number; top: number } | null>(null);
  const [videoOverlayRect, setVideoOverlayRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [seekFeedback, setSeekFeedback] = useState<string | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const trackBarRef = useRef<HTMLDivElement>(null);
  const videoSlotRef = useRef<HTMLDivElement>(null);
  const detailsScrollRef = useRef<HTMLDivElement>(null);
  const chapterCardRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const wheelCooldownRef = useRef(0);
  const videoId = currentTrack?.youtubeId || '';

  const flashFeedback = useCallback((label: string) => {
    setSeekFeedback(label);
    if (seekFeedbackTimerRef.current !== null) window.clearTimeout(seekFeedbackTimerRef.current);
    seekFeedbackTimerRef.current = window.setTimeout(() => setSeekFeedback(null), 550);
  }, []);

  const seekWithFeedback = useCallback((targetSec: number, label?: string) => {
    seek(targetSec);
    if (label) flashFeedback(label);
  }, [seek, flashFeedback]);

  // Enter / exit fullscreen cleanly (locks to landscape on mobile phones when supported!)
  const enterFullscreen = useCallback(() => {
    setIsTheaterFullscreen(true);
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile) {
      try {
        const el: any = document.documentElement;
        if (!document.fullscreenElement && typeof el.requestFullscreen === 'function') {
          el.requestFullscreen({ navigationUI: 'hide' })
            .then(() => {
              try {
                const orient: any = screen.orientation;
                orient?.lock?.('landscape')?.catch?.(() => {});
              } catch { /* ignore */ }
            })
            .catch(() => {});
        } else {
          try {
            const orient: any = screen.orientation;
            orient?.lock?.('landscape')?.catch?.(() => {});
          } catch { /* ignore */ }
        }
      } catch { /* ignore */ }
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    setIsTheaterFullscreen(false);
    try {
      const orient: any = screen.orientation;
      orient?.unlock?.();
    } catch { /* ignore */ }
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {});
      }
    } catch { /* ignore */ }
  }, []);

  // Keep state synced if user exits native OS fullscreen via swipe/back button
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isTheaterFullscreen && typeof window !== 'undefined' && window.innerWidth < 768) {
        try {
          const orient: any = screen.orientation;
          orient?.unlock?.();
        } catch { /* ignore */ }
        setIsTheaterFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isTheaterFullscreen]);

  // Notify parent so desktop bottom dock (`Chats | Contacts | Settings`) hides cleanly in fullscreen
  useEffect(() => {
    onFullscreenChange?.(isTheaterFullscreen);
  }, [isTheaterFullscreen, onFullscreenChange]);

  useEffect(() => {
    return () => {
      onFullscreenChange?.(false);
      if (seekFeedbackTimerRef.current !== null) window.clearTimeout(seekFeedbackTimerRef.current);
      if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current);
    };
  }, [onFullscreenChange]);

  // Global desktop wheel listener so scrolling UP anywhere enters fullscreen and scrolling DOWN exits
  useEffect(() => {
    const onWinWheel = (e: WheelEvent) => {
      if (typeof window === 'undefined' || window.innerWidth < 768) return;
      const now = Date.now();
      if (now < wheelCooldownRef.current) return;

      if (isTheaterFullscreen) {
        if (e.deltaY > 14) {
          wheelCooldownRef.current = now + 350;
          exitFullscreen();
        }
        return;
      }

      if (e.deltaY < -14) {
        const target = e.target as HTMLElement | null;
        const inScrollPanel = Boolean(target && detailsScrollRef.current?.contains(target));
        const panelAtTop = !detailsScrollRef.current || detailsScrollRef.current.scrollTop <= 2;
        if (!inScrollPanel || panelAtTop) {
          wheelCooldownRef.current = now + 350;
          enterFullscreen();
        }
      }
    };

    window.addEventListener('wheel', onWinWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWinWheel);
  }, [isTheaterFullscreen, enterFullscreen, exitFullscreen]);

  // Keyboard shortcuts on desktop/web: Space=play/pause, ArrowLeft/Right=-15s/+15s, F=fullscreen, Esc=exit
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typeof window === 'undefined' || window.innerWidth < 768) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) return;

      if (e.key === 'Escape' && isTheaterFullscreen) {
        exitFullscreen();
      } else if (e.key === 'f' || e.key === 'F') {
        if (isTheaterFullscreen) exitFullscreen();
        else enterFullscreen();
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
        flashFeedback(isPlaying ? 'Paused' : 'Playing');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekWithFeedback(Math.max(0, currentTime - 15), '-15s');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const maxDur = Math.max(duration || 0, details?.durationSec || 0, currentTrack?.duration || 0);
        seekWithFeedback(maxDur > 0 ? Math.min(maxDur, currentTime + 15) : currentTime + 15, '+15s');
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isTheaterFullscreen, enterFullscreen, exitFullscreen, isPlaying, togglePlay, currentTime, duration, details?.durationSec, currentTrack?.duration, flashFeedback, seekWithFeedback]);

  // Lock the YouTube iframe cleanly inside the stationary 16:9 slot (never scrolls -> ZERO lag!)
  useEffect(() => {
    const el = videoSlotRef.current;
    if (!el) return;

    const updateRect = () => {
      if (!videoSlotRef.current) return;
      const rect = videoSlotRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setPlaceholderRect(rect);
        setVideoOverlayRect({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
      }
    };

    updateRect();
    const raf = requestAnimationFrame(updateRect);
    const t = window.setTimeout(updateRect, 40);
    const ro = new ResizeObserver(updateRect);
    ro.observe(el);
    window.addEventListener('resize', updateRect);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
      ro.disconnect();
      window.removeEventListener('resize', updateRect);
      setPlaceholderRect(null);
      setVideoOverlayRect(null);
    };
  }, [setPlaceholderRect, videoId, isTheaterFullscreen]);

  // Fetch real YouTube chapters + views/likes (cached 24h on server)
  useEffect(() => {
    if (!videoId) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setLoadingDetails(true);
    setShowAllChapters(false);
    setDescExpanded(false);

    fetch(`/api/podcasts/details?videoId=${encodeURIComponent(videoId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PodcastDetails | null) => {
        if (!cancelled && d) setDetails(d);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });

    return () => {
      cancelled = true;
    };
  }, [videoId]);

  const effectiveDuration = Math.max(duration || 0, details?.durationSec || 0, currentTrack?.duration || 0);
  const chapters = details?.chapters || [];
  const displayTime = isDragging ? dragRatio * effectiveDuration : currentTime;
  const progressRatio = effectiveDuration > 0 ? Math.min(1, Math.max(0, displayTime / effectiveDuration)) : 0;

  const activeChapterIndex = useMemo(() => {
    if (chapters.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < chapters.length; i++) {
      if (displayTime >= chapters[i].startSec) idx = i;
      else break;
    }
    return idx;
  }, [chapters, displayTime]);

  const activeChapter = activeChapterIndex >= 0 ? chapters[activeChapterIndex] : null;

  // Auto-scroll horizontal Chapters strip so the active chapter card follows forward/backward seeks
  useEffect(() => {
    if (showAllChapters || isTheaterFullscreen || activeChapterIndex < 0) return;
    const el = chapterCardRefs.current[activeChapterIndex];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeChapterIndex, showAllChapters, isTheaterFullscreen]);

  // Preview chapter/time while hovering or scrubbing the timeline bar
  const previewRatio = isDragging ? dragRatio : hoverRatio;
  const previewTime = previewRatio !== null && effectiveDuration > 0 ? previewRatio * effectiveDuration : null;
  const previewChapter = useMemo(() => {
    if (previewTime === null || chapters.length === 0) return null;
    let found = chapters[0];
    for (let i = 0; i < chapters.length; i++) {
      if (previewTime >= chapters[i].startSec) found = chapters[i];
      else break;
    }
    return found;
  }, [previewTime, chapters]);

  const handleVideoOverlayClick = () => {
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      if (isTheaterFullscreen) exitFullscreen();
      else enterFullscreen();
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      togglePlay();
      flashFeedback(isPlaying ? 'Paused' : 'Playing');
    }, 220);
  };

  const handleVideoOverlayWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (now < wheelCooldownRef.current) return;
    if (isTheaterFullscreen && e.deltaY > 14) {
      wheelCooldownRef.current = now + 350;
      exitFullscreen();
    } else if (!isTheaterFullscreen && e.deltaY < -14) {
      wheelCooldownRef.current = now + 350;
      enterFullscreen();
    }
  };

  const segments = useMemo(() => {
    if (effectiveDuration <= 0 || chapters.length < 2) {
      return [{ start: 0, end: effectiveDuration || 1, pctWidth: 100 }];
    }
    const list: Array<{ start: number; end: number; pctWidth: number }> = [];
    for (let i = 0; i < chapters.length; i++) {
      const start = i === 0 ? 0 : Math.min(effectiveDuration, Math.max(0, chapters[i].startSec));
      const end = i < chapters.length - 1 ? Math.min(effectiveDuration, chapters[i + 1].startSec) : effectiveDuration;
      if (end <= start) continue;
      list.push({ start, end, pctWidth: ((end - start) / effectiveDuration) * 100 });
    }
    return list.length > 0 ? list : [{ start: 0, end: effectiveDuration, pctWidth: 100 }];
  }, [chapters, effectiveDuration]);

  const calcRatioFromBar = useCallback((el: HTMLDivElement | null, clientX: number) => {
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  const updatePreviewAnchor = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPreviewAnchor({ left: rect.left, width: rect.width, top: rect.top });
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (effectiveDuration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    updatePreviewAnchor(e.currentTarget);
    setIsDragging(true);
    setDragRatio(calcRatioFromBar(e.currentTarget, e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updatePreviewAnchor(e.currentTarget);
    setDragRatio(calcRatioFromBar(e.currentTarget, e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const r = calcRatioFromBar(e.currentTarget, e.clientX);
    setIsDragging(false);
    setHoverRatio(null);
    setPreviewAnchor(null);
    setDragRatio(r);
    if (effectiveDuration > 0) seek(r * effectiveDuration);
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    setPlaybackRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
  };

  const handlePrevChapter = () => {
    if (chapters.length === 0) return;
    if (activeChapter && currentTime - activeChapter.startSec > 4) {
      seek(activeChapter.startSec);
    } else if (activeChapterIndex > 0) {
      seek(chapters[activeChapterIndex - 1].startSec);
    } else {
      seek(0);
    }
  };

  const handleNextChapter = () => {
    if (chapters.length === 0 || activeChapterIndex < 0) return;
    if (activeChapterIndex < chapters.length - 1) {
      seek(chapters[activeChapterIndex + 1].startSec);
    }
  };

  const liked = currentTrack ? isFavorite(currentTrack.id) : false;
  if (!currentTrack) return null;

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden pointer-events-auto"
    >
      {/* Fullscreen Theater backdrop portaled to body (z-[45], BELOW video iframe z-[50]!) */}
      {isTheaterFullscreen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[45] bg-black pointer-events-auto" />,
        document.body
      )}

      <div className="max-w-4xl mx-auto w-full h-full flex flex-col px-0 md:px-4">
        {/* Compact Stationary Header */}
        <div className={`shrink-0 flex items-center justify-between gap-2 px-3 md:px-1 py-1.5 ${isTheaterFullscreen ? 'hidden' : ''}`}>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white/90 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>

          <div className="min-w-0 flex-1 text-center px-1">
            <p className="text-[12.5px] font-bold text-white truncate leading-tight">
              {details?.title || currentTrack.title}
            </p>
            <p className="text-[10.5px] text-pink-300/85 truncate leading-tight">
              {details?.channel || currentTrack.artist}
              {details?.viewsLabel ? ` · ${details.viewsLabel} views` : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleFavorite(currentTrack.id, currentTrack)}
              className={`md:hidden w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                liked
                  ? 'bg-pink-500/20 border-pink-400/40 text-pink-300'
                  : 'bg-white/[0.06] border-white/10 text-white/80'
              }`}
              title={liked ? 'Remove from favorites' : 'Save episode'}
              aria-label={liked ? 'Remove from favorites' : 'Save episode'}
            >
              <Heart size={14} className={liked ? 'fill-current' : ''} />
            </button>
            <button
              type="button"
              onClick={onOpenQueue}
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-white/80 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Open queue"
              aria-label="Open queue"
            >
              <ListMusic size={15} />
            </button>
          </div>
        </div>

        {/* Stationary 16:9 Video Slot — edge-to-edge fullscreen in Theater/Landscape mode */}
        <div
          className={
            isTheaterFullscreen
              ? 'fixed inset-0 z-[46] flex items-center justify-center bg-black'
              : 'shrink-0 w-full flex justify-center bg-black md:bg-transparent'
          }
        >
          <div
            ref={videoSlotRef}
            className={
              isTheaterFullscreen
                ? 'w-full h-full bg-black'
                : 'w-full md:w-auto md:h-[min(42dvh,380px)] aspect-video bg-black md:rounded-2xl overflow-hidden shadow-[0_12px_36px_rgba(0,0,0,0.65)]'
            }
          />
        </div>

        {/* Desktop transparent overlay directly above YouTube iframe (z-[55], portaled so zero stacking trap!) */}
        {videoOverlayRect && typeof document !== 'undefined' && createPortal(
          <div
            onClick={handleVideoOverlayClick}
            onWheel={handleVideoOverlayWheel}
            style={{
              top: `${videoOverlayRect.top}px`,
              left: `${videoOverlayRect.left}px`,
              width: `${videoOverlayRect.width}px`,
              height: `${videoOverlayRect.height}px`,
              borderRadius: isTheaterFullscreen ? '0px' : '16px',
            }}
            className="hidden md:flex fixed z-[55] items-center justify-center cursor-pointer select-none"
            title="Click to play/pause · Double-click or scroll up/down for fullscreen"
          >
            {seekFeedback && (
              <div className="px-4 py-2 rounded-full bg-black/75 border border-white/15 backdrop-blur-md text-white text-sm font-bold shadow-2xl pointer-events-none">
                {seekFeedback}
              </div>
            )}
          </div>,
          document.body
        )}

        {/* Portaled hover / scrub chapter preview tooltip — ALWAYS above video iframe (z-[130])! */}
        {previewRatio !== null && previewTime !== null && previewAnchor && typeof document !== 'undefined' && createPortal(
          <div
            className="pointer-events-none fixed z-[130] -translate-x-1/2 -translate-y-full"
            style={{
              left: `${Math.min(
                window.innerWidth - 92,
                Math.max(92, previewAnchor.left + previewRatio * previewAnchor.width)
              )}px`,
              top: `${Math.max(12, previewAnchor.top - 10)}px`,
            }}
          >
            <div className="bg-[#120e1e]/96 border border-white/18 rounded-xl p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.85)] backdrop-blur-md w-40">
              {previewChapter?.thumbnail && (
                <img
                  src={previewChapter.thumbnail}
                  alt=""
                  className="w-full aspect-video object-cover rounded-lg mb-1 bg-black/50"
                />
              )}
              <p className="text-[11px] font-mono font-bold text-[#00f2ff] text-center tabular-nums">
                {formatPodcastTime(previewTime)}
              </p>
              {previewChapter?.title && (
                <p className="text-[10.5px] font-semibold text-white/95 text-center truncate px-0.5">
                  {previewChapter.title}
                </p>
              )}
            </div>
          </div>,
          document.body
        )}

        {/* Fullscreen Floating Bottom Controls (no top bar for clean unobstructed video; no outer box border on mobile!) */}
        {isTheaterFullscreen && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed inset-x-0 bottom-0 md:bottom-4 z-[110] flex justify-center pointer-events-none pb-[max(0.5rem,env(safe-area-inset-bottom))] md:pb-0 pt-5 md:pt-0 bg-gradient-to-t from-black/80 via-black/42 to-transparent md:bg-none"
            style={{
              paddingLeft: 'max(0.65rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.65rem, env(safe-area-inset-right))',
            }}
          >
            <div className="pointer-events-auto w-full max-w-5xl rounded-none md:rounded-2xl bg-transparent md:bg-[#0e0a18]/52 md:backdrop-blur-xl border-0 md:border md:border-white/18 md:shadow-[0_14px_44px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12)] px-1 md:px-4 py-1.5 md:py-2 flex items-center gap-1.5 md:gap-3">
              {chapters.length > 1 && (
                <button
                  type="button"
                  onClick={handlePrevChapter}
                  className="hidden sm:flex w-8 h-8 rounded-full bg-white/[0.1] hover:bg-white/[0.2] border border-white/10 text-white/90 items-center justify-center shrink-0 cursor-pointer transition-colors"
                  title="Previous chapter"
                >
                  <SkipBack size={14} />
                </button>
              )}
              <button
                type="button"
                onClick={() => seekWithFeedback(Math.max(0, currentTime - 15), '-15s')}
                className="h-8 md:h-9 px-2 md:px-2.5 rounded-full bg-white/[0.1] hover:bg-white/[0.2] border border-white/10 text-white text-[11px] md:text-xs font-bold flex items-center gap-0.5 md:gap-1 shrink-0 cursor-pointer transition-colors"
                title="Rewind 15s"
              >
                <RotateCcw size={13} className="md:w-3.5 md:h-3.5" />
                <span>15</span>
              </button>
              <button
                type="button"
                onClick={togglePlay}
                className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-gradient-to-br from-pink-500 to-purple-600 hover:brightness-110 text-white flex items-center justify-center shadow-[0_0_20px_rgba(236,72,153,0.45)] shrink-0 cursor-pointer active:scale-95 transition-all"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => seekWithFeedback(effectiveDuration > 0 ? Math.min(effectiveDuration, currentTime + 15) : currentTime + 15, '+15s')}
                className="h-8 md:h-9 px-2 md:px-2.5 rounded-full bg-white/[0.1] hover:bg-white/[0.2] border border-white/10 text-white text-[11px] md:text-xs font-bold flex items-center gap-0.5 md:gap-1 shrink-0 cursor-pointer transition-colors"
                title="Forward 15s"
              >
                <span>15</span>
                <RotateCw size={13} className="md:w-3.5 md:h-3.5" />
              </button>
              {chapters.length > 1 && (
                <button
                  type="button"
                  onClick={handleNextChapter}
                  disabled={activeChapterIndex >= chapters.length - 1}
                  className="hidden sm:flex w-8 h-8 rounded-full bg-white/[0.1] hover:bg-white/[0.2] border border-white/10 disabled:opacity-35 text-white/90 items-center justify-center shrink-0 cursor-pointer transition-colors"
                  title="Next chapter"
                >
                  <SkipForward size={14} />
                </button>
              )}

            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-white/70">
                <span className="truncate font-sans font-semibold text-white/90">
                  {activeChapter ? `${formatPodcastTime(activeChapter.startSec)} · ${activeChapter.title}` : (details?.title || currentTrack.title)}
                </span>
                <span className="shrink-0">
                  {formatPodcastTime(displayTime)} / {effectiveDuration > 0 ? formatPodcastTime(effectiveDuration) : '--:--'}
                </span>
              </div>
              <div
                ref={trackBarRef}
                onPointerDown={handlePointerDown}
                onPointerMove={(e) => {
                  updatePreviewAnchor(e.currentTarget);
                  setHoverRatio(calcRatioFromBar(e.currentTarget, e.clientX));
                  handlePointerMove(e);
                }}
                onPointerLeave={() => { if (!isDragging) { setHoverRatio(null); setPreviewAnchor(null); } }}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative h-5 flex items-center cursor-pointer touch-none select-none"
              >
                <div className="relative w-full h-1.5 rounded-full flex items-center">
                  {segments.map((seg, i) => {
                    const segLen = Math.max(0.001, seg.end - seg.start);
                    const filledRatio = displayTime <= seg.start ? 0 : displayTime >= seg.end ? 1 : (displayTime - seg.start) / segLen;
                    return (
                      <div
                        key={`fs-${seg.start}-${i}`}
                        style={{ width: `${seg.pctWidth}%` }}
                        className={`relative h-full bg-white/20 overflow-hidden first:rounded-l-full last:rounded-r-full ${
                          segments.length > 1 ? 'mr-[2px] last:mr-0' : ''
                        }`}
                      >
                        <div className="h-full bg-gradient-to-r from-pink-500 to-purple-400" style={{ width: `${filledRatio * 100}%` }} />
                      </div>
                    );
                  })}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-pink-500 pointer-events-none"
                    style={{ left: `${progressRatio * 100}%` }}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCycleSpeed}
              className="h-8 px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white/85 font-mono text-[11px] font-bold shrink-0 cursor-pointer"
              title="Playback speed"
            >
              {playbackRate}x
            </button>
            <button
              type="button"
              onClick={toggleYoutubeCaptions}
              className={`hidden sm:flex h-8 px-2.5 rounded-full border items-center gap-1 text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                youtubeCaptionsEnabled
                  ? 'bg-pink-500/20 border-pink-400/40 text-pink-300'
                  : 'bg-white/[0.08] border-white/10 text-white/80 hover:bg-white/[0.15]'
              }`}
              title={youtubeCaptionsEnabled ? 'Turn captions off' : 'Turn captions on'}
            >
              <Subtitles size={14} />
              <span className="hidden md:inline">CC</span>
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white/85 flex items-center justify-center shrink-0 cursor-pointer"
              title={volume === 0 ? 'Unmute' : 'Mute'}
            >
              {volume === 0 ? <VolumeX size={15} className="text-pink-400" /> : <Volume2 size={15} />}
            </button>
            <button
              type="button"
              onClick={exitFullscreen}
              className="h-8 px-2.5 md:px-3 rounded-full bg-white/[0.16] hover:bg-white/[0.26] border border-white/15 text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              title="Exit fullscreen (or scroll down / Esc)"
            >
              <Minimize2 size={14} />
              <span className="hidden sm:inline">Exit</span>
            </button>
            </div>
          </div>,
          document.body
        )}

        {/* Stationary YouTube-Style Segmented Scrubber + Controls */}
        <div className={`shrink-0 px-3.5 md:px-1 pt-2.5 pb-2 space-y-2 ${isTheaterFullscreen ? 'hidden' : ''}`}>
          {/* Active Chapter Label */}
          {activeChapter && (
            <button
              type="button"
              onClick={() => setShowAllChapters((v) => !v)}
              className="w-full flex items-center gap-2 text-left group cursor-pointer"
            >
              <span className="px-2 py-0.5 rounded-md bg-[#00f2ff]/15 text-[#00f2ff] font-mono text-[10.5px] font-bold tabular-nums shrink-0">
                {formatPodcastTime(activeChapter.startSec)}
              </span>
              <span className="text-[12px] font-semibold text-white/90 group-hover:text-white truncate flex-1">
                {activeChapter.title}
              </span>
              <span className="text-[10.5px] font-semibold text-white/45 group-hover:text-white shrink-0 flex items-center gap-0.5">
                {chapters.length} ch
                <ChevronRight size={13} />
              </span>
            </button>
          )}

          {/* Scrubbable Segmented Chapter Bar */}
          <div
            ref={trackBarRef}
            onPointerDown={handlePointerDown}
            onPointerMove={(e) => {
              updatePreviewAnchor(e.currentTarget);
              setHoverRatio(calcRatioFromBar(e.currentTarget, e.clientX));
              handlePointerMove(e);
            }}
            onPointerLeave={() => { if (!isDragging) { setHoverRatio(null); setPreviewAnchor(null); } }}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative h-6 flex items-center cursor-pointer touch-none select-none group"
            role="slider"
            aria-label="Podcast timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(displayTime)}
          >
            <div className="relative w-full h-1.5 group-hover:h-2 transition-all rounded-full flex items-center">
              {segments.map((seg, i) => {
                const segLen = Math.max(0.001, seg.end - seg.start);
                const filledRatio =
                  displayTime <= seg.start
                    ? 0
                    : displayTime >= seg.end
                    ? 1
                    : (displayTime - seg.start) / segLen;
                return (
                  <div
                    key={`${seg.start}-${i}`}
                    style={{ width: `${seg.pctWidth}%` }}
                    className={`relative h-full bg-white/20 overflow-hidden first:rounded-l-full last:rounded-r-full ${
                      segments.length > 1 ? 'mr-[2px] last:mr-0' : ''
                    }`}
                  >
                    <div
                      className="h-full bg-gradient-to-r from-pink-500 to-purple-400"
                      style={{ width: `${filledRatio * 100}%` }}
                    />
                  </div>
                );
              })}

              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white shadow-[0_0_10px_rgba(236,72,153,0.85)] border-2 border-pink-500 pointer-events-none ${
                  isDragging ? 'w-4 h-4 scale-110' : 'w-3.5 h-3.5'
                }`}
                style={{ left: `${progressRatio * 100}%` }}
              />
            </div>
          </div>

          {/* Elapsed / Total Time */}
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/60 px-0.5 -mt-1">
            <span className={isDragging ? 'text-white font-bold' : ''}>{formatPodcastTime(displayTime)}</span>
            <span>{effectiveDuration > 0 ? formatPodcastTime(effectiveDuration) : '--:--'}</span>
          </div>

          {/* Unified Single-Line Control Row on BOTH Mobile and Desktop */}
          <div className="flex items-center justify-between gap-1 md:gap-3 pt-0.5 flex-nowrap">
            {/* Left Pills (ultra-compact on mobile, labeled on desktop) */}
            <div className="flex items-center gap-1 md:gap-1.5 shrink-0 md:flex-1">
              <button
                type="button"
                onClick={handleCycleSpeed}
                className={`h-8 px-2 md:px-2.5 rounded-full text-[10.5px] md:text-[11px] font-bold font-mono border transition-colors cursor-pointer shrink-0 ${
                  playbackRate !== 1
                    ? 'bg-[#00f2ff]/15 border-[#00f2ff]/40 text-[#00f2ff]'
                    : 'bg-white/[0.06] border-white/10 text-white/80 hover:bg-white/[0.12]'
                }`}
                title="Playback speed"
              >
                {playbackRate}x
              </button>
              <button
                type="button"
                onClick={toggleYoutubeCaptions}
                className={`h-8 px-2 md:px-2.5 rounded-full text-[11px] font-bold border flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                  youtubeCaptionsEnabled
                    ? 'bg-pink-500/20 border-pink-400/40 text-pink-300'
                    : 'bg-white/[0.06] border-white/10 text-white/75 hover:bg-white/[0.12]'
                }`}
                title={youtubeCaptionsEnabled ? 'Turn captions off' : 'Turn captions on'}
              >
                <Subtitles size={13} />
                <span className="hidden md:inline">CC</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="hidden md:flex h-8 px-2.5 rounded-full text-[11px] font-semibold bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white/80 items-center gap-1 transition-colors cursor-pointer shrink-0"
                title={volume === 0 ? 'Unmute' : 'Mute'}
              >
                {volume === 0 ? <VolumeX size={13} className="text-pink-400" /> : <Volume2 size={13} />}
                <span>{volume === 0 ? 'Muted' : 'Sound'}</span>
              </button>
            </div>

            {/* Center Transport Controls */}
            <div className="flex items-center justify-center gap-1 md:gap-2 shrink-0">
              {chapters.length > 1 && (
                <button
                  type="button"
                  onClick={handlePrevChapter}
                  className="w-8 h-8 md:w-9 md:h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-white/80 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  title="Previous chapter"
                >
                  <SkipBack size={14} className="md:w-4 md:h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => seekWithFeedback(Math.max(0, currentTime - 15), '-15s')}
                className="h-8 md:h-9 px-2 md:px-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.15] text-white/90 flex items-center gap-0.5 md:gap-1 text-[10px] md:text-[11px] font-bold active:scale-95 transition-all cursor-pointer"
                title="Rewind 15s"
              >
                <RotateCcw size={12} className="md:w-3.5 md:h-3.5" />
                <span>15</span>
              </button>

              <button
                type="button"
                onClick={togglePlay}
                className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-gradient-to-br from-pink-500 to-purple-600 hover:brightness-110 text-white flex items-center justify-center shadow-[0_0_20px_rgba(236,72,153,0.45)] active:scale-95 transition-all cursor-pointer shrink-0"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={18} fill="currentColor" className="md:w-[21px] md:h-[21px]" /> : <Play size={18} fill="currentColor" className="ml-0.5 md:w-[21px] md:h-[21px]" />}
              </button>

              <button
                type="button"
                onClick={() => seekWithFeedback(effectiveDuration > 0 ? Math.min(effectiveDuration, currentTime + 15) : currentTime + 15, '+15s')}
                className="h-8 md:h-9 px-2 md:px-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.15] text-white/90 flex items-center gap-0.5 md:gap-1 text-[10px] md:text-[11px] font-bold active:scale-95 transition-all cursor-pointer"
                title="Forward 15s"
              >
                <span>15</span>
                <RotateCw size={12} className="md:w-3.5 md:h-3.5" />
              </button>

              {chapters.length > 1 && (
                <button
                  type="button"
                  onClick={handleNextChapter}
                  disabled={activeChapterIndex >= chapters.length - 1}
                  className="w-8 h-8 md:w-9 md:h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] disabled:opacity-35 text-white/80 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  title="Next chapter"
                >
                  <SkipForward size={14} className="md:w-4 md:h-4" />
                </button>
              )}
            </div>

            {/* Right Pills (Mute + Full on mobile; Save + Full on desktop) */}
            <div className="flex items-center justify-end gap-1 md:gap-1.5 shrink-0 md:flex-1">
              <button
                type="button"
                onClick={toggleMute}
                className="md:hidden w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 text-white/80 flex items-center justify-center cursor-pointer"
                title={volume === 0 ? 'Unmute' : 'Mute'}
                aria-label={volume === 0 ? 'Unmute' : 'Mute'}
              >
                {volume === 0 ? <VolumeX size={13} className="text-pink-400" /> : <Volume2 size={13} />}
              </button>
              <button
                type="button"
                onClick={() => toggleFavorite(currentTrack.id, currentTrack)}
                className={`hidden md:flex h-8 px-3 rounded-full text-[11px] font-semibold border items-center gap-1 transition-colors cursor-pointer ${
                  liked
                    ? 'bg-pink-500/20 border-pink-400/40 text-pink-300'
                    : 'bg-white/[0.06] border-white/10 text-white/80 hover:bg-white/[0.12]'
                }`}
              >
                <Heart size={12} className={liked ? 'fill-current' : ''} />
                <span>{liked ? 'Saved' : 'Save'}</span>
              </button>
              <button
                type="button"
                onClick={enterFullscreen}
                className="h-8 w-8 md:w-auto md:px-3 rounded-full text-[11px] font-semibold bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white/85 flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
                title="Fullscreen (landscape on mobile / scroll up on desktop)"
              >
                <Maximize2 size={13} className="md:w-3 md:h-3" />
                <span className="hidden md:inline">Full</span>
              </button>
            </div>
          </div>
        </div>

        {/* Independently Scrollable Info + Chapters Panel (stationary video above -> ZERO lag, generous clearance above bottom nav!) */}
        <div
          ref={detailsScrollRef}
          className={`flex-1 min-h-0 overflow-y-auto px-3.5 md:px-1 pt-1 pb-24 md:pb-24 space-y-3 ${isTheaterFullscreen ? 'hidden' : ''}`}
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {/* Episode Info, Likes / Views / Published & Collapsible Description Card */}
          <section className="rounded-2xl bg-[#110d1b]/95 border border-white/10 p-4 space-y-3">
            <div>
              <h2 className="text-[15.5px] md:text-[17px] font-extrabold text-white leading-snug">
                {details?.title || currentTrack.title}
              </h2>
              <p className="text-[12.5px] font-semibold text-pink-300/90 mt-1">
                {details?.channel || currentTrack.artist}
              </p>
            </div>

            {(details?.viewsLabel || details?.likeCountLabel || details?.publishDate) && (
              <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-white/[0.07] text-center">
                <div>
                  <p className="text-sm font-black text-white">{details.likeCountLabel || '—'}</p>
                  <p className="text-[10px] uppercase tracking-wider text-white/45 mt-0.5">Likes</p>
                </div>
                <div>
                  <p className="text-sm font-black text-white">{details.viewsLabel || '—'}</p>
                  <p className="text-[10px] uppercase tracking-wider text-white/45 mt-0.5">Views</p>
                </div>
                <div>
                  <p className="text-xs font-bold text-white leading-5 truncate">
                    {formatPublishDate(details.publishDate) || '—'}
                  </p>
                  <p className="text-[10px] uppercase tracking-wider text-white/45 mt-0.5">Published</p>
                </div>
              </div>
            )}

            {loadingDetails && !details ? (
              <div className="flex items-center gap-2 text-xs text-white/45 py-1.5">
                <Loader2 size={14} className="animate-spin text-pink-400" />
                <span>Loading details & chapters...</span>
              </div>
            ) : details?.description ? (
              <div className="rounded-xl bg-white/[0.035] border border-white/[0.06] p-3">
                <div className={!descExpanded ? 'max-h-24 overflow-hidden relative' : ''}>
                  <DescriptionWithTimestamps
                    text={details.description}
                    onSeek={(sec) => {
                      seek(sec);
                      if (!isPlaying) togglePlay();
                    }}
                  />
                  {!descExpanded && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-[#161123] to-transparent" />
                  )}
                </div>
                {details.description.length > 160 && (
                  <button
                    type="button"
                    onClick={() => setDescExpanded((v) => !v)}
                    className="mt-2 text-[11.5px] font-bold text-[#00f2ff] hover:text-cyan-200 flex items-center gap-0.5 cursor-pointer"
                  >
                    {descExpanded ? (
                      <>Show less <ChevronUp size={13} /></>
                    ) : (
                      <>More <ChevronDown size={13} /></>
                    )}
                  </button>
                )}
              </div>
            ) : null}
          </section>

          {chapters.length > 0 ? (
            <section className="rounded-2xl bg-[#110d1b]/90 border border-white/10 p-3 space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-[13px] font-extrabold text-white">Chapters</h3>
                  <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] text-[10px] font-mono text-white/60">
                    {chapters.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllChapters((v) => !v)}
                  className="text-[11px] font-bold text-[#00f2ff] hover:text-cyan-200 flex items-center gap-0.5 cursor-pointer"
                >
                  {showAllChapters ? (
                    <>Compact <ChevronUp size={13} /></>
                  ) : (
                    <>See all <ChevronRight size={13} /></>
                  )}
                </button>
              </div>

              {showAllChapters ? (
                <div className="space-y-1.5">
                  {chapters.map((ch, idx) => {
                    const active = idx === activeChapterIndex;
                    return (
                      <button
                        key={`${ch.startSec}-${idx}`}
                        ref={(el) => { chapterCardRefs.current[idx] = el; }}
                        type="button"
                        onClick={() => {
                          seekWithFeedback(ch.startSec, formatPodcastTime(ch.startSec));
                          if (!isPlaying) togglePlay();
                        }}
                        className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-pink-500/15 border-pink-400/45'
                            : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.05]'
                        }`}
                      >
                        {ch.thumbnail ? (
                          <img
                            src={ch.thumbnail}
                            alt=""
                            className="w-14 h-9 rounded-lg object-cover shrink-0 bg-black/40"
                          />
                        ) : (
                          <span className="w-12 h-8 rounded-lg bg-white/[0.06] flex items-center justify-center text-[10px] font-mono text-white/40 shrink-0">
                            #{idx + 1}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className={`text-[12px] font-semibold truncate ${active ? 'text-pink-200' : 'text-white/90'}`}>
                            {ch.title}
                          </p>
                          <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold tabular-nums ${
                            active ? 'bg-pink-500/25 text-pink-200' : 'bg-[#00f2ff]/12 text-[#00f2ff]'
                          }`}>
                            {formatPodcastTime(ch.startSec)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div
                  className="flex gap-2.5 overflow-x-auto pb-0.5 snap-x snap-mandatory"
                  style={{ scrollbarWidth: 'none' }}
                >
                  {chapters.map((ch, idx) => {
                    const active = idx === activeChapterIndex;
                    return (
                      <button
                        key={`${ch.startSec}-${idx}`}
                        ref={(el) => { chapterCardRefs.current[idx] = el; }}
                        type="button"
                        onClick={() => {
                          seekWithFeedback(ch.startSec, formatPodcastTime(ch.startSec));
                          if (!isPlaying) togglePlay();
                        }}
                        className={`w-32 sm:w-36 shrink-0 snap-start rounded-xl p-1.5 border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-pink-500/15 border-pink-400/50'
                            : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.07]'
                        }`}
                      >
                        <div className="relative aspect-video rounded-lg overflow-hidden bg-black/50 mb-1">
                          <img
                            src={ch.thumbnail || currentTrack.coverUrl}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                          <span className={`absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold tabular-nums ${
                            active ? 'bg-pink-500 text-white' : 'bg-black/80 text-white/95'
                          }`}>
                            {formatPodcastTime(ch.startSec)}
                          </span>
                        </div>
                        <p className={`text-[11px] font-semibold line-clamp-2 leading-tight ${
                          active ? 'text-pink-200' : 'text-white/90'
                        }`}>
                          {ch.title}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
};
