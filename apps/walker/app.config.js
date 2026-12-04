// app.json holds the config; this only adds the web build's base URL when WEB_BASE_URL is set, for hosting the web
// walker in a subfolder (GitHub Pages serves it at /Ardsley-Park-Sound-Walk/: .github/workflows/pages.yml). Expo
// prefixes the bundle's and the bundled assets' URLs with it. The files in public/ need nothing: the code finds them
// relative to the page. Unset (local development, a custom domain), the app is served from the root.
module.exports = ({ config }) =>
  process.env.WEB_BASE_URL
    ? { ...config, experiments: { ...config.experiments, baseUrl: process.env.WEB_BASE_URL } }
    : config;
