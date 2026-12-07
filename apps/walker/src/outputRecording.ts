// Recording the walk's own mix to a WAV file on the phone (outputRecording.native.ts), to line up with a video of the
// walk when editing. Only in a build made with EXPO_PUBLIC_RECORDING=1, and only on a device. On web this module is
// the stand-in: recording is never available.

import type { OutputRecordingService, RecordingState } from './outputRecordingTypes';

export type { OutputRecordingService, RecordingFile, RecordingState } from './outputRecordingTypes';

const STATE: RecordingState = { available: false, current: null, files: [], error: null };

export const RECORDING_BUILD = false;

export const outputRecording: OutputRecordingService = {
  getState: () => STATE,
  refresh: () => {},
  subscribe: () => () => {},
  start: async () => {},
  stop: () => {},
  mark: () => {},
  share: async () => {},
  remove: () => {},
};

export function markStartTapped(): void {}
