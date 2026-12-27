import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  CheckCheck,
  Download,
  FileText,
  Mic,
  Pause,
  Play,
  Reply,
  Trash2,
} from 'lucide-react';
import type { Message, SocialUser, SharedTrack } from './SocialTypes';
import { MusicMessageCard, PlaylistMessageCard, MusicLinkMessageCard } from './MusicMessageCard';
import { withAuthToken } from './SocialContext';

const REACTIONS = ['❤️', '🔥', '😍', '👏', '😂', '😢'];

interface MessageBubbleProps {
  message: Message;
  isMine: boolean;
  sender?: SocialUser;
  showAvatar: boolean;
  showName: boolean;
  onReact: (messageId: string, emoji: string) => void;
  onReply?: (message: Message) => void;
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
  onReact,
  onReply,
  onDelete,
  onListenTogether,
  onOpenImage,
}) => {
  const [showActions, setShowActions] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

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
      return <MusicMessageCard track={message.track} isMine={isMine} onListenTogether={onListenTogether} />;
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
    <div className={`flex gap-2 group mb-1.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
      {/* Avatar */}
      <div className="w-7 h-7 shrink-0 self-end">
        {showAvatar && !isMine && (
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

      {/* Content */}
      <div className={`flex flex-col max-w-[82%] sm:max-w-[72%] ${isMine ? 'items-end' : 'items-start'}`}>
        {showName && !isMine && (
          <span className="text-[11px] text-pink-300/75 font-medium mb-1 ml-1">{sender?.displayName}</span>
        )}

        {/* Reply Preview */}
        {message.replyPreview && !message.deleted && (
          <div className="mb-1 px-2.5 py-1 rounded-xl bg-white/[0.04] border-l-2 border-pink-500 text-[11px] text-white/50 max-w-full truncate">
            {message.replyPreview.text || `[${message.replyPreview.type}]`}
          </div>
        )}

        <div
          className="relative"
          onMouseEnter={() => setShowActions(true)}
          onMouseLeave={() => setShowActions(false)}
        >
          {/* Floating hover actions + reaction picker */}
          <AnimatePresence>
            {showActions && !message.deleted && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 4 }}
                className={`absolute ${isMine ? 'right-0' : 'left-0'} -top-10 z-20 flex items-center gap-1 bg-[#161b2a] border border-white/15 rounded-2xl px-2 py-1 shadow-2xl`}
              >
                {REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => onReact(message.id, emoji)}
                    className="text-base hover:scale-125 transition-transform px-0.5"
                  >
                    {emoji}
                  </button>
                ))}
                {onReply && (
                  <button
                    onClick={() => onReply(message)}
                    className="p-1 ml-0.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors"
                    title="Reply"
                  >
                    <Reply size={13} />
                  </button>
                )}
                {isMine && onDelete && (
                  <button
                    onClick={() => onDelete(message.id)}
                    className="p-1 rounded-lg text-white/50 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {renderContent()}

          {/* Reactions */}
          {message.reactions && message.reactions.length > 0 && (
            <div className={`flex flex-wrap gap-1 mt-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
              {message.reactions.map((r) => (
                <button
                  key={r.emoji}
                  onClick={() => onReact(message.id, r.emoji)}
                  className="flex items-center gap-0.5 bg-white/10 hover:bg-pink-500/20 border border-white/10 rounded-full px-2 py-0.5 text-[11px] transition-colors"
                >
                  <span>{r.emoji}</span>
                  <span className="text-white/70">{r.userIds.length}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Timestamp + Delivery / Read Receipt */}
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
      </div>
    </div>
  );
};
