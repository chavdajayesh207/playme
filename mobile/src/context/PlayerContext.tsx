import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Audio, AVPlaybackStatus } from 'expo-av';
import { apiRequest } from '../lib/api';
import { getServerUrl } from '../lib/storage';
import { useAuth } from './AuthContext';
import type { Track, Playlist, LyricLine } from '../lib/types';

interface PlayerContextType {
  currentTrack: Track | null;
  queue: Track[];
  isPlaying: boolean;
  isBuffering: boolean;
  positionSec: number;
  durationSec: number;
  shuffle: boolean;
  repeat: boolean;
  favorites: string[];
  playlists: Playlist[];
  lyrics: LyricLine[];
  plainLyrics: string;
  playbackError: string | null;
  playTrack: (track: Track, newQueue?: Track[]) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  seekTo: (sec: number) => Promise<void>;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  toggleFavorite: (trackId: string) => void;
  isFavorite: (trackId: string) => boolean;
  createPlaylist: (name: string, description?: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string) => void;
  deletePlaylist: (playlistId: string) => void;
  syncLibrary: () => Promise<void>;
  clearError: () => void;
}

const PlayerContext = createContext<PlayerContextType | null>(null);

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const match = raw.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
    if (match) {
      const time = Number(match[1]) * 60 + Number(match[2]);
      const text = match[3].trim();
      if (text) lines.push({ time, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token } = useAuth();
  const soundRef = useRef<Audio.Sound | null>(null);

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [positionSec, setPositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState('');
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const repeatRef = useRef(repeat);
  const shuffleRef = useRef(shuffle);
  const queueRef = useRef(queue);
  const currentRef = useRef(currentTrack);
  useEffect(() => { repeatRef.current = repeat; }, [repeat]);
  useEffect(() => { shuffleRef.current = shuffle; }, [shuffle]);
  useEffect(() => { queueRef.current = queue; }, [queue]);
  useEffect(() => { currentRef.current = currentTrack; }, [currentTrack]);

  // Configure native background audio mode
  useEffect(() => {
    Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      staysActiveInBackground: true,
      playsInSilentModeIOS: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    }).catch(() => {});

    return () => {
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
      }
    };
  }, []);

  const syncLibrary = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiRequest('/api/user/sync');
      if (Array.isArray(data.favorites)) setFavorites(data.favorites);
      if (Array.isArray(data.playlists)) setPlaylists(data.playlists);
      if (Array.isArray(data.history)) setHistory(data.history);
    } catch {
      // ignore if offline
    }
  }, [token]);

  useEffect(() => {
    if (user && token) {
      syncLibrary();
    } else {
      setFavorites([]);
      setPlaylists([]);
      setHistory([]);
    }
  }, [user?.uid, token, syncLibrary]);

  const pushLibrarySync = useCallback(
    async (nextFavs: string[], nextPlaylists: Playlist[], nextHistory: any[]) => {
      if (!token) return;
      try {
        await apiRequest('/api/user/sync', {
          method: 'POST',
          body: JSON.stringify({
            favorites: nextFavs,
            playlists: nextPlaylists,
            history: nextHistory.slice(0, 100),
          }),
        });
      } catch {
        // ignore offline errors
      }
    },
    [token]
  );

  const loadLyricsForTrack = useCallback(async (track: Track) => {
    setLyrics([]);
    setPlainLyrics('');
    try {
      const params = new URLSearchParams({
        title: track.title,
        artist: track.artist,
        duration: String(Math.round(track.duration || 0)),
      });
      if (track.youtubeId) params.set('youtubeId', track.youtubeId);
      const data = await apiRequest(`/api/lyrics/synced?${params.toString()}`);
      if (Array.isArray(data.ytSubtitles) && data.ytSubtitles.length > 0) {
        setLyrics(data.ytSubtitles.map((s: any) => ({ time: Number(s.start ?? s.time ?? 0), text: String(s.text || '') })));
      } else if (data.syncedLyrics) {
        setLyrics(parseLrc(data.syncedLyrics));
      }
      if (data.plainLyrics || data.geniusLyrics) {
        setPlainLyrics(String(data.plainLyrics || data.geniusLyrics));
      }
    } catch {
      // no lyrics available
    }
  }, []);

  const resolveStreamUrl = useCallback(async (track: Track): Promise<string> => {
    const baseUrl = await getServerUrl();
    if (track.url && !track.url.includes('youtube.com') && !track.url.includes('youtu.be')) {
      if (track.url.startsWith('/')) return `${baseUrl}${track.url}`;
      if (/^https?:\/\//i.test(track.url)) return track.url;
    }
    const ytId =
      track.youtubeId ||
      (track.url?.match(/[?&]v=([a-zA-Z0-9_-]{11})/)?.[1]) ||
      (track.url?.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/)?.[1]);
    if (ytId) {
      return `${baseUrl}/api/youtube/download?youtubeId=${encodeURIComponent(ytId)}&format=mp3`;
    }
    throw new Error('No playable audio stream available for this track');
  }, []);

  const playTrack = useCallback(
    async (track: Track, newQueue?: Track[]) => {
      setPlaybackError(null);
      setIsBuffering(true);
      setCurrentTrack(track);
      if (newQueue && newQueue.length > 0) {
        setQueue(newQueue);
      } else if (!queueRef.current.some((t) => t.id === track.id)) {
        setQueue((prev) => [track, ...prev]);
      }

      loadLyricsForTrack(track);

      try {
        if (soundRef.current) {
          await soundRef.current.unloadAsync();
          soundRef.current = null;
        }
        const uri = await resolveStreamUrl(track);
        const { sound } = await Audio.Sound.createAsync(
          { uri },
          { shouldPlay: true, progressUpdateIntervalMillis: 500 },
          (status: AVPlaybackStatus) => {
            if (!status.isLoaded) {
              if (status.error) {
                setPlaybackError(status.error);
              }
              return;
            }
            setIsPlaying(status.isPlaying);
            setIsBuffering(status.isBuffering);
            setPositionSec((status.positionMillis || 0) / 1000);
            setDurationSec((status.durationMillis || (track.duration || 0) * 1000) / 1000);
            if (status.didJustFinish) {
              if (repeatRef.current && soundRef.current) {
                soundRef.current.replayAsync().catch(() => {});
              } else {
                const q = queueRef.current;
                const cur = currentRef.current;
                if (q.length > 1 && cur) {
                  const idx = q.findIndex((t) => t.id === cur.id);
                  const nextIdx = shuffleRef.current
                    ? Math.floor(Math.random() * q.length)
                    : (idx + 1) % q.length;
                  playTrack(q[nextIdx]);
                }
              }
            }
          }
        );
        soundRef.current = sound;
        const nextHist = [{ ...track, playedAt: new Date().toISOString() }, ...history.filter((h) => h.id !== track.id)].slice(0, 100);
        setHistory(nextHist);
        pushLibrarySync(favorites, playlists, nextHist);
      } catch (err: any) {
        setPlaybackError(err.message || 'Could not play this track');
        setIsPlaying(false);
      } finally {
        setIsBuffering(false);
      }
    },
    [resolveStreamUrl, loadLyricsForTrack, history, favorites, playlists, pushLibrarySync]
  );

  const togglePlayPause = useCallback(async () => {
    const s = soundRef.current;
    if (!s) return;
    const status = await s.getStatusAsync();
    if (!status.isLoaded) return;
    if (status.isPlaying) {
      await s.pauseAsync();
    } else {
      await s.playAsync();
    }
  }, []);

  const seekTo = useCallback(async (sec: number) => {
    const s = soundRef.current;
    if (!s) return;
    await s.setPositionAsync(Math.max(0, sec) * 1000);
  }, []);

  const playNext = useCallback(async () => {
    const q = queueRef.current;
    const cur = currentRef.current;
    if (q.length === 0) return;
    const idx = cur ? q.findIndex((t) => t.id === cur.id) : -1;
    const nextIdx = shuffleRef.current ? Math.floor(Math.random() * q.length) : (idx + 1) % q.length;
    await playTrack(q[nextIdx]);
  }, [playTrack]);

  const playPrev = useCallback(async () => {
    const q = queueRef.current;
    const cur = currentRef.current;
    if (q.length === 0) return;
    if (positionSec > 4) {
      await seekTo(0);
      return;
    }
    const idx = cur ? q.findIndex((t) => t.id === cur.id) : 0;
    const prevIdx = (idx - 1 + q.length) % q.length;
    await playTrack(q[prevIdx]);
  }, [positionSec, seekTo, playTrack]);

  const toggleFavorite = useCallback(
    (trackId: string) => {
      setFavorites((prev) => {
        const next = prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [trackId, ...prev];
        pushLibrarySync(next, playlists, history);
        return next;
      });
    },
    [playlists, history, pushLibrarySync]
  );

  const isFavorite = useCallback((trackId: string) => favorites.includes(trackId), [favorites]);

  const createPlaylist = useCallback(
    (name: string, description = '') => {
      const clean = name.trim();
      if (!clean) return;
      const newPl: Playlist = {
        id: `pl_${Date.now()}`,
        name: clean,
        description: description.trim(),
        trackIds: [],
      };
      setPlaylists((prev) => {
        const next = [newPl, ...prev];
        pushLibrarySync(favorites, next, history);
        return next;
      });
    },
    [favorites, history, pushLibrarySync]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) => {
        const next = prev.map((pl) =>
          pl.id === playlistId && !pl.trackIds.includes(trackId)
            ? { ...pl, trackIds: [...pl.trackIds, trackId] }
            : pl
        );
        pushLibrarySync(favorites, next, history);
        return next;
      });
    },
    [favorites, history, pushLibrarySync]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => {
        const next = prev.filter((pl) => pl.id !== playlistId);
        pushLibrarySync(favorites, next, history);
        return next;
      });
    },
    [favorites, history, pushLibrarySync]
  );

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        queue,
        isPlaying,
        isBuffering,
        positionSec,
        durationSec,
        shuffle,
        repeat,
        favorites,
        playlists,
        lyrics,
        plainLyrics,
        playbackError,
        playTrack,
        togglePlayPause,
        seekTo,
        playNext,
        playPrev,
        toggleShuffle: () => setShuffle((v) => !v),
        toggleRepeat: () => setRepeat((v) => !v),
        toggleFavorite,
        isFavorite,
        createPlaylist,
        addTrackToPlaylist,
        deletePlaylist,
        syncLibrary,
        clearError: () => setPlaybackError(null),
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export const usePlayer = () => {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
};
