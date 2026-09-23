// Matches the shape superdough's `node.parameters.get(key).value = value`
// (and, for DynamicsCompressorNode, `node.threshold.value = value` etc.)
// needs, but — unlike a real (per-hap-fixed) AudioParam as superdough
// currently uses it — this stays live: writing `.value` after construction
// updates the next render block, not just the initial one. A strict
// superset of what superdough does today (params set once), not a
// regression. See CLAUDE.md's live-modulation section for why this needs a
// SharedValue (a JSI HostObject, crosses into the worklet runtime by
// reference) rather than a plain captured number (deep-copied once, dead on
// arrival for live updates).

import type { SharedValue } from 'react-native-reanimated';

export class LiveAudioParam {
  constructor(private readonly shared: SharedValue<number>) {}

  get value(): number {
    return this.shared.value;
  }

  set value(next: number) {
    this.shared.value = next;
  }
}
