# Licenses of the sample packs

The apps show this file on their Licenses screens, so it is written to read as plain text. Every pack here needs its
license recorded below, with the license text, before a zone plays it (docs/SAMPLES.md). The apps ship only the files
their zones play (packages/walk/src/samples/shipSamples.ts).

The instrument samples were rendered from General MIDI soundfonts by scripts/soundfont-samples.py, using the presets
in webaudiofontdata (https://github.com/surikov/webaudiofontdata, MIT, below). The hi-hats, ride, kick and clap are synthesized in code.

- celesta, percussive_organ, electric_bass_finger, harpsichord, rock_organ, synth_bass_1, sitar, bird_tweet, piano,
  pan_flute, dulcimer, recorder, electric_bass_pick: FluidR3 GM, MIT (below)
- accordion, marimba: GeneralUser GS v1.471, GeneralUser GS License v2.0 (below)
- lap_voice: spoken with Piper text to speech, public domain (below)

## FluidR3 GM


Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## GeneralUser GS

GeneralUser GS by S. Christian Collins (http://www.schristiancollins.com). webaudiofontdata's copy is v1.471. Its
license, verbatim:

*** GeneralUser GS v1.471 ***
***      License v2.0     ***

** License of the complete work **
You may use GeneralUser GS without restriction for your own music creation, private or commercial.  This SoundFont bank is provided to the community free of charge.  Please feel free to use it in your software projects, and to modify the SoundFont bank or its packaging to suit your needs.

** License of contained samples **
GeneralUser GS inherits the usage rights of the samples contained within, all of which allow full use in music production, including the ability to make profit from musical recordings created with GeneralUser GS.

Many of the samples are original, but some were taken from other banks freely (and legally) available on the Internet from various SoundFont websites.  Because GeneralUser GS originated as a personal project with no intention for publication, I cannot be 100% sure where all of the samples originated, although I do know that none of them came from commercially published SoundFont packages or sample CDs.  Regardless, many "free" SoundFonts available on the web may indeed contain samples of questionable origin.  My understanding of the copyrights of all samples is only as good as the information provided by the original sources. If you become aware of any restricted samples being used in GeneralUser GS, please let me know so I can replace them.

This uncertainty may concern you if you intend to use GeneralUser GS in a commercial software product.  That being said, I have never received any complaint regarding sample ownership since I published the original GeneralUser GS back in 2000, and as far as I am aware, neither have any of the companies creating commercial software products using GeneralUser GS.

** More info **
If you plan to feature GeneralUser GS on your own website, please do not link directly to my download files.  Either link to my website, or provide your own local copy instead.

I hope you enjoy GeneralUser GS!  This SoundFont bank is the product of many years of hard work.

You can find updates to GeneralUser GS and more of my virtual instruments at:
http://www.schristiancollins.com

I can be reached at: s_chriscollins@hotmail.com.

Thank you!
-~Chris

## webaudiofontdata

The presets the samples were rendered from.

MIT License

Copyright (c) 2017 Srgy Surkv

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## lap_voice

The walking track's spoken lap numbers ("Lap 1." to "Lap 3.") are the zone-debug clips of the walker
(apps/walker/assets/zone-debug, made by scripts/zone-debug-clips.py), resampled to 44.1 kHz. They were generated with
Piper text to speech (https://github.com/rhasspy/piper) and its en_US-ljspeech-medium voice
(https://huggingface.co/rhasspy/piper-voices, MIT). That voice was trained from scratch on the LJ Speech dataset
(https://keithito.com/LJ-Speech-Dataset/), which is in the public domain: no restrictions on use, and no attribution
required.
