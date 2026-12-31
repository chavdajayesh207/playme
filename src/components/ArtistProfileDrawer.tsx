import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ChevronDown, ChevronUp, Disc3, Loader2, Music2, Play, Sparkles, UserPlus, Users, X } from 'lucide-react';
import { useAudioPlayer } from './AudioPlayerContext';
import { searchYoutubeMusic } from '../lib/youtube';

interface ArtistProfileData {
  name: string;
  canonicalName: string;
  bio: string | null;
  photoUrl: string | null;
  listeners: number;
  playcount: number;
  followerCount: number;
  isFollowing: boolean;
  tags: string[];
  topTracks: Array<{ title: string; playcount: number; listeners: number; coverUrl: string }>;
  topAlbums: Array<{ name: string; playcount: number; coverUrl: string }>;
  similarArtists: Array<{ name: string; photoUrl: string }>;
}

interface ArtistProfileDrawerProps {
  artistName: string | null;
  onClose: () => void;
  onSelectArtist: (name: string) => void;
  onFollowChanged?: (artistName: string, isFollowing: boolean, followerCount: number) => void;
}

function fmtCount(n?: number) {
  if (!n || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const ArtistProfileDrawer: React.FC<ArtistProfileDrawerProps> = ({
  artistName,
  onClose,
  onSelectArtist,
  onFollowChanged,
}) => {
  const { playTrack } = useAudioPlayer();
  const [data, setData] = useState<ArtistProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [playingTitle, setPlayingTitle] = useState<string | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!artistName) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [artistName, onClose]);

  useEffect(() => {
    if (!artistName) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBioExpanded(false);
    scrollRef.current?.scrollTo({ top: 0 });
    const token = localStorage.getItem('playme_auth_token');
    fetch(`/api/artist/profile?name=${encodeURIComponent(artistName)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) setError(d.error);
        else setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || 'Failed to load artist');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [artistName]);

  const handleToggleFollow = async () => {
    if (!data) return;
    const token = localStorage.getItem('playme_auth_token');
    if (!token) {
      window.dispatchEvent(new Event('open-auth-modal'));
      return;
    }
    setFollowBusy(true);
    try {
      const res = await fetch('/api/artist/follow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ artistName: data.name }),
      });
      const out = await res.json();
      if (res.ok) {
        setData((prev) =>
          prev ? { ...prev, isFollowing: out.isFollowing, followerCount: out.followerCount } : prev
        );
        onFollowChanged?.(data.name, out.isFollowing, out.followerCount);
      }
    } finally {
      setFollowBusy(false);
    }
  };

  const handlePlayTopTrack = async (title: string) => {
    if (!data) return;
    setPlayingTitle(title);
    try {
      const res = await searchYoutubeMusic(`${data.canonicalName} ${title} audio`, undefined, undefined, 3);
      if (res[0]) {
        playTrack(res[0], res);
      }
    } finally {
      setPlayingTitle(null);
    }
  };

  const handlePlayFirst = () => {
    if (!data) return;
    if (data.topTracks[0]) {
      handlePlayTopTrack(data.topTracks[0].title);
    } else if (data.topAlbums[0]) {
      handlePlayTopTrack(data.topAlbums[0].name);
    } else {
      handlePlayTopTrack('top hits');
    }
  };

  const canCollapseBio = Boolean(data?.bio && data.bio.length > 220);

  return (
    <AnimatePresence>
      {artistName && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[145] bg-black/75 backdrop-blur-md flex justify-end"
        >
          <motion.aside
            ref={scrollRef}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg h-full bg-[#0a0811] border-l border-white/10 shadow-2xl overflow-y-auto relative"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close artist profile"
              className="fixed right-4 z-30 w-9 h-9 rounded-full bg-black/65 hover:bg-white/20 backdrop-blur-md border border-white/15 text-white flex items-center justify-center shadow-lg transition-colors cursor-pointer"
              style={{ top: 'max(1rem, env(safe-area-inset-top))' }}
            >
              <X size={18} />
            </button>

            {loading ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-white/50">
                <Loader2 className="w-7 h-7 animate-spin text-pink-400" />
                <p className="text-xs">Loading artist profile...</p>
              </div>
            ) : error ? (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center text-white/60">
                <p className="text-sm">{error}</p>
              </div>
            ) : data ? (
              <div className="pb-16">
                {/* Hero banner — portrait-friendly framing + smooth dark fade */}
                <div className="relative pt-24 pb-5 px-5 sm:px-6 overflow-hidden">
                  {data.photoUrl && (
                    <>
                      <img
                        src={data.photoUrl}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover object-top scale-105 opacity-45 blur-[1px]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0a0811] via-[#0a0811]/72 to-[#0a0811]/30" />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#0a0811]/65 via-transparent to-[#0a0811]/35" />
                    </>
                  )}

                  <div className="relative z-10 flex items-end gap-4">
                    <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-2xl overflow-hidden border border-white/20 bg-black/60 shrink-0 shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
                      {data.photoUrl ? (
                        <img src={data.photoUrl} alt={data.name} className="w-full h-full object-cover object-top" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-pink-500/40 to-purple-600/40 text-white text-2xl font-black">
                          {data.name[0]}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 pb-0.5">
                      <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-pink-400 font-bold">Artist</p>
                      <h2 className="text-2xl sm:text-[26px] font-black text-white leading-tight truncate mt-0.5">
                        {data.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-white/65 mt-1.5">
                        {data.listeners > 0 && (
                          <span className="font-medium text-white/75">{fmtCount(data.listeners)} fans</span>
                        )}
                        {data.listeners > 0 && <span className="text-white/25">•</span>}
                        <span className="flex items-center gap-1">
                          <Users size={11} className="text-pink-400" />
                          {data.followerCount} PlayMe {data.followerCount === 1 ? 'follower' : 'followers'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Balanced Action Bar: Follow + Play + Tags */}
                  <div className="relative z-10 flex items-center gap-2.5 mt-5">
                    <button
                      type="button"
                      onClick={handleToggleFollow}
                      disabled={followBusy}
                      className={`flex-1 sm:flex-none sm:min-w-[140px] h-10 px-5 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 ${
                        data.isFollowing
                          ? 'bg-white/10 border border-white/20 text-white hover:bg-white/15'
                          : 'bg-gradient-to-r from-pink-500 to-purple-600 text-white hover:brightness-110 shadow-[0_6px_22px_rgba(236,72,153,0.35)]'
                      }`}
                    >
                      {data.isFollowing ? <Check size={14} /> : <UserPlus size={14} />}
                      {data.isFollowing ? 'Following' : 'Follow'}
                    </button>
                    <button
                      type="button"
                      onClick={handlePlayFirst}
                      disabled={playingTitle !== null}
                      className="flex-1 sm:flex-none sm:min-w-[120px] h-10 px-5 rounded-full bg-white text-black hover:bg-white/90 active:scale-[0.98] text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg transition-all cursor-pointer disabled:opacity-60"
                    >
                      {playingTitle !== null ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Play size={14} fill="currentColor" />
                      )}
                      Play
                    </button>
                  </div>

                  {data.tags.length > 0 && (
                    <div className="relative z-10 flex flex-wrap gap-1.5 mt-3.5">
                      {data.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] text-white/65 uppercase tracking-wider font-medium"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="px-5 sm:px-6 space-y-6 mt-1">
                  {/* Collapsible Biography card — keeps Top Tracks & Albums right in view */}
                  {data.bio && (
                    <section className="rounded-2xl bg-white/[0.035] border border-white/[0.08] p-4">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/45 font-bold">
                          About
                        </h3>
                        {canCollapseBio && (
                          <button
                            type="button"
                            onClick={() => setBioExpanded((v) => !v)}
                            className="text-[11px] font-semibold text-[#00f2ff] hover:text-cyan-200 flex items-center gap-0.5 transition-colors cursor-pointer"
                          >
                            {bioExpanded ? (
                              <>Show less <ChevronUp size={13} /></>
                            ) : (
                              <>Read more <ChevronDown size={13} /></>
                            )}
                          </button>
                        )}
                      </div>
                      <p
                        className={`text-[13px] text-white/75 leading-relaxed whitespace-pre-line ${
                          !bioExpanded && canCollapseBio ? 'line-clamp-3' : ''
                        }`}
                      >
                        {data.bio}
                      </p>
                    </section>
                  )}

                  {/* Top Tracks */}
                  {data.topTracks.length > 0 && (
                    <section>
                      <h3 className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/45 font-bold mb-3 flex items-center gap-1.5">
                        <Music2 size={12} className="text-pink-400" /> Top Tracks
                      </h3>
                      <div className="space-y-1.5">
                        {data.topTracks.map((t, i) => (
                          <button
                            key={`${t.title}-${i}`}
                            type="button"
                            onClick={() => handlePlayTopTrack(t.title)}
                            className="w-full flex items-center gap-3 p-2 pr-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-left transition-colors cursor-pointer group"
                          >
                            <span className="text-[11px] text-white/35 w-5 text-center font-mono shrink-0">
                              {i + 1}
                            </span>
                            {t.coverUrl ? (
                              <img
                                src={t.coverUrl}
                                alt=""
                                className="w-10 h-10 rounded-lg object-cover shrink-0 bg-black/40"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-white/[0.05] flex items-center justify-center shrink-0">
                                <Music2 size={14} className="text-white/30" />
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="text-[13px] font-semibold text-white truncate group-hover:text-pink-200 transition-colors">
                                {t.title}
                              </p>
                              {t.playcount > 0 && (
                                <p className="text-[10.5px] text-white/45 mt-0.5">{fmtCount(t.playcount)} rank</p>
                              )}
                            </div>
                            <div className="w-8 h-8 rounded-full bg-white/[0.05] group-hover:bg-pink-500/20 flex items-center justify-center shrink-0 transition-colors">
                              {playingTitle === t.title ? (
                                <Loader2 size={14} className="text-pink-400 animate-spin" />
                              ) : (
                                <Play size={13} className="text-pink-400 fill-current ml-0.5" />
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Top Albums */}
                  {data.topAlbums.length > 0 && (
                    <section>
                      <h3 className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/45 font-bold mb-3 flex items-center gap-1.5">
                        <Disc3 size={12} className="text-purple-400" /> Albums & Singles
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {data.topAlbums.slice(0, 6).map((al) => (
                          <button
                            key={al.name}
                            type="button"
                            onClick={() => handlePlayTopTrack(al.name)}
                            className="bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] hover:border-purple-400/30 rounded-2xl p-2 text-left transition-all cursor-pointer group"
                          >
                            <div className="relative aspect-square rounded-xl overflow-hidden bg-black/40 mb-2">
                              {al.coverUrl ? (
                                <img
                                  src={al.coverUrl}
                                  alt={al.name}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <Disc3 className="text-white/20" size={28} />
                                </div>
                              )}
                              <div className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/75 border border-white/15 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                <Play size={12} className="text-white fill-current ml-0.5" />
                              </div>
                            </div>
                            <p className="text-[12px] font-semibold text-white truncate px-0.5">{al.name}</p>
                            {al.playcount > 0 && (
                              <p className="text-[10px] text-white/40 px-0.5 mt-0.5">{fmtCount(al.playcount)} fans</p>
                            )}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Similar Artists */}
                  {data.similarArtists.length > 0 && (
                    <section>
                      <h3 className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/45 font-bold mb-3 flex items-center gap-1.5">
                        <Sparkles size={12} className="text-[#00f2ff]" /> Similar Artists
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {data.similarArtists.map((sa) => (
                          <button
                            key={sa.name}
                            type="button"
                            onClick={() => onSelectArtist(sa.name)}
                            className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-pink-500/15 border border-white/[0.08] hover:border-pink-500/35 text-left transition-colors cursor-pointer min-w-0"
                          >
                            <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 bg-gradient-to-br from-pink-500/30 to-purple-600/30 flex items-center justify-center text-[11px] font-bold text-white">
                              {sa.photoUrl ? (
                                <img src={sa.photoUrl} alt="" className="w-full h-full object-cover object-top" />
                              ) : (
                                sa.name[0]?.toUpperCase()
                              )}
                            </div>
                            <span className="text-[12px] font-medium text-white/85 truncate">{sa.name}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            ) : null}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
