import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Music, Radio } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { getSocket } from '../../lib/socket';
import { useAudioPlayer } from '../AudioPlayerContext';
import { useSocial } from './SocialContext';
import {
  fetchStories,
  fetchMusicNotes,
  type StoryGroup,
  type StoryItem,
  type MusicNote,
} from './storiesApi';
import { StoryCreatorModal } from './StoryCreatorModal';
import { StoryViewerModal } from './StoryViewerModal';
import { MusicNoteModal } from './MusicNoteModal';

export const StoriesRail: React.FC = () => {
  const { me, isAuthenticated } = useSocial();
  const { playTrack } = useAudioPlayer();

  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [notes, setNotes] = useState<MusicNote[]>([]);
  const [showCreator, setShowCreator] = useState(false);
  const [repostStory, setRepostStory] = useState<StoryItem | null>(null);
  const [viewerGroupIdx, setViewerGroupIdx] = useState<number | null>(null);
  const [showNoteModal, setShowNoteModal] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const [sRes, nRes] = await Promise.all([fetchStories(), fetchMusicNotes()]);
      setGroups(sRes.groups || []);
      setNotes(nRes.notes || []);
    } catch {
      // ignore transient network errors
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const openCreator = () => setShowCreator(true);
    window.addEventListener('playme-open-story-creator', openCreator);
    return () => window.removeEventListener('playme-open-story-creator', openCreator);
  }, []);

  useEffect(() => {
    const s = getSocket();
    if (!s) return;
    const refresh = () => { loadAll(); };
    s.on('story_created', refresh);
    s.on('story_mentioned', refresh);
    s.on('story_deleted', refresh);
    s.on('story_updated', refresh);
    s.on('story_reaction', refresh);
    s.on('story_viewed', refresh);
    s.on('note_updated', refresh);
    return () => {
      s.off('story_created', refresh);
      s.off('story_mentioned', refresh);
      s.off('story_deleted', refresh);
      s.off('story_updated', refresh);
      s.off('story_reaction', refresh);
      s.off('story_viewed', refresh);
      s.off('note_updated', refresh);
    };
  }, [loadAll]);

  const myGroupIdx = groups.findIndex((g) => g.isMe);
  const myGroup = myGroupIdx >= 0 ? groups[myGroupIdx] : null;
  const otherGroups = groups.filter((g) => !g.isMe);
  const myNote = notes.find((n) => n.userId === me?.id) || null;
  const friendNotes = notes.filter((n) => n.userId !== me?.id);

  const handlePlayNote = (note: MusicNote) => {
    if (!note.track) return;
    playTrack({
      id: note.track.id || `yt-${note.track.youtubeId}`,
      title: note.track.title,
      artist: note.track.artist,
      album: 'Music Note',
      duration: note.track.duration || 180,
      url: note.track.url || (note.track.youtubeId ? `https://www.youtube.com/watch?v=${note.track.youtubeId}` : ''),
      coverUrl: note.track.coverUrl || '',
      genre: 'Music',
      isYoutube: Boolean(note.track.youtubeId),
      youtubeId: note.track.youtubeId,
    });
  };

  if (!isAuthenticated) return null;

  return (
    <div className="px-3 pb-2.5 pt-1 border-b border-white/[0.06] space-y-2">
      {/* Stories Horizontal Strip */}
      <div className="flex items-center gap-3 overflow-x-auto scrollbar-none pb-1">
        {/* Your Story */}
        <div className="flex flex-col items-center gap-1 shrink-0 w-[58px]">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (myGroup && myGroupIdx >= 0) setViewerGroupIdx(myGroupIdx);
                else setShowCreator(true);
              }}
              className={`w-[50px] h-[50px] rounded-full p-[2px] cursor-pointer transition-transform hover:scale-105 ${
                myGroup
                  ? 'bg-gradient-to-tr from-pink-500 via-fuchsia-500 to-purple-500'
                  : 'bg-white/15'
              }`}
              title={myGroup ? 'View your story' : 'Add a story'}
            >
              <div className="w-full h-full rounded-full overflow-hidden bg-[#121626] border-2 border-[#0a0c14] flex items-center justify-center">
                {me?.avatarUrl ? (
                  <img src={me.avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs font-bold text-white">
                    {(me?.displayName || 'Y')[0].toUpperCase()}
                  </span>
                )}
              </div>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowCreator(true);
              }}
              title="Create story"
              className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 text-white border-2 border-[#0a0c14] flex items-center justify-center cursor-pointer hover:scale-110 transition-transform"
            >
              <Plus size={11} strokeWidth={3} />
            </button>
          </div>
          <span className="text-[10px] text-white/65 truncate w-full text-center">
            {myGroup ? 'Your Story' : 'Add Story'}
          </span>
        </div>

        {/* Friends' Stories */}
        {otherGroups.map((g) => {
          const globalIdx = groups.findIndex((x) => x.userId === g.userId);
          return (
            <button
              key={g.userId}
              type="button"
              onClick={() => setViewerGroupIdx(globalIdx)}
              className={`flex flex-col items-center gap-1 shrink-0 w-[58px] cursor-pointer group ${
                g.isMuted ? 'opacity-45' : ''
              }`}
            >
              <div
                className={`w-[50px] h-[50px] rounded-full p-[2px] transition-transform group-hover:scale-105 ${
                  g.hasUnseen
                    ? 'bg-gradient-to-tr from-pink-500 via-fuchsia-500 to-purple-500 shadow-[0_0_14px_rgba(236,72,153,0.4)]'
                    : 'bg-white/20'
                }`}
              >
                <div className="w-full h-full rounded-full overflow-hidden bg-[#121626] border-2 border-[#0a0c14] flex items-center justify-center relative">
                  {g.user?.avatarUrl ? (
                    <img src={g.user.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs font-bold text-white">
                      {(g.user?.displayName || '?')[0].toUpperCase()}
                    </span>
                  )}
                </div>
              </div>
              <span className="text-[10px] text-white/75 truncate w-full text-center">
                {g.user?.displayName || 'User'}
              </span>
            </button>
          );
        })}

        {/* Music Quick Story shortcut when no other stories exist */}
        {otherGroups.length === 0 && (
          <button
            type="button"
            onClick={() => setShowCreator(true)}
            className="flex flex-col items-center gap-1 shrink-0 w-[58px] cursor-pointer group"
            title="Share a music story"
          >
            <div className="w-[50px] h-[50px] rounded-full border border-dashed border-pink-500/40 bg-pink-500/10 hover:bg-pink-500/20 flex items-center justify-center text-pink-400 transition-colors">
              <Music size={18} />
            </div>
            <span className="text-[10px] text-pink-300/80 truncate w-full text-center">Music</span>
          </button>
        )}
      </div>

      {/* Music Notes Row */}
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setShowNoteModal(true)}
          className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[10px] text-white/80 flex items-center gap-1.5 shrink-0 cursor-pointer max-w-[180px]"
          title={myNote ? 'Edit your Music Note' : 'Post a Music Note'}
        >
          <Radio size={10} className={myNote?.isLive ? 'text-pink-400 animate-pulse' : 'text-purple-300'} />
          <span className="truncate">
            {myNote?.track
              ? `${myNote.isLive ? 'LIVE · ' : ''}${myNote.track.title}`
              : myNote?.noteText || '+ Music Note'}
          </span>
        </button>

        {friendNotes.map((n) => (
          <button
            key={n.userId}
            type="button"
            onClick={() => handlePlayNote(n)}
            className="px-2.5 py-1 rounded-full bg-gradient-to-r from-pink-500/15 to-purple-600/15 hover:from-pink-500/25 hover:to-purple-600/25 border border-pink-500/25 text-[10px] text-pink-100 flex items-center gap-1.5 shrink-0 cursor-pointer max-w-[200px]"
            title={n.track ? `Play ${n.track.title} by ${n.track.artist}` : n.noteText}
          >
            {n.isLive && <span className="w-1.5 h-1.5 rounded-full bg-pink-500 animate-pulse shrink-0" />}
            <span className="font-bold text-white shrink-0">{n.user?.displayName?.split(' ')[0]}:</span>
            <span className="truncate">{n.track ? n.track.title : n.noteText}</span>
          </button>
        ))}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {(showCreator || repostStory) && (
          <StoryCreatorModal
            initialRepostStory={repostStory}
            onClose={() => {
              setShowCreator(false);
              setRepostStory(null);
            }}
            onCreated={() => {
              setShowCreator(false);
              setRepostStory(null);
              loadAll();
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {viewerGroupIdx !== null && groups.length > 0 && (
          <StoryViewerModal
            groups={groups}
            initialGroupIndex={viewerGroupIdx}
            onClose={() => setViewerGroupIdx(null)}
            onChanged={loadAll}
            onRepostStory={(story) => {
              setViewerGroupIdx(null);
              setRepostStory(story);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showNoteModal && (
          <MusicNoteModal
            existingNote={myNote}
            onClose={() => setShowNoteModal(false)}
            onSaved={loadAll}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
