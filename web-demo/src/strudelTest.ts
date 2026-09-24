// PROOF-OF-LIFE ONLY — real Strudel/@strudel packages running unmodified in
// a real browser, no RN shim involved at all. This is the "does the real
// pattern engine + superdough pipeline actually work the way the docs say"
// sanity check before attempting the React Native port — isolates "is our
// usage correct" from "does the RN shim integration work" (the RN side has
// its own shim/install-order concerns, none of which apply here).
//
// Minimal wiring taken directly from @strudel/webaudio's own README
// example, not guessed at.

import { repl, note } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { initAudioOnFirstClick, getAudioContext, webaudioOutput } from '@strudel/webaudio';
import { registerSynthSounds } from 'superdough';

miniAllStrings();
// Without this, .s("sawtooth") (and every other basic waveform name) throws
// "sound sawtooth not found! Is it loaded?" — confirmed by actually running
// this in the browser. Real Strudel apps call this as part of their own
// setup; our minimal wiring (taken from @strudel/webaudio's README example)
// didn't include it, since the README skips this step too.
registerSynthSounds();

let started = false;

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
      initAudioOnFirstClick();
      const ctx = getAudioContext();

      if (!started) {
        started = true;
        const { scheduler } = repl({
          defaultOutput: webaudioOutput,
          getTime: () => ctx.currentTime,
        });

        (window as unknown as { __strudelScheduler: unknown }).__strudelScheduler = scheduler;

        const pattern = (
          note('c3 eb3 g3 c4') as {
            s: (s: string) => { cutoff: (n: number) => { room: (n: number) => unknown } };
          }
        )
          .s('sawtooth')
          .cutoff(800)
          .room(0.6);

        (scheduler as { setPattern: (p: unknown) => void }).setPattern(pattern);
        (scheduler as { start: () => void }).start();
        button.classList.add('playing');
      } else {
        const scheduler = (window as unknown as { __strudelScheduler: { stop: () => void } }).__strudelScheduler;
        scheduler.stop();
        started = false;
        button.classList.remove('playing');
      }
    })();
  });

  const container = document.getElementById('demos')!;
  container.appendChild(button);
}
