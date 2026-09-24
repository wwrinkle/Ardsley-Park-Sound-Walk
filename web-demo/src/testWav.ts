// Mirrors the parent project's src/audio/testWav.ts exactly (same bytes,
// same algorithm) — see that file's header for why: tests the real
// decodeAudioData()/AudioBufferSourceNode pathway superdough uses for
// sample playback, without depending on a bundled asset or network fetch.

export function createTestWavArrayBuffer(sampleRate: number, durationSeconds = 0.6): ArrayBuffer {
  const frameCount = Math.floor(sampleRate * durationSeconds);
  const bytesPerSample = 2; // 16-bit PCM
  const dataSize = frameCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, text: string): void => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const baseFreq = 220;
  let phase1 = 0;
  let phase2 = 0;
  for (let n = 0; n < frameCount; n++) {
    const t = n / sampleRate;
    const decay = Math.exp(-t * 6);
    const glide = 1 - 0.15 * (t / durationSeconds);
    const freq1 = baseFreq * glide;
    const freq2 = baseFreq * 2 * glide;
    phase1 += (2 * Math.PI * freq1) / sampleRate;
    phase2 += (2 * Math.PI * freq2) / sampleRate;
    const sample = decay * (0.7 * Math.sin(phase1) + 0.3 * Math.sin(phase2));
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + n * bytesPerSample, Math.round(clamped * 32767), true);
  }

  return buffer;
}
