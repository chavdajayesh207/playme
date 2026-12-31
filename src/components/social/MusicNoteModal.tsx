import React, { useState, useEffect } from 'react';
import { X, Music, Radio, Search, Trash2, Loader2, Check } from 'lucide-react';
import { motion } from 'motion/react';
import { useAudioPlayer } from '../AudioPlayerContext';
import { searchYoutubeMusic } from '../../lib/youtube';
import type { Track } from '../../types';
import { saveMusicNote, deleteMusicNote, type MusicNote } from './storiesApi';

interface MusicNoteModalProps {
  existingNote: MusicNote | null;
  onClose: () => void;
  onSaved: () => void;
}

export const MusicNoteModal: React.FC<MusicNoteModalProps> = ({ existingNote, onClose, onSaved }) => {
  const { currentTrack, isPlaying, allTracks } = useAudioPlayer();
  const [noteText, setNoteText] = useState(existingNote?.noteText || '');
  const [selectedTrack, setSelectedTrack] = useState<MusicNote['track'] | null>(
    existingNote?.track || (currentTrack ? {
      id: currentTrack.id,
      title: currentTrack.title,
      artist: currentTrack.artist,
      coverUrl: currentTrack.coverUrl,
      youtubeId: currentTrack.youtubeId,
      url: currentTrack.url,
      duration: currentTrack.duration,
    } : null)
  );
  const [isLive, setIsLive] = useState(existingNote ? existingNote.isLive : isPlaying);
  const [searchQ, setSearchQ] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!showPicker) return;
    const q = searchQ.trim();
    if (!q) {
      setResults(allTracks.slice(0, 12));
      setSearching(false);
      return;
    }
    const localMatches = allTracks.filter(
      (t) =>
        (t.title || '').toLowerCase().includes(q.toLowerCase()) ||
        (t.artist || '').toLowerCase().includes(q.toLowerCase())
    );
    if (localMatches.length > 0) setResults(localMatches.slice(0, 10));
    setSearching(true);
    const timer = setTimeout(() => {
      searchYoutubeMusic(q)
        .then((res) => {
          setResults(res?.slice(0, 15) || localMatches);
          setSearching(false);
        })
        .catch(() => {
          setResults(localMatches);
          setSearching(false);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQ, showPicker, allTracks]);

  const handleSave = async () => {
    if (!noteText.trim() && !selectedTrack) {
      setErr('Write a short note or pick a song.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      await saveMusicNote({ noteText: noteText.trim(), track: selectedTrack, isLive });
      onSaved();
      onClose();
    } catch (e: any) {
      setErr(e.message || 'Could not save music note.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      await deleteMusicNote();
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[140] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.94, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 12 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-[#11131f] border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h3 className="text-white font-bold text-base flex items-center gap-2">
              <Radio size={16} className="text-pink-400" />
              <span>Music Note</span>
            </h3>
            <p className="text-[11px] text-white/45">Share what you’re listening to for 24h.</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full text-white/40 hover:text-white hover:bg-white/10 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label className="text-[10px] font-mono uppercase tracking-widest text-white/50 font-bold block mb-1.5">
              Short Thought (optional)
            </label>
            <input
              type="text"
              maxLength={80}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Currently vibing to..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white placeholder-white/35 focus:outline-hidden focus:border-pink-500"
            />
            <span className="text-[10px] text-white/35 mt-1 block text-right">{noteText.length}/80</span>
          </div>

          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center gap-3">
            {selectedTrack?.coverUrl ? (
              <img src={selectedTrack.coverUrl} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/10" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-pink-500/20 to-purple-600/20 flex items-center justify-center shrink-0">
                <Music size={18} className="text-pink-400" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate">{selectedTrack ? selectedTrack.title : 'No song selected'}</p>
              <p className="text-[11px] text-white/50 truncate">{selectedTrack ? selectedTrack.artist : 'Choose a track to share'}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowPicker((v) => !v)}
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer shrink-0"
            >
              {showPicker ? 'Hide' : selectedTrack ? 'Change' : 'Pick Song'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsLive((v) => !v)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 border cursor-pointer transition-all ${
                isLive
                  ? 'bg-pink-500/20 text-pink-300 border-pink-500/40'
                  : 'bg-white/5 text-white/50 border-white/10 hover:text-white'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-pink-500 animate-pulse' : 'bg-white/30'}`} />
              <span>{isLive ? 'LIVE Listening Status' : 'Mark as LIVE'}</span>
            </button>

            {selectedTrack && (
              <button
                type="button"
                onClick={() => setSelectedTrack(null)}
                className="text-[11px] text-white/40 hover:text-rose-400 cursor-pointer"
              >
                Remove song
              </button>
            )}
          </div>

          {showPicker && (
            <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2.5">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-white/40" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search PlayMe Music..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-white/35 focus:outline-hidden focus:border-pink-500"
                />
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1">
                {searching && (
                  <div className="py-3 text-center text-pink-400 text-xs flex items-center justify-center gap-2">
                    <Loader2 size={14} className="animate-spin" /> Searching...
                  </div>
                )}
                {results.map((t) => {
                  const active = selectedTrack?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTrack({
                          id: t.id,
                          title: t.title,
                          artist: t.artist,
                          coverUrl: t.coverUrl,
                          youtubeId: t.youtubeId,
                          url: t.url,
                          duration: t.duration,
                        });
                        setShowPicker(false);
                      }}
                      className={`w-full p-2 rounded-xl flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                        active ? 'bg-pink-500/20' : 'hover:bg-white/10'
                      }`}
                    >
                      <img src={t.coverUrl} alt="" className="w-8 h-8 rounded-lg object-cover shrink-0" referrerPolicy="no-referrer" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{t.title}</p>
                        <p className="text-[10px] text-white/45 truncate">{t.artist}</p>
                      </div>
                      {active && <Check size={14} className="text-pink-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {err && <p className="text-xs text-rose-400">{err}</p>}
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-2 bg-black/25">
          {existingNote ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleClear}
              className="px-3.5 py-2 rounded-full text-xs font-semibold text-rose-400 hover:bg-rose-500/15 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 size={13} /> Clear
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full text-xs font-semibold text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2 rounded-full text-xs font-bold bg-gradient-to-r from-pink-500 to-purple-600 text-white hover:brightness-110 active:scale-95 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Sharing...' : 'Share Note'}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
