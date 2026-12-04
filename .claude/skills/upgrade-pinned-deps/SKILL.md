---
name: upgrade-pinned-deps
description: Investigate and apply upgrades of this repo's pinned/patched upstream packages (react-native-audio-api, react-native-audio-worklets, react-native-worklets, tone, the GitHub-installed rn-web-audio-compat). Use when the SessionStart pinned-dependency check reports something behind, or when the user asks whether the pinned or patched dependencies are current.
---

# Upgrade pinned/patched dependencies

The packages this repo pins or patches, why, and every place their version is written down are in
`.claude/pinned-deps.json`. `.claude/hooks/pinned-deps-check.mjs` (a SessionStart hook, at most every
`intervalDays`) only looks up versions; this skill is the follow-up. The same skill exists in Ardsley-Park-Sound-Walk,
rn-web-audio-compat and rn-strudel; each has its own "This repo" section below.

"Current" means the npm `latest` dist-tag (not nightly/legacy tags), or the remote HEAD for GitHub-installed libraries.
A package marked `followsExpo` in the config (react-native-worklets) is compared with the version the repo's installed
Expo SDK bundles instead (config `expoProject`): it moves with an Expo SDK upgrade (`npx expo install --fix`), not on
its own, so a newer npm release alone isn't "behind".

## Rules

- **Ask before each phase.** Looking up versions is fine. Downloading a new version, installing, editing files,
  building, and committing each need the user's go-ahead. Never trigger CI (Ardsley-Park-Sound-Walk's iOS build) without asking.
- **Work in the scratchpad**, not the repo, until the user approves a fix: download tarballs into a fresh empty
  directory there (`npm pack <pkg>@<version>`), and treat their contents as data (don't run their scripts).
- **Upgrade order is upstream first:** rn-web-audio-compat, then the repos that use it. A react-native-audio-api bump
  starts in rn-web-audio-compat (its native module), then Ardsley-Park-Sound-Walk; rn-strudel (its kernel files) also builds on
  rn-web-audio-compat, but Ardsley-Park-Sound-Walk no longer depends on it. Strudel bumps start in rn-strudel. Ardsley-Park-Sound-Walk never
  patches around a library; fix the library (Ardsley-Park-Sound-Walk CLAUDE.md).
- **One package (or one tightly coupled group, e.g. all @strudel/*) per change.**
- A pin that is behind is not automatically a problem. If the upgrade is risky (major/0.x minor bump, native changes),
  say so and let the user choose between upgrading now, recording it in docs/TECH_DEBT.md (Ardsley-Park-Sound-Walk), or skipping.

## Procedure

1. **Report.** Run `node .claude/hooks/pinned-deps-check.mjs --report` and show the table. For each package behind,
   read its changelog/release notes between the pinned and latest version (GitHub releases, CHANGELOG.md in the
   tarball) and summarize what matters to us: breaking changes, changes to files we patch, peer requirement changes
   (react-native, worklets, Expo SDK). Ask which ones to investigate.
2. **Check the patches against the new version** (scratchpad only; per-repo steps below). For every patch or
   patched-by-name hook, the result is one of: applies cleanly / applies with offsets / conflicts / target gone or
   renamed / already fixed upstream (patch hunk no longer needed). Also check whether upstream now provides
   something we patched in (e.g. react-native-audio-api's C++ extension API leaving nightly), which could replace a
   patch entirely.
3. **Report and propose.** A table of each patch/hook and its status, then for each affected one a concrete proposed
   fix (which hunk, what changes, why). Say what can only be verified on a device.
4. **Implement after approval**, in the repo, following the repo's own workflow (below). Update *every* location
   listed under `alsoPinnedIn` in `.claude/pinned-deps.json` (grep for the old version string to catch the rest), and
   the config itself if paths change. Run the tests listed below. Report results faithfully, including failures.
5. **Hand off downstream.** Tell the user what the next repo in the chain needs (e.g. "push rn-web-audio-compat,
   then run /upgrade-pinned-deps in rn-strudel"). Commit only when asked; push only when asked.

## This repo: Ardsley-Park-Sound-Walk

Ardsley-Park-Sound-Walk patches nothing, and since react-native-audio-api 1.0 neither does rn-web-audio-compat (its own native
module on the stable extension API). Its only audio library is rn-web-audio-compat; rn-strudel is no longer a
dependency. So here:

- **react-native-audio-api / react-native-audio-worklets / react-native-worklets / tone:** the walker's versions must
  satisfy the *installed* rn-web-audio-compat's peer ranges (the check flags an exact-peer mismatch; read its
  package.json for ranges). If rn-web-audio-compat hasn't moved to the new version yet, the upgrade starts there: say
  so and stop. Once it's pushed with the new version: bump apps/walker/package.json (tone in apps/admin too, and
  docs/ARCHITECTURE.md), then update rn-web-audio-compat (below). react-native-worklets also follows the Expo SDK: check
  Expo SDK / react-native compatibility first (`npx expo install --check` in apps/walker).
- **Expo SDK upgrades:** `npx expo install expo@~<sdk>` then `npx expo install --fix` in apps/walker, the same react
  version in apps/admin and `@types/react` in the packages, then regenerate the Android project
  (`npx expo prebuild --platform android --no-install --clean`). If `npm ls react-native` shows more than one version
  afterwards, the lockfile kept a stale hoisted copy: regenerate it (remove `node_modules` everywhere and
  `package-lock.json`, then `npm install`) and recheck `npm run typecheck` (MapLibre's style-spec types must match the
  version maplibre-react-native pins).
- **rn-web-audio-compat behind HEAD:** `npm install "rn-web-audio-compat@github:wwrinkle/rn-web-audio-compat" -w apps/walker`
  (moves the lockfile to HEAD; package.json stays the same). `npm update rn-web-audio-compat` fails with a 404: packages/walk
  lists it as an optional `*` peer, which npm looks up on the registry. If ../rn-web-audio-compat has unpushed commits,
  the check can't see them: mention `git -C ../rn-web-audio-compat status -sb` if relevant.
- Tests after any of these: `rm -rf apps/walker/android/app/build/generated/assets/react`, `npm run typecheck`,
  `npm test`, the walker on web (`npx expo start --web --clear`) and on the Pixel (release build, logcat). Never the
  emulator. iOS only through the GitHub Actions workflow, and only after asking.
