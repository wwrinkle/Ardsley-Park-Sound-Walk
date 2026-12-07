// The recording service's shape, shared by outputRecording.ts (web: never available) and outputRecording.native.ts.

export interface RecordingFile {
  name: string; // without extension
  wavUri: string;
  labelsUri: string | null; // Audacity label track: the markers (Start tapped), in seconds from the file's start
  bytes: number;
  seconds: number; // from the file size
}

export interface RecordingState {
  available: boolean;
  // The file being written, or null.
  current: { name: string; startedAt: number } | null;
  files: RecordingFile[];
  error: string | null;
}

export interface OutputRecordingService {
  getState(): RecordingState;
  // Reads the recordings folder again.
  refresh(): void;
  subscribe(listener: () => void): () => void;
  // Starts a new file (if none is being written).
  start(): Promise<void>;
  stop(): void;
  // Notes a moment (the current one, or a context time) in the file's label track, with the wall clock in the label.
  mark(label: string, contextTime?: number): void;
  share(file: RecordingFile, which: 'wav' | 'labels'): Promise<void>;
  remove(file: RecordingFile): void;
}
