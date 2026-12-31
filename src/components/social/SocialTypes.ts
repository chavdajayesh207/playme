/**
 * PlayMe Social Platform — Type Definitions
 */

export type MessageType =
  | 'text'
  | 'music'
  | 'playlist'
  | 'music_link'
  | 'image'
  | 'video'
  | 'document'
  | 'audio'
  | 'voice'
  | 'system';

export type FriendshipStatus = 'pending' | 'accepted' | 'declined' | 'blocked';

export type ChatType = 'dm' | 'group';

export interface CurrentlyPlaying {
  title: string;
  artist: string;
  trackId: string;
  coverUrl?: string;
  youtubeId?: string;
}

export interface SocialUser {
  id: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  avatarColor: string;
  email?: string;
  phoneNumber?: string;
  isOnline: boolean;
  lastSeen?: string;
  bio?: string;
  currentlyPlaying?: CurrentlyPlaying;
  friendshipStatus?: FriendshipStatus | null;
  requestedByMe?: boolean;
  friendshipId?: string | null;
}

export interface SharedTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl: string;
  duration: number;
  url?: string;
  youtubeId?: string;
  isYoutube?: boolean;
}

export interface SharedPlaylist {
  id: string;
  name: string;
  description?: string;
  coverUrl?: string;
  trackCount: number;
  tracks: SharedTrack[];
}

export interface SharedMusicLink {
  url: string;
  domain: string;
  platform: 'youtube' | 'spotify' | 'link';
  title: string;
  artist: string;
  coverUrl?: string;
  youtubeId?: string;
}

export interface MessageAttachment {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'video' | 'document' | 'audio' | 'voice';
  durationSec?: number;
  url: string;
  downloadUrl: string;
  createdAt: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  type: MessageType;
  text?: string;
  track?: SharedTrack;
  playlist?: SharedPlaylist;
  musicLink?: SharedMusicLink;
  attachment?: MessageAttachment;
  replyTo?: string;
  replyPreview?: {
    id: string;
    senderId: string;
    type: MessageType;
    text?: string;
  };
  status: 'sent' | 'delivered' | 'read';
  deliveredTo: string[];
  readBy: string[];
  reactions: MessageReaction[];
  createdAt: string;
  isRead: boolean;
  deleted?: boolean;
  forwarded?: boolean;
}

export interface Chat {
  id: string;
  type: ChatType;
  name?: string;
  groupAvatarUrl?: string;
  createdBy?: string;
  members: SocialUser[];
  memberIds?: string[];
  messages: Message[];
  lastMessage?: Message;
  unreadCount: number;
  isPinned?: boolean;
  isMuted?: boolean;
  mutedUntil?: string;
  muteSound?: boolean;
  wallpaper?: string;
  autoDeleteSec?: number;
  updatedAt?: string;
}

export interface FriendRequest {
  id: string;
  from: SocialUser;
  createdAt: string;
}

export interface OutgoingFriendRequest {
  id: string;
  to: SocialUser;
  createdAt: string;
}

export interface ContactMatchResult {
  matched: Array<{
    contactName: string;
    matchedBy: 'email' | 'phone';
    user: SocialUser;
    friendshipStatus: FriendshipStatus | null;
  }>;
  unmatched: Array<{
    name: string;
    email?: string;
    phone?: string;
  }>;
}

export interface ContactInviteRecord {
  id: string;
  contactName: string;
  email: string;
  phone: string;
  inviteCode: string;
  createdAt: string;
}

export interface RoomChatMessage {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  avatarColor?: string;
  text: string;
  createdAt: string;
}

export interface RoomReactionEvent {
  id: string;
  roomId: string;
  emoji: string;
  userId: string;
  displayName: string;
}

export interface RoomInvite {
  roomId: string;
  roomName: string;
  host: SocialUser;
  track?: SharedTrack;
  memberCount: number;
  sentAt: string;
}

export interface ListeningRoom {
  id: string;
  name: string;
  hostId: string;
  chatId?: string;
  track?: SharedTrack;
  queue?: SharedTrack[];
  status: 'playing' | 'paused';
  position: number;
  updatedAt?: string;
  members: SocialUser[];
  createdAt: string;
}

export interface SocialNotificationToast {
  id: string;
  chatId?: string;
  title: string;
  body: string;
  avatarUrl?: string;
  avatarColor?: string;
  kind: 'message' | 'friend_request' | 'system';
}
