import fs from "fs";
import path from "path";
import crypto from "crypto";

const DATA_DIR = process.env.PLAYME_DATA_DIR || path.join(process.cwd(), "server_data");
const USERS_FILE = path.join(DATA_DIR, "users.json");

export interface SessionRecord {
  sessionId: string;
  deviceInfo: string;
  os: string;
  browser: string;
  ipAddress: string;
  loginTime: number;
  lastActive: number;
  label?: string;
}

const MAX_SESSION_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_SESSIONS_PER_USER = 10;
const ACTIVITY_PERSIST_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

function normalizeBrowserName(raw?: string): string {
  return String(raw || "Unknown Browser").replace(/\.0(?:\.0)+$/, "").trim();
}

function getDeviceFingerprint(s: Pick<SessionRecord, "os" | "browser" | "deviceInfo">): string {
  return `${(s.os || "").trim().toLowerCase()}|${normalizeBrowserName(s.browser).toLowerCase()}|${(s.deviceInfo || "").trim().toLowerCase()}`;
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  avatar: string;
  provider?: "password" | "google";
  isVerified: boolean;
  createdAt: number;
  updatedAt: number;
  lastLogin: number;
  resetToken?: string;
  resetTokenExpiry?: number;
  verificationToken?: string;
  verificationTokenExpiry?: number;
  phoneNumber?: string;
  favorites?: string[];
  favoriteTracks?: any[];
  queue?: any[];
  history?: any[];
  followedArtists?: string[];
  playlists?: any[];
  sessions?: SessionRecord[];
}

class UserDb {
  private users: Record<string, UserRecord> = {};

  constructor() {
    this.init();
  }

  private init() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (fs.existsSync(USERS_FILE)) {
      try {
        const raw = fs.readFileSync(USERS_FILE, "utf-8");
        this.users = JSON.parse(raw);
        console.log(`[User DB] Loaded ${Object.keys(this.users).length} user profiles.`);
      } catch (e) {
        console.error("[User DB] Error loading user database, resetting:", e);
        this.users = {};
      }
    } else {
      this.save();
    }
  }

  private asyncSaveTimer: NodeJS.Timeout | null = null;

  private save() {
    if (this.asyncSaveTimer) {
      clearTimeout(this.asyncSaveTimer);
      this.asyncSaveTimer = null;
    }
    try {
      fs.writeFileSync(USERS_FILE, JSON.stringify(this.users, null, 2), "utf-8");
    } catch (e) {
      console.error("[User DB] Error saving user database:", e);
    }
  }

  private saveAsync() {
    if (this.asyncSaveTimer) clearTimeout(this.asyncSaveTimer);
    this.asyncSaveTimer = setTimeout(() => {
      this.asyncSaveTimer = null;
      fs.promises.writeFile(USERS_FILE, JSON.stringify(this.users, null, 2), "utf-8").catch((e) => {
        console.error("[User DB] Error saving user database:", e);
      });
    }, 400);
  }

  public findByEmail(email: string): UserRecord | null {
    const cleanEmail = email.trim().toLowerCase();
    for (const id in this.users) {
      if (this.users[id].email.toLowerCase() === cleanEmail) {
        return this.users[id];
      }
    }
    return null;
  }

  public findById(id: string): UserRecord | null {
    return this.users[id] || null;
  }

  public getAllUsers(): UserRecord[] {
    return Object.values(this.users);
  }

  public findByResetToken(token: string): UserRecord | null {
    for (const id in this.users) {
      const u = this.users[id];
      if (u.resetToken === token && u.resetTokenExpiry && u.resetTokenExpiry > Date.now()) {
        return u;
      }
    }
    return null;
  }

  public findByVerificationToken(token: string): UserRecord | null {
    for (const id in this.users) {
      const u = this.users[id];
      if (u.verificationToken === token && u.verificationTokenExpiry && u.verificationTokenExpiry > Date.now()) {
        return u;
      }
    }
    return null;
  }

  public create(name: string, email: string, passwordHash: string): UserRecord {
    const cleanEmail = email.trim().toLowerCase();
    const id = crypto.randomUUID();
    const now = Date.now();
    const user: UserRecord = {
      id,
      name,
      email: cleanEmail,
      passwordHash,
      avatar: `https://api.dicebear.com/9.x/micah/svg?seed=${encodeURIComponent(name)}&backgroundColor=transparent&baseColor=f9a8d4,fcd34d,86efac,93c5fd&mouth=smile,laughing`,
      isVerified: false,
      createdAt: now,
      updatedAt: now,
      lastLogin: now,
      favorites: [],
      history: [],
      followedArtists: [],
      sessions: []
    };
    this.users[id] = user;
    this.save();
    return user;
  }

  public update(id: string, updates: Partial<UserRecord>): UserRecord | null {
    if (!this.users[id]) return null;
    this.users[id] = {
      ...this.users[id],
      ...updates,
      updatedAt: Date.now()
    };
    this.save();
    return this.users[id];
  }

  // --- Session Management ---

  private pruneAndDedupeSessions(sessions: SessionRecord[], keepSessionId?: string): { next: SessionRecord[]; removed: number } {
    const now = Date.now();
    const initialCount = sessions.length;

    // 1. Sort newest first (always prioritize keepSessionId when comparing duplicates)
    const sorted = [...sessions].sort((a, b) => {
      if (keepSessionId) {
        if (a.sessionId === keepSessionId) return -1;
        if (b.sessionId === keepSessionId) return 1;
      }
      return (b.lastActive || b.loginTime || 0) - (a.lastActive || a.loginTime || 0);
    });

    // 2. Drop expired sessions (> 30d) and keep only the newest entry per device fingerprint
    const seen = new Set<string>();
    const kept: SessionRecord[] = [];
    for (const s of sorted) {
      const isCurrent = Boolean(keepSessionId && s.sessionId === keepSessionId);
      const lastSeen = s.lastActive || s.loginTime || 0;
      if (!isCurrent && now - lastSeen > MAX_SESSION_AGE_MS) {
        continue;
      }
      const fp = getDeviceFingerprint(s);
      if (!isCurrent && seen.has(fp)) {
        continue;
      }
      seen.add(fp);
      kept.push({ ...s, browser: normalizeBrowserName(s.browser) });
    }

    // 3. Cap total active sessions per account
    const capped = kept.slice(0, MAX_SESSIONS_PER_USER);
    return { next: capped, removed: Math.max(0, initialCount - capped.length) };
  }

  public addSession(userId: string, session: SessionRecord): void {
    const user = this.users[userId];
    if (!user) return;
    if (!user.sessions) user.sessions = [];

    const normalized: SessionRecord = {
      ...session,
      browser: normalizeBrowserName(session.browser),
    };
    const fp = getDeviceFingerprint(normalized);
    // Preserve custom device label if user is re-logging in on the same device
    const existingSame = user.sessions.find((s) => getDeviceFingerprint(s) === fp && s.label);
    if (existingSame?.label && !normalized.label) {
      normalized.label = existingSame.label;
    }

    user.sessions.unshift(normalized);
    const { next } = this.pruneAndDedupeSessions(user.sessions, normalized.sessionId);
    user.sessions = next;
    this.save();
  }

  public removeSession(userId: string, sessionId: string): boolean {
    const user = this.users[userId];
    if (!user || !user.sessions) return false;
    const before = user.sessions.length;
    user.sessions = user.sessions.filter(s => s.sessionId !== sessionId);
    if (user.sessions.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  public renameSession(userId: string, sessionId: string, rawLabel: string): SessionRecord | null {
    const user = this.users[userId];
    if (!user || !user.sessions) return null;
    const session = user.sessions.find(s => s.sessionId === sessionId);
    if (!session) return null;
    const cleaned = String(rawLabel || "").trim().slice(0, 40);
    if (cleaned) {
      session.label = cleaned;
    } else {
      delete session.label;
    }
    this.save();
    return session;
  }

  public cleanupSessions(userId: string, keepSessionId?: string): { removedCount: number; sessions: SessionRecord[] } {
    const user = this.users[userId];
    if (!user || !user.sessions) return { removedCount: 0, sessions: [] };
    const { next, removed } = this.pruneAndDedupeSessions(user.sessions, keepSessionId);
    user.sessions = next;
    if (removed > 0) this.save();
    return { removedCount: removed, sessions: next };
  }

  public clearSessions(userId: string, exceptSessionId?: string): number {
    const user = this.users[userId];
    if (!user) return 0;
    const before = (user.sessions || []).length;
    if (exceptSessionId && user.sessions) {
      user.sessions = user.sessions.filter(s => s.sessionId === exceptSessionId);
    } else {
      user.sessions = [];
    }
    this.save();
    return Math.max(0, before - user.sessions.length);
  }

  public getSessions(userId: string, currentSessionId?: string): SessionRecord[] {
    const user = this.users[userId];
    if (!user || !user.sessions) return [];
    const now = Date.now();
    // Auto-drop expired (> 30 days) on read; keep duplicates visible until user clicks Clean Up or logs in again
    const active = user.sessions.filter((s) => {
      if (currentSessionId && s.sessionId === currentSessionId) return true;
      return now - (s.lastActive || s.loginTime || 0) <= MAX_SESSION_AGE_MS;
    });
    if (active.length !== user.sessions.length) {
      user.sessions = active;
      this.saveAsync();
    }
    return [...active].sort((a, b) => {
      if (currentSessionId) {
        if (a.sessionId === currentSessionId) return -1;
        if (b.sessionId === currentSessionId) return 1;
      }
      return (b.lastActive || b.loginTime || 0) - (a.lastActive || a.loginTime || 0);
    });
  }

  public updateSessionActivity(userId: string, sessionId: string): void {
    const user = this.users[userId];
    if (user && user.sessions) {
      const session = user.sessions.find(s => s.sessionId === sessionId);
      if (session) {
        const now = Date.now();
        // Throttle disk writes to once every 5 minutes instead of every API request
        if (now - (session.lastActive || 0) >= ACTIVITY_PERSIST_INTERVAL_MS) {
          session.lastActive = now;
          this.saveAsync();
        }
      }
    }
  }

  public isValidSession(userId: string, sessionId: string): boolean {
    const user = this.users[userId];
    if (!user || !user.sessions) return false;
    return user.sessions.some(s => s.sessionId === sessionId);
  }

  public deleteUser(userId: string): boolean {
    if (!this.users[userId]) return false;
    delete this.users[userId];
    this.save();
    return true;
  }
}

export const userDb = new UserDb();
