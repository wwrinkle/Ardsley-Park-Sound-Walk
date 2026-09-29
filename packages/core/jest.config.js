// Plain TypeScript tests, no React Native preset: core has no React Native imports.
module.exports = {
  testEnvironment: 'node',
  transform: {
    '\\.ts$': [
      'babel-jest',
      { presets: ['@babel/preset-typescript'], plugins: ['@babel/plugin-transform-modules-commonjs'] },
    ],
  },
};
