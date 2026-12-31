import React, { useEffect, useState } from 'react';

/**
 * Minimal, Netflix-inspired PlayMe opening sequence on pure black.
 * Crisp bar-by-bar equalizer sweep -> clean wordmark reveal -> smooth zoom-through fade.
 */
export const LaunchSplash: React.FC = () => {
  const [phase, setPhase] = useState<'in' | 'zoom' | 'done'>('in');

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setPhase('done');
      return;
    }

    const zoomTimer = setTimeout(() => setPhase('zoom'), 980);
    const doneTimer = setTimeout(() => setPhase('done'), 1420);
    return () => {
      clearTimeout(zoomTimer);
      clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[9999] bg-black flex items-center justify-center overflow-hidden select-none transition-opacity duration-500 ease-out ${
        phase === 'zoom' ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}
    >
      <style>{`
        @keyframes pm-nf-bar {
          0%   { transform: scaleY(0.06); opacity: 0; }
          45%  { transform: scaleY(1.12); opacity: 1; }
          70%  { transform: scaleY(0.94); opacity: 1; }
          100% { transform: scaleY(1);    opacity: 1; }
        }
        @keyframes pm-nf-dot {
          0%   { transform: scale(0); opacity: 0; }
          60%  { transform: scale(1.25); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes pm-nf-text {
          0%   { opacity: 0; transform: translateX(-10px); }
          100% { opacity: 1; transform: translateX(0); }
        }
        @keyframes pm-nf-zoom {
          0%   { transform: scale(1); }
          100% { transform: scale(1.38); }
        }
      `}</style>

      <div
        className="flex items-center gap-4 sm:gap-5"
        style={
          phase === 'zoom'
            ? { animation: 'pm-nf-zoom 480ms cubic-bezier(0.32, 0, 0.24, 1) forwards' }
            : undefined
        }
      >
        {/* Pure PlayMe Equalizer Mark (no box, no clutter) */}
        <div className="flex items-center gap-[5px] sm:gap-[6px] h-12 sm:h-14">
          {[
            { h: 18, color: '#9fa0ec', delay: '0.04s' },
            { h: 32, color: '#7e78e2', delay: '0.11s' },
            { h: 48, color: '#5d50cf', delay: '0.18s' },
            { h: 34, color: '#7e78e2', delay: '0.25s' },
            { h: 20, color: '#9fa0ec', delay: '0.32s' },
          ].map((bar, i) => (
            <span
              key={i}
              className="block w-[7px] sm:w-[8px] rounded-full origin-center"
              style={{
                height: `${bar.h}px`,
                background: bar.color,
                opacity: 0,
                boxShadow: i === 2 ? '0 0 22px rgba(93,80,207,0.75)' : undefined,
                animation: `pm-nf-bar 560ms cubic-bezier(0.22, 1, 0.36, 1) ${bar.delay} forwards`,
              }}
            />
          ))}
          <span
            className="block w-[8px] h-[8px] sm:w-[9px] sm:h-[9px] rounded-full ml-[2px]"
            style={{
              background: '#c9cbf8',
              opacity: 0,
              boxShadow: '0 0 14px rgba(201,203,248,0.8)',
              animation: 'pm-nf-dot 420ms cubic-bezier(0.22, 1, 0.36, 1) 0.38s forwards',
            }}
          />
        </div>

        {/* Crisp Title Wordmark */}
        <div
          className="font-headline text-3xl sm:text-4xl font-black tracking-tight flex items-baseline"
          style={{
            opacity: 0,
            animation: 'pm-nf-text 500ms cubic-bezier(0.22, 1, 0.36, 1) 0.44s forwards',
          }}
        >
          <span className="text-white">play</span>
          <span className="text-[#a39eed] ml-[3px]">me</span>
        </div>
      </div>
    </div>
  );
};
