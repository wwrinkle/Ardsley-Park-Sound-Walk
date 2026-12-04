# Ardsley Park Sound Walk

Ardsley Park Sound Walk is a generative composition across a 10-acre park in Montgomery County, PA. Walking plays the music.

## Apps

- Walker (iOS)
- Walker (Android)
- Walker (web)
- Admin (web)

## Getting started

You need Node 22 and npm 10. Install from the repo root only; it's an npm workspaces monorepo and every dependency installs into the root `node_modules`:

```sh
npm install
```

The quickest way to hear the walk is the web build: `npm run walker:web`, then drop or drag a pin on the map to hear the music at that spot. Use `npm run admin` to edit zones and points, and `npm run zone -- <zone id>` to play one zone on its own.

Android builds (`npm run walker:android`) need JDK 21: set `JAVA_HOME` to it, because JDK 25 breaks the native builds' CMake step. iOS builds run on GitHub Actions and are sideloaded with `ios:fetch-ipa` and `sideload:install` (see [Scripts](#scripts)).

## Architecture

An npm workspaces monorepo. The walker is a React Native (Expo) app, so the music is generated live on the phone
and keeps playing with the screen locked. As the walker moves through the park's zones, each zone's music (written in
Tone.js) starts, changes and fades with the GPS position, the walker's speed and heading, and the weather. The admin
app is a local web tool for drawing the zones and placing their points; it saves them into `walk-data/`, which is
bundled into the walker at build time.

On iOS and Android, Tone.js runs on react-native-audio-api, through rn-web-audio-compat, a library created for this
project that supplies the Web Audio API React Native lacks. On the web, the browser's own Web Audio API is used and the same zone code plays
unchanged.

```mermaid
flowchart TB
  subgraph apps["apps/"]
    walker["walker<br/>Expo: iOS · Android · web"]
    admin["admin<br/>Vite: zone editor + zone preview"]
  end
  subgraph packages["packages/"]
    walk["walk<br/>zone behaviors, voices, zone mixer"]
    map["map<br/>MapLibre map + PMTiles tiles"]
    core["core<br/>zones, points, laps, geometry"]
  end
  data[("walk-data/<br/>zone-data.json, map.pmtiles")]
  subgraph audio["Audio"]
    tone["Tone.js"]
    compat["rn-web-audio-compat"]
    rnaa["react-native-audio-api<br/>(native audio)"]
  end
  admin -- saves --> data
  data -- bundled into --> walker
  walker --> walk
  walker --> map
  admin --> walk
  admin --> map
  walk --> core
  map --> core
  walk --> tone
  tone -- "iOS / Android" --> compat --> rnaa
```

The full architecture, the hard rules for audio code and the status of each part are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repo layout

| Folder           | What's in it                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| `apps/walker/`   | The walker app (Expo): iOS, Android and web.                                                             |
| `apps/admin/`    | The admin app (Vite + React): the zone editor and the zone preview.                                      |
| `packages/core/` | The walk's data format, geometry and zone logic, including lap counting. Plain TypeScript.               |
| `packages/map/`  | The map style and the map component, for native (MapLibre React Native) and web (MapLibre GL JS).        |
| `packages/walk/` | The zones' music (`src/behaviors/`, one folder per zone), the zone mixer, the walk's values and samples. |
| `walk-data/`     | The walk itself: zone outlines and points (`zone-data.json`), the map tiles and the park's labels.       |
| `docs/`          | Longer docs (see [Docs](#docs)).                                                                         |
| `scripts/`       | The scripts behind the npm commands below, plus sample and clip tools.                                   |

## Stack

- [React Native](https://github.com/react/react-native)
- [Expo](https://github.com/expo/expo)
- [react-native-audio-api](https://github.com/software-mansion/react-native-audio-api)
- [rn-web-audio-compat](https://github.com/wwrinkle/rn-web-audio-compat) (created for this project)
- [Tone.js](https://github.com/Tonejs/Tone.js)
- [Tonal](https://github.com/tonaljs/tonal)
- [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js)
- [MapLibre React Native](https://github.com/maplibre/maplibre-react-native)
- [PMTiles](https://github.com/protomaps/pmtiles)
- [Protomaps Basemaps](https://github.com/protomaps/basemaps)
- [Clipper](https://github.com/junmer/clipper-lib) (zone geometry)

#### Note about Strudel

The project was first conceived with [Strudel](https://strudel.cc) as its music layer. Its AGPL license was a problem in one place only: the iOS App Store, whose terms conflict with the AGPL. Out of respect for that license, I moved the app to Tone.js. I still sketch zones' music in Strudel, but the app itself shares no code with it. Go check it out it, it's a lot of fun. Don't put it on the iOS App Store though.

## Scripts

Run from the repo root with `npm run <script>`.

| Script                  | What it does                                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `walker`                | Starts the walker app's Expo dev server.                                                                                      |
| `walker:android`        | Builds the walker app and runs it on a connected Android device (`expo run:android`).                                         |
| `walker:web`            | Starts the walker app in the browser (`expo start --web`).                                                                    |
| `admin`                 | Starts the admin app (Vite, http://localhost:5173), for editing zones and points. Its Save writes `walk-data/zone-data.json`. |
| `zone`                  | Plays one zone in the zone preview: `npm run zone -- <zone id>`. Starts the preview server if needed; `--stop` stops it.      |
| `lint`                  | Lints every workspace that has a `lint` script.                                                                               |
| `typecheck`             | Type-checks every workspace that has a `typecheck` script.                                                                    |
| `test`                  | Runs every workspace's tests, then `licenses:check`.                                                                          |
| `licenses`              | Regenerates each app's list of the licenses it ships (`apps/<app>/src/licenses.json`). Also runs on `npm install`.            |
| `licenses:check`        | Fails if any app's licenses list is out of date.                                                                              |
| `ios:fetch-ipa`         | Downloads the unsigned `.ipa` from the latest successful iOS build workflow run on `main` into `build/ipa/`.                  |
| `sideload:install`      | Opens Impactor to sign the downloaded `.ipa` and install it on a USB-connected iPhone.                                        |
| `walk-data:park-labels` | Fetches labels for the park's sports fields and playgrounds from OpenStreetMap into `walk-data/park-labels.json`.             |
| `icons`                 | Regenerates the walker's app icons and web favicon (`apps/walker/assets/`) from the drawing in `scripts/icons.mjs`.           |

## Docs

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the system fits together, the hard rules for audio code, and the status of each part.
- [docs/SAMPLES.md](docs/SAMPLES.md): where to find samples, which licenses are fine and how to add a sample pack.
- [docs/TECH_DEBT.md](docs/TECH_DEBT.md): known shortcuts and anti-patterns, each with a proposed fix.

## License and credits

The code is under the [MIT license](LICENSE). The walk's music (the zones in `packages/walk/src/behaviors/`) is under [CC BY-NC-SA 4.0](packages/walk/src/behaviors/LICENSE.md): share and adapt it with credit, not commercially, under the same license.

The map data is © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License (ODbL); see [walk-data/LICENSE.md](walk-data/LICENSE.md). The samples come from several sources, each under its own license: see [docs/SAMPLES.md](docs/SAMPLES.md). Each app's Licenses screen lists everything it ships.
