# Samples: finding them, licensing them, adding them

The walk bundles every sound it plays (it must play offline), so each sample is redistributed inside the app on
every install. A license that only covers _making music_ with a sample, or _personal_ use, is not enough: it has
to allow shipping the sample itself inside a distributed, possibly commercial, app.

## Which licenses are fine

| License                                                   | Use?                                                                                                                                                       |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CC0, public domain                                        | Yes. Nothing to do but record the source.                                                                                                                  |
| MIT, BSD, ISC, zlib, Boost (common for soundfonts)        | Yes. The license text must ship: put it in `packages/walk/samples/LICENSES.md`, and the apps' Licenses screens show it.                                    |
| CC BY                                                     | Yes, with attribution: author, title, source URL and license in LICENSES.md (that is what the Licenses screen shows).                                      |
| A soundfont's own license (e.g. GeneralUser GS)           | Read it. Fine if it allows use in software and redistribution; record the text verbatim.                                                                   |
| CC BY-SA                                                  | Avoid. Share-alike could reach whatever the samples are combined with; not worth the doubt.                                                                |
| Anything NC (non-commercial) or ND (no derivatives)       | No. The walk repitches, stretches and filters samples (derivatives), and NC rules out any paid or sponsored use later.                                     |
| "Royalty free", "free for personal use", "for your music" | Only if it explicitly allows redistributing the samples inside a product (games and apps). Most of these allow use in a recording, not shipping the files. |
| No license stated, or unclear origin                      | No. The removed MPC60 hats came from a pack like this: sampled from hardware, with no license anywhere.                                                    |

Every pack must have a known license before a zone plays it. When the source's page and its files disagree, or a pack
mixes sources (many free soundfonts do), go by the strictest part, or skip it.

## Where to look

Checked 2026-11-28. Licenses change: read the license on the download page itself, save its text, and note the date.

**Instruments**

- **webaudiofontdata** (`scripts/soundfont-samples.py` renders its presets): the `_FluidR3_GM_` presets (MIT) and the
  `_GeneralUserGS_` presets (GeneralUser GS license) are what's in use now. Avoid its other banks (JCLive, Aspirin,
  Chaos, SBLive and the rest): their licenses are unknown, which is why the JCLive celesta and organ were replaced.
- **VSCO 2 Community Edition** and the **Versilian Community Sample Library (VCSL)**, by Versilian Studios: CC0.
  Orchestral instruments, keyboards, and a lot of percussion. The best first stop for both instruments and drums.
- **University of Iowa Electronic Music Studios, Musical Instrument Samples**: single notes of orchestral instruments
  and piano, stated free to use for any project without restriction.
- **Salamander Grand Piano**: CC BY 3.0 (check the release you download).

**Drum machines and percussion**

- Synthesize where you can. The playground's hats (`src/noise/hats.ts`) are synthesized from the measured
  decay and spectrum of the samples they replaced, and Tone's `MembraneSynth`, `NoiseSynth` and `MetalSynth` cover
  classic analog drum-machine kicks, snares and hats. No license, no bundle size.
- VCSL's percussion (CC0), and Freesound (below).
- Avoid "classic drum machine" packs sampled from hardware (TR-808, LinnDrum, MPC and the like) unless the pack states
  a license that covers redistribution. Strudel's default kits (the Dirt-Samples collection) are mostly of this kind,
  with no clear license.

**Found sound and field recordings**

- **Record it yourself**: you own it, and for a walk the park's own sounds are the most fitting found sound there is.
  Note who recorded it, where and when, in LICENSES.md.
- **Freesound** (freesound.org): filter by license and take **CC0** (or CC BY, with attribution). Each sound has its own
  license; a pack can mix them.
- **Sonniss GDC game audio bundles**: royalty free and allowed in commercial games and apps. Read the license that comes
  with the bundle.
- **Not** BBC Sound Effects (RemArc licence: personal, educational and research use only).

**Voices** (the zone-debug clips): a text-to-speech voice's training data decides what its output may be used for.
Piper's `en_US-ljspeech` is trained on public-domain data. `en_US-lessac` is trained on research-only data, and
voices fine-tuned from it inherit that.

## Adding a pack

1. **Save the license** text and the source URL, author and date before you download.
2. **Put the files in `packages/walk/samples/<pack>/`**, as `.wav` (or `.mp3`/`.m4a`):
   - an **instrument** has each file named by the note it was recorded at: `c4.wav`, `as3.wav` (`s` for sharp, since
     `#` can't go in a URL). The walk repitches the nearest recording, so a few per octave is enough. Soundfont
     instruments come from `scripts/soundfont-samples.py` (add the preset to `INSTRUMENTS`);
   - a **kit** (drum hits, found sound) names its files anything that isn't a note name: `kick.wav`, `gate_creak.wav`.
   - Trim the silence, mono unless the stereo matters, 44.1 kHz, 16-bit. A 3 s mono clip is about 260 KB.
3. **Record the license** in `packages/walk/samples/LICENSES.md`: which pack, where from, by whom, the license, and its
   full text. The file ships as plain text on the Licenses screens, so write it to read without Markdown.
4. **List what the zone plays** in its behavior's `samples`: MIDI notes for an instrument, clip names for a kit
   (`samples: () => ({ marimba: bassEvents().map((e) => e.midi), kit: ['kick', 'gate_creak'] })`). Derive the notes
   from the zone's own events, as the playground and tennis courts do, so they can't drift. Play them with
   `pitchedSample(pack, midi)` or `sampleClip(pack, 'kick')` (`packages/walk/src/samples/index.ts`).
5. **`npm run ship-samples -w @ardsley-park-sound-walk/walk`** writes the maps of the files that ship (`sampleFiles.ts`,
   `sampleFiles.native.ts`). The rest of the pack stays in the repo but is never bundled or loaded. Its test fails
   while the maps are stale.
6. **`npm install`** (or `npm run licenses`) refreshes the apps' license lists; `npm test` fails while they are stale.
   A sound kept anywhere other than `packages/walk/samples/` also needs its license file added to `ASSETS` in
   `scripts/licenses.mjs`.
