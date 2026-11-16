// Babel plugin for the tests (jest.config.js): replaces import.meta with { url: 'file:///' }, so Strudel's bundle parses
// as CommonJS. Its own file because Jest hands the transform options to its workers as JSON, which drops functions.
module.exports = function importMetaStub({ types: t }) {
  return {
    visitor: {
      MetaProperty(path) {
        if (path.node.meta.name === 'import')
          path.replaceWith(t.objectExpression([t.objectProperty(t.identifier('url'), t.stringLiteral('file:///'))]));
      },
    },
  };
};
