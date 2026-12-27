import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePlayer } from '../context/PlayerContext';
import { colors, gradients, radius } from '../theme/colors';

export const LibraryScreen: React.FC = () => {
  const { favorites, playlists, createPlaylist, deletePlaylist } = usePlayer();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  const handleCreate = () => {
    if (!name.trim()) return;
    createPlaylist(name, desc);
    setName('');
    setDesc('');
    setShowCreate(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.heading}>Library</Text>
        <TouchableOpacity onPress={() => setShowCreate(true)} style={styles.addBtn}>
          <Ionicons name="add" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      <View style={styles.favCard}>
        <LinearGradient colors={[...gradients.neon]} style={styles.favIcon}>
          <Ionicons name="heart" size={22} color="#fff" />
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Liked Songs</Text>
          <Text style={styles.cardSub}>{favorites.length} synced across web, desktop & mobile</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Your Playlists ({playlists.length})</Text>

      <FlatList
        data={playlists}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120, gap: 10 }}
        ListEmptyComponent={
          <Text style={styles.empty}>No playlists yet. Tap + to create one.</Text>
        }
        renderItem={({ item }) => (
          <View style={styles.plCard}>
            <View style={styles.plIcon}>
              <Ionicons name="list" size={20} color={colors.purpleSoft} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.cardSub}>{item.trackIds.length} songs{item.description ? ` · ${item.description}` : ''}</Text>
            </View>
            <TouchableOpacity onPress={() => deletePlaylist(item.id)} hitSlop={8}>
              <Ionicons name="trash-outline" size={18} color={colors.textDim} />
            </TouchableOpacity>
          </View>
        )}
      />

      <Modal visible={showCreate} transparent animationType="fade" onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>New Playlist</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Playlist name"
              placeholderTextColor={colors.textDim}
              style={styles.input}
            />
            <TextInput
              value={desc}
              onChangeText={setDesc}
              placeholder="Description (optional)"
              placeholderTextColor={colors.textDim}
              style={styles.input}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setShowCreate(false)}><Text style={{ color: colors.textMuted }}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity onPress={handleCreate} style={styles.saveBtn}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Create</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 },
  heading: { color: '#fff', fontSize: 24, fontWeight: '800' },
  addBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.pink, alignItems: 'center', justifyContent: 'center' },
  favCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(236,72,153,0.1)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  favIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', paddingHorizontal: 16, marginTop: 22, marginBottom: 10 },
  plCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  plIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(147,51,234,0.2)', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },
  cardSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  empty: { color: colors.textDim, textAlign: 'center', marginTop: 28, fontSize: 13 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: colors.bgElevated, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.borderStrong, padding: 20, gap: 12 },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
  input: { backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, color: '#fff', fontSize: 14 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16, alignItems: 'center', marginTop: 6 },
  saveBtn: { backgroundColor: colors.pink, borderRadius: radius.md, paddingHorizontal: 18, paddingVertical: 10 },
});
