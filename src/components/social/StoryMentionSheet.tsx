import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Search, Check, X } from 'lucide-react';
import type { SocialUser } from './SocialTypes';

interface StoryMentionSheetProps {
  contacts: SocialUser[];
  mode: 'hidden' | 'sticker';
  selectedIds: string[];
  allowRepost: boolean;
  onToggleRepost: (val: boolean) => void;
  onConfirmHidden: (userIds: string[]) => void;
  onPickStickerFriend: (friend: SocialUser) => void;
  onClose: () => void;
}

export const StoryMentionSheet: React.FC<StoryMentionSheetProps> = ({
  contacts,
  mode,
  selectedIds,
  allowRepost,
  onToggleRepost,
  onConfirmHidden,
  onPickStickerFriend,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [draftIds, setDraftIds] = useState<string[]>(selectedIds);

  const q = query.trim().toLowerCase();
  const filtered = contacts.filter((c) => {
    if (!q) return true;
    return (
      (c.displayName || '').toLowerCase().includes(q) ||
      (c.username || '').toLowerCase().includes(q)
    );
  });

  const toggleId = (id: string) => {
    setDraftIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute inset-x-0 bottom-0 z-50 max-h-[76%] bg-[#121218]/98 backdrop-blur-lg border-t border-white/15 rounded-t-3xl flex flex-col overflow-hidden shadow-[0_-24px_60px_rgba(0,0,0,0.9)]"
    >
      {/* Handle + Search */}
      <div className="pt-2.5 pb-3 px-4 shrink-0 space-y-3 border-b border-white/[0.08]">
        <div className="w-10 h-1 rounded-full bg-white/25 mx-auto" />
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 bg-white/[0.08] border border-white/10 rounded-xl px-3 py-2">
            <Search size={14} className="text-white/45 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search friends..."
              className="flex-1 bg-transparent text-xs text-white placeholder-white/40 outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/15 flex items-center justify-center text-white/75 hover:text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
        <p className="text-[11px] text-white/55 text-center leading-snug">
          {mode === 'hidden'
            ? "People added here will be mentioned in your story but their username won't be visible."
            : 'Pick a friend to add a clickable @mention sticker on your story.'}
        </p>
      </div>

      {/* Friends List */}
      <div className="flex-1 overflow-y-auto story-dark-scroll px-3 py-2 space-y-1">
        {filtered.length === 0 ? (
          <p className="text-xs text-white/45 text-center py-8">
            {contacts.length === 0
              ? 'Add friends in Contacts first to mention them in stories.'
              : 'No matching friends found.'}
          </p>
        ) : (
          filtered.map((friend) => {
            const checked = draftIds.includes(friend.id);
            const handle = friend.username || friend.displayName.toLowerCase().replace(/\s+/g, '');
            return (
              <button
                key={friend.id}
                type="button"
                onClick={() => {
                  if (mode === 'sticker') onPickStickerFriend(friend);
                  else toggleId(friend.id);
                }}
                className={`w-full px-2.5 py-2 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-colors ${
                  checked && mode === 'hidden'
                    ? 'bg-pink-500/15'
                    : 'hover:bg-white/[0.07]'
                }`}
              >
                <div className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-pink-500 to-purple-600 flex items-center justify-center text-sm font-bold text-white shrink-0">
                  {friend.avatarUrl ? (
                    <img
                      src={friend.avatarUrl}
                      alt={friend.displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (friend.displayName || 'U')[0].toUpperCase()
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-white truncate">@{handle}</p>
                  <p className="text-[11px] text-white/50 truncate">{friend.displayName}</p>
                </div>
                {mode === 'hidden' ? (
                  <div
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${
                      checked
                        ? 'bg-gradient-to-r from-pink-500 to-purple-600 border-pink-400 text-white'
                        : 'border-white/30 bg-transparent'
                    }`}
                  >
                    {checked && <Check size={13} strokeWidth={3} />}
                  </div>
                ) : (
                  <span className="text-[10px] font-bold text-pink-300 bg-pink-500/15 border border-pink-400/30 px-2.5 py-1 rounded-full shrink-0">
                    Tag
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Footer Toggle + Add Button (Hidden Mentions Mode) */}
      {mode === 'hidden' && (
        <div className="px-4 py-3 border-t border-white/[0.08] bg-black/40 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-white/85 font-medium leading-tight">
              Allow people you mention to add this to their story
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={allowRepost}
              onClick={() => onToggleRepost(!allowRepost)}
              className={`w-11 h-6 rounded-full relative transition-colors cursor-pointer shrink-0 ${
                allowRepost ? 'bg-gradient-to-r from-pink-500 to-purple-600' : 'bg-white/15'
              }`}
            >
              <span
                className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
                  allowRepost ? 'left-[22px]' : 'left-0.5'
                }`}
              />
            </button>
          </div>
          <button
            type="button"
            onClick={() => onConfirmHidden(draftIds)}
            className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-pink-500 to-purple-600 hover:brightness-110 active:scale-[0.98] text-white font-bold text-xs cursor-pointer shadow-[0_6px_20px_rgba(236,72,153,0.35)] transition-all"
          >
            {draftIds.length > 0 ? `Add (${draftIds.length} selected)` : 'Add'}
          </button>
        </div>
      )}
    </motion.div>
  );
};
