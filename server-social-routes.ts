/**
 * PlayMe Social — Authenticated REST API & Real-Time Socket.IO Server
 * Strictly no voice/video calls, no fake contacts, no mock messages.
 */

import express, { type Express, type Request, type Response, type NextFunction } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import jwt from "jsonwebtoken";
import { socialDb, SOCIAL_UPLOADS_DIR, type SocialMessageType, type StoredAttachment } from "./server-social-db";
import { userDb } from "./server-user-db";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
const AVATAR_DIR = path.join(SOCIAL_UPLOADS_DIR, "_avatars");
fs.mkdirSync(AVATAR_DIR, { recursive: true });

const ALLOWED_MIME_PREFIXES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/aac",
  "audio/m4a",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
];

function sanitizeFilename(name: string): string {
  const base = path.basename(name || "file").replace(/[^\w.\- ()]/g, "_").trim();
  return base.slice(0, 120) || "file";
}

function inferKind(mime: string, requested?: string): StoredAttachment["kind"] {
  if (requested === "voice") return "voice";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}

function isAllowedMime(mime: string): boolean {
  const clean = mime.split(";")[0].trim().toLowerCase();
  return ALLOWED_MIME_PREFIXES.includes(clean);
}

function extensionForMime(mime: string, origName: string): string {
  const origExt = path.extname(origName).toLowerCase().replace(/[^a-z0-9.]/g, "");
  if (origExt && origExt.length <= 6) return origExt;
  const clean = mime.split(";")[0].trim().toLowerCase();
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "audio/mp4": ".m4a",
    "application/pdf": ".pdf",
    "text/plain": ".txt",
  };
  return map[clean] || ".bin";
}

function extractYoutubeId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.replace("/", "").trim();
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (u.hostname.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      const idx = parts.findIndex((p) => p === "embed" || p === "shorts");
      if (idx !== -1 && parts[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[idx + 1])) {
        return parts[idx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

// Active presence state shared between REST API & Socket.IO
const onlineUserSockets = new Map<string, Set<string>>();
let ioRef: any = null;

function getOnlineSet(): Set<string> {
  return new Set(onlineUserSockets.keys());
}

function emitToUser(userId: string, event: string, payload: any) {
  if (ioRef) {
    ioRef.to(`user:${userId}`).emit(event, payload);
  }
}

function emitToChat(chatId: string, event: string, payload: any) {
  if (ioRef) {
    ioRef.to(`chat:${chatId}`).emit(event, payload);
  }
}

async function sendExpoPush(userIds: string[], title: string, body: string, data: Record<string, any> = {}) {
  try {
    const tokens = socialDb.getPushTokensForUsers(userIds);
    if (tokens.length === 0) return;
    const messages = tokens.map((to) => ({
      to,
      sound: "default",
      title,
      body,
      data,
    }));
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(messages),
    });
  } catch (err) {
    console.warn("[Push] Expo push send failed:", err);
  }
}

export function registerSocialRoutes(
  app: Express,
  jwtSecret: string,
  authenticateToken: (req: any, res: Response, next: NextFunction) => void
) {
  // Initial sync of existing registered users into SQLite social_profiles
  socialDb.syncAllUsers(userDb.getAllUsers());

  // Helper auth middleware that also accepts `?token=` (for media tags / downloads)
  const authenticateTokenOrQuery = (req: any, res: Response, next: NextFunction) => {
    const authHeader = req.headers["authorization"];
    const headerToken = authHeader && authHeader.split(" ")[1];
    const queryToken = typeof req.query.token === "string" ? req.query.token : undefined;
    const token = headerToken || queryToken;
    if (!token) return res.status(401).json({ error: "Access denied. No token provided." });
    jwt.verify(token, jwtSecret, (err: any, user: any) => {
      if (err) return res.status(403).json({ error: "Invalid or expired token." });
      req.user = user;
      next();
    });
  };

  // Ensure current user exists in social_profiles on every request
  const ensureProfile = (req: any, _res: Response, next: NextFunction) => {
    if (req.user?.id) {
      const u = userDb.findById(req.user.id);
      if (u) socialDb.syncUser(u);
    }
    next();
  };

  // ── 1. Bootstrap ──────────────────────────────────────────────────────────
  app.get("/api/social/bootstrap", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      socialDb.syncAllUsers(userDb.getAllUsers());
      const userId = req.user.id;
      const online = getOnlineSet();
      const me = socialDb.getProfile(userId, online, true);
      const chats = socialDb.listChatsForUser(userId, online);
      const friends = socialDb.listFriends(userId, online);
      const incomingRequests = socialDb.listIncomingRequests(userId, online);
      const outgoingRequests = socialDb.listOutgoingRequests(userId, online);
      const friendIds = new Set(friends.map((f) => f.id));
      const pendingIds = new Set([
        ...incomingRequests.map((r) => r.from.id),
        ...outgoingRequests.map((r) => r.to.id),
      ]);
      const discoverable = socialDb
        .listDiscoverableUsers(userId, online, 30)
        .filter((u) => !friendIds.has(u.id) && !pendingIds.has(u.id));
      const invites = socialDb.listInvites(userId);

      res.json({
        me,
        chats,
        friends,
        incomingRequests,
        outgoingRequests,
        discoverable,
        invites,
        onlineUserIds: Array.from(online),
      });
    } catch (err: any) {
      console.error("[Social API] bootstrap error:", err);
      res.status(500).json({ error: "Failed to load social data" });
    }
  });

  // ── 2. Profile ────────────────────────────────────────────────────────────
  app.get("/api/social/profile/me", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const profile = socialDb.getProfile(req.user.id, getOnlineSet(), true);
    if (!profile) return res.status(404).json({ error: "Profile not found" });
    res.json(profile);
  });

  app.patch("/api/social/profile/me", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const { displayName, username, bio, phoneNumber } = req.body || {};
    const updated = socialDb.updateProfile(
      req.user.id,
      { displayName, username, bio, phoneNumber },
      getOnlineSet()
    );
    if (!updated) return res.status(404).json({ error: "Profile not found" });

    // Keep userDb in sync for name/phone
    const uUpdates: any = {};
    if (displayName && typeof displayName === "string") uUpdates.name = displayName.trim().slice(0, 60);
    if (phoneNumber !== undefined && typeof phoneNumber === "string") uUpdates.phoneNumber = phoneNumber.trim().slice(0, 30);
    if (Object.keys(uUpdates).length > 0) userDb.update(req.user.id, uUpdates);

    res.json(updated);
  });

  // Secure profile avatar upload
  app.post(
    "/api/social/profile/avatar",
    authenticateToken,
    ensureProfile,
    express.raw({ type: () => true, limit: "5mb" }),
    (req: any, res: Response) => {
      try {
        const mime = String(req.headers["x-file-mime"] || req.headers["content-type"] || "image/png")
          .split(";")[0]
          .trim()
          .toLowerCase();
        if (!mime.startsWith("image/") || !isAllowedMime(mime)) {
          return res.status(400).json({ error: "Only JPG, PNG, WebP, or GIF images are allowed" });
        }
        const buf: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buf.length === 0) return res.status(400).json({ error: "Empty file" });
        if (buf.length > 5 * 1024 * 1024) return res.status(400).json({ error: "Avatar must be <= 5 MB" });

        const ext = extensionForMime(mime, String(req.headers["x-file-name"] || "avatar.png"));
        const fileName = `${req.user.id}-${Date.now()}${ext}`;
        fs.writeFileSync(path.join(AVATAR_DIR, fileName), buf);

        const avatarUrl = `/api/social/avatars/${encodeURIComponent(fileName)}`;
        const updated = socialDb.updateProfile(req.user.id, { avatarUrl }, getOnlineSet());
        userDb.update(req.user.id, { avatar: avatarUrl });
        res.json({ avatarUrl, profile: updated });
      } catch (err: any) {
        console.error("[Social API] avatar upload error:", err);
        res.status(500).json({ error: "Avatar upload failed" });
      }
    }
  );

  app.get("/api/social/avatars/:fileName", (req: Request, res: Response) => {
    const fileName = path.basename(String(req.params.fileName || ""));
    if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) {
      return res.status(400).json({ error: "Invalid filename" });
    }
    const fullPath = path.join(AVATAR_DIR, fileName);
    if (!fs.existsSync(fullPath)) return res.status(404).json({ error: "Avatar not found" });
    res.sendFile(fullPath);
  });

  // ── 3. User Search & Contacts Discovery ───────────────────────────────────
  app.get("/api/social/users/search", authenticateToken, ensureProfile, (req: any, res: Response) => {
    socialDb.syncAllUsers(userDb.getAllUsers());
    const q = String(req.query.q || "").trim();
    if (!q) return res.json({ users: [] });
    const users = socialDb.searchProfiles(q, req.user.id, getOnlineSet(), 30).map((u) => {
      const fsRow = socialDb.getFriendship(req.user.id, u.id);
      return {
        ...u,
        friendshipStatus: fsRow?.status || null,
        requestedByMe: fsRow ? fsRow.requested_by === req.user.id : false,
        friendshipId: fsRow?.id || null,
      };
    });
    res.json({ users });
  });

  // Device contacts match (called ONLY after user grants permission in UI)
  app.post("/api/social/contacts/match", authenticateToken, ensureProfile, (req: any, res: Response) => {
    socialDb.syncAllUsers(userDb.getAllUsers());
    const contacts = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
    const result = socialDb.matchContacts(contacts, req.user.id, getOnlineSet());
    res.json(result);
  });

  app.post("/api/social/invites", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const { name, email, phone } = req.body || {};
    if (!email && !phone && !name) {
      return res.status(400).json({ error: "Contact details required" });
    }
    const invite = socialDb.createInvite(req.user.id, { name, email, phone });
    const origin = `${req.protocol}://${req.get("host")}`;
    const inviteUrl = `${origin}/?invite=${invite.inviteCode}`;
    res.json({ ...invite, inviteUrl });
  });

  // ── 4. Friendships & Requests ─────────────────────────────────────────────
  app.get("/api/social/friends", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const online = getOnlineSet();
    res.json({
      friends: socialDb.listFriends(req.user.id, online),
      incomingRequests: socialDb.listIncomingRequests(req.user.id, online),
      outgoingRequests: socialDb.listOutgoingRequests(req.user.id, online),
    });
  });

  app.post("/api/social/friend-requests", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      const toUserId = String(req.body?.toUserId || "");
      if (!toUserId) return res.status(400).json({ error: "toUserId is required" });
      const result = socialDb.sendFriendRequest(req.user.id, toUserId);
      const fromProfile = socialDb.getProfile(req.user.id, getOnlineSet(), true);
      if (result.autoAccepted) {
        emitToUser(toUserId, "friend_request_updated", { id: result.id, status: "accepted", user: fromProfile });
        emitToUser(req.user.id, "friend_request_updated", { id: result.id, status: "accepted", userId: toUserId });
      } else if (result.status === "pending") {
        emitToUser(toUserId, "friend_request_received", {
          id: result.id,
          from: fromProfile,
          createdAt: new Date().toISOString(),
        });
        sendExpoPush([toUserId], "New Friend Request", `${fromProfile?.displayName || "Someone"} wants to connect on PlayMe`, {
          type: "friend_request",
          requestId: result.id,
        });
      }
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Failed to send request" });
    }
  });

  app.post("/api/social/friend-requests/:requestId/respond", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      const action = req.body?.action;
      if (!["accepted", "declined", "blocked"].includes(action)) {
        return res.status(400).json({ error: "Invalid action" });
      }
      const updated = socialDb.respondFriendRequest(req.params.requestId, req.user.id, action);
      if (!updated) return res.status(404).json({ error: "Friend request not found" });

      const otherId = updated.userA === req.user.id ? updated.userB : updated.userA;
      const actorProfile = socialDb.getProfile(req.user.id, getOnlineSet(), true);
      emitToUser(otherId, "friend_request_updated", { id: updated.id, status: action, user: actorProfile });
      res.json({ ...updated, user: socialDb.getProfile(otherId, getOnlineSet(), true) });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Failed to respond to request" });
    }
  });

  app.delete("/api/social/friends/:userId", authenticateToken, ensureProfile, (req: any, res: Response) => {
    socialDb.removeFriendship(req.user.id, req.params.userId);
    res.json({ success: true });
  });

  app.post("/api/social/users/:userId/block", authenticateToken, ensureProfile, (req: any, res: Response) => {
    socialDb.blockUser(req.user.id, req.params.userId);
    res.json({ success: true });
  });

  // ── 5. Chats (DM & Group) ─────────────────────────────────────────────────
  app.get("/api/social/chats", authenticateToken, ensureProfile, (req: any, res: Response) => {
    res.json({ chats: socialDb.listChatsForUser(req.user.id, getOnlineSet()) });
  });

  app.post("/api/social/chats/dm", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      const targetUserId = String(req.body?.userId || "");
      const chat = socialDb.getOrCreateDM(req.user.id, targetUserId, getOnlineSet());
      // Make online sockets join the chat room immediately
      if (ioRef) {
        for (const uid of chat.memberIds) {
          ioRef.in(`user:${uid}`).socketsJoin(`chat:${chat.id}`);
        }
      }
      const targetChat = socialDb.getChatForUser(chat.id, targetUserId, getOnlineSet());
      if (targetChat) emitToUser(targetUserId, "chat_created", { chat: targetChat });
      res.json({ chat });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Failed to open conversation" });
    }
  });

  app.post("/api/social/chats/group", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      const { name, memberIds } = req.body || {};
      const chat = socialDb.createGroupChat(
        req.user.id,
        String(name || ""),
        Array.isArray(memberIds) ? memberIds.map(String) : [],
        getOnlineSet()
      );
      if (ioRef) {
        for (const uid of chat.memberIds) {
          ioRef.in(`user:${uid}`).socketsJoin(`chat:${chat.id}`);
          if (uid !== req.user.id) {
            const memberChat = socialDb.getChatForUser(chat.id, uid, getOnlineSet());
            if (memberChat) emitToUser(uid, "chat_created", { chat: memberChat });
          }
        }
      }
      res.json({ chat });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Failed to create group" });
    }
  });

  app.post("/api/social/chats/:chatId/members", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds.map(String) : [];
    const updated = socialDb.addGroupMembers(req.params.chatId, req.user.id, memberIds, getOnlineSet());
    if (!updated) return res.status(403).json({ error: "Not authorized or group not found" });
    if (ioRef) {
      for (const uid of updated.memberIds) {
        ioRef.in(`user:${uid}`).socketsJoin(`chat:${updated.id}`);
        const mc = socialDb.getChatForUser(updated.id, uid, getOnlineSet());
        if (mc) emitToUser(uid, "chat_updated", { chat: mc });
      }
    }
    res.json({ chat: updated });
  });

  app.delete("/api/social/chats/:chatId/members/:userId", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const ok = socialDb.removeGroupMember(req.params.chatId, req.user.id, req.params.userId, getOnlineSet());
    if (!ok) return res.status(403).json({ error: "Unable to remove member" });
    const remainingIds = socialDb.getChatMemberIds(req.params.chatId);
    for (const uid of remainingIds) {
      const mc = socialDb.getChatForUser(req.params.chatId, uid, getOnlineSet());
      if (mc) emitToUser(uid, "chat_updated", { chat: mc });
    }
    res.json({ success: true });
  });

  app.patch("/api/social/chats/:chatId/flags", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const ok = socialDb.updateChatFlags(req.params.chatId, req.user.id, {
      pinned: req.body?.pinned,
      muted: req.body?.muted,
    });
    if (!ok) return res.status(404).json({ error: "Chat not found" });
    res.json({ success: true });
  });

  // ── 6. Messages & Receipts ────────────────────────────────────────────────
  app.get("/api/social/chats/:chatId/messages", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const chatId = req.params.chatId;
    if (!socialDb.isChatMember(chatId, req.user.id)) {
      return res.status(403).json({ error: "Not a member of this conversation" });
    }
    const before = typeof req.query.before === "string" ? req.query.before : undefined;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const messages = socialDb.getMessages(chatId, before, limit);
    res.json({ messages, hasMore: messages.length === limit });
  });

  app.get("/api/social/chats/:chatId/search", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const chatId = req.params.chatId;
    if (!socialDb.isChatMember(chatId, req.user.id)) {
      return res.status(403).json({ error: "Not a member of this conversation" });
    }
    const q = String(req.query.q || "");
    res.json({ messages: socialDb.searchMessages(chatId, q, 40) });
  });

  app.post("/api/social/chats/:chatId/messages", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const chatId = req.params.chatId;
    if (!socialDb.isChatMember(chatId, req.user.id)) {
      return res.status(403).json({ error: "Not a member of this conversation" });
    }

    const { type, text, track, playlist, musicLink, attachmentId, replyTo } = req.body || {};
    const validTypes: SocialMessageType[] = [
      "text", "music", "playlist", "music_link", "image", "video", "document", "audio", "voice",
    ];
    const msgType: SocialMessageType = validTypes.includes(type) ? type : "text";

    const payload: any = {};
    if (msgType === "music" && track) payload.track = track;
    if (msgType === "playlist" && playlist) payload.playlist = playlist;
    if (msgType === "music_link" && musicLink) payload.musicLink = musicLink;

    if (attachmentId) {
      const att = socialDb.getAttachment(String(attachmentId));
      if (!att || att.chatId !== chatId || att.uploaderId !== req.user.id) {
        return res.status(400).json({ error: "Invalid attachment for this chat" });
      }
      const { storedName: _s, uploaderId: _u, chatId: _c, ...publicAtt } = att;
      payload.attachment = publicAtt;
    }

    if (msgType === "text" && (!text || !String(text).trim())) {
      return res.status(400).json({ error: "Message text is required" });
    }

    const memberIds = socialDb.getChatMemberIds(chatId);
    const online = getOnlineSet();
    const deliveredTo = memberIds.filter((id) => id !== req.user.id && online.has(id));

    const message = socialDb.createMessage({
      chatId,
      senderId: req.user.id,
      type: msgType,
      text: typeof text === "string" ? text.trim().slice(0, 4000) : undefined,
      payload: Object.keys(payload).length > 0 ? payload : undefined,
      replyTo: typeof replyTo === "string" ? replyTo : undefined,
      deliveredTo,
    });

    const senderProfile = socialDb.getProfile(req.user.id, online, false);
    // Broadcast to all members via their personal rooms (guarantees delivery even if tab isn't joined to chat room)
    for (const uid of memberIds) {
      emitToUser(uid, "new_message", { chatId, message, sender: senderProfile });
    }

    // Fire-and-forget Expo push notifications for other chat members
    const pushTargets = memberIds.filter((id) => id !== req.user.id);
    if (pushTargets.length > 0 && msgType !== "system") {
      const preview =
        msgType === "music" ? `🎵 ${payload.track?.title || "Shared a song"}`
        : msgType === "playlist" ? `📀 ${payload.playlist?.name || "Shared a playlist"}`
        : msgType === "music_link" ? `🔗 ${payload.musicLink?.title || "Shared a music link"}`
        : msgType === "voice" ? "🎤 Voice message"
        : msgType === "image" ? "📷 Photo"
        : msgType === "video" ? "🎬 Video"
        : msgType === "document" ? `📄 ${payload.attachment?.originalName || "Document"}`
        : message.text || "New message";
      sendExpoPush(pushTargets, senderProfile?.displayName || "PlayMe Chat", preview, {
        type: "message",
        chatId,
        messageId: message.id,
      });
    }

    res.json({ message });
  });

  app.post("/api/social/chats/:chatId/read", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const chatId = req.params.chatId;
    if (!socialDb.isChatMember(chatId, req.user.id)) {
      return res.status(403).json({ error: "Not a member of this conversation" });
    }
    const messageIds = socialDb.markChatRead(chatId, req.user.id);
    if (messageIds.length > 0) {
      const memberIds = socialDb.getChatMemberIds(chatId);
      for (const uid of memberIds) {
        emitToUser(uid, "messages_read", { chatId, messageIds, readerId: req.user.id });
      }
    }
    res.json({ updatedCount: messageIds.length, messageIds });
  });

  app.post("/api/social/chats/:chatId/messages/:messageId/react", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const { chatId, messageId } = req.params;
    if (!socialDb.isChatMember(chatId, req.user.id)) {
      return res.status(403).json({ error: "Not a member of this conversation" });
    }
    const emoji = String(req.body?.emoji || "").trim().slice(0, 8);
    if (!emoji) return res.status(400).json({ error: "Emoji is required" });
    const reactions = socialDb.toggleReaction(chatId, messageId, req.user.id, emoji);
    if (!reactions) return res.status(404).json({ error: "Message not found" });
    const memberIds = socialDb.getChatMemberIds(chatId);
    for (const uid of memberIds) {
      emitToUser(uid, "message_reaction", { chatId, messageId, reactions });
    }
    res.json({ reactions });
  });

  app.delete("/api/social/chats/:chatId/messages/:messageId", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const { chatId, messageId } = req.params;
    if (!socialDb.isChatMember(chatId, req.user.id)) {
      return res.status(403).json({ error: "Not a member of this conversation" });
    }
    const ok = socialDb.deleteMessage(chatId, messageId, req.user.id);
    if (!ok) return res.status(403).json({ error: "Cannot delete this message" });
    const memberIds = socialDb.getChatMemberIds(chatId);
    for (const uid of memberIds) {
      emitToUser(uid, "message_deleted", { chatId, messageId });
    }
    res.json({ success: true });
  });

  // ── 7. Secure File Upload & Authenticated Serving ─────────────────────────
  app.post(
    "/api/social/upload",
    authenticateToken,
    ensureProfile,
    express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
    (req: any, res: Response) => {
      try {
        const chatId = String(req.headers["x-chat-id"] || "");
        if (!chatId || !socialDb.isChatMember(chatId, req.user.id)) {
          return res.status(403).json({ error: "Not authorized to upload to this chat" });
        }

        const rawName = decodeURIComponent(String(req.headers["x-file-name"] || "upload.bin"));
        const originalName = sanitizeFilename(rawName);
        const mimeType = String(req.headers["x-file-mime"] || req.headers["content-type"] || "application/octet-stream")
          .split(";")[0]
          .trim()
          .toLowerCase();

        if (!isAllowedMime(mimeType)) {
          return res.status(400).json({ error: `File type not allowed: ${mimeType}` });
        }

        const buf: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buf.length === 0) return res.status(400).json({ error: "Empty file" });
        if (buf.length > MAX_UPLOAD_BYTES) return res.status(400).json({ error: "File exceeds 25 MB limit" });

        const kind = inferKind(mimeType, String(req.headers["x-kind"] || ""));
        const durationSec = req.headers["x-duration"] ? Number(req.headers["x-duration"]) : undefined;
        const id = crypto.randomUUID();
        const ext = extensionForMime(mimeType, originalName);
        const storedName = `${id}${ext}`;
        fs.writeFileSync(path.join(SOCIAL_UPLOADS_DIR, storedName), buf);

        const att = socialDb.createAttachment({
          id,
          chatId,
          uploaderId: req.user.id,
          originalName,
          storedName,
          mimeType,
          sizeBytes: buf.length,
          kind,
          durationSec: Number.isFinite(durationSec) ? durationSec : undefined,
        });

        const { storedName: _s, uploaderId: _u, chatId: _c, ...publicAtt } = att;
        res.json({ attachment: publicAtt });
      } catch (err: any) {
        console.error("[Social API] upload error:", err);
        res.status(500).json({ error: "File upload failed" });
      }
    }
  );

  app.get("/api/social/files/:attachmentId", authenticateTokenOrQuery, (req: any, res: Response) => {
    const att = socialDb.getAttachment(String(req.params.attachmentId));
    if (!att) return res.status(404).json({ error: "File not found" });
    if (!socialDb.isChatMember(att.chatId, req.user.id)) {
      return res.status(403).json({ error: "Access denied" });
    }

    const fullPath = path.join(SOCIAL_UPLOADS_DIR, path.basename(att.storedName));
    if (!fs.existsSync(fullPath)) return res.status(404).json({ error: "Stored file missing" });

    const stat = fs.statSync(fullPath);
    const forceDownload = req.query.download === "1";

    res.setHeader("Content-Type", att.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Disposition",
      `${forceDownload ? "attachment" : "inline"}; filename="${att.originalName.replace(/"/g, "")}"`
    );

    // Support HTTP Range requests for smooth video/audio scrubbing
    const range = req.headers.range;
    if (range && !forceDownload) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (isNaN(start) || start >= stat.size || end >= stat.size || start > end) {
        res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
        return;
      }
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Length", end - start + 1);
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Length", stat.size);
    fs.createReadStream(fullPath).pipe(res);
  });

  // ── 8. Music Link Preview ─────────────────────────────────────────────────
  app.get("/api/social/music/link-preview", authenticateToken, async (req: any, res: Response) => {
    const rawUrl = String(req.query.url || "").trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      return res.status(400).json({ error: "Enter a valid http(s) music link" });
    }

    try {
      const parsed = new URL(rawUrl);
      const ytId = extractYoutubeId(rawUrl);
      if (ytId) {
        let title = "YouTube Track";
        let artist = "YouTube";
        let coverUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
        try {
          const oRes = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`
          );
          if (oRes.ok) {
            const data: any = await oRes.json();
            title = data.title || title;
            artist = data.author_name || artist;
            coverUrl = data.thumbnail_url || coverUrl;
          }
        } catch { /* fallback to thumbnail */ }
        return res.json({
          musicLink: {
            url: rawUrl,
            domain: parsed.hostname.replace(/^www\./, ""),
            platform: "youtube",
            youtubeId: ytId,
            title,
            artist,
            coverUrl,
          },
        });
      }

      if (parsed.hostname.includes("spotify.com")) {
        let title = "Spotify Music Link";
        let artist = "Spotify";
        let coverUrl = "";
        try {
          const oRes = await fetch(
            `https://open.spotify.com/oembed?url=${encodeURIComponent(rawUrl)}`
          );
          if (oRes.ok) {
            const data: any = await oRes.json();
            title = data.title || title;
            coverUrl = data.thumbnail_url || "";
          }
        } catch { /* fallback */ }
        return res.json({
          musicLink: {
            url: rawUrl,
            domain: parsed.hostname.replace(/^www\./, ""),
            platform: "spotify",
            title,
            artist,
            coverUrl,
          },
        });
      }

      return res.json({
        musicLink: {
          url: rawUrl,
          domain: parsed.hostname.replace(/^www\./, ""),
          platform: "link",
          title: parsed.pathname.split("/").filter(Boolean).pop()?.replace(/[-_]/g, " ") || parsed.hostname,
          artist: parsed.hostname.replace(/^www\./, ""),
          coverUrl: "",
        },
      });
    } catch {
      res.status(400).json({ error: "Invalid URL" });
    }
  });
  // ── 9. Mobile Push Tokens (Expo Push Service) ─────────────────────────────
  app.post("/api/social/push-token", authenticateToken, (req: any, res: Response) => {
    const token = String(req.body?.token || "").trim();
    const platform = String(req.body?.platform || "unknown").slice(0, 20);
    if (!token || !token.startsWith("ExponentPushToken")) {
      return res.status(400).json({ error: "Valid Expo push token is required" });
    }
    socialDb.upsertPushToken(req.user.id, token, platform);
    res.json({ success: true });
  });

  app.delete("/api/social/push-token", authenticateToken, (req: any, res: Response) => {
    const token = String(req.body?.token || "").trim();
    if (token) socialDb.removePushToken(req.user.id, token);
    res.json({ success: true });
  });
}

// ── Socket.IO Real-Time Engine (JWT Authenticated) ────────────────────────────
export function attachSocialSocket(io: any, jwtSecret: string) {
  ioRef = io;
  const rooms = new Map<string, Set<string>>();

  // Strict JWT authentication on Socket.IO handshake
  io.use((socket: any, next: (err?: Error) => void) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error("Authentication required"));
    }
    try {
      const decoded = jwt.verify(token, jwtSecret) as any;
      socket.user = decoded;
      const u = userDb.findById(decoded.id);
      if (u) socialDb.syncUser(u);
      next();
    } catch {
      next(new Error("Invalid or expired token"));
    }
  });

  io.on("connection", (socket: any) => {
    const userId = socket.user.id;
    const profile = socialDb.getProfile(userId, getOnlineSet(), false);
    const displayName = profile?.displayName || "User";

    // Multi-tab presence tracking
    const wasOffline = !onlineUserSockets.has(userId);
    if (!onlineUserSockets.has(userId)) onlineUserSockets.set(userId, new Set());
    onlineUserSockets.get(userId)!.add(socket.id);

    socket.join(`user:${userId}`);
    // Auto-join all member chat rooms
    const chats = socialDb.listChatsForUser(userId, getOnlineSet());
    for (const c of chats) {
      socket.join(`chat:${c.id}`);
    }

    if (wasOffline) {
      io.emit("presence_update", { userId, isOnline: true });
    }

    // Mark previously queued messages as delivered & notify senders
    const deliveredBatches = socialDb.markMessagesDeliveredForUser(userId);
    for (const batch of deliveredBatches) {
      const memberIds = socialDb.getChatMemberIds(batch.chatId);
      for (const uid of memberIds) {
        if (uid !== userId) {
          emitToUser(uid, "messages_delivered", {
            chatId: batch.chatId,
            messageIds: batch.messageIds,
            recipientId: userId,
          });
        }
      }
    }

    console.log(`[Social WS] Authenticated: ${displayName} (${userId})`);

    socket.on("join_chat", ({ chatId }: { chatId: string }) => {
      if (chatId && socialDb.isChatMember(chatId, userId)) {
        socket.join(`chat:${chatId}`);
      }
    });

    socket.on("typing", ({ chatId }: { chatId: string }) => {
      if (!chatId || !socialDb.isChatMember(chatId, userId)) return;
      const memberIds = socialDb.getChatMemberIds(chatId);
      for (const uid of memberIds) {
        if (uid !== userId) {
          emitToUser(uid, "typing", { chatId, userId, displayName });
        }
      }
    });

    socket.on("stop_typing", ({ chatId }: { chatId: string }) => {
      if (!chatId || !socialDb.isChatMember(chatId, userId)) return;
      const memberIds = socialDb.getChatMemberIds(chatId);
      for (const uid of memberIds) {
        if (uid !== userId) {
          emitToUser(uid, "stop_typing", { chatId, userId, displayName });
        }
      }
    });

    socket.on("mark_read", ({ chatId }: { chatId: string }) => {
      if (!chatId || !socialDb.isChatMember(chatId, userId)) return;
      const messageIds = socialDb.markChatRead(chatId, userId);
      if (messageIds.length > 0) {
        const memberIds = socialDb.getChatMemberIds(chatId);
        for (const uid of memberIds) {
          emitToUser(uid, "messages_read", { chatId, messageIds, readerId: userId });
        }
      }
    });

    socket.on("now_playing", (track: any) => {
      const clean = track && track.title
        ? {
            title: String(track.title).slice(0, 120),
            artist: String(track.artist || "").slice(0, 120),
            trackId: String(track.trackId || track.id || ""),
            coverUrl: track.coverUrl ? String(track.coverUrl) : undefined,
            youtubeId: track.youtubeId ? String(track.youtubeId) : undefined,
          }
        : null;
      socialDb.setCurrentlyPlaying(userId, clean);
      io.emit("now_playing_update", { userId, currentlyPlaying: clean });
    });

    // Listening Rooms (synced music playback — NOT voice/video calls)
    socket.on("create_room", ({ room }: { room: any }) => {
      if (!room?.id) return;
      socket.join(`room:${room.id}`);
      if (!rooms.has(room.id)) rooms.set(room.id, new Set());
      rooms.get(room.id)!.add(socket.id);
      io.to(`room:${room.id}`).emit("room_created", { room });
    });

    socket.on("join_room", ({ roomId, user }: { roomId: string; user: any }) => {
      if (!roomId) return;
      socket.join(`room:${roomId}`);
      if (!rooms.has(roomId)) rooms.set(roomId, new Set());
      rooms.get(roomId)!.add(socket.id);
      socket.to(`room:${roomId}`).emit("user_joined_room", { user });
    });

    socket.on("sync_position", ({ roomId, position, status }: { roomId: string; position: number; status: string }) => {
      if (!roomId) return;
      socket.to(`room:${roomId}`).emit("room_sync", { position, status });
    });

    socket.on("leave_room", ({ roomId }: { roomId: string }) => {
      if (!roomId) return;
      socket.leave(`room:${roomId}`);
      rooms.get(roomId)?.delete(socket.id);
      io.to(`room:${roomId}`).emit("user_left_room", { userId });
    });

    socket.on("disconnect", () => {
      const set = onlineUserSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUserSockets.delete(userId);
          const lastSeen = socialDb.setLastSeen(userId);
          io.emit("presence_update", { userId, isOnline: false, lastSeen });
        }
      }
      console.log(`[Social WS] Disconnected: ${displayName} (${userId})`);
    });
  });
}
