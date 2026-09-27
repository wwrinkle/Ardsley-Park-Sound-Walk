// PROOF-OF-LIFE ONLY — real Strudel/@strudel packages running unmodified in
// a real browser, no RN shim involved at all. This is the "does the real
// pattern engine + superdough pipeline actually work the way the docs say"
// sanity check before attempting the React Native port — isolates "is our
// usage correct" from "does the RN shim integration work" (the RN side has
// its own shim/install-order concerns, none of which apply here).
//
// Minimal wiring taken directly from @strudel/webaudio's own README
// example, not guessed at.

import { repl, note, s as sound, evaluate } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { initAudioOnFirstClick, getAudioContext, webaudioOutput } from '@strudel/webaudio';
import { registerSynthSounds, resetGlobalEffects, samples } from 'superdough';

miniAllStrings();
// Without this, .s("sawtooth") (and every other basic waveform name) throws
// "sound sawtooth not found! Is it loaded?" — confirmed by actually running
// this in the browser. Real Strudel apps call this as part of their own
// setup; our minimal wiring (taken from @strudel/webaudio's README example)
// didn't include it, since the README skips this step too.
registerSynthSounds();

interface StrudelScheduler {
  setPattern: (pattern: unknown) => void;
  start: () => void;
  stop: () => void;
}

// One shared scheduler across both demo buttons — see strudelSetup.ts's
// matching comment for why (real Strudel usage is one engine with a
// switchable pattern, not one engine per pattern).
let scheduler: StrudelScheduler | null = null;
let activeDemo: string | null = null;
let sampleBankLoaded = false;

function ensureScheduler(): StrudelScheduler {
  initAudioOnFirstClick();
  const ctx = getAudioContext();

  if (!scheduler) {
    const { scheduler: s } = repl({
      defaultOutput: webaudioOutput,
      getTime: () => ctx.currentTime,
    });
    scheduler = s as StrudelScheduler;
  }

  return scheduler;
}

// The REAL default sample set strudel.cc itself loads, sequentially — see
// strudelSetup.ts's matching comment for the full trace. Factored out once
// a second demo (the transient-shaper effect demo, which needs a real drum
// sample to actually demonstrate an attack transient) also needed it.
async function ensureSampleBankLoaded(): Promise<void> {
  if (sampleBankLoaded) {
    return;
  }
  const doughSamplesBase = 'https://raw.githubusercontent.com/felixroos/dough-samples/main/';
  for (const manifest of ['tidal-drum-machines.json', 'piano.json', 'Dirt-Samples.json', 'EmuSP12.json', 'vcsl.json', 'mridangam.json']) {
    await samples(`${doughSamplesBase}${manifest}`);
  }
  sampleBankLoaded = true;
}

export function setupStrudelTest(): void {
  const button = document.createElement('button');
  button.className = 'card';
  button.innerHTML = `
    <div class="card-header">
      <span class="card-label">Real Strudel Pattern (proof of life)</span>
      <span class="badge">strudel</span>
    </div>
    <div class="card-description">note("c3 eb3 g3 c4").s("sawtooth").cutoff(800) — real @strudel/core + @strudel/webaudio + superdough, unmodified, playing in the real browser. .room() removed after a confirmed native SIGSEGV crash on mobile in react-native-audio-api's ConvolverNode — see the effect demos below for reverb's status. Click again to stop.</div>
  `;

  button.addEventListener('click', () => {
    void (async () => {
      const s = ensureScheduler();

      if (activeDemo === 'synth') {
        s.stop();
        activeDemo = null;
        button.classList.remove('playing');
        return;
      }

      const pattern = (note('c3 eb3 g3 c4') as { s: (s: string) => { cutoff: (n: number) => unknown } })
        .s('sawtooth')
        .cutoff(800);

      s.setPattern(pattern);
      resetGlobalEffects();
      s.start();
      activeDemo = 'synth';
      button.classList.add('playing');
    })().catch((err) => console.error('[STRUDEL]', err));
  });

  const container = document.getElementById('demos')!;
  container.appendChild(button);
}

export function setupStrudelEffectSurfaceTest(): void {
  const button = document.createElement('button');
  button.className = 'card';
  button.innerHTML = `
    <div class="card-header">
      <span class="card-label">Real Strudel Effect Surface Test</span>
      <span class="badge">strudel</span>
    </div>
    <div class="card-description">.cutoff(2000).pan(0.2).phaser(4).phaserdepth(0.8).vowel("a").tremolo(6).compressor(...) — exercises native-primitive effects (filter, pan, phaser, vowel, tremolo, compressor) through a real pattern for the first time, not just isolated demo buttons. Click again to stop.</div>
  `;

  button.addEventListener('click', () => {
    void (async () => {
      const s = ensureScheduler();

      if (activeDemo === 'effects') {
        s.stop();
        activeDemo = null;
        button.classList.remove('playing');
        return;
      }

      const pattern = note('c3 eb3 g3 c4')
        .s('sawtooth')
        .cutoff(2000)
        .pan(0.2)
        .phaser(4)
        .phaserdepth(0.8)
        .vowel('a')
        .tremolo(6)
        .compressor('-20:20:10:.002:.02');

      s.setPattern(pattern);
      resetGlobalEffects();
      s.start();
      activeDemo = 'effects';
      button.classList.add('playing');
    })().catch((err) => console.error('[STRUDEL]', err));
  });

  const container = document.getElementById('demos')!;
  container.appendChild(button);
}

export function setupStrudelEvaluateTest(): void {
  const button = document.createElement('button');
  button.className = 'card';
  button.innerHTML = `
    <div class="card-header">
      <span class="card-label">Real Strudel evaluate() Test</span>
      <span class="badge">strudel</span>
    </div>
    <div class="card-description">evaluate('note("c3 eb3 g3 c4").s("sawtooth").cutoff(800)') — turns a raw pattern-code STRING into a running pattern via @strudel/core's real eval, not a direct JS API call like every other demo here. Real browsers always support this; mirrors strudelSetup.ts's matching RN demo, which is the one actually testing whether Hermes does too. Click again to stop.</div>
  `;

  button.addEventListener('click', () => {
    void (async () => {
      const s = ensureScheduler();

      if (activeDemo === 'evaluate') {
        s.stop();
        activeDemo = null;
        button.classList.remove('playing');
        return;
      }

      // evaluate() runs the code via Function(body)(), which evaluates in
      // global scope -- note/s need to be real globals for the code
      // string to reference them by name, same as strudelSetup.ts's
      // matching comment explains.
      (window as unknown as Record<string, unknown>).note = note;
      (window as unknown as Record<string, unknown>).s = sound;

      const { pattern } = (await evaluate('note("c3 eb3 g3 c4").s("sawtooth").cutoff(800)')) as { pattern: unknown };
      s.setPattern(pattern);
      resetGlobalEffects();
      s.start();
      activeDemo = 'evaluate';
      button.classList.add('playing');
    })().catch((err) => console.error('[STRUDEL]', err));
  });

  const container = document.getElementById('demos')!;
  container.appendChild(button);
}

interface EffectDemo {
  id: string;
  label: string;
  description: string;
  buildPattern: () => unknown | Promise<unknown>;
}

// One real-Strudel-pattern demo per effect, isolated — mirrors
// strudelSetup.ts's effectDemos exactly, see that file's matching comment
// for the full reasoning (the combined test above reported "very faint
// and clipped" on mobile; isolating each effect is the only way to tell
// a real per-effect bug apart from six gain-affecting effects just
// legitimately stacking). .room() deliberately excluded — confirmed to
// crash the app natively on mobile.
const effectDemos: EffectDemo[] = [
  {
    id: 'effect-cutoff',
    label: 'Cutoff (lowpass)',
    description: '.cutoff(1200) — BiquadFilter lowpass.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').cutoff(1200),
  },
  {
    id: 'effect-hcutoff',
    label: 'Highpass',
    description: '.hcutoff(800) — BiquadFilter highpass.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').hcutoff(800),
  },
  {
    id: 'effect-bandf',
    label: 'Bandpass',
    description: '.bandf(1000).bandq(6) — BiquadFilter bandpass.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').bandf(1000).bandq(6),
  },
  {
    id: 'effect-vowel',
    label: 'Vowel Filter',
    description: '.vowel("a") — superdough\'s BaseAudioContext.prototype.createVowelFilter patch.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').vowel('a'),
  },
  {
    id: 'effect-tremolo',
    label: 'Tremolo',
    description: '.tremolo(6).tremolodepth(0.8) — GainNode amplitude-modulated by an LFO.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').tremolo(6).tremolodepth(0.8),
  },
  {
    id: 'effect-compressor',
    label: 'Compressor',
    description: '.compressor("-20:20:10:.002:.02") — real DynamicsCompressorNode.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').compressor('-20:20:10:.002:.02'),
  },
  {
    id: 'effect-pan',
    label: 'Pan',
    description: '.pan("0.1 0.9 0.1 0.9") — StereoPannerNode, alternating hard left/right per note.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').pan('0.1 0.9 0.1 0.9'),
  },
  {
    id: 'effect-phaser',
    label: 'Phaser',
    description: '.phaser(4).phaserdepth(0.8) — a chain of BiquadFilters swept by an LFO.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').phaser(4).phaserdepth(0.8),
  },
  {
    id: 'effect-crush',
    label: 'Crush (via pattern)',
    description: '.crush(4) — crush-processor worklet, via a real pattern chain method.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').crush(4),
  },
  {
    id: 'effect-coarse',
    label: 'Coarse (via pattern)',
    description: '.coarse(8) — coarse-processor worklet, via a real pattern chain method.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').coarse(8),
  },
  {
    id: 'effect-shape',
    label: 'Shape (via pattern)',
    description: '.shape(0.5) — shape-processor worklet, via a real pattern chain method.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').shape(0.5),
  },
  {
    id: 'effect-distort',
    label: 'Distort (via pattern)',
    description: '.distort(0.6) — distort-processor worklet, via a real pattern chain method.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').distort(0.6),
  },
  {
    id: 'effect-delay',
    label: 'Delay (via pattern)',
    description: '.delay(0.5).delaytime(0.25).delayfeedback(0.5) — via a real pattern chain method.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').delay(0.5).delaytime(0.25).delayfeedback(0.5),
  },
  {
    id: 'effect-djf',
    label: 'DJ Filter (via pattern)',
    description:
      '.djf("0.9 0.5 0.1 0.5") — swept bright -> bypass -> muffled -> bypass across the 4 notes so there\'s something to compare against.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').djf('0.9 0.5 0.1 0.5'),
  },
  {
    id: 'effect-distort-fold',
    label: 'Distort fold (reference)',
    description: '.distort("3:0.6:fold") — fold algorithm, browser reference for the mobile native-vs-JS comparison.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').distort('3:0.6:fold'),
  },
  {
    id: 'stress-distort',
    label: 'Stress: 6-note chord + distort (reference)',
    description: 'Six-voice chord through distort, browser reference for the mobile stress demos.',
    buildPattern: () => note('<[c3,eb3,g3,bb3,d4,f4] [ab2,c3,eb3,g3,bb3,d4]>').s('sawtooth').distort(0.6),
  },
  {
    id: 'effect-transient',
    label: 'Transient Shaper (via pattern)',
    description:
      's("bd*4").transient("1:-1") — a sustained sawtooth arpeggio barely has an attack transient to shape, so this uses a real drum sample instead (needs the same sample bank as the Sample Pattern demo), with a sharp contrast: attack boosted hard, sustain pulled down. transsustain is NOT a separate chainable method; the mini-notation colon form passes both values together, same convention as the compressor demo above.',
    buildPattern: async () => {
      await ensureSampleBankLoaded();
      return sound('bd*4').transient('1:-1');
    },
  },
  {
    id: 'effect-room',
    label: 'Reverb (EXPERIMENTAL)',
    description:
      'note("c3 eb3 g3 c4").s("sawtooth").room(0.6) — EXPERIMENTAL on mobile. .room() was removed from every demo because it produced silence and then a native ConvolverNode SIGSEGV (upstream bugs, PRs #1308/#1309). The silence may have been the fan-out bug fixed since (reverb is fed by the same send tap as delay), so this button re-tests it. If the app crashes, it is the upstream ConvolverNode bug; leave reverb disabled.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').room(0.6),
  },
];

export function setupStrudelEffectDemos(): void {
  const container = document.getElementById('demos')!;

  for (const demo of effectDemos) {
    const button = document.createElement('button');
    button.className = 'card';
    button.innerHTML = `
      <div class="card-header">
        <span class="card-label">${demo.label}</span>
        <span class="badge">strudel</span>
      </div>
      <div class="card-description">${demo.description} Click again to stop.</div>
    `;

    button.addEventListener('click', () => {
      void (async () => {
        const s = ensureScheduler();

        if (activeDemo === demo.id) {
          s.stop();
          activeDemo = null;
          button.classList.remove('playing');
          return;
        }

        s.setPattern(await demo.buildPattern());
        resetGlobalEffects();
        s.start();
        activeDemo = demo.id;
        button.classList.add('playing');
      })().catch((err) => console.error('[STRUDEL]', demo.id, err));
    });

    container.appendChild(button);
  }
}

export function setupStrudelSampleTest(): void {
  const button = document.createElement('button');
  button.className = 'card';
  button.innerHTML = `
    <div class="card-header">
      <span class="card-label">Real Strudel Sample Pattern</span>
      <span class="badge">strudel</span>
    </div>
    <div class="card-description">s("bd sd") — real @strudel/core + superdough sample loading (the same 6-manifest default sample set strudel.cc itself loads). Click again to stop.</div>
  `;

  button.addEventListener('click', () => {
    void (async () => {
      const s = ensureScheduler();

      if (activeDemo === 'sample') {
        s.stop();
        activeDemo = null;
        button.classList.remove('playing');
        return;
      }

      await ensureSampleBankLoaded();

      const pattern = sound('bd sd') as unknown;
      s.setPattern(pattern);
      resetGlobalEffects();
      s.start();
      activeDemo = 'sample';
      button.classList.add('playing');
    })().catch((err) => console.error('[STRUDEL]', err));
  });

  const container = document.getElementById('demos')!;
  container.appendChild(button);
}
