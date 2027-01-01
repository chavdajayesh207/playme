import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

const BACKUP_COLLECTION = 'playme_backups';
const LOCAL_KEY_PREFIX = 'playme_backup_v1_';
const LAST_BACKUP_KEY = 'playme_last_backup_at';

function emailToDocId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, '_');
}

function safeTrim<T>(arr: T[] | undefined, max: number): T[] {
  return Array.isArray(arr) ? arr.slice(0, max) : [];
}

function trimSocialBackup(raw: any) {
  if (!raw || typeof raw !== 'object') return null;
  const friends = safeTrim(raw.friends, 200);
  const chats = safeTrim(raw.chats, 40);
  const messagesByChat: Record<string, any[]> = {};
  if (raw.messagesByChat && typeof raw.messagesByChat === 'object') {
    for (const c of chats) {
      const cid = (c as any)?.id;
      if (cid && Array.isArray(raw.messagesByChat[cid])) {
        messagesByChat[cid] = raw.messagesByChat[cid].slice(-40);
      }
    }
  }
  return { friends, chats, messagesByChat };
}

export async function runFullCloudBackup(email: string, token: string): Promise<string | null> {
  if (!email || !token) return null;
  const docId = emailToDocId(email);
  const nowIso = new Date().toISOString();

  try {
    const [musicRes, socialRes] = await Promise.all([
      fetch('/api/user/sync', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
      fetch('/api/social/backup', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
    ]);

    const musicRaw = musicRes?.ok ? await musicRes.json().catch(() => null) : null;
    const socialRaw = socialRes?.ok ? await socialRes.json().catch(() => null) : null;

    if (!musicRaw && !socialRaw) return null;

    const music = musicRaw
      ? {
          favorites: safeTrim(musicRaw.favorites, 300),
          favoriteTracks: safeTrim(musicRaw.favoriteTracks, 80),
          queue: safeTrim(musicRaw.queue, 40),
          followedArtists: safeTrim(musicRaw.followedArtists, 150),
          playlists: safeTrim(musicRaw.playlists, 50),
        }
      : null;

    const social = trimSocialBackup(socialRaw);

    const hasAnything =
      (music && (music.favorites.length > 0 || music.playlists.length > 0 || music.followedArtists.length > 0)) ||
      (social && (social.friends.length > 0 || social.chats.length > 0));

    // Don't overwrite a populated backup with a totally empty wipe after a server restart
    if (!hasAnything) return null;

    const payload = {
      version: 1,
      email: email.trim().toLowerCase(),
      updatedAt: nowIso,
      music,
      social,
    };

    try {
      localStorage.setItem(LOCAL_KEY_PREFIX + docId, JSON.stringify(payload));
      localStorage.setItem(LAST_BACKUP_KEY, nowIso);
    } catch {
      // ignore quota errors
    }

    try {
      await setDoc(doc(db, BACKUP_COLLECTION, docId), payload, { merge: true });
    } catch (fbErr) {
      console.warn('[CloudBackup] Firestore save skipped:', fbErr);
    }

    return nowIso;
  } catch (err) {
    console.warn('[CloudBackup] Backup error:', err);
    return null;
  }
}

export async function runFullCloudRestore(
  email: string,
  token: string,
  onlyIfEmpty = false
): Promise<{ restored: boolean; friends: number; chats: number; messages: number; playlists: number }> {
  const empty = { restored: false, friends: 0, chats: 0, messages: 0, playlists: 0 };
  if (!email || !token) return empty;
  const docId = emailToDocId(email);

  try {
    if (onlyIfEmpty) {
      const [musicRes, socialRes] = await Promise.all([
        fetch('/api/user/sync', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
        fetch('/api/social/backup', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
      ]);
      const curMusic = musicRes?.ok ? await musicRes.json().catch(() => null) : null;
      const curSocial = socialRes?.ok ? await socialRes.json().catch(() => null) : null;
      const hasServerData =
        (curMusic && ((curMusic.favorites?.length || 0) > 0 || (curMusic.playlists?.length || 0) > 0)) ||
        (curSocial && ((curSocial.friends?.length || 0) > 0 || (curSocial.chats?.length || 0) > 0));
      if (hasServerData) return empty;
    }

    let backup: any = null;
    try {
      const snap = await getDoc(doc(db, BACKUP_COLLECTION, docId));
      if (snap.exists()) {
        backup = snap.data();
      }
    } catch (fbErr) {
      console.warn('[CloudBackup] Firestore read failed, trying local snapshot:', fbErr);
    }

    if (!backup) {
      try {
        const raw = localStorage.getItem(LOCAL_KEY_PREFIX + docId);
        if (raw) backup = JSON.parse(raw);
      } catch {
        // ignore parse errors
      }
    }

    if (!backup) return empty;

    let friends = 0;
    let chats = 0;
    let messages = 0;
    let playlists = 0;

    if (backup.music && typeof backup.music === 'object') {
      const res = await fetch('/api/user/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(backup.music),
      }).catch(() => null);
      if (res?.ok) {
        playlists = Array.isArray(backup.music.playlists) ? backup.music.playlists.length : 0;
      }
    }

    if (backup.social && typeof backup.social === 'object') {
      const res = await fetch('/api/social/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(backup.social),
      }).catch(() => null);
      if (res?.ok) {
        const stats = await res.json().catch(() => ({}));
        friends = stats.restoredFriends || 0;
        chats = stats.restoredChats || 0;
        messages = stats.restoredMessages || 0;
      }
    }

    return {
      restored: friends > 0 || chats > 0 || messages > 0 || playlists > 0,
      friends,
      chats,
      messages,
      playlists,
    };
  } catch (err) {
    console.warn('[CloudBackup] Restore error:', err);
    return empty;
  }
}

export function getLastBackupTimestamp(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}
