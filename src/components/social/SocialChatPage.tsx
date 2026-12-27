import React, { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Lock, MessageCircle } from 'lucide-react';
import { useSocial } from './SocialContext';
import { ChatList } from './ChatList';
import { ConversationWindow } from './ConversationWindow';
import { ListeningRoomModal } from './ListeningRoomModal';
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

export const SocialChatPage: React.FC = () => {
  const {
    chats,
    me,
    isAuthenticated,
    activeChatId,
    setActiveChatId,
    startRoom,
    activeRoom,
    leaveRoom,
  } = useSocial();
  const [showRoomModal, setShowRoomModal] = useState(false);
  const [showInfoPanel, setShowInfoPanel] = useState(false);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;

  const handleSelectChat = (chatId: string) => {
    setActiveChatId(chatId);
    setShowInfoPanel(false);
  };

  const handleListenTogether = (track: SharedTrack) => {
    startRoom(track);
    setShowRoomModal(true);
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
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-bold text-[13px] transition-all shadow-[0_0_20px_rgba(236,72,153,0.3)]"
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
        className="flex-1 flex overflow-hidden rounded-2xl border border-white/[0.08] shadow-[0_0_40px_rgba(168,85,247,0.06)]"
        style={{ background: 'rgba(13, 17, 28, 0.88)' }}
      >
        {/* Left: Chat List */}
        <div
          className={`shrink-0 border-r border-white/[0.06] w-full md:w-72 lg:w-80 ${
            activeChat ? 'hidden md:flex' : 'flex'
          } flex-col h-full`}
          style={{ background: 'rgba(10, 12, 20, 0.55)' }}
        >
          <ChatList chats={chats} activeId={activeChatId} me={me} onSelect={handleSelectChat} />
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
              <h3 className="text-white text-[18px] font-bold mb-2">Your Messages</h3>
              <p className="text-white/40 text-[13px] leading-relaxed max-w-xs">
                Select a chat or tap <strong className="text-pink-300">+</strong> to start a conversation, create a group, or share a song.
              </p>
              <div className="mt-6 flex gap-2">
                <div className="h-1 w-8 bg-pink-500/50 rounded-full" />
                <div className="h-1 w-4 bg-purple-500/35 rounded-full" />
                <div className="h-1 w-2 bg-pink-500/20 rounded-full" />
              </div>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {showRoomModal && activeRoom && (
          <ListeningRoomModal
            room={activeRoom}
            onClose={() => {
              setShowRoomModal(false);
              leaveRoom();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
