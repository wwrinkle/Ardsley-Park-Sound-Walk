#!/usr/bin/env python3
"""Turns General MIDI soundfont presets (the gm_* sounds on strudel.cc) into sample banks the walk can bundle, and
downloads the drum machine samples it uses.

strudel.cc plays gm_* sounds with @strudel/soundfonts, which downloads each preset while the music plays and loops part
of each recording to hold the note. The walk plays offline through rn-strudel, which has neither, so this does the same
work ahead of time. For each recording ("zone") in the preset:
  - decodes it (the presets store MP3);
  - writes its loop out to SECONDS long, so a note holds without looping at runtime;
  - retunes it to the nearest semitone (superdough repitches from a key's whole-note pitch, the soundfont from its exact
    pitch);
  - scales it to the soundfont player's level (its envelope peaks at 0.3; superdough's sampler at 1), so `.gain()`
    sounds as it does on strudel.cc.

Writes packages/walk/samples/<name>/<note>.wav and the two maps for rn-strudel's bundledSamples():
packages/walk/src/sampleFiles.native.ts (require() calls, for Metro on iOS and Android) and
packages/walk/src/sampleFiles.ts (URLs under the web apps' public/samples/, which packages/walk/scripts/
copy-web-assets.js fills). Play one with .s('<name>') and .clip(1): see packages/walk/src/sampleFiles.ts.

Drum machine sounds (strudel.cc's tidal-drum-machines bank, e.g. akaimpc60_hh) need none of that: DRUMS lists the
files to download, written as packages/walk/samples/<name>/<i>.wav and played with .s('<name>') (or '<name>:<i>').

Add an instrument to INSTRUMENTS or a sound to DRUMS and re-run it. Needs ffmpeg, numpy and a connection (it downloads
the presets and drum samples from the same places strudel.cc does).
"""
import base64
import re
import urllib.parse
import subprocess
import urllib.request
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
WALK = ROOT / 'packages/walk'
OUT = WALK / 'samples'
NATIVE_TS = WALK / 'src/sampleFiles.native.ts'
WEB_TS = WALK / 'src/sampleFiles.ts'
FONT_URL = 'https://felixroos.github.io/webaudiofontdata/sound/{}.js'
DRUM_URL = 'https://raw.githubusercontent.com/ritchse/tidal-drum-machines/main/machines/{}'

# Name in the walk: the preset (Strudel's @strudel/soundfonts gm.mjs lists each gm_* sound's presets; gm_x:n is the
# n-th, counting from 0).
INSTRUMENTS = {
    'accordion': '0211_GeneralUserGS_sf2_file',  # gm_accordion:5
    'celesta': '0080_JCLive_sf2_file',  # gm_celesta
    'percussive_organ': '0170_JCLive_sf2_file',  # gm_percussive_organ
    'marimba': '0120_GeneralUserGS_sf2_file',  # gm_marimba:4
    'electric_bass_finger': '0330_FluidR3_GM_sf2_file',  # gm_electric_bass_finger:1
}
# Name in the walk: the files, as strudel.cc's tidal-drum-machines.json lists them (name:0, name:1, ...).
DRUMS = {
    'akaimpc60_hh': ['AkaiMPC60/akaimpc60-hh/Closed Hat.wav'],
    'akaimpc60_oh': ['AkaiMPC60/akaimpc60-oh/Open Hat.wav'],
}
SECONDS = 3.0
RATE = 44100
SOUNDFONT_PEAK = 0.3
FADE_S = 0.01
NOTES = ['c', 'cs', 'd', 'ds', 'e', 'f', 'fs', 'g', 'gs', 'a', 'as', 'b']


def note_name(midi):
    # Strudel's spelling, with s for sharp (a # can't go in a URL path): 60 is c4.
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
    # The soundfont's pitch in cents, as @strudel/soundfonts works it out.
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
    banks = {}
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
        banks[name] = [note for _, note in sorted(notes)]
        print(f'{name}: {preset}, {len(notes)} recordings at {", ".join(banks[name])}')
    drums = {}
    for name, files in DRUMS.items():
        for old in (OUT / name).glob('*.wav'):
            old.unlink()
        (OUT / name).mkdir(parents=True, exist_ok=True)
        for i, file in enumerate(files):
            data = urllib.request.urlopen(DRUM_URL.format(urllib.parse.quote(file))).read()
            (OUT / name / f'{i}.wav').write_bytes(data)
        drums[name] = len(files)
        print(f'{name}: {len(files)} file(s)')

    header = ('// Generated by scripts/soundfont-samples.py: soundfont instruments as sample banks, by the note each\n'
              "// recording is at, and drum machine sounds as lists of clips, for rn-strudel's bundledSamples().")
    native = [header + '\n// sampleFiles.ts says how to play them.',
              '/* eslint-disable @typescript-eslint/no-require-imports -- Metro asset imports */',
              'export const SAMPLE_FILES = {']
    web = [header + '\n// Native builds use sampleFiles.native.ts.',
           '//',
           "// Play an instrument with .s('<name>'), and .clip(1) so the note holds for its event and then releases,",
           f'// as a soundfont note does (each recording lasts {SECONDS:g} s). Play a drum sound with .s(\'<name>\').',
           "// On web they are served from the app's public/samples/ (packages/walk/scripts/copy-web-assets.js).",
           'export const SAMPLE_FILES = {']
    for name, notes in banks.items():
        native.append(f'  {name}: {{')
        web.append(f'  {name}: {{')
        for note in notes:
            native.append(f"    {note}: require('../samples/{name}/{note}.wav'),")
            web.append(f"    {note}: '/samples/{name}/{note}.wav',")
        native.append('  },')
        web.append('  },')
    for name, count in drums.items():
        native.append(f'  {name}: [' + ', '.join(f"require('../samples/{name}/{i}.wav')" for i in range(count)) + '],')
        web.append(f'  {name}: [' + ', '.join(f"'/samples/{name}/{i}.wav'" for i in range(count)) + '],')
    for lines, path in ((native, NATIVE_TS), (web, WEB_TS)):
        lines.append('};')
        path.write_text('\n'.join(lines) + '\n')
    print(f'wrote {OUT.relative_to(ROOT)}/, {NATIVE_TS.relative_to(ROOT)}, {WEB_TS.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
