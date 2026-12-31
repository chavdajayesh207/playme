import React, { useMemo, useState } from 'react';
import { useAudioPlayer } from './AudioPlayerContext';
import { useAuth } from './AuthContext';
import { Track, CustomPlaylist } from '../types';
import {
  Play,
  Pause,
  Heart,
  Trash2,
  FolderHeart,
  Sparkles,
  Plus,
  Bookmark,
  Check,
  FolderPlus,
  Laptop,
  GripVertical,
  Search,
  ListChecks,
  X,
  Upload,
} from 'lucide-react';
import { SongActionsMenu } from './SongActionsMenu';
import { PlaylistSection } from './PlaylistSection';
import { AddMusicToPlaylistModal } from './AddMusicToPlaylistModal';
import { motion, AnimatePresence, Reorder, useDragControls } from 'motion/react';
import { extractCoreSongTitle, isSameSongTitle } from '../lib/trackDedupe';

interface HandleReorderRowProps {
  value: Track;
  className: string;
  children: (onHandlePointerDown: (e: React.PointerEvent) => void) => React.ReactNode;
}

const HandleReorderRow: React.FC<HandleReorderRowProps> = ({ value, className, children }) => {
  const dragControls = useDragControls();
  return (
    <Reorder.Item
      value={value}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{ scale: 1.015, zIndex: 40, boxShadow: '0 14px 36px rgba(0,0,0,0.6)' }}
      className={className}
    >
      {children((e) => {
        e.preventDefault();
        dragControls.start(e);
      })}
    </Reorder.Item>
  );
};

interface CollectionsViewProps {
  onAuthClick?: () => void;
}

type LibraryTab = 'favorites' | 'playlists' | 'offline' | 'demo';

export const CollectionsView: React.FC<CollectionsViewProps> = ({ onAuthClick }) => {
  const {
    favoriteIds,
    favoriteTracks,
    toggleFavorite,
    reorderFavorites,
    removeFavoritesBulk,
    createPlaylist,
    addUserTrack,
    removeUserTrack,
    playTrack,
    togglePlay,
    currentTrack,
    isPlaying,
    allTracks,
    playlists,
  } = useAudioPlayer();

  const { user } = useAuth();
  
  // Tab Management
  const [activeTab, setActiveTab] = useState<LibraryTab>('favorites');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  // Favorites management states
  const [favSearch, setFavSearch] = useState('');
  const [isManageMode, setIsManageMode] = useState(false);
  const [selectedFavIds, setSelectedFavIds] = useState<string[]>([]);
  const [showAddToFavModal, setShowAddToFavModal] = useState(false);
  const [showNewCollectionModal, setShowNewCollectionModal] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionDesc, setNewCollectionDesc] = useState('');
  const [isCreatingCollection, setIsCreatingCollection] = useState(false);

  // Offline & Local management states
  const offlineFileInputRef = React.useRef<HTMLInputElement>(null);
  const [offlineOrderIds, setOfflineOrderIds] = useState<string[]>([]);
  const [offlineSearch, setOfflineSearch] = useState('');
  const [offlineSourceFilter, setOfflineSourceFilter] = useState<'all' | 'uploads' | 'cached'>('all');
  const [isOfflineManageMode, setIsOfflineManageMode] = useState(false);
  const [selectedOfflineIds, setSelectedOfflineIds] = useState<string[]>([]);
  const [isUploadingOffline, setIsUploadingOffline] = useState(false);
  const [collectionSourceMode, setCollectionSourceMode] = useState<'favorites' | 'offline'>('favorites');

  const offlineOrderStorageKey = `playme_offline_order_${user?.id || 'local_user'}`;
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(offlineOrderStorageKey);
      setOfflineOrderIds(raw ? JSON.parse(raw) : []);
    } catch {
      setOfflineOrderIds([]);
    }
  }, [offlineOrderStorageKey]);

  React.useEffect(() => {
    try {
      const pendingId = sessionStorage.getItem('playme_open_playlist_id');
      if (pendingId) {
        sessionStorage.removeItem('playme_open_playlist_id');
        setActiveTab('playlists');
        setSelectedPlaylistId(pendingId);
      }
    } catch { /* ignore */ }
  }, []);

  React.useEffect(() => {
    const handleNavigate = (e: Event) => {
      const customEvent = e as CustomEvent;
      const { tab, librarySubTab, playlistId } = customEvent.detail || {};
      if (tab === 'favorites' && librarySubTab) {
        setActiveTab(librarySubTab as LibraryTab);
        setSelectedPlaylistId(playlistId || null);
        if (playlistId) {
          try { sessionStorage.removeItem('playme_open_playlist_id'); } catch { /* ignore */ }
        }
      }
    };
    window.addEventListener('playme-navigate', handleNavigate);
    return () => window.removeEventListener('playme-navigate', handleNavigate);
  }, []);

  // Offline & Demo derived lists (Offline honors saved custom drag-and-drop order!)
  const offlineTracks = useMemo(() => {
    const raw = allTracks.filter((track) => track.isOffline);
    if (!offlineOrderIds.length) return raw;
    const byId = new Map(raw.map((t) => [t.id, t]));
    const ordered: Track[] = [];
    const seen = new Set<string>();
    for (const id of offlineOrderIds) {
      const t = byId.get(id);
      if (t && !seen.has(id)) {
        seen.add(id);
        ordered.push(t);
      }
    }
    for (const t of raw) {
      if (!seen.has(t.id)) ordered.push(t);
    }
    return ordered;
  }, [allTracks, offlineOrderIds]);

  const filteredOfflineTracks = useMemo(() => {
    const q = offlineSearch.trim().toLowerCase();
    return offlineTracks.filter((t) => {
      if (offlineSourceFilter === 'uploads' && t.isYoutube) return false;
      if (offlineSourceFilter === 'cached' && !t.isYoutube) return false;
      if (!q) return true;
      return (
        (t.title || '').toLowerCase().includes(q) ||
        (t.artist || '').toLowerCase().includes(q) ||
        (t.genre || '').toLowerCase().includes(q)
      );
    });
  }, [offlineTracks, offlineSearch, offlineSourceFilter]);

  const duplicateOfflineIds = useMemo(() => {
    const kept: Track[] = [];
    const dupIds: string[] = [];
    for (const t of offlineTracks) {
      const isDup = kept.some((prev) =>
        isSameSongTitle(t.title || '', prev.title || '', t.artist, prev.artist)
      );
      if (isDup) dupIds.push(t.id);
      else kept.push(t);
    }
    return dupIds;
  }, [offlineTracks]);

  const handleReorderOffline = (newOrder: Track[]) => {
    const ids = newOrder.map((t) => t.id);
    setOfflineOrderIds(ids);
    try {
      localStorage.setItem(offlineOrderStorageKey, JSON.stringify(ids));
    } catch {}
  };

  const handleUploadOfflineFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setIsUploadingOffline(true);
    try {
      for (const file of files) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        const newTrack: Track = {
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleanName || 'Local Audio',
          artist: user?.displayName || 'Local Upload',
          album: 'Offline Library',
          duration: 180,
          url: '',
          coverUrl:
            'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60',
          genre: 'Local',
          isOffline: true,
        };
        await addUserTrack(newTrack, file, null);
      }
    } catch (err) {
      console.warn('Failed to upload offline audio:', err);
    } finally {
      setIsUploadingOffline(false);
      if (offlineFileInputRef.current) offlineFileInputRef.current.value = '';
    }
  };

  const handleRemoveOfflineTrack = async (track: Track) => {
    const label = track.isYoutube ? 'Remove from Offline & Local cache' : 'Delete uploaded audio file';
    if (!window.confirm(`${label}: "${track.title}"?`)) return;
    await removeUserTrack(track.id);
    setSelectedOfflineIds((prev) => prev.filter((id) => id !== track.id));
  };

  const handleDeleteSelectedOffline = async () => {
    if (selectedOfflineIds.length === 0) return;
    if (!window.confirm(`Remove ${selectedOfflineIds.length} offline item${selectedOfflineIds.length === 1 ? '' : 's'}?`)) return;
    for (const id of selectedOfflineIds) {
      await removeUserTrack(id);
    }
    setSelectedOfflineIds([]);
    setIsOfflineManageMode(false);
  };

  const handleRemoveOfflineDuplicates = async () => {
    if (duplicateOfflineIds.length === 0) return;
    for (const id of duplicateOfflineIds) {
      await removeUserTrack(id);
    }
  };

  const demoTracks = allTracks.filter((track) => track.isDemo);

  const filteredFavoriteTracks = useMemo(() => {
    const q = favSearch.trim().toLowerCase();
    if (!q) return favoriteTracks;
    return favoriteTracks.filter(
      (t) =>
        (t.title || '').toLowerCase().includes(q) ||
        (t.artist || '').toLowerCase().includes(q) ||
        (t.genre || '').toLowerCase().includes(q)
    );
  }, [favoriteTracks, favSearch]);

  const duplicateFavIds = useMemo(() => {
    const kept: Track[] = [];
    const dupIds: string[] = [];
    for (const t of favoriteTracks) {
      const isDup = kept.some((prev) => isSameSongTitle(t.title || '', prev.title || '', t.artist, prev.artist));
      if (isDup) dupIds.push(t.id);
      else kept.push(t);
    }
    return dupIds;
  }, [favoriteTracks]);

  const handlePlayFavoriteAll = () => {
    const list = filteredFavoriteTracks.length > 0 ? filteredFavoriteTracks : favoriteTracks;
    if (list.length > 0) {
      playTrack(list[0], list);
    }
  };

  const handleToggleSelectFav = (trackId: string) => {
    setSelectedFavIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  const handleDeleteSelected = async () => {
    if (selectedFavIds.length === 0) return;
    if (!window.confirm(`Remove ${selectedFavIds.length} song${selectedFavIds.length === 1 ? '' : 's'} from Favorites?`)) return;
    await removeFavoritesBulk(selectedFavIds);
    setSelectedFavIds([]);
    setIsManageMode(false);
  };

  const handleRemoveDuplicates = async () => {
    if (duplicateFavIds.length === 0) return;
    await removeFavoritesBulk(duplicateFavIds);
  };

  const handleCreateCollectionFromFavorites = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCollectionName.trim();
    if (!cleanName || isCreatingCollection) return;
    setIsCreatingCollection(true);
    try {
      const sourceTracks =
        collectionSourceMode === 'offline'
          ? selectedOfflineIds.length > 0
            ? offlineTracks.filter((t) => selectedOfflineIds.includes(t.id))
            : offlineTracks
          : selectedFavIds.length > 0
            ? favoriteTracks.filter((t) => selectedFavIds.includes(t.id))
            : favoriteTracks;
      const sourceIds =
        collectionSourceMode === 'offline'
          ? selectedOfflineIds.length > 0
            ? selectedOfflineIds
            : offlineTracks.map((t) => t.id)
          : selectedFavIds.length > 0
            ? selectedFavIds
            : favoriteTracks.map((t) => t.id);
      const newId = await createPlaylist(
        cleanName,
        newCollectionDesc.trim() || undefined,
        sourceIds,
        sourceTracks
      );
      setShowNewCollectionModal(false);
      setNewCollectionName('');
      setNewCollectionDesc('');
      setSelectedFavIds([]);
      setSelectedOfflineIds([]);
      setIsManageMode(false);
      setIsOfflineManageMode(false);
      if (newId) {
        setActiveTab('playlists');
        setSelectedPlaylistId(newId);
      }
    } finally {
      setIsCreatingCollection(false);
    }
  };

  const virtualFavPlaylist: CustomPlaylist = useMemo(
    () => ({
      id: '__favorites__',
      name: 'Your Curated Favorites',
      description: 'Add songs from Library or PlayMe Music',
      trackIds: favoriteIds,
      createdAt: new Date().toISOString(),
    }),
    [favoriteIds]
  );

  const canDragReorder = !favSearch.trim() && !isManageMode;

  return (
    <div id="collections-feed" className="px-3 sm:px-5 md:px-8 py-5 md:py-6 max-w-[1520px] mx-auto w-full flex flex-col gap-6 md:gap-8 pb-32 select-none">
      
      {/* Sleek multi-tab Library navigation bar */}
      <div className="flex border-b border-white/5 pb-2 gap-4 md:gap-6 overflow-x-auto scrollbar-none">
        <button
          onClick={() => { setActiveTab('favorites'); setSelectedPlaylistId(null); }}
          className={`pb-2 px-1 font-semibold text-xs tracking-wider uppercase transition-all relative whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'favorites' ? 'text-[#ff5ec3]' : 'text-white/40 hover:text-white'
          }`}
        >
          <Heart size={12} className={activeTab === 'favorites' ? 'fill-current' : ''} />
          <span>Curated Favorites ({favoriteTracks.length})</span>
          {activeTab === 'favorites' && (
            <motion.div layoutId="libraryTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#ff5ec3]" />
          )}
        </button>

        <button
          onClick={() => { setActiveTab('playlists'); }}
          className={`pb-2 px-1 font-semibold text-xs tracking-wider uppercase transition-all relative whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'playlists' ? 'text-[#00f2ff]' : 'text-white/40 hover:text-white'
          }`}
        >
          <Bookmark size={12} />
          <span>Custom Folders ({playlists.length})</span>
          {activeTab === 'playlists' && (
            <motion.div layoutId="libraryTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#00f2ff]" />
          )}
        </button>

        <button
          onClick={() => { setActiveTab('offline'); setSelectedPlaylistId(null); }}
          className={`pb-2 px-1 font-semibold text-xs tracking-wider uppercase transition-all relative whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'offline' ? 'text-[#a2ff00]' : 'text-white/40 hover:text-white'
          }`}
        >
          <Laptop size={12} />
          <span>Offline & Local ({offlineTracks.length})</span>
          {activeTab === 'offline' && (
            <motion.div layoutId="libraryTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#a2ff00]" />
          )}
        </button>

        <button
          onClick={() => { setActiveTab('demo'); setSelectedPlaylistId(null); }}
          className={`pb-2 px-1 font-semibold text-xs tracking-wider uppercase transition-all relative whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'demo' ? 'text-amber-400' : 'text-white/40 hover:text-white'
          }`}
        >
          <Sparkles size={12} />
          <span>Demo Catalogs ({demoTracks.length})</span>
          {activeTab === 'demo' && (
            <motion.div layoutId="libraryTabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-400" />
          )}
        </button>
      </div>

      {/* RENDER ACTIVE TAB */}
      <AnimatePresence mode="wait">
        
        {/* 1. FAVORITES TAB */}
        {activeTab === 'favorites' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex flex-col gap-6"
            key="favs-tab"
          >
            <div className="flex flex-col gap-4 border-b border-white/5 pb-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h3 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
                    <span>Your Curated Favorites</span>
                    <FolderHeart className="text-[#ff5ec3]" size={22} />
                  </h3>
                  <p className="text-[10px] text-white/50 font-mono uppercase tracking-widest mt-1">
                    Drag songs to rearrange order · Synced across devices
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowAddToFavModal(true)}
                    className="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-white font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add Music</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCollectionSourceMode('favorites');
                      setNewCollectionName('');
                      setNewCollectionDesc('');
                      setShowNewCollectionModal(true);
                    }}
                    className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-[#00f2ff]/20 border border-white/12 hover:border-[#00f2ff]/40 text-white/90 hover:text-[#00f2ff] font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderPlus size={14} />
                    <span>New Collection</span>
                  </button>

                  {favoriteTracks.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsManageMode((m) => !m);
                          setSelectedFavIds([]);
                        }}
                        className={`px-4 py-2 rounded-full border font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                          isManageMode
                            ? 'bg-amber-400/20 border-amber-400/40 text-amber-300'
                            : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 text-white/80 hover:text-white'
                        }`}
                      >
                        <ListChecks size={14} />
                        <span>{isManageMode ? 'Done' : 'Manage'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handlePlayFavoriteAll}
                        className="px-5 py-2 rounded-full bg-gradient-to-r from-pink-500 to-pink-600 hover:from-pink-600 hover:to-pink-700 text-white font-bold text-xs shadow-[0_4px_15px_rgba(255,94,195,0.3)] hover:scale-[1.03] active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
                      >
                        <Play size={12} fill="currentColor" />
                        <span>Play All</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Search + Duplicate Cleaner / Bulk Actions Bar */}
              {favoriteTracks.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="relative w-full sm:w-72">
                    <Search size={13} className="absolute left-3 top-2.5 text-white/40" />
                    <input
                      type="text"
                      value={favSearch}
                      onChange={(e) => setFavSearch(e.target.value)}
                      placeholder="Filter favorites..."
                      className="w-full pl-8 pr-3 py-2 rounded-full bg-white/[0.05] border border-white/10 focus:border-pink-400/60 text-xs text-white placeholder-white/40 outline-none transition-colors"
                    />
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {duplicateFavIds.length > 0 && !isManageMode && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveDuplicates()}
                        className="px-3.5 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Trash2 size={12} />
                        <span>Remove {duplicateFavIds.length} Duplicate{duplicateFavIds.length === 1 ? '' : 's'}</span>
                      </button>
                    )}

                    {isManageMode && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedFavIds(
                              selectedFavIds.length === filteredFavoriteTracks.length
                                ? []
                                : filteredFavoriteTracks.map((t) => t.id)
                            )
                          }
                          className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white/85 text-[11px] font-semibold cursor-pointer"
                        >
                          {selectedFavIds.length === filteredFavoriteTracks.length ? 'Clear All' : 'Select All'}
                        </button>
                        {selectedFavIds.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setCollectionSourceMode('favorites');
                                setNewCollectionName('');
                                setNewCollectionDesc('');
                                setShowNewCollectionModal(true);
                              }}
                              className="px-3.5 py-1.5 rounded-full bg-[#00f2ff]/15 hover:bg-[#00f2ff]/25 border border-[#00f2ff]/35 text-[#00f2ff] text-[11px] font-bold cursor-pointer flex items-center gap-1"
                            >
                              <FolderPlus size={12} />
                              <span>Save ({selectedFavIds.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSelected()}
                              className="px-3.5 py-1.5 rounded-full bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                            >
                              <Trash2 size={12} />
                              <span>Delete ({selectedFavIds.length})</span>
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {favoriteTracks.length === 0 ? (
              <div className="text-center py-20 text-[#b9cacb] border border-dashed border-white/10 rounded-3xl bg-[#141314]/25 flex flex-col items-center justify-center gap-4">
                <Heart size={36} className="text-pink-500/40" />
                <div>
                  <h4 className="font-bold text-white text-sm">No favorites saved yet</h4>
                  <p className="text-xs text-white/50 mt-1 max-w-xs mx-auto">
                    Add songs directly using the button below or tap the heart icon anywhere in PlayMe.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddToFavModal(true)}
                  className="px-5 py-2.5 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 text-white text-xs font-bold flex items-center gap-2 cursor-pointer hover:brightness-110 transition-all"
                >
                  <Plus size={14} />
                  <span>Add Your First Favorite</span>
                </button>
              </div>
            ) : filteredFavoriteTracks.length === 0 ? (
              <div className="text-center py-14 text-white/50 text-xs">
                No favorites match "{favSearch}".
              </div>
            ) : canDragReorder ? (
              <Reorder.Group
                axis="y"
                values={favoriteTracks}
                onReorder={(newOrder) => void reorderFavorites(newOrder.map((t) => t.id))}
                className="flex flex-col gap-2.5"
              >
                {favoriteTracks.map((track, i) => {
                  const isActive = currentTrack?.id === track.id;
                  const cleanTitle = extractCoreSongTitle(track.title || '', track.artist) || track.title;
                  return (
                    <HandleReorderRow
                      key={track.id}
                      value={track}
                      className={`p-3 rounded-2xl flex items-center justify-between border transition-colors group ${
                        isActive
                          ? 'bg-[#ff5ec3]/12 border-[#ff5ec3]/30 shadow-[0_0_20px_rgba(255,94,195,0.08)]'
                          : 'bg-[#1c1b1c]/50 hover:bg-white/[0.06] border-white/5'
                      }`}
                    >
                      {(onHandlePointerDown) => (
                        <>
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span
                              onPointerDown={onHandlePointerDown}
                              className="p-2 -m-1 text-white/35 group-hover:text-white/80 cursor-grab active:cursor-grabbing shrink-0 touch-none select-none"
                              title="Drag to reorder"
                              aria-label="Drag to reorder"
                            >
                              <GripVertical size={16} />
                            </span>
                            <span className="font-mono text-xs text-white/40 w-6 text-center shrink-0">
                              {String(i + 1).padStart(2, '0')}
                            </span>
                            <div
                              onClick={() => {
                                if (isActive) togglePlay();
                                else playTrack(track, favoriteTracks);
                              }}
                              className="flex items-center gap-3.5 cursor-pointer flex-1 min-w-0"
                            >
                              <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-white/10 relative bg-black/40">
                                <img alt={cleanTitle} className="w-full h-full object-cover" src={track.coverUrl} referrerPolicy="no-referrer" />
                                <div className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                                  {isActive && isPlaying ? (
                                    <Pause size={14} fill="currentColor" className="text-white" />
                                  ) : (
                                    <Play size={14} fill="currentColor" className="text-white ml-0.5" />
                                  )}
                                </div>
                              </div>
                              <div className="min-w-0 pr-3">
                                <h4 className={`text-sm font-semibold truncate ${isActive ? 'text-[#ff5ec3]' : 'text-white'}`}>
                                  {cleanTitle}
                                </h4>
                                <p className="text-xs text-white/50 mt-0.5 truncate">{track.artist}</p>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[9px] font-semibold font-mono text-white/40 bg-white/5 px-2 py-0.5 rounded-full uppercase tracking-wider hidden md:inline-block">
                              {track.genre}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(track.id, track);
                              }}
                              className="p-2 rounded-full text-white/35 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                              title="Remove from Favorites"
                              aria-label="Remove from Favorites"
                            >
                              <Trash2 size={14} />
                            </button>
                            <SongActionsMenu track={track} />
                          </div>
                        </>
                      )}
                    </HandleReorderRow>
                  );
                })}
              </Reorder.Group>
            ) : (
              <div className="flex flex-col gap-2.5">
                {filteredFavoriteTracks.map((track, i) => {
                  const isActive = currentTrack?.id === track.id;
                  const checked = selectedFavIds.includes(track.id);
                  const cleanTitle = extractCoreSongTitle(track.title || '', track.artist) || track.title;
                  return (
                    <div
                      key={track.id}
                      onClick={() => {
                        if (isManageMode) {
                          handleToggleSelectFav(track.id);
                        } else if (isActive) {
                          togglePlay();
                        } else {
                          playTrack(track, filteredFavoriteTracks);
                        }
                      }}
                      className={`p-3 rounded-2xl flex items-center justify-between border transition-all cursor-pointer group ${
                        checked
                          ? 'bg-pink-500/15 border-pink-500/45'
                          : isActive
                            ? 'bg-[#ff5ec3]/10 border-[#ff5ec3]/25'
                            : 'bg-[#1c1b1c]/45 hover:bg-white/[0.06] border-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        {isManageMode ? (
                          <div className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            checked ? 'bg-pink-500 border-pink-400 text-white' : 'border-white/25 bg-black/30'
                          }`}>
                            {checked && <Check size={12} strokeWidth={3} />}
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-white/40 w-6 text-center shrink-0">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                        )}
                        <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-white/10 relative bg-black/40">
                          <img alt={cleanTitle} className="w-full h-full object-cover" src={track.coverUrl} referrerPolicy="no-referrer" />
                        </div>
                        <div className="min-w-0 pr-3">
                          <h4 className={`text-sm font-semibold truncate ${isActive ? 'text-[#ff5ec3]' : 'text-white'}`}>
                            {cleanTitle}
                          </h4>
                          <p className="text-xs text-white/50 mt-0.5 truncate">{track.artist}</p>
                        </div>
                      </div>
                      {!isManageMode && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(track.id, track);
                            }}
                            className="p-2 rounded-full text-white/35 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                            title="Remove from Favorites"
                          >
                            <Trash2 size={14} />
                          </button>
                          <SongActionsMenu track={track} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* 2. PLAYLISTS TAB */}
        {activeTab === 'playlists' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex flex-col gap-6"
            key="playlists-tab"
          >
            <PlaylistSection
              selectedPlaylistId={selectedPlaylistId}
              onSelectPlaylist={setSelectedPlaylistId}
              title="Custom Playlists"
              subtitle="Create, rename, delete, add music, and drag to arrange playlists & tracks"
            />
          </motion.div>
        )}

        {/* 3. OFFLINE / LOCAL TAB */}
        {activeTab === 'offline' && (() => {
          const canDragOffline =
            !offlineSearch.trim() && offlineSourceFilter === 'all' && !isOfflineManageMode;
          const uploadsCount = offlineTracks.filter((t) => !t.isYoutube).length;
          const cachedCount = offlineTracks.filter((t) => t.isYoutube).length;

          return (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex flex-col gap-6"
            key="offline-tab"
          >
            <input
              ref={offlineFileInputRef}
              type="file"
              accept="audio/*"
              multiple
              onChange={(e) => void handleUploadOfflineFiles(e)}
              className="hidden"
            />

            <div className="flex flex-col gap-4 border-b border-white/5 pb-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h3 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
                    <span>Offline Catalogues</span>
                    <Laptop className="text-[#a2ff00]" size={22} />
                  </h3>
                  <p className="text-[10px] text-white/50 font-mono uppercase tracking-widest mt-1">
                    Drag to rearrange · Upload local audio or manage cached streams
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={isUploadingOffline}
                    onClick={() => offlineFileInputRef.current?.click()}
                    className="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-white font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Upload size={14} />
                    <span>{isUploadingOffline ? 'Uploading...' : 'Upload Audio'}</span>
                  </button>

                  {offlineTracks.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setCollectionSourceMode('offline');
                          setNewCollectionName('');
                          setNewCollectionDesc('');
                          setShowNewCollectionModal(true);
                        }}
                        className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-[#00f2ff]/20 border border-white/12 hover:border-[#00f2ff]/40 text-white/90 hover:text-[#00f2ff] font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <FolderPlus size={14} />
                        <span>New Collection</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsOfflineManageMode((m) => !m);
                          setSelectedOfflineIds([]);
                        }}
                        className={`px-4 py-2 rounded-full border font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                          isOfflineManageMode
                            ? 'bg-amber-400/20 border-amber-400/40 text-amber-300'
                            : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 text-white/80 hover:text-white'
                        }`}
                      >
                        <ListChecks size={14} />
                        <span>{isOfflineManageMode ? 'Done' : 'Manage'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const list = filteredOfflineTracks.length > 0 ? filteredOfflineTracks : offlineTracks;
                          if (list.length > 0) playTrack(list[0], list);
                        }}
                        className="px-5 py-2 rounded-full bg-gradient-to-r from-[#a2ff00] to-emerald-500 text-black font-extrabold text-xs shadow-[0_4px_15px_rgba(162,255,0,0.25)] hover:scale-[1.03] active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
                      >
                        <Play size={12} fill="currentColor" />
                        <span>Play All</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {offlineTracks.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative w-full sm:w-64">
                      <Search size={13} className="absolute left-3 top-2.5 text-white/40" />
                      <input
                        type="text"
                        value={offlineSearch}
                        onChange={(e) => setOfflineSearch(e.target.value)}
                        placeholder="Filter offline tracks..."
                        className="w-full pl-8 pr-3 py-2 rounded-full bg-white/[0.05] border border-white/10 focus:border-[#a2ff00]/60 text-xs text-white placeholder-white/40 outline-none transition-colors"
                      />
                    </div>
                    <div className="flex items-center gap-1 bg-white/[0.03] border border-white/10 rounded-full p-0.5">
                      {([
                        { id: 'all', label: `All (${offlineTracks.length})` },
                        { id: 'uploads', label: `Uploads (${uploadsCount})` },
                        { id: 'cached', label: `Saved (${cachedCount})` },
                      ] as const).map((pill) => (
                        <button
                          key={pill.id}
                          type="button"
                          onClick={() => setOfflineSourceFilter(pill.id)}
                          className={`px-3 py-1 rounded-full text-[10.5px] font-bold cursor-pointer transition-colors ${
                            offlineSourceFilter === pill.id
                              ? 'bg-[#a2ff00]/20 text-[#a2ff00]'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          {pill.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {duplicateOfflineIds.length > 0 && !isOfflineManageMode && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveOfflineDuplicates()}
                        className="px-3.5 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 size={12} />
                        <span>Remove {duplicateOfflineIds.length} Duplicate{duplicateOfflineIds.length === 1 ? '' : 's'}</span>
                      </button>
                    )}

                    {isOfflineManageMode && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedOfflineIds(
                              selectedOfflineIds.length === filteredOfflineTracks.length
                                ? []
                                : filteredOfflineTracks.map((t) => t.id)
                            )
                          }
                          className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white/85 text-[11px] font-semibold cursor-pointer"
                        >
                          {selectedOfflineIds.length === filteredOfflineTracks.length ? 'Clear All' : 'Select All'}
                        </button>
                        {selectedOfflineIds.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setCollectionSourceMode('offline');
                                setNewCollectionName('');
                                setNewCollectionDesc('');
                                setShowNewCollectionModal(true);
                              }}
                              className="px-3.5 py-1.5 rounded-full bg-[#00f2ff]/15 hover:bg-[#00f2ff]/25 border border-[#00f2ff]/35 text-[#00f2ff] text-[11px] font-bold cursor-pointer flex items-center gap-1"
                            >
                              <FolderPlus size={12} />
                              <span>Save ({selectedOfflineIds.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSelectedOffline()}
                              className="px-3.5 py-1.5 rounded-full bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                            >
                              <Trash2 size={12} />
                              <span>Delete ({selectedOfflineIds.length})</span>
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {offlineTracks.length === 0 ? (
              <div className="text-center py-20 text-[#b9cacb] border border-dashed border-white/10 rounded-3xl bg-[#141314]/25 flex flex-col items-center justify-center gap-4">
                <Laptop size={36} className="text-[#a2ff00]/40" />
                <div>
                  <h4 className="font-bold text-white text-sm">No offline tracks yet</h4>
                  <p className="text-xs text-white/50 mt-1 max-w-xs mx-auto">
                    Upload your own MP3/WAV/M4A files directly here to build your offline collection.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => offlineFileInputRef.current?.click()}
                  className="px-5 py-2.5 rounded-full bg-gradient-to-r from-[#a2ff00] to-emerald-500 text-black text-xs font-extrabold flex items-center gap-2 cursor-pointer"
                >
                  <Upload size={14} />
                  <span>Upload Audio Files</span>
                </button>
              </div>
            ) : filteredOfflineTracks.length === 0 ? (
              <div className="text-center py-14 text-white/50 text-xs">
                No offline tracks match your filter.
              </div>
            ) : canDragOffline ? (
              <Reorder.Group
                axis="y"
                values={offlineTracks}
                onReorder={handleReorderOffline}
                className="flex flex-col gap-2.5"
              >
                {offlineTracks.map((track, i) => {
                  const isActive = currentTrack?.id === track.id;
                  const cleanTitle = extractCoreSongTitle(track.title || '', track.artist) || track.title;
                  return (
                    <HandleReorderRow
                      key={track.id}
                      value={track}
                      className={`p-3 rounded-2xl flex items-center justify-between border transition-colors group ${
                        isActive
                          ? 'bg-[#a2ff00]/12 border-[#a2ff00]/30'
                          : 'bg-[#1c1b1c]/50 hover:bg-white/[0.06] border-white/5'
                      }`}
                    >
                      {(onHandlePointerDown) => (
                        <>
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span
                              onPointerDown={onHandlePointerDown}
                              className="p-2 -m-1 text-white/35 group-hover:text-white/80 cursor-grab active:cursor-grabbing shrink-0 touch-none select-none"
                              title="Drag to reorder"
                              aria-label="Drag to reorder"
                            >
                              <GripVertical size={16} />
                            </span>
                            <span className="font-mono text-xs text-white/40 w-6 text-center shrink-0">
                              {String(i + 1).padStart(2, '0')}
                            </span>
                            <div
                              onClick={() => {
                                if (isActive) togglePlay();
                                else playTrack(track, offlineTracks);
                              }}
                              className="flex items-center gap-3.5 cursor-pointer flex-1 min-w-0"
                            >
                              <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-white/10 relative bg-black/40">
                                <img alt={cleanTitle} className="w-full h-full object-cover" src={track.coverUrl} referrerPolicy="no-referrer" />
                                <div className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                                  {isActive && isPlaying ? (
                                    <Pause size={14} fill="currentColor" className="text-white" />
                                  ) : (
                                    <Play size={14} fill="currentColor" className="text-white ml-0.5" />
                                  )}
                                </div>
                              </div>
                              <div className="min-w-0 pr-3">
                                <h4 className={`text-sm font-semibold truncate ${isActive ? 'text-[#a2ff00]' : 'text-white'}`}>
                                  {cleanTitle}
                                </h4>
                                <p className="text-xs text-white/50 mt-0.5 truncate">{track.artist}</p>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={`text-[9px] font-bold font-mono px-2 py-0.5 rounded-full uppercase tracking-wider hidden md:inline-block ${
                              track.isYoutube
                                ? 'text-cyan-300/80 bg-cyan-500/10 border border-cyan-500/20'
                                : 'text-[#a2ff00] bg-[#a2ff00]/10 border border-[#a2ff00]/20'
                            }`}>
                              {track.isYoutube ? 'Saved' : 'Local'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRemoveOfflineTrack(track);
                              }}
                              className="p-2 rounded-full text-white/35 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                              title={track.isYoutube ? 'Remove saved track' : 'Delete upload'}
                            >
                              <Trash2 size={14} />
                            </button>
                            <SongActionsMenu track={track} />
                          </div>
                        </>
                      )}
                    </HandleReorderRow>
                  );
                })}
              </Reorder.Group>
            ) : (
              <div className="flex flex-col gap-2.5">
                {filteredOfflineTracks.map((track, i) => {
                  const isActive = currentTrack?.id === track.id;
                  const checked = selectedOfflineIds.includes(track.id);
                  const cleanTitle = extractCoreSongTitle(track.title || '', track.artist) || track.title;
                  return (
                    <div
                      key={track.id}
                      onClick={() => {
                        if (isOfflineManageMode) {
                          setSelectedOfflineIds((prev) =>
                            prev.includes(track.id) ? prev.filter((id) => id !== track.id) : [...prev, track.id]
                          );
                        } else if (isActive) {
                          togglePlay();
                        } else {
                          playTrack(track, filteredOfflineTracks);
                        }
                      }}
                      className={`p-3 rounded-2xl flex items-center justify-between border transition-all cursor-pointer group ${
                        checked
                          ? 'bg-[#a2ff00]/15 border-[#a2ff00]/45'
                          : isActive
                            ? 'bg-[#a2ff00]/10 border-[#a2ff00]/25'
                            : 'bg-[#1c1b1c]/45 hover:bg-white/[0.06] border-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        {isOfflineManageMode ? (
                          <div className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked ? 'bg-[#a2ff00] border-[#a2ff00] text-black' : 'border-white/25 bg-black/30'
                          }`}>
                            {checked && <Check size={12} strokeWidth={3} />}
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-white/40 w-6 text-center shrink-0">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                        )}
                        <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-white/10 relative bg-black/40">
                          <img alt={cleanTitle} className="w-full h-full object-cover" src={track.coverUrl} referrerPolicy="no-referrer" />
                        </div>
                        <div className="min-w-0 pr-3">
                          <h4 className={`text-sm font-semibold truncate ${isActive ? 'text-[#a2ff00]' : 'text-white'}`}>
                            {cleanTitle}
                          </h4>
                          <p className="text-xs text-white/50 mt-0.5 truncate">{track.artist}</p>
                        </div>
                      </div>
                      {!isOfflineManageMode && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRemoveOfflineTrack(track);
                            }}
                            className="p-2 rounded-full text-white/35 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                          <SongActionsMenu track={track} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
          );
        })()}

        {/* 4. DEMO CATALOG TAB */}
        {activeTab === 'demo' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex flex-col gap-6"
            key="demo-tab"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-4">
              <div>
                <h3 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
                  <span>Demo Catalog Tracks</span>
                  <Sparkles className="text-amber-400" size={22} />
                </h3>
                <p className="text-[10px] text-white/50 font-mono uppercase tracking-widest mt-1">
                  Interactive templates and demonstration placeholder assets
                </p>
              </div>

              {demoTracks.length > 0 && (
                <button
                  onClick={() => playTrack(demoTracks[0], demoTracks)}
                  className="px-6 py-2.5 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 text-black font-extrabold text-xs shadow-[0_4px_15px_rgba(245,158,11,0.25)] hover:scale-[1.03] active:scale-95 transition-all flex items-center gap-2 cursor-pointer self-start"
                >
                  <Play size={12} fill="currentColor" />
                  <span>PLAY ALL DEMOS</span>
                </button>
              )}
            </div>

            {demoTracks.length === 0 ? (
              <div className="text-center py-20 text-[#b9cacb] border border-dashed border-white/5 rounded-3xl bg-[#141314]/20 flex flex-col items-center justify-center gap-4">
                <Sparkles size={36} className="text-amber-400/30 animate-pulse" />
                <div>
                  <h4 className="font-bold text-white text-sm">No demo badges active</h4>
                  <p className="text-xs text-white/50 mt-1 max-w-xs mx-auto">
                    To mark songs as demos, click the three dots context menu next to any local or cloud track and select 'Mark as Demo Track'.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {demoTracks.map((track, i) => {
                  const isActive = currentTrack?.id === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`p-3 rounded-2xl flex items-center justify-between border transition-all duration-200 group ${
                        isActive ? 'bg-amber-400/10 border-amber-400/20' : 'bg-[#1c1b1c]/45 hover:bg-white/5 border-white/5'
                      }`}
                    >
                      <div
                        onClick={() => playTrack(track, demoTracks)}
                        className="flex items-center gap-4 cursor-pointer flex-grow min-w-0"
                      >
                        <span className="font-mono text-xs text-white/40 w-6 text-center shrink-0">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-white/10 relative">
                          <img alt={track.title} className="w-full h-full object-cover" src={track.coverUrl} />
                          <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Play size={14} fill="currentColor" className="text-white" />
                          </div>
                        </div>
                        <div className="truncate pr-4">
                          <h4 className={`text-sm font-semibold truncate ${isActive ? 'text-amber-400' : 'text-white'}`}>{track.title}</h4>
                          <p className="text-xs text-white/50 mt-0.5 truncate">{track.artist}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[8px] text-amber-400 font-extrabold uppercase bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 rounded-full tracking-widest">
                          Demo Template
                        </span>
                        <SongActionsMenu track={track} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add Music directly into Favorites (from Library or PlayMe Music) */}
      <AddMusicToPlaylistModal
        playlist={showAddToFavModal ? virtualFavPlaylist : null}
        mode="favorites"
        onClose={() => setShowAddToFavModal(false)}
      />

      {/* Create New Custom Collection from selected or all Favorites */}
      {showNewCollectionModal && (
        <div
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setShowNewCollectionModal(false)}
        >
          <form
            onSubmit={handleCreateCollectionFromFavorites}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#141318] border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.85)] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-pink-400 font-bold">
                  New Favorite Collection
                </span>
                <h3 className="text-lg font-bold text-white mt-0.5">
                  Save as Custom Folder
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewCollectionModal(false)}
                className="p-2 rounded-full text-white/50 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-white/55">
              {collectionSourceMode === 'offline'
                ? selectedOfflineIds.length > 0
                  ? `Saving ${selectedOfflineIds.length} selected offline track${selectedOfflineIds.length === 1 ? '' : 's'} into a new folder.`
                  : `Saving all ${offlineTracks.length} offline track${offlineTracks.length === 1 ? '' : 's'} into a new folder.`
                : selectedFavIds.length > 0
                  ? `Saving ${selectedFavIds.length} selected track${selectedFavIds.length === 1 ? '' : 's'} into a new folder.`
                  : favoriteTracks.length > 0
                    ? `Saving all ${favoriteTracks.length} favorite track${favoriteTracks.length === 1 ? '' : 's'} into a new folder.`
                    : 'Create an empty favorite folder to organize your songs.'}
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-mono uppercase tracking-wider text-white/50 block mb-1.5">
                  Collection Name
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="e.g. Late Night Favorites, Gym Heat..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/12 focus:border-pink-400/60 text-sm text-white placeholder-white/35 outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase tracking-wider text-white/50 block mb-1.5">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={newCollectionDesc}
                  onChange={(e) => setNewCollectionDesc(e.target.value)}
                  placeholder="Short note about this mood or list"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/12 focus:border-white/25 text-xs text-white placeholder-white/35 outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewCollectionModal(false)}
                className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white/80 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newCollectionName.trim() || isCreatingCollection}
                className="px-5 py-2 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 hover:brightness-110 text-xs font-bold text-white cursor-pointer disabled:opacity-45"
              >
                {isCreatingCollection ? 'Saving...' : 'Create Collection'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
