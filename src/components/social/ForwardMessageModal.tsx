import React, { useMemo, useState } from 'react';
import { X, Search, Forward, Check, Send } from 'lucide-react';
import { useSocial } from './SocialContext';

interface ForwardMessageModalProps {
  isOpen: boolean;
  messageCount: number;
  onClose: () => void;
  onConfirm: (targetChatIds: string[]) => Promise<void>;
}

export const ForwardMessageModal: React.FC<ForwardMessageModalProps> = ({
  isOpen,
  messageCount,
  onClose,
  onConfirm,
}) => {
  const { chats, contacts, me, createDMChat } = useSocial();
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const items = useMemo(() => {
    const seenUsers = new Set<string>();
    const list: Array<{ key: string; chatId?: string; userId?: string; title: string; subtitle: string; avatarUrl?: string; avatarColor?: string }> = [];

    for (const c of chats) {
      if (c.type === 'group') {
        list.push({
          key: `chat:${c.id}`,
          chatId: c.id,
          title: c.name || 'Group Chat',
          subtitle: `${c.members.length} members`,
          avatarUrl: c.groupAvatarUrl,
        });
      } else {
        const other = c.members.find((m) => m.id !== me?.id) || c.members[0];
        if (!other) continue;
        seenUsers.add(other.id);
        list.push({
          key: `chat:${c.id}`,
          chatId: c.id,
          userId: other.id,
          title: other.displayName,
          subtitle: other.username ? `@${other.username}` : 'Chat',
          avatarUrl: other.avatarUrl,
          avatarColor: other.avatarColor,
        });
      }
    }

    for (const friend of contacts) {
      if (seenUsers.has(friend.id)) continue;
      list.push({
        key: `user:${friend.id}`,
        userId: friend.id,
        title: friend.displayName,
        subtitle: friend.username ? `@${friend.username}` : 'Friend',
        avatarUrl: friend.avatarUrl,
        avatarColor: friend.avatarColor,
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (i) => i.title.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q)
    );
  }, [chats, contacts, me?.id, query]);

  if (!isOpen) return null;

  const toggle = (key: string) => {
    setSelectedIds((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleSend = async () => {
    if (selectedIds.length === 0 || sending) return;
    setSending(true);
    try {
      const targetChatIds: string[] = [];
      for (const key of selectedIds) {
        if (key.startsWith('chat:')) {
          targetChatIds.push(key.slice(5));
        } else if (key.startsWith('user:')) {
          const userId = key.slice(5);
          const createdChatId = await createDMChat(userId);
          if (createdChatId) targetChatIds.push(createdChatId);
        }
      }
      if (targetChatIds.length > 0) {
        await onConfirm(targetChatIds);
      }
      setSelectedIds([]);
      setQuery('');
      onClose();
    } catch (e) {
      console.error(e);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[220] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#0f0b18]/98 border border-white/15 rounded-t-3xl sm:rounded-3xl shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[82dvh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-300">
              <Forward size={16} />
            </div>
            <div>
              <h3 className="text-white font-bold text-base leading-tight">Forward to...</h3>
              <p className="text-[11px] text-white/45">
                {messageCount} {messageCount === 1 ? 'message' : 'messages'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-white/70 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-3 border-b border-white/5">
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search friends or chats..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black/50 border border-white/10 focus:border-[#00f2ff]/50 text-sm text-white placeholder-white/35 outline-none"
            />
          </div>
        </div>

        {/* Chat/Friend List */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1 custom-scroll">
          {items.length === 0 ? (
            <p className="text-center text-white/40 text-sm py-10">No chats or friends found.</p>
          ) : (
            items.map((item) => {
              const checked = selectedIds.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggle(item.key)}
                  className={`w-full px-3 py-2.5 rounded-2xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    checked ? 'bg-purple-500/15 border border-purple-500/35' : 'hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-white font-bold text-sm bg-gradient-to-br ${
                      item.avatarColor || 'from-pink-500 to-purple-600'
                    }`}
                  >
                    {item.avatarUrl ? (
                      <img src={item.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      item.title.slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate">{item.title}</p>
                    <p className="text-[11px] text-white/45 truncate">{item.subtitle}</p>
                  </div>
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center border transition-all shrink-0 ${
                      checked
                        ? 'bg-emerald-500 border-emerald-400 text-white'
                        : 'border-white/25 bg-black/30'
                    }`}
                  >
                    {checked && <Check size={14} strokeWidth={3} />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-white/10 bg-black/40">
          <button
            type="button"
            disabled={selectedIds.length === 0 || sending}
            onClick={handleSend}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-indigo-500 hover:brightness-110 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Send size={15} />
            {sending
              ? 'Forwarding...'
              : selectedIds.length > 0
              ? `Forward to ${selectedIds.length} ${selectedIds.length === 1 ? 'chat' : 'chats'}`
              : 'Select a chat'}
          </button>
        </div>
      </div>
    </div>
  );
};
