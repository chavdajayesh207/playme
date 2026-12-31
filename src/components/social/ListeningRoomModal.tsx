import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Crown,
  Headphones,
  ListMusic,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  SkipForward,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ListeningRoom, SharedTrack, SocialUser } from './SocialTypes';
import type { Track } from '../../types';
import { useSocial } from './SocialContext';
import { useAudioPlayer, useAudioTime } from '../AudioPlayerContext';
import { searchYoutubeMusic } from '../../lib/youtube';

function safeLower(val: unknown): string {
  return typeof val === 'string' ? val.toLowerCase() : '';
}

function safeInitial(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return s ? s[0].toUpperCase() : '?';
}

function safeFirstName(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return s ? s.split(/\s+/)[0] : 'Someone';
}

function safeMembers(room?: ListeningRoom | null): SocialUser[] {
  return Array.isArray(room?.members) ? room!.members.filter((m): m is SocialUser => Boolean(m && m.id)) : [];
}

function formatDuration(secs: number) {
  if (!Number.isFinite(secs) || secs < 0) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function toPlayableTrack(track: SharedTrack): Track {
  const ytId = track.youtubeId || undefined;
  return {
    id: track.id || (ytId ? `yt_${ytId}` : `room_${Date.now()}`),
    title: track.title || 'Untitled',
    artist: track.artist || 'Unknown Artist',
    album: track.album || 'Live Room',
    duration: Number(track.duration) > 0 ? Number(track.duration) : 210,
    url: track.url || (ytId ? `https://www.youtube.com/watch?v=${ytId}` : ''),
    coverUrl: track.coverUrl || (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : ''),
    genre: 'Live Room',
    isYoutube: track.isYoutube ?? !!ytId,
    youtubeId: ytId,
  };
}

function getExpectedRoomPos(room: ListeningRoom): number {
  const base = Number(room.position) || 0;
  if (room.status !== 'playing' || !room.updatedAt) return base;
  const ts = new Date(room.updatedAt).getTime();
  if (!Number.isFinite(ts)) return base;
  const elapsed = Math.max(0, (Date.now() - ts) / 1000);
  const next = base + elapsed;
  const dur = Number(room.track?.duration) || 0;
  return dur > 0 ? Math.min(dur, next) : next;
}

function isSameTrack(current: Track | null | undefined, st?: SharedTrack | null): boolean {
  if (!current || !st || !st.title) return false;
  if (current.id && st.id && current.id === st.id) return true;
  if (current.youtubeId && st.youtubeId && current.youtubeId === st.youtubeId) return true;
  const ct = safeLower(current.title);
  const tt = safeLower(st.title);
  return Boolean(ct && tt && ct === tt);
}

interface ListeningRoomModalProps {
  room: ListeningRoom;
  onClose: () => void;
  onForceSync: () => void;
}

export const ListeningRoomModal: React.FC<ListeningRoomModalProps> = ({ room, onClose, onForceSync }) => {
  const social = useSocial();
  const {
    me,
    getUserById,
    getDisplayName,
    leaveRoom,
    endRoom,
    syncRoomPlayback,
    seekRoom,
    changeRoomTrack,
    addTrackToRoomQueue,
    removeTrackFromRoomQueue,
    nextRoomTrack,
    inviteToRoom,
    sendRoomReaction,
    sendRoomChat,
  } = social;

  const contacts = Array.isArray(social.contacts) ? social.contacts : [];
  const chats = Array.isArray(social.chats) ? social.chats : [];
  const roomMessages = Array.isArray(social.roomMessages) ? social.roomMessages : [];
  const roomReactions = Array.isArray(social.roomReactions) ? social.roomReactions : [];

  const player = useAudioPlayer();
  const { currentTrack, isPlaying, playTrack, togglePlay, seek } = player;
  const allTracks = Array.isArray(player.allTracks) ? player.allTracks : [];
  const { currentTime, duration } = useAudioTime();

  const [tab, setTab] = useState<'queue' | 'chat' | 'invite'>('queue');
  const [chatInput, setChatInput] = useState('');
  const [songQ, setSongQ] = useState('');
  const [ytResults, setYtResults] = useState<Track[]>([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(() => new Set());
  const [draggingSeek, setDraggingSeek] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const members = safeMembers(room);
  const host = getUserById(room.hostId) || members.find((m) => m.id === room.hostId) || null;
  const isHost = Boolean(me && room.hostId === me.id);
  const queue = Array.isArray(room.queue) ? room.queue.filter((t) => Boolean(t && t.title)) : [];
  const hasTrack = Boolean(room.track && room.track.title);
  const playingRoomTrack = hasTrack && isSameTrack(currentTrack, room.track);

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 2000);
  };

  const resolvePlayable = (st: SharedTrack): Track => {
    const targetTitle = safeLower(st.title);
    const found = allTracks.find(
      (t) =>
        t &&
        ((st.id && t.id === st.id) ||
          (st.youtubeId && t.youtubeId === st.youtubeId) ||
          (targetTitle && safeLower(t.title) === targetTitle))
    );
    return found || toPlayableTrack(st);
  };

  // Auto-scroll room chat
  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [roomMessages.length, tab]);

  // Library + YouTube search for collaborative queue
  const localMatches = useMemo(() => {
    const q = songQ.trim().toLowerCase();
    if (!q) return allTracks.filter(Boolean).slice(0, 12);
    return allTracks
      .filter((t) => t && (safeLower(t.title).includes(q) || safeLower(t.artist).includes(q)))
      .slice(0, 15);
  }, [allTracks, songQ]);

  useEffect(() => {
    if (tab !== 'queue') return;
    const q = songQ.trim();
    if (q.length < 2) {
      setYtResults([]);
      setYtLoading(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setYtLoading(true);
      try {
        const res = await searchYoutubeMusic(`${q} audio`, undefined, undefined, 10);
        if (!cancelled) setYtResults(Array.isArray(res) ? res : []);
      } catch {
        if (!cancelled) setYtResults([]);
      } finally {
        if (!cancelled) setYtLoading(false);
      }
    }, 420);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [songQ, tab]);

  const toSharedTrack = (t: Track): SharedTrack => ({
    id: t.id || (t.youtubeId ? `yt_${t.youtubeId}` : `track_${Date.now()}`),
    title: t.title || 'Untitled',
    artist: t.artist || 'Unknown Artist',
    album: t.album,
    coverUrl: t.coverUrl || (t.youtubeId ? `https://i.ytimg.com/vi/${t.youtubeId}/hqdefault.jpg` : ''),
    duration: Number(t.duration) > 0 ? Number(t.duration) : 210,
    url: t.url || (t.youtubeId ? `https://www.youtube.com/watch?v=${t.youtubeId}` : ''),
    youtubeId: t.youtubeId,
    isYoutube: t.isYoutube,
  });

  const handlePlayPauseRoom = () => {
    if (!hasTrack || !room.track) return;
    try {
      if (!playingRoomTrack) {
        playTrack(resolvePlayable(room.track));
        syncRoomPlayback('playing', 0);
        return;
      }
      const nextStatus = isPlaying ? 'paused' : 'playing';
      togglePlay();
      syncRoomPlayback(nextStatus, Number.isFinite(currentTime) ? currentTime : 0);
    } catch (err) {
      console.warn('[LiveRoom] play/pause error:', err);
    }
  };

  const handleSeekCommit = (sec: number) => {
    setDraggingSeek(null);
    const safeSec = Number.isFinite(sec) ? Math.max(0, sec) : 0;
    try {
      seek(safeSec);
      seekRoom(safeSec);
    } catch (err) {
      console.warn('[LiveRoom] seek error:', err);
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendRoomChat(chatInput);
    setChatInput('');
  };

  const safeCurrentTime = Number.isFinite(currentTime) ? currentTime : 0;
  const safeDuration = Number.isFinite(duration) ? duration : 0;
  const displayDuration = (playingRoomTrack && safeDuration > 0 ? safeDuration : Number(room.track?.duration)) || 0;
  const displayTime =
    draggingSeek !== null
      ? draggingSeek
      : playingRoomTrack
        ? safeCurrentTime
        : getExpectedRoomPos(room);
  const progressPct = displayDuration > 0 ? Math.min(100, Math.max(0, (displayTime / displayDuration) * 100)) : 0;

  // Escape key minimizes room
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const inviteableFriends = contacts.filter((c) => c && c.id && !members.some((m) => m.id === c.id));
  const groupChats = chats.filter((c) => c && c.type === 'group');

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 bg-black/80 backdrop-blur-xl z-[240] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <motion.div
        initial={{ y: 50, scale: 0.96, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 40, scale: 0.96, opacity: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[90dvh] sm:max-h-[86vh] flex flex-col bg-[#0c0f1a]/98 border border-white/12 sm:rounded-3xl rounded-t-3xl overflow-hidden shadow-[0_24px_90px_rgba(0,0,0,0.9)] relative"
      >
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-pink-500/14 via-purple-500/6 to-transparent" />

        {/* Mobile sheet handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0 relative">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Feedback pill */}
        <AnimatePresence>
          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute top-3 left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded-full bg-[#00f2ff]/20 border border-[#00f2ff]/40 text-[#00f2ff] text-[11px] font-bold backdrop-blur-md"
            >
              {feedback}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-4 pb-3 relative shrink-0 border-b border-white/[0.06]">
          <div className="min-w-0 pr-2">
            <div className="flex items-center gap-2">
              <span className="flex gap-0.5 items-end h-3">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className={`inline-block w-1 bg-pink-400 rounded-full ${room.status === 'playing' ? 'animate-pulse' : 'opacity-40'}`}
                    style={{ height: `${6 + i * 3}px`, animationDelay: `${i * 150}ms` }}
                  />
                ))}
              </span>
              <span className="text-pink-400 text-[10.5px] font-bold uppercase tracking-widest">Live Room</span>
              <span className="text-white/30 text-[10px]">·</span>
              <span className="text-emerald-400 text-[10.5px] font-semibold">
                {members.length} listening
              </span>
            </div>
            <h3 className="text-white font-bold text-[17px] mt-0.5 truncate">{room.name || 'Listening Room'}</h3>
            <p className="text-white/45 text-[11.5px] truncate">
              Hosted by {host ? getDisplayName(host) : 'Someone'} {isHost ? '(You)' : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTab('invite')}
              className="h-9 px-3 rounded-xl bg-gradient-to-r from-[#00f2ff]/18 to-purple-500/20 hover:from-[#00f2ff]/28 hover:to-purple-500/30 border border-[#00f2ff]/35 text-[#00f2ff] text-[11.5px] font-bold flex items-center gap-1.5 cursor-pointer transition-all"
              title="Invite friends or groups"
            >
              <UserPlus size={14} />
              Invite
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/12 text-white/60 hover:text-white transition-colors cursor-pointer"
              title="Minimize (keeps playing)"
              aria-label="Minimize room"
            >
              <Minimize2 size={16} />
            </button>
          </div>
        </div>

        {/* Now Playing Sync Card */}
        <div className="px-4 pt-3.5 pb-2 relative shrink-0">
          {hasTrack && room.track ? (
            <div className="bg-white/[0.045] border border-white/10 rounded-2xl p-3.5 space-y-3">
              <div className="flex gap-3.5 items-center">
                <div className="w-14 h-14 rounded-xl overflow-hidden bg-white/10 shrink-0 border border-white/10 shadow-md">
                  {room.track.coverUrl ? (
                    <img src={room.track.coverUrl} alt={room.track.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center"><Music2 size={20} className="text-pink-400/60" /></div>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-white font-bold text-[14px] truncate">{room.track.title}</p>
                  <p className="text-white/50 text-[12px] truncate">{room.track.artist || 'Unknown Artist'}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-pink-400 text-[11px] font-mono">
                      {formatDuration(displayTime)} / {formatDuration(displayDuration)}
                    </span>
                    {!isHost && (
                      <button
                        type="button"
                        onClick={() => {
                          onForceSync();
                          showFeedback('Synced with host');
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#00f2ff] hover:text-white bg-[#00f2ff]/10 px-2 py-0.5 rounded-full border border-[#00f2ff]/25 cursor-pointer"
                      >
                        <RefreshCw size={10} /> Sync
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handlePlayPauseRoom}
                    className="w-11 h-11 rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 hover:brightness-110 active:scale-95 text-white flex items-center justify-center shadow-[0_0_20px_rgba(236,72,153,0.4)] transition-all cursor-pointer"
                    aria-label={isPlaying && playingRoomTrack ? 'Pause' : 'Play'}
                  >
                    {isPlaying && playingRoomTrack ? (
                      <Pause size={18} fill="white" />
                    ) : (
                      <Play size={18} fill="white" className="ml-0.5" />
                    )}
                  </button>
                  {queue.length > 0 && (
                    <button
                      type="button"
                      onClick={() => nextRoomTrack()}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      title="Play next in queue"
                    >
                      <SkipForward size={15} />
                    </button>
                  )}
                </div>
              </div>

              {/* Interactive Seek Bar */}
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, displayDuration)}
                  step={1}
                  value={Math.min(Math.max(0, displayTime), Math.max(1, displayDuration))}
                  onChange={(e) => setDraggingSeek(Number(e.target.value))}
                  onMouseUp={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                  className="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-pink-500"
                  style={{
                    background: `linear-gradient(to right, #ec4899 ${progressPct}%, rgba(255,255,255,0.12) ${progressPct}%)`,
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="bg-white/[0.04] border border-dashed border-white/15 rounded-2xl p-4 text-center text-white/45 text-[12px]">
              Add a song from the Queue tab below to start listening together!
            </div>
          )}

          {/* Listeners Avatar Strip */}
          <div className="flex items-center justify-between mt-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex -space-x-2 overflow-x-auto py-0.5">
                {members.map((m, i) => (
                  <div
                    key={m.id}
                    className={`w-8 h-8 rounded-full border-2 border-[#0c0f1a] bg-gradient-to-br ${m.avatarColor || 'from-purple-500 to-pink-500'} flex items-center justify-center text-white text-[11px] font-bold relative shrink-0 overflow-hidden`}
                    style={{ zIndex: members.length - i }}
                    title={getDisplayName(m)}
                  >
                    {m.avatarUrl ? (
                      <img src={m.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      safeInitial(getDisplayName(m))
                    )}
                    {m.id === room.hostId && (
                      <span className="absolute -top-0.5 -right-0.5 bg-yellow-400 rounded-full p-0.5 shadow">
                        <Crown size={7} className="text-black" />
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <span className="text-white/45 text-[11px] truncate">
                {members.map((m) => (m.id === me?.id ? 'You' : getDisplayName(m))).slice(0, 3).join(', ')}
                {members.length > 3 ? ` +${members.length - 3}` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Tabs: Queue | Chat | Invite */}
        <div className="px-4 pt-1 pb-2 flex gap-1.5 shrink-0 border-b border-white/[0.06]">
          {([
            { id: 'queue', label: `Queue${queue.length ? ` (${queue.length})` : ''}`, icon: ListMusic },
            { id: 'chat', label: `Chat${roomMessages.length ? ` (${roomMessages.length})` : ''}`, icon: MessageCircle },
            { id: 'invite', label: 'Invite', icon: Users },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex-1 py-2 rounded-xl text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-gradient-to-r from-pink-500/20 to-purple-500/25 text-white border border-pink-500/35'
                  : 'bg-white/[0.04] text-white/50 hover:text-white border border-transparent'
              }`}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 min-h-[210px] max-h-[340px] overflow-y-auto px-4 py-3 custom-scrollbar relative">
          {/* Floating Live Reactions Layer */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 top-0 overflow-hidden z-20">
            <AnimatePresence>
              {roomReactions.map((r, idx) => (
                <motion.div
                  key={r.id}
                  initial={{ y: 180, opacity: 1, scale: 0.9 }}
                  animate={{ y: 10, opacity: 0, scale: 1.4 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.9, ease: 'easeOut' }}
                  className="absolute flex flex-col items-center"
                  style={{ left: `${18 + ((idx * 17) % 60)}%` }}
                >
                  <span className="text-3xl drop-shadow-lg">{r.emoji}</span>
                  <span className="text-[9px] font-bold text-white/85 bg-black/55 px-1.5 rounded-full">
                    {r.userId === me?.id ? 'You' : safeFirstName(r.displayName)}
                  </span>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {tab === 'queue' && (
            <div className="space-y-3 relative z-10">
              {queue.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">Up Next ({queue.length})</p>
                  {queue.map((t, idx) => (
                    <div key={`${t.id}_${idx}`} className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-white/10 shrink-0">
                        {t.coverUrl ? <img src={t.coverUrl} alt="" className="w-full h-full object-cover" /> : <Music2 size={14} className="m-2.5 text-pink-400" />}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          changeRoomTrack(t);
                          removeTrackFromRoomQueue(t.id);
                          showFeedback(`Now playing: ${t.title}`);
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="text-white text-[12px] font-semibold truncate">{t.title}</p>
                        <p className="text-white/45 text-[10.5px] truncate">{t.artist || 'Unknown Artist'}</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTrackFromRoomQueue(t.id)}
                        className="p-1.5 text-white/35 hover:text-red-400 cursor-pointer"
                        title="Remove from queue"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center gap-2 bg-white/[0.06] border border-white/10 focus-within:border-[#00f2ff]/45 rounded-xl px-3 py-2">
                  <Search size={14} className="text-white/40 shrink-0" />
                  <input
                    type="text"
                    value={songQ}
                    onChange={(e) => setSongQ(e.target.value)}
                    placeholder="Add song from library or YouTube..."
                    className="bg-transparent text-white text-[12.5px] placeholder-white/30 outline-none flex-1"
                  />
                  {ytLoading && <Loader2 size={14} className="text-[#00f2ff] animate-spin shrink-0" />}
                </div>

                <div className="space-y-1">
                  {ytResults.length > 0 && (
                    <p className="text-[10px] font-bold uppercase tracking-widest text-pink-400 px-1 pt-1">YouTube Music</p>
                  )}
                  {(ytResults.length > 0 ? ytResults : localMatches).map((t) => (
                    <div key={t.id} className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.06] transition-colors">
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-white/10 shrink-0">
                        {(t.coverUrl || t.youtubeId) && (
                          <img src={t.coverUrl || `https://i.ytimg.com/vi/${t.youtubeId}/hqdefault.jpg`} alt="" className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-[12px] font-medium truncate">{t.title || 'Untitled'}</p>
                        <p className="text-white/40 text-[10.5px] truncate">{t.artist || 'Unknown Artist'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          changeRoomTrack(toSharedTrack(t));
                          showFeedback('Playing for everyone');
                        }}
                        className="p-1.5 rounded-lg bg-pink-500/20 hover:bg-pink-500/35 text-pink-300 cursor-pointer"
                        title="Play now for everyone"
                      >
                        <Play size={13} fill="currentColor" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          addTrackToRoomQueue(toSharedTrack(t));
                          showFeedback('Added to room queue');
                        }}
                        className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-[#00f2ff]/25 text-white/80 hover:text-[#00f2ff] cursor-pointer"
                        title="Add to queue"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'chat' && (
            <div className="flex flex-col h-full min-h-[200px] relative z-10">
              <div className="flex-1 space-y-2 pb-2">
                {roomMessages.length === 0 ? (
                  <p className="text-center text-white/35 text-[12px] py-10">
                    Chat live with everyone in {room.name || 'this room'}!
                  </p>
                ) : (
                  roomMessages.map((msg) => {
                    const isMine = msg.userId === me?.id;
                    return (
                      <div key={msg.id} className={`flex items-start gap-2 ${isMine ? 'flex-row-reverse' : ''}`}>
                        <div className={`w-6 h-6 rounded-full bg-gradient-to-br ${msg.avatarColor || 'from-purple-500 to-pink-500'} flex items-center justify-center text-white text-[10px] font-bold shrink-0 overflow-hidden`}>
                          {msg.avatarUrl ? <img src={msg.avatarUrl} alt="" className="w-full h-full object-cover" /> : safeInitial(msg.displayName)}
                        </div>
                        <div className={`max-w-[78%] rounded-2xl px-3 py-1.5 text-[12px] ${isMine ? 'bg-pink-500/25 border border-pink-500/35 text-white' : 'bg-white/[0.07] border border-white/10 text-white/90'}`}>
                          {!isMine && <p className="text-[9.5px] font-bold text-[#00f2ff] mb-0.5">{msg.displayName || 'Listener'}</p>}
                          <p className="leading-snug break-words">{msg.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              <form onSubmit={handleSendChat} className="flex items-center gap-2 pt-2 border-t border-white/[0.07] sticky bottom-0 bg-[#0c0f1a]/95">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Say something to the room..."
                  className="flex-1 bg-white/[0.07] border border-white/12 focus:border-pink-500/45 rounded-full px-3.5 py-2 text-white text-[12px] placeholder-white/30 outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  className="w-9 h-9 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Send size={14} />
                </button>
              </form>
            </div>
          )}

          {tab === 'invite' && (
            <div className="space-y-3 relative z-10">
              {groupChats.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">Invite a Group</p>
                  {groupChats.map((g) => {
                    const sent = invitedIds.has(`group:${g.id}`);
                    const memberCount = (Array.isArray(g.members) ? g.members.length : 0) + 1;
                    return (
                      <div key={g.id} className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-white text-sm shrink-0">🎵</div>
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-[12.5px] font-semibold truncate">{g.name || 'Group'}</p>
                          <p className="text-white/40 text-[10.5px]">{memberCount} members</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            inviteToRoom([], g.id);
                            setInvitedIds((prev) => new Set(prev).add(`group:${g.id}`));
                            showFeedback(`Invited ${g.name || 'group'}`);
                          }}
                          className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                            sent ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30' : 'bg-[#00f2ff]/18 hover:bg-[#00f2ff]/28 text-[#00f2ff] border border-[#00f2ff]/35'
                          }`}
                        >
                          {sent ? <><Check size={12} /> Sent</> : 'Invite'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">Friends</p>
                {inviteableFriends.length === 0 ? (
                  <p className="text-white/35 text-[12px] text-center py-6">
                    Everyone in your friends list is already here or add more friends in Contacts.
                  </p>
                ) : (
                  inviteableFriends.map((f) => {
                    const sent = invitedIds.has(f.id);
                    const dmChat = chats.find((c) => c.type === 'dm' && Array.isArray(c.members) && c.members.some((m) => m.id === f.id));
                    const fName = getDisplayName(f);
                    return (
                      <div key={f.id} className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                        <div className="relative shrink-0">
                          <div className={`w-9 h-9 rounded-full bg-gradient-to-br ${f.avatarColor || 'from-purple-500 to-pink-500'} flex items-center justify-center text-white text-xs font-bold overflow-hidden`}>
                            {f.avatarUrl ? <img src={f.avatarUrl} alt="" className="w-full h-full object-cover" /> : safeInitial(fName)}
                          </div>
                          {f.isOnline && <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0c0f1a]" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-[12.5px] font-semibold truncate">{fName}</p>
                          <p className={`text-[10px] ${f.isOnline ? 'text-emerald-400' : 'text-white/35'}`}>
                            {f.currentlyPlaying?.title ? `🎵 ${f.currentlyPlaying.title}` : f.isOnline ? 'Online' : 'Offline'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            inviteToRoom([f.id], dmChat?.id);
                            setInvitedIds((prev) => new Set(prev).add(f.id));
                            showFeedback(`Invited ${fName}`);
                          }}
                          className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                            sent ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30' : 'bg-pink-500/20 hover:bg-pink-500/30 text-pink-300 border border-pink-400/35'
                          }`}
                        >
                          {sent ? <><Check size={12} /> Sent</> : 'Invite'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Live Reaction Buttons */}
        <div className="flex justify-center gap-3 px-5 py-2.5 border-t border-white/[0.06] shrink-0">
          {['❤️', '🔥', '😍', '👏', '🎵', '🙌'].map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => sendRoomReaction(e)}
              className="text-xl hover:scale-125 active:scale-110 transition-transform p-1 cursor-pointer"
            >
              {e}
            </button>
          ))}
        </div>

        {/* Footer Leave / End */}
        <div className="px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-1 shrink-0 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-white/80 font-semibold text-[13px] transition-colors cursor-pointer"
          >
            Minimize
          </button>
          <button
            type="button"
            onClick={() => {
              if (isHost) endRoom();
              else leaveRoom();
            }}
            className="flex-1 py-2.5 rounded-2xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 font-bold text-[13px] transition-colors cursor-pointer"
          >
            {isHost ? 'End Room' : 'Leave Room'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

// ─── Global Live Room Manager (Background Sync + Invite Popup + Pill + Modal) ─
export const GlobalListeningRoom: React.FC = () => {
  const {
    activeRoom,
    roomMinimized,
    setRoomMinimized,
    roomInvite,
    dismissRoomInvite,
    joinRoom,
    leaveRoom,
    endRoom,
    me,
    getDisplayName,
  } = useSocial();
  const player = useAudioPlayer();
  const { currentTrack, isPlaying, playTrack, togglePlay, seek, isHomeTabActive, isSocialMode, showDashboard } = player;
  const allTracks = Array.isArray(player.allTracks) ? player.allTracks : [];
  const { currentTime } = useAudioTime();

  const lastRoomTrackKeyRef = useRef<string | null>(null);
  const lastSyncStampRef = useRef<string | null>(null);
  const syncTimeoutRef = useRef<number | null>(null);
  const currentTimeRef = useRef(0);
  const isPlayingRef = useRef(false);
  const currentTrackRef = useRef<Track | null>(null);
  const allTracksRef = useRef<Track[]>([]);

  useEffect(() => { currentTimeRef.current = Number.isFinite(currentTime) ? currentTime : 0; }, [currentTime]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { currentTrackRef.current = currentTrack; }, [currentTrack]);
  useEffect(() => { allTracksRef.current = allTracks; }, [allTracks]);

  const applyRoomSync = (room: ListeningRoom, forceSeek = false) => {
    if (!room?.track?.title) return;
    try {
      const expectedPos = getExpectedRoomPos(room);
      const same = isSameTrack(currentTrackRef.current, room.track);
      if (!same) {
        const targetTitle = safeLower(room.track.title);
        const found = allTracksRef.current.find(
          (t) =>
            t &&
            ((room.track!.id && t.id === room.track!.id) ||
              (room.track!.youtubeId && t.youtubeId === room.track!.youtubeId) ||
              (targetTitle && safeLower(t.title) === targetTitle))
        );
        playTrack(found || toPlayableTrack(room.track));
        if (expectedPos > 2) {
          if (syncTimeoutRef.current) window.clearTimeout(syncTimeoutRef.current);
          syncTimeoutRef.current = window.setTimeout(() => {
            syncTimeoutRef.current = null;
            try { seek(expectedPos); } catch {}
          }, 750);
        }
      } else {
        if (forceSeek || Math.abs(currentTimeRef.current - expectedPos) > 3.5) {
          seek(expectedPos);
        }
        if (room.status === 'playing' && !isPlayingRef.current) {
          togglePlay();
        } else if (room.status === 'paused' && isPlayingRef.current) {
          togglePlay();
        }
      }
    } catch (err) {
      console.warn('[GlobalListeningRoom] sync error:', err);
    }
  };

  // Persistent background playback sync (works even when room modal is minimized!)
  useEffect(() => {
    if (!activeRoom) {
      if (syncTimeoutRef.current) {
        window.clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      lastRoomTrackKeyRef.current = null;
      lastSyncStampRef.current = null;
      return;
    }
    if (!activeRoom.track?.title) return;
    const isHost = Boolean(me && activeRoom.hostId === me.id);
    const trackKey = `${activeRoom.id}:${activeRoom.track.id || ''}:${activeRoom.track.youtubeId || ''}:${activeRoom.track.title}`;
    const trackChanged = lastRoomTrackKeyRef.current !== trackKey;
    const syncChanged = Boolean(activeRoom.updatedAt && lastSyncStampRef.current !== activeRoom.updatedAt);

    if (trackChanged) {
      lastRoomTrackKeyRef.current = trackKey;
      lastSyncStampRef.current = activeRoom.updatedAt || null;
      applyRoomSync(activeRoom, false);
    } else if (syncChanged) {
      lastSyncStampRef.current = activeRoom.updatedAt || null;
      if (!isHost) {
        applyRoomSync(activeRoom, false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom?.id, activeRoom?.track?.id, activeRoom?.track?.youtubeId, activeRoom?.track?.title, activeRoom?.status, activeRoom?.updatedAt]);

  const isHost = Boolean(activeRoom && me && activeRoom.hostId === me.id);
  const memberCount = safeMembers(activeRoom).length;
  // Show floating pill ONLY on Front Page (Now Playing) and Chat page; elsewhere it hides into the header Headphones icon near Notifications
  const showFloatingPill = Boolean(
    activeRoom && roomMinimized && ((isHomeTabActive && !showDashboard) || isSocialMode)
  );

  return createPortal(
    <>
      {/* Real-time Incoming Room Invite Banner */}
      <AnimatePresence>
        {roomInvite && roomInvite.roomId && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.94 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[255] w-[calc(100%-24px)] max-w-sm rounded-2xl bg-[#121626]/98 border border-[#00f2ff]/40 shadow-[0_18px_60px_rgba(0,0,0,0.85)] backdrop-blur-2xl p-3 flex items-center gap-3"
          >
            <div className={`w-10 h-10 rounded-full bg-gradient-to-br ${roomInvite.host?.avatarColor || 'from-pink-500 to-purple-600'} flex items-center justify-center text-white font-bold text-sm overflow-hidden shrink-0`}>
              {roomInvite.host?.avatarUrl ? (
                <img src={roomInvite.host.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                safeInitial(roomInvite.host ? getDisplayName(roomInvite.host) : '?')
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-[12.5px] font-bold truncate">
                {roomInvite.host ? getDisplayName(roomInvite.host) : 'Someone'} invited you
              </p>
              <p className="text-white/55 text-[11px] truncate">
                🎧 {roomInvite.roomName || 'Live Room'}{roomInvite.track?.title ? ` · ${roomInvite.track.title}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => joinRoom(roomInvite.roomId)}
                className="px-3 py-1.5 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[11.5px] font-bold cursor-pointer shadow"
              >
                Join
              </button>
              <button
                type="button"
                onClick={dismissRoomInvite}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/60 hover:text-white cursor-pointer"
                aria-label="Dismiss invite"
              >
                <X size={14} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimized Floating Live Room Pill (ONLY on Front Page & Chat; elsewhere lives near Notification bell) */}
      <AnimatePresence>
        {showFloatingPill && activeRoom && (
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.94 }}
            className="fixed top-[calc(env(safe-area-inset-top,0px)+66px)] left-3 right-3 mx-auto w-fit max-w-[calc(100vw-24px)] md:top-auto md:left-auto md:right-6 md:bottom-24 md:mx-0 md:max-w-[320px] z-[235] flex items-center gap-2 pl-2 pr-1.5 py-1.5 md:pl-3 md:pr-2 md:py-2 rounded-full bg-[#111526]/95 border border-pink-500/45 shadow-[0_10px_34px_rgba(0,0,0,0.75)] backdrop-blur-2xl"
          >
            <button
              type="button"
              onClick={() => setRoomMinimized(false)}
              className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
            >
              <div className="w-7 h-7 md:w-8 md:h-8 rounded-full bg-gradient-to-br from-pink-500 to-purple-600 flex items-center justify-center text-white shrink-0">
                <Headphones size={13} className="animate-pulse md:w-[15px] md:h-[15px]" />
              </div>
              <div className="min-w-0 max-w-[160px] md:max-w-[140px]">
                <p className="text-white text-[11px] md:text-[11.5px] font-bold truncate leading-tight">
                  {activeRoom.track?.title || activeRoom.name || 'Live Room'}
                </p>
                <p className="text-pink-300 text-[9.5px] md:text-[10px] leading-tight truncate">
                  Live · {memberCount} listening
                </p>
              </div>
              <Maximize2 size={12} className="text-white/55 shrink-0" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="w-7 h-7 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center cursor-pointer shrink-0"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" className="ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => (isHost ? endRoom() : leaveRoom())}
              className="w-7 h-7 rounded-full bg-red-500/20 hover:bg-red-500/35 text-red-300 flex items-center justify-center cursor-pointer shrink-0"
              title={isHost ? 'End room' : 'Leave room'}
            >
              <X size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Live Room Modal */}
      <AnimatePresence>
        {activeRoom && !roomMinimized && (
          <ListeningRoomModal
            room={activeRoom}
            onClose={() => setRoomMinimized(true)}
            onForceSync={() => applyRoomSync(activeRoom, true)}
          />
        )}
      </AnimatePresence>
    </>,
    document.body
  );
};
