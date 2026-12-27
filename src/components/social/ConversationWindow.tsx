import React, { useRef, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BellOff,
  Download,
  FileText,
  Link2,
  ListMusic,
  Loader2,
  LogOut,
  MoreVertical,
  Music2,
  Pin,
  Search,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { Chat, Message, SharedTrack, SharedPlaylist } from './SocialTypes';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';
import { useSocial, withAuthToken } from './SocialContext';
import { useAudioPlayer } from '../AudioPlayerContext';
import { searchYoutubeMusic } from '../../lib/youtube';
import type { Track } from '../../types';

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
                .map((tid) => allTracks.find((t) => t.id === tid))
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

// ─── Info Panel ───────────────────────────────────────────────────────────────
const ChatInfoPanel: React.FC<{ chat: Chat; onClose: () => void }> = ({ chat, onClose }) => {
  const { me, contacts, addGroupMembers, leaveGroup, togglePinChat, toggleMuteChat } = useSocial();
  const [infoTab, setInfoTab] = useState<'overview' | 'media' | 'music'>('overview');
  const [addingMembers, setAddingMembers] = useState(false);

  const other = chat.type === 'dm' ? chat.members[0] : null;
  const name = chat.type === 'group' ? chat.name || 'Group' : other?.displayName || 'User';
  const avatarColor = other?.avatarColor || 'from-purple-500 to-pink-500';

  const sharedMusic = chat.messages.filter((m) => !m.deleted && (m.type === 'music' || m.type === 'playlist' || m.type === 'music_link'));
  const sharedMedia = chat.messages.filter((m) => !m.deleted && m.attachment);
  const addableFriends = contacts.filter((c) => !chat.members.some((m) => m.id === c.id));

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/[0.06]">
        <span className="text-white font-bold text-[14px]">Details</span>
        <button onClick={onClose} className="text-white/40 hover:text-white"><X size={17} /></button>
      </div>

      <div className="flex border-b border-white/[0.06] px-2 pt-2 gap-1">
        {(['overview', 'media', 'music'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setInfoTab(t)}
            className={`flex-1 py-1.5 rounded-t-lg text-[11px] font-bold capitalize transition-colors ${
              infoTab === t ? 'bg-pink-500/15 text-pink-300 border-b-2 border-pink-500' : 'text-white/40 hover:text-white'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        {infoTab === 'overview' && (
          <>
            <div className="flex flex-col items-center text-center">
              <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${avatarColor} flex items-center justify-center text-white text-2xl font-bold mb-2.5 overflow-hidden`}>
                {other?.avatarUrl ? (
                  <img src={other.avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : chat.type === 'group' ? '🎵' : name[0]?.toUpperCase()}
              </div>
              <h3 className="text-white font-bold text-[15px]">{name}</h3>
              {other?.username && <p className="text-white/40 text-[12px]">@{other.username}</p>}
              {other?.bio && <p className="text-white/60 text-[12px] mt-1.5">{other.bio}</p>}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => togglePinChat(chat.id, !chat.isPinned)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                  chat.isPinned ? 'bg-pink-500/15 border-pink-500/30 text-pink-300' : 'bg-white/[0.04] border-white/10 text-white/65 hover:text-white'
                }`}
              >
                <Pin size={12} /> {chat.isPinned ? 'Pinned' : 'Pin'}
              </button>
              <button
                onClick={() => toggleMuteChat(chat.id, !chat.isMuted)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                  chat.isMuted ? 'bg-purple-500/15 border-purple-500/30 text-purple-300' : 'bg-white/[0.04] border-white/10 text-white/65 hover:text-white'
                }`}
              >
                <BellOff size={12} /> {chat.isMuted ? 'Muted' : 'Mute'}
              </button>
            </div>

            {chat.type === 'group' && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-white/45 text-[11px] font-bold uppercase tracking-widest">
                    Members ({chat.members.length + 1})
                  </h4>
                  {addableFriends.length > 0 && (
                    <button
                      onClick={() => setAddingMembers((v) => !v)}
                      className="text-pink-400 hover:text-pink-300 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <UserPlus size={12} /> Add
                    </button>
                  )}
                </div>

                {addingMembers && (
                  <div className="mb-2 space-y-1 p-2 rounded-xl bg-white/[0.04] border border-white/10">
                    {addableFriends.map((f) => (
                      <button
                        key={f.id}
                        onClick={async () => { await addGroupMembers(chat.id, [f.id]); setAddingMembers(false); }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/10 text-white text-[12px] text-left"
                      >
                        <span className="flex-1 truncate">{f.displayName}</span>
                        <UserPlus size={12} className="text-pink-400" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  {me && (
                    <div className="flex items-center gap-2">
                      <div className={`w-7 h-7 rounded-xl bg-gradient-to-br ${me.avatarColor} flex items-center justify-center text-white text-[11px] font-bold shrink-0`}>
                        {me.displayName[0]}
                      </div>
                      <span className="text-white text-[12px] truncate flex-1">{me.displayName} (You)</span>
                      <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                    </div>
                  )}
                  {chat.members.map((m) => (
                    <div key={m.id} className="flex items-center gap-2">
                      <div className={`w-7 h-7 rounded-xl bg-gradient-to-br ${m.avatarColor} flex items-center justify-center text-white text-[11px] font-bold shrink-0 overflow-hidden`}>
                        {m.avatarUrl ? <img src={m.avatarUrl} alt="" className="w-full h-full object-cover" /> : m.displayName[0]}
                      </div>
                      <span className="text-white/85 text-[12px] truncate flex-1">{m.displayName}</span>
                      {m.isOnline && <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />}
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => leaveGroup(chat.id)}
                  className="mt-4 w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 text-[12px] font-semibold transition-colors"
                >
                  <LogOut size={13} /> Leave Group
                </button>
              </div>
            )}
          </>
        )}

        {infoTab === 'media' && (
          <div className="space-y-2">
            {sharedMedia.length === 0 ? (
              <p className="text-white/35 text-[12px] text-center py-6">No files or media shared yet</p>
            ) : (
              sharedMedia.slice().reverse().map((msg) => (
                <a
                  key={msg.id}
                  href={withAuthToken(msg.attachment!.downloadUrl)}
                  download={msg.attachment!.originalName}
                  className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors"
                >
                  {msg.type === 'image' ? (
                    <img src={withAuthToken(msg.attachment!.url)} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-purple-500/20 flex items-center justify-center shrink-0">
                      <FileText size={15} className="text-purple-300" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-white/85 text-[11px] font-medium truncate">{msg.attachment!.originalName}</p>
                    <p className="text-white/35 text-[10px] capitalize">{msg.type}</p>
                  </div>
                  <Download size={13} className="text-white/40 shrink-0" />
                </a>
              ))
            )}
          </div>
        )}

        {infoTab === 'music' && (
          <div className="space-y-2">
            {sharedMusic.length === 0 ? (
              <p className="text-white/35 text-[12px] text-center py-6">No songs or playlists shared yet</p>
            ) : (
              sharedMusic.slice().reverse().map((msg) => {
                const title = msg.track?.title || msg.playlist?.name || msg.musicLink?.title || 'Music';
                const sub = msg.track?.artist || (msg.playlist ? `${msg.playlist.trackCount} songs` : msg.musicLink?.domain || '');
                const cover = msg.track?.coverUrl || msg.playlist?.coverUrl || msg.musicLink?.coverUrl || '';
                return (
                  <div key={msg.id} className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                    <div className="w-9 h-9 rounded-lg overflow-hidden bg-pink-500/20 shrink-0 flex items-center justify-center">
                      {cover ? <img src={cover} alt="" className="w-full h-full object-cover" /> : <Music2 size={14} className="text-pink-400" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-white text-[12px] font-medium truncate">{title}</p>
                      <p className="text-white/40 text-[10px] truncate">{sub}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Main Conversation Window (NO voice/video call features) ──────────────────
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
    deleteMessage,
    markAsRead,
    loadOlderMessages,
    searchChatMessages,
    sendMusicMessage,
    sendPlaylistMessage,
    sendMusicLinkMessage,
    fetchMusicLinkPreview,
    getUserById,
    typingUsers,
  } = useSocial();

  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchMatches, setSearchMatches] = useState<Message[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(chat.messages.length >= 50);
  const [lightboxImg, setLightboxImg] = useState<{ url: string; name: string } | null>(null);
  const [headerAvatarFailed, setHeaderAvatarFailed] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const other = chat.type === 'dm' ? chat.members[0] : null;
  const name = chat.type === 'group' ? chat.name || 'Group' : other?.displayName || 'User';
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
    const showAvatar = !prev || prev.senderId !== msg.senderId || prev.type === 'system';
    const showName = chat.type === 'group' && showAvatar && msg.senderId !== me?.id;
    return { msg, showAvatar, showName };
  });

  return (
    <div className="flex h-full relative">
      <div className="flex flex-col flex-1 min-w-0">
        {/* Header (no voice/video call buttons) */}
        <div className="flex items-center gap-3 px-3 sm:px-4 py-3 border-b border-white/[0.06] bg-black/25 backdrop-blur-sm shrink-0">
          {onBack && (
            <button onClick={onBack} className="p-1.5 rounded-xl hover:bg-white/10 text-white/60 hover:text-white transition-colors md:hidden">
              <ArrowLeft size={18} />
            </button>
          )}

          <div className="relative shrink-0">
            <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${other?.avatarColor || 'from-purple-500 to-pink-500'} flex items-center justify-center text-white font-bold text-sm overflow-hidden`}>
              {other?.avatarUrl && !headerAvatarFailed ? (
                <img src={other.avatarUrl} alt="" onError={() => setHeaderAvatarFailed(true)} className="w-full h-full object-cover" />
              ) : chat.type === 'group' ? '🎵' : name[0]?.toUpperCase()}
            </div>
            {other?.isOnline && <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-400 rounded-full border-2 border-[#0d111c]" />}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold text-[14px] truncate">{name}</p>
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

          <div className="flex items-center gap-1">
            <button
              onClick={() => { setShowSearch((v) => !v); setSearchQ(''); }}
              className={`p-2 rounded-xl transition-colors ${showSearch ? 'bg-pink-500/20 text-pink-400' : 'hover:bg-white/10 text-white/45 hover:text-white'}`}
              title="Search in conversation"
            >
              <Search size={16} />
            </button>
            <button
              onClick={onToggleInfo}
              className={`p-2 rounded-xl transition-colors ${showInfoPanel ? 'bg-pink-500/20 text-pink-400' : 'hover:bg-white/10 text-white/45 hover:text-white'}`}
              title="Conversation info"
            >
              <MoreVertical size={16} />
            </button>
          </div>
        </div>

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

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 space-y-0.5 custom-scrollbar relative">
          {hasMoreHistory && (
            <div className="flex justify-center mb-3">
              <button
                onClick={handleLoadOlder}
                disabled={loadingOlder}
                className="text-[11px] px-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/10 text-white/55 border border-white/10 transition-colors"
              >
                {loadingOlder ? 'Loading...' : 'Load older messages'}
              </button>
            </div>
          )}

          {groupedMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-white/35 text-[13px] py-12">
              <Music2 size={28} className="text-pink-500/40 mb-2" />
              <p>Say hello or share a song with {name}!</p>
            </div>
          ) : (
            groupedMessages.map(({ msg, showAvatar, showName }) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isMine={!!(me && msg.senderId === me.id)}
                sender={getUserById(msg.senderId)}
                showAvatar={showAvatar}
                showName={showName}
                onReact={(msgId, emoji) => addReaction(chat.id, msgId, emoji)}
                onReply={(m) => setReplyTo(m)}
                onDelete={(msgId) => deleteMessage(chat.id, msgId)}
                onListenTogether={onListenTogether}
                onOpenImage={(url, imgName) => setLightboxImg({ url, name: imgName })}
              />
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <div className="px-3 sm:px-4 pb-3 sm:pb-4 pt-2 shrink-0 relative">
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
        </div>
      </div>

      {/* Info Panel */}
      <AnimatePresence>
        {showInfoPanel && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 270, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            className="border-l border-white/[0.06] bg-black/25 overflow-hidden shrink-0 hidden md:block"
            style={{ minWidth: 0 }}
          >
            <ChatInfoPanel chat={chat} onClose={onToggleInfo} />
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
