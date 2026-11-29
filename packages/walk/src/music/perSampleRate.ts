// Samples worked out once for each sample rate, then shared by every zone and every entry: `make` runs the first time
// a rate is asked for. For generated buffers (noise loops, synthesized hits), which are the same at a given rate.
export function perSampleRate<T>(make: (sampleRate: number) => T): (sampleRate: number) => T {
  const made = new Map<number, T>();
  return (sampleRate) => {
    let value = made.get(sampleRate);
    if (value === undefined) {
      value = make(sampleRate);
      made.set(sampleRate, value);
    }
    return value;
  };
}
