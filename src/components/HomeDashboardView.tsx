/**
 * HomeDashboardView.tsx
 * PlayMe AI-Personalized Home Dashboard
 * - Dynamic taste-based Hero, Quick Picks, Made For You, Because You Listen, & Trending in Your Languages
 * - Real circular Deezer artist portraits (filters out record labels & uploader channels)
 * - Strict song-level deduplication & clean titles across every row (zero duplicate songs / 78-min playlists)
 * - Seamless borderless frosted-glass PlayMe UI with generous bottom clearance above floating dock
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Play,
  Pause,
  Heart,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Radio,
  Sparkles,
  Mic2,
  Clock,
} from 'lucide-react';
import { Track } from '../types';
import { useAudioPlayer } from './AudioPlayerContext';
import { useAuth } from './AuthContext';
import { SongActionsMenu } from './SongActionsMenu';
import { DiscoverCategoryIcon } from './DiscoverCategoryIcon';
import { DiscoverCategoryPage } from './DiscoverCategoryPage';
import { MOOD_CATEGORIES, GENRE_CATEGORIES, type DiscoverCategoryItem } from '../lib/discoverCatalog';
import { TOP_LYRIC_TRACKS } from '../topLyricTracks';
import { getTopArtists } from '../lib/recommendation';
import { getRecentTracks, getFrequentTracks, ListenEvent } from '../lib/behaviorTracker';
import { resolvePlayableTrack } from '../lib/resolveDiscoverTrack';
import {
  cleanArtistName,
  dedupeTracks,
  extractCoreSongTitle,
  isLabelChannel,
} from '../lib/trackDedupe';

interface HomeDashboardViewProps {
  onBrowseAll: () => void;
  onSelectCategory?: (categoryId: string) => void;
  onOpenPodcasts?: () => void;
  onClose?: () => void;
}

interface PersonalizedPayload {
  greeting: string;
  primaryArtist: string;
  relatedArtistLabel: string;
  heroPick: Track | null;
  heroUpNext: Track[];
  madeForYou: Track[];
  becauseYouPlayed: Track[];
  trendingForYou: Track[];
  topArtists: Array<{ name: string; photoUrl: string; fans: number }>;
  activeLanguages: string[];
}

const MOOD_CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'love', label: 'Romance' },
  { id: 'chill', label: 'Chill' },
  { id: 'workout', label: 'Workout' },
  { id: 'focus', label: 'Focus' },
  { id: 'party', label: 'Party' },
  { id: 'travel', label: 'Night Drive' },
];

const FALLBACK_COVER =
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60';

const LONG_MIX_RE = /\b(jukebox|nonstop|non-?stop|playlist|full\s*album|compilation|most\s*streamed|\d+\s*hours?|mashup\s*\d+|top\s*\d+\s*songs)\b/i;

function formatDuration(sec?: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  if (!s) return '';
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function getCleanDisplayTitle(raw: string, artist?: string): string {
  const core = extractCoreSongTitle(raw, artist);
  return (core && core.length >= 2 ? core : raw || 'Untitled').trim();
}

function listenEventToCleanTrack(e: ListenEvent): Track | null {
  const rawTitle = String(e.title || '').trim();
  if (!rawTitle || LONG_MIX_RE.test(rawTitle)) return null;
  const dur = Number(e.duration) || 0;
  if (dur > 720) return null; // drop 78-minute playlists & compilations
  const cleanArtist = cleanArtistName(e.artist || '');
  return {
    id: e.trackId,
    title: getCleanDisplayTitle(rawTitle, cleanArtist),
    artist: cleanArtist || 'Unknown Artist',
    album: 'Recent Play',
    duration: dur || 210,
    url: e.youtubeId ? `https://www.youtube.com/watch?v=${e.youtubeId}` : '',
    coverUrl:
      e.coverUrl ||
      (e.youtubeId ? `https://img.youtube.com/vi/${e.youtubeId}/hqdefault.jpg` : FALLBACK_COVER),
    genre: e.genre || 'Music',
    isYoutube: !!e.youtubeId,
    youtubeId: e.youtubeId,
  };
}

function mapHomeItemToTrack(ht: any): Track | null {
  if (!ht?.title) return null;
  const rawTitle = String(ht.title || '').trim();
  const dur = Number(ht.duration) || 0;
  const artist = cleanArtistName(ht.artist || ht.channelTitle || '');
  return {
    id: ht.id || `yt-${ht.youtubeId}`,
    title: getCleanDisplayTitle(rawTitle, artist),
    artist: artist || 'PlayMe Music',
    album: ht.album || 'PlayMe Music',
    duration: dur || 210,
    url: ht.url || (ht.youtubeId ? `https://www.youtube.com/watch?v=${ht.youtubeId}` : ''),
    coverUrl:
      ht.coverUrl ||
      (ht.youtubeId ? `https://img.youtube.com/vi/${ht.youtubeId}/hqdefault.jpg` : FALLBACK_COVER),
    genre: ht.genre || 'Music',
    isYoutube: ht.isYoutube ?? true,
    youtubeId: ht.youtubeId,
    needsYoutubeResolve: ht.needsYoutubeResolve,
  } as Track;
}

// ─── Reusable Horizontal Square/Wide Shelf ────────────────────────────────────
function Shelf({
  title,
  subtitle,
  tracks,
  variant = 'square',
  currentTrackId,
  isPlaying,
  resolvingId,
  favoriteIds,
  onPlay,
  onToggleFavorite,
  onSeeMore,
}: {
  title: string;
  subtitle?: string;
  tracks: Track[];
  variant?: 'square' | 'wide';
  currentTrackId?: string;
  isPlaying: boolean;
  resolvingId: string | null;
  favoriteIds: string[];
  onPlay: (t: Track, list: Track[]) => void;
  onToggleFavorite: (t: Track) => void;
  onSeeMore?: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  if (tracks.length === 0) return null;

  const scroll = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(300, el.clientWidth * 0.72), behavior: 'smooth' });
  };

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg md:text-[21px] font-extrabold text-white tracking-tight truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="text-[10.5px] text-white/45 uppercase tracking-[0.12em] font-semibold mt-0.5 line-clamp-1">
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scroll(-1)}
            className="hidden sm:flex w-7 h-7 rounded-full text-white/50 hover:text-white hover:bg-white/10 items-center justify-center transition-colors cursor-pointer"
            aria-label="Scroll left"
          >
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            className="hidden sm:flex w-7 h-7 rounded-full text-white/50 hover:text-white hover:bg-white/10 items-center justify-center transition-colors cursor-pointer"
            aria-label="Scroll right"
          >
            <ChevronRight size={17} />
          </button>
          {onSeeMore && (
            <button
              type="button"
              onClick={onSeeMore}
              className="px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[10px] font-bold uppercase tracking-wider text-white/85 cursor-pointer transition-colors whitespace-nowrap"
            >
              See All
            </button>
          )}
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex gap-4 overflow-x-auto scrollbar-none pb-1 snap-x snap-mandatory"
      >
        {tracks.map((track) => {
          const active = currentTrackId === track.id;
          const liked = favoriteIds.includes(track.id);
          const resolving = resolvingId === track.id;
          return (
            <div
              key={track.id}
              onClick={() => onPlay(track, tracks)}
              className={`${
                variant === 'wide' ? 'w-56 md:w-64' : 'w-36 md:w-44'
              } shrink-0 snap-start cursor-pointer group`}
            >
              <div
                className={`relative ${
                  variant === 'wide' ? 'aspect-video' : 'aspect-square'
                } w-full rounded-[10px] overflow-hidden bg-white/[0.04] shadow-lg`}
              >
                <img
                  src={track.coverUrl || FALLBACK_COVER}
                  alt={track.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (img.dataset.fallback) return;
                    img.dataset.fallback = '1';
                    img.src = FALLBACK_COVER;
                  }}
                />
                <div
                  className={`absolute inset-0 bg-black/45 flex items-center justify-center gap-2 transition-opacity duration-200 ${
                    resolving || active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(track);
                    }}
                    className={`w-8 h-8 rounded-full bg-black/55 backdrop-blur-md flex items-center justify-center hover:scale-110 transition-transform cursor-pointer ${
                      liked ? 'text-pink-400' : 'text-white/85'
                    }`}
                    aria-label={liked ? 'Remove from liked' : 'Like'}
                  >
                    <Heart size={14} className={liked ? 'fill-pink-500' : ''} />
                  </button>
                  <div className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-xl hover:scale-105 transition-transform">
                    {resolving ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : active && isPlaying ? (
                      <Pause size={16} className="fill-current" />
                    ) : (
                      <Play size={16} className="fill-current ml-0.5" />
                    )}
                  </div>
                  <div onClick={(e) => e.stopPropagation()} className="w-8 h-8 rounded-full bg-black/55 backdrop-blur-md flex items-center justify-center">
                    <SongActionsMenu track={track} />
                  </div>
                </div>
              </div>
              <p className={`text-[13px] font-bold mt-2.5 truncate ${active ? 'text-pink-400' : 'text-white'}`}>
                {track.title}
              </p>
              <p className="text-[11px] text-white/50 truncate mt-0.5">
                {track.artist}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────
export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  onBrowseAll,
  onSelectCategory,
  onOpenPodcasts,
}) => {
  const { user } = useAuth();
  const {
    playTrack,
    currentTrack,
    isPlaying,
    togglePlay,
    favoriteIds,
    favoriteTracks,
    toggleFavorite,
  } = useAudioPlayer();

  const [selectedMood, setSelectedMood] = useState<string>('all');
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>([]);
  const [personalized, setPersonalized] = useState<PersonalizedPayload | null>(null);
  const [homeCache, setHomeCache] = useState<any>(null);
  const [isLoadingPersonal, setIsLoadingPersonal] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [openedCategory, setOpenedCategory] = useState<DiscoverCategoryItem | null>(null);
  const topAnchorRef = useRef<HTMLDivElement>(null);

  // Load user's preferred languages saved in PlayMe Discover (defaults empty -> backend handles gracefully)
  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('playme_auth_token');
    if (token) {
      fetch('/api/discover/preferences', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (active && Array.isArray(d?.preferredLanguages)) {
            setPreferredLanguages(d.preferredLanguages);
          }
        })
        .catch(() => {});
    } else {
      try {
        const raw = localStorage.getItem('playme_discover_languages');
        if (raw) setPreferredLanguages(JSON.parse(raw));
      } catch {}
    }
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Load cached home data for Eternal Classics widescreen shelf
  useEffect(() => {
    fetch('/api/home')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setHomeCache(d))
      .catch(() => {});
  }, []);

  // Build real artist seeds from listening history + favorites (strictly skipping labels/uploaders)
  const realArtistSeeds = useMemo(() => {
    const counts = new Map<string, number>();
    const add = (raw?: string, weight = 1) => {
      const cleaned = cleanArtistName(raw || '');
      if (!cleaned || cleaned.length < 2 || isLabelChannel(cleaned)) return;
      counts.set(cleaned, (counts.get(cleaned) || 0) + weight);
    };
    for (const a of getTopArtists(16)) add(a.artist, Math.max(1, a.score));
    for (const t of favoriteTracks || []) add(t.artist, 3);
    for (const e of getRecentTracks(15)) add(e.artist, 2);
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name)
      .slice(0, 12);
  }, [favoriteTracks, refreshTick]);

  // Fetch true AI-personalized shelves from backend
  useEffect(() => {
    let cancelled = false;
    setIsLoadingPersonal(true);
    fetch('/api/home/personalized', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topArtists: realArtistSeeds,
        preferredLanguages,
        mood: selectedMood,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setPersonalized(d);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingPersonal(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedMood, preferredLanguages.join(','), realArtistSeeds.join(','), refreshTick]);

  // Clean, deduplicated recent & frequent tracks (no 78-min playlists, no duplicate Lily!)
  const jumpBackIn = useMemo(() => {
    const freq = getFrequentTracks(2, 16)
      .map(listenEventToCleanTrack)
      .filter(Boolean) as Track[];
    const recent = getRecentTracks(16)
      .map(listenEventToCleanTrack)
      .filter(Boolean) as Track[];
    return dedupeTracks([...recent, ...freq]).slice(0, 12);
  }, [refreshTick, currentTrack?.id]);

  // Play handler with transparent Deezer -> YouTube resolution
  const handlePlay = useCallback(
    async (track: Track, list: Track[]) => {
      if (currentTrack?.id === track.id) {
        togglePlay();
        return;
      }
      if (track.youtubeId || !(track as any).needsYoutubeResolve) {
        playTrack(track, list);
        return;
      }
      setResolvingId(track.id);
      try {
        const resolved = await resolvePlayableTrack(track);
        playTrack(
          resolved,
          list.map((item) => (item.id === track.id ? resolved : item))
        );
      } catch (err) {
        console.warn('[Home] Could not resolve track:', err);
      } finally {
        setResolvingId(null);
      }
    },
    [currentTrack?.id, playTrack, togglePlay]
  );

  const handleToggleFav = useCallback(
    (track: Track) => {
      toggleFavorite(track.id, track);
    },
    [toggleFavorite]
  );

  const openArtist = (name: string) => {
    window.dispatchEvent(new CustomEvent('playme-open-artist-drawer', { detail: { artistName: name } }));
  };

  // Deduplicated shelf assignments (zero repeats between Hero, Quick Picks, Made For You, Because You Played)
  const heroPick = personalized?.heroPick || null;
  const heroUpNext = personalized?.heroUpNext || [];
  const quickPicks = useMemo(() => {
    const pool = [...(personalized?.madeForYou || []), ...(personalized?.trendingForYou || [])];
    return dedupeTracks(pool, heroPick ? [heroPick, ...heroUpNext] : []).slice(0, 8);
  }, [personalized, heroPick, heroUpNext]);

  const madeForYou = useMemo(() => {
    return dedupeTracks(personalized?.madeForYou || [], [
      ...(heroPick ? [heroPick, ...heroUpNext] : []),
      ...quickPicks.slice(0, 4),
    ]).slice(0, 12);
  }, [personalized, heroPick, heroUpNext, quickPicks]);

  const becauseYouPlayed = personalized?.becauseYouPlayed || [];
  const trendingForYou = personalized?.trendingForYou || [];
  const topArtists = personalized?.topArtists || [];

  const lyricTracks = useMemo(() => {
    return dedupeTracks(
      (TOP_LYRIC_TRACKS || []).map((t) => ({
        ...t,
        title: getCleanDisplayTitle(t.title, t.artist),
        artist: cleanArtistName(t.artist),
      }))
    ).slice(0, 12);
  }, []);

  const classics = useMemo(() => {
    const raw = (homeCache?.decades90s?.tracks || homeCache?.soulSoothers?.tracks || [])
      .map(mapHomeItemToTrack)
      .filter(Boolean) as Track[];
    return dedupeTracks(raw).slice(0, 10);
  }, [homeCache]);

  const moodGenreCards = useMemo(() => {
    return [...MOOD_CATEGORIES.slice(0, 6), ...GENRE_CATEGORIES.slice(0, 6)];
  }, []);

  const userFirstName = (user?.displayName || '').trim().split(/\s+/)[0];
  const greetingText = personalized?.greeting || 'Welcome back';

  // Open Mood/Genre results directly right inside Home — NO redirect to "PlayMe Discover"!
  if (openedCategory) {
    return (
      <div ref={topAnchorRef} className="w-full px-0.5">
        <DiscoverCategoryPage
          category={openedCategory}
          preferredLanguages={preferredLanguages}
          topArtists={realArtistSeeds}
          backLabel="Home"
          onBack={() => {
            setOpenedCategory(null);
            requestAnimationFrame(() => {
              topAnchorRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
            });
          }}
        />
      </div>
    );
  }

  return (
    <div ref={topAnchorRef} className="w-full space-y-10 pb-32 text-white">
      {/* 1. Greeting + Mood Filter Bar */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-4xl font-black tracking-tight text-white">
            {userFirstName ? `${greetingText}, ${userFirstName}` : greetingText}
          </h1>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
          {MOOD_CHIPS.map((chip) => {
            const active = selectedMood === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSelectedMood(chip.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-all shrink-0 border ${
                  active
                    ? 'bg-white text-black border-white shadow-sm'
                    : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/10 text-white/75 hover:text-white'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-white/65 hover:text-white shrink-0 cursor-pointer transition-colors"
            aria-label="Refresh recommendations"
            title="Refresh mix"
          >
            <RefreshCw size={13} className={isLoadingPersonal ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

      {/* 2. Personalized Hero Spotlight */}
      {isLoadingPersonal && !heroPick ? (
        <div className="h-[260px] md:h-[310px] rounded-3xl bg-white/[0.04] animate-pulse border border-white/5" />
      ) : heroPick ? (
        <section className="relative rounded-3xl overflow-hidden border border-white/10 bg-[#120d16]/70 backdrop-blur-xl shadow-2xl">
          {/* Ambient background blur from hero cover */}
          <img
            src={heroPick.coverUrl || FALLBACK_COVER}
            alt=""
            className="absolute inset-0 w-full h-full object-cover scale-110 blur-3xl opacity-45 pointer-events-none"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0d0812]/90 via-[#120a18]/70 to-[#0b0710]/85 pointer-events-none" />

          <div className="relative z-10 p-5 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            {/* Left: Cover + Headline + Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0 flex-1">
              <div
                onClick={() => void handlePlay(heroPick, [heroPick, ...heroUpNext])}
                className="relative w-32 h-32 md:w-44 md:h-44 rounded-2xl overflow-hidden shrink-0 shadow-[0_18px_45px_rgba(0,0,0,0.65)] cursor-pointer group border border-white/15"
              >
                <img
                  src={heroPick.coverUrl || FALLBACK_COVER}
                  alt={heroPick.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <div className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center shadow-lg">
                    {resolvingId === heroPick.id ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : currentTrack?.id === heroPick.id && isPlaying ? (
                      <Pause size={20} className="fill-current" />
                    ) : (
                      <Play size={20} className="fill-current ml-0.5" />
                    )}
                  </div>
                </div>
              </div>

              <div className="min-w-0 space-y-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full bg-pink-500/20 border border-pink-500/35 text-[10px] font-bold uppercase tracking-wider text-pink-300">
                    Picked For You
                  </span>
                  {selectedMood !== 'all' && (
                    <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-semibold uppercase tracking-wider text-white/80">
                      {MOOD_CHIPS.find((m) => m.id === selectedMood)?.label}
                    </span>
                  )}
                  {(personalized?.activeLanguages || []).slice(0, 2).map((lang) => (
                    <span key={lang} className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] text-white/65">
                      {lang}
                    </span>
                  ))}
                </div>

                <h2 className="text-2xl md:text-4xl font-black tracking-tight text-white leading-tight line-clamp-2">
                  {heroPick.title}
                </h2>
                <p className="text-sm text-white/70 font-medium truncate">
                  {heroPick.artist}
                  {heroPick.duration ? ` • ${formatDuration(heroPick.duration)}` : ''}
                </p>

                <div className="flex items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => void handlePlay(heroPick, [heroPick, ...heroUpNext])}
                    className="px-6 py-2.5 rounded-full bg-white hover:bg-pink-500 hover:text-white text-black text-xs font-extrabold flex items-center gap-2 shadow-xl transition-all cursor-pointer active:scale-95"
                  >
                    {resolvingId === heroPick.id ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : currentTrack?.id === heroPick.id && isPlaying ? (
                      <Pause size={14} className="fill-current" />
                    ) : (
                      <Play size={14} className="fill-current ml-0.5" />
                    )}
                    <span>{currentTrack?.id === heroPick.id && isPlaying ? 'Pause' : 'Play Now'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleFav(heroPick)}
                    className={`w-10 h-10 rounded-full border backdrop-blur-md flex items-center justify-center transition-all cursor-pointer ${
                      favoriteIds.includes(heroPick.id)
                        ? 'bg-pink-500/20 border-pink-500/50 text-pink-400'
                        : 'bg-white/[0.08] border-white/15 text-white/80 hover:text-white hover:bg-white/[0.15]'
                    }`}
                    aria-label="Like track"
                  >
                    <Heart size={16} className={favoriteIds.includes(heroPick.id) ? 'fill-pink-500' : ''} />
                  </button>

                  <SongActionsMenu track={heroPick} />
                </div>
              </div>
            </div>

            {/* Right: Compact Up Next mini-list (unique tracks) */}
            {heroUpNext.length > 0 && (
              <div className="w-full lg:w-[290px] shrink-0 space-y-1.5">
                <p className="text-[10px] font-mono uppercase tracking-widest text-white/45 font-bold px-2 mb-1">
                  Up Next in Your Mix
                </p>
                {heroUpNext.map((t) => {
                  const active = currentTrack?.id === t.id;
                  return (
                    <div
                      key={t.id}
                      onClick={() => void handlePlay(t, [heroPick, ...heroUpNext])}
                      className={`flex items-center gap-3 p-2 rounded-xl cursor-pointer transition-colors group ${
                        active ? 'bg-white/15' : 'hover:bg-white/10 bg-black/20'
                      }`}
                    >
                      <img
                        src={t.coverUrl || FALLBACK_COVER}
                        alt={t.title}
                        className="w-10 h-10 rounded-lg object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs font-bold truncate ${active ? 'text-pink-400' : 'text-white'}`}>
                          {t.title}
                        </p>
                        <p className="text-[10.5px] text-white/50 truncate">{t.artist}</p>
                      </div>
                      <Play size={13} className="text-white/40 group-hover:text-white shrink-0 mr-1" />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* 3. Quick Picks (clean 4×2 grid) */}
      {quickPicks.length > 0 && (
        <section className="space-y-3">
          <div>
            <h3 className="text-lg md:text-[21px] font-extrabold text-white tracking-tight">
              Quick Picks
            </h3>
            <p className="text-[10.5px] text-white/45 uppercase tracking-[0.14em] font-semibold mt-0.5">
              Instant play tailored to your vibe
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {quickPicks.map((track) => {
              const active = currentTrack?.id === track.id;
              const liked = favoriteIds.includes(track.id);
              return (
                <div
                  key={track.id}
                  onClick={() => void handlePlay(track, quickPicks)}
                  className={`flex items-center gap-3 p-2 rounded-xl cursor-pointer transition-all group border ${
                    active
                      ? 'bg-pink-500/15 border-pink-500/30'
                      : 'bg-white/[0.03] hover:bg-white/[0.08] border-transparent'
                  }`}
                >
                  <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-black/40">
                    <img
                      src={track.coverUrl || FALLBACK_COVER}
                      alt={track.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div
                      className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                        active || resolvingId === track.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {resolvingId === track.id ? (
                        <Loader2 size={14} className="animate-spin text-white" />
                      ) : active && isPlaying ? (
                        <Pause size={14} className="fill-white text-white" />
                      ) : (
                        <Play size={14} className="fill-white text-white ml-0.5" />
                      )}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`text-xs font-bold truncate ${active ? 'text-pink-400' : 'text-white'}`}>
                      {track.title}
                    </p>
                    <p className="text-[11px] text-white/50 truncate mt-0.5">{track.artist}</p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFav(track);
                    }}
                    className={`p-1.5 rounded-full transition-opacity cursor-pointer ${
                      liked ? 'text-pink-400 opacity-100' : 'text-white/40 opacity-0 group-hover:opacity-100 hover:text-white'
                    }`}
                    aria-label="Like"
                  >
                    <Heart size={13} className={liked ? 'fill-pink-500' : ''} />
                  </button>
                  <div onClick={(e) => e.stopPropagation()} className="opacity-0 group-hover:opacity-100 transition-opacity">
                    <SongActionsMenu track={track} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Made For You (Square official album art shelf) */}
      <Shelf
        title="Made For You"
        subtitle={
          personalized?.primaryArtist
            ? `AI Mix inspired by ${personalized.primaryArtist}`
            : 'Personalized picks based on your taste'
        }
        tracks={madeForYou}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        resolvingId={resolvingId}
        favoriteIds={favoriteIds}
        onPlay={handlePlay}
        onToggleFavorite={handleToggleFav}
        onSeeMore={onBrowseAll}
      />

      {/* 5. Your Top Artists (Clean circular real artist portraits — zero labels!) */}
      {topArtists.length > 0 && (
        <section className="space-y-3">
          <div>
            <h3 className="text-lg md:text-[21px] font-extrabold text-white tracking-tight">
              Your Top Artists
            </h3>
            <p className="text-[10.5px] text-white/45 uppercase tracking-[0.14em] font-semibold mt-0.5">
              Real artists from your listening history
            </p>
          </div>
          <div className="flex gap-5 overflow-x-auto scrollbar-none pb-2">
            {topArtists.map((artist) => (
              <button
                type="button"
                key={artist.name}
                onClick={() => openArtist(artist.name)}
                className="w-28 md:w-32 shrink-0 flex flex-col items-center gap-2.5 group cursor-pointer bg-transparent border-none p-0"
              >
                <div className="w-24 h-24 md:w-28 md:h-28 rounded-full overflow-hidden border border-white/15 group-hover:border-pink-400/70 shadow-lg transition-all duration-300 bg-white/5">
                  <img
                    src={artist.photoUrl}
                    alt={artist.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <span className="text-xs font-bold text-white/90 group-hover:text-pink-300 truncate w-full text-center transition-colors">
                  {artist.name}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 6. Because You Listen (Related Artists — zero overlap!) */}
      <Shelf
        title={
          personalized?.relatedArtistLabel
            ? `Because you listen to ${personalized.primaryArtist || 'your favorites'}`
            : 'Recommended For You'
        }
        subtitle={
          personalized?.relatedArtistLabel
            ? `Fresh picks featuring ${personalized.relatedArtistLabel} & similar artists`
            : 'Discovered for your listening style'
        }
        tracks={becauseYouPlayed}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        resolvingId={resolvingId}
        favoriteIds={favoriteIds}
        onPlay={handlePlay}
        onToggleFavorite={handleToggleFav}
      />

      {/* 7. Jump Back In (Clean deduplicated recents — no 78-min playlists or duplicates!) */}
      <Shelf
        title="Jump Back In"
        subtitle="Your recent & most-replayed songs"
        tracks={jumpBackIn}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        resolvingId={resolvingId}
        favoriteIds={favoriteIds}
        onPlay={handlePlay}
        onToggleFavorite={handleToggleFav}
      />

      {/* 8. Sing Along: Lyrics (Clean 4-column grid, fixed covers) */}
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <div>
            <h3 className="text-lg md:text-[21px] font-extrabold text-white tracking-tight flex items-center gap-2">
              <Mic2 size={18} className="text-pink-400" />
              <span>Sing Along: Lyrics</span>
            </h3>
            <p className="text-[10.5px] text-white/45 uppercase tracking-[0.14em] font-semibold mt-0.5">
              Verified synced lyrics ready to sing
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {lyricTracks.map((track, idx) => {
            const active = currentTrack?.id === track.id;
            return (
              <div
                key={track.id}
                onClick={() => void handlePlay(track, lyricTracks)}
                className={`flex items-center gap-3 px-2.5 py-2 rounded-xl cursor-pointer transition-colors group ${
                  active ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                }`}
              >
                <span className="w-5 text-[11px] font-mono text-white/30 text-center shrink-0">
                  {idx + 1}
                </span>
                <img
                  src={track.coverUrl || FALLBACK_COVER}
                  alt={track.title}
                  className="w-10 h-10 rounded-md object-cover shrink-0 bg-white/5"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (img.dataset.fallback) return;
                    img.dataset.fallback = '1';
                    img.src = FALLBACK_COVER;
                  }}
                />
                <div className="min-w-0 flex-1">
                  <p className={`text-xs font-bold truncate ${active ? 'text-pink-400' : 'text-white'}`}>
                    {track.title}
                  </p>
                  <p className="text-[10.5px] text-white/50 truncate">{track.artist}</p>
                </div>
                <span className="text-[10px] font-mono text-white/35 shrink-0 flex items-center gap-1">
                  <Clock size={10} className="hidden xl:inline" />
                  {formatDuration(track.duration)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 9. Trending in Your Languages */}
      <Shelf
        title={
          personalized?.activeLanguages?.length
            ? `Trending in ${personalized.activeLanguages[0]}`
            : 'Trending Now'
        }
        subtitle="Popular releases matching your preferences"
        tracks={trendingForYou}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        resolvingId={resolvingId}
        favoriteIds={favoriteIds}
        onPlay={handlePlay}
        onToggleFavorite={handleToggleFav}
        onSeeMore={onBrowseAll}
      />

      {/* 10. Browse Moods & Genres (Matches PlayMe Discover gradient icon cards!) */}
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <div>
            <h3 className="text-lg md:text-[21px] font-extrabold text-white tracking-tight">
              Explore by Mood & Genre
            </h3>
            <p className="text-[10.5px] text-white/45 uppercase tracking-[0.14em] font-semibold mt-0.5">
              Open curated PlayMe Discover shelves
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseAll}
            className="px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[10px] font-bold uppercase tracking-wider text-white/85 cursor-pointer transition-colors"
          >
            See All
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {moodGenreCards.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setOpenedCategory(item);
                requestAnimationFrame(() => {
                  // Scroll the enclosing Home scroll container right to top immediately
                  const scroller = topAnchorRef.current?.closest('.overflow-y-auto');
                  if (scroller) scroller.scrollTo({ top: 0, behavior: 'auto' });
                });
              }}
              className={`relative h-16 md:h-20 rounded-xl overflow-hidden flex items-center justify-center gap-2 px-3 bg-gradient-to-br ${item.gradient} border border-white/10 hover:scale-[1.03] active:scale-[0.98] transition-transform cursor-pointer shadow-md`}
            >
              <DiscoverCategoryIcon id={item.id} size={17} className="text-white drop-shadow shrink-0" />
              <span className="text-xs font-extrabold text-white drop-shadow truncate">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 11. Eternal Classics (Proper 16:9 widescreen ratio — zero cropped text!) */}
      <Shelf
        title="Eternal Classics"
        subtitle="Timeless evergreen favorites"
        tracks={classics}
        variant="wide"
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        resolvingId={resolvingId}
        favoriteIds={favoriteIds}
        onPlay={handlePlay}
        onToggleFavorite={handleToggleFav}
      />

      {/* 12. Podcasts CTA */}
      <section className="rounded-2xl bg-gradient-to-r from-pink-500/12 via-purple-500/12 to-cyan-500/10 border border-white/10 p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-pink-500/20 border border-pink-500/30 flex items-center justify-center text-pink-400 shrink-0">
            <Radio size={20} />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-white truncate">Podcasts in the Spotlight</h4>
            <p className="text-xs text-white/55 truncate mt-0.5">
              Top shows across Business, Comedy, Technology, Health & History
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => (onOpenPodcasts ? onOpenPodcasts() : onBrowseAll())}
          className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-white shrink-0 cursor-pointer transition-colors"
        >
          Explore →
        </button>
      </section>
    </div>
  );
};
