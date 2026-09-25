// PROOF-OF-LIFE ONLY — real Strudel/@strudel packages running unmodified in
// a real browser, no RN shim involved at all. This is the "does the real
// pattern engine + superdough pipeline actually work the way the docs say"
// sanity check before attempting the React Native port — isolates "is our
// usage correct" from "does the RN shim integration work" (the RN side has
// its own shim/install-order concerns, none of which apply here).
//
// Minimal wiring taken directly from @strudel/webaudio's own README
// example, not guessed at.

import { repl, note, s as sound } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { initAudioOnFirstClick, getAudioContext, webaudioOutput } from '@strudel/webaudio';
import { registerSynthSounds, samples } from 'superdough';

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
let activeDemo: 'synth' | 'sample' | 'effects' | null = null;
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

export function setupStrudelTest(): void {
  const button = document.createElement('button');
  button.className = 'card';
  button.innerHTML = `
    <div class="card-header">
      <span class="card-label">Real Strudel Pattern (proof of life)</span>
      <span class="badge">strudel</span>
    </div>
    <div class="card-description">note("c3 eb3 g3 c4").s("sawtooth").cutoff(800).room(0.6) — real @strudel/core + @strudel/webaudio + superdough, unmodified, playing in the real browser. Click again to stop.</div>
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

      const pattern = (
        note('c3 eb3 g3 c4') as {
          s: (s: string) => { cutoff: (n: number) => { room: (n: number) => unknown } };
        }
      )
        .s('sawtooth')
        .cutoff(800)
        .room(0.6);

      s.setPattern(pattern);
      s.start();
      activeDemo = 'synth';
      button.classList.add('playing');
    })();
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
      s.start();
      activeDemo = 'effects';
      button.classList.add('playing');
    })();
  });

  const container = document.getElementById('demos')!;
  container.appendChild(button);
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

      if (!sampleBankLoaded) {
        // The REAL default sample set strudel.cc itself loads, in the same
        // SEQUENTIAL order — see strudelSetup.ts's matching comment for
        // the full trace (wrong bank + wrong sample name were both bugs in
        // an earlier version of this demo; Promise.all's non-deterministic
        // order was verified NOT to be the cause for "bd"/"sd" specifically,
        // but was still a real correctness bug for other, overlapping
        // names).
        const doughSamplesBase = 'https://raw.githubusercontent.com/felixroos/dough-samples/main/';
        for (const manifest of ['tidal-drum-machines.json', 'piano.json', 'Dirt-Samples.json', 'EmuSP12.json', 'vcsl.json', 'mridangam.json']) {
          await samples(`${doughSamplesBase}${manifest}`);
        }
        sampleBankLoaded = true;
      }

      const pattern = sound('bd sd') as unknown;
      s.setPattern(pattern);
      s.start();
      activeDemo = 'sample';
      button.classList.add('playing');
    })();
  });

  const container = document.getElementById('demos')!;
  container.appendChild(button);
}
