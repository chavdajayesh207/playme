import React from 'react';
import { MapPin, AtSign, Clock, Hash } from 'lucide-react';
import {
  getStoryFontDef,
  STORY_ANIMATED_STICKERS,
  type StorySticker,
} from './storiesApi';

export function getStoryEffectClass(effect?: string): string {
  switch (effect) {
    case 'glitter': return 'story-effect-glitter';
    case 'glitch': return 'story-effect-glitch';
    case 'sparkle': return 'story-effect-sparkle';
    case 'neon': return 'story-effect-neon';
    case 'shimmer': return 'story-effect-shimmer';
    case 'pixel': return 'story-effect-pixel';
    default: return '';
  }
}

export function getStoryAnimClass(animation?: string, isEditing = false): string {
  if (isEditing) return '';
  switch (animation) {
    case 'typewriter': return 'story-anim-typewriter';
    case 'pop': return 'story-anim-pop';
    case 'jump': return 'story-anim-jump';
    case 'fade': return 'story-anim-fade';
    case 'slide': return 'story-anim-slide';
    default: return '';
  }
}

export function getTextBgStyle(bgStyle?: string, color = '#ffffff'): React.CSSProperties {
  if (bgStyle === 'solid') {
    const isDarkText = ['#111827', '#000000'].includes(color.toLowerCase());
    return {
      background: isDarkText ? '#fde047' : 'rgba(10, 10, 16, 0.88)',
      borderRadius: '14px',
      padding: '6px 14px',
      boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
    };
  }
  if (bgStyle === 'glass') {
    return {
      background: 'rgba(255, 255, 255, 0.16)',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      border: '1px solid rgba(255,255,255,0.22)',
      borderRadius: '14px',
      padding: '6px 14px',
    };
  }
  return {
    padding: '2px 6px',
  };
}

export function getPillClasses(pillStyle?: string): string {
  switch (pillStyle) {
    case 'white':
      return 'bg-white text-[#111827] border border-white/80 shadow-xl';
    case 'solid':
      return 'bg-[#121218]/92 text-white border border-white/15 shadow-xl';
    case 'glass':
      return 'bg-white/18 backdrop-blur-md text-white border border-white/30 shadow-xl';
    case 'neon':
    default:
      return 'bg-gradient-to-r from-pink-500/90 via-fuchsia-500/90 to-purple-600/90 text-white border border-white/25 shadow-[0_6px_22px_rgba(236,72,153,0.4)]';
  }
}

export const AnimatedStickerVisual: React.FC<{ animatedId?: string }> = ({ animatedId }) => {
  const def = STORY_ANIMATED_STICKERS.find((a) => a.id === animatedId) || STORY_ANIMATED_STICKERS[0];

  if (def.kind === 'eq') {
    const heights = [60, 100, 45, 90, 70, 95, 50];
    return (
      <div className="px-4 py-3 rounded-2xl bg-black/55 backdrop-blur-md border border-white/20 shadow-2xl flex items-end gap-1.5 h-14">
        {heights.map((h, i) => (
          <span
            key={i}
            className="w-1.5 rounded-full bg-gradient-to-t from-pink-500 via-purple-400 to-[#00f2ff] origin-bottom"
            style={{
              height: `${h}%`,
              animation: `storyEqBar ${0.55 + (i % 3) * 0.18}s ease-in-out ${i * 0.08}s infinite`,
            }}
          />
        ))}
      </div>
    );
  }

  if (def.kind === 'badge-anim') {
    return (
      <div
        className="px-4 py-2 rounded-full text-white font-black text-xs tracking-widest uppercase shadow-[0_8px_26px_rgba(0,0,0,0.45)] border border-white/25 story-stk-pulse whitespace-nowrap"
        style={{ background: def.gradient || 'linear-gradient(135deg,#ec4899,#a855f7)' }}
      >
        {def.text}
      </div>
    );
  }

  return (
    <span className={`inline-block text-5xl select-none drop-shadow-[0_8px_20px_rgba(0,0,0,0.55)] ${def.animClass || 'story-stk-float'}`}>
      {def.emoji || '✨'}
    </span>
  );
};

interface StoryStickerViewProps {
  sticker: StorySticker;
  onMentionClick?: (userId: string, username?: string) => void;
}

export const StoryStickerView: React.FC<StoryStickerViewProps> = ({ sticker, onMentionClick }) => {
  const kind = sticker.kind || (sticker.emoji ? 'emoji' : 'text');

  if (kind === 'gif' && sticker.gifUrl) {
    return (
      <img
        src={sticker.gifUrl}
        alt={sticker.text || 'GIF'}
        draggable={false}
        className="w-40 max-w-[46vw] rounded-2xl shadow-2xl border border-white/15 object-cover select-none pointer-events-none"
      />
    );
  }

  if (kind === 'animated') {
    return <AnimatedStickerVisual animatedId={sticker.animatedId} />;
  }

  if (kind === 'emoji') {
    return (
      <span className="text-5xl select-none drop-shadow-[0_6px_16px_rgba(0,0,0,0.55)] block leading-none">
        {sticker.emoji || sticker.text}
      </span>
    );
  }

  if (kind === 'mention') {
    const label = sticker.mentionUsername || sticker.text || 'friend';
    return (
      <button
        type="button"
        onClick={(e) => {
          if (!onMentionClick || !sticker.mentionUserId) return;
          e.stopPropagation();
          onMentionClick(sticker.mentionUserId, sticker.mentionUsername);
        }}
        className={`px-3.5 py-1.5 rounded-full font-extrabold text-sm tracking-wide flex items-center gap-1 whitespace-nowrap ${getPillClasses(
          sticker.pillStyle || 'neon'
        )} ${onMentionClick ? 'cursor-pointer hover:scale-105 transition-transform' : ''}`}
      >
        <AtSign size={14} strokeWidth={2.75} />
        <span className="uppercase">{label.replace(/^@+/, '')}</span>
      </button>
    );
  }

  if (kind === 'location') {
    const loc = sticker.locationName || sticker.text || 'Location';
    return (
      <div
        className={`px-3.5 py-1.5 rounded-full font-bold text-xs tracking-wide uppercase flex items-center gap-1.5 whitespace-nowrap ${getPillClasses(
          sticker.pillStyle || 'white'
        )}`}
      >
        <MapPin size={13} className={sticker.pillStyle === 'white' || !sticker.pillStyle ? 'text-pink-600' : 'text-pink-300'} />
        <span>{loc}</span>
      </div>
    );
  }

  if (kind === 'time') {
    return (
      <div
        className={`px-3.5 py-1.5 rounded-full font-mono font-extrabold text-sm tracking-wider flex items-center gap-1.5 whitespace-nowrap ${getPillClasses(
          sticker.pillStyle || 'glass'
        )}`}
      >
        <Clock size={14} />
        <span>{sticker.text || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
    );
  }

  if (kind === 'hashtag') {
    const tag = (sticker.text || 'vibes').replace(/^#+/, '');
    return (
      <div
        className={`px-3.5 py-1.5 rounded-full font-extrabold text-sm tracking-wide uppercase flex items-center gap-0.5 whitespace-nowrap ${getPillClasses(
          sticker.pillStyle || 'glass'
        )}`}
      >
        <Hash size={14} />
        <span>{tag}</span>
      </div>
    );
  }

  if (kind === 'pill') {
    return (
      <div
        className="px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/20 shadow-xl whitespace-nowrap"
      >
        <span
          className="text-xs font-extrabold tracking-wider uppercase"
          style={{ color: sticker.color || '#ec4899' }}
        >
          {sticker.text}
        </span>
      </div>
    );
  }

  // Rich styled text
  const fontDef = getStoryFontDef(sticker.font);
  const color = sticker.color || '#ffffff';
  const fontSize = sticker.fontSize || 28;
  const effectCls = getStoryEffectClass(sticker.effect);
  const animCls = getStoryAnimClass(sticker.animation);
  const bgCss = getTextBgStyle(sticker.bgStyle, color);

  return (
    <div
      className={`leading-tight whitespace-pre-wrap break-words max-w-[290px] ${fontDef.className} ${effectCls} ${animCls}`}
      style={{
        fontFamily: fontDef.fontFamily,
        fontSize: `${fontSize}px`,
        color,
        textAlign: sticker.align || 'center',
        textShadow:
          sticker.bgStyle === 'none' && !sticker.effect
            ? '0 3px 16px rgba(0,0,0,0.75)'
            : undefined,
        ...bgCss,
      }}
    >
      {sticker.text}
    </div>
  );
};
