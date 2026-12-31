import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ExternalLink, Music2, X } from 'lucide-react';

export interface CreditEntry {
  name: string;
  role: string;
  category: string;
  imageUrl?: string;
  followerCount?: number;
  isFollowing?: boolean;
}

interface CreditsModalProps {
  isOpen: boolean;
  trackTitle: string;
  credits: CreditEntry[];
  album?: { name: string; coverUrl?: string; releaseDate?: string } | null;
  geniusUrl?: string | null;
  onClose: () => void;
  onFollowCredit: (name: string) => void;
  onOpenArtist: (name: string) => void;
}

export const CreditsModal: React.FC<CreditsModalProps> = ({
  isOpen,
  trackTitle,
  credits,
  album,
  geniusUrl,
  onClose,
  onFollowCredit,
  onOpenArtist,
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[155] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.94, y: 14 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.94, y: 14 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#110d17] border border-white/15 rounded-3xl overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-widest text-pink-400 font-bold">Song Credits</p>
                <h3 className="text-white font-bold text-base truncate">{trackTitle}</h3>
              </div>
              <button onClick={onClose} className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>

            <div className="p-5 max-h-[65vh] overflow-y-auto space-y-4 custom-scrollbar">
              {album && (
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-black/40 shrink-0">
                    {album.coverUrl ? (
                      <img src={album.coverUrl} alt={album.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center"><Music2 size={18} className="text-white/30" /></div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{album.name}</p>
                    {album.releaseDate && <p className="text-[10px] text-white/45 mt-0.5">Released {album.releaseDate}</p>}
                  </div>
                </div>
              )}

              {credits.length === 0 ? (
                <p className="text-xs text-white/45 text-center py-6">No additional credit metadata found for this track.</p>
              ) : (
                <div className="space-y-2.5">
                  {credits.map((c, idx) => (
                    <div
                      key={`${c.name}-${c.category}-${idx}`}
                      className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06]"
                    >
                      <button
                        onClick={() => { onClose(); onOpenArtist(c.name); }}
                        className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-pink-500/30 to-purple-600/30 shrink-0 flex items-center justify-center text-white font-bold text-xs cursor-pointer"
                      >
                        {c.imageUrl ? (
                          <img src={c.imageUrl} alt={c.name} className="w-full h-full object-cover" />
                        ) : (
                          c.name[0]?.toUpperCase()
                        )}
                      </button>
                      <button
                        onClick={() => { onClose(); onOpenArtist(c.name); }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="text-xs font-bold text-white hover:text-pink-300 truncate transition-colors">{c.name}</p>
                        <p className="text-[10px] text-white/50 truncate">{c.role}</p>
                      </button>
                      <button
                        onClick={() => onFollowCredit(c.name)}
                        className={`px-3 py-1 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                          c.isFollowing
                            ? 'bg-white/10 border border-white/20 text-white'
                            : 'border border-pink-500/40 text-pink-300 hover:bg-pink-500/20'
                        }`}
                      >
                        {c.isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {geniusUrl && (
                <a
                  href={geniusUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs text-white/75 font-semibold transition-colors"
                >
                  <ExternalLink size={13} />
                  View full credits on Genius
                </a>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
