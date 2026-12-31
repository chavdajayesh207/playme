/**
 * PlayMe Discover Catalog — all Moods, Genres, Listen Your Way, and Podcast categories.
 * Each entry carries a gradient palette, emoji, and real search keywords used to fetch
 * authentic playable results from the backend.
 */

export type DiscoverGroupKey = 'moods' | 'genres' | 'listenWay' | 'podcasts';

export interface DiscoverCategoryItem {
  id: string;
  label: string;
  group: DiscoverGroupKey;
  emoji: string;
  gradient: string;
  query: string;
  subtitle?: string;
}

export const MOOD_CATEGORIES: DiscoverCategoryItem[] = [
  { id: 'love', label: 'Love', group: 'moods', emoji: '❤️', gradient: 'from-rose-600 via-pink-600 to-fuchsia-700', query: 'romantic love songs playlist' },
  { id: 'workout', label: 'Workout', group: 'moods', emoji: '💪', gradient: 'from-orange-500 via-red-600 to-rose-700', query: 'high energy workout gym music' },
  { id: 'party', label: 'Party', group: 'moods', emoji: '🎉', gradient: 'from-fuchsia-600 via-purple-600 to-pink-600', query: 'party dance hits remix' },
  { id: 'travel', label: 'Travel', group: 'moods', emoji: '✈️', gradient: 'from-sky-500 via-cyan-600 to-blue-700', query: 'road trip travel driving songs' },
  { id: 'chill', label: 'Chill', group: 'moods', emoji: '🌙', gradient: 'from-indigo-600 via-violet-700 to-purple-900', query: 'chill lo-fi relaxing vibes' },
  { id: 'happy', label: 'Happy', group: 'moods', emoji: '☀️', gradient: 'from-amber-400 via-orange-500 to-pink-500', query: 'happy upbeat feel good songs' },
  { id: 'wellness', label: 'Wellness', group: 'moods', emoji: '🧘', gradient: 'from-emerald-500 via-teal-600 to-cyan-700', query: 'meditation wellness calm peaceful music' },
  { id: 'sleep', label: 'Sleep', group: 'moods', emoji: '😴', gradient: 'from-slate-700 via-indigo-900 to-purple-950', query: 'deep sleep soothing ambient music' },
  { id: 'sports-gaming', label: 'Sports & Gaming', group: 'moods', emoji: '🎮', gradient: 'from-lime-500 via-emerald-600 to-teal-700', query: 'gaming phonk hype sports music' },
  { id: 'sad', label: 'Sad', group: 'moods', emoji: '💙', gradient: 'from-blue-700 via-indigo-800 to-slate-900', query: 'sad emotional heartbreak songs' },
  { id: 'motivation', label: 'Motivation', group: 'moods', emoji: '🔥', gradient: 'from-amber-500 via-orange-600 to-red-700', query: 'motivational inspiring anthem songs' },
  { id: 'focus', label: 'Focus', group: 'moods', emoji: '🎯', gradient: 'from-cyan-600 via-teal-700 to-slate-800', query: 'focus study instrumental concentration music' },
];

export const GENRE_CATEGORIES: DiscoverCategoryItem[] = [
  { id: 'bollywood', label: 'Bollywood', group: 'genres', emoji: '🎬', gradient: 'from-rose-600 via-pink-700 to-amber-600', query: 'bollywood hindi hit songs' },
  { id: 'tollywood', label: 'Tollywood', group: 'genres', emoji: '🔥', gradient: 'from-orange-600 via-amber-600 to-red-700', query: 'telugu tollywood hit songs' },
  { id: 'kollywood', label: 'Kollywood', group: 'genres', emoji: '✨', gradient: 'from-violet-600 via-fuchsia-600 to-rose-600', query: 'tamil kollywood hit songs' },
  { id: 'sandalwood', label: 'Sandalwood', group: 'genres', emoji: '🌿', gradient: 'from-amber-500 via-yellow-600 to-orange-700', query: 'kannada sandalwood hit songs' },
  { id: 'mollywood', label: 'Mollywood', group: 'genres', emoji: '🌴', gradient: 'from-emerald-600 via-teal-600 to-sky-700', query: 'malayalam mollywood hit songs' },
  { id: 'indian-pop', label: 'Indian Pop', group: 'genres', emoji: '🎤', gradient: 'from-pink-500 via-purple-600 to-indigo-700', query: 'indian pop indie hindi hits' },
  { id: 'punjabi-pop', label: 'Punjabi Pop', group: 'genres', emoji: '🥁', gradient: 'from-amber-500 via-rose-500 to-purple-700', query: 'punjabi pop latest hit songs' },
  { id: 'hip-hop', label: 'Hip-Hop', group: 'genres', emoji: '🎧', gradient: 'from-zinc-700 via-neutral-800 to-purple-900', query: 'hip hop rap hits' },
  { id: 'pop', label: 'Pop', group: 'genres', emoji: '💫', gradient: 'from-fuchsia-500 via-pink-500 to-cyan-500', query: 'global pop chart hits' },
  { id: 'dance-electronic', label: 'Dance & Electronic', group: 'genres', emoji: '⚡', gradient: 'from-cyan-500 via-blue-600 to-purple-700', query: 'edm electronic dance house music' },
  { id: 'k-pop', label: 'K-Pop', group: 'genres', emoji: '🫰', gradient: 'from-pink-400 via-fuchsia-500 to-violet-600', query: 'k-pop latest hits' },
  { id: 'jazz', label: 'Jazz', group: 'genres', emoji: '🎷', gradient: 'from-amber-700 via-orange-800 to-stone-900', query: 'smooth jazz classic instrumental' },
  { id: 'rock', label: 'Rock', group: 'genres', emoji: '🎸', gradient: 'from-red-700 via-rose-800 to-zinc-900', query: 'rock classics alternative rock hits' },
  { id: 'country', label: 'Country', group: 'genres', emoji: '🤠', gradient: 'from-yellow-700 via-amber-800 to-orange-950', query: 'country music popular hits' },
  { id: 'latin', label: 'Latin', group: 'genres', emoji: '💃', gradient: 'from-orange-500 via-red-500 to-pink-600', query: 'latin reggaeton pop hits' },
  { id: 'afro', label: 'Afro', group: 'genres', emoji: '🌍', gradient: 'from-emerald-500 via-amber-500 to-rose-600', query: 'afrobeats afro pop hits' },
  { id: 'rnb', label: 'R&B', group: 'genres', emoji: '💜', gradient: 'from-purple-700 via-fuchsia-800 to-slate-900', query: 'rnb soul smooth hits' },
  { id: 'alternative', label: 'Alternative', group: 'genres', emoji: '🌀', gradient: 'from-teal-700 via-slate-700 to-indigo-900', query: 'alternative indie rock songs' },
  { id: 'rabindra-sangeet', label: 'Rabindra Sangeet', group: 'genres', emoji: '🪷', gradient: 'from-amber-600 via-rose-700 to-purple-900', query: 'rabindra sangeet bengali songs' },
  { id: 'ghazal', label: 'Ghazal', group: 'genres', emoji: '🕯️', gradient: 'from-amber-800 via-stone-800 to-zinc-950', query: 'classic urdu hindi ghazal' },
  { id: 'indian-classical', label: 'Indian Classical', group: 'genres', emoji: '🎶', gradient: 'from-orange-700 via-amber-700 to-rose-900', query: 'indian classical sitar flute raga' },
  { id: 'indian-devotional', label: 'Indian Devotional', group: 'genres', emoji: '🙏', gradient: 'from-orange-500 via-amber-600 to-yellow-700', query: 'bhajan aarti indian devotional songs' },
  { id: 'christmas', label: 'Christmas', group: 'genres', emoji: '🎄', gradient: 'from-red-600 via-emerald-700 to-green-900', query: 'christmas holiday songs classics' },
];

export const LISTEN_YOUR_WAY_CATEGORIES: DiscoverCategoryItem[] = [
  { id: 'all-access-playlists', label: 'All-Access Playlists', group: 'listenWay', emoji: '♾️', gradient: 'from-pink-600 via-purple-700 to-indigo-800', query: 'top music playlist mix' },
  { id: 'charts', label: 'Charts', group: 'listenWay', emoji: '📈', gradient: 'from-cyan-500 via-blue-600 to-indigo-700', query: 'top 50 music charts global india' },
  { id: 'new-releases', label: 'New Releases', group: 'listenWay', emoji: '🆕', gradient: 'from-emerald-500 via-teal-600 to-cyan-700', query: 'new music releases latest songs 2025 2026' },
  { id: 'playlists', label: 'Playlists', group: 'listenWay', emoji: '📀', gradient: 'from-fuchsia-600 via-pink-600 to-rose-700', query: 'curated hit songs jukebox' },
  { id: 'stations', label: 'Stations', group: 'listenWay', emoji: '📻', gradient: 'from-violet-600 via-indigo-700 to-blue-800', query: 'nonstop radio music mix' },
  { id: 'best-of-year', label: 'Best of the Year', group: 'listenWay', emoji: '🏆', gradient: 'from-amber-500 via-yellow-600 to-orange-700', query: 'best songs of the year hits' },
  { id: 'monsoon', label: 'Monsoon', group: 'listenWay', emoji: '🌧️', gradient: 'from-sky-600 via-slate-700 to-indigo-900', query: 'monsoon rain bollywood romantic songs' },
  { id: 'proud', label: 'Proud', group: 'listenWay', emoji: '🌈', gradient: 'from-pink-500 via-purple-500 to-cyan-500', query: 'pride anthem pop celebration songs' },
  { id: 'breakthrough', label: 'Breakthrough', group: 'listenWay', emoji: '🚀', gradient: 'from-orange-500 via-pink-600 to-purple-700', query: 'rising artists breakthrough indie hits' },
  { id: 'women-in-music', label: 'Women in Music', group: 'listenWay', emoji: '👑', gradient: 'from-rose-500 via-fuchsia-600 to-purple-700', query: 'female vocalists empowering hits' },
];

export const PODCAST_CATEGORIES: DiscoverCategoryItem[] = [
  { id: 'top-podcasts', label: 'Top Podcasts', group: 'podcasts', emoji: '🔥', gradient: 'from-pink-600 via-rose-600 to-orange-600', query: 'top trending podcast full episode' },
  { id: 'arts', label: 'Arts', group: 'podcasts', emoji: '🎨', gradient: 'from-fuchsia-600 via-pink-700 to-purple-800', query: 'arts creativity design podcast' },
  { id: 'business', label: 'Business', group: 'podcasts', emoji: '💼', gradient: 'from-blue-600 via-indigo-700 to-slate-900', query: 'business entrepreneurship startup podcast' },
  { id: 'religion-spirituality', label: 'Religion & Spirituality', group: 'podcasts', emoji: '🕊️', gradient: 'from-amber-600 via-orange-700 to-stone-900', query: 'spirituality mindfulness philosophy podcast' },
  { id: 'education', label: 'Education', group: 'podcasts', emoji: '📚', gradient: 'from-emerald-600 via-teal-700 to-cyan-800', query: 'education learning knowledge podcast' },
  { id: 'health-fitness', label: 'Health & Fitness', group: 'podcasts', emoji: '🏃', gradient: 'from-lime-600 via-emerald-700 to-teal-900', query: 'health fitness nutrition podcast' },
  { id: 'comedy', label: 'Comedy', group: 'podcasts', emoji: '😂', gradient: 'from-amber-400 via-orange-500 to-rose-600', query: 'standup comedy funny podcast' },
  { id: 'true-crime', label: 'True Crime', group: 'podcasts', emoji: '🕵️', gradient: 'from-red-800 via-zinc-900 to-black', query: 'true crime mystery documentary podcast' },
  { id: 'news', label: 'News', group: 'podcasts', emoji: '📰', gradient: 'from-slate-600 via-blue-800 to-slate-950', query: 'daily world news analysis podcast' },
  { id: 'society-culture', label: 'Society & Culture', group: 'podcasts', emoji: '🌐', gradient: 'from-violet-600 via-purple-700 to-slate-900', query: 'society culture conversations podcast' },
  { id: 'kids-family', label: 'Kids & Family', group: 'podcasts', emoji: '🧸', gradient: 'from-sky-400 via-indigo-500 to-purple-600', query: 'kids family storytelling podcast' },
  { id: 'sports', label: 'Sports', group: 'podcasts', emoji: '⚽', gradient: 'from-green-600 via-emerald-700 to-slate-900', query: 'sports cricket football talk podcast' },
  { id: 'history', label: 'History', group: 'podcasts', emoji: '🏛️', gradient: 'from-yellow-800 via-amber-900 to-stone-950', query: 'history documentary stories podcast' },
  { id: 'music-podcast', label: 'Music', group: 'podcasts', emoji: '🎙️', gradient: 'from-pink-600 via-purple-700 to-indigo-900', query: 'music interviews songwriting podcast' },
  { id: 'fiction', label: 'Fiction', group: 'podcasts', emoji: '📖', gradient: 'from-indigo-600 via-violet-800 to-slate-950', query: 'fiction audio drama stories podcast' },
  { id: 'science', label: 'Science', group: 'podcasts', emoji: '🔬', gradient: 'from-cyan-600 via-teal-700 to-blue-900', query: 'science space physics podcast' },
  { id: 'tv-film', label: 'TV & Film', group: 'podcasts', emoji: '🎥', gradient: 'from-rose-700 via-red-800 to-zinc-950', query: 'movies tv film review podcast' },
  { id: 'leisure', label: 'Leisure', group: 'podcasts', emoji: '☕', gradient: 'from-amber-500 via-rose-500 to-violet-700', query: 'lifestyle travel hobby leisure podcast' },
  { id: 'technology', label: 'Technology', group: 'podcasts', emoji: '💻', gradient: 'from-cyan-500 via-indigo-600 to-slate-900', query: 'technology ai software podcast' },
];

export const ALL_DISCOVER_CATEGORIES: DiscoverCategoryItem[] = [
  ...MOOD_CATEGORIES,
  ...GENRE_CATEGORIES,
  ...LISTEN_YOUR_WAY_CATEGORIES,
  ...PODCAST_CATEGORIES,
];

export function findDiscoverCategory(id: string): DiscoverCategoryItem | undefined {
  return ALL_DISCOVER_CATEGORIES.find((c) => c.id === id);
}

export const AI_DISCOVERY_EXAMPLES = [
  'Songs for a long night drive',
  'Peaceful music for meditation',
  'Energetic Gujarati songs for a workout',
  'Romantic Bollywood songs from the 2000s',
  'Music similar to The Weeknd',
];

export const DEFAULT_TRENDING_SEARCHES = [
  'Workout Punjabi Pop',
  'Late Night Chill',
  'Bollywood Monsoon',
  'The Weeknd',
  'A.R. Rahman',
  'K-Pop Hits',
  'Tech Podcasts',
  'Sleep Ambient',
];

export interface DiscoverLanguageOption {
  id: string;
  label: string;
  queryTerm: string;
}

export const DISCOVER_LANGUAGES: DiscoverLanguageOption[] = [
  { id: 'hindi', label: 'Hindi', queryTerm: 'bollywood hindi' },
  { id: 'english', label: 'English', queryTerm: 'english pop' },
  { id: 'punjabi', label: 'Punjabi', queryTerm: 'punjabi' },
  { id: 'gujarati', label: 'Gujarati', queryTerm: 'gujarati' },
  { id: 'tamil', label: 'Tamil', queryTerm: 'tamil kollywood' },
  { id: 'telugu', label: 'Telugu', queryTerm: 'telugu tollywood' },
  { id: 'malayalam', label: 'Malayalam', queryTerm: 'malayalam' },
  { id: 'kannada', label: 'Kannada', queryTerm: 'kannada' },
  { id: 'bengali', label: 'Bengali', queryTerm: 'bengali' },
  { id: 'marathi', label: 'Marathi', queryTerm: 'marathi' },
  { id: 'korean', label: 'Korean', queryTerm: 'k-pop korean' },
  { id: 'spanish', label: 'Spanish', queryTerm: 'latin spanish' },
];
