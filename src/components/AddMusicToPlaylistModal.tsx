import React, { useState, useEffect, useMemo } from 'react';
import { X, Search, Plus, Check, Loader2, Music4, CloudLightning, Play } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAudioPlayer } from './AudioPlayerContext';
import { searchYoutubeMusic } from '../lib/youtube';
import { CustomPlaylist, Track } from '../types';

interface AddMusicToPlaylistModalProps {
  playlist: CustomPlaylist | null;
  onClose: () => void;
  mode?: 'playlist' | 'favorites';
}

export const AddMusicToPlaylistModal: React.FC<AddMusicToPlaylistModalProps> = ({
  playlist,
  onClose,
  mode = 'playlist',
}) => {
  const { allTracks, addTrackToPlaylist, removeTrackFromPlaylist, toggleFavorite, playTrack } = useAudioPlayer();
  const [sourceTab, setSourceTab] = useState<'local' | 'youtube'>('local');
  const [query, setQuery] = useState('');
  const [ytResults, setYtResults] = useState<Track[]>([]);
  const [isLoadingYt, setIsLoadingYt] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (playlist) {
      setQuery('');
      setYtResults([]);
      setYtError(null);
      setSourceTab('local');
    }
  }, [playlist?.id]);

  useEffect(() => {
    if (!playlist) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playlist, onClose]);

  useEffect(() => {
    if (!playlist || sourceTab !== 'youtube') return;
    const trimmed = query.trim();
    if (!trimmed) {
      setYtResults([]);
      setYtError(null);
      setIsLoadingYt(false);
      return;
    }

    setIsLoadingYt(true);
    setYtError(null);
    const timer = setTimeout(() => {
      searchYoutubeMusic(trimmed)
        .then((res) => {
          setYtResults(res || []);
          setIsLoadingYt(false);
        })
        .catch((err) => {
          setYtError(err?.message || 'Unable to search YouTube Music right now.');
          setIsLoadingYt(false);
        });
    }, 300);

    return () => clearTimeout(timer);
  }, [playlist, sourceTab, query]);

  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allTracks.filter((t) => {
      if (!q) return true;
      return (
        (t.title || '').toLowerCase().includes(q) ||
        (t.artist || '').toLowerCase().includes(q) ||
        (t.genre || '').toLowerCase().includes(q) ||
        (t.album || '').toLowerCase().includes(q)
      );
    });
    return list.slice(0, 80);
  }, [allTracks, query]);

  const displayedTracks = sourceTab === 'local' ? localMatches : ytResults;
  const trackIdSet = useMemo(() => new Set(playlist?.trackIds || []), [playlist?.trackIds]);

  const handleToggleTrack = (track: Track) => {
    if (!playlist) return;
    if (mode === 'favorites') {
      toggleFavorite(track.id, track);
      return;
    }
    if (trackIdSet.has(track.id)) {
      removeTrackFromPlaylist(playlist.id, track.id);
    } else {
      addTrackToPlaylist(playlist.id, track.id, track);
    }
  };

  return (
    <AnimatePresence>
      {playlist && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 14 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[82vh] rounded-3xl bg-[#141318] border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="p-5 pb-4 border-b border-white/10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#00f2ff] font-bold">
                  {mode === 'favorites' ? 'Add Music To Favorites' : 'Add Music To Playlist'}
                </span>
                <h3 className="text-lg font-bold text-white truncate">{playlist.name}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Search & Tabs */}
            <div className="p-4 pb-3 flex flex-col gap-3 border-b border-white/5">
              <div className="relative">
                <Search className="absolute left-3.5 top-3 text-white/40" size={16} />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    sourceTab === 'local'
                      ? 'Filter your library by song, artist, or genre...'
                      : 'Search YouTube Music to add songs...'
                  }
                  className="w-full pl-10 pr-4 py-2.5 rounded-full bg-black/40 border border-white/10 text-sm text-white placeholder-white/35 focus:outline-hidden focus:border-[#00f2ff] transition-colors"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSourceTab('local')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    sourceTab === 'local'
                      ? 'bg-[#00f2ff] text-[#00363a]'
                      : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10'
                  }`}
                >
                  Offline & Library ({allTracks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSourceTab('youtube')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                    sourceTab === 'youtube'
                      ? 'bg-pink-500 text-white'
                      : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <CloudLightning size={12} />
                  <span>YouTube Music</span>
                </button>
              </div>
            </div>

            {/* Tracks List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 min-h-[260px]">
              {sourceTab === 'youtube' && !query.trim() ? (
                <div className="py-16 text-center text-white/50 flex flex-col items-center gap-2">
                  <CloudLightning size={28} className="text-pink-400/50" />
                  <p className="text-sm font-medium text-white/70">Search any song on YouTube Music</p>
                  <p className="text-xs text-white/40">Type a title or artist above to add directly to this playlist.</p>
                </div>
              ) : sourceTab === 'youtube' && isLoadingYt ? (
                <div className="py-16 text-center text-pink-400 flex flex-col items-center gap-2">
                  <Loader2 size={28} className="animate-spin" />
                  <p className="text-xs text-white/50">Searching YouTube Music...</p>
                </div>
              ) : sourceTab === 'youtube' && ytError ? (
                <div className="py-12 px-4 text-center text-rose-400 text-xs">{ytError}</div>
              ) : displayedTracks.length === 0 ? (
                <div className="py-16 text-center text-white/45 text-sm">
                  No matching tracks found.
                  {sourceTab === 'local' && query.trim() && (
                    <button
                      type="button"
                      onClick={() => setSourceTab('youtube')}
                      className="block mx-auto mt-3 px-4 py-1.5 rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/30 text-xs font-semibold hover:bg-pink-500/30 cursor-pointer"
                    >
                      Search "{query.trim()}" on YouTube Music
                    </button>
                  )}
                </div>
              ) : (
                displayedTracks.map((track) => {
                  const isAdded = trackIdSet.has(track.id);
                  const showFallback = !track.coverUrl || brokenImages[track.id];
                  return (
                    <div
                      key={track.id}
                      onClick={() => handleToggleTrack(track)}
                      className={`p-2.5 rounded-2xl border flex items-center gap-3 cursor-pointer transition-all group ${
                        isAdded
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/5'
                      }`}
                    >
                      <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-white/10 relative bg-[#1f1e24] flex items-center justify-center">
                        {showFallback ? (
                          <Music4 size={16} className="text-white/30" />
                        ) : (
                          <img
                            src={track.coverUrl}
                            alt={track.title}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                            onError={() => setBrokenImages((prev) => ({ ...prev, [track.id]: true }))}
                          />
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playTrack(track, displayedTracks);
                          }}
                          title="Preview"
                          className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-white cursor-pointer"
                        >
                          <Play size={14} fill="currentColor" />
                        </button>
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{track.title}</p>
                        <p className="text-xs text-white/50 truncate">
                          {track.artist}
                          {track.genre && !track.isYoutube ? ` · ${track.genre}` : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleTrack(track);
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                          isAdded
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/30'
                            : 'bg-[#00f2ff]/15 text-[#00f2ff] border border-[#00f2ff]/30 hover:bg-[#00f2ff] hover:text-[#00363a]'
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check size={13} />
                            <span>Added</span>
                          </>
                        ) : (
                          <>
                            <Plus size={13} />
                            <span>Add</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-white/10 flex items-center justify-between bg-black/20">
              <span className="text-[11px] font-mono text-white/50">
                {playlist.trackIds.length} track{playlist.trackIds.length === 1 ? '' : 's'} in {mode === 'favorites' ? 'favorites' : 'playlist'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-all cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
