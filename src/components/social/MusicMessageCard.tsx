import React from 'react';
import { Music2, Play, Heart, Headphones, ListMusic, ExternalLink, Link2, Forward } from 'lucide-react';
import type { SharedTrack, SharedPlaylist, SharedMusicLink } from './SocialTypes';
import { useAudioPlayer } from '../AudioPlayerContext';
import {
  extractCoreSongTitle,
  cleanArtistName,
  isLabelChannel,
  extractArtistHintFromTitle,
} from '../../lib/trackDedupe';
import type { Track } from '../../types';

function formatDuration(secs: number) {
  if (!Number.isFinite(secs) || secs <= 0) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function toPlayableTrack(track: SharedTrack): Track {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album || 'Shared in Chat',
    duration: track.duration || 210,
    url: track.url || (track.youtubeId ? `https://www.youtube.com/watch?v=${track.youtubeId}` : ''),
    coverUrl: track.coverUrl || '',
    genre: 'Shared',
    isYoutube: track.isYoutube ?? !!track.youtubeId,
    youtubeId: track.youtubeId,
  };
}

interface MusicMessageCardProps {
  track: SharedTrack;
  isMine: boolean;
  onListenTogether?: (track: SharedTrack) => void;
  onForward?: () => void;
}

export const MusicMessageCard: React.FC<MusicMessageCardProps> = ({ track, isMine, onListenTogether, onForward }) => {
  const { playTrack, allTracks, toggleFavorite, isFavorite } = useAudioPlayer();

  const handlePlay = () => {
    const found = allTracks.find(
      (t) =>
        t.id === track.id ||
        (track.youtubeId && t.youtubeId === track.youtubeId) ||
        t.title.toLowerCase() === track.title.toLowerCase()
    );
    if (found) {
      playTrack(found);
    } else if (track.url || track.youtubeId) {
      playTrack(toPlayableTrack(track));
    }
  };

  const liked = isFavorite ? isFavorite(track.id) : false;
  const displayTitle = extractCoreSongTitle(track.title, track.artist) || track.title;
  const rawArtist = cleanArtistName(track.artist) || track.artist || '';
  const displayArtist =
    isLabelChannel(rawArtist) && extractArtistHintFromTitle(track.title)
      ? cleanArtistName(extractArtistHintFromTitle(track.title))
      : rawArtist;

  return (
    <div
      className={`rounded-2xl p-2.5 border transition-all duration-200 group w-[min(285px,76vw)] sm:w-[320px] flex items-center gap-3 backdrop-blur-md shadow-lg ${
        isMine
          ? 'bg-gradient-to-r from-pink-500/18 to-purple-600/18 border-pink-500/35 hover:border-pink-400/55'
          : 'bg-white/[0.06] border-white/12 hover:border-purple-400/45'
      }`}
    >
      {/* Square Cover Artwork */}
      <button
        type="button"
        onClick={handlePlay}
        className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-gradient-to-br from-pink-900/50 to-purple-900/50 border border-white/10 cursor-pointer"
        title={`Play ${displayTitle}`}
      >
        {track.coverUrl ? (
          <img
            src={track.coverUrl}
            alt={displayTitle}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Music2 size={22} className="text-white/30" />
          </div>
        )}
        <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
          <Play size={18} fill="white" className="text-white ml-0.5" />
        </div>
      </button>

      {/* Song Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className="text-[9px] font-bold uppercase tracking-wider text-pink-300 flex items-center gap-0.5">
            <Music2 size={9} /> Song
          </span>
          {track.duration > 0 && (
            <span className="text-[9px] font-mono text-white/40">
              · {formatDuration(track.duration)}
            </span>
          )}
        </div>
        <p className="text-white font-semibold text-[13px] leading-tight truncate">
          {displayTitle}
        </p>
        <p className="text-white/55 text-[11px] truncate mt-0.5">
          {displayArtist || 'Music'}
        </p>
      </div>

      {/* Compact Actions */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => toggleFavorite && toggleFavorite(track.id, toPlayableTrack(track))}
          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            liked
              ? 'text-pink-400 bg-pink-500/20'
              : 'text-white/45 hover:text-pink-400 hover:bg-white/10'
          }`}
          title={liked ? 'Remove from favorites' : 'Like song'}
        >
          <Heart size={13} fill={liked ? 'currentColor' : 'none'} />
        </button>

        {onForward && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onForward();
            }}
            className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-[#00f2ff] hover:bg-[#00f2ff]/15 transition-colors cursor-pointer"
            title="Forward song"
            aria-label="Forward song"
          >
            <Forward size={13} />
          </button>
        )}

        {onListenTogether && (
          <button
            type="button"
            onClick={() => onListenTogether(track)}
            className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-purple-300 hover:bg-purple-500/20 transition-colors cursor-pointer"
            title="Listen Together"
          >
            <Headphones size={13} />
          </button>
        )}

        <button
          type="button"
          onClick={handlePlay}
          className="w-9 h-9 rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 hover:brightness-110 active:scale-95 text-white flex items-center justify-center shadow-[0_0_16px_rgba(236,72,153,0.35)] transition-all cursor-pointer ml-0.5"
          title="Play"
        >
          <Play size={14} fill="white" className="ml-0.5" />
        </button>
      </div>
    </div>
  );
};

export const PlaylistMessageCard: React.FC<{
  playlist: SharedPlaylist;
  isMine: boolean;
}> = ({ playlist, isMine }) => {
  const { playTrack, allTracks } = useAudioPlayer();
  const previewCovers = playlist.tracks.map((t) => t.coverUrl).filter(Boolean).slice(0, 4);

  const handlePlayFirst = () => {
    const first = playlist.tracks[0];
    if (!first) return;
    const found = allTracks.find(
      (t) => t.id === first.id || (first.youtubeId && t.youtubeId === first.youtubeId)
    );
    playTrack(found || toPlayableTrack(first));
  };

  return (
    <div
      className={`rounded-2xl overflow-hidden border w-[260px] sm:w-[290px] ${
        isMine
          ? 'bg-gradient-to-br from-purple-500/15 to-pink-500/15 border-purple-500/35'
          : 'bg-white/[0.05] border-white/10'
      }`}
    >
      <div className="relative h-24 bg-gradient-to-br from-purple-900/50 to-pink-900/50 overflow-hidden grid grid-cols-2 grid-rows-2">
        {previewCovers.length > 0 ? (
          previewCovers.map((url, idx) => (
            <img key={idx} src={url} alt="" className="w-full h-full object-cover" />
          ))
        ) : (
          <div className="col-span-2 row-span-2 flex items-center justify-center">
            <ListMusic size={34} className="text-white/25" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
        <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md rounded-full px-2 py-0.5 flex items-center gap-1 border border-purple-400/30">
          <ListMusic size={10} className="text-purple-300" />
          <span className="text-[9px] text-purple-200 font-bold uppercase tracking-wider">Playlist</span>
        </div>
        <span className="absolute bottom-2 right-2 text-[10px] text-white/85 bg-black/60 px-1.5 py-0.5 rounded-md font-medium">
          {playlist.trackCount} {playlist.trackCount === 1 ? 'song' : 'songs'}
        </span>
      </div>

      <div className="p-3">
        <p className="text-white font-bold text-[13px] truncate">{playlist.name}</p>
        {playlist.description && (
          <p className="text-white/45 text-[11px] truncate mt-0.5">{playlist.description}</p>
        )}
        {playlist.tracks.length > 0 && (
          <div className="mt-2 space-y-1 border-t border-white/5 pt-2">
            {playlist.tracks.slice(0, 3).map((t, i) => (
              <div key={`${t.id}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-white/75 truncate">{i + 1}. {t.title}</span>
                <span className="text-white/35 truncate max-w-[90px]">{t.artist}</span>
              </div>
            ))}
          </div>
        )}
        <button
          onClick={handlePlayFirst}
          disabled={playlist.tracks.length === 0}
          className="mt-3 w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 hover:from-purple-500 hover:to-pink-400 disabled:opacity-40 text-white text-[11px] font-bold transition-all"
        >
          <Play size={12} fill="white" />
          Play Playlist
        </button>
      </div>
    </div>
  );
};

export const MusicLinkMessageCard: React.FC<{
  link: SharedMusicLink;
  isMine: boolean;
}> = ({ link, isMine }) => {
  const { playTrack } = useAudioPlayer();

  const handlePlay = () => {
    if (link.youtubeId) {
      playTrack({
        id: `yt-${link.youtubeId}`,
        title: link.title,
        artist: link.artist,
        album: 'Shared Music Link',
        duration: 210,
        url: link.url,
        coverUrl: link.coverUrl || `https://i.ytimg.com/vi/${link.youtubeId}/hqdefault.jpg`,
        genre: 'Shared',
        isYoutube: true,
        youtubeId: link.youtubeId,
      });
    } else {
      window.open(link.url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      className={`rounded-2xl overflow-hidden border w-[260px] sm:w-[290px] ${
        isMine
          ? 'bg-pink-500/10 border-pink-500/25'
          : 'bg-white/[0.05] border-white/10'
      }`}
    >
      {link.coverUrl && (
        <div className="relative h-28 bg-black/30 overflow-hidden">
          <img src={link.coverUrl} alt={link.title} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
          <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md rounded-full px-2 py-0.5 flex items-center gap-1 border border-white/15">
            <Link2 size={10} className="text-pink-400" />
            <span className="text-[9px] text-white/85 font-bold uppercase tracking-wider">{link.platform}</span>
          </div>
        </div>
      )}
      <div className="p-3">
        <p className="text-white font-semibold text-[13px] truncate">{link.title}</p>
        <p className="text-white/45 text-[11px] truncate">{link.artist || link.domain}</p>
        <div className="flex gap-2 mt-2.5">
          {link.youtubeId && (
            <button
              onClick={handlePlay}
              className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[11px] font-bold"
            >
              <Play size={11} fill="white" />
              Play in App
            </button>
          )}
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`${link.youtubeId ? 'px-2.5' : 'flex-1'} flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white/80 text-[11px] font-semibold transition-colors`}
          >
            <ExternalLink size={12} />
            {!link.youtubeId && 'Open Link'}
          </a>
        </div>
      </div>
    </div>
  );
};
