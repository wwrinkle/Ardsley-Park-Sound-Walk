// Plain TypeScript tests of the pure modules (values.ts, metadata.ts, playback.ts, weatherService.ts, ...); the hooks
// and the Tone.js engine (tonePlayback.ts) are left to the apps.
module.exports = {
  testEnvironment: 'node',
  transform: {
    '\\.(ts|m?js)$': [
      'babel-jest',
      {
        presets: ['@babel/preset-typescript'],
        plugins: ['@babel/plugin-transform-modules-commonjs'],
      },
    ],
  },
  moduleFileExtensions: ['ts', 'js', 'mjs', 'json'],
  moduleNameMapper: {
    '^tone$': '<rootDir>/toneStub.js',
    '^rn-web-audio-compat/tone$': '<rootDir>/toneStub.js',
  },
};
