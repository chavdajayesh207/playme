# PlayMe Mobile (Android & iOS)

Native **React Native + Expo (TypeScript)** mobile client for PlayMe, reusing the existing Express + Socket.IO + SQLite backend without duplicating any server logic or using WebViews.

## Features
- **Music:** Home dashboard, YouTube Music search/Discover, Library & synced playlists, native background audio playback (`expo-av`), floating MiniPlayer, Now Playing screen with synced lyrics.
- **Real-Time Social:** 1:1 & group chats, text, emojis, photos, videos, PDFs/documents, voice messages, song/playlist/music-link sharing, online/offline presence, typing indicators, delivered/read receipts, reactions, and message history pagination. *(No voice or video calls.)*
- **Contacts:** Explicit permission prompt before calling native OS contacts (`expo-contacts`), friend discovery, friend requests, and shareable invites.
- **Security & Notifications:** Encrypted JWT storage (`expo-secure-store`), Expo push token registration (`expo-notifications`), and configurable backend URL (for local Wi-Fi or production HTTPS).

## Quick Start (Development)
1. Ensure the PlayMe backend is running on a reachable host (your PC's LAN IP like `http://192.168.1.5:3001` on the same Wi-Fi, or a deployed HTTPS URL).
2. Start Expo:
   ```bash
   cd mobile
   npx expo start
   ```
3. On the Sign In screen, tap the **Server:** chip at the bottom to enter your backend URL.

## Building Android APK / AAB & iOS IPA (from Garuda Linux)
Install EAS CLI and sign in to your Expo account:
```bash
npm install -g eas-cli
eas login
cd mobile
```

- **Android APK (direct install):**
  ```bash
  npm run build:android:apk
  ```
- **Android AAB (Google Play Store):**
  ```bash
  npm run build:android:aab
  ```
- **iOS IPA (TestFlight / App Store — cloud-built on macOS via EAS; requires Apple Developer Program):**
  ```bash
  npm run build:ios:ipa
  ```

> **Production backend note:** Before publishing APK/AAB/IPA builds, deploy the root PlayMe backend to an HTTPS host (e.g. Render via `render.yaml` with a persistent disk mounted at `server_data/` so `social.sqlite`, `users.json`, and uploaded chat files persist) and set `expo.extra.apiUrl` in `mobile/app.json`.
