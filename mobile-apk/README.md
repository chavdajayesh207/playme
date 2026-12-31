# PlayMe Android APK Wrapper

Wraps the full latest adaptive PlayMe web app (Stories Studio, PlayMe Discover, Chat, Lyrics, Settings) into a directly installable Android `.apk`.

## Build `PlayMe.apk` (3 steps)

1. Log in to your free Expo account:
   ```bash
   eas login
   ```
2. Install dependencies and build the signed APK:
   ```bash
   cd mobile-apk
   npm install
   npm run build:apk
   ```
3. Download the built `.apk` from the link EAS prints and save it as:
   ```
   mobile/builds/PlayMe.apk
   ```
   It will immediately appear as a direct **Download APK** button inside **Settings → Downloads** on PlayMe.

> Note: Set your live HTTPS URL in `mobile-apk/app.json` (`defaultServerUrl`) or directly inside the app's connection screen.
