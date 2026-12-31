import React, { useState } from 'react';
import { motion, AnimatePresence, Reorder, useDragControls } from 'motion/react';
import { GripVertical, ListMusic, Music2, Play, Save, Trash2, X } from 'lucide-react';
import { useAudioPlayer } from './AudioPlayerContext';
import type { Track } from '../types';

interface QueueDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

function fmtDur(sec?: number) {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const QueueRow: React.FC<{
  track: Track;
  isCurrent: boolean;
  onPlay: () => void;
  onRemove: () => void;
}> = ({ track, isCurrent, onPlay, onRemove }) => {
  const dragControls = useDragControls();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <Reorder.Item
      value={track}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{
        scale: 1.02,
        boxShadow: '0 12px 32px rgba(236, 72, 153, 0.25)',
        zIndex: 50,
      }}
      className={`group flex items-center gap-2.5 p-2.5 rounded-2xl border select-none transition-colors ${
        isCurrent
          ? 'bg-pink-500/15 border-pink-500/35'
          : 'bg-[#13101a]/90 border-white/[0.06] hover:bg-white/[0.07]'
      }`}
    >
      {/* Drag handle */}
      <div
        onPointerDown={(e) => dragControls.start(e)}
        className="p-1 text-white/30 hover:text-pink-300 cursor-grab active:cursor-grabbing touch-none shrink-0"
        title="Drag to reorder"
      >
        <GripVertical size={16} />
      </div>

      {/* Artwork / Play */}
      <button
        onClick={onPlay}
        className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-gradient-to-br from-pink-500/20 to-purple-600/20 border border-white/10 cursor-pointer flex items-center justify-center"
        title="Play now"
      >
        {track.coverUrl && !imgFailed ? (
          <img
            src={track.coverUrl}
            alt=""
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover pointer-events-none"
          />
        ) : (
          <Music2 size={18} className="text-pink-300/60" />
        )}
        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <Play size={14} className="text-white fill-current ml-0.5" />
        </div>
      </button>

      {/* Track meta (tap to play; drag exclusively via the grip handle so mobile scrolling stays smooth) */}
      <div
        className="flex-1 min-w-0 cursor-pointer"
        onClick={onPlay}
      >
        <div className="flex items-center gap-1.5">
          <p className={`text-xs font-bold truncate ${isCurrent ? 'text-pink-300' : 'text-white'}`}>
            {track.title}
          </p>
          {isCurrent && (
            <span className="text-[8px] font-mono uppercase px-1.5 py-0.5 rounded bg-pink-500/25 text-pink-300 shrink-0">
              Playing
            </span>
          )}
        </div>
        <p className="text-[11px] text-white/45 truncate">
          {track.artist}{track.duration ? ` · ${fmtDur(track.duration)}` : ''}
        </p>
      </div>

      {/* Remove */}
      {!isCurrent && (
        <button
          onClick={onRemove}
          className="p-1.5 rounded-lg text-white/35 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
          title="Remove from queue"
        >
          <X size={14} />
        </button>
      )}
    </Reorder.Item>
  );
};

export const QueueDrawer: React.FC<QueueDrawerProps> = ({ isOpen, onClose }) => {
  const {
    currentTrack,
    queue,
    playTrack,
    removeFromQueue,
    setQueueOrder,
    clearQueue,
    saveQueueAsPlaylist,
  } = useAudioPlayer();

  const [showSave, setShowSave] = useState(false);
  const [playlistName, setPlaylistName] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleReorder = (newOrder: Track[]) => {
    setQueueOrder(newOrder);
  };

  const handleSave = () => {
    const clean = playlistName.trim();
    if (!clean) return;
    const count = queue.length;
    saveQueueAsPlaylist(clean);
    setPlaylistName('');
    setShowSave(false);
    setSavedMsg(`Saved "${clean}" (${count} track${count === 1 ? '' : 's'}) to Library!`);
    setTimeout(() => setSavedMsg(null), 3000);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[140] bg-black/60 backdrop-blur-sm flex justify-end"
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full bg-[#0d0a12]/96 backdrop-blur-lg border-l border-white/10 shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <ListMusic className="w-5 h-5 text-pink-400" />
                <div>
                  <h3 className="text-white font-bold text-base">Music Queue</h3>
                  <p className="text-[11px] text-white/45">
                    {queue.length} {queue.length === 1 ? 'track' : 'tracks'} · drag to reorder
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowSave((v) => !v)}
                  disabled={queue.length === 0}
                  className="p-2 rounded-xl bg-white/5 hover:bg-pink-500/20 text-white/70 hover:text-pink-300 disabled:opacity-30 transition-colors cursor-pointer"
                  title="Save queue as playlist"
                >
                  <Save size={16} />
                </button>
                <button
                  onClick={clearQueue}
                  disabled={queue.length <= 1}
                  className="p-2 rounded-xl bg-white/5 hover:bg-red-500/20 text-white/70 hover:text-red-300 disabled:opacity-30 transition-colors cursor-pointer"
                  title="Clear upcoming queue"
                >
                  <Trash2 size={16} />
                </button>
                <button
                  onClick={onClose}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Save as playlist inline form */}
            <AnimatePresence>
              {showSave && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="px-5 py-3 border-b border-white/10 bg-pink-500/5 overflow-hidden"
                >
                  <div className="flex gap-2">
                    <input
                      value={playlistName}
                      onChange={(e) => setPlaylistName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                      placeholder="New playlist name..."
                      className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-white/35 outline-none focus:border-pink-500/50"
                      autoFocus
                    />
                    <button
                      onClick={handleSave}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {savedMsg && (
              <div className="mx-5 mt-3 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
                {savedMsg}
              </div>
            )}

            {/* Drag-and-Drop Queue list */}
            <div className="flex-1 overflow-y-auto px-4 py-4 custom-scrollbar">
              {queue.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-white/40 gap-2 py-12">
                  <ListMusic size={34} className="text-pink-500/30" />
                  <p className="text-sm font-medium">Your queue is empty</p>
                  <p className="text-xs text-white/30">Play a song or add related tracks to start queuing.</p>
                </div>
              ) : (
                <Reorder.Group
                  axis="y"
                  values={queue}
                  onReorder={handleReorder}
                  className="space-y-1.5"
                >
                  {queue.map((track) => (
                    <QueueRow
                      key={track.id}
                      track={track}
                      isCurrent={currentTrack?.id === track.id}
                      onPlay={() => playTrack(track, queue)}
                      onRemove={() => removeFromQueue(track.id)}
                    />
                  ))}
                </Reorder.Group>
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
