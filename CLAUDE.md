# Ardsley Park Sound Walk: notes for working on this repo

**Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first:** the current architecture, the hard rules for audio code,
and the planned apps. This file has what that one doesn't: where the audio code lives, device workflows, and the
open clean-up.

## Anti-patterns: surface them

Whenever part of the app starts to look like an anti-pattern (above all in React: state or side effects held outside
React's model, mount tracking, effects that don't clean up what they start, code that only works with or without
StrictMode), tell the user, even when it isn't the task at hand. Say what the pattern is and why it's a problem, then:

- propose a plan to fix it, or, if the right fix isn't clear yet, a plan to investigate a better implementation;
- if the user chooses to put it off, record it in [docs/TECH_DEBT.md](docs/TECH_DEBT.md) (what, where, why it matters,
  the proposed fix), and remove the entry once it's fixed.

Components and hooks must work the same with and without StrictMode. Work that lives outside React's lifecycle (a
fetch that spans renders, a long-lived connection, an engine) belongs in a plain service React subscribes to
(`useSyncExternalStore`), like `packages/walk/src/values/weatherService.ts`.

## What this is

The React Native (Expo) rewrite of Ardsley Park Sound Walk, a location-reactive generative music walk. The first prototype was
Capacitor/WKWebView, now the sibling repo `Sound_Walk_capacitor` (GitHub `wwrinkle/Sound_Walk_capacitor`). This repo is
`wwrinkle/Ardsley-Park-Sound-Walk` (public).

**Layout:** an npm workspaces monorepo (ARCHITECTURE.md section 5.5): `apps/walker` (the Expo app), `apps/admin`
(Vite), `packages/core`, `packages/map`, `packages/walk`, `walk-data/`. Run `npm install` at the root only; dependencies hoist to the
root `node_modules`. The sideload scripts stay at the root.

**Why React Native:** WKWebView throttles `setInterval` / `setTimeout` almost to zero once the screen locks, even with
`UIBackgroundModes: audio`, an active audio session and a playing keep-alive `<audio>` element. A 92-second locked
test scheduled one note. Strudel's scheduler is timer-driven, so it died under lock. This was proven with device syslog
tracing: CoreLocation's native→JS calls kept firing about once a second, so the JS engine was running and only its
timers were throttled. React Native runs Hermes outside any web page, and react-native-audio-api renders natively on
the audio thread. Patterns now keep playing with the screen locked on both iPhone and Pixel.

## Audio code lives in rn-web-audio-compat, not here

| Library                                                                | License | What                                                                                                                                                                        |
| ---------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [rn-web-audio-compat](https://github.com/wwrinkle/rn-web-audio-compat) | MIT     | The Web Audio API on React Native: AudioWorkletNode, missing nodes, browser globals, native C++ kernels (its own native module, no patches), and `rn-web-audio-compat/tone` |

The walk's music is Tone.js on top of it. Until 2026-11-22 it was Strudel, through the sibling library rn-strudel
(AGPL-3.0); rn-strudel is no longer a dependency (ARCHITECTURE.md, "Strudel to Tone.js").

rn-web-audio-compat is public, installed from GitHub (`github:wwrinkle/rn-web-audio-compat` in
apps/walker/package.json), and not on npm. It has an example app, a web demo, a generated COVERAGE.md and a
**docs/FINDINGS.md**: everything that behaves differently from a browser and why. The chronological debugging log that
used to be this file is in git history (`git show 9c55c6b:CLAUDE.md`), and its findings are condensed in the FINDINGS
docs of rn-web-audio-compat and (for the Strudel years) rn-strudel.

- **Keep patches to upstream libraries at a minimum** (react-native-audio-api, Tone.js, anything in `node_modules`):
  what can live in our own code (rn-web-audio-compat, its native module, a JS wrapper) goes there, and upstream bugs
  get reported upstream so a patch can be dropped. A patch is a last resort.
- **Fix audio bugs in the library**, not with workarounds here. It has its own `CLAUDE.md`, tests (`npm test`,
  `npm run parity`) and device suites (`EXPO_PUBLIC_AUTORUN=1` for conformance, `tone` for the Tone.js checks,
  `stress` for the native crash tests).
- **Entry order:** `./src/audioEnvironment` must be the first import of the walker's entry (`apps/walker/index.ts`).
  On a device it loads `rn-web-audio-compat/globals` and `rn-web-audio-compat/tone` before anything imports `tone`.
- **Updating the library:** `npm install "rn-web-audio-compat@github:wwrinkle/rn-web-audio-compat" -w apps/walker`
  (the lockfile pins a commit; this moves it to `main`'s HEAD without touching package.json), then rebuild the native
  app. Not `npm update rn-web-audio-compat`: packages/walk lists it as an optional `*` peer, so npm looks it up on the
  registry, where it isn't published, and fails with a 404.
  To try a pushed branch, point apps/walker/package.json at `github:wwrinkle/rn-web-audio-compat#<branch>` and
  `npm install`; the plain URL puts it back on `main`.
- **Pinned/patched upstream versions:** a SessionStart hook (`.claude/hooks/pinned-deps-check.mjs`, config in
  `.claude/pinned-deps.json`) checks every 3 days that they are at npm `latest` (GitHub libraries: remote HEAD) and
  reports what is behind; `/upgrade-pinned-deps` investigates and applies upgrades, asking before each step. The
  same setup is in Ardsley-Park-Sound-Walk, rn-web-audio-compat and rn-strudel; keep the script identical across the three.
- **Stale JS on Android:** Gradle doesn't notice changes inside `node_modules` or `packages/*`. After updating a
  library or changing a package, `rm -rf apps/walker/android/app/build/generated/assets/react` before building.

## Devices

**Android** (Pixel 10 over USB, or the headless emulator for correctness only):

- Build (from `apps/walker/`): `npx expo run:android --variant release --no-bundler`, or
  `cd apps/walker/android && ./gradlew :app:assembleRelease` then `adb install -r`.
- **Build with JDK 21:** the machine's default `java` is JDK 25, whose "restricted method" warning makes AGP's CMake
  configure fail for react-native-worklets and react-native-audio-api. Prefix Gradle with
  `JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64` (found 2026-11-20).
- Logs: `adb logcat -v threadtime ReactNativeJS:V AndroidRuntime:E DEBUG:V libc:F '*:S'`, `adb logcat -b crash`.
  For freezes (ANR): `adb bugreport` and read `FS/data/anr/*`.
- **The emulator:** only through `scripts/emulator.sh start` / `stop`, never `emulator` directly. Unchecked, it plus
  idle Gradle daemons ran this 15 GB machine out of memory and the kernel killed the desktop session (2026-10-05).
  The script runs it as a capped systemd user service (4 GB, 4 of 12 CPU threads, low priority, the host GPU for
  rendering), stops idle Gradle daemons first, and won't start during a build. `~/.gradle/gradle.properties` makes
  idle Gradle daemons exit after 15 minutes. Prefer the Pixel when it's connected.
- **Recording build** (ARCHITECTURE.md section 5.1, "Recording"): `EXPO_PUBLIC_RECORDING=1` before the Gradle build;
  clear the Metro cache when switching to or from it, as with zone debug. A release build isn't debuggable, so the
  files only come off through the app's share sheet; to pull them with `adb exec-out run-as <app id> cat
  files/recordings/<file>`, add `debuggable true` to the release block of the generated `android/app/build.gradle`
  for that build.
- The app stalls behind the lock screen during automated runs, so use `adb shell svc power stayon usb` while testing.
  Restore the setting afterward with `adb shell settings put global stay_on_while_plugged_in 0`.
- The headless emulator has no vsync, so `setTimeout` may never fire there.
- Fake a GPS fix on the emulator with `adb -s emulator-5554 emu geo fix <lng> <lat>` (longitude first). Grant the
  permission without the dialog: `adb shell pm grant io.github.wwrinkle.ardsleyparksoundwalk android.permission.ACCESS_FINE_LOCATION`.
- `apps/walker/android/` is generated. After changing `apps/walker/app.json` or `app.config.js` (which holds the app ID), run
  `npx expo prebuild --platform android --no-install` in `apps/walker/`.

**iOS** (iPhone over USB; this machine is Linux, no Xcode):

- **This repo's** iOS build (`.github/workflows/ios-sideload-build.yml`, manual) runs on GitHub's macOS runners, free
  because the repo is public. Still ask before triggering it, as with the libraries' own `iOS example build` workflows.
- Install: `npm run ios:fetch-ipa && npm run sideload:install`. The second step opens Impactor
  (`~/Impactor-linux-x86_64.appimage`, override with `IMPACTOR=`), a GUI: the user drags in `build/ipa/ArdsleyParkSoundWalk-unsigned.ipa`
  and signs in to Apple there; never handle the Apple ID password or 2FA code. Plug in and unlock the iPhone before
  Impactor starts, or it may not see it. Dadoum/Sideloader no longer works (Apple returns 503 on sign-in, Nov 2026).
- A free Apple ID allows **3 sideloaded apps**. An uninstalled app's provisioning profiles still count ("maximum number
  of installed apps using a free developer provisioning profile"). Remove them with `pymobiledevice3 provision list` /
  `provision remove <UUID>`, and apps with `pymobiledevice3 apps list -t User` / `apps uninstall <bundle id>`.
- Logs: `pymobiledevice3 syslog live` (filter with `--process-name <App>`). The phone must be unlocked when the capture
  starts. Crashes: `pymobiledevice3 crash pull . -m "<App>.*"`.

**Web** (the walker through Expo's dev server, checked in headless Chrome):

- **Published** to GitHub Pages (https://wwrinkle.github.io/Ardsley-Park-Sound-Walk/) by `.github/workflows/pages.yml`
  on every push to `main`. Pages serves it from a subfolder, so the export sets Expo's `baseUrl` from `WEB_BASE_URL`
  (`apps/walker/app.config.js`), and every file in `public/` (samples, map worker, glyphs, sprites) is loaded
  relative to the page, never from `/`. Keep new web paths relative. To check a subfolder build locally:
  `WEB_BASE_URL=/Ardsley-Park-Sound-Walk npx expo export --platform web` and serve `dist/` under that path.

- `cd apps/walker && npx expo start --web`. The running dev server can miss edits under `packages/*` and keep serving
  the old bundle. If a change doesn't show, restart it with `--clear`.

**Admin** (web only, a local tool; ARCHITECTURE.md section 5.2):

- `npm run admin` at the root (Vite, http://localhost:5173). Its Save writes `walk-data/zone-data.json` straight into
  the repo; commit it and rebuild the walker to publish. A new zone is a new behavior folder in
  `packages/walk/src/behaviors/` (`<zone>/index.ts`, `voices.ts`), registered in `behaviors/index.ts`; a new point is an entry in its zone's `points`.
- The zone preview (`npm run zone -- <zone>`, or Ctrl+Shift+B in a zone file) has a **Keyboard** panel for trying
  voices from a MIDI keyboard (Web MIDI, Chromium) or by clicking. It loads every sample pack in full from the dev
  server's `/api/sample-packs`, not just what ships, and shows each pack's recordings and range on a piano strip. A
  voice is any function in a zone's `voices.ts` whose parameters are `midi`, `time` and optionally `holdS`.

**Samples and licenses:** [docs/SAMPLES.md](docs/SAMPLES.md) says where to find samples, which licenses are fine and
how to add a pack. Only the samples the zones list ship (`npm run ship-samples -w @ardsley-park-sound-walk/walk`), and each app
ships a generated list of its licenses (`scripts/licenses.mjs`, run on `npm install`; `npm test` checks both).

**On any platform:**

- Start the log capture **before** launching the app. A crash during module loading is over in milliseconds, and a
  late capture looks like a hang.
- Decide by unambiguous signals (crash vs no crash, counters in the log), not by how something sounds: a working
  effect can sound "buzzy" or "thin".

## The old demo harness (removed 2026-09-28)

This repo used to hold the demo harness the libraries grew out of: a 960-line `App.tsx` demo screen,
`src/audio/` (demo patterns, A/B switches, benchmarks, coverage table) and a `web-demo/`. All of it moved into the
libraries or was duplicated there: their example apps, web demos, COVERAGE.md files and rn-strudel's Benchmarks panel.
`apps/walker/App.tsx` became a placeholder with one Play button, since replaced by the walker app (ARCHITECTURE.md
section 5). To look anything up, the last commit with the harness is `ba50af7` (e.g.
`git show ba50af7:App.tsx`).
