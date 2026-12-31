import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAudioPlayer } from './AudioPlayerContext';
import { useAuth } from './AuthContext';
import { Track } from '../types';
import {
  MoreVertical,
  Play,
  Heart,
  Plus,
  Trash2,
  Bookmark,
  Check,
  Music,
  Download,
  Send,
  Link2,
  UserCircle,
  FileText,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  Subtitles,
} from 'lucide-react';

interface SongActionsMenuProps {
  track: Track;
  className?: string;
  direction?: 'up' | 'down';
  onViewArtist?: (artistName: string) => void;
  onViewCredits?: () => void;
}

const MENU_WIDTH = 240;
const VIEWPORT_MARGIN = 12;

export const SongActionsMenu: React.FC<SongActionsMenuProps> = ({
  track,
  className = '',
  direction = 'down',
  onViewArtist,
  onViewCredits,
}) => {
  const { user } = useAuth();
  const {
    toggleFavorite,
    isFavorite,
    playlists,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    playNext,
    addToQueue,
    removeUserTrack,
    downloadTrack,
    downloadingTrackId,
    downloadProgress,
    isSubscribed,
    youtubeCaptionsEnabled,
    toggleYoutubeCaptions,
  } = useAudioPlayer();

  const [isOpen, setIsOpen] = useState(false);
  const [showPlaylistsSubmenu, setShowPlaylistsSubmenu] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 0,
    left: 0,
    maxHeight: 420,
  });

  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isLiked = isFavorite(track.id);
  const isDownloading = downloadingTrackId === track.id;

  const updatePosition = useCallback(() => {
    const triggerEl = triggerWrapRef.current;
    if (!triggerEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estimatedHeight = showPlaylistsSubmenu ? 300 : 410;

    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;

    // Respect explicit preference when it fits; otherwise auto-flip to whichever side has more room
    let openUp = direction === 'up';
    if (openUp && spaceAbove < Math.min(estimatedHeight, 260) && spaceBelow > spaceAbove) {
      openUp = false;
    } else if (!openUp && spaceBelow < Math.min(estimatedHeight, 340) && spaceAbove > spaceBelow) {
      openUp = true;
    }

    const available = Math.max(200, openUp ? spaceAbove - 8 : spaceBelow - 8);
    const maxHeight = Math.min(available, 460);

    // Compute exact top inside viewport bounds
    let top: number;
    if (openUp) {
      const renderedH = dropdownRef.current?.offsetHeight || Math.min(estimatedHeight, maxHeight);
      top = Math.max(VIEWPORT_MARGIN, rect.top - renderedH - 8);
    } else {
      top = Math.min(vh - VIEWPORT_MARGIN - 180, rect.bottom + 8);
    }

    // Horizontal alignment clamped strictly inside viewport
    let left = rect.right - MENU_WIDTH;
    if (left < VIEWPORT_MARGIN) {
      left = rect.left;
    }
    if (left + MENU_WIDTH > vw - VIEWPORT_MARGIN) {
      left = vw - MENU_WIDTH - VIEWPORT_MARGIN;
    }
    left = Math.max(VIEWPORT_MARGIN, left);

    setCoords({ top, left, maxHeight });
  }, [direction, showPlaylistsSubmenu]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isOpen) {
      setShowPlaylistsSubmenu(false);
      setCopiedLink(false);
      setIsOpen(true);
    } else {
      setIsOpen(false);
      setShowPlaylistsSubmenu(false);
    }
  };

  // Recompute fixed portal position whenever menu opens, switches submenu, resizes, or scrolls
  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const raf = requestAnimationFrame(updatePosition);

    const handleScroll = (e: Event) => {
      if (dropdownRef.current && dropdownRef.current.contains(e.target as Node)) return;
      setIsOpen(false);
      setShowPlaylistsSubmenu(false);
    };
    const handleResize = () => updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setShowPlaylistsSubmenu(false);
      }
    };
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerWrapRef.current &&
        !triggerWrapRef.current.contains(target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(target)
      ) {
        setIsOpen(false);
        setShowPlaylistsSubmenu(false);
      }
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, showPlaylistsSubmenu, updatePosition]);

  const closeMenu = () => {
    setIsOpen(false);
    setShowPlaylistsSubmenu(false);
  };

  const handlePlayNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    playNext(track);
    closeMenu();
  };

  const handleAddToQueue = (e: React.MouseEvent) => {
    e.stopPropagation();
    addToQueue(track);
    closeMenu();
  };

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleFavorite(track.id, track);
    closeMenu();
  };

  const handlePlaylistClick = (e: React.MouseEvent, playlistId: string, isInPlaylist: boolean) => {
    e.stopPropagation();
    if (isInPlaylist) {
      removeTrackFromPlaylist(playlistId, track.id);
    } else {
      addTrackToPlaylist(playlistId, track.id, track);
    }
  };

  const handleAddToStory = (e: React.MouseEvent) => {
    e.stopPropagation();
    closeMenu();
    if (!user) {
      window.dispatchEvent(new CustomEvent('open-auth-modal'));
      return;
    }
    window.dispatchEvent(new CustomEvent('playme-share-to-story', { detail: { track } }));
  };

  const handleShareToChat = (e: React.MouseEvent) => {
    e.stopPropagation();
    closeMenu();
    if (!user) {
      window.dispatchEvent(new CustomEvent('open-auth-modal'));
      return;
    }
    window.dispatchEvent(new CustomEvent('playme-share-to-chat', { detail: { track } }));
  };

  const handleCopyLink = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const link = track.youtubeId
      ? `https://www.youtube.com/watch?v=${track.youtubeId}`
      : track.url && !track.url.startsWith('blob:')
        ? track.url
        : `${window.location.origin}/?track=${encodeURIComponent(track.id)}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const inp = document.createElement('input');
      inp.value = link;
      document.body.appendChild(inp);
      inp.select();
      document.execCommand('copy');
      document.body.removeChild(inp);
    }
    setCopiedLink(true);
    setTimeout(() => {
      setCopiedLink(false);
      closeMenu();
    }, 900);
  };

  const handleViewArtist = (e: React.MouseEvent) => {
    e.stopPropagation();
    closeMenu();
    if (!track.artist) return;
    if (onViewArtist) {
      onViewArtist(track.artist);
    } else {
      window.dispatchEvent(
        new CustomEvent('playme-open-artist-drawer', { detail: { artistName: track.artist } })
      );
    }
  };

  const handleViewCredits = (e: React.MouseEvent) => {
    e.stopPropagation();
    closeMenu();
    if (onViewCredits) {
      onViewCredits();
    } else {
      window.dispatchEvent(new CustomEvent('playme-open-credits-modal', { detail: { track } }));
    }
  };

  const handleDownload = async (e: React.MouseEvent, format: 'mp3' | 'mp4') => {
    e.stopPropagation();
    if (!user) {
      if (
        confirm(
          'Downloads are only available to logged-in users. Please log in or sign up first! Would you like to log in now?'
        )
      ) {
        window.dispatchEvent(new CustomEvent('open-auth-modal'));
      }
      closeMenu();
      return;
    }

    if (!isSubscribed) {
      window.dispatchEvent(new CustomEvent('open-upgrade-modal'));
      closeMenu();
      return;
    }

    closeMenu();
    await downloadTrack(track, format);
  };

  const handleDeleteTrack = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const isYtSaved = !!track.isYoutube;
    const confirmMsg = isYtSaved
      ? `Remove "${track.title}" from your Offline & Local catalog?`
      : `Are you sure you want to delete "${track.title}" from your library?`;

    if (window.confirm(confirmMsg)) {
      try {
        await removeUserTrack(track.id);
      } catch (err) {
        console.error('Failed to delete track:', err);
      }
      closeMenu();
    }
  };

  const rowClass =
    'w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-white/85 hover:text-white hover:bg-white/10 flex items-center gap-3 transition-colors cursor-pointer';

  const dropdown = isOpen ? (
    <div
      ref={dropdownRef}
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        width: `${MENU_WIDTH}px`,
        maxHeight: `${coords.maxHeight}px`,
        zIndex: 9999,
      }}
      onClick={(e) => e.stopPropagation()}
      className="rounded-2xl bg-[#120d16]/96 backdrop-blur-lg border border-white/15 shadow-[0_18px_50px_rgba(0,0,0,0.85)] p-1.5 overflow-y-auto select-none custom-scroll"
    >
      {!showPlaylistsSubmenu ? (
        <div className="flex flex-col gap-0.5">
          {/* Group 1: Queue & Library */}
          <button type="button" onClick={handlePlayNext} className={rowClass}>
            <Play size={14} className="text-emerald-400 shrink-0" />
            <span>Play Next</span>
          </button>

          <button type="button" onClick={handleAddToQueue} className={rowClass}>
            <Plus size={14} className="text-[#00f2ff] shrink-0" />
            <span>Add to Queue</span>
          </button>

          <button type="button" onClick={handleToggleFavorite} className={rowClass}>
            <Heart
              size={14}
              className={isLiked ? 'fill-pink-500 text-pink-500 shrink-0' : 'text-pink-400 shrink-0'}
            />
            <span>{isLiked ? 'Remove from Liked' : 'Like Song'}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowPlaylistsSubmenu(true);
            }}
            className={`${rowClass} justify-between group`}
          >
            <div className="flex items-center gap-3">
              <Bookmark size={14} className="text-purple-400 shrink-0" />
              <span>Add to Playlist</span>
            </div>
            <ChevronRight size={13} className="text-white/40 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
          </button>

          {/* Group 2: Direct Social & Share */}
          <div className="border-t border-white/10 my-1 mx-2" />

          <button type="button" onClick={handleAddToStory} className={rowClass}>
            <Sparkles size={14} className="text-pink-400 shrink-0" />
            <span>Add to Story</span>
          </button>

          <button type="button" onClick={handleShareToChat} className={rowClass}>
            <Send size={14} className="text-purple-400 shrink-0" />
            <span>Share to Chat</span>
          </button>

          <button type="button" onClick={handleCopyLink} className={rowClass}>
            {copiedLink ? (
              <Check size={14} className="text-emerald-400 shrink-0" />
            ) : (
              <Link2 size={14} className="text-white/60 shrink-0" />
            )}
            <span className={copiedLink ? 'text-emerald-300' : ''}>
              {copiedLink ? 'Link Copied!' : 'Copy Link'}
            </span>
          </button>

          {/* Group 3: Artist & Credits */}
          {(track.artist || onViewCredits) && (
            <>
              <div className="border-t border-white/10 my-1 mx-2" />
              {track.artist && (
                <button type="button" onClick={handleViewArtist} className={rowClass}>
                  <UserCircle size={14} className="text-[#00f2ff] shrink-0" />
                  <span className="truncate">View Artist</span>
                </button>
              )}
              {onViewCredits && (
                <button type="button" onClick={handleViewCredits} className={rowClass}>
                  <FileText size={14} className="text-white/65 shrink-0" />
                  <span>Song Credits</span>
                </button>
              )}
            </>
          )}

          {/* Group 4: YouTube Captions (CC) + Downloads / Offline Management */}
          {track.isYoutube && (
            <>
              <div className="border-t border-white/10 my-1 mx-2" />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleYoutubeCaptions();
                }}
                className={`${rowClass} justify-between`}
              >
                <span className="flex items-center gap-3 min-w-0 truncate">
                  <Subtitles
                    size={14}
                    className={youtubeCaptionsEnabled ? 'text-[#00f2ff] shrink-0' : 'text-white/55 shrink-0'}
                  />
                  <span className="truncate">Captions (CC)</span>
                </span>
                <span
                  className={`text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0 ${
                    youtubeCaptionsEnabled
                      ? 'bg-[#00f2ff]/20 text-[#00f2ff] border-[#00f2ff]/40'
                      : 'bg-white/[0.06] text-white/45 border-white/12'
                  }`}
                >
                  {youtubeCaptionsEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </>
          )}

          {track.isYoutube && !track.isOffline && (
            <>
              <button
                type="button"
                disabled={isDownloading}
                onClick={(e) => handleDownload(e, 'mp3')}
                className={`${rowClass} disabled:opacity-50`}
              >
                <Download size={14} className={user ? 'text-[#00f2ff] shrink-0' : 'text-white/35 shrink-0'} />
                <span className="truncate">
                  {isDownloading ? `Downloading MP3 (${downloadProgress}%)` : 'Download Offline MP3'}
                </span>
              </button>

              <button
                type="button"
                disabled={isDownloading}
                onClick={(e) => handleDownload(e, 'mp4')}
                className={`${rowClass} disabled:opacity-50`}
              >
                <Download size={14} className={user ? 'text-pink-400 shrink-0' : 'text-white/35 shrink-0'} />
                <span className="truncate">
                  {isDownloading ? `Downloading MP4 (${downloadProgress}%)` : 'Download Offline MP4'}
                </span>
              </button>
            </>
          )}

          {track.isOffline && (
            <>
              <div className="border-t border-white/10 my-1 mx-2" />
              <button
                type="button"
                onClick={handleDeleteTrack}
                className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-red-400 hover:text-red-300 hover:bg-red-500/10 flex items-center gap-3 transition-colors cursor-pointer"
              >
                <Trash2 size={14} className="shrink-0" />
                <span>{track.isYoutube ? 'Remove Offline Cache' : 'Delete Upload'}</span>
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowPlaylistsSubmenu(false);
            }}
            className="w-full text-left px-3 py-2 rounded-xl text-[10px] font-bold text-pink-400 uppercase tracking-widest hover:bg-white/10 flex items-center gap-2 transition-colors cursor-pointer group"
          >
            <ChevronLeft size={13} className="group-hover:-translate-x-0.5 transition-transform" />
            <span>Back</span>
          </button>
          <div className="border-b border-white/10 my-1 mx-2" />

          {playlists.length === 0 ? (
            <div className="px-3 py-4 text-center text-[11px] text-white/50 italic bg-white/[0.03] rounded-xl mx-1">
              No playlists yet. Create one in Library or Discover.
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto pr-0.5 custom-scroll">
              {playlists.map((playlist) => {
                const isInPlaylist = playlist.trackIds.includes(track.id);
                return (
                  <button
                    type="button"
                    key={playlist.id}
                    onClick={(e) => handlePlaylistClick(e, playlist.id, isInPlaylist)}
                    className={`${rowClass} justify-between`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Music size={13} className="text-[#00f2ff] shrink-0 opacity-75" />
                      <span className="truncate">{playlist.name}</span>
                    </div>
                    {isInPlaylist && <Check size={14} className="text-emerald-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  ) : null;

  return (
    <div className={`relative inline-flex ${className}`} ref={triggerWrapRef}>
      <button
        type="button"
        onClick={handleToggle}
        className={`p-2 rounded-full active:scale-90 transition-all shrink-0 cursor-pointer ${
          isOpen
            ? 'text-white bg-white/15'
            : 'text-white/55 hover:text-white hover:bg-white/10'
        }`}
        aria-label="Song actions"
        aria-expanded={isOpen}
      >
        <MoreVertical size={16} />
      </button>

      {isOpen && typeof document !== 'undefined' ? createPortal(dropdown, document.body) : null}
    </div>
  );
};
