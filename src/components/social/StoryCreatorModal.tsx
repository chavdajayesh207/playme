import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Image as ImageIcon,
  Music,
  Search,
  Smile,
  Lock,
  Globe,
  Users,
  Check,
  Loader2,
  Trash2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  RotateCcw,
  RotateCw,
  Minus,
  Plus,
  Type,
  SlidersHorizontal,
  ChevronRight,
  Bookmark,
  MapPin,
  AtSign,
  Hash,
  Link2,
  Clock,
  Star,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAudioPlayer } from '../AudioPlayerContext';
import { useSocial } from './SocialContext';
import { searchYoutubeMusic } from '../../lib/youtube';
import { fetchSyncedLyrics } from '../../lib/lyrics';
import type { Track } from '../../types';
import {
  STORY_BACKGROUNDS,
  getStoryFontDef,
  uploadStoryMedia,
  createStory,
  type StoryItem,
  type StoryMusicData,
  type StoryPrivacy,
  type StorySticker,
  type StoryStickerStyle,
} from './storiesApi';
import { StoryMusicSticker } from './StoryMusicSticker';
import { StoryMusicEditor } from './StoryMusicEditor';
import { StoryStickerView, getStoryEffectClass, getTextBgStyle } from './StoryStickerRenderer';
import { StoryTextEditorBar } from './StoryTextEditorBar';
import { StoryStickerDrawer } from './StoryStickerDrawer';
import { StoryMentionSheet } from './StoryMentionSheet';
import type { SocialUser } from './SocialTypes';

interface StoryCreatorModalProps {
  onClose: () => void;
  onCreated: () => void;
  initialTrack?: Track | null;
  initialRepostStory?: StoryItem | null;
}

const STICKER_EMOJIS = ['🔥', '❤️', '🎵', '✨', '😍', '🎧', '💯', '🌙', '⚡', '👏', '🥳', '💜', '🎶', '😎', '🫶', '🌟'];
const MUSIC_STYLES: { id: StoryStickerStyle; label: string }[] = [
  { id: 'none', label: 'Only' },
  { id: 'card', label: 'Card' },
  { id: 'cover', label: 'Cover' },
  { id: 'vinyl', label: 'Vinyl' },
  { id: 'compact', label: 'Pill' },
  { id: 'lyrics', label: 'Lyrics' },
];

const PILL_TEMPLATES = [
  { id: 'location', label: 'Location', emoji: '📍', defaultText: 'LOCATION', icon: MapPin, color: '#a855f7' },
  { id: 'mention', label: '@mention', emoji: '@', defaultText: '@MENTION', icon: AtSign, color: '#f97316' },
  { id: 'music', label: 'Music', emoji: '🎵', defaultText: 'MUSIC', icon: Music, color: '#ec4899' },
  { id: 'hashtag', label: '#hashtag', emoji: '#', defaultText: '#PLAYME', icon: Hash, color: '#06b6d4' },
  { id: 'link', label: 'Link', emoji: '🔗', defaultText: 'LINK', icon: Link2, color: '#3b82f6' },
  { id: 'countdown', label: 'Countdown', emoji: '⏱', defaultText: 'SOON', icon: Clock, color: '#ef4444' },
];

const customScrollCss = `
  .story-dark-scroll { scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.16) transparent; }
  .story-dark-scroll::-webkit-scrollbar { width: 4px; height: 4px; }
  .story-dark-scroll::-webkit-scrollbar-track { background: transparent; }
  .story-dark-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.18); border-radius: 9999px; }
  .story-dark-scroll::-webkit-scrollbar-thumb:hover { background: rgba(236,72,153,0.5); }
`;

type SelectedItem = { kind: 'sticker'; id: string } | { kind: 'music' } | null;

function formatTrackDur(sec?: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  if (!s) return '';
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const StoryCreatorModal: React.FC<StoryCreatorModalProps> = ({
  onClose,
  onCreated,
  initialTrack = null,
  initialRepostStory = null,
}) => {
  const { allTracks, favoriteTracks, isFavorite, toggleFavorite } = useAudioPlayer();
  const { contacts } = useSocial();

  const canvasRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragStateRef = useRef<{
    kind: 'sticker' | 'music';
    id?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const [bgIndex, setBgIndex] = useState(0);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<'image' | 'video' | null>(null);

  // Unified draggable canvas items (text overlays, emoji stickers, interactive pills)
  const [items, setItems] = useState<StorySticker[]>([]);
  const [selected, setSelected] = useState<SelectedItem>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Music attachment + full-canvas Instagram Music Editor
  const [music, setMusic] = useState<StoryMusicData | null>(null);
  const [editingMusicDraft, setEditingMusicDraft] = useState<StoryMusicData | null>(null);
  const [availableLyricExcerpt, setAvailableLyricExcerpt] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);

  // Floating drawers/popovers
  const [activeSheet, setActiveSheet] = useState<'none' | 'music' | 'stickers' | 'privacy' | 'mentions'>('none');
  const [mentionMode, setMentionMode] = useState<'hidden' | 'sticker'>('hidden');
  const [mentionedUserIds, setMentionedUserIds] = useState<string[]>([]);
  const [allowMentionRepost, setAllowMentionRepost] = useState(true);
  const [isDraggingItem, setIsDraggingItem] = useState(false);
  const [isOverTrash, setIsOverTrash] = useState(false);
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [musicTab, setMusicTab] = useState<'foryou' | 'saved' | 'cloud'>('foryou');
  const [musicSearch, setMusicSearch] = useState('');
  const [stickerSearch, setStickerSearch] = useState('');
  const [cloudResults, setCloudResults] = useState<Track[]>([]);
  const [musicLoading, setMusicLoading] = useState(false);

  // Privacy
  const [privacy, setPrivacy] = useState<StoryPrivacy>('friends');
  const [allowedUserIds, setAllowedUserIds] = useState<string[]>([]);

  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeBg = STORY_BACKGROUNDS[bgIndex % STORY_BACKGROUNDS.length];

  useEffect(() => {
    return () => {
      if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    };
  }, [mediaPreviewUrl]);

  // Live PlayMe Music search when user types or switches to PlayMe Music tab
  useEffect(() => {
    if (activeSheet !== 'music') return;
    const q = musicSearch.trim();
    if (!q) {
      setCloudResults([]);
      setMusicLoading(false);
      return;
    }
    setMusicLoading(true);
    const timer = setTimeout(() => {
      searchYoutubeMusic(q)
        .then((res) => {
          setCloudResults(res?.slice(0, 22) || []);
          setMusicLoading(false);
        })
        .catch(() => {
          setCloudResults([]);
          setMusicLoading(false);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [musicSearch, activeSheet]);

  const displayedMusicList = useMemo(() => {
    const q = musicSearch.trim().toLowerCase();
    if (musicTab === 'saved') {
      return favoriteTracks.filter(
        (t) =>
          !q ||
          (t.title || '').toLowerCase().includes(q) ||
          (t.artist || '').toLowerCase().includes(q)
      );
    }
    if (musicTab === 'cloud' || q) {
      if (cloudResults.length > 0) return cloudResults;
    }
    const local = allTracks.filter(
      (t) =>
        !q ||
        (t.title || '').toLowerCase().includes(q) ||
        (t.artist || '').toLowerCase().includes(q)
    );
    return local.slice(0, 24);
  }, [musicTab, musicSearch, allTracks, favoriteTracks, cloudResults]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setError('Media must be 25 MB or smaller.');
      return;
    }
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isImage && !isVideo) {
      setError('Choose a JPG/PNG/WebP/GIF image or MP4/WebM/MOV video.');
      return;
    }
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaFile(file);
    setMediaPreviewUrl(URL.createObjectURL(file));
    setMediaKind(isVideo ? 'video' : 'image');
    setError(null);
    e.target.value = '';
  };

  const clearMedia = () => {
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaFile(null);
    setMediaPreviewUrl(null);
    setMediaKind(null);
  };

  const addTextAt = (xPct: number, yPct: number) => {
    const id = `txt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const newItem: StorySticker = {
      id,
      kind: 'text',
      text: '',
      font: 'modern',
      fontSize: 28,
      color: '#ffffff',
      bgStyle: 'none',
      align: 'center',
      effect: 'none',
      animation: 'none',
      x: Math.max(14, Math.min(86, xPct)),
      y: Math.max(14, Math.min(84, yPct)),
      scale: 1,
      rotation: 0,
    };
    setItems((prev) => [...prev.slice(-30), newItem]);
    setSelected({ kind: 'sticker', id });
    setEditingTextId(id);
    setActiveSheet('none');
  };

  const handleAddRichSticker = (patch: Omit<StorySticker, 'id' | 'x' | 'y'>) => {
    const id = `stk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setItems((prev) => [
      ...prev.slice(-30),
      {
        ...patch,
        id,
        x: 50,
        y: 44 + Math.round(Math.random() * 14 - 7),
        scale: 1,
        rotation: 0,
      },
    ]);
    setSelected({ kind: 'sticker', id });
    setActiveSheet('none');
  };

  const handlePickMentionSticker = (friend: SocialUser) => {
    const uname = friend.username || friend.displayName.toLowerCase().replace(/\s+/g, '');
    handleAddRichSticker({
      kind: 'mention',
      mentionUserId: friend.id,
      mentionUsername: uname,
      text: `@${uname}`,
      pillStyle: 'neon',
    });
    setMentionedUserIds((prev) => (prev.includes(friend.id) ? prev : [...prev, friend.id]));
  };

  const handleQuickAddLocation = () => {
    const loc = window.prompt('Enter location name (e.g. Mumbai, India)');
    if (!loc || !loc.trim()) return;
    handleAddRichSticker({
      kind: 'location',
      locationName: loc.trim().slice(0, 40),
      pillStyle: 'white',
    });
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (editingMusicDraft) return;
    if (activeSheet !== 'none') {
      setActiveSheet('none');
      return;
    }
    if (e.target !== canvasRef.current && !(e.target as HTMLElement).dataset.canvasBg) {
      return;
    }
    if (editingTextId) {
      const current = items.find((i) => i.id === editingTextId);
      if (current?.kind === 'text' && !(current.text || '').trim()) {
        setItems((prev) => prev.filter((i) => i.id !== editingTextId));
      }
      setEditingTextId(null);
      setSelected(null);
      return;
    }
    if (selected) {
      setSelected(null);
      return;
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    addTextAt(xPct, yPct);
  };

  const handleAddEmoji = (emoji: string) => {
    const id = `em_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setItems((prev) => [
      ...prev.slice(-18),
      { id, kind: 'emoji', emoji, x: 32 + Math.round(Math.random() * 36), y: 30 + Math.round(Math.random() * 34), scale: 1, rotation: 0 },
    ]);
    setSelected({ kind: 'sticker', id });
    setActiveSheet('none');
  };

  const handleAddPillSticker = (tpl: (typeof PILL_TEMPLATES)[number]) => {
    if (tpl.id === 'music') {
      setActiveSheet('music');
      return;
    }
    const id = `pill_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setItems((prev) => [
      ...prev.slice(-18),
      {
        id,
        kind: 'pill',
        emoji: tpl.emoji,
        text: tpl.defaultText,
        color: tpl.color,
        x: 50,
        y: 44 + Math.round(Math.random() * 14 - 7),
        scale: 1,
        rotation: 0,
      },
    ]);
    setSelected({ kind: 'sticker', id });
    setEditingTextId(id);
    setActiveSheet('none');
  };

  // Selecting a song opens the FULL-CANVAS Instagram Music Editor immediately!
  const handlePickTrack = async (track: Track) => {
    const draft: StoryMusicData = {
      trackId: track.id,
      youtubeId: track.youtubeId,
      url: track.url && !track.url.startsWith('blob:') ? track.url : undefined,
      title: track.title,
      artist: track.artist || 'Unknown Artist',
      coverUrl: track.coverUrl,
      duration: track.duration || 180,
      startSec: 0,
      durationSec: 20,
      stickerStyle: music?.stickerStyle || 'card',
      themeColor: music?.themeColor || 'light',
      showLyrics: false,
      lyricExcerpt: undefined,
      x: music?.x ?? 50,
      y: music?.y ?? 58,
      scale: music?.scale ?? 1,
      rotation: music?.rotation ?? 0,
    };
    setActiveSheet('none');
    setEditingMusicDraft(draft);
    setAvailableLyricExcerpt(null);
    setLyricsLoading(true);
    try {
      const res = await fetchSyncedLyrics(track.title, track.artist || '', track.duration || 180);
      if (res?.lines?.length) {
        const excerpt = res.lines
          .slice(0, 2)
          .map((l) => l.text)
          .filter(Boolean)
          .join(' / ');
        if (excerpt) {
          setAvailableLyricExcerpt(excerpt);
          setEditingMusicDraft((prev) =>
            prev && prev.trackId === track.id ? { ...prev, lyricExcerpt: excerpt } : prev
          );
        }
      }
    } catch {
      // ignore lyrics lookup errors
    } finally {
      setLyricsLoading(false);
    }
  };

  // Pre-fill when launched from a mentioned friend's "Add to Your Story" button
  const didInitRepostRef = useRef(false);
  useEffect(() => {
    if (initialRepostStory && !didInitRepostRef.current) {
      didInitRepostRef.current = true;
      const authorName =
        initialRepostStory.author?.displayName ||
        initialRepostStory.author?.username ||
        'friend';
      if (initialRepostStory.music) {
        setMusic({ ...initialRepostStory.music, x: 50, y: 58 });
      }
      setItems([
        {
          id: `repost_lbl_${Date.now()}`,
          kind: 'pill',
          text: `REPOST · @${authorName.toUpperCase()}`,
          color: '#00f2ff',
          x: 50,
          y: 22,
          scale: 1,
          rotation: 0,
        },
        ...(initialRepostStory.textContent
          ? [
              {
                id: `repost_txt_${Date.now()}`,
                kind: 'text' as const,
                text: initialRepostStory.textContent,
                font: 'modern',
                fontSize: 26,
                color: '#ffffff',
                bgStyle: 'glass' as const,
                align: 'center' as const,
                x: 50,
                y: 44,
                scale: 1,
                rotation: 0,
              },
            ]
          : []),
      ]);
    }
  }, [initialRepostStory]);

  // Auto-open the Music Editor when launched from a song's "Add to Story" action
  const didInitTrackRef = useRef(false);
  useEffect(() => {
    if (initialTrack && !didInitTrackRef.current) {
      didInitTrackRef.current = true;
      void handlePickTrack(initialTrack);
    }
  }, [initialTrack]);

  const startDrag = (
    e: React.PointerEvent,
    kind: 'sticker' | 'music',
    origX: number,
    origY: number,
    id?: string
  ) => {
    if (kind === 'sticker' && editingTextId === id) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setSelected(kind === 'music' ? { kind: 'music' } : { kind: 'sticker', id: id! });
    setActiveSheet('none');
    dragStateRef.current = {
      kind,
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
      moved: false,
    };
  };

  const onDragMove = (e: React.PointerEvent) => {
    const d = dragStateRef.current;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!d || !rect) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      d.moved = true;
      setIsDraggingItem(true);
    }
    let nx = Math.max(8, Math.min(92, d.origX + (dx / rect.width) * 100));
    let ny = Math.max(8, Math.min(95, d.origY + (dy / rect.height) * 100));
    const nearX = Math.abs(nx - 50) < 3.2;
    const nearY = Math.abs(ny - 50) < 3.2;
    if (nearX) nx = 50;
    if (nearY) ny = 50;
    setSnapGuide({ x: nearX, y: nearY });
    setIsOverTrash(ny >= 84 && Math.abs(nx - 50) < 22);
    if (d.kind === 'music') {
      setMusic((prev) => (prev ? { ...prev, x: nx, y: ny } : prev));
    } else if (d.id) {
      setItems((prev) => prev.map((it) => (it.id === d.id ? { ...it, x: nx, y: ny } : it)));
    }
  };

  const endDrag = (kind: 'sticker' | 'music', id?: string, isEditable?: boolean) => {
    const d = dragStateRef.current;
    const droppedInTrash = isOverTrash && d?.moved;
    dragStateRef.current = null;
    setIsDraggingItem(false);
    setIsOverTrash(false);
    setSnapGuide({ x: false, y: false });
    if (droppedInTrash && d) {
      if (d.kind === 'music') setMusic(null);
      else if (d.id) setItems((prev) => prev.filter((it) => it.id !== d.id));
      setSelected(null);
      return;
    }
    if (d && !d.moved && kind === 'sticker' && id && isEditable) {
      setEditingTextId(id);
    }
  };

  const updateSelectedSticker = (patch: Partial<StorySticker>) => {
    if (selected?.kind !== 'sticker') return;
    setItems((prev) => prev.map((it) => (it.id === selected.id ? { ...it, ...patch } : it)));
  };

  const deleteSelected = () => {
    if (!selected) return;
    if (selected.kind === 'music') {
      setMusic(null);
    } else {
      setItems((prev) => prev.filter((it) => it.id !== selected.id));
      if (editingTextId === selected.id) setEditingTextId(null);
    }
    setSelected(null);
  };

  const selectedSticker =
    selected?.kind === 'sticker' ? items.find((i) => i.id === selected.id) || null : null;

  const handlePublish = async () => {
    setError(null);
    const cleanedItems = items.filter((it) => {
      if (it.kind === 'text' || it.kind === 'pill' || it.kind === 'hashtag') return Boolean((it.text || '').trim());
      if (it.kind === 'gif') return Boolean(it.gifUrl);
      if (it.kind === 'animated') return Boolean(it.animatedId);
      if (it.kind === 'mention') return Boolean(it.mentionUserId || it.mentionUsername);
      if (it.kind === 'location') return Boolean(it.locationName);
      if (it.kind === 'time') return Boolean(it.text);
      return Boolean(it.emoji);
    });
    if (!mediaFile && cleanedItems.length === 0 && !music) {
      setError('Click anywhere to add text, or add media / music.');
      return;
    }
    if (privacy === 'selected' && allowedUserIds.length === 0) {
      setError('Pick at least one friend for Close Friends.');
      setActiveSheet('privacy');
      return;
    }

    setPublishing(true);
    try {
      let mediaStoredName: string | undefined;
      let mediaMimeType: string | undefined;
      let mediaSizeBytes: number | undefined;

      if (mediaFile && mediaKind) {
        const uploaded = await uploadStoryMedia(mediaFile);
        mediaStoredName = uploaded.mediaStoredName;
        mediaMimeType = uploaded.mediaMimeType;
        mediaSizeBytes = uploaded.mediaSizeBytes;
      }

      const storyType = mediaKind || (music && cleanedItems.length === 0 ? 'music' : 'text');
      const summaryText = cleanedItems
        .filter((i) => i.kind === 'text')
        .map((i) => i.text)
        .join(' · ')
        .slice(0, 200);

      await createStory({
        type: storyType,
        mediaStoredName,
        mediaMimeType,
        mediaSizeBytes,
        textContent: summaryText || undefined,
        backgroundStyle: activeBg.css,
        stickers: cleanedItems,
        music: music
          ? {
              ...music,
              showLyrics: music.stickerStyle === 'lyrics' || music.showLyrics,
              lyricExcerpt: availableLyricExcerpt || music.lyricExcerpt,
            }
          : undefined,
        privacy,
        allowedUserIds: privacy === 'selected' ? allowedUserIds : [],
        mentionedUserIds,
        allowMentionRepost,
        repostOfStoryId: initialRepostStory?.id,
        repostAuthorName: initialRepostStory?.author?.displayName || initialRepostStory?.author?.username,
      });
      onCreated();
      onClose();
    } catch (e: any) {
      setError(e.message || 'Could not publish story.');
    } finally {
      setPublishing(false);
    }
  };

  const isEmpty = !mediaPreviewUrl && items.length === 0 && !music;
  const filteredPills = PILL_TEMPLATES.filter(
    (p) => !stickerSearch.trim() || p.label.toLowerCase().includes(stickerSearch.toLowerCase())
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[150] bg-black/92 backdrop-blur-xl flex items-center justify-center p-2 md:p-4"
    >
      <style>{customScrollCss}</style>

      <motion.div
        initial={{ scale: 0.96, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.96, y: 12 }}
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col items-center gap-3 w-full max-w-[410px]"
      >
        {/* Main 9:16 Interactive Instagram Canvas */}
        <div
          ref={canvasRef}
          onClick={handleCanvasClick}
          onPointerMove={onDragMove}
          onPointerUp={() => endDrag('sticker')}
          className="relative w-full h-[78dvh] max-h-[700px] aspect-[9/16] rounded-[28px] overflow-hidden border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.9)] select-none touch-none"
          style={{ background: mediaPreviewUrl ? '#05060a' : activeBg.css }}
        >
          {/* Background Media */}
          {mediaKind === 'image' && mediaPreviewUrl && (
            <img src={mediaPreviewUrl} alt="" data-canvas-bg="1" draggable={false} className="absolute inset-0 w-full h-full object-cover" />
          )}
          {mediaKind === 'video' && mediaPreviewUrl && (
            <video src={mediaPreviewUrl} data-canvas-bg="1" className="absolute inset-0 w-full h-full object-cover" autoPlay muted loop playsInline />
          )}
          {!mediaPreviewUrl && music?.coverUrl && (
            <img src={music.coverUrl} alt="" data-canvas-bg="1" draggable={false} referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover opacity-30 blur-xl scale-110 pointer-events-none" />
          )}

          <div data-canvas-bg="1" className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/55" />

          {/* Top-Left Close / Clear Media */}
          <div className="absolute top-3.5 left-3.5 z-40 flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-md text-white flex items-center justify-center cursor-pointer border border-white/15"
              aria-label="Close"
            >
              <X size={18} />
            </button>
            {mediaPreviewUrl && (
              <button
                type="button"
                onClick={clearMedia}
                title="Remove photo/video"
                className="px-2.5 h-9 rounded-full bg-black/45 hover:bg-rose-500/45 backdrop-blur-md text-white/90 text-[11px] font-semibold flex items-center gap-1 cursor-pointer border border-white/15"
              >
                <Trash2 size={13} /> Media
              </button>
            )}
          </div>

          {/* Center Snap Guides (Instagram style) */}
          {snapGuide.x && (
            <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px border-l border-dashed border-pink-400/80 z-30 pointer-events-none" />
          )}
          {snapGuide.y && (
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px border-t border-dashed border-pink-400/80 z-30 pointer-events-none" />
          )}

          {/* Drag-to-Trash Drop Zone */}
          <AnimatePresence>
            {isDraggingItem && (
              <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: isOverTrash ? 1.18 : 1 }}
                exit={{ opacity: 0, y: 18 }}
                className="absolute bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
              >
                <div
                  className={`w-12 h-12 rounded-full flex items-center justify-center border-2 transition-colors ${
                    isOverTrash
                      ? 'bg-rose-500 border-rose-200 text-white shadow-[0_0_24px_rgba(244,63,94,0.8)]'
                      : 'bg-black/60 border-white/40 text-white/90'
                  }`}
                >
                  <Trash2 size={20} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Right-Side Instagram Labeled Vertical Toolbar */}
          {!editingTextId && (
          <div className="absolute top-3.5 right-3 z-40 flex flex-col items-end gap-2">
            {[
              { label: 'Text', onClick: () => addTextAt(50, 40), icon: <span className="font-black text-[13px]">Aa</span>, active: false },
              { label: 'Stickers', onClick: () => setActiveSheet((s) => (s === 'stickers' ? 'none' : 'stickers')), icon: <Smile size={17} />, active: activeSheet === 'stickers' },
              { label: mentionedUserIds.length > 0 ? `Mention (${mentionedUserIds.length})` : 'Mention', onClick: () => { setMentionMode('hidden'); setActiveSheet((s) => (s === 'mentions' ? 'none' : 'mentions')); }, icon: <AtSign size={17} />, active: activeSheet === 'mentions' || mentionedUserIds.length > 0 },
              { label: 'Music', onClick: () => (music ? setEditingMusicDraft(music) : setActiveSheet('music')), icon: <Music size={17} />, active: Boolean(music) },
              { label: 'Media', onClick: () => fileInputRef.current?.click(), icon: <ImageIcon size={17} />, active: Boolean(mediaPreviewUrl) },
            ].map((tool) => (
              <button
                key={tool.label}
                type="button"
                onClick={tool.onClick}
                className="flex items-center gap-2 group cursor-pointer"
              >
                <span className="text-[11px] font-semibold text-white/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] opacity-85 group-hover:opacity-100">
                  {tool.label}
                </span>
                <span
                  className={`w-9 h-9 rounded-full backdrop-blur-md flex items-center justify-center border transition-transform group-hover:scale-105 ${
                    tool.active
                      ? 'bg-gradient-to-tr from-pink-500 to-purple-600 text-white border-pink-300'
                      : 'bg-black/45 hover:bg-black/70 text-white border-white/15'
                  }`}
                >
                  {tool.icon}
                </span>
              </button>
            ))}

            {!mediaPreviewUrl && (
              <button
                type="button"
                onClick={() => setBgIndex((i) => (i + 1) % STORY_BACKGROUNDS.length)}
                className="flex items-center gap-2 group cursor-pointer"
                title={`Background: ${activeBg.label}`}
              >
                <span className="text-[11px] font-semibold text-white/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] opacity-85">BG</span>
                <span className="w-9 h-9 rounded-full border-2 border-white/85 shadow-lg group-hover:scale-105 transition-transform" style={{ background: activeBg.css }} />
              </button>
            )}
            <input ref={fileInputRef} type="file" accept="image/*,video/*" onChange={handleFileChange} className="hidden" />
          </div>
          )}

          {/* Empty Canvas Hint */}
          {isEmpty && (
            <div data-canvas-bg="1" className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-10 text-center gap-2 z-10">
              <Type size={28} className="text-white/45" />
              <p className="text-base font-bold text-white/70">Tap anywhere to add text</p>
              <p className="text-[11px] text-white/45">Or add stickers, music, photo, or video</p>
            </div>
          )}

          {/* Draggable Canvas Items: Rich Text, Mentions, Locations, GIFs, Animated Stickers & Emojis */}
          {items.map((item) => {
            const isSel = selected?.kind === 'sticker' && selected.id === item.id;
            const isEditing = editingTextId === item.id;
            const kind = item.kind || (item.emoji ? 'emoji' : 'text');

            if (kind === 'text' && isEditing) {
              const fontDef = getStoryFontDef(item.font);
              const effectCls = getStoryEffectClass(item.effect);
              const bgCss = getTextBgStyle(item.bgStyle, item.color || '#ffffff');
              return (
                <div
                  key={item.id}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute z-30 max-w-[82%]"
                  style={{
                    left: `${item.x}%`,
                    top: `${item.y}%`,
                    transform: `translate(-50%, -50%) scale(${item.scale || 1}) rotate(${item.rotation || 0}deg)`,
                  }}
                >
                  <textarea
                    autoFocus
                    rows={Math.max(1, (item.text || '').split('\n').length)}
                    value={item.text || ''}
                    placeholder="Type..."
                    onChange={(e) => updateSelectedSticker({ text: e.target.value })}
                    className={`min-w-[140px] max-w-[270px] resize-none outline-none leading-tight bg-transparent ${fontDef.className} ${effectCls}`}
                    style={{
                      fontFamily: fontDef.fontFamily,
                      fontSize: `${item.fontSize || 28}px`,
                      color: item.color || '#ffffff',
                      textAlign: item.align || 'center',
                      caretColor: '#00f2ff',
                      textShadow:
                        item.bgStyle === 'none' && !item.effect
                          ? '0 3px 16px rgba(0,0,0,0.75)'
                          : undefined,
                      ...bgCss,
                    }}
                  />
                </div>
              );
            }

            if (kind === 'pill' && isEditing) {
              return (
                <div
                  key={item.id}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute z-30"
                  style={{
                    left: `${item.x}%`,
                    top: `${item.y}%`,
                    transform: `translate(-50%, -50%) scale(${item.scale || 1}) rotate(${item.rotation || 0}deg)`,
                  }}
                >
                  <div className="px-3.5 py-1.5 rounded-full bg-black/75 border border-pink-400/60 shadow-xl">
                    <input
                      autoFocus
                      value={item.text || ''}
                      onChange={(e) => updateSelectedSticker({ text: e.target.value.toUpperCase() })}
                      onBlur={() => setEditingTextId(null)}
                      className="w-32 bg-transparent outline-none text-xs font-extrabold tracking-wide uppercase text-center"
                      style={{ color: item.color || '#ec4899' }}
                    />
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                onPointerDown={(e) => startDrag(e, 'sticker', item.x, item.y, item.id)}
                onPointerUp={() => endDrag('sticker', item.id, kind === 'text' || kind === 'pill')}
                onClick={(e) => e.stopPropagation()}
                className={`absolute z-20 cursor-grab active:cursor-grabbing ${
                  isSel && !isDraggingItem ? 'ring-2 ring-[#00f2ff]/80 ring-offset-2 ring-offset-transparent rounded-2xl' : ''
                }`}
                style={{
                  left: `${item.x}%`,
                  top: `${item.y}%`,
                  transform: `translate(-50%, -50%) scale(${item.scale || 1}) rotate(${item.rotation || 0}deg)`,
                }}
              >
                <StoryStickerView sticker={item} />
              </div>
            );
          })}

          {/* Draggable Music Sticker */}
          {music && (
            <div
              onPointerDown={(e) => startDrag(e, 'music', music.x ?? 50, music.y ?? 58)}
              onPointerUp={() => endDrag('music')}
              onClick={(e) => e.stopPropagation()}
              className={`absolute z-30 cursor-grab active:cursor-grabbing ${
                selected?.kind === 'music' ? 'ring-2 ring-pink-400/90 ring-offset-2 ring-offset-transparent rounded-2xl' : ''
              }`}
              style={{
                left: `${music.x ?? 50}%`,
                top: `${music.y ?? 58}%`,
                transform: `translate(-50%, -50%) scale(${music.scale ?? 1}) rotate(${music.rotation ?? 0}deg)`,
              }}
            >
              <StoryMusicSticker music={music} showMusicOnlyBadge />
            </div>
          )}

          {/* Full Instagram Text Editor Bar (Fonts, Size Slider, Effects, Animations, Color Wheel) */}
          {editingTextId && selectedSticker?.kind === 'text' && !editingMusicDraft && (
            <StoryTextEditorBar
              sticker={selectedSticker}
              onUpdate={updateSelectedSticker}
              onDone={() => {
                if (!(selectedSticker.text || '').trim()) {
                  setItems((prev) => prev.filter((x) => x.id !== selectedSticker.id));
                  setSelected(null);
                }
                setEditingTextId(null);
              }}
              onOpenMention={() => {
                setEditingTextId(null);
                setMentionMode('sticker');
                setActiveSheet('mentions');
              }}
              onOpenLocation={() => {
                setEditingTextId(null);
                handleQuickAddLocation();
              }}
            />
          )}

          {/* Contextual Floating Inspector (when layer selected & not actively typing) */}
          <AnimatePresence>
            {selected && !editingTextId && !isDraggingItem && activeSheet === 'none' && !editingMusicDraft && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-3 left-2.5 right-2.5 z-40 rounded-2xl bg-black/78 backdrop-blur-xl border border-white/15 p-2 space-y-2"
              >
                {selectedSticker && (
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      {selectedSticker.kind === 'text' && (
                        <button
                          type="button"
                          onClick={() => setEditingTextId(selectedSticker.id)}
                          className="px-2.5 py-1 rounded-lg bg-pink-500/25 hover:bg-pink-500/40 text-[10px] font-bold text-pink-200 cursor-pointer"
                        >
                          Edit Text
                        </button>
                      )}
                      {['mention', 'location', 'time', 'hashtag'].includes(selectedSticker.kind || '') && (
                        <button
                          type="button"
                          onClick={() => {
                            const order: ('neon' | 'white' | 'glass' | 'solid')[] = ['neon', 'white', 'glass', 'solid'];
                            const cur = selectedSticker.pillStyle || 'neon';
                            updateSelectedSticker({ pillStyle: order[(order.indexOf(cur) + 1) % order.length] });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/20 text-[10px] font-bold text-white cursor-pointer"
                        >
                          Style
                        </button>
                      )}
                      {!selectedSticker.kind?.match(/text|mention|location|time|hashtag/) && (
                        <span className="text-[10px] text-white/65 font-semibold px-1 capitalize">{selectedSticker.kind}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => updateSelectedSticker({ scale: Math.max(0.5, Number(((selectedSticker.scale || 1) - 0.15).toFixed(2))) })} className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"><Minus size={11} /></button>
                      <button type="button" onClick={() => updateSelectedSticker({ scale: Math.min(2.4, Number(((selectedSticker.scale || 1) + 0.15).toFixed(2))) })} className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"><Plus size={11} /></button>
                      <button type="button" onClick={() => updateSelectedSticker({ rotation: (selectedSticker.rotation || 0) - 10 })} className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"><RotateCcw size={11} /></button>
                      <button type="button" onClick={() => updateSelectedSticker({ rotation: (selectedSticker.rotation || 0) + 10 })} className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"><RotateCw size={11} /></button>
                      <button type="button" onClick={deleteSelected} className="p-1.5 rounded-lg bg-rose-500/25 text-rose-300 cursor-pointer"><Trash2 size={12} /></button>
                    </div>
                  </div>
                )}

                {selected.kind === 'music' && music && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      {MUSIC_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setMusic({ ...music, stickerStyle: st.id, showLyrics: st.id === 'lyrics' })}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer border ${
                            music.stickerStyle === st.id
                              ? 'bg-pink-500 text-white border-pink-300'
                              : 'bg-white/10 text-white/70 border-transparent hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingMusicDraft(music)}
                        className="px-2.5 py-1 rounded-lg bg-pink-500/25 hover:bg-pink-500/40 text-[10px] font-bold text-pink-200 flex items-center gap-1 cursor-pointer"
                      >
                        <SlidersHorizontal size={11} /> Edit Clip
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSheet('music')}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white/85 cursor-pointer"
                      >
                        Change
                      </button>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => setMusic({ ...music, scale: Math.max(0.6, Number(((music.scale ?? 1) - 0.12).toFixed(2))) })} className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"><Minus size={11} /></button>
                        <button type="button" onClick={() => setMusic({ ...music, scale: Math.min(1.6, Number(((music.scale ?? 1) + 0.12).toFixed(2))) })} className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"><Plus size={11} /></button>
                        <button type="button" onClick={() => setMusic({ ...music, rotation: (music.rotation ?? 0) - 8 })} className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"><RotateCcw size={11} /></button>
                        <button type="button" onClick={() => setMusic({ ...music, rotation: (music.rotation ?? 0) + 8 })} className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"><RotateCw size={11} /></button>
                        <button type="button" onClick={deleteSelected} className="p-1.5 rounded-lg bg-rose-500/25 text-rose-300 cursor-pointer"><Trash2 size={12} /></button>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Instagram Music Picker Sheet (Image 7) */}
          <AnimatePresence>
            {activeSheet === 'music' && (
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-0 h-[76%] bg-[#14151e]/98 backdrop-blur-lg border-t border-white/15 rounded-t-3xl px-4 pt-2.5 pb-4 z-50 flex flex-col gap-3"
              >
                <div className="w-10 h-1 rounded-full bg-white/25 mx-auto shrink-0" />
                <div className="relative shrink-0">
                  <Search size={15} className="absolute left-3.5 top-2.5 text-white/40" />
                  <input
                    type="text"
                    autoFocus
                    value={musicSearch}
                    onChange={(e) => setMusicSearch(e.target.value)}
                    placeholder="Search..."
                    className="w-full pl-9 pr-4 py-2 rounded-xl bg-white/[0.08] text-xs text-white placeholder-white/40 outline-none focus:ring-1 focus:ring-pink-500/60"
                  />
                </div>

                {/* Clean Filter Tabs: For you / Saved / PlayMe Music */}
                <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto scrollbar-none">
                  {([
                    { id: 'foryou', label: 'For you' },
                    { id: 'saved', label: 'Saved' },
                    { id: 'cloud', label: 'PlayMe Music' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMusicTab(tab.id)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                        musicTab === tab.id
                          ? 'bg-white text-black'
                          : 'bg-white/[0.08] text-white/70 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Track List (sleek dark scrollbar — no bright white bar!) */}
                <div className="flex-1 overflow-y-auto story-dark-scroll space-y-1 pr-1">
                  {musicLoading && (
                    <div className="py-4 text-center text-pink-400 text-xs flex items-center justify-center gap-1.5">
                      <Loader2 size={14} className="animate-spin" /> Searching PlayMe Music...
                    </div>
                  )}
                  {!musicLoading && displayedMusicList.length === 0 && (
                    <p className="py-10 text-center text-xs text-white/45">
                      {musicTab === 'saved' ? 'No saved favorites yet.' : 'Type a song or artist to search PlayMe Music.'}
                    </p>
                  )}
                  {displayedMusicList.map((t) => {
                    const liked = isFavorite(t.id);
                    const dur = formatTrackDur(t.duration);
                    return (
                      <div
                        key={t.id}
                        onClick={() => handlePickTrack(t)}
                        className="p-2 rounded-xl hover:bg-white/[0.08] flex items-center gap-3 cursor-pointer transition-colors"
                      >
                        <img src={t.coverUrl} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0 bg-white/5" referrerPolicy="no-referrer" />
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-semibold text-white truncate">{t.title}</p>
                          <p className="text-[11px] text-white/50 truncate">
                            {t.artist}{dur ? ` • ${dur}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(t.id, t);
                          }}
                          title={liked ? 'Remove from Saved' : 'Save song'}
                          className="p-2 rounded-full text-white/60 hover:text-white cursor-pointer"
                        >
                          <Bookmark size={16} className={liked ? 'fill-white text-white' : ''} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Upgraded Instagram Stickers, GIFs & Emojis Drawer */}
          <AnimatePresence>
            {activeSheet === 'stickers' && (
              <StoryStickerDrawer
                onClose={() => setActiveSheet('none')}
                onAddSticker={handleAddRichSticker}
                onOpenMention={() => {
                  setMentionMode('sticker');
                  setActiveSheet('mentions');
                }}
                onOpenMusic={() => {
                  if (music) {
                    setActiveSheet('none');
                    setEditingMusicDraft(music);
                  } else {
                    setActiveSheet('music');
                  }
                }}
              />
            )}
          </AnimatePresence>

          {/* Instagram Hidden & Visible Friend Mentions Sheet */}
          <AnimatePresence>
            {activeSheet === 'mentions' && (
              <StoryMentionSheet
                contacts={contacts}
                mode={mentionMode}
                selectedIds={mentionedUserIds}
                allowRepost={allowMentionRepost}
                onToggleRepost={setAllowMentionRepost}
                onConfirmHidden={(ids) => {
                  setMentionedUserIds(ids);
                  setActiveSheet('none');
                }}
                onPickStickerFriend={handlePickMentionSticker}
                onClose={() => setActiveSheet('none')}
              />
            )}
          </AnimatePresence>

          {/* Privacy / Audience Sheet */}
          <AnimatePresence>
            {activeSheet === 'privacy' && (
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-0 max-h-[55%] bg-[#14151e]/98 backdrop-blur-lg border-t border-white/15 rounded-t-3xl px-4 pt-2.5 pb-4 z-50 flex flex-col gap-3"
              >
                <div className="w-10 h-1 rounded-full bg-white/25 mx-auto shrink-0" />
                <span className="text-xs font-bold text-white text-center">Story Audience</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { id: 'everyone', label: 'Everyone', icon: Globe },
                    { id: 'friends', label: 'Friends', icon: Users },
                    { id: 'selected', label: 'Close Friends', icon: Star },
                  ] as const).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPrivacy(id)}
                      className={`py-2 px-1.5 rounded-xl text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer border ${
                        privacy === id
                          ? id === 'selected'
                            ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50'
                            : 'bg-pink-500/25 text-pink-200 border-pink-400/50'
                          : 'bg-white/5 text-white/55 border-white/10'
                      }`}
                    >
                      <Icon size={12} /> {label}
                    </button>
                  ))}
                </div>
                {privacy === 'selected' && (
                  <div className="overflow-y-auto story-dark-scroll space-y-1 max-h-36">
                    {contacts.length === 0 ? (
                      <p className="text-[11px] text-white/45 italic text-center py-3">Add friends first to choose Close Friends.</p>
                    ) : (
                      contacts.map((c) => {
                        const checked = allowedUserIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setAllowedUserIds((prev) =>
                                checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                              )
                            }
                            className={`w-full px-3 py-1.5 rounded-xl flex items-center justify-between text-xs cursor-pointer ${
                              checked ? 'bg-emerald-500/20 text-white' : 'hover:bg-white/5 text-white/70'
                            }`}
                          >
                            <span className="truncate">{c.displayName}</span>
                            {checked && <Check size={13} className="text-emerald-400" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* FULL-CANVAS INSTAGRAM MUSIC EDITOR (Images 2–5) */}
          <AnimatePresence>
            {editingMusicDraft && (
              <StoryMusicEditor
                initialMusic={editingMusicDraft}
                backgroundCss={activeBg.css}
                mediaPreviewUrl={mediaPreviewUrl}
                mediaKind={mediaKind}
                lyricsLoading={lyricsLoading}
                onCancel={() => setEditingMusicDraft(null)}
                onDone={(finalMusic) => {
                  setMusic({
                    ...finalMusic,
                    lyricExcerpt: availableLyricExcerpt || finalMusic.lyricExcerpt,
                  });
                  setSelected({ kind: 'music' });
                  setEditingMusicDraft(null);
                }}
              />
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Instagram Action Bar (Image 8): [Your story] [Close Friends] [>] */}
        {error && <p className="text-xs text-rose-400 font-medium">{error}</p>}
        <div className="w-full flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => setPrivacy((p) => (p === 'everyone' ? 'friends' : 'everyone'))}
            className={`flex-1 py-2.5 px-3 rounded-full border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              privacy !== 'selected'
                ? 'bg-white/15 border-white/25 text-white'
                : 'bg-white/[0.06] border-white/10 text-white/65'
            }`}
          >
            {privacy === 'everyone' ? <Globe size={13} className="text-[#00f2ff]" /> : <Users size={13} className="text-pink-300" />}
            <span>{privacy === 'everyone' ? 'Everyone' : 'Your story'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPrivacy('selected');
              setActiveSheet('privacy');
            }}
            className={`flex-1 py-2.5 px-3 rounded-full border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              privacy === 'selected'
                ? 'bg-emerald-500/25 border-emerald-400/55 text-emerald-200'
                : 'bg-white/[0.06] border-white/10 text-white/75 hover:bg-white/10'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center text-white shrink-0">
              <Star size={10} fill="currentColor" />
            </span>
            <span>Close Friends</span>
          </button>

          <button
            type="button"
            disabled={publishing}
            onClick={handlePublish}
            title="Share to Story"
            className="w-11 h-11 rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 hover:brightness-110 active:scale-95 text-white flex items-center justify-center shadow-[0_0_24px_rgba(236,72,153,0.45)] cursor-pointer disabled:opacity-50 shrink-0"
          >
            {publishing ? <Loader2 size={18} className="animate-spin" /> : <ChevronRight size={22} strokeWidth={2.5} />}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
