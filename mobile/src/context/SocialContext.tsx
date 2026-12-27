import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiRequest, uploadBinaryFile } from '../lib/api';
import { useAuth } from './AuthContext';
import { usePlayer } from './PlayerContext';
import type {
  Chat,
  Message,
  SocialUser,
  FriendRequest,
  OutgoingFriendRequest,
  ContactMatchResult,
  Track,
  SharedPlaylist,
  SharedMusicLink,
} from '../lib/types';

interface SocialContextType {
  me: SocialUser | null;
  chats: Chat[];
  friends: SocialUser[];
  friendRequests: FriendRequest[];
  outgoingRequests: OutgoingFriendRequest[];
  discoverable: SocialUser[];
  typingUsers: Record<string, Array<{ userId: string; displayName: string }>>;
  totalUnread: number;
  loading: boolean;
  activeChatId: string | null;
  setActiveChatId: (id: string | null) => void;
  refreshSocial: () => Promise<void>;
  sendMessage: (chatId: string, text: string, replyTo?: string) => Promise<void>;
  sendMusicMessage: (chatId: string, track: Track) => Promise<void>;
  sendPlaylistMessage: (chatId: string, playlist: SharedPlaylist) => Promise<void>;
  sendMusicLinkMessage: (chatId: string, musicLink: SharedMusicLink) => Promise<void>;
  fetchMusicLinkPreview: (url: string) => Promise<SharedMusicLink>;
  sendFileMessage: (
    chatId: string,
    uri: string,
    fileName: string,
    mimeType: string,
    kind?: 'voice',
    durationSec?: number,
    caption?: string
  ) => Promise<void>;
  loadOlderMessages: (chatId: string) => Promise<boolean>;
  toggleReaction: (chatId: string, messageId: string, emoji: string) => Promise<void>;
  deleteMessage: (chatId: string, messageId: string) => Promise<void>;
  markChatRead: (chatId: string) => Promise<void>;
  sendTyping: (chatId: string) => void;
  sendStopTyping: (chatId: string) => void;
  searchUsers: (q: string) => Promise<SocialUser[]>;
  sendFriendRequest: (toUserId: string) => Promise<void>;
  acceptFriendRequest: (requestId: string) => Promise<void>;
  declineFriendRequest: (requestId: string) => Promise<void>;
  removeFriend: (userId: string) => Promise<void>;
  matchContacts: (contacts: Array<{ name?: string; email?: string; phone?: string }>) => Promise<ContactMatchResult>;
  createInvite: (contact: { name?: string; email?: string; phone?: string }) => Promise<{ inviteUrl: string }>;
  createDMChat: (userId: string) => Promise<string>;
  createGroupChat: (name: string, memberIds: string[]) => Promise<string>;
  updateProfile: (updates: { displayName?: string; username?: string; bio?: string; phoneNumber?: string }) => Promise<void>;
  uploadAvatar: (uri: string, fileName: string, mimeType: string) => Promise<void>;
  getUserById: (id: string) => SocialUser | undefined;
}

const SocialContext = createContext<SocialContextType | null>(null);

export const SocialProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, serverUrl } = useAuth();
  const { currentTrack } = usePlayer();

  const [me, setMe] = useState<SocialUser | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [friends, setFriends] = useState<SocialUser[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<OutgoingFriendRequest[]>([]);
  const [discoverable, setDiscoverable] = useState<SocialUser[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, Array<{ userId: string; displayName: string }>>>({});
  const [loading, setLoading] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const activeChatRef = useRef<string | null>(null);
  const typingTimers = useRef<Map<string, any>>(new Map());
  useEffect(() => { activeChatRef.current = activeChatId; }, [activeChatId]);

  const refreshSocial = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await apiRequest('/api/social/bootstrap');
      setMe(data.me || null);
      setChats(data.chats || []);
      setFriends(data.friends || []);
      setFriendRequests(data.incomingRequests || []);
      setOutgoingRequests(data.outgoingRequests || []);
      setDiscoverable(data.discoverable || []);
    } catch {
      // handled gracefully when offline
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!user || !token) {
      setMe(null);
      setChats([]);
      setFriends([]);
      setFriendRequests([]);
      setOutgoingRequests([]);
      setDiscoverable([]);
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }

    refreshSocial();

    const s = io(serverUrl, {
      path: '/social-ws',
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketRef.current = s;

    s.on('new_message', ({ chatId, message }: { chatId: string; message: Message }) => {
      const isMine = message.senderId === user.uid;
      const viewing = activeChatRef.current === chatId;
      let found = false;

      setChats((prev) => {
        const idx = prev.findIndex((c) => c.id === chatId);
        if (idx === -1) return prev;
        found = true;
        const target = prev[idx];
        if (target.messages.some((m) => m.id === message.id)) return prev;
        const updated: Chat = {
          ...target,
          messages: [...target.messages, message],
          lastMessage: message,
          unreadCount: isMine || viewing ? 0 : (target.unreadCount || 0) + 1,
          updatedAt: message.createdAt,
        };
        return [updated, ...prev.filter((_, i) => i !== idx)];
      });

      if (!found) refreshSocial();
      if (!isMine && viewing) s.emit('mark_read', { chatId });
    });

    s.on('chat_created', ({ chat }: { chat: Chat }) => {
      setChats((prev) => (prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev]));
    });
    s.on('chat_updated', ({ chat }: { chat: Chat }) => {
      setChats((prev) => prev.map((c) => (c.id === chat.id ? chat : c)));
    });

    s.on('typing', ({ chatId, userId, displayName }: { chatId: string; userId: string; displayName: string }) => {
      const key = `${chatId}:${userId}`;
      clearTimeout(typingTimers.current.get(key));
      setTypingUsers((prev) => {
        const list = prev[chatId] || [];
        if (list.some((t) => t.userId === userId)) return prev;
        return { ...prev, [chatId]: [...list, { userId, displayName }] };
      });
      typingTimers.current.set(
        key,
        setTimeout(() => {
          setTypingUsers((prev) => ({
            ...prev,
            [chatId]: (prev[chatId] || []).filter((t) => t.userId !== userId),
          }));
        }, 3500)
      );
    });

    s.on('stop_typing', ({ chatId, userId }: { chatId: string; userId: string }) => {
      const key = `${chatId}:${userId}`;
      clearTimeout(typingTimers.current.get(key));
      setTypingUsers((prev) => ({
        ...prev,
        [chatId]: (prev[chatId] || []).filter((t) => t.userId !== userId),
      }));
    });

    s.on('messages_delivered', ({ chatId, messageIds, recipientId }: any) => {
      const ids = new Set<string>(messageIds);
      setChats((prev) =>
        prev.map((c) =>
          c.id !== chatId
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  ids.has(m.id)
                    ? { ...m, deliveredTo: Array.from(new Set([...m.deliveredTo, recipientId])), status: m.status === 'read' ? 'read' : 'delivered' }
                    : m
                ),
              }
        )
      );
    });

    s.on('messages_read', ({ chatId, messageIds, readerId }: any) => {
      const ids = new Set<string>(messageIds);
      setChats((prev) =>
        prev.map((c) =>
          c.id !== chatId
            ? c
            : {
                ...c,
                unreadCount: readerId === user.uid ? 0 : c.unreadCount,
                messages: c.messages.map((m) =>
                  ids.has(m.id)
                    ? { ...m, readBy: Array.from(new Set([...m.readBy, readerId])), status: 'read', isRead: true }
                    : m
                ),
              }
        )
      );
    });

    s.on('message_reaction', ({ chatId, messageId, reactions }: any) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id !== chatId ? c : { ...c, messages: c.messages.map((m) => (m.id === messageId ? { ...m, reactions } : m)) }
        )
      );
    });

    s.on('message_deleted', ({ chatId, messageId }: any) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id !== chatId
            ? c
            : { ...c, messages: c.messages.map((m) => (m.id === messageId ? { ...m, deleted: true, text: 'This message was deleted' } : m)) }
        )
      );
    });

    s.on('presence_update', ({ userId, isOnline, lastSeen }: any) => {
      const patch = (u: SocialUser) => (u.id === userId ? { ...u, isOnline, lastSeen: lastSeen || u.lastSeen } : u);
      setFriends((prev) => prev.map(patch));
      setDiscoverable((prev) => prev.map(patch));
      setChats((prev) => prev.map((c) => ({ ...c, members: c.members.map(patch) })));
    });

    s.on('now_playing_update', ({ userId, currentlyPlaying }: any) => {
      const patch = (u: SocialUser) => (u.id === userId ? { ...u, currentlyPlaying } : u);
      setFriends((prev) => prev.map(patch));
      setChats((prev) => prev.map((c) => ({ ...c, members: c.members.map(patch) })));
    });

    s.on('friend_request_received', (req: FriendRequest) => {
      setFriendRequests((prev) => (prev.some((r) => r.id === req.id) ? prev : [req, ...prev]));
    });

    s.on('friend_request_updated', ({ id, status, user: other }: any) => {
      setOutgoingRequests((prev) => prev.filter((r) => r.id !== id));
      setFriendRequests((prev) => prev.filter((r) => r.id !== id));
      if (status === 'accepted' && other) {
        setFriends((prev) => (prev.some((f) => f.id === other.id) ? prev : [other, ...prev]));
        setDiscoverable((prev) => prev.filter((u) => u.id !== other.id));
      }
    });

    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, [user?.uid, token, serverUrl, refreshSocial]);

  // Share currently playing track over Socket.IO
  useEffect(() => {
    if (!currentTrack || !socketRef.current?.connected) return;
    socketRef.current.emit('now_playing', {
      title: currentTrack.title,
      artist: currentTrack.artist,
      trackId: currentTrack.id,
      coverUrl: currentTrack.coverUrl,
      youtubeId: currentTrack.youtubeId,
    });
  }, [currentTrack?.id]);

  const totalUnread = chats.reduce((s, c) => s + (c.unreadCount || 0), 0);

  const appendMessage = (chatId: string, message: Message) => {
    setChats((prev) =>
      prev.map((c) =>
        c.id !== chatId || c.messages.some((m) => m.id === message.id)
          ? c
          : { ...c, messages: [...c.messages, message], lastMessage: message, unreadCount: 0 }
      )
    );
  };

  const sendMessage = useCallback(async (chatId: string, text: string, replyTo?: string) => {
    const { message } = await apiRequest(`/api/social/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ type: 'text', text, replyTo }),
    });
    appendMessage(chatId, message);
  }, []);

  const sendMusicMessage = useCallback(async (chatId: string, track: Track) => {
    const { message } = await apiRequest(`/api/social/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ type: 'music', track }),
    });
    appendMessage(chatId, message);
  }, []);

  const sendPlaylistMessage = useCallback(async (chatId: string, playlist: SharedPlaylist) => {
    const { message } = await apiRequest(`/api/social/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ type: 'playlist', playlist }),
    });
    appendMessage(chatId, message);
  }, []);

  const sendMusicLinkMessage = useCallback(async (chatId: string, musicLink: SharedMusicLink) => {
    const { message } = await apiRequest(`/api/social/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ type: 'music_link', musicLink }),
    });
    appendMessage(chatId, message);
  }, []);

  const fetchMusicLinkPreview = useCallback(async (url: string) => {
    const { musicLink } = await apiRequest(`/api/social/music/link-preview?url=${encodeURIComponent(url)}`);
    return musicLink as SharedMusicLink;
  }, []);

  const sendFileMessage = useCallback(
    async (chatId: string, uri: string, fileName: string, mimeType: string, kind?: 'voice', durationSec?: number, caption?: string) => {
      const { attachment } = await uploadBinaryFile({
        uri,
        fileName,
        mimeType,
        chatId,
        endpoint: '/api/social/upload',
        kind,
        durationSec,
      });
      const { message } = await apiRequest(`/api/social/chats/${chatId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ type: attachment.kind, text: caption || undefined, attachmentId: attachment.id }),
      });
      appendMessage(chatId, message);
    },
    []
  );

  const loadOlderMessages = useCallback(
    async (chatId: string) => {
      const oldest = chats.find((c) => c.id === chatId)?.messages[0]?.createdAt;
      if (!oldest) return false;
      const { messages, hasMore } = await apiRequest(`/api/social/chats/${chatId}/messages?before=${encodeURIComponent(oldest)}&limit=50`);
      if (messages.length > 0) {
        setChats((prev) =>
          prev.map((c) => {
            if (c.id !== chatId) return c;
            const ids = new Set(c.messages.map((m) => m.id));
            return { ...c, messages: [...messages.filter((m: Message) => !ids.has(m.id)), ...c.messages] };
          })
        );
      }
      return Boolean(hasMore);
    },
    [chats]
  );

  const toggleReaction = useCallback(async (chatId: string, messageId: string, emoji: string) => {
    await apiRequest(`/api/social/chats/${chatId}/messages/${messageId}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
  }, []);

  const deleteMessage = useCallback(async (chatId: string, messageId: string) => {
    await apiRequest(`/api/social/chats/${chatId}/messages/${messageId}`, { method: 'DELETE' });
  }, []);

  const markChatRead = useCallback(async (chatId: string) => {
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c)));
    await apiRequest(`/api/social/chats/${chatId}/read`, { method: 'POST' }).catch(() => {});
  }, []);

  const sendTyping = useCallback((chatId: string) => {
    socketRef.current?.emit('typing', { chatId });
  }, []);

  const sendStopTyping = useCallback((chatId: string) => {
    socketRef.current?.emit('stop_typing', { chatId });
  }, []);

  const searchUsers = useCallback(async (q: string) => {
    if (!q.trim()) return [];
    const { users } = await apiRequest(`/api/social/users/search?q=${encodeURIComponent(q)}`);
    return users as SocialUser[];
  }, []);

  const sendFriendRequest = useCallback(
    async (toUserId: string) => {
      await apiRequest('/api/social/friend-requests', {
        method: 'POST',
        body: JSON.stringify({ toUserId }),
      });
      await refreshSocial();
    },
    [refreshSocial]
  );

  const acceptFriendRequest = useCallback(
    async (requestId: string) => {
      await apiRequest(`/api/social/friend-requests/${requestId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action: 'accepted' }),
      });
      await refreshSocial();
    },
    [refreshSocial]
  );

  const declineFriendRequest = useCallback(async (requestId: string) => {
    await apiRequest(`/api/social/friend-requests/${requestId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action: 'declined' }),
    });
    setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
  }, []);

  const removeFriend = useCallback(async (userId: string) => {
    await apiRequest(`/api/social/friends/${userId}`, { method: 'DELETE' });
    setFriends((prev) => prev.filter((f) => f.id !== userId));
  }, []);

  const matchContacts = useCallback(async (list: Array<{ name?: string; email?: string; phone?: string }>) => {
    return apiRequest<ContactMatchResult>('/api/social/contacts/match', {
      method: 'POST',
      body: JSON.stringify({ contacts: list }),
    });
  }, []);

  const createInvite = useCallback(async (contact: { name?: string; email?: string; phone?: string }) => {
    const res = await apiRequest('/api/social/invites', {
      method: 'POST',
      body: JSON.stringify(contact),
    });
    return { inviteUrl: res.inviteUrl as string };
  }, []);

  const createDMChat = useCallback(async (userId: string) => {
    const { chat } = await apiRequest('/api/social/chats/dm', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
    setChats((prev) => (prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev]));
    return chat.id as string;
  }, []);

  const createGroupChat = useCallback(async (name: string, memberIds: string[]) => {
    const { chat } = await apiRequest('/api/social/chats/group', {
      method: 'POST',
      body: JSON.stringify({ name, memberIds }),
    });
    setChats((prev) => (prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev]));
    return chat.id as string;
  }, []);

  const updateProfile = useCallback(async (updates: { displayName?: string; username?: string; bio?: string; phoneNumber?: string }) => {
    const updated = await apiRequest('/api/social/profile/me', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    setMe(updated);
  }, []);

  const uploadAvatar = useCallback(async (uri: string, fileName: string, mimeType: string) => {
    const res = await uploadBinaryFile({
      uri,
      fileName,
      mimeType,
      endpoint: '/api/social/profile/avatar',
    });
    if (res.profile) setMe(res.profile);
  }, []);

  const getUserById = useCallback(
    (id: string) => {
      if (me && id === me.id) return me;
      return friends.find((f) => f.id === id) || discoverable.find((u) => u.id === id) || chats.flatMap((c) => c.members).find((u) => u.id === id);
    },
    [me, friends, discoverable, chats]
  );

  return (
    <SocialContext.Provider
      value={{
        me,
        chats,
        friends,
        friendRequests,
        outgoingRequests,
        discoverable,
        typingUsers,
        totalUnread,
        loading,
        activeChatId,
        setActiveChatId,
        refreshSocial,
        sendMessage,
        sendMusicMessage,
        sendPlaylistMessage,
        sendMusicLinkMessage,
        fetchMusicLinkPreview,
        sendFileMessage,
        loadOlderMessages,
        toggleReaction,
        deleteMessage,
        markChatRead,
        sendTyping,
        sendStopTyping,
        searchUsers,
        sendFriendRequest,
        acceptFriendRequest,
        declineFriendRequest,
        removeFriend,
        matchContacts,
        createInvite,
        createDMChat,
        createGroupChat,
        updateProfile,
        uploadAvatar,
        getUserById,
      }}
    >
      {children}
    </SocialContext.Provider>
  );
};

export const useSocial = () => {
  const ctx = useContext(SocialContext);
  if (!ctx) throw new Error('useSocial must be used within SocialProvider');
  return ctx;
};
