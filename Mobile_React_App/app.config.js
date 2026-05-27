/**
 * Extends app.json with Google Maps keys for native Android/iOS builds.
 * Expo Go bundles its own Maps key; dev-client and store builds need these.
 *
 * Set before prebuild / EAS build:
 *   GOOGLE_MAPS_ANDROID_API_KEY — Maps SDK for Android (package + SHA-1 in Cloud Console)
 *   GOOGLE_MAPS_IOS_API_KEY     — optional; Maps SDK for iOS if using Google on iOS
 *
 * EAS: Project → Secrets → add the same variable names for each build profile.
 */
const { expo } = require('./app.json')

const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? ''
const iosMapsKey =
  process.env.GOOGLE_MAPS_IOS_API_KEY ?? process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? ''

const android = { ...expo.android }
if (androidMapsKey) {
  android.config = {
    ...(android.config ?? {}),
    googleMaps: { apiKey: androidMapsKey },
  }
}

const ios = { ...expo.ios }
if (iosMapsKey) {
  ios.config = {
    ...(ios.config ?? {}),
    googleMapsApiKey: iosMapsKey,
  }
}

module.exports = {
  expo: {
    ...expo,
    android,
    ios,
  },
}
