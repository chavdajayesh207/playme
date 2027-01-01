/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Track, CustomPlaylist } from '../types';
import { TRACKS, GENRES, GenreItem } from '../data';
import { playmeDb, getUserTracks, getUserGenres, saveUserTrack, deleteUserTrack, saveUserGenre, deleteUserGenre } from '../lib/db';
import { queueSyncAction } from '../lib/sync';
import { useAuth } from './AuthContext';
import { trackEvent } from '../lib/behaviorTracker';
import { canAccessTestOfflineCatalog } from '../lib/testCatalogAccess';

interface AudioPlayerContextType {
  currentTrack: Track;
  isPlaying: boolean;
  volume: number;
  isShuffle: boolean;
  isRepeat: boolean;
  favoriteIds: string[];
  queue: Track[];
  allTracks: Track[];
  allGenres: GenreItem[];
  playlists: CustomPlaylist[];
  playTrack: (track: Track, customQueue?: Track[]) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  playbackRate: number;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  toggleFavorite: (trackId: string, trackObj?: Track) => void;
  reorderFavorites: (orderedIds: string[]) => Promise<void>;
  removeFavoritesBulk: (trackIds: string[]) => Promise<void>;
  isFavorite: (trackId: string) => boolean;
  favoriteTracks: Track[];
  addUserTrack: (track: Track, audioFile?: File | null, coverFile?: File | null) => Promise<void>;
  removeUserTrack: (trackId: string) => Promise<void>;
  addUserGenre: (genre: GenreItem) => Promise<void>;
  removeUserGenre: (genreId: string) => Promise<void>;
  isHomeTabActive: boolean;
  setIsHomeTabActive: (active: boolean) => void;
  isSocialMode: boolean;
  setIsSocialMode: (active: boolean) => void;
  showDashboard: boolean;
  setShowDashboard: (show: boolean) => void;
  isYtFallbackActive: boolean;
  videoOpacity: number;
  setVideoOpacity: (opacity: number) => void;
  createPlaylist: (name: string, description?: string, initialTrackIds?: string[], initialTracks?: Track[]) => Promise<string | undefined>;
  updatePlaylist: (id: string, name: string, description?: string) => Promise<void>;
  deletePlaylist: (id: string) => void;
  reorderPlaylists: (orderedPlaylists: CustomPlaylist[]) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, trackId: string, trackObj?: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  setPlaylistTrackOrder: (playlistId: string, orderedTrackIds: string[]) => Promise<void>;
  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (trackId: string) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  setQueueOrder: (newQueue: Track[]) => void;
  clearQueue: () => void;
  saveQueueAsPlaylist: (name: string) => void;
  toggleDemoTrack: (trackId: string) => void;
  downloadTrack: (track: Track, format: 'mp3' | 'mp4') => Promise<void>;
  downloadingTrackId: string | null;
  downloadProgress: number;
  lyricsOffset: number;
  setLyricsOffset: (offset: number) => void;
  audioQuality: 'Lossless' | 'High' | 'Data Saver';
  setAudioQuality: (quality: 'Lossless' | 'High' | 'Data Saver') => void;
  placeholderRect: DOMRect | null;
  setPlaceholderRect: (rect: DOMRect | null) => void;
  isSubscribed: boolean;
  setIsSubscribed: (subscribed: boolean) => void;
  isAutoplay: boolean;
  setIsAutoplay: (autoplay: boolean) => void;
  vibeQueue: Track[];
  loadingVibeQueue: boolean;
  generateVibeQueue: (track: Track, force?: boolean) => Promise<void>;
  startRadio: (track: Track) => Promise<void>;
  continueMyMood: () => Promise<void>;
  youtubeCaptionsEnabled: boolean;
  toggleYoutubeCaptions: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextType | undefined>(undefined);
export interface AudioTimeContextType {
  currentTime: number;
  duration: number;
}
export const AudioTimeContext = createContext<AudioTimeContextType | undefined>(undefined);

export const useAudioTime = () => {
  const context = useContext(AudioTimeContext);
  if (!context) {
    throw new Error('useAudioTime must be used within an AudioTimeProvider');
  }
  return context;
};


const StableYoutubeIframe = React.memo(() => {
  return (
    // Outer container clips the top and bottom edges of the YouTube iframe
    // to hide any residual YouTube chrome (title bar ~40px top, time bar ~50px bottom)
    // that may briefly appear during load/pause states even with controls:0.
    // This is standard video framing — we're cropping, not hiding required branding.
    <div
      className="bg-black"
      style={{
        position: 'absolute',
        top: 0, left: 0, right: 0, bottom: 0,
        overflow: 'hidden',
      }}
    >
      <div
        dangerouslySetInnerHTML={{ __html: '<div id="youtube-player-iframe" class="w-full h-full bg-black"></div>' }}
        style={{
          position: 'absolute',
          top: '-72px',
          left: 0,
          right: 0,
          bottom: '-58px',
        }}
      />
    </div>
  );
}, () => true);

export const AudioPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.uid || 'local_user';
  const hasTestCatalogAccess = canAccessTestOfflineCatalog(user?.email);

  const [allTracks, setAllTracks] = useState<Track[]>([]);
  const [allGenres, setAllGenres] = useState<GenreItem[]>([]);
  const [currentTrack, setCurrentTrack] = useState<Track>(TRACKS[0]);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const isPlayingRef = useRef<boolean>(false);
  const currentTrackRef = useRef<Track>(TRACKS[0]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(TRACKS[0].duration);
  const [volume, setVolumeState] = useState<number>(0.75);
  const [playbackRate, setPlaybackRateState] = useState<number>(1);
  const [isShuffle, setIsShuffle] = useState<boolean>(false);
  const [isRepeat, setIsRepeat] = useState<boolean>(false);
  const isRepeatRef = useRef<boolean>(false);
  useEffect(() => {
    isRepeatRef.current = isRepeat;
  }, [isRepeat]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [manuallyQueued, setManuallyQueued] = useState<Track[]>([]);
  const [isYtFallbackActive, setIsYtFallbackActive] = useState<boolean>(false);
  const [isHomeTabActive, setIsHomeTabActive] = useState<boolean>(true);
  const [isSocialMode, setIsSocialMode] = useState<boolean>(false);
  const isHomeTabActiveRef = useRef<boolean>(true);
  const [showDashboard, setShowDashboard] = useState<boolean>(true);
  const [audioQuality, setAudioQuality] = useState<'Lossless' | 'High' | 'Data Saver'>('High');

  useEffect(() => {
    isHomeTabActiveRef.current = isHomeTabActive;
  }, [isHomeTabActive]);

  const [videoOpacity, setVideoOpacity] = useState<number>(0.85);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [favoriteTracksMap, setFavoriteTracksMap] = useState<Record<string, Track>>({});
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>([]);
  const playlistsRef = useRef<CustomPlaylist[]>([]);
  useEffect(() => {
    playlistsRef.current = playlists;
  }, [playlists]);

  const sanitizeTrackSnapshot = (t: Track): Track => ({
    id: String(t.id),
    title: t.title || 'Unknown Title',
    artist: t.artist || 'Unknown Artist',
    album: t.album || '',
    duration: typeof t.duration === 'number' ? t.duration : 0,
    url: t.url || (t.youtubeId ? `https://www.youtube.com/watch?v=${t.youtubeId}` : ''),
    coverUrl: t.coverUrl || (t.youtubeId ? `https://i.ytimg.com/vi/${t.youtubeId}/hqdefault.jpg` : ''),
    genre: t.genre || 'Music',
    description: t.description,
    isYoutube: t.isYoutube,
    youtubeId: t.youtubeId,
    isDemo: t.isDemo,
    isOffline: t.isOffline,
    category: t.category,
    isPodcast: t.isPodcast,
    hasLyrics: t.hasLyrics,
  });

  const commitPlaylists = (next: CustomPlaylist[]) => {
    playlistsRef.current = next;
    setPlaylists(next);
    pushCloudSync({ playlists: next });
  };
  const [downloadingTrackId, setDownloadingTrackId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [offlineSourceUrl, setOfflineSourceUrl] = useState<string | null>(null);
  const [lyricsOffset, setLyricsOffset] = useState<number>(0);
  const [placeholderRect, setPlaceholderRect] = useState<DOMRect | null>(null);
  const [isSubscribed, setIsSubscribed] = useState<boolean>(() => {
    return localStorage.getItem('playme_is_subscribed') === 'true';
  });
  const [youtubeCaptionsEnabled, setYoutubeCaptionsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('playme_yt_cc_enabled') === 'true';
    } catch {
      return false;
    }
  });
  const youtubeCaptionsRef = useRef<boolean>(youtubeCaptionsEnabled);
  youtubeCaptionsRef.current = youtubeCaptionsEnabled;

  const applyYoutubeCaptionsState = (player: any, enabled: boolean, retry = true) => {
    if (!player) return;
    try {
      if (enabled) {
        if (typeof player.loadModule === 'function') {
          player.loadModule('captions');
          player.loadModule('cc');
        }
        const applyTrack = () => {
          try {
            let track: any = null;
            if (typeof player.getOption === 'function') {
              const list = player.getOption('captions', 'tracklist');
              if (Array.isArray(list) && list.length > 0) {
                track =
                  list.find((t: any) => String(t?.languageCode || '').toLowerCase() === 'en') ||
                  list.find((t: any) => String(t?.languageCode || '').toLowerCase().startsWith('en')) ||
                  list[0];
              }
            }
            const nextTrack = track?.languageCode ? { languageCode: track.languageCode } : { languageCode: 'en' };
            if (typeof player.setOption === 'function') {
              player.setOption('captions', 'track', nextTrack);
              player.setOption('cc', 'track', nextTrack);
            }
          } catch { /* ignore until module finishes loading */ }
        };
        applyTrack();
        if (retry) {
          window.setTimeout(() => { if (youtubeCaptionsRef.current) applyTrack(); }, 350);
          window.setTimeout(() => { if (youtubeCaptionsRef.current) applyTrack(); }, 950);
        }
      } else {
        if (typeof player.setOption === 'function') {
          player.setOption('captions', 'track', {});
          player.setOption('cc', 'track', {});
        }
        if (typeof player.unloadModule === 'function') {
          player.unloadModule('captions');
          player.unloadModule('cc');
        }
      }
    } catch {
      // YouTube throws if module isn't ready yet; onApiChange / PLAYING retries safely
    }
  };

  const toggleYoutubeCaptions = () => {
    setYoutubeCaptionsEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('playme_yt_cc_enabled', next ? 'true' : 'false');
      } catch {
        // ignore storage errors
      }
      youtubeCaptionsRef.current = next;
      applyYoutubeCaptionsState(ytPlayerRef.current, next);
      return next;
    });
  };

  const handleSetSubscribed = (val: boolean) => {
    setIsSubscribed(val);
    localStorage.setItem('playme_is_subscribed', val ? 'true' : 'false');
  };

  const pushCloudSync = async (updates: { favorites?: string[], favoriteTracks?: Track[], queue?: Track[], history?: any[], followedArtists?: string[], playlists?: CustomPlaylist[] }) => {
    if (userId === 'local_user') return;
    try {
      const token = localStorage.getItem('playme_auth_token');
      if (token) {
        // Optimistically don't wait for this to finish
        fetch('/api/user/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(updates)
        }).catch(e => console.warn('Cloud sync error:', e));
      }
    } catch (err) {
      console.warn('Failed to push cloud sync data:', err);
    }
  };

  const [isAutoplay, setIsAutoplay] = useState<boolean>(() => {
    return localStorage.getItem('playme_autoplay') !== 'false';
  });
  const [vibeQueue, setVibeQueue] = useState<Track[]>([]);
  const [loadingVibeQueue, setLoadingVibeQueue] = useState<boolean>(false);

  useEffect(() => {
    localStorage.setItem('playme_autoplay', isAutoplay ? 'true' : 'false');
  }, [isAutoplay]);

  const generateVibeQueue = async (track: Track, force = false) => {
    if (!track) return;
    if (!isAutoplay && !force) return;

    setLoadingVibeQueue(true);
    try {
      const historyRes = queue.slice(0, 5).map(t => `${t.title} by ${t.artist}`);
      const res = await fetch('/api/ai/vibe-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: track.title,
          artist: track.artist,
          genre: track.genre,
          history: historyRes
        })
      });

      if (res.ok) {
        const data = await res.json();
        const tracks = data.tracks || [];
        setVibeQueue(tracks);
        
        if (tracks.length > 0) {
          const queueIds = new Set(queue.map(t => t.id));
          const newVibeTracks = tracks.filter((t: Track) => !queueIds.has(t.id) && t.id !== track.id);
          if (newVibeTracks.length > 0) {
            setQueue((prev) => [...prev, ...newVibeTracks]);
          }
        }
      }
    } catch (err) {
      console.error('Failed to generate AI vibe queue:', err);
    } finally {
      setLoadingVibeQueue(false);
    }
  };

  const startRadio = async (track: Track) => {
    if (!track) return;
    setLoadingVibeQueue(true);
    try {
      const res = await fetch('/api/ai/vibe-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: track.title,
          artist: track.artist,
          genre: track.genre
        })
      });

      if (res.ok) {
        const data = await res.json();
        const tracks = data.tracks || [];
        setVibeQueue(tracks);
        playTrack(track, [track, ...tracks]);
      }
    } catch (err) {
      console.error('Failed to start radio:', err);
    } finally {
      setLoadingVibeQueue(false);
    }
  };

  const continueMyMood = async () => {
    if (!currentTrack) return;
    setLoadingVibeQueue(true);
    try {
      const seedTrack = queue.length > 0 ? queue[queue.length - 1] : currentTrack;
      const res = await fetch('/api/ai/vibe-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: seedTrack.title,
          artist: seedTrack.artist,
          genre: seedTrack.genre
        })
      });

      if (res.ok) {
        const data = await res.json();
        const tracks = data.tracks || [];
        if (tracks.length > 0) {
          setVibeQueue((prev) => [...prev, ...tracks]);
          const queueIds = new Set(queue.map(t => t.id));
          const newTracks = tracks.filter((t: Track) => !queueIds.has(t.id));
          setQueue((prev) => [...prev, ...newTracks]);
        }
      }
    } catch (err) {
      console.error('Failed to continue mood:', err);
    } finally {
      setLoadingVibeQueue(false);
    }
  };

  // Automatically fetch recommendations when nearing the end of the queue
  useEffect(() => {
    if (!currentTrack || !isAutoplay) return;
    
    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    
    // If the queue is empty, or we are currently playing the very last track in the queue:
    if (queue.length === 0 || currentIndex >= queue.length - 1) {
      const timeout = setTimeout(() => {
        // Fetch 10 more songs to append to the queue to keep the music playing!
        continueMyMood(); 
      }, 2000); // 2-second debounce
      return () => clearTimeout(timeout);
    }
  }, [currentTrack?.id, queue.length, isAutoplay]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    async function resolveOfflineSrc() {
      if (currentTrack) {
        try {
          const trackFromDb = await playmeDb.tracks.get(currentTrack.id);
          if (active && trackFromDb && trackFromDb.audioBlob) {
            objectUrl = URL.createObjectURL(trackFromDb.audioBlob);
            setOfflineSourceUrl(objectUrl);
            console.log(`[Offline Playback] Resolving offline blob source for ${currentTrack.title}`);
          } else {
            setOfflineSourceUrl(null);
          }
        } catch {
          setOfflineSourceUrl(null);
        }
      }
    }
    resolveOfflineSrc();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [currentTrack?.id]);

  useEffect(() => {
    async function loadUserData() {
      try {
        const dbPlaylists = await playmeDb.playlists
          .where('userId')
          .equals(userId)
          .and((p) => p.isDeleted === 0)
          .toArray();

        const sortedDbPlaylists = [...dbPlaylists].sort((a, b) => {
          const pa = typeof a.position === 'number' ? a.position : Number.MAX_SAFE_INTEGER;
          const pb = typeof b.position === 'number' ? b.position : Number.MAX_SAFE_INTEGER;
          if (pa !== pb) return pa - pb;
          return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
        });

        const formattedPlaylists: CustomPlaylist[] = [];
        for (let idx = 0; idx < sortedDbPlaylists.length; idx++) {
          const p = sortedDbPlaylists[idx];
          const songs = await playmeDb.playlist_songs
            .where('playlistId')
            .equals(p.id)
            .and((s) => s.isDeleted === 0)
            .toArray();

          const sortedSongs = [...songs].sort((a, b) => {
            const pa = typeof a.position === 'number' ? a.position : Number.MAX_SAFE_INTEGER;
            const pb = typeof b.position === 'number' ? b.position : Number.MAX_SAFE_INTEGER;
            if (pa !== pb) return pa - pb;
            return new Date(a.addedAt || 0).getTime() - new Date(b.addedAt || 0).getTime();
          });

          const trackIds =
            sortedSongs.length > 0
              ? sortedSongs.map((s) => s.trackId)
              : Array.isArray(p.trackIds)
                ? p.trackIds
                : [];

          const songDataMap = new Map<string, Track>();
          if (Array.isArray(p.tracks)) {
            for (const tr of p.tracks) {
              if (tr && tr.id) songDataMap.set(String(tr.id), sanitizeTrackSnapshot(tr));
            }
          }
          for (const s of sortedSongs) {
            if (s.trackData && s.trackData.id && !songDataMap.has(String(s.trackData.id))) {
              songDataMap.set(String(s.trackData.id), sanitizeTrackSnapshot(s.trackData));
            }
          }
          const hydratedTracks: Track[] = trackIds
            .map((tid: string) => songDataMap.get(String(tid)))
            .filter((t: Track | undefined): t is Track => Boolean(t));

          formattedPlaylists.push({
            id: p.id,
            name: p.name,
            description: p.description,
            trackIds,
            tracks: hydratedTracks.length > 0 ? hydratedTracks : undefined,
            createdAt: p.createdAt,
            position: typeof p.position === 'number' ? p.position : idx,
            coverUrl: p.coverUrl || hydratedTracks[0]?.coverUrl,
          });
        }

        if (formattedPlaylists.length === 0 && hasTestCatalogAccess) {
          const samplePlaylist = {
            id: 'vibes-playlist',
            name: 'Chill Vibes',
            description: 'Smooth rhythms & cloud classics',
            userId,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            isDeleted: 0
          };
          await playmeDb.playlists.put(samplePlaylist);
          await playmeDb.playlist_songs.put({
            id: 'vibes-playlist_charlie-puth-how-long',
            playlistId: 'vibes-playlist',
            trackId: 'charlie-puth-how-long',
            userId,
            addedAt: new Date().toISOString(),
            isDeleted: 0
          });
          await playmeDb.playlist_songs.put({
            id: 'vibes-playlist_space-station-deep-house',
            playlistId: 'vibes-playlist',
            trackId: 'space-station-deep-house',
            userId,
            addedAt: new Date().toISOString(),
            isDeleted: 0
          });
          formattedPlaylists.push({
            id: 'vibes-playlist',
            name: 'Chill Vibes',
            description: 'Smooth rhythms & cloud classics',
            trackIds: ['charlie-puth-how-long', 'space-station-deep-house'],
            createdAt: samplePlaylist.createdAt
          });
        }
        setPlaylists(formattedPlaylists);
        playlistsRef.current = formattedPlaylists;

        let likedTrackIds = (
          await playmeDb.liked_songs
            .where('userId')
            .equals(userId)
            .and((s) => s.isDeleted === 0)
            .toArray()
        ).map((s) => s.trackId);

        if (likedTrackIds.length === 0 && hasTestCatalogAccess) {
          likedTrackIds = ['charlie-puth-how-long', 'space-station-deep-house'];
          for (const tid of likedTrackIds) {
            await playmeDb.liked_songs.put({
              id: `${userId}_${tid}`,
              userId,
              trackId: tid,
              likedAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              isDeleted: 0
            });
          }
        }
        const applySavedFavOrder = (ids: string[]) => {
          try {
            const raw = localStorage.getItem(`playme_fav_order_${userId}`);
            if (!raw) return ids;
            const savedOrder: string[] = JSON.parse(raw);
            if (!Array.isArray(savedOrder)) return ids;
            const idSet = new Set(ids);
            const ordered = savedOrder.filter((id) => idSet.has(id));
            const seen = new Set(ordered);
            for (const id of ids) {
              if (!seen.has(id)) ordered.push(id);
            }
            return ordered;
          } catch {
            return ids;
          }
        };
        setFavoriteIds(applySavedFavOrder(likedTrackIds));

        // --- NEW: CLOUD SYNC ---
        if (userId !== 'local_user') {
          try {
            const token = localStorage.getItem('playme_auth_token');
            if (token) {
              const res = await fetch('/api/user/sync', {
                headers: { 'Authorization': `Bearer ${token}` }
              });
              if (res.ok) {
                const cloudData = await res.json();
                
                // Hydrate favorites + full metadata
                if (cloudData.favoriteTracks && Array.isArray(cloudData.favoriteTracks)) {
                  const map: Record<string, Track> = {};
                  for (const ft of cloudData.favoriteTracks) {
                    if (ft?.id) map[ft.id] = ft;
                  }
                  setFavoriteTracksMap(map);
                  setAllTracks((prev) => {
                    const existing = new Set(prev.map((t) => t.id));
                    const missing = cloudData.favoriteTracks.filter((ft: Track) => ft?.id && !existing.has(ft.id));
                    return missing.length > 0 ? [...prev, ...missing] : prev;
                  });
                }
                if (cloudData.queue && Array.isArray(cloudData.queue) && cloudData.queue.length > 0) {
                  setQueue(cloudData.queue);
                }
                if (cloudData.favorites && Array.isArray(cloudData.favorites)) {
                  const orderedCloud = applySavedFavOrder(cloudData.favorites);
                  setFavoriteIds(orderedCloud);
                  try {
                    localStorage.setItem(`playme_fav_order_${userId}`, JSON.stringify(orderedCloud));
                  } catch {}
                  // Optionally save them back to local IndexedDB to keep it consistent
                  for (const tid of cloudData.favorites) {
                    if (!likedTrackIds.includes(tid)) {
                      await playmeDb.liked_songs.put({
                        id: `${userId}_${tid}`,
                        userId,
                        trackId: tid,
                        likedAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                        isDeleted: 0
                      });
                    }
                  }
                }

                // Hydrate followedArtists
                if (cloudData.followedArtists && Array.isArray(cloudData.followedArtists)) {
                  const artistObj: Record<string, boolean> = {};
                  cloudData.followedArtists.forEach((a: string) => { artistObj[a] = true; });
                  localStorage.setItem('playme_followed_artists', JSON.stringify(artistObj));
                }

                // Hydrate playlists when cloud has saved playlists
                if (Array.isArray(cloudData.playlists) && cloudData.playlists.length > 0) {
                  const localById = new Map<string, CustomPlaylist>();
                  for (const lp of formattedPlaylists) localById.set(lp.id, lp);

                  const normalized: CustomPlaylist[] = cloudData.playlists
                    .filter((p: any) => p && p.id && p.name)
                    .map((p: any, idx: number) => {
                      const trackIds = Array.isArray(p.trackIds) ? p.trackIds.map(String) : [];
                      const localMatch = localById.get(String(p.id));
                      const mergedMap = new Map<string, Track>();
                      if (localMatch?.tracks) {
                        for (const lt of localMatch.tracks) {
                          if (lt?.id) mergedMap.set(String(lt.id), sanitizeTrackSnapshot(lt));
                        }
                      }
                      if (Array.isArray(p.tracks)) {
                        for (const ct of p.tracks) {
                          if (ct?.id) mergedMap.set(String(ct.id), sanitizeTrackSnapshot(ct));
                        }
                      }
                      const tracks = trackIds
                        .map((tid: string) => mergedMap.get(tid))
                        .filter((t: Track | undefined): t is Track => Boolean(t));
                      return {
                        id: String(p.id),
                        name: String(p.name),
                        description: typeof p.description === 'string' ? p.description : '',
                        trackIds,
                        tracks: tracks.length > 0 ? tracks : undefined,
                        createdAt: p.createdAt || new Date().toISOString(),
                        position: typeof p.position === 'number' ? p.position : idx,
                        coverUrl: (typeof p.coverUrl === 'string' && p.coverUrl) || tracks[0]?.coverUrl || undefined,
                      };
                    })
                    .sort((a: CustomPlaylist, b: CustomPlaylist) => (a.position ?? 0) - (b.position ?? 0));

                  if (normalized.length > 0) {
                    setPlaylists(normalized);
                    playlistsRef.current = normalized;
                    for (let i = 0; i < normalized.length; i++) {
                      const pl = normalized[i];
                      const trackMap = new Map<string, Track>();
                      (pl.tracks || []).forEach((t) => trackMap.set(t.id, t));
                      await playmeDb.playlists.put({
                        id: pl.id,
                        name: pl.name,
                        description: pl.description || '',
                        trackIds: pl.trackIds,
                        tracks: pl.tracks,
                        position: i,
                        coverUrl: pl.coverUrl,
                        userId,
                        createdAt: pl.createdAt,
                        updatedAt: new Date().toISOString(),
                        isDeleted: 0,
                      });
                      for (let j = 0; j < pl.trackIds.length; j++) {
                        const tid = pl.trackIds[j];
                        await playmeDb.playlist_songs.put({
                          id: `${pl.id}_${tid}`,
                          playlistId: pl.id,
                          trackId: tid,
                          trackData: trackMap.get(tid),
                          position: j,
                          userId,
                          addedAt: new Date().toISOString(),
                          isDeleted: 0,
                        });
                      }
                    }
                  }
                }
              }
            }
          } catch (syncErr) {
            console.warn('Failed to pull cloud sync data:', syncErr);
          }
        }
      } catch (err) {
        console.warn('Failed to load user data from Dexie:', err);
      }
    }
    loadUserData();
  }, [userId]);

  useEffect(() => {
    setIsYtFallbackActive(false);
  }, [currentTrack?.id]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const prevVolumeRef = useRef<number>(0.75);

  const playAudio = (audio: HTMLAudioElement, onFailure?: (err: any) => void) => {
    try {
      // Ensure current volume is synced before starting play
      audio.volume = volume;

      // Clear any pending pause since we are actively requesting play
      (audio as any).shouldPauseAfterPlay = false;

      // De-duplicate redundant play calls while a play promise is active
      if ((audio as any).isPlayPending) {
        return;
      }

      const promise = audio.play();
      if (promise !== undefined) {
        (audio as any).isPlayPending = true;
        (audio as any).playPromise = promise;
        
        promise
          .then(() => {
            (audio as any).isPlayPending = false;
            if ((audio as any).shouldPauseAfterPlay) {
              audio.pause();
              (audio as any).shouldPauseAfterPlay = false;
            }
          })
          .catch((err) => {
            (audio as any).isPlayPending = false;
            (audio as any).shouldPauseAfterPlay = false;
            if (err.name !== 'AbortError') {
              console.log('Audio playback error:', err);
              if (onFailure) onFailure(err);
            }
          });
      }
    } catch (e) {
      console.warn('Sync audio play error:', e);
      if (onFailure) onFailure(e);
    }
  };

  const pauseAudio = (audio: HTMLAudioElement) => {
    if ((audio as any).isPlayPending) {
      (audio as any).shouldPauseAfterPlay = true;
    } else {
      audio.pause();
      (audio as any).shouldPauseAfterPlay = false;
    }
  };

  // Database synchronizers
  const reloadTracks = async () => {
    try {
      // 1. Fetch tracks scoped to the authenticated user (static test catalog only for testing account)
      let apiTracks: Track[] = [];
      try {
        const token = localStorage.getItem('playme_auth_token');
        const response = await fetch('/api/songs', {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (response.ok) {
          const data = await response.json();
          apiTracks = data.tracks || [];
        }
      } catch (err) {
        console.warn('Could not fetch server tracks:', err);
      }

      // 2. Load locally cached metadata & custom local Blob URLs scoped to this user
      const raw = await getUserTracks(userId, hasTestCatalogAccess);
      const loaded: Track[] = raw.map((item) => {
        let audioUrl = item.url || '';
        if (item.audioBlob) {
          audioUrl = URL.createObjectURL(item.audioBlob);
        }
        let coverUrl = item.coverUrl || '';
        if (item.coverBlob) {
          coverUrl = URL.createObjectURL(item.coverBlob);
        }
        return {
          id: item.id || `unknown-${Date.now()}`,
          title: item.title || 'Untitled Track',
          artist: item.artist || 'Unknown Artist',
          album: item.album || (item.isYoutube ? 'YouTube Client' : 'Upload Set'),
          duration: item.duration || 180,
          url: audioUrl,
          coverUrl: coverUrl,
          genre: item.genre || 'My Mix',
          description: item.description || '',
          isYoutube: item.isYoutube || false,
          youtubeId: item.youtubeId || '',
          isOffline: item.isOffline !== undefined ? item.isOffline : true,
          isDemo: item.isDemo || false,
        };
      });

      // 3. Intelligently merge tracking sources
      const trackMap = new Map<string, Track>();

      // Seed static demo/offline test catalog ONLY for the designated testing account
      if (hasTestCatalogAccess) {
        TRACKS.forEach((t) => trackMap.set(t.id, t));
      }

      // Layer in server-provided API tracks scoped to this user
      apiTracks.forEach((t) => trackMap.set(t.id, t));

      // Layer in offline local IndexedDB blob representations scoped to this user
      loaded.forEach((t) => trackMap.set(t.id, t));

      const merged = Array.from(trackMap.values());
      setAllTracks(merged);
      if (hasTestCatalogAccess) {
        setQueue((prev) => (prev.length === 0 ? merged : prev));
      } else {
        // Never leave test-account catalog items stuck in queue when switching to a new user
        const testIds = new Set(TRACKS.map((t) => t.id));
        setQueue((prev) => prev.filter((t) => !testIds.has(t.id) || trackMap.has(t.id)));
      }
    } catch (e) {
      console.error('Error reloading tracks:', e);
    }
  };

  const reloadGenres = async () => {
    try {
      const loaded = await getUserGenres();
      setAllGenres(hasTestCatalogAccess ? [...GENRES, ...loaded] : loaded);
    } catch (e) {
      console.error('Error reloading genres:', e);
    }
  };

  const addUserTrack = async (track: Track, audioFile: File | null = null, coverFile: File | null = null) => {
    // 1. Save Locally scoped to this user
    await saveUserTrack(track, audioFile, coverFile, userId);

    // 2. Synchronously transmit binary files & metadata to server-level in-memory API to stream on-the-spot
    try {
      const getBase64 = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.readAsDataURL(file);
          reader.onload = () => {
            const result = reader.result as string;
            const base64Data = result.split(',')[1];
            resolve(base64Data);
          };
          reader.onerror = (error) => reject(error);
        });
      };

      const payload: any = {
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        genre: track.genre,
        duration: track.duration,
        description: track.description,
        isYoutube: track.isYoutube,
        youtubeId: track.youtubeId,
      };

      if (audioFile) {
        payload.audioBase64 = await getBase64(audioFile);
        payload.audioMimeType = audioFile.type;
      }
      if (coverFile) {
        payload.coverBase64 = await getBase64(coverFile);
        payload.coverMimeType = coverFile.type;
      } else {
        payload.coverUrl = track.coverUrl;
      }

      const token = localStorage.getItem('playme_auth_token');
      await fetch('/api/songs/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      console.log(`Backend music sync fully completed for '${track.title}'`);
    } catch (syncErr) {
      console.warn('Background server API upload deferred (falling back to offline indexed storage):', syncErr);
    }

    await reloadTracks();
  };

  const removeUserTrack = async (trackId: string) => {
    const target = allTracks.find((t) => t.id === trackId);
    if (target && target.url && target.url.startsWith('blob:')) {
      URL.revokeObjectURL(target.url);
    }
    if (target && target.coverUrl && target.coverUrl.startsWith('blob:')) {
      URL.revokeObjectURL(target.coverUrl);
    }
    await deleteUserTrack(trackId);
    setFavoriteIds((prev) => prev.filter((id) => id !== trackId));
    await reloadTracks();
  };

  const addUserGenre = async (genre: GenreItem) => {
    await saveUserGenre(genre);
    await reloadGenres();
  };

  const removeUserGenre = async (genreId: string) => {
    await deleteUserGenre(genreId);
    await reloadGenres();
  };

  useEffect(() => {
    reloadTracks();
    reloadGenres();
  }, [userId, hasTestCatalogAccess]);

  const ytPlayerRef = useRef<any>(null);
  const ytPlayInitPromiseRef = useRef<Promise<any> | null>(null);
  const lastLoadedYtIdRef = useRef<string>('');
  const [isVideoMinimized, setIsVideoMinimized] = useState<boolean>(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobileViewport(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  // Initialize YouTube Iframe API if not loaded
  useEffect(() => {
    if (!(window as any).YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      const firstScriptTag = document.getElementsByTagName('script')[0];
      if (firstScriptTag && firstScriptTag.parentNode) {
        firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
      } else {
        document.head.appendChild(tag);
      }
    }
  }, []);

  function handleNext() {
    if (!currentTrack) return;
    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    if (currentIndex === -1) return;

    if (isShuffle) {
      const randomIndex = Math.floor(Math.random() * queue.length);
      setCurrentTrack(queue[randomIndex]);
    } else {
      const nextIndex = (currentIndex + 1) % queue.length;
      setCurrentTrack(queue[nextIndex]);
    }
    setCurrentTime(0);
  }

  const handleNextRef = useRef<() => void>(handleNext);
  useEffect(() => {
    handleNextRef.current = handleNext;
  });

  const initYoutubePlayer = (): Promise<any> => {
    const iframeEl = document.getElementById('youtube-player-iframe');
    const isIframeWiped = iframeEl && iframeEl.tagName === 'DIV';
    if (isIframeWiped) {
      console.log('[YouTube Player] Target element is simple DIV. Invalidation forced.');
      ytPlayerRef.current = null;
      ytPlayInitPromiseRef.current = null;
    }

    if (ytPlayInitPromiseRef.current) {
      return ytPlayInitPromiseRef.current;
    }

    ytPlayInitPromiseRef.current = new Promise((resolve) => {
      const createPlayer = () => {
        try {
          console.log('[YouTube Player] Instantiating YT.Player...');
          const player = new (window as any).YT.Player('youtube-player-iframe', {
            height: '100%',
            width: '100%',
            videoId: currentTrackRef.current?.youtubeId || '',
            playerVars: {
              autoplay: 1,
              controls: 0,          // PlayMe uses its own controls via IFrame API
              disablekb: 1,
              fs: 0,
              rel: 0,
              showinfo: 0,
              iv_load_policy: 3,
              cc_load_policy: youtubeCaptionsRef.current ? 1 : 0,    // respect user's CC preference
              modestbranding: 1,    // minimize YouTube branding
              playsinline: 1,       // prevent fullscreen takeover on mobile
              origin: window.location.origin,
              vq: audioQuality === 'Data Saver' ? 'small' : (audioQuality === 'Lossless' ? 'hd1080' : 'hd720'),
            },
            events: {
              onReady: () => {
                console.log('[YouTube Player] YT.Player onReady fired successfully.');
                ytPlayerRef.current = player;
                try {
                  if (volume === 0) {
                    if (typeof player.mute === 'function') player.mute();
                  } else {
                    if (typeof player.unMute === 'function') player.unMute();
                  }
                  if (typeof player.setVolume === 'function') {
                    player.setVolume(volume * 100);
                  }

                  if (isPlayingRef.current) {
                    if (typeof player.playVideo === 'function') {
                      player.playVideo();
                    }
                  } else {
                    if (typeof player.pauseVideo === 'function') {
                      player.pauseVideo();
                    }
                  }
                  
                  // Attempt to set playback quality on ready
                  if (typeof player.setPlaybackQuality === 'function') {
                    const qualityMap = {
                      'Data Saver': 'small',
                      'High': 'hd720',
                      'Lossless': 'hd1080'
                    };
                    player.setPlaybackQuality(qualityMap[audioQuality]);
                  }
                  applyYoutubeCaptionsState(player, youtubeCaptionsRef.current);
                } catch (e) {
                  console.warn('[YouTube Player] config inside onReady failed:', e);
                }
                resolve(player);
              },
              onApiChange: () => {
                // YouTube lazy-loads captions module right after video starts — enforce preference here
                applyYoutubeCaptionsState(player, youtubeCaptionsRef.current);
              },
              onStateChange: (event: any) => {
                try {
                  // Enforce playback quality on state changes
                  if (event.data === -1 || event.data === 1 || event.data === 3) {
                    if (typeof player.setPlaybackQuality === 'function') {
                      const qualityMap = {
                        'Data Saver': 'small',
                        'High': 'hd720',
                        'Lossless': 'hd1080'
                      };
                      player.setPlaybackQuality(qualityMap[audioQuality] || 'hd1080');
                    }
                    applyYoutubeCaptionsState(player, youtubeCaptionsRef.current);
                  }

                  // event.data === 1 => PLAYING
                  if (event.data === 1) {
                    if (!isPlayingRef.current) {
                      setIsPlaying(true);
                    }
                    setIsYtFallbackActive(false);
                    if (!youtubeCaptionsRef.current) {
                      setTimeout(() => applyYoutubeCaptionsState(player, false), 450);
                      setTimeout(() => applyYoutubeCaptionsState(player, false), 1500);
                    }
                  }
                  // event.data === 2 => PAUSED
                  if (event.data === 2) {
                    // If we are on the Home page, the video is a pointer-events-none poster behind the scene,
                    // so physical clicks on the video are impossible. Any pause event is either a browser autoplay block,
                    // loading stutter, or transient change. We MUST NOT sync it to isPlaying=false, otherwise it 
                    // breaks the play buttons on screen by reverting them back to paused!
                    if (!isHomeTabActiveRef.current) {
                      if (isPlayingRef.current) {
                        setIsPlaying(false);
                      }
                    }
                  }
                  // event.data === 0 => ENDED
                  if (event.data === 0) {
                    if (isRepeatRef.current) {
                      try { player.seekTo(0); } catch (_) {}
                      try { player.playVideo(); } catch (_) {}
                    } else {
                      handleNextRef.current();
                    }
                  }
                } catch (stateErr) {
                  console.warn('[YouTube Player] onStateChange handler error (safely caught):', stateErr);
                }
              },
              onError: (err: any) => {
                try {
                  console.error('[YouTube Player] onPlayerError:', err);
                  const errorCode = err?.data;
                  // Only act on absolute fatal errors (video deleted = 100, embed restricted = 101 or 150)
                  if (errorCode === 101 || errorCode === 150 || errorCode === 100) {
                    console.warn(`[YouTube Player] Critical unplayable error (${errorCode}). Switching to stable backup...`);
                    setIsYtFallbackActive(true);
                  } else {
                    console.warn(`[YouTube Player] Transient or browser-autoplay blocked onPlayerError (${errorCode}). Keeping player active.`);
                    // Attempt playing again if the user requested play
                    try {
                      if (isPlayingRef.current && typeof player.playVideo === 'function') {
                        player.playVideo();
                      }
                    } catch (_) {}
                  }
                } catch (handlerErr) {
                  console.warn('[YouTube Player] onError handler crashed (safely caught):', handlerErr);
                }
              },
            },
          });
        } catch (e) {
          console.warn('[YouTube Player] init player class error:', e);
          ytPlayInitPromiseRef.current = null;
          resolve(null);
        }
      };

      if (!(window as any).YT || !(window as any).YT.Player) {
        const interval = setInterval(() => {
          if ((window as any).YT && (window as any).YT.Player) {
            clearInterval(interval);
            createPlayer();
          }
        }, 150);
        setTimeout(() => {
          clearInterval(interval);
          ytPlayInitPromiseRef.current = null;
          resolve(null);
        }, 10000);
      } else {
        createPlayer();
      }
    });

    return ytPlayInitPromiseRef.current;
  };

  // Apply playback speed to both YouTube and HTML5 audio elements
  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(2, Number(rate) || 1));
    setPlaybackRateState(clamped);
    if (audioRef.current) {
      try { audioRef.current.playbackRate = clamped; } catch { /* ignore */ }
    }
    if (ytPlayerRef.current && typeof ytPlayerRef.current.setPlaybackRate === 'function') {
      try { ytPlayerRef.current.setPlaybackRate(clamped); } catch { /* ignore */ }
    }
  }, []);

  useEffect(() => {
    if (currentTrack && !currentTrack.isPodcast && playbackRate !== 1) {
      setPlaybackRateState(1);
    }
  }, [currentTrack?.id, currentTrack?.isPodcast]);

  useEffect(() => {
    if (audioRef.current) {
      try { audioRef.current.playbackRate = playbackRate; } catch { /* ignore */ }
    }
    if (ytPlayerRef.current && typeof ytPlayerRef.current.setPlaybackRate === 'function') {
      try { ytPlayerRef.current.setPlaybackRate(playbackRate); } catch { /* ignore */ }
    }
  }, [playbackRate, currentTrack?.id, isPlaying]);

  // Watch for quality changes and update the YouTube player on the fly
  useEffect(() => {
    if (ytPlayerRef.current && typeof ytPlayerRef.current.setPlaybackQuality === 'function') {
      const qualityMap = {
        'Data Saver': 'small',
        'High': 'hd720',
        'Lossless': 'hd1080'
      };
      try {
        ytPlayerRef.current.setPlaybackQuality(qualityMap[audioQuality]);
        console.log(`[YouTube Player] Attempted to set streaming quality to: ${qualityMap[audioQuality]} (${audioQuality})`);
      } catch (err) {
        console.warn('Failed to set YouTube playback quality:', err);
      }
    }
  }, [audioQuality]);

  // Synchronize audio source with current track on single persistent element
  useEffect(() => {
    if (!currentTrack) return;
    const useHTML5Audio = !currentTrack.isYoutube || isYtFallbackActive || !!offlineSourceUrl;
    if (useHTML5Audio) {
      const audio = audioRef.current;
      if (!audio) return;

      // Map YouTube URLs to a playable MP3 URL if we are falling back or if the URL is not a direct audio file
      const targetUrl = offlineSourceUrl || (currentTrack.url && !currentTrack.url.includes('youtube.com') && !currentTrack.url.includes('youtu.be') && (currentTrack.url.startsWith('http') || currentTrack.url.startsWith('blob:') || currentTrack.url.startsWith('/api/')))
        ? (offlineSourceUrl || currentTrack.url)
        : (() => {
            // Hash currentTrack.id or title to pick a stable SoundHelix song (1-16)
            const idStr = currentTrack.id || currentTrack.title || '1';
            let hash = 0;
            for (let i = 0; i < idStr.length; i++) {
              hash += idStr.charCodeAt(i);
            }
            const songNum = (hash % 16) + 1;
            return `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${songNum}.mp3`;
          })();

      if (audio.src !== targetUrl) {
        const wasPlaying = isPlaying;
        
        // Pause, assign new source, and load cleanly
        pauseAudio(audio);
        audio.src = targetUrl;
        audio.load();
        setCurrentTime(0);
        setDuration(currentTrack.duration || 180);

        if (wasPlaying) {
          playAudio(audio, () => {
            setIsPlaying(false);
          });
        }
      }
    } else {
      if (audioRef.current) {
        pauseAudio(audioRef.current);
      }
      setDuration(currentTrack.duration || 180);
      setCurrentTime(0);
    }
  }, [currentTrack?.id, currentTrack?.isYoutube, isYtFallbackActive, offlineSourceUrl]);

  // Handle HTML5 persistent audio events
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    const handleTimeUpdate = () => {
      if (!currentTrack.isYoutube || isYtFallbackActive || !!offlineSourceUrl) {
        const next = audio.currentTime;
        setCurrentTime((prev) => (Math.abs(next - prev) >= 0.18 || next === 0 ? next : prev));
      }
    };

    const handleDurationChange = () => {
      if ((!currentTrack.isYoutube || isYtFallbackActive || !!offlineSourceUrl) && !isNaN(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };

    const handleEnded = () => {
      if (!currentTrack.isYoutube || isYtFallbackActive || !!offlineSourceUrl) {
        if (isRepeat) {
          audio.currentTime = 0;
          playAudio(audio);
        } else {
          handleNextRef.current();
        }
      }
    };

    const handleCanPlay = () => {
      if ((!currentTrack.isYoutube || isYtFallbackActive || !!offlineSourceUrl) && isPlaying) {
        playAudio(audio, () => {
          setIsPlaying(false);
        });
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('durationchange', handleDurationChange);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('canplay', handleCanPlay);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('durationchange', handleDurationChange);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('canplay', handleCanPlay);
    };
  }, [currentTrack?.id, currentTrack?.isYoutube, isYtFallbackActive, isPlaying, isRepeat, offlineSourceUrl]);

  // Synchronize playing states
  useEffect(() => {
    const isYtEffective = currentTrack?.isYoutube && !isYtFallbackActive && !offlineSourceUrl;
    if (isYtEffective) {
      const iframeEl = document.getElementById('youtube-player-iframe');
      const isIframeWiped = iframeEl && iframeEl.tagName === 'DIV';
      if (isIframeWiped || !iframeEl) {
        console.log('[YouTube Player] Self-Healing: Resetting stale references during track synchronization.');
        ytPlayerRef.current = null;
        ytPlayInitPromiseRef.current = null;
        lastLoadedYtIdRef.current = '';
      }

      if (audioRef.current) {
        pauseAudio(audioRef.current);
      }
      if (isPlaying) {
        const handlePlayerAction = (player: any) => {
          try {
            if (!player || typeof player.pauseVideo !== 'function') {
              console.warn('[YouTube Player] handlePlayerAction: player is invalid or destroyed.');
              return;
            }
            if (!isPlayingRef.current) {
              try { player.pauseVideo(); } catch (_) {}
              return;
            }
            try {
              if (volume === 0) {
                if (typeof player.mute === 'function') player.mute();
              } else {
                if (typeof player.unMute === 'function') player.unMute();
              }
              if (typeof player.setVolume === 'function') {
                player.setVolume(volume * 100);
              }
              if (typeof player.loadVideoById === 'function') {
                let currentVideoId = '';
                try {
                  if (typeof player.getVideoData === 'function') {
                    currentVideoId = player.getVideoData()?.video_id || '';
                  }
                } catch (dataErr) {
                  console.warn('Could not read getVideoData safely:', dataErr);
                }
                
                const targetVideoId = currentTrackRef.current?.youtubeId || '';
                const isNewVideo = Boolean(targetVideoId) && (targetVideoId !== lastLoadedYtIdRef.current || currentVideoId !== targetVideoId);
                if (isNewVideo) {
                  lastLoadedYtIdRef.current = targetVideoId;
                  player.loadVideoById({
                    videoId: targetVideoId,
                    startSeconds: 0,
                  });
                } else if (typeof player.playVideo === 'function') {
                  player.playVideo();
                }
              }
            } catch (err) {
              console.warn('YT direct play failed:', err);
              setIsYtFallbackActive(true);
            }
          } catch (outerErr) {
            console.warn('[YouTube Player] handlePlayerAction outer error (safely caught):', outerErr);
          }
        };

        if (ytPlayerRef.current) {
          handlePlayerAction(ytPlayerRef.current);
        } else {
          initYoutubePlayer().then((player) => {
            if (player) {
              handlePlayerAction(player);
            } else {
              setIsYtFallbackActive(true);
            }
          });
        }
      } else {
        try {
          const targetVideoId = currentTrackRef.current?.youtubeId || '';
          if (ytPlayerRef.current) {
            if (targetVideoId && targetVideoId !== lastLoadedYtIdRef.current && typeof ytPlayerRef.current.cueVideoById === 'function') {
              lastLoadedYtIdRef.current = targetVideoId;
              ytPlayerRef.current.cueVideoById({ videoId: targetVideoId, startSeconds: 0 });
            } else if (typeof ytPlayerRef.current.pauseVideo === 'function') {
              ytPlayerRef.current.pauseVideo();
            }
          }
        } catch (_) {}
      }
    } else {
      try {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
          ytPlayerRef.current.pauseVideo();
        }
      } catch (_) {}
      if (!audioRef.current) return;
      if (isPlaying) {
        playAudio(audioRef.current, () => {
          setIsPlaying(false);
        });
      } else {
        pauseAudio(audioRef.current);
      }
    }
  }, [isPlaying, currentTrack?.id, currentTrack?.youtubeId, currentTrack?.isYoutube, isYtFallbackActive, offlineSourceUrl]);

  // Periodic YouTube time tracking loop
  useEffect(() => {
    let interval: any = null;
    const isYtEffective = currentTrack?.isYoutube && !isYtFallbackActive && !offlineSourceUrl;
    if (isPlaying && isYtEffective) {
      interval = setInterval(() => {
        try {
          if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function') {
            const ct = ytPlayerRef.current.getCurrentTime();
            if (typeof ct === 'number' && !isNaN(ct)) {
              setCurrentTime((prev) => (Math.abs(ct - prev) >= 0.18 || ct === 0 ? ct : prev));
            }
            if (typeof ytPlayerRef.current.getDuration === 'function') {
              const dur = ytPlayerRef.current.getDuration();
              if (dur && dur > 0 && Math.abs(dur - duration) > 2) {
                setDuration(dur);
              }
            }
          }
        } catch (timerErr) {
          // Silently handle — player may be destroyed during tab switch
        }
      }, 250);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isPlaying, currentTrack?.id, currentTrack?.isYoutube, isYtFallbackActive, duration, offlineSourceUrl]);

  // Synchronize Volume changes
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
    try {
      if (ytPlayerRef.current) {
        if (typeof ytPlayerRef.current.setVolume === 'function') {
          ytPlayerRef.current.setVolume(volume * 100);
        }
        if (volume === 0) {
          if (typeof ytPlayerRef.current.mute === 'function') {
            ytPlayerRef.current.mute();
          }
        } else {
          if (typeof ytPlayerRef.current.unMute === 'function') {
            ytPlayerRef.current.unMute();
          }
        }
      }
    } catch (err) {
      console.warn('YT Volume/Unmute sync failed:', err);
    }
  }, [volume]);

  // Sync favorites with localstorage
  useEffect(() => {
    localStorage.setItem('playme_favs', JSON.stringify(favoriteIds));
  }, [favoriteIds]);

  const playTrack = (track: Track, customQueue?: Track[]) => {
    // Remove from manuallyQueued since it starts playing now
    setManuallyQueued((prev) => prev.filter((t) => t.id !== track.id));

    if (customQueue) {
      if (manuallyQueued.length > 0) {
        const activeManual = manuallyQueued.filter((t) => t.id !== track.id);
        const manualIds = new Set(activeManual.map((t) => t.id));
        const activeRemainder = customQueue.filter((t) => t.id !== track.id && !manualIds.has(t.id));
        setQueue([track, ...activeManual, ...activeRemainder]);
      } else {
        setQueue(customQueue);
      }
    }
    // Proactively reset fallback flag so that we always try our hardest to load the YouTube media stream first!
    if (track.isYoutube) {
      setIsYtFallbackActive(false);
      // Force fresh video load whenever user selects a track
      if (track.youtubeId && track.youtubeId !== lastLoadedYtIdRef.current) {
        lastLoadedYtIdRef.current = '';
      }
    }
    setCurrentTrack(track);
    setIsPlaying(true);
    setCurrentTime(0);
    setLyricsOffset(0);

    // Record listening history and queue sync
    const recordListeningHistory = async (trackId: string) => {
      try {
        const historyId = `history-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        const historyRecord = {
          id: historyId,
          userId,
          trackId,
          listenedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        await playmeDb.listening_history.put(historyRecord);
        if (user) {
          await queueSyncAction('insert', 'listening_history', historyId, historyRecord);
        }
      } catch (err) {
        console.warn('Failed to record listening history:', err);
      }
    };
    recordListeningHistory(track.id);

    // Behavior tracker — fires PLAY signal for recommendation engine
    trackEvent('PLAY', {
      id: track.id,
      title: track.title,
      artist: track.artist,
      genre: track.genre || 'Unknown',
      coverUrl: track.coverUrl,
      youtubeId: track.youtubeId,
      url: track.url,
      album: track.album,
      duration: track.duration,
    });
  };

  const togglePlay = () => {
    setIsPlaying((prev) => {
      const nextIsPlaying = !prev;
      // If the user manually requests play for a YouTube track, reset the fallback flag so we can retry loading YouTube!
      if (nextIsPlaying && currentTrack?.isYoutube) {
        setIsYtFallbackActive(false);
      }
      return nextIsPlaying;
    });
  };

  const handlePrev = () => {
    if (!currentTrack) return;
    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    if (currentIndex === -1) return;

    const isYtEffective = currentTrack.isYoutube && !isYtFallbackActive && !offlineSourceUrl;
    if (isYtEffective) {
      try {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function' && ytPlayerRef.current.getCurrentTime() > 5) {
          ytPlayerRef.current.seekTo(0, true);
          setCurrentTime(0);
        } else {
          const prevIndex = currentIndex === 0 ? queue.length - 1 : currentIndex - 1;
          setCurrentTrack(queue[prevIndex]);
          setCurrentTime(0);
        }
      } catch (prevErr) {
        console.warn('[YouTube Player] prevTrack seek error (safely caught):', prevErr);
        const prevIndex = currentIndex === 0 ? queue.length - 1 : currentIndex - 1;
        setCurrentTrack(queue[prevIndex]);
        setCurrentTime(0);
      }
    } else {
      if (audioRef.current && audioRef.current.currentTime > 5) {
        audioRef.current.currentTime = 0;
        setCurrentTime(0);
      } else {
        const prevIndex = currentIndex === 0 ? queue.length - 1 : currentIndex - 1;
        setCurrentTrack(queue[prevIndex]);
        setCurrentTime(0);
      }
    }
  };

  const seek = (seconds: number) => {
    if (!currentTrack) return;
    const isYtEffective = currentTrack.isYoutube && !isYtFallbackActive && !offlineSourceUrl;
    if (isYtEffective) {
      try {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
          ytPlayerRef.current.seekTo(seconds, true);
        }
      } catch (seekErr) {
        console.warn('[YouTube Player] seek error (safely caught):', seekErr);
      }
      setCurrentTime(seconds);
    } else if (audioRef.current) {
      audioRef.current.currentTime = seconds;
      setCurrentTime(seconds);
    }
  };

  const setVolume = (vol: number) => {
    const boundVol = Math.max(0, Math.min(1, vol));
    if (boundVol > 0) {
      prevVolumeRef.current = boundVol;
    }
    setVolumeState(boundVol);
  };

  const toggleMute = () => {
    if (volume > 0) {
      prevVolumeRef.current = volume;
      setVolumeState(0);
    } else {
      setVolumeState(prevVolumeRef.current || 0.75);
    }
  };

  const toggleShuffle = () => {
    setIsShuffle((prev) => !prev);
  };

  const toggleRepeat = () => {
    setIsRepeat((prev) => !prev);
  };

  const toggleFavorite = async (trackId: string, trackObj?: Track) => {
    if (typeof trackId !== 'string' || !trackId) {
      console.warn('toggleFavorite was called with an invalid non-string trackId:', trackId);
      return;
    }

    const resolvedTrack =
      trackObj ||
      (currentTrack && currentTrack.id === trackId ? currentTrack : undefined) ||
      queue.find((t) => t.id === trackId) ||
      allTracks.find((t) => t.id === trackId) ||
      favoriteTracksMap[trackId];

    if (resolvedTrack && !allTracks.some((t) => t.id === trackId)) {
      setAllTracks((prev) => [...prev, resolvedTrack]);
    }
    if (resolvedTrack && resolvedTrack.isYoutube) {
      const isSaved = allTracks.some((t) => t.id === trackId);
      if (!isSaved) {
        addUserTrack(resolvedTrack).catch((err) => console.warn('Background auto-backup of favorited track:', err));
      }
    }

    const isFav = favoriteIds.includes(trackId);
    const newFavs = isFav ? favoriteIds.filter((id) => id !== trackId) : [...favoriteIds, trackId];
    setFavoriteIds(newFavs);
    try {
      localStorage.setItem(`playme_fav_order_${userId}`, JSON.stringify(newFavs));
    } catch {}

    const nextMap = { ...favoriteTracksMap };
    if (isFav) {
      delete nextMap[trackId];
    } else if (resolvedTrack) {
      nextMap[trackId] = resolvedTrack;
    }
    setFavoriteTracksMap(nextMap);

    const favTrackList = newFavs
      .map((id) => nextMap[id] || allTracks.find((t) => t.id === id))
      .filter(Boolean) as Track[];
    pushCloudSync({ favorites: newFavs, favoriteTracks: favTrackList });

    // Behavior tracker — fires LIKE/UNLIKE signal for recommendation engine
    const trackForEvent = (currentTrack?.id === trackId ? currentTrack : queue.find(t => t.id === trackId));
    if (trackForEvent) {
      trackEvent(isFav ? 'UNLIKE' : 'LIKE', {
        id: trackForEvent.id,
        title: trackForEvent.title,
        artist: trackForEvent.artist,
        genre: trackForEvent.genre || 'Unknown',
        coverUrl: trackForEvent.coverUrl,
        youtubeId: trackForEvent.youtubeId,
        url: trackForEvent.url,
        album: trackForEvent.album,
        duration: trackForEvent.duration,
      });
    }

    const recordId = `${userId}_${trackId}`;
    const record = {
      id: recordId,
      userId,
      trackId,
      likedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isDeleted: isFav ? 1 : 0
    };

    try {
      await playmeDb.liked_songs.put(record);
      if (user) {
        await queueSyncAction(isFav ? 'delete' : 'insert', 'liked_songs', recordId, record);
      }
    } catch (err) {
      console.warn('Failed to sync favorite status locally:', err);
    }
  };

  const isFavorite = (trackId: string) => typeof trackId === 'string' && favoriteIds.includes(trackId);

  const reorderFavorites = async (orderedIds: string[]) => {
    const validIds = Array.from(new Set(orderedIds.filter((id) => favoriteIds.includes(id))));
    // Keep any newly added IDs not present in orderedIds at the tail
    for (const id of favoriteIds) {
      if (!validIds.includes(id)) validIds.push(id);
    }
    setFavoriteIds(validIds);
    try {
      localStorage.setItem(`playme_fav_order_${userId}`, JSON.stringify(validIds));
    } catch {}
    const orderedTracks = validIds
      .map((id) => favoriteTracksMap[id] || allTracks.find((t) => t.id === id))
      .filter(Boolean) as Track[];
    pushCloudSync({ favorites: validIds, favoriteTracks: orderedTracks });
  };

  const removeFavoritesBulk = async (trackIdsToRemove: string[]) => {
    const removeSet = new Set(trackIdsToRemove.filter((id) => typeof id === 'string' && id));
    if (removeSet.size === 0) return;

    const newFavs = favoriteIds.filter((id) => !removeSet.has(id));
    setFavoriteIds(newFavs);
    try {
      localStorage.setItem(`playme_fav_order_${userId}`, JSON.stringify(newFavs));
    } catch {}

    const nextMap = { ...favoriteTracksMap };
    for (const tid of removeSet) {
      delete nextMap[tid];
    }
    setFavoriteTracksMap(nextMap);

    const favTrackList = newFavs
      .map((id) => nextMap[id] || allTracks.find((t) => t.id === id))
      .filter(Boolean) as Track[];
    pushCloudSync({ favorites: newFavs, favoriteTracks: favTrackList });

    for (const tid of removeSet) {
      const recordId = `${userId}_${tid}`;
      const record = {
        id: recordId,
        userId,
        trackId: tid,
        likedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        isDeleted: 1,
      };
      try {
        await playmeDb.liked_songs.put(record);
        if (user) {
          await queueSyncAction('delete', 'liked_songs', recordId, record);
        }
      } catch (err) {
        console.warn('Failed to remove favorite locally:', err);
      }
    }
  };

  // Custom playlist operations
  const createPlaylist = async (
    name: string,
    description?: string,
    initialTrackIds: string[] = [],
    initialTracks?: Track[]
  ): Promise<string | undefined> => {
    const cleanName = name.trim();
    if (!cleanName) return undefined;
    const cleanDesc = description?.trim() || '';
    const uniqueTrackIds = Array.from(new Set(initialTrackIds.filter(Boolean)));
    const playlistId = `playlist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const currentList = playlistsRef.current;
    const position = currentList.length;

    const lookup = new Map<string, Track>();
    allTracks.forEach((t) => { if (t?.id) lookup.set(t.id, sanitizeTrackSnapshot(t)); });
    Object.values(favoriteTracksMap).forEach((t) => { if (t?.id) lookup.set(t.id, sanitizeTrackSnapshot(t)); });
    queue.forEach((t) => { if (t?.id) lookup.set(t.id, sanitizeTrackSnapshot(t)); });
    if (currentTrack?.id) lookup.set(currentTrack.id, sanitizeTrackSnapshot(currentTrack));
    (initialTracks || []).forEach((t) => { if (t?.id) lookup.set(t.id, sanitizeTrackSnapshot(t)); });

    const resolvedTracks: Track[] = uniqueTrackIds
      .map((tid) => lookup.get(tid))
      .filter((t): t is Track => Boolean(t));
    const coverUrl = resolvedTracks.find((t) => t.coverUrl)?.coverUrl;

    const newPlaylist: CustomPlaylist = {
      id: playlistId,
      name: cleanName,
      description: cleanDesc,
      trackIds: uniqueTrackIds,
      tracks: resolvedTracks.length > 0 ? resolvedTracks : undefined,
      coverUrl,
      createdAt: now,
      position,
    };

    const nextList = [...currentList, newPlaylist];
    commitPlaylists(nextList);

    const dbRecord = {
      id: playlistId,
      name: cleanName,
      description: cleanDesc,
      trackIds: uniqueTrackIds,
      tracks: resolvedTracks.length > 0 ? resolvedTracks : undefined,
      coverUrl,
      position,
      userId,
      createdAt: now,
      updatedAt: now,
      isDeleted: 0,
    };

    try {
      await playmeDb.playlists.put(dbRecord);
      const trackById = new Map<string, Track>();
      resolvedTracks.forEach((t) => trackById.set(t.id, t));
      for (let i = 0; i < uniqueTrackIds.length; i++) {
        const tid = uniqueTrackIds[i];
        await playmeDb.playlist_songs.put({
          id: `${playlistId}_${tid}`,
          playlistId,
          trackId: tid,
          trackData: trackById.get(tid),
          position: i,
          userId,
          addedAt: now,
          isDeleted: 0,
        });
      }
      if (user) {
        await queueSyncAction('insert', 'playlists', playlistId, dbRecord);
      }
    } catch (err) {
      console.warn('Failed to save playlist locally:', err);
    }
    return playlistId;
  };

  const updatePlaylist = async (id: string, name: string, description?: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const cleanDesc = description !== undefined ? description.trim() : undefined;
    const now = new Date().toISOString();

    const nextList = playlistsRef.current.map((p) =>
      p.id === id
        ? {
            ...p,
            name: cleanName,
            description: cleanDesc !== undefined ? cleanDesc : p.description,
          }
        : p
    );
    commitPlaylists(nextList);

    try {
      const playlist = await playmeDb.playlists.get(id);
      if (playlist) {
        playlist.name = cleanName;
        if (cleanDesc !== undefined) playlist.description = cleanDesc;
        playlist.updatedAt = now;
        await playmeDb.playlists.put(playlist);
        if (user) {
          await queueSyncAction('update', 'playlists', id, playlist);
        }
      }
    } catch (err) {
      console.warn('Failed to update playlist locally:', err);
    }
  };

  const deletePlaylist = async (id: string) => {
    const filtered = playlistsRef.current
      .filter((p) => p.id !== id)
      .map((p, idx) => ({ ...p, position: idx }));
    commitPlaylists(filtered);
    try {
      const playlist = await playmeDb.playlists.get(id);
      if (playlist) {
        playlist.isDeleted = 1;
        playlist.updatedAt = new Date().toISOString();
        await playmeDb.playlists.put(playlist);
        if (user) {
          await queueSyncAction('delete', 'playlists', id, playlist);
        }
      }
      for (let i = 0; i < filtered.length; i++) {
        const rec = await playmeDb.playlists.get(filtered[i].id);
        if (rec) {
          rec.position = i;
          await playmeDb.playlists.put(rec);
        }
      }
    } catch (err) {
      console.warn('Failed to delete playlist locally:', err);
    }
  };

  const reorderPlaylists = async (orderedPlaylists: CustomPlaylist[]) => {
    const withPositions = orderedPlaylists.map((p, idx) => ({ ...p, position: idx }));
    commitPlaylists(withPositions);
    const now = new Date().toISOString();
    try {
      for (let i = 0; i < withPositions.length; i++) {
        const pl = withPositions[i];
        const existing = await playmeDb.playlists.get(pl.id);
        if (existing) {
          existing.position = i;
          existing.updatedAt = now;
          await playmeDb.playlists.put(existing);
        }
      }
    } catch (err) {
      console.warn('Failed to persist playlist order:', err);
    }
  };

  // Auto-heal legacy playlists saved with trackIds only when their Track objects are available in session
  useEffect(() => {
    const currentList = playlistsRef.current;
    if (currentList.length === 0) return;

    const lookup = new Map<string, Track>();
    allTracks.forEach((t) => { if (t?.id) lookup.set(t.id, sanitizeTrackSnapshot(t)); });
    Object.values(favoriteTracksMap).forEach((t) => { if (t?.id) lookup.set(t.id, sanitizeTrackSnapshot(t)); });
    queue.forEach((t) => { if (t?.id) lookup.set(t.id, sanitizeTrackSnapshot(t)); });
    if (currentTrack?.id) lookup.set(currentTrack.id, sanitizeTrackSnapshot(currentTrack));

    let changed = false;
    const updatedPlaylistsToPersist: CustomPlaylist[] = [];

    const nextList = currentList.map((pl) => {
      if (!pl.trackIds || pl.trackIds.length === 0) return pl;
      const existingMap = new Map<string, Track>();
      (pl.tracks || []).forEach((t) => { if (t?.id) existingMap.set(t.id, t); });

      let plChanged = false;
      const nextTracks: Track[] = [];
      for (const tid of pl.trackIds) {
        const saved = existingMap.get(tid);
        if (saved) {
          nextTracks.push(saved);
        } else {
          const found = lookup.get(tid);
          if (found) {
            nextTracks.push(found);
            plChanged = true;
          }
        }
      }

      if (!plChanged) return pl;
      changed = true;
      const healed: CustomPlaylist = {
        ...pl,
        tracks: nextTracks,
        coverUrl: pl.coverUrl || nextTracks.find((t) => t.coverUrl)?.coverUrl,
      };
      updatedPlaylistsToPersist.push(healed);
      return healed;
    });

    if (!changed) return;
    commitPlaylists(nextList);

    (async () => {
      try {
        const now = new Date().toISOString();
        for (const pl of updatedPlaylistsToPersist) {
          const rec = await playmeDb.playlists.get(pl.id);
          if (rec) {
            rec.tracks = pl.tracks;
            rec.coverUrl = pl.coverUrl;
            rec.updatedAt = now;
            await playmeDb.playlists.put(rec);
          }
          const trackMap = new Map<string, Track>();
          (pl.tracks || []).forEach((t) => trackMap.set(t.id, t));
          for (let i = 0; i < pl.trackIds.length; i++) {
            const tid = pl.trackIds[i];
            const songRec = await playmeDb.playlist_songs.get(`${pl.id}_${tid}`);
            if (songRec && trackMap.has(tid) && !songRec.trackData) {
              songRec.trackData = trackMap.get(tid);
              await playmeDb.playlist_songs.put(songRec);
            }
          }
        }
      } catch (err) {
        console.warn('Failed to persist auto-healed playlist tracks:', err);
      }
    })();
  }, [playlists, queue, currentTrack, favoriteTracksMap, allTracks.length]);

  const addTrackToPlaylist = async (playlistId: string, trackId: string, trackObj?: Track) => {
    const resolvedTrack =
      trackObj ||
      (currentTrack && currentTrack.id === trackId ? currentTrack : undefined) ||
      queue.find((t) => t.id === trackId) ||
      favoriteTracksMap[trackId] ||
      allTracks.find((t) => t.id === trackId);
    const snapshot = resolvedTrack ? sanitizeTrackSnapshot(resolvedTrack) : undefined;

    let nextPosition = 0;
    const nextList = playlistsRef.current.map((p) => {
      if (p.id === playlistId) {
        const existingTracks = p.tracks || [];
        const hasTrackObj = existingTracks.some((t) => t.id === trackId);
        const nextTracks =
          snapshot && !hasTrackObj ? [...existingTracks, snapshot] : existingTracks;
        if (!p.trackIds.includes(trackId)) {
          nextPosition = p.trackIds.length;
          return {
            ...p,
            trackIds: [...p.trackIds, trackId],
            tracks: nextTracks.length > 0 ? nextTracks : undefined,
            coverUrl: p.coverUrl || snapshot?.coverUrl,
          };
        }
        nextPosition = p.trackIds.indexOf(trackId);
        if (snapshot && !hasTrackObj) {
          return {
            ...p,
            tracks: nextTracks,
            coverUrl: p.coverUrl || snapshot.coverUrl,
          };
        }
      }
      return p;
    });
    commitPlaylists(nextList);

    const recordId = `${playlistId}_${trackId}`;
    const dbRecord = {
      id: recordId,
      playlistId,
      trackId,
      trackData: snapshot,
      position: nextPosition,
      userId,
      addedAt: new Date().toISOString(),
      isDeleted: 0,
    };

    try {
      await playmeDb.playlist_songs.put(dbRecord);
      const plRec = await playmeDb.playlists.get(playlistId);
      if (plRec) {
        const updatedPl = nextList.find((p) => p.id === playlistId);
        if (updatedPl) {
          plRec.trackIds = updatedPl.trackIds;
          plRec.tracks = updatedPl.tracks;
          plRec.coverUrl = updatedPl.coverUrl;
        }
        plRec.updatedAt = new Date().toISOString();
        await playmeDb.playlists.put(plRec);
      }
      if (user) {
        await queueSyncAction('insert', 'playlist_songs', recordId, dbRecord);
      }
    } catch (err) {
      console.warn('Failed to add playlist song locally:', err);
    }
  };

  const removeTrackFromPlaylist = async (playlistId: string, trackId: string) => {
    const nextList = playlistsRef.current.map((p) => {
      if (p.id === playlistId) {
        const nextTracks = p.tracks ? p.tracks.filter((t) => t.id !== trackId) : undefined;
        return {
          ...p,
          trackIds: p.trackIds.filter((id) => id !== trackId),
          tracks: nextTracks,
        };
      }
      return p;
    });
    commitPlaylists(nextList);

    const recordId = `${playlistId}_${trackId}`;
    try {
      const record = await playmeDb.playlist_songs.get(recordId);
      if (record) {
        record.isDeleted = 1;
        await playmeDb.playlist_songs.put(record);
        if (user) {
          await queueSyncAction('delete', 'playlist_songs', recordId, record);
        }
      }
      const updatedPl = nextList.find((p) => p.id === playlistId);
      if (updatedPl) {
        const plRec = await playmeDb.playlists.get(playlistId);
        if (plRec) {
          plRec.trackIds = updatedPl.trackIds;
          plRec.tracks = updatedPl.tracks;
          plRec.updatedAt = new Date().toISOString();
          await playmeDb.playlists.put(plRec);
        }
        for (let i = 0; i < updatedPl.trackIds.length; i++) {
          const r = await playmeDb.playlist_songs.get(`${playlistId}_${updatedPl.trackIds[i]}`);
          if (r) {
            r.position = i;
            await playmeDb.playlist_songs.put(r);
          }
        }
      }
    } catch (err) {
      console.warn('Failed to remove playlist song locally:', err);
    }
  };

  const setPlaylistTrackOrder = async (playlistId: string, orderedTrackIds: string[]) => {
    const uniqueIds = Array.from(new Set(orderedTrackIds.filter(Boolean)));
    const nextList = playlistsRef.current.map((p) => {
      if (p.id !== playlistId) return p;
      const trackMap = new Map<string, Track>();
      (p.tracks || []).forEach((t) => trackMap.set(t.id, t));
      const reorderedTracks = uniqueIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
      return {
        ...p,
        trackIds: uniqueIds,
        tracks: p.tracks ? reorderedTracks : undefined,
      };
    });
    commitPlaylists(nextList);

    const now = new Date().toISOString();
    try {
      const updatedPl = nextList.find((p) => p.id === playlistId);
      const plRec = await playmeDb.playlists.get(playlistId);
      if (plRec) {
        plRec.trackIds = uniqueIds;
        plRec.tracks = updatedPl?.tracks;
        plRec.updatedAt = now;
        await playmeDb.playlists.put(plRec);
      }
      for (let i = 0; i < uniqueIds.length; i++) {
        const tid = uniqueIds[i];
        const recId = `${playlistId}_${tid}`;
        const existing = await playmeDb.playlist_songs.get(recId);
        if (existing) {
          existing.position = i;
          existing.isDeleted = 0;
          await playmeDb.playlist_songs.put(existing);
        } else {
          const trackObj = updatedPl?.tracks?.find((t) => t.id === tid);
          await playmeDb.playlist_songs.put({
            id: recId,
            playlistId,
            trackId: tid,
            trackData: trackObj,
            position: i,
            userId,
            addedAt: now,
            isDeleted: 0,
          });
        }
      }
    } catch (err) {
      console.warn('Failed to persist playlist track order:', err);
    }
  };

  const downloadTrack = async (track: Track, format: 'mp3' | 'mp4') => {
    if (!user) {
      if (confirm("Downloads are only available to logged-in users. Please log in or sign up first! Would you like to log in now?")) {
        window.dispatchEvent(new CustomEvent('open-auth-modal'));
      }
      return;
    }
    if (!track.youtubeId) return;
    setDownloadingTrackId(track.id);
    setDownloadProgress(10);
    try {
      console.log(`[Downloader] Starting download for ${track.title} as ${format}...`);
      const res = await fetch(`/api/youtube/download?youtubeId=${track.youtubeId}&format=${format}`);
      if (!res.ok) throw new Error(`Download failed with status ${res.status}`);
      setDownloadProgress(50);
      const blob = await res.blob();
      setDownloadProgress(80);

      let coverBlob: Blob | null = null;
      if (track.coverUrl) {
        try {
          const coverRes = await fetch(track.coverUrl);
          if (coverRes.ok) {
            coverBlob = await coverRes.blob();
          }
        } catch (coverErr) {
          console.warn("Failed to cache cover image blob:", coverErr);
        }
      }

      await playmeDb.tracks.put({
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album || "",
        duration: track.duration,
        genre: track.genre,
        description: track.description || "",
        audioBlob: blob,
        coverBlob: coverBlob,
        coverUrl: track.coverUrl,
        isYoutube: track.isYoutube,
        youtubeId: track.youtubeId,
        downloadedFormat: format,
        downloadedAt: Date.now()
      });
      setDownloadProgress(100);
      await reloadTracks();
      console.log(`[Downloader] Successfully cached track offline: ${track.title}`);
    } catch (err) {
      console.error("[Downloader] Error downloading track:", err);
      alert(`Failed to download song: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDownloadingTrackId(null);
      setDownloadProgress(0);
    }
  };

  // Queue actions
  const playNext = (track: Track) => {
    // Add to allTracks if missing (so we can render it later)
    const exists = allTracks.some((t) => t.id === track.id);
    if (!exists) {
      setAllTracks((prev) => [...prev, track]);
    }

    setManuallyQueued((prev) => {
      const filtered = prev.filter((t) => t.id !== track.id);
      return [track, ...filtered];
    });

    setQueue((prev) => {
      const filtered = prev.filter((t) => t.id !== track.id);
      if (!currentTrack) return [track, ...filtered];
      const currentIndex = filtered.findIndex((t) => t.id === currentTrack.id);
      if (currentIndex === -1) {
        return [currentTrack, track, ...filtered];
      }
      const nextQueue = [...filtered];
      nextQueue.splice(currentIndex + 1, 0, track);
      return nextQueue;
    });
  };

  const addToQueue = (track: Track) => {
    const exists = allTracks.some((t) => t.id === track.id);
    if (!exists) {
      setAllTracks((prev) => [...prev, track]);
    }
    setManuallyQueued((prev) => {
      if (prev.some((t) => t.id === track.id)) return prev;
      return [...prev, track];
    });
    setQueue((prev) => {
      if (prev.some((t) => t.id === track.id)) return prev;
      const next = [...prev, track];
      pushCloudSync({ queue: next });
      return next;
    });
  };

  const removeFromQueue = (trackId: string) => {
    setManuallyQueued((prev) => prev.filter((t) => t.id !== trackId));
    setQueue((prev) => {
      const next = prev.filter((t) => t.id !== trackId);
      pushCloudSync({ queue: next });
      return next;
    });
  };

  const reorderQueue = (fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= prev.length || toIndex >= prev.length || fromIndex === toIndex) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      pushCloudSync({ queue: next });
      return next;
    });
  };

  const setQueueOrder = (newQueue: Track[]) => {
    setQueue(newQueue);
    pushCloudSync({ queue: newQueue });
  };

  const clearQueue = () => {
    setManuallyQueued([]);
    const next = currentTrack ? [currentTrack] : [];
    setQueue(next);
    pushCloudSync({ queue: next });
  };

  const saveQueueAsPlaylist = (name: string) => {
    const clean = name.trim();
    if (!clean || queue.length === 0) return;
    void createPlaylist(
      clean,
      `Saved from queue (${queue.length} tracks)`,
      queue.map((t) => t.id),
      queue
    );
  };

  const favoriteTracks: Track[] = favoriteIds
    .map((id) => favoriteTracksMap[id] || allTracks.find((t) => t.id === id))
    .filter(Boolean) as Track[];

  // Toggles isDemo dynamically
  const toggleDemoTrack = (trackId: string) => {
    setAllTracks((prev) =>
      prev.map((t) => {
        if (t.id === trackId) {
          return { ...t, isDemo: !t.isDemo };
        }
        return t;
      })
    );
    if (currentTrack && currentTrack.id === trackId) {
      setCurrentTrack((prev) => (prev ? { ...prev, isDemo: !prev.isDemo } : prev));
    }
  };

  // Keep latest action closures in a ref so consumers of AudioPlayerContext
  // do NOT re-render every 250ms when currentTime ticks.
  const latestActionsRef = useRef<any>({});
  latestActionsRef.current = {
    playTrack,
    togglePlay,
    handleNext,
    handlePrev,
    seek,
    setPlaybackRate,
    setVolume,
    toggleMute,
    toggleShuffle,
    toggleRepeat,
    toggleFavorite,
    reorderFavorites,
    removeFavoritesBulk,
    isFavorite,
    addUserTrack,
    removeUserTrack,
    addUserGenre,
    removeUserGenre,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    reorderPlaylists,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    setPlaylistTrackOrder,
    playNext,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    setQueueOrder,
    clearQueue,
    saveQueueAsPlaylist,
    toggleDemoTrack,
    downloadTrack,
    toggleYoutubeCaptions,
    handleSetSubscribed,
    generateVibeQueue,
    startRadio,
    continueMyMood,
  };

  const stableActions = useMemo(() => ({
    playTrack: (...args: any[]) => latestActionsRef.current.playTrack(...args),
    togglePlay: (...args: any[]) => latestActionsRef.current.togglePlay(...args),
    nextTrack: (...args: any[]) => latestActionsRef.current.handleNext(...args),
    prevTrack: (...args: any[]) => latestActionsRef.current.handlePrev(...args),
    seek: (...args: any[]) => latestActionsRef.current.seek(...args),
    setPlaybackRate: (...args: any[]) => latestActionsRef.current.setPlaybackRate(...args),
    setVolume: (...args: any[]) => latestActionsRef.current.setVolume(...args),
    toggleMute: (...args: any[]) => latestActionsRef.current.toggleMute(...args),
    toggleShuffle: (...args: any[]) => latestActionsRef.current.toggleShuffle(...args),
    toggleRepeat: (...args: any[]) => latestActionsRef.current.toggleRepeat(...args),
    toggleFavorite: (...args: any[]) => latestActionsRef.current.toggleFavorite(...args),
    reorderFavorites: (...args: any[]) => latestActionsRef.current.reorderFavorites(...args),
    removeFavoritesBulk: (...args: any[]) => latestActionsRef.current.removeFavoritesBulk(...args),
    isFavorite: (...args: any[]) => latestActionsRef.current.isFavorite(...args),
    addUserTrack: (...args: any[]) => latestActionsRef.current.addUserTrack(...args),
    removeUserTrack: (...args: any[]) => latestActionsRef.current.removeUserTrack(...args),
    addUserGenre: (...args: any[]) => latestActionsRef.current.addUserGenre(...args),
    removeUserGenre: (...args: any[]) => latestActionsRef.current.removeUserGenre(...args),
    createPlaylist: (...args: any[]) => latestActionsRef.current.createPlaylist(...args),
    updatePlaylist: (...args: any[]) => latestActionsRef.current.updatePlaylist(...args),
    deletePlaylist: (...args: any[]) => latestActionsRef.current.deletePlaylist(...args),
    reorderPlaylists: (...args: any[]) => latestActionsRef.current.reorderPlaylists(...args),
    addTrackToPlaylist: (...args: any[]) => latestActionsRef.current.addTrackToPlaylist(...args),
    removeTrackFromPlaylist: (...args: any[]) => latestActionsRef.current.removeTrackFromPlaylist(...args),
    setPlaylistTrackOrder: (...args: any[]) => latestActionsRef.current.setPlaylistTrackOrder(...args),
    playNext: (...args: any[]) => latestActionsRef.current.playNext(...args),
    addToQueue: (...args: any[]) => latestActionsRef.current.addToQueue(...args),
    removeFromQueue: (...args: any[]) => latestActionsRef.current.removeFromQueue(...args),
    reorderQueue: (...args: any[]) => latestActionsRef.current.reorderQueue(...args),
    setQueueOrder: (...args: any[]) => latestActionsRef.current.setQueueOrder(...args),
    clearQueue: (...args: any[]) => latestActionsRef.current.clearQueue(...args),
    saveQueueAsPlaylist: (...args: any[]) => latestActionsRef.current.saveQueueAsPlaylist(...args),
    toggleDemoTrack: (...args: any[]) => latestActionsRef.current.toggleDemoTrack(...args),
    downloadTrack: (...args: any[]) => latestActionsRef.current.downloadTrack(...args),
    toggleYoutubeCaptions: (...args: any[]) => latestActionsRef.current.toggleYoutubeCaptions(...args),
    setIsSubscribed: (...args: any[]) => latestActionsRef.current.handleSetSubscribed(...args),
    generateVibeQueue: (...args: any[]) => latestActionsRef.current.generateVibeQueue(...args),
    startRadio: (...args: any[]) => latestActionsRef.current.startRadio(...args),
    continueMyMood: (...args: any[]) => latestActionsRef.current.continueMyMood(...args),
  }), []);

  // Keep latest time/duration refs for lock-screen Media Session seek handlers
  const latestTimeRef = useRef({ currentTime: 0, duration: 0 });
  latestTimeRef.current = { currentTime, duration };
  const lastPositionSyncRef = useRef(0);

  // Media Session API — lock-screen, notification shade, and Bluetooth/headset controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) return;
    const ms = navigator.mediaSession;
    const cover = currentTrack.coverUrl || `${window.location.origin}/icons/512x512.png`;
    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: currentTrack.title || 'PlayMe',
          artist: currentTrack.artist || 'Unknown Artist',
          album: currentTrack.isPodcast ? 'PlayMe Podcasts' : 'PlayMe',
          artwork: [
            { src: cover, sizes: '128x128', type: 'image/jpeg' },
            { src: cover, sizes: '256x256', type: 'image/jpeg' },
            { src: cover, sizes: '512x512', type: 'image/png' },
          ],
        });
      }
    } catch { /* ignore unsupported metadata formats */ }
  }, [currentTrack?.id, currentTrack?.title, currentTrack?.artist, currentTrack?.coverUrl, currentTrack?.isPodcast]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch { /* ignore */ }
  }, [isPlaying]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const setHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try { ms.setActionHandler(action, handler); } catch { /* unsupported action */ }
    };

    setHandler('play', () => {
      if (!latestActionsRef.current._isPlaying) latestActionsRef.current.togglePlay?.();
    });
    setHandler('pause', () => {
      if (latestActionsRef.current._isPlaying) latestActionsRef.current.togglePlay?.();
    });
    setHandler('previoustrack', () => latestActionsRef.current.handlePrev?.());
    setHandler('nexttrack', () => latestActionsRef.current.handleNext?.());
    setHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && !isNaN(details.seekTime)) {
        latestActionsRef.current.seek?.(Math.max(0, details.seekTime));
      }
    });
    setHandler('seekbackward', (details) => {
      const offset = details.seekOffset || 10;
      latestActionsRef.current.seek?.(Math.max(0, latestTimeRef.current.currentTime - offset));
    });
    setHandler('seekforward', (details) => {
      const offset = details.seekOffset || 10;
      const dur = latestTimeRef.current.duration || 0;
      const next = latestTimeRef.current.currentTime + offset;
      latestActionsRef.current.seek?.(dur > 0 ? Math.min(dur, next) : next);
    });

    return () => {
      setHandler('play', null);
      setHandler('pause', null);
      setHandler('previoustrack', null);
      setHandler('nexttrack', null);
      setHandler('seekto', null);
      setHandler('seekbackward', null);
      setHandler('seekforward', null);
    };
  }, []);

  // Keep _isPlaying fresh on latestActionsRef for Media Session play/pause handlers
  latestActionsRef.current._isPlaying = isPlaying;

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (typeof navigator.mediaSession.setPositionState !== 'function') return;
    if (!duration || duration <= 0 || isNaN(duration)) return;
    const now = Date.now();
    if (now - lastPositionSyncRef.current < 1000 && currentTime > 0) return;
    lastPositionSyncRef.current = now;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: isPlaying ? 1 : 0,
        position: Math.max(0, Math.min(duration, currentTime || 0)),
      });
    } catch { /* ignore invalid state */ }
  }, [currentTime, duration, isPlaying]);

  const playerContextValue = useMemo<AudioPlayerContextType>(() => ({
    currentTrack,
    isPlaying,
    volume,
    playbackRate,
    isShuffle,
    isRepeat,
    favoriteIds,
    favoriteTracks,
    queue,
    allTracks,
    allGenres,
    playlists,
    isHomeTabActive,
    setIsHomeTabActive,
    isSocialMode,
    setIsSocialMode,
    showDashboard,
    setShowDashboard,
    isYtFallbackActive,
    videoOpacity,
    setVideoOpacity,
    downloadingTrackId,
    downloadProgress,
    lyricsOffset,
    setLyricsOffset,
    audioQuality,
    setAudioQuality,
    placeholderRect,
    setPlaceholderRect,
    isSubscribed,
    youtubeCaptionsEnabled,
    isAutoplay,
    setIsAutoplay,
    vibeQueue,
    loadingVibeQueue,
    ...stableActions,
  }), [
    currentTrack,
    isPlaying,
    volume,
    playbackRate,
    isShuffle,
    isRepeat,
    favoriteIds,
    favoriteTracks,
    queue,
    allTracks,
    allGenres,
    playlists,
    isHomeTabActive,
    isSocialMode,
    showDashboard,
    isYtFallbackActive,
    videoOpacity,
    downloadingTrackId,
    downloadProgress,
    lyricsOffset,
    audioQuality,
    placeholderRect,
    isSubscribed,
    youtubeCaptionsEnabled,
    isAutoplay,
    vibeQueue,
    loadingVibeQueue,
    stableActions,
  ]);

  const timeContextValue = useMemo(() => ({ currentTime, duration }), [currentTime, duration]);

  return (
    <AudioPlayerContext.Provider value={playerContextValue}>
      <AudioTimeContext.Provider value={timeContextValue}>
      {children}
      <audio
        ref={audioRef}
        className="hidden"
        preload="auto"
      />
      {/* Positioned off-screen with small dimensions when not active; morphs between full-screen poster background and pip window based on active tab to prevent video throttling */}
      <div 
        id="youtube-player-container" 
        className={`transition-opacity duration-150 ease-out ${
          (currentTrack?.isYoutube && !isYtFallbackActive && !offlineSourceUrl && !isSocialMode)
            ? (isHomeTabActive
                ? (placeholderRect && (!isMobileViewport || currentTrack?.isPodcast)
                    ? `fixed ${currentTrack?.isPodcast && isMobileViewport ? 'border-b border-white/10' : 'border border-white/10'} bg-black pointer-events-auto z-[50] overflow-hidden shadow-lg`
                    : 'fixed bg-black pointer-events-auto z-[5] overflow-hidden'
                  )
                : (isMobileViewport
                    ? 'fixed pointer-events-none opacity-0 select-none z-0 overflow-hidden'
                    : 'fixed rounded-xl overflow-hidden border border-[#feecff]/10 bg-black/95 z-50 pointer-events-auto shadow-[0_12px_45px_rgba(0,0,0,0.8)]'
                  )
              )
            : 'fixed pointer-events-none opacity-0 select-none z-0 overflow-hidden'
        }`} 
        style={
          (currentTrack?.isYoutube && !isYtFallbackActive && !offlineSourceUrl && !isSocialMode)
            ? (isHomeTabActive
                ? (placeholderRect && (!isMobileViewport || currentTrack?.isPodcast)
                    ? { 
                        width: `${placeholderRect.width}px`, 
                        height: `${placeholderRect.height}px`, 
                        left: `${placeholderRect.left}px`, 
                        top: `${placeholderRect.top}px`, 
                        transform: 'none',
                        right: 'auto', 
                        bottom: 'auto', 
                        borderRadius: currentTrack?.isPodcast && isMobileViewport ? '0px' : '16px',
                        opacity: 1 
                      }
                    : isMobileViewport
                    ? {
                        width: '100vw',
                        height: '100dvh',
                        left: '0px',
                        top: '0px',
                        transform: 'none',
                        right: 'auto',
                        bottom: 'auto',
                        borderRadius: '0px',
                        opacity: videoOpacity
                      }
                    : { 
                        width: 'calc(100vw - 32px)', 
                        height: 'calc(100vh - 32px)', 
                        left: '16px', 
                        top: '16px', 
                        transform: 'none',
                        right: 'auto', 
                        bottom: 'auto', 
                        borderRadius: '24px',
                        opacity: videoOpacity 
                      }
                  )
                : isMobileViewport
                ? {
                    left: '-999px',
                    top: '-999px',
                    transform: 'none',
                    right: 'auto',
                    bottom: 'auto',
                    width: '4px',
                    height: '4px',
                    opacity: 0
                  }
                : { 
                    width: isVideoMinimized ? '82px' : '280px', 
                    height: isVideoMinimized ? '50px' : '160px', 
                    left: 'auto', 
                    top: 'auto', 
                    transform: 'none',
                    right: '16px', 
                    bottom: '104px', 
                    borderRadius: '12px',
                    opacity: 1 
                  }
              )
            : { 
                left: '-999px', 
                top: '-999px', 
                transform: 'none',
                right: 'auto', 
                bottom: 'auto', 
                width: '4px', 
                height: '4px', 
                opacity: 0 
              }
        }
      >
        {/* Floating Mini Player Controls with responsive title (PIP Mode only) 
             CRITICAL: This div MUST always be rendered (never conditionally mounted/unmounted)
             because the YouTube IFrame API replaces its sibling <div> with an <iframe> directly 
             in the DOM. If React tries to insertBefore/removeChild on a changed sibling list, 
             it crashes with a NotFoundError. We use CSS opacity + pointer-events to show/hide instead. */}
        <div 
          className={`absolute top-2 right-2 flex items-center gap-1.5 z-10 bg-black/80 backdrop-blur-sm px-2.5 py-1 rounded-full border border-white/5 transition-opacity ${
            (currentTrack?.isYoutube && !isYtFallbackActive && !isHomeTabActive && !offlineSourceUrl && !isSocialMode && !isMobileViewport)
              ? 'opacity-80 hover:opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-pink-500 animate-pulse" />
          <button 
            onClick={(e) => {
              e.stopPropagation();
              setIsVideoMinimized(!isVideoMinimized);
            }}
            className="text-[9px] font-bold text-[#00f2ff] hover:text-white transition-colors cursor-pointer capitalize"
          >
            {isVideoMinimized ? 'Expand' : 'Pip Mode'}
          </button>
        </div>
        <StableYoutubeIframe />
        {/* Thumbnail Overlay to hide the YouTube big play button when paused.
            Must be permanently rendered and toggled via opacity to prevent React DOM errors. */}
        <div 
          className="absolute inset-0 z-20 pointer-events-none transition-opacity duration-300 bg-black"
          style={{
            opacity: (!isPlaying && currentTrack?.isYoutube && !isYtFallbackActive && !offlineSourceUrl) ? 1 : 0,
            backgroundImage: currentTrack?.isYoutube
              ? `url(https://img.youtube.com/vi/${currentTrack.youtubeId}/maxresdefault.jpg), url(https://img.youtube.com/vi/${currentTrack.youtubeId}/hqdefault.jpg)`
              : 'none',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      </div>
          </AudioTimeContext.Provider>
    </AudioPlayerContext.Provider>
  );
};

export const useAudioPlayer = () => {
  const context = useContext(AudioPlayerContext);
  if (context === undefined) {
    throw new Error('useAudioPlayer must be used within an AudioPlayerProvider');
  }
  return context;
};
