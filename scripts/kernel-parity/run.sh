#!/usr/bin/env bash
# Desktop parity check of the C++ effect kernels against the JS processors. No device needed.
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="${KERNEL_PARITY_OUT:-${TMPDIR:-/tmp}/sw-kernel-parity}"
rm -rf "$OUT"
KERNEL_PARITY_OUT="$OUT" npx jest src/audio/__tests__/kernelParityRefs --silent
KDIR=node_modules/react-native-audio-api/common/cpp
g++ -std=c++17 -O2 -I"$KDIR" scripts/kernel-parity/parity.cpp "$KDIR/audioapi/dsp/SoundWalkKernels.cpp" -o "$OUT/parity"
"$OUT/parity" "$OUT"
