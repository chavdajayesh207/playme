import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Contacts from 'expo-contacts';
import * as Clipboard from 'expo-clipboard';
import { useSocial } from '../context/SocialContext';
import { Avatar } from '../components/Avatar';
import { colors, radius } from '../theme/colors';
import type { ContactMatchResult, SocialUser } from '../lib/types';

export const ContactsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const {
    friends,
    friendRequests,
    outgoingRequests,
    discoverable,
    loading,
    refreshSocial,
    searchUsers,
    sendFriendRequest,
    acceptFriendRequest,
    declineFriendRequest,
    createDMChat,
    matchContacts,
    createInvite,
  } = useSocial();

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SocialUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [showPermModal, setShowPermModal] = useState(false);
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [matchResult, setMatchResult] = useState<ContactMatchResult | null>(null);

  const runSearch = async (val: string) => {
    setQuery(val);
    if (!val.trim()) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const users = await searchUsers(val);
      setSearchResults(users);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const openDM = async (uid: string) => {
    try {
      const chatId = await createDMChat(uid);
      navigation.navigate('ChatsTab', { screen: 'ChatThread', params: { chatId } });
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleSyncDeviceContacts = async () => {
    setShowPermModal(false);
    setSyncingContacts(true);
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission denied', 'Enable contacts permission in device settings to discover friends.');
        return;
      }
      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.Name, Contacts.Fields.Emails, Contacts.Fields.PhoneNumbers],
      });
      const payload = (data || []).map((c) => ({
        name: c.name || '',
        email: c.emails?.[0]?.email || '',
        phone: c.phoneNumbers?.[0]?.number || '',
      }));
      const res = await matchContacts(payload);
      setMatchResult(res);
      Alert.alert('Contacts synced', `Scanned ${payload.length} contacts · ${res.matched.length} found on PlayMe.`);
    } catch (e: any) {
      Alert.alert('Sync failed', e.message);
    } finally {
      setSyncingContacts(false);
    }
  };

  const handleInvite = async (c: { name: string; email?: string; phone?: string }) => {
    try {
      const { inviteUrl } = await createInvite(c);
      await Clipboard.setStringAsync(inviteUrl);
      Alert.alert('Invite copied', `Share this link with ${c.name}:\n${inviteUrl}`);
    } catch (e: any) {
      Alert.alert('Invite failed', e.message);
    }
  };

  const outgoingSet = new Set(outgoingRequests.map((r) => r.to.id));

  const renderUserRow = (u: SocialUser, showAdd = false) => (
    <View key={u.id} style={styles.card}>
      <Avatar name={u.displayName} uri={u.avatarUrl} size={44} online={u.isOnline} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>{u.displayName}</Text>
        <Text style={styles.sub} numberOfLines={1}>@{u.username}{u.email ? ` · ${u.email}` : ''}</Text>
        {u.currentlyPlaying && (
          <Text style={styles.playing} numberOfLines={1}>🎵 {u.currentlyPlaying.title}</Text>
        )}
      </View>
      <TouchableOpacity onPress={() => openDM(u.id)} style={styles.iconBtn}>
        <Ionicons name="chatbubble-outline" size={18} color={colors.pinkSoft} />
      </TouchableOpacity>
      {showAdd && (
        <TouchableOpacity
          disabled={outgoingSet.has(u.id) || u.friendshipStatus === 'pending' || u.friendshipStatus === 'accepted'}
          onPress={() => sendFriendRequest(u.id).catch((e) => Alert.alert('Error', e.message))}
          style={[styles.addBtn, (outgoingSet.has(u.id) || u.friendshipStatus === 'pending') && styles.sentBtn]}
        >
          <Text style={styles.addBtnText}>
            {u.friendshipStatus === 'accepted' ? 'Friend' : outgoingSet.has(u.id) || u.friendshipStatus === 'pending' ? 'Sent' : 'Add'}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.heading}>Contacts</Text>
        <TouchableOpacity onPress={() => setShowPermModal(true)} style={styles.syncBtn}>
          {syncingContacts ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="people-outline" size={16} color={colors.pinkSoft} />}
          <Text style={styles.syncText}>Sync Contacts</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchBar}>
        <Ionicons name="search" size={16} color={colors.textDim} />
        <TextInput
          value={query}
          onChangeText={runSearch}
          placeholder="Search users by name, email, or phone..."
          placeholderTextColor={colors.textDim}
          style={styles.searchInput}
        />
        {searching && <ActivityIndicator size="small" color={colors.pink} />}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 18 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshSocial} tintColor={colors.pink} />}
      >
        {matchResult && (
          <View style={styles.matchBox}>
            <Text style={styles.sectionTitle}>Matched on PlayMe ({matchResult.matched.length})</Text>
            {matchResult.matched.map((m) => renderUserRow(m.user, m.friendshipStatus !== 'accepted'))}
            {matchResult.unmatched.length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { marginTop: 10 }]}>Invite Friends ({matchResult.unmatched.length})</Text>
                {matchResult.unmatched.slice(0, 15).map((c, idx) => (
                  <View key={`${c.email || c.phone}-${idx}`} style={styles.card}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{c.name}</Text>
                      <Text style={styles.sub}>{c.email || c.phone}</Text>
                    </View>
                    <TouchableOpacity onPress={() => handleInvite(c)} style={styles.addBtn}>
                      <Text style={styles.addBtnText}>Invite</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </>
            )}
          </View>
        )}

        {query.trim().length > 0 ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.sectionTitle}>Search Results ({searchResults.length})</Text>
            {searchResults.length === 0 && !searching ? (
              <Text style={styles.empty}>No registered users found.</Text>
            ) : (
              searchResults.map((u) => renderUserRow(u, u.friendshipStatus !== 'accepted'))
            )}
          </View>
        ) : (
          <>
            {friendRequests.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text style={styles.sectionTitle}>Friend Requests ({friendRequests.length})</Text>
                {friendRequests.map((r) => (
                  <View key={r.id} style={styles.reqCard}>
                    <Avatar name={r.from.displayName} uri={r.from.avatarUrl} size={42} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{r.from.displayName}</Text>
                      <Text style={styles.sub}>@{r.from.username}</Text>
                    </View>
                    <TouchableOpacity onPress={() => acceptFriendRequest(r.id)} style={styles.addBtn}>
                      <Text style={styles.addBtnText}>Accept</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => declineFriendRequest(r.id)} style={styles.iconBtn}>
                      <Ionicons name="close" size={18} color={colors.textMuted} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            <View style={{ gap: 8 }}>
              <Text style={styles.sectionTitle}>Friends ({friends.length})</Text>
              {friends.length === 0 ? (
                <Text style={styles.empty}>No friends yet. Sync contacts or search registered users above.</Text>
              ) : (
                friends.map((u) => renderUserRow(u, false))
              )}
            </View>

            {discoverable.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text style={styles.sectionTitle}>Registered on PlayMe</Text>
                {discoverable.map((u) => renderUserRow(u, true))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Explicit Permission Explanation Modal before OS Contacts Prompt */}
      <Modal visible={showPermModal} transparent animationType="fade" onRequestClose={() => setShowPermModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Ionicons name="shield-checkmark" size={32} color={colors.pinkSoft} style={{ alignSelf: 'center' }} />
            <Text style={styles.modalTitle}>Allow Contact Access?</Text>
            <Text style={styles.modalBody}>
              PlayMe checks contact names, emails, and phone numbers strictly to find registered friends you can chat and share music with. Your contacts are never made public.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setShowPermModal(false)} style={styles.cancelBtn}>
                <Text style={{ color: colors.textMuted, fontWeight: '600' }}>Not Now</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSyncDeviceContacts} style={styles.confirmBtn}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Allow Access</Text>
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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  heading: { color: '#fff', fontSize: 24, fontWeight: '800' },
  syncBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md, backgroundColor: 'rgba(236,72,153,0.16)', borderWidth: 1, borderColor: colors.borderStrong },
  syncText: { color: colors.pinkSoft, fontSize: 12, fontWeight: '700' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  sectionTitle: { color: colors.textMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  matchBox: { backgroundColor: 'rgba(147,51,234,0.08)', borderRadius: radius.lg, borderWidth: 1, borderColor: 'rgba(192,132,252,0.25)', padding: 12, gap: 8 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 10 },
  reqCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(236,72,153,0.08)', borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.lg, padding: 10 },
  name: { color: '#fff', fontSize: 14, fontWeight: '700' },
  sub: { color: colors.textDim, fontSize: 11, marginTop: 1 },
  playing: { color: colors.pinkSoft, fontSize: 11, marginTop: 2 },
  iconBtn: { padding: 8, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.05)' },
  addBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: colors.pink },
  sentBtn: { backgroundColor: 'rgba(52,211,153,0.2)' },
  addBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  empty: { color: colors.textDim, fontSize: 13, textAlign: 'center', paddingVertical: 14 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 22 },
  modalCard: { backgroundColor: colors.bgElevated, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.borderStrong, padding: 22, gap: 12 },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  modalBody: { color: colors.textMuted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: radius.md, backgroundColor: colors.bgInput, alignItems: 'center' },
  confirmBtn: { flex: 1, paddingVertical: 12, borderRadius: radius.md, backgroundColor: colors.pink, alignItems: 'center' },
});
