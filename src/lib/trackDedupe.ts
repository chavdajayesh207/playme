/**
 * Shared song title normalization & duplicate-detection helpers.
 * Prevents the same song (including remixes, club mixes, lyrical/8K/4K uploads,
 * movie-prefixed YouTube titles, and vowel spelling variants like "O Maahi" vs "O Mahi")
 * from appearing multiple times in Related Tracks, Discover shelves, or playback queues.
 */

const LABEL_CHANNEL_RE =
  /\b(t-?\s*series|sony\s*music|yrf|yash\s*raj|zee\s*music|saregama|tips\s*(official|music)?|universal\s*music|warner\s*music|atlantic\s*records?|republic\s*records?|columbia\s*records?|speed\s*records?|white\s*hill|desi\s*melodies|shemaroo|think\s*music|aditya\s*music|lahari\s*music|svf|sun\s*tv|junglee\s*music|dharma\s*productions?|eros\s*now|vevo|youtube\s*music|various\s*artists?|times\s*music|rajshri|panorama\s*music|geet\s*mp3|jass\s*records|coke\s*studio|vyrloriginals|vyrl|ishtar\s*music|red\s*chillies|tseries)\b/i;

const BRACKET_NOISE_RE =
  /[\[\(][^\]\)]*(official|video|audio|lyric|lyrical|full\s*song|full\s*video|music\s*video|hd|4k|8k|uhd|hq|dolby|atmos|remix|club\s*mix|dj|mix|slowed|reverb|lofi|lo-?\s*fi|8d|bass\s*boost|mashup|cover|unplugged|reprise|acoustic|instrumental|karaoke|version|edit|extended|status|whatsapp|shorts|reel|teaser|trailer|promo|from\s+["']?[^\]\)]+["']?|feat\.?|ft\.?|live)[^\]\)]*[\]\)]/gi;

const INLINE_NOISE_RE =
  /\b(official\s+(music\s+)?(video|audio|remix|lyric(al)?\s*video|track|visualizer)|music\s+video|video\s+song|audio\s+song|full\s+(video\s+)?(song|audio|track)|lyrical\s*(video|song)?|with\s+lyrics|song\s+with\s+lyrics|lyrics|club\s*mix|official\s*remix|remix|reprise|unplugged|acoustic|instrumental|karaoke|mashup|lo-?\s*fi|slowed(\s*\+?\s*reverb)?|reverb|8d(\s*audio)?|bass\s*boosted|dj\s*mix|extended(\s*mix)?|radio\s*edit|whatsapp\s*status|status\s*video|short\s*video|promotional\s*(video|song)?|promo|teaser|trailer|hd\s*video|4k\s*video|8k\s*video|uhd|8k|4k|hd|hq|dolby(\s*atmos)?|female\s*version|male\s*version|sad\s*version|happy\s*version|cover(\s*song)?|live\s*performance|drop\s*\d+)\b/gi;

const STOP_SEGMENTS_RE =
  /^(official|full|song|video|audio|lyrical|lyrics|hd|4k|8k|remix|new\s*song|latest\s*song|hindi\s*song|punjabi\s*song|bollywood|superhit|hit\s*song|music|t-?\s*series|yrf|sony\s*music.*)$/i;

export function isLabelChannel(name?: string | null): boolean {
  const clean = String(name || "").trim();
  if (!clean) return true;
  if (LABEL_CHANNEL_RE.test(clean)) return true;
  return /^(music|lyrics?|beats?|songs?|audio|video|records?|entertainment|official|india|studios?)$/i.test(clean);
}

export function cleanArtistName(name?: string | null): string {
  return String(name || "")
    .replace(/\s*-\s*topic$/i, "")
    .replace(/\s*vevo$/i, "")
    .replace(/\s*\(.*?\)/g, "")
    .replace(/\s*\[.*?\]/g, "")
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0]
    .trim();
}

/**
 * Normalizes English/Hindi-transliterated spelling variations so
 * "O Maahi", "O Mahi", "O MAAHI", "Khairiyat", "Kheriyat" collapse cleanly.
 */
export function normalizeSongText(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((tok) =>
      tok
        .replace(/aa+/g, "a")
        .replace(/ee+/g, "i")
        .replace(/ii+/g, "i")
        .replace(/oo+/g, "u")
        .replace(/uu+/g, "u")
        .replace(/ai/g, "e")
        .replace(/ae/g, "e")
        .replace(/([b-df-hj-np-tv-z])\1+/g, "$1")
    )
    .join(" ");
}

function stripNoiseTags(raw: string): string {
  return String(raw || "")
    .replace(BRACKET_NOISE_RE, " ")
    .replace(/\bfrom\s+["'][^"']+["']/gi, " ")
    .replace(INLINE_NOISE_RE, " ")
    .replace(/\s*[:\-–—|•]+\s*$/g, "")
    .replace(/^\s*[:\-–—|•]+\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Extracts the core song title from noisy YouTube uploads like:
 * - "Dunki Drop 5: O Maahi | Shah Rukh Khan | Arijit Singh" -> "O Maahi"
 * - "Dunki: O Maahi Club Mix | Shah Rukh Khan" -> "O Maahi"
 * - "Arijit Singh: O Maahi | Dunki" -> "O Maahi"
 * - "O Maahi (Official Remix)" -> "O Maahi"
 * - "O Maahi 8K Full Song" -> "O Maahi"
 * - "The Weeknd - Blinding Lights (Official Video)" -> "Blinding Lights"
 */
export function extractCoreSongTitle(rawTitle: string, knownArtist?: string): string {
  if (!rawTitle) return "";
  const cleaned = String(rawTitle)
    .replace(BRACKET_NOISE_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Split by pipe / bullets first (most reliable separator on music uploads)
  const pipeParts = cleaned
    .split(/\s*[|•]\s*/)
    .map((p) => stripNoiseTags(p))
    .filter((p) => p.length > 0 && !STOP_SEGMENTS_RE.test(p));

  let candidate = pipeParts[0] || stripNoiseTags(cleaned);

  // Strip leading "Movie Drop 5:" / "Artist:" / "Movie:" prefixes when a real title follows
  if (candidate.includes(":")) {
    const colonParts = candidate
      .split(":")
      .map((p) => stripNoiseTags(p))
      .filter((p) => p.length > 0 && !STOP_SEGMENTS_RE.test(p));
    if (colonParts.length >= 2) {
      const left = colonParts[0];
      const right = colonParts[1];
      const normLeft = normalizeSongText(left);
      const normArtist = normalizeSongText(cleanArtistName(knownArtist));
      const leftLooksLikePrefix =
        /\bdrop\s*\d*\b/i.test(candidate.split(":")[0]) ||
        (normArtist.length >= 3 && (normLeft === normArtist || normLeft.includes(normArtist))) ||
        isLabelChannel(left) ||
        left.split(/\s+/).length <= 3;
      if (leftLooksLikePrefix && right.length >= 2) {
        candidate = right;
      } else {
        candidate = left;
      }
    }
  }

  // Handle "Artist - Song" vs "Song - Movie"
  if (/\s+[-–—]\s+/.test(candidate)) {
    const dashParts = candidate
      .split(/\s+[-–—]\s+/)
      .map((p) => stripNoiseTags(p))
      .filter((p) => p.length > 0 && !STOP_SEGMENTS_RE.test(p));
    if (dashParts.length >= 2) {
      const normLeft = normalizeSongText(dashParts[0]);
      const normArtist = normalizeSongText(cleanArtistName(knownArtist));
      if (normArtist.length >= 3 && (normLeft === normArtist || normLeft.includes(normArtist))) {
        candidate = dashParts[1];
      } else {
        candidate = dashParts[0];
      }
    }
  }

  // Final noise cleanup
  candidate = stripNoiseTags(candidate)
    .replace(/\b(feat\.?|ft\.?)\s+.+$/i, "")
    .replace(/["'“”‘’]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return candidate || stripNoiseTags(rawTitle);
}

/**
 * Compact normalized key for exact/dedupe Set membership.
 * Collapses spaces & vowel variants ("O Maahi" -> "omahi", "O Mahi" -> "omahi").
 */
export function getSongDedupeKey(rawTitle: string, knownArtist?: string): string {
  const core = extractCoreSongTitle(rawTitle, knownArtist);
  return normalizeSongText(core).replace(/\s+/g, "");
}

function getTokens(str: string): string[] {
  const norm = normalizeSongText(str);
  return norm ? norm.split(" ").filter(Boolean) : [];
}

function containsTokenSequence(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let matched = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

const GENERIC_TOKENS = new Set([
  "the", "a", "an", "in", "on", "of", "to", "for", "and", "by", "ft", "feat",
  "song", "songs", "music", "video", "audio", "official", "full", "new",
  "latest", "hit", "hits", "best", "mix", "remix", "track", "hd", "4k", "8k",
]);

/**
 * Returns true if two track titles represent the same underlying song
 * (e.g. original vs remix vs club mix vs 8K upload vs spelling variant).
 */
export function isSameSongTitle(
  titleA: string,
  titleB: string,
  artistA?: string,
  artistB?: string
): boolean {
  const coreA = extractCoreSongTitle(titleA, artistA);
  const coreB = extractCoreSongTitle(titleB, artistB);

  const keyA = normalizeSongText(coreA).replace(/\s+/g, "");
  const keyB = normalizeSongText(coreB).replace(/\s+/g, "");
  if (keyA.length >= 3 && keyA === keyB) return true;

  const coreTokensA = getTokens(coreA);
  const coreTokensB = getTokens(coreB);
  const fullTokensA = getTokens(stripNoiseTags(titleA));
  const fullTokensB = getTokens(stripNoiseTags(titleB));

  // Contiguous phrase match: e.g. ["o","mahi"] inside "Dunki Drop 5 O Maahi Shah Rukh Khan"
  if (coreTokensA.length >= 2 && containsTokenSequence(fullTokensB, coreTokensA)) return true;
  if (coreTokensB.length >= 2 && containsTokenSequence(fullTokensA, coreTokensB)) return true;

  // Distinctive single-word song titles (e.g. "Kesariya", "Chaleya", "Heeriye", "Satranga")
  if (
    coreTokensA.length === 1 &&
    coreTokensA[0].length >= 5 &&
    !GENERIC_TOKENS.has(coreTokensA[0]) &&
    fullTokensB.includes(coreTokensA[0])
  ) {
    return true;
  }
  if (
    coreTokensB.length === 1 &&
    coreTokensB[0].length >= 5 &&
    !GENERIC_TOKENS.has(coreTokensB[0]) &&
    fullTokensA.includes(coreTokensB[0])
  ) {
    return true;
  }

  // Significant token overlap between core titles
  const sigA = Array.from(new Set(coreTokensA.filter((t) => !GENERIC_TOKENS.has(t))));
  const sigB = Array.from(new Set(coreTokensB.filter((t) => !GENERIC_TOKENS.has(t))));
  if (sigA.length >= 2 && sigB.length >= 2) {
    const setB = new Set(sigB);
    let overlap = 0;
    for (const t of sigA) {
      if (setB.has(t)) overlap++;
    }
    const union = sigA.length + sigB.length - overlap;
    const minLen = Math.min(sigA.length, sigB.length);
    if (union > 0 && overlap / union >= 0.72) return true;
    if (minLen >= 2 && overlap === minLen && minLen / Math.max(sigA.length, sigB.length) >= 0.6) {
      return true;
    }
  }

  return false;
}

/**
 * Deduplicates a list of tracks by videoId/id AND by normalized core song title,
 * optionally excluding one or more seed/currently-playing tracks.
 */
export function dedupeTracks<
  T extends { id?: string; youtubeId?: string; title?: string; artist?: string }
>(
  tracks: T[],
  excludeTracks: Array<{ id?: string; youtubeId?: string; title?: string; artist?: string }> = []
): T[] {
  const seenIds = new Set<string>();
  const accepted: Array<{ title: string; artist?: string }> = [];

  for (const ex of excludeTracks) {
    if (ex.id) seenIds.add(String(ex.id));
    if (ex.youtubeId) seenIds.add(String(ex.youtubeId));
    if (ex.title) accepted.push({ title: String(ex.title), artist: ex.artist });
  }

  const out: T[] = [];
  for (const t of tracks) {
    const title = String(t?.title || "").trim();
    if (!title) continue;
    const idKey = t?.youtubeId ? String(t.youtubeId) : t?.id ? String(t.id) : "";
    if (idKey && seenIds.has(idKey)) continue;
    if (t?.id && seenIds.has(String(t.id))) continue;

    const dup = accepted.some((prev) =>
      isSameSongTitle(title, prev.title, t.artist, prev.artist)
    );
    if (dup) continue;

    if (idKey) seenIds.add(idKey);
    if (t?.id) seenIds.add(String(t.id));
    accepted.push({ title, artist: t.artist });
    out.push(t);
  }
  return out;
}

/**
 * Best-effort extraction of the real performing artist from a noisy YouTube title
 * when the uploader channel is a record label (e.g. "T-Series", "YRF", "Sony Music").
 */
export function extractArtistHintFromTitle(rawTitle: string): string {
  const segments = String(rawTitle || "")
    .split(/\s*[|•]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments.slice(1)) {
    const low = seg.toLowerCase();
    if (
      /full\s*song|official|video|audio|lyrical|lyrics|4k|8k|hd|remix|club\s*mix|dunki|jawan|pathaan|animal/i.test(
        low
      )
    ) {
      continue;
    }
    if (isLabelChannel(seg)) continue;
    if (/^[a-zA-Z\s.,&']{3,40}$/.test(seg)) {
      return cleanArtistName(seg);
    }
  }
  return "";
}
