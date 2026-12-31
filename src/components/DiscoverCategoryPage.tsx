import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Heart,
  ListPlus,
  Loader2,
  Play,
  AlertCircle,
} from 'lucide-react';
import { useAudioPlayer } from './AudioPlayerContext';
import { SongActionsMenu } from './SongActionsMenu';
import { resolvePlayableTrack } from '../lib/resolveDiscoverTrack';
import type { Track } from '../types';
import type { DiscoverCategoryItem } from '../lib/discoverCatalog';

interface Shelf {
  id: string;
  title: string;
  tracks: Track[];
}

interface DiscoverCategoryPageProps {
  category: DiscoverCategoryItem;
  preferredLanguages: string[];
  topArtists: string[];
  backLabel?: string;
  onBack: () => void;
  onCombineWith?: (other: DiscoverCategoryItem) => void;
}

export const DiscoverCategoryPage: React.FC<DiscoverCategoryPageProps> = ({
  category,
  preferredLanguages,
  topArtists,
  backLabel = 'Discover',
  onBack,
}) => {
  const { playTrack, currentTrack, isFavorite, toggleFavorite, createPlaylist } = useAudioPlayer();

  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedShelfId, setExpandedShelfId] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const railRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setExpandedShelfId(null);

    fetch('/api/discover/category-page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        categoryId: category.id,
        preferredLanguages,
        topArtists,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load category shelves.');
        return data;
      })
      .then((data) => {
        if (!active) return;
        setShelves(Array.isArray(data.shelves) ? data.shelves : []);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load category right now.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [category.id, preferredLanguages.join(','), topArtists.join(',')]);

  const handlePlayResolved = async (track: Track, list: Track[]) => {
    if (track.youtubeId || !(track as any).needsYoutubeResolve) {
      playTrack(track, list);
      return;
    }
    setResolvingId(track.id);
    try {
      const resolved = await resolvePlayableTrack(track);
      playTrack(resolved, [resolved, ...list.filter((t) => t.id !== track.id)]);
    } catch {
      setSavedToast('Stream unavailable for this track');
      setTimeout(() => setSavedToast(null), 2000);
    } finally {
      setResolvingId(null);
    }
  };

  const scrollShelf = (shelfId: string, dir: 'left' | 'right') => {
    const el = railRefs.current[shelfId];
    if (!el) return;
    const amt = Math.max(320, el.clientWidth * 0.78);
    el.scrollBy({ left: dir === 'left' ? -amt : amt, behavior: 'smooth' });
  };

  const allShelfTracks = shelves.flatMap((s) => s.tracks);
  const expandedShelf = expandedShelfId ? shelves.find((s) => s.id === expandedShelfId) || null : null;

  const handleSavePlaylist = async (title: string, tracks: Track[]) => {
    if (tracks.length === 0) return;
    await createPlaylist(
      title.slice(0, 56),
      `Saved from PlayMe Discover · ${category.label}`,
      tracks.map((t) => t.id),
      tracks
    );
    setSavedToast(`Saved "${title}"`);
    setTimeout(() => setSavedToast(null), 2200);
  };

  // Amazon Music–exact square card: crisp rounded-lg cover, NO duration pill or heavy overlay, clean 2-line caption
  const renderSquareCard = (track: Track, list: Track[], fixedWidth = true) => {
    const active = currentTrack?.id === track.id || (Boolean(track.youtubeId) && currentTrack?.youtubeId === track.youtubeId);
    const liked = isFavorite(track.id);
    const isResolving = resolvingId === track.id;

    return (
      <div
        key={`${track.id}_${list.length}`}
        onClick={() => void handlePlayResolved(track, list)}
        className={`${fixedWidth ? 'w-[156px] sm:w-[172px] md:w-[184px] lg:w-[192px] shrink-0' : 'w-full'} group cursor-pointer flex flex-col gap-2.5 select-none`}
      >
        <div
          className={`relative w-full aspect-square rounded-[10px] overflow-hidden bg-white/[0.04] transition-all duration-200 shadow-[0_8px_24px_rgba(0,0,0,0.45)] ${
            active ? 'ring-2 ring-pink-400' : 'ring-1 ring-white/[0.06] group-hover:ring-white/25'
          }`}
        >
          <img
            src={track.coverUrl}
            alt={track.title}
            draggable={false}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />

          {/* Subtle top-right brand mark matching Amazon Music */}
          <span className="absolute top-2 right-2.5 text-[10px] font-bold tracking-tight text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] pointer-events-none">
            {track.isPodcast ? 'pod' : 'music'}
          </span>

          {/* Clean hover-only play + heart + actions (keeps artwork totally unobstructed at rest!) */}
          <div className={`absolute inset-0 bg-black/35 ${isResolving ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} transition-opacity flex items-center justify-center`}>
            <div className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shadow-2xl hover:scale-105 transition-transform">
              {isResolving ? (
                <Loader2 size={18} className="animate-spin text-pink-600" />
              ) : (
                <Play size={18} fill="currentColor" className="ml-0.5" />
              )}
            </div>
          </div>

          <div
            className="absolute bottom-2 right-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => toggleFavorite(track.id, track)}
              className="p-1.5 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md text-white cursor-pointer"
              title={liked ? 'Remove from favorites' : 'Save to favorites'}
            >
              <Heart size={13} className={liked ? 'fill-pink-500 text-pink-500' : 'text-white'} />
            </button>
            <div className="rounded-full bg-black/65 backdrop-blur-md">
              <SongActionsMenu track={track} />
            </div>
          </div>
        </div>

        <div className="px-0.5 min-w-0">
          <h4 className={`text-[13px] font-bold truncate leading-snug ${active ? 'text-pink-300' : 'text-white'}`}>
            {track.title}
          </h4>
          <p className="text-[12px] text-white/50 truncate mt-0.5">{track.artist}</p>
        </div>
      </div>
    );
  };

  return (
    <div className="relative pb-36 animate-fade-in">
      {/* Full-bleed Amazon Music–style ambient top gradient wash (no boxed card!) */}
      <div
        className={`pointer-events-none fixed inset-x-0 top-0 h-[440px] -z-10 bg-gradient-to-br ${category.gradient} opacity-45`}
        style={{
          maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.35) 55%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.35) 55%, transparent 100%)',
        }}
      />

      {/* Minimal, Giant Left-Aligned Title Header (matching Amazon Music exactly!) */}
      <header className="pt-2 pb-7 md:pb-9 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col items-start gap-2 min-w-0">
          <button
            type="button"
            onClick={expandedShelf ? () => setExpandedShelfId(null) : onBack}
            className="text-xs font-semibold text-white/65 hover:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft size={14} />
            <span>{expandedShelf ? category.label : backLabel}</span>
          </button>
          <h1 className="text-4xl sm:text-5xl md:text-[54px] font-black text-white tracking-tight leading-none truncate">
            {expandedShelf ? expandedShelf.title : category.label}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0 pb-1">
          {savedToast && (
            <span className="px-3 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-xs font-semibold">
              {savedToast}
            </span>
          )}
          {(expandedShelf ? expandedShelf.tracks : allShelfTracks).length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  const list = expandedShelf ? expandedShelf.tracks : allShelfTracks;
                  void handleSavePlaylist(expandedShelf ? expandedShelf.title : `${category.label} Mix`, list);
                }}
                className="px-3.5 py-1.5 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ListPlus size={14} />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const list = expandedShelf ? expandedShelf.tracks : allShelfTracks;
                  void handlePlayResolved(list[0], list);
                }}
                className="px-4 py-1.5 rounded-full bg-white text-black hover:scale-[1.03] active:scale-95 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-lg transition-transform"
              >
                <Play size={12} fill="currentColor" />
                <span>Play All</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Content */}
      {loading ? (
        <div className="py-24 text-center flex flex-col items-center gap-3 text-white/60">
          <Loader2 size={30} className="animate-spin text-pink-400" />
          <p className="text-xs">Loading {category.label}...</p>
        </div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      ) : shelves.length === 0 ? (
        <p className="py-16 text-center text-sm text-white/50">
          No tracks found for {category.label} right now.
        </p>
      ) : expandedShelf ? (
        <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-7">
          {expandedShelf.tracks.map((track) => renderSquareCard(track, expandedShelf.tracks, false))}
        </section>
      ) : (
        <div className="flex flex-col gap-10">
          {shelves.map((shelf) => (
            <section key={shelf.id} className="space-y-3.5">
              {/* Crisp Amazon Music Shelf Row Header */}
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg md:text-[21px] font-bold text-white tracking-tight truncate">
                  {shelf.title}
                </h2>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollShelf(shelf.id, 'left')}
                    className="hidden sm:flex p-1.5 text-white/55 hover:text-white cursor-pointer transition-colors"
                    aria-label="Scroll left"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollShelf(shelf.id, 'right')}
                    className="hidden sm:flex p-1.5 text-white/55 hover:text-white cursor-pointer transition-colors"
                    aria-label="Scroll right"
                  >
                    <ChevronRight size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedShelfId(shelf.id)}
                    className="ml-1 px-4 py-1.5 rounded-full bg-white/[0.1] hover:bg-white/[0.2] text-[10px] font-bold uppercase tracking-widest text-white cursor-pointer transition-colors"
                  >
                    See All
                  </button>
                </div>
              </div>

              <div
                ref={(el) => {
                  railRefs.current[shelf.id] = el;
                }}
                className="flex gap-4 overflow-x-auto scrollbar-none pb-1 scroll-smooth"
              >
                {shelf.tracks.map((track) => renderSquareCard(track, shelf.tracks, true))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
