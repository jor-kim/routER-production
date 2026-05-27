# routER Driver (mobile)

React Native (Expo) EMS Driver app for routER — mirrors the driver experience in PreviousAppExampleResources (wait times list/map, routing, profile, privacy). The app is wired to the AWS backend under infrastructure/ (SAM + API Gateway + Cognito + Aurora + S3/CloudFront), with fallback wait-time mock data if a live request fails.

## Setup

### Environment Configuration

Set the following environment variables in a root `.env` file (see `.env.example`):
- `EXPO_PUBLIC_API_URL`
- `EXPO_PUBLIC_COGNITO_USER_POOL_ID`
- `EXPO_PUBLIC_COGNITO_CLIENT_ID`

Full details available in `infrastructure/INTEGRATION.md`.

### Getting Started

This app targets Expo SDK 54 for compatibility with Expo Go from the App Store.

Install dependencies and start the development server:

```bash
npm install
npx expo start
```

Then open in Expo Go (Android/iOS) or press `a`/`i` for an emulator.

### Authentication

Login/Sign-up now use live AWS Cognito + API calls. You need a valid Cognito user plus an invite key for sign-up registration.

### Maps

- **iOS**: Uses Apple Maps
- **Android**: Typically uses Google Maps
- Release builds may need API keys per Expo / Google documentation

### Reference

See `PreviousAppExampleResources/` for the reference web UI.

## Signed Android Build (Play Console Testing)

Expo EAS Build produces a Play-ready signed APK (or AAB). This repo includes eas.json profiles:
- `play-apk` - signed APK (good for some internal flows; Google often prefers AAB)
- `play-aab` - Android App Bundle (default for new Play listings)

### One-time Setup

1. Create a free Expo account at https://expo.dev if needed.
2. In the project folder, log in to Expo:
   ```bash
   npx eas login
   ```
3. Link the app (adds project ID to app.json):
   ```bash
   npx eas init
   ```
   When prompted, let EAS generate an Android upload keystore or supply your own.

### Building Android APK

```bash
npm run build:android:apk
```

Or directly:
```bash
npx eas build --platform android --profile play-apk
```

When the cloud build finishes, download the `.apk` from the Expo dashboard or the CLI link.

**Note**: Do not use `npx run build:android:apk` — that installs a different "run" package and will fail or act oddly.

### Building Android App Bundle (AAB)

```bash
npm run build:android:aab
```

Or directly:
```bash
eas build --platform android --profile play-aab
```

Bump `android.versionCode` in `app.json` before each new Play upload.

### Submitting to Play Console

After a build, you can submit using one of these methods:

**With EAS submit (requires Play Console service account):**
```bash
npx eas submit
```

**Manual upload:**
Download the APK/AAB from the Expo dashboard or CLI link and upload manually in Play Console.

**Note**: Google Play may require an AAB for certain tracks; use the AAB option if APK upload is rejected.

## iOS Build

To build and submit for iOS:

```bash
eas build -p ios --submit
```

## Future: iOS Phase B — Live Activities (ActivityKit)

For a more persistent lock-screen or Dynamic Island experience during navigation, Apple **Live Activities** require ActivityKit, entitlements, and custom native code or a config plugin—not a single Expo toggle. Budget native/Xcode work and device QA before adopting this path. The current release uses local notifications and categories for arrival and drop-off prompts.
