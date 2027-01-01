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
const STORIES_DIR = path.join(SOCIAL_UPLOADS_DIR, "_stories");
fs.mkdirSync(AVATAR_DIR, { recursive: true });
fs.mkdirSync(STORIES_DIR, { recursive: true });

const ALLOWED_STORY_MEDIA_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
]);
const SAFE_STORY_FILENAME_RE = /^story_[a-f0-9-]{36}\.(jpg|jpeg|png|webp|gif|mp4|webm|mov|ogg)$/i;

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

    // Broadcast live profile update to self and all connected friends/clients
    if (ioRef) {
      ioRef.emit("profile_updated", { profile: updated });
    }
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
        if (ioRef && updated) {
          ioRef.emit("profile_updated", { profile: updated });
        }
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

  // Device contacts match (auto-adds matched registered PlayMe users when autoAdd=true)
  app.post("/api/social/contacts/match", authenticateToken, ensureProfile, (req: any, res: Response) => {
    socialDb.syncAllUsers(userDb.getAllUsers());
    const contacts = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
    const autoAdd = Boolean(req.body?.autoAdd);
    const result = socialDb.matchContacts(contacts, req.user.id, getOnlineSet());
    let autoAddedCount = 0;
    if (autoAdd && Array.isArray(result.matched)) {
      const myProfile = socialDb.getProfile(req.user.id, getOnlineSet(), true);
      for (const m of result.matched) {
        if (m.friendshipStatus !== "accepted" && m.friendshipStatus !== "blocked") {
          const added = socialDb.autoAddFriend(req.user.id, m.user.id);
          if (added.newlyAdded) {
            autoAddedCount++;
            m.friendshipStatus = "accepted";
            emitToUser(m.user.id, "friend_request_updated", { id: added.id, status: "accepted", user: myProfile });
            emitToUser(req.user.id, "friend_request_updated", { id: added.id, status: "accepted", userId: m.user.id });
          }
        }
      }
    }
    res.json({ ...result, autoAddedCount });
  });

  // Full Social Backup & Restore (survives server restarts & device switches)
  app.get("/api/social/backup", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      const backup = socialDb.exportUserBackup(req.user.id);
      res.json({
        version: 1,
        exportedAt: new Date().toISOString(),
        userId: req.user.id,
        ...backup,
      });
    } catch (err: any) {
      console.error("[Social Backup GET] failed:", err);
      res.status(500).json({ error: "Failed to export backup" });
    }
  });

  app.post("/api/social/backup/restore", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      const stats = socialDb.restoreUserBackup(req.user.id, req.body);
      res.json({ success: true, ...stats });
    } catch (err: any) {
      console.error("[Social Backup POST] failed:", err);
      res.status(500).json({ error: "Failed to restore backup" });
    }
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

  // Telegram-style chat settings (timed mute, mute sound, wallpaper, auto-delete)
  app.patch("/api/social/chats/:chatId/settings", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const { chatId } = req.params;
    const ok = socialDb.updateChatSettings(chatId, req.user.id, {
      pinned: req.body?.pinned,
      muted: req.body?.muted,
      mutedUntil: req.body?.mutedUntil,
      muteSound: req.body?.muteSound,
      wallpaper: req.body?.wallpaper,
      autoDeleteSec: req.body?.autoDeleteSec,
    });
    if (!ok) return res.status(404).json({ error: "Chat not found" });
    const updatedChat = socialDb.getChatForUser(chatId, req.user.id, getOnlineSet());
    if (typeof req.body?.autoDeleteSec === "number") {
      const memberIds = socialDb.getChatMemberIds(chatId);
      for (const uid of memberIds) {
        const mc = socialDb.getChatForUser(chatId, uid, getOnlineSet());
        if (mc) emitToUser(uid, "chat_updated", { chat: mc });
      }
    } else if (updatedChat) {
      emitToUser(req.user.id, "chat_updated", { chat: updatedChat });
    }
    res.json({ success: true, chat: updatedChat });
  });

  // Clear history (for me or for everyone)
  app.post("/api/social/chats/:chatId/clear", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const { chatId } = req.params;
    const scope = req.body?.scope === "everyone" ? "everyone" : "me";
    const ok = socialDb.clearChatHistory(chatId, req.user.id, scope);
    if (!ok) return res.status(403).json({ error: "Not authorized" });
    if (scope === "everyone") {
      const memberIds = socialDb.getChatMemberIds(chatId);
      for (const uid of memberIds) {
        emitToUser(uid, "chat_cleared", { chatId, scope: "everyone" });
      }
    } else {
      emitToUser(req.user.id, "chat_cleared", { chatId, scope: "me" });
    }
    res.json({ success: true, scope });
  });

  // Delete chat for current user
  app.delete("/api/social/chats/:chatId", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const { chatId } = req.params;
    const ok = socialDb.deleteChatForUser(chatId, req.user.id);
    if (!ok) return res.status(404).json({ error: "Chat not found" });
    emitToUser(req.user.id, "chat_removed", { chatId });
    res.json({ success: true });
  });

  // Contact nicknames (per-user aliases)
  app.get("/api/social/contacts/nicknames", authenticateToken, ensureProfile, (req: any, res: Response) => {
    res.json({ nicknames: socialDb.getContactNicknames(req.user.id) });
  });

  app.put("/api/social/contacts/:targetUserId/nickname", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const nickname = String(req.body?.nickname || "");
    socialDb.setContactNickname(req.user.id, req.params.targetUserId, nickname);
    res.json({ success: true, nicknames: socialDb.getContactNicknames(req.user.id) });
  });

  // Report user / conversation
  app.post("/api/social/reports", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const targetUserId = req.body?.targetUserId ? String(req.body.targetUserId) : null;
    const chatId = req.body?.chatId ? String(req.body.chatId) : null;
    const reason = String(req.body?.reason || "Inappropriate behavior").trim();
    const id = socialDb.createReport(req.user.id, targetUserId, chatId, reason);
    res.json({ success: true, reportId: id });
  });

  // ── 6. Messages & Receipts ────────────────────────────────────────────────
  app.get("/api/social/chats/:chatId/messages", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const chatId = req.params.chatId;
    if (!socialDb.isChatMember(chatId, req.user.id)) {
      return res.status(403).json({ error: "Not a member of this conversation" });
    }
    const before = typeof req.query.before === "string" ? req.query.before : undefined;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const messages = socialDb.getMessages(chatId, before, limit, req.user.id);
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
    const scope = String(req.query.scope || "everyone").toLowerCase();
    if (!socialDb.isChatMember(chatId, req.user.id)) {
      return res.status(403).json({ error: "Not a member of this conversation" });
    }
    if (scope === "me") {
      const ok = socialDb.deleteMessageForMe(chatId, messageId, req.user.id);
      if (!ok) return res.status(404).json({ error: "Message not found" });
      emitToUser(req.user.id, "message_deleted_for_me", { chatId, messageId });
      return res.json({ success: true, scope: "me" });
    }
    const ok = socialDb.deleteMessage(chatId, messageId, req.user.id);
    if (!ok) return res.status(403).json({ error: "Cannot delete this message for everyone" });
    const memberIds = socialDb.getChatMemberIds(chatId);
    for (const uid of memberIds) {
      emitToUser(uid, "message_deleted", { chatId, messageId });
    }
    res.json({ success: true, scope: "everyone" });
  });

  app.post("/api/social/messages/forward", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      const sourceChatId = String(req.body?.sourceChatId || "").trim();
      const messageIds: string[] = Array.isArray(req.body?.messageIds)
        ? req.body.messageIds.map((x: any) => String(x)).slice(0, 25)
        : [];
      const targetChatIds: string[] = Array.isArray(req.body?.targetChatIds)
        ? req.body.targetChatIds.map((x: any) => String(x)).slice(0, 15)
        : [];

      if (!sourceChatId || messageIds.length === 0 || targetChatIds.length === 0) {
        return res.status(400).json({ error: "sourceChatId, messageIds, and targetChatIds are required" });
      }
      if (!socialDb.isChatMember(sourceChatId, req.user.id)) {
        return res.status(403).json({ error: "Not a member of the source chat" });
      }

      const sourceMessages = messageIds
        .map((id) => socialDb.getMessageById(sourceChatId, id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m && !m.deleted));

      if (sourceMessages.length === 0) {
        return res.status(404).json({ error: "No forwardable messages found" });
      }

      const created: any[] = [];
      for (const targetChatId of targetChatIds) {
        if (!socialDb.isChatMember(targetChatId, req.user.id)) continue;
        const memberIds = socialDb.getChatMemberIds(targetChatId);
        for (const src of sourceMessages) {
          const nextPayload: Record<string, any> = {
            ...(src.track ? { track: src.track } : {}),
            ...(src.playlist ? { playlist: src.playlist } : {}),
            ...(src.musicLink ? { musicLink: src.musicLink } : {}),
            ...(src.attachment ? { attachment: src.attachment } : {}),
            forwarded: true,
          };
          const createdMsg = socialDb.createMessage({
            chatId: targetChatId,
            senderId: req.user.id,
            type: src.type,
            text: src.text || undefined,
            payload: nextPayload,
          });
          created.push(createdMsg);
          for (const uid of memberIds) {
            emitToUser(uid, "new_message", { chatId: targetChatId, message: createdMsg });
          }
        }
      }

      res.json({ success: true, forwardedCount: created.length });
    } catch (err: any) {
      res.status(500).json({ error: "Failed to forward messages" });
    }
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

  // ── 10. PlayMe Stories & Music Notes (24h Ephemeral Layer) ─────────────────
  const purgeExpiredStoryMedia = () => {
    try {
      const storedNames = socialDb.cleanupExpiredStories();
      for (const name of storedNames) {
        const safe = path.basename(name);
        if (!SAFE_STORY_FILENAME_RE.test(safe)) continue;
        const p = path.join(STORIES_DIR, safe);
        if (fs.existsSync(p)) {
          fs.unlinkSync(p);
        }
      }
    } catch (err) {
      console.warn("[Stories] Cleanup error:", err);
    }
  };
  purgeExpiredStoryMedia();
  setInterval(purgeExpiredStoryMedia, 15 * 60 * 1000).unref?.();

  // Optional GIF search proxy (auto-uses GIPHY_API_KEY or TENOR_API_KEY when set in .env)
  app.get("/api/social/stories/gifs", authenticateToken, async (req: any, res: Response) => {
    const q = String(req.query.q || "").trim().slice(0, 80);
    const giphyKey = process.env.GIPHY_API_KEY;
    const tenorKey = process.env.TENOR_API_KEY;

    try {
      if (giphyKey) {
        const endpoint = q
          ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(q)}&limit=24&rating=pg-13`
          : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=24&rating=pg-13`;
        const r = await fetch(endpoint);
        const data: any = await r.json();
        const gifs = (Array.isArray(data?.data) ? data.data : [])
          .map((g: any) => ({
            id: String(g.id),
            title: String(g.title || "GIF"),
            previewUrl: String(g.images?.fixed_width_small?.url || g.images?.fixed_width?.url || ""),
            url: String(g.images?.fixed_width?.url || g.images?.original?.url || ""),
          }))
          .filter((g: any) => g.url);
        return res.json({ provider: "giphy", gifs });
      }
      if (tenorKey) {
        const endpoint = q
          ? `https://tenor.googleapis.com/v2/search?key=${encodeURIComponent(tenorKey)}&q=${encodeURIComponent(q)}&limit=24&media_filter=tinygif,gif`
          : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorKey)}&limit=24&media_filter=tinygif,gif`;
        const r = await fetch(endpoint);
        const data: any = await r.json();
        const gifs = (Array.isArray(data?.results) ? data.results : [])
          .map((g: any) => ({
            id: String(g.id),
            title: String(g.content_description || "GIF"),
            previewUrl: String(g.media_formats?.tinygif?.url || g.media_formats?.gif?.url || ""),
            url: String(g.media_formats?.gif?.url || g.media_formats?.tinygif?.url || ""),
          }))
          .filter((g: any) => g.url);
        return res.json({ provider: "tenor", gifs });
      }
      return res.json({ provider: "none", gifs: [] });
    } catch (err) {
      console.warn("[Stories] GIF search failed:", err);
      return res.json({ provider: "none", gifs: [] });
    }
  });

  app.get("/api/social/stories", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const onlineSet = getOnlineSet();
    const groups = socialDb.listStoryGroups(req.user.id, onlineSet);
    const prefs = socialDb.getStoryAudienceUsers(req.user.id, onlineSet);
    res.json({
      groups,
      mutedUserIds: prefs.mutedUserIds,
      hiddenFromUserIds: prefs.hiddenFromUserIds,
    });
  });

  app.post(
    "/api/social/stories/upload",
    authenticateToken,
    ensureProfile,
    express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
    (req: any, res: Response) => {
      try {
        const rawMime = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
        if (!ALLOWED_STORY_MEDIA_MIMES.has(rawMime)) {
          return res.status(400).json({ error: "Only JPG, PNG, WebP, GIF, MP4, WebM, MOV, or OGG files are allowed." });
        }
        const buf: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buf.length === 0) {
          return res.status(400).json({ error: "Empty media upload." });
        }
        if (buf.length > MAX_UPLOAD_BYTES) {
          return res.status(400).json({ error: "Media file exceeds 25 MB limit." });
        }
        const extMap: Record<string, string> = {
          "image/jpeg": ".jpg",
          "image/png": ".png",
          "image/webp": ".webp",
          "image/gif": ".gif",
          "video/mp4": ".mp4",
          "video/webm": ".webm",
          "video/quicktime": ".mov",
          "video/ogg": ".ogg",
        };
        const ext = extMap[rawMime] || ".bin";
        const storedName = `story_${crypto.randomUUID()}${ext}`;
        fs.writeFileSync(path.join(STORIES_DIR, storedName), buf);
        res.status(201).json({
          mediaStoredName: storedName,
          mediaMimeType: rawMime,
          mediaSizeBytes: buf.length,
          kind: rawMime.startsWith("video/") ? "video" : "image",
        });
      } catch (err: any) {
        console.error("[Stories] Upload failed:", err);
        res.status(500).json({ error: "Failed to upload story media." });
      }
    }
  );

  app.post("/api/social/stories", authenticateToken, ensureProfile, (req: any, res: Response) => {
    try {
      const body = req.body || {};
      const type = String(body.type || "text");
      if (!["text", "image", "video", "music"].includes(type)) {
        return res.status(400).json({ error: "Invalid story type." });
      }

      let mediaStoredName: string | undefined;
      let mediaMimeType: string | undefined;
      let mediaSizeBytes: number | undefined;

      if (type === "image" || type === "video") {
        const candidate = String(body.mediaStoredName || "");
        if (!SAFE_STORY_FILENAME_RE.test(candidate)) {
          return res.status(400).json({ error: "Invalid or missing uploaded media reference." });
        }
        const fullPath = path.join(STORIES_DIR, candidate);
        if (!fs.existsSync(fullPath)) {
          return res.status(400).json({ error: "Uploaded media file not found." });
        }
        const rawMime = String(body.mediaMimeType || "").toLowerCase();
        if (!ALLOWED_STORY_MEDIA_MIMES.has(rawMime)) {
          return res.status(400).json({ error: "Invalid media MIME type." });
        }
        mediaStoredName = candidate;
        mediaMimeType = rawMime;
        mediaSizeBytes = Number(body.mediaSizeBytes) || fs.statSync(fullPath).size;
      }

      const hasStickers = Array.isArray(body.stickers) && body.stickers.length > 0;
      if (type === "text" && !String(body.textContent || "").trim() && !hasStickers) {
        return res.status(400).json({ error: "Add text, stickers, media, or music to your story." });
      }

      let music: any = null;
      if (body.music && body.music.title) {
        const durationSec = Math.max(15, Math.min(30, Number(body.music.durationSec) || 15));
        const startSec = Math.max(0, Number(body.music.startSec) || 0);
        const clamp = (v: any, min: number, max: number, fallback: number) => {
          const n = Number(v);
          return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
        };
        music = {
          trackId: String(body.music.trackId || body.music.id || "").slice(0, 120),
          youtubeId: body.music.youtubeId ? String(body.music.youtubeId).slice(0, 40) : undefined,
          url: body.music.url ? String(body.music.url).slice(0, 500) : undefined,
          title: String(body.music.title).slice(0, 140),
          artist: String(body.music.artist || "Unknown Artist").slice(0, 120),
          coverUrl: body.music.coverUrl ? String(body.music.coverUrl).slice(0, 600) : undefined,
          duration: Number(body.music.duration) || 180,
          startSec,
          durationSec,
          stickerStyle: ["card", "cover", "compact", "vinyl", "minimal", "lyrics", "none"].includes(body.music.stickerStyle)
            ? body.music.stickerStyle
            : "card",
          themeColor: ["dark", "light", "pink", "purple", "cyan"].includes(body.music.themeColor)
            ? body.music.themeColor
            : "dark",
          showLyrics: Boolean(body.music.showLyrics),
          lyricExcerpt: body.music.lyricExcerpt ? String(body.music.lyricExcerpt).slice(0, 260) : undefined,
          x: clamp(body.music.x, 8, 92, 50),
          y: clamp(body.music.y, 12, 88, 66),
          scale: clamp(body.music.scale, 0.55, 1.8, 1),
          rotation: clamp(body.music.rotation, -45, 45, 0),
        };
      }

      if (type === "music" && !music) {
        return res.status(400).json({ error: "Please select a song for your music story." });
      }

      const privacy = ["everyone", "friends", "selected"].includes(body.privacy) ? body.privacy : "friends";
      const allowedUserIds = Array.isArray(body.allowedUserIds)
        ? body.allowedUserIds.map(String).filter(Boolean).slice(0, 200)
        : [];
      const stickerMentionIds = Array.isArray(body.stickers)
        ? body.stickers
            .filter((s: any) => s?.kind === "mention" && s?.mentionUserId)
            .map((s: any) => String(s.mentionUserId))
        : [];
      const hiddenMentionIds = Array.isArray(body.mentionedUserIds)
        ? body.mentionedUserIds.map(String).filter(Boolean)
        : [];
      const allMentionedIds = Array.from(new Set([...hiddenMentionIds, ...stickerMentionIds]))
        .filter((uid) => uid && uid !== req.user.id)
        .slice(0, 50);
      const allowMentionRepost = body.allowMentionRepost !== false;

      const onlineSet = getOnlineSet();
      const story = socialDb.createStory(
        {
          userId: req.user.id,
          type: type as "text" | "image" | "video" | "music",
          mediaStoredName,
          mediaMimeType,
          mediaSizeBytes,
          textContent: body.textContent,
          backgroundStyle: body.backgroundStyle,
          fontStyle: body.fontStyle,
          stickers: body.stickers,
          caption: body.caption,
          music,
          privacy,
          allowedUserIds,
          mentionedUserIds: allMentionedIds,
          allowMentionRepost,
          repostOfStoryId: body.repostOfStoryId,
          repostAuthorName: body.repostAuthorName,
        },
        onlineSet
      );

      // Notify permitted online users in real time
      const rawRow = socialDb.getStoryRow(story.id);
      for (const uid of onlineUserSockets.keys()) {
        if (uid === req.user.id || (rawRow && socialDb.canViewStory(uid, rawRow))) {
          emitToUser(uid, "story_created", { storyId: story.id, authorId: req.user.id });
        }
      }

      // Send real-time mention notifications + DM card to mentioned friends
      for (const mentionedId of allMentionedIds) {
        if (socialDb.isBlockedBetween(req.user.id, mentionedId)) continue;
        try {
          const dm = socialDb.getOrCreateDM(req.user.id, mentionedId, onlineSet);
          const snippet = music
            ? `Mentioned you in their story (🎵 ${music.title})${allowMentionRepost ? " · Tap Stories to view or add to your story" : ""}`
            : `Mentioned you in their story${allowMentionRepost ? " · Tap Stories to view or add to your story" : ""}`;
          const message = socialDb.createMessage({
            chatId: dm.id,
            senderId: req.user.id,
            type: "text",
            text: snippet,
            deliveredTo: Array.from(onlineUserSockets.keys()).filter((uid) => uid === mentionedId),
          });
          emitToUser(req.user.id, "new_message", { message, chatId: dm.id });
          emitToUser(mentionedId, "new_message", { message, chatId: dm.id });
          emitToUser(mentionedId, "story_mentioned", { storyId: story.id, authorId: req.user.id });
        } catch (mErr) {
          console.warn("[Stories] Mention notify failed:", mErr);
        }
      }

      res.status(201).json({ story });
    } catch (err: any) {
      console.error("[Stories] Create failed:", err);
      res.status(500).json({ error: err.message || "Failed to create story." });
    }
  });

  app.get("/api/social/stories/media/:storyId", authenticateTokenOrQuery, (req: any, res: Response) => {
    const row = socialDb.getStoryRow(req.params.storyId);
    if (!row || !row.media_stored_name) {
      return res.status(404).json({ error: "Story media not found." });
    }
    if (!socialDb.canViewStory(req.user.id, row)) {
      return res.status(403).json({ error: "Not authorized to view this story." });
    }
    const safeName = path.basename(row.media_stored_name);
    if (!SAFE_STORY_FILENAME_RE.test(safeName)) {
      return res.status(404).json({ error: "Story media not found." });
    }
    const fullPath = path.join(STORIES_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: "Story media expired or missing." });
    }

    const stat = fs.statSync(fullPath);
    const mime = row.media_mime_type || "application/octet-stream";
    const range = req.headers.range;

    if (range && mime.startsWith("video/")) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (isNaN(start) || start >= stat.size || end >= stat.size || start > end) {
        return res.status(416).set("Content-Range", `bytes */${stat.size}`).end();
      }
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Content-Type": mime,
        "Cache-Control": "private, max-age=3600",
      });
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Length", stat.size);
    res.setHeader("Cache-Control", "private, max-age=3600");
    fs.createReadStream(fullPath).pipe(res);
  });

  app.post("/api/social/stories/:storyId/view", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const ok = socialDb.recordStoryView(req.params.storyId, req.user.id);
    if (!ok) return res.status(403).json({ error: "Cannot view this story." });
    const row = socialDb.getStoryRow(req.params.storyId);
    if (row && row.user_id !== req.user.id) {
      emitToUser(row.user_id, "story_viewed", { storyId: row.id, viewerId: req.user.id });
    }
    res.json({ success: true });
  });

  app.get("/api/social/stories/:storyId/viewers", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const data = socialDb.getStoryViewers(req.params.storyId, req.user.id, getOnlineSet());
    if (!data) return res.status(403).json({ error: "Only the story owner can see viewers." });
    res.json(data);
  });

  app.post("/api/social/stories/:storyId/react", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const emoji = req.body?.emoji ? String(req.body.emoji).slice(0, 12) : null;
    const result = socialDb.setStoryReaction(req.params.storyId, req.user.id, emoji);
    if (!result) return res.status(403).json({ error: "Cannot react to this story." });
    emitToUser(result.ownerId, "story_reaction", {
      storyId: req.params.storyId,
      userId: req.user.id,
      emoji,
    });
    res.json({ success: true, emoji });
  });

  app.patch("/api/social/stories/:storyId/privacy", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const privacy = ["everyone", "friends", "selected"].includes(req.body?.privacy)
      ? req.body.privacy
      : "friends";
    const allowedUserIds = Array.isArray(req.body?.allowedUserIds) ? req.body.allowedUserIds : [];
    const ok = socialDb.updateStoryPrivacy(req.params.storyId, req.user.id, privacy, allowedUserIds);
    if (!ok) return res.status(403).json({ error: "Only the story owner can change privacy." });
    ioRef?.emit("story_updated", { storyId: req.params.storyId });
    res.json({ success: true });
  });

  app.delete("/api/social/stories/:storyId", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const result = socialDb.deleteStory(req.params.storyId, req.user.id);
    if (!result.deleted) return res.status(403).json({ error: "Story not found or not owned by you." });
    if (result.mediaStoredName) {
      const safe = path.basename(result.mediaStoredName);
      if (SAFE_STORY_FILENAME_RE.test(safe)) {
        const p = path.join(STORIES_DIR, safe);
        if (fs.existsSync(p)) {
          try { fs.unlinkSync(p); } catch { /* ignore */ }
        }
      }
    }
    ioRef?.emit("story_deleted", { storyId: req.params.storyId, authorId: req.user.id });
    res.json({ success: true });
  });

  app.post("/api/social/stories/preferences/:targetUserId", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const targetId = String(req.params.targetUserId || "");
    if (!targetId || targetId === req.user.id) {
      return res.status(400).json({ error: "Invalid target user." });
    }
    const pref = socialDb.setStoryPreference(req.user.id, targetId, {
      muted: typeof req.body?.muted === "boolean" ? req.body.muted : undefined,
      hiddenFrom: typeof req.body?.hiddenFrom === "boolean" ? req.body.hiddenFrom : undefined,
    });
    res.json({ success: true, ...pref });
  });

  app.post("/api/social/stories/:storyId/reply", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const row = socialDb.getStoryRow(req.params.storyId);
    if (!row || !socialDb.canViewStory(req.user.id, row)) {
      return res.status(403).json({ error: "Cannot reply to this story." });
    }
    if (row.user_id === req.user.id) {
      return res.status(400).json({ error: "Cannot reply to your own story." });
    }
    const text = String(req.body?.text || "").trim().slice(0, 1000);
    if (!text) return res.status(400).json({ error: "Reply message cannot be empty." });

    const onlineSet = getOnlineSet();
    const dm = socialDb.getOrCreateDM(req.user.id, row.user_id, onlineSet);
    let music: any = null;
    try { music = row.music_json ? JSON.parse(row.music_json) : null; } catch { music = null; }
    const storySnippet = music
      ? `Replied to your story (🎵 ${music.title}): ${text}`
      : row.caption
        ? `Replied to your story ("${row.caption.slice(0, 40)}"): ${text}`
        : `Replied to your story: ${text}`;

    const message = socialDb.createMessage({
      chatId: dm.id,
      senderId: req.user.id,
      type: "text",
      text: storySnippet,
      deliveredTo: Array.from(onlineUserSockets.keys()).filter((uid) => uid === row.user_id),
    });

    emitToUser(req.user.id, "new_message", { message, chatId: dm.id });
    emitToUser(row.user_id, "new_message", { message, chatId: dm.id });
    res.status(201).json({ success: true, chatId: dm.id, message });
  });

  // ── 11. Music Notes (Short Live Listening Status) ──────────────────────────
  app.get("/api/social/notes", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const notes = socialDb.listMusicNotes(req.user.id, getOnlineSet());
    res.json({ notes });
  });

  app.post("/api/social/notes", authenticateToken, ensureProfile, (req: any, res: Response) => {
    const noteText = String(req.body?.noteText || "").trim().slice(0, 80);
    const isLive = Boolean(req.body?.isLive);
    let track: any = null;
    if (req.body?.track && req.body.track.title) {
      track = {
        id: String(req.body.track.id || req.body.track.trackId || "").slice(0, 120),
        title: String(req.body.track.title).slice(0, 140),
        artist: String(req.body.track.artist || "Unknown Artist").slice(0, 120),
        coverUrl: req.body.track.coverUrl ? String(req.body.track.coverUrl).slice(0, 600) : undefined,
        youtubeId: req.body.track.youtubeId ? String(req.body.track.youtubeId).slice(0, 40) : undefined,
        url: req.body.track.url ? String(req.body.track.url).slice(0, 500) : undefined,
        duration: Number(req.body.track.duration) || 180,
      };
    }
    if (!noteText && !track) {
      return res.status(400).json({ error: "Add a short note or pick a song." });
    }
    const note = socialDb.upsertMusicNote(req.user.id, noteText, track, isLive, getOnlineSet());
    ioRef?.emit("note_updated", { userId: req.user.id });
    res.json({ note });
  });

  app.delete("/api/social/notes", authenticateToken, ensureProfile, (req: any, res: Response) => {
    socialDb.clearMusicNote(req.user.id);
    ioRef?.emit("note_updated", { userId: req.user.id });
    res.json({ success: true });
  });
}

// ── Socket.IO Real-Time Engine (JWT Authenticated) ────────────────────────────
export function attachSocialSocket(io: any, jwtSecret: string) {
  ioRef = io;
  interface LiveRoomState {
    id: string;
    name: string;
    hostId: string;
    chatId?: string;
    track?: any;
    queue: any[];
    status: "playing" | "paused";
    position: number;
    updatedAt: number;
    members: Map<string, any>;
    chat: Array<{
      id: string;
      userId: string;
      displayName: string;
      avatarUrl?: string;
      avatarColor?: string;
      text: string;
      createdAt: string;
    }>;
    createdAt: string;
  }

  const rooms = new Map<string, LiveRoomState>();

  const serializeRoom = (r: LiveRoomState) => {
    const elapsed = r.status === "playing" ? Math.max(0, (Date.now() - r.updatedAt) / 1000) : 0;
    const livePos = r.track?.duration
      ? Math.min(r.track.duration, r.position + elapsed)
      : r.position + elapsed;
    return {
      id: r.id,
      name: r.name,
      hostId: r.hostId,
      chatId: r.chatId,
      track: r.track,
      queue: r.queue,
      status: r.status,
      position: Math.round(livePos * 10) / 10,
      updatedAt: new Date(r.updatedAt).toISOString(),
      members: Array.from(r.members.values()),
      createdAt: r.createdAt,
    };
  };

  const broadcastLiveRoomsHint = () => {
    io.emit("live_rooms_changed");
  };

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

    // ── Live Listening Rooms (Real-time synced Play Together & Group Rooms) ──
    socket.on("get_live_rooms", () => {
      const activeList = Array.from(rooms.values()).map(serializeRoom);
      socket.emit("live_rooms_list", { rooms: activeList });
    });

    socket.on("create_room", ({ room }: { room: any }) => {
      if (!room?.id) return;
      const memberProfile = socialDb.getProfile(userId, getOnlineSet(), false) || {
        id: userId,
        displayName,
        username: profile?.username || displayName,
        avatarColor: profile?.avatarColor || "from-pink-500 to-purple-600",
        avatarUrl: profile?.avatarUrl,
        isOnline: true,
      };
      const live: LiveRoomState = {
        id: String(room.id),
        name: String(room.name || `${displayName}'s Room`).slice(0, 60),
        hostId: userId,
        chatId: room.chatId ? String(room.chatId) : undefined,
        track: room.track?.title ? room.track : undefined,
        queue: Array.isArray(room.queue) ? room.queue.slice(0, 50) : [],
        status: room.status === "paused" ? "paused" : "playing",
        position: Math.max(0, Number(room.position) || 0),
        updatedAt: Date.now(),
        members: new Map([[userId, memberProfile]]),
        chat: [],
        createdAt: room.createdAt || new Date().toISOString(),
      };
      rooms.set(live.id, live);
      socket.join(`room:${live.id}`);
      io.to(`room:${live.id}`).emit("room_state", { room: serializeRoom(live), chat: live.chat });
      broadcastLiveRoomsHint();
    });

    socket.on("join_room", ({ roomId, user }: { roomId: string; user?: any }) => {
      if (!roomId) return;
      const r = rooms.get(roomId);
      if (!r) {
        socket.emit("room_error", { roomId, message: "This listening room has ended or does not exist." });
        return;
      }
      const memberProfile =
        socialDb.getProfile(userId, getOnlineSet(), false) ||
        user || { id: userId, displayName, avatarColor: "from-purple-500 to-pink-500", isOnline: true };
      r.members.set(userId, memberProfile);
      socket.join(`room:${roomId}`);
      // Send full state (with interpolated live position) to the joiner
      socket.emit("room_state", { room: serializeRoom(r), chat: r.chat });
      // Notify everyone else in the room
      socket.to(`room:${roomId}`).emit("user_joined_room", { user: memberProfile, room: serializeRoom(r) });
      broadcastLiveRoomsHint();
    });

    socket.on("room_invite", ({ roomId, toUserIds, chatId }: { roomId: string; toUserIds?: string[]; chatId?: string }) => {
      const r = rooms.get(roomId);
      if (!r) return;
      const hostProfile = socialDb.getProfile(userId, getOnlineSet(), false) || {
        id: userId,
        displayName,
        avatarColor: "from-pink-500 to-purple-600",
        isOnline: true,
      };
      const serialized = serializeRoom(r);
      const targets = new Set<string>(Array.isArray(toUserIds) ? toUserIds.map(String) : []);
      if (chatId && socialDb.isChatMember(chatId, userId)) {
        for (const mid of socialDb.getChatMemberIds(chatId)) {
          if (mid !== userId) targets.add(mid);
        }
      }
      for (const targetId of targets) {
        if (targetId === userId) continue;
        emitToUser(targetId, "room_invite", {
          roomId: r.id,
          roomName: r.name,
          host: hostProfile,
          track: r.track,
          memberCount: r.members.size,
          sentAt: new Date().toISOString(),
        });
      }
      if (chatId && socialDb.isChatMember(chatId, userId)) {
        const inviteText = `🎧 Listen Together in "${r.name}"${r.track?.title ? ` — ${r.track.title}` : ""}`;
        const msg = socialDb.createMessage({
          chatId,
          senderId: userId,
          type: "text",
          text: inviteText,
          payload: { roomInvite: { roomId: r.id, roomName: r.name, trackTitle: r.track?.title, hostName: hostProfile.displayName } },
        });
        for (const mid of socialDb.getChatMemberIds(chatId)) {
          emitToUser(mid, "new_message", { chatId, message: msg, sender: hostProfile });
        }
      }
      void serialized;
    });

    socket.on("room_play_pause", ({ roomId, status, position }: { roomId: string; status: "playing" | "paused"; position?: number }) => {
      const r = rooms.get(roomId);
      if (!r || !r.members.has(userId)) return;
      r.status = status === "paused" ? "paused" : "playing";
      if (typeof position === "number" && Number.isFinite(position)) {
        r.position = Math.max(0, position);
      }
      r.updatedAt = Date.now();
      io.to(`room:${roomId}`).emit("room_sync", {
        roomId,
        status: r.status,
        position: r.position,
        track: r.track,
        updatedAt: new Date(r.updatedAt).toISOString(),
        actorId: userId,
      });
    });

    socket.on("room_seek", ({ roomId, position }: { roomId: string; position: number }) => {
      const r = rooms.get(roomId);
      if (!r || !r.members.has(userId)) return;
      r.position = Math.max(0, Number(position) || 0);
      r.updatedAt = Date.now();
      io.to(`room:${roomId}`).emit("room_sync", {
        roomId,
        status: r.status,
        position: r.position,
        track: r.track,
        updatedAt: new Date(r.updatedAt).toISOString(),
        actorId: userId,
      });
    });

    socket.on("room_change_track", ({ roomId, track, position, status }: { roomId: string; track: any; position?: number; status?: "playing" | "paused" }) => {
      const r = rooms.get(roomId);
      if (!r || !r.members.has(userId) || !track) return;
      r.track = track;
      r.position = Math.max(0, Number(position) || 0);
      r.status = status === "paused" ? "paused" : "playing";
      r.updatedAt = Date.now();
      io.to(`room:${roomId}`).emit("room_state", { room: serializeRoom(r), chat: r.chat });
      broadcastLiveRoomsHint();
    });

    socket.on("room_queue_add", ({ roomId, track }: { roomId: string; track: any }) => {
      const r = rooms.get(roomId);
      if (!r || !r.members.has(userId) || !track?.title) return;
      const exists = r.queue.some(
        (t) => t.id === track.id || (track.youtubeId && t.youtubeId === track.youtubeId)
      );
      if (!exists) {
        r.queue.push(track);
        if (r.queue.length > 50) r.queue = r.queue.slice(0, 50);
      }
      io.to(`room:${roomId}`).emit("room_queue_updated", { roomId, queue: r.queue });
    });

    socket.on("room_queue_remove", ({ roomId, trackId }: { roomId: string; trackId: string }) => {
      const r = rooms.get(roomId);
      if (!r || !r.members.has(userId)) return;
      r.queue = r.queue.filter((t) => t.id !== trackId);
      io.to(`room:${roomId}`).emit("room_queue_updated", { roomId, queue: r.queue });
    });

    socket.on("room_queue_next", ({ roomId }: { roomId: string }) => {
      const r = rooms.get(roomId);
      if (!r || !r.members.has(userId)) return;
      if (r.queue.length === 0) return;
      const next = r.queue.shift();
      r.track = next;
      r.position = 0;
      r.status = "playing";
      r.updatedAt = Date.now();
      io.to(`room:${roomId}`).emit("room_state", { room: serializeRoom(r), chat: r.chat });
      broadcastLiveRoomsHint();
    });

    socket.on("room_react", ({ roomId, emoji }: { roomId: string; emoji: string }) => {
      const r = rooms.get(roomId);
      if (!r || !r.members.has(userId) || !emoji) return;
      io.to(`room:${roomId}`).emit("room_reaction", {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        roomId,
        emoji: String(emoji).slice(0, 8),
        userId,
        displayName,
      });
    });

    socket.on("room_chat", ({ roomId, text }: { roomId: string; text: string }) => {
      const r = rooms.get(roomId);
      if (!r || !r.members.has(userId)) return;
      const clean = String(text || "").trim().slice(0, 500);
      if (!clean) return;
      const msg = {
        id: `rc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId,
        displayName,
        avatarUrl: profile?.avatarUrl,
        avatarColor: profile?.avatarColor || "from-purple-500 to-pink-500",
        text: clean,
        createdAt: new Date().toISOString(),
      };
      r.chat.push(msg);
      if (r.chat.length > 100) r.chat = r.chat.slice(-100);
      io.to(`room:${roomId}`).emit("room_chat_message", { roomId, message: msg });
    });

    // Legacy sync compatibility
    socket.on("sync_position", ({ roomId, position, status }: { roomId: string; position: number; status: string }) => {
      const r = rooms.get(roomId);
      if (!r) return;
      r.position = Math.max(0, Number(position) || 0);
      r.status = status === "paused" ? "paused" : "playing";
      r.updatedAt = Date.now();
      socket.to(`room:${roomId}`).emit("room_sync", {
        roomId,
        position: r.position,
        status: r.status,
        track: r.track,
        updatedAt: new Date(r.updatedAt).toISOString(),
        actorId: userId,
      });
    });

    socket.on("end_room", ({ roomId }: { roomId: string }) => {
      const r = rooms.get(roomId);
      if (!r) return;
      if (r.hostId !== userId) return;
      io.to(`room:${roomId}`).emit("room_ended", { roomId, reason: `${displayName} ended the room` });
      rooms.delete(roomId);
      broadcastLiveRoomsHint();
    });

    socket.on("leave_room", ({ roomId }: { roomId: string }) => {
      if (!roomId) return;
      socket.leave(`room:${roomId}`);
      const r = rooms.get(roomId);
      if (!r) return;
      r.members.delete(userId);
      if (r.members.size === 0) {
        rooms.delete(roomId);
      } else {
        if (r.hostId === userId) {
          const nextHostId = Array.from(r.members.keys())[0];
          r.hostId = nextHostId;
          io.to(`room:${roomId}`).emit("room_state", { room: serializeRoom(r), chat: r.chat });
        } else {
          io.to(`room:${roomId}`).emit("user_left_room", { userId, room: serializeRoom(r) });
        }
      }
      broadcastLiveRoomsHint();
    });

    // ── WebRTC Voice & Video Call Signaling (peer-to-peer over /social-ws) ──
    socket.on("call:invite", (payload: { callId: string; toUserId: string; chatId: string; mode: "audio" | "video" }) => {
      if (!payload?.toUserId || !payload?.callId) return;
      const callerProfile = socialDb.getProfile(userId, getOnlineSet(), false);
      emitToUser(payload.toUserId, "call:incoming", {
        callId: payload.callId,
        chatId: payload.chatId,
        mode: payload.mode === "video" ? "video" : "audio",
        from: callerProfile || { id: userId, displayName },
      });
    });

    socket.on("call:accept", (payload: { callId: string; toUserId: string }) => {
      if (!payload?.toUserId || !payload?.callId) return;
      emitToUser(payload.toUserId, "call:accepted", { callId: payload.callId, fromUserId: userId });
    });

    socket.on("call:decline", (payload: { callId: string; toUserId: string; reason?: string }) => {
      if (!payload?.toUserId || !payload?.callId) return;
      emitToUser(payload.toUserId, "call:declined", { callId: payload.callId, fromUserId: userId, reason: payload.reason || "declined" });
    });

    socket.on("call:offer", (payload: { callId: string; toUserId: string; sdp: any }) => {
      if (!payload?.toUserId || !payload?.sdp) return;
      emitToUser(payload.toUserId, "call:offer", { callId: payload.callId, fromUserId: userId, sdp: payload.sdp });
    });

    socket.on("call:answer", (payload: { callId: string; toUserId: string; sdp: any }) => {
      if (!payload?.toUserId || !payload?.sdp) return;
      emitToUser(payload.toUserId, "call:answer", { callId: payload.callId, fromUserId: userId, sdp: payload.sdp });
    });

    socket.on("call:ice", (payload: { callId: string; toUserId: string; candidate: any }) => {
      if (!payload?.toUserId || !payload?.candidate) return;
      emitToUser(payload.toUserId, "call:ice", { callId: payload.callId, fromUserId: userId, candidate: payload.candidate });
    });

    socket.on("call:end", (payload: { callId: string; toUserId: string }) => {
      if (!payload?.toUserId || !payload?.callId) return;
      emitToUser(payload.toUserId, "call:ended", { callId: payload.callId, fromUserId: userId });
    });

    socket.on("call:media_toggle", (payload: { callId: string; toUserId: string; audioMuted?: boolean; videoMuted?: boolean }) => {
      if (!payload?.toUserId || !payload?.callId) return;
      emitToUser(payload.toUserId, "call:media_toggle", {
        callId: payload.callId,
        fromUserId: userId,
        audioMuted: payload.audioMuted,
        videoMuted: payload.videoMuted,
      });
    });

    socket.on("disconnect", () => {
      const set = onlineUserSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUserSockets.delete(userId);
          const lastSeen = socialDb.setLastSeen(userId);
          io.emit("presence_update", { userId, isOnline: false, lastSeen });
          // Clean up rooms if user completely disconnected
          for (const [rid, r] of rooms.entries()) {
            if (r.members.has(userId)) {
              r.members.delete(userId);
              if (r.members.size === 0) {
                rooms.delete(rid);
              } else {
                if (r.hostId === userId) {
                  r.hostId = Array.from(r.members.keys())[0];
                  io.to(`room:${rid}`).emit("room_state", { room: serializeRoom(r), chat: r.chat });
                } else {
                  io.to(`room:${rid}`).emit("user_left_room", { userId, room: serializeRoom(r) });
                }
              }
            }
          }
          broadcastLiveRoomsHint();
        }
      }
      console.log(`[Social WS] Disconnected: ${displayName} (${userId})`);
    });
  });
}
