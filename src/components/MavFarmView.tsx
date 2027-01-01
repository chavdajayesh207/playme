import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { useAudioPlayer, useAudioTime } from './AudioPlayerContext';
import { useAuth } from './AuthContext';
import { Track } from '../types';
import { Search, ShoppingCart, ArrowLeft, Home, Music, List, User, Folder, Mic, MoreVertical, Bell, Download, Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Heart, EyeOff, AlignLeft, ScrollText, Clock, Plus, Repeat, Share2, Camera, Activity, Zap, Crown, ChevronDown, Shuffle, MessageCircle, UserCircle, Settings, Headphones, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Logo } from './Logo';
import { fetchSyncedLyrics, getActiveLyricIndex, type SyncedLyricLine, type LyricsResult } from '../lib/lyrics';
import { ErrorBoundary } from './ErrorBoundary';
import { SongActionsMenu } from './SongActionsMenu';
import { WordByWordLine } from './WordByWordLine';
import { SettingsModal } from './SettingsModal';
import { useSocial } from './social/SocialContext';
import { QueueDrawer } from './QueueDrawer';
import { ArtistProfileDrawer } from './ArtistProfileDrawer';
import { CreditsModal, type CreditEntry } from './CreditsModal';
import { NotificationsPopover } from './NotificationsPopover';
import { HorizontalRail } from './HorizontalRail';
import { PodcastPlayerView } from './PodcastPlayerView';
import { dedupeTracks } from '../lib/trackDedupe';
import { SeekBar } from './SeekBar';

const LiveStageView = lazy(() => import('./LiveStageView').then(m => ({ default: React.memo(m.LiveStageView) })));
const DiscoverView = lazy(() => import('./DiscoverView').then(m => ({ default: React.memo(m.DiscoverView) })));
const CollectionsView = lazy(() => import('./CollectionsView').then(m => ({ default: React.memo(m.CollectionsView) })));
const LibraryView = lazy(() => import('./LibraryView').then(m => ({ default: React.memo(m.LibraryView) })));
const HomeDashboardView = lazy(() => import('./HomeDashboardView').then(m => ({ default: React.memo(m.HomeDashboardView) })));
const DownloadModal = lazy(() => import('./DownloadModal').then(m => ({ default: m.DownloadModal })));
const SocialChatPage = lazy(() => import('./social/SocialChatPage').then(m => ({ default: m.SocialChatPage })));
const SocialPeoplePage = lazy(() => import('./social/SocialPeoplePage').then(m => ({ default: m.SocialPeoplePage })));
const ShareTrackToChatModal = lazy(() => import('./social/ShareTrackToChatModal').then(m => ({ default: m.ShareTrackToChatModal })));
const StoryCreatorModal = lazy(() => import('./social/StoryCreatorModal').then(m => ({ default: m.StoryCreatorModal })));

enum TabletTab {
  HOME = 'home',
  LIVE = 'live',
  GENRES = 'genres',
  FAVORITES = 'favorites',
  LIBRARY = 'library',
  SOCIAL_CHAT = 'social_chat',
  SOCIAL_PEOPLE = 'social_people',
}

type LyricMode = 'off' | 'line' | 'scroll';

interface MavFarmViewProps {
  onAuthClick: () => void;
  onProfileClick?: () => void;
  onToggleLayout?: () => void;
}

export const MavFarmView: React.FC<MavFarmViewProps> = ({ onAuthClick, onProfileClick, onToggleLayout }) => {
  const { user, logout, isSubscribed, setShowPremiumModal } = useAuth();
  const { totalUnread, friendRequests, toast, dismissToast, openChatRequested, clearOpenChatRequested, requestOpenChat, me: socialMe, activeRoom, roomMinimized, setRoomMinimized, activeChatId, setActiveChatId } = useSocial();
  const {
    currentTrack,
    isPlaying,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    playTrack,
    allTracks,
    volume,
    setVolume,
    toggleMute,
    isFavorite,
    toggleFavorite,
    setIsHomeTabActive,
    setIsSocialMode,
    videoOpacity,
    setVideoOpacity,
    isYtFallbackActive,
    lyricsOffset,
    showDashboard,
    setShowDashboard,
    isRepeat,
    toggleRepeat,
    isShuffle,
    toggleShuffle,
    queue,
    favoriteIds,
    favoriteTracks,
    addToQueue,
    isAutoplay,
    setIsAutoplay,
    vibeQueue,
    loadingVibeQueue,
    startRadio,
    continueMyMood,
    audioQuality,
    setAudioQuality,
    setPlaceholderRect,
  } = useAudioPlayer();

  const { currentTime, duration } = useAudioTime();

  const [activeTab, setActiveTab] = useState<TabletTab>(TabletTab.HOME);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [hasOpenedDownloadModal, setHasOpenedDownloadModal] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [isPodcastTheaterFullscreen, setIsPodcastTheaterFullscreen] = useState(false);
  const [showMobileMiniVolume, setShowMobileMiniVolume] = useState(false);
  const mobileMiniVolumeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMobileMiniVolume) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (mobileMiniVolumeRef.current && !mobileMiniVolumeRef.current.contains(e.target as Node)) {
        setShowMobileMiniVolume(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [showMobileMiniVolume]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [activeArtistDrawer, setActiveArtistDrawer] = useState<string | null>(null);
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const [shareToChatTrack, setShareToChatTrack] = useState<Track | null>(null);
  const [shareToStoryTrack, setShareToStoryTrack] = useState<Track | null>(null);

  // Global listeners so SongActionsMenu works seamlessly across every tab (Home, Discover, Playlists, Library)
  useEffect(() => {
    const onShareStory = (e: Event) => {
      const t = (e as CustomEvent)?.detail?.track as Track | undefined;
      if (t) setShareToStoryTrack(t);
    };
    const onShareChat = (e: Event) => {
      const t = (e as CustomEvent)?.detail?.track as Track | undefined;
      if (t) setShareToChatTrack(t);
    };
    const onOpenArtist = (e: Event) => {
      const name = String((e as CustomEvent)?.detail?.artistName || '').trim();
      if (name) setActiveArtistDrawer(name);
    };
    const onOpenCredits = () => {
      setShowCreditsModal(true);
    };

    window.addEventListener('playme-share-to-story', onShareStory);
    window.addEventListener('playme-share-to-chat', onShareChat);
    window.addEventListener('playme-open-artist-drawer', onOpenArtist);
    window.addEventListener('playme-open-credits-modal', onOpenCredits);
    return () => {
      window.removeEventListener('playme-share-to-story', onShareStory);
      window.removeEventListener('playme-share-to-chat', onShareChat);
      window.removeEventListener('playme-open-artist-drawer', onOpenArtist);
      window.removeEventListener('playme-open-credits-modal', onOpenCredits);
    };
  }, []);

  // Real fetched metadata states (replacing fake hashes / hardcoded bios / placeholder credits)
  const [relatedTracks, setRelatedTracks] = useState<any[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedError, setRelatedError] = useState<string | null>(null);

  const [artistProfile, setArtistProfile] = useState<{
    name: string;
    bio: string | null;
    photoUrl: string | null;
    listeners: number;
    followerCount: number;
    isFollowing: boolean;
  } | null>(null);
  const [artistLoading, setArtistLoading] = useState(false);

  const [trackCredits, setTrackCredits] = useState<CreditEntry[]>([]);
  const [creditsAlbum, setCreditsAlbum] = useState<{ name: string; coverUrl?: string; releaseDate?: string } | null>(null);
  const [creditsGeniusUrl, setCreditsGeniusUrl] = useState<string | null>(null);
  const [creditsLoading, setCreditsLoading] = useState(false);

  const [isPlayerOverlayHidden, setIsPlayerOverlayHidden] = useState(false);
  const [isHoveringPlayerOverlay, setIsHoveringPlayerOverlay] = useState(false);
  const [scrubPreviewTime, setScrubPreviewTime] = useState<number | null>(null);
  const [overlayWakeTick, setOverlayWakeTick] = useState(0);
  const hideOverlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (hideOverlayTimerRef.current) {
      clearTimeout(hideOverlayTimerRef.current);
      hideOverlayTimerRef.current = null;
    }
    if (!isPlaying || isHoveringPlayerOverlay) {
      setIsPlayerOverlayHidden(false);
      return;
    }
    const isMobileScreen = typeof window !== 'undefined' && window.innerWidth < 768;
    const hideDelayMs = isMobileScreen ? 2000 : 5000;
    hideOverlayTimerRef.current = setTimeout(() => {
      setIsPlayerOverlayHidden(true);
    }, hideDelayMs);

    return () => {
      if (hideOverlayTimerRef.current) {
        clearTimeout(hideOverlayTimerRef.current);
        hideOverlayTimerRef.current = null;
      }
    };
  }, [isPlaying, isHoveringPlayerOverlay, currentTrack?.id, overlayWakeTick]);

  const handleMobileOverlayWake = () => {
    setIsPlayerOverlayHidden(false);
    setOverlayWakeTick((t) => t + 1);
  };

  const handlePlayerOverlayEnter = () => {
    setIsHoveringPlayerOverlay(true);
    setIsPlayerOverlayHidden(false);
  };

  const handlePlayerOverlayMove = () => {
    if (isPlayerOverlayHidden) setIsPlayerOverlayHidden(false);
    if (!isHoveringPlayerOverlay) setIsHoveringPlayerOverlay(true);
  };

  const handlePlayerOverlayLeave = () => {
    setIsHoveringPlayerOverlay(false);
  };

  useEffect(() => {
    if (openChatRequested) {
      setActiveTab(TabletTab.SOCIAL_CHAT);
      clearOpenChatRequested();
    }
  }, [openChatRequested, clearOpenChatRequested]);

  useEffect(() => {
    if (showDownloadModal) setHasOpenedDownloadModal(true);
  }, [showDownloadModal]);

  const toggleSidebar = () => { setIsSidebarOpen(!isSidebarOpen); };
  const [discoverSubTab, setDiscoverSubTab] = useState<'local' | 'cloud'>('cloud');
  const [initialDiscoverCategoryId, setInitialDiscoverCategoryId] = useState<string | null>(null);
  const [lyricMode, setLyricMode] = useState<LyricMode>('off');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isSharingStory, setIsSharingStory] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setShowMoreMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const [userVideoOpacity, setUserVideoOpacity] = useState<number>(videoOpacity || 0.85);
  const homePlayerScrollRef = React.useRef<HTMLDivElement>(null);
  const dashboardScrollRef = React.useRef<HTMLDivElement>(null);
  const otherTabsScrollRef = React.useRef<HTMLDivElement>(null);
  const lyricsImageRef = React.useRef<HTMLImageElement>(null);

  // 120fps GPU-locked Coverflow drag (cached nodes + rAF + instant track switch on release)
  const carouselTrackRowRef = React.useRef<HTMLDivElement>(null);
  const carouselItemsRef = React.useRef<{ el: HTMLElement; baseOffset: number; baseScale: number }[]>([]);
  const carouselTouchStartRef = React.useRef<{ x: number; y: number; t: number } | null>(null);
  const carouselDragAxisRef = React.useRef<'x' | 'y' | null>(null);
  const carouselDidDragRef = React.useRef(false);
  const carouselIsPointerDownRef = React.useRef(false);
  const carouselRafRef = React.useRef<number | null>(null);
  const carouselPendingDxRef = React.useRef<number>(0);
  const SLOT_PX = 84;

  const paintCarouselFrame = (dx: number, transitionCss: string) => {
    const row = carouselTrackRowRef.current;
    if (!row) return;
    row.style.transition = transitionCss;
    row.style.transform = dx === 0 ? 'translate3d(0px,0,0)' : `translate3d(${dx.toFixed(1)}px,0,0)`;

    const step = dx / SLOT_PX;
    const items = carouselItemsRef.current;
    for (let i = 0; i < items.length; i++) {
      const { el, baseOffset, baseScale } = items[i];
      if (dx === 0) {
        el.style.transition = transitionCss;
        el.style.transform = '';
        el.style.opacity = '';
      } else {
        const liveDist = Math.abs(baseOffset + step);
        const targetScale = Math.max(0.72, 1.12 - liveDist * 0.16);
        const baseScale = Math.max(0.72, 1.12 - Math.abs(baseOffset) * 0.16);
        const relScale = Math.max(0.84, Math.min(1.12, targetScale / baseScale));
        const targetOpacity = Math.max(0.35, 1 - liveDist * 0.22);
        el.style.transform = `scale(${relScale.toFixed(3)})`;
        el.style.opacity = targetOpacity.toFixed(3);
      }
    }
  };

  const startCarouselDrag = (clientX: number, clientY: number) => {
    const row = carouselTrackRowRef.current;
    carouselTouchStartRef.current = { x: clientX, y: clientY, t: Date.now() };
    carouselDragAxisRef.current = null;
    carouselDidDragRef.current = false;
    carouselIsPointerDownRef.current = true;
    carouselPendingDxRef.current = 0;
    if (carouselRafRef.current !== null) {
      cancelAnimationFrame(carouselRafRef.current);
      carouselRafRef.current = null;
    }
    if (row) {
      const nodes = row.querySelectorAll<HTMLElement>('[data-carousel-offset]');
      carouselItemsRef.current = Array.from(nodes).map((el) => {
        const baseOffset = Number(el.dataset.carouselOffset || '0');
        return {
          el,
          baseOffset,
          baseScale: Math.max(0.58, 1.32 - Math.abs(baseOffset) * 0.34),
        };
      });
      row.style.transition = 'none';
      carouselItemsRef.current.forEach(({ el }) => { el.style.transition = 'none'; });
    }
  };

  const moveCarouselDrag = (clientX: number, clientY: number) => {
    const start = carouselTouchStartRef.current;
    if (!start || !carouselIsPointerDownRef.current) return;
    const dx = clientX - start.x;
    const dy = clientY - start.y;

    if (!carouselDragAxisRef.current && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      carouselDragAxisRef.current = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }
    if (carouselDragAxisRef.current !== 'x') return;

    carouselDidDragRef.current = true;
    const maxPx = SLOT_PX * 1.35;
    const damped =
      Math.abs(dx) <= SLOT_PX
        ? dx
        : Math.sign(dx) * (SLOT_PX + (Math.abs(dx) - SLOT_PX) * 0.35);
    carouselPendingDxRef.current = Math.max(-maxPx, Math.min(maxPx, damped));

    if (carouselRafRef.current === null) {
      carouselRafRef.current = requestAnimationFrame(() => {
        carouselRafRef.current = null;
        paintCarouselFrame(carouselPendingDxRef.current, 'none');
      });
    }
  };

  const endCarouselDrag = (clientX: number) => {
    const start = carouselTouchStartRef.current;
    carouselTouchStartRef.current = null;
    carouselIsPointerDownRef.current = false;
    if (carouselRafRef.current !== null) {
      cancelAnimationFrame(carouselRafRef.current);
      carouselRafRef.current = null;
    }

    const snapCss = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out';
    if (!start || carouselDragAxisRef.current !== 'x') {
      paintCarouselFrame(0, snapCss);
      carouselDragAxisRef.current = null;
      return;
    }

    const dx = clientX - start.x;
    const dt = Math.max(1, Date.now() - start.t);
    const velocity = dx / dt;
    const isNext = dx <= -36 || velocity < -0.25;
    const isPrev = dx >= 36 || velocity > 0.25;

    if (isNext) {
      nextTrack();
      paintCarouselFrame(0, snapCss);
    } else if (isPrev) {
      prevTrack();
      paintCarouselFrame(0, snapCss);
    } else {
      paintCarouselFrame(0, snapCss);
    }
    carouselDragAxisRef.current = null;
    setTimeout(() => { carouselDidDragRef.current = false; }, 100);
  };

  const handleCarouselTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (touch) startCarouselDrag(touch.clientX, touch.clientY);
  };

  const handleCarouselTouchMove = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (touch) moveCarouselDrag(touch.clientX, touch.clientY);
  };

  const handleCarouselTouchEnd = (e: React.TouchEvent) => {
    const touch = e.changedTouches[0];
    endCarouselDrag(touch ? touch.clientX : 0);
  };

  const handleCarouselMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    startCarouselDrag(e.clientX, e.clientY);
  };

  const handleCarouselMouseMove = (e: React.MouseEvent) => {
    if (!carouselIsPointerDownRef.current) return;
    moveCarouselDrag(e.clientX, e.clientY);
  };

  const handleCarouselMouseUp = (e: React.MouseEvent) => {
    if (!carouselIsPointerDownRef.current) return;
    endCarouselDrag(e.clientX);
  };

  useEffect(() => {
    if (homePlayerScrollRef.current) {
      homePlayerScrollRef.current.scrollTop = 0;
    }
    if (videoOpacity > 0) {
      setUserVideoOpacity(videoOpacity);
    }
    // Guarantee carousel always re-centers cleanly when active track changes
    setHoveredIndex(null);
    const row = carouselTrackRowRef.current;
    if (row) {
      row.style.transition = 'none';
      row.style.transform = 'translate3d(0px,0,0)';
      row.querySelectorAll<HTMLElement>('[data-carousel-offset]').forEach((el) => {
        el.style.transition = 'none';
        el.style.transform = '';
        el.style.opacity = '';
      });
    }
  }, [currentTrack?.id]);

  useEffect(() => {
    const handleNavToPodcast = () => {
      setActiveTab(TabletTab.LIVE);
    };
    window.addEventListener('navigate-to-podcast-host', handleNavToPodcast);
    return () => window.removeEventListener('navigate-to-podcast-host', handleNavToPodcast);
  }, []);

  // Reset scroll position when activeTab or showDashboard changes (navigation)
  useEffect(() => {
    const resetScrolls = () => {
      if (homePlayerScrollRef.current) {
        homePlayerScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
      if (dashboardScrollRef.current) {
        dashboardScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
      if (otherTabsScrollRef.current) {
        otherTabsScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
    };
    resetScrolls();
    const t1 = setTimeout(resetScrolls, 50); // Double check for instant mount
    const t2 = setTimeout(resetScrolls, 250); // Check after AnimatePresence mode="wait" transition
    const t3 = setTimeout(resetScrolls, 500); // Bulletproof fallback
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [activeTab, showDashboard]);

  // Keep userVideoOpacity updated when videoOpacity changes (only when scrolled to top / above threshold)
  useEffect(() => {
    if (videoOpacity > 0 && homePlayerScrollRef.current && homePlayerScrollRef.current.scrollTop <= 50) {
      setUserVideoOpacity(videoOpacity);
    }
  }, [videoOpacity]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const top = e.currentTarget.scrollTop;
    if (top > 50) {
      if (videoOpacity > 0) {
        setVideoOpacity(0.0);
      }
    } else {
      // Restore video opacity when scrolled up
      if (videoOpacity === 0.0 && userVideoOpacity > 0) {
        setVideoOpacity(userVideoOpacity);
      }
    }
  };

  const [followedArtists, setFollowedArtists] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('playme_followed_artists');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Fetch real Related Tracks, Artist Profile & Genius Credits whenever currentTrack changes
  useEffect(() => {
    if (!currentTrack?.title && !currentTrack?.artist) return;
    let cancelled = false;
    const token = localStorage.getItem('playme_auth_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    // 1. Related Tracks & Videos
    setRelatedLoading(true);
    setRelatedError(null);
    const relParams = new URLSearchParams({
      title: currentTrack.title || '',
      artist: currentTrack.artist || '',
      limit: '20',
    });
    if (currentTrack.youtubeId) relParams.set('youtubeId', currentTrack.youtubeId);
    fetch(`/api/tracks/related?${relParams.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (Array.isArray(d.tracks)) {
          setRelatedTracks(
            dedupeTracks(d.tracks, [
              {
                id: currentTrack.id,
                youtubeId: currentTrack.youtubeId,
                title: currentTrack.title,
                artist: currentTrack.artist,
              },
            ])
          );
        } else {
          setRelatedError(d.error || 'No related tracks found');
        }
      })
      .catch(() => {
        if (!cancelled) setRelatedError('Unable to load related tracks');
      })
      .finally(() => {
        if (!cancelled) setRelatedLoading(false);
      });

    // 2. Real Artist Profile
    if (currentTrack.artist) {
      setArtistLoading(true);
      fetch(`/api/artist/profile?name=${encodeURIComponent(currentTrack.artist)}`, { headers })
        .then((r) => r.json())
        .then((d) => {
          if (cancelled || d.error) return;
          setArtistProfile({
            name: d.name || currentTrack.artist,
            bio: d.bio || null,
            photoUrl: d.photoUrl || null,
            listeners: Number(d.listeners || 0),
            followerCount: Number(d.followerCount || 0),
            isFollowing: !!d.isFollowing,
          });
          setFollowedArtists((prev) => ({ ...prev, [currentTrack.artist]: !!d.isFollowing }));
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setArtistLoading(false);
        });
    }

    // 3. Real Music Credits (Genius API)
    setCreditsLoading(true);
    const credParams = new URLSearchParams({
      title: currentTrack.title || '',
      artist: currentTrack.artist || '',
    });
    fetch(`/api/tracks/credits?${credParams.toString()}`, { headers })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setTrackCredits(Array.isArray(d.credits) ? d.credits : []);
        setCreditsAlbum(d.album || null);
        setCreditsGeniusUrl(d.geniusUrl || null);
      })
      .catch(() => {
        if (!cancelled) setTrackCredits([]);
      })
      .finally(() => {
        if (!cancelled) setCreditsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  const toggleFollowArtist = async (artistName: string) => {
    const token = localStorage.getItem('playme_auth_token');
    if (token) {
      try {
        const res = await fetch('/api/artist/follow', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ artistName }),
        });
        const out = await res.json();
        if (res.ok) {
          setFollowedArtists((prev) => {
            const next = { ...prev, [artistName]: !!out.isFollowing };
            localStorage.setItem('playme_followed_artists', JSON.stringify(next));
            return next;
          });
          setArtistProfile((prev) =>
            prev && prev.name.toLowerCase() === artistName.toLowerCase()
              ? { ...prev, isFollowing: !!out.isFollowing, followerCount: Number(out.followerCount || 0) }
              : prev
          );
          setTrackCredits((prev) =>
            prev.map((c) =>
              c.name.toLowerCase() === artistName.toLowerCase()
                ? { ...c, isFollowing: !!out.isFollowing, followerCount: Number(out.followerCount || 0) }
                : c
            )
          );
          return;
        }
      } catch (e) {
        console.warn('Persist artist follow error:', e);
      }
    } else {
      window.dispatchEvent(new Event('open-auth-modal'));
    }
  };

  const isArtistFollowed = (artistName: string) => !!followedArtists[artistName];

  const toggleFollowCredit = (name: string) => {
    toggleFollowArtist(name);
  };

  const formatListenerCount = (n?: number) => {
    if (!n || n <= 0) return null;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  };

  const formatCardDuration = (sec?: number) => {
    if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const getNextTrackInQueue = () => {
    if (!currentTrack || !queue || queue.length === 0) return null;
    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    if (currentIndex !== -1 && currentIndex < queue.length - 1) {
      return queue[currentIndex + 1];
    }
    return queue[0];
  };

  // Auto-switch to dashboard when user logs in
  useEffect(() => {
    if (user) {
      setShowDashboard(true);
    }
  }, [user]);

  // Auto-dim background when dashboard is opened, restore when closed
  useEffect(() => {
    if (showDashboard) {
      if (videoOpacity !== 0.12) {
        setUserVideoOpacity(videoOpacity);
      }
      setVideoOpacity(0.12);
    } else {
      if (videoOpacity === 0.12) {
        setVideoOpacity(userVideoOpacity > 0.12 ? userVideoOpacity : 1.0);
      }
    }
  }, [showDashboard, setVideoOpacity]);

  // Auto-switch to player view when track starts playing AND always scroll to top
  useEffect(() => {
    if (currentTrack && isPlaying) {
      setShowDashboard(false);
      setActiveTab(TabletTab.HOME);
      setIsHomeTabActive(true);
      // Immediately snap to top — do it in multiple frames to beat any layout reflow
      const jumpToTop = () => {
        if (homePlayerScrollRef.current) {
          homePlayerScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        }
      };
      jumpToTop();
      setTimeout(jumpToTop, 50);
      setTimeout(jumpToTop, 200);
      setTimeout(jumpToTop, 400);
    }
  }, [currentTrack, isPlaying]);

  const tabHistoryRef = useRef<TabletTab[]>([]);

  const handleTabChange = (tab: TabletTab) => {
    if (tab === activeTab) {
      // Force scroll reset if clicking the active tab again
      if (tab === TabletTab.HOME) {
        if (showDashboard && dashboardScrollRef.current) dashboardScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
        if (!showDashboard && homePlayerScrollRef.current) homePlayerScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (otherTabsScrollRef.current) {
        otherTabsScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    const prev = activeTab;
    const stack = tabHistoryRef.current;
    if (stack[stack.length - 1] !== prev) {
      stack.push(prev);
      if (stack.length > 20) stack.shift();
    }
    setActiveTab(tab);
    setIsHomeTabActive(tab === TabletTab.HOME);
  };

  // Android hardware Back button handler — closes overlays, backs out of chat threads, pops tabs before exiting
  useEffect(() => {
    (window as any).__playmeHandleBack = (): boolean => {
      if (isSettingsOpen) {
        setIsSettingsOpen(false);
        return true;
      }
      if (showQueueDrawer) {
        setShowQueueDrawer(false);
        return true;
      }
      if (showNotifications) {
        setShowNotifications(false);
        return true;
      }
      if (activeRoom && !roomMinimized) {
        setRoomMinimized(true);
        return true;
      }
      if (lyricMode !== 'off') {
        setLyricMode('off');
        return true;
      }
      if (activeTab === TabletTab.SOCIAL_CHAT && activeChatId) {
        setActiveChatId(null);
        return true;
      }
      if (showDashboard && activeTab === TabletTab.HOME) {
        setShowDashboard(false);
        return true;
      }
      if (tabHistoryRef.current.length > 0) {
        const prev = tabHistoryRef.current.pop()!;
        setActiveTab(prev);
        setIsHomeTabActive(prev === TabletTab.HOME);
        return true;
      }
      if (activeTab !== TabletTab.HOME) {
        setActiveTab(TabletTab.HOME);
        setIsHomeTabActive(true);
        return true;
      }
      return false;
    };
    return () => {
      delete (window as any).__playmeHandleBack;
    };
  }, [
    isSettingsOpen,
    showQueueDrawer,
    showNotifications,
    activeRoom,
    roomMinimized,
    lyricMode,
    activeTab,
    activeChatId,
    showDashboard,
    setActiveChatId,
    setRoomMinimized,
    setIsHomeTabActive,
    setShowDashboard,
  ]);

  useEffect(() => {
    setIsHomeTabActive(activeTab === TabletTab.HOME);
  }, [activeTab, setIsHomeTabActive]);

  useEffect(() => {
    const handleNavigate = (e: Event) => {
      const customEvent = e as CustomEvent;
      const { tab, subtab, query } = customEvent.detail || {};
      if (tab) {
        handleTabChange(tab as TabletTab);
        if (tab !== TabletTab.HOME) {
          setShowDashboard(false);
        }
      }
      if (subtab && tab === TabletTab.GENRES) {
        setDiscoverSubTab(subtab as 'local' | 'cloud');
      }
      if (query !== undefined) {
        setSearchQuery(query);
      }
    };
    window.addEventListener('playme-navigate', handleNavigate);
    return () => window.removeEventListener('playme-navigate', handleNavigate);
  }, []);



  const volumeTrackRef = React.useRef<HTMLDivElement>(null);
  const lyricsScrollRef = React.useRef<HTMLDivElement>(null);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);

  const calculateVolumeFromY = (clientY: number) => {
    if (!volumeTrackRef.current) return;
    const rect = volumeTrackRef.current.getBoundingClientRect();
    const distance = rect.bottom - clientY;
    const newVol = Math.max(0, Math.min(1, distance / rect.height));
    setVolume(newVol);
  };

  const handleVolumeMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingVolume(true);
    calculateVolumeFromY(e.clientY);

    const handleMouseMove = (moveEvent: MouseEvent) => {
      calculateVolumeFromY(moveEvent.clientY);
    };

    const handleMouseUp = () => {
      setIsDraggingVolume(false);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleVolumeTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    setIsDraggingVolume(true);
    if (e.touches.length > 0) {
      calculateVolumeFromY(e.touches[0].clientY);
    }

    const handleTouchMove = (moveEvent: TouchEvent) => {
      if (moveEvent.touches.length > 0) {
        calculateVolumeFromY(moveEvent.touches[0].clientY);
      }
    };

    const handleTouchEnd = () => {
      setIsDraggingVolume(false);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };

    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd);
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const FALLBACK_CAROUSEL_COVER =
    'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60';

  type CarouselItem = {
    track: Track;
    indexOffset: number;
    sourceList: Track[];
    role: 'current' | 'queue-prev' | 'queue-next' | 'related' | 'library';
  };

  const getCarouselTracks = (): CarouselItem[] => {
    const half = 3;
    const centerTrack: Track | null = currentTrack || queue[0] || allTracks[0] || null;
    if (!centerTrack) return [];

    // Helper to deduplicate strictly against already chosen carousel items
    const chosen: Track[] = [centerTrack];
    const pickUnique = (candidates: Track[], maxCount: number): Track[] => {
      if (maxCount <= 0 || candidates.length === 0) return [];
      const unique = dedupeTracks(candidates, chosen).slice(0, maxCount);
      chosen.push(...unique);
      return unique;
    };

    const leftItems: CarouselItem[] = [];
    const rightItems: CarouselItem[] = [];

    // 1. Prefer real active queue centered around currentTrack
    const queueIdx = queue.findIndex(
      (t) => t.id === centerTrack.id || (centerTrack.youtubeId && t.youtubeId === centerTrack.youtubeId)
    );
    if (queueIdx >= 0 && queue.length > 1) {
      const qBefore = queue.slice(Math.max(0, queueIdx - half), queueIdx);
      const qAfter = queue.slice(queueIdx + 1, queueIdx + 1 + half);

      const pickedBefore = pickUnique([...qBefore].reverse(), half).reverse();
      const pickedAfter = pickUnique(qAfter, half);

      pickedBefore.forEach((t) => leftItems.push({ track: t, indexOffset: 0, sourceList: queue, role: 'queue-prev' }));
      pickedAfter.forEach((t) => rightItems.push({ track: t, indexOffset: 0, sourceList: queue, role: 'queue-next' }));
    }

    // 2. Fill remaining right ("Up Next") and left slots from live Related Tracks
    if (rightItems.length < half && relatedTracks.length > 0) {
      const need = half - rightItems.length;
      const picked = pickUnique(relatedTracks, need);
      picked.forEach((t) => rightItems.push({ track: t, indexOffset: 0, sourceList: relatedTracks, role: 'related' }));
    }
    if (leftItems.length < half && relatedTracks.length > 0) {
      const need = half - leftItems.length;
      const picked = pickUnique(relatedTracks, need).reverse();
      picked.forEach((t) => leftItems.unshift({ track: t, indexOffset: 0, sourceList: relatedTracks, role: 'related' }));
    }

    // 3. Fallback to user's library only if still short
    if (rightItems.length < half && allTracks.length > 0) {
      const need = half - rightItems.length;
      const picked = pickUnique(allTracks, need);
      picked.forEach((t) => rightItems.push({ track: t, indexOffset: 0, sourceList: allTracks, role: 'library' }));
    }
    if (leftItems.length < half && allTracks.length > 0) {
      const need = half - leftItems.length;
      const picked = pickUnique(allTracks, need).reverse();
      picked.forEach((t) => leftItems.unshift({ track: t, indexOffset: 0, sourceList: allTracks, role: 'library' }));
    }

    const finalList: CarouselItem[] = [
      ...leftItems.map((item, idx) => ({ ...item, indexOffset: idx - leftItems.length })),
      {
        track: centerTrack,
        indexOffset: 0,
        sourceList: queueIdx >= 0 ? queue : relatedTracks.length > 0 ? relatedTracks : allTracks,
        role: 'current',
      },
      ...rightItems.map((item, idx) => ({ ...item, indexOffset: idx + 1 })),
    ];

    return finalList;
  };

  const carouselTracks = getCarouselTracks();
  // Ensure RELATED TRACKS & VIDEOS never repeats songs already displayed in the top circles,
  // and falls back gracefully to real unique songs from Vibe / Favorites / Library instead of showing an empty box.
  const circleExclude = carouselTracks.map((item) => item.track);
  const directRelated = dedupeTracks(relatedTracks, circleExclude);
  const usingFallbackRelated = directRelated.length === 0;
  const visibleRelatedTracks = usingFallbackRelated
    ? dedupeTracks([...(vibeQueue || []), ...(favoriteTracks || []), ...(allTracks || [])], circleExclude).slice(0, 14)
    : directRelated;
  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickedPercentage = Math.max(0, Math.min(100, (clickX / rect.width) * 100));
    const seekTarget = (clickedPercentage / 100) * duration;
    seek(seekTarget);
  };

  const handleCopyLink = () => {
    if (!currentTrack) return;
    const shareUrl = `${window.location.origin}?track=${currentTrack.id}`;
    navigator.clipboard.writeText(shareUrl);
    setIsCopied(true);
    setTimeout(() => {
      setIsCopied(false);
      setShowMoreMenu(false);
    }, 2000);
  };

  const handleShareStory = async () => {
    if (!currentTrack || isSharingStory) return;
    setIsSharingStory(true);
    
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const coverImg = new Image();
      coverImg.crossOrigin = 'anonymous';
      coverImg.src = currentTrack.coverUrl || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?auto=format&fit=crop&q=80&w=1080&h=1920';
      
      await new Promise((resolve, reject) => {
        coverImg.onload = resolve;
        coverImg.onerror = reject;
      });

      // Draw dynamic gradient overlay instead of simple black
      const bgGradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      bgGradient.addColorStop(0, 'rgba(10, 10, 20, 0.6)');
      bgGradient.addColorStop(1, 'rgba(20, 0, 30, 0.9)');
      ctx.fillStyle = bgGradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      // Heavy blur and brightness adjustments on the cover image background
      ctx.filter = 'blur(60px) brightness(0.5) saturate(1.5)';
      ctx.drawImage(coverImg, -200, -200, canvas.width + 400, canvas.height + 400);
      ctx.filter = 'none';

      // Draw a subtle noise/texture overlay (simulated by a very faint pattern or just a sleek gradient)
      const sleekGradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
      sleekGradient.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
      sleekGradient.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
      ctx.fillStyle = sleekGradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Card Dimensions
      const cardWidth = 860;
      const cardHeight = 1100;
      const cardX = (canvas.width - cardWidth) / 2;
      const cardY = (canvas.height - cardHeight) / 2;
      
      // Card Shadow (Premium Glow)
      ctx.shadowColor = 'rgba(0, 242, 255, 0.15)';
      ctx.shadowBlur = 60;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 20;

      // Draw glassmorphic card
      ctx.fillStyle = 'rgba(20, 20, 25, 0.4)';
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardWidth, cardHeight, 60);
      ctx.fill();
      
      // Card Border (Glass reflection)
      ctx.shadowColor = 'transparent'; // turn off shadow for border
      const borderGradient = ctx.createLinearGradient(cardX, cardY, cardX + cardWidth, cardY + cardHeight);
      borderGradient.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
      borderGradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.05)');
      borderGradient.addColorStop(1, 'rgba(0, 242, 255, 0.3)');
      ctx.strokeStyle = borderGradient;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top branding (PLAYME logo) inside card
      ctx.fillStyle = '#00f2ff';
      ctx.font = 'bold 32px "Courier New", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('PLAYME', cardX + 60, cardY + 80);

      // Draw album cover inside card with glowing shadow
      const imgSize = 700;
      const imgX = (canvas.width - imgSize) / 2;
      const imgY = cardY + 140;
      
      // Album cover glow
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 20;
      
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(imgX, imgY, imgSize, imgSize, 40);
      ctx.fill(); // fill to create the shadow
      ctx.clip(); // clip for the image
      ctx.drawImage(coverImg, imgX, imgY, imgSize, imgSize);
      ctx.restore();
      
      ctx.shadowColor = 'transparent'; // reset shadow

      // Draw text
      ctx.textAlign = 'center';
      
      // Track Title (Gradient Text)
      const titleGradient = ctx.createLinearGradient(0, imgY + imgSize + 80, 0, imgY + imgSize + 130);
      titleGradient.addColorStop(0, '#ffffff');
      titleGradient.addColorStop(1, '#cccccc');
      ctx.fillStyle = titleGradient;
      ctx.font = 'bold 64px sans-serif';
      let title = currentTrack.title;
      if (title.length > 25) title = title.substring(0, 22) + '...';
      ctx.fillText(title, canvas.width / 2, imgY + imgSize + 110);

      // Artist Name
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.font = '500 42px sans-serif';
      ctx.fillText(currentTrack.artist, canvas.width / 2, imgY + imgSize + 180);

      // Playback Progress Bar (Mock UI)
      const barY = cardY + cardHeight - 120;
      const barX = cardX + 80;
      const barWidth = cardWidth - 160;
      
      // Background track
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barWidth, 8, 4);
      ctx.fill();
      
      // Active track (Cyan gradient)
      const activeBarGradient = ctx.createLinearGradient(barX, 0, barX + (barWidth * 0.4), 0);
      activeBarGradient.addColorStop(0, '#00f2ff');
      activeBarGradient.addColorStop(1, '#e3d4ff');
      ctx.fillStyle = activeBarGradient;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barWidth * 0.4, 8, 4);
      ctx.fill();
      
      // Playhead dot (Glow)
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#00f2ff';
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(barX + (barWidth * 0.4), barY + 4, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      
      // Time text
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '24px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('1:24', barX, barY + 45);
      ctx.textAlign = 'right';
      ctx.fillText('3:45', barX + barWidth, barY + 45);

      // Bottom "Listen on Playme" CTA
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '600 40px sans-serif';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 5;
      ctx.fillText('Tap to listen on Playme', canvas.width / 2, canvas.height - 120);
      ctx.shadowColor = 'transparent';

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!blob) throw new Error('Failed to create blob');

      const file = new File([blob], 'story-share.jpg', { type: 'image/jpeg' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Listening to ${currentTrack.title}`,
          text: `Check out ${currentTrack.title} by ${currentTrack.artist} on Playme!`,
          files: [file],
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `playme-story-${currentTrack.id}.jpg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error('Failed to share story:', err);
      alert('Could not generate story image. Please try again.');
    } finally {
      setIsSharingStory(false);
      setShowMoreMenu(false);
    }
  };

  const isYtActive = currentTrack?.isYoutube && !isYtFallbackActive && activeTab === TabletTab.HOME;
  const isPodcastPlayerActive = currentTrack?.isPodcast && currentTrack?.isYoutube && !showDashboard && activeTab === TabletTab.HOME;

  // Hide YouTube End Screen cards cleanly by crossfading to blurred album art in the last 15s
  const [hideYtEndCards, setHideYtEndCards] = useState<boolean>(() => {
    try {
      return localStorage.getItem('playme_hide_yt_endcards') !== 'false';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    const onChanged = (e: Event) => {
      const enabled = (e as CustomEvent)?.detail?.enabled;
      if (typeof enabled === 'boolean') setHideYtEndCards(enabled);
    };
    window.addEventListener('playme-hide-endcards-changed', onChanged);
    return () => window.removeEventListener('playme-hide-endcards-changed', onChanged);
  }, []);
  const isNearVideoEnd = Boolean(
    hideYtEndCards &&
    isYtActive &&
    !isPodcastPlayerActive &&
    !currentTrack?.isPodcast &&
    lyricMode === 'off' &&
    duration > 40 &&
    currentTime >= duration - 15
  );

  // ========== LYRICS SYSTEM (LRCLIB + Genius + Local) ==========
  const [lyricsResult, setLyricsResult] = useState<LyricsResult>({ lines: [], source: 'none', isSynced: false });
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [lastFetchedTrackId, setLastFetchedTrackId] = useState('');

  // Fetch lyrics when track changes using the new LRCLIB service
  useEffect(() => {
    if (!currentTrack) {
      setIsLoadingLyrics(false);
      setLyricsResult({ lines: [], source: 'none', isSynced: false });
      setLastFetchedTrackId('');
      return;
    }
    const trackKey = currentTrack.id;
    if (trackKey === lastFetchedTrackId) return;

    let cancelled = false;
    setLastFetchedTrackId(trackKey);
    setIsLoadingLyrics(true);
    setLyricsResult({ lines: [], source: 'none', isSynced: false });

    const fetchLyrics = async () => {
      try {
        const dur = duration > 10 ? duration : 180;
        const result = await fetchSyncedLyrics(currentTrack.title, currentTrack.artist, dur, currentTrack.youtubeId);
        if (!cancelled) setLyricsResult(result);
      } catch (err) {
        console.warn('[Lyrics] Fetch failed:', err);
      } finally {
        if (!cancelled) setIsLoadingLyrics(false);
      }
    };

    const timer = setTimeout(fetchLyrics, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [currentTrack?.id, currentTrack?.title, currentTrack?.artist]);

  // Re-fetch with correct duration once duration becomes available
  useEffect(() => {
    if (!currentTrack || !duration || duration <= 10) return;
    if (lyricsResult.source === 'none' || (!lyricsResult.isSynced && lyricsResult.lines.length > 0)) {
      let cancelled = false;
      const trackSnapshot = currentTrack;
      // Re-fetch to get better timing with actual duration
      const refetch = async () => {
        try {
          const result = await fetchSyncedLyrics(trackSnapshot.title, trackSnapshot.artist, duration, trackSnapshot.youtubeId);
          if (!cancelled && result.lines.length > 0) setLyricsResult(result);
        } catch (err) { /* silent */ }
      };
      const timer = setTimeout(refetch, 500);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
  }, [duration]);

  // Active lyric computation using binary search with dynamic sync micro-offset calibration
  const tracksLyrics = lyricsResult.lines;
  const hasLyrics = Boolean(currentTrack) && !isLoadingLyrics && lastFetchedTrackId === currentTrack.id && tracksLyrics.length > 0;
  const activeLyricIndex = getActiveLyricIndex(tracksLyrics, currentTime + lyricsOffset);
  const activeLyric = tracksLyrics[activeLyricIndex];
  const nextLyric = tracksLyrics[activeLyricIndex + 1];

  // Auto-exit lyrics mode when the active track has no available lyrics
  useEffect(() => {
    if (!currentTrack || isLoadingLyrics || lastFetchedTrackId !== currentTrack.id) return;
    if (tracksLyrics.length === 0 && lyricMode !== 'off') {
      setLyricMode('off');
      if (videoOpacity === 0.12) setVideoOpacity(1.0);
    }
  }, [currentTrack?.id, isLoadingLyrics, lastFetchedTrackId, tracksLyrics.length, lyricMode, videoOpacity]);

  // Sync YouTube Video into Immersive Lyrics Panel (desktop/tablet only; mobile keeps lyrics full-screen)
  useEffect(() => {
    const isDesktopLayout = typeof window === 'undefined' || window.innerWidth >= 768;
    if (lyricMode !== 'off' && isYtActive && isDesktopLayout) {
      const el = lyricsImageRef.current;
      if (!el) return;

      const updateRect = () => {
        if (window.innerWidth < 768) {
          setPlaceholderRect(null);
          return;
        }
        if (lyricsImageRef.current) {
          setPlaceholderRect(lyricsImageRef.current.getBoundingClientRect());
        }
      };

      // Ensure rect is updated immediately, on resize, and on scroll
      updateRect();
      const observer = new ResizeObserver(updateRect);
      observer.observe(el);
      window.addEventListener('resize', updateRect);
      window.addEventListener('scroll', updateRect, true);
      
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', updateRect);
        window.removeEventListener('scroll', updateRect, true);
        setPlaceholderRect(null);
      };
    } else if (!isPodcastPlayerActive) {
      setPlaceholderRect(null);
    }
  }, [lyricMode, isYtActive, isPodcastPlayerActive, setPlaceholderRect]);

  // Lyrics source label for badge
  const getLyricsSourceLabel = () => {
    switch (lyricsResult.source) {
      case 'youtube-cc': return '♪ YouTube CC';
      case 'lrclib-synced': return '♪ SYNCED';
      case 'lrclib-plain': return 'PLAIN LYRICS';
      case 'genius': return 'GENIUS';
      case 'local': return 'LOCAL';
      default: return '';
    }
  };

  // Auto-scroll lyrics in scroll mode (Amazon Music-style centering)
  useEffect(() => {
    if (lyricMode !== 'scroll' || !lyricsScrollRef.current) return;
    const activeEl = lyricsScrollRef.current.querySelector('[data-lyric-active="true"]') as HTMLElement;
    if (activeEl) {
      const container = lyricsScrollRef.current;
      const containerHeight = container.clientHeight;
      const lineHeight = activeEl.offsetHeight;
      container.scrollTo({
        top: activeEl.offsetTop - containerHeight / 2 + lineHeight / 2,
        behavior: 'smooth'
      });
    }
  }, [activeLyricIndex, lyricMode]);

  // Adaptive overlay strength based on video opacity
  const getOverlayOpacity = () => {
    if (!isYtActive) return 0.7;
    if (videoOpacity >= 0.9) return 0.65;
    if (videoOpacity >= 0.6) return 0.45;
    if (videoOpacity >= 0.3) return 0.25;
    return 0.1;
  };

  const getLyricGlowClass = () => {
    if (!isYtActive) return 'text-glow';
    return videoOpacity >= 0.6 ? 'text-glow-strong' : 'text-glow';
  };

  const isSocialTab = activeTab === TabletTab.SOCIAL_CHAT || activeTab === TabletTab.SOCIAL_PEOPLE;

  useEffect(() => {
    setIsSocialMode(isSocialTab);
    return () => setIsSocialMode(false);
  }, [isSocialTab, setIsSocialMode]);

  const renderNavPill = () => (
    <div className={`flex items-center gap-1 md:gap-4 px-2 py-1.5 rounded-[32px] transition-all duration-500 ${isYtActive ? 'bg-black/50 backdrop-blur-xl border border-white/15 shadow-[0_4px_30px_rgba(0,0,0,0.5)]' : 'bg-white/[0.06] backdrop-blur-md border border-white/10 shadow-[0_2px_20px_rgba(0,0,0,0.3)]'}`}>
      
      {/* Chats → Social Chat Page */}
      <div 
        className="flex flex-col items-center justify-center cursor-pointer min-w-[70px] md:min-w-[80px]"
        onClick={() => handleTabChange(TabletTab.SOCIAL_CHAT)}
      >
        <div className={`rounded-full px-4 py-1.5 relative transition-colors ${activeTab === TabletTab.SOCIAL_CHAT ? (isYtActive ? 'bg-white/20 text-white' : 'bg-pink-500/20 text-pink-400') : 'text-white/50 hover:text-white'}`}>
          <MessageCircle size={22} className={activeTab === TabletTab.SOCIAL_CHAT ? 'fill-current' : ''} />
          {totalUnread > 0 && (
            <div className="absolute -top-1 -right-2 bg-gradient-to-r from-pink-500 to-purple-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full border border-pink-400/50 shadow-sm min-w-[18px] text-center">
              {totalUnread > 99 ? '99+' : totalUnread}
            </div>
          )}
        </div>
        <span className={`text-[10px] md:text-[11px] font-medium mt-0.5 ${activeTab === TabletTab.SOCIAL_CHAT ? (isYtActive ? 'text-white' : 'text-pink-400') : 'text-white/50'}`}>Chats</span>
      </div>

      {/* Contacts → Social People Page */}
      <div 
        className="flex flex-col items-center justify-center cursor-pointer min-w-[70px] md:min-w-[80px]"
        onClick={() => handleTabChange(TabletTab.SOCIAL_PEOPLE)}
      >
        <div className={`rounded-full px-4 py-1.5 relative transition-colors ${activeTab === TabletTab.SOCIAL_PEOPLE ? (isYtActive ? 'bg-white/20 text-white' : 'bg-pink-500/20 text-pink-400') : 'text-white/50 hover:text-white'}`}>
          <UserCircle size={22} className={activeTab === TabletTab.SOCIAL_PEOPLE ? 'fill-current' : ''} />
          {friendRequests.length > 0 && (
            <div className="absolute -top-1 -right-2 bg-purple-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full border border-purple-400/50 shadow-sm min-w-[18px] text-center">
              {friendRequests.length}
            </div>
          )}
        </div>
        <span className={`text-[10px] md:text-[11px] font-medium mt-0.5 ${activeTab === TabletTab.SOCIAL_PEOPLE ? (isYtActive ? 'text-white' : 'text-pink-400') : 'text-white/50'}`}>Contacts</span>
      </div>

      {/* Settings (Opens Settings Modal) */}
      <div 
        className="flex flex-col items-center justify-center cursor-pointer min-w-[70px] md:min-w-[80px]"
        onClick={() => setIsSettingsOpen(true)}
      >
        <div className="rounded-full px-4 py-1.5 transition-colors text-white/50 hover:text-white">
          <Settings size={22} />
        </div>
        <span className="text-[10px] md:text-[11px] font-medium mt-0.5 text-white/50">Settings</span>
      </div>

      {/* Profile / Portfolio Badge (Integrated) */}
      <div className="flex items-center gap-3 pl-2 ml-2 border-l border-white/10 select-none cursor-pointer group pr-2 py-1"
        onClick={() => {
          if (!user) onAuthClick();
          else if (onProfileClick) onProfileClick();
        }}
        title={user ? `Logged in as ${user.displayName}` : 'Sign In / User Profile'}
      >
        <div className="relative">
          <div className="w-8 h-8 rounded-full overflow-hidden border-2 border-pink-500/60 shrink-0 flex items-center justify-center bg-white/5 group-hover:border-pink-400/80 transition-colors">
            {user ? (
              user.photoURL ? (
                <img alt={user.displayName} src={user.photoURL} className="w-full h-full object-cover" />
              ) : (
                <span className="text-[10px] font-bold text-pink-400 uppercase">
                  {(user.displayName || user.email || 'U').slice(0, 2)}
                </span>
              )
            ) : (
              <User className="w-4 h-4 text-gray-400" />
            )}
          </div>
          {isSubscribed && (
            <div className="absolute -top-1 -right-1 bg-black rounded-full p-0.5">
              <Crown size={12} className="text-yellow-400 fill-yellow-400" />
            </div>
          )}
        </div>
        <div className="flex flex-col text-left leading-tight flex-1 min-w-0">
          <span className="text-white text-[11px] font-bold uppercase tracking-wider truncate max-w-[120px]">
            {user ? user.displayName : 'Guest Listener'}
          </span>
          <div className="flex gap-1">
            {user && (
              <button 
                onClick={(e) => { e.stopPropagation(); if (onProfileClick) onProfileClick(); }}
                className="text-[8px] text-[#00f2ff] hover:text-[#00f2ff]/80 font-bold tracking-wider uppercase text-left cursor-pointer"
              >
                MANAGE
              </button>
            )}
            <button 
              onClick={(e) => { e.stopPropagation(); user ? logout() : onAuthClick(); }}
              className="text-[8px] text-pink-400 hover:text-pink-300 font-bold tracking-wider uppercase text-left cursor-pointer"
            >
              {user ? 'LOGOUT' : 'SIGN IN'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div 
      id="playme-fullscreen-player"
      className={`${
        isYtActive ? 'bg-transparent' : 'hero-bg-mav'
      } playme-app-shell min-h-[100dvh] w-full flex flex-col justify-between relative overflow-hidden`}
    >
      {/* Artist Background / Poster Layer */}
      <div 
        className={`absolute inset-0 z-0 select-none pointer-events-none transition-all duration-700 ${
          isYtActive ? 'bg-transparent' : 'bg-[#1a0b0d]'
        }`} 
        id="hero-bg-layer"
      >
        <AnimatePresence mode="wait">
          {!isYtActive && currentTrack && (
            <motion.img
              key={currentTrack.id}
              alt={currentTrack.title}
              className="w-full h-full object-cover"
              style={{ opacity: activeTab === TabletTab.HOME ? 0.85 : (activeTab === TabletTab.SOCIAL_CHAT || activeTab === TabletTab.SOCIAL_PEOPLE) ? 0.04 : 0.25 }}
              src={currentTrack.coverUrl}
              initial={{ opacity: 0 }}
              animate={{ opacity: activeTab === TabletTab.HOME ? 0.85 : (activeTab === TabletTab.SOCIAL_CHAT || activeTab === TabletTab.SOCIAL_PEOPLE) ? 0.04 : 0.25 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5 }}
            />
          )}
        </AnimatePresence>
        
        {/* Cinematic Backdrop overlays — adaptive to video poster mode for lyric readability */}
        <div 
          className={`absolute inset-0 transition-opacity duration-700 ${
            isYtActive 
              ? 'bg-gradient-to-t from-black/95 via-black/30 to-black/15' 
              : 'bg-gradient-to-t from-[#1a0b0d]/90 via-[#1a0b0d]/30 to-transparent'
          }`} 
          style={{ opacity: getOverlayOpacity() }}
        />
        {/* Extra left-side gradient for lyrics readability on bright video */}
        {isYtActive && (
          <div 
            className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/20 to-transparent transition-opacity duration-700"
            style={{ opacity: videoOpacity >= 0.6 ? 0.8 : 0.3 }}
          />
        )}
      </div>

      {/* Clean Album-Art Curtain covering YouTube End Screen cards in the final 15s of music videos */}
      {isYtActive && currentTrack?.coverUrl && (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-[10] pointer-events-none transition-opacity duration-700 ease-out overflow-hidden ${
            isNearVideoEnd ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="absolute inset-0 bg-[#0b070e]" />
          <img
            src={currentTrack.coverUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-70"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/35" />
        </div>
      )}

        {/* Top Header Navigation — Hidden in full-screen Social/Chat mode */}
        {!isSocialTab && (
        <nav className={`relative z-[35] flex items-center justify-between px-3 sm:px-6 md:px-8 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 md:py-4 shrink-0 gap-2 md:gap-4 transition-opacity duration-300 ${(lyricMode !== 'off' || (isPodcastPlayerActive && isPodcastTheaterFullscreen)) ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
          {/* LEFT: PlayMe Logo */}
          <div 
            onClick={() => {
              handleTabChange(TabletTab.HOME);
              setShowDashboard(false);
              setLyricMode('off');
              if (videoOpacity === 0.12) setVideoOpacity(1.0);
              // Jump to top immediately
              if (homePlayerScrollRef.current) {
                homePlayerScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
              }
              setTimeout(() => {
                if (homePlayerScrollRef.current) {
                  homePlayerScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                }
              }, 100);
            }}
            className={`flex items-center space-x-2 cursor-pointer group shrink-0 ${lyricMode !== 'off' ? 'pointer-events-none' : 'pointer-events-auto'}`}
            title="Playme Player"
          >
            <span className="md:hidden flex items-center">
              <Logo size={26} withText={false} theme="dark" animate />
            </span>
            <span className="hidden md:flex items-center space-x-2">
              <Logo size={32} theme="dark" animate />
              <ArrowLeft className="w-4 h-4 text-pink-500 group-hover:-translate-x-0.5 transition-transform" />
            </span>
          </div>

          {/* CENTER: Contextual Navigation (Search or Nav Pill) */}
          <div className={`flex-1 flex justify-center items-center transition-opacity duration-500 ${lyricMode !== 'off' ? 'opacity-0 pointer-events-none' : 'opacity-100'} select-none`}>
            {isSocialTab ? (
              renderNavPill()
            ) : (
              <div className="w-full max-w-lg mx-auto px-1 md:px-2 transition-opacity duration-300">
                <div className="search-bar-spotify flex items-center px-3 md:px-4 py-2 md:py-2.5 w-full">
                  <Search className="w-4 h-4 text-gray-400 shrink-0" />
                  <input 
                    className="bg-transparent border-none focus:ring-0 text-[13px] md:text-sm w-full ml-2 md:ml-3 placeholder-gray-500 text-white outline-none font-medium" 
                    placeholder="What do you want to play?" 
                    type="text"
                    value={searchQuery}
                    onFocus={() => {
                      if (activeTab !== TabletTab.GENRES) {
                        handleTabChange(TabletTab.GENRES);
                      }
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      if (activeTab !== TabletTab.GENRES) {
                        handleTabChange(TabletTab.GENRES);
                      }
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Compact mobile utility buttons (< md only; desktop keeps signature right rail + bottom pill) */}
          <div className="flex items-center shrink-0 gap-1.5 pointer-events-auto">
            <div className="flex md:hidden items-center gap-1">
              <button
                type="button"
                onClick={() => setShowQueueDrawer(true)}
                className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 text-white/75 flex items-center justify-center cursor-pointer"
                aria-label="Queue"
              >
                <List size={15} />
              </button>
              {activeRoom && roomMinimized && (
                <button
                  type="button"
                  onClick={() => setRoomMinimized(false)}
                  className="w-8 h-8 rounded-full bg-gradient-to-br from-pink-500/30 to-purple-600/35 border border-pink-400/60 text-pink-200 flex items-center justify-center relative cursor-pointer shadow-[0_0_12px_rgba(236,72,153,0.4)] shrink-0"
                  aria-label="Open Live Room"
                  title={activeRoom.name || 'Live Room'}
                >
                  <Headphones size={14} className="animate-pulse" />
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-pink-500 text-white text-[8px] font-black flex items-center justify-center border border-black leading-none">
                    {Array.isArray(activeRoom.members) ? activeRoom.members.length : 1}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNotifications((v) => !v)}
                className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 text-white/75 flex items-center justify-center relative cursor-pointer"
                aria-label="Notifications"
              >
                <Bell size={15} />
                {(totalUnread + friendRequests.length) > 0 && (
                  <span className="absolute top-0.5 right-0.5 w-2 h-2 bg-[#00f2ff] rounded-full border border-black" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!user) onAuthClick();
                  else if (onProfileClick) onProfileClick();
                }}
                className="w-8 h-8 rounded-full overflow-hidden border border-white/20 bg-white/[0.06] flex items-center justify-center cursor-pointer"
                aria-label="Profile"
              >
                {(socialMe?.avatarUrl || user?.photoURL) ? (
                  <img
                    src={socialMe?.avatarUrl || user?.photoURL || ''}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User size={15} className="text-white/75" />
                )}
              </button>
            </div>
            <div className="hidden md:block w-10 h-10 pointer-events-none" />
          </div>
        </nav>
        )}

        {/* Content Area */}
        <div className="relative z-[10] flex-grow flex h-full px-3 sm:px-5 md:px-6 lg:px-8 items-center overflow-hidden">
          {/* Navigation Bar (Single clean Bottom Nav on Mobile, Left Sidebar on Desktop) — Hidden in full-screen Social/Chat mode */}
          {!isSocialTab && (
          <aside className={`fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] md:bottom-auto left-1/2 md:left-4 lg:left-6 xl:left-8 md:top-1/2 -translate-x-1/2 md:-translate-x-0 md:-translate-y-1/2 flex flex-row md:flex-col justify-center z-[100] pointer-events-auto transition-opacity duration-300 w-[94%] max-w-[440px] md:w-auto md:max-w-none ${(lyricMode !== 'off' || (isPodcastPlayerActive && isPodcastTheaterFullscreen)) ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
            <div className="hidden md:flex mb-4">
              <button 
                onClick={() => {
                  handleTabChange(TabletTab.HOME);
                  setShowDashboard(false); // Force show player view
                  // Immediately jump to top
                  if (homePlayerScrollRef.current) {
                    homePlayerScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                  }
                  setTimeout(() => {
                    if (homePlayerScrollRef.current) {
                      homePlayerScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                    }
                  }, 100);
                }}
                className={`glass-mav w-10 h-10 rounded-xl flex items-center justify-center hover:bg-white/20 transition-all hover:scale-105 cursor-pointer text-white ${
                  activeTab === TabletTab.HOME && !showDashboard ? 'ring-1 ring-pink-500 bg-pink-500/20' : ''
                }`}
                title="Go to Home Player"
              >
                <Logo size={20} withText={false} theme="dark" animate={true} />
              </button>
            </div>
            <div className="glass-dark-mav w-full md:w-14 rounded-[2rem] md:rounded-3xl py-3 px-4 md:px-0 md:py-6 flex flex-row md:flex-col items-center justify-around md:justify-center space-x-2 md:space-x-0 md:space-y-6 sidebar-nav-scroll shadow-2xl backdrop-blur-xl border border-white/10" id="sidebar-nav">
              <button 
                onClick={() => {
                  if (activeTab === TabletTab.HOME && showDashboard) {
                    if (dashboardScrollRef.current) {
                      dashboardScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  } else {
                    handleTabChange(TabletTab.HOME);
                    setShowDashboard(true); // Force show dashboard view
                  }
                }}
                className={`p-3 md:p-2 rounded-2xl transition-all cursor-pointer shrink-0 ${activeTab === TabletTab.HOME && showDashboard ? 'text-white bg-white/15' : 'text-gray-400 hover:text-pink-400'}`}
                title="Home Dashboard"
              >
                <Home className="w-6 h-6 md:w-5 md:h-5" />
              </button>
              <button 
                onClick={() => {
                  if (activeTab === TabletTab.GENRES) {
                    if (otherTabsScrollRef.current) {
                      otherTabsScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  } else {
                    handleTabChange(TabletTab.GENRES);
                  }
                }}
                className={`p-3 md:p-2 rounded-2xl transition-all cursor-pointer shrink-0 ${activeTab === TabletTab.GENRES ? 'text-white bg-white/15' : 'text-gray-400 hover:text-pink-400'}`}
                title="Discover & Search"
              >
                <Search className="w-6 h-6 md:w-5 md:h-5" />
              </button>
              <button 
                onClick={() => {
                  if (activeTab === TabletTab.LIVE) {
                    if (otherTabsScrollRef.current) {
                      otherTabsScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  } else {
                    handleTabChange(TabletTab.LIVE);
                  }
                }}
                className={`p-3 md:p-2 rounded-2xl transition-all cursor-pointer shrink-0 ${activeTab === TabletTab.LIVE ? 'text-white bg-white/15' : 'text-gray-400 hover:text-pink-400'}`}
                title="Live Music"
              >
                <Music className="w-6 h-6 md:w-5 md:h-5" />
              </button>
              <button 
                onClick={() => {
                  if (activeTab === TabletTab.FAVORITES) {
                    if (otherTabsScrollRef.current) {
                      otherTabsScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  } else {
                    handleTabChange(TabletTab.FAVORITES);
                  }
                }}
                className={`p-3 md:p-2 rounded-2xl transition-all cursor-pointer shrink-0 ${activeTab === TabletTab.FAVORITES ? 'text-white bg-white/15' : 'text-gray-400 hover:text-pink-400'}`}
                title="Library"
              >
                <Folder className="w-6 h-6 md:w-5 md:h-5" />
              </button>
              <button 
                onClick={() => {
                  if (activeTab === TabletTab.LIBRARY) {
                    if (otherTabsScrollRef.current) {
                      otherTabsScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  } else {
                    handleTabChange(TabletTab.LIBRARY);
                  }
                }}
                className={`p-3 md:p-2 rounded-2xl transition-all cursor-pointer shrink-0 ${activeTab === TabletTab.LIBRARY ? 'text-white bg-white/15' : 'text-gray-400 hover:text-pink-400'}`}
                title="Upload & Manage"
              >
                <List className="w-6 h-6 md:w-5 md:h-5" />
              </button>
              <button
                onClick={() => handleTabChange(TabletTab.SOCIAL_CHAT)}
                className="md:hidden p-3 rounded-2xl transition-all cursor-pointer shrink-0 text-gray-400 hover:text-pink-400 relative"
                title="Chats"
              >
                <MessageCircle className="w-6 h-6" />
                {totalUnread > 0 && (
                  <span className="absolute top-2 right-2 w-2 h-2 bg-pink-500 rounded-full border border-black" />
                )}
              </button>
            </div>
          </aside>
          )}

          <div className={`flex-1 flex flex-col h-full px-0 md:px-20 lg:px-24 xl:px-28 justify-between min-w-0 select-none overflow-hidden relative ${
            (!isSocialTab && currentTrack && (activeTab !== TabletTab.HOME || showDashboard))
              ? 'pb-[152px] md:pb-0'
              : 'pb-[86px] md:pb-0'
          }`}>
            <div className="flex-1 flex flex-col h-full max-w-[1600px] mx-auto w-full min-w-0 justify-between overflow-hidden relative">
            <AnimatePresence mode="wait">
              {activeTab === TabletTab.HOME ? (
                showDashboard ? (
                  <motion.div
                    key="dashboard"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
                    className="flex-grow h-full w-full relative z-30"
                  >
                    <div ref={dashboardScrollRef} className="flex-grow overflow-y-auto pb-4 h-full custom-scroll w-full relative">
                  <style>{`
                    .custom-scroll {
                      scrollbar-width: none;
                      -ms-overflow-style: none;
                    }
                    .custom-scroll::-webkit-scrollbar {
                      display: none;
                      width: 0;
                      height: 0;
                    }
                  `}</style>
                  <ErrorBoundary inline>
                    <Suspense fallback={<div className="w-full h-full flex items-center justify-center"><div className="w-8 h-8 border-4 border-white/20 border-t-white rounded-full animate-spin"></div></div>}>
                      <HomeDashboardView
                        onBrowseAll={() => {
                          setInitialDiscoverCategoryId(null);
                          setDiscoverSubTab('cloud');
                          handleTabChange(TabletTab.GENRES);
                        }}
                        onSelectCategory={(catId) => {
                          setSearchQuery('');
                          setInitialDiscoverCategoryId(catId);
                          setDiscoverSubTab('cloud');
                          handleTabChange(TabletTab.GENRES);
                        }}
                        onOpenPodcasts={() => {
                          setSearchQuery('');
                          setInitialDiscoverCategoryId(null);
                          setDiscoverSubTab('local');
                          handleTabChange(TabletTab.GENRES);
                        }}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              </motion.div>
              ) : isPodcastPlayerActive ? (
                <motion.div
                  key="podcast"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.08 }}
                  className="flex-grow flex flex-col h-full w-full relative z-30 min-h-0"
                >
                  <PodcastPlayerView
                    onBack={() => {
                      setIsPodcastTheaterFullscreen(false);
                      setShowDashboard(true);
                    }}
                    onOpenQueue={() => setShowQueueDrawer(true)}
                    onFullscreenChange={setIsPodcastTheaterFullscreen}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="player"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.1 }}
                  className="flex-grow h-full w-full relative z-30"
                >
                  <div 
                    ref={homePlayerScrollRef}
                    onScroll={handleScroll}
                    onTouchStart={handleMobileOverlayWake}
                    id="home-player-scroll-container"
                    className={`flex-grow h-full pr-1.5 custom-scroll scroll-smooth w-full relative ${
                      lyricMode === 'off' ? 'overflow-y-auto pb-24' : 'overflow-hidden pb-4'
                    }`}
                    onClick={(e) => {
                      if (lyricMode !== 'off') return;
                      const target = e.target as HTMLElement;
                      // Ignore clicks on functional buttons or interactive areas
                      if (target.closest('button, a, input, [role="button"], .playback-bar, #artist-carousel, .song-actions-menu, .lyric-mode-pill')) return;
                      
                      // Do nothing if no lyrics are available
                      if (!hasLyrics) return;
                      
                      setLyricMode('scroll');
                      if (currentTrack?.isYoutube) {
                        setVideoOpacity(0.12);
                      }
                    }}
                  >
                  <style>{`
                    #home-player-scroll-container {
                      scrollbar-width: none;
                      -ms-overflow-style: none;
                    }
                    #home-player-scroll-container::-webkit-scrollbar {
                      display: none;
                      width: 0;
                      height: 0;
                    }
                  `}</style>

                  {/* FIRST FOLD: The player UI itself */}
                  <div className={`h-[calc(100dvh-140px)] min-h-[calc(100dvh-140px)] max-h-[calc(100dvh-140px)] flex flex-col justify-between w-full pb-8 ${
                    lyricMode === 'off' ? 'pt-12 md:pt-16' : 'pt-2.5 md:pt-4'
                  }`}>
                    {/* Left Controller Panel occupies full width space */}
                    <div className={`flex flex-col h-full w-full transition-all duration-300 flex-grow min-h-0 pb-4 px-4 md:px-0 ${lyricMode === 'off' ? 'justify-end' : 'justify-start'}`}>
                      {/* Tagline */}
                      <div className={`flex flex-col h-full min-h-0 ${lyricMode === 'off' ? 'mt-10 md:mt-16 justify-end' : 'mt-2 md:mt-3 flex-grow'}`}>
                        {!isYtActive && (
                          <span className="uppercase tracking-widest text-[9px] font-bold text-pink-500 mb-1 block animate-pulse">
                            Hot Music • Playme Live
                          </span>
                        )}
                        {currentTrack && (
                          <div className={`flex flex-col space-y-3 flex-grow min-h-0 ${lyricMode === 'off' ? 'w-full max-w-none justify-end' : 'w-full max-w-none h-full justify-start'}`}>
                            {lyricMode === 'off' && !isYtActive && (
                              <div className="w-full flex justify-center py-6 md:py-10 animate-floating shrink-0">
                                <div className="relative group select-none">
                                  {/* Soft ambient glow behind cover */}
                                  <div 
                                    className="absolute -inset-1.5 rounded-[24px] bg-gradient-to-r from-pink-500/30 to-purple-600/30 blur-xl opacity-75 group-hover:opacity-100 transition-opacity duration-500"
                                  />
                                  <img
                                    src={currentTrack.coverUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60'}
                                    alt={currentTrack.title}
                                    className="w-48 h-48 sm:w-56 sm:h-56 md:w-72 md:h-72 lg:w-80 lg:h-80 object-cover rounded-[24px] border border-white/10 shadow-[0_24px_50px_rgba(0,0,0,0.6)] relative z-10 select-none pointer-events-none"
                                  />
                                </div>
                              </div>
                            )}

                            {/* ===== IMMERSIVE LYRICS — Amazon Music Style Full Screen Overlay ===== */}
                            {lyricMode !== 'off' && (
                              <div className="fixed inset-0 z-[35] bg-black overflow-hidden flex flex-col animate-fade-in"
                                onClick={(e) => {
                                  const target = e.target as HTMLElement;
                                  
                                  // Ignore clicks on functional buttons or interactive areas
                                  if (target.closest('button, a, input, [role="button"], .playback-bar, .lyric-line, .lyric-immersive-single, .lyric-immersive-next, .song-actions-menu, .lyric-mode-pill, .lyric-sync-controller')) return;
                                  
                                  // Ignore if clicking the scrollbar of the lyrics container
                                  if (target.classList.contains('lyrics-immersive-scroll') && e.clientX >= target.getBoundingClientRect().right - 20) {
                                    return;
                                  }

                                  setLyricMode('off');
                                  if (videoOpacity === 0.12) setVideoOpacity(1.0);
                                }}
                              >
                                {/* Amazon Music style blurred background */}
                                <div 
                                  className="absolute inset-0 bg-cover bg-center"
                                  style={{ 
                                    backgroundImage: `url(${currentTrack.coverUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60'})`,
                                    transform: 'scale(1.15)',
                                    filter: 'blur(48px) brightness(0.75) saturate(1.15)'
                                  }}
                                />
                                {/* Amazon Music style darkening overlay gradient (darker on right for lyrics) */}
                                <div 
                                  className="absolute inset-0"
                                  style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.20), rgba(0,0,0,0.55))' }} 
                                />

                                {/* Top Bar: Close Button (Chevron Down) + Compact Track Header on Mobile */}
                                <div className="absolute top-0 left-0 right-0 px-4 pt-4 pb-3 md:p-6 flex items-center gap-3 z-50 bg-gradient-to-b from-black/80 via-black/40 to-transparent md:bg-none">
                                  <button onClick={() => {
                                      setLyricMode('off');
                                      if (videoOpacity === 0.12) setVideoOpacity(1.0);
                                    }} 
                                    className="p-2.5 md:p-3 bg-white/10 hover:bg-white/15 rounded-full text-white/80 hover:text-white transition-all backdrop-blur-md cursor-pointer shrink-0"
                                  >
                                    <ChevronDown size={24} />
                                  </button>
                                  <div className="flex md:hidden items-center gap-2.5 min-w-0 flex-1">
                                    <img
                                      src={currentTrack.coverUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60'}
                                      alt=""
                                      className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/15 shadow-lg"
                                    />
                                    <div className="min-w-0">
                                      <p className="text-sm font-bold text-white truncate leading-tight">{currentTrack.title || 'Unknown'}</p>
                                      <p className="text-[11px] font-medium text-white/65 truncate">{currentTrack.artist || 'Unknown Artist'}</p>
                                    </div>
                                  </div>
                                </div>

                                {/* Two-panel layout (Mobile: full-height crisp lyrics; Desktop: side-by-side art + lyrics) */}
                                <div className="relative z-10 flex flex-col md:flex-row h-full min-h-0 w-full pt-20 px-4 sm:px-6 md:px-16 pb-[178px] md:pb-[160px] gap-4 md:gap-16">
                                  
                                  {/* Left Panel — Album Art / YT Video ONLY on Desktop/Tablet */}
                                  <div className="hidden md:flex flex-col items-start justify-center shrink-0 md:w-[45%] h-full max-h-[80vh]">
                                    <img
                                      ref={lyricsImageRef}
                                      src={currentTrack.coverUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60'}
                                      alt={currentTrack.title}
                                      className={`immersive-album-cover w-64 h-64 sm:w-80 sm:h-80 md:w-96 md:h-96 lg:w-[460px] lg:h-[460px] object-cover select-none pointer-events-none shadow-2xl rounded-[32px] transition-opacity duration-500 ${isYtActive ? 'opacity-0' : 'opacity-100'}`}
                                    />
                                  </div>

                                  {/* Right Panel — Lyrics */}
                                  <div className="flex-1 min-h-0 flex flex-col justify-center overflow-hidden h-full md:w-[55%] pb-2 md:pb-8 rounded-[24px] md:rounded-[32px] md:backdrop-blur-[12px]">
                                    
                                    {/* SCROLL MODE — Full immersive lyrics */}
                                    {lyricMode === 'scroll' && (
                                      <div 
                                        ref={lyricsScrollRef} 
                                        className="lyrics-immersive-scroll flex flex-col gap-2 px-2 md:px-8 h-full w-full overflow-y-auto overscroll-contain"
                                      >
                                        {tracksLyrics.length === 0 && !isLoadingLyrics ? (
                                          <div className="h-full flex items-center justify-center">
                                            <p className="text-white/50 text-xl md:text-2xl font-bold">No lyrics available for this track.</p>
                                          </div>
                                        ) : (
                                          <>
                                            <div className="h-[30vh] shrink-0" /> {/* Top padding so active line is centered */}
                                            {tracksLyrics.map((line, idx) => {
                                              const isActive = idx === activeLyricIndex;
                                              const isPast = idx < activeLyricIndex;
                                              return (
                                                <p
                                                  key={idx}
                                                  data-lyric-active={isActive ? 'true' : 'false'}
                                                  onClick={() => seek(line.time)}
                                                  className={`lyric-line w-full text-left py-1.5 md:py-2 transition-all duration-300 cursor-pointer focus:outline-none flex items-start ${
                                                    isActive
                                                      ? 'text-white text-[1.6rem] sm:text-3xl md:text-[2.5rem] leading-snug md:leading-tight font-black opacity-100 scale-100 drop-shadow-[0_2px_20px_rgba(255,255,255,0.2)] lyric-immersive-active-anim'
                                                      : isPast
                                                        ? 'text-white text-xl sm:text-2xl md:text-[1.75rem] font-bold opacity-25 scale-[0.98]'
                                                        : 'text-white text-xl sm:text-2xl md:text-[1.75rem] font-bold opacity-55 md:opacity-45 scale-[0.98] hover:opacity-70'
                                                  }`}
                                                >
                                                  {line.text}
                                                </p>
                                              );
                                            })}
                                            <div className="h-[40vh] shrink-0" /> {/* Bottom padding */}
                                          </>
                                        )}
                                      </div>
                                    )}

                                    {/* LINE MODE — Single active + next preview */}
                                    {lyricMode === 'line' && (
                                      <div className="flex flex-col gap-6 justify-center px-4 md:px-8 h-full">
                                        <p key={activeLyricIndex} className="lyric-immersive-single lyric-immersive-active-anim select-none text-center md:text-left">
                                          {activeLyric ? (
                                            <WordByWordLine
                                              text={activeLyric.text}
                                              startTime={activeLyric.time}
                                              endTime={nextLyric ? nextLyric.time : duration}
                                              currentTime={currentTime + lyricsOffset}
                                              glowClass=""
                                              activeColorClass="text-white"
                                              inactiveColorClass="text-white/30"
                                            />
                                          ) : (
                                            isLoadingLyrics ? "✨ Loading lyrics..." : <span className="text-white/50 text-xl md:text-2xl font-bold">No lyrics available</span>
                                          )}
                                        </p>
                                        {nextLyric && (
                                          <p className="lyric-immersive-next select-none truncate">
                                            {nextLyric.text}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                
                                {/* Amazon Music Style Bottom Playback Bar */}
                                <div className="absolute bottom-0 left-0 right-0 p-6 md:p-8 flex flex-col gap-4 bg-gradient-to-t from-black via-black/80 to-transparent z-50 pointer-events-auto">
                                  {/* Top Row: Info + Actions */}
                                  <div className="flex items-center justify-between">
                                    <div className="flex flex-col max-w-[50%] md:max-w-[40%] lg:max-w-[30%]">
                                      <h3 className="text-xl md:text-2xl lg:text-3xl font-black text-white leading-tight truncate capitalize drop-shadow-md">
                                        {currentTrack.title || 'Unknown'}
                                      </h3>
                                      <p className="text-sm md:text-base lg:text-lg font-bold text-white/70 truncate drop-shadow-md">
                                        {currentTrack.artist || 'Unknown Artist'}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-3 md:gap-4">
                                      <SongActionsMenu
                                        track={currentTrack}
                                        direction="up"
                                        onViewArtist={(name) => setActiveArtistDrawer(name)}
                                        onViewCredits={() => setShowCreditsModal(true)}
                                      />

                                      {/* Lyric Mode Toggles (only shown when track has lyrics) */}
                                      {hasLyrics && (
                                        <div className="flex bg-black/50 border border-white/10 rounded-full p-1 select-none shrink-0 backdrop-blur-xl shadow-2xl">
                                          <button onClick={() => { setLyricMode('off'); if (videoOpacity === 0.12) setVideoOpacity(1.0); }} className={`p-1.5 md:p-2 rounded-full transition-all cursor-pointer ${lyricMode === 'off' ? 'bg-white/20 text-white shadow-sm' : 'text-white/50 hover:text-white/80'}`} title="Lyrics Off"><EyeOff size={16} /></button>
                                          <button onClick={() => setLyricMode('line')} className={`p-1.5 md:p-2 rounded-full transition-all cursor-pointer ${lyricMode === 'line' ? 'bg-[#00f2ff]/20 text-[#00f2ff] shadow-sm' : 'text-white/50 hover:text-white/80'}`} title="Line-by-Line Lyrics"><AlignLeft size={16} /></button>
                                          <button onClick={() => setLyricMode('scroll')} className={`p-1.5 md:p-2 rounded-full transition-all cursor-pointer ${lyricMode === 'scroll' ? 'bg-[#00f2ff]/20 text-[#00f2ff] shadow-sm' : 'text-white/50 hover:text-white/80'}`} title="Full Scrolling Lyrics"><ScrollText size={16} /></button>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Progress Bar (grab & slide smoothly left/right) */}
                                  <div className="w-full flex items-center gap-3">
                                    <span className="text-[10px] md:text-xs text-white/60 font-medium w-8 md:w-10 text-right font-mono tracking-wider tabular-nums">
                                      {formatTime(scrubPreviewTime ?? currentTime)}
                                    </span>
                                    <SeekBar
                                      className="flex-grow"
                                      currentTime={currentTime}
                                      duration={duration}
                                      onSeek={seek}
                                      onScrubStart={handleMobileOverlayWake}
                                      onScrubChange={setScrubPreviewTime}
                                      fillClassName="bg-white group-hover:bg-[#00f2ff]"
                                      trackClassName="bg-white/20 h-1.5 md:h-2"
                                      alwaysShowThumb
                                    />
                                    <span className="text-[10px] md:text-xs text-white/60 font-medium w-8 md:w-10 text-left font-mono tracking-wider tabular-nums">
                                      -{formatTime(Math.max(0, duration - (scrubPreviewTime ?? currentTime)))}
                                    </span>
                                  </div>

                                  {/* Playback Controls Row */}
                                  <div className="flex items-center justify-between px-2 md:px-8 mt-1">
                                    <div className="flex items-center gap-4">
                                      <button onClick={(e) => { e.stopPropagation(); toggleShuffle(); }} className={`p-2 rounded-full cursor-pointer ${isShuffle ? 'text-[#00f2ff]' : 'text-white/50 hover:text-white'}`}>
                                        <Shuffle size={20} />
                                      </button>
                                      <button onClick={(e) => { e.stopPropagation(); prevTrack(); }} className="p-2 text-white/70 hover:text-white cursor-pointer active:scale-95 transition-transform">
                                        <SkipBack size={24} />
                                      </button>
                                    </div>
                                    
                                    <button 
                                      onClick={(e) => { e.stopPropagation(); togglePlay(); }}
                                      className="w-14 h-14 md:w-16 md:h-16 flex items-center justify-center bg-white rounded-full hover:scale-105 active:scale-95 transition-transform text-black cursor-pointer shadow-[0_0_20px_rgba(255,255,255,0.3)]"
                                    >
                                      {isPlaying ? <Pause size={28} className="fill-black" /> : <Play size={28} className="fill-black ml-1.5" />}
                                    </button>

                                    <div className="flex items-center gap-4">
                                      <button onClick={(e) => { e.stopPropagation(); nextTrack(); }} className="p-2 text-white/70 hover:text-white cursor-pointer active:scale-95 transition-transform">
                                        <SkipForward size={24} />
                                      </button>
                                      <button onClick={(e) => { e.stopPropagation(); toggleRepeat(); }} className={`p-2 rounded-full cursor-pointer ${isRepeat ? 'text-[#00f2ff]' : 'text-white/50 hover:text-white'}`}>
                                        <Repeat size={20} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Normal Dashboard Song Title + Artist (Only shown when lyrics are off) */}
                            {lyricMode === 'off' && (
                              <div
                                onMouseEnter={handlePlayerOverlayEnter}
                                onMouseMove={handlePlayerOverlayMove}
                                onMouseLeave={handlePlayerOverlayLeave}
                                className="mt-4 pb-2 shrink-0 min-w-0 pointer-events-auto"
                              >
                                <div
                                  className={`flex flex-col space-y-1 text-left min-w-0 transition-all duration-500 ease-out ${
                                    isPlayerOverlayHidden
                                      ? 'opacity-0 translate-y-2 pointer-events-none'
                                      : 'opacity-100 translate-y-0 pointer-events-auto'
                                  }`}
                                >
                                  <p className={`text-[10px] font-mono uppercase tracking-widest text-pink-500 animate-pulse ${isYtActive ? 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]' : ''}`}>Now Playing</p>
                                  <div className="flex items-center justify-between md:justify-start gap-2 min-w-0 max-w-full">
                                    {/* Mobile: clean 2-line Title + Artist (no truncation) */}
                                    <div className="md:hidden min-w-0 flex-1">
                                      <h2 className={`text-[15px] font-extrabold text-white select-none tracking-tight leading-tight truncate ${isYtActive ? 'drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]' : ''}`}>
                                        {currentTrack.title || 'Unknown'}
                                      </h2>
                                      <p className={`text-xs font-semibold text-[#00f2ff] truncate mt-0.5 ${isYtActive ? 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]' : ''}`}>
                                        {currentTrack.artist || 'Unknown Artist'}
                                      </p>
                                    </div>
                                    {/* Desktop: exact original single-line TITLE by ARTIST */}
                                    <h2 className={`hidden md:block text-lg font-extrabold text-white select-none capitalize tracking-tight leading-tight truncate ${isYtActive ? 'drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]' : ''}`}>
                                      {(currentTrack.title || '').toUpperCase()}
                                      <span className="text-white/40 font-normal lowercase italic px-1.5">by</span>
                                      <span className={`text-[#00f2ff] ${isYtActive ? 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] text-shadow-sm' : 'drop-shadow-[0_0_8px_rgba(0,242,255,0.3)]'}`}>{currentTrack.artist || 'Unknown'}</span>
                                    </h2>
                                    <div className="shrink-0">
                                      <SongActionsMenu
                                        track={currentTrack}
                                        onViewArtist={(name) => setActiveArtistDrawer(name)}
                                        onViewCredits={() => setShowCreditsModal(true)}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Auto-hide hover zone for opacity presets, playback controls, progress bar, and right utility pills */}
                        <div
                          onMouseEnter={handlePlayerOverlayEnter}
                          onMouseMove={handlePlayerOverlayMove}
                          onMouseLeave={handlePlayerOverlayLeave}
                          className="shrink-0 pointer-events-auto"
                        >
                          <div
                            className={`transition-all duration-500 ease-out ${
                              isPlayerOverlayHidden
                                ? 'opacity-0 translate-y-2 pointer-events-none'
                                : 'opacity-100 translate-y-0 pointer-events-auto'
                            }`}
                          >
                        {/* Background Video Mode Selector for YouTube media (desktop/tablet only; keeps mobile clean) */}
                        {currentTrack?.isYoutube && !isYtFallbackActive && (
                          <div className="hidden md:flex mt-3 items-center gap-2 text-[9px] uppercase font-bold tracking-widest text-[#00f2ff]/80 animate-fade-in flex-wrap shrink-0">
                            <div className="flex flex-wrap bg-black/60 border border-white/10 rounded-2xl p-0.5 gap-0.5 max-w-full">
                              <button
                                onClick={() => setVideoOpacity(1.0)}
                                className={`px-2.5 py-0.5 rounded-full transition-all text-[8.5px] font-bold cursor-pointer ${videoOpacity === 1.0 ? 'bg-[#00f2ff] text-black shadow-md shadow-[#00f2ff]/20' : 'text-white/60 hover:text-white'}`}
                                title="Play YouTube video in its absolute full, vibrant physical presentation"
                              >
                                FULL (100%)
                              </button>
                              <button
                                onClick={() => setVideoOpacity(0.8)}
                                className={`px-2.5 py-0.5 rounded-full transition-all text-[8.5px] font-bold cursor-pointer ${videoOpacity === 0.8 ? 'bg-[#00f2ff] text-black shadow-md shadow-[#00f2ff]/20' : 'text-white/60 hover:text-white'}`}
                                title="Rich vibrant video with slightly softened contrast overlays"
                              >
                                VIVID (80%)
                              </button>
                              <button
                                onClick={() => setVideoOpacity(0.4)}
                                className={`px-2.5 py-0.5 rounded-full transition-all text-[8.5px] font-bold cursor-pointer ${videoOpacity === 0.4 ? 'bg-[#00f2ff] text-black shadow-md shadow-[#00f2ff]/20' : 'text-white/60 hover:text-white'}`}
                                title="Softer ambient visualization"
                              >
                                AMBIENT (40%)
                              </button>
                              <button
                                onClick={() => setVideoOpacity(0.12)}
                                className={`px-2.5 py-0.5 rounded-full transition-all text-[8.5px] font-bold cursor-pointer ${videoOpacity === 0.12 ? 'bg-[#00f2ff] text-black shadow-md shadow-[#00f2ff]/20' : 'text-white/60 hover:text-white'}`}
                                title="Dim backdrop accent"
                              >
                                DIM (12%)
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Mobile-only clean stacked controls (< md) */}
                        <div className="md:hidden mt-3 pt-2.5 pb-1 px-1 flex flex-col gap-3 w-full rounded-2xl bg-gradient-to-t from-black/75 via-black/40 to-transparent">
                          {/* Full-width draggable progress bar */}
                          <div className="w-full space-y-1.5">
                            <SeekBar
                              currentTime={currentTime}
                              duration={duration}
                              onSeek={seek}
                              onScrubStart={handleMobileOverlayWake}
                              onScrubChange={setScrubPreviewTime}
                              fillClassName="bg-pink-500"
                              trackClassName="bg-white/20 h-1.5"
                              alwaysShowThumb
                            />
                            <div className="flex justify-between text-[10px] text-white/65 font-bold font-mono tabular-nums">
                              <span>{formatTime(scrubPreviewTime ?? currentTime)}</span>
                              <span>{formatTime(duration)}</span>
                            </div>
                          </div>

                          {/* Centered thumb-friendly transport row */}
                          <div className="flex items-center justify-between w-full px-1">
                            {currentTrack ? (
                              <button
                                type="button"
                                onClick={() => toggleFavorite(currentTrack.id)}
                                className="p-2.5 rounded-full bg-white/5 border border-white/10 active:scale-95 transition-all cursor-pointer flex items-center justify-center"
                                aria-label="Favorite"
                              >
                                <Heart
                                  className={`w-4 h-4 ${
                                    isFavorite(currentTrack.id)
                                      ? 'text-pink-500 fill-pink-500 drop-shadow-[0_0_8px_rgba(236,72,153,0.6)]'
                                      : 'text-white/70'
                                  }`}
                                />
                              </button>
                            ) : <div className="w-9" />}

                            <button
                              type="button"
                              onClick={prevTrack}
                              className="p-2 text-white/85 active:scale-95 transition-transform cursor-pointer"
                              aria-label="Previous track"
                            >
                              <SkipBack className="w-6 h-6 fill-current" />
                            </button>

                            <button
                              type="button"
                              onClick={togglePlay}
                              className="w-14 h-14 bg-gradient-to-br from-pink-500 to-purple-600 rounded-full flex items-center justify-center shadow-[0_0_24px_rgba(236,72,153,0.45)] active:scale-95 transition-transform text-white cursor-pointer"
                              aria-label={isPlaying ? 'Pause' : 'Play'}
                            >
                              {isPlaying ? (
                                <Pause className="w-6 h-6 fill-current" />
                              ) : (
                                <Play className="w-6 h-6 fill-current ml-0.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={nextTrack}
                              className="p-2 text-white/85 active:scale-95 transition-transform cursor-pointer"
                              aria-label="Next track"
                            >
                              <SkipForward className="w-6 h-6 fill-current" />
                            </button>

                            {hasLyrics ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setLyricMode('scroll');
                                  setVideoOpacity(0.12);
                                }}
                                className="p-2.5 rounded-full bg-[#00f2ff]/15 border border-[#00f2ff]/30 text-[#00f2ff] active:scale-95 transition-all cursor-pointer flex items-center justify-center"
                                aria-label="Open Lyrics"
                              >
                                <ScrollText size={16} />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={toggleRepeat}
                                className="p-2.5 rounded-full bg-white/5 border border-white/10 active:scale-95 transition-all cursor-pointer flex items-center justify-center"
                                aria-label="Repeat"
                              >
                                <Repeat
                                  className={`w-4 h-4 ${
                                    isRepeat ? 'text-pink-500' : 'text-white/70'
                                  }`}
                                />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Desktop/Tablet Player Controls near hero (unchanged) */}
                        <div className="hidden md:flex mt-8 items-center space-x-6">
                          <div className="flex items-center space-x-3 md:space-x-4">
                            <button 
                              onClick={prevTrack}
                              className={`hover:scale-110 active:scale-95 transition-all cursor-pointer ${isYtActive ? 'text-white/80 hover:text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]' : 'text-white/60 hover:text-white'}`}
                            >
                              <SkipBack className="w-5 h-5 fill-current" />
                            </button>
                            <button 
                              onClick={togglePlay}
                              id="mavfarm-play-btn"
                              className="w-12 h-12 md:w-14 h-14 bg-pink-500 rounded-full flex items-center justify-center shadow-lg shadow-pink-500/40 hover:scale-105 active:scale-95 transition-all text-white cursor-pointer"
                            >
                              {isPlaying ? (
                                <Pause className="w-5 h-5 fill-current" />
                              ) : (
                                <Play className="w-5 h-5 fill-current ml-1" />
                              )}
                            </button>
                            <button 
                              onClick={nextTrack}
                              className={`hover:scale-110 active:scale-95 transition-all cursor-pointer ${isYtActive ? 'text-white/80 hover:text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]' : 'text-white/60 hover:text-white'}`}
                            >
                              <SkipForward className="w-5 h-5 fill-current" />
                            </button>

                            {/* Favorite button on Home view */}
                            {currentTrack && (
                              <button 
                                onClick={() => toggleFavorite(currentTrack.id)}
                                className="ml-2 p-2.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/15 hover:scale-110 transition-all cursor-pointer flex items-center justify-center"
                                title={isFavorite(currentTrack.id) ? 'Remove bookmark' : 'Bookmark to My Saved list'}
                              >
                                <Heart 
                                  className={`w-4 h-4 ${
                                    isFavorite(currentTrack.id) 
                                      ? 'text-pink-500 fill-pink-500 scale-110 drop-shadow-[0_0_8px_rgba(236,72,153,0.6)]' 
                                      : 'text-white/60 hover:text-white'
                                  }`} 
                                />
                              </button>
                            )}

                            {/* Repeat button on Home view */}
                            {currentTrack && (
                              <button 
                                onClick={toggleRepeat}
                                className="ml-2 p-2.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/15 hover:scale-110 transition-all cursor-pointer flex items-center justify-center"
                                title={isRepeat ? 'Disable Repeat' : 'Enable Repeat (Play again and again)'}
                              >
                                <Repeat 
                                  className={`w-4 h-4 transition-all ${
                                    isRepeat 
                                      ? 'text-pink-500 scale-110 drop-shadow-[0_0_8px_rgba(236,72,153,0.6)]' 
                                      : 'text-white/60 hover:text-white'
                                  }`} 
                                />
                              </button>
                            )}
                          </div>

                          {/* Progress bar info (grab & slide smoothly left/right) */}
                          <div className="flex-grow max-w-sm space-y-1.5 md:space-y-2">
                            <div className="flex justify-between text-[9px] text-white/50 font-bold uppercase tracking-widest font-mono tabular-nums">
                              <span>{formatTime(scrubPreviewTime ?? currentTime)}</span>
                              <span>{formatTime(duration)}</span>
                            </div>
                            <SeekBar
                              currentTime={currentTime}
                              duration={duration}
                              onSeek={seek}
                              onScrubStart={handleMobileOverlayWake}
                              onScrubChange={setScrubPreviewTime}
                              fillClassName="bg-pink-500"
                              trackClassName="bg-white/20 h-1.5"
                              alwaysShowThumb={false}
                            />
                          </div>
                          
                          {/* Moved Lyric Controls to bottom right (only shown when track has lyrics) */}
                          {hasLyrics && (
                            <div className="flex items-center gap-1.5 md:gap-2 ml-auto">
                              {/* Instagram-style Lyric Mode Toggle Pill */}
                              <div className="lyric-mode-pill flex bg-black/50 backdrop-blur-xl border border-white/10 rounded-full p-1 select-none shrink-0 shadow-2xl">
                                <button
                                  onClick={() => {
                                    setLyricMode('off');
                                    if (videoOpacity === 0.12) setVideoOpacity(1.0); // Revert to full 100% if it was explicitly dimmed for lyrics
                                  }}
                                  className={`p-1.5 rounded-full transition-all cursor-pointer ${lyricMode === 'off' ? 'bg-white/20 text-white shadow-sm' : 'text-white/50 hover:text-white/80'}`}
                                  title="Lyrics Off"
                                >
                                  <EyeOff size={11} />
                                </button>
                                <button
                                  onClick={() => {
                                    setLyricMode('line');
                                    setVideoOpacity(0.12);
                                  }}
                                  className={`p-1.5 rounded-full transition-all cursor-pointer ${lyricMode === 'line' ? 'bg-[#00f2ff]/20 text-[#00f2ff] shadow-sm' : 'text-white/50 hover:text-white/80'}`}
                                  title="Line-by-Line Lyrics"
                                >
                                  <AlignLeft size={11} />
                                </button>
                                <button
                                  onClick={() => {
                                    setLyricMode('scroll');
                                    setVideoOpacity(0.12);
                                  }}
                                  className={`p-1.5 rounded-full transition-all cursor-pointer ${lyricMode === 'scroll' ? 'bg-[#00f2ff]/20 text-[#00f2ff] shadow-sm' : 'text-white/50 hover:text-white/80'}`}
                                  title="Full Scrolling Lyrics"
                                >
                                  <ScrollText size={11} />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Circular Tracks Carousel Slider (smooth 60fps coverflow drag + click-to-slide) */}
                    {carouselTracks.length > 0 && (
                      <div
                        className="relative flex items-center justify-center pt-6 md:pt-12 pb-6 md:pb-12 mt-1 md:mt-2 w-full overflow-hidden md:overflow-visible select-none cursor-grab active:cursor-grabbing"
                        style={{ touchAction: 'pan-y', overscrollBehaviorX: 'contain' }}
                        id="artist-carousel"
                        onMouseLeave={(e) => {
                          setHoveredIndex(null);
                          if (carouselIsPointerDownRef.current) endCarouselDrag(e.clientX);
                        }}
                        onMouseDown={handleCarouselMouseDown}
                        onMouseMove={handleCarouselMouseMove}
                        onMouseUp={handleCarouselMouseUp}
                        onTouchStart={handleCarouselTouchStart}
                        onTouchMove={handleCarouselTouchMove}
                        onTouchEnd={handleCarouselTouchEnd}
                        onTouchCancel={handleCarouselTouchEnd}
                      >
                        <div
                          ref={carouselTrackRowRef}
                          className="flex items-center justify-center gap-1.5 sm:gap-2 md:gap-4 will-change-transform"
                        >
                        {carouselTracks.map(({ track, indexOffset, sourceList, role }) => {
                          const isActive = indexOffset === 0;
                          const isHovered = hoveredIndex === indexOffset;
                          const dist = Math.abs(indexOffset);
                          const ringRadius = 56;
                          const ringCircumference = 2 * Math.PI * ringRadius;
                          const clampedProgress = Math.max(0, Math.min(100, progressPercent));
                          const ringOffset = ringCircumference * (1 - clampedProgress / 100);

                          let wrapperClass = "p-0 bg-transparent rounded-full";
                          let imgClass = "w-14 h-14 opacity-30 group-hover:opacity-100 border border-white/10";
                          let containerClass = "z-0";

                          if (isActive) {
                            wrapperClass = `p-2 md:p-2.5 bg-black/45 md:backdrop-blur-xl rounded-full transition-shadow duration-300 ${
                              isPlaying
                                ? 'shadow-[0_0_38px_rgba(236,72,153,0.45),0_0_18px_rgba(168,85,247,0.35)]'
                                : 'shadow-[0_0_24px_rgba(255,255,255,0.16)]'
                            }`;
                            imgClass = "w-24 h-24 md:w-28 md:h-28 opacity-100 shadow-inner";
                            containerClass = "z-30 mx-2 md:mx-4";
                          } else if (dist === 1) {
                            wrapperClass = "p-0.5 bg-white/10 backdrop-blur-sm rounded-full border border-white/25 shadow-lg";
                            imgClass = "w-16 h-16 md:w-20 md:h-20 opacity-75 group-hover:opacity-100";
                            containerClass = "z-20";
                          } else if (dist === 2) {
                            wrapperClass = "p-0.5 bg-white/5 rounded-full border border-white/15";
                            imgClass = "w-13 h-13 md:w-16 md:h-16 opacity-50 group-hover:opacity-90";
                            containerClass = "z-10";
                          } else {
                            wrapperClass = "p-0 rounded-full";
                            imgClass = "w-10 h-10 md:w-12 md:h-12 opacity-30 group-hover:opacity-75 border border-white/10";
                            containerClass = "z-0 hidden sm:flex";
                          }

                          const roleLabel =
                            role === 'current'
                              ? isPlaying
                                ? 'Now Playing'
                                : 'Paused'
                              : role === 'queue-prev'
                                ? 'Previous'
                                : role === 'queue-next'
                                  ? 'Up Next'
                                  : role === 'related'
                                    ? 'Related'
                                    : 'Library';

                          return (
                            <div
                              key={`${track.id}-${indexOffset}`}
                              data-carousel-offset={indexOffset}
                              onMouseEnter={() => setHoveredIndex(indexOffset)}
                              onClick={() => {
                                if (carouselDidDragRef.current) return;
                                if (isActive) {
                                  togglePlay();
                                } else {
                                  playTrack(track, sourceList.length > 0 ? sourceList : [track]);
                                }
                              }}
                              className={`relative cursor-pointer transition-transform duration-200 ease-out will-change-transform flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 group ${containerClass}`}
                              role="button"
                              aria-label={`${roleLabel}: ${track.title}`}
                            >
                              {/* Frosted glass hover label pill (desktop hover only; prevents stuck tooltip on touch) */}
                              <div
                                className={`hidden md:block pointer-events-none absolute bottom-[calc(100%+12px)] left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-xl bg-[#120d16]/85 backdrop-blur-xl border border-white/15 shadow-2xl transition-all duration-200 whitespace-nowrap max-w-[220px] ${
                                  isHovered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
                                }`}
                              >
                                <p className="text-[8px] font-mono uppercase tracking-widest text-pink-400/90 font-bold leading-none mb-0.5">
                                  {roleLabel}
                                </p>
                                <p className="text-[11px] font-semibold text-white truncate leading-tight">
                                  {track.title}
                                </p>
                                {track.artist && (
                                  <p className="text-[9.5px] text-white/55 truncate leading-tight mt-0.5">
                                    {track.artist}
                                  </p>
                                )}
                              </div>

                              <div className={`relative ${wrapperClass} transition-transform duration-200 ease-out will-change-transform`}>
                                {/* Live SVG progress ring around active circle */}
                                {isActive && (
                                  <svg
                                    viewBox="0 0 120 120"
                                    className="pointer-events-none absolute inset-0 w-full h-full -rotate-90 z-10"
                                    aria-hidden="true"
                                  >
                                    <defs>
                                      <linearGradient id="playme-circle-progress" x1="0%" y1="0%" x2="100%" y2="100%">
                                        <stop offset="0%" stopColor="#ec4899" />
                                        <stop offset="100%" stopColor="#a855f7" />
                                      </linearGradient>
                                    </defs>
                                    <circle
                                      cx="60"
                                      cy="60"
                                      r={ringRadius}
                                      fill="none"
                                      stroke="rgba(255,255,255,0.16)"
                                      strokeWidth="2.5"
                                    />
                                    <circle
                                      cx="60"
                                      cy="60"
                                      r={ringRadius}
                                      fill="none"
                                      stroke="url(#playme-circle-progress)"
                                      strokeWidth="3.2"
                                      strokeLinecap="round"
                                      strokeDasharray={ringCircumference}
                                      strokeDashoffset={ringOffset}
                                      style={{ transition: 'stroke-dashoffset 0.25s linear' }}
                                    />
                                  </svg>
                                )}

                                <div className={`relative rounded-full overflow-hidden ${imgClass} bg-black/50`}>
                                  <img
                                    alt={track.title}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover select-none pointer-events-none"
                                    src={track.coverUrl || FALLBACK_CAROUSEL_COVER}
                                    onError={(e) => {
                                      const img = e.currentTarget;
                                      if (img.dataset.fallbackApplied) return;
                                      img.dataset.fallbackApplied = '1';
                                      img.src = FALLBACK_CAROUSEL_COVER;
                                    }}
                                  />

                                  {/* Center circle keeps full artwork visible while playing; control appears on hover or when paused */}
                                  {isActive && (
                                    <div
                                      className={`absolute inset-0 flex items-center justify-center transition-all duration-250 ${
                                        isPlaying
                                          ? 'bg-black/0 opacity-0 group-hover:bg-black/40 group-hover:opacity-100'
                                          : 'bg-black/35 opacity-100'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          togglePlay();
                                        }}
                                        className="w-10 h-10 md:w-11 md:h-11 bg-black/50 hover:bg-pink-500/85 backdrop-blur-md border border-white/30 rounded-full flex items-center justify-center transition-all text-white cursor-pointer shadow-lg"
                                        aria-label={isPlaying ? 'Pause' : 'Play'}
                                      >
                                        {isPlaying ? (
                                          <Pause className="w-4 h-4 md:w-5 md:h-5 fill-current drop-shadow-md" />
                                        ) : (
                                          <Play className="w-4 h-4 md:w-5 md:h-5 fill-current ml-0.5 drop-shadow-md" />
                                        )}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* SECOND FOLD: Spotify-like details (Related tracks, Artist bio, Credits, Next Queue) */}
                  {lyricMode === 'off' && currentTrack && (
                    <div className="mt-28 md:mt-32 pb-16 w-full text-left">

                      {/* Related Tracks & Videos — hides cleanly if truly nothing left (never shows empty placeholder box) */}
                      {(relatedLoading || visibleRelatedTracks.length > 0) && (
                      <section className="mb-10">
                        <h3 className="text-sm md:text-base font-bold text-white mb-4 uppercase tracking-widest font-mono text-pink-500">
                          {usingFallbackRelated && !relatedLoading ? 'More to explore' : 'Related tracks & videos'}
                        </h3>
                        {relatedLoading ? (
                          <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-none">
                            {[0, 1, 2, 3, 4].map((i) => (
                              <div key={i} className="w-40 md:w-48 shrink-0 bg-white/[0.03] border border-white/5 rounded-2xl p-3 animate-pulse">
                                <div className="aspect-[16/10] w-full rounded-xl bg-white/10" />
                                <div className="h-3 w-28 bg-white/10 rounded mt-3" />
                                <div className="h-2.5 w-20 bg-white/5 rounded mt-1.5" />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <HorizontalRail>
                            {visibleRelatedTracks.map((track) => {
                              const liked = favoriteIds.includes(track.id);
                              return (
                                <div
                                  key={track.id}
                                  onClick={() => playTrack(track, visibleRelatedTracks)}
                                  className="w-40 md:w-48 shrink-0 snap-start bg-[#161517]/40 border border-white/5 rounded-2xl p-3 cursor-pointer hover:bg-white/5 hover:border-pink-500/25 transition-all duration-300 group"
                                >
                                  <div className="aspect-[16/10] w-full rounded-xl overflow-hidden relative shadow-md bg-black/30">
                                    <img
                                      src={track.coverUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60'}
                                      alt={track.title}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                    />
                                    {track.duration > 0 && (
                                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-mono text-white/90">
                                        {formatCardDuration(track.duration)}
                                      </span>
                                    )}
                                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                      <button
                                        onClick={(e) => { e.stopPropagation(); toggleFavorite(track.id, track); }}
                                        className={`p-1.5 rounded-full bg-black/60 hover:scale-110 transition-transform cursor-pointer ${liked ? 'text-pink-400' : 'text-white/80'}`}
                                        title={liked ? 'Remove from favorites' : 'Add to favorites'}
                                      >
                                        <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-pink-500' : ''}`} />
                                      </button>
                                      <div className="w-8 h-8 rounded-full bg-pink-500 flex items-center justify-center text-white shadow-md shadow-pink-500/30">
                                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                      </div>
                                      <button
                                        onClick={(e) => { e.stopPropagation(); addToQueue(track); }}
                                        className="p-1.5 rounded-full bg-black/60 text-white/80 hover:text-white hover:scale-110 transition-transform cursor-pointer"
                                        title="Add to queue"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                  <p className="text-xs font-bold text-white mt-2.5 truncate w-full">{track.title}</p>
                                  <p className="text-[10px] text-white/50 truncate w-full mt-0.5">{track.artist}</p>
                                </div>
                              );
                            })}
                          </HorizontalRail>
                        )}
                      </section>
                      )}

                      {/* Your Favorites (Synced full metadata + Play/Shuffle/Repeat/Remove) */}
                      <section className="mb-10">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                          <h3 className="text-sm md:text-base font-bold text-white uppercase tracking-widest font-mono text-pink-500 flex items-center gap-2">
                            <Heart className="w-4 h-4 fill-pink-500 text-pink-500" />
                            Your Favorites ({favoriteTracks.length})
                          </h3>
                          {favoriteTracks.length > 0 && (
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => playTrack(favoriteTracks[0], favoriteTracks)}
                                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-500 hover:bg-pink-400 text-white text-[10px] font-bold transition-colors cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" /> Play All
                              </button>
                              <button
                                onClick={() => {
                                  if (!isShuffle) toggleShuffle();
                                  const pick = favoriteTracks[Math.floor(Math.random() * favoriteTracks.length)];
                                  playTrack(pick, favoriteTracks);
                                }}
                                className={`p-1.5 rounded-full border transition-colors cursor-pointer ${isShuffle ? 'bg-pink-500/20 border-pink-500/40 text-pink-300' : 'bg-white/5 border-white/10 text-white/60 hover:text-white'}`}
                                title="Shuffle Favorites"
                              >
                                <Shuffle className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={toggleRepeat}
                                className={`p-1.5 rounded-full border transition-colors cursor-pointer ${isRepeat ? 'bg-pink-500/20 border-pink-500/40 text-pink-300' : 'bg-white/5 border-white/10 text-white/60 hover:text-white'}`}
                                title="Toggle Repeat"
                              >
                                <Repeat className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        {favoriteTracks.length > 0 ? (
                          <HorizontalRail>
                            {favoriteTracks.map((track) => (
                              <div
                                key={`fav-${track.id}`}
                                onClick={() => playTrack(track, favoriteTracks)}
                                className="w-40 md:w-48 shrink-0 snap-start bg-[#161517]/40 border border-white/5 rounded-2xl p-3 cursor-pointer hover:bg-white/5 hover:border-white/10 transition-all duration-300 group"
                              >
                                <div className="aspect-[16/10] w-full rounded-xl overflow-hidden relative shadow-md bg-black/20">
                                  <img
                                    src={track.coverUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60'}
                                    alt={track.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                  />
                                  <button
                                    onClick={(e) => { e.stopPropagation(); toggleFavorite(track.id, track); }}
                                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/65 text-pink-400 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                                    title="Remove from favorites"
                                  >
                                    <Heart className="w-3 h-3 fill-pink-500" />
                                  </button>
                                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                                    <div className="w-8 h-8 rounded-full bg-pink-500 flex items-center justify-center text-white shadow-md shadow-pink-500/20 translate-y-2 group-hover:translate-y-0 transition-transform">
                                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                    </div>
                                  </div>
                                </div>
                                <p className="text-xs font-bold text-white mt-2.5 truncate w-full">{track.title}</p>
                                <p className="text-[10px] text-white/50 truncate w-full mt-0.5">{track.artist}</p>
                              </div>
                            ))}
                          </HorizontalRail>
                        ) : (
                          <div className="glass-dark-mav p-6 rounded-2xl border border-white/5 text-center text-white/50 text-xs flex flex-col items-center justify-center gap-2">
                            <Heart className="w-8 h-8 text-white/20" />
                            <p>No favorites saved yet. Heart songs to see them here!</p>
                          </div>
                        )}
                      </section>

                      {/* Two-Column Grid: About Artist (Left) & Credits + Queue (Right) */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full">
                        {/* Column 1: Real Artist Profile */}
                        <div className="glass-dark-mav rounded-3xl overflow-hidden border border-white/10 relative p-6 flex flex-col justify-between min-h-[360px] group">
                          <div
                            className="absolute inset-0 bg-cover bg-center filter blur-xl opacity-20 pointer-events-none transition-all duration-700"
                            style={{ backgroundImage: `url(${artistProfile?.photoUrl || currentTrack.coverUrl})` }}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#090809]/95 via-transparent to-transparent pointer-events-none" />

                          <div className="relative z-10">
                            <button
                              onClick={() => setActiveArtistDrawer(artistProfile?.name || currentTrack.artist)}
                              className="flex items-center gap-4 mb-4 text-left cursor-pointer group/artist"
                            >
                              <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-white/15 shadow-lg shrink-0 bg-black/40">
                                <img
                                  src={artistProfile?.photoUrl || currentTrack.coverUrl}
                                  className="w-full h-full object-cover"
                                  alt={currentTrack.artist}
                                />
                              </div>
                              <div>
                                <p className="text-[9px] font-mono uppercase tracking-widest text-pink-500 font-bold">Artist Profile</p>
                                <h4 className="text-lg md:text-xl font-black text-white mt-0.5 group-hover/artist:text-pink-300 transition-colors">
                                  {artistProfile?.name || currentTrack.artist || 'Unknown Artist'}
                                </h4>
                                <p className="text-[10px] text-white/55 mt-0.5">
                                  {artistProfile && artistProfile.listeners > 0
                                    ? `${formatListenerCount(artistProfile.listeners)} fans`
                                    : `${artistProfile?.followerCount || 0} PlayMe followers`}
                                  {artistProfile && artistProfile.listeners > 0
                                    ? ` · ${artistProfile.followerCount} PlayMe followers`
                                    : ''}
                                </p>
                              </div>
                            </button>

                            {artistLoading ? (
                              <div className="space-y-2 animate-pulse">
                                <div className="h-3 w-full bg-white/10 rounded" />
                                <div className="h-3 w-5/6 bg-white/10 rounded" />
                                <div className="h-3 w-2/3 bg-white/10 rounded" />
                              </div>
                            ) : artistProfile?.bio ? (
                              <p className="text-xs text-white/75 leading-relaxed font-sans line-clamp-5">
                                {artistProfile.bio}
                              </p>
                            ) : (
                              <p className="text-xs text-white/45 leading-relaxed">
                                Open the artist profile to explore top tracks, albums, and similar artists.
                              </p>
                            )}
                          </div>

                          <div className="mt-6 relative z-10 flex items-center justify-between gap-2">
                            <button
                              onClick={() => toggleFollowArtist(artistProfile?.name || currentTrack.artist)}
                              className={`px-6 py-2.5 rounded-full font-bold text-xs transition-all duration-300 cursor-pointer ${
                                isArtistFollowed(artistProfile?.name || currentTrack.artist)
                                  ? 'bg-white/10 border border-white/20 text-white hover:bg-white/15'
                                  : 'bg-white text-black hover:scale-105 active:scale-95 shadow-md shadow-white/10'
                              }`}
                            >
                              {isArtistFollowed(artistProfile?.name || currentTrack.artist) ? 'Following' : 'Follow'}
                            </button>
                            <button
                              onClick={() => setActiveArtistDrawer(artistProfile?.name || currentTrack.artist)}
                              className="text-[10px] font-mono text-pink-400 hover:text-pink-300 uppercase tracking-wider cursor-pointer"
                            >
                              View Artist →
                            </button>
                          </div>
                        </div>

                        {/* Column 2: Real Credits & Next Queue */}
                        <div className="flex flex-col gap-6">
                          <div className="glass-dark-mav rounded-3xl p-6 border border-white/10 relative overflow-hidden">
                            <div className="flex justify-between items-center mb-4">
                              <h4 className="text-[10px] font-mono uppercase tracking-widest text-white/40 font-bold">Credits</h4>
                              <button
                                onClick={() => setShowCreditsModal(true)}
                                className="text-[9px] text-[#00f2ff] hover:underline cursor-pointer bg-transparent border-none p-0 font-bold uppercase tracking-wider"
                              >
                                Show all
                              </button>
                            </div>
                            {creditsLoading ? (
                              <div className="space-y-3 animate-pulse">
                                {[0, 1, 2].map((i) => <div key={i} className="h-8 bg-white/10 rounded-xl" />)}
                              </div>
                            ) : trackCredits.length === 0 ? (
                              <p className="text-xs text-white/40">No credit metadata available for this track.</p>
                            ) : (
                              <div className="space-y-3.5">
                                {trackCredits.slice(0, 3).map((credit, idx) => (
                                  <div key={`${credit.name}-${idx}`} className="flex justify-between items-center gap-3">
                                    <button
                                      onClick={() => setActiveArtistDrawer(credit.name)}
                                      className="text-left min-w-0 flex-1 cursor-pointer group/cred"
                                    >
                                      <p className="text-xs font-bold text-white group-hover/cred:text-pink-300 truncate transition-colors">
                                        {credit.name}
                                      </p>
                                      <p className="text-[9px] text-white/50 truncate mt-0.5">{credit.role}</p>
                                    </button>
                                    <button
                                      onClick={() => toggleFollowCredit(credit.name)}
                                      className={`px-3 py-1 rounded-full font-bold text-[9px] transition-all cursor-pointer shrink-0 ${
                                        credit.isFollowing || isArtistFollowed(credit.name)
                                          ? 'border border-white/20 text-white bg-white/5'
                                          : 'border border-pink-500/30 text-pink-400 hover:text-white hover:bg-pink-500/20'
                                      }`}
                                    >
                                      {credit.isFollowing || isArtistFollowed(credit.name) ? 'Following' : 'Follow'}
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Next in Queue Card */}
                          {getNextTrackInQueue() && (
                            <div className="glass-dark-mav rounded-3xl p-6 border border-white/10 relative">
                              <div className="flex justify-between items-center mb-4">
                                <h4 className="text-[10px] font-mono uppercase tracking-widest text-white/40 font-bold">Next in queue</h4>
                                <button
                                  onClick={() => setShowQueueDrawer(true)}
                                  className="text-[9px] text-[#00f2ff] hover:underline cursor-pointer bg-transparent border-none p-0 font-bold uppercase tracking-wider"
                                >
                                  Open queue
                                </button>
                              </div>
                              {(() => {
                                const nextTrack = getNextTrackInQueue()!;
                                return (
                                  <div className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/10 transition-all duration-300">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <div className="w-12 h-12 rounded-xl overflow-hidden border border-white/10 shrink-0">
                                        <img src={nextTrack.coverUrl} className="w-full h-full object-cover" alt={nextTrack.title} />
                                      </div>
                                      <div className="min-w-0 text-left">
                                        <p className="text-xs font-bold text-white truncate uppercase tracking-tight">{nextTrack.title}</p>
                                        <p className="text-[10px] text-white/50 truncate mt-0.5">{nextTrack.artist}</p>
                                      </div>
                                    </div>
                                    <button
                                      onClick={() => playTrack(nextTrack, queue)}
                                      className="p-2.5 rounded-full bg-pink-500 hover:bg-pink-400 text-white hover:scale-105 active:scale-95 transition-all shadow-md cursor-pointer flex items-center justify-center"
                                    >
                                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                    </button>
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
              )
            ) : (
              /* Glass panel scrollable wrapping other tabs safely */
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
                className="flex-1 h-full w-full relative z-30"
              >
                <div ref={otherTabsScrollRef} className="flex-1 overflow-y-auto pb-4 h-full custom-scroll w-full relative">
                <style>{`
                  .custom-scroll {
                    scrollbar-width: none;
                    -ms-overflow-style: none;
                  }
                  .custom-scroll::-webkit-scrollbar {
                    display: none;
                    width: 0;
                    height: 0;
                  }
                `}</style>
                <Suspense fallback={<div className="w-full h-full flex items-center justify-center"><div className="w-8 h-8 border-4 border-white/20 border-t-white rounded-full animate-spin"></div></div>}>
                  {activeTab === TabletTab.LIVE && <ErrorBoundary inline><LiveStageView /></ErrorBoundary>}
                  {activeTab === TabletTab.GENRES && (
                    <ErrorBoundary inline>
                      <DiscoverView
                        searchQuery={searchQuery}
                        setSearchQuery={setSearchQuery}
                        initialActiveTab={discoverSubTab}
                        onActiveTabChange={setDiscoverSubTab}
                        initialCategoryId={initialDiscoverCategoryId}
                        onCategoryOpened={() => setInitialDiscoverCategoryId(null)}
                      />
                    </ErrorBoundary>
                  )}
                  {activeTab === TabletTab.FAVORITES && <ErrorBoundary inline><CollectionsView onAuthClick={onAuthClick} /></ErrorBoundary>}
                  {activeTab === TabletTab.LIBRARY && <ErrorBoundary inline><LibraryView /></ErrorBoundary>}
                </Suspense>
              </div>
            </motion.div>
            )}
            </AnimatePresence>

            {/* Social Pages — TRUE edge-to-edge full-screen workspace (WhatsApp Web / Discord style slim left rail) */}
            {(activeTab === TabletTab.SOCIAL_CHAT || activeTab === TabletTab.SOCIAL_PEOPLE) && (
              <div
                className="fixed inset-0 z-[80] flex flex-col md:flex-row overflow-hidden"
                style={{ background: '#07090f' }}
              >
                {/* Desktop Ultra-Slim Left Rail (62px wide) */}
                <aside className="hidden md:flex flex-col items-center justify-between w-[62px] shrink-0 py-3.5 bg-[#0a0d16] border-r border-white/[0.07] select-none z-20">
                  {/* Top: Back to Music / Logo */}
                  <div className="flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        handleTabChange(TabletTab.HOME);
                        setShowDashboard(false);
                      }}
                      title="Back to PlayMe Player"
                      className="group w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-pink-500/20 border border-white/10 hover:border-pink-500/40 flex items-center justify-center transition-all cursor-pointer"
                    >
                      <Logo size={20} withText={false} theme="dark" animate />
                    </button>

                    <div className="w-6 h-px bg-white/10" />

                    {/* Chats */}
                    <button
                      type="button"
                      onClick={() => handleTabChange(TabletTab.SOCIAL_CHAT)}
                      title="Chats"
                      className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                        activeTab === TabletTab.SOCIAL_CHAT
                          ? 'bg-pink-500/20 text-pink-400 border border-pink-500/40 shadow-[0_0_16px_rgba(236,72,153,0.25)]'
                          : 'text-white/50 hover:text-white hover:bg-white/[0.08] border border-transparent'
                      }`}
                    >
                      <MessageCircle size={19} className={activeTab === TabletTab.SOCIAL_CHAT ? 'fill-current' : ''} />
                      {totalUnread > 0 && (
                        <span className="absolute -top-1 -right-1 bg-gradient-to-r from-pink-500 to-purple-500 text-white text-[9px] font-bold px-1 py-0.5 rounded-full min-w-[16px] leading-none text-center shadow">
                          {totalUnread > 99 ? '99+' : totalUnread}
                        </span>
                      )}
                    </button>

                    {/* Contacts */}
                    <button
                      type="button"
                      onClick={() => handleTabChange(TabletTab.SOCIAL_PEOPLE)}
                      title="Contacts & Friends"
                      className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                        activeTab === TabletTab.SOCIAL_PEOPLE
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-[0_0_16px_rgba(168,85,247,0.25)]'
                          : 'text-white/50 hover:text-white hover:bg-white/[0.08] border border-transparent'
                      }`}
                    >
                      <UserCircle size={20} />
                      {friendRequests.length > 0 && (
                        <span className="absolute -top-1 -right-1 bg-purple-500 text-white text-[9px] font-bold px-1 py-0.5 rounded-full min-w-[16px] leading-none text-center shadow">
                          {friendRequests.length}
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Bottom: Back Home, Settings & User Avatar */}
                  <div className="flex flex-col items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        handleTabChange(TabletTab.HOME);
                        setShowDashboard(true);
                      }}
                      title="Back to Home Dashboard"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.08] transition-all cursor-pointer"
                    >
                      <Home size={18} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(true)}
                      title="Settings"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.08] transition-all cursor-pointer"
                    >
                      <Settings size={18} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!user) onAuthClick();
                        else if (onProfileClick) onProfileClick();
                      }}
                      title={user ? `${socialMe?.displayName || user.displayName} (Profile)` : 'Sign In'}
                      className="w-9 h-9 rounded-full overflow-hidden border-2 border-pink-500/60 hover:border-pink-400 bg-white/5 flex items-center justify-center transition-all cursor-pointer mt-1"
                    >
                      {(socialMe?.avatarUrl || user?.photoURL) ? (
                        <img
                          src={socialMe?.avatarUrl || user?.photoURL || ''}
                          alt={socialMe?.displayName || user?.displayName || 'Profile'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] font-bold text-pink-300 uppercase">
                          {(socialMe?.displayName || user?.displayName || user?.email || 'U').slice(0, 2)}
                        </span>
                      )}
                    </button>
                  </div>
                </aside>

                {/* Main Full-Screen Social Workspace */}
                <div className="flex-1 min-w-0 min-h-0 h-full overflow-hidden flex flex-col">
                  <Suspense fallback={<div className="w-full h-full flex items-center justify-center"><div className="w-8 h-8 border-4 border-white/20 border-t-white rounded-full animate-spin"></div></div>}>
                    {activeTab === TabletTab.SOCIAL_CHAT && (
                      <ErrorBoundary inline>
                        <SocialChatPage
                          onOpenContacts={() => handleTabChange(TabletTab.SOCIAL_PEOPLE)}
                          onOpenPlayer={() => {
                            handleTabChange(TabletTab.HOME);
                            setShowDashboard(false);
                          }}
                        />
                      </ErrorBoundary>
                    )}
                    {activeTab === TabletTab.SOCIAL_PEOPLE && (
                      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5">
                        <ErrorBoundary inline>
                          <SocialPeoplePage />
                        </ErrorBoundary>
                      </div>
                    )}
                  </Suspense>
                </div>

                {/* Mobile Compact Bottom Bar */}
                <div className="flex md:hidden items-center justify-around py-2 px-3 bg-[#0a0d16] border-t border-white/[0.08] shrink-0 select-none">
                  <button
                    type="button"
                    onClick={() => {
                      handleTabChange(TabletTab.HOME);
                      setShowDashboard(false);
                    }}
                    className="flex flex-col items-center gap-0.5 text-white/55 hover:text-white cursor-pointer px-2"
                  >
                    <ArrowLeft size={18} />
                    <span className="text-[9px] font-medium">Music</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTabChange(TabletTab.SOCIAL_CHAT)}
                    className={`relative flex flex-col items-center gap-0.5 cursor-pointer px-2 ${
                      activeTab === TabletTab.SOCIAL_CHAT ? 'text-pink-400' : 'text-white/55'
                    }`}
                  >
                    <MessageCircle size={18} className={activeTab === TabletTab.SOCIAL_CHAT ? 'fill-current' : ''} />
                    <span className="text-[9px] font-medium">Chats</span>
                    {totalUnread > 0 && (
                      <span className="absolute -top-1 right-0 bg-pink-500 text-white text-[8px] font-bold px-1 rounded-full">
                        {totalUnread > 99 ? '99+' : totalUnread}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTabChange(TabletTab.SOCIAL_PEOPLE)}
                    className={`relative flex flex-col items-center gap-0.5 cursor-pointer px-2 ${
                      activeTab === TabletTab.SOCIAL_PEOPLE ? 'text-purple-300' : 'text-white/55'
                    }`}
                  >
                    <UserCircle size={18} />
                    <span className="text-[9px] font-medium">Contacts</span>
                    {friendRequests.length > 0 && (
                      <span className="absolute -top-1 right-0 bg-purple-500 text-white text-[8px] font-bold px-1 rounded-full">
                        {friendRequests.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(true)}
                    className="flex flex-col items-center gap-0.5 text-white/55 hover:text-white cursor-pointer px-2"
                  >
                    <Settings size={18} />
                    <span className="text-[9px] font-medium">Settings</span>
                  </button>
                </div>
              </div>
            )}

            {/* Global Real-Time Social Notification Toast */}
            <AnimatePresence>
              {toast && (
                <motion.div
                  initial={{ opacity: 0, y: -24, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -16, scale: 0.95 }}
                  onClick={() => {
                    if (toast.chatId) {
                      requestOpenChat(toast.chatId);
                    } else if (toast.kind === 'friend_request') {
                      handleTabChange(TabletTab.SOCIAL_PEOPLE);
                    }
                    dismissToast();
                  }}
                  className="fixed top-16 right-4 z-[160] max-w-xs w-full cursor-pointer bg-[#121626]/95 backdrop-blur-xl border border-pink-500/35 rounded-2xl p-3 shadow-[0_0_28px_rgba(236,72,153,0.22)] flex items-center gap-3"
                >
                  <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${toast.avatarColor || 'from-pink-500 to-purple-600'} flex items-center justify-center text-white font-bold text-sm overflow-hidden shrink-0`}>
                    {toast.avatarUrl ? <img src={toast.avatarUrl} alt="" className="w-full h-full object-cover" /> : (toast.title[0] || 'P').toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-semibold text-[12px] truncate">{toast.title}</p>
                    <p className="text-pink-200/75 text-[11px] truncate">{toast.body}</p>
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); dismissToast(); }}
                    className="text-white/40 hover:text-white p-1"
                  >
                    <X size={14} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
            </div>
          </div>

          {/* Right vertical utility selectors */}
          {/* Right Side Floating Utility Controls (Desktop/Tablet only; mobile uses compact top header) */}
          {!isSocialTab && (
          <aside className={`hidden md:flex fixed right-4 lg:right-6 xl:right-8 top-1/2 -translate-y-1/2 flex-col justify-center space-y-4 lg:space-y-6 z-50 transition-opacity duration-500 ${lyricMode !== 'off' ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
            <div className="glass-dark-mav px-2.5 md:px-4 py-4 rounded-full flex flex-col items-center space-y-4 text-white">
                {/* Queue */}
                <div className="relative group/q flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => setShowQueueDrawer(true)}
                    className="hover:scale-110 text-gray-400 hover:text-white transition-all cursor-pointer"
                    aria-label="Music Queue"
                  >
                    <List className="w-5 h-5" />
                  </button>
                  <div className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 pr-4 opacity-0 translate-x-1 group-hover/q:opacity-100 group-hover/q:translate-x-0 transition-all duration-150">
                    <span className="glass-dark-mav border border-white/10 rounded-full px-3 py-1 text-[11px] font-semibold text-white/90 whitespace-nowrap shadow-xl block">
                      Queue
                    </span>
                  </div>
                </div>

                {/* Active Live Room Badge (shown cleanly next to Notifications when minimized) */}
                {activeRoom && roomMinimized && (
                  <div className="relative group/lr flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => setRoomMinimized(false)}
                      className="hover:scale-110 text-pink-400 hover:text-pink-300 transition-all relative cursor-pointer"
                      aria-label="Open Live Room"
                    >
                      <Headphones className="w-5 h-5 animate-pulse" />
                      <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-0.5 bg-pink-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border border-black leading-none">
                        {Array.isArray(activeRoom.members) ? activeRoom.members.length : 1}
                      </span>
                    </button>
                    <div className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 pr-4 opacity-0 translate-x-1 group-hover/lr:opacity-100 group-hover/lr:translate-x-0 transition-all duration-150">
                      <span className="glass-dark-mav border border-pink-500/30 rounded-full px-3 py-1 text-[11px] font-semibold text-pink-200 whitespace-nowrap shadow-xl block">
                        Live Room · {activeRoom.track?.title || activeRoom.name}
                      </span>
                    </div>
                  </div>
                )}

                {/* Notifications */}
                <div className="relative group/n flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => setShowNotifications((v) => !v)}
                    className="hover:scale-110 text-gray-400 hover:text-white transition-all relative cursor-pointer"
                    aria-label="Notifications"
                  >
                    <Bell className="w-5 h-5" />
                    {(totalUnread + friendRequests.length) > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-[#00f2ff] rounded-full animate-pulse border border-black" />
                    )}
                  </button>
                  <div className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 pr-4 opacity-0 translate-x-1 group-hover/n:opacity-100 group-hover/n:translate-x-0 transition-all duration-150">
                    <span className="glass-dark-mav border border-white/10 rounded-full px-3 py-1 text-[11px] font-semibold text-white/90 whitespace-nowrap shadow-xl block">
                      Notifications{(totalUnread + friendRequests.length) > 0 ? ` (${totalUnread + friendRequests.length})` : ''}
                    </span>
                  </div>
                </div>

                {/* Download */}
                <div className="relative group/d flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => setShowDownloadModal(true)}
                    className="hover:scale-110 text-gray-400 hover:text-white transition-all cursor-pointer"
                    aria-label="Download Track"
                  >
                    <Download className="w-5 h-5" />
                  </button>
                  <div className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 pr-4 opacity-0 translate-x-1 group-hover/d:opacity-100 group-hover/d:translate-x-0 transition-all duration-150">
                    <span className="glass-dark-mav border border-white/10 rounded-full px-3 py-1 text-[11px] font-semibold text-white/90 whitespace-nowrap shadow-xl block">
                      Download
                    </span>
                  </div>
                </div>

                {/* Hover-reveal Volume Controller (signature PlayMe cyan glass style) */}
                <div
                  className="relative group/vol flex items-center justify-center"
                  onWheel={(e) => {
                    e.preventDefault();
                    const step = e.deltaY < 0 ? 0.05 : -0.05;
                    setVolume(Math.max(0, Math.min(1, Number((volume + step).toFixed(2)))));
                  }}
                >
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={volume === 0 ? 'Unmute' : 'Mute'}
                    className={`hover:scale-110 transition-all cursor-pointer ${
                      volume === 0 ? 'text-[#00f2ff]' : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    {volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                  </button>

                  {/* Seamless hover bridge + frosted vertical slider */}
                  <div className="absolute right-full top-1/2 -translate-y-1/2 pr-4 opacity-0 scale-95 translate-x-1 pointer-events-none group-hover/vol:opacity-100 group-hover/vol:scale-100 group-hover/vol:translate-x-0 group-hover/vol:pointer-events-auto transition-all duration-150">
                    <div className="glass-dark-mav border border-white/12 rounded-full px-2.5 py-3 shadow-[0_14px_40px_rgba(0,0,0,0.8)] flex flex-col items-center gap-2.5">
                      <span className="text-[10px] font-mono font-bold text-white/90 min-w-[30px] text-center select-none">
                        {volume === 0 ? 'OFF' : `${Math.round(volume * 100)}%`}
                      </span>
                      <div className="relative h-28 w-5 flex items-center justify-center">
                        <div className="absolute w-1.5 h-full rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="absolute bottom-0 inset-x-0 rounded-full bg-gradient-to-t from-white/70 to-[#00f2ff]"
                            style={{ height: `${Math.round(volume * 100)}%` }}
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={volume}
                          onChange={(e) => setVolume(Number(e.target.value))}
                          aria-label="Volume"
                          className="absolute w-28 h-5 -rotate-90 opacity-0 cursor-pointer"
                        />
                        <div
                          className="pointer-events-none absolute w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_12px_rgba(0,242,255,0.65)] border border-[#00f2ff]/60"
                          style={{ bottom: `calc(${Math.round(volume * 100)}% - 7px)` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
            </div>
          </aside>
          )}
        </div>

        {/* Sleek Mobile Mini Music Bar (< md ONLY; desktop untouched) */}
        {!isSocialTab && currentTrack && lyricMode === 'off' && !isPodcastPlayerActive && (activeTab !== TabletTab.HOME || showDashboard) && (
          <div
            ref={mobileMiniVolumeRef}
            className="md:hidden fixed left-1/2 -translate-x-1/2 bottom-[calc(max(0.5rem,env(safe-area-inset-bottom))+64px)] w-[94%] max-w-[440px] z-[95] pointer-events-auto"
          >
            {/* Floating Mobile Volume Slider Popover (unclipped above the bar) */}
            <AnimatePresence>
              {showMobileMiniVolume && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.94 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-10 bottom-full mb-2.5 px-3.5 py-2.5 rounded-2xl bg-[#120d1f]/96 backdrop-blur-xl border border-white/15 shadow-[0_14px_38px_rgba(0,0,0,0.85)] flex items-center gap-2.5 w-[210px]"
                >
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/85 flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label={volume === 0 ? 'Unmute' : 'Mute'}
                  >
                    {volume === 0 ? <VolumeX size={14} className="text-pink-400" /> : <Volume2 size={14} className="text-[#00f2ff]" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label="Volume"
                    className="flex-1 h-1.5 accent-pink-500 cursor-pointer rounded-full bg-white/20"
                  />
                  <span className="text-[10.5px] font-mono font-bold text-white/80 tabular-nums w-8 text-right shrink-0">
                    {Math.round(volume * 100)}%
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            <div
              onClick={() => {
                setShowMobileMiniVolume(false);
                handleTabChange(TabletTab.HOME);
                setShowDashboard(false);
              }}
              className="relative overflow-hidden bg-[#0e0a16]/94 backdrop-blur-lg border border-white/12 rounded-2xl px-2.5 py-2 flex items-center gap-2 shadow-[0_12px_32px_rgba(0,0,0,0.7)] active:scale-[0.99] transition-transform cursor-pointer"
            >
              {/* Subtle top progress bar */}
              <div className="absolute top-0 left-0 right-0 h-[2px] bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-pink-500 to-purple-500 transition-[width] duration-200"
                  style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                />
              </div>

              <img
                src={currentTrack.coverUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=200&auto=format&fit=crop&q=60'}
                alt=""
                className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/10"
              />

              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-white truncate leading-tight">
                  {currentTrack.title || 'Unknown'}
                </p>
                <p className="text-[11px] font-medium text-white/55 truncate mt-0.5">
                  {currentTrack.artist || 'Unknown Artist'}
                </p>
              </div>

              <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => toggleFavorite(currentTrack.id, currentTrack)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center active:scale-90 transition-all cursor-pointer ${
                    isFavorite(currentTrack.id)
                      ? 'text-pink-400 bg-pink-500/15'
                      : 'text-white/60 hover:text-pink-300'
                  }`}
                  aria-label={isFavorite(currentTrack.id) ? 'Remove from favorites' : 'Add to favorites'}
                >
                  <Heart size={16} className={isFavorite(currentTrack.id) ? 'fill-pink-500 text-pink-400' : ''} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMobileMiniVolume((v) => !v)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center active:scale-90 transition-all cursor-pointer ${
                    showMobileMiniVolume || volume === 0
                      ? 'text-[#00f2ff] bg-white/10'
                      : 'text-white/65 hover:text-white'
                  }`}
                  aria-label="Adjust volume"
                >
                  {volume === 0 ? <VolumeX size={16} className="text-pink-400" /> : <Volume2 size={16} />}
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-9 h-9 rounded-full bg-gradient-to-br from-pink-500 to-purple-600 flex items-center justify-center text-white shadow-[0_0_16px_rgba(236,72,153,0.45)] active:scale-95 transition-transform cursor-pointer mx-0.5"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause size={16} className="fill-current" />
                  ) : (
                    <Play size={16} className="fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={nextTrack}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white/75 hover:text-white active:scale-95 transition-all cursor-pointer"
                  aria-label="Next track"
                >
                  <SkipForward size={17} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Conditional Bottom Navigation (Desktop/Tablet only; mobile uses unified bottom nav pill) */}
        {!isSocialTab && (
          <div className={`hidden md:block fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] pointer-events-auto transition-opacity duration-300 ${(lyricMode !== 'off' || (isPodcastPlayerActive && isPodcastTheaterFullscreen)) ? 'opacity-0 pointer-events-none' : 'opacity-100'} select-none`}>
            {renderNavPill()}
          </div>
        )}
      <Suspense fallback={null}>
        {hasOpenedDownloadModal && (
          <DownloadModal 
            isOpen={showDownloadModal} 
            onClose={() => setShowDownloadModal(false)} 
            currentTrack={currentTrack} 
          />
        )}
      </Suspense>
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
      <QueueDrawer isOpen={showQueueDrawer} onClose={() => setShowQueueDrawer(false)} />
      <NotificationsPopover
        isOpen={showNotifications}
        onClose={() => setShowNotifications(false)}
        onOpenPeople={() => handleTabChange(TabletTab.SOCIAL_PEOPLE)}
      />
      <ArtistProfileDrawer
        artistName={activeArtistDrawer}
        onClose={() => setActiveArtistDrawer(null)}
        onSelectArtist={(name) => setActiveArtistDrawer(name)}
        onFollowChanged={(name, isFollowing, followerCount) => {
          setFollowedArtists((prev) => ({ ...prev, [name]: isFollowing }));
          setArtistProfile((prev) =>
            prev && prev.name.toLowerCase() === name.toLowerCase()
              ? { ...prev, isFollowing, followerCount }
              : prev
          );
          setTrackCredits((prev) =>
            prev.map((c) =>
              c.name.toLowerCase() === name.toLowerCase() ? { ...c, isFollowing, followerCount } : c
            )
          );
        }}
      />
      <CreditsModal
        isOpen={showCreditsModal}
        trackTitle={currentTrack?.title || ''}
        credits={trackCredits}
        album={creditsAlbum}
        geniusUrl={creditsGeniusUrl}
        onClose={() => setShowCreditsModal(false)}
        onFollowCredit={(name) => toggleFollowCredit(name)}
        onOpenArtist={(name) => setActiveArtistDrawer(name)}
      />

      {shareToChatTrack && (
        <Suspense fallback={null}>
          <ShareTrackToChatModal
            track={shareToChatTrack}
            onClose={() => setShareToChatTrack(null)}
            onOpenChat={() => handleTabChange(TabletTab.SOCIAL_CHAT)}
          />
        </Suspense>
      )}

      {shareToStoryTrack && (
        <Suspense fallback={null}>
          <StoryCreatorModal
            initialTrack={shareToStoryTrack}
            onClose={() => setShareToStoryTrack(null)}
            onCreated={() => {
              setShareToStoryTrack(null);
              window.dispatchEvent(new CustomEvent('playme-story-created'));
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
