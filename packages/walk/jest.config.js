// Plain TypeScript tests of the pure modules (values.ts, metadata.ts, playback.ts); the hooks are left to the apps.
// Strudel and its dependencies are ES modules (.mjs), so they are transformed too. Strudel's bundle reads
// import.meta.url for its clock worker, which the tests never start: importMetaStub makes it parse as CommonJS.
function importMetaStub({ types: t }) {
  return {
    visitor: {
      MetaProperty(path) {
        if (path.node.meta.name === 'import') path.replaceWith(t.objectExpression([t.objectProperty(t.identifier('url'), t.stringLiteral('file:///'))]));
      },
    },
  };
}

module.exports = {
  testEnvironment: 'node',
  transform: {
    '\\.(ts|m?js)$': [
      'babel-jest',
      { presets: ['@babel/preset-typescript'], plugins: [importMetaStub, '@babel/plugin-transform-modules-commonjs'] },
    ],
  },
  moduleFileExtensions: ['ts', 'js', 'mjs', 'json'],
  transformIgnorePatterns: ['/node_modules/(?!(@strudel|@kabelsalat|fraction\\.js)/)'],
};
