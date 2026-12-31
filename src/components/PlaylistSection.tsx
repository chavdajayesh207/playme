import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Play,
  Shuffle,
  Pencil,
  Trash2,
  GripVertical,
  ArrowLeft,
  Music4,
  ListMusic,
  X,
} from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import { useAudioPlayer } from './AudioPlayerContext';
import { CustomPlaylist, Track } from '../types';
import { SongActionsMenu } from './SongActionsMenu';
import { PlaylistEditorModal } from './PlaylistEditorModal';
import { AddMusicToPlaylistModal } from './AddMusicToPlaylistModal';

interface PlaylistTrackRowProps {
  track: Track;
  idx: number;
  isActive: boolean;
  showFallback: boolean;
  onPlay: () => void;
  onImgError: () => void;
  onRemove: () => void;
}

const PlaylistTrackRow: React.FC<PlaylistTrackRowProps> = ({
  track,
  idx,
  isActive,
  showFallback,
  onPlay,
  onImgError,
  onRemove,
}) => {
  const dragControls = useDragControls();
  return (
    <Reorder.Item
      value={track}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{
        scale: 1.02,
        boxShadow: '0 12px 32px rgba(0,242,255,0.2)',
        zIndex: 30,
      }}
      className={`p-3 rounded-2xl border flex items-center gap-3 transition-colors group ${
        isActive
          ? 'bg-[#00f2ff]/10 border-[#00f2ff]/35'
          : 'bg-[#1c1b1c]/50 hover:bg-white/[0.06] border-white/10'
      }`}
    >
      <div
        onPointerDown={(e) => {
          e.preventDefault();
          dragControls.start(e);
        }}
        className="text-white/35 hover:text-[#00f2ff] cursor-grab active:cursor-grabbing p-2 -m-1 shrink-0 transition-colors touch-none select-none"
        title="Drag to reorder"
        aria-label="Drag to reorder"
      >
        <GripVertical size={16} />
      </div>

      <span className="font-mono text-[11px] text-white/35 w-5 text-center shrink-0">
        {String(idx + 1).padStart(2, '0')}
      </span>

      <div
        onClick={onPlay}
        className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
      >
        <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-white/10 relative bg-[#141318] flex items-center justify-center">
          {showFallback ? (
            <Music4 size={16} className="text-white/30" />
          ) : (
            <img
              src={track.coverUrl}
              alt={track.title}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
              draggable={false}
              onError={onImgError}
            />
          )}
          <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Play size={14} fill="currentColor" className="text-white" />
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <h4
            className={`text-sm font-semibold truncate ${
              isActive ? 'text-[#00f2ff]' : 'text-white'
            }`}
          >
            {track.title}
          </h4>
          <p className="text-xs text-white/50 truncate mt-0.5">{track.artist}</p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <SongActionsMenu track={track} />
        <button
          type="button"
          onClick={onRemove}
          className="p-2 rounded-full text-white/35 hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
          title="Remove from playlist"
        >
          <X size={15} />
        </button>
      </div>
    </Reorder.Item>
  );
};

interface PlaylistSectionProps {
  selectedPlaylistId: string | null;
  onSelectPlaylist: (id: string | null) => void;
  title?: string;
  subtitle?: string;
  externalCreateTrigger?: number;
}

export const PlaylistSection: React.FC<PlaylistSectionProps> = ({
  selectedPlaylistId,
  onSelectPlaylist,
  title = 'Your Playlists',
  subtitle = 'Drag cards to rearrange • click to manage songs',
  externalCreateTrigger,
}) => {
  const {
    playlists,
    allTracks,
    favoriteTracks,
    queue,
    currentTrack,
    playTrack,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    reorderPlaylists,
    removeTrackFromPlaylist,
    setPlaylistTrackOrder,
  } = useAudioPlayer();

  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    playlist?: CustomPlaylist;
  }>({ open: false, mode: 'create' });

  const [addMusicPlaylistId, setAddMusicPlaylistId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (externalCreateTrigger && externalCreateTrigger > 0) {
      setEditorState({ open: true, mode: 'create' });
    }
  }, [externalCreateTrigger]);

  const trackById = useMemo(() => {
    const map = new Map<string, Track>();
    favoriteTracks.forEach((t) => { if (t?.id) map.set(t.id, t); });
    queue.forEach((t) => { if (t?.id) map.set(t.id, t); });
    if (currentTrack?.id) map.set(currentTrack.id, currentTrack);
    // Live allTracks last so offline/local tracks keep active blob URLs when available
    allTracks.forEach((t) => { if (t?.id) map.set(t.id, t); });
    return map;
  }, [allTracks, favoriteTracks, queue, currentTrack]);

  const resolvePlaylistTracks = (pl: CustomPlaylist): Track[] => {
    const embedded = new Map<string, Track>();
    (pl.tracks || []).forEach((t) => { if (t?.id) embedded.set(t.id, t); });
    const ids = pl.trackIds.length > 0 ? pl.trackIds : (pl.tracks || []).map((t) => t.id);
    return ids
      .map((id) => {
        const live = trackById.get(id);
        const saved = embedded.get(id);
        // Prefer live offline track URL if available, otherwise embedded snapshot preserves full metadata
        if (live?.isOffline) return live;
        return saved || live;
      })
      .filter((t): t is Track => Boolean(t));
  };

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId) || null,
    [playlists, selectedPlaylistId]
  );

  // If the selected playlist was deleted externally, exit detail view cleanly
  useEffect(() => {
    if (selectedPlaylistId && !activePlaylist) {
      onSelectPlaylist(null);
    }
  }, [selectedPlaylistId, activePlaylist, onSelectPlaylist]);

  // Preserve exact playlist trackIds order!
  const activePlaylistTracks = useMemo(() => {
    if (!activePlaylist) return [];
    return resolvePlaylistTracks(activePlaylist);
  }, [activePlaylist, trackById]);

  const addMusicPlaylist = useMemo(
    () => playlists.find((p) => p.id === addMusicPlaylistId) || null,
    [playlists, addMusicPlaylistId]
  );

  const handleSaveEditor = async (name: string, description: string) => {
    if (editorState.mode === 'create') {
      const newId = await createPlaylist(name, description);
      if (newId) onSelectPlaylist(newId);
    } else if (editorState.playlist) {
      await updatePlaylist(editorState.playlist.id, name, description);
    }
  };

  const handleDelete = (pl: CustomPlaylist, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (window.confirm(`Delete playlist "${pl.name}"? Your songs will stay safe in your library.`)) {
      if (selectedPlaylistId === pl.id) onSelectPlaylist(null);
      deletePlaylist(pl.id);
    }
  };

  const handleCardDragStart = (e: React.DragEvent, id: string) => {
    setDraggingId(id);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', id);
    } catch {
      // ignore restricted environments
    }
  };

  const handleCardDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggingId && draggingId !== targetId && dragOverId !== targetId) {
      setDragOverId(targetId);
    }
  };

  const handleCardDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = draggingId || e.dataTransfer.getData('text/plain');
    setDraggingId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;

    const fromIndex = playlists.findIndex((p) => p.id === sourceId);
    const toIndex = playlists.findIndex((p) => p.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const reordered = [...playlists];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    void reorderPlaylists(reordered);
  };

  const handleCardDragEnd = () => {
    setDraggingId(null);
    setDragOverId(null);
  };

  const handlePlayAll = (tracks: Track[]) => {
    if (tracks.length > 0) playTrack(tracks[0], tracks);
  };

  const handleShufflePlay = (tracks: Track[]) => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0], shuffled);
  };

  const getPlaylistCover = (pl: CustomPlaylist): string | undefined => {
    if (pl.coverUrl) return pl.coverUrl;
    const resolved = resolvePlaylistTracks(pl);
    for (const t of resolved) {
      if (t.coverUrl && !brokenImages[t.id]) return t.coverUrl;
    }
    return undefined;
  };

  const handleReorderTracks = (reorderedTracks: Track[]) => {
    if (!activePlaylist) return;
    const presentIds = reorderedTracks.map((t) => t.id);
    // Preserve any unresolved track IDs (e.g. not yet loaded) at the end
    const presentSet = new Set(presentIds);
    const missingIds = activePlaylist.trackIds.filter((id) => !presentSet.has(id));
    void setPlaylistTrackOrder(activePlaylist.id, [...presentIds, ...missingIds]);
  };

  return (
    <div className="flex flex-col gap-5">
      {!activePlaylist ? (
        <>
          {/* Section Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-label-mono text-[11px] text-[#00f2ff] font-bold uppercase tracking-widest flex items-center gap-2">
                <ListMusic size={14} />
                <span>
                  {title} ({playlists.length})
                </span>
              </h3>
              <p className="text-[11px] text-white/40 mt-0.5">{subtitle}</p>
            </div>

            <button
              type="button"
              onClick={() => setEditorState({ open: true, mode: 'create' })}
              className="px-4 py-2 rounded-full bg-gradient-to-r from-[#00f2ff]/15 to-pink-500/15 hover:from-[#00f2ff]/25 hover:to-pink-500/25 text-white border border-[#00f2ff]/35 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-[0_0_20px_rgba(0,242,255,0.1)]"
            >
              <Plus size={14} className="text-[#00f2ff]" />
              <span>New Playlist</span>
            </button>
          </div>

          {playlists.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-white/10 bg-[#141314]/30 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4 text-center sm:text-left">
                <div className="w-12 h-12 rounded-2xl bg-[#00f2ff]/10 border border-[#00f2ff]/20 flex items-center justify-center text-[#00f2ff] shrink-0">
                  <ListMusic size={22} />
                </div>
                <div>
                  <p className="text-sm font-bold text-white">Create your first custom playlist</p>
                  <p className="text-xs text-white/50 mt-0.5">
                    Add local & YouTube Music songs, rename playlists, and drag to arrange positions.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditorState({ open: true, mode: 'create' })}
                className="px-5 py-2 rounded-full bg-[#00f2ff] text-[#00363a] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 active:scale-95 shrink-0"
              >
                <Plus size={14} />
                <span>Create Playlist</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {playlists.map((pl) => {
                const coverUrl = getPlaylistCover(pl);
                const plTracks = resolvePlaylistTracks(pl);
                const isDragging = draggingId === pl.id;
                const isOver = dragOverId === pl.id;

                return (
                  <div
                    key={pl.id}
                    draggable
                    onDragStart={(e) => handleCardDragStart(e, pl.id)}
                    onDragOver={(e) => handleCardDragOver(e, pl.id)}
                    onDragLeave={() => {
                      if (dragOverId === pl.id) setDragOverId(null);
                    }}
                    onDrop={(e) => handleCardDrop(e, pl.id)}
                    onDragEnd={handleCardDragEnd}
                    onClick={() => onSelectPlaylist(pl.id)}
                    className={`p-3.5 rounded-2xl transition-all duration-200 cursor-pointer flex items-center gap-4 h-[116px] relative overflow-hidden group border select-none ${
                      isOver
                        ? 'bg-[#00f2ff]/12 border-[#00f2ff] scale-[1.02] shadow-[0_0_28px_rgba(0,242,255,0.28)]'
                        : isDragging
                          ? 'opacity-45 border-pink-500/50 scale-[0.98] bg-[#1c1b1c]/60'
                          : 'bg-[#1c1b1c]/50 hover:bg-white/[0.06] border-white/10 hover:border-[#00f2ff]/40 shadow-lg hover:-translate-y-0.5'
                    }`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-tr from-[#00f2ff]/5 via-transparent to-pink-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

                    {/* Left Info */}
                    <div className="flex-1 flex flex-col justify-between h-full min-w-0 z-[2]">
                      <div className="flex items-center gap-1.5">
                        <span
                          title="Drag to reorder playlist"
                          className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-white/40 hover:text-[#00f2ff] flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0 transition-colors"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <GripVertical size={14} />
                        </span>

                        <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditorState({ open: true, mode: 'edit', playlist: pl });
                            }}
                            title="Rename / Edit playlist"
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-[#00f2ff]/20 text-white/60 hover:text-[#00f2ff] transition-colors cursor-pointer"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => handleDelete(pl, e)}
                            title="Delete playlist"
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/60 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                          {plTracks.length > 0 && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePlayAll(plTracks);
                              }}
                              title="Play playlist"
                              className="p-1.5 rounded-lg bg-pink-500/15 hover:bg-pink-500 text-pink-300 hover:text-white transition-colors cursor-pointer"
                            >
                              <Play size={11} fill="currentColor" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <h4 className="font-headline text-xs font-bold text-white uppercase tracking-wide group-hover:text-[#00f2ff] transition-colors truncate">
                          {pl.name}
                        </h4>
                        <span className="text-[10px] font-mono text-white/45 block truncate mt-0.5">
                          {pl.trackIds.length} track{pl.trackIds.length === 1 ? '' : 's'}
                          {pl.description ? ` · ${pl.description}` : ''}
                        </span>
                      </div>
                    </div>

                    {/* Right Rotated Cover Sleeve */}
                    <div className="relative w-20 h-20 shrink-0 overflow-hidden rounded-xl border border-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.45)] transition-all duration-300 transform rotate-[5deg] group-hover:scale-105 group-hover:rotate-[2deg] bg-[#141318] flex items-center justify-center">
                      {coverUrl ? (
                        <img
                          src={coverUrl}
                          alt={pl.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                          draggable={false}
                        />
                      ) : (
                        <ListMusic size={24} className="text-[#00f2ff]/40" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Opened Playlist Detail View */
        <div className="flex flex-col gap-5 animate-fade-in">
          <div className="glass-dark-mav p-5 md:p-6 rounded-3xl border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-5 relative overflow-hidden">
            <div className="absolute -top-20 -right-20 w-56 h-56 rounded-full bg-[#00f2ff]/10 blur-3xl pointer-events-none" />

            <div className="flex items-center gap-4 min-w-0 relative z-10">
              <button
                type="button"
                onClick={() => onSelectPlaylist(null)}
                className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white cursor-pointer border border-white/10 transition-all shrink-0"
                title="Back to Playlists"
              >
                <ArrowLeft size={16} />
              </button>

              <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl overflow-hidden shrink-0 border border-white/10 bg-[#141318] flex items-center justify-center shadow-lg">
                {getPlaylistCover(activePlaylist) ? (
                  <img
                    src={getPlaylistCover(activePlaylist)}
                    alt={activePlaylist.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <ListMusic size={28} className="text-[#00f2ff]/60" />
                )}
              </div>

              <div className="min-w-0">
                <span className="text-[9px] font-mono uppercase tracking-widest text-[#00f2ff] font-bold">
                  Custom Playlist • Drag songs to reorder
                </span>
                <h3 className="text-xl md:text-2xl font-black text-white truncate mt-0.5">
                  {activePlaylist.name}
                </h3>
                <p className="text-xs text-white/55 truncate mt-0.5">
                  {activePlaylist.description || 'No description'} ·{' '}
                  {activePlaylist.trackIds.length > activePlaylistTracks.length
                    ? `${activePlaylistTracks.length} of ${activePlaylist.trackIds.length} tracks`
                    : `${activePlaylistTracks.length} track${activePlaylistTracks.length === 1 ? '' : 's'}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 relative z-10">
              <button
                type="button"
                onClick={() => setAddMusicPlaylistId(activePlaylist.id)}
                className="px-4 py-2 rounded-full bg-gradient-to-r from-[#00f2ff] to-cyan-400 text-[#00363a] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 active:scale-95 transition-all"
              >
                <Plus size={14} />
                <span>Add Music</span>
              </button>

              {activePlaylistTracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => handlePlayAll(activePlaylistTracks)}
                    className="px-4 py-2 rounded-full bg-pink-500 hover:bg-pink-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <Play size={12} fill="currentColor" />
                    <span>Play</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShufflePlay(activePlaylistTracks)}
                    className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-white/80 hover:text-white border border-white/10 cursor-pointer transition-all"
                    title="Shuffle playlist"
                  >
                    <Shuffle size={14} />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  setEditorState({ open: true, mode: 'edit', playlist: activePlaylist })
                }
                className="p-2 rounded-full bg-white/5 hover:bg-[#00f2ff]/15 text-white/70 hover:text-[#00f2ff] border border-white/10 cursor-pointer transition-all"
                title="Edit playlist name / description"
              >
                <Pencil size={14} />
              </button>

              <button
                type="button"
                onClick={(e) => handleDelete(activePlaylist, e)}
                className="p-2 rounded-full bg-white/5 hover:bg-rose-500/20 text-white/70 hover:text-rose-400 border border-white/10 cursor-pointer transition-all"
                title="Delete playlist"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          {activePlaylistTracks.length === 0 ? (
            <div className="py-16 px-4 text-center rounded-3xl border border-dashed border-white/10 bg-[#141314]/30 flex flex-col items-center gap-3">
              <Music4 size={32} className="text-white/25" />
              <p className="text-sm font-bold text-white">This playlist is empty</p>
              <p className="text-xs text-white/50 max-w-sm">
                Add songs from your offline library or search YouTube Music directly into this playlist.
              </p>
              <button
                type="button"
                onClick={() => setAddMusicPlaylistId(activePlaylist.id)}
                className="mt-2 px-5 py-2 rounded-full bg-[#00f2ff] text-[#00363a] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 active:scale-95"
              >
                <Plus size={14} />
                <span>Add Music</span>
              </button>
            </div>
          ) : (
            <Reorder.Group
              axis="y"
              values={activePlaylistTracks}
              onReorder={handleReorderTracks}
              className="flex flex-col gap-2.5"
            >
              {activePlaylistTracks.map((track, idx) => {
                const isActive = currentTrack?.id === track.id;
                const showFallback = !track.coverUrl || brokenImages[track.id];

                return (
                  <PlaylistTrackRow
                    key={track.id}
                    track={track}
                    idx={idx}
                    isActive={isActive}
                    showFallback={showFallback}
                    onPlay={() => playTrack(track, activePlaylistTracks)}
                    onImgError={() => setBrokenImages((prev) => ({ ...prev, [track.id]: true }))}
                    onRemove={() => removeTrackFromPlaylist(activePlaylist.id, track.id)}
                  />
                );
              })}
            </Reorder.Group>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      <PlaylistEditorModal
        isOpen={editorState.open}
        mode={editorState.mode}
        initialName={editorState.playlist?.name}
        initialDescription={editorState.playlist?.description}
        onClose={() => setEditorState({ open: false, mode: 'create' })}
        onSave={handleSaveEditor}
      />

      {/* Add Music Directly Modal */}
      <AddMusicToPlaylistModal
        playlist={addMusicPlaylist}
        onClose={() => setAddMusicPlaylistId(null)}
      />
    </div>
  );
};
