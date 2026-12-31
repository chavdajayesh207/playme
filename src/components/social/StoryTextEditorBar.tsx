import React, { useState } from 'react';
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  Sparkles,
  AtSign,
  MapPin,
  X,
  Type,
  Palette,
  Activity,
} from 'lucide-react';
import {
  STORY_FONTS,
  STORY_TEXT_COLORS,
  STORY_TEXT_EFFECTS,
  STORY_TEXT_ANIMATIONS,
  type StorySticker,
  type StoryTextAnimation,
  type StoryTextEffect,
} from './storiesApi';

interface StoryTextEditorBarProps {
  sticker: StorySticker;
  onUpdate: (patch: Partial<StorySticker>) => void;
  onDone: () => void;
  onOpenMention: () => void;
  onOpenLocation: () => void;
}

type SubMode = 'font' | 'color' | 'animation' | 'effect';

export const StoryTextEditorBar: React.FC<StoryTextEditorBarProps> = ({
  sticker,
  onUpdate,
  onDone,
  onOpenMention,
  onOpenLocation,
}) => {
  const [subMode, setSubMode] = useState<SubMode>('font');
  const fontSize = sticker.fontSize || 28;
  const currentEffect: StoryTextEffect = sticker.effect || 'none';
  const currentAnim: StoryTextAnimation = sticker.animation || 'none';

  const cycleBg = () => {
    const order: ('none' | 'glass' | 'solid')[] = ['none', 'solid', 'glass'];
    const cur = sticker.bgStyle || 'none';
    onUpdate({ bgStyle: order[(order.indexOf(cur) + 1) % order.length] });
  };

  const cycleAlign = () => {
    const order: ('left' | 'center' | 'right')[] = ['center', 'left', 'right'];
    const cur = sticker.align || 'center';
    onUpdate({ align: order[(order.indexOf(cur) + 1) % order.length] });
  };

  return (
    <>
      {/* Top-Right Done Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDone();
        }}
        className="absolute top-3.5 right-3.5 z-40 px-4 py-1.5 rounded-full bg-white text-[#111827] font-extrabold text-xs shadow-xl cursor-pointer hover:brightness-95 active:scale-95 transition-all"
      >
        Done
      </button>

      {/* Left-Edge Vertical Size Slider (Instagram style) */}
      <div
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute left-2.5 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-1.5 py-2 px-1 rounded-full bg-black/45 backdrop-blur-md border border-white/15"
      >
        <span className="text-[9px] font-bold text-white/75 select-none">A+</span>
        <div className="h-32 w-5 flex items-center justify-center relative">
          <input
            type="range"
            min={16}
            max={56}
            value={fontSize}
            onChange={(e) => onUpdate({ fontSize: Number(e.target.value) })}
            className="w-32 -rotate-90 accent-white cursor-pointer"
            aria-label="Text size"
          />
        </div>
        <span className="text-[8px] font-mono text-white/65 select-none">{fontSize}</span>
      </div>

      {/* Bottom Instagram Text Toolbar */}
      <div
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute inset-x-0 bottom-0 z-40 bg-gradient-to-t from-black/95 via-black/82 to-transparent pt-6 pb-3 px-2.5 flex flex-col gap-2"
      >
        {/* Dynamic Pill Strip above Toolbar */}
        {subMode === 'font' && (
          <div className="flex items-center gap-1.5 overflow-x-auto story-dark-scroll pb-1 px-1">
            {STORY_FONTS.map((f) => {
              const active = (sticker.font || 'modern') === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdate({ font: f.id })}
                  style={{ fontFamily: f.fontFamily }}
                  className={`px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
                    active
                      ? 'bg-white text-[#111827] border-white shadow-lg scale-[1.03]'
                      : 'bg-black/55 text-white/85 border-white/15 hover:bg-white/15'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        )}

        {subMode === 'effect' && (
          <div className="flex items-center gap-1.5 overflow-x-auto story-dark-scroll pb-1 px-1">
            {STORY_TEXT_EFFECTS.map((ef) => {
              const active = currentEffect === ef.id;
              return (
                <button
                  key={ef.id}
                  type="button"
                  onClick={() => onUpdate({ effect: ef.id })}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border flex items-center gap-1.5 transition-all ${
                    active
                      ? 'bg-white text-[#111827] border-white shadow-lg'
                      : 'bg-black/55 text-white/85 border-white/15 hover:bg-white/15'
                  }`}
                >
                  {ef.id === 'none' ? <X size={12} /> : <Sparkles size={12} />}
                  <span>{ef.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {subMode === 'animation' && (
          <div className="flex items-center gap-1.5 overflow-x-auto story-dark-scroll pb-1 px-1">
            {STORY_TEXT_ANIMATIONS.map((an) => {
              const active = currentAnim === an.id;
              return (
                <button
                  key={an.id}
                  type="button"
                  onClick={() => onUpdate({ animation: an.id })}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border flex items-center gap-1.5 transition-all ${
                    active
                      ? 'bg-white text-[#111827] border-white shadow-lg'
                      : 'bg-black/55 text-white/85 border-white/15 hover:bg-white/15'
                  }`}
                >
                  {an.id === 'none' ? <X size={12} /> : <Activity size={12} />}
                  <span>{an.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {subMode === 'color' && (
          <div className="flex items-center gap-2 overflow-x-auto story-dark-scroll pb-1 px-1">
            <label
              title="Custom color"
              className="w-7 h-7 rounded-full shrink-0 border-2 border-white/60 overflow-hidden cursor-pointer relative"
              style={{
                background:
                  'conic-gradient(from 0deg, #ff0080, #ff8c00, #fde047, #4ade80, #00f2ff, #6366f1, #a855f7, #ff0080)',
              }}
            >
              <input
                type="color"
                value={sticker.color || '#ffffff'}
                onChange={(e) => onUpdate({ color: e.target.value })}
                className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
              />
            </label>
            {STORY_TEXT_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdate({ color: hex })}
                style={{ backgroundColor: hex }}
                className={`w-6 h-6 rounded-full shrink-0 cursor-pointer border-2 transition-transform ${
                  sticker.color === hex ? 'border-white scale-115 shadow-lg' : 'border-white/30'
                }`}
              />
            ))}
          </div>
        )}

        {/* Main Toolbar Row: Aa | Color | Anim | Effect | Align | Box | Size */}
        <div className="flex items-center justify-between gap-1 bg-white/[0.1] backdrop-blur-xl border border-white/15 rounded-2xl p-1">
          <button
            type="button"
            onClick={() => setSubMode('font')}
            title="Fonts"
            className={`flex-1 h-8 rounded-xl flex items-center justify-center font-bold text-xs cursor-pointer transition-colors ${
              subMode === 'font' ? 'bg-white/25 text-white' : 'text-white/75 hover:text-white'
            }`}
          >
            Aa
          </button>
          <button
            type="button"
            onClick={() => setSubMode('color')}
            title="Text Color"
            className={`flex-1 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
              subMode === 'color' ? 'bg-white/25 text-white' : 'text-white/75 hover:text-white'
            }`}
          >
            <Palette size={15} />
          </button>
          <button
            type="button"
            onClick={() => setSubMode('animation')}
            title="Text Animation"
            className={`flex-1 h-8 rounded-xl flex items-center justify-center font-bold text-[11px] cursor-pointer transition-colors ${
              subMode === 'animation' || currentAnim !== 'none'
                ? 'bg-white/25 text-pink-300'
                : 'text-white/75 hover:text-white'
            }`}
          >
            //A
          </button>
          <button
            type="button"
            onClick={() => setSubMode('effect')}
            title="Text Effects"
            className={`flex-1 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
              subMode === 'effect' || currentEffect !== 'none'
                ? 'bg-white/25 text-[#00f2ff]'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Sparkles size={15} />
          </button>
          <button
            type="button"
            onClick={cycleAlign}
            title="Alignment"
            className="flex-1 h-8 rounded-xl flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
          >
            {sticker.align === 'left' ? (
              <AlignLeft size={15} />
            ) : sticker.align === 'right' ? (
              <AlignRight size={15} />
            ) : (
              <AlignCenter size={15} />
            )}
          </button>
          <button
            type="button"
            onClick={cycleBg}
            title="Background Box"
            className={`flex-1 h-8 rounded-xl flex items-center justify-center font-extrabold text-[11px] cursor-pointer transition-colors ${
              sticker.bgStyle === 'solid'
                ? 'bg-white text-black'
                : sticker.bgStyle === 'glass'
                  ? 'bg-white/25 text-white border border-white/30'
                  : 'text-white/80 hover:text-white'
            }`}
          >
            <span className="px-1.5 py-0.5 rounded border border-current leading-none">A</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdate({ fontSize: fontSize >= 46 ? 22 : fontSize + 6 })}
            title="Cycle size"
            className="flex-1 h-8 rounded-xl flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
          >
            <Type size={14} />
          </button>
        </div>

        {/* Quick-Insert Row: @ Mention | Location */}
        <div className="flex items-center justify-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={onOpenMention}
            className="px-3.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-white/90 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
          >
            <AtSign size={12} className="text-pink-300" />
            <span>Mention</span>
          </button>
          <button
            type="button"
            onClick={onOpenLocation}
            className="px-3.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-white/90 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
          >
            <MapPin size={12} className="text-[#00f2ff]" />
            <span>Location</span>
          </button>
        </div>
      </div>
    </>
  );
};
