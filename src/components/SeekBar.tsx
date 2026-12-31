import React, { useRef, useState } from 'react';

interface SeekBarProps {
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  onScrubStart?: () => void;
  onScrubChange?: (seconds: number | null) => void;
  fillClassName?: string;
  trackClassName?: string;
  alwaysShowThumb?: boolean;
  className?: string;
}

/**
 * Silky grab-and-scrub seek slider using Pointer Events (works identically on touch & mouse).
 * Shows instant preview while dragging and commits seek cleanly on release.
 */
export const SeekBar: React.FC<SeekBarProps> = ({
  currentTime,
  duration,
  onSeek,
  onScrubStart,
  onScrubChange,
  fillClassName = 'bg-pink-500',
  trackClassName = 'bg-white/20 h-1.5',
  alwaysShowThumb = true,
  className = '',
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);

  const ratioFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!duration || duration <= 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch { /* ignore */ }
    const ratio = ratioFromClientX(e.clientX);
    setIsDragging(true);
    setDragRatio(ratio);
    onScrubStart?.();
    onScrubChange?.(ratio * duration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !duration || duration <= 0) return;
    e.stopPropagation();
    const ratio = ratioFromClientX(e.clientX);
    setDragRatio(ratio);
    onScrubStart?.();
    onScrubChange?.(ratio * duration);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.stopPropagation();
    const ratio = ratioFromClientX(e.clientX);
    setIsDragging(false);
    setDragRatio(null);
    onScrubChange?.(null);
    if (duration && duration > 0) {
      onSeek(ratio * duration);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch { /* ignore */ }
  };

  const percent =
    dragRatio !== null
      ? dragRatio * 100
      : duration > 0
      ? Math.max(0, Math.min(100, (currentTime / duration) * 100))
      : 0;

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Seek track"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration || 0)}
      aria-valuenow={Math.round(dragRatio !== null ? dragRatio * duration : currentTime)}
      style={{ touchAction: 'none' }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      className={`playback-bar relative flex items-center py-2.5 -my-2.5 cursor-pointer select-none group ${className}`}
    >
      <div className={`w-full rounded-full relative overflow-visible ${trackClassName}`}>
        <div
          className={`playback-progress h-full rounded-full relative ${fillClassName} ${
            isDragging ? '' : 'transition-[width] duration-100'
          }`}
          style={{ width: `${percent}%` }}
        >
          <div
            className={`absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-3.5 h-3.5 bg-white rounded-full shadow-[0_0_10px_rgba(255,255,255,0.55)] transition-transform duration-150 ${
              isDragging
                ? 'scale-125 opacity-100'
                : alwaysShowThumb
                ? 'scale-100 opacity-100'
                : 'scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
