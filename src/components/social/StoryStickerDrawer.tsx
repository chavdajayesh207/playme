import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Search,
  AtSign,
  MapPin,
  Music,
  Clock,
  Hash,
  Sparkles,
  Smile,
  Film,
  Loader2,
} from 'lucide-react';
import {
  searchStoryGifs,
  STORY_ANIMATED_STICKERS,
  type StoryGifResult,
  type StorySticker,
} from './storiesApi';
import { AnimatedStickerVisual } from './StoryStickerRenderer';

interface StoryStickerDrawerProps {
  onClose: () => void;
  onAddSticker: (sticker: Omit<StorySticker, 'id' | 'x' | 'y'>) => void;
  onOpenMention: () => void;
  onOpenMusic: () => void;
}

const EMOJI_GROUPS: { label: string; emojis: { ch: string; kw: string }[] }[] = [
  {
    label: 'Trending',
    emojis: [
      { ch: '🔥', kw: 'fire hot lit' },
      { ch: '❤️', kw: 'love heart red' },
      { ch: '😍', kw: 'love heart eyes' },
      { ch: '✨', kw: 'sparkle shine' },
      { ch: '🎵', kw: 'music note' },
      { ch: '🎶', kw: 'music notes song' },
      { ch: '🎧', kw: 'headphones music' },
      { ch: '💯', kw: 'hundred 100' },
      { ch: '🫶', kw: 'heart hands love' },
      { ch: '😎', kw: 'cool sunglasses' },
      { ch: '🥳', kw: 'party celebrate' },
      { ch: '🌙', kw: 'moon night' },
      { ch: '⚡', kw: 'bolt energy' },
      { ch: '💜', kw: 'purple heart' },
      { ch: '💖', kw: 'pink heart' },
      { ch: '👑', kw: 'crown king queen' },
    ],
  },
  {
    label: 'Smileys',
    emojis: [
      { ch: '😂', kw: 'laugh cry funny' },
      { ch: '🤣', kw: 'rofl laugh' },
      { ch: '🥹', kw: 'emotional tear' },
      { ch: '😊', kw: 'smile happy' },
      { ch: '🤩', kw: 'star struck' },
      { ch: '😘', kw: 'kiss love' },
      { ch: '🤗', kw: 'hug' },
      { ch: '😭', kw: 'cry sad' },
      { ch: '🥺', kw: 'pleading cute' },
      { ch: '😌', kw: 'calm chill peace' },
      { ch: '😴', kw: 'sleep tired' },
      { ch: '🤯', kw: 'mind blown' },
      { ch: '🙌', kw: 'hands praise' },
      { ch: '👏', kw: 'clap bravo' },
      { ch: '✌️', kw: 'peace victory' },
      { ch: '🤙', kw: 'call chill vibe' },
    ],
  },
  {
    label: 'Music & Mood',
    emojis: [
      { ch: '🎤', kw: 'mic sing' },
      { ch: '🎸', kw: 'guitar rock' },
      { ch: '🎹', kw: 'piano keys' },
      { ch: '🥁', kw: 'drum beat' },
      { ch: '💿', kw: 'cd vinyl disc' },
      { ch: '📻', kw: 'radio retro' },
      { ch: '🕺', kw: 'dance groove' },
      { ch: '💃', kw: 'dance party' },
      { ch: '🌟', kw: 'star glow' },
      { ch: '🌈', kw: 'rainbow pride' },
      { ch: '🦋', kw: 'butterfly aesthetic' },
      { ch: '🌸', kw: 'flower pink' },
      { ch: '☕', kw: 'coffee chill morning' },
      { ch: '🚗', kw: 'car drive night' },
      { ch: '✈️', kw: 'travel plane' },
      { ch: '🏆', kw: 'win trophy' },
    ],
  },
];

const VIBE_BADGES = [
  { text: 'NOW PLAYING', color: '#ec4899' },
  { text: 'ON REPEAT', color: '#00f2ff' },
  { text: 'LATE NIGHT', color: '#a855f7' },
  { text: 'GOOD VIBES', color: '#fde047' },
  { text: 'WEEKEND MOOD', color: '#4ade80' },
  { text: 'FAVORITE SONG', color: '#f472b6' },
  { text: 'THROWBACK', color: '#fb923c' },
  { text: 'LIVE NOW', color: '#f87171' },
];

type DrawerTab = 'stickers' | 'gifs' | 'emojis';

export const StoryStickerDrawer: React.FC<StoryStickerDrawerProps> = ({
  onClose,
  onAddSticker,
  onOpenMention,
  onOpenMusic,
}) => {
  const [tab, setTab] = useState<DrawerTab>('stickers');
  const [query, setQuery] = useState('');
  const [gifs, setGifs] = useState<StoryGifResult[]>([]);
  const [gifProvider, setGifProvider] = useState<'giphy' | 'tenor' | 'none'>('none');
  const [gifLoading, setGifLoading] = useState(false);

  useEffect(() => {
    if (tab !== 'gifs') return;
    let cancelled = false;
    setGifLoading(true);
    const t = setTimeout(() => {
      searchStoryGifs(query.trim())
        .then((res) => {
          if (cancelled) return;
          setGifProvider(res.provider);
          setGifs(res.gifs || []);
        })
        .catch(() => {
          if (!cancelled) setGifs([]);
        })
        .finally(() => {
          if (!cancelled) setGifLoading(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [tab, query]);

  const q = query.trim().toLowerCase();

  const filteredAnim = STORY_ANIMATED_STICKERS.filter(
    (a) => !q || a.label.toLowerCase().includes(q) || a.keywords.includes(q)
  );

  const filteredBadges = VIBE_BADGES.filter(
    (b) => !q || b.text.toLowerCase().includes(q)
  );

  const handleAddLocation = () => {
    const loc = window.prompt('Enter location name (e.g. Mumbai, India)');
    if (!loc || !loc.trim()) return;
    onAddSticker({ kind: 'location', locationName: loc.trim().slice(0, 40), pillStyle: 'white' });
  };

  const handleAddHashtag = () => {
    const tag = window.prompt('Enter hashtag (e.g. PlayMeVibes)');
    if (!tag || !tag.trim()) return;
    onAddSticker({
      kind: 'hashtag',
      text: tag.trim().replace(/^#+/, '').replace(/\s+/g, '').slice(0, 32),
      pillStyle: 'glass',
    });
  };

  return (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute inset-x-0 bottom-0 z-40 max-h-[70%] bg-[#111018]/97 backdrop-blur-lg border-t border-white/15 rounded-t-3xl flex flex-col overflow-hidden shadow-[0_-20px_50px_rgba(0,0,0,0.85)]"
    >
      {/* Grab Handle + Header */}
      <div className="pt-2.5 pb-2 px-4 flex flex-col gap-2.5 shrink-0 border-b border-white/[0.07]">
        <div className="w-9 h-1 rounded-full bg-white/25 mx-auto" />
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 bg-white/[0.08] border border-white/10 rounded-xl px-3 py-1.5">
            <Search size={14} className="text-white/45 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${tab}...`}
              className="flex-1 bg-transparent text-xs text-white placeholder-white/40 outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-white/45 hover:text-white cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/15 flex items-center justify-center text-white/75 hover:text-white cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 bg-white/[0.05] p-1 rounded-xl">
          {(
            [
              { id: 'stickers', label: 'Stickers', icon: Sparkles },
              { id: 'gifs', label: 'GIFs', icon: Film },
              { id: 'emojis', label: 'Emojis', icon: Smile },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                tab === id
                  ? 'bg-gradient-to-r from-pink-500/80 to-purple-600/80 text-white shadow'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              <Icon size={13} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto story-dark-scroll p-3.5 space-y-4">
        {tab === 'stickers' && (
          <>
            {/* Interactive Instagram Action Pills */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenMention}
                className="px-3 py-2.5 rounded-2xl bg-gradient-to-r from-orange-500/20 to-pink-500/20 border border-pink-400/35 text-white font-extrabold text-xs tracking-wide uppercase flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-115"
              >
                <AtSign size={14} className="text-pink-300" />
                <span>Mention</span>
              </button>
              <button
                type="button"
                onClick={handleAddLocation}
                className="px-3 py-2.5 rounded-2xl bg-white/10 border border-white/20 text-white font-extrabold text-xs tracking-wide uppercase flex items-center justify-center gap-1.5 cursor-pointer hover:bg-white/15"
              >
                <MapPin size={14} className="text-[#00f2ff]" />
                <span>Location</span>
              </button>
              <button
                type="button"
                onClick={onOpenMusic}
                className="px-3 py-2.5 rounded-2xl bg-gradient-to-r from-pink-500/20 to-purple-500/20 border border-purple-400/35 text-white font-extrabold text-xs tracking-wide uppercase flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-115"
              >
                <Music size={14} className="text-purple-300" />
                <span>Music</span>
              </button>
              <button
                type="button"
                onClick={handleAddHashtag}
                className="px-3 py-2.5 rounded-2xl bg-white/10 border border-white/20 text-white font-extrabold text-xs tracking-wide uppercase flex items-center justify-center gap-1.5 cursor-pointer hover:bg-white/15"
              >
                <Hash size={14} className="text-cyan-300" />
                <span>Hashtag</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onAddSticker({
                    kind: 'time',
                    text: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    pillStyle: 'glass',
                  })
                }
                className="col-span-2 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/12 text-white/90 font-mono font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:bg-white/12"
              >
                <Clock size={13} className="text-amber-300" />
                <span>
                  {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · Time Stamp
                </span>
              </button>
            </div>

            {/* Neon Vibe Badges */}
            {filteredBadges.length > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase tracking-widest text-white/40 mb-2 px-0.5">
                  Vibe Badges
                </p>
                <div className="flex flex-wrap gap-2">
                  {filteredBadges.map((b) => (
                    <button
                      key={b.text}
                      type="button"
                      onClick={() =>
                        onAddSticker({
                          kind: 'pill',
                          text: b.text,
                          color: b.color,
                        })
                      }
                      className="px-3 py-1.5 rounded-full bg-black/60 border border-white/15 hover:border-white/40 text-[11px] font-extrabold tracking-wider uppercase cursor-pointer transition-transform hover:scale-105"
                      style={{ color: b.color }}
                    >
                      {b.text}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'gifs' && (
          <>
            {gifLoading && (
              <div className="flex items-center justify-center gap-2 py-4 text-xs text-white/55">
                <Loader2 size={14} className="animate-spin text-pink-400" />
                <span>Searching GIFs...</span>
              </div>
            )}

            {/* Live Giphy / Tenor Results (when API key is configured) */}
            {!gifLoading && gifs.length > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase tracking-widest text-white/40 mb-2 px-0.5">
                  {gifProvider === 'giphy' ? 'GIPHY Results' : 'Tenor Results'}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {gifs.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        onAddSticker({
                          kind: 'gif',
                          gifUrl: g.url,
                          text: g.title,
                        })
                      }
                      className="aspect-square rounded-xl overflow-hidden bg-white/5 border border-white/10 hover:border-pink-400/60 cursor-pointer"
                    >
                      <img
                        src={g.previewUrl || g.url}
                        alt={g.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Smooth Built-in Animated Stickers (always available, zero lag) */}
            <div>
              <p className="text-[10px] font-mono uppercase tracking-widest text-white/40 mb-2 px-0.5">
                Animated Stickers
              </p>
              <div className="grid grid-cols-3 gap-2">
                {filteredAnim.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() =>
                      onAddSticker({
                        kind: 'animated',
                        animatedId: a.id,
                        text: a.label,
                      })
                    }
                    className="h-20 rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 hover:border-pink-400/40 flex flex-col items-center justify-center gap-1 p-1.5 cursor-pointer overflow-hidden transition-colors"
                  >
                    <div className="scale-[0.58] origin-center pointer-events-none">
                      <AnimatedStickerVisual animatedId={a.id} />
                    </div>
                  </button>
                ))}
              </div>
              {gifProvider === 'none' && !gifLoading && (
                <p className="text-[10px] text-white/35 text-center mt-3">
                  Tip: Add <span className="font-mono">GIPHY_API_KEY</span> or{' '}
                  <span className="font-mono">TENOR_API_KEY</span> in <span className="font-mono">.env</span> for live web GIF search.
                </p>
              )}
            </div>
          </>
        )}

        {tab === 'emojis' && (
          <div className="space-y-3.5">
            {EMOJI_GROUPS.map((grp) => {
              const list = grp.emojis.filter(
                (e) => !q || e.kw.includes(q) || grp.label.toLowerCase().includes(q)
              );
              if (list.length === 0) return null;
              return (
                <div key={grp.label}>
                  <p className="text-[10px] font-mono uppercase tracking-widest text-white/40 mb-1.5 px-0.5">
                    {grp.label}
                  </p>
                  <div className="grid grid-cols-8 gap-1">
                    {list.map((e) => (
                      <button
                        key={e.ch}
                        type="button"
                        onClick={() => onAddSticker({ kind: 'emoji', emoji: e.ch })}
                        className="h-9 rounded-xl hover:bg-white/12 text-2xl flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
                      >
                        {e.ch}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.div>
  );
};
