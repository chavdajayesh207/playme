import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

const STORAGE_KEY = 'playme_server_url';
const DEFAULT_URL = 'https://playme-gwl6.onrender.com';

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function App() {
  const webViewRef = useRef<WebView>(null);
  const lastBackPressRef = useRef<number>(0);
  const [serverUrl, setServerUrl] = useState<string>(DEFAULT_URL);
  const [draftUrl, setDraftUrl] = useState<string>(DEFAULT_URL);
  const [ready, setReady] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [showUrlEdit, setShowUrlEdit] = useState(false);

  const injectAuthToken = (token: string) => {
    const escaped = token.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n]/g, '');
    webViewRef.current?.injectJavaScript(`
      try {
        localStorage.setItem('playme_auth_token', '${escaped}');
        window.dispatchEvent(new Event('playme-auth-token-updated'));
      } catch (e) {}
      true;
    `);
  };

  useEffect(() => {
    const handleUrl = (url: string | null) => {
      if (!url) return;
      const match = url.match(/^playme:\/\/auth\?.*token=([^&]+)/i);
      if (match && match[1]) {
        const token = decodeURIComponent(match[1]);
        injectAuthToken(token);
      }
    };
    Linking.getInitialURL().then(handleUrl).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved) {
          setServerUrl(saved);
          setDraftUrl(saved);
        }
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (webViewRef.current) {
        webViewRef.current.injectJavaScript(`
          (function(){
            try {
              var handled = window.__playmeHandleBack ? Boolean(window.__playmeHandleBack()) : false;
              if (!handled && window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'back-not-handled' }));
              }
            } catch (e) {
              if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'back-not-handled' }));
              }
            }
          })();
          true;
        `);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  const applyServerUrl = async () => {
    const next = normalizeUrl(draftUrl);
    await AsyncStorage.setItem(STORAGE_KEY, next);
    setServerUrl(next);
    setDraftUrl(next);
    setHasError(false);
    setShowUrlEdit(false);
  };

  if (!ready) {
    return (
      <View style={styles.center}>
        <StatusBar style="light" backgroundColor="#05070c" />
        <ActivityIndicator size="large" color="#00f2ff" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <StatusBar style="light" backgroundColor="#05070c" />

        {hasError || showUrlEdit ? (
          <View style={styles.errorBox}>
            <Text style={styles.brand}>play <Text style={styles.cyan}>me</Text></Text>
            <Text style={styles.subtitle}>
              {hasError
                ? 'Could not reach PlayMe server. Check your internet or update the server URL.'
                : 'Enter your PlayMe server URL:'}
            </Text>
            <TextInput
              style={styles.input}
              value={draftUrl}
              onChangeText={setDraftUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="https://your-playme-server.com"
              placeholderTextColor="rgba(255,255,255,0.35)"
            />
            <View style={styles.row}>
              <Pressable style={styles.primaryBtn} onPress={applyServerUrl}>
                <Text style={styles.primaryBtnText}>Connect</Text>
              </Pressable>
              {hasError && (
                <Pressable
                  style={styles.ghostBtn}
                  onPress={() => {
                    setHasError(false);
                    webViewRef.current?.reload();
                  }}
                >
                  <Text style={styles.ghostBtnText}>Retry</Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : (
          <WebView
            ref={webViewRef}
            source={{ uri: serverUrl }}
            style={styles.webview}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo
            setSupportMultipleWindows={false}
            pullToRefreshEnabled
            injectedJavaScriptBeforeContentLoaded={`
              window.PlayMeNative = {
                isMobileApp: function() { return true; },
                openGoogleLogin: function(url) {
                  window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'open-external', url: url }));
                },
                openExternalUrl: function(url) {
                  window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'open-external', url: url }));
                }
              };
              true;
            `}
            onMessage={(event) => {
              try {
                const payload = JSON.parse(event.nativeEvent.data || '{}');
                if (payload.type === 'open-external' && typeof payload.url === 'string') {
                  Linking.openURL(payload.url).catch(() => {});
                } else if (payload.type === 'back-not-handled') {
                  if (canGoBack && webViewRef.current) {
                    webViewRef.current.goBack();
                  } else {
                    const now = Date.now();
                    if (now - lastBackPressRef.current < 2000) {
                      BackHandler.exitApp();
                    } else {
                      lastBackPressRef.current = now;
                    }
                  }
                }
              } catch {}
            }}
            onNavigationStateChange={(navState) => setCanGoBack(navState.canGoBack)}
            onError={() => setHasError(true)}
            onHttpError={(e) => {
              if (e.nativeEvent.statusCode >= 500) setHasError(true);
            }}
            onShouldStartLoadWithRequest={(req) => {
              const url = req.url || '';
              if (url.startsWith(serverUrl) || url.startsWith('about:') || url.includes('youtube.com') || url.includes('accounts.google.com') || url.includes('firebaseapp.com')) {
                return true;
              }
              if (/^https?:\/\//i.test(url)) {
                Linking.openURL(url).catch(() => {});
                return false;
              }
              return true;
            }}
            startInLoadingState
            renderLoading={() => (
              <View style={[styles.center, StyleSheet.absoluteFill]}>
                <ActivityIndicator size="large" color="#00f2ff" />
              </View>
            )}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#05070c' },
  webview: { flex: 1, backgroundColor: '#05070c' },
  center: { flex: 1, backgroundColor: '#05070c', alignItems: 'center', justifyContent: 'center' },
  errorBox: { flex: 1, backgroundColor: '#05070c', padding: 24, justifyContent: 'center', gap: 14 },
  brand: { fontSize: 34, fontWeight: '900', color: '#fff', textAlign: 'center', marginBottom: 4 },
  cyan: { color: '#00f2ff' },
  subtitle: { fontSize: 13, color: 'rgba(255,255,255,0.6)', textAlign: 'center', lineHeight: 20 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(0,242,255,0.35)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontSize: 14,
    marginTop: 8,
  },
  row: { flexDirection: 'row', gap: 10, justifyContent: 'center', marginTop: 6 },
  primaryBtn: {
    backgroundColor: '#00f2ff',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryBtnText: { color: '#05070c', fontWeight: '800', fontSize: 14 },
  ghostBtn: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 14,
  },
  ghostBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
