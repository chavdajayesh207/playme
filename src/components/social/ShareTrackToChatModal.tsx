import React, { useMemo, useState } from 'react';
import { X, Search, Send, Check, Loader2, Users, MessageCircle, Music2 } from 'lucide-react';
import { useSocial } from './SocialContext';
import { useAuth } from '../AuthContext';
import type { Track } from '../../types';
import type { SharedTrack } from './SocialTypes';

interface ShareTrackToChatModalProps {
  track: Track | null;
  onClose: () => void;
  onOpenChat?: () => void;
}

export const ShareTrackToChatModal: React.FC<ShareTrackToChatModalProps> = ({
  track,
  onClose,
  onOpenChat,
}) => {
  const { user } = useAuth();
  const { chats, contacts, sendMusicMessage, createDMChat, requestOpenChat } = useSocial();
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [sentKeys, setSentKeys] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const sharedTrack: SharedTrack | null = useMemo(() => {
    if (!track) return null;
    return {
      id: track.id,
      title: track.title || 'Untitled Track',
      artist: track.artist || 'Unknown Artist',
      album: track.album || undefined,
      coverUrl:
        track.coverUrl ||
        'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=400&auto=format&fit=crop&q=60',
      duration: Number(track.duration) || 0,
      url: track.url && !track.url.startsWith('blob:') ? track.url : undefined,
      youtubeId: track.youtubeId || undefined,
      isYoutube: !!track.isYoutube,
    };
  }, [track]);

  const targets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<{
      key: string;
      kind: 'chat' | 'contact';
      id: string;
      name: string;
      subtitle: string;
      avatarUrl?: string;
      isGroup?: boolean;
      online?: boolean;
    }> = [];

    const dmPeerIds = new Set<string>();

    for (const chat of chats || []) {
      const otherMembers = (chat.members || []).filter((m) => m.id !== user?.id);
      if (chat.type === 'direct' && otherMembers[0]) {
        dmPeerIds.add(otherMembers[0].id);
      }
      const name =
        chat.type === 'group'
          ? chat.name || 'Group Chat'
          : otherMembers[0]?.displayName || chat.name || 'Direct Chat';
      const avatarUrl =
        chat.type === 'group' ? chat.avatarUrl : otherMembers[0]?.avatarUrl;
      const online = chat.type === 'direct' ? !!otherMembers[0]?.isOnline : false;
      const subtitle =
        chat.type === 'group'
          ? `${(chat.members || []).length} members`
          : online
            ? 'Online'
            : otherMembers[0]?.email || 'Direct message';

      if (!q || name.toLowerCase().includes(q) || subtitle.toLowerCase().includes(q)) {
        list.push({
          key: `chat:${chat.id}`,
          kind: 'chat',
          id: chat.id,
          name,
          subtitle,
          avatarUrl,
          isGroup: chat.type === 'group',
          online,
        });
      }
    }

    for (const contact of contacts || []) {
      if (dmPeerIds.has(contact.id)) continue;
      const name = contact.displayName || contact.email || 'Friend';
      const subtitle = contact.isOnline ? 'Online' : contact.email || 'Friend';
      if (!q || name.toLowerCase().includes(q) || subtitle.toLowerCase().includes(q)) {
        list.push({
          key: `contact:${contact.id}`,
          kind: 'contact',
          id: contact.id,
          name,
          subtitle,
          avatarUrl: contact.avatarUrl,
          online: !!contact.isOnline,
        });
      }
    }

    return list;
  }, [chats, contacts, query, user?.id]);

  if (!track || !sharedTrack) return null;

  const handleSend = async (target: (typeof targets)[number]) => {
    if (!user) {
      window.dispatchEvent(new CustomEvent('open-auth-modal'));
      onClose();
      return;
    }
    setError(null);
    setSendingKey(target.key);
    try {
      let chatId = target.id;
      if (target.kind === 'contact') {
        chatId = await createDMChat(target.id);
      }
      await sendMusicMessage(chatId, sharedTrack, note.trim() || undefined);
      setSentKeys((prev) => ({ ...prev, [target.key]: true }));
    } catch (err: any) {
      setError(err?.message || 'Failed to share song. Please try again.');
    } finally {
      setSendingKey(null);
    }
  };

  const formatDuration = (sec?: number) => {
    const s = Math.max(0, Math.floor(sec || 0));
    if (!s) return '';
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  const anySent = Object.keys(sentKeys).length > 0;

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-[#140e18]/95 border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-pink-500/20 border border-pink-500/30 flex items-center justify-center text-pink-400">
              <Send size={15} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white leading-tight">Share to Chat</h3>
              <p className="text-[11px] text-white/45 leading-tight">Send this song to friends or groups</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-white/50 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Song Preview */}
        <div className="px-5 py-3 bg-white/[0.03] border-b border-white/10 flex items-center gap-3">
          <img
            src={sharedTrack.coverUrl}
            alt={sharedTrack.title}
            className="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/10"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">{sharedTrack.title}</p>
            <p className="text-[11px] text-white/55 truncate mt-0.5">
              {sharedTrack.artist}
              {sharedTrack.duration > 0 ? ` • ${formatDuration(sharedTrack.duration)}` : ''}
            </p>
          </div>
          <Music2 size={16} className="text-pink-400/70 shrink-0" />
        </div>

        {!user ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-xs text-white/65">Sign in to share music directly with friends on PlayMe.</p>
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('open-auth-modal'));
                onClose();
              }}
              className="px-5 py-2 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 text-white text-xs font-bold cursor-pointer hover:brightness-110 transition-all"
            >
              Sign In
            </button>
          </div>
        ) : (
          <>
            {/* Optional note + search */}
            <div className="px-5 pt-3 pb-2 space-y-2">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Write a message (optional)..."
                className="w-full px-3.5 py-2 rounded-xl bg-white/[0.05] border border-white/10 focus:border-pink-500/50 text-xs text-white placeholder-white/35 outline-none transition-colors"
              />
              <div className="relative">
                <Search size={13} className="absolute left-3 top-2.5 text-white/35" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search friends or group chats..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-black/30 border border-white/10 focus:border-white/25 text-xs text-white placeholder-white/35 outline-none transition-colors"
                />
              </div>
              {error && <p className="text-[11px] text-red-400 px-1">{error}</p>}
            </div>

            {/* Targets list */}
            <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1">
              {targets.length === 0 ? (
                <div className="py-8 text-center text-xs text-white/45 flex flex-col items-center gap-2">
                  <MessageCircle size={22} className="opacity-35" />
                  <p>{query ? 'No matching chats or friends found.' : 'No chats or friends yet. Add friends in Contacts!'}</p>
                </div>
              ) : (
                targets.map((target) => {
                  const isSending = sendingKey === target.key;
                  const isSent = !!sentKeys[target.key];
                  return (
                    <div
                      key={target.key}
                      className="flex items-center gap-3 px-2.5 py-2 rounded-2xl hover:bg-white/[0.05] transition-colors"
                    >
                      <div className="relative w-10 h-10 rounded-full bg-white/10 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                        {target.avatarUrl ? (
                          <img src={target.avatarUrl} alt={target.name} className="w-full h-full object-cover" />
                        ) : target.isGroup ? (
                          <Users size={16} className="text-purple-300" />
                        ) : (
                          <span className="text-xs font-bold text-pink-300 uppercase">
                            {target.name.slice(0, 2)}
                          </span>
                        )}
                        {target.online && (
                          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#140e18]" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white truncate">{target.name}</p>
                        <p className="text-[10.5px] text-white/45 truncate">{target.subtitle}</p>
                      </div>

                      <button
                        type="button"
                        disabled={isSending || isSent}
                        onClick={() => void handleSend(target)}
                        className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer disabled:cursor-default ${
                          isSent
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-pink-500 hover:bg-pink-400 text-white shadow-sm shadow-pink-500/30'
                        }`}
                      >
                        {isSending ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : isSent ? (
                          <>
                            <Check size={12} />
                            <span>Sent</span>
                          </>
                        ) : (
                          <>
                            <Send size={11} />
                            <span>Send</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {anySent && (
              <div className="px-5 py-3 border-t border-white/10 flex items-center justify-between bg-white/[0.02]">
                <span className="text-[11px] text-emerald-300 font-medium">Shared to PlayMe Chat</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenChat) onOpenChat();
                    else requestOpenChat();
                  }}
                  className="text-[11px] font-bold text-pink-400 hover:text-pink-300 cursor-pointer"
                >
                  Open Chats →
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
