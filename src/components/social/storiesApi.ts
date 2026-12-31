import type { SocialUser } from './SocialTypes';

export type StoryType = 'text' | 'image' | 'video' | 'music';
export type StoryPrivacy = 'everyone' | 'friends' | 'selected';
export type StoryStickerStyle = 'card' | 'cover' | 'compact' | 'vinyl' | 'minimal' | 'lyrics' | 'none';
export type StoryMusicTheme = 'dark' | 'light' | 'pink' | 'purple' | 'cyan';

export type StoryTextEffect = 'none' | 'glitter' | 'glitch' | 'sparkle' | 'neon' | 'shimmer' | 'pixel';
export type StoryTextAnimation = 'none' | 'typewriter' | 'pop' | 'jump' | 'fade' | 'slide';

export interface StorySticker {
  id: string;
  kind?:
    | 'emoji'
    | 'text'
    | 'pill'
    | 'mention'
    | 'location'
    | 'time'
    | 'hashtag'
    | 'gif'
    | 'animated';
  emoji?: string;
  text?: string;
  font?: string;
  fontSize?: number; // px base size 16..56
  color?: string;
  bgStyle?: 'none' | 'glass' | 'solid';
  align?: 'left' | 'center' | 'right';
  effect?: StoryTextEffect;
  animation?: StoryTextAnimation;
  mentionUserId?: string;
  mentionUsername?: string;
  locationName?: string;
  gifUrl?: string;
  animatedId?: string;
  pillStyle?: 'neon' | 'solid' | 'glass' | 'white';
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  scale?: number;
  rotation?: number; // degrees
}

export interface StoryMusicData {
  trackId: string;
  youtubeId?: string;
  url?: string;
  title: string;
  artist: string;
  coverUrl?: string;
  duration: number;
  startSec: number;
  durationSec: number; // 15..30
  stickerStyle: StoryStickerStyle;
  themeColor?: StoryMusicTheme;
  showLyrics: boolean;
  lyricExcerpt?: string;
  x?: number; // percentage 0..100
  y?: number; // percentage 0..100
  scale?: number;
  rotation?: number; // degrees
}

export interface StoryItem {
  id: string;
  userId: string;
  author: SocialUser | null;
  type: StoryType;
  mediaUrl?: string;
  mediaMimeType?: string;
  mediaSizeBytes?: number;
  textContent?: string;
  backgroundStyle?: string;
  fontStyle?: string;
  stickers: StorySticker[];
  caption?: string;
  music?: StoryMusicData;
  privacy: StoryPrivacy;
  allowedUserIds?: string[];
  mentionedUserIds?: string[];
  mentionedUsers?: SocialUser[];
  allowMentionRepost?: boolean;
  isMentionedMe?: boolean;
  repostOfStoryId?: string;
  repostAuthorName?: string;
  createdAt: string;
  expiresAt: string;
  isViewed: boolean;
  myReaction: string | null;
  reactions: { emoji: string; userIds: string[] }[];
  viewCount?: number;
}

export interface StoryGroup {
  userId: string;
  user: SocialUser | null;
  isMe: boolean;
  hasUnseen: boolean;
  isMuted: boolean;
  isHiddenFrom: boolean;
  latestAt: string;
  stories: StoryItem[];
}

export interface StoryViewerEntry {
  user: SocialUser | null;
  viewedAt: string;
  reaction: string | null;
}

export interface MusicNote {
  userId: string;
  user: SocialUser | null;
  noteText: string;
  track?: {
    id: string;
    title: string;
    artist: string;
    coverUrl?: string;
    youtubeId?: string;
    url?: string;
    duration?: number;
  };
  isLive: boolean;
  updatedAt: string;
  expiresAt: string;
}

export interface StoryGifResult {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem('playme_auth_token');
  } catch {
    return null;
  }
}

export function getStoryMediaSrc(mediaUrl?: string): string | undefined {
  if (!mediaUrl) return undefined;
  const token = getAuthToken();
  if (!token) return mediaUrl;
  const sep = mediaUrl.includes('?') ? '&' : '?';
  return `${mediaUrl}${sep}token=${encodeURIComponent(token)}`;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof Blob) && !(options.body instanceof ArrayBuffer) && options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchStories(): Promise<{
  groups: StoryGroup[];
  mutedUserIds: string[];
  hiddenFromUserIds: string[];
}> {
  return apiFetch('/api/social/stories');
}

export async function uploadStoryMedia(file: File): Promise<{
  mediaStoredName: string;
  mediaMimeType: string;
  mediaSizeBytes: number;
  kind: 'image' | 'video';
}> {
  const token = getAuthToken();
  const res = await fetch('/api/social/stories/upload', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Media upload failed');
  return data;
}

export async function createStory(payload: {
  type: StoryType;
  mediaStoredName?: string;
  mediaMimeType?: string;
  mediaSizeBytes?: number;
  textContent?: string;
  backgroundStyle?: string;
  fontStyle?: string;
  stickers?: StorySticker[];
  caption?: string;
  music?: StoryMusicData;
  privacy: StoryPrivacy;
  allowedUserIds?: string[];
  mentionedUserIds?: string[];
  allowMentionRepost?: boolean;
  repostOfStoryId?: string;
  repostAuthorName?: string;
}): Promise<{ story: StoryItem }> {
  return apiFetch('/api/social/stories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function searchStoryGifs(query: string): Promise<{
  provider: 'giphy' | 'tenor' | 'none';
  gifs: StoryGifResult[];
}> {
  return apiFetch(`/api/social/stories/gifs?q=${encodeURIComponent(query || '')}`);
}

export async function markStoryViewed(storyId: string): Promise<void> {
  await apiFetch(`/api/social/stories/${encodeURIComponent(storyId)}/view`, {
    method: 'POST',
  });
}

export async function fetchStoryViewers(storyId: string): Promise<{
  storyId: string;
  viewCount: number;
  viewers: StoryViewerEntry[];
}> {
  return apiFetch(`/api/social/stories/${encodeURIComponent(storyId)}/viewers`);
}

export async function reactToStory(storyId: string, emoji: string | null): Promise<{ emoji: string | null }> {
  return apiFetch(`/api/social/stories/${encodeURIComponent(storyId)}/react`, {
    method: 'POST',
    body: JSON.stringify({ emoji }),
  });
}

export async function updateStoryPrivacy(
  storyId: string,
  privacy: StoryPrivacy,
  allowedUserIds: string[] = []
): Promise<void> {
  await apiFetch(`/api/social/stories/${encodeURIComponent(storyId)}/privacy`, {
    method: 'PATCH',
    body: JSON.stringify({ privacy, allowedUserIds }),
  });
}

export async function deleteStory(storyId: string): Promise<void> {
  await apiFetch(`/api/social/stories/${encodeURIComponent(storyId)}`, {
    method: 'DELETE',
  });
}

export async function setStoryPreference(
  targetUserId: string,
  prefs: { muted?: boolean; hiddenFrom?: boolean }
): Promise<{ muted: boolean; hiddenFrom: boolean }> {
  return apiFetch(`/api/social/stories/preferences/${encodeURIComponent(targetUserId)}`, {
    method: 'POST',
    body: JSON.stringify(prefs),
  });
}

export async function replyToStory(
  storyId: string,
  text: string
): Promise<{ chatId: string }> {
  return apiFetch(`/api/social/stories/${encodeURIComponent(storyId)}/reply`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function fetchMusicNotes(): Promise<{ notes: MusicNote[] }> {
  return apiFetch('/api/social/notes');
}

export async function saveMusicNote(payload: {
  noteText: string;
  track?: MusicNote['track'] | null;
  isLive: boolean;
}): Promise<{ note: MusicNote }> {
  return apiFetch('/api/social/notes', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteMusicNote(): Promise<void> {
  await apiFetch('/api/social/notes', { method: 'DELETE' });
}

export const STORY_BACKGROUNDS = [
  { id: 'neon-pink', label: 'Neon Pink', css: 'linear-gradient(135deg, #2d0a31 0%, #7c1d6f 48%, #ec4899 100%)' },
  { id: 'midnight-violet', label: 'Midnight Violet', css: 'linear-gradient(135deg, #0b1026 0%, #3b0764 52%, #a855f7 100%)' },
  { id: 'cyber-cyan', label: 'Cyber Cyan', css: 'linear-gradient(135deg, #04131c 0%, #0e7490 50%, #00f2ff 100%)' },
  { id: 'sunset-pulse', label: 'Sunset Pulse', css: 'linear-gradient(135deg, #1f0a1d 0%, #9d174d 45%, #f97316 100%)' },
  { id: 'aurora-night', label: 'Aurora', css: 'linear-gradient(135deg, #090d16 0%, #1e1b4b 45%, #db2777 100%)' },
  { id: 'obsidian', label: 'Obsidian', css: 'linear-gradient(160deg, #050508 0%, #171723 55%, #0c0c14 100%)' },
  { id: 'emerald-glow', label: 'Emerald', css: 'linear-gradient(135deg, #022c22 0%, #047857 52%, #10b981 100%)' },
  { id: 'solar-gold', label: 'Solar', css: 'linear-gradient(135deg, #1c1917 0%, #b45309 48%, #facc15 100%)' },
];

export interface StoryFontDef {
  id: string;
  label: string;
  fontFamily: string;
  className: string;
}

export const STORY_FONTS: StoryFontDef[] = [
  { id: 'modern', label: 'Modern', fontFamily: '"Poppins", sans-serif', className: 'font-extrabold tracking-tight' },
  { id: 'classic', label: 'Classic', fontFamily: '"Playfair Display", serif', className: 'font-bold tracking-normal' },
  { id: 'signature', label: 'Signature', fontFamily: '"Caveat", cursive', className: 'font-bold tracking-wide' },
  { id: 'strong', label: 'Strong', fontFamily: '"Anton", sans-serif', className: 'uppercase tracking-wide' },
  { id: 'typewriter', label: 'Typewriter', fontFamily: '"Special Elite", monospace', className: 'tracking-wide' },
  { id: 'meme', label: 'Meme', fontFamily: '"Bebas Neue", sans-serif', className: 'uppercase tracking-wider' },
  { id: 'elegant', label: 'Elegant', fontFamily: '"Cormorant Garamond", serif', className: 'italic font-bold tracking-wide' },
  { id: 'poster', label: 'Poster', fontFamily: '"Abril Fatface", serif', className: 'tracking-tight' },
  { id: 'bubble', label: 'Bubble', fontFamily: '"Fredoka", sans-serif', className: 'font-bold tracking-normal' },
  { id: 'deco', label: 'Deco', fontFamily: '"Righteous", sans-serif', className: 'tracking-wider' },
  { id: 'squeeze', label: 'Squeeze', fontFamily: '"Oswald", sans-serif', className: 'font-bold uppercase tracking-tight' },
  { id: 'directional', label: 'Directional', fontFamily: '"Bungee", sans-serif', className: 'uppercase tracking-wider' },
  { id: 'literature', label: 'Literature', fontFamily: '"Cormorant Garamond", serif', className: 'font-semibold tracking-normal' },
  { id: 'arcade', label: 'Arcade', fontFamily: '"Press Start 2P", monospace', className: 'tracking-normal' },
  { id: 'dazzle', label: 'Dazzle', fontFamily: '"Lobster", cursive', className: 'tracking-wide' },
  { id: 'doze', label: 'Doze', fontFamily: '"Pacifico", cursive', className: 'tracking-wide' },
];

export const STORY_TEXT_EFFECTS: { id: StoryTextEffect; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'glitter', label: 'Glitter' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'sparkle', label: 'Sparkle' },
  { id: 'neon', label: 'Neon' },
  { id: 'shimmer', label: 'Shimmer' },
  { id: 'pixel', label: 'Pixel' },
];

export const STORY_TEXT_ANIMATIONS: { id: StoryTextAnimation; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'pop', label: 'Pop' },
  { id: 'jump', label: 'Jump' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide', label: 'Slide' },
];

export interface StoryAnimatedStickerDef {
  id: string;
  label: string;
  keywords: string;
  kind: 'eq' | 'emoji-anim' | 'badge-anim';
  emoji?: string;
  animClass?: string;
  text?: string;
  gradient?: string;
}

export const STORY_ANIMATED_STICKERS: StoryAnimatedStickerDef[] = [
  { id: 'eq-neon', label: 'Beat Bars', keywords: 'music sound wave eq neon beat', kind: 'eq' },
  { id: 'heart-beat', label: 'Love Beat', keywords: 'love heart pulse pink', kind: 'emoji-anim', emoji: '💖', animClass: 'story-stk-pulse' },
  { id: 'fire-vibe', label: 'Fire', keywords: 'fire hot lit vibe', kind: 'emoji-anim', emoji: '🔥', animClass: 'story-stk-float' },
  { id: 'sparkle-star', label: 'Sparkles', keywords: 'sparkle shine glow star', kind: 'emoji-anim', emoji: '✨', animClass: 'story-stk-pulse' },
  { id: 'disc-spin', label: 'Vinyl Spin', keywords: 'music vinyl cd disc spin', kind: 'emoji-anim', emoji: '💿', animClass: 'story-stk-spin' },
  { id: 'party-boom', label: 'Party', keywords: 'party celebrate confetti', kind: 'emoji-anim', emoji: '🎉', animClass: 'story-stk-float' },
  { id: 'music-notes', label: 'Vibe Notes', keywords: 'music song notes melody', kind: 'emoji-anim', emoji: '🎶', animClass: 'story-stk-float' },
  { id: 'crown-king', label: 'Crown', keywords: 'crown king queen top best', kind: 'emoji-anim', emoji: '👑', animClass: 'story-stk-float' },
  { id: 'bolt-energy', label: 'Energy', keywords: 'bolt lightning power energy workout', kind: 'emoji-anim', emoji: '⚡', animClass: 'story-stk-pulse' },
  { id: 'rocket-go', label: 'Hype', keywords: 'rocket hype launch mood', kind: 'emoji-anim', emoji: '🚀', animClass: 'story-stk-float' },
  { id: 'badge-on-air', label: 'ON AIR', keywords: 'live on air radio stream', kind: 'badge-anim', text: '● ON AIR', gradient: 'linear-gradient(135deg,#ec4899,#f43f5e)' },
  { id: 'badge-vibe', label: 'GOOD VIBES', keywords: 'good vibes mood chill', kind: 'badge-anim', text: '✨ GOOD VIBES', gradient: 'linear-gradient(135deg,#7c3aed,#ec4899)' },
  { id: 'badge-new', label: 'NEW DROP', keywords: 'new drop release music', kind: 'badge-anim', text: '🔥 NEW DROP', gradient: 'linear-gradient(135deg,#f97316,#ec4899)' },
  { id: 'badge-repeat', label: 'ON REPEAT', keywords: 'on repeat loop song', kind: 'badge-anim', text: '🔁 ON REPEAT', gradient: 'linear-gradient(135deg,#0891b2,#6366f1)' },
  { id: 'badge-midnight', label: 'MIDNIGHT', keywords: 'midnight night late drive', kind: 'badge-anim', text: '🌙 MIDNIGHT MOOD', gradient: 'linear-gradient(135deg,#312e81,#9333ea)' },
  { id: 'badge-fav', label: 'MY FAV', keywords: 'favorite fav best love song', kind: 'badge-anim', text: '💗 MY FAV SONG', gradient: 'linear-gradient(135deg,#db2777,#a855f7)' },
];

export const STORY_TEXT_COLORS = [
  '#ffffff',
  '#f472b6',
  '#c084fc',
  '#00f2ff',
  '#fde047',
  '#fb923c',
  '#4ade80',
  '#f87171',
  '#111827',
];

export const STORY_REACTIONS = ['❤️', '🔥', '😂', '😮', '🎵', '👏'];

export function getStoryFontDef(fontId?: string): StoryFontDef {
  if (!fontId) return STORY_FONTS[0];
  // Legacy font ID aliases from earlier stories
  const alias: Record<string, string> = {
    sans: 'modern',
    italic: 'signature',
    mono: 'typewriter',
    bold: 'strong',
  };
  const key = alias[fontId] || fontId;
  return STORY_FONTS.find((f) => f.id === key) || STORY_FONTS[0];
}
