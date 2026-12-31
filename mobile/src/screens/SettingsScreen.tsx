import React, { useState, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useSocial } from '../context/SocialContext';
import { Avatar } from '../components/Avatar';
import { colors, radius } from '../theme/colors';

export const SettingsScreen: React.FC = () => {
  const { user, serverUrl, updateServerUrl, logout } = useAuth();
  const { me, updateProfile, uploadAvatar } = useSocial();

  const [displayName, setDisplayName] = useState(me?.displayName || user?.displayName || '');
  const [username, setUsername] = useState(me?.username || '');
  const [phoneNumber, setPhoneNumber] = useState(me?.phoneNumber || '');
  const [bio, setBio] = useState(me?.bio || '');
  const [urlDraft, setUrlDraft] = useState(serverUrl);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (me) {
      setDisplayName(me.displayName);
      setUsername(me.username);
      setPhoneNumber(me.phoneNumber || '');
      setBio(me.bio || '');
    }
  }, [me]);

  const handlePickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to update your avatar.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    try {
      await uploadAvatar(asset.uri, asset.fileName || 'avatar.jpg', asset.mimeType || 'image/jpeg');
      Alert.alert('Updated', 'Profile photo updated!');
    } catch (e: any) {
      Alert.alert('Upload failed', e.message);
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      await updateProfile({ displayName, username, phoneNumber, bio });
      Alert.alert('Saved', 'Profile updated and synced across PlayMe.');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveUrl = async () => {
    if (!/^https?:\/\//i.test(urlDraft.trim())) {
      Alert.alert('Invalid URL', 'Must start with http:// or https://');
      return;
    }
    await updateServerUrl(urlDraft);
    Alert.alert('Saved', 'Backend URL updated. Restart or sign in again to reconnect Socket.IO.');
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}>
      <Text style={styles.heading}>Profile & Settings</Text>

      <View style={styles.profileCard}>
        <TouchableOpacity onPress={handlePickAvatar}>
          <Avatar name={displayName || 'P'} uri={me?.avatarUrl || user?.photoURL} size={68} online />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{displayName || user?.displayName}</Text>
          <Text style={styles.sub}>@{username || 'user'}</Text>
          <Text style={styles.sub}>{user?.email}</Text>
          <Text style={{ color: colors.pinkSoft, fontSize: 11, marginTop: 4 }}>Tap photo to change</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Edit Profile</Text>
        <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Display name" placeholderTextColor={colors.textDim} style={styles.input} />
        <TextInput value={username} onChangeText={setUsername} placeholder="Username" placeholderTextColor={colors.textDim} style={styles.input} autoCapitalize="none" />
        <TextInput value={phoneNumber} onChangeText={setPhoneNumber} placeholder="Phone number (for contact matching)" placeholderTextColor={colors.textDim} style={styles.input} keyboardType="phone-pad" />
        <TextInput value={bio} onChangeText={setBio} placeholder="Short bio" placeholderTextColor={colors.textDim} style={styles.input} />
        <TouchableOpacity onPress={handleSaveProfile} disabled={saving} style={styles.primaryBtn}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Save Profile</Text>}
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Backend Server Connection</Text>
        <Text style={styles.sub}>Point this app to your LAN IP during local Wi-Fi testing or your deployed HTTPS PlayMe backend.</Text>
        <TextInput value={urlDraft} onChangeText={setUrlDraft} placeholder="https://your-playme-server.com" placeholderTextColor={colors.textDim} style={styles.input} autoCapitalize="none" autoCorrect={false} />
        <TouchableOpacity onPress={handleSaveUrl} style={styles.secondaryBtn}>
          <Ionicons name="server-outline" size={16} color={colors.pinkSoft} />
          <Text style={{ color: colors.pinkSoft, fontWeight: '700', fontSize: 13 }}>Save Server URL</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={logout} style={styles.logoutBtn}>
        <Ionicons name="log-out-outline" size={18} color={colors.danger} />
        <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 14 }}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  heading: { color: '#fff', fontSize: 24, fontWeight: '800', marginTop: 6 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: radius.xl,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  name: { color: '#fff', fontSize: 17, fontWeight: '800' },
  sub: { color: colors.textMuted, fontSize: 12 },
  section: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { color: colors.textMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  input: { backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 11, color: '#fff', fontSize: 14 },
  primaryBtn: { backgroundColor: colors.pink, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center', marginTop: 2 },
  secondaryBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: 'rgba(236,72,153,0.12)', borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingVertical: 11 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: radius.lg, backgroundColor: 'rgba(248,113,113,0.12)', borderWidth: 1, borderColor: 'rgba(248,113,113,0.3)' },
});
