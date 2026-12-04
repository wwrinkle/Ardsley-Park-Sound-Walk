/// <reference types="node" />
import fs from 'fs';
import path from 'path';
import { BEHAVIORS } from '../behaviors';
import {
  SAMPLE_EXTENSIONS,
  mergeSampleUses,
  renderNativeSampleFiles,
  renderWebSampleFiles,
  shipSamples,
} from './shipSamples';

const PACKS = { piano: ['c4.wav', 'fs4.wav', 'c5.wav'], kit: ['kick.wav', 'snare.wav', 'clap.mp3'] };

test('an instrument ships the recordings its notes reach', () => {
  // 60 and 61 both reach c4; 66 reaches fs4; nothing reaches c5.
  expect(shipSamples(PACKS, { piano: [60, 61, 66] })).toEqual({ piano: ['c4.wav', 'fs4.wav'] });
});

test('a kit ships the clips named', () => {
  expect(shipSamples(PACKS, { kit: ['snare', 'clap'] })).toEqual({ kit: ['clap.mp3', 'snare.wav'] });
});

test('packs no zone plays are left out', () => {
  expect(shipSamples(PACKS, {})).toEqual({});
});

test('a missing pack or clip, or the wrong kind of item, fails', () => {
  expect(() => shipSamples(PACKS, { harp: [60] })).toThrow(/harp/);
  expect(() => shipSamples(PACKS, { kit: ['hat'] })).toThrow(/hat/);
  expect(() => shipSamples(PACKS, { piano: ['c4'] })).toThrow(/MIDI/);
});

test('uses from several zones merge', () => {
  expect(mergeSampleUses([{ piano: [60] }, { piano: [60, 66], kit: ['kick'] }])).toEqual({
    piano: [60, 66],
    kit: ['kick'],
  });
});

// Writes the maps with SHIP_SAMPLES=1 (npm run ship-samples); otherwise checks they match what the zones play.
test('sampleFiles.ts and sampleFiles.native.ts ship what the zones play', () => {
  const dir = path.join(__dirname, '..', '..', 'samples');
  const packs = Object.fromEntries(
    fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => [
        entry.name,
        fs
          .readdirSync(path.join(dir, entry.name))
          .filter((file: string) => SAMPLE_EXTENSIONS.includes(path.extname(file))),
      ]),
  );
  const shipped = shipSamples(packs, mergeSampleUses(BEHAVIORS.map((b) => b.samples?.() ?? {})));
  const outputs = {
    'sampleFiles.ts': renderWebSampleFiles(shipped),
    'sampleFiles.native.ts': renderNativeSampleFiles(shipped),
  };
  for (const [file, text] of Object.entries(outputs)) {
    const target = path.join(__dirname, file);
    if (process.env.SHIP_SAMPLES) fs.writeFileSync(target, text);
    else
      expect({ file, text: fs.readFileSync(target, 'utf8') }).toEqual({
        file,
        text, // out of date: run `npm run ship-samples -w @ardsley-park-sound-walk/walk`
      });
  }
});
