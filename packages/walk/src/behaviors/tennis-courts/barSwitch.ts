import * as Tone from 'tone';

// A Tone.Part or Tone.Sequence, not yet started.
type Line = { start(at: string): unknown; stop(at: string): unknown; dispose(): unknown };

// Plays `onLines` while `isOn()`, and `offLines` otherwise, switching on a bar line: the old lines stop there and the
// new ones start from their beginning. Tone's `cancel` doesn't reschedule a Part's notes, so a switch is never left
// waiting to be undone. Instead it is decided half a bar ahead, once a bar, from whatever `isOn()` says then.
// Disposing it disposes the lines too.
export function createBarSwitch(offLines: readonly Line[], onLines: readonly Line[], isOn: () => boolean) {
  const transport = Tone.getTransport();
  const barTicks = transport.toTicks('1m');
  let playing: boolean | null = null;
  const switchOnBarAfter = (ticks: number) => {
    const on = isOn();
    if (playing === on) return;
    const at = `${Math.ceil(ticks / barTicks) * barTicks}i`;
    for (const line of on ? offLines : onLines) line.stop(at);
    for (const line of on ? onLines : offLines) line.start(at);
    playing = on;
  };
  switchOnBarAfter(transport.ticks);
  const switcher = new Tone.Loop((time) => switchOnBarAfter(transport.getTicksAtTime(time)), '1m').start('2n');
  return {
    dispose() {
      for (const line of [switcher, ...offLines, ...onLines]) line.dispose();
    },
  };
}
