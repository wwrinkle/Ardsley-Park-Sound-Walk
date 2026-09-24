import { createTestWavArrayBuffer } from '../testWav';

describe('createTestWavArrayBuffer', () => {
  test('produces a well-formed 16-bit PCM mono WAV header', () => {
    const sampleRate = 44100;
    const durationSeconds = 0.5;
    const buffer = createTestWavArrayBuffer(sampleRate, durationSeconds);
    const view = new DataView(buffer);

    const readString = (offset: number, length: number): string => {
      let s = '';
      for (let i = 0; i < length; i++) s += String.fromCharCode(view.getUint8(offset + i));
      return s;
    };

    expect(readString(0, 4)).toBe('RIFF');
    expect(readString(8, 4)).toBe('WAVE');
    expect(readString(12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16); // fmt chunk size
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(sampleRate);
    expect(view.getUint16(34, true)).toBe(16); // bits per sample
    expect(readString(36, 4)).toBe('data');

    const expectedFrames = Math.floor(sampleRate * durationSeconds);
    const dataSize = view.getUint32(40, true);
    expect(dataSize).toBe(expectedFrames * 2);
    expect(buffer.byteLength).toBe(44 + dataSize);
    expect(view.getUint32(4, true)).toBe(36 + dataSize); // RIFF chunk size
  });

  test('sample data stays within valid 16-bit PCM range and is not silent', () => {
    const buffer = createTestWavArrayBuffer(44100, 0.3);
    const view = new DataView(buffer);
    const frameCount = (buffer.byteLength - 44) / 2;

    let peak = 0;
    for (let n = 0; n < frameCount; n++) {
      const sample = view.getInt16(44 + n * 2, true);
      expect(sample).toBeGreaterThanOrEqual(-32768);
      expect(sample).toBeLessThanOrEqual(32767);
      peak = Math.max(peak, Math.abs(sample));
    }
    expect(peak).toBeGreaterThan(1000);
  });
});
