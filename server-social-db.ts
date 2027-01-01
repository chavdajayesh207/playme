/**
 * PlayMe Social — Persistent SQLite Database & Secure Attachment Registry
 * Uses Node's built-in `node:sqlite` (DatabaseSync) so it works in Node 24
 * and inside the packaged Electron AppImage with zero native compilation.
 */

import { DatabaseSync } from "node:sqlite";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { UserRecord } from "./server-user-db";

const DATA_DIR = process.env.PLAYME_DATA_DIR || path.join(process.cwd(), "server_data");
export const SOCIAL_UPLOADS_DIR = path.join(DATA_DIR, "social_uploads");
const DB_PATH = path.join(DATA_DIR, "social.sqlite");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(SOCIAL_UPLOADS_DIR, { recursive: true });

const AVATAR_GRADIENTS = [
  "from-pink-500 to-purple-600",
  "from-fuchsia-500 to-indigo-600",
  "from-rose-500 to-purple-600",
  "from-violet-500 to-pink-600",
  "from-purple-500 to-cyan-500",
  "from-pink-400 to-rose-600",
  "from-indigo-500 to-pink-500",
  "from-blue-500 to-purple-600",
];

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

export function normalizePhone(raw?: string | null): string {
  if (!raw) return "";
  const digits = raw.replace(/[^\d+]/g, "");
  // Keep last 10 digits for loose regional matching if >= 10 digits
  const justDigits = digits.replace(/\D/g, "");
  return justDigits.length >= 10 ? justDigits.slice(-10) : justDigits;
}

export type SocialMessageType =
  | "text"
  | "music"
  | "playlist"
  | "music_link"
  | "image"
  | "video"
  | "document"
  | "audio"
  | "voice"
  | "system";

export interface StoredAttachment {
  id: string;
  chatId: string;
  uploaderId: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  kind: "image" | "video" | "document" | "audio" | "voice";
  durationSec?: number;
  url: string;
  downloadUrl: string;
  createdAt: string;
}

export interface StoredProfile {
  id: string;
  displayName: string;
  username: string;
  email?: string;
  phoneNumber?: string;
  avatarUrl?: string;
  avatarColor: string;
  bio: string;
  isOnline: boolean;
  lastSeen?: string;
  currentlyPlaying?: {
    title: string;
    artist: string;
    trackId: string;
    coverUrl?: string;
    youtubeId?: string;
  };
}

export interface StoredMessage {
  id: string;
  chatId: string;
  senderId: string;
  type: SocialMessageType;
  text?: string;
  track?: any;
  playlist?: any;
  musicLink?: any;
  attachment?: Omit<StoredAttachment, "storedName" | "uploaderId" | "chatId">;
  replyTo?: string;
  replyPreview?: { id: string; senderId: string; type: SocialMessageType; text?: string };
  status: "sent" | "delivered" | "read";
  deliveredTo: string[];
  readBy: string[];
  reactions: { emoji: string; userIds: string[] }[];
  createdAt: string;
  isRead: boolean;
  deleted?: boolean;
  forwarded?: boolean;
}

export interface StoredChat {
  id: string;
  type: "dm" | "group";
  name?: string;
  groupAvatarUrl?: string;
  createdBy: string;
  members: StoredProfile[];
  memberIds: string[];
  messages: StoredMessage[];
  lastMessage?: StoredMessage;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  mutedUntil?: string;
  muteSound?: boolean;
  wallpaper?: string;
  autoDeleteSec?: number;
  updatedAt: string;
}

class SocialDb {
  private db: DatabaseSync;

  constructor() {
    this.db = new DatabaseSync(DB_PATH);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
    console.log(`[Social DB] SQLite ready at ${DB_PATH}`);
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS social_profiles (
        user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        display_name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        phone_number TEXT NOT NULL DEFAULT '',
        phone_norm TEXT NOT NULL DEFAULT '',
        avatar_url TEXT NOT NULL DEFAULT '',
        avatar_color TEXT NOT NULL,
        bio TEXT NOT NULL DEFAULT '',
        last_seen TEXT,
        currently_playing_json TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_profiles_email ON social_profiles(lower(email));
      CREATE INDEX IF NOT EXISTS idx_profiles_phone_norm ON social_profiles(phone_norm);
      CREATE INDEX IF NOT EXISTS idx_profiles_username ON social_profiles(lower(username));

      CREATE TABLE IF NOT EXISTS friendships (
        id TEXT PRIMARY KEY,
        user_a TEXT NOT NULL,
        user_b TEXT NOT NULL,
        requested_by TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'declined', 'blocked')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(user_a, user_b)
      );

      CREATE INDEX IF NOT EXISTS idx_friendships_a ON friendships(user_a, status);
      CREATE INDEX IF NOT EXISTS idx_friendships_b ON friendships(user_b, status);

      CREATE TABLE IF NOT EXISTS chats (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK(type IN ('dm', 'group')),
        name TEXT,
        avatar_url TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS chat_members (
        chat_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        joined_at TEXT NOT NULL,
        last_read_at TEXT,
        pinned INTEGER NOT NULL DEFAULT 0,
        muted INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(chat_id, user_id),
        FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_chat_members_user ON chat_members(user_id);

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        type TEXT NOT NULL,
        text TEXT,
        payload_json TEXT,
        reply_to_id TEXT,
        delivered_to_json TEXT NOT NULL DEFAULT '[]',
        read_by_json TEXT NOT NULL DEFAULT '[]',
        reactions_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_messages_chat_time ON messages(chat_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL,
        uploader_id TEXT NOT NULL,
        original_name TEXT NOT NULL,
        stored_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        kind TEXT NOT NULL,
        duration_sec REAL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS contact_invites (
        id TEXT PRIMARY KEY,
        inviter_id TEXT NOT NULL,
        contact_name TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        invite_code TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS push_tokens (
        user_id TEXT NOT NULL,
        token TEXT NOT NULL,
        platform TEXT NOT NULL DEFAULT 'unknown',
        updated_at TEXT NOT NULL,
        PRIMARY KEY(user_id, token)
      );

      CREATE TABLE IF NOT EXISTS artist_follows (
        user_id TEXT NOT NULL,
        artist_key TEXT NOT NULL,
        artist_name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY(user_id, artist_key)
      );

      CREATE INDEX IF NOT EXISTS idx_artist_follows_key ON artist_follows(artist_key);

      CREATE TABLE IF NOT EXISTS stories (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('text', 'image', 'video', 'music')),
        media_stored_name TEXT,
        media_mime_type TEXT,
        media_size_bytes INTEGER,
        text_content TEXT,
        background_style TEXT,
        font_style TEXT,
        stickers_json TEXT NOT NULL DEFAULT '[]',
        caption TEXT,
        music_json TEXT,
        privacy TEXT NOT NULL DEFAULT 'friends' CHECK(privacy IN ('everyone', 'friends', 'selected')),
        allowed_user_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_stories_user ON stories(user_id, expires_at);
      CREATE INDEX IF NOT EXISTS idx_stories_expires ON stories(expires_at);

      CREATE TABLE IF NOT EXISTS story_views (
        story_id TEXT NOT NULL,
        viewer_id TEXT NOT NULL,
        viewed_at TEXT NOT NULL,
        PRIMARY KEY(story_id, viewer_id),
        FOREIGN KEY(story_id) REFERENCES stories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS story_reactions (
        id TEXT PRIMARY KEY,
        story_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        emoji TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(story_id, user_id),
        FOREIGN KEY(story_id) REFERENCES stories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS story_preferences (
        user_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        muted INTEGER NOT NULL DEFAULT 0,
        hidden_from INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(user_id, target_user_id)
      );

      CREATE TABLE IF NOT EXISTS music_notes (
        user_id TEXT PRIMARY KEY,
        note_text TEXT NOT NULL DEFAULT '',
        track_json TEXT,
        is_live INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
    `);

    // Safe idempotent column migrations for Instagram-style mentions & reposts
    const storyCols = (this.db.prepare("PRAGMA table_info(stories)").all() as any[]).map((c) => c.name);
    if (!storyCols.includes("mentions_json")) {
      this.db.exec("ALTER TABLE stories ADD COLUMN mentions_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!storyCols.includes("allow_mention_repost")) {
      this.db.exec("ALTER TABLE stories ADD COLUMN allow_mention_repost INTEGER NOT NULL DEFAULT 1");
    }
    if (!storyCols.includes("repost_of_story_id")) {
      this.db.exec("ALTER TABLE stories ADD COLUMN repost_of_story_id TEXT");
    }
    if (!storyCols.includes("repost_author_name")) {
      this.db.exec("ALTER TABLE stories ADD COLUMN repost_author_name TEXT");
    }

    // Safe idempotent column migration for per-user "Delete for me"
    const msgCols = (this.db.prepare("PRAGMA table_info(messages)").all() as any[]).map((c) => c.name);
    if (!msgCols.includes("deleted_for_json")) {
      this.db.exec("ALTER TABLE messages ADD COLUMN deleted_for_json TEXT NOT NULL DEFAULT '[]'");
    }

    // Safe idempotent migrations for Telegram-style chat features
    const chatCols = (this.db.prepare("PRAGMA table_info(chats)").all() as any[]).map((c) => c.name);
    if (!chatCols.includes("auto_delete_sec")) {
      this.db.exec("ALTER TABLE chats ADD COLUMN auto_delete_sec INTEGER NOT NULL DEFAULT 0");
    }

    const memberCols = (this.db.prepare("PRAGMA table_info(chat_members)").all() as any[]).map((c) => c.name);
    if (!memberCols.includes("muted_until")) {
      this.db.exec("ALTER TABLE chat_members ADD COLUMN muted_until TEXT");
    }
    if (!memberCols.includes("mute_sound")) {
      this.db.exec("ALTER TABLE chat_members ADD COLUMN mute_sound INTEGER NOT NULL DEFAULT 0");
    }
    if (!memberCols.includes("wallpaper")) {
      this.db.exec("ALTER TABLE chat_members ADD COLUMN wallpaper TEXT");
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS contact_nicknames (
        owner_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(owner_id, target_user_id)
      );

      CREATE TABLE IF NOT EXISTS user_reports (
        id TEXT PRIMARY KEY,
        reporter_id TEXT NOT NULL,
        target_user_id TEXT,
        chat_id TEXT,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  private safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private pairKey(a: string, b: string): [string, string] {
    return a < b ? [a, b] : [b, a];
  }

  // ─── Profiles ───────────────────────────────────────────────────────────────

  public syncUser(user: UserRecord): void {
    const existing = this.db
      .prepare("SELECT user_id, bio, username, phone_number, avatar_color FROM social_profiles WHERE user_id = ?")
      .get(user.id) as any;

    const now = new Date().toISOString();
    const defaultUsername = (user.email || user.id).split("@")[0].toLowerCase().replace(/[^a-z0-9._-]/g, "");
    const phone = user.phoneNumber || existing?.phone_number || "";
    const phoneNorm = normalizePhone(phone);

    if (existing) {
      this.db
        .prepare(`
          UPDATE social_profiles
          SET display_name = ?, email = ?, avatar_url = ?, phone_number = ?, phone_norm = ?, updated_at = ?
          WHERE user_id = ?
        `)
        .run(
          user.name || existing.username,
          (user.email || "").toLowerCase(),
          user.avatar || "",
          phone,
          phoneNorm,
          now,
          user.id
        );
    } else {
      this.db
        .prepare(`
          INSERT INTO social_profiles (
            user_id, username, display_name, email, phone_number, phone_norm,
            avatar_url, avatar_color, bio, last_seen, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)
        `)
        .run(
          user.id,
          defaultUsername || user.id.slice(0, 8),
          user.name || defaultUsername || "PlayMe User",
          (user.email || "").toLowerCase(),
          phone,
          phoneNorm,
          user.avatar || "",
          pickAvatarColor(user.id),
          new Date(user.lastLogin || Date.now()).toISOString(),
          now
        );
    }
  }

  public syncAllUsers(users: UserRecord[]): void {
    for (const u of users) {
      this.syncUser(u);
    }
  }

  private rowToProfile(row: any, onlineSet: Set<string>, includeContactInfo = false): StoredProfile {
    const profile: StoredProfile = {
      id: row.user_id,
      displayName: row.display_name,
      username: row.username,
      avatarUrl: row.avatar_url || undefined,
      avatarColor: row.avatar_color || "from-pink-500 to-purple-600",
      bio: row.bio || "",
      isOnline: onlineSet.has(row.user_id),
      lastSeen: row.last_seen || undefined,
      currentlyPlaying: this.safeJsonParse(row.currently_playing_json, undefined),
    };
    if (includeContactInfo) {
      profile.email = row.email || undefined;
      profile.phoneNumber = row.phone_number || undefined;
    }
    return profile;
  }

  public getProfile(userId: string, onlineSet: Set<string>, includeContactInfo = false): StoredProfile | null {
    const row = this.db.prepare("SELECT * FROM social_profiles WHERE user_id = ?").get(userId) as any;
    if (!row) return null;
    return this.rowToProfile(row, onlineSet, includeContactInfo);
  }

  public updateProfile(
    userId: string,
    updates: { displayName?: string; username?: string; bio?: string; phoneNumber?: string; avatarUrl?: string },
    onlineSet: Set<string>
  ): StoredProfile | null {
    const current = this.db.prepare("SELECT * FROM social_profiles WHERE user_id = ?").get(userId) as any;
    if (!current) return null;

    const cleanUsername = updates.username
      ? updates.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 32)
      : current.username;
    const displayName = updates.displayName ? updates.displayName.trim().slice(0, 60) : current.display_name;
    const bio = updates.bio !== undefined ? updates.bio.trim().slice(0, 200) : current.bio;
    const phone = updates.phoneNumber !== undefined ? updates.phoneNumber.trim().slice(0, 30) : current.phone_number;
    const avatarUrl = updates.avatarUrl !== undefined ? updates.avatarUrl : current.avatar_url;

    this.db
      .prepare(`
        UPDATE social_profiles
        SET display_name = ?, username = ?, bio = ?, phone_number = ?, phone_norm = ?, avatar_url = ?, updated_at = ?
        WHERE user_id = ?
      `)
      .run(
        displayName || current.display_name,
        cleanUsername || current.username,
        bio,
        phone,
        normalizePhone(phone),
        avatarUrl,
        new Date().toISOString(),
        userId
      );

    return this.getProfile(userId, onlineSet, true);
  }

  public setLastSeen(userId: string): string {
    const ts = new Date().toISOString();
    this.db.prepare("UPDATE social_profiles SET last_seen = ?, updated_at = ? WHERE user_id = ?").run(ts, ts, userId);
    return ts;
  }

  public setCurrentlyPlaying(userId: string, track: StoredProfile["currentlyPlaying"] | null): void {
    this.db
      .prepare("UPDATE social_profiles SET currently_playing_json = ?, updated_at = ? WHERE user_id = ?")
      .run(track ? JSON.stringify(track) : null, new Date().toISOString(), userId);
  }

  public searchProfiles(queryText: string, excludeUserId: string, onlineSet: Set<string>, limit = 30): StoredProfile[] {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    const like = `%${q}%`;
    const phoneNorm = normalizePhone(q);
    const rows = this.db
      .prepare(`
        SELECT * FROM social_profiles
        WHERE user_id != ?
          AND (
            lower(display_name) LIKE ?
            OR lower(username) LIKE ?
            OR lower(email) LIKE ?
            OR (? != '' AND phone_norm LIKE ?)
          )
        ORDER BY display_name ASC
        LIMIT ?
      `)
      .all(excludeUserId, like, like, like, phoneNorm, phoneNorm ? `%${phoneNorm}%` : "", limit) as any[];
    return rows.map((r) => this.rowToProfile(r, onlineSet, true));
  }

  public listDiscoverableUsers(excludeUserId: string, onlineSet: Set<string>, limit = 30): StoredProfile[] {
    const rows = this.db
      .prepare(`
        SELECT * FROM social_profiles
        WHERE user_id != ?
        ORDER BY updated_at DESC
        LIMIT ?
      `)
      .all(excludeUserId, limit) as any[];
    return rows.map((r) => this.rowToProfile(r, onlineSet, true));
  }

  public matchContacts(
    contacts: Array<{ name?: string; email?: string; phone?: string }>,
    currentUserId: string,
    onlineSet: Set<string>
  ): {
    matched: Array<{ contactName: string; matchedBy: "email" | "phone"; user: StoredProfile; friendshipStatus: string | null }>;
    unmatched: Array<{ name: string; email?: string; phone?: string }>;
  } {
    const matched: Array<{ contactName: string; matchedBy: "email" | "phone"; user: StoredProfile; friendshipStatus: string | null }> = [];
    const unmatched: Array<{ name: string; email?: string; phone?: string }> = [];
    const seenUserIds = new Set<string>();

    const byEmailStmt = this.db.prepare("SELECT * FROM social_profiles WHERE lower(email) = ? AND user_id != ?");
    const byPhoneStmt = this.db.prepare("SELECT * FROM social_profiles WHERE phone_norm = ? AND phone_norm != '' AND user_id != ?");

    for (const c of contacts.slice(0, 500)) {
      const email = (c.email || "").trim().toLowerCase();
      const phoneRaw = (c.phone || "").trim();
      const phoneNorm = normalizePhone(phoneRaw);
      let foundRow: any = null;
      let matchedBy: "email" | "phone" = "email";

      if (email) {
        foundRow = byEmailStmt.get(email, currentUserId);
        matchedBy = "email";
      }
      if (!foundRow && phoneNorm && phoneNorm.length >= 7) {
        foundRow = byPhoneStmt.get(phoneNorm, currentUserId);
        matchedBy = "phone";
      }

      if (foundRow) {
        if (!seenUserIds.has(foundRow.user_id)) {
          seenUserIds.add(foundRow.user_id);
          const fsRow = this.getFriendship(currentUserId, foundRow.user_id);
          matched.push({
            contactName: c.name || foundRow.display_name,
            matchedBy,
            user: this.rowToProfile(foundRow, onlineSet, true),
            friendshipStatus: fsRow?.status || null,
          });
        }
      } else if (email || phoneRaw) {
        unmatched.push({
          name: c.name || email || phoneRaw,
          email: email || undefined,
          phone: phoneRaw || undefined,
        });
      }
    }

    return { matched, unmatched };
  }

  // ─── Friendships ────────────────────────────────────────────────────────────

  public getFriendship(userId1: string, userId2: string): any | null {
    const [a, b] = this.pairKey(userId1, userId2);
    return this.db.prepare("SELECT * FROM friendships WHERE user_a = ? AND user_b = ?").get(a, b) || null;
  }

  public sendFriendRequest(fromUserId: string, toUserId: string): { id: string; status: string; autoAccepted?: boolean } {
    if (fromUserId === toUserId) {
      throw new Error("Cannot send a friend request to yourself");
    }
    const target = this.db.prepare("SELECT user_id FROM social_profiles WHERE user_id = ?").get(toUserId);
    if (!target) {
      throw new Error("User not found");
    }

    const [a, b] = this.pairKey(fromUserId, toUserId);
    const now = new Date().toISOString();
    const existing = this.db.prepare("SELECT * FROM friendships WHERE user_a = ? AND user_b = ?").get(a, b) as any;

    if (existing) {
      if (existing.status === "accepted") return { id: existing.id, status: "accepted" };
      if (existing.status === "blocked") throw new Error("Unable to send friend request to this user");
      if (existing.status === "pending" && existing.requested_by !== fromUserId) {
        // Mutual request -> auto accept!
        this.db.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?").run(now, existing.id);
        return { id: existing.id, status: "accepted", autoAccepted: true };
      }
      if (existing.status === "declined") {
        this.db
          .prepare("UPDATE friendships SET status = 'pending', requested_by = ?, updated_at = ? WHERE id = ?")
          .run(fromUserId, now, existing.id);
        return { id: existing.id, status: "pending" };
      }
      return { id: existing.id, status: existing.status };
    }

    const id = crypto.randomUUID();
    this.db
      .prepare(`
        INSERT INTO friendships (id, user_a, user_b, requested_by, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'pending', ?, ?)
      `)
      .run(id, a, b, fromUserId, now, now);
    return { id, status: "pending" };
  }

  public respondFriendRequest(
    requestId: string,
    actorId: string,
    action: "accepted" | "declined" | "blocked"
  ): { id: string; userA: string; userB: string; status: string } | null {
    const row = this.db.prepare("SELECT * FROM friendships WHERE id = ?").get(requestId) as any;
    if (!row) return null;
    if (row.user_a !== actorId && row.user_b !== actorId) return null;
    if (action === "accepted" && row.requested_by === actorId) {
      throw new Error("You cannot accept your own friend request");
    }
    this.db
      .prepare("UPDATE friendships SET status = ?, updated_at = ? WHERE id = ?")
      .run(action, new Date().toISOString(), requestId);
    return { id: row.id, userA: row.user_a, userB: row.user_b, status: action };
  }

  public autoAddFriend(userId: string, otherUserId: string): { id: string; status: string; newlyAdded: boolean } {
    if (userId === otherUserId) {
      return { id: "", status: "self", newlyAdded: false };
    }
    const target = this.db.prepare("SELECT user_id FROM social_profiles WHERE user_id = ?").get(otherUserId);
    if (!target) {
      return { id: "", status: "missing", newlyAdded: false };
    }
    const [a, b] = this.pairKey(userId, otherUserId);
    const now = new Date().toISOString();
    const existing = this.db.prepare("SELECT * FROM friendships WHERE user_a = ? AND user_b = ?").get(a, b) as any;
    if (existing) {
      if (existing.status === "blocked") {
        return { id: existing.id, status: "blocked", newlyAdded: false };
      }
      if (existing.status === "accepted") {
        return { id: existing.id, status: "accepted", newlyAdded: false };
      }
      this.db.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?").run(now, existing.id);
      return { id: existing.id, status: "accepted", newlyAdded: true };
    }
    const id = crypto.randomUUID();
    this.db
      .prepare(`
        INSERT INTO friendships (id, user_a, user_b, requested_by, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'accepted', ?, ?)
      `)
      .run(id, a, b, userId, now, now);
    return { id, status: "accepted", newlyAdded: true };
  }

  public removeFriendship(userId: string, otherUserId: string): boolean {
    const [a, b] = this.pairKey(userId, otherUserId);
    const res = this.db.prepare("DELETE FROM friendships WHERE user_a = ? AND user_b = ?").run(a, b);
    return res.changes > 0;
  }

  public blockUser(actorId: string, targetUserId: string): void {
    const [a, b] = this.pairKey(actorId, targetUserId);
    const now = new Date().toISOString();
    const existing = this.db.prepare("SELECT id FROM friendships WHERE user_a = ? AND user_b = ?").get(a, b) as any;
    if (existing) {
      this.db
        .prepare("UPDATE friendships SET status = 'blocked', requested_by = ?, updated_at = ? WHERE id = ?")
        .run(actorId, now, existing.id);
    } else {
      this.db
        .prepare("INSERT INTO friendships (id, user_a, user_b, requested_by, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'blocked', ?, ?)")
        .run(crypto.randomUUID(), a, b, actorId, now, now);
    }
  }

  public listFriends(userId: string, onlineSet: Set<string>): StoredProfile[] {
    const rows = this.db
      .prepare(`
        SELECT p.* FROM friendships f
        JOIN social_profiles p ON p.user_id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
        WHERE (f.user_a = ? OR f.user_b = ?) AND f.status = 'accepted'
        ORDER BY p.display_name ASC
      `)
      .all(userId, userId, userId) as any[];
    return rows.map((r) => this.rowToProfile(r, onlineSet, true));
  }

  public listIncomingRequests(userId: string, onlineSet: Set<string>): Array<{ id: string; from: StoredProfile; createdAt: string }> {
    const rows = this.db
      .prepare(`
        SELECT f.id, f.created_at, p.*
        FROM friendships f
        JOIN social_profiles p ON p.user_id = f.requested_by
        WHERE (f.user_a = ? OR f.user_b = ?)
          AND f.status = 'pending'
          AND f.requested_by != ?
        ORDER BY f.created_at DESC
      `)
      .all(userId, userId, userId) as any[];
    return rows.map((r) => ({
      id: r.id,
      from: this.rowToProfile(r, onlineSet, true),
      createdAt: r.created_at,
    }));
  }

  public listOutgoingRequests(userId: string, onlineSet: Set<string>): Array<{ id: string; to: StoredProfile; createdAt: string }> {
    const rows = this.db
      .prepare(`
        SELECT f.id, f.created_at, p.*
        FROM friendships f
        JOIN social_profiles p ON p.user_id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
        WHERE (f.user_a = ? OR f.user_b = ?)
          AND f.status = 'pending'
          AND f.requested_by = ?
        ORDER BY f.created_at DESC
      `)
      .all(userId, userId, userId, userId) as any[];
    return rows.map((r) => ({
      id: r.id,
      to: this.rowToProfile(r, onlineSet, true),
      createdAt: r.created_at,
    }));
  }

  // ─── Chats ──────────────────────────────────────────────────────────────────

  public isChatMember(chatId: string, userId: string): boolean {
    const row = this.db
      .prepare("SELECT 1 FROM chat_members WHERE chat_id = ? AND user_id = ?")
      .get(chatId, userId);
    return !!row;
  }

  public getChatMemberIds(chatId: string): string[] {
    const rows = this.db
      .prepare("SELECT user_id FROM chat_members WHERE chat_id = ?")
      .all(chatId) as any[];
    return rows.map((r) => r.user_id);
  }

  public getOrCreateDM(userId: string, targetUserId: string, onlineSet: Set<string>): StoredChat {
    if (userId === targetUserId) throw new Error("Cannot message yourself");
    const target = this.db.prepare("SELECT user_id FROM social_profiles WHERE user_id = ?").get(targetUserId);
    if (!target) throw new Error("User not found");

    const fsRow = this.getFriendship(userId, targetUserId);
    if (fsRow?.status === "blocked") {
      throw new Error("Cannot start a conversation with this user");
    }

    const existing = this.db
      .prepare(`
        SELECT c.id FROM chats c
        JOIN chat_members m1 ON m1.chat_id = c.id AND m1.user_id = ?
        JOIN chat_members m2 ON m2.chat_id = c.id AND m2.user_id = ?
        WHERE c.type = 'dm'
        LIMIT 1
      `)
      .get(userId, targetUserId) as any;

    if (existing) {
      return this.getChatForUser(existing.id, userId, onlineSet)!;
    }

    const chatId = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare("INSERT INTO chats (id, type, created_by, created_at, updated_at) VALUES (?, 'dm', ?, ?, ?)")
      .run(chatId, userId, now, now);
    this.db
      .prepare("INSERT INTO chat_members (chat_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)")
      .run(chatId, userId, now);
    this.db
      .prepare("INSERT INTO chat_members (chat_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)")
      .run(chatId, targetUserId, now);

    return this.getChatForUser(chatId, userId, onlineSet)!;
  }

  public createGroupChat(
    creatorId: string,
    name: string,
    memberIds: string[],
    onlineSet: Set<string>
  ): StoredChat {
    const cleanName = name.trim().slice(0, 60);
    if (!cleanName) throw new Error("Group name is required");

    const uniqueMembers = Array.from(new Set([creatorId, ...memberIds])).filter(Boolean);
    if (uniqueMembers.length < 2) {
      throw new Error("Add at least one member to create a group");
    }

    const chatId = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare("INSERT INTO chats (id, type, name, created_by, created_at, updated_at) VALUES (?, 'group', ?, ?, ?, ?)")
      .run(chatId, cleanName, creatorId, now, now);

    const insertMember = this.db.prepare(
      "INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)"
    );
    for (const uid of uniqueMembers) {
      const exists = this.db.prepare("SELECT user_id FROM social_profiles WHERE user_id = ?").get(uid);
      if (exists) {
        insertMember.run(chatId, uid, uid === creatorId ? "admin" : "member", now);
      }
    }

    const creator = this.getProfile(creatorId, onlineSet);
    this.createMessage({
      chatId,
      senderId: creatorId,
      type: "system",
      text: `${creator?.displayName || "Someone"} created group "${cleanName}"`,
    });

    return this.getChatForUser(chatId, creatorId, onlineSet)!;
  }

  public addGroupMembers(chatId: string, actorId: string, memberIds: string[], onlineSet: Set<string>): StoredChat | null {
    const chat = this.db.prepare("SELECT * FROM chats WHERE id = ? AND type = 'group'").get(chatId) as any;
    if (!chat || !this.isChatMember(chatId, actorId)) return null;

    const now = new Date().toISOString();
    const insertMember = this.db.prepare(
      "INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)"
    );
    const addedNames: string[] = [];
    for (const uid of memberIds) {
      const prof = this.getProfile(uid, onlineSet);
      if (prof && !this.isChatMember(chatId, uid)) {
        insertMember.run(chatId, uid, now);
        addedNames.push(prof.displayName);
      }
    }
    if (addedNames.length > 0) {
      this.createMessage({
        chatId,
        senderId: actorId,
        type: "system",
        text: `Added ${addedNames.join(", ")} to the group`,
      });
    }
    return this.getChatForUser(chatId, actorId, onlineSet);
  }

  public removeGroupMember(chatId: string, actorId: string, targetUserId: string, onlineSet: Set<string>): boolean {
    const chat = this.db.prepare("SELECT * FROM chats WHERE id = ? AND type = 'group'").get(chatId) as any;
    if (!chat || !this.isChatMember(chatId, actorId)) return false;

    const target = this.getProfile(targetUserId, onlineSet);
    const res = this.db.prepare("DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?").run(chatId, targetUserId);
    if (res.changes > 0 && target) {
      this.createMessage({
        chatId,
        senderId: actorId,
        type: "system",
        text: actorId === targetUserId ? `${target.displayName} left the group` : `Removed ${target.displayName}`,
      });
    }
    return res.changes > 0;
  }

  public updateChatFlags(chatId: string, userId: string, flags: { pinned?: boolean; muted?: boolean }): boolean {
    const sets: string[] = [];
    const params: any[] = [];
    if (flags.pinned !== undefined) {
      sets.push("pinned = ?");
      params.push(flags.pinned ? 1 : 0);
    }
    if (flags.muted !== undefined) {
      sets.push("muted = ?");
      params.push(flags.muted ? 1 : 0);
    }
    if (sets.length === 0) return false;
    params.push(chatId, userId);
    const res = this.db
      .prepare(`UPDATE chat_members SET ${sets.join(", ")} WHERE chat_id = ? AND user_id = ?`)
      .run(...params);
    return res.changes > 0;
  }

  private computeMessageStatus(
    row: any,
    otherMemberIds: string[]
  ): { status: "sent" | "delivered" | "read"; deliveredTo: string[]; readBy: string[]; isRead: boolean } {
    const deliveredTo = this.safeJsonParse<string[]>(row.delivered_to_json, []);
    const readBy = this.safeJsonParse<string[]>(row.read_by_json, []);
    if (otherMemberIds.length > 0 && otherMemberIds.every((id) => readBy.includes(id))) {
      return { status: "read", deliveredTo, readBy, isRead: true };
    }
    if (otherMemberIds.length > 0 && otherMemberIds.some((id) => deliveredTo.includes(id) || readBy.includes(id))) {
      return { status: "delivered", deliveredTo, readBy, isRead: false };
    }
    return { status: "sent", deliveredTo, readBy, isRead: readBy.length > 0 };
  }

  private rowToMessage(row: any, allMemberIds: string[]): StoredMessage {
    const otherIds = allMemberIds.filter((id) => id !== row.sender_id);
    const { status, deliveredTo, readBy, isRead } = this.computeMessageStatus(row, otherIds);
    const payload = this.safeJsonParse<any>(row.payload_json, {});
    const reactions = this.safeJsonParse<{ emoji: string; userIds: string[] }[]>(row.reactions_json, []);

    let replyPreview: StoredMessage["replyPreview"];
    if (row.reply_to_id) {
      const parent = this.db
        .prepare("SELECT id, sender_id, type, text, deleted_at FROM messages WHERE id = ?")
        .get(row.reply_to_id) as any;
      if (parent) {
        replyPreview = {
          id: parent.id,
          senderId: parent.sender_id,
          type: parent.type,
          text: parent.deleted_at ? "Message deleted" : parent.text || undefined,
        };
      }
    }

    return {
      id: row.id,
      chatId: row.chat_id,
      senderId: row.sender_id,
      type: row.type as SocialMessageType,
      text: row.deleted_at ? "This message was deleted" : row.text || undefined,
      track: row.deleted_at ? undefined : payload.track,
      playlist: row.deleted_at ? undefined : payload.playlist,
      musicLink: row.deleted_at ? undefined : payload.musicLink,
      attachment: row.deleted_at ? undefined : payload.attachment,
      forwarded: row.deleted_at ? undefined : Boolean(payload.forwarded),
      replyTo: row.reply_to_id || undefined,
      replyPreview,
      status,
      deliveredTo,
      readBy,
      reactions,
      createdAt: row.created_at,
      isRead,
      deleted: !!row.deleted_at,
    };
  }

  public getChatForUser(chatId: string, userId: string, onlineSet: Set<string>): StoredChat | null {
    const membership = this.db
      .prepare("SELECT * FROM chat_members WHERE chat_id = ? AND user_id = ?")
      .get(chatId, userId) as any;
    if (!membership) return null;

    const chat = this.db.prepare("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
    if (!chat) return null;

    const memberIds = this.getChatMemberIds(chatId);
    const otherMembers: StoredProfile[] = [];
    for (const mid of memberIds) {
      if (mid === userId) continue;
      const p = this.getProfile(mid, onlineSet, false);
      if (p) otherMembers.push(p);
    }

    const autoDeleteSec = Number(chat.auto_delete_sec || 0);
    if (autoDeleteSec > 0) {
      const cutoffIso = new Date(Date.now() - autoDeleteSec * 1000).toISOString();
      this.db
        .prepare("DELETE FROM messages WHERE chat_id = ? AND created_at < ?")
        .run(chatId, cutoffIso);
    }

    const msgRows = this.db
      .prepare("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at DESC LIMIT 50")
      .all(chatId) as any[];
    const visibleRows = msgRows.filter((r) => {
      const deletedFor = this.safeJsonParse<string[]>(r.deleted_for_json, []);
      return !deletedFor.includes(userId);
    });
    const messages = visibleRows.reverse().map((r) => this.rowToMessage(r, memberIds));

    const unreadRow = this.db
      .prepare(`
        SELECT COUNT(*) as cnt FROM messages
        WHERE chat_id = ? AND sender_id != ? AND deleted_at IS NULL
          AND type != 'system'
          AND read_by_json NOT LIKE ?
          AND deleted_for_json NOT LIKE ?
      `)
      .get(chatId, userId, `%"${userId}"%`, `%"${userId}"%`) as any;

    const mutedUntil: string | undefined = membership.muted_until || undefined;
    const isTimedMuted = mutedUntil ? new Date(mutedUntil).getTime() > Date.now() : false;

    return {
      id: chat.id,
      type: chat.type,
      name: chat.name || undefined,
      groupAvatarUrl: chat.avatar_url || undefined,
      createdBy: chat.created_by,
      members: otherMembers,
      memberIds,
      messages,
      lastMessage: messages[messages.length - 1],
      unreadCount: Number(unreadRow?.cnt || 0),
      isPinned: !!membership.pinned,
      isMuted: !!membership.muted || isTimedMuted,
      mutedUntil: isTimedMuted ? mutedUntil : undefined,
      muteSound: !!membership.mute_sound,
      wallpaper: membership.wallpaper || undefined,
      autoDeleteSec,
      updatedAt: chat.updated_at,
    };
  }

  public listChatsForUser(userId: string, onlineSet: Set<string>): StoredChat[] {
    const rows = this.db
      .prepare(`
        SELECT c.id FROM chats c
        JOIN chat_members cm ON cm.chat_id = c.id
        WHERE cm.user_id = ?
        ORDER BY cm.pinned DESC, c.updated_at DESC
        LIMIT 100
      `)
      .all(userId) as any[];

    const chats: StoredChat[] = [];
    for (const r of rows) {
      const c = this.getChatForUser(r.id, userId, onlineSet);
      if (c) chats.push(c);
    }
    return chats;
  }

  // ─── Messages ───────────────────────────────────────────────────────────────

  public createMessage(input: {
    chatId: string;
    senderId: string;
    type: SocialMessageType;
    text?: string;
    payload?: any;
    replyTo?: string;
    deliveredTo?: string[];
  }): StoredMessage {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const delivered = Array.from(new Set(input.deliveredTo || []));
    const readBy = [input.senderId];

    this.db
      .prepare(`
        INSERT INTO messages (
          id, chat_id, sender_id, type, text, payload_json, reply_to_id,
          delivered_to_json, read_by_json, reactions_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)
      `)
      .run(
        id,
        input.chatId,
        input.senderId,
        input.type,
        input.text ?? null,
        input.payload ? JSON.stringify(input.payload) : null,
        input.replyTo || null,
        JSON.stringify(delivered),
        JSON.stringify(readBy),
        now
      );

    this.db.prepare("UPDATE chats SET updated_at = ? WHERE id = ?").run(now, input.chatId);

    const row = this.db.prepare("SELECT * FROM messages WHERE id = ?").get(id);
    const memberIds = this.getChatMemberIds(input.chatId);
    return this.rowToMessage(row, memberIds);
  }

  public getMessages(chatId: string, beforeIso?: string, limit = 50, viewerUserId?: string): StoredMessage[] {
    const memberIds = this.getChatMemberIds(chatId);
    const rows = beforeIso
      ? (this.db
          .prepare("SELECT * FROM messages WHERE chat_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?")
          .all(chatId, beforeIso, limit) as any[])
      : (this.db
          .prepare("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at DESC LIMIT ?")
          .all(chatId, limit) as any[]);
    const filtered = viewerUserId
      ? rows.filter((r) => {
          const deletedFor = this.safeJsonParse<string[]>(r.deleted_for_json, []);
          return !deletedFor.includes(viewerUserId);
        })
      : rows;
    return filtered.reverse().map((r) => this.rowToMessage(r, memberIds));
  }

  public getMessageById(chatId: string, messageId: string): StoredMessage | null {
    const row = this.db
      .prepare("SELECT * FROM messages WHERE id = ? AND chat_id = ?")
      .get(messageId, chatId) as any;
    if (!row) return null;
    const memberIds = this.getChatMemberIds(chatId);
    return this.rowToMessage(row, memberIds);
  }

  public updateChatSettings(
    chatId: string,
    userId: string,
    updates: {
      pinned?: boolean;
      muted?: boolean;
      mutedUntil?: string | null;
      muteSound?: boolean;
      wallpaper?: string | null;
      autoDeleteSec?: number;
    }
  ): boolean {
    if (!this.isChatMember(chatId, userId)) return false;

    if (typeof updates.pinned === "boolean") {
      this.db.prepare("UPDATE chat_members SET pinned = ? WHERE chat_id = ? AND user_id = ?").run(updates.pinned ? 1 : 0, chatId, userId);
    }
    if (typeof updates.muted === "boolean") {
      this.db.prepare("UPDATE chat_members SET muted = ? WHERE chat_id = ? AND user_id = ?").run(updates.muted ? 1 : 0, chatId, userId);
      if (!updates.muted) {
        this.db.prepare("UPDATE chat_members SET muted_until = NULL WHERE chat_id = ? AND user_id = ?").run(chatId, userId);
      }
    }
    if (updates.mutedUntil !== undefined) {
      this.db
        .prepare("UPDATE chat_members SET muted_until = ?, muted = ? WHERE chat_id = ? AND user_id = ?")
        .run(updates.mutedUntil || null, updates.mutedUntil ? 1 : 0, chatId, userId);
    }
    if (typeof updates.muteSound === "boolean") {
      this.db.prepare("UPDATE chat_members SET mute_sound = ? WHERE chat_id = ? AND user_id = ?").run(updates.muteSound ? 1 : 0, chatId, userId);
    }
    if (updates.wallpaper !== undefined) {
      const cleanWp = updates.wallpaper ? String(updates.wallpaper).slice(0, 500) : null;
      this.db.prepare("UPDATE chat_members SET wallpaper = ? WHERE chat_id = ? AND user_id = ?").run(cleanWp, chatId, userId);
    }
    if (typeof updates.autoDeleteSec === "number" && Number.isFinite(updates.autoDeleteSec)) {
      const allowed = [0, 86400, 604800, 2592000];
      const val = allowed.includes(updates.autoDeleteSec) ? updates.autoDeleteSec : 0;
      this.db.prepare("UPDATE chats SET auto_delete_sec = ? WHERE id = ?").run(val, chatId);
    }
    return true;
  }

  public clearChatHistory(chatId: string, userId: string, scope: "me" | "everyone"): boolean {
    if (!this.isChatMember(chatId, userId)) return false;
    if (scope === "everyone") {
      this.db.prepare("DELETE FROM messages WHERE chat_id = ?").run(chatId);
      return true;
    }
    const rows = this.db.prepare("SELECT id, deleted_for_json FROM messages WHERE chat_id = ?").all(chatId) as any[];
    const stmt = this.db.prepare("UPDATE messages SET deleted_for_json = ? WHERE id = ?");
    for (const r of rows) {
      const list = this.safeJsonParse<string[]>(r.deleted_for_json, []);
      if (!list.includes(userId)) {
        list.push(userId);
        stmt.run(JSON.stringify(list), r.id);
      }
    }
    return true;
  }

  public deleteChatForUser(chatId: string, userId: string): boolean {
    if (!this.isChatMember(chatId, userId)) return false;
    const chat = this.db.prepare("SELECT type FROM chats WHERE id = ?").get(chatId) as any;
    if (!chat) return false;
    if (chat.type === "dm") {
      // Remove chat completely if both members leave, otherwise clear for user & remove membership
      this.db.prepare("DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?").run(chatId, userId);
      const remaining = this.db.prepare("SELECT COUNT(*) as cnt FROM chat_members WHERE chat_id = ?").get(chatId) as any;
      if (Number(remaining?.cnt || 0) === 0) {
        this.db.prepare("DELETE FROM chats WHERE id = ?").run(chatId);
      }
      return true;
    }
    this.db.prepare("DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?").run(chatId, userId);
    return true;
  }

  public getContactNicknames(ownerId: string): Record<string, string> {
    const rows = this.db
      .prepare("SELECT target_user_id, nickname FROM contact_nicknames WHERE owner_id = ?")
      .all(ownerId) as any[];
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.target_user_id] = r.nickname;
    }
    return map;
  }

  public setContactNickname(ownerId: string, targetUserId: string, nickname: string): void {
    const clean = nickname.trim().slice(0, 60);
    if (!clean) {
      this.db
        .prepare("DELETE FROM contact_nicknames WHERE owner_id = ? AND target_user_id = ?")
        .run(ownerId, targetUserId);
      return;
    }
    this.db
      .prepare(`
        INSERT INTO contact_nicknames (owner_id, target_user_id, nickname, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(owner_id, target_user_id) DO UPDATE SET nickname = excluded.nickname, updated_at = excluded.updated_at
      `)
      .run(ownerId, targetUserId, clean, new Date().toISOString());
  }

  public createReport(reporterId: string, targetUserId: string | null, chatId: string | null, reason: string): string {
    const id = crypto.randomUUID();
    this.db
      .prepare(`
        INSERT INTO user_reports (id, reporter_id, target_user_id, chat_id, reason, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(id, reporterId, targetUserId, chatId, reason.trim().slice(0, 500), new Date().toISOString());
    return id;
  }

  public searchMessages(chatId: string, queryText: string, limit = 40): StoredMessage[] {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    const memberIds = this.getChatMemberIds(chatId);
    const like = `%${q}%`;
    const rows = this.db
      .prepare(`
        SELECT * FROM messages
        WHERE chat_id = ? AND deleted_at IS NULL
          AND (lower(COALESCE(text, '')) LIKE ? OR lower(COALESCE(payload_json, '')) LIKE ?)
        ORDER BY created_at DESC
        LIMIT ?
      `)
      .all(chatId, like, like, limit) as any[];
    return rows.map((r) => this.rowToMessage(r, memberIds));
  }

  public markChatRead(chatId: string, userId: string): string[] {
    const rows = this.db
      .prepare(`
        SELECT id, delivered_to_json, read_by_json FROM messages
        WHERE chat_id = ? AND sender_id != ? AND deleted_at IS NULL
          AND read_by_json NOT LIKE ?
      `)
      .all(chatId, userId, `%"${userId}"%`) as any[];

    const updatedIds: string[] = [];
    const updateStmt = this.db.prepare(
      "UPDATE messages SET delivered_to_json = ?, read_by_json = ? WHERE id = ?"
    );

    for (const r of rows) {
      const delivered = this.safeJsonParse<string[]>(r.delivered_to_json, []);
      const readBy = this.safeJsonParse<string[]>(r.read_by_json, []);
      if (!delivered.includes(userId)) delivered.push(userId);
      if (!readBy.includes(userId)) readBy.push(userId);
      updateStmt.run(JSON.stringify(delivered), JSON.stringify(readBy), r.id);
      updatedIds.push(r.id);
    }

    this.db
      .prepare("UPDATE chat_members SET last_read_at = ? WHERE chat_id = ? AND user_id = ?")
      .run(new Date().toISOString(), chatId, userId);

    return updatedIds;
  }

  public markMessagesDeliveredForUser(userId: string): Array<{ chatId: string; messageIds: string[] }> {
    const rows = this.db
      .prepare(`
        SELECT m.id, m.chat_id, m.delivered_to_json
        FROM messages m
        JOIN chat_members cm ON cm.chat_id = m.chat_id AND cm.user_id = ?
        WHERE m.sender_id != ? AND m.deleted_at IS NULL
          AND m.delivered_to_json NOT LIKE ?
      `)
      .all(userId, userId, `%"${userId}"%`) as any[];

    const byChat = new Map<string, string[]>();
    const updateStmt = this.db.prepare("UPDATE messages SET delivered_to_json = ? WHERE id = ?");

    for (const r of rows) {
      const delivered = this.safeJsonParse<string[]>(r.delivered_to_json, []);
      if (!delivered.includes(userId)) {
        delivered.push(userId);
        updateStmt.run(JSON.stringify(delivered), r.id);
        if (!byChat.has(r.chat_id)) byChat.set(r.chat_id, []);
        byChat.get(r.chat_id)!.push(r.id);
      }
    }

    return Array.from(byChat.entries()).map(([chatId, messageIds]) => ({ chatId, messageIds }));
  }

  public toggleReaction(
    chatId: string,
    messageId: string,
    userId: string,
    emoji: string
  ): { emoji: string; userIds: string[] }[] | null {
    const row = this.db
      .prepare("SELECT reactions_json FROM messages WHERE id = ? AND chat_id = ?")
      .get(messageId, chatId) as any;
    if (!row) return null;

    let reactions = this.safeJsonParse<{ emoji: string; userIds: string[] }[]>(row.reactions_json, []);
    const existing = reactions.find((r) => r.emoji === emoji);
    if (existing) {
      if (existing.userIds.includes(userId)) {
        existing.userIds = existing.userIds.filter((id) => id !== userId);
      } else {
        existing.userIds.push(userId);
      }
      reactions = reactions.filter((r) => r.userIds.length > 0);
    } else {
      reactions.push({ emoji, userIds: [userId] });
    }

    this.db
      .prepare("UPDATE messages SET reactions_json = ? WHERE id = ?")
      .run(JSON.stringify(reactions), messageId);
    return reactions;
  }

  public deleteMessageForMe(chatId: string, messageId: string, userId: string): boolean {
    const row = this.db
      .prepare("SELECT deleted_for_json FROM messages WHERE id = ? AND chat_id = ?")
      .get(messageId, chatId) as any;
    if (!row) return false;
    const list = this.safeJsonParse<string[]>(row.deleted_for_json, []);
    if (!list.includes(userId)) {
      list.push(userId);
      this.db
        .prepare("UPDATE messages SET deleted_for_json = ? WHERE id = ?")
        .run(JSON.stringify(list), messageId);
    }
    return true;
  }

  public deleteMessage(chatId: string, messageId: string, userId: string): boolean {
    const row = this.db
      .prepare("SELECT sender_id FROM messages WHERE id = ? AND chat_id = ?")
      .get(messageId, chatId) as any;
    if (!row || row.sender_id !== userId) return false;
    this.db
      .prepare("UPDATE messages SET deleted_at = ?, text = NULL, payload_json = NULL WHERE id = ?")
      .run(new Date().toISOString(), messageId);
    return true;
  }

  // ─── Attachments ────────────────────────────────────────────────────────────

  public createAttachment(input: {
    id: string;
    chatId: string;
    uploaderId: string;
    originalName: string;
    storedName: string;
    mimeType: string;
    sizeBytes: number;
    kind: StoredAttachment["kind"];
    durationSec?: number;
  }): StoredAttachment {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO attachments (
          id, chat_id, uploader_id, original_name, stored_name, mime_type,
          size_bytes, kind, duration_sec, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.id,
        input.chatId,
        input.uploaderId,
        input.originalName,
        input.storedName,
        input.mimeType,
        input.sizeBytes,
        input.kind,
        input.durationSec ?? null,
        now
      );

    return {
      ...input,
      url: `/api/social/files/${input.id}`,
      downloadUrl: `/api/social/files/${input.id}?download=1`,
      createdAt: now,
    };
  }

  public getAttachment(attachmentId: string): StoredAttachment | null {
    const row = this.db.prepare("SELECT * FROM attachments WHERE id = ?").get(attachmentId) as any;
    if (!row) return null;
    return {
      id: row.id,
      chatId: row.chat_id,
      uploaderId: row.uploader_id,
      originalName: row.original_name,
      storedName: row.stored_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      kind: row.kind,
      durationSec: row.duration_sec ?? undefined,
      url: `/api/social/files/${row.id}`,
      downloadUrl: `/api/social/files/${row.id}?download=1`,
      createdAt: row.created_at,
    };
  }

  // ─── Contact Invites ────────────────────────────────────────────────────────

  public createInvite(inviterId: string, contact: { name?: string; email?: string; phone?: string }) {
    const id = crypto.randomUUID();
    const inviteCode = crypto.randomBytes(6).toString("hex");
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO contact_invites (id, inviter_id, contact_name, email, phone, invite_code, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(id, inviterId, contact.name || "", contact.email || "", contact.phone || "", inviteCode, now);
    return { id, inviteCode, createdAt: now };
  }

  public listInvites(inviterId: string) {
    return this.db
      .prepare("SELECT id, contact_name as contactName, email, phone, invite_code as inviteCode, created_at as createdAt FROM contact_invites WHERE inviter_id = ? ORDER BY created_at DESC LIMIT 50")
      .all(inviterId) as any[];
  }

  // ─── Push Notification Tokens (Mobile Expo Push) ───────────────────────────

  public upsertPushToken(userId: string, token: string, platform: string) {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO push_tokens (user_id, token, platform, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, token) DO UPDATE SET platform = excluded.platform, updated_at = excluded.updated_at
      `)
      .run(userId, token, platform, now);
  }

  public removePushToken(userId: string, token: string) {
    this.db.prepare("DELETE FROM push_tokens WHERE user_id = ? AND token = ?").run(userId, token);
  }

  public getPushTokensForUsers(userIds: string[]): string[] {
    if (userIds.length === 0) return [];
    const placeholders = userIds.map(() => "?").join(",");
    const rows = this.db
      .prepare(`SELECT DISTINCT token FROM push_tokens WHERE user_id IN (${placeholders})`)
      .all(...userIds) as any[];
    return rows.map((r) => r.token).filter((t) => typeof t === "string" && t.startsWith("ExponentPushToken"));
  }

  // ─── Artist Follows (Persistent Real Follower Counts) ──────────────────────

  public normalizeArtistKey(name: string): string {
    return (name || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  public isFollowingArtist(userId: string, artistName: string): boolean {
    const key = this.normalizeArtistKey(artistName);
    if (!key) return false;
    const row = this.db
      .prepare("SELECT 1 FROM artist_follows WHERE user_id = ? AND artist_key = ?")
      .get(userId, key);
    return !!row;
  }

  public getArtistFollowerCount(artistName: string): number {
    const key = this.normalizeArtistKey(artistName);
    if (!key) return 0;
    const row = this.db
      .prepare("SELECT COUNT(*) as cnt FROM artist_follows WHERE artist_key = ?")
      .get(key) as any;
    return Number(row?.cnt || 0);
  }

  public toggleFollowArtist(userId: string, artistName: string): { isFollowing: boolean; followerCount: number; artistName: string } {
    const cleanName = (artistName || "").trim().slice(0, 120);
    const key = this.normalizeArtistKey(cleanName);
    if (!key) throw new Error("Artist name is required");

    const existing = this.db
      .prepare("SELECT 1 FROM artist_follows WHERE user_id = ? AND artist_key = ?")
      .get(userId, key);

    if (existing) {
      this.db.prepare("DELETE FROM artist_follows WHERE user_id = ? AND artist_key = ?").run(userId, key);
      return { isFollowing: false, followerCount: this.getArtistFollowerCount(cleanName), artistName: cleanName };
    } else {
      this.db
        .prepare("INSERT INTO artist_follows (user_id, artist_key, artist_name, created_at) VALUES (?, ?, ?, ?)")
        .run(userId, key, cleanName, new Date().toISOString());
      return { isFollowing: true, followerCount: this.getArtistFollowerCount(cleanName), artistName: cleanName };
    }
  }

  public listFollowedArtists(userId: string): string[] {
    const rows = this.db
      .prepare("SELECT artist_name FROM artist_follows WHERE user_id = ? ORDER BY created_at DESC")
      .all(userId) as any[];
    return rows.map((r) => r.artist_name);
  }

  // ─── Stories & Music Notes (24-Hour Ephemeral Social Layer) ────────────────

  private isBlockedBetween(a: string, b: string): boolean {
    const f = this.getFriendship(a, b);
    return f?.status === "blocked";
  }

  private areFriends(a: string, b: string): boolean {
    const f = this.getFriendship(a, b);
    return f?.status === "accepted";
  }

  public canViewStory(viewerId: string, row: any): boolean {
    if (!row) return false;
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return false;
    if (row.user_id === viewerId) return true;
    if (this.isBlockedBetween(viewerId, row.user_id)) return false;

    // Owner explicitly hid their stories from viewer
    const ownerPref = this.db
      .prepare("SELECT hidden_from FROM story_preferences WHERE user_id = ? AND target_user_id = ?")
      .get(row.user_id, viewerId) as any;
    if (ownerPref?.hidden_from) return false;

    if (row.privacy === "everyone") return true;
    const mentioned = this.safeJsonParse<string[]>(row.mentions_json, []);
    if (mentioned.includes(viewerId)) return true;
    if (row.privacy === "friends") return this.areFriends(viewerId, row.user_id);
    if (row.privacy === "selected") {
      const allowed = this.safeJsonParse<string[]>(row.allowed_user_ids_json, []);
      return allowed.includes(viewerId);
    }
    return false;
  }

  private formatStory(row: any, viewerId: string, onlineSet: Set<string>) {
    const viewedRow = this.db
      .prepare("SELECT viewed_at FROM story_views WHERE story_id = ? AND viewer_id = ?")
      .get(row.id, viewerId) as any;

    const reactionsRows = this.db
      .prepare("SELECT emoji, user_id FROM story_reactions WHERE story_id = ?")
      .all(row.id) as any[];

    const reactionMap = new Map<string, string[]>();
    let myReaction: string | null = null;
    for (const rr of reactionsRows) {
      if (!reactionMap.has(rr.emoji)) reactionMap.set(rr.emoji, []);
      reactionMap.get(rr.emoji)!.push(rr.user_id);
      if (rr.user_id === viewerId) myReaction = rr.emoji;
    }

    const isOwner = row.user_id === viewerId;
    const viewCountRow = isOwner
      ? (this.db
          .prepare("SELECT COUNT(*) as cnt FROM story_views WHERE story_id = ? AND viewer_id != ?")
          .get(row.id, row.user_id) as any)
      : null;

    const mentionedUserIds = this.safeJsonParse<string[]>(row.mentions_json, []);
    const allowMentionRepost = Boolean(row.allow_mention_repost);
    const isMentionedMe = mentionedUserIds.includes(viewerId);
    const mentionedUsers = isOwner
      ? mentionedUserIds
          .map((uid) => this.getProfile(uid, onlineSet))
          .filter((u): u is NonNullable<typeof u> => Boolean(u))
      : undefined;

    return {
      id: row.id,
      userId: row.user_id,
      author: this.getProfile(row.user_id, onlineSet),
      type: row.type as "text" | "image" | "video" | "music",
      mediaUrl: row.media_stored_name ? `/api/social/stories/media/${row.id}` : undefined,
      mediaMimeType: row.media_mime_type || undefined,
      mediaSizeBytes: row.media_size_bytes || undefined,
      textContent: row.text_content || undefined,
      backgroundStyle: row.background_style || undefined,
      fontStyle: row.font_style || undefined,
      stickers: this.safeJsonParse<any[]>(row.stickers_json, []),
      caption: row.caption || undefined,
      music: this.safeJsonParse<any | null>(row.music_json, null) || undefined,
      privacy: row.privacy as "everyone" | "friends" | "selected",
      allowedUserIds: isOwner ? this.safeJsonParse<string[]>(row.allowed_user_ids_json, []) : undefined,
      mentionedUserIds: isOwner ? mentionedUserIds : undefined,
      mentionedUsers,
      allowMentionRepost,
      isMentionedMe,
      repostOfStoryId: row.repost_of_story_id || undefined,
      repostAuthorName: row.repost_author_name || undefined,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      isViewed: Boolean(viewedRow) || isOwner,
      myReaction,
      reactions: Array.from(reactionMap.entries()).map(([emoji, userIds]) => ({ emoji, userIds })),
      viewCount: isOwner ? Number(viewCountRow?.cnt || 0) : undefined,
    };
  }

  public getStoryRow(storyId: string): any | null {
    return this.db.prepare("SELECT * FROM stories WHERE id = ?").get(storyId) || null;
  }

  public createStory(input: {
    userId: string;
    type: "text" | "image" | "video" | "music";
    mediaStoredName?: string;
    mediaMimeType?: string;
    mediaSizeBytes?: number;
    textContent?: string;
    backgroundStyle?: string;
    fontStyle?: string;
    stickers?: any[];
    caption?: string;
    music?: any;
    privacy?: "everyone" | "friends" | "selected";
    allowedUserIds?: string[];
    mentionedUserIds?: string[];
    allowMentionRepost?: boolean;
    repostOfStoryId?: string;
    repostAuthorName?: string;
  }, onlineSet: Set<string>) {
    const id = `story_${crypto.randomUUID()}`;
    const now = new Date();
    const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const privacy = input.privacy === "everyone" || input.privacy === "selected" ? input.privacy : "friends";
    const allowedUserIds = Array.isArray(input.allowedUserIds)
      ? Array.from(new Set(input.allowedUserIds.map(String).filter(Boolean)))
      : [];
    const mentionedUserIds = Array.isArray(input.mentionedUserIds)
      ? Array.from(new Set(input.mentionedUserIds.map(String).filter((uid) => uid && uid !== input.userId))).slice(0, 50)
      : [];
    const allowMentionRepost = input.allowMentionRepost === false ? 0 : 1;

    this.db
      .prepare(
        `INSERT INTO stories (
          id, user_id, type, media_stored_name, media_mime_type, media_size_bytes,
          text_content, background_style, font_style, stickers_json, caption,
          music_json, privacy, allowed_user_ids_json, mentions_json, allow_mention_repost,
          repost_of_story_id, repost_author_name, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.userId,
        input.type,
        input.mediaStoredName || null,
        input.mediaMimeType || null,
        input.mediaSizeBytes || null,
        input.textContent ? String(input.textContent).slice(0, 600) : null,
        input.backgroundStyle ? String(input.backgroundStyle).slice(0, 200) : null,
        input.fontStyle ? String(input.fontStyle).slice(0, 40) : null,
        JSON.stringify(Array.isArray(input.stickers) ? input.stickers.slice(0, 40) : []),
        input.caption ? String(input.caption).slice(0, 240) : null,
        input.music ? JSON.stringify(input.music) : null,
        privacy,
        JSON.stringify(allowedUserIds),
        JSON.stringify(mentionedUserIds),
        allowMentionRepost,
        input.repostOfStoryId ? String(input.repostOfStoryId).slice(0, 120) : null,
        input.repostAuthorName ? String(input.repostAuthorName).slice(0, 80) : null,
        now.toISOString(),
        expires.toISOString()
      );

    const row = this.getStoryRow(id);
    return this.formatStory(row, input.userId, onlineSet);
  }

  public listStoryGroups(viewerId: string, onlineSet: Set<string>) {
    const nowIso = new Date().toISOString();
    const rows = this.db
      .prepare("SELECT * FROM stories WHERE expires_at > ? ORDER BY created_at ASC")
      .all(nowIso) as any[];

    const mutedRows = this.db
      .prepare("SELECT target_user_id FROM story_preferences WHERE user_id = ? AND muted = 1")
      .all(viewerId) as any[];
    const mutedSet = new Set(mutedRows.map((r) => r.target_user_id));

    const hiddenByMeRows = this.db
      .prepare("SELECT target_user_id FROM story_preferences WHERE user_id = ? AND hidden_from = 1")
      .all(viewerId) as any[];
    const hiddenFromSet = new Set(hiddenByMeRows.map((r) => r.target_user_id));

    const groupsMap = new Map<string, any[]>();
    for (const row of rows) {
      if (!this.canViewStory(viewerId, row)) continue;
      if (!groupsMap.has(row.user_id)) groupsMap.set(row.user_id, []);
      groupsMap.get(row.user_id)!.push(this.formatStory(row, viewerId, onlineSet));
    }

    const groups = Array.from(groupsMap.entries()).map(([userId, stories]) => {
      const user = this.getProfile(userId, onlineSet);
      const isMe = userId === viewerId;
      const hasUnseen = isMe ? false : stories.some((s) => !s.isViewed);
      const isMuted = mutedSet.has(userId);
      const latestAt = stories[stories.length - 1]?.createdAt || "";
      return {
        userId,
        user,
        isMe,
        hasUnseen,
        isMuted,
        isHiddenFrom: hiddenFromSet.has(userId),
        latestAt,
        stories,
      };
    });

    groups.sort((a, b) => {
      if (a.isMe) return -1;
      if (b.isMe) return 1;
      if (a.isMuted !== b.isMuted) return a.isMuted ? 1 : -1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      return new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime();
    });

    return groups;
  }

  public recordStoryView(storyId: string, viewerId: string): boolean {
    const row = this.getStoryRow(storyId);
    if (!row || !this.canViewStory(viewerId, row)) return false;
    if (row.user_id === viewerId) return true;
    this.db
      .prepare("INSERT OR IGNORE INTO story_views (story_id, viewer_id, viewed_at) VALUES (?, ?, ?)")
      .run(storyId, viewerId, new Date().toISOString());
    return true;
  }

  public getStoryViewers(storyId: string, ownerId: string, onlineSet: Set<string>) {
    const row = this.getStoryRow(storyId);
    if (!row || row.user_id !== ownerId) return null;
    const views = this.db
      .prepare("SELECT viewer_id, viewed_at FROM story_views WHERE story_id = ? AND viewer_id != ? ORDER BY viewed_at DESC")
      .all(storyId, ownerId) as any[];
    const reactions = this.db
      .prepare("SELECT user_id, emoji FROM story_reactions WHERE story_id = ?")
      .all(storyId) as any[];
    const reactionByUser = new Map<string, string>(reactions.map((r) => [r.user_id, r.emoji]));

    return {
      storyId,
      viewCount: views.length,
      viewers: views.map((v) => ({
        user: this.getProfile(v.viewer_id, onlineSet),
        viewedAt: v.viewed_at,
        reaction: reactionByUser.get(v.viewer_id) || null,
      })),
    };
  }

  public setStoryReaction(storyId: string, userId: string, emoji: string | null) {
    const row = this.getStoryRow(storyId);
    if (!row || !this.canViewStory(userId, row)) return null;
    if (!emoji) {
      this.db.prepare("DELETE FROM story_reactions WHERE story_id = ? AND user_id = ?").run(storyId, userId);
    } else {
      const clean = String(emoji).slice(0, 12);
      this.db
        .prepare(
          `INSERT INTO story_reactions (id, story_id, user_id, emoji, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(story_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = excluded.created_at`
        )
        .run(`sr_${crypto.randomUUID()}`, storyId, userId, clean, new Date().toISOString());
    }
    return { ownerId: row.user_id };
  }

  public updateStoryPrivacy(storyId: string, ownerId: string, privacy: "everyone" | "friends" | "selected", allowedUserIds: string[]) {
    const row = this.getStoryRow(storyId);
    if (!row || row.user_id !== ownerId) return false;
    const cleanPrivacy = privacy === "everyone" || privacy === "selected" ? privacy : "friends";
    const cleanAllowed = Array.from(new Set((allowedUserIds || []).map(String).filter(Boolean)));
    this.db
      .prepare("UPDATE stories SET privacy = ?, allowed_user_ids_json = ? WHERE id = ?")
      .run(cleanPrivacy, JSON.stringify(cleanAllowed), storyId);
    return true;
  }

  public deleteStory(storyId: string, ownerId: string): { deleted: boolean; mediaStoredName?: string | null } {
    const row = this.getStoryRow(storyId);
    if (!row || row.user_id !== ownerId) return { deleted: false };
    this.db.prepare("DELETE FROM story_views WHERE story_id = ?").run(storyId);
    this.db.prepare("DELETE FROM story_reactions WHERE story_id = ?").run(storyId);
    this.db.prepare("DELETE FROM stories WHERE id = ?").run(storyId);
    return { deleted: true, mediaStoredName: row.media_stored_name };
  }

  public setStoryPreference(userId: string, targetUserId: string, updates: { muted?: boolean; hiddenFrom?: boolean }) {
    const existing = this.db
      .prepare("SELECT muted, hidden_from FROM story_preferences WHERE user_id = ? AND target_user_id = ?")
      .get(userId, targetUserId) as any;
    const muted = updates.muted !== undefined ? (updates.muted ? 1 : 0) : existing?.muted || 0;
    const hiddenFrom = updates.hiddenFrom !== undefined ? (updates.hiddenFrom ? 1 : 0) : existing?.hidden_from || 0;
    this.db
      .prepare(
        `INSERT INTO story_preferences (user_id, target_user_id, muted, hidden_from, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, target_user_id) DO UPDATE SET muted = excluded.muted, hidden_from = excluded.hidden_from, updated_at = excluded.updated_at`
      )
      .run(userId, targetUserId, muted, hiddenFrom, new Date().toISOString());
    return { muted: Boolean(muted), hiddenFrom: Boolean(hiddenFrom) };
  }

  public getStoryAudienceUsers(viewerId: string, onlineSet: Set<string>) {
    const friendIds = this.listFriends(viewerId, onlineSet).map((f) => f.id);
    const prefs = this.db
      .prepare("SELECT target_user_id, muted, hidden_from FROM story_preferences WHERE user_id = ?")
      .all(viewerId) as any[];
    return {
      friendIds,
      hiddenFromUserIds: prefs.filter((p) => p.hidden_from).map((p) => p.target_user_id),
      mutedUserIds: prefs.filter((p) => p.muted).map((p) => p.target_user_id),
    };
  }

  public cleanupExpiredStories(): string[] {
    const nowIso = new Date().toISOString();
    const expired = this.db
      .prepare("SELECT id, media_stored_name FROM stories WHERE expires_at <= ?")
      .all(nowIso) as any[];
    const storedNames: string[] = [];
    for (const row of expired) {
      if (row.media_stored_name) storedNames.push(row.media_stored_name);
      this.db.prepare("DELETE FROM story_views WHERE story_id = ?").run(row.id);
      this.db.prepare("DELETE FROM story_reactions WHERE story_id = ?").run(row.id);
      this.db.prepare("DELETE FROM stories WHERE id = ?").run(row.id);
    }
    this.db.prepare("DELETE FROM music_notes WHERE expires_at <= ?").run(nowIso);
    return storedNames;
  }

  // ─── Music Notes (Short Live Music Status) ──────────────────────────────────

  public upsertMusicNote(userId: string, noteText: string, track: any | null, isLive: boolean, onlineSet: Set<string>) {
    const now = new Date();
    const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const cleanText = String(noteText || "").trim().slice(0, 80);
    this.db
      .prepare(
        `INSERT INTO music_notes (user_id, note_text, track_json, is_live, updated_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           note_text = excluded.note_text,
           track_json = excluded.track_json,
           is_live = excluded.is_live,
           updated_at = excluded.updated_at,
           expires_at = excluded.expires_at`
      )
      .run(userId, cleanText, track ? JSON.stringify(track) : null, isLive ? 1 : 0, now.toISOString(), expires.toISOString());

    return {
      userId,
      user: this.getProfile(userId, onlineSet),
      noteText: cleanText,
      track: track || undefined,
      isLive,
      updatedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    };
  }

  public clearMusicNote(userId: string) {
    this.db.prepare("DELETE FROM music_notes WHERE user_id = ?").run(userId);
  }

  public listMusicNotes(viewerId: string, onlineSet: Set<string>) {
    const nowIso = new Date().toISOString();
    const rows = this.db
      .prepare("SELECT * FROM music_notes WHERE expires_at > ? ORDER BY updated_at DESC")
      .all(nowIso) as any[];
    const result: any[] = [];
    for (const row of rows) {
      if (row.user_id !== viewerId) {
        if (this.isBlockedBetween(viewerId, row.user_id)) continue;
        // Show notes from accepted friends or users sharing a chat
        const isFriend = this.areFriends(viewerId, row.user_id);
        if (!isFriend) {
          const sharedChat = this.db
            .prepare(
              `SELECT 1 FROM chat_members a
               JOIN chat_members b ON a.chat_id = b.chat_id
               WHERE a.user_id = ? AND b.user_id = ? LIMIT 1`
            )
            .get(viewerId, row.user_id);
          if (!sharedChat) continue;
        }
      }
      result.push({
        userId: row.user_id,
        user: this.getProfile(row.user_id, onlineSet),
        noteText: row.note_text || "",
        track: this.safeJsonParse<any | null>(row.track_json, null) || undefined,
        isLive: Boolean(row.is_live),
        updatedAt: row.updated_at,
        expiresAt: row.expires_at,
      });
    }
    result.sort((a, b) => {
      if (a.userId === viewerId) return -1;
      if (b.userId === viewerId) return 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    return result;
  }

  // ─── Backup & Restore (survives server restarts / new devices) ─────────────

  public exportUserBackup(userId: string): {
    friends: Array<{ userId: string; email?: string; displayName?: string; username?: string; avatarUrl?: string | null; phoneNumber?: string | null }>;
    chats: Array<{
      id: string;
      type: "dm" | "group";
      name?: string | null;
      avatarUrl?: string | null;
      createdBy: string;
      createdAt: string;
      updatedAt: string;
      members: Array<{ userId: string; email?: string; displayName?: string; username?: string; avatarUrl?: string | null; role: string }>;
    }>;
    messagesByChat: Record<string, any[]>;
  } {
    const friendsRaw = this.listFriends(userId, new Set());
    const friends = friendsRaw.map((f) => ({
      userId: f.id,
      email: f.email,
      displayName: f.displayName,
      username: f.username,
      avatarUrl: f.avatarUrl,
      phoneNumber: f.phoneNumber,
    }));

    const chatRows = this.db
      .prepare(`
        SELECT c.* FROM chats c
        JOIN chat_members cm ON cm.chat_id = c.id
        WHERE cm.user_id = ?
        ORDER BY c.updated_at DESC
        LIMIT 100
      `)
      .all(userId) as any[];

    const chats: any[] = [];
    const messagesByChat: Record<string, any[]> = {};

    for (const c of chatRows) {
      const mRows = this.db
        .prepare(`
          SELECT cm.user_id, cm.role, sp.email, sp.display_name, sp.username, sp.avatar_url
          FROM chat_members cm
          LEFT JOIN social_profiles sp ON sp.user_id = cm.user_id
          WHERE cm.chat_id = ?
        `)
        .all(c.id) as any[];

      chats.push({
        id: c.id,
        type: c.type,
        name: c.name || null,
        avatarUrl: c.avatar_url || null,
        createdBy: c.created_by,
        createdAt: c.created_at,
        updatedAt: c.updated_at,
        members: mRows.map((m) => ({
          userId: m.user_id,
          email: m.email || "",
          displayName: m.display_name || "PlayMe User",
          username: m.username || "user",
          avatarUrl: m.avatar_url || null,
          role: m.role || "member",
        })),
      });

      const msgRows = this.db
        .prepare(`
          SELECT * FROM messages
          WHERE chat_id = ?
          ORDER BY created_at DESC
          LIMIT 300
        `)
        .all(c.id) as any[];

      messagesByChat[c.id] = msgRows.reverse().map((r) => ({
        id: r.id,
        chatId: r.chat_id,
        senderId: r.sender_id,
        type: r.type,
        text: r.text,
        payloadJson: r.payload_json,
        replyToId: r.reply_to_id,
        deliveredToJson: r.delivered_to_json || "[]",
        readByJson: r.read_by_json || "[]",
        reactionsJson: r.reactions_json || "[]",
        createdAt: r.created_at,
      }));
    }

    return { friends, chats, messagesByChat };
  }

  public restoreUserBackup(userId: string, backup: any): { restoredFriends: number; restoredChats: number; restoredMessages: number } {
    let restoredFriends = 0;
    let restoredChats = 0;
    let restoredMessages = 0;
    if (!backup || typeof backup !== "object") {
      return { restoredFriends, restoredChats, restoredMessages };
    }

    const ensureStubProfile = (p: any) => {
      if (!p?.userId) return;
      const existing = this.db.prepare("SELECT user_id FROM social_profiles WHERE user_id = ?").get(p.userId);
      if (existing) return;
      const now = new Date().toISOString();
      const baseName = String(p.displayName || "PlayMe User").trim();
      const baseUser = String(p.username || baseName.toLowerCase().replace(/[^a-z0-9_]/g, "") || `user_${String(p.userId).slice(0, 6)}`);
      try {
        this.db.prepare(`
          INSERT OR IGNORE INTO social_profiles (
            user_id, email, display_name, username, avatar_url, avatar_color, bio, phone_raw, phone_norm, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, '', '', '', ?, ?)
        `).run(
          String(p.userId),
          String(p.email || "").toLowerCase(),
          baseName,
          baseUser,
          p.avatarUrl || null,
          pickAvatarColor(String(p.userId)),
          now,
          now
        );
      } catch {
        // Ignore username collisions gracefully
      }
    };

    const friends = Array.isArray(backup.friends) ? backup.friends : [];
    for (const f of friends) {
      if (!f?.userId || f.userId === userId) continue;
      ensureStubProfile(f);
      const res = this.autoAddFriend(userId, String(f.userId));
      if (res.newlyAdded) restoredFriends++;
    }

    const chats = Array.isArray(backup.chats) ? backup.chats : [];
    for (const c of chats) {
      if (!c?.id || (c.type !== "dm" && c.type !== "group")) continue;
      const now = new Date().toISOString();
      const info = this.db.prepare(`
        INSERT OR IGNORE INTO chats (id, type, name, avatar_url, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        String(c.id),
        c.type,
        c.name || null,
        c.avatarUrl || null,
        String(c.createdBy || userId),
        c.createdAt || now,
        c.updatedAt || now
      );
      if (info.changes > 0) restoredChats++;

      const members = Array.isArray(c.members) ? c.members : [];
      let includesMe = false;
      for (const m of members) {
        if (!m?.userId) continue;
        if (m.userId === userId) includesMe = true;
        ensureStubProfile(m);
        this.db.prepare(`
          INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, joined_at, last_read_at, pinned, muted)
          VALUES (?, ?, ?, ?, ?, 0, 0)
        `).run(String(c.id), String(m.userId), String(m.role || "member"), c.createdAt || now, c.updatedAt || now);
      }
      if (!includesMe) {
        this.db.prepare(`
          INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, joined_at, last_read_at, pinned, muted)
          VALUES (?, ?, 'member', ?, ?, 0, 0)
        `).run(String(c.id), userId, c.createdAt || now, c.updatedAt || now);
      }
    }

    const messagesByChat = backup.messagesByChat && typeof backup.messagesByChat === "object" ? backup.messagesByChat : {};
    for (const chatId of Object.keys(messagesByChat)) {
      const msgs = Array.isArray(messagesByChat[chatId]) ? messagesByChat[chatId] : [];
      for (const m of msgs) {
        if (!m?.id || !m?.senderId) continue;
        const info = this.db.prepare(`
          INSERT OR IGNORE INTO messages (
            id, chat_id, sender_id, type, text, payload_json, reply_to_id,
            delivered_to_json, read_by_json, reactions_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          String(m.id),
          String(chatId),
          String(m.senderId),
          String(m.type || "text"),
          m.text ?? null,
          m.payloadJson ?? null,
          m.replyToId || null,
          m.deliveredToJson || "[]",
          m.readByJson || "[]",
          m.reactionsJson || "[]",
          m.createdAt || new Date().toISOString()
        );
        if (info.changes > 0) restoredMessages++;
      }
    }

    return { restoredFriends, restoredChats, restoredMessages };
  }
}

export const socialDb = new SocialDb();
