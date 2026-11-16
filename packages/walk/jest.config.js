// Plain TypeScript tests of the pure modules (values.ts, metadata.ts, playback.ts, weatherService.ts, ...); the hooks
// are left to the apps.
// Strudel and its dependencies are ES modules (.mjs), so they are transformed too. Strudel's bundle reads
// import.meta.url for its clock worker, which the tests never start: importMetaStub.js makes it parse as CommonJS.
module.exports = {
  testEnvironment: 'node',
  transform: {
    '\\.(ts|m?js)$': [
      'babel-jest',
      {
        presets: ['@babel/preset-typescript'],
        plugins: [require.resolve('./importMetaStub'), '@babel/plugin-transform-modules-commonjs'],
      },
    ],
  },
  moduleFileExtensions: ['ts', 'js', 'mjs', 'json'],
  transformIgnorePatterns: [
    '/node_modules/(?!(@strudel|@kabelsalat|@tonaljs|chord-voicings|fraction\\.js|rn-strudel)/)',
  ],
};
