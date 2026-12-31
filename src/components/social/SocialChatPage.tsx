import React, { useState } from 'react';
import {
  Lock,
  MessageCircle,
  Pause,
  Play,
  Plus,
  SkipForward,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Music,
} from 'lucide-react';
import { useSocial } from './SocialContext';
import { useAudioPlayer } from '../AudioPlayerContext';
import { ChatList } from './ChatList';
import { ConversationWindow } from './ConversationWindow';
import type { SharedTrack } from './SocialTypes';

const scrollbarStyles = `
  .social-scroll::-webkit-scrollbar { width: 4px; }
  .social-scroll::-webkit-scrollbar-track { background: transparent; }
  .social-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 9999px; }
  .custom-scrollbar::-webkit-scrollbar { width: 4px; }
  .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
  .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 9999px; }
  .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.25); }
`;

interface SocialChatPageProps {
  onOpenContacts?: () => void;
  onOpenPlayer?: () => void;
}

export const SocialChatPage: React.FC<SocialChatPageProps> = ({ onOpenContacts, onOpenPlayer }) => {
  const {
    chats,
    me,
    isAuthenticated,
    activeChatId,
    setActiveChatId,
    startRoom,
  } = useSocial();
  const { currentTrack, isPlaying, togglePlay, nextTrack, volume, toggleMute } = useAudioPlayer();
  const [showInfoPanel, setShowInfoPanel] = useState(false);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;

  const handleSelectChat = (chatId: string) => {
    setActiveChatId(chatId);
    setShowInfoPanel(false);
  };

  const handleListenTogether = (track: SharedTrack) => {
    startRoom(track, activeChat ? { chatId: activeChat.id, name: activeChat.type === 'group' ? activeChat.name : undefined } : undefined);
  };

  if (!isAuthenticated) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <div className="max-w-sm w-full text-center bg-[#0d111c]/90 border border-pink-500/20 rounded-3xl p-8 shadow-[0_0_40px_rgba(236,72,153,0.12)]">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-pink-500/25 to-purple-600/25 border border-pink-500/30 flex items-center justify-center mb-4">
            <Lock size={28} className="text-pink-400" />
          </div>
          <h3 className="text-white font-bold text-[18px] mb-2">Sign in for PlayMe Chat</h3>
          <p className="text-white/45 text-[13px] mb-5 leading-relaxed">
            Private real-time messaging, music sharing, media uploads, and friend discovery require a PlayMe account.
          </p>
          <button
            onClick={() => window.dispatchEvent(new Event('open-auth-modal'))}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-bold text-[13px] transition-all shadow-[0_0_20px_rgba(236,72,153,0.3)] cursor-pointer"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col relative">
      <style>{scrollbarStyles}</style>

      <div
        className="flex-1 w-full h-full flex overflow-hidden"
        style={{ background: 'rgba(11, 14, 24, 0.98)' }}
      >
        {/* Left: Chat List + Docked Compact Mini-Player */}
        <div
          className={`shrink-0 border-r border-white/[0.06] w-full md:w-[300px] lg:w-[330px] ${
            activeChat ? 'hidden md:flex' : 'flex'
          } flex-col h-full`}
          style={{ background: 'rgba(10, 12, 20, 0.62)' }}
        >
          <div className="flex-1 min-h-0 flex flex-col">
            <ChatList chats={chats} activeId={activeChatId} me={me} onSelect={handleSelectChat} />
          </div>

          {/* Docked Mini-Player (keeps music controllable without blocking chat!) */}
          {currentTrack && (
            <div className="shrink-0 p-2.5 border-t border-white/[0.08] bg-black/45 flex items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenPlayer}
                title="Open full player"
                className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/10 shrink-0 bg-[#141622] flex items-center justify-center">
                  {currentTrack.coverUrl ? (
                    <img
                      src={currentTrack.coverUrl}
                      alt={currentTrack.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <Music size={15} className="text-pink-400/70" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate group-hover:text-pink-300 transition-colors">
                    {currentTrack.title}
                  </p>
                  <p className="text-[10px] text-white/45 truncate">
                    {currentTrack.artist}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleMute}
                  title={volume === 0 ? 'Unmute' : 'Mute'}
                  className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                >
                  {volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  title={isPlaying ? 'Pause' : 'Play'}
                  className="w-8 h-8 rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 text-white flex items-center justify-center hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-md"
                >
                  {isPlaying ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" className="ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={nextTrack}
                  title="Next track"
                  className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <SkipForward size={14} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Center: Conversation */}
        <div className={`flex-1 min-w-0 flex flex-col h-full ${!activeChat ? 'hidden md:flex' : 'flex'}`}>
          {activeChat ? (
            <ConversationWindow
              key={activeChat.id}
              chat={activeChat}
              onBack={() => setActiveChatId(null)}
              onListenTogether={handleListenTogether}
              showInfoPanel={showInfoPanel}
              onToggleInfo={() => setShowInfoPanel((v) => !v)}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-pink-500/20 to-purple-600/20 border border-pink-500/25 flex items-center justify-center mb-5 shadow-[0_0_30px_rgba(236,72,153,0.15)]">
                <MessageCircle size={36} className="text-pink-400" />
              </div>
              <h3 className="text-white text-[20px] font-bold mb-2">Your Messages</h3>
              <p className="text-white/45 text-[13px] leading-relaxed max-w-sm">
                Select a conversation on the left, share a music story, or start a new chat with friends.
              </p>

              {/* Real Working Quick Actions */}
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event('playme-open-new-chat'))}
                  className="px-4 py-2 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-[0_0_20px_rgba(236,72,153,0.3)] active:scale-95 transition-all"
                >
                  <Plus size={14} /> New Chat
                </button>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event('playme-open-story-creator'))}
                  className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <Sparkles size={13} className="text-pink-400" /> Add Story
                </button>
                {onOpenContacts && (
                  <button
                    type="button"
                    onClick={onOpenContacts}
                    className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <Users size={13} className="text-[#00f2ff]" /> Contacts
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
