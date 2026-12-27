import React from 'react';
import { Check, Headphones, MessageCircle, UserMinus, UserPlus } from 'lucide-react';
import type { SocialUser } from './SocialTypes';

interface PersonCardProps {
  user: SocialUser;
  variant?: 'friend' | 'suggestion' | 'listening';
  added?: boolean;
  onMessage?: () => void;
  onAdd?: () => void;
  onRemove?: () => void;
  onJoin?: () => void;
}

export const PersonCard: React.FC<PersonCardProps> = ({
  user,
  variant = 'friend',
  added = false,
  onMessage,
  onAdd,
  onRemove,
  onJoin,
}) => {
  return (
    <div className="flex items-center gap-3 bg-white/[0.04] border border-white/[0.08] rounded-2xl px-4 py-3 hover:bg-white/[0.07] hover:border-pink-500/25 transition-all group">
      <div className="relative shrink-0">
        <div
          className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${user.avatarColor} flex items-center justify-center text-white font-bold text-sm overflow-hidden`}
        >
          {user.avatarUrl ? (
            <img src={user.avatarUrl} alt={user.displayName} className="w-full h-full object-cover" />
          ) : (
            user.displayName[0]?.toUpperCase() || '?'
          )}
        </div>
        {user.isOnline && (
          <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-emerald-400 rounded-full border-2 border-[#0d111c]" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-white font-semibold text-[13px] truncate">{user.displayName}</p>
        <p className="text-white/40 text-[11px] truncate">
          @{user.username}
          {user.email ? ` · ${user.email}` : ''}
        </p>
        {user.currentlyPlaying ? (
          <div className="flex items-center gap-1 mt-0.5">
            <span className="flex gap-0.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="inline-block w-0.5 h-2.5 bg-pink-400 rounded-full animate-pulse"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </span>
            <span className="text-pink-400 text-[10px] truncate">{user.currentlyPlaying.title}</span>
          </div>
        ) : user.bio ? (
          <p className="text-white/35 text-[11px] truncate mt-0.5">{user.bio}</p>
        ) : (
          <p className="text-white/25 text-[11px] mt-0.5">
            {user.isOnline
              ? 'online'
              : user.lastSeen
              ? `last seen ${new Date(user.lastSeen).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
              : 'offline'}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {variant === 'suggestion' && (
          <>
            {onMessage && (
              <button
                onClick={onMessage}
                className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/10 text-white/50 hover:text-white transition-colors"
                title="Message"
              >
                <MessageCircle size={14} />
              </button>
            )}
            <button
              onClick={onAdd}
              disabled={added}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border ${
                added
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-pink-500/15 hover:bg-pink-500/25 border-pink-500/30 text-pink-300'
              }`}
            >
              {added ? (
                <>
                  <Check size={12} /> Sent
                </>
              ) : (
                <>
                  <UserPlus size={12} /> Add
                </>
              )}
            </button>
          </>
        )}

        {(variant === 'friend' || variant === 'listening') && (
          <>
            {onMessage && (
              <button
                onClick={onMessage}
                className="p-2 rounded-xl bg-pink-500/15 hover:bg-pink-500/30 border border-pink-500/25 text-pink-300 transition-colors"
                title="Message"
              >
                <MessageCircle size={14} />
              </button>
            )}
            {user.currentlyPlaying && variant === 'listening' && onJoin && (
              <button
                onClick={onJoin}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 text-purple-300 rounded-xl text-[11px] font-bold transition-all"
              >
                <Headphones size={12} />
                Listen
              </button>
            )}
            {onRemove && (
              <button
                onClick={onRemove}
                className="p-2 rounded-xl bg-white/[0.04] hover:bg-red-500/15 text-white/30 hover:text-red-300 transition-colors opacity-0 group-hover:opacity-100"
                title="Remove friend"
              >
                <UserMinus size={14} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
