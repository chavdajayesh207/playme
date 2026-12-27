import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { colors, gradients, radius } from '../theme/colors';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';

export const AuthScreen: React.FC = () => {
  const { login, signup, forgotPassword, resetPassword, serverUrl, updateServerUrl } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [showServerModal, setShowServerModal] = useState(false);
  const [draftUrl, setDraftUrl] = useState(serverUrl);

  const handleSubmit = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else if (mode === 'signup') {
        await signup(name, email, password);
      } else if (mode === 'forgot') {
        await forgotPassword(email);
        setInfo('OTP sent if that account exists.');
        setMode('reset');
      } else {
        await resetPassword(email, otp, password);
        setInfo('Password reset! Sign in with your new password.');
        setMode('login');
      }
    } catch (e: any) {
      setError(e.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveServer = async () => {
    if (!/^https?:\/\//i.test(draftUrl.trim())) {
      setError('Server URL must start with http:// or https://');
      return;
    }
    await updateServerUrl(draftUrl);
    setShowServerModal(false);
    setInfo(`Server set to ${draftUrl.trim()}`);
  };

  return (
    <LinearGradient colors={[...gradients.heroBg]} style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brandRow}>
            <LinearGradient colors={[...gradients.neon]} style={styles.logoTile}>
              <Ionicons name="pulse" size={28} color="#fff" />
            </LinearGradient>
            <View>
              <Text style={styles.brand}>PlayMe</Text>
              <Text style={styles.tagline}>Music · Real-Time Chat · Sync</Text>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.heading}>
              {mode === 'login' ? 'Welcome back' : mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Reset password' : 'Enter OTP'}
            </Text>

            {error && <Text style={styles.error}>{error}</Text>}
            {info && <Text style={styles.info}>{info}</Text>}

            {mode === 'signup' && (
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Full name"
                placeholderTextColor={colors.textDim}
                style={styles.input}
                autoCapitalize="words"
              />
            )}

            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email address"
              placeholderTextColor={colors.textDim}
              style={styles.input}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            {mode === 'reset' && (
              <TextInput
                value={otp}
                onChangeText={setOtp}
                placeholder="6-digit OTP code"
                placeholderTextColor={colors.textDim}
                style={styles.input}
                keyboardType="number-pad"
              />
            )}

            {mode !== 'forgot' && (
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={mode === 'reset' ? 'New password' : 'Password'}
                placeholderTextColor={colors.textDim}
                style={styles.input}
                secureTextEntry
              />
            )}

            <TouchableOpacity onPress={handleSubmit} disabled={busy} activeOpacity={0.88}>
              <LinearGradient colors={[...gradients.neon]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primaryBtn}>
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Create Account' : mode === 'forgot' ? 'Send OTP' : 'Update Password'}
                  </Text>
                )}
              </LinearGradient>
            </TouchableOpacity>

            <View style={styles.linksRow}>
              {mode === 'login' ? (
                <>
                  <TouchableOpacity onPress={() => { setMode('forgot'); setError(null); }}>
                    <Text style={styles.link}>Forgot password?</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => { setMode('signup'); setError(null); }}>
                    <Text style={styles.linkPink}>Create account</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity onPress={() => { setMode('login'); setError(null); }}>
                  <Text style={styles.linkPink}>Back to Sign In</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <TouchableOpacity
            onPress={() => { setDraftUrl(serverUrl); setShowServerModal(true); }}
            style={styles.serverChip}
          >
            <Ionicons name="server-outline" size={14} color={colors.textMuted} />
            <Text style={styles.serverChipText} numberOfLines={1}>Server: {serverUrl}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={showServerModal} transparent animationType="fade" onRequestClose={() => setShowServerModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>PlayMe Backend URL</Text>
            <Text style={styles.modalHint}>
              Use your PC's Wi-Fi IP (e.g. http://192.168.1.5:3001) for local testing, or your deployed HTTPS URL.
            </Text>
            <TextInput
              value={draftUrl}
              onChangeText={setDraftUrl}
              placeholder="http://192.168.1.5:3001"
              placeholderTextColor={colors.textDim}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setShowServerModal(false)} style={styles.cancelBtn}>
                <Text style={styles.link}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSaveServer} style={styles.saveBtn}>
                <Text style={styles.primaryBtnText}>Save URL</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 22, gap: 22 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 14, justifyContent: 'center' },
  logoTile: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  brand: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: 0.4 },
  tagline: { color: colors.pinkSoft, fontSize: 12, fontWeight: '600' },
  card: {
    backgroundColor: 'rgba(13, 17, 28, 0.92)',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 20,
    gap: 12,
  },
  heading: { color: '#fff', fontSize: 20, fontWeight: '700', marginBottom: 4 },
  input: {
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontSize: 14,
  },
  primaryBtn: {
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  error: {
    color: colors.danger,
    backgroundColor: 'rgba(248,113,113,0.12)',
    borderRadius: radius.sm,
    padding: 10,
    fontSize: 12,
  },
  info: {
    color: colors.emerald,
    backgroundColor: 'rgba(52,211,153,0.12)',
    borderRadius: radius.sm,
    padding: 10,
    fontSize: 12,
  },
  linksRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  link: { color: colors.textMuted, fontSize: 13 },
  linkPink: { color: colors.pinkSoft, fontSize: 13, fontWeight: '700' },
  serverChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: '95%',
  },
  serverChipText: { color: colors.textMuted, fontSize: 11 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: colors.bgElevated, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.borderStrong, padding: 20, gap: 12 },
  modalTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  modalHint: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, alignItems: 'center', marginTop: 4 },
  cancelBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  saveBtn: { backgroundColor: colors.pink, borderRadius: radius.md, paddingHorizontal: 18, paddingVertical: 10 },
});
