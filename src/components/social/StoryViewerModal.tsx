import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Eye,
  Trash2,
  Send,
  Volume2,
  VolumeX,
  Play,
  MoreVertical,
  BellOff,
  EyeOff,
  Globe,
  Users,
  Lock,
  Repeat2,
  AtSign,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAudioPlayer } from '../AudioPlayerContext';
import { useSocial } from './SocialContext';
import {
  STORY_FONTS,
  STORY_REACTIONS,
  getStoryMediaSrc,
  markStoryViewed,
  fetchStoryViewers,
  reactToStory,
  deleteStory,
  replyToStory,
  setStoryPreference,
  updateStoryPrivacy,
  type StoryGroup,
  type StoryItem,
  type StoryPrivacy,
  type StoryViewerEntry,
} from './storiesApi';
import { StoryMusicSticker } from './StoryMusicSticker';
import { StoryStickerView } from './StoryStickerRenderer';

interface StoryViewerModalProps {
  groups: StoryGroup[];
  initialGroupIndex: number;
  onClose: () => void;
  onChanged: () => void;
  onRepostStory?: (story: StoryItem) => void;
}

function formatTimeAgo(iso: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return 'now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  return `${Math.floor(diff / 3600)}h`;
}

export const StoryViewerModal: React.FC<StoryViewerModalProps> = ({
  groups,
  initialGroupIndex,
  onClose,
  onChanged,
  onRepostStory,
}) => {
  const { playTrack } = useAudioPlayer();
  const { setActiveChatId, createDMChat } = useSocial();

  const [groupIdx, setGroupIdx] = useState(Math.max(0, Math.min(initialGroupIndex, groups.length - 1)));
  const [storyIdx, setStoryIdx] = useState(() => {
    const g = groups[initialGroupIndex];
    if (!g || g.isMe) return 0;
    const firstUnseen = g.stories.findIndex((s) => !s.isViewed);
    return firstUnseen >= 0 ? firstUnseen : 0;
  });

  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replySentToast, setReplySentToast] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerEntry[]>([]);
  const [viewCount, setViewCount] = useState(0);
  const [showMenu, setShowMenu] = useState(false);
  const [localReaction, setLocalReaction] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const currentGroup = groups[groupIdx];
  const currentStory = currentGroup?.stories[storyIdx];
  const storyDurationMs = currentStory?.music
    ? (currentStory.music.durationSec || 15) * 1000
    : currentStory?.type === 'video'
      ? 15000
      : 7000;

  useEffect(() => {
    if (!currentStory) {
      onClose();
      return;
    }
    setProgress(0);
    setLocalReaction(currentStory.myReaction || null);
    setShowViewers(false);
    setShowMenu(false);

    if (!currentGroup.isMe) {
      markStoryViewed(currentStory.id).catch(() => {});
    } else {
      setViewCount(currentStory.viewCount || 0);
    }
  }, [currentStory?.id]);

  // Audio playback for non-YouTube music stories
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    const music = currentStory?.music;
    if (!music || music.youtubeId || !music.url) return;
    const audio = new Audio(music.url);
    audio.currentTime = music.startSec || 0;
    audio.muted = muted;
    audioRef.current = audio;
    if (!paused) {
      audio.play().catch(() => {});
    }
    return () => {
      audio.pause();
    };
  }, [currentStory?.id]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
      if (paused) audioRef.current.pause();
      else audioRef.current.play().catch(() => {});
    }
  }, [muted, paused]);

  // Auto-advance timer
  useEffect(() => {
    if (!currentStory || paused || showViewers || showMenu) return;
    const tick = 100;
    const timer = setInterval(() => {
      setProgress((prev) => {
        const next = prev + (tick / storyDurationMs) * 100;
        if (next >= 100) {
          goNext();
          return 0;
        }
        return next;
      });
    }, tick);
    return () => clearInterval(timer);
  }, [groupIdx, storyIdx, paused, showViewers, showMenu, storyDurationMs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [groupIdx, storyIdx]);

  const goNext = () => {
    if (!currentGroup) return onClose();
    if (storyIdx < currentGroup.stories.length - 1) {
      setStoryIdx((i) => i + 1);
    } else if (groupIdx < groups.length - 1) {
      setGroupIdx((g) => g + 1);
      setStoryIdx(0);
    } else {
      onChanged();
      onClose();
    }
  };

  const goPrev = () => {
    if (storyIdx > 0) {
      setStoryIdx((i) => i - 1);
    } else if (groupIdx > 0) {
      const prevG = groups[groupIdx - 1];
      setGroupIdx((g) => g - 1);
      setStoryIdx(Math.max(0, prevG.stories.length - 1));
    }
  };

  const handleReact = async (emoji: string) => {
    if (!currentStory) return;
    const next = localReaction === emoji ? null : emoji;
    setLocalReaction(next);
    try {
      await reactToStory(currentStory.id, next);
    } catch {
      // revert silently
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStory || !replyText.trim()) return;
    setSendingReply(true);
    try {
      const res = await replyToStory(currentStory.id, replyText.trim());
      setReplyText('');
      setReplySentToast(true);
      setTimeout(() => setReplySentToast(false), 1800);
      setActiveChatId(res.chatId);
    } finally {
      setSendingReply(false);
    }
  };

  const handleOpenViewers = async () => {
    if (!currentStory || !currentGroup.isMe) return;
    setShowViewers(true);
    try {
      const data = await fetchStoryViewers(currentStory.id);
      setViewers(data.viewers);
      setViewCount(data.viewCount);
    } catch {
      setViewers([]);
    }
  };

  const handleDelete = async () => {
    if (!currentStory) return;
    if (!window.confirm('Delete this story permanently?')) return;
    await deleteStory(currentStory.id);
    onChanged();
    onClose();
  };

  const handlePrivacyChange = async (p: StoryPrivacy) => {
    if (!currentStory) return;
    await updateStoryPrivacy(currentStory.id, p, currentStory.allowedUserIds || []);
    setShowMenu(false);
    onChanged();
  };

  const handleMuteUser = async () => {
    if (!currentGroup || currentGroup.isMe) return;
    await setStoryPreference(currentGroup.userId, { muted: !currentGroup.isMuted });
    setShowMenu(false);
    onChanged();
    onClose();
  };

  const handleHideFromUser = async () => {
    if (!currentGroup || currentGroup.isMe) return;
    await setStoryPreference(currentGroup.userId, { hiddenFrom: true });
    setShowMenu(false);
    onChanged();
    onClose();
  };

  const handleListenFullSong = () => {
    const m = currentStory?.music;
    if (!m) return;
    playTrack({
      id: m.trackId || `yt-${m.youtubeId}`,
      title: m.title,
      artist: m.artist,
      album: 'Story Share',
      duration: m.duration || 180,
      url: m.url || (m.youtubeId ? `https://www.youtube.com/watch?v=${m.youtubeId}` : ''),
      coverUrl: m.coverUrl || '',
      genre: 'Music',
      isYoutube: Boolean(m.youtubeId),
      youtubeId: m.youtubeId,
    });
    onClose();
  };

  if (!currentStory || !currentGroup) return null;

  const fontClass = STORY_FONTS.find((f) => f.id === currentStory.fontStyle)?.className || STORY_FONTS[0].className;
  const mediaSrc = getStoryMediaSrc(currentStory.mediaUrl);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[150] bg-black/92 backdrop-blur-lg flex items-center justify-center p-0 md:p-6"
    >
      {/* Close */}
      <button
        onClick={() => { onChanged(); onClose(); }}
        className="absolute top-4 right-4 z-[160] p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
        aria-label="Close"
      >
        <X size={20} />
      </button>

      {/* Prev / Next User arrows (desktop) */}
      {groupIdx > 0 && (
        <button
          onClick={() => { setGroupIdx((g) => g - 1); setStoryIdx(0); }}
          className="hidden md:flex absolute left-6 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer z-[160]"
        >
          <ChevronLeft size={24} />
        </button>
      )}
      {groupIdx < groups.length - 1 && (
        <button
          onClick={() => { setGroupIdx((g) => g + 1); setStoryIdx(0); }}
          className="hidden md:flex absolute right-6 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer z-[160]"
        >
          <ChevronRight size={24} />
        </button>
      )}

      {/* Vertical Story Card */}
      <div
        className="relative w-full h-full md:w-[390px] md:h-[690px] md:max-h-[92vh] md:rounded-3xl overflow-hidden bg-[#0a0c14] border border-white/10 shadow-[0_0_80px_rgba(236,72,153,0.2)] flex flex-col"
        onMouseDown={() => setPaused(true)}
        onMouseUp={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
        style={{
          background:
            currentStory.type === 'text' || currentStory.type === 'music'
              ? currentStory.backgroundStyle || 'linear-gradient(135deg, #2d0a31, #7c1d6f, #ec4899)'
              : '#090b12',
        }}
      >
        {/* Background Media */}
        {currentStory.type === 'image' && mediaSrc && (
          <img src={mediaSrc} alt="" className="absolute inset-0 w-full h-full object-cover" />
        )}
        {currentStory.type === 'video' && mediaSrc && (
          <video src={mediaSrc} className="absolute inset-0 w-full h-full object-cover" autoPlay muted={muted} playsInline />
        )}
        {currentStory.type === 'music' && currentStory.music?.coverUrl && (
          <img src={currentStory.music.coverUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-35 blur-lg scale-110" referrerPolicy="no-referrer" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75 pointer-events-none" />

        {/* Hidden YouTube audio segment stream when PlayMe Music track attached */}
        {currentStory.music?.youtubeId && !muted && !paused && (
          <iframe
            key={currentStory.id}
            title="Story Audio"
            src={`https://www.youtube.com/embed/${currentStory.music.youtubeId}?autoplay=1&start=${Math.floor(currentStory.music.startSec || 0)}&end=${Math.floor((currentStory.music.startSec || 0) + (currentStory.music.durationSec || 15))}&controls=0&cc_load_policy=0&iv_load_policy=3`}
            className="absolute bottom-0 right-0 w-1 h-1 opacity-0 pointer-events-none"
            allow="autoplay"
          />
        )}

        {/* Top Bars + Author Header */}
        <div className="relative z-20 p-3.5 space-y-2.5">
          <div className="flex gap-1">
            {currentGroup.stories.map((s, i) => (
              <div key={s.id} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-pink-400 to-purple-300 transition-all duration-100"
                  style={{ width: i < storyIdx ? '100%' : i === storyIdx ? `${progress}%` : '0%' }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-9 h-9 rounded-full overflow-hidden border border-pink-400/60 bg-gradient-to-br ${currentGroup.user?.avatarColor || 'from-pink-500 to-purple-600'} flex items-center justify-center shrink-0`}>
                {currentGroup.user?.avatarUrl ? (
                  <img src={currentGroup.user.avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs font-bold text-white">{(currentGroup.user?.displayName || '?')[0].toUpperCase()}</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                  <span>{currentGroup.isMe ? 'Your Story' : currentGroup.user?.displayName}</span>
                  <span className="text-[10px] font-normal text-white/60">{formatTimeAgo(currentStory.createdAt)}</span>
                </p>
                {currentStory.music && (
                  <p className="text-[10px] text-pink-200 truncate">♪ {currentStory.music.title} · {currentStory.music.artist}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1">
              {currentStory.music && (
                <button
                  onClick={(e) => { e.stopPropagation(); setMuted((m) => !m); }}
                  className="p-2 rounded-full bg-black/35 hover:bg-black/55 text-white cursor-pointer"
                >
                  {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
              )}
              <div className="relative">
                <button
                  onClick={(e) => { e.stopPropagation(); setShowMenu((v) => !v); }}
                  className="p-2 rounded-full bg-black/35 hover:bg-black/55 text-white cursor-pointer"
                >
                  <MoreVertical size={15} />
                </button>
                {showMenu && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-10 w-44 rounded-2xl bg-[#131726] border border-white/15 shadow-2xl p-1.5 z-40"
                  >
                    {currentGroup.isMe ? (
                      <>
                        {(['everyone', 'friends', 'selected'] as StoryPrivacy[]).map((p) => (
                          <button
                            key={p}
                            onClick={() => handlePrivacyChange(p)}
                            className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                              currentStory.privacy === p ? 'bg-pink-500/20 text-pink-200' : 'text-white/75 hover:bg-white/10'
                            }`}
                          >
                            {p === 'everyone' ? <Globe size={13} /> : p === 'friends' ? <Users size={13} /> : <Lock size={13} />}
                            <span className="capitalize">{p}</span>
                          </button>
                        ))}
                        <div className="my-1 border-t border-white/10" />
                        <button
                          onClick={handleDelete}
                          className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/15 flex items-center gap-2 cursor-pointer"
                        >
                          <Trash2 size={13} /> Delete Story
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={handleMuteUser}
                          className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-white/80 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                        >
                          <BellOff size={13} /> {currentGroup.isMuted ? 'Unmute Stories' : 'Mute Stories'}
                        </button>
                        <button
                          onClick={handleHideFromUser}
                          className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-white/80 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                        >
                          <EyeOff size={13} /> Hide My Stories
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Tap Left / Right Invisible Navigation */}
        <button
          onClick={goPrev}
          aria-label="Previous story"
          className="absolute left-0 top-16 bottom-24 w-1/3 z-10 cursor-pointer"
        />
        <button
          onClick={goNext}
          aria-label="Next story"
          className="absolute right-0 top-16 bottom-24 w-1/3 z-10 cursor-pointer"
        />

        {/* Center Content — renders exact saved positions, fonts, effects, animations, GIFs & mentions */}
        <div className="relative z-10 flex-1 pointer-events-none">
          {currentStory.repostAuthorName && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[10px] font-bold text-white/90 flex items-center gap-1.5 whitespace-nowrap">
              <Repeat2 size={11} className="text-[#00f2ff]" />
              <span>Reposted from @{currentStory.repostAuthorName}</span>
            </div>
          )}

          {currentStory.stickers.map((s) => (
            <div
              key={`${currentStory.id}_${s.id}`}
              className={`absolute ${s.kind === 'mention' ? 'pointer-events-auto z-20' : ''}`}
              style={{
                left: `${s.x}%`,
                top: `${s.y}%`,
                transform: `translate(-50%, -50%) scale(${s.scale || 1}) rotate(${s.rotation || 0}deg)`,
              }}
            >
              <StoryStickerView
                sticker={s}
                onMentionClick={async (uid) => {
                  try {
                    const chat = await createDMChat(uid);
                    if (chat?.id) setActiveChatId(chat.id);
                    onClose();
                  } catch {
                    // ignore mention click error
                  }
                }}
              />
            </div>
          ))}

          {/* Legacy centered text story fallback (if created without positioned text layers) */}
          {currentStory.type === 'text' &&
            currentStory.textContent &&
            !currentStory.stickers.some((s) => s.kind === 'text') && (
              <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
                <p className={`text-white text-2xl leading-snug drop-shadow-xl ${fontClass}`}>
                  {currentStory.textContent}
                </p>
              </div>
            )}

          {currentStory.music && (
            <div
              className="absolute z-20 pointer-events-auto"
              style={{
                left: `${currentStory.music.x ?? 50}%`,
                top: `${currentStory.music.y ?? 65}%`,
                transform: `translate(-50%, -50%) scale(${currentStory.music.scale ?? 1}) rotate(${currentStory.music.rotation ?? 0}deg)`,
              }}
            >
              <StoryMusicSticker
                music={currentStory.music}
                showPlayHint
                onClick={handleListenFullSong}
              />
            </div>
          )}

          {currentStory.caption && (
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-xl bg-black/55 backdrop-blur-md max-w-[90%]">
              <p className="text-xs text-white/90 text-center">{currentStory.caption}</p>
            </div>
          )}
        </div>

        {/* Bottom Action Bar */}
        <div className="relative z-20 p-3.5 space-y-2.5" onClick={(e) => e.stopPropagation()}>
          {currentGroup.isMe ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={handleOpenViewers}
                  className="px-4 py-2 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
                >
                  <Eye size={14} className="text-pink-400" />
                  <span>{viewCount} viewer{viewCount === 1 ? '' : 's'}</span>
                </button>
                {(currentStory.mentionedUsers?.length || currentStory.mentionedUserIds?.length || 0) > 0 && (
                  <span
                    className="px-3 py-2 rounded-full bg-black/55 border border-pink-400/30 text-[11px] font-bold text-pink-200 flex items-center gap-1"
                    title={
                      currentStory.mentionedUsers
                        ?.map((u) => `@${u.username || u.displayName}`)
                        .join(', ') || 'Mentioned friends'
                    }
                  >
                    <AtSign size={12} />
                    <span>{currentStory.mentionedUserIds?.length || currentStory.mentionedUsers?.length}</span>
                  </span>
                )}
              </div>
              <button
                onClick={handleDelete}
                className="p-2.5 rounded-full bg-black/55 hover:bg-rose-500/25 border border-white/15 text-white/70 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ) : (
            <>
              {currentStory.isMentionedMe && currentStory.allowMentionRepost !== false && onRepostStory && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => onRepostStory(currentStory)}
                    className="px-4 py-1.5 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_0_20px_rgba(236,72,153,0.45)] cursor-pointer active:scale-95 transition-all"
                  >
                    <Repeat2 size={13} />
                    <span>Add this to your story</span>
                  </button>
                </div>
              )}
              <div className="flex items-center justify-center gap-2">
                {STORY_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => handleReact(emoji)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-lg transition-transform hover:scale-125 cursor-pointer ${
                      localReaction === emoji ? 'bg-pink-500/40 border border-pink-400 scale-110' : 'bg-black/40 border border-white/10'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <form onSubmit={handleSendReply} className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${currentGroup.user?.displayName || 'story'}...`}
                  className="flex-1 px-4 py-2.5 rounded-full bg-black/55 border border-white/20 text-xs text-white placeholder-white/50 focus:outline-hidden focus:border-pink-400"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="p-2.5 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 text-white cursor-pointer disabled:opacity-40"
                >
                  <Send size={15} />
                </button>
              </form>
              {replySentToast && (
                <p className="text-[11px] text-emerald-300 text-center font-semibold">Reply sent to chat!</p>
              )}
            </>
          )}
        </div>

        {/* Owner Viewers Sheet */}
        <AnimatePresence>
          {showViewers && (
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-0 bottom-0 max-h-[60%] bg-[#121626] border-t border-white/15 rounded-t-3xl p-4 z-40 flex flex-col"
            >
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Eye size={15} className="text-pink-400" /> Viewers ({viewCount})
                </h4>
                <button onClick={() => setShowViewers(false)} className="p-1 text-white/50 hover:text-white cursor-pointer">
                  <X size={16} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-2">
                {viewers.length === 0 ? (
                  <p className="text-xs text-white/45 text-center py-8">No views yet.</p>
                ) : (
                  viewers.map((v, i) => (
                    <div key={v.user?.id || i} className="flex items-center justify-between gap-3 py-1.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-pink-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0">
                          {v.user?.avatarUrl ? (
                            <img src={v.user.avatarUrl} alt="" className="w-full h-full object-cover" />
                          ) : (
                            (v.user?.displayName || '?')[0].toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{v.user?.displayName || 'User'}</p>
                          <p className="text-[10px] text-white/40">{formatTimeAgo(v.viewedAt)} ago</p>
                        </div>
                      </div>
                      {v.reaction && <span className="text-lg">{v.reaction}</span>}
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};
