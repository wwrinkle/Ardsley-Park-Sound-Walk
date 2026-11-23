import * as Tone from 'tone';

type Disposable = { dispose(): unknown };

// Short-lived notes: each note's nodes are disposed once it has finished, on the audio clock (so with the screen locked
// too), or all at once when the zone goes.
export function createVoices() {
  const active = new Set<() => void>();
  return {
    // `end`: the audio-context time the note is silent.
    add(nodes: readonly Disposable[], end: number) {
      const release = () => {
        if (!active.delete(release)) return;
        for (const node of nodes) node.dispose();
      };
      active.add(release);
      const context = Tone.getContext();
      context.setTimeout(release, Math.max(0, end + 0.1 - context.currentTime));
    },
    dispose() {
      for (const release of [...active]) release();
    },
  };
}
