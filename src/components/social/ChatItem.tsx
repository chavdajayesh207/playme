import React from 'react';
import { BellOff, Check, CheckCheck, FileText, Image as ImageIcon, Link2, ListMusic, Mic, Music2, Pin, Video } from 'lucide-react';
import type { Chat, SocialUser } from './SocialTypes';

interface ChatItemProps {
  chat: Chat;
  isActive: boolean;
  me: SocialUser | null;
  typingText?: string;
  displayNameOverride?: string;
  onClick: () => void;
}

function timeAgo(iso?: string): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

export const ChatItem: React.FC<ChatItemProps> = ({ chat, isActive, me, typingText, displayNameOverride, onClick }) => {
  const other = chat.type === 'dm' ? chat.members[0] : null;
  const name = chat.type === 'group' ? chat.name || 'Group Chat' : displayNameOverride || other?.displayName || 'User';
  const avatarColor = other?.avatarColor || 'from-purple-500 to-pink-500';
  const avatarChar = (name || '?')[0].toUpperCase();
  const isOnline = chat.type === 'dm' ? other?.isOnline : chat.members.some((m) => m.isOnline);

  const [avatarFailed, setAvatarFailed] = React.useState(false);
  const lastMsg = chat.lastMessage;
  const isMineLast = !!(lastMsg && me && lastMsg.senderId === me.id);

  let preview = 'No messages yet';
  let previewIcon: React.ReactNode = null;

  if (lastMsg) {
    if (lastMsg.deleted) {
      preview = 'Message deleted';
    } else if (lastMsg.type === 'music' && lastMsg.track) {
      previewIcon = <Music2 size={11} className="text-pink-400 shrink-0" />;
      preview = lastMsg.track.title;
    } else if (lastMsg.type === 'playlist' && lastMsg.playlist) {
      previewIcon = <ListMusic size={11} className="text-purple-400 shrink-0" />;
      preview = lastMsg.playlist.name;
    } else if (lastMsg.type === 'music_link' && lastMsg.musicLink) {
      previewIcon = <Link2 size={11} className="text-pink-300 shrink-0" />;
      preview = lastMsg.musicLink.title;
    } else if (lastMsg.type === 'image') {
      previewIcon = <ImageIcon size={11} className="text-pink-300 shrink-0" />;
      preview = lastMsg.text || 'Photo';
    } else if (lastMsg.type === 'video') {
      previewIcon = <Video size={11} className="text-purple-300 shrink-0" />;
      preview = lastMsg.text || 'Video';
    } else if (lastMsg.type === 'voice') {
      previewIcon = <Mic size={11} className="text-pink-400 shrink-0" />;
      preview = 'Voice message';
    } else if (lastMsg.type === 'document' || lastMsg.type === 'audio') {
      previewIcon = <FileText size={11} className="text-cyan-300 shrink-0" />;
      preview = lastMsg.attachment?.originalName || 'Attachment';
    } else {
      preview = lastMsg.text || '';
    }
  }

  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all text-left group ${
        isActive
          ? 'bg-gradient-to-r from-pink-500/20 to-purple-600/15 border border-pink-500/30 shadow-[0_0_20px_rgba(236,72,153,0.12)]'
          : 'hover:bg-white/[0.05] border border-transparent'
      }`}
    >
      <div className="relative shrink-0">
        {chat.type === 'group' ? (
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold text-sm">
            🎵
          </div>
        ) : (
          <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${avatarColor} flex items-center justify-center text-white font-bold text-sm overflow-hidden`}>
            {other?.avatarUrl && !avatarFailed ? (
              <img src={other.avatarUrl} alt="" onError={() => setAvatarFailed(true)} className="w-full h-full object-cover" />
            ) : (
              avatarChar
            )}
          </div>
        )}
        {isOnline && (
          <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-emerald-400 rounded-full border-2 border-[#0d111c]" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-0.5">
          <div className="flex items-center gap-1 min-w-0">
            <span className={`font-semibold text-[13px] truncate ${isActive ? 'text-white' : 'text-white/90'}`}>
              {name}
            </span>
            {chat.isPinned && <Pin size={10} className="text-pink-400 shrink-0" />}
            {(chat.isMuted || (chat.mutedUntil && new Date(chat.mutedUntil).getTime() > Date.now())) && (
              <BellOff size={10} className="text-white/30 shrink-0" />
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0 ml-1">
            {lastMsg && <span className="text-[10px] text-white/30">{timeAgo(lastMsg.createdAt)}</span>}
            {chat.unreadCount > 0 && (
              <span className="min-w-[18px] h-[18px] bg-gradient-to-r from-pink-500 to-purple-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1 shadow-[0_0_8px_rgba(236,72,153,0.4)]">
                {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {typingText ? (
            <span className="text-[11px] text-pink-400 font-medium truncate animate-pulse">{typingText}</span>
          ) : (
            <>
              {isMineLast && lastMsg && lastMsg.type !== 'system' && !lastMsg.deleted && (
                lastMsg.status === 'read' ? (
                  <CheckCheck size={12} className="text-pink-400 shrink-0" />
                ) : lastMsg.status === 'delivered' ? (
                  <CheckCheck size={12} className="text-white/35 shrink-0" />
                ) : (
                  <Check size={11} className="text-white/30 shrink-0" />
                )
              )}
              {previewIcon}
              <p className="text-[11px] text-white/45 truncate">{preview}</p>
            </>
          )}
        </div>

        {other?.currentlyPlaying && !typingText && (
          <div className="flex items-center gap-1 mt-0.5">
            <span className="flex gap-0.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="inline-block w-0.5 bg-pink-400 rounded-full animate-pulse"
                  style={{ height: `${5 + i * 3}px`, animationDelay: `${i * 150}ms` }}
                />
              ))}
            </span>
            <span className="text-[10px] text-pink-400/90 truncate">{other.currentlyPlaying.title}</span>
          </div>
        )}
      </div>
    </button>
  );
};
