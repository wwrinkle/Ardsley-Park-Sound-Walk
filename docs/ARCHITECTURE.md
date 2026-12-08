# Ardsley Park Sound Walk: architecture

How the system is put together **now**, and what is decided for the parts not yet built. This is a description of
the current state, kept short on purpose. How each limit below was found, with device evidence, is in
rn-web-audio-compat's `docs/FINDINGS.md`; per-feature status is in its `COVERAGE.md`. [CLAUDE.md](../CLAUDE.md) has the
device workflows.

Last updated: 2026-11-25 (the cut-over from Strudel to Tone.js, 2026-11-22).

## 1. What it is

A location-reactive generative music walk. As a walker moves through zones on a map, each zone's music (written in
[Tone.js](https://tonejs.github.io)) starts, changes and fades. The music is generated live on the phone and must keep
playing with the screen locked.

That last requirement shapes everything. A web view throttles timers when the screen locks, which killed the
earlier Capacitor prototype (`Sound_Walk_capacitor`). This app is React Native (Expo) so that the music code runs in
Hermes and the audio renders natively.

**Strudel to Tone.js (2026-11-22).** The walk was first written in [Strudel](https://strudel.cc), through the sibling
library rn-strudel (AGPL-3.0). It moved to Tone.js, which removed every AGPL package from the install and lets a zone
build its synths once and take updates, instead of rebuilding a pattern on every GPS fix. Each zone was ported event
for event and checked against its Strudel version in Chrome. No app or package code uses Strudel now; rn-strudel is
still a public library, just not a dependency. The last commit on Strudel is `0a643a3`.

## 2. System overview

```mermaid
flowchart TB
  subgraph apps["Apps (section 5)"]
    walker["Walker<br/>iOS · Android · web"]
    admin["Admin + zone preview<br/>web only, local tools"]
  end
  data[("Walk data<br/>zone-data.json + map.pmtiles<br/>one walk, in the repo")]
  zones["packages/walk<br/>zones (behaviors/) + zone mixer"]
  subgraph audio["Audio stack"]
    tone["tone 15.1.22<br/>(unmodified)"]
    compat["rn-web-audio-compat<br/>MIT"]
    rnaa["react-native-audio-api 1.0.2<br/>+ react-native-audio-worklets<br/>(unpatched)"]
  end
  admin -- edits --> data
  data -- bundled into build --> walker
  walker --> zones
  admin --> zones
  zones --> tone --> compat --> rnaa
```

On web, the bottom two layers aren't used: the browser has the Web Audio API, and rn-web-audio-compat's web build is
stock Tone.js with the same exports (section 3.5).

## 3. Audio stack

### 3.1 Layers

| Layer                                                                                 | Role                                                                                                                                                                                                                                                                                                                                                               | Where                                 |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| `tone`                                                                                | Synths, players, effects, transport. Used **unmodified**.                                                                                                                                                                                                                                                                                                          | npm, `15.1.22`                        |
| **rn-web-audio-compat** (MIT)                                                         | Web Audio on React Native: browser-style globals, `AudioWorkletNode`, `DynamicsCompressorNode`, channel merger/splitter, `onended`, fan-out and tail-time fixes, C++ kernel nodes. Its `rn-web-audio-compat/tone` entry hands Tone the app's one context, runs Tone's worklet effects on C++ kernels, and adds `FdnReverb`, `TimeStretchPlayer` and `QueuePlayer`. | GitHub `wwrinkle/rn-web-audio-compat` |
| **react-native-audio-api** (RNAA), react-native-audio-worklets, react-native-worklets | Native audio graph (CoreAudio / Oboe), render thread, built-in nodes; audio-thread JS worklet nodes.                                                                                                                                                                                                                                                               | npm, `1.0.2`, `0.1.0`, `0.13.0`       |

rn-web-audio-compat is a public GitHub repo, installed from there (`github:wwrinkle/rn-web-audio-compat` in
[apps/walker/package.json](../apps/walker/package.json)); it won't be published to npm. On a device it passes its
122-test Web Audio conformance suite and all 52 Tone.js checks (Pixel 10 on RNAA 1.0.2 with Expo SDK 58; iPhone 13
on RNAA 1.0.1).

### 3.2 Startup order

```ts
// apps/walker/index.ts: the FIRST import, before anything imports 'tone'
import './src/audioEnvironment';
// audioEnvironment.native.ts (on web, audioEnvironment.ts is empty):
import 'rn-web-audio-compat/globals'; // browser-style Web Audio globals
import 'rn-web-audio-compat/tone'; // makes the app's one AudioContext and gives it to Tone

// later, from playback (toneAudio.ts):
await startTone(); // in place of Tone.start(); from a user gesture on web
```

The globals and the context have to exist before Tone's modules evaluate: Tone probes for Web Audio names at import
time, and would otherwise make a second context. See "Hard rules" below.

### 3.3 Native code

**Nothing upstream is patched.** rn-web-audio-compat's native module is an autolinked Expo module built on RNAA 1.0's
stable C++ extension API, so there is no `postinstall` patch step and RNAA can move within 1.x. After installing or
updating rn-web-audio-compat, **rebuild the native app**. It needs a development build with the New Architecture
(not Expo Go).

### 3.4 How the walk plays

- **One mix** (`createZoneMixer`, [packages/walk/src/playback/mixer.ts](../packages/walk/src/playback/mixer.ts)): every playing
  zone runs its behavior on its own `Tone.Gain`, which follows the zone's level (0.2 s ramps). A zone's sound is
  **made once**, when the walker enters it (`behavior.sound(context, output)`), and gets every later change of the
  walk's values through `ZoneSound.update`, so a GPS fix never rebuilds a synth. Leaving a zone fades it out over 1 s
  and then disposes it; coming back during the fade picks it up again. A zone whose code throws is skipped (with a
  warning) until the walker leaves and returns; the rest keep playing.
- **Time:** one transport at 120 BPM in 4/4, so one bar (`'1m'`) is 2 s (`walkTransport`, `toneAudio.ts`;
  `TRANSPORT_BPM` in `packages/walk/src/music/tempo.ts`). Every zone shares it and several play at once (at the
  edges, while one fades out), so **no zone changes the transport's tempo**: it would change every other zone's too.
  A zone with a tempo of its own names it in BPM and lays its notes out in seconds from `barSeconds(bpm)` (the
  playground is at 144 BPM, the tennis courts' walking lines at about 72.7). Zones write
  each line as its own `Tone.Loop` or looping `Tone.Part`, started at 0, so it picks up wherever the transport is.
  Tone rounds a Part's notes to the transport's ticks (192 a beat, about 2.6 ms), so a note can be up to 1.3 ms
  off.
- **Shared building blocks**, beside `behaviors/` so every folder in it is a zone: `packages/walk/src/music/`
  (scales via `@tonaljs/tonal`, weighted choice, patterns and bars, short-lived voices and pitched samples, slow
  waves, the shared room, per-sample-rate caching, speed and weather ranges, `silent`) and `packages/walk/src/noise/`
  (precomputed noise beds and synthesized hats). What one zone uses stays in its folder; what a second zone needs
  moves here. Reverb is rn-web-audio-compat's `FdnReverb` (cheap on a phone; the same algorithm on web).
- **Samples** are bundled, never fetched: the walk must play offline. `packages/walk/samples/` holds whole packs
  (`scripts/soundfont-samples.py` renders instruments from General MIDI soundfonts). **Only what the zones play
  ships** (added 2026-11-28): each behavior lists its samples (`samples`, MIDI notes for an instrument, clip names
  for a kit), and `npm run ship-samples -w @ardsley-park-sound-walk/walk` writes `sampleFiles.ts` / `sampleFiles.native.ts` with
  just the recordings those reach (`shipSamples.ts`; its test fails while they're stale). `samples.ts` decodes them up
  front (on a device by asset id, on web by URL; the web apps' `public/samples/` copies only those files). Every pack
  must have a known license, recorded in `packages/walk/samples/LICENSES.md`: docs/SAMPLES.md says where to find
  samples and which licenses are fine.
- **Licenses ship with each app** (added 2026-11-28): `scripts/licenses.mjs`, run by each app's postinstall, writes
  `apps/<app>/src/licenses.json` (the asset notices it lists, and every npm package the app runs), which the walker's
  Licenses screen (from About, ⓘ on the map, or the link on the landing screen) and the admin's Licenses link show. `npm test`
  at the root fails while one is stale. A new kind of bundled asset needs its license file added to the script's
  `ASSETS`.
- **The engine** is a plain service outside React (`tonePlayback.ts` on `playbackService.ts`; section 5.1).

### 3.5 Scheduling, background playback and web

- **Clock:** `startTone()` drives Tone's clock from the audio thread, so the transport keeps time with the screen
  locked. Anything else timed (the mixer's fade-out disposal) uses Tone's context `setTimeout`, which runs on that
  clock, never a JS timer.
- **Android:** `startTone()` shows the foreground-service playback notification and asks for `POST_NOTIFICATIONS`.
- **iOS:** the background audio mode comes from RNAA's Expo plugin.
- **Web:** `rn-web-audio-compat/tone` resolves to stock Tone.js, so shared code has no platform checks. The browser only
  starts audio from a user gesture.
- **Not yet confirmed on Tone.js:** screen-lock playback of the walk itself on a phone. rn-web-audio-compat's Tone
  checks pass on both phones, and the Strudel walker did play through screen lock on both, but the walker
  hasn't been rebuilt and walked since the cut-over.

## 4. Hard rules

These are platform limits the code must respect. Each one produced a silent failure or a crash before it was found.
Details are in rn-web-audio-compat's `docs/FINDINGS.md`.

| Rule                                                                                                                                                                                                                        | What happens otherwise                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `./src/audioEnvironment` is the first import of the app entry; nothing imports `tone` before it.                                                                                                                            | White screen at launch, or Tone on a second context.                                                                      |
| **One `AudioContext` for the app's lifetime** (the one `rn-web-audio-compat/tone` makes). Never create another, for a restart, a preview or a reset.                                                                        | Up to RNAA 1.0.1, audio-thread events stopped after a few contexts, and the clock with them (fixed in 1.0.2, rnaa #1487). |
| A behavior makes its Tone nodes inside `sound()`, never as its file loads, and its `dispose()` disposes everything `sound()` made (synths, effects, loops, parts). `update()` only sets params and chooses what plays next. | Nodes on no running context; leaked voices that keep playing or keep costing render time after the zone fades.            |
| No plain `setInterval`/`setTimeout` for anything that must run in the background on Android. Use the transport or Tone's context `setTimeout`.                                                                              | Timers freeze on screen lock.                                                                                             |
| No raw `DelayNode` feedback cycles. Use Tone's `FeedbackDelay` (native through the compat layer) or the compat's `FeedbackDelayNode`.                                                                                       | RNAA silently refuses the edge, so there are no repeats.                                                                  |
| If you write an AudioWorklet processor: `process()` references only its arguments, its own locals and true globals, and its whole body is wrapped in `try/catch`. Prefer a C++ kernel for anything heavy.                   | Silent failure, or `std::terminate` on the audio thread and the app dies with no log.                                     |
| Behavior files stay free of React Native imports.                                                                                                                                                                           | The admin and the zone preview can't play them.                                                                           |
| Start the device log tail (`pymobiledevice3 syslog live`, `adb logcat`) **before** relaunching.                                                                                                                             | Startup crashes are too fast to catch.                                                                                    |

## 5. Apps

The walker ([apps/walker/App.tsx](../apps/walker/App.tsx)) has the map views, the metadata panel and plays the walk's
zones by itself (section 5.3, playback). The demo harness it replaced moved into the libraries' `example/` apps. The design below was agreed on
2026-09-25.

### 5.1 Walker: iOS, Android, web

- One Expo + Expo Router codebase.
- **Native** is the real walk: GPS, background audio, screen lock.
- **Web is a demo and a debugging tool, with full sound.** The user drops or drags a pin on the map and hears the
  real music for that spot: the same behavior code and the same Tone.js nodes, playing through the browser's Web
  Audio. Its main job is **debugging zone musical themes**: moving the pin through zones and across their edges to hear
  each theme, the transitions and the crossfades without walking. It should show which zones are active and at what
  mix level. The only things it lacks are GPS and background playback (a browser tab can't survive screen lock).
- **Web and device sound close but not identical.** The web runs stock Tone.js, so it is the reference sound. Known
  device differences are listed in rn-web-audio-compat's `docs/FINDINGS.md` (Tone.js section; e.g. `Panner3D`'s
  `'HRTF'` renders as equal-power). Tune zones on the web or in the zone preview (section 5.2), then confirm them on a
  device.
- **Position:** GPS (`useGps()`, `apps/walker/src/useGps.ts`), and the pin. The pin is an override of the
  position (`useWalk`, below): dragging the dot moves it, "Back to GPS" reverts it. Native follows GPS from the start.
  Web starts with the pin in the middle of the walk; "Use my location" on the map (added 2026-12-04,
  `apps/walker/src/gps.web.ts`) asks for one position (the permission prompt), then follows `watchPosition` and holds
  a screen wake lock. A refusal leaves the pin where it was. Browsers stop timers and audio when the screen locks or
  the page is hidden, so on web it works only with the page open; the landing screen and a hint under the map say so,
  and point to the apps for the walk with the screen locked. Everything after the position (zone lookup, crossfades,
  the music's changes) is shared code.
  - **GPS** (`apps/walker/src/gps.ts`) runs as an expo-location background task, so fixes keep coming with the screen
    locked: the `location` background mode on iOS, a location foreground service on Android. "While using the app"
    permission is enough on both, because updates start while the app is open. Android also needs
    `RECEIVE_BOOT_COMPLETED` (expo-task-manager persists a job; without it the app crashes on the first fix).
  - **Poor fixes** (worse than 25 m) are skipped while a good fix is under 15 s old (`shouldUseFix`,
    `packages/core/src/position.ts`).
  - **Edge jitter:** with GPS, zone levels come from `trackZoneLevels`, which puts a 4 m dead band on each side of every
    edge. A zone switches on 4 m inside and off 4 m outside, so standing on a hard edge doesn't flicker it. The pin
    gets no band.
- **Two map views** (decided 2026-09-28, built 2026-09-29; a Walk | Rich toggle on the map), on every platform:
  - **No play button** (decided 2026-09-29). Playback can't be assumed to start from the background on iOS or
    Android (starting audio starts the Android playback service and activates the iOS audio session, and both
    platforms restrict that), so the transport starts as soon as the walker opens and never stops
    (`useWalkPlayback`, on the plain service `walkPlayback`: `packages/walk/src/playback/playbackService.ts`, `tonePlayback.ts`). Outside every zone nothing plays, and the music
    comes in when the position (GPS or the dragged dot) enters a zone and goes quiet when it leaves. Outside, the
    walker shows "Walk into the park to hear the music." Web does the same. Browsers only start audio from a user
    gesture, so on web the landing screen's ▶ Start button starts the audio, and the map loads after it
    (`audioGate.web.ts`; Firefox's `navigator.getAutoplayPolicy` can make that unnecessary). The cost:
    the Android playback notification shows, and the audio thread runs, for as long as the walker is open.
  - **Landing screen and About** (added 2026-12-04, `apps/walker/src/About.tsx`): every platform opens on a landing
    screen: the app icon and title, a photo at the park sign (a still from the walk's video), what the walk is, the
    practical facts (where, what to bring, no route, privacy) and a ▶ Start button, which opens the walker. Under
    Start, a 2½-minute video of a walk (added 2026-12-07, `apps/walker/src/DemoVideo*.tsx`, the files in
    `public/video/`). On web it plays in the page: `preload="none"` and a poster, so only the poster downloads until
    play is pressed, and it pauses on Start and when the landing screen unmounts; a link under it goes to the same
    video on YouTube (a Short). The apps link to YouTube instead of playing it: a video player would take over the
    audio session the walk's audio runs on. On web it is the project's landing page and has the whole text; its
    callout says the full walk (screen locked, phone in a pocket) is in the apps, and that the browser needs the
    page kept open. Native shows a shorter version and asks for
    location only after Start. ⓘ on the map opens About, which has all of it and links to the Licenses screen.
  - **Mute** (added 2026-09-29): a 🔊 / 🔇 button at the bottom right of the map, in every view and in the admin.
    It mutes Tone's destination and nothing else: the transport keeps playing, so the audio session and the
    Android playback service stay up and the music is where it should be when unmuted. For the session only.
    Checked on web; not yet on a device.
  - **Zone debug** (added 2026-10-05, on Tone.js since 2026-11-22): a walker built with `EXPO_PUBLIC_ZONE_DEBUG=1`
    speaks what the walk hears, on the walk's transport like the music, so the zones can be checked on a walk with the
    screen locked (`packages/walk/src/debug/zoneDebug.ts` decides what to say, `zoneDebugPlayer.ts` plays it half a second
    at a time). Every playing zone says its name every 4 s at its level, zones a second apart
    by their place in the behavior list. A zone's lap point says "Lap n" (completed laps, from 0) between the names. A
    zone's distance point plays pink noise, silent at the zone's corner farthest from the point and loudest on it.
    Each plays only while its zone plays. The clips (`apps/walker/assets/zone-debug/`) are spoken offline by
    `scripts/zone-debug-clips.py` (Piper, the public-domain LJ Speech voice since 2026-11-28), which also writes
    `apps/walker/src/zoneDebugClips.ts`; re-run it after adding or renaming a zone. Only a zone-debug build bundles
    them (a `require` behind the inlined variable). Metro caches that variable, so switching a build to or from zone
    debug needs a cleared cache (`npx expo export --clear`, or `--clear` on the bundler). They load like the walk's samples (`samples.ts`). `[zone-debug]` log lines give the
    playing zones and lap counts whenever they change, to read against what was heard. The Strudel version was
    checked on web and in an Android release build on the emulator (two laps fed as GPS fixes: "Lap 0", "Lap 1",
    "Lap 2"); the Tone.js port keeps the same schedule and is unit-tested, not yet run on a device.
  - **Recording** (added 2026-12-07): a walker built with `EXPO_PUBLIC_RECORDING=1` records its own mix to a WAV
    file, to line up with a video of the walk (a screen recording stops when the screen locks).
    `apps/walker/src/outputRecording.native.ts`, a plain service, feeds Tone's destination (what the speaker plays)
    into rn-web-audio-compat's native output recorder. It starts when the app opens, so each launch is a new file, and
    the file is a valid WAV at every moment: quitting or killing the app keeps it. The landing screen's Start plays a
    clap (a 60 ms noise burst, through the speaker and into the file) and marks where it starts in `<name>.txt`, an
    Audacity label track. A REC button under ⓘ opens the Recordings panel: stop or start, share (share sheet) or
    delete. Files are in the app's documents folder (`recordings/`). Checked on the Pixel: kills keep the file,
    recording continues with the screen off, and the clap starts within 1 ms of its marker. Not yet on an iPhone.
  - **Walk view** (the default): the map and the walker's dot. Nothing about how the sound is
    made: no zones, distance points or numbers. The dot shows its source: following GPS it is solid blue with an
    accuracy circle. Once dragged it is hollow, without the circle, and a "Back to GPS" button appears, so it's clear
    the sound no longer follows the walker. Only dragging moves it: on a walk, a tap is more likely a pan gone wrong.
  - **Rich view:** everything the walk view hides. The walk's box, zone overlays with their soft edges, distance
    points with a dashed line from the walker to each active one (the points of the zones playing),
    and lap points as rings with dotted, heavier lines. The distance to each engaged distance point is written on the
    middle of its line, and each lap point's lap count above it (`pointLabels`, `packages/walk/src/values/pointLabels.ts`).
    An m / ft button above the mute button sets the distances' units: one choice for every point, kept as the walker
    moves between zones (for the session; it starts in the locale's system). Tapping the map moves the dot too. Below the map, on web and
    on phones alike, the **metadata panel**.
  - **The metadata panel** shows values the zones may act on: the position, the walker's speed (GPS) and its
    average over the last 5 seconds, the temperature, the wind speed and direction, and the precipitation (type, and intensity while there is some). It
    is not admin data: zone and point configuration (polygons, soft edges, points) is edited in the admin (section
    5.2), not here. Zone levels, distances and laps are in the walk values but not yet in the panel.
  - **Its values are inputs.** Every row can be changed, and playback picks up the change right away, so the user
    hears how a zone responds. An edited row is tinted amber with a bar at its left and a "↺ Live: …" button that
    shows the live value and reverts to it; "Revert all" reverts every row. Edits last for the session only and are
    never saved.
  - **Units per row:** each convertible row (speed, temperature, wind speed) has its own button with both units on it
    ("°C / °F", "km/h / mph"), the one in use highlighted. Rows start in the locale's system. Values are stored in
    metric; a row converts what's typed.
  - **Zone descriptions:** optional text shown when the walker enters a zone. This is content for walkers, so it can
    appear in the walk view too. Not yet in the schema.
  - **How the rich view is shared between phones, the web walker and the admin** (decided 2026-09-28). Everything is
    shared except the panel's UI, which is written twice and kept thin:
    - **Map:** `packages/map/src/style.ts` defines every layer: `buildWalkStyle` (the basemap, labels and the walk's
      static sources), `POSITION_LAYERS` (the accuracy circle) and `richLayers()`. SoundMap takes `view`, and adds the
      position and rich layers below the labels: on web with `addLayer` once the style loads (the rich ones toggled
      by visibility), on native as `<GeoJSONSource>`/`<Layer>` components, because changing a native map's style
      prop reloads the whole map. The accuracy circle and the dashed lines are small GeoJSON sources recomputed from
      the position (`accuracyFeatures`, `linkFeatures`). The dot is the one per-platform piece (a maplibre-gl Marker,
      a ViewAnnotation).
    - **Walk state:** `useWalk()` in `packages/walk` takes the GPS fix and returns the live values zones may act on
      (`values/walkValues.ts`: the position, the speed and its average, the heading (the way the walker is walking, taken over a few meters: `packages/core/src/heading.ts`), each zone's level, each point's distance and bearing, lap counts, the weather), the
      session's overrides, and the effective values (live with the overrides applied), which playback reads. Every
      value has a key (`position`, `speed`, `avgSpeed`, `heading`, `zone:<id>`, `distance:<id>`, `laps:<id>`, `lapProgress:<id>`,
      `weather:<field>`); an override is set or reverted by key, and a present key is an edit, even with a null
      value. The position override is applied first, so the levels, distances, laps and weather follow the pin.
    - **Panel state:** `useMetadata()` in `packages/walk` (`metadata.ts`) turns a walk into the panel's rows (value,
      formatted live value, edited flag, input kind, unit toggle, `set`, `revert`) and holds all the logic: which
      values are shown, unit conversion, the per-row unit choice.
    - **Panel UI:** a React Native component in the walker and a DOM component in the admin. Each only maps rows to a
      label, an input and a revert control. What the panel shows changes in the hook, once.
    - **Not chosen:** react-native-web in the Vite admin (one panel component, but it ties the admin to RNW and breaks
      the first time the panel uses a native-only library), and a WebView of the admin page in the phone app (its Web
      Audio would not be the native playback, and it dies on screen lock).
    - On a phone, the rich view plays the device's own sound with real GPS, so a walk can be tuned in the park. Judge
      how the native rich map looks on a real device: the headless emulator doesn't draw dashed lines or the pin
      (section 5.4).
    - Whether walkers can reach the rich view (visible toggle, hidden gesture, development builds only) is not yet
      decided.

### 5.2 Admin: web only

Built 2026-09-29 (`apps/admin`, `npm run admin`; checked in headless Chrome).

- A separate Vite + React app (not react-native-web), used as a **local tool** to fine-tune one walk's geometry. It
  shares the rich view with the walker through `packages/map` and `packages/walk` (section 5.1).
- **The admin is the web walker's rich view** (the same Start screen, map, dot, playback and metadata panel; always
  rich, no Walk | Rich toggle), with two tabs where the panel's title was: **Metadata** (the panel as in the walker,
  a DOM twin of its component) and **Zones**. Playback follows every edit before it's saved, so a change can be
  heard where it's made.
- **Zones are code** (decided 2026-09-29): each folder in `packages/walk/src/behaviors/` is one zone, and the
  Zones tab lists every registered one with its registered points (section 5.3). **There is no way to add or remove a
  zone or a point in the admin**: only to place them. Selecting a zone shows its description and:
  - **Polygon:** any shape, one ring. Draw it (click corners on the map; click the first corner or press Enter to
    finish, Backspace takes one back, Escape cancels), or reshape it: drag a corner, right-click a corner to delete
    it (3 at least), click or drag a midpoint handle to add one. Midpoints between corners closer than 28 px are
    hidden until zoomed in. "Remove polygon" un-places the zone.
  - **Holes:** "+ Add hole" draws an area to cut out of the zone (a donut round the fields inside a track), the same
    way as the outline; each hole gets the same handles, and can be redrawn or removed.
  - **Soft edge** in meters.
  - **Points:** the zone's registered points, each with its name, id, kind (distance or lap), lap settings and live
    distance and lap count. "Place" (or "Move by clicking"), then a click on the map puts it there; "Remove from map"
    un-places it. While the zone is selected its placed points are dots on the map to drag (a dotted ring for a lap
    point).
  - A draft that doesn't parse lists its problems and can't be saved. Undo (Ctrl+Z) steps back one edit; a drag, or
    typing in one field, undoes at once. Discard reloads the file.
- **Saving** (Save, Ctrl+S) writes `walk-data/zone-data.json` through a dev-server endpoint (`/api/zone-data` in
  `apps/admin/vite.config.ts`: GET reads it, PUT replaces it). The admin formats it (`formatZoneData`: one feature's
  properties per line, one corner per line, coordinates to 6 decimals) so a change is a small git diff. The dev server
  doesn't import the file, so saving doesn't reload the page. **Publishing is a git commit plus a walker rebuild.**
- The editing is the admin's own layer on SoundMap's web map (`useZoneEditing`: maplibre-gl markers and a GeoJSON
  source), through two web-only SoundMap props: `onMap` (the map instance) and `tapMovesPin` (off while drawing or
  placing, so a click there doesn't move the dot).

**Zone preview** (built 2026-11-22; `apps/admin/preview.html`, served by the admin's Vite server): a page for writing a
zone's music without a map or a walk.

- **Ctrl+Shift+B** in any file of a zone (`packages/walk/src/behaviors/<zone>/`) plays that zone (the VS Code task in
  `.vscode/tasks.json` runs `scripts/preview-zone.mjs`; `npm run zone -- <zone>` from a terminal). The script starts the
  admin server if needed and switches an open preview page to the zone (`POST /api/preview-zone`, pushed to the page
  over Vite's websocket), or opens one.
- The page picks which zones to hear and at what level, and has a control for everything a zone can react to (speed,
  weather or none, distances, laps), turned into the same `WalkValues` a walk gives (`previewValues.ts`).
- **Saving a zone file swaps its code in** without a reload: the mixer crossfades a playing zone to its new version in
  time with the transport (`ZoneMixer.setBehaviors`), and if the new code throws, the old keeps playing and the error
  shows. This only works because nothing else the page imports imports the behaviors at runtime (`previewEngine.ts`).
- Like `walkPlayback`, the preview's engine is a plain store React subscribes to, on the same one audio context.

### 5.3 Walk data

```
walk-data/
  zone-data.json where the zones are (polygon, soft edge) and their distance and lap points
  map.pmtiles    Protomaps extract of the walk area (with a margin)
```

- **One walk only.** The apps know about a single walk, read from `walk-data/`. Multi-walk support can come later.

- **`zone-data.json` is GeoJSON** (built 2026-09-28; parser, schema and levels in `packages/core/src/zones.ts`):
  - The **zones and their points are registered in code** (the behavior files, below); the file only places them.
    A **Polygon** feature places a zone: `id` (the registered zone's), `softEdge` (meters, default 0). Its name
    comes from the registration. The first ring is the outline; any more are **holes** (added 2026-09-29), areas
    cut out of it such as the fields inside a running track, each inside the outline. Outlines are turned
    counter-clockwise and holes clockwise on load. A hole is outside the zone: silent, and the GPS dead band applies
    at its edge as at the outline's. An id with no registered zone is an error; a registered
    zone with no polygon isn't on the map and doesn't play.
  - **Edges:** hard by default (full level inside, silent outside). A `softEdge` ramps the level linearly from 0 at the
    nearest edge, the outline's or a hole's, to full that far inside. The map shades the ramp: nested insets of the
    zone (`insetPolygons`, Clipper: the outline moves in and the holes grow) stack opacity from faint at the edge to
    the full zone color, so the shading follows the zone's shape.
  - **Zones overlap and layer:** every zone containing the walker plays at its own level (`zoneLevels`).
  - A **Point** feature places a registered point: `id` only. Its name, its zone, whether it's a distance or a lap
    point, and the lap settings are in the registration (decided 2026-09-29). An id no zone registers is an error; a
    registered point with no position has no distance. The walker's distance to every placed point is always
    calculated (`pointDistances`). There are no global points: every point belongs to the zone that registers it. How
    a level or distance shapes the sound is up to each behavior (playback, below).
  - **Lap points:** a point registered with `kind: 'lap'` also counts the walker's laps (`trackLaps`,
    `packages/core/src/laps.ts`), for music that builds up with each lap round a track or loop. A lap is a
    **distance walked** (changed 2026-12-03; it used to be one net turn round the point, which lost the way round
    walked off the track and suffered from a locked phone's sparse fixes): every meter walked in the point's zone
    adds to the lap in progress, and a lap completes every `lengthM`. A step counts once the walker is 10 m from where
    the last one ended (GPS wander standing still adds nothing), and a step over 150 m is a jump, not counted.
    Settings (`laps` in the registration), all optional: `lengthM` (meters per lap, default 400; the walking track
    sets 480, its path's length) and `reset` (`never`, or `zoneExit` to start again from 0 when the walker leaves the
    point's zone). A zone's lap point counts only inside the zone, using the same GPS dead band as the zone's level.
    Leaving the zone **pauses** the lap in progress: the distance is kept and counting picks up wherever the walker
    comes back in, but the distance walked outside doesn't count. The counts are the walk's (`useLaps` in
    `useWalk`), not a zone sound's, so they outlive leaving the zone. Each count gives completed `laps` plus
    `progress` (0 to 1) through the next.
  - **Behaviors are zones** (decided 2026-09-29). Each behavior is a folder in `packages/walk/src/behaviors/`: its
    `index.ts` holds the patterns (what plays when) and default-exports a `Behavior`, `voices.ts` holds its
    instruments (Tone.js nodes that play a note when told to), and anything else only that zone uses gets a file of
    its own beside them (tennis-courts: `blocks.ts`, `barSwitch.ts`). The `Behavior`: the zone's `id`, `name`, a `description` for the admin, its `points` (each an `id`,
    `name`, `kind: 'distance' | 'lap'` and, for a lap point, optional `laps` settings), and `sound(context, output)`,
    called **once** as the walker enters the zone: it makes the zone's Tone.js nodes, connects them to `output` (the
    zone's own gain; the level is applied for you), and returns a `ZoneSound`: an optional `update(context)` called on
    every change of the walk's values, and `dispose()` (types in `behaviors/types.ts`; rules in section 4). `BEHAVIORS` in
    `behaviors/index.ts` registers them by hand (Metro only bundles imports it can see). Registering one makes the
    zone and its points: the admin lists them, and `zone-data.json` places them by id. Zone and point ids share one
    namespace and must be unique (`checkRegistered`); renaming an id leaves its position behind.
    Settings such as a root note or a gain are constants in the file: there are no per-zone parameters in the JSON.
  - **What a behavior gets** (`BehaviorContext`): the zone's `level`, the `zone`, **`points`** and **`walk`**, all
    the walk's values (position, speed and average speed, heading, zone levels, distances, bearings, laps, weather). `points` holds the points of **every
    zone playing now**, its own and the others', by id (`points['track-center']?.laps`), each with `name`, `zone`,
    `kind`, live `distance` in meters (null until placed), `bearing` (degrees clockwise from north; against `walk.headingDeg`, `pointDirection` in `music/direction.ts` pans a point's voice to where it is around the walker) and `laps`, a lap point's `{ laps, progress, counting }` or
    null. A point is there exactly while its zone plays, so another zone's point needs `?.`.
  - **What plays** (2026-11-25): `benches` (since 2026-12-03 exactly what `shade` plays: a brown-noise bed under FM
    bells set by the weather), `tennis-courts` (a noise bed under net and ball lines; accordion lines instead above a brisk walk,
    1.8 m/s average), `playground` (filtered noise under a 24-cycle arrangement in G: marimba, bass, hats, celesta and
    organ) and `around-playground` (the playground's noise bed alone). Every other zone is `silent`
    (`music/silent.ts`). Ideas for the rest are in `behaviors/ideas.txt`.
  - **The walk's zones** (provisioned 2026-09-29 from OpenStreetMap):
    `ardsley-park` (the park, soft edge 30 m, less the parking loop and restroom at the Tennis and Jefferson
    corner: its western edge is one straight line, set 6 m outside the walking path), `woods` (from the park's
    Meyer Avenue edge across the walking track to its hole; distance point `darkest-point`, the darkest spot in the
    woods), `shade` (a rectangle from the library's northeast side along the park's southeast edge to its east
    corner, out to the basketball court and hockey rink, and past the rink a part up to the woods that crosses the
    walking track to its hole, as the woods do; its west corner is cut back to keep 5 m clear of the footpath from
    the library's circle, which crosses from the library straight into `around-playground`), `benches` (from the western edge along Jefferson past Central, round the tennis courts, which are cut out as a
    hole), `walking-track` (a band 8 m either side of the path round the baseball, softball and soccer fields, the
    fields inside as a hole; lap point `track-center`), `baseball-field`, `softball-field`, `soccer-field`,
    `basketball-court`, `hockey-rink`, `tennis-courts` (both courts) and `playground`, each its OpenStreetMap
    outline, `inter-field-east` and `inter-field-west` (the open ground inside the walking track,
    between it and the baseball and soccer fields, on each side; a small piece on the east between the soccer and
    softball fields stays in no zone), `around-playground` (all the open ground around the playground, between the benches, the walking track,
    the basketball court, `shade` and the library, touching none of them), and `library` (a rectangle in the south corner at Maple and Jefferson, from the playground's side to the
    midline of the gap between the playground and the basketball court, clipped to the park; distance point
    `library-box` at the center of the path circle). Zones overlap: the fields lie under the track's band, and everything is inside the park.
  - **Playback** (rewritten for Tone.js 2026-11-22, `packages/walk/src/playback/mixer.ts`): the zone mixer (section 3.4).
    The walker starts playback when it opens (section 5.1, no play button) and passes every change of the values to
    the mixer, which starts, updates, fades and disposes zones. This also gives crossfades: a zone fades in and out
    with its level, and over 1 s when the walker leaves it. Covered by unit tests on a fake audio layer
    (`playback.test.ts`) and checked on web.

- **Behavior is code only.** There is no music code in the JSON.
- Behavior files stay free of React Native imports, so the admin and the zone preview play them too.
- `parseZoneData(json, registered)` (`packages/core/src/zones.ts`) checks the file against the registered zones, and a
  Jest test (`packages/walk/src/walkArea.test.ts`) keeps `zone-data.json` valid and the registration sound (unique
  ids, valid lap settings), so a renamed zone or point fails in CI, not mid-walk. `parseWalkData` and the walk's bounds, overlay and weather station are in
  `packages/walk/src/walkArea.ts`, shared by both apps.

### 5.4 Map

- MapLibre on every platform: `@maplibre/maplibre-react-native` (11.x, Expo plugin) on native, `maplibre-gl` with the
  `pmtiles` protocol on web.
- The shared part is a `SoundMap` component with `.native.tsx` / `.web.tsx` implementations, one style, and the walk's
  GeoJSON. The admin reuses the web implementation and adds polygon editing.
- **Tiles:** one Protomaps `.pmtiles` file for the walk, bundled into the app. This works offline and needs no API key,
  vendor or bill. Changing the walk area means re-running `pmtiles extract --bbox=…` into `walk-data/map.pmtiles`.
- **Spike result (Android, Pixel 10, 2026-09-28): works.** Branch `spike/maplibre-pmtiles` (worktree
  `../Sound_Walk-map-spike`), `@maplibre/maplibre-react-native` 11.4.0 (MapLibre Native Android 13.6.1).
  - Loading: add `pmtiles` to Metro's `assetExts`, `require()` the file, `Asset.downloadAsync()`. On Android release
    that copies it from the APK into the cache dir and returns a real `file://` path; the vector source URL is
    `pmtiles://` + that path. No manual copy step. Loads ~0.4 s after mount; also cold-starts in airplane mode.
  - Style: `@protomaps/basemaps` `layers(...)` with symbol layers dropped (labels need glyph fonts, a network fetch).
    Labels were added later with bundled glyphs (see packages/map below).
  - Audio: the map costs nothing measurable. Synth demo load 27.5% unmounted, 30.6% idle map, 26.6% while panning
    hard (1 over-budget callback, within normal spread). Plays through screen lock with the map mounted (AAudio stream
    stays started, no scheduler skips), and the map redraws after unlock.
  - Pin: tap-to-move and dragging the `ViewAnnotation` both work (drag confirmed by hand; adb gestures pan the map
    instead, so it can't be automated that way).
  - Outside the extract the map is blank gray; the real map should clamp the camera to the tile bounds.
  - Not yet verified then: iOS, and the web half (verified since, below).
- **packages/map (2026-09-28):** `SoundMap.native.tsx` and `SoundMap.tsx` (web; the default file, so Vite picks it
  without extra config). The walker loads the tiles with expo-asset on both platforms (`apps/walker/src/useWalkTiles.ts`).
  - **Web works** (Chrome, Expo dev server and `expo export`): offline tiles over byte-range requests, overlay, pin tap
    and drag, and the music playing through Expo web (then Strudel; Tone.js since 2026-11-22).
  - maplibre-gl 6 finds its worker through `import.meta.url`, which Metro rewrites. `packages/map/scripts/copy-web-worker.js`
    (the walker's postinstall) copies the worker into `public/maplibre/`, and `SoundMap.tsx` calls `setWorkerUrl`.
  - **Labels, offline:** English labels from `layers(..., { labelsOnly: true, lang: 'en' })`, drawn above the overlay.
    The fonts are Protomaps' Noto Sans glyphs (SIL OFL, `packages/map/glyphs/OFL.txt`), renamed without spaces
    (`NotoSans-Regular`, `-Medium`, `-Italic`), one range each (`0-255`): every name in the current extract is ASCII.
    If a new extract has non-ASCII names, add the ranges they need from `protomaps/basemaps-assets`. Web serves them
    from `public/glyphs/`. Native copies them into `cache/glyphs/<font>/<range>.pbf` (`nativeGlyphs.ts`), because
    MapLibre reads them through a `{fontstack}/{range}` URL template. Verified on web and the Pixel 10.
  - **POIs and icons:** Protomaps' `sprites/v4/light` sheet (MIT, from tangrams/icons; `packages/map/sprites/`) gives
    the POI, one-way arrow, highway shield and town icons. The 2x files are stored as `light-2x.*` because Metro reads
    `light@2x.png` as a screen-density variant of `light.png`; both copy steps restore the `@2x` names MapLibre asks
    for. Native writes the sprite JSON back out from the imported object (Metro treats `.json` as code). Verified on web.
  - **Sports fields and playgrounds:** the tiles have both (OpenStreetMap `leisure=pitch` / `playground`, landuse kinds
    `pitch` and `playground`), but the Protomaps style skips pitches and fills playgrounds in the park green. `style.ts`
    adds a fill and outline for each above the park layers. The pitch shapes don't carry the sport.
  - **Other features Protomaps hides** (checked by running every feature near Ardsley Park through the style):
    `waterway=drain` streams like Ardsley Creek (now drawn and labeled like streams), nature reserves in the park
    green (now with a dashed edge), and POI kinds outside its list (the park's information board is now shown). Stop
    signs and pedestrian crossings stay hidden. Icons Protomaps' sheet lacks come from a second sheet, `walk*`
    (`packages/map/scripts/build-walk-sprite.mjs`), referenced as `walk:<name>`.
  - **Field sports:** OpenStreetMap has a `sport` on every field in Ardsley Park (baseball, softball, soccer, basketball,
    hockey, two tennis courts; no names), but Protomaps' tiles drop it: pitch shapes carry only `kind`.
    `npm run walk-data:park-labels` fetches them from the Overpass API into `walk-data/park-labels.json` (one point
    per field with a sport, plus each playground as "Playground" or its name, for the whole tile area; re-run after
    re-cutting the tiles), and SoundMap labels them from zoom 16 (`parkLabels` prop).
  - **Restrooms:** Protomaps' toilets icon is a toilet roll; the walk sprite's `toilets` (a man | woman restroom sign)
    replaces it.
  - **Android works** (Pixel 10, release build): tiles, zone fill, dashed outlines and the pin all draw; tapping moves
    the pin. The headless emulator (software GL) draws the tiles and the fill but not the pin (`ViewAnnotation`) or the
    dashed line layers, and logs no errors, so use it for logic, not for judging how the map looks.

### 5.5 Repo layout

npm workspaces, scaffolded 2026-09-28:

```
apps/walker/     Expo + Expo Router (iOS, Android, web)
apps/admin/      Vite + React (web): the admin and the zone preview (src/preview/, preview.html)
packages/core/   walk schema, geometry, zone logic (pure TS)
packages/map/    MapLibre style + SoundMap (.native / .web)
packages/walk/   src/: the zones (behaviors/, one folder each) and what they share (music/, noise/); hooks/ (useWalk:
                 walk values and session overrides, useMetadata, useWalkPlayback, ...); values/ (the walk's values,
                 metadata rows, point labels, weatherService); playback/ (zone mixer, walkPlayback service, on
                 Tone.js); samples/ (loading, and which ship); debug/ (zone debug); walkArea. Bundled sample packs in
                 samples/. No RN imports of its own
walk-data/       the walk's data (section 5.3)
scripts/         sideloading, park labels, zone-debug clips, soundfont samples, licenses.mjs, preview-zone.mjs, icons.mjs
```

The audio library (rn-web-audio-compat) stays a separate repo, consumed as a dependency.

## 6. Build, test, diagnostics

| Platform | Build                                                                                                                                                                                                                                               | Diagnostics                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Android  | `npx expo run:android --variant release --no-bundler` in `apps/walker/`, locally on Linux (Pixel 10 over USB, or the headless emulator for correctness only)                                                                                        | `adb logcat`, `adb logcat -b crash`, `adb bugreport` for ANRs                        |
| iOS      | GitHub Actions unsigned build, then Impactor over USB (`npm run ios:fetch-ipa && npm run sideload:install`). Ask before triggering it, as with rn-web-audio-compat's `iOS example build` workflow.                                                                  | `pymobiledevice3 syslog live --process-name ArdsleyParkSoundWalk`, `pymobiledevice3 crash pull` |
| Web      | the walker through Expo's dev server, the admin and the zone preview (`npm run admin`, `npm run zone -- <zone>`). Published to GitHub Pages by `.github/workflows/pages.yml` on every push to `main`                                              | browser devtools                                                                     |

Here: `npm test` (Jest in each workspace: zone logic, the mixer on a fake audio layer, behavior helpers, zone debug,
the walk data), `npm run typecheck`, `npm run lint`. Audio-layer checks live in rn-web-audio-compat: `npm test`,
`npm run parity` (C++ vs JS kernels), its example app's device suite (`EXPO_PUBLIC_AUTORUN=1`: 122 Web Audio
conformance tests and 52 Tone.js checks) and its audio-load meter (`measureAudioLoad`: native render time as a share of
real time, 2.67 ms budget per 128-frame block).

## 7. Status and open items

**Audio layer, on-device.** rn-web-audio-compat passes 122/122 Web Audio conformance tests and 52/52 Tone.js checks on a
Pixel 10 (RNAA 1.0.2, Expo SDK 58) and an iPhone 13 (RNAA 1.0.1), the same as in Chrome. Under Strudel, the walker
played through screen lock on both phones.

**Open**

- **The walker on Tone.js hasn't run on a device yet.** The cut-over (2026-11-22) is checked on web and in unit tests
  only. Next: an Android release build on the Pixel, then the iOS build, and a locked-screen walk on each: playback,
  zone debug, mute, and the audio load of the four playing zones.
- **Most zones are silent:** 4 of 16 play (section 5.3).
- **Map on native, deferred:** the labels, POI icons and sports fields were checked on the Pixel (2026-09-28), but the
  later map work is verified on web only: the second sprite sheet (`walk:*` icons, which needs MapLibre Native's
  multi-sprite support), the creek, the sanctuary edge, and the field-sport and playground labels.
- **Apps (section 5):** the monorepo, the map (Android and web; iOS not yet checked), zone data with levels,
  point distances and lap counts, the current weather, the position source (GPS, or the pin; section 5.1) and the
  shared walk state with session overrides (`useWalk`, `packages/walk`), the walk and rich map views and the
  metadata panel (section 5.1; checked on web only, 2026-09-29) are built. GPS is checked on the Android emulator
  only: not yet on a phone, walking, or with the screen locked.
  Playback with per-zone fades (section 3.4) is built. The admin (section 5.2) is built and checked in headless Chrome
  (2026-09-29); the zone preview since 2026-11-22. Not built: zone descriptions for walkers.
