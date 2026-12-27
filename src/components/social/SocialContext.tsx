import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { connectSocket, disconnectSocket, getSocket } from '../../lib/socket';
import { useAuth } from '../AuthContext';
import { useAudioPlayer } from '../AudioPlayerContext';
import type {
  Chat,
  Message,
  SocialUser,
  FriendRequest,
  OutgoingFriendRequest,
  ListeningRoom,
  SharedTrack,
  SharedPlaylist,
  SharedMusicLink,
  ContactMatchResult,
  ContactInviteRecord,
  SocialNotificationToast,
} from './SocialTypes';

function getAuthToken(): string | null {
  try {
    return localStorage.getItem('playme_auth_token');
  } catch {
    return null;
  }
}

export function withAuthToken(url?: string): string {
  if (!url) return '';
  if (!url.startsWith('/api/social/files/')) return url;
  const token = getAuthToken();
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  if (!token) throw new Error('Please sign in to use PlayMe Social');
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !(options.body instanceof Blob) && !(options.body instanceof ArrayBuffer) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.11);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // ignore autoplay restriction
  }
}

function summarizeMessage(msg: Message): string {
  if (msg.deleted) return 'Message deleted';
  switch (msg.type) {
    case 'music': return `🎵 ${msg.track?.title || 'Shared a song'}`;
    case 'playlist': return `📀 Playlist: ${msg.playlist?.name || 'Shared a playlist'}`;
    case 'music_link': return `🔗 ${msg.musicLink?.title || 'Music link'}`;
    case 'image': return msg.text ? `📷 ${msg.text}` : '📷 Photo';
    case 'video': return msg.text ? `🎬 ${msg.text}` : '🎬 Video';
    case 'voice': return '🎤 Voice message';
    case 'audio': return `🎧 ${msg.attachment?.originalName || 'Audio file'}`;
    case 'document': return `📄 ${msg.attachment?.originalName || 'Document'}`;
    default: return msg.text || '';
  }
}

interface SocialContextType {
  me: SocialUser | null;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
  chats: Chat[];
  contacts: SocialUser[];
  friendRequests: FriendRequest[];
  outgoingRequests: OutgoingFriendRequest[];
  discoverable: SocialUser[];
  invites: ContactInviteRecord[];
  activeChatId: string | null;
  setActiveChatId: (chatId: string | null) => void;
  activeRoom: ListeningRoom | null;
  typingUsers: Record<string, Array<{ userId: string; displayName: string }>>;
  totalUnread: number;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  requestNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
  toast: SocialNotificationToast | null;
  dismissToast: () => void;
  refreshSocial: () => Promise<void>;
  sendMessage: (chatId: string, text: string, replyTo?: string) => Promise<void>;
  sendMusicMessage: (chatId: string, track: SharedTrack, text?: string) => Promise<void>;
  sendPlaylistMessage: (chatId: string, playlist: SharedPlaylist, text?: string) => Promise<void>;
  sendMusicLinkMessage: (chatId: string, link: SharedMusicLink, text?: string) => Promise<void>;
  sendAttachmentMessage: (chatId: string, file: Blob | File, fileName: string, kind?: 'voice', durationSec?: number, caption?: string, replyTo?: string) => Promise<void>;
  fetchMusicLinkPreview: (url: string) => Promise<SharedMusicLink>;
  loadOlderMessages: (chatId: string) => Promise<boolean>;
  searchChatMessages: (chatId: string, q: string) => Promise<Message[]>;
  addReaction: (chatId: string, messageId: string, emoji: string) => Promise<void>;
  deleteMessage: (chatId: string, messageId: string) => Promise<void>;
  markAsRead: (chatId: string) => Promise<void>;
  togglePinChat: (chatId: string, pinned: boolean) => Promise<void>;
  toggleMuteChat: (chatId: string, muted: boolean) => Promise<void>;
  sendTyping: (chatId: string) => void;
  sendStopTyping: (chatId: string) => void;
  searchUsers: (query: string) => Promise<SocialUser[]>;
  sendFriendRequest: (userId: string) => Promise<{ id: string; status: string; autoAccepted?: boolean }>;
  acceptFriendRequest: (requestId: string) => Promise<void>;
  declineFriendRequest: (requestId: string) => Promise<void>;
  removeFriend: (userId: string) => Promise<void>;
  blockUser: (userId: string) => Promise<void>;
  matchDeviceContacts: (contacts: Array<{ name?: string; email?: string; phone?: string }>) => Promise<ContactMatchResult>;
  createContactInvite: (contact: { name?: string; email?: string; phone?: string }) => Promise<{ inviteUrl: string; inviteCode: string }>;
  createDMChat: (userId: string) => Promise<string>;
  createGroupChat: (name: string, memberIds: string[]) => Promise<string>;
  addGroupMembers: (chatId: string, memberIds: string[]) => Promise<void>;
  leaveGroup: (chatId: string) => Promise<void>;
  updateMyProfile: (updates: { displayName?: string; username?: string; bio?: string; phoneNumber?: string }) => Promise<void>;
  uploadMyAvatar: (file: File) => Promise<string>;
  getUserById: (id: string) => SocialUser | undefined;
  startRoom: (track: SharedTrack) => void;
  joinRoom: (room: ListeningRoom) => void;
  leaveRoom: () => void;
  openChatRequested: boolean;
  clearOpenChatRequested: () => void;
  requestOpenChat: (chatId: string) => void;
}

const SocialContext = createContext<SocialContextType | null>(null);

export const SocialProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { currentTrack } = useAudioPlayer();

  const [me, setMe] = useState<SocialUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [contacts, setContacts] = useState<SocialUser[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<OutgoingFriendRequest[]>([]);
  const [discoverable, setDiscoverable] = useState<SocialUser[]>([]);
  const [invites, setInvites] = useState<ContactInviteRecord[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [openChatRequested, setOpenChatRequested] = useState(false);
  const [activeRoom, setActiveRoom] = useState<ListeningRoom | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, Array<{ userId: string; displayName: string }>>>({});
  const [toast, setToast] = useState<SocialNotificationToast | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try { return localStorage.getItem('playme_social_sound') !== '0'; } catch { return true; }
  });
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const activeChatIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<any>(null);
  const typingTimersRef = useRef<Map<string, any>>(new Map());
  const soundEnabledRef = useRef(soundEnabled);
  const meRef = useRef<SocialUser | null>(null);

  useEffect(() => { activeChatIdRef.current = activeChatId; }, [activeChatId]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    try { localStorage.setItem('playme_social_sound', soundEnabled ? '1' : '0'); } catch {}
  }, [soundEnabled]);
  useEffect(() => { meRef.current = me; }, [me]);

  const [tokenVersion, setTokenVersion] = useState(0);
  useEffect(() => {
    const onTokenUpdate = () => setTokenVersion((v) => v + 1);
    window.addEventListener('playme-auth-token-updated', onTokenUpdate);
    window.addEventListener('storage', onTokenUpdate);
    return () => {
      window.removeEventListener('playme-auth-token-updated', onTokenUpdate);
      window.removeEventListener('storage', onTokenUpdate);
    };
  }, []);

  const token = user ? getAuthToken() : null;
  const isAuthenticated = !!(user && token);
  void tokenVersion;

  const showToast = useCallback((t: Omit<SocialNotificationToast, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToast({ ...t, id });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4800);
  }, []);

  const dismissToast = useCallback(() => {
    clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const requestOpenChat = useCallback((chatId: string) => {
    setActiveChatId(chatId);
    setOpenChatRequested(true);
  }, []);

  const clearOpenChatRequested = useCallback(() => setOpenChatRequested(false), []);

  const requestNotificationPermission = useCallback(async (): Promise<NotificationPermission | 'unsupported'> => {
    if (typeof Notification === 'undefined') return 'unsupported';
    const perm = await Notification.requestPermission();
    setNotificationsEnabled(perm === 'granted');
    return perm;
  }, []);

  const refreshSocial = useCallback(async () => {
    if (!getAuthToken()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch('/api/social/bootstrap');
      setMe(data.me);
      setChats(data.chats || []);
      setContacts(data.friends || []);
      setFriendRequests(data.incomingRequests || []);
      setOutgoingRequests(data.outgoingRequests || []);
      setDiscoverable(data.discoverable || []);
      setInvites(data.invites || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load social data');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load real data on auth change
  useEffect(() => {
    if (!isAuthenticated) {
      setMe(null);
      setChats([]);
      setContacts([]);
      setFriendRequests([]);
      setOutgoingRequests([]);
      setDiscoverable([]);
      setInvites([]);
      setActiveChatId(null);
      disconnectSocket();
      return;
    }
    refreshSocial();
  }, [isAuthenticated, user?.uid, refreshSocial]);

  // Connect authenticated Socket.IO
  useEffect(() => {
    if (!isAuthenticated || !token) return;
    const socket = connectSocket(token);

    const onNewMessage = ({ chatId, message, sender }: { chatId: string; message: Message; sender?: SocialUser }) => {
      const myId = meRef.current?.id || user?.uid;
      const isMine = message.senderId === myId;
      const isViewing = activeChatIdRef.current === chatId && document.visibilityState === 'visible';

      let chatFound = false;
      let isMuted = false;

      setChats((prev) => {
        const idx = prev.findIndex((c) => c.id === chatId);
        if (idx === -1) return prev;
        chatFound = true;
        const target = prev[idx];
        isMuted = !!target.isMuted;
        if (target.messages.some((m) => m.id === message.id)) return prev;
        const updated: Chat = {
          ...target,
          messages: [...target.messages, message],
          lastMessage: message,
          unreadCount: isMine || isViewing ? 0 : (target.unreadCount || 0) + 1,
          updatedAt: message.createdAt,
        };
        const rest = prev.filter((_, i) => i !== idx);
        return [updated, ...rest].sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned));
      });

      if (!chatFound) {
        refreshSocial();
      }

      if (!isMine && message.type !== 'system') {
        if (isViewing) {
          socket.emit('mark_read', { chatId });
        } else if (!isMuted) {
          const preview = summarizeMessage(message);
          const senderName = sender?.displayName || 'New message';
          showToast({
            chatId,
            title: senderName,
            body: preview,
            avatarUrl: sender?.avatarUrl,
            avatarColor: sender?.avatarColor,
            kind: 'message',
          });
          if (soundEnabledRef.current) playNotificationChime();
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
            try {
              const n = new Notification(`PlayMe · ${senderName}`, { body: preview, icon: '/favicon.svg' });
              n.onclick = () => {
                window.focus();
                requestOpenChat(chatId);
                n.close();
              };
            } catch {}
          }
        }
      }
    };

    const onChatCreatedOrUpdated = ({ chat }: { chat: Chat }) => {
      setChats((prev) => {
        const exists = prev.some((c) => c.id === chat.id);
        if (exists) return prev.map((c) => (c.id === chat.id ? chat : c));
        return [chat, ...prev];
      });
    };

    const onTyping = ({ chatId, userId, displayName }: { chatId: string; userId: string; displayName: string }) => {
      const key = `${chatId}:${userId}`;
      clearTimeout(typingTimersRef.current.get(key));
      setTypingUsers((prev) => {
        const list = prev[chatId] || [];
        if (list.some((t) => t.userId === userId)) return prev;
        return { ...prev, [chatId]: [...list, { userId, displayName }] };
      });
      typingTimersRef.current.set(
        key,
        setTimeout(() => {
          setTypingUsers((prev) => ({
            ...prev,
            [chatId]: (prev[chatId] || []).filter((t) => t.userId !== userId),
          }));
        }, 3500)
      );
    };

    const onStopTyping = ({ chatId, userId }: { chatId: string; userId: string }) => {
      const key = `${chatId}:${userId}`;
      clearTimeout(typingTimersRef.current.get(key));
      setTypingUsers((prev) => ({
        ...prev,
        [chatId]: (prev[chatId] || []).filter((t) => t.userId !== userId),
      }));
    };

    const onDelivered = ({ chatId, messageIds, recipientId }: { chatId: string; messageIds: string[]; recipientId: string }) => {
      const idSet = new Set(messageIds);
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== chatId) return c;
          return {
            ...c,
            messages: c.messages.map((m) => {
              if (!idSet.has(m.id)) return m;
              const deliveredTo = Array.from(new Set([...m.deliveredTo, recipientId]));
              return { ...m, deliveredTo, status: m.status === 'read' ? 'read' : 'delivered' };
            }),
          };
        })
      );
    };

    const onRead = ({ chatId, messageIds, readerId }: { chatId: string; messageIds: string[]; readerId: string }) => {
      const idSet = new Set(messageIds);
      const myId = meRef.current?.id || user?.uid;
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== chatId) return c;
          return {
            ...c,
            unreadCount: readerId === myId ? 0 : c.unreadCount,
            messages: c.messages.map((m) => {
              if (!idSet.has(m.id)) return m;
              const readBy = Array.from(new Set([...m.readBy, readerId]));
              const deliveredTo = Array.from(new Set([...m.deliveredTo, readerId]));
              return { ...m, deliveredTo, readBy, status: 'read', isRead: true };
            }),
          };
        })
      );
    };

    const onReaction = ({ chatId, messageId, reactions }: { chatId: string; messageId: string; reactions: any[] }) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id !== chatId
            ? c
            : { ...c, messages: c.messages.map((m) => (m.id === messageId ? { ...m, reactions } : m)) }
        )
      );
    };

    const onDeleted = ({ chatId, messageId }: { chatId: string; messageId: string }) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id !== chatId
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId
                    ? { ...m, deleted: true, text: 'This message was deleted', track: undefined, playlist: undefined, musicLink: undefined, attachment: undefined }
                    : m
                ),
              }
        )
      );
    };

    const onPresence = ({ userId, isOnline, lastSeen }: { userId: string; isOnline: boolean; lastSeen?: string }) => {
      const patchUser = (u: SocialUser) =>
        u.id === userId ? { ...u, isOnline, lastSeen: lastSeen || u.lastSeen } : u;
      setContacts((prev) => prev.map(patchUser));
      setDiscoverable((prev) => prev.map(patchUser));
      setChats((prev) => prev.map((c) => ({ ...c, members: c.members.map(patchUser) })));
    };

    const onNowPlaying = ({ userId, currentlyPlaying }: { userId: string; currentlyPlaying: any }) => {
      const patchUser = (u: SocialUser) => (u.id === userId ? { ...u, currentlyPlaying } : u);
      setContacts((prev) => prev.map(patchUser));
      setDiscoverable((prev) => prev.map(patchUser));
      setChats((prev) => prev.map((c) => ({ ...c, members: c.members.map(patchUser) })));
    };

    const onFriendRequest = (req: FriendRequest) => {
      setFriendRequests((prev) => (prev.some((r) => r.id === req.id) ? prev : [req, ...prev]));
      showToast({
        title: 'New Friend Request',
        body: `${req.from.displayName} wants to connect on PlayMe`,
        avatarUrl: req.from.avatarUrl,
        avatarColor: req.from.avatarColor,
        kind: 'friend_request',
      });
      if (soundEnabledRef.current) playNotificationChime();
    };

    const onFriendUpdated = ({ id, status, user: other }: { id: string; status: string; user?: SocialUser }) => {
      setOutgoingRequests((prev) => prev.filter((r) => r.id !== id));
      setFriendRequests((prev) => prev.filter((r) => r.id !== id));
      if (status === 'accepted' && other) {
        setContacts((prev) => (prev.some((c) => c.id === other.id) ? prev : [other, ...prev]));
        setDiscoverable((prev) => prev.filter((u) => u.id !== other.id));
        showToast({
          title: 'Friend Connected',
          body: `You and ${other.displayName} are now friends`,
          avatarUrl: other.avatarUrl,
          avatarColor: other.avatarColor,
          kind: 'system',
        });
      }
    };

    const onRoomSync = ({ position, status }: { position: number; status: string }) => {
      setActiveRoom((prev) => (prev ? { ...prev, position, status: status as any } : prev));
    };

    const onJoinedRoom = ({ user: joined }: { user: SocialUser }) => {
      setActiveRoom((prev) => (prev ? { ...prev, members: [...prev.members.filter((m) => m.id !== joined.id), joined] } : prev));
    };

    const onLeftRoom = ({ userId }: { userId: string }) => {
      setActiveRoom((prev) => (prev ? { ...prev, members: prev.members.filter((m) => m.id !== userId) } : prev));
    };

    socket.on('new_message', onNewMessage);
    socket.on('chat_created', onChatCreatedOrUpdated);
    socket.on('chat_updated', onChatCreatedOrUpdated);
    socket.on('typing', onTyping);
    socket.on('stop_typing', onStopTyping);
    socket.on('messages_delivered', onDelivered);
    socket.on('messages_read', onRead);
    socket.on('message_reaction', onReaction);
    socket.on('message_deleted', onDeleted);
    socket.on('presence_update', onPresence);
    socket.on('now_playing_update', onNowPlaying);
    socket.on('friend_request_received', onFriendRequest);
    socket.on('friend_request_updated', onFriendUpdated);
    socket.on('room_sync', onRoomSync);
    socket.on('user_joined_room', onJoinedRoom);
    socket.on('user_left_room', onLeftRoom);

    return () => {
      socket.off('new_message', onNewMessage);
      socket.off('chat_created', onChatCreatedOrUpdated);
      socket.off('chat_updated', onChatCreatedOrUpdated);
      socket.off('typing', onTyping);
      socket.off('stop_typing', onStopTyping);
      socket.off('messages_delivered', onDelivered);
      socket.off('messages_read', onRead);
      socket.off('message_reaction', onReaction);
      socket.off('message_deleted', onDeleted);
      socket.off('presence_update', onPresence);
      socket.off('now_playing_update', onNowPlaying);
      socket.off('friend_request_received', onFriendRequest);
      socket.off('friend_request_updated', onFriendUpdated);
      socket.off('room_sync', onRoomSync);
      socket.off('user_joined_room', onJoinedRoom);
      socket.off('user_left_room', onLeftRoom);
    };
  }, [isAuthenticated, token, user?.uid, refreshSocial, showToast, requestOpenChat]);

  // Broadcast currently playing song automatically
  useEffect(() => {
    if (!isAuthenticated || !currentTrack) return;
    const s = getSocket();
    if (s.connected) {
      s.emit('now_playing', {
        title: currentTrack.title,
        artist: currentTrack.artist,
        trackId: currentTrack.id,
        coverUrl: currentTrack.coverUrl,
        youtubeId: currentTrack.youtubeId,
      });
    }
  }, [isAuthenticated, currentTrack?.id]);

  const totalUnread = chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  const getUserById = useCallback(
    (id: string) => {
      if (me && id === me.id) return me;
      const inContacts = contacts.find((u) => u.id === id);
      if (inContacts) return inContacts;
      for (const c of chats) {
        const m = c.members.find((u) => u.id === id);
        if (m) return m;
      }
      return discoverable.find((u) => u.id === id);
    },
    [me, contacts, chats, discoverable]
  );

  // ── Messaging actions ───────────────────────────────────────────────────────
  const sendMessage = useCallback(async (chatId: string, text: string, replyTo?: string) => {
    const { message } = await apiFetch<{ message: Message }>(`/api/social/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ type: 'text', text, replyTo }),
    });
    setChats((prev) =>
      prev.map((c) =>
        c.id !== chatId || c.messages.some((m) => m.id === message.id)
          ? c
          : { ...c, messages: [...c.messages, message], lastMessage: message, unreadCount: 0 }
      )
    );
  }, []);

  const sendMusicMessage = useCallback(async (chatId: string, track: SharedTrack, text?: string) => {
    const { message } = await apiFetch<{ message: Message }>(`/api/social/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ type: 'music', track, text }),
    });
    setChats((prev) =>
      prev.map((c) =>
        c.id !== chatId || c.messages.some((m) => m.id === message.id)
          ? c
          : { ...c, messages: [...c.messages, message], lastMessage: message, unreadCount: 0 }
      )
    );
  }, []);

  const sendPlaylistMessage = useCallback(async (chatId: string, playlist: SharedPlaylist, text?: string) => {
    const { message } = await apiFetch<{ message: Message }>(`/api/social/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ type: 'playlist', playlist, text }),
    });
    setChats((prev) =>
      prev.map((c) =>
        c.id !== chatId || c.messages.some((m) => m.id === message.id)
          ? c
          : { ...c, messages: [...c.messages, message], lastMessage: message, unreadCount: 0 }
      )
    );
  }, []);

  const sendMusicLinkMessage = useCallback(async (chatId: string, musicLink: SharedMusicLink, text?: string) => {
    const { message } = await apiFetch<{ message: Message }>(`/api/social/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ type: 'music_link', musicLink, text }),
    });
    setChats((prev) =>
      prev.map((c) =>
        c.id !== chatId || c.messages.some((m) => m.id === message.id)
          ? c
          : { ...c, messages: [...c.messages, message], lastMessage: message, unreadCount: 0 }
      )
    );
  }, []);

  const sendAttachmentMessage = useCallback(
    async (
      chatId: string,
      file: Blob | File,
      fileName: string,
      kind?: 'voice',
      durationSec?: number,
      caption?: string,
      replyTo?: string
    ) => {
      const mimeType = file.type || 'application/octet-stream';
      const headers: Record<string, string> = {
        'Content-Type': 'application/octet-stream',
        'x-chat-id': chatId,
        'x-file-name': encodeURIComponent(fileName),
        'x-file-mime': mimeType,
      };
      if (kind) headers['x-kind'] = kind;
      if (durationSec !== undefined) headers['x-duration'] = String(durationSec);

      const { attachment } = await apiFetch<{ attachment: any }>('/api/social/upload', {
        method: 'POST',
        headers,
        body: file,
      });

      const { message } = await apiFetch<{ message: Message }>(`/api/social/chats/${chatId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          type: attachment.kind,
          text: caption || undefined,
          attachmentId: attachment.id,
          replyTo,
        }),
      });
      setChats((prev) =>
        prev.map((c) =>
          c.id !== chatId || c.messages.some((m) => m.id === message.id)
            ? c
            : { ...c, messages: [...c.messages, message], lastMessage: message, unreadCount: 0 }
        )
      );
    },
    []
  );

  const fetchMusicLinkPreview = useCallback(async (url: string) => {
    const { musicLink } = await apiFetch<{ musicLink: SharedMusicLink }>(
      `/api/social/music/link-preview?url=${encodeURIComponent(url)}`
    );
    return musicLink;
  }, []);

  const loadOlderMessages = useCallback(async (chatId: string): Promise<boolean> => {
    const chat = chats.find((c) => c.id === chatId);
    const oldest = chat?.messages[0]?.createdAt;
    if (!oldest) return false;
    const { messages, hasMore } = await apiFetch<{ messages: Message[]; hasMore: boolean }>(
      `/api/social/chats/${chatId}/messages?before=${encodeURIComponent(oldest)}&limit=50`
    );
    if (messages.length > 0) {
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== chatId) return c;
          const existingIds = new Set(c.messages.map((m) => m.id));
          const merged = [...messages.filter((m) => !existingIds.has(m.id)), ...c.messages];
          return { ...c, messages: merged };
        })
      );
    }
    return hasMore;
  }, [chats]);

  const searchChatMessages = useCallback(async (chatId: string, q: string) => {
    const { messages } = await apiFetch<{ messages: Message[] }>(
      `/api/social/chats/${chatId}/search?q=${encodeURIComponent(q)}`
    );
    return messages;
  }, []);

  const addReaction = useCallback(async (chatId: string, messageId: string, emoji: string) => {
    await apiFetch(`/api/social/chats/${chatId}/messages/${messageId}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
  }, []);

  const deleteMessage = useCallback(async (chatId: string, messageId: string) => {
    await apiFetch(`/api/social/chats/${chatId}/messages/${messageId}`, { method: 'DELETE' });
  }, []);

  const markAsRead = useCallback(async (chatId: string) => {
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c)));
    try {
      await apiFetch(`/api/social/chats/${chatId}/read`, { method: 'POST' });
    } catch { /* ignore */ }
  }, []);

  const togglePinChat = useCallback(async (chatId: string, pinned: boolean) => {
    await apiFetch(`/api/social/chats/${chatId}/flags`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned }),
    });
    setChats((prev) =>
      prev
        .map((c) => (c.id === chatId ? { ...c, isPinned: pinned } : c))
        .sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned))
    );
  }, []);

  const toggleMuteChat = useCallback(async (chatId: string, muted: boolean) => {
    await apiFetch(`/api/social/chats/${chatId}/flags`, {
      method: 'PATCH',
      body: JSON.stringify({ muted }),
    });
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, isMuted: muted } : c)));
  }, []);

  const sendTyping = useCallback((chatId: string) => {
    const s = getSocket();
    if (s.connected) s.emit('typing', { chatId });
  }, []);

  const sendStopTyping = useCallback((chatId: string) => {
    const s = getSocket();
    if (s.connected) s.emit('stop_typing', { chatId });
  }, []);

  // ── Contacts & friends ──────────────────────────────────────────────────────
  const searchUsers = useCallback(async (q: string): Promise<SocialUser[]> => {
    if (!q.trim()) return [];
    const { users } = await apiFetch<{ users: SocialUser[] }>(
      `/api/social/users/search?q=${encodeURIComponent(q)}`
    );
    return users;
  }, []);

  const sendFriendRequest = useCallback(async (toUserId: string) => {
    const res = await apiFetch<{ id: string; status: string; autoAccepted?: boolean }>('/api/social/friend-requests', {
      method: 'POST',
      body: JSON.stringify({ toUserId }),
    });
    await refreshSocial();
    return res;
  }, [refreshSocial]);

  const acceptFriendRequest = useCallback(async (requestId: string) => {
    await apiFetch(`/api/social/friend-requests/${requestId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action: 'accepted' }),
    });
    await refreshSocial();
  }, [refreshSocial]);

  const declineFriendRequest = useCallback(async (requestId: string) => {
    await apiFetch(`/api/social/friend-requests/${requestId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action: 'declined' }),
    });
    setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
  }, []);

  const removeFriend = useCallback(async (userId: string) => {
    await apiFetch(`/api/social/friends/${userId}`, { method: 'DELETE' });
    setContacts((prev) => prev.filter((c) => c.id !== userId));
  }, []);

  const blockUser = useCallback(async (userId: string) => {
    await apiFetch(`/api/social/users/${userId}/block`, { method: 'POST' });
    setContacts((prev) => prev.filter((c) => c.id !== userId));
    setDiscoverable((prev) => prev.filter((c) => c.id !== userId));
  }, []);

  const matchDeviceContacts = useCallback(async (list: Array<{ name?: string; email?: string; phone?: string }>) => {
    return apiFetch<ContactMatchResult>('/api/social/contacts/match', {
      method: 'POST',
      body: JSON.stringify({ contacts: list }),
    });
  }, []);

  const createContactInvite = useCallback(async (contact: { name?: string; email?: string; phone?: string }) => {
    const res = await apiFetch<{ id: string; inviteCode: string; inviteUrl: string; createdAt: string }>('/api/social/invites', {
      method: 'POST',
      body: JSON.stringify(contact),
    });
    setInvites((prev) => [
      { id: res.id, contactName: contact.name || '', email: contact.email || '', phone: contact.phone || '', inviteCode: res.inviteCode, createdAt: res.createdAt },
      ...prev,
    ]);
    return { inviteUrl: res.inviteUrl, inviteCode: res.inviteCode };
  }, []);

  const createDMChat = useCallback(async (userId: string): Promise<string> => {
    const { chat } = await apiFetch<{ chat: Chat }>('/api/social/chats/dm', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
    setChats((prev) => (prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev]));
    return chat.id;
  }, []);

  const createGroupChat = useCallback(async (name: string, memberIds: string[]): Promise<string> => {
    const { chat } = await apiFetch<{ chat: Chat }>('/api/social/chats/group', {
      method: 'POST',
      body: JSON.stringify({ name, memberIds }),
    });
    setChats((prev) => (prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev]));
    return chat.id;
  }, []);

  const addGroupMembers = useCallback(async (chatId: string, memberIds: string[]) => {
    const { chat } = await apiFetch<{ chat: Chat }>(`/api/social/chats/${chatId}/members`, {
      method: 'POST',
      body: JSON.stringify({ memberIds }),
    });
    setChats((prev) => prev.map((c) => (c.id === chatId ? chat : c)));
  }, []);

  const leaveGroup = useCallback(async (chatId: string) => {
    if (!me) return;
    await apiFetch(`/api/social/chats/${chatId}/members/${me.id}`, { method: 'DELETE' });
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChatId === chatId) setActiveChatId(null);
  }, [me, activeChatId]);

  const updateMyProfile = useCallback(async (updates: { displayName?: string; username?: string; bio?: string; phoneNumber?: string }) => {
    const updated = await apiFetch<SocialUser>('/api/social/profile/me', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    setMe(updated);
  }, []);

  const uploadMyAvatar = useCallback(async (file: File): Promise<string> => {
    const res = await apiFetch<{ avatarUrl: string; profile: SocialUser }>('/api/social/profile/avatar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-file-name': encodeURIComponent(file.name),
        'x-file-mime': file.type || 'image/png',
      },
      body: file,
    });
    setMe(res.profile);
    return res.avatarUrl;
  }, []);

  const startRoom = useCallback(
    (track: SharedTrack) => {
      if (!me) return;
      const room: ListeningRoom = {
        id: `room_${Date.now()}`,
        name: `${me.displayName}'s Room`,
        hostId: me.id,
        track,
        status: 'playing',
        position: 0,
        members: [me],
        createdAt: new Date().toISOString(),
      };
      setActiveRoom(room);
      getSocket().emit('create_room', { room });
    },
    [me]
  );

  const joinRoom = useCallback(
    (room: ListeningRoom) => {
      if (!me) return;
      setActiveRoom({ ...room, members: [...room.members.filter((m) => m.id !== me.id), me] });
      getSocket().emit('join_room', { roomId: room.id, user: me });
    },
    [me]
  );

  const leaveRoom = useCallback(() => {
    if (activeRoom) {
      getSocket().emit('leave_room', { roomId: activeRoom.id });
    }
    setActiveRoom(null);
  }, [activeRoom]);

  return (
    <SocialContext.Provider
      value={{
        me,
        isAuthenticated,
        loading,
        error,
        chats,
        contacts,
        friendRequests,
        outgoingRequests,
        discoverable,
        invites,
        activeChatId,
        setActiveChatId,
        activeRoom,
        typingUsers,
        totalUnread,
        notificationsEnabled,
        soundEnabled,
        setSoundEnabled,
        requestNotificationPermission,
        toast,
        dismissToast,
        refreshSocial,
        sendMessage,
        sendMusicMessage,
        sendPlaylistMessage,
        sendMusicLinkMessage,
        sendAttachmentMessage,
        fetchMusicLinkPreview,
        loadOlderMessages,
        searchChatMessages,
        addReaction,
        deleteMessage,
        markAsRead,
        togglePinChat,
        toggleMuteChat,
        sendTyping,
        sendStopTyping,
        searchUsers,
        sendFriendRequest,
        acceptFriendRequest,
        declineFriendRequest,
        removeFriend,
        blockUser,
        matchDeviceContacts,
        createContactInvite,
        createDMChat,
        createGroupChat,
        addGroupMembers,
        leaveGroup,
        updateMyProfile,
        uploadMyAvatar,
        getUserById,
        startRoom,
        joinRoom,
        leaveRoom,
        openChatRequested,
        clearOpenChatRequested,
        requestOpenChat,
      }}
    >
      {children}
    </SocialContext.Provider>
  );
};

export const useSocial = () => {
  const ctx = useContext(SocialContext);
  if (!ctx) throw new Error('useSocial must be used inside SocialProvider');
  return ctx;
};
