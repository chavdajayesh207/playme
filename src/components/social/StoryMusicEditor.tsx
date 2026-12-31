import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Ban,
  Disc3,
  Pause,
  Play,
  Quote,
  RectangleHorizontal,
  Square,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { StoryMusicData, StoryMusicTheme, StoryStickerStyle } from './storiesApi';
import { StoryMusicSticker } from './StoryMusicSticker';

interface StoryMusicEditorProps {
  initialMusic: StoryMusicData;
  backgroundCss: string;
  mediaPreviewUrl: string | null;
  mediaKind: 'image' | 'video' | null;
  lyricsLoading?: boolean;
  onCancel: () => void;
  onDone: (music: StoryMusicData) => void;
}

const THEME_ORDER: StoryMusicTheme[] = ['dark', 'light', 'pink', 'purple', 'cyan'];
const DURATION_OPTIONS = [15, 20, 30];
const TOTAL_BARS = 54;

function buildDeterministicWaveform(seedStr: string, count: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    h ^= i * 1103515245 + 12345;
    h = Math.imul(h, 16777619);
    const norm = ((h >>> 0) % 1000) / 1000;
    const shape = 0.45 + 0.55 * Math.abs(Math.sin((i / count) * Math.PI * 3.1));
    bars.push(Math.max(0.18, Math.min(1, norm * shape * 1.1)));
  }
  return bars;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const StoryMusicEditor: React.FC<StoryMusicEditorProps> = ({
  initialMusic,
  backgroundCss,
  mediaPreviewUrl,
  mediaKind,
  lyricsLoading = false,
  onCancel,
  onDone,
}) => {
  const [draft, setDraft] = useState<StoryMusicData>({
    ...initialMusic,
    stickerStyle: initialMusic.stickerStyle || 'card',
    themeColor: initialMusic.themeColor || 'light',
    durationSec: initialMusic.durationSec || 20,
    startSec: initialMusic.startSec || 0,
  });
  const [isPlayingPreview, setIsPlayingPreview] = useState(true);
  const [elapsedInClip, setElapsedInClip] = useState(0);
  const waveformTrackRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const draggingRef = useRef(false);

  const totalDur = Math.max(30, draft.duration || 180);
  const clipDur = draft.durationSec || 20;
  const maxStart = Math.max(0, totalDur - clipDur);

  const waveformBars = useMemo(
    () => buildDeterministicWaveform(`${draft.trackId}_${draft.title}`, TOTAL_BARS),
    [draft.trackId, draft.title]
  );

  // Sync preview audio for direct non-YouTube tracks
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (!isPlayingPreview || draft.youtubeId || !draft.url) return;
    const audio = new Audio(draft.url);
    audio.currentTime = draft.startSec || 0;
    audioRef.current = audio;
    audio.play().catch(() => {});
    return () => {
      audio.pause();
    };
  }, [isPlayingPreview, draft.trackId, draft.startSec, draft.url, draft.youtubeId]);

  // Animate progress fill inside the glowing waveform box
  useEffect(() => {
    setElapsedInClip(0);
    if (!isPlayingPreview) return;
    const tick = 150;
    const id = setInterval(() => {
      setElapsedInClip((prev) => {
        const next = prev + tick / 1000;
        return next >= clipDur ? 0 : next;
      });
    }, tick);
    return () => clearInterval(id);
  }, [isPlayingPreview, draft.startSec, clipDur]);

  const setStartFromClientX = (clientX: number) => {
    const el = waveformTrackRef.current;
    if (!el || maxStart <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const nextStart = Math.round(ratio * maxStart);
    setDraft((prev) => ({ ...prev, startSec: nextStart }));
  };

  const handleScrubDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setStartFromClientX(e.clientX);
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    setStartFromClientX(e.clientX);
  };

  const handleScrubUp = () => {
    draggingRef.current = false;
  };

  const cycleTheme = () => {
    const cur = draft.themeColor || 'light';
    const next = THEME_ORDER[(THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length];
    setDraft((prev) => ({ ...prev, themeColor: next }));
  };

  const cycleDuration = () => {
    const cur = draft.durationSec || 20;
    const next = DURATION_OPTIONS[(DURATION_OPTIONS.indexOf(cur) + 1) % DURATION_OPTIONS.length];
    setDraft((prev) => ({
      ...prev,
      durationSec: next,
      startSec: Math.min(prev.startSec, Math.max(0, totalDur - next)),
    }));
  };

  const windowWidthPct = Math.max(24, Math.min(52, (clipDur / totalDur) * 100 * 1.9));
  const startRatio = maxStart > 0 ? draft.startSec / maxStart : 0;
  const windowLeftPct = startRatio * (100 - windowWidthPct);
  const clipProgressPct = Math.max(0, Math.min(100, (elapsedInClip / clipDur) * 100));

  const styleOptions: { id: StoryStickerStyle; label: string; icon: React.ReactNode }[] = [
    { id: 'none', label: 'Music Only', icon: <Ban size={16} /> },
    { id: 'card', label: 'Card', icon: <RectangleHorizontal size={16} /> },
    { id: 'cover', label: 'Cover Art', icon: <Square size={15} /> },
    { id: 'vinyl', label: 'Vinyl', icon: <Disc3 size={17} /> },
    { id: 'lyrics', label: 'Lyrics', icon: <Quote size={15} /> },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-[70] flex flex-col justify-between overflow-hidden rounded-[28px]"
      style={{ background: mediaPreviewUrl ? '#05060a' : backgroundCss }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Underlying story photo / video */}
      {mediaKind === 'image' && mediaPreviewUrl && (
        <img src={mediaPreviewUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
      )}
      {mediaKind === 'video' && mediaPreviewUrl && (
        <video src={mediaPreviewUrl} className="absolute inset-0 w-full h-full object-cover" autoPlay muted loop playsInline />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/15 to-black/85 pointer-events-none" />

      {/* YouTube audio preview iframe (hidden) */}
      {isPlayingPreview && draft.youtubeId && (
        <iframe
          key={`${draft.youtubeId}_${draft.startSec}_${clipDur}`}
          title="Story Clip Preview"
          src={`https://www.youtube.com/embed/${draft.youtubeId}?autoplay=1&start=${Math.floor(draft.startSec)}&end=${Math.floor(draft.startSec + clipDur)}&controls=0&cc_load_policy=0&iv_load_policy=3`}
          className="absolute bottom-0 right-0 w-1 h-1 opacity-0 pointer-events-none"
          allow="autoplay"
        />
      )}

      {/* Top Bar: Cancel | Thumbnail + Color Wheel + Vinyl Quick Switch | Done */}
      <div className="relative z-20 flex items-center justify-between px-4 pt-4 pb-2">
        <button
          type="button"
          onClick={onCancel}
          className="text-sm font-semibold text-white/90 hover:text-white cursor-pointer"
        >
          Cancel
        </button>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setDraft((p) => ({ ...p, stickerStyle: p.stickerStyle === 'cover' ? 'card' : 'cover' }))}
            title="Toggle cover art style"
            className={`w-8 h-8 rounded-lg overflow-hidden border-2 cursor-pointer transition-transform hover:scale-105 ${
              draft.stickerStyle === 'cover' || draft.stickerStyle === 'card' ? 'border-white' : 'border-white/35 opacity-80'
            }`}
          >
            {draft.coverUrl ? (
              <img src={draft.coverUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-full h-full bg-pink-500/50" />
            )}
          </button>

          {/* Rainbow Color Wheel (changes card/pill/lyrics theme!) */}
          <button
            type="button"
            onClick={cycleTheme}
            title={`Theme: ${draft.themeColor || 'light'} (tap to switch)`}
            className="w-7 h-7 rounded-full border-2 border-white shadow-lg cursor-pointer hover:scale-110 transition-transform"
            style={{
              background:
                'conic-gradient(from 0deg, #ff3b30, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30)',
            }}
          />

          <button
            type="button"
            onClick={() => setDraft((p) => ({ ...p, stickerStyle: 'vinyl' }))}
            title="Vinyl disc style"
            className={`w-8 h-8 rounded-full overflow-hidden border-2 flex items-center justify-center bg-[#181822] cursor-pointer transition-transform hover:scale-105 ${
              draft.stickerStyle === 'vinyl' ? 'border-white' : 'border-white/35 opacity-80'
            }`}
          >
            <Disc3 size={18} className="text-white" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onDone({ ...draft, showLyrics: draft.stickerStyle === 'lyrics' })}
          className="text-sm font-extrabold text-white hover:text-pink-300 cursor-pointer"
        >
          Done
        </button>
      </div>

      {/* Center Live Preview */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4">
        <StoryMusicSticker
          music={draft}
          animate={isPlayingPreview}
          showMusicOnlyBadge
        />
      </div>

      {/* Bottom Controls: Style Selector Row + Full-Track Line + Interactive Waveform Scrubber */}
      <div className="relative z-20 px-4 pb-5 pt-2 space-y-4">
        {/* 5 Circular Personality Buttons (matches Instagram screenshots 2–5) */}
        <div className="flex items-center justify-center gap-3">
          {styleOptions.map((opt) => {
            const active = draft.stickerStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.label}
                onClick={() => setDraft((p) => ({ ...p, stickerStyle: opt.id, showLyrics: opt.id === 'lyrics' }))}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer border ${
                  active
                    ? 'bg-white text-pink-600 border-white scale-110 shadow-[0_0_20px_rgba(255,255,255,0.4)]'
                    : 'bg-black/45 text-white/85 border-white/20 hover:bg-black/65'
                }`}
              >
                {opt.icon}
              </button>
            );
          })}
        </div>

        {draft.stickerStyle === 'lyrics' && (
          <p className="text-[10px] text-center text-white/70 -mt-2">
            {lyricsLoading
              ? 'Finding synced lyrics...'
              : draft.lyricExcerpt
                ? 'Lyrics loaded from PlayMe'
                : 'No lyrics available for this song'}
          </p>
        )}

        {/* Thin Full-Song Progress Line + Timestamps */}
        <div className="px-1 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-white/65">
            <span>{formatSec(draft.startSec)} – {formatSec(Math.min(totalDur, draft.startSec + clipDur))}</span>
            <span>{formatSec(totalDur)}</span>
          </div>
          <div className="relative h-[2px] w-full bg-white/25 rounded-full">
            <div
              className="absolute top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-purple-400"
              style={{
                left: `${(draft.startSec / totalDur) * 100}%`,
                width: `${Math.min(100 - (draft.startSec / totalDur) * 100, (clipDur / totalDur) * 100)}%`,
              }}
            />
          </div>
        </div>

        {/* Waveform Scrubber Row: [Duration Circle] [Waveform Timeline] [Play/Pause Circle] */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={cycleDuration}
            title="Tap to switch clip length (15s / 20s / 30s)"
            className="w-10 h-10 rounded-full border-2 border-white/75 text-white font-bold text-xs flex items-center justify-center shrink-0 cursor-pointer hover:bg-white/15 transition-colors"
          >
            {clipDur}
          </button>

          {/* Draggable Waveform Track */}
          <div
            ref={waveformTrackRef}
            onPointerDown={handleScrubDown}
            onPointerMove={handleScrubMove}
            onPointerUp={handleScrubUp}
            onPointerCancel={handleScrubUp}
            className="relative flex-1 h-12 flex items-center justify-between gap-[2px] px-1 cursor-ew-resize touch-none overflow-hidden"
          >
            {waveformBars.map((amp, i) => {
              const barPct = (i / (TOTAL_BARS - 1)) * 100;
              const inWindow = barPct >= windowLeftPct && barPct <= windowLeftPct + windowWidthPct;
              return (
                <span
                  key={i}
                  className="w-[2.5px] rounded-full transition-colors duration-100"
                  style={{
                    height: `${Math.round(amp * 34)}px`,
                    background: inWindow ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.28)',
                  }}
                />
              );
            })}

            {/* Glowing Selected Segment Window Box */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 rounded-xl border-[2.5px] border-white overflow-hidden shadow-[0_0_22px_rgba(236,72,153,0.45)]"
              style={{
                left: `${windowLeftPct}%`,
                width: `${windowWidthPct}%`,
              }}
            >
              {/* Instagram gradient progress sweep inside selected window */}
              <div
                className="h-full opacity-90 mix-blend-multiply transition-all duration-150"
                style={{
                  width: `${clipProgressPct}%`,
                  background: 'linear-gradient(90deg, #facc15 0%, #f97316 45%, #ec4899 100%)',
                }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsPlayingPreview((v) => !v)}
            title={isPlayingPreview ? 'Pause preview' : 'Play preview'}
            className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shrink-0 cursor-pointer hover:scale-105 active:scale-95 transition-transform shadow-lg"
          >
            {isPlayingPreview ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
          </button>
        </div>
      </div>
    </motion.div>
  );
};
