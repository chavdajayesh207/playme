import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSocial } from '../context/SocialContext';
import { useAuth } from '../context/AuthContext';
import { Avatar } from '../components/Avatar';
import { colors, gradients, radius } from '../theme/colors';
import type { Chat, SocialUser } from '../lib/types';

function timeAgo(iso?: string) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export const ChatsListScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user } = useAuth();
  const { chats, friends, discoverable, typingUsers, loading, refreshSocial, createDMChat, createGroupChat, setActiveChatId } = useSocial();
  const [query, setQuery] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [mode, setMode] = useState<'dm' | 'group'>('dm');
  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const filtered = chats.filter((c) => {
    const label = c.type === 'group' ? c.name : c.members[0]?.displayName;
    return (label || '').toLowerCase().includes(query.toLowerCase());
  });

  const candidates: SocialUser[] = [
    ...friends,
    ...discoverable.filter((d) => !friends.some((f) => f.id === d.id)),
  ];

  const openChat = (chatId: string) => {
    setActiveChatId(chatId);
    navigation.navigate('ChatThread', { chatId });
  };

  const handleCreateDM = async (uid: string) => {
    setBusy(true);
    try {
      const id = await createDMChat(uid);
      setShowNew(false);
      openChat(id);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim() || selectedIds.length === 0) return;
    setBusy(true);
    try {
      const id = await createGroupChat(groupName.trim(), selectedIds);
      setShowNew(false);
      setGroupName('');
      setSelectedIds([]);
      openChat(id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.heading}>Chats</Text>
        <TouchableOpacity onPress={() => setShowNew(true)}>
          <LinearGradient colors={[...gradients.neon]} style={styles.newBtn}>
            <Ionicons name="add" size={22} color="#fff" />
          </LinearGradient>
        </TouchableOpacity>
      </View>

      <View style={styles.searchBar}>
        <Ionicons name="search" size={16} color={colors.textDim} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search conversations..."
          placeholderTextColor={colors.textDim}
          style={styles.searchInput}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(c: Chat) => c.id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshSocial} tintColor={colors.pink} />}
        contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 120, gap: 6 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="chatbubbles-outline" size={38} color={colors.pinkSoft} />
            <Text style={styles.emptyTitle}>No conversations yet</Text>
            <Text style={styles.emptySub}>Tap + to start a direct chat or create a group</Text>
          </View>
        }
        renderItem={({ item }) => {
          const other = item.type === 'dm' ? item.members[0] : null;
          const title = item.type === 'group' ? item.name || 'Group' : other?.displayName || 'User';
          const online = item.type === 'dm' ? other?.isOnline : item.members.some((m) => m.isOnline);
          const typers = typingUsers[item.id] || [];
          const last = item.lastMessage;
          const preview =
            typers.length > 0
              ? `${typers[0].displayName} is typing...`
              : !last
              ? 'No messages yet'
              : last.type === 'music'
              ? `🎵 ${last.track?.title || 'Shared song'}`
              : last.type === 'playlist'
              ? `📀 ${last.playlist?.name || 'Playlist'}`
              : last.type === 'voice'
              ? '🎤 Voice message'
              : last.type === 'image'
              ? '📷 Photo'
              : last.type === 'video'
              ? '🎬 Video'
              : last.type === 'document'
              ? `📄 ${last.attachment?.originalName || 'Document'}`
              : last.text || '';

          return (
            <TouchableOpacity style={styles.chatRow} onPress={() => openChat(item.id)} activeOpacity={0.85}>
              <Avatar name={title} uri={other?.avatarUrl} size={48} online={online} />
              <View style={{ flex: 1 }}>
                <View style={styles.topRow}>
                  <Text style={styles.name} numberOfLines={1}>{title}</Text>
                  <Text style={styles.time}>{timeAgo(last?.createdAt)}</Text>
                </View>
                <View style={styles.bottomRow}>
                  <Text style={[styles.preview, typers.length > 0 && { color: colors.pinkSoft }]} numberOfLines={1}>
                    {last?.senderId === user?.uid && typers.length === 0 ? `You: ${preview}` : preview}
                  </Text>
                  {item.unreadCount > 0 && (
                    <View style={styles.unread}>
                      <Text style={styles.unreadText}>{item.unreadCount > 99 ? '99+' : item.unreadCount}</Text>
                    </View>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <Modal visible={showNew} transparent animationType="slide" onRequestClose={() => setShowNew(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Conversation</Text>
              <TouchableOpacity onPress={() => setShowNew(false)}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <View style={styles.segment}>
              {(['dm', 'group'] as const).map((m) => (
                <TouchableOpacity key={m} onPress={() => setMode(m)} style={[styles.segBtn, mode === m && styles.segBtnActive]}>
                  <Text style={[styles.segText, mode === m && { color: '#fff' }]}>{m === 'dm' ? 'Direct Chat' : 'New Group'}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {mode === 'group' && (
              <TextInput
                value={groupName}
                onChangeText={setGroupName}
                placeholder="Group name..."
                placeholderTextColor={colors.textDim}
                style={styles.input}
              />
            )}

            <FlatList
              data={candidates}
              keyExtractor={(u) => u.id}
              style={{ maxHeight: 280 }}
              ListEmptyComponent={<Text style={styles.emptySub}>No registered users found yet. Invite friends in Contacts.</Text>}
              renderItem={({ item }) => {
                const selected = selectedIds.includes(item.id);
                return (
                  <TouchableOpacity
                    style={[styles.userRow, selected && { borderColor: colors.pink, backgroundColor: 'rgba(236,72,153,0.12)' }]}
                    onPress={() =>
                      mode === 'dm'
                        ? handleCreateDM(item.id)
                        : setSelectedIds((prev) => (prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]))
                    }
                  >
                    <Avatar name={item.displayName} uri={item.avatarUrl} size={38} online={item.isOnline} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{item.displayName}</Text>
                      <Text style={styles.time}>@{item.username}</Text>
                    </View>
                    {mode === 'group' && (
                      <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={selected ? colors.pink : colors.textDim} />
                    )}
                  </TouchableOpacity>
                );
              }}
            />

            {mode === 'group' && (
              <TouchableOpacity onPress={handleCreateGroup} disabled={busy || !groupName.trim() || selectedIds.length === 0}>
                <LinearGradient colors={[...gradients.neon]} style={styles.createBtn}>
                  {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.createBtnText}>Create Group ({selectedIds.length})</Text>}
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  heading: { color: '#fff', fontSize: 24, fontWeight: '800' },
  newBtn: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 3, gap: 8 },
  name: { color: '#fff', fontSize: 14, fontWeight: '700', flex: 1 },
  time: { color: colors.textDim, fontSize: 11 },
  preview: { color: colors.textMuted, fontSize: 12, flex: 1 },
  unread: { backgroundColor: colors.pink, minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  unreadText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  empty: { alignItems: 'center', marginTop: 64, gap: 8, paddingHorizontal: 30 },
  emptyTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  emptySub: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: colors.bgElevated, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, gap: 12, borderTopWidth: 1, borderColor: colors.borderStrong },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  segment: { flexDirection: 'row', backgroundColor: colors.bgInput, borderRadius: radius.md, padding: 4, gap: 4 },
  segBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  segBtnActive: { backgroundColor: colors.pink },
  segText: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  input: { backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, color: '#fff', fontSize: 14 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent', marginBottom: 4 },
  createBtn: { borderRadius: radius.md, paddingVertical: 14, alignItems: 'center' },
  createBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
