import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSocial } from '../context/SocialContext';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { apiRequest, buildAuthenticatedFileUrl } from '../lib/api';
import { Avatar } from '../components/Avatar';
import { colors, radius } from '../theme/colors';
import type { Message, Track } from '../lib/types';

const EMOJIS = ['😊', '😂', '❤️', '🔥', '👏', '🎵', '🎧', '💯', '😍', '🙌', '😢', '😮', '✨', '💜', '🚀', '🎶'];

const VoiceBubble: React.FC<{ attUrl: string; name: string; durationSec?: number; isMine: boolean }> = ({
  attUrl,
  name,
  durationSec,
  isMine,
}) => {
  const soundRef = useRef<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState(false);

  const toggle = async () => {
    try {
      if (playing && soundRef.current) {
        await soundRef.current.pauseAsync();
        setPlaying(false);
        return;
      }
      if (!soundRef.current) {
        const uri = await buildAuthenticatedFileUrl(attUrl);
        const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true }, (st) => {
          if (st.isLoaded && st.didJustFinish) setPlaying(false);
        });
        soundRef.current = sound;
      } else {
        await soundRef.current.playAsync();
      }
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  useEffect(() => () => { soundRef.current?.unloadAsync().catch(() => {}); }, []);

  return (
    <TouchableOpacity onPress={toggle} style={[styles.voiceBubble, isMine && styles.mineBubble]}>
      <Ionicons name={playing ? 'pause-circle' : 'play-circle'} size={30} color={colors.pinkSoft} />
      <View style={{ flex: 1 }}>
        <Text style={styles.msgText} numberOfLines={1}>{name || 'Voice message'}</Text>
        <Text style={styles.metaText}>{durationSec ? `${Math.round(durationSec)}s` : 'Tap to play'}</Text>
      </View>
    </TouchableOpacity>
  );
};

export const ChatThreadScreen: React.FC<{ route: any; navigation: any }> = ({ route, navigation }) => {
  const { chatId } = route.params as { chatId: string };
  const { user } = useAuth();
  const { playTrack, playlists } = usePlayer();
  const {
    chats,
    typingUsers,
    markChatRead,
    setActiveChatId,
    sendMessage,
    sendMusicMessage,
    sendPlaylistMessage,
    sendMusicLinkMessage,
    fetchMusicLinkPreview,
    sendFileMessage,
    toggleReaction,
    deleteMessage,
    sendTyping,
    sendStopTyping,
    loadOlderMessages,
  } = useSocial();

  const chat = chats.find((c) => c.id === chatId);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showMusicModal, setShowMusicModal] = useState(false);
  const [musicTab, setMusicTab] = useState<'songs' | 'playlists' | 'link'>('songs');
  const [musicQuery, setMusicQuery] = useState('');
  const [ytResults, setYtResults] = useState<Track[]>([]);
  const [searchingYt, setSearchingYt] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recSeconds, setRecSeconds] = useState(0);
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const listRef = useRef<FlatList>(null);
  const recTimer = useRef<any>(null);

  useEffect(() => {
    setActiveChatId(chatId);
    markChatRead(chatId);
    return () => {
      setActiveChatId(null);
      clearInterval(recTimer.current);
    };
  }, [chatId, markChatRead, setActiveChatId]);

  // Pre-resolve authenticated attachment URLs for images
  useEffect(() => {
    if (!chat) return;
    chat.messages.forEach(async (m) => {
      if (m.attachment && m.type === 'image' && !resolvedUrls[m.attachment.id]) {
        const u = await buildAuthenticatedFileUrl(m.attachment.url);
        setResolvedUrls((prev) => ({ ...prev, [m.attachment!.id]: u }));
      }
    });
  }, [chat?.messages.length]);

  const other = chat?.type === 'dm' ? chat.members[0] : null;
  const title = chat?.type === 'group' ? chat.name || 'Group' : other?.displayName || 'Chat';
  const typers = typingUsers[chatId] || [];

  const handleSend = async () => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    setText('');
    sendStopTyping(chatId);
    try {
      await sendMessage(chatId, clean);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e: any) {
      Alert.alert('Send failed', e.message);
    } finally {
      setSending(false);
    }
  };

  const handlePickMedia = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to share images or videos.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.85,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setSending(true);
    try {
      await sendFileMessage(
        chatId,
        asset.uri,
        asset.fileName || (asset.type === 'video' ? `video-${Date.now()}.mp4` : `photo-${Date.now()}.jpg`),
        asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg')
      );
    } catch (e: any) {
      Alert.alert('Upload failed', e.message);
    } finally {
      setSending(false);
    }
  };

  const handlePickDocument = async () => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setSending(true);
    try {
      await sendFileMessage(chatId, asset.uri, asset.name, asset.mimeType || 'application/pdf');
    } catch (e: any) {
      Alert.alert('Upload failed', e.message);
    } finally {
      setSending(false);
    }
  };

  const startVoice = async () => {
    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow microphone access to record voice messages.');
      return;
    }
    try {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording: rec } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      setRecording(rec);
      setRecSeconds(0);
      recTimer.current = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch (e: any) {
      Alert.alert('Recording error', e.message);
    }
  };

  const stopVoice = async (send: boolean) => {
    if (!recording) return;
    clearInterval(recTimer.current);
    const dur = recSeconds;
    const rec = recording;
    setRecording(null);
    setRecSeconds(0);
    try {
      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, staysActiveInBackground: true });
      if (send && uri) {
        setSending(true);
        await sendFileMessage(chatId, uri, `voice-${Date.now()}.m4a`, 'audio/mp4', 'voice', Math.max(1, dur));
      }
    } catch (e: any) {
      Alert.alert('Voice upload failed', e.message);
    } finally {
      setSending(false);
    }
  };

  const handleDownloadDoc = async (msg: Message) => {
    if (!msg.attachment) return;
    try {
      const url = await buildAuthenticatedFileUrl(msg.attachment.downloadUrl);
      const localPath = `${FileSystem.cacheDirectory}${msg.attachment.originalName}`;
      await FileSystem.downloadAsync(url, localPath);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localPath);
      } else {
        Alert.alert('Downloaded', `Saved to ${localPath}`);
      }
    } catch (e: any) {
      Alert.alert('Download failed', e.message);
    }
  };

  const searchYoutube = async () => {
    if (!musicQuery.trim()) return;
    setSearchingYt(true);
    try {
      const data = await apiRequest<Track[]>(`/api/youtube/search?q=${encodeURIComponent(musicQuery.trim())}&maxResults=15`);
      setYtResults(Array.isArray(data) ? data : []);
    } catch (e: any) {
      Alert.alert('Search failed', e.message);
    } finally {
      setSearchingYt(false);
    }
  };

  const handleShareLink = async () => {
    if (!linkUrl.trim()) return;
    try {
      const preview = await fetchMusicLinkPreview(linkUrl.trim());
      await sendMusicLinkMessage(chatId, preview);
      setLinkUrl('');
      setShowMusicModal(false);
    } catch (e: any) {
      Alert.alert('Link error', e.message);
    }
  };

  const renderMessage = ({ item }: { item: Message }) => {
    if (item.type === 'system') {
      return <Text style={styles.systemMsg}>{item.text}</Text>;
    }
    const isMine = item.senderId === user?.uid;

    const statusIcon =
      item.status === 'read' ? 'checkmark-done' : item.status === 'delivered' ? 'checkmark-done' : 'checkmark';
    const statusColor = item.status === 'read' ? colors.pinkSoft : colors.textDim;

    return (
      <TouchableOpacity
        activeOpacity={0.92}
        onLongPress={() => {
          Alert.alert('Message', undefined, [
            { text: '❤️ React', onPress: () => toggleReaction(chatId, item.id, '❤️') },
            { text: '🔥 React', onPress: () => toggleReaction(chatId, item.id, '🔥') },
            ...(isMine ? [{ text: 'Delete', style: 'destructive' as const, onPress: () => deleteMessage(chatId, item.id) }] : []),
            { text: 'Cancel', style: 'cancel' as const },
          ]);
        }}
        style={[styles.msgWrap, isMine ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]}
      >
        {item.deleted ? (
          <View style={styles.otherBubble}><Text style={{ color: colors.textDim, fontStyle: 'italic' }}>This message was deleted</Text></View>
        ) : item.type === 'music' && item.track ? (
          <TouchableOpacity style={styles.musicCard} onPress={() => playTrack(item.track!)}>
            {item.track.coverUrl ? <Image source={{ uri: item.track.coverUrl }} style={styles.musicCover} /> : null}
            <View style={{ padding: 10 }}>
              <Text style={styles.musicBadge}>🎵 SHARED SONG</Text>
              <Text style={styles.musicTitle} numberOfLines={1}>{item.track.title}</Text>
              <Text style={styles.metaText} numberOfLines={1}>{item.track.artist}</Text>
            </View>
          </TouchableOpacity>
        ) : item.type === 'playlist' && item.playlist ? (
          <View style={styles.musicCard}>
            <View style={{ padding: 12 }}>
              <Text style={styles.musicBadge}>📀 PLAYLIST</Text>
              <Text style={styles.musicTitle}>{item.playlist.name}</Text>
              <Text style={styles.metaText}>{item.playlist.trackCount} songs</Text>
            </View>
          </View>
        ) : item.type === 'music_link' && item.musicLink ? (
          <TouchableOpacity
            style={styles.musicCard}
            onPress={() => {
              if (item.musicLink?.youtubeId) {
                playTrack({
                  id: `yt-${item.musicLink.youtubeId}`,
                  title: item.musicLink.title,
                  artist: item.musicLink.artist,
                  coverUrl: item.musicLink.coverUrl,
                  duration: 210,
                  isYoutube: true,
                  youtubeId: item.musicLink.youtubeId,
                });
              }
            }}
          >
            {item.musicLink.coverUrl ? <Image source={{ uri: item.musicLink.coverUrl }} style={styles.musicCover} /> : null}
            <View style={{ padding: 10 }}>
              <Text style={styles.musicBadge}>🔗 {item.musicLink.platform.toUpperCase()}</Text>
              <Text style={styles.musicTitle} numberOfLines={1}>{item.musicLink.title}</Text>
              <Text style={styles.metaText} numberOfLines={1}>{item.musicLink.domain}</Text>
            </View>
          </TouchableOpacity>
        ) : item.type === 'image' && item.attachment ? (
          <View style={[styles.otherBubble, isMine && styles.mineBubble, { padding: 4 }]}>
            {resolvedUrls[item.attachment.id] ? (
              <Image source={{ uri: resolvedUrls[item.attachment.id] }} style={styles.imgMsg} />
            ) : (
              <ActivityIndicator color={colors.pink} style={{ margin: 20 }} />
            )}
            {item.text ? <Text style={[styles.msgText, { padding: 6 }]}>{item.text}</Text> : null}
          </View>
        ) : (item.type === 'voice' || item.type === 'audio') && item.attachment ? (
          <VoiceBubble
            attUrl={item.attachment.url}
            name={item.type === 'voice' ? 'Voice message' : item.attachment.originalName}
            durationSec={item.attachment.durationSec}
            isMine={isMine}
          />
        ) : (item.type === 'document' || item.type === 'video') && item.attachment ? (
          <TouchableOpacity onPress={() => handleDownloadDoc(item)} style={[styles.docCard, isMine && styles.mineBubble]}>
            <Ionicons name={item.type === 'video' ? 'videocam' : 'document-text'} size={22} color={colors.purpleSoft} />
            <View style={{ flex: 1 }}>
              <Text style={styles.msgText} numberOfLines={1}>{item.attachment.originalName}</Text>
              <Text style={styles.metaText}>Tap to download / open</Text>
            </View>
            <Ionicons name="download-outline" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ) : (
          <View style={[styles.otherBubble, isMine && styles.mineBubble]}>
            <Text style={styles.msgText}>{item.text}</Text>
          </View>
        )}

        {item.reactions.length > 0 && (
          <View style={styles.reactionsRow}>
            {item.reactions.map((r) => (
              <TouchableOpacity key={r.emoji} onPress={() => toggleReaction(chatId, item.id, r.emoji)} style={styles.reactionPill}>
                <Text style={{ fontSize: 11 }}>{r.emoji} {r.userIds.length}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <View style={styles.metaRow}>
          <Text style={styles.metaText}>
            {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
          {isMine && !item.deleted && <Ionicons name={statusIcon} size={13} color={statusColor} />}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Header — strictly NO voice/video call buttons */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 4 }}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Avatar name={title} uri={other?.avatarUrl} size={38} online={other?.isOnline} />
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {typers.length > 0
              ? `${typers[0].displayName} is typing...`
              : other?.currentlyPlaying
              ? `🎵 ${other.currentlyPlaying.title}`
              : other?.isOnline
              ? 'online'
              : chat?.type === 'group'
              ? `${(chat.members?.length || 0) + 1} members`
              : 'offline'}
          </Text>
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={chat?.messages || []}
        keyExtractor={(m) => m.id}
        renderItem={renderMessage}
        contentContainerStyle={{ padding: 14, gap: 6 }}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListHeaderComponent={
          (chat?.messages.length || 0) >= 50 ? (
            <TouchableOpacity onPress={() => loadOlderMessages(chatId)} style={styles.loadOlder}>
              <Text style={styles.metaText}>Load older messages</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {showEmoji && (
        <View style={styles.emojiBar}>
          {EMOJIS.map((e) => (
            <TouchableOpacity key={e} onPress={() => setText((t) => t + e)} style={{ padding: 6 }}>
              <Text style={{ fontSize: 22 }}>{e}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {recording ? (
        <View style={styles.recBar}>
          <View style={styles.recDot} />
          <Text style={{ color: '#fff', flex: 1, fontWeight: '700' }}>Recording {recSeconds}s</Text>
          <TouchableOpacity onPress={() => stopVoice(false)} style={{ padding: 8 }}>
            <Ionicons name="trash" size={20} color={colors.danger} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => stopVoice(true)} style={styles.sendBtn}>
            <Ionicons name="send" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.composer}>
          <TouchableOpacity onPress={handlePickMedia} style={styles.cBtn}>
            <Ionicons name="image-outline" size={21} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handlePickDocument} style={styles.cBtn}>
            <Ionicons name="attach" size={21} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShowMusicModal(true)} style={styles.cBtn}>
            <Ionicons name="musical-notes-outline" size={21} color={colors.pinkSoft} />
          </TouchableOpacity>
          <TextInput
            value={text}
            onChangeText={(v) => {
              setText(v);
              if (v.trim()) sendTyping(chatId);
              else sendStopTyping(chatId);
            }}
            placeholder="Message..."
            placeholderTextColor={colors.textDim}
            style={styles.input}
            multiline
          />
          <TouchableOpacity onPress={() => setShowEmoji((v) => !v)} style={styles.cBtn}>
            <Ionicons name="happy-outline" size={21} color={showEmoji ? colors.pink : colors.textMuted} />
          </TouchableOpacity>
          {text.trim() ? (
            <TouchableOpacity onPress={handleSend} style={styles.sendBtn} disabled={sending}>
              {sending ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="send" size={17} color="#fff" />}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={startVoice} style={styles.micBtn}>
              <Ionicons name="mic" size={19} color={colors.pinkSoft} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Share Music / Playlist / Link Modal */}
      <Modal visible={showMusicModal} transparent animationType="slide" onRequestClose={() => setShowMusicModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.modalTitle}>Share Music</Text>
              <TouchableOpacity onPress={() => setShowMusicModal(false)}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <View style={styles.segment}>
              {(['songs', 'playlists', 'link'] as const).map((t) => (
                <TouchableOpacity key={t} onPress={() => setMusicTab(t)} style={[styles.segBtn, musicTab === t && styles.segBtnActive]}>
                  <Text style={[styles.segText, musicTab === t && { color: '#fff' }]}>{t === 'songs' ? 'Songs' : t === 'playlists' ? 'Playlists' : 'Link'}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {musicTab === 'songs' && (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={musicQuery}
                    onChangeText={setMusicQuery}
                    onSubmitEditing={searchYoutube}
                    placeholder="Search YouTube Music..."
                    placeholderTextColor={colors.textDim}
                    style={[styles.modalInput, { flex: 1 }]}
                  />
                  <TouchableOpacity onPress={searchYoutube} style={styles.sendBtn}>
                    {searchingYt ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="search" size={18} color="#fff" />}
                  </TouchableOpacity>
                </View>
                <FlatList
                  data={ytResults}
                  keyExtractor={(t, i) => `${t.id}-${i}`}
                  style={{ maxHeight: 260 }}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={styles.ytRow}
                      onPress={async () => {
                        await sendMusicMessage(chatId, item);
                        setShowMusicModal(false);
                      }}
                    >
                      {item.coverUrl ? <Image source={{ uri: item.coverUrl }} style={{ width: 42, height: 42, borderRadius: 8 }} /> : null}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.msgText} numberOfLines={1}>{item.title}</Text>
                        <Text style={styles.metaText} numberOfLines={1}>{item.artist}</Text>
                      </View>
                      <Ionicons name="send" size={16} color={colors.pinkSoft} />
                    </TouchableOpacity>
                  )}
                />
              </>
            )}

            {musicTab === 'playlists' && (
              <FlatList
                data={playlists}
                keyExtractor={(p) => p.id}
                style={{ maxHeight: 260 }}
                ListEmptyComponent={<Text style={styles.metaText}>No playlists created yet.</Text>}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.ytRow}
                    onPress={async () => {
                      await sendPlaylistMessage(chatId, {
                        id: item.id,
                        name: item.name,
                        description: item.description,
                        trackCount: item.trackIds.length,
                        tracks: [],
                      });
                      setShowMusicModal(false);
                    }}
                  >
                    <Ionicons name="list" size={22} color={colors.purpleSoft} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.msgText}>{item.name}</Text>
                      <Text style={styles.metaText}>{item.trackIds.length} songs</Text>
                    </View>
                  </TouchableOpacity>
                )}
              />
            )}

            {musicTab === 'link' && (
              <View style={{ gap: 10 }}>
                <TextInput
                  value={linkUrl}
                  onChangeText={setLinkUrl}
                  placeholder="https://youtube.com/watch?v=... or Spotify link"
                  placeholderTextColor={colors.textDim}
                  style={styles.modalInput}
                  autoCapitalize="none"
                />
                <TouchableOpacity onPress={handleShareLink} style={[styles.sendBtn, { width: '100%', paddingVertical: 12, borderRadius: radius.md }]}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Share Music Link</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: colors.bgElevated,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  headerTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  headerSub: { color: colors.pinkSoft, fontSize: 11 },
  systemMsg: { color: colors.textDim, fontSize: 11, textAlign: 'center', marginVertical: 6 },
  msgWrap: { marginVertical: 2 },
  otherBubble: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '82%',
  },
  mineBubble: {
    backgroundColor: 'rgba(236,72,153,0.28)',
    borderColor: 'rgba(236,72,153,0.45)',
  },
  msgText: { color: '#fff', fontSize: 14, lineHeight: 20 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2, paddingHorizontal: 4 },
  metaText: { color: colors.textDim, fontSize: 10 },
  imgMsg: { width: 220, height: 220, borderRadius: 14 },
  voiceBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 10,
    minWidth: 210,
  },
  docCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 12,
    maxWidth: '84%',
  },
  musicCard: {
    width: 240,
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  musicCover: { width: '100%', height: 118 },
  musicBadge: { color: colors.pinkSoft, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginBottom: 2 },
  musicTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },
  reactionsRow: { flexDirection: 'row', gap: 4, marginTop: 3 },
  reactionPill: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 99, paddingHorizontal: 7, paddingVertical: 2 },
  emojiBar: { flexDirection: 'row', flexWrap: 'wrap', padding: 8, backgroundColor: colors.bgElevated, borderTopWidth: 1, borderColor: colors.border },
  recBar: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: 'rgba(236,72,153,0.15)', borderTopWidth: 1, borderColor: colors.borderStrong },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 8,
    backgroundColor: colors.bgElevated,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  cBtn: { padding: 6 },
  input: {
    flex: 1,
    color: '#fff',
    fontSize: 14,
    maxHeight: 90,
    backgroundColor: colors.bgInput,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.pink, alignItems: 'center', justifyContent: 'center' },
  micBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(236,72,153,0.18)', alignItems: 'center', justifyContent: 'center' },
  loadOlder: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 99, backgroundColor: colors.bgInput, marginBottom: 8 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: colors.bgElevated, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 12, borderTopWidth: 1, borderColor: colors.borderStrong },
  modalTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  segment: { flexDirection: 'row', backgroundColor: colors.bgInput, borderRadius: radius.md, padding: 4, gap: 4 },
  segBtn: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: 10 },
  segBtnActive: { backgroundColor: colors.pink },
  segText: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  modalInput: { backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, color: '#fff', fontSize: 13 },
  ytRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border },
});
