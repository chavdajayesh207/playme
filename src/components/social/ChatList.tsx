import React, { useState, useEffect } from 'react';
import { Bell, BellOff, Check, Headphones, Loader2, Plus, Search, Users, Volume2, VolumeX, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { Chat, SocialUser } from './SocialTypes';
import { ChatItem } from './ChatItem';
import { StoriesRail } from './StoriesRail';
import { useSocial } from './SocialContext';

interface ChatListProps {
  chats: Chat[];
  activeId: string | null;
  me: SocialUser | null;
  onSelect: (chatId: string) => void;
}

const NewChatModal: React.FC<{
  onClose: () => void;
  onCreated: (chatId: string) => void;
}> = ({ onClose, onCreated }) => {
  const { contacts, discoverable, searchUsers, createDMChat, createGroupChat } = useSocial();
  const [mode, setMode] = useState<'dm' | 'group'>('dm');
  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<SocialUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!searchQ.trim()) {
      setSearchResults([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await searchUsers(searchQ);
        setSearchResults(res);
      } catch {
        setSearchResults([]);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchQ, searchUsers]);

  const candidates = searchQ.trim()
    ? searchResults
    : [...contacts, ...discoverable.filter((d) => !contacts.some((c) => c.id === d.id))];

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleStartDM = async (userId: string) => {
    setBusy(true);
    setErr(null);
    try {
      const id = await createDMChat(userId);
      onCreated(id);
      onClose();
    } catch (e: any) {
      setErr(e.message || 'Could not start chat');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim()) { setErr('Enter a group name'); return; }
    if (selectedIds.length === 0) { setErr('Select at least one member'); return; }
    setBusy(true);
    setErr(null);
    try {
      const id = await createGroupChat(groupName.trim(), selectedIds);
      onCreated(id);
      onClose();
    } catch (e: any) {
      setErr(e.message || 'Could not create group');
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 12 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#0f1320] border border-white/15 rounded-3xl overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h3 className="text-white font-bold text-[16px]">New Conversation</h3>
          <button onClick={onClose} className="text-white/40 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-1.5 bg-white/[0.04] p-1 rounded-xl border border-white/[0.06]">
            {(['dm', 'group'] as const).map((m) => (
              <button
                key={m}
                onClick={() => { setMode(m); setErr(null); }}
                className={`py-1.5 rounded-lg text-[12px] font-bold transition-all ${
                  mode === m
                    ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white'
                    : 'text-white/50 hover:text-white'
                }`}
              >
                {m === 'dm' ? 'Direct Chat' : 'New Group'}
              </button>
            ))}
          </div>

          {mode === 'group' && (
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name (e.g. Night Vibes)..."
              className="w-full bg-white/[0.06] border border-white/10 focus:border-pink-500/40 rounded-xl px-3.5 py-2.5 text-[13px] text-white placeholder-white/30 outline-none"
            />
          )}

          <div className="flex items-center gap-2 bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2">
            <Search size={14} className="text-white/35 shrink-0" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search registered PlayMe users..."
              className="bg-transparent text-[13px] text-white placeholder-white/30 outline-none flex-1"
            />
          </div>

          {err && (
            <p className="text-[12px] text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2">{err}</p>
          )}

          <div className="max-h-64 overflow-y-auto custom-scrollbar space-y-1">
            {candidates.length === 0 ? (
              <p className="text-center text-white/35 text-[12px] py-8">
                No registered users found yet. Invite friends from the Contacts tab.
              </p>
            ) : (
              candidates.map((u) => {
                const selected = selectedIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    disabled={busy}
                    onClick={() => (mode === 'dm' ? handleStartDM(u.id) : toggleSelect(u.id))}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl border transition-all text-left ${
                      selected
                        ? 'bg-pink-500/15 border-pink-500/35'
                        : 'hover:bg-white/[0.06] border-transparent'
                    }`}
                  >
                    <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${u.avatarColor} flex items-center justify-center text-white font-bold text-xs overflow-hidden shrink-0`}>
                      {u.avatarUrl ? <img src={u.avatarUrl} alt="" className="w-full h-full object-cover" /> : u.displayName[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-[13px] font-semibold truncate">{u.displayName}</p>
                      <p className="text-white/40 text-[11px] truncate">@{u.username}{u.email ? ` · ${u.email}` : ''}</p>
                    </div>
                    {mode === 'group' && (
                      <div className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                        selected ? 'bg-pink-500 border-pink-400 text-white' : 'border-white/25'
                      }`}>
                        {selected && <Check size={12} />}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {mode === 'group' && (
            <button
              onClick={handleCreateGroup}
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 disabled:opacity-50 text-white text-[13px] font-bold flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Users size={15} />}
              Create Group ({selectedIds.length})
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

export const ChatList: React.FC<ChatListProps> = ({ chats, activeId, me, onSelect }) => {
  const { typingUsers, notificationsEnabled, requestNotificationPermission, soundEnabled, setSoundEnabled, getDisplayName, liveRooms, joinRoom, activeRoom, setRoomMinimized } = useSocial();
  const [query, setQuery] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);

  useEffect(() => {
    const openNewChat = () => setShowNewChat(true);
    window.addEventListener('playme-open-new-chat', openNewChat);
    return () => window.removeEventListener('playme-open-new-chat', openNewChat);
  }, []);

  const filtered = chats.filter((c) => {
    const name = c.type === 'group' ? c.name : getDisplayName(c.members[0]);
    return name?.toLowerCase().includes(query.toLowerCase());
  });

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-3 shrink-0">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-white text-[18px] font-bold tracking-tight">Chats</h2>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/10 text-white/50 hover:text-white transition-colors"
              title={soundEnabled ? 'Mute message sound' : 'Unmute message sound'}
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
            <button
              onClick={() => requestNotificationPermission()}
              className={`p-2 rounded-xl transition-colors ${
                notificationsEnabled
                  ? 'bg-pink-500/15 text-pink-400'
                  : 'bg-white/[0.04] hover:bg-white/10 text-white/50 hover:text-white'
              }`}
              title={notificationsEnabled ? 'Desktop notifications enabled' : 'Enable desktop notifications'}
            >
              {notificationsEnabled ? <Bell size={15} /> : <BellOff size={15} />}
            </button>
            <button
              onClick={() => setShowNewChat(true)}
              className="p-2 rounded-xl bg-gradient-to-r from-pink-500/25 to-purple-600/25 hover:from-pink-500/40 hover:to-purple-600/40 border border-pink-500/30 text-pink-200 transition-colors"
              title="New chat or group"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-white/[0.06] border border-white/10 focus-within:border-pink-500/35 rounded-xl px-3 py-2 transition-colors">
          <Search size={14} className="text-white/30 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations..."
            className="bg-transparent text-[13px] text-white placeholder-white/30 outline-none flex-1"
          />
        </div>
      </div>

      {/* PlayMe Stories & Music Notes (directly above conversations list) */}
      <StoriesRail />

      {/* Active Live Listening Rooms (1-tap join!) */}
      {liveRooms.length > 0 && (
        <div className="px-3 pt-2 pb-1 space-y-1.5 shrink-0">
          {liveRooms.slice(0, 3).map((room) => {
            const isIn = activeRoom?.id === room.id;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => (isIn ? setRoomMinimized(false) : joinRoom(room))}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-gradient-to-r from-pink-500/18 via-purple-500/15 to-[#00f2ff]/12 border border-pink-500/30 hover:border-pink-400/55 text-left transition-all cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-pink-500 to-purple-600 flex items-center justify-center text-white shrink-0">
                  <Headphones size={14} className="animate-pulse" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-[12px] font-bold truncate leading-tight">{room.name}</p>
                  <p className="text-pink-200/80 text-[10px] truncate leading-tight">
                    {room.track?.title ? `🎵 ${room.track.title}` : 'Live room'} · {Array.isArray(room.members) ? room.members.length : 1} listening
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-pink-500 text-white text-[10px] font-bold shrink-0">
                  {isIn ? 'Open' : 'Join'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 pb-4 pt-2 space-y-0.5 custom-scrollbar">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center mb-3">
              <Users size={22} className="text-pink-400/70" />
            </div>
            <p className="text-white/60 text-[13px] font-medium">No conversations yet</p>
            <p className="text-white/30 text-[11px] mt-1">Tap + to start a DM or create a group chat</p>
          </div>
        ) : (
          filtered.map((chat) => {
            const typers = typingUsers[chat.id] || [];
            const typingText =
              typers.length > 0
                ? typers.length === 1
                  ? `${typers[0].displayName} is typing...`
                  : `${typers.length} people typing...`
                : undefined;
            return (
              <ChatItem
                key={chat.id}
                chat={chat}
                isActive={chat.id === activeId}
                me={me}
                typingText={typingText}
                displayNameOverride={chat.type === 'dm' ? getDisplayName(chat.members[0]) : undefined}
                onClick={() => onSelect(chat.id)}
              />
            );
          })
        )}
      </div>

      <AnimatePresence>
        {showNewChat && (
          <NewChatModal
            onClose={() => setShowNewChat(false)}
            onCreated={(chatId) => onSelect(chatId)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
