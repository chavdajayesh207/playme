import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, Shield, Headphones, Bell, Monitor, Info,
  Smartphone, MonitorSpeaker, Check, ToggleLeft, ToggleRight,
  ChevronRight, LogOut, Key, Trash2, Clock, Download, Laptop, Copy, Pencil, Sparkles
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { LegalModal } from './LegalModal';
import { Logo } from './Logo';
import { getLastBackupTimestamp, runFullCloudBackup, runFullCloudRestore } from '../lib/cloudBackup';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('account');
  const [showLegalDocument, setShowLegalDocument] = useState<'terms' | 'privacy' | null>(null);

  const [sessions, setSessions] = useState<any[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsBusy, setSessionsBusy] = useState(false);
  const [sessionsNotice, setSessionsNotice] = useState<string | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const [updateCheckStatus, setUpdateCheckStatus] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => getLastBackupTimestamp());

  const showSessionNotice = (msg: string) => {
    setSessionsNotice(msg);
    setTimeout(() => setSessionsNotice((prev) => (prev === msg ? null : prev)), 3200);
  };

  React.useEffect(() => {
    if (activeTab === 'account' && user) {
      setSessionsLoading(true);
      const token = localStorage.getItem('playme_auth_token');
      fetch('/api/auth/sessions', {
        headers: { Authorization: `Bearer ${token}` }
      })
      .then(res => res.json())
      .then(data => {
        if (data.sessions) setSessions(data.sessions);
        if (data.currentSessionId) setCurrentSessionId(data.currentSessionId);
      })
      .catch(console.error)
      .finally(() => setSessionsLoading(false));
    }
  }, [activeTab, user]);

  const removeSession = async (sessionId: string) => {
    const token = localStorage.getItem('playme_auth_token');
    try {
      const res = await fetch(`/api/auth/sessions/${sessionId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSessions(s => s.filter(x => x.sessionId !== sessionId));
        showSessionNotice('Device signed out');
      }
    } catch (e) { console.error(e); }
  };

  const cleanupDuplicateSessions = async () => {
    const token = localStorage.getItem('playme_auth_token');
    setSessionsBusy(true);
    try {
      const res = await fetch('/api/auth/sessions/cleanup', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      }
      if (data.removedCount > 0) {
        showSessionNotice(`Cleaned up ${data.removedCount} old/duplicate ${data.removedCount === 1 ? 'session' : 'sessions'}`);
      } else {
        showSessionNotice('Already clean — no duplicate sessions');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSessionsBusy(false);
    }
  };

  const removeAllOtherSessions = async (showNotice = true) => {
    const token = localStorage.getItem('playme_auth_token');
    setSessionsBusy(true);
    try {
      const res = await fetch(`/api/auth/sessions`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      setSessions(s => s.filter(x => x.sessionId === currentSessionId));
      if (showNotice) {
        const count = data.removedCount ?? 0;
        showSessionNotice(count > 0 ? `Signed out ${count} other ${count === 1 ? 'device' : 'devices'}` : 'No other devices signed in');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSessionsBusy(false);
    }
  };

  const saveSessionLabel = async (sessionId: string) => {
    const token = localStorage.getItem('playme_auth_token');
    const clean = editingLabel.trim().slice(0, 40);
    try {
      const res = await fetch(`/api/auth/sessions/${sessionId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ label: clean }),
      });
      const data = await res.json();
      if (res.ok && data.session) {
        setSessions(s => s.map(x => (x.sessionId === sessionId ? { ...x, label: data.session.label } : x)));
        showSessionNotice(clean ? `Renamed to "${clean}"` : 'Device label cleared');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setEditingSessionId(null);
      setEditingLabel('');
    }
  };

  const formatRelativeTime = (ts?: number) => {
    if (!ts) return 'Unknown';
    const diffMs = Date.now() - ts;
    const min = Math.floor(diffMs / 60000);
    if (min < 2) return 'Active now';
    if (min < 60) return `${min}m ago`;
    const hrs = Math.floor(min / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 30) return `${days}d ago`;
    return new Date(ts).toLocaleDateString();
  };

  const formatBrowserLabel = (browser?: string) =>
    String(browser || 'Unknown Browser').replace(/\.0(?:\.0)+$/, '').trim();

  const formatIpLabel = (ip?: string) => {
    if (!ip || ip === 'Unknown IP') return '';
    if (ip === '127.0.0.1' || ip === '::1') return 'Localhost';
    return ip;
  };
  
  // Persisted states
  const [audioQuality, setAudioQuality] = useState(() => localStorage.getItem('playme_audioQuality') || 'high');
  const [notifications, setNotifications] = useState(() => {
    const saved = localStorage.getItem('playme_notifications');
    return saved ? JSON.parse(saved) : { email: true, push: false, updates: true };
  });
  
  const [hardwareAccel, setHardwareAccel] = useState(() => localStorage.getItem('playme_hardwareAccel') !== 'false');
  const [autoAdjustQuality, setAutoAdjustQuality] = useState(() => localStorage.getItem('playme_autoAdjustQuality') !== 'false');
  const [reduceMotion, setReduceMotion] = useState(() => localStorage.getItem('playme_reduceMotion') === 'true');
  const [showLyricsOverlay, setShowLyricsOverlay] = useState(() => localStorage.getItem('playme_showLyricsOverlay') !== 'false');
  const [hideYtEndCards, setHideYtEndCards] = useState(() => localStorage.getItem('playme_hide_yt_endcards') !== 'false');
  const [downloadsStatus, setDownloadsStatus] = useState<Record<string, any> | null>(null);
  const [downloadsLoading, setDownloadsLoading] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  React.useEffect(() => {
    if (activeTab === 'downloads' && isOpen) {
      setDownloadsLoading(true);
      fetch('/api/downloads/status')
        .then((res) => res.json())
        .then((data) => setDownloadsStatus(data))
        .catch(() => setDownloadsStatus(null))
        .finally(() => setDownloadsLoading(false));
    }
  }, [activeTab, isOpen]);

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatBuildDate = (iso?: string | null) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return '';
    }
  };

  const isRunningDesktop = typeof window !== 'undefined' && Boolean((window as any).playmeDesktop?.isDesktop);
  const [canInstallPwa, setCanInstallPwa] = useState(() =>
    typeof window !== 'undefined' && Boolean((window as any).__playmeInstallPrompt)
  );
  const [installTip, setInstallTip] = useState<'android' | 'ios' | null>(null);

  React.useEffect(() => {
    const onAvail = () => setCanInstallPwa(true);
    const onInstalled = () => {
      setCanInstallPwa(false);
      setInstallTip(null);
    };
    window.addEventListener('playme-install-available', onAvail);
    window.addEventListener('playme-app-installed', onInstalled);
    return () => {
      window.removeEventListener('playme-install-available', onAvail);
      window.removeEventListener('playme-app-installed', onInstalled);
    };
  }, []);

  const triggerPwaInstall = async (platform: 'android' | 'ios') => {
    const promptEvent = (window as any).__playmeInstallPrompt;
    if (promptEvent && typeof promptEvent.prompt === 'function') {
      promptEvent.prompt();
      await promptEvent.userChoice.catch(() => {});
      (window as any).__playmeInstallPrompt = null;
      setCanInstallPwa(false);
      return;
    }
    setInstallTip((prev) => (prev === platform ? null : platform));
  };

  // Persistence Effects
  React.useEffect(() => { localStorage.setItem('playme_audioQuality', audioQuality); }, [audioQuality]);
  React.useEffect(() => { localStorage.setItem('playme_notifications', JSON.stringify(notifications)); }, [notifications]);
  React.useEffect(() => { localStorage.setItem('playme_hardwareAccel', hardwareAccel.toString()); }, [hardwareAccel]);
  React.useEffect(() => { localStorage.setItem('playme_autoAdjustQuality', autoAdjustQuality.toString()); }, [autoAdjustQuality]);
  React.useEffect(() => { localStorage.setItem('playme_showLyricsOverlay', showLyricsOverlay.toString()); }, [showLyricsOverlay]);
  
  React.useEffect(() => { 
    localStorage.setItem('playme_reduceMotion', reduceMotion.toString()); 
    if (reduceMotion) document.documentElement.classList.add('reduce-motion');
    else document.documentElement.classList.remove('reduce-motion');
  }, [reduceMotion]);

  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showLegalDocument) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, showLegalDocument, onClose]);

  if (!isOpen) return null;

  const getProviderLabel = (provider: string) => {
    switch (provider) {
      case 'google.com': return 'Google Account';
      case 'github.com': return 'GitHub Account';
      case 'apple.com': return 'Apple ID';
      case 'phone': return 'Phone Auth';
      case 'password': return 'Email & Password';
      default: return provider;
    }
  };

  const tabs = [
    { id: 'account', label: 'Account Security', icon: Shield },
    { id: 'audio', label: 'Audio Quality', icon: Headphones },
    { id: 'display', label: 'Display & UI', icon: Monitor },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'downloads', label: 'Downloads', icon: Download },
    { id: 'about', label: 'About PlayMe', icon: Info },
  ];

  return (
    <>
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/92 backdrop-blur-md z-[150] flex items-center justify-center p-4 sm:p-8 font-sans"
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        className="relative bg-[#001416]/95 border border-white/10 rounded-[24px] sm:rounded-[32px] w-full max-w-5xl h-[92dvh] sm:h-[85dvh] overflow-hidden shadow-[0_0_80px_rgba(0,242,255,0.15)] flex flex-col md:flex-row"
      >
        {/* Dynamic Glow */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-[#00f2ff]/5 hidden md:block blur-[120px] rounded-full pointer-events-none" />

        {/* Sidebar */}
        {/* Sidebar (Mobile: compact horizontal pill tabs; Desktop: vertical left rail) */}
        <div className="md:w-72 bg-black/40 border-b md:border-b-0 md:border-r border-white/5 px-4 pt-4 pb-3 md:p-6 flex flex-col shrink-0">
          <div className="flex items-center justify-between mb-3 md:mb-8">
            <h2 className="text-xl md:text-2xl font-headline font-bold text-white tracking-wide">Settings</h2>
            <button onClick={onClose} className="md:hidden p-2 bg-white/5 rounded-full text-white/70 hover:text-white">
              <X size={18} />
            </button>
          </div>
          
          <nav className="flex md:flex-col gap-2 overflow-x-auto md:overflow-y-auto md:flex-1 md:space-y-2 pb-1 md:pb-0 settings-scroll">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 md:shrink md:w-full flex items-center gap-2 md:gap-3 px-3.5 md:px-4 py-2 md:py-3.5 rounded-full md:rounded-xl text-xs md:text-base font-medium transition-all whitespace-nowrap ${
                  activeTab === tab.id 
                    ? 'bg-[#00f2ff]/12 text-[#00f2ff] border border-[#00f2ff]/30 shadow-[0_0_15px_rgba(0,242,255,0.1)]' 
                    : 'text-white/60 bg-white/[0.03] md:bg-transparent hover:bg-white/5 hover:text-white border border-white/5 md:border-transparent'
                }`}
              >
                <tab.icon size={15} className={`md:w-[18px] md:h-[18px] ${activeTab === tab.id ? 'text-[#00f2ff]' : 'text-white/40'}`} />
                <span className="md:flex-1 text-left">{tab.label}</span>
                {tab.id === 'downloads' && !isRunningDesktop && (
                  <span className="hidden md:inline-block text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-gradient-to-r from-[#00f2ff]/20 to-pink-500/20 text-[#00f2ff] border border-[#00f2ff]/30">
                    App
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        {/* Content Area */}
        <div className="flex-1 relative overflow-y-auto p-6 md:p-10 settings-scroll">
          <style>{`
            .settings-scroll {
              scrollbar-width: none;
              -ms-overflow-style: none;
            }
            .settings-scroll::-webkit-scrollbar {
              display: none;
              width: 0;
              height: 0;
            }
          `}</style>
          <button onClick={onClose} className="hidden md:flex absolute top-8 right-8 p-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full text-white/70 hover:text-white transition-all z-20 active:scale-95">
            <X size={20} />
          </button>

          <div className="max-w-2xl mt-4 md:mt-0 relative z-10">
            {/* ACCOUNT TAB */}
            {activeTab === 'account' && (
              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }}>
                <h3 className="text-2xl font-bold text-white mb-8 flex items-center gap-2">
                  <Shield className="text-emerald-400" /> Account Details
                </h3>
                
                {user ? (
                  <div className="space-y-4">
                    <div className="bg-black/40 border border-white/10 rounded-2xl p-6 hover:border-white/20 transition-colors">
                      <p className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-1.5">Email Address</p>
                      <p className="text-white text-lg font-medium">{user.email}</p>
                    </div>
                    
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="bg-black/40 border border-white/10 rounded-2xl p-6 hover:border-white/20 transition-colors">
                        <p className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-1.5">Auth Provider</p>
                        <div className="flex items-center gap-2">
                          <Key size={16} className="text-[#00f2ff]" />
                          <p className="text-white font-medium capitalize">{getProviderLabel(user.provider)}</p>
                        </div>
                      </div>
                      <div className="bg-black/40 border border-white/10 rounded-2xl p-6 hover:border-white/20 transition-colors">
                        <p className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-1.5">Phone Number</p>
                        <p className="text-white font-medium">{user.phoneNumber || 'Not provided'}</p>
                      </div>
                    </div>

                    <div className="bg-black/40 border border-white/10 rounded-2xl p-6 hover:border-white/20 transition-colors">
                      <p className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-1.5">Account ID</p>
                      <p className="text-white/60 font-mono text-sm break-all">{user.uid}</p>
                    </div>

                    {/* Logged-in Devices Section */}
                    <div className="pt-4 pb-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="text-lg font-bold text-white flex items-center gap-2">
                            <Monitor size={18} className="text-[#00f2ff]" /> Logged-in Devices
                          </h4>
                          {!sessionsLoading && (
                            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/5 text-white/60 border border-white/10">
                              {sessions.length} active
                            </span>
                          )}
                        </div>

                        {!sessionsLoading && sessions.length > 1 && (
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              disabled={sessionsBusy}
                              onClick={cleanupDuplicateSessions}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00f2ff]/10 hover:bg-[#00f2ff]/20 text-[#00f2ff] border border-[#00f2ff]/25 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Sparkles size={13} /> Clean Up Old
                            </button>
                            <button
                              type="button"
                              disabled={sessionsBusy}
                              onClick={() => removeAllOtherSessions(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-red-500/15 text-white/75 hover:text-red-300 border border-white/10 hover:border-red-500/30 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <LogOut size={13} /> Sign Out Others
                            </button>
                          </div>
                        )}
                      </div>

                      {sessionsNotice && (
                        <div className="mb-3 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-medium flex items-center gap-2">
                          <Check size={14} /> {sessionsNotice}
                        </div>
                      )}

                      {sessionsLoading ? (
                        <div className="space-y-2.5">
                          {[0, 1].map((i) => (
                            <div key={i} className="h-[68px] rounded-2xl bg-white/[0.03] border border-white/5 animate-pulse" />
                          ))}
                        </div>
                      ) : sessions.length === 0 ? (
                        <p className="text-white/45 text-sm bg-white/[0.02] border border-white/5 rounded-2xl p-5">
                          No active sessions recorded yet.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {sessions.map((session) => {
                            const isCurrent = session.sessionId === currentSessionId;
                            const isEditing = editingSessionId === session.sessionId;
                            const isDesktopApp = session.deviceInfo === 'Desktop App' || /playme desktop/i.test(session.browser || '');
                            const defaultTitle = `${formatBrowserLabel(session.browser)} · ${session.os || 'Unknown OS'}`;
                            const displayTitle = session.label || defaultTitle;
                            const ipLabel = formatIpLabel(session.ipAddress);

                            return (
                              <div
                                key={session.sessionId}
                                className={`rounded-2xl p-4 flex items-center justify-between gap-3 transition-colors border ${
                                  isCurrent
                                    ? 'bg-[#00f2ff]/[0.05] border-[#00f2ff]/25'
                                    : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.04] hover:border-white/15'
                                }`}
                              >
                                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                    isCurrent ? 'bg-[#00f2ff]/15 text-[#00f2ff]' : 'bg-white/5'
                                  }`}>
                                    {session.deviceInfo === 'Mobile' ? (
                                      <Smartphone size={18} className={isCurrent ? 'text-[#00f2ff]' : 'text-pink-400'} />
                                    ) : isDesktopApp ? (
                                      <Laptop size={18} className={isCurrent ? 'text-[#00f2ff]' : 'text-purple-400'} />
                                    ) : (
                                      <Monitor size={18} className={isCurrent ? 'text-[#00f2ff]' : 'text-blue-400'} />
                                    )}
                                  </div>

                                  <div className="min-w-0 flex-1">
                                    {isEditing ? (
                                      <form
                                        onSubmit={(e) => {
                                          e.preventDefault();
                                          saveSessionLabel(session.sessionId);
                                        }}
                                        className="flex items-center gap-2"
                                      >
                                        <input
                                          autoFocus
                                          value={editingLabel}
                                          onChange={(e) => setEditingLabel(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Escape') {
                                              setEditingSessionId(null);
                                              setEditingLabel('');
                                            }
                                          }}
                                          placeholder={defaultTitle}
                                          maxLength={40}
                                          className="bg-black/60 border border-[#00f2ff]/40 rounded-lg px-2.5 py-1 text-sm text-white outline-none w-full max-w-[240px]"
                                        />
                                        <button
                                          type="submit"
                                          className="p-1.5 rounded-lg bg-[#00f2ff]/20 text-[#00f2ff] hover:bg-[#00f2ff]/30 cursor-pointer"
                                          aria-label="Save device name"
                                        >
                                          <Check size={14} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => { setEditingSessionId(null); setEditingLabel(''); }}
                                          className="p-1.5 rounded-lg bg-white/5 text-white/60 hover:text-white cursor-pointer"
                                          aria-label="Cancel rename"
                                        >
                                          <X size={14} />
                                        </button>
                                      </form>
                                    ) : (
                                      <p className="text-white font-medium text-sm flex items-center flex-wrap gap-2">
                                        <span className="truncate">{displayTitle}</span>
                                        {isCurrent && (
                                          <span className="text-[9px] bg-[#00f2ff]/20 text-[#00f2ff] px-2 py-0.5 rounded-full uppercase tracking-wider font-bold shrink-0">
                                            This Device
                                          </span>
                                        )}
                                      </p>
                                    )}
                                    <p
                                      className="text-white/45 text-[11px] mt-1 flex items-center flex-wrap gap-x-2 gap-y-0.5"
                                      title={session.lastActive ? new Date(session.lastActive).toLocaleString() : undefined}
                                    >
                                      <span className="inline-flex items-center gap-1">
                                        <Clock size={10} />
                                        {isCurrent ? 'Active now' : formatRelativeTime(session.lastActive)}
                                      </span>
                                      {session.label && (
                                        <span className="text-white/30">• {defaultTitle}</span>
                                      )}
                                      {ipLabel && (
                                        <span className="text-white/30">• {ipLabel}</span>
                                      )}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  {!isEditing && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSessionId(session.sessionId);
                                        setEditingLabel(session.label || '');
                                      }}
                                      className="text-white/40 hover:text-[#00f2ff] hover:bg-white/5 p-2 rounded-full transition-colors cursor-pointer"
                                      aria-label="Rename device"
                                    >
                                      <Pencil size={15} />
                                    </button>
                                  )}
                                  {!isCurrent && (
                                    <button
                                      type="button"
                                      onClick={() => removeSession(session.sessionId)}
                                      className="text-red-400/80 hover:text-red-300 hover:bg-red-500/10 p-2 rounded-full transition-colors cursor-pointer"
                                      aria-label="Sign out device"
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="pt-6 border-t border-white/5">
                      {!confirmSignOutAll ? (
                        <button
                          type="button"
                          onClick={() => setConfirmSignOutAll(true)}
                          className="flex items-center gap-2 px-5 py-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl font-bold text-sm transition-colors border border-red-500/20 w-full justify-center md:w-auto cursor-pointer"
                        >
                          <LogOut size={16} /> Sign Out Everywhere
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-3 p-4 rounded-2xl bg-red-500/10 border border-red-500/25">
                          <span className="text-xs text-red-200 flex-1 min-w-[180px]">
                            This signs out <strong>all devices including this one</strong>. Continue?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmSignOutAll(false)}
                              className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/75 text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await removeAllOtherSessions(false);
                                logout();
                                onClose();
                              }}
                              className="px-3.5 py-2 rounded-xl bg-red-500 hover:bg-red-400 text-white text-xs font-bold cursor-pointer"
                            >
                              Confirm Sign Out All
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Cloud Backup & Restore */}
                    <div className="bg-white/[0.03] border border-white/10 p-5 rounded-2xl space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-white font-bold text-sm">Cloud Backup &amp; Restore</p>
                          <p className="text-xs text-white/45 mt-0.5">
                            {lastBackupAt
                              ? `Last backup: ${new Date(lastBackupAt).toLocaleString()}`
                              : 'Auto-backs up your chats, friends, playlists & favorites across devices.'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={backupBusy}
                            onClick={async () => {
                              const token = localStorage.getItem('playme_auth_token');
                              if (!user?.email || !token) return;
                              setBackupBusy(true);
                              setBackupNotice(null);
                              try {
                                const ts = await runFullCloudBackup(user.email, token);
                                if (ts) {
                                  setLastBackupAt(ts);
                                  setBackupNotice('Backup saved safely to cloud!');
                                } else {
                                  setBackupNotice('Nothing to back up yet.');
                                }
                              } finally {
                                setBackupBusy(false);
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl bg-[#00f2ff]/15 hover:bg-[#00f2ff]/25 border border-[#00f2ff]/30 text-[#00f2ff] text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {backupBusy ? 'Working…' : 'Backup Now'}
                          </button>
                          <button
                            type="button"
                            disabled={backupBusy}
                            onClick={async () => {
                              const token = localStorage.getItem('playme_auth_token');
                              if (!user?.email || !token) return;
                              setBackupBusy(true);
                              setBackupNotice(null);
                              try {
                                const res = await runFullCloudRestore(user.email, token, false);
                                if (res.restored) {
                                  window.dispatchEvent(new Event('playme-auth-token-updated'));
                                  setBackupNotice(`Restored ${res.friends} friends, ${res.chats} chats, ${res.messages} messages & ${res.playlists} playlists!`);
                                } else {
                                  setBackupNotice('No cloud backup found to restore yet.');
                                }
                              } finally {
                                setBackupBusy(false);
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Restore Backup
                          </button>
                        </div>
                      </div>
                      {backupNotice && (
                        <p className="text-xs text-emerald-300 font-medium">{backupNotice}</p>
                      )}
                    </div>

                    {/* Danger Zone: Account Deletion (required by Google Play) */}
                    <div className="bg-red-500/[0.06] border border-red-500/25 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <p className="text-red-300 font-bold text-sm">Delete Account</p>
                        <p className="text-xs text-white/45 mt-1">
                          Permanently delete your PlayMe account and sign out of all devices.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm('Permanently delete your PlayMe account? This cannot be undone.')) return;
                          const token = localStorage.getItem('playme_auth_token');
                          if (!token) return;
                          try {
                            const res = await fetch('/api/auth/account', {
                              method: 'DELETE',
                              headers: { Authorization: `Bearer ${token}` },
                            });
                            if (!res.ok) {
                              const data = await res.json().catch(() => ({}));
                              alert(data.error || 'Could not delete account');
                              return;
                            }
                            localStorage.removeItem('playme_auth_token');
                            logout();
                            onClose();
                          } catch {
                            alert('Network error while deleting account.');
                          }
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/35 border border-red-500/35 text-red-200 text-xs font-bold transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 size={14} /> Delete Account
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-white/50">You are not logged in.</p>
                )}
              </motion.div>
            )}

            {/* AUDIO TAB */}
            {activeTab === 'audio' && (
              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }}>
                <h3 className="text-2xl font-bold text-white mb-8 flex items-center gap-2">
                  <Headphones className="text-[#00f2ff]" /> Audio Quality
                </h3>
                
                <div className="space-y-4">
                  {[
                    { id: 'lossless', title: 'Lossless Hi-Res', desc: 'Maximum quality (up to 24-bit/192kHz). Uses more data.' },
                    { id: 'high', title: 'High Quality', desc: 'Standard premium quality (320kbps). Recommended.' },
                    { id: 'data-saver', title: 'Data Saver', desc: 'Optimized for cellular networks (96kbps).' }
                  ].map(q => (
                    <div 
                      key={q.id}
                      onClick={() => setAudioQuality(q.id)}
                      className={`p-5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${
                        audioQuality === q.id 
                          ? 'bg-[#00f2ff]/10 border-[#00f2ff] shadow-[0_0_20px_rgba(0,242,255,0.15)]' 
                          : 'bg-black/40 border-white/5 hover:border-white/20'
                      }`}
                    >
                      <div>
                        <h4 className="text-white font-bold">{q.title}</h4>
                        <p className="text-white/50 text-sm mt-1">{q.desc}</p>
                      </div>
                      {audioQuality === q.id && <Check size={20} className="text-[#00f2ff]" />}
                    </div>
                  ))}
                </div>

                <div className="mt-8 bg-white/[0.02] border border-white/5 p-6 rounded-2xl">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h4 className="text-white font-bold">Hardware Acceleration</h4>
                      <p className="text-white/50 text-sm mt-1">Use device GPU for audio processing</p>
                    </div>
                    <button onClick={() => setHardwareAccel(!hardwareAccel)}>
                      {hardwareAccel ? <ToggleRight size={32} className="text-[#00f2ff]" /> : <ToggleLeft size={32} className="text-white/30" />}
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-white font-bold">Auto-adjust Quality</h4>
                      <p className="text-white/50 text-sm mt-1">Dynamically adapt based on network speed</p>
                    </div>
                    <button onClick={() => setAutoAdjustQuality(!autoAdjustQuality)}>
                      {autoAdjustQuality ? <ToggleRight size={32} className="text-[#00f2ff]" /> : <ToggleLeft size={32} className="text-white/30" />}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* NOTIFICATIONS TAB */}
            {activeTab === 'notifications' && (
              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }}>
                <h3 className="text-2xl font-bold text-white mb-8 flex items-center gap-2">
                  <Bell className="text-yellow-400" /> Notifications
                </h3>

                <div className="space-y-4">
                  <div className="bg-black/40 border border-white/5 p-6 rounded-2xl flex items-center justify-between">
                    <div>
                      <h4 className="text-white font-bold">Email Notifications</h4>
                      <p className="text-white/50 text-sm mt-1">Receive weekly summaries and artist updates</p>
                    </div>
                    <button onClick={() => setNotifications({...notifications, email: !notifications.email})}>
                      {notifications.email ? <ToggleRight size={32} className="text-[#00f2ff]" /> : <ToggleLeft size={32} className="text-white/30" />}
                    </button>
                  </div>
                  <div className="bg-black/40 border border-white/5 p-6 rounded-2xl flex items-center justify-between">
                    <div>
                      <h4 className="text-white font-bold">Push Notifications</h4>
                      <p className="text-white/50 text-sm mt-1">Get instantly notified for new releases</p>
                    </div>
                    <button onClick={() => setNotifications({...notifications, push: !notifications.push})}>
                      {notifications.push ? <ToggleRight size={32} className="text-[#00f2ff]" /> : <ToggleLeft size={32} className="text-white/30" />}
                    </button>
                  </div>
                  <div className="bg-black/40 border border-white/5 p-6 rounded-2xl flex items-center justify-between">
                    <div>
                      <h4 className="text-white font-bold">App Updates</h4>
                      <p className="text-white/50 text-sm mt-1">New feature announcements</p>
                    </div>
                    <button onClick={() => setNotifications({...notifications, updates: !notifications.updates})}>
                      {notifications.updates ? <ToggleRight size={32} className="text-[#00f2ff]" /> : <ToggleLeft size={32} className="text-white/30" />}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* DISPLAY TAB */}
            {activeTab === 'display' && (
              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }}>
                <h3 className="text-2xl font-bold text-white mb-8 flex items-center gap-2">
                  <Monitor className="text-pink-400" /> Display & UI
                </h3>
                
                <div className="bg-black/40 border border-white/5 p-6 rounded-2xl mb-6">
                  <h4 className="text-white font-bold mb-4">Theme Appearance</h4>
                  <div className="p-4 rounded-xl border border-[#00f2ff] bg-[#00f2ff]/10 text-center shadow-[0_0_15px_rgba(0,242,255,0.1)] flex items-center justify-center gap-3">
                    <MonitorSpeaker className="text-[#00f2ff]" size={24} />
                    <span className="text-white text-sm font-bold">System Default</span>
                  </div>
                </div>

                <div className="space-y-4">
                   <div className="bg-black/40 border border-white/5 p-6 rounded-2xl flex items-center justify-between">
                    <div>
                      <h4 className="text-white font-bold">Reduce Motion</h4>
                      <p className="text-white/50 text-sm mt-1">Minimize animations for performance</p>
                    </div>
                    <button onClick={() => setReduceMotion(!reduceMotion)}>
                      {reduceMotion ? <ToggleRight size={32} className="text-[#00f2ff]" /> : <ToggleLeft size={32} className="text-white/30" />}
                    </button>
                  </div>
                  <div className="bg-black/40 border border-white/5 p-6 rounded-2xl flex items-center justify-between">
                    <div>
                      <h4 className="text-white font-bold">Show Lyrics Overlay</h4>
                      <p className="text-white/50 text-sm mt-1">Automatically show lyrics on track change</p>
                    </div>
                    <button onClick={() => setShowLyricsOverlay(!showLyricsOverlay)}>
                      {showLyricsOverlay ? <ToggleRight size={32} className="text-[#00f2ff]" /> : <ToggleLeft size={32} className="text-white/30" />}
                    </button>
                  </div>
                  <div className="bg-black/40 border border-white/5 p-6 rounded-2xl flex items-center justify-between">
                    <div>
                      <h4 className="text-white font-bold">Hide Video Endings</h4>
                      <p className="text-white/50 text-sm mt-1">Fade to clean album artwork in the last 15s to hide YouTube end cards</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !hideYtEndCards;
                        setHideYtEndCards(next);
                        try {
                          localStorage.setItem('playme_hide_yt_endcards', next ? 'true' : 'false');
                        } catch { /* ignore */ }
                        window.dispatchEvent(new CustomEvent('playme-hide-endcards-changed', { detail: { enabled: next } }));
                      }}
                      className="cursor-pointer"
                    >
                      {hideYtEndCards ? <ToggleRight size={32} className="text-[#00f2ff]" /> : <ToggleLeft size={32} className="text-white/30" />}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* DOWNLOADS TAB */}
            {activeTab === 'downloads' && (
              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }}>
                <div className="flex items-center justify-between gap-4 mb-1.5 flex-wrap">
                  <h3 className="text-2xl font-bold text-white flex items-center gap-2">
                    <Download className="text-[#00f2ff]" /> Downloads
                  </h3>
                  {isRunningDesktop && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      <Check size={12} /> Installed
                    </span>
                  )}
                </div>
                <p className="text-white/50 text-sm mb-6">
                  Get PlayMe on your desktop or phone.
                </p>

                {downloadsLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="w-7 h-7 border-2 border-[#00f2ff]/30 border-t-[#00f2ff] rounded-full animate-spin" />
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Desktop (Linux) — single clean card, no duplicate */}
                    {(() => {
                      const desk = downloadsStatus?.desktop;
                      const ready = Boolean(desk?.available && desk?.downloadUrl);
                      return (
                        <div className="bg-gradient-to-br from-[#00f2ff]/10 via-purple-600/10 to-pink-500/10 border border-[#00f2ff]/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                          <div className="w-12 h-12 rounded-2xl bg-[#00f2ff]/15 border border-[#00f2ff]/25 flex items-center justify-center shrink-0">
                            <Laptop size={22} className="text-[#00f2ff]" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-white font-bold text-base">Desktop (Linux)</h4>
                              <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                ready
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : 'bg-white/5 text-white/45 border-white/10'
                              }`}>
                                {ready ? `v${desk?.version || '5.5.0'}${desk?.sizeBytes ? ` · ${formatFileSize(desk.sizeBytes)}` : ''}` : 'Unavailable'}
                              </span>
                            </div>
                            <p className="text-white/55 text-xs mt-1">
                              {ready && desk?.updatedAt ? `AppImage · Updated ${formatBuildDate(desk.updatedAt)}` : 'Linux x86_64 AppImage'}
                            </p>
                          </div>
                          {ready && (
                            <a
                              href={desk.downloadUrl}
                              download={desk.fileName}
                              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00f2ff] via-purple-500 to-pink-500 hover:brightness-110 text-white text-xs font-bold shadow-[0_0_20px_rgba(0,242,255,0.22)] transition-all shrink-0 cursor-pointer"
                            >
                              <Download size={14} /> Download
                            </a>
                          )}
                        </div>
                      );
                    })()}

                    {/* Android */}
                    {(() => {
                      const android = downloadsStatus?.android;
                      const apkReady = Boolean(android?.available && android?.downloadUrl);
                      return (
                        <div className="bg-black/40 border border-white/10 hover:border-emerald-500/30 rounded-2xl p-5 transition-colors">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center shrink-0">
                              <Smartphone size={22} className="text-emerald-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-white font-bold text-base">Android</h4>
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                  apkReady
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-[#00f2ff]/10 text-[#00f2ff] border-[#00f2ff]/25'
                                }`}>
                                  {apkReady ? `v${android?.version || '5.5.0'} · APK${android?.sizeBytes ? ` · ${formatFileSize(android.sizeBytes)}` : ''}` : 'Web App'}
                                </span>
                              </div>
                              <p className="text-white/50 text-xs mt-1">
                                {apkReady ? 'Direct APK installer for Android.' : 'Install directly from your browser.'}
                              </p>
                            </div>
                            {apkReady ? (
                              <a
                                href={android.downloadUrl}
                                download={android.fileName}
                                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white text-xs font-bold transition-all shrink-0 cursor-pointer"
                              >
                                <Download size={14} /> Download APK
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => triggerPwaInstall('android')}
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold transition-all shrink-0 cursor-pointer"
                              >
                                <Download size={14} /> {canInstallPwa ? 'Install App' : 'How to Install'}
                              </button>
                            )}
                          </div>
                          {!apkReady && installTip === 'android' && (
                            <p className="text-xs text-white/60 mt-3 pt-3 border-t border-white/5">
                              Open PlayMe in Chrome on your phone → tap <strong className="text-white">⋮</strong> → <strong className="text-white">Add to Home screen / Install app</strong>.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {/* iOS */}
                    {(() => {
                      const ios = downloadsStatus?.ios;
                      const iosReady = Boolean(ios?.available && ios?.downloadUrl);
                      return (
                        <div className="bg-black/40 border border-white/10 hover:border-purple-500/30 rounded-2xl p-5 transition-colors">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-purple-500/15 border border-purple-500/25 flex items-center justify-center shrink-0">
                              <Smartphone size={22} className="text-purple-300" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-white font-bold text-base">iPhone &amp; iPad</h4>
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                  iosReady
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-purple-500/15 text-purple-300 border-purple-500/25'
                                }`}>
                                  {iosReady ? 'Ready' : 'Web App'}
                                </span>
                              </div>
                              <p className="text-white/50 text-xs mt-1">
                                {iosReady ? 'Available via TestFlight / App Store.' : 'Add to Home Screen in Safari.'}
                              </p>
                            </div>
                            {iosReady ? (
                              <a
                                href={ios.downloadUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:brightness-110 text-white text-xs font-bold transition-all shrink-0 cursor-pointer"
                              >
                                <Download size={14} /> Open
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setInstallTip((prev) => (prev === 'ios' ? null : 'ios'))}
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border border-purple-500/30 text-xs font-bold transition-all shrink-0 cursor-pointer"
                              >
                                How to Install
                              </button>
                            )}
                          </div>
                          {!iosReady && installTip === 'ios' && (
                            <p className="text-xs text-white/60 mt-3 pt-3 border-t border-white/5">
                              Open PlayMe in Safari → tap <strong className="text-white">Share</strong> → <strong className="text-white">Add to Home Screen</strong>.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {/* Compact Windows & macOS row */}
                    <div className="grid sm:grid-cols-2 gap-3 pt-1">
                      {[
                        { key: 'windows', title: 'Windows', icon: Monitor },
                        { key: 'macos', title: 'macOS', icon: Laptop },
                      ].map(({ key, title, icon: Icon }) => {
                        const info = downloadsStatus?.[key];
                        const ready = Boolean(info?.available && info?.downloadUrl);
                        return (
                          <div
                            key={key}
                            className="bg-black/35 border border-white/8 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Icon size={18} className="text-white/50 shrink-0" />
                              <div className="min-w-0">
                                <p className="text-white font-semibold text-sm">{title}</p>
                                <p className="text-[11px] text-white/35">{ready ? formatFileSize(info.sizeBytes) || 'Ready' : 'Coming soon'}</p>
                              </div>
                            </div>
                            {ready && (
                              <a
                                href={info.downloadUrl}
                                download={info.fileName}
                                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold shrink-0"
                              >
                                Download
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* ABOUT TAB */}
            {activeTab === 'about' && (
              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} className="text-center md:text-left">
                <h3 className="text-2xl font-bold text-white mb-8 flex items-center justify-center md:justify-start gap-2">
                  <Info className="text-purple-400" /> About PlayMe
                </h3>
                
                <div className="bg-black/40 border border-white/10 p-8 rounded-3xl flex flex-col items-center md:items-start mb-6 relative overflow-hidden">
                  <div className="absolute -top-12 -left-12 w-48 h-48 bg-[#7e78e2]/15 blur-3xl rounded-full pointer-events-none" />
                  <div className="relative w-20 h-20 bg-gradient-to-br from-[#12142b] via-[#151230] to-[#0a0d1a] border border-white/15 rounded-2xl flex items-center justify-center mb-6 shadow-[0_0_34px_rgba(126,120,226,0.32)]">
                    <Logo size={42} withText={false} theme="dark" animate />
                  </div>
                  <div className="relative flex items-center gap-2.5 flex-wrap justify-center md:justify-start mb-1.5">
                    <h4 className="text-3xl font-headline font-black text-white">PlayMe Music</h4>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#7e78e2]/15 text-[#c1c3f4] border border-[#7e78e2]/30">
                      {isRunningDesktop ? 'Desktop' : 'Web'}
                    </span>
                  </div>
                  <p className="relative text-white/50 mb-5">Version 5.5.0 Build 2027</p>

                  {updateCheckStatus && (
                    <p className="relative text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2 mb-5 inline-flex items-center gap-2">
                      <Check size={13} /> {updateCheckStatus}
                    </p>
                  )}
                  
                  <div className="relative flex flex-wrap gap-3 justify-center md:justify-start">
                    <button
                      type="button"
                      onClick={async () => {
                        setUpdateCheckStatus('Checking for updates...');
                        try {
                          const res = await fetch('/api/downloads/status');
                          const data = await res.json();
                          const latestVer = data?.desktop?.version || '5.5.0';
                          if (data?.desktop?.available) {
                            setUpdateCheckStatus(`You're on PlayMe v${latestVer} — latest build available in Downloads.`);
                          } else {
                            setUpdateCheckStatus(`You're up to date on PlayMe v${latestVer}.`);
                          }
                        } catch {
                          setUpdateCheckStatus('Could not check updates right now.');
                        }
                      }}
                      className="px-5 py-2.5 bg-white/10 hover:bg-white/15 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
                    >
                      Check for Updates
                    </button>
                    <button onClick={() => setShowLegalDocument('terms')} className="px-5 py-2.5 bg-white/10 hover:bg-white/15 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer">Terms of Service</button>
                    <button onClick={() => setShowLegalDocument('privacy')} className="px-5 py-2.5 bg-white/10 hover:bg-white/15 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer">Privacy Policy</button>
                  </div>
                </div>
              </motion.div>
            )}

          </div>
        </div>
      </motion.div>
    </div>
    <LegalModal document={showLegalDocument} onClose={() => setShowLegalDocument(null)} />
    </>
  );
};
