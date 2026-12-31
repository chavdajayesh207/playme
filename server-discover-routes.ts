/**
 * PlayMe Discover Backend Routes
 * - Personalized Amazon/Spotify-style category shelves (respects user preferred languages & top artists)
 * - Clean official square album artwork via Deezer Search API (keyless) mapped to real YouTube playback
 * - Combined multi-select mood / genre / listen-way / podcast discovery
 * - AI Music Discovery (Gemini prompt expansion -> real playable results)
 * - Persistent user preferences (languages, favorite moods/genres, saved combos, history)
 *
 * Strictly zero invented songs or mock search results.
 */

import type { Express, Request, Response } from "express";
import fs from "fs";
import path from "path";
import ytSearch from "yt-search";
import { Type, type GoogleGenAI } from "@google/genai";
import { serverDb } from "./server-db";
import { cleanArtistName, dedupeTracks, extractCoreSongTitle, isLabelChannel } from "./src/lib/trackDedupe";
import {
  ALL_DISCOVER_CATEGORIES,
  DEFAULT_TRENDING_SEARCHES,
  DISCOVER_LANGUAGES,
  findDiscoverCategory,
} from "./src/lib/discoverCatalog";

const DATA_DIR = process.env.PLAYME_DATA_DIR || path.join(process.cwd(), "server_data");
const PREFS_FILE = path.join(DATA_DIR, "discover_prefs.json");
const DISCOVER_CACHE_TTL = 2 * 60 * 60 * 1000; // 2 hours
const RESOLVE_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

interface DiscoverPrefs {
  preferredLanguages: string[];
  favoriteMoods: string[];
  favoriteGenres: string[];
  savedCombos: Array<{
    id: string;
    label: string;
    moods: string[];
    genres: string[];
    listenWay: string[];
  }>;
  recentQueries: string[];
  updatedAt: string;
}

const DEFAULT_PREFS: DiscoverPrefs = {
  preferredLanguages: [],
  favoriteMoods: [],
  favoriteGenres: [],
  savedCombos: [],
  recentQueries: [],
  updatedAt: new Date(0).toISOString(),
};

function readAllPrefs(): Record<string, DiscoverPrefs> {
  try {
    if (!fs.existsSync(PREFS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(PREFS_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllPrefs(all: Record<string, DiscoverPrefs>) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PREFS_FILE, JSON.stringify(all, null, 2));
  } catch (err) {
    console.warn("[Discover] Failed to persist preferences:", err);
  }
}

const OFFICIAL_CHANNEL_RE =
  /vevo|topic|t-series|sony music|yrf|zee music|saregama|tips official|universal music|warner music|atlantic|republic|columbia|speed records|white hill|jjust|desimelodies|shemaroo|think music|aditya music|lahari|svf|sun tv|junglee|tseries/i;

const SPAM_TITLE_RE =
  /jukebox|nonstop|non-stop|compilation|full album|\d+\s*hour|reaction|status|whatsapp|shorts|reel|karaoke|slowed|reverb|8d audio|cover by|mashup\s*\d+/i;

function mapYtVideoToTrack(v: any, genreLabel: string, isPodcast: boolean) {
  return {
    id: `yt-${v.videoId}`,
    title: String(v.title || "Untitled"),
    artist: String(v.author?.name || "Unknown Artist").replace(/\s*-\s*Topic$/i, ""),
    album: isPodcast ? "Podcast" : "PlayMe Music",
    duration: Number(v.seconds) || 180,
    url: `https://www.youtube.com/watch?v=${v.videoId}`,
    coverUrl: v.thumbnail || v.image || `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`,
    genre: genreLabel || (isPodcast ? "Podcast" : "Discovery"),
    isYoutube: true,
    youtubeId: v.videoId,
    isPodcast,
    views: Number(v.views) || 0,
  };
}

function scoreYtVideo(v: any): number {
  let score = 0;
  const author = String(v.author?.name || "");
  const title = String(v.title || "");
  if (OFFICIAL_CHANNEL_RE.test(author)) score += 35;
  if (/official audio|official video|lyrical|official music/i.test(title)) score += 12;
  const sec = Number(v.seconds) || 0;
  if (sec >= 120 && sec <= 360) score += 15;
  const views = Number(v.views) || 0;
  if (views > 1_000_000) score += 10;
  if (views > 10_000_000) score += 8;
  return score;
}

async function runCachedYtQuery(query: string, genreLabel: string, isPodcast: boolean, limit = 18) {
  const cleanQ = query.trim();
  if (!cleanQ) return [];
  const cacheKey = `disc_v4:${isPodcast ? "pod" : "mus"}:${cleanQ.toLowerCase()}`;
  const cached = serverDb.getCache(cacheKey, DISCOVER_CACHE_TTL);
  if (cached && Array.isArray(cached) && cached.length > 0) {
    return cached.slice(0, limit);
  }

  try {
    const res = await ytSearch(cleanQ);
    const videos = Array.isArray(res?.videos) ? res.videos : [];
    const filtered = videos.filter((v: any) => {
      if (!v?.videoId || !v?.title) return false;
      const sec = Number(v.seconds) || 0;
      if (isPodcast) return sec >= 300 || sec === 0;
      if (SPAM_TITLE_RE.test(String(v.title))) return false;
      return sec >= 75 && sec <= 450;
    });
    const base = filtered.length >= 6 ? filtered : videos.filter((v: any) => v?.videoId && (isPodcast || (Number(v.seconds) || 0) <= 540));
    const ranked = isPodcast ? base : [...base].sort((a, b) => scoreYtVideo(b) - scoreYtVideo(a));
    const rawMapped = ranked.map((v: any) => mapYtVideoToTrack(v, genreLabel, isPodcast));
    const mapped = (isPodcast ? rawMapped : dedupeTracks(rawMapped)).slice(0, 24);
    if (mapped.length > 0) {
      serverDb.setCache(cacheKey, mapped);
    }
    return mapped.slice(0, limit);
  } catch (err: any) {
    console.warn(`[Discover] yt-search failed for "${cleanQ}":`, err?.message || err);
    return [];
  }
}

/**
 * Fetches crisp official square album artwork + clean track/artist metadata from Deezer
 * (free, keyless). Tracks carry `needsYoutubeResolve: true` and are resolved cleanly to
 * playable YouTube streams on click via `/api/discover/resolve-track`.
 */
async function runDeezerCuratedQuery(query: string, genreLabel: string, limit = 14) {
  const cleanQ = query.trim();
  if (!cleanQ) return [];
  const cacheKey = `disc_dz_v2:${cleanQ.toLowerCase()}`;
  const cached = serverDb.getCache(cacheKey, DISCOVER_CACHE_TTL);
  if (cached && Array.isArray(cached) && cached.length > 0) {
    return cached.slice(0, limit);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      `https://api.deezer.com/search?q=${encodeURIComponent(cleanQ)}&limit=${Math.min(25, limit + 8)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) return [];
    const data = await resp.json();
    const items = Array.isArray(data?.data) ? data.data : [];
    const seen = new Set<string>();
    const tracks: any[] = [];
    for (const item of items) {
      if (!item?.id || !item?.title || !item?.artist?.name) continue;
      const key = `${String(item.title).toLowerCase()}::${String(item.artist.name).toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const cover =
        item.album?.cover_big ||
        item.album?.cover_xl ||
        item.album?.cover_medium ||
        item.artist?.picture_big ||
        "";
      if (!cover) continue;
      tracks.push({
        id: `dz-${item.id}`,
        title: String(item.title_short || item.title),
        artist: String(item.artist.name),
        album: String(item.album?.title || "Single"),
        duration: Number(item.duration) || 180,
        url: "",
        coverUrl: cover,
        genre: genreLabel || "Discovery",
        isYoutube: true,
        needsYoutubeResolve: true,
        isPodcast: false,
        deezerRank: Number(item.rank) || 0,
      });
    }
    const sorted = dedupeTracks(
      tracks.sort((a, b) => (b.deezerRank || 0) - (a.deezerRank || 0))
    ).slice(0, 20);
    if (sorted.length >= 4) {
      serverDb.setCache(cacheKey, sorted);
      return sorted.slice(0, limit);
    }
    return [];
  } catch {
    return [];
  }
}

async function runItunesCuratedQuery(query: string, genreLabel: string, limit = 14) {
  const cleanQ = query.trim();
  if (!cleanQ) return [];
  const cacheKey = `disc_it_v1:${cleanQ.toLowerCase()}`;
  const cached = serverDb.getCache(cacheKey, DISCOVER_CACHE_TTL);
  if (cached && Array.isArray(cached) && cached.length > 0) {
    return cached.slice(0, limit);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ)}&entity=song&limit=${Math.min(25, limit + 8)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const items = Array.isArray(data?.results) ? data.results : [];
    const tracks: any[] = [];
    for (const item of items) {
      if (!item?.trackId || !item?.trackName || !item?.artistName) continue;
      const art = String(item.artworkUrl100 || "").replace("100x100bb", "500x500bb");
      if (!art) continue;
      tracks.push({
        id: `it-${item.trackId}`,
        title: String(item.trackName),
        artist: String(item.artistName),
        album: String(item.collectionName || "Single"),
        duration: Math.round(Number(item.trackTimeMillis || 0) / 1000) || 180,
        url: "",
        coverUrl: art,
        genre: genreLabel || "Discovery",
        isYoutube: true,
        needsYoutubeResolve: true,
        isPodcast: false,
      });
    }
    const deduped = dedupeTracks(tracks).slice(0, 20);
    if (deduped.length >= 4) {
      serverDb.setCache(cacheKey, deduped);
    }
    return deduped.slice(0, limit);
  } catch {
    return [];
  }
}

async function fetchMusicShelf(query: string, genreLabel: string, limit = 14) {
  // Prefer official clean square album artwork from Deezer -> iTunes -> ranked yt-search
  const dz = await runDeezerCuratedQuery(query, genreLabel, limit);
  if (dz.length >= 8) return dz;

  const it = await runItunesCuratedQuery(query, genreLabel, limit);
  const merged = dedupeTracks([...dz, ...it]);
  if (merged.length >= 8) return merged.slice(0, limit);

  const yt = await runCachedYtQuery(`${query} official audio`, genreLabel, false, limit);
  return dedupeTracks([...merged, ...yt]).slice(0, limit);
}

function getLangOption(idOrLabel: string) {
  const norm = String(idOrLabel || "").trim().toLowerCase();
  return DISCOVER_LANGUAGES.find((l) => l.id === norm || l.label.toLowerCase() === norm);
}

export function registerDiscoverRoutes(
  app: Express,
  ai: GoogleGenAI,
  authenticateToken: any
) {
  // 0. GET /api/discover/resolve-track — resolves Deezer clean metadata track -> real playable YouTube videoId
  app.get("/api/discover/resolve-track", async (req: Request, res: Response) => {
    const title = String(req.query.title || "").trim();
    const artist = String(req.query.artist || "").trim();
    if (!title) return res.status(400).json({ error: "title is required" });

    const cacheKey = `disc_res_v1:${title.toLowerCase()}::${artist.toLowerCase()}`;
    const cached = serverDb.getCache(cacheKey, RESOLVE_CACHE_TTL);
    if (cached?.youtubeId) {
      return res.json(cached);
    }

    try {
      const q = `${title} ${artist} official audio`.trim();
      const search = await ytSearch(q);
      const videos = Array.isArray(search?.videos) ? search.videos : [];
      const ranked = [...videos]
        .filter((v: any) => v?.videoId && (Number(v.seconds) || 0) >= 60 && (Number(v.seconds) || 0) <= 600)
        .sort((a, b) => scoreYtVideo(b) - scoreYtVideo(a));
      const best = ranked[0] || videos[0];
      if (!best?.videoId) {
        return res.status(404).json({ error: "No playable stream found for this track." });
      }
      const payload = {
        youtubeId: best.videoId,
        url: `https://www.youtube.com/watch?v=${best.videoId}`,
        duration: Number(best.seconds) || 180,
      };
      serverDb.setCache(cacheKey, payload);
      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to resolve track stream." });
    }
  });

  // 1. GET /api/discover/trending — real data from home_cache.json
  app.get("/api/discover/trending", (_req: Request, res: Response) => {
    try {
      const home = serverDb.getHomeCache() || {};
      const trendingTracks = Array.isArray(home.trending?.tracks) ? home.trending.tracks.slice(0, 12) : [];
      const topCharts = Array.isArray(home.topCharts?.tracks) ? home.topCharts.tracks.slice(0, 12) : [];
      const newReleases = Array.isArray(home.newReleasesForYou?.tracks)
        ? home.newReleasesForYou.tracks.slice(0, 12)
        : Array.isArray(home.recentlyReleased?.tracks)
          ? home.recentlyReleased.tracks.slice(0, 12)
          : [];
      const popularPlaylists = Array.isArray(home.popularPlaylists?.tracks)
        ? home.popularPlaylists.tracks.slice(0, 10)
        : [];
      const stations = Array.isArray(home.stationsForYou?.tracks)
        ? home.stationsForYou.tracks.slice(0, 10)
        : [];

      const artistMap = new Map<string, { name: string; coverUrl: string; sampleTrack: any }>();
      for (const t of [...trendingTracks, ...topCharts, ...newReleases]) {
        const artistName = String(t?.artist || "").split(/[,&]|feat\.|ft\./i)[0].trim();
        if (!artistName || artistName.length < 2 || artistMap.has(artistName.toLowerCase())) continue;
        artistMap.set(artistName.toLowerCase(), {
          name: artistName,
          coverUrl: t.coverUrl || "",
          sampleTrack: t,
        });
        if (artistMap.size >= 12) break;
      }

      res.json({
        trendingSearches: DEFAULT_TRENDING_SEARCHES,
        trendingTracks,
        topCharts,
        newReleases,
        popularPlaylists,
        stations,
        trendingArtists: Array.from(artistMap.values()),
        updatedAt: home.updatedAt || null,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load trending discovery data." });
    }
  });

  // 2. POST /api/discover/query — combined multi-select discovery (prefers clean official Deezer art)
  app.post("/api/discover/query", async (req: Request, res: Response) => {
    try {
      const moods: string[] = Array.isArray(req.body?.moods) ? req.body.moods.map(String) : [];
      const genres: string[] = Array.isArray(req.body?.genres) ? req.body.genres.map(String) : [];
      const listenWay: string[] = Array.isArray(req.body?.listenWay) ? req.body.listenWay.map(String) : [];
      const podcastCategories: string[] = Array.isArray(req.body?.podcastCategories)
        ? req.body.podcastCategories.map(String)
        : [];
      const preferredLanguages: string[] = Array.isArray(req.body?.preferredLanguages)
        ? req.body.preferredLanguages.map(String)
        : [];
      const q = String(req.body?.q || "").trim();

      const moodItems = moods.map(findDiscoverCategory).filter(Boolean);
      const genreItems = genres.map(findDiscoverCategory).filter(Boolean);
      const listenItems = listenWay.map(findDiscoverCategory).filter(Boolean);
      const podItems = podcastCategories.map(findDiscoverCategory).filter(Boolean);

      const isPodcastMode =
        podItems.length > 0 && moodItems.length === 0 && genreItems.length === 0 && listenItems.length === 0;

      const labelParts = [
        ...moodItems.map((c) => c!.label),
        ...genreItems.map((c) => c!.label),
        ...listenItems.map((c) => c!.label),
        ...podItems.map((c) => c!.label),
      ];
      if (q) labelParts.push(q);

      if (labelParts.length === 0) {
        return res.json({ tracks: [], queryUsed: "", label: "", isPodcast: false });
      }

      const langHint =
        genreItems.length === 0 && !q && preferredLanguages.length > 0
          ? getLangOption(preferredLanguages[0])?.queryTerm || ""
          : "";

      const queries: Array<{ text: string; isPodcast: boolean; label: string }> = [];
      if (podItems.length > 0) {
        const podQ = [q, ...podItems.map((c) => c!.label), langHint, "podcast full episode"]
          .filter(Boolean)
          .join(" ");
        queries.push({ text: podQ, isPodcast: true, label: podItems.map((c) => c!.label).join(" • ") });
      }

      const musicParts = [
        q,
        langHint,
        ...moodItems.map((c) => c!.label),
        ...genreItems.map((c) => c!.label),
        ...listenItems.map((c) => c!.label),
      ].filter(Boolean);

      if (musicParts.length > 0) {
        const primaryLabel = labelParts.slice(0, 3).join(" • ");
        queries.push({
          text: musicParts.join(" "),
          isPodcast: false,
          label: primaryLabel,
        });
      }

      const resultSets = await Promise.all(
        queries.map((qr) =>
          qr.isPodcast
            ? runCachedYtQuery(qr.text, qr.label, true, 18)
            : fetchMusicShelf(qr.text, qr.label, 20)
        )
      );

      const combined: any[] = [];
      for (const set of resultSets) {
        combined.push(...set);
      }
      const tracks = isPodcastMode
        ? combined.filter((t, i, arr) => arr.findIndex((x) => (x.youtubeId || x.id) === (t.youtubeId || t.id)) === i)
        : dedupeTracks(combined);

      res.json({
        tracks: tracks.slice(0, 30),
        queryUsed: queries.map((qr) => qr.text).join(" + "),
        label: labelParts.join(" • "),
        isPodcast: isPodcastMode,
      });
    } catch (err: any) {
      console.error("[Discover] query error:", err);
      res.status(500).json({ error: err?.message || "Discovery query failed." });
    }
  });

  // 2b. POST /api/discover/category-page — Personalized Amazon/Spotify-style shelves with official artwork
  app.post("/api/discover/category-page", async (req: Request, res: Response) => {
    try {
      const categoryId = String(req.body?.categoryId || "").trim();
      const cat = findDiscoverCategory(categoryId);
      if (!cat) {
        return res.status(404).json({ error: "Category not found." });
      }

      const rawLangs: string[] = Array.isArray(req.body?.preferredLanguages)
        ? req.body.preferredLanguages.map(String)
        : [];
      const rawTopArtists: string[] = Array.isArray(req.body?.topArtists)
        ? req.body.topArtists.map((a: any) => String(a || "").trim()).filter(Boolean)
        : [];

      const activeLangs = rawLangs.map(getLangOption).filter(Boolean).slice(0, 3);
      const isPodcast = cat.group === "podcasts";
      const label = cat.label;

      let shelfSpecs: Array<{ id: string; title: string; query: string }> = [];

      if (cat.group === "moods") {
        // Personalized "Made For You" shelf when user has favorite/recent artists
        if (rawTopArtists.length > 0) {
          shelfSpecs.push({
            id: "for-you",
            title: `Made For You • ${rawTopArtists[0]}`,
            query: `${rawTopArtists[0]} ${label}`,
          });
        }

        // User's preferred languages FIRST!
        if (activeLangs.length > 0) {
          for (const lang of activeLangs) {
            shelfSpecs.push({
              id: `lang-${lang!.id}`,
              title: `${lang!.label} ${label}`,
              query: `${lang!.queryTerm} ${label}`,
            });
          }
        } else {
          shelfSpecs.push(
            { id: "bollywood", title: `Bollywood ${label}`, query: `bollywood hindi ${label}` },
            { id: "punjabi", title: `Punjabi ${label}`, query: `punjabi ${label}` },
            { id: "global", title: `Global Pop ${label}`, query: `pop ${label}` }
          );
        }

        // Universal signature shelves
        shelfSpecs.push({
          id: "ultimate",
          title: `Ultimate ${label}`,
          query: `${label} hits`,
        });

        if (categoryId === "workout") {
          shelfSpecs.push({ id: "cardio", title: "Run Club Essentials", query: "running cardio workout" });
        } else if (categoryId === "focus" || categoryId === "sleep") {
          shelfSpecs.push(
            { id: "lofi", title: `Lo-Fi ${label}`, query: `lofi ${label}` },
            { id: "piano", title: "Solo Piano & Acoustic", query: `piano ${label}` }
          );
        } else if (shelfSpecs.length < 5) {
          shelfSpecs.push({ id: "indie", title: `Indie & Chill ${label}`, query: `indie ${label}` });
        }
      } else if (cat.group === "genres") {
        if (rawTopArtists.length > 0) {
          shelfSpecs.push({
            id: "for-you",
            title: `Because you like ${rawTopArtists[0]}`,
            query: `${rawTopArtists[0]}`,
          });
        }
        shelfSpecs.push(
          { id: "top", title: `Top ${label}`, query: `${label} hits` },
          { id: "romantic", title: `${label} Romantic & Chill`, query: `${label} romantic love` },
          { id: "energy", title: `${label} Workout & Party`, query: `${label} party dance` },
          { id: "classics", title: `${label} Classics`, query: `classic ${label}` }
        );
      } else if (cat.group === "listenWay") {
        const langSource = activeLangs.length > 0
          ? activeLangs
          : [getLangOption("hindi")!, getLangOption("punjabi")!, getLangOption("english")!].filter(Boolean);
        shelfSpecs.push({ id: "featured", title: `Featured ${label}`, query: cat.query });
        for (const lang of langSource.slice(0, 3)) {
          shelfSpecs.push({
            id: `lang-${lang!.id}`,
            title: `${lang!.label} ${label}`,
            query: `${lang!.queryTerm} ${label}`,
          });
        }
      } else {
        // Podcasts (19 categories)
        const primaryLang = activeLangs[0]?.label || "Indian";
        shelfSpecs = [
          { id: "top", title: `Top ${label} Podcasts`, query: `${label} podcast full episode` },
          { id: "lang", title: `${primaryLang} ${label} Talks`, query: `${primaryLang} ${label} podcast` },
          { id: "trending", title: `Trending Episodes`, query: `best ${label} podcast interview` },
          { id: "deep", title: `Deep Dives`, query: `${label} explained documentary podcast` },
        ];
      }

      // Deduplicate shelf IDs and cap to 5 crisp shelves
      const uniqueSpecs = shelfSpecs.slice(0, 5);
      const fetched = await Promise.all(
        uniqueSpecs.map(async (spec) => ({
          id: spec.id,
          title: spec.title,
          tracks: isPodcast
            ? await runCachedYtQuery(spec.query, label, true, 14)
            : await fetchMusicShelf(spec.query, label, 14),
        }))
      );

      const shelves = fetched.filter((s) => s.tracks.length > 0);
      res.json({
        category: cat,
        personalizedLanguages: activeLangs.map((l) => l!.label),
        shelves,
      });
    } catch (err: any) {
      console.error("[Discover] category-page error:", err);
      res.status(500).json({ error: err?.message || "Failed to load category shelves." });
    }
  });

  // 3. POST /api/discover/ai — natural-language AI Music Discovery
  app.post("/api/discover/ai", async (req: Request, res: Response) => {
    const prompt = String(req.body?.prompt || "").trim().slice(0, 260);
    if (!prompt) {
      return res.status(400).json({ error: "Please enter a mood, vibe, or music request." });
    }

    let summary = `Results matching "${prompt}"`;
    let searchQueries: string[] = [prompt];
    let suggestedMoods: string[] = [];
    let suggestedGenres: string[] = [];

    if (process.env.GEMINI_API_KEY) {
      try {
        const moodIds = ALL_DISCOVER_CATEGORIES.filter((c) => c.group === "moods").map((c) => c.id);
        const genreIds = ALL_DISCOVER_CATEGORIES.filter((c) => c.group === "genres").map((c) => c.id);
        const aiRes = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: `Convert this music discovery request into 3 concise, high-accuracy search queries for real songs/artists. Never invent fake song names. Also tag matching mood/genre IDs.
Request: "${prompt}"
Allowed mood IDs: ${moodIds.join(", ")}
Allowed genre IDs: ${genreIds.join(", ")}`,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                queries: { type: Type.ARRAY, items: { type: Type.STRING } },
                moods: { type: Type.ARRAY, items: { type: Type.STRING } },
                genres: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ["summary", "queries"],
            },
          },
        });
        const parsed = JSON.parse(aiRes.text || "{}");
        if (parsed.summary) summary = String(parsed.summary).slice(0, 140);
        if (Array.isArray(parsed.queries) && parsed.queries.length > 0) {
          searchQueries = parsed.queries.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 3);
        }
        if (Array.isArray(parsed.moods)) {
          suggestedMoods = parsed.moods.filter((id: string) => moodIds.includes(id));
        }
        if (Array.isArray(parsed.genres)) {
          suggestedGenres = parsed.genres.filter((id: string) => genreIds.includes(id));
        }
      } catch (err: any) {
        console.warn("[Discover AI] Gemini fallback to direct query:", err?.message || err);
      }
    }

    const isPodcast = prompt.toLowerCase().includes("podcast");
    const sets = await Promise.all(
      searchQueries.map((sq) =>
        isPodcast
          ? runCachedYtQuery(sq, "AI Discovery", true, 12)
          : fetchMusicShelf(sq, "AI Discovery", 12)
      )
    );

    const seen = new Set<string>();
    const tracks: any[] = [];
    for (const s of sets) {
      for (const t of s) {
        const key = t.youtubeId || t.id;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        tracks.push(t);
      }
    }

    res.json({
      prompt,
      summary,
      searchQueries,
      suggestedMoods,
      suggestedGenres,
      tracks: tracks.slice(0, 24),
    });
  });

  // 4. GET/POST /api/discover/preferences — persistent preferred languages, moods, genres & history
  app.get("/api/discover/preferences", authenticateToken, (req: any, res: Response) => {
    const all = readAllPrefs();
    const prefs = { ...DEFAULT_PREFS, ...(all[req.user.id] || {}) };
    res.json(prefs);
  });

  app.post("/api/discover/preferences", authenticateToken, (req: any, res: Response) => {
    const all = readAllPrefs();
    const existing = { ...DEFAULT_PREFS, ...(all[req.user.id] || {}) };
    const body = req.body || {};

    const next: DiscoverPrefs = {
      preferredLanguages: Array.isArray(body.preferredLanguages)
        ? Array.from(new Set(body.preferredLanguages.map(String))).slice(0, 6)
        : existing.preferredLanguages,
      favoriteMoods: Array.isArray(body.favoriteMoods)
        ? Array.from(new Set(body.favoriteMoods.map(String))).slice(0, 12)
        : existing.favoriteMoods,
      favoriteGenres: Array.isArray(body.favoriteGenres)
        ? Array.from(new Set(body.favoriteGenres.map(String))).slice(0, 23)
        : existing.favoriteGenres,
      savedCombos: Array.isArray(body.savedCombos)
        ? body.savedCombos.slice(0, 12)
        : existing.savedCombos,
      recentQueries: Array.isArray(body.recentQueries)
        ? Array.from(new Set(body.recentQueries.map((x: any) => String(x).trim()).filter(Boolean))).slice(0, 15)
        : existing.recentQueries,
      updatedAt: new Date().toISOString(),
    };
    all[req.user.id] = next;
    writeAllPrefs(all);
    res.json(next);
  });

  // 5. POST /api/home/personalized — Real AI-curated Home Dashboard (zero labels, zero duplicates, real Deezer art)
  app.post("/api/home/personalized", async (req: Request, res: Response) => {
    try {
      const rawArtists: string[] = Array.isArray(req.body?.topArtists)
        ? req.body.topArtists.map((a: any) => String(a || "").trim()).filter(Boolean)
        : [];
      const rawLangs: string[] = Array.isArray(req.body?.preferredLanguages)
        ? req.body.preferredLanguages.map((l: any) => String(l || "").trim()).filter(Boolean)
        : [];
      const mood = String(req.body?.mood || "").trim().toLowerCase();

      const UPLOADER_NOISE_RE =
        /\b(7clouds|celesty|muzix|gem\s*tunes|dark\s*(&|and)\s*bright|love\s*(&|and)\s*lyrics|masala\s*beats|superhit\s*music|anas\s*music|golden\s*hits|outstation|lyrics\s*world|music\s*beats|status\s*hub|song\s*hub|channel|records|tunes|hits\s*official|playlist|lofi\s*girl)\b/i;

      // Filter strictly to real performing artists (no labels/uploaders/duplicates)
      const cleanRealArtists: string[] = [];
      const seenArtistKeys = new Set<string>();
      for (const a of rawArtists) {
        const cleaned = cleanArtistName(a);
        if (!cleaned || cleaned.length < 2) continue;
        if (isLabelChannel(cleaned) || UPLOADER_NOISE_RE.test(cleaned)) continue;
        const key = cleaned.toLowerCase();
        if (seenArtistKeys.has(key)) continue;
        seenArtistKeys.add(key);
        cleanRealArtists.push(cleaned);
        if (cleanRealArtists.length >= 10) break;
      }

      const activeLangs = rawLangs.map(getLangOption).filter(Boolean).slice(0, 3);
      const primaryLang = activeLangs[0]?.queryTerm || "";
      const moodTerm = mood && mood !== "all" ? mood : "";

      // Enrich real artists with crisp circular Deezer portraits + discover related artists (cached 24h)
      const artistLookup = async (name: string) => {
        const cacheKey = `home_dz_art_v1:${name.toLowerCase()}`;
        const cached = serverDb.getCache(cacheKey, RESOLVE_CACHE_TTL);
        if (cached) return cached;
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 4000);
          const r = await fetch(
            `https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=1`,
            { signal: ctrl.signal }
          );
          clearTimeout(timer);
          if (!r.ok) return null;
          const d: any = await r.json();
          const art = d?.data?.[0];
          if (!art?.id || !art?.name) return null;
          if (isLabelChannel(art.name)) return null;

          // Fetch related artists & top tracks for the seed artist
          let related: Array<{ name: string; photoUrl: string }> = [];
          try {
            const relCtrl = new AbortController();
            const relTimer = setTimeout(() => relCtrl.abort(), 3500);
            const relRes = await fetch(
              `https://api.deezer.com/artist/${art.id}/related?limit=6`,
              { signal: relCtrl.signal }
            );
            clearTimeout(relTimer);
            if (relRes.ok) {
              const relData: any = await relRes.json();
              related = (relData?.data || [])
                .filter((sa: any) => sa?.name && !isLabelChannel(sa.name))
                .map((sa: any) => ({
                  name: String(sa.name),
                  photoUrl: String(sa.picture_big || sa.picture_medium || ""),
                }));
            }
          } catch { /* ignore */ }

          const info = {
            id: Number(art.id),
            name: String(art.name),
            photoUrl: String(art.picture_xl || art.picture_big || art.picture_medium || ""),
            fans: Number(art.nb_fan || 0),
            related,
          };
          serverDb.setCache(cacheKey, info);
          return info;
        } catch {
          return null;
        }
      };

      const resolvedArtists = (
        await Promise.all(cleanRealArtists.slice(0, 8).map(artistLookup))
      ).filter(Boolean) as Array<{
        id: number;
        name: string;
        photoUrl: string;
        fans: number;
        related: Array<{ name: string; photoUrl: string }>;
      }>;

      const uniqueArtists: Array<{ name: string; photoUrl: string; fans: number }> = [];
      const finalArtSet = new Set<string>();
      for (const a of resolvedArtists) {
        const k = a.name.toLowerCase();
        if (finalArtSet.has(k) || !a.photoUrl) continue;
        finalArtSet.add(k);
        uniqueArtists.push({ name: a.name, photoUrl: a.photoUrl, fans: a.fans });
      }
      // Top up artists from related artists if user has fewer than 6 real artists
      if (uniqueArtists.length < 8) {
        for (const a of resolvedArtists) {
          for (const rel of a.related || []) {
            const k = rel.name.toLowerCase();
            if (finalArtSet.has(k) || !rel.photoUrl) continue;
            finalArtSet.add(k);
            uniqueArtists.push({ name: rel.name, photoUrl: rel.photoUrl, fans: 0 });
            if (uniqueArtists.length >= 10) break;
          }
          if (uniqueArtists.length >= 10) break;
        }
      }

      const primaryArtist = uniqueArtists[0]?.name || "";
      const secondArtist = uniqueArtists[1]?.name || "";
      const relatedSeed =
        resolvedArtists[0]?.related?.[0]?.name ||
        resolvedArtists[1]?.related?.[0]?.name ||
        "";

      // Fetch real Deezer official square-art tracks for each personalized shelf in parallel
      const madeForYouQuery = moodTerm
        ? [primaryLang || primaryArtist, moodTerm].filter(Boolean).join(" ").trim()
        : [primaryArtist || primaryLang || "bollywood hits", moodTerm].filter(Boolean).join(" ").trim();

      const relatedQuery = relatedSeed
        ? [relatedSeed, moodTerm].filter(Boolean).join(" ").trim()
        : secondArtist
          ? [secondArtist, moodTerm].filter(Boolean).join(" ").trim()
          : [primaryLang || "hindi", "indie pop"].filter(Boolean).join(" ");

      const cleanShelfTracks = (items: any[]) =>
        items.map((t: any) => {
          const cleanArt = cleanArtistName(t.artist || "");
          const coreTitle = extractCoreSongTitle(t.title || "", cleanArt);
          return {
            ...t,
            title: coreTitle && coreTitle.length >= 2 ? coreTitle : t.title,
            artist: isLabelChannel(cleanArt)
              ? t.artist
              : cleanArt || t.artist,
          };
        });

      const langTrendQuery = primaryLang
        ? `new ${primaryLang} songs 2025`
        : moodTerm
          ? `${moodTerm} songs`
          : "top pop hits";

      const hour = new Date().getHours();
      const timeVibeQuery =
        hour >= 5 && hour < 12
          ? `${primaryLang || "acoustic"} morning chill`
          : hour >= 12 && hour < 17
            ? `${primaryLang || "pop"} feel good`
            : hour >= 17 && hour < 21
              ? `${primaryLang || "bollywood"} evening drive`
              : `${primaryLang || "hindi"} late night chill`;

      const [mfyRaw0, relRaw0, langTrendRaw0, timeRaw0] = await Promise.all([
        fetchMusicShelf(madeForYouQuery, "Made For You", 18),
        fetchMusicShelf(relatedQuery, "Because You Listen", 18),
        fetchMusicShelf(langTrendQuery, primaryLang ? `${activeLangs[0]?.label} Trending` : "Trending", 18),
        fetchMusicShelf(timeVibeQuery, "Right Now", 18),
      ]);

      const mfyRaw = cleanShelfTracks(mfyRaw0);
      const relRaw = cleanShelfTracks(relRaw0);
      const langTrendRaw = cleanShelfTracks(langTrendRaw0);
      const timeRaw = cleanShelfTracks(timeRaw0);

      // Zero-overlap deduplication cascade across personalized shelves
      const heroCandidates = dedupeTracks([...mfyRaw, ...timeRaw, ...langTrendRaw]);
      const heroPick = heroCandidates[0] || null;
      const heroUpNext = heroPick ? heroCandidates.slice(1, 5) : [];

      const usedAfterHero = heroPick ? [heroPick, ...heroUpNext] : [];
      const homeCacheObj = serverDb.getHomeCache();
      const homeFallback = cleanShelfTracks(
        ([
          ...((homeCacheObj?.trending?.tracks || []) as any[]),
          ...((homeCacheObj?.topCharts?.tracks || []) as any[]),
          ...((homeCacheObj?.recentlyReleased?.tracks || []) as any[]),
          ...((homeCacheObj?.songsForYou?.tracks || []) as any[]),
        ])
          .filter((t: any) => t?.title && (Number(t.duration) || 210) <= 480)
      );

      let madeForYou = dedupeTracks([...mfyRaw, ...timeRaw], usedAfterHero).slice(0, 12);
      if (madeForYou.length < 6) {
        madeForYou = dedupeTracks([...madeForYou, ...homeFallback], usedAfterHero).slice(0, 12);
      }

      const usedAfterMfy = [...usedAfterHero, ...madeForYou];
      const becauseYouPlayed = dedupeTracks(relRaw, usedAfterMfy).slice(0, 12);

      const usedAfterRel = [...usedAfterMfy, ...becauseYouPlayed];
      let trendingForYou = dedupeTracks([...langTrendRaw, ...homeFallback, ...timeRaw], usedAfterRel).slice(0, 12);
      if (trendingForYou.length < 6) {
        trendingForYou = dedupeTracks([...langTrendRaw, ...homeFallback, ...timeRaw], usedAfterHero).slice(0, 12);
      }

      const timeOfDayLabel =
        hour >= 5 && hour < 12
          ? "Good morning"
          : hour >= 12 && hour < 17
            ? "Good afternoon"
            : hour >= 17 && hour < 21
              ? "Good evening"
              : "Late night listening";

      return res.json({
        greeting: timeOfDayLabel,
        primaryArtist,
        relatedArtistLabel: relatedSeed || secondArtist || "",
        heroPick,
        heroUpNext,
        madeForYou,
        becauseYouPlayed,
        trendingForYou,
        topArtists: uniqueArtists.slice(0, 10),
        activeLanguages: activeLangs.map((l) => l!.label),
      });
    } catch (err: any) {
      console.error("[Home Personalized] error:", err);
      return res.status(500).json({ error: err?.message || "Failed to personalize home dashboard." });
    }
  });

  // 6. POST /api/podcasts/resolve-hosts — Live real YouTube channel DPs + real subscriber counts (keyless, 24h cached)
  app.post("/api/podcasts/resolve-hosts", async (req: Request, res: Response) => {
    try {
      const hosts: Array<{ name: string; handle: string }> = Array.isArray(req.body?.hosts)
        ? req.body.hosts
            .map((h: any) => ({
              name: String(h?.name || "").trim(),
              handle: String(h?.handle || "").trim(),
            }))
            .filter((h: any) => h.name && h.handle)
            .slice(0, 40)
        : [];

      if (hosts.length === 0) {
        return res.json({ hosts: {} });
      }

      const formatCompactSubs = (num: number): string => {
        if (!num || !Number.isFinite(num)) return "";
        if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
        if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
        if (num >= 1_000) return `${(num / 1_000).toFixed(0)}K`;
        return String(num);
      };

      const parseSubFromHtml = (html: string): { count: number; label: string } => {
        const patterns = [
          /"accessibilityLabel":"([\d.,]+)\s*(billion|million|thousand|[KMB]?)\s+subscribers/i,
          /"subscriberCountText":\{"simpleText":"([\d.,]+)\s*([KMB]?)\s*subscribers?"\}/i,
          /"subscriberCountText":\{"accessibility":\{"accessibilityData":\{"label":"([\d.,]+)\s*(billion|million|thousand|[KMB]?)\s+subscribers/i,
          /([\d.,]+)\s*(billion|million|thousand|[KMB])\s+subscribers/i,
        ];
        for (const re of patterns) {
          const m = html.match(re);
          if (!m) continue;
          const n = parseFloat(String(m[1]).replace(/,/g, ""));
          if (!Number.isFinite(n) || n <= 0) continue;
          const unitRaw = String(m[2] || "").toLowerCase();
          let mult = 1;
          if (unitRaw === "billion" || unitRaw === "b") mult = 1_000_000_000;
          else if (unitRaw === "million" || unitRaw === "m") mult = 1_000_000;
          else if (unitRaw === "thousand" || unitRaw === "k") mult = 1_000;
          const count = Math.round(n * mult);
          return { count, label: formatCompactSubs(count) };
        }
        return { count: 0, label: "" };
      };

      const fetchOneHost = async (host: { name: string; handle: string }) => {
        const normalizedHandle = host.handle.startsWith("@") ? host.handle : `@${host.handle}`;
        const cacheKey = `yt_host_v3:${normalizedHandle.toLowerCase()}`;
        const cached = serverDb.getCache(cacheKey, RESOLVE_CACHE_TTL);
        if (cached?.dpUrl && cached?.subscriberCount > 0) {
          return { name: host.name, data: cached };
        }

        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 5000);
          const r = await fetch(`https://www.youtube.com/${encodeURIComponent(normalizedHandle).replace("%40", "@")}`, {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
              "Accept-Language": "en-US,en;q=0.9",
            },
            signal: ctrl.signal,
          });
          clearTimeout(timer);

          if (r.ok) {
            const html = await r.text();
            const dpUrl =
              html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ||
              html.match(/"avatar":\{"thumbnails":\[\{"url":"([^"]+)"/)?.[1] ||
              "";
            const sub = parseSubFromHtml(html);

            if (dpUrl || sub.count > 0) {
              const info = {
                dpUrl,
                subscribers: sub.label,
                subscriberCount: sub.count,
                handle: normalizedHandle,
              };
              serverDb.setCache(cacheKey, info);
              return { name: host.name, data: info };
            }
          }
        } catch {
          // ignore and return empty
        }
        return { name: host.name, data: cached || null };
      };

      const results: Record<string, { dpUrl: string; subscribers: string; subscriberCount: number }> = {};
      // Concurrency limit of 6 so we stay fast & gentle on YouTube
      for (let i = 0; i < hosts.length; i += 6) {
        const batch = hosts.slice(i, i + 6);
        const settled = await Promise.all(batch.map(fetchOneHost));
        for (const item of settled) {
          if (item.data) {
            results[item.name] = item.data;
          }
        }
      }

      return res.json({ hosts: results });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to resolve podcast hosts.", hosts: {} });
    }
  });

  // Helper to clean YouTube podcast sponsor/affiliate link clutter
  const cleanPodcastDesc = (raw?: string): string => {
    return String(raw || "")
      .replace(/https?:\/\/\S+/gi, "")
      .replace(/guest\s*suggestion\s*form[\s:]*\S*/gi, "")
      .replace(/download\s+[^\n:]{0,40}\s+here[\s:]*/gi, "")
      .replace(/visit\s+website[\s:]*/gi, "")
      .replace(/[-_=]{4,}/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim()
      .slice(0, 140);
  };

  const formatViewsCompact = (n: number): string => {
    if (!n || !Number.isFinite(n)) return "";
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B views`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M views`;
    if (n >= 1_000) return `${Math.round(n / 1_000)}K views`;
    return `${n} views`;
  };

  const parseAgoRankHours = (ago?: string): number => {
    const s = String(ago || "").toLowerCase();
    const m = s.match(/(\d+)\s*(minute|hour|day|week|month|year)/);
    if (!m) return 999999;
    const n = parseInt(m[1], 10);
    const unit = m[2];
    if (unit === "minute") return n / 60;
    if (unit === "hour") return n;
    if (unit === "day") return n * 24;
    if (unit === "week") return n * 24 * 7;
    if (unit === "month") return n * 24 * 30;
    if (unit === "year") return n * 24 * 365;
    return 999999;
  };

  // 7. GET /api/podcasts/world-top — World #1 most-watched full podcast episode (by real YouTube views)
  app.get("/api/podcasts/world-top", async (_req: Request, res: Response) => {
    const cacheKey = "pod_world_top_v1";
    const cached = serverDb.getCache(cacheKey, RESOLVE_CACHE_TTL);
    if (cached?.featured?.youtubeId) {
      return res.json(cached);
    }

    try {
      const queries = [
        "Joe Rogan Experience full episode most viewed",
        "The Diary Of A CEO full podcast most viewed",
        "Figuring Out Raj Shamani full podcast",
        "Lex Fridman Podcast full episode",
      ];
      const sets = await Promise.all(queries.map((q) => ytSearch(q).catch(() => null)));
      const seen = new Set<string>();
      const episodes: any[] = [];

      for (const s of sets) {
        for (const v of s?.videos || []) {
          if (!v?.videoId || seen.has(v.videoId)) continue;
          const sec = Number(v.seconds) || 0;
          if (sec < 1800) continue; // real full-length podcast episodes only (30m+)
          seen.add(v.videoId);
          const viewsNum = Number(v.views) || 0;
          episodes.push({
            id: `yt-${v.videoId}`,
            title: String(v.title || "").trim(),
            artist: String(v.author?.name || "Top Podcast").replace(/\s*-\s*Topic$/i, "").trim(),
            album: "World Top Podcast",
            duration: sec,
            url: `https://www.youtube.com/watch?v=${v.videoId}`,
            coverUrl: v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            genre: "Podcast",
            category: "all",
            description: cleanPodcastDesc(v.description),
            views: viewsNum,
            viewsLabel: formatViewsCompact(viewsNum),
            ago: String(v.ago || "").trim(),
            isYoutube: true,
            youtubeId: v.videoId,
            isPodcast: true,
          });
        }
      }

      episodes.sort((a, b) => (b.views || 0) - (a.views || 0));
      const payload = {
        featured: episodes[0] || null,
        topList: episodes.slice(0, 6),
      };
      if (payload.featured) {
        serverDb.setCache(cacheKey, payload);
      }
      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load world top podcast.", featured: null, topList: [] });
    }
  });

  // 8. GET /api/podcasts/latest?category=<id> — Live latest full episodes by genre (cached 2h)
  app.get("/api/podcasts/latest", async (req: Request, res: Response) => {
    const category = String(req.query.category || "all").trim();
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    const cacheKey = `pod_latest_v1:${category.toLowerCase()}`;

    if (!forceRefresh) {
      const cached = serverDb.getCache(cacheKey, DISCOVER_CACHE_TTL);
      if (cached && Array.isArray(cached.episodes) && cached.episodes.length > 0) {
        return res.json(cached);
      }
    }

    const CATEGORY_QUERIES: Record<string, string[]> = {
      all: [
        "latest full podcast episode 2026",
        "Joe Rogan Diary of a CEO Raj Shamani latest episode",
      ],
      "Business & Entrepreneurship": [
        "business entrepreneurship full podcast episode 2026",
        "startup founder CEO podcast interview",
      ],
      "Technology & AI": [
        "AI artificial intelligence technology full podcast 2026",
        "Lex Fridman tech AI podcast episode",
      ],
      "Finance & Investing": [
        "finance investing stock market full podcast 2026",
        "wealth money podcast episode",
      ],
      "Self-Improvement": [
        "self improvement mindset productivity full podcast 2026",
        "habits discipline podcast episode",
      ],
      "Health & Fitness": [
        "health longevity fitness nutrition full podcast 2026",
        "Huberman Lab health podcast episode",
      ],
      Education: [
        "science history education full podcast 2026",
        "psychology learning podcast episode",
      ],
      News: [
        "world news geopolitics current affairs full podcast 2026",
      ],
      Sports: [
        "sports athlete interview full podcast 2026",
      ],
      Entertainment: [
        "comedy entertainment celebrity interview full podcast 2026",
      ],
      Spirituality: [
        "spirituality meditation philosophy mindfulness full podcast 2026",
      ],
    };

    const queries = CATEGORY_QUERIES[category] || [`${category} full podcast episode 2026`];

    try {
      const sets = await Promise.all(queries.map((q) => ytSearch(q).catch(() => null)));
      const seen = new Set<string>();
      const rawEpisodes: any[] = [];

      for (const s of sets) {
        for (const v of s?.videos || []) {
          if (!v?.videoId || seen.has(v.videoId)) continue;
          const sec = Number(v.seconds) || 0;
          if (sec < 900) continue; // full episodes only (15m+)
          seen.add(v.videoId);
          const viewsNum = Number(v.views) || 0;
          const agoHours = parseAgoRankHours(v.ago);
          rawEpisodes.push({
            id: `yt-${v.videoId}`,
            title: String(v.title || "").trim(),
            artist: String(v.author?.name || "Podcast").replace(/\s*-\s*Topic$/i, "").trim(),
            album: category === "all" ? "Podcast" : category,
            duration: sec,
            url: `https://www.youtube.com/watch?v=${v.videoId}`,
            coverUrl: v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            genre: "Podcast",
            category: category === "all" ? "Featured" : category,
            description: cleanPodcastDesc(v.description),
            views: viewsNum,
            viewsLabel: formatViewsCompact(viewsNum),
            ago: String(v.ago || "").trim(),
            agoHours,
            isNew: agoHours <= 24 * 7,
            isYoutube: true,
            youtubeId: v.videoId,
            isPodcast: true,
          });
        }
      }

      // Rank freshest real episodes first, breaking ties with view popularity
      rawEpisodes.sort((a, b) => {
        const aRecent = a.agoHours <= 24 * 30 ? 0 : 1;
        const bRecent = b.agoHours <= 24 * 30 ? 0 : 1;
        if (aRecent !== bRecent) return aRecent - bRecent;
        if (aRecent === 0) return a.agoHours - b.agoHours;
        return (b.views || 0) - (a.views || 0);
      });

      const episodes = dedupeTracks(rawEpisodes).slice(0, 18);
      const payload = { category, episodes, updatedAt: new Date().toISOString() };
      if (episodes.length > 0) {
        serverDb.setCache(cacheKey, payload);
      }
      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to fetch latest podcasts.", episodes: [] });
    }
  });

  // 9. GET /api/concerts/world-top — World #1 all-time most-watched full concert (20m+, real YouTube views)
  app.get("/api/concerts/world-top", async (_req: Request, res: Response) => {
    const cacheKey = "conc_world_top_v1";
    const cached = serverDb.getCache(cacheKey, RESOLVE_CACHE_TTL);
    if (cached?.featured?.youtubeId) {
      return res.json(cached);
    }

    try {
      const queries = [
        "Queen Live Aid 1985 full concert",
        "Coldplay live full concert stadium",
        "Linkin Park Live in Texas full concert",
        "Arijit Singh live full concert",
        "Ed Sheeran Wembley live full concert",
        "Tomorrowland mainstage full set",
      ];
      const sets = await Promise.all(queries.map((q) => ytSearch(q).catch(() => null)));
      const seen = new Set<string>();
      const concerts: any[] = [];

      for (const s of sets) {
        for (const v of s?.videos || []) {
          if (!v?.videoId || seen.has(v.videoId)) continue;
          const sec = Number(v.seconds) || 0;
          if (sec < 1200) continue; // real full-length concerts only (20m+ — zero 3m intros!)
          if (/reaction|review|trailer|teaser|shorts|intro\s*only/i.test(String(v.title || ""))) continue;
          seen.add(v.videoId);
          const viewsNum = Number(v.views) || 0;
          concerts.push({
            id: `yt-${v.videoId}`,
            title: String(v.title || "").trim(),
            artist: String(v.author?.name || "Live Concert").replace(/\s*-\s*Topic$/i, "").replace(/\s*VEVO$/i, "").trim(),
            album: "All-Time Concert",
            duration: sec,
            url: `https://www.youtube.com/watch?v=${v.videoId}`,
            coverUrl: v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            genre: "Live Concert",
            views: viewsNum,
            viewsLabel: formatViewsCompact(viewsNum),
            ago: String(v.ago || "").trim(),
            isIconic: true,
            isYoutube: true,
            youtubeId: v.videoId,
          });
        }
      }

      concerts.sort((a, b) => (b.views || 0) - (a.views || 0));
      const payload = {
        featured: concerts[0] || null,
        topList: concerts.slice(0, 12),
      };
      if (payload.featured) {
        serverDb.setCache(cacheKey, payload);
      }
      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load top concerts.", featured: null, topList: [] });
    }
  });

  // 10. GET /api/concerts/feed?filter=<all|iconic|live|concert|festival|acoustic>&artist=<name>
  app.get("/api/concerts/feed", async (req: Request, res: Response) => {
    const filter = String(req.query.filter || "all").trim().toLowerCase();
    const artist = String(req.query.artist || "").trim();
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    const cacheKey = `conc_feed_v1:${filter}:${artist.toLowerCase()}`;

    if (!forceRefresh) {
      const cached = serverDb.getCache(cacheKey, DISCOVER_CACHE_TTL);
      if (cached && Array.isArray(cached.concerts) && cached.concerts.length > 0) {
        return res.json(cached);
      }
    }

    const FILTER_QUERIES: Record<string, string[]> = {
      all: [
        "full live concert stadium 4k",
        "music festival mainstage full set",
        "Arijit Singh Diljit Dosanjh live concert",
      ],
      iconic: [
        "Queen Live Aid 1985 full concert",
        "Coldplay live Buenos Aires full concert",
        "Linkin Park Live in Texas full concert",
        "Metallica Seattle 1989 full concert",
        "Arijit Singh full live concert",
        "Coke Studio best live performances",
      ],
      live: [
        "live music stream radio 24/7",
        "lofi live stream radio",
      ],
      concert: [
        "full stadium concert tour live",
        "world tour full concert video",
      ],
      festival: [
        "Tomorrowland mainstage full set",
        "Coachella full live set",
        "Ultra Music Festival full set",
      ],
      acoustic: [
        "NPR Tiny Desk Concert full",
        "MTV Unplugged full live session",
        "live acoustic session full",
      ],
    };

    const queries = artist
      ? [`${artist} full live concert`, `${artist} live performance set`]
      : FILTER_QUERIES[filter] || FILTER_QUERIES.all;

    const minSeconds =
      filter === "live"
        ? 0
        : filter === "acoustic"
          ? 180
          : artist
            ? 600
            : 900; // 15m+ full concerts for all/iconic/concert/festival

    try {
      const sets = await Promise.all(queries.map((q) => ytSearch(q).catch(() => null)));
      const seen = new Set<string>();
      const raw: any[] = [];

      for (const s of sets) {
        for (const v of s?.videos || []) {
          if (!v?.videoId || seen.has(v.videoId)) continue;
          const sec = Number(v.seconds) || 0;
          if (filter !== "live" && sec < minSeconds) continue;
          if (/reaction|review|trailer|teaser|shorts|intro\s*only/i.test(String(v.title || ""))) continue;
          seen.add(v.videoId);
          const viewsNum = Number(v.views) || 0;
          const agoHours = parseAgoRankHours(v.ago);
          raw.push({
            id: `yt-${v.videoId}`,
            title: String(v.title || "").trim(),
            artist: String(v.author?.name || artist || "Live Stage").replace(/\s*-\s*Topic$/i, "").replace(/\s*VEVO$/i, "").trim(),
            album: filter === "iconic" ? "All-Time Favorite" : "Live Stage",
            duration: sec,
            url: `https://www.youtube.com/watch?v=${v.videoId}`,
            coverUrl: v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            genre: "Live Concert",
            views: viewsNum,
            viewsLabel: formatViewsCompact(viewsNum),
            ago: String(v.ago || "").trim(),
            agoHours,
            isNew: filter !== "iconic" && agoHours <= 24 * 14,
            isIconic: filter === "iconic",
            isLiveStream: filter === "live" || sec === 0,
            isYoutube: true,
            youtubeId: v.videoId,
          });
        }
      }

      if (filter === "iconic" || artist) {
        raw.sort((a, b) => (b.views || 0) - (a.views || 0));
      } else {
        raw.sort((a, b) => (b.views || 0) - (a.views || 0));
      }

      const concerts = dedupeTracks(raw).slice(0, 18);
      const payload = { filter, artist, concerts, updatedAt: new Date().toISOString() };
      if (concerts.length > 0) {
        serverDb.setCache(cacheKey, payload);
      }
      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load concerts.", concerts: [] });
    }
  });

  // ── 9. GET /api/podcasts/details?videoId=<id> — Live YouTube chapters, timestamps, views, likes, description (cached 24h)
  function extractJsonObjectAfter(source: string, marker: string): any | null {
    const idx = source.indexOf(marker);
    if (idx === -1) return null;
    const start = source.indexOf("{", idx + marker.length);
    if (start === -1) return null;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < source.length; i++) {
      const ch = source[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) {
            try {
              return JSON.parse(source.slice(start, i + 1));
            } catch {
              return null;
            }
          }
        }
      }
    }
    return null;
  }

  function parseTimestampToSec(ts: string): number {
    const parts = ts.trim().split(":").map((n) => Number(n));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] || 0;
  }

  function formatCompactCount(raw: number | string | undefined): string {
    const n = Number(raw) || 0;
    if (n <= 0) return "";
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
    return String(n);
  }

  function parseChaptersFromDescription(description: string, durationSec: number) {
    const lines = String(description || "").split(/\r?\n/);
    const chapters: Array<{ title: string; startSec: number; thumbnail: string }> = [];
    const tsLineRe = /^\s*(?:[-•*[\]()]*\s*)?((?:\d{1,2}:)?\d{1,2}:\d{2})(?:\s*[\])–—-]+\s*|\s+)(.+?)\s*$/;
    const inlineEndRe = /^\s*(.+?)\s+[-–—(\[]?\s*((?:\d{1,2}:)?\d{1,2}:\d{2})[\])]?\s*$/;

    for (const line of lines) {
      if (line.length > 140) continue;
      let ts = "";
      let title = "";
      const m1 = line.match(tsLineRe);
      if (m1) {
        ts = m1[1];
        title = m1[2];
      } else {
        const m2 = line.match(inlineEndRe);
        if (m2) {
          title = m2[1];
          ts = m2[2];
        }
      }
      if (!ts || !title) continue;
      const cleanTitle = title.replace(/^[\s\-–—:|•]+/, "").replace(/[\s\-–—:|•]+$/, "").trim();
      if (!cleanTitle || cleanTitle.length < 2 || /^https?:\/\//i.test(cleanTitle)) continue;
      const startSec = parseTimestampToSec(ts);
      if (durationSec > 0 && startSec >= durationSec) continue;
      if (chapters.some((c) => c.startSec === startSec)) continue;
      chapters.push({ title: cleanTitle.slice(0, 90), startSec, thumbnail: "" });
    }
    chapters.sort((a, b) => a.startSec - b.startSec);
    return chapters.length >= 2 ? chapters.slice(0, 60) : [];
  }

  function collectMacroMarkerChapters(root: any): Array<{ title: string; startSec: number; thumbnail: string }> {
    const out: Array<{ title: string; startSec: number; thumbnail: string }> = [];
    const seen = new Set<number>();
    const stack: any[] = [root];
    let visited = 0;
    while (stack.length > 0 && visited < 40000) {
      const node = stack.pop();
      visited++;
      if (!node || typeof node !== "object") continue;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) stack.push(node[i]);
        continue;
      }
      const renderer = node.macroMarkersListItemRenderer || node.chapterRenderer;
      if (renderer) {
        const title =
          renderer.title?.simpleText ||
          (Array.isArray(renderer.title?.runs) ? renderer.title.runs.map((r: any) => r.text).join("") : "");
        const timeMs = Number(renderer.timeRangeStartMillis);
        const tsText =
          renderer.timeDescription?.simpleText ||
          (Array.isArray(renderer.timeDescription?.runs) ? renderer.timeDescription.runs.map((r: any) => r.text).join("") : "");
        const startSec = Number.isFinite(timeMs) && timeMs >= 0
          ? Math.floor(timeMs / 1000)
          : (tsText ? parseTimestampToSec(tsText) : -1);
        const thumbs = renderer.thumbnail?.thumbnails;
        const thumbnail = Array.isArray(thumbs) && thumbs.length > 0 ? String(thumbs[thumbs.length - 1]?.url || "") : "";
        if (title && startSec >= 0 && !seen.has(startSec)) {
          seen.add(startSec);
          out.push({ title: String(title).trim(), startSec, thumbnail });
        }
      }
      for (const k of Object.keys(node)) {
        if (k === "macroMarkersListItemRenderer" || k === "chapterRenderer") continue;
        const val = node[k];
        if (val && typeof val === "object") stack.push(val);
      }
    }
    out.sort((a, b) => a.startSec - b.startSec);
    return out.length >= 2 ? out.slice(0, 60) : [];
  }

  function findLikeCountLabel(root: any): string {
    const stack: any[] = [root];
    let visited = 0;
    while (stack.length > 0 && visited < 25000) {
      const node = stack.pop();
      visited++;
      if (!node || typeof node !== "object") continue;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) stack.push(node[i]);
        continue;
      }
      const btn = node.likeButtonViewModel || node.segmentedLikeDislikeButtonViewModel?.likeButtonViewModel;
      if (btn) {
        const title =
          btn.likeButtonViewModel?.toggleButtonViewModel?.toggleButtonViewModel?.defaultButtonViewModel?.buttonViewModel?.title ||
          btn.toggleButtonViewModel?.toggleButtonViewModel?.defaultButtonViewModel?.buttonViewModel?.title;
        if (typeof title === "string" && /\d/.test(title)) return title.trim();
      }
      if (node.icon?.iconType === "LIKE" && node.defaultText) {
        const txt = node.defaultText?.simpleText || node.defaultText?.accessibility?.accessibilityData?.label || "";
        if (typeof txt === "string" && /\d/.test(txt)) {
          const m = txt.match(/[\d,.]+[KMB]?/i);
          if (m) return m[0];
        }
      }
      for (const k of Object.keys(node)) {
        const val = node[k];
        if (val && typeof val === "object") stack.push(val);
      }
    }
    return "";
  }

  app.get("/api/podcasts/details", async (req: Request, res: Response) => {
    const videoId = String(req.query.videoId || "").trim();
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return res.status(400).json({ error: "Valid videoId required" });
    }

    const cacheKey = `pod_details_v1:${videoId}`;
    const cached = serverDb.getCache(cacheKey, 24 * 60 * 60 * 1000);
    if (cached) return res.json(cached);

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const r = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      clearTimeout(timer);
      if (!r.ok) {
        return res.status(502).json({ error: "Failed to fetch podcast details" });
      }
      const html = await r.text();
      const playerResp =
        extractJsonObjectAfter(html, "var ytInitialPlayerResponse =") ||
        extractJsonObjectAfter(html, "ytInitialPlayerResponse =");
      const initialData =
        extractJsonObjectAfter(html, "var ytInitialData =") ||
        extractJsonObjectAfter(html, "ytInitialData =");

      const vd = playerResp?.videoDetails || {};
      const micro = playerResp?.microformat?.playerMicroformatRenderer || {};
      const durationSec = Number(vd.lengthSeconds || micro.lengthSeconds || 0);
      const description = String(vd.shortDescription || micro.description?.simpleText || "").trim();
      const viewCount = Number(vd.viewCount || micro.viewCount || 0);
      const publishDate = String(micro.publishDate || micro.uploadDate || "").trim();

      const officialChapters = initialData ? collectMacroMarkerChapters(initialData) : [];
      const chapters = officialChapters.length >= 2
        ? officialChapters
        : parseChaptersFromDescription(description, durationSec);

      const likeCountLabel = initialData ? findLikeCountLabel(initialData) : "";

      const payload = {
        videoId,
        title: String(vd.title || "").trim(),
        channel: String(vd.author || micro.ownerChannelName || "").trim(),
        durationSec,
        viewCount,
        viewsLabel: formatCompactCount(viewCount),
        likeCountLabel,
        publishDate,
        description,
        chapters,
      };
      serverDb.setCache(cacheKey, payload);
      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load podcast details" });
    }
  });
}
