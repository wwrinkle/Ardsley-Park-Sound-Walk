// app.json holds the config; this adds what needs a comment or the environment.

// The app's ID in the stores, on Android (package) and iOS (bundle identifier). It can't change once the app is
// published: Google Play and App Store Connect tie the listing, its reviews and every update to it, and a different
// ID is a different app, whose users would have to reinstall. Before the first upload it can still change freely,
// except that a phone treats a build with a new ID as a new app (reinstall; its saved data stays with the old one).
// Reverse-domain form, lower case, no hyphens (Android allows none). This uses the GitHub Pages domain the project
// is published at (wwrinkle.github.io); a domain bought later doesn't need it to change.
const APP_ID = 'io.github.wwrinkle.ardsleyparksoundwalk';

// WEB_BASE_URL is the web build's base URL, for hosting the web walker in a subfolder (GitHub Pages serves it at
// /Ardsley-Park-Sound-Walk/: .github/workflows/pages.yml). Expo prefixes the bundle's and the bundled assets' URLs
// with it. The files in public/ need nothing: the code finds them relative to the page. Unset (local development, a
// custom domain), the app is served from the root.
module.exports = ({ config }) => ({
  ...config,
  ios: { ...config.ios, bundleIdentifier: APP_ID },
  android: { ...config.android, package: APP_ID },
  ...(process.env.WEB_BASE_URL && {
    experiments: { ...config.experiments, baseUrl: process.env.WEB_BASE_URL },
  }),
});
