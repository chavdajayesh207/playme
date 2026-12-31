import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalRailProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Smooth mouse drag-to-scroll + left/right glassmorphic chevron controls.
 * Distinguishes click vs drag so dragging left/right never accidentally triggers card clicks.
 */
export const HorizontalRail: React.FC<HorizontalRailProps> = ({ children, className = '' }) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const dragState = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });
  const [dragging, setDragging] = useState(false);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateArrows = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateArrows();
    const el = scrollerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(updateArrows);
    ro.observe(el);
    window.addEventListener('resize', updateArrows);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateArrows);
    };
  }, [updateArrows, children]);

  const scrollByAmount = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.72), behavior: 'smooth' });
  };

  const onMouseDown = (e: React.MouseEvent) => {
    const el = scrollerRef.current;
    if (!el || e.button !== 0) return;
    dragState.current = {
      active: true,
      startX: e.pageX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const el = scrollerRef.current;
    if (!el || !dragState.current.active) return;
    const dx = e.pageX - dragState.current.startX;
    if (Math.abs(dx) > 6) {
      dragState.current.moved = true;
      if (!dragging) setDragging(true);
    }
    if (dragState.current.moved) {
      e.preventDefault();
      el.scrollLeft = dragState.current.scrollLeft - dx * 1.15;
    }
  };

  const stopDrag = () => {
    dragState.current.active = false;
    if (dragging) setDragging(false);
    // Reset moved flag after click bubble phase
    setTimeout(() => {
      dragState.current.moved = false;
    }, 0);
  };

  const onClickCapture = (e: React.MouseEvent) => {
    if (dragState.current.moved) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  return (
    <div className="relative group/rail">
      {/* Left Arrow Button */}
      <button
        type="button"
        onClick={() => scrollByAmount(-1)}
        disabled={!canLeft}
        aria-label="Scroll left"
        className={`hidden sm:flex absolute left-1 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full items-center justify-center bg-black/75 hover:bg-pink-500/90 backdrop-blur-md border border-white/15 hover:border-pink-400/50 text-white shadow-xl transition-all duration-200 cursor-pointer ${
          canLeft ? 'opacity-90 hover:scale-105' : 'opacity-0 pointer-events-none'
        }`}
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      {/* Scrollable draggable rail */}
      <div
        ref={scrollerRef}
        onScroll={updateArrows}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        onClickCapture={onClickCapture}
        className={`flex gap-4 overflow-x-auto pb-4 scrollbar-none select-none ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${className}`}
      >
        {children}
      </div>

      {/* Right Arrow Button */}
      <button
        type="button"
        onClick={() => scrollByAmount(1)}
        disabled={!canRight}
        aria-label="Scroll right"
        className={`hidden sm:flex absolute right-1 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full items-center justify-center bg-black/75 hover:bg-pink-500/90 backdrop-blur-md border border-white/15 hover:border-pink-400/50 text-white shadow-xl transition-all duration-200 cursor-pointer ${
          canRight ? 'opacity-90 hover:scale-105' : 'opacity-0 pointer-events-none'
        }`}
      >
        <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  );
};
