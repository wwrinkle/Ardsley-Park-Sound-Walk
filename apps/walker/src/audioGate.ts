// Native audio starts without a user gesture, so the walker needs no Start screen there (audioGate.web.ts).
export function audioNeedsGesture(): boolean {
  return false;
}
