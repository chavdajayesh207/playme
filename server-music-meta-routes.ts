/**
 * PlayMe Music Metadata, Artist Profiles, Real Credits & Related Tracks Routes
 * Powered by Deezer (free, no key), Genius API, iTunes fallback, yt-search, and SQLite artist_follows.
 * Zero fake bios, zero hash-generated listener counts, zero placeholder credits.
 */

import type { Express, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import ytSearch from "yt-search";
import { serverDb } from "./server-db";
import { socialDb } from "./server-social-db";
import { userDb } from "./server-user-db";
import {
  cleanArtistName,
  dedupeTracks,
  extractArtistHintFromTitle,
  extractCoreSongTitle,
  isLabelChannel,
} from "./src/lib/trackDedupe";

const RELATED_SPAM_RE =
  /\b(jukebox|nonstop|non-?stop|compilation|full\s*album|\d+\s*hours?|reaction|whatsapp|status|shorts?|reel|karaoke|slowed|reverb|8d(\s*audio)?|bass\s*boosted|club\s*mix|official\s*remix|remix|mashup|cover\s*by|ringtone|bgm|teaser|trailer|promo|unplugged\s*cover|live\s*concert|full\s*concert)\b/i;

function cleanArtistQuery(name: string): string {
  return cleanArtistName(name);
}

function cleanDisplayVideoTitle(raw: string): string {
  return String(raw || "")
    .replace(/\[\s*(?:Official\s+)?(?:Music\s+)?(?:Video|Audio|Lyrics|Lyrical|HD|4K|8K)\s*\]/gi, "")
    .replace(/\(\s*(?:Official\s+)?(?:Music\s+)?(?:Video|Audio|Lyrics|Lyrical|HD|4K|8K)\s*\)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function registerMusicMetaRoutes(
  app: Express,
  jwtSecret: string,
  authenticateToken: (req: any, res: Response, next: NextFunction) => void,
  _lastfmApiKey: string,
  geniusAccessToken: string
) {
  const getOptionalUserId = (req: any): string | null => {
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];
    if (!token) return null;
    try {
      const decoded = jwt.verify(token, jwtSecret) as any;
      return decoded?.id || null;
    } catch {
      return null;
    }
  };

  // ── 1. GET /api/tracks/related (Deezer Related + yt-search playable streams)
  app.get("/api/tracks/related", async (req, res) => {
    const title = String(req.query.title || "").trim();
    const artist = String(req.query.artist || "").trim();
    const currentYtId = String(req.query.youtubeId || "").trim();
    const limit = Math.min(Math.max(Number(req.query.limit) || 16, 4), 24);

    if (!title && !artist) {
      return res.status(400).json({ error: "Provide title or artist" });
    }

    const coreTitle = extractCoreSongTitle(title, artist);
    const rawCleanArtist = cleanArtistQuery(artist);
    const cacheKey = `related_v6_${coreTitle.toLowerCase()}_${rawCleanArtist.toLowerCase()}_${limit}`;
    const cached = serverDb.getCache(cacheKey);
    if (cached && Array.isArray(cached.tracks) && cached.tracks.length > 0) {
      return res.json(cached);
    }

    try {
      // Resolve the REAL performing artist (critical when YouTube channel is a label like T-Series / Sony Music / YRF)
      let realArtist = isLabelChannel(rawCleanArtist) ? "" : rawCleanArtist;
      let canonicalTitle = coreTitle || title;
      const relatedArtistNames: string[] = [];

      const dzQuery = [coreTitle || title, realArtist].filter(Boolean).join(" ").trim();
      if (dzQuery) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4000);
          const dzTrackRes = await fetch(
            `https://api.deezer.com/search?q=${encodeURIComponent(dzQuery)}&limit=3`,
            { signal: controller.signal }
          );
          clearTimeout(timer);
          if (dzTrackRes.ok) {
            const dzData: any = await dzTrackRes.json();
            const firstHit = (dzData?.data || []).find((t: any) => t?.artist?.name && !isLabelChannel(t.artist.name)) || dzData?.data?.[0];
            if (firstHit) {
              if (!realArtist && firstHit.artist?.name && !isLabelChannel(firstHit.artist.name)) {
                realArtist = cleanArtistName(firstHit.artist.name);
              }
              if (firstHit.title_short || firstHit.title) {
                canonicalTitle = String(firstHit.title_short || firstHit.title).trim();
              }
              if (firstHit.artist?.id) {
                const relCtrl = new AbortController();
                const relTimer = setTimeout(() => relCtrl.abort(), 3500);
                const relRes = await fetch(
                  `https://api.deezer.com/artist/${firstHit.artist.id}/related?limit=6`,
                  { signal: relCtrl.signal }
                ).catch(() => null);
                clearTimeout(relTimer);
                if (relRes?.ok) {
                  const relData: any = await relRes.json();
                  for (const sa of relData?.data || []) {
                    if (sa?.name && !isLabelChannel(sa.name)) {
                      relatedArtistNames.push(cleanArtistName(sa.name));
                    }
                  }
                }
              }
            }
          }
        } catch {
          // Deezer lookup is best-effort; fallback below still runs cleanly
        }
      }

      if (!realArtist) {
        realArtist = extractArtistHintFromTitle(title);
      }

      // Build queries that discover DIFFERENT songs & similar artists (never search the exact current song title!)
      const searchQueries: string[] = [];
      if (realArtist) {
        searchQueries.push(`${realArtist} best songs official`);
      }
      if (relatedArtistNames[0]) {
        searchQueries.push(`${relatedArtistNames[0]} hit songs official`);
      }
      if (relatedArtistNames[1]) {
        searchQueries.push(`${relatedArtistNames[1]} popular songs official`);
      }
      if (searchQueries.length < 3) {
        searchQueries.push(
          realArtist
            ? `songs similar to ${realArtist} official audio`
            : `popular ${rawCleanArtist || "bollywood"} hit songs official`
        );
      }

      const searches = await Promise.all(
        searchQueries.slice(0, 3).map((q) => ytSearch(q).catch(() => null))
      );

      // Interleave candidates across queries so results feel varied and don't clump on one artist
      const buckets = searches.map((s) => (Array.isArray(s?.videos) ? s.videos : []));
      const rawCandidates: any[] = [];
      const maxLen = Math.max(0, ...buckets.map((b) => b.length));
      for (let i = 0; i < maxLen; i++) {
        for (const bucket of buckets) {
          if (bucket[i]) rawCandidates.push(bucket[i]);
        }
      }

      const mapped = rawCandidates
        .filter((v: any) => {
          if (!v?.videoId || v.videoId === currentYtId) return false;
          const vTitle = String(v.title || "").trim();
          if (!vTitle || RELATED_SPAM_RE.test(vTitle)) return false;
          const sec = Number(v.seconds) || 0;
          return sec >= 90 && sec <= 450;
        })
        .map((v: any) => ({
          id: `yt-${v.videoId}`,
          title: cleanDisplayVideoTitle(v.title),
          artist: String(v.author?.name || realArtist || rawCleanArtist || "PlayMe Music")
            .replace(/\s*-\s*topic$/i, "")
            .replace(/\s*vevo$/i, "")
            .trim(),
          album: "Related Stream",
          duration: Number(v.seconds || 210),
          url: `https://www.youtube.com/watch?v=${v.videoId}`,
          coverUrl: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          genre: "Related",
          isYoutube: true,
          youtubeId: v.videoId,
        }));

      const excludeList = [
        { id: currentYtId ? `yt-${currentYtId}` : undefined, youtubeId: currentYtId || undefined, title, artist },
      ];
      if (coreTitle && coreTitle.toLowerCase() !== title.toLowerCase()) {
        excludeList.push({ id: undefined, youtubeId: undefined, title: coreTitle, artist: realArtist || artist });
      }
      if (canonicalTitle && canonicalTitle.toLowerCase() !== coreTitle.toLowerCase()) {
        excludeList.push({ id: undefined, youtubeId: undefined, title: canonicalTitle, artist: realArtist || artist });
      }

      const results = dedupeTracks(mapped, excludeList).slice(0, limit);

      const payload = {
        tracks: results,
        source: relatedArtistNames.length > 0 ? "deezer+youtube" : "youtube",
      };
      if (results.length > 0) serverDb.setCache(cacheKey, payload);
      return res.json(payload);
    } catch (err: any) {
      console.error("[Related Tracks] error:", err);
      return res.status(500).json({ error: "Failed to load related tracks", tracks: [] });
    }
  });

  // ── 2. GET /api/artist/profile (Deezer + Genius Real Bio/Stats/Albums) ────
  app.get("/api/artist/profile", async (req, res) => {
    const rawName = String(req.query.name || "").trim();
    const artistName = cleanArtistQuery(rawName);
    if (!artistName) return res.status(400).json({ error: "Artist name required" });

    const userId = getOptionalUserId(req);
    const cacheKey = `artist_profile_v4_${artistName.toLowerCase()}`;
    let baseData = serverDb.getCache(cacheKey);

    if (!baseData) {
      let bio: string | null = null;
      let photoUrl: string | null = null;
      let listeners = 0;
      let playcount = 0;
      let tags: string[] = [];
      let topTracks: Array<{ title: string; playcount: number; listeners: number; coverUrl: string; duration: number }> = [];
      let topAlbums: Array<{ name: string; playcount: number; coverUrl: string }> = [];
      let similarArtists: Array<{ name: string; photoUrl: string }> = [];

      // Step A: Deezer Artist + Top Tracks + Albums + Related Artists (free, high-res, real fan counts!)
      try {
        const dzSearch = await fetch(
          `https://api.deezer.com/search/artist?q=${encodeURIComponent(artistName)}&limit=1`
        );
        if (dzSearch.ok) {
          const dzData: any = await dzSearch.json();
          const artist = dzData?.data?.[0];
          if (artist?.id) {
            listeners = Number(artist.nb_fan || 0);
            photoUrl = artist.picture_xl || artist.picture_big || artist.picture_medium || null;

            const [topRes, albumRes, relRes] = await Promise.all([
              fetch(`https://api.deezer.com/artist/${artist.id}/top?limit=8`).catch(() => null),
              fetch(`https://api.deezer.com/artist/${artist.id}/albums?limit=8`).catch(() => null),
              fetch(`https://api.deezer.com/artist/${artist.id}/related?limit=6`).catch(() => null),
            ]);

            if (topRes?.ok) {
              const td: any = await topRes.json();
              topTracks = (td?.data || []).map((t: any) => ({
                title: t.title_short || t.title,
                playcount: Number(t.rank || 0),
                listeners: Number(artist.nb_fan || 0),
                coverUrl: t.album?.cover_medium || t.album?.cover_big || "",
                duration: Number(t.duration || 0),
              }));
            }

            if (albumRes?.ok) {
              const ad: any = await albumRes.json();
              const seenAlb = new Set<string>();
              topAlbums = (ad?.data || [])
                .filter((al: any) => {
                  const key = String(al?.title || "").toLowerCase();
                  if (!key || seenAlb.has(key)) return false;
                  seenAlb.add(key);
                  return true;
                })
                .map((al: any) => ({
                  name: al.title,
                  playcount: Number(al.fans || 0),
                  coverUrl: al.cover_big || al.cover_medium || "",
                }));
              if (ad?.data?.[0]?.record_type) {
                tags = Array.from(new Set((ad.data as any[]).slice(0, 4).map((x) => x.record_type).filter(Boolean)));
              }
            }

            if (relRes?.ok) {
              const rd: any = await relRes.json();
              similarArtists = (rd?.data || []).map((sa: any) => ({
                name: sa.name,
                photoUrl: sa.picture_medium || sa.picture || "",
              }));
            }
          }
        }
      } catch (err) {
        console.warn("[Artist Profile] Deezer error:", err);
      }

      // Step B: Genius API real artist biography + fallback photo
      if (geniusAccessToken) {
        try {
          const gSearch = await fetch(
            `https://api.genius.com/search?q=${encodeURIComponent(artistName)}`,
            { headers: { Authorization: `Bearer ${geniusAccessToken}` } }
          );
          if (gSearch.ok) {
            const gData: any = await gSearch.json();
            const hit =
              (gData?.response?.hits || []).find(
                (h: any) => h?.result?.primary_artist?.name?.toLowerCase() === artistName.toLowerCase()
              ) || gData?.response?.hits?.[0];
            const gArtistId = hit?.result?.primary_artist?.id;
            if (!photoUrl && hit?.result?.primary_artist?.image_url) {
              photoUrl = hit.result.primary_artist.image_url;
            }
            if (gArtistId) {
              const gArtistRes = await fetch(
                `https://api.genius.com/artists/${gArtistId}?text_format=plain`,
                { headers: { Authorization: `Bearer ${geniusAccessToken}` } }
              );
              if (gArtistRes.ok) {
                const ga: any = await gArtistRes.json();
                const desc = ga?.response?.artist?.description?.plain;
                if (desc && desc.trim() && desc.trim() !== "?") {
                  bio = desc.trim();
                }
                if (!photoUrl && ga?.response?.artist?.image_url) {
                  photoUrl = ga.response.artist.image_url;
                }
              }
            }
          }
        } catch (err) {
          console.warn("[Artist Profile] Genius bio error:", err);
        }
      }

      // Step C: iTunes fallback if still missing photo, albums, or top tracks
      if (!photoUrl || topAlbums.length === 0 || topTracks.length === 0) {
        try {
          const [itAlbRes, itSongRes] = await Promise.all([
            !photoUrl || topAlbums.length === 0
              ? fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&entity=album&limit=6`).catch(() => null)
              : Promise.resolve(null),
            topTracks.length === 0
              ? fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&entity=song&limit=8`).catch(() => null)
              : Promise.resolve(null),
          ]);
          if (itAlbRes?.ok) {
            const itData: any = await itAlbRes.json();
            if (!photoUrl && itData?.results?.[0]?.artworkUrl100) {
              photoUrl = String(itData.results[0].artworkUrl100).replace("100x100bb", "600x600bb");
            }
            if (topAlbums.length === 0) {
              topAlbums = (itData?.results || []).map((r: any) => ({
                name: r.collectionName,
                playcount: 0,
                coverUrl: String(r.artworkUrl100 || "").replace("100x100bb", "400x400bb"),
              }));
            }
          }
          if (itSongRes?.ok) {
            const songData: any = await itSongRes.json();
            const seenSongs = new Set<string>();
            const artistLower = artistName.toLowerCase();
            topTracks = (songData?.results || [])
              .filter((r: any) => {
                const trackArtist = String(r.artistName || "").toLowerCase();
                if (!trackArtist.includes(artistLower) && !artistLower.includes(trackArtist)) return false;
                const key = String(r.trackName || "").toLowerCase().trim();
                if (!key || seenSongs.has(key)) return false;
                seenSongs.add(key);
                return true;
              })
              .slice(0, 8)
              .map((r: any) => ({
                title: r.trackName,
                playcount: 0,
                listeners: 0,
                coverUrl: String(r.artworkUrl100 || "").replace("100x100bb", "200x200bb"),
                duration: Math.round(Number(r.trackTimeMillis || 0) / 1000),
              }));
          }
        } catch { /* ignore */ }
      }

      baseData = {
        name: rawName,
        canonicalName: artistName,
        bio,
        photoUrl,
        listeners,
        playcount,
        tags,
        topTracks,
        topAlbums,
        similarArtists,
        source: listeners > 0 ? "deezer+genius" : bio ? "genius" : "itunes",
      };
      serverDb.setCache(cacheKey, baseData);
    }

    const followerCount = socialDb.getArtistFollowerCount(rawName);
    const isFollowing = userId ? socialDb.isFollowingArtist(userId, rawName) : false;

    return res.json({
      ...baseData,
      followerCount,
      isFollowing,
    });
  });

  // ── 3. POST /api/artist/follow (Persistent SQLite Follow/Unfollow) ───────
  app.post("/api/artist/follow", authenticateToken, (req: any, res: Response) => {
    try {
      const artistName = String(req.body?.artistName || "").trim();
      if (!artistName) return res.status(400).json({ error: "artistName is required" });
      const result = socialDb.toggleFollowArtist(req.user.id, artistName);
      const followedArtists = socialDb.listFollowedArtists(req.user.id);
      userDb.update(req.user.id, { followedArtists });
      return res.json({ ...result, followedArtists });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || "Failed to update follow status" });
    }
  });

  app.get("/api/artist/following", authenticateToken, (req: any, res: Response) => {
    return res.json({ followedArtists: socialDb.listFollowedArtists(req.user.id) });
  });

  // ── 4. GET /api/tracks/credits (Real Genius API Metadata) ─────────────────
  app.get("/api/tracks/credits", async (req, res) => {
    const title = String(req.query.title || "").trim();
    const artist = String(req.query.artist || "").trim();
    if (!title && !artist) return res.status(400).json({ error: "title or artist required" });

    const cleanArtist = cleanArtistQuery(artist);
    const cacheKey = `credits_v2_${title.toLowerCase()}_${cleanArtist.toLowerCase()}`;
    const userId = getOptionalUserId(req);
    let baseData = serverDb.getCache(cacheKey);

    if (!baseData) {
      const credits: Array<{ name: string; role: string; imageUrl?: string; category: string }> = [];
      let album: { name: string; coverUrl?: string; releaseDate?: string } | null = null;
      let geniusUrl: string | null = null;
      let found = false;

      if (geniusAccessToken && title) {
        try {
          const searchUrl = `https://api.genius.com/search?q=${encodeURIComponent(`${title} ${cleanArtist}`)}`;
          const sRes = await fetch(searchUrl, {
            headers: { Authorization: `Bearer ${geniusAccessToken}` },
          });
          if (sRes.ok) {
            const sData: any = await sRes.json();
            const hits = sData?.response?.hits || [];
            const match =
              hits.find(
                (h: any) =>
                  h?.result?.title?.toLowerCase().includes(title.toLowerCase()) ||
                  (cleanArtist && h?.result?.primary_artist?.name?.toLowerCase().includes(cleanArtist.toLowerCase()))
              ) || hits[0];

            const songId = match?.result?.id;
            if (songId) {
              const dRes = await fetch(`https://api.genius.com/songs/${songId}`, {
                headers: { Authorization: `Bearer ${geniusAccessToken}` },
              });
              if (dRes.ok) {
                const dData: any = await dRes.json();
                const song = dData?.response?.song;
                if (song) {
                  found = true;
                  geniusUrl = song.url || null;
                  if (song.album?.name) {
                    album = {
                      name: song.album.name,
                      coverUrl: song.album.cover_art_url || song.song_art_image_url || undefined,
                      releaseDate: song.release_date_for_display || undefined,
                    };
                  }

                  const seen = new Set<string>();
                  const addPerson = (name: string, role: string, category: string, imageUrl?: string) => {
                    const key = `${name.toLowerCase()}::${category}`;
                    if (!name || seen.has(key)) return;
                    seen.add(key);
                    credits.push({ name, role, category, imageUrl });
                  };

                  if (song.primary_artist?.name) {
                    addPerson(song.primary_artist.name, "Main Artist", "main", song.primary_artist.image_url);
                  }
                  for (const fa of song.featured_artists || []) {
                    addPerson(fa.name, "Featured Artist", "featured", fa.image_url);
                  }
                  for (const p of song.producer_artists || []) {
                    addPerson(p.name, "Producer", "producer", p.image_url);
                  }
                  for (const w of song.writer_artists || []) {
                    addPerson(w.name, "Lyricist • Songwriter", "writer", w.image_url);
                  }
                }
              }
            }
          }
        } catch (err) {
          console.warn("[Credits] Genius API error:", err);
        }
      }

      if (credits.length === 0 && cleanArtist) {
        credits.push({ name: cleanArtist, role: "Main Artist", category: "main" });
      }

      baseData = { found, credits, album, geniusUrl, source: found ? "genius" : "track" };
      serverDb.setCache(cacheKey, baseData);
    }

    const enrichedCredits = (baseData.credits || []).map((c: any) => ({
      ...c,
      followerCount: socialDb.getArtistFollowerCount(c.name),
      isFollowing: userId ? socialDb.isFollowingArtist(userId, c.name) : false,
    }));

    return res.json({
      ...baseData,
      credits: enrichedCredits,
    });
  });
}
