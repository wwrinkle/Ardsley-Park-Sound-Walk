# Sound Walk: architecture

How the system is put together **now**, and what is decided for the parts not yet built. This is a description of
the current state, kept short on purpose. How each limit below was found, with device evidence, is in the two
libraries' `docs/FINDINGS.md`; per-feature status is in their `COVERAGE.md` files. [CLAUDE.md](../CLAUDE.md) has the
device workflows.

Last updated: 2026-09-29.

## 1. What it is

A location-reactive generative music walk. As a walker moves through zones on a map, [Strudel](https://strudel.cc)
patterns start, change and fade. The music is generated live on the phone and must keep playing with the screen locked.

That last requirement shapes everything. A web view throttles timers when the screen locks, which killed the
earlier Capacitor prototype (`Sound_Walk_capacitor`). This app is React Native (Expo) so that Strudel runs in Hermes and
the audio renders natively.

## 2. System overview

```mermaid
flowchart TB
  subgraph apps["Apps (planned, section 5)"]
    walker["Walker<br/>iOS · Android · web demo"]
    admin["Admin<br/>web only, local tool"]
  end
  data[("Walk data<br/>zone-data.json + map.pmtiles<br/>one walk, in the repo")]
  subgraph audio["Audio stack (built)"]
    strudel["@strudel/* + superdough<br/>(unmodified)"]
    rns["rn-strudel<br/>AGPL-3.0"]
    compat["rn-web-audio-compat<br/>MIT"]
    rnaa["react-native-audio-api 0.13.5<br/>(+ install-time native changes)"]
  end
  admin -- edits --> data
  data -- bundled into build --> walker
  walker --> strudel
  strudel --> rns --> compat --> rnaa
```

On web, the bottom three layers aren't used: the browser already has the Web Audio API, and rn-strudel's web entry
runs stock Strudel directly (section 3.4).

## 3. Audio stack

### 3.1 Layers

| Layer                                                               | Role                                                                                                                                                                                                                                                                                                 | Where                            |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `@strudel/core`, `@strudel/mini`, `@strudel/webaudio`, `superdough` | Pattern language, scheduler, sound engine. Used **unmodified**.                                                                                                                                                                                                                                      | npm                              |
| **rn-strudel** (AGPL-3.0)                                           | Makes superdough run on React Native: its 11 worklet processors ported (JS reference + C++ kernels), native wave-shaper versions of shape/distort/crush, working delay/reverb, crackle pool, the `@kabelsalat/web` packaging fix, and `initStrudel()`.                                               | `~/Projects/rn-strudel`          |
| **rn-web-audio-compat** (MIT)                                       | Generic Web Audio on React Native: `AudioWorkletNode` shim, `DynamicsCompressorNode`, channel merger/splitter, browser-style globals, `LiveAudioParam` automation, C++ kernel registry, FDN reverb, native scheduler clock, background playback, render-time meter, fixes to react-native-audio-api. | `~/Projects/rn-web-audio-compat` |
| **react-native-audio-api** (RNAA)                                   | Native audio graph (CoreAudio / Oboe), render thread, built-in nodes, worklet nodes.                                                                                                                                                                                                                 | npm, pinned `0.13.5`             |

**License boundary:** nothing derived from superdough (JS or C++) may go into rn-web-audio-compat. Anything ported
from superdough lives in rn-strudel.

Both libraries are public GitHub repos, installed from there (`github:wwrinkle/<lib>` in
[apps/walker/package.json](../apps/walker/package.json)). They won't be published to npm.

### 3.2 Startup order

```ts
import 'rn-strudel/environment'; // must be the FIRST import: browser-style globals
import { initStrudel } from 'rn-strudel'; // before any @strudel/* or superdough module evaluates
const { scheduler } = await initStrudel(); // from a user gesture
```

The globals have to exist before superdough's modules evaluate, because those modules probe for browser globals at
import time. See "Hard rules" below.

### 3.3 Native changes (install time)

RNAA's stable release has no extension API, so both libraries change its installed source at `npm install`:

1. `rn-web-audio-compat-apply` copies new files and applies `native/rnaa-0.13.5/rnaa.patch`. This adds the C++ kernel
   registry and render timing, and fixes the fan-out, disconnect and lock bugs, plus the Android buffer size.
2. `rn-strudel-apply` runs step 1, then **adds only new files** (its kernels, under `dsp/rnwac_ext/`), then fixes
   `@kabelsalat/web`'s `"main"`.
3. The app's `postinstall` runs `rn-strudel-apply` again as a safety net.

All three steps are idempotent. After any of them changes anything, **rebuild the native app**. RNAA must stay at
exactly `0.13.5` until the patch is ported to a newer version.

### 3.4 How an effect runs

Each worklet processor exists in up to three forms, chosen at runtime:

| Form                                            | Used for                                                                                               | Audio-thread cost                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| C++ kernel inside RNAA's worklet node           | coarse, transient, djf, ladder, lfo, envelope, pulse, supersaw, compressor, feedback delay, FDN reverb | Native, no JS                                                    |
| Built-in nodes (`WaveShaperNode` + gains)       | shape, distort, crush                                                                                  | Native, no JS                                                    |
| JS worklet (`process()` in the worklet runtime) | Reference implementation and A/B fallback                                                              | High: roughly 10–20% of the block budget per voice on a Pixel 10 |

The JS versions are the spec. C++ kernels are checked against them for bit-close output by the parity harness
(`npm run parity` in each library). The fallbacks are selected with `setNativeProcessorsEnabled(false)`.

### 3.5 Scheduling and background playback

- **Scheduler clock:** Strudel's `setInterval` is replaced by ticks from a looping silent buffer source's native
  position events (`nativeClock`). Plain JS timers stop on Android when the screen locks.
- **Android:** a foreground-service playback notification is shown while audio plays (`backgroundPlayback`), with
  `POST_NOTIFICATIONS` requested at runtime.
- **iOS:** the background audio mode comes from RNAA's Expo plugin.
- **Result:** confirmed playing in time through screen lock on both iPhone and Pixel.

### 3.6 Web

rn-strudel's `browser` entry (`src/index.web.ts`) exposes the same `initStrudel()` on stock `@strudel/webaudio`. Shared
app code imports `rn-strudel` the same way on every platform, with no platform checks. The browser must still start
audio from a user gesture.

## 4. Hard rules

These are platform limits the code must respect. Each one produced a silent failure or a crash before it was found.
Details are in the libraries' `docs/FINDINGS.md`.

| Rule                                                                                                                                                                                            | What happens otherwise                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| A JS worklet's `process()` references only its arguments, its own locals and true globals. Helpers go **inside** it; any separate helper function it calls needs its own `'worklet'` directive. | Silent failure, or the whole app aborts on the audio thread. Jest parity tests cannot catch this. |
| Wrap the whole body of every worklet callback in `try/catch`.                                                                                                                                   | Uncaught exception becomes `std::terminate`, and the app dies with no log.                        |
| No graph cycles. Build feedback inside one worklet or kernel.                                                                                                                                   | RNAA silently refuses the edge, so there are no repeats.                                          |
| Keep an upstream source running for any tail (delay, reverb, release).                                                                                                                          | The downstream graph stops rendering when the sources stop.                                       |
| Never use a Reanimated `SharedValue` from an audio callback. Use `createSynchronizable`.                                                                                                        | UI/audio deadlock on Android.                                                                     |
| No plain `setInterval`/`setTimeout` for anything that must run in the background on Android. Use the audio clock.                                                                               | Timers freeze on screen lock.                                                                     |
| Node fan-out relies on explicit stereo channel mode (already forced by the compat layer). Don't undo it.                                                                                        | The second consumer gets silence or corrupted audio.                                              |
| Polyfilled globals must load before superdough evaluates. When adding one, grep for every probe shape: `new X(`, `X.prototype.`, `typeof X`, `instanceof X`.                                    | White screen at launch, crash before React mounts.                                                |
| Call `resetGlobalEffects()` when a pattern or zone change should start with clean effects (`initStrudel` does this on start by default).                                                        | Orbit effects such as the DJ filter persist across patterns.                                      |
| Start the device log tail (`pymobiledevice3 syslog live`, `adb logcat`) **before** relaunching.                                                                                                 | Startup crashes are too fast to catch.                                                            |

## 5. Apps

The walker ([apps/walker/App.tsx](../apps/walker/App.tsx)) has the map views, the metadata panel and plays the walk's
zones by itself (section 5.3, playback). The demo harness it replaced moved into the libraries' `example/` apps. The design below was agreed on
2026-09-25.

### 5.1 Walker: iOS, Android, web

- One Expo + Expo Router codebase.
- **Native** is the real walk: GPS, background audio, screen lock.
- **Web is a demo and a debugging tool, with full sound.** The user drops or drags a pin on the map and hears the
  real music for that spot: the same behavior code and the same Strudel patterns, playing through the browser's Web
  Audio. Its main job is **debugging zone musical themes**: moving the pin through zones and across their edges to hear
  each theme, the transitions and the crossfades without walking. It should show which zones are active and at what
  mix level. The only things it lacks are GPS and background playback (a browser tab can't survive screen lock).
- **Web and device sound close but not identical.** The web runs stock superdough, so it is the reference sound.
  Known device differences: supersaw is mono, `.room()` uses the FDN reverb instead of convolution (similar character,
  level matched), and shape/distort clamp very hot input. Tune themes on the web, then confirm them on a device.
- **Position:** GPS on native (`useGps()`, `apps/walker/src/useGps.ts`), and the pin. The pin is an override of the
  position (`useWalk`, below): dragging the dot moves it, "Back to GPS" reverts it. Web has no GPS, so it starts with the
  pin in the middle of the walk and can't revert. Everything after the position (zone lookup, crossfades, pattern
  changes) is shared code.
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
    Android (the scheduler's `start()` starts the Android playback service and activates the iOS audio session, and
    both platforms restrict that), so the scheduler starts as soon as the walker opens and never stops
    (`useWalkPlayback`, on the plain service `walkPlayback`: `packages/walk/src/playbackService.ts`, `strudelPlayback.ts`). Outside every zone it plays `silence`, and the music
    comes in when the position (GPS or the dragged dot) enters a zone and goes quiet when it leaves. Outside, the
    walker shows "Walk into the park to hear the music." Web does the same. Browsers only start audio from a user
    gesture, so on web a Start screen (one big ▶ Start button) comes first, and the map loads after it
    (`audioGate.web.ts`; Firefox's `navigator.getAutoplayPolicy` can skip it). Native has no Start screen. The cost:
    the Android playback notification shows, and the audio thread runs, for as long as the walker is open.
  - **Mute** (added 2026-09-29): a 🔊 / 🔇 button at the bottom right of the map, in every view and in the admin.
    It sets superdough's master gain to 0 and nothing else: the scheduler keeps playing, so the audio session and the
    Android playback service stay up and the music is where it should be when unmuted. For the session only.
    Checked on web (the output peak drops to 0 muted, the audio clock keeps running); not yet on a device.
  - **Zone debug** (added 2026-10-05): a walker built with `EXPO_PUBLIC_ZONE_DEBUG=1` speaks what the walk hears,
    through Strudel like the music, so the zones can be checked on a walk with the screen locked
    (`packages/walk/src/zoneDebug.ts`). Every playing zone says its name every 4 s at its level, zones a second apart
    by their place in the behavior list. A zone's lap point says "Lap n" (completed laps, from 0) between the names. A
    zone's distance point plays pink noise, silent at the zone's corner farthest from the point and loudest on it.
    Each plays only while its zone plays. The clips (`apps/walker/assets/zone-debug/`) are spoken offline by
    `scripts/zone-debug-clips.py` (Piper), which also writes `apps/walker/src/zoneDebugClips.ts`; re-run it after
    adding or renaming a zone. They load through rn-strudel's `bundledSamples()`. `[zone-debug]` log lines give the
    playing zones and lap counts whenever they change, to read against what was heard. Checked on web and in an
    Android release build on the emulator (two laps fed as GPS fixes: "Lap 0", "Lap 1", "Lap 2"); the noise's level
    is unit-tested, not measured on a device.
  - **Walk view** (the default): the map and the walker's dot. Nothing about how the sound is
    made: no zones, distance points or numbers. The dot shows its source: following GPS it is solid blue with an
    accuracy circle. Once dragged it is hollow, without the circle, and a "Back to GPS" button appears, so it's clear
    the sound no longer follows the walker. Only dragging moves it: on a walk, a tap is more likely a pan gone wrong.
  - **Rich view:** everything the walk view hides. The walk's box, zone overlays with their soft edges, distance
    points with a dashed line from the walker to each active one (the points of the zones playing),
    and lap points as rings with dotted, heavier lines. The distance to each engaged distance point is written on the
    middle of its line, and each lap point's lap count above it (`pointLabels`, `packages/walk/src/pointLabels.ts`).
    An m / ft button above the mute button sets the distances' units: one choice for every point, kept as the walker
    moves between zones (for the session; it starts in the locale's system). Tapping the map moves the dot too. Below the map, on web and
    on phones alike, the **metadata panel**.
  - **The metadata panel** shows values the patterns may act on: the position, the walker's speed (GPS) and its
    average over the last 5 seconds, the temperature, the wind speed and direction, and the precipitation (type, and intensity while there is some). It
    is not admin data: zone and point configuration (polygons, soft edges, points) is edited in the admin (section
    5.2), not here. Zone levels, distances and laps are in the walk values but not yet in the panel.
  - **Its values are inputs.** Every row can be changed, and playback picks up the change right away, so the user
    hears how a pattern responds. An edited row is tinted amber with a bar at its left and a "↺ Live: …" button that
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
    - **Walk state:** `useWalk()` in `packages/walk` takes the GPS fix and returns the live values patterns may act on
      (`values.ts`: the position, the speed and its average, each zone's level, each point's distance, lap counts, the weather), the
      session's overrides, and the effective values (live with the overrides applied), which playback reads. Every
      value has a key (`position`, `speed`, `avgSpeed`, `zone:<id>`, `distance:<id>`, `laps:<id>`, `lapProgress:<id>`,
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
- **Zones are code** (decided 2026-09-29): each behavior file in `packages/walk/src/behaviors/` is one zone, and the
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
  - **Lap points:** a point registered with `kind: 'lap'` also counts the walker's laps around it (`trackLaps`,
    `packages/core/src/laps.ts`), for patterns that build up with each lap round a track or loop. A lap is one net
    turn of the direction from the point to the walker, whatever the loop's shape, so walking back and forth or GPS
    jitter adds nothing. Settings (`laps` in the registration), all optional: `minRadius` (meters, default 15) and `maxRadius` (default none) bound
    the loop, and leaving that ring drops the lap in progress; `direction` (`either`, `clockwise`,
    `counterclockwise`); `reset` (`never`, or `zoneExit` to start again from 0 when the walker leaves the point's
    zone). A zone's lap point counts only inside the zone, using the same GPS dead band as the zone's level.
    Leaving the zone **pauses** the lap in progress (changed 2026-09-29; it used to drop it): progress is kept and
    counting picks up on return, but the way round walked outside doesn't count. So cutting a corner through the
    walking track's hole costs a few degrees, not the lap. Each count gives completed `laps` plus `progress` (0 to 1)
    through the next.
  - **Behaviors are zones** (decided 2026-09-29). Each behavior is one file in `packages/walk/src/behaviors/`,
    exporting a `Behavior`: the zone's `id`, `name`, a `description` for the admin, its `points` (each an `id`,
    `name`, `kind: 'distance' | 'lap'` and, for a lap point, optional `laps` settings), and `sound`, a function from a
    `BehaviorContext` to **one Strudel pattern**, free to do any calculation first. `BEHAVIORS` in
    `behaviors/index.ts` registers them by hand (Metro only bundles imports it can see). Registering one makes the
    zone and its points: the admin lists them, and `zone-data.json` places them by id. Zone and point ids share one
    namespace and must be unique (`checkRegistered`); renaming an id leaves its position behind.
    Settings such as a root note or a gain are constants in the file: there are no per-zone parameters in the JSON.
  - **What a behavior gets** (`BehaviorContext`): the zone's `level`, the `zone`, **`points`** and **`walk`**, all
    the walk's values (position, speed and average speed, zone levels, distances, laps, weather). `points` holds the points of **every
    zone playing now**, its own and the others', by id (`points['track-center']?.laps`), each with `name`, `zone`,
    `kind`, live `distance` in meters (null until placed) and `laps`, a lap point's `{ laps, progress, counting }` or
    null. A point is there exactly while its zone plays, so another zone's point needs `?.`.
  - **The walk's zones** (provisioned 2026-09-29 from OpenStreetMap; every behavior plays `silence` for now):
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
  - **Playback** (built 2026-09-29, `packages/walk/src/playback.ts`): `walkPattern(zones, values)` calls each
    playing zone's behavior and `stack()`s the patterns (`silence` when none plays). A behavior that throws or
    returns something other than a pattern is skipped with a warning, and the rest still play. The walker starts playback when it opens (section 5.1, no play button) and rebuilds the pattern whenever the values change; the scheduler swaps it in without a restart. Checked on web (2026-09-29, with the earlier placeholder
    behaviors): they played, and moving the pin out of the zones went silent mid-play.

- **Behavior is code only.** There are no Strudel strings in JSON for now (Hermes supports `evaluate()`, so that can
  be revisited).
- Behavior files stay free of React Native imports, so the admin plays them too.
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
  - Not yet verified: iOS, and the web half (maplibre-gl + pmtiles, and rn-strudel's web build through Expo web).
- **packages/map (2026-09-28):** `SoundMap.native.tsx` and `SoundMap.tsx` (web; the default file, so Vite picks it
  without extra config). The walker loads the tiles with expo-asset on both platforms (`apps/walker/src/useWalkTiles.ts`).
  - **Web works** (Chrome, Expo dev server and `expo export`): offline tiles over byte-range requests, overlay, pin tap
    and drag, and rn-strudel playing through Expo web.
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
apps/admin/      Vite + React (web)
packages/core/   walk schema, geometry, zone logic (pure TS)
packages/map/    MapLibre style + SoundMap (.native / .web)
packages/walk/   the zones (behaviors/), shared React state: useWalk (walk values, session overrides), useMetadata,
                 playback (walkPlayback service + useWalkPlayback, through rn-strudel), the walk's area (walkArea). No RN imports of its own
walk-data/       the walk's data (section 5.3)
```

The audio libraries stay separate repos, consumed as dependencies.

## 6. Build, test, diagnostics

| Platform      | Build                                                                                                                                                                                                                                           | Diagnostics                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Android       | `npx expo run:android --variant release --no-bundler` in `apps/walker/`, locally on Linux (Pixel 10 over USB, or the headless emulator for correctness only)                                                                                    | `adb logcat`, `adb logcat -b crash`, `adb bugreport` for ANRs                        |
| iOS           | GitHub Actions unsigned build, then Sideloader over USB (`npm run ios:fetch-ipa && npm run sideload:install`). This repo is private, so its builds cost money: ask first. The libraries' `iOS example build` workflows are free (public repos). | `pymobiledevice3 syslog live --process-name SoundWalk`, `pymobiledevice3 crash pull` |
| Web reference | each library's `web-demo/` (Vite): the same rows on stock browser Web Audio / Strudel                                                                                                                                                           | browser devtools                                                                     |

Checks live in the libraries: `npm test` (rn-strudel: JS processor parity against superdough's real classes),
`npm run parity` (C++ vs JS kernels), the example apps' device suites (`EXPO_PUBLIC_AUTORUN=1`: 109 Web Audio self-tests,
27 Strudel feature rows), rn-strudel's Benchmarks panel and its audio-load meter (native render time as a share of real
time, 2.67 ms budget per 128-frame block).

## 7. Status and open items

**Working on-device.** Real Strudel synth and sample patterns, every effect listed as covered, delay, reverb (FDN by
default), and screen-lock playback on both iPhone and Pixel. The libraries' device suites pass in full on a Pixel 10,
an iPhone 13 and Chrome (109/109 Web Audio self-tests, 26/26 Strudel feature rows, 2026-09-28).

**Open**

- **High audio load on the plain synth demo:** about 30% on the Pixel, not yet investigated.
- **Map on native, deferred:** the labels, POI icons and sports fields were checked on the Pixel (2026-09-28), but the
  later map work is verified on web only: the second sprite sheet (`walk:*` icons, which needs MapLibre Native's
  multi-sprite support), the creek, the sanctuary edge, and the field-sport and playground labels.
- **Not covered:** wavetables, bytebeat, Kabelsalat, `dough()`. Supersaw is mono.
- **Apps (section 5):** the monorepo, the map (Android and web; iOS not yet checked), zone data with levels,
  point distances and lap counts, the current weather, the position source (GPS, or the pin; section 5.1) and the
  shared walk state with session overrides (`useWalk`, `packages/walk`), the walk and rich map views and the
  metadata panel (section 5.1; checked on web only, 2026-09-29) are built. GPS is checked on the Android emulator
  only: not yet on a phone, walking, or with the screen locked.
  Playback (section 5.3) is built and checked on web only; the walk's zones are placed, all silent for now. The admin (section 5.2)
  is built and checked in headless Chrome (2026-09-29). Not built: crossfades between patterns (a zone starting or
  stopping switches at the scheduler's next query), and zone descriptions for walkers.
