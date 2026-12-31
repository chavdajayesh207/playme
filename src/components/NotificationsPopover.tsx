import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bell, Check, MessageCircle, UserPlus, X } from 'lucide-react';
import { useSocial } from './social/SocialContext';

interface NotificationsPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPeople: () => void;
}

export const NotificationsPopover: React.FC<NotificationsPopoverProps> = ({
  isOpen,
  onClose,
  onOpenPeople,
}) => {
  const {
    chats,
    friendRequests,
    acceptFriendRequest,
    declineFriendRequest,
    requestOpenChat,
  } = useSocial();

  const unreadChats = chats.filter((c) => c.unreadCount > 0);
  const totalCount = friendRequests.length + unreadChats.length;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 10, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.96 }}
          className="fixed right-20 bottom-20 z-[130] w-80 max-w-[90vw] bg-[#110d17]/98 backdrop-blur-lg border border-white/15 rounded-3xl shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Bell size={15} className="text-pink-400" />
              <span className="text-white font-bold text-sm">Notifications</span>
              {totalCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-pink-500 text-white text-[10px] font-bold">{totalCount}</span>
              )}
            </div>
            <button onClick={onClose} className="text-white/40 hover:text-white cursor-pointer">
              <X size={15} />
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto p-3 space-y-2 custom-scrollbar">
            {totalCount === 0 ? (
              <div className="py-10 text-center text-white/40 text-xs">
                <Bell size={26} className="mx-auto mb-2 text-white/20" />
                You're all caught up!
              </div>
            ) : (
              <>
                {friendRequests.map((req) => (
                  <div key={req.id} className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-pink-500/10 border border-pink-500/20">
                    <UserPlus size={15} className="text-pink-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-white truncate">{req.from.displayName}</p>
                      <p className="text-[10px] text-white/50">Sent you a friend request</p>
                    </div>
                    <button
                      onClick={() => acceptFriendRequest(req.id)}
                      className="p-1.5 rounded-lg bg-pink-500 text-white hover:bg-pink-400 cursor-pointer"
                      title="Accept"
                    >
                      <Check size={12} />
                    </button>
                    <button
                      onClick={() => declineFriendRequest(req.id)}
                      className="p-1.5 rounded-lg bg-white/10 text-white/60 hover:text-white cursor-pointer"
                      title="Decline"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}

                {unreadChats.map((c) => {
                  const label = c.type === 'group' ? c.name : c.members[0]?.displayName;
                  return (
                    <button
                      key={c.id}
                      onClick={() => {
                        requestOpenChat(c.id);
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 p-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-left transition-colors cursor-pointer"
                    >
                      <MessageCircle size={15} className="text-purple-400 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-white truncate">{label}</p>
                        <p className="text-[10px] text-white/50 truncate">
                          {c.unreadCount} unread {c.unreadCount === 1 ? 'message' : 'messages'}
                        </p>
                      </div>
                      <span className="px-1.5 py-0.5 rounded-full bg-pink-500/25 text-pink-300 text-[10px] font-bold">
                        {c.unreadCount}
                      </span>
                    </button>
                  );
                })}

                {friendRequests.length > 0 && (
                  <button
                    onClick={() => { onOpenPeople(); onClose(); }}
                    className="w-full py-2 text-[11px] font-semibold text-pink-300 hover:text-pink-200 cursor-pointer"
                  >
                    View all in Contacts →
                  </button>
                )}
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
