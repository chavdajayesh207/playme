import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../lib/api';
import { usePlayer } from '../context/PlayerContext';
import { colors, radius } from '../theme/colors';
import type { Track } from '../lib/types';

const MOOD_CHIPS = ['Trending Hindi', 'Lo-fi Chill', 'Party Beats', 'Indie Pop', 'Workout Hits'];

export const DiscoverScreen: React.FC = () => {
  const { playTrack, toggleFavorite, isFavorite, currentTrack } = usePlayer();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<Track[]>(`/api/youtube/search?q=${encodeURIComponent(clean)}&maxResults=25`);
      setResults(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e.message || 'Search failed');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Discover</Text>

      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={colors.textDim} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => runSearch(query)}
          returnKeyType="search"
          placeholder="Search songs, artists on YouTube Music..."
          placeholderTextColor={colors.textDim}
          style={styles.searchInput}
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => { setQuery(''); setResults([]); }}>
            <Ionicons name="close-circle" size={18} color={colors.textDim} />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={MOOD_CHIPS}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(m) => m}
        style={{ maxHeight: 42, marginTop: 10 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.chip} onPress={() => { setQuery(item); runSearch(item); }}>
            <Text style={styles.chipText}>{item}</Text>
          </TouchableOpacity>
        )}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.pink} />
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 10 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="compass-outline" size={38} color={colors.purpleSoft} />
              <Text style={styles.emptyText}>{error || 'Search any song or pick a mood above'}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const liked = isFavorite(item.id);
            const active = currentTrack?.id === item.id;
            return (
              <TouchableOpacity
                style={[styles.row, active && styles.rowActive]}
                onPress={() => playTrack(item, results)}
                activeOpacity={0.85}
              >
                {item.coverUrl ? (
                  <Image source={{ uri: item.coverUrl }} style={styles.cover} />
                ) : (
                  <View style={[styles.cover, styles.coverFallback]}>
                    <Ionicons name="musical-notes" size={18} color={colors.pinkSoft} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.artist} numberOfLines={1}>{item.artist}</Text>
                </View>
                <TouchableOpacity onPress={() => toggleFavorite(item.id)} hitSlop={8}>
                  <Ionicons name={liked ? 'heart' : 'heart-outline'} size={20} color={liked ? colors.pink : colors.textDim} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  heading: { color: '#fff', fontSize: 24, fontWeight: '800', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(147,51,234,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(192,132,252,0.28)',
    justifyContent: 'center',
  },
  chipText: { color: colors.purpleSoft, fontSize: 12, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', marginTop: 60, gap: 10 },
  emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowActive: { borderColor: colors.pink },
  cover: { width: 50, height: 50, borderRadius: 10, backgroundColor: colors.bgCard },
  coverFallback: { alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 14, fontWeight: '700' },
  artist: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});
