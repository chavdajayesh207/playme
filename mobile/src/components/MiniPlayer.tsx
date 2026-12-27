import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePlayer } from '../context/PlayerContext';
import { colors, radius } from '../theme/colors';

export const MiniPlayer: React.FC<{ onExpand: () => void }> = ({ onExpand }) => {
  const { currentTrack, isPlaying, isBuffering, togglePlayPause, playNext, positionSec, durationSec } = usePlayer();
  if (!currentTrack) return null;

  const pct = durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0;

  return (
    <TouchableOpacity activeOpacity={0.92} onPress={onExpand} style={styles.wrap}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${pct}%` }]} />
      </View>
      <View style={styles.row}>
        {currentTrack.coverUrl ? (
          <Image source={{ uri: currentTrack.coverUrl }} style={styles.cover} />
        ) : (
          <View style={[styles.cover, styles.coverFallback]}>
            <Ionicons name="musical-notes" size={18} color={colors.pinkSoft} />
          </View>
        )}
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={1}>{currentTrack.title}</Text>
          <Text style={styles.artist} numberOfLines={1}>{currentTrack.artist}</Text>
        </View>
        <TouchableOpacity onPress={togglePlayPause} style={styles.btn} hitSlop={8}>
          {isBuffering ? (
            <ActivityIndicator size="small" color={colors.pink} />
          ) : (
            <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color="#fff" />
          )}
        </TouchableOpacity>
        <TouchableOpacity onPress={playNext} style={styles.btn} hitSlop={8}>
          <Ionicons name="play-skip-forward" size={20} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 10,
    marginBottom: 6,
    backgroundColor: 'rgba(18, 22, 38, 0.96)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  progressTrack: {
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.pink,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 10,
  },
  cover: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.bgCard,
  },
  coverFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
  },
  title: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  artist: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
  btn: {
    padding: 6,
  },
});
