// Tone.js in the unit tests, so a zone's code can run without an audio context. Nothing here is written per Tone
// class or method: any export, property or call returns another inert stub, so it never needs updating when a zone
// uses more of Tone. Whether a zone calls Tone correctly is the typecheck's job (it reads Tone's type definitions);
// how a zone sounds is checked in the zone preview.
//
// A stub used as a number is 0 (a transport at 0 s, a buffer 0 s long, a sample rate of 0). It isn't a promise (no
// `then`), so awaiting one doesn't hang.
function stub() {
  const values = new Map();
  return new Proxy(function () {}, {
    get(_, key) {
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === 'then' || typeof key === 'symbol') return undefined;
      if (!values.has(key)) values.set(key, stub());
      return values.get(key);
    },
    set(_, key, value) {
      values.set(key, value);
      return true;
    },
    apply: () => stub(),
    construct: () => stub(),
  });
}

const tone = stub();
// So `import * as Tone from 'tone'` takes this as the module itself.
tone.__esModule = true;
module.exports = tone;
