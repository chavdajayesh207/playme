/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, User, LogOut, Edit2, Save, AlertCircle, Camera, Loader2, AtSign, FileText,
  CheckCircle2, Shield, Settings, Play, Heart, Crown, Headphones, Music, Star,
  Disc, ChevronRight, BadgeCheck, ListMusic
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { useAudioPlayer } from './AudioPlayerContext';
import { useSocial } from './social/SocialContext';
import { Logo } from './Logo';
import { SettingsModal } from './SettingsModal';
import { LegalModal } from './LegalModal';
import { CustomPlaylist } from '../types';
import {
  isLabelChannel,
  cleanArtistName,
  extractCoreSongTitle,
  extractArtistHintFromTitle,
} from '../lib/trackDedupe';

interface UserProfilePortalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FALLBACK_ART =
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=300&q=80';

export const UserProfilePortal: React.FC<UserProfilePortalProps> = ({ isOpen, onClose }) => {
  const { user, logout, updateUserProfile, isSubscribed, setShowPremiumModal } = useAuth();
  const {
    allTracks,
    favoriteIds,
    favoriteTracks,
    playlists,
    playTrack,
    toggleFavorite,
  } = useAudioPlayer();
  const { me: socialMe, updateMyProfile, uploadMyAvatar } = useSocial();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [username, setUsername] = useState(socialMe?.username || '');
  const [bio, setBio] = useState(socialMe?.bio || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [showLegalDocument, setShowLegalDocument] = useState<'terms' | 'privacy' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDisplayName(socialMe?.displayName || user?.displayName || '');
    setUsername(socialMe?.username || '');
    setBio(socialMe?.bio || '');
    setPhoneNumber(socialMe?.phoneNumber || user?.phoneNumber || '');
    setError(null);
  }, [
    isOpen,
    socialMe?.displayName,
    socialMe?.username,
    socialMe?.bio,
    socialMe?.phoneNumber,
    user?.displayName,
    user?.phoneNumber,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSettingsOpen && !showLegalDocument) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSettingsOpen, showLegalDocument, onClose]);

  const resolvedFavorites = useMemo(
    () => (favoriteTracks.length > 0 ? favoriteTracks : allTracks.filter((t) => favoriteIds.includes(t.id))),
    [favoriteTracks, allTracks, favoriteIds]
  );

  // Build real top artists, filtering out record labels / YouTube uploader channels
  const topArtists = useMemo(() => {
    const sourceTracks = resolvedFavorites.length > 0 ? resolvedFavorites : allTracks;
    const artistCounts: Record<string, { name: string; image: string; count: number }> = {};

    sourceTracks.forEach((t) => {
      let candidate = cleanArtistName(t.artist || '');
      if (!candidate || isLabelChannel(candidate) || /dark\s*&\s*bright|lyrics?|topic|records|official|music\s*hub|tunes/i.test(candidate)) {
        const hinted = extractArtistHintFromTitle(t.title || '');
        candidate = cleanArtistName(hinted);
      }
      if (!candidate || isLabelChannel(candidate) || /dark\s*&\s*bright|lyrics?|official|music\s*hub|tunes/i.test(candidate)) {
        return;
      }
      const key = candidate.toLowerCase();
      if (!artistCounts[key]) {
        artistCounts[key] = {
          name: candidate,
          image: t.coverUrl || FALLBACK_ART,
          count: 0,
        };
      }
      artistCounts[key].count += 1;
    });

    return Object.values(artistCounts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [resolvedFavorites, allTracks]);

  const getPlaylistCover = (pl: CustomPlaylist): string => {
    if (pl.coverUrl) return pl.coverUrl;
    const embeddedCover = (pl.tracks || []).find((t) => t?.coverUrl)?.coverUrl;
    if (embeddedCover) return embeddedCover;
    for (const id of pl.trackIds || []) {
      const match =
        resolvedFavorites.find((t) => t.id === id) ||
        allTracks.find((t) => t.id === id);
      if (match?.coverUrl) return match.coverUrl;
    }
    return '';
  };

  if (!isOpen || !user) return null;

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please pick a JPG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be 5 MB or smaller.');
      return;
    }
    setError(null);
    setSuccess(null);
    setUploadingAvatar(true);
    try {
      await uploadMyAvatar(file);
      setSuccess('Profile photo updated!');
      setTimeout(() => setSuccess(null), 2500);
    } catch (err: any) {
      setError(err?.message || 'Failed to upload profile photo.');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Display name cannot be empty.');
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const cleanName = displayName.trim();
      const cleanPhone = phoneNumber.trim();
      await Promise.all([
        updateUserProfile({
          displayName: cleanName,
          phoneNumber: cleanPhone || undefined,
        }),
        updateMyProfile({
          displayName: cleanName,
          username: username.trim().replace(/^@+/, ''),
          bio: bio.trim(),
          phoneNumber: cleanPhone,
        }).catch(() => {
          /* keep auth update even if social profile unavailable */
        }),
      ]);
      setSuccess('Profile updated successfully!');
      setIsEditing(false);
      setTimeout(() => setSuccess(null), 3000);
    } catch (err: any) {
      setError(err?.message || 'Failed to update profile.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      onClose();
    } catch (err) {
      console.error('Logout failed:', err);
      setError('Failed to logout. Please try again.');
    }
  };

  const openPlaylist = (playlistId: string) => {
    try {
      sessionStorage.setItem('playme_open_playlist_id', playlistId);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(
      new CustomEvent('playme-navigate', {
        detail: { tab: 'favorites', librarySubTab: 'playlists', playlistId },
      })
    );
    onClose();
  };

  const openArtistDrawer = (artistName: string) => {
    if (!artistName) return;
    window.dispatchEvent(
      new CustomEvent('playme-open-artist-drawer', {
        detail: { artistName },
      })
    );
    onClose();
  };

  const navigateTab = (detail: Record<string, string>) => {
    window.dispatchEvent(new CustomEvent('playme-navigate', { detail }));
    onClose();
  };

  const avatarSrc = socialMe?.avatarUrl || user.photoURL || '';
  const shownName = socialMe?.displayName || user.displayName || 'Guest';

  const stats = [
    {
      icon: Headphones,
      label: 'All Platform Tracks',
      value: allTracks.length.toString(),
      color: 'text-purple-400',
      bg: 'bg-purple-500/10',
      onClick: () => navigateTab({ tab: 'genres', subtab: 'local' }),
    },
    {
      icon: Heart,
      label: 'Saved Favorites',
      value: resolvedFavorites.length.toString(),
      color: 'text-pink-400',
      bg: 'bg-pink-500/10',
      onClick: () => navigateTab({ tab: 'favorites', librarySubTab: 'favorites' }),
    },
    {
      icon: ListMusic,
      label: 'My Playlists',
      value: playlists.length.toString(),
      color: 'text-blue-400',
      bg: 'bg-blue-500/10',
      onClick: () => navigateTab({ tab: 'favorites', librarySubTab: 'playlists' }),
    },
    {
      icon: Star,
      label: 'Top Artists',
      value: topArtists.length.toString(),
      color: 'text-yellow-400',
      bg: 'bg-yellow-500/10',
      onClick: () => {
        document
          .getElementById('portal-top-artists-section')
          ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      },
    },
  ];

  return (
    <>
    <div
      id="user-profile-overlay"
      onClick={onClose}
      className="fixed inset-0 bg-black/92 backdrop-blur-md z-[100] flex items-center justify-center p-0 sm:p-4 md:p-6 overflow-hidden font-sans"
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.96, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 24 }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        id="user-profile-content"
        className="relative bg-[#001416]/94 backdrop-blur-lg w-full max-w-[1440px] h-full sm:max-h-[92dvh] sm:rounded-[32px] overflow-hidden flex flex-col shadow-[0_0_100px_rgba(0,0,0,1)] border border-white/10"
      >
        {/* Dynamic Glowing Background Blobs */}
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[50%] bg-[#00f2ff]/10 hidden md:block blur-[120px] rounded-full pointer-events-none" />
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-pink-500/5 hidden md:block blur-[120px] rounded-full pointer-events-none" />

        {/* --- SOLID STICKY HEADER BAR --- */}
        <header className="relative z-30 shrink-0 h-14 px-5 md:px-8 flex items-center justify-between border-b border-white/5 bg-[#001416]/90 backdrop-blur-xl">
          <Logo className="h-6 md:h-7 w-auto text-white opacity-80" withText={true} />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="w-9 h-9 flex items-center justify-center bg-white/5 hover:bg-white/10 rounded-full text-white transition-all hover:scale-105 active:scale-95 cursor-pointer"
              title="Settings"
            >
              <Settings size={18} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center bg-white/5 hover:bg-white/10 rounded-full text-white transition-all hover:scale-105 active:scale-95 cursor-pointer"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* --- SCROLLABLE BODY --- */}
        <div className="flex-1 overflow-y-auto custom-scrollbar relative z-10">
          {/* --- COMPACT HERO + INLINE ACTIONS --- */}
          <section className="px-5 md:px-8 py-5 md:py-6 border-b border-white/5 bg-gradient-to-b from-[#00f2ff]/5 to-transparent">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
              {/* Avatar + Identity */}
              <div className="flex items-center gap-4 md:gap-6 min-w-0">
                <div className="relative group shrink-0">
                  <div className="absolute -inset-2 bg-gradient-to-tr from-[#00f2ff] via-blue-500 to-purple-600 rounded-full animate-[spin_4s_linear_infinite] opacity-80 blur-[4px]" />
                  <div className="absolute -inset-1 bg-gradient-to-tr from-[#00f2ff] via-blue-500 to-purple-600 rounded-full" />
                  <div className="absolute -inset-1 bg-gradient-to-tr from-[#00f2ff] via-blue-500 to-purple-600 rounded-full blur-xl opacity-50 group-hover:opacity-100 transition-opacity duration-500" />
                  <div className="relative w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-full bg-[#121212] border-[4px] border-[#080808] flex items-center justify-center overflow-hidden z-10 shadow-2xl transition-transform duration-500 group-hover:scale-[0.98]">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleAvatarChange(e)}
                      className="hidden"
                    />
                    {avatarSrc ? (
                      <img src={avatarSrc} alt={shownName} className="w-full h-full object-cover" />
                    ) : (
                      <User size={44} className="text-white/20" />
                    )}
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => fileInputRef.current?.click()}
                      className={`absolute inset-0 bg-black/60 flex flex-col items-center justify-center transition-all duration-300 cursor-pointer ${
                        uploadingAvatar ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                      title="Upload profile photo"
                    >
                      {uploadingAvatar ? (
                        <Loader2 size={20} className="text-white animate-spin" />
                      ) : (
                        <>
                          <Camera size={20} className="text-white mb-0.5" />
                          <span className="text-[9px] font-bold text-white tracking-wider uppercase">
                            Change DP
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <BadgeCheck className="text-blue-400 shrink-0" size={18} />
                    <span className="text-xs font-bold text-white uppercase tracking-widest bg-white/10 px-2.5 py-0.5 rounded-full shrink-0">
                      PlayMe User
                    </span>
                  </div>
                  <h1
                    className="text-2xl sm:text-4xl md:text-5xl font-headline font-black text-transparent bg-clip-text bg-gradient-to-r from-white via-white to-[#00f2ff]/70 tracking-tighter leading-tight drop-shadow-lg truncate"
                    title={shownName}
                  >
                    {shownName}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-medium text-white/50 mt-1">
                    {socialMe?.username && (
                      <span className="font-mono text-xs text-[#00f2ff]/80">@{socialMe.username}</span>
                    )}
                    <span className="flex items-center gap-1">
                      <Crown size={15} className={isSubscribed ? 'text-yellow-500' : 'text-gray-500'} />
                      {isSubscribed ? 'Premium' : 'Free Plan'}
                    </span>
                    <span>•</span>
                    <span>Joined {new Date(user.createdAt).getFullYear() || '2026'}</span>
                  </div>
                  {socialMe?.bio && (
                    <p className="text-xs text-white/55 mt-1 line-clamp-1 max-w-lg">{socialMe.bio}</p>
                  )}
                </div>
              </div>

              {/* Inline Actions */}
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (resolvedFavorites.length > 0) {
                      playTrack(resolvedFavorites[0], resolvedFavorites);
                      onClose();
                    }
                  }}
                  disabled={resolvedFavorites.length === 0}
                  className={`w-12 h-12 rounded-full flex items-center justify-center text-[#002022] transition-all cursor-pointer ${
                    resolvedFavorites.length > 0
                      ? 'bg-[#00f2ff] hover:scale-105 active:scale-95 shadow-[0_0_30px_rgba(0,242,255,0.4)]'
                      : 'bg-white/10 opacity-50 cursor-not-allowed'
                  }`}
                  title="Play Favorites"
                >
                  <Play size={20} className="ml-0.5 fill-[#002022]" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing((v) => !v)}
                  className="px-6 py-2.5 rounded-full border border-white/20 text-white font-bold text-sm hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {isEditing ? 'Cancel Editing' : 'Edit Profile'}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 px-4 py-2 rounded-full transition-colors text-sm font-bold tracking-wider uppercase cursor-pointer"
                >
                  <LogOut size={16} />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </section>

          {/* --- MAIN CONTENT --- */}
          <div className="px-5 md:px-8 py-5 md:py-6 space-y-6">
            {/* Alerts */}
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <div className="bg-red-500/10 border border-red-500/25 text-red-200 rounded-2xl px-4 py-3 flex gap-2.5 items-center text-xs font-semibold">
                    <AlertCircle size={16} className="text-red-400 shrink-0" />
                    <p>{error}</p>
                  </div>
                </motion.div>
              )}
              {success && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <div className="bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 rounded-2xl px-4 py-3 flex gap-2.5 items-center text-xs font-semibold">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <p>{success}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Edit Profile Form */}
            {isEditing && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white/[0.03] border border-white/10 p-5 md:p-6 rounded-2xl shadow-xl backdrop-blur-xl"
              >
                <h2 className="text-base font-bold text-white mb-4 flex items-center gap-2">
                  <Edit2 size={16} className="text-[#00f2ff]" />
                  <span>Edit Your Details</span>
                </h2>
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div>
                      <label className="text-[10px] font-bold text-white/50 mb-1.5 block uppercase tracking-widest">
                        Display Name
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full bg-black/45 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#00f2ff]/60"
                        placeholder="Your display name"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-white/50 mb-1.5 flex items-center gap-1 uppercase tracking-widest">
                        <AtSign size={11} /> Username
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={username}
                        onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                        className="w-full bg-black/45 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#00f2ff]/60"
                        placeholder="username"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-white/50 mb-1.5 block uppercase tracking-widest">
                        Phone (Optional)
                      </label>
                      <input
                        type="tel"
                        maxLength={30}
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        className="w-full bg-black/45 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#00f2ff]/60"
                        placeholder="+91 98765 43210"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-white/50 mb-1.5 flex items-center gap-1 uppercase tracking-widest">
                        <FileText size={11} /> Bio
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        className="w-full bg-black/45 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#00f2ff]/60"
                        placeholder="Listening to late-night beats..."
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={loading || uploadingAvatar}
                      className="px-5 py-2.5 rounded-xl bg-white text-black font-bold text-xs hover:brightness-95 transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Save size={14} /> {loading ? 'Saving...' : 'Save Changes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingAvatar}
                      className="px-4 py-2.5 rounded-xl bg-white/[0.06] border border-white/12 text-white font-semibold text-xs hover:bg-white/10 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera size={14} /> {uploadingAvatar ? 'Uploading...' : 'Upload Photo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="px-4 py-2.5 rounded-xl border border-white/15 text-white/80 hover:text-white font-semibold text-xs hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </motion.div>
            )}

            {/* --- COMPACT HORIZONTAL STATS STRIP --- */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
              {stats.map((stat, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={stat.onClick}
                  className="flex items-center gap-3.5 p-3.5 md:p-4 rounded-3xl bg-[#1c1b1c]/40 border border-white/5 hover:bg-[#1c1b1c]/60 hover:border-[#00f2ff]/20 hover:shadow-[0_0_25px_rgba(0,242,255,0.08)] hover:-translate-y-0.5 transition-all duration-300 group cursor-pointer text-left backdrop-blur-md relative overflow-hidden"
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-white/[0.02] to-transparent pointer-events-none" />
                  <div
                    className={`w-10 h-10 md:w-11 md:h-11 rounded-full ${stat.bg} flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform relative z-10`}
                  >
                    <stat.icon size={20} className={stat.color} />
                  </div>
                  <div className="min-w-0 relative z-10">
                    <div className="text-2xl font-headline font-bold text-white leading-none">
                      {stat.value}
                    </div>
                    <div className="text-[11px] font-sans text-[#b9cacb]/60 truncate mt-1">{stat.label}</div>
                  </div>
                </button>
              ))}
            </div>

            {/* --- BALANCED 2-COLUMN MIDDLE GRID --- */}
            <div className="grid lg:grid-cols-3 gap-5 md:gap-6 items-stretch">
              {/* LEFT (2/3): Your Favorite Tracks (2-col compact grid) */}
              <div className="lg:col-span-2 flex flex-col">
                <div className="flex items-center justify-between mb-3.5">
                  <h2 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2">
                    <Star size={20} className="text-yellow-400" />
                    <span>Your Favorite Tracks</span>
                  </h2>
                  {resolvedFavorites.length > 0 && (
                    <button
                      type="button"
                      onClick={() => navigateTab({ tab: 'favorites', librarySubTab: 'favorites' })}
                      className="text-sm font-bold text-white/50 hover:text-white uppercase tracking-wider cursor-pointer transition-colors"
                    >
                      See All ({resolvedFavorites.length})
                    </button>
                  )}
                </div>

                {resolvedFavorites.length > 0 ? (
                  <div className="grid sm:grid-cols-2 gap-2.5 flex-1 content-start">
                    {resolvedFavorites.slice(0, 6).map((track, i) => {
                      const cleanTitle = extractCoreSongTitle(track.title || '', track.artist) || track.title;
                      return (
                        <div
                          key={track.id}
                          onClick={() => {
                            playTrack(track, resolvedFavorites);
                            onClose();
                          }}
                          className="flex items-center gap-3 p-2.5 rounded-2xl cursor-pointer transition-all duration-300 border border-white/5 bg-[#1c1b1c]/40 hover:border-white/15 hover:bg-[#1c1b1c]/60 group min-w-0"
                        >
                          <div className="w-4 text-center text-[10px] text-white/30 font-bold shrink-0 group-hover:hidden">
                            {i + 1}
                          </div>
                          <div className="w-4 hidden group-hover:flex justify-center shrink-0">
                            <Play size={11} className="text-[#00f2ff] fill-[#00f2ff]" />
                          </div>

                          <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-white/10">
                            <img
                              src={track.coverUrl || FALLBACK_ART}
                              alt={cleanTitle}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              referrerPolicy="no-referrer"
                            />
                          </div>

                          <div className="flex-1 min-w-0">
                            <h4 className="font-semibold text-[13px] leading-snug text-white truncate group-hover:text-[#00f2ff] transition-colors">
                              {cleanTitle}
                            </h4>
                            <p className="text-[11px] text-[#b9cacb]/60 truncate mt-0.5">
                              {cleanArtistName(track.artist) || track.artist || 'Unknown Artist'}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(track.id, track);
                            }}
                            className="p-1.5 rounded-full text-[#b9cacb]/60 hover:text-pink-400 transition-colors cursor-pointer shrink-0 opacity-0 group-hover:opacity-100"
                            title="Remove from favorites"
                          >
                            <Heart size={16} className="fill-pink-500 text-pink-500" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-6 text-center flex-1 flex flex-col items-center justify-center">
                    <Heart size={32} className="text-white/15 mb-2" />
                    <p className="text-white/45 text-xs">
                      You haven't favorited any tracks yet. Go discover some music!
                    </p>
                  </div>
                )}
              </div>

              {/* RIGHT (1/3): Active Plan + Account & Security */}
              <div className="flex flex-col gap-3.5 justify-between">
                {/* Plan Card */}
                <div className="relative bg-gradient-to-br from-[#00f2ff]/20 via-[#002022] to-black p-1 rounded-[28px] overflow-hidden group shadow-[0_0_40px_rgba(0,242,255,0.05)]">
                  <div className="absolute inset-0 bg-gradient-to-r from-[#00f2ff] via-blue-500 to-transparent opacity-20 group-hover:opacity-40 blur-xl transition-opacity duration-500" />
                  <div className="relative bg-[#030303]/85 backdrop-blur-md rounded-[24px] p-5 border border-white/10">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <span className="bg-white text-black text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full inline-block mb-2.5">
                          Active Plan
                        </span>
                        <h3 className="text-2xl md:text-3xl font-headline font-black text-white leading-none">
                          {isSubscribed ? 'Premium' : 'Free Tier'}
                        </h3>
                      </div>
                      <Crown
                        size={28}
                        className={
                          isSubscribed
                            ? 'text-yellow-400 drop-shadow-[0_0_15px_rgba(250,204,21,0.5)]'
                            : 'text-gray-500'
                        }
                      />
                    </div>

                    <div className="space-y-2.5 mb-5 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-white/60 font-medium">Audio Quality</span>
                        <span className="text-white font-bold bg-white/10 px-2 py-0.5 rounded-md text-xs">
                          {isSubscribed ? 'Lossless Hi-Res' : 'Standard'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-white/60 font-medium">Downloads</span>
                        <span className="text-white font-bold bg-white/10 px-2 py-0.5 rounded-md text-xs">
                          {isSubscribed ? 'Unlimited' : 'None'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isSubscribed) {
                          onClose();
                          setShowPremiumModal(true);
                        }
                      }}
                      className="w-full py-3 rounded-xl bg-[#00f2ff] hover:bg-[#00f2ff]/80 text-[#002022] font-bold text-sm tracking-wide transition-all shadow-[0_0_20px_rgba(0,242,255,0.3)] cursor-pointer active:scale-95"
                    >
                      {isSubscribed ? 'Manage Subscription' : 'Upgrade to Premium'}
                    </button>
                  </div>
                </div>

                {/* Account & Security Shortcut */}
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="w-full bg-white/[0.03] border border-white/5 rounded-2xl p-4 flex items-center justify-between group hover:bg-white/[0.05] hover:border-white/20 transition-all cursor-pointer text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center shrink-0">
                      <Shield size={19} className="text-emerald-400 group-hover:scale-110 transition-transform" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-white font-bold text-base truncate">Account & Security</h3>
                      <p className="text-white/50 text-xs truncate">
                        Manage your email, password, and active sessions
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    size={18}
                    className="text-white/30 group-hover:text-white transition-colors shrink-0 ml-2"
                  />
                </button>
              </div>
            </div>

            {/* --- FULL-WIDTH YOUR PLAYLISTS GRID --- */}
            <section>
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2">
                  <Music size={20} className="text-pink-400" />
                  <span>Your Playlists</span>
                </h2>
                {playlists.length > 0 && (
                  <button
                    type="button"
                    onClick={() => navigateTab({ tab: 'favorites', librarySubTab: 'playlists' })}
                    className="text-sm font-bold text-white/50 hover:text-white uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Manage All ({playlists.length})
                  </button>
                )}
              </div>

              {playlists.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {playlists.map((playlist) => {
                    const cover = getPlaylistCover(playlist);
                    const count = Math.max(
                      playlist.trackIds?.length || 0,
                      playlist.tracks?.length || 0
                    );
                    return (
                      <button
                        key={playlist.id}
                        type="button"
                        onClick={() => openPlaylist(playlist.id)}
                        className="group text-left cursor-pointer flex flex-col"
                      >
                        <div className="aspect-square w-full rounded-2xl bg-gradient-to-br from-[#00f2ff]/20 to-[#002022] border border-white/5 overflow-hidden relative shadow-xl mb-3 group-hover:-translate-y-1.5 group-hover:border-[#00f2ff]/30 transition-all duration-300 flex items-center justify-center">
                          {cover ? (
                            <img
                              src={cover}
                              alt={playlist.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <>
                              <div className="absolute inset-0 opacity-10 bg-[radial-gradient(circle_at_center,_white_1px,_transparent_1px)] [background-size:16px_16px]" />
                              <ListMusic size={34} className="text-[#00f2ff]/50 relative z-10" />
                            </>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#030303]/90 via-black/20 to-transparent" />
                          <span className="absolute bottom-3 left-3 text-[#b9cacb]/80 text-[11px] font-bold tracking-widest uppercase">
                            {count} {count === 1 ? 'Song' : 'Songs'}
                          </span>
                          <div className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-[#00f2ff] text-[#002022] flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all shadow-[0_0_20px_rgba(0,242,255,0.4)]">
                            <Play size={13} className="fill-[#002022] ml-0.5" />
                          </div>
                        </div>
                        <h4 className="text-white font-bold text-base truncate group-hover:text-[#00f2ff] transition-colors">
                          {playlist.name}
                        </h4>
                        <p className="text-white/40 text-xs font-medium truncate">
                          Created {new Date(playlist.createdAt).toLocaleDateString()}
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-6 text-center">
                  <ListMusic size={28} className="text-white/15 mx-auto mb-2" />
                  <p className="text-white/45 text-xs">You haven't created any playlists yet.</p>
                </div>
              )}
            </section>

            {/* --- FULL-WIDTH TOP ARTISTS STRIP --- */}
            <section id="portal-top-artists-section">
              <h2 className="text-xl md:text-2xl font-bold text-white mb-3.5 flex items-center gap-2">
                <Disc size={20} className="text-cyan-400" />
                <span>Top Artists</span>
              </h2>
              {topArtists.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  {topArtists.map((artist) => (
                    <button
                      key={artist.name}
                      type="button"
                      onClick={() => openArtistDrawer(artist.name)}
                      className="flex items-center gap-3.5 p-3.5 bg-white/[0.02] border border-white/5 rounded-2xl hover:bg-white/[0.05] transition-colors group cursor-pointer text-left min-w-0"
                    >
                      <img
                        src={artist.image}
                        alt={artist.name}
                        className="w-12 h-12 rounded-full object-cover shrink-0 shadow-lg group-hover:scale-105 transition-transform duration-300"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <h4 className="text-white font-bold truncate group-hover:text-[#00f2ff] transition-colors">
                          {artist.name}
                        </h4>
                        <p className="text-[10px] text-white/40 uppercase tracking-widest truncate mt-0.5">
                          {artist.count} {artist.count === 1 ? 'saved track' : 'saved tracks'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-white/40 text-sm">No artists saved yet.</p>
              )}
            </section>

            {/* --- COMPACT FOOTER --- */}
            <footer className="pt-5 pb-2 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between gap-2 text-sm font-medium text-white/50">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowLegalDocument('terms')}
                  className="hover:text-[#00f2ff] transition-colors cursor-pointer"
                >
                  Terms of Service
                </button>
                <span className="w-1 h-1 bg-white/20 rounded-full" />
                <button
                  type="button"
                  onClick={() => setShowLegalDocument('privacy')}
                  className="hover:text-[#00f2ff] transition-colors cursor-pointer"
                >
                  Privacy Policy
                </button>
              </div>
              <p className="text-[10px] text-white/30 font-mono tracking-widest">
                PLAYME VERSION 5.4.0 BUILD 2026
              </p>
            </footer>
          </div>
        </div>
      </motion.div>
    </div>

    <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    <LegalModal document={showLegalDocument} onClose={() => setShowLegalDocument(null)} />
    </>
  );
};
