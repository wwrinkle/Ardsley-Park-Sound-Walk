#!/usr/bin/env bash
# Starts or stops the headless Android emulator without letting it take the machine down.
#
#   scripts/emulator.sh start    # boots it, waits until Android is up
#   scripts/emulator.sh stop     # shuts it down (saving a quick-boot snapshot, so the next start is fast)
#
# Unchecked, the emulator plus idle Gradle daemons ran this 15 GB machine out of memory, and the kernel killed the
# whole desktop session (2026-10-05). So the emulator runs as its own systemd user service with hard limits: past
# MEMORY_MAX the emulator is killed, not the desktop, and it gets at most CPU_QUOTA of the CPU at low priority.
# It also stops idle Gradle and Kotlin daemons first (each can hold 2-3 GB), and refuses to start during a build.
#
# Settings (environment): AVD (Medium_Phone), CORES (2), RAM_MB (2048, the guest's RAM), MEMORY_MAX (4G, the cap for
# everything the emulator uses), CPU_QUOTA (400%, i.e. 4 of 12 threads), GPU (host: renders on the NVIDIA card
# rather than on the CPU; if the emulator won't boot with it, use GPU=swiftshader_indirect).
set -euo pipefail

SDK="${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}"
EMULATOR="$SDK/emulator/emulator"
ADB="$SDK/platform-tools/adb"
command -v adb >/dev/null && ADB=adb
UNIT=android-emulator
SERIAL=emulator-5554

AVD="${AVD:-Medium_Phone}"
CORES="${CORES:-2}"
RAM_MB="${RAM_MB:-2048}"
MEMORY_MAX="${MEMORY_MAX:-4G}"
CPU_QUOTA="${CPU_QUOTA:-400%}"
GPU="${GPU:-host}"

running() { systemctl --user is-active --quiet "$UNIT"; }

start() {
  if running; then
    echo "The emulator is already running ($SERIAL)."
    return
  fi
  if pgrep -f 'org.gradle.wrapper.GradleWrapperMain' >/dev/null; then
    echo 'A Gradle build is running: start the emulator after it finishes.' >&2
    exit 1
  fi
  # Idle build daemons hold gigabytes; the next build starts fresh ones.
  pkill -f 'org.gradle.launcher.daemon.bootstrap.GradleDaemon' 2>/dev/null || true
  pkill -f 'KotlinCompileDaemon' 2>/dev/null || true
  systemctl --user reset-failed "$UNIT" 2>/dev/null || true

  systemd-run --user --unit="$UNIT" --description='Headless Android emulator (scripts/emulator.sh)' \
    --setenv=ANDROID_SDK_ROOT="$SDK" \
    -p MemoryHigh="$(numfmt --from=iec "$MEMORY_MAX" | awk '{printf "%d", $1 * 0.85}')" \
    -p MemoryMax="$MEMORY_MAX" -p MemorySwapMax=512M \
    -p CPUQuota="$CPU_QUOTA" -p Nice=10 -p IOWeight=20 \
    "$EMULATOR" -avd "$AVD" -no-window -no-boot-anim -cores "$CORES" -memory "$RAM_MB" -gpu "$GPU"

  echo "Booting $AVD (logs: journalctl --user -u $UNIT -f)..."
  for _ in $(seq 1 120); do
    if ! running; then
      echo "The emulator exited. Its log: journalctl --user -u $UNIT -n 40" >&2
      [ "$GPU" = host ] && echo 'If it failed on the GPU, try: GPU=swiftshader_indirect scripts/emulator.sh start' >&2
      exit 1
    fi
    if [ "$("$ADB" -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; then
      echo "Ready: $SERIAL. Stop it with scripts/emulator.sh stop."
      return
    fi
    sleep 3
  done
  echo "Not booted after 6 minutes; stopping it." >&2
  stop
  exit 1
}

stop() {
  if ! running; then
    echo 'The emulator is not running.'
    return
  fi
  # A clean shutdown saves the quick-boot snapshot; the service stop is the fallback.
  "$ADB" -s "$SERIAL" emu kill >/dev/null 2>&1 || true
  for _ in $(seq 1 40); do
    running || break
    sleep 1
  done
  running && systemctl --user stop "$UNIT"
  echo 'Stopped.'
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  *)
    echo "usage: $0 start|stop" >&2
    exit 2
    ;;
esac
