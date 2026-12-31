import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Check,
  Clock,
  Contact,
  Copy,
  Edit3,
  Headphones,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useSocial } from './SocialContext';
import { PersonCard } from './PersonCard';
import type { ContactMatchResult, SocialUser } from './SocialTypes';

const scrollbarStyles = `
  .custom-scrollbar::-webkit-scrollbar { width: 4px; }
  .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
  .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 9999px; }
  .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.25); }
`;

function parseVCard(text: string): Array<{ name?: string; email?: string; phone?: string }> {
  const blocks = text.split(/END:VCARD/i);
  const out: Array<{ name?: string; email?: string; phone?: string }> = [];
  for (const block of blocks) {
    if (!/BEGIN:VCARD/i.test(block)) continue;
    const fn = block.match(/^FN[^:]*:(.+)$/im)?.[1]?.trim();
    const email = block.match(/^EMAIL[^:]*:(.+)$/im)?.[1]?.trim();
    const tel = block.match(/^TEL[^:]*:(.+)$/im)?.[1]?.trim();
    if (fn || email || tel) {
      out.push({ name: fn, email, phone: tel });
    }
  }
  return out;
}

function parseCsvContacts(text: string): Array<{ name?: string; email?: string; phone?: string }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];
  const header = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const nameIdx = header.findIndex((h) => h.includes('name'));
  const emailIdx = header.findIndex((h) => h.includes('email') || h.includes('mail'));
  const phoneIdx = header.findIndex((h) => h.includes('phone') || h.includes('tel') || h.includes('mobile'));
  const start = emailIdx !== -1 || phoneIdx !== -1 ? 1 : 0;
  const out: Array<{ name?: string; email?: string; phone?: string }> = [];
  for (let i = start; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (start === 1) {
      const name = nameIdx >= 0 ? cols[nameIdx] : '';
      const email = emailIdx >= 0 ? cols[emailIdx] : '';
      const phone = phoneIdx >= 0 ? cols[phoneIdx] : '';
      if (email || phone) out.push({ name, email, phone });
    } else if (cols[0]) {
      const hasAt = cols.find((c) => c.includes('@'));
      const hasNum = cols.find((c) => /\d{7,}/.test(c.replace(/\D/g, '')));
      if (hasAt || hasNum) out.push({ name: cols[0], email: hasAt, phone: hasNum });
    }
  }
  return out;
}

export const SocialPeoplePage: React.FC = () => {
  const {
    me,
    isAuthenticated,
    contacts,
    discoverable,
    friendRequests,
    outgoingRequests,
    searchUsers,
    sendFriendRequest,
    acceptFriendRequest,
    declineFriendRequest,
    removeFriend,
    createDMChat,
    requestOpenChat,
    matchDeviceContacts,
    createContactInvite,
    updateMyProfile,
    uploadMyAvatar,
    startRoom,
    joinRoom,
    liveRooms,
  } = useSocial();

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SocialUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());

  // Profile editing state
  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Device Contact permission + sync state
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [contactPermissionGranted, setContactPermissionGranted] = useState(false);
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [matchResult, setMatchResult] = useState<ContactMatchResult | null>(null);
  const [manualEmailOrPhone, setManualEmailOrPhone] = useState('');
  const [copiedInviteKey, setCopiedInviteKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const contactFileRef = useRef<HTMLInputElement>(null);
  const searchTimeout = useRef<any>(null);

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  useEffect(() => {
    if (me) {
      setEditName(me.displayName || '');
      setEditUsername(me.username || '');
      setEditBio(me.bio || '');
      setEditPhone(me.phoneNumber || '');
    }
  }, [me]);

  useEffect(() => {
    clearTimeout(searchTimeout.current);
    if (!query.trim() || !isAuthenticated) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    searchTimeout.current = setTimeout(async () => {
      try {
        const res = await searchUsers(query);
        setSearchResults(res);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(searchTimeout.current);
  }, [query, isAuthenticated, searchUsers]);

  const handleOpenMessage = async (userId: string) => {
    try {
      const chatId = await createDMChat(userId);
      requestOpenChat(chatId);
    } catch (e: any) {
      flash(e.message || 'Could not open chat');
    }
  };

  const handleAddFriend = async (userId: string) => {
    try {
      await sendFriendRequest(userId);
      setSentIds((prev) => new Set(prev).add(userId));
      flash('Friend request sent');
    } catch (e: any) {
      flash(e.message || 'Could not send request');
    }
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateMyProfile({
        displayName: editName,
        username: editUsername,
        bio: editBio,
        phoneNumber: editPhone,
      });
      setEditingProfile(false);
      flash('Profile updated ✨');
    } catch (e: any) {
      flash(e.message || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoLoading(true);
    try {
      await uploadMyAvatar(file);
      flash('Profile photo updated ✨');
    } catch (err: any) {
      flash(err.message || 'Avatar upload failed');
    } finally {
      setPhotoLoading(false);
    }
  };

  // Permission-gated device contact picker
  const handleAllowContacts = async () => {
    setShowPermissionModal(false);
    setContactPermissionGranted(true);
    const navAny = navigator as any;
    if (navAny.contacts?.select) {
      setSyncingContacts(true);
      try {
        const picked = await navAny.contacts.select(['name', 'email', 'tel'], { multiple: true });
        const normalized = (picked || []).map((c: any) => ({
          name: c.name?.[0] || '',
          email: c.email?.[0] || '',
          phone: c.tel?.[0] || '',
        }));
        if (normalized.length > 0) {
          const result = await matchDeviceContacts(normalized);
          setMatchResult(result);
          flash(`Scanned ${normalized.length} contacts · ${result.matched.length} on PlayMe`);
        }
      } catch {
        flash('Contact access cancelled or unsupported on this device');
      } finally {
        setSyncingContacts(false);
      }
    } else {
      flash('Permission granted — import a .vcf/.csv file or enter a contact email/phone below.');
    }
  };

  const handleContactFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSyncingContacts(true);
    try {
      const content = await file.text();
      const parsed = /\.vcf$/i.test(file.name) ? parseVCard(content) : parseCsvContacts(content);
      if (parsed.length === 0) {
        flash('No valid email or phone contacts found in that file');
        return;
      }
      const result = await matchDeviceContacts(parsed);
      setMatchResult(result);
      flash(`Matched ${result.matched.length} registered PlayMe user(s)`);
    } catch (err: any) {
      flash(err.message || 'Failed to match contacts');
    } finally {
      setSyncingContacts(false);
    }
  };

  const handleManualContactLookup = async () => {
    const val = manualEmailOrPhone.trim();
    if (!val) return;
    setSyncingContacts(true);
    try {
      const isEmail = val.includes('@');
      const result = await matchDeviceContacts([
        isEmail ? { email: val, name: val.split('@')[0] } : { phone: val, name: val },
      ]);
      setMatchResult(result);
      setManualEmailOrPhone('');
    } catch (err: any) {
      flash(err.message || 'Lookup failed');
    } finally {
      setSyncingContacts(false);
    }
  };

  const handleInviteContact = async (contact: { name: string; email?: string; phone?: string }, key: string) => {
    try {
      const { inviteUrl } = await createContactInvite(contact);
      if (navigator.share) {
        await navigator.share({ title: 'Join me on PlayMe', text: `Connect and share music with me on PlayMe!`, url: inviteUrl }).catch(() => {});
      } else {
        await navigator.clipboard?.writeText(inviteUrl);
      }
      setCopiedInviteKey(key);
      setTimeout(() => setCopiedInviteKey(null), 2500);
      flash('Invite link copied!');
    } catch (err: any) {
      flash(err.message || 'Could not create invite');
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <div className="max-w-sm w-full text-center bg-[#0d111c]/90 border border-pink-500/20 rounded-3xl p-8 shadow-[0_0_40px_rgba(236,72,153,0.12)]">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-pink-500/25 to-purple-600/25 border border-pink-500/30 flex items-center justify-center mb-4">
            <Lock size={28} className="text-pink-400" />
          </div>
          <h3 className="text-white font-bold text-[18px] mb-2">Sign in to Manage Contacts</h3>
          <p className="text-white/45 text-[13px] mb-5 leading-relaxed">
            Discover real registered PlayMe users, sync your contacts with permission, and send friend requests.
          </p>
          <button
            onClick={() => window.dispatchEvent(new Event('open-auth-modal'))}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-bold text-[13px] transition-all"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  const listeningNow = contacts.filter((c) => c.currentlyPlaying);
  const onlineFriends = contacts.filter((c) => c.isOnline);
  const offlineFriends = contacts.filter((c) => !c.isOnline);
  const outgoingSet = new Set([...outgoingRequests.map((r) => r.to.id), ...Array.from(sentIds)]);

  return (
    <div className="h-full flex flex-col">
      <style>{scrollbarStyles}</style>
      <div
        className="flex-1 overflow-hidden rounded-2xl border border-white/[0.08]"
        style={{ background: 'rgba(13, 17, 28, 0.88)' }}
      >
        <div className="h-full overflow-y-auto custom-scrollbar px-4 sm:px-6 py-5 space-y-6 max-w-3xl mx-auto">
          {/* Feedback toast */}
          <AnimatePresence>
            {feedback && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="px-4 py-2 rounded-xl bg-pink-500/15 border border-pink-500/30 text-pink-200 text-[12px] font-medium"
              >
                {feedback}
              </motion.div>
            )}
          </AnimatePresence>

          {/* My Profile Card */}
          {me && (
            <div className="bg-white/[0.04] border border-white/[0.08] rounded-2xl p-4">
              <div className="flex items-center gap-4">
                <div className="relative group cursor-pointer shrink-0" onClick={() => fileInputRef.current?.click()}>
                  {me.avatarUrl ? (
                    <img src={me.avatarUrl} alt={me.displayName} className="w-14 h-14 rounded-2xl object-cover ring-2 ring-pink-500/35" />
                  ) : (
                    <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${me.avatarColor} flex items-center justify-center text-white font-bold text-xl`}>
                      {me.displayName[0]?.toUpperCase()}
                    </div>
                  )}
                  <div className="absolute inset-0 rounded-2xl bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    {photoLoading ? <Loader2 size={18} className="text-white animate-spin" /> : <Camera size={18} className="text-white" />}
                  </div>
                </div>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />

                <div className="flex-1 min-w-0">
                  <p className="text-white font-bold text-[15px] truncate">{me.displayName}</p>
                  <p className="text-pink-300/75 text-[12px] truncate">@{me.username}</p>
                  {me.bio && <p className="text-white/50 text-[11px] truncate mt-0.5">{me.bio}</p>}
                  <p className="text-white/30 text-[10px] mt-0.5">{me.email}{me.phoneNumber ? ` · ${me.phoneNumber}` : ''}</p>
                </div>

                <button
                  onClick={() => setEditingProfile((v) => !v)}
                  className="p-2 rounded-xl bg-white/[0.05] hover:bg-pink-500/15 text-white/60 hover:text-pink-300 transition-colors shrink-0"
                  title="Edit profile"
                >
                  <Edit3 size={16} />
                </button>
              </div>

              <AnimatePresence>
                {editingProfile && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="grid sm:grid-cols-2 gap-2.5 mt-4 pt-4 border-t border-white/[0.08]">
                      <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Display name" className="bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2 text-[12px] text-white outline-none" />
                      <input value={editUsername} onChange={(e) => setEditUsername(e.target.value)} placeholder="username" className="bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2 text-[12px] text-white outline-none" />
                      <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="Phone number (for contact discovery)" className="bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2 text-[12px] text-white outline-none" />
                      <input value={editBio} onChange={(e) => setEditBio(e.target.value)} placeholder="Short bio" className="bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2 text-[12px] text-white outline-none" />
                    </div>
                    <div className="flex justify-end gap-2 mt-3">
                      <button onClick={() => setEditingProfile(false)} className="px-3 py-1.5 rounded-xl text-[12px] text-white/50 hover:text-white">Cancel</button>
                      <button
                        onClick={handleSaveProfile}
                        disabled={savingProfile}
                        className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[12px] font-bold flex items-center gap-1.5"
                      >
                        {savingProfile && <Loader2 size={13} className="animate-spin" />}
                        Save Profile
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Search Users */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-white text-[20px] font-bold tracking-tight">Contacts & Friends</h2>
              <button
                onClick={() => setShowPermissionModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-pink-500/20 to-purple-600/20 hover:from-pink-500/35 hover:to-purple-600/35 border border-pink-500/30 text-pink-200 text-[12px] font-bold transition-all"
              >
                <Contact size={14} />
                Sync Device Contacts
              </button>
            </div>

            <div className="flex items-center gap-2 bg-white/[0.06] border border-white/10 focus-within:border-pink-500/35 rounded-xl px-3 py-2.5 transition-colors">
              <Search size={15} className="text-white/35 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, @username, email..."
                className="bg-transparent text-[13px] text-white placeholder-white/30 outline-none flex-1"
              />
              {searching && <Loader2 size={14} className="text-pink-400 animate-spin shrink-0" />}
            </div>
          </div>

          {/* Post-Permission Device Contact Tools */}
          {contactPermissionGranted && (
            <div className="bg-purple-500/5 border border-purple-500/20 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-emerald-400" />
                  <span className="text-white font-semibold text-[13px]">Device Contact Discovery Active</span>
                </div>
                <button
                  onClick={() => contactFileRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white/85 text-[11px] font-semibold"
                >
                  <Upload size={13} />
                  Import .vcf / .csv
                </button>
                <input ref={contactFileRef} type="file" accept=".vcf,.csv" className="hidden" onChange={handleContactFileImport} />
              </div>

              <div className="flex gap-2">
                <input
                  value={manualEmailOrPhone}
                  onChange={(e) => setManualEmailOrPhone(e.target.value)}
                  placeholder="Enter a contact's email or phone to find or invite..."
                  className="flex-1 bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2 text-[12px] text-white placeholder-white/30 outline-none"
                />
                <button
                  onClick={handleManualContactLookup}
                  disabled={syncingContacts || !manualEmailOrPhone.trim()}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 disabled:opacity-40 text-white text-[12px] font-bold flex items-center gap-1.5"
                >
                  {syncingContacts ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                  Find
                </button>
              </div>

              {matchResult && (
                <div className="space-y-3 pt-2">
                  {matchResult.matched.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400 mb-2">
                        On PlayMe ({matchResult.matched.length})
                      </p>
                      <div className="space-y-2">
                        {matchResult.matched.map((m) => (
                          <PersonCard
                            key={m.user.id}
                            user={m.user}
                            variant={m.friendshipStatus === 'accepted' ? 'friend' : 'suggestion'}
                            added={m.friendshipStatus === 'pending' || outgoingSet.has(m.user.id)}
                            onMessage={() => handleOpenMessage(m.user.id)}
                            onAdd={() => handleAddFriend(m.user.id)}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {matchResult.unmatched.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-widest text-white/45 mb-2">
                        Invite to PlayMe ({matchResult.unmatched.length})
                      </p>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                        {matchResult.unmatched.map((c, idx) => {
                          const key = c.email || c.phone || String(idx);
                          return (
                            <div key={key} className="flex items-center gap-3 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                              <div className="flex-1 min-w-0">
                                <p className="text-white text-[12px] font-medium truncate">{c.name}</p>
                                <p className="text-white/40 text-[11px] truncate">{c.email || c.phone}</p>
                              </div>
                              {c.email && (
                                <a
                                  href={`mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent('Join me on PlayMe')}&body=${encodeURIComponent('Let\'s chat and share music on PlayMe!')}`}
                                  className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/10 text-white/60 hover:text-white"
                                  title="Send email invite"
                                >
                                  <Mail size={13} />
                                </a>
                              )}
                              <button
                                onClick={() => handleInviteContact(c, key)}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 border border-pink-500/30 text-pink-300 text-[11px] font-bold"
                              >
                                {copiedInviteKey === key ? <><Check size={11} /> Copied</> : <><Copy size={11} /> Invite</>}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Search Results */}
          {query && (
            <section>
              <h3 className="text-white/55 text-[11px] font-bold uppercase tracking-widest mb-2.5">
                Search Results ({searchResults.length})
              </h3>
              <div className="space-y-2">
                {searching ? (
                  <div className="flex justify-center py-6"><Loader2 size={20} className="text-pink-400 animate-spin" /></div>
                ) : searchResults.length === 0 ? (
                  <p className="text-white/35 text-[13px] text-center py-6">No registered users matched "{query}"</p>
                ) : (
                  searchResults.map((u) => (
                    <PersonCard
                      key={u.id}
                      user={u}
                      variant={u.friendshipStatus === 'accepted' ? 'friend' : 'suggestion'}
                      added={u.friendshipStatus === 'pending' || outgoingSet.has(u.id)}
                      onMessage={() => handleOpenMessage(u.id)}
                      onAdd={() => handleAddFriend(u.id)}
                    />
                  ))
                )}
              </div>
            </section>
          )}

          {/* Incoming Friend Requests */}
          {!query && friendRequests.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <UserCheck size={15} className="text-pink-400" />
                <h3 className="text-white/60 text-[12px] font-bold uppercase tracking-widest">Friend Requests</h3>
                <span className="bg-pink-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{friendRequests.length}</span>
              </div>
              <div className="space-y-2">
                {friendRequests.map((req) => (
                  <div key={req.id} className="flex items-center gap-3 bg-pink-500/5 border border-pink-500/20 rounded-2xl px-4 py-3">
                    <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${req.from.avatarColor} flex items-center justify-center text-white font-bold overflow-hidden shrink-0`}>
                      {req.from.avatarUrl ? <img src={req.from.avatarUrl} alt="" className="w-full h-full object-cover" /> : req.from.displayName[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-semibold text-[13px] truncate">{req.from.displayName}</p>
                      <p className="text-white/40 text-[11px] truncate">@{req.from.username}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => acceptFriendRequest(req.id)}
                        className="flex items-center gap-1 px-3 py-1.5 bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white rounded-xl text-[11px] font-bold"
                      >
                        <Check size={13} /> Accept
                      </button>
                      <button
                        onClick={() => declineFriendRequest(req.id)}
                        className="p-1.5 bg-white/5 hover:bg-white/10 text-white/45 hover:text-white rounded-xl"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Outgoing Requests */}
          {!query && outgoingRequests.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-2.5">
                <Clock size={14} className="text-purple-400" />
                <h3 className="text-white/50 text-[11px] font-bold uppercase tracking-widest">Sent Requests ({outgoingRequests.length})</h3>
              </div>
              <div className="space-y-2">
                {outgoingRequests.map((req) => (
                  <div key={req.id} className="flex items-center gap-3 bg-white/[0.03] border border-white/[0.06] rounded-2xl px-4 py-2.5">
                    <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${req.to.avatarColor} flex items-center justify-center text-white text-xs font-bold shrink-0`}>
                      {req.to.displayName[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white/85 text-[13px] font-medium truncate">{req.to.displayName}</p>
                      <p className="text-white/35 text-[11px]">Pending response</p>
                    </div>
                    <button
                      onClick={() => handleOpenMessage(req.to.id)}
                      className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/10 text-white/50 hover:text-white"
                      title="Send message"
                    >
                      <MessageCircle size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Listening Now */}
          {!query && listeningNow.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-2.5">
                <Headphones size={15} className="text-pink-400" />
                <h3 className="text-white/60 text-[12px] font-bold uppercase tracking-widest">Listening Now</h3>
                <span className="w-2 h-2 rounded-full bg-pink-400 animate-pulse" />
              </div>
              <div className="space-y-2">
                {listeningNow.map((u) => (
                  <PersonCard
                    key={u.id}
                    user={u}
                    variant="listening"
                    onMessage={() => handleOpenMessage(u.id)}
                    onJoin={() => {
                      const existingRoom = liveRooms.find((r) => Array.isArray(r.members) && r.members.some((m) => m.id === u.id));
                      if (existingRoom) {
                        joinRoom(existingRoom);
                        return;
                      }
                      if (u.currentlyPlaying) {
                        startRoom(
                          {
                            id: u.currentlyPlaying.trackId,
                            title: u.currentlyPlaying.title,
                            artist: u.currentlyPlaying.artist,
                            coverUrl: u.currentlyPlaying.coverUrl || '',
                            duration: 210,
                            youtubeId: u.currentlyPlaying.youtubeId,
                          },
                          { inviteUserIds: [u.id] }
                        );
                      }
                    }}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Friends (Online + Offline) */}
          {!query && (
            <section>
              <div className="flex items-center gap-2 mb-2.5">
                <Users size={15} className="text-emerald-400" />
                <h3 className="text-white/60 text-[12px] font-bold uppercase tracking-widest">
                  Friends ({contacts.length}) · {onlineFriends.length} online
                </h3>
              </div>
              {contacts.length === 0 ? (
                <p className="text-white/35 text-[12px] bg-white/[0.02] border border-white/[0.06] rounded-2xl px-4 py-5 text-center">
                  No friends added yet. Search registered PlayMe users or sync your device contacts to connect.
                </p>
              ) : (
                <div className="space-y-2">
                  {[...onlineFriends, ...offlineFriends].map((u) => (
                    <PersonCard
                      key={u.id}
                      user={u}
                      variant="friend"
                      onMessage={() => handleOpenMessage(u.id)}
                      onRemove={() => removeFriend(u.id)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Real Registered PlayMe Users */}
          {!query && discoverable.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-2.5">
                <UserPlus size={15} className="text-purple-400" />
                <h3 className="text-white/60 text-[12px] font-bold uppercase tracking-widest">Registered on PlayMe</h3>
              </div>
              <div className="space-y-2">
                {discoverable.map((u) => (
                  <PersonCard
                    key={u.id}
                    user={u}
                    variant="suggestion"
                    added={outgoingSet.has(u.id)}
                    onMessage={() => handleOpenMessage(u.id)}
                    onAdd={() => handleAddFriend(u.id)}
                  />
                ))}
              </div>
            </section>
          )}

          <div className="h-6" />
        </div>
      </div>

      {/* Explicit Device Contact Permission Dialog */}
      <AnimatePresence>
        {showPermissionModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[150] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setShowPermissionModal(false)}
          >
            <motion.div
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#101423] border border-pink-500/25 rounded-3xl p-6 text-center shadow-2xl"
            >
              <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-pink-500/20 to-purple-600/20 border border-pink-500/30 flex items-center justify-center mb-4">
                <Contact size={26} className="text-pink-400" />
              </div>
              <h3 className="text-white font-bold text-[17px] mb-2">Allow Contact Access?</h3>
              <p className="text-white/50 text-[12px] leading-relaxed mb-5">
                PlayMe will check your selected contacts' names, emails, or phone numbers solely to find registered friends you can chat and share music with. Your contacts are never made public.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowPermissionModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/10 text-white/70 text-[13px] font-semibold"
                >
                  Not Now
                </button>
                <button
                  onClick={handleAllowContacts}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white text-[13px] font-bold flex items-center justify-center gap-1.5"
                >
                  <Send size={13} />
                  Allow Access
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
