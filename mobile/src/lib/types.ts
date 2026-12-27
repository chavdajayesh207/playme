/**
 * PlayMe Mobile — Shared Type Definitions (aligned with existing PlayMe backend)
 */

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  url?: string;
  coverUrl?: string;
  genre?: string;
  isYoutube?: boolean;
  youtubeId?: string;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  coverUrl?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  phoneNumber?: string;
  isVerified?: boolean;
  provider?: string;
  createdAt?: string;
}

export interface SocialUser {
  id: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  avatarColor?: string;
  email?: string;
  phoneNumber?: string;
  isOnline: boolean;
  lastSeen?: string;
  bio?: string;
  currentlyPlaying?: {
    title: string;
    artist: string;
    trackId: string;
    coverUrl?: string;
    youtubeId?: string;
  };
  friendshipStatus?: 'pending' | 'accepted' | 'declined' | 'blocked' | null;
  requestedByMe?: boolean;
  friendshipId?: string | null;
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

export interface SharedMusicLink {
  url: string;
  domain: string;
  platform: 'youtube' | 'spotify' | 'link';
  title: string;
  artist: string;
  coverUrl?: string;
  youtubeId?: string;
}

export interface SharedPlaylist {
  id: string;
  name: string;
  description?: string;
  coverUrl?: string;
  trackCount: number;
  tracks: Track[];
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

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

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  type: MessageType;
  text?: string;
  track?: Track;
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
}

export interface Chat {
  id: string;
  type: 'dm' | 'group';
  name?: string;
  createdBy?: string;
  members: SocialUser[];
  memberIds?: string[];
  messages: Message[];
  lastMessage?: Message;
  unreadCount: number;
  isPinned?: boolean;
  isMuted?: boolean;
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
    friendshipStatus: string | null;
  }>;
  unmatched: Array<{
    name: string;
    email?: string;
    phone?: string;
  }>;
}

export interface HomeSection {
  title: string;
  emoji?: string;
  tracks: Track[];
}

export interface LyricLine {
  time: number;
  text: string;
}
