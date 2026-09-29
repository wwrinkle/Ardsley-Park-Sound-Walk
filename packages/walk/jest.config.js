// Plain TypeScript tests of the pure modules (values.ts, metadata.ts); the hooks are left to the apps.
module.exports = {
  testEnvironment: 'node',
  transform: {
    '\\.ts$': [
      'babel-jest',
      { presets: ['@babel/preset-typescript'], plugins: ['@babel/plugin-transform-modules-commonjs'] },
    ],
  },
};
