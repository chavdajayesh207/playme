import type { Track } from '../types';

const memoryResolved = new Map<string, { youtubeId: string; url: string; duration: number }>();

export async function resolvePlayableTrack(track: Track): Promise<Track> {
  if (track.youtubeId || !(track as any).needsYoutubeResolve) {
    return track;
  }

  const key = `${track.title.toLowerCase()}::${(track.artist || '').toLowerCase()}`;
  const cached = memoryResolved.get(key);
  if (cached) {
    return {
      ...track,
      youtubeId: cached.youtubeId,
      url: cached.url,
      duration: track.duration || cached.duration,
      isYoutube: true,
    };
  }

  const res = await fetch(
    `/api/discover/resolve-track?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist || '')}`
  );
  if (!res.ok) {
    throw new Error('Could not find a playable stream for this song.');
  }
  const data = await res.json();
  if (!data?.youtubeId) {
    throw new Error('Stream unavailable.');
  }
  memoryResolved.set(key, {
    youtubeId: data.youtubeId,
    url: data.url,
    duration: Number(data.duration) || track.duration || 180,
  });
  return {
    ...track,
    youtubeId: data.youtubeId,
    url: data.url,
    duration: track.duration || data.duration || 180,
    isYoutube: true,
  };
}
