// Verbatim copy of superdough's actual processor classes (node_modules/
// superdough/worklets.mjs + helpers.mjs in the parent Sound_Walk project —
// same package the Jest parity tests import from) — the real upstream
// algorithms, not a reimplementation, loaded here as genuine browser
// AudioWorkletProcessors via audioContext.audioWorklet.addModule(). This is
// the reference the whole shim project ports against; the point of this
// file is to let you A/B compare the shim's real-time port against the
// actual thing running for real in a real browser.
//
// Attribution matches the RN app's src/audio/worklets/processors/*.ts
// files: crush/coarse/shape credit dktr0's WebDirt (GPLv3); everything
// else is superdough's own (AGPL, via @strudel/superdough). Superdough
// source: https://codeberg.org/uzu/strudel

const blockSize = 128;
const PI = Math.PI;
const TWO_PI = 2 * PI;
const INVSR = 1 / sampleRate;

const clamp = (num, min, max) => Math.min(Math.max(num, min), max);
const mod = (n, m) => ((n % m) + m) % m;
const frac = (x) => x - Math.floor(x);
const pv = (arr, n) => arr[n] ?? arr[0];

const fast_tanh = (x) => {
  const x2 = x ** 2;
  return (x * (27.0 + x2)) / (27.0 + 9.0 * x2);
};

const applySemitoneDetuneToFrequency = (frequency, detune) => frequency * Math.pow(2, detune / 12);

const getDetuner = (unison, detune) => {
  if (unison < 2) return (_voiceIdx) => 0;
  const scale = detune / (unison - 1);
  const center = detune * 0.5;
  return (voiceIdx) => voiceIdx * scale - center;
};

function polyBlep(phase, dt) {
  dt = Math.min(dt, 1 - dt);
  const invdt = 1 / dt;
  if (phase < dt) {
    phase *= invdt;
    return 2 * phase - phase ** 2 - 1;
  } else if (phase > 1 - dt) {
    phase = (phase - 1) * invdt;
    return phase ** 2 + 2 * phase + 1;
  }
  return 0;
}

const waveshapes = {
  tri(phase, skew = 0.5) {
    const x = 1 - skew;
    if (phase >= skew) return 1 / x - phase / x;
    return phase / skew;
  },
  sine(phase) {
    return Math.sin(TWO_PI * phase) * 0.5 + 0.5;
  },
  ramp(phase) {
    return phase;
  },
  saw(phase) {
    return 1 - phase;
  },
  square(phase, skew = 0.5) {
    if (phase >= skew) return 0;
    return 1;
  },
  custom(phase, values = [0, 1]) {
    const numParts = values.length - 1;
    const currPart = Math.floor(phase * numParts);
    const partLength = 1 / numParts;
    const startVal = clamp(values[currPart], 0, 1);
    const endVal = clamp(values[currPart + 1], 0, 1);
    const slope = (endVal - startVal) / partLength;
    return slope * (phase - partLength * currPart) + startVal;
  },
  sawblep(phase, dt) {
    const v = 2 * phase - 1;
    return v - polyBlep(phase, dt);
  },
};
const waveShapeNames = Object.keys(waveshapes);

// --- distortion algorithms (helpers.mjs) ---
const __squash = (x) => x / (1 + x);
const _mod = (n, m) => ((n % m) + m) % m;
const _scurve = (x, k) => ((1 + k) * x) / (1 + k * Math.abs(x));
const _soft = (x, k) => Math.tanh(x * (1 + k));
const _hard = (x, k) => clamp((1 + k) * x, -1, 1);
const _fold = (x, k) => {
  const y = (1 + 0.5 * k) * x;
  const window = _mod(y + 1, 4);
  return 1 - Math.abs(window - 2);
};
const _sineFold = (x, k) => Math.sin((PI / 2) * _fold(x, k));
const _cubic = (x, k) => {
  const t = __squash(Math.log1p(k));
  const cubic = (x - (t / 3) * x * x * x) / (1 - t / 3);
  return _soft(cubic, k);
};
const _diode = (x, k, asym = false) => {
  const g = 1 + 2 * k;
  const t = __squash(Math.log1p(k));
  const bias = 0.07 * t;
  const pos = _soft(x + bias, 2 * k);
  const neg = _soft(asym ? bias : -x + bias, 2 * k);
  const y = pos - neg;
  const sech = 1 / Math.cosh(g * bias);
  const sech2 = sech * sech;
  const denom = Math.max(1e-8, (asym ? 1 : 2) * g * sech2);
  return _soft(y / denom, k);
};
const _asym = (x, k) => _diode(x, k, true);
const _chebyshev = (x, k) => {
  const kl = 10 * Math.log1p(k);
  let tnm1 = 1;
  let tnm2 = x;
  let tn;
  let y = 0;
  for (let i = 1; i < 64; i++) {
    if (i < 2) {
      y += i == 0 ? tnm1 : tnm2;
      continue;
    }
    tn = 2 * x * tnm1 - tnm2;
    tnm2 = tnm1;
    tnm1 = tn;
    if (i % 2 === 0) {
      y += Math.min((1.3 * kl) / i, 2) * tn;
    }
  }
  return _soft(y, kl / 20);
};
const distortionAlgorithms = {
  scurve: _scurve,
  soft: _soft,
  hard: _hard,
  cubic: _cubic,
  diode: _diode,
  asym: _asym,
  fold: _fold,
  sinefold: _sineFold,
  chebyshev: _chebyshev,
};
const _algoNames = Object.freeze(Object.keys(distortionAlgorithms));
const getDistortionAlgorithm = (algo) => {
  let index = algo;
  if (typeof algo === 'string') {
    index = _algoNames.indexOf(algo);
    if (index === -1) index = 0;
  }
  const name = _algoNames[index % _algoNames.length];
  return distortionAlgorithms[name];
};

class CrushProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'crush', defaultValue: 0 }];
  }
  constructor() {
    super();
    this.started = false;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const hasInput = !(input[0] === undefined);
    if (this.started && !hasInput) return false;
    this.started = hasInput;
    let crush = parameters.crush[0] ?? 8;
    crush = Math.max(1, crush);
    for (let n = 0; n < blockSize; n++) {
      for (let i = 0; i < input.length; i++) {
        const x = Math.pow(2, crush - 1);
        output[i][n] = Math.round(input[i][n] * x) / x;
      }
    }
    return true;
  }
}
registerProcessor('crush-processor', CrushProcessor);

class CoarseProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'coarse', defaultValue: 1 }];
  }
  constructor() {
    super();
    this.started = false;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const hasInput = !(input[0] === undefined);
    if (this.started && !hasInput) return false;
    this.started = hasInput;
    let coarse = parameters.coarse[0] ?? 0;
    coarse = Math.max(1, coarse);
    for (let n = 0; n < blockSize; n++) {
      for (let i = 0; i < input.length; i++) {
        output[i][n] = n % coarse === 0 ? input[i][n] : output[i][n - 1];
      }
    }
    return true;
  }
}
registerProcessor('coarse-processor', CoarseProcessor);

class ShapeProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'shape', defaultValue: 0 },
      { name: 'postgain', defaultValue: 1 },
    ];
  }
  constructor() {
    super();
    this.started = false;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const hasInput = !(input[0] === undefined);
    if (this.started && !hasInput) return false;
    this.started = hasInput;
    let shape = parameters.shape[0];
    shape = shape < 1 ? shape : 1.0 - 4e-10;
    shape = (2.0 * shape) / (1.0 - shape);
    const postgain = Math.max(0.001, Math.min(1, parameters.postgain[0]));
    for (let n = 0; n < blockSize; n++) {
      for (let i = 0; i < input.length; i++) {
        output[i][n] = (((1 + shape) * input[i][n]) / (1 + shape * Math.abs(input[i][n]))) * postgain;
      }
    }
    return true;
  }
}
registerProcessor('shape-processor', ShapeProcessor);

class LadderProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'frequency', defaultValue: 500 },
      { name: 'q', defaultValue: 1 },
      { name: 'drive', defaultValue: 0.69 },
    ];
  }
  constructor() {
    super();
    this.started = false;
    this.p0 = [0, 0];
    this.p1 = [0, 0];
    this.p2 = [0, 0];
    this.p3 = [0, 0];
    this.p32 = [0, 0];
    this.p33 = [0, 0];
    this.p34 = [0, 0];
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const hasInput = !(input[0] === undefined);
    if (this.started && !hasInput) return false;
    this.started = hasInput;
    const resonance = parameters.q[0];
    const drive = clamp(Math.exp(parameters.drive[0]), 0.1, 2000);
    let cutoff = parameters.frequency[0];
    cutoff = cutoff * TWO_PI * INVSR;
    cutoff = cutoff > 1 ? 1 : cutoff;
    const k = Math.min(8, resonance * 0.13);
    const makeupgain = (1 / drive) * Math.min(1.75, 1 + k);
    for (let n = 0; n < blockSize; n++) {
      for (let i = 0; i < input.length; i++) {
        const out = this.p3[i] * 0.360891 + this.p32[i] * 0.41729 + this.p33[i] * 0.177896 + this.p34[i] * 0.0439725;
        this.p34[i] = this.p33[i];
        this.p33[i] = this.p32[i];
        this.p32[i] = this.p3[i];
        this.p0[i] += (fast_tanh(input[i][n] * drive - k * out) - fast_tanh(this.p0[i])) * cutoff;
        this.p1[i] += (fast_tanh(this.p0[i]) - fast_tanh(this.p1[i])) * cutoff;
        this.p2[i] += (fast_tanh(this.p1[i]) - fast_tanh(this.p2[i])) * cutoff;
        this.p3[i] += (fast_tanh(this.p2[i]) - fast_tanh(this.p3[i])) * cutoff;
        output[i][n] = out * makeupgain;
      }
    }
    return true;
  }
}
registerProcessor('ladder-processor', LadderProcessor);

class DistortProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'distort', defaultValue: 0 },
      { name: 'postgain', defaultValue: 1 },
    ];
  }
  constructor({ processorOptions }) {
    super();
    this.started = false;
    this.algorithm = getDistortionAlgorithm(processorOptions.algorithm);
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const hasInput = !(input[0] === undefined);
    if (this.started && !hasInput) return false;
    this.started = hasInput;
    for (let n = 0; n < blockSize; n++) {
      const postgain = clamp(pv(parameters.postgain, n), 0.001, 1);
      const shape = Math.expm1(pv(parameters.distort, n));
      for (let ch = 0; ch < input.length; ch++) {
        const x = input[ch][n];
        output[ch][n] = postgain * this.algorithm(x, shape);
      }
    }
    return true;
  }
}
registerProcessor('distort-processor', DistortProcessor);

class LFOProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'begin', defaultValue: 0 },
      { name: 'time', defaultValue: 0 },
      { name: 'end', defaultValue: 0 },
      { name: 'frequency', defaultValue: 0.5 },
      { name: 'skew', defaultValue: 0.5 },
      { name: 'depth', defaultValue: 1 },
      { name: 'phaseoffset', defaultValue: 0 },
      { name: 'shape', defaultValue: 0 },
      { name: 'curve', defaultValue: 1 },
      { name: 'dcoffset', defaultValue: 0 },
      { name: 'min', defaultValue: -1e9 },
      { name: 'max', defaultValue: 1e9 },
    ];
  }
  constructor() {
    super();
    this.phase;
  }
  incrementPhase(dt) {
    this.phase += dt;
    if (this.phase > 1.0) this.phase = this.phase - 1;
  }
  process(_inputs, outputs, parameters) {
    const begin = parameters['begin'][0];
    const end = parameters['end'][0];
    if (currentTime >= end) return false;
    if (currentTime <= begin) return true;
    const output = outputs[0];
    const frequency = parameters['frequency'][0];
    const time = parameters['time'][0];
    const depth = parameters['depth'][0];
    const skew = parameters['skew'][0];
    const phaseoffset = parameters['phaseoffset'][0];
    const curve = parameters['curve'][0];
    const dcoffset = parameters['dcoffset'][0];
    const min = parameters['min'][0];
    const max = parameters['max'][0];
    const shape = waveShapeNames[parameters['shape'][0]];
    const bs = output[0].length ?? 0;
    if (this.phase == null) this.phase = frac(time * frequency + phaseoffset);
    const dt = frequency * INVSR;
    for (let n = 0; n < bs; n++) {
      for (let i = 0; i < output.length; i++) {
        let modval = (waveshapes[shape](this.phase, skew) + dcoffset) * depth;
        modval = Math.pow(modval, curve);
        output[i][n] = clamp(modval, min, max);
      }
      this.incrementPhase(dt);
    }
    return true;
  }
}
registerProcessor('lfo-processor', LFOProcessor);

class EnvelopeProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'begin', defaultValue: 0 },
      { name: 'end', defaultValue: 0 },
      { name: 'attack', defaultValue: 0.005, minValue: 0 },
      { name: 'decay', defaultValue: 0.14, minValue: 0 },
      { name: 'sustain', defaultValue: 0, minValue: 0, maxValue: 1 },
      { name: 'release', defaultValue: 0.1, minValue: 0 },
      { name: 'attackCurve', defaultValue: 0, minValue: -1, maxValue: 1 },
      { name: 'decayCurve', defaultValue: 0, minValue: -1, maxValue: 1 },
      { name: 'releaseCurve', defaultValue: 0, minValue: -1, maxValue: 1 },
      { name: 'depth', defaultValue: 1 },
      { name: 'min', defaultValue: -1e9 },
      { name: 'max', defaultValue: 1e9 },
      { name: 'retrigger', defaultValue: 1, minValue: 0, maxValue: 1 },
    ];
  }
  constructor() {
    super();
    this.val = 0;
    this.segIdx = 0;
    this.state = 0;
    this.beginTime = 0;
    this.endTime = 0;
    this.attackStart = 0;
  }
  _warp(phase, curvature, strength = 8) {
    if (phase === 0 || phase === 1) return phase;
    if (curvature > 0) {
      const exp = 1 + strength * curvature;
      return 1 - Math.pow(1 - phase, exp);
    } else {
      const exp = 1 - strength * curvature;
      return Math.pow(phase, exp);
    }
  }
  _advance(start, target, time, curvature) {
    if (time === 0 || start === target) {
      this.val = target;
    } else {
      const phase = Math.min(1, (currentTime - this.beginTime) / time);
      const phaseWarped = this._warp(phase, curvature);
      this.val = start + (target - start) * phaseWarped;
    }
  }
  process(_inputs, outputs, params) {
    const begin = params['begin'][0];
    const end = params['end'][0];
    if (currentTime >= end) return false;
    if (currentTime <= begin) return true;
    const out = outputs[0][0];
    const retrigger = pv(params.retrigger, 0) >= 0.5;
    if (begin !== this.beginTime && (this.state === 0 || retrigger)) {
      this.beginTime = begin;
      this.state = 1;
      this.endTime = pv(params.end, 0);
      this.attackStart = this.val;
    }
    const susTime = this.endTime - this.beginTime;
    for (let i = 0; i < out.length; i++) {
      const attack = pv(params.attack, i);
      const decay = pv(params.decay, i);
      const sustain = pv(params.sustain, i);
      const release = pv(params.release, i);
      const aCurve = pv(params.attackCurve, i);
      const dCurve = pv(params.decayCurve, i);
      const rCurve = pv(params.releaseCurve, i);
      const depth = pv(params.depth, i);
      const min = pv(params.min, i);
      const max = pv(params.max, i);
      const states = [
        { time: Number.POSITIVE_INFINITY, start: 0, target: 0 },
        { time: attack, start: this.attackStart, target: 1, curve: aCurve },
        { time: attack + decay, start: 1, target: sustain, curve: dCurve },
        { time: susTime, start: sustain, target: sustain },
        { time: susTime + release, start: sustain, target: 0, curve: rCurve },
      ];
      let { time, start, target, curve } = states[this.state];
      this._advance(start, target, time, curve);
      while (currentTime - this.beginTime >= time) {
        this.state = (this.state + 1) % states.length;
        time = states[this.state].time;
      }
      out[i] = clamp(this.val * depth, min, max);
    }
    return true;
  }
}
registerProcessor('envelope-processor', EnvelopeProcessor);

class TransientProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [];
  }
  constructor(options) {
    super();
    const timeToCoeff = (t) => 1 - Math.exp(-INVSR / t);
    this.gainCoeff = timeToCoeff(0.2);
    this.avgGain = 1;
    let {
      attackTime = 0.003,
      sustainTime = 0.08,
      attack = 0,
      sustain = 0,
      sensitivity = 0.1,
      mix = 1,
      begin = 0,
      end = 0,
    } = options.processorOptions;
    attackTime = clamp(attackTime, 0.0005, 0.05);
    sustainTime = clamp(sustainTime, 0.01, 0.5);
    this.attackCoeff = timeToCoeff(attackTime);
    this.sustainCoeff = timeToCoeff(sustainTime);
    this.attackAmt = clamp(attack, -1, 1);
    this.sustainAmt = clamp(sustain, -1, 1);
    this.scaling = 0.5 + 5 * clamp(sensitivity, 0, 1);
    this.mix = clamp(mix, 0, 1);
    this.begin = begin;
    this.end = end;
    this.attackEnv = new Float32Array(2);
    this.sustainEnv = new Float32Array(2);
  }
  process(inputs, outputs, _params) {
    const input = inputs[0];
    const output = outputs[0];
    if (currentTime >= this.end) return false;
    if (currentTime <= this.begin) return true;
    const lerp = (a, b, n) => n * (b - a) + a;
    const dbToLin = (db) => Math.pow(10, db / 20);
    const channels = input.length;
    if (channels > this.attackEnv.length) {
      this.attackEnv = new Float32Array(channels);
      this.sustainEnv = new Float32Array(channels);
    }
    let avgGain = this.avgGain;
    for (let ch = 0; ch < channels; ch++) {
      let attEnv = this.attackEnv[ch];
      let susEnv = this.sustainEnv[ch];
      for (let n = 0; n < blockSize; n++) {
        const sample = input[ch][n];
        const x = Math.abs(sample);
        attEnv = lerp(attEnv, x, this.attackCoeff);
        susEnv = lerp(susEnv, x, this.sustainCoeff);
        const peakiness = clamp((this.scaling * (attEnv - susEnv)) / (susEnv + 1e-6), -1.5, 1.5);
        const attScale = peakiness > 0 ? peakiness : 0;
        const susScale = peakiness < 0 ? -peakiness : 0;
        const attackGain = dbToLin(this.attackAmt * attScale * 18);
        const sustainGain = dbToLin(this.sustainAmt * susScale * 36);
        const gain = clamp(attackGain * sustainGain, 0, 8);
        avgGain = lerp(avgGain, gain, this.gainCoeff);
        const makeup = avgGain > 1e-3 ? 1 / avgGain : 1;
        const wet = sample * gain * makeup;
        let y = lerp(sample, wet, this.mix);
        y /= 1 + Math.abs(y);
        output[ch][n] = y;
      }
      this.attackEnv[ch] = attEnv;
      this.sustainEnv[ch] = susEnv;
    }
    this.avgGain = avgGain;
    return true;
  }
}
registerProcessor('transient-processor', TransientProcessor);

class PulseOscillatorProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phi = -PI;
    this.Y0 = 0;
    this.Y1 = 0;
    this.PW = PI;
    this.B = 2.3;
    this.dphif = 0;
    this.envf = 0;
  }
  static get parameterDescriptors() {
    return [
      { name: 'begin', defaultValue: 0, max: Number.POSITIVE_INFINITY, min: 0 },
      { name: 'end', defaultValue: 0, max: Number.POSITIVE_INFINITY, min: 0 },
      { name: 'frequency', defaultValue: 440, min: Number.EPSILON },
      { name: 'detune', defaultValue: 0, min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY },
      { name: 'pulsewidth', defaultValue: 1, min: 0, max: Number.POSITIVE_INFINITY },
    ];
  }
  process(inputs, outputs, params) {
    if (this.disconnected) return false;
    if (currentTime <= params.begin[0]) return true;
    if (currentTime >= params.end[0]) return false;
    const output = outputs[0];
    let env = 1,
      dphi;
    for (let i = 0; i < (output[0].length ?? 0); i++) {
      const pw = (1 - clamp(pv(params.pulsewidth, i), -0.99, 0.99)) * PI;
      const detune = pv(params.detune, i);
      const freq = applySemitoneDetuneToFrequency(pv(params.frequency, i), detune / 100);
      dphi = freq * TWO_PI * INVSR;
      this.dphif += 0.1 * (dphi - this.dphif);
      env *= 0.9998;
      this.envf += 0.1 * (env - this.envf);
      this.B = 2.3 * (1 - 0.0001 * freq);
      if (this.B < 0) this.B = 0;
      this.phi += this.dphif;
      if (this.phi >= PI) this.phi -= TWO_PI;
      let out0 = Math.cos(this.phi + this.B * this.Y0);
      this.Y0 = 0.5 * (out0 + this.Y0);
      let out1 = Math.cos(this.phi + this.B * this.Y1 + pw);
      this.Y1 = 0.5 * (out1 + this.Y1);
      for (let o = 0; o < output.length; o++) {
        output[o][i] = 0.15 * (out0 - out1) * this.envf;
      }
    }
    return true;
  }
}
registerProcessor('pulse-oscillator', PulseOscillatorProcessor);

class SuperSawOscillatorProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.port.onmessage = (e) => {
      const { type, payload } = e.data || {};
      if (type === 'initialize') this.initialize(payload);
    };
    this.initialize();
  }
  initialize(_options) {
    this.phase = [];
  }
  static get parameterDescriptors() {
    return [
      { name: 'begin', defaultValue: -1, max: Number.POSITIVE_INFINITY, min: -1 },
      { name: 'end', defaultValue: -1, max: Number.POSITIVE_INFINITY, min: -1 },
      { name: 'frequency', defaultValue: 440, min: Number.EPSILON },
      { name: 'panspread', defaultValue: 0.4, min: 0, max: 1 },
      { name: 'freqspread', defaultValue: 0.2, min: 0 },
      { name: 'detune', defaultValue: 0, min: 0 },
      { name: 'voices', defaultValue: 5, min: 1, automationRate: 'k-rate' },
    ];
  }
  process(_input, outputs, params) {
    const begin = params.begin[0];
    const end = params.end[0];
    const beginDefined = begin >= 0;
    const endDefined = end >= 0;
    const shouldTerminate = endDefined && currentTime >= end + 0.5;
    const ended = endDefined && currentTime >= end;
    const notStarted = currentTime <= begin;
    if (shouldTerminate) return false;
    else if (ended || notStarted || !beginDefined) return true;
    const output = outputs[0];
    const voices = params.voices[0];
    for (let i = 0; i < output[0].length; i++) {
      const detune = pv(params.detune, i);
      const freqspread = pv(params.freqspread, i);
      const panspread = pv(params.panspread, i) * 0.5 + 0.5;
      let gainL = Math.sqrt(1 - panspread);
      let gainR = Math.sqrt(panspread);
      let freq = pv(params.frequency, i);
      freq = applySemitoneDetuneToFrequency(freq, detune / 100);
      const detuner = getDetuner(voices, freqspread);
      for (let n = 0; n < voices; n++) {
        const freqVoice = applySemitoneDetuneToFrequency(freq, detuner(n));
        const dt = frac(freqVoice * INVSR);
        this.phase[n] = this.phase[n] ?? Math.random();
        const v = waveshapes.sawblep(this.phase[n], dt);
        output[0][i] += v * gainL;
        output[1][i] += v * gainR;
        let pn = this.phase[n] + dt;
        if (pn >= 1.0) pn -= 1.0;
        this.phase[n] = pn;
        const tmp = gainL;
        gainL = gainR;
        gainR = tmp;
      }
    }
    return true;
  }
}
registerProcessor('supersaw-oscillator', SuperSawOscillatorProcessor);

class TwoPoleFilter {
  s0 = 0;
  s1 = 0;
  update(s, cutoff, resonance = 0) {
    resonance = clamp(resonance, 0, 1);
    cutoff = clamp(cutoff, 0, sampleRate / 2 - 1);
    const c = clamp(2 * Math.sin(cutoff * PI * INVSR), 0, 1.14);
    const r = Math.pow(0.5, 8 * resonance + 1);
    const mrc = 1 - r * c;
    this.s0 = mrc * this.s0 - c * this.s1 + c * s; // bpf
    this.s1 = mrc * this.s1 + c * this.s0; // lpf
    return this.s1; // return lpf by default
  }
}

class DJFProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'value', defaultValue: 0.5 }];
  }

  constructor() {
    super();
    this.filters = [new TwoPoleFilter(), new TwoPoleFilter()];
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];

    const hasInput = !(input[0] === undefined);
    this.started = hasInput;

    const value = clamp(parameters.value[0], 0, 1);
    let filterType = 'none';
    let cutoff;
    let v = 1;
    if (value > 0.51) {
      filterType = 'hipass';
      v = (value - 0.5) * 2;
    } else if (value < 0.49) {
      filterType = 'lopass';
      v = value * 2;
    }
    cutoff = Math.pow(v * 11, 4);

    for (let i = 0; i < input.length; i++) {
      for (let n = 0; n < blockSize; n++) {
        if (filterType == 'none') {
          output[i][n] = input[i][n];
        } else {
          this.filters[i].update(input[i][n], cutoff, 0.1);
          if (filterType === 'lopass') {
            output[i][n] = this.filters[i].s1;
          } else if (filterType === 'hipass') {
            output[i][n] = input[i][n] - this.filters[i].s1;
          } else {
            output[i][n] = input[i][n];
          }
        }
      }
    }
    return true;
  }
}
registerProcessor('djf-processor', DJFProcessor);
