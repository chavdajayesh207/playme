import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Sparkles,
  Play,
  Heart,
  X,
  Bookmark,
  Loader2,
  TrendingUp,
  History,
  Disc3,
  Mic,
  Compass,
  Send,
  AlertCircle,
  LayoutGrid,
  List,
  ListPlus,
  Search,
} from 'lucide-react';
import { useAudioPlayer } from './AudioPlayerContext';
import { SongActionsMenu } from './SongActionsMenu';
import { HorizontalRail } from './HorizontalRail';
import { DiscoverCategoryIcon } from './DiscoverCategoryIcon';
import { DiscoverCategoryPage } from './DiscoverCategoryPage';
import { resolvePlayableTrack } from '../lib/resolveDiscoverTrack';
import { DISCOVER_LANGUAGES } from '../lib/discoverCatalog';
import type { Track } from '../types';
import {
  MOOD_CATEGORIES,
  GENRE_CATEGORIES,
  LISTEN_YOUR_WAY_CATEGORIES,
  PODCAST_CATEGORIES,
  AI_DISCOVERY_EXAMPLES,
  DEFAULT_TRENDING_SEARCHES,
  findDiscoverCategory,
  type DiscoverCategoryItem,
} from '../lib/discoverCatalog';

interface SavedCombo {
  id: string;
  label: string;
  moods: string[];
  genres: string[];
  listenWay: string[];
}

interface PlayMeDiscoverHubProps {
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
  showInlineSearch?: boolean;
  initialCategoryId?: string | null;
  onCategoryOpened?: () => void;
}

const LOCAL_PREFS_KEY = 'playme_discover_prefs_v1';

function getAuthHeader(): Record<string, string> {
  try {
    const t = localStorage.getItem('playme_auth_token');
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

function formatDuration(sec?: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  if (!s) return '';
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const PlayMeDiscoverHub: React.FC<PlayMeDiscoverHubProps> = ({
  searchQuery: externalSearchQuery,
  onSearchQueryChange: externalOnSearchChange,
  showInlineSearch = false,
  initialCategoryId,
  onCategoryOpened,
}) => {
  const { playTrack, currentTrack, isFavorite, toggleFavorite, createPlaylist, favoriteTracks } = useAudioPlayer();
  const resultsRef = useRef<HTMLDivElement>(null);

  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const searchQuery = externalSearchQuery !== undefined ? externalSearchQuery : internalSearchQuery;
  const onSearchQueryChange = externalOnSearchChange || setInternalSearchQuery;

  // Multi-select filter state
  const [selectedMoods, setSelectedMoods] = useState<string[]>([]);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedListenWay, setSelectedListenWay] = useState<string[]>([]);
  const [selectedPodcasts, setSelectedPodcasts] = useState<string[]>([]);

  // Dedicated Amazon Music–style Category Showcase Page
  const [openedCategory, setOpenedCategory] = useState<DiscoverCategoryItem | null>(null);

  useEffect(() => {
    if (!initialCategoryId) return;
    const cat = findDiscoverCategory(initialCategoryId);
    if (cat) {
      setOpenedCategory(cat);
      if (externalSearchQuery && externalOnSearchChange) {
        externalOnSearchChange('');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    onCategoryOpened?.();
  }, [initialCategoryId, onCategoryOpened, externalSearchQuery, externalOnSearchChange]);

  // Results state
  const [results, setResults] = useState<Track[]>([]);
  const [resultsLabel, setResultsLabel] = useState('');
  const [resultsView, setResultsView] = useState<'grid' | 'list'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'grid'
  );
  const [isLoadingResults, setIsLoadingResults] = useState(false);
  const [resultsError, setResultsError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // AI Music Discovery state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);

  // Trending / Charts / New Releases / Artists (real home_cache.json)
  const [trendingData, setTrendingData] = useState<{
    trendingSearches: string[];
    trendingTracks: Track[];
    topCharts: Track[];
    newReleases: Track[];
    trendingArtists: Array<{ name: string; coverUrl: string; sampleTrack: Track }>;
  }>({
    trendingSearches: DEFAULT_TRENDING_SEARCHES,
    trendingTracks: [],
    topCharts: [],
    newReleases: [],
    trendingArtists: [],
  });

  // Saved preferences & discovery history
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>([]);
  const [savedCombos, setSavedCombos] = useState<SavedCombo[]>([]);
  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [resolvingTrackId, setResolvingTrackId] = useState<string | null>(null);

  const topArtists = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of favoriteTracks) {
      const a = String(t?.artist || '').split(/[,&]|feat\.|ft\./i)[0].trim();
      if (a && a.length >= 2) counts.set(a, (counts.get(a) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => name);
  }, [favoriteTracks]);

  useEffect(() => {
    fetch('/api/discover/trending')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setTrendingData({
            trendingSearches: data.trendingSearches || DEFAULT_TRENDING_SEARCHES,
            trendingTracks: data.trendingTracks || [],
            topCharts: data.topCharts || [],
            newReleases: data.newReleases || [],
            trendingArtists: data.trendingArtists || [],
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const local = JSON.parse(localStorage.getItem(LOCAL_PREFS_KEY) || '{}');
      if (Array.isArray(local.preferredLanguages)) setPreferredLanguages(local.preferredLanguages);
      if (Array.isArray(local.savedCombos)) setSavedCombos(local.savedCombos);
      if (Array.isArray(local.recentQueries)) setRecentQueries(local.recentQueries);
    } catch {
      // ignore
    }

    const headers = getAuthHeader();
    if (!headers.Authorization) return;
    fetch('/api/discover/preferences', { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (Array.isArray(data.preferredLanguages) && data.preferredLanguages.length > 0) {
          setPreferredLanguages(data.preferredLanguages);
        }
        if (Array.isArray(data.savedCombos) && data.savedCombos.length > 0) setSavedCombos(data.savedCombos);
        if (Array.isArray(data.recentQueries) && data.recentQueries.length > 0) setRecentQueries(data.recentQueries);
      })
      .catch(() => {});
  }, []);

  const persistPrefs = useCallback(
    (nextCombos: SavedCombo[], nextRecent: string[], nextLangs: string[] = preferredLanguages) => {
      try {
        localStorage.setItem(
          LOCAL_PREFS_KEY,
          JSON.stringify({ preferredLanguages: nextLangs, savedCombos: nextCombos, recentQueries: nextRecent })
        );
      } catch {
        // ignore
      }
      const headers = getAuthHeader();
      if (!headers.Authorization) return;
      fetch('/api/discover/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          preferredLanguages: nextLangs,
          savedCombos: nextCombos,
          recentQueries: nextRecent,
        }),
      }).catch(() => {});
    },
    [preferredLanguages]
  );

  const toggleLanguage = (langId: string) => {
    setPreferredLanguages((prev) => {
      const next = prev.includes(langId) ? prev.filter((x) => x !== langId) : [...prev, langId].slice(-3);
      persistPrefs(savedCombos, recentQueries, next);
      return next;
    });
  };

  const handlePlayTrack = async (track: Track, list: Track[]) => {
    if (track.youtubeId || !(track as any).needsYoutubeResolve) {
      playTrack(track, list);
      return;
    }
    setResolvingTrackId(track.id);
    try {
      const resolved = await resolvePlayableTrack(track);
      playTrack(resolved, [resolved, ...list.filter((t) => t.id !== track.id)]);
    } finally {
      setResolvingTrackId(null);
    }
  };

  const recordRecent = useCallback(
    (q: string) => {
      const clean = q.trim();
      if (!clean || clean.length < 3) return;
      setRecentQueries((prev) => {
        const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 10);
        persistPrefs(savedCombos, next);
        return next;
      });
    },
    [savedCombos, persistPrefs]
  );

  const clearRecent = () => {
    setRecentQueries([]);
    persistPrefs(savedCombos, []);
  };

  const hasFilters =
    selectedMoods.length > 0 ||
    selectedGenres.length > 0 ||
    selectedListenWay.length > 0 ||
    selectedPodcasts.length > 0 ||
    Boolean(searchQuery.trim());

  // Fetch combined multi-select discovery results (does NOT pollute history with partial typing!)
  useEffect(() => {
    if (!hasFilters) {
      if (!aiSummary) {
        setResults([]);
        setResultsLabel('');
        setResultsError(null);
      }
      return;
    }

    setAiSummary(null);
    setIsLoadingResults(true);
    setResultsError(null);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/discover/query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            moods: selectedMoods,
            genres: selectedGenres,
            listenWay: selectedListenWay,
            podcastCategories: selectedPodcasts,
            preferredLanguages,
            q: searchQuery.trim(),
          }),
        });
        if (!res.ok) throw new Error('Discovery search unavailable.');
        const data = await res.json();
        setResults(Array.isArray(data.tracks) ? data.tracks : []);
        setResultsLabel(data.label || searchQuery.trim());
      } catch (err: any) {
        setResultsError(err?.message || 'Unable to load discovery results right now.');
      } finally {
        setIsLoadingResults(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [selectedMoods, selectedGenres, selectedListenWay, selectedPodcasts, searchQuery]);

  const toggleId = (setter: React.Dispatch<React.SetStateAction<string[]>>, id: string) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 100);
  };

  const clearAllFilters = () => {
    setSelectedMoods([]);
    setSelectedGenres([]);
    setSelectedListenWay([]);
    setSelectedPodcasts([]);
    setAiSummary(null);
    setResults([]);
    setResultsLabel('');
    setResultsError(null);
    onSearchQueryChange('');
  };

  const handleSaveCombo = () => {
    const label = [...selectedMoods, ...selectedGenres, ...selectedListenWay]
      .map((id) => findDiscoverCategory(id)?.label)
      .filter(Boolean)
      .join(' + ');
    if (!label) return;
    const combo: SavedCombo = {
      id: `combo_${Date.now()}`,
      label,
      moods: selectedMoods,
      genres: selectedGenres,
      listenWay: selectedListenWay,
    };
    const next = [combo, ...savedCombos.filter((c) => c.label !== label)].slice(0, 8);
    setSavedCombos(next);
    persistPrefs(next, recentQueries);
    setSavedNotice('Combo saved!');
    setTimeout(() => setSavedNotice(null), 1800);
  };

  const handleSaveResultsAsPlaylist = async () => {
    if (results.length === 0) return;
    const name = (resultsLabel || aiSummary || 'PlayMe Discover Mix').slice(0, 56);
    await createPlaylist(
      name,
      `Created from PlayMe Discover (${results.length} tracks)`,
      results.map((t) => t.id),
      results
    );
    setSavedNotice(`Saved "${name}" playlist!`);
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const handleApplyCombo = (combo: SavedCombo) => {
    setSelectedMoods(combo.moods || []);
    setSelectedGenres(combo.genres || []);
    setSelectedListenWay(combo.listenWay || []);
    setSelectedPodcasts([]);
    setAiSummary(null);
    onSearchQueryChange('');
    setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
  };

  const handleAiDiscover = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? aiPrompt).trim();
    if (!prompt) return;
    setAiPrompt(prompt);
    setIsLoadingAi(true);
    setResultsError(null);
    setSelectedMoods([]);
    setSelectedGenres([]);
    setSelectedListenWay([]);
    setSelectedPodcasts([]);
    onSearchQueryChange('');

    try {
      const res = await fetch('/api/discover/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI discovery failed.');
      setAiSummary(data.summary || prompt);
      setResultsLabel(prompt);
      setResults(Array.isArray(data.tracks) ? data.tracks : []);
      recordRecent(prompt);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
    } catch (err: any) {
      setResultsError(err?.message || 'Unable to run AI Music Discovery.');
    } finally {
      setIsLoadingAi(false);
    }
  };

  // Glossy translucent frosted category cards (matching PlayMe's signature look!)
  const renderCategoryCard = (
    item: DiscoverCategoryItem,
    isSelected: boolean,
    onClick: () => void
  ) => (
    <button
      key={item.id}
      type="button"
      onClick={onClick}
      className={`relative overflow-hidden rounded-2xl px-4 py-3.5 h-[78px] md:h-[84px] text-left transition-all duration-200 cursor-pointer group backdrop-blur-xl border flex items-center justify-center gap-2.5 ${
        isSelected
          ? 'ring-2 ring-white border-white/60 scale-[1.03] shadow-[0_0_28px_rgba(236,72,153,0.45)]'
          : 'border-white/15 hover:border-white/35 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(0,0,0,0.35)]'
      }`}
    >
      {/* Translucent gradient tint so ambient video/art softly shows through */}
      <div className={`absolute inset-0 bg-gradient-to-br ${item.gradient} ${isSelected ? 'opacity-85' : 'opacity-60 group-hover:opacity-80'} transition-opacity`} />
      {/* Subtle glass sheen */}
      <div className="absolute inset-0 bg-gradient-to-b from-white/15 via-transparent to-black/25 pointer-events-none" />

      <DiscoverCategoryIcon
        id={item.id}
        size={18}
        className="relative z-10 text-white/95 drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] group-hover:scale-110 transition-transform shrink-0"
      />
      <span className="relative z-10 text-xs md:text-[13px] font-extrabold text-white tracking-tight leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] line-clamp-2">
        {item.label}
      </span>
    </button>
  );

  const activeChips = [
    ...selectedMoods.map((id) => ({ group: 'moods' as const, item: findDiscoverCategory(id) })),
    ...selectedGenres.map((id) => ({ group: 'genres' as const, item: findDiscoverCategory(id) })),
    ...selectedListenWay.map((id) => ({ group: 'listenWay' as const, item: findDiscoverCategory(id) })),
    ...selectedPodcasts.map((id) => ({ group: 'podcasts' as const, item: findDiscoverCategory(id) })),
  ].filter((x) => Boolean(x.item));

  // Translucent Grid Result Card (16:9 art + play overlay + duration badge + actions)
  const renderGridTrackCard = (track: Track, list: Track[]) => {
    const active = currentTrack?.youtubeId === track.youtubeId || currentTrack?.id === track.id;
    const liked = isFavorite(track.id);
    const dur = formatDuration(track.duration);
    return (
      <div
        key={track.id}
        onClick={() => void handlePlayTrack(track, list)}
        className={`rounded-2xl p-2.5 border backdrop-blur-xl cursor-pointer group transition-all duration-200 flex flex-col gap-2.5 ${
          active
            ? 'bg-pink-500/20 border-pink-400/50 shadow-[0_0_24px_rgba(236,72,153,0.18)]'
            : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 hover:border-white/25 hover:-translate-y-0.5'
        }`}
      >
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black/40 border border-white/10">
          <img
            src={track.coverUrl}
            alt={track.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/25">
            <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 text-white flex items-center justify-center shadow-[0_0_20px_rgba(236,72,153,0.6)]">
              <Play size={18} fill="currentColor" className="ml-0.5" />
            </div>
          </div>
          {dur && (
            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[10px] font-mono font-semibold text-white/90">
              {dur}
            </span>
          )}
        </div>

        <div className="flex items-start justify-between gap-2 px-0.5">
          <div className="min-w-0 flex-1">
            <h4 className={`text-xs md:text-[13px] font-bold truncate leading-snug ${active ? 'text-pink-300' : 'text-white'}`}>
              {track.title}
            </h4>
            <p className="text-[11px] text-white/55 truncate mt-0.5">{track.artist}</p>
          </div>
          <div className="flex items-center shrink-0 -mr-1" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => toggleFavorite(track.id, track)}
              className="p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              title={liked ? 'Remove from favorites' : 'Save to favorites'}
            >
              <Heart size={14} className={liked ? 'fill-pink-500 text-pink-500' : 'text-white/45 hover:text-white'} />
            </button>
            <SongActionsMenu track={track} />
          </div>
        </div>
      </div>
    );
  };

  // Translucent List Result Row (spacious & glassy)
  const renderListTrackRow = (track: Track, list: Track[], index: number) => {
    const active = currentTrack?.youtubeId === track.youtubeId || currentTrack?.id === track.id;
    const liked = isFavorite(track.id);
    const dur = formatDuration(track.duration);
    return (
      <div
        key={track.id}
        onClick={() => void handlePlayTrack(track, list)}
        className={`px-2.5 py-2 md:px-3 md:py-2.5 rounded-xl md:rounded-2xl border backdrop-blur-md flex items-center gap-2.5 md:gap-3.5 cursor-pointer group transition-colors ${
          active
            ? 'bg-pink-500/18 border-pink-400/45 shadow-[0_0_20px_rgba(236,72,153,0.14)]'
            : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.06] hover:border-white/15'
        }`}
      >
        <span className="hidden sm:inline text-[11px] font-mono text-white/35 w-5 text-center shrink-0">
          {String(index + 1).padStart(2, '0')}
        </span>
        <div className="w-11 h-11 md:w-12 md:h-12 rounded-lg md:rounded-xl overflow-hidden shrink-0 border border-white/10 relative bg-black/40">
          <img src={track.coverUrl} alt={track.title} loading="lazy" decoding="async" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Play size={15} fill="currentColor" className="text-white" />
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <h4 className={`text-xs md:text-sm font-bold truncate ${active ? 'text-pink-300' : 'text-white'}`}>
            {track.title}
          </h4>
          <p className="text-[11px] text-white/55 truncate mt-0.5">{track.artist}</p>
        </div>
        {dur && (
          <span className="hidden sm:inline text-[11px] font-mono text-white/45 shrink-0">{dur}</span>
        )}
        <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => toggleFavorite(track.id, track)}
            className="p-2 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Heart size={14} className={liked ? 'fill-pink-500 text-pink-500' : 'text-white/40 hover:text-white'} />
          </button>
          <SongActionsMenu track={track} />
        </div>
      </div>
    );
  };

  const handleOpenCategory = (item: DiscoverCategoryItem) => {
    setOpenedCategory(item);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCombineFromShowcase = (other: DiscoverCategoryItem) => {
    const base = openedCategory;
    setOpenedCategory(null);
    setSelectedMoods([]);
    setSelectedGenres([]);
    setSelectedListenWay([]);
    setSelectedPodcasts([]);
    const apply = (cat: DiscoverCategoryItem) => {
      if (cat.group === 'moods') setSelectedMoods((p) => (p.includes(cat.id) ? p : [...p, cat.id]));
      else if (cat.group === 'genres') setSelectedGenres((p) => (p.includes(cat.id) ? p : [...p, cat.id]));
      else if (cat.group === 'listenWay') setSelectedListenWay((p) => (p.includes(cat.id) ? p : [...p, cat.id]));
      else setSelectedPodcasts((p) => (p.includes(cat.id) ? p : [...p, cat.id]));
    };
    if (base) apply(base);
    apply(other);
    setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 150);
  };

  if (openedCategory && !searchQuery.trim()) {
    return (
      <DiscoverCategoryPage
        category={openedCategory}
        preferredLanguages={preferredLanguages}
        topArtists={topArtists}
        onBack={() => setOpenedCategory(null)}
        onCombineWith={handleCombineFromShowcase}
      />
    );
  }

  const isActivelySearching = Boolean(
    activeChips.length > 0 || searchQuery.trim() || aiSummary || isLoadingResults || isLoadingAi || resultsError
  );

  const resultsPanelNode = isActivelySearching ? (
    <div ref={resultsRef} className="scroll-mt-20">
      <section className="rounded-2xl md:rounded-3xl border border-white/10 bg-black/45 md:bg-black/32 backdrop-blur-lg p-3 sm:p-4 md:p-6 space-y-3.5 md:space-y-5 shadow-[0_16px_50px_rgba(0,0,0,0.35)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/10 pb-3">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h3 className="text-sm md:text-base font-black text-white truncate">
                {isLoadingAi
                  ? 'AI is curating real tracks...'
                  : aiSummary
                    ? aiSummary
                    : resultsLabel
                      ? resultsLabel
                      : searchQuery.trim()
                        ? searchQuery.trim()
                        : 'Combined Discovery'}
              </h3>
              {!isLoadingResults && !isLoadingAi && results.length > 0 && (
                <span className="text-[10px] font-mono text-white/45 uppercase shrink-0">
                  {results.length} tracks
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={clearAllFilters}
              className="sm:hidden px-2.5 py-1 rounded-full bg-white/10 text-[10px] font-bold text-white/75 shrink-0 cursor-pointer"
            >
              Clear
            </button>
          </div>

          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map(({ group, item }) => (
                <button
                  key={`${group}_${item!.id}`}
                  type="button"
                  onClick={() => {
                    if (group === 'moods') toggleId(setSelectedMoods, item!.id);
                    else if (group === 'genres') toggleId(setSelectedGenres, item!.id);
                    else if (group === 'listenWay') toggleId(setSelectedListenWay, item!.id);
                    else toggleId(setSelectedPodcasts, item!.id);
                  }}
                  className="px-2.5 py-1 rounded-full bg-pink-500/25 border border-pink-400/45 text-[11px] font-bold text-pink-100 flex items-center gap-1 cursor-pointer hover:bg-rose-500/35"
                >
                  <span className="flex items-center gap-1.5">
                    <DiscoverCategoryIcon id={item!.id} size={12} className="text-pink-100" />
                    <span>{item!.label}</span>
                  </span>
                  <X size={11} />
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
            <div className="flex items-center bg-black/30 border border-white/10 rounded-full p-0.5">
              <button
                type="button"
                onClick={() => setResultsView('list')}
                title="List view"
                className={`p-1.5 rounded-full cursor-pointer transition-colors ${resultsView === 'list' ? 'bg-white/20 text-white' : 'text-white/45 hover:text-white'}`}
              >
                <List size={13} />
              </button>
              <button
                type="button"
                onClick={() => setResultsView('grid')}
                title="Grid view"
                className={`p-1.5 rounded-full cursor-pointer transition-colors ${resultsView === 'grid' ? 'bg-white/20 text-white' : 'text-white/45 hover:text-white'}`}
              >
                <LayoutGrid size={13} />
              </button>
            </div>

            {results.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSaveResultsAsPlaylist()}
                className="px-2.5 md:px-3 py-1.5 rounded-full bg-white/10 hover:bg-[#00f2ff]/20 border border-white/10 hover:border-[#00f2ff]/40 text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ListPlus size={13} className="text-[#00f2ff]" />
                <span className="hidden sm:inline">Save Playlist</span>
                <span className="sm:hidden">Save</span>
              </button>
            )}

            {(selectedMoods.length > 0 || selectedGenres.length > 0) && (
              <button
                type="button"
                onClick={handleSaveCombo}
                className="px-2.5 md:px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer"
              >
                <Bookmark size={12} /> <span className="hidden sm:inline">Save Combo</span>
              </button>
            )}

            {results.length > 0 && (
              <button
                type="button"
                onClick={() => playTrack(results[0], results)}
                className="px-3.5 md:px-4 py-1.5 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shadow-[0_0_18px_rgba(236,72,153,0.35)]"
              >
                <Play size={11} fill="currentColor" /> Play All
              </button>
            )}

            <button
              type="button"
              onClick={clearAllFilters}
              className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/15 text-[11px] font-semibold text-white/70 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        {savedNotice && (
          <span className="inline-block text-[11px] font-bold text-emerald-300 bg-emerald-500/15 px-2.5 py-0.5 rounded-full">
            {savedNotice}
          </span>
        )}

        {isLoadingResults || isLoadingAi ? (
          <div className="py-10 text-center text-pink-400 flex flex-col items-center gap-2">
            <Loader2 size={24} className="animate-spin" />
            <p className="text-xs text-white/60">Finding playable tracks...</p>
          </div>
        ) : resultsError ? (
          <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{resultsError}</span>
          </div>
        ) : results.length === 0 ? (
          <p className="py-10 text-center text-xs text-white/50">
            No matching results found. Try fewer filters or another search phrase.
          </p>
        ) : resultsView === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 md:gap-3.5">
            {results.map((t) => renderGridTrackCard(t, results))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5 md:gap-2.5">
            {results.map((t, i) => renderListTrackRow(t, results, i))}
          </div>
        )}
      </section>
    </div>
  ) : null;

  return (
    <div className="flex flex-col gap-5 md:gap-9 pb-32">
      {/* When actively searching, show Results immediately at the TOP on mobile & desktop */}
      {resultsPanelNode}

      {/* Optional inline search bar when used standalone inside Live/Hub tab */}
      {showInlineSearch && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h2 className="text-2xl md:text-3xl font-black text-white flex items-center gap-2.5">
              <span>PlayMe Discover</span>
              <Compass className="text-[#00f2ff]" size={26} />
            </h2>
            <p className="text-xs text-white/50 font-mono uppercase tracking-widest mt-1">
              Moods, genres, charts, & podcasts
            </p>
          </div>
          <div className="relative w-full md:w-80">
            <Search size={15} className="absolute left-3.5 top-3 text-white/40" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search songs, artists, podcasts..."
              className="w-full pl-10 pr-4 py-2.5 rounded-full bg-black/30 backdrop-blur-xl border border-white/15 text-xs md:text-sm text-white placeholder-white/40 focus:outline-hidden focus:border-[#00f2ff] transition-all"
            />
          </div>
        </div>
      )}

      {/* Languages & Trending (tucked below results when searching on mobile) */}
      <section className={`space-y-2.5 ${isActivelySearching ? 'hidden md:block' : ''}`}>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          <span className="text-[10px] font-mono uppercase tracking-widest text-white/45 font-bold shrink-0 mr-1">
            Languages
          </span>
          {DISCOVER_LANGUAGES.map((lang) => {
            const active = preferredLanguages.includes(lang.id);
            return (
              <button
                key={lang.id}
                type="button"
                onClick={() => toggleLanguage(lang.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-all shrink-0 border ${
                  active
                    ? 'bg-white text-black border-white shadow-sm'
                    : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/10 text-white/70 hover:text-white'
                }`}
              >
                {lang.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-mono uppercase tracking-widest text-pink-300 font-bold flex items-center gap-1 mr-1">
            <TrendingUp size={12} /> Trending
          </span>
          {trendingData.trendingSearches.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                onSearchQueryChange(term);
                recordRecent(term);
              }}
              className="px-3 py-1 rounded-full bg-black/25 hover:bg-white/[0.12] backdrop-blur-md border border-white/10 text-[11px] text-white/85 hover:text-white cursor-pointer transition-colors"
            >
              {term}
            </button>
          ))}
        </div>

        {(recentQueries.length > 0 || savedCombos.length > 0) && (
          <div className="flex items-center gap-2 flex-wrap">
            {savedCombos.map((combo) => (
              <button
                key={combo.id}
                type="button"
                onClick={() => handleApplyCombo(combo)}
                className="px-3 py-1 rounded-full bg-pink-500/20 hover:bg-pink-500/30 backdrop-blur-md border border-pink-400/35 text-[11px] font-semibold text-pink-100 flex items-center gap-1 cursor-pointer"
              >
                <Bookmark size={10} className="fill-current" /> {combo.label}
              </button>
            ))}
            {recentQueries.slice(0, 6).map((rq) => (
              <button
                key={rq}
                type="button"
                onClick={() => onSearchQueryChange(rq)}
                className="px-3 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.1] backdrop-blur-md border border-white/10 text-[11px] text-white/60 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <History size={10} /> {rq}
              </button>
            ))}
            {recentQueries.length > 0 && (
              <button
                type="button"
                onClick={clearRecent}
                className="text-[10px] text-white/35 hover:text-rose-300 px-1.5 cursor-pointer"
              >
                Clear history
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. Translucent Results Panel moved to top for instant mobile UX */}

      {/* 4. Moods & Activities (12) — hidden on mobile during active search for instant focus */}
      <section className={`space-y-3.5 ${isActivelySearching ? 'hidden md:block' : ''}`}>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg md:text-xl font-black text-white flex items-center gap-2">
              <Compass size={18} className="text-pink-400" /> Moods & Activities
            </h3>
            <p className="text-[11px] text-white/50">Music for every moment — pick one or combine with genres.</p>
          </div>
          {selectedMoods.length > 0 && (
            <span className="text-[10px] font-mono font-bold text-pink-300 uppercase">
              {selectedMoods.length} selected
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {MOOD_CATEGORIES.map((item) =>
            renderCategoryCard(item, selectedMoods.includes(item.id), () => handleOpenCategory(item))
          )}
        </div>
      </section>

      {/* 5. Music by Genre (23) */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg md:text-xl font-black text-white flex items-center gap-2">
              <Disc3 size={18} className="text-[#00f2ff]" /> Music by Genre
            </h3>
            <p className="text-[11px] text-white/50">Multi-select genres to mix with your mood.</p>
          </div>
          {selectedGenres.length > 0 && (
            <span className="text-[10px] font-mono font-bold text-[#00f2ff] uppercase">
              {selectedGenres.length} selected
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {GENRE_CATEGORIES.map((item) =>
            renderCategoryCard(item, selectedGenres.includes(item.id), () => handleOpenCategory(item))
          )}
        </div>
      </section>

      {/* 6. Listen Your Way (10) */}
      <section className="space-y-3.5">
        <div>
          <h3 className="text-lg md:text-xl font-black text-white">Listen Your Way</h3>
          <p className="text-[11px] text-white/50">Charts, New Releases, Stations, Seasonal & Curated collections.</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {LISTEN_YOUR_WAY_CATEGORIES.map((item) =>
            renderCategoryCard(item, selectedListenWay.includes(item.id), () => handleOpenCategory(item))
          )}
        </div>
      </section>

      {/* 7. Trending Artists (Real Home Cache) */}
      {trendingData.trendingArtists.length > 0 && (
        <section className="space-y-3.5">
          <h3 className="text-lg md:text-xl font-black text-white">Trending Artists</h3>
          <HorizontalRail>
            {trendingData.trendingArtists.map((artist) => (
              <button
                key={artist.name}
                type="button"
                onClick={() => {
                  onSearchQueryChange(artist.name);
                  recordRecent(artist.name);
                }}
                className="flex flex-col items-center gap-2 w-24 shrink-0 cursor-pointer group"
              >
                <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-white/15 group-hover:border-pink-400 transition-colors shadow-lg">
                  <img
                    src={artist.coverUrl}
                    alt={artist.name}
                    draggable={false}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <span className="text-[11px] font-bold text-white/85 group-hover:text-pink-300 truncate w-full text-center">
                  {artist.name}
                </span>
              </button>
            ))}
          </HorizontalRail>
        </section>
      )}

      {/* 8. New Releases (Real Home Cache) */}
      {trendingData.newReleases.length > 0 && (
        <section className="space-y-3.5">
          <h3 className="text-lg md:text-xl font-black text-white">New Releases</h3>
          <HorizontalRail>
            {trendingData.newReleases.map((track) => (
              <div
                key={track.id}
                onClick={() => playTrack(track, trendingData.newReleases)}
                className="w-40 shrink-0 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] backdrop-blur-xl border border-white/10 p-2.5 cursor-pointer group transition-all"
              >
                <div className="w-full aspect-square rounded-xl overflow-hidden relative border border-white/10 mb-2">
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    draggable={false}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="w-9 h-9 rounded-full bg-pink-500 text-white flex items-center justify-center shadow-lg">
                      <Play size={15} fill="currentColor" className="ml-0.5" />
                    </div>
                  </div>
                </div>
                <p className="text-xs font-bold text-white truncate">{track.title}</p>
                <p className="text-[10px] text-white/50 truncate">{track.artist}</p>
              </div>
            ))}
          </HorizontalRail>
        </section>
      )}

      {/* 9. Podcasts by Category (19) */}
      <section className="space-y-3.5">
        <div>
          <h3 className="text-lg md:text-xl font-black text-white flex items-center gap-2">
            <Mic size={18} className="text-purple-400" /> Podcasts by Category
          </h3>
          <p className="text-[11px] text-white/50">Explore real full-length podcast episodes across 19 categories.</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {PODCAST_CATEGORIES.map((item) =>
            renderCategoryCard(item, selectedPodcasts.includes(item.id), () => handleOpenCategory(item))
          )}
        </div>
      </section>
    </div>
  );
};
