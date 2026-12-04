#!/usr/bin/env python3
"""Turns General MIDI soundfont presets into sample banks the walk can bundle. Only use soundfonts whose license allows
shipping them in an app: packages/walk/samples/LICENSES.md lists what's in use.

A soundfont player loops part of each recording to hold a note. The walk plays plain clips, so this does that work ahead
of time. For each recording ("zone") in the preset:
  - decodes it (the presets store MP3);
  - writes its loop out to SECONDS long, so a note holds without looping at runtime;
  - retunes it to the nearest semitone (the walk repitches from a clip's whole-note name);
  - scales it to a soundfont player's level (its envelope peaks at 0.3).

Writes the whole preset to packages/walk/samples/<name>/<note>.wav, a pack. Only the recordings the zones play ship
(packages/walk/src/samples/shipSamples.ts): list the notes a zone plays in its behavior's `samples`, then run
`npm run ship-samples -w @ardsley-park-sound-walk/walk` to update the maps samples.ts loads.

Add an instrument to INSTRUMENTS and re-run it. Needs ffmpeg, numpy and a connection (it downloads the presets). Record
the soundfont's license in packages/walk/samples/LICENSES.md (docs/SAMPLES.md).
"""
import base64
import re
import subprocess
import urllib.request
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
WALK = ROOT / 'packages/walk'
OUT = WALK / 'samples'
FONT_URL = 'https://felixroos.github.io/webaudiofontdata/sound/{}.js'

# Name in the walk: the preset in webaudiofontdata.
INSTRUMENTS = {
    'accordion': '0211_GeneralUserGS_sf2_file',
    'celesta': '0080_FluidR3_GM_sf2_file',
    'percussive_organ': '0170_FluidR3_GM_sf2_file',
    'marimba': '0120_GeneralUserGS_sf2_file',
    'electric_bass_finger': '0330_FluidR3_GM_sf2_file',
    'harpsichord': '0060_FluidR3_GM_sf2_file',
    # Strudel's gm_rock_organ is JCLive's (license unknown), so FluidR3's instead.
    'rock_organ': '0180_FluidR3_GM_sf2_file',
    'synth_bass_1': '0380_FluidR3_GM_sf2_file',
}
SECONDS = 3.0
RATE = 44100
SOUNDFONT_PEAK = 0.3
FADE_S = 0.01
NOTES = ['c', 'cs', 'd', 'ds', 'e', 'f', 'fs', 'g', 'gs', 'a', 'as', 'b']


def note_name(midi):
    # With s for sharp (a # can't go in a URL path): 60 is c4.
    return f'{NOTES[midi % 12]}{midi // 12 - 1}'


def zones(preset):
    text = urllib.request.urlopen(FONT_URL.format(preset)).read().decode()
    # Each zone is a flat { key:value, ... } block; read as text, not run as the script it is.
    for block in re.findall(r'\{([^{}]*)\}', text.split('zones:[', 1)[1]):
        fields = dict(re.findall(r"(\w+):\s*('[^']*'|[-\w.]+)", block))
        yield {k: v.strip("'") for k, v in fields.items()}


def decode(mp3, rate):
    pcm = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', '-', '-f', 'f32le', '-ac', '1', '-ar', str(rate), '-'],
        input=mp3, capture_output=True, check=True,
    ).stdout
    return np.frombuffer(pcm, dtype=np.float32).astype(np.float64)


def render(zone):
    rate = int(zone['sampleRate'])
    pcm = decode(base64.b64decode(zone['file']), rate)
    start, end = int(zone['loopStart']), int(zone['loopEnd'])
    # The soundfont's pitch in cents.
    cents = int(zone['originalPitch']) - 100 * int(zone['coarseTune']) - int(zone['fineTune'])
    midi = round(cents / 100)
    # Playing it this much slower (or faster) lands it on `midi`.
    ratio = 2 ** ((midi * 100 - cents) / 1200)
    need = int(SECONDS * rate * ratio) + 2
    if 1 < start < end <= len(pcm):
        loop = pcm[start:end]
        out = np.concatenate([pcm[:end], np.tile(loop, need // len(loop) + 1)])[:need]
    else:
        out = np.concatenate([pcm, np.zeros(max(0, need - len(pcm)))])[:need]
    # Resample: retune and convert to RATE in one step (linear interpolation; the shift is under a semitone).
    n = int(SECONDS * RATE)
    out = np.interp(np.arange(n) * (rate / RATE) * ratio, np.arange(len(out)), out)
    fade = int(FADE_S * RATE)
    out[-fade:] *= np.linspace(1, 0, fade)
    return midi, out * SOUNDFONT_PEAK


def write_wav(path, samples):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(samples, -1, 1) * 32767).round().astype('<i2').tobytes())


def main():
    for name, preset in INSTRUMENTS.items():
        for old in (OUT / name).glob('*.wav'):
            old.unlink()
        seen = set()
        notes = []
        for zone in zones(preset):
            # Some presets use one recording for several key ranges.
            if zone['file'] in seen:
                continue
            seen.add(zone['file'])
            midi, samples = render(zone)
            note = note_name(midi)
            # Two recordings at one note (gm_marimba:4 has a lo-fi one for its top keys, also at c4): keep the first.
            if any(note == n for _, n in notes):
                keys = f'{zone["keyRangeLow"]}-{zone["keyRangeHigh"]}'
                print(f'{name}: skipped a second recording at {note} (keys {keys})')
                continue
            write_wav(OUT / name / f'{note}.wav', samples)
            notes.append((midi, note))
        print(f'{name}: {preset}, {len(notes)} recordings at {", ".join(n for _, n in sorted(notes))}')

    print(f'wrote {OUT.relative_to(ROOT)}/; now run npm run ship-samples -w @ardsley-park-sound-walk/walk')


if __name__ == '__main__':
    main()
