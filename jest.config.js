// jest-expo's preset only registers a babel transform for \.[jt]sx?$, so
// superdough's .mjs files (needed for parity tests against its real
// processor classes — see src/audio/worklets/processors/__tests__/) are
// left completely untransformed and fail on the bare `import` syntax. Reuse
// the exact same babel-jest transformer + options the preset already wires
// up for .ts/.tsx, just under an .mjs key too, rather than re-deriving
// babel options by hand.
const jestPreset = require('jest-expo/jest-preset');

const babelJestForJsTs = jestPreset.transform['\\.[jt]sx?$'];
jestPreset.transform['\\.mjs$'] = babelJestForJsTs;

module.exports = {
  ...jestPreset,
  setupFiles: [...(jestPreset.setupFiles ?? []), '<rootDir>/jest.setup.js'],
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|superdough|@kabelsalat))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
};
