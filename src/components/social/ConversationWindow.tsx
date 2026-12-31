import React, { useRef, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Forward,
  Headphones,
  Image as ImageIcon,
  Info,
  Link2,
  ListMusic,
  Loader2,
  LogOut,
  MessageCircle,
  MoreVertical,
  Music2,
  Pencil,
  Phone,
  Pin,
  Play,
  Reply,
  Search,
  Send,
  Share2,
  Trash2,
  UserMinus,
  UserPlus,
  Video,
  VolumeX,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { Chat, Message, SharedTrack, SharedPlaylist, SocialUser } from './SocialTypes';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';
import { ForwardMessageModal } from './ForwardMessageModal';
import { useSocial, withAuthToken } from './SocialContext';
import { useAudioPlayer } from '../AudioPlayerContext';
import { searchYoutubeMusic } from '../../lib/youtube';
import type { Track } from '../../types';

// ─── Curated Chat Wallpapers ──────────────────────────────────────────────────
interface WallpaperPreset {
  id: string;
  label: string;
  style: React.CSSProperties;
  preview: string;
}

const CHAT_WALLPAPERS: WallpaperPreset[] = [
  {
    id: 'default',
    label: 'Default Glow',
    style: {
      background:
        'radial-gradient(circle at 18% 18%, rgba(236,72,153,0.06), transparent 42%), radial-gradient(circle at 82% 76%, rgba(168,85,247,0.07), transparent 45%)',
    },
    preview: 'linear-gradient(135deg, #13101e 0%, #1d1229 50%, #10131f 100%)',
  },
  {
    id: 'neon_dusk',
    label: 'Neon Dusk',
    style: {
      background:
        'radial-gradient(circle at 15% 10%, rgba(236,72,153,0.22), transparent 45%), radial-gradient(circle at 85% 90%, rgba(99,102,241,0.26), transparent 50%), #0a0914',
    },
    preview: 'linear-gradient(135deg, #3b1031 0%, #19123a 55%, #0c0c1b 100%)',
  },
  {
    id: 'cyber_cyan',
    label: 'Cyber Cyan',
    style: {
      background:
        'radial-gradient(circle at 80% 18%, rgba(0,242,255,0.18), transparent 42%), radial-gradient(circle at 20% 85%, rgba(56,189,248,0.14), transparent 45%), #071018',
    },
    preview: 'linear-gradient(135deg, #07222c 0%, #091522 55%, #071018 100%)',
  },
  {
    id: 'midnight_velvet',
    label: 'Midnight Velvet',
    style: {
      background:
        'radial-gradient(circle at 50% 0%, rgba(168,85,247,0.22), transparent 52%), radial-gradient(circle at 10% 90%, rgba(217,70,239,0.12), transparent 48%), #090612',
    },
    preview: 'linear-gradient(135deg, #271042 0%, #120821 55%, #090612 100%)',
  },
  {
    id: 'aurora_glow',
    label: 'Aurora Glow',
    style: {
      background:
        'radial-gradient(circle at 20% 20%, rgba(16,185,129,0.18), transparent 42%), radial-gradient(circle at 75% 45%, rgba(0,242,255,0.12), transparent 45%), radial-gradient(circle at 50% 95%, rgba(139,92,246,0.18), transparent 50%), #060e12',
    },
    preview: 'linear-gradient(135deg, #092c24 0%, #0c2231 50%, #1e1237 100%)',
  },
  {
    id: 'obsidian_stars',
    label: 'Obsidian Stars',
    style: {
      backgroundColor: '#090910',
      backgroundImage:
        'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), radial-gradient(rgba(236,72,153,0.09) 1px, transparent 1px)',
      backgroundSize: '36px 36px, 54px 54px',
      backgroundPosition: '0 0, 18px 24px',
    },
    preview: 'radial-gradient(#ffffff25 1px, #0a0a12 1px) 0 0 / 12px 12px',
  },
  {
    id: 'sunset_pulse',
    label: 'Sunset Pulse',
    style: {
      background:
        'radial-gradient(circle at 82% 88%, rgba(249,115,22,0.18), transparent 46%), radial-gradient(circle at 18% 12%, rgba(244,63,94,0.2), transparent 48%), #110a0f',
    },
    preview: 'linear-gradient(135deg, #3c1220 0%, #26121b 55%, #341a0d 100%)',
  },
];

function getWallpaperStyle(wallpaper?: string): React.CSSProperties {
  if (!wallpaper || wallpaper === 'default') return CHAT_WALLPAPERS[0].style;
  if (wallpaper.startsWith('http://') || wallpaper.startsWith('https://') || wallpaper.startsWith('data:image/')) {
    return {
      backgroundImage: `linear-gradient(rgba(7,9,18,0.62), rgba(7,9,18,0.72)), url("${wallpaper}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  const preset = CHAT_WALLPAPERS.find((w) => w.id === wallpaper);
  return preset ? preset.style : CHAT_WALLPAPERS[0].style;
}

function isChatCurrentlyMuted(chat: Chat): boolean {
  if (chat.isMuted) return true;
  if (chat.mutedUntil && new Date(chat.mutedUntil).getTime() > Date.now()) return true;
  return false;
}

function formatAutoDeleteLabel(sec?: number): string {
  if (!sec || sec <= 0) return 'Off';
  if (sec === 86400) return '24h';
  if (sec === 604800) return '7d';
  if (sec === 2592000) return '30d';
  return `${Math.round(sec / 3600)}h`;
}

function dispatchStartCall(toUser: SocialUser, chatId: string, mode: 'audio' | 'video') {
  window.dispatchEvent(new CustomEvent('playme-start-call', { detail: { toUser, chatId, mode } }));
}

// ─── Share Music / Playlist / Link Modal ──────────────────────────────────────
const MusicPickerModal: React.FC<{
  onPickTrack: (track: SharedTrack) => void;
  onPickPlaylist: (playlist: SharedPlaylist) => void;
  onPickLink: (url: string) => Promise<void>;
  onClose: () => void;
}> = ({ onPickTrack, onPickPlaylist, onPickLink, onClose }) => {
  const { allTracks, playlists } = useAudioPlayer();
  const [tab, setTab] = useState<'songs' | 'playlists' | 'link'>('songs');
  const [q, setQ] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkErr, setLinkErr] = useState<string | null>(null);

  // Live YouTube Music search fallback when local / playlist results are missing or few
  const [ytResults, setYtResults] = useState<Track[]>([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytSearchedQuery, setYtSearchedQuery] = useState('');

  // Combine saved tracks + unique tracks referenced by user playlists
  const localPool = React.useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of allTracks) {
      map.set(t.id, t);
    }
    for (const pl of playlists) {
      for (const tid of pl.trackIds || []) {
        const found = allTracks.find((t) => t.id === tid);
        if (found) map.set(found.id, found);
      }
    }
    return Array.from(map.values());
  }, [allTracks, playlists]);

  const queryClean = q.trim();
  const filteredTracks = localPool
    .filter(
      (t) =>
        !queryClean ||
        t.title.toLowerCase().includes(queryClean.toLowerCase()) ||
        t.artist.toLowerCase().includes(queryClean.toLowerCase())
    )
    .slice(0, 40);

  const runYoutubeSearch = async (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setYtLoading(true);
    setYtError(null);
    try {
      const results = await searchYoutubeMusic(`${clean} audio`, undefined, undefined, 12);
      setYtResults(results);
      setYtSearchedQuery(clean);
    } catch (e: any) {
      setYtResults([]);
      setYtError(e.message || 'YouTube search failed');
    } finally {
      setYtLoading(false);
    }
  };

  useEffect(() => {
    if (tab !== 'songs') return;
    if (queryClean.length < 2) {
      setYtResults([]);
      setYtError(null);
      setYtSearchedQuery('');
      setYtLoading(false);
      return;
    }

    // Auto-search YouTube Music when not found locally or very few local matches
    if (filteredTracks.length < 5) {
      const timer = setTimeout(() => {
        runYoutubeSearch(queryClean);
      }, 420);
      return () => clearTimeout(timer);
    } else {
      setYtResults([]);
      setYtSearchedQuery('');
    }
  }, [queryClean, tab, filteredTracks.length]);

  const dedupedYtResults = ytResults.filter(
    (yt) => !filteredTracks.some((lt) => (yt.youtubeId && lt.youtubeId === yt.youtubeId) || lt.id === yt.id)
  );

  const renderTrackRow = (track: Track, isYoutubeResult = false) => (
    <button
      key={`${isYoutubeResult ? 'yt-' : 'loc-'}${track.id}`}
      onClick={() => {
        onPickTrack({
          id: track.id,
          title: track.title,
          artist: track.artist,
          album: track.album,
          coverUrl: track.coverUrl || (track.youtubeId ? `https://i.ytimg.com/vi/${track.youtubeId}/hqdefault.jpg` : ''),
          duration: track.duration || 0,
          url: track.url || (track.youtubeId ? `https://www.youtube.com/watch?v=${track.youtubeId}` : ''),
          youtubeId: track.youtubeId,
          isYoutube: track.isYoutube ?? isYoutubeResult,
        });
        onClose();
      }}
      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-white/[0.06] transition-colors text-left"
    >
      <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 bg-white/10">
        {(track.coverUrl || track.youtubeId) && (
          <img
            src={track.coverUrl || `https://i.ytimg.com/vi/${track.youtubeId}/hqdefault.jpg`}
            alt=""
            className="w-full h-full object-cover"
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="text-white text-[13px] font-medium truncate">{track.title}</p>
          {isYoutubeResult && (
            <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-pink-500/20 text-pink-300 border border-pink-500/25 shrink-0">
              YT Music
            </span>
          )}
        </div>
        <p className="text-white/40 text-[11px] truncate">{track.artist}</p>
      </div>
      <Send size={13} className="text-pink-400/70 shrink-0" />
    </button>
  );

  const handleLinkSend = async () => {
    if (!linkUrl.trim()) return;
    setLinkBusy(true);
    setLinkErr(null);
    try {
      await onPickLink(linkUrl.trim());
      onClose();
    } catch (e: any) {
      setLinkErr(e.message || 'Could not load link preview');
    } finally {
      setLinkBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      className="absolute bottom-20 left-2 right-2 sm:left-4 sm:right-4 z-30 bg-[#121626] border border-pink-500/25 rounded-2xl shadow-2xl overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-1.5">
          {([
            { id: 'songs', label: 'Songs', icon: Music2 },
            { id: 'playlists', label: 'Playlists', icon: ListMusic },
            { id: 'link', label: 'Music Link', icon: Link2 },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                tab === id
                  ? 'bg-gradient-to-r from-pink-500/25 to-purple-600/25 text-pink-300 border border-pink-500/30'
                  : 'text-white/45 hover:text-white'
              }`}
            >
              <Icon size={12} />
              {label}
            </button>
          ))}
        </div>
        <button onClick={onClose} className="text-white/40 hover:text-white">
          <X size={16} />
        </button>
      </div>

      {tab === 'songs' && (
        <>
          <div className="px-3 py-2 flex items-center gap-2">
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && queryClean.length >= 2) {
                  e.preventDefault();
                  runYoutubeSearch(queryClean);
                }
              }}
              placeholder="Search local songs or YouTube Music..."
              className="flex-1 bg-white/[0.06] border border-white/10 focus:border-pink-500/40 rounded-xl px-3 py-2 text-white text-[13px] placeholder-white/30 outline-none"
              autoFocus
            />
            {ytLoading && <Loader2 size={16} className="text-pink-400 animate-spin shrink-0" />}
          </div>

          <div className="overflow-y-auto max-h-64 px-2 pb-2 custom-scrollbar space-y-1">
            {filteredTracks.length > 0 && (
              <div>
                {queryClean && (
                  <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-white/35">
                    Saved & Library ({filteredTracks.length})
                  </p>
                )}
                {filteredTracks.map((track) => renderTrackRow(track, false))}
              </div>
            )}

            {ytLoading && (
              <div className="flex items-center justify-center gap-2 py-4 text-white/45 text-[12px]">
                <Loader2 size={14} className="text-pink-400 animate-spin" />
                Searching YouTube Music for "{queryClean}"...
              </div>
            )}

            {!ytLoading && ytError && (
              <p className="text-center text-red-300/80 text-[11px] py-3 px-3">{ytError}</p>
            )}

            {!ytLoading && dedupedYtResults.length > 0 && (
              <div className={filteredTracks.length > 0 ? 'pt-2 mt-1 border-t border-white/[0.07]' : ''}>
                <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-pink-400/85">
                  YouTube Music ({dedupedYtResults.length})
                </p>
                {dedupedYtResults.map((track) => renderTrackRow(track, true))}
              </div>
            )}

            {!ytLoading && filteredTracks.length >= 5 && queryClean.length >= 2 && ytSearchedQuery !== queryClean && (
              <button
                onClick={() => runYoutubeSearch(queryClean)}
                className="w-full py-2 mt-1 rounded-xl bg-white/[0.04] hover:bg-pink-500/15 border border-white/10 hover:border-pink-500/30 text-pink-300 text-[11px] font-semibold transition-colors"
              >
                Search YouTube Music for "{queryClean}"
              </button>
            )}

            {!ytLoading && !ytError && filteredTracks.length === 0 && dedupedYtResults.length === 0 && (
              <p className="text-center text-white/35 text-[12px] py-6">
                {queryClean ? `No songs found for "${queryClean}"` : 'Type a song name to search PlayMe & YouTube Music'}
              </p>
            )}
          </div>
        </>
      )}

      {tab === 'playlists' && (
        <div className="overflow-y-auto max-h-64 p-2 custom-scrollbar space-y-1">
          {playlists.length === 0 ? (
            <p className="text-center text-white/35 text-[12px] py-8">You haven't created any playlists yet.</p>
          ) : (
            playlists.map((pl) => {
              const tracks: SharedTrack[] = (pl.trackIds || [])
                .map((tid) => pl.tracks?.find((t) => t.id === tid) || allTracks.find((t) => t.id === tid))
                .filter(Boolean)
                .map((t: any) => ({
                  id: t.id,
                  title: t.title,
                  artist: t.artist,
                  album: t.album,
                  coverUrl: t.coverUrl || '',
                  duration: t.duration || 0,
                  url: t.url,
                  youtubeId: t.youtubeId,
                  isYoutube: t.isYoutube,
                }));
              return (
                <button
                  key={pl.id}
                  onClick={() => {
                    onPickPlaylist({
                      id: pl.id,
                      name: pl.name,
                      description: pl.description,
                      coverUrl: tracks[0]?.coverUrl,
                      trackCount: tracks.length,
                      tracks: tracks.slice(0, 20),
                    });
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] text-left transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500/30 to-pink-500/30 border border-purple-400/25 flex items-center justify-center overflow-hidden shrink-0">
                    {tracks[0]?.coverUrl ? (
                      <img src={tracks[0].coverUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <ListMusic size={16} className="text-purple-300" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-[13px] font-semibold truncate">{pl.name}</p>
                    <p className="text-white/40 text-[11px]">{tracks.length} songs</p>
                  </div>
                  <Send size={13} className="text-purple-300 shrink-0" />
                </button>
              );
            })
          )}
        </div>
      )}

      {tab === 'link' && (
        <div className="p-4 space-y-2.5">
          <p className="text-white/45 text-[11px]">Paste a YouTube, Spotify, or direct music link to share with rich artwork preview.</p>
          <div className="flex gap-2">
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=... or https://open.spotify.com/..."
              className="flex-1 bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2 text-white text-[12px] placeholder-white/30 outline-none"
              autoFocus
            />
            <button
              onClick={handleLinkSend}
              disabled={linkBusy || !linkUrl.trim()}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 disabled:opacity-40 text-white text-[12px] font-bold flex items-center gap-1.5"
            >
              {linkBusy ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
              Share
            </button>
          </div>
          {linkErr && <p className="text-red-300 text-[11px]">{linkErr}</p>}
        </div>
      )}
    </motion.div>
  );
};

// ─── Upgraded Telegram-Style Contact Profile & Chat Info Panel ────────────────
const ChatInfoPanel: React.FC<{
  chat: Chat;
  onClose: () => void;
  onOpenSearch?: () => void;
  onOpenImage?: (url: string, name: string) => void;
  onListenTogether?: (track: SharedTrack) => void;
  onNotice?: (msg: string) => void;
}> = ({ chat, onClose, onOpenSearch, onOpenImage, onListenTogether, onNotice }) => {
  const {
    me,
    chats,
    contacts,
    contactNicknames,
    getDisplayName,
    addGroupMembers,
    leaveGroup,
    togglePinChat,
    updateChatSettings,
    removeFriend,
    blockUser,
    setContactNickname,
    reportUser,
    shareContactToChat,
  } = useSocial();

  const [infoTab, setInfoTab] = useState<'media' | 'files' | 'links' | 'music'>('media');
  const [addingMembers, setAddingMembers] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [menuSub, setMenuSub] = useState<'root' | 'autodelete'>('root');
  const [showEditName, setShowEditName] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [showShareContact, setShowShareContact] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or unwanted messages');
  const [busyAction, setBusyAction] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showProfileMenu) return;
    const onDocDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
        setMenuSub('root');
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [showProfileMenu]);

  const other =
    chat.type === 'dm'
      ? chat.members.find((m) => m.id !== me?.id) || chat.members[0] || null
      : null;
  const customNick = other ? contactNicknames[other.id]?.trim() : '';
  const name = chat.type === 'group' ? chat.name || 'Group' : getDisplayName(other);
  const nameInitial = (name.trim()[0] || '?').toUpperCase();
  const avatarColor = other?.avatarColor || 'from-purple-500 to-pink-500';
  const muted = isChatCurrentlyMuted(chat);

  const mediaVisuals = chat.messages.filter(
    (m) => !m.deleted && m.attachment && (m.type === 'image' || m.type === 'video')
  );
  const sharedFiles = chat.messages.filter(
    (m) => !m.deleted && m.attachment && (m.type === 'document' || m.type === 'audio' || m.type === 'voice')
  );
  const sharedLinks = chat.messages.filter((m) => !m.deleted && m.type === 'music_link');
  const sharedMusic = chat.messages.filter((m) => !m.deleted && (m.type === 'music' || m.type === 'playlist'));
  const addableFriends = contacts.filter((c) => !chat.members.some((m) => m.id === c.id));

  const formatLastSeen = (iso?: string) => {
    if (!iso) return 'offline';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return 'offline';
      return `last seen ${d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
    } catch {
      return 'offline';
    }
  };

  const handleCopy = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      onNotice?.(`${label} copied`);
    } catch {
      onNotice?.('Copy failed');
    }
  };

  const handleToggleMuteQuick = async () => {
    if (muted) {
      await updateChatSettings(chat.id, { muted: false, mutedUntil: null, muteSound: false });
      onNotice?.('Unmuted');
    } else {
      await updateChatSettings(chat.id, { muted: true, mutedUntil: null });
      onNotice?.('Muted');
    }
  };

  return (
    <div className="flex flex-col h-full w-full min-w-0 overflow-hidden bg-[#0b0e18] relative">
      {/* Top Floating Controls (kept outside overflow-hidden hero so 3-dot menu never clips) */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between z-40">
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto w-9 h-9 rounded-full bg-black/50 hover:bg-black/70 border border-white/15 text-white flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
          aria-label="Close profile"
        >
          <ArrowLeft size={18} />
        </button>

        {chat.type === 'dm' && other && (
          <div className="pointer-events-auto relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => {
                setShowProfileMenu((v) => !v);
                setMenuSub('root');
              }}
              className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/70 border border-white/15 text-white flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
              aria-label="Contact options"
            >
              <MoreVertical size={18} />
            </button>

            <AnimatePresence>
              {showProfileMenu && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: -6 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 mt-2 w-56 rounded-2xl bg-[#131726]/98 border border-white/15 shadow-[0_18px_50px_rgba(0,0,0,0.88)] backdrop-blur-2xl overflow-hidden py-1.5 z-50"
                >
                  {menuSub === 'root' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setMenuSub('autodelete')}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        <Clock size={16} className="text-[#00f2ff]" />
                        <span className="flex-1 text-left">Auto-Delete</span>
                        <span className="text-[11px] text-white/40 mr-0.5">{formatAutoDeleteLabel(chat.autoDeleteSec)}</span>
                        <ChevronRight size={14} className="text-white/40" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          setShowShareContact(true);
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        <Share2 size={16} className="text-pink-300" />
                        <span>Share contact</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          setNicknameDraft(customNick || other.displayName || '');
                          setShowEditName(true);
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        <Pencil size={16} className="text-purple-300" />
                        <span>Edit Contact</span>
                      </button>
                      <div className="my-1 border-t border-white/[0.07]" />
                      <button
                        type="button"
                        onClick={async () => {
                          setShowProfileMenu(false);
                          if (!window.confirm(`Block ${name}? They will no longer be able to message you.`)) return;
                          await blockUser(other.id);
                          onNotice?.('User blocked');
                          onClose();
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-amber-300 hover:bg-amber-500/10 transition-colors cursor-pointer"
                      >
                        <Ban size={16} />
                        <span>Block user</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setShowProfileMenu(false);
                          if (!window.confirm(`Remove ${name} from your contacts?`)) return;
                          await removeFriend(other.id);
                          onNotice?.('Contact removed');
                          onClose();
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/80 hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        <UserMinus size={16} />
                        <span>Delete Contact</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          setShowReportModal(true);
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-red-400 hover:bg-red-500/12 transition-colors cursor-pointer"
                      >
                        <AlertCircle size={16} />
                        <span>Report</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setMenuSub('root')}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-[12px] font-bold text-white/65 hover:text-white hover:bg-white/[0.06] border-b border-white/[0.07] cursor-pointer"
                      >
                        <ChevronLeft size={15} />
                        Back
                      </button>
                      {[
                        { label: 'Off', sec: 0 },
                        { label: '24 hours', sec: 86400 },
                        { label: '7 days', sec: 604800 },
                        { label: '30 days', sec: 2592000 },
                      ].map((opt) => {
                        const active = (chat.autoDeleteSec || 0) === opt.sec;
                        return (
                          <button
                            key={opt.sec}
                            type="button"
                            onClick={async () => {
                              await updateChatSettings(chat.id, { autoDeleteSec: opt.sec });
                              onNotice?.(opt.sec ? `Auto-delete set to ${opt.label}` : 'Auto-delete off');
                              setShowProfileMenu(false);
                              setMenuSub('root');
                            }}
                            className="w-full flex items-center justify-between px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] cursor-pointer"
                          >
                            <span>{opt.label}</span>
                            {active && <Check size={15} className="text-[#00f2ff]" />}
                          </button>
                        );
                      })}
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {/* Hero Photo Header */}
        <div className="relative h-64 w-full shrink-0 overflow-hidden bg-gradient-to-br from-[#1b142d] via-[#101424] to-[#0b0e18]">
          {other?.avatarUrl ? (
            <button
              type="button"
              onClick={() => onOpenImage?.(other.avatarUrl!, name)}
              className="w-full h-full block cursor-zoom-in"
              title="View full photo"
            >
              <img src={other.avatarUrl} alt={name} className="w-full h-full object-cover object-top" />
            </button>
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${avatarColor} opacity-80 flex items-center justify-center text-white text-6xl font-black`}>
              {chat.type === 'group' ? '🎵' : nameInitial}
            </div>
          )}

          {/* Scrim for crisp white text */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0e18] via-[#0b0e18]/35 to-black/35" />

          {/* Hero Name & Status */}
          <div className="absolute bottom-3 left-4 right-4 z-10 pointer-events-none">
            <h3 className="text-white font-bold text-[20px] leading-tight truncate drop-shadow">{name}</h3>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              {chat.type === 'group' ? (
                <span className="text-white/65 text-[12px]">{chat.members.length + 1} members</span>
              ) : (
                <span className={`text-[12px] font-medium ${other?.isOnline ? 'text-emerald-400' : 'text-white/60'}`}>
                  {other?.isOnline ? 'online' : formatLastSeen(other?.lastSeen)}
                </span>
              )}
              {customNick && other?.displayName && customNick !== other.displayName && (
                <span className="text-[10.5px] text-white/45">({other.displayName})</span>
              )}
              {chat.autoDeleteSec ? (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#00f2ff]/15 border border-[#00f2ff]/30 text-[#00f2ff] text-[9.5px] font-bold">
                  <Clock size={9} /> {formatAutoDeleteLabel(chat.autoDeleteSec)}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* 4 Quick Actions Row */}
        <div className="px-3 pt-3 pb-2 grid grid-cols-4 gap-1.5">
          {chat.type === 'dm' && other ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.07] text-white/85 hover:text-white text-[10.5px] font-semibold transition-colors cursor-pointer"
              >
                <MessageCircle size={17} />
                Message
              </button>
              <button
                type="button"
                onClick={handleToggleMuteQuick}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl border text-[10.5px] font-semibold transition-colors cursor-pointer ${
                  muted
                    ? 'bg-pink-500/20 border-pink-500/35 text-pink-300'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.07] text-white/85 hover:text-white'
                }`}
              >
                {muted ? <Bell size={17} /> : <BellOff size={17} />}
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={() => dispatchStartCall(other, chat.id, 'audio')}
                className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-emerald-500/20 border border-white/[0.07] hover:border-emerald-400/35 text-white/85 hover:text-emerald-300 text-[10.5px] font-semibold transition-colors cursor-pointer"
              >
                <Phone size={17} />
                Call
              </button>
              <button
                type="button"
                onClick={() => dispatchStartCall(other, chat.id, 'video')}
                className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-[#00f2ff]/18 border border-white/[0.07] hover:border-[#00f2ff]/35 text-white/85 hover:text-[#00f2ff] text-[10.5px] font-semibold transition-colors cursor-pointer"
              >
                <Video size={17} />
                Video
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.07] text-white/85 text-[10.5px] font-semibold cursor-pointer"
              >
                <MessageCircle size={17} />
                Chat
              </button>
              <button
                type="button"
                onClick={handleToggleMuteQuick}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl border text-[10.5px] font-semibold cursor-pointer ${
                  muted ? 'bg-pink-500/20 border-pink-500/35 text-pink-300' : 'bg-white/[0.06] border-white/[0.07] text-white/85'
                }`}
              >
                {muted ? <Bell size={17} /> : <BellOff size={17} />}
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={() => togglePinChat(chat.id, !chat.isPinned)}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl border text-[10.5px] font-semibold cursor-pointer ${
                  chat.isPinned ? 'bg-purple-500/20 border-purple-500/35 text-purple-300' : 'bg-white/[0.06] border-white/[0.07] text-white/85'
                }`}
              >
                <Pin size={17} />
                {chat.isPinned ? 'Pinned' : 'Pin'}
              </button>
              <button
                type="button"
                onClick={() => { onClose(); onOpenSearch?.(); }}
                className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.07] text-white/85 text-[10.5px] font-semibold cursor-pointer"
              >
                <Search size={17} />
                Search
              </button>
            </>
          )}
        </div>

        {/* Contact Info Card (Phone / @Username / Bio) */}
        {chat.type === 'dm' && other && (other.phoneNumber || other.username || other.bio) && (
          <div className="mx-3 my-2 rounded-2xl bg-white/[0.04] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
            {other.phoneNumber && (
              <button
                type="button"
                onClick={() => handleCopy(other.phoneNumber!, 'Phone')}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <div>
                  <p className="text-white text-[13.5px] font-medium">{other.phoneNumber}</p>
                  <p className="text-white/40 text-[10.5px]">Mobile</p>
                </div>
                <Copy size={13} className="text-white/30" />
              </button>
            )}
            {other.username && (
              <button
                type="button"
                onClick={() => handleCopy(`@${other.username}`, 'Username')}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <div>
                  <p className="text-[#00f2ff] text-[13.5px] font-medium">@{other.username}</p>
                  <p className="text-white/40 text-[10.5px]">Username</p>
                </div>
                <Copy size={13} className="text-white/30" />
              </button>
            )}
            {other.bio && (
              <div className="px-3.5 py-2.5">
                <p className="text-white/85 text-[12.5px] leading-relaxed">{other.bio}</p>
                <p className="text-white/40 text-[10.5px] mt-0.5">Bio</p>
              </div>
            )}
          </div>
        )}

        {/* Group Members Card */}
        {chat.type === 'group' && (
          <div className="mx-3 my-2 rounded-2xl bg-white/[0.04] border border-white/[0.07] p-3">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-white/50 text-[10.5px] font-bold uppercase tracking-widest">
                Members ({chat.members.length + 1})
              </h4>
              {addableFriends.length > 0 && (
                <button
                  onClick={() => setAddingMembers((v) => !v)}
                  className="text-pink-400 hover:text-pink-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus size={12} /> Add
                </button>
              )}
            </div>

            {addingMembers && (
              <div className="mb-2 space-y-1 p-2 rounded-xl bg-black/30 border border-white/10">
                {addableFriends.map((f) => (
                  <button
                    key={f.id}
                    onClick={async () => { await addGroupMembers(chat.id, [f.id]); setAddingMembers(false); }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/10 text-white text-[12px] text-left cursor-pointer"
                  >
                    <span className="flex-1 truncate">{getDisplayName(f)}</span>
                    <UserPlus size={12} className="text-pink-400" />
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
              {me && (
                <div className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-full bg-gradient-to-br ${me.avatarColor} flex items-center justify-center text-white text-[11px] font-bold shrink-0`}>
                    {me.displayName[0]}
                  </div>
                  <span className="text-white text-[12px] truncate flex-1">{me.displayName} (You)</span>
                  <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                </div>
              )}
              {chat.members.map((m) => (
                <div key={m.id} className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-full bg-gradient-to-br ${m.avatarColor} flex items-center justify-center text-white text-[11px] font-bold shrink-0 overflow-hidden`}>
                    {m.avatarUrl ? <img src={m.avatarUrl} alt="" className="w-full h-full object-cover" /> : getDisplayName(m)[0]}
                  </div>
                  <span className="text-white/85 text-[12px] truncate flex-1">{getDisplayName(m)}</span>
                  {m.isOnline && <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />}
                </div>
              ))}
            </div>

            <button
              onClick={() => leaveGroup(chat.id)}
              className="mt-3 w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 text-[12px] font-semibold transition-colors cursor-pointer"
            >
              <LogOut size={13} /> Leave Group
            </button>
          </div>
        )}

        {/* Shared Tabs: Media | Files | Links | Music */}
        <div className="sticky top-0 z-10 bg-[#0b0e18]/95 backdrop-blur-md flex items-center gap-1 px-3 py-2 border-b border-white/[0.06]">
          {([
            { id: 'media', label: 'Media', count: mediaVisuals.length },
            { id: 'files', label: 'Files', count: sharedFiles.length },
            { id: 'links', label: 'Links', count: sharedLinks.length },
            { id: 'music', label: 'Music', count: sharedMusic.length },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setInfoTab(t.id)}
              className={`flex-1 py-1.5 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                infoTab === t.id
                  ? 'bg-gradient-to-r from-[#00f2ff]/20 to-purple-500/25 text-white border border-[#00f2ff]/35'
                  : 'text-white/45 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="p-2 pb-6">
          {infoTab === 'media' && (
            mediaVisuals.length === 0 ? (
              <div className="py-10 text-center text-white/35 text-[12px] flex flex-col items-center gap-2">
                <ImageIcon size={24} className="opacity-40" />
                <span>No photos or videos shared yet</span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1">
                {mediaVisuals.slice().reverse().map((msg) => {
                  const mediaUrl = withAuthToken(msg.attachment!.url);
                  if (msg.type === 'video') {
                    return (
                      <a
                        key={msg.id}
                        href={withAuthToken(msg.attachment!.downloadUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="relative aspect-square rounded-lg overflow-hidden bg-black/60 border border-white/5 flex items-center justify-center group"
                      >
                        <video src={mediaUrl} className="w-full h-full object-cover opacity-80 group-hover:opacity-100" muted />
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center">
                            <Play size={14} className="ml-0.5" />
                          </span>
                        </div>
                      </a>
                    );
                  }
                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => onOpenImage?.(mediaUrl, msg.attachment!.originalName || 'Photo')}
                      className="aspect-square rounded-lg overflow-hidden bg-black/40 border border-white/5 cursor-zoom-in group"
                    >
                      <img
                        src={mediaUrl}
                        alt={msg.attachment!.originalName || ''}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    </button>
                  );
                })}
              </div>
            )
          )}

          {infoTab === 'files' && (
            <div className="space-y-1.5 px-1">
              {sharedFiles.length === 0 ? (
                <p className="text-white/35 text-[12px] text-center py-8">No files or voice notes shared yet</p>
              ) : (
                sharedFiles.slice().reverse().map((msg) => (
                  <a
                    key={msg.id}
                    href={withAuthToken(msg.attachment!.downloadUrl)}
                    download={msg.attachment!.originalName}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors"
                  >
                    <div className="w-9 h-9 rounded-lg bg-purple-500/20 flex items-center justify-center shrink-0">
                      <FileText size={15} className="text-purple-300" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-white/90 text-[12px] font-medium truncate">{msg.attachment!.originalName}</p>
                      <p className="text-white/40 text-[10px] capitalize">{msg.type}</p>
                    </div>
                    <Download size={14} className="text-white/40 shrink-0" />
                  </a>
                ))
              )}
            </div>
          )}

          {infoTab === 'links' && (
            <div className="space-y-1.5 px-1">
              {sharedLinks.length === 0 ? (
                <p className="text-white/35 text-[12px] text-center py-8">No links shared yet</p>
              ) : (
                sharedLinks.slice().reverse().map((msg) => (
                  <a
                    key={msg.id}
                    href={msg.musicLink?.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#00f2ff]/15 overflow-hidden flex items-center justify-center shrink-0">
                      {msg.musicLink?.coverUrl ? (
                        <img src={msg.musicLink.coverUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Link2 size={15} className="text-[#00f2ff]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-white text-[12px] font-medium truncate">{msg.musicLink?.title || 'Link'}</p>
                      <p className="text-white/40 text-[10px] truncate">{msg.musicLink?.domain || msg.musicLink?.url}</p>
                    </div>
                    <ExternalLink size={13} className="text-white/35 shrink-0" />
                  </a>
                ))
              )}
            </div>
          )}

          {infoTab === 'music' && (
            <div className="space-y-1.5 px-1">
              {sharedMusic.length === 0 ? (
                <p className="text-white/35 text-[12px] text-center py-8">No songs or playlists shared yet</p>
              ) : (
                sharedMusic.slice().reverse().map((msg) => {
                  const title = msg.track?.title || msg.playlist?.name || 'Music';
                  const sub = msg.track?.artist || (msg.playlist ? `${msg.playlist.trackCount} songs` : '');
                  const cover = msg.track?.coverUrl || msg.playlist?.coverUrl || '';
                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => msg.track && onListenTogether?.(msg.track)}
                      className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-pink-500/10 border border-white/[0.06] transition-colors text-left cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-pink-500/20 shrink-0 flex items-center justify-center">
                        {cover ? <img src={cover} alt="" className="w-full h-full object-cover" /> : <Music2 size={14} className="text-pink-400" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-white text-[12px] font-medium truncate">{title}</p>
                        <p className="text-white/40 text-[10px] truncate">{sub}</p>
                      </div>
                      {msg.track && <Play size={13} className="text-pink-400 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Edit Contact Nickname Modal */}
      <AnimatePresence>
        {showEditName && other && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowEditName(false)}
            className="absolute inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.94 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.94 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full bg-[#131726] border border-white/15 rounded-2xl p-4 space-y-3 shadow-2xl"
            >
              <h4 className="text-white font-bold text-[14px]">Edit Contact Name</h4>
              <p className="text-white/45 text-[11px]">Only visible to you. Leave blank to reset to original name.</p>
              <input
                type="text"
                value={nicknameDraft}
                onChange={(e) => setNicknameDraft(e.target.value)}
                placeholder={other.displayName}
                className="w-full bg-white/[0.06] border border-white/15 focus:border-[#00f2ff]/50 rounded-xl px-3 py-2 text-white text-[13px] outline-none"
                autoFocus
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowEditName(false)}
                  className="px-3 py-1.5 rounded-xl text-white/60 hover:text-white text-[12px] font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    try {
                      await setContactNickname(other.id, nicknameDraft.trim());
                      onNotice?.('Contact name saved');
                      setShowEditName(false);
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                  className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[12px] font-bold cursor-pointer disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Share Contact Picker Modal */}
      <AnimatePresence>
        {showShareContact && other && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowShareContact(false)}
            className="absolute inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.94 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.94 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full bg-[#131726] border border-white/15 rounded-2xl p-4 space-y-2.5 shadow-2xl max-h-[80%] flex flex-col"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-white font-bold text-[14px]">Share Contact</h4>
                <button type="button" onClick={() => setShowShareContact(false)} className="text-white/40 hover:text-white cursor-pointer">
                  <X size={16} />
                </button>
              </div>
              <div className="overflow-y-auto space-y-1 custom-scrollbar">
                {chats.map((targetChat) => {
                  const tOther = targetChat.type === 'dm' ? targetChat.members.find((m) => m.id !== me?.id) || targetChat.members[0] : null;
                  const tName = targetChat.type === 'group' ? targetChat.name || 'Group' : getDisplayName(tOther);
                  return (
                    <button
                      key={targetChat.id}
                      type="button"
                      onClick={async () => {
                        await shareContactToChat(targetChat.id, other);
                        onNotice?.(`Shared contact to ${tName}`);
                        setShowShareContact(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/[0.08] text-left transition-colors cursor-pointer"
                    >
                      <div className={`w-8 h-8 rounded-full bg-gradient-to-br ${tOther?.avatarColor || 'from-purple-500 to-pink-500'} flex items-center justify-center text-white text-xs font-bold shrink-0 overflow-hidden`}>
                        {tOther?.avatarUrl ? <img src={tOther.avatarUrl} alt="" className="w-full h-full object-cover" /> : tName[0]?.toUpperCase()}
                      </div>
                      <span className="text-white/90 text-[12.5px] font-medium truncate flex-1">{tName}</span>
                      <Send size={13} className="text-[#00f2ff]" />
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Report User Modal */}
      <AnimatePresence>
        {showReportModal && other && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowReportModal(false)}
            className="absolute inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.94 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.94 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full bg-[#131726] border border-white/15 rounded-2xl p-4 space-y-3 shadow-2xl"
            >
              <h4 className="text-white font-bold text-[14px]">Report {name}</h4>
              <div className="space-y-1.5">
                {['Spam or unwanted messages', 'Harassment or abuse', 'Impersonation', 'Other'].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReportReason(r)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-[12px] border transition-colors cursor-pointer ${
                      reportReason === r
                        ? 'bg-red-500/15 border-red-400/40 text-red-200'
                        : 'bg-white/[0.04] border-white/[0.07] text-white/70 hover:text-white'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="px-3 py-1.5 rounded-xl text-white/60 hover:text-white text-[12px] font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    try {
                      await reportUser(other.id, chat.id, reportReason);
                      onNotice?.('Report submitted');
                      setShowReportModal(false);
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                  className="px-4 py-1.5 rounded-xl bg-red-500 hover:bg-red-400 text-white text-[12px] font-bold cursor-pointer disabled:opacity-50"
                >
                  Submit Report
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ─── Main Conversation Window (Telegram-Style + Voice/Video Calls) ────────────
interface ConversationWindowProps {
  chat: Chat;
  onBack?: () => void;
  onListenTogether?: (track: SharedTrack) => void;
  showInfoPanel: boolean;
  onToggleInfo: () => void;
}

export const ConversationWindow: React.FC<ConversationWindowProps> = ({
  chat,
  onBack,
  onListenTogether,
  showInfoPanel,
  onToggleInfo,
}) => {
  const {
    me,
    addReaction,
    deleteMessagesBulk,
    forwardMessages,
    markAsRead,
    loadOlderMessages,
    searchChatMessages,
    sendMessage,
    sendMusicMessage,
    sendPlaylistMessage,
    sendMusicLinkMessage,
    fetchMusicLinkPreview,
    updateChatSettings,
    clearChatHistory,
    deleteChat,
    getDisplayName,
    getUserById,
    typingUsers,
    startRoom,
  } = useSocial();
  const { currentTrack } = useAudioPlayer();

  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchMatches, setSearchMatches] = useState<Message[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(chat.messages.length >= 50);
  const [lightboxImg, setLightboxImg] = useState<{ url: string; name: string } | null>(null);
  const [headerAvatarFailed, setHeaderAvatarFailed] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(() => new Set());
  const [forwardModalMsgIds, setForwardModalMsgIds] = useState<string[] | null>(null);
  const [deleteModalMsgIds, setDeleteModalMsgIds] = useState<string[] | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [headerMenuSub, setHeaderMenuSub] = useState<'root' | 'mute'>('root');
  const [showWallpaperModal, setShowWallpaperModal] = useState(false);
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState('');
  const [showClearModal, setShowClearModal] = useState(false);
  const [showDeleteChatModal, setShowDeleteChatModal] = useState(false);
  const [headerActionBusy, setHeaderActionBusy] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  const showNotice = (msg: string) => {
    setActionNotice(msg);
    window.setTimeout(() => {
      setActionNotice((cur) => (cur === msg ? null : cur));
    }, 2000);
  };

  const clearSelection = () => setSelectedMsgIds(new Set());

  const enterSelectMode = (messageId: string) => {
    setSelectedMsgIds(new Set([messageId]));
  };

  const toggleSelectMessage = (messageId: string) => {
    setSelectedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  };

  const isSelectionMode = selectedMsgIds.size > 0;
  const selectedMessages = React.useMemo(
    () => chat.messages.filter((m) => selectedMsgIds.has(m.id)),
    [chat.messages, selectedMsgIds]
  );
  const singleSelectedMsg = selectedMessages.length === 1 ? selectedMessages[0] : null;
  const forwardableSelectedIds = selectedMessages.filter((m) => !m.deleted).map((m) => m.id);

  const deleteTargetMessages = React.useMemo(
    () => (deleteModalMsgIds ? chat.messages.filter((m) => deleteModalMsgIds.includes(m.id)) : []),
    [chat.messages, deleteModalMsgIds]
  );
  const canDeleteForEveryone =
    deleteTargetMessages.length > 0 &&
    Boolean(me) &&
    deleteTargetMessages.every((m) => m.senderId === me!.id && !m.deleted);

  const handleCopyMessage = async (msg: Message) => {
    const textToCopy = msg.text || msg.track?.title || msg.musicLink?.url || msg.playlist?.name || '';
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      showNotice('Copied');
    } catch {
      showNotice('Copy failed');
    }
    clearSelection();
  };

  const handleConfirmDelete = async (scope: 'me' | 'everyone') => {
    if (!deleteModalMsgIds || deleteModalMsgIds.length === 0 || deletingBusy) return;
    setDeletingBusy(true);
    try {
      await deleteMessagesBulk(chat.id, deleteModalMsgIds, scope);
      showNotice(scope === 'everyone' ? 'Deleted for everyone' : 'Deleted for you');
    } catch {
      showNotice('Could not delete');
    } finally {
      setDeletingBusy(false);
      setDeleteModalMsgIds(null);
      clearSelection();
    }
  };

  const bottomRef = useRef<HTMLDivElement>(null);
  const infoPanelRef = useRef<HTMLDivElement>(null);

  // Reset selection & menus on chat switch
  useEffect(() => {
    setSelectedMsgIds(new Set());
    setForwardModalMsgIds(null);
    setDeleteModalMsgIds(null);
    setShowHeaderMenu(false);
    setHeaderMenuSub('root');
    setHeaderAvatarFailed(false);
  }, [chat.id]);

  // Close header 3-dot menu on outside click / Escape
  useEffect(() => {
    if (!showHeaderMenu) return;
    const onDown = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setShowHeaderMenu(false);
        setHeaderMenuSub('root');
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowHeaderMenu(false);
        setHeaderMenuSub('root');
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showHeaderMenu]);

  // Escape key exits selection mode when no modal is open
  useEffect(() => {
    if (!isSelectionMode || forwardModalMsgIds || deleteModalMsgIds) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSelection();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isSelectionMode, forwardModalMsgIds, deleteModalMsgIds]);

  // Close Details panel when clicking anywhere outside it (or pressing Escape)
  useEffect(() => {
    if (!showInfoPanel) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (infoPanelRef.current?.contains(target)) return;
      if (target.closest('[data-details-toggle]')) return;
      onToggleInfo();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggleInfo();
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showInfoPanel, onToggleInfo]);
  const other =
    chat.type === 'dm'
      ? chat.members.find((m) => m.id !== me?.id) || chat.members[0] || null
      : null;
  const name = chat.type === 'group' ? chat.name || 'Group' : getDisplayName(other);
  const chatMuted = isChatCurrentlyMuted(chat);
  const typers = typingUsers[chat.id] || [];

  useEffect(() => {
    markAsRead(chat.id);
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.id, chat.messages.length, markAsRead]);

  useEffect(() => {
    if (!showSearch || !searchQ.trim()) {
      setSearchMatches([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await searchChatMessages(chat.id, searchQ);
        setSearchMatches(res);
      } catch {
        setSearchMatches([]);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [showSearch, searchQ, chat.id, searchChatMessages]);

  const handleLoadOlder = async () => {
    setLoadingOlder(true);
    try {
      const more = await loadOlderMessages(chat.id);
      setHasMoreHistory(more);
    } finally {
      setLoadingOlder(false);
    }
  };

  const handlePickLink = async (url: string) => {
    const preview = await fetchMusicLinkPreview(url);
    await sendMusicLinkMessage(chat.id, preview);
  };

  const groupedMessages = chat.messages.map((msg, i) => {
    const prev = chat.messages[i - 1];
    const next = chat.messages[i + 1];
    const samePrevSender = prev && prev.senderId === msg.senderId && prev.type !== 'system';
    const sameNextSender = next && next.senderId === msg.senderId && next.type !== 'system';
    const msgTime = new Date(msg.createdAt).getTime();
    const nextTime = next ? new Date(next.createdAt).getTime() : 0;
    const isSameDayNext =
      next && new Date(msg.createdAt).toDateString() === new Date(next.createdAt).toDateString();
    const isCloseNext = sameNextSender && isSameDayNext && Math.abs(nextTime - msgTime) < 5 * 60 * 1000;
    const showAvatar = !isCloseNext;
    const showMeta = !isCloseNext;
    const showName = chat.type === 'group' && !samePrevSender && msg.senderId !== me?.id;
    return { msg, showAvatar, showName, showMeta };
  });

  return (
    <div className="flex h-full relative">
      <div className="flex flex-col flex-1 min-w-0">
        {/* Header — swaps cleanly to Telegram-style selection bar when messages are selected */}
        {isSelectionMode ? (
          <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-purple-500/30 bg-[#120d1f]/95 backdrop-blur-md shrink-0 z-20">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={clearSelection}
                className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/15 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Cancel selection"
                aria-label="Cancel selection"
              >
                <X size={18} />
              </button>
              <div className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-pink-500/20 to-purple-500/25 border border-purple-400/30 text-white text-[13px] font-bold truncate">
                {selectedMsgIds.size} Selected
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {forwardableSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setForwardModalMsgIds(forwardableSelectedIds)}
                  className="h-9 px-3 rounded-full bg-white/[0.07] hover:bg-[#00f2ff]/20 border border-white/10 hover:border-[#00f2ff]/40 text-white/90 hover:text-[#00f2ff] flex items-center gap-1.5 text-[12px] font-semibold transition-colors cursor-pointer"
                  title="Forward selected"
                  aria-label="Forward selected"
                >
                  <Forward size={16} />
                  <span className="hidden sm:inline">Forward</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDeleteModalMsgIds(Array.from(selectedMsgIds))}
                className="h-9 px-3 rounded-full bg-white/[0.07] hover:bg-red-500/20 border border-white/10 hover:border-red-400/40 text-white/90 hover:text-red-300 flex items-center gap-1.5 text-[12px] font-semibold transition-colors cursor-pointer"
                title="Delete selected"
                aria-label="Delete selected"
              >
                <Trash2 size={16} />
                <span className="hidden sm:inline">Delete</span>
              </button>
            </div>
          </div>
        ) : (
        <div className="relative z-40 flex items-center gap-3 px-3 sm:px-4 py-3 border-b border-white/[0.06] bg-black/25 backdrop-blur-sm shrink-0">
          {onBack && (
            <button onClick={onBack} className="p-1.5 rounded-xl hover:bg-white/10 text-white/60 hover:text-white transition-colors md:hidden">
              <ArrowLeft size={18} />
            </button>
          )}

          <button
            type="button"
            data-details-toggle="true"
            onClick={onToggleInfo}
            title="View profile & chat details"
            className="flex items-center gap-3 flex-1 min-w-0 text-left rounded-xl p-1 -m-1 hover:bg-white/[0.06] transition-colors cursor-pointer group"
          >
            <div className="relative shrink-0">
              <div className={`w-9 h-9 rounded-full bg-gradient-to-br ${other?.avatarColor || 'from-purple-500 to-pink-500'} flex items-center justify-center text-white font-bold text-sm overflow-hidden border border-white/10 group-hover:border-pink-400/50 transition-colors`}>
                {other?.avatarUrl && !headerAvatarFailed ? (
                  <img src={other.avatarUrl} alt={name} onError={() => setHeaderAvatarFailed(true)} className="w-full h-full object-cover" />
                ) : chat.type === 'group' ? '🎵' : name[0]?.toUpperCase()}
              </div>
              {other?.isOnline && <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-400 rounded-full border-2 border-[#0d111c]" />}
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-white font-semibold text-[14px] truncate group-hover:text-pink-200 transition-colors">{name}</p>
              <p className="text-[11px] truncate">
                {typers.length > 0 ? (
                  <span className="text-pink-400 animate-pulse">
                    {typers.length === 1 ? `${typers[0].displayName} is typing...` : `${typers.length} typing...`}
                  </span>
                ) : other?.currentlyPlaying ? (
                  <span className="text-pink-400">🎵 Listening to {other.currentlyPlaying.title}</span>
                ) : chat.type === 'group' ? (
                  <span className="text-white/40">{chat.members.length + 1} members</span>
                ) : other?.isOnline ? (
                  <span className="text-emerald-400">online</span>
                ) : (
                  <span className="text-white/35">
                    {other?.lastSeen ? `last seen ${new Date(other.lastSeen).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'offline'}
                  </span>
                )}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {chat.type === 'group' && (
              <button
                type="button"
                onClick={() => {
                  const seedTrack: SharedTrack = currentTrack
                    ? {
                        id: currentTrack.id,
                        title: currentTrack.title,
                        artist: currentTrack.artist,
                        album: currentTrack.album,
                        coverUrl: currentTrack.coverUrl || (currentTrack.youtubeId ? `https://i.ytimg.com/vi/${currentTrack.youtubeId}/hqdefault.jpg` : ''),
                        duration: currentTrack.duration || 210,
                        url: currentTrack.url || (currentTrack.youtubeId ? `https://www.youtube.com/watch?v=${currentTrack.youtubeId}` : ''),
                        youtubeId: currentTrack.youtubeId,
                        isYoutube: currentTrack.isYoutube,
                      }
                    : { id: '', title: '', artist: '', coverUrl: '', duration: 0 };
                  startRoom(seedTrack.title ? seedTrack : ({} as SharedTrack), {
                    name: `${chat.name || 'Group'} Room`,
                    chatId: chat.id,
                  });
                }}
                className="p-2 rounded-xl hover:bg-pink-500/15 text-white/60 hover:text-pink-300 transition-colors cursor-pointer"
                title="Start Group Listening Room"
                aria-label="Start Group Listening Room"
              >
                <Headphones size={17} />
              </button>
            )}
            {chat.type === 'dm' && other && (
              <button
                type="button"
                onClick={() => dispatchStartCall(other, chat.id, 'audio')}
                className="p-2 rounded-xl hover:bg-emerald-500/15 text-white/60 hover:text-emerald-300 transition-colors cursor-pointer"
                title="Voice Call"
                aria-label="Voice Call"
              >
                <Phone size={17} />
              </button>
            )}

            <div className="relative" ref={headerMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu((v) => !v);
                  setHeaderMenuSub('root');
                }}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${showHeaderMenu ? 'bg-pink-500/20 text-pink-300' : 'hover:bg-white/10 text-white/60 hover:text-white'}`}
                title="More options"
                aria-label="More options"
              >
                <MoreVertical size={17} />
              </button>

              <AnimatePresence>
                {showHeaderMenu && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: -6 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-56 rounded-2xl bg-[#131726]/98 border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.85)] backdrop-blur-2xl overflow-hidden py-1.5 z-[60]"
                  >
                    {headerMenuSub === 'root' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setHeaderMenuSub('mute')}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          {chatMuted ? <BellOff size={16} className="text-pink-300" /> : <Bell size={16} className="text-white/75" />}
                          <span className="flex-1 text-left">{chatMuted ? 'Muted' : 'Mute'}</span>
                          <ChevronRight size={14} className="text-white/40" />
                        </button>

                        {chat.type === 'dm' && other && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowHeaderMenu(false);
                              dispatchStartCall(other, chat.id, 'video');
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                          >
                            <Video size={16} className="text-[#00f2ff]" />
                            <span>Video Call</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setShowHeaderMenu(false);
                            const seedTrack = currentTrack
                              ? {
                                  id: currentTrack.id,
                                  title: currentTrack.title,
                                  artist: currentTrack.artist,
                                  album: currentTrack.album,
                                  coverUrl: currentTrack.coverUrl || (currentTrack.youtubeId ? `https://i.ytimg.com/vi/${currentTrack.youtubeId}/hqdefault.jpg` : ''),
                                  duration: currentTrack.duration || 210,
                                  url: currentTrack.url || (currentTrack.youtubeId ? `https://www.youtube.com/watch?v=${currentTrack.youtubeId}` : ''),
                                  youtubeId: currentTrack.youtubeId,
                                  isYoutube: currentTrack.isYoutube,
                                }
                              : undefined;
                            startRoom((seedTrack || {}) as SharedTrack, {
                              name: chat.type === 'group' ? `${chat.name || 'Group'} Room` : undefined,
                              chatId: chat.id,
                            });
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <Headphones size={16} className="text-pink-400" />
                          <span>Listen Together</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowHeaderMenu(false);
                            setShowSearch((v) => !v);
                            setSearchQ('');
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <Search size={16} className="text-purple-300" />
                          <span>Search</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowHeaderMenu(false);
                            setCustomWallpaperUrl(
                              chat.wallpaper && chat.wallpaper.startsWith('http') ? chat.wallpaper : ''
                            );
                            setShowWallpaperModal(true);
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <ImageIcon size={16} className="text-pink-300" />
                          <span>Change Wallpaper</span>
                        </button>

                        <button
                          type="button"
                          data-details-toggle="true"
                          onClick={() => {
                            setShowHeaderMenu(false);
                            if (!showInfoPanel) onToggleInfo();
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <Info size={16} className="text-white/65" />
                          <span>Chat Info</span>
                        </button>

                        <div className="my-1 border-t border-white/[0.07]" />

                        <button
                          type="button"
                          onClick={() => {
                            setShowHeaderMenu(false);
                            setShowClearModal(true);
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-amber-300 hover:bg-amber-500/10 transition-colors cursor-pointer"
                        >
                          <Clock size={16} />
                          <span>Clear History</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowHeaderMenu(false);
                            setShowDeleteChatModal(true);
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-red-400 hover:bg-red-500/12 transition-colors cursor-pointer"
                        >
                          <Trash2 size={16} />
                          <span>Delete chat</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setHeaderMenuSub('root')}
                          className="w-full flex items-center gap-2.5 px-3.5 py-2 text-[12px] font-bold text-white/65 hover:text-white hover:bg-white/[0.06] border-b border-white/[0.07] cursor-pointer"
                        >
                          <ChevronLeft size={15} />
                          Back
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            await updateChatSettings(chat.id, { muteSound: !chat.muteSound });
                            showNotice(!chat.muteSound ? 'Sound disabled' : 'Sound enabled');
                            setShowHeaderMenu(false);
                            setHeaderMenuSub('root');
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <VolumeX size={16} className="text-white/75" />
                          <span className="flex-1 text-left">{chat.muteSound ? 'Enable sound' : 'Disable sound'}</span>
                          {chat.muteSound && <Check size={14} className="text-[#00f2ff]" />}
                        </button>

                        {[
                          { label: 'Mute for 1 hour', hours: 1 },
                          { label: 'Mute for 8 hours', hours: 8 },
                          { label: 'Mute for 24 hours', hours: 24 },
                        ].map((opt) => (
                          <button
                            key={opt.hours}
                            type="button"
                            onClick={async () => {
                              const until = new Date(Date.now() + opt.hours * 3600 * 1000).toISOString();
                              await updateChatSettings(chat.id, { muted: false, mutedUntil: until });
                              showNotice(`Muted for ${opt.hours}h`);
                              setShowHeaderMenu(false);
                              setHeaderMenuSub('root');
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-white/90 hover:bg-white/[0.08] cursor-pointer"
                          >
                            <Clock size={15} className="text-purple-300" />
                            <span>{opt.label}</span>
                          </button>
                        ))}

                        {chatMuted ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateChatSettings(chat.id, { muted: false, mutedUntil: null, muteSound: false });
                              showNotice('Notifications unmuted');
                              setShowHeaderMenu(false);
                              setHeaderMenuSub('root');
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                          >
                            <Bell size={16} />
                            <span>Unmute</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateChatSettings(chat.id, { muted: true, mutedUntil: null });
                              showNotice('Muted forever');
                              setShowHeaderMenu(false);
                              setHeaderMenuSub('root');
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] text-red-400 hover:bg-red-500/10 cursor-pointer"
                          >
                            <BellOff size={16} />
                            <span>Mute Forever</span>
                          </button>
                        )}
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
        )}

        {/* In-conversation Search Bar */}
        <AnimatePresence>
          {showSearch && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="border-b border-white/[0.06] bg-black/30 px-4 py-2 overflow-hidden"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search messages in this chat..."
                  className="flex-1 bg-white/[0.06] border border-white/10 rounded-lg px-3 py-1.5 text-[12px] text-white placeholder-white/30 outline-none"
                  autoFocus
                />
                <span className="text-[11px] text-white/40">{searchQ ? `${searchMatches.length} found` : ''}</span>
                <button onClick={() => setShowSearch(false)} className="text-white/40 hover:text-white">
                  <X size={15} />
                </button>
              </div>
              {searchMatches.length > 0 && (
                <div className="mt-2 max-h-32 overflow-y-auto space-y-1 custom-scrollbar">
                  {searchMatches.map((m) => (
                    <div key={m.id} className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] text-[12px] text-white/75 truncate">
                      {m.text || m.track?.title || m.attachment?.originalName || m.type}
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Messages (dynamic wallpaper + true left/right edge alignment) */}
        <div
          className="flex-1 overflow-y-auto px-2.5 sm:px-5 pt-4 pb-6 custom-scrollbar relative z-0 transition-all duration-300"
          style={getWallpaperStyle(chat.wallpaper)}
        >
          <div className="w-full flex flex-col">
          {hasMoreHistory && (
            <div className="flex justify-center mb-3">
              <button
                onClick={handleLoadOlder}
                disabled={loadingOlder}
                className="text-[11px] px-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/10 text-white/55 border border-white/10 transition-colors cursor-pointer"
              >
                {loadingOlder ? 'Loading...' : 'Load older messages'}
              </button>
            </div>
          )}

          {groupedMessages.length === 0 ? (
            <div className="h-full min-h-[55vh] flex flex-col items-center justify-center px-4 py-10">
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                className="w-full max-w-[270px] rounded-3xl bg-[#141726]/88 border border-white/12 backdrop-blur-xl p-6 text-center shadow-[0_24px_60px_rgba(0,0,0,0.6)]"
              >
                <p className="text-white font-bold text-[15px]">No messages here yet...</p>
                <p className="text-white/50 text-[12px] mt-1.5 leading-relaxed">
                  Send a message or tap the greeting below to say hi to {name}.
                </p>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={async () => {
                    try {
                      await sendMessage(chat.id, '👋 Hey!');
                    } catch {
                      showNotice('Could not send greeting');
                    }
                  }}
                  className="mt-5 mx-auto w-24 h-24 rounded-full bg-gradient-to-br from-pink-500/20 via-purple-500/20 to-[#00f2ff]/20 border border-white/15 flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-[#00f2ff]/45 transition-colors shadow-[0_0_30px_rgba(236,72,153,0.18)]"
                >
                  <motion.span
                    animate={{ rotate: [0, 18, -8, 18, 0] }}
                    transition={{ duration: 1.8, repeat: Infinity, repeatDelay: 1.6 }}
                    className="text-4xl select-none"
                  >
                    👋
                  </motion.span>
                </motion.button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await sendMessage(chat.id, '👋 Hey!');
                    } catch {
                      showNotice('Could not send greeting');
                    }
                  }}
                  className="mt-4 w-full py-2 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white text-[12.5px] font-bold transition-all cursor-pointer shadow-lg"
                >
                  Send Wave 👋
                </button>
              </motion.div>
            </div>
          ) : (
            groupedMessages.map(({ msg, showAvatar, showName, showMeta }, idx) => {
              const prevMsg = idx > 0 ? groupedMessages[idx - 1].msg : null;
              const msgDate = new Date(msg.createdAt);
              const prevDate = prevMsg ? new Date(prevMsg.createdAt) : null;
              const showDateDivider =
                !prevDate || msgDate.toDateString() !== prevDate.toDateString();
              const todayStr = new Date().toDateString();
              const yest = new Date();
              yest.setDate(yest.getDate() - 1);
              const dateLabel =
                msgDate.toDateString() === todayStr
                  ? 'Today'
                  : msgDate.toDateString() === yest.toDateString()
                    ? 'Yesterday'
                    : msgDate.toLocaleDateString([], { month: 'short', day: 'numeric' });
              return (
                <React.Fragment key={msg.id}>
                  {showDateDivider && (
                    <div className="flex justify-center my-3">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-white/45 bg-white/[0.05] border border-white/[0.08] px-3 py-0.5 rounded-full">
                        {dateLabel}
                      </span>
                    </div>
                  )}
                  <MessageBubble
                    message={msg}
                    isMine={!!(me && msg.senderId === me.id)}
                    sender={getUserById(msg.senderId)}
                    showAvatar={showAvatar}
                    showName={showName}
                    showMeta={showMeta}
                    isSelectionMode={isSelectionMode}
                    isSelected={selectedMsgIds.has(msg.id)}
                    showReactionPicker={selectedMsgIds.size === 1 && selectedMsgIds.has(msg.id)}
                    onEnterSelect={enterSelectMode}
                    onToggleSelect={toggleSelectMessage}
                    onReact={(msgId, emoji) => {
                      addReaction(chat.id, msgId, emoji);
                      if (selectedMsgIds.size === 1 && selectedMsgIds.has(msgId)) {
                        clearSelection();
                      }
                    }}
                    onReply={(m) => {
                      setReplyTo(m);
                      clearSelection();
                    }}
                    onForward={(m) => setForwardModalMsgIds([m.id])}
                    onRequestDelete={(m) => setDeleteModalMsgIds([m.id])}
                    onListenTogether={onListenTogether}
                    onOpenImage={(url, imgName) => setLightboxImg({ url, name: imgName })}
                  />
                </React.Fragment>
              );
            })
          )}
          <div ref={bottomRef} />
          </div>
        </div>

        {/* Subtle action feedback pill */}
        <AnimatePresence>
          {actionNotice && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="pointer-events-none fixed bottom-24 left-1/2 -translate-x-1/2 z-[230] px-4 py-1.5 rounded-full bg-[#151125]/95 border border-white/15 text-white text-[12px] font-semibold shadow-2xl"
            >
              {actionNotice}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Composer — swaps to Telegram-style bottom action bar during multi-select */}
        <div className="px-2.5 sm:px-5 pb-3 sm:pb-4 pt-2 shrink-0 relative">
          <div className="w-full relative">
          {isSelectionMode ? (
            <div className="flex items-center gap-2">
              {singleSelectedMsg ? (
                <>
                  {!singleSelectedMsg.deleted && (
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(singleSelectedMsg);
                        clearSelection();
                      }}
                      className="flex-1 h-12 rounded-2xl bg-[#141022]/95 hover:bg-white/10 border border-white/12 text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Reply size={16} className="text-pink-300" />
                      Reply
                    </button>
                  )}
                  {!singleSelectedMsg.deleted && (singleSelectedMsg.text || singleSelectedMsg.track?.title || singleSelectedMsg.musicLink?.url) && (
                    <button
                      type="button"
                      onClick={() => handleCopyMessage(singleSelectedMsg)}
                      className="flex-1 h-12 rounded-2xl bg-[#141022]/95 hover:bg-white/10 border border-white/12 text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Copy size={15} className="text-purple-300" />
                      Copy
                    </button>
                  )}
                  {!singleSelectedMsg.deleted && (
                    <button
                      type="button"
                      onClick={() => setForwardModalMsgIds([singleSelectedMsg.id])}
                      className="flex-1 h-12 rounded-2xl bg-gradient-to-r from-pink-500/25 to-purple-600/30 hover:from-pink-500/35 hover:to-purple-600/40 border border-purple-400/35 text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <Forward size={16} className="text-[#00f2ff]" />
                      Forward
                    </button>
                  )}
                  {singleSelectedMsg.deleted && (
                    <button
                      type="button"
                      onClick={() => setDeleteModalMsgIds([singleSelectedMsg.id])}
                      className="flex-1 h-12 rounded-2xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Trash2 size={16} />
                      Remove
                    </button>
                  )}
                </>
              ) : (
                <>
                  {forwardableSelectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setForwardModalMsgIds(forwardableSelectedIds)}
                      className="flex-1 h-12 rounded-2xl bg-gradient-to-r from-pink-500/25 to-purple-600/30 hover:from-pink-500/35 hover:to-purple-600/40 border border-purple-400/35 text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <Forward size={16} className="text-[#00f2ff]" />
                      Forward ({forwardableSelectedIds.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteModalMsgIds(Array.from(selectedMsgIds))}
                    className="flex-1 h-12 rounded-2xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Trash2 size={16} />
                    Delete ({selectedMsgIds.size})
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              <AnimatePresence>
                {showMusicPicker && (
                  <MusicPickerModal
                    onPickTrack={(track) => sendMusicMessage(chat.id, track)}
                    onPickPlaylist={(pl) => sendPlaylistMessage(chat.id, pl)}
                    onPickLink={handlePickLink}
                    onClose={() => setShowMusicPicker(false)}
                  />
                )}
              </AnimatePresence>
              <MessageComposer
                chatId={chat.id}
                onMusicPick={() => setShowMusicPicker((v) => !v)}
                replyTo={replyTo}
                onClearReply={() => setReplyTo(null)}
              />
            </>
          )}
          </div>
        </div>
      </div>

      {/* Info Panel — fixed 320px right drawer on desktop, full slide-over overlay on mobile */}
      <AnimatePresence>
        {showInfoPanel && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onToggleInfo}
              className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px] md:hidden"
            />
            <motion.div
              ref={infoPanelRef}
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 320, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              className="fixed inset-y-0 right-0 z-50 md:static md:z-auto max-w-[90vw] border-l border-white/[0.08] bg-[#0b0e18] overflow-hidden shrink-0 shadow-2xl md:shadow-none"
              style={{ minWidth: 0 }}
            >
              <div className="w-[320px] max-w-[90vw] h-full">
                <ChatInfoPanel
                  chat={chat}
                  onClose={onToggleInfo}
                  onOpenSearch={() => setShowSearch(true)}
                  onOpenImage={(url, imgName) => setLightboxImg({ url, name: imgName })}
                  onListenTogether={onListenTogether}
                  onNotice={showNotice}
                />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Forward Messages Modal */}
      <ForwardMessageModal
        isOpen={forwardModalMsgIds !== null}
        messageCount={forwardModalMsgIds?.length || 0}
        onClose={() => setForwardModalMsgIds(null)}
        onConfirm={async (targetChatIds) => {
          if (!forwardModalMsgIds || forwardModalMsgIds.length === 0) return;
          await forwardMessages(chat.id, forwardModalMsgIds, targetChatIds);
          showNotice(
            `Forwarded to ${targetChatIds.length} ${targetChatIds.length === 1 ? 'chat' : 'chats'}`
          );
          clearSelection();
        }}
      />

      {/* Delete Confirmation Sheet Modal (Delete for me / Delete for everyone) */}
      <AnimatePresence>
        {deleteModalMsgIds && deleteModalMsgIds.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !deletingBusy && setDeleteModalMsgIds(null)}
            className="fixed inset-0 z-[225] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#100c1b]/98 border border-white/15 rounded-3xl p-5 shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
            >
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full bg-red-500/15 border border-red-400/25 flex items-center justify-center text-red-400 shrink-0">
                  <Trash2 size={18} />
                </div>
                <div>
                  <h3 className="text-white font-bold text-[15px] leading-tight">
                    Delete {deleteModalMsgIds.length === 1 ? 'message' : `${deleteModalMsgIds.length} messages`}?
                  </h3>
                  <p className="text-white/45 text-[11.5px] mt-0.5">
                    {canDeleteForEveryone
                      ? 'Choose whether to remove only for you or for everyone.'
                      : 'This will remove it from your chat view only.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2 mt-4">
                {canDeleteForEveryone && (
                  <button
                    type="button"
                    disabled={deletingBusy}
                    onClick={() => handleConfirmDelete('everyone')}
                    className="w-full py-2.5 px-4 rounded-2xl bg-red-500/18 hover:bg-red-500/28 border border-red-500/35 text-red-200 font-semibold text-[13px] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {deletingBusy ? 'Deleting...' : 'Delete for everyone'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={deletingBusy}
                  onClick={() => handleConfirmDelete('me')}
                  className="w-full py-2.5 px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-white font-semibold text-[13px] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {deletingBusy ? 'Deleting...' : 'Delete for me'}
                </button>
                <button
                  type="button"
                  disabled={deletingBusy}
                  onClick={() => setDeleteModalMsgIds(null)}
                  className="w-full py-2 px-4 rounded-2xl text-white/55 hover:text-white text-[12.5px] font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Change Wallpaper Modal */}
      <AnimatePresence>
        {showWallpaperModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowWallpaperModal(false)}
            className="fixed inset-0 z-[225] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#100e1c]/98 border border-white/15 rounded-3xl p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-white font-bold text-[15px]">Chat Wallpaper</h3>
                  <p className="text-white/45 text-[11px]">Choose a background for this conversation.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWallpaperModal(false)}
                  className="p-1.5 rounded-full text-white/45 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {CHAT_WALLPAPERS.map((wp) => {
                  const selected = (chat.wallpaper || 'default') === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={async () => {
                        await updateChatSettings(chat.id, { wallpaper: wp.id === 'default' ? '' : wp.id });
                        showNotice(`Wallpaper: ${wp.label}`);
                      }}
                      className={`group flex flex-col items-center gap-1.5 cursor-pointer`}
                    >
                      <div
                        className={`w-full h-16 rounded-2xl border-2 transition-all relative overflow-hidden ${
                          selected ? 'border-[#00f2ff] shadow-[0_0_16px_rgba(0,242,255,0.3)]' : 'border-white/10 group-hover:border-white/30'
                        }`}
                        style={{ background: wp.preview }}
                      >
                        {selected && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                            <span className="w-6 h-6 rounded-full bg-[#00f2ff] text-black flex items-center justify-center">
                              <Check size={14} strokeWidth={3} />
                            </span>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] text-white/65 truncate w-full text-center">{wp.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                <p className="text-[11px] font-semibold text-white/55">Or paste a custom image URL</p>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={customWallpaperUrl}
                    onChange={(e) => setCustomWallpaperUrl(e.target.value)}
                    placeholder="https://example.com/wallpaper.jpg"
                    className="flex-1 bg-white/[0.06] border border-white/12 focus:border-[#00f2ff]/45 rounded-xl px-3 py-2 text-white text-[12px] placeholder-white/30 outline-none"
                  />
                  <button
                    type="button"
                    disabled={!customWallpaperUrl.trim()}
                    onClick={async () => {
                      await updateChatSettings(chat.id, { wallpaper: customWallpaperUrl.trim() });
                      showNotice('Custom wallpaper applied');
                      setShowWallpaperModal(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 disabled:opacity-40 text-white text-[12px] font-bold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clear History Modal */}
      <AnimatePresence>
        {showClearModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !headerActionBusy && setShowClearModal(false)}
            className="fixed inset-0 z-[225] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#100c1b]/98 border border-white/15 rounded-3xl p-5 shadow-2xl"
            >
              <h3 className="text-white font-bold text-[15px]">Clear chat history?</h3>
              <p className="text-white/45 text-[12px] mt-1">
                Remove all messages in this conversation with {name}.
              </p>
              <div className="space-y-2 mt-4">
                <button
                  type="button"
                  disabled={headerActionBusy}
                  onClick={async () => {
                    setHeaderActionBusy(true);
                    try {
                      await clearChatHistory(chat.id, 'everyone');
                      showNotice('History cleared for everyone');
                    } finally {
                      setHeaderActionBusy(false);
                      setShowClearModal(false);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-2xl bg-red-500/18 hover:bg-red-500/28 border border-red-500/35 text-red-200 font-semibold text-[13px] cursor-pointer disabled:opacity-50"
                >
                  Clear for everyone
                </button>
                <button
                  type="button"
                  disabled={headerActionBusy}
                  onClick={async () => {
                    setHeaderActionBusy(true);
                    try {
                      await clearChatHistory(chat.id, 'me');
                      showNotice('History cleared for you');
                    } finally {
                      setHeaderActionBusy(false);
                      setShowClearModal(false);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-white font-semibold text-[13px] cursor-pointer disabled:opacity-50"
                >
                  Clear for me
                </button>
                <button
                  type="button"
                  disabled={headerActionBusy}
                  onClick={() => setShowClearModal(false)}
                  className="w-full py-2 px-4 rounded-2xl text-white/55 hover:text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Chat Confirm Modal */}
      <AnimatePresence>
        {showDeleteChatModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !headerActionBusy && setShowDeleteChatModal(false)}
            className="fixed inset-0 z-[225] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#100c1b]/98 border border-white/15 rounded-3xl p-5 shadow-2xl"
            >
              <h3 className="text-white font-bold text-[15px]">Delete chat with {name}?</h3>
              <p className="text-white/45 text-[12px] mt-1">
                This removes the conversation from your chat list.
              </p>
              <div className="space-y-2 mt-4">
                <button
                  type="button"
                  disabled={headerActionBusy}
                  onClick={async () => {
                    setHeaderActionBusy(true);
                    try {
                      await deleteChat(chat.id);
                      onBack?.();
                    } finally {
                      setHeaderActionBusy(false);
                      setShowDeleteChatModal(false);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-2xl bg-red-500 hover:bg-red-400 text-white font-bold text-[13px] cursor-pointer disabled:opacity-50"
                >
                  Delete Chat
                </button>
                <button
                  type="button"
                  disabled={headerActionBusy}
                  onClick={() => setShowDeleteChatModal(false)}
                  className="w-full py-2 px-4 rounded-2xl text-white/55 hover:text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightbox for images */}
      <AnimatePresence>
        {lightboxImg && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImg(null)}
            className="fixed inset-0 z-[200] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4"
          >
            <button onClick={() => setLightboxImg(null)} className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20">
              <X size={20} />
            </button>
            <img src={lightboxImg.url} alt={lightboxImg.name} className="max-w-full max-h-[85vh] rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />
            <a
              href={`${lightboxImg.url}${lightboxImg.url.includes('?') ? '&' : '?'}download=1`}
              download={lightboxImg.name}
              onClick={(e) => e.stopPropagation()}
              className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[13px] font-bold"
            >
              <Download size={15} /> Download {lightboxImg.name}
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
