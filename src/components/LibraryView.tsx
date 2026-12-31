/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useMemo, useEffect } from 'react';
import { useAudioPlayer } from './AudioPlayerContext';
import { Track } from '../types';
import { GenreItem } from '../data';
import {
  UploadCloud,
  FolderPlus,
  Music,
  Trash2,
  Play,
  Pause,
  CheckCircle,
  XCircle,
  Tag,
  FileAudio,
  Plus,
  Loader2,
  Sparkles,
  Search,
  Pencil,
  X,
  Check,
  Image as ImageIcon,
  ChevronDown,
  Mic,
} from 'lucide-react';

const PRESET_COVERS = [
  { name: 'Cosmic Cyan', value: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500&auto=format&fit=crop&q=60' },
  { name: 'Aurora Indigo', value: 'https://images.unsplash.com/photo-1634017839464-5c339ebe3cb4?w=500&auto=format&fit=crop&q=60' },
  { name: 'Neon Coral', value: 'https://images.unsplash.com/photo-1563089145-599997674d42?w=500&auto=format&fit=crop&q=60' },
  { name: 'Melting Violet', value: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=500&auto=format&fit=crop&q=60' },
];

const PODCAST_CATEGORIES = [
  'Business & Entrepreneurship',
  'Technology & AI',
  'Finance & Investing',
  'Self-Improvement',
  'Health & Fitness',
  'Education',
  'News',
  'Sports',
  'Entertainment',
  'Spirituality',
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

interface CategoryDropdownProps {
  value: string;
  onChange: (val: string) => void;
  genres: GenreItem[];
  onCreateCustom?: (name: string) => Promise<void> | void;
  onDeleteCustom?: (genreId: string, genreName: string) => void;
  compact?: boolean;
  placeholder?: string;
}

const CategoryDropdown: React.FC<CategoryDropdownProps> = ({
  value,
  onChange,
  genres,
  onCreateCustom,
  onDeleteCustom,
  compact = false,
  placeholder = 'Select Category',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const rawTrimmed = query.trim();
  const q = rawTrimmed.toLowerCase();
  const filteredGenres = genres.filter((g) => !q || g.name.toLowerCase().includes(q));
  const filteredPodcasts = PODCAST_CATEGORIES.filter((c) => !q || c.toLowerCase().includes(q));
  const exactExists =
    Boolean(q) &&
    (genres.some((g) => g.name.toLowerCase() === q) ||
      PODCAST_CATEGORIES.some((c) => c.toLowerCase() === q));
  const canCreate = Boolean(onCreateCustom) && rawTrimmed.length >= 2 && !exactExists;
  const isPodSelected = value ? PODCAST_CATEGORIES.includes(value) : false;

  const handleCreate = async () => {
    if (!canCreate || !onCreateCustom || creating) return;
    setCreating(true);
    try {
      await onCreateCustom(rawTrimmed);
      onChange(rawTrimmed);
      setQuery('');
      setOpen(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQuery('');
        }}
        className={`w-full flex items-center justify-between gap-2 border text-left transition-all cursor-pointer ${
          compact
            ? 'px-2.5 py-1.5 rounded-lg bg-black/50 text-xs'
            : 'px-3.5 py-2.5 rounded-xl bg-[#201f20]/70 text-xs md:text-sm'
        } ${
          open
            ? 'border-[#00f2ff] ring-2 ring-[#00f2ff]/20 text-white'
            : 'border-white/10 hover:border-white/25 text-white'
        }`}
      >
        <span className={`flex items-center gap-2 min-w-0 truncate ${value ? 'text-white' : 'text-white/40'}`}>
          {value &&
            (isPodSelected ? (
              <Mic size={13} className="text-pink-400 shrink-0" />
            ) : (
              <Music size={13} className="text-[#00f2ff] shrink-0" />
            ))}
          <span className="truncate">{value || placeholder}</span>
        </span>
        <ChevronDown
          size={15}
          className={`text-white/45 shrink-0 transition-transform duration-200 ${open ? 'rotate-180 text-[#00f2ff]' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-2 z-50 rounded-2xl bg-[#0e0c14]/97 backdrop-blur-lg border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.88)] overflow-hidden flex flex-col">
          {/* Search Input */}
          <div className="p-2 border-b border-white/[0.08]">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 focus-within:border-[#00f2ff]/50">
              <Search size={13} className="text-white/40 shrink-0" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canCreate) {
                    e.preventDefault();
                    void handleCreate();
                  }
                }}
                placeholder="Search or type a new genre..."
                className="flex-1 bg-transparent text-xs text-white placeholder-white/35 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Options List */}
          <div className="max-h-56 overflow-y-auto p-1.5 space-y-2 custom-scrollbar">
            {canCreate && (
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreate()}
                className="w-full px-3 py-2 rounded-xl bg-gradient-to-r from-[#00f2ff]/18 to-pink-500/18 hover:from-[#00f2ff]/28 hover:to-pink-500/28 border border-[#00f2ff]/40 text-xs font-bold text-white flex items-center justify-between gap-2 cursor-pointer transition-all"
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <Plus size={14} className="text-[#00f2ff] shrink-0" />
                  <span className="truncate">Add "{rawTrimmed}"</span>
                </span>
                <span className="text-[9px] font-label-mono uppercase tracking-wider text-[#00f2ff] shrink-0">
                  {creating ? 'Adding...' : 'New'}
                </span>
              </button>
            )}

            {filteredGenres.length > 0 && (
              <div>
                <p className="px-2.5 py-1 text-[9px] font-label-mono uppercase tracking-widest text-[#00f2ff]/80 font-bold flex items-center gap-1.5">
                  <Music size={10} /> Music Genres
                </p>
                <div className="space-y-0.5">
                  {filteredGenres.map((g) => {
                    const active = value === g.name;
                    const isCustom = g.id.startsWith('genre-');
                    return (
                      <div
                        key={g.id}
                        className={`w-full px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between gap-2 transition-all group ${
                          active
                            ? 'bg-gradient-to-r from-[#00f2ff]/20 to-purple-500/20 text-white font-semibold border border-[#00f2ff]/35'
                            : 'text-white/80 hover:bg-white/[0.08] hover:text-white border border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onChange(g.name);
                            setOpen(false);
                          }}
                          className="flex-1 min-w-0 text-left flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="truncate">{g.name}</span>
                          {isCustom && (
                            <span className="text-[8px] font-label-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-pink-500/20 text-pink-300 shrink-0">
                              Custom
                            </span>
                          )}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {active && <Check size={13} className="text-[#00f2ff]" />}
                          {isCustom && onDeleteCustom && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (window.confirm(`Delete custom category "${g.name}"?`)) {
                                  onDeleteCustom(g.id, g.name);
                                  if (value === g.name) onChange('');
                                }
                              }}
                              className="p-1 rounded-lg text-white/40 hover:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer"
                              title={`Delete "${g.name}"`}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredPodcasts.length > 0 && (
              <div>
                <p className="px-2.5 py-1 text-[9px] font-label-mono uppercase tracking-widest text-pink-400/90 font-bold flex items-center gap-1.5">
                  <Mic size={10} /> Podcast Categories
                </p>
                <div className="space-y-0.5">
                  {filteredPodcasts.map((cat) => {
                    const active = value === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          onChange(cat);
                          setOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-gradient-to-r from-pink-500/25 to-purple-500/20 text-white font-semibold border border-pink-400/35'
                            : 'text-white/80 hover:bg-white/[0.08] hover:text-white border border-transparent'
                        }`}
                      >
                        <span className="truncate">{cat}</span>
                        {active && <Check size={13} className="text-pink-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredGenres.length === 0 && filteredPodcasts.length === 0 && !canCreate && (
              <p className="text-xs text-white/40 text-center py-4">Type a name to add your own category</p>
            )}
          </div>

          {onCreateCustom && !rawTrimmed && (
            <div className="p-1.5 border-t border-white/[0.08] bg-white/[0.02]">
              <button
                type="button"
                onClick={() => {
                  const entered = window.prompt('Enter your custom genre or category name:');
                  const clean = entered?.trim();
                  if (!clean || clean.length < 2) return;
                  void (async () => {
                    const exists =
                      genres.some((g) => g.name.toLowerCase() === clean.toLowerCase()) ||
                      PODCAST_CATEGORIES.some((c) => c.toLowerCase() === clean.toLowerCase());
                    if (!exists) {
                      await onCreateCustom(clean);
                    }
                    onChange(clean);
                    setOpen(false);
                  })();
                }}
                className="w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.08] text-xs font-semibold text-[#00f2ff] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus size={13} />
                <span>Add your own genre / category</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const LibraryView: React.FC = () => {
  const {
    allTracks,
    allGenres,
    playTrack,
    togglePlay,
    addUserTrack,
    removeUserTrack,
    addUserGenre,
    removeUserGenre,
    currentTrack,
    isPlaying,
  } = useAudioPlayer();

  const [activeSubTab, setActiveSubTab] = useState<'upload' | 'categories'>('upload');

  // Upload Form State
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [coverPreset, setCoverPreset] = useState<string>(PRESET_COVERS[0].value);
  const [trackTitle, setTrackTitle] = useState('');
  const [trackArtist, setTrackArtist] = useState('');
  const [trackAlbum, setTrackAlbum] = useState('');
  const [trackGenre, setTrackGenre] = useState('');
  const [trackDesc, setTrackDesc] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Uploaded Tracks Search & Inline Edit
  const [uploadsSearch, setUploadsSearch] = useState('');
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Category Form State
  const [genreName, setGenreName] = useState('');
  const [genreDesc, setGenreDesc] = useState('');
  const [genreCoverFile, setGenreCoverFile] = useState<File | null>(null);
  const [genreCoverPreview, setGenreCoverPreview] = useState<string | null>(null);
  const [genreCoverPreset, setGenreCoverPreset] = useState<string>(PRESET_COVERS[1].value);
  const [categoryStatus, setCategoryStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [editingGenreId, setEditingGenreId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const genreCoverInputRef = useRef<HTMLInputElement>(null);

  const getAudioDuration = (file: File): Promise<number> => {
    return new Promise((resolve) => {
      const audio = new Audio();
      const objectUrl = URL.createObjectURL(file);
      audio.src = objectUrl;
      audio.addEventListener('loadedmetadata', () => {
        resolve(Math.round(audio.duration));
        URL.revokeObjectURL(objectUrl);
      });
      audio.addEventListener('error', () => {
        resolve(180);
        URL.revokeObjectURL(objectUrl);
      });
    });
  };

  const acceptAudioFile = (file: File) => {
    if (file.size > 50 * 1024 * 1024) {
      setUploadStatus({ type: 'error', message: 'Audio file must be 50 MB or smaller.' });
      return;
    }
    setAudioFile(file);
    setUploadStatus(null);
    if (!trackTitle.trim()) {
      const cleanName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
      setTrackTitle(cleanName);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type.startsWith('audio/')) {
      acceptAudioFile(file);
    } else {
      setUploadStatus({ type: 'error', message: 'Please drop a valid audio file (MP3, WAV, FLAC, M4A).' });
    }
  };

  const handleCoverSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadStatus({ type: 'error', message: 'Please pick an image file (JPG, PNG, WebP).' });
      return;
    }
    setCoverFile(file);
    setCoverPreset('');
    setCoverPreview(await fileToDataUrl(file).catch(() => null));
  };

  const handleGenreCoverSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setCategoryStatus({ type: 'error', message: 'Please pick an image file (JPG, PNG, WebP).' });
      return;
    }
    setGenreCoverFile(file);
    setGenreCoverPreset('');
    setGenreCoverPreview(await fileToDataUrl(file).catch(() => null));
  };

  const handleTrackFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      setUploadStatus({ type: 'error', message: 'Please select or drop an audio file first.' });
      return;
    }
    if (!trackTitle.trim() || !trackArtist.trim() || !trackGenre) {
      setUploadStatus({ type: 'error', message: 'Title, artist, and category are required.' });
      return;
    }

    try {
      setIsUploading(true);
      setUploadStatus(null);

      const duration = await getAudioDuration(audioFile);
      const id = 'user-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      const isPodcastCategory = PODCAST_CATEGORIES.includes(trackGenre);

      const newTrack: Track = {
        id,
        title: trackTitle.trim(),
        artist: trackArtist.trim(),
        album: trackAlbum.trim() || (isPodcastCategory ? 'My Podcasts' : 'My Uploads'),
        genre: isPodcastCategory ? 'Podcast' : trackGenre,
        duration,
        url: '',
        coverUrl: coverPreview || coverPreset || PRESET_COVERS[0].value,
        description: trackDesc.trim() || (isPodcastCategory ? 'Uploaded podcast episode.' : 'Uploaded audio track.'),
        isOffline: true,
        isPodcast: isPodcastCategory,
        category: isPodcastCategory ? trackGenre : undefined,
      };

      await addUserTrack(newTrack, audioFile, coverFile);

      setUploadStatus({ type: 'success', message: `"${newTrack.title}" saved to your library.` });
      setAudioFile(null);
      setCoverFile(null);
      setCoverPreview(null);
      setCoverPreset(PRESET_COVERS[0].value);
      setTrackTitle('');
      setTrackArtist('');
      setTrackAlbum('');
      setTrackGenre('');
      setTrackDesc('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (coverInputRef.current) coverInputRef.current.value = '';
    } catch (err: any) {
      setUploadStatus({ type: 'error', message: err.message || 'Could not save track.' });
    } finally {
      setIsUploading(false);
    }
  };

  const startEditTrack = (track: Track) => {
    setEditingTrackId(track.id);
    setEditTitle(track.title);
    setEditArtist(track.artist);
    setEditGenre(track.isPodcast && track.category ? track.category : track.genre);
  };

  const saveEditTrack = async (track: Track) => {
    if (!editTitle.trim() || !editArtist.trim()) return;
    setSavingEdit(true);
    try {
      const isPod = PODCAST_CATEGORIES.includes(editGenre);
      await addUserTrack({
        ...track,
        title: editTitle.trim(),
        artist: editArtist.trim(),
        genre: isPod ? 'Podcast' : editGenre || track.genre,
        isPodcast: isPod,
        category: isPod ? editGenre : undefined,
      });
      setEditingTrackId(null);
    } catch (err: any) {
      setUploadStatus({ type: 'error', message: err.message || 'Could not update track.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genreName.trim() || !genreDesc.trim()) {
      setCategoryStatus({ type: 'error', message: 'Please enter a category name and description.' });
      return;
    }

    try {
      setCategoryStatus(null);
      const id =
        editingGenreId ||
        'genre-' + genreName.trim().toLowerCase().replace(/[^a-z0-9]/g, '-');

      if (!editingGenreId && allGenres.some((g) => g.id === id)) {
        setCategoryStatus({ type: 'error', message: 'A category with this name already exists.' });
        return;
      }

      const coverUrl =
        genreCoverPreview || genreCoverPreset || PRESET_COVERS[1].value;

      const genreObj: GenreItem = {
        id,
        name: genreName.trim(),
        coverUrl,
        description: genreDesc.trim(),
        trackId: '',
      };

      await addUserGenre(genreObj);
      setCategoryStatus({
        type: 'success',
        message: editingGenreId
          ? `Category "${genreObj.name}" updated.`
          : `Category "${genreObj.name}" created.`,
      });
      setGenreName('');
      setGenreDesc('');
      setGenreCoverFile(null);
      setGenreCoverPreview(null);
      setGenreCoverPreset(PRESET_COVERS[1].value);
      setEditingGenreId(null);
      if (genreCoverInputRef.current) genreCoverInputRef.current.value = '';
    } catch (err: any) {
      setCategoryStatus({ type: 'error', message: err.message || 'Could not save category.' });
    }
  };

  const startEditGenre = (genre: GenreItem) => {
    setEditingGenreId(genre.id);
    setGenreName(genre.name);
    setGenreDesc(genre.description);
    const matchingPreset = PRESET_COVERS.find((p) => p.value === genre.coverUrl);
    if (matchingPreset) {
      setGenreCoverPreset(matchingPreset.value);
      setGenreCoverPreview(null);
    } else {
      setGenreCoverPreset('');
      setGenreCoverPreview(genre.coverUrl || null);
    }
    setCategoryStatus(null);
  };

  const userUploadedTracks = useMemo(
    () => allTracks.filter((t) => t.id.startsWith('user-')),
    [allTracks]
  );

  const filteredUploads = useMemo(() => {
    const q = uploadsSearch.trim().toLowerCase();
    if (!q) return userUploadedTracks;
    return userUploadedTracks.filter(
      (t) =>
        (t.title || '').toLowerCase().includes(q) ||
        (t.artist || '').toLowerCase().includes(q) ||
        (t.genre || '').toLowerCase().includes(q)
    );
  }, [userUploadedTracks, uploadsSearch]);

  const userCustomGenres = useMemo(
    () => allGenres.filter((g) => g.id.startsWith('genre-')),
    [allGenres]
  );

  const formatSecs = (secs: number) => {
    const s = Math.max(0, Math.floor(secs || 0));
    if (!s) return '';
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  return (
    <div id="library-feed" className="px-3 sm:px-5 md:px-8 py-5 md:py-6 max-w-[1520px] mx-auto w-full flex flex-col gap-6 pb-32">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <h2 className="font-headline-lg text-2xl md:text-3xl font-bold text-[#e5e2e3] flex items-center gap-2">
            <span>My Studio</span>
            <Sparkles className="text-[#00f2ff]" size={22} />
          </h2>
          <p className="text-xs text-[#b9cacb]/80 mt-1">
            Upload your own audio files and organize custom categories
          </p>
        </div>

        {/* Subtabs */}
        <div className="flex bg-white/5 p-1 rounded-full border border-white/10 shrink-0 select-none self-start md:self-auto gap-0.5">
          <button
            type="button"
            onClick={() => setActiveSubTab('upload')}
            className={`px-4 py-1.5 rounded-full font-semibold text-xs transition-colors cursor-pointer ${
              activeSubTab === 'upload'
                ? 'bg-[#00f2ff] text-[#002022]'
                : 'text-[#b9cacb] hover:text-white'
            }`}
          >
            Upload Music ({userUploadedTracks.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('categories')}
            className={`px-4 py-1.5 rounded-full font-semibold text-xs transition-colors cursor-pointer ${
              activeSubTab === 'categories'
                ? 'bg-[#00f2ff] text-[#002022]'
                : 'text-[#b9cacb] hover:text-white'
            }`}
          >
            My Categories ({userCustomGenres.length})
          </button>
        </div>
      </header>

      {/* TAB 1: UPLOAD MUSIC */}
      {activeSubTab === 'upload' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start" id="music-upload-tab">
          {/* Upload Form - 7 Cols */}
          <div className="lg:col-span-7 flex flex-col gap-5 bg-[#1c1b1c]/30 border border-white/5 rounded-3xl p-5 md:p-6">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <FileAudio size={18} className="text-[#00f2ff]" />
              <span>Upload a Song</span>
            </h3>

            {/* Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`p-6 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center text-center gap-3 cursor-pointer transition-all group ${
                isDragOver
                  ? 'border-[#00f2ff] bg-[#00f2ff]/10 scale-[1.01]'
                  : audioFile
                    ? 'border-[#00f2ff]/45 bg-[#00f2ff]/[0.05]'
                    : 'border-white/10 bg-[#141314]/50 hover:border-white/25 hover:bg-[#201f20]/50'
              }`}
            >
              <input
                type="file"
                ref={fileInputRef}
                accept="audio/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) acceptAudioFile(f);
                }}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-[#b9cacb] group-hover:text-[#00f2ff] transition-colors">
                {audioFile ? (
                  <CheckCircle size={24} className="text-[#00f2ff]" />
                ) : (
                  <UploadCloud size={24} />
                )}
              </div>

              <div>
                <p className="text-sm font-bold text-white">
                  {audioFile ? audioFile.name : 'Click or drag & drop an audio file'}
                </p>
                <p className="text-xs text-[#b9cacb]/70 mt-1">
                  MP3, WAV, FLAC, M4A · up to 50 MB
                </p>
              </div>

              {audioFile && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-label-mono bg-[#00f2ff]/15 text-[#00f2ff] font-bold px-2.5 py-0.5 rounded-full uppercase">
                    {(audioFile.size / (1024 * 1024)).toFixed(2)} MB · Ready
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAudioFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="p-1 rounded-full bg-white/10 hover:bg-rose-500/25 text-white/70 hover:text-rose-300 cursor-pointer"
                    title="Remove selected file"
                  >
                    <X size={12} />
                  </button>
                </div>
              )}
            </div>

            {/* Form Fields */}
            <form onSubmit={handleTrackFormSubmit} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                    Track Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Enter track title"
                    value={trackTitle}
                    onChange={(e) => setTrackTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#201f20]/70 border border-white/10 text-xs md:text-sm text-white placeholder-white/30 focus:outline-hidden focus:border-[#00f2ff] transition-colors"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                    Artist Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Enter artist name"
                    value={trackArtist}
                    onChange={(e) => setTrackArtist(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#201f20]/70 border border-white/10 text-xs md:text-sm text-white placeholder-white/30 focus:outline-hidden focus:border-[#00f2ff] transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                    Album (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Single Release"
                    value={trackAlbum}
                    onChange={(e) => setTrackAlbum(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#201f20]/70 border border-white/10 text-xs md:text-sm text-white placeholder-white/30 focus:outline-hidden focus:border-[#00f2ff] transition-colors"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                    Category / Genre *
                  </label>
                  <CategoryDropdown
                    value={trackGenre}
                    onChange={setTrackGenre}
                    genres={allGenres}
                    onCreateCustom={async (name) => {
                      const clean = name.trim();
                      if (!clean) return;
                      const id = 'genre-' + clean.toLowerCase().replace(/[^a-z0-9]/g, '-');
                      if (!allGenres.some((g) => g.id === id)) {
                        await addUserGenre({
                          id,
                          name: clean,
                          coverUrl: PRESET_COVERS[0].value,
                          description: `Custom category created for ${clean}.`,
                          trackId: '',
                        });
                      }
                    }}
                    onDeleteCustom={(genreId) => removeUserGenre(genreId)}
                    placeholder="Select or add Category"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                  Description (Optional)
                </label>
                <textarea
                  placeholder="Add a short note about this track or episode..."
                  value={trackDesc}
                  rows={2}
                  onChange={(e) => setTrackDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#201f20]/70 border border-white/10 text-xs md:text-sm text-white placeholder-white/30 focus:outline-hidden focus:border-[#00f2ff] transition-colors resize-none"
                />
              </div>

              {/* Cover Art */}
              <div className="flex flex-col gap-2.5">
                <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                  Cover Artwork
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {PRESET_COVERS.map((p) => (
                    <button
                      type="button"
                      key={p.name}
                      onClick={() => {
                        setCoverPreset(p.value);
                        setCoverFile(null);
                        setCoverPreview(null);
                      }}
                      className={`h-16 rounded-xl overflow-hidden relative cursor-pointer border group flex items-end p-2 transition-all ${
                        coverPreset === p.value && !coverPreview
                          ? 'border-[#00f2ff] ring-2 ring-[#00f2ff]/30 shadow-lg'
                          : 'border-white/5 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img src={p.value} alt={p.name} className="absolute inset-0 w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
                      <span className="relative text-[10px] font-semibold text-white truncate">{p.name}</span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 mt-0.5">
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white cursor-pointer flex items-center gap-1.5"
                  >
                    <ImageIcon size={13} />
                    <span>Upload Custom Image</span>
                  </button>
                  <input
                    type="file"
                    ref={coverInputRef}
                    accept="image/*"
                    onChange={(e) => void handleCoverSelect(e)}
                    className="hidden"
                  />
                  {coverPreview && (
                    <div className="flex items-center gap-2 bg-white/5 border border-[#00f2ff]/30 rounded-xl p-1 pr-2.5">
                      <img src={coverPreview} alt="" className="w-7 h-7 rounded-lg object-cover" />
                      <span className="text-[11px] text-[#00f2ff] max-w-[140px] truncate">
                        {coverFile?.name || 'Custom cover'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCoverFile(null);
                          setCoverPreview(null);
                          setCoverPreset(PRESET_COVERS[0].value);
                        }}
                        className="text-white/50 hover:text-white cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {uploadStatus && (
                <div
                  className={`p-3.5 rounded-2xl flex items-center gap-2.5 border text-xs ${
                    uploadStatus.type === 'success'
                      ? 'bg-[#00f2ff]/5 border-[#00f2ff]/25 text-[#00f2ff]'
                      : 'bg-red-500/10 border-red-500/25 text-red-300'
                  }`}
                >
                  {uploadStatus.type === 'success' ? <CheckCircle size={16} /> : <XCircle size={16} />}
                  <p>{uploadStatus.message}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={isUploading}
                className="w-full py-3 rounded-full bg-[#00f2ff] text-[#002022] font-bold text-sm tracking-wide shadow-[0_4px_15px_rgba(0,242,255,0.2)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {isUploading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Saving to library...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud size={16} />
                    <span>Save to My Library</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Uploaded Tracks List - 5 Cols */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Music size={18} className="text-[#ff5ec3]" />
                <span>Your Uploads ({userUploadedTracks.length})</span>
              </h3>
            </div>

            {userUploadedTracks.length > 2 && (
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-white/35" />
                <input
                  type="text"
                  value={uploadsSearch}
                  onChange={(e) => setUploadsSearch(e.target.value)}
                  placeholder="Search uploads..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white placeholder-white/35 outline-none focus:border-[#00f2ff]/60"
                />
              </div>
            )}

            {userUploadedTracks.length === 0 ? (
              <div className="border border-dashed border-white/10 bg-[#1c1b1c]/20 rounded-3xl p-12 text-center text-[#b9cacb]/60 flex flex-col items-center justify-center gap-3">
                <FileAudio size={38} className="text-white/15" />
                <p className="text-xs max-w-xs leading-relaxed">
                  No songs uploaded yet. Add an MP3, WAV, FLAC, or M4A file on the left to play it offline anytime.
                </p>
              </div>
            ) : filteredUploads.length === 0 ? (
              <p className="text-xs text-white/45 text-center py-8">No matching uploads found.</p>
            ) : (
              <div className="flex flex-col gap-2.5 max-h-[560px] overflow-y-auto pr-1 custom-scrollbar">
                {filteredUploads.map((track) => {
                  const isActive = currentTrack?.id === track.id;
                  const isEditingThis = editingTrackId === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`p-3 rounded-2xl border transition-all flex flex-col gap-2.5 ${
                        isActive
                          ? 'bg-[#00f2ff]/10 border-[#00f2ff]/30 shadow-lg'
                          : 'bg-[#1c1b1c]/40 border-white/5 hover:border-white/15'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl overflow-hidden border border-white/10 shrink-0">
                            <img alt={track.title} className="w-full h-full object-cover" src={track.coverUrl} />
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-white truncate">{track.title}</h4>
                            <p className="text-[11px] text-[#b9cacb]/80 truncate mt-0.5">
                              {track.artist}
                              {track.duration ? ` · ${formatSecs(track.duration)}` : ''}
                            </p>
                            <span className="font-label-mono text-[9px] tracking-wider text-[#00f2ff] uppercase block mt-0.5 font-bold">
                              {track.isPodcast && track.category ? track.category : track.genre}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => (isActive ? togglePlay() : playTrack(track, userUploadedTracks))}
                            className="w-8 h-8 rounded-full bg-[#00f2ff]/15 hover:bg-[#00f2ff] hover:text-[#002022] text-[#00f2ff] flex items-center justify-center transition-all cursor-pointer"
                            title={isActive && isPlaying ? 'Pause' : 'Play'}
                          >
                            {isActive && isPlaying ? (
                              <Pause size={12} fill="currentColor" />
                            ) : (
                              <Play size={12} fill="currentColor" className="ml-0.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => (isEditingThis ? setEditingTrackId(null) : startEditTrack(track))}
                            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-[#b9cacb] hover:text-white flex items-center justify-center transition-all cursor-pointer"
                            title="Edit track details"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Remove "${track.title}" from your library?`)) {
                                removeUserTrack(track.id);
                              }
                            }}
                            className="w-8 h-8 rounded-full bg-white/5 hover:bg-red-500/20 text-[#b9cacb] hover:text-red-400 flex items-center justify-center transition-all cursor-pointer"
                            title="Delete track"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {isEditingThis && (
                        <div className="pt-2 border-t border-white/10 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              placeholder="Title"
                              className="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-xs text-white outline-none focus:border-[#00f2ff]"
                            />
                            <input
                              type="text"
                              value={editArtist}
                              onChange={(e) => setEditArtist(e.target.value)}
                              placeholder="Artist"
                              className="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-xs text-white outline-none focus:border-[#00f2ff]"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 min-w-0">
                              <CategoryDropdown
                                value={editGenre}
                                onChange={setEditGenre}
                                genres={allGenres}
                                onCreateCustom={async (name) => {
                                  const clean = name.trim();
                                  if (!clean) return;
                                  const id = 'genre-' + clean.toLowerCase().replace(/[^a-z0-9]/g, '-');
                                  if (!allGenres.some((g) => g.id === id)) {
                                    await addUserGenre({
                                      id,
                                      name: clean,
                                      coverUrl: PRESET_COVERS[0].value,
                                      description: `Custom category created for ${clean}.`,
                                      trackId: '',
                                    });
                                  }
                                }}
                                onDeleteCustom={(genreId) => removeUserGenre(genreId)}
                                compact
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void saveEditTrack(track)}
                              className="px-3 py-1.5 rounded-lg bg-[#00f2ff] text-[#002022] font-bold text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Check size={12} /> Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTrackId(null)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/10 text-white/75 text-xs cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MY CATEGORIES */}
      {activeSubTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start" id="categories-tab">
          {/* Form - 5 Cols */}
          <div className="lg:col-span-5 flex flex-col gap-5 bg-[#1c1b1c]/30 border border-white/5 rounded-3xl p-5 md:p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <FolderPlus size={18} className="text-[#00f2ff]" />
                <span>{editingGenreId ? 'Edit Category' : 'Create Category'}</span>
              </h3>
              {editingGenreId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingGenreId(null);
                    setGenreName('');
                    setGenreDesc('');
                    setGenreCoverFile(null);
                    setGenreCoverPreview(null);
                    setGenreCoverPreset(PRESET_COVERS[1].value);
                  }}
                  className="text-xs text-white/55 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            <form onSubmit={handleCategorySubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dream Pop"
                  value={genreName}
                  onChange={(e) => setGenreName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#201f20]/70 border border-white/10 text-xs md:text-sm text-white placeholder-white/30 focus:outline-hidden focus:border-[#00f2ff] transition-colors"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                  Description *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="What kind of music belongs here?"
                  value={genreDesc}
                  onChange={(e) => setGenreDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#201f20]/70 border border-white/10 text-xs md:text-sm text-white placeholder-white/30 focus:outline-hidden focus:border-[#00f2ff] transition-colors resize-none"
                />
              </div>

              <div className="flex flex-col gap-2.5">
                <label className="font-label-mono text-[10px] text-[#b9cacb] uppercase tracking-wider">
                  Cover Style
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {PRESET_COVERS.map((p) => (
                    <button
                      type="button"
                      key={p.name}
                      onClick={() => {
                        setGenreCoverPreset(p.value);
                        setGenreCoverFile(null);
                        setGenreCoverPreview(null);
                      }}
                      className={`h-16 rounded-xl overflow-hidden relative cursor-pointer border flex items-end p-2 transition-all ${
                        genreCoverPreset === p.value && !genreCoverPreview
                          ? 'border-[#00f2ff] ring-2 ring-[#00f2ff]/25'
                          : 'border-white/5 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img src={p.value} alt={p.name} className="absolute inset-0 w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
                      <span className="relative text-[10px] font-semibold text-white truncate">{p.name}</span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 mt-0.5">
                  <button
                    type="button"
                    onClick={() => genreCoverInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white cursor-pointer flex items-center gap-1.5"
                  >
                    <ImageIcon size={13} />
                    <span>Upload Cover Image</span>
                  </button>
                  <input
                    type="file"
                    ref={genreCoverInputRef}
                    accept="image/*"
                    onChange={(e) => void handleGenreCoverSelect(e)}
                    className="hidden"
                  />
                  {genreCoverPreview && (
                    <div className="flex items-center gap-2 bg-white/5 border border-[#00f2ff]/30 rounded-xl p-1 pr-2.5">
                      <img src={genreCoverPreview} alt="" className="w-7 h-7 rounded-lg object-cover" />
                      <span className="text-[11px] text-[#00f2ff] max-w-[130px] truncate">
                        {genreCoverFile?.name || 'Custom image'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setGenreCoverFile(null);
                          setGenreCoverPreview(null);
                          setGenreCoverPreset(PRESET_COVERS[1].value);
                        }}
                        className="text-white/50 hover:text-white cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {categoryStatus && (
                <div
                  className={`p-3.5 rounded-2xl flex items-center gap-2.5 border text-xs ${
                    categoryStatus.type === 'success'
                      ? 'bg-[#00f2ff]/5 border-[#00f2ff]/25 text-[#00f2ff]'
                      : 'bg-red-500/10 border-red-500/25 text-red-300'
                  }`}
                >
                  {categoryStatus.type === 'success' ? <CheckCircle size={16} /> : <XCircle size={16} />}
                  <p>{categoryStatus.message}</p>
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3 rounded-full bg-gradient-to-r from-[#00f2ff] to-[#e3d4ff] text-[#002022] font-bold text-sm shadow-[0_4px_15px_rgba(0,242,255,0.2)] hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <Plus size={16} />
                <span>{editingGenreId ? 'Save Changes' : 'Create Category'}</span>
              </button>
            </form>
          </div>

          {/* Categories Grid - 7 Cols */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Tag size={18} className="text-[#ff5ec3]" />
              <span>Your Categories ({userCustomGenres.length})</span>
            </h3>

            {userCustomGenres.length === 0 ? (
              <div className="border border-dashed border-white/10 bg-[#1c1b1c]/20 rounded-3xl p-14 text-center text-[#b9cacb]/60 flex flex-col items-center justify-center gap-3">
                <Tag size={38} className="text-white/15" />
                <p className="text-xs max-w-xs leading-relaxed">
                  No custom categories yet. Create one on the left to group your uploaded songs.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {userCustomGenres.map((genre) => {
                  const counts = allTracks.filter((t) => t.genre === genre.name).length;
                  return (
                    <div
                      key={genre.id}
                      className="rounded-2xl overflow-hidden bg-[#1c1b1c]/50 border border-white/5 relative group h-40 flex flex-col justify-end p-4 shadow-md"
                    >
                      <img
                        alt={genre.name}
                        className="absolute inset-0 w-full h-full object-cover opacity-35 group-hover:scale-105 transition-transform duration-500"
                        src={genre.coverUrl}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />

                      <div className="absolute top-3 left-3 flex items-center gap-1.5 text-[9px] font-label-mono bg-black/50 border border-white/10 px-2 py-0.5 rounded-full">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00f2ff]" />
                        <span>{counts} {counts === 1 ? 'track' : 'tracks'}</span>
                      </div>

                      <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-80 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => startEditGenre(genre)}
                          className="w-7 h-7 rounded-full bg-black/60 flex items-center justify-center hover:bg-white/15 text-[#b9cacb] hover:text-white transition-all cursor-pointer"
                          title="Edit category"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Delete category "${genre.name}"?`)) {
                              removeUserGenre(genre.id);
                            }
                          }}
                          className="w-7 h-7 rounded-full bg-black/60 flex items-center justify-center hover:bg-red-500/20 text-[#b9cacb] hover:text-red-400 transition-all cursor-pointer"
                          title="Delete category"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>

                      <div className="relative z-10">
                        <h4 className="font-bold text-white text-base tracking-tight truncate">
                          {genre.name}
                        </h4>
                        <p className="text-[11px] text-[#b9cacb]/85 line-clamp-2 mt-0.5 leading-relaxed">
                          {genre.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
