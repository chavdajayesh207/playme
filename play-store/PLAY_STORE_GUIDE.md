# PlayMe — Google Play Store Publishing Guide (`v5.5.0`)

Everything your backend and mobile wrapper need for Google Play Console is now prepared. Because Google requires the **account owner** to pay the one-time \$25 fee, verify government ID, complete the 14-day closed test (12 testers for personal accounts), and click **Submit**, follow these exact steps to finish publishing.

## 1. Required URLs (Live After Pushing to GitHub / Render)
- **Privacy Policy URL:** `https://playme-gwl6.onrender.com/privacy`
- **Account Deletion URL:** `https://playme-gwl6.onrender.com/delete-account`
- **In-App Account Deletion:** `Settings → Account Security → Delete Account` (`DELETE /api/auth/account`)

## 2. Build the Signed `.aab` (Android App Bundle for Google Play)
Google Play requires an **`.aab`** (not `.apk`). Build it with your Expo account:

```bash
cd mobile-apk
npm install
npx eas login
npm run build:aab
```

Download the generated `.aab` file from the link Expo prints.

> **Direct APK (No Play Store needed):** `mobile/builds/PlayMe.apk` (`v5.5.0`, `versionCode 4`) is already built, signed, and pointed directly at `https://playme-gwl6.onrender.com`.

## 3. Google Play Console Setup
1. Open [Google Play Console](https://play.google.com/console) → **Create app**:
   - **App name:** `PlayMe`
   - **Default language:** English
   - **App or game:** App · **Free**
2. **Store listing graphics:**
   - **App icon (512×512 PNG):** `play-store/icon-512.png`
   - **Feature graphic (1024×500 PNG):** Create/export a 1024×500 banner featuring the PlayMe logo on `#05070c`
   - **Phone screenshots:** Upload 2–8 screenshots from your Android phone (Home Player, Discover, Chat, Live Room, Video Call)
3. **App Content declarations:**
   - **Privacy Policy:** `https://playme-gwl6.onrender.com/privacy`
   - **Account deletion:** `https://playme-gwl6.onrender.com/delete-account`
   - **Data Safety:**
     - Data collected: *Name*, *Email*, *User IDs*, *Photos/Videos/Audio* (optional uploads), *Messages* (chat/stories)
     - Encrypted in transit: **Yes (HTTPS/TLS)**
     - Users can request data deletion: **Yes**
     - Data sold or shared with third-party advertisers: **No**
   - **Permissions:** `CAMERA` / `RECORD_AUDIO` (for voice notes & peer-to-peer WebRTC calls), `POST_NOTIFICATIONS`
4. **Release → Testing → Closed testing:** Upload your `.aab`, add **12 testers** for 14 continuous days (required for new personal developer accounts), then promote to **Production**.

## 4. Important Play Store Policy Note
Apps that provide **YouTube audio/video downloading** or **hidden/background YouTube playback** frequently get rejected or suspended under Google Play's *Device & Network Abuse* and *Intellectual Property* policies. Before submitting to **Production**, consider either:
- Distributing the full unrestricted `PlayMe.apk` directly from `https://playme-gwl6.onrender.com` (free, zero rejections), **or**
- Disabling YouTube downloading/background extraction on the Play Store build so it passes review cleanly.
