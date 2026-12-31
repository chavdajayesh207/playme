import React from 'react';
import { Disc3, Music, Play } from 'lucide-react';
import type { StoryMusicData, StoryMusicTheme } from './storiesApi';

interface StoryMusicStickerProps {
  music: StoryMusicData;
  onClick?: () => void;
  showPlayHint?: boolean;
  animate?: boolean;
  showMusicOnlyBadge?: boolean;
}

const THEME_SURFACE: Record<StoryMusicTheme, { bg: string; border: string; title: string; sub: string; bar: string }> = {
  dark: {
    bg: 'bg-black/70 backdrop-blur-xl',
    border: 'border-white/15',
    title: 'text-white',
    sub: 'text-white/65',
    bar: 'bg-pink-400',
  },
  light: {
    bg: 'bg-white/95 backdrop-blur-xl',
    border: 'border-white',
    title: 'text-neutral-900',
    sub: 'text-neutral-600',
    bar: 'bg-pink-500',
  },
  pink: {
    bg: 'bg-gradient-to-r from-pink-600/90 to-rose-500/90 backdrop-blur-xl',
    border: 'border-pink-300/50',
    title: 'text-white',
    sub: 'text-pink-100',
    bar: 'bg-white',
  },
  purple: {
    bg: 'bg-gradient-to-r from-purple-700/90 to-indigo-600/90 backdrop-blur-xl',
    border: 'border-purple-300/50',
    title: 'text-white',
    sub: 'text-purple-100',
    bar: 'bg-white',
  },
  cyan: {
    bg: 'bg-gradient-to-r from-cyan-600/90 to-sky-500/90 backdrop-blur-xl',
    border: 'border-cyan-200/50',
    title: 'text-white',
    sub: 'text-cyan-50',
    bar: 'bg-white',
  },
};

const EqBars: React.FC<{ colorClass: string; animate?: boolean; size?: 'sm' | 'md' }> = ({
  colorClass,
  animate = true,
  size = 'sm',
}) => {
  const heights = size === 'md' ? [8, 16, 11, 18, 9] : [4, 10, 6, 11];
  return (
    <div className={`flex items-end gap-[2.5px] ${size === 'md' ? 'h-5' : 'h-3'}`}>
      {heights.map((h, i) => (
        <span
          key={i}
          className={`${size === 'md' ? 'w-[3px]' : 'w-[2px]'} rounded-full ${colorClass} ${animate ? 'animate-pulse' : ''}`}
          style={{ height: `${h}px`, animationDelay: `${i * 0.14}s` }}
        />
      ))}
    </div>
  );
};

export const StoryMusicSticker: React.FC<StoryMusicStickerProps> = ({
  music,
  onClick,
  showPlayHint = false,
  animate = true,
  showMusicOnlyBadge = false,
}) => {
  const style = music.stickerStyle || 'card';
  const theme = THEME_SURFACE[music.themeColor || 'dark'] || THEME_SURFACE.dark;

  if (style === 'none') {
    if (!showMusicOnlyBadge) return null;
    return (
      <div className="px-4 py-2 rounded-full bg-black/45 backdrop-blur-md border border-white/20 text-white/90 text-sm font-semibold select-none">
        Music Only
      </div>
    );
  }

  // Big Square Cover Art (matches Instagram screenshot 3)
  if (style === 'cover') {
    return (
      <div
        onClick={onClick}
        className={`flex flex-col items-center gap-2.5 select-none w-[205px] ${onClick ? 'cursor-pointer' : ''}`}
      >
        <div className="relative w-[190px] h-[190px] rounded-2xl overflow-hidden border border-white/25 shadow-[0_18px_50px_rgba(0,0,0,0.65)] bg-[#14141e]">
          {music.coverUrl ? (
            <img src={music.coverUrl} alt="" draggable={false} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-pink-500/30 to-purple-600/30">
              <Music size={44} className="text-pink-200" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
          <div className="absolute bottom-3 left-3">
            <EqBars colorClass="bg-white" animate={animate} size="md" />
          </div>
          {showPlayHint && (
            <div className="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-full bg-black/60 backdrop-blur-md border border-white/25 flex items-center justify-center text-white">
              <Play size={11} fill="currentColor" className="ml-0.5" />
            </div>
          )}
        </div>
        <div className="text-center px-2 w-full">
          <p className="text-xs font-extrabold text-white truncate drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            {music.title}
          </p>
          <p className="text-[11px] font-medium text-white/80 truncate drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
            {music.artist}
          </p>
        </div>
      </div>
    );
  }

  // Realistic Spinning Grooved Vinyl Disc (matches Instagram screenshot 4)
  if (style === 'vinyl') {
    return (
      <div
        onClick={onClick}
        className={`flex flex-col items-center gap-3 select-none ${onClick ? 'cursor-pointer' : ''}`}
      >
        <div
          className={`relative w-[195px] h-[195px] rounded-full shadow-[0_20px_55px_rgba(0,0,0,0.75)] flex items-center justify-center border border-white/15 ${
            animate ? 'animate-spin' : ''
          }`}
          style={{
            background:
              'repeating-radial-gradient(circle at center, #121218 0px, #121218 3px, #20202b 4px, #0d0d12 6px)',
            animationDuration: '11s',
          }}
        >
          {/* subtle vinyl sheen */}
          <div
            className="absolute inset-0 rounded-full pointer-events-none opacity-25"
            style={{
              background:
                'conic-gradient(from 40deg, transparent 0deg, rgba(255,255,255,0.45) 35deg, transparent 70deg, transparent 190deg, rgba(255,255,255,0.3) 225deg, transparent 260deg)',
            }}
          />
          <div className="w-[88px] h-[88px] rounded-full overflow-hidden border-[3px] border-black/85 shadow-lg relative flex items-center justify-center bg-gradient-to-br from-pink-500/40 to-purple-600/40">
            {music.coverUrl ? (
              <img src={music.coverUrl} alt="" draggable={false} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <Disc3 size={34} className="text-pink-200" />
            )}
            <span className="absolute w-3 h-3 rounded-full bg-[#090a0f] border border-white/40" />
          </div>
        </div>
        <div className="text-center max-w-[220px]">
          <p className="text-xs font-extrabold text-white truncate drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            {music.title}
          </p>
          <p className="text-[11px] font-medium text-white/80 truncate drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
            {music.artist}
          </p>
        </div>
      </div>
    );
  }

  if (style === 'compact') {
    return (
      <div
        onClick={onClick}
        className={`px-3 py-1.5 rounded-full ${theme.bg} border ${theme.border} shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex items-center gap-2 max-w-[250px] select-none ${
          onClick ? 'cursor-pointer hover:brightness-110' : ''
        }`}
      >
        {music.coverUrl ? (
          <img src={music.coverUrl} alt="" draggable={false} referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover shrink-0 border border-black/15" />
        ) : (
          <div className="w-7 h-7 rounded-full bg-pink-500/30 flex items-center justify-center shrink-0">
            <Music size={12} className={theme.title} />
          </div>
        )}
        <div className="min-w-0 flex-1 text-left">
          <p className={`text-[11px] font-bold truncate leading-tight ${theme.title}`}>{music.title}</p>
          <p className={`text-[9px] truncate leading-tight ${theme.sub}`}>{music.artist}</p>
        </div>
        {showPlayHint && <Play size={11} fill="currentColor" className={`${theme.title} shrink-0`} />}
      </div>
    );
  }

  if (style === 'minimal') {
    return (
      <div
        onClick={onClick}
        className={`flex flex-col items-center text-center px-3 py-1.5 select-none max-w-[250px] ${onClick ? 'cursor-pointer' : ''}`}
      >
        <EqBars colorClass="bg-gradient-to-t from-pink-500 to-cyan-300" animate={animate} size="md" />
        <p className="text-sm font-black text-white leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] truncate max-w-[230px] mt-1.5">
          {music.title}
        </p>
        <p className="text-[10px] font-semibold uppercase tracking-widest text-pink-200/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] truncate max-w-[220px] mt-0.5">
          {music.artist}
        </p>
      </div>
    );
  }

  if (style === 'lyrics') {
    return (
      <div
        onClick={onClick}
        className={`p-3 rounded-2xl ${theme.bg} border ${theme.border} shadow-2xl max-w-[255px] text-left select-none ${
          onClick ? 'cursor-pointer hover:brightness-105' : ''
        }`}
      >
        <p className={`text-xs font-bold italic leading-relaxed ${theme.title}`}>
          {music.lyricExcerpt ? `“${music.lyricExcerpt}”` : `♪ ${music.title}`}
        </p>
        <div className="mt-2 pt-2 border-t border-current/15 flex items-center gap-2">
          {music.coverUrl && (
            <img src={music.coverUrl} alt="" draggable={false} referrerPolicy="no-referrer" className="w-6 h-6 rounded-md object-cover shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className={`text-[10px] font-bold truncate ${theme.title}`}>{music.title}</p>
            <p className={`text-[9px] truncate ${theme.sub}`}>{music.artist}</p>
          </div>
        </div>
      </div>
    );
  }

  // Default: Horizontal Instagram Card (matches Instagram screenshot 2)
  return (
    <div
      onClick={onClick}
      className={`p-2 rounded-2xl ${theme.bg} border ${theme.border} shadow-[0_12px_36px_rgba(0,0,0,0.5)] flex items-center gap-3 w-[250px] text-left select-none ${
        onClick ? 'cursor-pointer hover:brightness-105 transition-all' : ''
      }`}
    >
      <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-black/15">
        {music.coverUrl ? (
          <img src={music.coverUrl} alt="" draggable={false} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-pink-500/30 to-purple-600/30 flex items-center justify-center">
            <Music size={18} className="text-pink-200" />
          </div>
        )}
        <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
          <EqBars colorClass="bg-white" animate={animate} size="sm" />
        </div>
      </div>
      <div className="min-w-0 flex-1 pr-1">
        <p className={`text-xs font-extrabold truncate leading-tight ${theme.title}`}>{music.title}</p>
        <p className={`text-[10px] truncate mt-0.5 ${theme.sub}`}>{music.artist}</p>
        {showPlayHint && (
          <p className={`text-[9px] font-mono mt-0.5 opacity-80 ${theme.sub}`}>Tap to listen full</p>
        )}
      </div>
    </div>
  );
};
