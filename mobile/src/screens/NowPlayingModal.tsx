import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { usePlayer } from '../context/PlayerContext';
import { colors, gradients, radius } from '../theme/colors';

function fmt(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const NowPlayingModal: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    positionSec,
    durationSec,
    shuffle,
    repeat,
    lyrics,
    plainLyrics,
    playbackError,
    togglePlayPause,
    seekTo,
    playNext,
    playPrev,
    toggleShuffle,
    toggleRepeat,
    toggleFavorite,
    isFavorite,
  } = usePlayer();
  const [showLyrics, setShowLyrics] = useState(false);

  if (!currentTrack) return null;
  const pct = durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0;
  const liked = isFavorite(currentTrack.id);

  let activeLyricIdx = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (positionSec >= lyrics[i].time) activeLyricIdx = i;
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <LinearGradient colors={[...gradients.heroBg]} style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
            <Ionicons name="chevron-down" size={26} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.topTitle}>Now Playing</Text>
          <TouchableOpacity onPress={() => setShowLyrics((v) => !v)} style={[styles.iconBtn, showLyrics && styles.iconBtnActive]}>
            <Ionicons name="text" size={20} color={showLyrics ? colors.pinkSoft : '#fff'} />
          </TouchableOpacity>
        </View>

        {showLyrics ? (
          <ScrollView contentContainerStyle={styles.lyricsWrap}>
            {lyrics.length > 0 ? (
              lyrics.map((line, i) => (
                <Text key={i} style={[styles.lyricLine, i === activeLyricIdx && styles.lyricLineActive]}>
                  {line.text}
                </Text>
              ))
            ) : plainLyrics ? (
              <Text style={styles.plainLyrics}>{plainLyrics}</Text>
            ) : (
              <Text style={styles.noLyrics}>No lyrics available for this song.</Text>
            )}
          </ScrollView>
        ) : (
          <View style={styles.artWrap}>
            {currentTrack.coverUrl ? (
              <Image source={{ uri: currentTrack.coverUrl }} style={styles.art} />
            ) : (
              <View style={[styles.art, styles.artFallback]}>
                <Ionicons name="musical-notes" size={64} color={colors.pinkSoft} />
              </View>
            )}
          </View>
        )}

        <View style={styles.bottom}>
          <View style={styles.metaRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>{currentTrack.title}</Text>
              <Text style={styles.artist} numberOfLines={1}>{currentTrack.artist}</Text>
            </View>
            <TouchableOpacity onPress={() => toggleFavorite(currentTrack.id)}>
              <Ionicons name={liked ? 'heart' : 'heart-outline'} size={26} color={liked ? colors.pink : colors.textMuted} />
            </TouchableOpacity>
          </View>

          {playbackError && <Text style={styles.err}>{playbackError}</Text>}

          <TouchableOpacity
            activeOpacity={0.9}
            style={styles.seekBar}
            onPress={(e) => {
              if (durationSec > 0) {
                const x = e.nativeEvent.locationX;
                seekTo(Math.max(0, Math.min(durationSec, (x / 320) * durationSec)));
              }
            }}
          >
            <View style={[styles.seekFill, { width: `${pct}%` }]} />
          </TouchableOpacity>
          <View style={styles.timeRow}>
            <Text style={styles.timeText}>{fmt(positionSec)}</Text>
            <Text style={styles.timeText}>{fmt(durationSec)}</Text>
          </View>

          <View style={styles.controls}>
            <TouchableOpacity onPress={toggleShuffle}>
              <Ionicons name="shuffle" size={22} color={shuffle ? colors.pink : colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={playPrev}>
              <Ionicons name="play-skip-back" size={32} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={togglePlayPause}>
              <LinearGradient colors={[...gradients.neon]} style={styles.playBtn}>
                {isBuffering ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Ionicons name={isPlaying ? 'pause' : 'play'} size={30} color="#fff" style={!isPlaying ? { marginLeft: 3 } : undefined} />
                )}
              </LinearGradient>
            </TouchableOpacity>
            <TouchableOpacity onPress={playNext}>
              <Ionicons name="play-skip-forward" size={32} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleRepeat}>
              <Ionicons name="repeat" size={22} color={repeat ? colors.pink : colors.textMuted} />
            </TouchableOpacity>
          </View>
        </View>
      </LinearGradient>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 48, paddingBottom: 34, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topTitle: { color: colors.textMuted, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  iconBtn: { padding: 8, borderRadius: 12 },
  iconBtnActive: { backgroundColor: 'rgba(236,72,153,0.18)' },
  artWrap: { alignItems: 'center', justifyContent: 'center', flex: 1 },
  art: { width: 290, height: 290, borderRadius: 28, backgroundColor: colors.bgCard },
  artFallback: { alignItems: 'center', justifyContent: 'center' },
  lyricsWrap: { paddingVertical: 20, gap: 12 },
  lyricLine: { color: colors.textDim, fontSize: 17, textAlign: 'center', fontWeight: '600' },
  lyricLineActive: { color: '#fff', fontSize: 21, fontWeight: '800' },
  plainLyrics: { color: colors.textMuted, fontSize: 15, lineHeight: 24, textAlign: 'center' },
  noLyrics: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 40 },
  bottom: { gap: 12 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: '#fff', fontSize: 22, fontWeight: '800' },
  artist: { color: colors.textMuted, fontSize: 15, marginTop: 2 },
  err: { color: colors.danger, fontSize: 12 },
  seekBar: { height: 6, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 99, overflow: 'hidden', marginTop: 6 },
  seekFill: { height: '100%', backgroundColor: colors.pink, borderRadius: 99 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { color: colors.textDim, fontSize: 11 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingHorizontal: 10 },
  playBtn: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
});
