import React, { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../lib/api';
import { usePlayer } from '../context/PlayerContext';
import { useAuth } from '../context/AuthContext';
import { colors, radius } from '../theme/colors';
import type { HomeSection, Track } from '../lib/types';

export const HomeScreen: React.FC = () => {
  const { user } = useAuth();
  const { playTrack, currentTrack, isPlaying } = usePlayer();
  const [sections, setSections] = useState<Array<{ key: string; section: HomeSection }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHome = useCallback(async () => {
    setError(null);
    try {
      const data = await apiRequest<Record<string, any>>('/api/home');
      const parsed: Array<{ key: string; section: HomeSection }> = [];
      for (const [key, value] of Object.entries(data)) {
        if (value && typeof value === 'object' && Array.isArray((value as any).tracks) && (value as any).tracks.length > 0) {
          parsed.push({ key, section: value as HomeSection });
        }
      }
      setSections(parsed);
    } catch (e: any) {
      setError(e.message || 'Could not reach PlayMe server');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Welcome back</Text>
          <Text style={styles.userName}>{user?.displayName || 'PlayMe'}</Text>
        </View>
        <View style={styles.badge}>
          <Ionicons name="musical-notes" size={16} color={colors.pinkSoft} />
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.pink} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 120, gap: 22 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadHome(); }} tintColor={colors.pink} />}
        >
          {error && <Text style={styles.errorText}>{error}</Text>}

          {sections.length === 0 && !error && (
            <View style={styles.emptyBox}>
              <Ionicons name="radio-outline" size={34} color={colors.pinkSoft} />
              <Text style={styles.emptyTitle}>No cached tracks yet</Text>
              <Text style={styles.emptySub}>Pull down to refresh or search YouTube Music in Discover.</Text>
            </View>
          )}

          {sections.map(({ key, section }) => (
            <View key={key} style={{ gap: 10 }}>
              <Text style={styles.sectionTitle}>
                {section.emoji ? `${section.emoji} ` : ''}{section.title}
              </Text>
              <FlatList
                data={section.tracks.slice(0, 15)}
                horizontal
                showsHorizontalScrollIndicator={false}
                keyExtractor={(item: Track, idx) => `${key}-${item.id}-${idx}`}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
                renderItem={({ item }: { item: Track }) => {
                  const active = currentTrack?.id === item.id;
                  return (
                    <TouchableOpacity
                      style={[styles.trackCard, active && styles.trackCardActive]}
                      onPress={() => playTrack(item, section.tracks)}
                      activeOpacity={0.85}
                    >
                      {item.coverUrl ? (
                        <Image source={{ uri: item.coverUrl }} style={styles.cover} />
                      ) : (
                        <View style={[styles.cover, styles.coverFallback]}>
                          <Ionicons name="musical-note" size={26} color={colors.textDim} />
                        </View>
                      )}
                      {active && (
                        <View style={styles.playingPill}>
                          <Ionicons name={isPlaying ? 'volume-high' : 'pause'} size={12} color="#fff" />
                        </View>
                      )}
                      <Text style={styles.trackTitle} numberOfLines={1}>{item.title}</Text>
                      <Text style={styles.trackArtist} numberOfLines={1}>{item.artist}</Text>
                    </TouchableOpacity>
                  );
                }}
              />
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  greeting: { color: colors.textMuted, fontSize: 12 },
  userName: { color: '#fff', fontSize: 22, fontWeight: '800' },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(236,72,153,0.16)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { color: '#fff', fontSize: 17, fontWeight: '700', paddingHorizontal: 16 },
  trackCard: {
    width: 142,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 8,
  },
  trackCardActive: { borderColor: colors.pink },
  cover: { width: '100%', height: 124, borderRadius: 12, backgroundColor: colors.bgCard },
  coverFallback: { alignItems: 'center', justifyContent: 'center' },
  playingPill: {
    position: 'absolute',
    top: 14,
    right: 14,
    backgroundColor: colors.pink,
    borderRadius: 99,
    padding: 5,
  },
  trackTitle: { color: '#fff', fontSize: 13, fontWeight: '700', marginTop: 8 },
  trackArtist: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  errorText: { color: colors.danger, marginHorizontal: 16, fontSize: 12 },
  emptyBox: { alignItems: 'center', padding: 36, gap: 8 },
  emptyTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  emptySub: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
});
