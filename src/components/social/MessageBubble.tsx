import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  CheckCheck,
  CheckCircle2,
  Download,
  FileText,
  Forward,
  Mic,
  Pause,
  Play,
  Reply,
  Trash2,
} from 'lucide-react';
import type { Message, SocialUser, SharedTrack } from './SocialTypes';
import { MusicMessageCard, PlaylistMessageCard, MusicLinkMessageCard } from './MusicMessageCard';
import { withAuthToken } from './SocialContext';

const REACTIONS = ['❤️', '👍', '👎', '🔥', '😍', '👏', '😂'];

interface MessageBubbleProps {
  message: Message;
  isMine: boolean;
  sender?: SocialUser;
  showAvatar: boolean;
  showName: boolean;
  showMeta?: boolean;
  isSelectionMode?: boolean;
  isSelected?: boolean;
  showReactionPicker?: boolean;
  onEnterSelect?: (messageId: string) => void;
  onToggleSelect?: (messageId: string) => void;
  onReact: (messageId: string, emoji: string) => void;
  onReply?: (message: Message) => void;
  onForward?: (message: Message) => void;
  onRequestDelete?: (message: Message) => void;
  onDelete?: (messageId: string) => void;
  onListenTogether?: (track: SharedTrack) => void;
  onOpenImage?: (url: string, name: string) => void;
}

function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatBytes(bytes: number) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSec(sec?: number) {
  if (!sec || !Number.isFinite(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const VoiceAudioPlayer: React.FC<{
  url: string;
  downloadUrl: string;
  name: string;
  durationSec?: number;
  isVoice: boolean;
  isMine: boolean;
}> = ({ url, downloadUrl, name, durationSec, isVoice, isMine }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(durationSec || 0);
  const [currentTime, setCurrentTime] = useState(0);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      a.pause();
    } else {
      a.play().catch(() => {});
    }
  };

  return (
    <div
      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl border min-w-[230px] max-w-[300px] ${
        isMine
          ? 'bg-gradient-to-r from-pink-500/20 to-purple-600/20 border-pink-500/30'
          : 'bg-white/[0.06] border-white/10'
      }`}
    >
      <audio
        ref={audioRef}
        src={withAuthToken(url)}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setProgress(0); setCurrentTime(0); }}
        onLoadedMetadata={(e) => {
          const d = (e.target as HTMLAudioElement).duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          const a = e.target as HTMLAudioElement;
          setCurrentTime(a.currentTime);
          if (a.duration > 0) setProgress((a.currentTime / a.duration) * 100);
        }}
      />
      <button
        onClick={toggle}
        className="w-9 h-9 rounded-full bg-gradient-to-br from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(236,72,153,0.3)]"
      >
        {playing ? <Pause size={14} fill="white" /> : <Play size={14} fill="white" className="ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1 mb-1">
          {isVoice && <Mic size={11} className="text-pink-400 shrink-0" />}
          <span className="text-[11px] text-white/80 font-medium truncate">
            {isVoice ? 'Voice message' : name}
          </span>
        </div>
        <div
          className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden cursor-pointer"
          onClick={(e) => {
            const a = audioRef.current;
            if (!a || !a.duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            a.currentTime = pct * a.duration;
          }}
        >
          <div
            className="h-full bg-gradient-to-r from-pink-400 to-purple-500 transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] text-white/40 mt-1 font-mono">
          <span>{formatSec(currentTime)}</span>
          <span>{formatSec(duration)}</span>
        </div>
      </div>
      <a
        href={withAuthToken(downloadUrl)}
        download={name}
        className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors shrink-0"
        title="Download"
      >
        <Download size={14} />
      </a>
    </div>
  );
};

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isMine,
  sender,
  showAvatar,
  showName,
  showMeta = true,
  isSelectionMode = false,
  isSelected = false,
  showReactionPicker = false,
  onEnterSelect,
  onToggleSelect,
  onReact,
  onReply,
  onForward,
  onRequestDelete,
  onDelete,
  onListenTogether,
  onOpenImage,
}) => {
  const [showActions, setShowActions] = useState(false);
  const [heartPop, setHeartPop] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartRef.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (message.type === 'system' || !onEnterSelect) return;
    longPressTriggeredRef.current = false;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      if (isSelectionMode && onToggleSelect) {
        onToggleSelect(message.id);
      } else {
        onEnterSelect(message.id);
      }
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(14); } catch { /* ignore */ }
      }
    }, 400);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || longPressTimerRef.current === null) return;
    const t = e.touches[0];
    const dx = Math.abs(t.clientX - touchStartRef.current.x);
    const dy = Math.abs(t.clientY - touchStartRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPress();
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (message.type === 'system' || !onEnterSelect) return;
    e.preventDefault();
    if (isSelectionMode && onToggleSelect) {
      onToggleSelect(message.id);
    } else {
      onEnterSelect(message.id);
    }
  };

  const handleRowClick = (e: React.MouseEvent) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (isSelectionMode && onToggleSelect) {
      e.preventDefault();
      e.stopPropagation();
      onToggleSelect(message.id);
    }
  };

  const handleDoubleClickReact = () => {
    if (message.deleted || isSelectionMode) return;
    onReact(message.id, '❤️');
    setHeartPop(true);
    setTimeout(() => setHeartPop(false), 650);
  };

  const handleTriggerDelete = () => {
    if (onRequestDelete) {
      onRequestDelete(message);
    } else if (onDelete) {
      onDelete(message.id);
    }
  };

  if (message.type === 'system') {
    return (
      <div className="flex justify-center my-2.5">
        <span className="text-[11px] text-white/40 bg-white/[0.05] border border-white/[0.06] px-3 py-1 rounded-full">
          {message.text}
        </span>
      </div>
    );
  }

  const avatarChar = sender?.displayName?.[0]?.toUpperCase() || '?';

  const renderContent = () => {
    if (message.deleted) {
      return (
        <div className="px-3.5 py-2 rounded-2xl text-[12px] italic text-white/35 bg-white/[0.03] border border-white/[0.06]">
          This message was deleted
        </div>
      );
    }

    if (message.type === 'music' && message.track) {
      return (
        <MusicMessageCard
          track={message.track}
          isMine={isMine}
          onListenTogether={onListenTogether}
          onForward={onForward && !isSelectionMode ? () => onForward(message) : undefined}
        />
      );
    }

    if (message.type === 'playlist' && message.playlist) {
      return <PlaylistMessageCard playlist={message.playlist} isMine={isMine} />;
    }

    if (message.type === 'music_link' && message.musicLink) {
      return <MusicLinkMessageCard link={message.musicLink} isMine={isMine} />;
    }

    if (message.type === 'image' && message.attachment) {
      const imgUrl = withAuthToken(message.attachment.url);
      return (
        <div
          className={`rounded-2xl overflow-hidden border max-w-[300px] ${
            isMine ? 'border-pink-500/30 bg-pink-500/10' : 'border-white/10 bg-white/[0.05]'
          }`}
        >
          <div className="relative group/img">
            <img
              src={imgUrl}
              alt={message.attachment.originalName}
              onClick={() => onOpenImage?.(imgUrl, message.attachment!.originalName)}
              className="w-full max-h-[300px] object-cover cursor-pointer"
            />
            <a
              href={withAuthToken(message.attachment.downloadUrl)}
              download={message.attachment.originalName}
              className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white/80 hover:text-white opacity-0 group-hover/img:opacity-100 transition-opacity"
              title="Download image"
            >
              <Download size={14} />
            </a>
          </div>
          {message.text && <p className="px-3 py-2 text-[13px] text-white/90">{message.text}</p>}
        </div>
      );
    }

    if (message.type === 'video' && message.attachment) {
      const vidUrl = withAuthToken(message.attachment.url);
      return (
        <div
          className={`rounded-2xl overflow-hidden border max-w-[320px] ${
            isMine ? 'border-pink-500/30 bg-pink-500/10' : 'border-white/10 bg-white/[0.05]'
          }`}
        >
          <video src={vidUrl} controls preload="metadata" className="w-full max-h-[260px] bg-black" />
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <span className="text-[11px] text-white/60 truncate">{message.text || message.attachment.originalName}</span>
            <a
              href={withAuthToken(message.attachment.downloadUrl)}
              download={message.attachment.originalName}
              className="p-1 rounded-lg text-white/50 hover:text-white hover:bg-white/10 shrink-0"
              title="Download video"
            >
              <Download size={13} />
            </a>
          </div>
        </div>
      );
    }

    if ((message.type === 'voice' || message.type === 'audio') && message.attachment) {
      return (
        <VoiceAudioPlayer
          url={message.attachment.url}
          downloadUrl={message.attachment.downloadUrl}
          name={message.attachment.originalName}
          durationSec={message.attachment.durationSec}
          isVoice={message.type === 'voice'}
          isMine={isMine}
        />
      );
    }

    if (message.type === 'document' && message.attachment) {
      return (
        <div
          className={`flex items-center gap-3 px-3.5 py-3 rounded-2xl border max-w-[300px] ${
            isMine
              ? 'bg-pink-500/15 border-pink-500/30'
              : 'bg-white/[0.06] border-white/10'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center shrink-0">
            <FileText size={18} className="text-purple-300" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[12px] text-white font-semibold truncate">{message.attachment.originalName}</p>
            <p className="text-[10px] text-white/45">{formatBytes(message.attachment.sizeBytes)}</p>
          </div>
          <a
            href={withAuthToken(message.attachment.downloadUrl)}
            download={message.attachment.originalName}
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-pink-500/20 text-white/70 hover:text-pink-300 transition-colors shrink-0"
            title="Download file"
          >
            <Download size={14} />
          </a>
        </div>
      );
    }

    return (
      <div
        className={`px-3.5 py-2.5 rounded-2xl text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
          isMine
            ? 'bg-gradient-to-br from-pink-500/30 to-purple-600/25 border border-pink-500/35 text-white rounded-br-md'
            : 'bg-white/[0.07] border border-white/10 text-white/90 rounded-bl-md'
        }`}
      >
        {message.text}
      </div>
    );
  };

  return (
    <div
      onClick={handleRowClick}
      onContextMenu={handleContextMenu}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}
      className={`flex items-stretch gap-2 px-0.5 py-0.5 rounded-2xl transition-colors select-none sm:select-text ${
        isSelectionMode ? 'cursor-pointer' : ''
      } ${
        isSelected ? 'bg-purple-500/18 ring-1 ring-purple-400/30' : isSelectionMode ? 'hover:bg-white/[0.04]' : ''
      } ${showMeta ? 'mb-2.5' : 'mb-0.5'}`}
    >
      {/* Telegram-style round checkmark when in selection mode */}
      {isSelectionMode && (
        <div className="flex items-center justify-center shrink-0 w-7 pr-0.5">
          <div
            className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all duration-150 ${
              isSelected
                ? 'bg-emerald-500 border-emerald-400 text-white shadow-[0_0_10px_rgba(16,185,129,0.45)] scale-105'
                : 'border-white/35 bg-black/30'
            }`}
          >
            {isSelected && <Check size={12} strokeWidth={3} />}
          </div>
        </div>
      )}

      <div className={`flex flex-1 min-w-0 gap-2 group ${isMine ? 'justify-end' : 'justify-start'}`}>
        {/* Left Avatar (received messages only — zero dead right spacer on sent messages!) */}
        {!isMine && (
          <div className="w-7 h-7 shrink-0 self-end">
            {showAvatar && (
              <div
                className={`w-7 h-7 rounded-full bg-gradient-to-br ${
                  sender?.avatarColor || 'from-pink-500 to-purple-600'
                } flex items-center justify-center text-white text-[11px] font-bold overflow-hidden`}
              >
                {sender?.avatarUrl && !avatarFailed ? (
                  <img src={sender.avatarUrl} alt="" onError={() => setAvatarFailed(true)} className="w-full h-full rounded-full object-cover" />
                ) : (
                  avatarChar
                )}
              </div>
            )}
          </div>
        )}

        {/* Content */}
        <div className={`flex flex-col max-w-[86%] sm:max-w-[74%] ${isMine ? 'items-end' : 'items-start'}`}>
          {showName && !isMine && (
            <span className="text-[11px] text-pink-300/75 font-medium mb-1 ml-1">{sender?.displayName}</span>
          )}

          {/* Forwarded badge */}
          {message.forwarded && !message.deleted && (
            <div className="mb-0.5 px-1.5 flex items-center gap-1 text-[10px] font-medium text-[#00f2ff]/80">
              <Forward size={10} />
              <span>Forwarded</span>
            </div>
          )}

          {/* Reply Preview */}
          {message.replyPreview && !message.deleted && (
            <div className="mb-1 px-2.5 py-1 rounded-xl bg-white/[0.04] border-l-2 border-pink-500 text-[11px] text-white/50 max-w-full truncate">
              {message.replyPreview.text || `[${message.replyPreview.type}]`}
            </div>
          )}

          <div
            className="relative"
            onMouseEnter={() => { if (!isSelectionMode) setShowActions(true); }}
            onMouseLeave={() => setShowActions(false)}
          >
            {/* Floating Telegram-style Emoji Reaction pill when 1 message is selected */}
            <AnimatePresence>
              {showReactionPicker && !message.deleted && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.92 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute bottom-full mb-2 z-40 flex items-center gap-1 bg-[#141122]/96 backdrop-blur-xl border border-white/15 rounded-full px-2 py-1.5 shadow-[0_12px_34px_rgba(0,0,0,0.75)] ${
                    isMine ? 'right-0' : 'left-0'
                  }`}
                >
                  {REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReact(message.id, emoji);
                      }}
                      className="w-8 h-8 rounded-full hover:bg-white/12 flex items-center justify-center text-[19px] hover:scale-125 active:scale-95 transition-transform cursor-pointer"
                      title={`React ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            <div
              className={`relative min-w-0 ${isSelectionMode ? 'pointer-events-none' : ''}`}
              onDoubleClick={handleDoubleClickReact}
            >
              {renderContent()}
              {/* Instagram-style double-tap floating heart burst */}
              <AnimatePresence>
                {heartPop && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.4, y: 4 }}
                    animate={{ opacity: 1, scale: 1.3, y: -10 }}
                    exit={{ opacity: 0, scale: 1.6, y: -26 }}
                    transition={{ duration: 0.55, ease: 'easeOut' }}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center z-30"
                  >
                    <span className="text-4xl drop-shadow-[0_6px_18px_rgba(236,72,153,0.75)]">❤️</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Instant 1-click reaction & action bar positioned OUTSIDE the bubble (desktop hover) */}
            {!message.deleted && !isSelectionMode && (
              <div
                className={`hidden sm:flex items-center absolute top-1/2 -translate-y-1/2 z-30 transition-all duration-150 ${
                  isMine ? 'right-full pr-2' : 'left-full pl-2'
                } ${
                  showActions
                    ? 'opacity-100 scale-100 pointer-events-auto'
                    : 'opacity-0 scale-95 pointer-events-none'
                }`}
              >
                <div className="flex items-center gap-0.5 bg-[#121420]/95 backdrop-blur-xl border border-white/12 rounded-full px-1.5 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.65)]">
                  {REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReact(message.id, emoji);
                      }}
                      className="w-6 h-6 rounded-full hover:bg-white/12 flex items-center justify-center text-sm hover:scale-125 active:scale-95 transition-transform cursor-pointer"
                      title={`React ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                  {(onReply || onForward || onEnterSelect || onRequestDelete || (isMine && onDelete)) && (
                    <span className="w-px h-4 bg-white/12 mx-0.5" />
                  )}
                  {onReply && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReply(message);
                      }}
                      className="w-6 h-6 rounded-full text-white/55 hover:text-white hover:bg-white/12 flex items-center justify-center transition-colors cursor-pointer"
                      title="Reply"
                    >
                      <Reply size={13} />
                    </button>
                  )}
                  {onForward && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onForward(message);
                      }}
                      className="w-6 h-6 rounded-full text-white/55 hover:text-[#00f2ff] hover:bg-[#00f2ff]/15 flex items-center justify-center transition-colors cursor-pointer"
                      title="Forward"
                    >
                      <Forward size={13} />
                    </button>
                  )}
                  {onEnterSelect && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEnterSelect(message.id);
                      }}
                      className="w-6 h-6 rounded-full text-white/55 hover:text-emerald-400 hover:bg-emerald-500/15 flex items-center justify-center transition-colors cursor-pointer"
                      title="Select messages"
                    >
                      <CheckCircle2 size={13} />
                    </button>
                  )}
                  {(onRequestDelete || (isMine && onDelete)) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTriggerDelete();
                      }}
                      className="w-6 h-6 rounded-full text-white/55 hover:text-red-400 hover:bg-red-500/15 flex items-center justify-center transition-colors cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Reactions (aligned cleanly below bubble) */}
          {message.reactions && message.reactions.length > 0 && (
            <div className={`flex flex-wrap gap-1 mt-1 relative z-10 px-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
              {message.reactions.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onReact(message.id, r.emoji);
                  }}
                  className="flex items-center gap-1 bg-[#141724]/95 hover:bg-pink-500/25 border border-white/15 hover:border-pink-400/40 rounded-full px-2 py-0.5 text-[11px] shadow-md transition-colors cursor-pointer"
                >
                  <span>{r.emoji}</span>
                  <span className="text-white/80 font-semibold">{r.userIds.length}</span>
                </button>
              ))}
            </div>
          )}

          {/* Timestamp + Delivery / Read Receipt (shown at end of group or after gap) */}
          {showMeta && (
            <div className={`flex items-center gap-1 mt-0.5 px-1 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
              <span className="text-[10px] text-white/30">{formatTime(message.createdAt)}</span>
              {isMine && !message.deleted && (
                message.status === 'read' ? (
                  <span title="Read"><CheckCheck size={13} className="text-pink-400" /></span>
                ) : message.status === 'delivered' ? (
                  <span title="Delivered"><CheckCheck size={13} className="text-white/40" /></span>
                ) : (
                  <span title="Sent"><Check size={12} className="text-white/35" /></span>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
