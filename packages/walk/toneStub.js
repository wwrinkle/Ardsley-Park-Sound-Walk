// Tone.js in the unit tests: every class is an inert node, so a zone's code can run without an audio context. How a zone
// sounds is checked in the zone preview.
class StubNode {
  gain = {};
  frequency = {};
  detune = {};
  amplitude = { linearRampTo: () => this.amplitude };
  connect() {
    return this;
  }
  chain() {
    return this;
  }
  start() {
    return this;
  }
  stop() {
    return this;
  }
  fromArray() {
    return this;
  }
  triggerAttackRelease() {
    return this;
  }
  dispose() {
    return this;
  }
}

module.exports = new Proxy(
  {
    __esModule: true,
    getContext: () => ({ sampleRate: 8000, currentTime: 0, setTimeout: () => 0 }),
    getTransport: () => ({
      seconds: 0,
      ticks: 0,
      getSecondsAtTime: () => 0,
      getTicksAtTime: () => 0,
      toTicks: () => 768,
    }),
    getToneSetup: () => ({ context: {} }),
  },
  { get: (target, key) => (key in target ? target[key] : /^[A-Z]/.test(String(key)) ? StubNode : undefined) },
);
